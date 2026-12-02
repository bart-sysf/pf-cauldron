import { expect, it } from 'vitest';
import { characterCatalog } from '../src/catalog/character-catalog';
import { coreCatalog } from '../src/catalog/core';
import { createCharacter, evaluateCharacter, type CharacterChoices } from '../src/engine/character';

type Fixture = {
  abilities: Record<string, number>; type: string; subtypes: string[]; size: 'small' | 'medium'; speed: number;
  languages: string[]; bonusLanguages: string[]; open?: true; features: string[];
};

// Standard racial traits from the Advanced Race Guide featured race pages, as listed in the race ledger.
const races: Record<string, Fixture> = {
  aasimar: {
    abilities: { wis: 2, cha: 2 }, type: 'outsider', subtypes: ['native'], size: 'medium', speed: 30,
    languages: ['common', 'celestial'], bonusLanguages: ['draconic', 'dwarven', 'elven', 'gnome', 'halfling', 'sylvan'],
    features: ['aasimar-darkvision', 'aasimar-skilled', 'aasimar-daylight', 'aasimar-celestial-resistance'],
  },
  catfolk: {
    abilities: { dex: 2, cha: 2, wis: -2 }, type: 'humanoid', subtypes: ['catfolk'], size: 'medium', speed: 30,
    languages: ['common', 'catfolk'], bonusLanguages: ['elven', 'gnoll', 'gnome', 'goblin', 'halfling', 'orc', 'sylvan'],
    features: ['catfolk-low-light-vision', 'catfolk-cats-luck', 'catfolk-natural-hunter', 'catfolk-sprinter'],
  },
  dhampir: {
    abilities: { dex: 2, cha: 2, con: -2 }, type: 'humanoid', subtypes: ['dhampir'], size: 'medium', speed: 30,
    languages: ['common'], bonusLanguages: [], open: true,
    features: ['dhampir-senses', 'dhampir-manipulative', 'dhampir-undead-resistance', 'dhampir-light-sensitivity',
      'dhampir-negative-energy-affinity', 'dhampir-detect-undead', 'dhampir-resist-level-drain'],
  },
  drow: {
    abilities: { dex: 2, cha: 2, con: -2 }, type: 'humanoid', subtypes: ['elf'], size: 'medium', speed: 30,
    languages: ['elven', 'undercommon'],
    bonusLanguages: ['abyssal', 'aklo', 'aquan', 'common', 'draconic', 'drow-sign-language', 'gnome', 'goblin'],
    features: ['drow-darkvision', 'drow-immunities', 'drow-keen-senses', 'drow-poison-use', 'drow-spell-resistance',
      'drow-dancing-lights', 'drow-darkness', 'drow-faerie-fire', 'drow-light-blindness', 'drow-weapon-familiarity'],
  },
  fetchling: {
    abilities: { dex: 2, cha: 2, wis: -2 }, type: 'outsider', subtypes: ['native'], size: 'medium', speed: 30,
    languages: ['common'], bonusLanguages: ['aklo', 'aquan', 'auran', 'draconic', 'dziriak', 'ignan', 'terran'],
    features: ['fetchling-darkvision', 'fetchling-low-light-vision', 'fetchling-skilled', 'fetchling-shadow-blending',
      'fetchling-shadowy-resistance', 'fetchling-disguise-self', 'fetchling-shadow-walk', 'fetchling-plane-shift'],
  },
  goblin: {
    abilities: { dex: 4, str: -2, cha: -2 }, type: 'humanoid', subtypes: ['goblinoid'], size: 'small', speed: 30,
    languages: ['goblin'], bonusLanguages: ['common', 'draconic', 'dwarven', 'gnoll', 'gnome', 'halfling', 'orc'],
    features: ['goblin-darkvision', 'goblin-fast', 'goblin-skilled'],
  },
  hobgoblin: {
    abilities: { dex: 2, con: 2 }, type: 'humanoid', subtypes: ['goblinoid'], size: 'medium', speed: 30,
    languages: ['common', 'goblin'], bonusLanguages: ['draconic', 'dwarven', 'infernal', 'giant', 'orc'],
    features: ['hobgoblin-darkvision', 'hobgoblin-sneaky'],
  },
  ifrit: {
    abilities: { dex: 2, cha: 2, wis: -2 }, type: 'outsider', subtypes: ['native'], size: 'medium', speed: 30,
    languages: ['common', 'ignan'], bonusLanguages: ['aquan', 'auran', 'dwarven', 'elven', 'gnome', 'halfling', 'terran'],
    features: ['ifrit-darkvision', 'ifrit-burning-hands', 'ifrit-energy-resistance', 'ifrit-fire-affinity'],
  },
  kobold: {
    abilities: { dex: 2, str: -4, con: -2 }, type: 'humanoid', subtypes: ['reptilian'], size: 'small', speed: 30,
    languages: ['draconic'], bonusLanguages: ['common', 'dwarven', 'gnome', 'undercommon'],
    features: ['kobold-darkvision', 'kobold-armor', 'kobold-crafty', 'kobold-light-sensitivity'],
  },
  orc: {
    abilities: { str: 4, int: -2, wis: -2, cha: -2 }, type: 'humanoid', subtypes: ['orc'], size: 'medium', speed: 30,
    languages: ['common', 'orc'], bonusLanguages: ['dwarven', 'giant', 'gnoll', 'goblin', 'undercommon'],
    features: ['orc-darkvision', 'orc-light-sensitivity', 'orc-ferocity', 'orc-weapon-familiarity'],
  },
  oread: {
    abilities: { str: 2, wis: 2, cha: -2 }, type: 'outsider', subtypes: ['native'], size: 'medium', speed: 20,
    languages: ['common', 'terran'],
    bonusLanguages: ['aquan', 'auran', 'dwarven', 'elven', 'gnome', 'halfling', 'ignan', 'undercommon'],
    features: ['oread-darkvision', 'oread-magic-stone', 'oread-energy-resistance', 'oread-earth-affinity'],
  },
  ratfolk: {
    abilities: { dex: 2, int: 2, str: -2 }, type: 'humanoid', subtypes: ['ratfolk'], size: 'small', speed: 20,
    languages: ['common'],
    bonusLanguages: ['aklo', 'draconic', 'dwarven', 'gnoll', 'gnome', 'goblin', 'halfling', 'orc', 'undercommon'],
    features: ['ratfolk-darkvision', 'ratfolk-rodent-empathy', 'ratfolk-swarming', 'ratfolk-tinker'],
  },
  sylph: {
    abilities: { dex: 2, int: 2, con: -2 }, type: 'outsider', subtypes: ['native'], size: 'medium', speed: 30,
    languages: ['common', 'auran'], bonusLanguages: ['aquan', 'dwarven', 'elven', 'gnome', 'halfling', 'ignan', 'terran'],
    features: ['sylph-darkvision', 'sylph-feather-fall', 'sylph-energy-resistance', 'sylph-air-affinity'],
  },
  tengu: {
    abilities: { dex: 2, wis: 2, con: -2 }, type: 'humanoid', subtypes: ['tengu'], size: 'medium', speed: 30,
    languages: ['common', 'tengu'], bonusLanguages: [], open: true,
    features: ['tengu-low-light-vision', 'tengu-sneaky', 'tengu-gifted-linguist', 'tengu-swordtrained', 'tengu-natural-weapon'],
  },
  tiefling: {
    abilities: { dex: 2, int: 2, cha: -2 }, type: 'outsider', subtypes: ['native'], size: 'medium', speed: 30,
    languages: ['common'],
    bonusLanguages: ['abyssal', 'draconic', 'dwarven', 'elven', 'gnome', 'goblin', 'halfling', 'infernal', 'orc'],
    features: ['tiefling-darkvision', 'tiefling-skilled', 'tiefling-darkness', 'tiefling-fiendish-resistance', 'tiefling-fiendish-sorcery'],
  },
  undine: {
    abilities: { dex: 2, wis: 2, str: -2 }, type: 'outsider', subtypes: ['native'], size: 'medium', speed: 30,
    languages: ['common', 'aquan'], bonusLanguages: ['auran', 'dwarven', 'elven', 'gnome', 'halfling', 'ignan', 'terran'],
    features: ['undine-swim', 'undine-darkvision', 'undine-hydraulic-push', 'undine-energy-resistance', 'undine-water-affinity'],
  },
};

