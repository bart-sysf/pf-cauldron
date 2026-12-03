import { expect, it } from 'vitest';
import { characterCatalog } from '../src/catalog/character-catalog';
import { coreCatalog } from '../src/catalog/core';
import { createCharacter, emptySession, type Inventory } from '../src/engine/character';
import { validateCustomization, customName, customPrice, entryWeight } from '../src/engine/customization';
import { evaluateLoad } from '../src/engine/equipment';
import { equip, putIn, setLocation, type Outcome } from '../src/engine/inventory';
import { animalLimits, carrierLoad, mountInfo, rideableMounts, travelPace } from '../src/engine/mounts';
import { createCharacterStorage } from '../src/storage/character-storage';
import { inventoryOf, owned } from './helpers';

const ledger: [string, string, number, number][] = [
  ['dog-guard', 'core', 2500, 25],
  ['dog-riding', 'core', 15000, 50],
  ['donkey-mule', 'core', 800, 700],
  ['horse-heavy', 'core', 20000, 2000],
  ['horse-heavy-combat-trained', 'core', 30000, 3000],
  ['horse-light', 'core', 7500, 900],
  ['horse-light-combat-trained', 'core', 11000, 1200],
  ['pony', 'core', 3000, 800],
  ['pony-combat-trained', 'core', 4500, 900],
  ['bit-and-bridle', 'core', 200, 1],
  ['feed', 'core', 5, 10],
  ['saddle-military', 'core', 2000, 30],
  ['saddle-pack', 'core', 500, 15],
  ['saddle-riding', 'core', 1000, 25],
  ['saddle-exotic-military', 'core', 6000, 40],
  ['saddle-exotic-pack', 'core', 1500, 20],
  ['saddle-exotic-riding', 'core', 3000, 30],
  ['carriage', 'core', 10000, 600],
  ['cart', 'core', 1500, 200],
  ['galley', 'core', 3000000, 0],
  ['keelboat', 'core', 300000, 0],
  ['longship', 'core', 1000000, 0],
  ['oar', 'core', 200, 10],
  ['rowboat', 'core', 5000, 100],
  ['sailing-ship', 'core', 1000000, 0],
  ['sled', 'core', 2000, 300],
  ['wagon', 'core', 3500, 400],
  ['warship', 'core', 2500000, 0],
  ['axe-beak-combat-trained', 'ue', 150000, 500],
  ['axe-beak-egg', 'ue', 100000, 10],
  ['badger', 'ue', 1500, 20],
  ['bat', 'ue', 500, 1],
  ['camel', 'ue', 15000, 1500],
  ['cat', 'ue', 3, 8],
  ['cat-hunting', 'ue', 10000, 100],
  ['cattle', 'ue', 5000, 1500],
  ['centipede-house', 'ue', 1, 0.19],
  ['chicken', 'ue', 100, 6],
  ['crab', 'ue', 2000, 6],
  ['dire-bat-riding', 'ue', 30000, 400],
  ['dire-bat-riding-combat-trained', 'ue', 45000, 450],
  ['dog-lap', 'ue', 1500, 5],
  ['donkey-rat', 'ue', 100, 50],
  ['duck', 'ue', 200, 3],
  ['elephant', 'ue', 100000, 10000],
  ['falcon', 'ue', 4000, 2],
  ['fox', 'ue', 800, 12],
  ['gecko-riding', 'ue', 30000, 1200],
  ['gecko-riding-combat-trained', 'ue', 40000, 1500],
  ['goat', 'ue', 600, 50],
  ['griffon-combat-trained', 'ue', 800000, 500],
  ['griffon-egg', 'ue', 350000, 10],
  ['hawk', 'ue', 1800, 2],
  ['hedgehog', 'ue', 500, 3],
  ['hippogriff-combat-trained', 'ue', 500000, 500],
  ['hippogriff-egg', 'ue', 20000, 10],
  ['lizard', 'ue', 5, 0.13],
  ['mastodon', 'ue', 200000, 16000],
  ['monkey', 'ue', 300, 5],
  ['octopus', 'ue', 2500, 2],
  ['otter', 'ue', 2000, 10],
  ['owl', 'ue', 1000, 2],
  ['owl-hunting', 'ue', 2000, 4],
  ['parrot', 'ue', 5000, 4],
  ['pig', 'ue', 2000, 200],
  ['pseudodragon', 'ue', 20000, 7],
  ['rabbit', 'ue', 200, 3],
  ['raccoon', 'ue', 500, 7],
  ['rat', 'ue', 1, 1],
  ['rat-dire', 'ue', 500, 50],
  ['raven', 'ue', 200, 3],
  ['scorpion-greensting', 'ue', 1500, 0.56],
  ['sheep', 'ue', 2000, 150],
  ['skunk', 'ue', 1000, 10],
  ['snake-constrictor', 'ue', 500, 60],
  ['snake-viper', 'ue', 500, 0.63],
  ['spider', 'ue', 2500, 0.5],
  ['squirrel-common', 'ue', 100, 2],
  ['squirrel-flying', 'ue', 2000, 1],
  ['stirge', 'ue', 2000, 1],
  ['thrush', 'ue', 10, 0.44],
  ['toad', 'ue', 2, 0.44],
  ['turtle', 'ue', 300, 4],
  ['weasel', 'ue', 200, 0.5],
  ['yak', 'ue', 2400, 1000],
  ['animal-harness', 'ue', 200, 2],
  ['falconry-gauntlet', 'ue', 1000, 1],
  ['chariot-light', 'ue', 5000, 0],
  ['chariot-medium', 'ue', 10000, 0],
  ['chariot-heavy', 'ue', 20000, 0],
  ['dog-sled', 'ue', 2000, 0],
  ['junk', 'ue', 1500000, 0],
  ['ships-boat', 'ue', 50000, 0],
  ['sleigh', 'ue', 5000, 0],
  ['wagon-light', 'ue', 5000, 0],
  ['wagon-medium', 'ue', 7500, 0],
  ['wagon-heavy', 'ue', 10000, 0],
  ['training-harness', 'arg', 1000, 10],
  ['riding-bee-worker', 'uw', 30000, 60],
  ['riding-bee-worker-combat-trained', 'uw', 45000, 60],
  ['riding-bee-queen', 'uw', 800000, 140],
  ['riding-bee-queen-combat-trained', 'uw', 1200000, 140],
];
const fares: [string, string, number, string][] = [
  ['passage-carriage', 'ue', 3, 'mile'],
  ['passage-cart', 'ue', 1, 'mile'],
  ['passage-chariot', 'ue', 2, 'mile'],
  ['passage-dog-sled', 'ue', 3, 'mile'],
  ['passage-sleigh', 'ue', 2, 'mile'],
  ['passage-wagon-light', 'ue', 2, 'mile'],
  ['passage-wagon-medium', 'ue', 2, 'mile'],
  ['passage-wagon-heavy', 'ue', 3, 'mile'],
  ['passage-galley', 'ue', 10, 'mile'],
  ['passage-junk', 'ue', 10, 'mile'],
  ['passage-keelboat', 'ue', 10, 'mile'],
  ['passage-longship', 'ue', 5, 'mile'],
  ['passage-raft', 'ue', 1, 'mile'],
  ['passage-rowboat', 'ue', 2, 'mile'],
  ['passage-sailing-ship', 'ue', 20, 'mile'],
  ['passage-ships-boat', 'ue', 2, 'mile'],
  ['passage-warship', 'ue', 20, 'mile'],
  ['stabling', 'core', 50, 'day'],
];

