<script setup lang="ts">
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome';
import { computed, nextTick, onMounted, ref } from 'vue';
import { icons } from '../icons';
import type { Catalog } from '../catalog/types';
import type { CharacterRecord } from '../storage/character-storage';
import { createAppStorage } from '../sync/app-storage';
import { linkError, linkMessages } from '../sync/link-messages';
import { createSyncClient } from '../sync/sync-client';
import { createSyncService, type LinkTarget } from '../sync/sync-service';
import { parseLinkFragment } from '../sync/tokens';
import { flashAfterNavigation } from './useFlash';


const { catalog } = defineProps<{ catalog: Catalog }>();
const error = ref('');
const working = ref(true);
const question = ref<{ kind: 'new' | 'unlinked'; name: string }>();
const heading = ref<HTMLElement>();
const asksNew = computed(() => question.value?.kind === 'new');

const characterName = (name: string) => name.trim() || 'Unnamed character';

let service: ReturnType<typeof createSyncService>;
let opened: { id: string; secret: string; remote: { revision: number; updatedAt?: string; record: CharacterRecord } };

async function connect(confirmed?: 'new' | 'unlinked') {
  working.value = true;
  question.value = undefined;
  const { id, secret, remote } = opened;
  const result = await service.attach(id, secret, remote, confirmed);
  if (result === 'unconfirmed') { await show(await service.inspect(id)); return; }
  if (result === 'created') flashAfterNavigation(`${characterName(remote.record.choices.name)} is synced to this device`);
  location.replace(`/dashboard/?character=${id}`);
}

async function show(target: LinkTarget) {
  if (target.kind === 'linked') { await connect(); return; }
  if (target.kind === 'unreadable') { fail(linkMessages.failed); return; }
  const name = target.kind === 'new' ? opened.remote.record.choices.name : target.name;
  question.value = { kind: target.kind, name: characterName(name) };
  working.value = false;
  await nextTick();
  heading.value?.focus();
}

function fail(message: string) {
  error.value = message;
  question.value = undefined;
  working.value = false;
}

async function confirm() {
  const kind = question.value?.kind;
  if (!kind) return;
  try {
    await connect(kind);
  } catch {
    fail(linkMessages.failed);
  }
}

onMounted(async () => {
  const link = parseLinkFragment(location.hash);
  if (!link?.secret) { fail(linkMessages.incomplete); return; }
  const storage = createAppStorage(catalog);
  const client = createSyncClient();
  service = createSyncService({ storage, client });
  try {
    const response = await client.get(link.id, link.secret);
    if (response.kind !== 'ok') { fail(linkError(response)); return; }
    const record = storage.readRecord(response.body?.record);
    if (!record || record.id !== link.id) { fail(linkMessages.newer); return; }
    opened = { id: link.id, secret: link.secret, remote: { revision: response.body.revision, updatedAt: response.body.updatedAt, record } };
    await show(await service.inspect(link.id));
  } catch {
    fail(linkMessages.failed);
  }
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
      <template v-else-if="question">
        <h1 id="link-heading" ref="heading" tabindex="-1">{{ asksNew ? 'Add this character?' : 'Connect your own character?' }}</h1>
        <template v-if="asksNew">
          <p>{{ question.name }} will be saved on this device and kept in sync. Anyone with this link can read and change it.</p>
          <div class="actions">
            <button id="link-confirm" type="button" class="button button-primary" @click="confirm">Add to this device</button>
            <a id="link-cancel" class="button button-secondary" href="/">Cancel</a>
          </div>
        </template>
        <template v-else>
          <p>{{ question.name }} is already on this device and doesn't sync now. If you connect it, anyone with this link can read every change you make, and can change your character too.</p>
          <p>Only connect if you made this link yourself, or trust the person who sent it.</p>
          <div class="actions">
            <a id="link-cancel" class="button button-primary" href="/">Don't connect</a>
            <button id="link-confirm" type="button" class="button button-secondary" @click="confirm">Connect</button>
          </div>
        </template>
      </template>
      <template v-else>
        <h1>Can't open this link</h1>
        <p class="error" role="alert">{{ error }}</p>
        <div class="actions"><a class="button button-primary" href="/">Go to your characters</a></div>
      </template>
    </div>
  </main>
</template>
