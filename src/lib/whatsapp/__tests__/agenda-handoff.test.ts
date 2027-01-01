// @vitest-environment node
import { randomBytes, randomUUID } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import { inspectHandoff, currentHandoff } from "../agenda-handoff";
import { buttonDecision, requestButtons, transferButton } from "../partner";
import type { Backend } from "../job";
import type { FamilyRequest } from "@/lib/agent/family-requests";

function fixture() {
  vi.useFakeTimers().setSystemTime(new Date("2026-03-16T08:00:00Z"));
  const binding = randomUUID(), recipient = randomUUID(), phone = "49123456789";
  const config = { number: phone, phoneId: "123", access: "", verify: "", version: "v27.0",
    secret: "", key: randomBytes(32).toString("hex") };
  const members = ["Emil", "Kaya", "Alma", "Nico"].map((name, i) =>
    ({ name, birthdate:null, id:randomUUID(), linked_user_id:i ? randomUUID() : null }));
  const auth = { actor:members[1].linked_user_id!, family:randomUUID(), scopes:["tasks.read","tasks.propose"] };
  const graph = { actor:auth.actor, members, edges:[] };
  const event = { id:randomUUID(), title:"Generalprobe Emil", starts_on:"2026-03-17", ends_on:"2026-03-17",
    starts_time:"12:00:00", ends_time:"14:00:00", responsible_member_id:members[1].id, created_by:auth.actor,
    recurrence:"none", document_id:null, location:"Aula", all_day:false };
  const rows = [event];
  let days: string[] = [];
  const query = {
    select() { days = []; return this; },
    eq(column:string, value:string) { if (column === "starts_on") days = [value]; return this; },
    in(column:string, values:string[]) { if (column === "starts_on") days = values; return this; },
    limit: () => ({ data: rows.filter(row => days.includes(row.starts_on)) }),
    maybeSingle: () => ({ data:event }),
  };
  const db = { from:()=>query } as unknown as Backend;
  const check = (text:string) => inspectHandoff(db, config, binding, phone, auth, graph, text, members[2].id, new Date().toISOString());
  return { binding, recipient, rows, members, auth, event, check, config, db, phone };
}

afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

it("requires a matching occurrence and a live responsible adult", async () => {
  const { event, check, rows, members } = fixture();
  expect(await check("Kannst du morgen den Kuchen mitbringen?")).toBeUndefined();
  expect((await check("Übernimmst du Emil morgen?"))?.link?.id).toBe(event.id);
  rows.push({...event, id:randomUUID(), title:"Emil Theater"});
  expect((await check("Übernimmst du Emil morgen?"))?.link).toBeUndefined();
  event.responsible_member_id = members[3].id;
  expect((await check("Übernimmst du morgen die Generalprobe Emil?"))?.problem).toContain("Nico");
});

it.each(["übermorgen oder morgen", "kommenden Dienstag"])(
  "asks for one day only when the calendar has a matching subject or title: %s", async dates => {
    const { check, rows } = fixture();
    expect(await check(`Kannst du ${dates} einkaufen?`)).toBeUndefined();
    const text = `Kannst du ${dates} die Generalprobe Emil übernehmen?`;
    expect(await check(text)).toEqual({ problem: expect.stringContaining("einzelnen Tag") });
    rows[0].starts_on = rows[0].ends_on = "2026-03-19";
    expect(await check(text)).toBeUndefined();
  },
);

it("binds a calendar transfer to the unchanged date, sender and recipient, and a fresh second tap", async () => {
  const { config, binding, recipient, auth, event, members, check, db, phone } = fixture();
  const link = (await check("Übernimmst du Emil morgen?"))!.link!;
  const target = { actor:members[2].linked_user_id!, member:members[2].id };
  const current = () => currentHandoff(db, config, recipient, phone, { ...auth, actor:target.actor }, link);
  const item: FamilyRequest = { id:"12345678", text:"Übernimmst du Emil morgen?", handoff:link,
    created:new Date().toISOString(), from:{actor:auth.actor,member:members[1].id}, to:target };
  const decide = (id:string, key=recipient) => buttonDecision(config, key, {version:1,notes:[],requests:[item]}, target.actor, id);
  expect(await current()).toEqual(event);
  const token = transferButton(config, recipient, item, Date.now()+1000).id;
  expect(decide(requestButtons(config, recipient, item)[0].id)?.op).not.toBe("confirmHandoff");
  expect(decide(token)?.op).toBe("confirmHandoff");
  expect(decide(token,binding)).toBeUndefined();
  expect(decide(token+"x")).toBeUndefined();
  event.location = "Raum 2";
  expect(await current()).toBeUndefined();
  vi.advanceTimersByTime(1100);
  expect(decide(token)).toBeUndefined();
});
