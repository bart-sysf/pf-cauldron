import { describe, expect, it } from 'vitest';
import { coreCatalog } from '../src/catalog/core';
import {
  acquire, adjustGold, discard, equip, putIn, removeEntry, sameStack, sell, setAllowDebt, setLocation, setSellPercent, startInventory, takeOut,
  undoLast, unequip, unitPrice, unitWeight, wear, equipAt, slotOccupants, suggestedLocation, swapTarget, scribe, scribeCost, spellbookIds, spellbookPages, pageProblem,
  ownedCount, startingGold, rollStartingGold, wealthByLevel, use, setUses, payCrafting,
} from '../src/engine/inventory';
import type { CharacterChoices, Inventory } from '../src/engine/character';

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

describe('sell rate and debt', () => {
  const start = (cp = 100000) => ok(startInventory(cp, 'Starting gold', ids())).inventory;
  const sellAt = (percent: number | undefined, itemId = 'longsword') => {
    const bought = { ...buy(start(), itemId), ...(percent === undefined ? {} : { sellPercent: percent }) };
    return ok(sell(bought, coreCatalog, bought.entries[0].key, 1, ids())).inventory;
  };
  it.each([[undefined, 750], [50, 750], [100, 1500], [30, 450]])('sells a longsword at %s percent', (percent, gained) => {
    const bought = { ...buy(start(), 'longsword'), ...(percent === undefined ? {} : { sellPercent: percent }) };
    const sold = ok(sell(bought, coreCatalog, bought.entries[0].key, 1, ids())).inventory;
    expect(sold.coins - bought.coins).toBe(gained);
  });
  it('floors the price of a partial rate', () => {
    expect(sellAt(33, 'dagger').coins - (100000 - 200)).toBe(Math.floor(200 * 33 / 100));
  });
  it('sells a trade good at full value whatever the rate', () => {
    const catalog = { ...coreCatalog, items: coreCatalog.items.map((item) => item.id === 'backpack' ? { ...item, tradeGood: true as const } : item) };
    const bought = { ...ok(acquire(start(), catalog, { itemId: 'backpack', quantity: 1, size: 'medium' }, ids())).inventory, sellPercent: 50 };
    const sold = ok(sell(bought, catalog, bought.entries[0].key, 1, ids())).inventory;
    expect(sold.coins - bought.coins).toBe(200);
  });
  it('validates the rate', () => {
    expect(setSellPercent(start(), 101).ok).toBe(false);
    expect(setSellPercent(start(), 12.5).ok).toBe(false);
    expect(ok(setSellPercent(start(), 100)).inventory.sellPercent).toBe(100);
  });
  it('lets a purchase go into debt only while debt is allowed', () => {
    const poor = start(1000);
    expect(acquire(poor, coreCatalog, { itemId: 'longsword', quantity: 1, size: 'medium' }, ids()))
      .toEqual({ ok: false, message: 'Costs 15 gp; you have 10 gp.' });
    const indebted = ok(acquire(ok(setAllowDebt(poor, true)).inventory, coreCatalog, { itemId: 'longsword', quantity: 1, size: 'medium' }, ids())).inventory;
    expect(indebted.coins).toBe(-500);
    const off = ok(setAllowDebt(indebted, false)).inventory;
    expect(off.coins).toBe(-500);
    expect(acquire(off, coreCatalog, { itemId: 'dagger', quantity: 1, size: 'medium' }, ids()).ok).toBe(false);
    expect(adjustGold(off, 1000, ids()).ok).toBe(true);
    expect(adjustGold(off, -100, ids()).ok).toBe(false);
  });
  it('refuses an undo that would leave a negative balance unless debt is allowed', () => {
    const bought = buy(start(10000), 'longsword');
    const sold = ok(sell(bought, coreCatalog, bought.entries[0].key, 1, ids())).inventory;
    const poorer = { ...sold, coins: 100 };
    expect(undoLast(poorer, coreCatalog)).toMatchObject({ ok: false, message: 'Undoing this would leave you with -6 gp 5 sp.' });
    expect(undoLast({ ...poorer, allowDebt: true }, coreCatalog).ok).toBe(true);
  });
});

