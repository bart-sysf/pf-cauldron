import { describe, expect, it } from 'vitest';
import type { AbilityId } from '../src/catalog/types';
import { emptySession, type ActiveSpell, type CharacterChoices } from '../src/engine/character';
import {
  attackWithFlame, endLasting, lastingDc, lastingFor, lastingRounds, lastingRows, leftText, restLasting, sentence, spendCharge,
  startLasting, stopConcentrating, tickLasting, type CombatNumbers,
} from '../src/engine/lasting-spells';
import { endEncounter, rest, setTrackTurns, startEncounter, startTurn } from '../src/engine/session';
import { restorePrepared } from '../src/engine/spell-casting';
import { cleric, coreCatalog, evaluate } from './seeds';

const abilities = (scores: Partial<Record<AbilityId, number>>) => Object.fromEntries((['str', 'dex', 'con', 'int', 'wis', 'cha'] as AbilityId[]).map((id) => {
  const score = scores[id] ?? 10;
  return [id, { score, modifier: Math.floor((score - 10) / 2) }];
})) as CombatNumbers['abilities'];
const numbers = (bab: number, ability: AbilityId, score: number, classId: string, casterLevel: number, extra: Partial<CombatNumbers> = {}): CombatNumbers => ({
  bab, iterativeAttacks: bab >= 6 ? [bab, bab - 5] : [bab], melee: bab + 1, ranged: bab + 2,
  abilities: abilities({ [ability]: score }),
  classHistory: [{ id: classId, casting: { casterLevel, ability } }], ...extra,
});
const withActive = (choices: CharacterChoices, ...list: Partial<ActiveSpell>[]): CharacterChoices => ({
  ...choices,
  session: { ...emptySession(), ...choices.session, activeSpells: list.map((entry, index) => ({ key: `k${index}`, spellId: 'spiritual-weapon', casterLevel: 1, by: 'self' as const, ...entry })) },
});
const records = (choices: CharacterChoices) => choices.session?.activeSpells ?? [];
const start = (choices: CharacterChoices, spellId: string, casterLevel: number, extra: Partial<Parameters<typeof startLasting>[2]> = {}, key = 'k0') =>
  startLasting(coreCatalog, choices, { spellId, casterLevel, by: 'self', classId: 'druid', ...extra }, key);

describe('left text', () => {
  it.each([[7, '7 rounds left'], [1, '1 round left'], [10_800, '18 h left'], [10_799, '17 h 59 min. left'], [1505, '2 h 30 min. left']])('%i reads %s', (rounds, text) => {
    expect(leftText(rounds)).toBe(text);
  });
});

describe('catalog entries', () => {
  it('lists the 16 spells', () => {
    const ids = ['spiritual-weapon', 'spiritual-ally', 'mage-s-sword', 'flaming-sphere', 'call-lightning', 'call-lightning-storm', 'flame-blade',
      'produce-flame', 'magic-stone', 'consecrate', 'desecrate', 'blade-barrier', 'wall-of-fire', 'cloudkill', 'incendiary-cloud', 'spike-growth'];
    expect(coreCatalog.lastingSpells.map(({ id }) => id).sort()).toEqual([...ids].sort());
  });
  it('computes durations', () => {
    expect(lastingRounds(lastingFor(coreCatalog, 'consecrate')!, 9)).toBe(10_800);
    expect(lastingRounds(lastingFor(coreCatalog, 'call-lightning')!, 12)).toBe(120);
    expect(lastingRounds(lastingFor(coreCatalog, 'spiritual-weapon')!, 11)).toBe(11);
  });
  it('sentences names', () => {
    expect(sentence("Mage's Sword")).toBe("Mage's sword");
  });
});

