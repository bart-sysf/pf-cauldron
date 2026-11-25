<script setup lang="ts">
import { computed, ref } from 'vue';
import SheetDialog from './SheetDialog.vue';

export interface CureChoice { index: number; name: string; level: number; line: string }
const props = defineProps<{ cure: string; choices: CureChoice[] }>();
const emit = defineEmits<{ close: []; confirm: [index: number] }>();
const picked = ref<number>();
const ordinal = (level: number) => `${level}${level === 1 ? 'st' : level === 2 ? 'nd' : level === 3 ? 'rd' : 'th'} level`;
const groups = computed(() => [...new Set(props.choices.map(({ level }) => level))].sort((a, b) => a - b)
  .map((level) => ({ level, title: ordinal(level), entries: props.choices.filter((choice) => choice.level === level) })));
</script>

<template>
  <SheetDialog :title="`Cast ${cure}`" label-id="cure-title" @close="emit('close')">
    <div class="sheet-form">
      <p class="section-note">Give up a prepared spell that isn't a domain spell. It can be this level or higher.</p>
      <fieldset v-for="group in groups" :key="group.level" class="effect-group">
        <legend>{{ group.title }}</legend>
        <label v-for="choice in group.entries" :key="choice.index" class="effect-row">
          <input v-model="picked" type="radio" name="cure-give-up" :value="choice.index" />
          <span><strong>{{ choice.name }}</strong><small>{{ choice.line }}</small></span>
        </label>
      </fieldset>
    </div>
    <template #footer>
      <button type="button" class="button button-primary" :disabled="picked === undefined" @click="picked !== undefined && emit('confirm', picked)">Cast {{ cure }}</button>
      <button type="button" class="button button-secondary" @click="emit('close')">Cancel</button>
    </template>
  </SheetDialog>
</template>
