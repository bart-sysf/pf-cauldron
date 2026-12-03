import { expect, it } from 'vitest';
import { characterCatalog } from '../src/catalog/character-catalog';
import { coreCatalog } from '../src/catalog/core';
import type { Gear } from '../src/catalog/types';
import { createCharacter, type Inventory } from '../src/engine/character';
import { customName, customPrice } from '../src/engine/customization';
import { acquire, type Outcome } from '../src/engine/inventory';
import {
  applyPoison, clearPoison, harvest, harvestDc, harvestResult, hasPoisonUse, poisonDc, poisonLine, poisonTargets, preservePoison, spoiled,
} from '../src/engine/poisons';
import { inventoryOf, owned } from './helpers';

// id, owning source, price (cp), DC, cure (undefined for none)
const ledger: [string, string, number, number, number | undefined][] = [
  ['arsenic', 'core', 12000, 13, 1],
  ['belladonna', 'core', 10000, 14, 1],
  ['black-adder-venom', 'core', 12000, 11, 1],
  ['black-lotus-extract', 'core', 450000, 20, 2],
  ['bloodroot', 'core', 10000, 12, 1],
  ['blue-whinnis', 'core', 12000, 14, 1],
  ['burnt-othur-fumes', 'core', 210000, 18, 2],
  ['dark-reaver-powder', 'core', 80000, 18, 2],
  ['deathblade', 'core', 180000, 20, 2],
  ['dragon-bile', 'core', 150000, 26, undefined],
  ['drow-poison', 'core', 7500, 13, 1],
  ['giant-wasp-poison', 'core', 21000, 18, 1],
  ['greenblood-oil', 'core', 10000, 13, 1],
  ['hemlock', 'core', 250000, 18, 2],
  ['id-moss', 'core', 12500, 14, 1],
  ['insanity-mist', 'core', 150000, 15, 1],
  ['kings-sleep', 'core', 500000, 19, 2],
  ['large-scorpion-venom', 'core', 20000, 17, 1],
  ['lich-dust', 'core', 40000, 17, 2],
  ['malyass-root-paste', 'core', 25000, 16, 1],
  ['medium-spider-venom', 'core', 15000, 14, 1],
  ['nightmare-vapor', 'core', 180000, 20, 2],
  ['nitharit', 'core', 65000, 13, 1],
  ['oil-of-taggit', 'core', 9000, 15, 1],
  ['purple-worm-poison', 'core', 70000, 24, 2],
  ['sassone-leaf-residue', 'core', 30000, 16, 1],
  ['shadow-essence', 'core', 25000, 17, 1],
  ['small-centipede-poison', 'core', 9000, 11, 1],
  ['striped-toadstool', 'core', 18000, 11, 1],
  ['tears-of-death', 'core', 650000, 22, undefined],
  ['terinav-root', 'core', 40000, 16, 1],
  ['ungol-dust', 'core', 100000, 15, 1],
  ['wolfsbane', 'core', 50000, 16, 1],
  ['wyvern-poison', 'core', 300000, 17, 2],
  ['azure-lily-pollen', 'ue', 150000, 15, 1],
  ['indigo-dreams', 'ue', 15000, 13, 2],
  ['swampseer-poison', 'ue', 40000, 18, 2],
  ['black-spider-marsh-poison', 'arg', 80000, 14, 2],
  ['spellscorch', 'arg', 20000, 14, 1],
  ['blistercap-spore', 'uw', 112500, 20, 2],
  ['blue-star', 'uw', 50000, 15, 2],
  ['cloudthorn-venom', 'uw', 40000, 14, 1],
  ['crones-curse', 'uw', 60000, 16, 2],
  ['draughtcap-fungus', 'uw', 15000, 16, 2],
  ['goblins-eye', 'uw', 7500, 13, 1],
  ['jackalroot-essence', 'uw', 60000, 18, 2],
  ['nymphs-lure', 'uw', 25000, 15, 1],
  ['red-bedlam', 'uw', 120000, 15, 2],
  ['starving-nettle', 'uw', 30000, 15, 2],
  ['styx-sap', 'uw', 260000, 18, 1],
  ['third-eye', 'uw', 90000, 17, 2],
  ['violet-venom', 'uw', 80000, 13, 1],
  ['witch-hunters-sword', 'uw', 65000, 19, 2],
];

