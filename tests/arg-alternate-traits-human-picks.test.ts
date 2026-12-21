import { describe, expect, it } from 'vitest';
import { characterCatalog } from '../src/catalog/character-catalog';
import { coreCatalog } from '../src/catalog/core';
import { loadCatalog } from '../src/catalog/load';
import { createCharacter, evaluateCharacter, type CharacterChoices } from '../src/engine/character';
import { evaluateAdvancement } from '../src/engine/progression';
import { files } from './catalog-files';

const grant = 'apg-human-alternate-traits';
const character = (picks: Record<string, string[]> = {}, extra: Partial<CharacterChoices> = {}): CharacterChoices => ({
  ...createCharacter(), generation: { method: 'manual' }, creationStep: null, name: 'Aster Vale', raceId: 'human', classId: 'fighter',
  alignment: 'Neutral', favoredClassIds: ['fighter'],
  baseScores: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }, skillRanks: {},
  picks: { 'favored-benefit': ['favored-hp'], ...picks }, ...extra,
});
const off = (...disabledSources: string[]) => ({ disabledSources }) as Partial<CharacterChoices>;
const sheet = (choices: CharacterChoices) => evaluateCharacter(characterCatalog(coreCatalog, choices), choices);
const ids = (choices: CharacterChoices) => sheet(choices).features.map(({ id }) => id);
const slotOf = (choices: CharacterChoices, id: string) => sheet(choices).choiceGroups.flatMap(({ slots }) => slots).find((entry) => entry.id === id);
const levels = (count: number) => Array.from({ length: count }, () => ({ classId: 'fighter', hitDieResult: 1, skillRanks: {}, picks: {}, replacements: [] }));
const levelPicks = (level: number, picks: Record<string, string[]>) => {
  const advancement = levels(level - 1);
  advancement[level - 2]!.picks = picks;
  return advancement;
};
/** The grants a level-up offers, as the Level Up page reads them. */
const milestone = (choices: CharacterChoices, level: number) => {
  const prior = { ...choices, advancement: levels(level - 2) };
  const current = sheet(prior);
  return evaluateAdvancement(characterCatalog(coreCatalog, prior), prior, current, levels(1)[0]!);
};

describe('R1 picker', () => {
  it('allows three picks and lists the four new options', () => {
    const slot = slotOf(character(), grant)!;
    expect(slot.allowed).toBe(3);
    expect(slot.options.map(({ id }) => id)).toEqual(expect.arrayContaining([
      'arg-human-dual-talent', 'arg-human-focused-study', 'arg-human-mixed-heritage', 'arg-human-adoptive-parentage',
    ]));
  });

  it('conflicts Dual Talent with every Bonus feat and Skilled option', () => {
    const feat = character({ [grant]: ['arg-human-dual-talent', 'apg-human-eye-for-talent'] });
    expect(slotOf(feat, grant)!.selected[1]!.reason).toContain('Bonus feat');
    expect(ids(feat)).toContain('arg-human-dual-talent');
    expect(ids(feat)).not.toContain('apg-human-eye-for-talent');
    const heart = character({ [grant]: ['arg-human-dual-talent', 'arg-human-heart-of-the-sea'] });
    expect(slotOf(heart, grant)!.selected[1]!.reason).toContain('Skilled');
    expect(ids(heart)).not.toContain('arg-human-heart-of-the-sea');
    const silver = character({ [grant]: ['arg-human-dual-talent', 'arg-human-silver-tongued'] });
    expect(slotOf(silver, grant)!.selected[1]!.reason).toContain('Skilled');
  });

  it('conflicts the Bonus feat options with each other, first saved wins', () => {
    const both = character({ [grant]: ['arg-human-heart-of-the-sea', 'arg-human-focused-study', 'arg-human-mixed-heritage'] });
    const selected = slotOf(both, grant)!.selected;
    expect(selected[1]!.reason).toBeUndefined();
    expect(selected[2]!.reason).toContain('Bonus feat');
    expect(ids(both)).toContain('arg-human-focused-study');
    expect(ids(both)).not.toContain('arg-human-mixed-heritage');
    const adoptive = character({ [grant]: ['apg-human-eye-for-talent', 'arg-human-adoptive-parentage'] });
    expect(slotOf(adoptive, grant)!.selected[1]!.reason).toContain('Bonus feat');
    expect(ids(adoptive)).not.toContain('arg-human-adoptive-parentage');
  });
});

