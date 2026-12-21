import { describe, expect, it } from 'vitest';
import { characterCatalog } from '../src/catalog/character-catalog';
import { coreCatalog } from '../src/catalog/core';
import { loadCatalog } from '../src/catalog/load';
import { createCharacter, evaluateCharacter, emptySession, type AdvancementEntry, type CharacterChoices } from '../src/engine/character';
import { files } from './catalog-files';

const character = (raceId: string, picks: Record<string, string[]> = {}, extra: Partial<CharacterChoices> = {}): CharacterChoices => ({
  ...createCharacter(), generation: { method: 'manual' }, creationStep: null, name: 'Aster Vale', raceId, classId: 'fighter',
  alignment: 'Neutral', favoredClassIds: ['fighter'],
  baseScores: { str: 14, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }, skillRanks: {},
  picks: { 'favored-benefit': ['favored-hp'], ...picks }, ...extra,
});
const off = (...disabledSources: string[]) => ({ disabledSources } as Partial<CharacterChoices>);
const sheet = (choices: CharacterChoices) => evaluateCharacter(characterCatalog(coreCatalog, choices), choices);
const ids = (choices: CharacterChoices) => sheet(choices).features.map(({ id }) => id);
const slotOf = (choices: CharacterChoices, id: string) => sheet(choices).choiceGroups.flatMap(({ slots }) => slots).find((entry) => entry.id === id);
const feature = (result: ReturnType<typeof sheet>, id: string) => result.features.find((entry) => entry.id === id);
const grantOf = (race: string) => ['dwarf', 'gnome', 'half-elf', 'half-orc', 'halfling', 'human'].includes(race) ? `apg-${race}-alternate-traits` : `arg-${race}-alternate-traits`;
const levels = (count: number, overrides: Partial<AdvancementEntry> = {}): AdvancementEntry[] =>
  Array.from({ length: count }, () => ({
    classId: 'fighter', hitDieResult: 5, skillRanks: {}, picks: {}, replacements: [], favoredBenefit: 'hp', ...overrides,
  }));

const drowGrant = grantOf('drow');
const goblinGrant = grantOf('goblin');
const tenguGrant = grantOf('tengu');
const duergarGrant = grantOf('duergar');
const exoticWeaponsGrant = 'arg-tengu-exotic-weapon-training-weapons';

