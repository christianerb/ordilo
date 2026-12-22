import { AdminMetricCard } from "@/components/ordilo/admin-metric-card";
import { metaNumberStatus, pilotWarnings } from "@/lib/admin/whatsapp-rollout";
import { voiceTimings, whatsappHealth, whatsappTimings } from "@/lib/admin/whatsapp";

export async function AdminWhatsAppTab() {
  const [stats, times, warnings, voice, meta] = await Promise.all([whatsappHealth(), whatsappTimings(), pilotWarnings(), voiceTimings(), metaNumberStatus()]);
  const seconds = (ms: number | null) => ms === null ? "–" : (ms / 1000).toLocaleString("de-DE", { maximumFractionDigits: 2 }) + " s";
  const status = <>
    {meta && <p role="status">{meta}</p>}
    {warnings?.map(warning => <p role="status" key={warning}>{warning}</p>)}
  </>;
  if (!stats) return <>{status}<p role="status">Die WhatsApp-Zahlen sind gerade nicht verfügbar.</p></>;
  return (
    <section className="space-y-4" aria-label="WhatsApp">
      <h2 className="text-xl font-semibold">WhatsApp · letzte 24 Stunden</h2>
      {status}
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
      {times ? <>
        <h3 className="text-lg font-semibold">Antwortzeit ab Warteschlange</h3>
        <p className="text-sm text-muted-foreground">
          {times.samples} direkte Antworten bis zur Annahme durch Meta. Ohne Teilaufträge, geplante Nachrichten und Zustellung ans Gerät.
        </p>
        {times.fast < times.voice && <p role="status">Mindestens eine Sprachantwort hat fünf Sekunden oder länger gebraucht.</p>}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <AdminMetricCard label="Typische Antwortzeit" value={seconds(times.median)} detail="Median aller gemessenen Antworten" />
          <AdminMetricCard label="95. Perzentil" value={seconds(times.p95)} detail="95 % der Antworten waren mindestens so schnell" />
          <AdminMetricCard label="Versand" value={seconds(times.dispatch)} detail="Median ab fertiger Antwort" />
          <AdminMetricCard label="Sprache unter 5 Sekunden" value={times.fast + " von " + times.voice} detail="Stichprobe der gemessenen Sprachantworten" />
          <AdminMetricCard label="Audio herunterladen" value={seconds(times.download)} detail="Median für gemessene Sprachaufträge" />
          <AdminMetricCard label="Spracherkennung" value={seconds(times.transcription)} detail="Median für gemessene Sprachaufträge" />
        </div>
      </> : <p role="status">Zeitmessungen sind gerade nicht verfügbar.</p>}
      {voice && voice.samples > 0 ? <>
        <h3 className="text-lg font-semibold">Sprachnachrichten</h3>
        <p className="text-sm text-muted-foreground">{voice.samples} gemessene Antworten nach Transkription. Von der Warteschlange bis zur Annahme durch Meta, ohne Zustellung ans Gerät.</p>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <AdminMetricCard label="Sprachantwort" value={seconds(voice.median)} detail="Median der Gesamtzeit" />
          <AdminMetricCard label="Sprachantwort · 95. Perzentil" value={seconds(voice.p95)} detail="95 % der gemessenen Antworten waren mindestens so schnell" />
          <AdminMetricCard label="Vorbereitung" value={seconds(voice.preparation)} detail="Median bis zur fertigen Antwort, inklusive Transkription" />
          <AdminMetricCard label="Sprachaufträge versenden" value={seconds(voice.dispatch)} detail="Median ab fertiger Antwort" />
        </div>
      </> : <p role="status">{voice ? "Noch keine direkten Sprachantworten gemessen." : "Die Sprachmessung ist gerade nicht verfügbar."}</p>}
    </section>
  );
}
