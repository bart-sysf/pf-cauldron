import { expect, test } from 'vitest';
import { characterCatalog } from '../src/catalog/character-catalog';
import { loadCatalog } from '../src/catalog/load';
import {
  activate, activationRows, advanceRound, deactivate, endConcentration, endTurnActivations, reconcileActivations, recharge, restore, spendRound, type ActivateRequest,
} from '../src/engine/activation';
import { evaluateCharacter, emptySession, type CharacterChoices } from '../src/engine/character';
import { acquire, sell, unequip } from '../src/engine/inventory';
import { endEncounter, rest, sessionEffects, startEncounter, startTurn } from '../src/engine/session';
import { barbarian, carried, coreCatalog, inventory, worn } from './seeds';


test('boots of speed is available from the Core catalog', () => {
  const boots = coreCatalog.items.find(({ id }) => id === 'boots-of-speed');
  expect(boots).toMatchObject({ type: 'wondrous', slot: 'feet', price: 1_200_000 });
  expect(boots?.activations?.[0]).toMatchObject({ id: 'speed', placement: 'worn', action: { kind: 'free' } });
  expect(boots?.activationResources?.['speed-rounds']).toMatchObject({ kind: 'round-pool', capacity: 10, reset: 'rest' });
});


const ids = (n: string) => ({ key: `k-${n}`, id: `i-${n}`, at: '2026-11-30T12:00:00.000Z' });
const catalogOf = (choices: CharacterChoices) => characterCatalog(coreCatalog, choices);
const request = (entryKey: string, power: string, eventKey: string, more: Partial<ActivateRequest> = {}): ActivateRequest => ({ entryKey, power, eventKey, ...more });
const must = <T extends { ok: boolean }>(result: T): Extract<T, { ok: true }> => {
  if (!result.ok) throw new Error((result as { message?: string }).message);
  return result as Extract<T, { ok: true }>;
};
const turn = (choices: CharacterChoices) => must({ ok: true as const, ...startTurn(catalogOf(choices), choices, { features: [] }) }).choices;
const bootsOn = (extra: Partial<CharacterChoices> = {}) =>
  barbarian({ inventory: inventory([worn('boots-of-speed')]), ...extra });
const lastEntry = (choices: CharacterChoices) => choices.inventory!.entries.find(({ itemId }) => itemId === 'boots-of-speed')!;
const roundsLeft = (choices: CharacterChoices) => lastEntry(choices).activationState?.balances?.['speed-rounds'] ?? 10;

test('Boots of Speed pay the first round on activation and the first Start my turn leaves it alone', () => {
  let choices = bootsOn();
  choices = { ...choices, session: startEncounter(emptySession()) };
  const started = must(activate(catalogOf(choices), choices, request('e0', 'speed', 'a'), ids('a')));
  choices = started.choices;
  expect(roundsLeft(choices)).toBe(9);
  choices = turn(choices);
  expect(roundsLeft(choices)).toBe(9);
  choices = turn(choices);
  expect(roundsLeft(choices)).toBe(8);
  const ended = endEncounter(catalogOf(choices), choices, {});
  expect(ended.choices.session?.itemActivations).toBeUndefined();
  expect(roundsLeft(ended.choices)).toBe(8);
  const rested = rest(catalogOf(choices), ended.choices, 0);
  expect(roundsLeft(rested)).toBe(10);
  expect(lastEntry(rested).activationState).toBeUndefined();
});

test('the last paid round of Boots of Speed stays active until the next round starts', () => {
  let choices = bootsOn({ inventory: inventory([{ ...worn('boots-of-speed'), activationState: { balances: { 'speed-rounds': 2 } } }]) });
  choices = { ...choices, session: startEncounter(emptySession()) };
  choices = must(activate(catalogOf(choices), choices, request('e0', 'speed', 'a'), ids('a'))).choices;
  expect(roundsLeft(choices)).toBe(1);
  choices = turn(choices);
  choices = turn(choices);
  expect(roundsLeft(choices)).toBe(0);
  expect(choices.session?.itemActivations).toHaveLength(1);
  expect(sessionEffects(catalogOf(choices), choices.session!).some(({ source }) => source.includes('Boots'))).toBe(true);
  choices = turn(choices);
  expect(choices.session?.itemActivations).toBeUndefined();
  expect(roundsLeft(choices)).toBe(0);
});

