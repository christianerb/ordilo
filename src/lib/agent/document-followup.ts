// A caption is data, never an action, a memory command, or a calendar request.
export function documentCaption(input: unknown) {
  if (typeof input !== "string") return;
  const text = input.trim();
  if (/^(?:privat\s*:|(?:bitte )?nicht (?:ablegen|speichern|teilen)\b)/iu.test(text)) return { skip: true as const };
  if (text.length > 500 || !/^(?:wer|was|wann|wo|wohin|wieviel|wie|warum|welche[rsnm]?|bis wann|ab wann|muss ich|sollen wir|gibt es|steht)\s+[^?\r\n]+\?$/iu.test(text)) return;
  return { question: text };
}

// Only try the immediately preceding file reference for a standalone short
// question. If there is none, let the normal conversation handle it.
export function documentFollowup(input: string) {
  return /^(?:und )?(?:bis wann(?: genau| ist (?:es|das) fällig| muss ich (?:zahlen|überweisen|das abgeben))?|wann (?:genau|geht (?:es|das) los|fängt (?:es|das) an|ist (?:es|das) fällig)|um wie viel uhr|wo (?:genau|ist das|findet das statt)|wie viel(?: ist das| muss ich (?:zahlen|überweisen))?|was (?:kostet das|soll ich mitbringen|muss ich mitbringen|steht da|ist die frist)|welche frist|wer (?:ist der absender|hat das geschickt))[?!.]*$/iu.test(input.trim());
}
