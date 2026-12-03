import { describe, expect, it } from 'vitest';
import { characterCatalog } from '../src/catalog/character-catalog';
import { coreCatalog } from '../src/catalog/core';
import { createCharacter, type Inventory } from '../src/engine/character';
import { inventoryEffects } from '../src/engine/equipment';
import { acquire, isWearable, sell, undoLast, type Outcome, type Purchase } from '../src/engine/inventory';
import { payService, spellcastingQuote } from '../src/engine/services';
import { inventoryOf, owned } from './helpers';

let next = 0;
const ids = () => ({ key: `k${++next}`, id: `t${next}`, at: '2026-11-28T00:00:00Z' });
const item = (id: string) => coreCatalog.items.find((entry) => entry.id === id);
const start = () => inventoryOf([], 5000);
function result(outcome: Outcome): Inventory {
  if (!outcome.ok) throw new Error(outcome.message);
  return outcome.inventory;
}
const buy = (inventory: Inventory, itemId: string, purchase: Partial<Purchase> = {}) =>
  acquire(inventory, coreCatalog, { itemId, quantity: 1, size: 'medium', ...purchase }, ids());
const effects = (id: string, location: 'carried' | 'equipped', worn?: 'eyes' | 'other') =>
  inventoryEffects(inventoryOf([owned(id, location, { worn })]), coreCatalog).map(({ effect }) => effect);

describe('Ultimate Equipment gear', () => {
  it('attributes the gear and services to UE and filters them together', () => {
    const gear = coreCatalog.items.filter((entry) => entry.type === 'gear')
      .filter((entry) => entry.section !== 'wondrous' && coreCatalog.sourceIdByKind.items[entry.id] === 'ue');
    expect(gear).toHaveLength(587);
    expect(gear.filter((entry) => entry.kit)).toHaveLength(28);
    expect(coreCatalog.services).toHaveLength(44);
    const disabled = characterCatalog(coreCatalog, { ...createCharacter(), disabledSources: ['ue'] });
    expect(disabled.services.map(({ id }) => id)).toEqual(['stabling']);
    expect(disabled.items.some(({ id }) => id === 'compass')).toBe(false);
    expect(disabled.items.some(({ id }) => id === 'hemp-rope')).toBe(true);
  });

  it.each([
    ['compass', 'survival', 2, 'to avoid getting lost'],
    ['heritage-book', 'knowledge-nobility', 2, undefined],
    ['antidote-kit', 'heal', 3, 'to treat poison'],
    ['masterwork-survival-kit', 'survival', 2, 'to get along in the wild, endure weather, avoid getting lost or hazards, or predict the weather'],
  ])('applies carried effects from %s', (id, skill, value, vs) => {
    expect(effects(id, 'carried')).toContainEqual({
      kind: 'skill-modifier', skill, value, bonusType: 'circumstance', ...(vs ? { vs } : {}),
    });
  });

  it('applies earplugs and goggles only from a worn slot', () => {
    expect(effects('earplugs', 'carried')).toEqual([]);
    expect(effects('earplugs', 'equipped')).toEqual([]);
    expect(effects('earplugs', 'equipped', 'other')).toMatchObject([
      { stat: 'saves', value: 2, bonusType: 'circumstance', vs: 'against effects that require hearing' },
      { skill: 'perception', value: -5, vs: 'based on hearing' },
    ]);
    expect(effects('smoked-goggles', 'equipped', 'eyes')).toMatchObject([
      { stat: 'saves', value: 8, bonusType: 'circumstance', vs: 'against visual attacks' },
      { skill: 'perception', value: -4 },
    ]);
  });

  it('keeps uses, craft DCs, trade resale and food consumption', () => {
    expect(result(buy(start(), 'antidote-kit', { free: true })).entries[0]).toMatchObject({ usesLeft: 10, usesTotal: 10 });
    expect(item('bottled-lightning')).toMatchObject({ craft: { skill: 'craft-alchemy', dc: 25 } });
    expect(item('casting-plaster')).toBeDefined();
    expect(item('casting-plaster')).not.toHaveProperty('craft');
    expect(item('trade-cow')).toMatchObject({ weight: 0, note: 'Livestock: not carried.' });
    const gold = result(buy(start(), 'trade-gold'));
    expect(result(sell(gold, coreCatalog, gold.entries[0].key, 1, ids())).coins).toBe(5000);
    for (const section of ['food', 'entertainment', 'trade']) {
      const items = coreCatalog.items.filter((entry) => entry.type === 'gear' && entry.section === section);
      expect(items.length).toBeGreaterThan(0);
      expect(items.every((entry) => !isWearable(entry) && (section !== 'food' || entry.consumable))).toBe(true);
    }
  });

  it('stores unit prices, separates stacks and sells at half the paid price', () => {
    const first = result(buy(start(), 'banner', { price: 500 }));
    const second = result(buy(first, 'banner', { price: 600 }));
    expect(second.entries.map(({ paid }) => paid)).toEqual([500, 600]);
    expect(result(sell(first, coreCatalog, first.entries[0].key, 1, ids())).coins).toBe(4750);
    expect(buy(start(), 'banner', { price: 99 })).toEqual({ ok: false, message: 'Enter a price from 1 gp to 20 gp.' });
    expect(buy(start(), 'banner', { price: 100.5 }).ok).toBe(false);
    expect(result(buy(start(), 'jewelry', { price: 0 })).entries[0].paid).toBe(0);
    expect(result(buy(start(), 'banner', { free: true })).entries[0].paid).toBe(100);
  });

  it('unpacks kits into ordinary stacks and undoes all parts together', () => {
    const before = result(buy(start(), 'torch', { free: true }));
    const after = result(buy(before, 'fighters-kit', { quantity: 2 }));
    expect(after.coins).toBe(3200);
    expect(after.entries).toHaveLength(11);
    expect(after.entries.find(({ itemId }) => itemId === 'torch')).toMatchObject({ quantity: 21 });
    expect(after.log).toHaveLength(before.log.length + 1);
    expect(after.log.at(-1)).toMatchObject({ label: "Bought 2 Fighter's kit", cp: -1800 });
    expect(result(undoLast(after, coreCatalog))).toMatchObject({ entries: before.entries, coins: before.coins });
    const missing = { ...after, entries: after.entries.filter(({ itemId }) => itemId !== 'torch') };
    expect(undoLast(missing, coreCatalog)).toEqual({ ok: false, message: 'The purchased items are no longer in your inventory.' });
    const partial = { ...after, entries: after.entries.map((entry) => entry.itemId === 'torch' ? { ...entry, quantity: 15 } : entry) };
    expect(undoLast(partial, coreCatalog)).toEqual({ ok: false, message: 'The purchased items are no longer in your inventory.' });
    expect(result(buy(start(), 'clerics-kit')).entries.find(({ itemId }) => itemId === 'holy-text')?.paid).toBe(100);
    expect(result(buy(start(), 'cavaliers-kit', { free: true })).log.at(-1)?.label)
      .toBe("Looted Cavalier's kit; not included as items: animal feed (5 days), bit and bridle, riding saddle");
  });

  it.each([
    ['chirurgeons-kit', [['cure-light-wounds', 1]]],
    ['dragonslayers-kit', [['cure-moderate-wounds', 3], ['bless-weapon', 1]]],
    ['undead-slayers-kit', [['restoration-lesser', 1], ['protection-from-evil', 1]]],
  ] as const)('unpacks potions from %s at the minimum caster level', (id, potions) => {
    const { entries } = result(buy(start(), id, { free: true }));
    expect(entries.filter(({ itemId }) => itemId === 'potion').map(({ spellId, casterLevel }) => [spellId, casterLevel])).toEqual(potions);
    if (id === 'undead-slayers-kit') expect(entries).toContainEqual(expect.objectContaining({ itemId: 'wooden-stake' }));
  });
});

