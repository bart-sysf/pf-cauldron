<script setup lang="ts">
import { computed, ref } from 'vue';
import type { Catalog } from '../catalog/types';
import type { Inventory } from '../engine/character';
import { carried, componentAsk, componentNeeds, missingNeeds, needName, type Choice } from '../engine/spell-components';
import SheetDialog from './SheetDialog.vue';

const props = defineProps<{ catalog: Catalog; spellId: string; classId: string; inventory: Inventory | undefined; name: string }>();
const emit = defineEmits<{ cast: [choice: Choice, anyway: boolean]; close: [] }>();

const ask = computed(() => componentAsk(props.catalog, props.spellId, props.classId));
const count = ref<number | string>(Math.max(ask.value?.per?.min ?? 1, 1));
const variant = ref(0);
const countValue = computed(() => {
  const per = ask.value?.per;
  if (!per) return undefined;
  const value = Number(count.value);
  return Number.isInteger(value) && value >= per.min && value <= 99 ? value : null;
});
const choice = computed<Choice>(() => ({
  ...(typeof countValue.value === 'number' ? { count: countValue.value } : {}),
  ...(ask.value?.variants ? { variant: variant.value } : {}),
}));
const resolved = computed(() => componentNeeds(props.catalog, props.spellId, props.classId, choice.value));
const rows = computed(() => {
  const short = new Set(missingNeeds(props.inventory, resolved.value.needs).map((entry) => entry.need));
  return resolved.value.needs.map((need) => {
    const have = need.itemIds.reduce((sum, itemId) => sum + carried(props.inventory, itemId), 0);
    return { key: `${need.kind}-${need.itemIds[0]}`, missing: short.has(need), text: `${needName(props.catalog, need, 1)} · need ${need.quantity} · have ${have}` };
  });
});
const missing = computed(() => rows.value.some((row) => row.missing));
const invalid = computed(() => countValue.value === null);
const label = computed(() => {
  const text = ask.value?.per?.label ?? '';
  return text.charAt(0).toUpperCase() + text.slice(1);
});
</script>

<template>
  <SheetDialog :title="`Cast ${name}`" label-id="component-title" @close="emit('close')">
    <div class="sheet-form">
      <div v-if="ask?.per" class="field">
        <label for="component-count">{{ label }}</label>
        <input id="component-count" v-model="count" type="number" inputmode="numeric" :min="ask.per.min" max="99" step="1" />
        <p v-if="invalid" class="error" role="alert">Enter a whole number from {{ ask.per.min }} to 99.</p>
      </div>
      <fieldset v-if="ask?.variants" class="rest-presets">
        <legend>Which cost</legend>
        <label v-for="(option, index) in ask.variants" :key="option" class="rest-option">
          <input v-model="variant" type="radio" name="component-variant" :value="index" />
          <span><strong>{{ option }}</strong></span>
        </label>
      </fieldset>
      <ul v-if="rows.length" class="change-list">
        <li v-for="row in rows" :key="row.key" :class="{ error: row.missing }">{{ row.text }}</li>
      </ul>
      <p v-if="resolved.note" class="section-note">{{ resolved.note }}</p>
    </div>
    <template #footer>
      <button id="component-cast" type="button" class="button button-primary" data-autofocus :disabled="missing || invalid" @click="emit('cast', choice, false)">Cast</button>
      <button v-if="missing" id="component-cast-anyway" type="button" class="button button-secondary" :disabled="invalid" @click="emit('cast', choice, true)">Cast anyway</button>
      <button type="button" class="button button-secondary" @click="emit('close')">Cancel</button>
    </template>
  </SheetDialog>
</template>
