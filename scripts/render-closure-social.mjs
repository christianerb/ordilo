// Social drafts for the fictional August week in the family calendar.
import { art, data, renderSocial } from "./social-renderer.mjs";

const paper = data("public/ratgeber/vorlagen/schliesstage.webp", "image/webp");
function clock(hour, minute, label) {
  const ticks = Array.from(
    { length: 12 },
    (_, i) =>
      `<path transform="rotate(${30 * i})" d="M0 -83v${i % 3 ? 6 : 11}"/>`,
  ).join("");
  return `<div class="clock">
  <svg viewBox="-100 -100 200 200" width="158" height="158">
   <circle r="98" fill="#305460"/>
   <circle r="90" fill="#fdfcfa"/>
   <g stroke="#305460" stroke-width="5" stroke-linecap="round">
     ${ticks}
     <path transform="rotate(${hour * 30 + minute / 2})" stroke-width="10" d="M0 0V-44"/>
     <path transform="rotate(${minute * 6})" stroke-width="7" d="M0 0V-66"/>
   </g>
   <circle r="9" fill="#e46018"/>
  </svg>
  <div><b>${hour}:${minute}</b>${label}</div>
 </div>`;
}
const clocks = `<figure>${clock(6, 30, "Sam muss los")}${clock(7, 15, "Jo kommt")}</figure>`;
const journey = `<figure class="journey">
 <div><b>6:30</b>Abfahrt</div><div><b>7:00</b>Dienststart</div><div><b>7:15</b>Jo kommt</div>
 </figure>`;
const slides = [
  [
    "start",
    `<h1>„Mittwoch<br>kann ich.“</h1>
 <p>Die Kita ist zu. Sam hat Frühdienst.<br>Reicht Jos Zusage?</p>
 <div class="pair">${art("erinnerung")}${clocks}</div>`,
  ],
  [
    "morning",
    `<h1><strong>45</strong> Minuten<br>fehlen.</h1>
 <p>Sam fährt 30 Minuten zur Arbeit. Jo kommt 15 Minuten nach Dienstbeginn.</p>
 ${journey}
 <p>Rechne beide Wege mit. Sam braucht von 6:30 bis 14:30 Uhr Betreuung.</p>`,
  ],
  [
    "ask",
    `<h1>Kann Jo<br>früher da sein?</h1>
 <blockquote>„Könntest du am 4. August schon um 6:20 Uhr kommen? Dann haben wir zehn Minuten für die Übergabe.“</blockquote>
 <p>Jo muss erst nachsehen. Sam notiert gleich den Rückruf.</p>
 <figure class="memo"><b>4. Juni · 12 Uhr</b>Jo anrufen, falls die Antwort fehlt.</figure>`,
  ],
  [
    "friday",
    `<h1>Freitag fehlen<br>20 Minuten.</h1>
 <p>Opa kann bis 14:10 Uhr bleiben. Sam ist erst um 14:30 Uhr zurück.</p>
 <figure class="promise">
 <div>„Opa, bleibst du bis 14:45 Uhr?“</div>
 <div>„Ja, das klappt.“</div>
 <b><s>14:10</s> <span>14:45</span></b>
 </figure>
 <p>Jetzt hat Sam 15 Minuten Reserve. Mittwoch bleibt offen.</p>`,
  ],
  [
    "download",
    `<h1>Wann braucht<br>ihr Hilfe?</h1>
 <p>Wähle im Planer „Meine Woche“. Trag eure Zeiten ein und hake nur ab, was fest zugesagt ist.</p>
 <figure><img class="paper" src="${paper}" alt="">${art("kalender")}</figure>
 <b>Planer und PDF ohne Anmeldung</b>`,
  ],
];
const stories = [
  [
    "quiz",
    `<h1>„Mittwoch<br>kann ich.“</h1>
 <p>Die Kita ist zu. Sams Dienst beginnt um 7&nbsp;Uhr. Jo kann ab 7:15&nbsp;Uhr übernehmen.</p>
 ${clocks}
 <h2>Wie lange fehlt Betreuung?</h2>`,
  ],
  [
    "morning",
    `<h1><strong>45</strong> Minuten.</h1>
 <p>Sam muss um 6:30 Uhr los. Die halbe Stunde für den Hinweg zählt mit.</p>
 ${journey}
 <p>„Jo, kommst du um 6:20&nbsp;Uhr? Dann haben wir zehn Minuten zur Übergabe.“</p>
 <h2>Probier „Sams Woche“ aus.</h2>`,
  ],
];
await renderSocial({
  dir: "docs/marketing/familienhelfer-social/18-schliesstage",
  theme: "closure",
  slides,
  stories,
  topic: "Kita geschlossen",
  series: "Sams Woche",
  tool: "Schließtage planen",
});
