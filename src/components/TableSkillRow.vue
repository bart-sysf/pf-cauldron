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
  open: boolean;
  conditionals: Result['conditionals'];
  /** Inspiration die when inspiration costs nothing on this skill, such as `1d6`. */
  inspiration?: string;
}>();
const emit = defineEmits<{ heart: []; toggle: [] }>();
const { active, open: explain } = useExplainTrigger();
/** The row opens the calculation instead of its breakdown. A blocked or untrained skill keeps the breakdown. */
const explains = computed(() => active.value && !props.skill.blocked && props.skill.total !== null);
function press() {
  if (explains.value) explain(`skill:${props.skill.id}`);
  else emit('toggle');
}

const tone = computed(() => {
  const { total } = props.skill;
  if (total === null || props.baseline === null || props.baseline === undefined || total === props.baseline) return undefined;
  return total < props.baseline ? 'lower' : 'higher';
});
const lines = computed(() => props.conditionals.filter(({ target }) => target === `skill:${props.skill.id}`)
  .map((entry) => `${conditionalAmount(entry)} ${entry.vs} (${entry.sources.join(', ')})`));
const detail = computed(() => {
  const { skill } = props;
  const { bits } = skill;
  const rows: { text: string; session?: boolean; ignored?: boolean }[] = [{ text: `Ranks ${signed(skill.rank)}` }];
  if (bits.classBonus) rows.push({ text: `Class skill ${signed(bits.classBonus)}` });
  if (bits.abilityModifier !== null) {
    const source = skill.abilitySource ? ` (${skill.abilitySource})` : '';
    rows.push({ text: `${skill.ability.toUpperCase()} modifier ${signed(bits.abilityModifier)}${source}` });
  }
  if (bits.focus) rows.push({ text: `Skill Focus ${signed(bits.focus)}` });
  if (bits.size) rows.push({ text: `Size ${signed(bits.size)}` });
  if (bits.penalty) rows.push({ text: `Armor check penalty ${signed(bits.penalty)}` });
  for (const part of skill.parts) {
    rows.push({
      text: `${part.source} ${signed(part.value)}${part.bonusType === 'untyped' ? '' : ` ${part.bonusType}`}${part.ignored ? ' (not counted)' : ''}`,
      session: part.session, ignored: part.ignored,
    });
  }
  return rows;
});
const dropped = computed(() => props.skill.parts.some(({ ignored }) => ignored));
const panel = computed(() => `breakdown-${props.skill.id}`);
</script>

<template>
  <li class="skill-row" :class="{ 'skill-open': open }">
    <button type="button" class="heart-button" :class="{ on: favorite }" :aria-pressed="favorite"
      :aria-label="favorite ? `Remove ${skill.name} from favorites` : `Add ${skill.name} to favorites`" @click="$emit('heart')">
      <HeartIcon :filled="favorite" />
    </button>
    <button type="button" class="skill-button" :aria-expanded="explains ? undefined : open" :aria-controls="explains ? undefined : panel"
      :aria-haspopup="explains ? 'dialog' : undefined" @click="press">
      <span class="skill-name">{{ label }}</span>
      <span v-if="inspiration" class="skill-inspiration" title="Inspiration without spending a use">+{{ inspiration }}</span>
      <span v-if="skill.blocked" class="skill-total blocked">{{ skill.blocked }}</span>
      <span v-else class="skill-total" :class="[tone, { 'explain-mark': explains }]">{{ signed(skill.total) }}</span>
    </button>
    <p v-if="tone && baseline !== null && baseline !== undefined" class="skill-without">{{ signed(baseline) }} without effects</p>
    <ul v-if="lines.length" class="skill-situational">
      <li v-for="line in lines" :key="line">{{ line }}</li>
    </ul>
    <div v-if="open && !explains" :id="panel" class="skill-breakdown">
      <ul>
        <li v-for="row in detail" :key="row.text" :class="{ session: row.session, ignored: row.ignored }">{{ row.text }}</li>
      </ul>
      <p v-if="dropped" class="section-note">Same-type bonuses don't stack.</p>
    </div>
  </li>
</template>
