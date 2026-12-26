// Shared by Next and Expo. Persist opaque checkmarks only. Product text,
// preferences, calendar entries and recipes live in memory until unmount.
export interface Snapshot {
  revision: string | null;
  legacy: string | null;
  start: string;
  notice?: string;
  cart: { list: { ticket: string }[] };
}
export type Pending = {
  id: string;
  family: string;
  start: string;
  expected: string | null;
  legacy: string | null;
  command: { type: "checkout"; tickets: string[] };
};
interface Options<T extends Snapshot> {
  family: string;
  actor: string;
  uuid: () => string;
  request: (url: string, options?: RequestInit) => Promise<Response>;
  load: (key: string) => Promise<string | null>;
  persist: (key: string, value: string | null) => Promise<void>;
  render: (state: State<T>) => void;
}
export interface State<T> {
  week: T | null;
  busy: boolean;
  pending: string[];
  notice: string;
  error: string;
}
export const initial = <T>(): State<T> => ({ week: null, busy: false, pending: [], notice: "", error: "" });
const offline = "Gerade offline. Ich sende die Häkchen, sobald du wieder verbunden bist.";
export class WeekClient<T extends Snapshot> {
  private state = initial<T>();
  private queue: Pending | null = null;
  private locked = false;
  private generation = 0;
  private refreshing = false;
  private again = false;
  private deferredStart?: string;
  private ready = false;
  private active = true;
  private readonly key: string;
  private selected: string | undefined;
  private readonly io: Options<T>;
  constructor(options: Options<T>) {
    this.io = options;
    this.key = "family-week-v1." + options.actor + "." + options.family;
  }
  private update(fields: Partial<State<T>>) {
    if (!this.active) return;
    this.state = { ...this.state, ...fields };
    this.io.render(this.state);
  }
  private async save() {
    try {
      await this.io.persist(this.key, this.queue ? JSON.stringify(this.queue) : null);
      return true;
    } catch {
      return false;
    }
  }
  async start(date?: string) {
    this.selected = date;
    try {
      const stored = await this.io.load(this.key);
      if (stored) {
        const value = JSON.parse(stored);
        if (
          value.family === this.io.family &&
          value.command?.type === "checkout" &&
          Array.isArray(value.command.tickets) &&
          value.command.tickets.length &&
          value.command.tickets.every((t: unknown) => typeof t === "string" && /^[a-f0-9]{64}$/u.test(t))
        ) {
          const { id, family, start, expected, legacy } = value;
          this.queue = {
            id,
            family,
            start,
            expected,
            legacy,
            command: { type: "checkout", tickets: value.command.tickets },
          };
          this.selected = start;
          this.locked = true;
          this.update({ pending: value.command.tickets });
        }
      }
    } catch {
      this.update({ notice: "Lokaler Speicher ist nicht verfügbar." });
    }
    this.ready = true;
    return this.refresh();
  }
  dispose() {
    this.active = false;
  }
  async refresh(start?: string) {
    if (!this.ready || !this.active) return;
    if (this.state.busy || this.refreshing) {
      this.again = true;
      if (start) this.deferredStart = start;
      return;
    }
    if (this.queue) return this.submit(this.queue);
    const generation = this.generation;
    this.refreshing = true;
    const target = start ?? this.selected;
    try {
      const response = await this.io.request(
        "/api/week?family=" +
          encodeURIComponent(this.io.family) +
          (target ? "&start=" + encodeURIComponent(target) : ""),
        { cache: "no-store" },
      );
      if (!this.active || this.state.busy || this.queue || generation !== this.generation) return;
      const value = await response.json();
      if (this.state.busy || this.queue || generation !== this.generation) return;
      if (!response.ok) {
        this.update({
          week: [401, 403].includes(response.status) ? null : this.state.week,
          error: value.error ?? "Laden fehlgeschlagen.",
        });
        return;
      }
      this.selected = value.start;
      this.update({ week: value, error: "" });
    } catch {
      if (generation === this.generation) this.update({ error: "Gerade offline. Letzter geladener Stand." });
    } finally {
      this.refreshing = false;
      this.repeat();
    }
  }
  private repeat() {
    if (this.again && !this.state.busy && !this.refreshing && this.active) {
      this.again = false;
      const target = this.deferredStart;
      this.deferredStart = undefined;
      void this.refresh(target);
    }
  }
  async check(ticket: string, online: boolean) {
    const week = this.state.week;
    if (!this.active || !week || this.state.busy || !week.cart.list.some((i) => i.ticket === ticket)) return;
    if (this.locked) {
      this.update({ error: "Bitte zuerst die ausstehende Änderung synchronisieren." });
      return;
    }
    const current = this.queue?.command.tickets ?? [];
    const tickets = current.includes(ticket) ? current.filter((t) => t !== ticket) : [...current, ticket];
    if (tickets.length > 60) {
      this.update({ error: "Bitte synchronisiere zuerst die 60 Häkchen." });
      return;
    }
    this.queue = tickets.length
      ? {
          id: this.io.uuid(),
          family: this.io.family,
          start: week.start,
          expected: week.revision,
          legacy: week.legacy,
          command: { type: "checkout", tickets },
        }
      : null;
    this.update({ pending: tickets, busy: true, notice: "", error: "" });
    const stored = await this.save();
    this.update({ busy: false });
    if (!this.active || !this.queue) return;
    if (online) return this.submit(this.queue);
    this.update({
      error: stored ? offline : "Die Häkchen sind nur bis zum Schließen der Ansicht gespeichert.",
    });
  }
  async change(command: unknown) {
    const week = this.state.week;
    if (!this.active || this.state.busy || !week) return false;
    if (this.queue) {
      this.update({ error: "Zuerst die Häkchen synchronisieren." });
      return false;
    }
    return this.submit({
      id: this.io.uuid(),
      family: this.io.family,
      start: week.start,
      expected: week.revision,
      legacy: week.legacy,
      command,
    });
  }
  private async submit(payload: object) {
    if (!this.active) return false;
    this.update({ busy: true, notice: "", error: "" });
    this.generation++;
    const queued = !!this.queue;
    if (queued) this.locked = true;
    try {
      const res = await this.io.request("/api/week", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const value = await res.json();
      if (!this.active) return false;
      if (res.status >= 500) throw new Error();
      if (queued) {
        this.queue = null;
        this.locked = false;
        await this.save();
      }
      if (!res.ok) {
        const conflict = res.status === 409;
        this.update({
          pending: [],
          week: [401, 403].includes(res.status) ? null : this.state.week,
          notice: conflict ? "Eure Liste hat sich geändert. Bitte prüfe die offenen Positionen." : "",
          error: conflict ? "" : (value.error ?? "Speichern fehlgeschlagen."),
        });
        if (conflict) this.again = true;
        return false;
      }
      this.selected = value.start;
      this.update({ week: value, pending: [], notice: value.notice ?? "Gespeichert." });
      return true;
    } catch {
      this.update({
        error: queued
          ? offline
          : "Speichern nicht bestätigt. Bitte aktualisieren, bevor du es erneut versuchst.",
      });
      return false;
    } finally {
      this.update({ busy: false });
      this.repeat();
    }
  }
}
