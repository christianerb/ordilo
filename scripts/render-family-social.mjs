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
  "13-schichtplan": [
    "#d7eddf",
    139,
    "schichtplan-eltern",
    "erinnerung",
    "kalender",
    "erinnerung",
    "familie",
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
function timetable(stops) {
  const stations = stops.map(
    ([time, place]) =>
      `<div><strong>${escape(time)}</strong><span>${escape(place)}</span></div>`,
  );
  return `<aside class="timetable">${stations.join("")}</aside>`;
}

async function renderStory(page, folder, story, color) {
  await page.setViewportSize({ width: 1080, height: 1920 });
  await writeFile(folder + "story-caption.txt", story.caption + "\n");
  const descriptions = [];
  for (const [index, frame] of story.frames.entries()) {
    const n = index + 1;
    const [first, second] = frame.title.split("\n");
    const image = embed("public/ordilo-" + frame.art + ".webp", "image/webp");
    await page.setContent(`<!doctype html><html lang="de"><style>${style}</style>
      <article class="story" style="--tone:${color}">
      <header><b>Ordilo</b> ${n} / ${story.frames.length}</header>
      <main><small>${escape(frame.label)}</small>
      <h1>${escape(first)}<br><em>${escape(second)}</em></h1>
      <p>${escape(frame.body)}</p></main>
      <img src="${image}"><aside>${escape(frame.example)}</aside>
      </article></html>`);
    // Leave space for the platform controls and a link sticker below the text.
    const fits = await page.evaluate(async () => {
      await document.fonts.ready;
      await document.querySelector("img").decode();
      return (
        document.querySelector("aside").getBoundingClientRect().bottom <=
          1500 &&
        [...document.querySelectorAll("h1, p, aside")].every(
          (el) => el.scrollWidth <= el.clientWidth,
        )
      );
    });
    if (!fits) throw new Error("Story outside safe area, frame " + n);
    await page.screenshot({ path: folder + "story-0" + n + ".png" });
    descriptions.push(n + ". " + frame.alt);
  }
  await writeFile(
    folder + "story-alt-text.txt",
    descriptions.join("\n\n") + "\n",
  );
  await page.setViewportSize({ width: 1080, height: 1350 });
}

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
      const example = slide.stops
        ? timetable(slide.stops)
        : slide.example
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
          (slide.alt ??
            slide.label +
              ". " +
              slide.title.replaceAll("\n", " ") +
              " " +
              slide.body +
              (slide.example ? " " + slide.example : "")),
      );
    }
    if (pack.story) await renderStory(page, folder, pack.story, color);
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
