import { expect, it } from 'vitest';
import { characterCatalog } from '../src/catalog/character-catalog';
import { coreCatalog } from '../src/catalog/core';
import { allSpellTexts } from '../src/catalog/spell-texts';
import { createCharacter, emptySession, evaluateCharacter, type CharacterChoices, type PreparedSpell } from '../src/engine/character';
import { arcanePoolId, enhanceWeapon, enhancedInventory, enhancementBudget, knowledgePool, magusCandidates, magusRolls,
  magusSpellFailure, magusTouchRoll, magusWeapons, poolRemaining, recallCost, recallSpell, setEnhancementRounds, useKnowledgePool } from '../src/engine/magus';
import { combatSummary } from '../src/engine/progression';
import { rest, startEncounter, startTurn } from '../src/engine/session';
import { prepare, prepContext, saveAs } from '../src/engine/spell-preparation';
import { acquire } from '../src/engine/inventory';
import { entry, inventory, worn } from './seeds';

const texts = allSpellTexts();
const row = (spellId: string, slotLevel: number, extra: Partial<PreparedSpell> = {}): PreparedSpell =>
  ({ spellId, slotLevel, slot: 'regular', ...extra });
const state = (prepared: PreparedSpell[]) => ({ favorites: [], classes: { magus: { prepared, saved: [] } } });

function character(level: number, extra: Partial<CharacterChoices> = {}): CharacterChoices {
  return {
    ...createCharacter(), generation: { method: 'manual' }, creationStep: null,
    classId: 'magus', raceId: 'human', alignment: 'Neutral', favoredClassIds: ['magus'],
    baseScores: { str: 16, dex: 12, con: 12, int: 18, wis: 10, cha: 11 },
    picks: { 'spells:magus:1:1': ['shocking-grasp', 'magic-missile', 'burning-hands'] },
    advancement: Array.from({ length: level - 1 }, (_, i) => entry('magus', i === 1
      ? { 'magus-arcana:magus:3': ['magus-arcana-close-range'] }
      : i === 2 ? { 'spells:magus:4:book': ['scorching-ray', 'force-hook-charge'] }
        : i === 5 ? { 'spells:magus:7:book': ['force-hook-charge'] } : {})),
    spells: state([row('shocking-grasp', 1), row('magic-missile', 1)]),
    inventory: inventory([worn('scimitar', 'main')]), ...extra,
  };
}
function evaluate(choices: CharacterChoices) {
  const catalog = characterCatalog(coreCatalog, choices);
  const result = evaluateCharacter(catalog, choices);
  return { catalog, result, combat: combatSummary(catalog, choices, result.progression) };
}

it.each([[1, 5, 1], [4, 6, 1], [5, 6, 2], [7, 7, 2], [10, 9, 3], [17, 12, 5], [20, 14, 5]] as const)(
  'calculates the shared pool and enhancement budget at Magus %i', (level, points, budget) => {
    const { result } = evaluate(character(level));
    expect(poolRemaining(result.features)).toBe(points);
    expect(enhancementBudget(level)).toBe(budget);
  });

it('checks hands, weapon modes and action restrictions', () => {
  const choices = character(2, { inventory: inventory([worn('scimitar', 'main'), worn('buckler')]) });
  const weapons = (current: CharacterChoices, mode: 'combat' | 'strike') => {
    const { catalog, combat } = evaluate(current);
    return magusWeapons(catalog, current, combat, mode).map(({ key }) => key);
  };
  expect(weapons(choices, 'combat')).toEqual(['e0']);
  const twoHanded = { ...choices, inventory: inventory([worn('greatsword', 'two-handed')]) };
  expect(weapons(twoHanded, 'combat')).toEqual([]);
  expect(weapons(twoHanded, 'strike')).toEqual(['e0']);
  expect(weapons({ ...choices, inventory: inventory([worn('scimitar', 'off')]) }, 'combat')).toEqual(['e0']);
  expect(weapons({ ...choices, inventory: inventory([worn('scimitar', 'main'), worn('dagger', 'off')]) }, 'combat')).toEqual([]);
  expect(weapons({ ...choices, session: { ...emptySession(), effects: ['stunned'] } }, 'strike')).toEqual([]);
  expect(weapons({ ...choices, inventory: inventory([]) }, 'combat')).toEqual(['unarmed-strike']);
});

