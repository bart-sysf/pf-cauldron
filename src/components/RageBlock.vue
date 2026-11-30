<script setup lang="ts">
import { computed } from 'vue';
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome';
import { endState, sharesDomainRage, spendUse, spentUseCount, startState, stateBlocked } from '../engine/session';
import { icons } from '../icons';
import { useTable, type TableProps } from './useTable';
import { useTableUndo } from './useTableUndo';

const props = defineProps<TableProps>();
const { state, commit } = useTable(props);
const { apply } = useTableUndo(props);
const tracked = computed(() => props.choices.trackTurns !== false);
const sharedRage = computed(() => sharesDomainRage(props.result.features));

/** Features that spend rounds while a state is on, such as rage. */
const blocks = computed(() => props.result.features.flatMap((feature) => {
  const owner = props.catalog.features.find(({ id }) => id === feature.id);
  if (!owner?.state || owner.uses?.per !== 'rounds' || feature.usesMax === undefined || !feature.state) return [];
  const max = feature.usesMax;
  const spent = Math.min(max, spentUseCount(state.value, feature.id, sharedRage.value));
  const active = feature.state.active;
  const raged = state.value.stateRounds?.[feature.state.id] ?? 0;
  const ctx = { features: props.result.features };
  const blocked = active ? undefined : stateBlocked(props.catalog, props.choices, feature.id, ctx);
  const hint = owner.state.after ? effectHint(feature.id) : '';
  return [{
    id: feature.id, name: feature.name.replace(/ \(.*/, ''), max, left: max - spent, active, raged, blocked, state: feature.state, hint,
    line: !tracked.value ? `${max - spent} of ${max} rounds left today`
      : active ? `${max - spent} of ${max} rounds left · raging ${raged} ${raged === 1 ? 'round' : 'rounds'}` : `${max - spent} of ${max} rounds left today`,
  }];
}));
function effectHint(featureId: string) {
  const owner = props.catalog.features.find(({ id }) => id === featureId)!;
  const parts: string[] = [];
  const str = owner.effects.find((effect) => effect.kind === 'ability-bonus' && effect.ability === 'str');
  if (str && str.kind === 'ability-bonus' && typeof str.value === 'number') parts.push(`+${str.value} Str and Con`);
  const will = owner.effects.find((effect) => effect.kind === 'stat-modifier' && effect.stat === 'will');
  if (will && will.kind === 'stat-modifier' && typeof will.value === 'number') parts.push(`+${will.value} Will`);
  const ac = owner.effects.find((effect) => effect.kind === 'stat-modifier' && effect.stat === 'ac');
  if (ac && ac.kind === 'stat-modifier' && typeof ac.value === 'number') parts.push(`${ac.value < 0 ? '-' : '+'}${Math.abs(ac.value)} AC`);
  const after = owner.state?.after;
  const tail = !tracked.value ? 'Fatigued afterward.' : after ? `Fatigued for ${after.roundsPerRound === 2 ? 'twice' : `${after.roundsPerRound} times`} the rounds afterward.` : '';
  return `${parts.join(', ')}${parts.length ? '. ' : ''}${tail}`;
}
function toggle(block: typeof blocks.value[number]) {
  const ctx = { features: props.result.features };
  if (block.active) {
    const result = endState(props.catalog, props.choices, block.state.id);
    apply({ session: result.choices.session, activeStates: result.choices.activeStates ?? [] }, result.note);
    return;
  }
  if (block.blocked) return;
  const result = startState(props.catalog, props.choices, block.id, ctx);
  apply({ session: result.choices.session, activeStates: result.choices.activeStates ?? [] }, result.note);
}
function stepRounds(block: typeof blocks.value[number], direction: 1 | -1) {
  commit(spendUse(state.value, block.id, -direction, block.max, sharedRage.value));
}
</script>

<template>
  <div v-for="block in blocks" :key="block.id" class="rage-block" :class="{ on: block.active }">
    <div class="rage-text">
      <strong>{{ block.name }}</strong>
      <span class="section-note">{{ block.line }}</span>
      <span v-if="block.active && block.hint" class="section-note">{{ block.hint }}</span>
      <span v-else-if="block.blocked" class="section-note">{{ block.blocked }}</span>
    </div>
    <span v-if="!tracked" class="stepper" role="group" :aria-label="`${block.name} rounds`">
      <button type="button" class="button button-secondary stepper-button" :disabled="block.left <= 0" :aria-label="`Spend a round of ${block.name}`"
        @click="stepRounds(block, -1)"><FontAwesomeIcon :icon="icons.minus" /></button>
      <button type="button" class="button button-secondary stepper-button" :disabled="block.left >= block.max" :aria-label="`Give back a round of ${block.name}`"
        @click="stepRounds(block, 1)"><FontAwesomeIcon :icon="icons.plus" /></button>
    </span>
    <button type="button" class="switch" :aria-pressed="block.active" :disabled="!block.active && Boolean(block.blocked)" @click="toggle(block)">
      {{ block.active ? block.state.name : block.name }}</button>
  </div>
</template>
