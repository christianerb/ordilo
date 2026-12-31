import { z } from "zod";
import { key as fold } from "./calendar-rules";
import { languageTag } from "./locale";
import { wholeWords } from "./whole-words";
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

// Stands in for a recognized date, time or amount, so the digits next to it stay visible.
const KNOWN = "\ue000";
// Numbers pasted from address books use comma, semicolon or pipe too.
const JOIN = String.raw`[\s\p{Cf}\p{Pd}(),;|·/.]*`;
const HOUR = String.raw`(?:[01]?\d|2[0-3])`;
const AMOUNT = String.raw`(?:[1-9]\d{0,2}(?:\.\d{3})+|[1-9]\d{0,3})(?:,\d{2})?`;
const dayFirst = /(?<!\d|\d\.)(\d{1,2})([./-])\s?(\d{1,2})(?:\2\s?((?:19|20)\d{2}|\d{2})|\.(?:\s?((?:19|20)\d{2}))?)(?!\d|\.\d)/gu;
const yearFirst = /(?<!\d|\d\.)((?:19|20)\d{2})-(\d{2})-(\d{2})(?!\d|\.\d)/gu;
const yearSpan = /(?<!\d|\d\.)((?:19|20)\d{2})\s?[/\p{Pd}]\s?((?:19|20)\d{2})(?!\d|\.\d)/gu;
// Comma lists of plausible years or of amounts read naturally in a sentence.
// A list that starts right after another digit group is a number, not a list.
const yearList = new RegExp(`(?<!\\d|\\d\\.|\\p{Nd}${JOIN})((?:19|20)\\d{2})(?:\\s?,\\s?(?:19|20)\\d{2}(?!\\d)){1,4}(?!\\d|\\.\\d)`, "gu");
const amountList = new RegExp(`(?<!\\p{Nd})(?:${AMOUNT}\\s?,\\s?)+${AMOUNT}(?=\\s?(?:€|Euro\\b))`, "gu");
// "12.03-14.03" without a year, unless more digits of a longer number follow.
const dayRange = new RegExp(
  String.raw`(?<!\p{Nd}${JOIN})(\d{1,2})\.(\d{1,2})\.?\s?\p{Pd}\s?(\d{1,2})\.(\d{1,2})\.?(?!${JOIN}\p{Nd}(?:${JOIN}\p{Nd}){2}|\d)`,
  "gu",
);
const clock = new RegExp(
  String.raw`(?<!\d|\d[.:])${HOUR}(?::[0-5]\d(?::[0-5]\d)?(?!\d|[.:]\d)|\.[0-5]\d(?=(?:\s?\p{Pd}\s?${HOUR}(?:\.[0-5]\d)?)?\s?Uhr\b))`,
  "giu",
);
const amount = new RegExp(String.raw`(?<!\d|\d[.,])${AMOUNT}(?:\s?\p{Pd}\s?${AMOUNT})?(?=\s?(?:€|Euro\b))`, "giu");
const numbers = new RegExp(
  [
    // Any decimal digit counts, not only the ASCII range.
    String.raw`\p{Nd}{5}`,
    // A number written in groups, or a code without spaces.
    String.raw`(?:\p{Nd}${JOIN}){7}`,
    String.raw`(?:\p{Nd}[^\p{Nd}\s]*){9}`,
    // Words between the groups do not hide a number that starts like a phone number.
    String.raw`(?:\+\p{Nd}\p{Nd}|(?<![\p{Nd}.,:])0\p{Nd}\p{Nd})(?:\P{Nd}*\p{Nd}){6}`,
    // Groups that only look like a date because of where they were split.
    String.raw`(?:\+\p{Nd}|\(0\)|(?<![\p{Nd}.,:])0[\s\p{Pd}]*\p{Nd}[\s\p{Pd}]*\p{Nd})(?:${JOIN}\p{Nd})*${JOIN}${KNOWN}`,
    String.raw`${KNOWN}${JOIN}(?!${HOUR}\.[0-5]\d(?!\.?\d))\p{Nd}(?:${JOIN}\p{Nd}){2,}(?!${JOIN}\p{Nd}|\s*[\p{L}€%,${KNOWN}])`,
  ].join("|"),
  "u",
);

function isDay(year: string, month: string, day: string) {
  const date = new Date(Date.UTC(+year, +month - 1, +day));
  return date.getUTCMonth() === +month - 1 && date.getUTCDate() === +day;
}

function withoutDates(text: string) {
  return text
    .replace(yearFirst, (match: string, year: string, month: string, day: string) =>
      isDay(year, month, day) ? KNOWN : match,
    )
    .replace(
      dayFirst,
      (match: string, day: string, sign: string, month: string, joined?: string, spaced?: string) => {
        const year = joined ?? spaced ?? "2000";
        return isDay(year, month, day) || (sign === "/" && isDay(year, day, month)) ? KNOWN : match;
      },
    )
    .replace(yearSpan, (match: string, from: string, through: string) => (from <= through ? KNOWN : match))
    .replace(yearList, KNOWN)
    .replace(clock, KNOWN)
    .replace(amountList, KNOWN)
    .replace(amount, KNOWN)
    .replace(dayRange, (match: string, day: string, month: string, toDay: string, toMonth: string) =>
      isDay("2000", month, day) && isDay("2000", toMonth, toDay) ? KNOWN : match,
    );
}

export function safe(text: string) {
  return (
    line.safeParse(text).success &&
    redactPII(redactSecretsForStorage(text)) === text &&
    !/(?:https?:|www\.|[\w.-]+@)/iu.test(text) &&
    !numbers.test(withoutDates(text))
  );
}

// Short search phrases only select whole words. Keep the text out of the model.
export function mentions(text: string, anchor: string) {
  const needle = fold(anchor);
  return /[\p{L}\p{N}]/u.test(needle) && wholeWords(fold(text))(needle);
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
