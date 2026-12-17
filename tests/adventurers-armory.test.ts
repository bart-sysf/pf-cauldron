import { expect, it } from 'vitest';
import { characterCatalog } from '../src/catalog/character-catalog';
import { coreCatalog } from '../src/catalog/core';
import { allSpellTexts } from '../src/catalog/spell-texts';
import type { Armor, Gear, Item, Weapon } from '../src/catalog/types';
import { createCharacter, emptySession, evaluateCharacter, type CharacterChoices, type InventoryEntry } from '../src/engine/character';
import {
  applicableModifications, customName, customPrice, effectiveGear, entryWeight, gearEffects, unitPrice, validateCustomization,
  weaponCustom, type CustomEntry,
} from '../src/engine/customization';
import { exportDocument } from '../src/engine/export-file';
import { acquire, startingWealthAdjustment, type Outcome } from '../src/engine/inventory';
import { isEntryProficient } from '../src/engine/proficiency';
import { combatSummary } from '../src/engine/progression';
import { rest, spendRazorEdge } from '../src/engine/session';
import { spellItemBasis } from '../src/engine/spell-items';
import { inventoryIssues } from '../src/engine/source-issues';
import { createCharacterStorage } from '../src/storage/character-storage';
import { inventoryOf, owned } from './helpers';

