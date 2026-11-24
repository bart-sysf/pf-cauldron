import { describe, expect, it } from 'vitest';
import { coreCatalog } from '../src/catalog/core';
import {
  acquire, adjustGold, discard, equip, sell, setLocation, startInventory, undoLast, unequip, unitPrice, unitWeight,
  startingGold, rollStartingGold, wealthByLevel,
} from '../src/engine/inventory';
import type { Inventory } from '../src/engine/character';

let counter = 0;
const ids = () => ({ key: `k${++counter}`, id: `t${counter}`, at: `2026-01-01T00:00:${String(counter).padStart(2, '0')}Z` });
function ok<T extends { ok: boolean }>(result: T): Extract<T, { ok: true }> {
  if (!result.ok) throw new Error((result as { message?: string }).message ?? 'failed');
  return result as Extract<T, { ok: true }>;
}
const buy = (inventory: Inventory, itemId: string, quantity = 1, extra: object = {}) =>
  ok(acquire(inventory, coreCatalog, { itemId, quantity, size: 'medium', ...extra }, ids())).inventory;
const entryOf = (inventory: Inventory, itemId: string) => inventory.entries.find((entry) => entry.itemId === itemId);

describe('inventory operations (worked example 9)', () => {
  it('buys, sells and undoes', () => {
    const start = ok(startInventory(17500, 'Starting gold: 175 gp', ids())).inventory;
    const bought = buy(start, 'longsword');
    expect(bought.coins).toBe(16000);
    expect(bought.log.map((entry) => entry.kind)).toEqual(['start', 'buy']);
    expect(bought.log[1].label).toBe('Bought Longsword');
    const key = bought.entries[0].key;
    const sold = ok(sell(bought, coreCatalog, key, 1, ids())).inventory;
    expect(sold.coins).toBe(16750);
    expect(sold.entries).toHaveLength(0);
    expect(sold.log[2].label).toBe('Sold Longsword for 7 gp 5 sp');
    const undoneSale = ok(undoLast(sold, coreCatalog)).inventory;
    expect(undoneSale.coins).toBe(16000);
    expect(undoneSale.entries[0].key).toBe(key);
    expect(undoneSale.log[2].undone).toBe(true);
    const undoneBuy = ok(undoLast(undoneSale, coreCatalog)).inventory;
    expect(undoneBuy.coins).toBe(17500);
    expect(undoneBuy.entries).toHaveLength(0);
    const refused = undoLast(undoneBuy, coreCatalog);
    expect(refused).toEqual({ ok: false, message: "Starting gold can't be undone. Use the gold field to correct it." });
  });

  it('merges looted ammunition without spending gold', () => {
    const start = ok(startInventory(17500, 'Starting gold: 175 gp', ids())).inventory;
    const first = ok(acquire(start, coreCatalog, { itemId: 'arrows', quantity: 20, size: 'medium', free: true }, ids())).inventory;
    const second = ok(acquire(first, coreCatalog, { itemId: 'arrows', quantity: 20, size: 'medium', free: true }, ids())).inventory;
    expect(second.coins).toBe(17500);
    expect(second.entries).toHaveLength(1);
    expect(second.entries[0].quantity).toBe(40);
    expect(second.log.at(-1)).toMatchObject({ kind: 'loot', label: 'Looted 20 Arrows' });
  });

  it('names bought stacks with their quantity', () => {
    const start = ok(startInventory(17500, 'Starting gold', ids())).inventory;
    expect(buy(start, 'arrows', 20).log.at(-1)!.label).toBe('Bought 20 Arrows');
  });

  it('refuses a purchase that costs too much', () => {
    const start = ok(startInventory(100, 'Starting gold', ids())).inventory;
    expect(acquire(start, coreCatalog, { itemId: 'longsword', quantity: 1, size: 'medium' }, ids()).ok).toBe(false);
  });

  it('adjusts gold and refuses overspending', () => {
    const start = ok(startInventory(1000, 'Starting gold', ids())).inventory;
    const spent = ok(adjustGold(start, -30, ids())).inventory;
    expect(spent.coins).toBe(970);
    expect(spent.log.at(-1)).toMatchObject({ kind: 'gold', label: 'Spent 3 sp', cp: -30 });
    expect(ok(adjustGold(spent, 2500, ids())).inventory.log.at(-1)!.label).toBe('Added 25 gp');
    const refused = adjustGold(start, -2000, ids());
    expect(refused).toEqual({ ok: false, message: "You have 10 gp; you can't spend 20 gp." });
  });

  it('does not mutate its input', () => {
    const start = ok(startInventory(17500, 'Starting gold', ids())).inventory;
    const snapshot = JSON.stringify(start);
    buy(start, 'longsword');
    expect(JSON.stringify(start)).toBe(snapshot);
  });

  it('sells part of a stack and undoes a discard', () => {
    let inventory = ok(startInventory(0, 'Starting gold', ids())).inventory;
    inventory = ok(acquire(inventory, coreCatalog, { itemId: 'trail-rations', quantity: 4, size: 'medium', free: true }, ids())).inventory;
    const key = inventory.entries[0].key;
    const sold = ok(sell(inventory, coreCatalog, key, 3, ids())).inventory;
    expect(sold.coins).toBe(Math.floor(50 * 3 / 2));
    expect(sold.entries[0].quantity).toBe(1);
    const dropped = ok(discard(sold, coreCatalog, key, 1, ids())).inventory;
    expect(dropped.entries).toHaveLength(0);
    expect(dropped.coins).toBe(sold.coins);
    const back = ok(undoLast(dropped, coreCatalog)).inventory;
    expect(back.entries[0]).toMatchObject({ key, quantity: 1 });
  });

  it('refuses an undo that would make the balance negative', () => {
    let inventory = ok(startInventory(1500, 'Starting gold', ids())).inventory;
    inventory = buy(inventory, 'longsword');
    const key = inventory.entries[0].key;
    let next = ok(sell(inventory, coreCatalog, key, 1, ids())).inventory;
    next = { ...next, coins: 0 };
    expect(undoLast(next, coreCatalog).ok).toBe(false);
  });
});

