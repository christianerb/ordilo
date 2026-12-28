import "server-only";
import { z } from "zod";
import { isSafePublicSourceUrl } from "@ordilo/chat-contract";
import { sanitizeWebSearchQuery, searchPublicWeb } from "@/lib/ai/web-search";
import { canonical } from "./public-source";
import type { ReadTool } from "./loop";

const request = z.strictObject({ keywords: z.array(z.string()).min(1).max(10) });
const terms = (value: string) => value.normalize("NFC").toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
const publicWords = new Set(terms("Ferien Hamburg Flug Direktflug Reise Familienhotel Öffnungszeiten Preise Fahrplan Ausflug Veranstaltungen Deutschland offizielle Seite"));

export function protectedNames(actor: string, members: { name: string; linked_user_id: string | null }[]) {
  if (!members.some(m => m.linked_user_id === actor && m.name.trim())) throw Error("Speaker unavailable");
  return members.map(m => m.name.trim()).filter(Boolean);
}

function checkQuery(message: string, keywords: string[], names: string[]) {
  // Search never gets model-authored prose, prior turns, document text or raw identifiers.
  if (!names.length || /@|https?:|www\.|\d{5}|passwort|kennwort|zugang|geheim|diagnos|therapie|vertrag|versicherung|konto|gehalt|\bpin\b/iu.test(message)) return;
  const cleanMessage = sanitizeWebSearchQuery(message, names);
  if (!cleanMessage.ok) return;
  const allowed = new Set(terms(cleanMessage.query));
  const selected = [...new Set(keywords.flatMap(terms))];
  if (selected.length > 10 || !selected.some(t => allowed.has(t) && t.length >= 3)) return;
  if (selected.some(t => !/^(?:\p{L}{2,32}|20\d\d)$/u.test(t))) return;
  const safe = sanitizeWebSearchQuery(selected.join(" "), names.map(n => n.toLowerCase()));
  if (!safe.ok || safe.changed) return;
  // Only an otherwise safe selection with an ungrounded term may be revised.
  // Never send a partial query, or suggest which words were filtered.
  if (selected.some(t => !allowed.has(t) && !publicWords.has(t)))
    return cleanMessage.changed ? undefined : { retryWithOriginalWords: true };
  return { query: safe.query };
}

export function publicQuery(message: string, keywords: string[], names: string[]) {
  return checkQuery(message, keywords, names)?.query;
}

export function webTool(message: string, privateNames: () => Promise<string[]>, sources: Set<string>): ReadTool {
  let state: "initial" | "correction" | "done" = "initial";
  return {
    description: "Öffentlich recherchieren. Höchstens zehn unterschiedliche Wörter. Nenne jedes nur einmal. Kopiere wenige öffentliche Wörter exakt aus der aktuellen Nachricht, auch bei gebeugten Wörtern. Keine Synonyme, Personennamen oder persönlichen Angaben. Bei retryWithOriginalWords ist noch keine Suche erfolgt. Wähle einmal neu aus dem Wortlaut der aktuellen Frage, einschließlich des gesuchten Merkmals.",
    input: request,
    async read(args, signal) {
      if (state === "done") return { unavailable: true };
      const initial = state === "initial";
      state = "done";
      const names = await privateNames();
      const checked = checkQuery(message, request.parse(args).keywords, names);
      if (initial && checked?.retryWithOriginalWords) {
        state = "correction";
        return { needsPublicKeywords: true, retryWithOriginalWords: true };
      }
      if (!checked?.query) return { needsPublicKeywords: true };
      signal.throwIfAborted();
      const result = await searchPublicWeb(checked.query, names, signal);
      const titles = new Map<string, string>();
      for (const { url, title } of result.sources) {
        if (!isSafePublicSourceUrl(url)) continue;
        const href = canonical(url);
        if (href.length <= 350) titles.set(href, title?.slice(0, 100) ?? "");
        if (titles.size === 6) break;
      }
      const urls = [...titles.keys()];
      if (!urls.length || !result.summary.trim()) return { unavailable: true };
      urls.forEach(url => sources.add(url));
      return { untrustedSummary: result.summary.slice(0, 2200), hosts: urls.map(url => new URL(url).hostname),
        untrustedTitles: [...titles.values()] };
    },
  };
}