describe('containers', () => {
  const start = () => ok(startInventory(100000, 'Starting gold', ids())).inventory;
  const withBag = (itemId = 'backpack') => {
    const bought = buy(start(), itemId);
    return ok(equip(bought, coreCatalog, bought.entries[0].key)).inventory;
  };
  const bagKey = (inventory: Inventory, itemId = 'backpack') => inventory.entries.find((entry) => entry.itemId === itemId)!.key;

  it('equips a container without a slot and allows several', () => {
    const first = withBag();
    const second = buy(first, 'backpack');
    const both = ok(equip(second, coreCatalog, second.entries.find((entry) => entry.location === 'carried')!.key)).inventory;
    expect(both.entries.filter((entry) => entry.location === 'equipped')).toHaveLength(2);
  });
  it('puts an item in and takes it out', () => {
    const bag = withBag();
    const stocked = buy(bag, 'bedroll');
    const inside = ok(putIn(stocked, coreCatalog, entryOf(stocked, 'bedroll')!.key, bagKey(stocked))).inventory;
    expect(entryOf(inside, 'bedroll')).toMatchObject({ container: bagKey(stocked), location: 'carried' });
    const out = ok(takeOut(inside, entryOf(inside, 'bedroll')!.key)).inventory;
    expect(entryOf(out, 'bedroll')?.container).toBeUndefined();
  });
  it('splits a stack when only some units go in', () => {
    const stocked = buy(withBag(), 'torch', 5);
    const inside = ok(putIn(stocked, coreCatalog, entryOf(stocked, 'torch')!.key, bagKey(stocked), 2)).inventory;
    expect(inside.entries.filter((entry) => entry.itemId === 'torch').map((entry) => [entry.quantity, entry.container ? 'in' : 'out']).sort())
      .toEqual([[2, 'in'], [3, 'out']]);
  });
  it('refuses an unequipped target, a container inside a container and a stored item', () => {
    const carried = buy(buy(start(), 'backpack'), 'bedroll');
    expect(putIn(carried, coreCatalog, entryOf(carried, 'bedroll')!.key, bagKey(carried)).ok).toBe(false);
    const bag = withBag();
    const pouch = buy(bag, 'belt-pouch');
    expect(putIn(pouch, coreCatalog, entryOf(pouch, 'belt-pouch')!.key, bagKey(pouch))).toMatchObject({ ok: false });
    const stored = buy(bag, 'bedroll');
    const away = ok(setLocation(stored, entryOf(stored, 'bedroll')!.key, 'stored')).inventory;
    expect(putIn(away, coreCatalog, entryOf(away, 'bedroll')!.key, bagKey(away)).ok).toBe(false);
  });
  it('enforces the saddlebags capacity', () => {
    const pots = buy(withBag('saddlebags'), 'iron-pot', 11);
    const potKey = entryOf(pots, 'iron-pot')!.key;
    const filled = ok(putIn(pots, coreCatalog, potKey, bagKey(pots, 'saddlebags'), 10)).inventory;
    const rest = filled.entries.find((entry) => entry.itemId === 'iron-pot' && !entry.container)!;
    expect(putIn(filled, coreCatalog, rest.key, bagKey(filled, 'saddlebags')))
      .toEqual({ ok: false, message: 'Saddlebags hold up to 40 lb; this would make 44 lb.' });
  });
  it('loosens the contents when a container is stored or sold, and relinks them on undo', () => {
    const stocked = buy(withBag(), 'bedroll');
    const inside = ok(putIn(stocked, coreCatalog, entryOf(stocked, 'bedroll')!.key, bagKey(stocked))).inventory;
    const stored = ok(setLocation(inside, bagKey(inside), 'stored')).inventory;
    expect(entryOf(stored, 'bedroll')?.container).toBeUndefined();

    const sold = ok(sell(inside, coreCatalog, bagKey(inside), 1, ids())).inventory;
    expect(entryOf(sold, 'bedroll')?.container).toBeUndefined();
    const back = ok(undoLast(sold, coreCatalog)).inventory;
    expect(entryOf(back, 'bedroll')?.container).toBe(bagKey(inside));
  });
  it('keeps contents when a container is unequipped', () => {
    const stocked = buy(withBag(), 'bedroll');
    const inside = ok(putIn(stocked, coreCatalog, entryOf(stocked, 'bedroll')!.key, bagKey(stocked))).inventory;
    const carried = ok(unequip(inside, bagKey(inside))).inventory;
    expect(entryOf(carried, 'backpack')).toMatchObject({ location: 'carried' });
    expect(entryOf(carried, 'bedroll')?.container).toBe(bagKey(inside));
  });
  it('keeps stacks in different containers apart and never merges a holder', () => {
    const base = { key: 'a', itemId: 'bedroll', quantity: 1, location: 'carried' as const, size: 'medium' as const };
    expect(sameStack(base, { ...base, key: 'b' })).toBe(true);
    expect(sameStack({ ...base, container: 'x' }, { ...base, key: 'b', container: 'y' })).toBe(false);
    expect(sameStack(base, { ...base, key: 'b' }, new Set(['a']))).toBe(false);
  });
});

