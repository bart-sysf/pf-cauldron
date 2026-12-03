import type { EvaluatedChoiceSlot } from './choices';

export interface ChoiceTile {
  id: string;
  name: string;
  checked: boolean;
  pickIndex?: number;
  effective: boolean;
  automatic: boolean;
  disabled: boolean;
  reason?: string;
  unavailable: boolean;
}

export function choiceTiles(slot: EvaluatedChoiceSlot): ChoiceTile[] {
  const picks = new Map(slot.selected.map((pick) => [pick.id, pick]));
  const full = slot.allowed > 1 && slot.used >= slot.allowed;
  const tiles = slot.options.map((option): ChoiceTile => {
    const pick = picks.get(option.id);
    const checked = Boolean(pick);
    const automatic = Boolean(option.automatic);
    const blocked = !checked && Boolean(option.reason);
    const isFull = !checked && !blocked && full;
    return {
      id: option.id, name: option.name, checked, pickIndex: pick?.index, effective: pick?.effective ?? true,
      automatic, unavailable: blocked,
      disabled: automatic || blocked || isFull,
      reason: pick ? pick.reason : blocked ? option.reason
        : isFull ? `All ${slot.allowed} picks are used. Clear one first.` : undefined,
    };
  });
  const known = new Set(slot.options.map(({ id }) => id));
  for (const pick of slot.selected) {
    if (known.has(pick.id)) continue;
    tiles.push({
      id: pick.id, name: pick.name, checked: true, pickIndex: pick.index, effective: pick.effective,
      automatic: false, disabled: false, reason: pick.reason, unavailable: false,
    });
  }
  return tiles;
}

export const tileOptionLimit = 20;
/** True when a non-feat group should render as click-to-apply tiles. */
export function usesTiles(group: { id: string; slots: EvaluatedChoiceSlot[] }): boolean {
  if (group.id === 'class-features' || group.id === 'samsaran-shards-of-the-past') return true;
  if (!group.slots.length) return false;
  return group.slots.every((slot) => slot.poolKind !== 'feats' && slot.poolKind !== 'unavailable'
    && slot.options.length <= tileOptionLimit);
}
export function showsTileDetails(slot: EvaluatedChoiceSlot, optionId: string): boolean {
  return slot.poolKind === 'options' && (slot.options.find(({ id }) => id === optionId)?.detail.length ?? 0) > 0;
}
