const segmenter = new Intl.Segmenter("de", { granularity: "word" });

// Match a complete source span, not a substring of a different word.
// Segmentation handles accents and punctuation without a dictionary.
// Source and span must share the same normalization.
export function wholeWords(source: string) {
  const boundaries = new Set(Array.from(segmenter.segment(source), part => part.index));
  boundaries.add(source.length);
  return (span: string) => {
    if (!span) return false;
    for (let i = source.indexOf(span); i !== -1; i = source.indexOf(span, i + 1)) {
      if (boundaries.has(i) && boundaries.has(i + span.length)) return true;
    }
    return false;
  };
}
