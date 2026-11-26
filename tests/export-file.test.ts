import { describe, expect, it } from 'vitest';
import { exportDocument, exportFileName } from '../src/engine/export-file';
import { createCharacter } from '../src/engine/character';

describe('export file', () => {
  const date = new Date(2026, 10, 26, 18, 5);
  it.each([
    ['Brug', 'cauldron-brug-2026-11-26.json'],
    ['  Sera the Wise ', 'cauldron-sera-the-wise-2026-11-26.json'],
    ['Ælfric!', 'cauldron-lfric-2026-11-26.json'],
    ['', 'cauldron-character-2026-11-26.json'],
  ])('names %j', (name, file) => expect(exportFileName(name, date)).toBe(file));

  it('wraps the record', () => {
    const record = { schemaVersion: 4 as const, id: 'a', rulesetVersion: 'r', sourceVersions: { core: '2.0.0' }, choices: createCharacter() };
    expect(exportDocument(record, '1.13.0', new Date('2026-11-26T17:05:00.000Z'))).toEqual({
      format: 'cauldron-character', formatVersion: 1, exportedAt: '2026-11-26T17:05:00.000Z', appVersion: '1.13.0', record,
    });
  });
});
