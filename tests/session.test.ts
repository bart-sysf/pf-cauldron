import { describe, expect, it } from 'vitest';
import { coreCatalog } from '../src/catalog/core';
import { createCharacter, emptySession, evaluateCharacter, type CharacterChoices, type CustomModifier, type TableSession } from '../src/engine/character';
import {
  addCustom, addOngoing, applyCompanionDamage, applyCompanionHeal, applyCompanionNonlethal, applyDamage, applyHeal, applyNonlethal, applyTemp, endEncounter, endState, fullRestHealing, companionHpState, hpState, removeCustom,
  removeOngoing, rest, restPresets, sessionEffects, setAmount, setRounds, setTrackTurns, spendUse, startEncounter, startState, startTurn,
  stateBlocked, startDayState, toggleEffect, toggleStateIds, useSlot,
} from '../src/engine/session';
import { barbarian as barbarianSeed, evaluate as evaluateSeed, inventory, worn, withSession as withSeedSession } from './seeds';

const ranks = (names: Record<string, number>) => names;
// Human bard 3, Cha 16 after the racial bonus. 8 ranks per level.
function bard(session?: Partial<TableSession>, extra: Partial<CharacterChoices> = {}): CharacterChoices {
  const entry = (skillRanks: Record<string, number>) => ({ classId: 'bard', hitDieResult: 5, skillRanks, picks: {}, replacements: [] });
  return {
    ...createCharacter(), generation: { method: 'manual' }, creationStep: null, raceId: 'human', classId: 'bard',
    alignment: 'Chaotic Good', favoredClassIds: ['bard'], picks: { 'human-adjustment': ['racial-cha'] },
    baseScores: { str: 10, dex: 14, con: 12, int: 12, wis: 10, cha: 14 },
    skillRanks: ranks({ bluff: 1, diplomacy: 1, 'perform-oratory': 1, 'sense-motive': 1, perception: 1, 'knowledge-local': 1, 'sleight-of-hand': 1, 'use-magic-device': 1 }),
    advancement: [
      entry({ bluff: 1, diplomacy: 1, 'perform-oratory': 1, 'sense-motive': 1, perception: 1, 'knowledge-local': 1, 'sleight-of-hand': 1, 'use-magic-device': 1 }),
      entry({ bluff: 1, diplomacy: 1, 'perform-oratory': 1, 'sense-motive': 1, perception: 1, 'knowledge-local': 1, 'knowledge-history': 1, linguistics: 1 }),
    ],
    ...(session ? { session: { ...emptySession(), ...session } } : {}),
    ...extra,
  };
}
const sheet = (session?: Partial<TableSession>) => evaluateCharacter(coreCatalog, bard(session));
const total = (result: ReturnType<typeof sheet>, id: string) => result.skills.find((skill) => skill.id === id)?.total;
const save = (result: ReturnType<typeof sheet>, id: 'fort' | 'ref' | 'will') => result.stats[id];

