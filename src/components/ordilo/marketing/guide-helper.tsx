"use client";
import Image from "next/image";
import { Printer, RotateCcw, ArrowLeft } from "lucide-react";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { helpers, type Helper } from "@/content/helpers";
import { MentalLoad, Week, Emergency, Cleaning } from "./family-planners";
import { Archive, Fees, Letter, Notice } from "./document-helpers";
import { LetterCheck } from "./letter-check";
import { SchoolCheck } from "./school-check";
import { CouncilCheck } from "./council-check";
import { ClosureCheck } from "./closure-check";

const widgets = {
  mental: MentalLoad,
  council: CouncilCheck,
  week: Week,
  closure: ClosureCheck,
  mail: LetterCheck,
  school: SchoolCheck,
  cleaning: Cleaning,
  emergency: Emergency,
  fees: Fees,
  archive: Archive,
  notice: Notice,
  letter: Letter,
};

const artwork = {
  mental: "erinnerung",
  council: "familie",
  week: "kalender",
  closure: "kalender",
  mail: "schulbrief",
  school: "schulbrief",
  cleaning: "regen",
  fees: "schulbrief",
  letter: "schulbrief",
  notice: "kalender",
  archive: "familie",
  emergency: "schlaf",
};

export function GuideHelper({ kind }: { kind: Helper }) {
  const [version, reset] = useState(0);
  const Widget = widgets[kind];
  return (
    <section
      id="helfer"
      aria-labelledby="helper-heading"
      className="journal-widget"
      data-kind={kind}
    >
      <div className="widget-heading">
        <div>
          <p className="journal-label">Ordilo · Ohne Anmeldung</p>
          <h2 className="family-display" id="helper-heading">
            {helpers[kind]}
          </h2>
        </div>
        <Image
          alt=""
          width={148}
          height={148}
          src={`/ordilo-${artwork[kind]}.webp`}
          className="print:hidden"
        />
      </div>
      <div className="widget-body space-y-4 leading-relaxed">
        <Widget key={version} />
      </div>
      <div className="widget-actions space-y-3 print:hidden">
        <p className="text-sm text-muted-foreground">
          Deine Auswahl bleibt auf dieser Seite. Speichere sie vor dem Schließen
          über die Druckfunktion als PDF.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button size="lg" onClick={() => window.print()}>
            <Printer size={16} aria-hidden="true" />
            Drucken oder PDF sichern
          </Button>
          <Button
            size="lg"
            variant="outline"
            onClick={() => reset(version + 1)}
          >
            <RotateCcw size={16} aria-hidden="true" />
            Zurücksetzen
          </Button>
        </div>
        <Link
          href="/ratgeber#helfer"
          className="focus-ring inline-flex items-center gap-2 text-primary"
        >
          <ArrowLeft size={16} aria-hidden="true" />
          Alle kostenlosen Helfer
        </Link>
      </div>
    </section>
  );
}