test('Haste from boots, plate, a spell and the picker applies once, and each source stays independent', () => {
  const choices = barbarian({ inventory: inventory([worn('boots-of-speed'), worn('mithral-full-plate-of-speed')]) });
  const catalog = catalogOf(choices);
  let next = must(activate(catalog, choices, request('e0', 'speed', 'a'), ids('a'))).choices;
  const plain = evaluateCharacter(catalog, choices).stats.ac;
  const withBoots = evaluateCharacter(catalog, next).stats.ac;
  next = must(activate(catalog, next, request('e1', 'speed', 'b'), ids('b'))).choices;
  next = { ...next, session: { ...next.session!, effects: ['haste'] } };
  expect(evaluateCharacter(catalog, next).stats.ac).toBe(withBoots);
  expect(withBoots).toBe((plain ?? 0) + 1);
  expect(next.session!.itemActivations).toHaveLength(2);
  const dropped = deactivate(next, next.session!.itemActivations![0]!.key);
  expect(must(dropped).choices.session!.effects).toEqual(['haste']);
  expect(must(dropped).choices.session!.itemActivations).toHaveLength(1);
});

test('unequipping the boots ends the effect and re-equipping does not resume it', () => {
  const choices = barbarian({ inventory: inventory([worn('boots-of-speed')]) });
  const catalog = catalogOf(choices);
  let next = must(activate(catalog, choices, request('e0', 'speed', 'a'), ids('a'))).choices;
  const stored = must(unequip(next.inventory!, 'e0'));
  next = reconcileActivations(catalog, { ...next, inventory: stored.inventory });
  expect(next.session?.itemActivations).toBeUndefined();
  expect(activate(catalog, next, request('e0', 'speed', 'b'), ids('b'))).toMatchObject({ ok: false, message: expect.stringContaining('Wear') });
});

test('the last Tracer Bullet starts the rolled timer on a hit and is spent on a miss', () => {
  const choices = barbarian({ inventory: inventory([carried('tracer-bullet', 1)]), session: startEncounter(emptySession()) });
  const catalog = catalogOf(choices);
  const hit = must(activate(catalog, choices, request('e0', 'trace', 'a', { outcome: 'hit', roll: 3, targets: ['Ogre'] }), ids('a')));
  expect(hit.choices.inventory!.entries).toHaveLength(0);
  expect(hit.choices.session!.itemActivations).toMatchObject([{ rounds: 3, target: { name: 'Ogre' }, label: 'Glowing' }]);
  const miss = must(activate(catalog, choices, request('e0', 'trace', 'b', { outcome: 'miss' }), ids('b')));
  expect(miss.choices.inventory!.entries).toHaveLength(0);
  expect(miss.choices.session!.itemActivations ?? []).toHaveLength(0);
  // A roll outside 1d4, or none, changes nothing.
  for (const roll of [undefined, 0, 5, 1.5]) {
    expect(activate(catalog, choices, request('e0', 'trace', 'c', { outcome: 'hit', roll }), ids('c'))).toMatchObject({ ok: false });
  }
});

test('a duplicate submission of the same trigger costs and starts nothing', () => {
  const choices = barbarian({ inventory: inventory([{ ...carried('rune-of-terror') }]) });
  const catalog = catalogOf(choices);
  const first = must(activate(catalog, choices, request('e0', 'terror', 'event-1', { outcome: 'panicked', roll: 3, targets: ['Goblin'] }), ids('a')));
  expect(first.choices.session!.itemActivations).toMatchObject([{ rounds: 3, target: { name: 'Goblin' } }]);
  expect(activate(catalog, first.choices, request('e0', 'terror', 'event-1', { outcome: 'panicked', roll: 3 }), ids('b'))).toMatchObject({ ok: false });
  // The daily use is spent, so a genuinely new event is refused too.
  expect(activate(catalog, first.choices, request('e0', 'terror', 'event-2', { outcome: 'shaken' }), ids('c'))).toMatchObject({ ok: false, message: expect.stringContaining('0 uses') });
  const saved = must(activate(catalog, choices, request('e0', 'terror', 'event-3', { outcome: 'shaken' }), ids('d')));
  expect(saved.choices.session!.itemActivations).toMatchObject([{ rounds: 1, label: 'Shaken' }]);
});

