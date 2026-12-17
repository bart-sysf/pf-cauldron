import { computed } from 'vue';
import type { CharacterChoices } from '../engine/character';
import { reconcileActivations } from '../engine/activation';
import { dismiss, flash } from './useFlash';
import type { TableProps } from './useTable';

type Undoable = Pick<CharacterChoices, 'session' | 'activeStates' | 'inventory' | 'spells' | 'trackTurns' | 'crafting' | 'companion' | 'inherentBonuses'>;
const keys = ['session', 'activeStates', 'inventory', 'spells', 'trackTurns', 'crafting', 'companion', 'inherentBonuses'] as const;

// One step of undo for the whole table: starting a turn, casting, drawing or an HP change. A newer change replaces it.
let lastFlash: number | undefined;

/** Drops the pending Undo, because a newer change would make it rewind more than it should. */
export function forgetUndo() {
  if (lastFlash !== undefined) dismiss(lastFlash);
  lastFlash = undefined;
}

/** Applies a change to the character and flashes `message` with an Undo that puts everything back the way it was. */
export function useTableUndo(props: TableProps) {
  const locked = computed(() => props.session.status === 'conflict');
  const snapshot = (): Partial<Undoable> => JSON.parse(JSON.stringify(Object.fromEntries(keys.map((key) => [key, props.session.choices[key]]))));
  function put(values: Partial<Undoable>) {
    const choices = { ...props.session.choices, ...values };
    for (const key of keys) if (values[key] === undefined) delete choices[key];
    // The draft saves on each change, so publish the entire update together.
    props.session.choices = choices;
    void props.session.flush();
  }
  function apply(next: Partial<Undoable>, message: string, undoable = true) {
    if (locked.value) return;
    const before = snapshot();
    const after = { ...before, ...JSON.parse(JSON.stringify(next)) } as Partial<Undoable>;
    // JSON drops undefined values, so a key set to undefined is removed explicitly.
    for (const key of keys) if (key in next && next[key] === undefined) delete after[key];
    // A change to the inventory ends effects that depended on where an item was.
    const reconciled = reconcileActivations(props.catalog, { ...props.session.choices, ...after } as CharacterChoices);
    if (reconciled.session !== ({ ...props.session.choices, ...after } as CharacterChoices).session) {
      if (reconciled.session) after.session = reconciled.session; else delete after.session;
    }
    put(after);
    forgetUndo();
    const draft = props.session;
    const applied = draft.choices;
    const afterChoices = JSON.stringify(applied);
    const undo = () => {
      if (props.session !== draft || locked.value || draft.choices !== applied || JSON.stringify(applied) !== afterChoices) {
        flash('That change can no longer be undone.');
        return;
      }
      put(before);
    };
    lastFlash = message ? flash(message, undoable ? { label: 'Undo', run: undo } : undefined) : undefined;
  }
  return { apply };
}
