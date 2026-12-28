<script setup lang="ts">
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome';
import { computed, onMounted, onUnmounted, ref, shallowRef } from 'vue';
import type { Catalog } from '../catalog/types';
import { characterCatalog } from '../catalog/character-catalog';
import { evaluateCharacter } from '../engine/character';
import { characterHref } from '../engine/character-sections';
import { icons } from '../icons';
import type { CharacterRecord } from '../storage/character-storage';
import { createAppStorage } from '../sync/app-storage';
import { relativeTime } from '../sync/relative-time';
import { busyMessage, createSyncClient } from '../sync/sync-client';
import { parseLinkFragment } from '../sync/tokens';
import CharacterReview from './CharacterReview.vue';
import DashboardStats from './DashboardStats.vue';
import FlashNotices from './FlashNotices.vue';
import PrintSheet from './PrintSheet.vue';
import { flash } from './useFlash';

const props = defineProps<{ catalog: Catalog }>();
const storage = createAppStorage(props.catalog);
const client = createSyncClient();

const record = shallowRef<CharacterRecord>();
const updatedAt = ref('');
const error = ref('');
const loading = ref(true);
const savedId = ref('');
const printing = ref(false);
const now = ref(new Date());
const link = typeof location === 'undefined' ? null : parseLinkFragment(location.hash);

const choices = computed(() => record.value?.choices);
const catalog = computed(() => characterCatalog(props.catalog, choices.value ?? {}));
const result = computed(() => choices.value ? evaluateCharacter(catalog.value, choices.value) : undefined);
const name = computed(() => choices.value?.name.trim() || 'Unnamed character');
const identity = computed(() => {
  const current = result.value;
  if (!current || !choices.value) return '';
  return [
    current.race?.name,
    current.classBreakdown.map(({ name: className, level }) => `${className} ${level}`).join(' / '),
  ].filter(Boolean).join(' · ');
});

async function load() {
  if (!link?.token) { error.value = 'This link is incomplete.'; loading.value = false; return; }
  const response = await client.share(link.id, link.token);
  if (response.kind === 'offline') {
    // Keep showing what we have when a refresh fails while offline.
    if (!record.value) error.value = "You're offline. Connect and reload this page.";
  } else if (response.kind === 'http') {
    if (response.status === 404) { record.value = undefined; error.value = "This sheet isn't shared anymore."; }
    else if (!record.value) error.value = response.status === 503 ? "Sync isn't available on this server." : response.status === 429 ? busyMessage : 'This sheet could not be loaded. Reload to try again.';
  } else {
    const read = storage.readRecord(response.body?.record);
    if (!read || read.id !== link.id) error.value = 'This character was saved by a newer version of Cauldron. Reload to update.';
    else {
      record.value = read;
      updatedAt.value = String(response.body.updatedAt ?? '');
      error.value = '';
    }
  }
  now.value = new Date();
  loading.value = false;
}
function onVisible() {
  if (document.visibilityState === 'visible') void load();
}
onMounted(() => {
  document.addEventListener('visibilitychange', onVisible);
  void load();
});
onUnmounted(() => document.removeEventListener('visibilitychange', onVisible));

function newId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
async function saveCopy() {
  if (!choices.value) return;
  const id = newId();
  const created = await storage.create(id, structuredClone(choices.value));
  if (created.ok) {
    savedId.value = id;
    flash(`Saved a copy of ${name.value}`);
  } else {
    flash(created.message);
  }
}
const noEdit = () => '';
</script>

<template>
  <header class="app-header character-header">
    <div class="app-shell app-header-inner">
      <span class="brand-lockup"><a class="wordmark" href="/"><FontAwesomeIcon :icon="icons.cauldron" class="wordmark-icon" /><span class="wordmark-stack"><span class="preview-badge" title="Cauldron is in preview and may still have bugs">Preview</span><span class="wordmark-text">Cauldron</span></span></a></span>
      <span class="brand-divider" aria-hidden="true"></span>
      <div class="character-identity">
        <h1 v-if="record" id="character-view-heading" class="character-name">{{ name }}</h1>
        <p v-else class="character-name">Shared character</p>
        <p v-if="record && identity" class="character-line">{{ identity }}</p>
      </div>
    </div>
  </header>
  <FlashNotices />

  <main v-if="loading" class="app-shell entry" aria-busy="true">
    <p role="status">Loading the shared sheet…</p>
  </main>
  <main v-else-if="!record" class="app-shell entry">
    <div class="entry-card">
      <h1>Can't open this sheet</h1>
      <p class="error" role="alert">{{ error }}</p>
      <div class="actions"><a class="button button-primary" href="/">Go to your characters</a></div>
    </div>
  </main>
  <main v-else-if="choices && printing" class="editor editor-sheet print-page">
    <PrintSheet :catalog="catalog" :choices="choices" @close="printing = false" />
  </main>
  <main v-else-if="choices && result" class="editor editor-sheet">
    <div class="shared-actions">
      <button v-if="!savedId" type="button" class="button button-primary" @click="saveCopy">Save a copy to this device</button>
      <a v-else class="button button-primary" :href="characterHref({ mode: 'dashboard' }, savedId)">Open your copy</a>
      <button type="button" class="button button-secondary" @click="printing = true">Print sheet</button>
      <p class="shared-status" role="status">Read-only · updated {{ relativeTime(updatedAt, now) }}</p>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
    </div>
    <div class="character-workspace">
      <DashboardStats :catalog="catalog" :result="result" :choices="choices" :character-id="record.id" readonly />
      <div class="character-content">
        <CharacterReview :catalog="catalog" :result="result" :choices="choices" :character-id="record.id" :edit-href="noEdit" readonly />
      </div>
    </div>
  </main>
</template>
