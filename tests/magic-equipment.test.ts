import { describe, expect, it } from 'vitest';
import { coreCatalog } from '../src/catalog/core';
import {
  createCharacter, evaluateCharacter, type AdvancementEntry, type CharacterChoices, type Inventory, type InventoryEntry,
} from '../src/engine/character';
import { acquire, customize, equip, sell, startInventory, undoLast } from '../src/engine/inventory';

type Result = ReturnType<typeof evaluateCharacter>;
type Spec = Omit<InventoryEntry, 'key'>;

function inventory(entries: Spec[], coins = 0): Inventory {
  return { coins, log: [], entries: entries.map((entry, index) => ({ key: `e${index}`, ...entry })) };
}
const worn = (itemId: string, extra: Partial<Spec> = {}): Spec => ({ itemId, quantity: 1, location: 'equipped', size: 'medium', ...extra });
const held = (itemId: string, extra: Partial<Spec> = {}): Spec => worn(itemId, { grip: 'main', ...extra });

function character(raceId: string, classId: string, scores: Partial<CharacterChoices['baseScores']>, changes: Partial<CharacterChoices> = {}): CharacterChoices {
  return {
    ...createCharacter(), generation: { method: 'manual' }, creationStep: null, raceId, classId, favoredClassIds: [classId],
    baseScores: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10, ...scores }, ...changes,
  };
}
const evaluate = (choices: CharacterChoices): Result => evaluateCharacter(coreCatalog, choices);
const skill = (result: Result, id: string) => result.skills.find((entry) => entry.id === id)!.total;
const fighter = (items: Inventory, picks: Record<string, string[]> = { 'fighter-bonus': ['weapon-focus-longsword'] }) => character(
  'human', 'fighter', { str: 14, dex: 14, con: 14 }, { picks: { 'human-adjustment': ['racial-str'], ...picks }, inventory: items },
);
const plainKit = [worn('scale-mail'), worn('heavy-steel-shield'), held('longsword')];
const magicKit = [
  worn('scale-mail', { enhancement: 1 }), worn('heavy-steel-shield', { enhancement: 1 }), held('longsword', { enhancement: 1 }),
  worn('ring-of-protection-1'), worn('cloak-of-resistance-1'),
];

describe('worked example 1: magic gear on the human fighter', () => {
  const plain = evaluate(fighter(inventory(plainKit)));
  const result = evaluate(fighter(inventory(magicKit)));
  it('adds enhancement, deflection and resistance', () => {
    expect(result.stats).toMatchObject({ ac: 22, touchAc: 13, flatFootedAc: 20, cmd: 17 });
    expect(result.stats.fort).toBe(plain.stats.fort! + 1);
    expect(result.stats.ref).toBe(plain.stats.ref! + 1);
    expect(result.stats.will).toBe(plain.stats.will! + 1);
  });
  it('lessens the check penalties with masterwork', () => {
    expect(result.equipment.armor?.checkPenalty).toBe(-4);
    expect(skill(result, 'climb')).toBe(-1);
  });
  it('adds enhancement to the weapon line', () => {
    expect(result.equipment.weapons[0]).toMatchObject({ attacks: [6], damage: '1d8+4' });
  });
  it('ignores worn magic items that are only carried', () => {
    const carriedRing = evaluate(fighter(inventory([...plainKit, { ...worn('ring-of-protection-1'), location: 'carried' }])));
    expect(carriedRing.stats.ac).toBe(plain.stats.ac);
  });
});

describe('worked example 2 and 3: natural armor and bracers', () => {
  it('counts the amulet for AC and flat-footed AC only', () => {
    const base = evaluate(fighter(inventory(plainKit)));
    const amulet = evaluate(fighter(inventory([...plainKit, worn('amulet-of-natural-armor-2')])));
    expect(amulet.stats.ac).toBe(base.stats.ac! + 2);
    expect(amulet.stats.flatFootedAc).toBe(base.stats.flatFootedAc! + 2);
    expect(amulet.stats.touchAc).toBe(base.stats.touchAc);
    expect(amulet.stats.cmd).toBe(base.stats.cmd);
  });
  it('lets bracers of armor add to AC but not touch AC', () => {
    const wizard = (items: Spec[]) => evaluate(character('human', 'wizard', { dex: 14 }, { inventory: inventory(items) }));
    const bare = wizard([]);
    const bracers = wizard([worn('bracers-of-armor-3')]);
    expect(bracers.stats.ac).toBe(bare.stats.ac! + 3);
    expect(bracers.stats.touchAc).toBe(bare.stats.touchAc);
  });
  it('takes the higher of bracers and worn armor', () => {
    const fighterAc = (items: Spec[]) => evaluate(fighter(inventory(items))).stats.ac!;
    expect(fighterAc([worn('scale-mail'), worn('bracers-of-armor-3')])).toBe(fighterAc([worn('scale-mail')]));
    expect(fighterAc([worn('scale-mail'), worn('bracers-of-armor-8')])).toBe(fighterAc([worn('scale-mail')]) + 3);
  });
});

