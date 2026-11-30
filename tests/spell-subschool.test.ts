import { expect, test } from 'vitest';
import { documentSchema } from '../src/catalog/schema';

const spell = { id: 'test-spell', name: 'Test spell', school: 'conjuration', descriptors: [], levels: { alchemist: 5 } };
const document = (entry: object) => ({ kind: 'spells', entries: [entry] });

test('accepts an optional healing subschool without changing the base school', () => {
  const parsed = documentSchema.safeParse(document({ ...spell, subschool: 'healing' }));
  expect(parsed.success).toBe(true);
  if (parsed.success) expect(parsed.data).toMatchObject({ entries: [{ school: 'conjuration', subschool: 'healing' }] });
});

test('keeps legacy spell records without a subschool portable', () => {
  expect(documentSchema.parse(document(spell))).toEqual(document(spell));
});

test.each(['', 'unknown', 1, null])('rejects malformed subschool %j', (subschool) => {
  expect(documentSchema.safeParse(document({ ...spell, subschool })).success).toBe(false);
});