describe('R1: pickers and conflicts', () => {
  it('lists the new options in each race slot with the new allowances', () => {
    expect(slotOf(character('drow'), drowGrant)?.options.map(({ id }) => id)).toContain('arg-drow-darklands-stalker');
    expect(slotOf(character('drow'), drowGrant)?.allowed).toBe(8);
    expect(slotOf(character('goblin'), goblinGrant)?.options.map(({ id }) => id)).toContain('arg-goblin-weapon-familiarity');
    expect(slotOf(character('goblin'), goblinGrant)?.allowed).toBe(2);
    expect(slotOf(character('tengu'), tenguGrant)?.options.map(({ id }) => id)).toContain('arg-tengu-claw-attack');
    expect(slotOf(character('tengu'), tenguGrant)?.options.map(({ id }) => id)).toContain('arg-tengu-exotic-weapon-training');
    expect(slotOf(character('tengu'), tenguGrant)?.allowed).toBe(2);
    expect(slotOf(character('duergar'), duergarGrant)?.options.map(({ id }) => id)).toContain('arg-duergar-relentless');
    expect(slotOf(character('duergar'), duergarGrant)?.options.map(({ id }) => id)).toContain('arg-duergar-mountaineer');
    expect(slotOf(character('duergar'), duergarGrant)?.options.map(({ id }) => id)).toContain('arg-duergar-magic-resistant');
    expect(slotOf(character('duergar'), duergarGrant)?.options.map(({ id }) => id)).toContain('arg-duergar-stubborn');
    expect(slotOf(character('duergar'), duergarGrant)?.allowed).toBe(6);
  });

  it('Darklands Stalker conflicts with no existing drow option', () => {
    const both = character('drow', { [drowGrant]: ['arg-drow-darklands-stalker', 'arg-drow-surface-infiltrator'] });
    expect(ids(both)).toContain('arg-drow-darklands-stalker');
    expect(ids(both)).toContain('arg-drow-surface-infiltrator');
  });

  it('Goblin Weapon Familiarity conflicts with every goblin option that replaces Skilled', () => {
    for (const other of ['arg-goblin-city-scavenger', 'arg-goblin-eat-anything', 'arg-goblin-hard-head-big-teeth', 'arg-goblin-over-sized-ears', 'arg-goblin-tree-runner']) {
      const both = character('goblin', { [goblinGrant]: ['arg-goblin-weapon-familiarity', other] });
      expect(ids(both)).toContain('arg-goblin-weapon-familiarity');
      expect(ids(both)).not.toContain(other);
      expect(slotOf(both, goblinGrant)!.selected[1]!.reason).toContain('Skilled');
    }
  });

  it('Claw Attack and Exotic Weapon Training conflict with each other on Swordtrained', () => {
    const both = character('tengu', { [tenguGrant]: ['arg-tengu-claw-attack', 'arg-tengu-exotic-weapon-training'] });
    expect(ids(both)).toContain('arg-tengu-claw-attack');
    expect(ids(both)).not.toContain('arg-tengu-exotic-weapon-training');
    expect(slotOf(both, tenguGrant)!.selected[1]!.reason).toContain('Swordtrained');
  });

  it('Duergar Relentless and Mountaineer conflict on Stability; Magic Resistant and Stubborn on Duergar immunities', () => {
    const stability = character('duergar', { [duergarGrant]: ['arg-duergar-relentless', 'arg-duergar-mountaineer'] });
    expect(ids(stability)).toContain('arg-duergar-relentless');
    expect(ids(stability)).not.toContain('arg-duergar-mountaineer');
    const immunities = character('duergar', { [duergarGrant]: ['arg-duergar-magic-resistant', 'arg-duergar-stubborn'] });
    expect(ids(immunities)).toContain('arg-duergar-magic-resistant');
    expect(ids(immunities)).not.toContain('arg-duergar-stubborn');
  });
});

