<script setup lang="ts">
import { computed, ref } from 'vue';
import { startEncounter, startTurn } from '../engine/session';
import EndEncounterSheet from './EndEncounterSheet.vue';
import { signed, useTable, type TableProps } from './useTable';
import { useTableUndo } from './useTableUndo';

const props = defineProps<TableProps>();
const { state } = useTable(props);
const { apply } = useTableUndo(props);
const encounter = computed(() => state.value.encounter);
const initiative = computed(() => `Initiative ${signed(props.result.stats.initiative)}`);
const ending = ref(false);

function begin() {
  const uncanny = props.result.progression.uncannyDodge;
  apply({ session: startEncounter(state.value, Boolean(props.result.progression.grit)) },
    `Round 1 · Flat-footed until your turn${uncanny ? ' (uncanny dodge keeps your Dex)' : ''}`);
}
function startMyTurn() {
  const { grit, ownedFeatIds } = props.result.progression;
  const result = startTurn(props.catalog, props.choices, { features: props.result.features, options: props.result.optionContext, grit: { active: Boolean(grit), noName: ownedFeatIds.has('no-name') } });
  apply({ session: result.choices.session, activeStates: result.choices.activeStates ?? [], inventory: result.choices.inventory }, result.flash);
}
</script>

<template>
  <div class="encounter-row">
    <template v-if="!encounter">
      <p class="encounter-text"><strong>Not in combat</strong><span>{{ initiative }}</span></p>
      <button type="button" class="button button-primary" @click="begin">Start encounter</button>
    </template>
    <template v-else>
      <p class="encounter-text">
        <strong>Round {{ encounter.round }}</strong>
        <span>{{ encounter.acted ? initiative : 'Waiting for your first turn' }}</span>
      </p>
      <button type="button" class="button button-quiet" @click="ending = true">End</button>
      <button type="button" class="button button-primary" @click="startMyTurn">Start my turn</button>
    </template>
  </div>
  <EndEncounterSheet v-if="ending" v-bind="props" @close="ending = false" />
</template>