describe('numbers', () => {
  it('shows a cleric 11 Spiritual Weapon with the deity weapon', () => {
    const choices = withActive({ ...cleric(), alignment: 'Lawful Good', deityId: 'iomedae' },
      { spellId: 'spiritual-weapon', casterLevel: 11, classId: 'cleric', rounds: 11 });
    const [row] = lastingRows(coreCatalog, choices, numbers(8, 'wis', 18, 'cleric', 11));
    expect(row).toMatchObject({ title: 'Spiritual weapon', left: '11 rounds left', end: 'Dismiss' });
    expect(row!.lines[0]).toMatchObject({ label: 'Weapon', parts: ['Move: new target', 'Attack +12/+7', '1d8+3 force', '19–20/×2 (longsword)'] });
  });
  it('shows a wizard 13 Mage\'s Sword', () => {
    const choices = withActive(cleric(), { spellId: 'mage-s-sword', casterLevel: 13, classId: 'wizard', rounds: 13 });
    const [row] = lastingRows(coreCatalog, choices, numbers(6, 'int', 20, 'wizard', 13, { iterativeAttacks: [6, 1] }));
    expect(row!.title).toBe("Mage's sword");
    expect(row!.lines[0]).toMatchObject({ label: 'Sword', parts: ['Standard: new target', 'Attack +21', '4d6+3 force', '19–20/×2'] });
  });
  it('shows a druid 7 Flaming Sphere with its save', () => {
    const choices = withActive(cleric(), { spellId: 'flaming-sphere', casterLevel: 7, classId: 'druid', rounds: 7, dc: 15 });
    const [row] = lastingRows(coreCatalog, choices, numbers(5, 'wis', 16, 'druid', 7));
    expect(row!.left).toBe('7 rounds left');
    expect(row!.end).toBe('End');
    expect(row!.lines[0]!.parts).toEqual(['Move: roll up to 30 ft', '3d6 fire', 'Reflex DC 15 negates']);
  });
  it('shows the save without a DC', () => {
    const choices = withActive(cleric(), { spellId: 'flaming-sphere', casterLevel: 7, classId: 'druid', rounds: 7 });
    expect(lastingRows(coreCatalog, choices, numbers(5, 'wis', 16, 'druid', 7))[0]!.lines[0]!.parts).toContain('Reflex DC — negates');
  });
  it('shows an ally\'s Spiritual Weapon without attack or threat range', () => {
    const choices = withActive({ ...cleric(), alignment: 'Lawful Good', deityId: 'iomedae' }, { spellId: 'spiritual-weapon', casterLevel: 5, by: 'ally', rounds: 5 });
    const [row] = lastingRows(coreCatalog, choices, numbers(2, 'wis', 16, 'cleric', 3));
    expect(row!.title).toBe("Spiritual weapon · ally's · CL 5");
    expect(row!.lines[0]!.parts).toEqual(['Move: new target', '1d8+1 force']);
  });
  it.each([
    ['Lawful Good', undefined, '×3 (warhammer)'], ['Chaotic Evil', undefined, '×2 (flail)'], ['Lawful Neutral', undefined, '19–20/×2 (longsword)'],
    ['Chaotic Neutral', undefined, '×3 (battleaxe)'], ['Neutral', undefined, undefined], ['Neutral', 'gorum', '19–20/×2 (greatsword)'],
  ])('threat range for %s with deity %s is %s', (alignment, deityId, expected) => {
    const choices = withActive({ ...cleric(), alignment, ...(deityId ? { deityId } : {}) }, { spellId: 'spiritual-weapon', casterLevel: 5, classId: 'cleric', rounds: 5 });
    const parts = lastingRows(coreCatalog, choices, numbers(3, 'wis', 16, 'cleric', 5))[0]!.lines[0]!.parts;
    expect(parts.find((part) => part.includes('×'))).toBe(expected);
  });
  it('shows Blade Barrier, Produce Flame and Wall of Fire damage at their caster levels', () => {
    const base = cleric();
    expect(lastingRows(coreCatalog, withActive(base, { spellId: 'blade-barrier', casterLevel: 11, rounds: 11, dc: 17 }), numbers(8, 'wis', 16, 'cleric', 11))[0]!.lines[0]!.parts)
      .toContain('11d6');
    expect(lastingRows(coreCatalog, withActive(base, { spellId: 'produce-flame', casterLevel: 7, rounds: 70 }), numbers(5, 'wis', 16, 'druid', 7))[0]!.lines[0]!.parts)
      .toContain('1d6+5 fire');
    expect(lastingRows(coreCatalog, withActive(base, { spellId: 'wall-of-fire', casterLevel: 13, concentrating: true }), numbers(9, 'int', 16, 'wizard', 13))[0]!.lines[1]!.parts)
      .toContain('2d6+13 fire');
  });
  it('shows a spell without an entry by its title, time and End', () => {
    const choices = withActive(cleric(), { spellId: 'bless', casterLevel: 3, rounds: 4 });
    const [row] = lastingRows(coreCatalog, choices, numbers(2, 'wis', 16, 'cleric', 3));
    expect(row).toMatchObject({ title: 'Bless', left: '4 rounds left', end: 'End', lines: [] });
    expect(tickLasting(coreCatalog, choices.session!).session.activeSpells![0]!.rounds).toBe(3);
  });
});