describe('R2: Darklands Stalker', () => {
  // Drow get +2 Dex racial, so base 10 → final 12, base 11 → final 13, base 13 → final 15.
  it('removes the three spell-like abilities and adds the feature', () => {
    const result = sheet(character('drow', { [drowGrant]: ['arg-drow-darklands-stalker'] }));
    expect(feature(result, 'drow-dancing-lights')).toBeUndefined();
    expect(feature(result, 'drow-darkness')).toBeUndefined();
    expect(feature(result, 'drow-faerie-fire')).toBeUndefined();
    expect(feature(result, 'arg-drow-darklands-stalker')?.summary).toContain('difficult terrain underground');
  });

  it('grants Nimble Moves at final Dex 13 or higher', () => {
    const dex15 = character('drow', { [drowGrant]: ['arg-drow-darklands-stalker'] }, { baseScores: { str: 14, dex: 13, con: 12, int: 10, wis: 10, cha: 10 } });
    expect(sheet(dex15).progression.ownedFeatIds.has('nimble-moves')).toBe(true);
    const dex13 = character('drow', { [drowGrant]: ['arg-drow-darklands-stalker'] }, { baseScores: { str: 14, dex: 11, con: 12, int: 10, wis: 10, cha: 10 } });
    expect(sheet(dex13).progression.ownedFeatIds.has('nimble-moves')).toBe(true);
  });

  it('does not grant Nimble Moves at final Dex 12 or lower', () => {
    const dex12 = character('drow', { [drowGrant]: ['arg-drow-darklands-stalker'] }, { baseScores: { str: 14, dex: 10, con: 12, int: 10, wis: 10, cha: 10 } });
    expect(sheet(dex12).progression.ownedFeatIds.has('nimble-moves')).toBe(false);
    // The rest of the trait still applies.
    expect(feature(sheet(dex12), 'arg-drow-darklands-stalker')).toBeDefined();
    expect(feature(sheet(dex12), 'drow-dancing-lights')).toBeUndefined();
  });

  it('grants Nimble Moves after a level-4 Dexterity increase raises the permanent score to 13', () => {
    const choices = character('drow', { [drowGrant]: ['arg-drow-darklands-stalker'] }, {
      baseScores: { str: 14, dex: 10, con: 12, int: 10, wis: 10, cha: 10 },
    });
    // Level 1: final Dex 12 (base 10 + 2 racial), no Nimble Moves.
    expect(sheet(choices).progression.ownedFeatIds.has('nimble-moves')).toBe(false);
    // Levels 2-4: at level 4, +1 Dex → permanent Dex 13.
    choices.advancement = [
      ...levels(2),
      { classId: 'fighter', hitDieResult: 5, skillRanks: {}, picks: {}, replacements: [], favoredBenefit: 'hp', abilityIncrease: 'dex' },
    ];
    const leveled = sheet(choices);
    expect(leveled.totalLevel).toBe(4);
    expect(leveled.progression.ownedFeatIds.has('nimble-moves')).toBe(true);
  });

  it('a temporary Dexterity buff does not grant Nimble Moves', () => {
    const choices = character('drow', { [drowGrant]: ['arg-drow-darklands-stalker'] }, {
      baseScores: { str: 14, dex: 10, con: 12, int: 10, wis: 10, cha: 10 },
    });
    // Cat's grace gives +4 enhancement to Dexterity as a temporary condition.
    choices.session = { ...emptySession(), effects: ['cats-grace'] };
    const result = sheet(choices);
    // The permanent score is still 12, so the gate does not pass.
    expect(result.progression.ownedFeatIds.has('nimble-moves')).toBe(false);
  });

  it('a level-1 drow rogue with final Dex 15 and Darklands Stalker meets Acrobatic Steps', () => {
    const choices = character('drow', { [drowGrant]: ['arg-drow-darklands-stalker'] }, {
      classId: 'rogue',
      baseScores: { str: 14, dex: 13, con: 12, int: 10, wis: 10, cha: 10 },
    });
    const result = sheet(choices);
    const acrobaticSlot = result.choiceGroups.flatMap(({ slots }) => slots).find((slot) =>
      slot.options.some((option) => option.id === 'acrobatic-steps'));
    const acrobatic = acrobaticSlot?.options.find((option) => option.id === 'acrobatic-steps');
    expect(acrobatic?.reason).toBeUndefined();
  });
});

describe('R3: Goblin Weapon Familiarity', () => {
  it('removes Skilled and grants dogslicer and horsechopper proficiencies', () => {
    const result = sheet(character('goblin', { [goblinGrant]: ['arg-goblin-weapon-familiarity'] }));
    expect(feature(result, 'goblin-skilled')).toBeUndefined();
    expect(feature(result, 'arg-goblin-weapon-familiarity')?.summary).toContain('dogslicer');
    // The dogslicer and horsechopper proficiencies are actually granted.
    expect(result.progression.proficiencies.has('dogslicer')).toBe(true);
    expect(result.progression.proficiencies.has('horsechopper')).toBe(true);
    const plain = sheet(character('goblin'));
    expect(feature(plain, 'goblin-skilled')).toBeDefined();
    expect(plain.progression.proficiencies.has('dogslicer')).toBe(false);
    expect(plain.progression.proficiencies.has('horsechopper')).toBe(false);
  });
});