describe('R2 Dual Talent', () => {
  const dual = (extra: Record<string, string[]> = {}) => character({
    [grant]: ['arg-human-dual-talent'],
    'arg-human-dual-talent-abilities': ['arg-human-dual-talent-str', 'arg-human-dual-talent-wis'],
    ...extra,
  });

  it('gives exactly two different +2 picks and drops the bonus feat and Skilled', () => {
    const choices = dual();
    const result = sheet(choices);
    expect(result.abilities.str.score).toBe(12);
    expect(result.abilities.wis.score).toBe(12);
    for (const ability of ['dex', 'con', 'int', 'cha'] as const) expect(result.abilities[ability].score).toBe(10);
    const slot = slotOf(choices, 'arg-human-dual-talent-abilities')!;
    expect(slot.name).toBe('Dual Talent abilities');
    expect(slot.allowed).toBe(2);
    expect(slot.used).toBe(2);
    expect(slotOf(choices, 'human-bonus')).toBeUndefined();
    expect(slotOf(choices, 'human-adjustment')).toBeUndefined();
    const plain = sheet(character({ 'human-adjustment': ['racial-str'] }));
    expect(result.progression.skillBudget).toBe(plain.progression.skillBudget! - 1);
  });

  it('takes two different options only', () => {
    const choices = character({
      [grant]: ['arg-human-dual-talent'],
      'arg-human-dual-talent-abilities': ['arg-human-dual-talent-str', 'arg-human-dual-talent-str'],
    });
    const slot = slotOf(choices, 'arg-human-dual-talent-abilities')!;
    expect(slot.selected.map(({ reason }) => reason)).toEqual([
      'Choose each option only once in this slot.', 'Choose each option only once in this slot.',
    ]);
    expect(sheet(choices).abilities.str.score).toBe(10);
  });

  it('shows a saved chosen adjustment as replaced and gives no bonus', () => {
    const choices = dual({ 'human-adjustment': ['racial-str'] });
    const slot = slotOf(choices, 'human-adjustment')!;
    expect(slot.selected[0]!.reason).toBe('Replaced by Dual Talent. Clear this choice.');
    expect(sheet(choices).abilities.str.score).toBe(12);
  });

  it('restores the chosen adjustment, bonus feat and Skilled when cleared', () => {
    const choices = character({ 'human-adjustment': ['racial-str'] });
    expect(sheet(choices).abilities.str.score).toBe(12);
    expect(slotOf(choices, 'human-bonus')).toBeDefined();
    expect(slotOf(choices, 'arg-human-dual-talent-abilities')).toBeUndefined();
    expect(sheet(choices).progression.skillBudget).toBe(3);
  });
});

