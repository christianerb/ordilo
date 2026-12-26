// From the repo root, run node scripts/render-family-pdfs.mjs with Playwright Chromium installed.
import sharp from "sharp";
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import { readFileSync } from "node:fs";

const dir = "public/ratgeber/vorlagen";

const style = `
@page{size:A4;margin:0}
@font-face{font-family:Fraunces;src:url(public/fonts/fraunces-normal.woff2);font-weight:100 900}
@font-face{font-family:Fig;src:url(src/assets/fonts/Figtree.ttf)}
*{box-sizing:border-box}
body{margin:0;color:#193e35;font:12pt/1.43 Fig,sans-serif;print-color-adjust:exact}
section{position:relative;width:210mm;height:296.8mm;padding:14mm 16mm 13mm;break-after:page}
section:last-of-type{break-after:auto}
header,footer{display:flex;align-items:center;justify-content:space-between}
header{height:13mm;border-bottom:1pt solid #193e35;margin-bottom:10mm}
header b{font:550 22pt Fraunces;letter-spacing:-1.6px}
footer{position:absolute;bottom:11mm;left:16mm;right:16mm;border-top:0.6pt solid #95ab9f;padding-top:3mm;font-size:10pt}
a{color:inherit;text-underline-offset:2pt}
small,header span{font-size:9.5pt;letter-spacing:1.2pt;text-transform:uppercase}
small{color:#995221}
h1,h2,h3,p{margin:0;font-weight:normal}
h1,h2,h3{font-family:Fraunces;letter-spacing:-.04em;font-weight:460;line-height:1.06}
h1{font-size:48pt;line-height:1.01;margin:4mm 0 5mm}
h2{font-size:32pt;margin:2.5mm 0 4mm}
h3{font-size:19pt;margin:7mm 0 2mm}
p{max-width:164mm}
.hero{background:#f8f6ec}
.hero img{width:128mm;height:116mm;object-fit:contain;display:block;margin:4mm auto;mix-blend-mode:multiply}
.hero p{font-size:15pt;max-width:150mm}
.art{float:right;width:38mm;margin:-5mm 0 1mm 5mm;mix-blend-mode:multiply}
aside{background:#e8f1e7;border-radius:4mm;padding:5mm 6mm;margin:6mm 0 0;clear:both}
aside h3{margin:0 0 2mm}
.accent{background:#fce7d7}
.entry{margin-top:5mm;break-inside:avoid}
.line{height:10mm;border-bottom:.65pt solid #879d95}
table{width:100%;border-collapse:collapse;table-layout:fixed;margin:6mm 0 0;clear:both}
td,th{text-align:left;padding:2mm 3mm;border-bottom:.6pt solid #9db1a6}
th{font-size:10.5pt;background:#e8f1e7}
td{height:14mm;font-size:11pt}
td+td,th+th{border-left:.5pt solid #c8d6cd}
th:first-child{width:39%}
.week th:first-child{width:21%}
.week td{height:15mm}.handover td{height:12mm}.handover+.entry~.entry{margin-top:3mm}
.note{font-size:10pt;line-height:1.35;margin-top:5mm;color:#445953}
.steps{display:grid;grid-template-columns:9mm auto;gap:4mm 3mm;align-items:baseline;margin:6mm 0 0}
.steps b{font:18pt Fraunces;color:#995221}
`;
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
      `<small>Arbeitsheft für Familien · 7 Tage</small>
      <h1>Wer denkt<br>eigentlich an alles?</h1>
      <p>Findet heraus, was in euren Köpfen hängen bleibt. Gebt eine Aufgabe samt Planung ab und schaut nach einer Woche, was leichter geworden ist.</p>
      <img src="public/ordilo-familie.webp" alt="">
      <aside><h3>Für den Start reichen 15 Minuten.</h3>Druckt Seite 2 für jede Person aus. Legt die Blätter erst nebeneinander, wenn alle fertig sind. Auf Seite 4 findet ihr einen Weg für Eltern, die allein planen.</aside>`,
      `${art("erinnerung")}<small>01 &nbsp; Für dich · 5 Minuten</small>
      <h2>Wer denkt zuerst daran?</h2>
      <p>Denk an die letzten zwei Wochen. Trag pro Feld einen Namen oder ein Kürzel ein. „Offen“ und „gemeinsam“ sind auch Antworten. Streiche, was euch nicht betrifft.</p>
      ${table(
        ["Was steht an?", "Bemerkt es", "Plant es", "Prüft am Ende"],
        [
          ["Post aus Kita oder Schule"],
          ["Betreuung bei Ausfällen"],
          ["Essen und Vorräte"],
          ["Arzttermine und Wege"],
          ["Sport und Ausrüstung"],
          ["Kleidung und Wäsche"],
          ["Rechnungen und Fristen"],
          ["Pausen und freie Zeit"],
          ["Eigener Punkt"],
        ],
      )}
      ${entry("Was hat dich diese Woche im Kopf am meisten beschäftigt?", 2)}
      <p class="note">Ein Eintrag sagt wenig über Zeitdruck und Aufwand aus. Die Liste ist eine Gesprächshilfe. Es gibt keinen Punktwert und keine medizinische Auswertung.</p>`,
      `${art("schulbrief")}<small>02 &nbsp; Zusammen · 5 Minuten</small>
      <h2>Hinter einer Unterschrift</h2>
      <p>Ein Ausflug steht an. Beide Eltern haben bei „Schulpost“ ihren eigenen Namen eingetragen. Beim Erzählen fällt ihnen auf, dass sie an verschiedene Schritte gedacht haben.</p>
      ${table(
        ["Beispiel aus dem Alltag", "Was im Kopf passiert"],
        [
          [
            "Montag · Kim liest den Brief",
            "Bis Donnerstag muss der Abschnitt zurück. Fehlt noch eine Unterschrift?",
          ],
          [
            "Dienstag · Jo unterschreibt",
            "Ist der Treffpunkt diesmal das Schultor oder die Bushaltestelle?",
          ],
          [
            "Mittwoch · Kim fragt nach",
            "Liegt der Abschnitt noch im Ranzen oder hat die Schule ihn schon?",
          ],
        ],
      )}
      <h3>Und wie lief es bei euch?</h3>
      <p>Nehmt eine Zeile von Seite 2. Erzählt euch den letzten konkreten Fall. Wer hat woran gedacht, bevor etwas zu sehen war?</p>
      ${entry("Diese Arbeit war für die anderen unsichtbar", 2)}
      ${entry("Das haben wir doppelt gemacht oder vergessen")}
      <aside class="accent"><h3>Ein Satz für den Einstieg</h3>„Als ich gestern die Brotdose gepackt habe, war ich im Kopf schon bei der Abholung. Was ging dir in dem Moment durch den Kopf?“</aside>`,
      `${art("regen")}<small>03 &nbsp; Vereinbarung · 5 Minuten</small>
      <h2>Ein ganzer Vorgang</h2>
      <p>Wählt eine Sache, die ihr für sieben Tage anders verteilt. Wer sie übernimmt, braucht die nötigen Informationen und Spielraum für eigene Entscheidungen.</p>
      <aside><h3>So konkret kann es sein</h3>„Jo übernimmt bis Freitag die Schulpost. Nach dem Abendessen schaut Jo in die Mappe und klärt Rückfragen direkt mit der Schule. Bei Kosten über 20 Euro sprechen wir vorher miteinander.“</aside>
      ${entry("Was übernimmt wer und bis wann?")}
      ${entry("Woran erkennt die Person, dass es losgeht?")}
      ${entry("Wo findet sie Informationen und wer hilft bei einem Ausfall?")}
      ${entry("Was darf sie selbst entscheiden und wann braucht es Rücksprache?")}
      ${entry("Woran merken wir, dass alles erledigt ist?")}
      <aside class="accent"><h3>Wenn du allein planst</h3>Such dir einen einzigen Engpass. Bitte um eine konkrete Zusage wie „Kannst du am Dienstag um 16 Uhr abholen?“ Falls niemand einspringt, streiche bewusst eine Entscheidung, etwa durch ein festes Abendessen am langen Tag.</aside>`,
      `${art("schlaf")}<small>04 &nbsp; Nach einer Woche</small>
      <h2>Was wurde leichter?</h2>
      <p>Wer musste erinnern? Wer konnte abschalten? War der Aufwand für alle tragbar?</p>
      ${entry("Diesen Gedanken konnte ich tatsächlich abgeben", 1)}
      ${entry("Hier musste ich weiter nachfragen oder einspringen", 2)}
      ${entry("Beim nächsten Mal lassen wir diesen Schritt weg")}
      <h3>Unsere Entscheidung für die nächste Woche</h3>
      <div class="steps"><b>01</b><div>Behalten, wenn alle wissen, wie es ohne Nachfragen weitergeht.</div><b>02</b><div>Anpassen, wenn etwa ein Zugang oder eine Telefonnummer fehlt.</div><b>03</b><div>Beenden, wenn die Absprache mehr Arbeit macht als vorher.</div></div>
      ${entry("Unser nächster Versuch und das Datum für den Rückblick")}
      <aside>Ihr möchtet lieber am Handy starten? <a href="https://ordilo.de/ratgeber/mental-load-familie#helfer">Zum kostenlosen Mental-Load-Check von Ordilo</a></aside>
      <p class="note">Hintergrund zum Begriff Mental Load · <a href="https://www.bpb.de/kurz-knapp/zahlen-und-fakten/sozialbericht-2024/553159/wer-macht-was-die-verteilung-der-tatsaechlichen-und-mentalen-sorgearbeit/">bpb, Sozialbericht 2024, „Wer macht was?“</a><br>Das Beispiel und die Arbeitsblätter stammen von Ordilo.</p>`,
    ],
  },
  {
    id: "familienwochenplan",
    title: "Unser Familienwochenplan",
    guide: "wochenplan-familie",
    pages: [
      `${art("kalender")}<small>Woche vom ______________ bis ______________</small>
      <h2>Unsere Woche</h2>
      <p>Erst die festen Zeiten. Wer gibt Bescheid, wenn sich der Plan ändert?</p>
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
        "week",
      )}
      ${entry("Das muss vorher fertig sein · Aufgabe, Name und Termin")}
      ${entry("Diese Pause halten wir frei")}
      <aside>Wenn die Woche voll wird, darf das hier ausfallen<div class="line"></div></aside>`,
    ],
  },
  {
    id: "uebergabe-zwei-haushalte",
    title: "Übergabe zwischen zwei Haushalten",
    guide: "wechselmodell-uebergabe",
    pages: [
      `${art("erinnerung")}<small>Wechselmodell · Für die Erwachsenen</small>
      <h2>Was reist mit?</h2>
      <p>Klärt offene Fragen direkt unter Erwachsenen.</p>
      ${entry("Tag, Uhrzeit und Treffpunkt")}
      ${table(["Was wird gebraucht?", "Liegt bereit", "Fehlt noch", "Wer klärt es?"], [["Schulsachen und Hefte"], ["Sportzeug und Schuhe"], ["Brille und Alltagshilfen"], ["Lieblingssachen"], ["Rückgabe und Originale"]], "handover")}
      ${entry("Neuer Termin oder geänderter Weg · wer ist schon informiert?")}
      ${entry("Offene Rückmeldung · wer antwortet bis wann?")}
      ${entry("Das ist schon erledigt")}
      <aside class="accent">„Das Training beginnt am Mittwoch um 17 Uhr. Kannst du die Fahrt bis heute Abend bestätigen?“</aside>
      <p class="note">Bewahrt das Blatt geschützt auf. Lasst vertrauliche Gesundheitsdaten weg.</p>`,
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
        (
          content,
          i,
        ) => `<section class="${sheet.pages.length > 1 && !i ? "hero" : ""}">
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
          width: path.endsWith("familie.webp") ? 950 : 355,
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