describe('Ultimate Equipment services', () => {
  it('pays by the unit, refunds through undo and respects the balance', () => {
    const before = start();
    const pay = (serviceId: string, units: number, price?: number, inventory = before) =>
      payService(inventory, coreCatalog, { serviceId, units, price }, ids());
    const after = result(pay('common-inn-stay', 3));
    expect(after).toMatchObject({ coins: 4850, entries: [], log: [{ kind: 'service', cp: -150, label: 'Paid for Inn stay (common) × 3 nights' }] });
    expect(result(undoLast(after, coreCatalog))).toMatchObject({ coins: 5000, entries: [] });
    expect(result(pay('messenger', 12)).log.at(-1)).toMatchObject({ cp: -24, label: 'Paid for Messenger × 12 miles' });
    const low = inventoryOf([], 500);
    expect(pay('average-inn-suite', 1, undefined, low)).toEqual({ ok: false, message: 'Costs 16 gp; you have 5 gp.' });
    expect(result(pay('average-inn-suite', 1, undefined, { ...low, allowDebt: true })).coins).toBe(-1100);
    expect(pay('luxurious-inn-suite', 1, 3000)).toEqual({ ok: false, message: 'Enter a price of at least 32 gp.' });
    expect(result(pay('luxurious-inn-suite', 1, 3500)).coins).toBe(1500);
  });

  it('quotes spellcasting with materials and logs the spell and caster level', () => {
    expect(spellcastingQuote(coreCatalog, 'light')).toMatchObject({ level: 0, minCl: 1, cp: 500 });
    expect(spellcastingQuote(coreCatalog, 'raise-dead')).toMatchObject({ level: 5, classId: 'cleric', minCl: 9, cp: 545000 });
    expect(spellcastingQuote(coreCatalog, 'remove-disease', 4)).toBeUndefined();
    const after = result(payService(inventoryOf([], 15000), coreCatalog, {
      serviceId: 'spellcasting', units: 1, spell: { spellId: 'remove-disease', casterLevel: 5 },
    }, ids()));
    expect(after).toMatchObject({ coins: 0, entries: [], log: [{ kind: 'service', cp: -15000, label: 'Paid for Spellcasting: Remove disease (CL 5)' }] });
  });
});