describe('worked example 4: ability belts', () => {
  const base = evaluate(fighter(inventory(magicKit)));
  const belted = evaluate(fighter(inventory([...magicKit, worn('belt-of-giant-strength-2')])));
  it('raises Strength, attacks and damage', () => {
    expect(belted.currentAbilities.str.score).toBe(18);
    expect(belted.stats.melee).toBe(base.stats.melee! + 1);
    expect(belted.equipment.weapons[0]).toMatchObject({ attacks: [7], damage: '1d8+5' });
  });
  it('raises the load limits', () => {
    expect(belted.equipment.load.limits).toEqual({ light: 100, medium: 200, heavy: 300 });
  });
  it('applies the two abilities chosen on a belt of physical might', () => {
    const might = evaluate(fighter(inventory([...plainKit, worn('belt-of-physical-might-2', { choices: { abilities: 'str,con' } })])));
    const plain = evaluate(fighter(inventory(plainKit)));
    expect(might.currentAbilities.str.score).toBe(plain.currentAbilities.str.score! + 2);
    expect(might.currentAbilities.con.score).toBe(plain.currentAbilities.con.score! + 2);
    expect(might.currentAbilities.dex.score).toBe(plain.currentAbilities.dex.score);
  });
});

describe('worked example 5: mithral', () => {
  it('lets the barbarian keep fast movement in a mithral breastplate', () => {
    const barbarian = (items: Spec[]) => evaluate(character('human', 'barbarian', { str: 14, dex: 12, con: 14 },
      { picks: { 'human-adjustment': ['racial-str'] }, inventory: inventory(items) }));
    expect(barbarian([worn('breastplate', { material: 'mithral' })]).stats).toMatchObject({ speed: 40 });
    expect(barbarian([worn('breastplate')]).stats.speed).toBe(30);
  });
  it('raises max Dex, lessens penalties and spell failure', () => {
    const wizardLike = evaluate(character('human', 'fighter', { str: 14, dex: 18 }, {
      inventory: inventory([worn('chainmail', { material: 'mithral' })]),
    }));
    const plain = evaluate(character('human', 'fighter', { str: 14, dex: 18 }, { inventory: inventory([worn('chainmail')]) }));
    expect(wizardLike.equipment.armor?.maxDex).toBe(4);
    expect(wizardLike.stats.spellFailure).toBe(plain.stats.spellFailure - 10);
    expect(wizardLike.equipment.armor?.checkPenalty).toBeGreaterThan(plain.equipment.armor!.checkPenalty);
  });
  it('shows adamantine damage reduction', () => {
    const adamant = evaluate(fighter(inventory([worn('full-plate', { material: 'adamantine' })])));
    expect(adamant.defenses.map(({ label }) => label)).toContain('DR 3/—');
  });
});

