<script setup lang="ts">
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome';
import { computed } from 'vue';
import { icons } from '../icons';
import type { EquipLocation } from '../engine/inventory';
import { wornLabels } from './useInventory';

const props = defineProps<{
  name: string;
  /** The one-click location, or undefined when the player has to choose. */
  location?: EquipLocation;
  /** Display name of what the click moves back to Carried. */
  swap?: string;
}>();
const emit = defineEmits<{ equip: []; elsewhere: [event: Event] }>();

const gripLabels = { main: 'Main hand', off: 'Off hand', 'two-handed': 'Two hands' } as const;
const label = computed(() => {
  const location = props.location;
  if (!location) return 'Equip…';
  if (location.kind === 'grip') return props.swap ? `Swap: ${gripLabels[location.grip]}` : `Wield: ${gripLabels[location.grip]}`;
  if (location.kind === 'slot' || location.kind === 'wear') {
    const place = wornLabels[location.slot];
    return props.swap ? `Swap on ${place}` : `Wear on ${place}`;
  }
  return props.swap ? 'Swap' : 'Equip';
});
</script>

<template>
  <span class="split-button">
    <button v-if="!location" type="button" class="button button-secondary" aria-haspopup="dialog" :aria-label="`Equip ${name} elsewhere`"
      @click="emit('elsewhere', $event)">Equip…</button>
    <template v-else>
      <button type="button" class="button button-secondary split-main" :aria-label="`${label}: ${name}`" @click="emit('equip')">{{ label }}</button>
      <button type="button" class="button button-secondary split-arrow" aria-label="Elsewhere…" aria-haspopup="dialog"
        @click="emit('elsewhere', $event)"><FontAwesomeIcon :icon="icons.chevronDown" /></button>
    </template>
  </span>
</template>
