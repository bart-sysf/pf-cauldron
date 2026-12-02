<script setup lang="ts">
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome';
import { computed } from 'vue';
import type { evaluateCharacter } from '../engine/character';
import { characterHref, levelEditHref, sectionHref } from '../engine/character-sections';
import { actionGroups, dashboardActions } from '../engine/dashboard-actions';
import type { Reminder } from '../engine/readiness';
import { icons } from '../icons';

const props = defineProps<{
  result: ReturnType<typeof evaluateCharacter>;
  characterId: string;
  editHref: (field: string) => string;
  reminders?: Reminder[];
}>();

const actions = computed(() => dashboardActions(props.result));
const groups = computed(() => actionGroups(actions.value));
const conflicts = computed(() => actions.value.filter(({ conflict }) => conflict).length);
const mechanicalCount = computed(() => props.result.mechanicalIssues.length);
</script>

<template>
  <p v-if="mechanicalCount > 0" class="action-status action-status-open">
    <FontAwesomeIcon :icon="icons.warning" class="button-icon" />{{ mechanicalCount }} open {{ mechanicalCount === 1 ? 'action' : 'actions' }}<template v-if="conflicts"> · {{ conflicts }} {{ conflicts === 1 ? 'conflict' : 'conflicts' }}</template></p>
  <section v-if="reminders?.length" class="action-group" aria-label="Before you play">
    <div class="action-group-heading">
      <h3>Before you play</h3>
    </div>
    <ul class="action-list">
      <li v-for="reminder in reminders" :key="reminder.field" data-reminder="true">
        <a class="issue-link" :href="characterHref({ mode: reminder.target }, characterId)"><strong>{{ reminder.label }} · </strong>{{ reminder.message }}</a>
      </li>
    </ul>
  </section>
  <section v-for="group in groups" :key="group.section" class="action-group" :aria-label="group.label">
    <div class="action-group-heading">
      <h3>{{ group.label }}</h3>
      <a class="edit-link" :href="group.section === 'spells' || group.section === 'inventory' ? characterHref({ mode: group.section }, characterId) : sectionHref('edit', group.editSection, characterId)" :aria-label="`Edit ${group.label.toLowerCase()}`">Edit</a>
    </div>
    <ul class="action-list">
      <li v-for="{ field, message, label, conflict, profile, level } in group.items" :key="field" :data-conflict="conflict" :data-profile="profile">
        <a class="issue-link" :class="{ 'required-action-link': !profile }" :href="level ? levelEditHref(characterId, level, field) : editHref(field)">
          <FontAwesomeIcon v-if="!profile" :icon="icons.warning" class="required-action-mark" aria-hidden="true" />
          <span><span v-if="!profile" class="visually-hidden">Required action. </span><strong v-if="label">{{ label }} · </strong>{{ message }}</span>
        </a>
      </li>
    </ul>
  </section>
</template>
