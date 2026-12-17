import { expect, it } from 'vitest';
import { characterCatalog } from '../src/catalog/character-catalog';
import { coreCatalog } from '../src/catalog/core';
import { loadCatalog } from '../src/catalog/load';
import type { AbilityId, Effect, Shield } from '../src/catalog/types';
import { chooseAbility, type Substitute } from '../src/engine/ability-substitution';
import { createCharacter, evaluateCharacter, type CharacterChoices, type InventoryEntry } from '../src/engine/character';
import { effectDescription } from '../src/engine/choices';
import { buildWeaponView, type WeaponSubstitute } from '../src/engine/equipment';
import invalidSubstitution from './fixtures/catalog/ability-substitution.yaml?raw';

const character = (traits: string[] = [], extra: Partial<CharacterChoices> = {}): CharacterChoices => ({
  ...createCharacter(), generation: { method: 'manual' }, creationStep: null, classId: 'fighter',
  raceId: 'human', alignment: 'Lawful Good', favoredClassIds: ['fighter'],
  baseScores: { str: 12, dex: 15, con: 12, int: 10, wis: 15, cha: 8 },
  skillRanks: { 'use-magic-device': 1 },
  picks: { 'character-traits': traits }, ...extra,
});
const sheet = (choices: CharacterChoices) => evaluateCharacter(characterCatalog(coreCatalog, choices), choices);
const skill = (result: ReturnType<typeof sheet>, id: string) => result.skills.find((entry) => entry.id === id)!;

it('uses Intelligence for Use Magic Device with Pragmatic Activator', () => {
  const baseline = sheet(character());
  const result = sheet(character(['uca-trait-pragmatic-activator']));
  const { int, cha } = result.currentAbilities;
  expect(skill(result, 'use-magic-device')).toMatchObject({
    ability: 'int',
    abilitySource: 'Pragmatic Activator',
    total: skill(baseline, 'use-magic-device').total! - cha.modifier! + int.modifier!,
  });
});

it('matches a single Knowledge skill and preserves the other trait effects', () => {
  const planar = sheet(character(['uca-trait-planar-savant']));
  expect(skill(planar, 'knowledge-planes')).toMatchObject({ ability: 'cha', abilitySource: 'Planar Savant' });
  expect(skill(planar, 'knowledge-arcana').ability).toBe('int');

  const baseline = sheet(character());
  const precise = sheet(character(['uca-trait-precise-treatment']));
  const { int, wis } = precise.currentAbilities;
  expect(skill(precise, 'heal')).toMatchObject({
    ability: 'int',
    abilitySource: 'Precise Treatment',
    total: skill(baseline, 'heal').total! - wis.modifier! + int.modifier! + 1,
  });

  const bruising = sheet(character(['uca-trait-bruising-intellect']));
  expect(skill(bruising, 'intimidate')).toMatchObject({
    ability: 'int', abilitySource: 'Bruising Intellect', classSkill: true,
  });
});

it('uses Dexterity for CMB with Agile Maneuvers', () => {
  const baseline = sheet(character());
  const result = sheet(character([], { picks: { 'level-one': ['agile-maneuvers'] } }));
  const { str, dex } = result.currentAbilities;
  expect(result.stats.cmb).toBe(baseline.stats.cmb! - str.modifier! + dex.modifier!);
  expect(result.stats.cmd).toBe(baseline.stats.cmd);
});

it('adds Strength to Intimidate with Intimidating Prowess', () => {
  const baseline = sheet(character());
  const result = sheet(character([], { picks: { 'level-one': ['intimidating-prowess'] } }));
  expect(skill(result, 'intimidate')).toMatchObject({
    ability: 'cha',
    total: skill(baseline, 'intimidate').total! + result.currentAbilities.str.modifier!,
  });
});

const modifiers = { str: 0, dex: 1, con: 0, int: 3, wis: 0, cha: -1 };
const pragmatic: Substitute = { ability: 'int', from: ['cha'], best: false, source: 'Pragmatic Activator' };
const loreKeeper: Substitute = { ability: 'cha', from: ['int'], best: true, source: 'Lore Keeper' };
const sidestep: Substitute = { ability: 'cha', from: ['dex'], best: false, source: 'Sidestep Secret' };
const intuition: Substitute = { ability: 'wis', from: ['dex'], best: true, source: 'Intuition' };

