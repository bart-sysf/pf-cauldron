import { pointBuyBudgets, pointBuyCosts, rolledTotal, type AbilityRoll, type PointBuyBudget } from '../engine/ability-generation.ts';
import { abilities, alignments, characterSteps, type CharacterChoices } from '../engine/character.ts';
import type { AbilityId } from '../catalog/types.ts';

const SCHEMA_VERSION = 3;

export interface CharacterRecord {
  schemaVersion: 3;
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
function isBaseChoices(value: unknown): value is Record<string, unknown> {
  return object(value) && object(value.baseScores) && object(value.skillRanks)
    && typeof value.name === 'string' && typeof value.raceId === 'string' && typeof value.classId === 'string'
    && abilities.every((id) => object(value.baseScores)
      && (value.baseScores[id] === null || Number.isFinite(value.baseScores[id])))
    && Object.values(value.skillRanks).every((rank) => Number.isSafeInteger(rank) && (rank as number) >= 0);
}
function stringList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === 'string');
}
function isPreviousChoices(value: unknown): value is Record<string, unknown> {
  return isBaseChoices(value) && object(value.picks) && Object.values(value.picks).every(stringList);
}
function isGeneration(value: unknown): boolean {
  if (!object(value)) return false;
  if (value.method === 'manual') return true;
  if (value.method === 'point-buy') return pointBuyBudgets.includes(value.budget as PointBuyBudget);
  if (value.method !== 'roll' || !Array.isArray(value.rolls) || value.rolls.length !== 6 || !object(value.assignments)) return false;
  const ids = new Set<string>();
  for (const roll of value.rolls) {
    if (!object(roll) || typeof roll.id !== 'string' || !roll.id || ids.has(roll.id)
      || !Array.isArray(roll.dice) || roll.dice.length !== 4
      || !roll.dice.every((die) => Number.isInteger(die) && die >= 1 && die <= 6)
      || roll.total !== rolledTotal(roll.dice as AbilityRoll['dice'])) return false;
    ids.add(roll.id);
  }
  const used = new Set<string>();
  for (const id of abilities) {
    const assignment = value.assignments[id];
    if (assignment === null) continue;
    if (typeof assignment !== 'string' || !ids.has(assignment) || used.has(assignment)) return false;
    used.add(assignment);
  }
  return true;
}
function isChoices(value: unknown): value is CharacterChoices {
  if (!isPreviousChoices(value) || !alignments.some((alignment) => alignment === value.alignment)
    || !['hair', 'height', 'age', 'eyes', 'weight'].every((key) => typeof value[key] === 'string')
    || (value.creationStep !== null && !characterSteps.includes(value.creationStep as typeof characterSteps[number]))
    || !isGeneration(value.generation)) return false;
  const choices = value as unknown as CharacterChoices;
  if (choices.generation.method === 'roll') {
    const generation = choices.generation;
    return abilities.every((id) => choices.baseScores[id]
      === (generation.rolls.find((roll) => roll.id === generation.assignments[id])?.total ?? null));
  }
  if (choices.generation.method === 'point-buy') {
    return abilities.every((id) => {
      const score = choices.baseScores[id];
      return score !== null && Object.hasOwn(pointBuyCosts, score);
    });
  }
  return true;
}
function normalizePrevious(choices: Record<string, unknown>): CharacterChoices {
  return {
    ...choices, alignment: '', hair: '', height: '', age: '', eyes: '', weight: '',
    generation: { method: 'manual' }, creationStep: null,
  } as unknown as CharacterChoices;
}
function isPreviousRecord(value: unknown): value is RecordIdentity & { choices: Record<string, unknown> } {
  return isIdentity(value) && value.schemaVersion === 2 && isPreviousChoices(value.choices);
}
interface RecordIdentity {
  schemaVersion: number;
  id: string;
  rulesetVersion: string;
  sourceVersions: Record<string, string>;
}
function isIdentity(value: unknown): value is RecordIdentity & Record<string, unknown> {
  return object(value) && typeof value.id === 'string' && value.id.length > 0
    && typeof value.rulesetVersion === 'string' && stringMap(value.sourceVersions);
}
function isRecord(value: unknown): value is CharacterRecord {
  return isIdentity(value) && value.schemaVersion === SCHEMA_VERSION && isChoices(value.choices);
}
function sameSources(left: Record<string, string>, right: Record<string, string>): boolean {
  return Object.keys(left).length === Object.keys(right).length
    && Object.entries(left).every(([id, version]) => right[id] === version);
}
function isLegacyRecord(value: unknown): value is RecordIdentity & { choices: Record<string, unknown> } {
  return isIdentity(value) && value.schemaVersion === 1
    && value.rulesetVersion === 'pf1e:level-1:1' && sameSources(value.sourceVersions, { core: '1.0.0' })
    && isBaseChoices(value.choices)
    && (value.choices.racialAbility === '' || abilities.includes(value.choices.racialAbility as AbilityId))
    && ['', 'hp', 'skill'].includes(value.choices.favoredBonus as string)
    && stringMap(value.choices.feats) && stringList(value.choices.bonusLanguages);
}
function migrate(value: RecordIdentity & { choices: Record<string, unknown> }, sourceVersions: Record<string, string>): CharacterRecord {
  const { name, raceId, classId, baseScores, skillRanks, racialAbility, favoredBonus, feats, bonusLanguages } = value.choices;
  const picks: Record<string, string[]> = {
    'human-adjustment': racialAbility ? [`racial-${racialAbility}`] : [],
    'favored-benefit': favoredBonus ? [`favored-${favoredBonus}`] : [],
    'bonus-languages': bonusLanguages as string[],
  };
  for (const [slot, feat] of Object.entries(feats as Record<string, string>)) {
    let key = slot;
    // Preserve malformed/inactive legacy keys as visible unknown slots. Never
    // overwrite a standard pick or another original feat key while escaping.
    if (Object.hasOwn(picks, key)) {
      do { key = `legacy-feat:${key}`; } while (Object.hasOwn(feats as object, key) || Object.hasOwn(picks, key));
    }
    Object.defineProperty(picks, key, { value: feat ? [feat] : [], enumerable: true, writable: true, configurable: true });
  }
  return {
    schemaVersion: SCHEMA_VERSION, id: value.id, rulesetVersion: 'pf1e:level-1:2', sourceVersions: { ...sourceVersions },
    choices: normalizePrevious({ name, raceId, classId, baseScores, skillRanks, picks }),
  };
}
function message(error: unknown): string {
  return error instanceof Error ? error.message : 'Browser storage is unavailable.';
}

