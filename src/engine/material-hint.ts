import { escapeRegExp } from './fuzzy';

/**
 * Special materials a Shop search names, in catalog order: the trimmed search (3 characters or more) starts a word of the
 * material's name, or contains the whole name as words. Materials aren't items, so the Shop points to Customize instead.
 */
export function materialHint(materials: readonly { name: string }[], query: string): string[] | undefined {
  const text = query.trim().toLowerCase();
  if (text.length < 3) return undefined;
  const hits = materials.filter(({ name }) => {
    const lower = name.toLowerCase();
    return lower.split(/[\s()-]+/).some((word) => word.startsWith(text)) || new RegExp(`\\b${escapeRegExp(lower)}\\b`).test(text);
  });
  return hits.length ? hits.map(({ name }) => name) : undefined;
}

/** Names joined with commas and a final "or": `A`, `A or B`, `A, B or C`. */
const joinOr = (names: string[]) => names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} or ${names.at(-1)}`;

export function materialHintText(names: string[]): string {
  const list = joinOr(names);
  return `Looking for ${list} armor or weapons? Search for the base armor or weapon, then use Customize to make it ${list}. The material's price and weight are added.`;
}
