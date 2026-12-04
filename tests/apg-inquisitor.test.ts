import { expect, it } from 'vitest';
import { characterCatalog } from '../src/catalog/character-catalog';
import { coreCatalog } from '../src/catalog/core';
import { evaluateAdvancement } from '../src/engine/progression';
import { scrollKinds, spellItemBasis } from '../src/engine/spell-items';
import { inventory, worn } from './seeds';
import { createCharacter, evaluateCharacter, type CharacterChoices } from '../src/engine/character';

const advance = (classId = 'inquisitor', favoredBenefit = 'hp') => ({
  classId, hitDieResult: 5, favoredBenefit, skillRanks: {}, picks: {}, replacements: [],
});
const inquisitor = (level = 1, extra: Partial<CharacterChoices> = {}): CharacterChoices => ({
  ...createCharacter(), generation: { method: 'manual' }, creationStep: null, classId: 'inquisitor',
  raceId: 'human', deityId: 'iomedae', alignment: 'Lawful Good', favoredClassIds: ['inquisitor'],
  baseScores: { str: 14, dex: 13, con: 12, int: 10, wis: 14, cha: 8 },
  picks: { 'favored-benefit': ['favored-hp'], 'inquisitor-domain:inquisitor:1': ['inquisitor-domain-war'] },
  advancement: Array.from({ length: level - 1 }, () => advance()), ...extra,
});
const sheet = (level = 1, extra: Partial<CharacterChoices> = {}) => evaluateCharacter(coreCatalog, inquisitor(level, extra));
const feature = (result: ReturnType<typeof sheet>, name: string) => result.features.find((entry) => entry.name === name);
const slot = (result: ReturnType<typeof sheet>, id: string) =>
  result.choiceGroups.flatMap(({ slots }) => slots).find((entry) => entry.id === id)!;

it('loads Inquisitor and its spells only with APG enabled', () => {
  const classes = coreCatalog.classes.map(({ name }) => name);
  expect(classes.slice(classes.indexOf('Fighter'), classes.indexOf('Fighter') + 5)).toEqual(['Fighter', 'Gunslinger', 'Inquisitor', 'Investigator', 'Magus']);
  const spells = coreCatalog.spells.filter(({ id, levels }) =>
    levels.inquisitor !== undefined && ['core', 'apg'].includes(coreCatalog.sourceIdByKind.spells[id]!));
  expect(spells).toHaveLength(201);
  expect(Object.fromEntries(spells.map(({ id, levels }) => [id, levels.inquisitor]))).toMatchObject({
    'cure-light-wounds': 1, 'geas-quest': 5, 'magic-weapon-greater': 3, bloodhound: 2, brand: 0, 'fester-mass': 6,
  });
  const choices = inquisitor(1, { disabledSources: ['apg'] });
  const disabled = characterCatalog(coreCatalog, choices);
  expect(disabled.classes.some(({ id }) => id === 'inquisitor')).toBe(false);
  expect(disabled.spells.some(({ id, levels }) => id === 'brand' || levels.inquisitor !== undefined)).toBe(false);
  expect(evaluateCharacter(disabled, choices).issues.map(({ message }) => message)).toContainEqual(expect.stringMatching(/Inquisitor.*turned off/));
});

it.each([['inquisitor', 'Inquisitors'], ['cleric', 'Clerics']])('names %s in deity alignment errors', (classId, name) => {
  expect(sheet(1, { classId, alignment: 'Chaotic Good' }).issues.map(({ message }) => message)).toContain(
    `${name} of Iomedae require one of these alignments: Lawful Good, Neutral Good, Lawful Neutral.`,
  );
});

it('grants proficiency with the deity weapon', () => {
  expect(sheet().proficiencies).toContain('longsword');
});

it.each([['Lawful Good', 'your alignment'], ['Lawful Neutral', 'Iomedae']])('restricts spell picks for %s', (alignment, subject) => {
  const result = sheet(1, { alignment });
  expect(slot(result, 'spells:inquisitor:1:0').allowed).toBe(4);
  const casting = result.progression.classHistory.find(({ id }) => id === 'inquisitor')?.casting;
  expect(result.characterClass?.progression?.casting?.mode).toBe('known');
  expect(casting).toMatchObject({ ability: 'wis', slots: [
    expect.objectContaining({ level: 0, atWill: true }),
    expect.objectContaining({ level: 1, base: 1, bonus: 1, extra: 0 }),
  ] });
  const first = slot(result, 'spells:inquisitor:1:1');
  expect(first.allowed).toBe(2);
  expect(first.options.find(({ id }) => id === 'protection-from-good')?.reason).toBe(`Evil spell: ${subject} is good`);
});

it('grants domain powers without requiring a cleric level', () => {
  const choices = inquisitor(1, { disabledSources: ['divine-anthology'] });
  const domains = slot(evaluateCharacter(characterCatalog(coreCatalog, choices), choices), 'inquisitor-domain:inquisitor:1').options;
  const subdomainIds = new Set(coreCatalog.choiceOptions.filter(({ subdomain }) => subdomain).map(({ id }) => id));
  expect(domains.filter(({ id }) => !subdomainIds.has(id))).toHaveLength(33);
  expect(domains.filter(({ id }) => subdomainIds.has(id))).toHaveLength(70);
  expect(feature(sheet(), 'Battle rage')).toMatchObject({ group: 'War', usesMax: 5, values: expect.arrayContaining([expect.objectContaining({ text: expect.stringContaining('+1') })]) });
  expect(feature(sheet(8), 'Weapon master')).toMatchObject({ group: 'War', usesMax: 8 });
});

