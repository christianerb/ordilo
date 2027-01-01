import { z } from "zod";
import { clockTime, minutes } from "./clock-time";

export const interval = z
  .object({ from: clockTime, until: clockTime })
  .refine(({ from, until }) => from < until);
export type Times = z.input<typeof interval>;
export type Offer = Times & { confirmed: boolean };
export type ClosureDay = {
  free: boolean;
  need: Times;
  offers: Offer[];
};
type Segment = Times & { covered: boolean };

export function duration({ from, until }: Times) {
  return minutes(until) - minutes(from);
}

export function checkClosure(day: ClosureDay) {
  if (day.free) return { state: "free" } as const;
  const need = interval.safeParse(day.need);
  const offers = day.offers.map((offer) => {
    if (!offer.from && !offer.until && !offer.confirmed) return null;
    const times = interval.safeParse(offer);
    return times.success
      ? { ...times.data, confirmed: offer.confirmed }
      : ("invalid" as const);
  });
  if (!day.need.from && !day.need.until && offers.every((o) => !o))
    return { state: "blank" } as const;
  if (!need.success || offers.includes("invalid")) {
    return {
      state: "invalid",
      field: !need.success ? 0 : offers.indexOf("invalid") + 1,
    } as const;
  }
  // Split only at confirmed boundaries within the requested window.
  const slots = offers.filter((o): o is Offer => !!o && o !== "invalid");
  const fixed = slots
    .filter((o) => o.confirmed)
    .sort((a, b) => a.from.localeCompare(b.from));
  const segments: Segment[] = [];
  let cursor = need.data.from;
  const append = (until: string, covered: boolean) => {
    if (until <= cursor) return;
    const last = segments.at(-1);
    if (last?.covered === covered) last.until = until;
    else segments.push({ from: cursor, until, covered });
    cursor = until;
  };
  for (const slot of fixed) {
    if (slot.from >= need.data.until) break;
    append(slot.from, false);
    append(slot.until < need.data.until ? slot.until : need.data.until, true);
  }
  append(need.data.until, false);
  const gaps = segments.filter((s) => !s.covered);
  return {
    state: "planned",
    need: need.data,
    slots,
    segments,
    gaps,
    missing: gaps.reduce((sum, gap) => sum + duration(gap), 0),
  } as const;
}