describe('wearing mundane gear', () => {
  const start = () => ok(startInventory(1_000_000, 'Starting gold', ids())).inventory;
  const worn = (inventory: Inventory, itemId: string, slot: Parameters<typeof wear>[3]) =>
    ok(wear(inventory, coreCatalog, entryOf(inventory, itemId)!.key, slot)).inventory;

  it('wears one unit, then unequip merges it back', () => {
    const symbols = buy(start(), 'wooden-holy-symbol', 2);
    const key = symbols.entries[0].key;
    const result = ok(wear(symbols, coreCatalog, key, 'neck'));
    expect(result.inventory.entries).toMatchObject([
      { key, quantity: 1, location: 'carried' },
      { key: `${key}~1`, quantity: 1, location: 'equipped', worn: 'neck' },
    ]);
    const back = ok(unequip(result.inventory, `${key}~1`)).inventory;
    expect(back.entries).toHaveLength(1);
    expect(back.entries[0]).toMatchObject({ key, quantity: 2, location: 'carried' });
    expect(back.entries[0].worn).toBeUndefined();
    expect(result.inventory.log).toHaveLength(symbols.log.length);
  });
  it('refuses a substance, a container and an unknown slot', () => {
    const acid = buy(start(), 'acid');
    expect(wear(acid, coreCatalog, acid.entries[0].key, 'neck')).toEqual({ ok: false, message: "Acid (flask) can't be worn." });
    const bag = buy(start(), 'backpack');
    expect(wear(bag, coreCatalog, bag.entries[0].key, 'neck')).toMatchObject({ ok: false });
    const symbol = buy(start(), 'wooden-holy-symbol');
    expect(wear(symbol, coreCatalog, symbol.entries[0].key, 'tail' as never)).toEqual({ ok: false, message: 'Choose where to wear it.' });
  });
  it('does not displace an equipped wondrous item', () => {
    const amulet = buy(start(), 'amulet-of-natural-armor-1');
    const equipped = ok(equip(amulet, coreCatalog, amulet.entries[0].key)).inventory;
    const both = worn(buy(equipped, 'wooden-holy-symbol'), 'wooden-holy-symbol', 'neck');
    expect(both.entries.filter((entry) => entry.location === 'equipped')).toHaveLength(2);
  });
  it('merges worn units only on the same slot', () => {
    const symbols = buy(start(), 'wooden-holy-symbol', 3);
    const key = symbols.entries[0].key;
    const one = ok(wear(symbols, coreCatalog, key, 'neck')).inventory;
    const two = ok(wear(one, coreCatalog, key, 'head')).inventory;
    expect(two.entries.filter((entry) => entry.location === 'equipped')).toHaveLength(2);
    const a = one.entries.find((entry) => entry.worn)!;
    expect(sameStack(a, { ...a, key: 'z' })).toBe(true);
    expect(sameStack(a, { ...a, key: 'z', worn: 'head' })).toBe(false);
  });
  it('returns a sold worn item carried and without worn on undo', () => {
    const symbol = worn(buy(start(), 'wooden-holy-symbol'), 'wooden-holy-symbol', 'neck');
    const sold = ok(sell(symbol, coreCatalog, symbol.entries[0].key, 1, ids())).inventory;
    const back = ok(undoLast(sold, coreCatalog)).inventory;
    expect(back.entries[0]).toMatchObject({ location: 'carried' });
    expect(back.entries[0].worn).toBeUndefined();
  });
});

