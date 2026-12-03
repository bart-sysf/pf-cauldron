import { describe, expect, it } from 'vitest';
import { coreCatalog } from '../src/catalog/core';
import { applyChoice, createCharacter, evaluateCharacter, favoredAfterClassChange, withSecondFavored, type CharacterChoices } from '../src/engine/character';
import { favoredClasses } from '../src/engine/progression';
import { featChoices } from '../src/engine/choices';

function humanFighter(): CharacterChoices {
  return {
    ...createCharacter(),
    generation: { method: 'manual' as const },
    name: 'Aster Vale',
    gender: 'Woman',
    handedness: 'right',
    raceId: 'human',
    classId: 'fighter',
    baseScores: { str: 14, dex: 13, con: 12, int: 14, wis: 10, cha: 8 },
    skillRanks: { climb: 1, ride: 1, survival: 1, swim: 1, perception: 1 },
    picks: {
      'human-adjustment': ['racial-str'],
      'favored-benefit': ['favored-hp'],
      'bonus-languages': ['dwarven', 'orc'],
    },
  };
}

function completeFighter(): CharacterChoices {
  const choices = humanFighter();
  return {
    ...choices,
    picks: {
      ...choices.picks,
      'level-one': ['toughness'],
      'human-bonus': ['iron-will'],
      'fighter-bonus': ['improved-initiative'],
    },
  };
}

describe('proficiency feats granted by a class', () => {
  it('lets a fighter take Shield Focus without picking Shield Proficiency', () => {
    const options = featChoices(evaluateCharacter(coreCatalog, humanFighter()).choiceGroups.flatMap(({ slots }) => slots));
    expect(options.find(({ id }) => id === 'shield-focus')?.reason).toBeUndefined();
    expect(options.find(({ id }) => id === 'greater-weapon-focus-longsword')?.reason).toMatch(/Weapon Focus \(Longsword\)/);
  });
  it('still asks a wizard for Shield Proficiency', () => {
    const wizard = { ...humanFighter(), classId: 'wizard' };
    const options = featChoices(evaluateCharacter(coreCatalog, wizard).choiceGroups.flatMap(({ slots }) => slots));
    expect(options.find(({ id }) => id === 'shield-focus')?.reason).toMatch(/Shield Proficiency/);
  });
});

describe('automatic feat slots', () => {
  it('uses the combat-only slot first and leaves general slots for unrestricted choices', () => {
    const choices = humanFighter();
    const result = () => evaluateCharacter(coreCatalog, choices);
    const find = (id: string) => featChoices(result().choiceGroups.flatMap(({ slots }) => slots)).find((option) => option.id === id)!;
    const select = (id: string) => {
      const option = find(id);
      choices.picks = applyChoice(choices, result(), { slotId: option.target!.id, optionId: id })!;
    };

    expect(find('dodge').target?.id).toBe('fighter-bonus');
    expect(find('toughness').target?.id).toBe('level-one');
    select('dodge');
    expect(find('dodge').target).toBeUndefined();
    expect(find('improved-initiative').target?.id).toBe('level-one');
    select('toughness');
    expect(find('improved-initiative').target?.id).toBe('human-bonus');
    select('improved-initiative');
    expect(find('iron-will')).toMatchObject({ reason: expect.stringMatching(/no compatible/i) });
    expect(find('iron-will').target).toBeUndefined();
    expect(choices.picks['fighter-bonus']).toEqual(['dodge']);
  });

  it('reports prerequisites and only offers candidates that fit the remaining slots', () => {
    const choices = humanFighter();
    choices.baseScores.dex = 12;
    choices.picks['level-one'] = ['toughness'];
    choices.picks['human-bonus'] = ['iron-will'];
    const options = featChoices(evaluateCharacter(coreCatalog, choices).choiceGroups.flatMap(({ slots }) => slots));
    expect(options.find(({ id }) => id === 'improved-initiative')?.target?.id).toBe('fighter-bonus');
    expect(options.find(({ id }) => id === 'great-fortitude')?.target).toBeUndefined();
    expect(options.find(({ id }) => id === 'dodge')?.reason).toMatch(/Dexterity 13/);
  });
});

