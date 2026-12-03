import { describe, expect, it } from 'vitest';
import { characterCatalog } from '../src/catalog/character-catalog';
import { coreCatalog } from '../src/catalog/core';
import type { Armor } from '../src/catalog/types';
import { createCharacter, evaluateCharacter, type CharacterChoices, type InventoryEntry } from '../src/engine/character';
import { formatCoins } from '../src/engine/coins';
import {
  applicableAbilities, applicableMaterials, customName, customPrice, effectiveGear, entryWeight, isBasicAmmo,
  normalizeCustom, validateCustomization, type CustomEntry,
} from '../src/engine/customization';
import { acquire, customize, undoLast } from '../src/engine/inventory';
import { combatSummary } from '../src/engine/progression';
import { inventoryOf, owned } from './helpers';

const entry = (itemId: string, custom: Partial<CustomEntry> = {}): CustomEntry => ({ itemId, size: 'medium', ...custom });
const check = (itemId: string, custom: Partial<CustomEntry>) => validateCustomization(coreCatalog, entry(itemId, custom));
const item = (id: string) => coreCatalog.items.find((value) => value.id === id)!;
const magic = (ability: string): Partial<CustomEntry> => ({ enhancement: 1, abilities: [ability] });
const prices = [
  ['longsword', 'mithral', false, 201500, '2,015 gp'],
  ['leather', 'angelskin', false, 101000, '1,010 gp'],
  ['leather', 'darkleaf-cloth', false, 76000, '760 gp'],
  ['studded-leather', 'eel-hide', false, 122500, '1,225 gp'],
  ['full-plate', 'elysian-bronze', false, 450000, '4,500 gp'],
  ['longsword', 'fire-forged-steel', false, 61500, '615 gp'],
  ['longsword', 'blood-crystal', false, 151500, '1,515 gp'],
  ['heavy-steel-shield', 'living-steel', false, 12000, '120 gp'],
  ['longbow', 'greenwood', false, 52500, '525 gp'],
  ['battleaxe', 'whipwood', false, 51000, '510 gp'],
  ['quarterstaff', 'wyroot-2', false, 200000, '2,000 gp'],
  ['dagger', 'viridium', false, 20200, '202 gp'],
  ['dagger', 'viridium', true, 120200, '1,202 gp'],
  ['light-mace', 'bone', false, 250, '2 gp 5 sp'],
  ['light-mace', 'bone', true, 40250, '402 gp 5 sp'],
  ['scale-mail', 'bone', false, 2500, '25 gp'],
  ['dagger', 'gold', false, 2000, '20 gp'],
  ['longsword', 'gold', true, 55000, '550 gp'],
  ['breastplate', 'gold', false, 200000, '2,000 gp'],
  ['full-plate', 'bronze', true, 650000, '6,500 gp'],
  ['dagger', 'obsidian', false, 100, '1 gp'],
  ['light-mace', 'stone', false, 125, '1 gp 2 sp 5 cp'],
] as const;

function fighterChoices(entries: Omit<InventoryEntry, 'key'>[], raceId = 'human', str = 14): CharacterChoices {
  return {
    ...createCharacter(), creationStep: null, generation: { method: 'manual' as const },
    raceId, classId: 'fighter', favoredClassIds: ['fighter'],
    baseScores: { str, dex: 18, con: 14, int: 10, wis: 10, cha: 10 },
    picks: { 'human-adjustment': ['racial-con'] },
    inventory: inventoryOf(entries),
  };
}
function fighter(entries: Omit<InventoryEntry, 'key'>[], raceId = 'human', str = 14, disabledSources: string[] = []) {
  const choices = { ...fighterChoices(entries, raceId, str), disabledSources };
  return evaluateCharacter(characterCatalog(coreCatalog, choices), choices);
}
const combat = (choices: CharacterChoices) => combatSummary(coreCatalog, choices, evaluateCharacter(coreCatalog, choices).progression);
const worn = (id: string, custom: Partial<InventoryEntry> = {}) => owned(id, 'equipped', custom);
const held = (id: string, custom: Partial<InventoryEntry> = {}) => worn(id, { grip: 'main', ...custom });
const skill = (result: ReturnType<typeof fighter>, id: string) => result.skills.find((value) => value.id === id)!.total;
const defenses = (result: ReturnType<typeof fighter>) => result.defenses.map(({ label }) => label);

