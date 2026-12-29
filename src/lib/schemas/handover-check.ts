import { clockTime, minutes } from "./clock-time";

export type Handover = {
  shift: string;
  travel: string;
  care: string;
  from: string;
  until: string;
  confirmed: boolean;
};

export function clock(value: number) {
  const two = (n: number) => String(n).padStart(2, "0");
  return two(Math.floor(value / 60)) + ":" + two(value % 60);
}

type Interval = [start: number, end: number];
type Result =
  | {
      error: string;
      arrival?: never;
      gap?: never;
      open?: never;
      overlap?: never;
    }
  | {
      arrival: number;
      gap: number;
      open: Interval[];
      error?: string;
      overlap?: boolean;
      buffer?: number;
      handover?: number;
    };

export function checkHandover(plan: Handover): Result {
  const shift = clockTime.safeParse(plan.shift);
  const care = clockTime.safeParse(plan.care);
  if (!shift.success || !care.success || !/^\d{1,3}$/.test(plan.travel)) {
    return { error: "Gib beide Uhrzeiten und den Weg in ganzen Minuten ein." };
  }
  const arrival = minutes(shift.data) + Number(plan.travel);
  if (arrival >= 24 * 60) {
    return {
      error:
        "Die Ankunft liegt am nächsten Tag. Prüfe die Zeiten für einen einzelnen Tag.",
    };
  }
  const end = minutes(care.data);
  const gap = arrival - end;
  const base = { arrival, gap };
  if (gap <= 0) return { ...base, open: [] };

  const uncovered: Interval[] = [[end, arrival]];
  const from = clockTime.safeParse(plan.from);
  const until = clockTime.safeParse(plan.until);
  const hasTimes = plan.from !== "" || plan.until !== "";
  if (!from.success || !until.success || from.data >= until.data) {
    return {
      ...base,
      error: hasTimes
        ? "Prüfe beide Zeiten der Vertretung. Das Ende muss am selben Tag nach dem Beginn liegen."
        : undefined,
      open: uncovered,
    };
  }

  const start = minutes(from.data);
  const finish = minutes(until.data);
  const overlap = start < arrival && finish > end;
  if (!plan.confirmed || !overlap) return { ...base, open: uncovered, overlap };

  // A short confirmation in the middle leaves two separate intervals open.
  const open: Interval[] = [];
  if (start > end) open.push([end, start]);
  if (finish < arrival) open.push([finish, arrival]);
  return {
    ...base,
    open,
    overlap,
    buffer: finish - arrival,
    handover: end - start,
  };
}
