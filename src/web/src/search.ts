import type { SearchHit, SearchSource } from './types';

const MAX_PREFIX_EXPANSION = 128;
const MAX_BODY_HITS_PER_TOKEN = 5;
const TITLE_WEIGHT = 12;
const PHRASE_IN_TITLE_BONUS = 40;
const PHRASE_IN_BODY_BONUS = 8;
const SNIPPET_RADIUS = 70;

/**
 * A small in-memory inverted index over one language tree.
 *
 * Port of `WikiSearchIndex.cs`: a run of letters/digits becomes one lower-cased word; a run of
 * CJK characters becomes both its single characters and its adjacent pairs; every query token
 * must match (AND) and a token matches any indexed word it prefixes, so results improve while
 * the reader is still typing.
 */
export class WikiSearchIndex {
  private readonly docs: SearchSource[];
  private readonly postings = new Map<string, number[]>();
  private readonly keys: string[];
  private readonly searchable: string[];
  private readonly searchableLower: string[];

  constructor(sources: Iterable<SearchSource>) {
    this.docs = [...sources];
    this.searchable = new Array<string>(this.docs.length);
    this.searchableLower = new Array<string>(this.docs.length);

    for (let i = 0; i < this.docs.length; i++) {
      const body = cleanMarkdown(this.docs[i].body);
      this.searchable[i] = body;
      this.searchableLower[i] = body.toLowerCase();

      const tokens: string[] = [];
      tokenize(this.docs[i].title, tokens);
      tokenize(body, tokens);
      const seen = new Set<string>();
      for (const token of tokens) {
        if (seen.has(token)) continue;
        seen.add(token);
        let ids = this.postings.get(token);
        if (!ids) {
          ids = [];
          this.postings.set(token, ids);
        }
        if (ids.length === 0 || ids[ids.length - 1] !== i) ids.push(i);
      }
    }

    this.keys = [...this.postings.keys()].sort();
  }

  get count(): number {
    return this.docs.length;
  }

  search(query: string | null | undefined, maxResults = 50): SearchHit[] {
    if (!query || !query.trim() || this.docs.length === 0) return [];

    const tokens: string[] = [];
    tokenize(query, tokens);
    const distinct = [...new Set(tokens)];
    if (distinct.length === 0) return [];

    let candidates: Set<number> | null = null;
    for (const token of distinct) {
      const hits = this.candidatesFor(token);
      if (hits.length === 0) return [];
      if (candidates === null) {
        candidates = new Set(hits);
      } else {
        for (const id of [...candidates]) {
          if (!hits.includes(id)) candidates.delete(id);
        }
      }
      if (candidates.size === 0) return [];
    }

    const phrase = distinct.join(' ');
    const scored: SearchHit[] = [];
    for (const id of candidates ?? []) {
      const doc = this.docs[id];
      const titleLower = doc.title.toLowerCase();
      const bodyLower = this.searchableLower[id];
      let score = 0;

      for (const token of distinct) {
        if (titleLower.includes(token)) score += TITLE_WEIGHT;
        score += Math.min(countOccurrences(bodyLower, token), MAX_BODY_HITS_PER_TOKEN);
      }

      if (titleLower.includes(phrase)) {
        score += PHRASE_IN_TITLE_BONUS;
      } else if (bodyLower.includes(phrase)) {
        score += PHRASE_IN_BODY_BONUS;
      }

      scored.push({
        title: doc.title,
        path: doc.path,
        snippet: snippet(this.searchable[id], bodyLower, distinct),
        score,
      });
    }

    scored.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      const at = a.title.toLowerCase();
      const bt = b.title.toLowerCase();
      if (at !== bt) return at < bt ? -1 : 1;
      return a.path < b.path ? -1 : a.path > b.path ? 1 : 0;
    });

    return scored.slice(0, maxResults);
  }

  /** Document ids for a token: the token itself plus every indexed word it prefixes. */
  private candidatesFor(token: string): number[] {
    const result: number[] = [];
    const exact = this.postings.get(token);
    if (exact) result.push(...exact);

    let start = lowerBound(this.keys, token);
    let expanded = 0;
    for (let i = start; i < this.keys.length && expanded < MAX_PREFIX_EXPANSION; i++) {
      if (!this.keys[i].startsWith(token)) break;
      if (this.keys[i] === token) continue;
      result.push(...(this.postings.get(this.keys[i]) ?? []));
      expanded++;
    }

    result.sort((a, b) => a - b);
    let write = 0;
    for (let read = 0; read < result.length; read++) {
      if (write === 0 || result[read] !== result[write - 1]) result[write++] = result[read];
    }
    result.length = write;
    return result;
  }
}

