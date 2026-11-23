<script setup lang="ts">
import { computed, ref } from 'vue';

defineOptions({ inheritAttrs: false });

const props = defineProps<{
  id: string;
  searchLabel: string;
  options: { value: string; label: string; disabled?: boolean; title?: string }[];
  placeholder?: string;
  disabled?: boolean;
}>();
const model = defineModel<string>({ required: true });
const search = ref('');
const canSearch = computed(() => props.options.length + Number(props.placeholder !== undefined) > 4 && !props.disabled);
const query = computed(() => canSearch.value ? search.value.trim().toLocaleLowerCase() : '');
const matches = computed(() => props.options.filter(({ label }) => label.toLocaleLowerCase().includes(query.value)));
const visible = computed(() => {
  const values = new Set(matches.value.map(({ value }) => value));
  return props.options.filter(({ value }) => values.has(value) || value === model.value);
});
</script>

<template>
  <div class="select-filter">
    <input v-if="canSearch" :id="`${id}-search`" v-model="search" type="search" autocomplete="off"
      :aria-label="searchLabel" :aria-controls="id" :placeholder="searchLabel"
      @keydown.enter.prevent @keydown.escape="search = ''" />
    <select :id="id" v-model="model" v-bind="$attrs" :disabled="disabled" @change="search = ''">
      <option v-if="placeholder !== undefined" value="">{{ placeholder }}</option>
      <option v-for="option in visible" :key="option.value" :value="option.value"
        :disabled="option.disabled" :title="option.title">{{ option.label }}</option>
    </select>
    <p v-if="query" class="section-note" role="status">
      {{ matches.length === 0 ? 'No matching options.' : `${matches.length} matching ${matches.length === 1 ? 'option' : 'options'}.` }}
    </p>
  </div>
</template>

<style scoped>
.select-filter { display: grid; gap: .25rem; min-width: 0; }
.select-filter > input, .select-filter > select { max-width: 100%; min-width: 0; }
.select-filter > p { margin: 0; }
</style>