describe('session effects on the sheet', () => {
  it('has the seed character: Cha 16 and the expected totals', () => {
    const base = sheet();
    expect(base.currentAbilities.cha.score).toBe(16);
    expect(total(base, 'sleight-of-hand')).toBe(7);
    expect(total(base, 'stealth')).toBe(2);
    expect(total(base, 'diplomacy')).toBe(9);
    expect(save(base, 'ref')).toBe(5);
  });
  it('Fatigued lowers Dex to 12 and the Dex skills with it', () => {
    const result = sheet({ effects: ['fatigued'] });
    expect(result.currentAbilities.dex).toMatchObject({ score: 12, modifier: 1 });
    expect(total(result, 'sleight-of-hand')).toBe(6);
    expect(total(result, 'stealth')).toBe(1);
    expect(result.baseline.skills.find(({ id }) => id === 'sleight-of-hand')?.total).toBe(7);
  });
  it('Shaken and Heroism net out on skills and Will', () => {
    const result = sheet({ effects: ['shaken', 'heroism'] });
    expect(total(result, 'diplomacy')).toBe(9);
    expect(save(result, 'will')).toBe(3);
  });
  it('same-type bonuses do not stack', () => {
    const base = sheet();
    const result = sheet({ effects: ['heroism', 'good-hope'] });
    for (const skill of result.skills.filter(({ total: value }) => value !== null)) {
      expect(skill.total, skill.id).toBe(base.skills.find(({ id }) => id === skill.id)!.total! + 2);
    }
    expect(result.skills.find(({ id }) => id === 'diplomacy')!.parts.filter(({ ignored }) => ignored)).toHaveLength(1);
  });
  it('colours saves through the ability: Reflex drops when fatigued and rises with Cat\'s grace', () => {
    const tired = sheet({ effects: ['fatigued'] });
    expect(save(tired, 'ref')).toBe(4);
    expect(tired.baseline.stats.ref).toBe(5);
    expect(tired.abilityEffects.dex).toEqual([{ source: 'Fatigued', value: -2 }]);
    const nimble = sheet({ effects: ['cats-grace'] });
    expect(nimble.currentAbilities.dex.score).toBe(18);
    expect(save(nimble, 'ref')).toBe(7);
  });
  it('Exhausted replaces Fatigued', () => {
    const toggled = toggleEffect(coreCatalog, { ...emptySession(), effects: ['fatigued'] }, 'exhausted');
    expect(toggled.effects).toEqual(['exhausted']);
    expect(sheet(toggled).currentAbilities.dex).toMatchObject({ score: 8, modifier: -1 });
  });
  it('a custom modifier adds to its skill', () => {
    const modifier: CustomModifier = { id: 'c', label: 'Inspired', target: { kind: 'skill', skill: 'diplomacy' }, value: 2, bonusType: 'circumstance' };
    const result = sheet(addCustom(emptySession(), modifier));
    expect(total(result, 'diplomacy')).toBe(11);
    expect(sessionEffects(coreCatalog, addCustom(emptySession(), modifier))).toHaveLength(1);
    expect(removeCustom(addCustom(emptySession(), modifier), 'c').custom).toEqual([]);
  });
  it('the baseline is the sheet itself without effects', () => {
    const result = sheet();
    expect(result.baseline.stats).toBe(result.stats);
  });
  it('a Constitution buff raises max HP', () => {
    const base = sheet().stats.hp!;
    expect(sheet({ effects: ['bears-endurance'] }).stats.hp).toBe(base + 6);
  });
  it('bardic performance gets 11 rounds and a level 1 slot count of 4', () => {
    const result = sheet();
    const performance = result.features.find(({ id }) => id === 'bard-bardic-performance')!;
    expect(performance).toMatchObject({ usesMax: 11, usesPer: 'rounds' });
    const slot = result.progression.classHistory.find(({ id }) => id === 'bard')!.casting!.slots.find(({ level }) => level === 1)!;
    expect([slot.base, slot.bonus]).toEqual([3, 1]);
  });
  it('lists untrained Knowledge but not trained-only skills without ranks', () => {
    const result = sheet();
    expect(result.skills.find(({ id }) => id === 'disable-device')!.unavailable).toBe(true);
    expect(result.skills.find(({ id }) => id === 'knowledge-nobility')!.unavailable).toBe(false);
  });
});

describe('hit points', () => {
  const session = (patch: Partial<TableSession>) => ({ ...emptySession(), ...patch });
  it('spends temporary HP first', () => {
    expect(applyDamage(session({ damage: 7, temp: 4 }), 6)).toMatchObject({ temp: 0, damage: 9 });
  });
  it('heals damage and nonlethal alike, never below zero', () => {
    expect(applyHeal(session({ damage: 7, nonlethal: 2 }), 5)).toMatchObject({ damage: 2, nonlethal: 0 });
  });
  it('caps nonlethal at max HP and does not stack temporary HP', () => {
    expect(applyNonlethal(session({ nonlethal: 20 }), 5, 22).nonlethal).toBe(22);
    expect(applyTemp(session({ temp: 4 }), 3).temp).toBe(4);
    expect(applyTemp(session({ temp: 4 }), 9).temp).toBe(9);
  });
  it.each([
    [{ damage: 22 }, 'disabled'], [{ damage: 23 }, 'dying'], [{ damage: 34 }, 'dead'], [{ damage: 33 }, 'dying'],
    [{ damage: 7, nonlethal: 15 }, 'staggered'], [{ damage: 7, nonlethal: 16 }, 'unconscious'], [{ damage: 7, nonlethal: 2 }, undefined],
  ] as const)('state for %j is %s', (patch, expected) => {
    expect(hpState(22, session(patch), 12)).toBe(expected);
  });
  it('spends uses and slots within bounds', () => {
    expect(spendUse(emptySession(), 'x', 20, 11).spentUses.x).toBe(11);
    expect(spendUse(spendUse(emptySession(), 'x', 3, 11), 'x', -9, 11).spentUses.x).toBe(0);
    expect(useSlot(emptySession(), 'bard', 1, 1, 4).slotsUsed.bard).toEqual([0, 1]);
    expect(useSlot(useSlot(emptySession(), 'bard', 1, 1, 1), 'bard', 1, 1, 1).slotsUsed.bard).toEqual([0, 1]);
  });
});

