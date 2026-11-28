import { expect, test } from 'vitest';
import { characterCatalog } from '../src/catalog/character-catalog';
import { evaluateCharacter } from '../src/engine/character';
import { useTableItem } from '../src/engine/item-use';
import { endEncounter, startEncounter, startTurn } from '../src/engine/session';
import { barbarian, carried, coreCatalog, inventory, withSession } from './seeds';

const ids = { key: 'new', id: 'use-1', at: '2026-11-28T12:00:00.000Z' };
const potion = (spellId: string, casterLevel: number) => ({ ...carried('potion'), spellId, casterLevel });

test('Antitoxin applies an alchemical bonus against poison without raising base Fortitude', () => {
  const choices = barbarian({ inventory: inventory([carried('antitoxin', 2)]) });
  const catalog = characterCatalog(coreCatalog, choices);
  const used = useTableItem(catalog, choices, 'e0', ids);
  expect(used).toMatchObject({
    ok: true, effectName: 'Antitoxin', inventory: { entries: [{ quantity: 1 }] },
    session: { effects: ['item-antitoxin'] },
  });
  if (!used.ok) throw new Error(used.message);
  const before = evaluateCharacter(catalog, choices);
  const after = evaluateCharacter(catalog, { ...choices, inventory: used.inventory, session: used.session });
  expect(after.stats.fort).toBe(before.stats.fort);
  expect(after.conditionals).toContainEqual({
    target: 'fort', vs: 'poison', value: 5, bonusType: 'alchemical', sources: ['Antitoxin'],
  });
});

test('Soothe Syrup and Wismuth Salix share the higher alchemical bonus on Fortitude', () => {
  const choices = withSession(barbarian(), { effects: ['item-soothe-syrup', 'item-wismuth-salix'] });
  const vs = 'effects that cause nausea or sickness';
  expect(evaluateCharacter(coreCatalog, choices).conditionals.filter((entry) => entry.vs === vs))
    .toEqual(expect.arrayContaining(['fort', 'ref', 'will'].map((target) =>
      expect.objectContaining({ target, value: 5, bonusType: 'alchemical' }),
    )));
});

test('a CL 5 Potion of Haste is spent and counts down from the first turn, pausing between encounters', () => {
  const choices = barbarian({ inventory: inventory([potion('haste', 5)]) });
  const catalog = characterCatalog(coreCatalog, choices);
  const used = useTableItem(catalog, choices, 'e0', ids);
  expect(used).toMatchObject({
    ok: true, effectName: 'Haste', inventory: { entries: [] }, session: { effects: ['haste'], rounds: { haste: 5 } },
  });
  if (!used.ok || !used.session) throw new Error('Expected Haste');
  const before = evaluateCharacter(catalog, choices);
  const active = { ...choices, inventory: used.inventory, session: used.session };
  expect(evaluateCharacter(catalog, active).stats.ref).toBe(before.stats.ref! + 1);
  const encounter = { ...active, session: startEncounter(active.session) };
  expect(encounter.session.rounds).toEqual({ haste: 5 });
  const firstTurn = startTurn(catalog, encounter, { features: [] }).choices;
  expect(firstTurn.session?.rounds).toEqual({ haste: 4 });
  const ended = endEncounter(catalog, firstTurn, {}).choices;
  expect(ended.session?.rounds).toEqual({ haste: 4 });
  let current = { ...ended, session: startEncounter(ended.session!) };
  for (let turn = 0; turn < 4; turn++) {
    const next = startTurn(catalog, current, { features: [] }).choices;
    current = { ...next, session: next.session! };
  }
  expect(current.session.effects).not.toContain('haste');
  expect(evaluateCharacter(catalog, current).stats.ref).toBe(before.stats.ref);
});

