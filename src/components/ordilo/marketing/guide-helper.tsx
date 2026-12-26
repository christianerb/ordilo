"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { helpers, type Helper } from "@/content/helpers";
import { MentalLoad, Week, Emergency, Cleaning } from "./family-planners";
import { Archive, Fees, Letter, Notice } from "./document-helpers";

const widgets = {
  mental: MentalLoad,
  week: Week,
  cleaning: Cleaning,
  emergency: Emergency,
  fees: Fees,
  archive: Archive,
  notice: Notice,
  letter: Letter,
};

export function GuideHelper({ kind }: { kind: Helper }) {
  const [version, reset] = useState(0);
  const Widget = widgets[kind];
  return (
    <section
      id="helfer"
      aria-labelledby="helper-heading"
      className="my-8 scroll-mt-4 rounded-ordilo-md bg-muted p-4 sm:p-7"
    >
      <p className="text-sm font-medium text-primary">
        Ordilo · Kostenlos ohne Konto
      </p>
      <h2 className="family-display mt-2 text-3xl" id="helper-heading">
        {helpers[kind]}
      </h2>
      <div className="mt-4 space-y-4 leading-relaxed">
        <Widget key={version} />
      </div>
      <div className="mt-5 space-y-3 print:hidden">
        <p className="text-sm text-muted-foreground">
          Deine Auswahl bleibt auf dieser Seite. Speichere sie vor dem Schließen
          über die Druckfunktion als PDF.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button size="lg" onClick={() => window.print()}>
            Drucken oder PDF sichern
          </Button>
          <Button
            size="lg"
            variant="outline"
            onClick={() => reset(version + 1)}
          >
            Zurücksetzen
          </Button>
        </div>
        <Link
          href="/ratgeber#helfer"
          className="focus-ring inline-block text-primary underline underline-offset-4"
        >
          Alle kostenlosen Helfer
        </Link>
      </div>
    </section>
  );
}
