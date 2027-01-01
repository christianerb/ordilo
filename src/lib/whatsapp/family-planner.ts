import { cardCopy } from "@/lib/agent/card-copy";
import { completeRide, resolveRide } from "@/lib/week/ride-plan";
import type { WeekTool, RideTool } from "@/lib/agent/household-tools";
import { product } from "@/lib/week/food";
import { suggestedEdit, type Command } from "@/lib/week/actions";
import { describeEdit } from "@/lib/week/edit-preview";
import { toolIntent } from "@/lib/week/tool-intent";
import { linkedText } from "./week-presentation";
import "server-only";
import { z } from "zod";
import { reminders } from "@/lib/week/tips";
import { fingerprint, managePass } from "@/lib/week/links";
import { berlinDay } from "@/lib/berlin-date";
import { calendarReadEnabled, conversationalPilot } from "@/lib/agent/capabilities";
import { type Db, readWeek, saveWeek, Conflict } from "@/lib/week/store";
import { WeekError, weekDays, type Planner } from "@/lib/week/model";
import { participants, schedule } from "@/lib/week/schedule";
import { weekControl, focus, type Focus } from "@/lib/week/talk";
import { draftRequest, draftCorrection } from "@/lib/week/draft";
import { begin, converse } from "@/lib/week/conversation";
import { mealLine, eventLines } from "@/lib/week/cards";
import { profilesAllowed } from "./family";
import { type Config, digest, equals } from "./config";
import { readWeekFocus, resumeAfterLookup } from "./context";
import type { Inbound, Reply } from "./messages";

type Job = { id: number; lease: string; binding: string; event_key: string; received_at: string };
type Auth = { actor: string; family: string; scopes: string[] };
function access(job: Job, auth: Auth) {
  return { family: auth.family, actor: auth.actor, channel: { job: job.id, claim: job.lease } };
}
const token = (config: Config, source: string, index: number) =>
  "fw:" + index + ":" + digest(config, "week-option", source + "." + index);
const same = (p: Focus, s: { revision: string | null; legacy: string | null }) =>
  p.revision === s.revision && p.legacy === s.legacy;
const message = (text: string): Reply => ({ private: true, personalLookup: true, text });
const stale = message(
  "Diese Auswahl ist nicht mehr aktuell. Schick „Familienwoche“ oder „Einkaufsliste“ für den neuen Stand.",
);
const duplicate = message(
  "Diese Änderung ist schon gespeichert. Mit „Familienwoche“ siehst du den aktuellen Stand.",
);

// Only independent additions commute. Ignore history and other products in
// the cart, but retain stock, receipts, claims, meals and every other input.
// A change to any requested product (even in a different unit) needs review.
function addBasis(config: Config, plan: Planner, edit: Extract<Command, { type: "add" }>) {
  const names = new Set(edit.items.map(item => product(item.name)));
  const relevant = plan.manual.filter(row => names.has(product(row.name)));
  return digest(config, "cart-basis", JSON.stringify({ ...plan, manual: relevant, changes: [] }));
}

function needsSchedule(control: ReturnType<typeof weekControl>, choice?: string, prior?: Focus) {
  if (
    (choice === "undo" || control === "follow") &&
    prior &&
    ["home", "check", "calendar"].includes(prior.view)
  )
    return true;
  if (choice)
    return (
      ["home", "calendar", "tomorrow", "fill", "swap"].includes(choice) ||
      ((prior?.view === "calendar" || prior?.view === "check") && choice.startsWith("offset"))
    );
  return control === "schedule" || (control === "follow" && (prior?.view === "calendar" || prior?.view === "check"));
}

