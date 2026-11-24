<script setup lang="ts">
import SearchableSelect from './SearchableSelect.vue';
import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef } from 'vue';
import type { Catalog } from '../catalog/types';
import {
  applyChoice, characterSteps, createCharacter, evaluateCharacter, rulesetVersion,
  type CharacterChoices, type CharacterStep,
} from '../engine/character';
import {
  characterHref, characterRoute, choiceGroupsForSection, sectionForField, sectionHref, sectionLabels, type CharacterView,
} from '../engine/character-sections';
import type { ChoiceCommand } from '../engine/choices';
import { levelCap } from '../engine/progression';
import { applySkillAllocation } from '../engine/skill-allocation';
import { createCharacterStorage } from '../storage/character-storage';
import { createDraftSession, type DraftSession } from '../storage/draft-session';
import AbilityEditor from './AbilityEditor.vue';
import CharacterActions from './CharacterActions.vue';
import CharacterReview from './CharacterReview.vue';
import ChoiceEditor from './ChoiceEditor.vue';
import ProfileContext from './ProfileContext.vue';
import SkillsEditor from './SkillsEditor.vue';
import LevelUp from './LevelUp.vue';
import EquipmentManager from './EquipmentManager.vue';

const { catalog } = defineProps<{ catalog: Catalog }>();
const storage = createCharacterStorage({
  rulesetVersion,
  sourceVersions: Object.fromEntries(catalog.manifests.map((manifest) => [manifest.id, manifest.version])),
});
type RosterResult = Awaited<ReturnType<typeof storage.list>>;

const phase = ref<'loading' | 'roster' | 'missing' | 'error' | 'character'>('loading');
const view = ref<CharacterView>({ mode: 'dashboard' });
const destination = ref<CharacterView>({ mode: 'dashboard' });
const roster = shallowRef<RosterResult>();
const accessMessage = ref('');
const active = shallowRef<DraftSession>();
const sessions = new Map<string, DraftSession>();
const blank = createCharacter();
const choices = computed({
  get: () => active.value?.choices ?? blank,
  set: (value: CharacterChoices) => {
    if (active.value) active.value.choices = value;
  },
});
const deityId = computed({
  get: () => choices.value.deityId ?? '',
  set: (id: string) => { choices.value.deityId = id; },
});
const current = computed(() => evaluateCharacter(catalog, choices.value));
const activeId = computed(() => active.value?.id ?? '');
const section = computed(() => 'section' in view.value ? view.value.section : undefined);
const stepIndex = computed(() => section.value ? characterSteps.indexOf(section.value) : -1);
const sectionGroups = computed(() => section.value ? choiceGroupsForSection(current.value.choiceGroups, section.value) : []);
const choiceEditor = ref<InstanceType<typeof ChoiceEditor>>();
const activeGroup = ref('');
const inspectorTarget = ref<HTMLElement>();
const jumpReturn = shallowRef<HTMLElement>();
const deleteDialog = ref<HTMLDialogElement>();
const deleting = ref(false);
const deleteError = ref('');
const issue = (field: string) => [...current.value.issues, ...current.value.optionalConflicts].find((entry) => entry.field === field)?.message;
const committed = computed(() => choices.value.advancement.length > 0);
const lockedSection = computed(() => committed.value && section.value && section.value !== 'information');
const favoredCount = computed(() => catalog.races.find(({ id }) => id === choices.value.raceId)?.favoredClassCount ?? 1);
const dashboardHref = computed(() => characterHref({ mode: 'dashboard' }, activeId.value));
const resumeHref = computed(() => {
  const unresolved = current.value.mechanicalIssues.map(({ field }) => sectionForField(field, current.value.choiceGroups));
  const next = choices.value.creationStep ?? characterSteps.find((step) => unresolved.includes(step));
  return next && sectionHref('create', next, activeId.value);
});
const pendingSkills = computed(() => Object.keys(active.value?.pendingRanks ?? {}).length > 0);
const levelUpBlock = computed(() => {
  if (current.value.totalLevel >= levelCap) return 'This character has reached the level 20 cap.';
  if (active.value?.status === 'conflict') return 'Reload the saved character to resolve the current save conflict.';
  if (pendingSkills.value) return 'Apply or cancel pending skill ranks first.';
  if (active.value?.revision == null || active.value.status === 'unsaved') return 'Save this character first.';
  if (choices.value.creationStep !== null) return 'Finish the character creation steps first.';
  if (!current.value.characterClass?.progression || current.value.abilities.con.modifier === null || current.value.mechanicalIssues.length) {
    return 'Resolve the remaining mechanical choices first.';
  }
});
const levelUpHref = computed(() => characterHref({ mode: 'level-up' }, activeId.value));
const equipmentHref = computed(() => characterHref({ mode: 'equipment' }, activeId.value));
const destinationTitle = computed(() => destination.value.mode === 'dashboard' ? 'Dashboard'
  : destination.value.mode === 'level-up' ? 'Choose a character to level up'
    : destination.value.mode === 'equipment' ? 'Choose a character for equipment'
    : 'section' in destination.value ? `Choose a character for ${sectionLabels[destination.value.section]}` : 'Dashboard');