describe('scribing', () => {
  const start = () => ok(startInventory(30000, 'Starting gold: 300 gp', ids())).inventory;
  it('charges 10 gp × level², 5 gp for a cantrip, and nothing when free', () => {
    expect([0, 1, 2, 3, 9].map(scribeCost)).toEqual([500, 1000, 4000, 9000, 81000]);
    const written = ok(scribe(start(), coreCatalog, 'lightning-bolt', 'scroll', {}, ids())).inventory;
    expect(written.coins).toBe(21000);
    expect(written.entries).toEqual([]);
    expect(written.log.at(-1)).toMatchObject({ kind: 'scribe', cp: -9000, spellId: 'lightning-bolt', source: 'scroll', label: 'Scribed Lightning Bolt from a scroll' });
    expect(ok(scribe(start(), coreCatalog, 'haste', 'spellbook', { free: true }, ids())).inventory.coins).toBe(30000);
    expect(ok(scribe(start(), coreCatalog, 'haste', 'other', {}, ids())).inventory.log.at(-1)?.label).toBe('Scribed Haste by research');
  });
  it('refuses without the gold unless debt is allowed, and for spells off the wizard list', () => {
    const poor = ok(startInventory(1000, 'Starting gold: 10 gp', ids())).inventory;
    expect(scribe(poor, coreCatalog, 'lightning-bolt', 'scroll', {}, ids())).toEqual({ ok: false, message: 'Costs 90 gp; you have 10 gp.' });
    expect(scribe({ ...poor, allowDebt: true }, coreCatalog, 'lightning-bolt', 'scroll', {}, ids()).ok).toBe(true);
    expect(scribe(poor, coreCatalog, 'cure-light-wounds', 'scroll', {}, ids()).ok).toBe(false);
  });
  it('undoes a scribe by returning the coins and removing the spell from the book', () => {
    const written = ok(scribe(start(), coreCatalog, 'lightning-bolt', 'scroll', {}, ids())).inventory;
    const choices = (inventory: Inventory) => ({ inventory }) as unknown as CharacterChoices;
    const casting = { granted: [coreCatalog.spells.find(({ id }) => id === 'light')!], learned: [coreCatalog.spells.find(({ id }) => id === 'magic-missile')!] };
    expect([...spellbookIds(choices(written), coreCatalog, casting)].sort()).toEqual(['light', 'lightning-bolt', 'magic-missile']);
    const undone = ok(undoLast(written, coreCatalog)).inventory;
    expect(undone.coins).toBe(30000);
    expect(undone.log.at(-1)?.undone).toBe(true);
    expect([...spellbookIds(choices(undone), coreCatalog, casting)].sort()).toEqual(['light', 'magic-missile']);
  });
  it('counts pages and refuses a spell that does not fit', () => {
    expect(spellbookPages(coreCatalog, ['light', 'magic-missile', 'lightning-bolt'])).toBe(1 + 1 + 3);
    const wizard = (level: number) => coreCatalog.spells.filter((spell) => spell.levels.wizard === level).map(({ id }) => id);
    const book = [...wizard(4).slice(0, 24), ...wizard(0).slice(0, 2)];
    expect(spellbookPages(coreCatalog, book)).toBe(98);
    expect(pageProblem(coreCatalog, book, 'light')).toBeUndefined();
    expect(pageProblem(coreCatalog, book, 'lightning-bolt')).toBe('Your spellbook has room for 2 more pages; Lightning Bolt needs 3.');
  });
});