describe('starting and ending', () => {
  it('starts with duration, charges and concentration', () => {
    const call = start(cleric(), 'call-lightning', 12, { dc: 16 });
    expect(call.tail).toBe('active for 120 rounds');
    expect(records(call.choices)).toEqual([{ key: 'k0', spellId: 'call-lightning', casterLevel: 12, dc: 16, by: 'self', classId: 'druid', rounds: 120, charges: 10 }]);
    const storm = start(cleric(), 'call-lightning-storm', 20);
    expect(records(storm.choices)[0]).toMatchObject({ charges: 15, rounds: 200 });
    const wall = start(cleric(), 'wall-of-fire', 7);
    expect(wall.tail).toBe('concentrating');
    expect(records(wall.choices)[0]).toMatchObject({ concentrating: true });
    expect(records(wall.choices)[0]!.rounds).toBeUndefined();
    expect(start(cleric(), 'consecrate', 9).tail).toBe('active for 18 h');
  });
  it('drops the DC when the spell has no save and keeps the origin', () => {
    const next = start(cleric(), 'spiritual-weapon', 5, { dc: 17, origin: { classId: 'cleric', index: 2 } });
    expect(records(next.choices)[0]).toEqual({ key: 'k0', spellId: 'spiritual-weapon', casterLevel: 5, by: 'self', classId: 'druid', rounds: 5, origin: { classId: 'cleric', index: 2 } });
  });
  it('spends Call Lightning bolts down to the end', () => {
    let choices = start(cleric(), 'call-lightning', 7, { dc: 16 }).choices;
    let result = spendCharge(coreCatalog, choices, 'k0');
    expect(result.flash).toBe('Call lightning: bolt called · 6 bolts left');
    choices = result.choices;
    for (let left = 5; left >= 2; left--) choices = spendCharge(coreCatalog, choices, 'k0').choices;
    result = spendCharge(coreCatalog, choices, 'k0');
    expect(result.flash).toBe('Call lightning: bolt called · 1 bolt left');
    result = spendCharge(coreCatalog, result.choices, 'k0');
    expect(result.flash).toBe('Call lightning: bolt called · Call lightning ended');
    expect(records(result.choices)).toEqual([]);
  });
  it('counts stones and ends after the last', () => {
    let choices = start(cleric(), 'magic-stone', 5).choices;
    expect(lastingRows(coreCatalog, choices, numbers(3, 'wis', 16, 'druid', 5))[0]).toMatchObject({ charges: '3 stones left', spend: 'Throw stone' });
    choices = spendCharge(coreCatalog, spendCharge(coreCatalog, choices, 'k0').choices, 'k0').choices;
    expect(lastingRows(coreCatalog, choices, numbers(3, 'wis', 16, 'druid', 5))[0]!.charges).toBe('1 stone left');
    expect(records(spendCharge(coreCatalog, choices, 'k0').choices)).toEqual([]);
  });
  it('takes a minute off Produce Flame with each attack and ends it at 0', () => {
    const begun = start(cleric(), 'produce-flame', 7).choices;
    expect(records(begun)[0]!.rounds).toBe(70);
    const attacked = attackWithFlame(coreCatalog, begun, 'k0');
    expect(attacked.flash).toBe('Produce flame: attack · 60 rounds left');
    expect(records(attacked.choices)[0]!.rounds).toBe(60);
    const last = attackWithFlame(coreCatalog, withActive(cleric(), { spellId: 'produce-flame', casterLevel: 7, rounds: 10 }), 'k0');
    expect(last.flash).toBe('Produce flame: attack · Produce flame ended');
    expect(records(last.choices)).toEqual([]);
    expect(lastingRows(coreCatalog, begun, numbers(5, 'wis', 16, 'druid', 7))[0]).toMatchObject({ attack: 'Attack', end: 'Dismiss' });
  });
  it('stops concentrating, then counts down', () => {
    const begun = start(cleric(), 'wall-of-fire', 7).choices;
    expect(lastingRows(coreCatalog, begun, numbers(5, 'wis', 16, 'druid', 7))[0]).toMatchObject({ left: 'Concentrating', stop: true });
    const stopped = stopConcentrating(coreCatalog, begun, 'k0');
    expect(stopped.flash).toBe('Wall of fire: 7 rounds left');
    expect(records(stopped.choices)[0]).toMatchObject({ rounds: 7 });
    expect(records(stopped.choices)[0]!.concentrating).toBeUndefined();
    expect(tickLasting(coreCatalog, begun.session!).session.activeSpells![0]!.concentrating).toBe(true);
  });
  it('ends by hand', () => {
    const begun = start(cleric(), 'spiritual-weapon', 5).choices;
    expect(endLasting(coreCatalog, begun, 'k0').flash).toBe('Spiritual weapon dismissed');
    expect(records(endLasting(coreCatalog, begun, 'k0').choices)).toEqual([]);
    expect(endLasting(coreCatalog, start(cleric(), 'consecrate', 9).choices, 'k0').flash).toBe('Consecrate ended');
  });
});

