<script setup lang="ts">
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome';
import { onUnmounted, ref } from 'vue';
import { icons } from '../icons';

defineProps<{
  name: string;
  identity: string;
  status: string;
  statusTone: 'ok' | 'busy' | 'error';
  statusAction?: 'retry' | 'reload';
  /** The name is the page heading (dashboard). */
  heading?: boolean;
}>();
const emit = defineEmits<{ retry: []; reload: []; delete: [] }>();

const menu = ref<HTMLDetailsElement>();
function closeMenu(restoreFocus = false) {
  if (!menu.value?.open) return;
  menu.value.open = false;
  if (restoreFocus) menu.value.querySelector('summary')?.focus();
}
function onOutside(event: Event) {
  if (!menu.value?.contains(event.target as Node)) closeMenu();
}
function onToggle() {
  if (menu.value?.open) document.addEventListener('pointerdown', onOutside);
  else document.removeEventListener('pointerdown', onOutside);
}
function onFocusOut(event: FocusEvent) {
  const next = event.relatedTarget as Node | null;
  if (next && !menu.value?.contains(next)) closeMenu();
}
onUnmounted(() => document.removeEventListener('pointerdown', onOutside));
</script>

<template>
  <header class="app-header character-header">
    <div class="app-shell app-header-inner">
      <a class="wordmark" href="/"><FontAwesomeIcon :icon="icons.cauldron" class="wordmark-icon" />Cauldron</a>
      <span class="brand-divider" aria-hidden="true"></span>
      <div class="character-identity">
        <h1 v-if="heading" id="character-view-heading" tabindex="-1" class="character-name">{{ name }}</h1>
        <p v-else class="character-name">{{ name }}</p>
        <p v-if="identity" class="character-line">{{ identity }}</p>
      </div>
      <div class="sheet-end">
        <span class="sheet-status" :data-tone="statusTone" role="status">{{ status }}</span>
        <button v-if="statusAction === 'retry'" type="button" class="button button-quiet sheet-action" @click="emit('retry')">Retry</button>
        <button v-else-if="statusAction === 'reload'" type="button" class="button button-quiet sheet-action" @click="emit('reload')">Reload saved character</button>
        <details ref="menu" class="sheet-menu" @toggle="onToggle" @keydown.esc="closeMenu(true)" @focusout="onFocusOut">
          <summary aria-label="More actions"><FontAwesomeIcon :icon="icons.ellipsis" /></summary>
          <div class="sheet-menu-panel">
            <a class="delete-link" href="#delete-character" aria-haspopup="dialog" @click.prevent="closeMenu(); emit('delete')">Delete this character</a>
          </div>
        </details>
      </div>
    </div>
  </header>
</template>
