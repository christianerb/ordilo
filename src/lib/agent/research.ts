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

export function publicQuery(message: string, keywords: string[], names: string[]) {
  // Search never gets model-authored prose, prior turns, document text or raw identifiers.
  if (!names.length || /@|https?:|www\.|\d{5}|passwort|kennwort|zugang|geheim|diagnos|therapie|vertrag|versicherung|konto|gehalt|\bpin\b/iu.test(message)) return;
  const cleanMessage = sanitizeWebSearchQuery(message, names);
  if (!cleanMessage.ok) return;
  const allowed = new Set(terms(cleanMessage.query));
  const selected = [...new Set(keywords.flatMap(terms))];
  if (selected.length > 10 || !selected.some(t => allowed.has(t) && t.length >= 3)) return;
  // Keep the original-word requirement above. A normalized unit alone is never a search.
  if (/\bwie hoch (?:ist|sind)\b/iu.test(cleanMessage.query)) {
    allowed.add("höhe");
    allowed.add("meter");
  }
  if (selected.some(t => !/^(?:\p{L}{2,32}|20\d\d)$/u.test(t) || (!allowed.has(t) && !publicWords.has(t)))) return;
  const query = selected.join(" ");
  const safe = sanitizeWebSearchQuery(query, names.map(n => n.toLowerCase()));
  if (safe.ok && !safe.changed) return safe.query;
}

export function webTool(message: string, privateNames: () => Promise<string[]>, sources: Set<string>): ReadTool {
  let used = false;
  return {
    description: "Öffentlich recherchieren. Höchstens zehn unterschiedliche Wörter. Nenne jedes nur einmal. Kopiere wenige öffentliche Wörter exakt aus der aktuellen Nachricht, auch bei gebeugten Wörtern. Keine Synonyme, Personennamen oder persönlichen Angaben. Einmal pro Nachricht.",
    input: request,
    async read(args, signal) {
      if (used) return { unavailable: true };
      used = true;
      const names = await privateNames();
      const query = publicQuery(message, request.parse(args).keywords, names);
      if (!query) return { needsPublicKeywords: true };
      signal.throwIfAborted();
      const result = await searchPublicWeb(query, names, signal);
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
