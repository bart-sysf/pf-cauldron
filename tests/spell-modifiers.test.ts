import { describe, expect, it } from 'vitest';
import { characterCatalog } from '../src/catalog/character-catalog';
import { coreCatalog } from '../src/catalog/core';
import { allSpellTexts } from '../src/catalog/spell-texts';
import {
  createCharacter, evaluateCharacter, type AdvancementEntry, type CharacterChoices, type PreparedSpell,
} from '../src/engine/character';
import { magusCandidates, magusRolls, magusWeapons } from '../src/engine/magus';
import { combatSummary } from '../src/engine/progression';
import { printSheet } from '../src/engine/print-sheet';
import { buffForSpell } from '../src/engine/spell-casting';
import {
  casterLevelFor, concentrationFor, dcNotes, situationalSpellLines, spellBonus, spellNumbers, spellResistanceFor, type SpellModifier,
} from '../src/engine/spell-modifiers';
import { casterClasses, staffCasting } from '../src/engine/staves';
import { inventory, worn } from './seeds';

const texts = allSpellTexts();
const level = (classId: string): AdvancementEntry => ({ classId, hitDieResult: 4, skillRanks: {}, picks: {}, replacements: [] });
const spell = (id: string) => coreCatalog.spells.find((entry) => entry.id === id)!;
const row = (spellId: string, slotLevel: number): PreparedSpell => ({ spellId, slotLevel, slot: 'regular' });

function caster(classId: string, levels: number, raceId: string, adjustment: string, feats: string[] = [],
  extra: Partial<CharacterChoices> = {}): CharacterChoices {
  return {
    ...createCharacter(), generation: { method: 'manual' }, creationStep: null,
    classId, raceId, favoredClassIds: [classId], alignment: 'Neutral',
    baseScores: { str: 10, dex: 12, con: 12, int: 16, wis: 14, cha: 12 },
    advancement: Array.from({ length: levels - 1 }, () => level(classId)),
    ...extra,
    picks: { [`${raceId}-adjustment`]: [adjustment], 'level-one': feats.slice(0, 1), 'human-bonus': feats.slice(1), ...extra.picks },
  };
}
const wizard = (feats: string[] = [], extra: Partial<CharacterChoices> = {}) =>
  caster('wizard', 10, 'human', 'racial-int', feats, {
    spells: { favorites: [], classes: { wizard: { prepared: [row('fireball', 3), row('haste', 3)], saved: [] } } },
    ...extra,
  });
function evaluate(choices: CharacterChoices) {
  const catalog = characterCatalog(coreCatalog, choices);
  const result = evaluateCharacter(catalog, choices);
  return { catalog, result, mods: result.progression.spellModifiers };
}
const printed = (choices: CharacterChoices, classId: string) =>
  printSheet(characterCatalog(coreCatalog, choices), choices, { spells: true, gear: false, companion: false, spellText: false }, texts)
    .casters.find((entry) => entry.classId === classId)!;

describe('modifiers for single spells and the class caster level', () => {
  const mods: SpellModifier[] = [
    { stat: 'caster-level', value: 2, source: 'Spell Specialization (Fireball)', spells: ['fireball'], feat: true },
    { stat: 'caster-level', value: 2, source: 'Magical Knack (Wizard)', classId: 'wizard', bonusType: 'trait' },
    { stat: 'concentration', value: 2, source: 'Test', classId: 'wizard' },
  ];
  it('counts a bonus for one spell on that spell only', () => {
    expect(spellBonus(mods, 'caster-level', 'wizard', spell('fireball'))).toBe(4);
    expect(spellBonus(mods, 'caster-level', 'wizard', spell('haste'))).toBe(2);
    expect(spellNumbers(mods, 'wizard', spell('haste')).casterLevel).toBe(2);
  });
  it('gives the class caster level without single spell bonuses, and never twice', () => {
    expect(casterLevelFor(mods, 'wizard', 5)).toBe(7);
    expect(casterLevelFor(mods, 'cleric', 5)).toBe(5);
  });
  it('raises concentration and spell resistance with the class caster level', () => {
    const cl = casterLevelFor(mods, 'wizard', 5);
    expect(concentrationFor(mods, 'wizard', cl, 4).value).toBe(7 + 4 + 2);
    expect(spellResistanceFor([{ stat: 'spell-resistance', value: 2, source: 'T' }], 'wizard', cl)).toBe(9);
  });
});