it.each([true, false])('scales Air domain powers when inquisitor also holds Air: %s', (shared) => {
  const result = sheet(1, {
    classId: 'cleric', deityId: 'gozreh', alignment: 'Neutral',
    picks: { 'cleric-domain:cleric:1': ['cleric-domain-air'] },
    advancement: [
      advance('cleric'), advance('cleric'),
      { ...advance(), picks: shared ? { 'inquisitor-domain:inquisitor:1': ['inquisitor-domain-air'] } : {} },
      advance(), advance(),
    ],
  });
  expect(Boolean(feature(result, 'Electricity resistance'))).toBe(shared);
  expect(feature(result, 'Lightning arc')?.values.map(({ text }) => text).join(' ')).toContain(shared ? '1d6+3' : '1d6+1');
});

it('enforces teamwork prerequisites', () => {
  const choices = inquisitor(2, { picks: { 'level-one': ['lookout'] } });
  const third = evaluateAdvancement(coreCatalog, choices, evaluateCharacter(coreCatalog, choices), advance());
  const teamwork = third.groups.flatMap(({ slots }) => slots).find(({ id }) => id === 'inquisitor-teamwork-feat:inquisitor:3')!;
  expect(teamwork.options.filter(({ id }) => coreCatalog.sourceIdByKind['choice-options'][id] === 'apg')).toHaveLength(11);
  expect(teamwork.options.find(({ id }) => id === 'inquisitor-teamwork-lookout')?.reason).toBe('Already selected.');
  expect(teamwork.options.find(({ id }) => id === 'inquisitor-teamwork-outflank')?.reason).toBe('Requires base attack bonus +4.');
});

it('scales judgment uses, gaze, track and true judgment', () => {
  for (const [level, uses] of [[1, 1], [4, 2], [19, 7]]) expect(feature(sheet(level), 'Judgment')?.usesMax).toBe(uses);
  for (const [level, bonus] of [[1, 1], [6, 3]]) {
    expect(sheet(level).skills.find(({ id }) => id === 'intimidate')?.parts).toContainEqual(expect.objectContaining({ source: 'Stern gaze', value: bonus }));
  }
  for (const [level, value] of [[2, 1], [10, 5]]) {
    expect(sheet(level).conditionals).toContainEqual(expect.objectContaining({ target: 'skill:survival', value, vs: 'to follow or identify tracks' }));
  }
  expect(feature(sheet(20), 'True judgment')?.dc).toBe(22);
});

it.each([[1, 1, 1, 'magic', 2], [5, 2, 2, 'magic', 4], [10, 4, 3, 'opposed alignment', 8]])(
  'applies judgment choices at level %i', (level, damage, bonus, dr, resistance) => {
    const gear = inventory([worn('longsword', 'main')]);
    const base = sheet(level, { inventory: gear });
    const judging = (id: string) => sheet(level, { inventory: gear, activeStates: ['judgment', `judgment-${id}`] });
    expect(judging('destruction').equipment.weapons[0]?.damage).toBe(`1d8+${2 + damage}`);
    expect(judging('justice').stats.melee).toBe(base.stats.melee! + bonus);
    expect(judging('protection').stats.ac).toBe(base.stats.ac! + bonus);
    for (const save of ['fort', 'ref', 'will'] as const) expect(judging('purity').stats[save]).toBe(base.stats[save]! + bonus);
    expect(judging('resiliency').defenses.map(({ label }) => label)).toContain(`DR ${bonus}/${dr}`);
    expect(judging('resistance').defenses.map(({ label }) => label)).toContain(`Resist chosen energy ${resistance}`);
  },
);

it('counts the half-orc favored bonus every two picks and offers the human option', () => {
  const id = 'apg-favored-half-orc-inquisitor';
  const result = sheet(1, {
    raceId: 'half-orc', picks: { 'favored-benefit': [id] }, advancement: [advance('inquisitor', id)],
  });
  expect(result.conditionals).toContainEqual(expect.objectContaining({ target: 'skill:knowledge-arcana', value: 3, vs: 'to identify creatures' }));
  expect(result.skills.find(({ id }) => id === 'intimidate')?.parts).toContainEqual(expect.objectContaining({ source: expect.stringContaining('Intimidate and Knowledge'), value: 1 }));
  expect(slot(sheet(), 'favored-benefit').options).toContainEqual(expect.objectContaining({ name: '+1 inquisitor spell known' }));
});

it('blocks opposed spells in swaps and offers divine inquisitor spell items', () => {
  const choices = inquisitor(4, { picks: { 'spells:inquisitor:1:1': ['bless'] } });
  const current = evaluateCharacter(coreCatalog, choices);
  const fifth = evaluateAdvancement(coreCatalog, choices, current, advance());
  const options = fifth.replacementChoices.find(({ previousId }) => previousId === 'bless')?.options;
  expect(options).toContain('cure-light-wounds');
  expect(options).not.toContain('protection-from-good');

  const brand = coreCatalog.spells.find(({ id }) => id === 'brand')!;
  expect(scrollKinds(brand)).toEqual(['divine']);
  expect(spellItemBasis(coreCatalog, brand, 'wand')).toEqual({ level: 0, minCl: 1 });
});
