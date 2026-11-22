<script setup lang="ts">
import { computed } from 'vue';
import type { Catalog } from '../catalog/types';
import type { CharacterChoices, evaluateCharacter } from '../engine/character';
import { sectionHref } from '../engine/character-sections';
import { previewSkillAllocation, type PendingRanks } from '../engine/skill-allocation';

const props = defineProps<{
  catalog: Catalog;
  choices: CharacterChoices;
  result: ReturnType<typeof evaluateCharacter>;
  characterId: string;
}>();
const pending = defineModel<PendingRanks>({ required: true });
const preview = computed(() => previewSkillAllocation(props.catalog, props.choices, pending.value));
const change = computed(() => preview.value.spentRanks - props.result.spentRanks);
const remaining = computed(() => preview.value.skillBudget === null ? null : preview.value.skillBudget - preview.value.spentRanks);
const hasPending = (id: string) => Object.hasOwn(pending.value, id);
const assigned = (id: string) => Object.hasOwn(props.choices.skillRanks, id) ? props.choices.skillRanks[id] : 0;
const issue = (id: string) => props.result.issues.find(({ field }) => field === `skill:${id}`)?.message;

function toggle(id: string) {
  if (hasPending(id)) {
    pending.value = Object.fromEntries(Object.entries(pending.value).filter(([key]) => key !== id));
  } else {
    pending.value = { ...pending.value, [id]: assigned(id) === 0 ? 1 : 0 };
  }
}

function action(id: string) {
  if (hasPending(id)) return 'Undo';
  const rank = assigned(id);
  if (rank === 0) return 'Buy';
  return rank === 1 ? 'Refund' : 'Remove';
}

function signed(value: number | null) {
  return value === null ? '—' : value >= 0 ? `+${value}` : String(value);
}
</script>

<template>
  <section class="form-section" aria-label="Skill ranks and totals">
    <div id="skills-budget" tabindex="-1">
      <p class="budget-line" role="status">
        <strong>{{ result.spentRanks }} assigned</strong>
        <span v-if="Object.keys(pending).length"> · {{ signed(change) }} pending · {{ preview.spentRanks }} preview</span>
        <span v-if="remaining !== null"> · {{ remaining < 0 ? `${-remaining} over budget` : `${remaining} remaining` }}</span>
      </p>
      <p v-if="remaining === null" class="section-note">Choose a <a :href="sectionHref('edit', 'class', characterId)">class</a> and set Intelligence in <a :href="sectionHref('edit', 'abilities', characterId)">Ability scores</a> to calculate the rank budget.</p>
      <p v-else-if="remaining < 0" class="section-note error">Refund ranks to reduce the overage. Totals omit ranks while the budget is exceeded.</p>
    </div>
    <table class="builder-table skills-table allocation-table">
      <thead><tr><th scope="col">Skill</th><th scope="col"><abbr title="Class skill">Class</abbr></th><th scope="col">Rank</th><th scope="col">Total</th><th scope="col">Action</th></tr></thead>
      <tbody>
        <tr v-for="skill in preview.skills" :key="skill.id" :data-pending="hasPending(skill.id)">
          <th scope="row">
            {{ skill.name }} <span class="skill-ability">{{ skill.ability.toUpperCase() }}</span>
            <small v-if="skill.classSkill" class="section-note skill-class-note">Class skill</small>
            <small v-if="issue(skill.id)" class="error">{{ issue(skill.id) }}</small>
          </th>
          <td>{{ result.characterClass ? skill.classSkill ? 'Yes' : 'No' : '—' }}</td>
          <td>{{ skill.rank }}<small v-if="hasPending(skill.id)" class="pending-rank">Pending</small></td>
          <td :class="{ emphasis: !skill.unavailable }">{{ skill.unavailable ? 'Untrained' : signed(skill.total) }}</td>
          <td>
            <button :id="`skill:${skill.id}`" type="button" class="button button-secondary rank-button"
              :disabled="!hasPending(skill.id) && assigned(skill.id) === 0 && (remaining === null || remaining <= 0)"
              :aria-label="`${action(skill.id)} rank for ${skill.name}`" @click="toggle(skill.id)">{{ action(skill.id) }}</button>
          </td>
        </tr>
      </tbody>
    </table>
    <div v-for="[id, rank] in result.inactiveSkills" :key="id" class="invalid-choice">
      <span>{{ id }} · {{ rank }} inactive {{ rank === 1 ? 'rank' : 'ranks' }}<span v-if="hasPending(id)"> · Removal pending</span></span>
      <button :id="`skill:${id}`" class="button button-secondary rank-button" type="button" :aria-label="`${hasPending(id) ? 'Undo removal' : 'Remove rank'} for ${id}`" @click="toggle(id)">{{ hasPending(id) ? 'Undo' : 'Remove' }}</button>
    </div>
  </section>
</template>
