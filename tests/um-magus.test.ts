import { expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { characterCatalog } from '../src/catalog/character-catalog';
import { coreCatalog } from '../src/catalog/core';
import { createCharacter, emptySession, evaluateCharacter, type CharacterChoices } from '../src/engine/character';
import { evaluateCompanion } from '../src/engine/companion';
import { eligibleSpells, scrollKindFor } from '../src/engine/crafting';
import { exportDocument } from '../src/engine/export-file';
import { scribe, spellbookIds, spellbookPages } from '../src/engine/inventory';
import { evaluateAdvancement } from '../src/engine/progression';
import { featSubject, firstPrerequisite } from '../src/engine/prerequisites';
import { spellItemBasis } from '../src/engine/spell-items';
import { prepare, prepContext } from '../src/engine/spell-preparation';
import { createCharacterStorage } from '../src/storage/character-storage';
import { entry, inventory } from './seeds';

function magus(extra: Partial<CharacterChoices> = {}): CharacterChoices {
  return {
    ...createCharacter(), generation: { method: 'manual' }, creationStep: null,
    classId: 'magus', raceId: 'human', alignment: 'Neutral', favoredClassIds: ['magus'],
    baseScores: { str: 14, dex: 12, con: 12, int: 18, wis: 10, cha: 10 },
    ...extra,
  };
}

function sheet(choices: CharacterChoices) {
  return evaluateCharacter(characterCatalog(coreCatalog, choices), choices);
}

const history = (choices: CharacterChoices) => sheet(choices).progression.classHistory.find(({ id }) => id === 'magus');
const arcana = (level: number, id: string, extra: Record<string, string[]> = {}) => entry('magus', {
  [`magus-arcana:magus:${level}`]: [`magus-arcana-${id}`], ...extra,
});

it('loads exactly the printed Magus spell list and retains canonical owners', () => {
  const spells = characterCatalog(coreCatalog, { disabledSources: ['arg', 'uc', 'ui', 'uw', 'adventurers-armory-2', 'arcane-anthology', 'divine-anthology'] }).spells;
  expect(Array.from({ length: 7 }, (_, level) => spells.filter(({ levels }) => levels.magus === level).length))
    .toEqual([15, 26, 27, 32, 24, 18, 22]);
  expect(coreCatalog.sourceIdByKind.spells['shocking-grasp']).toBe('core');
  expect(coreCatalog.sourceIdByKind.spells.vanish).toBe('apg');
  expect(coreCatalog.spells.find(({ id }) => id === 'mage-armor')?.levels.magus).toBeUndefined();
  const always = characterCatalog(coreCatalog, magus({ disabledSources: ['um'] })).spells.find(({ id }) => id === 'shocking-grasp')!;
  expect(always.levels.magus).toBeUndefined();
  expect(always.levels.wizard).toBe(1);
});

const slots = [
  [3, 1], [4, 2], [4, 3], [4, 3, 1], [4, 4, 2], [5, 4, 3], [5, 4, 3, 1], [5, 4, 4, 2],
  [5, 5, 4, 3], [5, 5, 4, 3, 1], [5, 5, 4, 4, 2], [5, 5, 5, 4, 3], [5, 5, 5, 4, 3, 1],
  [5, 5, 5, 4, 4, 2], [5, 5, 5, 5, 4, 3], [5, 5, 5, 5, 4, 3, 1], [5, 5, 5, 5, 4, 4, 2],
  [5, 5, 5, 5, 5, 4, 3], [5, 5, 5, 5, 5, 5, 4], [5, 5, 5, 5, 5, 5, 5],
];

it.each(slots.map((expected, index) => ({ level: index + 1, expected })))('uses printed progression at level $level', ({ level, expected }) => {
  const result = history(magus({ advancement: Array.from({ length: level - 1 }, () => entry('magus')) }));
  expect(result?.casting?.slots.map(({ base }) => base).slice(0, expected.length)).toEqual(expected);
  expect(result?.casting?.slots.slice(expected.length).every(({ accessible }) => !accessible)).toBe(true);
  expect(result?.casting?.casterLevel).toBe(level);
});

it('provides a first-level book and slots when multiclassing from a specialist Wizard', () => {
  const choices = magus({
    classId: 'wizard', picks: {
      'wizard-school:wizard:1': ['wizard-school-evocation'],
      'wizard-opposition:wizard:1': ['wizard-opposition-conjuration', 'wizard-opposition-illusion'],
      'spells:wizard:1:1': ['mage-armor'],
    },
    advancement: [entry('magus', { 'spells:magus:1:1': ['shocking-grasp'] })],
  });
  expect(history(choices)?.casting?.granted).toHaveLength(15);
  expect(history(choices)?.casting?.learned.map(({ id }) => id)).toEqual(['shocking-grasp']);
  expect(history(choices)?.casting?.slots.slice(0, 2)).toMatchObject([
    { base: 3, bonus: 0, extra: 0, atWill: true }, { base: 1, bonus: 1, extra: 0 },
  ]);
});

it('only retains a borrowed spell while its own arcana and spell pick are effective', () => {
  const choices = magus({ advancement: [
    entry('magus'), arcana(3, 'spell-blending-one', { 'spells:magus:3:blend': ['mage-armor'] }),
  ] });
  expect(history(choices)?.casting).toMatchObject({
    spellLevels: { 'mage-armor': 1 }, magusSpellOrigins: { 'mage-armor': 'spell-blending' },
  });
  choices.advancement[1].picks['magus-arcana:magus:3'] = ['magus-arcana-concentrate'];
  expect(history(choices)?.casting?.learned.map(({ id }) => id)).not.toContain('mage-armor');
  expect(choices.advancement[1].picks['spells:magus:3:blend']).toEqual(['mage-armor']);
});

it('recovers saved Magus levels and source-specific book picks when re-enabled', () => {
  const choices = magus({
    picks: { 'spells:magus:1:1': ['shocking-grasp', 'vanish'] },
    advancement: [entry('magus')], disabledSources: ['um'],
  });
  expect(history(choices)).toBeUndefined();
  expect(sheet(choices).issues.map(({ message }) => message)).toContainEqual(expect.stringMatching(/Magus.*turned off/));
  expect(history({ ...choices, disabledSources: ['apg'] })?.casting?.learned.map(({ id }) => id))
    .toEqual(['shocking-grasp']);
  expect(history({ ...choices, disabledSources: [] })?.casting?.learned.map(({ id }) => id))
    .toEqual(expect.arrayContaining(['shocking-grasp', 'vanish']));
  expect(choices.picks['spells:magus:1:1']).toEqual(['shocking-grasp', 'vanish']);
});

it('uses one familiar selection and sums effective Magus and Wizard levels', () => {
  const choices = magus({ advancement: [
    entry('magus'), arcana(3, 'familiar', { 'magus-familiar:magus:3': ['magus-familiar-cat'] }),
    entry('wizard', { 'wizard-bond:wizard:1': ['wizard-bond-familiar'] }),
  ] });
  expect(evaluateCompanion(coreCatalog, choices, sheet(choices))).toMatchObject({ kind: 'familiar', level: 4 });
});

it('covers the 20 printed arcana, with 10 maneuver options and repeatable Spell Blending', () => {
  const options = coreCatalog.choiceOptions.filter(({ grantId }) => grantId === 'magus-arcana');
  const baseOptions = options.filter(({ id }) => !id.startsWith('magus-arcana-maneuver-mastery-') && id !== 'magus-arcana-spell-blending-two');
  expect(baseOptions).toHaveLength(19);
  expect(options.filter(({ id }) => id.startsWith('magus-arcana-maneuver-mastery-'))).toHaveLength(10);
  expect(options.filter(({ repeatable }) => repeatable).map(({ id }) => id))
    .toEqual(['magus-arcana-spell-blending-one', 'magus-arcana-spell-blending-two']);
  const choices = magus({ advancement: [
    entry('magus'), arcana(3, 'spell-blending-two', { 'spells:magus:3:blend': ['message', 'mending'] }),
    entry('magus'), entry('magus'), arcana(6, 'spell-blending-two', { 'spells:magus:6:blend': ['mage-armor', 'charm-person'] }),
  ] });
  const spells = history(choices)?.casting;
  expect(spells?.spellLevels).toEqual({ message: 0, mending: 0, 'mage-armor': 1, 'charm-person': 1 });
  expect(spells?.learned.map(({ id }) => id)).toEqual(expect.arrayContaining(Object.keys(spells!.spellLevels!)));
});

it('restricts Fighter Training to feat picks from Magus 10 and keeps bonus feat prerequisites', () => {
  const feat = coreCatalog.feats.find(({ id }) => id === 'spell-mastery')!;
  const rule = { kind: 'minimum-class-level', id: 'fighter', value: 7 } as const;
  const classes = (level: number) => ({ classLevels: new Map([['magus', level], ['fighter', 2]]) });
  expect(firstPrerequisite(coreCatalog, [rule], classes(9), featSubject(feat))).toMatch(/Fighter level 7/);
  expect(firstPrerequisite(coreCatalog, [rule], classes(10), featSubject(feat))).toBeUndefined();
  expect(firstPrerequisite(coreCatalog, [rule], classes(10))).toMatch(/Fighter level 7/);
  const choices = magus({ advancement: Array.from({ length: 3 }, () => entry('magus')) });
  const draft = evaluateAdvancement(coreCatalog, choices, sheet(choices), entry('magus'));
  const bonus = draft.groups.flatMap(({ slots }) => slots).find(({ id }) => id === 'magus-bonus:magus:5')!;
  expect(bonus.options.map(({ id }) => id)).toEqual(expect.arrayContaining(['weapon-finesse', 'scribe-scroll', 'rime-spell']));
  expect(bonus.options.map(({ id }) => id)).not.toContain('spell-mastery');
  expect(bonus.options.find(({ id }) => id === 'weapon-specialization-scimitar')?.reason).toBeDefined();
});

it('scribes a shared spell separately per class using each native level and preserves old Wizard records', () => {
  const choices = magus({ inventory: inventory([], 20000), advancement: [
    ...Array.from({ length: 3 }, () => entry('magus')),
    ...Array.from({ length: 4 }, () => entry('wizard')),
  ] });
  const catalog = characterCatalog(coreCatalog, choices);
  const out = scribe(choices.inventory!, catalog, 'mirror-image', 'scroll', {}, { id: 'wizard', at: 'now', key: 'wizard' });
  if (!out.ok) throw new Error(out.message);
  const wizardBook = spellbookIds({ inventory: out.inventory }, catalog, undefined);
  expect(wizardBook.has('mirror-image')).toBe(true);
  expect(spellbookIds({ inventory: out.inventory }, catalog, undefined, 'magus').has('mirror-image')).toBe(false);
  const second = scribe(out.inventory, catalog, 'mirror-image', 'scroll', {}, { id: 'magus', at: 'now', key: 'magus' }, 'magus');
  if (!second.ok) throw new Error(second.message);
  expect(second.inventory.coins).toBe(12000);
  expect(second.inventory.log[0].spellbookClass).toBeUndefined();
  expect(second.inventory.log[1].spellbookClass).toBe('magus');
  const books = { inventory: second.inventory };
  expect(spellbookPages(catalog, spellbookIds(books, catalog, undefined, 'magus'), 'magus')).toBe(2);
  expect(spellbookPages(catalog, spellbookIds(books, catalog, undefined))).toBe(2);
  expect(scribe(second.inventory, catalog, 'mirror-image', 'scroll', {}, { id: 'duplicate', at: 'now', key: 'd' }, 'magus').ok).toBe(false);
  const current = { ...choices, inventory: second.inventory };
  const result = sheet(current);
  for (const owner of ['wizard', 'magus']) {
    const ctx = prepContext(catalog, current, result.progression, owner)!;
    expect(prepare([], 'mirror-image', { level: 2, slot: 'regular' }, {}, ctx).ok).toBe(true);
  }
});

it('can prepare and craft native Magus spells, and keeps borrowed spells out of Magus recipes', () => {
  const choices = magus({
    picks: { 'spells:magus:1:1': ['shocking-grasp'] },
    advancement: [
      entry('magus'), arcana(3, 'spell-blending-one', { 'spells:magus:3:blend': ['mage-armor'] }),
      ...Array.from({ length: 3 }, () => entry('magus')),
      entry('magus', { 'spells:magus:7:book': ['force-hook-charge'] }),
    ],
  });
  const catalog = characterCatalog(coreCatalog, choices);
  const result = sheet(choices);
  const ctx = prepContext(catalog, choices, result.progression, 'magus')!;
  expect(prepare([], 'mage-armor', { level: 1, slot: 'regular' }, {}, ctx).ok).toBe(true);
  const spells = eligibleSpells(catalog, choices, result, 'scroll', 'magus').map(({ spell }) => spell.id);
  expect(spells).toContain('force-hook-charge');
  expect(spells).not.toContain('mage-armor');
  expect(scrollKindFor('magus')).toBe('arcane');
  const native = catalog.spells.find(({ id }) => id === 'force-hook-charge')!;
  expect(spellItemBasis(catalog, native, 'scroll', 'arcane')).toEqual({ level: 3, minCl: 7 });
});

it('round-trips disabled Magus choices with temporary preparations, enhancement and a scribe transaction', () => {
  const choices = magus({
    disabledSources: ['um'],
    inventory: { ...inventory([]), log: [{ kind: 'scribe', spellId: 'mirror-image', spellbookClass: 'magus',
      source: 'scroll', cp: 0, label: 'Scribed Mirror Image', id: 'scribe', at: '2026-11-29T00:00:00Z' }] },
    session: { ...emptySession(), magus: { knowledge: ['shield'], enhancement: { key: 'scimitar', bonus: 1, abilities: ['keen'], rounds: 7 } } },
    spells: { favorites: [], classes: { magus: { prepared: [{ spellId: 'shield', slotLevel: 1, slot: 'regular', knowledgePool: true }], saved: [] } } },
  });
  const storage = createCharacterStorage({ indexedDB: new IDBFactory(), rulesetVersion: 'pf1e:magus-tests', sourceVersions: { um: '1.0.0' } });
  const file = exportDocument(storage.exportRecord('magus', choices), '1', new Date());
  expect(storage.readImport(JSON.stringify(file))).toMatchObject({ ok: true, choices });
  file.record.choices.session!.magus!.enhancement!.abilities = ['keen', 'keen'];
  expect(storage.readImport(JSON.stringify(file))).toMatchObject({ ok: false });
});

it('makes Greater Spell Access choices even without the Intelligence score to cast those spells', () => {
  const choices = magus({
    baseScores: { str: 14, dex: 12, con: 12, int: 11, wis: 10, cha: 10 },
    advancement: Array.from({ length: 17 }, () => entry('magus')),
  });
  const draft = evaluateAdvancement(coreCatalog, choices, sheet(choices), entry('magus', {
    'spells:magus:19:access:1': ['mage-armor', 'charm-person'],
    'spells:magus:19:access:6': ['dispel-magic-greater', 'analyze-dweomer'],
  }));
  const grants = draft.groups.flatMap(({ slots }) => slots).filter(({ id }) => id.startsWith('spells:magus:19:access:'));
  expect(grants.map(({ allowed }) => allowed)).toEqual([2, 2, 2, 2, 2, 2, 2]);
  expect(grants[6].selected).toMatchObject([{ effective: false }, { effective: true }]);
  const leveled = { ...choices, advancement: [...choices.advancement, entry('magus', {
    'spells:magus:19:access:1': ['mage-armor', 'charm-person'],
    'spells:magus:19:access:6': ['analyze-dweomer'],
  })] };
  const casting = history(leveled)?.casting;
  expect(casting?.magusSpellOrigins?.['mage-armor']).toBe('greater-spell-access');
  expect(casting?.spellLevels?.['analyze-dweomer']).toBe(6);
  expect(casting?.slots[6].accessible).toBe(false);
});
