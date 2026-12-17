import { describe, expect, it } from 'vitest';
import { explain, type ExplainKey } from '../src/engine/explain';
import { createCharacter, type AdvancementEntry, type CharacterChoices } from '../src/engine/character';
import { maneuverText } from '../src/engine/features';
import { characterCatalog } from '../src/catalog/character-catalog';
import { evaluateCharacter } from '../src/engine/character';
import { coreCatalog, evaluate, inventory, withSession, worn } from './seeds';

const base = (changes: Partial<CharacterChoices>): CharacterChoices => ({
  ...createCharacter(), generation: { method: 'manual' }, creationStep: null, ...changes,
});
const level = (classId: string, changes: Partial<AdvancementEntry> = {}): AdvancementEntry =>
  ({ classId, hitDieResult: 4, skillRanks: {}, picks: {}, replacements: [], ...changes });

/** Fighter 8, current Str 18 and Dex 14, Combat Expertise, Improved Trip and Greater Trip. */
function fighter(raceId: 'human' | 'dwarf', changes: Partial<CharacterChoices> = {}): CharacterChoices {
  return base({
    raceId, classId: 'fighter', favoredClassIds: ['fighter'],
    baseScores: { str: raceId === 'human' ? 14 : 16, dex: 14, con: 12, int: 13, wis: 10, cha: 10 },
    picks: { ...(raceId === 'human' ? { 'human-adjustment': ['racial-str'] } : {}), 'level-one': ['combat-expertise'], 'fighter-bonus': ['improved-trip'] },
    advancement: [2, 3, 4, 5, 6, 7, 8].map((at) => level('fighter', {
      ...(at === 4 || at === 8 ? { abilityIncrease: 'str' as const } : {}),
      picks: at === 6 ? { 'fighter-bonus:fighter:6': ['greater-trip'] } : {},
    })),
    ...changes,
  });
}
const view = (choices: CharacterChoices, id: string) => evaluate(choices).progression.maneuvers.find((entry) => entry.id === id)!;

