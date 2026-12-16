import type { Catalog } from '../catalog/types';
import type { CharacterChoices, CharacterSnapshot } from './character';
import { classLevelRows } from './level-edit';

export const snapshotLimit = 5;
export const snapshotNameLimit = 60;

function copy<T>(value: T): T {
  // Draft choices can be Vue proxies, which structuredClone cannot copy.
  return JSON.parse(JSON.stringify(value));
}

export function defaultSnapshotName(choices: CharacterChoices): string {
  return `Level ${1 + choices.advancement.length}`;
}

/** The newest snapshot with this name, ignoring case and outer spaces: saving under it replaces it. */
export function snapshotNamed(snapshots: CharacterSnapshot[] | undefined, name: string): CharacterSnapshot | undefined {
  const wanted = name.trim().toLowerCase();
  return snapshots?.find((snapshot) => snapshot.name.toLowerCase() === wanted);
}

export function saveSnapshot(choices: CharacterChoices, name: string, id: string, savedAt: string): CharacterSnapshot[] | undefined {
  const { snapshots = [], homebrew: _homebrew, ...rest } = choices;
  const trimmed = name.trim();
  const replaced = snapshotNamed(snapshots, trimmed);
  if (!trimmed || trimmed.length > snapshotNameLimit || (!replaced && snapshots.length >= snapshotLimit)) return undefined;
  return [{ id, name: trimmed, savedAt, choices: copy(rest) }, ...copy(snapshots.filter((snapshot) => snapshot !== replaced))];
}

export function restoreSnapshot(
  choices: CharacterChoices, id: string, keep?: { name: string; id: string; savedAt: string },
): CharacterChoices | undefined {
  const snapshot = choices.snapshots?.find((entry) => entry.id === id);
  if (!snapshot) return undefined;
  const list = keep ? saveSnapshot(choices, keep.name, keep.id, keep.savedAt) : copy(choices.snapshots ?? []);
  if (!list) return undefined;
  return {
    ...copy(snapshot.choices),
    ...(choices.homebrew ? { homebrew: copy(choices.homebrew) } : {}),
    ...(list.length ? { snapshots: list } : {}),
  };
}

export function deleteSnapshot(choices: CharacterChoices, id: string): CharacterSnapshot[] | undefined {
  const list = choices.snapshots?.filter((entry) => entry.id !== id);
  return list?.length ? copy(list) : undefined;
}

export function snapshotSummary(catalog: Catalog, snapshot: CharacterSnapshot): string {
  const classes = classLevelRows(catalog, snapshot.choices).map(({ name, level }) => `${name} ${level}`).join(' / ');
  return [defaultSnapshotName(snapshot.choices), classes].filter(Boolean).join(' · ');
}
