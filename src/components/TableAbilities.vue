<script setup lang="ts">
import { computed } from 'vue';
import { abilities, abilityNames } from '../engine/character';
import ExplainNumber from './ExplainNumber.vue';
import TableSaves from './TableSaves.vue';
import { signed, type TableProps } from './useTable';

const props = defineProps<TableProps>();

const cells = computed(() => abilities.map((id) => {
  const now = props.result.currentAbilities[id];
  const before = props.result.baseline.scores[id];
  const sources = props.result.abilityEffects[id];
  const delta = now.score !== null && before.score !== null ? now.score - before.score : 0;
  const session = props.choices.session;
  const loss = [
    ...(session?.abilityDamage?.[id] ? [`${session.abilityDamage[id]} damage`] : []),
    ...(session?.abilityDrain?.[id] ? [`${session.abilityDrain[id]} drain`] : []),
  ].join(', ');
  const tone = delta < 0 || loss ? 'lower' : delta > 0 ? 'higher' : undefined;
  return {
    id, name: abilityNames[id], score: now.score, modifier: now.modifier, tone,
    line: [delta ? `${before.score} ${signed(delta)} ${[...new Set(sources.map(({ source }) => source))].join(', ')}` : '', loss].filter(Boolean).join(' · '),
  };
}));

</script>

<template>
  <section class="table-panel" aria-labelledby="abilities-heading">
    <h2 id="abilities-heading">Ability scores</h2>
    <ul class="ability-grid">
      <li v-for="cell in cells" :key="cell.id" class="ability-cell" :class="cell.tone">
        <span class="ability-name">{{ cell.name }}</span>
        <strong class="ability-mod"><ExplainNumber :k="`ability:${cell.id}`" :label="`${cell.name} modifier`" :none="cell.modifier === null">{{ signed(cell.modifier) }}</ExplainNumber></strong>
        <span class="ability-score">{{ cell.score ?? '—' }}</span>
        <span v-if="cell.line" class="ability-note">{{ cell.line }}</span>
      </li>
    </ul>
  </section>
  <TableSaves v-bind="props" />
</template>
