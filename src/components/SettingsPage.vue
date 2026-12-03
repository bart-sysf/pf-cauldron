<script setup lang="ts">
import { computed, onMounted, ref, toRaw } from 'vue';
import type { Catalog } from '../catalog/types';
import { characterCatalog } from '../catalog/character-catalog';
import { homebrewByteLimit, homebrewBytes, homebrewExportSchema } from '../catalog/homebrew-schema';
import { characterHref, homebrewHref } from '../engine/character-sections';
import { dashboardActions } from '../engine/dashboard-actions';
import { homebrewDocument, homebrewFileName } from '../engine/export-file';
import { homebrewId, homebrewOffers, mergeHomebrew, type HomebrewPeer, type HomebrewSource } from '../engine/homebrew';
import { reconcileActivations } from '../engine/activation';
import { setTrackTurns } from '../engine/session';
import { evaluateCharacter, type CharacterChoices } from '../engine/character';
import { download } from './download';
import SheetDialog from './SheetDialog.vue';
import CharacterSnapshots from './CharacterSnapshots.vue';
import { useTheme, type Theme } from './useTheme';
import { flash } from './useFlash';
import type { TableProps } from './useTable';
import { useInventory } from './useInventory';

const props = defineProps<TableProps & { characterId: string; baseCatalog: Catalog; peers: HomebrewPeer[] }>();
const emit = defineEmits<{ navigate: [href: string] }>();
const { theme, setTheme } = useTheme();
const themes: { id: Theme; label: string }[] = [{ id: 'system', label: 'System' }, { id: 'light', label: 'Light' }, { id: 'dark', label: 'Dark' }];

const locked = computed(() => props.session.status === 'conflict');
onMounted(() => {
  if (location.hash !== '#snapshots') return;
  const heading = document.getElementById('snapshots-heading');
  heading?.focus({ preventScroll: true });
  heading?.scrollIntoView({ block: 'start' });
});
const name = computed(() => props.choices.name.trim() || 'Unnamed character');
const house = computed(() => props.choices.house ?? {});
const trackTurns = computed(() => props.choices.trackTurns !== false);
const taps = computed(() => props.choices.optionTaps ?? 'cycle');

function save() {
  void props.session.flush();
}
function setHouse(rule: 'freeAmmo' | 'fullHpRest', on: boolean, messages: [string, string]) {
  if (locked.value) return;
  props.session.choices.house = { ...house.value, [rule]: on };
  save();
  flash(messages[on ? 0 : 1]);
}
const rarities = [
  { id: 'emerging', name: 'Emerging guns', detail: "Exotic weapons at full price. The book's default." },
  { id: 'commonplace', name: 'Commonplace guns', detail: "Martial weapons. Early firearms and their ammunition cost 25%." },
  { id: 'everywhere', name: 'Guns everywhere', detail: 'Simple weapons. All firearms and their ammunition cost 10%.' },
] as const;
const rarity = computed(() => props.choices.house?.firearms ?? 'emerging');
function chooseRarity(id: (typeof rarities)[number]['id']) {
  if (locked.value) return;
  const { firearms: _firearms, ...rest } = house.value ?? {};
  props.session.choices.house = id === 'emerging' ? rest : { ...rest, firearms: id };
  save();
  flash(`Firearms: ${rarities.find((mode) => mode.id === id)!.name}`);
}
const rules = [
  { id: 'freeAmmo', name: 'Basic ammunition is free',
    hint: "Plain arrows, bolts and bullets cost nothing in the Shop and aren't used up. Magic, masterwork and special-material ammunition still count. Firearm ammunition always counts.",
    messages: ['Basic ammunition is free', 'Basic ammunition counts again'] as [string, string] },
  { id: 'fullHpRest', name: 'Resting restores full HP',
    hint: 'Rest heals all damage instead of 1 HP per level. The Rest sheet skips the choice of rest.',
    messages: ['Resting restores full HP', 'Resting heals by level again'] as [string, string] },
] as const;

const bundled = computed(() => props.baseCatalog.manifests.filter(({ id }) => id !== 'core'));
const homebrew = computed(() => props.choices.homebrew ?? []);
const disabled = computed(() => new Set(props.choices.disabledSources ?? []));
const offers = computed(() => homebrewOffers(homebrew.value, props.peers));
const importOffers = computed(() => offers.value.filter(({ kind }) => kind === 'import'));
const updateOffers = (id: string) => offers.value.filter((offer) => offer.kind === 'update' && offer.source.id === id);
const conflictCount = (choices: CharacterChoices) =>
  dashboardActions(evaluateCharacter(characterCatalog(props.baseCatalog, choices), choices)).filter(({ conflict }) => conflict).length;
