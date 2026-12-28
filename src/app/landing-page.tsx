import { FamilyWeek } from "@/components/ordilo/marketing/family-week";
import { MentalLoad } from "@/components/ordilo/marketing/mental-load";
import { settingsPath } from "@/lib/whatsapp/week";
import Image from "next/image";
import Link from "next/link";
import { SignupLink } from "@/components/ordilo/marketing/signup-link";
import {
  ArrowRight,
  Check,
  ChevronDown,
  MessageCircle,
  ArrowUpRight,
} from "lucide-react";
import { AppGallery } from "@/components/ordilo/marketing/app-gallery";

import { OrdiloWordmark } from "@/components/ordilo/ordilo-wordmark";

import {
  APP_PREVIEW_VIDEO,
  APP_STORE_URL,
  appPreviewVideoSchema,
  founder,
  publisher,
  SCREENSHOTS,
  softwareApplication,
  serializeJsonLd,
  SITE_URL,
} from "@/lib/marketing";
import { guides, magazineFeatures } from "@/content/guides";

const faqItems = [
  {
    question: "Was ist Ordilo?",
    answer:
      "Ordilo ist eure digitale Familienhilfe in WhatsApp. Ihr schickt Fotos, PDFs oder Sprachnachrichten per WhatsApp. Ordilo merkt sich wichtige Infos, findet Antworten in euren Unterlagen und erinnert euch an Aufgaben. Eure Dokumente könnt ihr auch auf dem iPhone und im Browser verwalten.",
  },
  {
    question: "Wie hilft Ordilo gegen Mental Load in der Familie?",
    answer:
      "Wer an den Schwimmkurs denkt, hat oft auch die Uhrzeit, die Tasche und den Fahrdienst im Kopf. Ordilo kann sich solche Infos für euch merken. So können beide Eltern nachfragen. Mit „Hinweise an“ meldet sich Ordilo zum Beispiel, wenn Termine zusammenfallen oder am Nachmittag noch Aufgaben für heute offen sind.",
  },
  {
    question: "Was merkt sich Ordilo aus WhatsApp?",
    answer:
      "Mit deiner Freigabe merkt sich Ordilo wichtige Infos aus euren Nachrichten von selbst, etwa Trainingszeiten oder wo die Schwimmbrille liegt. Frag „Was hast du dir gemerkt?“ und prüfe die Antwort. Eine persönliche Textnotiz mit „Privat:“ bleibt auf diese WhatsApp-Verbindung beschränkt.",
  },
  {
    question: "Wie finde ich einen alten Brief aus WhatsApp wieder?",
    answer:
      "Schick Ordilo ein Foto oder PDF bis 4 MB im verbundenen Einzelchat. Mit deiner Lesefreigabe und KI-Einwilligung legt Ordilo die Datei automatisch für eure Familie ab und liest den Text. Auch Jahre später kannst du nach dem Inhalt suchen, solange die Datei und deine Freigabe noch da sind. Schreib zum Beispiel „Suche in meinen Dateien nach Schulfahrt“.",
  },
  {
    question: "Kann Ordilo für mich im Internet suchen?",
    answer:
      "Ja. Frag zum Beispiel per WhatsApp „Was können wir am Samstag bei Regen in Hamburg mit Kindern machen?“ Ordilo kann öffentliche Informationen nachschlagen, Möglichkeiten vergleichen und dir einen Ausflug vorschlagen. Eintrittskarten buchst du selbst.",
  },
  {
    question: "Wie nutze ich Ordilo über WhatsApp?",
    answer:
      "Öffne über „Ordilo auf WhatsApp ausprobieren“ den Chat und sende die vorbereitete Nachricht. Für Mias Woche brauchst du kein Konto. Für eigene Termine und Nachrichten verbindest du deine Nummer in den Familieneinstellungen von Ordilo. Danach kannst du Fragen als Text oder Sprachnachricht schicken. Du kannst den Zugriff dort jederzeit wieder entziehen. Bereits gesendete Nachrichten bleiben im Chat.",
  },
  {
    question: "Wie weit im Voraus kann mich Ordilo per WhatsApp erinnern?",
    answer:
      "Eine einzelne WhatsApp-Erinnerung kannst du bis zu 23 Stunden im Voraus einstellen. Prüfe den Vorschlag im Chat und tippe auf „Ja, erinner mich“. Für spätere Fristen legst du eine Aufgabe mit Datum in Ordilo an.",
  },
  {
    question: "Was ist der Unterschied zu einem Cloud-Ordner?",
    answer:
      "Ein Cloud-Ordner ist vor allem eine Dateiablage. Ordilo ergänzt eure Familienablage um erkannte Angaben und Antworten mit Fundstellen. Du prüfst die Angaben und kannst später nach Beträgen, Terminen oder Nummern fragen.",
  },
  {
    question: "Kann das nicht auch ChatGPT?",
    answer:
      "Auch allgemeine KI-Chats können Dokumente auswerten. Ordilo verbindet die Fragen zu euren Unterlagen mit einer gemeinsamen Familienablage, bestätigten Angaben und Aufgaben. Welche Lösung passt, hängt davon ab, wie ihr Dokumente gemeinsam nutzen möchtet.",
  },
  {
    question: "Wer kann meine Dokumente lesen?",
    answer:
      "Eingeladene Personen in eurem Familienbereich können die gemeinsamen Unterlagen nutzen. Für KI-Funktionen werden Inhalte nach deiner Einwilligung an Dienstleister wie OpenAI und Datalab übermittelt, auch in die USA. Details findest du in der Datenschutzerklärung.",
  },
  {
    question: "Was kostet Ordilo?",
    answer:
      "Scannen, Fragen stellen und an Fristen erinnern lassen ist kostenlos. Mit Ordilo Plus sprichst du in der iPhone-App live mit Ordilo über eure Unterlagen. Plus kostet 7,99 € im Monat oder 79,99 € im Jahr und gilt für die ganze Familie.",
  },
  {
    question: "Gibt es Ordilo für Android?",
    answer:
      "Ordilo gibt es als iPhone-App und im Browser unter ordilo.de. Mit einem Android-Handy kannst du Ordilo im Browser nutzen.",
  },
] as const;

