<script setup lang="ts">
import { computed } from 'vue';
import type { Catalog } from '../catalog/types';
import { characterCatalog } from '../catalog/character-catalog';
import { evaluateCharacter } from '../engine/character';
import { relativeTime } from '../sync/relative-time';
import type { SyncConflict } from '../sync/sync-service';
import SheetDialog from './SheetDialog.vue';

const props = defineProps<{ catalog: Catalog; conflict: SyncConflict; busy: boolean }>();
const emit = defineEmits<{ resolve: ['remote' | 'local']; close: [] }>();

const summary = (choices: SyncConflict['local']['choices'], updated: string) => ({
  name: choices.name.trim() || 'Unnamed character',
  level: evaluateCharacter(characterCatalog(props.catalog, choices), choices).totalLevel,
  updated,
});
const now = new Date();
const here = computed(() => summary(props.conflict.local.choices, props.conflict.localSavedAt ? `updated ${relativeTime(props.conflict.localSavedAt, now)}` : 'updated earlier'));
const synced = computed(() => summary(props.conflict.remote.record.choices, `updated ${relativeTime(props.conflict.remote.updatedAt, now)}`));
</script>

<template>
  <SheetDialog title="Changed on another device" label-id="sync-conflict-heading" @close="emit('close')">
    <div class="sync-body">
    <p>This character changed here and on another device since they last synced. Choose which version to keep. The other is replaced everywhere.</p>
    <dl class="sync-versions">
      <div><dt>This device</dt><dd><strong>{{ here.name }}</strong> · Level {{ here.level }} · {{ here.updated }}</dd></div>
      <div><dt>Synced</dt><dd><strong>{{ synced.name }}</strong> · Level {{ synced.level }} · {{ synced.updated }}</dd></div>
    </dl>
    </div>
    <template #footer>
      <div class="actions">
        <button type="button" class="button button-secondary" :disabled="busy" @click="emit('resolve', 'remote')">Use the synced version</button>
        <button type="button" class="button button-primary" data-autofocus :disabled="busy" @click="emit('resolve', 'local')">Keep this device's version</button>
      </div>
    </template>
  </SheetDialog>
</template>
