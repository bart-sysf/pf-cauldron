import { parseDocument } from 'yaml';
import { z } from 'zod';

const text = z.string().trim().min(1);
const spellText = z.strictObject({
  id: z.string().regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/),
  castingTime: text.optional(),
  components: text.optional(),
  range: text.optional(),
  target: text.optional(),
  area: text.optional(),
  effect: text.optional(),
  duration: text.optional(),
  save: text.optional(),
  spellResistance: text.optional(),
  source: z.url(),
  description: z.array(text),
});
export const spellTextDocument = z.strictObject({ kind: z.literal('spell-texts'), entries: z.array(spellText) });
export type SpellText = z.infer<typeof spellText>;

/** Parses one spell text file. Throws with the file path and field of the first problem. */
export function parseSpellTexts(path: string, source: string): Map<string, SpellText> {
  const yaml = parseDocument(source, { uniqueKeys: true });
  if (yaml.errors.length) throw new Error(`${path}: ${yaml.errors[0].message}`);
  const result = spellTextDocument.safeParse(yaml.toJS());
  if (!result.success) {
    const issue = result.error.issues[0];
    throw new Error(`${path}: ${issue.path.join('.') || '$'}: ${issue.message}`);
  }
  return new Map(result.data.entries.map((entry) => [entry.id, entry]));
}

// Lazy: one chunk per ruleset source, fetched when the Spells tab first needs it.
const loaders = import.meta.glob<string>('../data/pf1e/*/texts/spells.yaml', { query: '?raw', import: 'default' });
let cached: Promise<Map<string, SpellText>> | undefined;

/** Loads the spell texts of every source once per page. */
export function loadSpellTexts(): Promise<Map<string, SpellText>> {
  cached ??= Promise.all(Object.entries(loaders).map(async ([path, load]) => parseSpellTexts(path, await load())))
    .then((maps) => new Map(maps.flatMap((map) => [...map])))
    .catch((error) => { cached = undefined; throw error; });
  return cached;
}