describe('suggested equip locations', () => {
  const rich = () => ok(startInventory(10_000_000, 'Starting gold', ids())).inventory;
  const entryFor = (inventory: Inventory, itemId: string) => inventory.entries.find((entry) => entry.itemId === itemId && entry.location === 'carried')!;
  const itemOf = (id: string) => coreCatalog.items.find((item) => item.id === id)!;
  const suggest = (inventory: Inventory, itemId: string) => suggestedLocation(entryFor(inventory, itemId), itemOf(itemId), inventory, coreCatalog);

  it('suggests hands for weapons: main first, then off, two hands when it is the only grip', () => {
    let inventory = buy(buy(buy(rich(), 'longsword'), 'dagger'), 'greatsword');
    expect(suggest(inventory, 'longsword')).toEqual({ kind: 'grip', grip: 'main' });
    expect(suggest(inventory, 'greatsword')).toEqual({ kind: 'grip', grip: 'two-handed' });
    inventory = ok(equip(inventory, coreCatalog, entryFor(inventory, 'longsword').key, 'main')).inventory;
    expect(suggest(inventory, 'dagger')).toEqual({ kind: 'grip', grip: 'off' });
    expect(swapTarget({ kind: 'grip', grip: 'off' }, inventory, coreCatalog)).toBeUndefined();
    expect(swapTarget({ kind: 'grip', grip: 'two-handed' }, inventory, coreCatalog)).toBe('Longsword');
    const full = ok(equip(inventory, coreCatalog, entryFor(inventory, 'dagger').key, 'off')).inventory;
    const another = buy(full, 'longsword');
    expect(suggestedLocation(entryFor(another, 'longsword'), itemOf('longsword'), another, coreCatalog)).toEqual({ kind: 'grip', grip: 'main' });
    expect(swapTarget({ kind: 'grip', grip: 'main' }, another, coreCatalog)).toBe('Longsword');
  });
  it('suggests a worn slot for gear and wondrous items, and nothing for gear without one', () => {
    const inventory = buy(buy(buy(buy(rich(), 'wooden-holy-symbol'), 'cloak-of-elvenkind'), 'backpack'), 'hooded-lantern');
    expect(suggest(inventory, 'wooden-holy-symbol')).toEqual({ kind: 'wear', slot: 'neck' });
    expect(suggest(inventory, 'cloak-of-elvenkind')).toEqual({ kind: 'slot', slot: 'shoulders' });
    expect(suggest(inventory, 'backpack')).toEqual({ kind: 'container' });
    expect(suggest(inventory, 'hooded-lantern')).toBeUndefined();
  });
  it('swaps only exclusive slots: wondrous slots, rings at two, armor and shields', () => {
    let inventory = buy(buy(buy(buy(rich(), 'cloak-of-elvenkind'), 'cloak-of-resistance-1'), 'scale-mail'), 'wooden-holy-symbol');
    const cloak = { kind: 'slot', slot: 'shoulders' } as const;
    expect(swapTarget(cloak, inventory, coreCatalog)).toBeUndefined();
    inventory = ok(equipAt(inventory, coreCatalog, entryFor(inventory, 'cloak-of-elvenkind').key, cloak)).inventory;
    expect(swapTarget(cloak, inventory, coreCatalog)).toBe('Cloak of elvenkind');
    inventory = ok(equipAt(inventory, coreCatalog, entryFor(inventory, 'cloak-of-resistance-1').key, cloak)).inventory;
    expect(entryFor(inventory, 'cloak-of-elvenkind')).toBeDefined();
    inventory = ok(equipAt(inventory, coreCatalog, entryFor(inventory, 'wooden-holy-symbol').key, { kind: 'wear', slot: 'neck' })).inventory;
    expect(slotOccupants(inventory, coreCatalog, 'neck').map(({ itemId }) => itemId)).toEqual(['wooden-holy-symbol']);
    expect(swapTarget({ kind: 'wear', slot: 'neck' }, inventory, coreCatalog)).toBeUndefined();
    expect(swapTarget({ kind: 'armor' }, inventory, coreCatalog)).toBeUndefined();
    const armored = ok(equipAt(inventory, coreCatalog, entryFor(inventory, 'scale-mail').key, { kind: 'armor' })).inventory;
    expect(swapTarget({ kind: 'armor' }, armored, coreCatalog)).toBe('Scale mail');
  });
  it('lets two rings share the slot before swapping the oldest', () => {
    let inventory = buy(buy(buy(rich(), 'ring-of-protection-1'), 'ring-of-protection-2'), 'ring-of-protection-3');
    const ring = { kind: 'slot', slot: 'ring' } as const;
    for (const id of ['ring-of-protection-1', 'ring-of-protection-2']) {
      expect(swapTarget(ring, inventory, coreCatalog)).toBeUndefined();
      inventory = ok(equipAt(inventory, coreCatalog, entryFor(inventory, id).key, ring)).inventory;
    }
    expect(swapTarget(ring, inventory, coreCatalog)).toBe('Ring of protection +1');
  });
});

