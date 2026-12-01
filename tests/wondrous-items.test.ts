import { expect, it } from 'vitest';
import { coreCatalog } from '../src/catalog/core';

it('stone of alarm is a slotless Core magic item', () => {
  expect(coreCatalog.items.find(({ id }) => id === 'stone-of-alarm')).toMatchObject({
    type: 'gear', section: 'wondrous', price: 270000, weight: 2,
  });
  expect(coreCatalog.sourceIdByKind.items['stone-of-alarm']).toBe('core');
});
