import { z } from "zod";
import { languageTag } from "./locale";
import { redactPII, redactSecretsForStorage } from "@/lib/ai/pii-redact";

const category = z.enum(["experience", "decision", "open", "preference", "fact"]);
const line = z
  .string()
  .trim()
  .min(2)
  .max(200)
  .regex(/^[^\p{Cc}\u202a-\u202e\u2066-\u2069<>]+$/u);
const timestamp = z.iso.datetime();
const source = z.string().regex(/^[a-f0-9]{64}$/u);
const episode = z.strictObject({
  category,
  text: line,
  recorded: timestamp,
  expires: timestamp,
  source,
  correctedFrom: timestamp.optional(),
});
export const episodes = z.array(episode).max(10);
export type Episode = z.infer<typeof episode>;
export const episodeQuery = z.strictObject({
  action: z.enum(["save", "find", "replace", "forget", "list"]),
  permission: z
    .enum(["explicit", "unclear", "sensitive"])
    .describe(
      "Explicit only for a direct, ordinary, private request about the speaker's own timeline. Never store credentials, sensitive personal or third-party disclosures. Mark them sensitive.",
    ),
  category,
  language: languageTag,
  anchor: line
    .nullable()
    .describe(
      "For find, replace and forget copy a distinctive search phrase exactly from current. Do not invent a name or a previous value.",
    ),
  text: line
    .nullable()
    .describe(
      "For save or replace copy a complete first-person statement verbatim from current, without the command. No interpretation or summary.",
    ),
  days: z
    .int()
    .min(1)
    .max(90)
    .nullable()
    .describe("Explicit retention in days. Null unless stated. Do not convert an event date to retention."),
});
export type EpisodeQuery = z.infer<typeof episodeQuery>;
export const episodeChange = z.strictObject({
  kind: z.literal("episode"),
  expected: z.uuid().nullable(),
  language: languageTag,
  previous: source.nullable(),
  next: episode.nullable(),
});
export type EpisodeChange = z.infer<typeof episodeChange>;
export function activeEpisodes(history: Episode[] | undefined, now: Date) {
  return (history ?? []).filter(
    (e) => Date.parse(e.recorded) <= now.getTime() && Date.parse(e.expires) > now.getTime(),
  );
}

function safe(text: string) {
  return (
    line.safeParse(text).success &&
    redactPII(redactSecretsForStorage(text)) === text &&
    !/(?:https?:|www\.|[\w.-]+@|\d{5}|(?:\d\D*){9})/iu.test(text)
  );
}

const fold = (s: string) => s.normalize("NFC").toLowerCase().trim().replace(/\s+/gu, " ");
// Short search phrases only select whole words. Keep the text out of the model.
function mentions(text: string, anchor: string) {
  const needle = fold(anchor);
  if (!needle || !/[\p{L}\p{N}]/u.test(needle)) return false;
  const haystack = fold(text);
  if (haystack === needle) return true;
  const cuts = new Set(
    Array.from(new Intl.Segmenter(undefined, { granularity: "word" }).segment(haystack), (s) => s.index),
  );
  cuts.add(haystack.length);
  for (let i = haystack.indexOf(needle); i >= 0; i = haystack.indexOf(needle, i + 1)) {
    if (cuts.has(i) && cuts.has(i + needle.length)) return true;
  }
  return false;
}

export function prepareEpisode(
  query: EpisodeQuery,
  current: string,
  history: Episode[],
  expected: string | null,
  source: string,
  now: Date,
) {
  const { action, anchor, text, language, days } = query;
  if (query.permission !== "explicit") return { error: "unsafe" } as const;
  if (
    action === "list" ||
    ((action === "find" || action === "forget") && (text !== null || days !== null)) ||
    (action === "save" && anchor !== null)
  )
    return { error: "unsafe" } as const;
  const active = activeEpisodes(history, now);
  let prior: Episode | undefined;
  if (action !== "save") {
    if (!anchor || !current.includes(anchor) || !mentions(current, anchor) || !safe(anchor))
      return { error: "anchor" } as const;
    const matches = active.filter((e) => mentions(e.text, anchor));
    if (matches.length !== 1) return { error: matches.length ? "ambiguous" : "missing" } as const;
    prior = matches[0];
    if (action === "find") return { found: prior } as const;
  }
  let next: Episode | null = null;
  if (action !== "forget") {
    if (!text || !current.includes(text) || !safe(text) || !mentions(current, text))
      return { error: "unsafe" } as const;
    if (active.some((e) => fold(e.text) === fold(text))) return { error: "duplicate" } as const;
    if (!prior && active.length >= 10) return { error: "full" } as const;
    // Correcting a fact does not silently reset the original expiration.
    const expiry =
      prior && !days ? prior.expires : new Date(now.getTime() + (days ?? 42) * 86400000).toISOString();

    next = episode.parse({
      category: query.category,
      text,
      recorded: now.toISOString(),
      expires: expiry,
      source,
      correctedFrom: prior?.recorded,
    });
  }
  const change = episodeChange.parse({
    kind: "episode",
    previous: prior?.source ?? null,
    next,
    expected,
    language,
  });
  return { change, prior } as const;
}

export function applyEpisode(change: EpisodeChange, history: Episode[], revision: string | null, now: Date) {
  if (change.expected !== revision || (!change.next && !change.previous)) return;
  const active = activeEpisodes(history, now);
  if (change.previous && active.filter((e) => e.source === change.previous).length !== 1) return;
  const result = active.filter((e) => e.source !== change.previous);
  if (change.next) {
    if (
      !safe(change.next.text) ||
      !activeEpisodes([change.next], now).length ||
      result.some((e) => e.source === change.next?.source || fold(e.text) === fold(change.next!.text))
    )
      return;
    result.push(change.next);
  }
  return episodes.safeParse(result).data;
}