const saveLabel = computed(() => ({
  saved: 'Saved on this browser', saving: 'Saving…', unsaved: 'Changes unsaved', conflict: 'Save conflict',
})[active.value?.status ?? 'unsaved']);
const saveState = computed<{ label: string; tone: 'ok' | 'busy' | 'error'; action?: 'retry' | 'reload' }>(() => {
  const session = active.value;
  if (session?.status === 'saved') return { label: 'Saved', tone: 'ok' };
  if (session?.status === 'conflict') return { label: 'Save conflict', tone: 'error', action: 'reload' };
  if (session?.status === 'unsaved' && session.message) return { label: 'Not saved', tone: 'error', action: 'retry' };
  return { label: 'Saving…', tone: 'busy' };
});
const sheetMenu = ref<HTMLDetailsElement>();
function closeMenu(restoreFocus = false) {
  if (!sheetMenu.value?.open) return;
  sheetMenu.value.open = false;
  if (restoreFocus) sheetMenu.value.querySelector('summary')?.focus();
}
function onMenuOutside(event: Event) {
  if (!sheetMenu.value?.contains(event.target as Node)) closeMenu();
}
function onMenuToggle() {
  if (sheetMenu.value?.open) document.addEventListener('pointerdown', onMenuOutside);
  else document.removeEventListener('pointerdown', onMenuOutside);
}
function onMenuFocusOut(event: FocusEvent) {
  const next = event.relatedTarget as Node | null;
  if (next && !sheetMenu.value?.contains(next)) closeMenu();
}
onUnmounted(() => document.removeEventListener('pointerdown', onMenuOutside));
const appearance = [
  { key: 'hair', label: 'Hair' }, { key: 'height', label: 'Height' }, { key: 'age', label: 'Age' },
  { key: 'eyes', label: 'Eyes' }, { key: 'weight', label: 'Weight' },
] as const;

const characterName = (name: string) => name.trim() || 'Unnamed character';
const rosterRows = computed(() => {
  if (roster.value?.status !== 'listed') return [];
  return roster.value.characters.map(({ id, choices }) => {
    const { race, totalLevel, classBreakdown, issues } = evaluateCharacter(catalog, choices);
    const classes = classBreakdown.map(({ name, level }) => `${name} ${level}`).join(' / ');
    return {
      id, name: characterName(choices.name),
      details: [race?.name, `Level ${totalLevel}`, classes].filter(Boolean).join(' · '),
      outstanding: issues.length,
    };
  }).sort((left, right) => left.name.localeCompare(right.name)
    || (left.id < right.id ? -1 : left.id === right.id ? 0 : 1),
  );
});
const nameCounts = computed(() => {
  const counts = new Map<string, number>();
  for (const row of rosterRows.value) {
    counts.set(row.name, (counts.get(row.name) ?? 0) + 1);
  }
  return counts;
});

function distinguishingId(row: { id: string; name: string }) {
  let size = Math.min(8, row.id.length);
  const peers = rosterRows.value.filter(({ name, id }) => id !== row.id && name === row.name);
  while (size < row.id.length && peers.some(({ id }) => id.slice(0, size) === row.id.slice(0, size))) size++;
  return row.id.slice(0, size);
}

function title(text: string) {
  document.title = `${text} · FeatForge`;
}

function focusHeading() {
  document.getElementById('character-view-heading')?.focus();
}

