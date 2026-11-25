import { describe, expect, it } from 'vitest';
import { coreCatalog } from '../src/catalog/core';
import { createCharacter, emptySession, evaluateCharacter, type CharacterChoices, type CustomModifier, type TableSession } from '../src/engine/character';
import {
  addCustom, applyDamage, applyHeal, applyNonlethal, applyTemp, hpState, removeCustom, rest, restPresets, sessionEffects, spendUse,
  toggleEffect, useSlot,
} from '../src/engine/session';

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
