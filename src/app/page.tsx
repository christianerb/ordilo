import type { Metadata } from "next";
import { LandingPage } from "./landing-page";
import { publicMetadata } from "@/lib/marketing";

export const metadata: Metadata = publicMetadata(
  "Ordilo – Familienalltag organisieren per WhatsApp",
  "Schick Ordilo Fotos, PDFs oder Sprachnachrichten per WhatsApp. Ordilo merkt sich eure Familieninfos, erinnert an Aufgaben und schickt euch morgens den Tagesplan.",
  "/",
);

/**
 * Root page.
 *
 * Rendered statically so visitors and crawlers get the landing page from
 * the CDN. Signed-in users never see it: the middleware redirects them to
 * /home (and from there to onboarding when needed) before this renders.
 */
export default function HomePage() {
  return <LandingPage />;
}
