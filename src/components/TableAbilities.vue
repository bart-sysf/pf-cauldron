<script setup lang="ts">
import { computed } from 'vue';
import { abilities, abilityNames } from '../engine/character';
import { vsText } from '../engine/features';
import { signed, type TableProps } from './useTable';

const props = defineProps<TableProps>();

const cells = computed(() => abilities.map((id) => {
  const now = props.result.currentAbilities[id];
  const before = props.result.baseline.scores[id];
  const sources = props.result.abilityEffects[id];
  const delta = now.score !== null && before.score !== null ? now.score - before.score : 0;
  const tone = delta < 0 ? 'lower' : delta > 0 ? 'higher' : undefined;
  return {
    id, name: abilityNames[id], score: now.score, modifier: now.modifier, tone,
    line: tone ? `${before.score} ${signed(delta)} ${[...new Set(sources.map(({ source }) => source))].join(', ')}` : '',
  };
}));

const saveAbility = { fort: 'con', ref: 'dex', will: 'wis' } as const;
const saveNames = { fort: 'Fortitude', ref: 'Reflex', will: 'Will' } as const;
const saves = computed(() => (['fort', 'ref', 'will'] as const).map((id) => {
  const total = props.result.stats[id];
  const before = props.result.baseline.stats[id];
  const ability = saveAbility[id];
  const effects = props.result.abilityEffects[ability];
  const modifier = props.result.currentAbilities[ability].modifier;
  const parts = [
    `Base ${signed(props.result.baseSaves[id])}`,
    ...(modifier === null ? [] : [`${ability[0]!.toUpperCase()}${ability.slice(1)} ${signed(modifier)}${effects.length ? ` (${[...new Set(effects.map(({ source }) => source))].join(', ')})` : ''}`]),
    ...props.result.saveParts[id].filter(({ ignored }) => !ignored).map(({ source, value }) => `${source} ${signed(value)}`),
  ];
  const tone = total === null || before === null || total === before ? undefined : total < before ? 'lower' : 'higher';
  return { id, name: saveNames[id], total, tone, parts: parts.join(' · ') };
}));
const situational = computed(() => props.result.conditionals
  .filter(({ target }) => ['fort', 'ref', 'will', 'saves'].includes(target))
  .map(({ value, vs, sources }) => `${signed(value)} ${vsText(vs)} · ${sources.join(', ')}`));
</script>

<template>
  <section class="table-panel" aria-labelledby="abilities-heading">
    <h2 id="abilities-heading">Ability scores</h2>
    <ul class="ability-grid">
      <li v-for="cell in cells" :key="cell.id" class="ability-cell" :class="cell.tone">
        <span class="ability-name">{{ cell.name }}</span>
        <strong class="ability-mod">{{ signed(cell.modifier) }}</strong>
        <span class="ability-score">{{ cell.score ?? '—' }}</span>
        <span v-if="cell.line" class="ability-note">{{ cell.line }}</span>
      </li>
    </ul>
  </section>
  <section class="table-panel" aria-labelledby="saves-heading">
    <h2 id="saves-heading">Saving throws</h2>
    <ul class="save-list">
      <li v-for="save in saves" :key="save.id">
        <span class="save-name">{{ save.name }}</span>
        <strong class="save-total" :class="save.tone">{{ signed(save.total) }}</strong>
        <span class="save-parts">{{ save.parts }}</span>
      </li>
    </ul>
    <template v-if="situational.length">
      <h3 class="skill-heading">Situational</h3>
      <ul class="skill-situational">
        <li v-for="line in situational" :key="line">{{ line }}</li>
      </ul>
    </template>
  </section>
</template>
