import { expect, it } from 'vitest';
import { coreCatalog } from '../src/catalog/core';
import { choiceOptionGroups } from '../src/engine/choice-option-groups';
import type { EvaluatedChoiceOption } from '../src/engine/choices';

function feat(id: string): EvaluatedChoiceOption {
  const { name } = coreCatalog.feats.find((feat) => feat.id === id)!;
  return { id, name, source: 'Test', detail: [] };
}

const dagger = feat('weapon-focus-dagger');
const rapier = feat('weapon-focus-rapier');
const finesse = feat('weapon-finesse');

it('groups concrete weapon variants while retaining their IDs, reasons and rank', () => {
  const greater = { ...feat('greater-weapon-focus-dagger'), reason: 'Requires Weapon Focus (Dagger)' };
  const rows = choiceOptionGroups([dagger, finesse, rapier, greater], '', coreCatalog.feats);
  expect(rows.map(({ key }) => key)).toEqual([
    'feat:weapon:weapon-focus', finesse.id, 'feat:weapon:greater-weapon-focus',
  ]);
  expect(rows[0]).toMatchObject({ label: 'Weapon Focus', children: [{ option: dagger }, { option: rapier }] });
  expect(rows[2]).toMatchObject({ label: 'Greater Weapon Focus', children: [{ option: greater }] });
});

it('matches a family or its concrete variant, including legacy names', () => {
  const shuriken = feat('weapon-focus-shuriken');
  expect(choiceOptionGroups([shuriken], '', coreCatalog.feats)[0]).toMatchObject({
    label: 'Weapon Focus', children: [{ option: shuriken }],
  });
  const family = choiceOptionGroups([rapier, shuriken, dagger], ' WEAPON FOCUS ', coreCatalog.feats);
  expect(family[0]).toMatchObject({ children: [{ option: rapier }, { option: shuriken }, { option: dagger }] });
  const variant = choiceOptionGroups([rapier, shuriken, dagger], 'Weapon Focus (Dagger)', coreCatalog.feats);
  expect(variant).toHaveLength(1);
  expect(variant[0]).toMatchObject({ children: [{ option: dagger }] });
  const legacy = choiceOptionGroups([rapier, shuriken, dagger], 'Weapon Focus Shuriken', coreCatalog.feats);
  expect(legacy[0]).toMatchObject({ children: [{ option: shuriken, indices: [0, 1, 2, 3, 4, 5, 6, 7] }] });
});

it.each([
  ['Armor Adept', 'armor-adept', 28],
  ['Weapon Adept', 'weapon-adept', 7],
  ['Equipment Trick', 'equipment-trick', 10],
  ['Spell Denial', 'spell-denial', 8],
  ['Divine Fighting Technique', 'divine-fighting-technique', 10],
])('recognizes the declared standalone %s family', (label, prefix, count) => {
  const options = coreCatalog.feats.filter(({ id }) => id.startsWith(prefix + '-')).map(({ id }) => feat(id));
  const standalone = coreCatalog.feats.map((feat) => feat.id.startsWith(prefix + '-')
    ? { ...feat, parameter: undefined } : feat);
  const rows = choiceOptionGroups(options, '', standalone);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({
    key: 'feat:standalone:' + prefix, label, children: options.map((option) => ({ option })),
  });
  expect(options).toHaveLength(count);
});

it('keeps trait records and their follow-up choices concrete', () => {
  const traits: EvaluatedChoiceOption[] = [
    { id: 'traditionalist-prime-ascended', name: 'Traditionalist (Prime Ascended)', source: 'Test', detail: [] },
    { id: 'child-of-the-temple', name: 'Child of the Temple', source: 'Test', detail: [], traitList: 'faith' },
    { id: 'child-of-the-temple-religion', name: 'Knowledge (Religion)', source: 'Test', detail: [] },
  ];
  expect(choiceOptionGroups(traits, '')).toEqual(traits.map((option) => ({
    kind: 'option', key: option.id, option, indices: [],
  })));
});

it.each([
  ['spell-denial-abjuration', 'feat:school:spell-denial'],
  ['divine-fighting-technique-desna', 'feat:deity:divine-fighting-technique'],
])('prefers the declared parameter for %s', (id, key) => {
  expect(choiceOptionGroups([feat(id)], '', coreCatalog.feats)[0]).toMatchObject({ key });
});

it('uses the unfiltered catalog for the family label and the active catalog for membership', () => {
  const shuriken = coreCatalog.feats.find(({ id }) => id === 'weapon-focus-shuriken')!;
  const base = { ...shuriken, id: 'weapon-focus', name: 'Weapon Focus Specialization', parameter: undefined };
  const evaluated = [feat(shuriken.id), dagger];
  const rows = choiceOptionGroups(evaluated, '', [shuriken], [shuriken, base, ...coreCatalog.feats]);
  expect(rows).toMatchObject([
    { key: 'feat:weapon:weapon-focus', label: base.name, children: [{ option: evaluated[0] }] },
    { kind: 'option', option: dagger },
  ]);
});
