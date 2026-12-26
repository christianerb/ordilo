import { printables } from "@/content/printables";
import { helpers, type Helper } from "@/content/helpers";
import Image from "next/image";
import { covers } from "@/content/magazine";
import Link from "next/link";
import { guides, magazineFeatures } from "@/content/guides";
import {
  publicMetadata,
  publisher,
  serializeJsonLd,
  SITE_URL,
} from "@/lib/marketing";
import {
  AppInvitation,
  PublicShell,
} from "@/components/ordilo/marketing/public-shell";

export const metadata = publicMetadata(
  "Familienorganisation und Papierkram: Ratgeber | Ordilo",
  "Ratgeber und kostenlose Vorlagen für Familienorganisation, Kalender, Haushaltsplan, Mental Load und Dokumente. Direkt lesen, kopieren und ausprobieren.",
  "/ratgeber",
);

export default function GuidesPage() {
  const tools = Object.keys(helpers) as Helper[];
  const ordered = [
    ...magazineFeatures,
    ...guides.filter((guide) => !covers[guide.slug]),
  ];
  return (
    <PublicShell>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: serializeJsonLd({
            "@context": "https://schema.org",
            "@type": "CollectionPage",
            "@id": `${SITE_URL}/ratgeber#collection`,
            name: "Ordilo Ratgeber",
            inLanguage: "de-DE",
            url: `${SITE_URL}/ratgeber`,
            publisher,
            mainEntity: {
              "@type": "ItemList",
              itemListElement: ordered.map((guide, index) => ({
                "@type": "ListItem",
                position: index + 1,
                name: guide.title,
                url: `${SITE_URL}/ratgeber/${guide.slug}`,
              })),
            },
          }),
        }}
      />
      <h1 className="family-display max-w-3xl text-[min(10vw,4.4rem)]">
        Das Familienmagazin
      </h1>
      <p className="mt-4 max-w-xl text-lg leading-relaxed text-muted-foreground">
        Wer holt heute ab? Was steht im Elternbrief? Und was machen wir, wenn es
        am Samstag regnet?
      </p>
      <section
        id="helfer"
        aria-labelledby="tools-heading"
        className="mt-10 scroll-mt-6 rounded-ordilo-md bg-muted p-5 sm:p-8"
      >
        <h2 id="tools-heading" className="family-display text-3xl">
          Kostenlose Helfer für Familien
        </h2>
        <p className="mt-3">
          Direkt ausprobieren und als PDF drucken. Ohne Anmeldung.
        </p>
        <ul className="mt-5 grid gap-x-8 sm:grid-cols-2">
          {tools.map((helper) => {
            const guide = guides.find((entry) => entry.helper === helper);
            return (
              guide && (
                <li key={helper}>
                  <Link
                    href={`/ratgeber/${guide.slug}#helfer`}
                    className="focus-ring block border-t border-border py-3 font-medium text-primary underline-offset-4 hover:underline"
                  >
                    {helpers[helper]}
                  </Link>
                </li>
              )
            );
          })}
        </ul>
      </section>
      <section id="vorlagen" className="mt-10 scroll-mt-6">
        <h2 className="family-display text-3xl">PDFs zum Ausdrucken</h2>
        <ul className="mt-5 grid gap-6 md:grid-cols-3">
          {printables.map((item) => (
            <li key={item.href} className="border-t border-border pt-4">
              <a
                href={item.href}
                download
                className="focus-ring font-semibold text-primary underline underline-offset-4"
              >
                {item.name} (PDF)
              </a>
              <p className="mt-2 leading-relaxed text-muted-foreground">
                {item.description}
              </p>
            </li>
          ))}
        </ul>
      </section>
      <div className="mt-10 divide-y divide-border border-y border-border">
        {ordered.map((guide, index) => (
          <article
            key={guide.slug}
            className="grid items-center gap-4 py-7 sm:grid-cols-[8rem_1fr]"
          >
            {covers[guide.slug] ? (
              <Image
                src={`/ordilo-${covers[guide.slug]}.webp`}
                alt=""
                width={136}
                height={136}
                className="w-24 mix-blend-multiply sm:w-32"
              />
            ) : (
              <span
                className="text-lg font-medium text-primary"
                aria-hidden="true"
              >
                {String(index + 1).padStart(2, "0")}
              </span>
            )}
            <div>
              <p className="text-sm text-muted-foreground">{guide.topic}</p>
              <h2 className="family-display mt-2 text-[1.7rem] sm:text-3xl">
                <Link
                  href={`/ratgeber/${guide.slug}`}
                  className="focus-ring rounded-sm hover:text-primary"
                >
                  {guide.title}
                </Link>
              </h2>
              <p className="mt-3 max-w-2xl leading-relaxed text-muted-foreground">
                {guide.description}
              </p>
            </div>
          </article>
        ))}
      </div>
      <p className="mt-6 max-w-2xl text-sm leading-relaxed text-muted-foreground">
        Diese Ratgeber werden von Ordilo, dem Anbieter der App, veröffentlicht.
        Eigene Organisationsvorschläge und Produktangaben sind als solche
        erkennbar. Externe Anleitungen sind verlinkt.
      </p>
      <AppInvitation />
    </PublicShell>
  );
}