describe('R3 Focused Study', () => {
  it('opens a creation slot listing only Skill Focus feats and drops the bonus feat', () => {
    const choices = character({ [grant]: ['arg-human-focused-study'] });
    const slot = slotOf(choices, 'arg-human-focused-study-1')!;
    expect(slot.name).toBe('Focused Study bonus feat');
    expect(slot.allowed).toBe(1);
    expect(slot.rule).toBe('Skill Focus feats only.');
    expect(slot.options.length).toBeGreaterThan(0);
    for (const option of slot.options) expect(option.id.startsWith('skill-focus-')).toBe(true);
    expect(slotOf(choices, 'human-bonus')).toBeUndefined();
  });

  it('adds a Skill Focus pick at levels 8 and 16', () => {
    const choices = character(
      { [grant]: ['arg-human-focused-study'], 'arg-human-focused-study-1': ['skill-focus-acrobatics'] },
      { advancement: levelPicks(8, { 'arg-human-focused-study:character:8': ['skill-focus-perception'] }) },
    );
    const result = sheet(choices);
    expect(result.totalLevel).toBe(8);
    expect(result.progression.ownedFeatIds.has('skill-focus-acrobatics')).toBe(true);
    expect(result.progression.ownedFeatIds.has('skill-focus-perception')).toBe(true);
    // The level-up page offers the grant at 8 and 16, listing only Skill Focus feats.
    expect(coreCatalog.choiceGrants.find(({ id }) => id === 'arg-human-focused-study')!.trigger)
      .toEqual({ kind: 'character-level', levels: [8, 16] });
    for (const level of [8, 16]) {
      const slot = milestone(character({ [grant]: ['arg-human-focused-study'] }), level).groups
        .flatMap(({ slots }) => slots).find(({ id }) => id === `arg-human-focused-study:character:${level}`);
      expect(slot, `level ${level}`).toBeDefined();
      expect(slot!.options.length).toBeGreaterThan(0);
      for (const option of slot!.options) expect(option.id.startsWith('skill-focus-')).toBe(true);
    }
  });

  it('shows nothing without Focused Study', () => {
    const choices = character({}, { advancement: levels(7) });
    expect(slotOf(choices, 'arg-human-focused-study-1')).toBeUndefined();
    expect(slotOf(choices, 'arg-human-focused-study:character:8')).toBeUndefined();
  });

  it('flags saved picks after Focused Study is cleared', () => {
    const creation = character({ 'arg-human-focused-study-1': ['skill-focus-acrobatics'] });
    expect(slotOf(creation, 'arg-human-focused-study-1')!.selected[0]!.reason).toBe('Requires Focused Study. Clear this choice.');
    const leveled = character({}, { advancement: levelPicks(8, { 'arg-human-focused-study:character:8': ['skill-focus-perception'] }) });
    expect(sheet(leveled).issues).toContainEqual(expect.objectContaining({
      field: 'choice:arg-human-focused-study:character:8',
      message: expect.stringContaining('Requires Focused Study. Clear this choice.'),
    }));
    const leveled16 = character({}, { advancement: levelPicks(16, { 'arg-human-focused-study:character:16': ['skill-focus-perception'] }) });
    expect(sheet(leveled16).issues).toContainEqual(expect.objectContaining({
      field: 'choice:arg-human-focused-study:character:16',
      message: expect.stringContaining('Requires Focused Study. Clear this choice.'),
    }));
  });

  it('keeps an off-family creation pick listed with a family reason and grants nothing', () => {
    const choices = character({ [grant]: ['arg-human-focused-study'], 'arg-human-focused-study-1': ['iron-will'] });
    const slot = slotOf(choices, 'arg-human-focused-study-1')!;
    expect(slot.selected[0]!.reason).toBe('This slot requires a Skill Focus feat.');
    expect(slot.selected[0]!.effective).toBe(false);
    expect(sheet(choices).progression.ownedFeatIds.has('iron-will')).toBe(false);
  });

  it('treats an off-family level pick as unavailable', () => {
    const choices = character(
      { [grant]: ['arg-human-focused-study'] },
      { advancement: levelPicks(8, { 'arg-human-focused-study:character:8': ['iron-will'] }) },
    );
    expect(sheet(choices).issues).toContainEqual(expect.objectContaining({
      field: expect.stringContaining('choice:arg-human-focused-study:character:8'),
      message: expect.stringContaining('unavailable'),
    }));
    expect(sheet(choices).progression.ownedFeatIds.has('iron-will')).toBe(false);
  });
});