async function focusCorrection(field: string, navigation: number) {
  if (await choiceEditor.value?.focusField(field)) return;
  if (navigation !== routeSequence) return;
  const targets: Record<string, string> = {
    name: 'character-name', race: 'character-race', deity: 'character-deity',
    alignment: 'character-alignment', class: 'character-class', skills: 'skills-budget',
    'favored-classes': 'character-favored-1', 'divine-concept': 'character-divine-concept',
    gender: 'character-gender', handedness: 'character-handedness', region: 'character-region',
    bio: 'character-bio', age: 'character-age', hair: 'character-hair', height: 'character-height',
    eyes: 'character-eyes', weight: 'character-weight',
  };
  const target = document.getElementById(targets[field] ?? field);
  target?.closest('details')?.setAttribute('open', '');
  if (target && !target.matches(':disabled')) target.focus();
  else focusHeading();
}

type Journey = 'checkpoint' | 'finish';
let routeSequence = 0;

async function showLocation({ journey, focus = true, reload = false }: {
  journey?: Journey; focus?: boolean; reload?: boolean;
} = {}) {
  deleteDialog.value?.close();
  const navigation = ++routeSequence;
  const url = new URL(location.href);
  const route = characterRoute(url);
  accessMessage.value = '';
  const previous = active.value;
  if (route.kind === 'character') {
    let session = reload ? undefined : sessions.get(route.id);
    if (!session) {
      phase.value = 'loading';
      const result = await storage.load(route.id);
      if (navigation !== routeSequence) return;
      if (result.status !== 'restored') {
        active.value = undefined;
        phase.value = result.status === 'missing' ? 'missing' : 'error';
        accessMessage.value = result.status === 'recovery' ? result.reason : result.status === 'error' ? result.message : '';
        title(result.status === 'missing' ? 'Character missing' : 'Character unavailable');
        await nextTick();
        if (focus && navigation === routeSequence) focusHeading();
        return;
      }
      sessions.get(route.id)?.stop();
      session = createDraftSession(storage, route.id, result.record.choices, result.revision);
      sessions.set(route.id, session);
    }
    if (previous !== session || view.value.mode !== route.view.mode
        || ('section' in route.view && route.view.section !== section.value)) {
      activeGroup.value = '';
      jumpReturn.value = undefined;
    }
    active.value = session;
    view.value = route.view;
    phase.value = 'character';
    if (journey === 'checkpoint' && route.view.mode === 'create') session.choices.creationStep = route.view.section;
    if (journey === 'finish') session.choices.creationStep = null;
    title(route.view.mode === 'level-up' ? 'Level up' : route.view.mode === 'equipment' ? 'Equipment' : section.value ? sectionLabels[section.value] : characterName(session.choices.name));
    await nextTick();
    if (navigation !== routeSequence) return;
    if (route.field) await focusCorrection(route.field, navigation);
    else if (focus) focusHeading();
    return;
  }

  active.value = undefined;
  phase.value = 'loading';
  destination.value = route.kind === 'choose' || route.kind === 'legacy' ? route.view : { mode: 'dashboard' };
  await Promise.all([...sessions.values()].map(({ settled }) => settled()));
  if (navigation !== routeSequence) return;
  const list = await storage.list();
  if (navigation !== routeSequence) return;
  roster.value = list;

  if (route.kind === 'legacy' && list.status === 'listed' && list.characters.length === 1) {
    history.replaceState(null, '', characterHref(route.view, list.characters[0].id));
    await showLocation({ focus });
    return;
  }
  if (route.kind === 'roster' && url.hash) history.replaceState(null, '', '/');
  phase.value = 'roster';
  title(destinationTitle.value);
  await nextTick();
  if (focus && navigation === routeSequence) focusHeading();
}

function navigate(href: string, journey?: Journey) {
  if (href !== location.pathname + location.search + location.hash) history.pushState(null, '', href);
  void showLocation({ journey });
}

function onLink(event: MouseEvent) {
  if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  if (!(event.target instanceof Element)) return;
  const anchor = event.target.closest<HTMLAnchorElement>('a[href]');
  if (!anchor || (anchor.target && anchor.target !== '_self') || anchor.hasAttribute('download')) return;
  const url = new URL(anchor.href);
  if (url.origin !== location.origin || url.hash || characterRoute(url).kind === 'unknown') return;
  event.preventDefault();
  const journey = anchor.dataset.journey;
  navigate(url.pathname + url.search, journey === 'checkpoint' || journey === 'finish' ? journey : undefined);
}

function onHistory() {
  void showLocation();
}

