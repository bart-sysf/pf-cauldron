import { expect, test } from 'vitest';
import { coreCatalog } from '../src/catalog/core';
import { characterCatalog } from '../src/catalog/character-catalog';
import { applicableAbilities, customPrice, entryWeight, isCustomizable, validateCustomization, weaponCustom } from '../src/engine/customization';
import type { Item, Weapon } from '../src/catalog/types';
import { activate, activationRows } from '../src/engine/activation';
import { evaluateCharacter, type CharacterChoices } from '../src/engine/character';
import { acquire } from '../src/engine/inventory';
import { inventoryIssues } from '../src/engine/source-issues';
import { rest } from '../src/engine/session';
import { barbarian, entry, inventory } from './seeds';
import { readLedger } from './ledger';

const rows = readLedger('weapon-ledger.md');
const find = (id: string) => coreCatalog.items.find((item) => item.id === id);

test('the weapon ledger lists 94 new IDs', () => {
  expect(rows).toHaveLength(94);
  expect(new Set(rows.map(({ id }) => id)).size).toBe(94);
  expect(rows.filter(({ owner }) => owner === 'core')).toHaveLength(30);
  expect(rows.filter(({ owner }) => owner === 'apg')).toHaveLength(15);
  expect(rows.filter(({ owner }) => owner === 'uc')).toHaveLength(2);
  expect(rows.filter(({ owner }) => owner === 'ue')).toHaveLength(41);
  expect(rows.filter(({ owner }) => owner === 'ui')).toHaveLength(6);
});

test('lists Flame tongue with Core ownership and a UE reprint', () => {
  expect(coreCatalog.items.filter(({ id }) => id === 'flame-tongue')).toHaveLength(1);
  expect(coreCatalog.sourceIdByKind.items['flame-tongue']).toBe('core');
  expect(coreCatalog.reprintedIn.items?.['flame-tongue']).toEqual(['ue']);
});

const copiedExcept = new Set(['id', 'name', 'price', 'weight', 'note', 'bundle', 'countsAs', 'consumable', 'fixed', 'activations',
  'activationResources', 'heldEffects', 'effects']);

test.each(rows.map((row) => [row.id, row] as const))('%s matches its ledger row', (id, row) => {
  const matches = coreCatalog.items.filter((item) => item.id === id);
  expect(matches).toHaveLength(1);
  const item = matches[0]!;
  expect(coreCatalog.sourceIdByKind.items[id]).toBe(row.owner);
  expect(item.name).toBe(row.name);
  expect(item.price).toBe(row.price);
  expect(item.weight).toBe(row.weight);
  const base = find(row.base)!;
  expect(base, row.base).toBeDefined();
  expect(item.type).toBe(base.type);
  for (const [key, value] of Object.entries(base)) {
    if (!copiedExcept.has(key)) expect((item as unknown as Record<string, unknown>)[key], key).toEqual(value);
  }
  if (item.type === 'ammunition') {
    expect(item.bundle).toBe(1);
    expect(item.countsAs).toBe(row.base);
  }
  if (item.type !== 'weapon' && item.type !== 'ammunition') throw new Error(`${id} is not a weapon`);
  const fixed = item.fixed!;
  expect(fixed.enhancement).toBe(row.enhancement);
  expect(fixed.abilities ?? []).toEqual(row.abilities);
  expect(fixed.material).toBe(row.material);
  expect(fixed.second?.enhancement).toBe(row.second);
  expect(fixed.strengthRating).toBe(row.strengthRating);
  for (const [ability, choice] of Object.entries(row.choices)) expect(fixed.choices?.[ability]).toBe(choice);
  expect((item.activations ?? []).map((power) => power.id)).toEqual(row.powers);
  expect(isCustomizable(item)).toBe(false);
  expect(customPrice(coreCatalog, { itemId: id, size: 'medium', enhancement: fixed.enhancement, abilities: fixed.abilities, material: fixed.material })).toBe(row.price);
});

test('every Core, APG and UC weapon is reprinted by UE and shows the UE label when only UE is on', () => {
  const reprinted = rows.filter(({ owner }) => owner !== 'ue' && owner !== 'ui').map(({ id }) => id);
  for (const id of [...reprinted, 'tracer-bullet']) expect(coreCatalog.reprintedIn.items?.[id], id).toEqual(['ue']);
  const ue = characterCatalog(coreCatalog, { disabledSources: ['apg', 'uc'] });
  expect(ue.sourceByKind.items['searing-arrow']).toBe('Pathfinder RPG Ultimate Equipment');
  expect(ue.sourceByKind.items['tracer-bullet']).toBe('Pathfinder RPG Ultimate Equipment');
  for (const row of rows.filter(({ owner }) => owner === 'ue' || owner === 'ui')) expect(coreCatalog.reprintedIn.items?.[row.id]).toBeUndefined();
});