const packs = { aa1: 'adventurers-armory', aa2: 'adventurers-armory-2' } as const;
// id, owning pack, price (cp), weight (lb), from the item ledger (features/cauldron-adventurers-armory/item-ledger.md).
const ledger: [string, keyof typeof packs, number, number][] = [
  ['aldori-dueling-sword', 'aa1', 2000, 3],
  ['battle-poi', 'aa1', 500, 2],
  ['blade-boot', 'aa1', 2500, 2],
  ['bladed-scarf', 'aa1', 1200, 2],
  ['butterfly-knife', 'aa1', 500, 1],
  ['combat-scabbard', 'aa1', 100, 1],
  ['sharpened-combat-scabbard', 'aa1', 1000, 1],
  ['dwarven-maulaxe', 'aa1', 2500, 5],
  ['flambard', 'aa1', 5000, 6],
  ['garrote', 'aa1', 300, 1],
  ['hanbo', 'aa1', 100, 2],
  ['launching-crossbow', 'aa1', 7500, 8],
  ['rope-gauntlet', 'aa1', 20, 2],
  ['shoanti-bolas', 'aa1', 1500, 2],
  ['sling-glove', 'aa1', 500, 2],
  ['stingchuck', 'aa1', 0, 9],
  ['switchblade-knife', 'aa1', 500, 1],
  ['syringe-spear', 'aa1', 10000, 6],
  ['thorn-bow', 'aa1', 5000, 2],
  ['war-razor', 'aa1', 800, 1],
  ['groaning-bullets', 'aa1', 20, 0.5],
  ['thistle-arrows', 'aa1', 100, 0.15],
  ['gnome-battle-ladder', 'aa2', 2000, 8],
  ['boarding-axe', 'aa2', 600, 3],
  ['boarding-gaff', 'aa2', 800, 8],
  ['butchering-axe', 'aa2', 6500, 25],
  ['cat-o-nine-tails', 'aa2', 100, 1],
  ['chain-hammer', 'aa2', 3400, 8],
  ['cutlass', 'aa2', 1500, 4],
  ['dwarven-dorn-dergar', 'aa2', 5000, 15],
  ['dueling-dagger', 'aa2', 1200, 1],
  ['fauchard', 'aa2', 1400, 10],
  ['flask-thrower', 'aa2', 2500, 4],
  ['flying-talon', 'aa2', 1500, 5],
  ['orc-hornbow', 'aa2', 13000, 7],
  ['tri-bladed-katar', 'aa2', 600, 2],
  ['lantern-staff', 'aa2', 1500, 9],
  ['gnome-piston-maul', 'aa2', 7000, 15],
  ['drow-razor', 'aa2', 2500, 2],
  ['gnome-ripsaw-glaive', 'aa2', 3000, 12],
  ['sanpkhang', 'aa2', 6000, 1],
  ['sickle-sword', 'aa2', 2000, 4],
  ['spiral-rapier', 'aa2', 8000, 3],
  ['stormshaft-javelin', 'aa2', 3500, 3],
  ['switchscythe', 'aa2', 1800, 10],
  ['waveblade', 'aa2', 500, 2],
  ['armored-kilt', 'aa1', 2000, 10],
  ['field-plate', 'aa1', 120000, 50],
  ['leaf-armor', 'aa1', 50000, 20],
  ['rosewood-armor', 'aa1', 5000, 15],
  ['alkenstar-fortress-plate', 'aa2', 210000, 75],
  ['chain-coat', 'aa2', 7500, 40],
  ['erutaki-coat', 'aa2', 8000, 24],
  ['reinforced-tunic', 'aa2', 100, 5],
  ['spider-silk-bodysuit', 'aa2', 85000, 4],
  ['varisian-dancing-scarves', 'aa2', 15000, 8],
  ['steel-snarlshield', 'aa2', 5000, 20],
  ['wooden-snarlshield', 'aa2', 3700, 15],
  ['dwarven-war-shield', 'aa2', 5000, 8],
  ['allnight', 'aa1', 7500, 0],
  ['authoritative-vestments', 'aa1', 45000, 15],
  ['bachelor-snuff', 'aa1', 100, 0],
  ['barbarian-chew', 'aa1', 2500, 1],
  ['beast-lure', 'aa1', 3000, 0.5],
  ['bodybalm', 'aa1', 2500, 0],
  ['canary', 'aa1', 4, 0.56],
  ['caydenbrew', 'aa1', 5, 0.5],
  ['chains-of-contrition', 'aa1', 20000, 2],
  ['clear-ear', 'aa1', 1500, 0],
  ['consecrated-weapon', 'aa1', 15000, 2],
  ['corentyn-wine', 'aa1', 1500, 0.5],
  ['distilled-terrap-sap', 'aa1', 3000, 0.5],
  ['doctors-mask', 'aa1', 5000, 2],
  ['doctors-outfit', 'aa1', 15000, 6],
  ['eyeglasses', 'aa1', 500, 0],
  ['flayleaf', 'aa1', 2000, 0],
  ['flotation-device', 'aa1', 100, 2],
  ['hallowed-chalice', 'aa1', 20000, 0],
  ['instrument-of-the-divine', 'aa1', 20000, 3],
  ['kaava-musk', 'aa1', 4000, 0.5],
  ['linnorm-mead', 'aa1', 5, 0.5],
  ['lock-of-the-saved', 'aa1', 5000, 1],
  ['meditation-crystal', 'aa1', 10000, 1],
  ['mwangi-coffee', 'aa1', 3, 0.5],
  ['night-tea', 'aa1', 10, 0],
  ['pesh', 'aa1', 2000, 0],
  ['pickle-extractor', 'aa1', 2, 2],
  ['pocket-watch', 'aa1', 25000, 1],
  ['printing-press', 'aa1', 25000, 150],
  ['pump-water-canister', 'aa1', 7500, 5],
  ['sanctified-rings', 'aa1', 500, 0],
  ['sanctified-shield', 'aa1', 10000, 0],
  ['spear-thrower', 'aa1', 100, 1],
  ['spiked-focus-ward', 'aa1', 10000, 2],
  ['swim-fins', 'aa1', 10, 5],
  ['teaching-staff', 'aa1', 7500, 5],
  ['prophecies-of-kalistrade', 'aa1', 7500, 10],
  ['thermometer', 'aa1', 2500, 1],
  ['trespassers-boot', 'aa1', 80, 2],
  ['vest', 'aa1', 10, 0.5],
  ['uskwood-bat', 'aa1', 5000, 2],
  ['osirian-wise-eye-cat', 'aa1', 600, 8],
  ['nex-gecko', 'aa1', 1200, 0.25],
  ['verduran-owl', 'aa1', 2000, 3],
  ['blue-rat', 'aa1', 100, 1],
  ['vision-toad', 'aa1', 1000, 0.31],
  ['crystal-sweet-concoction', 'aa2', 5000, 0],
  ['darting-eye-concoction', 'aa2', 5000, 0],
  ['fear-killer-concoction', 'aa2', 5000, 0],
  ['quick-step-concoction', 'aa2', 7500, 0],
  ['slow-heart-concoction', 'aa2', 5000, 0],
  ['snake-tongue-concoction', 'aa2', 5000, 0],
  ['sphere-song-concoction', 'aa2', 5000, 0],
  ['wild-blood-concoction', 'aa2', 10000, 0],
  ['adventurers-sash', 'aa2', 2000, 3],
  ['anesthetic-wine', 'aa2', 5000, 1],
  ['offset-bear-trap', 'aa2', 300, 10],
  ['sawtooth-bear-trap', 'aa2', 180000, 20],
  ['beast-scent', 'aa2', 7500, 0.5],
  ['boline', 'aa2', 1000, 2],
  ['acid-bolt', 'aa2', 4000, 0.1],
  ['alchemical-fire-bolt', 'aa2', 5000, 0.1],
  ['liquid-ice-bolt', 'aa2', 4000, 0.1],
  ['poison-bolt', 'aa2', 2500, 0.1],
  ['burglars-outfit', 'aa2', 500, 5],
  ['common-cane', 'aa2', 10, 3],
  ['elegant-cane', 'aa2', 2500, 4],
  ['simple-cane', 'aa2', 200, 3],
  ['hollow-cane', 'aa2', 100, 0],
  ['charcoal', 'aa2', 50, 0],
  ['climbers-plank', 'aa2', 2000, 4],
  ['conversation-tube', 'aa2', 1000, 3],
  ['corset', 'aa2', 10, 3],
  ['courtesans-outfit', 'aa2', 800, 4],
  ['crutch', 'aa2', 50, 2],
  ['curative-myrrh', 'aa2', 5000, 0],
  ['dancers-garb', 'aa2', 10000, 5],
  ['silver-dancers-garb', 'aa2', 20000, 5],
  ['darkflare', 'aa2', 100, 0],
  ['dissipating-fan', 'aa2', 15000, 6],
  ['drowners-helm', 'aa2', 3500, 10],
  ['dusk-lantern', 'aa2', 3500, 4],
  ['executioners-outfit', 'aa2', 500, 8],
  ['clockwork-false-teeth', 'aa2', 10000, 0.5],
  ['common-false-teeth', 'aa2', 500, 0],
  ['masterwork-false-teeth', 'aa2', 5000, 0],
  ['gambeson', 'aa2', 100, 4],
  ['chausses', 'aa2', 100, 3],
  ['gauntlet-magnet', 'aa2', 7500, 0.5],
  ['ghost-ink', 'aa2', 2500, 0],
  ['gloomstick', 'aa2', 2500, 1],
  ['hanging-board', 'aa2', 7500, 7],
  ['headscarf', 'aa2', 10, 0],
  ['imperial-conquest', 'aa2', 25000, 4],
  ['kitumus-ire', 'aa2', 7500, 0],
  ['standard-linguists-codex', 'aa2', 5000, 3],
  ['expanded-linguists-codex', 'aa2', 20000, 5],
  ['liquid-breeze', 'aa2', 3000, 0],
  ['minkaian-ceremonial-tea', 'aa2', 90000, 0],
  ['mirror-ball', 'aa2', 10000, 1],
  ['nautical-chart', 'aa2', 2500, 0],
  ['pantograph', 'aa2', 5000, 2],
  ['portable-terrarium', 'aa2', 10000, 4],
  ['practice-straitjacket', 'aa2', 10000, 2],
  ['rope-recaller', 'aa2', 25000, 30],
  ['spring-loaded-scroll-case', 'aa2', 500, 1],
  ['adamantine-shears', 'aa2', 300300, 8],
  ['lopping-shears', 'aa2', 300, 8],
  ['small-shears', 'aa2', 50, 0.5],
  ['shinobi-shozoku', 'aa2', 5000, 2],
  ['silk-kimono', 'aa2', 20000, 5],
  ['sparring-gear', 'aa2', 3500, 15],
  ['spirit-vision-ink', 'aa2', 2500, 0],
  ['squires-outfit', 'aa2', 500, 8],
  ['stiletto-boots', 'aa2', 1000, 1],
  ['surgical-jelly', 'aa2', 30000, 1],
  ['thief-trainer', 'aa2', 20000, 4],
  ['small-treasure-chest', 'aa2', 300, 25],
  ['medium-treasure-chest', 'aa2', 700, 50],
  ['large-treasure-chest', 'aa2', 1500, 100],
  ['huge-treasure-chest', 'aa2', 3700, 250],
  ['tress-tincture', 'aa2', 5000, 0],
  ['troll-styptic', 'aa2', 10000, 0],
  ['wheelchair', 'aa2', 2000, 25],
  ['wing-sheaths', 'aa2', 1000, 10],
  ['arcane-adept-package', 'aa2', 100000, 0],
  ['daring-bravo-package', 'aa2', 100000, 0],
  ['holy-warrior-package', 'aa2', 100000, 0],
  ['lore-seeker-package', 'aa2', 100000, 0],
  ['mystic-guide-package', 'aa2', 100000, 0],
  ['questing-knight-package', 'aa2', 100000, 0],
  ['shadowy-stalker-package', 'aa2', 100000, 0],
  ['wilderness-wanderer-package', 'aa2', 100000, 0],
  ['elemental-explorers-kit-divine', 'aa2', 270000, 0],
  ['elemental-explorers-kit-arcane', 'aa2', 470000, 0],
  ['emergency-interrogation-kit', 'aa2', 166500, 0],
  ['fiendslayers-kit', 'aa2', 110000, 0],
  ['invisible-enemies-kit', 'aa2', 90000, 0],
  ['undead-survivors-kit', 'aa2', 90000, 0],
  ['underground-survival-kit', 'aa2', 64400, 0],
  ['woundweal', 'aa1', 10000, 0],
  ['grinding-joint-paste', 'aa2', 210000, 0],
  ['halo-mushroom-toxin', 'aa2', 50000, 0],
  ['lengs-tears', 'aa2', 150000, 0],
  ['nights-eye-dust', 'aa2', 90000, 0],
  ['rainbow-scarab-shell', 'aa2', 15000, 0],
  ['skinsap-extract', 'aa2', 140000, 0],
  ['sweetdream', 'aa2', 90000, 0],
  ['ring-of-balanced-grip', 'aa2', 160000, 0],
  ['gloves-of-improvised-might-1', 'aa2', 400000, 1],
  ['gloves-of-improvised-might-2', 'aa2', 1600000, 1],
  ['gloves-of-improvised-might-3', 'aa2', 3600000, 1],
  ['gloves-of-improvised-might-4', 'aa2', 6400000, 1],
  ['gloves-of-improvised-might-5', 'aa2', 10000000, 1],
  ['quickmetal-bracers-silver', 'aa2', 100000, 1],
  ['quickmetal-bracers-cold-iron', 'aa2', 200000, 1],
  ['quickmetal-bracers-adamantine', 'aa2', 500000, 1],
  ['scrap-collectors-strap', 'aa2', 50000, 0],
];
const modifications: [string, number, number][] = [
  ['brutally-weighted', 150000, 1], ['dual-balanced', 200000, 0], ['jagged-hooks', 100000, 1], ['razor-sharp', 100000, 0],
  ['serrated-edge', 200000, 0], ['tactically-adapted', 200000, 0], ['versatile-design', 50000, 0], ['burnished', 50000, 5],
  ['deflecting', 100000, 10], ['double-plated', 100000, 20], ['jarring', 100000, 20], ['nimble', 100000, 5],
  ['razored', 135000, 10], ['slumbering', 50000, 5], ['vitalguard', 50000, 15],
];

