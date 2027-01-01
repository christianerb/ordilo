"use client";

import { useCallback, useState } from "react";
import { Brain, Loader2, Plus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useMountEffect } from "@/lib/hooks/use-mount-effect";

interface MemoryResponse {
  configured: boolean;
  revision: string | null;
  canEdit: boolean;
  notes: string[];
  details: Array<{
    memberId: string;
    memberName: string;
    kind: string;
    kindLabel: string;
    category?: string;
    value: string;
    sharedBy?: string;
  }>;
  schools: Array<{
    memberId: string;
    memberName: string;
    value: string;
    sharedBy?: string;
  }>;
  plans: Array<{
    memberId: string;
    memberName: string;
    event: string;
    statement: string;
    sharedBy?: string;
  }>;
}

export function FamilyMemoryCard({ familyId }: { familyId: string }) {
  const [data, setData] = useState<MemoryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newNote, setNewNote] = useState("");
  const [confirmClear, setConfirmClear] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/family/memory?familyId=${encodeURIComponent(familyId)}`, {
        cache: "no-store",
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error ?? "Das Familiengedächtnis konnte nicht geladen werden.");
      }
      setData((await res.json()) as MemoryResponse);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Das Familiengedächtnis konnte nicht geladen werden.");
    } finally {
      setLoading(false);
    }
  }, [familyId]);

  useMountEffect(() => {
    void load();
  });

  const mutate = async (action: Record<string, unknown>) => {
    if (!data || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/family/memory", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          familyId,
          expectedRevision: data.revision,
          action,
        }),
      });
      const body = (await res.json().catch(() => null)) as (MemoryResponse & { error?: string }) | null;
      if (!res.ok) {
        if (res.status === 409) void load();
        throw new Error(body?.error ?? "Änderung konnte nicht gespeichert werden.");
      }
      if (body) setData(body);
      if (action.kind === "add_note") setNewNote("");
      if (action.kind === "clear_all") setConfirmClear(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Änderung konnte nicht gespeichert werden.");
    } finally {
      setBusy(false);
    }
  };

  const totalCount =
    (data?.notes.length ?? 0) +
    (data?.schools.length ?? 0) +
    (data?.details.length ?? 0) +
    (data?.plans.length ?? 0);

  return (
    <section
      className="space-y-4 rounded-ordilo-md border border-border bg-card p-4 shadow-card"
      data-testid="family-memory-card"
    >
      <div className="flex items-start gap-3">
        <div
          className="flex size-9 shrink-0 items-center justify-center rounded-ordilo-sm"
          style={{ backgroundColor: "var(--secondary)" }}
          aria-hidden="true"
        >
          <Brain
            className="size-4"
            style={{ color: "var(--petrol)" }}
            strokeWidth={1.5}
          />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold text-foreground">
            Gemeinsames Familiengedächtnis
          </h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Was Ordilo sich für eure Familie merkt, steht in WhatsApp und in der
            App gemeinsam bereit. Ihr könnt Einträge jederzeit ergänzen oder
            löschen.
          </p>
        </div>
      </div>

      {loading && (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          Wird geladen…
        </div>
      )}

      {error && (
        <p role="alert" className="text-sm font-medium text-destructive">
          {error}
        </p>
      )}

      {!loading && data && !data.configured && (
        <p className="text-sm text-muted-foreground">
          Das gemeinsame Familiengedächtnis ist in dieser Umgebung noch nicht
          aktiviert.
        </p>
      )}

      {!loading && data && data.configured && (
        <div className="space-y-4">
          {data.canEdit && (
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (newNote.trim()) {
                  void mutate({ kind: "add_note", note: newNote.trim() });
                }
              }}
            >
              <Input
                type="text"
                value={newNote}
                onChange={(e) => setNewNote(e.target.value)}
                placeholder="z. B. Mila hat donnerstags Ballett um 17 Uhr"
                maxLength={160}
                disabled={busy}
                aria-label="Neue Familiennotiz"
                className="flex-1"
              />
              <Button
                type="submit"
                disabled={busy || !newNote.trim()}
                className="shrink-0"
              >
                <Plus className="size-4" aria-hidden="true" />
                Merken
              </Button>
            </form>
          )}

          {totalCount === 0 ? (
            <p className="rounded-ordilo-sm bg-[var(--sand-light)] px-3 py-2.5 text-sm text-muted-foreground">
              Noch nichts gemerkt. Schreib einfach oben eine Routine oder Info
              auf, oder erzähl sie Ordilo per Sprachnachricht in WhatsApp.
            </p>
          ) : (
            <div className="space-y-3">
              {data.notes.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-muted-foreground">
                    Notizen &amp; Routinen
                  </p>
                  <ul className="divide-y divide-border rounded-ordilo-sm bg-[var(--sand-light)]">
                    {data.notes.map((note, index) => (
                      <li
                        key={`${index}-${note}`}
                        className="flex items-center justify-between gap-2 px-3 py-2 text-sm text-foreground"
                      >
                        <span className="min-w-0 flex-1 break-words">{note}</span>
                        {data.canEdit && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void mutate({ kind: "remove_note", index })}
                            aria-label={`Notiz entfernen: ${note}`}
                            className="inline-flex size-7 shrink-0 items-center justify-center rounded-ordilo-sm text-muted-foreground transition-colors hover:bg-[var(--sand-warm)] hover:text-foreground disabled:opacity-50"
                          >
                            <X className="size-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {(data.schools.length > 0 || data.details.length > 0 || data.plans.length > 0) && (
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-muted-foreground">
                    Gelernte Infos aus Gesprächen
                  </p>
                  <ul className="divide-y divide-border rounded-ordilo-sm bg-[var(--sand-light)]">
                    {data.schools.map((item) => (
                      <li
                        key={`school-${item.memberId}`}
                        className="flex items-center justify-between gap-2 px-3 py-2 text-sm text-foreground"
                      >
                        <div className="min-w-0 flex-1">
                          <span className="font-medium">{item.memberName}:</span>{" "}
                          Schule {item.value}
                          {item.sharedBy && (
                            <span className="ml-1.5 text-xs text-muted-foreground">
                              (von {item.sharedBy})
                            </span>
                          )}
                        </div>
                        {data.canEdit && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void mutate({ kind: "remove_school", memberId: item.memberId })
                            }
                            aria-label={`Schulinfo für ${item.memberName} entfernen`}
                            className="inline-flex size-7 shrink-0 items-center justify-center rounded-ordilo-sm text-muted-foreground transition-colors hover:bg-[var(--sand-warm)] hover:text-foreground disabled:opacity-50"
                          >
                            <X className="size-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </li>
                    ))}
                    {data.details.map((item) => (
                      <li
                        key={`detail-${item.memberId}-${item.kind}-${item.category??""}-${item.value}`}
                        className="flex items-center justify-between gap-2 px-3 py-2 text-sm text-foreground"
                      >
                        <div className="min-w-0 flex-1">
                          <span className="font-medium">{item.memberName}</span>{" "}
                          <span className="text-muted-foreground">({item.kindLabel}):</span>{" "}
                          {item.value}
                          {item.sharedBy && (
                            <span className="ml-1.5 text-xs text-muted-foreground">
                              (von {item.sharedBy})
                            </span>
                          )}
                        </div>
                        {data.canEdit && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void mutate({
                                kind: "remove_detail",
                                memberId: item.memberId,
                                detailKind: item.kind,
                                category: item.category ?? null,
                                value: item.value,
                              })
                            }
                            aria-label={`${item.kindLabel} für ${item.memberName} entfernen`}
                            className="inline-flex size-7 shrink-0 items-center justify-center rounded-ordilo-sm text-muted-foreground transition-colors hover:bg-[var(--sand-warm)] hover:text-foreground disabled:opacity-50"
                          >
                            <X className="size-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </li>
                    ))}
                    {data.plans.map((item) => (
                      <li
                        key={`plan-${item.memberId}-${item.event}`}
                        className="flex items-center justify-between gap-2 px-3 py-2 text-sm text-foreground"
                      >
                        <div className="min-w-0 flex-1">
                          <span className="font-medium">{item.memberName}:</span>{" "}
                          {item.statement}
                          {item.sharedBy && (
                            <span className="ml-1.5 text-xs text-muted-foreground">
                              (von {item.sharedBy})
                            </span>
                          )}
                        </div>
                        {data.canEdit && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void mutate({
                                kind: "remove_plan",
                                memberId: item.memberId,
                                event: item.event,
                              })
                            }
                            aria-label={`Plan für ${item.memberName} entfernen`}
                            className="inline-flex size-7 shrink-0 items-center justify-center rounded-ordilo-sm text-muted-foreground transition-colors hover:bg-[var(--sand-warm)] hover:text-foreground disabled:opacity-50"
                          >
                            <X className="size-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {data.canEdit && (
                <div className="pt-1">
                  {confirmClear ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm text-muted-foreground">
                        Das Familienwissen für alle löschen? Anfragen, Zusagen und Einkaufsliste bleiben erhalten.
                      </span>
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        disabled={busy}
                        onClick={() => void mutate({ kind: "clear_all" })}
                      >
                        Ja, alles löschen
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={busy}
                        onClick={() => setConfirmClear(false)}
                      >
                        Abbrechen
                      </Button>
                    </div>
                  ) : (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={busy}
                      onClick={() => setConfirmClear(true)}
                      className="text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                      Alle Einträge löschen
                    </Button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
