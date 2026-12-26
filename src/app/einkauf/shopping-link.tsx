"use client";
import { useRef, useState } from "react";
import { Circle, CheckCircle2, ShoppingBasket, RefreshCw, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useMountEffect } from "@/lib/hooks/use-mount-effect";
import { shortDate } from "@/lib/week/model";
type Cart = { through: string; expires: string; items: { ticket: string; label: string; group: string }[] };
type Edit = { item: string; id: string };
export function ShoppingLink() {
  const [cart, update] = useState<Cart | null>(null);
  const [notice, notify] = useState("");
  const [busy, mark] = useState(false);
  const [ended, end] = useState(false);
  const [pending, queue] = useState<Edit | null>(null);
  const send = useRef<(change?: Edit) => void>(() => {});
  useMountEffect(() => {
    let token = window.location.hash.slice(1);
    let live = true,
      loading = false;
    let edit: Edit | undefined;
    let deadline: ReturnType<typeof setTimeout> | undefined;
    const controller = new AbortController();
    const close = () => {
      if (token && location.hash === "#" + token) history.replaceState(history.state, "", location.pathname);
      token = "";
      update(null);
      end(true);
      live = false;
      controller.abort();
    };
    const refresh = async (change?: Edit) => {
      if (!live || document.hidden) return;
      if (loading) {
        if (change) notify("Die Liste wird gerade aktualisiert. Bitte danach noch einmal tippen.");
        return;
      }
      if (!/^[a-f0-9]{64}$/u.test(token)) {
        close();
        return;
      }
      loading = true;
      if (change) {
        edit = change;
        queue(edit);
      }
      if (edit) mark(true);
      try {
        const res = await fetch("/api/shopping-link", {
          method: "POST",
          cache: "no-store",
          credentials: "omit",
          referrerPolicy: "no-referrer",
          signal: controller.signal,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token, change: edit }),
        });
        if (!live) return;
        if (res.status === 403 || res.status === 400) {
          close();
          return;
        }
        if (res.status === 409) {
          edit = undefined;
          queue(null);
          notify("Jemand hat die Liste geändert. Bitte prüfe die offenen Produkte.");
          loading = false;
          setTimeout(resume, 0);
          return;
        }
        if (!res.ok) throw new Error();
        const next = (await res.json()) as Cart;
        if (!live) return;
        if (Date.parse(next.expires) <= Date.now()) {
          close();
          return;
        }
        clearTimeout(deadline);
        deadline = setTimeout(close, Date.parse(next.expires) - Date.now());
        update(next);
        if (edit) notify("Abgehakt. Die Familie sieht den neuen Stand.");
        else notify((n) => (n.startsWith("Verbindung") ? "" : n));
        edit = undefined;
        queue(null);
      } catch {
        if (live) {
          update(null);
          notify("Verbindung unterbrochen. Ich versuche es erneut.");
        }
      } finally {
        loading = false;
        if (live) mark(false);
      }
    };
    send.current = refresh;
    const resume = () => void refresh();
    const reset = () => location.reload();
    window.addEventListener("hashchange", reset);
    window.addEventListener("online", resume);
    document.addEventListener("visibilitychange", resume);
    const poll = setInterval(resume, 12000);
    resume();
    return () => {
      live = false;
      controller.abort();
      clearInterval(poll);
      clearTimeout(deadline);
      window.removeEventListener("online", resume);
      window.removeEventListener("hashchange", reset);
      document.removeEventListener("visibilitychange", resume);
    };
  });
  return (
    <main data-sentry-block="" className="mx-auto min-h-screen max-w-lg space-y-4 px-4 py-8">
      <header className="rounded-3xl bg-primary p-6 text-primary-foreground">
        <div className="mb-6 flex items-center gap-2 text-sm">
          <ShoppingBasket size={19} /> Ordilo · Gemeinsamer Einkauf
        </div>
        <h1 className="text-3xl font-semibold tracking-tight">
          {ended
            ? "Link nicht mehr gültig"
            : cart
              ? cart.items.length
                ? cart.items.length + " noch offen"
                : "Alles besorgt"
              : "Einkaufsliste"}
        </h1>
        {cart && (
          <p className="mt-2 text-sm">
            Einkauf bis {shortDate(cart.through)} · Zugriff bis{" "}
            {new Date(cart.expires).toLocaleString("de-DE", {
              timeZone: "Europe/Berlin",
              day: "2-digit",
              month: "2-digit",
              hour: "2-digit",
              minute: "2-digit",
            })}{" "}
            Uhr
          </p>
        )}
      </header>
      {ended ? (
        <p>Bitte die Familie um einen neuen Link.</p>
      ) : (
        <>
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">Antippen hakt für alle ab.</p>
            <Button
              size="sm"
              variant="outline"
              aria-label="Aktualisieren"
              disabled={busy}
              onClick={() => send.current()}
            >
              <RefreshCw />
            </Button>
          </div>
          {notice && (
            <p className="rounded-xl bg-muted p-3 text-sm" role="status">
              {notice}
            </p>
          )}
          {cart &&
            Array.from(new Set(cart.items.map((i) => i.group))).map((g) => (
              <section key={g} className="rounded-2xl border bg-card px-4 py-3 shadow-sm">
                <h2 className="mb-1 text-sm font-medium text-muted-foreground">{g}</h2>
                <div className="divide-y">
                  {cart.items
                    .filter((i) => i.group === g)
                    .map((i) => (
                      <button
                        key={i.ticket}
                        type="button"
                        disabled={busy || !!pending}
                        className="flex min-h-14 w-full items-center gap-3 break-words py-3 text-left font-medium disabled:opacity-70"
                        onClick={() => send.current({ id: crypto.randomUUID(), item: i.ticket })}
                      >
                        {pending?.item === i.ticket ? (
                          <CheckCircle2 className="shrink-0 text-primary" />
                        ) : (
                          <Circle className="shrink-0 text-primary" />
                        )}
                        {i.label}
                      </button>
                    ))}
                </div>
              </section>
            ))}
          {cart && (
            <footer className="space-y-2 text-sm text-muted-foreground">
              <p>
                Alle mit dem Link können die offenen Produkte sehen und abhaken. Bitte nur mit den Personen
                teilen, die mit einkaufen.
              </p>
              <Button
                variant="outline"
                onClick={async () => {
                  try {
                    if (navigator.share)
                      await navigator.share({ title: "Einkaufsliste", url: location.href });
                    else {
                      await navigator.clipboard.writeText(location.href);
                      notify("Link kopiert.");
                    }
                  } catch {
                    notify("Link nicht geteilt. Du kannst ihn aus der Adresszeile kopieren.");
                  }
                }}
              >
                <Share2 />
                Liste teilen
              </Button>
            </footer>
          )}
        </>
      )}
    </main>
  );
}