describe('deity alignment', () => {
  it('keeps an incompatible saved alignment visible and explains the restriction', () => {
    const choices = { ...completeFighter(), deityId: 'erastil', alignment: 'Chaotic Good' };
    const result = evaluateCharacter(coreCatalog, choices);
    expect(result.deity?.name).toBe('Erastil');
    expect(result.issues).toEqual([]);
    expect(result.optionalConflicts).toEqual([{ field: 'alignment', message: expect.stringContaining('Erastil') }]);
    expect(result.alignmentOptions.find(({ alignment }) => alignment === 'Chaotic Good')?.reason).toBeTruthy();
    expect(result.alignmentOptions.find(({ alignment }) => alignment === 'Neutral Good')?.reason).toBeUndefined();
    expect(choices.alignment).toBe('Chaotic Good');
    expect(evaluateCharacter(coreCatalog, { ...choices, alignment: 'Neutral Good' }).complete).toBe(true);
  });

  it('keeps faith details optional and reports only actual conflicts', () => {
    const choices = completeFighter();
    const withDeity = evaluateCharacter(coreCatalog, { ...choices, deityId: 'erastil' });
    expect(withDeity.complete).toBe(true);
    expect(withDeity.optionalConflicts).toEqual([]);
    expect(withDeity.optionalDetails).toContainEqual({ field: 'alignment', message: expect.any(String) });
    const unknown = evaluateCharacter(coreCatalog, { ...choices, deityId: 'unknown-deity' });
    expect(unknown.optionalConflicts).toEqual([{ field: 'deity', message: expect.any(String) }]);
  });

  it('tracks clearing profile reminders separately from mechanical issues and optional details', () => {
    const choices = { ...completeFighter(), name: '  ', gender: '\t', handedness: '' as const, bio: 'First line\nSecond line' };
    const result = evaluateCharacter(coreCatalog, choices);
    expect(result.profileReminders.map(({ field }) => field)).toEqual(['name', 'gender', 'handedness']);
    expect(result.mechanicalIssues).toEqual([]);
    expect(result.optionalDetails.map(({ field }) => field)).toEqual([
      'deity', 'alignment', 'region', 'age', 'hair', 'height', 'eyes', 'weight',
    ]);
    expect(result.issues).toEqual(result.profileReminders);
  });
});

