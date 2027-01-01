import { noteKey } from "./personal-details";
import type { Memory } from "./memory";

// An adjective may be relevant to an ordinary question, but never let it
// become a shared fact automatically.
export const privateQualifier = (text: string) => /(?<![\p{L}\p{M}])private[nrms]?(?![\p{L}\p{M}])/iu.test(text);

export function privateNoteCommand(input:string) {
  const text=input.trim().replace(/^bitte\s+/iu,"");
  if (/^(?:zeige? (?:mir )?)?meine privaten notizen[?!.]*$/iu.test(text)) return {kind:"privateNotes",action:"list"} as const;
  if (/^vergiss alle privaten notizen[.!]?$/iu.test(text)) return {kind:"privateNotes",action:"clear"} as const;
  const prefix=/^(merke?\s+dir|vergiss)\b(?:\s+bitte\b)?[\s,:-]*/iu.exec(text);
  const rest=prefix ? text.slice(prefix[0].length) : text;
  const command=/^(?:privat|nur für mich|(?:als )?(?:private notiz|privatnotiz))\s*:\s*([^\n\r]+)$/iu.exec(rest);
  if (command) return {kind:"privateNotes",action:/^vergiss$/iu.test(prefix?.[1]??"")?"remove":"save",note:command[1].trim()} as const;
  // Keep explicit privacy controls local. An inflected adjective in a
  // question about a school or insurance is not a storage command.
  const marked = prefix || /(?:^|\s)private[nrms]?(?:\s*(?:$|[.:,;!])|\s+(?:notiz(?:en)?|eintr(?:ag|äge)|notes?|records?)\b)/iu.test(text);
  if (/(?<![\p{L}\p{M}])(?:privat|privatnotiz(?:en)?|nur für mich|nicht teilen|nicht mit (?:der|meiner) familie teilen)(?![\p{L}\p{M}])/iu.test(text) ||
      (marked && privateQualifier(text)))
    return {kind:"privateNotes",action:"help"} as const;
}

export function editPrivateNotes(memory:Memory,cmd:NonNullable<ReturnType<typeof privateNoteCommand>>) {
  const notes=memory.privateNotes??[];
  const help="Schreib „Privat: …“ für diese WhatsApp-Verbindung oder „Meine privaten Notizen“. Bitte keine Zugangsdaten.";
  if(cmd.action==="help") return {text:help};
  if(cmd.action==="list") return {text:notes.length ? "Private Notizen dieser Verbindung\n• "+notes.join("\n• ")+"\n\nZum Löschen „Vergiss privat: …“ mit dem genauen Text." : "Du hast keine privaten Notizen. "+help};
  if(cmd.action==="clear") return {text:"Deine privaten Notizen sind gelöscht.",next:{...memory,privateNotes:[]}};
  const note=cmd.note;
  const rest=notes.filter(n=>noteKey(n)!==noteKey(note));
  if(cmd.action==="remove") return rest.length===notes.length ? {text:"Diese private Notiz finde ich nicht."} :
    {text:"Die private Notiz ist gelöscht.",next:{...memory,privateNotes:rest}};
  if(!noteKey(note) || note.length>160 || /[\p{Cc}\p{Cf}]|passwort|kennwort|\bpin\b|token|geheim|code|\d{4,}|api[- ]?key/iu.test(note)) return {text:help};
  if(rest.length!==notes.length) return {text:"Diese private Notiz gibt es schon."};
  if(notes.length>=20) return {text:"Bitte lösche zuerst eine private Notiz."};
  return {text:"Nur für diese WhatsApp-Verbindung gespeichert. Mit „Meine privaten Notizen“ kannst du sie lesen.",next:{...memory,privateNotes:[...notes,note]}};
}