describe('Ultimate Equipment catalog and shop', () => {
  it('bundles and attributes the new source', () => {
    expect(coreCatalog.manifests).toContainEqual(expect.objectContaining({
      id: 'ue', name: 'Ultimate Equipment catalog', book: 'Pathfinder RPG Ultimate Equipment',
    }));
    expect(coreCatalog.sourceByKind.items.katana).toBe('Pathfinder RPG Ultimate Equipment');
    const newItems = coreCatalog.items.filter(({ id }) => coreCatalog.sourceIdByKind.items[id] === 'ue');
    for (const [type, count] of [['weapon', 147], ['ammunition', 11], ['armor', 34], ['shield', 21]] as const) {
      expect(newItems.filter((value) => value.type === type)).toHaveLength(count);
    }
    expect(coreCatalog.materials.filter(({ id }) => coreCatalog.sourceIdByKind['item-materials'][id] === 'ue')).toHaveLength(20);
    expect(coreCatalog.itemAbilities.filter(({ id }) => coreCatalog.sourceIdByKind['item-abilities'][id] === 'ue')).toHaveLength(94);
    expect(item('katana')).toMatchObject({
      proficiency: 'exotic', category: 'one-handed', damage: { small: '1d6', medium: '1d8' },
      critical: { threat: 18, multiplier: 2 }, price: 5000, weight: 6, groups: ['heavy-blades'],
      special: expect.arrayContaining(['deadly']), note: expect.any(String),
    });
    expect(item('butterfly-sword')).toMatchObject({ price: 1000, weight: 0.5, bundle: 2 });
    expect(item('taiaha')).toMatchObject({
      category: 'one-handed', special: ['double'], damage: { small: '1d6', medium: '1d8' },
      secondDamage: { small: '1d3', medium: '1d4' }, critical: { multiplier: 2, secondMultiplier: 3 },
    });
  });

  it('filters entries and reports owned gear from disabled sources', () => {
    const off = characterCatalog(coreCatalog, { ...createCharacter(), disabledSources: ['ue'] });
    expect(off.items.some(({ id }) => id === 'katana')).toBe(false);
    expect(applicableMaterials(off, item('leather')).some(({ id }) => id === 'angelskin')).toBe(false);
    expect(applicableAbilities(off, item('chain-shirt')).some(({ id }) => id === 'brawling')).toBe(false);
    const result = fighter([
      held('katana'), worn('leather', { material: 'angelskin', ...magic('brawling') }),
      worn('chain-shirt', magic('brawling')), held('quarterstaff', { second: magic('corrosive') }),
    ], 'human', 14, ['ue']);
    const issues = result.mechanicalIssues.filter(({ field }) => field.startsWith('inventory:'));
    expect(issues).toEqual([
      { field: 'inventory:e0', message: 'Katana comes from Pathfinder RPG Ultimate Equipment, which is turned off for this character. Remove it from the inventory, or turn Pathfinder RPG Ultimate Equipment back on from the Sources page.' },
      { field: 'inventory:e1', message: 'Angelskin comes from Pathfinder RPG Ultimate Equipment, which is turned off for this character. Change its material, or turn Pathfinder RPG Ultimate Equipment back on from the Sources page.' },
      { field: 'inventory:e2', message: 'Brawling comes from Pathfinder RPG Ultimate Equipment, which is turned off for this character. Remove the ability, or turn Pathfinder RPG Ultimate Equipment back on from the Sources page.' },
      { field: 'inventory:e3', message: 'Corrosive comes from Pathfinder RPG Ultimate Equipment, which is turned off for this character. Remove the ability, or turn Pathfinder RPG Ultimate Equipment back on from the Sources page.' },
    ]);
  });

  it('counts compatible ammunition and only makes basic variants free', () => {
    const choices = fighterChoices([
      held('longbow', { grip: 'two-handed' }), owned('arrows', 'carried', { quantity: 20 }),
      owned('blunt-arrows', 'carried', { quantity: 20 }),
    ]);
    expect(combat(choices).equipment.weapons[0].ammo).toEqual({ name: 'Arrows', quantity: 40 });
    choices.house = { freeAmmo: true };
    expect(combat(choices).equipment.weapons[0].ammo).toEqual({ name: 'Arrows', quantity: 'free' });
    choices.inventory!.entries.push({ ...owned('smoke-arrow', 'carried'), key: 'smoke' });
    expect(combat(choices).equipment.weapons[0].ammo).toEqual({ name: 'Arrows', quantity: 1 });
    expect(isBasicAmmo({}, item('blunt-arrows'))).toBe(true);
    expect(isBasicAmmo({}, item('smoke-arrow'))).toBe(false);
  });

  it('leaves Dex uncapped without a maxDex and applies armor effects only while worn', () => {
    for (const id of ['haramaki', 'silken-ceremonial']) {
      expect(item(id)).not.toHaveProperty('maxDex');
      expect(fighter([worn(id)]).stats).toMatchObject({ touchAc: 14 });
    }
    expect(defenses(fighter([worn('quilted-cloth')]))).toContain('DR 3/— against small ranged piercing weapons');
    expect(defenses(fighter([owned('quilted-cloth', 'carried')]))).not.toContain('DR 3/— against small ranged piercing weapons');
    expect(fighter([worn('parade-armor')]).conditionals).toEqual(expect.arrayContaining(
      ['diplomacy', 'intimidate'].map((target) => expect.objectContaining({
        target: `skill:${target}`, value: 2, bonusType: 'circumstance', vs: "to influence people from the armor's country",
      })),
    ));
  });

  it.each([['human', 15], ['dwarf', 20], ['halfling', 10]])('sets stoneplate speed for a %s', (race, speed) => {
    expect(fighter([worn('stoneplate', { size: race === 'halfling' ? 'small' : 'medium' })], race).stats.speed).toBe(speed);
  });
});

