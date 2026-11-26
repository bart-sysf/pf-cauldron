import type { Condition } from '../catalog/types';
import { fold, fuzzyMatch } from './fuzzy';

const words = (text: string) => fold(text).split(/[^a-z0-9]+/).filter(Boolean);

/**
 * Filters conditions and buffs by name (fuzzy) or by whole words of the summary. Name matches come first, in match order.
 * An empty query keeps everything in the catalog's order.
 */
export function searchEffects<T extends Pick<Condition, 'name' | 'summary'>>(entries: readonly T[], query: string): T[] {
  const text = query.trim();
  if (!text) return [...entries];
  const named = entries.flatMap((entry) => {
    const match = fuzzyMatch(text, entry.name);
    return match ? [{ entry, score: match.score }] : [];
  }).sort((a, b) => b.score - a.score).map(({ entry }) => entry);
  const wanted = words(text);
  const byWord = entries.filter((entry) => {
    if (named.includes(entry) || !wanted.length) return false;
    const have = new Set(words(entry.summary));
    return wanted.every((word) => have.has(word));
  });
  return [...named, ...byWord];
}
