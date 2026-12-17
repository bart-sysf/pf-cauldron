<script setup lang="ts">
import { computed, ref, useId } from 'vue';

const props = withDefaults(defineProps<{ lines: string[]; listClass?: string }>(), { listClass: 'skill-situational' });
const folded = 3;
const open = ref(false);
const id = useId();
const shown = computed(() => open.value ? props.lines : props.lines.slice(0, folded));
</script>

<template>
  <ul v-if="lines.length" :id="id" :class="listClass">
    <li v-for="line in shown" :key="line">{{ line }}</li>
    <li v-if="lines.length > folded" class="situational-toggle">
      <button type="button" class="link-button" :aria-expanded="open" :aria-controls="id" @click="open = !open">{{ open ? 'Show fewer' : `Show all ${lines.length}` }}</button>
    </li>
  </ul>
</template>
