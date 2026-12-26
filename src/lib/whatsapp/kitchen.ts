import "server-only";
import { DAILY_MESSAGE_LIMIT } from "@/lib/ai/rate-limit";
import { billingEntitlementsEnabled, reserveMonthlyUsage, releaseMonthlyUsage } from "@/lib/billing/quota";
import { keyFor } from "@/lib/week/food";
import type { Db } from "@/lib/week/store";
import { draftRequest, type Draft, correct, preview, accept } from "@/lib/week/draft";
import { recipePage, extractDraft } from "@/lib/week/extract";
import { type Planner, WeekError } from "@/lib/week/model";
import type { Choice } from "@/lib/week/talk";
import type { Intent } from "@/lib/week/groceries";
import { type Config, digest } from "./config";
import type { Inbound } from "./messages";
type Source = { actor: string; family: string; job: number; claim: string; event: string; today: string };
async function fromFile(db: Db, config: Config, s: Source, quoted: string, kind: Draft["kind"]) {
  const lease = { job: s.job, claim: s.claim };
  const receipt = digest(config, "sent", quoted);
  const old = await db.rpc("wa_quoted_upload", {
    ...lease,
    inbound_key: digest(config, "inbound", quoted),
    receipt_key: receipt,
  });
  if (old.error || !old.data)
    throw new WeekError(
      "Ich brauche eine fertig gelesene Datei. Antworte direkt auf dein Foto, PDF oder die Ablagebestätigung.",
    );
  const document = old.data;
  const { data, error } = await db
    .from("documents")
    .select("file_url,mime_type,ocr_text,document_type,status,corrections_text")
    .eq("family_id", s.family)
    .eq("uploaded_by", s.actor)
    .eq("id", document)
    .maybeSingle();
  if (
    error ||
    !data ||
    !["confirmed", "analyzed"].includes(data.status) ||
    data.corrections_text ||
    data.document_type === "credentials"
  )
    throw new WeekError("Diese Datei kann ich nicht für die Küche verwenden.");
  if (kind !== "stock") return { document, text: data.ocr_text ?? "", image: undefined };
  const path = data.file_url;
  if (
    !path?.startsWith(s.family + "/" + document + "/") ||
    path.includes("..") ||
    !/^image\/(?:jpeg|png)$/u.test(data.mime_type ?? "")
  )
    throw new WeekError("Schick für den Vorrat ein JPG oder PNG.");
  const file = await db.storage.from("documents").download(path);
  if (file.error || !file.data || file.data.size > 4 * 1024 * 1024)
    throw new WeekError("Dieses Foto kann ich nicht lesen.");
  return {
    document,
    text: "",
    image:
      "data:" + data.mime_type + ";base64," + Buffer.from(await file.data.arrayBuffer()).toString("base64"),
  };
}

export async function kitchenImport(db: Db, config: Config, s: Source, msg: Inbound) {
  if (!draftRequest(msg.text)) return;
  const kind = /^(?:bon|kassenbon)/iu.test(msg.text)
    ? "receipt"
    : /^(?:vorrat|kühlschrank)/iu.test(msg.text)
      ? "stock"
      : "recipe";
  const raw = msg.text
    .replace(
      /^(?:rezept (?:übernehmen|speichern|importieren)|ins kochbuch|kassenbon|bon (?:erfassen|einlesen)|vorrat (?:erkennen|vom foto)|kühlschrankfoto)\s*[:.]?\s*/iu,
      "",
    )
    .trim();
  if (!msg.context && !raw)
    throw new WeekError(
      "Antworte auf deine Datei mit „Rezept speichern“, „Kassenbon“ oder „Vorrat erkennen“. Auch Text nach „Rezept speichern“ geht.",
    );
  const lease = { job: s.job, claim: s.claim };
  const budget = await db.rpc("wa_reserve", { ...lease, budget: DAILY_MESSAGE_LIMIT });
  if (budget.error || !budget.data || budget.data.limited)
    throw new WeekError("Heute kann ich keine weitere Datei auswerten.");
  const quota = { familyId: s.family, metric: "chat_answer" as const, operationKey: "wa:" + s.event };
  const monthly = billingEntitlementsEnabled();
  if (monthly && !(await reserveMonthlyUsage(quota, db)).allowed)
    throw new WeekError("Euer Monatslimit für Fragen ist erreicht.");
  try {
    const file = msg.context ? await fromFile(db, config, s, msg.context, kind) : undefined;
    const url = !file && kind === "recipe" && /^https?:\/\//iu.test(raw) ? raw : undefined;
    const text = file ? file.text : url ? await recipePage(url) : raw;
    const check = await db.rpc("wa_memory_read", lease);
    if (check.error || !check.data) throw new WeekError("Die Freigabe ist nicht mehr aktiv.");
    return await extractDraft(
      s.actor,
      kind,
      url ?? (file ? "WhatsApp-Datei" : "WhatsApp"),
      text,
      s.today,
      file?.document,
      file?.image,
    );
  } catch (error) {
    if (monthly) await releaseMonthlyUsage(quota, db);
    if (error instanceof WeekError) throw error;
    throw new WeekError(
      "Ich konnte die Angaben nicht zuverlässig lesen. Bitte schick nur die relevante Seite oder den Text.",
    );
  }
}
type DraftResult = { text: string; choices: Choice[]; draft?: Draft } | { intent: Intent };
export function draftTurn(
  d: Draft,
  plan: Planner,
  id: string,
  today: string,
  text: string,
  choice?: string,
): DraftResult {
  if (choice === "cancelDraft" || /^verwerfen[.!]?$/iu.test(text))
    return { text: "Entwurf verworfen.", choices: [["Familienwoche", "home"]] };
  if (choice === "saveDraft" || choice === "separateBill") {
    const intent = accept(d, plan, id);
    if (intent.cmd?.type === "receipt") {
      const receipt = intent.cmd.value;
      if (receipt.document && plan.receipts.some((r) => r.document === receipt.document))
        throw new WeekError("Dieser Bon ist schon erfasst.");
      const signature = (lines: typeof receipt.lines) =>
        JSON.stringify(lines.map((l) => [keyFor(l), l.amount, l.cents]).sort());
      const matches = plan.receipts.some(
        (r) =>
          r.day === receipt.day &&
          r.store.trim().toLowerCase() === receipt.store.trim().toLowerCase() &&
          signature(r.lines) === signature(receipt.lines),
      );
      if (matches && choice !== "separateBill")
        return {
          text: "Für diesen Tag habe ich schon einen Einkauf mit demselben Laden, denselben Mengen und Preisen. Ich habe ihn nicht doppelt gebucht.",
          choices: [
            ["Schon erfasst", "cancelDraft"],
            ["Zweiter Einkauf", "separateBill"],
          ],
          draft: d,
        };
    }
    return { intent };
  }
  if (choice?.startsWith("instructions ")) {
    const index = Number(choice.slice(13));
    const choices: Choice[] = [["Zutaten", "draft 0"]];
    if (index + 1 < d.steps.length) choices.unshift(["Weiter", "instructions " + (index + 1)]);
    return { text: d.title + "\nSchritt " + (index + 1) + " · " + d.steps[index], choices, draft: d };
  }
  const next = !choice && text ? correct(d, text, today) : d;
  const offset = choice?.startsWith("draft ") ? Number(choice.slice(6)) : 0;
  return { ...preview(next, offset), draft: next };
}
