// @vitest-environment node
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { expect, it } from "vitest";

// These modules choose conversation actions. Technical parsers and executors
// are deliberately separate. Keep exceptions exact, narrow and reviewable.
const routers = [
  "agent/initiative-preferences", "agent/initiative-decision", "agent/coordination",
  "agent/assistant", "agent/turn", "agent/run", "agent/loop", "agent/conversation",
  "agent/dialogue-review", "agent/rotation", "agent/matching-days", "agent/family-intent", "agent/family-reference",
  "agent/family-selectors", "agent/voice", "agent/briefing", "agent/first-step",
  ...readdirSync("src/lib/whatsapp").filter(name => /^(?:dialog-.+|advisor(?:-.+)?)\.ts$/.test(name))
    .map(name => "whatsapp/" + name.slice(0, -3)),
  "whatsapp/agenda-handoff", "whatsapp/shared-evidence", "whatsapp/spoken-request", "whatsapp/family-notes", "whatsapp/proactive", "whatsapp/proactive-schedule",
  "whatsapp/recent-upload", "whatsapp/upload-calendar", "whatsapp/documents", "agent/document-followup", "agent/upload-excerpts",
  "whatsapp/routing", "whatsapp/voice-note", "whatsapp/inbox", "whatsapp/private-requests",
  "whatsapp/holidays", "agent/school-holidays", "whatsapp/dialog", "whatsapp/worker", "whatsapp/family-planner",
];
const reviewed: Record<string, string[]> = {
  // Bind an extracted subject to the speaker's own words, never to an intent label.
  "agent/initiative-preferences": ["current.includes(subject)"],
  "agent/turn": [
    // Use the previous locale for a value with no letters. Reject unsafe generated text.
    String.raw`/\p{L}/u.test(input.current)`,
    String.raw`/[\p{Cc}]|https?:|www\./iu.test(text)`,
  ],
  // Legacy filing protocol, archive fallback without a recent upload and
  // explicit local plan. None of these can select an earlier attachment.
  "whatsapp/documents": [
    "/^(leg(e)? (das|es) (mal )?(an|ab)|speicher(e)? (das|es))[.!]?$/i.test(msg.text)",
    String.raw`/\b(dokument|datei|brief|pdf|schreiben|darin|da drin)\b/iu.test(msg.text)`,
    String.raw`/^(wer|was|wieso|wann|wo|wie|bis|ab|welch|steht|ist|gibt)|\?$/iu.test(msg.text)`,
    "/brief|dokument/iu.test(msg.text)",
  ],
  // Local caption privacy and single-line validation before consent.
  "agent/document-followup": [
    String.raw`text.normalize("NFKC").replace(/\p{Cf}/gu, "").toLowerCase()`,
    String.raw`/[\r\n]|[?？]./u.test(text)`,
  ],
  "whatsapp/dialog-turn": [
    // Reject typed decisions on legacy or quoted cards. No write permission.
    "/^(ja|ok|nein|abbrechen|bestätigen)[.!]?$/i.test(msg.text)",
  ],
  "whatsapp/dialog-pilot": [
    "/^(?:bitte )?(?:rückgängig|mach das rückgängig|undo)[.!]?$/iu.test(msg.text)",
  ],
  "whatsapp/dialog-answers": [
    // Verbatim excerpt and venue checks bind a tool output to its source.
    "msg.text.includes(excerpt)", "msg.text.toLowerCase()", "query.includes(venue)",
  ],
  "whatsapp/family-planner": [
    // Explicit guest-link protocol and privacy veto.
    "/^(?:einkaufsliste teilen|einkaufslink (?:erstellen|sperren|widerrufen)|einkaufsliste nicht mehr teilen)[.!]?$/iu.test(\n      msg.text.trim(),\n    )",
    "/(?:nur für mich|nicht teilen|nicht speichern|für mich allein|privat[: ]|nicht in die familie)/iu.test(\n      msg.text,\n    )",
    "/sperren|widerrufen|nicht mehr/iu.test(msg.text)",
  ],
  // Legacy local revocations only. No enabling, status or time parsing.
  "whatsapp/proactive-schedule": [
    String.raw`/^(?:morgenbriefing|tagesbriefing|tägliches briefing)\s+(?:aus|deaktivieren|stopp(?:en)?)[.!]?$/iu.test(text)`,
    String.raw`/^(?:wochenbriefing|wochenüberblick|wöchentliches briefing)\s+(?:aus|deaktivieren|stopp(?:en)?)[.!]?$/iu.test(text)`,
    String.raw`/^(?:hinweise|tageshinweise|familienhinweise)\s+(?:aus|deaktivieren)[.!]?$/iu.test(text)`,
  ],
  "whatsapp/routing": [
    // Explicit, local protocol and account controls.
    "/^(hilfe|support)[?!.]?$/i.test(msg.text)",
    'msg.text.trim().toLowerCase()==="gedächtnis einrichten"',
    "msg.text.trim().toLowerCase()",
    "/^(?:meine freigaben|was darfst du|berechtigungen)[?!.]?$/iu.test(msg.text)",
    "/^offene aufgaben[?!.]?$/i.test(msg.text)",
  ],
};

