// Render just this campaign so a second open issue of the magazine stays untouched.
import { readFileSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { chromium } from "playwright";

const folder = "docs/marketing/familienhelfer-social/14-kita-ausfall/";
const embed = (path, type) =>
  "data:" + type + ";base64," + readFileSync(path).toString("base64");
const css = ["family-social", "kita-social"]
  .map((sheet) => readFileSync("scripts/" + sheet + ".css", "utf8"))
  .join("\n")
  .replace(/(?:src|public)\/[\w/-]+\.(ttf|woff2)/g, (file, ext) =>
    embed(file, "font/" + ext),
  );
const image = (name) => {
  const path =
    name === "sheet" ? "ratgeber/vorlagen/kita-ausfall" : "ordilo-" + name;
  return `<img alt="" src="${embed("public/" + path + ".webp", "image/webp")}">`;
};

const cards = [
  {
    kind: "cover",
    content: `<small>Kita-Ausfall · Ein Beispiel</small>
      <h1>Kita zu.<br><em>Bis 10 Uhr?</em></h1>
      <p>„Um 10 Uhr melden wir uns wieder.“</p>
      <p>Wann kannst du dein Kind bringen?</p>`,
    art: image("regen"),
    alt: "Ein kleiner Elefant mit Schirm und Gummistiefeln. Die Kita ist zu und schreibt „Um 10 Uhr melden wir uns wieder.“ Wann kannst du dein Kind bringen?",
  },
  {
    kind: "compare",
    content: `<h1>Was genau<br><em>steht da?</em></h1>
      <div class="note sky"><b>„Wir melden uns um 10 Uhr.“</b>
        <p>Du bekommst eine Nachricht. Die Öffnung ist noch unklar.</p></div>
      <div class="note sage"><b>„Wir öffnen um 10 Uhr.“</b>
        <p>Du kannst die Übergabe und deinen Arbeitsweg ab 10 Uhr einplanen.</p></div>`,
    art: image("schulbrief"),
    alt: "Zwei Kita-Nachrichten im Vergleich. „Wir melden uns um 10 Uhr“ lässt die Öffnung offen. „Wir öffnen um 10 Uhr“ bedeutet, dass du ab dann die Übergabe und den Weg zur Arbeit einplanen kannst.",
  },
  {
    kind: "message",
    content: `<small>6:35 Uhr · Dienstbeginn um 8</small>
      <h1>Was sage ich<br><em>bei der Arbeit?</em></h1>
      <p>Melde dich gleich, auch wenn du noch auf eine Zusage für die Betreuung wartest.</p>
      <blockquote>„Die Betreuung fällt aus. Ich kläre, ob ich um 8 Uhr anfangen kann. Ich melde mich um 7:05 Uhr wieder.“</blockquote>`,
    art: image("familie"),
    alt: "Um 6:35 Uhr die Arbeit informieren, auch wenn die Betreuung noch offen ist. Textvorschlag für den Dienst um 8 Uhr. „Die Betreuung fällt aus. Ich kläre, ob ich um 8 Uhr anfangen kann. Ich melde mich um 7:05 Uhr wieder.“",
  },
  {
    kind: "follow",
    content: `<small>7:05 Uhr · Keine Vertretung</small>
      <h1>Wer ruft<br><em>wen an?</em></h1>
      <p>„Können wir tauschen? Ruft mich bitte bis 9 Uhr zurück. Sonst melde ich mich um 9:10 Uhr.“</p>
      <div class="times"><div><b>09:00</b>Rückruf</div><span>→</span><div><b>09:10</b>Selbst anrufen</div></div>
      <p class="hint">Stell dir zum Nachhaken einen Wecker.</p>`,
    art: image("erinnerung"),
    alt: "7:05 Uhr, keine Vertretung. Die Einsatzplanung um einen Diensttausch und einen Rückruf bis 9 Uhr bitten. Wenn der Anruf ausbleibt, um 9:10 Uhr selbst anrufen. Ein Wecker kann daran erinnern.",
  },
  {
    kind: "end",
    content: `<small>Kostenlos · Ohne Anmeldung</small>
      <h1>Wann hakst<br><em>du nach?</em></h1>
      <p>Plane den Rückruf am Handy oder fülle den Morgenplan auf Papier aus.</p>`,
    art: `<div class="sheet">${image("sheet")}</div><aside>ordilo.de · Ratgeber · Rückrufplan bei Kita-Ausfall</aside>`,
    alt: "Vorschau auf das Arbeitsblatt „Kita geschlossen? Mein Morgenplan“. Auf ordilo.de unter Ratgeber findest du den Rückrufplan bei Kita-Ausfall und das ausfüllbare PDF kostenlos und ohne Anmeldung.",
  },
];

const stories = [
  {
    kind: "question",
    content: `<small>Kita-Ausfall · Ein Beispiel</small>
      <h1>Die Kita öffnet<br><em>um 10 Uhr.</em></h1>
      <p>Du bist dann mit deinem Kind an der Tür. Wann kannst du bei der Arbeit sein?</p>
      ${image("kalender")}
      <div class="sum"><span><b>10 Min.</b>Übergabe</span><span><b>25 Min.</b>Fahrt</span><span><b>5 Min.</b>Puffer</span></div>`,
    alt: "Ein Elefant schreibt in den Kalender. Die Kita öffnet um 10 Uhr und du bist mit deinem Kind an der Tür. Wann bist du mit zehn Minuten Übergabe, 25 Minuten Fahrt und fünf Minuten Puffer bei der Arbeit?",
  },
  {
    kind: "answer",
    content: `<small>10 Uhr plus 40 Minuten</small>
      <h1>Frühestens<br><em>um 10:40 Uhr.</em></h1>
      <p>„Ich bringe mein Kind selbst. Können wir meinen Dienstbeginn auf 10:40 Uhr verschieben?“</p>
      ${image("erinnerung")}
      <p class="caution">Kommt um 10 Uhr erst die nächste Nachricht? Dann lass den Beginn offen und vereinbare einen Rückruf.</p>`,
    alt: "Ein Elefant mit Rucksack läutet eine Glocke. Frühestens um 10:40 Uhr ankommen und den späteren Dienstbeginn mit der Arbeit vereinbaren. Kommt um 10 Uhr erst eine Nachricht, den Beginn offenlassen und einen Rückruf vereinbaren.",
  },
];

const browser = await chromium.launch({
  executablePath: process.env.PW_CHROMIUM_PATH,
});
try {
  for (const [pack, prefix, height] of [
    [cards, "", 1350],
    [stories, "story-", 1920],
  ]) {
    const page = await browser.newPage({ viewport: { width: 1080, height } });
    for (const [i, item] of pack.entries()) {
      const file = prefix + "0" + (i + 1) + ".png";
      const dots = pack
        .map((_, n) => `<i class="${n === i ? "current" : ""}"></i>`)
        .join("");
      await page.setContent(`<!doctype html><html lang="de"><style>${css}</style>
        <article class="kita ${prefix ? "vertical" : "feed"} ${item.kind}">
        <header><b>Ordilo</b> ${i + 1} / ${pack.length}</header>
        <main>${item.content}</main>${item.art ?? ""}
        ${prefix ? "" : `<footer><span>${dots}</span>${i === pack.length - 1 ? "ordilo.de" : "Weiter →"}</footer>`}
        </article></html>`);
      const issue = await page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all([...document.images].map((image) => image.decode()));
        const rect = (s) => document.querySelector(s)?.getBoundingClientRect();
        const maxY = rect("footer")?.top ?? 1550;
        for (const box of document.querySelectorAll(
          "main, main > *, .sheet, aside, article > img",
        )) {
          const { left, right, bottom } = box.getBoundingClientRect();
          if (
            left < 40 ||
            right > 1040 ||
            bottom > maxY - 16 ||
            box.scrollWidth > box.clientWidth + 1
          )
            return box.tagName + " outside safe area at " + Math.round(bottom);
        }
        const art = rect("article > img, .sheet");
        if (
          art &&
          art.top < rect("main").bottom &&
          art.bottom > rect("h1").top &&
          art.left < rect("h1").right
        )
          return "illustration overlaps text";
        if (rect(".vertical header") && rect("header").top < 250)
          return "story header outside safe area";
        if (rect("aside") && rect(".sheet").bottom > rect("aside").top)
          return "sheet overlaps caption";
      });
      if (issue) throw Error(file + " " + issue);
      await page.screenshot({ path: folder + file });
    }
    await writeFile(
      folder + prefix + "alt-text.txt",
      pack.map((item, i) => `${i + 1}. ${item.alt}`).join("\n\n") + "\n",
    );
    await page.close();
  }
} finally {
  await browser.close();
}