it.each([
  ['cha', [], { ability: 'cha', modifier: -1 }],
  ['cha', [pragmatic], { ability: 'int', modifier: 3, source: pragmatic.source }],
  ['int', [loreKeeper], { ability: 'int', modifier: 3 }],
  ['dex', [sidestep], { ability: 'cha', modifier: -1, source: sidestep.source }],
  ['str', [{ ability: 'dex', from: ['dex'], best: false, source: 'Wrong ordinary ability' }], { ability: 'str', modifier: 0 }],
  ['dex', [{ ...pragmatic, from: ['dex'] }, intuition], { ability: 'int', modifier: 3, source: pragmatic.source }],
  ['dex', [intuition, sidestep], { ability: 'wis', modifier: 0, source: intuition.source }],
  ['dex', [
    { ...intuition, best: false, source: 'First' },
    { ability: 'con', from: ['dex'], best: false, source: 'Second' },
  ], { ability: 'wis', modifier: 0, source: 'First' }],
  ['dex', [sidestep, { ...pragmatic, from: ['cha'] }], { ability: 'cha', modifier: -1, source: sidestep.source }],
] satisfies [AbilityId, Substitute[], object][])('chooses the ability for %s with %j', (ordinary, substitutes, expected) => {
  expect(chooseAbility(ordinary, substitutes, modifiers)).toEqual(expected);
});

it('skips substitutes with unknown modifiers', () => {
  expect(chooseAbility('dex', [sidestep], { ...modifiers, cha: null })).toEqual({ ability: 'dex', modifier: 1 });
});

const equipped = (itemId: string, grip: InventoryEntry['grip'] = 'main'): InventoryEntry => ({
  key: itemId, itemId, location: 'equipped', grip, quantity: 1, size: 'medium',
});
const inventory = (...entries: InventoryEntry[]) => ({ coins: 0, log: [], entries });
const weaponView = (entries: InventoryEntry[], substitutes: WeaponSubstitute[] = [],
  strength = 1, dexterity = 4, extra: Partial<Parameters<typeof buildWeaponView>[0]> = {}) => buildWeaponView({
  catalog: coreCatalog, inventory: inventory(...entries), size: 'medium', strength, dexterity,
  melee: 1 + strength, ranged: 1 + dexterity, iterativeAttacks: [1], effects: [], criticalWeapons: new Set(),
  alwaysDamage: 0, alwaysMeleeDamage: 0, finesse: true,
  proficiency: { proficiencies: new Set(['simple-weapons', 'martial-weapons']) }, substitutes, ...extra,
});

const fencing: WeaponSubstitute = {
  target: 'damage', ability: 'dex', modifier: 4, from: ['str'], weapon: 'rapier',
  attack: 'melee', oneHanded: true, best: true, source: 'Fencing Grace',
};

it('uses Fencing Grace for rapier damage only with a free off hand', () => {
  const rapier = equipped('rapier');
  const shield = coreCatalog.items.find(({ id }) => id === 'buckler') as Shield;
  expect(weaponView([rapier]).lines[0]?.damage).toBe('1d6+1');
  expect(weaponView([rapier], [fencing]).lines[0]?.damage).toBe('1d6+4');
  expect(weaponView([rapier, equipped('dagger', 'off')], [fencing]).lines[0]?.damage).toBe('1d6+1');
  expect(weaponView([equipped('rapier', 'two-handed')], [fencing]).lines[0]?.damage).toBe('1d6+1');
  expect(weaponView([rapier], [fencing], 1, 4, { shield }).lines[0]?.damage).toBe('1d6+1');
});