describe('turns, encounters and rest', () => {
  const ctx = (choices: CharacterChoices) => ({ features: evaluate(choices).features });
  const inCombat = (choices: CharacterChoices): CharacterChoices => ({ ...choices, session: startEncounter(choices.session ?? emptySession()) });
  it('counts down on Start my turn and names a spell that ended', () => {
    const choices = inCombat(withActive(cleric(), { spellId: 'spiritual-weapon', casterLevel: 3, rounds: 2 }, { spellId: 'consecrate', casterLevel: 3, rounds: 100 }, { spellId: 'wall-of-fire', casterLevel: 3, concentrating: true }));
    const first = startTurn(coreCatalog, choices, ctx(choices));
    expect(first.choices.session!.activeSpells!.map(({ rounds }) => rounds)).toEqual([1, 99, undefined]);
    const second = startTurn(coreCatalog, first.choices, ctx(first.choices));
    expect(second.flash).toContain('Spiritual weapon ended');
    expect(second.choices.session!.activeSpells!.map(({ spellId }) => spellId)).toEqual(['consecrate', 'wall-of-fire']);
  });
  it('keeps rounds through the end of an encounter and with turn tracking off', () => {
    const choices = inCombat(withActive(cleric(), { spellId: 'spiritual-weapon', casterLevel: 3, rounds: 2 }));
    expect(endEncounter(coreCatalog, choices, {}).choices.session!.activeSpells![0]!.rounds).toBe(2);
    expect(setTrackTurns(coreCatalog, choices, false).session!.activeSpells![0]!.rounds).toBe(2);
  });
  it('takes 600 rounds per rested hour and removes what ends, without origins', () => {
    const choices = withActive(cleric(), { spellId: 'consecrate', casterLevel: 9, rounds: 10_800, origin: { classId: 'cleric', index: 1 } },
      { spellId: 'wall-of-fire', casterLevel: 9, concentrating: true }, { spellId: 'spiritual-weapon', casterLevel: 9, rounds: 9 }, { spellId: 'call-lightning', casterLevel: 9, rounds: 90 });
    const next = rest(coreCatalog, choices, 0);
    expect(next.session!.activeSpells).toEqual([{ key: 'k0', spellId: 'consecrate', casterLevel: 9, by: 'self', rounds: 6000 }]);
    expect(leftText(next.session!.activeSpells![0]!.rounds!)).toBe('10 h left');
    expect(restLasting(coreCatalog, emptySession(), 8).activeSpells).toBeUndefined();
  });
  it('drops a record whose spell has no entry at rest', () => {
    const choices = withActive(cleric(), { spellId: 'bless', casterLevel: 3, rounds: 100_000 });
    expect(rest(coreCatalog, choices, 0).session!.activeSpells).toBeUndefined();
  });
});