describe('R4 Mixed Heritage', () => {
  it('borrows a second Heart while a Heart trait is effective', () => {
    const choices = character({
      [grant]: ['arg-human-heart-of-the-sea', 'arg-human-mixed-heritage'],
      'arg-human-mixed-heritage-heart': ['arg-human-mixed-heritage-heart-of-the-snows'],
    });
    expect(ids(choices)).toContain('arg-human-heart-of-the-sea');
    expect(ids(choices)).toContain('arg-human-heart-of-the-snows');
    // Skilled is replaced once, not twice.
    expect(sheet(choices).progression.skillBudget).toBe(2);
  });

  it('blocks the Heart already picked and accepts another in the picker', () => {
    const choices = character({ [grant]: ['arg-human-heart-of-the-sea', 'arg-human-mixed-heritage'] });
    const slot = slotOf(choices, 'arg-human-mixed-heritage-heart')!;
    const sea = slot.options.find(({ id }) => id === 'arg-human-mixed-heritage-heart-of-the-sea')!;
    expect(sea.reason).toBe('Already covered by Heart of the Sea.');
    const snows = slot.options.find(({ id }) => id === 'arg-human-mixed-heritage-heart-of-the-snows')!;
    expect(snows.reason).toBeUndefined();
  });

  it('is ineffective without a Heart trait: bonus feat stays, second Heart applies nothing', () => {
    const choices = character({
      [grant]: ['arg-human-mixed-heritage'],
      'arg-human-mixed-heritage-heart': ['arg-human-mixed-heritage-heart-of-the-snows'],
    });
    expect(slotOf(choices, grant)!.selected[0]!.reason).toBe('Mixed Heritage requires a Heart of the … trait. Pick one first.');
    expect(ids(choices)).not.toContain('arg-human-mixed-heritage');
    expect(ids(choices)).not.toContain('arg-human-heart-of-the-snows');
    expect(slotOf(choices, 'human-bonus')).toBeDefined();
    expect(sheet(choices).progression.skillBudget).toBe(3);
    expect(slotOf(choices, 'arg-human-mixed-heritage-heart')!.selected[0]!.reason).toBe('Requires Mixed Heritage. Clear this choice.');
  });

  it('blocks the option in the picker without a Heart trait', () => {
    const option = slotOf(character(), grant)!.options.find(({ id }) => id === 'arg-human-mixed-heritage')!;
    expect(option.reason).toBe('Requires a Heart of the … trait.');
  });

  it('loses the second Heart when the first Heart is cleared', () => {
    const choices = character({
      [grant]: ['arg-human-mixed-heritage'],
      'arg-human-mixed-heritage-heart': ['arg-human-mixed-heritage-heart-of-the-snows'],
    });
    expect(ids(choices)).not.toContain('arg-human-heart-of-the-snows');
    expect(slotOf(choices, 'human-bonus')).toBeDefined();
    expect(sheet(choices).progression.skillBudget).toBe(3);
  });

  it('opens the borrowed Heart of the Fields Craft or Profession pick', () => {
    const choices = character({
      [grant]: ['arg-human-heart-of-the-sea', 'arg-human-mixed-heritage'],
      'arg-human-mixed-heritage-heart': ['arg-human-mixed-heritage-heart-of-the-fields'],
    });
    expect(slotOf(choices, 'apg-human-heart-of-the-fields')).toBeDefined();
    expect(ids(choices)).toContain('human-heart-of-the-fields');
  });

  it('applies a Craft pick made in the borrowed Heart of the Fields slot', () => {
    const picks = {
      [grant]: ['arg-human-heart-of-the-sea', 'arg-human-mixed-heritage'],
      'arg-human-mixed-heritage-heart': ['arg-human-mixed-heritage-heart-of-the-fields'],
    };
    const picked = character({ ...picks, 'apg-human-heart-of-the-fields': ['apg-human-heart-of-the-fields-craft-alchemy'] },
      { advancement: levels(3) });
    const slot = slotOf(picked, 'apg-human-heart-of-the-fields')!;
    expect(slot.selected[0]).toMatchObject({ id: 'apg-human-heart-of-the-fields-craft-alchemy', effective: true });
    const skill = (result: ReturnType<typeof sheet>) => result.skills.find((entry) => entry.id === 'craft-alchemy')!.total;
    const without = character(picks, { advancement: levels(3) });
    // Level 4 with the half-level Craft bonus is +2 over the same character without the pick.
    expect(skill(sheet(picked))! - skill(sheet(without))!).toBe(2);
  });
});