type Spec = Omit<InventoryEntry, 'key'>;
let counter = 0;
const ids = () => ({ key: `k${++counter}`, id: `t${counter}`, at: '2026-12-03T12:00:00.000Z' });
const item = <T extends Item = Item>(id: string) => coreCatalog.items.find((value) => value.id === id) as T;
const entry = (itemId: string, custom: Partial<CustomEntry> = {}): CustomEntry => ({ itemId, size: 'medium', ...custom });
const ok = (outcome: Outcome) => {
  if (!outcome.ok) throw new Error(outcome.message);
  return outcome.inventory;
};
const gp = (cp: number) => cp / 100;

function character(entries: Spec[], options: { classId?: string; raceId?: string; feats?: string[]; spent?: Record<string, number> } = {}): CharacterChoices {
  const classId = options.classId ?? 'fighter';
  const raceId = options.raceId ?? 'human';
  const [first, second] = options.feats ?? [];
  return {
    ...createCharacter(), creationStep: null, generation: { method: 'manual' as const }, raceId, classId, favoredClassIds: [classId],
    baseScores: { str: 14, dex: 15, con: 14, int: 10, wis: 10, cha: 10 },
    picks: {
      ...(raceId === 'human' ? { 'human-adjustment': ['racial-con'] } : {}),
      ...(first ? { 'human-bonus': [first] } : {}),
      ...(second && classId === 'fighter' ? { 'fighter-bonus:fighter:1': [second] } : {}),
    },
    inventory: inventoryOf(entries, 100000),
    disabledSources: [],
    session: { ...emptySession(), spentUses: options.spent ?? {} },
  };
}
const summary = (choices: CharacterChoices) => {
  const catalog = characterCatalog(coreCatalog, choices);
  return combatSummary(catalog, choices, evaluateCharacter(catalog, choices).progression);
};
const weapons = (choices: CharacterChoices) => summary(choices).equipment.weapons;
const held = (id: string, extra: Partial<Spec> = {}) => owned(id, 'equipped', { grip: 'main', ...extra });

