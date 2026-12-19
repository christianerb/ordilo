"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  Users,
  CalendarDays,
  Loader2,
  Check,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAiConsent } from "@/lib/ai/consent-context";
import { ChannelSettings } from "@/components/ordilo/channel-settings";
import { FamilyMemoryCard } from "@/components/ordilo/family-memory-card";
import { CalendarFeedCard } from "@/components/ordilo/calendar-feed-card";
import { ErrorState } from "@/components/ordilo/error-state";
import { formatGermanDate } from "@/lib/format";
import { updateFamilyName, deleteFamilyAccount } from "../actions";

/**
 * Props for the FamilySettingsClient component.
 */
export interface FamilySettingsClientProps {
  /** The family's id (unused directly here, kept for future settings). */
  familyId?: string;
  /** The current family name. */
  familyName?: string;
  /** ISO timestamp of when the family was created. */
  createdAt?: string | null;
  /** Number of family members (for the info card). */
  memberCount?: number;
  /** Private address for forwarding document attachments. */
  inboundEmail?: string | null;
  /** When true, the server-side family query failed — shows an error state. */
  fetchError?: boolean;
}

/**
 * Family Settings — client component for `/familie/einstellungen`.
 *
 * Currently supports:
 * - Renaming the family (inline input + save button, disabled until the
 *   value actually changes)
 * - A read-only info card (member count, creation date)
 *
 * All text in German.
 */
