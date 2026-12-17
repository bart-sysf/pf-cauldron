import { describe, expect, it } from 'vitest';
import { characterCatalog } from '../src/catalog/character-catalog';
import { createCharacter, emptySession, evaluateCharacter, type AdvancementEntry, type CharacterChoices, type TableSession } from '../src/engine/character';
import {
  endEncounter, endState, extendReserveState, freeStateBlocked, reserveStateBlocked, rest, setTrackTurns, spendUse, spentUseCount,
  startDayState, startFreeState, startReserveState, startState, startTurn,
} from '../src/engine/session';
import { coreCatalog, inventory, worn } from './seeds';

const base = (changes: Partial<CharacterChoices>): CharacterChoices => ({
  ...createCharacter(), generation: { method: 'manual' }, creationStep: null, ...changes,
});
const level = (classId: string, changes: Partial<AdvancementEntry> = {}): AdvancementEntry =>
  ({ classId, hitDieResult: 4, skillRanks: {}, picks: {}, replacements: [], ...changes });
const levels = (classId: string, count: number, picks: Record<number, Record<string, string[]>> = {}) =>
  Array.from({ length: count }, (_, index) => level(classId, { picks: picks[index] ?? {} }));
const encounter = (round = 2): Partial<TableSession> => ({ encounter: { round, acted: true } });
const withSession = (choices: CharacterChoices, session: Partial<TableSession> = {}): CharacterChoices =>
  ({ ...choices, session: { ...emptySession(), ...choices.session, ...session } });

function run(choices: CharacterChoices) {
  const catalog = characterCatalog(coreCatalog, choices);
  const result = evaluateCharacter(catalog, choices);
  return { catalog, result, states: [...result.states, ...result.stateChoices] };
}
const turn = (choices: CharacterChoices) => {
  const { catalog, result } = run(choices);
  return startTurn(catalog, choices, result);
};
const on = (choices: CharacterChoices, id: string) => choices.activeStates?.includes(id) ?? false;
const roundsOf = (choices: CharacterChoices, id: string) => choices.session?.rounds?.[`state:${id}`];
const day = (choices: CharacterChoices, featureId: string) => {
  const { catalog, result, states } = run(choices);
  return startDayState(catalog, choices, featureId, result, states);
};
const free = (choices: CharacterChoices, featureId: string) => {
  const { catalog, result, states } = run(choices);
  return startFreeState(catalog, choices, featureId, result, states);
};
const reserve = (choices: CharacterChoices, featureId: string) => {
  const { catalog, result, states } = run(choices);
  return startReserveState(catalog, choices, featureId, result, states);
};
const more = (choices: CharacterChoices, featureId: string) => {
  const { catalog, result, states } = run(choices);
  return extendReserveState(catalog, choices, featureId, result, states);
};
const left = (choices: CharacterChoices, featureId: string) => {
  const { result } = run(choices);
  return result.features.find(({ id }) => id === featureId)!.usesMax! - spentUseCount(choices.session ?? emptySession(), featureId);
};

/** Human cleric of Lamashtu, Wis 14 and Cha 12, with the Demon subdomain of Chaos and the Strength domain. */
const cleric = (count: number, changes: Partial<CharacterChoices> = {}): CharacterChoices => base({
  raceId: 'human', classId: 'cleric', favoredClassIds: ['cleric'], deityId: 'lamashtu', alignment: 'Chaotic Evil',
  baseScores: { str: 10, dex: 10, con: 12, int: 10, wis: 14, cha: 12 },
  picks: { 'cleric-domain:cleric:1': ['cleric-domain-demon-chaos', 'cleric-domain-strength'] },
  advancement: levels('cleric', count - 1), ...changes,
});
const oracle = (count: number): CharacterChoices => base({
  raceId: 'human', classId: 'oracle', favoredClassIds: ['oracle'],
  baseScores: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 18 },
  picks: {
    'oracle-mystery:oracle:1': ['oracle-mystery-bones'], 'oracle-curse:oracle:1': ['oracle-curse-haunted'],
    'oracle-energy:oracle:1': ['oracle-energy-cure'], 'oracle-revelation:oracle:1': ['oracle-revelation-bones-armor-of-bones'],
  },
  advancement: levels('oracle', count - 1),
});

