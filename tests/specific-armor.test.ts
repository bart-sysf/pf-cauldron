import { expect, test } from 'vitest';
import { coreCatalog } from '../src/catalog/core';
import { characterCatalog } from '../src/catalog/character-catalog';
import { customPrice, effectiveGear, entryWeight, isCustomizable, wielderVariant } from '../src/engine/customization';
import type { Armor, Shield } from '../src/catalog/types';
import { activate, activationRows, deactivate, restore, switchMode } from '../src/engine/activation';
import { evaluateCharacter, type CharacterChoices } from '../src/engine/character';
import { acquire } from '../src/engine/inventory';
import { rest } from '../src/engine/session';
import { barbarian, inventory } from './seeds';
import { readLedger } from './ledger';

const rows = readLedger('armor-ledger.md');
const find = (id: string) => coreCatalog.items.find((item) => item.id === id);

test('the armor ledger lists 62 new IDs and the migrated speed armor', () => {
  expect(rows).toHaveLength(63);
  const counts = (owner: string) => rows.filter((row) => row.owner === owner && row.id !== 'mithral-full-plate-of-speed').length;
  expect([counts('core'), counts('apg'), counts('ue'), counts('ui')]).toEqual([13, 19, 28, 2]);
});

test('lists Elven chain with Core ownership and a UE reprint', () => {
  expect(coreCatalog.items.filter(({ id }) => id === 'elven-chain')).toHaveLength(1);
  expect(coreCatalog.sourceIdByKind.items['elven-chain']).toBe('core');
  expect(coreCatalog.reprintedIn.items?.['elven-chain']).toEqual(['ue']);
});

// Specific magic shields don't bash yet; that is follow-up work to the mundane arms and armor feature.
const copiedExcept = new Set(['id', 'name', 'price', 'weight', 'note', 'fixed', 'modes', 'effects', 'activations', 'activationResources', 'bash']);
const modes: Record<string, string[]> = {
  'invincible-armor': ['plate', 'chain', 'scales'],
  'prismatic-plate': ['red', 'orange', 'yellow', 'green', 'blue', 'indigo', 'violet'],
};

test.each(rows.map((row) => [row.id, row] as const))('%s matches its ledger row', (id, row) => {
  const matches = coreCatalog.items.filter((item) => item.id === id);
  expect(matches).toHaveLength(1);
  const item = matches[0]!;
  expect(coreCatalog.sourceIdByKind.items[id]).toBe(row.owner);
  expect(item.name).toBe(row.name);
  expect(item.price).toBe(row.price);
  expect(item.weight).toBe(row.weight);
  const base = find(row.base)!;
  expect(item.type).toBe(base.type);
  for (const [key, value] of Object.entries(base)) {
    // Elven chain is light armor outright, so its proficiency differs from chainmail's.
    if (id === 'elven-chain' && key === 'proficiency') continue;
    if (!copiedExcept.has(key)) expect((item as unknown as Record<string, unknown>)[key], key).toEqual(value);
  }
  if (item.type !== 'armor' && item.type !== 'shield') throw new Error(`${id} is not armor`);
  const fixed = item.fixed!;
  expect(fixed.enhancement).toBe(row.enhancement);
  expect(fixed.abilities ?? []).toEqual(row.abilities);
  expect(fixed.material).toBe(row.material);
  expect(fixed.spikes ?? false).toBe(row.spikes);
  expect(fixed.overrides ?? {}).toEqual(row.overrides);
  expect((item.modes ?? []).map((mode) => mode.id)).toEqual(modes[id] ?? []);
  const powers = id === 'mithral-full-plate-of-speed' ? ['speed'] : row.powers;
  expect((item.activations ?? []).map((power) => power.id)).toEqual(powers);
  expect(isCustomizable(item)).toBe(false);
  expect(customPrice(coreCatalog, { itemId: id, size: 'medium', enhancement: fixed.enhancement, abilities: fixed.abilities, material: fixed.material })).toBe(row.price);
});