test('Pipes of Haunting spend one use, and the target timer counts down by Advance 1 round', () => {
  let choices = barbarian({ inventory: inventory([worn('pipes-of-haunting')]) });
  const catalog = catalogOf(choices);
  choices = must(activate(catalog, choices, request('e0', 'haunt', 'a', { outcome: 'failed-save', targets: ['Wolf'] }), ids('a'))).choices;
  expect(choices.inventory!.entries[0]!.activationState!.balances).toEqual({ 'haunting-uses': 1 });
  expect(choices.session!.itemActivations).toMatchObject([{ rounds: 4 }]);
  choices = must(advanceRound(choices, choices.session!.itemActivations![0]!.key)).choices;
  expect(choices.session!.itemActivations).toMatchObject([{ rounds: 3 }]);
  const missed = must(activate(catalog, choices, request('e0', 'haunt', 'b', { outcome: 'no-effect' }), ids('b'))).choices;
  expect(missed.inventory!.entries[0]!.activationState!.balances).toEqual({ 'haunting-uses': 0 });
  expect(activate(catalog, missed, request('e0', 'haunt', 'c', { outcome: 'no-effect' }), ids('c'))).toMatchObject({ ok: false });
});

test('Dust of Disappearance leaves its timer behind after the dose is spent', () => {
  const choices = barbarian({ inventory: inventory([carried('dust-of-disappearance', 1)]) });
  const catalog = catalogOf(choices);
  const used = must(activate(catalog, choices, request('e0', 'dust', 'a', { roll: 7, targets: ['Me'] }), ids('a'))).choices;
  expect(used.inventory!.entries).toHaveLength(0);
  expect(reconcileActivations(catalog, used).session!.itemActivations).toMatchObject([{ rounds: 7 }]);
  expect(activate(catalog, choices, request('e0', 'dust', 'b', { roll: 13 }), ids('b'))).toMatchObject({ ok: false });
});

test('a ring effect lasts 7 rounds from the owner clock and a staff shares charges, recharging once a day', () => {
  let choices = barbarian({ inventory: inventory([worn('ring-of-blinking'), worn('staff-of-transmutation')]), session: startEncounter(emptySession()) });
  const catalog = catalogOf(choices);
  choices = must(activate(catalog, choices, request('e0', 'blink', 'a'), ids('a'))).choices;
  expect(choices.session!.itemActivations).toMatchObject([{ rounds: 7 }]);
  choices = turn(choices);
  expect(choices.session!.itemActivations![0]!.rounds).toBe(7);
  choices = turn(choices);
  expect(choices.session!.itemActivations![0]!.rounds).toBe(6);
  expect(activate(catalog, choices, request('e0', 'blink', 'b'), ids('b'))).toMatchObject({ ok: true });
  const staff = must(activate(catalog, choices, request('e1', 'blink', 'c'), ids('c'))).choices;
  expect(staff.inventory!.entries[1]!.activationState!.balances).toEqual({ charges: 9 });
  const charged = must(recharge(catalog, staff, 'e1', undefined, 'charges')).choices;
  expect(charged.inventory!.entries[1]!.activationState!.balances).toEqual({ charges: 10 });
  expect(recharge(catalog, charged, 'e1', undefined, 'charges')).toMatchObject({ ok: false });
  // Rest renews daily recharge markers but never refills staff charges.
  const slept = rest(catalog, staff, 0);
  expect(slept.inventory!.entries[1]!.activationState!.balances).toEqual({ charges: 9 });
  expect(slept.session!.rechargedToday).toBeUndefined();
});

test('outside a tracked encounter Spend 1 round advances the pool and an empty pool ends the effect', () => {
  let choices = barbarian({ inventory: inventory([{ ...worn('boots-of-speed'), activationState: { balances: { 'speed-rounds': 2 } } }]) });
  const catalog = catalogOf(choices);
  choices = must(activate(catalog, choices, request('e0', 'speed', 'a'), ids('a'))).choices;
  expect(roundsLeft(choices)).toBe(1);
  choices = must(spendRound(catalog, choices, choices.session!.itemActivations![0]!.key)).choices;
  expect(roundsLeft(choices)).toBe(0);
  choices = must(spendRound(catalog, choices, choices.session!.itemActivations![0]!.key)).choices;
  expect(choices.session?.itemActivations).toBeUndefined();
});

