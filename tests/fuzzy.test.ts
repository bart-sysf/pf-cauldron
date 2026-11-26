import { describe, expect, it } from 'vitest';
import { fuzzyFilter, fuzzyMatch, highlightParts } from '../src/engine/fuzzy';
import { coreCatalog } from '../src/catalog/core';
import { searchEffects } from '../src/engine/effect-search';

describe('fuzzyMatch', () => {
  it('matches substrings anywhere with indices', () => {
    expect(fuzzyMatch('ren', 'Sarenrae')?.indices).toEqual([2, 3, 4]);
  });
  it('matches subsequences', () => {
    expect(fuzzyMatch('cyd', 'Cayden Cailean')?.indices).toEqual([0, 2, 3]);
    expect(fuzzyMatch('zk', 'Zon-Kuthon')?.indices).toEqual([0, 4]);
    expect(fuzzyMatch('phrs', 'Pharasma')).not.toBeNull();
  });
  it('returns null without a match', () => {
    expect(fuzzyMatch('xyz', 'Abadar')).toBeNull();
  });
  it('ignores case and diacritics', () => {
    expect(fuzzyMatch('eras', 'Érastil')?.indices).toEqual([0, 1, 2, 3]);
    expect(fuzzyMatch('ERAS', 'erastil')).not.toBeNull();
  });
  it('treats blank queries as matching everything', () => {
    expect(fuzzyMatch('  ', 'anything')).toEqual({ score: 0, indices: [] });
    expect(fuzzyMatch('', 'anything')).toEqual({ score: 0, indices: [] });
  });
  it('skips inner spaces in the query', () => {
    expect(fuzzyMatch('c c', 'Cayden Cailean')).not.toBeNull();
  });
  it('ranks substrings above fuzzy matches', () => {
    const substring = fuzzyMatch('iom', 'Iomedae')!;
    const fuzzy = fuzzyMatch('iom', 'Irori Omen')!;
    expect(substring.score).toBeGreaterThan(fuzzy.score);
  });
  it('ranks word starts, earlier positions, shorter labels among substrings', () => {
    expect(fuzzyMatch('sun', 'Moonsun')!.score).toBeLessThan(fuzzyMatch('sun', 'Moon Sun')!.score);
    expect(fuzzyMatch('ab', 'abcd')!.score).toBeGreaterThan(fuzzyMatch('ab', 'xabcd')!.score);
    expect(fuzzyMatch('ab', 'abc')!.score).toBeGreaterThan(fuzzyMatch('ab', 'abcdef')!.score);
  });
});

describe('fuzzyFilter', () => {
  it('sorts by score', () => {
    const result = fuzzyFilter(['Irori Omen', 'Iomedae'], 'iom', (x) => x);
    expect(result.map(({ item }) => item)).toEqual(['Iomedae', 'Irori Omen']);
  });
  it('keeps input order for an empty query', () => {
    const result = fuzzyFilter(['b', 'a', 'c'], '', (x) => x);
    expect(result.map(({ item }) => item)).toEqual(['b', 'a', 'c']);
  });
  it('keeps ties stable', () => {
    const result = fuzzyFilter(['b1', 'a1', 'c1'], '1', (x) => x);
    expect(result.map(({ item }) => item)).toEqual(['b1', 'a1', 'c1']);
  });
});

describe('highlightParts', () => {
  it('splits labels around matches', () => {
    expect(highlightParts('Sarenrae', [2, 3, 4])).toEqual([
      { text: 'Sa', mark: false }, { text: 'ren', mark: true }, { text: 'rae', mark: false },
    ]);
  });
  it('returns the whole label without indices', () => {
    expect(highlightParts('Sarenrae', [])).toEqual([{ text: 'Sarenrae', mark: false }]);
  });
});

describe('searching conditions and buffs', () => {
  const names = (query: string) => searchEffects(coreCatalog.conditions, query).map(({ name }) => name);
  it('"ac" finds the effects whose summary names AC, but not Shaken or Heroism', () => {
    const found = names('ac');
    for (const name of ['Haste', 'Shield of faith', 'Stunned', 'Pinned', 'Prone', 'Blinded', 'Flat-footed']) expect(found).toContain(name);
    expect(found).not.toContain('Shaken');
    expect(found).not.toContain('Heroism');
  });
  it('"bleed" lists Bleed first', () => {
    expect(names('bleed')[0]).toBe('Bleed');
  });
  it('keeps everything for an empty query and nothing for a stray one', () => {
    expect(names('')).toHaveLength(coreCatalog.conditions.length);
    expect(names('xyz')).toEqual([]);
  });
  it('name matches come before summary-word matches', () => {
    const found = names('haste');
    expect(found[0]).toBe('Haste');
  });
});
