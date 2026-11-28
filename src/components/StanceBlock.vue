<script setup lang="ts">
import { computed } from 'vue';
import { stanceViews, toggleStateIds } from '../engine/session';
import { useTable, type TableProps } from './useTable';
import { useTableUndo } from './useTableUndo';

const props = defineProps<TableProps>();
const { state } = useTable(props);
const { apply } = useTableUndo(props);
const views = computed(() => stanceViews(props.result.states).map((view) => ({
  ...view,
  text: props.catalog.features.find(({ state }) => state?.id === view.id)?.combatNote,
})));

function toggle(id: string) {
  const { active, note } = toggleStateIds([...props.result.states, ...props.result.stateChoices], props.choices.activeStates ?? [], id);
  apply({ session: state.value, activeStates: active }, note);
}
</script>

<template>
  <section v-if="views.length" class="stance-block" aria-label="Styles">
    <strong>Styles</strong>
    <p class="section-note">
      Swift action to enter a style.
      {{ views[0]?.stanceLimit === 2 ? 'Two styles at a time (Combat Style Master).' : 'One style at a time.' }}
    </p>
    <ul class="option-grid">
      <li v-for="view in views" :key="view.id">
        <button type="button" class="option-tile" :class="{ kept: view.active }" :aria-pressed="view.active" @click="toggle(view.id)">
          <span class="option-name">{{ view.name }}</span>
          <span v-if="view.text" class="option-text">{{ view.text }}</span>
        </button>
      </li>
    </ul>
  </section>
</template>