/** A cleric of Torag with the Defense and Caves subdomains. */
const torag = (count: number): CharacterChoices => withSession(cleric(count, {
  deityId: 'torag', alignment: 'Lawful Good', picks: { 'cleric-domain:cleric:1': ['cleric-domain-defense', 'cleric-domain-caves'] },
}), encounter());

describe('a state that ends on time', () => {
  it('Fury of the Abyss spends a use, runs one round, and ends at the next Start my turn', () => {
    const start = withSession(cleric(6), encounter());
    const { result } = run(start);
    expect(result.features.find(({ id }) => id === 'domain-subdomain-demon')).toMatchObject({ usesMax: 5 });
    const before = result.stats.melee;
    const started = day(start, 'domain-subdomain-demon');
    expect(started.choices.session?.spentUses['domain-subdomain-demon']).toBe(1);
    expect(on(started.choices, 'fury-of-the-abyss')).toBe(true);
    expect(roundsOf(started.choices, 'fury-of-the-abyss')).toBe(1);
    expect(started.note).toBe('Fury of the Abyss · 1 round · 4 of 5 uses left today');
    const now = run(started.choices).result;
    expect(now.stats.melee).toBe(before! + 3);
    expect(now.stats.ac).toBe(result.stats.ac! - 2);
    const next = turn(started.choices);
    expect(on(next.choices, 'fury-of-the-abyss')).toBe(false);
    expect(roundsOf(next.choices, 'fury-of-the-abyss')).toBeUndefined();
    expect(next.flash).toBe('Round 3 · Fury of the Abyss ended');
    expect(run(next.choices).result.stats.melee).toBe(before);
  });
  it('sets no rounds without turn tracking and stays on after Start my turn', () => {
    const start = withSession({ ...cleric(6), trackTurns: false }, encounter());
    const started = day(start, 'domain-subdomain-demon');
    expect(on(started.choices, 'fury-of-the-abyss')).toBe(true);
    expect(roundsOf(started.choices, 'fury-of-the-abyss')).toBeUndefined();
    expect(on(turn(started.choices).choices, 'fury-of-the-abyss')).toBe(true);
  });
  it('blocks a start with no uses left', () => {
    const spent = withSession(cleric(6), { ...encounter(), spentUses: { 'domain-subdomain-demon': 5 } });
    const { catalog, result } = run(spent);
    expect(day(spent, 'domain-subdomain-demon').choices).toBe(spent);
    expect(startDayState(catalog, spent, 'domain-subdomain-demon', result, []).note).toBe('');
  });
  it('Protective Ward lasts Int modifier rounds', () => {
    const wizard = base({
      raceId: 'human', classId: 'wizard', favoredClassIds: ['wizard'], alignment: 'Neutral',
      baseScores: { str: 10, dex: 10, con: 10, int: 16, wis: 10, cha: 10 }, picks: { 'human-adjustment': ['racial-int'], 'wizard-school:wizard:1': ['wizard-school-abjuration'] },
      advancement: levels('wizard', 1), session: { ...emptySession(), ...encounter() },
    });
    const started = day(wizard, 'school-abjuration-protective-ward');
    expect(roundsOf(started.choices, 'protective-ward')).toBe(4);
    let next = started.choices;
    for (let round = 1; round < 4; round++) { next = turn(next).choices; expect(on(next, 'protective-ward')).toBe(true); }
    next = turn(next).choices;
    expect(on(next, 'protective-ward')).toBe(false);
  });
  it('End encounter ends a rounds state and keeps a minutes state with its rounds', () => {
    const started = day(torag(11), 'domain-subdomain-defense');
    expect(roundsOf(started.choices, 'deflection-aura')).toBe(11);
    const caves = reserve(started.choices, 'domain-subdomain-caves').choices;
    expect(on(caves, 'tunnel-runner')).toBe(true);
    expect(roundsOf(caves, 'tunnel-runner')).toBe(10);
    const ended = endEncounter(run(caves).catalog, caves, {}).choices;
    expect(on(ended, 'deflection-aura')).toBe(false);
    expect(on(ended, 'tunnel-runner')).toBe(true);
    expect(roundsOf(ended, 'tunnel-runner')).toBe(10);
  });
  it('rest ends every state that has a duration, and turning turn tracking off ends rounds states only', () => {
    const { catalog } = run(torag(11));
    const started = reserve(day(torag(11), 'domain-subdomain-defense').choices, 'domain-subdomain-caves').choices;
    const off = setTrackTurns(catalog, started, false);
    expect(on(off, 'deflection-aura')).toBe(false);
    expect(on(off, 'tunnel-runner')).toBe(true);
    expect(off.session?.rounds).toEqual({});
    const rested = rest(catalog, started, 0);
    expect(on(rested, 'tunnel-runner')).toBe(false);
    expect(on(rested, 'deflection-aura')).toBe(false);
    expect(rested.session?.rounds).toEqual({});
  });
  it('Inspired Moment lasts two Start my turns', () => {
    const ranger = base({
      raceId: 'human', classId: 'ranger', favoredClassIds: ['ranger'], baseScores: { str: 14, dex: 14, con: 12, int: 10, wis: 14, cha: 10 },
      advancement: levels('ranger', 11), picks: { 'ranger-archetype:ranger:1': ['ranger-archetype-guide'] }, session: { ...emptySession(), ...encounter() },
    });
    const { result } = run(ranger);
    expect(result.features.some(({ id }) => id === 'ranger-guide-inspired-moment')).toBe(true);
    const started = day(ranger, 'ranger-guide-inspired-moment').choices;
    const once = turn(started).choices;
    expect(on(once, 'inspired-moment')).toBe(true);
    expect(on(turn(once).choices, 'inspired-moment')).toBe(false);
  });
  it('drops a rounds key whose state is not active at the next Start my turn', () => {
    const choices = withSession(cleric(6), { ...encounter(), rounds: { 'state:fury-of-the-abyss': 5 } });
    expect(roundsOf(turn(choices).choices, 'fury-of-the-abyss')).toBeUndefined();
  });
});

