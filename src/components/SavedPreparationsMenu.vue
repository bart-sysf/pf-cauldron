<script setup lang="ts">
import { nextTick, ref } from 'vue';
import type { SpellsApi } from './useSpells';

const props = defineProps<{ api: SpellsApi }>();
const open = ref(false);
const name = ref('');
const error = ref('');
const renaming = ref('');
const renameText = ref('');
const root = ref<HTMLElement>();

function toggle() {
  open.value = !open.value;
  error.value = '';
  if (open.value) void nextTick(() => document.getElementById('saved-name')?.focus());
}
function close() {
  open.value = false;
  renaming.value = '';
}
function save() {
  error.value = props.api.saveSet(name.value) ?? '';
  if (!error.value) {
    name.value = '';
    close();
  }
}
function startRename(id: string, current: string) {
  renaming.value = id;
  renameText.value = current;
}
function finishRename() {
  error.value = props.api.renameSet(renaming.value, renameText.value) ?? '';
  if (!error.value) renaming.value = '';
}
function pick(action: () => void) {
  action();
  close();
}
function onFocusOut(event: FocusEvent) {
  if (!root.value?.contains(event.relatedTarget as Node | null)) close();
}
</script>

<template>
  <div ref="root" class="saved-menu" @keydown.esc="close" @focusout="onFocusOut">
    <button type="button" class="button button-secondary" aria-haspopup="true" :aria-expanded="open" aria-controls="saved-panel" @click="toggle">
      Saved preparations ▾
    </button>
    <div v-if="open" id="saved-panel" class="saved-panel">
      <p v-if="api.prepared.value.some(({ knowledgePool }) => knowledgePool)" class="section-note">Saved sets omit temporary Knowledge Pool spells.</p>
      <form class="saved-save" @submit.prevent="save">
        <label for="saved-name">Save as</label>
        <div class="equipment-actions">
          <input id="saved-name" v-model="name" type="text" maxlength="40" autocomplete="off" placeholder="Dungeon crawl" />
          <button type="submit" class="button button-secondary">Save</button>
        </div>
      </form>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <p v-if="!api.state.value.saved.length" class="section-note">Nothing saved yet.</p>
      <ul v-else class="saved-list">
        <li v-for="set in api.state.value.saved" :key="set.id">
          <template v-if="renaming === set.id">
            <label :for="`rename-${set.id}`" class="visually-hidden">New name for {{ set.name }}</label>
            <input :id="`rename-${set.id}`" v-model="renameText" type="text" maxlength="40" @keydown.enter.prevent="finishRename" />
            <button type="button" class="button button-secondary" @click="finishRename">Done</button>
          </template>
          <template v-else>
            <strong>{{ set.name }}</strong>
            <span class="saved-actions">
              <button type="button" class="button button-secondary" :aria-label="`Load ${set.name}`" @click="pick(() => api.loadSet(set.id))">Load</button>
              <button type="button" class="button button-secondary" :aria-label="`Update ${set.name} with the current preparation`" @click="pick(() => api.updateSet(set.id))">Update</button>
              <button type="button" class="button button-secondary" :aria-label="`Rename ${set.name}`" @click="startRename(set.id, set.name)">Rename</button>
              <button type="button" class="button button-secondary" :aria-label="`Delete ${set.name}`" @click="pick(() => api.deleteSet(set.id))">Delete</button>
            </span>
          </template>
        </li>
      </ul>
    </div>
  </div>
</template>
