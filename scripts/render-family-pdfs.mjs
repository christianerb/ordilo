// From the repo root, run node scripts/render-family-pdfs.mjs with Playwright Chromium installed.
import sharp from "sharp";
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import { readFileSync } from "node:fs";

const dir = "public/ratgeber/vorlagen";

const style = readFileSync(
  new URL("./family-print.css", import.meta.url),
  "utf8",
);
const intro = (image, tag, title) =>
  `<div class="intro">${art(image)}<small>${tag}</small><h2>${title}</h2></div>`;
const box = '<i class="box"></i>';
const art = (name) =>
  `<img class="art" src="public/ordilo-${name}.webp" alt="">`;
const entry = (name, count = 1) =>
  `<div class="entry">${name}${'<div class="line"></div>'.repeat(count)}</div>`;
const table = (heads, rows, cls = "") =>
  `<table class="${cls}"><thead><tr>${heads.map((x) => `<th>${x}</th>`).join("")}</tr></thead><tbody>${rows.map((row) => `<tr>${heads.map((_, i) => `<td>${row[i] ?? ""}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
const sheets = [
  {
    id: "mental-load-arbeitsheft",
    title: "Mental Load in der Familie",
    guide: "mental-load-familie",
    pages: [
      [
        "hero",
        `<h1>Wer denkt hier<br>an <em>alles?<svg viewBox="0 0 220 14" aria-hidden="true"><path d="M3 11Q83 0 217 7Q109 4 25 13" fill="#e27b3e"/></svg></em></h1>
      <p>Ein Arbeitsheft für weniger Mental Load.<br>In 15 Minuten anfangen und eine Woche ausprobieren.</p>
      <img src="public/ordilo-familie.webp" alt="">
      <div class="seal"><b>7 Tage</b>für euch</div>`,
      ],
      [
        "",
        `${intro("erinnerung", "01  /  Für dich · 5 Min.", "Wer hat es<br><em>im Kopf?</em>")}
      <p>Druckt diese Seite für jede Person aus. Denk an die letzten zwei Wochen. Wessen Name passt ins jeweilige Feld? Auch „gemeinsam“ und „offen“ zählen.</p>
      ${table(
        ["Aufgabe", "Bemerkt es", "Plant es", "Hakt nach"],
        [
          "Post aus Kita oder Schule",
          "Betreuung bei Ausfällen",
          "Essen und Vorräte",
          "Arzttermine und Wege",
          "Sport und Ausrüstung",
          "Kleidung und Wäsche",
          "Rechnungen und Fristen",
          "Pausen und freie Zeit",
          "Eigener Punkt",
        ].map((label) => [label]),
      )}
      ${entry("Was hat dich diese Woche besonders beschäftigt?", 2)}
      <p class="note">Vergleicht eure Blätter erst, wenn alle fertig sind. Eine Zeile sagt wenig über den Aufwand aus. Diese Liste ist eine Gesprächshilfe ohne Punktwertung oder medizinische Auswertung.</p>`,
      ],
      [
        "peach",
        `${intro("schulbrief", "02  /  Zusammen · 5 Min.", "Ein Zettel,<br><em>drei Gedanken.</em>")}
      <p>Kim und Jo haben bei der Schulpost beide ihren eigenen Namen eingetragen. Beim Erzählen merken sie, dass sie an verschiedene Momente gedacht haben.</p>
      <div class="story">
        <div><h3>Montag · Kim liest den Brief</h3>Der Ausflug ist erst nächste Woche. Aber bis Donnerstag muss der Abschnitt zurück. Wo liegt er bis dahin sicher?</div>
        <div><h3>Dienstag · Jo unterschreibt</h3>Ist der Treffpunkt diesmal das Schultor oder die Bushaltestelle? Jo schreibt der Lehrerin.</div>
        <div><h3>Mittwoch · Kim fragt nach</h3>Liegt der Abschnitt noch im Ranzen oder hat die Schule ihn schon?</div>
      </div>
      <h3>Wie war das bei euch?</h3>
      <p>Erzählt euch den letzten konkreten Fall aus einer Zeile von Seite 2.</p>
      ${entry("Das haben die anderen von meiner Arbeit gar nicht gesehen", 2)}
      ${entry("Das haben wir doppelt gemacht oder vergessen")}
      <aside><blockquote>„Beim Brotdosenpacken war ich im Kopf schon bei der Abholung. Was ging dir da durch den Kopf?“</blockquote><small>Ein Satz für den Einstieg</small></aside>`,
      ],
      [
        "blue",
        `${intro("regen", "03  /  Vereinbarung · 5 Min.", "Eine Sache<br><em>ganz abgeben.</em>")}
      <p>Wählt eine Aufgabe für sieben Tage. Wer sie übernimmt, braucht die passenden Informationen und Spielraum für eigene Entscheidungen.</p>
      <aside><h3>Zum Beispiel</h3>Jo übernimmt bis Freitag die Schulpost, sieht nach dem Essen in der Mappe nach und klärt Rückfragen direkt mit der Schule. Bei Kosten über 20 Euro sprechen wir vorher miteinander.</aside>
      ${entry("Was übernimmt wer und bis wann?", 1)}
      ${entry("Woran erkennt die Person, dass es losgeht?")}
      ${entry("Wo sind die Informationen und wer springt bei einem Ausfall ein?")}
      ${entry("Was entscheidet die Person allein und wann sprechen wir darüber?")}
      ${entry("Woran merken wir, dass alles erledigt ist?")}
      <aside><h3>Wenn du allein planst</h3>Such dir einen einzigen Engpass. Frag konkret „Kannst du am Dienstag um 16 Uhr abholen?“ Falls niemand einspringt, spare eine Entscheidung, etwa durch ein festes Abendessen am langen Tag.</aside>`,
      ],
      [
        "butter",
        `${intro("schlaf", "04  /  Nach sieben Tagen", "Was ist jetzt<br><em>leichter?</em>")}
      <p>Wer musste erinnern? Wer konnte abschalten? War der Aufwand für alle tragbar? Schaut noch einmal auf eure Vereinbarung und vergleicht eure Erfahrungen.</p>
      ${entry("Diesen Gedanken konnte ich abgeben", 2)}
      ${entry("Hier musste ich weiter nachfragen oder einspringen", 2)}
      ${entry("Beim nächsten Mal lassen wir diesen Schritt weg")}
      <h3>Wie machen wir weiter?</h3>
      <div class="choice">
        <div><h3>${box}Behalten</h3>Alle wissen, wie es ohne Nachfragen weitergeht.</div>
        <div><h3>${box}Anpassen</h3>Es fehlt noch etwas, etwa ein Zugang zur Schulpost.</div>
        <div><h3>${box}Beenden</h3>Die Absprache kostet mehr Kraft, als sie spart.</div>
      </div>
      ${entry("Unser nächster Versuch und das Datum für den Rückblick", 1)}
      <aside>Geht auch am Handy · <a href="https://ordilo.de/ratgeber/mental-load-familie#helfer">Zum kostenlosen Mental-Load-Check</a></aside>
      <p class="note">Hintergrund · <a href="https://www.bpb.de/kurz-knapp/zahlen-und-fakten/sozialbericht-2024/553159/wer-macht-was-die-verteilung-der-tatsaechlichen-und-mentalen-sorgearbeit/">bpb, Sozialbericht 2024, „Wer macht was?“</a><br>Das Beispiel und die Arbeitsblätter stammen von Ordilo.</p>`,
      ],
    ],
  },
  {
    id: "familienwochenplan",
    title: "Familienwochenplan",
    guide: "wochenplan-familie",
    pages: [
      [
        "week butter",
        `${intro("kalender", "Woche vom __________ bis __________", "Unsere <em>Woche</em>")}
    ${table(
      ["Tag", "Uhrzeit und Ort", "Wer übernimmt?", "Plan B"],
      [
        "Montag",
        "Dienstag",
        "Mittwoch",
        "Donnerstag",
        "Freitag",
        "Samstag",
        "Sonntag",
      ].map((day) => [day]),
    )}
    <div class="row">${entry("Das muss vorher fertig sein", 2)}${entry("Diese Zeit halten wir uns frei", 2)}</div>
    <aside>Wenn die Woche voll wird, darf das hier ausfallen<div class="line"></div></aside>`,
      ],
    ],
  },
  {
    id: "uebergabe-zwei-haushalte",
    title: "Übergabe im Wechselmodell",
    guide: "wechselmodell-uebergabe",
    pages: [
      [
        "handover blue",
        `${intro("erinnerung", "Von einem Zuhause ins andere", "Was reist <em>mit?</em>")}
    <div class="row">${entry("Datum und Uhrzeit")}${entry("Treffpunkt und Abholung")}</div>
    <div class="pair">
      <div><h3>Schon gepackt?</h3>${["Schulsachen und Hefte", "Sportzeug und Schuhe", "Brille und Alltagshilfen", "Lieblingssachen", "Rückgaben und Originale"].map((x) => "<p>" + box + x + "</p>").join("")}<div class="line"></div></div>
      <div><h3>Was fehlt noch?</h3>${entry("Das brauchen wir noch", 2)}${entry("Wer bringt es bis wann mit?", 2)}</div>
    </div>
    ${entry("Was hat sich geändert? Neuer Ort, andere Zeit oder ein Termin weniger", 2)}
    ${entry("Wer braucht noch eine Antwort und wer kümmert sich bis wann?", 1)}
    ${entry("Das ist schon erledigt")}
    <aside><h3>Direkt unter Erwachsenen klären</h3>„Das Training beginnt am Mittwoch um 17 Uhr. Kannst du die Fahrt bis heute Abend bestätigen?“</aside>
    <p class="note">Bewahrt das Blatt geschützt auf. Lasst vertrauliche Gesundheitsdaten weg.</p>`,
      ],
    ],
  },
];
await mkdir(dir, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.PW_CHROMIUM_PATH,
});
try {
  const page = await browser.newPage();
  await page.emulateMedia({ media: "print" });
  for (const sheet of sheets) {
    const pages = sheet.pages
      .map(
        ([theme, content], i) => `<section class="${theme}">
    <header><b>Ordilo</b><span>${sheet.title}</span></header>
    <main>${content}</main>
    <footer><a href="https://ordilo.de/ratgeber/${sheet.guide}">ordilo.de · Zum Ratgeber</a><span>${i + 1} / ${sheet.pages.length}</span></footer></section>`,
      )
      .join("");
    const html = `<!doctype html><html lang="de"><head><meta charset="UTF-8"><title>Ordilo – ${sheet.title}</title><style>${style}</style></head><body>${pages}</body></html>`;
    // Embed only repository-owned art and fonts. Printing needs no network.
    const artFiles = new Map();
    for (const [path] of html.matchAll(/public\/ordilo-[a-z]+\.webp/g)) {
      const buffer = await sharp(path)
        .resize({
          width: path.endsWith("familie.webp") ? 1200 : 490,
          withoutEnlargement: true,
        })
        .flatten({ background: "#ffffff" })
        .jpeg({ quality: 90 })
        .toBuffer();
      artFiles.set(path, "data:image/jpeg;base64," + buffer.toString("base64"));
    }
    const embedded = html.replace(
      /(?:src|public)\/[\w/-]+\.(webp|ttf|woff2)/g,
      (path, ext) => {
        if (ext === "webp") return artFiles.get(path);
        const mime = "font/" + ext;
        return (
          "data:" + mime + ";base64," + readFileSync(path).toString("base64")
        );
      },
    );
    await page.setContent(embedded);
    const gaps = await page.evaluate(async () => {
      await document.fonts.ready;
      if ([...document.images].some((img) => !img.naturalWidth))
        throw Error("Missing art");
      return Array.from(document.querySelectorAll("section"), (s) =>
        Math.floor(
          s.querySelector("footer").getBoundingClientRect().top -
            s.querySelector("main").getBoundingClientRect().bottom,
        ),
      );
    });
    console.log(sheet.id, gaps);
    if (gaps.some((gap) => gap < 10))
      throw Error("Page content overlaps footer");
    const first = page.locator("section").first();
    const cover = await first.screenshot({ animations: "disabled" });
    await sharp(cover)
      .resize(600)
      .webp({ quality: 90 })
      .toFile(dir + "/" + sheet.id + ".webp");
    await page.pdf({
      path: dir + "/" + sheet.id + ".pdf",
      preferCSSPageSize: true,
      printBackground: true,
      tagged: true,
    });
  }
} finally {
  await browser.close();
}
