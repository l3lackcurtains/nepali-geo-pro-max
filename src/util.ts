/**
 * Internal helpers — string normalization, fuzzy distance, transliteration
 * folding for cross-script search.
 */

/** Latin combining diacritical marks (U+0300–U+036F). */
const LATIN_COMBINING = /[\u0300-\u036f]/g;
/** Vedic accent marks (U+0951–U+0954). */
const VEDIC_MARKS = /[\u0951-\u0954]/g;
/** Zero-width non-joiner / zero-width joiner. */
const ZERO_WIDTH = /[\u200c\u200d]/g;
/** Devanagari nukta + virama (halant) — dropped so that precomposed and
 *  decomposed spellings of the same letter compare equal ("क़" ≡ "क़"). */
const DEVANAGARI_MARKS = /[\u093c\u094d]/g;
/** Devanagari candrabindu → anusvara (they are used interchangeably). */
const CANDRA_BINDU = /\u0901/g;
/** Devanagari short-i matra → long-ii matra (they are used interchangeably). */
const SHORT_I_MATRA = /\u093f/g;

/**
 * Lowercase + strip accents (Latin) and normalize Devanagari for comparison.
 *
 * Latin: case-folded, diacritics removed (`"Café"` → `"cafe"`).
 * Devanagari: nukta and virama dropped, candrabindu folded onto anusvara and
 * the short-i matra folded onto the long-ii matra, so that common spelling
 * variants compare equal (`"काठमाडौँ"` ≡ `"काठमाडौं"`, `"कि"` ≡ `"की"`).
 *
 * @param s - String to fold.
 * @returns The folded, comparable form of `s`.
 * @throws TypeError if `s` is not a string.
 */
export function fold(s: string): string {
  if (typeof s !== "string") {
    throw new TypeError(
      `fold: expected a string, received ${s === null ? "null" : typeof s}`,
    );
  }
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(LATIN_COMBINING, "")
    .replace(VEDIC_MARKS, "")
    .replace(ZERO_WIDTH, "")
    .replace(DEVANAGARI_MARKS, "")
    .replace(CANDRA_BINDU, "\u0902")
    .replace(SHORT_I_MATRA, "\u0940")
    .trim();
}

/** Levenshtein edit distance, iterative. */
export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  const m = a.length;
  const n = b.length;
  let prev = new Array<number>(n + 1);
  let curr = new Array<number>(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(
        prev[j]! + 1,
        curr[j - 1]! + 1,
        prev[j - 1]! + cost,
      );
    }
    [prev, curr] = [curr, prev];
  }
  return prev[n]!;
}

/**
 * Similarity score in [0, 1]. 1 = exact match. Uses Levenshtein normalized
 * by the longer string.
 */
export function similarity(a: string, b: string): number {
  if (a === b) return 1;
  if (a.length === 0 && b.length === 0) return 1;
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return 1;
  return 1 - levenshtein(a, b) / maxLen;
}

/** True if `q` (folded) appears as substring inside `s` (folded). */
export function containsFolded(s: string, q: string): boolean {
  return fold(s).includes(fold(q));
}

/**
 * Guard a lookup argument that must be a string.
 *
 * @param value - Value to check.
 * @param fn - Name of the calling function (used in the error message).
 * @returns The value, typed as a string.
 * @throws TypeError if `value` is not a string.
 */
export function requireString(value: unknown, fn: string): string {
  if (typeof value !== "string") {
    throw new TypeError(
      `${fn}: query must be a string, received ${value === null ? "null" : typeof value}`,
    );
  }
  return value;
}
