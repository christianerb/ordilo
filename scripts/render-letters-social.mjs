// Render only the draft carousel and stories for the school letter check.
import { art, data, renderSocial } from "./social-renderer.mjs";

const paper = data("public/ratgeber/vorlagen/elternbriefe.webp", "image/webp");
const poll = `<figure class="poll">
    <small>Lesefest in der Aula</small>
    <div>Wir kommen</div>
    <div class="choice">Wir kommen nicht</div>
  </figure>`;
const slides = [
  [
    "cover",
    `<h1><span>Gelesen.</span><br>Auch abgesagt?</h1>
     <p>Freitag ist Lesefest. Du hast Spätdienst.<br>Ihr könnt diesmal nicht kommen.</p>
     <figure>${art("schulbrief")}
       <aside>Elternbrief<b>Gelesen</b></aside>
       <aside>Umfrage<b>Offen</b></aside>
     </figure>`,
  ],
  [
    "dates",
    `<h1>Das Fest ist erst<br>am Freitag.</h1>
     <p>Die Schule braucht eure Antwort schon am Dienstag.</p>
     <figure>
       <div><b>Di, 19.</b><small>Januar 2027</small><strong>Bis 18 Uhr</strong>Umfrage endet</div>
       <div><b>Fr, 22.</b><small>Januar 2027</small><strong>15 bis 17 Uhr</strong>Lesefest</div>
     </figure>
     <p>Auch eine Absage zählt.</p>`,
  ],
  [
    "reply",
    `<h1>Die Antwort<br>fehlt noch.</h1>
     <p>„Gelesen“ heißt hier nur, dass der Brief ankam. Öffne die Umfrage.</p>
     ${poll}
     <p>Schick die Absage ab und prüfe, ob die App sie anzeigt.</p>`,
  ],
  [
    "remind",
    `<h1>Du musst<br>gleich los?</h1>
     ${art("erinnerung")}
     <p>Noch Zeit bis zur Frist? Schreib im verbundenen WhatsApp-Chat an Ordilo.</p>
     <blockquote>„Erinnere mich in 30 Minuten an den Elternbrief.“</blockquote>
     <p>Prüfe die Uhrzeit und tippe auf „Ja, erinner mich“. Die Absage schickst du selbst an die Schule.</p>`,
  ],
  [
    "download",
    `<h1>Was muss bei<br>euch zurück?</h1>
     <p>Wähle im Elternbrief-Check, was ansteht. Druck deine Liste aus oder nutze das Arbeitsheft für drei Briefe.</p>
     <figure><img class="paper" src="${paper}" alt="">${art("kalender")}</figure>
     <b>Kostenlos und ohne Anmeldung</b>`,
  ],
];
const stories = [
  [
    "quiz",
    `<h1>Lesefest am<br>Freitag.</h1>
     <p>Ihr könnt nicht kommen. Du hast auf „Gelesen“ getippt. Im Brief gibt es auch eine Umfrage zur Teilnahme.</p>
     <figure>${art("schulbrief")}</figure>
     <h2>Weiß die Schule jetzt,<br>dass ihr fehlt?</h2>`,
  ],
  [
    "reply",
    `<h1>Nein. Die Absage<br>ist noch offen.</h1>
     <p>In diesem Beispiel endet die Umfrage am Dienstag um 18 Uhr.</p>
     ${poll}
     <p>Absenden und nachsehen, ob die App die Antwort anzeigt.</p>
     <h2>Was steht in eurem Brief?</h2>`,
  ],
];

await renderSocial({
  dir: "docs/marketing/familienhelfer-social/17-elternbriefe",
  theme: "letters",
  slides,
  stories,
  topic: "Elternpost",
  series: "Lesefest",
  tool: "Elternbrief-Check",
});
