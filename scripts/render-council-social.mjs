// Liv's gym bag and the shoe from her worksheet, drawn at story resolution.
import { art, data, renderSocial } from "./social-renderer.mjs";

const sheet = data("public/ratgeber/vorlagen/familienrat.webp", "image/webp");
const bag = `<svg class="bag" viewBox="0 0 440 530" fill="none" stroke-linecap="round" stroke-linejoin="round">
 <rect x="51" y="28" width="338" height="46" rx="20" fill="#dec8a0"/>
 <path d="M95 45Q180 54 326 45" stroke="#cbae7e" stroke-width="4"/>
 <path d="M86 402C1 329 160 135 207 52Q217 34 230 53C286 160 432 304 363 426"
  stroke="#193232" stroke-width="12"/>
 <circle cx="220" cy="55" r="31" fill="#97502d"/>
 <circle cx="220" cy="47" r="29" fill="#e46018"/>
 <circle cx="220" cy="47" r="8" fill="#fbe6d6"/>
 <path d="M110 193Q96 152 126 158Q154 167 190 157T249 158T309 158Q344 149 326 193
  C344 228 355 314 371 428Q382 491 315 485Q214 477 117 488Q53 494 68 430Q91 258 110 193Z" fill="#305460"/>
 <path d="M124 201Q107 281 110 322M161 200Q141 233 141 260M280 199Q303 231 300 248M309 203Q350 347 343 403" stroke="#466f77" stroke-width="11"/>
 <path d="M112 187Q222 201 325 187" stroke="#acc9b8" stroke-width="12"/>
 <path d="M115 210Q214 222 317 209M90 457Q212 448 347 458" stroke="#cee2d2" stroke-width="3" stroke-dasharray="6 10"/>
 <g transform="rotate(-8 220 340)">
  <rect x="137" y="268" width="166" height="141" rx="27" fill="#fdf8ee"/>
  <rect x="146" y="277" width="148" height="123" rx="21" stroke="#b9a484" stroke-width="3" stroke-dasharray="5 7"/>
  <g stroke="#305460" stroke-width="6">
   <path d="M165 368L173 318Q194 351 213 308L251 338Q276 340 276 368Z" fill="#fbe6d6"/>
   <path d="M170 357H275M212 329L222 316M224 338L234 325M236 347L246 334"/>
  </g>
 </g>
 <path d="M359 130L391 109M368 155L409 152M350 102L363 78" stroke="#e46018" stroke-width="9"/>
</svg>`;

const mornings = `<figure class="mornings">
  ${bag}
  <div><b>Mittwoch</b>Gleich gefunden.</div>
  <div><b>Freitag</b>Gleich gefunden.</div>
</figure>`;

const slides = [
  [
    "hook",
    `<h1>Der Turnbeutel<br>hängt da.</h1>
    <p>Aber wer hat ans Packen gedacht?</p>
    ${mornings}`,
  ],
  [
    "evening",
    `<h1>„Ist morgen<br>Sport?“</h1>
    <p>Am Dienstag fragt Kim nach. Erst jetzt schaut Jo in den Stundenplan.</p>
    <figure>${art("kalender")}<aside>Mittwoch<b>Sport</b></aside></figure>
    <p>Liv packt den Beutel. Kim hatte die Aufgabe noch im Kopf.</p>`,
  ],
  [
    "evening extra",
    `<h1>„Hilfst du mir<br>beim Knoten?“</h1>
    <p>Am Donnerstag sieht Jo selbst, dass am Freitag auch Sport ist.</p>
    <figure>${bag}<aside>Freitag<b>Auch Sport!</b></aside></figure>
    <p>Liv packt von selbst. Hilfe braucht Liv nur beim Zubinden.</p>`,
  ],
  [
    "thought",
    `<h1>„Donnerstag wollte<br>ich schon wieder<br>fragen.“</h1>
    <p>Kim erzählt im Familienrat, wie der Stundenplan im Kopf mitläuft.</p>
    <blockquote>„Beim Abräumen prüfe ich den Plan. Wenn etwas fehlt, melde ich mich.“<small>Jos Vorschlag für nächste Woche</small></blockquote>
    <p>Welche Frage könnt ihr dann weglassen?</p>`,
  ],
  [
    "download",
    `<h1>Was lief bei<br>euch leichter?</h1>
    <p>Probiert den Familienrat-Rückblick aus. Wählt „Donnerstag“ für Livs Beispiel oder „Unser Fall“ für eure Woche.</p>
    <figure><img class="paper" src="${sheet}" alt="">${art("familie")}</figure>
    <b>Rückblick und PDF ohne Anmeldung</b>`,
  ],
];

const stories = [
  [
    "knot",
    `<h1>„Hilfst du mir<br>beim Knoten?“</h1>
    <figure>${bag}<p>Jo legt die Sachen raus. Liv packt von sich aus und ruft dann Jo.</p></figure>
    <h2>Musste Jo ans Packen erinnern?</h2>`,
  ],
  [
    "answer",
    `<h1>Liv hat selbst<br>dran gedacht.</h1>
    <p>Jo hilft nur beim Knoten. Im Familienrat erzählt Kim später, was niemand gesehen hat.</p>
    <blockquote>„Donnerstag wollte ich schon wieder fragen.“</blockquote>
    <h2>Wähle „Donnerstag“ im<br>Familienrat-Rückblick.</h2>`,
  ],
];

await renderSocial({
  dir: "docs/marketing/familienhelfer-social/19-familienrat",
  theme: "council",
  slides,
  stories,
  topic: "Familienrat",
  series: "Livs Schulwoche",
  tool: "Familienrat-Rückblick",
});
