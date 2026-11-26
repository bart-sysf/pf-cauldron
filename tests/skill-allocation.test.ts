import { describe, expect, it } from 'vitest';
import { coreCatalog } from '../src/catalog/core';
import { createCharacter, evaluateCharacter } from '../src/engine/character';
import { applySkillAllocation, compressFamily, groupFavorites, groupSkills, toggleFavoriteSkill, toggleSkillRank } from '../src/engine/skill-allocation';

const fighter = () => {
  const choices = createCharacter();
  choices.raceId = 'human';
  choices.classId = 'fighter';
  choices.generation = { method: 'manual' };
  choices.baseScores.int = 14;
  choices.skillRanks = { climb: 1 };
  return choices;
};

describe('level 1 skill allocation', () => {
  it('applies two ranks without altering the saved map', () => {
    const choices = fighter();
    expect(applySkillAllocation(coreCatalog, choices, { ride: 1, swim: 1 })).toEqual({ climb: 1, ride: 1, swim: 1 });
    expect(choices.skillRanks).toEqual({ climb: 1 });
  });

  it('accepts exactly the last rank and refuses overspending, duplicates and replay', () => {
    const choices = fighter();
    choices.skillRanks = { climb: 1, ride: 1, swim: 1, acrobatics: 1 };
    expect(applySkillAllocation(coreCatalog, choices, { stealth: 1, perception: 1 })).toBeNull();
    expect(applySkillAllocation(coreCatalog, choices, { ride: 1 })).toBeNull();
    expect(applySkillAllocation(coreCatalog, choices, { stealth: 1 })).toEqual({ ...choices.skillRanks, stealth: 1 });
    choices.skillRanks.stealth = 1;
    expect(applySkillAllocation(coreCatalog, choices, { stealth: 1 })).toBeNull();
    expect(applySkillAllocation(coreCatalog, choices, { perception: 1 })).toBeNull();
  });

  it('defers purchases and allows refunds while the budget is unknown', () => {
    const choices = fighter();
    choices.classId = '';
    expect(applySkillAllocation(coreCatalog, choices, { ride: 1 })).toBeNull();
    expect(applySkillAllocation(coreCatalog, choices, { climb: 0 })).toEqual({});
  });

  it('allows reducing an overage and preserves untouched inactive and malformed ranks', () => {
    const choices = fighter();
    choices.skillRanks = { climb: 4, ride: 1, swim: 1, missing: 3, stealth: -1 };
    expect(evaluateCharacter(coreCatalog, choices).spentRanks).toBe(9);
    expect(applySkillAllocation(coreCatalog, choices, { ride: 0, perception: 1 })).toBeNull();
    expect(applySkillAllocation(coreCatalog, choices, { swim: 0 })).toEqual({ climb: 4, ride: 1, missing: 3, stealth: -1 });
    expect(applySkillAllocation(coreCatalog, choices, { climb: 0, missing: 0, stealth: 0 })).toEqual({ ride: 1, swim: 1 });
    expect(applySkillAllocation(coreCatalog, choices, { climb: 1 })).toBeNull();
    expect(applySkillAllocation(coreCatalog, choices, { removed: 1 })).toBeNull();
  });
});

describe('toggleSkillRank', () => {
  it('refunds a bought rank and buys a new one when there is room', () => {
    const choices = fighter();
    expect(toggleSkillRank(coreCatalog, choices, 'climb')).toEqual({});
    expect(toggleSkillRank(coreCatalog, choices, 'ride')).toEqual({ climb: 1, ride: 1 });
  });

  it('returns null without room or an unknown budget', () => {
    const choices = fighter();
    choices.skillRanks = { climb: 1, ride: 1, swim: 1, acrobatics: 1, stealth: 1 };
    expect(toggleSkillRank(coreCatalog, choices, 'perception')).toBeNull();
    choices.classId = '';
    expect(toggleSkillRank(coreCatalog, choices, 'perception')).toBeNull();
  });
});

describe('groupSkills', () => {
  it('splits general skills from the four families and drops prefixes', () => {
    const { general, families } = groupSkills(coreCatalog.skills);
    expect(general).toHaveLength(22);
    expect(general[0].id).toBe('acrobatics');
    expect(families.map(({ id }) => id)).toEqual(['craft', 'knowledge', 'perform', 'profession']);
    expect(families[0].skills).toHaveLength(10);
    expect(families[0].skills[0]).toMatchObject({ id: 'craft-alchemy', label: 'Alchemy' });
  });
});

