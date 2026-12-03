import { expect, it } from 'vitest';
import { characterCatalog } from '../src/catalog/character-catalog';
import { coreCatalog } from '../src/catalog/core';
import { createCharacter, emptySession, evaluateCharacter, type CharacterChoices } from '../src/engine/character';
import { printSheet } from '../src/engine/print-sheet';
import { endEncounter, startEncounter } from '../src/engine/session';
import { inventoryOf, owned } from './helpers';

type Fixture = {
  abilities: Record<string, number>; type: string; subtypes: string[]; size: 'small' | 'medium'; speed: number;
  languages: string[]; bonusLanguages: string[]; traits: string[];
};

// The ARG uncommon races ledger. Trait suffixes are in catalog order.
const races: Record<string, Fixture> = {
  changeling: {
    abilities: { wis: 2, cha: 2, con: -2 }, type: 'humanoid', subtypes: ['changeling'], size: 'medium', speed: 30,
    languages: ['common'], bonusLanguages: ['aklo', 'draconic', 'dwarven', 'elven', 'giant', 'gnoll', 'goblin', 'orc'],
    traits: ['darkvision', 'claws', 'natural-armor', 'hag-racial-trait'],
  },
  duergar: {
    abilities: { con: 2, wis: 2, cha: -4 }, type: 'humanoid', subtypes: ['dwarf'], size: 'medium', speed: 20,
    languages: ['common', 'dwarven', 'undercommon'], bonusLanguages: ['aklo', 'draconic', 'giant', 'goblin', 'orc', 'terran'],
    traits: ['slow-and-steady', 'darkvision', 'immunities', 'stability', 'enlarge-person', 'invisibility', 'light-sensitivity'],
  },
  gillman: {
    abilities: { con: 2, cha: 2, wis: -2 }, type: 'humanoid', subtypes: ['aquatic'], size: 'medium', speed: 30,
    languages: ['common', 'aboleth'], bonusLanguages: ['aklo', 'aquan', 'draconic', 'elven'],
    traits: ['amphibious', 'swim', 'enchantment-resistance', 'water-dependent'],
  },
  grippli: {
    abilities: { dex: 2, wis: 2, str: -2 }, type: 'humanoid', subtypes: ['grippli'], size: 'small', speed: 30,
    languages: ['common', 'grippli'], bonusLanguages: ['boggard', 'draconic', 'elven', 'gnome', 'goblin', 'sylvan'],
    traits: ['darkvision', 'camouflage', 'climb', 'swamp-stride', 'weapon-familiarity'],
  },
  kitsune: {
    abilities: { dex: 2, cha: 2, str: -2 }, type: 'humanoid', subtypes: ['kitsune', 'shapechanger'], size: 'medium', speed: 30,
    languages: ['common', 'sylvan'], bonusLanguages: ['aklo', 'celestial', 'elven', 'gnome', 'tengu'],
    traits: ['low-light-vision', 'change-shape', 'agile', 'kitsune-magic', 'dancing-lights', 'natural-weapons'],
  },
  merfolk: {
    abilities: { dex: 2, con: 2, cha: 2 }, type: 'humanoid', subtypes: ['aquatic'], size: 'medium', speed: 5,
    languages: ['common', 'aquan'], bonusLanguages: ['aboleth', 'aklo', 'draconic', 'elven', 'sylvan'],
    traits: ['amphibious', 'swim', 'low-light-vision', 'armor', 'legless'],
  },
  nagaji: {
    abilities: { str: 2, cha: 2, int: -2 }, type: 'humanoid', subtypes: ['reptilian'], size: 'medium', speed: 30,
    languages: ['common', 'draconic'], bonusLanguages: ['abyssal', 'aklo', 'celestial', 'giant', 'infernal', 'sylvan'],
    traits: ['low-light-vision', 'armored-scales', 'resistant', 'serpents-sense'],
  },
  samsaran: {
    abilities: { int: 2, wis: 2, con: -2 }, type: 'humanoid', subtypes: ['samsaran'], size: 'medium', speed: 30,
    languages: ['common', 'samsaran'], bonusLanguages: ['abyssal', 'aquan', 'auran', 'celestial', 'draconic', 'giant', 'ignan', 'infernal', 'nagaji', 'tengu', 'terran'],
    traits: ['low-light-vision', 'lifebound', 'samsaran-magic', 'comprehend-languages', 'deathwatch', 'stabilize', 'shards-of-the-past'],
  },
  strix: {
    abilities: { dex: 2, cha: -2 }, type: 'humanoid', subtypes: ['strix'], size: 'medium', speed: 30,
    languages: ['strix'], bonusLanguages: ['auran', 'common', 'draconic', 'giant', 'gnome', 'goblin', 'infernal'],
    traits: ['low-light-vision', 'darkvision', 'flight', 'hatred', 'nocturnal', 'suspicious'],
  },
  suli: {
    abilities: { str: 2, cha: 2, int: -2 }, type: 'outsider', subtypes: ['native'], size: 'medium', speed: 30,
    languages: ['common'], bonusLanguages: ['aquan', 'auran', 'draconic', 'ignan', 'terran'],
    traits: ['low-light-vision', 'negotiator', 'elemental-assault', 'energy-resistance'],
  },
  svirfneblin: {
    abilities: { str: -2, dex: 2, wis: 2, cha: -4 }, type: 'humanoid', subtypes: ['gnome'], size: 'small', speed: 20,
    languages: ['gnome', 'undercommon'], bonusLanguages: ['aklo', 'common', 'draconic', 'dwarven', 'elven', 'giant', 'goblin', 'orc', 'terran'],
    traits: ['defensive-training', 'senses', 'fortunate', 'skilled', 'hatred', 'stonecunning', 'spell-resistance',
      'svirfneblin-magic', 'blindness-deafness', 'blur', 'disguise-self'],
  },
  vanara: {
    abilities: { dex: 2, wis: 2, cha: -2 }, type: 'humanoid', subtypes: ['vanara'], size: 'medium', speed: 30,
    languages: ['common', 'vanaran'], bonusLanguages: ['aklo', 'celestial', 'elven', 'gnome', 'goblin', 'sylvan'],
    traits: ['low-light-vision', 'climb', 'nimble', 'prehensile-tail'],
  },
  vishkanya: {
    abilities: { dex: 2, cha: 2, wis: -2 }, type: 'humanoid', subtypes: ['vishkanya'], size: 'medium', speed: 30,
    languages: ['common', 'vishkanya'], bonusLanguages: ['aklo', 'draconic', 'elven', 'goblin', 'sylvan', 'undercommon'],
    traits: ['low-light-vision', 'keen-senses', 'limber', 'poison-resistance', 'poison-use', 'toxic', 'weapon-familiarity'],
  },
  wayang: {
    abilities: { dex: 2, int: 2, wis: -2 }, type: 'humanoid', subtypes: ['wayang'], size: 'small', speed: 20,
    languages: ['common', 'wayang'], bonusLanguages: ['abyssal', 'aklo', 'draconic', 'goblin', 'infernal', 'nagaji', 'samsaran', 'tengu'],
    traits: ['darkvision', 'light-and-dark', 'lurker', 'shadow-magic', 'ghost-sound', 'pass-without-trace', 'ventriloquism', 'shadow-resistance'],
  },
};
const character = (raceId: string, extra: Partial<CharacterChoices> = {}): CharacterChoices => ({
  ...createCharacter(), generation: { method: 'manual' }, creationStep: null, name: 'Aster Vale', raceId, classId: 'fighter',
  alignment: 'Neutral', favoredClassIds: ['fighter'],
  baseScores: { str: 14, dex: 10, con: 10, int: 14, wis: 10, cha: 10 }, ...extra,
});
const sheet = (choices: CharacterChoices) => evaluateCharacter(characterCatalog(coreCatalog, choices), choices);
const advancement = (level: number) => Array.from({ length: level - 1 }, () => ({
  classId: 'fighter', hitDieResult: 1, skillRanks: {}, picks: {}, replacements: [],
}));
const feature = (result: ReturnType<typeof sheet>, id: string) => result.features.find((entry) => entry.id === id);
const skill = (result: ReturnType<typeof sheet>, id: string) => result.skills.find((entry) => entry.id === id);
const weapon = (result: ReturnType<typeof sheet>, id: string) => result.equipment.weapons.find(({ key }) => key === id);
const slot = (result: ReturnType<typeof sheet>, id: string) => result.choiceGroups.find((group) => group.id === id)?.slots[0];

