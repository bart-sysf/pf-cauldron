import { describe, expect, it } from 'vitest';
import { characterCatalog } from '../src/catalog/character-catalog';
import { coreCatalog } from '../src/catalog/core';
import type { Effect } from '../src/catalog/types';
import { createCharacter, emptySession, evaluateCharacter, type CharacterChoices } from '../src/engine/character';
import { vsPrefixes } from '../src/engine/modifiers';
import { rest, spendUse } from '../src/engine/session';
import fixture from './fixtures/situational-bonuses.json';

interface Row { file: string; effects: Effect[]; uses?: { amount: number; per: string }; favored?: { perPicks: number; max: number } }
const rows = Object.entries(fixture as Record<string, Row>);

/** The catalog list a record of that file lives in. */
function recordOf(id: string, file: string) {
  const name = file.split('/').at(-1)!;
  const list = name.startsWith('feats') ? coreCatalog.feats
    : name.startsWith('features-') ? coreCatalog.features
      : coreCatalog.choiceOptions;
  return (list as { id: string; effects?: Effect[]; uses?: unknown; favored?: unknown }[]).find((entry) => entry.id === id);
}

describe('records of the situational bonuses', () => {
  it('lists 170 records', () => {
    expect(rows).toHaveLength(170);
  });
  it.each(rows)('%s holds exactly the listed effects', (id, row) => {
    const record = recordOf(id, row.file);
    expect(record, `${id} in ${row.file}`).toBeDefined();
    expect(record!.effects).toEqual(row.effects);
    if (row.uses) expect(record!.uses).toEqual(row.uses);
    if (row.favored) expect(record!.favored).toEqual(row.favored);
  });
  it('words every condition with a known prefix', () => {
    const bare = rows.flatMap(([id, row]) => row.effects.flatMap((effect) => {
      const vs = 'vs' in effect ? effect.vs : undefined;
      return vs !== undefined && !vsPrefixes.some((prefix) => vs.startsWith(prefix)) ? [`${id}: ${vs}`] : [];
    }));
    expect(bare).toEqual([]);
  });
});

describe('daily counters', () => {
  const sixRules = rows.filter(([, row]) => row.uses);
  it('covers six rules, each once per day', () => {
    expect(sixRules.map(([id]) => id).sort()).toEqual([
      'dan-trait-pristine-reputation', 'dan-trait-untrained-scholar', 'domain-subdomain-self-realization', 'fearless-zeal-story',
      'uca-trait-alchemical-intuition', 'uca-trait-possessed',
    ]);
    for (const [, row] of sixRules) expect(row.uses).toEqual({ amount: 1, per: 'day' });
  });
  const trait = (id: string): CharacterChoices => ({
    ...createCharacter(), generation: { method: 'manual' }, creationStep: null, classId: 'fighter', raceId: 'human', alignment: 'Lawful Good',
    favoredClassIds: ['fighter'], baseScores: { str: 12, dex: 15, con: 12, int: 10, wis: 15, cha: 12 },
    picks: { 'character-traits': [id] }, disabledSources: [], ...(id === 'dan-trait-pristine-reputation' ? { deityId: 'shizuru' } : {}),
  });
  it.each(['fearless-zeal-story', 'domain-subdomain-self-realization'])('%s spends one use and rests back', (id) => {
    const spent = spendUse(emptySession(), id, 1, 1);
    expect(spent.spentUses[id]).toBe(1);
    expect(spendUse(spent, id, 1, 1).spentUses[id]).toBe(1);
    expect(rest(coreCatalog, { ...createCharacter(), session: spent }, 0).session?.spentUses[id] ?? 0).toBe(0);
  });
  it.each(['dan-trait-pristine-reputation', 'dan-trait-untrained-scholar', 'uca-trait-alchemical-intuition', 'uca-trait-possessed'])(
    '%s gets a counter that spending and resting change', (id) => {
      const choices = trait(id);
      const view = () => evaluateCharacter(characterCatalog(coreCatalog, choices), choices).features.find((entry) => entry.id === id);
      expect(view()).toMatchObject({ usesMax: 1, usesPer: 'day' });
      const spent = spendUse(emptySession(), id, 1, 1);
      expect(spent.spentUses[id]).toBe(1);
      const rested = rest(coreCatalog, { ...choices, session: spent }, 0);
      expect(rested.session?.spentUses[id] ?? 0).toBe(0);
    });
});
