import { OG_SIZE, renderOgImage } from "@/lib/og-image";

export const alt = "Ordilo – Familienalltag organisieren per WhatsApp";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function Image() {
  return renderOgImage({
    title: "Sag’s Ordilo. Einfach per WhatsApp.",
    subtitle: "Ordilo merkt sich eure Familieninfos und erinnert euch an Termine.",
  });
}
