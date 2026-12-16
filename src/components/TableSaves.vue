<script setup lang="ts">
import { computed } from 'vue';
import { abilityAbbr } from '../engine/ability-substitution';
import { conditionalAmount, vsText } from '../engine/features';
import ExplainNumber from './ExplainNumber.vue';
import { signed, type TableProps } from './useTable';

const props = defineProps<TableProps>();

const saveNames = { fort: 'Fortitude', ref: 'Reflex', will: 'Will' } as const;
const saves = computed(() => (['fort', 'ref', 'will'] as const).map((id) => {
  const total = props.result.stats[id];
  const before = props.result.baseline.stats[id];
  const { ability, source } = props.result.saveAbilities[id];
  const sources = [...new Set([...(source ? [source] : []), ...props.result.abilityEffects[ability].map((effect) => effect.source)])];
  const modifier = props.result.currentAbilities[ability].modifier;
  const parts = [
    `Base ${signed(props.result.baseSaves[id])}`,
    ...(modifier === null ? [] : [`${abilityAbbr(ability)} ${signed(modifier)}${sources.length ? ` (${sources.join(', ')})` : ''}`]),
    ...props.result.saveParts[id].filter(({ ignored }) => !ignored).map(({ source, value }) => `${source} ${signed(value)}`),
  ];
  const tone = total === null || before === null || total === before ? undefined : total < before ? 'lower' : 'higher';
  return { id, name: `${saveNames[id]} (${ability.toUpperCase()})`, total, tone, parts: parts.join(' · ') };
}));
const situational = computed(() => props.result.conditionals
  .filter(({ target }) => ['fort', 'ref', 'will', 'saves'].includes(target))
  .map((entry) => {
    const prefix = entry.target === 'saves' ? '' : `${saveNames[entry.target as keyof typeof saveNames]} `;
    return `${prefix}${conditionalAmount(entry)} ${vsText(entry.vs)} · ${entry.sources.join(', ')}`;
  }));
const evasion = computed(() => props.result.features.some(({ id }) => id === 'rogue-evasion'));
</script>

<template>
  <section class="table-panel" aria-labelledby="saves-heading">
    <h2 id="saves-heading">Saving throws</h2>
    <ul class="save-list">
      <li v-for="save in saves" :key="save.id">
        <span class="save-name">{{ save.name }}</span>
        <strong class="save-total" :class="save.tone"><ExplainNumber :k="save.id" :label="save.name" :none="save.total === null">{{ signed(save.total) }}</ExplainNumber></strong>
        <span class="save-parts">{{ save.parts }}</span>
      </li>
    </ul>
    <template v-if="situational.length || evasion">
      <h3 class="skill-heading">Situational</h3>
      <ul class="skill-situational">
        <li v-for="line in situational" :key="line">{{ line }}</li>
        <li v-if="evasion">Evasion · No damage on a successful Reflex save for half</li>
      </ul>
    </template>
  </section>
</template>
