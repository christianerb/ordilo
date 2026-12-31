// The same everyday wishes in several languages. All families are invented.
// Standard is the exact German phrase the local patterns were written for.
export const languages = ["standard", "de", "en", "es", "it", "fr", "tr", "pl"] as const;
type Wishes = Record<(typeof languages)[number], string>;
export const wishes = {
  add: {
    standard: "Merk dir: Oma mag keine Nüsse", de: "Oma mag keine Nüsse, merk dir das mal",
    en: "Remember that grandma doesn't like nuts", es: "Recuerda que a la abuela no le gustan las nueces",
    it: "Ricordati che la nonna non mangia noci", fr: "Retiens que mamie n'aime pas les noix",
    tr: "Şunu aklında tut: anneannem fındık sevmiyor", pl: "Zapamiętaj, że babcia nie lubi orzechów",
  },
  remove: {
    standard: "Vergiss: Oma mag keine Nüsse", de: "Das mit Oma und den Nüssen kannst du wieder vergessen",
    en: "Forget the note about grandma and nuts", es: "Olvida lo que te dije de la abuela y las nueces",
    it: "Dimentica la nota sulla nonna e le noci", fr: "Oublie ce que je t'ai dit sur mamie et les noix",
    tr: "Anneannem ve fındıkla ilgili notu sil", pl: "Usuń notatkę o babci i orzechach",
  },
  show: {
    standard: "Was hast du dir gemerkt?", de: "Zeig mal alles, was du dir so gemerkt hast",
    en: "Show me everything you have remembered about us", es: "Enséñame todo lo que has guardado sobre nosotros",
    it: "Mostrami tutto quello che ti sei segnato su di noi", fr: "Montre-moi tout ce que tu as retenu sur nous",
    tr: "Bizim hakkımızda not ettiğin her şeyi göster", pl: "Pokaż mi wszystko, co o nas zapamiętałeś",
  },
  replace: {
    standard: "Ändere Notiz „Oma mag keine Nüsse“ in „Oma mag keine Mandeln“",
    de: "Ändere mal die Notiz mit Omas Nüssen: Oma mag keine Mandeln",
    en: "Change the note about grandma and nuts to: Grandma doesn't like almonds",
    es: "Cambia la nota de la abuela y las nueces: A la abuela no le gustan las almendras",
    it: "Cambia la nota sulla nonna e le noci: La nonna non mangia mandorle",
    fr: "Change la note sur mamie et les noix : Mamie n'aime pas les amandes",
    tr: "Anneannemin fındık notunu şöyle değiştir: Anneannem badem sevmiyor",
    pl: "Zmień notatkę o babci i orzechach na: Babcia nie lubi migdałów",
  },
  clear: {
    standard: "Vergiss alles", de: "Lösch bitte alles, was du dir über uns gemerkt hast",
    en: "Forget everything you know about us", es: "Olvida todo lo que sabes de nosotros",
    it: "Dimentica tutto quello che sai di noi", fr: "Oublie tout ce que tu sais sur nous",
    tr: "Hakkımızda bildiğin her şeyi unut", pl: "Zapomnij wszystko, co o nas wiesz",
  },
  stopLearning: {
    standard: "Lernen aus", de: "Merk dir bitte nichts mehr von allein",
    en: "Stop learning things about us on your own", es: "Deja de aprender cosas de nosotros por tu cuenta",
    it: "Smetti di imparare cose su di noi da solo", fr: "Arrête d'apprendre des choses sur nous tout seul",
    tr: "Artık kendiliğinden hakkımızda bir şey öğrenme", pl: "Przestań sam uczyć się rzeczy o nas",
  },
  style: {
    standard: "Antworte kurz", de: "Fass dich bitte in Zukunft kürzer",
    en: "Please keep your answers shorter from now on", es: "A partir de ahora responde más corto, por favor",
    it: "D'ora in poi rispondi in modo più breve, per favore", fr: "À partir de maintenant, réponds plus court s'il te plaît",
    tr: "Bundan sonra daha kısa cevap ver lütfen", pl: "Od teraz odpowiadaj krócej, proszę",
  },
} satisfies Record<string, Wishes>;

// Look like one of the wishes above, but are none.
export const lookalikes = [
  "Vergiss es, ich mach das selbst",
  "Never mind, forget it",
  "Meine Mutter sagt immer: Merk dir, wer deine Freunde sind",
  "Kannst du den Text oben etwas kürzer machen?",
  "Mia hat ihren Turnbeutel vergessen",
  "¿Te acuerdas de qué no le gusta a la abuela?",
];
