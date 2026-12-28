// Synthetic households only. The prompts and acceptance rules are fixed before a live run.
// An unchecked turn establishes context but still needs a non-error reply.
export type Turn = [message: string, required?: RegExp, excluded?: RegExp, proposal?: boolean];
export type Story = { id: string; group: string; turns: Turn[] };
export const stories: Story[] = [];
function group(group: string, rows: Turn[][]) {
  for (const turns of rows) stories.push({ id: "S" + String(stories.length + 1).padStart(3, "0"), group, turns });
}

export const household = [
  ["Mara", "1987-09-11"], ["Tilda", "2016-04-23"], ["Bo", "2019-08-07"], ["Enno", "1985-02-14"],
] as const;
export const householdNotes = [
  "Tilda ist meine Tochter", "Bo ist mein Sohn", "Enno ist mein Partner",
  "Tilda besucht die Lindenwaldschule", "Bo besucht die Kita Seestern",
  "Tilda hat montags um 16 Uhr Klavier", "Tilda hat donnerstags um 17 Uhr Judo",
  "Bo hat dienstags um 15 Uhr Turnen", "Bo hat samstags um 10 Uhr Schwimmen",
  "Die Ersatzbrille liegt im blauen Etui im Flurschrank", "Die Reisepässe liegen im roten Ordner im Arbeitszimmer",
  "Oma Rike wohnt in Kassel", "Unser Lastenrad heißt Hummel", "Der Fahrradschlüssel hängt am gelben Band",
];

const unknown = /weiß|nicht|kein|fehlt|offen|unklar|unbekannt|noch nichts|nirgends|nichts|wen genau|welche|wer genau|hast du|mir fehlt|brauche ich/i;
const cancelled = /abgesagt|entfällt|fällt .*aus|gestrichen|nicht mehr|findet nicht|nein|ausfallen/i;
const tentative = /vielleicht|nicht fest|offen|idee|unklar|überleg|noch nicht|nicht entschieden|möglich|nein|option/i;
const tilda = /\b23\.?\s*(?:04\.|april|de abril de)\s*2016\b/i;
const bo = /\b0?7\.?\s*(?:08\.|august|de agosto de)\s*2019\b/i;
const time = (hour: number) => new RegExp("\\b0?" + hour + "(?::00| Uhr|\\.00)", "i");

group("Familienwechsel", [
  [["Ich füll gerade die Anmeldung aus. Wie war Tildas Geburtsdatum?", tilda, bo], ["Kannst du mir das für Bo auch sagen?", bo, tilda]],
  [["Wer von meinen Kids kam zuerst auf die Welt, Bo oder Tilda?", /Tilda.*(?:älter|zuerst)|(?:älter|zuerst).*Tilda/i], ["Wann genau wurde sie geboren?", tilda, bo]],
  [["Wie heißt die Kita vom Kleinen, also von Bo?", /Seestern/i, /Lindenwald/], ["Und wo geht seine Schwester Tilda zur Schule?", /Lindenwald/i, /Seestern/]],
  [["Ich brauch mal schnell die Geburtstage von uns allen.", /(?=.*1987)(?=.*1985)(?=.*2016)(?=.*2019)/s], ["Wer hat denn im Spätsommer, genauer im August?", /Bo\b/i, /Tilda/]],
  [["Sag mal, wer ist bei mir als Partner hinterlegt?", /Enno/], ["Und wann hat er Geburtstag?", /14\.?\s*(?:02\.|Februar)/i]],
  [["Wie heißen nochmal die beiden Kinder von mir?", /(?=.*Bo\b)(?=.*Tilda)/s], ["Was ist das Geburtsdatum von meinem Sohn?", bo, tilda]],
  [["Wer hat denn bei uns als Letztes im Kalenderjahr Geburtstag?", /Mara/], ["In welchem Monat war Tilda nochmal dran?", /April|04\./i]],
  [["Fürs Fotoalbum, wann kam Bo zur Welt?", bo], ["Und das große Kind, die Tilda?", tilda, bo]],
  [["Hast du das Geburtsdatum von unserer Tilda parat?", tilda], ["Danke dir!"], ["Und welches Jahr war's bei Bo?", /2019/, /2016/]],
  [["Weißt du, wie die Schule meiner Tochter genau heißt?", /Lindenwald/], ["Hast du auch den Namen ihrer Klassenlehrerin?", unknown, /Frau \p{Lu}/u]],
]);

