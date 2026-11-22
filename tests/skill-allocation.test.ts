import { describe, expect, it } from 'vitest';
import { coreCatalog } from '../src/catalog/core';
import { createCharacter, evaluateCharacter } from '../src/engine/character';
import { applySkillAllocation, previewSkillAllocation } from '../src/engine/skill-allocation';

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
  it('previews two ranks without altering the saved map and gives trained class skills +3', () => {
    const choices = fighter();
    const preview = previewSkillAllocation(coreCatalog, choices, { ride: 1, swim: 1 });
    expect(preview.spentRanks).toBe(3);
    expect(preview.skillBudget).toBe(5);
    expect(preview.skills.find(({ id }) => id === 'ride')?.total).toBe(4);
    expect(choices.skillRanks).toEqual({ climb: 1 });
    expect(applySkillAllocation(coreCatalog, choices, { ride: 1, swim: 1 })).toEqual({ climb: 1, ride: 1, swim: 1 });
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
