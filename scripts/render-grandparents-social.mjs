// Render only the grandparents' carousel and stories. Run from the repository root.
import { readFileSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";

const dir = "docs/marketing/familienhelfer-social/16-grosseltern";
const embed = (file, type) =>
  "data:" + type + ";base64," + readFileSync(file).toString("base64");
const css =
  readFileSync("scripts/school-social.css", "utf8").replace(
    "FIGTREE",
    embed("src/assets/fonts/Figtree.ttf", "font/ttf"),
  ) + readFileSync("scripts/grandparents-social.css", "utf8");
const art = (name) =>
  `<img alt="" src="${embed("public/ordilo-" + name + ".webp", "image/webp")}">`;
const sheet = embed("public/ratgeber/vorlagen/grosseltern.webp", "image/webp");

const timeline = `<figure class="timeline">
  <div class="times"><span>17:00</span><span>17:05</span><span>17:10</span><span>17:15</span></div>
  <div class="blocks"><span>Offen</span><span>Jo</span><span>Offen</span></div>
</figure>`;
const slides = [
  [
    "arrival",
    `<h1>Oma muss um<br><em>17 Uhr</em> los.</h1>
    <p>Du bist erst um 17:15 Uhr da.<br>Wer bleibt bei deinem Kind?</p>
    <figure>${art("familie")}</figure>`,
  ],
  [
    "split",
    `<h1>Wenn Jo nur fünf<br>Minuten kann …</h1>
    <p>Jo sagt für 17:05 bis 17:10 Uhr zu. Wer übernimmt davor und danach?</p>
    ${timeline}
    <h2>10 Minuten bleiben offen.</h2>
    <p>Die ersten fünf Minuten ab 17 Uhr und die letzten fünf bis 17:15 Uhr.</p>`,
  ],
  [
    "question request",
    `<h1>So kannst du<br>Jo fragen.</h1>${art("erinnerung")}
    <blockquote>„Jo, kannst du am Dienstag, 19. Januar, von 16:50 bis 17:30 Uhr bei Oma aufpassen? Ich bin gegen 17:15 Uhr da.<br><br>Sagst du mir bis Freitag um 12 Uhr Bescheid?“</blockquote>
    <p>Keine Antwort bis Freitagmittag? Ruf Jo an. Ohne Zusage bleibt der Plan offen.</p>`,
  ],
  [
    "pickup plan",
    `<h1>Wenn Jo<br>zusagt</h1>${art("kalender")}
    <p>So könnte der 19. Januar aussehen.</p>
    <figure>
      <div><b>16:50</b>Jo kommt. Zehn Minuten für die Übergabe.</div>
      <div><b>17:00</b>Oma geht. Jo bleibt beim Kind.</div>
      <div><b>17:15</b>Du löst Jo ab. Bis 17:30 Uhr bleiben 15 Minuten Reserve.</div>
    </figure>
    <p>Du kommst später? Ruf Jo gleich an und kläre, wer beim Kind bleibt.</p>`,
  ],
  [
    "download end",
    `<h1>Und am nächsten<br>Dienstag?</h1>
    <p>Am 26. Januar bist du wieder um 17 Uhr bei Oma. Trag Jo nur für den 19. ein.</p>
    <figure><img class="paper" src="${sheet}" alt="">${art("schulbrief")}</figure>
    <b>Zeitcheck und PDF zum Ausfüllen</b>
    <small>Kostenlos und ohne Anmeldung</small>`,
  ],
];
const stories = [
  [
    "quiz",
    `<h1>Oma muss um<br><em>17 Uhr</em> los.</h1>
    <p>Du kommst um 17:15 Uhr.<br>Jo kann von 17:05 bis 17:10 Uhr.</p>
    <figure>${art("regen")}</figure>
    <h2>Wie viele Minuten<br>bleiben offen?</h2>`,
  ],
  [
    "split",
    `<h1>Zweimal fünf<br>Minuten.</h1>
    <p>Jo übernimmt die Mitte. Die ersten und letzten fünf Minuten sind noch offen.</p>
    ${timeline}
    <h2>Wann bist du da?</h2>
    <p>Prüfe im kostenlosen Zeitcheck, ob die Zusage bis zu deiner Ankunft reicht.</p>`,
  ],
];

const browser = await chromium.launch({
  executablePath: process.env.PW_CHROMIUM_PATH,
});
try {
  await mkdir(dir, { recursive: true });
  const page = await browser.newPage();
  for (const pack of [slides, stories]) {
    const tall = pack === stories;
    await page.setViewportSize({ width: 1080, height: tall ? 1920 : 1350 });
    for (const [index, [style, content]] of pack.entries()) {
      const last = index === pack.length - 1;
      const name = (tall ? "story-" : "") + "0" + (index + 1);
      const footer = last
        ? "Notfallordner für Familien"
        : 'Weiter <svg width="82" height="42"><path d="M1 21H77L58 2M77 21L58 40" stroke="currentColor" stroke-width="5" fill="none"/></svg>';
      await page.setContent(`<!doctype html><html lang="de"><style>${css}</style>
        <article class="${style} ${tall ? "story" : ""}">
          <header><b>Ordilo</b>Nach der Schicht · ${index + 1} / ${pack.length}</header>
          <main>${content}</main>
          ${tall ? "" : `<footer><span>${last ? "ordilo.de/ratgeber" : "Kita-Abholung"}</span>${footer}</footer>`}
        </article></html>`);
      await page.evaluate(async (story) => {
        await document.fonts.ready;
        await Promise.all([...document.images].map((img) => img.decode()));
        const bottom = story
          ? 1390
          : document.querySelector("footer").getBoundingClientRect().top - 35;
        const main = document.querySelector("main");
        if (
          !document.fonts.check("600 52px Figtree") ||
          main.getBoundingClientRect().bottom > bottom
        )
          throw new Error(
            main.parentElement.className +
              " exceeds safe area by " +
              (main.getBoundingClientRect().bottom - bottom),
          );
        for (const el of document.querySelectorAll(
          "h1, h2, p, blockquote, img, .blocks, footer",
        )) {
          const rect = el.getBoundingClientRect();
          if (
            rect.left < 0 ||
            rect.right > innerWidth ||
            rect.bottom > innerHeight ||
            el.scrollWidth > el.clientWidth + 1
          )
            throw new Error(
              "Overflow on " +
                main.parentElement.className +
                " in " +
                el.tagName,
            );
        }
      }, tall);
      await page.screenshot({ path: dir + "/" + name + ".png" });
    }
  }
} finally {
  await browser.close();
}
