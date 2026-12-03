<script setup lang="ts">
import { computed, ref, toRaw } from 'vue';
import type { Catalog } from '../catalog/types';
import { characterCatalog } from '../catalog/character-catalog';
import { homebrewByteLimit, homebrewBytes, homebrewExportSchema } from '../catalog/homebrew-schema';
import { homebrewHref } from '../engine/character-sections';
import { dashboardActions } from '../engine/dashboard-actions';
import { homebrewDocument, homebrewFileName } from '../engine/export-file';
import { homebrewId, homebrewOffers, mergeHomebrew, type HomebrewPeer, type HomebrewSource } from '../engine/homebrew';
import { reconcileActivations } from '../engine/activation';
import { evaluateCharacter, type CharacterChoices } from '../engine/character';
import { groupSources, sourceGroups, type SourceGroup } from '../engine/sources';
import { download } from './download';
import SheetDialog from './SheetDialog.vue';
import { flash } from './useFlash';
import type { TableProps } from './useTable';

const props = defineProps<TableProps & { characterId: string; baseCatalog: Catalog; peers: HomebrewPeer[] }>();
const emit = defineEmits<{ navigate: [href: string] }>();

const locked = computed(() => props.session.status === 'conflict');
const name = computed(() => props.choices.name.trim() || 'Unnamed character');
const filter = ref('');
const query = computed(() => filter.value.trim().toLowerCase());
const showCore = computed(() => 'core rulebook'.includes(query.value));
const homebrew = computed(() => props.choices.homebrew ?? []);
const homebrewById = computed(() => new Map(homebrew.value.map((source) => [source.id, source])));
const disabled = computed(() => new Set(props.choices.disabledSources ?? []));
const allGroups = computed(() => groupSources(props.baseCatalog.manifests, homebrew.value, disabled.value, ''));
const groups = computed(() => {
  const visible = groupSources(props.baseCatalog.manifests, homebrew.value, disabled.value, query.value);
  if (!showCore.value || visible[0]?.id === 'rulebook') return visible;
  const rulebooks = allGroups.value.find(({ id }) => id === 'rulebook');
  return [{ ...sourceGroups[0], on: rulebooks?.on ?? 0, total: rulebooks?.total ?? 0, rows: [] }, ...visible];
});
const offers = computed(() => homebrewOffers(homebrew.value, props.peers));
const importOffers = computed(() => offers.value.filter(({ kind, source }) => kind === 'import' && source.name.toLowerCase().includes(query.value)));
const hasMatches = computed(() => showCore.value || importOffers.value.length > 0 || groups.value.some(({ rows }) => rows.length > 0));
const updateOffers = (id: string) => offers.value.filter((offer) => offer.kind === 'update' && offer.source.id === id);
const conflictCount = (choices: CharacterChoices) =>
  dashboardActions(evaluateCharacter(characterCatalog(props.baseCatalog, choices), choices)).filter(({ conflict }) => conflict).length;
const noRoom = "This character can't hold more homebrew (max 20 sources, 100 KB).";
const fits = (sources: HomebrewSource[]) => sources.length <= 20 && homebrewBytes(sources) <= homebrewByteLimit;
function saveHomebrew(sources: HomebrewSource[] | undefined, disabledSources?: string[]) {
  props.session.choices.homebrew = sources?.length ? sources : undefined;
  if (disabledSources !== undefined) props.session.choices.disabledSources = disabledSources.length ? disabledSources : undefined;
  void props.session.flush();
}
function applyDisabled(next: string[]) {
  const raw = toRaw(props.choices);
  const before = conflictCount(raw);
  const after = conflictCount({ ...raw, disabledSources: next });
  props.session.choices.disabledSources = next.length ? next : undefined;
  // A source that is off takes its item effects off the table, and keeps balances and cooldowns.
  const reconciled = reconcileActivations(characterCatalog(props.baseCatalog, toRaw(props.session.choices) as CharacterChoices), toRaw(props.session.choices) as CharacterChoices);
  if (reconciled.session !== props.session.choices.session) props.session.choices.session = reconciled.session;
  void props.session.flush();
  return after - before;
}
const conflictNotice = (added: number) => added > 0 ? ` · ${added} open ${added === 1 ? 'action' : 'actions'} to fix on the dashboard` : '';
function toggleSource(id: string, sourceName: string) {
  if (locked.value) return;
  const turningOff = !disabled.value.has(id);
  const next = turningOff ? [...disabled.value, id] : [...disabled.value].filter((entry) => entry !== id);
  const added = applyDisabled(next);
  flash(turningOff ? `${sourceName} is off${conflictNotice(added)}` : `${sourceName} is on`);
}

