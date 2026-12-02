import { expect, it } from 'vitest';
import { characterCatalog } from '../src/catalog/character-catalog';
import { coreCatalog } from '../src/catalog/core';
import { createCharacter, evaluateCharacter, type CharacterChoices } from '../src/engine/character';
import { buildWeaponView } from '../src/engine/equipment';
import { castingModifier, domainSpellBonus, raceCastingBonus } from '../src/engine/spell-progression';
import { casterClasses } from '../src/engine/staves';
import { printSheet } from '../src/engine/print-sheet';
import { raceTypeText } from '../src/engine/racial-traits';
import { allSpellTexts } from '../src/catalog/spell-texts';
import { inventoryOf, owned } from './helpers';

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

const build = (raceId: string, classId: string, level: number, picks: Record<string, string[]> = {},
  extra: Partial<CharacterChoices> = {}): CharacterChoices => character(raceId, {
  classId, favoredClassIds: [classId], picks,
  advancement: Array.from({ length: level - 1 }, () => ({ classId, hitDieResult: 1, skillRanks: {}, picks: {}, replacements: [] })),
  ...extra,
});
const bite = (result: ReturnType<typeof sheet>) => result.equipment.weapons.find(({ key }) => key === 'natural-bite');

it('gives the tengu a primary bite at 1½ × Str and a secondary bite while wielding a weapon', () => {
  const tengu = sheet(character('tengu'));
  expect(bite(tengu)).toMatchObject({ name: 'Bite', attacks: [3], damage: '1d3+3', critical: '×2' });
  const armed = sheet(character('tengu', { inventory: inventoryOf([owned('longsword', 'equipped', { grip: 'main' })]) }));
  expect(bite(armed)).toMatchObject({ attacks: [-2], damage: '1d3+1', notes: expect.arrayContaining(['Secondary while wielding weapons']) });
  expect(sheet(character('human')).equipment.weapons.some(({ key }) => key.startsWith('natural-'))).toBe(false);
});

it('uses the small natural attack dice for a Small character', () => {
  const view = buildWeaponView({
    catalog: coreCatalog, inventory: undefined, size: 'small', strength: 0, dexterity: 0, melee: 1, ranged: 1, iterativeAttacks: [0],
    effects: [], criticalWeapons: new Set(), alwaysDamage: 0, alwaysMeleeDamage: 0, finesse: false, proficiency: { proficiencies: new Set() },
    natural: [{ kind: 'natural-attack', id: 'bite', name: 'Bite', damage: { small: '1d2', medium: '1d3' }, damageType: 'B/P/S' }],
  });
  expect(view.lines[0]).toMatchObject({ name: 'Bite', damage: '1d2' });
});

it('raises an ifrit fire sorcerer casting score by 2 but not a water sorcerer', () => {
  const sorcerer = (element: string, level = 1) => sheet(build('ifrit', 'sorcerer', level, {
    'sorcerer-bloodline:sorcerer:1': ['sorcerer-bloodline-elemental'], 'sorcerer-element:sorcerer:1': [`sorcerer-element-${element}`],
  }, { baseScores: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 14 } }));
  const casting = (result: ReturnType<typeof sheet>) => result.progression.classHistory.find(({ id }) => id === 'sorcerer')!.casting!;
  const fire = sorcerer('fire');
  expect(fire.currentAbilities.cha.score).toBe(16);
  expect(castingModifier(fire.currentAbilities, casting(fire))).toBe(4);
  expect(castingModifier(sorcerer('water').currentAbilities, casting(sorcerer('water')))).toBe(3);
  const bonusThird = (element: string) => casting(sheet(build('ifrit', 'sorcerer', 6, {
    'sorcerer-bloodline:sorcerer:1': ['sorcerer-bloodline-elemental'], 'sorcerer-element:sorcerer:1': [`sorcerer-element-${element}`],
  }, { baseScores: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 12 } }))).slots.find(({ level }) => level === 3)?.bonus;
  expect(bonusThird('fire')).toBe(1);
  expect(bonusThird('water')).toBe(0);
});

it('raises a tiefling abyssal sorcerer casting score by 2', () => {
  const tiefling = (bloodline: string) => sheet(build('tiefling', 'sorcerer', 1, { 'sorcerer-bloodline:sorcerer:1': [bloodline] }));
  const bonus = (result: ReturnType<typeof sheet>) => result.progression.classHistory.find(({ id }) => id === 'sorcerer')!.casting!.scoreBonus;
  expect(bonus(tiefling('sorcerer-bloodline-abyssal'))).toBe(2);
  expect(bonus(tiefling('sorcerer-bloodline-arcane'))).toBeUndefined();
});

it('raises the Fire domain power level of an ifrit druid by 1', () => {
  const druid = (raceId: string) => sheet(build(raceId, 'druid', 5, { 'druid-bond:druid:1': ['druid-bond-fire'] }));
  const bolt = (result: ReturnType<typeof sheet>) => result.features.find(({ id }) => id === 'domain-fire-fire-bolt')?.values;
  expect(bolt(druid('human'))).toContainEqual({ label: 'Damage', text: '1d6+2 fire' });
  expect(bolt(druid('ifrit'))).toContainEqual({ label: 'Damage', text: '1d6+3 fire' });
  const owned = [{ effect: { kind: 'domain-caster-level' as const, options: ['cleric-domain-fire', 'druid-bond-fire'], value: 1 } }];
  expect(domainSpellBonus(owned, 'cleric', 'fire')).toBe(1);
  expect(domainSpellBonus(owned, 'druid', 'fire')).toBe(1);
  expect(domainSpellBonus(owned, 'cleric', 'sun')).toBe(0);
});

