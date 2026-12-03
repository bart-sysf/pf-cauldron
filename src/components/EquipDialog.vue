<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
import type { Catalog, Item } from '../catalog/types';
import type { Inventory, InventoryEntry } from '../engine/character';
import { customName } from '../engine/customization';
import { allowedGrips, isContainer, isWearable, slotOccupants, suggestedLocation, swapTarget, wornSlotFor, wornSlots, type EquipLocation } from '../engine/inventory';
import { wornLabels } from './useInventory';

const props = defineProps<{ catalog: Catalog; inventory: Inventory }>();
const emit = defineEmits<{ confirm: [key: string, location: EquipLocation] }>();

const dialog = ref<HTMLDialogElement>();
const target = ref<{ entry: InventoryEntry; item: Item }>();
const selected = ref('');
let opener: HTMLElement | undefined;

const gripNames = { main: 'Main hand', off: 'Off hand', 'two-handed': 'Two hands' } as const;
interface Choice { id: string; label: string; group: 'hands' | 'body'; location?: EquipLocation; contents: string; disabled: boolean; dot?: [number, number] }
// Dot positions on the body figure (viewBox 0 0 100 200).
const dots: Record<string, [number, number]> = {
  main: [90, 108], off: [10, 108], 'two-handed': [50, 126], armor: [50, 70], shield: [8, 80],
  head: [50, 8], headband: [50, 18], eyes: [50, 28], neck: [50, 42], shoulders: [26, 50], chest: [50, 58], body: [50, 84],
  belt: [50, 102], wrists: [18, 94], hands: [8, 122], ring: [92, 122], feet: [50, 188], other: [80, 160],
};
const name = (entries: InventoryEntry[]) => entries.length ? entries.map((entry) => customName(props.catalog, entry)).join(', ') : '—';
const choices = computed<Choice[]>(() => {
  const current = target.value;
  if (!current) return [];
  const { entry, item } = current;
  const equipped = props.inventory.entries.filter((candidate) => candidate.location === 'equipped');
  const holder = (predicate: (candidate: InventoryEntry, other: Item | undefined) => boolean) =>
    equipped.filter((candidate) => predicate(candidate, props.catalog.items.find(({ id }) => id === candidate.itemId)));
  const grips = item.type === 'weapon' ? allowedGrips(item) : [];
  const list: Choice[] = [];
  for (const grip of ['main', 'off', 'two-handed'] as const) {
    const using = holder((candidate, other) => other?.type === 'weapon' && (grip === 'two-handed' ? true : candidate.grip === grip || candidate.grip === 'two-handed'));
    list.push({
      id: grip, label: gripNames[grip], group: 'hands', location: { kind: 'grip', grip }, dot: dots[grip],
      contents: name(grip === 'two-handed' ? holder((candidate) => candidate.grip === 'two-handed') : using), disabled: !grips.includes(grip),
    });
  }
  list.push({
    id: 'armor', label: 'Armor', group: 'hands', location: { kind: 'armor' }, dot: dots.armor,
    contents: name(holder((_, other) => other?.type === 'armor')), disabled: item.type !== 'armor',
  }, {
    id: 'shield', label: 'Shield', group: 'hands', location: { kind: 'shield' }, dot: dots.shield,
    contents: name(holder((_, other) => other?.type === 'shield')), disabled: item.type !== 'shield',
  });
  for (const slot of wornSlots) {
    const occupants = slotOccupants(props.inventory, props.catalog, slot);
    const weaponSlot = wornSlotFor(item);
    const usable = item.type === 'wondrous' ? item.slot === slot : weaponSlot ? weaponSlot === slot : isWearable(item);
    list.push({
      id: slot, label: wornLabels[slot], group: 'body', dot: dots[slot], disabled: !usable,
      location: item.type === 'wondrous' ? (slot === 'other' ? undefined : { kind: 'slot', slot }) : { kind: 'wear', slot },
      contents: slot === 'ring' ? `${occupants.length} of 2` : name(occupants),
    });
  }
  void entry;
  return list;
});
const chosen = computed(() => choices.value.find(({ id }) => id === selected.value));
const swap = computed(() => chosen.value?.location && target.value
  ? swapTarget(chosen.value.location, props.inventory, props.catalog, target.value.entry.key) : undefined);
