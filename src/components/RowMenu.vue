<script setup lang="ts">
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome';
import { icons } from '../icons';

defineProps<{ label: string; customizable: boolean }>();
const emit = defineEmits<{ customize: []; sell: []; discard: [] }>();
</script>

<template>
  <details class="row-menu">
    <summary :aria-label="`More actions for ${label}`"><FontAwesomeIcon :icon="icons.ellipsis" /></summary>
    <div class="row-menu-panel">
      <button v-if="customizable" type="button" class="button button-secondary" @click="emit('customize')">Customize</button>
      <button type="button" class="button button-secondary" @click="emit('sell')">Sell</button>
      <button type="button" class="button button-secondary" @click="emit('discard')">Discard</button>
    </div>
  </details>
</template>