function ok(outcome: Outcome): Inventory {
  if (!outcome.ok) throw new Error(outcome.message);
  return outcome.inventory;
}
const item = (id: string) => coreCatalog.items.find((entry) => entry.id === id);
const without = (...disabledSources: string[]) => characterCatalog(coreCatalog, { ...createCharacter(), disabledSources });
const has = (catalog: { items: { id: string }[] }, id: string) => catalog.items.some((entry) => entry.id === id);

it('loads the mounts and transport records', () => {
  expect(ledger).toHaveLength(102);
  for (const [id, source, price, weight] of ledger) {
    expect({ id, source: coreCatalog.sourceIdByKind.items[id], price: item(id)?.price, weight: item(id)?.weight })
      .toEqual({ id, source, price, weight });
  }
  expect(fares).toHaveLength(18);
  for (const [id, source, price, per] of fares) {
    const service = coreCatalog.services.find((entry) => entry.id === id);
    expect({ id, source: coreCatalog.sourceIdByKind.services[id], price: service?.price, per: service?.per })
      .toEqual({ id, source, price, per });
  }
  expect(item('horse-light-combat-trained')).toMatchObject({
    type: 'gear', section: 'animal', container: { carrier: true },
    animal: { size: 'large', quadruped: true, strength: 16, speed: { land: 50 }, riders: ['small', 'medium'], combatTrained: true },
  });
  expect(item('wagon-light')).toMatchObject({ section: 'transport', container: { carrier: true, pounds: 1000 } });
  expect(item('cat')).toMatchObject({ section: 'animal', animal: {} });
  expect(item('cat')).not.toHaveProperty('container');
  expect(item('griffon-egg')).not.toHaveProperty('animal');
  expect(item('feed')).toMatchObject({ section: 'tack', consumable: true });
  expect(item('saddlebags')).toMatchObject({ section: 'tack', container: { pounds: 40 } });
  expect(item('mastodon')?.weight).toBe(16000);
});

