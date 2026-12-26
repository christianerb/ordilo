import "server-only";
import { z } from "zod";
import { conversationalPilot, webSearchEnabled } from "@/lib/agent/capabilities";
import { berlinDay, nextBerlinMidnight } from "@/lib/berlin-date";
import type { createClient } from "@/lib/supabase/admin";
import type { Inbound, Reply } from "./messages";

// Approximate city centres. Never send text, an address or a user's location.
const cities: Record<string, [number, number]> = {
  Aachen:[50.776,6.084], Augsburg:[48.37,10.898], Berlin:[52.52,13.405], Bielefeld:[52.02,8.53],
  Bochum:[51.48,7.22], Bonn:[50.737,7.099], Braunschweig:[52.27,10.52], Bremen:[53.08,8.802],
  Chemnitz:[50.83,12.92], Dortmund:[51.514,7.466], Dresden:[51.05,13.74], Duisburg:[51.43,6.76],
  Düsseldorf:[51.227,6.773], Erfurt:[50.98,11.03], Essen:[51.456,7.012], "Frankfurt am Main":[50.11,8.68],
  "Freiburg im Breisgau":[47.996,7.85], Hamburg:[53.551,9.994], Hannover:[52.376,9.732], Heidelberg:[49.41,8.69],
  Innsbruck:[47.27,11.39], Karlsruhe:[49.006,8.403], Kassel:[51.31,9.49], Kiel:[54.32,10.13],
  Köln:[50.938,6.96], Leipzig:[51.34,12.375], Lübeck:[53.87,10.69], Magdeburg:[52.13,11.63],
  Mainz:[49.999,8.27], Mannheim:[49.49,8.47], München:[48.137,11.576], Münster:[51.96,7.63],
  Nürnberg:[49.45,11.077], Potsdam:[52.4,13.06], Regensburg:[49.015,12.098], Rostock:[54.09,12.14],
  Saarbrücken:[49.24,6.99], Salzburg:[47.8,13.04], Stuttgart:[48.775,9.182], Trier:[49.75,6.64],
  Ulm:[48.4,9.99], Wien:[48.208,16.373], Wiesbaden:[50.08,8.24], Wuppertal:[51.26,7.15],
  Würzburg:[49.79,9.94], Zürich:[47.38,8.54], Basel:[47.56,7.59], Bern:[46.95,7.45],
};
const key = (s: string) => s.toLowerCase().replaceAll("ä","ae").replaceAll("ö","oe").replaceAll("ü","ue").replaceAll("ß","ss");
const town = (s: string) => Object.keys(cities).find(name => key(name) === key(s));
const weather = z.object({ daily: z.object({
  time: z.iso.date().array(), temperature_2m_max: z.number().array(), temperature_2m_min: z.number().array(),
  precipitation_probability_max: z.number().min(0).max(100).array(), weather_code: z.number().int().array(),
}) });
const routing = z.object({ code: z.literal("Ok"), routes: z.array(z.object({
  duration: z.number().positive(), distance: z.number().positive(),
})).min(1) });
const weatherOrigin = () => process.env.ORDILO_OPEN_METEO_KEY
  ? "https://customer-api.open-meteo.com" : process.env.ORDILO_OPEN_METEO_DEMO === "1" ? "https://api.open-meteo.com" : undefined;

export function placeIntent(input: string) {
  const clean = input.trim().toLowerCase().replace(/[?!.]+$/u,"").replace(/\s+/g," ");
  const forecast = /^(?:(?:wie wird|wie ist) (?:das )?)?wetter(?: (heute|morgen|übermorgen))? in (.+?)(?: (heute|morgen|übermorgen))?$/u.exec(clean);
  if (forecast) return { kind: "forecast" as const, city: town(forecast[2]),
    day: forecast[1] && forecast[3] ? undefined : forecast[1] ?? forecast[3] ?? "heute" };
  const drive = /^(?:fahrzeit|fahrtdauer|wie (?:lange|lang|weit) (?:fahre ich|fahren wir|brauche ich|brauchen wir)(?: mit dem auto)?) von (.+?) nach (.+?)(?: mit dem auto)?$/u.exec(clean);
  if (drive) return { kind: "drive" as const, from: town(drive[1]), to: town(drive[2]) };
}

async function get(url: URL) {
  const result = await fetch(url, { signal: AbortSignal.timeout(4500), redirect: "error", cache: "no-store" });
  if (!result.ok) throw Error("Provider unavailable");
  return result.json();
}

