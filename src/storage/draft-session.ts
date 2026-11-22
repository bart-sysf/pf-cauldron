import { reactive, watch } from 'vue';
import type { CharacterChoices } from '../engine/character';
import type { PendingRanks } from '../engine/skill-allocation';
import type { createCharacterStorage } from './character-storage';

type Storage = ReturnType<typeof createCharacterStorage>;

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
  };
}

export function createDraftSession(storage: Storage, id: string, choices: CharacterChoices, revision: number | null) {
  const state = reactive({
    id, choices,
    revision,
    status: (revision === null ? 'unsaved' : 'saved') as 'unsaved' | 'saving' | 'saved' | 'conflict',
    message: '',
    pendingRanks: {} as PendingRanks,
    skillMessage: '',
  });
  let queue = Promise.resolve();
  let sequence = 0;

  function enqueue() {
    if (state.status === 'conflict') return queue;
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

  const stop = watch(() => state.choices, enqueue, { deep: true, flush: 'sync' });
  return Object.assign(state, {
    flush: () => state.status === 'unsaved' ? enqueue() : queue,
    settled: () => queue,
    stop,
  });
}

export type DraftSession = ReturnType<typeof createDraftSession>;
