import { describe, expect, it } from 'vitest';
import type { CharacterChoices, PreparedSpell } from '../src/engine/character';
import {
  actionLabel, buffForSpell, castCure, castPrepared, concentration, cureCandidates, cureDice, cureSpellId, durationLabel, resolveRange,
  restorePrepared, saveLabel, startBuff,
} from '../src/engine/spell-casting';
import { cleric, coreCatalog, withSession } from './seeds';

const prepared = (spells: PreparedSpell[]): CharacterChoices => ({
  ...cleric(), spells: { favorites: [], classes: { cleric: { prepared: spells, saved: [] } } },
});
const regular = (spellId: string, slotLevel: number, extra: Partial<PreparedSpell> = {}): PreparedSpell => ({ slotLevel, spellId, slot: 'regular', ...extra });
const list = () => prepared([
  regular('bless', 1), regular('shield-of-faith', 1), regular('command', 1),
  { slotLevel: 1, spellId: 'sanctuary', slot: 'domain', domain: 'protection' },
  regular('hold-person', 2), regular('spiritual-weapon', 2),
]);
const spellsOf = (choices: CharacterChoices) => choices.spells!.classes.cleric!.prepared;

describe('spell text helpers', () => {
  it.each([
    ['Close (25 ft. + 5 ft./2 levels)', 3, '30 ft'],
    ['close (25 ft. + 5 ft./2 levels)', 4, '35 ft'],
    ['Medium (100 ft. + 10 ft./level)', 3, '130 ft'],
    ['long (400 ft. + 40 ft./level)', 3, '520 ft'],
    ['50 ft.', 3, '50 ft'],
    ['touch', 3, 'Touch'],
    ['Personal', 3, 'Personal'],
    [undefined, 3, ''],
  ])('range %s at CL %i is %s', (text, cl, expected) => {
    expect(resolveRange(text, cl)).toBe(expected);
  });
  it.each([
    ['1 standard action', 'Standard'], ['1 full-round action', 'Full-round'], ['1 swift action', '1 swift action'],
    ['1 round', '1 round'], [undefined, ''],
  ])('casting time %s reads %s', (text, expected) => {
    expect(actionLabel(text)).toBe(expected);
  });
  it('adds the DC to a save that names Fortitude, Reflex or Will', () => {
    expect(saveLabel('Will negates', 15)).toBe('Will DC 15');
    expect(saveLabel('Reflex half', 14)).toBe('Reflex DC 14');
    expect(saveLabel('Fortitude negates (object)', 13)).toBe('Fortitude DC 13');
    expect(saveLabel('Will negates (harmless)', 15)).toBe('Will negates (harmless)');
    expect(saveLabel('none', 15)).toBe('No save');
    expect(saveLabel(undefined, 15)).toBe('No save');
  });
  it('turns per-level durations into a number at the caster level', () => {
    expect(durationLabel('1 min./level', 3)).toBe('3 min.');
    expect(durationLabel('1 round/level', 3)).toBe('3 rounds');
    expect(durationLabel('10 min./level', 3)).toBe('30 min.');
    expect(durationLabel('instantaneous', 3)).toBe('Instantaneous');
  });
  it('computes concentration with and without Combat Casting', () => {
    expect(concentration(3, 3, false)).toEqual({ value: 6 });
    expect(concentration(3, 3, true)).toEqual({ value: 6, defensive: 10 });
  });
  it('picks the cure spell for a spell level and fills in its dice', () => {
    expect(cureSpellId(1)).toBe('cure-light-wounds');
    expect(cureSpellId(4)).toBe('cure-critical-wounds');
    expect(cureSpellId(5)).toBe('cure-light-wounds-mass');
    expect(cureSpellId(8)).toBe('cure-critical-wounds-mass');
    expect(cureSpellId(9)).toBeUndefined();
    const text = 'it cures 1d8 points of damage + 1 point per caster level (maximum +5).';
    expect(cureDice(text, 3)).toBe('1d8+3');
    expect(cureDice(text, 9)).toBe('1d8+5');
    expect(cureDice('no dice here', 3)).toBeUndefined();
  });
});

describe('buff spells', () => {
  it('Bless at caster level 3 lasts 30 rounds', () => {
    expect(buffForSpell(coreCatalog, 'bless', 3)).toEqual({ conditionId: 'bless', rounds: 30 });
  });
  it('Resistance lasts a fixed 10 rounds and Rage has no duration', () => {
    expect(buffForSpell(coreCatalog, 'resistance', 9)).toEqual({ conditionId: 'resistance', rounds: 10 });
    expect(buffForSpell(coreCatalog, 'rage', 9)).toEqual({ conditionId: 'rage-spell', rounds: undefined });
  });
  it('has nothing for a spell that starts no buff', () => {
    expect(buffForSpell(coreCatalog, 'command', 3)).toBeUndefined();
  });
});

