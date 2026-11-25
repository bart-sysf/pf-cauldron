import { describe, expect, it } from 'vitest';
import { coreCatalog } from '../src/catalog/core';
import { createCharacter, evaluateCharacter } from '../src/engine/character';
import { applySkillAllocation, groupSkills, toggleSkillRank } from '../src/engine/skill-allocation';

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