export async function familyPlannerReply(
  db: Db,
  config: Config,
  job: Job,
  auth: Auth,
  msg: Inbound,
  voice = false,
  tool?: WeekTool | RideTool,
  previousProduct?: string,
): Promise<Reply | undefined> {
  if (tool && (msg.command !== "text" || (msg.context && tool.kind !== "groceries"))) return stale;
  const button = msg.command === "button" && msg.button?.startsWith("fw:");
  const share = !tool &&
    msg.command === "text" &&
    /^(?:einkaufsliste teilen|einkaufslink (?:erstellen|sperren|widerrufen)|einkaufsliste nicht mehr teilen)[.!]?$/iu.test(
      msg.text.trim(),
    );
  const importing = !tool && msg.command === "text" && draftRequest(msg.text);
  const correction = !tool && msg.command === "text" && draftCorrection(msg.text);
  const kind =
    tool || importing || share
      ? "direct"
      : correction
        ? "follow"
        : msg.command === "text"
          ? weekControl(msg.text)
          : undefined;
  if (!button && !kind) return;
  if (
    msg.part ||
    msg.forwarded ||
    msg.run ||
    msg.afterFile ||
    !auth.scopes.includes("tasks.read") ||
    !conversationalPilot(job.binding, msg.to) ||
    (!button && !voice && !msg.messageId)
  )
    return button ? stale : undefined;
  if (button && !msg.context) return stale;
  if (
    !button &&
    /(?:nur für mich|nicht teilen|nicht speichern|für mich allein|privat[: ]|nicht in die familie)/iu.test(
      msg.text,
    )
  ) {
    return message(
      "Ich habe nichts mit der Familie geteilt. Mit „Privat: …“ kannst du eine persönliche Notiz speichern.",
    );
  }
  // A list label is navigation, never evidence for individual products.
  // Read the complete message in the dialog and require a signed edit.
  if (kind === "listEdit") return;
  try {
    const { data, error } = await db.rpc("wa_agent_context", {
      job: job.id,
      claim: job.lease,
      reply_to: msg.context ? digest(config, "sent", msg.context) : undefined,
    });
    if (error) throw new Error("Missing context");
    const prior = data ? readWeekFocus(config, job.binding, auth, data) : undefined;
    if (tool && msg.context && (prior?.view !== "shopping" || prior.asOf !== berlinDay(new Date(job.received_at))))
      return stale;
    if (correction && !prior?.draft) return;
    if (kind === "rows") {
      if (prior?.view !== "shopping") return;
      if (prior.asOf !== berlinDay(new Date(job.received_at))) return stale;
      return message("Öffne die nummerierte Einkaufsliste und tippe auf den passenden Artikel. Ich habe nichts abgehakt.");
    }
    if (!importing && !prior && (kind === "follow" || msg.context)) return button ? stale : undefined;
    let choice: string | undefined;
    if (button) {
      if (!prior || !data) return stale;
      choice = prior.choices.find((_, i) => equals(msg.button!, token(config, data.source, i)));
      if (!choice) return stale;
    }
    const offer = button && prior?.proposed;
    if (offer) {
      if (!data || !prior || Date.parse(offer.expires) <= Date.now() ||
          prior.asOf !== berlinDay(new Date(job.received_at))) return stale;
      const latest = await db.rpc("wa_agent_context", { job: job.id, claim: job.lease });
      if (latest.error || latest.data?.source !== data.source) return stale;
      if (choice === "discardEdit") return message("Verworfen. Ich habe nichts geändert.");
      if (choice !== "confirmEdit" || !auth.scopes.includes("tasks.propose")) return stale;
    }
    const confirmRide=button && prior?.pendingRide ? prior.pendingRide : undefined;
    if(confirmRide){
      if(!data || !prior || prior.asOf!==berlinDay(new Date(job.received_at)) ||
        prior.day!==confirmRide.input.day || Date.parse(confirmRide.until)<=Date.now())return stale;
      const latest=await db.rpc("wa_agent_context",{job:job.id,claim:job.lease});
      if(latest.error || latest.data?.source!==data.source)return stale;
      if(choice==="discardRide")return message((await cardCopy("ride",confirmRide.language)).labels.cancelled);
      if(choice!=="confirmRide" || !auth.scopes.includes("tasks.propose"))return stale;
    }
    const credentials = access(job, auth);
    if (share) {
      if (voice) return message("Für einen Gastlink schick „Einkaufsliste teilen“ als Text.");
      if (/sperren|widerrufen|nicht mehr/iu.test(msg.text)) {
        await managePass(db, credentials, "revoke");
        return message("Alle Einkaufslinks eurer Familie sind gesperrt.");
      }
      if (!auth.scopes.includes("tasks.propose"))
        return message("Die Freigabe für Änderungen fehlt. Ich habe keinen Link erstellt.");
      const token = digest(config, "shopping-guest", job.binding + "." + job.event_key);
      const hash = fingerprint(token);
      const today = berlinDay(new Date(job.received_at));
      const through = weekDays(prior?.day ?? today)[6];
      const pass = await managePass(db, credentials, "issue", hash, through);
      if (!pass.active || !pass.expires) return stale;
      const until = new Date(pass.expires).toLocaleString("de-DE", {
        timeZone: "Europe/Berlin",
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      });
      return {
        ...message(
          "Eure Einkaufsliste zum Weitergeben\nhttps://ordilo.de/einkauf#" +
            token +
            "\n\nAlle mit dem Link können bis " +
            until +
            " Uhr offene Produkte sehen und abhaken. Dein vorheriger Link ist ungültig. „Einkaufslink sperren“ schließt alle Gastlinks.",
        ),
        weekPass: hash,
        expires: new Date(Date.now() + 120000).toISOString(),
      };
    }
    const op = "wa:" + job.event_key;
    let snapshot = await readWeek(db, credentials, op);
    if (snapshot.duplicate) return duplicate;
    const independent = offer && offer.edit.type === "add" && offer.addBasis &&
      offer.addBasis === addBasis(config, snapshot.plan, offer.edit);
    if (prior && !same(prior,snapshot) && (button || kind === "follow" || msg.context) && !independent) return stale;
    const today = berlinDay(new Date(job.received_at));
    const ride = tool?.kind==="ridePlan" ? completeRide(tool.input,msg.text,
      prior?.asOf===today && same(prior,snapshot) ? prior.rideQuestion : undefined) : confirmRide?.input;
    if(tool?.kind==="ridePlan" && !ride)return stale;
    if(ride && (!calendarReadEnabled(job.binding) || !profilesAllowed(job.binding, msg.to)))return stale;
    const operation = tool?.kind === "weekPlan" ? tool.input.operation : undefined;
    const school = operation?.action === "school" || (offer && offer.edit.type === "school");
    if (school && (!calendarReadEnabled(job.binding) || !profilesAllowed(job.binding, msg.to))) return stale;
    const planDay = operation?.action === "portions" ? operation.day : operation?.action === "school" ? operation.from : undefined;
    const card = (offer || confirmRide) && prior ? {
      day: prior.day, slot: prior.slot, view: prior.view, offset: 0,
    } : tool ? {
      day: tool.kind === "mealPlan" ? tool.input.day ?? today : planDay ?? ride?.day ?? today,
      slot: tool.kind === "mealPlan" ? tool.input.slot : "Abend" as const,
      view: "home" as const, offset: 0,
    } : begin(importing ? "" : msg.text, today, prior, choice);
    let intent: import("@/lib/week/groceries").Intent | undefined;
    let fileRef: string | undefined;
    if (importing || (prior?.draft && (choice || correction))) {
      const { kitchenImport, draftTurn } = await import("./kitchen");
      const source = importing
        ? await kitchenImport(
            db,
            config,
            { ...auth, job: job.id, claim: job.lease, event: job.event_key, today },
            msg,
          )
        : prior?.draft;
      if (!source) return stale;
      fileRef = source.document;
      if (fileRef) {
        const access = await db.rpc("wa_open_upload", { job: job.id, claim: job.lease, doc: fileRef });
        if (access.error || !access.data) return stale;
      }
      const result = draftTurn(
        source,
        snapshot.plan,
        job.event_key,
        today,
        importing ? "" : msg.text,
        choice,
      );
      if ("intent" in result) intent = result.intent;
      else {
        const scope = { revision: snapshot.revision, legacy: snapshot.legacy };
        const week = focus.parse({
          ...card,
          ...scope,
          draft: result.draft,
          choices: result.choices.map(([, request]) => request),
        });
        return {
          ...message(result.text),
          fileRef,
          weekVersion: { ...scope, profiles: false },
          buttons: result.choices.map(([title], i) => ({ id: token(config, job.event_key, i), title })),
          expires: new Date(Date.now() + 180000).toISOString(),
          refs: { visible: [], more: false, filter: { match: null, from: null, through: null }, week },
        };
      }
    }
    const allowed = calendarReadEnabled(job.binding);
    const planSchedule = offer ? ["fill","day","school"].includes(offer.edit.type) :
      tool ? tool.kind === "mealPlan" || !!planDay : needsSchedule(kind === "direct" ? undefined : kind, choice, prior);
    const calendar = allowed && (!!ride || planSchedule);
    const names =
      !!tool || !!offer || calendar ||
      snapshot.plan.claims.length > 0 ||
      kind === "menu";
    const profiles = names && profilesAllowed(job.binding, msg.to);
    const dataForDay =
      choice === "tomorrow" ? new Date(Date.parse(card.day) + 86400000).toISOString().slice(0, 10) : card.day;
    const events = calendar
      ? await schedule(db, auth.family, dataForDay, profiles)
      : { members: profiles ? await participants(db, auth.family) : [], events: [] };
    const context = { ...events, start: card.day, today, actor: auth.actor, id: job.event_key,
      modelForListEdits: !button && !tool && !intent };
    const rideResult = ride ? await resolveRide(snapshot.plan,context,ride,
      confirmRide?.language ?? tool?.language,confirmRide) : undefined;
    if(rideResult)intent=rideResult;
    else if (tool && tool.kind!=="ridePlan") intent = toolIntent(snapshot.plan, context, tool, msg.text, previousProduct);
    const scheduleVersion = calendar ? digest(config, "week-schedule", JSON.stringify(events)) : null;
    if (offer) {
      if (offer.schedule !== scheduleVersion) return stale;
      intent = { view: prior!.view, cmd: offer.edit };
    }
    // Compute the result on a copy. Nothing reaches saveWeek until a fresh,
    // authenticated button matches the exact normalized operation.
    const supplied = tool || offer || confirmRide;
    let out = converse(snapshot.plan, context, supplied ? "" : msg.text, allowed, prior,
      supplied ? undefined : choice, voice, intent, supplied ? card : undefined);
    if (!out) return;
    // The projected rows can change at Berlin midnight even without a write.
    // Never re-interpret an old checkout against today's list.
    if (
      out.action === "buy" &&
      prior?.view === "shopping" &&
      (prior.asOf !== today || !same(prior, snapshot))
    )
      return stale;
    if ((out.changed || rideResult?.pendingRide) && !auth.scopes.includes("tasks.propose"))
      return message("Für Änderungen fehlt die Freigabe. Ich habe nichts gespeichert.");
    if (tool && out.changed) {
      const edit = suggestedEdit.parse(intent?.cmd);
      const review = await describeEdit(snapshot.plan, context, edit, calendar, tool.language);
      const scope = { revision: snapshot.revision, legacy: snapshot.legacy };
      const expires = new Date(Date.now() + 600000).toISOString();
      const week = focus.parse({ ...card, view: out.card.view, ...scope, asOf: today,
        choices: ["confirmEdit", "discardEdit"], proposed: { edit, expires, schedule: scheduleVersion,
          ...(edit.type === "add" && { addBasis: addBasis(config, snapshot.plan, edit) }) } });
      return { ...message(review.text), expires, weekVersion: { ...scope, profiles },
        calendarRead: calendar || undefined,
        buttons: [review.confirm, review.cancel].map((title, i) => ({ title, id: token(config, job.event_key, i) })),
        refs: { visible: [], more: false, filter: { match: null, from: null, through: null }, week } };
    }
    // The operation key is stable across compare-and-swap attempts, including
    // the initial migration of a legacy shopping list. Never retry a checkout,
    // an undo, an import or a row-relative edit.
    const add = !fileRef && (!button || independent) && !importing && !correction ? out.addition : undefined;
    const basis = add && addBasis(config, snapshot.plan, add);
    let result = snapshot;
    if (out.changed) {
      for (let attempt = 0; ; attempt++) {
        try {
          result = await saveWeek(db, credentials, { ...snapshot, plan: out.plan }, op);
          break;
        } catch (error) {
          if (!(error instanceof Conflict) || !add || attempt >= 4) throw error;
          snapshot = await readWeek(db, credentials, op);
          if (snapshot.duplicate) return duplicate;
          if (basis !== addBasis(config, snapshot.plan, add))
            return message("Eure Liste hat sich bei dieser Auswahl geändert. Ich habe nichts ergänzt. Bitte prüfe die Einkaufsliste.");
          // Recompute history, derived quantities, undo and buttons from the
          // winning plan. Keep the same authenticated actor and operation id.
          out = converse(snapshot.plan, context, "", allowed, undefined, undefined, voice,
            { view: "shopping", cmd: add }, { ...out.card });
          if (!out?.changed) return stale;
        }
      }
    }
    if (result.duplicate) return duplicate;
    const scope = { revision: result.revision, legacy: result.legacy };
    const week = focus.parse({
      ...out.card,
      pendingRide:rideResult?.pendingRide,
      rideQuestion:rideResult?.rideQuestion,
      asOf: today,
      ...scope,
      undo: out.undo,
      choices: out.choices.map(([, request]) => request),
    });
    const interrupted = data && !msg.context && !button && !out.changed && !calendar &&
      out.card.view === "shopping" && !out.choices.some(([, op]) => op.startsWith("take "))
      ? resumeAfterLookup(config, job.binding, auth, data, job.received_at) : undefined;
    let evidence: Pick<Reply, "familyRevision" | "memoryRevision" | "familyMemoryRevision" | "contextRevision"> | undefined;
    if (ride?.stance === "status" && ride.day && ride.person && !rideResult?.rideQuestion && !out.changed && !out.choices.length) {
      const { memoryStore } = await import("./memory");
      // Optional, separately authorized context. If memory is unavailable,
      // return only the verified ride without making a claim about notes.
      const related = await memoryStore(db, config, job, auth).rideEvidence(msg.to, ride.person, ride.day)
        .catch(() => undefined);
      if (related) {
        const { text, ...revisions } = related;
        const { labels } = await cardCopy("ride", tool?.language, auth.actor);
        evidence = revisions;
        out.text += "\n\n" + labels.relatedNotes + "\n" + text;
      }
    }
    const buttons = out.choices.map(([title], i) => ({ id: token(config, job.event_key, i), title }));
    return {
      ...(evidence && { ...evidence, conversational: true }),
      ...message(out.compact || ride ? out.text : linkedText(out.text, out.card.view, out.card.day)),
      fileRef,
      buttons: buttons.length ? buttons : undefined,
      weekVersion: { ...scope, profiles, ...(add && { addition: true as const }) },
      calendarRead: calendar || undefined,
      expires: rideResult?.pendingRide?.until ?? new Date(Date.now() + 180000).toISOString(),
      refs: { visible: [], more: false, filter: { match: null, from: null, through: null }, week, interrupted },
    };
  } catch (error) {
    if (error instanceof Conflict) return stale;
    if (error instanceof WeekError) return message(error.message);
    if (error instanceof z.ZodError)
      return message("Die Angaben sind nicht eindeutig. Bitte prüfe Datum, Menge und Namen.");
    throw error;
  }
}