describe('level 1 rules', () => {
  it('completes the Human Fighter reference sheet', () => {
    const result = evaluateCharacter(coreCatalog, completeFighter());
    expect(result.abilities.str).toEqual({ base: 14, adjustment: 2, score: 16, modifier: 3 });
    expect(result.stats).toMatchObject({
      hp: 15, bab: 1, initiative: 5, fort: 3, ref: 1, will: 2, ac: 11,
    });
    expect(result.skillBudget).toBe(5);
    expect(result.skills.find(({ id }) => id === 'climb')?.total).toBe(7);
    expect(result.languages.automatic).toEqual(['common']);
    expect(result.languages.validChoices).toEqual(['dwarven', 'orc']);
    expect(result.issues).toEqual([]);
    expect(result.complete).toBe(true);
  });

  it('evaluates a Dwarf Rogue with the correct base rules and eligibility', () => {
    const choices = {
      ...createCharacter(),
      generation: { method: 'manual' as const },
      name: 'Nori',
      raceId: 'dwarf',
      classId: 'rogue',
      baseScores: { str: 10, dex: 14, con: 12, int: 10, wis: 10, cha: 10 },
      picks: { 'favored-benefit': ['favored-hp'] },
    };
    const result = evaluateCharacter(coreCatalog, choices);
    expect(result.abilities.con.score).toBe(14);
    expect(result.abilities.wis.score).toBe(12);
    expect(result.abilities.cha.score).toBe(8);
    expect(result.stats).toMatchObject({ hp: 11, bab: 0, ref: 4, will: 1 });
    expect(result.choiceGroups.slice(0, 3).map(({ allowed }) => allowed)).toEqual([1, 0, 0]);
    expect(result.languages.automatic).toEqual(['common', 'dwarven']);
    const languages = result.choiceGroups.find(({ id }) => id === 'bonus-languages')!;
    expect(languages.slots[0].options.filter(({ automatic }) => automatic).map(({ id }) => id)).toEqual(['common', 'dwarven']);
    expect(languages.slots[0].options.every(({ reason }) => reason)).toBe(true);
    expect(result.languages.budget).toBe(0);
    expect(result.skillBudget).toBe(8);
    expect(result.skills.find(({ id }) => id === 'use-magic-device')).toMatchObject({
      classSkill: true, total: null, unavailable: true,
    });
  });

  it('retains a previously selected Dodge and removes its effect when Dexterity falls to 12', () => {
    const choices = completeFighter();
    choices.picks['fighter-bonus'] = ['dodge'];
    expect(evaluateCharacter(coreCatalog, choices).stats.ac).toBe(12);
    choices.baseScores.dex = 12;
    const result = evaluateCharacter(coreCatalog, choices);
    expect(result.stats.ac).toBe(11);
    const fighter = result.choiceGroups[2].slots[0];
    expect(fighter.selected).toMatchObject([{ id: 'dodge', effective: false }]);
    expect(result.issues.find(({ field }) => field === fighter.selected[0].field)?.message).toMatch(/Dexterity 13/);
  });

  it.each([
    ['human', 'fighter', 3, 2, 0],
    ['dwarf', 'fighter', 10, 2, 0],
    ['human', 'rogue', 18, 15, 5],
    ['dwarf', 'rogue', 14, 10, 2],
  ])('calculates the %s %s rank and language budgets from final Intelligence', (raceId, classId, int, ranks, languages) => {
    const humanRogue = raceId === 'human' && classId === 'rogue';
    const result = evaluateCharacter(coreCatalog, {
      ...createCharacter(),
      generation: { method: 'manual' as const },
      raceId,
      classId,
      picks: {
        'favored-benefit': [humanRogue ? 'favored-skill' : 'favored-hp'],
        ...(raceId === 'human' ? { 'human-adjustment': [humanRogue ? 'racial-int' : 'racial-str'] } : {}),
      },
      baseScores: { str: 10, dex: 10, con: 10, int, wis: 10, cha: 10 },
      skillRanks: humanRogue ? Object.fromEntries(coreCatalog.skills.slice(0, 15).map(({ id }) => [id, 1])) : {},
    });
    expect(result.skillBudget).toBe(ranks);
    expect(result.languages.budget).toBe(languages);
    if (humanRogue) expect(result.issues.some(({ field }) => field.startsWith('skill'))).toBe(false);
  });

  it('flags one-rank violations, overspending and stale race/class selections', () => {
    const choices = completeFighter();
    choices.skillRanks = { ...choices.skillRanks, perception: 2 };
    expect(evaluateCharacter(coreCatalog, choices).issues.map(({ field }) => field)).toContain('skill:perception');
    const invalidated = evaluateCharacter(coreCatalog, {
      ...choices,
      raceId: 'dwarf',
      classId: 'rogue',
      baseScores: { str: 14, dex: 13, con: 12, int: 3, wis: 10, cha: 8 },
      skillRanks: { ...choices.skillRanks, perception: 1, acrobatics: 1 },
      picks: { ...choices.picks, 'bonus-languages': ['dwarven', 'orc', 'orc'] },
    });
    expect(invalidated.issues.map(({ field }) => field)).toEqual(expect.arrayContaining([
      'skills', 'choice:bonus-languages:0', 'choice:bonus-languages:1', 'choice:bonus-languages:2',
    ]));
    expect(invalidated.choiceGroups.slice(1, 3).flatMap(({ slots }) => slots.flatMap(({ selected }) => selected))
      .every(({ effective }) => !effective)).toBe(true);
    expect(invalidated.languages.validChoices).toEqual([]);
    expect(invalidated.stats.initiative).toBe(1);
  });

  it('only adds class bonuses to ranked class skills and disallows duplicate feats', () => {
    const choices = completeFighter();
    const result = evaluateCharacter(coreCatalog, choices);
    expect(result.skills.find(({ id }) => id === 'climb')?.total).toBe(7);
    expect(result.skills.find(({ id }) => id === 'perception')?.total).toBe(1);
    expect(result.skills.find(({ id }) => id === 'handle-animal')?.unavailable).toBe(true);
    expect(result.skills.find(({ id }) => id === 'intimidate')?.total).toBe(-1);
    const duplicate = evaluateCharacter(coreCatalog, {
      ...choices,
      picks: { ...choices.picks, 'level-one': ['improved-initiative'] },
    });
    const featPicks = duplicate.choiceGroups.slice(0, 3).flatMap(({ slots }) => slots.flatMap(({ selected }) => selected));
    expect(featPicks.filter(({ effective }) => effective)).toHaveLength(1);
    expect(duplicate.stats.initiative).toBe(1);
    expect(duplicate.complete).toBe(false);
    expect(result.choiceGroups[2].slots[0].options.find(({ id }) => id === 'toughness')?.reason).toMatch(/combat/i);
  });

  it('permits all slots to be filled with low Dexterity by moving Improved Initiative to Fighter', () => {
    const choices = completeFighter();
    choices.baseScores.dex = 3;
    expect(evaluateCharacter(coreCatalog, choices).complete).toBe(true);
  });
});

