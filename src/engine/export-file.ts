import type { CharacterRecord } from '../storage/character-storage';
import type { HomebrewSource } from './homebrew';

const pad = (value: number) => String(value).padStart(2, '0');

/** `cauldron-<name>-<yyyy-mm-dd>.json` with the local date. */
export function exportFileName(name: string, date: Date): string {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'character';
  return `cauldron-${slug}-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.json`;
}

export function exportDocument(record: CharacterRecord, appVersion: string, now: Date) {
  return { format: 'cauldron-character', formatVersion: 1, exportedAt: now.toISOString(), appVersion, record };
}

/** `cauldron-roster-<yyyy-mm-dd>.json` with the local date. */
export function rosterFileName(date: Date): string {
  return `cauldron-roster-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.json`;
}

export function rosterDocument(records: CharacterRecord[], appVersion: string, now: Date) {
  return { format: 'cauldron-roster', formatVersion: 1, exportedAt: now.toISOString(), appVersion, characters: records };
}

/** `cauldron-homebrew-<name>-<yyyy-mm-dd>.json` with the local date. */
export function homebrewFileName(name: string, date: Date): string {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'source';
  return `cauldron-homebrew-${slug}-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.json`;
}

export function homebrewDocument(source: HomebrewSource, appVersion: string, now: Date) {
  return { format: 'cauldron-homebrew', formatVersion: 1, exportedAt: now.toISOString(), appVersion, source };
}