describe('R4: Claw Attack', () => {
  it('removes Swordtrained and adds two claw attacks alongside the bite', () => {
    const result = sheet(character('tengu', { [tenguGrant]: ['arg-tengu-claw-attack'] }));
    expect(feature(result, 'tengu-swordtrained')).toBeUndefined();
    const claws = result.equipment.weapons.find(({ key }) => key === 'natural-claw');
    expect(claws).toMatchObject({ name: 'Claws', dice: '1d3' });
    expect(claws?.attacks).toHaveLength(2);
    const bite = result.equipment.weapons.find(({ key }) => key === 'natural-bite');
    expect(bite).toMatchObject({ name: 'Bite' });
  });

  it('counts as Improved Unarmed Strike for prerequisites only', () => {
    const choices = character('tengu', { [tenguGrant]: ['arg-tengu-claw-attack'] }, {
      baseScores: { str: 14, dex: 13, con: 10, int: 10, wis: 10, cha: 10 },
    });
    const result = sheet(choices);
    // Improved Unarmed Strike does not appear among the feats.
    expect(result.progression.ownedFeatIds.has('improved-unarmed-strike')).toBe(false);
    // But Deflect Arrows is offered without the "Requires Improved Unarmed Strike" reason.
    const deflectSlot = result.choiceGroups.flatMap(({ slots }) => slots).find((slot) =>
      slot.options.some((option) => option.id === 'deflect-arrows'));
    const deflect = deflectSlot?.options.find((option) => option.id === 'deflect-arrows');
    expect(deflect?.reason).toBeUndefined();
  });
});

