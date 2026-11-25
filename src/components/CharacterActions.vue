<script setup lang="ts">
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome';
import { computed } from 'vue';
import type { evaluateCharacter } from '../engine/character';
import { sectionHref } from '../engine/character-sections';
import { actionGroups, dashboardActions } from '../engine/dashboard-actions';
import { icons } from '../icons';

const props = defineProps<{
  result: ReturnType<typeof evaluateCharacter>;
  characterId: string;
  editHref: (field: string) => string;
}>();

const actions = computed(() => dashboardActions(props.result));
const groups = computed(() => actionGroups(actions.value));
const conflicts = computed(() => actions.value.filter(({ conflict }) => conflict).length);
const mechanicalCount = computed(() => props.result.mechanicalIssues.length);
</script>

<template>
  <p v-if="mechanicalCount === 0" class="action-status action-status-ready">
    <FontAwesomeIcon :icon="icons.diceD20" class="button-icon" />Ready to play</p>
  <p v-else class="action-status action-status-open">
    <FontAwesomeIcon :icon="icons.warning" class="button-icon" />{{ mechanicalCount }} open {{ mechanicalCount === 1 ? 'action' : 'actions' }}<template v-if="conflicts"> · {{ conflicts }} {{ conflicts === 1 ? 'conflict' : 'conflicts' }}</template></p>
  <section v-for="group in groups" :key="group.section" class="action-group" :aria-label="group.label">
    <div class="action-group-heading">
      <h3>{{ group.label }}</h3>
      <a class="edit-link" :href="sectionHref('edit', group.editSection, characterId)" :aria-label="`Edit ${group.label.toLowerCase()}`">Edit</a>
    </div>
    <ul class="action-list">
      <li v-for="{ field, message, label, conflict, profile } in group.items" :key="field" :data-conflict="conflict" :data-profile="profile">
        <a class="issue-link" :href="editHref(field)"><strong v-if="label">{{ label }} · </strong>{{ message }}</a>
      </li>
    </ul>
  </section>
</template>