describe('matching and stacking', () => {
  const mods: SpellModifier[] = [
    { stat: 'dc', value: 1, source: 'Spell Focus (Evocation)', schools: ['evocation'] },
    { stat: 'dc', value: 1, source: 'Greater Spell Focus (Evocation)', schools: ['evocation'] },
    { stat: 'dc', value: 1, bonusType: 'racial', source: 'Shadow Magic', subschools: ['shadow'], descriptors: ['shadow'] },
    { stat: 'concentration', value: 2, bonusType: 'trait', source: 'Focused Mind' },
    { stat: 'concentration', value: 1, bonusType: 'trait', source: 'Arcane Temper' },
    { stat: 'concentration', value: 4, source: 'Combat Casting', defensive: true },
    { stat: 'concentration', value: 2, bonusType: 'racial', source: 'Arcane Focus', arcane: true, defensive: true },
    { stat: 'concentration', value: 4, source: 'Dimensional Agility', vs: 'to cast teleportation spells' },
  ];

  it('matches schools, subschools and descriptors, and stacks by type', () => {
    expect(spellBonus(mods, 'dc', 'wizard', spell('fireball'))).toBe(2);
    expect(spellBonus(mods, 'dc', 'wizard', spell('haste'))).toBe(0);
    expect(spellBonus(mods, 'dc', 'wizard', spell('shadow-conjuration'))).toBe(1);
  });

  it('keeps trait bonuses from adding up and splits the defensive number', () => {
    expect(concentrationFor(mods, 'wizard', 10, 4)).toEqual({ value: 16, defensive: 22 });
    expect(concentrationFor(mods, 'cleric', 10, 4)).toEqual({ value: 16, defensive: 20 });
    expect(concentrationFor([], 'wizard', 3, 3)).toEqual({ value: 6 });
    expect(concentrationFor([{ stat: 'concentration', value: 4, source: 'Combat Casting', defensive: true }], 'wizard', 3, 3))
      .toEqual({ value: 6, defensive: 10 });
  });

  it('writes notes and situational lines with their sources', () => {
    expect(dcNotes(mods, 'wizard')).toEqual([
      '+1 save DC for evocation spells (Spell Focus (Evocation))',
      '+1 save DC for evocation spells (Greater Spell Focus (Evocation))',
      '+1 racial save DC for shadow spells (Shadow Magic)',
    ]);
    expect(situationalSpellLines(mods, 'wizard')).toEqual(['Concentration +4 to cast teleportation spells (Dimensional Agility)']);
  });

  it('shows spell resistance only with a permanent bonus', () => {
    expect(spellResistanceFor([], 'wizard', 10)).toBeUndefined();
    expect(spellResistanceFor([{ stat: 'spell-resistance', value: 2, source: 'Spell Penetration' }], 'wizard', 10)).toBe(12);
    expect(spellResistanceFor([{ stat: 'spell-resistance', value: 2, source: 'Allied Spellcaster', vs: 'with an ally' }], 'wizard', 10))
      .toBeUndefined();
  });
});

