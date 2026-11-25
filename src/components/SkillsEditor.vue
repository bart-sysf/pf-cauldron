<script setup lang="ts">
import { computed } from 'vue';
import type { Catalog } from '../catalog/types';
import type { CharacterChoices, evaluateCharacter } from '../engine/character';
import { sectionHref } from '../engine/character-sections';
import { groupSkills } from '../engine/skill-allocation';

const props = defineProps<{
  catalog: Catalog;
  choices: CharacterChoices;
  result: ReturnType<typeof evaluateCharacter>;
  characterId: string;
}>();
const emit = defineEmits<{ toggle: [id: string] }>();
const budget = computed(() => props.result.skillBudget);
const remaining = computed(() => budget.value === null ? null : budget.value - props.result.spentRanks);
const grouped = computed(() => groupSkills(props.result.skills));
const issue = (id: string) => props.result.issues.find(({ field }) => field === `skill:${id}`)?.message;
const noRoom = (rank: number) => rank === 0 && (remaining.value === null || remaining.value <= 0);

function signed(value: number | null) {
  return value === null ? '—' : value >= 0 ? `+${value}` : String(value);
}
function subline(skill: { ability: string; unavailable?: boolean; total: number | null }) {
  return `${skill.ability.toUpperCase()} · ${skill.unavailable ? 'Untrained' : signed(skill.total)}`;
}
function click(rank: number, id: string) {
  if (!noRoom(rank)) emit('toggle', id);
}
</script>

<template>
  <section class="form-section" aria-label="Skill ranks and totals">
    <div id="skills-budget" tabindex="-1">
      <p class="budget-line" role="status">
        <template v-if="budget !== null"><strong>{{ result.spentRanks }} of {{ budget }} ranks used</strong> · {{ remaining! < 0 ? `${-remaining!} over budget` : `${remaining} remaining` }}</template>
        <strong v-else>{{ result.spentRanks }} ranks used</strong>
      </p>
      <p v-if="remaining === null" class="section-note">Choose a <a :href="sectionHref('edit', 'class', characterId)">class</a> and set Intelligence in <a :href="sectionHref('edit', 'abilities', characterId)">Ability scores</a> to calculate the rank budget.</p>
      <p v-else-if="remaining < 0" class="section-note error">Refund ranks to reduce the overage. Totals omit ranks while the budget is exceeded.</p>
    </div>
    <template v-for="(list, index) in [{ id: 'general', heading: '', skills: grouped.general.map((skill) => ({ ...skill, label: skill.name })) }, ...grouped.families]" :key="list.id">
      <section :class="index ? 'skill-family' : undefined" :aria-labelledby="index ? `skills-${list.id}` : undefined">
        <h3 v-if="index" :id="`skills-${list.id}`">{{ list.heading }}</h3>
        <div class="choice-tiles skill-tiles">
          <div v-for="skill in list.skills" :key="skill.id" class="choice-tile-wrap">
            <button :id="`skill:${skill.id}`" type="button" class="choice-tile skill-tile" role="checkbox"
              :aria-checked="skill.rank > 0" :aria-disabled="noRoom(skill.rank) || undefined"
              :aria-describedby="noRoom(skill.rank) ? `skill-reason-${skill.id}` : issue(skill.id) ? `skill-issue-${skill.id}` : undefined"
              @click="click(skill.rank, skill.id)">
              <span class="choice-tile-box" aria-hidden="true"></span>
              <span class="choice-tile-text">
                <span class="choice-tile-name">{{ skill.label }}</span>
                <span class="choice-tile-sub">{{ subline(skill) }}</span>
                <span v-if="skill.classSkill" class="skill-class-badge">Class skill</span>
              </span>
            </button>
            <span v-if="noRoom(skill.rank)" :id="`skill-reason-${skill.id}`" class="visually-hidden">No skill ranks remaining.</span>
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
