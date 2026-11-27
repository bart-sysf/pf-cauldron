import { describe, expect, it } from 'vitest';
import { characterCatalog } from '../src/catalog/character-catalog';
import { coreCatalog } from '../src/catalog/core';
import { createCharacter, evaluateCharacter, type CharacterChoices } from '../src/engine/character';
import { homebrewId, homebrewOffers, mergeHomebrew, type HomebrewSource } from '../src/engine/homebrew';
import { inventoryOf, owned, temple } from './helpers';

const domains = ['cleric-domain-healing', 'cleric-domain-good', 'cleric-domain-sun'];
const S: HomebrewSource = { ...temple, entries: temple.entries.slice(0, 2) };
function cleric(extra: Partial<CharacterChoices> = {}): CharacterChoices {
  return {
    ...createCharacter(), generation: { method: 'manual' }, creationStep: null, raceId: 'human', classId: 'cleric',
    favoredClassIds: ['cleric'], deityId: 'sarenrae', alignment: 'Neutral Good',
    baseScores: { str: 10, dex: 10, con: 10, int: 10, wis: 16, cha: 14 },
    picks: { 'human-adjustment': ['racial-wis'], 'cleric-channel:cleric:1': ['cleric-channel-positive'],
      'cleric-domain:cleric:1': domains, 'level-one': ['toughness'] }, ...extra,
  };
}
const evaluate = (choices: CharacterChoices) => evaluateCharacter(characterCatalog(coreCatalog, choices), choices);
const domainSlot = (choices: CharacterChoices) =>
  evaluate(choices).choiceGroups.flatMap(({ slots }) => slots).find(({ id }) => id === 'cleric-domain:cleric:1')!;

describe('homebrew boons', () => {
  it('adds a domain pick and a feature view', () => {
    const choices = cleric({ homebrew: [S] });
    expect(domainSlot(choices)).toMatchObject({ allowed: 3, used: 3, extra: { count: 1, sources: ['Sun-blessed'] } });
    const result = evaluate(choices);
    expect(result.mechanicalIssues.filter(({ field }) => field.startsWith('choice:cleric-domain'))).toEqual([]);
    expect(result.features).toContainEqual(expect.objectContaining({ name: 'Sun-blessed', group: 'Temple of Sarenrae' }));
  });

  it('stops applying when its source is turned off', () => {
    const choices = cleric({ homebrew: [S], disabledSources: ['hb-sarenrae01'] });
    expect(domainSlot(choices)).toMatchObject({ allowed: 2, reason: 'Clear 1 to bring this choice within its allowance.' });
    expect(evaluate(choices).features.some(({ name }) => name === 'Sun-blessed')).toBe(false);
  });
});

describe('homebrew items', () => {
  const will = (location: 'equipped' | 'stored', homebrew = [S]) =>
    evaluate(cleric({ homebrew, inventory: inventoryOf([owned('hb-dawnamulet', location)]) })).stats.will!;
  it('applies while equipped only', () => {
    expect(will('equipped')).toBe(will('stored') + 1);
  });
  it('flags an inventory item whose entry was deleted', () => {
    const result = evaluate(cleric({ homebrew: [{ ...S, entries: [S.entries[0]] }], inventory: inventoryOf([owned('hb-dawnamulet')]) }));
    expect(result.mechanicalIssues).toContainEqual({
      field: 'inventory:e0', message: 'This item is no longer in the catalog or its homebrew source. Remove it from the inventory.',
    });
  });
});

describe('homebrewId', () => {
  it('makes a 10 character id', () => expect(homebrewId()).toMatch(/^hb-[a-z0-9]{10}$/));
});

describe('mergeHomebrew', () => {
  it('adds, keeps and replaces', () => {
    expect(mergeHomebrew([], S)).toEqual({ kind: 'added', sources: [S], removed: [] });
    expect(mergeHomebrew([S], structuredClone(S))).toEqual({ kind: 'same', sources: [S], removed: [] });
    const edited = { ...S, entries: [S.entries[0]] };
    const result = mergeHomebrew([S], edited);
    expect(result).toEqual({ kind: 'replaced', sources: [edited], removed: ['Amulet of the Dawn'] });
  });
});

describe('homebrewOffers', () => {
  const peer = (id: string, name: string, homebrew: HomebrewSource[]) => ({ id, name, homebrew });
  it('offers an import', () => {
    expect(homebrewOffers([], [peer('b', 'Lena', [S])])).toEqual([{ kind: 'import', peerId: 'b', peerName: 'Lena', source: S }]);
  });
  it('offers nothing for an identical source', () => {
    expect(homebrewOffers([S], [peer('b', 'Lena', [S])])).toEqual([]);
  });
  it('offers an update for changed content', () => {
    const more = { ...S, entries: [...S.entries, temple.entries[2]] };
    expect(homebrewOffers([S], [peer('b', 'Lena', [more])])).toEqual([{ kind: 'update', peerId: 'b', peerName: 'Lena', source: more }]);
  });
  it('keeps the first of identical offers by peer name', () => {
    const offers = homebrewOffers([], [peer('a', 'Mira', [S]), peer('b', 'Lena', [S])]);
    expect(offers).toHaveLength(1);
    expect(offers[0].peerName).toBe('Lena');
  });
});