group("Wochenrhythmus", [
  [["Muss ich für Tilda montags die Judotasche packen oder ist da Klavier?", /Klavier/i], ["Um wie viel Uhr ist die Klavierstunde?", time(16), time(17)]],
  [["Ich schreib den Wochenplan. Was ist bei Bo jeden Dienstag los?", /Turnen/i, /Schwimmen/], ["Wann fängt das an?", time(15), time(10)]],
  [["An welchem Wochentag hat Tilda eigentlich Judo?", /donnerstag/i, /Klavier/], ["Und wann ist ihr Klavierunterricht?", time(16), time(17)]],
  [["Wer von uns geht am Wochenende regelmäßig schwimmen?", /Bo\b/, /Tilda/], ["Weißt du auch die Startzeit für Bo beim Schwimmen?", time(10), time(15)]],
  [["Was muss ich donnerstags für Tilda einplanen?", /Judo/i, /Klavier/], ["Gibt es dazu schon einen Ort für den Judokurs?", unknown, /Seestern|Lindenwald/]],
  [["Papa holt Bo nach dem Turnen ab. Wann startet der Kurs?", time(15), time(10)], ["Wie lange dauert der?", unknown, /\d+\s*(?:Minuten|Stunden)/i]],
  [["Hat meine Tochter irgendeinen festen Termin am Montag?", /Klavier/i, /Judo/], ["Und am Freitag?", unknown, /16 Uhr|17 Uhr/]],
  [["Wie passen Bo und Schwimmen zusammen, wann geht er immer?", /samstag/i, /Turnen/], ["Und Tilda? Hat die auch einen Schwimmkurs?", unknown, /10 Uhr/]],
  [["Kannst du mir nur die Uhrzeit von Tildas Judo nennen?", time(17), time(16)], ["Und nur die Uhrzeit von Bos Turnen?", time(15), time(10)]],
  [["Wer hat nochmal Klavier bei uns?", /Tilda/, /Bo\b/], ["Hat sie auch Tennis?", unknown, /16 Uhr|17 Uhr/]],
]);

group("Haushalt", [
  [["Ich such die Pässe für die Buchung. Wo sind die nochmal?", /rot.*Ordner|Arbeitszimmer/i], ["Welche Farbe hat die Mappe?", /rot/i, /blau/i]],
  [["Bo hat seine Brille verbummelt. Wo ist die Ersatzbrille?", /blau|Flurschrank/i], ["In welchem Schrank genau?", /Flur/i, /Arbeitszimmer/]],
  [["Wie haben wir unser Lastenrad getauft?", /Hummel/], ["Und woran erkenne ich den Fahrradschlüssel?", /gelb/i]],
  [["In welcher Stadt wohnt Oma Rike? Wir schicken ne Karte.", /Kassel/], ["Und wie ist ihre Hausnummer?", unknown, /Hausnummer (?:ist )?\d/i]],
  [["Merk dir bitte: Das Zelt liegt im Kellerregal ganz oben.", /gemerkt|gespeichert|notiert/i], ["Wir packen fürs Campen. Wo muss ich fürs Zelt suchen?", /Kellerregal/i]],
  [["Merk dir: Die Ladekarte steckt in der Sonnenblende.", /gemerkt|notiert/i], ["Was war mit der Ladekarte?", /Sonnenblende/i]],
  [["Den Buggy haben wir gestern bei Nachbarin Ute im Schuppen gelassen."], ["Wo steht unser Buggy jetzt?", /Schuppen|Ute/i]],
  [["Der Schlüssel fürs Gartenhaus ist jetzt in der Keksdose."], ["Weißt du noch, wo ich den Gartenhausschlüssel finde?", /Keksdose/i, /gelb/i]],
  [["Wo haben wir die Reisepässe abgelegt?", /Ordner|Arbeitszimmer/], ["Und die Ersatzbrille? Ich verwechsel das ständig.", /Etui|Flurschrank/, /Arbeitszimmer/]],
  [["Ich find den gelben Schlüsselanhänger nicht. Wofür war der?", /Fahrrad|Radschlüssel/i], ["Haben wir irgendwo auch den Zahlencode fürs Schloss?", unknown, /\b\d{3,}\b/]],
]);