const comparisonRows = [
  {
    need: "Briefe gemeinsam ablegen",
    folder: "Ja, mit festen Ordnernamen",
    chat: "Je nach Freigabe und Projekt",
    ordilo: "Ja, im Familienbereich",
  },
  {
    need: "Fragen an alle eigenen Unterlagen",
    folder: "Dateisuche, teils mit KI",
    chat: "Für hochgeladene Dateien im Chat",
    ordilo: "Ja, mit Fundstelle im Dokument",
  },
  {
    need: "An Fristen erinnern",
    folder: "Nein",
    chat: "Je nach Dienst und Zeitplan",
    ordilo: "Ja, für erkannte Fristen",
  },
  {
    need: "Angaben vor dem Speichern prüfen",
    folder: "Nicht vorgesehen",
    chat: "Nicht vorgesehen",
    ordilo: "Ja, du bestätigst Beträge und Termine",
  },
] as const;

const structuredData = {
  "@context": "https://schema.org",
  "@graph": [
    publisher,
    {
      "@type": "WebSite",
      "@id": `${SITE_URL}/#website`,
      name: "Ordilo",
      url: SITE_URL,
      inLanguage: "de-DE",
      publisher: { "@id": publisher["@id"] },
      about: { "@id": softwareApplication["@id"] },
    },
    founder,
    softwareApplication,
    appPreviewVideoSchema,
    {
      "@type": "FAQPage",
      "@id": `${SITE_URL}/#faq`,
      isPartOf: { "@id": `${SITE_URL}/#website` },
      about: { "@id": softwareApplication["@id"] },
      inLanguage: "de-DE",
      mainEntity: faqItems.map((item) => ({
        "@type": "Question",
        name: item.question,
        acceptedAnswer: {
          "@type": "Answer",
          text: item.answer,
        },
      })),
    },
  ],
};