describe('reserves', () => {
  it('Armor of Bones spends the hours from a 180 minute reserve', () => {
    const start = withSession(oracle(3));
    expect(left(start, 'oracle-revelation-bones-armor-of-bones')).toBe(180);
    const acBefore = run(start).result.stats.ac!;
    const started = reserve(start, 'oracle-revelation-bones-armor-of-bones');
    expect(left(started.choices, 'oracle-revelation-bones-armor-of-bones')).toBe(120);
    expect(run(started.choices).result.stats.ac).toBe(acBefore + 4);
    const second = more(started.choices, 'oracle-revelation-bones-armor-of-bones');
    expect(left(second.choices, 'oracle-revelation-bones-armor-of-bones')).toBe(60);
    expect(second.note).toBe('Armor of bones · another hour');
    const third = more(second.choices, 'oracle-revelation-bones-armor-of-bones');
    expect(left(third.choices, 'oracle-revelation-bones-armor-of-bones')).toBe(0);
    const { catalog, result, states } = run(third.choices);
    const view = states.find(({ id }) => id === 'armor-of-bones')!;
    expect(reserveStateBlocked(catalog, third.choices, 'oracle-revelation-bones-armor-of-bones', result, view)).toBe('Not enough left today');
    expect(more(third.choices, 'oracle-revelation-bones-armor-of-bones').choices).toBe(third.choices);
    const ended = endState(catalog, third.choices, 'armor-of-bones').choices;
    expect(startReserveState(catalog, ended, 'oracle-revelation-bones-armor-of-bones', result, states).choices).toBe(ended);
    expect(on(rest(catalog, third.choices, 0), 'armor-of-bones')).toBe(false);
  });
  it('Tunnel Runner adds ten rounds for each extra minute', () => {
    const started = reserve(torag(11), 'domain-subdomain-caves');
    expect(started.note).toMatch(/^Tunnel runner · \d+ of 11 minutes left today$/);
    const extended = more(started.choices, 'domain-subdomain-caves');
    expect(roundsOf(extended.choices, 'tunnel-runner')).toBe(20);
    expect(extended.note).toBe('Tunnel runner · another minute');
  });
});