it("loads the Adventurer's Armory records", () => {
  expect(coreCatalog.manifests.find(({ id }) => id === packs.aa1)).toMatchObject({
    name: "Adventurer's Armory", category: 'player-companion', version: '1.0.0', defaultOff: true,
    book: "Pathfinder Player Companion: Adventurer's Armory",
  });
  expect(coreCatalog.manifests.find(({ id }) => id === packs.aa2)).toMatchObject({
    name: "Adventurer's Armory 2", category: 'player-companion', version: '1.0.0', defaultOff: true,
    book: "Pathfinder Player Companion: Adventurer's Armory 2",
  });
  for (const [id, pack, price, weight] of ledger) {
    const record = item(id);
    expect(record, id).toBeDefined();
    expect([id, coreCatalog.sourceIdByKind.items[id], record.price, record.weight]).toEqual([id, packs[pack], price, weight]);
  }
  for (const [id, price, weight] of modifications) {
    const record = coreCatalog.modifications.find((entry) => entry.id === id);
    expect([id, record?.price, record?.weight, coreCatalog.sourceIdByKind['item-modifications']?.[id]]).toEqual([id, price, weight, packs.aa2]);
  }
  for (const id of ['singing-steel', 'sunsilver']) expect(coreCatalog.sourceIdByKind['item-materials'][id]).toBe(packs.aa2);
  for (const id of ['allied-cloak', 'billowing-skirt', 'grappling-scarf', 'restful-cloak', 'sculpted-cape', 'surefoot-boots']) {
    expect(coreCatalog.sourceIdByKind.spells[id]).toBe(packs.aa2);
  }
  expect(coreCatalog.sourceIdByKind.items['copy-of-a-key']).toBe('ue');
  expect(item('copy-of-a-key')).toMatchObject({ name: 'Copy of a key', price: 100, weight: 0 });
});

it("keeps both Adventurer's Armory sources off for new characters and hides their records until turned on", () => {
  expect(createCharacter(coreCatalog).disabledSources).toEqual(['adventurers-armory', 'adventurers-armory-2', 'arcane-anthology', 'carrion-crown', 'divine-anthology', 'dungeoneers-handbook', 'inner-sea-gods']);
  const off = characterCatalog(coreCatalog, { ...createCharacter(coreCatalog) });
  expect(off.items.some(({ id }) => id === 'cutlass' || id === 'field-plate')).toBe(false);
  expect(off.modifications).toEqual([]);
  expect(off.turnedOff['items:cutlass']).toMatchObject({ name: 'Cutlass' });
  const on = characterCatalog(coreCatalog, { ...createCharacter(coreCatalog), disabledSources: [] });
  expect(on.items.some(({ id }) => id === 'cutlass')).toBe(true);
  expect(on.items.some(({ id }) => id === 'field-plate')).toBe(true);
  expect(on.modifications.length).toBe(15);
  const owner = { ...createCharacter(coreCatalog), inventory: inventoryOf([owned('longsword', 'carried', { modification: 'razor-sharp' })]) };
  expect(inventoryIssues(characterCatalog(coreCatalog, owner), owner)[0]?.message).toContain("Adventurer's Armory 2");
});

it('does not duplicate the Adventurer\'s Armory reprints', () => {
  const names = new Map<string, string[]>();
  for (const entry of coreCatalog.items) names.set(entry.name.toLowerCase(), [...names.get(entry.name.toLowerCase()) ?? [], entry.id]);
  for (const [id, pack] of ledger) {
    const same = names.get(item(id).name.toLowerCase()) ?? [];
    expect([id, same.filter((other) => coreCatalog.sourceIdByKind.items[other] !== packs[pack])]).toEqual([id, []]);
  }
});

it('prices, weighs and names modified weapons and armor', () => {
  const sword = entry('longsword', { modification: 'razor-sharp' });
  expect(gp(customPrice(coreCatalog, sword))).toBe(1015);
  expect(customName(coreCatalog, sword)).toBe('Razor-sharp longsword');
  const magic = entry('longsword', { modification: 'razor-sharp', enhancement: 1 });
  expect(gp(customPrice(coreCatalog, magic))).toBe(3815);
  expect(customName(coreCatalog, magic)).toBe('+1 razor-sharp longsword');
  expect(customPrice(coreCatalog, entry('arrows', { modification: 'razor-sharp' }))).toBe(2005);
  expect(customPrice(coreCatalog, entry('arrows', { modification: 'razor-sharp' })) * 20).toBe(40100);
  expect(gp(customPrice(coreCatalog, entry('greatclub', { modification: 'brutally-weighted' })))).toBe(3005);
  expect(entryWeight(coreCatalog, entry('greatclub', { modification: 'brutally-weighted' }))).toBe(9);
  expect(customName(coreCatalog, entry('longsword', { modification: 'tactically-adapted', modificationChoice: 'trip' })))
    .toBe('Tactically adapted (trip) longsword');
  expect(customName(coreCatalog, entry('chain-shirt', { modification: 'nimble', material: 'mithral' }))).toBe('Nimble mithral chain shirt');
  expect(customName(coreCatalog, entry('chain-shirt', { kilt: true }))).toBe('Chain shirt with armored kilt');
  const razored = entry('leather', { modification: 'razored', spikes: true });
  expect(gp(customPrice(coreCatalog, razored))).toBe(1360);
  expect(entryWeight(coreCatalog, razored)).toBe(25);
  expect(entryWeight(coreCatalog, entry('leather', { modification: 'razored' }))).toBe(25);
});