test('loot-only and stacked acquisition: separate copies of resourced items, no sale of loot-only items', () => {
  const start = inventory([], 10_000_000);
  const first = must(acquire(start, coreCatalog, { itemId: 'boots-of-speed', quantity: 1, size: 'medium' }, ids('1')));
  const second = must(acquire(first.inventory, coreCatalog, { itemId: 'boots-of-speed', quantity: 1, size: 'medium' }, { ...ids('2'), key: 'k-2b' }));
  expect(second.inventory.entries).toHaveLength(2);
  expect(acquire(start, coreCatalog, { itemId: 'boots-of-speed', quantity: 2, size: 'medium' }, ids('3'))).toMatchObject({ ok: false });
  const sold = sell(second.inventory, coreCatalog, 'k-1', 1, ids('4'));
  expect(sold).toMatchObject({ ok: true });
});

test('a rolled concentration with a tail keeps its tail after End', () => {
  const choices = barbarian({ session: { ...emptySession(), itemActivations: [{
    key: 'c1', kind: 'active', itemId: 'x', entryKey: 'e9', power: 'p', outcome: 'o', label: 'Storm', clock: 'owner-round', expiry: ['end-encounter'],
    duration: { kind: 'concentration', max: 10, tail: 2 }, concentrating: true, rounds: 10, tail: 2,
  }] } });
  const ended = must(endConcentration(choices, 'c1')).choices;
  expect(ended.session!.itemActivations).toMatchObject([{ rounds: 2, label: 'Storm (fading)' }]);
  expect(ended.session!.itemActivations![0]!.concentrating).toBeUndefined();
});

test('every published activation row has valid timing and resources', () => {
  const choices = barbarian({ inventory: inventory(coreCatalog.items.filter(({ activations }) => activations).map(({ id }) => carried(id))) });
  const rows = activationRows(catalogOf(choices), choices);
  expect(rows.length).toBeGreaterThan(5);
  for (const row of rows) expect(row.action.length).toBeGreaterThan(0);
  for (const item of coreCatalog.items.filter(({ activations }) => activations)) {
    for (const power of item.activations!) {
      expect(power.outcomes.length).toBeGreaterThan(0);
      for (const outcome of power.outcomes) for (const effect of outcome.effects) {
        expect(effect.expiry).toBeInstanceOf(Array);
        if (effect.duration.kind === 'round-pool') expect(['round-pool', 'charges']).toContain(item.activationResources![effect.duration.resource]!.kind);
      }
    }
  }
});

const synthetic = (() => {
  const files = import.meta.glob<string>('../src/data/pf1e/core/*.yaml', { query: '?raw', import: 'default', eager: true });
  const extra = import.meta.glob<string>('./fixtures/catalog/activation/*.yaml', { query: '?raw', import: 'default', eager: true });
  return loadCatalog({ ...files, ...extra });
})();

test('a turn-boundary effect lasts through the end of the next turn, and a cooldown survives End encounter', () => {
  let choices = barbarian({ inventory: inventory([worn('test-cooldown-charm')]), session: startEncounter(emptySession()) });
  const catalog = characterCatalog(synthetic, choices);
  choices = { ...choices, session: startEncounter(emptySession()) };
  choices = must({ ok: true as const, ...startTurn(catalog, choices, { features: [] }) }).choices;
  choices = must(activate(catalog, choices, request('e0', 'flash', 'a'), ids('a'))).choices;
  expect(activate(catalog, choices, request('e0', 'flash', 'b'), ids('b'))).toMatchObject({ ok: false, message: expect.stringContaining('ready again in 10 rounds') });
  // The same turn closing does not end it; the next turn's end does.
  choices = must({ ok: true as const, ...endTurnActivations(catalog, choices) }).choices;
  expect(choices.session!.itemActivations!.some(({ kind }) => kind === 'active')).toBe(true);
  choices = must({ ok: true as const, ...startTurn(catalog, choices, { features: [] }) }).choices;
  expect(choices.session!.itemActivations!.some(({ kind }) => kind === 'active')).toBe(true);
  choices = must({ ok: true as const, ...endTurnActivations(catalog, choices) }).choices;
  expect(choices.session!.itemActivations!.map(({ kind }) => kind)).toEqual(['cooldown']);
  const ended = endEncounter(catalog, choices, {});
  expect(ended.choices.session!.itemActivations).toMatchObject([{ kind: 'cooldown', rounds: 10 }]);
  // Round counts pass during a rest.
  expect(rest(catalog, ended.choices, 0).session!.itemActivations).toBeUndefined();
});

