import { DEFAULT_FAMILY_NAME, validateFamilyName } from "../lib/onboarding";
import { formatFamilyTitle } from "../lib/family";

it("can create a family immediately without duplicating its prefix", () => {
  expect(validateFamilyName(DEFAULT_FAMILY_NAME).success).toBe(true);
  expect(formatFamilyTitle(DEFAULT_FAMILY_NAME)).toBe("Unsere Familie");
});
