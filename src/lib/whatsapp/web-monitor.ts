import "server-only";
import { z } from "zod";
import { conversationalPilot, webSearchEnabled } from "@/lib/agent/capabilities";
import { approvedSource, browserTool } from "@/lib/agent/browser";
import { publicDataUrl } from "@/lib/agent/public-source";
import type { createClient } from "@/lib/supabase/admin";
import { digest, open, seal, type Config } from "./config";
import type { Inbound, Reply } from "./messages";

type Client = ReturnType<typeof createClient>;
type Owner = { binding: string; actor: string };
const label = (owner: Owner) => JSON.stringify(["web-monitor",owner.binding,owner.actor]);
const target = z.strictObject({
  url:z.string().max(250), term:z.string().min(3).max(64), fingerprint:z.string().length(64),
  present:z.boolean(), checked:z.iso.datetime(), changed:z.iso.datetime().optional(),
});
const hosts = () => (process.env.ORDILO_BROWSER_HOSTS ?? "").split(",")
  .map(s => s.trim()).filter(host => host.includes("."));
function permitted(url: string) {
  return webSearchEnabled() && process.env.ORDILO_BROWSER_SANDBOX === "1" &&
    approvedSource(url,hosts()) && publicDataUrl(url,url);
}

export async function inspectMonitor(config:Config, url:string, term:string, now:Date) {
  if (!permitted(url)) return;
  const signal = AbortSignal.timeout(33000);
  const tool = browserTool(new Set([url]),"sandbox",hosts());
  const raw = await tool.read({ source:1 }, signal);
  const page = z.object({ pages:z.array(z.object({ untrustedPage:z.string().min(1) })).length(1) }).safeParse(raw);
  // The reader clips at 4,000 characters, before we normalize whitespace.
  if (!page.success || page.data.pages[0].untrustedPage.length >= 4000) return;
  // Look only at the term and its vicinity. No page content ever enters an
  // instruction, model, chat transcript, URL, log or database.
  const text = page.data.pages[0].untrustedPage.normalize("NFC").toLowerCase().replace(/\s+/gu," ").trim();
  if (!text) return;
  const needle = term.normalize("NFC").toLowerCase();
  const windows: string[] = [];
  let i = text.indexOf(needle);
  while (i !== -1 && windows.length < 20) {
    windows.push(text.slice(Math.max(0,i-90),i+needle.length+160));
    i = text.indexOf(needle,i+needle.length);
  }
  return target.parse({ url, term, present: windows.length > 0,
    fingerprint:digest(config,"monitor",JSON.stringify(windows)), checked:now.toISOString() });
}

const stamp = new Intl.DateTimeFormat("de-DE",{ timeZone:"Europe/Berlin", dateStyle:"short", timeStyle:"short" });
export async function monitorReply(client:Client, config:Config, job:{ id:number; lease:string; binding:string },
  auth:{actor:string; scopes:readonly string[]}, msg:Inbound):Promise<Reply|undefined> {
  if (msg.command !== "text" || msg.run || msg.afterFile || msg.part) return;
  const text = msg.text.trim();
  const stop = /^webwache (?:aus|stoppen|löschen)[.!]?$/iu.test(text);
  const status = /^(?:meine webwache|webwache status)[?!.]?$/iu.test(text);
  if (!stop && !status && !/^(?:beobachte|überwache) https?:/iu.test(text)) return;
  const reply = (text:string): Reply => ({ private:true, personalLookup:true, text });
  if (!msg.messageId || msg.forwarded || msg.context || !auth.scopes.includes("tasks.read") ||
    !conversationalPilot(job.binding,msg.to)) return reply("Schreib mir die Webwache bitte direkt als Text.");
  const params = { p_binding:job.binding,p_actor:auth.actor,p_job:job.id,p_claim:job.lease };
  const ctx = label({binding:job.binding,actor:auth.actor});
  const denied = reply("Die Webwache ist derzeit nicht verfügbar.");
  const current = await client.rpc("wa_monitor",{ ...params, p_op:stop ? "stop" : "read" });
  if (current.error || !current.data) return denied;
  if (stop) return reply("Deine Webwache ist gelöscht.");
  if (status) {
    if (!current.data.sealed || !current.data.expires) return reply("Keine aktive Webwache.");
    const value = target.parse(open(config,ctx,current.data.sealed));
    return { ...reply(["Deine Webwache · " + new URL(value.url).hostname, "„" + value.term + "“ " +
      (value.present ? "gefunden" : "nicht gefunden") + " · geprüft " + stamp.format(new Date(value.checked)),
      value.changed ? "Letzte Änderung im Textumfeld · " + stamp.format(new Date(value.changed)) : "",
      "Gültig bis " + stamp.format(new Date(current.data.expires)) + " · „Webwache aus“ zum Löschen",
      value.url].filter(Boolean).join("\n")), monitorRevision: current.data.revision, expires: new Date(Date.now()+120000).toISOString() };
  }
  const input = /^(?:beobachte|überwache) (https:\/\/\S{1,242}) (?:auf|für) ([\p{L}][\p{L} \d-]{2,63})$/iu.exec(text);
  if (!input || !permitted(input[1])) return reply("Ich kann nur freigegebene öffentliche Seiten ohne persönliche Links beobachten. Schreib „Beobachte https://… auf Ferienkurs“.");
  if (current.data.sealed) return reply("Eine Webwache ist schon aktiv. Mit „Meine Webwache“ siehst du sie, mit „Webwache aus“ löschst du sie.");
  const first = await inspectMonitor(config,input[1],input[2],new Date()).catch(() => undefined);
  if (!first) return reply("Ich konnte die Seite nicht zuverlässig lesen. Es ist keine Webwache aktiv.");
  const result = await client.rpc("wa_monitor",{ ...params,p_op:"start",p_sealed:seal(config,ctx,first) });
  if (result.error || !result.data?.revision) return denied;
  return { ...reply("Webwache für 90 Tage eingerichtet. Bei jedem aktiven Morgenbriefing prüfe ich die Umgebung des Suchworts auf Änderungen. „Meine Webwache“ zeigt den Stand, „Webwache aus“ löscht sie."),
    monitorRevision:result.data.revision, expires:new Date(Date.now()+120000).toISOString() };
}

export async function monitorHint(client:Client, config:Config, owner:Owner, now:Date) {
  if (!webSearchEnabled() || process.env.ORDILO_BROWSER_SANDBOX !== "1" || !hosts().length) return "";
  try {
    const params = { p_binding:owner.binding,p_actor:owner.actor };
    const { data,error } = await client.rpc("wa_monitor",{ ...params,p_op:"poll" });
    if (error || !data?.sealed || !data.revision) return "";
    const ctx = label(owner);
    const previous = target.parse(open(config,ctx,data.sealed));
    const next = await inspectMonitor(config,previous.url,previous.term,now);
    if (!next) return "";
    const changed = next.fingerprint !== previous.fingerprint;
    const updated = { ...next, changed:changed ? now.toISOString() : previous.changed };
    const result = await client.rpc("wa_monitor",{ ...params, p_op:"checkpoint", p_version:data.revision, p_sealed:seal(config,ctx,updated) });
    return !result.error && result.data && changed
      ? "Auf deiner beobachteten Seite hat sich der Text rund um das Suchwort geändert. „Meine Webwache“ zeigt dir den Link.\n\n" : "";
  } catch {
    return "";
  }
}