describe('equip limits (Requirement 7)', () => {
  const start = ok(startInventory(1_000_000, 'Starting gold', ids())).inventory;
  const withKit = ['scale-mail', 'chainmail', 'heavy-steel-shield', 'buckler', 'tower-shield', 'longsword', 'dagger', 'greatsword']
    .reduce((inventory, id) => buy(inventory, id), start);
  const key = (id: string) => entryOf(withKit, id)!.key;

  it('keeps one armor and moves the other to carried', () => {
    const first = ok(equip(withKit, coreCatalog, key('scale-mail')));
    expect(first.moved).toEqual([]);
    const second = ok(equip(first.inventory, coreCatalog, key('chainmail')));
    expect(second.moved).toEqual(['Scale mail']);
    expect(entryOf(second.inventory, 'scale-mail')!.location).toBe('carried');
    expect(entryOf(second.inventory, 'chainmail')!.location).toBe('equipped');
  });

  it('keeps one shield', () => {
    const first = ok(equip(withKit, coreCatalog, key('heavy-steel-shield'))).inventory;
    const second = ok(equip(first, coreCatalog, key('tower-shield')));
    expect(second.moved).toEqual(['Heavy steel shield']);
  });

  it('a two-handed grip uses both hands and displaces a shield', () => {
    const shielded = ok(equip(withKit, coreCatalog, key('heavy-steel-shield'))).inventory;
    const armed = ok(equip(shielded, coreCatalog, key('longsword'), 'main')).inventory;
    const two = ok(equip(armed, coreCatalog, key('greatsword'), 'two-handed'));
    expect(two.moved.sort()).toEqual(['Heavy steel shield', 'Longsword']);
    expect(entryOf(two.inventory, 'greatsword')).toMatchObject({ location: 'equipped', grip: 'two-handed' });
  });

  it('a shield displaces the off-hand weapon but a buckler does not', () => {
    const armed = ok(equip(withKit, coreCatalog, key('dagger'), 'off')).inventory;
    const buckler = ok(equip(armed, coreCatalog, key('buckler')));
    expect(buckler.moved).toEqual([]);
    const shield = ok(equip(armed, coreCatalog, key('heavy-steel-shield')));
    expect(shield.moved).toEqual(['Dagger']);
  });

  it('refuses grips a weapon does not allow', () => {
    expect(equip(withKit, coreCatalog, key('greatsword'), 'main').ok).toBe(false);
    expect(equip(withKit, coreCatalog, key('dagger'), 'two-handed').ok).toBe(false);
    expect(equip(withKit, coreCatalog, key('longsword'), 'two-handed').ok).toBe(true);
  });

  it('splits a stack when equipping one unit and unequips back into the stack', () => {
    const swords = buy(start, 'longsword', 3);
    const stack = swords.entries[0].key;
    const equipped = ok(equip(swords, coreCatalog, stack, 'main')).inventory;
    expect(equipped.entries).toHaveLength(2);
    expect(equipped.entries.find((entry) => entry.location === 'equipped')!.quantity).toBe(1);
    expect(equipped.entries.find((entry) => entry.location === 'carried')!.quantity).toBe(2);
    const back = ok(unequip(equipped, equipped.entries.find((entry) => entry.location === 'equipped')!.key)).inventory;
    expect(back.entries).toHaveLength(1);
    expect(back.entries[0].quantity).toBe(3);
  });

  it('stores an equipped item', () => {
    const equipped = ok(equip(withKit, coreCatalog, key('scale-mail'))).inventory;
    const stored = ok(setLocation(equipped, key('scale-mail'), 'stored')).inventory;
    expect(entryOf(stored, 'scale-mail')).toMatchObject({ location: 'stored' });
    expect(entryOf(stored, 'scale-mail')!.grip).toBeUndefined();
  });
});