function lowerBound(sorted: readonly string[], value: string): number {
  let low = 0;
  let high = sorted.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (sorted[mid] < value) low = mid + 1;
    else high = mid;
  }
  return low;
}

function countOccurrences(haystack: string, needle: string): number {
  let count = 0;
  let index = 0;
  while ((index = haystack.indexOf(needle, index)) >= 0) {
    count++;
    index += needle.length;
  }
  return count;
}

function snippet(body: string, bodyLower: string, tokens: readonly string[]): string {
  let at = -1;
  for (const token of tokens) {
    at = bodyLower.indexOf(token);
    if (at >= 0) break;
  }

  if (at < 0) return extract(body, 0, SNIPPET_RADIUS * 2).trim();

  const start = Math.max(0, at - SNIPPET_RADIUS);
  const end = Math.min(body.length, at + SNIPPET_RADIUS);
  const text = extract(body, start, end - start).trim();
  return (start > 0 ? '… ' : '') + text + (end < body.length ? ' …' : '');
}

function extract(text: string, start: number, length: number): string {
  return text
    .substring(start, Math.min(length, text.length - start))
    .replace(/\n/g, ' ')
    .replace(/\r/g, ' ');
}

/** Keeps the text a reader actually sees: style blocks, comments and tags are dropped and
 * Markdown syntax is unwrapped. Fenced code is kept because identifiers are search targets. */
function cleanMarkdown(markdown: string): string {
  if (!markdown) return '';
  let text = stripBetween(markdown, '<style', '</style>');
  text = stripComments(text);
  text = stripTags(text);
  return unwrapMarkdown(text);
}

function unwrapMarkdown(text: string): string {
  text = text.replace(/^[ \t]{0,3}#{1,6}[ \t]+/gm, '');
  text = text.replace(/!?\[([^\]\n]*)\]\([^)\n]*\)/g, '$1');
  return text.replace(/\*\*/g, '').replace(/`/g, '');
}

function stripBetween(text: string, open: string, close: string): string {
  const escape = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return text.replace(new RegExp(`${escape(open)}[\\s\\S]*?${escape(close)}`, 'gi'), '');
}

function stripComments(text: string): string {
  let result = '';
  let index = 0;
  while (index < text.length) {
    const start = text.indexOf('<!--', index);
    if (start < 0) break;
    result += text.slice(index, start);
    const end = text.indexOf('-->', start);
    if (end < 0) return result;
    index = end + 3;
  }
  return result + text.slice(index);
}

function stripTags(text: string): string {
  let result = '';
  let inTag = false;
  for (const char of text) {
    if (char === '<') inTag = true;
    else if (char === '>') {
      inTag = false;
      result += ' ';
    } else if (!inTag) {
      result += char;
    }
  }
  return result;
}

/** Splits text into index terms: lower-cased word runs and CJK unigrams + adjacent pairs. */
export function tokenize(text: string | null | undefined, into: string[]): void {
  if (!text) return;

  let word = '';
  let previousCjk = '';

  const flush = (): void => {
    if (word.length >= 2) into.push(word.toLowerCase());
    word = '';
  };

  for (const char of text) {
    if (isCjk(char)) {
      flush();
      into.push(char);
      if (previousCjk) into.push(previousCjk + char);
      previousCjk = char;
      continue;
    }

    previousCjk = '';
    if (/[\p{L}\p{N}]/u.test(char)) word += char;
    else flush();
  }
  flush();
}

function isCjk(char: string): boolean {
  const code = char.codePointAt(0) ?? 0;
  return (
    (code >= 0x4e00 && code <= 0x9fff) || // CJK Unified Ideographs
    (code >= 0x3400 && code <= 0x4dbf) || // Extension A
    (code >= 0xf900 && code <= 0xfaff) || // Compatibility Ideographs
    (code >= 0x3040 && code <= 0x30ff) // Hiragana / Katakana
  );
}
