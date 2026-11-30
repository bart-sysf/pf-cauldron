import { describe, expect, it } from 'vitest';
import { characterCatalog } from '../src/catalog/character-catalog';
import { coreCatalog } from '../src/catalog/core';
import { createCharacter, evaluateCharacter, type CharacterChoices, type Inventory } from '../src/engine/character';
import { acquire, equip, sell, undoLast, type Outcome } from '../src/engine/inventory';
import { inventoryOf, owned } from './helpers';

type Result = ReturnType<typeof evaluateCharacter>;

const tiers = [
  { tier: 'minor', gp: 12000, resist: 10 },
  { tier: 'major', gp: 28000, resist: 20 },
  { tier: 'greater', gp: 44000, resist: 30 },
];
const energies = ['acid', 'cold', 'electricity', 'fire', 'sonic'];
const item = (id: string) => coreCatalog.items.find((entry) => entry.id === id);
const sourceOf = (id: string) => coreCatalog.sourceIdByKind.items[id];

let next = 0;
const ids = () => ({ key: `k${++next}`, id: `t${next}`, at: '2026-11-30T00:00:00Z' });
function ok(outcome: Outcome): Inventory {
  if (!outcome.ok) throw new Error(outcome.message);
  return outcome.inventory;
}
const buy = (inventory: Inventory, itemId: string, free = false) =>
  ok(acquire(inventory, coreCatalog, { itemId, quantity: 1, size: 'medium', free }, ids()));
const lastKey = (inventory: Inventory) => inventory.entries[inventory.entries.length - 1].key;

function character(inventory: Inventory, changes: Partial<CharacterChoices> = {}): CharacterChoices {
  return {
    ...createCharacter(), generation: { method: 'manual' }, creationStep: null, raceId: 'human', classId: 'fighter', favoredClassIds: ['fighter'],
    baseScores: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }, picks: { 'human-adjustment': ['racial-str'], 'fighter-bonus': ['weapon-focus-longsword'] },
    inventory, ...changes,
  };
}
const evaluate = (inventory: Inventory, changes: Partial<CharacterChoices> = {}): Result => {
  const choices = character(inventory, changes);
  return evaluateCharacter(characterCatalog(coreCatalog, choices), choices);
};
const worn = (...itemIds: string[]) => inventoryOf(itemIds.map((id) => owned(id)));
const labels = (result: Result) => result.defenses.map(({ label }) => label);
const skill = (result: Result, id: string) => result.skills.find((entry) => entry.id === id)!;

describe('ring of energy resistance', () => {
  const cases = tiers.flatMap(({ tier, gp, resist }) => energies.map((energy) => ({ tier, energy, gp, resist })));
  it.each(cases)('prices and applies $tier $energy', ({ tier, energy, gp, resist }) => {
    const id = `ring-of-energy-resistance-${tier}-${energy}`;
    expect(item(id)).toMatchObject({
      name: `Ring of energy resistance, ${tier} (${energy})`, type: 'wondrous', slot: 'ring', price: gp * 100, weight: 0,
      effects: [{ kind: 'defense', defense: 'resist', label: energy, value: resist }],
    });
    expect(sourceOf(id)).toBe('core');
    expect(labels(evaluate(worn(id)))).toEqual([`Resist ${energy} ${resist}`]);
  });
});

describe('amulet of bullet protection', () => {
  it('keeps the luck bonus conditional', () => {
    const base = evaluate(inventoryOf([]));
    const amulet = evaluate(worn('amulet-of-bullet-protection-2'));
    expect(item('amulet-of-bullet-protection-2')).toMatchObject({ price: 600000, slot: 'neck', weight: 0 });
    expect(amulet.stats).toMatchObject({ ac: base.stats.ac, touchAc: base.stats.touchAc, cmd: base.stats.cmd });
    expect(amulet.conditionals).toContainEqual(expect.objectContaining({ target: 'ac', value: 2, vs: 'firearm attacks that target touch AC', bonusType: 'luck' }));
  });
});

describe('ring of maniacal devices', () => {
  it('lets an untrained wearer use Disable Device with a competence bonus', () => {
    const bare = skill(evaluate(inventoryOf([])), 'disable-device');
    expect(bare.total).toBeNull();
    const ring = skill(evaluate(worn('ring-of-maniacal-devices')), 'disable-device');
    expect(ring.total).toBe(5);
  });
});