describe('materials from Ultimate Equipment', () => {
  it.each(prices)('prices %s in %s (strengthened: %s)', (id, material, strengthened, cp, coins) => {
    const input = entry(id, { material, strengthened });
    expect(validateCustomization(coreCatalog, input)).toBeUndefined();
    const actual = customPrice(coreCatalog, input);
    expect(actual).toBe(cp);
    expect(formatCoins(actual)).toBe(coins);
  });

  it('validates fit and allows a strengthened-only material in the selector', () => {
    expect(check('longsword', { material: 'darkwood' })).toBe('Darkwood needs a wooden item.');
    expect(check('quarterstaff', { material: 'adamantine' })).toBe('Adamantine needs a metal item.');
    expect(check('studded-leather', { material: 'adamantine' })).toBe('Adamantine needs a metal item.');
    expect(check('club', { material: 'blood-crystal' })).toBe('Blood crystal needs a piercing or slashing weapon with metal parts.');
    expect(check('longsword', { material: 'whipwood' })).toBe('Whipwood needs a wooden weapon or a weapon with a wooden haft.');
    expect(check('full-plate', { material: 'bronze' })).toBe('Bronze needs magical strengthening for this item.');
    expect(applicableMaterials(coreCatalog, item('full-plate')).map(({ id }) => id)).toContain('bronze');
    const mithral = { material: 'mithral', strengthened: true };
    expect(check('longsword', mithral)).toBe("Mithral can't be magically strengthened.");
    expect(normalizeCustom(coreCatalog, mithral)).toEqual({ material: 'mithral' });
  });

  it.each([
    ['leather', 'darkleaf-cloth', 7.5], ['dagger', 'gold', 1.5], ['breastplate', 'gold', 45],
    ['dagger', 'obsidian', 0.75], ['light-mace', 'stone', 3],
  ] as const)('adjusts the weight of %s in %s', (id, material, weight) => {
    expect(entryWeight(coreCatalog, entry(id, { material }))).toBe(weight);
  });

  it.each([
    ['leather', 'darkleaf-cloth', { checkPenalty: 0, maxDex: 8, spellFailure: 5 }],
    ['studded-leather', 'eel-hide', { checkPenalty: 0, maxDex: 6 }],
    ['scale-mail', 'bone', { bonus: 4, checkPenalty: -4 }],
    ['studded-leather', 'bone', { bonus: 2, checkPenalty: 0 }],
    ['breastplate', 'gold', { bonus: 4, checkPenalty: -6 }],
  ] as const)('adjusts the armor statistics of %s in %s', (id, material, stats) => {
    expect(effectiveGear(coreCatalog, item(id) as Armor, entry(id, { material }))).toMatchObject(stats);
  });

  it.each([
    ['studded-leather', 'eel-hide', 'Resist electricity 2'],
    ['chainmail', 'fire-forged-steel', 'Resist fire 2'],
    ['chainmail', 'frost-forged-steel', 'Resist cold 2'],
    ['full-plate', 'elysian-bronze', 'DR 3/— against magical beasts and monstrous humanoids'],
    ['full-plate', 'adamantine', 'DR 3/—'],
  ] as const)('applies the defense from %s in %s', (id, material, label) => {
    expect(defenses(fighter([worn(id, { material })]))).toContain(label);
  });

  it('applies griffon mane to Fly', () => {
    expect(skill(fighter([worn('padded', { material: 'griffon-mane' })]), 'fly'))
      .toBe(skill(fighter([worn('padded')]), 'fly')! + 2);
  });

  it('sets the material name, weapon notes and flat damage', () => {
    const line = (id: string, custom: Partial<InventoryEntry>) => combat(fighterChoices([held(id, custom)])).equipment.weapons[0];
    const bone = line('light-mace', { material: 'bone' });
    const strengthened = { material: 'bone', strengthened: true };
    expect(bone).toMatchObject({
      name: 'Bone light mace', notes: expect.arrayContaining(['bone: -2 damage, minimum 1', 'fragile']),
    });
    expect(bone.breakdown.damage).toContainEqual({ label: 'Bone', value: -2 });
    expect(line('light-mace', strengthened)).toMatchObject({ name: 'Strengthened bone light mace', notes: [] });
    expect(line('light-mace', strengthened).damageBonus).toBe(bone.damageBonus + 2);
    expect(line('light-mace', strengthened).breakdown.damage).not.toContainEqual({ label: 'Bone', value: -2 });
    expect(line('dagger', { material: 'gold' }).notes).toEqual(expect.arrayContaining(['gold: -2 damage, minimum 1', 'fragile']));
    expect(line('dagger', { material: 'gold' }).breakdown.damage).toContainEqual({ label: 'Gold', value: -2 });
    expect(line('longsword', { material: 'alchemical-silver' }).notes).toEqual(expect.arrayContaining(['silver', 'silver: -1 damage, minimum 1']));
    expect(line('longsword', { material: 'alchemical-silver' }).breakdown.damage).toContainEqual({ label: 'Silver', value: -1 });
    expect(line('light-mace', { material: 'alchemical-silver' }).notes).toEqual(['silver']);
    expect(line('longsword', { material: 'elysian-bronze' }).notes).toContain('+1 damage against magical beasts and monstrous humanoids');
    expect(line('dagger', { material: 'viridium' }).notes).toEqual(expect.arrayContaining(['Leprosy on a hit (Fortitude DC 12)', 'fragile']));
    expect(customName(coreCatalog, entry('quarterstaff', { enhancement: 1, material: 'wyroot-2' }))).toBe('+1 wyroot quarterstaff');
    expect(customName(coreCatalog, entry('full-plate', { material: 'elysian-bronze' }))).toBe('Elysian bronze full plate');
  });

  it('saves strengthening as part of the customization and restores it on undo', () => {
    const ids = { key: 'item', id: 'buy', at: '2026-11-28T00:00:00Z' };
    const buy = (material: string) => acquire(inventoryOf([], 1000000), coreCatalog, {
      ...entry('light-mace'), quantity: 1, custom: { material, strengthened: true },
    }, ids);
    expect(buy('mithral')).toMatchObject({ ok: false, message: "Mithral can't be magically strengthened." });
    const bought = buy('bone');
    expect(bought).toMatchObject({ ok: true, inventory: { entries: [{ material: 'bone', strengthened: true }] } });
    if (!bought.ok) throw new Error(bought.message);
    const changed = customize(bought.inventory, coreCatalog, ids.key, { material: 'bone' }, {}, { ...ids, id: 'upgrade' });
    if (!changed.ok) throw new Error(changed.message);
    expect(changed.inventory.entries[0]).not.toHaveProperty('strengthened');
    expect(undoLast(changed.inventory, coreCatalog)).toMatchObject({
      ok: true, inventory: { entries: [{ material: 'bone', strengthened: true }] },
    });
  });
});

