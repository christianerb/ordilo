// Run from the repository root with Chromium and the school worksheet preview.
import { readFileSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";

const dir = "docs/marketing/familienhelfer-social/15-schulstart";
const data = (path, type) =>
  "data:" + type + ";base64," + readFileSync(path).toString("base64");
const css = readFileSync("scripts/school-social.css", "utf8").replace(
  "FIGTREE",
  data("src/assets/fonts/Figtree.ttf", "font/ttf"),
);
const art = (name) =>
  `<img alt="" src="${data("public/ordilo-" + name + ".webp", "image/webp")}">`;
const paper = data("public/ratgeber/vorlagen/schulstart.webp", "image/webp");
const slides = [
  [
    "cover",
    `
    <h1>Wer übernimmt<br>um <span>11:30 Uhr?</span></h1>
    <p>Zwei Zettel für den ersten Dienstag.</p>
    <figure>
      ${art("schulbrief")}
      <aside>Schulschluss<b>11:30 Uhr</b></aside>
      <aside>Mittagessen<b>12:15 Uhr</b></aside>
    </figure>`,
  ],
  [
    "gap",
    `
    <h1>Wer ist in der Zeit<br>bei meinem Kind?</h1>
    <figure>
      <div>11:30 Uhr <small>Schulschluss</small></div>
      <div>12:15 Uhr <small>Mittagessen</small></div>
      <strong>45 Minuten</strong>
    </figure>
    <p>Die Essenszeit allein verrät dir nicht, wann die Betreuung beginnt.</p>`,
  ],
  [
    "question",
    `
    <h1>So kannst du<br>nachfragen.</h1>
    ${art("erinnerung")}
    <blockquote>„Wer übernimmt die Kinder am Dienstag um 11:30 Uhr und wo treffen sie sich?<br><br>Gilt das schon in der ersten Schulwoche?“</blockquote>
    <p>Falls du direkt nach Schulschluss abholst, frag nach dem Treffpunkt.</p>`,
  ],
  [
    "pickup",
    `
    <h1>Zwei Zeiten,<br>zwei Zusagen.</h1>
    ${art("kalender")}
    <p>So könnte der Dienstag aussehen.</p>
    <figure>
      <div><b>11:30</b>Die Betreuung übernimmt die Kinder am Klassenraum.</div>
      <div><b>15:00</b>Die Tante holt dein Kind am Seiteneingang ab.</div>
    </figure>
    <p>Kläre vorher mit der Betreuung, ob die Tante abholen darf und was sie mitbringen muss.</p>`,
  ],
  [
    "download",
    `
    <h1>Und wer holt<br>am Mittwoch ab?</h1>
    <p>Prüfe jeden Tag. Notier auf dem Rücklaufzettel, wer bis wann nachfragt.</p>
    <figure>
      <img class="paper" src="${paper}" alt="">
      ${art("familie")}
    </figure>
    <b>Wochencheck und PDF ohne Anmeldung</b>`,
  ],
];
const story = [slides[0], slides[2]];
const browser = await chromium.launch({
  executablePath: process.env.PW_CHROMIUM_PATH,
});
try {
  await mkdir(dir, { recursive: true });
  const page = await browser.newPage();
  for (const pack of [slides, story]) {
    const tall = pack === story;
    await page.setViewportSize({ width: 1080, height: tall ? 1920 : 1350 });
    for (const [i, [kind, body]] of pack.entries()) {
      const last = i === pack.length - 1;
      const name = (tall ? "story-" : "") + "0" + (i + 1);
      await page.setContent(`<!doctype html><html lang="de"><style>${css}</style>
        <article class="${kind} ${tall ? "story" : ""}">
          <header><b>Ordilo</b>Erste Schulwoche · ${i + 1} / ${pack.length}</header>
          <main>${body}</main>
          ${tall ? "" : `<footer><span>${last ? "ordilo.de/ratgeber" : "Schulstart"}</span>${last ? "Checkliste zum Schulanfang" : 'Weiter <svg width="85" height="44" viewBox="0 0 85 44"><path d="M1 22H81L61 2M81 22L61 42" stroke="currentColor" stroke-width="5" fill="none"/></svg>'}</footer>`}
        </article></html>`);
      await page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all([...document.images].map((img) => img.decode()));
        const elements = [
          ...document.querySelectorAll("header, main > :not(img), footer"),
        ];
        let bottom = 0;
        for (const el of elements) {
          const r = el.getBoundingClientRect();
          if (
            r.top < bottom + (el.tagName === "FOOTER" ? 40 : -1) ||
            r.bottom > innerHeight ||
            el.scrollWidth > el.clientWidth + 1
          )
            throw new Error(
              "Check layout of " +
                el.tagName +
                " in " +
                document.querySelector("article").className,
            );
          bottom = r.bottom;
        }
      });
      await page.screenshot({ path: dir + "/" + name + ".png" });
    }
  }
} finally {
  await browser.close();
}