it('refuses modifications that do not fit', () => {
  const problem = (itemId: string, custom: Partial<CustomEntry>) => validateCustomization(coreCatalog, entry(itemId, custom));
  expect(problem('club', { modification: 'razor-sharp' })).toBe('Razor-sharp needs a piercing or slashing weapon.');
  expect(problem('longbow', { modification: 'razor-sharp' })).toBe("Razor-sharp can't go on a projectile weapon; modify its ammunition instead.");
  expect(problem('longsword', { modification: 'brutally-weighted' })).toBe('Brutally weighted needs a bludgeoning melee weapon.');
  expect(problem('longsword', { modification: 'tactically-adapted' })).toBe('Choose a quality for Tactically adapted.');
  expect(problem('longsword', { modification: 'versatile-design' })).toBe('Choose a weapon group for Versatile design.');
  expect(problem('longsword', { modification: 'versatile-design', modificationChoice: 'bows' })).toBe('Melee weapons join a melee group.');
  expect(problem('alkenstar-fortress-plate', { material: 'mithral' })).toBe("Alkenstar fortress plate can't be made lighter.");
  expect(problem('alkenstar-fortress-plate', { material: 'singing-steel' })).toBe("Alkenstar fortress plate can't be made lighter.");
  expect(problem('full-plate', { kilt: true })).toBe('An armored kilt only adds to light or medium armor.');
  expect(problem('rosewood-armor', { spikes: true })).toBe('Rosewood armor already has spikes.');
  expect(problem('heavy-steel-shield', { modification: 'nimble' })).toBe('Nimble only fits armor.');
  expect(problem('longsword', { modification: 'tactically-adapted', modificationChoice: 'trip' })).toBeUndefined();
  expect(problem('longsword', { modification: 'versatile-design', modificationChoice: 'axes' })).toBeUndefined();
  expect(problem('arrows', { modification: 'jagged-hooks' })).toBeUndefined();
  expect(applicableModifications(coreCatalog, item('heavy-steel-shield'))).toEqual([]);
  expect(applicableModifications(coreCatalog, item('longsword')).map(({ id }) => id)).toEqual([
    'dual-balanced', 'jagged-hooks', 'razor-sharp', 'serrated-edge', 'tactically-adapted', 'versatile-design',
  ]);
});

it('shifts the proficiency category of modified weapons', () => {
  const context = (...proficiencies: string[]) => ({ raceId: 'human', proficiencies: new Set(proficiencies) });
  const fighter = context('simple-weapons', 'martial-weapons');
  const sword = item<Weapon>('longsword');
  const dagger = item<Weapon>('dagger');
  const razor = { modification: 'razor-sharp' };
  expect(isEntryProficient(coreCatalog, sword, razor, fighter)).toBe(false);
  expect(isEntryProficient(coreCatalog, sword, razor, context('martial-weapons', 'weapon-adept-razor-sharp'))).toBe(true);
  expect(isEntryProficient(coreCatalog, sword, razor, context('modified-longsword'))).toBe(true);
  expect(isEntryProficient(coreCatalog, dagger, razor, fighter)).toBe(true);
  expect(isEntryProficient(coreCatalog, dagger, razor, context('club', 'dagger', 'heavy-crossbow', 'light-crossbow', 'quarterstaff'))).toBe(false);
  expect(isEntryProficient(coreCatalog, item<Weapon>('greatclub'), { modification: 'brutally-weighted' }, fighter)).toBe(true);
  expect(isEntryProficient(coreCatalog, item<Weapon>('rhoka-sword'), { modification: 'serrated-edge' }, context('rhoka-sword'))).toBe(true);
  const line = weapons(character([held('longsword', razor)])).find(({ name }) => name === 'Razor-sharp longsword')!;
  expect(line.notes).toContain('Not proficient');
  expect(line.breakdown.attack).toContainEqual({ label: 'Not proficient', value: -4 });
  const adept = weapons(character([held('longsword', razor)], { feats: ['weapon-adept-razor-sharp'] })).find(({ name }) => name === 'Razor-sharp longsword')!;
  expect(adept.notes).not.toContain('Not proficient');
  const wizard = weapons(character([held('dagger', razor)], { classId: 'wizard' })).find(({ name }) => name === 'Razor-sharp dagger')!;
  expect(wizard.notes).toContain('Not proficient');
});

it('shows weapon modification effects on the attack line', () => {
  const adept = ['weapon-adept-brutally-weighted'];
  const line = (id: string, custom: Partial<Spec>, feats: string[] = []) => weapons(character([held(id, custom)], { feats }))[0]!;
  expect(line('club', { modification: 'brutally-weighted' }, adept).notes)
    .toContain('Brutally weighted: a creature you hit takes −2 CMD against bull rush, reposition and trip until the end of its next turn.');
  expect(line('dagger', { modification: 'jagged-hooks' }).notes).toContain('Jagged hooks: +2 damage on a confirmed critical (not multiplied)');
  expect(line('dagger', { modification: 'serrated-edge' }).notes).toContain('Serrated edge: take −2 on the attack; if it deals damage, 1 bleed (stacks to ×2)');
  expect(line('dagger', { modification: 'tactically-adapted', modificationChoice: 'trip' }).notes).toContain('Trip');
  const versatile = entry('dagger', { modification: 'versatile-design', modificationChoice: 'heavy-blades' });
  expect(weaponCustom(coreCatalog, item<Weapon>('dagger'), versatile).groups).toEqual(['light-blades', 'thrown', 'heavy-blades']);
  expect(weaponCustom(coreCatalog, item<Weapon>('longsword'), entry('longsword', { modification: 'tactically-adapted', modificationChoice: 'trip' })).special)
    .toEqual(['trip']);
  expect(customName(coreCatalog, versatile)).toBe('Versatile design (heavy blades) dagger');
});

it('lowers two-weapon penalties when both weapons are dual-balanced', () => {
  const choices = character([
    held('longsword', { modification: 'dual-balanced' }), owned('short-sword', 'equipped', { grip: 'off', modification: 'dual-balanced' }),
  ], { feats: ['two-weapon-fighting'] });
  const twoWeapon = summary(choices).equipment.twoWeapon!;
  expect(twoWeapon.penalties).toEqual([-1, -1]);
  expect(twoWeapon.rows).toContainEqual({ label: 'Dual-balanced', main: 1, off: 1 });
  const plain = summary(character([held('longsword', { modification: 'dual-balanced' }), owned('short-sword', 'equipped', { grip: 'off' })],
    { feats: ['two-weapon-fighting'] })).equipment.twoWeapon!;
  expect(plain.penalties).toEqual([-2, -2]);
});

