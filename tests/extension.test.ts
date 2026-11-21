import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { loadCatalog } from '../src/catalog/load';
import extension from './fixtures/catalog/extension.yaml?raw';
import { createCharacter, evaluateCharacter, rulesetVersion } from '../src/engine/character';
import { createCharacterStorage } from '../src/storage/character-storage';

const core = import.meta.glob<string>('../src/data/pf1e/core/*.yaml', {
  query: '?raw',
  import: 'default',
  eager: true,
});
const catalog = loadCatalog({ ...core, 'tests/fixtures/catalog/extension.yaml': extension });

describe('YAML-only feat extension', () => {
  it('uses existing rules and survives a new storage instance without compounding its effect', async () => {
    const choices = {
      ...createCharacter(),
      name: 'Lena',
      raceId: 'dwarf',
      classId: 'fighter',
      favoredBonus: 'hp' as const,
      baseScores: { str: 14, dex: 13, con: 12, int: 10, wis: 10, cha: 8 },
      skillRanks: { climb: 1, ride: 1 },
      feats: { 'level-one': 'iron-will', 'fighter-bonus': 'test-resolute' },
    };
    const invalid = evaluateCharacter(catalog, choices);
    expect(invalid.featSlots[1].options.find(({ id }) => id === 'test-resolute')).toMatchObject({
      name: 'Test Resolute',
      reason: 'Requires Wisdom 13.',
    });
    expect(invalid.stats.will).toBe(3);

    choices.baseScores.wis = 11;
    const valid = evaluateCharacter(catalog, choices);
    expect(valid.complete).toBe(true);
    expect(valid.featSlots[1]).toMatchObject({ category: 'combat', selected: 'test-resolute', contributed: true });
    expect(valid.featSlots[1].options.find(({ id }) => id === 'toughness')?.reason).toMatch(/combat/);
    expect(valid.stats.will).toBe(4);

    const options = {
      indexedDB: new IDBFactory(),
      rulesetVersion,
      sourceVersions: { [catalog.manifest.id]: catalog.manifest.version },
    };
    expect((await createCharacterStorage(options).save(choices)).ok).toBe(true);
    const restored = await createCharacterStorage(options).load();
    expect(restored.status).toBe('restored');
    if (restored.status !== 'restored') throw new Error('Saved fixture could not be restored.');
    expect(restored.record.choices).toEqual(choices);
    const reevaluated = evaluateCharacter(catalog, restored.record.choices);
    expect(reevaluated.stats).toEqual(valid.stats);
    expect(reevaluated.complete).toBe(true);
  });
});
