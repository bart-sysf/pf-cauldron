import { describe, expect, it } from 'vitest';
import { characterCatalog } from '../src/catalog/character-catalog';
import { coreCatalog } from '../src/catalog/core';
import {
  createCharacter, emptySession, evaluateCharacter, type AdvancementEntry, type CharacterChoices,
} from '../src/engine/character';
import { carried, inventory, worn } from './seeds';

const level = (classId: string, skillRanks: Record<string, number> = {}): AdvancementEntry =>
  ({ classId, hitDieResult: 6, skillRanks, picks: {}, replacements: [] });

function character(classId: string, levels: number, changes: Partial<CharacterChoices> = {}): CharacterChoices {
  return {
    ...createCharacter(), generation: { method: 'manual' }, creationStep: null,
    classId, raceId: 'human', favoredClassIds: [classId],
    baseScores: { str: 14, dex: 16, con: 14, int: 10, wis: 12, cha: 10 },
    advancement: Array.from({ length: levels - 1 }, () => level(classId)),
    ...changes,
    picks: { 'human-adjustment': ['racial-str'], ...changes.picks },
  };
}
function sheet(choices: CharacterChoices) {
  return evaluateCharacter(characterCatalog(coreCatalog, choices), choices);
}
const feats = (...ids: string[]) => ({ 'level-one': [ids[0]!], 'human-bonus': ids.slice(1) });
const plate = () => inventory([worn('full-plate'), worn('heavy-steel-shield')]);
const skill = (result: ReturnType<typeof sheet>, id: string) => result.skills.find((entry) => entry.id === id)!;

const armor = (result: ReturnType<typeof sheet>) => ({
  ac: result.stats.ac, touch: result.stats.touchAc, flat: result.stats.flatFootedAc,
  maxDex: result.equipment.worn?.maxDex, penalty: result.equipment.worn?.checkPenalty, speed: result.stats.speed,
});

