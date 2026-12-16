import { DEFAULT_FAMILY_NAME, onboardingEntry, validateFamilyName } from "../lib/onboarding";
import { formatFamilyTitle } from "../lib/family";

it("can create a family immediately without duplicating its prefix", () => {
  expect(validateFamilyName(DEFAULT_FAMILY_NAME).success).toBe(true);
  expect(formatFamilyTitle(DEFAULT_FAMILY_NAME)).toBe("Unsere Familie");
});

it("distinguishes camera, imports and browsing without claiming an upload", () => {
  expect(onboardingEntry("camera")).toBe("scan");
  expect(onboardingEntry("file")).toBe("import");
  expect(onboardingEntry("photos")).toBe("import");
  expect(onboardingEntry("family")).toBe("browse");
  expect(onboardingEntry("browse")).toBe("browse");
});
