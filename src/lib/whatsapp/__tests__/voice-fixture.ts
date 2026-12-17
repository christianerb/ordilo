// 100 ms of synthetic silence, encoded with ffmpeg/libopus.
export const silence = Buffer.from(
  "T2dnUwACAAAAAAAAAADeIoBTAAAAAC6faFMBE09wdXNIZWFkAQE4AYC7AAAAAABPZ2dTAAAAAAAAAAAAAN4igFMBAAAAAxaUogE8T3B1c1RhZ3MMAAAATGF2ZjYzLjEuMTAxAQAAABwAAABlbmNvZGVyPUxhdmM2My4xLjEwMSBsaWJvcHVzT2dnUwAE+BMAAAAAAADeIoBTAgAAAKa/rsEGAwMDAwMD+P/++P/++P/++P/++P/++P/+",
  "base64",
);

// Same synthetic note without the optional final flag, with the Ogg CRC recomputed.
export const whatsappSilence = Buffer.from(silence);
const lastPage = whatsappSilence.lastIndexOf("OggS");
whatsappSilence[lastPage + 5] = 0;
whatsappSilence.writeUInt32LE(0x55ccec39, lastPage + 22);