describe('armor and shield', () => {
  it('applies Armor Training and Shield Focus at fighter 7', () => {
    const result = sheet(character('fighter', 7, { picks: feats('shield-focus'), inventory: plate() }));
    expect(armor(result)).toEqual({ ac: 25, touch: 13, flat: 22, maxDex: 3, penalty: -6, speed: 30 });
  });

  it('keeps heavy armor slow at fighter 6', () => {
    const result = sheet(character('fighter', 6, { picks: feats('shield-focus'), inventory: plate() }));
    expect(armor(result)).toMatchObject({ ac: 24, maxDex: 2, penalty: -7, speed: 20 });
  });

  it('frees medium armor at fighter 3 and lets load still slow', () => {
    const breastplate = sheet(character('fighter', 3, { inventory: inventory([worn('breastplate')]) }));
    expect(armor(breastplate)).toMatchObject({ maxDex: 4, penalty: -3, speed: 30 });
    const loaded = sheet(character('fighter', 3, { inventory: inventory([worn('breastplate'), carried('breastplate', 2)]) }));
    expect(loaded.equipment.load.category).toBe('medium');
    expect(armor(loaded)).toMatchObject({ maxDex: 3, penalty: -3, speed: 20 });
    expect(loaded.progression.speedInfo.slowed?.source).toBe('Load');
  });

  it('reduces Armor Training with the Tactician archetype', () => {
    const result = sheet(character('fighter', 15, {
      picks: { 'fighter-archetype:fighter:1': ['fighter-archetype-tactician'] }, inventory: inventory([worn('full-plate')]),
    }));
    expect(armor(result)).toMatchObject({ maxDex: 3, penalty: -4 });
  });

  it('changes only the skills Steady Strength and Careful Sneak cover', () => {
    const choices = character('rogue', 3, {
      deityId: 'trudd', picks: { 'character-traits': ['isg-trait-steady-strength'] }, skillRanks: { stealth: 1 },
      advancement: [level('rogue', { stealth: 1 }), { ...level('rogue', { stealth: 1 }), picks: { 'level-feat:character:3': ['careful-sneak'] } }],
      inventory: inventory([worn('breastplate'), worn('heavy-steel-shield')]),
    });
    const result = sheet(choices);
    expect(['climb', 'stealth', 'acrobatics'].map((id) => skill(result, id).bits.penalty)).toEqual([-4, -2, -6]);
  });

  it('adds Two-Weapon Defense only with two weapons', () => {
    const two = inventory([worn('short-sword', 'main'), worn('short-sword', 'off')]);
    const one = inventory([worn('short-sword', 'main')]);
    const ac = (picks: string[], gear: typeof two, defensive = false) => sheet(character('fighter', 3, {
      picks: feats(...picks), inventory: gear,
      ...(defensive ? { session: { ...emptySession(), options: { 'fighting-defensively': 'turn' as const } } } : {}),
    })).stats.ac!;
    expect(ac(['two-weapon-fighting', 'two-weapon-defense'], two) - ac(['two-weapon-fighting'], two)).toBe(1);
    expect(ac(['two-weapon-fighting', 'two-weapon-defense'], two, true) - ac(['two-weapon-fighting'], two, true)).toBe(2);
    expect(ac(['two-weapon-fighting', 'two-weapon-defense'], one)).toBe(ac(['two-weapon-fighting'], one));
    expect(ac(['two-weapon-fighting', 'two-weapon-defense'], inventory([worn('quarterstaff', 'two-handed')])))
      .toBe(ac(['two-weapon-fighting', 'two-weapon-defense'], two));
  });

  it('applies Armor Expert to armor and Mounted Mastery to Ride only', () => {
    const penalties = (changes: Partial<CharacterChoices>) => {
      const result = sheet(character('cavalier', 8, { inventory: plate(), ...changes }));
      return ['climb', 'ride'].map((id) => skill(result, id).bits.penalty);
    };
    expect(penalties({})).toEqual([-8, -8]);
    expect(penalties({ picks: { 'character-traits': ['apg-trait-armor-expert'] } })).toEqual([-7, -7]);
    expect(penalties({ picks: { 'cavalier-order:cavalier:1': ['cavalier-order-sword'] } })).toEqual([-8, 0]);
  });

  it('does not count unarmed weapons as a second weapon', () => {
    const choices = (second: string) => sheet(character('fighter', 3, {
      picks: feats('two-weapon-fighting', 'two-weapon-defense'), inventory: inventory([worn('short-sword', 'main'), worn(second, 'off')]),
    })).stats.ac!;
    expect(choices('short-sword') - choices('gauntlet')).toBe(1);
  });

  it('gives Armor Mastery DR only with armor or a shield', () => {
    const dr = (gear: ReturnType<typeof inventory>) => sheet(character('fighter', 19, { inventory: gear }))
      .defenses.filter(({ kind }) => kind === 'dr').map(({ label }) => label);
    expect(dr(inventory([worn('breastplate')]))).toEqual(['DR 5/—']);
    expect(dr(inventory([worn('heavy-steel-shield')]))).toEqual(['DR 5/—']);
    expect(dr(inventory([]))).toEqual([]);
  });
});

describe('skills and always-on bonuses', () => {
  it('gives Alertness +4 on the skill with 10 ranks', () => {
    const result = sheet(character('fighter', 10, {
      picks: feats('alertness'), skillRanks: { perception: 1, 'sense-motive': 1 },
      advancement: Array.from({ length: 9 }, (_, index) => level('fighter', index < 8
        ? { perception: 1, 'sense-motive': 1 } : { 'sense-motive': 1 })),
    }));
    const alertness = (id: string) => skill(result, id).parts.find(({ source }) => source === 'Alertness')?.value;
    expect([skill(result, 'perception').rank, skill(result, 'sense-motive').rank]).toEqual([9, 10]);
    expect([alertness('perception'), alertness('sense-motive')]).toEqual([2, 4]);
  });

  it('adds Breadth of Experience to Knowledge and Profession', () => {
    const result = sheet(character('fighter', 1, { raceId: 'dwarf', picks: feats('breadth-of-experience') }));
    for (const id of ['knowledge-arcana', 'profession-sailor']) {
      expect(skill(result, id).parts).toContainEqual(expect.objectContaining({ source: 'Breadth of Experience', value: 2 }));
      expect(skill(result, id).unavailable).toBe(false);
    }
  });

  it('counts Sharp Senses in place of keen senses, and Master Alchemist and Aquatic Combatant', () => {
    const elf = sheet(character('fighter', 1, { raceId: 'elf', picks: { 'level-one': ['sharp-senses'] } }));
    expect(skill(elf, 'perception').parts.filter(({ ignored }) => !ignored).map(({ source, value }) => [source, value]))
      .toEqual([['Sharp Senses', 4]]);
    for (const [feat, id] of [['master-alchemist', 'craft-alchemy'], ['aquatic-combatant', 'swim']] as const) {
      // Master Alchemist needs 5 ranks, so the feat is taken at level 5.
      const result = sheet(character('fighter', 5, { skillRanks: { [id]: 1 }, advancement: Array.from({ length: 4 }, (_, index) =>
        ({ ...level('fighter', { [id]: 1 }), picks: (index === 3 ? { 'level-feat:character:5': [feat] } : {}) as Record<string, string[]> })) }));
      expect(skill(result, id).parts.map(({ value }) => value)).toContain(2);
    }
  });

  it("uses Charisma for a starknife with Desna's Shooting Star", () => {
    expect(coreCatalog.feats.find(({ id }) => id === 'divine-fighting-technique-desna')!.effects)
      .toEqual(['attack', 'damage'].map((target) => ({
        kind: 'ability-substitute', ability: 'cha', from: ['str', 'dex'], target, weapon: 'starknife', mode: 'best',
      })));
  });

  it('raises AC with Ironhide for an orc', () => {
    const orc = (picks: string[]) => sheet(character('fighter', 1, { raceId: 'orc', picks: { 'level-one': picks } }));
    expect(coreCatalog.feats.find(({ id }) => id === 'ironhide')!.prerequisites)
      .toContainEqual({ kind: 'races', ids: ['dwarf', 'half-orc', 'orc'] });
    expect(orc(['ironhide']).stats.ac! - orc([]).stats.ac!).toBe(1);
  });

  it('has one bite with Razortusk and Toothy', () => {
    const result = sheet(character('fighter', 1, {
      raceId: 'half-orc', picks: { 'half-orc-adjustment': ['racial-str'], 'level-one': ['razortusk'], 'alternate-racial-traits': ['apg-half-orc-toothy'] },
      inventory: inventory([]),
    }));
    expect(result.equipment.weapons.filter(({ name }) => name === 'Bite')).toHaveLength(1);
  });
});

