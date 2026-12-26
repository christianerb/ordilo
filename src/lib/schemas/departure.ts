import { z } from "zod";

const time = z.iso.time({ precision: -1 }).transform((value) => {
  const [hour, minute] = value.split(":").map(Number);
  return hour * 60 + minute;
});
const minutes = z
  .string()
  .regex(/^\d{1,3}$/)
  .transform(Number);

export const departureInput = z.object({
  closing: time,
  handover: minutes,
  buffer: minutes,
  finish: z.union([z.literal(""), time]),
  route: z.discriminatedUnion("mode", [
    z.object({ mode: z.literal("direct"), travel: minutes }),
    z.object({
      mode: z.literal("transit"),
      departure: time,
      toStop: minutes,
      ride: minutes,
      fromStop: minutes,
    }),
  ]),
});

export function clockTime(value: number) {
  return [Math.floor(value / 60), value % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
}

// All times are on the same local day. Never wrap a negative result to tonight.
export function planDeparture(input: z.output<typeof departureInput>) {
  const { closing, handover, buffer, finish, route } = input;
  const atDoor = closing - handover;
  const travel =
    route.mode === "direct"
      ? route.travel
      : route.toStop + route.ride + route.fromStop;
  const latest = atDoor - buffer - travel;
  if (latest < 0) return { kind: "previousDay" } as const;
  const leave =
    route.mode === "direct" ? latest : route.departure - route.toStop;
  if (leave < 0) return { kind: "previousDay" } as const;
  if (route.mode === "transit" && leave > latest) {
    return {
      kind: "tooLate",
      lastConnection: clockTime(latest + route.toStop),
      missing: leave - latest,
    } as const;
  }
  return {
    kind: "ok",
    leave: clockTime(leave),
    arrival: clockTime(leave + travel),
    atDoor: clockTime(atDoor),
    margin: finish === "" ? null : leave - finish,
  } as const;
}