describe('worked example 6: weapon abilities', () => {
  const line = (spec: Partial<Spec>, picks?: Record<string, string[]>) => evaluate(fighter(inventory([held('longsword', spec)]), picks)).equipment.weapons[0];
  it('adds the ability damage text', () => {
    expect(line({ enhancement: 1, abilities: ['flaming'] }).damage).toBe('1d8+4 plus 1d6 fire');
  });
  it('doubles the threat range with keen, once', () => {
    expect(line({ enhancement: 1, abilities: ['keen'] }).critical).toBe('17–20/×2');
    const entry = (picks: Record<string, string[]>): AdvancementEntry => ({ classId: 'fighter', hitDieResult: 1, skillRanks: {}, picks, replacements: [] });
    const choices = fighter(inventory([held('longsword', { enhancement: 1, abilities: ['keen'] })]));
    const improved = evaluate({ ...choices, advancement: [...Array.from({ length: 6 }, () => entry({})),
      entry({ 'fighter-bonus:fighter:8': ['improved-critical-longsword'] })] }).equipment.weapons[0];
    expect(improved.critical).toBe('17–20/×2');
  });
  it('repeats the first attack with speed', () => {
    const fast = evaluate({ ...fighter(inventory([held('longsword', { enhancement: 3, abilities: ['speed'] })])),
      advancement: Array.from({ length: 6 }, (): AdvancementEntry => ({ classId: 'fighter', hitDieResult: 1, skillRanks: {}, picks: {}, replacements: [] })) });
    const attacks = fast.equipment.weapons[0].attacks;
    expect(attacks.length).toBe(3);
    expect(attacks[0]).toBe(attacks[1]);
  });
  it('lets masterwork replace, not add to, enhancement', () => {
    expect(line({}).attacks).toEqual([5]);
    expect(line({ masterwork: true }).attacks).toEqual([6]);
    expect(line({ masterwork: true, enhancement: 1 }).attacks).toEqual([6]);
    expect(line({ masterwork: true }).damage).toBe('1d8+3');
  });
  it('adds a thrown line for throwing', () => {
    const lines = evaluate(fighter(inventory([held('longsword', { enhancement: 1, abilities: ['throwing'] })]))).equipment.weapons;
    expect(lines.map(({ name }) => name)).toEqual(['+1 throwing longsword', '+1 throwing longsword (thrown)']);
  });
  it('tags materials and takes the silver damage penalty', () => {
    const silver = evaluate(fighter(inventory([held('longsword', { material: 'alchemical-silver' })]))).equipment.weapons[0];
    expect(silver.damage).toBe('1d8+2');
    expect(silver.notes).toContain('silver: -1 damage, minimum 1');
    expect(line({ material: 'cold-iron' }).notes).toContain('cold iron');
  });
  it('shows both ends of a double weapon', () => {
    const staff = evaluate(fighter(inventory([worn('quarterstaff', { grip: 'two-handed', enhancement: 1, second: { enhancement: 2 } })])))
      .equipment.weapons[0];
    expect(staff.name).toBe('+1/+2 quarterstaff');
    expect(staff.damage).toBe('1d6+5/1d6+6');
    expect(staff.notes.some((note) => note.startsWith('Other end: +'))).toBe(true);
  });
});

describe('armor and shield abilities', () => {
  it('applies skill bonuses, defenses and conditional bonuses while worn', () => {
    const result = evaluate(fighter(inventory([
      worn('scale-mail', { enhancement: 3, abilities: ['shadow', 'energy-resistance'], choices: { 'energy-resistance': 'fire' } }),
      worn('heavy-steel-shield', { enhancement: 1, abilities: ['arrow-catching'] }),
    ])));
    expect(skill(result, 'stealth')).toBeGreaterThanOrEqual(5 - 3);
    expect(result.defenses.map(({ label }) => label)).toContain('Resist fire 10');
    expect(result.conditionals).toContainEqual(expect.objectContaining({ target: 'ac', vs: 'ranged attacks', value: 1 }));
  });
});

