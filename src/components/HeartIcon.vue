<script setup lang="ts">
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome';
import { icons } from '../icons';

defineProps<{ filled: boolean }>();
</script>

<template>
  <FontAwesomeIcon :icon="filled ? icons.heartSolid : icons.heart" class="heart-icon" />
</template>
