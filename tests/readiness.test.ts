import { describe, expect, it } from 'vitest';
import { coreCatalog } from '../src/catalog/core';
import { createCharacter, evaluateCharacter, type CharacterChoices } from '../src/engine/character';
import { readinessReminders } from '../src/engine/readiness';

const base = (classId: string): CharacterChoices => ({
  ...createCharacter(), raceId: 'human', classId, favoredClassIds: [classId], creationStep: null,
  generation: { method: 'manual' }, baseScores: { str: 10, dex: 10, con: 10, int: 14, wis: 14, cha: 14 },
});
const remind = (choices: CharacterChoices) => readinessReminders(coreCatalog, choices, evaluateCharacter(coreCatalog, choices));
const gear = { coins: 0, log: [], entries: [{ key: 'a', itemId: 'dagger', quantity: 1, location: 'carried' as const, size: 'medium' as const }] };

describe('readiness reminders', () => {
  it('asks a new wizard to prepare spells and buy gear', () => {
    expect(remind(base('wizard'))).toEqual([
      { field: 'ready:spells:wizard', label: 'Spells', message: 'Prepare your spells.', target: 'spells' },
      { field: 'ready:inventory', label: 'Inventory', message: 'Your inventory is empty. Buy gear in the Shop.', target: 'shop' },
    ]);
  });

  it('still asks a cleric with only domain spells prepared', () => {
    const choices = { ...base('cleric'), inventory: gear, spells: { favorites: [], classes: { cleric: { prepared: [
      { slotLevel: 1, spellId: 'bless', slot: 'domain' as const, domain: 'good' },
    ], saved: [] } } } };
    expect(remind(choices).map(({ field }) => field)).toEqual(['ready:spells:cleric']);
  });

  it('skips spontaneous casters and characters with no caster level', () => {
    expect(remind({ ...base('sorcerer'), inventory: gear })).toEqual([]);
    const paladin = { ...base('paladin'), inventory: gear, advancement: [1, 2].map(() => ({
      classId: 'paladin', hitDieResult: 5, skillRanks: {}, picks: {}, replacements: [] })) };
    expect(remind(paladin)).toEqual([]);
  });

  it('stays quiet during creation', () => {
    expect(remind({ ...base('wizard'), creationStep: 'feats' })).toEqual([]);
  });
});