type Row = [id: string, source: 'core' | 'ue', slot: string, gp: number, lb: number];
const rows: Row[] = [
  ['goggles-of-minute-seeing', 'core', 'eyes', 2500, 0], ['goggles-of-night', 'core', 'eyes', 12000, 0],
  ['vest-of-escape', 'core', 'chest', 5200, 0], ['periapt-of-health', 'core', 'neck', 7500, 0],
  ['ring-of-maniacal-devices', 'ue', 'ring', 5000, 0], ['belt-of-tumbling', 'ue', 'belt', 800, 1],
  ['gloves-of-larceny', 'ue', 'hands', 2500, 1], ['healers-gloves', 'ue', 'hands', 2500, 0],
  ['snakeskin-tunic', 'ue', 'chest', 8000, 2], ['acrobat-slippers', 'ue', 'feet', 3000, 2],
  ['eyes-of-keen-sight', 'ue', 'eyes', 6000, 0],
  ...[1500, 6000, 13500, 24000, 37500].map((gp, index): Row => [`amulet-of-bullet-protection-${index + 1}`, 'ue', 'neck', gp, 0]),
];

describe('catalog batch', () => {
  it.each(rows)('records %s with its printed price, weight, slot and source', (id, source, slot, gp, lb) => {
    expect(item(id)).toMatchObject({ type: 'wondrous', slot, price: gp * 100, weight: lb });
    const found = item(id);
    expect(found?.type === 'wondrous' ? found.effects.length : 0).toBeGreaterThan(0);
    expect(sourceOf(id)).toBe(source);
  });
  it('has no duplicate item IDs and 31 new records', () => {
    const all = coreCatalog.items.map(({ id }) => id);
    expect(new Set(all).size).toBe(all.length);
    const added = all.filter((id) => rows.some(([row]) => row === id) || id.startsWith('ring-of-energy-resistance-'));
    expect(added).toHaveLength(31);
  });
  it('keeps existing reprints on their existing IDs', () => {
    expect(item('ring-of-protection-1')).toBeDefined();
    expect(item('eyes-of-the-eagle')).toBeDefined();
  });
  it('lists Core reprints with Ultimate Equipment disabled', () => {
    const catalog = characterCatalog(coreCatalog, { ...createCharacter(), disabledSources: ['ue'] });
    const has = (id: string) => catalog.items.some((entry) => entry.id === id);
    expect(has('periapt-of-health') && has('ring-of-energy-resistance-minor-fire')).toBe(true);
    expect(has('acrobat-slippers') || has('amulet-of-bullet-protection-1')).toBe(false);
  });
});

describe('effects', () => {
  const effects = (id: string) => (item(id) as { effects: unknown[] }).effects;
  it('shows the specified defenses', () => {
    expect(labels(evaluate(worn('goggles-of-night')))).toEqual(['Darkvision 60 ft']);
    expect(labels(evaluate(worn('periapt-of-health')))).toEqual(['Immune: disease']);
    expect(labels(evaluate(worn('eyes-of-keen-sight')))).toContain('Low-light vision');
  });
  it('adds the competence skill bonuses', () => {
    const base = evaluate(inventoryOf([]));
    const delta = (id: string, skillId: string) => (skill(evaluate(worn(id)), skillId).total ?? 0) - (skill(base, skillId).total ?? 0);
    expect(delta('healers-gloves', 'heal')).toBe(5);
    expect(delta('vest-of-escape', 'escape-artist')).toBe(6);
    expect(delta('eyes-of-keen-sight', 'perception')).toBe(2);
    expect(effects('gloves-of-larceny')).not.toContainEqual(expect.objectContaining({ kind: 'untrained-skill' }));
  });
  it('keeps conditional modifiers out of unconditional totals', () => {
    const base = evaluate(inventoryOf([]));
    for (const id of ['belt-of-tumbling', 'acrobat-slippers']) {
      const result = evaluate(worn(id));
      expect(result.stats).toMatchObject({ cmd: base.stats.cmd, ref: base.stats.ref });
      expect(skill(result, 'acrobatics').total).toBe(skill(base, 'acrobatics').total);
    }
    const slippers = evaluate(worn('acrobat-slippers'));
    expect(slippers.conditionals).toEqual(expect.arrayContaining([
      expect.objectContaining({ target: 'cmd', value: 2, vs: 'trip maneuvers' }),
      expect.objectContaining({ target: 'ref', value: 2, vs: 'to avoid falling or falling prone' }),
    ]));
    const tunic = evaluate(worn('snakeskin-tunic'));
    expect(tunic.stats.ac).toBe(base.stats.ac! + 2); // +1 armor and +1 from Dex 12
    expect(tunic.stats.fort).toBe(base.stats.fort);
    expect(tunic.conditionals).toContainEqual(expect.objectContaining({ value: 2, vs: 'poison' }));
  });
  it('requires the item to be worn', () => {
    const base = evaluate(inventoryOf([]));
    for (const location of ['carried', 'stored'] as const) {
      const result = evaluate(inventoryOf([owned('ring-of-energy-resistance-minor-fire', location), owned('amulet-of-bullet-protection-2', location), owned('healers-gloves', location)]));
      expect(result.defenses).toEqual([]);
      expect(result.conditionals).toEqual(base.conditionals);
      expect(skill(result, 'heal').total).toBe(skill(base, 'heal').total);
    }
  });
});

