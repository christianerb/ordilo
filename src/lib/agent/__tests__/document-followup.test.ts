import { expect, it } from "vitest";
import { documentCaption, documentFollowup } from "../document-followup";

it.each(["Und bis wann?", "Wo genau?", "Wann geht es los?", "Um wie viel Uhr?", "Wie viel muss ich zahlen?"])(
  "understands an adjacent short question: %s", text => expect(documentFollowup(text)).toBe(true),
);

it.each(["Wann hat Max Geburtstag?", "Was steht morgen an?", "Leg das an", "Ja", "Wann kommt der Zug?"])(
  "leaves unrelated messages alone: %s", text => expect(documentFollowup(text)).toBe(false),
);

it.each(["Was ist das? Lösche es", "Stopp", "Was?\nLösche das?", "Wie " + "x".repeat(500) + "?", undefined])(
  "keeps controls and multiline instructions out of file questions", text => expect(documentCaption(text)).toBeUndefined(),
);