describe('maneuver numbers', () => {
  it('adds the bonuses of a maneuver to its own CMB and CMD only', () => {
    const result = evaluate(fighter('human'));
    const broken = [...result.mechanicalIssues, ...evaluate(fighter('dwarf')).mechanicalIssues];
    expect(broken.filter(({ message }) => /prerequisite|require|can't|cannot|not allowed|no longer/i.test(message))).toEqual([]);
    expect(result.stats).toMatchObject({ cmb: 12, cmd: 24 });
    expect(view(fighter('human'), 'trip')).toMatchObject({ cmb: 16, cmd: 26, safe: true, special: true });
    expect(view(fighter('human'), 'bull-rush')).toMatchObject({ cmb: 12, cmd: 24, safe: false, special: false });
  });

  it('keeps an extra condition as a line of the maneuver and out of its numbers', () => {
    const dwarf = fighter('dwarf');
    expect(view(dwarf, 'trip')).toMatchObject({ cmb: 16, cmd: 26 });
    const bullRush = view(dwarf, 'bull-rush');
    expect(bullRush).toMatchObject({ cmb: 12, cmd: 24, special: true });
    expect(bullRush.lines).toEqual([expect.objectContaining({ target: 'cmd', value: 4, vs: 'while standing on the ground', bonusType: 'racial', sources: ['Stability'] })]);
  });

  it('counts the king crab familiar as a grapple bonus', () => {
    const wizard = base({
      raceId: 'human', classId: 'wizard', favoredClassIds: ['wizard'],
      baseScores: { str: 10, dex: 10, con: 10, int: 16, wis: 10, cha: 10 }, picks: { 'human-adjustment': ['racial-int'],
        'wizard-bond:wizard:1': ['wizard-bond-familiar'], 'wizard-familiar:wizard:1': ['wizard-familiar-king-crab'] },
      advancement: [2, 3, 4, 5].map(() => level('wizard')),
    });
    const result = evaluate(wizard);
    expect(result.stats.cmb).toBe(2);
    expect(view(wizard, 'grapple')).toMatchObject({ cmb: 4, special: true });
  });

  it('lets a general bonus and a maneuver bonus of one type share the stacking rule', () => {
    const grappler = base({
      raceId: 'human', classId: 'fighter', favoredClassIds: ['fighter'], baseScores: { str: 14, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
      picks: { 'human-adjustment': ['racial-str'] }, inventory: inventory([worn('anacondas-coils')]),
    });
    const plain = view(grappler, 'grapple');
    expect(plain.cmb).toBe(evaluate(grappler).stats.cmb! + 2);
    const general = withSession(grappler, { custom: [{ id: 'g', label: 'Guidance', value: 2, bonusType: 'competence', target: { kind: 'stat', stat: 'cmb' } }] });
    expect(view(general, 'grapple').cmb).toBe(evaluate(general).stats.cmb);
  });

  it('shows nothing for a character without a class', () => {
    const empty = base({ raceId: 'human', baseScores: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 } });
    for (const entry of evaluate(empty).progression.maneuvers) expect(entry).toMatchObject({ cmb: null, cmd: null, special: false });
  });

  it('words a list of maneuvers in the order of the catalog', () => {
    expect(maneuverText('cmb', ['trip', 'disarm', 'bull-rush'])).toBe('to bull rush, disarm or trip');
    expect(maneuverText('cmd', ['trip'], 'while standing on the ground')).toBe('against trip while standing on the ground');
  });
});

describe('Maneuver Mastery', () => {
  const oracle = (extra: AdvancementEntry[] = []) => base({
    raceId: 'human', classId: 'oracle', favoredClassIds: ['oracle'], baseScores: { str: 12, dex: 10, con: 10, int: 10, wis: 10, cha: 16 },
    picks: {
      'human-adjustment': ['racial-cha'], 'oracle-mystery:oracle:1': ['oracle-mystery-battle'], 'oracle-curse:oracle:1': ['oracle-curse-haunted'],
      'oracle-energy:oracle:1': ['oracle-energy-cure'], 'oracle-revelation:oracle:1': ['oracle-revelation-battle-maneuver-mastery'],
      'oracle-maneuver-mastery:character:1': ['oracle-maneuver-trip'],
    },
    advancement: [...[2, 3, 4, 5, 6, 7, 8].map(() => level('oracle')), ...extra],
  });
  it('replaces the base attack bonus of the oracle for the chosen maneuver and grants the improved feat', () => {
    const choices = oracle();
    expect(view(choices, 'trip')).toMatchObject({ safe: true, special: true });
    const general = evaluate(choices).stats.cmb!;
    // Oracle 8 has +6 base attack: mastery adds +2 and Improved Trip adds +2.
    expect(view(choices, 'trip').cmb).toBe(general + 4);
    expect(view(choices, 'bull-rush').cmb).toBe(general);
  });
  it('counts a magus arcana for the same maneuver too', () => {
    const choices = oracle([1, 2, 3].map((at) => level('magus', at === 3 ? { picks: { 'magus-arcana:magus:3': ['magus-arcana-maneuver-mastery-trip'] } } : {})));
    const general = evaluate(choices).stats.cmb!;
    expect(evaluate(choices).progression.trace.maneuverBab.map(({ label }) => label)).toEqual(['Maneuver Mastery', 'Maneuver Mastery (Magus)']);
    expect(view(choices, 'trip').cmb).toBe(general + 2 + 2 + 1);
  });
});

describe('explaining a maneuver', () => {
  const sum = (choices: CharacterChoices, key: ExplainKey) => {
    const sheet = evaluate(choices).progression;
    const result = explain({ catalog: coreCatalog, choices, characterId: 'c', sheet, combat: false }, key)!;
    const section = result.sections[0]!;
    expect(section.adds).toBe(true);
    return { section, result };
  };
  it('adds up the Trip CMB and CMD of the dwarf', () => {
    const dwarf = fighter('dwarf');
    expect(sum(dwarf, 'maneuver:trip:cmb').section.total).toBe(16);
    const { section, result } = sum(dwarf, 'maneuver:trip:cmd');
    expect(section.total).toBe(26);
    expect(result.situational).toEqual(['+4 racial while standing on the ground (Stability)']);
  });
  it('lists the maneuver bonuses in the general CMB popup', () => {
    const human = fighter('human');
    const sheet = evaluate(human).progression;
    const popup = explain({ catalog: coreCatalog, choices: human, characterId: 'c', sheet, combat: false }, 'cmb')!;
    expect(popup.situational).toContain('+4 to trip (Improved Trip, Greater Trip)');
  });
});

describe('state-gated and capped bonuses', () => {
  const monk = (activeStates: string[], charge: boolean) => {
    const ranks = { acrobatics: 1, 'perform-dance': 1 };
    const choices = base({
      raceId: 'human', classId: 'monk', favoredClassIds: ['monk'], baseScores: { str: 12, dex: 14, con: 12, int: 12, wis: 14, cha: 10 },
      picks: { 'human-adjustment': ['racial-dex'] }, skillRanks: ranks,
      advancement: [level('monk', { skillRanks: ranks }), level('monk', { skillRanks: ranks, picks: { 'level-feat:character:3': ['janni-style'] } })],
      activeStates,
    });
    return charge ? withSession(choices, { options: { charge: 'turn' } }) : choices;
  };
  it('lowers AC and CMD by 1 for a charge with Janni Style, not by 2', () => {
    const plain = evaluate(monk([], true)).stats;
    const janni = evaluate(monk(['janni-style'], true)).stats;
    expect(janni.ac).toBe(plain.ac! + 1);
    expect(janni.cmd).toBe(plain.cmd! + 1);
    expect(evaluate(monk(['janni-style'], false)).stats).toMatchObject({ ac: evaluate(monk([], false)).stats.ac, cmd: evaluate(monk([], false)).stats.cmd });
  });
  it('counts the favored class critical confirmation option per step and stops at the maximum', () => {
    const ranger = (picks: number) => base({
      raceId: 'elf', classId: 'ranger', favoredClassIds: ['ranger'], baseScores: { str: 12, dex: 14, con: 12, int: 10, wis: 12, cha: 10 },
      advancement: Array.from({ length: picks }, () => level('ranger', { favoredBenefit: 'apg-favored-elf-ranger' })),
      ruleChoices: { 'favored-elf-ranger-weapon': ['longbow'] },
    });
    const value = (picks: number) => evaluate(ranger(picks)).conditionals.find(({ target }) => target === 'attack')?.value;
    expect(value(3)).toBe(1);
    expect(value(10)).toBe(4);
  });
});

describe('homebrew, old saves and styles', () => {
  const grappler = () => base({
    raceId: 'human', classId: 'fighter', favoredClassIds: ['fighter'], baseScores: { str: 14, dex: 10, con: 10, int: 13, wis: 10, cha: 10 },
    picks: { 'human-adjustment': ['racial-str'], 'level-one': ['combat-expertise'], 'fighter-bonus': ['improved-trip'] },
    advancement: [level('fighter')],
  });
  it('keeps a homebrew bonus "to trip" as a general line that does not count in the Trip number', () => {
    const source = { id: 'hb-tripper01', name: 'Tripper', updatedAt: '2026-11-27T12:00:00.000Z', entries: [
      { id: 'hb-tripboots', kind: 'item' as const, name: 'Boots of tripping', description: '', slot: 'feet' as const, price: 0, weight: 0,
        effects: [{ kind: 'stat-modifier' as const, stat: 'cmb' as const, value: 1, bonusType: 'luck' as const, vs: 'to trip' }] },
    ] };
    const choices = { ...grappler(), homebrew: [source], inventory: inventory([worn('hb-tripboots')]) };
    const sheet = evaluateCharacter(characterCatalog(coreCatalog, choices), choices);
    const plain = evaluate(grappler());
    expect(sheet.progression.maneuvers.find(({ id }) => id === 'trip')!.cmb).toBe(plain.progression.maneuvers.find(({ id }) => id === 'trip')!.cmb);
    expect(sheet.conditionals).toContainEqual(expect.objectContaining({ target: 'cmb', vs: 'to trip', value: 1 }));
    expect(sheet.conditionals.find(({ target, maneuvers }) => target === 'cmb' && maneuvers)).toMatchObject({ vs: 'to trip', value: 2 });
  });
  it('loads a character saved before maneuvers existed', () => {
    const saved = JSON.parse(JSON.stringify(grappler()));
    delete saved.session;
    const result = evaluate(saved);
    expect(result.stats.cmb).not.toBeNull();
    expect(result.progression.maneuvers).toHaveLength(10);
  });
  it('shows a Fearless Zeal bonus that grows with the level', () => {
    const zeal = (count: number) => base({
      raceId: 'human', classId: 'fighter', favoredClassIds: ['fighter'], baseScores: { str: 14, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
      picks: { 'human-adjustment': ['racial-str'] },
      advancement: Array.from({ length: count - 1 }, (_, index) => level('fighter', index === 5 ? { picks: { 'level-feat:character:7': ['fearless-zeal-story'] } } : {})),
    });
    const line = (count: number) => evaluate(zeal(count)).conditionals.find(({ target, vs }) => target === 'attack' && vs === 'for one roll per day')?.value;
    expect(line(9)).toBe(2);
    expect(line(10)).toBe(4);
  });
  it('counts Tiger Claws only while the style is on', () => {
    const tiger = (activeStates: string[]) => base({
      raceId: 'human', classId: 'monk', favoredClassIds: ['monk'], baseScores: { str: 16, dex: 14, con: 12, int: 10, wis: 14, cha: 10 },
      picks: { 'human-adjustment': ['racial-str'], 'monk-bonus-feat:monk:1': ['monk-bonus-feat-dodge'] },
      advancement: [level('monk'), level('monk', { picks: { 'level-feat:character:3': ['tiger-style'] } }), level('monk'), level('monk', { picks: { 'level-feat:character:5': ['tiger-claws'] } })],
      activeStates,
    });
    const lines = (states: string[]) => evaluate(tiger(states)).conditionals.filter(({ vs }) => vs.includes('Tiger Claws'));
    expect(lines([])).toEqual([]);
    expect(lines(['tiger-style'])).toEqual([expect.objectContaining({ value: 2, vs: 'to bull rush after a two-handed Tiger Claws hit' })]);
  });
  it('marks the bonus that does not stack in the grapple popup', () => {
    const choices = withSession({ ...grappler(), inventory: inventory([worn('anacondas-coils')]) },
      { custom: [{ id: 'g', label: 'Guidance', value: 2, bonusType: 'competence', target: { kind: 'stat', stat: 'cmb' } }] });
    const sheet = evaluate(choices).progression;
    const popup = explain({ catalog: coreCatalog, choices, characterId: 'c', sheet, combat: false }, 'maneuver:grapple:cmb')!;
    expect(popup.sections[0]!.parts.filter(({ dropped }) => dropped)).toHaveLength(1);
    expect(popup.sections[0]!.adds).toBe(true);
  });
});