describe('favorite skills', () => {
  const skills = coreCatalog.skills;
  it('toggles a favorite without touching ranks', () => {
    const choices = { favoriteSkills: ['bluff'] };
    expect(toggleFavoriteSkill(choices, 'diplomacy')).toEqual(['bluff', 'diplomacy']);
    expect(toggleFavoriteSkill(choices, 'bluff')).toEqual([]);
    expect(toggleFavoriteSkill({}, 'bluff')).toEqual(['bluff']);
  });
  it('keeps a family with two favorites together', () => {
    const { general, families } = groupFavorites(skills, ['diplomacy', 'knowledge-local', 'knowledge-history']);
    expect(general.map(({ name }) => name)).toEqual(['Diplomacy']);
    expect(families.map(({ heading, skills: members }) => [heading, members.map(({ label }) => label)])).toEqual([['Knowledge', ['Local', 'History']]]);
  });
  it('shows a single family favorite with its full name', () => {
    const { general, families } = groupFavorites(skills, ['diplomacy', 'knowledge-local']);
    expect(general.map(({ name }) => name)).toEqual(['Diplomacy', 'Knowledge (local)']);
    expect(families).toEqual([]);
  });
  const family = (prefix: string, ranked: Record<string, number>, base: number, trained = false) =>
    skills.filter(({ id }) => id.startsWith(`${prefix}-`)).map(({ id }) => ({
      id, rank: ranked[id] ?? 0, total: (ranked[id] ?? 0) ? base + 3 + ranked[id]! : base, unavailable: trained && !ranked[id],
    }));
  it('summarises untrained Perform skills', () => {
    const { rows, other } = compressFamily(family('perform', { 'perform-oratory': 3 }, 3), [], 'perform');
    expect(rows.map(({ id, total }) => [id, total])).toEqual([['perform-oratory', 9]]);
    expect(other).toEqual({ name: 'Other Perform (untrained)', total: 3, from: false });
  });
  it('shows only the summary when Craft has no ranks', () => {
    const { rows, other } = compressFamily(family('craft', {}, 1), [], 'craft');
    expect(rows).toEqual([]);
    expect(other).toEqual({ name: 'Other Craft (untrained)', total: 1, from: false });
  });
  it('prefixes "from" when the remaining totals differ and drops the row when none remain', () => {
    const mixed = family('craft', {}, 1).map((row, index) => index === 0 ? { ...row, total: 4 } : row);
    expect(compressFamily(mixed, [], 'craft').other).toMatchObject({ total: 1, from: true });
    const all = family('craft', {}, 1);
    expect(compressFamily(all, all.map(({ id }) => id), 'craft').other).toBeUndefined();
  });
  it('lists a favorite with no ranks and leaves Knowledge uncompressed', () => {
    expect(compressFamily(family('perform', {}, 3), ['perform-sing'], 'perform').rows.map(({ id }) => id)).toEqual(['perform-sing']);
    const knowledge = compressFamily(family('knowledge', { 'knowledge-local': 1 }, 1, true), [], 'knowledge');
    expect(knowledge.rows.map(({ id }) => id)).toEqual(['knowledge-local']);
    expect(knowledge.other).toBeUndefined();
  });
});

describe('level 1 ranks after advancement', () => {
  const advanced = () => {
    const choices = fighter();
    choices.raceId = 'dwarf';
    choices.baseScores.int = 10;
    choices.skillRanks = { climb: 1, ride: 1 };
    choices.advancement = [{ classId: 'fighter', hitDieResult: 5, favoredBenefit: 'hp', skillRanks: { climb: 1, ride: 1 }, picks: {}, replacements: [] }];
    return choices;
  };
  it('checks the level 1 budget, not the whole character total', () => {
    const choices = advanced();
    const result = evaluateCharacter(coreCatalog, choices);
    expect(result.startingSkills).toEqual({ budget: 2, spent: 2 });
    expect(toggleSkillRank(coreCatalog, choices, 'swim')).toBeNull();
    expect(toggleSkillRank(coreCatalog, choices, 'ride')).toEqual({ climb: 1 });
  });
});
