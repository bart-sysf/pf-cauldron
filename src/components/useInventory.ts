import { computed, ref, type Ref } from 'vue';
import type { CharacterCatalog } from '../catalog/character-catalog';
import type { Catalog, Item, Wondrous } from '../catalog/types';
import type { CharacterChoices, evaluateCharacter, InventoryEntry } from '../engine/character';
import { formatCoins, parseCoins } from '../engine/coins';
import { customName, customPrice, isBasicAmmo, entryWeight as customWeight } from '../engine/customization';
import {
  adjustGold, gunsmithUpgradeKey, removeEntry, rollStartingGold, setAllowDebt, setSellPercent, startInventory, startingGold, startingGoldPending, startingWealthAdjustment, undoLast, wealthByLevel,
  type Ids, type Outcome, type WornSlot,
} from '../engine/inventory';
import { choicesWielder, counterNotes, reconcileActivations } from '../engine/activation';
import { isEntryProficient } from '../engine/proficiency';
import type { DraftSession } from '../storage/draft-session';
import { flash } from './useFlash';

export interface InventoryProps {
  catalog: Catalog;
  choices: CharacterChoices;
  result: ReturnType<typeof evaluateCharacter>;
  session: DraftSession;
}

export const slotNames: Record<Wondrous['slot'], string> = {
  belt: 'Belt', body: 'Body', chest: 'Chest', eyes: 'Eyes', feet: 'Feet', hands: 'Hands', head: 'Head', headband: 'Headband',
  neck: 'Neck', ring: 'Ring', shoulders: 'Shoulders', wrists: 'Wrists',
};
/** Where mundane gear can be worn, in display order. */
export const wornLabels: Record<WornSlot, string> = {
  head: 'Head', headband: 'Headband', eyes: 'Eyes', neck: 'Neck', shoulders: 'Shoulders', body: 'Body', chest: 'Chest',
  belt: 'Belt', wrists: 'Wrists', hands: 'Hands', ring: 'Ring', feet: 'Feet', other: 'Other',
};

/** Loot is page state, shared by the shop and the inventory for the session; it is never saved. */
const looting = ref(false);

export function ids(): Ids {
  return { key: crypto.randomUUID(), id: crypto.randomUUID(), at: new Date().toISOString() };
}

