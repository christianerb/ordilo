/* global jest, describe, it, expect, beforeEach */
import React from "react";
import renderer, { act } from "react-test-renderer";
import { FamilyProfileSheet } from "../components/family-profile-sheet";
import { FirstFamilyInvite } from "../components/first-family-invite";
import { addMember } from "../lib/onboarding-actions";
import { getFamilyAccess } from "../lib/family-access";

const mockPush = jest.fn();
const mockLimit = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock("../components/ui", () => ({ OrdiloButton: "Button" }));
jest.mock("../components/sheet", () => ({
  OrdiloFormSheet: "Sheet",
  OrdiloFormField: "Field",
  OrdiloFormInput: "Input",
  OrdiloFormBody: "Body",
  OrdiloFormFooter: ({ primary }) => primary,
}));
jest.mock("../components/confirm-dialog", () => ({ ConfirmDialog: "Dialog" }));
jest.mock("../lib/onboarding-actions", () => ({ addMember: jest.fn() }));
jest.mock("../lib/family-access", () => ({ getFamilyAccess: jest.fn() }));
jest.mock("../lib/supabase", () => ({
  getSupabase: () => ({
    from: () => ({
      select() {
        return this;
      },
      eq() {
        return this;
      },
      limit: mockLimit,
    }),
  }),
}));

const family = { id: "f", name: "Unsere Familie" };
beforeEach(() => jest.clearAllMocks());

describe("family handoff", () => {
  it("preserves a draft on close and save failure and saves a child without an account", async () => {
    const saved = jest.fn();
    const close = jest.fn();
    let tree;
    await act(async () => {
      tree = renderer.create(
        <FamilyProfileSheet
          mode="person"
          family={family}
          onClose={close}
          onSaved={saved}
        />,
      );
    });
    const input = () => tree.root.findByType("Input").props;
    act(() => input().onChangeText("Emma"));
    act(() => tree.root.findByType("Sheet").props.onClose());
    expect(tree.root.findByType("Dialog").props.visible).toBe(true);
    act(() => tree.root.findByType("Dialog").props.onCancel());
    addMember
      .mockResolvedValueOnce({ success: false, error: "Fehler" })
      .mockResolvedValueOnce({ success: true });
    await act(async () => tree.root.findByType("Button").props.onPress());
    expect(saved).not.toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
    expect(input().value).toBe("Emma");
    await act(async () => tree.root.findByType("Button").props.onPress());
    expect(addMember).toHaveBeenCalledWith("f", {
      name: "Emma",
      role: "Kind",
      is_self: false,
    });
    expect(saved).toHaveBeenCalledTimes(1);
    await act(async () => tree.unmount());
  });

  it.each([
    [1, 1, 0, true],
    [2, 1, 0, false],
    [1, 2, 0, false],
    [1, 1, 1, false],
  ])(
    "offers explicit sharing for %i saved docs, %i accounts, %i links",
    async (docs, accounts, links, show) => {
      mockLimit.mockResolvedValue({ data: Array(docs).fill({ id: "d" }) });
      getFamilyAccess.mockResolvedValue({
        success: true,
        data: {
          members: Array(accounts).fill({ is_owner: true }),
          invites: Array(links),
        },
      });
      let tree;
      await act(async () => {
        tree = renderer.create(
          <FirstFamilyInvite familyId="f" documentId="d" />,
        );
      });
      expect(mockPush).not.toHaveBeenCalled();
      expect(tree.toJSON() !== null).toBe(show);
      if (show) {
        act(() =>
          tree.root.findByProps({ title: "Partner einladen" }).props.onPress(),
        );
        expect(mockPush).toHaveBeenCalledWith({
          pathname: "/familie",
          params: { invite: "1" },
        });
      }
      await act(async () => tree.unmount());
    },
  );
});
