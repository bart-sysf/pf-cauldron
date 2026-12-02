import { readFileSync } from 'node:fs';
import { characterCatalog } from '../src/catalog/character-catalog';
import { activate, activationRows, restore, switchForm } from '../src/engine/activation';
import { evaluateCharacter, type CharacterChoices } from '../src/engine/character';
import { acquire, equip } from '../src/engine/inventory';
import { rest } from '../src/engine/session';
import { barbarian, inventory, worn } from './seeds';
import { expect, test } from 'vitest';
import { coreCatalog } from '../src/catalog/core';

test('lists Rod of Thunder and Lightning with Core ownership and a UE reprint', () => {
  const id = 'rod-of-thunder-and-lightning';
  expect(coreCatalog.items.filter((item) => item.id === id)).toMatchObject([{ price: 3_300_000, weight: 5 }]);
  expect(coreCatalog.sourceIdByKind.items[id]).toBe('core');
  expect(coreCatalog.reprintedIn.items?.[id]).toEqual(['ue']);
});

test('all 40 rods keep their ledger prices, powers and reset rules', () => {
  const groups = JSON.parse(readFileSync(new URL('./fixtures/ordinary-rods.json', import.meta.url), 'utf8')) as Record<string, {
    id: string; price: number; weight: number; resources: unknown; powers: string[];
  }[]>;
  expect(Object.values(groups).flat()).toHaveLength(40);
  for (const [source, rows] of Object.entries(groups)) for (const row of rows) {
    const entries = coreCatalog.items.filter(({ id }) => id === row.id);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ price: row.price, weight: row.weight });
    expect(entries[0]!.activationResources ?? {}).toEqual(row.resources);
    expect(entries[0]!.activations?.map(({ id }) => id) ?? []).toEqual(row.powers);
    expect(coreCatalog.sourceIdByKind.items[row.id]).toBe(source);
    expect(coreCatalog.reprintedIn.items?.[row.id]).toEqual(source === 'core' ? ['ue'] : undefined);
  }
  const noUE = characterCatalog(coreCatalog, { disabledSources: ['ue'] });
  expect(noUE.sourceByKind.items['rod-of-thunder-and-lightning']).toBe('Pathfinder RPG Core Rulebook');
  expect(noUE.turnedOff['items:rod-of-dwarven-might']).toBeDefined();
});

const must = <T extends { ok: boolean }>(result: T): Extract<T, { ok: true }> => {
  if (!result.ok) throw new Error(JSON.stringify(result));
  return result as Extract<T, { ok: true }>;
};
const ids = (key: string) => ({ key, id: key, at: '2026-12-02T00:00:00Z' });
const withRod = (id: string, grip?: 'main') => barbarian({ inventory: inventory([worn(id, grip)]) });
const run = (choices: CharacterChoices, power: string, eventKey: string, outcome?: string, roll?: number) =>
  activate(coreCatalog, choices, { entryKey: 'e0', power, eventKey, outcome, roll }, ids(eventKey));

test('Thunderclap accepts a reported 7 and refuses 13 without spending a use', () => {
  const initial = withRod('rod-of-thunder-and-lightning', 'main');
  expect(run(initial, 'thunderclap', 'bad', 'deafened', 13)).toMatchObject({ ok: false, message: 'Enter a result from 2 to 12.' });
  const cast = must(run(initial, 'thunderclap', 'ok', 'deafened', 7)).choices;
  expect(cast.session?.itemActivations).toMatchObject([{ label: 'Thunderclap: deafened', rounds: 7 }]);
  expect(run(cast, 'thunderclap', 'again', 'resisted')).toMatchObject({ ok: false });
  expect(run(rest(coreCatalog, cast, 0), 'thunderclap', 'rested', 'resisted')).toMatchObject({ ok: true });
  const weekly = must(run(initial, 'thunder-and-lightning', 'week', 'resisted')).choices;
  const rested = rest(coreCatalog, weekly, 0);
  expect(run(rested, 'thunder-and-lightning', 'again', 'resisted')).toMatchObject({ ok: false });
  const recovered = must(restore(coreCatalog, rested, 'e0', undefined, 'thunder-and-lightning-uses')).choices;
  expect(run(recovered, 'thunder-and-lightning', 'recovered', 'resisted')).toMatchObject({ ok: true });
});

