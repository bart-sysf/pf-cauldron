import { expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { characterCatalog } from '../src/catalog/character-catalog';
import { coreCatalog } from '../src/catalog/core';
import { loadCatalog } from '../src/catalog/load';
import type { Item, Weapon } from '../src/catalog/types';
import { createCharacter, evaluateCharacter, type CharacterChoices, type InventoryEntry } from '../src/engine/character';
import { customName, customPrice, validateCustomization, type CustomEntry } from '../src/engine/customization';
import { allowedGrips, customize, equip, isWearable, suggestedLocation, wear, wornSlotFor } from '../src/engine/inventory';
import { isWeaponProficient } from '../src/engine/proficiency';
import { combatSummary } from '../src/engine/progression';
import { inventoryOf, owned } from './helpers';

type Spec = Omit<InventoryEntry, 'key'>;
let counter = 0;
const ids = () => ({ key: `k${++counter}`, id: `t${counter}`, at: `2026-12-03T00:00:${String(counter % 60).padStart(2, '0')}Z` });
const item = (id: string) => coreCatalog.items.find((value) => value.id === id) as Item;
const feat = (id: string) => coreCatalog.feats.find((value) => value.id === id);
const entry = (itemId: string, custom: Partial<CustomEntry> = {}): CustomEntry => ({ itemId, size: 'medium', ...custom });

function character(entries: Spec[], options: { raceId?: string; classId?: string; feats?: string[]; disabledSources?: string[] } = {}): CharacterChoices {
  const raceId = options.raceId ?? 'human';
  const classId = options.classId ?? 'fighter';
  const [first, second] = options.feats ?? [];
  return {
    ...createCharacter(), creationStep: null, generation: { method: 'manual' as const },
    raceId, classId, favoredClassIds: [classId],
    baseScores: { str: 14, dex: 12, con: 12, int: 10, wis: 10, cha: 10 },
    picks: {
      ...(raceId === 'human' ? { 'human-adjustment': ['racial-con'] } : {}),
      ...(first ? { 'human-bonus': [first] } : {}),
      ...(second && classId === 'fighter' ? { 'fighter-bonus:fighter:1': [second] } : {}),
    },
    inventory: inventoryOf(entries, 100000),
    disabledSources: options.disabledSources ?? [],
  };
}
const view = (choices: CharacterChoices) => {
  const catalog = characterCatalog(coreCatalog, choices);
  return combatSummary(catalog, choices, evaluateCharacter(catalog, choices).progression).equipment;
};
const lines = (choices: CharacterChoices) => view(choices).weapons;
const line = (choices: CharacterChoices, name: string) => lines(choices).find((value) => value.name === name);
const shield = (id: string, extra: Partial<Spec> = {}) => owned(id, 'equipped', extra);
const held = (id: string, extra: Partial<Spec> = {}) => owned(id, 'equipped', { grip: 'main', ...extra });
const worn = (id: string, slot: InventoryEntry['worn']) => owned(id, 'equipped', { worn: slot });

it('loads the Ultimate Intrigue wrist launchers', () => {
  expect(item('wrist-launcher')).toMatchObject({
    name: 'Wrist launcher', type: 'weapon', price: 20000, weight: 1, proficiency: 'exotic', category: 'ranged',
    damage: null, critical: null, range: 20, damageType: 'P', hands: 1, strength: 'none', ammo: 'featherweight-dart', groups: [], made: ['metal'],
    note: expect.any(String),
  });
  expect(item('heavy-wrist-launcher')).toMatchObject({
    name: 'Heavy wrist launcher', type: 'weapon', price: 25000, weight: 2, proficiency: 'exotic', category: 'ranged',
    damage: { small: '1d3', medium: '1d4' }, critical: { threat: 19, multiplier: 2 }, range: 30, damageType: 'P', hands: 1,
    strength: 'none', ammo: 'crossbow-bolts', groups: [], made: ['metal'],
  });
  expect(item('featherweight-dart')).toMatchObject({ type: 'ammunition', bundle: 10, countsAs: 'blowgun-darts', made: ['metal'] });
  expect(coreCatalog.sourceIdByKind.items['wrist-launcher']).toBe('ui');
});

it('loads every other ledger record with its stats', () => {
  expect(item('spring-blade')).toMatchObject({
    name: 'Spring blade', type: 'weapon', price: 7000, weight: 1, proficiency: 'simple', category: 'light',
    damage: { small: '1d3', medium: '1d4' }, critical: { threat: 20, multiplier: 2 }, range: 10, damageType: 'P or S', hands: 1, strength: 'full',
  });
  // The ledger prices ammunition per bundle; the catalog stores one piece.
  expect(item('featherweight-dart')).toMatchObject({ price: 10, weight: 0 });
  expect(item('iron-tipped-distance-arrows')).toMatchObject({
    name: 'Arrow, iron-tipped distance', type: 'ammunition', price: 5, weight: 0.2, bundle: 20, countsAs: 'arrows', made: ['metal', 'wood'],
  });
  expect(coreCatalog.sourceIdByKind.items['iron-tipped-distance-arrows']).toBe('uc');
  expect(item('heartstake-bolts')).toMatchObject({
    name: 'Bolts, heartstake', type: 'ammunition', price: 2000, weight: 0.6, bundle: 5, countsAs: 'crossbow-bolts', made: ['wood'],
  });
  const arg: [string, Partial<Weapon>][] = [
    ['dwarven-double-waraxe', { price: 6000, weight: 12, proficiency: 'exotic', category: 'one-handed', damage: { small: '1d8', medium: '1d10' }, critical: { threat: 20, multiplier: 3 }, damageType: 'S', hands: 1, strength: 'full' }],
    ['dwarven-longaxe', { price: 5000, weight: 14, proficiency: 'exotic', category: 'two-handed', damage: { small: '1d10', medium: '1d12' }, critical: { threat: 20, multiplier: 3 }, damageType: 'S', special: ['reach'], hands: 2 }],
    ['dwarven-longhammer', { price: 7000, weight: 20, proficiency: 'exotic', category: 'two-handed', damage: { small: '1d10', medium: '2d6' }, critical: { threat: 20, multiplier: 3 }, damageType: 'B', special: ['reach'], hands: 2 }],
    ['dwarven-boulder-helmet', { price: 2000, weight: 10, proficiency: 'exotic', category: 'light', damage: { small: '1d3', medium: '1d4' }, critical: { threat: 20, multiplier: 2 }, damageType: 'B', wornAttack: 'head' }],
    ['jolting-dart', { price: 10000, weight: 0.5, proficiency: 'martial', category: 'ranged', damage: { small: '1d3', medium: '1d4' }, critical: { threat: 20, multiplier: 2 }, range: 20, damageType: 'P', consumable: true, hands: 1, strength: 'full' }],
    ['sea-knife', { price: 800, weight: 1, proficiency: 'martial', category: 'light', damage: { small: '1d3', medium: '1d4' }, critical: { threat: 19, multiplier: 2 }, damageType: 'S', wornAttack: 'feet', attackModifier: -2 }],
    ['ratfolk-tailblade', { price: 1100, weight: 0.5, proficiency: 'martial', category: 'light', damage: { small: '1d2', medium: '1d3' }, critical: { threat: 20, multiplier: 2 }, damageType: 'S', wornAttack: 'tail' }],
  ];
  for (const [id, stats] of arg) {
    expect(item(id), id).toMatchObject({ type: 'weapon', groups: [], made: ['metal'], ...stats });
    expect(coreCatalog.sourceIdByKind.items[id], id).toBe('arg');
  }
  expect(coreCatalog.sourceIdByKind.items['heartstake-bolts']).toBe('arg');
  for (const id of ['spring-blade', 'heavy-wrist-launcher', 'featherweight-dart']) expect(coreCatalog.sourceIdByKind.items[id]).toBe('ui');
});

it('gives the light, heavy and klar shields bash profiles and leaves bucklers, towers and madu without one', () => {
  for (const id of ['light-wooden-shield', 'light-steel-shield', 'light-wooden-quickdraw-shield', 'light-steel-quickdraw-shield']) {
    expect(item(id), id).toMatchObject({ bash: { category: 'light', damage: { small: '1d2', medium: '1d3' }, spiked: { small: '1d3', medium: '1d4' }, damageType: 'B', groups: ['close'] } });
  }
  for (const id of ['heavy-wooden-shield', 'heavy-steel-shield']) {
    expect(item(id), id).toMatchObject({ bash: { category: 'one-handed', damage: { small: '1d3', medium: '1d4' }, spiked: { small: '1d4', medium: '1d6' }, damageType: 'B', groups: ['close'] } });
  }
  expect(item('klar')).toMatchObject({ bash: { category: 'light', damage: { small: '1d4', medium: '1d6' }, damageType: 'S', groups: ['heavy-blades', 'close'] } });
  expect((item('klar') as { bash?: { spiked?: unknown } }).bash?.spiked).toBeUndefined();
  for (const id of ['buckler', 'tower-shield', 'madu-leather', 'madu-steel']) {
    const value = coreCatalog.items.find((candidate) => candidate.id === id) as { bash?: unknown } | undefined;
    if (value) expect(value.bash, id).toBeUndefined();
  }
});

it('shows a shield bash with full Strength when it is the only attack', () => {
  const bash = line(character([shield('heavy-steel-shield')]), 'Shield bash');
  expect(bash).toMatchObject({ hit: 3, damage: '1d4+2', critical: '×2', damageType: 'B', inHand: true });
  expect(bash!.notes).toContain("Loses the shield's AC bonus until your next turn");
});

it('shows a spiked shield bash and uses it as the off-hand weapon beside a longsword', () => {
  expect(line(character([shield('heavy-steel-shield', { spikes: true })]), 'Spiked shield bash'))
    .toMatchObject({ hit: 3, damage: '1d6+2', damageType: 'P' });
  const result = view(character([held('longsword'), shield('heavy-steel-shield', { spikes: true })]));
  const bash = result.weapons.find(({ name }) => name === 'Spiked shield bash');
  expect(bash).toMatchObject({ hit: 3, damage: '1d6+1' });
  expect(result.twoWeapon).toMatchObject({ light: false, penalties: [-6, -10], attacks: [-3, -7] });
  expect(result.twoWeapon!.main.name).toBe('Longsword');
  expect(result.twoWeapon!.off).toMatchObject({ name: 'Spiked shield bash', damage: '1d6+1' });
  const light = view(character([held('longsword'), shield('light-steel-shield')]));
  expect(light.twoWeapon).toMatchObject({ light: true, penalties: [-4, -8] });
  expect(light.twoWeapon!.off).toMatchObject({ name: 'Shield bash', damage: '1d3+1' });
});

it('bashes with the klar and not with a buckler or tower shield', () => {
  expect(line(character([shield('klar')]), 'Shield bash')).toMatchObject({ hit: 3, damage: '1d6+2', damageType: 'S', category: 'light' });
  for (const id of ['buckler', 'tower-shield']) {
    expect(lines(character([shield(id)])).filter(({ name }) => name.includes('bash')), id).toEqual([]);
  }
});

it('keeps the shield AC with Improved Shield Bash and leaves the shield enhancement off the bash', () => {
  const bash = line(character([shield('heavy-steel-shield', { enhancement: 1 })], { feats: ['improved-shield-bash'] }), 'Shield bash');
  expect(bash).toMatchObject({ hit: 3, damage: '1d4+2' });
  expect(bash!.notes).toContain("Keeps the shield's AC bonus (Improved Shield Bash)");
  expect(bash!.notes).not.toContain("Loses the shield's AC bonus until your next turn");
});

it('takes the nonproficient penalty on a bash without martial weapons', () => {
  const bash = line(character([shield('heavy-steel-shield')], { classId: 'cleric' }), 'Shield bash');
  expect(bash).toMatchObject({ hit: -2 });
  expect(bash!.notes).toContain('Not proficient');
});

it('attacks with armor spikes and uses them off hand beside a longsword', () => {
  const spikes = line(character([shield('chain-shirt', { spikes: true })]), 'Armor spikes');
  expect(spikes).toMatchObject({ hit: 3, damage: '1d6+2', damageType: 'P', critical: '×2', category: 'light' });
  expect(spikes!.notes).toContain('Also deals damage on a successful grapple');
  expect(line(character([shield('chain-shirt', { spikes: true, enhancement: 1 })]), 'Armor spikes')).toMatchObject({ hit: 3, damage: '1d6+2' });
  const result = view(character([held('longsword'), shield('chain-shirt', { spikes: true })]));
  expect(result.twoWeapon).toMatchObject({ light: true, penalties: [-4, -8] });
  expect(result.twoWeapon!.off).toMatchObject({ name: 'Armor spikes', damage: '1d6+1' });
});

it('customizes a throwing shield', () => {
  expect(customPrice(coreCatalog, entry('light-steel-shield', { throwing: true }))).toBe(customPrice(coreCatalog, entry('light-steel-shield')) + 5000);
  expect(validateCustomization(coreCatalog, entry('buckler', { throwing: true }))).toBe('Only a light or heavy shield can be a throwing shield.');
  expect(validateCustomization(coreCatalog, entry('tower-shield', { throwing: true }))).toBe('Only a light or heavy shield can be a throwing shield.');
  expect(validateCustomization(coreCatalog, entry('heavy-steel-shield', { throwing: true }))).toBeUndefined();
  expect(customName(coreCatalog, entry('light-steel-shield', { throwing: true }))).toBe('Throwing light steel shield');
  const choices = character([owned('light-steel-shield', 'carried')]);
  const key = choices.inventory!.entries[0]!.key;
  const outcome = customize(choices.inventory!, coreCatalog, key, { throwing: true }, {}, ids());
  expect(outcome.ok && outcome.inventory.coins).toBe(100000 - 5000);
  const thrown = line(character([shield('light-steel-shield', { throwing: true })]), 'Thrown shield');
  expect(thrown).toMatchObject({ hit: -2, damage: '1d6+2', damageType: 'B', range: 20, kind: 'thrown', critical: '×2' });
  expect(thrown!.notes).toContain('Not proficient');
  const proficient = line(character([shield('light-steel-shield', { throwing: true })], { feats: ['exotic-weapon-proficiency-throwing-shield'] }), 'Thrown shield');
  expect(proficient).toMatchObject({ hit: 2 });
  expect(proficient!.notes).not.toContain('Not proficient');
});

it('customizes a javelin with an amentum', () => {
  expect(customPrice(coreCatalog, entry('javelin', { amentum: true }))).toBe(customPrice(coreCatalog, entry('javelin')));
  expect(validateCustomization(coreCatalog, entry('longsword', { amentum: true }))).toBe('An amentum fits a javelin.');
  expect(customName(coreCatalog, entry('javelin', { amentum: true }))).toBe('Javelin with amentum');
  const wound = line(character([held('javelin', { amentum: true })]), 'Javelin with amentum');
  expect(wound).toMatchObject({ range: 50, hit: 2 });
  expect(wound!.notes).toContain('Winding the amentum takes a full-round action');
  expect(line(character([held('javelin')]), 'Javelin')).toMatchObject({ range: 30 });
  const cleric = line(character([held('javelin', { amentum: true })], { classId: 'cleric' }), 'Javelin with amentum');
  expect(cleric).toMatchObject({ hit: -3 });
  expect(cleric!.notes).toContain('Not proficient');
  expect(line(character([held('javelin')], { classId: 'cleric' }), 'Javelin')).toMatchObject({ hit: 1 });
});

it('wears the worn weapons only in their slots', () => {
  const knife = item('sea-knife');
  expect(isWearable(knife)).toBe(true);
  expect(wornSlotFor(knife)).toBe('feet');
  expect(wornSlotFor(item('dwarven-boulder-helmet'))).toBe('head');
  expect(wornSlotFor(item('ratfolk-tailblade'))).toBe('other');
  expect(allowedGrips(knife as Weapon)).toEqual([]);
  const choices = character([owned('sea-knife', 'carried')]);
  const key = choices.inventory!.entries[0]!.key;
  expect(wear(choices.inventory!, coreCatalog, key, 'hands')).toEqual({ ok: false, message: 'Wear Sea-knife on the feet.' });
  expect(equip(choices.inventory!, coreCatalog, key, 'main')).toEqual({ ok: false, message: 'Sea-knife is worn, not held.' });
  expect(suggestedLocation(choices.inventory!.entries[0]!, knife, choices.inventory!, coreCatalog)).toEqual({ kind: 'wear', slot: 'feet' });
  const outcome = wear(choices.inventory!, coreCatalog, key, 'feet');
  expect(outcome.ok && outcome.inventory.entries[0]).toMatchObject({ location: 'equipped', worn: 'feet' });
});

it('attacks with the sea-knife at −2 and keeps both hands free', () => {
  const alone = line(character([worn('sea-knife', 'feet')]), 'Sea-knife');
  expect(alone).toMatchObject({ hit: 1, damage: '1d4+2', critical: '19–20/×2', inHand: true });
  expect(alone!.breakdown.attack).toContainEqual({ label: 'Weapon', value: -2 });
  const both = view(character([worn('sea-knife', 'feet'), held('longsword'), held('dagger', { grip: 'off' })]));
  expect(both.weapons.find(({ name }) => name === 'Sea-knife')).toMatchObject({ hit: 1, damage: '1d4+1' });
  expect(both.weapons.find(({ name }) => name === 'Longsword')).toBeDefined();
  expect(both.weapons.find(({ name }) => name === 'Dagger')).toBeDefined();
});

it('attacks with the boulder helmet, proficient for dwarves', () => {
  const human = line(character([worn('dwarven-boulder-helmet', 'head')]), 'Dwarven boulder helmet');
  expect(human).toMatchObject({ hit: -1, damage: '1d4+2', damageType: 'B' });
  expect(human!.notes).toContain('Not proficient');
  const dwarf = line(character([worn('dwarven-boulder-helmet', 'head')], { raceId: 'dwarf' }), 'Dwarven boulder helmet');
  expect(dwarf).toMatchObject({ hit: 3 });
  expect(dwarf!.notes).not.toContain('Not proficient');
});

it('treats the ratfolk tailblade as a natural attack', () => {
  expect(line(character([worn('ratfolk-tailblade', 'other')]), 'Ratfolk tailblade')).toMatchObject({ hit: 3, damage: '1d3+3', category: 'light' });
  const secondary = line(character([worn('ratfolk-tailblade', 'other'), held('longsword')]), 'Ratfolk tailblade');
  expect(secondary).toMatchObject({ hit: -2, damage: '1d3+1' });
});

it('covers the wrist launchers with hand crossbow proficiency and the dwarven weapons with familiarity', () => {
  for (const id of ['wrist-launcher', 'heavy-wrist-launcher']) {
    expect(isWeaponProficient(coreCatalog, id, { proficiencies: new Set(['hand-crossbow']) }), id).toBe(true);
    expect(isWeaponProficient(coreCatalog, id, { proficiencies: new Set(['martial-weapons', 'simple-weapons']) }), id).toBe(false);
  }
  for (const id of ['dwarven-double-waraxe', 'dwarven-longaxe', 'dwarven-longhammer', 'dwarven-boulder-helmet']) {
    expect(isWeaponProficient(coreCatalog, id, { raceId: 'dwarf', proficiencies: new Set(['martial-weapons']) }), id).toBe(true);
    expect(isWeaponProficient(coreCatalog, id, { raceId: 'human', proficiencies: new Set(['martial-weapons']) }), id).toBe(false);
  }
});

it('grants proficiency through the new Exotic and Martial Weapon Proficiency feats', () => {
  expect(feat('exotic-weapon-proficiency-dwarven-longaxe')).toMatchObject({
    name: 'Exotic Weapon Proficiency (Dwarven longaxe)', category: 'combat',
    parameter: { kind: 'weapon', baseId: 'exotic-weapon-proficiency', target: 'dwarven-longaxe' },
    prerequisites: [{ kind: 'minimum-bab', value: 1 }], effects: [{ kind: 'proficiency', id: 'dwarven-longaxe' }],
  });
  expect(feat('martial-weapon-proficiency-sea-knife')).toMatchObject({ prerequisites: [], effects: [{ kind: 'proficiency', id: 'sea-knife' }] });
  expect(feat('exotic-weapon-proficiency-throwing-shield')).toBeDefined();
  const longaxe = (feats: string[]) => line(character([owned('dwarven-longaxe', 'equipped', { grip: 'two-handed' })], { feats }), 'Dwarven longaxe')!;
  expect(longaxe([]).notes).toContain('Not proficient');
  expect(longaxe(['exotic-weapon-proficiency-dwarven-longaxe']).notes).not.toContain('Not proficient');
  const tail = (feats: string[]) => line(character([worn('ratfolk-tailblade', 'other')], { classId: 'cleric', feats }), 'Ratfolk tailblade')!;
  expect(tail([]).notes).toContain('Not proficient');
  expect(tail(['martial-weapon-proficiency-ratfolk-tailblade']).notes).not.toContain('Not proficient');
});

it('adds a proficiency feat for every Ultimate Equipment base weapon and one-weapon feats for the new weapons', () => {
  const ue = coreCatalog.items.filter((value): value is Weapon => value.type === 'weapon' && !value.fixed
    && coreCatalog.sourceIdByKind.items[value.id] === 'ue' && value.proficiency !== 'simple');
  const missing = ue.filter((weapon) => !feat(`${weapon.proficiency}-weapon-proficiency-${weapon.id}`) && !weapon.firearm);
  expect(missing.map(({ id }) => id)).toEqual([]);
  const newWeapons = ['wrist-launcher', 'heavy-wrist-launcher', 'spring-blade', 'dwarven-double-waraxe', 'dwarven-longaxe', 'dwarven-longhammer',
    'dwarven-boulder-helmet', 'jolting-dart', 'sea-knife', 'ratfolk-tailblade'];
  for (const id of newWeapons) {
    for (const base of ['weapon-focus', 'greater-weapon-focus', 'weapon-specialization', 'greater-weapon-specialization', 'improved-critical',
      'dazzling-display', 'deadly-stroke', 'penetrating-strike', 'greater-penetrating-strike', 'shatter-defenses']) {
      expect(feat(`${base}-${id}`), `${base}-${id}`).toBeDefined();
    }
  }
  expect(feat('weapon-focus-featherweight-dart')).toBeUndefined();
  expect(coreCatalog.sourceIdByKind.feats['weapon-focus-sea-knife']).toBe('arg');
  expect(coreCatalog.sourceIdByKind.feats['weapon-focus-wrist-launcher']).toBe('ui');
  expect(coreCatalog.sourceIdByKind.feats['exotic-weapon-proficiency-throwing-shield']).toBe('uc');
});

it('counts the new ammunition for its weapons', () => {
  const ammo = (weapon: string, ammunition: string, quantity: number) =>
    lines(character([held(weapon, weapon === 'longbow' ? { grip: 'two-handed' } : {}), owned(ammunition, 'carried', { quantity })]))[0]!.ammo;
  expect(ammo('wrist-launcher', 'featherweight-dart', 10)).toEqual({ name: 'Featherweight dart', quantity: 10 });
  expect(ammo('blowgun', 'featherweight-dart', 10)).toEqual({ name: 'Blowgun darts', quantity: 10 });
  expect(ammo('heavy-wrist-launcher', 'heartstake-bolts', 5)).toEqual({ name: 'Crossbow bolts', quantity: 5 });
  expect(ammo('longbow', 'iron-tipped-distance-arrows', 20)).toEqual({ name: 'Arrows', quantity: 20 });
});

it('hides the new items when their source is off and flags owned ones', () => {
  for (const [source, id] of [['ui', 'wrist-launcher'], ['arg', 'sea-knife'], ['uc', 'iron-tipped-distance-arrows']] as const) {
    const off = characterCatalog(coreCatalog, { ...createCharacter(), disabledSources: [source] });
    expect(off.items.some((value) => value.id === id), id).toBe(false);
  }
  const choices = character([owned('wrist-launcher', 'carried')], { disabledSources: ['ui'] });
  const result = evaluateCharacter(characterCatalog(coreCatalog, choices), choices);
  expect(result.mechanicalIssues.find(({ field }) => field === 'inventory:e0')?.message).toContain('Wrist launcher comes from Pathfinder RPG Ultimate Intrigue');
});

it('leaves characters without the new gear unchanged', () => {
  expect(lines(character([held('longsword')])).map(({ name }) => name)).toEqual(['Longsword']);
  expect(lines(character([held('longsword'), shield('buckler')])).map(({ name }) => name)).toEqual(['Longsword']);
  expect(view(character([held('longsword'), shield('buckler')])).twoWeapon).toBeUndefined();
});

it('rejects a worn weapon that needs two hands or is ranged', () => {
  const root = new URL('../src/data/pf1e/core/', import.meta.url);
  const files = Object.fromEntries(readdirSync(root).filter((name) => name.endsWith('.yaml'))
    .map((name) => [`core/${name}`, readFileSync(new URL(name, root), 'utf8')]));
  const bad = (fields: string) => `kind: items\nentries:\n  - { id: test-worn, name: Test, type: weapon, price: 1, weight: 1, proficiency: martial, ${fields}, damage: { small: "1d3", medium: "1d4" }, critical: { threat: 20, multiplier: 2 }, damageType: B, special: [], strength: full, groups: [], made: [metal], wornAttack: head }\n`;
  expect(() => loadCatalog({ ...files, 'core/test.yaml': bad('category: two-handed, hands: 2') })).toThrow(/wornAttack/);
  expect(() => loadCatalog({ ...files, 'core/test.yaml': bad('category: ranged, hands: 1') })).toThrow(/wornAttack/);
  expect(() => loadCatalog({ ...files, 'core/test.yaml': bad('category: light, hands: 1') })).not.toThrow();
});

it('counts a worn tailblade beside a racial natural attack, so neither adds 1½ × Str', () => {
  const choices = character([worn('ratfolk-tailblade', 'other')], { raceId: 'tengu' });
  expect(line(choices, 'Ratfolk tailblade')).toMatchObject({ damage: '1d3+2' });
  const bite = line(choices, 'Bite')!;
  expect(bite.damage).toBe('1d3+2');
  expect(bite.breakdown.damage.map(({ label }) => label)).not.toContain('Str ×1.5 (sole natural attack)');
});
