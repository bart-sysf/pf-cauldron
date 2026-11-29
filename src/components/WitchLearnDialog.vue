<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { learnWitchSpell, witchLearnOptions } from '../engine/witch';
import SheetDialog from './SheetDialog.vue';
import { ids, useInventory, type InventoryProps } from './useInventory';

const props = defineProps<InventoryProps>();
const inventory = useInventory(props);
const opened = ref(false);
const method = ref<'familiar' | 'scroll'>('familiar');
const selected = ref('');
const scrollKey = ref('');
const total = ref<number | string>('');
const choices = computed(() => witchLearnOptions(props.catalog, props.choices, props.result));
const options = computed(() => choices.value.filter(({ scrolls }) => method.value === 'familiar' || scrolls.length));
const option = computed(() => options.value.find(({ spell }) => spell.id === selected.value));
const locked = computed(() => props.session.status === 'conflict');
const close = () => { opened.value = false; };
watch(method, () => { selected.value = ''; });
watch(selected, () => { scrollKey.value = option.value?.scrolls[0]?.key ?? ''; });
function open() {
  inventory.error.value = '';
  method.value = 'familiar';
  selected.value = '';
  total.value = '';
  opened.value = true;
}
function confirm() {
  if (locked.value || !option.value || typeof total.value !== 'number') return;
  const outcome = learnWitchSpell(props.catalog, props.choices, props.result, {
    spellId: selected.value, method: method.value, checkTotal: total.value, scrollKey: scrollKey.value,
  }, ids());
  if (inventory.commitWithUndo(outcome)) close();
}

defineExpose({ open });
</script>

<template>
  <SheetDialog v-if="opened" title="Learn spell" label-id="witch-learn-heading" @close="close">
    <form id="witch-learn-form" class="sheet-form" @submit.prevent="confirm">
      <label class="field">Method
        <select v-model="method" data-autofocus>
          <option value="familiar">Familiar teaching</option>
          <option value="scroll">Use a scroll</option>
        </select>
      </label>
      <p v-if="method === 'scroll'">The scroll is consumed whether the Spellcraft check succeeds or fails.</p>
      <p v-else>Confirm the other familiar, any payment or exchange, and elapsed time at the table.</p>
      <label class="field">Spell
        <select v-model="selected" required>
          <option value="" disabled>Choose a spell</option>
          <option v-for="row in options" :key="row.spell.id" :value="row.spell.id">{{ row.spell.name }}</option>
        </select>
      </label>
      <p v-if="!options.length" role="status">No eligible spells for this method.</p>
      <template v-if="option">
        <p>Spellcraft DC {{ option.dc }} · {{ option.level }} {{ option.level === 1 ? 'hour' : 'hours' }}</p>
        <p v-if="method === 'familiar' && option.retryRank">Teaching can be retried at Spellcraft rank {{ option.retryRank }}.</p>
        <label v-if="method === 'scroll'" class="field">Carried scroll
          <select v-model="scrollKey" required>
            <option v-for="scroll in option.scrolls" :key="scroll.key" :value="scroll.key">
              {{ scroll.spellKind }} · CL {{ scroll.casterLevel }} · {{ scroll.quantity }} carried
            </option>
          </select>
        </label>
        <label class="field">Spellcraft check total <input v-model.number="total" type="number" step="1" required /></label>
      </template>
      <p v-if="inventory.error.value" role="alert">{{ inventory.error.value }}</p>
    </form>
    <template #footer>
      <button type="submit" class="button button-primary" form="witch-learn-form"
        :disabled="locked || !option || (method === 'familiar' && !!option.retryRank)">Record attempt</button>
    </template>
  </SheetDialog>
</template>
