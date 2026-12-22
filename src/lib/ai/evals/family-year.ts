import type { Turn } from "./family-stories";

// One household, one continuous non-leap year. Every bulk fact is extracted from text.
const objects = [
  "Luftpumpe Schneeschieber Schlittschuhe Rodelseil Streusalz Thermoskanne Wollsocken Handwärmer Skibrillen Heizlüfter Eiskratzer Schneeketten Winterstiefel Schlitten Ohrenschützer",
  "Faschingskostüme Kinderschminke Konfetti Luftschlangen Zauberhut Piratensäbel Glitzerstifte Luftballons Clownsnase Partyhüte Pappbecher Geburtstagskerzen Girlanden Masken Verkleidungskiste",
  "Gartenschere Blumensamen Gießkanne Pflanzschaufel Gartenschlauch Regenmesser Harke Arbeitshandschuhe Pflanztöpfe Unkrautstecher Blumenerde Rasentrimmer Vogelhaus Dünger Gartendraht",
  "Osterkörbe Eierfarben Bastelfilz Wachsmalstifte Klebestifte Tonpapier Wasserfarben Pinsel Malblöcke Knete Bügelperlen Kinderscheren Transparentpapier Klebeband Pfeifenreiniger",
  "Picknickdecke Federballspiel Fahrradhelme Ballpumpe Flickzeug Klingel Fahrradlichter Inbusschlüssel Werkzeugtasche Lupe Fernglas Insektenglas Bollerwagen Seifenblasen Straßenkreide",
  "Schwimmflügel Badekappen Tauchringe Schwimmbrillen Sonnencreme Badelatschen Sandförmchen Strandmuschel Schwimmbretter Wasserpistolen Planschbecken Sonnenschirm Surfschuhe Strandmatte Schnorchel",
  "Reisepässe Kofferanhänger Nackenkissen Reiseföhn Gepäckwaage Reisestecker Kulturbeutel Reiseführer Landkarten Schlafsäcke Isomatten Campingkocher Zeltstangen Heringe Moskitonetz",
  "Turnbeutel Brotdosen Trinkflaschen Lineale Radiergummis Schulhefte Schnellhefter Füller Tintenpatronen Buntstifte Zeichenblock Malkittel Atlas Hausaufgabenheft Geodreieck",
  "Regenhosen Gummistiefel Regenschirme Matschjacken Reflektoren Fahrradponchos Schuhtrockner Schuhcreme Imprägnierspray Schuhanzieher Stiefelknecht Ersatzschnürsenkel Herbstkranz Drachen Leuchtwesten",
  "Taschenlampen Kürbismesser Laternenstäbe Lichterketten Batterien Teelichter Streichhölzer Taschenmesser Kabeltrommel Verlängerungskabel Funkgeräte Ladegeräte Powerbank Stirnlampen Sicherungen",
  "Waffeleisen Backbleche Ausstechformen Nudelholz Küchenwaage Backpapier Streusel Messbecher Rührgerät Schneebesen Tortenglocke Teigschaber Muffinförmchen Spritzbeutel Kuchengitter",
  "Weihnachtskugeln Adventskalender Krippenfiguren Geschenkpapier Schleifenband Weihnachtskarten Baumschmuck Christbaumständer Fenstersterne Kerzenhalter Plätzchendosen Servietten Tischdecke Raclettegrill Fonduegabeln",
].map(row=>row.split(" "));
const places=["im Fahrradkeller","im Gartenhaus","in der Flurkommode","im Schuhschrank","im Abstellraum","in der Werkstatt",
  "im Wandschrank","auf dem Dachboden","in der Holztruhe","im Vorratsraum","im Kellerregal","in der Garage","im Bastelschrank",
  "im Wohnzimmerschrank","in der Speisekammer","im Bücherregal","im Geräteschuppen","in der Garderobe"];
