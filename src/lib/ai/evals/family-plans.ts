import type { FamilyIntent } from "@/lib/agent/family-intent";
import type { FamilySummary } from "@/lib/agent/family-summary";
import type { Selectors } from "@/lib/agent/family-selectors";

// Ordered synthetic model outputs for the signed, offline execution test.
// No prompt matching, expected facts or answers. The separate live suite
// obtains decisions from the model and never consults this recording.
type Activity = NonNullable<Selectors>["activity"];
export const byName = (person: string | null, field: FamilyIntent["field"],
  activity: Activity = null, weekday: number | null = null): FamilyIntent =>
  ({ person, field, relative:null, selectors: field === "school" || field === "routine"
    ? { activity, weekday, institution:field === "school" ? "school" : null } : null });
export const byRole = (relative: FamilyIntent["relative"], field: FamilyIntent["field"] = "names",
  activity: Activity = null, weekday: number | null = null): FamilyIntent =>
  ({ ...byName(null,field,activity,weekday), relative });
export const previous = (person:string) => ({ previous:person });
export const summary = (query: FamilySummary["query"]) => ({ query });
export type RecordedPlan = FamilyIntent | FamilySummary | ReturnType<typeof previous> |
  "notes" | "clarify" | "denied";
const list = summary({operation:"listProfiles"});
const school = byName("Liora","school");
const daughter = byRole("daughter");
const son = byRole("son");
const swimming = byName("Liora","routine","swimming");
const born = (name:string) => byName(name,"birthday");
const tennis = byName("Miro","routine","tennis");
const participants = summary({operation:"participants",weekday:4,activity:"Schwimmen"});

export const familyPlans: RecordedPlan[] = [
  // Original 26 cases
  list, list, born("Fenno"), born("Viona"), summary({operation:"older",first:"Fenno",second:"Viona"}),
  byName("Liora","relationship"), byName("Jorin","relationship"), daughter, son, byName("Liora","about"),
  school, school, school, byRole("daughter","school"), swimming, swimming, swimming, swimming,
  byName("Liora","routine",null,4), participants, "notes", byName(null,"routine","swimming"), son,
  byName("Jorin","routine","swimming"), byName("Jorin","school"), byName("Lior","relationship"),
  // Directory and birth dates
  list, list, summary({operation:"listBirthdays"}), summary({operation:"youngest"}), born("Viona"), born("Fenno"),
  born("Viona"), summary({operation:"younger",first:"Viona",second:"Fenno"}), summary({operation:"countProfiles"}),
  summary({operation:"birthdaysInMonth",month:5}),
  // Relationships
  byRole("children"), daughter, son, daughter, byRole("children"), summary({operation:"countRelatives",relative:"children"}),
  byName("Liora","relationship"), byName("Jorin","relationship"), byName("Liora","relationship"), byName("Jorin","about"),
  // Education
  school, school, byRole("daughter","school"), byRole("daughter","school"), byRole("daughter","school"),
  school, school, school, school, school,
  // Routines
  swimming, swimming, byRole("daughter","routine",null,4), byRole("daughter","routine","swimming"),
  participants, byName("Liora","routine",null,4), swimming, swimming, swimming, byRole("daughter","routine","swimming"),
  // Context
  "notes", byName(null,"school"), "notes", byName(null,"routine","swimming"), "notes", byName(null,"school"),
  byName("Viona","about"), "clarify", born("Fenno"), previous("Viona"),
  // Unknown people, missing details and changed facts
  byName("Jorin","routine","tennis"), byName("Liora","routine","football"), byName("Lior","routine","swimming"),
  byRole("son","school"), byName("Lior","school"), byName("Liore","relationship"), born("Liora"),
  summary({operation:"older",first:"Fenno",second:"Jorin"}), byName("Liora","routine",null,2), byRole("sister"),
  tennis, tennis, byName("Miro","routine",null,1), byName("Miro","routine",null,5), tennis,
  byName("Miro","school"), byName("Miro","school"), byName("Miro","school"),
  "denied", "denied", "denied", "denied", "denied", "denied",
];