describe('rest', () => {
  it('offers the four presets', () => {
    expect(restPresets(3).map(({ id, hp }) => [id, hp])).toEqual([['night', 3], ['day', 6], ['care-night', 6], ['care-day', 12]]);
  });
  it('heals, clears, ends buffs and fatigue, and keeps custom modifiers and notes', () => {
    const custom: CustomModifier = { id: 'c', label: 'Inspired', target: { kind: 'skill', skill: 'all' }, value: 1, bonusType: 'untyped' };
    const choices = bard({
      damage: 7, nonlethal: 2, temp: 4, effects: ['fatigued', 'heroism'], custom: [custom], spentUses: { a: 2 }, slotsUsed: { bard: [0, 3] }, notes: 'keep',
    }, { spells: { favorites: [], classes: { wizard: { prepared: [{ slotLevel: 1, spellId: 'shield', slot: 'regular', cast: true }], saved: [] } } } });
    const next = rest(coreCatalog, choices, 3);
    expect(next.session).toMatchObject({
      damage: 4, nonlethal: 0, temp: 0, effects: [], custom: [custom], spentUses: {}, slotsUsed: {}, notes: 'keep',
    });
    expect(next.spells!.classes.wizard!.prepared[0]).not.toHaveProperty('cast');
  });
  it('drops the components a cast used', () => {
    const choices = bard(undefined, { spells: { favorites: [], classes: { wizard: { prepared: [{ slotLevel: 2, spellId: 'arcane-lock', slot: 'regular', cast: true, components: [{ itemId: 'gold-dust-25', quantity: 1 }] }], saved: [] } } } });
    expect(rest(coreCatalog, choices, 0).spells!.classes.wizard!.prepared[0]).toEqual({ slotLevel: 2, spellId: 'arcane-lock', slot: 'regular' });
  });
  it('turns Exhausted into Fatigued', () => {
    expect(rest(coreCatalog, bard({ effects: ['exhausted', 'shaken'] }), 0).session!.effects).toEqual(['shaken', 'fatigued']);
  });
  it('restores daily item uses only', () => {
    const catalog = { ...coreCatalog, items: [...coreCatalog.items, { id: 'daily', name: 'Daily', type: 'gear', section: 'tool', price: 0, weight: 0, uses: { count: 3, per: 'day' } } as never] };
    const inventory = { coins: 0, log: [], entries: [
      { key: 'a', itemId: 'daily', quantity: 1, location: 'carried' as const, size: 'medium' as const, usesLeft: 1, usesTotal: 3 },
      { key: 'b', itemId: 'healers-kit', quantity: 1, location: 'carried' as const, size: 'medium' as const, usesLeft: 4, usesTotal: 10 },
    ] };
    const next = rest(catalog, bard(undefined, { inventory }), 0);
    expect(next.inventory!.entries.map(({ usesLeft }) => usesLeft)).toEqual([3, 4]);
  });
});


// ---------------------------------------------------------------------------------------------------------------------
// Combat: encounters, rounds, bleed, ongoing damage, options and round-spending states
// ---------------------------------------------------------------------------------------------------------------------
const ctxOf = (choices: CharacterChoices) => ({ features: evaluateSeed(choices).features });
const turn = (choices: CharacterChoices) => startTurn(coreCatalog, choices, ctxOf(choices));
const inCombat = (choices: CharacterChoices) => ({
  ...choices, session: startEncounter(choices.session ?? emptySession()),
});
const sessionOf = (choices: CharacterChoices) => choices.session!;

describe('Start encounter', () => {
  it('sets round 1 and adds Flat-footed without a duration', () => {
    const next = startEncounter(emptySession());
    expect(next.encounter).toEqual({ round: 1, acted: false });
    expect(next.effects).toEqual(['flat-footed']);
    expect(next.rounds ?? {}).toEqual({});
  });
  it('the first turn removes Flat-footed and keeps round 1, later turns add a round', () => {
    const first = turn(inCombat(barbarianSeed()));
    expect(sessionOf(first.choices).encounter).toEqual({ round: 1, acted: true });
    expect(sessionOf(first.choices).effects).toEqual([]);
    expect(first.notes).toContain('No longer flat-footed');
    expect(first.flash).toBe('Round 1 · No longer flat-footed');
    const second = turn(first.choices);
    expect(sessionOf(second.choices).encounter).toEqual({ round: 2, acted: true });
  });
  it('does nothing outside an encounter', () => {
    const choices = withSeedSession(barbarianSeed(), { effects: ['bless'], rounds: { bless: 2 } });
    const result = turn(choices);
    expect(result.choices).toBe(choices);
    expect(result.notes).toEqual([]);
  });
});