describe('prices and weights', () => {
  const item = (id: string) => coreCatalog.items.find((entry) => entry.id === id)!;
  it('prices composite bows by strength rating', () => {
    expect(unitPrice(item('composite-longbow'), 2)).toBe(30000);
    expect(unitPrice(item('composite-shortbow'), 1)).toBe(7500 + 7500);
    expect(unitPrice(item('longsword'), 3)).toBe(1500);
  });
  it('halves Small weights and quarters flagged gear', () => {
    expect(unitWeight(item('leather'), 'small')).toBe(7.5);
    expect(unitWeight(item('backpack'), 'small')).toBe(0.5);
    expect(unitWeight(item('crowbar'), 'small')).toBe(5);
    expect(unitWeight(item('longsword'), 'medium')).toBe(4);
  });
  it('knows starting and level wealth', () => {
    expect(startingGold(coreCatalog, 'fighter')).toEqual({ dice: 5, averageCp: 17500 });
    expect(startingGold(coreCatalog, 'monk')).toEqual({ dice: 1, averageCp: 3500 });
    expect(startingGold(coreCatalog, 'nobody')).toBeUndefined();
    expect(rollStartingGold(5, () => 0.999)).toBe(30 * 10 * 100);
    expect(rollStartingGold(5, () => 0)).toBe(5 * 10 * 100);
    expect(wealthByLevel(5)).toBe(1_050_000);
  });
});

describe('limits and undo of equipped sales', () => {
  it('refuses quantities and gold beyond safe integers', () => {
    const start = ok(startInventory(1000, 'Starting gold', ids())).inventory;
    expect(acquire(start, coreCatalog, { itemId: 'arrows', quantity: 1e16, size: 'medium', free: true }, ids()).ok).toBe(false);
    expect(adjustGold(start, 9e15, ids()).ok).toBe(false);
  });
  it('restores a sold equipped item as carried', () => {
    const start = ok(startInventory(100000, 'Starting gold', ids())).inventory;
    const bought = buy(start, 'scale-mail');
    const worn = ok(equip(bought, coreCatalog, bought.entries[0].key)).inventory;
    const sold = ok(sell(worn, coreCatalog, worn.entries[0].key, 1, ids())).inventory;
    const back = ok(undoLast(sold, coreCatalog)).inventory;
    expect(back.entries[0].location).toBe('carried');
  });
});