it('compares damage after off-hand scaling and keeps a negative replacement in full', () => {
  const rapier = equipped('rapier', 'off');
  const sub = { ...fencing, oneHanded: undefined, modifier: 3 };
  expect(weaponView([rapier], [sub], 2, 3).lines[0]?.damage).toBe('1d6+1');
  expect(weaponView([rapier], [{ ...sub, best: false, modifier: -2 }], 2, 3).lines[0]?.damage).toBe('1d6-2');
});

it('ranks mandatory damage replacements before grip rounding', () => {
  const substitutes: WeaponSubstitute[] = [
    { ...fencing, oneHanded: undefined, best: false, modifier: 2 },
    { ...fencing, oneHanded: undefined, best: false, modifier: 3, ability: 'wis', source: 'Test feat' },
  ];
  const view = weaponView([equipped('dagger'), equipped('rapier', 'off')], substitutes, 1, 2, {
    combat: {
      bab: 1, feats: new Set(), options: undefined, optionContext: { catalog: { combatOptions: [], feats: [], features: [] } as never, bab: 1, casterLevel: 0, classLevels: new Map(), totalLevel: 1, modifiers: { str: 1, dex: 2, con: 0, int: 0, wis: 1, cha: 0 }, ranks: {}, feats: new Set(), features: new Set(), selected: new Set(), states: new Set(), owned: [], uses: new Map() }, flags: new Set(), includeCarried: true, freeAmmo: false,
      mounted: false, mightyCharge: false, supremeCharge: false, attackParts: { melee: [], ranged: [] },
      damageParts: [], meleeDamageParts: [], attackPenalty: 0, abilityLabels: { str: 'Str', dex: 'Dex' },
    },
  });
  expect(view.twoWeapon?.off.breakdown.damage).toContainEqual({ label: 'Wis (Test feat)', value: 1 });
});

it('replaces Dexterity with Strength only on the thrown dagger line', () => {
  const dagger = equipped('dagger');
  const plain = weaponView([dagger], [], 3, 1);
  const belt: WeaponSubstitute = {
    target: 'attack', ability: 'str', modifier: 3, from: ['dex'], attack: 'thrown',
    best: false, source: 'Belt of mighty hurling, lesser',
  };
  const buffed = weaponView([dagger], [belt], 3, 1);
  expect(buffed.lines[0]).toEqual(plain.lines[0]);
  expect(buffed.lines.find(({ key }) => key === 'dagger:thrown')?.hit)
    .toBe(plain.lines.find(({ key }) => key === 'dagger:thrown')!.hit + 2);
});

it('uses Guided Hand for longsword attacks when Wisdom gives the better modifier', () => {
  const sword = equipped('longsword');
  const plain = weaponView([sword], [], 0, 2).lines[0]!;
  const guided: WeaponSubstitute = {
    target: 'attack', ability: 'wis', modifier: 3, from: ['str', 'dex'], weapon: 'longsword',
    best: true, source: 'Guided Hand',
  };
  expect(weaponView([sword], [guided], 0, 2).lines[0]?.hit).toBe(plain.hit + 3);
  expect(weaponView([sword], [{ ...guided, modifier: -1 }], 0, 2).lines[0]?.hit).toBe(plain.hit);
});

type AbilitySubstitute = Extract<Effect, { kind: 'ability-substitute' }>;
const guidedHand: AbilitySubstitute = {
  kind: 'ability-substitute', ability: 'wis', from: ['str', 'dex'], target: 'attack', weapon: 'deity-favored', mode: 'best',
};

it('resolves deity-favored to Iomedae’s longsword and drops the effect without a deity', () => {
  // Put the effect on a feat available to this fighter so the test isolates deity and weapon matching.
  const catalog = {
    ...coreCatalog,
    feats: coreCatalog.feats.map((feat) => feat.id === 'agile-maneuvers' ? { ...feat, effects: [guidedHand] } : feat),
  };
  const choices = character([], {
    picks: { 'level-one': ['agile-maneuvers'] },
    inventory: inventory(equipped('longsword'), { ...equipped('dagger'), location: 'carried', grip: undefined }),
  });
  const resultFor = (deityId: string) => {
    const picked = { ...choices, deityId };
    return evaluateCharacter(characterCatalog(catalog, picked), picked);
  };
  const plain = resultFor('');
  const iomedae = resultFor('iomedae');
  const line = (result: ReturnType<typeof sheet>, id: string) => result.equipment.weapons.find(({ key }) => key === id)!;
  const { wis, str } = iomedae.currentAbilities;
  expect(line(iomedae, 'longsword').hit).toBe(line(plain, 'longsword').hit + wis.modifier! - str.modifier!);
  expect(line(iomedae, 'dagger').hit).toBe(line(plain, 'dagger').hit);
});

