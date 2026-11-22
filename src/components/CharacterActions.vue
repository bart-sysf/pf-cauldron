<script setup lang="ts">
import { computed } from 'vue';
import { abilityNames, type AbilityId } from '../catalog/types';
import type { evaluateCharacter } from '../engine/character';

const props = defineProps<{
  result: ReturnType<typeof evaluateCharacter>;
  editHref: (field: string) => string;
}>();

const fieldNames: Record<string, string> = {
  name: 'Character name', race: 'Race', class: 'Class', skills: 'Skills', alignment: 'Alignment', deity: 'Deity',
  'ability-method': 'Ability generation',
};

const actions = computed(() => {
  const { choiceGroups, issues, skills, inactiveSkills, skillBudget, spentRanks, alignmentRestriction } = props.result;
  const fields = new Map<string, { label: string; conflict: boolean }>();
  for (const group of choiceGroups) {
    for (const slot of group.slots) {
      fields.set(slot.field, { label: slot.name, conflict: false });
      for (const pick of slot.selected) fields.set(pick.field, { label: pick.name, conflict: !pick.effective });
    }
  }
  for (const skill of skills) fields.set(`skill:${skill.id}`, { label: skill.name, conflict: skill.rank !== 0 && skill.rank !== 1 });
  for (const [id] of inactiveSkills) fields.set(`skill:${id}`, { label: id, conflict: true });
  fields.set('skills', { label: 'Skills', conflict: skillBudget !== null && spentRanks > skillBudget });
  return issues.map(({ field, message }) => {
    const info = fields.get(field);
    const ability = field.startsWith('ability:') ? abilityNames[field.slice(8) as AbilityId] : undefined;
    const conflict = info?.conflict ?? (field === 'deity' || (field === 'alignment' && message === alignmentRestriction));
    return { field, message, label: info?.label ?? ability ?? fieldNames[field], conflict };
  }).sort((left, right) => Number(right.conflict) - Number(left.conflict));
});
const conflicts = computed(() => actions.value.filter(({ conflict }) => conflict).length);
</script>

<template>
  <p v-if="!actions.length" class="action-widget section-note">0 open actions</p>
  <details v-else class="action-widget" :open="conflicts > 0">
    <summary>
      <strong>{{ actions.length }} open {{ actions.length === 1 ? 'action' : 'actions' }}</strong>
      <span v-if="conflicts" class="action-count"> · {{ conflicts }} {{ conflicts === 1 ? 'conflict' : 'conflicts' }}</span>
    </summary>
    <ul class="action-list">
      <li v-for="{ field, message, label, conflict } in actions" :key="field" :data-conflict="conflict">
        <a class="issue-link" :href="editHref(field)">
          <strong v-if="label">{{ label }} · </strong>{{ message }}
        </a>
      </li>
    </ul>
  </details>
</template>