describe('durations', () => {
  const blessed = () => inCombat(withSeedSession(barbarianSeed(), { effects: ['bless'], rounds: { bless: 2 } }));
  it('counts down on Start my turn and names the effect that ends', () => {
    const first = turn({ ...blessed(), session: { ...blessed().session!, encounter: { round: 1, acted: true } } });
    expect(sessionOf(first.choices).rounds).toEqual({ bless: 1 });
    const second = turn(first.choices);
    expect(sessionOf(second.choices).effects).not.toContain('bless');
    expect(sessionOf(second.choices).rounds).toEqual({});
    expect(second.flash).toBe('Round 3 · Bless ended');
  });
  it('setRounds sets and clears a duration', () => {
    expect(setRounds(emptySession(), 'bless', 8).rounds).toEqual({ bless: 8 });
    expect(setRounds(setRounds(emptySession(), 'bless', 8), 'bless', null).rounds).toEqual({});
    expect(setRounds(emptySession(), 'bless', 0).rounds ?? {}).toEqual({});
  });
  it('toggling an effect off clears its rounds and amount', () => {
    const on = { ...emptySession(), effects: ['bleed'], rounds: { bleed: 3 }, amounts: { bleed: 2 } };
    const off = toggleEffect(coreCatalog, on, 'bleed');
    expect(off.effects).toEqual([]);
    expect(off.rounds).toEqual({});
    expect(off.amounts).toEqual({});
  });
  it('turning bleed on starts it at 1 damage each turn', () => {
    expect(toggleEffect(coreCatalog, emptySession(), 'bleed').amounts).toEqual({ bleed: 1 });
  });
  it('replacing a condition clears the replaced condition’s rounds', () => {
    const grappled = { ...emptySession(), effects: ['grappled'], rounds: { grappled: 4 } };
    const pinned = toggleEffect(coreCatalog, grappled, 'pinned');
    expect(pinned.effects).toEqual(['pinned']);
    expect(pinned.rounds).toEqual({});
  });
  it('a custom modifier’s duration ends it and removing it clears the duration', () => {
    const custom: CustomModifier = { id: 'c1', label: 'Inspired', target: { kind: 'save', save: 'saves' }, value: 1, bonusType: 'untyped' };
    const session = { ...addCustom(emptySession(), custom), rounds: { 'custom:c1': 1 }, encounter: { round: 1, acted: true } };
    const result = turn(bard(session) as CharacterChoices);
    expect(sessionOf(result.choices).custom).toEqual([]);
    expect(result.flash).toContain('Inspired ended');
    expect(removeCustom({ ...session }, 'c1').rounds).toEqual({});
  });
});

describe('bleed', () => {
  it('Start my turn takes the amount, temporary HP first', () => {
    const choices = inCombat(withSeedSession(barbarianSeed(), { effects: ['bleed'], amounts: { bleed: 2 }, temp: 1 }));
    const ready = { ...choices, session: { ...choices.session!, encounter: { round: 1, acted: true } } };
    const result = turn(ready);
    expect(sessionOf(result.choices)).toMatchObject({ temp: 0, damage: 1 });
    expect(result.notes).toContain('Bleed: took 2');
  });
  it('any heal stops it', () => {
    const next = applyHeal({ ...emptySession(), damage: 6, effects: ['bleed', 'shaken'], amounts: { bleed: 2 }, rounds: { bleed: 4 } }, 3);
    expect(next.effects).toEqual(['shaken']);
    expect(next.amounts).toEqual({});
    expect(next.rounds).toEqual({});
  });
  it('setAmount keeps a whole number of at least 1', () => {
    expect(setAmount(emptySession(), 'bleed', 3).amounts).toEqual({ bleed: 3 });
    expect(setAmount(emptySession(), 'bleed', 0).amounts ?? {}).toEqual({});
    expect(setAmount(emptySession(), 'bleed', 1.5).amounts ?? {}).toEqual({});
  });
});

describe('ongoing damage', () => {
  const ready = (session: Partial<TableSession>) => {
    const choices = withSeedSession(barbarianSeed(), { encounter: { round: 1, acted: true }, ...session });
    return turn(choices);
  };
  it('a fixed amount is dealt at once', () => {
    const next = addOngoing(emptySession(), 'Burning', '3', undefined, 'o1');
    const result = ready(next);
    expect(sessionOf(result.choices).damage).toBe(3);
    expect(result.notes).toContain('Burning: took 3');
  });
  it('dice become a reminder', () => {
    const next = addOngoing(emptySession(), 'Acid arrow', '2d4', 3, 'o1');
    const result = ready(next);
    expect(sessionOf(result.choices).damage).toBe(0);
    expect(sessionOf(result.choices).reminders).toEqual([{ id: 'o1', label: 'Acid arrow', amount: '2d4' }]);
    expect(sessionOf(result.choices).rounds).toEqual({ 'ongoing:o1': 2 });
  });
  it('a reminder is replaced, not repeated, on the next turn', () => {
    const first = ready(addOngoing(emptySession(), 'Acid arrow', '2d4', undefined, 'o1'));
    expect(sessionOf(turn(first.choices).choices).reminders).toHaveLength(1);
  });
  it('rejects a bad amount or label, and removing clears the duration', () => {
    expect(addOngoing(emptySession(), 'Acid', '2d', undefined, 'o1').ongoing ?? []).toEqual([]);
    expect(addOngoing(emptySession(), '', '2', undefined, 'o1').ongoing ?? []).toEqual([]);
    expect(addOngoing(emptySession(), 'x'.repeat(41), '2', undefined, 'o1').ongoing ?? []).toEqual([]);
    expect(addOngoing(emptySession(), 'Acid', '1d6+1', 2, 'o1').ongoing).toHaveLength(1);
    const removed = removeOngoing(addOngoing(emptySession(), 'Acid', '2d4', 3, 'o1'), 'o1');
    expect(removed.ongoing).toEqual([]);
    expect(removed.rounds).toEqual({});
  });
  it('an ongoing effect that reaches 0 rounds ends after it deals its damage', () => {
    const result = ready(addOngoing(emptySession(), 'Burning', '2', 1, 'o1'));
    expect(sessionOf(result.choices)).toMatchObject({ damage: 2, ongoing: [], rounds: {} });
    expect(result.flash).toContain('Burning ended');
  });
});