it('counts razor-sharp edges and restores them on rest', () => {
  const spec = held('longsword', { modification: 'razor-sharp' });
  const line = weapons(character([spec]))[0]!;
  expect(line.razor).toEqual({ key: 'razor-sharp:e0', left: 4, max: 4 });
  expect(line.breakdown.damage).toContainEqual({ label: 'Razor-sharp', value: 1 });
  const session = spendRazorEdge(emptySession(), 'razor-sharp:e0', 4);
  expect(session.spentUses['razor-sharp:e0']).toBe(1);
  const spent = weapons(character([spec], { spent: session.spentUses }))[0]!;
  expect(spent.razor).toMatchObject({ left: 3, max: 4 });
  const dull = weapons(character([spec], { spent: { 'razor-sharp:e0': 4 } }))[0]!;
  expect(dull.razor).toMatchObject({ left: 0 });
  expect(dull.breakdown.damage.some(({ label }) => label === 'Razor-sharp')).toBe(false);
  expect(dull.notes).toContain('Edge dulled: whet it after rest.');
  expect(dull.damageBonus).toBe(line.damageBonus - 1);
  expect(spendRazorEdge({ ...emptySession(), spentUses: { 'razor-sharp:e0': 4 } }, 'razor-sharp:e0', 4).spentUses['razor-sharp:e0']).toBe(4);
  const rested = rest(coreCatalog, character([spec], { spent: { 'razor-sharp:e0': 4 } }), 0);
  expect(rested.session?.spentUses['razor-sharp:e0']).toBeUndefined();
});

it('changes armor statistics with modifications, the armored kilt and Armor Adept', () => {
  const wielder = (...proficiencies: string[]) => ({ classIds: new Set<string>(), proficiencies: new Set(proficiencies) });
  const stats = (id: string, custom: Partial<CustomEntry>, adept: string[] = []) => {
    const result = effectiveGear(coreCatalog, item<Armor>(id), entry(id, custom), wielder(...adept));
    return [result.bonus, result.maxDex, result.checkPenalty, result.category, gp(customPrice(coreCatalog, entry(id, custom))),
      entryWeight(coreCatalog, entry(id, custom))];
  };
  expect(stats('chain-shirt', { modification: 'nimble' })).toEqual([3, 6, -1, 'light', 1100, 30]);
  expect(stats('chain-shirt', { modification: 'nimble' }, ['armor-adept-nimble'])).toEqual([4, 6, -1, 'light', 1100, 30]);
  expect(stats('chain-shirt', { modification: 'double-plated' })).toEqual([5, 2, -2, 'medium', 1100, 45]);
  expect(stats('leather', { modification: 'deflecting' })).toEqual([2, 6, 0, 'light', 1010, 25]);
  expect(stats('leather', { modification: 'slumbering' })).toEqual([2, 6, -1, 'light', 510, 20]);
  expect(stats('chain-shirt', { kilt: true })).toEqual([5, 4, -2, 'medium', 120, 35]);
  expect(stats('chain-shirt', { modification: 'nimble', enhancement: 1 })).toEqual([4, 6, 0, 'light', 2750, 30]);
  expect(effectiveGear(coreCatalog, item<Armor>('leather'), entry('leather', { modification: 'deflecting' }), wielder('armor-adept-deflecting')).speedPenalty)
    .toBeUndefined();
  expect(effectiveGear(coreCatalog, item<Armor>('leather'), entry('leather', { modification: 'deflecting' }), wielder()).speedPenalty).toBe(5);
  const plate = effectiveGear(coreCatalog, item<Armor>('full-plate'), entry('full-plate', { modification: 'double-plated' }), wielder());
  expect(plate).toMatchObject({ category: 'heavy', needsAdept: 'Armor Adept (double-plated)' });
  expect(effectiveGear(coreCatalog, item<Armor>('full-plate'), entry('full-plate', { modification: 'double-plated' }), wielder('armor-adept-double-plated')).needsAdept)
    .toBeUndefined();
  const burnished = gearEffects(coreCatalog, item<Armor>('leather'), entry('leather', { modification: 'burnished' }), wielder());
  expect(burnished).toContainEqual({ kind: 'skill-modifier', skill: 'stealth', value: -10, vs: 'in bright or normal light' });
  expect(gearEffects(coreCatalog, item<Armor>('leather'), entry('leather', { modification: 'burnished' }), wielder('armor-adept-burnished'))).toEqual([]);
  expect(effectiveGear(coreCatalog, item<Armor>('leather'), entry('leather', { modification: 'jarring' }), wielder()).notes)
    .toEqual([expect.stringContaining('Power Attack'), ]);
});

it('slows, penalizes and notes modified armor on the sheet', () => {
  const speed = (custom: Partial<Spec>, id = 'leather', feats: string[] = []) => summary(character([owned(id, 'equipped', custom)], { feats })).stats.speed;
  expect(speed({ modification: 'deflecting' })).toBe(25);
  expect(speed({ modification: 'deflecting' }, 'leather', ['armor-adept-deflecting-nimble'])).toBe(30);
  expect(speed({ modification: 'double-plated' }, 'chain-shirt')).toBe(20);
  expect(speed({ modification: 'jarring' }, 'breastplate')).toBe(15);
  expect(speed({ kilt: true }, 'chain-shirt')).toBe(20);
  const plate = summary(character([held('longsword'), owned('full-plate', 'equipped', { modification: 'double-plated' })]));
  expect(plate.equipment.weapons[0]!.breakdown.attack).toContainEqual({ label: 'Armor or shield without proficiency', value: -6 });
  expect(plate.equipment.armor).toMatchObject({ needsAdept: 'Armor Adept (double-plated)' });
  const nimble = summary(character([owned('chain-shirt', 'equipped', { modification: 'nimble' })]));
  expect(nimble.acParts).toContainEqual({ label: 'Nimble chain shirt', value: 3 });
  const razored = weapons(character([owned('leather', 'equipped', { modification: 'razored' })])).find(({ key }) => key === 'armor-spikes')!;
  expect(razored.breakdown.attack).toContainEqual({ label: 'Masterwork', value: 1 });
  expect(weapons(character([owned('rosewood-armor', 'equipped')])).some(({ key }) => key === 'armor-spikes')).toBe(true);
});

