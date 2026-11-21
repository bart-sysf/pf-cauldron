<script setup lang="ts">
import { computed } from 'vue';
import { abilityNames, type AbilityId } from '../catalog/types';
import type { evaluateCharacter } from '../engine/character';

const props = defineProps<{
  result: ReturnType<typeof evaluateCharacter>;
  dashboard?: boolean;
}>();
defineEmits<{ edit: [field: string] }>();

const fieldNames: Record<string, string> = {
  name: 'Character name', race: 'Race', class: 'Class', skills: 'Skills',
  'ability-method': 'Ability generation',
};

const actions = computed(() => {
  const { choiceGroups, issues, skills, inactiveSkills, skillBudget, spentRanks } = props.result;
  const fields = new Map<string, { label: string; conflict: boolean }>();
  for (const group of choiceGroups) {
    for (const slot of group.slots) {
      fields.set(slot.field, { label: slot.name, conflict: false });
      for (const pick of slot.selected) fields.set(pick.field, { label: pick.name, conflict: !pick.effective });
    }
  }
  for (const skill of skills) fields.set(`skill:${skill.id}`, { label: skill.name, conflict: skill.rank > 1 });
  for (const [id] of inactiveSkills) fields.set(`skill:${id}`, { label: id, conflict: true });
  fields.set('skills', { label: 'Skills', conflict: skillBudget !== null && spentRanks > skillBudget });
  return issues.map(({ field, message }) => {
    const info = fields.get(field);
    const ability = field.startsWith('ability:') ? abilityNames[field.slice(8) as AbilityId] : undefined;
    return { field, message, label: info?.label ?? ability ?? fieldNames[field], conflict: info?.conflict ?? false };
  }).sort((left, right) => Number(right.conflict) - Number(left.conflict));
});
const conflicts = computed(() => actions.value.filter(({ conflict }) => conflict).length);
</script>

<template>
  <component :is="dashboard ? 'details' : 'section'" v-if="dashboard || actions.length"
    :class="dashboard ? 'action-widget' : 'review-issues'"
    :open="dashboard ? true : undefined" :aria-labelledby="dashboard ? undefined : 'review-issues-heading'">
    <summary v-if="dashboard">
      <strong>Actions</strong>
      <span class="action-count" role="status">
        <template v-if="actions.length">{{ actions.length }} open<span v-if="conflicts"> · {{ conflicts }} {{ conflicts === 1 ? 'conflict' : 'conflicts' }}</span></template>
        <template v-else>Complete</template>
      </span>
    </summary>
    <h3 v-else id="review-issues-heading">Choices to finish</h3>
    <p v-if="!actions.length" class="section-note">No actions remaining.</p>
    <ul v-else class="action-list">
      <li v-for="{ field, message, label, conflict } in actions" :key="field" :data-conflict="conflict">
        <button class="issue-link" type="button" @click="$emit('edit', field)">
          <strong v-if="label">{{ label }} · </strong>{{ message }}
        </button>
      </li>
    </ul>
  </component>
</template>
