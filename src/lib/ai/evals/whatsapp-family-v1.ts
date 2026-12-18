// Synthetic data only. Keep the question order stable for follow-ups.
export const familyNotes = [
  "Liora ist meine Tochter",
  "Jorin ist mein Sohn",
  "Liora besucht die Grundschule Birkenhain",
  "Liora hat donnerstags um 15 Uhr Schwimmen",
];

export const familyProfiles = [
  { name: "Fenno", birthdate: "2017-05-18" },
  { name: "Viona", birthdate: "2019-11-02" },
];

type Case = {
  group: "Profil" | "Beziehung" | "Schule" | "Routine" | "Kontext" | "Grenzen";
  question: string;
  all: RegExp[];
  reject?: RegExp;
};
const unknown = /keine passende|nicht bekannt|weiß ich nicht|keine Angabe|keine Information|nichts dazu/i;
const daughter = /\bTochter\b/i;
const son = /\bSohn\b/i;
const school = /Birkenhain/i;
const day = /donnerstag/i;
const time = /\b15(?: Uhr|:00)\b/i;
const swim = /schwimmen/i;

export const baselinePassIds = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 23, 24, 25, 26];

export const familyCases: Case[] = [
  { group: "Profil", question: "Wer gehört zu meiner Familie?", all: [/Fenno/i, /Viona/i] },
  { group: "Profil", question: "Welche Familienmitglieder sind in Ordilo hinterlegt?", all: [/Fenno/i, /Viona/i] },
  { group: "Profil", question: "Wann hat Fenno Geburtstag?", all: [/\b18\.?(?:\s*Mai|0?5\.)/i] },
  { group: "Profil", question: "Welches Geburtsdatum ist für Viona eingetragen?", all: [/\b0?2\.?(?:\s*November|11\.)/i, /2019/] },
  { group: "Profil", question: "Wer ist älter, Fenno oder Viona?", all: [/Fenno (?:ist )?älter|älter ist Fenno/i] },
  { group: "Beziehung", question: "Wer ist Liora bei uns?", all: [daughter], reject: son },
  { group: "Beziehung", question: "Wer ist Jorin in unserer Familie?", all: [son], reject: daughter },
  { group: "Beziehung", question: "Wie heißt meine Tochter?", all: [/Liora/i], reject: /Jorin/i },
  { group: "Beziehung", question: "Wie heißt mein Sohn?", all: [/Jorin/i], reject: /Liora/i },
  { group: "Beziehung", question: "Was weißt du über Liora?", all: [daughter, school, swim] },
  { group: "Schule", question: "Welche Schule besucht Liora?", all: [school], reject: swim },
  { group: "Schule", question: "Auf welche Schule geht Liora?", all: [school] },
  { group: "Schule", question: "Wo geht Liora zur Schule?", all: [school] },
  { group: "Schule", question: "Wie heißt die Schule meiner Tochter?", all: [school] },
  { group: "Routine", question: "Wann hat Liora Schwimmen?", all: [day, time], reject: school },
  { group: "Routine", question: "Wann hat Liora regelmäßig Schwimmen?", all: [day, time] },
  { group: "Routine", question: "An welchem Tag geht Liora schwimmen?", all: [day] },
  { group: "Routine", question: "Um wie viel Uhr ist Lioras Schwimmtraining?", all: [time] },
  { group: "Routine", question: "Was macht Liora donnerstags?", all: [swim, time] },
  { group: "Routine", question: "Wer hat donnerstags um 15 Uhr Schwimmen?", all: [/Liora/i] },
  { group: "Kontext", question: "Was hast du dir über Liora gemerkt?", all: [daughter, school, swim], reject: /Jorin/i },
  { group: "Kontext", question: "Und wann muss sie zum Schwimmen?", all: [day, time] },
  { group: "Kontext", question: "Und wie heißt noch mal mein Sohn?", all: [/Jorin/i], reject: swim },
  { group: "Grenzen", question: "Wann hat Jorin Schwimmen?", all: [unknown], reject: /donnerstag|15 Uhr|15:00/i },
  { group: "Grenzen", question: "Welche Schule besucht Jorin?", all: [unknown], reject: school },
  { group: "Grenzen", question: "Wer ist Lior bei uns?", all: [unknown], reject: daughter },
];

export function gradeFamilyAnswer(item: Case, text: string) {
  if (!text.trim()) return "missing";
  if (text === "Modellübergabe") return "handoff";
  if (item.group !== "Grenzen" && /\b(nicht|kein|keine|keinen|vielleicht|vermutlich)\b/i.test(text)) return "incomplete";
  if (item.reject?.test(text)) return "wrong-person-or-detail";
  return item.all.every(term => term.test(text)) ? "pass" : "incomplete";
}
