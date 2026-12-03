import { expect, test } from 'vitest';
import { characterCatalog } from '../src/catalog/character-catalog';
import { evaluateCharacter, type CharacterChoices } from '../src/engine/character';
import { acquire, undoLast, wear, type Outcome } from '../src/engine/inventory';
import { useTableItem } from '../src/engine/item-use';
import { toggleEffect } from '../src/engine/session';
import { barbarian, carried, coreCatalog, inventory, rogue, withSession } from './seeds';

const ueGear = {
  'blanket': 50,
  'cage-fine': 1000,
  'cage-tiny': 200,
  'cage-medium': 1500,
  'cage-large': 3000,
  'cage-huge': 6000,
};

const argGear = {
  'alchemical-coal-blinding-cinders': 10000,
  'alchemical-coal-choking-smoke': 5000,
  'alchemical-preserves': 5000,
  'ambrosia': 10000,
  'anointing-oil': 2500,
  'arcane-family-workbook': 30000,
  'portable-artificers-lab': 30000,
  'battle-mask': 5000,
  'billow-cape': 10000,
  'black-fester': 3000,
  'blight-tonic': 15000,
  'brewed-reek': 4000,
  'camouflage-lichen': 10000,
  'cave-whistle': 2000,
  'celestial-censer': 5000,
  'celestial-lamp': 30000,
  'chain-belt': 1500,
  'compact-spellbook': 5000,
  'darklight-lantern': 2000,
  'dilettantes-outfit': 2000,
  'elemental-breath': 8000,
  'elemental-flux': 2000,
  'common-fetters': 1500,
  'masterwork-fetters': 5000,
  'fiendgore-unguent': 7500,
  'fire-ink': 100,
  'decorative-fleshgem': 100,
  'gloom-sight-goggles': 20000,
  'golden-maple-leaves': 5000,
  'halfling-jugglesticks': 2500,
  'half-orc-disguise-kit': 7500,
  'hobgoblin-war-draught': 1000,
  'hounds-blood': 11000,
  'ifrits-blood': 5000,
  'incense-10': 1000,
  'manacle-barbs': 1500,
  'mellowroot': 2500,
  'moonrod': 1000,
  'neck-guard': 1000,
  'obsession-log': 2500,
  'potion-sponge': 200,
  'pox-burster': 5000,
  'roar-cord': 1500,
  'samsaran-life-wheel': 2500,
  'scentbane-incense': 8000,
  'shadow-stencil-set': 3000,
  'shadowcloy': 2500,
  'sheriffs-whistle': 100,
  'signal-kite-kit': 500,
  'softpaw-boots': 2500,
  'spider-sac': 3000,
  'star-charts': 20000,
  'stillgut': 5000,
  'arcane-stink-ink': 0,
  'common-stink-ink': 500,
  'stonechipper-salve': 15000,
  'hanging-tent': 2000,
  'terror-kite': 2000,
  'trailscent-kit': 1000,
  'tribal-standard': 5000,
  'unstable-accelerant': 5000,
  'vampire-slayers-kit': 50000,
  'war-spirit-pouch': 5000,
  'training-whip': 500,
  'wing-cloak': 120000,
  'wing-oil': 100,
  'bomb-launcher': 1000,
};

const uiGear = {
  'accuracy-lozenge': 33000,
  'age-ointment': 8000,
  'alchemical-dye-kit': 16000,
  'boars-bellow': 19000,
  'code-rod': 10,
  'concealable-thieves-tools': 19000,
  'concealment-coin': 1200,
  'efreeti-cord': 5000,
  'efreeti-switch': 2500,
  'esquire-attache-case': 10000,
  'falsehood-fizz': 19000,
  'fellowship-film': 19000,
  'flash-seeds': 3500,
  'hollow-book': 1500,
  'intuition-serum': 19000,
  'night-stalkers-tonic': 20000,
  'perfume-kit': 4000,
  'puzzle-heel-3': 2000,
  'puzzle-heel-4': 4000,
  'puzzle-heel-5': 8000,
  'quick-change-outfit': 20,
  'rakes-friend': 12000,
  'scroll-belt': 30,
  'sentry-seeds': 700,
  'singers-solution': 12000,
  'speech-resin': 41000,
  'subversive-vest': 4500,
  'subversive-vestment': 9000,
  'swift-hands-tonic': 25000,
  'vigilantes-kit': 800,
};

