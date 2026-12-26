"use client";

import Image from "next/image";
import { documentLink } from "@/lib/auth/document-link";
import { settingsPath } from "@/lib/whatsapp/week";

import { FirstValueExample } from "@/components/ordilo/first-value-example";

import Link from "next/link";
import { useCallback, useRef, useState } from "react";
import {
  Mail,
  ArrowRight,
  Loader2,
  ExternalLink,
  Check,
  ShieldCheck,
  RefreshCw,
  Pencil,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { EMAIL_OTP_RESEND_COOLDOWN_SECONDS } from "@/lib/auth/constants";
import { validateLoginEmail } from "@/lib/auth/validation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AuthShell } from "@/components/ordilo/auth-shell";
import { OtpCodeInput } from "@/components/ordilo/otp-code-input";
import { webmailFor } from "@/lib/auth/webmail";
import { useMountEffect } from "@/lib/hooks/use-mount-effect";
import { recordProductEvent } from "@/lib/analytics/product-events";
import { getPostAuthDestination } from "@/lib/auth/routing";
import { captureFirstTouch } from "@/lib/analytics/first-touch";

type FormState = "idle" | "submitting" | "sent" | "verifying" | "error";

const PENDING_LOGIN_STORAGE_KEY = "ordilo-pending-login-v1";
const PENDING_LOGIN_MAX_AGE_MS = 15 * 60 * 1000;

type PendingLogin = { email: string; sentAt: number };

function savePendingLogin(email: string) {
  try {
    window.sessionStorage.setItem(
      PENDING_LOGIN_STORAGE_KEY,
      JSON.stringify({ email, sentAt: Date.now() } satisfies PendingLogin),
    );
  } catch {
    // Storage is an optional convenience. The login code still works without it.
  }
}

function clearPendingLogin() {
  try {
    window.sessionStorage.removeItem(PENDING_LOGIN_STORAGE_KEY);
  } catch {
    // Storage is an optional convenience.
  }
}

function getPendingLogin(): PendingLogin | null {
  try {
    const raw = window.sessionStorage.getItem(PENDING_LOGIN_STORAGE_KEY);
    if (!raw) return null;
    const pending = JSON.parse(raw) as Partial<PendingLogin>;
    if (
      typeof pending.email !== "string" ||
      typeof pending.sentAt !== "number" ||
      Date.now() - pending.sentAt > PENDING_LOGIN_MAX_AGE_MS
    ) {
      clearPendingLogin();
      return null;
    }
    return { email: pending.email, sentAt: pending.sentAt };
  } catch {
    return null;
  }
}

function WhatsAppShell({ children, compact }: { children: React.ReactNode; compact?: boolean }) {
  return (
    <main className="min-h-dvh bg-[#fffdf8] px-5 py-9 text-[#153e35] sm:py-16">
      <div className="mx-auto max-w-sm">
        {!compact && (
          <div className="mb-7 text-center">
            <Image src="/ordilo-regen.webp" alt="" width={128} height={128} className="mx-auto mix-blend-multiply" />
            <h1 className="family-display mt-4 text-4xl">Ordilo mit WhatsApp verbinden</h1>
            <p className="mt-4 text-pretty leading-relaxed">
              Melde dich mit deiner E-Mail-Adresse an. Danach prüfst du deine Nummer und entscheidest, was Ordilo nutzen darf.
            </p>
          </div>
        )}
        {children}
      </div>
    </main>
  );
}

/**
 * Passwordless email-code login form.
 *
 * One field, one button, zero passwords. The idle state carries the
 * product promise (a new visitor must understand what Ordilo is without
 * leaving the page); the sent state carries the user across the inbox gap
 * without relying on a scanner-vulnerable email link.
 */
export function LoginForm({ whatsapp = false, doc }: { whatsapp?: boolean; doc?: string }) {
  const link = documentLink(doc);
  const callbackQuery = whatsapp ? "?whatsapp=1" : link?.query ?? "";
  const Shell = whatsapp ? WhatsAppShell : AuthShell;
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [validationError, setValidationError] = useState<string | null>(null);
  const [formState, setFormState] = useState<FormState>("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [resending, setResending] = useState(false);
  const [openInboxInSameTab, setOpenInboxInSameTab] = useState(false);
  const loginRequestInFlightRef = useRef(false);
  const resendRequestInFlightRef = useRef(false);
  const cooldownTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const startCooldown = useCallback((seconds = EMAIL_OTP_RESEND_COOLDOWN_SECONDS) => {
    setResendCooldown(seconds);
    if (cooldownTimerRef.current) clearInterval(cooldownTimerRef.current);
    cooldownTimerRef.current = setInterval(() => {
      setResendCooldown((s) => {
        if (s <= 1) {
          if (cooldownTimerRef.current) clearInterval(cooldownTimerRef.current);
          return 0;
        }
        return s - 1;
      });
    }, 1000);
  }, []);

  useMountEffect(() => {
    const pending = getPendingLogin();
    if (pending) {
      setEmail(pending.email);
      setFormState("sent");
      const elapsedSeconds = Math.floor((Date.now() - pending.sentAt) / 1000);
      const remainingSeconds = Math.max(
        0,
        EMAIL_OTP_RESEND_COOLDOWN_SECONDS - elapsedSeconds,
      );
      if (remainingSeconds > 0) startCooldown(remainingSeconds);
    }

    // Opening a known provider in the same context lets Android and iOS
    // hand the URL to its installed mail app. Desktop keeps the expected
    // new-tab behavior.
    setOpenInboxInSameTab(
      window.matchMedia?.("(max-width: 767px), (pointer: coarse)").matches ?? false,
    );

    return () => {
      if (cooldownTimerRef.current) clearInterval(cooldownTimerRef.current);
    };
  });

  const sendLoginCode = useCallback(async (targetEmail: string) => {
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithOtp({
        email: targetEmail,
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback${callbackQuery}`,
          // Supabase stores this only when the request creates the account,
          // so it is the first touch and never overwritten on later logins.
          // The first touch of this tab: the original landing page after
          // client-side navigation, or this page's carried parameters.
          data: { signup_attribution: captureFirstTouch() },
        },
      });
      return !error;
    } catch {
      return false;
    }
  }, [callbackQuery]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loginRequestInFlightRef.current) return;

    // Client-side validation — never call signInWithOtp with invalid input.
    const result = validateLoginEmail(email);
    if (!result.success) {
      setValidationError(result.error);
      setFormState("idle");
      return;
    }

    setValidationError(null);
    setErrorMessage(null);
    setFormState("submitting");
    loginRequestInFlightRef.current = true;

    const ok = await sendLoginCode(result.data.email);
    if (!ok) {
      loginRequestInFlightRef.current = false;
      // Friendly German error — never surface the raw Supabase error JSON.
      setErrorMessage("Das hat nicht geklappt. Bitte versuch's nochmal.");
      setFormState("error");
      return;
    }

    setEmail(result.data.email);
    savePendingLogin(result.data.email);
    setFormState("sent");
    startCooldown();
  }

  const handleResend = useCallback(async () => {
    if (resendCooldown > 0 || resending || resendRequestInFlightRef.current) return;
    resendRequestInFlightRef.current = true;
    setResending(true);
    const ok = await sendLoginCode(email);
    resendRequestInFlightRef.current = false;
    setResending(false);
    if (!ok) {
      setErrorMessage("Der Code konnte nicht gesendet werden. Bitte versuch's nochmal.");
      return;
    }
    setCode("");
    setErrorMessage(null);
    savePendingLogin(email);
    startCooldown();
  }, [email, resendCooldown, resending, sendLoginCode, startCooldown]);

  async function handleVerify(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const token = code.trim();
    if (!/^\d{6}$/.test(token)) {
      setErrorMessage("Bitte gib den 6-stelligen Code ein.");
      return;
    }

    setErrorMessage(null);
    setFormState("verifying");

    const supabase = createClient();
    const { data, error } = await supabase.auth.verifyOtp({
      email,
      token,
      type: "email",
    });

    if (error) {
      setErrorMessage("Der Code ist nicht gültig oder abgelaufen. Bitte hol dir einen neuen.");
      setFormState("sent");
      return;
    }

    const { isFirstTime } = await getPostAuthDestination(supabase);
    if (isFirstTime && data.user) {
      await recordProductEvent(supabase, {
        userId: data.user.id,
        eventName: "onboarding_started",
      });
    }

    // A first verified login creates one server-side notification record.
    // Do not make a non-essential operator notification part of login.
    void fetch("/api/auth/signup-notification", {
      method: "POST",
      keepalive: true,
    }).catch(() => undefined);

    clearPendingLogin();
    window.location.assign(whatsapp ? settingsPath : !isFirstTime && link ? link.path : "/");
  }

  const handleChangeEmail = useCallback(() => {
    loginRequestInFlightRef.current = false;
    setFormState("idle");
    setCode("");
    setErrorMessage(null);
    clearPendingLogin();
  }, []);

  function handleEmailChange(event: React.ChangeEvent<HTMLInputElement>) {
    setEmail(event.target.value);
    // Clear validation error as the user edits, so the field doesn't stay
    // flagged after they start correcting.
    if (validationError) setValidationError(null);
    if (formState === "error") {
      setFormState("idle");
      setErrorMessage(null);
    }
  }

  // Confirmation state — a login code was sent successfully.
  if (formState === "sent" || formState === "verifying") {
    const webmail = webmailFor(email);
    return (
      <Shell compact>
        <div className="space-y-6 text-center">
          <div className="flex justify-center animate-card-in">
            <div className="relative flex size-16 items-center justify-center rounded-full bg-[var(--auth-sage)] text-[var(--petrol)]">
              <Mail className="size-7" strokeWidth={1.75} aria-hidden="true" />
              <span className="absolute -right-1 top-0 flex size-6 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-card">
                <Check className="size-3.5" strokeWidth={3} aria-hidden="true" />
              </span>
            </div>
          </div>

          <div className="space-y-3 animate-card-in [animation-delay:40ms]">
            <h1 className="text-2xl font-semibold tracking-[-0.03em] text-foreground">
              Fast geschafft!
            </h1>
            <p className="mx-auto max-w-xs text-base leading-relaxed text-muted-foreground">
              Wir haben einen 6-stelligen Code an{" "}
              <span className="font-semibold text-foreground" data-testid="sent-email">
                {email}
              </span>{" "}
              geschickt. Gib ihn hier ein, dann bist du drin.
            </p>
          </div>

          <form
            onSubmit={handleVerify}
            className="space-y-5 text-left animate-card-in [animation-delay:80ms]"
          >
            <fieldset>
              <legend className="mb-3 text-sm font-medium text-foreground">
                Dein 6-stelliger Code
              </legend>
              <OtpCodeInput
                value={code}
                onChange={setCode}
                label="Anmelde-Codes"
                autoFocus
                disabled={formState === "verifying"}
              />
            </fieldset>

            <div className="flex items-center justify-center gap-1.5 text-sm text-muted-foreground">
              <ShieldCheck className="size-4 text-[var(--petrol)]" aria-hidden="true" />
              Sicher und verschlüsselt
            </div>

            {errorMessage && (
              <p
                role="alert"
                className="rounded-ordilo-sm bg-destructive/5 px-3 py-2 text-center text-sm font-medium text-destructive"
              >
                {errorMessage}
              </p>
            )}
            <Button
              type="submit"
              size="lg"
              disabled={formState === "verifying"}
              className="h-12 w-full rounded-ordilo-md text-base press-scale"
            >
              {formState === "verifying" ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Wird geprüft…
                </>
              ) : (
                <>
                  Anmelden
                  <ArrowRight className="size-5" aria-hidden="true" />
                </>
              )}
            </Button>
          </form>

          {webmail && (
            <Button
              asChild
              variant="outline"
              size="lg"
              className="h-12 w-full rounded-ordilo-md text-base press-scale"
              data-testid="open-webmail-button"
            >
              <a
                href={webmail.url}
                target={openInboxInSameTab ? undefined : "_blank"}
                rel={openInboxInSameTab ? undefined : "noopener noreferrer"}
              >
                {webmail.label}
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
              </a>
            </Button>
          )}

          <div className="space-y-2 text-sm">
            {webmail && (
              <p className="text-muted-foreground">
                Danach hier den Code eingeben.
              </p>
            )}
            <p className="text-muted-foreground">
              Nichts angekommen? Schau auch im Spam-Ordner nach.
            </p>
            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={handleResend}
                disabled={resendCooldown > 0 || resending || formState === "verifying"}
                className="inline-flex items-center gap-1.5 rounded-ordilo-sm font-medium text-[var(--petrol)] transition-colors hover:text-[var(--petrol-dark)] disabled:cursor-default disabled:text-muted-foreground focus-ring"
                data-testid="resend-button"
              >
                <RefreshCw
                  className={`size-4 ${resending ? "animate-spin" : ""}`}
                  aria-hidden="true"
                />
                {resending
                  ? "Wird gesendet …"
                  : resendCooldown > 0
                    ? `Nochmal senden (${resendCooldown}s)`
                    : "Nochmal senden"}
              </button>
              <span className="h-4 w-px bg-border" aria-hidden="true" />
              <button
                type="button"
                onClick={handleChangeEmail}
                className="inline-flex items-center gap-1.5 rounded-ordilo-sm font-medium text-[var(--petrol)] transition-colors hover:text-[var(--petrol-dark)] focus-ring"
                data-testid="change-email-button"
              >
                <Pencil className="size-4" aria-hidden="true" />
                Adresse ändern
              </button>
            </div>
          </div>
        </div>
      </Shell>
    );
  }

  // Login form — idle, submitting, or error state.
  return (
    <Shell>
      <div className="space-y-5 sm:space-y-7 stagger-children">
        <div className={whatsapp ? "hidden" : "hidden space-y-3 sm:block"}>
          <div>
            <h2 className="text-2xl font-semibold tracking-[-0.03em] text-foreground">
              Schön, dass du da bist
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              Melde dich mit deiner E-Mail-Adresse an. Ein Passwort brauchst du
              nicht.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="email">E-Mail-Adresse</Label>
            <Input
              autoFocus={!whatsapp}
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              inputMode="email"
              placeholder="du@beispiel.de"
              value={email}
              onChange={handleEmailChange}
              aria-invalid={validationError ? true : undefined}
              disabled={formState === "submitting"}
              className="h-12 rounded-ordilo-sm bg-[var(--warm-white)]"
            />
            {validationError && (
              <p
                role="alert"
                className="text-sm font-medium text-destructive"
              >
                {validationError}
              </p>
            )}
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="rounded-ordilo-md border border-destructive/30 bg-destructive/5 px-4 py-3"
            >
              <p className="text-sm font-medium text-destructive">
                {errorMessage}
              </p>
            </div>
          )}

          <Button
            type="submit"
            size="lg"
            disabled={formState === "submitting"}
            className="h-12 w-full rounded-ordilo-sm text-base press-scale"
          >
            {formState === "submitting" ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Wird verschickt…
              </>
            ) : (
              <>
                Loslegen — ohne Passwort
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </Button>
        </form>

        {!whatsapp && <FirstValueExample onContinue={() => document.getElementById("email")?.focus()} />}

        <div className="rounded-ordilo-sm bg-[var(--auth-sage)]/55 px-4 py-3.5">
          <div className="flex gap-3">
            <ShieldCheck
              className="mt-0.5 size-5 shrink-0 text-[var(--petrol)]"
              aria-hidden="true"
            />
            <p className="text-xs leading-relaxed text-[var(--petrol-darker)]">
              <span className="font-semibold">Anmelden und Registrieren sind dasselbe.</span>{" "}
              Gibt es dein Konto noch nicht, legen wir es einfach an. Mit der
              Anmeldung stimmst du den{" "}
              <Link
                href="/nutzungsbedingungen"
                className="rounded-ordilo-sm underline underline-offset-2 focus-ring"
              >
                Nutzungsbedingungen
              </Link>{" "}
              zu.
            </p>
          </div>
        </div>

        <nav
          className="flex items-center justify-center gap-4 text-xs text-muted-foreground"
          aria-label="Rechtliches"
        >
          <Link
            href="/nutzungsbedingungen"
            className="rounded-ordilo-sm transition-colors hover:text-foreground focus-ring"
          >
            Bedingungen
          </Link>
          <Link
            href="/impressum"
            className="rounded-ordilo-sm transition-colors hover:text-foreground focus-ring"
          >
            Impressum
          </Link>
          <Link
            href="/datenschutz"
            className="rounded-ordilo-sm transition-colors hover:text-foreground focus-ring"
          >
            Datenschutz
          </Link>
        </nav>
      </div>
    </Shell>
  );
}
