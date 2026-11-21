import type { CharacterChoices } from '../engine/character.ts';
import type { AbilityId } from '../catalog/types.ts';

const SCHEMA_VERSION = 1;
const abilities: AbilityId[] = ['str', 'dex', 'con', 'int', 'wis', 'cha'];

export interface CharacterRecord {
  schemaVersion: 1;
  id: string;
  rulesetVersion: string;
  sourceVersions: Record<string, string>;
  choices: CharacterChoices;
}
export type LoadResult =
  | { status: 'empty' }
  | { status: 'restored'; record: CharacterRecord }
  | { status: 'recovery'; reason: string }
  | { status: 'error'; message: string };
export type SaveResult = { ok: true; record: CharacterRecord } | { ok: false; message: string };
export interface StorageOptions {
  rulesetVersion: string;
  sourceVersions: Record<string, string>;
  databaseName?: string;
  indexedDB?: IDBFactory;
}

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function stringMap(value: unknown): value is Record<string, string> {
  return object(value) && Object.values(value).every((entry) => typeof entry === 'string');
}
function isChoices(value: unknown): value is CharacterChoices {
  if (!object(value) || !object(value.baseScores) || !object(value.skillRanks)) return false;
  return typeof value.name === 'string' && typeof value.raceId === 'string' && typeof value.classId === 'string'
    && abilities.every((id) => value.baseScores && object(value.baseScores)
      && (value.baseScores[id] === null || Number.isFinite(value.baseScores[id])))
    && (value.racialAbility === '' || abilities.includes(value.racialAbility as AbilityId))
    && ['', 'hp', 'skill'].includes(value.favoredBonus as string)
    && Object.values(value.skillRanks).every((rank) => Number.isSafeInteger(rank) && (rank as number) >= 0)
    && stringMap(value.feats) && Array.isArray(value.bonusLanguages)
    && value.bonusLanguages.every((language) => typeof language === 'string');
}
function isRecord(value: unknown): value is CharacterRecord {
  return object(value) && value.schemaVersion === SCHEMA_VERSION && typeof value.id === 'string' && value.id.length > 0
    && typeof value.rulesetVersion === 'string' && stringMap(value.sourceVersions) && isChoices(value.choices);
}
function message(error: unknown): string {
  return error instanceof Error ? error.message : 'Browser storage is unavailable.';
}

/** One local character. Inputs remain editable even when rules validation reports incomplete choices. */
export function createCharacterStorage(options: StorageOptions) {
  const sourceVersions = { ...options.sourceVersions };
  let queue: Promise<unknown> = Promise.resolve();
  let state: LoadResult | undefined;

  function enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const result = queue.then(operation);
    queue = result.catch(() => undefined);
    return result;
  }
  async function open(): Promise<IDBDatabase> {
    const factory = options.indexedDB ?? globalThis.indexedDB;
    if (!factory) throw new Error('Browser storage is unavailable. Your current form is not saved.');
    return new Promise((resolve, reject) => {
      const request = factory.open(options.databaseName ?? 'featforge', 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains('characters')) request.result.createObjectStore('characters');
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('Unable to open browser storage.'));
      request.onblocked = () => reject(new Error('Browser storage is blocked by another open tab.'));
    });
  }
  async function read(): Promise<LoadResult> {
    let db: IDBDatabase | undefined;
    try {
      db = await open();
      const value = await new Promise<unknown>((resolve, reject) => {
        const tx = db!.transaction('characters', 'readonly');
        const request = tx.objectStore('characters').get('current');
        tx.oncomplete = () => resolve(request.result);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error ?? new Error('Storage read aborted.'));
      });
      if (value === undefined) return state = { status: 'empty' };
      if (!isRecord(value)) {
        return state = { status: 'recovery', reason: 'The saved character uses an unsupported format or is unreadable. It has been preserved. Start over only when you are ready to replace it.' };
      }
      const sameSources = Object.keys(sourceVersions).length === Object.keys(value.sourceVersions).length
        && Object.entries(sourceVersions).every(([id, version]) => value.sourceVersions[id] === version);
      if (value.rulesetVersion !== options.rulesetVersion || !sameSources) {
        return state = { status: 'recovery', reason: 'The saved character uses different rules or source versions. It has been preserved. Start over only when you are ready to replace it.' };
      }
      return state = { status: 'restored', record: value };
    } catch (error) {
      return state = { status: 'error', message: message(error) };
    } finally {
      db?.close();
    }
  }
  async function write(choices: CharacterChoices, replace: boolean): Promise<SaveResult> {
    let db: IDBDatabase | undefined;
    try {
      if (!isChoices(choices)) return { ok: false, message: 'The current choices cannot be saved because their format is invalid.' };
      // Retry a failed read rather than treating unavailable storage as an empty character.
      if (!state || state.status === 'error') await read();
      if (state?.status === 'error') return { ok: false, message: state.message };
      if (state?.status === 'recovery' && !replace) return { ok: false, message: state.reason };
      const record: CharacterRecord = {
        schemaVersion: SCHEMA_VERSION,
        id: !replace && state?.status === 'restored' ? state.record.id : globalThis.crypto.randomUUID(),
        rulesetVersion: options.rulesetVersion, sourceVersions: { ...sourceVersions }, choices,
      };
      db = await open();
      await new Promise<void>((resolve, reject) => {
        const tx = db!.transaction('characters', 'readwrite');
        const store = tx.objectStore('characters');
        let failure: unknown;
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(failure ?? tx.error);
        tx.onabort = () => reject(failure ?? tx.error ?? new Error('Storage write aborted.'));
        const current = store.get('current');
        current.onsuccess = () => {
          try {
            // Compare and write atomically: another tab may have created or replaced
            // the character since this instance loaded its editable choices.
            if (!replace) {
              const saved: unknown = current.result;
              const expectedId = state?.status === 'restored' ? state.record.id : undefined;
              const sameCharacter = expectedId === undefined ? saved === undefined
                : isRecord(saved) && saved.id === expectedId
                  && saved.rulesetVersion === options.rulesetVersion
                  && Object.keys(saved.sourceVersions).length === Object.keys(sourceVersions).length
                  && Object.entries(sourceVersions).every(([id, version]) => saved.sourceVersions[id] === version);
              if (!sameCharacter) throw new Error('Another tab changed the saved character. Reload to resume it, or confirm starting over to replace it.');
            }
            store.put(record, 'current');
          } catch (error) {
            failure = error;
            tx.abort();
          }
        };
      });
      state = { status: 'restored', record };
      return { ok: true, record: structuredClone(record) };
    } catch (error) {
      return { ok: false, message: `Your current form is not saved. ${message(error)}` };
    } finally {
      db?.close();
    }
  }
  function snapshotSave(choices: CharacterChoices, replace: boolean): Promise<SaveResult> {
    try {
      // Capture at submission time, before any queued asynchronous writes run.
      const snapshot = structuredClone(choices);
      return enqueue(() => write(snapshot, replace));
    } catch (error) {
      return Promise.resolve({ ok: false, message: `Your current form is not saved. ${message(error)}` });
    }
  }
  return {
    load: () => enqueue(read),
    save: (choices: CharacterChoices) => snapshotSave(choices, false),
    replace: (choices: CharacterChoices, confirmed: boolean): Promise<SaveResult> => confirmed
      ? snapshotSave(choices, true)
      : Promise.resolve({ ok: false, message: 'Confirm before replacing the saved character.' }),
  };
}