it('follows the reprint rules when sources are off', () => {
  const noUe = without('ue');
  expect(has(noUe, 'horse-light')).toBe(true);
  expect(has(noUe, 'saddlebags')).toBe(true);
  expect(has(noUe, 'camel')).toBe(false);
  expect(has(noUe, 'gecko-riding')).toBe(true);
  expect(has(noUe, 'dire-bat-riding-combat-trained')).toBe(true);
  expect(has(noUe, 'animal-harness')).toBe(true);
  expect(has(noUe, 'dog-sled')).toBe(true);
  expect(noUe.services.some(({ id }) => id.startsWith('passage-'))).toBe(false);
  expect(noUe.services.some(({ id }) => id === 'stabling')).toBe(true);
  expect(has(without('ue', 'arg'), 'gecko-riding')).toBe(false);
  expect(has(without('ue', 'apg'), 'animal-harness')).toBe(false);
  expect(has(without('arg'), 'training-harness')).toBe(false);
  expect(has(without('uw'), 'riding-bee-queen')).toBe(false);
  expect(has(without(), 'riding-bee-queen')).toBe(true);
});

it('computes animal carrying limits', () => {
  expect(animalLimits({ strength: 16, size: 'large', quadruped: true })).toEqual({ light: 228, medium: 459, heavy: 690 });
  expect(animalLimits({ strength: 15, size: 'medium', quadruped: true })).toEqual({ light: 99, medium: 199, heavy: 300 });
  expect(animalLimits({ strength: 18, size: 'large' })).toEqual({ light: 200, medium: 400, heavy: 600 });
});

it('keeps animals, carriers and their contents out of the character load', () => {
  const start = inventoryOf([owned('hemp-rope', 'carried', { quantity: 3 }), owned('horse-light', 'carried')]);
  expect(evaluateLoad(start, coreCatalog, 10, 'medium')).toMatchObject({ weight: 30, category: 'light' });
  const equipped = ok(equip(start, coreCatalog, 'e1'));
  const loaded = ok(putIn(equipped, coreCatalog, 'e0', 'e1', 2));
  expect(evaluateLoad(loaded, coreCatalog, 10, 'medium')).toMatchObject({ weight: 10, category: 'light' });
  expect(carrierLoad(coreCatalog, loaded, 'e1')).toEqual({
    weight: 20, limits: { light: 228, medium: 459, heavy: 690 }, category: 'light',
  });
  const stored = ok(setLocation(loaded, 'e1', 'stored'));
  expect(stored.entries.some((entry) => entry.container)).toBe(false);
});