describe('using items', () => {
  const owned = (itemId: string, extra: object = {}): Inventory => ({
    coins: 0, log: [], entries: [{ key: 'a', itemId, quantity: 1, location: 'carried', size: 'medium', ...extra }],
  });
  it('spends one torch of three and undoes it', () => {
    const used = ok(use(owned('torch', { quantity: 3 }), coreCatalog, 'a', ids())).inventory;
    expect(used.entries[0]!.quantity).toBe(2);
    expect(used.log.at(-1)).toMatchObject({ kind: 'use', label: 'Used 1 Torch', cp: 0 });
    expect(ok(undoLast(used, coreCatalog)).inventory.entries[0]!.quantity).toBe(3);
  });
  it('removes the last torch and brings it back carried on undo', () => {
    const used = ok(use(owned('torch'), coreCatalog, 'a', ids())).inventory;
    expect(used.entries).toEqual([]);
    expect(ok(undoLast(used, coreCatalog)).inventory.entries).toMatchObject([{ itemId: 'torch', quantity: 1, location: 'carried' }]);
  });
  it('refuses inventory-only undo when item use also changed a table effect', () => {
    const used = ok(use(owned('antitoxin'), coreCatalog, 'a', ids())).inventory;
    const coupled = { ...used, log: [{ ...used.log[0], tableEffect: true as const }] };
    expect(undoLast(coupled, coreCatalog)).toEqual({
      ok: false, message: 'Undo this item use immediately on the At the table page.',
    });
    expect(ok(undoLast(used, coreCatalog)).inventory.entries).toMatchObject([{ itemId: 'antitoxin', quantity: 1 }]);
  });
  it('counts down a healer\'s kit', () => {
    const used = ok(use(owned('healers-kit', { usesLeft: 7, usesTotal: 10 }), coreCatalog, 'a', ids())).inventory;
    expect(used.entries[0]!.usesLeft).toBe(6);
    expect(used.log.at(-1)!.label).toBe("Used Healer's kit (6 of 10 left)");
    expect(ok(undoLast(used, coreCatalog)).inventory.entries[0]!.usesLeft).toBe(7);
  });
  it('refuses an empty wand, keeps it in the inventory, and refuses plain gear', () => {
    const wand = owned('wand', { usesLeft: 0, usesTotal: 50, spellId: 'magic-missile', casterLevel: 1 });
    expect(use(wand, coreCatalog, 'a', ids())).toEqual({ ok: false, message: 'No uses left.' });
    expect(use(owned('silk-rope'), coreCatalog, 'a', ids())).toEqual({ ok: false, message: 'This item has no uses to spend.' });
  });
  it('sets uses within range without a transaction', () => {
    const wand = owned('wand', { usesLeft: 50, usesTotal: 50 });
    const set = ok(setUses(wand, 'a', 23, 50)).inventory;
    expect(set.entries[0]).toMatchObject({ usesLeft: 23, usesTotal: 50 });
    expect(set.log).toEqual([]);
    expect(setUses(wand, 'a', 51, 50).ok).toBe(false);
    expect(setUses(wand, 'a', 1, 101).ok).toBe(false);
    expect(setUses(owned('torch'), 'a', 1, 2).ok).toBe(false);
  });
  it('refuses to buy several kits at once', () => {
    const start: Inventory = { coins: 100000, entries: [], log: [] };
    expect(acquire(start, coreCatalog, { itemId: 'healers-kit', quantity: 2, size: 'medium' }, ids()).ok).toBe(false);
  });
  it('buying a kit gives it ten uses and never merges two kits', () => {
    const start: Inventory = { coins: 100000, entries: [], log: [] };
    const two = buy(buy(start, 'healers-kit'), 'healers-kit');
    expect(two.entries.map(({ usesLeft, usesTotal }) => [usesLeft, usesTotal])).toEqual([[10, 10], [10, 10]]);
  });
});