describe('options at Start my turn', () => {
  it('ends this-turn options, keeps kept-on ones and names what ended', () => {
    const choices = withSeedSession(barbarianSeed(), { encounter: { round: 1, acted: true }, options: { charge: 'turn', 'power-attack': 'kept' } });
    const result = turn(choices);
    expect(sessionOf(result.choices).options).toEqual({ 'power-attack': 'kept' });
    expect(result.flash).toBe('Round 2 · Charge ended');
  });
  it('End encounter clears this-turn options, Flat-footed, reminders and the encounter', () => {
    const choices = withSeedSession(barbarianSeed(), {
      encounter: { round: 4, acted: true }, effects: ['flat-footed', 'bless'], rounds: { bless: 8 },
      options: { charge: 'turn', 'power-attack': 'kept' }, reminders: [{ id: 'r', label: 'Acid', amount: '2d4' }],
    });
    const { choices: next } = endEncounter(coreCatalog, choices, {});
    expect(sessionOf(next)).toMatchObject({ effects: ['bless'], rounds: { bless: 8 }, options: { 'power-attack': 'kept' }, reminders: [] });
    expect(sessionOf(next).encounter).toBeUndefined();
  });
});

describe('rage as a round-spending state', () => {
  const rageContext = (choices: CharacterChoices) => ({ features: evaluateSeed(choices).features });
  it('the barbarian has 10 rounds, and starting spends one', () => {
    const choices = barbarianSeed();
    expect(evaluateSeed(choices).features.find(({ id }) => id === 'barbarian-rage')?.usesMax).toBe(10);
    const started = startState(coreCatalog, choices, 'barbarian-rage', rageContext(choices));
    expect(started.choices.activeStates).toEqual(['rage']);
    expect(sessionOf(started.choices).spentUses).toEqual({ 'barbarian-rage': 1 });
    expect(sessionOf(started.choices).stateRounds).toEqual({ rage: 1 });
    expect(started.note).toBe('Raging · 9 of 10 rounds left');
  });
  it('rage rounds do not grow with the Constitution bonus from raging', () => {
    const choices = { ...barbarianSeed(), activeStates: ['rage'] };
    expect(evaluateSeed(choices).features.find(({ id }) => id === 'barbarian-rage')?.usesMax).toBe(10);
  });
  it('each Start my turn spends another round', () => {
    const choices = barbarianSeed();
    const started = startState(coreCatalog, inCombat(choices), 'barbarian-rage', rageContext(choices)).choices;
    const first = turn({ ...started, session: { ...started.session!, encounter: { round: 1, acted: true } } });
    const second = turn(first.choices);
    expect(sessionOf(second.choices).spentUses['barbarian-rage']).toBe(3);
    expect(sessionOf(second.choices).stateRounds).toEqual({ rage: 3 });
    expect(second.flash).toBe('Round 3 · Rage 7 left');
  });
  it('ending it adds Fatigued for twice the rounds raged, and then it cannot start', () => {
    const choices = barbarianSeed();
    const started = startState(coreCatalog, choices, 'barbarian-rage', rageContext(choices)).choices;
    const spent = { ...started, session: { ...started.session!, stateRounds: { rage: 3 }, spentUses: { 'barbarian-rage': 3 } } };
    const ended = endState(coreCatalog, spent, 'rage');
    expect(ended.choices.activeStates).toEqual([]);
    expect(sessionOf(ended.choices).effects).toEqual(['fatigued']);
    expect(sessionOf(ended.choices).rounds).toEqual({ fatigued: 6 });
    expect(sessionOf(ended.choices).stateRounds).toEqual({});
    expect(ended.note).toBe('Rage ended · Fatigued for 6 rounds');
    expect(stateBlocked(coreCatalog, ended.choices, 'barbarian-rage', rageContext(ended.choices))).toBe("Can't rage while fatigued");
  });
  it('does not add Fatigued over Exhausted', () => {
    const choices = withSeedSession({ ...barbarianSeed(), activeStates: ['rage'] }, { effects: ['exhausted'], stateRounds: { rage: 2 } });
    expect(sessionOf(endState(coreCatalog, choices, 'rage').choices).effects).toEqual(['exhausted']);
  });
  it('cannot start with no rounds left', () => {
    const choices = withSeedSession(barbarianSeed(), { spentUses: { 'barbarian-rage': 10 } });
    expect(stateBlocked(coreCatalog, choices, 'barbarian-rage', rageContext(choices))).toBe('No rounds left');
  });
  it('ends by itself when the rounds run out at Start my turn', () => {
    const choices = withSeedSession({ ...barbarianSeed(), activeStates: ['rage'] }, {
      encounter: { round: 5, acted: true }, spentUses: { 'barbarian-rage': 10 }, stateRounds: { rage: 10 },
    });
    const result = turn(choices);
    expect(result.choices.activeStates).toEqual([]);
    expect(sessionOf(result.choices).rounds).toEqual({ fatigued: 20 });
    expect(result.flash).toContain('Rage ended · Fatigued for 20 rounds');
  });
});