function beforeUnload(event: BeforeUnloadEvent) {
  if (![...sessions.values()].some(({ pendingRanks }) => Object.keys(pendingRanks).length)) return;
  event.preventDefault();
  event.returnValue = true;
}

onMounted(() => {
  document.addEventListener('click', onLink);
  window.addEventListener('popstate', onHistory);
  window.addEventListener('beforeunload', beforeUnload);
  void showLocation({ focus: false });
});
onUnmounted(() => {
  document.removeEventListener('click', onLink);
  window.removeEventListener('popstate', onHistory);
  window.removeEventListener('beforeunload', beforeUnload);
  sessions.forEach(({ stop }) => stop());
});

function openNew() {
  const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
  const session = createDraftSession(storage, id, createCharacter(), null);
  sessions.set(id, session);
  void session.flush();
  navigate(sectionHref('create', 'information', id));
}

function stepHref(step: CharacterStep) {
  return sectionHref('create', step, activeId.value);
}

function editHref(field: string) {
  return sectionHref('edit', sectionForField(field, current.value.choiceGroups), activeId.value, field);
}

async function selectChoice(command: ChoiceCommand) {
  if (committed.value) return;
  const picks = applyChoice(choices.value, current.value, command);
  if (!picks) return;
  choices.value.picks = picks;
  const next = current.value.choiceGroups.flatMap(({ slots }) => slots).find(({ id }) => id === command.slotId);
  const selected = 'optionId' in command && next?.selected.find(({ id }) => id === command.optionId);
  await nextTick();
  const focus = selected || next;
  if (focus && await choiceEditor.value?.focusField(focus.field)) return;
  document.getElementById('choice-search')?.focus();
}

function chooseFavored(index: number, id: string) {
  const next = Array.from({ length: favoredCount.value }, (_, position) => choices.value.favoredClassIds[position] ?? '');
  next[index] = id;
  if (!next.some(Boolean)) choices.value.favoredClassIds = [];
  else choices.value.favoredClassIds = next;
  if (next.some(Boolean) && !next.includes(choices.value.classId) && choices.value.picks['favored-benefit']?.length) {
    const picks = { ...choices.value.picks };
    delete picks['favored-benefit'];
    choices.value.picks = picks;
  }
}

function levelApplied() {
  if (view.value.mode !== 'level-up') return;
  history.replaceState(null, '', dashboardHref.value);
  void showLocation();
}

function cancelRanks() {
  if (!active.value) return;
  active.value.pendingRanks = {};
  active.value.skillMessage = '';
  document.getElementById('skills-budget')?.focus();
}

function applyRanks(session: DraftSession) {
  const ranks = applySkillAllocation(catalog, session.choices, session.pendingRanks);
  if (!ranks) {
    session.skillMessage = 'This purchase no longer fits the current skill budget. Adjust the pending ranks and try again.';
    return false;
  }
  session.pendingRanks = {};
  session.skillMessage = '';
  session.choices.skillRanks = ranks;
  return true;
}

function save({ ranksOnly = false } = {}) {
  const session = active.value;
  if (!session || session.status === 'conflict') return;
  if (pendingSkills.value) {
    if (!applyRanks(session)) return;
    if (ranksOnly) document.getElementById('skills-budget')?.focus();
  } else if (ranksOnly) return;
  void session.flush();
}

function toggleState(id: string) {
  const session = active.value;
  if (!session || session.status === 'conflict') return;
  const states = session.choices.activeStates ?? [];
  session.choices.activeStates = states.includes(id) ? states.filter((state) => state !== id) : [...states, id];
  void session.flush();
}

function openDelete() {
  deleteError.value = '';
  deleteDialog.value?.showModal();
}

async function deleteCharacter() {
  const session = active.value;
  if (!session || deleting.value) return;
  deleting.value = true;
  deleteError.value = '';
  try {
    await session.settled();
    const result = await storage.remove(session.id, session.revision);
    if (!result.ok) {
      deleteError.value = result.message;
      return;
    }
    session.stop();
    sessions.delete(session.id);
    if (active.value === session) {
      history.replaceState(null, '', '/');
      await showLocation();
    }
  } finally {
    deleting.value = false;
  }
}

function rememberContentFocus(event: FocusEvent) {
  if (event.target instanceof HTMLElement) jumpReturn.value = event.target;
}

function jumpToActions() {
  document.getElementById('character-actions')?.focus();
}

