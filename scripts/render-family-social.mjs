// Run from the project root after rendering the family PDFs and previews.
import { readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "playwright";
import sharp from "sharp";

const base = "docs/marketing/familienhelfer";
const packs = JSON.parse(readFileSync(base + "-carousels.json", "utf8"));
const themes = {
  "10-mental-load": [
    "#ffdfba",
    110,
    "mental-load-arbeitsheft",
    "schulbrief",
    "erinnerung",
    "schulbrief",
    "familie",
  ],
  "11-wochenplan": [
    "#ffefb9",
    131,
    "familienwochenplan",
    "kalender",
    "kalender",
    "regen",
    "schlaf",
  ],
  "12-wechselmodell": [
    "#dcecf7",
    143,
    "uebergabe-zwei-haushalte",
    "erinnerung",
    "erinnerung",
    "kalender",
    "schulbrief",
  ],
};
const embed = (path, type) =>
  "data:" + type + ";base64," + readFileSync(path).toString("base64");
const style = readFileSync("scripts/family-social.css", "utf8").replace(
  /(?:src|public)\/[\w/-]+\.(ttf|woff2)/g,
  (path, ext) => embed(path, "font/" + ext),
);
const escape = (text) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const browser = await chromium.launch({
  executablePath: process.env.PW_CHROMIUM_PATH,
});
const previews = [];
try {
  const page = await browser.newPage({
    viewport: { width: 1080, height: 1350 },
  });
  for (const pack of packs) {
    const [color, size, pdf, ...art] = themes[pack.id];
    const folder = base + "-social/" + pack.id + "/";
    await mkdir(folder, { recursive: true });
    await writeFile(folder + "caption.txt", pack.caption + "\n");
    const alt = [];
    for (const [index, slide] of pack.slides.entries()) {
      const kind = slide.kind ?? "inside";
      const n = index + 1;
      const title = escape(slide.title).split("\n");
      if (title.length === 2) title[1] = "<em>" + title[1] + "</em>";
      const example = slide.example
        ? "<aside>" + escape(slide.example) + "</aside>"
        : "";
      const img =
        kind === "end"
          ? "public/ratgeber/vorlagen/" + pdf + ".webp"
          : "public/ordilo-" + art[index] + ".webp";
      const illustration = '<img src="' + embed(img, "image/webp") + '">';
      const dots = pack.slides
        .map((_, i) => '<i class="' + (i === index ? "current" : "") + '"></i>')
        .join("");
      const html = `<!doctype html><html lang="de"><style>${style}</style>
 <article class="${kind}" style="--tone:${color};--size:${size}px">
 <header><b>Ordilo</b> ${n} / ${pack.slides.length}</header>
 <main><small>${escape(slide.label)}</small>
 <h1>${title.join("<br>")}</h1>
 <p>${escape(slide.body)}</p></main>
 ${kind === "end" ? '<div class="sheet">' + illustration + "</div>" : illustration}
 ${example}
 <footer><span>${dots}</span>${kind === "end" ? "ordilo.de" : 'Weiter <svg width="86" height="42" viewBox="0 0 86 42"><path d="M1 21H83L63 1M83 21L63 41" fill="none" stroke="currentColor" stroke-width="4"/></svg>'}</footer>
 </article></html>`;
      await page.setContent(html);
      const gaps = await page.evaluate(async () => {
        await document.fonts.ready;
        await document.querySelector("img").decode();
        const rect = (selector) =>
          document.querySelector(selector)?.getBoundingClientRect();
        const bottom = rect("main").bottom;
        return [
          rect("h1").width - document.querySelector("h1").scrollWidth,
          (rect(".cover img, .inside aside, .sheet") ?? rect("footer")).top -
            bottom,
          rect("footer").top - (rect("aside") ?? rect("main")).bottom,
        ].map(Math.round);
      });
      if (gaps.some((gap) => gap < 0))
        throw new Error(
          "Overlapping slide content in " + pack.id + " slide " + n,
        );
      const input = await page.screenshot({ path: folder + "0" + n + ".png" });
      previews.push({
        input: await sharp(input).resize(270).png().toBuffer(),
        left: 10 + index * 280,
        top: 10 + packs.indexOf(pack) * 348,
      });
      alt.push(
        n +
          ". " +
          slide.label +
          ". " +
          slide.title.replaceAll("\n", " ") +
          " " +
          slide.body +
          (slide.example ? " " + slide.example : ""),
      );
    }
    await writeFile(folder + "alt-text.txt", alt.join("\n\n") + "\n");
  }
  await sharp({
    create: {
      width: 1410,
      height: 10 + packs.length * 348,
      channels: 3,
      background: "#d2dbd5",
    },
  })
    .composite(previews)
    .png()
    .toFile(base + "-social/uebersicht.png");
} finally {
  await browser.close();
}