const noRoom = "This character can't hold more homebrew (max 20 sources, 100 KB).";
const fits = (sources: HomebrewSource[]) => sources.length <= 20 && homebrewBytes(sources) <= homebrewByteLimit;
function saveHomebrew(sources: HomebrewSource[] | undefined, disabledSources?: string[]) {
  props.session.choices.homebrew = sources?.length ? sources : undefined;
  if (disabledSources !== undefined) props.session.choices.disabledSources = disabledSources.length ? disabledSources : undefined;
  save();
}
function toggleSource(id: string, sourceName: string) {
  if (locked.value) return;
  const turningOff = !disabled.value.has(id);
  const next = turningOff ? [...disabled.value, id] : [...disabled.value].filter((entry) => entry !== id);
  const raw = toRaw(props.choices);
  const before = conflictCount(raw);
  const after = conflictCount({ ...raw, disabledSources: next });
  props.session.choices.disabledSources = next.length ? next : undefined;
  // A source that is off takes its item effects off the table, and keeps balances and cooldowns.
  const reconciled = reconcileActivations(characterCatalog(props.baseCatalog, toRaw(props.session.choices) as CharacterChoices), toRaw(props.session.choices) as CharacterChoices);
  if (reconciled.session !== props.session.choices.session) props.session.choices.session = reconciled.session;
  save();
  const added = after - before;
  flash(!turningOff ? `${sourceName} is on`
    : added > 0 ? `${sourceName} is off · ${added} open ${added === 1 ? 'action' : 'actions'} to fix on the dashboard`
      : `${sourceName} is off`);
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

const shop = useInventory(props);
const { inventory, debt, sellMode, sellPercent } = shop;
const shopHref = computed(() => characterHref({ mode: 'shop' }, props.characterId));
const sellModes = [
  { id: 'half', label: 'Half', message: 'Gear sells for half the listed price' },
  { id: 'full', label: 'Full', message: 'Gear sells for the full listed price' },
  { id: 'custom', label: 'Custom', message: '' },
] as const;
function toggleDebt() {
  if (locked.value) return;
  const on = !debt.value;
  shop.toggleDebt(on);
  flash(on ? 'Debt allowed · the balance may go below 0' : 'Debt off · the balance stays at 0 or more');
}
function chooseSell(mode: 'half' | 'full' | 'custom') {
  if (locked.value) return;
  shop.chooseSell(mode);
  flash(sellModes.find(({ id }) => id === mode)!.message || `Gear sells for ${sellPercent.value}% of the listed price`);
}
const customPercent = ref<number | undefined>();
function setCustom(event: Event) {
  const value = Number((event.target as HTMLInputElement).value);
  customPercent.value = value;
  if (!locked.value && Number.isInteger(value) && value >= 0 && value <= 100) shop.chooseSell('custom', value);
}

function toggleTurns() {
  if (locked.value) return;
  const next = setTrackTurns(props.catalog, props.choices as CharacterChoices, !trackTurns.value);
  props.session.choices.trackTurns = next.trackTurns;
  props.session.choices.activeStates = next.activeStates;
  props.session.choices.session = next.session;
  save();
  flash(next.trackTurns === false ? 'Turns off · manage combat options manually' : 'Turns and rounds tracked');
}
const returnComponents = computed(() => props.choices.returnComponents !== false);
function toggleReturnComponents() {
  if (locked.value) return;
  props.session.choices.returnComponents = !returnComponents.value;
  save();
  flash(props.session.choices.returnComponents ? 'Restored spells return their components' : 'Restored spells keep their components used');
}
const tapModes = [
  { id: 'cycle', name: 'Tap for this turn, again to keep on', detail: 'Tap once: on until your next turn. Tap again: kept on. A third tap: off. A long press keeps it on straight away.',
    message: 'Options: tap for this turn, again to keep on' },
  { id: 'turn', name: 'This turn only', detail: 'Every tap turns an option on until your next turn. Nothing stays on.', message: 'Options: this turn only' },
  { id: 'kept', name: 'Keep on only', detail: 'A tap turns an option on until you tap it off. Start my turn leaves options alone.', message: 'Options: keep on only' },
] as const;
function chooseTaps(id: 'cycle' | 'turn' | 'kept') {
  if (locked.value) return;
  props.session.choices.optionTaps = id;
  save();
  flash(tapModes.find((mode) => mode.id === id)!.message);
}
</script>

<template>
  <div class="editor-heading">
    <div><h1 id="character-view-heading" tabindex="-1">Settings</h1></div>
  </div>
  <div class="settings-stack">
    <CharacterSnapshots :catalog="catalog" :choices="choices" :session="session" :locked="locked" />
    <section class="table-panel" aria-labelledby="sources-heading">
      <div class="panel-heading">
        <h2 id="sources-heading" tabindex="-1">Sources</h2>
        <span class="section-note">For {{ name }}</span>
      </div>
      <p class="section-note">Choose which rules sources this character uses. Turning one off takes its content away right away. Anything already chosen from it becomes an open action on the dashboard.</p>
      <ul class="setting-list">
        <li class="setting-row on">
          <div class="setting-text"><strong>Core Rulebook</strong><span class="section-note">Always on</span></div>
        </li>
        <li v-for="manifest in bundled" :key="manifest.id" class="setting-row" :class="{ on: !disabled.has(manifest.id) }">
          <div class="setting-text"><strong :id="`source-${manifest.id}`">{{ manifest.book ?? manifest.name }}</strong></div>
          <button type="button" class="switch" :aria-pressed="!disabled.has(manifest.id)" :aria-labelledby="`source-${manifest.id}`"
            @click="toggleSource(manifest.id, manifest.book ?? manifest.name)">{{ disabled.has(manifest.id) ? 'Off' : 'On' }}</button>
        </li>
        <li v-for="source in homebrew" :key="source.id" class="setting-row" :class="{ on: !disabled.has(source.id) }" :data-source="source.id">
          <div class="setting-text">
            <strong :id="`source-${source.id}`">{{ source.name }}</strong>
            <span class="section-note">{{ entryCount(source) }} · Homebrew</span>
            <span class="source-actions">
              <a class="button button-secondary" :href="homebrewHref(characterId, source.id)">Edit</a>
              <button type="button" class="button button-secondary" @click="exportSource(source)">Export</button>
              <button type="button" class="button button-secondary" @click="deleting = source">Delete</button>
              <button v-for="offer in updateOffers(source.id)" :key="offer.peerId" type="button" class="button button-secondary"
                @click="applyMerge(offer.source, offer.peerName)">Update from {{ offer.peerName }}</button>
            </span>
          </div>
          <button type="button" class="switch" :aria-pressed="!disabled.has(source.id)" :aria-labelledby="`source-${source.id}`"
            @click="toggleSource(source.id, source.name)">{{ disabled.has(source.id) ? 'Off' : 'On' }}</button>
        </li>
        <li v-for="offer in importOffers" :key="`${offer.peerId}:${offer.source.id}`" class="setting-row">
          <div class="setting-text">
            <strong>{{ offer.source.name }}</strong>
            <span class="section-note">{{ entryCount(offer.source) }} · Homebrew on another character</span>
          </div>
          <button type="button" class="button button-secondary" @click="applyMerge(offer.source, offer.peerName)">Import from {{ offer.peerName }}</button>
        </li>
      </ul>
      <div class="source-buttons">
        <button type="button" class="button button-secondary" @click="newSource">New homebrew source</button>
        <button type="button" class="button button-secondary" @click="fileInput?.click()">Import file…</button>
        <input ref="fileInput" type="file" accept=".json,application/json" hidden @change="importFile" />
      </div>
    </section>

    <section class="table-panel" aria-labelledby="house-heading">
      <div class="panel-heading">
        <h2 id="house-heading">House rules</h2>
        <span class="section-note">For {{ name }}</span>
      </div>
      <p class="section-note">Rules your table plays differently from the Core Rulebook. They are saved with this character and travel with it.</p>
      <ul class="setting-list">
        <li v-for="rule in rules" :key="rule.id" class="setting-row" :class="{ on: house[rule.id] }">
          <div class="setting-text">
            <strong :id="`rule-${rule.id}`">{{ rule.name }}</strong>
            <span class="section-note">{{ rule.hint }}</span>
          </div>
          <button type="button" class="switch" :aria-pressed="Boolean(house[rule.id])" :aria-labelledby="`rule-${rule.id}`"
            @click="setHouse(rule.id, !house[rule.id], rule.messages)">{{ house[rule.id] ? 'On' : 'Off' }}</button>
        </li>
      </ul>
    </section>

    <section class="table-panel" aria-labelledby="combat-options-heading">
      <div class="panel-heading">
        <h2 id="combat-options-heading">Combat options</h2>
        <span class="section-note">For {{ name }}</span>
      </div>
      <ul class="setting-list">
        <li class="setting-row" :class="{ on: trackTurns }">
          <div class="setting-text">
            <strong id="rule-track-turns">Track turns and rounds</strong>
            <span class="section-note">Start encounter, Start my turn, durations in rounds and ongoing damage. With tracking off, manage combat options and durations manually.</span>
          </div>
          <button type="button" class="switch" :aria-pressed="trackTurns" aria-labelledby="rule-track-turns" @click="toggleTurns">{{ trackTurns ? 'On' : 'Off' }}</button>
        </li>
        <li class="setting-row" :class="{ on: returnComponents }">
          <div class="setting-text">
            <strong id="rule-return-components">Return components when you restore a spell</strong>
            <span class="section-note">Restoring a cast spell gives its material components back to the inventory.</span>
          </div>
          <button type="button" class="switch" :aria-pressed="returnComponents" aria-labelledby="rule-return-components" @click="toggleReturnComponents">{{ returnComponents ? 'On' : 'Off' }}</button>
        </li>
      </ul>
      <template v-if="!disabled.has('uc')">
        <p id="firearms-intro" class="section-note taps-intro">Firearms: how common guns are in your campaign.</p>
        <div class="tap-modes" role="radiogroup" aria-labelledby="firearms-intro">
          <label v-for="mode in rarities" :key="mode.id" class="tap-mode" :class="{ on: rarity === mode.id }">
            <input type="radio" name="firearm-rarity" :value="mode.id" :checked="rarity === mode.id" @change="chooseRarity(mode.id)" />
            <span><strong>{{ mode.name }}</strong><small>{{ mode.detail }}</small></span>
          </label>
        </div>
      </template>
      <template v-if="trackTurns">
        <p class="section-note taps-intro" id="taps-intro">What a tap on Power Attack, Flanking or Charge does.</p>
        <div class="tap-modes" role="radiogroup" aria-labelledby="taps-intro">
          <label v-for="mode in tapModes" :key="mode.id" class="tap-mode" :class="{ on: taps === mode.id }">
            <input type="radio" name="option-taps" :value="mode.id" :checked="taps === mode.id" @change="chooseTaps(mode.id)" />
            <span><strong>{{ mode.name }}</strong><small>{{ mode.detail }}</small></span>
          </label>
        </div>
      </template>
      <p v-else class="section-note taps-intro">Tap modes need turns. A tap turns an option on or off.</p>
    </section>

    <section class="table-panel" aria-labelledby="shop-settings-heading">
      <div class="panel-heading">
        <h2 id="shop-settings-heading">Shop</h2>
        <span class="section-note">For {{ name }}</span>
      </div>
      <p v-if="!inventory" class="section-note error prereq-note">Set starting gold in the <a :href="shopHref">Shop</a> first. Debt and the sell rate are saved with the gold.</p>
      <template v-else>
        <ul class="setting-list">
          <li class="setting-row" :class="{ on: debt }">
            <div class="setting-text">
              <strong id="rule-debt">Allow debt</strong>
              <span class="section-note">The balance may go below 0 gp. Choosing Buy with debt in the Shop turns this on.</span>
            </div>
            <button type="button" class="switch" :aria-pressed="debt" aria-labelledby="rule-debt" @click="toggleDebt">{{ debt ? 'On' : 'Off' }}</button>
          </li>
        </ul>
        <p class="section-note taps-intro" id="sell-intro">What gear sells for. Half follows the rules; trade goods always sell at full price.</p>
        <div class="seg settings-seg" role="group" aria-labelledby="sell-intro">
          <button v-for="mode in sellModes" :key="mode.id" type="button" :aria-pressed="sellMode === mode.id" @click="chooseSell(mode.id)">{{ mode.label }}</button>
        </div>
        <div v-if="sellMode === 'custom'" class="field sell-custom">
          <label for="sell-percent">Percent of the listed price</label>
          <input id="sell-percent" class="equipment-quantity" type="number" min="0" max="100" step="1"
            :value="customPercent ?? sellPercent" @input="setCustom" />
        </div>
      </template>
    </section>

    <section class="table-panel" aria-labelledby="appearance-heading">
      <div class="panel-heading">
        <h2 id="appearance-heading">Appearance</h2>
        <span class="section-note">This browser</span>
      </div>
      <div class="seg settings-seg" role="group" aria-label="Appearance">
        <button v-for="option in themes" :key="option.id" type="button" :aria-pressed="theme === option.id" @click="setTheme(option.id)">{{ option.label }}</button>
      </div>
      <p class="section-note">Also in the ⋯ menu. System follows your device.</p>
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