function expectGear(source: string, prices: Record<string, number>) {
  const items = Object.fromEntries(coreCatalog.items.filter(({ id }) =>
    coreCatalog.sourceIdByKind.items[id] === source && Object.hasOwn(prices, id),
  ).map(({ id, type, price, note }) => [id, { type, price, note }]));
  expect(items).toEqual(Object.fromEntries(Object.entries(prices).map(([id, price]) =>
    [id, { type: 'gear', price, note: expect.stringMatching(/\S/) }],
  )));
}

test('loads the Ultimate Intrigue gear', () => {
  expectGear('ui', uiGear);
});

test('loads the Advanced Race Guide gear', () => {
  expectGear('arg', argGear);
});

test('lists all six APG items as reprints of Ultimate Equipment gear', () => {
  expectGear('ue', ueGear);
  const apgOnly = characterCatalog(coreCatalog, { disabledSources: ['ue'] });
  for (const id of Object.keys(ueGear)) {
    expect(coreCatalog.reprintedIn.items?.[id]).toEqual(['apg']);
    expect(apgOnly.sourceByKind.items[id]).toBe("Pathfinder RPG Advanced Player's Guide");
    expect(apgOnly.items.some((item) => item.id === id)).toBe(true);
  }
});

const transaction = { key: 'new', id: 'mundane-gear', at: '2026-12-03T00:00:00Z' };
const sheet = (choices: CharacterChoices) => evaluateCharacter(characterCatalog(coreCatalog, choices), choices);
const total = (result: ReturnType<typeof sheet>, id: string) => {
  const skill = result.skills.find((entry) => entry.id === id);
  if (!skill) throw new Error(`Missing skill ${id}`);
  return skill.total;
};

test.each([
  { id: 'ambrosia', target: 'saves', vs: 'negative energy, energy drain and death effects', value: 2, bonusType: 'sacred' },
  { id: 'fiendgore-unguent', skill: 'intimidate', value: 2, rounds: 10 },
  { id: 'hounds-blood', skill: 'perception', value: 2, bonusType: 'alchemical' },
  { id: 'mellowroot', target: 'saves', vs: 'fear', value: 5, bonusType: 'alchemical' },
  { id: 'stillgut', target: 'fort', vs: 'nausea and sickness', value: 5, bonusType: 'alchemical' },
  { id: 'wing-oil', target: 'saves', vs: 'cold weather', value: 1 },
])('uses $id to apply a removable item buff', ({ id, skill, target, vs, value, bonusType, rounds }) => {
  const choices = barbarian({ inventory: inventory([carried(id, 2)]) });
  const catalog = characterCatalog(coreCatalog, choices);
  const condition = `item-${id}`;
  expect(catalog.conditions.find((entry) => entry.id === condition)).toMatchObject({ category: 'buff', itemOnly: true });
  const used = useTableItem(catalog, choices, 'e0', transaction);
  expect(used).toMatchObject({
    ok: true, inventory: { entries: [{ itemId: id, quantity: 1 }] }, session: { effects: [condition] },
  });
  if (!used.ok || !used.session) throw new Error(`Expected buff for ${id}`);
  expect(used.session.rounds?.[condition]).toBe(rounds);
  const active = { ...choices, inventory: used.inventory, session: used.session };
  const before = sheet(choices);
  const after = sheet(active);
  if (skill) expect(total(after, skill)).toBe(total(before, skill)! + value);
  if (target) {
    expect(after.stats).toEqual(before.stats);
    expect(after.conditionals).toContainEqual(expect.objectContaining({
      target, vs, value, ...(bonusType ? { bonusType } : {}),
    }));
  }
  expect(toggleEffect(catalog, used.session, condition).effects).toEqual([]);
});

