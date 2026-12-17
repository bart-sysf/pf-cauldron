<script setup lang="ts">
import { computed, ref } from 'vue';
import type { CombatOptionId } from '../engine/character';
import { endEncounter } from '../engine/session';
import SheetDialog from './SheetDialog.vue';
import { useTable, type TableProps } from './useTable';
import { useTableUndo } from './useTableUndo';

const props = defineProps<TableProps>();
const emit = defineEmits<{ close: [] }>();
const { state } = useTable(props);
const { apply } = useTableUndo(props);

const round = computed(() => state.value.encounter?.round ?? 0);
const optionName = (id: CombatOptionId) => props.catalog.combatOptions.find((option) => option.id === id)?.name;
const options = computed(() => (Object.entries(state.value.options ?? {}) as [CombatOptionId, 'turn' | 'kept'][]).filter(([id]) => optionName(id)));
const ending = computed(() => options.value.filter(([, mode]) => mode === 'turn').map(([id]) => optionName(id)!));
/** Timed states that last a number of rounds end with the encounter. */
const endingStates = computed(() => props.catalog.features.flatMap(({ state }) =>
  state?.duration && 'rounds' in state.duration && (props.choices.activeStates ?? []).includes(state.id) ? [state.name] : []));
const kept = computed(() => options.value.filter(([, mode]) => mode === 'kept').map(([id]) => optionName(id)!));
const paused = computed(() => Object.entries(state.value.rounds ?? {}).flatMap(([key, left]) => {
  if (key.startsWith('custom:')) {
    const custom = state.value.custom.find(({ id }) => id === key.slice(7));
    return custom ? [`${custom.label} (${left})`] : [];
  }
  if (key.startsWith('ongoing:')) return [];
  if (key.startsWith('state:')) {
    const name = props.catalog.features.find(({ state }) => state?.id === key.slice(6))?.state;
    return name && !name.duration || name && 'rounds' in name.duration! ? [] : name ? [`${name.name} (${left})`] : [];
  }
  const condition = props.catalog.conditions.find(({ id }) => id === key);
  return condition && state.value.effects.includes(key) ? [`${condition.name} (${left})`] : [];
}));
const flat = computed(() => state.value.effects.includes('flat-footed'));
const raging = computed(() => (props.choices.activeStates ?? []).includes('rage'));
const rageRounds = computed(() => (state.value.stateRounds?.rage ?? 0));
const endRage = ref(true);

function confirm() {
  const result = endEncounter(props.catalog, props.choices, raging.value && endRage.value ? { endState: 'rage' } : {});
  apply({ session: result.choices.session, activeStates: result.choices.activeStates ?? [], inventory: result.choices.inventory }, result.note);
  emit('close');
}
</script>

<template>
  <SheetDialog title="End encounter" label-id="end-encounter-title" @close="emit('close')">
    <div class="sheet-form">
      <ul class="change-list">
        <li>The round counter stops at round {{ round }}</li>
        <li v-if="ending.length">{{ ending.join(', ') }} {{ ending.length === 1 ? 'ends' : 'end' }}</li>
        <li v-if="endingStates.length">Ends: {{ endingStates.join(', ') }}</li>
        <li v-if="flat">Flat-footed ends</li>
        <li v-if="paused.length">Paused with rounds left: {{ paused.join(', ') }}</li>
        <li v-if="kept.length">Kept on: {{ kept.join(', ') }}. They stay on.</li>
      </ul>
      <label v-if="raging" class="check-row">
        <input v-model="endRage" type="checkbox" />
        <span>End rage. You'll be fatigued for {{ 2 * rageRounds }} rounds.</span>
      </label>
    </div>
    <template #footer>
      <button type="button" class="button button-primary" @click="confirm">End encounter</button>
      <button type="button" class="button button-secondary" @click="emit('close')">Cancel</button>
    </template>
  </SheetDialog>
</template>