const race = (id: string) => coreCatalog.races.find((entry) => entry.id === id);
const feature = (id: string) => coreCatalog.features.find((entry) => entry.id === id);
const character = (raceId: string, extra: Partial<CharacterChoices> = {}): CharacterChoices => ({
  ...createCharacter(), generation: { method: 'manual' }, creationStep: null, name: 'Aster Vale', raceId, classId: 'fighter',
  alignment: 'Neutral', favoredClassIds: ['fighter'],
  baseScores: { str: 14, dex: 10, con: 10, int: 12, wis: 10, cha: 10 }, ...extra,
});
const sheet = (choices: CharacterChoices) => evaluateCharacter(characterCatalog(coreCatalog, choices), choices);

it('lists the tengu with its bite and swordtrained proficiencies', () => {
  expect(race('tengu')).toMatchObject({ name: 'Tengu', type: 'humanoid', subtypes: ['tengu'] });
  expect(coreCatalog.sourceIdByKind.races?.tengu).toBe('arg');
  expect(feature('tengu-natural-weapon')?.effects).toContainEqual(
    { kind: 'natural-attack', id: 'bite', name: 'Bite', damage: { small: '1d2', medium: '1d3' }, damageType: 'B/P/S' });
  expect(feature('tengu-swordtrained')?.effects.map((effect) => effect.kind === 'proficiency' ? effect.id : undefined)).toEqual([
    'bastard-sword', 'dagger', 'elven-curve-blade', 'falchion', 'greatsword', 'kukri', 'longsword', 'punching-dagger',
    'rapier', 'scimitar', 'short-sword', 'two-bladed-sword',
  ]);
});