describe('R5 Adoptive Parentage', () => {
  it('gives a dwarf adoptive parent languages and proficiencies, and no feat slot', () => {
    const choices = character({
      [grant]: ['arg-human-adoptive-parentage'],
      'arg-human-adoptive-parentage-race': ['arg-human-adoptive-parentage-dwarf'],
    });
    const result = sheet(choices);
    expect(result.languages.automatic).toEqual(expect.arrayContaining(['common', 'dwarven']));
    expect(result.proficiencies.has('battleaxe')).toBe(true);
    expect(result.proficiencies.has('heavy-pick')).toBe(true);
    expect(result.proficiencies.has('warhammer')).toBe(true);
    expect(slotOf(choices, 'human-bonus')).toBeUndefined();
    expect(slotOf(choices, 'arg-human-adoptive-parentage-feat')).toBeUndefined();
  });

  it('opens a Skill Focus or Weapon Focus feat slot for a catfolk adoptive parent', () => {
    const choices = character({
      [grant]: ['arg-human-adoptive-parentage'],
      'arg-human-adoptive-parentage-race': ['arg-human-adoptive-parentage-catfolk'],
    });
    expect(sheet(choices).languages.automatic).toEqual(expect.arrayContaining(['common', 'catfolk']));
    const slot = slotOf(choices, 'arg-human-adoptive-parentage-feat')!;
    expect(slot.name).toBe('Adoptive Parentage bonus feat');
    expect(slot.allowed).toBe(1);
    expect(slot.rule).toBe('Skill Focus or Weapon Focus feats only.');
    expect(slot.options.length).toBeGreaterThan(0);
    for (const option of slot.options) {
      expect(option.id.startsWith('skill-focus-') || option.id.startsWith('weapon-focus-')).toBe(true);
    }
  });

  it('flags a saved race pick after Adoptive Parentage is cleared and adds no languages', () => {
    const choices = character({ 'arg-human-adoptive-parentage-race': ['arg-human-adoptive-parentage-dwarf'] });
    expect(slotOf(choices, 'arg-human-adoptive-parentage-race')!.selected[0]!.reason)
      .toBe('Requires Adoptive Parentage. Clear this choice.');
    expect(sheet(choices).languages.automatic).not.toContain('dwarven');
  });

  it('flags a saved feat pick when the adoptive race has weapon familiarity', () => {
    const choices = character({
      [grant]: ['arg-human-adoptive-parentage'],
      'arg-human-adoptive-parentage-race': ['arg-human-adoptive-parentage-dwarf'],
      'arg-human-adoptive-parentage-feat': ['skill-focus-perception'],
    });
    expect(slotOf(choices, 'arg-human-adoptive-parentage-feat')!.selected[0]!.reason)
      .toBe('Requires an adoptive race without weapon familiarity. Clear this choice.');
    expect(sheet(choices).progression.ownedFeatIds.has('skill-focus-perception')).toBe(false);
  });

  it('removes the first adoptive race languages and proficiencies when the race is switched', () => {
    // A wizard, so the dwarf weapon proficiencies come only from the adoptive parent.
    const wizard: Partial<CharacterChoices> = { classId: 'wizard', favoredClassIds: ['wizard'] };
    const choices = character({
      [grant]: ['arg-human-adoptive-parentage'],
      'arg-human-adoptive-parentage-race': ['arg-human-adoptive-parentage-dwarf'],
    }, wizard);
    const dwarf = sheet(choices);
    expect(dwarf.proficiencies.has('battleaxe')).toBe(true);
    expect(dwarf.languages.automatic).toContain('dwarven');
    const switched = sheet({
      ...choices,
      picks: { ...choices.picks, 'arg-human-adoptive-parentage-race': ['arg-human-adoptive-parentage-catfolk'] },
    });
    expect(switched.proficiencies.has('battleaxe')).toBe(false);
    expect(switched.proficiencies.has('heavy-pick')).toBe(false);
    expect(switched.proficiencies.has('warhammer')).toBe(false);
    expect(switched.languages.automatic).not.toContain('dwarven');
    expect(switched.languages.automatic).toContain('catfolk');
  });

  it('matches the catalog races, their languages and their weapon familiarity', () => {
    const races = ['dwarf', 'elf', 'gnome', 'halfling', 'drow', 'orc', 'grippli', 'vishkanya', 'catfolk', 'dhampir', 'goblin',
      'hobgoblin', 'kobold', 'ratfolk', 'tengu', 'changeling', 'duergar', 'gillman', 'kitsune', 'merfolk', 'nagaji', 'samsaran',
      'strix', 'svirfneblin', 'vanara', 'wayang'];
    const withoutFamiliarity: string[] = [];
    for (const raceId of races) {
      const option = coreCatalog.choiceOptions.find(({ id }) => id === `arg-human-adoptive-parentage-${raceId}`);
      expect(option, raceId).toBeDefined();
      const race = coreCatalog.races.find(({ id }) => id === raceId)!;
      const familiarity = coreCatalog.features.find(({ id }) => id === `${raceId}-weapon-familiarity`);
      const proficiencies = familiarity?.effects.flatMap((effect) => effect.kind === 'proficiency' ? [effect.id] : []) ?? [];
      const languages = option!.effects.flatMap((effect) => effect.kind === 'language' ? [effect.id] : []);
      const granted = option!.effects.flatMap((effect) => effect.kind === 'proficiency' ? [effect.id] : []);
      expect([...languages].sort(), raceId).toEqual([...race.languages].sort());
      expect([...granted].sort(), raceId).toEqual([...proficiencies].sort());
      if (!proficiencies.length) withoutFamiliarity.push(option!.id);
    }
    expect(withoutFamiliarity).toHaveLength(18);
    const featGrant = coreCatalog.choiceGrants.find(({ id }) => id === 'arg-human-adoptive-parentage-feat')!;
    expect([...featGrant.requiresOption!].sort()).toEqual([...withoutFamiliarity].sort());
    expect(featGrant.requiresLabel).toBe('an adoptive race without weapon familiarity');
  });
});

