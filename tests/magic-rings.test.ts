import { expect, test } from 'vitest';
import { coreCatalog } from '../src/catalog/core';
import { characterCatalog } from '../src/catalog/character-catalog';
import { evaluateCharacter } from '../src/engine/character';
import { acquire, equip } from '../src/engine/inventory';
import { inventoryEffects } from '../src/engine/equipment';
import { barbarian, carried, entry, inventory, worn } from './seeds';
import { readFileSync } from 'node:fs';

test('lists Ring of Retribution once with APG ownership and a UE reprint', () => {
  expect(coreCatalog.items.filter(({ id }) => id === 'ring-of-retribution')).toHaveLength(1);
  expect(coreCatalog.sourceIdByKind.items['ring-of-retribution']).toBe('apg');
  expect(coreCatalog.reprintedIn.items?.['ring-of-retribution']).toEqual(['ue']);
});

test('item reprints retain identity and use the enabled source label', () => {
  const enabled = characterCatalog(coreCatalog, { disabledSources: ['apg'] });
  expect(enabled.items.find(({ id }) => id === 'ring-of-retribution')).toEqual(coreCatalog.items.find(({ id }) => id === 'ring-of-retribution'));
  expect(enabled.sourceByKind.items['ring-of-retribution']).toBe('Pathfinder RPG Ultimate Equipment');
  const off = characterCatalog(coreCatalog, { disabledSources: ['apg', 'ue'] });
  expect(off.items.some(({ id }) => id === 'ring-of-retribution')).toBe(false);
  expect(off.turnedOff['items:ring-of-retribution']).toBeDefined();
});

const must = <T extends { ok: boolean }>(result: T): Extract<T, { ok: true }> => {
  if (!result.ok) throw new Error(JSON.stringify(result));
  return result as Extract<T, { ok: true }>;
};
test('all 115 ledger rings resolve exactly once with the printed prices and weights', () => {
  const ledger = readFileSync(new URL('./fixtures/ring-ledger.md', import.meta.url), 'utf8');
  const rows = ledger.split('\n').filter((line) => line.startsWith('| ') && line.includes('`'));
  expect(rows).toHaveLength(87);
  for (const row of rows) {
    const [, name, rawId, price, weight, note] = row.split('|').map((cell) => cell.trim());
    const matches = coreCatalog.items.filter(({ id }) => id === rawId!.replaceAll('`', ''));
    expect(matches).toHaveLength(1);
    expect(matches[0]).toMatchObject({ name, type: 'wondrous', slot: 'ring', price: Number(price!.replaceAll(',', '')) * 100, weight: Number(weight) });
    expect(matches[0]!.note).toContain(note);
  }
  expect(coreCatalog.items.filter((item) => item.type === 'wondrous' && item.slot === 'ring')).toHaveLength(115);
  expect(coreCatalog.items.filter((item) => item.type === 'wondrous' && item.slot === 'ring' && coreCatalog.reprintedIn.items?.[item.id]?.includes('ue'))).toHaveLength(75);
});
test('a pair is one purchase or loot unit and the third equipped ring displaces the first', () => {
  const ids = { key: 'pair', id: 'buy', at: '2026-12-02T00:00:00Z' };
  const purchase = { itemId: 'communique-rings', quantity: 1, size: 'medium' as const };
  const bought = must(acquire(inventory([], 10_000_000), coreCatalog, purchase, ids)).inventory;
  expect(bought.coins).toBe(9_400_000);
  expect(bought.entries).toMatchObject([{ itemId: 'communique-rings', quantity: 1 }]);
  expect(must(acquire(inventory([]), coreCatalog, { ...purchase, free: true }, ids)).inventory.coins).toBe(0);
  let inv = inventory(['communique-rings', 'glittering-trinket-ring', 'scholars-ring'].map((id) => carried(id)));
  for (const key of ['e0', 'e1', 'e2']) inv = must(equip(inv, coreCatalog, key)).inventory;
  expect(inv.entries.map(({ location }) => location)).toEqual(['carried', 'equipped', 'equipped']);
  expect(JSON.parse(JSON.stringify(inv))).toEqual(inv);
});
test.each(['scholars-ring', 'ring-of-sacred-mistletoe', 'ring-of-the-sophisticate', 'ring-of-the-ecclesiarch', 'ring-of-the-sea-strider'])('%s applies its effects only while equipped', (id) => {
  const item = coreCatalog.items.find((item) => item.id === id);
  if (!item || item.type !== 'wondrous') {
    throw new Error(`Expected wondrous item: ${id}`);
  }
  expect(inventoryEffects(inventory([worn(id)]), coreCatalog).map(({ effect }) => effect)).toEqual(item.effects);
  expect(item.effects.length).toBeGreaterThan(0);
  expect(inventoryEffects(inventory([carried(id)]), coreCatalog)).toEqual([]);
});

test('ring bonuses have their printed values and competence bonuses do not stack', () => {
  const expected: Record<string, [string, number][]> = {
    'scholars-ring': [['knowledge-history', 5]],
    'ring-of-sacred-mistletoe': [['handle-animal', 2], ['knowledge-nature', 2]],
    'ring-of-the-sophisticate': [['sense-motive', 4], ['knowledge-local', 4]],
    'ring-of-the-ecclesiarch': [['diplomacy', 5], ['knowledge-religion', 5]],
    'ring-of-the-sea-strider': [['swim', 8]],
  };
  for (const [id, skills] of Object.entries(expected)) {
    const effects = inventoryEffects(inventory([worn(id)]), coreCatalog).map(({ effect }) => effect);
    expect(effects.filter(({ kind }) => kind === 'skill-modifier')).toEqual(skills.map(([skill, value]) => ({
      kind: 'skill-modifier', skill, value, bonusType: skill === 'swim' ? 'racial' : 'competence',
    })));
  }
  expect(inventoryEffects(inventory([worn('ring-of-the-sea-strider')]), coreCatalog).map(({ effect }) => effect))
    .toContainEqual({ kind: 'defense', defense: 'movement', label: 'Swim', value: 30 });
  const total = (copies: number) => {
    const choices = barbarian({
      advancement: [entry('barbarian', {}, { 'knowledge-history': 1 })],
      inventory: inventory(Array.from({ length: copies }, () => worn('scholars-ring'))),
    });
    return evaluateCharacter(coreCatalog, choices).skills.find(({ id }) => id === 'knowledge-history')?.total;
  };
  expect(total(0)).toBe(1);
  expect(total(1)).toBe(6);
  expect(total(2)).toBe(total(1));
});
