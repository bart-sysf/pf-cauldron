import { describe, expect, it } from 'vitest';
import { coreCatalog } from '../src/catalog/core';
import {
  createCharacter, evaluateCharacter, type AdvancementEntry, type CharacterChoices, type Inventory, type InventoryEntry,
} from '../src/engine/character';

type Result = ReturnType<typeof evaluateCharacter>;

function inventory(entries: Omit<InventoryEntry, 'key'>[], coins = 0): Inventory {
  return { coins, log: [], entries: entries.map((entry, index) => ({ key: `e${index}`, ...entry })) };
}
const worn = (itemId: string, size: 'small' | 'medium' = 'medium', grip?: InventoryEntry['grip']): Omit<InventoryEntry, 'key'> =>
  ({ itemId, quantity: 1, location: 'equipped', size, ...(grip ? { grip } : {}) });
const carried = (itemId: string, quantity = 1, size: 'small' | 'medium' = 'medium'): Omit<InventoryEntry, 'key'> =>
  ({ itemId, quantity, location: 'carried', size });

function character(raceId: string, classId: string, scores: Partial<CharacterChoices['baseScores']>, changes: Partial<CharacterChoices> = {}): CharacterChoices {
  return {
    ...createCharacter(), generation: { method: 'manual' }, creationStep: null, raceId, classId, favoredClassIds: [classId],
    baseScores: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10, ...scores }, ...changes,
  };
}
const evaluate = (choices: CharacterChoices): Result => evaluateCharacter(coreCatalog, choices);
const skill = (result: Result, id: string) => result.skills.find((entry) => entry.id === id)!.total;

const fighter = (items?: Inventory, picks: Record<string, string[]> = { 'fighter-bonus': ['weapon-focus-longsword'] }) => character(
  'human', 'fighter', { str: 14, dex: 14, con: 14 },
  { picks: { 'human-adjustment': ['racial-str'], ...picks }, ...(items ? { inventory: items } : {}) },
);

describe('human fighter in scale mail (worked example 1)', () => {
  const result = evaluate(fighter(inventory([
    worn('scale-mail'), worn('heavy-steel-shield'), worn('longsword', 'medium', 'main'),
    carried('backpack'), carried('bedroll'), carried('trail-rations', 4), carried('waterskin'), carried('hemp-rope'),
  ])));

  it('applies armor, shield, Dexterity cap and speed', () => {
    expect(result.stats).toMatchObject({ ac: 19, touchAc: 12, flatFootedAc: 17, cmd: 16, initiative: 2, speed: 20, spellFailure: 40 });
  });
  it('applies the check penalty to Strength and Dexterity skills', () => {
    expect(skill(result, 'climb')).toBe(-3);
    expect(skill(result, 'acrobatics')).toBe(-4);
  });
  it('reports the load', () => {
    expect(result.equipment.load).toMatchObject({ weight: 74, category: 'light', limit: 76 });
  });
  it('lists the wielded weapon and the shield bash', () => {
    expect(result.equipment.weapons).toEqual([expect.objectContaining({
      name: 'Longsword', attacks: [5], damage: '1d8+3', critical: '19–20/×2',
    }), expect.objectContaining({ name: 'Shield bash', damage: '1d4+1' })]);
  });
  it('keeps today’s numbers without an inventory', () => {
    const plain = evaluate(fighter());
    expect(plain.stats).toMatchObject({ ac: 12, speed: 30, spellFailure: 0 });
    expect(plain.equipment.weapons).toEqual([]);
  });
});