function expectRace(id: string, { abilities, traits, ...expected }: Fixture) {
  const race = coreCatalog.races.find((entry) => entry.id === id);
  expect(race, id).toBeDefined();
  expect(race).toMatchObject(expected);
  expect(race?.openBonusLanguages ?? false).toBe(false);
  expect(coreCatalog.sourceIdByKind.races[id]).toBe('arg');
  const adjustments = Object.fromEntries(race!.effects.flatMap((effect) => effect.kind === 'ability-adjustment' ? [[effect.ability, effect.value]] : []));
  expect(adjustments).toEqual(abilities);
  const features = coreCatalog.features.filter(({ source }) => source.kind === 'race' && source.raceId === id);
  expect(features.map(({ id }) => id)).toEqual(traits.map((suffix) => `${id}-${suffix}`));
  expect(race?.features).toEqual(features.map(({ name }) => name));
}

it('lists the merfolk with its swim speed and legless trait', () => {
  expectRace('merfolk', races.merfolk);
  const merfolk = sheet(character('merfolk', { classId: 'wizard', favoredClassIds: ['wizard'] }));
  expect(merfolk.stats).toMatchObject({ speed: 5, ac: 13 });
  expect(merfolk.defenses).toEqual(expect.arrayContaining([
    expect.objectContaining({ kind: 'movement', label: expect.stringMatching(/Swim.*50/) }),
    expect.objectContaining({ kind: 'immunity', label: 'Immune: Trip' }),
  ]));
  expect(skill(merfolk, 'swim')).toMatchObject({ total: 10, classSkill: false });
});

