import { describe, expect, it } from 'vitest';
import type { Inventory } from '../src/engine/character';
import { undoLast } from '../src/engine/inventory';
import {
  carried, componentAsk, componentLine, componentNeeds, componentStatus, consumeComponents, craftComponents, divineFoci, missingList, missingNeeds,
  returnComponents, slotWarning,
} from '../src/engine/spell-components';
import { carried as carriedSpec, coreCatalog, inventory } from './seeds';

let counter = 0;
const ids = () => ({ key: `k${++counter}`, id: `t${counter}`, at: `2026-01-01T00:00:${String(counter % 60).padStart(2, '0')}Z` });
const gold = (id: string) => ({ itemId: id, quantity: 1, location: 'carried' as const, size: 'medium' as const });
const needs = (spell: string, cls: string, choice = {}) => componentNeeds(coreCatalog, spell, cls, choice).needs;
const dust = (): Inventory => ({
  ...inventory([carriedSpec('gold-dust-25', 2), { ...carriedSpec('gold-dust-25', 1), container: 'bag' }, { ...carriedSpec('gold-dust-25', 5), location: 'stored' }]),
});

describe('spell component needs', () => {
  it('fixed material', () => {
    expect(needs('arcane-lock', 'wizard')).toEqual([{ kind: 'material', itemIds: ['gold-dust-25'], quantity: 1 }]);
  });
  it('scaling', () => {
    expect(needs('animate-dead', 'cleric', { count: 4 })).toEqual([{ kind: 'material', itemIds: ['onyx-gem-25'], quantity: 4 }]);
    expect(componentAsk(coreCatalog, 'animate-dead', 'cleric')).toEqual({ per: { label: 'Hit Die of the undead', min: 1 } });
  });
  it('material and divine focus', () => {
    expect(needs('consecrate', 'cleric')).toEqual([
      { kind: 'material', itemIds: ['holy-water'], quantity: 1 }, { kind: 'material', itemIds: ['silver-dust-25'], quantity: 1 },
      { kind: 'divine-focus', itemIds: ['wooden-holy-symbol', 'silver-holy-symbol', 'holy-symbol-500'], quantity: 1 },
    ]);
  });
  it('M/DF', () => {
    expect(needs('undeath-to-death', 'wizard')).toEqual([{ kind: 'material', itemIds: ['diamond-dust-500'], quantity: 1 }]);
    expect(needs('undeath-to-death', 'cleric').map(({ kind }) => kind)).toEqual(['divine-focus']);
  });
  it('F/DF', () => {
    expect(needs('repulsion', 'wizard')).toEqual([{ kind: 'focus', itemIds: ['canine-statuettes-50'], quantity: 1 }]);
    expect(needs('repulsion', 'cleric').map(({ kind }) => kind)).toEqual(['divine-focus']);
  });
  it('base plus per', () => {
    expect(needs('forbiddance', 'cleric', { count: 2 })[0]).toEqual({ kind: 'material', itemIds: ['holy-water-and-incense-1500'], quantity: 3 });
    expect(needs('forbiddance', 'cleric', { count: 2 })).toHaveLength(2);
  });
  it('variants', () => {
    expect(componentAsk(coreCatalog, 'restoration', 'cleric')).toEqual({ variants: ['Standard (100 gp)', 'Permanent negative level (1,000 gp)'] });
    expect(needs('restoration', 'cleric', { variant: 1 })).toEqual([{ kind: 'material', itemIds: ['diamond-dust-1000'], quantity: 1 }]);
  });
  it('double', () => {
    expect(needs('symbol-of-death', 'wizard')).toEqual([{ kind: 'material', itemIds: ['diamond-and-opal-dust-5000'], quantity: 2 }]);
  });
  it('focus per target', () => {
    expect(needs('protection-from-spells', 'wizard', { count: 3 })).toEqual([
      { kind: 'material', itemIds: ['diamond-500'], quantity: 1 }, { kind: 'focus', itemIds: ['diamond-1000'], quantity: 3 },
    ]);
  });
  it('druids need holly and mistletoe', () => {
    const spell = coreCatalog.spells.find(({ components, levels }) => components?.df === 'required' && levels.druid !== undefined && !components.materials)!;
    expect(needs(spell.id, 'druid').at(-1)).toEqual({ kind: 'divine-focus', itemIds: divineFoci.druid, quantity: 1 });
    expect(divineFoci.druid).toEqual(['holly-and-mistletoe']);
  });
  it('carries the note', () => {
    expect(componentNeeds(coreCatalog, 'planar-ally', 'cleric').note).toBe("Plus payment for the outsider's service.");
  });
});