describe('monk loses the AC bonus under load (worked example 2)', () => {
  const monk = (items?: Inventory) => evaluate(character('human', 'monk', { dex: 14, con: 12, wis: 14 },
    { picks: { 'human-adjustment': ['racial-wis'] }, ...(items ? { inventory: items } : {}) }));
  it('keeps the bonus without an inventory', () => {
    expect(monk().stats).toMatchObject({ ac: 15, cmd: 15, speed: 30 });
  });
  it('loses it under a medium load', () => {
    const loaded = monk(inventory([carried('chest'), carried('hemp-rope', 2)]));
    expect(loaded.equipment.load).toMatchObject({ weight: 45, category: 'medium' });
    expect(loaded.stats).toMatchObject({ ac: 12, cmd: 12, speed: 20 });
    expect(skill(loaded, 'acrobatics')).toBe(-1);
  });
  it('keeps it under a light load', () => {
    expect(monk(inventory([carried('hemp-rope')])).stats).toMatchObject({ ac: 15, cmd: 15 });
  });
});

describe('barbarian armor (worked examples 3 and 4)', () => {
  const barbarian = (items?: Inventory) => evaluate(character('human', 'barbarian', { str: 14, dex: 12, con: 14 },
    { picks: { 'human-adjustment': ['racial-str'] }, ...(items ? { inventory: items } : {}) }));
  it('runs at 40 without an inventory', () => {
    expect(barbarian().stats.speed).toBe(40);
  });
  it('loses fast movement and takes penalties in full plate', () => {
    const plate = barbarian(inventory([worn('full-plate')]));
    expect(plate.stats).toMatchObject({ speed: 20, melee: -2, ac: 20 });
    expect(skill(plate, 'climb')).toBe(-3);
  });
  it('keeps fast movement in medium armor', () => {
    const breastplate = barbarian(inventory([worn('breastplate')]));
    expect(breastplate.stats).toMatchObject({ speed: 30, melee: 4 });
  });
});

describe('dwarves (worked example 5)', () => {
  it('keep their speed in full plate', () => {
    const dwarf = (items?: Inventory) => evaluate(character('dwarf', 'fighter', { str: 14, dex: 10 }, items ? { inventory: items } : {}));
    expect(dwarf().stats.speed).toBe(20);
    expect(dwarf(inventory([worn('full-plate')])).stats.speed).toBe(20);
  });
});

describe('halfling rogue (worked example 6)', () => {
  const result = evaluate(character('halfling', 'rogue', { str: 10, dex: 14 }, {
    inventory: inventory([worn('leather', 'small'), worn('short-sword', 'small', 'main'), carried('backpack', 1, 'small')]),
  }));
  it('weighs Small gear and uses Small limits', () => {
    expect(result.equipment.load).toMatchObject({ weight: 9, category: 'light', limit: 19 });
  });
  it('rolls Small damage dice', () => {
    expect(result.equipment.weapons[0]).toMatchObject({ name: 'Short sword', attacks: [0], damage: '1d4-1', critical: '19–20/×2' });
    expect(result.stats.ac).toBe(16);
  });
});

describe('composite bow strength rating (worked example 7)', () => {
  const bow = (strengthRating: number) => evaluate(character('human', 'fighter', { str: 10, dex: 14 }, {
    picks: { 'human-adjustment': ['racial-str'] },
    inventory: inventory([{ ...worn('composite-longbow', 'medium', 'two-handed'), strengthRating }]),
  })).equipment.weapons[0];
  it('penalizes a rating above the Strength modifier', () => {
    expect(bow(2)).toMatchObject({ attacks: [1], damage: '1d8+1', notes: ['Strength below bow rating (-2)'] });
  });
  it('does not penalize a matching rating', () => {
    expect(bow(1)).toMatchObject({ attacks: [3], damage: '1d8+1', notes: [] });
  });
});

