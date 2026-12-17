import { AdminMetricCard } from "@/components/ordilo/admin-metric-card";
import { whatsappHealth } from "@/lib/admin/whatsapp";

export async function AdminWhatsAppTab() {
  const stats = await whatsappHealth();
  if (!stats) return <p role="status">Die WhatsApp-Zahlen sind gerade nicht verfügbar.</p>;
  return (
    <section className="space-y-4" aria-label="WhatsApp">
      <h2 className="text-xl font-semibold">WhatsApp · letzte 24 Stunden</h2>
      <p className="text-sm text-muted-foreground">Aufträge nach Eingangszeit. Eine Nachricht kann mehrere Aufträge auslösen.</p>
      {(stats.overdue > 0 || stats.dead > 0) && (
        <p role="status" className="rounded-ordilo-sm border border-border bg-card p-4">
          Prüfe die Warteschlange und die Versandprotokolle. Auch abgelaufene Freigaben können Aufträge stoppen.
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <AdminMetricCard label="Gesendet" value={String(stats.sent)} detail="Von Meta angenommen. Zustellung am Gerät ist offen." />
        <AdminMetricCard label="In Arbeit" value={String(stats.waiting)} detail="Eingang oder Versand noch offen" />
        <AdminMetricCard label="Überfällig" value={String(stats.overdue)} detail="Seit mehr als fünf Minuten zur Bearbeitung fällig" />
        <AdminMetricCard label="Gestoppt" value={String(stats.dead)} detail="Abgelaufen, gesperrt oder Versuche aufgebraucht" />
        <AdminMetricCard label="Dateien" value={String(stats.files)} detail="Im Familienposteingang abgelegt" />
        <AdminMetricCard label="Sprache" value={String(stats.voice)} detail="Versuche der Spracherkennung nach Startzeit" />
      </div>
    </section>
  );
}