function matches(source: string) {
  const file = ts.createSourceFile("module.ts",source,ts.ScriptTarget.Latest,true);
  const names = new Set(["current","text","utterance","message","raw","prompt"]);
  const found: string[] = [];
  function input(n: ts.Node): boolean {
    if (ts.isIdentifier(n)) return names.has(n.text);
    if (ts.isPropertyAccessExpression(n))
      return n.name.text === "current" || (n.name.text === "text" && ["msg","input","message","inbound"].includes(n.expression.getText(file)));
    if (ts.isElementAccessExpression(n) && ts.isStringLiteral(n.argumentExpression))
      return ["text","current"].includes(n.argumentExpression.text);
    if (ts.isParenthesizedExpression(n) || ts.isNonNullExpression(n) || ts.isAsExpression(n)) return input(n.expression);
    if (ts.isCallExpression(n)) {
      if (ts.isPropertyAccessExpression(n.expression)) return input(n.expression.expression);
      return ["key","clean","normalize","String"].includes(n.expression.getText(file)) && n.arguments.some(input);
    }
    return false;
  }
  function visit(n: ts.Node) {
    if (ts.isVariableDeclaration(n) && n.initializer) {
      if (ts.isIdentifier(n.name) && input(n.initializer)) names.add(n.name.text);
      if (ts.isObjectBindingPattern(n.name)) for (const binding of n.name.elements) {
        if (ts.isIdentifier(binding.name) && ["current","text"].includes(binding.propertyName?.getText(file) ?? binding.name.text))
          names.add(binding.name.text);
      }
    }
    if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression)) {
      const method = n.expression.name.text;
      const receiver = n.expression.expression;
      const inspecting = ["match","matchAll","startsWith","endsWith","includes","search","indexOf",
        "toLowerCase","toLocaleLowerCase","toUpperCase","toLocaleUpperCase"].includes(method) && input(receiver);
      const comparing = ["test","exec","has","includes","indexOf"].includes(method) && n.arguments.some(input);
      if (inspecting || comparing) found.push(n.getText(file));
    }
    if (ts.isBinaryExpression(n) && ["===","!==","==","!="].includes(n.operatorToken.getText(file))) {
      const literal = (x: ts.Node) => ts.isStringLiteralLike(x) && x.text.length > 0;
      if ((input(n.left) && literal(n.right)) || (input(n.right) && literal(n.left))) found.push(n.getText(file));
    }
    if (ts.isSwitchStatement(n) && input(n.expression)) found.push(n.expression.getText(file));
    ts.forEachChild(n,visit);
  }
  visit(file);
  return found;
}

it.each(routers)("does not match individual utterances in %s", path => {
  const reviewedHere = [...(reviewed[path] ?? [])];
  const unexpected = matches(readFileSync(join("src/lib",path+".ts"),"utf8")).filter(expression => {
    const index = reviewedHere.indexOf(expression);
    if (index < 0) return true;
    reviewedHere.splice(index,1);
    return false;
  });
  expect({ unexpected, obsolete:reviewedHere }).toEqual({ unexpected:[], obsolete:[] });
});

it("detects aliases, imported patterns, word lists and literal comparisons in several scripts", () => {
  for (const fixture of [
    'const a = msg.text.trim(); if (/^doch/.test(a)) change()',
    'const {current:value} = input; if (phrases.has(value)) answer()',
    'const value = normalize(input.current); if (value === "明日") reply()',
    'if (text?.startsWith("merci")) react()',
    'if (catalog.includes(msg["text"])) respond()',
    'switch (current) { case "да": apply(); }',
    'const a = msg.text; if (classifier.exec(a)) act()',
  ]) expect(matches(fixture),fixture).not.toEqual([]);
  expect(matches('if (intent.kind === "read" && scopes.includes("tasks.read") && text.length < 99) read()')).toEqual([]);
});

it("keeps retired entry points out of runtime modules", () => {
  const retired = /\b(?:ORDILO_SEMANTIC_TURNS|localFamilyRead|routineContinuation|namedRoutineTime|routineTimeRequest|uncertainProfile|aboutName|profileQuestion|familyQuestion|quickRequest|stepRequest|locationAnchor|collectivePlacement|acceptsOffer|briefingRequest|calendarConfirmation|parseProactiveCommand|birthdayAside|holidayIntent)\b/;
  for (const tree of ["src/lib/agent","src/lib/whatsapp","src/lib/week","src/app/api/whatsapp"]) {
    for (const name of readdirSync(tree,{recursive:true,encoding:"utf8"})) {
      if (!name.endsWith(".ts") || name.includes("__tests__") || name.endsWith(".test.ts")) continue;
      const source = readFileSync(join(tree,name),"utf8");
      expect(source.match(retired)?.[0],name).toBeUndefined();
      if (tree === "src/lib/week" && name === "talk.ts")
        expect(source).not.toMatch(/\b(?:function|const)\s+candidate\b/);
    }
  }
});