/** One local character. Inputs remain editable even when rules validation reports incomplete choices. */
export function createCharacterStorage(options: StorageOptions) {
  const sourceVersions = { ...options.sourceVersions };
  let queue: Promise<unknown> = Promise.resolve();
  let state: LoadResult | undefined;
  let observed: RecordIdentity | undefined;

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
      observed = undefined;
      if (value === undefined) return state = { status: 'empty' };
      if (isLegacyRecord(value) && options.rulesetVersion === 'pf1e:level-1:2'
        && sourceVersions.core === '1.0.0') {
        observed = structuredClone(value);
        return state = { status: 'restored', record: migrate(value, sourceVersions) };
      }
      if (isPreviousRecord(value) && value.rulesetVersion === options.rulesetVersion && sameSources(sourceVersions, value.sourceVersions)) {
        observed = structuredClone(value);
        return state = {status:'restored',record:{...value,schemaVersion:3,choices:normalizePrevious(value.choices)}};
      }
      if (!isRecord(value)) {
        return state = { status: 'recovery', reason: 'The saved character uses an unsupported format or is unreadable. It has been preserved. Start over only when you are ready to replace it.' };
      }
      if (value.rulesetVersion !== options.rulesetVersion || !sameSources(sourceVersions, value.sourceVersions)) {
        return state = { status: 'recovery', reason: 'The saved character uses different rules or source versions. It has been preserved. Start over only when you are ready to replace it.' };
      }
      observed = structuredClone(value);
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
              const sameCharacter = observed === undefined ? saved === undefined
                : (isRecord(saved) || isLegacyRecord(saved) || isPreviousRecord(saved)) && saved.id === observed.id
                  && saved.schemaVersion === observed.schemaVersion
                  && saved.rulesetVersion === observed.rulesetVersion
                  && sameSources(saved.sourceVersions, observed.sourceVersions);
              if (!sameCharacter) throw new Error('Another tab changed the saved character. Reload to resume it, or confirm starting over to replace it.');
            }
            store.put(record, 'current');
          } catch (error) {
            failure = error;
            tx.abort();
          }
        };
      });
      observed = structuredClone(record);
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
