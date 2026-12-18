import { describe, expect, it } from 'vitest';
import { characterCatalog } from '../src/catalog/character-catalog';
import { activate, type ActivateRequest } from '../src/engine/activation';
import { createCharacter, evaluateCharacter, type AdvancementEntry, type CharacterChoices, type InventoryEntry } from '../src/engine/character';
import { explain } from '../src/engine/explain';
import { useTableItem } from '../src/engine/item-use';
import { casterLevelFor, concentrationFor, spellNumbers } from '../src/engine/spell-modifiers';
import { regularSlots, slotTotal } from '../src/engine/spell-progression';
import { coreCatalog, inventory } from './seeds';

type Spec = Omit<InventoryEntry, 'key'>;
const spec = (itemId: string, extra: Partial<Spec> = {}): Spec => ({ itemId, quantity: 1, location: 'equipped', size: 'medium', ...extra });
const ids = (n: string) => ({ key: `k-${n}`, id: `i-${n}`, at: '2026-12-18T12:00:00.000Z' });
const entry = (classId: string): AdvancementEntry => ({ classId, hitDieResult: 4, skillRanks: {}, picks: {}, replacements: [] });

function character(classId: string, level: number, entries: Spec[], changes: Partial<CharacterChoices> = {}, raceId = 'human'): CharacterChoices {
  return {
    ...createCharacter(), generation: { method: 'manual' }, creationStep: null, disabledSources: [],
    raceId, classId, favoredClassIds: [classId],
    baseScores: { str: 14, dex: 14, con: 14, int: 16, wis: 10, cha: 10 },
    picks: { [`${raceId}-adjustment`]: ['racial-int'] },
    advancement: Array.from({ length: level - 1 }, () => entry(classId)), inventory: inventory(entries), ...changes,
  };
}
const wizard = (entries: Spec[], changes: Partial<CharacterChoices> = {}) => character('wizard', 5, entries, changes);
/** Level 2, before Armor Training lowers every armor penalty. */
const fighter = (entries: Spec[], changes: Partial<CharacterChoices> = {}) =>
  character('fighter', 2, entries, { picks: { 'human-adjustment': ['racial-str'] }, ...changes });
const catalogOf = (choices: CharacterChoices) => characterCatalog(coreCatalog, choices);
const sheet = (choices: CharacterChoices) => evaluateCharacter(catalogOf(choices), choices);
const mods = (choices: CharacterChoices) => sheet(choices).progression.spellModifiers;
const slots = (choices: CharacterChoices) => sheet(choices).progression.classHistory.find(({ id }) => id === choices.classId)!.casting!.slots;
const skill = (choices: CharacterChoices, id: string) => sheet(choices).skills.find((found) => found.id === id)!.total!;
const spell = (id: string) => coreCatalog.spells.find((found) => found.id === id)!;

describe('R1: spell numbers from items', () => {
  it('a held Conduit rod adds +1 caster level to electricity spells only', () => {
    const held = mods(wizard([spec('conduit-rod')]));
    expect(spellNumbers(held, 'wizard', spell('lightning-bolt')).casterLevel).toBe(1);
    expect(spellNumbers(held, 'wizard', spell('magic-missile')).casterLevel).toBe(0);
    expect(spellNumbers(mods(wizard([spec('conduit-rod', { location: 'carried' })])), 'wizard', spell('lightning-bolt')).casterLevel).toBe(0);
  });
  it('a Tunic of careful casting and Spellguard bracers add to concentration; the bracers only defensively', () => {
    const base = concentrationFor(mods(wizard([])), 'wizard', 5, 3);
    expect(concentrationFor(mods(wizard([spec('tunic-of-careful-casting')])), 'wizard', 5, 3)).toEqual({ value: base.value + 2 });
    expect(concentrationFor(mods(wizard([spec('spellguard-bracers')])), 'wizard', 5, 3))
      .toEqual({ value: base.value, defensive: base.value + 2 });
  });
  it('a held Rod of the wayang raises the DC of a shadow spell, not of fireball', () => {
    const held = mods(wizard([spec('rod-of-the-wayang')]));
    expect(spellNumbers(held, 'wizard', spell('shadow-conjuration')).dc).toBe(1);
    expect(spellNumbers(held, 'wizard', spell('fireball')).dc).toBe(0);
  });
  it('a Headband of aerial agility adds +1 caster level to fly only', () => {
    const worn = mods(wizard([spec('headband-of-aerial-agility-2', { choices: { 'ability-choice': 'int' } })]));
    expect(spellNumbers(worn, 'wizard', spell('fly')).casterLevel).toBe(1);
    expect(spellNumbers(worn, 'wizard', spell('fireball')).casterLevel).toBe(0);
  });
  it('an orange prism ioun stone raises the class caster level when worn', () => {
    expect(casterLevelFor(mods(wizard([spec('ioun-stone-orange-prism', { worn: 'other' })])), 'wizard', 5)).toBe(6);
  });
});

