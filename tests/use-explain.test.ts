import { describe, expect, it } from 'vitest';
import { createApp, nextTick, shallowRef } from 'vue';
import { explainHostKey, readExplain, useExplain, useExplainHost, useExplainTrigger, writeExplain } from '../src/components/useExplain';
import { createCharacter, type CharacterChoices, type CustomModifier } from '../src/engine/character';
import { combatSummary } from '../src/engine/progression';
import { coreCatalog, evaluate, withSession, worn } from './seeds';

function fakeStorage(changes: Partial<Storage> = {}) {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => { items.set(key, value); },
    removeItem: (key: string) => { items.delete(key); },
    ...changes,
  } as Storage;
}

describe('the switch', () => {
  it('is off until it is written, and removed when off', () => {
    const storage = fakeStorage();
    expect(readExplain(() => storage)).toBe(false);
    writeExplain(() => storage, true);
    expect(readExplain(() => storage)).toBe(true);
    writeExplain(() => storage, false);
    expect(storage.getItem('cauldron:explain')).toBeNull();
  });

  it('survives blocked storage', () => {
    const blocked = () => { throw new Error('SecurityError'); };
    expect(readExplain(blocked)).toBe(false);
    expect(() => writeExplain(blocked, true)).not.toThrow();
    expect(() => writeExplain(() => fakeStorage({ setItem: blocked }), true)).not.toThrow();
  });

  it('does nothing without a host, and is active with one', () => {
    useExplain().setExplaining(true);
    expect(createApp({}).runWithContext(() => useExplainTrigger()).active.value).toBe(false);
    const app = createApp({});
    app.provide(explainHostKey, { open: () => {} });
    expect(app.runWithContext(() => useExplainTrigger()).active.value).toBe(true);
    useExplain().setExplaining(false);
  });
});

describe('the popup', () => {
  const custom = (label: string, value: number): CustomModifier =>
    ({ id: label, label, value, bonusType: 'deflection', target: { kind: 'stat', stat: 'ac' } });
  const fighter = (changes: Partial<CharacterChoices> = {}): CharacterChoices => ({
    ...createCharacter(), generation: { method: 'manual' }, creationStep: null, raceId: 'human', classId: 'fighter', favoredClassIds: ['fighter'],
    baseScores: { str: 16, dex: 14, con: 12, int: 10, wis: 10, cha: 10 },
    inventory: { coins: 0, log: [], entries: [{ key: 'longsword', ...worn('longsword', 'main') }] },
    ...changes,
  });
  // The level 4 fighter of the spec's worked examples.
  const leveled = () => fighter({
    baseScores: { str: 15, dex: 16, con: 14, int: 10, wis: 12, cha: 8 },
    picks: { 'human-adjustment': ['racial-str'] },
    advancement: [6, 7, 5].map((hitDieResult, index) => ({
      classId: 'fighter', hitDieResult, skillRanks: {}, picks: (index ? {} : { 'fighter-bonus:fighter:2': ['dodge'] }) as Record<string, string[]>, replacements: [],
      favoredBenefit: 'hp' as const, ...(index === 2 ? { abilityIncrease: 'str' as const } : {}),
    })),
    inventory: { coins: 0, log: [], entries: [
      { key: 'breastplate', ...worn('breastplate') }, { key: 'shield', ...worn('heavy-steel-shield') }, { key: 'longsword', ...worn('longsword', 'main') },
    ] },
  });
  const sheetOf = (choices: CharacterChoices) => combatSummary(coreCatalog, choices, evaluate(choices).progression);
  function host(choices: CharacterChoices) {
    const sheet = shallowRef(sheetOf(choices));
    const state = useExplainHost(() => ({ catalog: coreCatalog, choices, characterId: 'c1', sheet: sheet.value, combat: false }));
    return { sheet, state };
  }

  it('follows the sheet while it is open', async () => {
    const shielded = withSession(leveled(), { effects: ['shaken'], custom: [custom('Shield of faith', 2), custom('Ring', 1)] });
    const { sheet, state } = host(shielded);
    state.open('ac');
    expect(state.explanation.value!.sections[0]!.total).toBe(24);
    sheet.value = sheetOf(withSession(leveled(), { effects: ['shaken'] }));
    await nextTick();
    expect(state.explanation.value!.sections[0]!.total).toBe(22);
  });

  it('closes when its number disappears', async () => {
    const { sheet, state } = host(fighter());
    state.open('weapon:longsword', { sheet, combat: true });
    expect(state.explanation.value!.title).toBe('Longsword');
    state.push('ability:str');
    expect(state.nested.value).toBe(true);
    state.back();
    expect(state.explanation.value!.key).toBe('weapon:longsword');
    sheet.value = sheetOf(fighter({ inventory: { coins: 0, log: [], entries: [] } }));
    await nextTick();
    expect(state.explanation.value).toBeUndefined();
    sheet.value = sheetOf(fighter());
    await nextTick();
    expect(state.explanation.value).toBeUndefined();
  });
});