it('refuses gear beyond an animal or vehicle limit and containers on carriers', () => {
  const horse = inventoryOf([
    owned('horse-light'), owned('feed', 'carried', { quantity: 68 }), owned('bit-and-bridle', 'carried', { quantity: 22 }),
    owned('backpack', 'carried'), owned('wagon-light'), owned('chainmail', 'carried', { quantity: 26 }), owned('wagon'),
  ]);
  const fed = ok(putIn(horse, coreCatalog, 'e1', 'e0'));
  expect(putIn(fed, coreCatalog, 'e2', 'e0')).toEqual({ ok: false, message: 'Horse, light can carry up to 690 lb.; this would make 702 lb.' });
  expect(putIn(fed, coreCatalog, 'e3', 'e0')).toEqual({ ok: false, message: "A container can't go inside another container." });
  expect(putIn(fed, coreCatalog, 'e5', 'e4')).toEqual({ ok: false, message: 'Wagon, light hold up to 1000 lb; this would make 1040 lb.' });
  expect(putIn(fed, coreCatalog, 'e5', 'e6').ok).toBe(true);
});

it('prices, weighs and names barding', () => {
  const large = { itemId: 'chainmail', size: 'medium' as const, barding: 'large' as const };
  expect(customPrice(coreCatalog, large)).toBe(60000);
  expect(entryWeight(coreCatalog, large)).toBe(80);
  expect(entryWeight(coreCatalog, { ...large, size: 'small' })).toBe(80);
  expect(customName(coreCatalog, large)).toBe('Chainmail barding (Large)');
  expect(customPrice(coreCatalog, { ...large, masterwork: true })).toBe(75000);
  expect(customName(coreCatalog, { ...large, masterwork: true })).toBe('Masterwork chainmail barding (Large)');
  const mithral = { itemId: 'chain-shirt', size: 'medium' as const, barding: 'medium' as const, material: 'mithral' };
  expect(customName(coreCatalog, mithral)).toBe('Mithral chain shirt barding (Medium)');
  expect(entryWeight(coreCatalog, mithral)).toBe(12.5);
  expect(validateCustomization(coreCatalog, { ...large, spikes: true })).toBe("Barding can't have armor spikes.");
  expect(validateCustomization(coreCatalog, { itemId: 'heavy-steel-shield', size: 'medium', barding: 'large' })).toBe('Only armor can be made as barding.');
  expect(validateCustomization(coreCatalog, large)).toBeUndefined();
});

it('puts barding on a matching mount only', () => {
  const inventory = inventoryOf([
    owned('horse-light'), owned('chainmail', 'carried', { barding: 'large' }), owned('pony'),
    owned('banded-mail', 'carried', { barding: 'large' }),
  ]);
  expect(equip(inventory, coreCatalog, 'e1')).toEqual({ ok: false, message: 'Barding is worn by a mount. Put it on the animal instead.' });
  expect(putIn(inventory, coreCatalog, 'e1', 'e2')).toEqual({ ok: false, message: 'Chainmail barding (Large) fits a Large mount.' });
  const barded = ok(putIn(inventory, coreCatalog, 'e1', 'e0'));
  expect(putIn(barded, coreCatalog, 'e3', 'e0')).toEqual({ ok: false, message: 'Horse, light already wears barding.' });
});

it('puts only one barding from a stack on a mount', () => {
  const inventory = inventoryOf([owned('horse-light'), owned('chainmail', 'carried', { barding: 'large', quantity: 2 })]);
  expect(putIn(inventory, coreCatalog, 'e1', 'e0', 2)).toEqual({ ok: false, message: 'Horse, light wears one barding.' });
  const barded = ok(putIn(inventory, coreCatalog, 'e1', 'e0'));
  expect(barded.entries.filter((entry) => entry.container === 'e0').map(({ quantity }) => quantity)).toEqual([1]);
});

