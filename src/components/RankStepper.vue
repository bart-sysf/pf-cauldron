<script setup lang="ts">
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome';
import { icons } from '../icons';

defineProps<{
  /** Skill name, used in the button labels. */
  name: string;
  /** Ranks added by this change. */
  added: number;
  /** False when the skill is at its cap or no ranks remain. */
  canAdd: boolean;
}>();
const emit = defineEmits<{ add: []; remove: [] }>();
</script>

<template>
  <span class="rank-stepper">
    <button type="button" class="step-button" :aria-label="`Remove a rank from ${name}`" :disabled="added <= 0" @click="emit('remove')">
      <FontAwesomeIcon :icon="icons.minus" />
    </button>
    <span class="step-value" aria-hidden="true">{{ added > 0 ? `+${added}` : '0' }}</span>
    <button type="button" class="step-button" :aria-label="`Add a rank to ${name}`" :disabled="!canAdd" @click="emit('add')">
      <FontAwesomeIcon :icon="icons.plus" />
    </button>
  </span>
</template>
