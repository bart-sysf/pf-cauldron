import { expect, test } from 'vitest';
import { coreCatalog } from '../src/catalog/core';

test('boots of speed is available from the Core catalog', () => {
  const boots = coreCatalog.items.find(({ id }) => id === 'boots-of-speed');
  expect(boots).toMatchObject({ type: 'wondrous', slot: 'feet', price: 1_200_000 });
  expect(boots?.activations?.[0]).toMatchObject({ id: 'speed', placement: 'worn', action: { kind: 'free' } });
  expect(boots?.activationResources?.['speed-rounds']).toMatchObject({ kind: 'round-pool', capacity: 10, reset: 'rest' });
});