it('requires touch or a Close Range ray for Spellstrike, and a standard action for Spell Combat', () => {
  const choices = character(7, { spells: state([
    row('shocking-grasp', 1), row('magic-missile', 1), row('scorching-ray', 2), row('force-hook-charge', 3),
  ]) });
  const { catalog, combat } = evaluate(choices);
  const candidates = (mode: 'combat' | 'combined' | 'strike') =>
    magusCandidates(catalog, choices, combat, mode, texts).map(({ spell }) => spell.id);
  expect(candidates('combat')).toEqual(['shocking-grasp', 'magic-missile', 'scorching-ray', 'force-hook-charge']);
  expect(candidates('strike')).toEqual(['shocking-grasp', 'scorching-ray']);
  expect(candidates('combined')).toEqual(candidates('strike'));
  const unclear = new Map(texts);
  unclear.set('shocking-grasp', { ...texts.get('shocking-grasp')!, castingTime: '1 swift action' });
  expect(magusCandidates(catalog, choices, combat, 'combined', unclear).map(({ spell }) => spell.id)).toEqual(['scorching-ray']);
  unclear.set('shocking-grasp', { ...texts.get('shocking-grasp')!, castingTime: 'See text' });
  expect(magusCandidates(catalog, choices, combat, 'combined', unclear).map(({ spell }) => spell.id)).toEqual(['scorching-ray']);
  expect(magusCandidates(catalog, choices, combat, 'combined', unclear, { includeTableOnly: true })[0])
    .toMatchObject({ spell: { id: 'shocking-grasp' }, tableOnly: true });
  const ray = texts.get('scorching-ray');
  expect(magusTouchRoll(combat, ray, -2, false)).toEqual({ label: 'Ranged touch', value: combat.stats.ranged! - 2 });
  expect(magusTouchRoll(combat, ray, -2, true)).toEqual({ label: 'Melee touch', value: combat.stats.melee! - 2 });
  expect(magusTouchRoll(combat, texts.get('force-hook-charge'), -2, true)?.label).toBe('Ranged touch');
});

it('uses a Broad Study preparation only while its class choice remains effective', () => {
  const choices = character(6);
  choices.advancement.splice(1, 0, entry('wizard', { 'spells:wizard:1:1': ['mage-armor'] }));
  choices.advancement[5].picks = {
    'magus-arcana:magus:6': ['magus-arcana-broad-study'], 'magus-broad-study:magus:6': ['magus-study-wizard'],
  };
  choices.spells!.classes.wizard = { prepared: [row('mage-armor', 1)], saved: [] };
  const candidates = (current: CharacterChoices) => {
    const { catalog, combat } = evaluate(current);
    return magusCandidates(catalog, current, combat, 'combat', texts);
  };
  expect(candidates(choices)).toContainEqual(expect.objectContaining({
    classId: 'wizard', spell: expect.objectContaining({ id: 'mage-armor' }), casterLevel: 1, index: 0,
  }));
  choices.advancement[5].picks['magus-arcana:magus:6'] = ['magus-arcana-concentrate'];
  expect(candidates(choices).map(({ classId }) => classId)).not.toContain('wizard');
  expect(choices.advancement[5].picks['magus-broad-study:magus:6']).toEqual(['magus-study-wizard']);
});

it.each([
  [7, 14, 17], [8, 17, 17], [13, 22, 17], [14, 26, 17],
] as const)('uses the level %i defensive concentration rules and preserves ordinary attacks', (level, modifier, dc) => {
  const choices = character(level);
  const { catalog, combat } = evaluate(choices);
  const weapon = magusWeapons(catalog, choices, combat, 'combined')[0]!;
  const candidate = magusCandidates(catalog, choices, combat, 'combined', texts)[0]!;
  const ordinary = [...weapon.attacks];
  const rolls = magusRolls(combat, 'combined', weapon, candidate, { defensive: true, penalty: 3, sameTarget: false, bonus: '' });
  expect(rolls.attacks).toEqual(ordinary.map((attack) => attack - 5));
  expect(rolls.delivery).toBe(ordinary[0] - 5);
  expect(rolls.concentration).toEqual({ modifier, dc });
  expect(weapon.attacks).toEqual(ordinary);
});