it('needs Exotic Weapon Proficiency for the dwarven war-shield bash and notes the snarlshield disarm', () => {
  const bash = (choices: CharacterChoices) => weapons(choices).find(({ key }) => key === 'shield-bash')!;
  const human = bash(character([owned('dwarven-war-shield', 'equipped')]));
  expect(human).toMatchObject({ damageType: 'P or S', dice: '1d6' });
  expect(human.notes).toContain('Not proficient');
  expect(bash(character([owned('dwarven-war-shield', 'equipped')], { feats: ['exotic-weapon-proficiency-dwarven-war-shield'] })).notes)
    .not.toContain('Not proficient');
  expect(bash(character([owned('steel-snarlshield', 'equipped')])).notes).toContain('Disarm');
  const scarves = item<Armor>('varisian-dancing-scarves');
  expect(scarves.modes?.map(({ name }) => name)).toEqual(['Standing still', 'Moved 10 ft. this turn']);
  expect(gearEffects(coreCatalog, scarves, { ...entry(scarves.id), mode: 'moving' }))
    .toContainEqual({ kind: 'stat-modifier', stat: 'ac', value: 2, bonusType: 'armor' });
});

it('prices and applies singing steel and sunsilver', () => {
  const breastplate = entry('breastplate', { material: 'singing-steel' });
  expect(gp(customPrice(coreCatalog, breastplate))).toBe(9200);
  expect(effectiveGear(coreCatalog, item<Armor>('breastplate'), breastplate)).toMatchObject({
    category: 'light', bonus: 6, maxDex: 4, checkPenalty: -2, spellFailure: 20,
  });
  expect(gp(customPrice(coreCatalog, entry('longsword', { material: 'singing-steel' })))).toBe(6015);
  expect(gp(customPrice(coreCatalog, entry('longsword', { material: 'sunsilver' })))).toBe(415);
  expect(gp(customPrice(coreCatalog, entry('breastplate', { material: 'sunsilver' })))).toBe(1100);
  for (const material of ['singing-steel', 'sunsilver']) {
    const line = weapons(character([held('longsword', { material })]))[0]!;
    expect(line.notes).toContain('silver');
    expect(line.breakdown.damage).toContainEqual({ label: 'Silver', value: -1 });
    for (const id of ['arrows', 'quarterstaff', 'hide']) expect(validateCustomization(coreCatalog, entry(id, { material }))).toBeDefined();
  }
});

it('unpacks the Adventurer\'s Armory 2 kits with scrolls, wands and customized items', () => {
  const buy = (id: string) => ok(acquire(inventoryOf([], 1000000), coreCatalog, { itemId: id, quantity: 1, size: 'medium' }, ids()));
  const bravo = buy('daring-bravo-package');
  const names = bravo.entries.map((value) => customName(coreCatalog, value));
  expect(names).toEqual(expect.arrayContaining(['Masterwork chain shirt', 'Masterwork rapier', 'Alchemical silver dagger']));
  expect(bravo.log.at(-1)!.label).toBe('Bought Daring bravo package; not included as items: 50 gp of jewelry, 5 gp');
  const adept = buy('arcane-adept-package');
  expect(adept.entries.find(({ itemId }) => itemId === 'wand')).toMatchObject({ spellId: 'mage-armor', casterLevel: 1, usesLeft: 16 });
  expect(adept.entries.find(({ spellId }) => spellId === 'glitterdust')).toMatchObject({ itemId: 'scroll', casterLevel: 3, spellKind: 'arcane' });
  expect(adept.entries.some(({ itemId }) => itemId === 'quarterstaff')).toBe(true);
  expect(buy('elemental-explorers-kit-arcane').entries.find(({ spellId }) => spellId === 'plane-shift')).toMatchObject({ spellKind: 'arcane' });
  expect(buy('elemental-explorers-kit-divine').entries.find(({ spellId }) => spellId === 'plane-shift')).toMatchObject({ spellKind: 'divine' });
});

it('only names catalog items, spells and legal customizations in kits', () => {
  for (const kit of coreCatalog.items.filter((value): value is Gear & { kit: NonNullable<Gear['kit']> } => value.type === 'gear' && Boolean(value.kit))) {
    for (const content of kit.kit) {
      const contained = item(content.item);
      expect([kit.id, content.item, Boolean(contained)]).toEqual([kit.id, content.item, true]);
      if (content.spell) {
        const spell = coreCatalog.spells.find(({ id }) => id === content.spell);
        expect([kit.id, content.spell, Boolean(spell)]).toEqual([kit.id, content.spell, true]);
        const form = contained.type === 'spell-item' ? contained.form : 'potion';
        expect([kit.id, content.spell, Boolean(spellItemBasis(coreCatalog, spell!, form, content.kind))]).toEqual([kit.id, content.spell, true]);
      }
      if (content.custom) expect([kit.id, content.item, validateCustomization(coreCatalog, entry(content.item, content.custom))]).toEqual([kit.id, content.item, undefined]);
    }
  }
});

it('generates the weapon, Armor Adept, Weapon Adept and Modified Weapon Proficiency feats', () => {
  const feats = new Set(coreCatalog.feats.map(({ id }) => id));
  const bases = coreCatalog.items.filter((value): value is Weapon => value.type === 'weapon' && !value.fixed && value.damage !== null);
  for (const weapon of bases) expect([weapon.id, feats.has(`modified-weapon-proficiency-${weapon.id}`)]).toEqual([weapon.id, true]);
  const modified = coreCatalog.feats.filter(({ parameter }) => parameter?.baseId === 'modified-weapon-proficiency');
  expect(modified.length).toBe(bases.length);
  expect(modified.find(({ id }) => id === 'modified-weapon-proficiency-longsword')).toMatchObject({
    name: 'Modified Weapon Proficiency (Longsword)', prerequisites: [{ kind: 'proficiency', id: 'longsword' }],
    effects: [{ kind: 'proficiency', id: 'modified-longsword' }],
  });
  const oneWeapon = ['weapon-focus', 'greater-weapon-focus', 'weapon-specialization', 'greater-weapon-specialization', 'improved-critical',
    'dazzling-display', 'deadly-stroke', 'penetrating-strike', 'greater-penetrating-strike', 'shatter-defenses'];
  const added = ledger.filter(([id]) => item(id).type === 'weapon').map(([id]) => item<Weapon>(id));
  for (const weapon of added) {
    if (weapon.proficiency !== 'simple') expect([weapon.id, feats.has(`${weapon.proficiency}-weapon-proficiency-${weapon.id}`)]).toEqual([weapon.id, true]);
    for (const base of oneWeapon) expect([weapon.id, base, feats.has(`${base}-${weapon.id}`)]).toEqual([weapon.id, base, weapon.damage !== null]);
  }
  expect(feats.has('exotic-weapon-proficiency-dwarven-war-shield')).toBe(true);
  expect(coreCatalog.feats.filter(({ id }) => id.startsWith('armor-adept-')).length).toBe(28);
  expect(coreCatalog.feats.find(({ id }) => id === 'armor-adept-deflecting-nimble')).toMatchObject({
    name: 'Armor Adept (Deflecting and Nimble)',
    effects: [{ kind: 'proficiency', id: 'armor-adept-deflecting' }, { kind: 'proficiency', id: 'armor-adept-nimble' }],
  });
  expect(coreCatalog.feats.filter(({ id }) => id.startsWith('weapon-adept-')).length).toBe(7);
  for (const id of ['sly-draw', 'splash-weapon-mastery', 'creative-armorsmith', 'creative-weaponsmith', 'modification-master', 'modification-trainer',
    'darting-viper', 'dorn-dergar-master', 'hook-fighter', 'improvisational-healer', 'tool-optimizer']) expect([id, feats.has(id)]).toEqual([id, true]);
  const tricks = coreCatalog.feats.filter(({ id }) => id.startsWith('equipment-trick-'));
  expect(tricks.map(({ id }) => id).sort()).toEqual(['heavy-blade-scabbard', 'instrument', 'ladder', 'lantern', 'mirror', 'pole', 'shield',
    'smokestick', 'tanglefoot-bag', 'thunderstone'].map((group) => `equipment-trick-${group}`));
  expect(tricks.find(({ id }) => id === 'equipment-trick-mirror')?.note).toContain('Reflect Gaze');
});