function jumpBack() {
  if (jumpReturn.value?.isConnected) jumpReturn.value.focus();
  else focusHeading();
}
function catalogOptions(entries: { id: string; name: string }[], selected: string) {
  const options = entries.map(({ id, name }) => ({ value: id, label: name }));
  if (selected && !entries.some(({ id }) => id === selected)) options.unshift({ value: selected, label: `${selected} (unavailable)` });
  return options;
}
</script>

<template>
  <header class="app-header">
    <div class="app-shell app-header-inner">
      <div class="app-brand">
        <a class="wordmark" href="/">FeatForge</a>
        <span class="brand-divider" aria-hidden="true"></span>
        <span class="ruleset-label">Pathfinder 1e</span>
      </div>
    </div>
  </header>

  <main v-if="phase === 'loading'" class="app-shell entry" aria-busy="true">
    <h1>FeatForge</h1>
    <p role="status">Loading saved characters…</p>
  </main>

  <main v-else-if="phase === 'roster'" class="app-shell entry">
    <div class="entry-card">
      <h1 id="character-view-heading" tabindex="-1">{{ destinationTitle }}</h1>
      <p v-if="destination.mode === 'dashboard'" class="entry-intro">Create a Pathfinder First Edition character or reopen a saved one. Characters are saved in this browser.</p>
      <h2 v-if="destination.mode === 'dashboard'" class="roster-heading">Saved characters</h2>
      <p v-if="roster?.status === 'error'" class="feedback error" role="alert">{{ roster.message }}</p>
      <p v-if="roster?.status === 'listed' && roster.recovery" class="feedback error" role="status">{{ roster.recovery }}</p>
      <ul v-if="rosterRows.length" class="roster-list">
        <li v-for="entry in rosterRows" :key="entry.id">
          <a :href="characterHref(destination, entry.id)">
            <span class="roster-character">
              <strong>{{ entry.name }}</strong>
              <span v-if="entry.details">{{ entry.details }}</span>
              <span v-if="(nameCounts.get(entry.name) ?? 0) > 1" class="roster-id">ID {{ distinguishingId(entry) }}</span>
            </span>
            <span class="roster-count">{{ entry.outstanding }} open {{ entry.outstanding === 1 ? 'action' : 'actions' }}</span>
          </a>
        </li>
      </ul>
      <p v-else-if="roster?.status === 'listed'" class="roster-empty">No characters saved yet.</p>
      <div class="actions">
        <button id="new-character" type="button" class="button button-primary" @click="openNew">New character</button>
        <button v-if="roster?.status === 'error'" type="button" class="button button-secondary" @click="showLocation()">Retry loading</button>
      </div>
    </div>
  </main>

  <main v-else-if="phase === 'missing' || phase === 'error'" class="app-shell entry">
    <div class="entry-card">
      <h1 id="character-view-heading" tabindex="-1">{{ phase === 'missing' ? 'Character not found' : 'Character unavailable' }}</h1>
      <p role="status">{{ phase === 'missing' ? 'This link points to a character that is missing from this browser.' : accessMessage }}</p>
      <div class="actions">
            <a class="button button-primary" href="/">Dashboard</a>
        <button v-if="phase === 'error'" class="button button-secondary" type="button" @click="showLocation({ reload: true })">Retry loading</button>
      </div>
    </div>
  </main>

  <main v-else-if="active && view.mode === 'level-up'" class="editor editor-sheet">
    <LevelUp :key="activeId" :catalog="catalog" :choices="choices" :result="current" :session="active" :block="levelUpBlock"
      :dashboard-href="dashboardHref" :edit-href="editHref" @reload="showLocation({ reload: true })" @applied="levelApplied" />
  </main>

  <main v-else-if="active && view.mode === 'equipment'" class="editor editor-sheet">
    <EquipmentManager :key="activeId" :catalog="catalog" :choices="choices" :result="current" :session="active" :dashboard-href="dashboardHref" />
  </main>

  <main v-else-if="active" class="editor" :class="section ? 'editor-sheet' : 'app-shell'">
    <nav v-if="section" class="sheet-bar" aria-label="Character editor">
      <div class="app-shell sheet-bar-inner">
        <a class="sheet-back" :href="dashboardHref" :aria-label="`Return to the character sheet for ${characterName(choices.name)}`">← {{ characterName(choices.name) }}</a>
        <span class="sheet-location">{{ sectionLabels[section] }}<template v-if="view.mode === 'create'"> · Step {{ stepIndex + 1 }} of {{ characterSteps.length }}</template></span>
        <div class="sheet-end">
          <span class="sheet-status" :data-status="active.status" :data-tone="saveState.tone" role="status">{{ saveState.label }}</span>
          <button v-if="saveState.action === 'retry'" type="button" class="button button-quiet sheet-action" @click="save()">Retry</button>
          <button v-else-if="saveState.action === 'reload'" type="button" class="button button-quiet sheet-action" @click="showLocation({ reload: true })">Reload saved character</button>
          <details ref="sheetMenu" class="sheet-menu" @toggle="onMenuToggle" @keydown.esc="closeMenu(true)" @focusout="onMenuFocusOut">
            <summary aria-label="More actions">⋯</summary>
            <div class="sheet-menu-panel">
              <a class="delete-link" href="#delete-character" aria-haspopup="dialog" @click.prevent="closeMenu(); openDelete()">Delete this character</a>
            </div>
          </details>
        </div>
      </div>
    </nav>
    <p v-if="section && active.message" class="error sheet-error" role="alert">{{ active.message }}</p>
    <div v-if="section" class="editor-heading">
      <div>
        <h1 id="character-view-heading" tabindex="-1">{{ sectionLabels[section] }}</h1>
      </div>
    </div>
    <a v-else class="action-jump sheet-action-jump" href="#character-actions" @click.prevent="jumpToActions">Jump to character actions</a>
    <section v-if="section && pendingSkills" class="rank-panel" aria-label="Pending skill ranks">
      <div class="rank-actions">
        <p v-if="active.skillMessage" class="error" role="alert">{{ active.skillMessage }}</p>
        <template v-if="section === 'skills'">
          <div class="actions">
            <button id="apply-ranks" class="button button-primary" type="button" :disabled="active.status === 'conflict'" @click="save({ ranksOnly: true })">Apply ranks</button>
            <button id="cancel-ranks" class="button button-quiet" type="button" @click="cancelRanks">Cancel rank changes</button>
          </div>
        </template>
        <a v-else :href="sectionHref('edit', 'skills', activeId)">Review pending skill ranks</a>
      </div>
    </section>
    <div class="character-workspace">
      <div class="character-content" @focusin="rememberContentFocus">
        <CharacterReview v-if="!section" :result="current" :choices="choices" :character-id="activeId" :edit-href="editHref" @toggle-state="toggleState" />
        <div v-else-if="lockedSection" class="builder-form">
          <section class="form-section">
            <p>These starting choices were committed when this character advanced. The character sheet shows the current totals and details.</p>
            <CharacterReview :result="current" :choices="choices" :character-id="activeId" :edit-href="editHref" :only="section" />
          </section>
        </div>
        <div v-else :key="`${activeId}:${view.mode}:${section}`" class="builder-form">
          <section v-if="section === 'information'" class="form-section" aria-label="Identity and appearance">
        <div class="detail-grid">
              <div class="field">
                <label for="character-name">Character name</label>
                <input id="character-name" v-model="choices.name" type="text" autocomplete="off" :aria-describedby="issue('name') ? 'name-error' : undefined" />
                <p v-if="issue('name')" id="name-error" class="section-note">{{ issue('name') }}</p>
              </div>
              <div class="field">
                <label for="character-race">Race</label>
                <SearchableSelect id="character-race" v-model="choices.raceId" search-label="Search races"
                  placeholder="Select a race" :disabled="committed" :aria-describedby="issue('race') ? 'race-error' : undefined"
                  :options="catalogOptions(catalog.races, choices.raceId)" />
                <p v-if="committed" class="section-note">The starting race was committed at advancement.</p>
                <p v-else-if="issue('race')" id="race-error" class="section-note">{{ issue('race') }}</p>
              </div>
              <div class="field">
                <label for="character-gender">Gender</label>
                <input id="character-gender" v-model="choices.gender" type="text" autocomplete="off" />
              </div>
              <div class="field">
                <label for="character-handedness">Handedness</label>
                <select id="character-handedness" v-model="choices.handedness">
                  <option value="">Unset</option>
                  <option value="left">Left-handed</option>
                  <option value="right">Right-handed</option>
                  <option value="ambidextrous">Ambidextrous</option>
                </select>
              </div>
            </div>
            <div class="detail-grid faith-fields">
              <div class="field">
                <label for="character-deity">Deity <span class="section-note">Optional</span></label>
                <SearchableSelect id="character-deity" v-model="deityId" search-label="Search deities"
                  placeholder="No deity" :aria-invalid="issue('deity') ? true : undefined"
                  :aria-describedby="issue('deity') ? 'deity-error' : current.deity ? 'deity-details' : undefined"
                  :options="catalogOptions(catalog.deities, deityId)" />
                <div v-if="current.deity" id="deity-details" class="deity-details">
                  <strong>{{ current.deity.alignment }}</strong>
                  <p>{{ current.deity.description }}</p>
                </div>
                <p v-if="issue('deity')" id="deity-error" class="error">{{ issue('deity') }}</p>
              </div>
              <div class="field">
                <label for="character-alignment">Alignment</label>
                <SearchableSelect id="character-alignment" v-model="choices.alignment" search-label="Search alignments"
                  :aria-invalid="issue('alignment') ? true : undefined"
                  :aria-describedby="current.alignmentRestriction ? (issue('alignment') ? 'alignment-note alignment-error' : 'alignment-note') : undefined"
                  :options="current.alignmentOptions.map(({ alignment, reason }) => ({
                    value: alignment, label: (alignment || 'Unset') + (reason ? ' (restricted)' : ''), disabled: !!reason, title: reason,
                  }))" />
                <p v-if="current.alignmentRestriction" id="alignment-note" class="section-note">{{ current.alignmentRestriction }}</p>
                <p v-if="issue('alignment')" id="alignment-error" class="error">
                  {{ issue('alignment') }}
                </p>
              </div>
              <div class="field">
                <label for="character-divine-concept">Divine concept <span class="section-note">For clerics without a deity</span></label>
                <input id="character-divine-concept" v-model="choices.divineConcept" type="text" autocomplete="off" />
                <p v-if="issue('divine-concept')" class="error">{{ issue('divine-concept') }}</p>
              </div>
            </div>
            <div class="appearance-fields">
              <h2>Appearance <span class="section-note">Optional</span></h2>
              <div class="detail-grid">
                <div v-for="{ key, label } in appearance" :key="key" class="field">
                  <label :for="`character-${key}`">{{ label }}</label>
                  <input :id="`character-${key}`" v-model="choices[key]" type="text" autocomplete="off" />
                </div>
              </div>
            </div>
            <div class="profile-fields">
              <div class="detail-grid">
                <div class="field">
                  <label for="character-region">Region <span class="section-note">Optional</span></label>
                  <input id="character-region" v-model="choices.region" type="text" autocomplete="off" />
                </div>
                <div class="field field-wide">
                  <label for="character-bio">Bio <span class="section-note">Optional</span></label>
                  <textarea id="character-bio" v-model="choices.bio" rows="5"></textarea>
                </div>
              </div>
            </div>
          </section>

          <AbilityEditor v-else-if="section === 'abilities'" v-model="choices" :result="current" />

          <section v-else-if="section === 'class'" class="form-section" aria-label="Character class">
            <div class="field class-field">
              <label for="character-class">Class</label>
              <SearchableSelect id="character-class" v-model="choices.classId" search-label="Search classes"
                placeholder="Select a class" :aria-describedby="issue('class') ? 'class-error' : undefined"
                :options="catalogOptions(catalog.classes, choices.classId)" />
              <p v-if="issue('class')" id="class-error" class="section-note">{{ issue('class') }}</p>
            </div>
            <p v-for="field in ['alignment', 'deity', 'divine-concept']" :key="field" class="section-note">
              <template v-if="current.mechanicalIssues.some((entry) => entry.field === field)">
                {{ issue(field) }} <a :href="editHref(field)">Edit {{ field.replace('-', ' ') }}</a>
              </template>
            </p>
            <div v-if="current.characterClass" class="detail-grid">
              <div v-for="index in favoredCount" :key="index" class="field">
                <label :for="`character-favored-${index}`">Favored class{{ favoredCount > 1 ? ' ' + index : '' }}</label>
                <SearchableSelect :id="`character-favored-${index}`" :model-value="choices.favoredClassIds[index - 1] ?? ''"
                  :search-label="favoredCount > 1 ? `Search favored class ${index}` : 'Search favored classes'"
                  placeholder="Choose a favored class" @update:model-value="chooseFavored(index - 1, $event)"
                  :options="catalog.classes.map(({ id, name }) => ({
                    value: id, label: name, disabled: choices.favoredClassIds.some((chosen, position) => chosen === id && position !== index - 1),
                  }))" />
              </div>
              <p v-if="issue('favored-classes')" class="section-note">{{ issue('favored-classes') }}</p>
            </div>
          </section>

          <SkillsEditor v-else-if="section === 'skills'" v-model="active.pendingRanks"
            :catalog="catalog" :choices="choices" :result="current" :character-id="activeId" />
          <ChoiceEditor v-if="sectionGroups.length" ref="choiceEditor" v-model:active-group="activeGroup"
            :groups="sectionGroups" :inspector-target="inspectorTarget" @select="selectChoice" />
        </div>
        <nav v-if="section && view.mode === 'create'" class="form-end step-actions" aria-label="Creation steps">
          <a v-if="stepIndex > 0" class="action-text" :href="stepHref(characterSteps[stepIndex - 1])" data-journey="checkpoint">Previous</a>
          <a v-if="stepIndex < characterSteps.length - 1" class="button step-next"
            :class="section === 'skills' && pendingSkills ? 'button-secondary' : 'button-primary'"
            :href="stepHref(characterSteps[stepIndex + 1])" data-journey="checkpoint">Next: {{ sectionLabels[characterSteps[stepIndex + 1]] }}</a>
          <a v-else class="button button-primary step-next" :href="dashboardHref" data-journey="finish">Finish creation</a>
        </nav>
      </div>
      <aside v-if="section && !lockedSection" class="editor-context" aria-label="What your choices do">
        <ProfileContext :catalog="catalog" :result="current" :choices="choices" :section="section" />
        <div ref="inspectorTarget"></div>
      </aside>
      <aside v-if="!section" id="character-actions" class="character-actions" tabindex="-1" aria-labelledby="character-actions-heading">
        <h2 id="character-actions-heading">Character actions</h2>
        <a v-if="resumeHref && !committed" :href="resumeHref" class="button button-primary resume-action" data-journey="checkpoint">Resume creation</a>
        <a v-else-if="!levelUpBlock" :href="levelUpHref" class="button button-primary resume-action">Level up</a>
        <p v-else-if="current.totalLevel >= levelCap" class="section-note">Level 20 cap reached</p>
        <a :href="equipmentHref" class="button button-secondary resume-action">Equipment</a>
        <div v-if="pendingSkills" class="rank-actions">
          <p v-if="active.skillMessage" class="error" role="alert">{{ active.skillMessage }}</p>
          <a :href="sectionHref('edit', 'skills', activeId)">Review pending skill ranks</a>
        </div>
        <CharacterActions :result="current" :edit-href="editHref" />
        <div class="save-controls">
          <div class="save-row">
            <button v-if="active.status === 'conflict'" type="button" class="button button-secondary" @click="showLocation({ reload: true })">Reload saved character</button>
            <button v-else class="button button-secondary" type="button" @click="save()">{{ active.message ? 'Retry saving' : 'Save' }}</button>
            <span class="save-status" :data-status="active.status" role="status">{{ saveLabel }}</span>
          </div>
          <p v-if="active.message" class="error" role="alert">{{ active.message }}</p>
          <details class="delete-disclosure">
            <summary>More actions</summary>
            <a class="delete-link" href="#delete-character" aria-haspopup="dialog" @click.prevent="openDelete">Delete this character</a>
          </details>
        </div>
        <nav class="character-links" aria-label="Character navigation">
          <a class="action-text" href="/">Dashboard</a>
        </nav>
        <a class="action-jump return-to-content" href="#character-view-heading" @click.prevent="jumpBack">Back to character content</a>
      </aside>
    </div>
    <dialog id="delete-character" ref="deleteDialog" class="delete-dialog"
      aria-labelledby="delete-heading" aria-describedby="delete-description" @cancel="deleting && $event.preventDefault()">
      <h2 id="delete-heading">Delete this character?</h2>
      <p id="delete-description"><strong>{{ characterName(choices.name) }}</strong> will be permanently removed from this browser.</p>
      <p v-if="deleteError" class="error" role="alert">{{ deleteError }}</p>
      <div class="actions">
        <button class="button button-secondary" type="button" autofocus :disabled="deleting" @click="deleteDialog?.close()">Cancel</button>
        <button class="button button-danger" type="button" :disabled="deleting" @click="deleteCharacter">{{ deleting ? 'Deleting…' : 'Delete character' }}</button>
      </div>
    </dialog>
  </main>
</template>
