// WhatsApp voice notes are a single Ogg Opus stream. Opus positions use 48 kHz.
export function validVoiceNote(bytes: Buffer) {
  let offset = 0;
  let sequence = 0;
  let serial = 0;
  let last = 0n;
  let preSkip = 0n;
  let ended = false;
  while (offset < bytes.length) {
    if (ended || offset + 27 > bytes.length || bytes.toString("latin1", offset, offset + 4) !== "OggS" ||
        bytes[offset + 4] !== 0 || bytes.readUInt32LE(offset + 18) !== sequence) return false;
    const flags = bytes[offset + 5];
    const segments = bytes[offset + 26];
    const body = offset + 27 + segments;
    if (!segments || body > bytes.length || flags > 7) return false;
    let end = body;
    for (let i = offset + 27; i < body; i++) end += bytes[i];
    if (end > bytes.length) return false;
    if (!sequence) {
      if (flags !== 2 || end - body < 19 || bytes.toString("latin1", body, body + 8) !== "OpusHead" ||
          bytes[body + 8] !== 1 || ![1, 2].includes(bytes[body + 9])) return false;
      preSkip = BigInt(bytes.readUInt16LE(body + 10));
      serial = bytes.readUInt32LE(offset + 14);
    } else if (flags & 2 || bytes.readUInt32LE(offset + 14) !== serial) return false;
    const position = bytes.readBigInt64LE(offset + 6);
    ended = Boolean(flags & 4);
    // A non-final page without a complete packet has no granule position.
    if (position !== -1n || ended) {
      if (position < last || position - preSkip > 120n * 48000n) return false;
      last = position;
    }
    offset = end;
    sequence++;
  }
  return ended && last > preSkip;
}
