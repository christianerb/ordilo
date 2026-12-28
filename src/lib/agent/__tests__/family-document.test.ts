import { expect, it } from "vitest";
import { containsTerms, familyDocument, uniqueDocumentLine } from "../family-document";

it("requires every grounded term as a complete word, independent of case and Unicode composition", () => {
  expect(containsTerms("¿Dónde es la reunión del colegio?".normalize("NFD"),["REUNIÓN","colegio"])).toBe(true);
  expect(containsTerms("Wandertag",["Tag"])).toBe(false);
  expect(containsTerms("Algebra",["Algebra","Reise"])).toBe(false);
  expect(containsTerms("Anything",[])).toBe(false);
  expect(familyDocument.safeParse({ anchor: null, steps: ["children"], terms: ["*"] }).success).toBe(false);
});

it("checks uniqueness past preview and passage limits across all eligible documents", () => {
  const end = "Reunión en el patio.";
  const doc = { id:"a",ocr_text:"Otra línea.\n".repeat(500) + end };
  const lookup = (text: string) => uniqueDocumentLine([{ ...doc,ocr_text:text }],["reunión"]);
  expect(lookup(doc.ocr_text)).toEqual({id:"a",text:end});
  expect(lookup("Reunión en casa.\n"+doc.ocr_text)).toBeUndefined();
  expect(uniqueDocumentLine([doc,{...doc,id:"b"}],["reunión"])).toBeUndefined();
  expect(lookup(end+"\n"+"x".repeat(100_000))).toBeUndefined();
});
