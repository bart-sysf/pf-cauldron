<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { emptySession } from '../engine/character';
import { deferred } from './deferred';
import type { TableProps } from './useTable';

const props = defineProps<TableProps>();
/** What is being typed, until it is written to the character. */
const draft = ref<string>();
const notes = computed(() => draft.value ?? (props.choices.session ?? emptySession()).notes);

// Writing to the session recomputes the whole sheet, so wait for a pause in typing.
const later = deferred<{ session: TableProps['session']; text: string }>(({ session, text }) => {
  draft.value = undefined;
  if (session.status === 'conflict') return;
  session.choices.session = { ...(session.choices.session ?? emptySession()), notes: text };
}, 500);
function input(event: Event) {
  if (props.session.status === 'conflict') return;
  draft.value = (event.target as HTMLTextAreaElement).value.slice(0, 10000);
  later.push({ session: props.session, text: draft.value });
}

// Closing or hiding the page doesn't always blur the field first.
onMounted(() => {
  window.addEventListener('pagehide', later.flush);
  document.addEventListener('visibilitychange', later.flush);
});
onUnmounted(() => {
  window.removeEventListener('pagehide', later.flush);
  document.removeEventListener('visibilitychange', later.flush);
  later.flush();
});
</script>

<template>
  <section class="table-panel" aria-labelledby="notes-heading">
    <h2 id="notes-heading">Session notes</h2>
    <label for="session-notes" class="visually-hidden">Session notes</label>
    <textarea id="session-notes" class="session-notes" rows="6" maxlength="10000" :value="notes"
      placeholder="Names, clues, promises" @input="input" @blur="later.flush" />
  </section>
</template>