/** State and actions both pages share. `inventory.ts` stays the only place that changes the inventory. */
export function useInventory(props: InventoryProps) {
  const inventory = computed(() => props.choices.inventory);
  const size = computed(() => props.result.stats.size);
  const error = ref('');
  const goldText = ref('');
  const goldError = ref('');
  const startText = ref('');
  const startError = ref('');
  const characterName = computed(() => props.choices.name.trim() || 'Unnamed character');
  const catalogItem = (id: string): Item | undefined => props.catalog.items.find((item) => item.id === id);

  /** Saves a successful outcome and flashes `message`; a failure shows inline. */
  function commit(outcome: Outcome<object>, message = '') {
    error.value = '';
    if (props.session.status === 'conflict') return false;
    if (!outcome.ok) {
      error.value = outcome.message;
      return false;
    }
    props.session.choices.inventory = outcome.inventory;
    // Moving, selling or removing an item ends the effects that depend on where it was.
    const reconciled = reconcileActivations(props.catalog, props.session.choices);
    if (reconciled !== props.session.choices) props.session.choices.session = reconciled.session;
    void props.session.flush();
    if (message) flash(message);
    return true;
  }
  /** Commits and flashes the new log entry's label with an Undo bound to that transaction. */
  function commitWithUndo(outcome: Outcome<object>, message?: string) {
    const entry = outcome.ok ? outcome.inventory.log.at(-1) : undefined;
    if (!commit(outcome) || !entry) return false;
    flash(message ?? entry.label, { label: 'Undo', run: () => undoTransaction(entry.id) });
    return true;
  }
  function undoTransaction(id: string) {
    const latest = inventory.value?.log.findLast((entry) => !entry.undone);
    if (!inventory.value || !latest || latest.id !== id) {
      flash('That change can no longer be undone.');
      return;
    }
    commit(undoLast(inventory.value, props.catalog), `Undid: ${latest.label}`);
  }

  const needsStartingGold = computed(() => startingGoldPending(inventory.value));
  const starting = computed(() => {
    const base = startingGold(props.catalog, props.choices.classId);
    const adjustment = startingWealthAdjustment(props.result.progression.owned);
    const averageCp = adjustment.fixedCp ?? base?.averageCp;
    if (averageCp === undefined) return;
    return { ...adjustment, dice: base?.dice, averageCp: averageCp + adjustment.bonusCp };
  });
  const begin = (cp: number, label: string) => commit(startInventory(cp, label, ids(), inventory.value));
  function beginStartingGold(cp: number, sources: string[]) {
    const label = sources.length ? ` (${sources.join(', ')})` : '';
    begin(cp, `Starting gold: ${formatCoins(cp)}${label}`);
  }
  function takeAverage() {
    if (starting.value) beginStartingGold(starting.value.averageCp, starting.value.sources);
  }
  function rollGold() {
    if (!starting.value) return;
    const { fixedCp, dice, bonusCp, sources } = starting.value;
    const rolledCp = fixedCp ?? (dice === undefined ? undefined : rollStartingGold(dice));
    if (rolledCp !== undefined) beginStartingGold(rolledCp + bonusCp, sources);
  }
  function enterStart() {
    const parsed = parseCoins(startText.value);
    startError.value = '';
    if (!parsed.ok) startError.value = parsed.message;
    else if (parsed.cp < 0) startError.value = 'Starting gold cannot be negative.';
    else begin(parsed.cp, `Starting gold: ${formatCoins(parsed.cp)}`);
  }
  function applyGold() {
    goldError.value = '';
    const parsed = parseCoins(goldText.value);
    if (!parsed.ok) {
      goldError.value = parsed.message;
      return;
    }
    if (!inventory.value) return;
    const outcome = adjustGold(inventory.value, parsed.cp, ids());
    if (!outcome.ok) goldError.value = outcome.message;
    else if (commit(outcome)) goldText.value = '';
  }

  const balance = computed(() => inventory.value?.coins ?? 0);
  const debt = computed(() => Boolean(inventory.value?.allowDebt));
  const sellPercent = computed(() => inventory.value?.sellPercent ?? 50);
  const sellMode = computed<'half' | 'full' | 'custom'>(() => sellPercent.value === 50 ? 'half' : sellPercent.value === 100 ? 'full' : 'custom');
  function toggleDebt(on: boolean) {
    if (inventory.value) commit(setAllowDebt(inventory.value, on));
  }
  function chooseSell(mode: 'half' | 'full' | 'custom', custom?: number) {
    if (!inventory.value) return;
    commit(setSellPercent(inventory.value, mode === 'half' ? 50 : mode === 'full' ? 100 : custom ?? (sellPercent.value === 50 || sellPercent.value === 100 ? 75 : sellPercent.value)));
  }

  const rows = computed(() => (inventory.value?.entries ?? []).flatMap((entry) => {
    const item = catalogItem(entry.itemId);
    return item ? [{ entry, item }] : [];
  }));
  /** Entries whose item is not in this character's catalog: a turned-off source or a deleted homebrew entry. */
  const unavailable = computed(() => (inventory.value?.entries ?? []).filter((entry) => !catalogItem(entry.itemId)).map((entry) => {
    const off = (props.catalog as Partial<CharacterCatalog>).turnedOff?.[`items:${entry.itemId}`];
    return { entry, name: off?.name ?? 'Removed item', source: off?.source };
  }));
  function removeUnavailable(key: string, name: string) {
    if (!inventory.value || key === gunsmithUpgradeKey(props.choices.crafting)) return;
    const { id, at } = ids();
    commitWithUndo({ ok: true, inventory: removeEntry(inventory.value, key, name, at, id) });
  }
  const entryWeight = (entry: InventoryEntry) => Math.round(customWeight(props.catalog, entry) * entry.quantity * 100) / 100;
  const entryValue = (entry: InventoryEntry) => customPrice(props.catalog, entry) * entry.quantity;
  const salePrice = (entry: InventoryEntry) => {
    const item = catalogItem(entry.itemId);
    if (props.choices.house?.freeAmmo && item && isBasicAmmo(entry, item)) return 0;
    const percent = item?.tradeGood ? 100 : sellPercent.value;
    return Math.floor(customPrice(props.catalog, entry) * entry.quantity * percent / 100);
  };
  const displayName = (entry: InventoryEntry) =>
    `${customName(props.catalog, entry)}${entry.strengthRating ? ` (rating ${entry.strengthRating})` : ''}${entry.size !== size.value ? ` (${entry.size})` : ''}`;
  const activationNotes = (entry: InventoryEntry) => counterNotes(props.catalog, entry, choicesWielder(props.choices));
  const abilityNotes = (entry: InventoryEntry) => [...new Set([...(entry.abilities ?? []), ...(entry.second?.abilities ?? [])])].flatMap((id) => {
    const ability = props.catalog.itemAbilities.find((candidate) => candidate.id === id);
    const choice = entry.choices?.[id];
    return ability ? [`${ability.name}${choice ? ` (${choice})` : ''}: ${ability.note.replace('{type}', choice ?? 'the chosen type')}`] : [];
  });

  const wealth = computed(() => balance.value + rows.value.reduce((sum, { entry }) => sum + entryValue(entry), 0));
  const wealthReference = computed(() => {
    const level = props.result.totalLevel;
    if (level <= 1) return '';
    return `Wealth by level for level ${level}: ${formatCoins(wealthByLevel(level))}`;
  });

  const log = computed(() => [...(inventory.value?.log ?? [])].reverse());
  const undoable = computed(() => inventory.value?.log.findLast((entry) => !entry.undone)?.id);
  function undo() {
    const latest = inventory.value?.log.findLast((entry) => !entry.undone);
    if (latest) undoTransaction(latest.id);
  }
  const proficiency = computed(() => ({ raceId: props.choices.raceId, proficiencies: props.result.proficiencies }));
  function notProficient(item: Item, entry?: { amentum?: boolean; modification?: string }) {
    // A javelin wound with an amentum needs martial weapon proficiency.
    if (item.type === 'weapon' && entry?.amentum && item.id === 'javelin') return !props.result.proficiencies.has('martial-weapons');
    if (item.type === 'weapon') return !isEntryProficient(props.catalog, item, entry ?? {}, proficiency.value);
    if (item.type === 'armor' || item.type === 'shield') return !props.result.proficiencies.has(item.proficiency);
    return false;
  }
  const when = (at: string) => new Date(at).toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' });
  const amount = (cp: number) => cp === 0 ? '' : cp > 0 ? `+${formatCoins(cp)}` : formatCoins(cp);
  const load = computed(() => props.result.equipment.load);
  const loadText = computed(() => load.value.category === 'over'
    ? `Over the heavy load limit (${load.value.limit} lb)`
    : `${load.value.category[0].toUpperCase()}${load.value.category.slice(1)} · ${load.value.weight} of ${load.value.limit} lb`);

  return {
    inventory, size, looting: looting as Ref<boolean>, error, goldText, goldError, startText, startError, characterName,
    catalogItem, commit, commitWithUndo, undoTransaction, notProficient, starting, needsStartingGold, takeAverage, rollGold, enterStart, applyGold, balance, debt, sellPercent, sellMode, toggleDebt,
    chooseSell, rows, unavailable, removeUnavailable, entryWeight, entryValue, salePrice, displayName, abilityNotes, activationNotes, wealth, wealthReference, log, undoable,
    undo, when, amount, load, loadText,
  };
}
