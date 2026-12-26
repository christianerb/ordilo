import { Platform } from "react-native";
import { apiJson } from "../lib/api";
import { connectPhone, refreshPhone } from "../lib/iphone-calendar";
import { listEvents, getCalendarPermissions } from "expo-calendar";
import * as SecureStore from "expo-secure-store";

const binding = "b19800c3-2729-47ac-a649-53c6c6d54bcd";
jest.mock("expo-crypto", () => ({ randomUUID: () => "b19800c3-2729-47ac-a649-53c6c6d54bcc" }));
jest.mock("expo-secure-store", () => ({ getItemAsync: jest.fn(), setItemAsync: jest.fn(), deleteItemAsync: jest.fn() }));
jest.mock("../lib/api", () => ({ apiJson: jest.fn(), ApiError: class extends Error {} }));
jest.mock("expo-calendar", () => ({
  requestCalendarPermissions: jest.fn(async () => ({ granted: true })), getCalendarPermissions: jest.fn(),
  presentPicker: jest.fn(async () => ({ id: "one" })), EventStatus: { CANCELED: "canceled" },
  listEvents: jest.fn(async () => [
    { calendarId: "one", title: "Sport", notes: "privat", startDate: new Date(), endDate: new Date() },
    { calendarId: "one", title: "Ausfall", status: "canceled" },
    { calendarId: "two", title: "Anderer Kalender" },
  ]),
}));

it("shares only the picked calendar's title and time, stops on permission loss", async () => {
  const platform = Platform.OS;
  Platform.OS = "ios";
  try {
    await connectPhone("user", "family", binding);
    expect(listEvents).toHaveBeenCalledWith(["one"], expect.any(Date), expect.any(Date));
    const body = JSON.parse(String(jest.mocked(apiJson).mock.calls[0][1]?.body));
    expect(body.data.events).toEqual([{ title: "Sport", start: expect.any(String), end: expect.any(String), allDay: false }]);
    jest.mocked(SecureStore.getItemAsync).mockResolvedValue(jest.mocked(SecureStore.setItemAsync).mock.calls[0][1]);
    jest.mocked(getCalendarPermissions).mockResolvedValue({ granted: false } as Awaited<ReturnType<typeof getCalendarPermissions>>);
    await refreshPhone("user","family");
    expect(listEvents).toHaveBeenCalledTimes(1);
    expect(jest.mocked(apiJson).mock.calls.at(-1)?.[1]?.body).toContain('"stop"');
    expect(SecureStore.deleteItemAsync).toHaveBeenCalled();
  } finally { Platform.OS = platform; }
});