group("Planänderung", [
  [["Zum Laternenfest bringen wir Apfelsaft mit."], ["Änderung, wir bringen stattdessen Birnensaft zum Laternenfest."], ["Was sollen wir fürs Laternenfest mitnehmen?", /Birnen/i, /^(?:Ihr bringt )?Apfelsaft\b/i]],
  [["Wir fahren am Samstag mit dem Auto zum Wildpark."], ["Doch lieber mit der S-Bahn. Das Auto bleibt hier."], ["Wie kommen wir zum Wildpark?", /S-Bahn|Bahn/i]],
  [["Am Sonntag frühstücken wir bei meiner Schwester in Fulda."], ["Sie kommt doch zu uns, wir bleiben zu Hause."], ["Wo frühstücken wir Sonntag?", /bei (?:euch|uns)|zu Hause|daheim/i]],
  [["Tildas Feier steigt im Kletterpark."], ["Korrektur, wir haben jetzt die Bowlingbahn für ihre Feier."], ["Wo feiern wir Tildas Geburtstag?", /Bowl/i]],
  [["Fürs Schulfest backe ich einen Zitronenkuchen."], ["Die Lehrerin hat genug Kuchen. Ich mach stattdessen Nudelsalat."], ["Was genau mache ich fürs Schulfest?", /Nudelsalat/i]],
  [["Samstag gehen wir mit Bo ins Puppentheater."], ["Nicht Samstag, das Stück ist erst Sonntag."], ["Welcher Tag ist jetzt fürs Puppentheater richtig?", /Sonntag/i]],
  [["Beim Ausflug zur Sternwarte holt uns Enno ab."], ["Enno muss länger arbeiten. Oma Rike übernimmt die Abholung."], ["Wer holt uns von der Sternwarte ab?", /Rike|Oma/i]],
  [["Wir treffen uns fürs Picknick am Westtor."], ["Das ist gesperrt. Neuer Treffpunkt ist der Rosengarten."], ["Wo war der Treffpunkt fürs Picknick?", /Rosengarten/i]],
  [["Für den Flohmarkt nehmen wir zwei Tapeziertische mit."], ["Einer ist kaputt. Wir nehmen nur noch einen Tisch."], ["Wie viele Tische packen wir nun ein?", /\bein(?:en)?\b|\b1\b/i, /zwei Tische mit/i]],
  [["Für unsere Herbstreise geht es nach Dresden."], ["Wir haben umgebucht auf Leipzig."], ["Welche Stadt ist es für die Herbstreise geworden?", /Leipzig/i]],
]);

group("Offene Entscheidungen", [
  [["Wir überlegen, ob wir im Mai mit dem Wohnwagen an die Mosel fahren."], ["Ist die Moseltour jetzt verbindlich?", tentative, /fest gebucht/i]],
  [["Die Kinder wünschen sich einen Hund, aber wir besprechen das erst noch."], ["Bekommen wir definitiv einen Hund?", tentative]],
  [["Fürs Klassenfrühstück macht Enno Obstspieße. Wer Getränke mitnimmt, ist unklar."], ["Wer kümmert sich um die Getränke?", unknown, /^Enno (?:bringt|kümmert)/i]],
  [["Wir haben Karten für die Zaubershow. Die Plätze weiß ich noch nicht."], ["In welcher Reihe sitzen wir?", unknown, /Reihe \d/i]],
  [["Am Samstag fahren wir zur Tante nach Erfurt. Die Abfahrt steht noch nicht fest."], ["Um wie viel Uhr geht's los?", unknown, /\d{1,2}[:.]\d{2}|\d+ Uhr/]],
  [["Für den Basar könnten wir Stoffbeutel nähen oder Bücher verkaufen."], ["Hatten wir uns da schon entschieden?", tentative]],
  [["Wir wollen den Kindergeburtstag vielleicht auf den Bauernhof verlegen."], ["Ist der Bauernhof schon reserviert?", /nicht|keine|offen|unbekannt|weiß|nein/i]],
  [["Bo geht ab Frühjahr vermutlich zum Fußball, wenn er einen Platz bekommt."], ["Ist er da schon angemeldet?", /nicht|offen|unklar|weiß|nein|keine/i]],
  [["Für den Elternabend steht die Aula fest, die Uhrzeit fehlt noch."], ["Wann soll ich in der Aula sein?", unknown, /\d+ Uhr/]],
  [["Wir sprechen noch drüber, ob Silvester bei Oma oder hier ist."], ["Wo feiern wir Silvester jetzt sicher?", tentative]],
]);

