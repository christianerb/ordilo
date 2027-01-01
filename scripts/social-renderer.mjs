import { readFileSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";

export const data = (path, type) =>
  "data:" + type + ";base64," + readFileSync(path).toString("base64");
export const art = (name) =>
  `<img alt="" src="${data("public/ordilo-" + name + ".webp", "image/webp")}">`;

// Render one draft set at a time, without modifying the other archives.
export async function renderSocial({
  dir,
  theme,
  slides,
  stories,
  topic,
  series,
  tool,
}) {
  const css = ["school", theme]
    .map((name) => readFileSync(`scripts/${name}-social.css`, "utf8"))
    .join("\n")
    .replace("FIGTREE", data("src/assets/fonts/Figtree.ttf", "font/ttf"));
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
          ? tool
          : 'Weiter <svg width="82" height="42"><path d="M1 21H77L58 2M77 21L58 40" stroke="currentColor" stroke-width="5" fill="none"/></svg>';
        await page.setContent(`<!doctype html><html lang="de"><style>${css}</style>
        <article class="${kind} ${story ? "story" : ""}">
          <header><b>Ordilo</b>${topic} · ${i + 1} / ${pack.length}</header>
          <main>${html}</main>
          ${story ? "" : `<footer><span>${last ? "ordilo.de/ratgeber" : series}</span>${footer}</footer>`}
        </article></html>`);
        await page.evaluate(async (story) => {
          await document.fonts.ready;
          await Promise.all([...document.images].map((img) => img.decode()));
          // Keep the story sticker area free, including absolute-positioned artwork.
          const bottom = story
            ? 1390
            : document.querySelector("footer").getBoundingClientRect().top - 35;
          for (const el of document.querySelectorAll(
            "header, main, main *:not(svg *)",
          )) {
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
}
