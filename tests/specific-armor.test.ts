import { expect, test } from 'vitest';
import { coreCatalog } from '../src/catalog/core';
import { characterCatalog } from '../src/catalog/character-catalog';
import { customPrice, isCustomizable } from '../src/engine/customization';
import { readLedger } from './ledger';

const rows = readLedger('armor-ledger.md');
const find = (id: string) => coreCatalog.items.find((item) => item.id === id);

test('the armor ledger lists 62 new IDs and the migrated speed armor', () => {
  expect(rows).toHaveLength(63);
  const counts = (owner: string) => rows.filter((row) => row.owner === owner && row.id !== 'mithral-full-plate-of-speed').length;
  expect([counts('core'), counts('apg'), counts('ue'), counts('ui')]).toEqual([13, 19, 28, 2]);
});

test('lists Elven chain with Core ownership and a UE reprint', () => {
  expect(coreCatalog.items.filter(({ id }) => id === 'elven-chain')).toHaveLength(1);
  expect(coreCatalog.sourceIdByKind.items['elven-chain']).toBe('core');
  expect(coreCatalog.reprintedIn.items?.['elven-chain']).toEqual(['ue']);
});

const copiedExcept = new Set(['id', 'name', 'price', 'weight', 'note', 'fixed', 'modes', 'effects', 'activations', 'activationResources']);
const modes: Record<string, string[]> = {
  'invincible-armor': ['plate', 'chain', 'scales'],
  'prismatic-plate': ['red', 'orange', 'yellow', 'green', 'blue', 'indigo', 'violet'],
};

test.each(rows.map((row) => [row.id, row] as const))('%s matches its ledger row', (id, row) => {
  const matches = coreCatalog.items.filter((item) => item.id === id);
  expect(matches).toHaveLength(1);
  const item = matches[0]!;
  expect(coreCatalog.sourceIdByKind.items[id]).toBe(row.owner);
  expect(item.name).toBe(row.name);
  expect(item.price).toBe(row.price);
  expect(item.weight).toBe(row.weight);
  const base = find(row.base)!;
  expect(item.type).toBe(base.type);
  for (const [key, value] of Object.entries(base)) {
    if (!copiedExcept.has(key)) expect((item as unknown as Record<string, unknown>)[key], key).toEqual(value);
  }
  if (item.type !== 'armor' && item.type !== 'shield') throw new Error(`${id} is not armor`);
  const fixed = item.fixed!;
  expect(fixed.enhancement).toBe(row.enhancement);
  expect(fixed.abilities ?? []).toEqual(row.abilities);
  expect(fixed.material).toBe(row.material);
  expect(fixed.spikes ?? false).toBe(row.spikes);
  expect(fixed.overrides ?? {}).toEqual(row.overrides);
  expect((item.modes ?? []).map((mode) => mode.id)).toEqual(modes[id] ?? []);
  const powers = id === 'mithral-full-plate-of-speed' ? ['speed'] : row.powers;
  expect((item.activations ?? []).map((power) => power.id)).toEqual(powers);
  expect(isCustomizable(item)).toBe(false);
  expect(customPrice(coreCatalog, { itemId: id, size: 'medium', enhancement: fixed.enhancement, abilities: fixed.abilities, material: fixed.material })).toBe(row.price);
});

test('Core and APG armor is reprinted by UE and shows the UE label when only UE is on', () => {
  const reprinted = rows.filter(({ owner }) => owner === 'core' || owner === 'apg').map(({ id }) => id);
  expect(reprinted).toHaveLength(33);
  for (const id of reprinted) expect(coreCatalog.reprintedIn.items?.[id], id).toEqual(['ue']);
  const ue = characterCatalog(coreCatalog, { disabledSources: ['apg'] });
  expect(ue.sourceByKind.items['mistmail']).toBe('Pathfinder RPG Ultimate Equipment');
  for (const row of rows.filter(({ owner }) => owner === 'ue' || owner === 'ui')) expect(coreCatalog.reprintedIn.items?.[row.id]).toBeUndefined();
});

test.each([
  ['chain-shirt', { material: 'mithral' }, 110000],
  ['full-plate', { material: 'dragonhide' }, 330000],
  ['breastplate', { material: 'adamantine' }, 1020000],
  ['heavy-wooden-shield', { material: 'darkwood' }, 25700],
  ['heavy-steel-shield', { material: 'mithral' }, 102000],
  ['heavy-steel-shield', { material: 'living-steel' }, 12000],
  ['full-plate', { material: 'adamantine' }, 1650000],
] as const)('customizing %s with %o costs its table price', (itemId, custom, price) => {
  expect(customPrice(coreCatalog, { itemId, size: 'medium', ...custom })).toBe(price);
});

// Findings in the spec: customization prices these builds differently from the table, and the prices are not adjusted to pass.
test.fails.each([
  ['buckler', { material: 'darkwood' }, 20300],
  ['chainmail', { material: 'mithral' }, 515000],
] as const)('customizing %s with %o costs its table price (known mismatch)', (itemId, custom, price) => {
  expect(customPrice(coreCatalog, { itemId, size: 'medium', ...custom })).toBe(price);
});
