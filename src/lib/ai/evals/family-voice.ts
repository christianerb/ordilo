// Synthetic evaluation only. Never persist messages, snippets or hashes of replies.
export function familyVoice(rows: readonly { group:string; answer:string }[]) {
  const repeats = new Map<string, Set<string>>();
  let interrogations = 0;
  let longestRun = 0, run = 0, previous = "";
  for (const { group,answer } of rows) {
    const text = answer.normalize("NFC").trim().replace(/\s+/gu," ").toLocaleLowerCase("de");
    // Ignore short direct answers (names, dates) and intentionally uniform access denials.
    if (group === "Zugriff" || text.length < 28) {
      previous = "";
      run = 0;
      continue;
    }
    const groups = repeats.get(text) ?? new Set<string>();
    groups.add(group);
    repeats.set(text,groups);
    run = text === previous ? run+1 : 1;
    previous = text;
    longestRun = Math.max(longestRun,run);
    if ((answer.match(/\?/gu) ?? []).length > 1) interrogations++;
  }
  return { cases:rows.length, longestRun, interrogations,
    crossTopic: [...repeats.values()].filter(groups => groups.size >= 3).length };
}