describe('worked examples', () => {
  const focused = () => wizard(['spell-focus-evocation', 'greater-spell-focus-evocation']);

  it('raises the save DC of matching spells and leaves the level DC', () => {
    const print = printed(focused(), 'wizard');
    const third = print.levels.find(({ level }) => level === 3)!;
    expect(third.dc).toBe(17);
    expect(third.rows.map(({ spell, save }) => [spell.id, /DC (\d+)/.exec(save)?.[1]]))
      .toEqual([['fireball', '19'], ['haste', '17']]);
  });

  it('adds Combat Casting and Focused Mind to concentration', () => {
    const concentration = (choices: CharacterChoices) => {
      const { mods } = evaluate(choices);
      return concentrationFor(mods, 'wizard', 10, 4);
    };
    expect(concentration(wizard(['combat-casting']))).toEqual({ value: 14, defensive: 18 });
    expect(concentration(wizard(['combat-casting'], { picks: { 'character-traits': ['apg-trait-focused-mind'] } })))
      .toEqual({ value: 16, defensive: 20 });
  });

  it('adds spell resistance checks for Spell Penetration and elven magic', () => {
    expect(spellResistanceFor(evaluate(wizard(['spell-penetration'])).mods, 'wizard', 10)).toBe(12);
    const elf = caster('wizard', 10, 'elf', 'racial-int', ['spell-penetration']);
    expect(spellResistanceFor(evaluate(elf).mods, 'wizard', 10)).toBe(14);
    expect(printed(wizard(['spell-penetration', 'dimensional-agility']), 'wizard').notes)
      .toEqual(['Spell resistance +12', 'Concentration +4 to cast teleportation spells (Dimensional Agility)']);
  });

  it('adds the wayang shadow bonus to shadow conjuration', () => {
    const dc = (race: string) => {
      const choices = caster('wizard', 10, race, 'racial-int', [], {
        spells: { favorites: [], classes: { wizard: { prepared: [row('shadow-conjuration', 4)], saved: [] } } },
      });
      return /DC (\d+)/.exec(printed(choices, 'wizard').levels.find(({ level }) => level === 4)!.rows[0]!.save)?.[1];
    };
    expect(Number(dc('wayang')) - Number(dc('human'))).toBe(1);
  });

  it('raises the caster level of light spells for Heavenborn', () => {
    const choices = caster('cleric', 5, 'aasimar', 'racial-wis', [], {
      picks: { 'arg-aasimar-alternate-traits': ['arg-aasimar-heavenborn'] },
      spells: { favorites: [], classes: { cleric: { prepared: [row('daylight', 3)], saved: [] } } },
    });
    const daylight = printed(choices, 'cleric').levels.find(({ level }) => level === 3)!.rows
      .find(({ spell }) => spell.id === 'daylight')!;
    expect(daylight.timeAndDuration).toContain('60 min.');
    expect(spellNumbers(evaluate(choices).mods, 'cleric', spell('daylight'))).toEqual({ dc: 0, casterLevel: 1 });
  });

  it('gives a cure spell in the cure sheet its own numbers', () => {
    const mods: SpellModifier[] = [
      { stat: 'dc', value: 1, source: 'Made up', schools: ['conjuration'] },
      { stat: 'caster-level', value: 1, source: 'Made up', schools: ['conjuration'] },
    ];
    expect(spellNumbers(mods, 'cleric', spell('cure-light-wounds'))).toEqual({ dc: 1, casterLevel: 1 });
    expect(spellNumbers(mods, 'cleric', spell('bless'))).toEqual({ dc: 0, casterLevel: 0 });
  });

  it('lengthens a started buff for a matching descriptor', () => {
    const mods: SpellModifier[] = [{ stat: 'caster-level', value: 1, source: 'Made up', descriptors: ['mind-affecting'] }];
    const casterLevel = 5 + spellNumbers(mods, 'cleric', spell('bless')).casterLevel;
    expect(buffForSpell(coreCatalog, 'bless', casterLevel)?.rounds).toBe(60);
  });
});

describe('staves and Magus', () => {
  it('uses the per-spell DC and caster level of a staff', () => {
    const { result, catalog } = evaluate(wizard(['spell-focus-evocation']));
    const power = { id: 'fireball', level: 3, casterLevel: 8 };
    expect(staffCasting(catalog, casterClasses(result), power)).toEqual({ casterLevel: 10, listed: true, dc: 18 });
  });

  it('adds permanent bonuses to the Magus concentration check, with and without Combat Casting', () => {
    const check = (feats: string[]) => {
      const choices = caster('magus', 4, 'human', 'racial-int', feats, {
        spells: { favorites: [], classes: { magus: { prepared: [row('shocking-grasp', 1)], saved: [] } } },
        inventory: inventory([worn('scimitar', 'main')]),
        picks: { 'spells:magus:1:1': ['shocking-grasp'] },
      });
      const { catalog, result } = evaluate(choices);
      const combat = combatSummary(catalog, choices, result.progression);
      const weapon = magusWeapons(catalog, choices, combat, 'combat')[0]!;
      const candidate = magusCandidates(catalog, choices, combat, 'combat', texts)[0]!;
      return magusRolls(combat, 'combat', weapon, candidate, { defensive: true, penalty: 0, sameTarget: false, bonus: '' })
        .concentration!.modifier;
    };
    const plain = check([]);
    expect(check(['combat-casting']) - plain).toBe(4);
    expect(check(['combat-casting', 'uncanny-concentration']) - plain).toBe(6);
  });
});