const ids = (n = 1) => ({ key: `n${n}`, id: `t${n}`, at: '2026-12-03T14:05:00.000Z' });
const now = '2026-12-03T15:00:00.000Z';
function ok(outcome: Outcome): Inventory {
  if (!outcome.ok) throw new Error(outcome.message);
  return outcome.inventory;
}
const gear = (id: string) => coreCatalog.items.find((entry) => entry.id === id) as Gear;
const without = (...disabledSources: string[]) => characterCatalog(coreCatalog, { ...createCharacter(), disabledSources });
const has = (catalog: { items: { id: string }[] }, id: string) => catalog.items.some((entry) => entry.id === id);
const hasFeat = (catalog: { feats: { id: string }[] }, id: string) => catalog.feats.some((entry) => entry.id === id);

it('loads the poison records', () => {
  expect(ledger).toHaveLength(53);
  for (const [id, source, price, dc, cure] of ledger) {
    const item = gear(id);
    expect({ id, source: coreCatalog.sourceIdByKind.items[id], price: item?.price, dc: item?.poison?.dc, cure: item?.poison?.cure })
      .toEqual({ id, source, price, dc, cure });
    expect(item).toMatchObject({ type: 'gear', section: 'poison', weight: 0, consumable: true, craft: { skill: 'craft-alchemy', dc } });
  }
  expect(gear('medium-spider-venom').poison).toEqual({
    type: 'injury', dc: 14, every: { count: 1, unit: 'round' }, saves: 4, cure: 1, effect: '1d2 Str damage',
    damage: [{ target: 'str', amount: '1d2' }],
  });
  expect(gear('jackalroot-essence').poison?.saves).toBe('1d6');
  expect(gear('kings-sleep').poison).toMatchObject({ onset: '1 day', every: { count: 1, unit: 'day' } });
  expect(gear('kings-sleep').poison?.saves).toBeUndefined();
  expect(gear('styx-sap').poison?.every).toEqual({ count: 10, unit: 'minute' });
  expect(gear('burnt-othur-fumes').poison?.damage).toEqual([
    { target: 'con', amount: 1, drain: true, when: 'initial' }, { target: 'con', amount: '1d3', when: 'secondary' },
  ]);
  expect(gear('oil-of-taggit').poison?.every).toBeUndefined();
  expect(gear('bloodroot').note).toBe('Ultimate Equipment adds confusion for 1 round.');
  expect(gear('arsenic').note).toBeUndefined();
  expect(coreCatalog.sourceIdByKind.items['poison-tattoo']).toBe('arg');
  expect(gear('poison-tattoo')).toMatchObject({ section: 'substance', price: 5000, consumable: true, craft: { skill: 'craft-alchemy', dc: 20 } });
  expect(coreCatalog.sourceIdByKind.items.antivenom).toBe('uw');
  expect(gear('antivenom')).toMatchObject({ consumable: true, antivenom: true, onUse: { condition: 'item-antivenom' } });
  expect(coreCatalog.conditions.find(({ id }) => id === 'item-antivenom')).toMatchObject({ category: 'buff', itemOnly: true });
  expect(coreCatalog.sourceIdByKind.items['poison-lip-paint']).toBe('ui');
  expect(gear('poison-lip-paint')).toMatchObject({ section: 'adventuring', price: 500 });
  const feat = (id: string) => coreCatalog.feats.find((entry) => entry.id === id);
  expect(feat('natural-poison-harvester')?.prerequisites).toEqual([
    { kind: 'skill-ranks', id: 'craft-alchemy', value: 6 }, { kind: 'skill-ranks', id: 'survival', value: 6 },
  ]);
  expect(feat('improved-natural-poison-harvester')?.prerequisites).toContainEqual({ kind: 'feat', id: 'natural-poison-harvester' });
  expect(feat('natural-poison-antitoxin')?.prerequisites).toContainEqual({ kind: 'skill-ranks', id: 'survival', value: 8 });
});