test('Core and APG armor is reprinted by UE and shows the UE label when only UE is on', () => {
  const reprinted = rows.filter(({ owner }) => owner === 'core' || owner === 'apg').map(({ id }) => id);
  expect(reprinted).toHaveLength(33);
  for (const id of reprinted) expect(coreCatalog.reprintedIn.items?.[id], id).toEqual(['ue']);
  const ue = characterCatalog(coreCatalog, { disabledSources: ['apg'] });
  expect(ue.sourceByKind.items['mistmail']).toBe('Pathfinder RPG Ultimate Equipment');
  for (const row of rows.filter(({ owner }) => owner === 'ue' || owner === 'ui')) expect(coreCatalog.reprintedIn.items?.[row.id]).toBeUndefined();
});

test.each([
  ['chain-shirt', { material: 'mithral' }, 110000],
  ['full-plate', { material: 'dragonhide' }, 330000],
  ['breastplate', { material: 'adamantine' }, 1020000],
  ['heavy-wooden-shield', { material: 'darkwood' }, 25700],
  ['heavy-steel-shield', { material: 'mithral' }, 102000],
  ['heavy-steel-shield', { material: 'living-steel' }, 12000],
  ['full-plate', { material: 'adamantine' }, 1650000],
] as const)('customizing %s with %o costs its table price', (itemId, custom, price) => {
  expect(customPrice(coreCatalog, { itemId, size: 'medium', ...custom })).toBe(price);
});

// Accepted differences from the printed tables.
test('the darkwood buckler follows the material rule, not the misprinted 203 gp', () => {
  // UE prints 203 gp, which is the light wooden shield's darkwood price (3 + 50 + 150); a buckler is 5 + 50 + 150.
  expect(customPrice(coreCatalog, { itemId: 'buckler', size: 'medium', material: 'darkwood' })).toBe(20500);
});

test('Elven chain is light armor for proficiency too, and keeps its printed price above mithral chainmail', () => {
  // The Core Rulebook calls Elven chain light armor outright; mithral chainmail stays medium armor for proficiency.
  expect(customPrice(coreCatalog, { itemId: 'chainmail', size: 'medium', material: 'mithral' })).toBe(415000);
  expect(coreCatalog.items.find(({ id }) => id === 'elven-chain')?.price).toBe(515000);
  const chainmail = find('chainmail') as Armor;
  expect(effectiveGear(coreCatalog, chainmail, { itemId: 'chainmail', size: 'medium', material: 'mithral' }).proficiency).toBe('medium-armor');
  expect(gearOf('elven-chain').proficiency).toBe('light-armor');
});

const must = <T extends { ok: boolean }>(result: T): Extract<T, { ok: true }> => {
  if (!result.ok) throw new Error(JSON.stringify(result));
  return result as Extract<T, { ok: true }>;
};
const ids = (key: string) => ({ key, id: key, at: '2026-12-02T00:00:00Z' });
/** The entry a free acquisition stores, worn. */
function wornEntry(itemId: string) {
  const bought = must(acquire(inventory([]), coreCatalog, { itemId, quantity: 1, size: 'medium', free: true }, ids('k'))).inventory;
  return { ...bought.entries[0]!, location: 'equipped' as const };
}
const gearOf = (itemId: string, alignment?: string) => {
  const item = find(itemId) as Armor | Shield;
  return effectiveGear(coreCatalog, item, wornEntry(itemId), { classIds: new Set(['fighter']), alignment });
};
const fighter = (itemIds: string[], alignment = 'Neutral Evil') => barbarian({
  classId: 'fighter', favoredClassIds: ['fighter'], alignment, advancement: [],
  inventory: { coins: 0, log: [], entries: itemIds.map((id, index) => ({ ...wornEntry(id), key: index ? `k${index}` : 'k' })) },
});
const sheet = (choices: CharacterChoices) => evaluateCharacter(coreCatalog, choices);
const defense = (choices: CharacterChoices) => sheet(choices).defenses.map(({ label }) => label);

