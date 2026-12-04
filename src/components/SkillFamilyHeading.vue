<script setup lang="ts">
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome';
import { icons } from '../icons';

/** A skill family heading (Craft, Knowledge, Perform, Profession) that shows or hides the family's list. */
defineProps<{
  /** The id of the element that holds the family's skills. */
  controls: string;
  heading: string;
  /** The summary after the name, such as `21 skills` or `10 skills, 2 ranked`. */
  count: string;
  expanded: boolean;
  level: 'h2' | 'h3' | 'h4';
  headingId?: string;
}>();
defineEmits<{ toggle: [] }>();
</script>

<template>
  <component :is="level" :id="headingId" class="skill-family-heading">
    <button type="button" class="skill-family-toggle" :aria-expanded="expanded" :aria-controls="controls" @click="$emit('toggle')">
      <FontAwesomeIcon :icon="icons.chevronDown" class="skill-family-chevron" :class="{ collapsed: !expanded }" />
      <span>{{ heading }} · {{ count }}</span>
    </button>
  </component>
</template>