describe('rule-aware choice categories', () => {
  it('offers the same ordered categories before and after selecting a race and class', () => {
    const blank = evaluateCharacter(coreCatalog, createCharacter());
    const active = evaluateCharacter(coreCatalog, humanFighter());
    const dwarfRogue = evaluateCharacter(coreCatalog, { ...createCharacter(), raceId: 'dwarf', classId: 'rogue' });
    const ids = ['level-feat', 'racial-bonus-feats', 'class-bonus-feats', 'class-features', 'favored-benefit',
      'alternate-racial-traits', 'alternate-trait-choices', 'character-traits', 'character-trait-choices', 'drawbacks',
      'racial-adjustment', 'bonus-languages', 'tiefling-language', 'changeling-hag-heritage', 'samsaran-shards-of-the-past',
      'suli-language', 'gnome-obsessive', 'half-elf-adaptability'];
    expect(blank.choiceGroups.map(({ id }) => id)).toEqual(ids);
    expect(active.choiceGroups.map(({ id }) => id)).toEqual(ids);
    expect(dwarfRogue.choiceGroups.map(({ id }) => id)).toEqual(ids);
    expect(blank.choiceGroups.map(({ allowed }) => allowed)).toEqual([1, 0, 0, 0, 0, 0, 0, 2, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0]);
    const group = (id: string) => blank.choiceGroups.find((group) => group.id === id)!;
    expect(group('favored-benefit').slots[0].options.map(({ id }) => id)).toEqual(['favored-hp', 'favored-skill']);
    expect(group('racial-adjustment').slots).toEqual([]);
    expect(active.choiceGroups.find(({ id }) => id === 'racial-adjustment')?.slots.map(({ id, options }) => [id, options.length]))
      .toEqual([['human-adjustment', 6]]);
    expect(group('bonus-languages').slots[0].options).toHaveLength(coreCatalog.languages.length);
  });

  it('retains but deactivates the Fighter slot on Rogue and restores it on Fighter', () => {
    const choices = completeFighter();
    choices.picks = { ...choices.picks, 'fighter-bonus': ['dodge'] };
    const result = () => evaluateCharacter(coreCatalog, choices);
    expect(result().stats.ac).toBe(12);
    choices.baseScores.dex = 12;
    expect(result().stats.ac).toBe(11);
    expect(result().choiceGroups[2].slots[0].selected[0].reason).toMatch(/Dexterity 13/);
    choices.baseScores.dex = 13;
    expect(result().stats.ac).toBe(12);
    choices.classId = 'rogue';
    expect(result().stats.ac).toBe(11);
    expect(result().choiceGroups[2].slots[0].selected[0]).toMatchObject({ id: 'dodge', effective: false });
    expect(result().issues).toContainEqual(expect.objectContaining({ groupId: 'class-bonus-feats' }));
    choices.classId = 'fighter';
    expect(result().stats.ac).toBe(12);
  });
});

