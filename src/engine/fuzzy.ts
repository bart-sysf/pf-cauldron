export interface FuzzyMatch { score: number; indices: number[] }

export function fold(text: string) {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase();
}

function wordStart(text: string, index: number) {
  return index === 0 || /[\s\-('/]/.test(text[index - 1]);
}

export function fuzzyMatch(query: string, label: string): FuzzyMatch | null {
  const q = fold(query.trim());
  const t = fold(label);
  if (!q) return { score: 0, indices: [] };
  const at = t.indexOf(q);
  if (at >= 0) {
    return {
      score: 10000 - at * 10 + (wordStart(t, at) ? 2000 : 0) - t.length,
      indices: Array.from({ length: q.length }, (_, offset) => at + offset),
    };
  }
  const indices: number[] = [];
  let score = 0;
  let prev = -1;
  for (const char of q.replaceAll(' ', '')) {
    const p = t.indexOf(char, prev + 1);
    if (p < 0) return null;
    score += 10 + (p === prev + 1 ? 15 : 0) + (wordStart(t, p) ? 20 : 0) - Math.min(p - prev - 1, 10);
    indices.push(p);
    prev = p;
  }
  return { score: Math.min(score, 9999), indices };
}

export function fuzzyFilter<T>(items: readonly T[], query: string, label: (item: T) => string) {
  const results: { item: T; match: FuzzyMatch }[] = [];
  for (const item of items) {
    const match = fuzzyMatch(query, label(item));
    if (match) results.push({ item, match });
  }
  return results.sort((a, b) => b.match.score - a.match.score);
}

export function highlightParts(label: string, indices: number[]) {
  const marked = new Set(indices);
  const parts: { text: string; mark: boolean }[] = [];
  for (let i = 0; i < label.length; i++) {
    const mark = marked.has(i);
    const last = parts.at(-1);
    if (last?.mark === mark) last.text += label[i];
    else parts.push({ text: label[i], mark });
  }
  return parts;
}

/** The text with every regular-expression special character escaped, for use inside `new RegExp`. */
export const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