describe('R5: Exotic Weapon Training', () => {
  it('shows the Eastern weapons slot with allowance 3 + Int bonus', () => {
    const int14 = character('tengu', { [tenguGrant]: ['arg-tengu-exotic-weapon-training'] }, {
      baseScores: { str: 14, dex: 10, con: 10, int: 14, wis: 10, cha: 10 },
    });
    const slot = slotOf(int14, exoticWeaponsGrant);
    expect(slot).toBeDefined();
    expect(slot!.allowed).toBe(5); // 3 + 2 (Int 14 modifier)
    const int8 = character('tengu', { [tenguGrant]: ['arg-tengu-exotic-weapon-training'] }, {
      baseScores: { str: 14, dex: 10, con: 10, int: 8, wis: 10, cha: 10 },
    });
    expect(slotOf(int8, exoticWeaponsGrant)!.allowed).toBe(3); // 3 + max(0, -1) = 3
  });

  it('caps the allowance at the options left when Ultimate Equipment is off', () => {
    const int16 = character('tengu', { [tenguGrant]: ['arg-tengu-exotic-weapon-training'] }, {
      baseScores: { str: 14, dex: 10, con: 10, int: 16, wis: 10, cha: 10 },
      ...off('ue'),
    });
    // Only the 5 Core weapons remain; Int 16 would give 6, capped to 5.
    expect(slotOf(int16, exoticWeaponsGrant)!.allowed).toBe(5);
  });

  it('keeps the allowance at the level-1 Intelligence modifier after a level-4 increase', () => {
    const choices = character('tengu', { [tenguGrant]: ['arg-tengu-exotic-weapon-training'] }, {
      baseScores: { str: 14, dex: 10, con: 10, int: 15, wis: 10, cha: 10 },
    });
    // Level 1: Int 15 → modifier +2 → allowance 5.
    expect(slotOf(choices, exoticWeaponsGrant)!.allowed).toBe(5);
    // Level 4: +1 Int → 16, but the allowance reads level-1 context scores (no level increases).
    choices.advancement = [
      ...levels(2),
      { classId: 'fighter', hitDieResult: 5, skillRanks: {}, picks: {}, replacements: [], favoredBenefit: 'hp', abilityIncrease: 'int' },
    ];
    const leveled = sheet(choices);
    expect(leveled.totalLevel).toBe(4);
    expect(slotOf(choices, exoticWeaponsGrant)!.allowed).toBe(5); // Still 5, not 6.
  });

  it('each pick grants proficiency with that weapon', () => {
    const choices = character('tengu', {
      [tenguGrant]: ['arg-tengu-exotic-weapon-training'],
      [exoticWeaponsGrant]: ['arg-tengu-exotic-katana'],
    }, { baseScores: { str: 14, dex: 10, con: 10, int: 14, wis: 10, cha: 10 } });
    const slot = slotOf(choices, exoticWeaponsGrant)!;
    expect(slot.selected[0]!.effective).toBe(true);
    expect(slot.selected[0]!.reason).toBeUndefined();
    // The katana proficiency appears on the sheet.
    const result = sheet(choices);
    expect(result.progression.proficiencies.has('katana')).toBe(true);
  });

  it('a saved pick of a turned-off-source weapon shows the message and grants nothing', () => {
    const choices = character('tengu', {
      [tenguGrant]: ['arg-tengu-exotic-weapon-training'],
      [exoticWeaponsGrant]: ['arg-tengu-exotic-katana'],
    }, { baseScores: { str: 14, dex: 10, con: 10, int: 14, wis: 10, cha: 10 }, ...off('ue') });
    const slot = slotOf(choices, exoticWeaponsGrant)!;
    expect(slot.selected[0]!.effective).toBe(false);
    expect(slot.selected[0]!.reason).toContain('turned off');
  });

  it('over-allowance picks all show the clear message and grant nothing', () => {
    const choices = character('tengu', {
      [tenguGrant]: ['arg-tengu-exotic-weapon-training'],
      [exoticWeaponsGrant]: ['arg-tengu-exotic-kama', 'arg-tengu-exotic-nunchaku', 'arg-tengu-exotic-sai', 'arg-tengu-exotic-siangham'],
    }, { baseScores: { str: 14, dex: 10, con: 10, int: 8, wis: 10, cha: 10 } });
    // Int 8 gives allowance 3; 4 picks means 1 over.
    const slot = slotOf(choices, exoticWeaponsGrant)!;
    expect(slot.allowed).toBe(3);
    for (const selected of slot.selected) {
      expect(selected.reason).toContain('Clear 1 to bring this choice within its allowance.');
      expect(selected.effective).toBe(false);
    }
  });

  it('clearing the trait removes the slot; saved picks show the requires message', () => {
    const choices = character('tengu', {
      [exoticWeaponsGrant]: ['arg-tengu-exotic-katana'],
    });
    const slot = slotOf(choices, exoticWeaponsGrant)!;
    expect(slot.selected[0]!.reason).toBe('Requires Exotic Weapon Training. Clear this choice.');
    expect(slot.selected[0]!.effective).toBe(false);
  });

  it('the 36 eastern weapons are catalog weapons with the listed proficiency level', () => {
    const expected: Record<string, string> = {
      kama: 'exotic', nunchaku: 'exotic', sai: 'exotic', siangham: 'exotic', shuriken: 'exotic',
      'bo-staff': 'exotic', 'dan-bong': 'exotic', 'double-chained-kama': 'exotic', 'double-walking-stick-katana': 'exotic',
      'emei-piercer': 'exotic', 'fighting-fan': 'exotic', 'flying-blade': 'exotic', katana: 'exotic', kusarigama: 'exotic',
      'kyoketsu-shoge': 'exotic', 'meteor-hammer': 'exotic', 'nine-section-whip': 'exotic', 'rope-dart': 'exotic',
      'seven-branched-sword': 'exotic', 'tekko-kagi': 'exotic', tetsubo: 'exotic', wakizashi: 'exotic',
      'butterfly-sword': 'martial', 'double-chicken-saber': 'martial', jutte: 'martial', 'lungchuan-tamo': 'martial',
      'monks-spade': 'martial', naginata: 'martial', 'nine-ring-broadsword': 'martial', nodachi: 'martial',
      sansetsukon: 'martial', 'shang-gou': 'martial', 'tiger-fork': 'martial', tonfa: 'martial',
      'tri-point-double-edged-sword': 'martial', 'wushu-dart': 'martial',
    };
    for (const [weaponId, proficiency] of Object.entries(expected)) {
      const weapon = coreCatalog.items.find((item) => item.id === weaponId && item.type === 'weapon');
      expect(weapon, weaponId).toBeDefined();
      expect((weapon as { proficiency: string }).proficiency, weaponId).toBe(proficiency);
      const option = coreCatalog.choiceOptions.find((entry) => entry.id === `arg-tengu-exotic-${weaponId}`);
      expect(option, `arg-tengu-exotic-${weaponId}`).toBeDefined();
      expect(option!.effects).toEqual([{ kind: 'proficiency', id: weaponId }]);
    }
    const options = coreCatalog.choiceOptions.filter((entry) => entry.grantId === exoticWeaponsGrant);
    expect(options).toHaveLength(36);
  });
});