export async function currentWeek(db: Db, job: Job, auth: Auth, output: Reply & { to: string }) {
  const ref = output.weekVersion;
  if (
    !ref ||
    !output.private ||
    !output.expires ||
    !auth.scopes.includes("tasks.read") ||
    !conversationalPilot(job.binding, output.to) ||
    (ref.profiles && !profilesAllowed(job.binding, output.to))
  )
    return false;
  const snapshot = await readWeek(db, access(job, auth)).catch(() => null);
  if (!snapshot) return false;
  if (snapshot.revision === ref.revision && snapshot.legacy === ref.legacy) return true;
  // A later write must not suppress a successful acknowledgement. No stale
  // cart, button or undo data may leave the outbox. Check the original actor
  // and event against a live, authorized read before sending a plain receipt.
  if (!ref.addition || !auth.scopes.includes("tasks.propose") ||
      !snapshot.plan.manual.some(row => row.by === auth.actor && row.id === job.event_key + "-0")) return false;
  output.text = "Dein Einkauf wurde ergänzt. Die Liste hat sich seitdem geändert. Mit „Einkaufsliste“ siehst du den aktuellen Stand.";
  delete output.buttons;
  delete output.refs;
  return true;
}

export async function weekBriefing(db: Db, job: Job, auth: Auth, to: string, day: string, calendar: boolean) {
  const { plan, revision, legacy } = await readWeek(db, access(job, auth));
  if (!plan.briefings.includes(auth.actor)) return;
  const profiles = calendar && profilesAllowed(job.binding, to);
  const ctx = {
    ...(calendar ? await schedule(db, auth.family, day, profiles) : { members: [], events: [] }),
    today: day,
    start: weekDays(day)[0],
    actor: auth.actor,
    id: job.event_key,
  };
  const lines = plan.meals
    .filter((m) => m.day === day && !m.cooked)
    .map((m) => m.slot + " · " + mealLine(plan, day, m.slot));
  if (calendar) lines.push(...eventLines(plan, ctx, day).filter((l) => l.includes("↳") || l.includes("⚠")));
  lines.push(
    ...reminders(plan, ctx, day, calendar)
      .filter((line) => !line.startsWith("Überschneidung"))
      .slice(0, 3),
  );
  if (!lines.length) return;
  return { text: lines.join("\n").slice(0, 650), weekVersion: { revision, legacy, profiles } };
}