describe('special abilities from Ultimate Equipment', () => {
  it('uses the ammunition ability list and prices enhancements per arrow', () => {
    expect(check('arrows', magic('seeking'))).toBeUndefined();
    expect(check('arrows', magic('corrosive'))).toBeUndefined();
    expect(check('arrows', magic('speed'))).toBe('Speed only fits weapons.');
    expect(check('scale-mail', magic('flaming'))).toBe('Flaming only fits weapons and ammunition.');
    expect(check('longsword', magic('designating-lesser'))).toBe('Designating, lesser only fits ranged weapons and ammunition.');
    const cp = customPrice(coreCatalog, entry('arrows', magic('seeking')));
    expect(cp).toBe(16605);
    expect(formatCoins(cp)).toBe('166 gp 5 cp');
  });

  it.each([
    ['dagger', 'returning', undefined],
    ['longbow', 'returning', 'Returning needs a thrown weapon.'],
    ['longsword', 'anchoring', undefined],
    ['javelin', 'anchoring', undefined],
    ['longbow', 'anchoring', 'Anchoring needs a melee or thrown weapon.'],
    ['whip', 'deadly', undefined],
    ['longsword', 'deadly', 'Deadly needs a weapon that deals nonlethal damage.'],
    ['dagger', 'impact', "Impact needs a melee weapon that isn't light."],
    ['rapier', 'dueling', undefined],
    ['dagger', 'dueling', undefined],
    ['longsword', 'dueling', 'Dueling needs a weapon usable with Weapon Finesse.'],
    ['javelin', 'conserving', 'Conserving needs a weapon that fires ammunition.'],
    ['longbow', 'adaptive', 'Adaptive needs a composite longbow or composite shortbow.'],
    ['sling', 'endless-ammunition', 'Endless ammunition needs a weapon from the Bows or Crossbows group.'],
    ['light-crossbow', 'second-chance', 'Second chance needs a weapon from the Bows group.'],
    ['breastplate', 'brawling', 'Brawling needs light armor.'],
    ['full-plate', 'balanced', 'Balanced needs light or medium armor.'],
    ['chain-shirt', 'bolstering', 'Bolstering needs medium or heavy armor.'],
    ['buckler', 'bolstering', 'Bolstering needs a shield that is not a buckler.'],
    ['leather', 'mirrored', 'Mirrored needs metal armor or a metal shield.'],
  ] as const)('validates %s with %s', (id, ability, message) => {
    expect(check(id, magic(ability))).toBe(message);
  });

  it('prices a returning dagger', () => {
    expect(customPrice(coreCatalog, entry('dagger', magic('returning')))).toBe(830200);
  });

  it('requires and displays element and creature type choices', () => {
    const shield = 'heavy-steel-shield';
    const breath = magic('wyrmsbreath');
    expect(check(shield, breath)).toBe('Wyrmsbreath needs an energy type.');
    expect(check(shield, { ...breath, choices: { wyrmsbreath: 'sonic' } })).toBe('Wyrmsbreath needs an energy type.');
    const fire = { ...breath, choices: { wyrmsbreath: 'fire' } };
    expect(check(shield, fire)).toBeUndefined();
    expect(customName(coreCatalog, entry(shield, fire))).toBe('+1 wyrmsbreath (fire) heavy steel shield');
    expect(customName(coreCatalog, entry('chain-shirt', {
      ...magic('defiant-armor'), choices: { 'defiant-armor': 'undead' },
    }))).toBe('+1 undead defiant chain shirt');
  });

  it.each([
    ['longsword', 'igniting', 'flaming', 'Igniting', 'Flaming'],
    ['chain-shirt', 'righteous', 'vigilant', 'Righteous', 'Vigilant'],
    ['chain-shirt', 'adhesive', 'slick', 'Adhesive', 'Slick'],
    ['chain-shirt', 'martyring', 'light-fortification', 'Martyring', 'Light fortification'],
    ['chain-shirt', 'martyring', 'moderate-fortification', 'Martyring', 'Moderate fortification'],
    ['chain-shirt', 'martyring', 'heavy-fortification', 'Martyring', 'Heavy fortification'],
  ])('refuses %s with %s and %s', (id, first, second, name, other) => {
    expect(check(id, { enhancement: 1, abilities: [first, second] })).toBe(`${name} can't be combined with ${other}.`);
  });

  it('applies the armor ability effects when worn', () => {
    const shirt = 'chain-shirt';
    const wear = (...abilities: string[]) => fighter([worn(shirt, { enhancement: 1, abilities })]);
    const base = wear();
    expect(customPrice(coreCatalog, entry(shirt, magic('poison-resistant')))).toBe(350000);
    expect(wear('poison-resistant').conditionals).toContainEqual(expect.objectContaining({
      target: 'saves', value: 3, bonusType: 'resistance', vs: 'against poison',
    }));
    expect(skill(wear('jousting'), 'ride')).toBe(skill(base, 'ride')! + 5);
    expect(skill(wear('harmonizing'), 'perform-act')).toBe(skill(base, 'perform-act')! + 5);
    expect(skill(wear('harmonizing'), 'stealth')).toBe(skill(base, 'stealth')! - 5);
    expect(defenses(wear('delving'))).toContain('Burrow 10 ft.');
  });

  it('adds brawling bonuses to unarmed strikes', () => {
    const unarmed = (brawling: boolean) => {
      const choices = fighterChoices([worn('chain-shirt', brawling ? magic('brawling') : {})]);
      choices.picks['level-one'] = ['improved-unarmed-strike'];
      return evaluateCharacter(coreCatalog, choices).equipment.weapons.find(({ key }) => key === 'unarmed-strike')!;
    };
    const base = unarmed(false);
    expect(unarmed(true)).toMatchObject({ hit: base.hit + 2, damageBonus: base.damageBonus + 2 });
  });

  it.each([[14, 3], [8, 0]])('adapts composite bow damage to Strength %s', (str, bonus) => {
    const bow = fighter([held('composite-longbow', { ...magic('adaptive'), grip: 'two-handed', strengthRating: 0 })],
      'human', str).equipment.weapons[0];
    expect(bow.damageBonus).toBe(bonus);
    expect(bow.notes).not.toContain('Strength below bow rating (-2)');
  });
});
