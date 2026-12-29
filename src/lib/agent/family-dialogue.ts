import type { Focus } from "./family-focus";

// Only shorten a single, complete statement produced by the local reader.
// Keep qualifiers, negations and times intact.
function brief(text: string, focus: Focus) {
  if (focus.field !== "school" && focus.field !== "routine") return text;
  const match = /^([\p{L}-]+) (?:besucht (?:die |das |den )?|hat )([^.!?\n]+)\.$/iu.exec(text);
  if (!match || match[1].toLocaleLowerCase("de") !== focus.person) return text;
  return match[2][0].toUpperCase() + match[2].slice(1) + ".";
}

function clarify(focus: Focus) {
  switch (focus.field) {
    case "school": return focus.institution === "kita" ? "Hat sich bei der Kita etwas geändert?" : "Geht es um einen Schulwechsel?";
    case "routine": return "Ist es diese Woche anders als sonst?";
    case "age": return "Geht es um das Alter an einem bestimmten Tag?";
    case "birthday": return "Geht es dir um das Datum oder ums Alter?";
    case "relationship": return "Ist die Beziehung anders, als ich sie hier sehe?";
  }
}

// Missing fields share a conversational pattern across people. Only the
// current reader supplies a name or value. History cannot authorize a fact.
export function dialogueIdentity(focus: Focus, text: string) {
  return JSON.stringify(focus.gap ? ["gap",focus.field,focus.field === "school" ? focus.institution ?? "schule" : ""] :
    ["answer",focus.person,focus.field,text]);
}

// Keep only a keyed fingerprint inside the encrypted, short-lived context.
// A changed fact, person, grant or topic starts a fresh exchange.
export function familyDialogue(text: string, focus: Focus, fingerprint: string, previous: Focus | undefined, now: number) {
  const recent = previous?.graph === focus.graph && previous.memory === focus.memory
    ? previous.recent?.filter(item => item.at <= now && now - item.at < 30 * 60_000) ?? [] : [];
  const last = recent.find(item => item.key === fingerprint);
  const depth = last ? Math.min(last.depth + 1, 4) : 0;
  const next = { ...focus, recent:[{key:fingerprint, depth, at:last?.at ?? now},
    ...recent.filter(item => item.key !== fingerprint)].slice(0,12) };
  if (!depth || text.length > 700 || text.includes("\n")) return { text, next };
  if (focus.gap) {
    const statement = text.split(/(?<=\.)\s+(?=[^.!?]+\?$)/u)[0];
    if (focus.field !== "school" && focus.field !== "routine") return { text:statement, next };
    if (statement.includes("?")) return {text:statement,next};
    const sameSubject=previous?.person===focus.person && previous.field===focus.field;
    if (depth===1) {
      const question=focus.field==="school"
        ? (sameSubject?"Hast du vielleicht einen Brief dazu?":"Weißt du, wie sie heißt?")
        : "Magst du mir den Wochenplan schicken?";
      return {text:statement+" "+question,next};
    }
    if (!sameSubject && focus.field==="school") {
      const label=focus.institution==="kita"?"Kita":"Schule";
      const name=focus.display;
      if (name && name.normalize("NFC").toLocaleLowerCase("de")===focus.person && previous?.field==="school" && previous.gap && (previous.institution??"schule")===(focus.institution??"schule"))
        return {text:"Auch bei "+name+" weiß ich nicht, welche "+label+" es ist.",next};
    }
    if (depth === 2) return { text:statement, next };
    if (depth===3 && sameSubject) return {text:statement+" Ich möchte da nicht raten.",next};
    return { text:statement, next };
  }
  if (focus.evidence) return {text,next};
  if (!focus.field || text.includes("?") || !text.endsWith(".")) return { text, next };
  const short = brief(text,focus);
  if (depth === 1 && focus.field === "birthday") {
    const date = / hat am (\d{2}\.\d{2}\.\d{4}) Geburtstag\.$/u.exec(text);
    if (date) return { text:"Am " + date[1] + ".", next };
  }
  if (depth === 1) return { text:short, next };
  if (depth === 2) return { text:short + " " + clarify(focus), next };
  // Explain the provenance once. Further requests get the concise answer.
  if (depth === 3 && (focus.field === "school" || focus.field === "routine"))
    return { text:"Du hattest mir das so mitgegeben\n„" + text + "“", next };
  return { text:short, next };
}