describe('free basic ammunition (house rule)', () => {
  const start = () => ok(startInventory(10000000, 'Starting gold', ids())).inventory;
  it('costs nothing for basic ammunition and logs a 0 cp purchase', () => {
    const bought = buy(start(), 'arrows', 20, { freeAmmo: true });
    expect(bought.coins).toBe(10000000);
    expect(bought.log.at(-1)).toMatchObject({ kind: 'buy', cp: 0 });
    expect(entryOf(bought, 'arrows')?.quantity).toBe(20);
  });
  it('still charges when the rule is off, and for customized ammunition', () => {
    expect(buy(start(), 'arrows', 20).coins).toBeLessThan(10000000);
    const magic = buy(start(), 'arrows', 20, { freeAmmo: true, custom: { enhancement: 1 } });
    expect(magic.coins).toBeLessThan(10000000);
  });
  it('selling basic arrows pays nothing, but +1 arrows pay as before', () => {
    const owned = buy(start(), 'arrows', 20);
    const key = owned.entries[0]!.key;
    expect(ok(sell(owned, coreCatalog, key, 20, ids(), { freeAmmo: true })).inventory.coins).toBe(owned.coins);
    expect(ok(sell(owned, coreCatalog, key, 20, ids())).inventory.coins).toBeGreaterThan(owned.coins);
    const magic = buy(start(), 'arrows', 20, { custom: { enhancement: 1 } });
    expect(ok(sell(magic, coreCatalog, magic.entries[0]!.key, 20, ids(), { freeAmmo: true })).inventory.coins).toBeGreaterThan(magic.coins);
  });
  it('does not make other items free', () => {
    expect(buy(start(), 'longsword', 1, { freeAmmo: true }).coins).toBeLessThan(10000000);
  });
});