it('applies True Magus only to same-target Spell Combat rolls', () => {
  const choices = character(20);
  const { catalog, combat } = evaluate(choices);
  const spell = magusCandidates(catalog, choices, combat, 'combined', texts)[0]!;
  const weapon = magusWeapons(catalog, choices, combat, 'combined')[0]!;
  const options = { defensive: true, penalty: 4, sameTarget: true, bonus: 'attacks' as const };
  expect(magusRolls(combat, 'combined', weapon, spell, options)).toMatchObject({
    attacks: weapon.attacks, delivery: weapon.hit, concentration: undefined, trueBonus: 'attacks',
  });
  expect(magusRolls(combat, 'combined', weapon, spell, { ...options, sameTarget: false }).attackModifier).toBe(-2);
  expect(magusRolls(combat, 'strike', weapon, spell, options)).toMatchObject({
    attacks: [], trueBonus: '', delivery: weapon.hit, concentration: { modifier: 24, dc: 17 },
  });
});

it('applies arcane spell failure by equipped armor and the selected casting class', () => {
  const choices = character(6, { inventory: inventory([worn('breastplate')]) });
  expect(evaluate(choices).combat.equipment.magusSpellFailure).toBe(25);
  const seventh = { ...choices, advancement: [...choices.advancement, entry('magus')] };
  expect(evaluate(seventh).combat.equipment.magusSpellFailure).toBe(0);
  choices.inventory = inventory([worn('chain-shirt'), worn('buckler')]);
  const { catalog, combat } = evaluate(choices);
  const spell = magusCandidates(catalog, choices, combat, 'combat', texts)[0]!;
  expect(magusSpellFailure(combat, spell, false)).toBe(5);
  expect(magusSpellFailure(combat, { ...spell, classId: 'wizard' }, false)).toBe(25);
  expect(magusSpellFailure(combat, spell, true)).toBe(0);
});

it('adds one keyed temporary enhancement, replaces it and counts down even while unequipped', () => {
  const choices = character(5, { inventory: inventory([worn('scimitar', 'main'), worn('scimitar', 'off')]) });
  const { catalog, combat } = evaluate(choices);
  expect(enhanceWeapon(catalog, choices, combat, { key: 'e0', bonus: 0, abilities: ['keen'] }).ok).toBe(false);
  expect(enhanceWeapon(catalog, choices, combat, { key: 'e0', bonus: 1, abilities: ['keen', 'keen'] }).ok).toBe(false);
  expect(enhanceWeapon(catalog, choices, combat, { key: 'unarmed-strike', bonus: 1, abilities: [] }).ok).toBe(false);
  const enhanced = enhanceWeapon(catalog, choices, combat, { key: 'e0', bonus: 1, abilities: ['keen'] });
  if (!enhanced.ok) throw new Error(enhanced.message);
  const active = enhanced.choices;
  expect(active.inventory).toBe(choices.inventory);
  expect(active.session?.spentUses[arcanePoolId]).toBe(1);
  const current = evaluate(active).combat;
  expect(current.equipment.weapons[0]).toMatchObject({ hit: combat.equipment.weapons[0].hit + 1, critical: '15–20/×2' });
  expect(current.equipment.weapons[1].hit).toBe(combat.equipment.weapons[1].hit);
  const second = enhanceWeapon(catalog, active, current, { key: 'e1', bonus: 2, abilities: [] });
  if (!second.ok) throw new Error(second.message);
  expect(second.choices.session?.magus?.enhancement?.key).toBe('e1');
  expect(second.choices.session?.spentUses[arcanePoolId]).toBe(2);
  const activeEnhancement = active.session?.magus?.enhancement;
  const removed = { ...choices.inventory!, entries: choices.inventory!.entries.slice(1) };
  expect(enhancedInventory(catalog, removed, 5, activeEnhancement)).toBe(removed);
  const session = setEnhancementRounds(startEncounter(active.session!), 1);
  const expired = startTurn(catalog, { ...active, session, inventory: removed }, { features: current.features });
  expect(expired.choices.session?.magus?.enhancement).toBeUndefined();
});