describe('prepared casting', () => {
  it('Cast sets the cast flag', () => {
    expect(spellsOf(castPrepared(list(), 'cleric', 0))[0]).toMatchObject({ spellId: 'bless', cast: true });
  });
  it('lists the non-domain spells of that level or higher to give up for a cure', () => {
    const indexes = cureCandidates(list(), 'cleric', 1);
    expect(indexes.map((index) => spellsOf(list())[index]!.spellId)).toEqual(['bless', 'shield-of-faith', 'command', 'hold-person', 'spiritual-weapon']);
    expect(cureCandidates(list(), 'cleric', 2).map((index) => spellsOf(list())[index]!.spellId)).toEqual(['hold-person', 'spiritual-weapon']);
  });
  it('skips spells that are already cast', () => {
    const choices = castPrepared(list(), 'cleric', 0);
    expect(cureCandidates(choices, 'cleric', 1)).not.toContain(0);
    expect(cureCandidates(castPrepared(castPrepared(list(), 'cleric', 4), 'cleric', 5), 'cleric', 2)).toEqual([]);
  });
  it('giving up Command casts it as Cure light wounds', () => {
    const choices = castCure(list(), 'cleric', 2, 'cure-light-wounds');
    expect(spellsOf(choices)[2]).toMatchObject({ spellId: 'command', cast: true, castAs: 'cure-light-wounds' });
  });
  it('Restore clears the cast flag and castAs', () => {
    const cure = castCure(list(), 'cleric', 2, 'cure-light-wounds');
    const restored = restorePrepared(coreCatalog, cure, 'cleric', 2, { endBuff: false });
    expect(spellsOf(restored)[2]).toEqual({ slotLevel: 1, spellId: 'command', slot: 'regular' });
  });
  it('Restore drops the components a cast used', () => {
    const cast = prepared([regular('bless', 1, { cast: true, components: [{ itemId: 'holy-water', quantity: 1 }] })]);
    expect(spellsOf(restorePrepared(coreCatalog, cast, 'cleric', 0, { endBuff: false }))[0]).toEqual({ slotLevel: 1, spellId: 'bless', slot: 'regular' });
  });
  it('Restore with the box checked ends the buff and its rounds; unchecked leaves it', () => {
    const cast = withSession(castPrepared(list(), 'cleric', 0), { effects: ['bless'], rounds: { bless: 28 } });
    const ended = restorePrepared(coreCatalog, cast, 'cleric', 0, { endBuff: true });
    expect(spellsOf(ended)[0]).not.toHaveProperty('cast');
    expect(ended.session).toMatchObject({ effects: [], rounds: {} });
    const kept = restorePrepared(coreCatalog, cast, 'cleric', 0, { endBuff: false });
    expect(kept.session).toMatchObject({ effects: ['bless'], rounds: { bless: 28 } });
  });
  it('does not end a buff for a spell that was cast as something else', () => {
    const cast = withSession(castCure(list(), 'cleric', 0, 'cure-light-wounds'), { effects: ['bless'], rounds: { bless: 5 } });
    expect(restorePrepared(coreCatalog, cast, 'cleric', 0, { endBuff: true }).session!.effects).toEqual(['bless']);
  });
});

describe('starting a buff when a spell is cast', () => {
  it('Bless starts with 30 rounds at caster level 3', () => {
    const { choices, flash } = startBuff(coreCatalog, cleric(), 'Bless', 'bless', 3);
    expect(choices.session).toMatchObject({ effects: ['bless'], rounds: { bless: 30 } });
    expect(flash).toBe('Cast Bless · Bless on for 30 rounds');
  });
  it('with turns off there is no duration', () => {
    const { choices, flash } = startBuff(coreCatalog, cleric({ trackTurns: false }), 'Bless', 'bless', 3);
    expect(choices.session).toMatchObject({ effects: ['bless'], rounds: {} });
    expect(flash).toBe('Cast Bless · Bless on');
  });
  it('a spell with no buff just flashes', () => {
    expect(startBuff(coreCatalog, cleric(), 'Command', 'command', 3)).toMatchObject({ flash: 'Cast Command' });
  });
  it('a buff that is already on gets a fresh duration', () => {
    const on = withSession(cleric(), { effects: ['bless'], rounds: { bless: 4 } });
    expect(startBuff(coreCatalog, on, 'Bless', 'bless', 3).choices.session).toMatchObject({ effects: ['bless'], rounds: { bless: 30 } });
  });
});