describe('maniacal devices and vest of escape', () => {
  const total = (...itemIds: string[]) => skill(evaluate(worn(...itemIds)), 'disable-device').total;
  it('keeps the trained-only requirement unless the ring is worn', () => {
    expect(total()).toBeNull();
    expect(total('ring-of-maniacal-devices')).toBe(5);
    expect(total('ring-of-maniacal-devices', 'vest-of-escape')).toBe(5);
    expect(total('vest-of-escape')).toBeNull();
  });
  it('also unlocks Craft (traps)', () => {
    expect(skill(evaluate(worn('ring-of-maniacal-devices')), 'craft-traps').total).toBe(5);
  });
});

describe('acquisition and slot replacement', () => {
  const start = () => inventoryOf([], 2_000_000);
  it('debits the price on Buy, costs nothing on Loot and undoes both', () => {
    const bought = buy(start(), 'ring-of-energy-resistance-minor-fire');
    expect(bought.coins).toBe(800_000);
    const undone = ok(undoLast(bought, coreCatalog));
    expect(undone.coins).toBe(2_000_000);
    expect(undone.entries).toEqual([]);
    const looted = buy(start(), 'amulet-of-bullet-protection-2', true);
    expect(looted.coins).toBe(2_000_000);
    expect(ok(undoLast(looted, coreCatalog)).entries).toEqual([]);
  });
  it('sells at half the paid price', () => {
    const bought = buy(start(), 'healers-gloves');
    expect(ok(sell(bought, coreCatalog, lastKey(bought), 1, ids())).coins).toBe(1_875_000);
  });
  it('keeps one resist entry and returns the oldest ring on a third equip', () => {
    let inventory = start();
    const keys: string[] = [];
    for (const id of ['ring-of-energy-resistance-minor-fire', 'ring-of-energy-resistance-major-fire', 'ring-of-energy-resistance-minor-cold']) {
      inventory = buy(inventory, id, true);
      keys.push(lastKey(inventory));
    }
    inventory = ok(equip(inventory, coreCatalog, keys[0]));
    inventory = ok(equip(inventory, coreCatalog, keys[1]));
    expect(labels(evaluate(inventory))).toEqual(['Resist fire 20']);
    inventory = ok(equip(inventory, coreCatalog, keys[2]));
    expect(inventory.entries.find(({ key }) => key === keys[0])!.location).toBe('carried');
    expect(labels(evaluate(inventory)).sort()).toEqual(['Resist cold 10', 'Resist fire 20']);
  });
  it('replaces another item on a single-item slot', () => {
    let inventory = start();
    for (const id of ['amulet-of-bullet-protection-1', 'periapt-of-health']) {
      inventory = buy(inventory, id, true);
      inventory = ok(equip(inventory, coreCatalog, lastKey(inventory)));
    }
    expect(inventory.entries.filter(({ location }) => location === 'equipped')).toHaveLength(1);
    expect(labels(evaluate(inventory))).toEqual(['Immune: disease']);
    expect(evaluate(inventory).conditionals.filter(({ target }) => target === 'ac')).toEqual([]);
  });
});

describe('source off and save round trip', () => {
  const ring = 'ring-of-energy-resistance-major-fire';
  const gear = inventoryOf([owned(ring), owned('acrobat-slippers'), owned('amulet-of-bullet-protection-2')]);
  it('suppresses UE effects and keeps Core effects while the entries stay saved', () => {
    const off = evaluate(gear, { disabledSources: ['ue'] });
    expect(labels(off)).toEqual(['Resist fire 20']);
    expect(off.conditionals.filter(({ vs }) => /firearm|trip|falling/.test(vs))).toEqual([]);
    const back = evaluate(JSON.parse(JSON.stringify(gear)) as Inventory, { disabledSources: [] });
    expect(back.conditionals.filter(({ vs }) => /firearm|trip|falling/.test(vs))).toHaveLength(3);
    expect(gear.entries).toHaveLength(3);
  });
  it('lists the UE entries as turned off', () => {
    const turnedOff = characterCatalog(coreCatalog, { ...character(gear), disabledSources: ['ue'] }).turnedOff;
    expect(Object.keys(turnedOff)).toEqual(expect.arrayContaining(['items:acrobat-slippers', 'items:amulet-of-bullet-protection-2']));
    expect(turnedOff[`items:${ring}`]).toBeUndefined();
  });
});