describe('carried, consume, return', () => {
  it('counts equipped and carried, including in containers, never stored', () => {
    expect(carried(dust(), 'gold-dust-25')).toBe(3);
    expect(carried(undefined, 'gold-dust-25')).toBe(0);
  });
  it('consumes in entry order and logs per entry', () => {
    const result = consumeComponents(dust(), coreCatalog, [{ kind: 'material', itemIds: ['gold-dust-25'], quantity: 3 }], 'Arcane Lock', ids);
    expect(result.used).toEqual([{ itemId: 'gold-dust-25', quantity: 3 }]);
    expect(result.inventory!.entries.map(({ quantity, location }) => [quantity, location])).toEqual([[5, 'stored']]);
    expect(result.inventory!.log.map(({ kind, label, cp }) => [kind, label, cp])).toEqual([
      ['component', 'Used 2 Gold dust (25 gp) for Arcane Lock', 0], ['component', 'Used Gold dust (25 gp) for Arcane Lock', 0],
    ]);
  });
  it('casting anyway takes only what is carried', () => {
    const one = inventory([carriedSpec('gold-dust-25', 1)]);
    const need = [{ kind: 'material' as const, itemIds: ['gold-dust-25'], quantity: 3 }];
    expect(consumeComponents(one, coreCatalog, need, 'Arcane Lock', ids).used).toEqual([{ itemId: 'gold-dust-25', quantity: 1 }]);
    expect(missingList(coreCatalog, missingNeeds(one, need))).toBe('2 of 3 Gold dust (25 gp)');
    expect(missingList(coreCatalog, missingNeeds(inventory([]), need))).toBe('3 Gold dust (25 gp)');
  });
  it('returns used components as one carried stack', () => {
    const empty = inventory([]);
    const back = returnComponents(empty, coreCatalog, [{ itemId: 'gold-dust-25', quantity: 3 }], 'Arcane Lock', ids)!;
    expect(back.entries).toMatchObject([{ itemId: 'gold-dust-25', quantity: 3, location: 'carried' }]);
    expect(back.log.at(-1)).toMatchObject({ kind: 'component', label: 'Returned 3 Gold dust (25 gp) from Arcane Lock' });
    const merged = returnComponents(back, coreCatalog, [{ itemId: 'gold-dust-25', quantity: 1 }], 'Arcane Lock', ids)!;
    expect(merged.entries).toHaveLength(1);
    expect(merged.entries[0]!.quantity).toBe(4);
  });
  it('Undo refuses a component transaction', () => {
    const used = consumeComponents(inventory([carriedSpec('gold-dust-25')]), coreCatalog, needs('arcane-lock', 'wizard'), 'Arcane Lock', ids).inventory!;
    expect(undoLast(used, coreCatalog)).toEqual({ ok: false, message: 'Undo spell components on the At the table page.' });
  });
});

describe('component line', () => {
  it('uses, or reports what is missing', () => {
    expect(componentLine(coreCatalog, 'arcane-lock', 'wizard', inventory([carriedSpec('gold-dust-25')]))).toEqual({ text: 'Uses Gold dust (25 gp)', missing: false });
    expect(componentLine(coreCatalog, 'arcane-lock', 'wizard', inventory([]))).toEqual({ text: 'Missing Gold dust (25 gp)', missing: true });
    expect(componentLine(coreCatalog, 'magic-missile', 'wizard', inventory([]))).toBeUndefined();
  });
  it('names a missing holy symbol', () => {
    const have = inventory([carriedSpec('holy-water'), carriedSpec('silver-dust-25')]);
    expect(componentLine(coreCatalog, 'consecrate', 'cleric', have)).toEqual({ text: 'Missing a holy symbol', missing: true });
    expect(componentLine(coreCatalog, 'consecrate', 'cleric', inventory([...have.entries, carriedSpec('wooden-holy-symbol')])))
      .toEqual({ text: 'Uses Holy water (flask), Silver dust (25 gp) · Needs a holy symbol', missing: false });
  });
  it('shows scaling spells per label and checks in the sheet', () => {
    expect(componentLine(coreCatalog, 'animate-dead', 'cleric', inventory([]))).toEqual({
      text: 'Uses Onyx gem (25 gp) per Hit Die of the undead', missing: false,
    });
  });
});

