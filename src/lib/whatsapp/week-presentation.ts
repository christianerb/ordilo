import type { Reply } from "./messages";

function liveLink(view: string, day: string) {
  const area = (
    {
      home: "woche",
      meals: "woche",
      calendar: "woche",
      shopping: "einkauf",
      stock: "vorrat",
      cookbook: "kochbuch",
      money: "vorrat",
    } as Record<string, string>
  )[view];
  if (!area) return "";
  return (
    "\n\nLive öffnen · https://ordilo.de/aufgaben?tab=woche&bereich=" +
    area +
    "&datum=" +
    day +
    (view === "shopping" ? "\nFür Gäste schreib „Einkaufsliste teilen“." : "")
  );
}

export function linkedText(text: string, view: string, day: string) {
  const suffix = liveLink(view, day);
  return text.length + suffix.length <= 1024 ? text + suffix : text;
}

// Only remove our own footer, never arbitrary URLs from household content.
// Keep the original reply unchanged for the interactive text fallback.
export function forSpeech(reply: Reply): Reply {
  const week = reply.refs?.week;
  if (
    !reply.weekVersion ||
    !week ||
    week.draft ||
    week.undo ||
    reply.weekPass ||
    !["shopping", "meals", "step", "recipe"].includes(week.view)
  )
    return reply;
  const suffix = liveLink(week.view, week.day);
  let text = suffix && reply.text.endsWith(suffix) ? reply.text.slice(0, -suffix.length) : reply.text;
  if (week.choices.some((choice) => choice.startsWith("offset ") && Number(choice.slice(7)) > week.offset))
    text += " Sag „Lies weiter“ für den nächsten Teil.";
  return { ...reply, text, buttons: undefined };
}