describe('weapon training and Weapon Focus (worked example 8)', () => {
  const picks = {
    'fighter-bonus': ['weapon-focus-dagger'],
    'fighter-weapon-training:fighter:5': ['fighter-weapon-training-light-blades'],
  };
  const result = evaluate({
    ...character('human', 'fighter', { str: 14, dex: 14, con: 14, int: 14, wis: 16, cha: 14 }),
    picks: { 'fighter-bonus': picks['fighter-bonus'] },
    advancement: Array.from({ length: 4 }, (_, index): AdvancementEntry => ({
      classId: 'fighter', hitDieResult: 1, skillRanks: {}, replacements: [],
      picks: index === 3 ? { 'fighter-weapon-training:fighter:5': picks['fighter-weapon-training:fighter:5'] } : {},
    })),
    inventory: inventory([worn('dagger', 'medium', 'main')]),
  });
  it('shows melee and thrown lines', () => {
    expect(result.equipment.weapons.map(({ name, attacks, damage, critical }) => ({ name, attacks, damage, critical }))).toEqual([
      // BAB +5 has no iterative attack yet, so one entry (the spec's `[9, 4]` assumed one).
      { name: 'Dagger', attacks: [9], damage: '1d4+3', critical: '19–20/×2' },
      { name: 'Dagger (thrown)', attacks: [9], damage: '1d4+3', critical: '19–20/×2' },
    ]);
  });
  it('lists the conditionals without the word vs', () => {
    expect(result.conditionals).toContainEqual(expect.objectContaining({ target: 'attack', vs: 'with Light Blades weapons', value: 1 }));
    expect(result.conditionals).toContainEqual(expect.objectContaining({ target: 'attack', vs: 'with Dagger', value: 1 }));
  });
});

describe('item effects and unarmed strikes', () => {
  it('applies skill kit bonuses while carried but not stored', () => {
    const kit = (location: InventoryEntry['location']) => evaluate(character('human', 'fighter', { str: 14 }, {
      inventory: inventory([{ ...carried('climbers-kit'), location }]),
    }));
    expect(skill(kit('carried'), 'climb')).toBe(2 + 2);
    expect(skill(kit('stored'), 'climb')).toBe(2);
  });
  it('shows an unarmed strike for monks', () => {
    const monk = evaluate(character('human', 'monk', { str: 14, wis: 14 }, { inventory: inventory([]) }));
    expect(monk.equipment.weapons[0]).toMatchObject({ name: 'Unarmed strike', damage: '1d6+2' });
  });
  it('shows no unarmed strike without the feat', () => {
    expect(evaluate(character('human', 'fighter', { str: 14 }, { inventory: inventory([]) })).equipment.weapons).toEqual([]);
  });
  it('doubles the threat range with Improved Critical', () => {
    const choices = character('human', 'fighter', { str: 14 }, { inventory: inventory([worn('longsword', 'medium', 'main')]) });
    const entry = (picks: Record<string, string[]>): AdvancementEntry => ({
      classId: 'fighter', hitDieResult: 1, skillRanks: {}, picks, replacements: [],
    });
    const line = evaluate({ ...choices, advancement: [...Array.from({ length: 6 }, () => entry({})),
      entry({ 'fighter-bonus:fighter:8': ['improved-critical-longsword'] })] }).equipment.weapons[0];
    expect(line.critical).toBe('17–20/×2');
  });
  it('takes -4 with a nonproficient weapon', () => {
    const wizard = evaluate(character('human', 'wizard', { str: 14 }, { inventory: inventory([worn('longsword', 'medium', 'main')]) }));
    expect(wizard.equipment.weapons[0].attacks).toEqual([0 + 2 - 4]);
    expect(wizard.equipment.weapons[0].notes).toContain('Not proficient');
  });
  it('halves the Strength bonus off hand and adds half again two-handed', () => {
    const sword = (grip: 'main' | 'off' | 'two-handed') => evaluate(character('human', 'fighter', { str: 16 }, {
      inventory: inventory([worn('longsword', 'medium', grip)]),
    })).equipment.weapons[0].damage;
    expect(sword('main')).toBe('1d8+3');
    expect(sword('off')).toBe('1d8+1');
    expect(sword('two-handed')).toBe('1d8+4');
  });
});