test.each([
  ['dagger', { masterwork: true, material: 'alchemical-silver' }, 32200],
  ['longsword', { masterwork: true, material: 'cold-iron' }, 33000],
  ['dagger', { material: 'adamantine' }, 300200],
  ['battleaxe', { material: 'adamantine' }, 301000],
] as const)('customizing a %s with %o costs its table price', (itemId, custom, price) => {
  expect(customPrice(coreCatalog, { itemId, size: 'medium', ...custom })).toBe(price);
});

test('nonmagical builds get no named records', () => {
  const names = coreCatalog.items.map(({ name }: Item) => name.toLowerCase());
  for (const name of ['masterwork silver dagger', 'masterwork cold iron longsword', 'adamantine dagger', 'adamantine battleaxe']) {
    expect(names).not.toContain(name);
  }
});

const must = <T extends { ok: boolean }>(result: T): Extract<T, { ok: true }> => {
  if (!result.ok) throw new Error(JSON.stringify(result));
  return result as Extract<T, { ok: true }>;
};
const ids = (key: string) => ({ key, id: key, at: '2026-12-02T00:00:00Z' });
/** The entry a free acquisition stores, wielded in `grip`. */
function owned(itemId: string, grip: 'main' | 'two-handed' = 'main') {
  const bought = must(acquire(inventory([]), coreCatalog, { itemId, quantity: 1, size: 'medium', free: true }, ids('k'))).inventory;
  return { ...bought.entries[0]!, location: 'equipped' as const, grip };
}
const knight = (classId: string, changes: Partial<CharacterChoices> = {}) => barbarian({
  classId, favoredClassIds: [classId], alignment: 'Lawful Good', advancement: [entry(classId), entry(classId)], ...changes,
});
const line = (choices: CharacterChoices, key = 'k') => evaluateCharacter(coreCatalog, choices).equipment.weapons.find((weapon) => weapon.key === key)!;
const wielder = (classIds: string[], raceId?: string, alignment?: string) => ({ classIds: new Set(classIds), raceId, alignment });

test('the holy avenger attacks as +5 holy for a paladin and as +2 cold iron for anyone else', () => {
  const item = find('holy-avenger') as Weapon;
  const entry = owned('holy-avenger');
  expect(entry).toMatchObject({ enhancement: 2, material: 'cold-iron' });
  const paladin = weaponCustom(coreCatalog, item, entry, wielder(['paladin']));
  expect(paladin.enhancement[0]).toBe(5);
  expect(paladin.abilities[0].map(({ id }) => id)).toEqual(['holy']);
  const fighter = weaponCustom(coreCatalog, item, entry, wielder(['fighter']));
  expect(fighter.enhancement[0]).toBe(2);
  expect(fighter.abilities[0]).toEqual([]);
  expect(fighter.tags).toContain('cold iron');
  expect(fighter.notes).toContain('Paladin: SR 5 + paladin level to wielder and adjacent allies.');
  const paladinLine = line(knight('paladin', { inventory: { coins: 0, log: [], entries: [entry] } }));
  const fighterLine = line(knight('fighter', { inventory: { coins: 0, log: [], entries: [entry] } }));
  expect(paladinLine.hit - fighterLine.hit).toBe(3);
  expect(paladinLine.notes).toContain('good');
  expect(fighterLine.notes).not.toContain('good');
  expect(paladinLine.name).toBe('Holy avenger');
});

test('the dwarven thrower is +3 returning for a dwarf and +2 otherwise; Bastard\'s sting stays inactive', () => {
  const item = find('dwarven-thrower') as Weapon;
  const entry = owned('dwarven-thrower');
  const dwarf = weaponCustom(coreCatalog, item, entry, wielder(['fighter'], 'dwarf'));
  expect([dwarf.enhancement[0], dwarf.abilities[0].map(({ id }) => id)]).toEqual([3, ['returning']]);
  expect(weaponCustom(coreCatalog, item, entry, wielder(['fighter'], 'human')).enhancement[0]).toBe(2);
  const sting = find('bastards-sting') as Weapon;
  expect(weaponCustom(coreCatalog, sting, owned('bastards-sting'), wielder(['paladin', 'fighter'])).enhancement[0]).toBe(2);
});