describe('worked example 7: upgrading', () => {
  let counter = 0;
  const ids = () => ({ key: `k${++counter}`, id: `t${counter}`, at: `2026-01-01T00:00:${String(counter).padStart(2, '0')}Z` });
  const ok = <T extends { ok: boolean }>(result: T): Extract<T, { ok: true }> => {
    if (!result.ok) throw new Error((result as { message?: string }).message ?? 'failed');
    return result as Extract<T, { ok: true }>;
  };
  const start = () => {
    const base = ok(startInventory(1_000_000, 'Starting gold', ids())).inventory;
    return ok(acquire(base, coreCatalog, { itemId: 'longsword', quantity: 1, size: 'medium' }, ids())).inventory;
  };

  it('charges the difference, logs upgrade and undoes', () => {
    const owned = start();
    const key = owned.entries[0].key;
    const result = ok(customize(owned, coreCatalog, key, { enhancement: 1 }, {}, ids()));
    expect(result.inventory.coins).toBe(owned.coins - 230000);
    expect(result.inventory.log.at(-1)).toMatchObject({ kind: 'upgrade', label: 'Upgraded Longsword to +1 longsword', cp: -230000 });
    expect(result.inventory.entries[0]).toMatchObject({ itemId: 'longsword', enhancement: 1 });
    const undone = ok(undoLast(result.inventory, coreCatalog)).inventory;
    expect(undone.coins).toBe(owned.coins);
    expect(undone.entries).toEqual(owned.entries);
  });
  it('costs nothing while looting and labels the log', () => {
    const owned = start();
    const result = ok(customize(owned, coreCatalog, owned.entries[0].key, { enhancement: 1 }, { free: true }, ids()));
    expect(result.inventory.coins).toBe(owned.coins);
    expect(result.inventory.log.at(-1)?.label).toBe('Upgraded Longsword to +1 longsword (looted)');
  });
  it('refunds nothing for a downgrade', () => {
    const plain = start();
    const owned = ok(customize(plain, coreCatalog, plain.entries[0].key, { enhancement: 1 }, {}, ids())).inventory;
    const downgraded = ok(customize(owned, coreCatalog, owned.entries[0].key, {}, {}, ids()));
    expect(downgraded.inventory.coins).toBe(owned.coins);
    expect(downgraded.inventory.entries[0].enhancement).toBeUndefined();
  });
  it('refuses an upgrade the character cannot afford', () => {
    const owned = { ...start(), coins: 1000 };
    const result = customize(owned, coreCatalog, owned.entries[0].key, { enhancement: 1 }, {}, ids());
    expect(result).toEqual({ ok: false, message: 'Costs 2,300 gp; you have 10 gp.' });
  });
  it('splits one unit off a stack but changes an ammunition stack whole', () => {
    const base = ok(startInventory(10_000_000, 'Starting gold', ids())).inventory;
    const daggers = ok(acquire(base, coreCatalog, { itemId: 'dagger', quantity: 3, size: 'medium' }, ids())).inventory;
    const split = ok(customize(daggers, coreCatalog, daggers.entries[0].key, { masterwork: true }, {}, ids())).inventory;
    expect(split.entries.map(({ quantity, masterwork }) => [quantity, masterwork])).toEqual([[2, undefined], [1, true]]);
    const arrows = ok(acquire(base, coreCatalog, { itemId: 'arrows', quantity: 20, size: 'medium' }, ids())).inventory;
    const upgraded = ok(customize(arrows, coreCatalog, arrows.entries[0].key, { enhancement: 1 }, {}, ids())).inventory;
    expect(upgraded.entries).toHaveLength(1);
    expect(upgraded.entries[0]).toMatchObject({ quantity: 20, enhancement: 1 });
    expect(upgraded.coins).toBe(arrows.coins - 20 * 4600);
  });
  it('buys a customized item and logs its full name', () => {
    const base = ok(startInventory(10_000_000, 'Starting gold', ids())).inventory;
    const bought = ok(acquire(base, coreCatalog, { itemId: 'longsword', quantity: 1, size: 'medium', custom: { enhancement: 1, abilities: ['flaming'] } }, ids())).inventory;
    expect(bought.coins).toBe(10_000_000 - 831500);
    expect(bought.log.at(-1)).toMatchObject({ kind: 'buy', label: 'Bought +1 flaming longsword' });
    const refused = acquire(base, coreCatalog, { itemId: 'club', quantity: 1, size: 'medium', custom: { enhancement: 1, abilities: ['keen'] } }, ids());
    expect(refused).toEqual({ ok: false, message: 'Keen needs a piercing or slashing weapon.' });
  });
  it('sells a customized item for half its market price', () => {
    const base = ok(startInventory(10_000_000, 'Starting gold', ids())).inventory;
    const bought = ok(acquire(base, coreCatalog, { itemId: 'longsword', quantity: 1, size: 'medium', custom: { enhancement: 1 } }, ids())).inventory;
    const sold = ok(sell(bought, coreCatalog, bought.entries[0].key, 1, ids())).inventory;
    expect(sold.coins - bought.coins).toBe(115750);
  });
});

describe('wearing magic items', () => {
  const ids = () => ({ key: 'x', id: 'y', at: '2026-01-01T00:00:00Z' });
  const ok = <T extends { ok: boolean }>(result: T): Extract<T, { ok: true }> => {
    if (!result.ok) throw new Error((result as { message?: string }).message ?? 'failed');
    return result as Extract<T, { ok: true }>;
  };
  void ids;
  it('holds two rings and moves the oldest ring when a third is worn', () => {
    const carried = (itemId: string, key: string): InventoryEntry => ({ key, itemId, quantity: 1, location: 'carried', size: 'medium' });
    const rings: Inventory = { coins: 0, log: [], entries: [
      carried('ring-of-protection-1', 'a'), carried('ring-of-climbing', 'b'), carried('ring-of-swimming', 'c'),
    ] };
    const one = ok(equip(rings, coreCatalog, 'a'));
    const two = ok(equip(one.inventory, coreCatalog, 'b'));
    expect(two.moved).toEqual([]);
    const three = ok(equip(two.inventory, coreCatalog, 'c'));
    expect(three.moved).toEqual(['Ring of protection +1']);
    expect(three.inventory.entries.filter((entry) => entry.location === 'equipped').map(({ key }) => key).sort()).toEqual(['b', 'c']);
  });
  it('replaces an item in a full slot', () => {
    const carried = (itemId: string, key: string): InventoryEntry => ({ key, itemId, quantity: 1, location: 'carried', size: 'medium' });
    const belts: Inventory = { coins: 0, log: [], entries: [carried('belt-of-giant-strength-2', 'a'), carried('belt-of-giant-strength-4', 'b')] };
    const first = ok(equip(belts, coreCatalog, 'a'));
    const second = ok(equip(first.inventory, coreCatalog, 'b'));
    expect(second.moved).toEqual(['Belt of giant strength +2']);
  });
});