function setGroup(group: SourceGroup, on: boolean) {
  if (locked.value || (on ? group.on === group.total : group.on === 0)) return;
  const ids = new Set(allGroups.value.find(({ id }) => id === group.id)?.rows.map(({ id }) => id));
  const next = on ? [...disabled.value].filter((id) => !ids.has(id)) : [...new Set([...disabled.value, ...ids])];
  const added = applyDisabled(next);
  flash(on ? `${group.label}: all on` : `${group.label}: all off${conflictNotice(added)}`);
}
function newSource() {
  if (locked.value) return;
  const source: HomebrewSource = { id: homebrewId(), name: 'Homebrew', updatedAt: new Date().toISOString(), entries: [] };
  const next = [...homebrew.value.map((entry) => toRaw(entry)), source];
  if (!fits(next)) { flash(noRoom); return; }
  saveHomebrew(next);
  emit('navigate', homebrewHref(props.characterId, source.id));
}
function exportSource(source: HomebrewSource) {
  const now = new Date();
  download(`${JSON.stringify(homebrewDocument(toRaw(source), __APP_VERSION__, now), null, 2)}\n`, homebrewFileName(source.name, now));
  flash(`Exported ${source.name}`);
}
const fileInput = ref<HTMLInputElement>();
/** A source waiting for the player to confirm a replace. */
const replacing = ref<{ source: HomebrewSource; removed: string[]; from?: string }>();
function applyMerge(incoming: HomebrewSource, from?: string, confirmed = false) {
  const clean = structuredClone(toRaw(incoming));
  const merged = mergeHomebrew(homebrew.value.map((entry) => toRaw(entry)), clean);
  if (merged.kind === 'same') { flash(`${clean.name} is already up to date`); return; }
  if (merged.kind === 'replaced' && !confirmed) { replacing.value = { source: clean, removed: merged.removed, from }; return; }
  if (!fits(merged.sources)) { flash(noRoom); return; }
  saveHomebrew(merged.sources);
  flash(merged.kind === 'added' ? `Imported ${clean.name} · ${clean.entries.length} ${clean.entries.length === 1 ? 'entry' : 'entries'}`
    : `Updated ${clean.name}${from ? ` from ${from}` : ''}`);
}
function confirmReplace() {
  const pending = replacing.value;
  replacing.value = undefined;
  if (pending && !locked.value) applyMerge(pending.source, pending.from, true);
}
async function importFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file || locked.value) return;
  let parsed;
  try {
    parsed = homebrewExportSchema.safeParse(JSON.parse(await file.text()));
  } catch {
    parsed = undefined;
  }
  if (!parsed?.success) { flash("This file isn't a Cauldron homebrew export."); return; }
  applyMerge(parsed.data.source as HomebrewSource);
}
const deleting = ref<HomebrewSource>();
const deletingItems = computed(() => {
  const source = deleting.value;
  if (!source) return 0;
  const ids = new Set(source.entries.filter(({ kind }) => kind === 'item').map(({ id }) => id));
  return (props.choices.inventory?.entries ?? []).filter(({ itemId }) => ids.has(itemId)).length;
});
function confirmDelete() {
  const source = deleting.value;
  deleting.value = undefined;
  if (!source || locked.value) return;
  saveHomebrew(homebrew.value.filter(({ id }) => id !== source.id).map((entry) => toRaw(entry)),
    [...disabled.value].filter((id) => id !== source.id));
  flash(`Deleted ${source.name}`);
}
const entryCount = (source: HomebrewSource) => `${source.entries.length} ${source.entries.length === 1 ? 'entry' : 'entries'}`;

</script>

