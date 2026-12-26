"use client";

import { useState } from "react";
import { z } from "zod";
import { useMountEffect } from "@/lib/hooks/use-mount-effect";
import { availability, labels, sourceId, type Source } from "@/lib/personal-sources/catalog";
import { Button } from "@/components/ui/button";

const endpoint = "/api/connections/sources";
type Sources = z.infer<typeof availability>;

export function PersonalSources({ binding }: { binding: string }) {
  const [sources, setSources] = useState<Sources>();
  const [busy, setBusy] = useState<Source>();
  const [failed, setFailed] = useState(false);

  useMountEffect(() => {
    const controller = new AbortController();
    void fetch(endpoint + "?binding=" + encodeURIComponent(binding), { signal: controller.signal, cache: "no-store" })
      .then(async response => {
        if (response.ok && !controller.signal.aborted) setSources(availability.parse(await response.json()));
      }).catch(() => undefined);
    return () => controller.abort();
  });

  async function change(source: Source, linked: boolean) {
    setBusy(source);
    setFailed(false);
    try {
      const result = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ binding, source, operation: linked ? "disconnect" : "begin" }) });
      if (!result.ok) throw Error();
      const data = await result.json();
      if (linked) {
        const ids = sourceId.array().parse(data.linked);
        setSources(prev => prev && { ...prev, linked: ids });
      } else {
        const url = new URL(data.url);
        if (!["https://accounts.google.com", "https://login.microsoftonline.com"].includes(url.origin)) throw Error();
        window.location.assign(url.href);
      }
    } catch { setFailed(true); }
    finally { setBusy(undefined); }
  }

  if (!sources || !(sources.available.length || sources.linked.length)) return null;
  return (
    <div className="space-y-3 border-t border-border pt-3">
      <h3 className="font-semibold">Meine Post und Termine</h3>
      <p className="text-sm text-muted-foreground">
        Nur für diese Nummer. Auf Nachfrage liest Ordilo Betreff und Datum neuer Nachrichten oder Titel und Uhrzeit
        deiner Termine. Die Antwort erscheint in WhatsApp. Es wird nichts verschickt oder im Familienbuch abgelegt.
      </p>
      {sourceId.options.map(source => {
        const linked = sources.linked.includes(source);
        if (!linked && !sources.available.includes(source)) return null;
        return (
          <div className="flex flex-wrap items-center justify-between gap-2" key={source}>
            <span>{labels[source]}{linked && " · verbunden"}</span>
            <Button type="button" variant="outline" aria-label={labels[source] + (linked ? " trennen" : " verbinden")}
              disabled={Boolean(busy)} onClick={() => void change(source, linked)}>
              {busy === source ? "Einen Moment …" : linked ? "Trennen" : "Verbinden"}
            </Button>
          </div>
        );
      })}
      {failed && <p role="alert">Das hat nicht geklappt. Prüfe bitte die Verbindung.</p>}
    </div>
  );
}