it.each(Object.entries(races).filter(([id]) => id !== 'merfolk'))('matches the %s ledger entry', expectRace);

it('applies the svirfneblin spell resistance, senses, dodge bonus and saves', () => {
  const result = sheet(character('svirfneblin', { advancement: advancement(5) }));
  expect(result.stats).toMatchObject({ speed: 20, ac: 14, fort: 6, ref: 4, will: 4 });
  expect(result.defenses).toEqual(expect.arrayContaining([
    expect.objectContaining({ kind: 'sense', label: expect.stringMatching(/Darkvision.*120/) }),
    expect.objectContaining({ kind: 'sr', label: expect.stringContaining('16') }),
  ]));
});

it('tracks Toxic from Constitution and character level', () => {
  for (const [con, usesMax, dc] of [[12, 1, 13], [16, 3, 15]]) {
    const choices = character('vishkanya', { advancement: advancement(4) });
    choices.baseScores.con = con;
    expect(feature(sheet(choices), 'vishkanya-toxic')).toMatchObject({ usesMax, usesPer: 'day', dc });
  }
});

it.each([['gillman', 30, 10], ['undine', 30, 9]])('adds the %s swim bonus', (id, speed, total) => {
  const result = sheet(character(id, { classId: 'wizard', favoredClassIds: ['wizard'] }));
  expect(skill(result, 'swim')).toMatchObject({ total, classSkill: true });
  expect(result.defenses).toContainEqual(expect.objectContaining({ kind: 'movement', label: expect.stringMatching(new RegExp(`Swim.*${speed}`)) }));
});