async function forecast(city: string, day: string, now: number) {
  const origin = weatherOrigin();
  if (!origin) return "Der Wetterdienst ist hier noch nicht eingerichtet.";
  const url = new URL("/v1/forecast", origin);
  const [lat,lon] = cities[city];
  url.search = new URLSearchParams({ latitude: String(lat), longitude: String(lon),
    daily: "temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code",
    timezone: "Europe/Berlin", forecast_days: "3" }).toString();
  if (process.env.ORDILO_OPEN_METEO_KEY) url.searchParams.set("apikey",process.env.ORDILO_OPEN_METEO_KEY);
  const { daily } = weather.parse(await get(url));
  const next = nextBerlinMidnight(now);
  const target = day === "heute" ? now : day === "morgen" ? next : nextBerlinMidnight(next);
  const i = daily.time.indexOf(berlinDay(new Date(target)));
  const low = daily.temperature_2m_min[i], high = daily.temperature_2m_max[i];
  const rain = daily.precipitation_probability_max[i], code = daily.weather_code[i];
  if ([low,high,rain,code].some(n => !Number.isFinite(n)) || low > high) throw Error("Missing day");
  const hint = code >= 95 ? "Gewitter möglich." : [56,57,66,67].includes(code) ? "Glatteis möglich." :
    code >= 71 && code <= 77 || [85,86].includes(code) ? "Schnee möglich." :
    rain >= 60 ? "Nimm lieber eine Regenjacke mit." : "";
  return city + " " + day + " · " + Math.round(low) + " bis " + Math.round(high) + " °C, " + Math.round(rain) +
    " % Niederschlagswahrscheinlichkeit." + (hint ? " " + hint : "") + "\nQuelle · Open-Meteo";
}

async function drive(from: string, to: string) {
  const origin = process.env.ORDILO_OSRM_ORIGIN;
  if (!origin || !origin.startsWith("https://") || new URL(origin).origin !== origin)
    return "Die Fahrzeitberechnung ist hier noch nicht eingerichtet.";
  const point = (city: string) => cities[city][1] + "," + cities[city][0];
  const url = new URL("/route/v1/driving/" + point(from) + ";" + point(to) + "?overview=false&steps=false", origin);
  const [route] = routing.parse(await get(url)).routes;
  const minutes = Math.ceil(route.duration / 60);
  const duration = minutes < 60 ? minutes + " Min." : Math.floor(minutes / 60) + " Std. " + minutes % 60 + " Min.";
  return from + " → " + to + " · ca. " + duration + " mit dem Auto, rund " + Math.round(route.distance / 1000) +
    " km. Zwischen den Stadtzentren, ohne aktuellen Verkehr.\nRoute · OSRM, © OpenStreetMap-Mitwirkende";
}

type Client = ReturnType<typeof createClient>;
type Job = { id: number; lease: string; binding: string | null };
export async function placesAllowed(client: Client, job: Job, to: string) {
  if (!job.binding || !webSearchEnabled() || !conversationalPilot(job.binding, to)) return false;
  const { data, error } = await client.rpc("wa_memory_read", { job: job.id, claim: job.lease });
  return !error && Boolean(data);
}

export async function placesReply(client: Client, job: Job, msg: Inbound, scopes: readonly string[]): Promise<Reply | undefined> {
  if (msg.command !== "text" || msg.run || msg.part || msg.afterFile || msg.context) return;
  const intent = placeIntent(msg.text);
  if (!intent) return;
  const info = (text: string): Reply => ({ private: true, personalLookup: true, text });
  if (!msg.messageId || msg.forwarded || !scopes.includes("tasks.read") || !await placesAllowed(client,job,msg.to))
    return info("Schreib mir die Frage bitte direkt und prüfe deine Freigaben in Ordilo.");
  const started = Date.now();
  const answer = (text: string): Reply => ({ ...info(text), placeLookup: true,
    expires: new Date(Math.min(started+300000,nextBerlinMidnight(started))).toISOString() });
  try {
    if (intent.kind === "forecast") {
      if (!intent.city || !intent.day) return info("Bitte nenne eine unterstützte Stadt und einen Tag, etwa „Wetter morgen in Köln“. Ich verarbeite hier keine Privatadressen.");
      return answer(await forecast(intent.city, intent.day, started));
    }
    if (!intent.from || !intent.to || intent.from === intent.to)
      return info("Ich brauche zwei verschiedene unterstützte Städte, etwa „Fahrzeit von Köln nach Bonn“. Privatadressen lasse ich weg.");
    return answer(await drive(intent.from, intent.to));
  } catch {
    return info("Der Dienst liefert gerade keine zuverlässigen Daten. Bitte versuch es später noch einmal.");
  }
}
