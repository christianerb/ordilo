// Serves an exported web preview and screenshots its start screen at iPhone size.
// Usage: node preview-shot.cjs <export-dir> <out.png>
const http = require("http");
const fs = require("fs");
const path = require("path");
const { chromium, devices } = require("@playwright/test");

const [root, out] = process.argv.slice(2);
const types = { ".js": "text/javascript", ".html": "text/html", ".css": "text/css", ".png": "image/png", ".ttf": "font/ttf", ".json": "application/json" };

const server = http.createServer((request, response) => {
  let file = path.join(root, path.normalize(decodeURIComponent(request.url.split("?")[0])));
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(root, "index.html");
  response.setHeader("content-type", types[path.extname(file)] || "application/octet-stream");
  fs.createReadStream(file).pipe(response);
});

server.listen(0, "127.0.0.1", async () => {
  const executablePath = process.env.PW_CHROMIUM_PATH;
  const browser = await chromium.launch(executablePath ? { executablePath } : {});
  const page = await (await browser.newContext({ ...devices["iPhone 15"] })).newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForTimeout(5000);
  await page.screenshot({ path: out });
  console.log("page errors:", errors);
  await browser.close();
  server.close();
});
