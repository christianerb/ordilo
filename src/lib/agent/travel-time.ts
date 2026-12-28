import { berlinDay } from "@/lib/berlin-date";

const clock = /^(?:[01]?\d|2[0-3]):[0-5]\d$/;
const numbers = (
  "null eins zwei drei vier fünf sechs sieben acht neun zehn elf zwölf dreizehn vierzehn fünfzehn " +
  "sechzehn siebzehn achtzehn neunzehn zwanzig"
).split(" ");
const parseNumber = (word: string) => (/^[1-9]\d?$/u.test(word) ? Number(word) : numbers.indexOf(word));
function minutes(value: string) {
  if (!clock.test(value)) return;
  const [h, m] = value.split(":").map(Number);
  return h * 60 + m;
}
function time(value: number) {
  return String(Math.floor(value / 60)).padStart(2, "0") + ":" + String(value % 60).padStart(2, "0") + " Uhr";
}

// A spoken time can refer back to a known departure, never establish a new one.
function sameDeparture(value: string, departure: number) {
  if (clock.test(value)) return minutes(value) === departure;
  const match = /^(fünf|zehn|viertel) (vor|nach) ([a-zäöüß]+)$/u.exec(value);
  if (!match) return false;
  const hour = parseNumber(match[3]);
  const offset = match[1] === "viertel" ? 15 : parseNumber(match[1]);
  return (
    hour >= 1 && hour <= 12 && departure % 720 === (hour * 60 + (match[2] === "vor" ? -offset : offset)) % 720
  );
}

function check(lines: string[], question: string) {
  let start: number | undefined, departure: number | undefined, walk: number | undefined;
  let arrivalPlace: string | undefined, walkFrom: string | undefined;
  let transport: string | undefined,
    destination: string | undefined,
    minimum = false;
  for (const line of lines) {
    const train =
      /^(?:der|die|unser|unsere) (zug|bus|fähre|bahn) (?:geht|fährt) um ([\d:]+)(?: uhr)?(?: ab)?$/u.exec(
        line,
      );
    if (train && !transport) {
      transport = train[1];
      departure = minutes(train[2]);
      continue;
    }
    const arrival =
      /^wir sind um ([\d:]+)(?: uhr)? (?:am (bahnhof|bahnsteig)|an der (haltestelle)|da)$/u.exec(line);
    if (arrival && start === undefined) {
      arrivalPlace = arrival[2] ?? arrival[3];
      start = minutes(arrival[1]);
      if (start === undefined) return;
      continue;
    }
    const duration =
      /^(?:wir brauchen(?: zu fuß)?|(?:vom (bahnsteig|bahnhof)|von der (haltestelle)) sind es) (mindestens )?([\da-zäöüß]+) minuten(?: zu fuß)? (?:bis )?zum (gleis|steg|bus|bahnsteig)$/u.exec(
        line,
      );
    if (!duration || walk !== undefined) return;
    walkFrom = duration[1] ?? duration[2];
    walk = parseNumber(duration[4]);
    minimum = !!duration[3];
    destination = duration[5];
  }
  if (departure === undefined || walk === undefined || walk < 1) return;
  if (
    transport === "fähre"
      ? destination !== "steg"
      : transport === "bus"
        ? destination !== "bus"
        : destination !== "gleis" && destination !== "bahnsteig"
  )
    return;
  const leave =
    /^wenn wir um ([\d:]+)(?: uhr)? losgehen,? (?:passt das(?: doch)?(?: locker)?(?:,? oder)?|schaffen wir das(?: noch)?)$/u.exec(
      question,
    );
  const take = /^dann nehmen wir (?:den|die) (zug|bus|fähre|bahn) um (.+?)(?: uhr)?,? (?:ja|oder)$/u.exec(
    question,
  );
  if (leave && start === undefined) start = minutes(leave[1]);
  else if (take) {
    if (take[1] !== transport || !sameDeparture(take[2], departure)) return;
  } else if (!/^(?:passt das(?: noch)?|schaffen wir das(?: noch)?)$/u.test(question)) return;
  if (start === undefined || departure < start || departure - start > 180 || start + walk >= 1440) return;
  const gap = departure - start - walk;
  if (walkFrom && arrivalPlace !== walkFrom) {
    // At the station does not mean on the platform. Only state a conditional
    // lower bound if even an instantaneous transfer would miss departure.
    if (arrivalPlace === "bahnhof" && walkFrom === "bahnsteig" && gap < 0)
      return (
        "Selbst wenn ihr um " +
        time(start) +
        " schon am Bahnsteig wärt, kämt ihr frühestens um " +
        time(start + walk) +
        " an. Das ist zu spät."
      );
    return;
  }
  const arrival = (minimum ? "frühestens " : "") + "um " + time(start + walk);
  const count = Math.abs(gap);
  const delta = count === 1 ? "eine Minute" : (count <= 12 ? numbers[count] : count) + " Minuten";
  if (gap < 0)
    return "Nein, ihr wärt " + arrival + " da, " + (minimum ? "mindestens " : "") + delta + " zu spät.";
  if (gap === 0)
    return "Das wird zu knapp. Ihr wärt " + arrival + " da und hättet keine Zeit zum Einsteigen.";
  return (
    "Ihr wärt " +
    arrival +
    " da. Bis zur Abfahrt " +
    (gap === 1 ? "bleibt " : "bleiben ") +
    (minimum ? "höchstens " : "") +
    delta +
    "."
  );
}

// Only complete, adjacent statements by the user count. Avoid inferring a
// route from unrelated mentions, an assistant's guess or an overnight trip.
export function travelTime(text: string, recent: { text: string; at: string }[], received: string) {
  if (text.length > 600 || !text.trim().endsWith("?")) return;
  const parts = (value: string) => value.toLowerCase().trim().replace(/\s+/gu, " ").split(/\.\s+/u);
  const lines = parts(text);
  const question = lines.pop()!.slice(0, -1).trim();
  if (lines.length >= 2) {
    const current = check(lines, question);
    if (current) return current;
  }
  for (const turn of recent.slice(-3).reverse()) {
    if (turn.text.length >= 600 || berlinDay(new Date(turn.at)) !== berlinDay(new Date(received))) return;
    lines.unshift(...parts(turn.text).map((s) => s.replace(/\.$/u, "")));
    if (lines.length > 3) return;
    if (lines.length >= 2) {
      const answer = check(lines, question);
      if (answer) return answer;
    }
  }
}
