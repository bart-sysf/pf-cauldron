import { describe, expect, it } from 'vitest';
import { coreCatalog } from '../src/catalog/core';
import { createCharacter, evaluateCharacter, type AdvancementEntry, type CharacterChoices } from '../src/engine/character';
import { evaluateAdvancement } from '../src/engine/progression';
import { characterCatalog } from '../src/catalog/character-catalog';

const base = (raceId: string, classId: string, picks: Record<string, string[]> = {}, extra: Partial<CharacterChoices> = {}): CharacterChoices => ({
  ...createCharacter(), generation: { method: 'manual' }, creationStep: null, raceId, classId, favoredClassIds: [classId],
  baseScores: { str: 14, dex: 13, con: 12, int: 10, wis: 12, cha: 8 }, skillRanks: {},
  picks: { 'favored-benefit': ['favored-hp'], ...picks }, ...extra,
});
const slotOf = (choices: CharacterChoices, id: string, catalog = coreCatalog) => {
  const result = evaluateCharacter(catalog, choices);
  return { result, slot: result.choiceGroups.flatMap(({ slots }) => slots).find((entry) => entry.id === id)! };
};
const entry = (classId: string, favoredBenefit: string): AdvancementEntry => ({
  classId, hitDieResult: 1, favoredBenefit, skillRanks: {}, picks: {}, replacements: [],
});
const dwarfTraits = 'apg-dwarf-alternate-traits';
const fcoId = (race: string, cls: string) => `apg-favored-${race}-${cls}`;

describe('APG source', () => {
  it('registers the source and its content', () => {
    expect(coreCatalog.manifests.find(({ id }) => id === 'apg')).toMatchObject({
      name: "Advanced Player's Guide catalog", book: 'Pathfinder RPG Advanced Player\'s Guide',
    });
    const apg = (kind: 'feats' | 'spells') => coreCatalog[kind].filter(({ id }) => coreCatalog.sourceByKind[kind][id] === 'Pathfinder RPG Advanced Player\'s Guide');
    expect(apg('feats')).toHaveLength(162);
    expect(apg('spells')).toHaveLength(252);
    expect(coreCatalog.choiceOptions.filter(({ id, replaces }) => replaces && coreCatalog.sourceIdByKind['choice-options'][id] === 'apg')).toHaveLength(50);
    expect(coreCatalog.choiceOptions.filter(({ id, favored }) => favored && !id.startsWith('acg-'))).toHaveLength(51);
  });

  it('carries the metamagic level increases', () => {
    const levels = Object.fromEntries(coreCatalog.feats.filter(({ metamagic }) => metamagic !== undefined)
      .map(({ id, metamagic }) => [id, metamagic]));
    expect(levels).toMatchObject({
      'bouncing-spell': 1, 'dazing-spell': 3, 'disruptive-spell': 1, 'ectoplasmic-spell': 1, 'elemental-spell': 1, 'focused-spell': 1,
      'intensified-spell': 1, 'lingering-spell': 1, 'merciful-spell': 0, 'persistent-spell': 2, 'reach-spell': 1, 'selective-spell': 1,
      'sickening-spell': 2, 'thundering-spell': 2,
    });
  });

  it('adds Core-class levels for APG spells', () => {
    expect(coreCatalog.spells.find(({ id }) => id === 'feather-step')?.levels).toEqual({ bard: 1, druid: 1, ranger: 1 });
  });

  it('blocks feats with race and racial trait prerequisites', () => {
    const dwarf = slotOf(base('dwarf', 'fighter'), 'level-one').slot.options.find(({ id }) => id === 'arcane-talent');
    expect(dwarf?.reason).toBe('Requires Elf, Half-Elf or Gnome as your race.');
    const wisdom = { ...base('elf', 'fighter'), baseScores: { str: 14, dex: 13, con: 12, int: 10, wis: 13, cha: 10 } };
    expect(slotOf(wisdom, 'level-one').slot.options.find(({ id }) => id === 'eagle-eyes')?.reason).toBeUndefined();
    const halfling = { ...base('halfling', 'fighter', { [dwarfTraits.replace('dwarf', 'halfling')]: ['apg-halfling-low-blow'] }),
      baseScores: { str: 14, dex: 13, con: 12, int: 10, wis: 13, cha: 10 } };
    expect(slotOf(halfling, 'level-one').slot.options.find(({ id }) => id === 'eagle-eyes')?.reason).toBe('Requires the keen senses racial trait.');
  });
});

