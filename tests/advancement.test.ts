import { describe, expect, it } from 'vitest';
import { coreCatalog } from '../src/catalog/core';
import { createCharacter, evaluateCharacter, type AdvancementEntry, type CharacterChoices } from '../src/engine/character';
import { baseProgression, evaluateAdvancement, hitPointsGained } from '../src/engine/progression';

const start = (): CharacterChoices => ({
  ...createCharacter(), raceId: 'dwarf', classId: 'fighter', favoredClassIds: ['fighter'], creationStep: null,
  generation: { method: 'manual' }, baseScores: { str: 14, dex: 14, con: 12, int: 10, wis: 10, cha: 10 },
  skillRanks: { climb: 1, ride: 1 },
  picks: { 'level-one': ['toughness'], 'fighter-bonus': ['improved-initiative'], 'favored-benefit': ['favored-hp'] },
});
const entry = (changes: Partial<AdvancementEntry> = {}): AdvancementEntry => ({
  classId: 'fighter', hitDieResult: 5, skillRanks: {}, picks: {}, replacements: [], ...changes,
});

describe('multiclass advancement', () => {
  it('sets the hit point gain floor and applies Constitution only once', () => {
    expect(hitPointsGained(5, 2)).toBe(7);
    expect(hitPointsGained(6, 2)).toBe(8);
    expect(hitPointsGained(1, -2)).toBe(1);
  });

  it('checks Hit Die inputs against the chosen class and prevents partial commits', () => {
    const choices = start();
    const current = evaluateCharacter(coreCatalog, choices);
    for (const hitDieResult of [0, 9, 2.5]) {
      const result = evaluateAdvancement(coreCatalog, choices, current, entry({ classId: 'rogue', hitDieResult }));
      expect(result.issues).toContainEqual({ field: 'hit-die', message: expect.any(String) });
      expect(result.commit).toBeUndefined();
    }
    expect(choices.advancement).toEqual([]);
  });

  it('folds the final per-class BAB and base saves before applying ability and other modifiers', () => {
    const choices = start();
    choices.advancement = [
      entry({ favoredBenefit: 'hp', skillRanks: { ride: 1, climb: 1 }, picks: { 'fighter-bonus:fighter:2': ['dodge'] } }),
      entry({ classId: 'rogue', skillRanks: {
        acrobatics: 1, bluff: 1, climb: 1, diplomacy: 1, disguise: 1, 'escape-artist': 1, perception: 1, stealth: 1,
      }, picks: { 'level-feat:character:3': ['iron-will'] } }),
    ];
    const current = evaluateCharacter(coreCatalog, choices);
    expect(current.totalLevel).toBe(3);
    expect(current.classBreakdown).toEqual([{ id: 'fighter', name: 'Fighter', level: 2 }, { id: 'rogue', name: 'Rogue', level: 1 }]);
    expect(current.progression.base).toEqual({ bab: 2, fort: 3, ref: 2, will: 0 });
    expect(current.stats.hp).toBe(31);
    expect(current.skills.find(({ id }) => id === 'acrobatics')).toMatchObject({ total: 6, rank: 1, classSkill: true });
  });
});