describe('slot warning', () => {
  it('warns only when something needed is not carried', () => {
    expect(slotWarning(coreCatalog, 'arcane-lock', 'wizard', inventory([]))).toBe('Missing Gold dust (25 gp)');
    expect(slotWarning(coreCatalog, 'arcane-lock', 'wizard', inventory([carriedSpec('gold-dust-25')]))).toBeUndefined();
    expect(slotWarning(coreCatalog, 'magic-missile', 'wizard', inventory([]))).toBeUndefined();
    expect(slotWarning(coreCatalog, 'consecrate', 'cleric', inventory([carriedSpec('holy-water'), carriedSpec('silver-dust-25')]))).toBe('Missing a holy symbol');
    expect(slotWarning(coreCatalog, 'animate-dead', 'cleric', inventory([]))).toBeUndefined();
    expect(slotWarning(coreCatalog, 'arcane-lock', 'wizard', undefined)).toBe('Missing Gold dust (25 gp)');
  });
});

describe('crafting plan', () => {
  it('uses carried components for a wand and prices the rest', () => {
    const plan = craftComponents(coreCatalog, inventory([carriedSpec('gold-dust-25', 10)]), 'wand', 'wizard', 'arcane-lock');
    expect(plan).toEqual({ fromInventory: [{ itemId: 'gold-dust-25', quantity: 10 }], coinCp: 40 * 2500 });
  });
  it('is empty for a divine class with M/DF', () => {
    expect(craftComponents(coreCatalog, inventory([]), 'scroll', 'cleric', 'undeath-to-death')).toEqual({ fromInventory: [], coinCp: 0 });
  });
  it('uses the first variant and ignores per', () => {
    expect(craftComponents(coreCatalog, inventory([]), 'scroll', 'cleric', 'restoration').coinCp).toBe(10000);
    expect(craftComponents(coreCatalog, inventory([]), 'scroll', 'cleric', 'animate-dead').coinCp).toBe(0);
  });
});

describe('component status (R8)', () => {
  const status = (spell: string, cls: string, items: ReturnType<typeof carriedSpec>[] = []) =>
    componentStatus(coreCatalog, spell, cls, inventory(items));

  it('shows a carried material for bless water', () => {
    expect(status('bless-water', 'cleric', [carriedSpec('silver-dust-25', 2)])).toEqual([
      { kind: 'material', label: 'Silver dust (25 gp)', detail: '2 carried', needed: 1, have: 2, ok: true },
    ]);
  });

  it('shows a missing divine focus for consecrate, and carried once a holy symbol is in the pack', () => {
    const items = [carriedSpec('holy-water'), carriedSpec('silver-dust-25', 2)];
    expect(status('consecrate', 'cleric', items)).toEqual([
      { kind: 'material', label: 'Holy water (flask)', detail: '1 carried', needed: 1, have: 1, ok: true },
      { kind: 'material', label: 'Silver dust (25 gp)', detail: '2 carried', needed: 1, have: 2, ok: true },
      { kind: 'divine-focus', label: 'Holy symbol', detail: 'Not carried', needed: 1, have: 0, ok: false },
    ]);
    expect(status('consecrate', 'cleric', [...items, carriedSpec('wooden-holy-symbol')])[2]).toMatchObject({ detail: 'Carried', ok: true });
    expect(status('consecrate', 'druid')[2]).toMatchObject({ label: 'Holly and mistletoe', ok: false });
  });

  it('names the per Hit Die amount for animate dead', () => {
    expect(status('animate-dead', 'wizard')).toEqual([
      { kind: 'material', label: 'Onyx gem (25 gp)', detail: '1 per Hit Die of the undead · Not carried', needed: 1, have: 0, ok: false },
    ]);
  });

  it('lists every variant of restoration with its label', () => {
    const rows = status('restoration', 'wizard');
    expect(rows.map(({ label }) => label)).toEqual(['Standard (100 gp): Diamond dust (100 gp)', 'Permanent negative level (1,000 gp): Diamond dust (1,000 gp)']);
  });

  it('is empty for a spell without components', () => {
    expect(status('magic-missile', 'wizard')).toEqual([]);
  });
});
