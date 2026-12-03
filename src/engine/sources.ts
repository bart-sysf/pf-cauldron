import type { Manifest } from '../catalog/types';
import type { HomebrewSource } from './homebrew';

export const sourceGroups = [
  { id: 'rulebook', label: 'Rulebooks' },
  { id: 'campaign-setting', label: 'Campaign Setting' },
  { id: 'player-companion', label: 'Player Companion' },
  { id: 'adventure-path', label: 'Adventure Path' },
] as const;

export interface SourceRow { id: string; name: string; on: boolean; homebrew: boolean }
export interface SourceGroup { id: string; label: string; rows: SourceRow[]; on: number; total: number }

/** Core is always on. Filtering changes visible rows while counts cover the full group. */
export function groupSources(
  manifests: Manifest[], homebrew: HomebrewSource[], disabled: ReadonlySet<string>, filter: string,
): SourceGroup[] {
  const query = filter.trim().toLowerCase();
  const group = (id: string, label: string, rows: SourceRow[]): SourceGroup => ({
    id, label,
    on: rows.filter((row) => row.on).length,
    total: rows.length,
    rows: rows.filter(({ name }) => name.toLowerCase().includes(query)).sort((a, b) => a.name.localeCompare(b.name)),
  });
  const bundled = sourceGroups.map(({ id, label }) => group(id, label, manifests
    .filter((manifest) => manifest.category === id && manifest.id !== 'core')
    .map(({ id, book, name }) => ({ id, name: book ?? name, on: !disabled.has(id), homebrew: false }))));
  return [
    ...bundled.filter(({ rows }) => rows.length > 0),
    group('homebrew', 'Homebrew', homebrew.map(({ id, name }) => ({ id, name, on: !disabled.has(id), homebrew: true }))),
  ];
}