it('adds the Equipment trait list, Extremely Fashionable and Well-Provisioned Adventurer', () => {
  const equipment = coreCatalog.choiceOptions.filter(({ traitList }) => traitList === 'equipment');
  expect(equipment.length).toBe(14);
  expect(equipment.every(({ id }) => id.startsWith('aa-trait-') || id === 'aa2-trait-well-provisioned-adventurer')).toBe(true);
  expect(coreCatalog.choiceOptions.find(({ id }) => id === 'aa2-trait-amiable-briber')).toMatchObject({
    traitList: 'social', prerequisites: [{ kind: 'special', note: 'Absalom' }],
  });
  expect(coreCatalog.choiceGrants.find(({ id }) => id === 'aa-trait-extremely-fashionable-choice')).toBeDefined();
  expect(coreCatalog.choiceOptions.find(({ id }) => id === 'aa-trait-extremely-fashionable-bluff')).toMatchObject({
    grantId: 'aa-trait-extremely-fashionable-choice', effects: [{ kind: 'class-skill', skill: 'bluff' }],
  });
  const provisioned = coreCatalog.features.find(({ id }) => id === 'aa2-trait-well-provisioned-adventurer')!;
  expect(startingWealthAdjustment(provisioned.effects.map((effect) => ({ effect, source: provisioned.name, origin: {} as never }))).fixedCp).toBe(0);
});

it('adds the Adventurer\'s Armory 2 spells to the class lists with their texts', () => {
  const spell = (id: string) => coreCatalog.spells.find((value) => value.id === id);
  expect(spell('allied-cloak')).toMatchObject({ school: 'abjuration', levels: { bard: 3, magus: 3, sorcerer: 3, wizard: 3 } });
  expect(spell('restful-cloak')).toMatchObject({ school: 'conjuration', subschool: 'healing', levels: { cleric: 2, druid: 2, oracle: 2, paladin: 2, ranger: 2 } });
  expect(spell('surefoot-boots')?.levels).toEqual({ druid: 2, ranger: 2, shaman: 2 });
  const texts = allSpellTexts();
  for (const id of ['allied-cloak', 'billowing-skirt', 'grappling-scarf', 'restful-cloak', 'sculpted-cape', 'surefoot-boots']) {
    expect(texts.get(id)).toMatchObject({ range: 'personal', castingTime: '1 standard action' });
  }
});

it('prices the orc hornbow as a composite bow', () => {
  expect(unitPrice(item('orc-hornbow'), 2)).toBe(33000);
});

it('round-trips modifications and the armored kilt through file exports', () => {
  const storage = createCharacterStorage({ rulesetVersion: 'pf1e:level-1:2', sourceVersions: { core: '1.0.0' } });
  const choices = character([held('longsword', { modification: 'tactically-adapted', modificationChoice: 'trip' }), owned('chain-shirt', 'equipped', { kilt: true })]);
  const file = (value: CharacterChoices) => JSON.stringify(exportDocument(storage.exportRecord('aa', value), '1.0.0', new Date('2026-12-03T12:00:00Z')));
  expect(storage.readImport(file(choices))).toEqual({ ok: true, choices });
  const broken = JSON.parse(file(choices));
  broken.record.choices.inventory.entries[0].modification = 7;
  expect(storage.readImport(JSON.stringify(broken)).ok).toBe(false);
});

it('checks ammunition damage, ammunition weight, a kilted double-plated suit and barding', () => {
  expect(validateCustomization(coreCatalog, entry('sling-bullets', { modification: 'razor-sharp' }))).toBe('Razor-sharp needs a piercing or slashing weapon.');
  expect(applicableModifications(coreCatalog, item('sling-bullets')).map(({ id }) => id)).toEqual([]);
  expect(validateCustomization(coreCatalog, entry('arrows', { modification: 'razor-sharp' }))).toBeUndefined();
  expect(entryWeight(coreCatalog, entry('arrows', { modification: 'jagged-hooks' }))).toBeCloseTo(0.17);
  const kilted = effectiveGear(coreCatalog, item<Armor>('chain-shirt'), entry('chain-shirt', { modification: 'double-plated', kilt: true }),
    { classIds: new Set<string>(), proficiencies: new Set<string>() });
  expect(kilted).toMatchObject({ category: 'heavy', needsAdept: 'Armor Adept (double-plated)' });
  expect(validateCustomization(coreCatalog, entry('leather', { barding: 'medium', modification: 'nimble' }))).toBe("Barding can't take a modification or an armored kilt.");
});