export function FamilySettingsClient({
  familyId,
  familyName = "",
  createdAt,
  memberCount = 0,
  inboundEmail,
  fetchError = false,
}: FamilySettingsClientProps) {
  const router = useRouter();
  const { status: aiConsent, reviewAiConsent } = useAiConsent();

  const [name, setName] = useState(familyName);
  const [savedName, setSavedName] = useState(familyName);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [confirmName, setConfirmName] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const canConfirmDelete = confirmName.trim() === savedName && savedName !== "";

  const handleDelete = async () => {
    if (!canConfirmDelete || isDeleting) return;
    setDeleteError(null);
    setIsDeleting(true);
    const result = await deleteFamilyAccount(confirmName.trim());
    if (!result.success) {
      setIsDeleting(false);
      setDeleteError(result.error);
      return;
    }
    // Account + data are gone — a full navigation clears all client state and
    // the now-invalid session, landing on the login screen.
    window.location.href = "/login";
  };

  const trimmed = name.trim();
  const hasChanges = trimmed !== "" && trimmed !== savedName;

  const handleNameChange = (value: string) => {
    setName(value);
    setSaved(false);
    if (error) setError(null);
  };

  const handleSave = async () => {
    if (!hasChanges) return;
    setError(null);
    setIsSaving(true);
    const result = await updateFamilyName(trimmed);
    setIsSaving(false);

    if (!result.success) {
      setError(result.error);
      return;
    }

    setName(result.data.name);
    setSavedName(result.data.name);
    setSaved(true);
  };

  if (fetchError) {
    return (
      <ErrorState
        title="Daten konnten nicht geladen werden"
        description="Es ist ein Fehler aufgetreten. Bitte versuche es erneut."
        onRetry={() => router.refresh()}
        testId="familie-settings-fetch-error"
        variant="prominent"
      />
    );
  }

  const formattedCreatedAt = formatGermanDate(createdAt);

  return (
    <div className="app-page-stack">
      <Link
        href="/familie"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" />
        Zurück zur Familie
      </Link>

      <h1 className="app-page-heading text-xl font-semibold tracking-tight text-foreground">
        Familieneinstellungen
      </h1>

      {/* Family name */}
      <div className="space-y-3 rounded-ordilo-md border border-border bg-card p-4 shadow-card">
        <Label htmlFor="family-settings-name">Familienname</Label>
        <Input
          id="family-settings-name"
          type="text"
          autoComplete="off"
          value={name}
          onChange={(e) => handleNameChange(e.target.value)}
          disabled={isSaving}
          aria-invalid={error ? true : undefined}
          className="h-12 rounded-ordilo-md text-base"
        />
        {error && (
          <p role="alert" className="text-sm font-medium text-destructive">
            {error}
          </p>
        )}
        {saved && !error && (
          <p className="flex items-center gap-1.5 text-sm font-medium text-[var(--petrol)]">
            <Check className="size-4" strokeWidth={2} aria-hidden="true" />
            Gespeichert
          </p>
        )}
        <Button
          type="button"
          size="lg"
          disabled={!hasChanges || isSaving}
          onClick={handleSave}
          className="h-12 w-full rounded-ordilo-md text-base"
        >
          {isSaving ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Wird gespeichert…
            </>
          ) : (
            "Speichern"
          )}
        </Button>
      </div>

      {inboundEmail && (
        <div className="space-y-2 rounded-ordilo-md border border-border bg-card p-4 shadow-card">
          <h2 className="text-base font-semibold text-foreground">
            Eure E-Mail-Adresse
          </h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Leite PDFs und Bilder an diese private Adresse weiter — sie landen
            automatisch bei euren Dokumenten. Auch eine E-Mail ohne Anhang
            reicht: Ordilo liest sie und fragt dich, ob ein Termin oder eine
            Aufgabe daraus werden soll.
          </p>
          <p
            className="select-all break-all rounded-ordilo-sm bg-[var(--sand-light)] px-3 py-2 text-sm font-medium text-foreground"
            data-testid="family-inbound-email"
          >
            {inboundEmail}
          </p>
        </div>
      )}

      {/* Family info */}
      <div className="space-y-4 rounded-ordilo-md border border-border bg-card p-4 shadow-card">
        <div className="flex items-center gap-3">
          <div
            className="flex size-9 shrink-0 items-center justify-center rounded-ordilo-sm"
            style={{ backgroundColor: "var(--secondary)" }}
            aria-hidden="true"
          >
            <Users
              className="size-4"
              style={{ color: "var(--mist-dark)" }}
              strokeWidth={1.5}
            />
          </div>
          <div>
            <p className="text-sm text-muted-foreground">Mitglieder</p>
            <p className="font-medium text-foreground">
              {memberCount === 1 ? "1 Person" : `${memberCount} Personen`}
            </p>
          </div>
        </div>

        {formattedCreatedAt && (
          <div className="flex items-center gap-3">
            <div
              className="flex size-9 shrink-0 items-center justify-center rounded-ordilo-sm"
              style={{ backgroundColor: "var(--secondary)" }}
              aria-hidden="true"
            >
              <CalendarDays
                className="size-4"
                style={{ color: "var(--mist-dark)" }}
                strokeWidth={1.5}
              />
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Erstellt am</p>
              <p className="font-medium tabular-nums text-foreground">
                {formattedCreatedAt}
              </p>
            </div>
          </div>
        )}
      </div>

      {familyId && <ChannelSettings key={familyId} familyId={familyId} />}

      {familyId && <FamilyMemoryCard key={`memory-${familyId}`} familyId={familyId} />}

      {/* Calendar subscription (ICS feed) */}
      {familyId && <CalendarFeedCard familyId={familyId} />}

      {/* AI consent (Apple 5.1.2(i)) — review or withdraw the decision. */}
      <div className="space-y-3 rounded-ordilo-md border border-border bg-card p-4 shadow-card">
        <div className="flex items-center gap-3">
          <div
            className="flex size-9 shrink-0 items-center justify-center rounded-ordilo-sm"
            style={{ backgroundColor: "var(--secondary)" }}
            aria-hidden="true"
          >
            <ShieldCheck
              className="size-4"
              style={{ color: "var(--petrol)" }}
              strokeWidth={1.5}
            />
          </div>
          <div>
            <h2 className="text-base font-semibold text-foreground">
              KI-Verarbeitung
            </h2>
            <p className="text-sm text-muted-foreground" data-testid="ai-consent-status">
              {aiConsent === "granted"
                ? "Zugestimmt — OpenAI und Datalab dürfen Inhalte für Ordilo verarbeiten."
                : aiConsent === "declined"
                  ? "Abgelehnt — Scannen, Fragen und Sprache pausieren."
                  : "Noch nicht entschieden."}
            </p>
          </div>
        </div>
        <Button
          type="button"
          variant="outline"
          size="lg"
          onClick={reviewAiConsent}
          className="h-12 rounded-ordilo-md"
          data-testid="ai-consent-review"
        >
          Entscheidung ansehen und ändern
        </Button>
      </div>

      {/* Danger zone — delete family & account (DSGVO right to erasure) */}
      <div className="space-y-3 rounded-ordilo-md border border-destructive/40 bg-card p-4 shadow-card">
        <h2 className="text-base font-semibold text-destructive">
          Familie löschen
        </h2>
        <p className="text-sm leading-relaxed text-muted-foreground">
          Dabei werden alle Dokumente, Aufgaben, Familienmitglieder und dein
          Konto endgültig gelöscht. Das kann nicht rückgängig gemacht werden.
        </p>

        {!confirmingDelete ? (
          <Button
            type="button"
            variant="destructive"
            size="lg"
            onClick={() => setConfirmingDelete(true)}
            className="h-12 rounded-ordilo-md"
          >
            <Trash2 className="h-4 w-4" />
            Familie löschen …
          </Button>
        ) : (
          <div className="space-y-3">
            <Label htmlFor="family-delete-confirm">
              Gib zur Bestätigung „{savedName}“ ein
            </Label>
            <Input
              id="family-delete-confirm"
              data-testid="family-delete-confirm"
              type="text"
              autoComplete="off"
              value={confirmName}
              onChange={(e) => {
                setConfirmName(e.target.value);
                if (deleteError) setDeleteError(null);
              }}
              disabled={isDeleting}
              className="h-12 rounded-ordilo-md text-base"
            />
            {deleteError && (
              <p role="alert" className="text-sm font-medium text-destructive">
                {deleteError}
              </p>
            )}
            <div className="flex gap-2">
              <Button
                type="button"
                variant="destructive"
                size="lg"
                disabled={!canConfirmDelete || isDeleting}
                onClick={handleDelete}
                className="h-12 flex-1 rounded-ordilo-md"
              >
                {isDeleting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Wird gelöscht…
                  </>
                ) : (
                  "Endgültig löschen"
                )}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="lg"
                disabled={isDeleting}
                onClick={() => {
                  setConfirmingDelete(false);
                  setConfirmName("");
                  setDeleteError(null);
                }}
                className="h-12 rounded-ordilo-md"
              >
                Abbrechen
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
