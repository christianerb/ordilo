// Only the test process knows the generated database and WhatsApp secrets.
// Keep Vitest, Docker and SQL logs off the MCP transport.
import { spawn } from "node:child_process";
import { mkdtempSync, rmdirSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { story: { type: "string" }, mcp: { type: "boolean" }, live: { type: "string" }, help: { type: "boolean" } },
});
if (values.help) {
  console.log(`npm run qa:whatsapp                       # Familienchecks
npm run qa:whatsapp -- "Mara:Familieneinkauf: Milch" "Enno:Einkaufsliste" "Enno:#1"
npm run qa:whatsapp -- --story S001       # eine von 100 Gesprächsfolgen
node scripts/whatsapp-qa.mjs --mcp        # lokale Agentenverbindung
Nur erfundene Daten verwenden. --live N erlaubt 1–100 kostenpflichtige Modellanfragen.`);
  process.exit(0);
}
if (values.story !== undefined && (values.mcp || positionals.length || !/^S(?:00[1-9]|0[1-9][0-9]|100)$/.test(values.story)))
  throw Error("--story akzeptiert genau einen Fall S001 bis S100 ohne eigene Nachrichten.");
if (values.mcp && positionals.length) throw Error("Keine Chatnachrichten im MCP-Modus.");
if (positionals.length > 50 || positionals.some(line => !/^(Mara|Enno):\s*\S/s.test(line) || line.length > 1505))
  throw Error("Maximal 50 Nachrichten mit Mara: oder Enno: angeben.");
const limit = values.live ?? "0";
const key = process.env.OPENAI_API_KEY?.trim() || process.env.OpenAIKey?.trim();
if (values.live !== undefined && (!/^(?:[1-9]\d?|100)$/.test(limit) || !key || key.startsWith("placeholder")))
  throw Error("--live braucht ein Limit von 1 bis 100 und einen Modellschlüssel.");

const root = fileURLToPath(new URL("../", import.meta.url));
const env = { ...process.env, PATH: join(root, "node_modules/.bin") + ":" + process.env.PATH, ORDILO_STORIES: "qa", ORDILO_QA_LIMIT: limit,
  ORDILO_QA_STORY: values.story ?? "", ORDILO_QA_MESSAGES: JSON.stringify(positionals), ORDILO_STRESS: "0" };
delete env.ORDILO_QA_SOCKET;
delete env.OpenAIKey;
env.OPENAI_API_KEY = values.live ? key : "";
let bridge;
if (values.mcp) {
  // A single private Unix socket bridges the Vitest worker's isolated stdio.
  const directory = mkdtempSync(join(tmpdir(), "ordilo-qa-"));
  env.ORDILO_QA_SOCKET = join(directory, "mcp");
  bridge = createServer(socket => {
    bridge.close();
    process.stdin.pipe(socket).pipe(process.stdout, { end: false });
    socket.on("close", () => process.stdin.pause());
  });
  // MCP clients may terminate the parent before Docker finishes cleanup.
  bridge.once("close", () => rmdirSync(directory));
  await new Promise((resolve, reject) => bridge.once("error", reject).listen(env.ORDILO_QA_SOCKET, resolve));
}
const child = spawn("bash", ["scripts/test-whatsapp.sh"], {
  cwd: root, env,
  stdio: ["ignore", values.mcp ? 2 : 1, 2],
});
child.on("exit", code => {
  if (bridge?.listening) bridge.close();
  process.exitCode = code ?? 1;
});