it('recalls exactly one spent row with no material refund, including adjusted metamagic slots', () => {
  expect(recallCost(10, 3)).toBe(3);
  expect(recallCost(11, 3)).toBe(1);
  expect(recallCost(11, 3, true)).toBe(3);
  const choices = character(11, { spells: state([
    row('shocking-grasp', 1, { cast: true, components: [{ itemId: 'chalk', quantity: 1 }] }),
    row('shocking-grasp', 1, { cast: true }),
  ]), session: { ...emptySession(), effects: ['haste'] } });
  const { catalog, combat } = evaluate(choices);
  const recalled = recallSpell(catalog, choices, combat, 0);
  if (!recalled.ok) throw new Error(recalled.message);
  expect(recalled.choices.session).toMatchObject({ effects: ['haste'], spentUses: { [arcanePoolId]: 1 } });
  expect(recalled.choices.inventory).toBe(choices.inventory);
  expect(recalled.choices.spells?.classes.magus?.prepared).toEqual([row('shocking-grasp', 1), row('shocking-grasp', 1, { cast: true })]);
  expect(recallSpell(catalog, recalled.choices, combat, 0).ok).toBe(false);
  expect(recallSpell(catalog, { ...choices, session: { ...emptySession(), spentUses: { [arcanePoolId]: 99 } } }, combat, 0).ok).toBe(false);
});

it('grants temporary Knowledge Pool access once and clears only temporary rows at rest', () => {
  const choices = character(7);
  const { catalog, combat } = evaluate(choices);
  expect(knowledgePool(catalog, choices, combat).limit).toBe(4);
  expect(useKnowledgePool(catalog, choices, combat, ['shield', 'shield']).ok).toBe(false);
  const used = useKnowledgePool(catalog, choices, combat, ['shield', 'mirror-image']);
  if (!used.ok) throw new Error(used.message);
  expect(poolRemaining(combat.features, used.choices.session)).toBe(5);
  expect(knowledgePool(catalog, used.choices, combat).limit).toBe(0);
  const ctx = prepContext(catalog, used.choices, combat, 'magus')!;
  expect(ctx.spellbook?.has('shield')).toBe(false);
  const prep = prepare([row('magic-missile', 1)], 'shield', { level: 1, slot: 'regular' }, {}, ctx);
  if (!prep.ok) throw new Error(prep.message);
  expect(prep.prepared[1]).toMatchObject({ knowledgePool: true });
  const saved = saveAs({ prepared: prep.prepared, saved: [] }, 'Magus', 'set');
  if (!saved.ok) throw new Error(saved.message);
  expect(saved.state.saved[0].prepared).toEqual([row('magic-missile', 1)]);
  const rested = rest(catalog, { ...used.choices, spells: state(prep.prepared) }, 0);
  expect(rested.session?.magus).toBeUndefined();
  expect(rested.session?.spentUses).toEqual({});
  expect(rested.spells?.classes.magus?.prepared).toEqual([row('magic-missile', 1)]);
});

it('tags a Knowledge Pool replacement, clears prior cast fields and charges the full slot level', () => {
  const choices = character(11, {
    spells: state([row('scorching-ray', 2, { cast: true, components: [{ itemId: 'chalk', quantity: 1 }] })]),
    session: { ...emptySession(), magus: { knowledge: ['mirror-image'] } },
  });
  const { catalog, combat } = evaluate(choices);
  const outcome = recallSpell(catalog, choices, combat, 0, 'mirror-image');
  if (!outcome.ok) throw new Error(outcome.message);
  expect(outcome.choices.spells?.classes.magus?.prepared).toEqual([row('mirror-image', 2, { knowledgePool: true })]);
  expect(outcome.choices.session?.spentUses[arcanePoolId]).toBe(2);
});

it('enhances a specific weapon on top of its printed magic, up to a +5 enhancement', () => {
  const bought = acquire(inventory([]), coreCatalog, { itemId: 'flame-tongue', quantity: 1, size: 'medium', free: true },
    { key: 'f', id: 'f', at: '2026-12-03T00:00:00Z' });
  if (!bought.ok) throw new Error(bought.message);
  const held = { ...bought.inventory.entries[0]!, location: 'equipped' as const, grip: 'main' as const };
  const choices = character(17, { inventory: { ...bought.inventory, entries: [held] } });
  const { catalog, combat } = evaluate(choices);
  const before = combat.equipment.weapons.find(({ key }) => key === 'f')!;
  expect(enhanceWeapon(catalog, choices, combat, { key: 'f', bonus: 5, abilities: [] })).toMatchObject({ ok: false });
  const enhanced = enhanceWeapon(catalog, choices, combat, { key: 'f', bonus: 2, abilities: ['keen'] });
  if (!enhanced.ok) throw new Error(enhanced.message);
  const after = evaluate(enhanced.choices).combat.equipment.weapons.find(({ key }) => key === 'f')!;
  expect(after.hit).toBe(before.hit + 2);
  expect(after.critical).toBe('17–20/×2');
  expect(after.name).toBe('Flame tongue');
});
