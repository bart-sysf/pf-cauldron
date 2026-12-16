<script setup lang="ts">
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome';
import { onUnmounted, ref } from 'vue';
import { icons } from '../icons';
import { hidesLocalSave, syncStatusLabels } from '../sync/relative-time';
import type { SyncStatus } from '../sync/sync-service';
import { useExplain } from './useExplain';
import { useTheme, type Theme } from './useTheme';

defineProps<{
  settingsHref?: string;
  sourcesHref?: string;
  snapshotsHref?: string;
  printHref?: string;
  name: string;
  identity: string;
  status: string;
  statusTone: 'ok' | 'busy' | 'error';
  statusAction?: 'retry' | 'reload';
  /** The name is the page heading (dashboard). */
  heading?: boolean;
  /** Set for linked characters only. */
  syncStatus?: SyncStatus;
}>();
const emit = defineEmits<{ retry: []; reload: []; delete: []; export: []; sync: []; syncStatus: [] }>();

const { theme, setTheme } = useTheme();
const { explaining, setExplaining } = useExplain();
const themes: { id: Theme; label: string }[] = [{ id: 'system', label: 'System' }, { id: 'light', label: 'Light' }, { id: 'dark', label: 'Dark' }];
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
    <div class="app-shell app-header-inner" :class="{ 'has-status-action': statusAction }">
      <span class="brand-lockup"><a class="wordmark" href="/"><FontAwesomeIcon :icon="icons.cauldron" class="wordmark-icon" /><span class="wordmark-stack"><span class="preview-badge" title="Cauldron is in preview and may still have bugs">Preview</span><span class="wordmark-text">Cauldron</span></span></a></span>
      <span class="brand-divider" aria-hidden="true"></span>
      <div class="character-identity">
        <h1 v-if="heading" id="character-view-heading" tabindex="-1" class="character-name">{{ name }}</h1>
        <p v-else class="character-name">{{ name }}</p>
        <p v-if="identity" class="character-line">{{ identity }}</p>
      </div>
      <div class="sheet-end">
        <button v-if="syncStatus" type="button" class="sync-status" :data-state="syncStatus" @click="emit('syncStatus')">
          <FontAwesomeIcon :icon="syncStatus === 'synced' ? icons.cloudCheck : syncStatus === 'offline' ? icons.cloudSlash : icons.sync" class="button-icon" :spin="syncStatus === 'syncing'" />{{ syncStatusLabels[syncStatus] }}
        </button>
        <span v-if="!hidesLocalSave(syncStatus, statusTone)" class="sheet-status" :data-tone="statusTone" role="status">{{ status }}</span>
        <button v-if="statusAction === 'retry'" type="button" class="button button-quiet sheet-action" @click="emit('retry')">Retry</button>
        <button v-else-if="statusAction === 'reload'" type="button" class="button button-quiet sheet-action" aria-label="Reload saved character" @click="emit('reload')">Reload<span class="sheet-action-more"> saved character</span></button>
        <details ref="menu" class="sheet-menu" @toggle="onToggle" @keydown.esc="closeMenu(true)" @focusout="onFocusOut">
          <summary aria-label="More actions"><FontAwesomeIcon :icon="icons.ellipsis" /></summary>
          <div class="sheet-menu-panel">
            <div class="appearance" role="group" aria-label="Appearance">
              <span class="appearance-label">Appearance</span>
              <span class="seg">
                <button v-for="option in themes" :id="`theme-${option.id}`" :key="option.id" type="button"
                  :aria-pressed="theme === option.id" @click="setTheme(option.id)">{{ option.label }}</button>
              </span>
            </div>
            <label class="switch-row explain-switch">
              <input id="explain-numbers" type="checkbox" :checked="explaining" @change="setExplaining(($event.target as HTMLInputElement).checked)" />
              <span>Explain numbers<small>Tap an underlined number to see its calculation</small></span>
            </label>
            <hr class="menu-divider" />
            <a v-if="settingsHref" class="menu-item" :href="settingsHref" @click="closeMenu()"><FontAwesomeIcon :icon="icons.gear" class="menu-icon" />Settings</a>
            <a v-if="sourcesHref" class="menu-item" :href="sourcesHref" @click="closeMenu()"><FontAwesomeIcon :icon="icons.bookOpen" class="menu-icon" />Sources</a>
            <a v-if="snapshotsHref" class="menu-item" :href="snapshotsHref" @click="closeMenu()"><FontAwesomeIcon :icon="icons.clockRotateLeft" class="menu-icon" />Snapshots</a>
            <button type="button" class="menu-item" @click="closeMenu(); emit('sync')"><FontAwesomeIcon :icon="icons.qrcode" class="menu-icon" />Sync to another device</button>
            <button type="button" class="menu-item" @click="closeMenu(); emit('export')"><FontAwesomeIcon :icon="icons.fileExport" class="menu-icon" />Export character</button>
            <a v-if="printHref" class="menu-item" :href="printHref" @click="closeMenu()"><FontAwesomeIcon :icon="icons.fileDown" class="menu-icon" />Print sheet</a>
            <hr class="menu-divider" />
            <a class="menu-item menu-item-danger" href="#delete-character" aria-haspopup="dialog" @click.prevent="closeMenu(); emit('delete')"><FontAwesomeIcon :icon="icons.trash" class="menu-icon" />Delete this character</a>
          </div>
        </details>
      </div>
    </div>
  </header>
</template>