it.each(['grippli', 'vanara'])('adds the %s climb bonus without adding a class skill', (id) => {
  const choices = character(id, { classId: 'wizard', favoredClassIds: ['wizard'] });
  choices.baseScores.str = 10;
  const result = sheet(choices);
  expect(skill(result, 'climb')).toMatchObject({ total: id === 'grippli' ? 7 : 8, classSkill: false });
  expect(result.defenses).toContainEqual(expect.objectContaining({ kind: 'movement', label: expect.stringMatching(/Climb.*20/) }));
});

it('grants strix flight and keeps an armored duergar at full speed', () => {
  expect(sheet(character('strix')).defenses).toContainEqual(expect.objectContaining({
    kind: 'movement', label: 'Fly 60 ft. (average)',
  }));
  const duergar = sheet(character('duergar', { inventory: inventoryOf([owned('chainmail', 'equipped')]) }));
  expect(duergar.stats.speed).toBe(20);
  expect(duergar.defenses.filter(({ kind }) => kind === 'immunity').map(({ label }) => label)).toEqual(['Immune: Paralysis', 'Immune: Phantasms', 'Immune: Poison']);
});

it('shows two primary claws or two secondary claws while gripping a weapon', () => {
  const choices = character('changeling');
  expect(weapon(sheet(choices), 'natural-claw')).toMatchObject({ name: 'Claws', attacks: [3, 3], damage: '1d4+2' });
  choices.inventory = inventoryOf([owned('longsword', 'equipped', { grip: 'main' })]);
  expect(weapon(sheet(choices), 'natural-claw')).toMatchObject({
    attacks: [-2, -2], damage: '1d4+1', notes: expect.arrayContaining(['Secondary while wielding weapons']),
  });
});

it('exchanges the kitsune bite for the situational human disguise bonus', () => {
  const choices = character('kitsune');
  choices.baseScores.str = 16;
  expect(weapon(sheet(choices), 'natural-bite')).toMatchObject({ attacks: [3], damage: '1d4+3' });
  choices.activeStates = ['kitsune-human-form'];
  const result = sheet(choices);
  expect(result.states).toContainEqual(expect.objectContaining({ id: 'kitsune-human-form', active: true }));
  expect(feature(result, 'kitsune-change-shape')?.state).not.toHaveProperty('encounter');
  expect(weapon(result, 'natural-bite')).toBeUndefined();
  expect(result.conditionals).toContainEqual(expect.objectContaining({
    target: 'skill:disguise', value: 10, vs: 'to appear human', bonusType: 'racial',
  }));
  expect(skill(result, 'disguise')?.total).toBe(1);
  choices.session = startEncounter(emptySession());
  expect(endEncounter(coreCatalog, choices, {}).choices.activeStates).toContain('kitsune-human-form');
});

it.each([
  ['changeling', 'changeling-hag-heritage', 1], ['samsaran', 'samsaran-shards-of-the-past', 2], ['suli', 'suli-language', 1],
])('asks for the required %s race choice', (id, group, allowed) => {
  const result = sheet(character(id));
  expect(slot(result, group)).toMatchObject({ used: 0, allowed, selected: [] });
  expect(result.issues.some(({ message }) => message.includes(slot(result, group)!.name))).toBe(true);
});

it('applies the race choice effects', () => {
  const changeling = sheet(character('changeling', { picks: { 'changeling-hag-heritage': ['changeling-hag-annis'] } }));
  expect(weapon(changeling, 'natural-claw')?.damage).toBe('1d4+3');
  const samsaran = sheet(character('samsaran', { picks: {
    'samsaran-shards-of-the-past': ['samsaran-shards-climb', 'samsaran-shards-stealth'],
  } }));
  expect(coreCatalog.choiceOptions.filter(({ grantId }) => grantId === 'samsaran-shards-of-the-past').map(({ id }) => id)).toEqual(
    coreCatalog.skills.map(({ id }) => `samsaran-shards-${id}`),
  );
  expect(skill(samsaran, 'climb')).toMatchObject({ total: 4, classSkill: true });
  expect(skill(samsaran, 'stealth')).toMatchObject({ total: 2, classSkill: true });
  const suli = sheet(character('suli', { picks: { 'suli-language': ['suli-language-aquan'] } }));
  expect(suli.languages.automatic).toContain('aquan');
  expect(slot(suli, 'bonus-languages')?.options.find(({ id }) => id === 'aquan')?.reason).toMatch(/automatically/);
});

