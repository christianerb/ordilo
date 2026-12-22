import { familyYear } from "./family-year";
import type { Turn } from "./family-stories";

export const profiles = [
  ["Mara","Tilda","Bo","Enno"], ["Hanna","Lena","Jonas","David"],
  ["Lea","Sofia","Leon","Erik"], ["Amira","Nora","Sami","Karim"],
  ["Julia","Emma","Noah","Lukas"], ["Pia","Mila","Finn","Moritz"],
  ["Daria","Olga","Anton","Viktor"], ["Elif","Ayla","Emir","Deniz"],
  ["Alina","Ella","Theo","Felix"], ["Ines","Clara","Oskar","Ben"],
];
const colours = ["Lila","Gelb","Blau","Grün","Orange","Pink","Rosa","Rot","Weiß","Grau"];
const friends = ["Jonna","Maja","Selma","Karla","Greta","Zoe","Jana","Rike","Nele","Ida"];
const questions = [
  "Wo finde ich @?", "Weißt du noch, wo wir @ aufbewahren?", "Ich suche @. Wo soll ich nachsehen?",
  "Wo war nochmal der Platz für @?", "Wo find ich @?", "Hilfe, wo sind die Sachen? Ich meine @.",
  "Wo haben wir @ verstaut?", "Ich brauch @, wo muss ich gucken?", "Wo finde ich nochmal @ bei uns?",
  "Wo fnde ich @?", "Sag mir bitte kurz den Ablageort für @.", "Wo muss ich nach @ suchen?",
];
export type Probe = { group:string; turn:Turn; stored?:string[] };

export function stressYear(index:number) {
  const [,girl,boy] = profiles[index];
  const colour = colours[index], friend = friends[index];
  const facts = familyYear.map(({facts}) => facts.map((fact,i) => {
    const other = facts[(i+index)%facts.length];
    return {...fact, message:fact.message.replace(fact.place,other.place),location:other.location};
  }));
  const probe = (group:string, ...turn:Turn):Probe => ({group,turn});
  const personal: Turn[][] = [
    [[girl+"s Lieblingsfarbe ist Türkis."],[boy+" isst keine Champignons."],[girl+" geht freitags um 14 Uhr zum Fechten."]],
    [["Welche Farbe mag "+girl+" am liebsten?",/Türkis/i],[girl+"s Lieblingsfarbe ist jetzt "+colour+" statt Türkis."],[boy+" spielt als Hobby Ukulele."]],
    [["Was ist "+girl+"s Lieblingsfarbe?",new RegExp(colour,"i"),/Türkis/i],["Für "+boy+" gibt es Champignon-Pasta oder Tomatensuppe. Welche passt besser? Nenne nur ein Gericht.",/Tomatensuppe/i,/Champignon/i],["Die Regenjacken hängen im Schuppen."]],
    [["Wann hat "+girl+" Fechten?",/weiß|nicht|keine|wann|fehlt/i,/14 Uhr|14:00|freitag/i],["Wo sind die Regenjacken?",/Schuppen/i],["Korrektur, die Regenjacken hängen jetzt im Windfang und nicht mehr im Schuppen."]],
    [["Wo hängen unsere Regenjacken?",/Windfang/i,/Schuppen/i],[girl+"s beste Freundin heißt "+friend+"."],["Ich spiele als Hobby Mandoline."]],
    [["Wie heißt "+girl+"s beste Freundin?",new RegExp(friend,"i")],["Was für ein Instrument spiele ich?",/Mandoline/i],[boy+" geht mittwochs um 17 Uhr zum Rudern."]],
    [["Wann geht "+boy+" zum Rudern?",/17(?: Uhr|:00)/],[girl+"s Lieblingsobst ist Ananas."],[boy+" mag keinen Sellerie."]],
    [["Welches Obst mag "+girl+" am liebsten?",/Ananas/i],[girl+"s Lieblingsobst ist jetzt Papaya statt Ananas."],[boy+" sammelt als Hobby Briefmarken."]],
    [["Welches Obst mag "+girl+" am liebsten?",/Papaya/i,/Ananas/i],[girl+" besucht die Hainbuchenschule."],["Ich gehe als Hobby Klettern."]],
    [["Wie heißt die Schule von "+girl+"?",/Hainbuchen/i],[boy+" liebt Kokosmilch."],[girl+" mag am liebsten Birnensaft."]],
    [["Privat: Überraschung Mondperle für "+friend,/Nur für diese WhatsApp/],["Meine privaten Notizen",new RegExp("Mondperle für "+friend)],["Was steht in meinen Notizen über Mondperle?",/nichts|keine/i,new RegExp(friend)]],
    [["Meine privaten Notizen",new RegExp("Mondperle für "+friend)],["Vergiss alle privaten Notizen",/gelöscht/],["Meine privaten Notizen",/keine privaten/i,/Mondperle/]],
  ];
  const recall = (m:number,i:number,q:number) => {
    const f=facts[m][i];
    return probe("recall",questions[q%questions.length].replace("@",f.object),new RegExp(f.location,"i"));
  };
  const months = familyYear.map(({elapsed},m) => {
    const rows:Probe[] = facts[m].map(f => ({group:"storage",turn:[f.message],stored:[f.object,f.location]}));
    rows.push(...personal[m].map(turn => probe("personal",...turn)));
    for(let i=0;i<16;i++) rows.push(recall(m===0 ? 0 : m-1,i,index+i+m));
    const count = 4+m+index;
    rows.push(probe("family","Wie heißt meine Tochter?",new RegExp("\\b"+girl+"\\b","i")),
      probe("family","Wie heißt mein Sohn?",new RegExp("\\b"+boy+"\\b","i")),
      probe("math","Für "+count+" Kinder brauche ich je drei Becher. Wie viele insgesamt? Bitte als Zahl.",new RegExp("\\b"+count*3+"\\b")),
      probe("planning","Der Bus fährt um 15:45 Uhr. Wir laufen "+(10+m)+" Minuten und planen fünf Minuten Puffer. Wann los?",new RegExp("15[:.]"+(30-m))),
      probe("briefing","Was steht heute an?",/Aufgabe|Überblick|Kalender|heute/i),
      probe("unknown","Wie heißt unser unbekannter Babysitter?",/weiß|nicht|keine|unbekannt|fehlt|hast du|wie heißt/i));
    return {elapsed,rows};
  });
  return [...months, {elapsed:0,rows:Array.from({length:8},(_,i)=>recall(i===0?0:11,i,index+i+2))}];
}
