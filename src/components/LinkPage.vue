<script setup lang="ts">
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome';
import { onMounted, ref } from 'vue';
import { icons } from '../icons';
import type { Catalog } from '../catalog/types';
import { createAppStorage } from '../sync/app-storage';
import { createSyncClient } from '../sync/sync-client';
import { createSyncService } from '../sync/sync-service';
import { parseLinkFragment } from '../sync/tokens';
import { flashAfterNavigation } from './useFlash';


const { catalog } = defineProps<{ catalog: Catalog }>();
const error = ref('');
const working = ref(true);

const messages = {
  incomplete: 'This sync link is incomplete. Copy it again from the other device.',
  gone: "This character isn't synced anymore. Turn on sync again on the device that has it.",
  offline: "You're offline. Connect and reload this page.",
  unavailable: "Sync isn't available on this server.",
  newer: 'This character was saved by a newer version of Cauldron. Reload to update.',
  failed: 'Sync failed. Reload this page to try again.',
};

onMounted(async () => {
  const link = parseLinkFragment(location.hash);
  if (!link?.secret) { error.value = messages.incomplete; working.value = false; return; }
  const storage = createAppStorage(catalog);
  const client = createSyncClient();
  const service = createSyncService({ storage, client });
  try {
    const response = await client.get(link.id, link.secret);
    if (response.kind === 'offline') error.value = messages.offline;
    else if (response.kind === 'http') error.value = response.status === 404 ? messages.gone : response.status === 503 ? messages.unavailable : messages.failed;
    else {
      const record = storage.readRecord(response.body?.record);
      if (!record || record.id !== link.id) error.value = messages.newer;
      else {
        const result = await service.attach(link.id, link.secret, { revision: response.body.revision, updatedAt: response.body.updatedAt, record });
        if (result === 'created') flashAfterNavigation(`${record.choices.name.trim() || 'Unnamed character'} is synced to this device`);
        location.replace(`/dashboard/?character=${link.id}`);
        return;
      }
    }
  } catch {
    error.value = messages.failed;
  }
  working.value = false;
});
</script>

<template>
  <header class="app-header">
    <div class="app-shell app-header-inner"><span class="brand-lockup"><a class="wordmark" href="/"><FontAwesomeIcon :icon="icons.cauldron" class="wordmark-icon" /><span class="wordmark-stack"><span class="preview-badge" title="Cauldron is in preview and may still have bugs">Preview</span><span class="wordmark-text">Cauldron</span></span></a></span></div>
  </header>
  <main class="app-shell entry">
    <div class="entry-card">
      <template v-if="working">
        <h1>Opening your character</h1>
        <p role="status">Connecting to sync…</p>
      </template>
      <template v-else>
        <h1>Can't open this link</h1>
        <p class="error" role="alert">{{ error }}</p>
        <div class="actions"><a class="button button-primary" href="/">Go to your characters</a></div>
      </template>
    </div>
  </main>
</template>
