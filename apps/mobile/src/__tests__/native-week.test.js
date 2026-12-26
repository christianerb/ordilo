/* global jest, it, expect */
import React from "react";
import renderer, { act } from "react-test-renderer";
import { NativeWeek } from "../components/native-week";
import { apiFetch } from "../lib/api";
import { secureStorage } from "../lib/secure-storage";
const mockRemove = jest.fn();
jest.mock("../lib/api", () => ({ apiFetch: jest.fn() }));
jest.mock("../lib/secure-storage", () => ({
  secureStorage: { getItem: jest.fn().mockResolvedValue(null), setItem: jest.fn(), removeItem: jest.fn() },
}));
jest.mock("../lib/supabase", () => ({
  getSupabase: () => ({
    removeChannel: mockRemove,
    channel: () => ({ on: jest.fn(), subscribe: jest.fn() }),
  }),
}));
jest.mock("expo-crypto", () => ({ randomUUID: () => "op-1" }));
jest.mock("lucide-react-native", () => ({ Check: () => null, Circle: () => null }));
it("checks out the family list from a secure queue and removes live listeners", async () => {
  const ticket = "a".repeat(64);
  const item = {
    ticket,
    key: "Stück|brot",
    name: "Brot",
    amount: 1,
    unit: "Stück",
    group: "Backwaren",
    reasons: ["Frühstück"],
    estimate: null,
    mine: false,
    owner: null,
  };
  const response = (list) => ({
    ok: true,
    status: 200,
    json: async () => ({
      revision: "rev",
      legacy: null,
      start: "2026-03-23",
      through: "2026-03-29",
      cart: { list, estimate: 0, unknown: list.length },
    }),
  });
  apiFetch.mockResolvedValueOnce(response([item])).mockResolvedValueOnce(response([]));
  let tree;
  await act(async () => {
    tree = renderer.create(<NativeWeek actor="anna" family="f1" />);
  });
  try {
    const checkbox = () =>
      tree.root.findAll((e) => e.props.accessibilityRole === "checkbox" && !!e.props.onPress);
    expect(checkbox()[0].props.accessibilityLabel).toBe("Brot");
    await act(async () => {
      checkbox()[0].props.onPress();
    });
    expect(secureStorage.setItem.mock.calls[0][0]).toContain("anna.f1");
    expect(secureStorage.setItem.mock.calls[0][1]).not.toMatch(/Brot|Frühstück/);
    expect(JSON.parse(apiFetch.mock.calls[1][1].body)).toMatchObject({
      family: "f1",
      id: "op-1",
      command: { type: "checkout", tickets: [ticket] },
    });
    expect(checkbox()).toHaveLength(0);
  } finally {
    await act(async () => tree.unmount());
  }
  expect(mockRemove).toHaveBeenCalledTimes(1);
}, 30000);
it("allows a missed dinner to be recorded before using its leftovers", async () => {
  const snapshot = {
    changes: [],
    start: "2026-03-23",
    through: "2026-03-29",
    today: "2026-03-24",
    revision: "v1",
    legacy: null,
    cart: { list: [], estimate: 0, unknown: 0 },
    days: ["2026-03-23", "2026-03-25"].map((day) => ({
      day,
      people: 3,
      schedule: [],
      conflicts: [],
      meals: [
        { slot: "Abend", title: "Suppe", recipe: "soup", cooked: false, minutes: 35, people: 3, extra: 3 },
      ],
    })),
  };
  const response = { ok: true, status: 200, json: async () => snapshot };
  apiFetch.mockClear().mockResolvedValueOnce(response).mockResolvedValueOnce(response);
  let tree;
  await act(async () => {
    tree = renderer.create(<NativeWeek actor="anna" family="f1" />);
  });
  try {
    await act(async () => tree.root.findByProps({ name: "Plan" }).props.press());
    const cook = tree.root.findAllByProps({ name: "Gekocht" });
    expect(cook).toHaveLength(1);
    expect(tree.root.findAllByProps({ name: "Tauschen" })).toHaveLength(1);
    await act(async () => cook[0].props.press());
    expect(JSON.parse(apiFetch.mock.calls[1][1].body).command).toEqual({
      type: "cook",
      day: "2026-03-23",
      slot: "Abend",
    });
  } finally {
    await act(async () => tree.unmount());
  }
});