test.each([
  ['celestial-armor', { bonus: 9, category: 'light', maxDex: 8, checkPenalty: -2, spellFailure: 15 }],
  ['elven-chain', { bonus: 6, category: 'light', maxDex: 4, checkPenalty: -2, spellFailure: 20 }],
  ['catskin-leather', { bonus: 3, category: 'light', checkPenalty: 0, spellFailure: 10 }],
  ['mithral-full-plate-of-speed', { bonus: 10, category: 'medium', maxDex: 3, checkPenalty: -3, spellFailure: 25 }],
  ['rhino-hide', { bonus: 6, category: 'medium', maxDex: 4, checkPenalty: -1, spellFailure: 20 }],
  ['dwarven-plate', { bonus: 9, category: 'heavy', maxDex: 1, checkPenalty: -5, spellFailure: 35 }],
] as const)('%s wears with its printed statistics', (id, expected) => {
  const gear = gearOf(id);
  expect(gear).toMatchObject({ ...expected, name: find(id)!.name });
  if (!('maxDex' in expected)) expect(gear.maxDex).toBeUndefined();
});

test('Elven chain and the speed armor stay fixed and keep their pool', () => {
  const entry = wornEntry('elven-chain');
  expect(entry).toMatchObject({ material: 'mithral' });
  expect(entry.enhancement).toBeUndefined();
  expect(acquire(inventory([], 600_000), coreCatalog, { itemId: 'elven-chain', quantity: 1, size: 'medium', custom: { enhancement: 1 } }, ids('b')))
    .toMatchObject({ ok: false, message: 'Its magic is fixed.' });
  expect(must(acquire(inventory([], 600_000), coreCatalog, { itemId: 'elven-chain', quantity: 1, size: 'medium' }, ids('b'))).inventory.coins).toBe(85_000);
  expect(entryWeight(coreCatalog, entry)).toBe(20);
  expect(wornEntry('mithral-full-plate-of-speed').activationState).toEqual({});
  expect(customPrice(coreCatalog, wornEntry('mithral-full-plate-of-speed'))).toBe(2_650_000);
  expect(sheet(fighter(['dwarven-plate'])).defenses.map(({ label }) => label)).toContain('DR 3/—');
});

test('Mail of malevolence is +2 unrighteous only for an evil wearer', () => {
  expect(gearOf('mail-of-malevolence', 'Neutral Evil')).toMatchObject({ bonus: 8, name: 'Mail of malevolence (+2 unrighteous)' });
  expect(gearOf('mail-of-malevolence', 'Lawful Evil')).toMatchObject({ bonus: 8 });
  for (const alignment of ['Chaotic Neutral', 'True Neutral', 'Lawful Good', undefined]) {
    expect(gearOf('mail-of-malevolence', alignment)).toMatchObject({ bonus: 6, name: 'Mail of malevolence' });
  }
  expect(wielderVariant(find('mail-of-malevolence'), { classIds: new Set(), alignment: 'Neutral Evil' })).toMatchObject({ alignment: 'evil' });
  expect(wielderVariant(find('mail-of-malevolence'), { classIds: new Set(), alignment: 'Evilish' })).toBeUndefined();
});

