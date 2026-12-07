import type { Feat } from '../catalog/types';
import type { EvaluatedChoiceOption } from './choices';
import { fuzzyMatch } from './fuzzy';

export interface ChoiceOptionResult {
  kind: 'option';
  key: string;
  option: EvaluatedChoiceOption;
  indices: number[];
}

interface Family {
  key: string;
  label: string;
}

interface ChoiceFamilyResult extends Family {
  kind: 'family';
  indices: number[];
  children: ChoiceOptionResult[];
}

const standaloneFamilies = [
  ['armor-adept', 'Armor Adept'],
  ['weapon-adept', 'Weapon Adept'],
  ['equipment-trick', 'Equipment Trick'],
  ['spell-denial', 'Spell Denial'],
  ['divine-fighting-technique', 'Divine Fighting Technique'],
] as const;

const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
const parameterKey = ({ kind, baseId }: NonNullable<Feat['parameter']>) => `feat:${kind}:${baseId}`;

function featFamilies(feats: readonly Feat[], labelFeats: readonly Feat[]) {
  const names = new Map(labelFeats.map(({ id, name }) => [id, name]));
  const labels = new Map<string, string>();
  for (const { parameter, name } of labelFeats) {
    if (!parameter) continue;
    const key = parameterKey(parameter);
    const prefix = name.split(' (', 1)[0];
    if (!labels.has(key) && slug(prefix) === parameter.baseId) labels.set(key, prefix);
  }

  const families = new Map<string, Family>();
  for (const { id, name, parameter } of feats) {
    if (parameter) {
      const key = parameterKey(parameter);
      const label = names.get(parameter.baseId) ?? labels.get(key)
        ?? parameter.baseId.replace(/(^|-)([a-z])/g, (_, separator, letter: string) => (separator ? ' ' : '') + letter.toUpperCase());
      families.set(id, { key, label });
      continue;
    }
    const match = standaloneFamilies.find(([prefix, label]) => id.startsWith(prefix + '-') && name.startsWith(label + ' ('));
    if (match) families.set(id, { key: 'feat:standalone:' + match[0], label: match[1] });
  }
  return families;
}

/** Project filtered choices into display rows while keeping each evaluated option intact. */
export function choiceOptionGroups(options: readonly EvaluatedChoiceOption[], query: string,
  feats?: readonly Feat[], labelFeats = feats ?? []) {
  const families = feats && featFamilies(feats, labelFeats);
  const search = query.trim();
  const matches = options.flatMap((option) => {
    const family = families?.get(option.id);
    const concrete = fuzzyMatch(search, option.name);
    const familyMatch = family && fuzzyMatch(search, family.label);
    const prefix = family && !option.name.startsWith(family.label) ? family.label + ' ' : '';
    const combined = search && prefix ? fuzzyMatch(search, prefix + option.name) : null;
    const useCombined = combined && (!concrete || combined.score > concrete.score);
    const match = useCombined ? combined : concrete;
    const exactFamily = family && search.toLowerCase() === family.label.toLowerCase();
    const score = exactFamily ? familyMatch?.score : match?.score;
    if (score === undefined) return [];
    const offset = useCombined ? prefix.length : 0;
    const indices = (match?.indices ?? []).map((index) => index - offset)
      .filter((index) => index >= 0 && index < option.name.length);
    const result: ChoiceOptionResult = { kind: 'option', key: option.id, option, indices };
    return [{ result, family, familyMatch, score }];
  });
  matches.sort((a, b) => b.score - a.score || Number(!!a.result.option.reason) - Number(!!b.result.option.reason));

  const rows: (ChoiceOptionResult | ChoiceFamilyResult)[] = [];
  const groups = new Map<string, ChoiceFamilyResult>();
  for (const { result, family, familyMatch } of matches) {
    if (!family) {
      rows.push(result);
      continue;
    }
    const group = groups.get(family.key);
    if (group) group.children.push(result);
    else {
      const row: ChoiceFamilyResult = { ...family, kind: 'family', indices: familyMatch?.indices ?? [], children: [result] };
      groups.set(row.key, row);
      rows.push(row);
    }
  }
  return rows;
}
