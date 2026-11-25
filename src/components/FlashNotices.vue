<script setup lang="ts">
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome';
import { icons } from '../icons';
import { dismiss, flashesHidden, useFlash } from './useFlash';

const { flashes, pause, resume } = useFlash();
</script>

<template>
  <div v-show="flashesHidden === 0" class="flash-region" role="status" aria-live="polite">
    <div v-for="entry in flashes" :key="entry.id" class="flash"
      @mouseenter="pause(entry.id)" @mouseleave="resume(entry.id)" @focusin="pause(entry.id)" @focusout="resume(entry.id)">
      <span class="flash-message">{{ entry.message }}</span>
      <button v-if="entry.action" type="button" class="link-button flash-action" @click="entry.action.run()">{{ entry.action.label }}</button>
      <button type="button" class="flash-close" aria-label="Dismiss" @click="dismiss(entry.id)">
        <FontAwesomeIcon :icon="icons.xmark" /></button>
    </div>
  </div>
</template>
