<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref } from 'vue';
import { sheetClosed, sheetOpened } from './useFlash';
import { trapFocus } from './useFocusTrap';

const props = defineProps<{ title: string; labelId: string; wide?: boolean }>();
const emit = defineEmits<{ close: [] }>();
const sheet = ref<HTMLElement>();
let opener: Element | null = null;

onMounted(() => {
  sheetOpened();
  opener = document.activeElement;
  void nextTick(() => sheet.value?.querySelector<HTMLElement>('[data-autofocus]')?.focus()
    ?? sheet.value?.querySelector<HTMLElement>('input, button, select, textarea')?.focus());
});
onUnmounted(() => {
  sheetClosed();
  if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
});
const close = () => emit('close');
</script>

<template>
  <div class="sheet-backdrop table-backdrop" @click.self="close">
    <div ref="sheet" class="spell-sheet table-sheet" :class="{ 'table-sheet-wide': props.wide }" role="dialog" aria-modal="true" :aria-labelledby="props.labelId"
      @keydown="trapFocus($event, sheet, close)">
      <div class="sheet-heading">
        <h2 :id="props.labelId">{{ title }}</h2>
        <button type="button" class="button button-secondary sheet-close" @click="close">Close</button>
      </div>
      <div class="sheet-scroll"><slot /></div>
      <div v-if="$slots.footer" class="sheet-footer"><slot name="footer" /></div>
    </div>
  </div>
</template>