it('enforces replacements, zero-grant commands and a shrinking language allowance without mutating the draft', () => {
  const choices = completeFighter();
  choices.baseScores.dex = 12;
  const result = () => evaluateCharacter(coreCatalog, choices);
  const pick = (slotId: string, optionId: string) => applyChoice(choices, result(), { slotId, optionId });
  const group = (id: string) => result().choiceGroups.find((entry) => entry.id === id)!;
  expect(pick('fighter-bonus', 'dodge')).toBeUndefined();
  expect(result().stats.initiative).toBe(5);

  choices.baseScores.dex = 13;
  choices.picks = pick('fighter-bonus', 'dodge')!;
  expect(result().stats).toMatchObject({ ac: 12, initiative: 1 });
  expect(pick('bonus-languages', 'giant')).toBeUndefined();
  choices.baseScores.int = 12;
  expect(result().languages.validChoices).toEqual([]);
  expect(group('bonus-languages').slots[0].selected.every(({ reason }) => reason?.includes('allowance'))).toBe(true);
  choices.picks = applyChoice(choices, result(), { slotId: 'bonus-languages', index: 1 })!;
  expect(result().languages.validChoices).toEqual(['dwarven']);

  choices.raceId = 'dwarf';
  expect(result().abilities.str.adjustment).toBe(0);
  expect(result().languages.automatic).toEqual(['common', 'dwarven']);
  expect(result().languages.validChoices).toEqual([]);
  expect(result().choiceGroups[1].slots[0].selected[0]).toMatchObject({ id: 'iron-will', effective: false });
  expect(group('racial-adjustment').granted.map(({ name }) => name)).toEqual(['+2 Constitution', '+2 Wisdom', '-2 Charisma']);
  expect(group('bonus-languages').slots[0].selected[0]).toMatchObject({ id: 'dwarven', effective: false });
  choices.raceId = 'human';
  expect(result().abilities.str.adjustment).toBe(2);
  expect(result().choiceGroups[1].slots[0].selected[0].effective).toBe(true);
  expect(result().languages.validChoices).toEqual(['dwarven']);
});

it('exposes and clears both an unknown slot and an unknown option from a readable draft', () => {
  const choices = completeFighter();
  choices.picks = { ...choices.picks, 'human-bonus': ['unknown-feat'], 'unknown-slot': ['rare-feat'] };
  const result = evaluateCharacter(coreCatalog, choices);
  expect(result.issues).toEqual(expect.arrayContaining([
    expect.objectContaining({ field: 'choice:unknown-slot:0', message: expect.stringMatching(/unavailable/) }),
    expect.objectContaining({ field: 'choice:human-bonus:0', message: expect.stringMatching(/unavailable/) }),
  ]));
  expect(applyChoice(choices, result, { slotId: 'unknown-slot', index: 0 })).not.toHaveProperty('unknown-slot');
  expect(choices.picks['unknown-slot']).toEqual(['rare-feat']);
});

describe('favored class', () => {
  it('defaults to the starting class', () => {
    expect(favoredClasses({ ...createCharacter(), classId: 'fighter', favoredClassIds: [] })).toEqual(['fighter']);
    expect(favoredClasses({ ...createCharacter(), classId: '', favoredClassIds: [] })).toEqual([]);
    expect(favoredClasses({ ...createCharacter(), classId: 'fighter', favoredClassIds: ['wizard'] })).toEqual(['wizard']);
  });

  it('tracks the starting class change', () => {
    expect(favoredAfterClassChange(['fighter', 'wizard'], 'fighter', 'rogue')).toEqual(['rogue', 'wizard']);
    expect(favoredAfterClassChange(['fighter', 'wizard'], 'fighter', 'wizard')).toEqual([]);
    expect(favoredAfterClassChange(['fighter'], 'fighter', 'rogue')).toEqual([]);
    expect(favoredAfterClassChange(['wizard'], 'fighter', 'rogue')).toEqual(['wizard']);
    expect(favoredAfterClassChange([], 'fighter', 'rogue')).toEqual([]);
  });

  it('sets and clears the second favored class', () => {
    expect(withSecondFavored('fighter', 'wizard')).toEqual(['fighter', 'wizard']);
    expect(withSecondFavored('fighter', 'fighter')).toEqual([]);
    expect(withSecondFavored('fighter', '')).toEqual([]);
  });

  it('needs no favored class choice for a one-favored-class race', () => {
    const choices = { ...humanFighter(), favoredClassIds: [], picks: {} };
    const result = evaluateCharacter(coreCatalog, choices);
    expect(result.issues.some(({ field }) => field === 'favored-classes')).toBe(false);
    const slot = result.choiceGroups.find(({ id }) => id === 'favored-benefit')!.slots[0];
    expect(slot.allowed).toBe(1);
    expect(slot.reason).toBeUndefined();
  });

  it('asks half-elves for a second favored class', () => {
    const choices = { ...humanFighter(), raceId: 'half-elf', favoredClassIds: [] };
    const issue = evaluateCharacter(coreCatalog, choices).issues.find(({ field }) => field === 'favored-classes');
    expect(issue?.message).toBe('Choose a second favored class.');
  });
});
