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
  const sheetOf = (choices: CharacterChoices) => combatSummary(coreCatalog, choices, evaluate(choices).progression);
  function host(choices: CharacterChoices) {
    const sheet = shallowRef(sheetOf(choices));
    const state = useExplainHost(() => ({ catalog: coreCatalog, choices, characterId: 'c1', sheet: sheet.value, combat: false }));
    return { sheet, state };
  }

  it('follows the sheet while it is open', async () => {
    const shielded = withSession(fighter(), { custom: [custom('Shield of faith', 2)] });
    const { sheet, state } = host(shielded);
    state.open('ac');
    expect(state.explanation.value!.sections[0]!.total).toBe(14);
    sheet.value = sheetOf(fighter());
    await nextTick();
    expect(state.explanation.value!.sections[0]!.total).toBe(12);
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