it('asks a tiefling for Abyssal or Infernal and keeps the pick out of the bonus languages', () => {
  const group = (result: ReturnType<typeof sheet>) => result.choiceGroups.find(({ id }) => id === 'tiefling-language')!;
  const fresh = sheet(character('tiefling'));
  expect(group(fresh).slots[0].options.map(({ id }) => id)).toEqual(['tiefling-language-abyssal', 'tiefling-language-infernal']);
  expect(group(fresh).slots[0]).toMatchObject({ used: 0, allowed: 1, selected: [] });
  const infernal = sheet(character('tiefling', { picks: { 'tiefling-language': ['tiefling-language-infernal'] } }));
  expect(infernal.languages.automatic).toContain('infernal');
  expect(infernal.choiceGroups.find(({ id }) => id === 'bonus-languages')!.granted.map(({ id }) => id)).toEqual(['common', 'infernal']);
  const bonus = infernal.choiceGroups.find(({ id }) => id === 'bonus-languages')!.slots[0].options;
  expect(bonus.find(({ id }) => id === 'infernal')?.reason).toMatch(/automatically/);
  expect(bonus.find(({ id }) => id === 'abyssal')?.reason).toBeUndefined();
});

const elementalSorcerer = (element: string, level = 1, cha = 14) => build('ifrit', 'sorcerer', level, {
  'sorcerer-bloodline:sorcerer:1': ['sorcerer-bloodline-elemental'], 'sorcerer-element:sorcerer:1': [`sorcerer-element-${element}`],
}, { baseScores: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha } });

it('raises the elemental sorcerer class feature uses and DCs with the matching affinity', () => {
  const feature = (choices: CharacterChoices, id: string) => sheet(choices).features.find((entry) => entry.id === id);
  expect(feature(elementalSorcerer('fire'), 'bloodline-elemental-elemental-ray')?.uses).toBe('7/day');
  expect(feature(elementalSorcerer('water'), 'bloodline-elemental-elemental-ray')?.uses).toBe('6/day');
  expect(feature(elementalSorcerer('fire', 15), 'bloodline-elemental-elemental-blast')?.dc).toBe(21);
  expect(feature(elementalSorcerer('water', 15), 'bloodline-elemental-elemental-blast')?.dc).toBe(20);
});

it('uses the affinity for staff save DCs', () => {
  const casters = (element: string) => casterClasses(sheet(elementalSorcerer(element)));
  expect(casters('fire').find(({ id }) => id === 'sorcerer')?.modifier).toBe(4);
  expect(casters('water').find(({ id }) => id === 'sorcerer')?.modifier).toBe(3);
});

it('counts the affinity when deciding which spell levels a sorcerer can learn', () => {
  expect(raceCastingBonus(coreCatalog, 'ifrit', 'sorcerer', new Set(['sorcerer-element-fire']))).toBe(2);
  expect(raceCastingBonus(coreCatalog, 'ifrit', 'sorcerer', new Set(['sorcerer-element-water']))).toBe(0);
  expect(raceCastingBonus(coreCatalog, 'human', 'sorcerer', new Set(['sorcerer-element-fire']))).toBe(0);
  // Base Cha 8 is 10 after the ifrit's racial +2: only the affinity's Cha 12 opens 1st-level spells.
  const grants = (element: string) => sheet(elementalSorcerer(element, 1, 8)).choiceGroups.find(({ id }) => id === 'class-features')!
    .slots.filter(({ id }) => id.startsWith('spells:sorcerer:1')).flatMap(({ options }) => options.map(({ id }) => id));
  const firstLevel = coreCatalog.spells.filter(({ levels }) => levels.sorcerer === 1).map(({ id }) => id);
  expect(grants('fire').some((id) => firstLevel.includes(id))).toBe(true);
  expect(grants('water').some((id) => firstLevel.includes(id))).toBe(false);
});

it('prints a matching domain spell at the raised caster level', () => {
  const choices = (raceId: string) => build(raceId, 'cleric', 3, { 'cleric-domain:cleric:1': ['cleric-domain-water', 'cleric-domain-healing'] }, {
    alignment: 'Neutral Good', divineConcept: 'Nature', baseScores: { str: 10, dex: 10, con: 10, int: 10, wis: 14, cha: 10 },
  });
  // Cleric 3 fills its 2nd-level Water domain slot with fog cloud (10 minutes per caster level).
  const line = (raceId: string) => printSheet(coreCatalog, choices(raceId), { spells: true, gear: false, companion: false, spellText: false }, allSpellTexts())
    .casters[0].levels.find(({ level }) => level === 2)!.spells.find(({ spell }) => spell.id === 'fog-cloud')!.spell.line;
  expect(line('human')).toMatch(/30 min\./);
  expect(line('undine')).toMatch(/40 min\./);
});

it('describes a race type with its subtypes', () => {
  expect(raceTypeText(race('aasimar')!)).toBe('Outsider (native)');
  expect(raceTypeText(race('half-elf')!)).toBe('Humanoid (elf, human)');
});
