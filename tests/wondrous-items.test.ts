import { expect, it } from 'vitest';
import { characterCatalog } from '../src/catalog/character-catalog';
import { coreCatalog } from '../src/catalog/core';
import { createCharacter, evaluateCharacter, type CharacterChoices, type Inventory } from '../src/engine/character';
import { evaluateLoad } from '../src/engine/equipment';
import { acquire, equip, putIn, wear, type Outcome } from '../src/engine/inventory';
import ledger from './fixtures/wondrous-items.json';
import { inventoryOf, owned } from './helpers';

it('stone of alarm is a slotless Core magic item', () => {
  expect(coreCatalog.items.find(({ id }) => id === 'stone-of-alarm')).toMatchObject({
    type: 'gear', section: 'wondrous', price: 270000, weight: 2,
  });
  expect(coreCatalog.sourceIdByKind.items['stone-of-alarm']).toBe('core');
});

function evaluate(inventory: Inventory) {
  const choices: CharacterChoices = {
    ...createCharacter(), generation: { method: 'manual' }, creationStep: null, raceId: 'human', classId: 'fighter', favoredClassIds: ['fighter'],
    baseScores: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }, picks: { 'human-adjustment': ['racial-str'], 'fighter-bonus': ['weapon-focus-longsword'] },
    inventory,
  };
  return evaluateCharacter(characterCatalog(coreCatalog, choices), choices);
}

function updated(result: Outcome): Inventory {
  if (!result.ok) throw new Error(result.message);
  return result.inventory;
}

function buy(itemId: string, abilities: string) {
  return acquire(inventoryOf([], 5_000_000), coreCatalog, { itemId, quantity: 1, size: 'medium', custom: { choices: { abilities } } },
    { key: 'purchased', id: 'purchase', at: '2026-12-01T00:00:00Z' });
}

it('applies a luckstone only while carried or equipped', () => {
  const id = 'stone-of-good-luck-luckstone';
  const baseline = evaluate(inventoryOf([]));
  const carried = evaluate(inventoryOf([owned(id, 'carried')]));
  const stored = evaluate(inventoryOf([owned(id, 'stored')]));
  for (const save of ['fort', 'ref', 'will'] as const) {
    expect(carried.stats[save]).toBe(baseline.stats[save]! + 1);
    expect(stored.stats[save]).toBe(baseline.stats[save]);
  }
  const perception = (result: typeof baseline) => result.skills.find(({ id }) => id === 'perception')!.total!;
  expect(perception(carried)).toBe(perception(baseline) + 1);
  expect(perception(stored)).toBe(perception(baseline));
});

it('applies the bonuses of two Ioun stones worn together in Other', () => {
  const weapon = owned('longsword', 'equipped', { grip: 'main' });
  const inventory = inventoryOf([owned('ioun-stone-dusty-rose-prism', 'carried'), owned('ioun-stone-pale-green-prism', 'carried'), weapon]);
  const baseline = evaluate(inventoryOf([weapon]));
  const carried = evaluate(inventory);
  expect(carried.stats.ac).toBe(baseline.stats.ac);
  expect(carried.equipment.weapons[0].hit).toBe(baseline.equipment.weapons[0].hit);
  const misplaced = evaluate(updated(wear(inventory, coreCatalog, 'e0', 'head')));
  expect(misplaced.stats.ac).toBe(baseline.stats.ac);
  const firstWorn = updated(wear(inventory, coreCatalog, 'e0', 'other'));
  const bothWorn = evaluate(updated(wear(firstWorn, coreCatalog, 'e1', 'other')));
  expect(bothWorn.stats.ac).toBe(baseline.stats.ac! + 1);
  expect(bothWorn.equipment.weapons[0].hit).toBe(baseline.equipment.weapons[0].hit + 1);
});

it('counts only the bag of holding toward load but limits the contents', () => {
  const inventory = inventoryOf([owned('bag-of-holding-type-i'), owned('trail-rations', 'carried', { quantity: 251 })]);
  expect(putIn(inventory, coreCatalog, 'e1', 'e0')).toMatchObject({ ok: false, message: expect.stringContaining('250 lb') });
  const withRations = inventoryOf([owned('bag-of-holding-type-i'), owned('trail-rations', 'carried', { quantity: 30 })]);
  expect(evaluateLoad(withRations, coreCatalog, 10, 'medium').weight).toBe(45);
  const packed = updated(putIn(withRations, coreCatalog, 'e1', 'e0'));
  expect(evaluateLoad(packed, coreCatalog, 10, 'medium').weight).toBe(15);
});

it('buys a headband of aerial agility with one ability and applies it only when equipped', () => {
  const id = 'headband-of-aerial-agility-4';
  expect(buy(id, 'int,wis')).toMatchObject({ ok: false, message: 'Choose an ability.' });
  const carried = updated(buy(id, 'wis'));
  const equipped = updated(equip(carried, coreCatalog, 'purchased'));
  expect(evaluate(carried).currentAbilities.wis.score).toBe(10);
  expect(evaluate(equipped).currentAbilities.wis.score).toBe(14);
});

it('still requires two different abilities for a belt of physical might', () => {
  const id = 'belt-of-physical-might-2';
  expect(buy(id, 'str')).toMatchObject({ ok: false, message: 'Choose 2 different abilities.' });
  expect(buy(id, 'str,dex')).toMatchObject({ ok: true });
});

const byId = new Map(coreCatalog.items.map((item) => [item.id, item]));
const ledgerFields = ['id', 'name', 'type', 'slot', 'section', 'price', 'weight', 'consumable', 'wornOnly', 'wear', 'container', 'abilityChoice', 'effects'];
function ledgerValues(item: object) {
  return Object.fromEntries(Object.entries(item).filter(([key]) => ledgerFields.includes(key)));
}

it('covers all 792 catalog ledger records', () => {
  expect(ledger).toHaveLength(792);
  expect(new Set(ledger.map(({ id }) => id)).size).toBe(792);
});

it.each(ledger)('matches the ledger and has a rules note for $id', (record) => {
  const found = byId.get(record.id);
  expect(found, record.id).toBeDefined();
  const expected = record.type === 'wondrous' ? { ...record, effects: record.effects ?? [] } : record;
  expect(ledgerValues(found!)).toEqual(ledgerValues(expected));
  expect(coreCatalog.sourceIdByKind.items[record.id]).toBe(record.source);
  expect(found!.note?.trim()).toMatch(/^[\s\S]{1,220}$/u);
});

it.each(['pipes-of-haunting', 'pipes-of-sounding', 'drums-of-panic', 'gem-of-brightness', 'dust-of-disappearance'])(
  'lists %s as slotless magic gear and retains its activations',
  (id) => {
    expect(byId.get(id)).toMatchObject({ type: 'gear', section: 'wondrous' });
    expect(byId.get(id)?.activations?.length).toBeGreaterThan(0);
  },
);
