// Render only the draft carousel and stories for the school letter check.
import { readFileSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";

const dir = "docs/marketing/familienhelfer-social/17-elternbriefe";
const data = (path, type) =>
  "data:" + type + ";base64," + readFileSync(path).toString("base64");
const css = ["school", "letters"]
  .map((name) => readFileSync(`scripts/${name}-social.css`, "utf8"))
  .join("\n")
  .replace("FIGTREE", data("src/assets/fonts/Figtree.ttf", "font/ttf"));
const art = (name) =>
  `<img alt="" src="${data("public/ordilo-" + name + ".webp", "image/webp")}">`;
const paper = data("public/ratgeber/vorlagen/elternbriefe.webp", "image/webp");
const poll = `<figure class="poll">
    <small>Lesefest in der Aula</small>
    <div>Wir kommen</div>
    <div class="choice">Wir kommen nicht</div>
  </figure>`;
const slides = [
  [
    "cover",
    `<h1><span>Gelesen.</span><br>Auch abgesagt?</h1>
     <p>Freitag ist Lesefest. Du hast Spätdienst.<br>Ihr könnt diesmal nicht kommen.</p>
     <figure>${art("schulbrief")}
       <aside>Elternbrief<b>Gelesen</b></aside>
       <aside>Umfrage<b>Offen</b></aside>
     </figure>`,
  ],
  [
    "dates",
    `<h1>Das Fest ist erst<br>am Freitag.</h1>
     <p>Die Schule braucht eure Antwort schon am Dienstag.</p>
     <figure>
       <div><b>Di, 19.</b><small>Januar 2027</small><strong>Bis 18 Uhr</strong>Umfrage endet</div>
       <div><b>Fr, 22.</b><small>Januar 2027</small><strong>15 bis 17 Uhr</strong>Lesefest</div>
     </figure>
     <p>Auch eine Absage zählt.</p>`,
  ],
  [
    "reply",
    `<h1>Die Antwort<br>fehlt noch.</h1>
     <p>„Gelesen“ heißt hier nur, dass der Brief ankam. Öffne die Umfrage.</p>
     ${poll}
     <p>Schick die Absage ab und prüfe, ob die App sie anzeigt.</p>`,
  ],
  [
    "remind",
    `<h1>Du musst<br>gleich los?</h1>
     ${art("erinnerung")}
     <p>Noch Zeit bis zur Frist? Schreib im verbundenen WhatsApp-Chat an Ordilo.</p>
     <blockquote>„Erinnere mich in 30 Minuten an den Elternbrief.“</blockquote>
     <p>Prüfe die Uhrzeit und tippe auf „Ja, erinner mich“. Die Absage schickst du selbst an die Schule.</p>`,
  ],
  [
    "download",
    `<h1>Was muss bei<br>euch zurück?</h1>
     <p>Wähle im Elternbrief-Check, was ansteht. Druck deine Liste aus oder nutze das Arbeitsheft für drei Briefe.</p>
     <figure><img class="paper" src="${paper}" alt="">${art("kalender")}</figure>
     <b>Kostenlos und ohne Anmeldung</b>`,
  ],
];
const stories = [
  [
    "quiz",
    `<h1>Lesefest am<br>Freitag.</h1>
     <p>Ihr könnt nicht kommen. Du hast auf „Gelesen“ getippt. Im Brief gibt es auch eine Umfrage zur Teilnahme.</p>
     <figure>${art("schulbrief")}</figure>
     <h2>Weiß die Schule jetzt,<br>dass ihr fehlt?</h2>`,
  ],
  [
    "reply",
    `<h1>Nein. Die Absage<br>ist noch offen.</h1>
     <p>In diesem Beispiel endet die Umfrage am Dienstag um 18 Uhr.</p>
     ${poll}
     <p>Absenden und nachsehen, ob die App die Antwort anzeigt.</p>
     <h2>Was steht in eurem Brief?</h2>`,
  ],
];

const browser = await chromium.launch({
  executablePath: process.env.PW_CHROMIUM_PATH,
});
try {
  await mkdir(dir, { recursive: true });
  const page = await browser.newPage();
  for (const pack of [slides, stories]) {
    const story = pack === stories;
    await page.setViewportSize({ width: 1080, height: story ? 1920 : 1350 });
    for (const [i, [kind, html]] of pack.entries()) {
      const last = i === pack.length - 1;
      const name = (story ? "story-" : "") + "0" + (i + 1);
      const footer = last
        ? "Elternbrief-Check"
        : 'Weiter <svg width="82" height="42"><path d="M1 21H77L58 2M77 21L58 40" stroke="currentColor" stroke-width="5" fill="none"/></svg>';
      await page.setContent(`<!doctype html><html lang="de"><style>${css}</style>
        <article class="${kind} ${story ? "story" : ""}">
          <header><b>Ordilo</b>Elternpost · ${i + 1} / ${pack.length}</header>
          <main>${html}</main>
          ${story ? "" : `<footer><span>${last ? "ordilo.de/ratgeber" : "Lesefest"}</span>${footer}</footer>`}
        </article></html>`);
      await page.evaluate(async (story) => {
        await document.fonts.ready;
        await Promise.all([...document.images].map((img) => img.decode()));
        // Keep the story sticker area free, including absolute-positioned artwork.
        const bottom = story
          ? 1390
          : document.querySelector("footer").getBoundingClientRect().top - 35;
        for (const el of document.querySelectorAll("header, main, main *")) {
          const r = el.getBoundingClientRect();
          if (
            r.left < 0 ||
            r.right > innerWidth ||
            r.bottom > bottom ||
            el.scrollWidth > el.clientWidth + 1
          ) {
            throw new Error(
              `${document.querySelector("article").className} ${el.tagName} overflows at ${r.bottom} (limit ${bottom})`,
            );
          }
        }
      }, story);
      await page.screenshot({ path: dir + "/" + name + ".png" });
    }
  }
} finally {
  await browser.close();
}
