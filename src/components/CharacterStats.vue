<script setup lang="ts">
import { computed } from 'vue';
import type { evaluateCharacter } from '../engine/character';

type Result = ReturnType<typeof evaluateCharacter>;
const props = defineProps<{
  stats: Result['stats'];
  iterativeAttacks: number[];
  conditionals: Result['conditionals'];
  defenses: Result['defenses'];
  states: Result['states'];
}>();
defineEmits<{ toggleState: [id: string] }>();

function signed(value: number | null) {
  return value === null ? '—' : value >= 0 ? `+${value}` : String(value);
}

const targetLabels: Record<string, string> = {
  saves: 'Saves', ac: 'AC', fort: 'Fortitude', ref: 'Reflex', will: 'Will', attack: 'Attack', melee: 'Melee attack',
  ranged: 'Ranged attack', damage: 'Damage', cmb: 'CMB', cmd: 'CMD', speed: 'Speed', initiative: 'Initiative', hp: 'HP',
};
const lines = computed(() => props.conditionals.filter(({ target }) => !target.startsWith('skill:')).map(({ target, value, vs, sources }) =>
  `${targetLabels[target] ?? target} ${signed(value)}${vs === 'always' ? '' : ` vs ${vs}`} (${sources.join(', ')})`));
const cells = computed(() => [
  ['Max HP', props.stats.hp ?? '—'],
  ['AC', props.stats.ac ?? '—'],
  ['Touch AC', props.stats.touchAc ?? '—'],
  ['Flat-footed AC', props.stats.flatFootedAc ?? '—'],
  ['Initiative', signed(props.stats.initiative)],
  ['Base attack bonus', props.iterativeAttacks.length ? props.iterativeAttacks.map(signed).join('/') : '—'],
  ['Melee attack', signed(props.stats.melee)],
  ['Ranged attack', signed(props.stats.ranged)],
  ['CMB', signed(props.stats.cmb)],
  ['CMD', props.stats.cmd ?? '—'],
  ['Fortitude', signed(props.stats.fort)],
  ['Reflex', signed(props.stats.ref)],
  ['Will', signed(props.stats.will)],
  ['Speed', props.stats.speed === null ? '—' : `${props.stats.speed} ft`],
  ['Size', props.stats.size === 'small' ? 'Small' : 'Medium'],
] as const);
</script>

<template>
  <div class="stat-block">
    <div v-if="states.length" class="state-toggles">
      <button v-for="state in states" :key="state.id" class="button button-secondary" type="button"
        :aria-pressed="state.active" @click="$emit('toggleState', state.id)">
        {{ state.active ? state.name : `Not ${state.name.toLowerCase()}` }}
      </button>
    </div>
    <dl class="stat-grid">
      <div v-for="[label, value] in cells" :key="label"><dt>{{ label }}</dt><dd>{{ value }}</dd></div>
    </dl>
    <ul v-if="lines.length" class="conditional-list">
      <li v-for="line in lines" :key="line">{{ line }}</li>
    </ul>
    <p v-if="defenses.length" class="defense-line"><strong>Defenses and senses:</strong> {{ defenses.map(({ label }) => label).join(', ') }}</p>
  </div>
</template>