describe('R6 saves and sources', () => {
  it('keeps a human without the new picks unchanged, with ARG off and on', () => {
    for (const disabled of [[], ['arg']]) {
      const choices = character({ 'human-adjustment': ['racial-str'] }, off(...disabled));
      const result = sheet(choices);
      expect(result.abilities.str.score).toBe(12);
      expect(ids(choices)).toEqual(expect.arrayContaining(['human-ability-score', 'human-bonus-feat', 'human-skilled']));
      expect(slotOf(choices, grant)!.allowed).toBe(3);
    }
  });

  it('removes the four options with ARG off and restores them with it on', () => {
    const picks = {
      [grant]: ['arg-human-dual-talent'],
      'arg-human-dual-talent-abilities': ['arg-human-dual-talent-str', 'arg-human-dual-talent-wis'],
    };
    const disabled = character(picks, off('arg'));
    expect(sheet(disabled).issues.some(({ message }) => /turned off/.test(message))).toBe(true);
    expect(ids(disabled)).not.toContain('arg-human-dual-talent');
    expect(sheet(disabled).abilities.str.score).toBe(10);
    const enabled = character(picks);
    expect(ids(enabled)).toContain('arg-human-dual-talent');
    expect(sheet(enabled).abilities.str.score).toBe(12);
    const withoutArg = slotOf(character({}, off('arg')), grant)!.options.map(({ id }) => id);
    expect(withoutArg).not.toContain('arg-human-dual-talent');
    expect(withoutArg).not.toContain('arg-human-focused-study');
    expect(withoutArg).not.toContain('arg-human-mixed-heritage');
    expect(withoutArg).not.toContain('arg-human-adoptive-parentage');
  });
});

