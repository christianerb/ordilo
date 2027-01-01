import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  CalendarDays,
  CalendarClock,
  Download,
  Files,
  FolderHeart,
  HeartHandshake,
  MessagesSquare,
  MailCheck,
  MailOpen,
  ReceiptEuro,
  Shapes,
  School,
  Sparkles,
  Sun,
  Archive,
} from "lucide-react";
import { GuideLibrary } from "@/components/ordilo/marketing/guide-library";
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

const indexMetadata = publicMetadata(
  "Familienorganisation und Papierkram: Ratgeber | Ordilo",
  "Ratgeber und kostenlose Vorlagen für Familienorganisation, Kalender, Haushaltsplan, Mental Load und Dokumente. Direkt lesen, kopieren und ausprobieren.",
  "/ratgeber",
);

// React hoists the index canonical into <head> and removes it with this page.
// During fast navigation the async metadata boundary could leave it behind.
export const metadata = { ...indexMetadata, alternates: null };

const toolDetails = {
  mental: [HeartHandshake, "Unsichtbare Arbeit aufteilen"],
  council: [MessagesSquare, "Wer musste noch ans Packen denken?"],
  week: [CalendarDays, "Termine und Wege planen"],
  closure: [CalendarClock, "Wo fehlt noch Betreuung für Kita oder Hort?"],
  mail: [MailCheck, "Rückgabe, Termin und Zahlung trennen"],
  school: [School, "Betreuung und Abholung prüfen"],
  cleaning: [Sparkles, "Putzdienste verteilen"],
  emergency: [FolderHeart, "Eine Vertretung vorbereiten"],
  fees: [ReceiptEuro, "Monats- und Jahreskosten prüfen"],
  notice: [CalendarClock, "Kalendertage zurückzählen"],
  archive: [Archive, "Fristen für über 50 Unterlagen"],
  letter: [MailOpen, "Drei Musterbriefe lesen"],
} as const;

export default function GuidesPage() {
  const tools = Object.keys(helpers) as Helper[];
  const ordered = [
    ...magazineFeatures,
    ...guides.filter((guide) => !covers[guide.slug]),
  ];
  return (
    <PublicShell>
      <link rel="canonical" href={`${SITE_URL}/ratgeber`} />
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
      <div className="journal-hero">
        <div>
          <p className="journal-label">
            <Sun aria-hidden="true" size={19} /> Das Familienmagazin
          </p>
          <h1 className="family-display">
            Wer denkt hier <br />
            an{" "}
            <em>
              alles?
              <svg viewBox="0 0 220 14" aria-hidden="true">
                <path d="M3 11Q83 0 217 7Q109 4 25 13" fill="#db7535" />
              </svg>
            </em>
          </h1>
          <p className="journal-deck">
            Elternbriefe, Sporttasche, Abendessen. Findet in acht Fragen heraus,
            wer in eurer Familie woran denkt.
          </p>
          <Link
            className="journal-button focus-ring"
            href="/ratgeber/mental-load-familie#helfer"
          >
            Zum Mental-Load-Check <ArrowRight size={19} aria-hidden="true" />
          </Link>
        </div>
        <Image
          alt=""
          priority
          src="/ordilo-familie.webp"
          width={720}
          height={720}
          sizes="(max-width: 720px) 90vw, 560px"
        />
      </div>
      <nav className="journal-nav" aria-label="Im Familienmagazin">
        <a href="#helfer">
          <Shapes aria-hidden="true" />
          Helfer
        </a>
        <a href="#vorlagen">
          <Files aria-hidden="true" />
          PDF-Vorlagen
        </a>
        <a href="#artikel">
          <BookOpen aria-hidden="true" />
          Ratgeber
        </a>
      </nav>
      <section
        id="helfer"
        aria-labelledby="tools-heading"
        className="journal-section"
      >
        <h2 id="tools-heading" className="family-display">
          Was steht <em>heute</em> an?
        </h2>
        <p className="journal-deck">
          {tools.length} kostenlose Helfer. Alle ohne Anmeldung.
        </p>
        <ul className="journal-tools">
          {tools.map((helper) => {
            const guide = guides.find((entry) => entry.helper === helper);
            const [Icon, detail] = toolDetails[helper];
            const label =
              helper === "archive"
                ? "Was muss bleiben?"
                : helper === "notice"
                  ? "Wann kündigen?"
                  : helpers[helper];
            return (
              guide && (
                <li key={helper}>
                  <Link
                    href={`/ratgeber/${guide.slug}#helfer`}
                    aria-label={
                      label === helpers[helper]
                        ? label
                        : label + " · " + helpers[helper]
                    }
                    className="focus-ring"
                  >
                    <Icon size={28} strokeWidth={1.6} aria-hidden="true" />
                    <ArrowUpRight size={20} aria-hidden="true" />
                    <h3 className="family-display">{label}</h3>
                    <span>{detail}</span>
                  </Link>
                </li>
              )
            );
          })}
        </ul>
      </section>
      <section id="vorlagen" className="journal-section">
        <h2 className="family-display">
          Für den <em>Küchentisch</em>
        </h2>
        <p className="journal-deck">
          {printables.length} Vorlagen zum Herunterladen, Ausdrucken und Ausfüllen.
        </p>
        <ul className="journal-prints">
          {printables.map((item) => (
            <li key={item.href}>
              <a href={item.href} download className="focus-ring">
                <div>
                  <Image
                    alt=""
                    src={item.href.replace(".pdf", ".webp")}
                    width={600}
                    height={848}
                    unoptimized
                  />
                </div>
                <span className="journal-label">
                  <Download size={16} aria-hidden="true" /> PDF herunterladen ·{" "}
                  {item.pages === 1 ? "1 Seite" : item.pages + " Seiten"}
                </span>
                <h3 className="family-display">{item.name}</h3>
              </a>
              <p>{item.description}</p>
            </li>
          ))}
        </ul>
      </section>
      <GuideLibrary
        items={ordered.map(({ slug, title, topic, description }) => ({
          slug,
          title,
          topic,
          description,
          cover: covers[slug],
        }))}
      />
      <p className="mt-6 max-w-2xl text-sm leading-relaxed text-muted-foreground">
        Diese Ratgeber werden von Ordilo, dem Anbieter der App, veröffentlicht.
        Eigene Organisationsvorschläge und Produktangaben sind als solche
        erkennbar. Externe Anleitungen sind verlinkt.
      </p>
      <AppInvitation />
    </PublicShell>
  );
}
