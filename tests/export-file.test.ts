import { describe, expect, it } from 'vitest';
import { exportDocument, exportFileName, homebrewDocument, homebrewFileName, rosterDocument, rosterFileName } from '../src/engine/export-file';
import { createCharacter } from '../src/engine/character';
import { temple } from './helpers';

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

  it('keeps the rule choices of a character', () => {
    const choices = { ...createCharacter(), ruleChoices: { 'elemental-focus-energy': ['fire'] } };
    const record = { schemaVersion: 4 as const, id: 'a', rulesetVersion: 'r', sourceVersions: { core: '2.0.0' }, choices };
    const document = exportDocument(record, '1.13.0', new Date('2026-11-26T17:05:00.000Z'));
    expect(JSON.parse(JSON.stringify(document)).record.choices.ruleChoices).toEqual({ 'elemental-focus-energy': ['fire'] });
  });

  it('names and wraps a roster export', () => {
    expect(rosterFileName(new Date(2026, 10, 27))).toBe('cauldron-roster-2026-11-27.json');
    const record = { schemaVersion: 4 as const, id: 'a', rulesetVersion: 'r', sourceVersions: { core: '2.0.0' }, choices: createCharacter() };
    expect(rosterDocument([record, { ...record, id: 'b' }], '1.15.0', new Date('2026-11-27T17:05:00.000Z'))).toEqual({
      format: 'cauldron-roster', formatVersion: 1, exportedAt: '2026-11-27T17:05:00.000Z', appVersion: '1.15.0', characters: [record, { ...record, id: 'b' }],
    });
  });

  it('names and wraps a homebrew export', () => {
    expect(homebrewFileName('Temple of Sarenrae', new Date(2026, 10, 27))).toBe('cauldron-homebrew-temple-of-sarenrae-2026-11-27.json');
    expect(homebrewDocument(temple, '1.20.0', new Date('2026-11-27T17:05:00.000Z'))).toEqual({
      format: 'cauldron-homebrew', formatVersion: 1, exportedAt: '2026-11-27T17:05:00.000Z', appVersion: '1.20.0', source: temple,
    });
  });
});
