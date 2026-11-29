import type { Catalog, Effect } from '../catalog/types';
import type { Inventory } from './character';
import { inventoryEffects } from './equipment';
import type { ActiveFeature } from './features';

export type EffectOrigin = 'feature' | 'option' | 'feat' | 'item';
export interface OwnedEffect { effect: Effect; source: string; origin: EffectOrigin }

export interface OwnedInput {
  activeFeatures: readonly ActiveFeature[];
  selectedOptionIds: Iterable<string>;
  featIds: Iterable<string>;
  inventory?: Inventory;
}

const optionIndex = new WeakMap<Catalog, Map<string, Catalog['choiceOptions'][number]>>();
const featIndex = new WeakMap<Catalog, Map<string, Catalog['feats'][number]>>();
function indexed<T extends { id: string }>(cache: WeakMap<Catalog, Map<string, T>>, catalog: Catalog, list: T[]) {
  let index = cache.get(catalog);
  if (!index) {
    index = new Map(list.map((entry) => [entry.id, entry]));
    cache.set(catalog, index);
  }
  return index;
}

/**
 * Every effect the character owns right now, with where it came from. Item effects follow the inventory activation rules.
 * Each catalog effect is one object, so callers can drop duplicates by reference.
 */
export function ownedEffects(catalog: Catalog, input: OwnedInput): OwnedEffect[] {
  const options = indexed(optionIndex, catalog, catalog.choiceOptions);
  const feats = indexed(featIndex, catalog, catalog.feats);
  const result: OwnedEffect[] = [];
  for (const { feature } of input.activeFeatures) {
    for (const effect of feature.effects) result.push({ effect, source: feature.name, origin: 'feature' });
  }
  const updatedScorpion = input.activeFeatures.some(({ feature }) => feature.id === 'witch-greensting-scorpion-initiative');
  for (const id of input.selectedOptionIds) {
    if (updatedScorpion && id.endsWith('-familiar-greensting-scorpion')) continue;
    const option = options.get(id);
    for (const effect of option?.effects ?? []) result.push({ effect, source: option!.name, origin: 'option' });
  }
  for (const id of input.featIds) {
    const feat = feats.get(id);
    for (const effect of feat?.effects ?? []) result.push({ effect, source: feat!.name, origin: 'feat' });
  }
  for (const { effect, source } of inventoryEffects(input.inventory, catalog)) result.push({ effect, source, origin: 'item' });
  return result;
}

export interface ExtraAllowance { count: number; sources: string[] }

/** Added picks per choice grant from `extra-choice` effects. An effect object counts once. */
export function extraAllowance(owned: readonly OwnedEffect[]): Map<string, ExtraAllowance> {
  const result = new Map<string, ExtraAllowance>();
  const seen = new Set<Effect>();
  for (const { effect, source } of owned) {
    if (effect.kind !== 'extra-choice' || seen.has(effect)) continue;
    seen.add(effect);
    const entry = result.get(effect.grant) ?? { count: 0, sources: [] };
    entry.count += effect.count;
    if (!entry.sources.includes(source)) entry.sources.push(source);
    result.set(effect.grant, entry);
  }
  return result;
}

export function sameAllowance(a: ReadonlyMap<string, ExtraAllowance>, b: ReadonlyMap<string, ExtraAllowance>) {
  return a.size === b.size && [...a].every(([id, entry]) => b.get(id)?.count === entry.count);
}

/** Names of catalog feats and items that add choices to a grant, for messages after the source is gone. */
export function extraChoiceSources(catalog: Catalog, grantId: string) {
  const has = (effects: readonly Effect[] | undefined) =>
    Boolean(effects?.some((effect) => effect.kind === 'extra-choice' && effect.grant === grantId));
  return [...catalog.feats, ...catalog.items].filter(({ effects }) => has(effects)).map(({ name }) => name);
}
