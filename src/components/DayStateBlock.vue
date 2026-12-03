<script setup lang="ts">
import { computed } from 'vue';
import { dayStateBlocked, endState, startDayState, toggleStateIds } from '../engine/session';
import { useTable, type TableProps } from './useTable';
import { useTableUndo } from './useTableUndo';

const props = defineProps<TableProps>();
const { state } = useTable(props);
const { apply } = useTableUndo(props);
const allStates = computed(() => [...props.result.states, ...props.result.stateChoices]);
/** Encounter states without uses, such as studied combat, toggle here without spending anything. */
const freeEncounterState = (id: string) => {
  const state = props.catalog.features.find((feature) => feature.id === id)?.state;
  return Boolean(state?.encounter && !state.stance && !state.story);
};
const blocks = computed(() => props.result.features.flatMap((feature) => {
  const free = feature.usesPer === undefined && freeEncounterState(feature.id);
  if (!feature.state || (!free && (feature.usesPer !== 'day' || feature.usesMax === undefined))) return [];
  const view = props.result.states.find(({ id }) => id === feature.state?.id);
  if (!view) return [];
  const max = free ? undefined : feature.usesMax!;
  const left = max === undefined ? undefined : Math.max(0, max - (state.value.spentUses[feature.id] ?? 0));
  return [{
    id: feature.id, name: feature.name, view, max, left, free,
    blocked: view.active || free ? undefined : dayStateBlocked(props.catalog, props.choices, feature.id, props.result),
    choices: props.result.stateChoices.filter(({ parent }) => parent === view.id).map((choice) => ({
      ...choice, text: feature.values.find(({ label }) => label === choice.name)?.text,
    })),
  }];
}));

function toggle(block: typeof blocks.value[number], choiceId?: string) {
  if (block.blocked) return;
  if (block.free || (block.view.active && choiceId)) {
    const result = toggleStateIds(allStates.value, props.choices.activeStates ?? [], choiceId ?? block.view.id);
    if (result.note) apply({ session: state.value, activeStates: result.active }, result.note);
    return;
  }
  const result = block.view.active
    ? endState(props.catalog, props.choices, block.view.id)
    : startDayState(props.catalog, props.choices, block.id, props.result, allStates.value, choiceId);
  if (result.note) apply({ session: result.choices.session, activeStates: result.choices.activeStates ?? [] }, result.note);
}
</script>

<template>
  <section v-for="block in blocks" :key="block.id" class="day-state-block" :aria-label="block.name">
    <div class="rage-block" :class="{ on: block.view.active }">
      <div class="rage-text">
        <strong>{{ block.name }}</strong>
        <span v-if="block.free" class="section-note">Ends with the encounter</span>
        <span v-else class="section-note">{{ block.left }} of {{ block.max }} uses left today</span>
        <span v-if="block.blocked" class="section-note">{{ block.blocked }}</span>
      </div>
      <button type="button" class="switch" :aria-pressed="block.view.active" :disabled="Boolean(block.blocked)" @click="toggle(block)">
        {{ block.view.active ? block.view.name : block.name }}
      </button>
    </div>
    <p v-if="(block.view.choose ?? 0) > 1" class="section-note">Pick up to {{ block.view.choose }}</p>
    <ul v-if="block.choices.length" class="option-grid">
      <li v-for="choice in block.choices" :key="choice.id">
        <button type="button" class="option-tile" :class="{ kept: choice.active }" :aria-pressed="choice.active"
          :disabled="Boolean(block.blocked) || block.view.choose === 0" @click="toggle(block, choice.id)">
          <span class="option-name">{{ choice.name }}</span>
          <span v-if="choice.text" class="option-text">{{ choice.text }}</span>
        </button>
      </li>
    </ul>
  </section>
</template>
