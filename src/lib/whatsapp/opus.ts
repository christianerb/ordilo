// WhatsApp voice notes are a single Ogg Opus stream. Opus positions use 48 kHz.
export function validVoiceNote(bytes: Buffer) {
  let offset = 0;
  let sequence = 0;
  let serial = 0;
  let last = 0n;
  let preSkip = 0n;
  let ended = false;
  let continued = false;
  while (offset < bytes.length) {
    if (ended || offset + 27 > bytes.length || bytes.toString("latin1", offset, offset + 4) !== "OggS" ||
        bytes[offset + 4] !== 0 || bytes.readUInt32LE(offset + 18) !== sequence) return false;
    const flags = bytes[offset + 5];
    if (Boolean(flags & 1) !== continued) return false;
    const segments = bytes[offset + 26];
    const body = offset + 27 + segments;
    if (!segments || body > bytes.length || flags > 7) return false;
    let end = body;
    for (let i = offset + 27; i < body; i++) {
      // A zero lace can terminate a multiple of 255 bytes, never an empty packet.
      if (!bytes[i] && !continued) return false;
      end += bytes[i];
      continued = bytes[i] === 255;
    }
    if (end > bytes.length) return false;
    if (!sequence) {
      if (flags !== 2 || end - body < 19 || bytes.toString("latin1", body, body + 8) !== "OpusHead" ||
          bytes[body + 8] !== 1 || ![1, 2].includes(bytes[body + 9])) return false;
      preSkip = BigInt(bytes.readUInt16LE(body + 10));
      serial = bytes.readUInt32LE(offset + 14);
    } else if (flags & 2 || bytes.readUInt32LE(offset + 14) !== serial) return false;
    if (sequence === 1 && (end - body < 8 || bytes.toString("latin1", body, body + 8) !== "OpusTags")) return false;
    const position = bytes.readBigInt64LE(offset + 6);
    ended = Boolean(flags & 4);
    // WhatsApp sometimes omits EOS. The download has already passed length
    // and SHA-256 checks, but the final Opus packet must still be complete.
    const final = end === bytes.length;
    if ((final || ended) && (continued || position <= 0n)) return false;
    if (position !== -1n) {
      if (position < last || position - preSkip > 120n * 48000n) return false;
      last = position;
    }
    offset = end;
    sequence++;
  }
  return sequence >= 3 && last > preSkip;
}