const title = computed(() => target.value ? `Equip ${customName(props.catalog, target.value.entry)}` : '');
const subline = computed(() => {
  const current = target.value;
  if (!current) return '';
  const { item } = current;
  if (item.type === 'wondrous') {
    const there = slotOccupants(props.inventory, props.catalog, item.slot).filter((entry) => entry.key !== current.entry.key);
    return `A ${wornLabels[item.slot].toLowerCase()} item.${there.length ? ` ${name(there)} ${there.length > 1 ? 'are' : 'is'} there now.` : ''}`;
  }
  if (item.type === 'weapon' && item.wornAttack) return `A weapon worn on the ${item.wornAttack}. It leaves both hands free.`;
  if (item.type === 'weapon') return 'A weapon. Choose which hand holds it.';
  if (item.type === 'armor' || item.type === 'shield') return `${item.type === 'armor' ? 'Armor' : 'A shield'} goes in one place.`;
  if (isContainer(item)) return 'A container.';
  return 'Gear you can wear in one place.';
});
const confirmLabel = computed(() => {
  const current = chosen.value;
  if (!current?.location) return 'Equip';
  if (swap.value) return `Swap with ${swap.value}`;
  const place = current.label;
  if (current.location.kind === 'grip') return `Wield in ${place}`;
  if (current.location.kind === 'slot' || current.location.kind === 'wear') return `Wear on ${place}`;
  return `Equip ${place.toLowerCase()}`;
});

function open(entry: InventoryEntry, item: Item, from?: Event) {
  target.value = { entry, item };
  opener = from?.currentTarget instanceof HTMLElement ? from.currentTarget : undefined;
  const suggestion = suggestedLocation(entry, item, props.inventory, props.catalog);
  const first = choices.value.find(({ location, disabled }) => !disabled && location && suggestion && sameLocation(location, suggestion))
    ?? choices.value.find(({ disabled }) => !disabled);
  selected.value = first?.id ?? '';
  dialog.value?.showModal();
  void nextTick(() => document.getElementById(`equip-choice-${selected.value}`)?.focus());
}
function sameLocation(a: EquipLocation, b: EquipLocation) {
  if (a.kind === 'grip' && b.kind === 'grip') return a.grip === b.grip;
  if ((a.kind === 'slot' || a.kind === 'wear') && (b.kind === 'slot' || b.kind === 'wear')) return a.slot === b.slot;
  return a.kind === b.kind;
}
function close() {
  dialog.value?.close();
}
function closed() {
  if (opener?.isConnected) opener.focus();
}
function confirm() {
  const current = chosen.value;
  if (!current?.location || !target.value) return;
  const key = target.value.entry.key;
  close();
  emit('confirm', key, current.location);
}
function move(event: KeyboardEvent, by: number) {
  event.preventDefault();
  const open = choices.value.filter(({ disabled }) => !disabled);
  const index = open.findIndex(({ id }) => id === selected.value);
  const next = open[(index + by + open.length) % open.length];
  if (!next) return;
  selected.value = next.id;
  void nextTick(() => document.getElementById(`equip-choice-${next.id}`)?.focus());
}
defineExpose({ open });
</script>

<template>
  <dialog ref="dialog" class="equip-dialog" aria-labelledby="equip-title" aria-describedby="equip-sub" @close="closed">
    <h2 id="equip-title">{{ title }}</h2>
    <p id="equip-sub" class="section-note">{{ subline }}</p>
    <div class="equip-body">
      <svg class="equip-figure" viewBox="0 0 100 200" aria-hidden="true" focusable="false">
        <g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="50" cy="22" r="13" />
          <path d="M50 35v10M30 46h40M30 46l-12 46M70 46l12 46M36 46v60h28V46M40 106l-4 78M60 106l4 78" />
        </g>
        <g>
          <circle v-for="choice in choices.filter((entry) => entry.dot)" :key="choice.id" :cx="choice.dot![0]" :cy="choice.dot![1]" r="3.2"
            class="equip-dot" :class="{ 'is-off': choice.disabled }" />
          <circle v-if="chosen?.dot" :cx="chosen.dot[0]" :cy="chosen.dot[1]" r="7" class="equip-ring" />
        </g>
      </svg>
      <div class="equip-choices" role="radiogroup" aria-labelledby="equip-title">
        <div v-for="choice in choices" :id="`equip-choice-${choice.id}`" :key="choice.id" role="radio" class="equip-choice"
          :class="{ 'is-selected': selected === choice.id }" :aria-checked="selected === choice.id"
          :aria-disabled="choice.disabled || undefined" :tabindex="selected === choice.id && !choice.disabled ? 0 : -1"
          @click="!choice.disabled && (selected = choice.id)"
          @keydown.down="move($event, 1)" @keydown.right="move($event, 1)" @keydown.up="move($event, -1)" @keydown.left="move($event, -1)"
          @keydown.space.prevent="!choice.disabled && (selected = choice.id)" @keydown.enter.prevent="!choice.disabled && (selected = choice.id)">
          <span class="equip-choice-name">{{ choice.label }}</span>
          <span class="equip-choice-has">{{ choice.contents }}</span>
        </div>
      </div>
    </div>
    <div class="actions">
      <button type="button" class="button button-secondary" @click="close">Cancel</button>
      <button type="button" class="button button-primary" :disabled="!chosen?.location || chosen.disabled" @click="confirm">{{ confirmLabel }}</button>
    </div>
  </dialog>
</template>