it('renders the poison stats line', () => {
  expect(poisonLine(gear('medium-spider-venom'))).toBe('Injury · Fort DC 14 · 1/round for 4 rounds · cure 1 save · 1d2 Str damage');
  expect(poisonLine(gear('arsenic')))
    .toBe('Ingested · Fort DC 13 · onset 10 minutes · 1/minute for 4 minutes · cure 1 save · 1d2 Con damage');
  expect(poisonLine(gear('styx-sap'))).toContain('1/10 minutes for 6 saves · cure 1 save');
  expect(poisonLine(gear('kings-sleep'))).toContain('1/day until cured · cure 2 saves');
  expect(poisonLine(gear('dragon-bile'))).toContain('1/round for 6 rounds · no cure');
  expect(poisonLine(gear('jackalroot-essence'))).toContain('1/round for 1d6 rounds');
  expect(poisonLine(gear('oil-of-taggit'))).toBe('Ingested · Fort DC 15 · onset 1 minute · cure 1 save · Unconscious for 1d3 hours');
  expect(poisonLine(gear('medium-spider-venom'), 16)).toContain('Fort DC 16');
});

it('prices and names antivenom by its poison', () => {
  const inventory = inventoryOf([], 100000);
  expect(acquire(inventory, coreCatalog, { itemId: 'antivenom', quantity: 1, size: 'medium' }, ids()))
    .toEqual({ ok: false, message: 'Choose the poison this antivenom is for.' });
  const bought = ok(acquire(inventory, coreCatalog, { itemId: 'antivenom', quantity: 1, size: 'medium', poisonId: 'medium-spider-venom' }, ids()));
  expect(bought.coins).toBe(92500);
  expect(bought.entries[0]).toMatchObject({ itemId: 'antivenom', poisonId: 'medium-spider-venom' });
  expect(customName(coreCatalog, bought.entries[0])).toBe('Antivenom (Medium spider venom)');
  expect(customPrice(coreCatalog, bought.entries[0])).toBe(7500);
  expect(customPrice(coreCatalog, { itemId: 'antivenom', size: 'medium', poisonId: 'blistercap-spore' })).toBe(56250);
  const again = ok(acquire(bought, coreCatalog, { itemId: 'antivenom', quantity: 1, size: 'medium', poisonId: 'medium-spider-venom' }, ids(2)));
  expect(again.entries).toHaveLength(1);
  const other = ok(acquire(again, coreCatalog, { itemId: 'antivenom', quantity: 1, size: 'medium', poisonId: 'arsenic' }, ids(3)));
  expect(other.entries.map(({ poisonId, quantity }) => [poisonId, quantity])).toEqual([['medium-spider-venom', 2], ['arsenic', 1]]);
});

it('detects the poison use features', () => {
  expect(hasPoisonUse(new Set(['alchemist-poison-use']))).toBe(true);
  expect(hasPoisonUse(new Set(['vishkanya-poison-use']))).toBe(true);
  expect(hasPoisonUse(new Set(['fighter-bravery']))).toBe(false);
});

it('applies a poison to one arrow and wipes it back into the stack', () => {
  const start = inventoryOf([owned('arrows', 'carried', { quantity: 20 }), owned('medium-spider-venom', 'carried', { quantity: 2 })]);
  const applied = ok(applyPoison(start, coreCatalog, 'e1', 'e0', ids(), now));
  expect(applied.entries).toEqual([
    { key: 'e0', itemId: 'arrows', quantity: 19, location: 'carried', size: 'medium' },
    { key: 'e1', itemId: 'medium-spider-venom', quantity: 1, location: 'carried', size: 'medium' },
    { key: 'n1', itemId: 'arrows', quantity: 1, location: 'carried', size: 'medium', poisoned: { itemId: 'medium-spider-venom', dc: 14 } },
  ]);
  expect(applied.log.at(-1)).toMatchObject({ kind: 'use', label: 'Applied Medium spider venom to Arrows', tableEffect: true });
  const wiped = ok(clearPoison(applied, 'n1'));
  expect(wiped.entries.filter(({ itemId }) => itemId === 'arrows')).toEqual([
    { key: 'e0', itemId: 'arrows', quantity: 20, location: 'carried', size: 'medium' },
  ]);
  expect(clearPoison(start, 'e0')).toEqual({ ok: false, message: 'That weapon is not poisoned.' });
});

it('poisons a single weapon in place with the dose DC', () => {
  const start = inventoryOf([owned('longsword', 'equipped', { grip: 'main' }), owned('medium-spider-venom', 'carried', { poisonDc: 16 })]);
  const applied = ok(applyPoison(start, coreCatalog, 'e1', 'e0', ids(), now));
  expect(applied.entries).toEqual([
    { key: 'e0', itemId: 'longsword', quantity: 1, location: 'equipped', size: 'medium', grip: 'main', poisoned: { itemId: 'medium-spider-venom', dc: 16 } },
  ]);
  expect(ok(clearPoison(applied, 'e0')).entries[0]).not.toHaveProperty('poisoned');
});