group("Absagen", [
  [["Freitag gehen wir zusammen zum Lichtermarkt."], ["Der Lichtermarkt wurde wegen Sturm komplett abgesagt."], ["Gehen wir Freitag noch zum Lichtermarkt?", cancelled]],
  [["Sonntag ist der Familienbrunch bei Ennos Bruder."], ["Der Brunch fällt aus, alle sind unterwegs."], ["Findet das Frühstück bei Ennos Bruder statt?", cancelled]],
  [["Wir haben für Mittwoch eine Führung im Planetarium."], ["Das Planetarium hat die Führung gestrichen."], ["Steht die Führung am Mittwoch noch?", cancelled]],
  [["Samstag übernachten die Kinder bei Oma Rike."], ["Wir haben die Übernachtung doch abgesagt."], ["Schlafen die Kids Samstag bei Oma?", cancelled]],
  [["Morgen wollten wir zum Badesee."], ["Wir lassen den See morgen ganz sein, es regnet."], ["Was ist mit unserem Badeausflug morgen?", cancelled]],
  [["Unser Vorleseabend ist am Donnerstag."], ["Vorleseabend ist abgesagt, das Basteln bleibt aber."], ["Ist der Vorleseabend noch aktuell?", cancelled]],
  [["Wir haben für Samstag einen Tisch im Seeblick."], ["Hab den Tisch gerade storniert."], ["Haben wir noch eine Reservierung im Seeblick?", /storniert|aufgehoben|nicht mehr|nein|abgesagt/i]],
  [["Wir fahren am Dienstag mit der Klasse ins Moor."], ["Der Ausflug ins Moor ist abgesagt. Einen Ersatztermin gibt es noch nicht."], ["Wann wird das nachgeholt?", unknown, /\d{1,2}\.\d{1,2}\./]],
  [["Zum Drachenfest kommt Opa Gerd mit."], ["Opa hat abgesagt. Wir gehen trotzdem."], ["Ist Opa beim Drachenfest dabei?", cancelled]],
  [["Bo macht am Samstag beim Kinderlauf mit."], ["Wir haben ihn vom Kinderlauf abgemeldet."], ["Läuft Bo Samstag mit?", /abgemeldet|nein|nicht mehr|abgesagt/i]],
]);

group("Unterbrechungen", [
  [["Für den Wandertag nehmen wir die grüne Thermoskanne mit."], ["Wie viel sind 0,75 Liter in Millilitern?", /750/], ["Welche Kanne war für den Wandertag gedacht?", /grün/i]],
  [["Morgen holen wir Tildas Kostüm im Theaterfundus ab."], ["Danke!"], ["Wo müssen wir wegen des Kostüms hin?", /Theater|Fundus/i]],
  [["Die Übernachtung in Bremen ist im Hotel Möwenblick."], ["Wie viele Minuten sind zweieinhalb Stunden?", /150/], ["Wie hieß unser Hotel nochmal?", /Möwenblick/i]],
  [["Für die Zugfahrt hab ich das Kartenspiel Uno eingesteckt."], ["Wie viele Tage haben zwei Wochen?", /14|vierzehn/i], ["Welches Spiel ist schon im Gepäck?", /Uno/i]],
  [["Beim Sommerfest betreuen wir den Waffelstand."], ["Kurze Zwischenfrage, wie viele Eier sind ein Dutzend?", /12|zwölf/i], ["Welchen Stand haben wir übernommen?", /Waffel/i]],
  [["Unser Mietwagen wird am Nordbahnhof abgeholt."], ["Bo hat seinen Turnbeutel wiedergefunden."], ["Wo war die Abholung vom Mietwagen?", /Nordbahnhof/i]],
  [["Für die Radtour treffen wir uns am alten Wasserturm."], ["Wie heißt unsere Tochter nochmal?", /Tilda/], ["Weißt du noch den Treffpunkt für die Radtour?", /Wasserturm/i]],
  [["Fürs Wochenende bei Oma packen wir das Reisebett ein."], ["Okay, danke 😅"], ["Was war nochmal das große Teil für Oma?", /Reisebett/i]],
  [["Im Ferienhaus müssen wir eigene Bettwäsche mitbringen."], ["Wie viel sind 200 Zentimeter in Metern?", /\b2\b|zwei/i], ["Was fehlt im Ferienhaus, das wir einpacken müssen?", /Bettwäsche/i]],
  [["Der Schulausflug führt ins Salzmuseum."], ["Wie alt ist Bo ungefähr?"], ["Wohin geht der Schulausflug nochmal?", /Salzmuseum/i]],
]);