describe('triggered buffs and spending another feature', () => {
  const paladin = (changes: Partial<CharacterChoices> = {}) => base({
    raceId: 'human', classId: 'paladin', favoredClassIds: ['paladin'], alignment: 'Lawful Good',
    baseScores: { str: 14, dex: 10, con: 12, int: 10, wis: 12, cha: 14 }, picks: {},
    advancement: levels('paladin', 2, { 1: { 'level-feat:character:3': ['reward-of-grace'] } }), session: { ...emptySession(), ...encounter() }, ...changes,
  });
  it('Reward of Grace spends nothing, adds +1 sacred to attacks and ends at Start my turn', () => {
    const start = paladin();
    expect(run(start).result.features.some(({ id }) => id === 'reward-of-grace')).toBe(true);
    const before = run(start).result.stats.melee!;
    const started = free(start, 'reward-of-grace');
    expect(started.choices.session?.spentUses).toEqual({});
    expect(roundsOf(started.choices, 'reward-of-grace')).toBe(1);
    expect(run(started.choices).result.stats.melee).toBe(before + 1);
    expect(on(turn(started.choices).choices, 'reward-of-grace')).toBe(false);
  });
  const shieldWall = (count: number, session: Partial<TableSession> = {}) => cleric(count, {
    picks: { 'cleric-domain:cleric:1': ['cleric-domain-healing', 'cleric-domain-sun'], 'level-one': ['channeled-shield-wall'] },
    baseScores: { str: 10, dex: 10, con: 12, int: 10, wis: 14, cha: 12 }, deityId: 'sarenrae', alignment: 'Neutral Good',
    session: { ...emptySession(), ...encounter(), ...session },
  });
  it('Channeled Shield Wall spends a channel use and lasts a minute per cleric level', () => {
    const start = shieldWall(5);
    const { result } = run(start);
    expect(result.features.some(({ id }) => id === 'channeled-shield-wall')).toBe(true);
    const acBefore = result.stats.ac!;
    const started = free(start, 'channeled-shield-wall');
    expect(started.choices.session?.spentUses['cleric-channel-energy']).toBe(1);
    expect(roundsOf(started.choices, 'channeled-shield-wall')).toBe(50);
    expect(run(started.choices).result.stats.ac).toBe(acBefore + 2);
  });
  it('is blocked with every channel use spent', () => {
    const spent = shieldWall(5, { spentUses: { 'cleric-channel-energy': 4 } });
    const { catalog, result } = run(spent);
    expect(freeStateBlocked(catalog, spent, 'channeled-shield-wall', result)).toBe('No channel energy left');
    expect(free(spent, 'channeled-shield-wall').choices).toBe(spent);
  });
});