describe('alternate racial traits', () => {
  it('lists one optional slot per race with its allowance', () => {
    const { slot, result } = slotOf(base('dwarf', 'fighter'), dwarfTraits);
    expect(result.choiceGroups.find(({ id }) => id === 'alternate-racial-traits')?.slots.map(({ id }) => id)).toEqual([dwarfTraits]);
    expect(slot).toMatchObject({ name: 'Dwarf alternate racial traits', allowed: 7 });
    expect(slot.options.every(({ id }) => /^(apg|arg)-dwarf-/.test(id))).toBe(true);
  });

  it('replaces a trait and blocks a second replacement of it', () => {
    const picks = { [dwarfTraits]: ['apg-dwarf-ancient-enmity', 'apg-dwarf-craftsman'] };
    const { result, slot } = slotOf(base('dwarf', 'fighter', picks), dwarfTraits);
    expect(slot.options.find(({ id }) => id === 'apg-dwarf-lorekeeper')?.reason).toBe('Replaces Greed, which Craftsman already replaces.');
    const names = result.features.map(({ name }) => name);
    expect(names).toContain('Ancient enmity');
    expect(names).toContain('Craftsman');
    expect(names).not.toContain('Hatred');
    expect(names).not.toContain('Greed');
    expect(result.features.find(({ name }) => name === 'Craftsman')?.group).toBe('Dwarf');
  });

  it('flags the later of two conflicting saved picks', () => {
    const picks = { [dwarfTraits]: ['apg-dwarf-craftsman', 'apg-dwarf-lorekeeper'] };
    const { slot, result } = slotOf(base('dwarf', 'fighter', picks), dwarfTraits);
    expect(slot.selected.map(({ reason }) => reason)).toEqual([undefined, 'Craftsman and Lorekeeper both replace Greed. Clear one.']);
    expect(result.features.map(({ name }) => name)).not.toContain('Lorekeeper');
  });

  it('hides a replaced choice and shows an open issue when it still holds picks', () => {
    const picks = { 'human-bonus': ['iron-will'], 'human-adjustment': ['racial-str'], 'apg-human-alternate-traits': ['apg-human-eye-for-talent'] };
    const { slot, result } = slotOf(base('human', 'fighter', picks), 'human-bonus');
    expect(slot.reason).toBe('Replaced by Eye for Talent. Clear this choice.');
    expect(result.issues.map(({ message }) => message)).toContain('Replaced by Eye for Talent. Clear this choice.');
    expect(slotOf(base('human', 'fighter', { 'apg-human-alternate-traits': ['apg-human-eye-for-talent'] }), 'human-bonus').result
      .choiceGroups.flatMap(({ slots }) => slots).some(({ id }) => id === 'human-bonus')).toBe(false);
  });

  it('shows a sub-choice only while its trait is picked', () => {
    const grant = 'apg-human-heart-of-the-fields';
    const without = evaluateCharacter(coreCatalog, base('human', 'fighter'));
    expect(without.choiceGroups.flatMap(({ slots }) => slots).some(({ id }) => id === grant)).toBe(false);
    const withTrait = slotOf(base('human', 'fighter', { 'apg-human-alternate-traits': ['apg-human-heart-of-the-fields'] }), grant);
    expect(withTrait.slot).toMatchObject({ allowed: 1, used: 0 });
    const stale = slotOf(base('human', 'fighter', { [grant]: ['apg-human-heart-of-the-fields-craft-alchemy'] }), grant).slot;
    expect(stale.reason).toBe('Requires Heart of the Fields. Clear this choice.');
  });

  it('drops the skill rank per level for Heart of the Wilderness', () => {
    const plain = evaluateCharacter(coreCatalog, base('human', 'fighter'));
    const choices = base('human', 'fighter', { 'apg-human-alternate-traits': ['apg-human-heart-of-the-wilderness'] });
    const traited = evaluateCharacter(coreCatalog, choices);
    expect(plain.startingSkills.budget).toBe(3);
    expect(traited.startingSkills.budget).toBe(2);
    const levelUp = (c: CharacterChoices) => evaluateAdvancement(coreCatalog, c, evaluateCharacter(coreCatalog, c), entry('fighter', 'hp')).rankBudget;
    // Nothing is spent yet, so the budget of both levels is open: 2 x 3 ranks, or 2 x 2 without Skilled.
    expect(levelUp(base('human', 'fighter'))).toBe(6);
    expect(levelUp(choices)).toBe(4);
    const survival = (c: CharacterChoices) => evaluateCharacter(coreCatalog, c).skills.find(({ id }) => id === 'survival')!.total!;
    expect(survival(choices)).toBe(survival(base('human', 'fighter')));
    const second = (c: CharacterChoices) => ({ ...c, advancement: [entry('fighter', 'hp')] });
    expect(survival(second(choices))).toBe(survival(second(base('human', 'fighter'))) + 1);
  });

  it('narrows the favored class limit for Water Child', () => {
    const picks = { 'apg-half-elf-alternate-traits': ['apg-half-elf-water-child'] };
    const choices = base('half-elf', 'fighter', picks, { favoredClassIds: ['fighter', 'rogue'] });
    const { result } = slotOf(choices, 'apg-half-elf-alternate-traits');
    expect(result.issues.map(({ message }) => message)).toContain('Choose a favored class.');
    expect(result.choiceGroups.flatMap(({ slots }) => slots).some(({ id }) => id === 'half-elf-adaptability')).toBe(false);
  });

  it('gives Magic Resistant spell resistance and removes Hardy', () => {
    const choices = base('dwarf', 'fighter', { [dwarfTraits]: ['apg-dwarf-magic-resistant'] });
    const result = evaluateCharacter(coreCatalog, choices);
    expect(result.defenses.map(({ label }) => label)).toContain('SR 6');
    expect(result.features.map(({ name }) => name)).not.toContain('Hardy');
    const level5 = { ...choices, advancement: Array.from({ length: 4 }, () => entry('fighter', 'hp')) };
    expect(evaluateCharacter(coreCatalog, level5).defenses.map(({ label }) => label)).toContain('SR 10');
  });

  it('turns APG picks into open actions when the source is off', () => {
    const choices = base('dwarf', 'fighter', { [dwarfTraits]: ['apg-dwarf-craftsman'] }, { disabledSources: ['apg', 'arg'] } as Partial<CharacterChoices>);
    const catalog = characterCatalog(coreCatalog, choices);
    const { slot } = slotOf(choices, dwarfTraits, catalog as typeof coreCatalog);
    expect(slot.options).toEqual([]);
    expect(slot.selected[0].reason).toBeDefined();
  });
});

