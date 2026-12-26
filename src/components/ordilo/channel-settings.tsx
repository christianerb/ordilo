"use client";

import { PersonalSources } from "./personal-sources";
import { useMountEffect } from "@/lib/hooks/use-mount-effect";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { connectionListSchema, connectionPermission, whatsappAccess, type Connection, type Scope } from "@ordilo/action-contract";

export function ChannelSettings({ familyId }: { familyId: string }) {
  const [sourceResult, setSourceResult] = useState<string | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [items, setItems] = useState<Connection[]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  useMountEffect(() => {
    if (new URLSearchParams(window.location.search).get("whatsapp") !== "1") return;
    setSourceResult(new URLSearchParams(window.location.search).get("sourceResult"));
    document.getElementById("verbindungen")?.scrollIntoView?.({ block: "start" });
    void load();
  });

  async function connect() {
    setBusy(true);
    setError(false);
    try {
      const result = await fetch("/api/whatsapp/link", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ familyId }),
      });
      if (!result.ok) throw new Error();
      const { url } = await result.json();
      if (typeof url !== "string" || !url.startsWith("https://wa.me/")) throw new Error();
      window.location.assign(url);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  async function load(id?: string, scopes?: Scope[]) {
    setBusy(true);
    setError(false);
    try {
      const response = id ? await fetch("/api/connections", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ familyId, id, operation: scopes ? "allow" : "revoke", scopes }),
      }) : await fetch("/api/connections?familyId=" + encodeURIComponent(familyId), { cache: "no-store" });
      if (!response.ok) throw new Error();
      const data = connectionListSchema.parse(await response.json());
      setEnabled(Boolean(data.whatsappEnabled));
      setItems(data.connections);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section id="verbindungen" className="scroll-mt-24 space-y-3 rounded-ordilo-md border border-border bg-card p-4 shadow-card">
      <h2 className="text-base font-semibold">Verbindungen</h2>
      <p className="text-sm text-muted-foreground">Hier bestimmst du, welche Dienste auf eure Familiendaten zugreifen dürfen.</p>
      <Button variant="outline" disabled={busy} onClick={() => void load()}>
        {busy ? "Bitte warten …" : items ? "Aktualisieren" : "Verbindungen anzeigen"}
      </Button>
      {items && !enabled && <p>WhatsApp ist zurzeit nicht verfügbar.</p>}
      {enabled && (
        <div className="space-y-2">
          <p className="text-sm text-muted-foreground">{whatsappAccess.link} <a className="text-primary underline" href="/datenschutz">Datenschutz</a></p>
          <Button disabled={busy} onClick={() => void connect()}>WhatsApp verbinden</Button>
        </div>
      )}
      {sourceResult === "failed" && <p role="alert">Das Konto konnte nicht verbunden werden. Versuche es bitte erneut.</p>}
      {sourceResult === "linked" && <p role="status">Die Verknüpfung ist eingerichtet.</p>}
      {error && <p role="alert">Das hat nicht geklappt. Bitte lade die Liste neu.</p>}
      {items?.length === 0 && <p role="status">Du hast noch keine Verbindung.</p>}
      {items?.map(item => (
        <Permissions key={item.id + item.grants.join()} item={item} busy={busy} save={load} />
      ))}
    </section>
  );
}

function Permissions({ item, busy, save }: {
  item: Connection; busy: boolean; save: (id: string, scopes?: Scope[]) => Promise<void>;
}) {
  const [checked, setChecked] = useState(item.grants);
  const unchanged = checked.length === item.grants.length && checked.every(s => item.grants.includes(s));
  return (
    <fieldset disabled={busy} className="space-y-3 border-t pt-3">
      <legend className="font-semibold">{item.channel === "whatsapp" ? "WhatsApp" : "MCP"} · {item.label}</legend>
      <p className="text-sm">{item.active ? "Verbunden" : "Neue Anfrage. Gib nur Dienste frei, die du selbst angefragt hast."}</p>
      {item.requested.map(scope => (
        <label key={scope} className="flex items-start gap-3 text-sm">
          <input type="checkbox" className="mt-0.5 size-4" checked={checked.includes(scope)}
            onChange={event => setChecked(event.target.checked ? [...checked, scope] : checked.filter(s => s !== scope))} />
          <span>
            {item.channel === "whatsapp" && scope === "tasks.read" && (
              <span className="block font-medium">{whatsappAccess.read}</span>
            )}
            {connectionPermission(item.channel, scope).description}
          </span>
        </label>
      ))}
      {item.channel === "whatsapp" && <p className="text-sm text-muted-foreground">{whatsappAccess.stop}</p>}
      <div className="flex flex-wrap gap-2">
        <Button disabled={!checked.length || unchanged} onClick={() => void save(item.id, checked)}>
          {item.active ? "Speichern" : "Freigeben"}
        </Button>
        <Button variant="outline" onClick={() => void save(item.id)}>{item.active ? "Trennen" : "Ablehnen"}</Button>
      </div>
      {item.active && item.channel === "whatsapp" && item.grants.includes("tasks.read") &&
        <PersonalSources binding={item.id} />}
    </fieldset>
  );
}
