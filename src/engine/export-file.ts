import type { CharacterRecord } from '../storage/character-storage';

const pad = (value: number) => String(value).padStart(2, '0');

/** `cauldron-<name>-<yyyy-mm-dd>.json` with the local date. */
export function exportFileName(name: string, date: Date): string {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'character';
  return `cauldron-${slug}-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.json`;
}

export function exportDocument(record: CharacterRecord, appVersion: string, now: Date) {
  return { format: 'cauldron-character', formatVersion: 1, exportedAt: now.toISOString(), appVersion, record };
}
