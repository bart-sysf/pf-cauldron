<script setup lang="ts">
import { computed } from 'vue';
import { emptySession } from '../engine/character';
import type { TableProps } from './useTable';

const props = defineProps<TableProps>();
const notes = computed(() => (props.choices.session ?? emptySession()).notes);
function input(event: Event) {
  if (props.session.status === 'conflict') return;
  const text = (event.target as HTMLTextAreaElement).value.slice(0, 10000);
  props.session.choices.session = { ...(props.choices.session ?? emptySession()), notes: text };
}
</script>

<template>
  <section class="table-panel" aria-labelledby="notes-heading">
    <h2 id="notes-heading">Session notes</h2>
    <label for="session-notes" class="visually-hidden">Session notes</label>
    <textarea id="session-notes" class="session-notes" rows="6" maxlength="10000" :value="notes"
      placeholder="Names, clues, promises" @input="input" />
  </section>
</template>
