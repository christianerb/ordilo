import { AgentDemo } from "@/components/ordilo/marketing/agent-demo";
import Image from "next/image";
import Link from "next/link";
import { SignupLink } from "@/components/ordilo/marketing/signup-link";
import {
  ArrowRight,
  Check,
  ChevronDown,
  MessageCircle,
  CheckCheck,
  ShieldCheck,
} from "lucide-react";
import { OrdiloMascot } from "@/components/ordilo/mascot";
import { OrdiloMark } from "@/components/ordilo/ordilo-mark";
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
import { guides } from "@/content/guides";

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
      "Mit deiner Freigabe kann sich Ordilo Angaben aus Nachrichten für eure Familie merken, etwa Trainingszeiten oder wo die Schwimmbrille liegt. Frag „Was hast du dir gemerkt?“ und prüfe die Antwort. Eine persönliche Textnotiz mit „Privat:“ bleibt auf diese WhatsApp-Verbindung beschränkt.",
  },
  {
    question: "Kann Ordilo für mich im Internet suchen?",
    answer:
      "Ja. Frag zum Beispiel per WhatsApp „Was können wir am Samstag bei Regen in Hamburg mit Kindern machen?“ Ordilo kann öffentliche Informationen nachschlagen, Möglichkeiten vergleichen und dir einen Ausflug vorschlagen. Eintrittskarten buchst du selbst.",
  },
  {
    question: "Wie nutze ich Ordilo über WhatsApp?",
    answer:
      "Wenn WhatsApp für dich freigeschaltet ist, verbindest du deine Nummer in den Familieneinstellungen von Ordilo. Danach kannst du Fragen als Text oder Sprachnachricht schicken. Du kannst den Zugriff dort jederzeit wieder entziehen. Bereits gesendete Nachrichten bleiben im Chat.",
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

const FEATURED_GUIDE_COUNT = 6;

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
    <main className="relative isolate min-h-dvh overflow-hidden bg-[var(--warm-white)] text-[var(--graphite)]">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(structuredData) }}
      />

      <div className="mx-auto w-full max-w-[1220px] px-5 sm:px-10">
        <header className="flex items-center justify-between py-4 sm:py-6">
          <OrdiloWordmark
            mascotSize={40}
            className="landing-wordmark"
            labelClassName="text-2xl font-semibold tracking-[-0.03em] text-[var(--petrol-darker)]"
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
          <SignupLink className="focus-ring inline-flex min-h-11 items-center gap-2 rounded-ordilo-sm border border-[var(--mist-light)] px-5 text-sm font-semibold hover:bg-[var(--sand)]">
            Anmelden
            <ArrowRight className="size-4" aria-hidden="true" />
          </SignupLink>
        </header>

        <section className="grid items-center gap-4 pb-12 pt-2 sm:pb-16 lg:grid-cols-[1fr_1.04fr] lg:gap-0 lg:pb-20 lg:pt-12">
          <div className="relative z-10 mx-auto max-w-xl lg:mx-0">
            <a
              href="#whatsapp"
              className="focus-ring inline-flex items-center gap-2 rounded-full bg-[var(--auth-sage-wash)] px-3 py-2 text-xs min-[360px]:text-sm font-semibold text-[var(--petrol-darker)] hover:underline"
            >
              <MessageCircle className="size-4" aria-hidden="true" />
              Eure Familienhilfe in WhatsApp
              <ArrowRight className="size-4" aria-hidden="true" />
            </a>
            <h1 className="mt-5 text-[clamp(2.8rem,11vw,5.25rem)] font-semibold leading-[1.01] tracking-[-0.045em] text-[var(--petrol-darker)] lg:text-[clamp(4rem,6.6vw,5.25rem)]">
              Du musst <br />
              nicht an alles <br />
              <span className="relative inline-block">
                denken.
                <svg
                  aria-hidden="true"
                  viewBox="0 0 270 16"
                  className="landing-underline absolute -bottom-[0.13em] left-0 w-full fill-[var(--apricot)]"
                >
                  <path d="M3 11Q100 -6 218 4Q252 6 267 12Q268 15 261 14Q159 2 7 16Q-2 16 3 11Z" />
                </svg>
              </span>
            </h1>
            <p className="mt-5 max-w-[28rem] sm:mt-7 text-lg leading-relaxed text-[var(--mist-dark)] sm:text-xl">
              Sag’s Ordilo. Mit deinem Okay merkt sich euer Elefantengedächtnis,
              wann Training ist und wo die Schwimmbrille liegt. Auf Wunsch
              meldet sich Ordilo von selbst.
            </p>
            <div className="mt-4 flex flex-wrap items-center sm:mt-7 gap-x-4 sm:gap-x-6 gap-y-1">
              <a
                href="#verbinden"
                className="focus-ring press-scale inline-flex min-h-12 items-center justify-center gap-2 rounded-ordilo-sm bg-[var(--petrol)] px-4 text-sm font-semibold text-[var(--warm-white)] transition-colors hover:bg-[var(--petrol-dark)] sm:min-h-14 sm:gap-3 sm:px-6 sm:text-base"
                data-testid="landing-cta-hero"
              >
                <MessageCircle className="size-5" aria-hidden="true" />
                WhatsApp einrichten
              </a>
              <a
                href="#whatsapp"
                className="focus-ring inline-flex min-h-11 items-center text-sm font-semibold text-[var(--petrol)] underline underline-offset-4 sm:text-base"
              >
                Beispiele ansehen
              </a>
            </div>
          </div>
          <AgentPreview />
        </section>

        <section
          id="whatsapp"
          aria-labelledby="whatsapp-heading"
          className="scroll-mt-6 rounded-ordilo-md bg-[var(--auth-sage-wash)] p-6 sm:p-10 lg:p-14"
        >
          <AgentDemo />
          <div
            id="verbinden"
            className="mt-6 scroll-mt-8 border-t border-[var(--petrol)]/20 pt-6"
          >
            <h3 className="text-2xl font-semibold tracking-tight">
              So verbindest du WhatsApp mit Ordilo
            </h3>
            <ol className="mt-4 list-decimal space-y-3 pl-5 leading-relaxed marker:font-semibold">
              <li>
                Melde dich bei Ordilo an. Öffne im Browser die
                Familieneinstellungen und tippe auf „Verbindungen anzeigen“.
              </li>
              <li>
                Wenn die Funktion für dich verfügbar ist, wähle „WhatsApp
                verbinden“ und sende den Code im Chat.
              </li>
              <li>
                Aktualisiere die Liste in Ordilo, prüfe deine Nummer und wähle
                aus, was Ordilo im Chat nutzen darf.
              </li>
            </ol>
            <SignupLink className="focus-ring mt-5 inline-flex min-h-12 items-center gap-2 rounded-ordilo-sm bg-[var(--petrol)] px-5 font-semibold text-white hover:bg-[var(--petrol-dark)]">
              Im Browser starten{" "}
              <ArrowRight className="size-4" aria-hidden="true" />
            </SignupLink>
            <Link
              href="/ratgeber/whatsapp-familienassistent-einrichten"
              className="focus-ring inline-flex min-h-11 items-center text-sm underline sm:ml-6"
            >
              Anleitung und Freigaben
            </Link>
          </div>
          <p className="mt-3 flex items-start gap-2 border-t border-[var(--petrol)]/20 pt-5 text-sm leading-relaxed">
            <ShieldCheck className="size-5 shrink-0" aria-hidden="true" />
            <span>
              WhatsApp ist freiwillig. Meta verarbeitet schon beim Senden des
              Codes deine Nummer und Nachricht. KI-Funktionen brauchen deine
              Einwilligung.{" "}
              <Link className="focus-ring underline" href="/datenschutz">
                Mehr zum Datenschutz
              </Link>
            </span>
          </p>
        </section>

        <section id="dokumente" className="py-16 text-center lg:py-24">
          <h2 className="text-3xl font-semibold leading-tight tracking-[-0.03em] text-[var(--petrol-darker)] sm:text-5xl">
            Der Zettel ganz unten im Schulranzen.
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-lg text-muted-foreground">
            Die Klassenfahrt ist erst im Juni. Die Unterschrift braucht die
            Schule schon am Freitag.
          </p>
          <ol className="mt-8 grid gap-8 md:grid-cols-3">
            {[
              {
                image: "schulbrief",
                title: "Montag · Foto schicken",
                text: "Du schickst Ordilo den Elternbrief per WhatsApp und fragst „Bis wann braucht die Schule den Zettel?“",
                alt: "Ordilo hält den Schulbrief neben dem Ranzen hoch.",
              },
              {
                image: "kalender",
                title: "Montag · Frist prüfen",
                text: "Du prüfst das Datum im Brief und schreibst „Leg für Donnerstag die Aufgabe Schulbrief unterschreiben an.“ Dann bestätigst du den Vorschlag.",
                alt: "Ordilo kreist einen Tag im Kalender ein.",
              },
              {
                image: "erinnerung",
                title: "Donnerstag · Unterschreiben",
                text: "Am Donnerstagmorgen erinnert dich Ordilo in eurer Tagesübersicht. Unterschrift drauf, Zettel in die Mappe und ab zur Schule.",
                alt: "Ordilo läutet die Erinnerungsglocke.",
              },
            ].map(({ image, title, text, alt }, index) => (
              <li key={image} className="relative">
                <Image
                  src={`/ordilo-${image}.webp`}
                  width={640}
                  height={640}
                  sizes="(min-width: 768px) 236px, 192px"
                  alt={alt}
                  className="mx-auto w-48 mix-blend-multiply md:w-full md:max-w-[236px]"
                />
                {index < 2 && (
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 120 64"
                    className="absolute top-12 -right-4 hidden w-[28%] translate-x-1/2 text-[var(--petrol)] lg:block"
                  >
                    <path
                      className="landing-trail"
                      pathLength="1"
                      d={
                        index === 0
                          ? "M4 49Q56 -16 112 40l-17 -2m17 2-1 -16"
                          : "M4 15Q48 80 112 21l-17 1m17-1-2 17"
                      }
                      stroke="currentColor"
                      strokeLinecap="round"
                      fill="none"
                      strokeWidth="2.5"
                    />
                  </svg>
                )}
                <h3 className="mt-3 text-xl font-semibold">{title}</h3>
                <p className="mx-auto mt-2 max-w-[19rem] leading-relaxed text-muted-foreground">
                  {text}
                </p>
              </li>
            ))}
          </ol>
          <Link
            className="focus-ring mt-8 inline-flex min-h-11 items-center gap-2 font-semibold text-[var(--petrol)] hover:underline"
            href="/ratgeber/kita-schulbriefe-organisieren"
          >
            Kita- und Schulbriefe organisieren{" "}
            <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
        </section>

        <section
          id="preise"
          className="px-5 pb-14 sm:px-4 sm:pb-20 lg:pb-24"
          aria-labelledby="pricing-heading"
        >
          <div className="mx-auto max-w-5xl">
            <div className="grid gap-5 lg:grid-cols-[0.72fr_1.28fr] lg:items-end">
              <div>
                <p className="text-sm font-semibold text-[var(--petrol)]">
                  Ein Preis für die ganze Familie
                </p>
                <h2
                  id="pricing-heading"
                  className="mt-3 text-3xl font-semibold leading-tight tracking-[-0.03em] sm:text-5xl"
                >
                  Kostenlos anfangen. Plus für Live-Gespräche.
                </h2>
              </div>
              <p className="max-w-xl text-base leading-relaxed text-muted-foreground lg:justify-self-end">
                Scannen, Fragen und Erinnerungen sind kostenlos. Das
                Live-Gespräch in der iPhone-App gehört zu Ordilo Plus. Du kannst
                Ordilo auch per WhatsApp eine Sprachnachricht schicken, wenn
                dein Zugang dafür freigeschaltet ist.
              </p>
            </div>

            <div className="mt-9 overflow-hidden rounded-ordilo-md border border-border bg-border shadow-card">
              <div className="grid gap-px lg:grid-cols-2">
                <article className="flex flex-col bg-[var(--surface-box)] p-6 sm:p-8">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="text-sm font-semibold text-[var(--petrol)]">
                        Ordilo Gratis
                      </p>
                      <p className="mt-4 text-4xl font-semibold tracking-[-0.04em]">
                        0 €
                      </p>
                      <p className="mt-1 text-sm text-muted-foreground">
                        für die ganze Familie
                      </p>
                    </div>
                    <span className="rounded-full bg-[var(--auth-sage)] px-3 py-1.5 text-xs font-medium text-[var(--petrol-darker)]">
                      Bleibt kostenlos
                    </span>
                  </div>

                  <ul className="mt-7 space-y-3 text-sm">
                    {[
                      "Briefe scannen und Fragen dazu stellen",
                      "Fragen per Mikrofon diktieren",
                      "Familienbereich, Fundstellen und Datenexport",
                    ].map((feature) => (
                      <li key={feature} className="flex items-start gap-3">
                        <Check
                          className="mt-0.5 size-4 shrink-0 text-[var(--petrol)]"
                          aria-hidden="true"
                        />
                        <span>{feature}</span>
                      </li>
                    ))}
                  </ul>

                  <SignupLink
                    className="focus-ring press-scale mt-8 inline-flex min-h-12 items-center justify-center gap-2 rounded-ordilo-sm bg-[var(--petrol)] px-6 text-sm font-semibold text-[var(--warm-white)] transition-colors hover:bg-[var(--petrol-dark)] lg:mt-auto"
                    data-testid="landing-cta-pricing"
                  >
                    Kostenlos starten
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </SignupLink>
                </article>

                <article className="flex flex-col bg-[var(--auth-story-surface)] p-6 sm:p-8">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="text-sm font-semibold text-[var(--petrol)]">
                        Ordilo Plus
                      </p>
                      <p className="mt-4 text-4xl font-semibold tracking-[-0.04em]">
                        7,99 €
                      </p>
                      <p className="mt-1 text-sm text-muted-foreground">
                        pro Monat oder 79,99 € im Jahr
                      </p>
                    </div>
                    <span className="rounded-full border border-[var(--mist-light)] bg-[var(--warm-white)] px-3 py-1.5 text-xs font-medium text-[var(--mist-dark)]">
                      In der iPhone-App
                    </span>
                  </div>

                  <ul className="mt-7 space-y-3 text-sm">
                    {[
                      "Alles aus Ordilo Gratis",
                      "Live mit Ordilo sprechen",
                      "Ein Abo, kein Preis pro Familienmitglied",
                    ].map((feature) => (
                      <li key={feature} className="flex items-start gap-3">
                        <Check
                          className="mt-0.5 size-4 shrink-0 text-[var(--petrol)]"
                          aria-hidden="true"
                        />
                        <span>{feature}</span>
                      </li>
                    ))}
                  </ul>

                  <p className="mt-8 border-t border-border pt-4 text-sm leading-relaxed text-muted-foreground lg:mt-auto">
                    Buchbar in der iPhone-App. Kündigen kannst du jederzeit in
                    deinen Apple-Abonnements.
                  </p>
                </article>
              </div>
            </div>

            <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
              Preise in Deutschland inklusive Umsatzsteuer. Ein Abo startet nur,
              wenn du den Kauf im App Store bestätigst.
            </p>
          </div>
        </section>

        <section className="mx-4 overflow-hidden rounded-ordilo-md bg-[var(--petrol-darker)] text-white sm:mx-0">
          <div className="grid lg:grid-cols-[1fr_0.9fr]">
            <div className="p-6 sm:p-10 lg:p-12">
              <h2 className="text-3xl font-semibold leading-tight tracking-[-0.03em] sm:text-4xl">
                Deine privatesten Papiere verdienen mehr als ein Versprechen.
              </h2>
              <p className="mt-4 max-w-xl text-base leading-relaxed text-white/70">
                Eure Ablage ist privat. Bevor Inhalte an KI-Dienste gehen, fragt
                Ordilo nach deiner Einwilligung. Dabei können Daten auch
                außerhalb der EU verarbeitet werden. Hier erklären wir, welche
                Dienste beteiligt sind und welche Möglichkeiten du hast.
              </p>
              <Link
                href="/datenschutz"
                className="focus-ring mt-7 inline-flex min-h-11 items-center gap-2 rounded-ordilo-sm text-sm font-semibold text-[var(--auth-sage)] underline decoration-white/30 underline-offset-4 transition-colors hover:text-white"
              >
                So schützen wir deine Daten
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </div>
            <ul className="grid gap-px bg-white/10 sm:grid-cols-3 lg:grid-cols-1">
              {[
                "Dokumenten- und Kontospeicher in der EU",
                "Verschlüsselt auf dem Weg und im Speicher",
                "Keine Werbung und kein Verkauf deiner Daten",
              ].map((item) => (
                <li
                  key={item}
                  className="flex min-h-20 items-center gap-3 bg-[var(--petrol-darker)] px-6 py-5 text-sm text-white/85"
                >
                  <Check
                    className="size-5 shrink-0 text-[var(--auth-sage)]"
                    aria-hidden="true"
                  />
                  {item}
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section
          className="px-5 pb-4 pt-14 sm:px-4 sm:pt-20"
          aria-labelledby="screenshots-heading"
        >
          <div className="mx-auto max-w-5xl">
            <h2
              id="screenshots-heading"
              className="text-3xl font-semibold leading-tight tracking-[-0.03em] sm:text-4xl"
            >
              Eure Ablage in der iPhone-App.
            </h2>
            <p className="mt-3 text-sm text-muted-foreground">
              Echte App-Ansichten mit erfundenen Beispieldaten.
            </p>
            <a
              href={APP_STORE_URL}
              className="focus-ring mt-3 inline-flex min-h-11 items-center gap-2 font-semibold text-[var(--petrol)] underline underline-offset-4"
            >
              Kostenlos im App Store laden
              <ArrowRight className="size-4" aria-hidden="true" />
            </a>
            <ul className="-mx-5 mt-8 flex snap-x snap-mandatory gap-5 overflow-x-auto px-5 pb-4 sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0 lg:grid-cols-5">
              <li className="w-[62%] shrink-0 snap-center sm:w-auto">
                <figure>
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
                    className="h-auto w-full rounded-ordilo-md bg-muted shadow-card"
                  />
                  <figcaption className="mt-3 text-sm leading-snug text-muted-foreground">
                    {APP_PREVIEW_VIDEO.title}
                  </figcaption>
                </figure>
              </li>
              {SCREENSHOTS.map((shot) => (
                <li
                  key={shot.src}
                  className="w-[62%] shrink-0 snap-center sm:w-auto"
                >
                  <figure>
                    <Image
                      src={shot.src}
                      width={shot.width}
                      height={shot.height}
                      alt={shot.alt}
                      sizes="(min-width: 1024px) 12rem, (min-width: 640px) 30vw, 62vw"
                      className="h-auto w-full rounded-ordilo-md shadow-card"
                    />
                    <figcaption className="mt-3 text-sm leading-snug text-muted-foreground">
                      {shot.caption}
                    </figcaption>
                  </figure>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section
          className="px-5 py-14 sm:px-4 sm:py-20"
          aria-labelledby="kurz-erklaert-heading"
        >
          <div className="mx-auto max-w-4xl">
            <div>
              <p className="text-sm font-semibold text-primary">
                Ordilo kurz erklärt
              </p>
              <h2
                id="kurz-erklaert-heading"
                className="mt-3 text-3xl font-semibold leading-tight tracking-[-0.03em] sm:text-4xl"
              >
                Cloud-Ordner, KI-Chat oder Ordilo?
              </h2>
              <p className="mt-4 max-w-2xl text-base leading-relaxed text-muted-foreground">
                Mit Ordilo könnt ihr im WhatsApp-Chat nach euren Unterlagen
                fragen und Aufgaben planen. Bei Cloud-Diensten und KI-Chats
                hängen die Funktionen vom Anbieter und euren Einstellungen ab.
              </p>
              <div className="mt-7 overflow-x-auto rounded-ordilo-sm border border-border bg-[var(--surface-box)]">
                <table className="w-full min-w-[36rem] text-left text-sm">
                  <caption className="sr-only">
                    Vergleich von Cloud-Ordner, KI-Chat und Ordilo
                  </caption>
                  <thead>
                    <tr className="bg-muted">
                      <th scope="col" className="p-3 font-semibold">
                        Was du brauchst
                      </th>
                      <th scope="col" className="p-3 font-semibold">
                        Cloud-Ordner
                      </th>
                      <th scope="col" className="p-3 font-semibold">
                        Allgemeiner KI-Chat
                      </th>
                      <th
                        scope="col"
                        className="p-3 font-semibold text-primary"
                      >
                        Ordilo
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {comparisonRows.map((row) => (
                      <tr key={row.need} className="border-t border-border">
                        <th scope="row" className="p-3 font-medium">
                          {row.need}
                        </th>
                        <td className="p-3 text-muted-foreground">
                          {row.folder}
                        </td>
                        <td className="p-3 text-muted-foreground">
                          {row.chat}
                        </td>
                        <td className="p-3 font-medium">{row.ordilo}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
                Mehr dazu im{" "}
                <Link
                  href="/ratgeber"
                  className="focus-ring text-primary underline underline-offset-4"
                >
                  Ratgeber
                </Link>
                . Wer wenig Post bekommt, ist mit einem Ordner oft gut bedient.
              </p>
            </div>
          </div>
        </section>

        <section id="faq" className="py-14 sm:px-4 sm:py-20">
          <div className="mx-auto max-w-3xl">
            <h2 className="text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">
              Häufige Fragen zu Ordilo
            </h2>
            <div className="mt-5 divide-y divide-border">
              {faqItems.map((item) => (
                <FaqItem key={item.question} {...item} />
              ))}
            </div>
          </div>
        </section>

        <section
          className="px-5 pb-14 sm:px-4 sm:pb-20"
          aria-labelledby="ratgeber-heading"
        >
          <div className="mx-auto max-w-3xl">
            <h2
              id="ratgeber-heading"
              className="text-3xl font-semibold tracking-tight"
            >
              Ratgeber für euren Familienalltag
            </h2>
            <p className="mt-4 leading-relaxed text-muted-foreground">
              Hier findet ihr Chatbefehle zum Kopieren, Hilfe beim Einrichten
              von WhatsApp und Tipps für die gemeinsame Ablage.
            </p>
            <ul className="mt-6 divide-y divide-border border-y border-border">
              {guides.slice(0, FEATURED_GUIDE_COUNT).map((guide) => (
                <li key={guide.slug} className="py-5">
                  <Link
                    href={`/ratgeber/${guide.slug}`}
                    className="focus-ring text-lg font-semibold text-primary underline-offset-4 hover:underline"
                  >
                    {guide.title}
                  </Link>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                    {guide.description}
                  </p>
                </li>
              ))}
            </ul>
            <Link
              href="/ratgeber"
              className="focus-ring mt-6 inline-flex min-h-11 items-center gap-2 rounded-ordilo-sm text-sm font-semibold text-primary underline underline-offset-4"
            >
              Alle {guides.length} Ratgeber ansehen
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </div>
        </section>

        <section className="relative mx-4 mb-5 overflow-hidden rounded-ordilo-md bg-[var(--auth-sage)] px-6 py-12 text-center sm:mx-0 sm:mb-6 sm:px-10 sm:py-16">
          <div
            className="pointer-events-none absolute -left-20 -top-20 size-56 rounded-full bg-[var(--auth-blue-wash)]"
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute -bottom-28 -right-16 size-64 rounded-full bg-[var(--auth-apricot-wash)]"
            aria-hidden="true"
          />
          <div className="relative">
            <OrdiloMascot
              size={72}
              mood="greeting"
              animate={false}
              className="landing-mascot-static mx-auto text-[var(--petrol)]"
            />
            <h2 className="mx-auto mt-5 max-w-xl text-3xl font-semibold leading-tight tracking-[-0.03em] sm:text-5xl">
              Was soll sich Ordilo für euch merken?
            </h2>
            <p className="mx-auto mt-4 max-w-md text-base leading-relaxed text-[var(--mist-dark)]">
              Probiert es im Chat mit „Merk dir: Mia hat donnerstags um 15 Uhr
              Schwimmen.“
            </p>
            <a
              href="#verbinden"
              className="focus-ring press-scale mt-7 inline-flex min-h-12 items-center justify-center gap-2 rounded-ordilo-sm bg-[var(--petrol)] px-7 text-sm font-semibold text-[var(--warm-white)] transition-colors hover:bg-[var(--petrol-dark)]"
              data-testid="landing-cta-bottom"
            >
              WhatsApp einrichten
              <ArrowRight className="size-4" aria-hidden="true" />
            </a>
          </div>
        </section>

        <footer className="flex flex-col items-center gap-3 px-5 py-6 text-center text-xs text-muted-foreground sm:flex-row sm:justify-between">
          <p>© {new Date().getFullYear()} Ordilo · Dein Familiengedächtnis</p>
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
    <figure
      aria-label="Beispiel für einen WhatsApp-Chat mit Ordilo"
      className="relative mx-auto w-full max-w-xl pt-20 min-[375px]:pt-16 sm:pt-0"
    >
      <Image
        src="/ordilo-familie.webp"
        alt=""
        width={1254}
        height={1254}
        priority
        sizes="(min-width: 1200px) 576px, (min-width: 1024px) 48vw, (min-width: 640px) 576px, 100vw"
        className="w-full"
      />
      <div className="absolute inset-x-0 top-0 flex flex-col gap-3 text-sm text-[var(--graphite)] sm:top-[2%] sm:text-lg">
        <p className="landing-app-reveal landing-app-reveal--question mr-[4%] flex items-end gap-2 self-end rounded-ordilo-md rounded-tr-sm bg-[#dcf8cf] px-4 py-3 shadow-card sm:px-5">
          Wo ist Mias Schwimmbrille?
          <span className="flex items-center gap-1 text-xs text-[var(--mist-dark)]">
            07:02{" "}
            <CheckCheck
              aria-hidden="true"
              className="size-4 text-[var(--petrol)]"
            />
          </span>
        </p>
        <div className="landing-app-reveal landing-app-reveal--answer ml-[3%] max-w-[85%] self-start rounded-ordilo-md rounded-bl-sm border border-[var(--sand-light)] bg-white px-4 py-3 shadow-[0_8px_24px_rgba(25,50,50,0.10)] sm:max-w-[72%] sm:px-5">
          <div className="mb-1 flex items-center gap-1.5 font-semibold text-[var(--petrol)]">
            <OrdiloMark size={24} animate={false} /> Ordilo
          </div>
          <p className="leading-snug">
            Im <strong>roten Rucksack</strong>, vorne im kleinen Fach. Das hast
            du mir gestern erzählt.{" "}
            <span className="ml-1 inline-block text-xs text-[var(--mist-dark)]">
              07:02
            </span>
          </p>
        </div>
      </div>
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
      <p className="landing-faq-answer max-w-2xl pb-5 pr-8 text-sm leading-relaxed text-muted-foreground">
        {answer}
      </p>
    </details>
  );
}
