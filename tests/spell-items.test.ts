import { describe, expect, it } from 'vitest';
import { coreCatalog } from '../src/catalog/core';
import { acquire, sell } from '../src/engine/inventory';
import { customName, customPrice } from '../src/engine/customization';
import { minCasterLevel, scrollKinds, spellItemBasis, spellItemPrice } from '../src/engine/spell-items';
import type { Inventory } from '../src/engine/character';

const spell = (id: string) => coreCatalog.spells.find((entry) => entry.id === id)!;
const price = (form: 'potion' | 'scroll' | 'wand', id: string, cl: number, kind?: 'arcane' | 'divine', charges?: number) => {
  const basis = spellItemBasis(coreCatalog, spell(id), form, kind)!;
  return spellItemPrice(form, basis.level, cl, charges);
};

describe('minimum caster level', () => {
  const table: Record<string, (number | undefined)[]> = {
    cleric: [1, 1, 3, 5, 7, 9, 11, 13, 15, 17], druid: [1, 1, 3, 5, 7, 9, 11, 13, 15, 17], wizard: [1, 1, 3, 5, 7, 9, 11, 13, 15, 17],
    sorcerer: [1, 1, 4, 6, 8, 10, 12, 14, 16, 18], bard: [1, 1, 4, 7, 10, 13, 16, undefined, undefined, undefined],
    paladin: [undefined, 1, 4, 7, 10], ranger: [undefined, 1, 4, 7, 10],
  };
  for (const [classId, row] of Object.entries(table)) {
    it(`matches the Core table for ${classId}`, () => {
      row.forEach((expected, level) => expect(minCasterLevel(coreCatalog, classId, level), `${classId} ${level}`).toBe(expected));
    });
  }
});

describe('spell item prices', () => {
  it.each([
    ['Potion of cure light wounds, CL 1', () => price('potion', 'cure-light-wounds', 1), 5000],
    ['Potion of invisibility, CL 3', () => price('potion', 'invisibility', 3), 30000],
    ['Scroll of detect magic, arcane, CL 1', () => price('scroll', 'detect-magic', 1, 'arcane'), 1250],
    ['Scroll of cure light wounds, divine, CL 1', () => price('scroll', 'cure-light-wounds', 1, 'divine'), 2500],
    ['Scroll of fireball, arcane, CL 8', () => price('scroll', 'fireball', 8, 'arcane'), 60000],
    ['Wand of magic missile, CL 1', () => price('wand', 'magic-missile', 1), 75000],
    ['Wand of cure moderate wounds, CL 3', () => price('wand', 'cure-moderate-wounds', 3), 450000],
    ['Wand of magic missile, 23 charges', () => price('wand', 'magic-missile', 1, undefined, 23), 34500],
    ['Wand of stoneskin, CL 7', () => price('wand', 'stoneskin', 7), 2100000],
    ['Potion of mage armor', () => price('potion', 'mage-armor', 1), 5000],
  ])('%s', (_name, compute, expected) => expect(compute()).toBe(expected));

  it('uses the cheapest class for the minimum caster level', () => {
    expect(spellItemBasis(coreCatalog, spell('invisibility'), 'potion')).toEqual({ level: 2, minCl: 3 });
    expect(spellItemBasis(coreCatalog, spell('stoneskin'), 'wand')).toEqual({ level: 4, minCl: 7 });
  });
  it('limits eligibility by form', () => {
    expect(spellItemBasis(coreCatalog, spell('shield'), 'potion')).toBeUndefined();
    expect(spellItemBasis(coreCatalog, spell('mage-armor'), 'potion')).toBeDefined();
    expect(spellItemBasis(coreCatalog, spell('cone-of-cold'), 'wand')).toBeUndefined();
    expect(spellItemBasis(coreCatalog, spell('fireball'), 'scroll', 'divine')).toBeUndefined();
    expect(scrollKinds(spell('cure-light-wounds'))).toEqual(['arcane', 'divine']);
    expect(scrollKinds(spell('fireball'))).toEqual(['arcane']);
  });
});