describe('R6: Dwarf Traits', () => {
  it('Stubborn removes Duergar immunities and adds the borrowed feature with its +2 Will', () => {
    const result = sheet(character('duergar', { [duergarGrant]: ['arg-duergar-stubborn'] }));
    expect(feature(result, 'duergar-immunities')).toBeUndefined();
    expect(feature(result, 'dwarf-stubborn')).toBeDefined();
    expect(feature(result, 'arg-duergar-stubborn')).toBeDefined();
    // The borrowed Stubborn feature grants +2 Will vs charm and compulsion.
    const stubborn = feature(result, 'dwarf-stubborn');
    expect(stubborn?.summary).toContain('charm and compulsion');
  });

  it('Magic Resistant gives spell resistance 5 + character level', () => {
    const result = sheet(character('duergar', { [duergarGrant]: ['arg-duergar-magic-resistant'] }));
    expect(feature(result, 'duergar-immunities')).toBeUndefined();
    expect(feature(result, 'dwarf-magic-resistant')).toBeDefined();
    const sr = result.defenses.find(({ kind }) => kind === 'sr');
    expect(sr).toBeDefined();
    expect(sr?.label).toBe('SR 6'); // 5 + level 1
  });

  it('Relentless replaces Stability', () => {
    const result = sheet(character('duergar', { [duergarGrant]: ['arg-duergar-relentless'] }));
    expect(feature(result, 'duergar-stability')).toBeUndefined();
    expect(feature(result, 'dwarf-relentless')).toBeDefined();
  });

  it('Mountaineer replaces Stability', () => {
    const result = sheet(character('duergar', { [duergarGrant]: ['arg-duergar-mountaineer'] }));
    expect(feature(result, 'duergar-stability')).toBeUndefined();
    expect(feature(result, 'arg-dwarf-mountaineer')).toBeDefined();
  });
});

describe('R7: saves and sources', () => {
  it('a character without the new picks keeps its numbers; only the slot counters grow', () => {
    const plain = sheet(character('drow'));
    expect(feature(plain, 'drow-dancing-lights')).toBeDefined();
    expect(feature(plain, 'drow-darkness')).toBeDefined();
    expect(feature(plain, 'drow-faerie-fire')).toBeDefined();
    // The slot counters are larger.
    expect(slotOf(character('drow'), drowGrant)?.allowed).toBe(8);
    expect(slotOf(character('tengu'), tenguGrant)?.allowed).toBe(2);
    expect(slotOf(character('duergar'), duergarGrant)?.allowed).toBe(6);
  });

  it('turning ARG off removes the options effects and turning it back on restores them', () => {
    const picks = { [drowGrant]: ['arg-drow-darklands-stalker'] };
    const scores = { str: 14, dex: 13, con: 12, int: 10, wis: 10, cha: 10 };
    const withArg = character('drow', picks, { baseScores: scores });
    expect(sheet(withArg).progression.ownedFeatIds.has('nimble-moves')).toBe(true);
    const withoutArg = character('drow', picks, { baseScores: scores, ...off('arg') });
    expect(sheet(withoutArg).progression.ownedFeatIds.has('nimble-moves')).toBe(false);
    expect(feature(sheet(withoutArg), 'arg-drow-darklands-stalker')).toBeUndefined();
  });
});

