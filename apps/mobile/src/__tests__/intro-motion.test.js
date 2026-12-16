/* global jest, it, expect, beforeEach, afterEach */
import React from "react";
import renderer, { act } from "react-test-renderer";
import { Modal, Platform } from "react-native";
import IntroScreen from "../../app/(auth)/einstieg";

const mockPush = jest.fn();
let mockReduced = false;
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ bottom: 0 }),
}));
jest.mock("react-native-reanimated", () => ({
  useReducedMotion: () => mockReduced,
}));
jest.mock("../components/onboarding-art", () => ({
  BrushStroke: "BrushStroke",
  PaperWash: "PaperWash",
}));
jest.mock("../components/auth-hero-illustration", () => ({
  AuthHeroIllustration: "Hero",
}));
jest.mock("../components/ui", () => ({
  OrdiloButton: "Button",
  Screen: "Screen",
}));
jest.mock("../components/first-value-example", () => ({
  FirstValueExample: "Demo",
}));

const original = Platform.OS;
let tree;
beforeEach(() => {
  mockPush.mockClear();
  mockReduced = false;
});
afterEach(() => {
  act(() => tree?.unmount());
  Platform.OS = original;
});
async function openDemo(os) {
  Platform.OS = os;
  await act(async () => {
    tree = renderer.create(<IntroScreen />);
  });
  act(() =>
    tree.root.findByProps({ title: "Beispiel ansehen" }).props.onPress(),
  );
  return () => tree.root.findByType(Modal).props;
}

it.each([false, true])(
  "waits for iOS dismissal exactly once, reduced motion %s",
  async (reduced) => {
    mockReduced = reduced;
    const modal = await openDemo("ios");
    expect(modal().animationType).toBe(reduced ? "fade" : "slide");
    expect(modal().allowSwipeDismissal).toBe(!reduced);
    act(() => tree.root.findByType("Demo").props.onContinue());
    expect(modal().visible).toBe(false);
    expect(mockPush).not.toHaveBeenCalled();
    act(() => {
      modal().onDismiss();
      modal().onDismiss();
    });
    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(mockPush).toHaveBeenCalledWith("/(auth)/login");
  },
);

it("swiping the demo away stays on the intro", async () => {
  const modal = await openDemo("ios");
  act(() => modal().onRequestClose());
  act(() => modal().onDismiss());
  expect(modal().visible).toBe(false);
  expect(mockPush).not.toHaveBeenCalled();
});

it("Android does not wait for an iOS callback", async () => {
  const modal = await openDemo("android");
  act(() => tree.root.findByType("Demo").props.onContinue());
  expect(modal().visible).toBe(false);
  expect(mockPush).toHaveBeenCalledTimes(1);
});