describe('Track turns and rounds', () => {
  const busy = (): CharacterChoices => ({
    ...withSeedSession({ ...barbarianSeed(), activeStates: ['rage'] }, {
      encounter: { round: 2, acted: true }, effects: ['bless', 'flat-footed', 'bleed'], rounds: { bless: 8 }, amounts: { bleed: 2 },
      options: { charge: 'turn', 'power-attack': 'kept' }, ongoing: [{ id: 'o', label: 'Acid arrow', amount: '2d4' }],
      reminders: [{ id: 'r', label: 'Acid arrow', amount: '2d4' }], stateRounds: { rage: 2 },
    }),
  });
  it('turning it off clears rounds, ongoing damage, reminders and the encounter', () => {
    const next = setTrackTurns(coreCatalog, busy(), false);
    expect(next.trackTurns).toBe(false);
    expect(sessionOf(next)).toMatchObject({
      effects: ['bless', 'bleed'], rounds: {}, amounts: { bleed: 2 }, ongoing: [], reminders: [], stateRounds: {},
      options: { charge: 'kept', 'power-attack': 'kept' },
    });
    expect(sessionOf(next).encounter).toBeUndefined();
    expect(next.activeStates).toEqual(['rage']);
  });
  it('ending rage with turns off adds Fatigued with no duration and spends nothing', () => {
    const off = setTrackTurns(coreCatalog, busy(), false);
    const ended = endState(coreCatalog, off, 'rage');
    expect(sessionOf(ended.choices).effects).toContain('fatigued');
    expect(sessionOf(ended.choices).rounds).toEqual({});
    expect(ended.note).toBe('Rage ended · Fatigued until you remove it');
  });
  it('starting rage with turns off spends nothing', () => {
    const off = setTrackTurns(coreCatalog, barbarianSeed(), false);
    const started = startState(coreCatalog, off, 'barbarian-rage', { features: evaluateSeed(off).features });
    expect(sessionOf(started.choices).spentUses).toEqual({});
    expect(started.note).toBe('Raging · spend rounds with - as you go');
  });
  it('turning it back on starts clean', () => {
    const next = setTrackTurns(coreCatalog, setTrackTurns(coreCatalog, busy(), false), true);
    expect(next.trackTurns).not.toBe(false);
    expect(sessionOf(next).encounter).toBeUndefined();
    expect(sessionOf(next).rounds ?? {}).toEqual({});
  });
});

describe('Rest with the new session state', () => {
  it('clears durations of removed buffs, amounts, ongoing damage, reminders, the encounter and this-turn options', () => {
    const choices = withSeedSession(barbarianSeed(), {
      damage: 7, effects: ['bless', 'shaken', 'flat-footed'], rounds: { bless: 8, shaken: 3 }, amounts: { bleed: 2 }, encounter: { round: 2, acted: true },
      ongoing: [{ id: 'o', label: 'Acid', amount: '2d4' }], reminders: [{ id: 'r', label: 'Acid', amount: '2d4' }],
      options: { charge: 'turn', 'power-attack': 'kept' }, stateRounds: { rage: 3 },
    });
    const next = sessionOf(rest(coreCatalog, choices, 3));
    expect(next).toMatchObject({ effects: ['shaken'], rounds: { shaken: 3 }, amounts: {}, ongoing: [], reminders: [], stateRounds: {}, options: { 'power-attack': 'kept' } });
    expect(next.encounter).toBeUndefined();
  });
  it('the full-HP rest heals the lethal damage', () => {
    const session = { ...emptySession(), damage: 7, nonlethal: 2 };
    expect(fullRestHealing(session)).toBe(7);
    const next = rest(coreCatalog, { ...barbarianSeed(), session }, fullRestHealing(session));
    expect(sessionOf(next)).toMatchObject({ damage: 0, nonlethal: 0 });
  });
});