describe('R2: bead of karma', () => {
  it('prayer beads give +4 caster level for 100 rounds after the activation', () => {
    const choices = character('cleric', 5, [spec('strand-of-prayer-beads-standard', { location: 'carried' })], { picks: { 'human-adjustment': ['racial-wis'] } });
    const key = 'e0';
    const request: ActivateRequest = { entryKey: key, power: 'karma', eventKey: 'karma-1' };
    const result = activate(catalogOf(choices), choices, request, ids('1'));
    if (!result.ok) throw new Error(result.message);
    const after = result.choices;
    expect(casterLevelFor(mods(after), 'cleric', 5)).toBe(9);
  });
});

describe('R3: Ring of wizardry', () => {
  it('Ring of wizardry I doubles the wizard 5 base 1st-level slots, shown as an item part', () => {
    const before = slots(wizard([])).find(({ level }) => level === 1)!;
    const worn = slots(wizard([spec('ring-of-wizardry-1')])).find(({ level }) => level === 1)!;
    expect(before).not.toHaveProperty('item');
    expect(worn).toMatchObject({ item: before.base, itemSource: 'Ring of wizardry I' });
    expect(slotTotal(worn)).toBe(slotTotal(before) + before.base!);
    expect(regularSlots(worn)).toBe(regularSlots(before) + before.base!);
  });
  it('a ring in the backpack changes nothing', () => {
    expect(slots(wizard([spec('ring-of-wizardry-1', { location: 'carried' })]))).toEqual(slots(wizard([])));
  });
  it('two rings for one level count once; rings for two levels each double their own level', () => {
    const one = slots(wizard([spec('ring-of-wizardry-1')])).find(({ level }) => level === 1)!;
    const two = slots(wizard([spec('ring-of-wizardry-1'), spec('ring-of-wizardry-1', { quantity: 1 })]));
    expect(two.find(({ level }) => level === 1)!.item).toBe(one.item);
    const both = slots(wizard([spec('ring-of-wizardry-1'), spec('ring-of-wizardry-2')]));
    expect(both.find(({ level }) => level === 2)).toMatchObject({ itemSource: 'Ring of wizardry II' });
  });
  it('does not touch a divine caster', () => {
    const cleric = character('cleric', 5, [spec('ring-of-wizardry-1')], { picks: { 'human-adjustment': ['racial-wis'] } });
    expect(slots(cleric).some((slot) => slot.item)).toBe(false);
  });
  it('Explain shows an item part for the slots per day', () => {
    const choices = wizard([spec('ring-of-wizardry-1')]);
    const popup = explain({ catalog: catalogOf(choices), choices, characterId: 'c', sheet: sheet(choices).progression, combat: false }, 'slots:wizard:1')!;
    const parts = popup.sections[0]!.parts.map(({ label, value }) => [label, value]);
    expect(parts).toContainEqual(['Ring of wizardry I', slots(choices).find(({ level }) => level === 1)!.base]);
  });
});

