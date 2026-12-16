import { expect, it } from 'vitest';
import { coreCatalog } from '../src/catalog/core';
import type { HomebrewSource } from '../src/engine/homebrew';

const manifests = coreCatalog.manifests;
const disabled = new Set(['carrion-crown', 'uw']);
const source = { id: 'hb-one', name: 'Temple of Sarenrae', entries: [], updatedAt: '2026-12-01T00:00:00Z' } satisfies HomebrewSource;

// Keep the missing implementation inside the named test's assertion on the baseline.
const modules = import.meta.glob<typeof import('../src/engine/sources')>('../src/engine/sources.ts', { eager: true });
function getGroupSources() {
  const groupSources = modules['../src/engine/sources.ts']?.groupSources;
  expect(groupSources).toBeTypeOf('function');
  return groupSources!;
}

it('groups bundled sources by category', () => {
  const groupSources = getGroupSources();
  const groups = groupSources(manifests, [], disabled, '');
  const [rulebooks, campaignSetting, companion, adventurePath, homebrew] = groups;
  expect(groups.map(({ id }) => id)).toEqual(['rulebook', 'campaign-setting', 'player-companion', 'adventure-path', 'homebrew']);
  expect(campaignSetting).toMatchObject({ label: 'Campaign Setting', on: 1, total: 1, rows: [{ id: 'inner-sea-gods' }] });
  expect(rulebooks).toMatchObject({ label: 'Rulebooks', on: 11, total: 12 });
  expect(rulebooks.rows.map(({ id, on }) => [id, on])).toEqual([
    ['acg', true], ['apg', true], ['arg', true], ['bestiary', true], ['bestiary-2', true], ['bestiary-6', true], ['uca', true], ['uc', true], ['ue', true], ['ui', true], ['um', true], ['uw', false],
  ]);
  expect(companion).toMatchObject({
    label: 'Player Companion', on: 5, total: 5,
    rows: [{ id: 'adventurers-armory' }, { id: 'adventurers-armory-2' }, { id: 'arcane-anthology' }, { id: 'divine-anthology' }, { id: 'dungeoneers-handbook' }],
  });
  expect(adventurePath).toMatchObject({ label: 'Adventure Path', on: 0, total: 1, rows: [{ id: 'carrion-crown' }] });
  expect(homebrew).toEqual({ id: 'homebrew', label: 'Homebrew', on: 0, total: 0, rows: [] });
});

it('filters titles case-insensitively and keeps full-group counts', () => {
  const groupSources = getGroupSources();
  expect(groupSources(manifests, [], disabled, 'Ultimate C')).toMatchObject([
    { id: 'rulebook', on: 11, total: 12, rows: [{ id: 'uca' }, { id: 'uc' }] },
    { id: 'homebrew', rows: [] },
  ]);
});

it('filters homebrew by source name and keeps an empty Homebrew group', () => {
  const groupSources = getGroupSources();
  expect(groupSources(manifests, [source], disabled, 'sarenrae')).toMatchObject([
    { id: 'homebrew', on: 1, total: 1, rows: [{ id: source.id, name: source.name, on: true, homebrew: true }] },
  ]);
  expect(groupSources(manifests, [source], disabled, 'zzz')).toMatchObject([
    { id: 'homebrew', on: 1, total: 1, rows: [] },
  ]);
});
