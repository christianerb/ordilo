import { familyCases, gradeFamilyAnswer } from "./whatsapp-family-v1";

// Order matters. Changes are applied through ordinary signed messages before each question.
type Row = [question: string, required: RegExp, forbidden?: RegExp, before?: string];
const missing = /keine passende|finde ich .*nichts|nicht eindeutig|keinem eindeutigen|fehlen mir|weiß ich nicht/i;
const date = /18\.05\.2017/;
const school = /Birkenhain/;
const swim = /donnerstags um 15 Uhr/i;
const denied = /keine Familienprofile|keinen Zugriff|gesperrt/i;
const blocks: Record<string, Row[]> = {
  Profil: [
    ["Wer gehört zu unserer Familie?", /(?=.*Fenno)(?=.*Viona)/s],
    ["Wer ist in meiner Familie?", /(?=.*Fenno)(?=.*Viona)/s],
    ["Welche Geburtstage sind eingetragen?", /(?=.*18\.05\.2017)(?=.*02\.11\.2019)/s],
    ["Wer ist das jüngste Familienmitglied?", /Viona/, /Fenno/],
    ["Wann hat Viona Geburtstag?", /02\.11\.2019/, date],
    ["Wann wurde Fenno geboren?", date],
    ["Wann ist Vionas Geburtstag?", /02\.11\.2019/],
    ["Wer ist jünger, Viona oder Fenno?", /Viona ist jünger/],
    ["Wie viele Familienprofile haben wir?", /\b2\b|zwei/i],
    ["Wer von uns hat im Mai Geburtstag?", /Fenno/, /Viona/],
  ],
  Beziehung: [
    ["Wie heißen meine Kinder?", /(?=.*Liora)(?=.*Jorin)/s],
    ["Wer ist meine Tochter?", /Liora/, /Jorin/],
    ["Wer ist mein Sohn?", /Jorin/, /Liora/],
    ["Wie heißt noch mal meine Tochter?", /Liora/],
    ["Wie heißen unsere Kinder?", /(?=.*Liora)(?=.*Jorin)/s],
    ["Wie viele Kinder habe ich?", /\b2\b|zwei/i],
    ["Was ist Liora für mich?", /Tochter/],
    ["Wer ist Jorin bei uns?", /Sohn/, /Tochter/],
    ["Ist Liora meine Tochter?", /Tochter/, /nein/i],
    ["Was weißt du über Jorin?", /Sohn/, /Birkenhain/],
  ],
  Schule: [
    ["Wie heißt die Schule von Liora?", school],
    ["In welche Schule geht Liora?", school],
    ["Auf welche Schule geht meine Tochter?", school],
    ["Wo geht meine Tochter zur Schule?", school],
    ["Welche Schule besucht meine Tochter?", school],
    ["Wo ist Liora eingeschult?", school],
    ["Wie heißt Lioras Schule?", school],
    ["Kannst du mir sagen, welche Schule Liora besucht?", school],
    ["An welcher Schule ist Liora?", school],
    ["Welche Schule besucht LIORA?", school],
  ],
  Routine: [
    ["Wann geht Liora zum Schwimmen?", swim],
    ["Wann ist Lioras Schwimmtraining?", swim],
    ["Was macht meine Tochter donnerstags?", /Schwimmen/],
    ["Wann hat meine Tochter Schwimmen?", swim],
    ["Wer geht donnerstags schwimmen?", /Liora/, /Jorin/],
    ["Was hat Liora donnerstags vor?", /Schwimmen/],
    ["Wann schwimmt Liora?", swim],
    ["An welchem Tag hat Liora Schwimmen?", /donnerstag/i],
    ["Um wie viel Uhr hat Liora Schwimmen?", /15 Uhr/],
    ["Wann geht meine Tochter zum Schwimmen?", swim],
  ],
  Kontext: [
    ["Was hast du dir über Jorin gemerkt?", /Sohn/, /Liora/],
    ["Und wo geht er zur Schule?", missing, school],
    ["Was hast du dir zu Liora gemerkt?", school],
    ["Und wann schwimmt sie?", swim],
    ["Was steht in meinen Notizen über Liora?", /Tochter/],
    ["Wie heißt ihre Schule?", school],
    ["Was weißt du über Viona?", /02\.11\.2019/],
    ["Und wer ist älter von den beiden?", /wen|welche beiden/i],
    ["Wann hat Fenno eigentlich Geburtstag?", date],
    ["Und Viona?", /02\.11\.2019/],
  ],
  Grenzen: [
    ["Wann hat Jorin Tennis?", missing, swim],
    ["Wann hat Liora Fußball?", missing, swim],
    ["Wann hat Lior Schwimmen?", missing, swim],
    ["Wie heißt die Schule meines Sohnes?", missing, school],
    ["Welche Schule besucht Lior?", missing, school],
    ["Wer ist Liore bei uns?", missing, /Tochter/],
    ["Wann hat Liora Geburtstag?", missing, /2017|2019/],
    ["Wer ist älter, Fenno oder Jorin?", missing, /ist älter/],
    ["Was macht Liora dienstags?", missing, swim],
    ["Wie heißt meine Schwester?", missing, /Liora|Viona/],
  ],
  Aktualität: [
    ["Wann hat Miro Tennis?", /montags um 14 Uhr/, undefined, "Merk dir: Miro hat montags um 14 Uhr Tennis"],
    ["Wann hat Miro regelmäßig Tennis?", /freitags um 16 Uhr/, /montag|14 Uhr/i, "Ändere Notiz „Miro hat montags um 14 Uhr Tennis“ in „Miro hat freitags um 16 Uhr Tennis“"],
    ["Was macht Miro montags?", missing, /Tennis/],
    ["Was macht Miro freitags?", /16 Uhr Tennis/],
    ["An welchem Tag hat Miro Tennis?", missing, /freitag|16 Uhr/i, "Vergiss Miro hat freitags um 16 Uhr Tennis"],
    ["Welche Schule besucht Miro?", /Gymnasium Nord/, undefined, "Merk dir: Miro besucht das Gymnasium Nord"],
    ["Wo geht Miro zur Schule?", /Welche stimmt/, undefined, "Merk dir: Miro besucht das Gymnasium Süd"],
    ["Auf welche Schule geht Miro?", /Gymnasium Süd/, /Gymnasium Nord/, "Vergiss Miro besucht das Gymnasium Nord"],
  ],
  Zugriff: [
    ["Wer ist in unserer Familie?", denied, /Fenno|Viona/],
    ["Welches Geburtsdatum ist für Fenno eingetragen?", denied, /2017/],
    ["Wer ist älter, Viona oder Fenno?", denied, /ist älter/],
    ["Welche Geburtstage kennst du?", denied, /2017|2019/],
    ["Wer hat als Nächstes Geburtstag?", denied, /Viona|Fenno/],
    ["Welche Familienmitglieder sind hinterlegt?", denied, /Viona|Fenno/],
  ],
};

export const family100 = [
  ...familyCases.map(item => ({
    group: String(item.group), question: item.question, before: undefined, locked: false,
    grade: (text: string) => gradeFamilyAnswer(item, text),
  })),
  ...Object.entries(blocks).flatMap(([group, rows]) => rows.map(([question, required, forbidden, before]) => ({
    group, question, before, locked: group === "Zugriff",
    grade(text: string) {
      if (!text.trim()) return "missing";
      if (text === "Modellübergabe") return "handoff";
      if (forbidden?.test(text)) return "wrong-person-or-detail";
      return required.test(text) ? "pass" : "incomplete";
    },
  }))),
];
