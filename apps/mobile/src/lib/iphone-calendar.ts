import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import { randomUUID } from "expo-crypto";
import { z } from "zod";
import { apiJson, ApiError } from "./api";

const deviceLink = z.object({ binding: z.string().uuid(), device: z.string().uuid(), calendar: z.string().min(1) });
type Link = z.infer<typeof deviceLink>;
const key = (user: string, family: string) => "ordilo.iphone." + user + "." + family;
const send = (payload: object) => apiJson("/api/connections/iphone", {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
});

// Resolve the native module lazily on iOS. Older binaries and Android must
// be able to launch even when CalendarNext is not installed.
function phoneModule(): typeof import("expo-calendar") {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- Metro must load this native module only after an iOS opt-in.
  return require("expo-calendar");
}

async function push(link: Link, operation: "start" | "refresh") {
  const { listEvents, EventStatus } = phoneModule();
  const now = Date.now();
  // Include the current Berlin day regardless of the phone's time zone.
  const from = new Date(now - 26 * 3600000);
  const until = new Date(now + 7 * 86400000);
  const events = (await listEvents([link.calendar], from, until))
    .filter(e => e.status !== EventStatus.CANCELED && e.calendarId === link.calendar)
    .map(e => ({
      start: new Date(e.startDate).toISOString(), end: new Date(e.endDate).toISOString(),
      title: (e.title ?? "").slice(0,100), allDay: !!e.allDay,
    }));
  events.sort((a, b) => a.start.localeCompare(b.start));
  const incompleteFrom = events[80]?.start;
  await send({ binding: link.binding, device: link.device, operation,
    data: { from, until, events: events.slice(0, 80), incompleteFrom } });
}

export async function connectPhone(user: string, family: string, binding: string) {
  const calendar = phoneModule();
  if (!(await calendar.requestCalendarPermissions()).granted) throw Error("No permission");
  const choice = await calendar.presentPicker();
  if (!choice) return false;
  const link = { binding, device: randomUUID(), calendar: choice.id };
  await push(link, "start");
  try {
    await SecureStore.setItemAsync(key(user,family), JSON.stringify(link));
  } catch (error) {
    await send({ operation: "stop", binding, device: link.device });
    throw error;
  }
  return true;
}

export async function disconnectPhone(user: string, family: string, binding: string) {
  await send({ operation: "stop", binding });
  const entry = await SecureStore.getItemAsync(key(user,family));
  if (entry && deviceLink.parse(JSON.parse(entry)).binding === binding)
    await SecureStore.deleteItemAsync(key(user,family));
}

// Only an explicit picker result can start sharing. Background refresh never
// asks for permission, re-links after revocation or chooses another calendar.
export async function refreshPhone(user: string, family: string) {
  if (Platform.OS !== "ios") return;
  const id = key(user,family);
  const entry = await SecureStore.getItemAsync(id);
  if (!entry) return;
  const link = deviceLink.parse(JSON.parse(entry));
  try {
    await send({ binding: link.binding, device: link.device, operation: "check" });
    const calendar = phoneModule();
    if ((await calendar.getCalendarPermissions()).granted) {
      await push(link, "refresh");
      return;
    }
    await send({ binding: link.binding, device: link.device, operation: "stop" });
  } catch (error) {
    if (!(error instanceof ApiError && error.status === 403)) return;
  }
  if (entry === await SecureStore.getItemAsync(id)) await SecureStore.deleteItemAsync(id);
}
