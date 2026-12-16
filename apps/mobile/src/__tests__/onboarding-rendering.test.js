/* global jest, it, expect, beforeEach */
import React from "react";
import renderer, { act } from "react-test-renderer";
import Onboarding from "../../app/onboarding";
import { createFamily, completeOnboarding } from "../lib/onboarding-actions";

const mockRouter = { replace: jest.fn(), push: jest.fn() };
const mockFamily = { family: null, refresh: jest.fn() };
jest.mock("expo-router", () => ({ useRouter: () => mockRouter }));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ bottom: 0 }),
}));
jest.mock("react-native-reanimated", () => ({
  __esModule: true,
  default: { View: "View" },
  useReducedMotion: () => true,
}));
jest.mock("lucide-react-native", () => ({
  Camera: "Camera",
  FileText: "FileText",
  Images: "Images",
  Users: "Users",
}));
jest.mock("../theme/motion", () => ({
  stepEntering: jest.fn(),
  stepExiting: jest.fn(),
}));
jest.mock("../components/ui", () => ({
  OrdiloButton: "Button",
  Screen: "Screen",
}));
jest.mock("../components/first-value-example", () => ({
  FirstValueExample: "Example",
}));
jest.mock("../components/ordilo-character", () => ({
  OrdiloCharacter: "Character",
}));
jest.mock("../lib/family-context", () => ({ useFamily: () => mockFamily }));
jest.mock("../lib/feedback", () => ({ success: jest.fn() }));
jest.mock("../lib/onboarding-actions", () => ({
  createFamily: jest.fn(),
  completeOnboarding: jest.fn(),
}));

const family = { id: "f1", name: "Unsere Familie" };
beforeEach(() => {
  jest.clearAllMocks();
  mockFamily.family = null;
  createFamily.mockResolvedValue({ success: true, data: family });
  completeOnboarding.mockResolvedValue({ success: true });
});

it.each([
  ["Brief fotografieren", "camera", "scan"],
  ["Foto auswählen", "photos", "import"],
  ["PDF auswählen", "file", "import"],
  ["Erstmal umschauen", null, "browse"],
  ["Familie ergänzen", "family", "browse"],
])(
  "creates a family in one tap and handles %s",
  async (label, source, entry) => {
    let tree;
    await act(async () => {
      tree = renderer.create(<Onboarding />);
    });
    const press = async (title) =>
      act(async () => tree.root.findByProps({ title }).props.onPress());
    await press("Familie erstellen");
    expect(createFamily).toHaveBeenCalledWith("Unsere Familie");
    expect(completeOnboarding).not.toHaveBeenCalled();
    await press(label);
    expect(completeOnboarding).toHaveBeenCalledWith("f1", entry);
    expect(mockRouter.replace).toHaveBeenCalledWith("/(tabs)");
    if (!source) expect(mockRouter.push).not.toHaveBeenCalled();
    else
      expect(mockRouter.push).toHaveBeenCalledWith(
        source === "family"
          ? "/familie"
          : { pathname: "/scan", params: { auto: source } },
      );
    await act(async () => tree.unmount());
  },
);

it("resumes at the choice and does not launch a picker if saving fails", async () => {
  mockFamily.family = family;
  completeOnboarding.mockResolvedValueOnce({
    success: false,
    error: "Bitte erneut versuchen",
  });
  let tree;
  await act(async () => {
    tree = renderer.create(<Onboarding />);
  });
  await act(async () =>
    tree.root.findByProps({ title: "PDF auswählen" }).props.onPress(),
  );
  expect(createFamily).not.toHaveBeenCalled();
  expect(mockRouter.push).not.toHaveBeenCalled();
  expect(
    tree.root.findByProps({ accessibilityRole: "alert" }).props.children,
  ).toBe("Bitte erneut versuchen");
  await act(async () => tree.unmount());
});
