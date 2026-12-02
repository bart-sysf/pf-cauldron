import { expect, test } from 'vitest';
import { coreCatalog } from '../src/catalog/core';
import { characterCatalog } from '../src/catalog/character-catalog';
import { customPrice, isCustomizable } from '../src/engine/customization';
import type { Item } from '../src/catalog/types';
import { readLedger } from './ledger';

const rows = readLedger('weapon-ledger.md');
const find = (id: string) => coreCatalog.items.find((item) => item.id === id);

test('the weapon ledger lists 94 new IDs', () => {
  expect(rows).toHaveLength(94);
  expect(new Set(rows.map(({ id }) => id)).size).toBe(94);
  expect(rows.filter(({ owner }) => owner === 'core')).toHaveLength(30);
  expect(rows.filter(({ owner }) => owner === 'apg')).toHaveLength(15);
  expect(rows.filter(({ owner }) => owner === 'uc')).toHaveLength(2);
  expect(rows.filter(({ owner }) => owner === 'ue')).toHaveLength(41);
  expect(rows.filter(({ owner }) => owner === 'ui')).toHaveLength(6);
});

test('lists Flame tongue with Core ownership and a UE reprint', () => {
  expect(coreCatalog.items.filter(({ id }) => id === 'flame-tongue')).toHaveLength(1);
  expect(coreCatalog.sourceIdByKind.items['flame-tongue']).toBe('core');
  expect(coreCatalog.reprintedIn.items?.['flame-tongue']).toEqual(['ue']);
});

const copiedExcept = new Set(['id', 'name', 'price', 'weight', 'note', 'bundle', 'countsAs', 'consumable', 'fixed', 'activations',
  'activationResources', 'heldEffects', 'effects']);

test.each(rows.map((row) => [row.id, row] as const))('%s matches its ledger row', (id, row) => {
  const matches = coreCatalog.items.filter((item) => item.id === id);
  expect(matches).toHaveLength(1);
  const item = matches[0]!;
  expect(coreCatalog.sourceIdByKind.items[id]).toBe(row.owner);
  expect(item.name).toBe(row.name);
  expect(item.price).toBe(row.price);
  expect(item.weight).toBe(row.weight);
  const base = find(row.base)!;
  expect(base, row.base).toBeDefined();
  expect(item.type).toBe(base.type);
  for (const [key, value] of Object.entries(base)) {
    if (!copiedExcept.has(key)) expect((item as Record<string, unknown>)[key], key).toEqual(value);
  }
  if (item.type === 'ammunition') {
    expect(item.bundle).toBe(1);
    expect(item.countsAs).toBe(row.base);
  }
  if (item.type !== 'weapon' && item.type !== 'ammunition') throw new Error(`${id} is not a weapon`);
  const fixed = item.fixed!;
  expect(fixed.enhancement).toBe(row.enhancement);
  expect(fixed.abilities ?? []).toEqual(row.abilities);
  expect(fixed.material).toBe(row.material);
  expect(fixed.second?.enhancement).toBe(row.second);
  expect(fixed.strengthRating).toBe(row.strengthRating);
  for (const [ability, choice] of Object.entries(row.choices)) expect(fixed.choices?.[ability]).toBe(choice);
  expect((item.activations ?? []).map((power) => power.id)).toEqual(row.powers);
  expect(isCustomizable(item)).toBe(false);
  expect(customPrice(coreCatalog, { itemId: id, size: 'medium', enhancement: fixed.enhancement, abilities: fixed.abilities, material: fixed.material })).toBe(row.price);
});

test('every Core, APG and UC weapon is reprinted by UE and shows the UE label when only UE is on', () => {
  const reprinted = rows.filter(({ owner }) => owner !== 'ue' && owner !== 'ui').map(({ id }) => id);
  for (const id of [...reprinted, 'tracer-bullet']) expect(coreCatalog.reprintedIn.items?.[id], id).toEqual(['ue']);
  const ue = characterCatalog(coreCatalog, { disabledSources: ['apg', 'uc'] });
  expect(ue.sourceByKind.items['searing-arrow']).toBe('Pathfinder RPG Ultimate Equipment');
  expect(ue.sourceByKind.items['tracer-bullet']).toBe('Pathfinder RPG Ultimate Equipment');
  for (const row of rows.filter(({ owner }) => owner === 'ue' || owner === 'ui')) expect(coreCatalog.reprintedIn.items?.[row.id]).toBeUndefined();
});

test.each([
  ['dagger', { masterwork: true, material: 'alchemical-silver' }, 32200],
  ['longsword', { masterwork: true, material: 'cold-iron' }, 33000],
  ['dagger', { material: 'adamantine' }, 300200],
  ['battleaxe', { material: 'adamantine' }, 301000],
] as const)('customizing a %s with %o costs its table price', (itemId, custom, price) => {
  expect(customPrice(coreCatalog, { itemId, size: 'medium', ...custom })).toBe(price);
});

test('nonmagical builds get no named records', () => {
  const names = coreCatalog.items.map(({ name }: Item) => name.toLowerCase());
  for (const name of ['masterwork silver dagger', 'masterwork cold iron longsword', 'adamantine dagger', 'adamantine battleaxe']) {
    expect(names).not.toContain(name);
  }
});