describe('R7 loader rules', () => {
  const abilityGrant = (count: number) => `kind: choice-grants
entries:
  - id: test-adjustment
    name: Test adjustment
    groupId: racial-adjustment
    owner: { kind: race, id: human }
    allowance: { kind: fixed, count: ${count} }
    pool: { kind: ability-adjustments }
    required: false
`;

  it('accepts an ability-adjustments grant with one or two picks and rejects other counts', () => {
    expect(() => loadCatalog({ ...files(), 'test-grant.yaml': abilityGrant(1) })).not.toThrow();
    expect(() => loadCatalog({ ...files(), 'test-grant.yaml': abilityGrant(2) })).not.toThrow();
    expect(() => loadCatalog({ ...files(), 'test-grant.yaml': abilityGrant(3) })).toThrow(/one or two picks/);
  });

  const optionsGrant = (id: string, owner = 'owner: { kind: race, id: human }') => `kind: choice-grants
entries:
  - id: ${id}
    name: Test grant
    groupId: racial-bonus-feats
    ${owner}
    allowance: { kind: fixed, count: 1 }
    pool: { kind: options }
    required: false
`;
  const borrower = (grantId: string) => `kind: choice-options
entries:
  - id: test-borrower
    name: Test borrower
    groupId: racial-bonus-feats
    grantId: ${grantId}
    featuresOf: racial-str
    prerequisites: []
    effects: []
`;

  it('accepts featuresOf on a race-owned grant and rejects it on an unowned grant', () => {
    expect(() => loadCatalog({ ...files(), 'test-grant.yaml': optionsGrant('test-borrow-grant'), 'test-option.yaml': borrower('test-borrow-grant') }))
      .not.toThrow();
    expect(() => loadCatalog({ ...files(), 'test-grant.yaml': optionsGrant('test-borrow-grant', ''), 'test-option.yaml': borrower('test-borrow-grant') }))
      .toThrow(/class- or race-owned grant/);
  });

  const requiresGrant = (requiresOption: string) => `kind: choice-grants
entries:
  - id: test-requires
    name: Test requires
    groupId: racial-bonus-feats
    owner: { kind: race, id: human }
    requiresOption: ${requiresOption}
    allowance: { kind: fixed, count: 1 }
    pool: { kind: options }
    required: true
`;

  it('accepts requiresOption as an id or a list, normalizes to a list and rejects unknown ids', () => {
    expect(() => loadCatalog({ ...files(), 'test-grant.yaml': requiresGrant('racial-str') })).not.toThrow();
    expect(() => loadCatalog({ ...files(), 'test-grant.yaml': requiresGrant('[racial-str, racial-dex]') })).not.toThrow();
    expect(() => loadCatalog({ ...files(), 'test-grant.yaml': requiresGrant('missing-option') })).toThrow(/unknown reference missing-option/);
    const catalog = loadCatalog({ ...files(), 'test-grant.yaml': requiresGrant('racial-str') });
    expect(catalog.choiceGrants.find(({ id }) => id === 'test-requires')!.requiresOption).toEqual(['racial-str']);
  });

  const altGroup = `kind: choice-groups
entries:
  - { id: alternate-racial-traits, name: Alternate racial traits, order: 100 }
`;
  const altGrant = `kind: choice-grants
entries:
  - id: test-alt-traits
    name: Test alternate traits
    groupId: alternate-racial-traits
    owner: { kind: race, id: human }
    allowance: { kind: fixed, count: 1 }
    pool: { kind: options }
    required: false
`;
  const altOptions = (requiresTrait: string) => `kind: choice-options
entries:
  - id: test-trait-a
    name: Test trait A
    groupId: alternate-racial-traits
    grantId: test-alt-traits
    replaces: [human-bonus-feat]
    prerequisites: [{ kind: race, id: human }]
    effects: []
  - id: test-trait-b
    name: Test trait B
    groupId: alternate-racial-traits
    grantId: test-alt-traits
    replaces: [human-skilled]
    ${requiresTrait}
    prerequisites: [{ kind: race, id: human }]
    effects: []
`;

  it('accepts requiresTrait with options of the same alternate trait grant', () => {
    const input = { ...files(), 'test-group.yaml': altGroup, 'test-grant.yaml': altGrant };
    expect(() => loadCatalog({ ...input, 'test-option.yaml': altOptions('requiresTrait: { ids: [test-trait-a], label: "a test trait" }') }))
      .not.toThrow();
    expect(() => loadCatalog({ ...input, 'test-option.yaml': altOptions('requiresTrait: { ids: [racial-str], label: "a test trait" }') }))
      .toThrow(/requiresTrait needs options of the same alternate trait grant/);
  });

  it('rejects requiresTrait outside the alternate-racial-traits group', () => {
    const option = `kind: choice-options
entries:
  - id: test-wrong-group
    name: Test wrong group
    groupId: racial-bonus-feats
    grantId: test-other-grant
    requiresTrait: { ids: [racial-str], label: "a test trait" }
    prerequisites: []
    effects: []
`;
    expect(() => loadCatalog({ ...files(), 'test-grant.yaml': optionsGrant('test-other-grant'), 'test-option.yaml': option }))
      .toThrow(/requiresTrait belongs on alternate racial trait options/);
  });

  const featGrant = (baseIds: string) => `kind: choice-grants
entries:
  - id: test-feat-family
    name: Test feat family
    groupId: racial-bonus-feats
    owner: { kind: race, id: human }
    allowance: { kind: fixed, count: 1 }
    pool: { kind: feats, category: general, baseIds: ${baseIds} }
    required: false
`;

  it('accepts known feat families in baseIds and rejects an unknown family', () => {
    expect(() => loadCatalog({ ...files(), 'test-grant.yaml': featGrant('[skill-focus]') })).not.toThrow();
    expect(() => loadCatalog({ ...files(), 'test-grant.yaml': featGrant('[skill-focus, weapon-focus]') })).not.toThrow();
    expect(() => loadCatalog({ ...files(), 'test-grant.yaml': featGrant('[no-such-family]') })).toThrow(/unknown feat family no-such-family/);
  });
});
