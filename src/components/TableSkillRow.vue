<script setup lang="ts">
import { computed } from 'vue';
import type { evaluateCharacter } from '../engine/character';
import { conditionalAmount } from '../engine/features';
import HeartIcon from './HeartIcon.vue';
import { useExplainTrigger } from './useExplain';
import { signed } from './useTable';

type Result = ReturnType<typeof evaluateCharacter>;
const props = defineProps<{
  skill: Result['skills'][number];
  label: string;
  /** The total without session effects. */
  baseline?: number | null;
  favorite: boolean;
  conditionals: Result['conditionals'];
  /** Inspiration die when inspiration costs nothing on this skill, such as `1d6`. */
  inspiration?: string;
}>();
const emit = defineEmits<{ heart: [] }>();
const { active, open: explain } = useExplainTrigger();
/** Only "Explain numbers" opens the calculation. A blocked or untrained skill has none. */
const explains = computed(() => active.value && !props.skill.blocked && props.skill.total !== null);

const tone = computed(() => {
  const { total } = props.skill;
  if (total === null || props.baseline === null || props.baseline === undefined || total === props.baseline) return undefined;
  return total < props.baseline ? 'lower' : 'higher';
});
const lines = computed(() => props.conditionals.filter(({ target }) => target === `skill:${props.skill.id}`)
  .map((entry) => `${conditionalAmount(entry)} ${entry.vs} (${entry.sources.join(', ')})`));
</script>

<template>
  <li class="skill-row">
    <button type="button" class="heart-button" :class="{ on: favorite }" :aria-pressed="favorite"
      :aria-label="favorite ? `Remove ${skill.name} from favorites` : `Add ${skill.name} to favorites`" @click="$emit('heart')">
      <HeartIcon :filled="favorite" />
    </button>
    <component :is="explains ? 'button' : 'div'" class="skill-button" :type="explains ? 'button' : undefined"
      :aria-haspopup="explains ? 'dialog' : undefined" @click="explains && explain(`skill:${skill.id}`)">
      <span class="skill-name">{{ label }}</span>
      <span v-if="inspiration" class="skill-inspiration" title="Inspiration without spending a use">+{{ inspiration }}</span>
      <span v-if="skill.blocked" class="skill-total blocked">{{ skill.blocked }}</span>
      <span v-else class="skill-total" :class="[tone, { 'explain-mark': explains }]">{{ signed(skill.total) }}</span>
    </component>
    <p v-if="tone && baseline !== null && baseline !== undefined" class="skill-without">{{ signed(baseline) }} without effects</p>
    <ul v-if="lines.length" class="skill-situational">
      <li v-for="line in lines" :key="line">{{ line }}</li>
    </ul>
  </li>
</template>