describe('R4, R5, R6, R7: armor adjustments', () => {
  it('wooden armor skips its check penalty on Swim but not on Climb', () => {
    const choices = fighter([spec('wooden-armor')]);
    expect(skill(choices, 'swim') - skill(choices, 'climb')).toBe(1);
  });
  it('an agile breastplate has a penalty of only -1 on Climb', () => {
    const choices = fighter([spec('agile-breastplate')]);
    expect(skill(choices, 'climb') - skill(choices, 'swim')).toBe(3);
    expect(sheet(choices).conditionals.some(({ vs }) => vs === 'to jump (armor check penalty)')).toBe(true);
  });
  it('a creeping chain shirt skips its penalty on Stealth', () => {
    const plain = skill(fighter([spec('chain-shirt')]), 'stealth');
    expect(skill(fighter([spec('chain-shirt', { enhancement: 1, abilities: ['creeping'] })]), 'stealth')).toBe(plain + 2);
  });
  it('the creeping power adds the enhancement bonus to Stealth for 10 rounds', () => {
    const choices = fighter([spec('studded-leather', { enhancement: 2, abilities: ['creeping'] })]);
    const before = skill(choices, 'stealth');
    const result = activate(catalogOf(choices), choices, { entryKey: 'e0', power: 'sneak', eventKey: 'sneak-1', propertyId: 'creeping' }, ids('2'));
    if (!result.ok) throw new Error(result.message);
    const after = result.choices;
    expect(skill(after, 'stealth')).toBe(before + 2);
  });
  it('a spider-silk bodysuit has max Dex 8 for a drow and 6 for a human', () => {
    const maxDex = (choices: CharacterChoices) => sheet(choices).equipment.worn?.maxDex;
    expect(maxDex(fighter([spec('spider-silk-bodysuit')]))).toBe(6);
    const drow = fighter([spec('spider-silk-bodysuit')], { raceId: 'drow', picks: { 'drow-adjustment': ['racial-str'] } });
    expect(maxDex(drow)).toBe(8);
  });
  it('an agile half-plate has a penalty of only -1 on Climb', () => {
    const choices = fighter([spec('agile-half-plate')]);
    expect(skill(choices, 'climb') - skill(choices, 'swim')).toBe(3);
  });
  it('armor ointment lowers the penalty by 1 but never below -1', () => {
    const used = (armor: string) => {
      const choices = fighter([spec(armor), { itemId: 'armor-ointment', quantity: 1, location: 'carried', size: 'medium' }]);
      const result = useTableItem(catalogOf(choices), choices, 'e1', ids('3'));
      if (!result.ok) throw new Error(result.message);
      return { before: skill(choices, 'climb'), after: skill({ ...choices, inventory: result.inventory, session: result.session }, 'climb'), session: result.session };
    };
    const breastplate = used('breastplate');
    expect(breastplate.after - breastplate.before).toBe(1);
    expect(breastplate.session?.rounds?.['item-armor-ointment']).toBe(4800);
    const studded = used('studded-leather');
    expect(studded.after).toBe(studded.before);
    const leather = used('leather');
    expect(leather.after).toBe(leather.before);
  });
});

describe('R8: Mantle of immortality', () => {
  it('cancels the physical age penalties of an old human and keeps the mental bonuses', () => {
    const old = fighter([], { ageCategory: 'old' });
    const mantle = fighter([spec('mantle-of-immortality')], { ageCategory: 'old' });
    const score = (choices: CharacterChoices, ability: 'str' | 'int') => sheet(choices).abilities[ability].score!;
    expect(score(mantle, 'str')).toBe(score(old, 'str') + 3);
    expect(score(mantle, 'int')).toBe(score(old, 'int'));
    expect(score(fighter([spec('mantle-of-immortality', { location: 'carried' })], { ageCategory: 'old' }), 'str')).toBe(score(old, 'str'));
  });
});

describe('R8: Explain', () => {
  it('shows the Age row at 0 under the Mantle of immortality', () => {
    const choices = fighter([spec('mantle-of-immortality')], { ageCategory: 'old' });
    const popup = explain({ catalog: catalogOf(choices), choices, characterId: 'c', sheet: sheet(choices).progression, combat: false }, 'ability:str')!;
    expect(popup.sections[0]!.parts.map(({ label, value }) => [label, value])).toContainEqual(['Age (Mantle of immortality)', 0]);
  });
});

describe('R9: an older save', () => {
  it('a save without any of the new fields evaluates the same as before', () => {
    const choices = JSON.parse(JSON.stringify(wizard([spec('quarterstaff')]))) as CharacterChoices;
    expect(slots(choices).some((slot) => slot.item !== undefined)).toBe(false);
  });
});
