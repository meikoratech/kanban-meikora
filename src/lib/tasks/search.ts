/** Busca tolerante a erro de digitacao no navegador, no espirito do pg_trgm. */

const FUZZY_THRESHOLD = 0.4;
const FUZZY_MIN_LENGTH = 4;

export function normalizeText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();
}

function trigrams(word: string): Set<string> {
  const padded = `  ${word} `;
  const result = new Set<string>();
  for (let i = 0; i < padded.length - 2; i += 1) result.add(padded.slice(i, i + 3));
  return result;
}

export function similarity(a: string, b: string): number {
  const left = trigrams(a);
  const right = trigrams(b);
  let shared = 0;
  for (const gram of left) if (right.has(gram)) shared += 1;
  return shared / (left.size + right.size - shared);
}

const wordsOf = (text: string) => text.split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** 0 sem relacao, 1 aproximado, 2 contem o texto. Toda palavra buscada precisa aparecer. */
export function matchTitle(query: string, title: string): 0 | 1 | 2 {
  const needle = normalizeText(query);
  if (!needle) return 0;
  const haystack = normalizeText(title);
  if (haystack.includes(needle)) return 2;

  const titleWords = wordsOf(haystack);
  const queryWords = wordsOf(needle);
  if (queryWords.length === 0) return 0;
  let exact = true;
  for (const word of queryWords) {
    if (titleWords.some((candidate) => candidate.includes(word))) continue;
    exact = false;
    const close =
      word.length >= FUZZY_MIN_LENGTH &&
      titleWords.some((candidate) => similarity(word, candidate) >= FUZZY_THRESHOLD);
    if (!close) return 0;
  }
  return exact ? 2 : 1;
}

/** "web-12" vira { identifier: "WEB", sequence: 12 }. */
export function parseTaskRef(text: string): { identifier: string; sequence: number } | null {
  const match = /^([a-z][a-z0-9]{1,9})-([1-9]\d{0,8})$/i.exec(text.trim());
  return match ? { identifier: match[1].toUpperCase(), sequence: Number(match[2]) } : null;
}

/** Curingas do ILIKE digitados pela pessoa valem como texto comum. */
export function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (char) => `\\${char}`);
}