test('Invincible armor applies the first mode by default and switching modes takes the immediate action and can be undone', () => {
  const choices = fighter(['invincible-armor']);
  expect(defense(choices)).toEqual(expect.arrayContaining(['DR 10/bludgeoning or piercing', 'Resist acid 5', 'Resist sonic 5']));
  const row = activationRows(coreCatalog, choices).find((candidate) => candidate.entryKey === 'k')!;
  expect(row).toMatchObject({ name: 'Mode', modeName: 'Heavy plate', outcomes: [], modes: [{ id: 'chain', label: 'Chainmail', action: 'Immediate action' }, { id: 'scales', label: 'Metal scales' }] });
  const scales = must(switchMode(coreCatalog, choices, 'k', 'scales'));
  expect(scales.note).toBe('Invincible armor · Metal scales');
  expect(defense(scales.choices)).toContain('DR 10/piercing or slashing');
  expect(defense(scales.choices)).not.toContain('DR 10/bludgeoning or piercing');
  expect(switchMode(coreCatalog, scales.choices, 'k', 'scales')).toMatchObject({ ok: false, message: 'That mode is already active.' });
  expect(switchMode(coreCatalog, scales.choices, 'k', 'wings')).toMatchObject({ ok: false, message: 'That mode is unavailable.' });
  const carried = { ...choices, inventory: { ...choices.inventory!, entries: choices.inventory!.entries.map((held) => ({ ...held, location: 'carried' as const })) } };
  expect(switchMode(coreCatalog, carried, 'k', 'scales')).toMatchObject({ ok: false, message: 'Wear Invincible armor first.' });
  expect(defense(carried)).not.toContain('Resist acid 5');
  // Undo restores the earlier choices, so the first mode applies again.
  expect(defense(choices)).toContain('DR 10/bludgeoning or piercing');
  const red = fighter(['prismatic-plate']);
  expect(defense(red)).toContain('Resist fire 30');
  expect(defense(must(switchMode(coreCatalog, red, 'k', 'green')).choices)).toContain('Immune: poison');
});

const run = (choices: CharacterChoices, power: string, eventKey: string, entryKey = 'k') =>
  activate(coreCatalog, choices, { entryKey, power, eventKey }, ids(eventKey));
const rowOf = (choices: CharacterChoices, power: string) => activationRows(coreCatalog, choices).find((row) => row.power === power)!;

test('daily, weekly and two-day powers spend their own uses; weekly and two-day ones recover through Recover', () => {
  const lion = fighter(['lions-shield']);
  const bitten = must(run(lion, 'bite', 'a')).choices;
  expect(rowOf(bitten, 'bite').resource).toBe('2 of 3 uses left per day');
  expect(rowOf(rest(coreCatalog, bitten, 0), 'bite').resource).toBe('3 of 3 uses left per day');
  for (const [id, power, label] of [['banded-mail-of-luck', 'luck', 'Recover weekly use'], ['absorbing-shield', 'disintegrate', 'Recover two-day recharge'],
    ['diviners-blight', 'imitate', 'Recover weekly use']] as const) {
    const used = rest(coreCatalog, must(run(fighter([id]), power, 'a')).choices, 0);
    expect(rowOf(used, power)).toMatchObject({ recovery: { label } });
    expect(run(used, power, 'b')).toMatchObject({ ok: false });
    const recovered = must(restore(coreCatalog, used, 'k', undefined, `${power}-uses`)).choices;
    expect(run(recovered, power, 'c')).toMatchObject({ ok: true });
  }
});

test('the collapsible tower adds +2 AC while its tower form lasts', () => {
  const choices = fighter(['collapsible-tower']);
  const ac = (state: CharacterChoices) => sheet(state).stats.ac!;
  const tower = must(run(choices, 'tower', 'a')).choices;
  expect(ac(tower) - ac(choices)).toBe(2);
  expect(rowOf(tower, 'tower').resource).toBe('2 of 3 uses left per day');
  const record = tower.session!.itemActivations![0]!;
  expect(ac(must(deactivate(tower, record.key)).choices)).toBe(ac(choices));
});

test('worn effects apply only while worn', () => {
  const choices = fighter(['boneless-leather']);
  const skillTotal = (state: CharacterChoices) => sheet(state).skills.find(({ id }) => id === 'escape-artist')!.total ?? 0;
  const carried = { ...choices, inventory: { ...choices.inventory!, entries: choices.inventory!.entries.map((held) => ({ ...held, location: 'carried' as const })) } };
  expect(skillTotal(choices) - skillTotal(carried)).toBe(5);
  expect(defense(choices)).toContain('DR 5/piercing or slashing');
  expect(defense(carried)).not.toContain('DR 5/piercing or slashing');
});