describe('buying and selling spell items', () => {
  const ids = (n: number) => ({ key: `k${n}`, id: `t${n}`, at: `2026-01-01T00:00:0${n}Z` });
  const wallet: Inventory = { coins: 10_000_000, entries: [], log: [] };
  const ok = <T extends { ok: boolean }>(result: T) => { if (!result.ok) throw new Error((result as { message?: string }).message); return result as Extract<T, { ok: true }>; };

  it('buys a wand with 23 charges and sells it for the pro-rated half', () => {
    const bought = ok(acquire(wallet, coreCatalog, { itemId: 'wand', quantity: 1, size: 'medium', spell: { spellId: 'magic-missile', casterLevel: 1, charges: 23 } }, ids(1))).inventory;
    expect(bought.coins).toBe(10_000_000 - 34500);
    const entry = bought.entries[0]!;
    expect(entry).toMatchObject({ usesLeft: 23, usesTotal: 50, spellId: 'magic-missile', casterLevel: 1 });
    expect(customName(coreCatalog, entry)).toBe('Wand of Magic Missile (CL 1)');
    expect(customPrice(coreCatalog, entry)).toBe(75000);
    expect(ok(sell(bought, coreCatalog, entry.key, 1, ids(2))).inventory.coins).toBe(10_000_000 - 34500 + 17250);
  });
  it('names empty wands, potions and scrolls', () => {
    expect(customName(coreCatalog, { itemId: 'wand', size: 'medium', spellId: 'magic-missile', casterLevel: 1, usesLeft: 0 })).toBe('Wand of Magic Missile (CL 1) (empty)');
    expect(customName(coreCatalog, { itemId: 'potion', size: 'medium', spellId: 'cure-light-wounds', casterLevel: 1 })).toBe('Potion of Cure Light Wounds (CL 1)');
    expect(customName(coreCatalog, { itemId: 'scroll', size: 'medium', spellId: 'charm-person', casterLevel: 1, spellKind: 'arcane' })).toBe('Scroll of Charm Person (arcane, CL 1)');
  });
  it('stacks potions and scrolls of the same spell and caster level, but never wands', () => {
    const buy = (inventory: Inventory, itemId: string, n: number, spellId: string, casterLevel: number, kind?: 'arcane' | 'divine') =>
      ok(acquire(inventory, coreCatalog, { itemId, quantity: 1, size: 'medium', spell: { spellId, casterLevel, kind } }, ids(n))).inventory;
    const potions = buy(buy(wallet, 'potion', 1, 'cure-light-wounds', 1), 'potion', 2, 'cure-light-wounds', 1);
    expect(potions.entries).toHaveLength(1);
    expect(potions.entries[0]!.quantity).toBe(2);
    expect(buy(potions, 'potion', 3, 'cure-light-wounds', 2).entries).toHaveLength(2);
    const wands = buy(buy(wallet, 'wand', 1, 'magic-missile', 1), 'wand', 2, 'magic-missile', 1);
    expect(wands.entries).toHaveLength(2);
  });
  it('marks a cursed spell item in its name and keeps it out of normal stacks', () => {
    expect(customName(coreCatalog, { itemId: 'potion', size: 'medium', spellId: 'cure-light-wounds', casterLevel: 1, cursed: true })).toBe('Potion of Cure Light Wounds (CL 1, cursed)');
    expect(customName(coreCatalog, { itemId: 'scroll', size: 'medium', spellId: 'charm-person', casterLevel: 1, spellKind: 'arcane', cursed: true })).toBe('Scroll of Charm Person (arcane, CL 1, cursed)');
    const potion = (extra: object) => ok(acquire(wallet, coreCatalog, { itemId: 'potion', quantity: 1, size: 'medium', spell: { spellId: 'cure-light-wounds', casterLevel: 1 }, ...extra }, ids(1))).inventory;
    const both = ok(acquire(potion({ crafted: true }), coreCatalog, { itemId: 'potion', quantity: 1, size: 'medium', crafted: true, cursed: true, spell: { spellId: 'cure-light-wounds', casterLevel: 1 } }, ids(2))).inventory;
    expect(both.entries.map((entry) => entry.cursed)).toEqual([undefined, true]);
  });
  it('refuses an ineligible spell and a caster level below the minimum', () => {
    expect(acquire(wallet, coreCatalog, { itemId: 'potion', quantity: 1, size: 'medium', spell: { spellId: 'shield', casterLevel: 1 } }, ids(1)).ok).toBe(false);
    expect(acquire(wallet, coreCatalog, { itemId: 'potion', quantity: 1, size: 'medium', spell: { spellId: 'invisibility', casterLevel: 1 } }, ids(1)).ok).toBe(false);
    expect(acquire(wallet, coreCatalog, { itemId: 'scroll', quantity: 1, size: 'medium', spell: { spellId: 'cure-light-wounds', casterLevel: 1 } }, ids(1)).ok).toBe(false);
  });
});
