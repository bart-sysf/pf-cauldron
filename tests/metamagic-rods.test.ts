import { readFileSync } from 'node:fs';
import { characterCatalog } from '../src/catalog/character-catalog';
import { expect, test } from 'vitest';
import { coreCatalog } from '../src/catalog/core';

test('lists the lesser empower rod with Core ownership and a UE reprint', () => {
  const id = 'metamagic-rod-empower-lesser';
  expect(coreCatalog.items.filter((item) => item.id === id)).toMatchObject([{ price: 900_000, weight: 5 }]);
  expect(coreCatalog.sourceIdByKind.items[id]).toBe('core');
  expect(coreCatalog.reprintedIn.items?.[id]).toEqual(['ue']);
});

test('all 96 rods match the printed grades, ownership and spell level limits', () => {
  const families = JSON.parse(readFileSync(new URL('./fixtures/metamagic-rods.json', import.meta.url), 'utf8')) as {
    owner: string; family: string; familyName: string; power: string; kind: string; prices: number[];
  }[];
  expect(families).toHaveLength(32);
  for (const family of families) for (const [index, grade] of ['lesser', 'normal', 'greater'].entries()) {
    const id = `metamagic-rod-${family.family}-${grade}`;
    const items = coreCatalog.items.filter((item) => item.id === id);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ name: `Metamagic rod, ${family.familyName}${index === 1 ? '' : `, ${grade}`}`,
      price: family.prices[index], weight: 5, activationResources: { 'metamagic-uses': { capacity: 3, reset: 'rest' } },
      activations: [{ id: 'apply', name: `Apply ${family.power}`, action: { kind: family.kind }, placement: 'held' }],
    });
    expect(items[0]!.activations?.[0]?.outcomes.map(({ id }) => id)).toEqual(Array.from({ length: 4 + 3 * index }, (_, n) => `level-${n}`));
    expect(coreCatalog.sourceIdByKind.items[id]).toBe(family.owner);
    expect(coreCatalog.reprintedIn.items?.[id]).toEqual(family.owner === 'ue' ? undefined : ['ue']);
  }
  const id = 'metamagic-rod-elemental-fire-lesser';
  expect(characterCatalog(coreCatalog, { disabledSources: ['apg'] }).sourceByKind.items[id]).toBe('Pathfinder RPG Ultimate Equipment');
  expect(characterCatalog(coreCatalog, { disabledSources: ['apg', 'ue'] }).turnedOff[`items:${id}`]).toBeDefined();
});