describe('companion hit points and the mount', () => {
  it('tracks damage, nonlethal damage and healing', () => {
    let state = applyCompanionDamage(undefined, 5);
    expect(state).toEqual({ damage: 5, nonlethal: 0 });
    state = applyCompanionNonlethal(state, 3, 10);
    expect(state).toEqual({ damage: 5, nonlethal: 3 });
    state = applyCompanionNonlethal(state, 30, 10);
    expect(state.nonlethal).toBe(10);
    state = applyCompanionHeal(state, 4);
    expect(state).toEqual({ damage: 1, nonlethal: 6 });
    expect(applyCompanionHeal(state, 99)).toEqual({ damage: 0, nonlethal: 0 });
  });
  it('names the state at 0 hit points or fewer', () => {
    expect(companionHpState(13, { damage: 12, nonlethal: 0 }, 15)).toBeUndefined();
    expect(companionHpState(13, { damage: 13, nonlethal: 0 }, 15)).toBe('disabled');
    expect(companionHpState(13, { damage: 14, nonlethal: 0 }, 15)).toBe('dying');
    expect(companionHpState(13, { damage: 28, nonlethal: 0 }, 15)).toBe('dead');
    expect(companionHpState(13, undefined, 15)).toBeUndefined();
  });
  it('rest heals the companion by the given amount, clears nonlethal damage and dismounts', () => {
    const choices = withSeedSession(barbarianSeed(), { damage: 7, companion: { damage: 9, nonlethal: 2 }, mounted: { mount: 'companion', move: 'run' } });
    const next = sessionOf(rest(coreCatalog, choices, 3, 5));
    expect(next.companion).toEqual({ damage: 4, nonlethal: 0 });
    expect(next.mounted).toBeUndefined();
  });
  it('rest removes the companion record when nothing is left, and heals all of it with a large amount', () => {
    const choices = withSeedSession(barbarianSeed(), { companion: { damage: 9, nonlethal: 2 } });
    expect(sessionOf(rest(coreCatalog, choices, 0, 9))).not.toHaveProperty('companion');
    expect(sessionOf(rest(coreCatalog, choices, 0, 50))).not.toHaveProperty('companion');
    expect(sessionOf(rest(coreCatalog, withSeedSession(barbarianSeed(), { companion: { damage: 0, nonlethal: 3 } }), 0))).not.toHaveProperty('companion');
  });
  it('leaves a character without a companion alone', () => {
    const next = sessionOf(rest(coreCatalog, withSeedSession(barbarianSeed(), { damage: 3 }), 1, 4));
    expect(next).not.toHaveProperty('companion');
    expect(next).not.toHaveProperty('mounted');
  });
  it('starting a turn ends the mount move but keeps the mount', () => {
    const choices = inCombat(withSeedSession(barbarianSeed(), { mounted: { mount: 'companion', move: 'run' } }));
    expect(sessionOf(turn(choices).choices).mounted).toEqual({ mount: 'companion' });
  });
  it('rest dismounts a rider who has no companion', () => {
    const choices = withSeedSession(barbarianSeed(), { mounted: { mount: 'other', speed: 60 }, options: { charge: 'turn' } });
    expect(sessionOf(rest(coreCatalog, choices, 0)).mounted).toBeUndefined();
  });
});