<template>
  <div class="editor-heading">
    <div>
      <h1 id="character-view-heading" tabindex="-1">Sources</h1>
      <p class="section-note">For {{ name }}</p>
      <p class="section-note">Choose which rules sources this character uses. Turning one off takes its content away right away. Anything already chosen from it becomes an open action on the dashboard.</p>
    </div>
  </div>
  <div class="settings-stack sources-stack">
    <div class="field">
      <label for="source-filter">Find a source</label>
      <input id="source-filter" v-model="filter" type="search" autocomplete="off" />
    </div>
    <p v-if="!hasMatches" class="section-note">No sources match "{{ filter }}".</p>
    <section v-for="group in groups" :key="group.id" class="table-panel" :aria-labelledby="`source-group-${group.id}`">
      <div class="panel-heading source-group-heading">
        <h2 :id="`source-group-${group.id}`">{{ group.label }}</h2>
        <span class="section-note">{{ group.on }} of {{ group.total }} on</span>
        <span class="source-group-actions">
          <button type="button" class="button button-secondary" :disabled="locked || group.on === group.total" @click="setGroup(group, true)">Turn all on</button>
          <button type="button" class="button button-secondary" :disabled="locked || group.on === 0" @click="setGroup(group, false)">Turn all off</button>
        </span>
      </div>
      <ul v-if="(group.id === 'rulebook' && showCore) || group.rows.length || (group.id === 'homebrew' && importOffers.length)" class="setting-list">
        <li v-if="group.id === 'rulebook' && showCore" class="setting-row on">
          <div class="setting-text"><strong>Core Rulebook</strong><span class="section-note">Always on</span></div>
        </li>
        <li v-for="row in group.rows" :key="row.id" class="setting-row" :class="{ on: row.on }" :data-source="row.homebrew ? row.id : undefined">
          <div class="setting-text">
            <strong :id="`source-${row.id}`">{{ row.name }}</strong>
            <template v-if="row.homebrew">
              <span class="section-note">{{ entryCount(homebrewById.get(row.id)!) }} · Homebrew</span>
              <span class="source-actions">
                <a class="button button-secondary" :href="homebrewHref(characterId, row.id)">Edit</a>
                <button type="button" class="button button-secondary" @click="exportSource(homebrewById.get(row.id)!)">Export</button>
                <button type="button" class="button button-secondary" @click="deleting = homebrewById.get(row.id)">Delete</button>
                <button v-for="offer in updateOffers(row.id)" :key="offer.peerId" type="button" class="button button-secondary"
                  @click="applyMerge(offer.source, offer.peerName)">Update from {{ offer.peerName }}</button>
              </span>
            </template>
          </div>
          <button type="button" class="switch" :disabled="locked" :aria-pressed="row.on" :aria-labelledby="`source-${row.id}`"
            @click="toggleSource(row.id, row.name)">{{ row.on ? 'On' : 'Off' }}</button>
        </li>
        <template v-if="group.id === 'homebrew'">
          <li v-for="offer in importOffers" :key="`${offer.peerId}:${offer.source.id}`" class="setting-row">
            <div class="setting-text">
              <strong>{{ offer.source.name }}</strong>
              <span class="section-note">{{ entryCount(offer.source) }} · Homebrew on another character</span>
            </div>
            <button type="button" class="button button-secondary" @click="applyMerge(offer.source, offer.peerName)">Import from {{ offer.peerName }}</button>
          </li>
        </template>
      </ul>
      <div v-if="group.id === 'homebrew'" class="source-buttons">
        <button type="button" class="button button-secondary" @click="newSource">New homebrew source</button>
        <button type="button" class="button button-secondary" @click="fileInput?.click()">Import file…</button>
        <input ref="fileInput" type="file" accept=".json,application/json" hidden @change="importFile" />
      </div>
    </section>
  </div>

  <SheetDialog v-if="deleting" :title="`Delete ${deleting.name}?`" label-id="delete-source-title" @close="deleting = undefined">
    <div class="sheet-form"><p>Delete {{ deleting.name }}? Its {{ deleting.entries.length }} {{ deleting.entries.length === 1 ? 'entry is' : 'entries are' }} removed from this character.<template v-if="deletingItems"> {{ deletingItems }} inventory {{ deletingItems === 1 ? 'item' : 'items' }} from it will need to be removed.</template></p></div>
    <template #footer>
      <div class="actions">
        <button type="button" class="button button-secondary" data-autofocus @click="deleting = undefined">Cancel</button>
        <button type="button" class="button button-primary" @click="confirmDelete">Delete</button>
      </div>
    </template>
  </SheetDialog>
  <SheetDialog v-if="replacing" title="Replace homebrew source" label-id="replace-source-title" @close="replacing = undefined">
    <div class="sheet-form">
    <p>Replace {{ replacing.source.name }} with the version in {{ replacing.from ? `${replacing.from}'s character` : 'this file' }}?</p>
    <template v-if="replacing.removed.length">
      <p>These entries disappear:</p>
      <ul><li v-for="entry in replacing.removed" :key="entry">{{ entry }}</li></ul>
    </template>
    </div>
    <template #footer>
      <div class="actions">
        <button type="button" class="button button-secondary" data-autofocus @click="replacing = undefined">Cancel</button>
        <button type="button" class="button button-primary" @click="confirmReplace">Replace</button>
      </div>
    </template>
  </SheetDialog>
</template>