describe('minus bonuses and gates', () => {
  it('Vain lowers Bluff by 2 until rest, and Start my turn keeps it', () => {
    const start = base({
      raceId: 'human', classId: 'fighter', favoredClassIds: ['fighter'], baseScores: { str: 14, dex: 12, con: 12, int: 10, wis: 10, cha: 12 },
      advancement: [], traits: undefined as never, picks: { 'character-traits': [], drawbacks: ['uca-drawback-vain'] }, session: { ...emptySession(), ...encounter() },
    } as Partial<CharacterChoices>);
    const { result } = run(start);
    expect(result.features.some(({ id }) => id === 'uca-drawback-vain')).toBe(true);
    const bluff = (choices: CharacterChoices) => run(choices).result.skills.find(({ id }) => id === 'bluff')!.total!;
    const before = bluff(start);
    const started = free(start, 'uca-drawback-vain').choices;
    expect(bluff(started)).toBe(before - 2);
    expect(bluff(turn(started).choices)).toBe(before - 2);
    expect(on(rest(run(start).catalog, started, 0), 'vain')).toBe(false);
  });
  it('Might of the Gods spends rounds like rage', () => {
    const start = withSession(cleric(8), encounter());
    const { catalog, result } = run(start);
    const climb = (choices: CharacterChoices) => run(choices).result.skills.find(({ id }) => id === 'climb')!.total!;
    const before = climb(start);
    const started = startState(catalog, start, 'domain-strength-might-of-the-gods', result);
    expect(on(started.choices, 'might-of-the-gods')).toBe(true);
    expect(started.choices.session?.spentUses['domain-strength-might-of-the-gods']).toBe(1);
    expect(climb(started.choices)).toBe(before + 8);
    const next = turn(started.choices).choices;
    expect(next.session?.spentUses['domain-strength-might-of-the-gods']).toBe(2);
    expect(spendUse(next.session!, 'x', 0, 0)).toBeDefined();
  });
});

describe('Studied Defense and Guarded Stance', () => {
  it('moves the studied combat insight bonus from melee attacks to AC against the studied target', () => {
    const investigator = withSession(base({
      raceId: 'human', classId: 'investigator', favoredClassIds: ['investigator'], baseScores: { str: 14, dex: 14, con: 12, int: 18, wis: 12, cha: 10 },
      picks: { 'human-adjustment': ['racial-con'] },
      advancement: levels('investigator', 8, { 7: { 'investigator-talent:investigator:9': ['investigator-talent-studied-defense'] } }),
      inventory: inventory([worn('longsword', 'main')]),
    }), encounter());
    const plain = run(investigator).result;
    const studying = free(investigator, 'investigator-studied-combat').choices;
    expect(run(studying).result.stats.melee).toBe(plain.stats.melee! + 4);
    const both = free(studying, 'investigator-studied-defense').choices;
    const result = run(both).result;
    expect(result.stats.melee).toBe(plain.stats.melee);
    expect(result.conditionals).toContainEqual(expect.objectContaining({ target: 'ac', vs: 'against your studied target', value: 4 }));
    const damage = (choices: CharacterChoices) => run(choices).result.equipment.weapons.find(({ key }) => key === 'e0')!.damageBonus;
    expect(damage(both)).toBe(damage(investigator) + 4);
  });
  const barbarian = (rage: boolean) => withSession(base({
    raceId: 'human', classId: 'barbarian', favoredClassIds: ['barbarian'], baseScores: { str: 14, dex: 12, con: 14, int: 10, wis: 10, cha: 10 },
    picks: { 'human-adjustment': ['racial-str'] }, activeStates: rage ? ['rage'] : [],
    advancement: levels('barbarian', 5, { 0: { 'barbarian-rage-power:barbarian:2': ['barbarian-rage-power-guarded-stance'] } }),
  }), encounter());
  it('Guarded Stance gives a dodge line against melee attacks for the raging Con modifier in rounds', () => {
    const start = barbarian(true);
    const started = free(start, 'barbarian-rage-power-guarded-stance');
    expect(roundsOf(started.choices, 'guarded-stance')).toBe(4);
    expect(run(started.choices).result.conditionals).toContainEqual(expect.objectContaining({ target: 'ac', vs: 'against melee attacks', value: 2 }));
    const calm = free(barbarian(false), 'barbarian-rage-power-guarded-stance');
    expect(run(calm.choices).result.conditionals.some(({ vs }) => vs === 'against melee attacks')).toBe(false);
  });
});