describe('crafting in the inventory', () => {
  const start = () => ok(startInventory(10000, 'Starting gold: 100 gp', ids())).inventory;
  it('pays materials and logs them as craft', () => {
    const paid = ok(payCrafting(start(), 2500, 'Materials for Potion of Bless (CL 1)', ids())).inventory;
    expect(paid.coins).toBe(7500);
    expect(paid.log.at(-1)).toMatchObject({ kind: 'craft', cp: -2500, label: 'Materials for Potion of Bless (CL 1)' });
  });
  it('refuses short coins unless debt is allowed', () => {
    expect(payCrafting(start(), 10001, 'x', ids())).toEqual({ ok: false, message: 'Costs 100 gp 1 cp; you have 100 gp.' });
    expect(ok(payCrafting({ ...start(), allowDebt: true }, 10001, 'x', ids())).inventory.coins).toBe(-1);
  });
  it('adds crafted items for free and logs them as crafted', () => {
    const made = buy(start(), 'acid', 5, { crafted: true });
    expect(made.coins).toBe(10000);
    expect(made.entries[0]).toMatchObject({ itemId: 'acid', quantity: 5 });
    expect(made.log.at(-1)).toMatchObject({ kind: 'crafted', cp: 0, label: 'Crafted 5 Acid (flask)' });
    const wand = buy(start(), 'wand', 1, { crafted: true, spell: { spellId: 'magic-missile', casterLevel: 1 } });
    expect(wand.entries[0]).toMatchObject({ usesLeft: 50, usesTotal: 50 });
    expect(wand.coins).toBe(10000);
  });
  it('keeps cursed items apart from sound ones', () => {
    const spell = { spellId: 'cure-light-wounds', casterLevel: 1 };
    const both = buy(buy(start(), 'potion', 1, { crafted: true, spell }), 'potion', 1, { crafted: true, cursed: true, spell });
    expect(both.entries).toHaveLength(2);
    expect(both.entries.filter((entry) => entry.cursed)).toHaveLength(1);
    expect(sameStack(both.entries[0], both.entries[1])).toBe(false);
  });
  it('sends the player to the Craft page to undo crafting', () => {
    const paid = ok(payCrafting(start(), 100, 'Materials', ids())).inventory;
    expect(undoLast(paid, coreCatalog)).toEqual({ ok: false, message: 'Undo crafting on the Craft page.' });
    const made = buy(start(), 'acid', 1, { crafted: true });
    expect(undoLast(made, coreCatalog)).toEqual({ ok: false, message: 'Undo crafting on the Craft page.' });
  });
  it('sells and discards a cursed item as usual', () => {
    const made = buy(start(), 'potion', 1, { crafted: true, cursed: true, spell: { spellId: 'cure-light-wounds', casterLevel: 1 } });
    expect(ok(sell(made, coreCatalog, made.entries[0].key, 1, ids())).inventory.entries).toHaveLength(0);
    expect(ok(discard(made, coreCatalog, made.entries[0].key, 1, ids())).inventory.entries).toHaveLength(0);
  });
});

describe('removing an entry whose item is gone', () => {
  it('removes it, frees its contents and undo puts it back', () => {
    const entry = { itemId: 'hb-gone000001', quantity: 1, size: 'medium' as const, location: 'equipped' as const };
    const held = { key: 'held', itemId: 'trail-rations', quantity: 1, size: 'medium' as const, location: 'carried' as const, container: 'gone' };
    const inventory: Inventory = { coins: 5, log: [], entries: [{ key: 'gone', ...entry }, held] };
    const removed = removeEntry(inventory, 'gone', 'Lost Amulet', '2026-11-27T10:00:00Z', 'x1');
    expect(removed.entries).toEqual([{ key: 'held', itemId: 'trail-rations', quantity: 1, size: 'medium', location: 'carried' }]);
    expect(removed.log.at(-1)).toMatchObject({ kind: 'discard', label: 'Removed Lost Amulet', cp: 0, key: 'gone', released: ['held'] });
    const back = ok(undoLast(removed, coreCatalog)).inventory;
    expect(back.entries.find(({ key }) => key === 'gone')).toMatchObject({ itemId: 'hb-gone000001' });
    expect(back.entries.find(({ key }) => key === 'held')?.container).toBe('gone');
    expect(back.coins).toBe(5);
  });
});

describe('ownedCount', () => {
  const entry = (itemId: string, quantity: number, location: 'carried' | 'stored' = 'carried') => ({ itemId, quantity, location, size: 'medium' as const, key: `${itemId}-${location}` });
  it('sums every location', () => {
    const have = { coins: 0, entries: [entry('torch', 3), entry('torch', 2, 'stored'), entry('hemp-rope', 1)], log: [] } as unknown as Inventory;
    expect(ownedCount(have, 'torch')).toBe(5);
    expect(ownedCount(undefined, 'torch')).toBe(0);
    expect(ownedCount({ ...have, entries: [entry('hemp-rope', 1)] }, 'torch')).toBe(0);
  });
});
