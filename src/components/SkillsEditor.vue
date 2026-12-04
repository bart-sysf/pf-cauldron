<script setup lang="ts">
import { computed } from 'vue';
import type { Catalog } from '../catalog/types';
import type { CharacterChoices, evaluateCharacter } from '../engine/character';
import { sectionHref } from '../engine/character-sections';
import { familyCount, groupSkills } from '../engine/skill-allocation';
import HeartIcon from './HeartIcon.vue';
import RankStepper from './RankStepper.vue';
import SkillFamilyHeading from './SkillFamilyHeading.vue';
import { useSkillFamilies } from './useSkillFamilies';

const props = defineProps<{
  catalog: Catalog;
  choices: CharacterChoices;
  result: ReturnType<typeof evaluateCharacter>;
  characterId: string;
}>();
const emit = defineEmits<{ toggle: [id: string]; favorite: [id: string] }>();
const favorites = computed(() => new Set(props.choices.favoriteSkills ?? []));
const advanced = computed(() => props.choices.advancement.length > 0);
const budget = computed(() => props.result.startingSkills.budget);
const spent = computed(() => props.result.startingSkills.spent);
const remaining = computed(() => budget.value === null ? null : budget.value - spent.value);
// After advancement the result's ranks are whole-character totals; this editor changes the level 1 ranks.
const rows = computed(() => props.result.skills.map((skill) => ({
  ...skill, rank: advanced.value ? props.choices.skillRanks[skill.id] ?? 0 : skill.rank,
})));
const grouped = computed(() => groupSkills(rows.value));
const issue = (id: string) => props.result.issues.find(({ field }) => field === `skill:${id}`)?.message;
const lists = computed(() => [
  { id: 'general', heading: '', skills: grouped.value.general.map((skill) => ({ ...skill, label: skill.name })) }, ...grouped.value.families,
]);
// A family starts collapsed unless one of its skills has a rank here, is a favorite or has an issue.
const { isExpanded, toggle: toggleFamily, expand } = useSkillFamilies(() => props.characterId, () => grouped.value.families
  .filter(({ skills }) => skills.some((skill) => skill.rank > 0 || favorites.value.has(skill.id) || issue(skill.id))).map(({ id }) => id));
const noRoom = (rank: number) => rank === 0 && (remaining.value === null || remaining.value <= 0);
// Creation buys one rank per skill; the cap is the character level, which is 1 here.
const cap = computed(() => Math.min(1, props.result.totalLevel));
const canAdd = (rank: number) => rank < cap.value && !noRoom(rank);

function signed(value: number | null) {
  return value === null ? '—' : value >= 0 ? `+${value}` : String(value);
}
function subline(skill: { ability: string; unavailable?: boolean; total: number | null }) {
  return `${skill.ability.toUpperCase()} · ${skill.unavailable ? 'Untrained' : signed(skill.total)}`;
}
function add(rank: number, id: string) {
  if (canAdd(rank)) emit('toggle', id);
}
function remove(rank: number, id: string) {
  if (rank > 0) emit('toggle', id);
}
</script>

<template>
  <section class="form-section" aria-label="Skill ranks and totals">
    <div id="skills-budget" tabindex="-1">
      <p class="budget-line" role="status">
        <template v-if="budget !== null"><strong>{{ spent }} of {{ budget }} ranks used</strong> · {{ remaining! < 0 ? `${-remaining!} over budget` : `${remaining} remaining` }}</template>
        <strong v-else>{{ spent }} ranks used</strong>
      </p>
      <p v-if="remaining === null" class="section-note error prereq-note">Choose a <a :href="sectionHref('edit', 'class', characterId)">class</a> and set Intelligence in <a :href="sectionHref('edit', 'abilities', characterId)">Ability scores</a> to calculate the rank budget.</p>
      <p v-else-if="remaining < 0" class="section-note error">Refund ranks to reduce the overage. Totals omit ranks while the budget is exceeded.</p>
    </div>
    <p v-if="advanced" class="section-note">Level 1 ranks. Ranks from later levels are changed on that level's page.</p>
    <template v-for="(list, index) in lists" :key="list.id">
      <section :class="index ? 'skill-family' : undefined" :aria-labelledby="index ? `skills-${list.id}` : undefined">
        <SkillFamilyHeading v-if="index" level="h2" :heading-id="`skills-${list.id}`" :controls="`family-${list.id}`" :heading="list.heading"
          :count="familyCount(list.skills)" :expanded="isExpanded(list.id)" @toggle="toggleFamily(list.id)" />
        <div v-show="!index || isExpanded(list.id)" :id="index ? `family-${list.id}` : undefined" class="rank-tiles"
          @cauldron-reveal="index && expand(list.id)">
          <div v-for="skill in list.skills" :id="`skill:${skill.id}`" :key="skill.id" class="rank-tile" tabindex="-1"
            :data-added="skill.rank > 0" :aria-describedby="issue(skill.id) ? `skill-issue-${skill.id}` : undefined">
            <button type="button" class="heart-button heart-inline" :class="{ on: favorites.has(skill.id) }" :aria-pressed="favorites.has(skill.id)"
              :aria-label="favorites.has(skill.id) ? `Remove ${skill.name} from favorites` : `Add ${skill.name} to favorites`" @click="emit('favorite', skill.id)">
              <HeartIcon :filled="favorites.has(skill.id)" />
            </button>
            <span class="rank-tile-text">
              <span>{{ skill.label }}</span>
              <span class="rank-tile-sub">{{ subline(skill) }}</span>
              <span v-if="skill.classSkill" class="skill-class-badge">Class skill</span>
            </span>
            <RankStepper :name="skill.name" :added="skill.rank" :can-add="canAdd(skill.rank)"
              @add="add(skill.rank, skill.id)" @remove="remove(skill.rank, skill.id)" />
            <span v-if="issue(skill.id)" :id="`skill-issue-${skill.id}`" class="visually-hidden">{{ issue(skill.id) }}</span>
          </div>
        </div>
      </section>
    </template>
    <div v-for="[id, rank] in result.inactiveSkills" :key="id" class="invalid-choice">
      <span>{{ id }} · {{ rank }} inactive {{ rank === 1 ? 'rank' : 'ranks' }}</span>
      <button :id="`skill:${id}`" class="button button-secondary" type="button" :aria-label="`Remove rank for ${id}`" @click="emit('toggle', id)">Remove</button>
    </div>
  </section>
</template>
