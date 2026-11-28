import { homebrewBoon, homebrewItem, type HomebrewSource } from '../engine/homebrew';
import type { CharacterChoices } from '../engine/character';
import type { Catalog } from './types';

export interface TurnedOff { name: string; source: string }
export interface CharacterCatalog extends Catalog {
  /** `${kind}:${id}` → the entry's name and source label, for entries removed because their source is off. */
  turnedOff: Record<string, TurnedOff>;
}
type Choices = Pick<CharacterChoices, 'disabledSources' | 'homebrew'>;

/** Catalog list → the key kind used in `sourceIdByKind` and `turnedOff`. */
const lists = {
  races: 'races', features: 'features', classes: 'classes', skills: 'skills', feats: 'feats', deities: 'deities',
  languages: 'languages', spells: 'spells', items: 'items', services: 'services', conditions: 'conditions', companions: 'companions',
  materials: 'item-materials', itemAbilities: 'item-abilities', choiceOptions: 'choice-options', choiceGrants: 'choice-grants',
} as const;

const plain = new WeakMap<Catalog, CharacterCatalog>();
const cached = new WeakMap<Catalog, Map<string, CharacterCatalog>>();
const keep = 8;

function build(base: Catalog, disabled: Set<string>, homebrew: HomebrewSource[]): CharacterCatalog {
  const turnedOff: Record<string, TurnedOff> = {};
  const labels = new Map(base.manifests.map((manifest) => [manifest.id, manifest.book ?? manifest.name]));
  const catalog: Catalog = { ...base, spellGrants: { domains: { ...base.spellGrants.domains }, bloodlines: { ...base.spellGrants.bloodlines } } };
  const off = (kind: string, id: string) => {
    const manifest = base.sourceIdByKind[kind]?.[id];
    return manifest !== undefined && disabled.has(manifest) ? manifest : undefined;
  };
  for (const [list, kind] of Object.entries(lists) as [keyof typeof lists, string][]) {
    const entries = base[list] as { id: string; name: string }[];
    (catalog[list] as unknown[]) = entries.filter((entry) => {
      const manifest = off(kind, entry.id);
      if (manifest === undefined) return true;
      turnedOff[`${kind}:${entry.id}`] = { name: entry.name, source: labels.get(manifest) ?? manifest };
      return false;
    });
  }
  const classIds = new Set(catalog.classes.map(({ id }) => id));
  catalog.spells = catalog.spells.map((spell) => {
    const levels = Object.entries(spell.levels);
    const enabled = levels.filter(([id]) => classIds.has(id));
    return enabled.length === levels.length ? spell : { ...spell, levels: Object.fromEntries(enabled) };
  });
  for (const key of ['domains', 'bloodlines'] as const) {
    const kind = `spell-grants:${key}`;
    for (const id of Object.keys(base.spellGrants[key])) {
      const manifest = off(kind, id);
      if (manifest === undefined) continue;
      delete catalog.spellGrants[key][id];
      turnedOff[`${kind}:${id}`] = { name: id, source: labels.get(manifest) ?? manifest };
    }
  }
  const sourceById = { ...base.sourceById };
  const sourceByKind = { ...base.sourceByKind, items: { ...base.sourceByKind.items }, features: { ...base.sourceByKind.features } };
  const items = [...catalog.items];
  const features = [...catalog.features];
  for (const source of homebrew) {
    for (const entry of source.entries) {
      const kind = entry.kind === 'item' ? 'items' : 'features';
      if (disabled.has(source.id)) {
        turnedOff[`${kind}:${entry.id}`] = { name: entry.name, source: source.name };
        continue;
      }
      if (entry.kind === 'item') items.push(homebrewItem(entry));
      else features.push(homebrewBoon(entry, source));
      sourceById[entry.id] = source.name;
      sourceByKind[kind][entry.id] = source.name;
    }
  }
  return { ...catalog, items, features, sourceById, sourceByKind, turnedOff };
}

/** The catalog one character plays with: the bundled one minus turned-off sources, plus its enabled homebrew. */
export function characterCatalog(base: Catalog, choices: Choices): CharacterCatalog {
  const disabled = new Set((choices.disabledSources ?? []).filter((id) => id !== 'core'));
  const homebrew = choices.homebrew ?? [];
  if (!homebrew.length && !disabled.size) {
    let result = plain.get(base);
    if (!result) {
      result = { ...base, turnedOff: {} };
      plain.set(base, result);
    }
    return result;
  }
  const key = JSON.stringify({ d: [...disabled].sort(), h: homebrew });
  let byKey = cached.get(base);
  if (!byKey) cached.set(base, byKey = new Map());
  let result = byKey.get(key);
  if (result) {
    byKey.delete(key);
    byKey.set(key, result);
    return result;
  }
  result = build(base, disabled, homebrew);
  byKey.set(key, result);
  while (byKey.size > keep) byKey.delete(byKey.keys().next().value!);
  return result;
}

function inactiveSourceMessage(entry: TurnedOff, action: string) {
  return `${entry.name} comes from ${entry.source}, which is turned off for this character. ${action}, or turn ${entry.source} back on in Settings.`;
}

export function turnedOffMessage(catalog: Catalog, kinds: string[], id: string, action = 'Remove or change it'): string | undefined {
  const turnedOff = (catalog as Partial<CharacterCatalog>).turnedOff;
  for (const kind of kinds) {
    const entry = turnedOff?.[`${kind}:${id}`];
    if (entry) return inactiveSourceMessage(entry, action);
  }
}

/** Saved UC spell selections become open actions while their source is disabled. */
export function turnedOffUcSpell(catalog: Catalog, id: string, action = 'Remove or change it') {
  if (catalog.sourceIdByKind.spells?.[id] !== 'uc') return;
  const entry = (catalog as Partial<CharacterCatalog>).turnedOff?.[`spells:${id}`];
  if (entry) return { ...entry, message: inactiveSourceMessage(entry, action) };
}