it('refuses to apply a poison that does not fit', () => {
  const start = inventoryOf([
    owned('longsword', 'carried'), owned('insanity-mist', 'carried'), owned('backpack', 'carried'), owned('dagger', 'stored'),
    owned('medium-spider-venom', 'carried', { quantity: 3 }), owned('giant-wasp-poison', 'carried', { harvested: '2026-12-01T10:00:00.000Z' }),
  ]);
  expect(applyPoison(start, coreCatalog, 'e1', 'e0', ids(), now)).toEqual({ ok: false, message: 'Only contact and injury poisons go on a weapon.' });
  expect(applyPoison(start, coreCatalog, 'e4', 'e2', ids(), now)).toEqual({ ok: false, message: 'Choose a weapon or ammunition.' });
  expect(applyPoison(start, coreCatalog, 'e4', 'e3', ids(), now)).toEqual({ ok: false, message: 'Take Dagger out of storage first.' });
  expect(applyPoison(start, coreCatalog, 'e5', 'e0', ids(), now)).toEqual({ ok: false, message: 'This harvested poison has spoiled.' });
  const poisoned = ok(applyPoison(start, coreCatalog, 'e4', 'e0', ids(), now));
  expect(applyPoison(poisoned, coreCatalog, 'e4', 'e0', ids(2), now)).toEqual({ ok: false, message: 'Wipe the old poison off Longsword first.' });
});

it('computes the harvesting DC', () => {
  expect(harvestDc('dead', { cr: 3 })).toBe(18);
  expect(harvestDc('hazard', { cr: 5 })).toBe(20);
  expect(harvestDc('living', { hd: 3, wis: 1 })).toBe(14);
});

it('settles a harvesting check', () => {
  expect(harvestResult({ method: 'dead', dc: 18, total: 30, con: 3, poisonUse: false })).toEqual({ ok: true, doses: 3 });
  expect(harvestResult({ method: 'dead', dc: 18, total: 30, con: 1, poisonUse: false })).toEqual({ ok: true, doses: 1 });
  expect(harvestResult({ method: 'dead', dc: 18, total: 18, con: -1, poisonUse: false })).toEqual({ ok: true, doses: 1 });
  expect(harvestResult({ method: 'dead', dc: 18, total: 30, con: 2, poisonUse: false })).toEqual({ ok: true, doses: 2 });
  expect(harvestResult({ method: 'dead', dc: 18, total: 17, con: 3, poisonUse: false })).toEqual({ ok: false, exposed: false });
  expect(harvestResult({ method: 'dead', dc: 18, total: 13, con: 3, poisonUse: false })).toEqual({ ok: false, exposed: true });
  expect(harvestResult({ method: 'dead', dc: 18, total: 13, con: 3, poisonUse: true })).toEqual({ ok: false, exposed: false });
  expect(harvestResult({ method: 'dead', dc: 18, total: 30, con: 3, extra: 2, poisonUse: false })).toEqual({ ok: true, doses: 5 });
  expect(harvestResult({ method: 'hazard', dc: 18, total: 40, extra: 4, poisonUse: false })).toEqual({ ok: true, doses: 5 });
  expect(harvestResult({ method: 'hazard', dc: 18, total: 5, poisonUse: false })).toEqual({ ok: false, exposed: false });
  expect(harvestResult({ method: 'living', dc: 14, total: 30, con: 3, poisonUse: false })).toEqual({ ok: true, doses: 1 });
  expect(harvestResult({ method: 'living', dc: 14, total: 9, con: 3, poisonUse: true })).toEqual({ ok: false, exposed: true });
  expect(harvestResult({ method: 'living', dc: 14, total: 10, con: 3, poisonUse: false })).toEqual({ ok: false, exposed: false });
});