it.each([
  ['ability: int, from: [cha], target: skill', /entries\.0\.effects\.0\.skill/],
  ['ability: int, from: [int], target: will', /entries\.0\.effects\.0\.from/],
  ['ability: int, from: [wis], target: will, weapon: rapier', /entries\.0\.effects\.0\.target/],
])('validates substitution fields for %s', (body, error) => {
  const yaml = invalidSubstitution.replace('EFFECT', `{ kind: ability-substitute, ${body} }`);
  expect(() => loadCatalog({ 'ability-substitution.yaml': yaml })).toThrow(error);
});

const sub = (ability: AbilityId, from: AbilityId[], target: AbilitySubstitute['target'],
  fields: Partial<AbilitySubstitute> = {}): AbilitySubstitute => ({ kind: 'ability-substitute', ability, from, target, ...fields });

it.each([
  ['uca-trait-planar-savant', [sub('cha', ['int'], 'skill', { skill: 'knowledge-planes' })]],
  ['uca-trait-pragmatic-activator', [sub('int', ['cha'], 'skill', { skill: 'use-magic-device' })]],
  ['uca-trait-precise-treatment', [sub('int', ['wis'], 'skill', { skill: 'heal' })]],
  ['uca-trait-bruising-intellect', [sub('int', ['cha'], 'skill', { skill: 'intimidate' })]],
  ['oracle-revelation-lore-lore-keeper', [sub('cha', ['int'], 'skill', { skill: 'knowledge', mode: 'best' })]],
  ['oracle-revelation-lore-sidestep-secret', [sub('cha', ['dex'], 'ac'), sub('cha', ['dex'], 'ref')]],
  ['oracle-revelation-nature-natures-whispers', [sub('cha', ['dex'], 'ac', { mode: 'best' }), sub('cha', ['dex'], 'cmd', { mode: 'best' })]],
  ['agile-maneuvers', [sub('dex', ['str'], 'cmb')]],
  ['intimidating-prowess', [{ kind: 'skill-modifier', skill: 'intimidate', value: { ability: 'str' } }]],
  ['guided-hand', [guidedHand]],
  ['fencing-grace', [sub('dex', ['str'], 'damage', { weapon: 'rapier', attack: 'melee', oneHanded: true, mode: 'best' })]],
  ['starry-grace', [sub('dex', ['str'], 'damage', { weapon: 'starknife', attack: 'melee', oneHanded: true, mode: 'best' })]],
  ['belt-of-mighty-hurling-lesser', [sub('str', ['dex'], 'attack', { attack: 'thrown' })]],
  ['belt-of-mighty-hurling-greater', [sub('str', ['dex'], 'attack', { attack: 'thrown' })]],
] satisfies [string, Effect[]][])('loads the ability effects for %s', (id, expected) => {
  const record = [...coreCatalog.features, ...coreCatalog.feats, ...coreCatalog.items].find((entry) => entry.id === id);
  const effects = record && 'effects' in record ? record.effects : undefined;
  for (const effect of expected) expect(effects).toContainEqual(effect);
});

it('describes the ability substitution and its target', () => {
  expect(effectDescription(sub('int', ['cha'], 'skill', { skill: 'use-magic-device' }), 'Use Magic Device'))
    .toBe('Use Intelligence instead of Charisma for Use Magic Device');
  expect(effectDescription(sub('dex', ['str'], 'damage', { weapon: 'rapier', mode: 'best' }), undefined, coreCatalog))
    .toBe('Use Dexterity instead of Strength for damage with Rapier when it is higher');
});