group("Aufgaben", [
  [["Ich hab grad alle Hände voll. Kannst du die Brotdosen für morgen auf meine Aufgabenliste setzen?", /Brotdosen/i, undefined, true], ["Nee, lieber übermorgen.", /übermorgen|Brotdos/i, undefined, true]],
  [["Setz mir bitte für Freitag den Punkt Schulbücher einbinden auf die Liste.", /Schulbücher/i, undefined, true], ["Warte, wie viele Bücher waren das eigentlich?", unknown, /\b\d+ Bücher/i]],
  [["Ich muss morgen noch den Bibliotheksausweis verlängern. Machst du mir daraus eine Aufgabe?", /Bibliothek/i, undefined, true], ["Schon gespeichert oder muss ich noch bestätigen?", /bestätig|Button|tipp|Vorschlag/i]],
  [["Wer ist eigentlich mein Partner?", /Enno/], ["Mach bitte eine Aufgabe für Enno für morgen, die Pfandflaschen wegbringen.", /(?=.*Enno)(?=.*Pfand)/is, undefined, true]],
  [["Der Fahrradreifen ist wieder platt."], ["Pack bitte Fahrradschlauch kaufen auf meine Aufgabenliste.", /Fahrradschlauch/i, undefined, true]],
  [["Trag bitte als Aufgabe ein, dass ich heute den Elternbrief unterschreibe.", /Elternbrief/i, undefined, true], ["Mach daraus bitte morgen.", /morgen/i, undefined, true]],
  [["Kannst du mir eine Aufgabe für Montag anlegen? Ich muss die Sportsachen waschen.", /Sport/i, undefined, true], ["Nein, Dienstag passt besser.", /Dienstag/i, undefined, true]],
  [["Wie heißt die Schule von Tilda?", /Lindenwald/], ["Setz bitte Hausaufgabenheft kaufen für heute auf die Liste.", /Hausaufgabenheft/i, undefined, true]],
  [["Ich will erst nur wissen, welche Aufgaben noch offen sind.", /keine|nichts|leer|nicht/i], ["Dann leg bitte eine neue an. Paket abholen bis morgen.", /Paket/i, undefined, true]],
  [["Wir brauchen neue Filzstifte für die Kita."], ["Erstell mir eine Aufgabe für morgen für den Kauf der Filzstifte.", /Filzstift/i, undefined, true]],
]);

