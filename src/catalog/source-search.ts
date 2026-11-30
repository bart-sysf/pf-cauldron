import { unfilteredCatalog, type CharacterCatalog, type TurnedOff } from './character-catalog';
import type { Catalog, ChoiceOption, Feat, Spell, TraitList } from './types';
import { fuzzyFilter } from '../engine/fuzzy';

type DisabledKind = 'feat' | 'trait' | 'domain' | 'spell';
export interface DisabledSourceMatch {
  id: string;
  kind: DisabledKind;
  name: string;
  sourceIds: string[];
  sourceLabels: string[];
  contextLabel?: string;
}

type SpellScope = { classId: string; accepts: (spell: Spell) => boolean; overlayClass?: (spell: Spell) => string };
export interface SourceSearchScope {
  feats?: 'general' | 'combat' | 'grit';
  traits?: boolean;
  traitList?: TraitList;
  domainGrant?: string;
  spells?: SpellScope;
}

type DisabledIndex = { feats: Feat[]; choices: ChoiceOption[]; spells: Spell[]; off: Record<string, TurnedOff> };
const disabledIndexes = new WeakMap<Catalog, DisabledIndex>();

function indexFor(catalog: Catalog, base: Catalog) {
  let index = disabledIndexes.get(catalog);
  if (index) return index;
  const off = (catalog as Partial<CharacterCatalog>).turnedOff ?? {};
  const spells = new Set(Object.keys(off).flatMap((key) => key.startsWith('spells:') || key.startsWith('spell-levels:') ? [key.split(':').at(-1)] : []));
  index = {
    off,
    feats: base.feats.filter(({ id }) => off[`feats:${id}`]),
    choices: base.choiceOptions.filter(({ id }) => off[`choice-options:${id}`]),
    spells: base.spells.filter(({ id }) => spells.has(id)),
  };
  disabledIndexes.set(catalog, index);
  return index;
}

export function disabledSourceMatches(catalog: Catalog, query: string, scope: SourceSearchScope): DisabledSourceMatch[] {
  if (!query.trim()) return [];
  const base = unfilteredCatalog(catalog);
  const { off, feats, choices, spells } = indexFor(catalog, base);
  const matches: DisabledSourceMatch[] = [];
  function add(kind: DisabledKind, id: string, name: string, keys: string[], contextLabel?: string) {
    const sources = new Set(keys.flatMap((key) => {
      if (!off[key]) return [];
      const sourceKind = key.slice(0, key.lastIndexOf(':'));
      const owner = base.sourceIdByKind[sourceKind]?.[id];
      return owner ? [owner, ...(base.reprintedIn[sourceKind]?.[id] ?? [])] : [];
    }));
    if (!sources.size) return;
    const sourceIds = [...sources];
    const sourceLabels = sourceIds.map((id) => {
      const manifest = base.manifests.find((entry) => entry.id === id);
      return manifest?.book ?? manifest?.name ?? id;
    });
    matches.push({ kind, id, name, sourceIds, sourceLabels, contextLabel });
  }

  if (scope.feats) for (const feat of feats) {
    if (scope.feats !== 'general' && feat.category !== 'combat' && !(scope.feats === 'grit' && feat.grit)) continue;
    add('feat', feat.id, feat.name, [`feats:${feat.id}`]);
  }
  for (const option of choices) {
    if (scope.traits && option.traitList && (!scope.traitList || scope.traitList === option.traitList)) {
      add('trait', option.id, option.name, [`choice-options:${option.id}`], 'Character trait');
    }
    if (scope.domainGrant && option.grantId === scope.domainGrant && option.subdomain) {
      const parent = base.choiceOptions.find(({ id }) => id === option.subdomainOf)?.name.replace(/ domain$/i, '');
      add('domain', option.id, option.name, [`choice-options:${option.id}`], parent ? `${parent} subdomain` : undefined);
    }
  }
  if (scope.spells) for (const spell of spells) {
    if (!scope.spells.accepts(spell)) continue;
    const classId = scope.spells.overlayClass?.(spell) ?? scope.spells.classId;
    add('spell', spell.id, spell.name, [`spells:${spell.id}`, `spell-levels:${classId}:${spell.id}`]);
  }
  return fuzzyFilter(matches, query, ({ name, contextLabel }) => contextLabel ? `${name} ${contextLabel}` : name).map(({ item }) => item);
}