test('attack lines show the material, the ability damage and the ledger notes', () => {
  expect(weaponCustom(coreCatalog, find('flame-tongue') as Weapon, owned('flame-tongue')).damage[0]).toEqual(['1d6 fire']);
  expect(weaponCustom(coreCatalog, find('shatterspike') as Weapon, owned('shatterspike')).notes)
    .toEqual(['+4 on sunder with Improved Sunder; damages weapons up to +4.']);
  expect(weaponCustom(coreCatalog, find('mace-of-smiting') as Weapon, owned('mace-of-smiting')).tags).toContain('adamantine');
  expect(entryWeight(coreCatalog, owned('quarterstaff-of-vaulting'))).toBe(4);
});

test('the oathbow keeps its strength rating 2 and its ledger price', () => {
  const entry = owned('oathbow', 'two-handed');
  expect(entry.strengthRating).toBe(2);
  expect(customPrice(coreCatalog, entry)).toBe(2_560_000);
  expect(must(acquire(inventory([], 3_000_000), coreCatalog, { itemId: 'oathbow', quantity: 1, size: 'medium' }, ids('b'))).inventory.coins).toBe(440_000);
  expect(acquire(inventory([], 3_000_000), coreCatalog, { itemId: 'oathbow', quantity: 1, size: 'medium', custom: { enhancement: 3 } }, ids('b')))
    .toMatchObject({ ok: false, message: 'Its magic is fixed.' });
});

test('characters without specific weapons get identical weapon numbers with or without wielder context', () => {
  const choices = barbarian();
  for (const held of choices.inventory!.entries) {
    const item = find(held.itemId);
    if (item?.type !== 'weapon') continue;
    expect(weaponCustom(coreCatalog, item, held, wielder(['paladin'], 'dwarf', 'Lawful Good'))).toEqual(weaponCustom(coreCatalog, item, held));
  }
  const plain = evaluateCharacter(coreCatalog, choices);
  expect(evaluateCharacter(coreCatalog, { ...choices, alignment: 'Neutral Evil' }).equipment).toEqual(plain.equipment);
});

const run = (choices: CharacterChoices, power: string, eventKey: string, outcome?: string) =>
  activate(coreCatalog, choices, { entryKey: 'k', power, eventKey, outcome }, ids(eventKey));
const holding = (itemId: string) => knight('paladin', { inventory: { coins: 0, log: [], entries: [owned(itemId)] } });
const rowOf = (choices: CharacterChoices, power: string) => activationRows(coreCatalog, choices).find((row) => row.power === power)!;

test('Flame tongue spends its daily Fiery ray and a rest restores it', () => {
  const choices = holding('flame-tongue');
  expect(rowOf(choices, 'ray').resource).toBe('1 of 1 uses left per day');
  const used = must(run(choices, 'ray', 'a')).choices;
  expect(rowOf(used, 'ray').resource).toBe('0 of 1 uses left per day');
  expect(run(used, 'ray', 'b')).toMatchObject({ ok: false });
  expect(rowOf(rest(coreCatalog, used, 0), 'ray').resource).toBe('1 of 1 uses left per day');
});

test('Nine lives stealer starts with 9 lives; slain spends one and resisted spends none, and rest never restores them', () => {
  const choices = holding('nine-lives-stealer');
  expect(rowOf(choices, 'steal').resource).toBe('9 of 9 uses left');
  const slain = must(run(choices, 'steal', 'a', 'slain')).choices;
  expect(rowOf(slain, 'steal').resource).toBe('8 of 9 uses left');
  const resisted = must(run(slain, 'steal', 'b', 'resisted')).choices;
  expect(rowOf(resisted, 'steal').resource).toBe('8 of 9 uses left');
  expect(rowOf(rest(coreCatalog, resisted, 0), 'steal').resource).toBe('8 of 9 uses left');
});

test('a luck blade spends wishes from a pool that never resets', () => {
  let choices = holding('luck-blade-3');
  const saves = (state: CharacterChoices) => evaluateCharacter(coreCatalog, state).stats.fort;
  expect(saves(choices)! - saves(knight('paladin'))!).toBe(1);
  for (const key of ['a', 'b', 'c']) choices = rest(coreCatalog, must(run(choices, 'wish', key)).choices, 0);
  expect(rowOf(choices, 'wish').resource).toBe('0 of 3 uses left');
  expect(run(choices, 'wish', 'd')).toMatchObject({ ok: false, message: 'Luck blade (3 wishes) has 0 uses left.' });
  expect(run(choices, 'good-fortune', 'e')).toMatchObject({ ok: true });
});