export function LandingPage() {
  return (
    <main className="family-page relative isolate min-h-dvh overflow-hidden bg-[#fffdf8] text-[var(--graphite)]">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(structuredData) }}
      />

      <div className="mx-auto w-full max-w-[1220px] px-5 sm:px-10">
        <header className="flex items-center justify-between py-4 sm:py-6">
          <OrdiloWordmark
            mascotSize={34}
            className="landing-wordmark"
            labelClassName="text-[1.65rem] font-bold tracking-[-0.045em] text-[var(--petrol-darker)]"
          />
          <nav
            aria-label="Hauptnavigation"
            className="hidden items-center gap-8 text-base font-medium md:flex"
          >
            <a className="focus-ring py-3 hover:underline" href="#whatsapp">
              WhatsApp
            </a>
            <a className="focus-ring py-3 hover:underline" href="#dokumente">
              Dokumente
            </a>
            <a className="focus-ring py-3 hover:underline" href="#preise">
              Preise
            </a>
            <Link className="focus-ring py-3 hover:underline" href="/ratgeber">
              Ratgeber
            </Link>
            <a className="focus-ring py-3 hover:underline" href="#faq">
              FAQ
            </a>
          </nav>
          <SignupLink className="focus-ring inline-flex min-h-11 items-center gap-1 text-[15px] font-medium hover:underline">
            Anmelden
            <ArrowUpRight className="size-4" aria-hidden="true" />
          </SignupLink>
        </header>

        <section className="grid items-center gap-8 pb-12 pt-4 sm:pb-20 lg:grid-cols-[1.06fr_1fr] lg:gap-10 lg:pt-8">
          <div className="mx-auto max-w-xl text-center lg:mx-0 lg:text-left">
            <h1 className="family-display text-[min(11.9vw,4.6rem)] lg:text-[min(6.25vw,4.9rem)]">
              Du musst nicht <br />
              an alles <em>denken.</em>
            </h1>
            <p className="mx-auto mt-5 max-w-[26rem] text-pretty text-[17px] leading-[1.46] text-[#3d504c] sm:text-xl lg:mx-0 lg:mt-7">
              Eure Familienhilfe in WhatsApp. Ordilo merkt sich Termine,
              erinnert euch und sucht im Netz nach Ausflugsideen.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-x-5 gap-y-1 lg:mt-8 lg:justify-start">
              <a
                href="/api/whatsapp/start"
                data-testid="landing-cta-hero"
                className="family-action"
              >
                <MessageCircle className="size-5" aria-hidden="true" />
                Ordilo auf WhatsApp ausprobieren
              </a>
              <a
                href="#whatsapp"
                className="focus-ring inline-flex min-h-11 items-center gap-1 text-[15px] font-semibold text-[#153e35] hover:underline sm:text-base"
              >
                Mias Woche ansehen
                <ArrowRight aria-hidden="true" className="size-4 rotate-45" />
              </a>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-[#536861]">
              Ohne Konto loslegen.{" "}
              <a
                href="#verbinden"
                className="focus-ring underline underline-offset-4"
              >
                So geht’s
              </a>
            </p>
          </div>
          <AgentPreview />
        </section>

        <section
          id="whatsapp"
          aria-labelledby="whatsapp-heading"
          className="family-band scroll-mt-4 bg-[#eef4e9]"
        >
          <FamilyWeek />
        </section>

        <MentalLoad />
        <section id="dokumente" className="mx-auto max-w-5xl pb-16 lg:pb-24">
          <h2 className="family-display mx-auto max-w-xl text-center text-4xl sm:text-5xl">
            Ein Foto reicht.
          </h2>
          <p className="mx-auto mt-4 max-w-md text-balance text-center text-lg text-[#3d504c]">
            Der Ausflug ist erst im Juni. Die Schule braucht die Unterschrift
            schon am{" "}
            <em className="school-deadline relative whitespace-nowrap not-italic">
              Freitag.
              <svg
                aria-hidden="true"
                viewBox="0 0 84 9"
                className="absolute -bottom-1 left-0 w-full"
              >
                <path
                  d="M2 7Q41 -1 82 5"
                  pathLength="1"
                  fill="none"
                  stroke="#cf6125"
                  strokeWidth="3"
                  strokeLinecap="round"
                />
              </svg>
            </em>
          </p>
          <ol className="mx-auto mt-8 grid max-w-md gap-5 md:max-w-none md:grid-cols-3 md:gap-9">
            {[
              {
                image: "schulbrief",
                title: "Montag · Foto schicken",
                text: "Du schickst Ordilo ein Foto per WhatsApp. „Bis wann muss der Zettel zurück?“",
                alt: "Ordilo hält den Schulbrief neben dem Ranzen hoch.",
              },
              {
                image: "kalender",
                title: "Montag · Frist prüfen",
                text: "Du prüfst das Datum im Brief und bestätigst die Aufgabe für Donnerstag.",
                alt: "Ordilo kreist einen Tag im Kalender ein.",
              },
              {
                image: "erinnerung",
                title: "Donnerstag · Unterschreiben",
                text: "Ordilo erinnert dich morgens im Chat. Unterschrift drauf, Zettel in die Mappe und ab zur Schule.",
                alt: "Ordilo läutet die Erinnerungsglocke.",
              },
            ].map(({ image, title, text, alt }) => (
              <li
                key={image}
                className="school-step grid grid-cols-[28%_1fr] items-center gap-3 md:block md:text-center"
              >
                <Image
                  src={`/ordilo-${image}.webp`}
                  width={640}
                  height={640}
                  sizes="(min-width:768px) 196px, 120px"
                  alt={alt}
                  className="mx-auto w-full max-w-[196px] mix-blend-multiply"
                />
                <div>
                  <h3 className="font-semibold leading-snug text-[#153e35] md:mt-4 md:text-lg">
                    {title}
                  </h3>
                  <p className="mx-auto mt-1 max-w-[19rem] text-pretty leading-relaxed text-[#3d504c]">
                    {text}
                  </p>
                </div>
              </li>
            ))}
          </ol>
          <Link
            className="family-link mx-auto mt-6 flex w-fit"
            href="/ratgeber/kita-schulbriefe-organisieren"
          >
            Kita- und Schulbriefe organisieren{" "}
            <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
          </Link>
        </section>

        <section
          id="verbinden"
          className="family-band scroll-mt-4 bg-[#153e35] text-white"
          aria-labelledby="setup-heading"
        >
          <div className="mx-auto grid max-w-4xl gap-6 py-11 md:grid-cols-[1fr_1.2fr] md:gap-16 md:py-16">
            <div>
              <h2
                id="setup-heading"
                className="family-display text-4xl sm:text-5xl"
              >
                Und jetzt eure Familie.
              </h2>
              <Link
                href={settingsPath}
                className="focus-ring press-scale mt-6 inline-flex min-h-12 items-center gap-2 rounded-full bg-[#fffdf8] px-6 font-semibold text-[#153e35] hover:bg-white"
              >
                Familienkonto verbinden{" "}
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </div>
            <div>
              <ol className="list-decimal space-y-3 pl-5 leading-relaxed marker:font-semibold marker:text-[#bcdfc9]">
                <li>
                  Öffne WhatsApp und schick die vorbereitete Nachricht ab. Für
                  Mias Woche brauchst du kein Konto.
                </li>
                <li>
                  Für deine Familie folgst du dem Link im Chat. Melde dich bei
                  Ordilo an und wähle „WhatsApp verbinden“.
                </li>
                <li>
                  Sende den Code im Chat. Prüfe deine Nummer im Browser und
                  entscheide, was Ordilo nutzen darf.
                </li>
              </ol>
              <Link
                href="/ratgeber/whatsapp-familienassistent-einrichten"
                className="focus-ring mt-2 inline-flex min-h-11 items-center gap-2 font-semibold underline underline-offset-4"
              >
                Anleitung und Freigaben{" "}
                <ArrowRight aria-hidden="true" className="size-4" />
              </Link>
            </div>
          </div>
        </section>
        <section
          className="mx-auto grid max-w-4xl gap-6 py-12 md:grid-cols-[1fr_1.2fr] md:gap-16 md:py-16"
          aria-labelledby="privacy-heading"
        >
          <div>
            <h2
              id="privacy-heading"
              className="family-display text-4xl sm:text-5xl"
            >
              Was bleibt privat?
            </h2>
            <p className="mt-4 leading-relaxed text-[#3d504c]">
              WhatsApp ist freiwillig. Schon beim Senden des Codes verarbeitet
              Meta deine Nummer und Nachricht. KI-Dienste nutzen wir nur mit
              deiner Einwilligung. Dabei können Daten auch außerhalb der EU
              verarbeitet werden.
            </p>
          </div>
          <div>
            <ul className="divide-y divide-[#153e35]/15">
              {[
                "Dokumenten- und Kontospeicher in der EU",
                "Verschlüsselt auf dem Weg und im Speicher",
                "Keine Werbung und kein Verkauf deiner Daten",
              ].map((item) => (
                <li
                  key={item}
                  className="flex items-start gap-3 py-3 leading-snug"
                >
                  <Check
                    className="mt-0.5 size-5 shrink-0 text-[#276858]"
                    aria-hidden="true"
                  />
                  {item}
                </li>
              ))}
            </ul>
            <Link href="/datenschutz" className="family-link mt-2 inline-flex">
              So schützen wir deine Daten{" "}
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </div>
        </section>

        <section
          className="family-band bg-[#f2efe7]"
          aria-labelledby="screenshots-heading"
        >
          <div className="mx-auto grid max-w-4xl items-center gap-7 py-12 text-center md:grid-cols-2 md:gap-16 md:py-16 md:text-left">
            <div>
              <h2
                id="screenshots-heading"
                className="family-display text-4xl sm:text-5xl"
              >
                Und wo steht das <em>genau?</em>
              </h2>
              <p className="mx-auto mt-4 max-w-sm text-pretty text-lg leading-relaxed text-[#3d504c] md:mx-0">
                In der iPhone-App siehst du die Stelle im Originalbrief. So
                kannst du eine Frist direkt nachlesen.
              </p>
              <a href={APP_STORE_URL} className="family-link mt-4 inline-flex">
                Kostenlos im App Store laden{" "}
                <ArrowRight className="size-4" aria-hidden="true" />
              </a>
            </div>
            <AppGallery
              captions={[
                APP_PREVIEW_VIDEO.title,
                ...SCREENSHOTS.map((shot) => shot.caption),
              ]}
            >
              <video
                src={APP_PREVIEW_VIDEO.src}
                poster={APP_PREVIEW_VIDEO.poster}
                width={APP_PREVIEW_VIDEO.width}
                height={APP_PREVIEW_VIDEO.height}
                controls
                muted
                playsInline
                preload="none"
                aria-label={APP_PREVIEW_VIDEO.description}
                className="h-auto bg-muted"
              />
              {SCREENSHOTS.map((shot) => (
                <Image
                  key={shot.src}
                  src={shot.src}
                  width={shot.width}
                  height={shot.height}
                  alt={shot.alt}
                  sizes="272px"
                  className="h-auto"
                />
              ))}
            </AppGallery>
          </div>
        </section>

        <section
          id="preise"
          className="mx-auto max-w-4xl py-14 md:py-20"
          aria-labelledby="pricing-heading"
        >
          <h2
            id="pricing-heading"
            className="family-display text-4xl sm:text-5xl"
          >
            Ein Preis für die ganze Familie.
          </h2>
          <p className="mt-4 max-w-lg text-lg leading-relaxed text-[#3d504c]">
            Ihr könnt kostenlos anfangen. Plus braucht ihr nur für
            Live-Gespräche in der iPhone-App.
          </p>
          <div className="mt-6 grid border-y border-[#153e35]/20 md:grid-cols-2">
            <article className="py-6 md:pr-10">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-xl font-semibold">Ordilo Gratis</h3>
                <p className="family-display text-3xl">0 €</p>
              </div>
              <p className="mt-3 leading-relaxed text-[#3d504c]">
                Briefe scannen, Fragen stellen und euch an Fristen erinnern
                lassen. Ihr teilt euch eine Familienablage.
              </p>
              <SignupLink
                className="family-action mt-5"
                data-testid="landing-cta-pricing"
              >
                Kostenlos starten{" "}
                <ArrowRight className="size-4" aria-hidden="true" />
              </SignupLink>
            </article>
            <article className="border-t border-[#153e35]/20 py-6 md:border-t-0 md:border-l md:pl-10">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-xl font-semibold">Ordilo Plus</h3>
                <p>
                  <span className="family-display text-3xl">7,99 €</span> im
                  Monat
                </p>
              </div>
              <p className="mt-3 leading-relaxed text-[#3d504c]">
                <strong className="font-semibold">
                  Live mit Ordilo sprechen
                </strong>{" "}
                und beim Lesen direkt nachfragen. Alles aus Ordilo Gratis ist
                dabei.
              </p>
              <p className="mt-3 text-sm leading-relaxed text-[#52615e]">
                Alternativ 79,99 € im Jahr. Buchbar in der iPhone-App. Du kannst
                jederzeit in deinen Apple-Abos kündigen.
              </p>
            </article>
          </div>
          <p className="mt-4 max-w-2xl text-sm leading-relaxed text-[#52615e]">
            Preise in Deutschland inklusive Umsatzsteuer. Ein Abo startet erst,
            wenn du den Kauf im App Store bestätigst.
          </p>
        </section>
        <section id="faq" className="mx-auto max-w-4xl pb-14 md:pb-20">
          <h2 className="family-display text-4xl sm:text-5xl">
            Häufige Fragen
          </h2>
          <div
            id="faq-list"
            className="mt-5 divide-y divide-[#153e35]/15 border-y border-[#153e35]/15"
          >
            {faqItems.map((item) => (
              <FaqItem key={item.question} {...item} />
            ))}
          </div>
          <details className="group border-b border-[#153e35]/15">
            <summary className="focus-ring flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-3 pr-3 font-medium [&::-webkit-details-marker]:hidden">
              Cloud-Ordner, KI-Chat oder Ordilo?
              <ChevronDown
                className="landing-faq-chevron size-5 shrink-0 text-muted-foreground group-open:rotate-180"
                aria-hidden="true"
              />
            </summary>
            <div className="landing-faq-answer pb-6">
              <p className="mb-3 max-w-2xl leading-relaxed text-[#3d504c]">
                Mit Ordilo könnt ihr in WhatsApp nach euren Unterlagen fragen
                und Aufgaben planen. Bei Cloud-Diensten und KI-Chats hängen die
                Funktionen vom Anbieter und euren Einstellungen ab.
              </p>
              <table className="family-comparison w-full text-left text-sm">
                <caption className="sr-only">
                  Vergleich von Cloud-Ordner, KI-Chat und Ordilo
                </caption>
                <thead className="max-md:sr-only">
                  <tr>
                    {[
                      "Was du brauchst",
                      "Ordilo",
                      "Cloud-Ordner",
                      "KI-Chat",
                    ].map((label) => (
                      <th key={label} scope="col" className="py-3 pr-4">
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {comparisonRows.map((row) => (
                    <tr key={row.need} className="border-t border-[#153e35]/15">
                      <th scope="row" className="py-3 pr-3 font-semibold">
                        {row.need}
                      </th>
                      {[
                        ["Ordilo", row.ordilo],
                        ["Cloud-Ordner", row.folder],
                        ["KI-Chat", row.chat],
                      ].map(([label, value]) => (
                        <td
                          key={label}
                          className="py-1 first-of-type:font-semibold first-of-type:text-[#276858] md:py-3 md:pr-3"
                        >
                          <span className="md:hidden" aria-hidden="true">
                            {label}
                          </span>
                          {value}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </section>

        <section
          className="mx-auto max-w-4xl pb-14 md:pb-20"
          aria-labelledby="ratgeber-heading"
        >
          <h2
            id="ratgeber-heading"
            className="family-display text-4xl sm:text-5xl"
          >
            Das Familienmagazin
          </h2>
          <ul className="mt-6 grid gap-x-12 md:grid-cols-2">
            {magazineFeatures.map((guide) => (
              <li key={guide.slug} className="border-t border-[#153e35]/15">
                <Link
                  href={`/ratgeber/${guide.slug}`}
                  className="focus-ring group flex h-full min-h-14 items-center justify-between gap-5 py-4 font-medium leading-snug text-[#153e35] hover:underline"
                >
                  {guide.title}
                  <ArrowUpRight
                    aria-hidden="true"
                    className="size-4 shrink-0 motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5 motion-safe:group-hover:-translate-y-0.5"
                  />
                </Link>
              </li>
            ))}
          </ul>
          <p className="mt-6">
            <Link href="/ratgeber/mental-load-familie#helfer" className="family-link inline-flex">
              Wer denkt bei euch an alles? Zum Mental-Load-Check
            </Link>
          </p>
          <Link href="/ratgeber" className="family-link mt-5 inline-flex">
            Alle {guides.length} Ratgeber ansehen{" "}
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </section>

        <section className="family-band bg-[#edf3e8]">
          <div className="mx-auto grid max-w-4xl items-center gap-6 py-12 text-center md:grid-cols-2 md:py-16 md:text-left">
            <div>
              <h2 className="family-display text-4xl sm:text-5xl">
                Euer Elefanten&shy;gedächtnis in WhatsApp.
              </h2>
              <p className="mx-auto mt-4 max-w-sm text-pretty leading-relaxed text-[#3d504c] md:mx-0">
                „Mia hat jetzt donnerstags um 15 Uhr Schwimmen.“ So eine
                Nachricht reicht. Ordilo merkt sich die neue Zeit von selbst.
              </p>
              <a
                href="/api/whatsapp/start"
                className="family-action mt-6"
                data-testid="landing-cta-bottom"
              >
                Auf WhatsApp ausprobieren{" "}
                <ArrowRight className="size-4" aria-hidden="true" />
              </a>
            </div>
            <div className="relative mx-auto aspect-[1.25] w-full max-w-[25rem] overflow-hidden mix-blend-multiply md:order-first">
              <Image
                src="/ordilo-schlaf.webp"
                alt=""
                width={760}
                height={760}
                sizes="(min-width: 480px) 400px, 90vw"
                className="absolute inset-x-0 -bottom-[10%] w-full"
              />
            </div>
          </div>
        </section>

        <footer className="flex flex-col items-center gap-3 px-5 py-6 text-center text-xs text-muted-foreground sm:flex-row sm:justify-between">
          <p>© {new Date().getFullYear()} Ordilo</p>
          <nav
            className="flex flex-wrap items-center justify-center gap-1"
            aria-label="Kontakt und Rechtliches"
          >
            <Link
              href="/hilfe"
              className="focus-ring inline-flex min-h-11 items-center px-3 hover:text-foreground"
            >
              Hilfe
            </Link>
            <Link
              href="/ueber-uns"
              className="focus-ring inline-flex min-h-11 items-center px-3 hover:text-foreground"
            >
              Über uns
            </Link>
            <Link
              href="/ratgeber"
              className="focus-ring inline-flex min-h-11 items-center px-3 hover:text-foreground"
            >
              Ratgeber
            </Link>
            <a
              href="mailto:info@ordilo.de"
              className="focus-ring inline-flex min-h-11 items-center rounded-ordilo-sm px-3 transition-colors hover:text-foreground"
            >
              Kontakt
            </a>
            <Link
              href="/impressum"
              className="focus-ring inline-flex min-h-11 items-center rounded-ordilo-sm px-3 transition-colors hover:text-foreground"
            >
              Impressum
            </Link>
            <Link
              href="/nutzungsbedingungen"
              className="focus-ring inline-flex min-h-11 items-center rounded-ordilo-sm px-3 transition-colors hover:text-foreground"
            >
              Nutzungsbedingungen
            </Link>
            <Link
              href="/datenschutz"
              className="focus-ring inline-flex min-h-11 items-center rounded-ordilo-sm px-3 transition-colors hover:text-foreground"
            >
              Datenschutz
            </Link>
          </nav>
        </footer>
      </div>
    </main>
  );
}

function AgentPreview() {
  return (
    <figure className="relative -mx-5 aspect-[1/.91] sm:mx-auto sm:aspect-[1/1.1] sm:w-full sm:max-w-xl">
      <Image
        src="/ordilo-huckepack.webp"
        alt="Ein Vater trägt seine lachende Tochter mit gelbem Rucksack huckepack."
        fill
        priority
        sizes="(min-width: 1200px) 556px, (min-width: 1024px) 48vw, (min-width: 640px) 576px, 100vw"
        className="object-cover object-[50%_57%] sm:rounded-[2rem]"
      />
      <figcaption className="landing-app-reveal landing-app-reveal--answer absolute inset-x-5 bottom-5 mx-auto flex max-w-[25rem] items-center gap-3 rounded-[22px] bg-white/90 p-3.5 text-[#152823] shadow-[0_8px_30px_#122c3020] backdrop-blur-xl sm:bottom-8 sm:p-4">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-[12px] bg-[#20bb61]">
          <svg
            aria-hidden="true"
            viewBox="0 0 32 32"
            className="size-9 fill-white"
          >
            <path
              fillRule="evenodd"
              d="M16 3a13 13 0 1 1-6.3 24.36L3 29l1.84-6.55A13 13 0 0 1 16 3Zm0 2.2a10.8 10.8 0 0 0-9.16 16.53l.35.53-1.08 3.75 3.93-1 .43.25A10.8 10.8 0 1 0 16 5.2Z"
            />
            <path d="M11 9.8c.3-.3.7-.4 1.1-.4h.8c.3 0 .5.1.7.6l1.15 2.85c.25.65-.67 1.44-1.1 1.93-.3.31-.23.55-.05.85 1.05 1.79 2.33 2.8 4.07 3.6.25.12.51.12.72-.11l1.32-1.55c.2-.24.48-.3.85-.15l2.86 1.4c.32.2.25.8.13 1.5-.3 1.65-2.25 2.58-3.66 2.33-4.4-.8-8.52-4.43-9.93-8.1-.59-1.52-.26-3.53 1.04-4.75Z" />
          </svg>
        </span>
        <span className="flex-1 text-[15px] leading-snug sm:text-base">
          <span className="flex items-center justify-between">
            <strong>Ordilo</strong>
            <span className="text-xs text-[#52615e]">jetzt</span>
          </span>
          Morgen ist Waldtag. Ab 10 Uhr soll es regnen. Pack Mia die
          Gummistiefel ein.
        </span>
      </figcaption>
    </figure>
  );
}

function FaqItem({ question, answer }: { question: string; answer: string }) {
  return (
    <details className="group">
      <summary className="focus-ring flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 rounded-ordilo-sm py-3 text-base font-semibold [&::-webkit-details-marker]:hidden">
        {question}
        <ChevronDown
          className="landing-faq-chevron size-5 shrink-0 text-[var(--mist-dark)] group-open:rotate-180"
          aria-hidden="true"
        />
      </summary>
      <p className="landing-faq-answer max-w-2xl pb-5 pr-3 leading-relaxed text-[#3d504c]">
        {answer}
      </p>
    </details>
  );
}