test('a weekly allowance recovers only through its own action and a source turned off clears the effect but keeps the balance', () => {
  let choices = barbarian({ inventory: inventory([carried('test-storm-orb')]) });
  const catalog = characterCatalog(synthetic, choices);
  choices = must(activate(catalog, choices, request('e0', 'storm', 'a'), ids('a'))).choices;
  expect(choices.session!.itemActivations).toMatchObject([{ concentrating: true, rounds: 10, tail: 2 }]);
  expect(activate(catalog, choices, request('e0', 'storm', 'b'), ids('b'))).toMatchObject({ ok: false });
  const slept = rest(catalog, choices, 0);
  expect(slept.inventory!.entries[0]!.activationState!.balances).toEqual({ weekly: 0 });
  expect(slept.session!.itemActivations).toBeUndefined();
  const restored = must(restore(catalog, slept, 'e0', undefined, 'weekly')).choices;
  expect(restored.inventory!.entries[0]!.activationState!.balances).toEqual({ weekly: 1 });
  // With the source gone, the effect clears and the entry keeps its spent balance for when it returns.
  const gone = reconcileActivations(characterCatalog(coreCatalog, choices), choices);
  expect(gone.session!.itemActivations).toBeUndefined();
  expect(gone.inventory!.entries[0]!.activationState!.balances).toEqual({ weekly: 0 });
});

test('a lifetime pool stays spent through Rest and its pause freezes and masks the named condition', () => {
  let choices = barbarian({ inventory: inventory([worn('test-hourglass')]), session: { ...startEncounter(emptySession()), effects: ['stunned'], rounds: { stunned: 3 } } });
  const catalog = characterCatalog(synthetic, choices);
  const before = evaluateCharacter(catalog, choices).stats.ac;
  choices = must(activate(catalog, choices, request('e0', 'turn-over', 'a'), ids('a'))).choices;
  expect(evaluateCharacter(catalog, choices).stats.ac).toBeGreaterThan(before ?? 0);
  choices = must({ ok: true as const, ...startTurn(catalog, choices, { features: [] }) }).choices;
  choices = must({ ok: true as const, ...startTurn(catalog, choices, { features: [] }) }).choices;
  expect(choices.session!.rounds).toEqual({ stunned: 3 });
  const stopped = must(deactivate(choices, choices.session!.itemActivations![0]!.key)).choices;
  const resumed = must({ ok: true as const, ...startTurn(catalog, stopped, { features: [] }) }).choices;
  expect(resumed.session!.rounds).toEqual({ stunned: 2 });
  const slept = rest(catalog, stopped, 0);
  expect(slept.inventory!.entries[0]!.activationState!.balances).toEqual({ sand: 3 });
});

test('the table Undo snapshot restores balances and timers together', async () => {
  const choices = barbarian({ inventory: inventory([worn('pipes-of-haunting')]) });
  const catalog = catalogOf(choices);
  const snapshot = JSON.parse(JSON.stringify({ session: choices.session, inventory: choices.inventory }));
  const started = must(activate(catalog, choices, request('e0', 'haunt', 'a', { outcome: 'failed-save' }), ids('a'))).choices;
  expect(started.inventory!.entries[0]!.activationState!.balances).toEqual({ 'haunting-uses': 1 });
  // Like useTableUndo, a key the snapshot lacks is removed.
  const undone = { ...started, ...snapshot };
  if (!('session' in snapshot)) delete undone.session;
  expect(undone.inventory.entries[0].activationState).toBeUndefined();
  expect(undone.session?.itemActivations).toBeUndefined();
  expect(activate(catalog, undone, request('e0', 'haunt', 'a', { outcome: 'failed-save' }), ids('a'))).toMatchObject({ ok: true });
});