describe('restore', () => {
  const prepared = (extra: Partial<CharacterChoices> = {}): CharacterChoices => ({
    ...cleric(), spells: { favorites: [], classes: { cleric: { prepared: [
      { slotLevel: 2, spellId: 'spiritual-weapon', slot: 'regular', cast: true }, { slotLevel: 2, spellId: 'hold-person', slot: 'regular', cast: true },
    ], saved: [] } } }, ...extra,
  });
  it('ends the latest record with the same spell and origin', () => {
    const choices = withActive(prepared(),
      { key: 'a', spellId: 'spiritual-weapon', casterLevel: 5, rounds: 5, origin: { classId: 'cleric', index: 0 } },
      { key: 'b', spellId: 'spiritual-weapon', casterLevel: 5, rounds: 4, origin: { classId: 'cleric', index: 0 } },
      { key: 'c', spellId: 'hold-person', casterLevel: 5, rounds: 4, origin: { classId: 'cleric', index: 0 } },
      { key: 'd', spellId: 'spiritual-weapon', casterLevel: 5, rounds: 3 });
    const next = restorePrepared(coreCatalog, choices, 'cleric', 0, { endBuff: true });
    expect(records(next).map(({ key }) => key)).toEqual(['a', 'c', 'd']);
    expect(records(restorePrepared(coreCatalog, choices, 'cleric', 0, { endBuff: false })).map(({ key }) => key)).toEqual(['a', 'b', 'c', 'd']);
  });
  it('leaves an unrelated spell at the same origin and forgets origin after rest', () => {
    const choices = withActive(prepared(), { key: 'a', spellId: 'spiritual-weapon', casterLevel: 5, rounds: 5, origin: { classId: 'cleric', index: 1 } });
    expect(records(restorePrepared(coreCatalog, choices, 'cleric', 1, { endBuff: true }))).toHaveLength(1);
    const rested = withActive(prepared(), { key: 'a', spellId: 'consecrate', casterLevel: 9, rounds: 10_800, origin: { classId: 'cleric', index: 0 } });
    expect(rest(coreCatalog, rested, 0).session!.activeSpells![0]!.origin).toBeUndefined();
  });
  it('reads the Restore text with the time left', () => {
    const [row] = lastingRows(coreCatalog, withActive(cleric(), { spellId: 'spiritual-weapon', casterLevel: 5, rounds: 4 }), numbers(3, 'wis', 16, 'cleric', 5));
    expect(`Also end ${row!.title} (${row!.left.replace(/ left$/, '')} left)`).toBe('Also end Spiritual weapon (4 rounds left)');
  });
});

describe('save DC', () => {
  it('uses ten, the spell level, the casting modifier and the spell bonuses', () => {
    const dc = lastingDc(coreCatalog, [{ id: 'druid', casting: { casterLevel: 7, ability: 'wis' } }] as never, [],
      abilities({ wis: 16 }), 'druid', 'flaming-sphere', 2);
    expect(dc).toBe(15);
  });
});
