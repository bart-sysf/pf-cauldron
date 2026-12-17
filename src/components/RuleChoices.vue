<script setup lang="ts">
import { computed } from 'vue';
import { ruleChoiceReason, type RuleChoiceSlot, type RuleChoiceView } from '../engine/rule-choices';
import SearchableSelect from './SearchableSelect.vue';

const props = defineProps<{ views: readonly RuleChoiceView[] }>();
const emit = defineEmits<{ choose: [id: string, index: number, value: string] }>();

const rows = computed(() => props.views.map((view) => ({
  view,
  slots: view.slots.map((slot, index) => ({
    slot, index,
    label: slot.steps ? `${slot.label} · ${slot.steps} ${slot.steps === 1 ? 'point' : 'points'}` : slot.label,
    options: [
      ...view.options.map(({ id, name, detail }) => ({
        value: id, label: name, ...(detail ? { detail } : {}),
        // A value another slot of the rule already uses can't be picked twice.
        ...(view.slots.some((other) => other !== slot && other.value === id && !other.reason) ? { disabled: true } : {}),
      })),
      ...(slot.value && !view.options.some(({ id }) => id === slot.value) ? [{ value: slot.value, label: slot.value }] : []),
    ],
  })),
})));
const reasonText = (slot: RuleChoiceSlot) => slot.reason ? ruleChoiceReason[slot.reason] : '';
</script>

<template>
  <section v-if="views.length" class="form-section rule-choices" aria-labelledby="rule-choices-heading">
    <h2 id="rule-choices-heading">Choices for your feats and traits</h2>
    <p class="section-note">Some feats and traits ask you to name something. You can change a choice at any time.</p>
    <div v-for="{ view, slots } in rows" :key="view.id" class="rule-choice">
      <h3 class="minor-heading">{{ view.sourceName }}</h3>
      <div v-for="{ slot, index, label, options } in slots" :key="slot.field" class="field">
        <label v-if="!slot.full && (!view.empty || slot.value)" :for="slot.field">{{ label }}</label>
        <p v-else class="field-label">{{ label }}</p>
        <template v-if="view.empty">
          <p class="section-note">{{ view.empty }}</p>
          <button v-if="slot.value" :id="slot.field" type="button" class="button button-quiet" @click="emit('choose', view.id, index, '')">Clear</button>
        </template>
        <p v-else-if="slot.full" class="section-note">No other option left.</p>
        <SearchableSelect v-else :id="slot.field" :model-value="slot.value" :search-label="`Search ${label.toLowerCase()}`"
          placeholder="Not chosen yet" :options="options" :aria-describedby="slot.reason ? `${slot.field}-reason` : undefined"
          @update:model-value="emit('choose', view.id, index, $event)" />
        <p v-if="slot.note && !slot.reason" class="section-note">{{ slot.note }}</p>
        <p v-if="slot.reason" :id="`${slot.field}-reason`" class="section-note error">{{ reasonText(slot) }}</p>
      </div>
    </div>
  </section>
</template>