it('slows a mount for barding and load', () => {
  const heavyLoad = inventoryOf([owned('horse-light'), owned('feed', 'carried', { quantity: 30, container: 'e0' })]);
  expect(mountInfo(coreCatalog, heavyLoad, 'e0')).toMatchObject({ name: 'Horse, light', speed: 35, runTriple: false, grounded: false });
  const banded = inventoryOf([owned('horse-light'), owned('banded-mail', 'carried', { barding: 'large', container: 'e0' })]);
  expect(mountInfo(coreCatalog, banded, 'e0')).toMatchObject({ speed: 35, runTriple: true });
  expect(carrierLoad(coreCatalog, banded, 'e0')?.weight).toBe(70);
  const plain = inventoryOf([owned('horse-light')]);
  expect(mountInfo(coreCatalog, plain, 'e0')).toMatchObject({ speed: 50, runTriple: false, combatTrained: false, exoticSaddle: false });
  const griffon = inventoryOf([owned('griffon-combat-trained'), owned('chainmail', 'carried', { barding: 'large', container: 'e0' })]);
  expect(mountInfo(coreCatalog, griffon, 'e0')).toMatchObject({ speed: 20, grounded: true, combatTrained: true, exoticSaddle: true });
  expect(mountInfo(coreCatalog, inventoryOf([owned('griffon-combat-trained')]), 'e0'))
    .toMatchObject({ speed: 30, grounded: false, fly: { speed: 80, maneuver: 'average' } });
  expect(mountInfo(coreCatalog, inventoryOf([owned('horse-light', 'carried')]), 'e0')).toBeUndefined();
  expect(mountInfo(coreCatalog, inventoryOf([owned('wagon')]), 'e0')).toBeUndefined();
});

it('lists the mounts a rider of each size can ride', () => {
  const inventory = inventoryOf([
    owned('pony'), owned('horse-light'), owned('dog-guard'), owned('dog-riding'), owned('elephant'), owned('riding-bee-worker'),
    owned('camel', 'carried'),
  ]);
  expect(rideableMounts(coreCatalog, inventory, 'small').map(({ key }) => key)).toEqual(['e0', 'e1', 'e3', 'e4', 'e5']);
  expect(rideableMounts(coreCatalog, inventory, 'medium').map(({ key }) => key)).toEqual(['e1', 'e4']);
  expect(rideableMounts(coreCatalog, undefined, 'medium')).toEqual([]);
});

it('computes overland travel', () => {
  expect(travelPace(30, 'plains', 'road')).toEqual({ walkHour: 3, walkDay: 24, hustleHour: 6 });
  expect(travelPace(30, 'jungle', 'road')).toEqual({ walkHour: 2.25, walkDay: 18, hustleHour: 4.5 });
  expect(travelPace(50, 'hills', 'trackless')).toEqual({ walkHour: 2.5, walkDay: 20, hustleHour: 5 });
  expect(travelPace(35, 'hills', 'trackless')).toEqual({ walkHour: 1.75, walkDay: 14, hustleHour: 3.5 });
});

it('stores barding and the chosen mount', () => {
  const storage = createCharacterStorage({ rulesetVersion: 'pf1e:advancement:1', sourceVersions: { core: '2.0.0' } });
  const choices = {
    ...createCharacter(),
    inventory: inventoryOf([owned('horse-light'), owned('chainmail', 'carried', { barding: 'large', container: 'e0' })]),
    session: { ...emptySession(), mounted: { mount: 'other' as const, key: 'e0' } },
  };
  const record = storage.exportRecord('rider', choices);
  expect(storage.readRecord(record)).toEqual(record);
  const bad = (change: (copy: typeof record) => void) => {
    const copy = structuredClone(record);
    change(copy);
    return storage.readRecord(copy);
  };
  expect(bad((copy) => { copy.choices.inventory!.entries[1].barding = 'huge' as never; })).toBeUndefined();
  expect(bad((copy) => { copy.choices.session!.mounted!.key = '' as never; })).toBeUndefined();
});