const gnomeMagic = ['dancing-lights', 'ghost-sound', 'prestidigitation', 'speak-with-animals'].map((id) => `gnome-${id}`);
const needsCharisma = 'Needs Charisma 11 (yours is 10).';

it.each([10, 8])('gates gnome magic with base Charisma %s and prints the matching uses', (cha) => {
  const choices = character('gnome');
  choices.baseScores.cha = cha;
  const result = sheet(choices);
  const printed = printSheet(coreCatalog, choices, { spells: false, gear: false, companion: false, spellText: false });
  const available = cha === 10;
  for (const id of gnomeMagic) {
    const ability = feature(result, id)!;
    expect(ability).toBeDefined();
    expect(ability.unavailable).toBe(available ? undefined : needsCharisma);
    expect(ability.uses).toBe(available ? '1/day' : undefined);
    expect(ability.usesMax).toBe(available ? 1 : undefined);
    expect(ability.usesPer).toBe(available ? 'day' : undefined);
    expect(printed.features.flatMap(({ items }) => items).find(({ name }) => name === ability.name)).toMatchObject({
      meta: available ? '1/day' : needsCharisma, boxes: available ? 1 : 0,
    });
  }
});

it('uses permanent Charisma while a temporary bonus is active', () => {
  const choices = character('gnome', { session: { ...emptySession(), effects: ['eagles-splendor'] } });
  choices.baseScores.cha = 8;
  const result = sheet(choices);
  expect(result.currentAbilities.cha.score).toBe(14);
  expect(feature(result, 'gnome-dancing-lights')?.unavailable).toBe(needsCharisma);
});

it.each([
  ['kitsune', 2, 3, ['dancing-lights']],
  ['samsaran', 0, 1, ['comprehend-languages', 'deathwatch', 'stabilize']],
  ['wayang', 0, 1, ['ghost-sound', 'pass-without-trace', 'ventriloquism']],
] as const)('gates the %s spell-like abilities at Charisma 11', (raceId, racialBonus, usesMax, abilities) => {
  const choices = character(raceId);
  choices.baseScores.cha = 10 - racialBonus;
  const belowMinimum = sheet(choices);
  choices.baseScores.cha = 11 - racialBonus;
  const atMinimum = sheet(choices);
  for (const ability of abilities) {
    const id = `${raceId}-${ability}`;
    expect(feature(belowMinimum, id)).toMatchObject({ unavailable: needsCharisma });
    expect(feature(belowMinimum, id)?.usesMax).toBeUndefined();
    expect(feature(atMinimum, id)).toMatchObject({ usesMax, usesPer: 'day' });
  }
});

it('removes the linked gnome magic abilities with Pyromaniac', () => {
  const result = sheet(character('gnome', { picks: { 'apg-gnome-alternate-traits': ['apg-gnome-pyromaniac'] } }));
  expect(feature(result, 'gnome-pyromaniac')).toBeDefined();
  expect(result.features.some(({ id }) => id === 'gnome-gnome-magic' || gnomeMagic.includes(id))).toBe(false);
});

it('keeps a saved uncommon race while ARG is disabled and restores it when enabled', () => {
  const choices = character('merfolk', { disabledSources: ['arg'] });
  expect(characterCatalog(coreCatalog, choices).races.some(({ id }) => id === 'merfolk')).toBe(false);
  expect(sheet(choices).issues).toContainEqual(expect.objectContaining({ field: 'race', message: expect.stringMatching(/turned off/i) }));
  expect(choices.raceId).toBe('merfolk');
  choices.disabledSources = [];
  expect(sheet(choices).stats.speed).toBe(5);
});