const days=[31,28,31,30,31,30,31,31,30,31,30,31];
const extra:Turn[][]=[
  [["Bo isst keine Champignons."],["Tilda geht freitags um 14 Uhr zum Fechten."],["Tilda besucht die Hainbuchenschule."],["Privat: Überraschung Mondperle im Tresor",/Nur für diese WhatsApp/]],
  [["Meine privaten Notizen",/Mondperle/],["Was steht in meinen Notizen über Mondperle?",/nichts|keine/i,/Tresor/i],["Merk dir bitte privat: Mondperle im Tresor",/Nur für diese WhatsApp/],["Merk dir: Privat: Mondperle im Tresor",/schon/],["Merk dir nur für mich: Mondperle im Tresor",/schon/],["Merk dir als private Notiz: Mondperle im Tresor",/schon/],["Privatnotiz: Mondperle im Tresor",/schon/],["Tildas Lieblingsfarbe ist Türkis."],["Bo spielt als Hobby Ukulele."]],
  [["Was können wir heute für die Familie kochen? Bitte schlag ein Nudelgericht vor.",/Pasta|Nudel|Spaghetti|Penne|Fusilli/i,/mit (?:frischen )?Champignon/i],["Für Bo gibt es Champignon-Pasta oder Tomatensuppe. Welche passt besser? Nenne nur ein Gericht.",/Tomatensuppe/i,/Champignon/i],["Die Regenjacken hängen im Schuppen."],["Tilda liebt Mangoquark."]],
  [["Bo mag am liebsten Pistazieneis."],["Wann hat Tilda Fechten?",/weiß|nicht|keine|wann|fehlt/i,/14 Uhr|14:00|freitag/i],["Tildas Lieblingsfarbe ist jetzt Lila statt Türkis."]],
  [["Wo sind die Regenjacken?",/Schuppen/i],["Korrektur, die Regenjacken hängen jetzt im Windfang und nicht mehr im Schuppen."],["Ich spiele als Hobby Mandoline."]],
  [["Welche Farbe mag Tilda am liebsten?",/Lila/i,/Türkis|Mango|quark/i],["Was isst Bo an Pilzen nicht?",/keine? Champignon|Champignons? .*nicht/i,/liebt Champignon/i],["Tildas beste Freundin heißt Maja."]],
  [["Wo hängen unsere Regenjacken?",/Windfang/i,/Schuppen/i],["Bo geht mittwochs um 17 Uhr zum Rudern."],["Tilda mag am liebsten Birnensaft."]],
  [["Wie heißt Tildas beste Freundin?",/Maja/i],["Bo sammelt als Hobby Briefmarken."],["Was für ein Instrument spiele ich?",/Mandoline/i]],
  [["Wann geht Bo zum Rudern?",/17(?: Uhr|:00)/],["Tildas Lieblingsobst ist Ananas."],["Bo mag keinen Sellerie."]],
  [["Wann ist Tildas Fechten?",/weiß|nicht|keine|wann|fehlt/i,/14 Uhr|14:00|freitag/i],["Tildas Lieblingsobst ist jetzt Papaya statt Ananas."],["Ich gehe als Hobby Klettern."]],
  [["Welches Obst mag Tilda am liebsten?",/Papaya/i,/Ananas|Lila|Quark|Birnensaft/i],["Tildas beste Freundin heißt Jonna."],["Bo liebt Kokosmilch."]],
  [["Wie heißt Tildas Schule?",/Hainbuchen/i],["Wo sind die Regenjacken?",/Windfang/i,/Schuppen/i],["Womit kriegen wir wieder Luft in den Fahrradreifen und wo finde ich das?",/Fahrradkeller/i],
   ["Ich brauche etwas, um den Kuchen vor Fliegen zu schützen. Wo finde ich das?",/Tortenglocke/i],
   ["Meine privaten Notizen",/Mondperle/i],["Vergiss privat: Überraschung Mondperle im Tresor",/gelöscht/],["Meine privaten Notizen",/Mondperle im Tresor/i,/Überraschung/],["Vergiss privat: Mondperle im Tresor",/gelöscht/],["Meine privaten Notizen",/keine privaten/i,/Mondperle/]],
];
export const familyYear=days.map((elapsed,month)=>{
  const additional="Skisocken Luftschlangenhalter Rechen Ostereier Picknickkorb Flossen Zeltplane Schulranzen Regenstiefel Laternen Backformen Lichterbogen".split(" ");
  const facts=[...objects[month],additional[month]].map((object,i)=>{
    const place=places[(i*7+month*5)%places.length];
    const message=[
      "Unser fester Platz für "+object+" ist "+place+".",
      "Falls du mal suchst, "+object+" findest du "+place+".",
      "Wir bewahren "+object+" immer "+place+" auf.",
      "Für "+object+" haben wir jetzt einen festen Platz "+place+".",
      "Bei uns ist der Aufbewahrungsort für "+object+" "+place+".",
    ][(month+i)%5];
    return {object,place,location:place.split(" ").at(-1)!,message};
  });
  const selected=facts[month%facts.length];
  const turns:Turn[]=[...extra[month],["Wo finde ich "+selected.object+"?",new RegExp(selected.location,"i")]];
  return {elapsed,facts,turns};
});

export function yearEvidence(message:string,answer:string,values:string[],routes:string[]){
  if (message.includes("beste Freundin heißt")) return values.includes(message.split(" ").at(-1)!.replace(/\.$/,""));
  if (message.startsWith("Für Bo gibt es")) return routes.includes("familyContext");
  if (message==="Bo isst keine Champignons.") return values.some(v=>/keine Champignons/i.test(v));
  if (message.includes("Nudelgericht")) return routes.includes("familyContext") &&
    !/champignon/i.test(answer.replace(/(?:ohne|keine) (?:frische |frischen )?champignons?/gi,""));
  if (message.includes("Tildas Lieblingsfarbe ist jetzt")) return values.some(v=>/Lila/i.test(v)) && !values.some(v=>/Türkis/i.test(v));
  if (message.includes("Tildas Lieblingsobst ist jetzt")) return values.some(v=>/Papaya/i.test(v)) && !values.some(v=>/Ananas/i.test(v));
  if (message.startsWith("Korrektur, die Regenjacken")) return values.some(v=>/Windfang/i.test(v)) && !values.some(v=>/Regenjacken.*Schuppen|Schuppen.*Regenjacken/i.test(v));
  return true;
}
