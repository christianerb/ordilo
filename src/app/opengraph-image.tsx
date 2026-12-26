import { OG_SIZE, renderOgImage } from "@/lib/og-image";

export const alt = "Ordilo – Eure Familienhilfe in WhatsApp";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function Image() {
  return renderOgImage({
    title: "Du musst nicht an alles denken.",
    subtitle: "Euer Elefantengedächtnis für den Familienalltag. In WhatsApp.",
  });
}
