import { readFileSync } from 'node:fs';
import { activate, activationRows, switchForm } from '../src/engine/activation';
import { casterClasses } from '../src/engine/staves';
import { evaluateCharacter } from '../src/engine/character';
import { acquire } from '../src/engine/inventory';
import { inventoryEffects } from '../src/engine/equipment';
import { customPrice, isCustomizable } from '../src/engine/customization';
import { barbarian, carried, entry, inventory, worn } from './seeds';
import { expect, test } from 'vitest';
import { coreCatalog } from '../src/catalog/core';
import { characterCatalog } from '../src/catalog/character-catalog';

test('lists Staff of Fire with Core ownership and a UE reprint', () => {
  expect(coreCatalog.items.filter(({ id }) => id === 'staff-of-fire')).toMatchObject([
    { name: 'Staff of Fire', price: 1_895_000, weight: 5 },
  ]);
  expect(coreCatalog.sourceIdByKind.items['staff-of-fire']).toBe('core');
  expect(coreCatalog.reprintedIn.items?.['staff-of-fire']).toEqual(['ue']);
});

test('preserves APG staff identity and price when only its reprint is enabled', () => {
  const enabled = characterCatalog(coreCatalog, { disabledSources: ['apg'] });
  expect(enabled.items.filter(({ id }) => id === 'staff-of-toxins')).toMatchObject([{ price: 3_420_000 }]);
  expect(enabled.sourceByKind.items['staff-of-toxins']).toBe('Pathfinder RPG Ultimate Equipment');
  const off = characterCatalog(coreCatalog, { disabledSources: ['apg', 'ue'] });
  expect(off.items.some(({ id }) => id === 'staff-of-toxins')).toBe(false);
  expect(off.turnedOff['items:staff-of-toxins']).toBeDefined();
});

test('all ledger staff spells retain their listed levels, costs and owners', () => {
  const groups = JSON.parse(readFileSync(new URL('./fixtures/staff-ledger.json', import.meta.url), 'utf8')) as Record<string, {
    id: string; price: number; weight: number; cl: number; powers: { id: string; level: number; charges: number }[];
  }[]>;
  expect(Object.values(groups).flat()).toHaveLength(77);
  for (const [owner, rows] of Object.entries(groups)) for (const row of rows) {
    const entries = coreCatalog.items.filter(({ id }) => id === row.id);
    expect(entries).toHaveLength(1);
    const item = entries[0]!;
    expect(item).toMatchObject({ price: row.price, weight: row.weight, activationResources: { charges: { capacity: 10 } } });
    expect(coreCatalog.sourceIdByKind.items[row.id]).toBe(owner);
    expect(coreCatalog.reprintedIn.items?.[row.id]).toEqual(owner === 'ue' ? undefined : ['ue']);
    expect(item.activations?.filter(({ spell }) => spell).map(({ id, spell, spend }) => ({ id, level: spell?.level, charges: spend?.amount ?? 0 })))
      .toEqual(row.powers.map(({ id, level, charges }) => ({ id, level, charges })));
    expect(item.activations?.filter(({ spell }) => spell).every(({ spell }) => spell?.casterLevel === row.cl)).toBe(true);
  }
});

const ids = { key: 'new', id: 'txn', at: '2026-12-02T00:00:00Z' };
const must = <T extends { ok: boolean }>(result: T): Extract<T, { ok: true }> => {
  if (!result.ok) throw new Error(JSON.stringify(result));
  return result as Extract<T, { ok: true }>;
};
const staffChoice = (id: string, grip?: 'two-handed') => barbarian({ inventory: inventory([worn(id, grip)]) });

test('Wizard 9 casts Staff of Fire at CL 9 and starts a nine-round concentration tail', () => {
  const choices = barbarian({ classId: 'wizard', baseScores: { str: 10, dex: 10, con: 10, int: 16, wis: 10, cha: 10 },
    picks: { 'human-adjustment': ['racial-int'] }, advancement: Array.from({ length: 8 }, () => entry('wizard')),
    inventory: inventory([worn('staff-of-fire')]) });
  const rows = activationRows(coreCatalog, choices, casterClasses(evaluateCharacter(coreCatalog, choices)));
  expect(rows.find(({ power }) => power === 'fireball')?.casting).toMatchObject({ casterLevel: 9, dc: 17, listed: true });
  expect(rows.some(({ recovery }) => recovery?.label === 'Recharge Staff of Fire · 4th-level spell or slot')).toBe(true);
  const cast = must(activate(coreCatalog, choices, { entryKey: 'e0', power: 'wall-of-fire', eventKey: 'wall', casterLevel: 9 }, ids)).choices;
  expect(cast.inventory?.entries[0]?.activationState?.balances).toEqual({ charges: 7 });
  expect(cast.session?.itemActivations).toMatchObject([{ concentrating: true, tail: 9 }]);
  const cure = activationRows(coreCatalog, staffChoice('staff-of-healing')).find(({ power }) => power === 'cure-serious-wounds');
  expect(cure?.casting).toMatchObject({ casterLevel: 8, listed: false, level: 3 });
});

