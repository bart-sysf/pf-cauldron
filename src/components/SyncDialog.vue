<script setup lang="ts">
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome';
import { computed, ref, watch } from 'vue';
import { renderSVG } from 'uqr';
import { icons } from '../icons';
import type { SyncLink } from '../storage/character-storage';
import { relativeTime, syncStatusLabels } from '../sync/relative-time';
import type { SyncStatus } from '../sync/sync-service';
import { shareData } from '../sync/share';
import { editLink, viewLink } from '../sync/tokens';
import SheetDialog from './SheetDialog.vue';

const props = defineProps<{
  name: string;
  link: SyncLink | undefined;
  status: SyncStatus | undefined;
  lastSyncedAt: string | null;
  busy: boolean;
  error: string;
  saveLabel?: string;
  saveTone?: 'ok' | 'busy' | 'error';
}>();
const emit = defineEmits<{ enable: []; stop: []; close: [] }>();

const confirming = ref(false);
const notice = ref('');
watch(() => props.link === undefined, () => { confirming.value = false; });
const shown = ref<Record<string, boolean>>({});
const inputs = ref<Record<string, HTMLInputElement | null>>({});
const origin = typeof location === 'undefined' ? '' : location.origin;

const edit = computed(() => props.link ? editLink(origin, props.link.id, props.link.writeSecret) : '');
const view = computed(() => props.link ? viewLink(origin, props.link.id, props.link.readToken) : '');
const statusLine = computed(() => {
  const label = syncStatusLabels[props.status ?? 'synced'];
  return props.status && props.status !== 'synced' ? label : `${label} · ${relativeTime(props.lastSyncedAt, new Date())}`;
});
const qr = (url: string) => renderSVG(url, { ecc: 'M', border: 2, pixelSize: 8, whiteColor: '#ffffff', blackColor: '#000000' });
const canShare = (url: string, key: string) => typeof navigator !== 'undefined' && navigator.canShare?.(shareData(props.name, url, key)) === true;

async function copy(url: string, key: string) {
  try {
    await navigator.clipboard.writeText(url);
    notice.value = 'Link copied';
  } catch {
    inputs.value[key]?.select();
    notice.value = 'Select the link and copy it';
  }
}
async function share(url: string, key: string) {
  try {
    await navigator.share(shareData(props.name, url, key));
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return;
    await copy(url, key);
  }
}
const links = computed(() => [
  { key: 'edit', url: edit.value, label: 'edit link', qrLabel: 'QR code for the edit link' },
  { key: 'view', url: view.value, label: 'read-only link', qrLabel: 'QR code for the read-only link' },
]);
</script>

<template>
  <SheetDialog title="Sync to another device" label-id="sync-dialog-heading" @close="emit('close')">
    <div v-if="!link" class="sync-body">
      <p>Sync keeps this character up to date on your other devices. Cauldron stores the character on its server under a secret link. No account or personal details are needed.</p>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <div class="actions">
        <button type="button" class="button button-primary" data-autofocus :disabled="busy" @click="emit('enable')">{{ busy ? 'Turning on…' : 'Turn on sync' }}</button>
      </div>
    </div>

    <div v-else-if="confirming" class="sync-body">
      <p>Stop syncing <strong>{{ name }}</strong>? The synced copy is deleted from the server and every link stops working. Each device keeps its own copy.</p>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <div class="actions">
        <button type="button" class="button button-danger" :disabled="busy" @click="emit('stop')">Stop syncing</button>
        <button type="button" class="button button-secondary" data-autofocus :disabled="busy" @click="confirming = false">Cancel</button>
      </div>
    </div>

    <div v-else class="sync-body">
      <p class="sync-status-line" role="status"><FontAwesomeIcon :icon="status === 'synced' || !status ? icons.cloudCheck : icons.sync" class="button-icon" />{{ statusLine }}</p>
      <p v-if="saveLabel" class="sync-status-line sync-local" :data-tone="saveTone"><FontAwesomeIcon :icon="saveTone === 'error' ? icons.warning : icons.check" class="button-icon" />{{ saveLabel === 'Saved' ? 'Saved on this device' : saveLabel }}</p>
      <section v-for="(entry, index) in links" :key="entry.key" class="sync-link" :class="{ 'sync-link-secondary': index === 1 }">
        <component :is="index === 0 ? 'div' : 'details'" class="sync-link-panel">
          <component :is="index === 0 ? 'h3' : 'summary'" class="sync-link-heading">{{ index === 0 ? 'Edit link' : 'Read-only link' }}</component>
          <p class="sync-note">{{ index === 0
            ? 'Open this on your phone or tablet. Anyone with this link can change this character, so keep it to your own devices.'
            : 'Anyone with this link can view the sheet but not change it.' }}</p>
          <figure v-if="shown[entry.key]" class="sync-qr" role="img" :aria-label="entry.qrLabel" v-html="qr(entry.url)"></figure>
          <input :ref="(element) => { inputs[entry.key] = element as HTMLInputElement | null; }" class="sync-url" type="text" readonly :value="entry.url" :aria-label="`${entry.label} text`" @focus="($event.target as HTMLInputElement).select()" />
          <div class="actions">
            <button type="button" class="button button-secondary" :aria-expanded="Boolean(shown[entry.key])" @click="shown[entry.key] = !shown[entry.key]"><FontAwesomeIcon :icon="icons.qrcode" class="button-icon" />{{ shown[entry.key] ? 'Hide QR code' : 'Show QR code' }}</button>
            <button type="button" class="button button-secondary" @click="copy(entry.url, entry.key)"><FontAwesomeIcon :icon="icons.copy" class="button-icon" />Copy link</button>
            <button v-if="canShare(entry.url, entry.key)" type="button" class="button button-secondary" @click="share(entry.url, entry.key)"><FontAwesomeIcon :icon="icons.share" class="button-icon" />Share</button>
          </div>
        </component>
      </section>
      <p v-if="notice" class="sync-notice" role="status">{{ notice }}</p>
      <div class="actions sync-stop">
        <button type="button" class="button button-danger" @click="confirming = true; notice = ''">Stop syncing</button>
      </div>
    </div>
  </SheetDialog>
</template>
