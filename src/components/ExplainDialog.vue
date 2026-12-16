<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import {
  countedSum, droppedReason, explanationText, partValue, signed, totalText, typeText, withoutLabel, type ExplainKey, type Explanation,
} from '../engine/explain';
import SheetDialog from './SheetDialog.vue';

const props = defineProps<{ explanation: Explanation; nested: boolean }>();
const emit = defineEmits<{ close: []; open: [key: ExplainKey]; back: [] }>();

const sections = computed(() => props.explanation.sections.map((section) => ({
  ...section,
  counted: section.parts.filter(({ dropped }) => !dropped),
  droppedParts: section.parts.filter(({ dropped }) => dropped),
})));
const body = ref<HTMLElement>();
const field = ref<HTMLTextAreaElement>();
const notice = ref('');
const fallback = ref('');
watch(() => props.explanation.key, () => {
  notice.value = '';
  fallback.value = '';
});

const focus = (selector: string) => void nextTick(() => body.value?.querySelector<HTMLElement>(selector)?.focus());
function openPart(key: ExplainKey) {
  emit('open', key);
  focus('.explain-back');
}
function back() {
  const from = props.explanation.key;
  emit('back');
  focus(`[data-opens="${from}"]`);
}
async function copy() {
  const text = explanationText(props.explanation);
  try {
    await navigator.clipboard.writeText(text);
    fallback.value = '';
    notice.value = 'Calculation copied';
  } catch {
    fallback.value = text;
    notice.value = 'Select the text and copy it';
    await nextTick();
    field.value?.focus();
    field.value?.select();
  }
}
const extra = (type: string | undefined, note: string | undefined) => [type && typeText(type as never), note].filter(Boolean).join(' · ');
</script>

<template>
  <SheetDialog :title="explanation.title" label-id="explain-title" @close="emit('close')">
    <div ref="body" class="explain-body">
      <button v-if="nested" type="button" class="button button-secondary explain-back" @click="back">Back</button>
      <section v-for="section in sections" :key="section.id" class="explain-section">
        <h3 v-if="sections.length > 1">{{ section.title }}</h3>
        <ul class="explain-parts">
          <li v-for="(part, index) in section.counted" :key="index">
            <span class="explain-name">
              <button v-if="part.opens" type="button" class="explain-link" :data-opens="part.opens" @click="openPart(part.opens)">{{ part.label }}</button>
              <a v-else-if="part.href" :href="part.href" @click="emit('close')">{{ part.label }}</a>
              <template v-else>{{ part.label }}</template>
              <small v-if="extra(part.bonusType, part.note)">{{ extra(part.bonusType, part.note) }}</small>
            </span>
            <span class="explain-value">{{ partValue(section, part) }}</span>
          </li>
        </ul>
        <p class="explain-total"><span>Total</span><strong>{{ totalText(section) }}</strong></p>
        <template v-if="section.droppedParts.length">
          <h4>Not counted</h4>
          <ul class="explain-parts explain-dropped">
            <li v-for="(part, index) in section.droppedParts" :key="index">
              <span class="explain-name">
                <a v-if="part.href" :href="part.href" @click="emit('close')">{{ part.label }}</a>
                <template v-else>{{ part.label }}</template>
                <small>{{ extra(part.bonusType, droppedReason(part, explanation.key)) }}</small>
              </span>
              <span class="explain-value">{{ partValue(section, part) }}</span>
            </li>
          </ul>
        </template>
        <p v-if="section.without !== undefined" class="explain-without">{{ withoutLabel(explanation.combat) }} {{ totalText(section, section.without) }} ({{ signed(section.total - section.without) }})</p>
        <p v-if="!section.adds" class="error" role="alert">These parts add up to {{ countedSum(section) }}, but the sheet shows {{ section.total }}. Copy the calculation and report it.</p>
      </section>
      <section v-if="explanation.situational.length" class="explain-section">
        <h4>Only in some situations</h4>
        <ul class="explain-notes"><li v-for="line in explanation.situational" :key="line">{{ line }}</li></ul>
      </section>
      <section v-if="explanation.unapplied.length" class="explain-section">
        <h4>Rules to apply yourself</h4>
        <p class="section-note">The sheet doesn't add these. Apply them when they fit.</p>
        <ul class="explain-notes"><li v-for="rule in explanation.unapplied" :key="rule.name"><strong>{{ rule.name }}</strong>: {{ rule.text }}</li></ul>
      </section>
      <textarea v-if="fallback" ref="field" class="explain-copy-text" readonly rows="8" aria-label="Calculation text" :value="fallback"></textarea>
    </div>
    <template #footer>
      <button type="button" class="button button-primary explain-copy" @click="copy">Copy calculation</button>
      <span class="section-note" role="status">{{ notice }}</span>
    </template>
  </SheetDialog>
</template>