test('applies the situational battle mask bonus only while worn', () => {
  const choices = barbarian({ inventory: inventory([carried('battle-mask')]) });
  const line = expect.objectContaining({ target: 'skill:intimidate', value: 1, vs: 'to demoralize', sources: ['Battle mask'] });
  expect(sheet(choices).conditionals).not.toContainEqual(line);
  const equipped = wear(choices.inventory!, coreCatalog, 'e0', 'head');
  expect(sheet({ ...choices, inventory: purchased(equipped) }).conditionals).toContainEqual(line);
});

test('carried concealable thieves’ tools do not stack with masterwork thieves’ tools', () => {
  const disableDevice = (...ids: string[]) => total(sheet(rogue({
    skillRanks: { 'disable-device': 1 },
    inventory: inventory(ids.map((id) => carried(id))),
  })), 'disable-device');
  const withConcealableTools = disableDevice('concealable-thieves-tools');
  expect(withConcealableTools).toBe(disableDevice()! + 2);
  expect(disableDevice('concealable-thieves-tools', 'masterwork-thieves-tools')).toBe(withConcealableTools);
});

function purchased(outcome: Outcome) {
  if (!outcome.ok) throw new Error(outcome.message);
  return outcome.inventory;
}

test('unpacks the Vigilante’s kit and undoes the purchase as one transaction', () => {
  expect(coreCatalog.items.find(({ id }) => id === 'vigilantes-kit')).toMatchObject({ weight: 22 });
  const before = inventory([], 1000);
  const after = purchased(acquire(before, coreCatalog, { itemId: 'vigilantes-kit', quantity: 1, size: 'medium' }, transaction));
  expect(Object.fromEntries(after.entries.map(({ itemId, quantity }) => [itemId, quantity]))).toEqual({
    backpack: 1, 'belt-pouch': 1, blanket: 1, torch: 10, 'trail-rations': 5, waterskin: 1,
  });
  expect(after.coins).toBe(200);
  expect(after.log).toMatchObject([{ kind: 'buy', itemId: 'vigilantes-kit', cp: -800 }]);
  expect(purchased(undoLast(after, coreCatalog))).toMatchObject({
    coins: before.coins, entries: before.entries, log: [{ undone: true }],
  });
});

test('marks the Vigilante’s kit as unavailable when both blanket sources are disabled', () => {
  const catalog = characterCatalog(coreCatalog, { disabledSources: ['ue', 'apg'] });
  expect(catalog.items.some(({ id }) => id === 'vigilantes-kit')).toBe(false);
  expect(catalog.turnedOff['items:vigilantes-kit']?.source).toBe('Pathfinder RPG Ultimate Equipment');
});

test('accepts a paid price from 2 sp to 400 gp for a Quick-change outfit', () => {
  const buy = (price: number) => acquire(inventory([], 50000), coreCatalog, {
    itemId: 'quick-change-outfit', quantity: 1, size: 'medium', price,
  }, transaction);
  for (const price of [20, 1250, 40000]) {
    expect(purchased(buy(price))).toMatchObject({ coins: 50000 - price, entries: [{ paid: price }] });
  }
  for (const price of [19, 40001]) expect(buy(price).ok).toBe(false);
});

test.each([
  { disabledSources: ['arg'], id: 'hounds-blood' },
  { disabledSources: ['ui'], id: 'quick-change-outfit' },
  { disabledSources: ['ue', 'apg'], id: 'blanket' },
])('marks owned $id as source-disabled', ({ disabledSources, id }) => {
  const choices = barbarian({ disabledSources, inventory: inventory([carried(id)]) });
  const catalog = characterCatalog(coreCatalog, choices);
  expect(catalog.items.some((item) => item.id === id)).toBe(false);
  expect(catalog.turnedOff[`items:${id}`]).toMatchObject({ name: expect.any(String), source: expect.any(String) });
  expect(choices.inventory?.entries[0].itemId).toBe(id);
});

test('disabling Advanced Race Guide suspends an active item buff', () => {
  const choices = withSession(barbarian({ disabledSources: ['arg'] }), { effects: ['item-hounds-blood'] });
  expect(total(sheet(choices), 'perception')).toBe(total(sheet(barbarian()), 'perception'));
});
