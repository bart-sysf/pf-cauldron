import type { Catalog } from '../catalog/types';
import type { CharacterChoices, evaluateCharacter } from './character';
import { isPreparedCaster } from './spell-preparation';

export interface Reminder { field: string; label: 'Spells' | 'Inventory'; message: string; target: 'spells' | 'shop' }

/** Things to do before playing that are not open actions: prepare spells and buy gear. */
export function readinessReminders(catalog: Catalog, choices: CharacterChoices, result: ReturnType<typeof evaluateCharacter>): Reminder[] {
  if (choices.creationStep !== null) return [];
  const casters = result.progression.classHistory.flatMap(({ id, name, casting }) => {
    const entry = catalog.classes.find((candidate) => candidate.id === id);
    if (!entry || !casting || casting.casterLevel < 1 || !isPreparedCaster(entry)) return [];
    const prepared = choices.spells?.classes[id]?.prepared ?? [];
    return prepared.some(({ slot }) => slot !== 'domain') ? [] : [{ id, name }];
  });
  const reminders: Reminder[] = casters.map(({ id, name }): Reminder => ({
    field: `ready:spells:${id}`, label: 'Spells', target: 'spells',
    message: casters.length >= 2 ? `Prepare your ${name} spells.` : 'Prepare your spells.',
  }));
  if ((choices.inventory?.entries ?? []).length === 0) {
    reminders.push({ field: 'ready:inventory', label: 'Inventory', message: 'Your inventory is empty. Buy gear in the Shop.', target: 'shop' });
  }
  return reminders;
}