describe('favored class options', () => {
  it('lists matching options at level 1', () => {
    const { slot } = slotOf(base('dwarf', 'fighter'), 'favored-benefit');
    expect(slot.options.map(({ id, name }) => [id, name])).toEqual([
      [fcoId('dwarf', 'fighter'), '+1 CMD against bull rush or trip'], ['favored-hp', expect.any(String)], ['favored-skill', expect.any(String)],
    ]);
    const raceless = slotOf({ ...base('', 'fighter') }, 'favored-benefit').slot;
    expect(raceless.options.map(({ id }) => id)).toEqual(['favored-hp', 'favored-skill']);
  });

  it('validates the level-up favored benefit', () => {
    const choices = base('dwarf', 'fighter');
    const current = evaluateCharacter(coreCatalog, choices);
    const ok = evaluateAdvancement(coreCatalog, choices, current, entry('fighter', fcoId('dwarf', 'fighter')));
    expect(ok.issues.map(({ message }) => message)).not.toContain('Choose a favored class benefit.');
    for (const value of [fcoId('elf', 'fighter'), 'nonsense']) {
      const bad = evaluateAdvancement(coreCatalog, choices, current, entry('fighter', value));
      expect(bad.issues).toContainEqual({ field: 'favored-benefit', message: 'Choose a favored class benefit.' });
    }
  });

  it('adds scaled bonuses', () => {
    const dwarf = { ...base('dwarf', 'fighter', { 'favored-benefit': [fcoId('dwarf', 'fighter')] }),
      advancement: [entry('fighter', fcoId('dwarf', 'fighter')), entry('fighter', fcoId('dwarf', 'fighter'))] };
    const result = evaluateCharacter(coreCatalog, dwarf);
    expect(result.conditionals).toContainEqual(expect.objectContaining({ target: 'cmd', value: 3 }));
    const halfling = (levels: number) => evaluateCharacter(coreCatalog, { ...base('halfling', 'ranger', { 'favored-benefit': [fcoId('halfling', 'ranger')] }),
      advancement: Array.from({ length: levels - 1 }, () => entry('ranger', fcoId('halfling', 'ranger'))) });
    expect(halfling(2).conditionals.filter(({ target }) => target === 'ac')).toEqual([]);
    expect(halfling(3).conditionals).toContainEqual(expect.objectContaining({ target: 'ac', value: 1 }));
    const monk = evaluateCharacter(coreCatalog, { ...base('human', 'monk', { 'favored-benefit': [fcoId('human', 'monk')] }),
      advancement: Array.from({ length: 7 }, () => entry('monk', fcoId('human', 'monk'))) });
    expect(monk.features.find(({ id }) => id === 'monk-ki-pool')?.adjustments.join()).toContain('+2');
    const elf = evaluateCharacter(coreCatalog, { ...base('elf', 'barbarian', { 'favored-benefit': [fcoId('elf', 'barbarian')] }),
      advancement: Array.from({ length: 6 }, () => entry('barbarian', fcoId('elf', 'barbarian'))) });
    expect(elf.conditionals).toContainEqual(expect.objectContaining({ target: 'speed', value: 5 }));
  });

  it('lists picked options under Favored class benefits', () => {
    const picks = { 'favored-benefit': [fcoId('dwarf', 'fighter')] };
    const choices = { ...base('dwarf', 'fighter', picks), advancement: [entry('fighter', fcoId('dwarf', 'fighter')), entry('fighter', fcoId('dwarf', 'fighter'))] };
    const view = evaluateCharacter(coreCatalog, choices).features.find(({ group }) => group === 'Favored class benefits');
    expect(view).toMatchObject({
      name: '+1 CMD against bull rush or trip',
      summary: "Picked 3 times. +3 CMD against bull rush or trip. Add +1 to the fighter's CMD when resisting a bull rush or trip.",
    });
  });
});
