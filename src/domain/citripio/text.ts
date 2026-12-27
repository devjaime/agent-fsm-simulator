/** Small text helpers shared by the offline engine, the compiler and the validators. */

/** Lower-cases and strips accents keeping the length, so an index in the result is valid in the input. */
export function fold(s: string): string {
  let out = "";
  for (const ch of s) {
    const base = ch.normalize("NFD")[0].toLowerCase();
    out += base.length === ch.length ? base : ch;
  }
  return out;
}

export function normalizeInput(s: string): string {
  return s.normalize("NFC").replace(/\r\n?/g, "\n").replace(/[ \t\u00a0]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** Rough token estimate, the same rule as the harness scanner: characters / 4. */
export function estimateTokens(s: string): number {
  return Math.ceil(s.length / 4);
}

const ES = /\b(el|la|los|las|un|una|que|de|del|para|con|sin|mi|mis|cuando|como|necesito|quiero|haz|arregla|agrega|mejora|por|esta|este|eso|y|donde|se)\b/g;
const EN = /\b(the|a|an|that|of|for|with|without|my|when|how|need|want|make|fix|add|improve|by|this|it|and|where|to|is|in)\b/g;

export type SpecLang = "es" | "en";

/** Spanish or English by stop words; "und" when there is no evidence for either. */
export function detectLanguage(s: string): SpecLang | "und" {
  const f = fold(s);
  const es = (f.match(ES) ?? []).length + (/[¿¡ñ]/i.test(s) ? 2 : 0);
  const en = (f.match(EN) ?? []).length;
  if (es === 0 && en === 0) return "und";
  return es >= en ? "es" : "en";
}

/** Language of the text Citripio writes for a spec: it only has Spanish and English wording. */
export function wordingFor(language: string): SpecLang {
  return language.toLowerCase().startsWith("es") ? "es" : "en";
}

/** Splits into sentences and list items. */
export function sentences(s: string): string[] {
  return normalizeInput(s)
    .split(/\n+|(?<=[.!?;])\s+(?=\S)/)
    .map((x) => x.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "").trim())
    .filter((x) => /[\p{L}\p{N}]/u.test(x));
}

/** First letter in upper case and a closing period, without touching anything else. */
export function tidy(s: string): string {
  const t = normalizeInput(s).replace(/\s+([,.;:!?])/g, "$1").replace(/[;,:]$/, "");
  if (!t) return t;
  const up = t[0].toUpperCase() + t.slice(1);
  return /[.!?…)\]"»`]$/.test(up) ? up : `${up}.`;
}

export function uniq(xs: readonly string[]): string[] {
  const seen = new Set<string>();
  return xs.filter((x) => {
    const key = fold(x).replace(/[^\p{L}\p{N}]+/gu, " ").trim();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

const STOP = new Set("para como cuando donde desde hasta entre sobre todos todas esta este estos estas with from that this when where into your have must should para sin que los las una unos del con por the and for".split(" "));

export function keywords(s: string): string[] {
  return [...new Set(fold(s).match(/[\p{L}\p{N}][\p{L}\p{N}_-]*/gu) ?? [])].filter((w) => (w.length > 3 || /\d/.test(w)) && !STOP.has(w));
}

/** Share of the words of `needle` present in `haystack` (1 when the needle has none). */
export function coverage(needle: string, haystack: string): number {
  const words = keywords(needle);
  if (!words.length) return fold(haystack).includes(fold(needle.trim())) ? 1 : 0;
  const hay = new Set(keywords(haystack));
  return words.filter((w) => hay.has(w)).length / words.length;
}

/** True when `quote` appears literally in `source`, ignoring case, accents and spacing. */
export function isQuoted(quote: string, source: string): boolean {
  const n = (s: string) => fold(s).replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const q = n(quote);
  return q.length > 2 && ` ${n(source)} `.includes(` ${q} `);
}

export function slug(s: string, max = 48): string {
  const base = fold(s).replace(/[^a-z0-9]+/g, "-").slice(0, max).replace(/^-+|-+$/g, "");
  return base || "task";
}
