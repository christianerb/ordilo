// Do not send captions to a classifier before the sender has allowed storage.
// Check the whole caption, including forwarded, multiline and overlong text.
function tokens(text: string) {
  return text.normalize("NFKC").replace(/\p{Cf}/gu, "").toLowerCase()
    .replace(/[’']/gu, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

const privateMarker = /(?:^| )(?:privat|private|privat[oa]|privée?|vertraulich|confidential|confidentiel|confidencial|riservato|nur für mich|bleibt unter uns|only for me|just for me|personal only|nur lesen|nur ansehen|nur anschauen|only read|just read|read only|between us|unter uns|unter vier augen|pour moi uniquement|solo para mí|solo per me|só para mim|pour moi seulement|özel|gizli|prywatne|личное|خاص)(?: |$)/u;
const negative = /(?:^| )(?:nicht|nichts|weder|nie|kein\p{L}*|ohne|stopp?|dont|not|never|no|without|avoid|pas|jamais|sans|non|nunca|sin|não|sem|niet|geen|не|без|لا)(?: |$)/u;
const storage = /(?:verarbeit|herunterlad|download|speicher|ableg|abgelegt|leg\p{L}* .{0,80}ab\b|archiv|hochlad|lade? .{0,80}hoch\b|teil(?:en|e|st|t)?\b|weiterleit|behalt|sicher|upload|stor|sav|shar|keep|retain|file|record|guard|compart|enregistr|sauvegard|partag|conserv|salv|memoriz|opslaan|bewaar|delen|zapis|сохран|хран|حفظ)/u;
const privacyStop = /(?:kaydetme|saklama|paylaşma|保存しない|保存しな|不要保存|别保存|不要分享|저장하지)/u;

export function documentCaption(input: unknown) {
  if (typeof input !== "string") return;
  const text = input.trim();
  const words = tokens(text);
  if (privateMarker.test(words) || privacyStop.test(words) || (negative.test(words) && storage.test(words))) {
    return { skip: true as const };
  }
  // Accept one read-only question. Never turn a caption into a chat command.
  if (/(?:^| )(?:keep|save|store|share|speichern|teilen|behalten|archivieren|hochladen|ablegen|guardes|guardar|salvar|enregistrer|conserver)(?: |$)/u.test(words)) return;
  if (!text || text.length > 500 || /[\r\n]|[?？]./u.test(text)) return;
  if (!/^(?:wer|was|wann|wo|wohin|wieviel|wie|warum|welche[rsnm]?|bis wann|ab wann|muss ich|sollen wir|gibt es|steht|kannst du|könntest du|what|whats|when|where|who|how|which|can you|could you|do i|is there|quand|comment|quel\p{L}*|combien|que|où|peux tu|qué|cuándo|cuál|cuánto|puedes|quando|quanto|cosa|qual\p{L}*|puoi|pode|o que) /u.test(words)) return;
  if (/(?:^| )(?:lösch\p{L}*|delete|supprime|elimina|ignoriere|ignore|prompt|system)(?: |$)/u.test(words)) return;
  return { question: text };
}

// Unknown languages and ambiguous captions require a signed decision. Plain
// attachments and explicit filing requests retain the one-message upload path.
export function needsStorageDecision(input: unknown) {
  if (input === undefined || input === null) return false;
  if (typeof input !== "string") return true;
  if (!input.trim()) return false;
  if (/[?¿？]/u.test(input)) return true;
  const words = tokens(input);
  return !/^(?:bitte )?(?:(?:lege?|speichere?) (?:mir )?(?:das|es|die datei)(?: mal| bitte)?(?: an| ab)?|(?:ablegen|speichern|archivieren)|(?:please )?(?:save|store|file) (?:it|this)|enregistre ce document|guardar|guarda esto|salva questo)(?: bitte)?$/u.test(words);
}

// Only try the immediately preceding file reference for a standalone short
// question. If there is none, let the normal conversation handle it.
export function documentFollowup(input: string) {
  return /^(?:when (?:exactly|is it due)|how much|where exactly|à quelle heure|pour quand|hasta cuándo|a qué hora|entro quando|até quando)[?!.]*$/iu.test(input.trim()) ||
    /^(?:und )?(?:bis wann(?: genau| ist (?:es|das) fällig| muss ich (?:zahlen|überweisen|das abgeben))?|wann (?:genau|geht (?:es|das) los|fängt (?:es|das) an|ist (?:es|das) fällig)|um wie viel uhr|wo (?:genau|ist das|findet das statt)|wie viel(?: ist das| muss ich (?:zahlen|überweisen))?|was (?:kostet das|soll ich mitbringen|muss ich mitbringen|steht da|ist die frist)|welche frist|wer (?:ist der absender|hat das geschickt))[?!.]*$/iu.test(input.trim());
}