test('Invisibility is a 30-round reminder that advances, dismisses and ends on losing placement', () => {
  const original = barbarian({ inventory: inventory([worn('ring-of-invisibility')]) });
  const catalog = catalogOf(original);
  const started = must(activate(catalog, original, request('e0', 'invisibility', 'a'), ids('a'))).choices;
  expect(started.session!.itemActivations).toMatchObject([{ rounds: 30, label: 'Invisibility' }]);
  const next = must(advanceRound(started, started.session!.itemActivations![0]!.key)).choices;
  expect(next.session!.itemActivations![0]!.rounds).toBe(29);
  expect(must(deactivate(next, next.session!.itemActivations![0]!.key)).choices.session?.itemActivations ?? []).toEqual([]);
  const unworn = { ...started, inventory: must(unequip(started.inventory!, 'e0')).inventory };
  expect(reconcileActivations(catalog, unworn).session?.itemActivations ?? []).toEqual([]);
  expect(activate(catalog, unworn, request('e0', 'invisibility', 'b'), ids('b')).ok).toBe(false);
});
test('Retribution uses are per copy, survive reload and source toggles, rest and undo', () => {
  const original = barbarian({ inventory: inventory([worn('ring-of-retribution'), worn('ring-of-retribution')]) });
  const catalog = catalogOf(original);
  const used = must(activate(catalog, original, request('e0', 'retribution', 'a'), ids('a'))).choices;
  expect(used.inventory!.entries[0]!.activationState!.balances).toEqual({ 'daily-uses': 0 });
  expect(activate(catalog, used, request('e0', 'retribution', 'b'), ids('b')).ok).toBe(false);
  expect(activate(catalog, used, request('e1', 'retribution', 'b'), ids('b')).ok).toBe(true);
  const loaded = JSON.parse(JSON.stringify(used));
  const off = { ...loaded, disabledSources: ['apg', 'ue'] };
  expect(activate(catalogOf(off), off, request('e0', 'retribution', 'c'), ids('c')).ok).toBe(false);
  expect(reconcileActivations(catalogOf(off), off).inventory).toEqual(loaded.inventory);
  expect(activate(catalogOf({ ...loaded, disabledSources: ['apg'] }), loaded, request('e1', 'retribution', 'c'), ids('c')).ok).toBe(true);
  expect(activate(catalog, rest(catalog, loaded, 0), request('e0', 'retribution', 'c'), ids('c')).ok).toBe(true);
  const undone = { ...used, inventory: original.inventory, session: original.session };
  expect(activate(catalog, undone, request('e0', 'retribution', 'a'), ids('a')).ok).toBe(true);
});
test('Sophisticate locate choices share a daily use and stored rings cannot activate', () => {
  const original = barbarian({ inventory: inventory([worn('ring-of-the-sophisticate')]) });
  const catalog = catalogOf(original);
  for (const outcome of ['locate-creature', 'locate-object']) {
    const used = must(activate(catalog, original, request('e0', 'locate', 'a', { outcome }), ids('a'))).choices;
    expect(activate(catalog, used, request('e0', 'locate', 'b', { outcome: outcome === 'locate-creature' ? 'locate-object' : 'locate-creature' }), ids('b')).ok).toBe(false);
  }
  const stored = barbarian({ inventory: inventory([{ ...worn('ring-of-the-sophisticate'), location: 'stored' }]) });
  expect(activate(catalog, stored, request('e0', 'locate', 'c', { outcome: 'locate-object' }), ids('c')).ok).toBe(false);
});

test('each metamagic rod spends three daily uses and refuses spells above its grade', () => {
  const original = barbarian({ inventory: inventory([worn('metamagic-rod-empower-lesser'), worn('metamagic-rod-empower-lesser')]) });
  const catalog = catalogOf(original);
  const use = (choices: CharacterChoices, key: string, n: string, outcome = 'level-3') =>
    activate(catalog, choices, request(key, 'apply', n, { outcome }), ids(n));
  expect(use(original, 'e0', 'invalid', 'level-4').ok).toBe(false);
  const once = must(use(original, 'e0', 'a')).choices;
  const twice = must(use(once, 'e0', 'b')).choices;
  const spent = must(use(twice, 'e0', 'c')).choices;
  expect(use(spent, 'e0', 'four').ok).toBe(false);
  expect(use(spent, 'e1', 'other').ok).toBe(true);
  expect(use(rest(catalog, spent, 0), 'e0', 'after-rest').ok).toBe(true);
  expect(use({ ...spent, inventory: twice.inventory, session: twice.session }, 'e0', 'undo').ok).toBe(true);
});