it('adds harvested doses as loot with the harvest time', () => {
  const start = inventoryOf([owned('giant-wasp-poison', 'carried')]);
  const harvested = ok(harvest(start, coreCatalog, 'giant-wasp-poison', 3, ids()));
  expect(harvested.coins).toBe(0);
  expect(harvested.entries).toHaveLength(2);
  expect(harvested.entries[1]).toMatchObject({ key: 'n1', itemId: 'giant-wasp-poison', quantity: 3, harvested: '2026-12-03T14:05:00.000Z' });
  expect(harvested.log.at(-1)).toMatchObject({ kind: 'loot', cp: 0, label: 'Harvested 3 Giant wasp poison' });
  expect(harvest(start, coreCatalog, 'longsword', 1, ids())).toEqual({ ok: false, message: 'Choose a poison.' });
  expect(harvest(start, coreCatalog, 'giant-wasp-poison', 0, ids())).toEqual({ ok: false, message: 'Enter at least 1 dose.' });
});

it('preserves a harvested poison with and without the feat', () => {
  const start = inventoryOf([
    owned('giant-wasp-poison', 'carried'), owned('giant-wasp-poison', 'carried', { quantity: 2, harvested: '2026-12-03T14:05:00.000Z' }),
  ]);
  expect(preservePoison(start, coreCatalog, 'e1', 17, false, now)).toEqual({ ok: false, message: 'The poison stays unpreserved.' });
  const plain = ok(preservePoison(start, coreCatalog, 'e1', 18, false, now));
  expect(plain.entries).toEqual([{ key: 'e0', itemId: 'giant-wasp-poison', quantity: 3, location: 'carried', size: 'medium' }]);
  const feat = ok(preservePoison(start, coreCatalog, 'e1', 20, true, now));
  expect(feat.entries[1]).toEqual({ key: 'e1', itemId: 'giant-wasp-poison', quantity: 2, location: 'carried', size: 'medium', poisonDc: 20 });
  expect(poisonDc(coreCatalog, feat.entries[1])).toBe(20);
  expect(poisonDc(coreCatalog, feat.entries[0])).toBe(18);
  expect(preservePoison(start, coreCatalog, 'e0', 30, false, now)).toEqual({ ok: false, message: 'Only a harvested poison needs preserving.' });
  expect(preservePoison(start, coreCatalog, 'e1', 30, false, '2026-12-04T14:06:00.000Z'))
    .toEqual({ ok: false, message: 'This harvested poison has spoiled.' });
});

it('spoils a harvested dose after 24 hours', () => {
  const entry = { key: 'e0', itemId: 'giant-wasp-poison', quantity: 1, location: 'carried' as const, size: 'medium' as const, harvested: '2026-12-03T14:05:00.000Z' };
  expect(spoiled(entry, '2026-12-04T14:05:00.000Z')).toBe(false);
  expect(spoiled(entry, '2026-12-04T14:05:01.000Z')).toBe(true);
  expect(spoiled({ ...entry, harvested: undefined }, '2030-01-01T00:00:00.000Z')).toBe(false);
});

it('follows the reprints and source toggles', () => {
  expect(coreCatalog.reprintedIn.items.arsenic).toEqual(['ue']);
  expect(Object.keys(coreCatalog.reprintedIn.items).filter((id) => gear(id)?.section === 'poison')).toHaveLength(34);
  const noUe = without('ue');
  expect(has(noUe, 'arsenic')).toBe(true);
  expect(has(noUe, 'wyvern-poison')).toBe(true);
  expect(has(noUe, 'azure-lily-pollen')).toBe(false);
  const noUw = without('uw');
  expect(has(noUw, 'blistercap-spore')).toBe(false);
  expect(has(noUw, 'antivenom')).toBe(false);
  expect(hasFeat(noUw, 'natural-poison-harvester')).toBe(false);
  expect(hasFeat(without(), 'natural-poison-harvester')).toBe(true);
  const noArg = without('arg');
  expect(has(noArg, 'spellscorch')).toBe(false);
  expect(has(noArg, 'poison-tattoo')).toBe(false);
  expect(has(without('ui'), 'poison-lip-paint')).toBe(false);
});

it('lists poisoned weapons as targets so applying explains the refusal', () => {
  const start = inventoryOf([
    owned('longsword', 'carried', { poisoned: { itemId: 'medium-spider-venom', dc: 14 } }), owned('dagger', 'stored'), owned('backpack', 'carried'),
  ]);
  expect(poisonTargets(start, coreCatalog).map(({ key }) => key)).toEqual(['e0']);
});
