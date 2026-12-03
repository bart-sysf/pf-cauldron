<script setup lang="ts">
import { computed, ref } from 'vue';
import type { CharacterSnapshot } from '../engine/character';
import { defaultSnapshotName, deleteSnapshot, restoreSnapshot, saveSnapshot, snapshotLimit, snapshotNameLimit, snapshotSummary } from '../engine/snapshots';
import { relativeTime } from '../sync/relative-time';
import SheetDialog from './SheetDialog.vue';
import { flash } from './useFlash';
import type { TableProps } from './useTable';
import { forgetUndo } from './useTableUndo';

const props = defineProps<Pick<TableProps, 'catalog' | 'choices' | 'session'> & { locked: boolean }>();
const list = computed(() => props.choices.snapshots ?? []);
const count = computed(() => list.value.length);
const full = computed(() => count.value >= snapshotLimit);
const name = ref(defaultSnapshotName(props.choices));
const restoring = ref<CharacterSnapshot>();
const deleting = ref<CharacterSnapshot>();
const keepCurrent = ref(false);
const keepName = ref('');
const now = new Date();
const summary = (snapshot: CharacterSnapshot) => snapshotSummary(props.catalog, snapshot);
const validName = (value: string) => value.trim().length > 0 && value.trim().length <= snapshotNameLimit;

function save() {
  if (props.locked) return;
  const choices = props.session.choices;
  const snapshots = saveSnapshot(choices, name.value, crypto.randomUUID(), new Date().toISOString());
  if (!snapshots) return;
  choices.snapshots = snapshots;
  void props.session.flush();
  flash(`Saved snapshot “${snapshots[0].name}”`);
  name.value = defaultSnapshotName(choices);
}

function openRestore(snapshot: CharacterSnapshot) {
  keepCurrent.value = !full.value;
  keepName.value = defaultSnapshotName(props.session.choices);
  restoring.value = snapshot;
}

function confirmRestore() {
  const snapshot = restoring.value;
  if (!snapshot || props.locked) return;
  const keep = keepCurrent.value ? { name: keepName.value, id: crypto.randomUUID(), savedAt: new Date().toISOString() } : undefined;
  const next = restoreSnapshot(props.session.choices, snapshot.id, keep);
  if (!next) return;
  forgetUndo();
  props.session.choices = next;
  void props.session.flush();
  name.value = defaultSnapshotName(next);
  restoring.value = undefined;
  flash(`Restored “${snapshot.name}”`);
}

function confirmDelete() {
  const snapshot = deleting.value;
  if (!snapshot || props.locked) return;
  const choices = props.session.choices;
  const snapshots = deleteSnapshot(choices, snapshot.id);
  if (snapshots) choices.snapshots = snapshots;
  else delete choices.snapshots;
  void props.session.flush();
  deleting.value = undefined;
  flash(`Deleted snapshot “${snapshot.name}”`);
}
</script>

<template>
  <section class="table-panel" aria-labelledby="snapshots-heading" data-snapshots>
    <div class="panel-heading">
      <h2 id="snapshots-heading" tabindex="-1">Snapshots</h2>
      <span class="section-note">{{ count }} of {{ snapshotLimit }}</span>
    </div>
    <p class="section-note">Save this character as it is now and roll back to it later. Snapshots sync and export with the character.</p>
    <form class="snapshot-save field" @submit.prevent="save">
      <label for="snapshot-name">Snapshot name</label>
      <input id="snapshot-name" v-model="name" type="text" :maxlength="snapshotNameLimit" autocomplete="off" />
      <button type="submit" class="button button-primary" :disabled="locked || full || !validName(name)">Save snapshot</button>
    </form>
    <p v-if="full" class="section-note">Delete a snapshot to save a new one.</p>
    <ul v-if="count" class="setting-list">
      <li v-for="snapshot in list" :key="snapshot.id" class="setting-row" :data-snapshot="snapshot.id">
        <div class="setting-text">
          <strong>{{ snapshot.name }}</strong>
          <span class="section-note">{{ summary(snapshot) }} · saved {{ relativeTime(snapshot.savedAt, now) }}</span>
        </div>
        <span class="source-actions">
          <button type="button" class="button button-secondary" :disabled="locked" @click="openRestore(snapshot)">Restore</button>
          <button type="button" class="button button-secondary" :disabled="locked" @click="deleting = snapshot">Delete</button>
        </span>
      </li>
    </ul>
  </section>

  <SheetDialog v-if="restoring" :title="`Restore ${restoring.name}?`" label-id="restore-snapshot-title" @close="restoring = undefined">
    <div class="sheet-form">
      <p>The character goes back to how it was when you saved {{ restoring.name }}: levels, choices, gold, gear, hit points, spells and notes. Homebrew sources stay as they are.</p>
      <label class="tap-mode" for="snapshot-keep">
        <input id="snapshot-keep" v-model="keepCurrent" type="checkbox" :disabled="full || locked" />
        <span>Save the current state as a snapshot first</span>
      </label>
      <p v-if="full" class="section-note">Five snapshots are saved: delete one to keep the current state.</p>
      <label v-if="keepCurrent" class="field" for="snapshot-keep-name">
        <span>Snapshot name</span>
        <input id="snapshot-keep-name" v-model="keepName" type="text" :maxlength="snapshotNameLimit" autocomplete="off" />
      </label>
    </div>
    <template #footer>
      <div class="actions">
        <button type="button" class="button button-secondary" data-autofocus @click="restoring = undefined">Cancel</button>
        <button type="button" class="button button-primary" :disabled="locked || (keepCurrent && (full || !validName(keepName)))" @click="confirmRestore">Restore</button>
      </div>
    </template>
  </SheetDialog>
  <SheetDialog v-if="deleting" :title="`Delete ${deleting.name}?`" label-id="delete-snapshot-title" @close="deleting = undefined">
    <div class="sheet-form"><p>The character itself doesn't change.</p></div>
    <template #footer>
      <div class="actions">
        <button type="button" class="button button-secondary" data-autofocus @click="deleting = undefined">Cancel</button>
        <button type="button" class="button button-primary" :disabled="locked" @click="confirmDelete">Delete</button>
      </div>
    </template>
  </SheetDialog>
</template>