test.each([
  ['absent', carried('potion')],
  ['unknown spell', potion('missing-spell', 5)],
  ['non-potion spell', potion('magic-missile', 5)],
  ['invalid caster level', potion('haste', 21)],
  ['fractional caster level', potion('haste', 3.5)],
  ['cursed', { ...potion('haste', 5), cursed: true as const }],
  ['healing', potion('cure-light-wounds', 1)],
  ['ordinary consumable', carried('torch')],
  ['scroll', { ...potion('haste', 5), itemId: 'scroll' }],
])('spends %s through the inventory-only flow', (_label, item) => {
  const choices = withSession(barbarian({ inventory: inventory([item]) }), { damage: 7 });
  const used = useTableItem(coreCatalog, choices, 'e0', ids);
  expect(used).toMatchObject({ ok: true, inventory: { entries: [], log: [{ kind: 'use' }] } });
  expect(used).not.toHaveProperty('session');
  expect(used).not.toHaveProperty('effectName');
  expect(used.ok && used.inventory.log[0]).not.toHaveProperty('tableEffect');
  expect(choices.session?.damage).toBe(7);
});

test.each([[undefined, 5], [2, 5], [8, 8]])('refreshes Haste from %s rounds to %s with one active effect', (before, after) => {
  const choices = withSession(barbarian({ inventory: inventory([potion('haste', 5)]) }), {
    effects: ['haste'], rounds: before === undefined ? {} : { haste: before },
  });
  expect(useTableItem(coreCatalog, choices, 'e0', ids)).toMatchObject({
    ok: true, inventory: { entries: [], log: [{ tableEffect: true }] },
    session: { effects: ['haste'], rounds: { haste: after } },
  });
});

test('a remedy preserves a manually assigned round count when used again', () => {
  const choices = withSession(barbarian({ inventory: inventory([carried('antitoxin', 2)]) }), {
    effects: ['item-antitoxin'], rounds: { 'item-antitoxin': 3 },
  });
  expect(useTableItem(coreCatalog, choices, 'e0', ids)).toMatchObject({
    ok: true, inventory: { entries: [{ quantity: 1 }] },
    session: { effects: ['item-antitoxin'], rounds: { 'item-antitoxin': 3 } },
  });
});

test('turn tracking off keeps Haste active without a new countdown', () => {
  const choices = barbarian({ trackTurns: false, inventory: inventory([potion('haste', 5)]) });
  const used = useTableItem(coreCatalog, choices, 'e0', ids);
  expect(used).toMatchObject({ ok: true, session: { effects: ['haste'] } });
  expect(used.ok && used.session?.rounds?.haste).toBeUndefined();
});

test('tracked charges spend through the inventory engine and a failed use leaves choices untouched', () => {
  const catalog = { ...coreCatalog, items: coreCatalog.items.map((item) => item.id === 'healers-kit'
    ? { ...item, onUse: { condition: 'item-antitoxin', rounds: 2 } }
    : item) };
  const choices = barbarian({ inventory: inventory([{ ...carried('healers-kit'), usesLeft: 1, usesTotal: 10 }]) });
  const used = useTableItem(catalog, choices, 'e0', ids);
  expect(used).toMatchObject({
    ok: true, inventory: { entries: [{ quantity: 1, usesLeft: 0 }] },
    session: { effects: ['item-antitoxin'], rounds: { 'item-antitoxin': 2 } },
  });
  if (!used.ok) throw new Error(used.message);
  const exhausted = { ...choices, inventory: used.inventory, session: used.session };
  const before = structuredClone(exhausted);
  expect(useTableItem(catalog, exhausted, 'e0', ids)).toEqual({ ok: false, message: 'No uses left.' });
  expect(useTableItem(catalog, exhausted, 'missing', ids)).toMatchObject({ ok: false });
  expect(exhausted).toEqual(before);
});

test('disabled sources suppress remedy effects and unavailable items cannot be spent', () => {
  const choices = withSession(barbarian({ disabledSources: ['ue'], inventory: inventory([carried('antiplague')]) }), {
    effects: ['item-antiplague'],
  });
  const catalog = characterCatalog(coreCatalog, choices);
  expect(useTableItem(catalog, choices, 'e0', ids)).toMatchObject({ ok: false });
  expect(evaluateCharacter(catalog, choices).conditionals.some(({ vs }) => vs === 'disease')).toBe(false);

  const filtered = { ...catalog, spells: catalog.spells.filter(({ id }) => id !== 'haste') };
  const withPotion = { ...choices, inventory: inventory([potion('haste', 5)]) };
  expect(useTableItem(filtered, withPotion, 'e0', ids)).not.toHaveProperty('session');
});