describe('class choice effects', () => {
  it('adds a real Wizard cantrip pool for Minor Magic and restores the spell-like ability', () => {
    const choices = start();
    choices.classId = 'rogue';
    choices.favoredClassIds = ['rogue'];
    delete choices.picks['fighter-bonus'];
    const allocation = {
      acrobatics: 1, bluff: 1, climb: 1, diplomacy: 1, disguise: 1, 'escape-artist': 1, perception: 1, stealth: 1,
    };
    choices.skillRanks = allocation;
    const current = evaluateCharacter(coreCatalog, choices);
    const draft = entry({
      classId: 'rogue', favoredBenefit: 'hp', skillRanks: allocation,
      picks: { 'rogue-talent:rogue:2': ['rogue-talent-minor-magic'] },
    });
    const incomplete = evaluateAdvancement(coreCatalog, choices, current, draft);
    expect(incomplete.groups.flatMap(({ slots }) => slots).find(({ id }) => id === 'rogue-minor-magic:rogue:2')
      ?.options.some(({ id }) => id === 'rogue-minor-magic-detect-magic')).toBe(true);
    expect(incomplete.commit).toBeUndefined();
    draft.picks['rogue-minor-magic:rogue:2'] = ['rogue-minor-magic-detect-magic'];
    const committed = evaluateAdvancement(coreCatalog, choices, current, draft).commit;
    expect(committed).toBeDefined();
    expect(evaluateCharacter(coreCatalog, committed!).progression.selectedFeatures).toContainEqual(
      expect.objectContaining({ name: 'Detect Magic', note: 'Minor Magic spell-like ability' }),
    );
  });

  it('marks the selected Arcane bloodline Knowledge specialty as a class skill', () => {
    const choices = start();
    choices.classId = 'sorcerer';
    choices.favoredClassIds = ['sorcerer'];
    choices.baseScores.cha = 15;
    choices.skillRanks = { 'knowledge-religion': 1, 'knowledge-nature': 1 };
    delete choices.picks['fighter-bonus'];
    choices.picks['sorcerer-bloodline:sorcerer:1'] = ['sorcerer-bloodline-arcane'];
    choices.picks['sorcerer-arcane-class-skill:sorcerer:1'] = ['sorcerer-arcane-class-skill-religion'];
    const result = evaluateCharacter(coreCatalog, choices);
    expect(result.skills.find(({ id }) => id === 'knowledge-religion')).toMatchObject({ classSkill: true, total: 4 });
    expect(result.skills.find(({ id }) => id === 'knowledge-nature')).toMatchObject({ classSkill: false, total: 1 });
  });
});

describe('Core class tables', () => {
  it.each([
    ['barbarian', [1, 2, 0, 0], [10, 7, 3, 3], [20, 12, 6, 6]],
    ['bard', [0, 0, 2, 2], [7, 3, 7, 7], [15, 6, 12, 12]],
    ['cleric', [0, 2, 0, 2], [7, 7, 3, 7], [15, 12, 6, 12]],
    ['druid', [0, 2, 0, 2], [7, 7, 3, 7], [15, 12, 6, 12]],
    ['fighter', [1, 2, 0, 0], [10, 7, 3, 3], [20, 12, 6, 6]],
    ['monk', [0, 2, 2, 2], [7, 7, 7, 7], [15, 12, 12, 12]],
    ['paladin', [1, 2, 0, 2], [10, 7, 3, 7], [20, 12, 6, 12]],
    ['ranger', [1, 2, 2, 0], [10, 7, 7, 3], [20, 12, 12, 6]],
    ['rogue', [0, 0, 2, 0], [7, 3, 7, 3], [15, 6, 12, 6]],
    ['sorcerer', [0, 0, 0, 2], [5, 3, 3, 7], [10, 6, 6, 12]],
    ['wizard', [0, 0, 0, 2], [5, 3, 3, 7], [10, 6, 6, 12]],
  ] as const)('%s matches its level 1, 10 and 20 base attacks and saves', (id, first, middle, last) => {
    const entry = coreCatalog.classes.find((candidate) => candidate.id === id)!;
    const expected = [first, middle, last];
    for (const [index, level] of [1, 10, 20].entries()) {
      expect(Object.values(baseProgression(entry, level))).toEqual(expected[index]);
      expect(entry.progression?.levels[level - 1]?.level).toBe(level);
    }
  });
});

describe('leveling with open actions', () => {
  it('applies a level while a feat slot is unspent and ends unfinished creation', () => {
    const choices = start();
    delete choices.picks['fighter-bonus'];
    choices.creationStep = 'feats';
    const current = evaluateCharacter(coreCatalog, choices);
    expect(current.mechanicalIssues.length).toBeGreaterThanOrEqual(1);
    const result = evaluateAdvancement(coreCatalog, choices, current, entry({ favoredBenefit: 'hp', skillRanks: { climb: 1, ride: 1 }, picks: { 'fighter-bonus:fighter:2': ['dodge'] } }));
    expect(result.issues).toEqual([]);
    expect(result.commit?.advancement).toHaveLength(1);
    expect(result.commit?.creationStep).toBeNull();
  });
  it('only a missing Constitution blocks a level', () => {
    const choices = start();
    choices.baseScores.con = null;
    const current = evaluateCharacter(coreCatalog, choices);
    const result = evaluateAdvancement(coreCatalog, choices, current, entry());
    expect(result.issues).toContainEqual({ field: 'character', message: 'Set Constitution before leveling up.' });
    expect(result.commit).toBeUndefined();
  });
});
