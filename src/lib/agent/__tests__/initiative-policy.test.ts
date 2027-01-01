import { describe, expect, it } from "vitest";
import { advisorAction, changeAdvisor, pruneSettings, validAdvisorRequest, type AdvisorRequest } from "../initiative-preferences";
import { editMemory, mergeMemory, splitMemory } from "../memory";

const day = "2028-02-28";
const req = (operation: AdvisorRequest["operation"], patch: Partial<AdvisorRequest> = {}): AdvisorRequest =>
  ({ operation, permission: "explicit", source: null, date: null, subject: null, ...patch });
const base = changeAdvisor(undefined, req("briefing"), "es", day)!.next!;
const subject = "renovar la inscripción";

describe("confirmed initiative settings", () => {
  it("cannot mix a delivery mode with a topic, date or source grant in the model schema", () => {
    expect(advisorAction.safeParse(req("timely")).success).toBe(true);
    for (const patch of [{ subject }, { date: day }, { source: "tasks" as const }]) {
      expect(advisorAction.safeParse(req("timely", patch)).success).toBe(false);
    }
    expect(advisorAction.safeParse(req("pause")).success).toBe(false);
    expect(advisorAction.safeParse(req("goal", { subject })).success).toBe(true);
  });

  it("only starts on explicit opt-in and never assumes a data source", () => {
    expect(changeAdvisor(undefined, req("allow", { source: "tasks" }), "en", day)).toBeUndefined();
    expect(base).toMatchObject({ language: "es", level: "briefing", tasks: false, calendar: false, documents: false });
    expect(changeAdvisor(base, req("allow", { source: "calendar" }), "de", day)?.next)
      .toEqual({ ...base, calendar: true });
    expect(base.calendar).toBe(false);
    expect(changeAdvisor(base, req("timely"), "fr", day)?.next).toEqual({ ...base, level: "timely", language: "fr" });
    expect(changeAdvisor(base, req("off"), "en", day)?.next).toBeUndefined();
  });

  it("rejects inferred, sensitive, unrelated or ambiguous subjects and inconsistent scopes", () => {
    for (const request of [
      req("goal", { subject, permission: "uncertain" }), req("goal", { subject, permission: "sensitive" }),
      req("goal", { subject: "https://example.org" }), req("allow"), req("block", { subject, source: "tasks" }),
      req("goal", { subject: "otra cosa" }), req("goal", { subject: "nova" }), req("pause"),
      req("off", { source: "documents" }), req("timely", { date: day }),
    ]) expect(validAdvisorRequest(request, subject + " https://example.org")).toBe(false);
    expect(validAdvisorRequest(req("goal", { subject }), "Quiero " + subject)).toBe(true);
    expect(changeAdvisor(base, req("pause", { date: "2028-02-27" }), "en", day)).toBeUndefined();
    expect(changeAdvisor(base, req("goal", { subject, date: "2030-01-01" }), "en", day)).toBeUndefined();
  });

  it("expires open loops, respects inclusive pauses, and closes exactly one goal", () => {
    const follow = changeAdvisor(base, req("followUp", { subject }), "es", day)!;
    expect(follow).toMatchObject({ review: "2028-02-29", expires: "2028-03-13" });
    expect(changeAdvisor(follow.next, req("followUp", { subject }), "es", day)).toBeUndefined();
    const paused = changeAdvisor(follow.next, req("pause", { subject, date: day }), "es", day)!.next!;
    expect(pruneSettings(paused, day).pauses).toHaveLength(1);
    expect(pruneSettings(paused, "2028-02-29").pauses).toEqual([]);
    expect(pruneSettings(paused, "2028-03-14").items).toEqual([]);
    const multiple = changeAdvisor(paused, req("goal", { subject: "renovar la licencia" }), "es", day)!.next!;
    expect(changeAdvisor(multiple, req("close", { subject: "renovar" }), "es", day)).toBeUndefined();
    expect(changeAdvisor(multiple, req("close", { subject }), "es", day)?.next?.items).toHaveLength(1);
  });

  it("keeps every setting private across split, merge, suspension and erase", () => {
    const advisor = changeAdvisor(base, req("prioritize", { subject }), "es", day)!.next!;
    const memory = { version: 1 as const, notes: ["Team"], advisor };
    const { personal, shared } = splitMemory(memory);
    expect(JSON.stringify(shared)).not.toContain(subject);
    expect(mergeMemory(personal, shared).advisor).toEqual(advisor);
    const stopped = editMemory(memory, { kind: "initiative", enabled: false }).next!;
    expect(stopped.advisor).toMatchObject({ suspended: true, priority: [subject] });
    expect(editMemory(stopped, { kind: "initiative", enabled: true }).next!.advisor?.suspended).toBe(true);
    expect(editMemory(memory, { kind: "clearFamilyNotes" }).next?.advisor).toEqual(advisor);
  });
});