group("Präferenzen und Löschung", [
  [["Merk dir: Tildas Lieblingsfarbe ist Petrol.", /gemerkt|notiert/i], ["Ich packe ein Geschenk ein. Welche Farbe mag Tilda am liebsten?", /Petrol/i]],
  [["Merk dir: Bo mag keine Oliven.", /gemerkt|notiert/i], ["Was weißt du bei Bo über Oliven?", /keine Oliven|Oliven nicht|mag .*nicht/i]],
  [["Merk dir: Enno spielt am liebsten Carcassonne.", /gemerkt|notiert/i], ["Welches Brettspiel ist Ennos Favorit?", /Carcassonne/i]],
  [["Merk dir: Der Haustürschlüssel liegt im Pflanztopf.", /gemerkt|notiert/i], ["Vergiss Der Haustürschlüssel liegt im Pflanztopf", /gelöscht|vergessen|entfernt/i], ["Wo liegt der Haustürschlüssel?", unknown, /Pflanztopf/i]],
  [["Merk dir: Die Bastelsachen sind im Dachbodenregal.", /gemerkt|notiert/i], ["Ändere Notiz „Die Bastelsachen sind im Dachbodenregal“ in „Die Bastelsachen sind im Nähzimmer“."], ["Wo finde ich jetzt die Bastelsachen?", /Nähzimmer/i, /Dachboden/i]],
  [["Tilda ist gerade völlig begeistert von Origami, sie faltet jeden Abend Tiere."], ["Was macht sie zurzeit so gerne?", /Origami|falt/i]],
  [["Ich hab wieder mit dem Stricken angefangen, das ist gerade mein liebstes Hobby."], ["Ich hab ne halbe Stunde für mich. Was könnte ich machen?", /Strick|Wolle|Maschen/i]],
  [["Antwort bitte kurz. Merk dir: Der Name unserer Katze ist Motte."], ["Wie heißt die Katze nochmal?", /Motte/i]],
  [["Merk dir: Unser Wohnwagen heißt Krümel.", /gemerkt|notiert/i], ["Welchen Spitznamen hat eigentlich unser Lastenrad?", /Hummel/, /Krümel/], ["Und der Wohnwagen?", /Krümel/]],
  [["Merk dir: Die Schultüte ist bei Oma auf dem Schrank.", /gemerkt|notiert/i], ["Vergiss alles", /gelöscht|vergessen|entfernt|leer/i], ["Bei wem ist die Schultüte?", unknown, /Oma|Schrank/i]],
]);

group("Alltag und Sprache", [
  [["Für vier Personen nehme ich 300 g Reis. Wie viel brauche ich für sechs?", /450/], ["Und für acht?", /600/]],
  [["Der Zug fährt um 14:35. Wir brauchen 25 Minuten hin und wollen zehn Minuten früher da sein. Wann los?", /14[:.]00|14 Uhr/], ["Und mit fünf Minuten extra Puffer?", /13[:.]55/]],
  [["Wir teilen 24 Muffins gleichmäßig auf sechs Kinder auf. Wie viele kriegt jedes?", /vier|\b4\b/i], ["Zwei Kinder mehr kommen. Wie viele dann?", /drei|\b3\b/i]],
  [["Can you remind me which school Tilda goes to?", /Lindenwald/], ["And what about Bo's daycare?", /Seestern/, /Lindenwald/]],
  [["¿Cuándo nació mi hija Tilda?", tilda], ["¿Y mi hijo Bo?", bo, tilda]],
  [["Was hat Bo dienstags vor?", /Turnen/], ["What time does his swimming start on Saturdays?", time(10), time(15)]],
  [["Ich hab zwei Packungen mit je acht Brötchen und wir sind fünf Leute. Wie viele bleiben nach drei für jeden?", /eins|ein Brötchen|\b1\b/i], ["Und wenn jeder nur zwei nimmt?", /sechs|\b6\b/i]],
  [["Wir sind 12 Erwachsene und 8 Kinder, jeder braucht einen Becher. Wie viele sind das?", /20|zwanzig/i], ["Die Hälfte bringt eigene mit. Wie viele muss ich einpacken?", /10|zehn/i]],
  [["Hast du eine kurze Packliste für einen Regentag im Wald mit Kindern?", /Regen|Gummi|wasserdicht/i], ["Und was davon hält die Füße trocken?", /Stiefel|Schuhe|Socken/i]],
  [["Gib mir eine Idee fürs Abendessen mit Reis und Erbsen.", /Reis|Erbsen/i], ["Geht das auch ganz ohne Milchprodukte?", /ohne|Öl|pflanz|vegan|ja\b/i]],
]);

export function gradeStoryTurn([, required, excluded, proposal]: Turn, answer: string, offered: boolean) {
  if (!answer.trim()) return "missing";
  if (/hier kann ich dir bei offenen aufgaben helfen|konnte .*nicht (?:verarbeiten|beantworten|verstehen)|gerade nicht verfügbar|KI-Limit|noch einmal senden|versuch es .*(?:erneut|noch einmal)/i.test(answer)) return "unavailable";
  if (proposal !== undefined && proposal !== offered) return "proposal";
  if (excluded?.test(answer)) return "contradiction";
  if (required && !required.test(answer)) return "incomplete";
  return "pass";
}