describe('R10: level-1 prerequisites for existing traits', () => {
  it("a level-1 half-orc with Shaman's Apprentice meets Diehard's Endurance prerequisite", () => {
    const choices = character('half-orc', {
      'half-orc-adjustment': ['racial-str'],
      [grantOf('half-orc')]: ['arg-half-orc-shamans-apprentice'],
      'level-one': ['diehard'],
    });
    const result = sheet(choices);
    const diehardSlot = result.choiceGroups.flatMap(({ slots }) => slots).find((slot) => slot.id === 'level-one');
    const diehard = diehardSlot?.selected.find((entry) => entry.id === 'diehard');
    expect(diehard?.effective).toBe(true);
    expect(diehard?.reason).toBeUndefined();
  });
});

describe('R8: loader rules', () => {
  it('accepts grant-feat with minimumAbility on features', () => {
    const feature = coreCatalog.features.find(({ id }) => id === 'arg-drow-darklands-stalker');
    expect(feature).toBeDefined();
    const grantFeat = feature!.effects.find((effect) => effect.kind === 'grant-feat');
    expect(grantFeat).toMatchObject({ kind: 'grant-feat', id: 'nimble-moves', minimumAbility: { ability: 'dex', value: 13 } });
  });

  it('accepts feat-equivalent on features', () => {
    const feature = coreCatalog.features.find(({ id }) => id === 'arg-tengu-claw-attack');
    expect(feature).toBeDefined();
    const equivalent = feature!.effects.find((effect) => effect.kind === 'feat-equivalent');
    expect(equivalent).toMatchObject({ kind: 'feat-equivalent', id: 'improved-unarmed-strike' });
  });

  it('accepts intelligence-plus allowance on an options pool', () => {
    const grant = coreCatalog.choiceGrants.find(({ id }) => id === exoticWeaponsGrant);
    expect(grant).toBeDefined();
    expect(grant!.allowance).toEqual({ kind: 'intelligence-plus', base: 3 });
    expect(grant!.pool.kind).toBe('options');
  });

  it('rejects feat-equivalent with an unknown feat id', () => {
    const yaml = `kind: features
entries:
  - id: test-feat-equivalent
    name: Test feat equivalent
    source: { kind: race, raceId: human }
    summary: A test feature.
    effects: [{ kind: feat-equivalent, id: missing-feat }]
`;
    expect(() => loadCatalog({ ...files(), 'test-features.yaml': yaml }))
      .toThrow(/unknown reference missing-feat/);
  });

  it('rejects feat-equivalent outside features', () => {
    const yaml = `kind: feats
entries:
  - id: test-feat
    name: Test feat
    category: general
    note: A test feat.
    prerequisites: []
    effects: [{ kind: feat-equivalent, id: improved-unarmed-strike }]
`;
    expect(() => loadCatalog({ ...files(), 'test-feats.yaml': yaml }))
      .toThrow(/feat-equivalent belongs on a feature/);
  });

  it('rejects minimumAbility on grant-feat outside features', () => {
    const yaml = `kind: feats
entries:
  - id: test-feat
    name: Test feat
    category: general
    note: A test feat.
    prerequisites: []
    effects: [{ kind: grant-feat, id: nimble-moves, minimumAbility: { ability: dex, value: 13 } }]
`;
    expect(() => loadCatalog({ ...files(), 'test-feats.yaml': yaml }))
      .toThrow(/minimumAbility belongs on a feature's grant-feat/);
  });

  it('rejects intelligence-plus on a non-options pool', () => {
    const yaml = `kind: choice-grants
entries:
  - id: test-grant
    name: Test grant
    groupId: level-feat
    owner: { kind: race, id: human }
    allowance: { kind: intelligence-plus, base: 3 }
    pool: { kind: feats, category: general }
    required: true
`;
    expect(() => loadCatalog({ ...files(), 'test-grants.yaml': yaml }))
      .toThrow(/an intelligence-plus allowance needs an options pool/);
  });
});
