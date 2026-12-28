import { describe, expect, it } from "vitest";
import type { Memory } from "../memory";
import { applyHouseholdNote, isEligibleHouseholdText, isHouseholdContactPhoneText } from "../observe-household";

const emptyMemory: Memory = { version: 1, notes: [] };

describe("implicit household memory extraction", () => {
  it("filters out short acknowledgements and accepts natural household statements", () => {
    expect(isEligibleHouseholdText("Ok")).toBe(false);
    expect(isEligibleHouseholdText("Passt!")).toBe(false);
    expect(isEligibleHouseholdText("Super danke")).toBe(false);
    expect(isEligibleHouseholdText("Unser Kinderarzt ist Dr. Müller.")).toBe(true);
    expect(isEligibleHouseholdText("Der Ersatzschlüssel liegt im Flur.")).toBe(true);
  });

  it("adds practical household facts grounded in the message", () => {
    const added = applyHouseholdNote(emptyMemory, "Unser neuer Kinderarzt ist Dr. Müller.", {
      intent: "add",
      note: "Kinderarzt: Dr. Müller",
      replaceIndex: null,
    });
    expect(added?.notes).toEqual(["Kinderarzt: Dr. Müller"]);

    const second = applyHouseholdNote(added!, "Der Ersatzschlüssel fürs Gartenhaus liegt hinter dem Stromkasten.", {
      intent: "add",
      note: "Ersatzschlüssel Gartenhaus: hinter dem Stromkasten",
      replaceIndex: null,
    });
    expect(second?.notes).toEqual([
      "Kinderarzt: Dr. Müller",
      "Ersatzschlüssel Gartenhaus: hinter dem Stromkasten",
    ]);
  });

  it("updates and removes existing notes on natural corrections and resolutions", () => {
    const mem: Memory = {
      version: 1,
      notes: ["Kinderarzt: Dr. Müller", "Waschmaschine macht beim Schleudern Geräusche"],
    };

    const replaced = applyHouseholdNote(mem, "Ach, unser Kinderarzt ist jetzt Dr. Weber.", {
      intent: "replace",
      note: "Kinderarzt: Dr. Weber",
      replaceIndex: 0,
    });
    expect(replaced?.notes).toEqual([
      "Kinderarzt: Dr. Weber",
      "Waschmaschine macht beim Schleudern Geräusche",
    ]);

    const removed = applyHouseholdNote(replaced!, "Die Waschmaschine läuft wieder normal!", {
      intent: "remove",
      note: "",
      replaceIndex: 1,
    });
    expect(removed?.notes).toEqual(["Kinderarzt: Dr. Weber"]);
  });

  it("rejects ungrounded, duplicate, credential-like, or out-of-bounds observations", () => {
    const mem: Memory = { version: 1, notes: ["Müllabfuhr: mittwochs"] };

    // Ungrounded hallucination
    expect(applyHouseholdNote(mem, "Wir waren heute auf dem Spielplatz.", {
      intent: "add",
      note: "Kinderarzt: Dr. Müller",
      replaceIndex: null,
    })).toBeUndefined();

    // Case-insensitive duplicate
    expect(applyHouseholdNote(mem, "Müllabfuhr ist mittwochs", {
      intent: "add",
      note: "müllabfuhr: mittwochs",
      replaceIndex: null,
    })).toBeUndefined();

    // Credentials / sensitive data
    expect(applyHouseholdNote(mem, "Das WLAN Passwort ist geheim", {
      intent: "add",
      note: "WLAN Passwort: geheim",
      replaceIndex: null,
    })).toBeUndefined();

    expect(applyHouseholdNote(mem, "Kontakt info@example.com", {
      intent: "add",
      note: "Kontakt: info@example.com",
      replaceIndex: null,
    })).toBeUndefined();

    // Grounded contact phone numbers ARE allowed so parents can tap to call
    const withPhone = applyHouseholdNote(mem, "Unser Kinderarzt heißt Dr. Weber, Tel 040 123456.", {
      intent: "add",
      note: "Kinderarzt: Dr. Weber, Tel. 040 123456",
      replaceIndex: null,
    });
    expect(withPhone?.notes).toEqual(["Müllabfuhr: mittwochs", "Kinderarzt: Dr. Weber, Tel. 040 123456"]);
    expect(isHouseholdContactPhoneText("Unser Kinderarzt heißt Dr. Weber, Tel 040 123456")).toBe(true);
    expect(isHouseholdContactPhoneText("Kita Sonnenschein +49 40 987654")).toBe(true);
    expect(isHouseholdContactPhoneText("Ari 123456")).toBe(false);

    // Altered phone digits or non-phone numeric codes must still be rejected
    expect(applyHouseholdNote(mem, "Unser Kinderarzt heißt Dr. Weber, Tel 040 123456.", {
      intent: "add",
      note: "Kinderarzt: Dr. Weber, Tel. 040 999999",
      replaceIndex: null,
    })).toBeUndefined();

    expect(applyHouseholdNote(mem, "Kundennummer 123456 für den Vertrag", {
      intent: "add",
      note: "Kundennummer: 123456",
      replaceIndex: null,
    })).toBeUndefined();

    // Invalid replace/remove index
    expect(applyHouseholdNote(mem, "Müllabfuhr jetzt donnerstags", {
      intent: "replace",
      note: "Müllabfuhr: donnerstags",
      replaceIndex: 5,
    })).toBeUndefined();

    expect(applyHouseholdNote(mem, "Erledigt", {
      intent: "remove",
      note: "",
      replaceIndex: 3,
    })).toBeUndefined();

    // Respects maxNotes capacity
    const full: Memory = {
      version: 1,
      notes: Array.from({ length: 200 }, (_, i) => `Notiz ${i + 1}`),
    };
    expect(applyHouseholdNote(full, "Unser Steuerberater heißt Herr Klein.", {
      intent: "add",
      note: "Steuerberater: Herr Klein",
      replaceIndex: null,
    })).toBeUndefined();
  });
});
