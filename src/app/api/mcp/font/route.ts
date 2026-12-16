import { readFile } from "node:fs/promises";
import { join } from "node:path";

export const dynamic = "force-static";

export async function GET() {
  const font = await readFile(join(process.cwd(), "src/assets/fonts/Figtree.ttf"));
  return new Response(new Uint8Array(font), {
    headers: { "Content-Type": "font/ttf", "Cache-Control": "public, max-age=86400" },
  });
}
