import { useTableItem } from '../engine/item-use';
import { ids, useInventory } from './useInventory';
import type { TableProps } from './useTable';
import { useTableUndo } from './useTableUndo';

export function useTableConsumable(props: TableProps) {
  const { commitWithUndo, error } = useInventory(props);
  const { apply } = useTableUndo(props);

  function useOne(key: string) {
    if (props.session.status === 'conflict') return;
    const outcome = useTableItem(props.catalog, props.session.choices, key, ids());
    if (outcome.ok && outcome.inherentBonuses) {
      error.value = '';
      const itemId = props.session.choices.inventory?.entries.find((entry) => entry.key === key)?.itemId;
      const name = props.catalog.items.find(({ id }) => id === itemId)?.name ?? 'Book';
      apply({ inventory: outcome.inventory, inherentBonuses: outcome.inherentBonuses }, `${name} read · ${outcome.effectName}`);
      return;
    }
    if (!outcome.ok || !outcome.session) {
      commitWithUndo(outcome);
      return;
    }
    error.value = '';
    const used = outcome.inventory.log.at(-1)!;
    apply({ inventory: outcome.inventory, session: outcome.session }, `${used.label} · ${outcome.effectName} active`);
  }

  return { error, useOne };
}