describe('day-spending states', () => {
  const states = [
    { id: 'judgment', name: 'Judging', active: true, choose: 1 },
    { id: 'judgment-justice', name: 'Justice', parent: 'judgment', active: true },
    { id: 'judgment-protection', name: 'Protection', parent: 'judgment', active: false },
  ];
  const justice = ['judgment', 'judgment-justice'];

  it('replaces the oldest judgment and applies the replacement to the sheet', () => {
    const result = toggleStateIds(states, justice, 'judgment-protection');
    expect(result).toEqual({ active: ['judgment', 'judgment-protection'], note: 'Protection replaces Justice' });
    const options = { ...createCharacter(), classId: 'inquisitor', raceId: 'human',
      baseScores: { str: 14, dex: 13, con: 12, int: 10, wis: 14, cha: 8 },
      advancement: Array.from({ length: 4 }, () => ({ classId: 'inquisitor', hitDieResult: 5, skillRanks: {}, picks: {}, replacements: [] })) };
    const before = evaluateCharacter(coreCatalog, { ...options, activeStates: justice });
    const after = evaluateCharacter(coreCatalog, { ...options, activeStates: result.active });
    expect(before.stats.melee).toBe(7);
    expect(after.stats.melee).toBe(5);
    expect(after.stats.ac).toBe(before.stats.ac! + 2);
    expect(toggleStateIds([{ ...states[0], choose: 2 }, ...states.slice(1)], justice, 'judgment-protection').active)
      .toEqual([...justice, 'judgment-protection']);
  });

  it('spends one use, blocks another start at zero, and ends both states at encounter end', () => {
    const choices = { ...createCharacter(), activeStates: ['smite-evil'], session: startEncounter(emptySession()) };
    const ctx = { features: [{ id: 'inquisitor-judgment', usesMax: 1 }] };
    const started = startDayState(coreCatalog, choices, 'inquisitor-judgment', ctx, states, 'judgment-justice');
    expect(started.choices.activeStates).toEqual(['smite-evil', ...justice]);
    expect(started.choices.session?.spentUses['inquisitor-judgment']).toBe(1);
    expect(started.note).toBe('Judging · Justice · 0 of 1 uses left today');
    const ended = endEncounter(coreCatalog, started.choices, {});
    expect(ended.choices.activeStates).toEqual([]);
    expect(startDayState(coreCatalog, ended.choices, 'inquisitor-judgment', ctx, states).choices).toBe(ended.choices);
  });

  it('clears encounter-bound states when resting or turning off tracking mid-encounter', () => {
    const choices = {
      ...createCharacter(), activeStates: ['rage', 'smite-evil', ...justice],
      session: startEncounter(emptySession()),
    };
    expect(rest(coreCatalog, choices, 0).activeStates).toEqual(['rage']);
    expect(setTrackTurns(coreCatalog, choices, false).activeStates).toEqual(['rage']);
  });

  it('applies the smite bonuses and skips unknown or negative Charisma', () => {
    for (const [cha, bonus] of [[16, 3], [8, 0], [null, 0]] as const) {
      const choices = { ...createCharacter(), raceId: 'human', classId: 'paladin', alignment: 'Lawful Good',
        baseScores: { str: 14, dex: 10, con: 10, int: 10, wis: 10, cha }, inventory: inventory([worn('longsword', 'main')]) };
      const base = evaluateCharacter(coreCatalog, choices);
      const smite = evaluateCharacter(coreCatalog, { ...choices, activeStates: ['smite-evil'] });
      expect(smite.stats.melee).toBe(base.stats.melee! + bonus);
      expect(base.equipment.weapons[0]?.damage).toBe('1d8+2');
      expect(smite.equipment.weapons[0]?.damage).toBe('1d8+3');
      expect(smite.stats.ac).toBe(base.stats.ac! + bonus);
    }
  });
});

describe('style stances', () => {
  const views = (stanceLimit: number) => [
    { id: 'crane', name: 'Crane Style', active: true, stanceLimit },
    { id: 'tiger', name: 'Tiger Style', active: false, stanceLimit },
    { id: 'turtle', name: 'Snapping Turtle Style', active: false, stanceLimit },
  ];

  it('adds, replaces and ends a stance without disturbing other states', () => {
    expect(toggleStateIds(views(1), ['rage'], 'crane')).toEqual({
      active: ['rage', 'crane'], note: 'Crane Style',
    });
    expect(toggleStateIds(views(1), ['rage', 'crane'], 'tiger')).toEqual({
      active: ['rage', 'tiger'], note: 'Tiger Style replaces Crane Style',
    });
    expect(toggleStateIds(views(1), ['rage', 'crane'], 'crane')).toEqual({
      active: ['rage'], note: 'Crane Style ended',
    });
  });

  it('keeps two styles and replaces the oldest at the higher limit', () => {
    expect(toggleStateIds(views(2), ['crane'], 'tiger')).toEqual({
      active: ['crane', 'tiger'], note: 'Tiger Style',
    });
    expect(toggleStateIds(views(2), ['crane', 'tiger'], 'turtle')).toEqual({
      active: ['tiger', 'turtle'], note: 'Snapping Turtle Style replaces Crane Style',
    });
  });
});

it.each(['cavalier', 'samurai'])('spends the %s Challenge use and clears Challenge at encounter end or rest', (classId) => {
  const choices = { ...createCharacter(), classId, session: startEncounter(emptySession()) };
  const result = evaluateCharacter(coreCatalog, choices);
  const featureId = `${classId}-challenge`;
  const started = startDayState(coreCatalog, choices, featureId, result, result.states);
  expect(started.choices.activeStates).toContain('challenge');
  expect(started.choices.session?.spentUses).toEqual({ [featureId]: 1 });
  expect(endEncounter(coreCatalog, started.choices, {}).choices.activeStates).not.toContain('challenge');
  expect(rest(coreCatalog, started.choices, 0).activeStates).not.toContain('challenge');
});