test('Rulership spends minutes and Flame Extinguishing spends the selected price', () => {
  const rule = must(run(withRod('rod-of-rulership'), 'rule', 'ten', 'ten')).choices;
  expect(rule.inventory?.entries[0]?.activationState?.balances).toEqual({ minutes: 490 });
  expect(rule.session?.itemActivations).toMatchObject([{ label: 'Rulership', rounds: 100 }]);
  rule.inventory!.entries[0]!.activationState!.balances!.minutes = 9;
  expect(run(rule, 'rule', 'over', 'ten')).toMatchObject({ ok: false, message: 'Rod of rulership has 9 minutes left.' });
  const small = must(run(withRod('rod-of-flame-extinguishing'), 'extinguish', 'small', 'small')).choices;
  expect(small.inventory?.entries[0]?.activationState?.balances).toBeUndefined();
  const large = must(run(small, 'extinguish', 'creature', 'fire-creature')).choices;
  expect(large.inventory?.entries[0]?.activationState?.balances).toEqual({ charges: 7 });
});

test('Aboleth spends a swim round and Wonder creates only the chosen reminder', () => {
  const swim = must(run(withRod('rod-of-the-aboleth', 'main'), 'swim', 'swim')).choices;
  expect(swim.inventory?.entries[0]?.activationState?.balances).toEqual({ 'swim-rounds': 9 });
  expect(swim.session?.itemActivations).toMatchObject([{ pool: 'swim-rounds', sheet: [{ label: 'Swim', value: 60 }] }]);
  const rod = withRod('rod-of-wonder');
  expect(activationRows(coreCatalog, rod)[0]?.outcomes).toHaveLength(22);
  expect(must(run(rod, 'wonder', 'slow', 'd01-05')).choices.session?.itemActivations).toMatchObject([{ label: 'Slow', rounds: 10 }]);
  expect(must(run(rod, 'wonder', 'fireball', 'd70-79')).choices.session?.itemActivations ?? []).toEqual([]);
});

test('weapon forms retain the entry and use the form grip and bonus', () => {
  const lordly = withRod('rod-of-lordly-might', 'main');
  lordly.inventory!.entries[0]!.enhancement = 2;
  const line = (choices: CharacterChoices) => evaluateCharacter(coreCatalog, choices).equipment.weapons.find(({ key }) => key === 'e0');
  const axe = must(switchForm(coreCatalog, lordly, 'e0', 'battleaxe')).choices;
  expect(axe.inventory?.entries[0]).toMatchObject({ key: 'e0', form: 'battleaxe', grip: 'main' });
  expect(line(axe)?.damageBonus).toBe(7);
  expect(line(lordly)?.damageBonus).toBe(5);
  expect(must(switchForm(coreCatalog, axe, 'e0')).choices.inventory).toEqual(lordly.inventory);
  const spear = must(switchForm(coreCatalog, lordly, 'e0', 'long-spear')).choices;
  expect(must(switchForm(coreCatalog, spear, 'e0', 'battleaxe')).choices.inventory?.entries[0]?.grip).toBe('two-handed');
  const dwarven = withRod('rod-of-dwarven-might', 'main');
  const crossbow = must(switchForm(coreCatalog, dwarven, 'e0', 'heavy-crossbow')).choices;
  expect(crossbow.inventory?.entries[0]).toMatchObject({ grip: 'two-handed' });
  expect(line(crossbow)).toMatchObject({ kind: 'ranged', damageBonus: 2 });
  const flail = must(switchForm(coreCatalog, withRod('rod-of-flailing'), 'e0', 'dire-flail')).choices;
  expect(line(flail)).toMatchObject({ grip: 'two-handed', damage: '1d8+7/1d8+7' });
  const shield = barbarian({ inventory: inventory([worn('rod-of-flailing'), worn('heavy-wooden-shield')]) });
  expect(switchForm(coreCatalog, shield, 'e0', 'dire-flail')).toMatchObject({ ok: false, message: 'Free your other hand first.' });
  expect(switchForm(coreCatalog, lordly, 'e0', 'missing')).toMatchObject({ ok: false });
  expect(line(withRod('rod-of-withering', 'main'))).toMatchObject({ dice: '—', damageBonus: 0, notes: expect.arrayContaining(['No hit point damage']) });
});

test.each(['rod-of-absorption', 'rod-of-balance', 'rod-of-escape'])('%s can be bought and held without a tracked power', (id) => {
  const acquired = must(acquire(inventory([], 10_000_000), coreCatalog, { itemId: id, quantity: 1, size: 'medium' }, ids(id))).inventory;
  expect(must(equip(acquired, coreCatalog, id)).inventory.entries).toMatchObject([{ itemId: id, location: 'equipped' }]);
});
