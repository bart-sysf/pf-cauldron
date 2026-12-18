import { reactive, watch } from 'vue';
import type { CharacterChoices } from '../engine/character';
import type { createCharacterStorage } from './character-storage';

type Storage = ReturnType<typeof createCharacterStorage>;
type SaveResult = Awaited<ReturnType<Storage['save']>>;

function snapshot(draft: CharacterChoices): CharacterChoices {
  const generation = draft.generation;
  return {
    ...draft,
    generation: generation.method === 'roll'
      ? {
          ...generation, assignments: { ...generation.assignments },
          rolls: generation.rolls.map((roll) => ({ ...roll, dice: [...roll.dice] as typeof roll.dice })),
        }
      : { ...generation },
    baseScores: { ...draft.baseScores },
    skillRanks: { ...draft.skillRanks },
    picks: Object.fromEntries(Object.entries(draft.picks).map(([id, picks]) => [id, [...picks]])),
    favoredClassIds: [...draft.favoredClassIds],
    ...(draft.activeStates ? { activeStates: [...draft.activeStates] } : {}),
    ...(draft.inventory ? { inventory: JSON.parse(JSON.stringify(draft.inventory)) as typeof draft.inventory } : {}),
    ...(draft.session ? { session: JSON.parse(JSON.stringify(draft.session)) as typeof draft.session } : {}),
    ...(draft.house ? { house: { ...draft.house } } : {}),
    ...(draft.favoriteSkills ? { favoriteSkills: [...draft.favoriteSkills] } : {}),
    ...(draft.ruleChoices ? { ruleChoices: Object.fromEntries(Object.entries(draft.ruleChoices).map(([id, values]) => [id, [...values]])) } : {}),
    ...(draft.inherentBonuses ? { inherentBonuses: draft.inherentBonuses.map((bonus) => ({ ...bonus })) } : {}),
    ...(draft.spells ? { spells: JSON.parse(JSON.stringify(draft.spells)) as typeof draft.spells } : {}),
    ...(draft.companion ? { companion: JSON.parse(JSON.stringify(draft.companion)) as typeof draft.companion } : {}),
    ...(draft.homebrew ? { homebrew: JSON.parse(JSON.stringify(draft.homebrew)) as typeof draft.homebrew } : {}),
    ...(draft.snapshots ? { snapshots: JSON.parse(JSON.stringify(draft.snapshots)) as typeof draft.snapshots } : {}),
    ...(draft.disabledSources ? { disabledSources: [...draft.disabledSources] } : {}),
    ...(draft.crafting ? { crafting: JSON.parse(JSON.stringify(draft.crafting)) as typeof draft.crafting } : {}),
    advancement: draft.advancement.map((entry) => ({
      ...entry, skillRanks: { ...entry.skillRanks },
      picks: Object.fromEntries(Object.entries(entry.picks).map(([id, picks]) => [id, [...picks]])),
      replacements: entry.replacements.map((replacement) => ({ ...replacement })),
    })),
  };
}

export function createDraftSession(storage: Storage, id: string, choices: CharacterChoices, revision: number | null) {
  const state = reactive({
    id, choices,
    revision,
    status: (revision === null ? 'unsaved' : 'saved') as 'unsaved' | 'saving' | 'saved' | 'conflict',
    message: '',
  });
  let queue = Promise.resolve();
  let sequence = 0;
  let publishing = false;
  let committing = false;

  function enqueue() {
    if (state.status === 'conflict' || publishing) return queue;
    const draft = snapshot(state.choices);
    const pending = ++sequence;
    state.status = 'saving';
    state.message = '';
    queue = queue.then(async () => {
      if (state.status === 'conflict') return;
      const result = await (state.revision === null
        ? storage.create(id, draft)
        : storage.save(id, state.revision, draft));
      if (result.ok) {
        state.revision = result.revision;
        if (pending === sequence) state.status = 'saved';
      } else if (result.reason === 'conflict' || pending === sequence) {
        state.status = result.reason === 'conflict' ? 'conflict' : 'unsaved';
        state.message = result.message;
      }
    });
    return queue;
  }

  async function commit(prepare: (current: CharacterChoices) => CharacterChoices | undefined): Promise<SaveResult> {
    if (committing) return { ok: false, reason: 'error', message: 'A save is already in progress.' };
    committing = true;
    try {
      await queue;
      if (state.status === 'conflict') return { ok: false, reason: 'conflict', message: state.message };
      if (state.revision === null || state.status !== 'saved') {
        return { ok: false, reason: 'error', message: 'Save the current character first.' };
      }
      const next = prepare(snapshot(state.choices));
      if (!next) return { ok: false, reason: 'error', message: 'Review the current level requirements before saving.' };
      const revision = state.revision;
      const draft = snapshot(next);
      state.status = 'saving';
      const write = storage.save(id, revision, draft);
      queue = write.then(() => undefined);
      const result = await write;
      if (result.ok) {
        publishing = true;
        state.choices = result.record.choices;
        state.revision = result.revision;
        state.status = 'saved';
        publishing = false;
      } else if (result.reason === 'conflict') {
        state.status = 'conflict';
        state.message = result.message;
      } else {
        // The detached level was never published. The existing character remains saved.
        state.status = 'saved';
      }
      return result;
    } finally {
      committing = false;
    }
  }

  const stop = watch(() => state.choices, enqueue, { deep: true, flush: 'sync' });
  return Object.assign(state, {
    flush: () => state.status === 'unsaved' ? enqueue() : queue,
    settled: () => queue,
    commit,
    stop,
  });
}

export type DraftSession = ReturnType<typeof createDraftSession>;
