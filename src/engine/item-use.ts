import { abilityNames, type Catalog, type Item } from '../catalog/types';
import { emptySession, type CharacterChoices, type InventoryEntry, type TableSession } from './character';
import { use, type Ids, type Outcome } from './inventory';
import { setRounds, toggleEffect } from './session';
import { buffForSpell } from './spell-casting';

type TableItemUse = Outcome<
  | { session?: never; effectName?: never; inherentBonuses?: never }
  | { session: TableSession; effectName: string; inherentBonuses?: never }
  | { session?: never; inherentBonuses: NonNullable<CharacterChoices['inherentBonuses']>; effectName: string }
>;

function effectForItem(catalog: Catalog, item: Item, entry: InventoryEntry) {
  const onUse = item.onUse;
  if (onUse) {
    const condition = catalog.conditions.find(({ id }) => id === onUse.condition);
    if (condition) return { condition, rounds: onUse.rounds };
  }
  if (item.type !== 'spell-item' || item.form !== 'potion' || entry.cursed) return;
  const { spellId, casterLevel } = entry;
  if (!spellId || casterLevel === undefined || !Number.isInteger(casterLevel) || casterLevel < 1 || casterLevel > 20) return;
  if (!catalog.spells.some(({ id, potion }) => id === spellId && potion)) return;
  const buff = buffForSpell(catalog, spellId, casterLevel);
  const condition = catalog.conditions.find(({ id }) => id === buff?.conditionId);
  if (condition?.category === 'buff') return { condition, rounds: buff?.rounds };
}

/** Spends the item and prepares any supported effect for the same character update. */
export function useTableItem(catalog: Catalog, choices: CharacterChoices, key: string, ids: Ids): TableItemUse {
  const inventory = choices.inventory;
  if (!inventory) return { ok: false, message: 'That item is no longer in your inventory.' };
  const entry = inventory.entries.find((candidate) => candidate.key === key);
  const item = entry && catalog.items.find(({ id }) => id === entry.itemId);
  const spent = use(inventory, catalog, key, ids);
  if (!spent.ok || !entry || !item) return spent;

  if (item.type === 'gear' && item.inherent) {
    const { ability, value } = item.inherent;
    const log = spent.inventory.log.slice();
    log[log.length - 1] = { ...log[log.length - 1], tableEffect: true };
    return {
      ok: true, inventory: { ...spent.inventory, log }, inherentBonuses: [...choices.inherentBonuses ?? [], { itemId: item.id, ability, value }],
      effectName: `+${value} inherent ${abilityNames[ability]}`,
    };
  }
  const effect = effectForItem(catalog, item, entry);
  if (!effect) return spent;
  const { condition: { id, name }, rounds } = effect;
  const before = choices.session ?? emptySession();
  let session = before.effects.includes(id) ? before : toggleEffect(catalog, before, id);
  if (choices.trackTurns !== false && rounds !== undefined) {
    session = setRounds(session, id, Math.max(rounds, session.rounds?.[id] ?? 0));
  }

  const log = spent.inventory.log.slice();
  log[log.length - 1] = { ...log[log.length - 1], tableEffect: true };
  return { ok: true, inventory: { ...spent.inventory, log }, session, effectName: name };
}