describe('saved characters and text', () => {
  it('loads an old save without changing its choices', () => {
    const choices = character('fighter', 7, { picks: feats('shield-focus', 'alertness'), inventory: plate() });
    const before = structuredClone(choices);
    const result = sheet(choices);
    expect(result.issues.filter(({ field }) => field.startsWith('choice:level-one'))).toEqual([]);
    expect(choices).toEqual(before);
  });

  it.each([
    ['arg-elf-arcane-focus', '+2 racial bonus on concentration checks to cast arcane spells defensively.',
      '+2 racial bonus on concentration checks when casting arcane spells defensively.'],
    ['arg-fetchling-shadow-magic', '+1 racial DC for your illusion spells of the shadow subschool.',
      '+1 racial DC for your illusion spells of the shadow subschool.'],
    ['arg-duergar-deep-magic', '+2 racial on caster level checks to overcome spell resistance and on dispel checks.',
      '+2 racial on caster level checks to overcome spell resistance and on dispel checks.'],
    ['arg-gnome-fell-magic', ...Array(2).fill('With Wisdom 11 or higher, cast Bleed, Chill Touch, Detect Poison and Touch of Fatigue once per day each. You also add +1 to the DC of necromancy spells.') as [string, string]],
    ['arg-drow-seducer', ...Array(2).fill('With Wisdom 15 or higher, cast charm person once per day at a caster level equal to your character level. Your enchantment spells have +1 DC. Add it to your spell-like abilities yourself.') as [string, string]],
    ['arg-svirfneblin-stoneseer', ...Array(2).fill('Constant nondetection, and +1 caster level for earth spells. Cast magic stone, stone shape and stone tell once per day each at your class level. Apply nondetection yourself.') as [string, string]],
    ['arg-merfolk-seasinger', '+2 racial bonus on Perform (sing), and +1 to the DC of language-dependent spells.',
      '+2 racial bonus on Perform (sing) checks, and +1 to the save DC of your language-dependent spells.'],
    ['arg-aasimar-heavenborn', ...Array(2).fill('+2 Knowledge (planes). Your good and light spells have +1 caster level.') as [string, string]],
    ['arg-human-heart-of-the-sea', ...Array(2).fill('+2 racial Profession (sailor) and Swim, both class skills. You gain +4 concentration underwater. You hold your breath twice as long; apply that yourself.') as [string, string]],
  ])('%s says what the sheet does', (id, note, summary) => {
    expect(coreCatalog.choiceOptions.find((option) => option.id === id)?.note).toBe(note);
    expect(coreCatalog.features.find((feature) => feature.id === id)?.summary).toBe(summary);
  });
});