test('the javelin of lightning and the blade of the rising sun are spent by their powers; the prior state restores them', () => {
  for (const [itemId, power] of [['javelin-of-lightning', 'bolt'], ['blade-of-the-rising-sun', 'sacrifice']] as const) {
    const before = holding(itemId);
    const after = must(run(before, power, 'a')).choices;
    expect(after.inventory!.entries).toEqual([]);
    expect(after.inventory!.log.at(-1)).toMatchObject({ kind: 'use', itemId, tableEffect: true });
    expect(before.inventory!.entries.map(({ itemId: id }) => id)).toEqual([itemId]);
  }
});

test('the new weapon properties customize with their prices and fits; shattering excludes breaking', () => {
  const longsword = find('longsword')!;
  const fits = (catalog: typeof coreCatalog) => applicableAbilities(catalog, longsword).map(({ id }) => id);
  const price = (abilities: string[]) => customPrice(coreCatalog, { itemId: 'longsword', size: 'medium', enhancement: 1, abilities });
  expect(price(['shattering'])).toBe(1500 + 30000 + 9 * 200000);
  expect(price(['umbral'])).toBe(1500 + 30000 + 16 * 200000);
  expect(price(['heartseeker'])).toBe(1500 + 30000 + 4 * 200000);
  for (const id of ['heartseeker', 'peaceful', 'silencing', 'slithering', 'truthful', 'umbral', 'unseen', 'breaking', 'shattering']) {
    expect(fits(coreCatalog), id).toContain(id);
  }
  expect(applicableAbilities(coreCatalog, find('arrows')!).map(({ id }) => id)).toEqual(expect.arrayContaining(['peaceful', 'silencing', 'breaking', 'shattering']));
  expect(applicableAbilities(coreCatalog, find('arrows')!).map(({ id }) => id)).not.toContain('umbral');
  expect(validateCustomization(coreCatalog, { itemId: 'longsword', size: 'medium', enhancement: 1, abilities: ['breaking', 'shattering'] }))
    .toBe("Shattering can't be combined with Breaking.");
  expect(coreCatalog.manifests.find(({ id }) => id === 'dungeoneers-handbook')).toMatchObject({ defaultOff: true });
  const off = characterCatalog(coreCatalog, { disabledSources: ['dungeoneers-handbook'] });
  expect(fits(off)).not.toContain('shattering');
  expect(off.items.some(({ id }) => id === 'earthenflail')).toBe(true);
});

test('the dwarven thrower gets a 30 ft thrown line for a dwarf only', () => {
  const holder = (raceId: string) => knight('fighter', {
    raceId, picks: {}, inventory: { coins: 0, log: [], entries: [owned('dwarven-thrower')] },
  });
  const dwarf = evaluateCharacter(coreCatalog, holder('dwarf')).equipment.weapons.find(({ key }) => key === 'k:thrown');
  expect(dwarf).toMatchObject({ kind: 'thrown', range: 30, name: 'Dwarven thrower (thrown)' });
  expect(evaluateCharacter(coreCatalog, holder('human')).equipment.weapons.some(({ key }) => key === 'k:thrown')).toBe(false);
});

test('a specific weapon keeps a printed ability whose source is turned off', () => {
  const off = characterCatalog(coreCatalog, { disabledSources: ['dungeoneers-handbook'] });
  const flail = off.items.find(({ id }) => id === 'earthenflail') as Weapon;
  const entry = owned('earthenflail', 'two-handed');
  expect(weaponCustom(off, flail, entry).abilities[0].map(({ id }) => id)).toEqual(['shattering']);
  expect(inventoryIssues(off, { inventory: { coins: 0, log: [], entries: [entry] } })).toEqual([]);
});

test('a wielder variant keeps a temporary bonus above the printed magic, capped at +5', () => {
  const item = find('dwarven-thrower') as Weapon;
  const boosted = { ...owned('dwarven-thrower'), enhancement: 4, abilities: ['keen'] };
  const dwarf = weaponCustom(coreCatalog, item, boosted, wielder(['magus'], 'dwarf'));
  expect([dwarf.enhancement[0], dwarf.abilities[0].map(({ id }) => id)]).toEqual([5, ['returning', 'keen']]);
});
