<script setup lang="ts">
import { computed } from 'vue';
import { dayStateBlocked, endState, extendReserveState, freeStateBlocked, reserveStateBlocked, spentUseCount, startDayState, startFreeState, startReserveState, toggleStateIds } from '../engine/session';
import ExplainNumber from './ExplainNumber.vue';
import { useTable, type TableProps } from './useTable';
import { useTableUndo } from './useTableUndo';

const props = defineProps<TableProps>();
const { state } = useTable(props);
const { apply } = useTableUndo(props);
const allStates = computed(() => [...props.result.states, ...props.result.stateChoices]);
const tracked = computed(() => props.choices.trackTurns !== false);
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

type Kind = 'day' | 'reserve' | 'free';
/** Blocks for day states, minute reserves and free switches such as triggered buffs and studied combat. */
const blocks = computed(() => props.result.features.flatMap((feature) => {
  const owner = props.catalog.features.find(({ id }) => id === feature.id);
  const catalogState = owner?.state;
  if (!owner || !catalogState || !feature.state || catalogState.stance) return [];
  const kind: Kind | undefined = feature.usesPer === 'day' && feature.usesMax !== undefined ? 'day'
    : owner.uses?.per === 'minutes' && feature.usesMax !== undefined ? 'reserve'
      : !owner.uses && !catalogState.story && (catalogState.encounter || catalogState.duration || catalogState.spends) ? 'free' : undefined;
  if (!kind) return [];
  const view = props.result.states.find(({ id }) => id === catalogState.id);
  if (!view) return [];
  const max = kind === 'free' ? undefined : feature.usesMax;
  const left = max === undefined ? undefined : Math.max(0, max - spentUseCount(state.value, feature.id));
  const roundsLeft = state.value.rounds?.[`state:${view.id}`];
  const duration = view.hours ? 'Lasts until rest'
    : view.rounds === undefined ? undefined
      : 'minutes' in (catalogState.duration ?? {}) ? `Lasts ${plural(view.rounds / 10, 'minute')}` : `Lasts ${plural(view.rounds, 'round')}`;
  const ctx = props.result;
  const blocked = view.active ? undefined : kind === 'day' ? dayStateBlocked(props.catalog, props.choices, feature.id, ctx)
    : kind === 'reserve' ? reserveStateBlocked(props.catalog, props.choices, feature.id, ctx, view)
      : freeStateBlocked(props.catalog, props.choices, feature.id, ctx);
  return [{
    id: feature.id, name: feature.name, view, kind, max, left, blocked, duration,
    roundsLeft: tracked.value && view.active && roundsLeft ? plural(roundsLeft, 'round') + ' left' : undefined,
    more: kind === 'reserve' && view.active ? reserveStateBlocked(props.catalog, props.choices, feature.id, ctx, view) ?? '' : undefined,
    choices: props.result.stateChoices.filter(({ parent }) => parent === view.id).map((choice) => ({
      ...choice, text: feature.values.find(({ label }) => label === choice.name)?.text,
    })),
  }];
}));

const save = (result: { choices: { session?: typeof state.value; activeStates?: string[] }; note: string }) => {
  if (result.note) apply({ session: result.choices.session, activeStates: result.choices.activeStates ?? [] }, result.note);
};
function toggle(block: typeof blocks.value[number], choiceId?: string) {
  if (block.blocked) return;
  if (block.view.active && choiceId) {
    const result = toggleStateIds(allStates.value, props.choices.activeStates ?? [], choiceId);
    if (result.note) apply({ session: state.value, activeStates: result.active }, result.note);
    return;
  }
  if (block.view.active) return save(endState(props.catalog, props.choices, block.view.id));
  save(block.kind === 'day' ? startDayState(props.catalog, props.choices, block.id, props.result, allStates.value, choiceId)
    : block.kind === 'reserve' ? startReserveState(props.catalog, props.choices, block.id, props.result, allStates.value)
      : startFreeState(props.catalog, props.choices, block.id, props.result, allStates.value));
}
const extend = (block: typeof blocks.value[number]) => save(extendReserveState(props.catalog, props.choices, block.id, props.result, allStates.value));
</script>

<template>
  <section v-for="block in blocks" :key="block.id" class="day-state-block" :aria-label="block.name">
    <div class="rage-block" :class="{ on: block.view.active }">
      <div class="rage-text">
        <strong>{{ block.name }}</strong>
        <span v-if="block.kind === 'free'" class="section-note">{{ block.view.rounds || block.view.hours ? '' : 'Ends with the encounter' }}</span>
        <span v-else class="section-note">{{ block.left }} of
          <ExplainNumber :k="`feature:${block.id}`" :label="`${block.name} ${block.kind === 'reserve' ? 'minutes' : 'uses'}`">{{ block.max }}</ExplainNumber>
          {{ block.kind === 'reserve' ? 'minutes' : 'uses' }} left today</span>
        <span v-if="block.duration" class="section-note">{{ block.duration }}</span>
        <span v-if="block.roundsLeft" class="section-note">{{ block.roundsLeft }}</span>
        <span v-if="block.blocked" class="section-note">{{ block.blocked }}</span>
        <span v-else-if="block.more" class="section-note">{{ block.more }}</span>
      </div>
      <button v-if="block.more !== undefined" type="button" class="button button-secondary" :disabled="Boolean(block.more)" @click="extend(block)">
        {{ block.view.hours ? 'Another hour' : 'Another minute' }}
      </button>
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