it('bundles the 16 featured races in an ARG pack that is on by default', () => {
  expect(coreCatalog.manifests).toContainEqual(expect.objectContaining({ id: 'arg', book: 'Pathfinder RPG Advanced Race Guide' }));
  expect(createCharacter(coreCatalog).disabledSources).not.toContain('arg');
  const owned = Object.entries(coreCatalog.sourceIdByKind.races ?? {}).filter(([, source]) => source === 'arg').map(([id]) => id);
  expect(owned.sort()).toEqual(Object.keys(races).sort());
  for (const id of ['catfolk', 'tengu', 'drow-sign-language', 'dziriak']) {
    expect(coreCatalog.sourceByKind.languages[id], id).toBeDefined();
  }
});

it.each(Object.entries(races))('matches the %s ledger entry', (id, expected) => {
  const entry = race(id)!;
  expect(entry).toBeDefined();
  const adjustments = Object.fromEntries(entry.effects.flatMap((effect) => effect.kind === 'ability-adjustment' ? [[effect.ability, effect.value]] : []));
  expect(adjustments).toEqual(expected.abilities);
  expect(entry).toMatchObject({ type: expected.type, subtypes: expected.subtypes, size: expected.size, speed: expected.speed,
    languages: expected.languages, bonusLanguages: expected.bonusLanguages });
  expect(entry.openBonusLanguages ?? false).toBe(expected.open ?? false);
  const features = coreCatalog.features.filter(({ source }) => source.kind === 'race' && source.raceId === id).map(({ id: featureId }) => featureId);
  expect(features).toEqual(expected.features);
});

it('gives every Core race a humanoid type', () => {
  expect(Object.fromEntries(['human', 'dwarf', 'elf', 'gnome', 'half-elf', 'half-orc', 'halfling']
    .map((id) => [id, [race(id)?.type, race(id)?.subtypes]]))).toEqual({
    human: ['humanoid', ['human']], dwarf: ['humanoid', ['dwarf']], elf: ['humanoid', ['elf']], gnome: ['humanoid', ['gnome']],
    'half-elf': ['humanoid', ['elf', 'human']], 'half-orc': ['humanoid', ['human', 'orc']], halfling: ['humanoid', ['halfling']],
  });
});

it('applies the drow, goblin, kobold and undine traits on the sheet', () => {
  const drow = sheet(character('drow', { advancement: [] }));
  expect(drow.defenses).toEqual(expect.arrayContaining([
    expect.objectContaining({ kind: 'sense', label: expect.stringMatching(/Darkvision.*120/) }),
    expect.objectContaining({ kind: 'sr', label: expect.stringContaining('7') }),
  ]));
  const goblin = sheet(character('goblin'));
  expect(goblin.stats.ac).toBe(13);
  expect(goblin.skills.find(({ id }) => id === 'stealth')?.total).toBe(10);
  const kobold = sheet(character('kobold'));
  expect(kobold.stats.ac).toBe(13);
  expect(kobold.skills.filter(({ classSkill }) => classSkill).map(({ id }) => id)).toEqual(expect.arrayContaining(['craft-traps', 'stealth']));
  const undine = sheet(character('undine'));
  expect(undine.skills.find(({ id }) => id === 'swim')?.classSkill).toBe(true);
});

it('keeps a saved ARG race but reports it when the source is off', () => {
  const choices = character('tiefling', { disabledSources: ['arg'] });
  expect(characterCatalog(coreCatalog, choices).races.some(({ id }) => id === 'tiefling')).toBe(false);
  expect(choices.raceId).toBe('tiefling');
});
