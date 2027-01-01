import { expect, it } from "vitest";
import { editMemory, memoryCommand, type Memory } from "../memory";
import { savedText } from "../task-copy";
import { day, received } from "@/lib/ai/evals/agent-dialog";

const empty: Memory = { version: 1, notes: [] };
const edit = (text: string, memory = empty) => editMemory(memory, memoryCommand(text)!);

it("stores only explicit notes, deduplicates and removes by full value", () => {
  expect(memoryCommand("Die Schulmappe ist im Flur")).toBeUndefined();
  expect(memoryCommand("Erinnere mich morgen um 8 Uhr")).toBeUndefined();
  const first = edit("Merk dir: Mappe im Flur.").next!;
  expect(edit("Bitte merke dir mappe im flur", first).next).toBeUndefined();
  expect(edit("Vergiss Mappe", first).next).toBeUndefined();
  expect(edit("Vergiss Mappe im Flur", first).next).toEqual(empty);
  expect(edit("Vergiss alles", first).next).toBeUndefined();
  expect(edit("Merk dir mehr", { ...first, notes: Array.from({ length: 200 }, (_,i) => String(i)) }).next).toBeUndefined();
});

it.each(["PIN 1234", "mein Passwort", "a".repeat(161), ""])("declines unsafe or invalid notes", note => {
  expect(edit("Merk dir: " + note).next).toBeUndefined();
});

it("applies explicit preferences to confirmations without changing titles", () => {
  const prefs = edit("Antworte kurz", edit("Bitte ohne Emojis").next!).next!;
  const task = { ...day[0], title: "🌻 Blumen", status: "done" as const };
  expect(savedText(task, received, prefs)).toBe("„🌻 Blumen“ ist abgehakt.");
  expect(savedText(task, received, edit("Mit Emojis", prefs).next!)).toContain("✅");
});

it("recalls only matching explicit notes and never changes them on lookup", () => {
  const current = { ...empty, notes: ["Hanna hat montags Schwimmen.", "Hanna braucht eine Badekappe.", "Hannah hat frei."] };
  expect(edit("Was hast du dir über Hanna gemerkt?", current).text).toBe(
    "Das habe ich mir dazu gemerkt\n• Hanna hat montags Schwimmen.\n• Hanna braucht eine Badekappe.");
  const answer = edit("Suche in meinen Notizen nach Schwimmen Hanna!", current);
  expect(answer.text).toContain(current.notes[0]);
  expect(answer.text).not.toContain(current.notes[1]);
  expect(answer.next).toBeUndefined();
  expect(memoryCommand("Was weißt du über Paris?")).toBeUndefined();
  expect(edit("Was steht in meinen Notizen über die Schule?", current).text).toContain("nichts");
  expect(edit("Was weißt du über mich?", current).text).toContain("Hannah hat frei.");
  expect(edit("Was weißt du über uns?", current).text).toContain("Hannah hat frei.");
  expect(edit("Was hast du dir über uns gemerkt?", current).text).toContain("Hannah hat frei.");
});

it("retains old notes and preferences and replaces only a complete match", () => {
  const full = { ...empty, short: true, notes: Array.from({ length: 200 }, (_,i) => "Kiste "+i) };
  expect(edit("Merk dir: Kiste neu", { ...full, notes: full.notes.slice(0,5) }).next?.notes).toHaveLength(6);
  expect(edit("Ändere Notiz „Kiste“ in „Flur“",full).next).toBeUndefined();
  expect(edit("Ändere Notiz „Kiste 1“ in „Kiste 2“",full).next).toBeUndefined();
  expect(edit("Ändere Notiz „Kiste 1“ in „PIN 1234“",full).next).toBeUndefined();
  const next = edit("Ändere Notiz „Kiste 1“ in „Flur“",full).next!;
  expect(next.short).toBe(true);
  expect(next.notes[1]).toBe("Flur");
  expect(next.notes[10]).toBe("Kiste 10");
  expect(full.notes[1]).toBe("Kiste 1");
});

it("strips a polite prefix before the note delimiter, preserving literal note text", () => {
  expect(memoryCommand("Merke dir bitte: Rucksack im Flur")).toEqual({kind:"add",note:"Rucksack im Flur"});
  expect(memoryCommand("Merk dir: Bitte anrufen")).toEqual({kind:"add",note:"Bitte anrufen"});
  expect(memoryCommand("Vergiss Bitte: anrufen")).toEqual({kind:"remove",note:"Bitte: anrufen"});
});

it("accepts a terse response request before an explicit note but never infers deletion", () => {
  expect(memoryCommand("Antwort bitte kurz. Merk dir: Der Hund heißt Keks.")).toEqual({kind:"add",note:"Der Hund heißt Keks."});
  expect(memoryCommand("Antwort bitte kurz. Vergiss alles")).toBeUndefined();
});

it("pages through all 200 long notes without truncating entries", () => {
  const notes = Array.from({length:200}, (_,i)=>String(i).padEnd(160,"x"));
  const seen:string[]=[];
  for (let i=1;i<=20;i++) {
    const {text} = edit(i===1 ? "Zeige meine Notizen" : "Notizen Seite "+i,{...empty,notes});
    expect(text.length).toBeLessThan(3900);
    seen.push(...text.split("\n").filter(line=>line.startsWith("• ")).map(line=>line.slice(2)));
    if (!text.includes("Weiter mit")) break;
  }
  expect(seen).toEqual(notes);
  expect(edit("Notizen Seite 99",{...empty,notes}).text).toContain("endet");
});

it("reserves private commands without trapping unrelated compound nouns",()=>{
  expect(memoryCommand("Vergiss die Privatversicherung liegt im Ordner")?.kind).toBe("remove");
  expect(memoryCommand("Welche Privatschule besucht Bo?")?.kind).not.toBe("privateNotes");
  for (const text of ["My private notes about travel", "Keep this private.", "Mein privater Eintrag", "Merk dir als private Notiz: Test","Privatnotiz: Test","Merk dir das bitte im Privaten","Privat: Test"]) {
    expect(memoryCommand(text)?.kind).toBe("privateNotes");
  }
});