test('spent charge timers and metamagic charge surcharges use the staff balance', () => {
  const curse = staffChoice('staff-of-curses', 'two-handed');
  curse.inventory!.entries[0]!.activationState = { balances: { charges: 1 } };
  const cast = must(activate(coreCatalog, curse, { entryKey: 'e0', power: 'curse', eventKey: 'curse' }, ids)).choices;
  expect(cast.inventory?.entries[0]?.activationState?.balances).toEqual({ charges: 0 });
  expect(cast.session?.itemActivations ?? []).toEqual([]);
  const master = staffChoice('staff-of-the-master', 'two-handed');
  const used = must(activate(coreCatalog, master, { entryKey: 'e0', power: 'metamagic', eventKey: 'meta', outcome: 'plus-4' }, ids)).choices;
  expect(used.inventory?.entries[0]?.activationState?.balances).toEqual({ charges: 6 });
});

test('fixed staves use their catalog price and keep their weapon magic', () => {
  const item = coreCatalog.items.find(({ id }) => id === 'staff-of-the-master');
  expect(isCustomizable(item)).toBe(false);
  const purchase = { itemId: 'staff-of-the-master', quantity: 1, size: 'medium' as const };
  const bought = must(acquire(inventory([], 10_000_000), coreCatalog, purchase, ids)).inventory;
  expect(bought.coins).toBe(7_000_000);
  expect(bought.entries[0]).toMatchObject({ enhancement: 1, second: { enhancement: 1 } });
  expect(customPrice(coreCatalog, bought.entries[0]!)).toBe(3_000_000);
  expect(acquire(inventory([], 10_000_000), coreCatalog, { ...purchase, custom: { enhancement: 2 } }, ids)).toMatchObject({ ok: false });
});

test('Avenger changes form on the same entry and refuses with an occupied hand', () => {
  const staff = staffChoice('staff-of-the-avenger');
  staff.inventory!.entries[0]!.activationState = { balances: { charges: 4 } };
  const lance = must(switchForm(coreCatalog, staff, 'e0', 'lance')).choices;
  expect(lance.inventory?.entries[0]).toMatchObject({ key: 'e0', form: 'lance', grip: 'two-handed', activationState: { balances: { charges: 4 } } });
  expect(must(switchForm(coreCatalog, lance, 'e0')).choices.inventory).toEqual(staff.inventory);
  expect(switchForm(coreCatalog, barbarian({ inventory: inventory([worn('staff-of-the-avenger'), worn('heavy-wooden-shield')]) }), 'e0', 'lance'))
    .toMatchObject({ ok: false, message: 'Free your other hand first.' });
});

test('held staff effects require equipment but Mithral Might works while carried', () => {
  expect(inventoryEffects(inventory([carried('staff-of-travel')]), coreCatalog)).toEqual([]);
  expect(inventoryEffects(inventory([worn('staff-of-travel')]), coreCatalog)).toMatchObject([{ effect: { stat: 'speed', value: 10 } }]);
  expect(inventoryEffects(inventory([carried('staff-of-mithral-might')]), coreCatalog)).toMatchObject([{ effect: { ability: 'int', value: 2 } }]);
  const belted = inventory([{ ...worn('staff-of-travel'), worn: 'belt' }]);
  expect(inventoryEffects(belted, coreCatalog)).toEqual([]);
  expect(activate(coreCatalog, barbarian({ inventory: belted }), { entryKey: 'e0', power: 'fly', eventKey: 'fly' }, ids))
    .toMatchObject({ ok: false, message: 'Hold Staff of Travel first.' });
});

test('Staff of Healing uses the listing Cleric ability over a higher-level Wizard', () => {
  const choices = barbarian({ classId: 'cleric', baseScores: { str: 10, dex: 10, con: 10, int: 18, wis: 16, cha: 10 },
    advancement: [...Array.from({ length: 4 }, () => entry('cleric')), ...Array.from({ length: 7 }, () => entry('wizard'))],
    inventory: inventory([worn('staff-of-healing')]) });
  const rows = activationRows(coreCatalog, choices, casterClasses(evaluateCharacter(coreCatalog, choices)));
  expect(rows.find(({ power }) => power === 'cure-serious-wounds')?.casting).toMatchObject({ casterLevel: 8, dc: 16, listed: true });
});

test('snapping a full staff consumes it while preserving the gate reminder', () => {
  const choices = staffChoice('staff-of-the-planes');
  const result = must(activate(coreCatalog, choices, { entryKey: 'e0', power: 'snap', eventKey: 'snap' }, ids)).choices;
  expect(result.inventory?.entries).toEqual([]);
  expect(result.inventory?.log.at(-1)).toMatchObject({ kind: 'use', tableEffect: true });
  expect(result.session?.itemActivations).toMatchObject([{ label: 'Planar gate', rounds: 10 }]);
});
