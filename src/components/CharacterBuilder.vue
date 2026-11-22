<script setup lang="ts">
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
import { applySkillAllocation } from '../engine/skill-allocation';
import { createCharacterStorage } from '../storage/character-storage';
import { createDraftSession, type DraftSession } from '../storage/draft-session';
import AbilityEditor from './AbilityEditor.vue';
import CharacterActions from './CharacterActions.vue';
import CharacterReview from './CharacterReview.vue';
import ChoiceEditor from './ChoiceEditor.vue';
import SkillsEditor from './SkillsEditor.vue';

const { catalog } = defineProps<{ catalog: Catalog }>();
const storage = createCharacterStorage({
  rulesetVersion,
  sourceVersions: Object.fromEntries(catalog.manifests.map((manifest) => [manifest.id, manifest.version])),
});
type RosterResult = Awaited<ReturnType<typeof storage.list>>;
type RosterEntry = Extract<RosterResult, { status: 'listed' }>['characters'][number];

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
const section = computed(() => view.value.mode === 'dashboard' ? undefined : view.value.section);
const stepIndex = computed(() => section.value ? characterSteps.indexOf(section.value) : -1);
const sectionGroups = computed(() => section.value ? choiceGroupsForSection(current.value.choiceGroups, section.value) : []);
const choiceEditor = ref<InstanceType<typeof ChoiceEditor>>();
const activeGroup = ref('');
const inspectorTarget = ref<HTMLElement>();
const jumpReturn = shallowRef<HTMLElement>();
const deleteDialog = ref<HTMLDialogElement>();
const deleting = ref(false);
const deleteError = ref('');
const issue = (field: string) => current.value.issues.find((entry) => entry.field === field)?.message;
const dashboardHref = computed(() => characterHref({ mode: 'dashboard' }, activeId.value));
const resumeHref = computed(() => {
  const unresolved = current.value.issues.map(({ field }) => sectionForField(field, current.value.choiceGroups));
  const next = choices.value.creationStep ?? characterSteps.find((step) => unresolved.includes(step));
  return next && sectionHref('create', next, activeId.value);
});
const pendingSkills = computed(() => Object.keys(active.value?.pendingRanks ?? {}).length > 0);
const saveLabel = computed(() => ({
  saved: 'Saved on this browser', saving: 'Saving…', unsaved: 'Changes unsaved', conflict: 'Save conflict',
})[active.value?.status ?? 'unsaved']);
const appearance = [
  { key: 'hair', label: 'Hair' }, { key: 'height', label: 'Height' }, { key: 'age', label: 'Age' },
  { key: 'eyes', label: 'Eyes' }, { key: 'weight', label: 'Weight' },
] as const;

const characterName = (name: string) => name.trim() || 'Unnamed character';
const rosterRows = computed(() => {
  if (roster.value?.status !== 'listed') return [];
  return roster.value.characters.map(({ id, choices }) => ({
    id,
    name: characterName(choices.name),
    details: entryDetails(choices),
    outstanding: evaluateCharacter(catalog, choices).issues.length,
  })).sort((left, right) => left.name.localeCompare(right.name)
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
const entryDetails = ({ raceId, classId }: RosterEntry['choices']) => [
  catalog.races.find(({ id }) => id === raceId)?.name,
  catalog.classes.find(({ id }) => id === classId)?.name,
].filter(Boolean).join(' · ');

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
  };
  const target = document.getElementById(targets[field] ?? field);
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
        || (route.view.mode !== 'dashboard' && route.view.section !== section.value)) {
      activeGroup.value = '';
      jumpReturn.value = undefined;
    }
    active.value = session;
    view.value = route.view;
    phase.value = 'character';
    if (journey === 'checkpoint' && route.view.mode === 'create') session.choices.creationStep = route.view.section;
    if (journey === 'finish') session.choices.creationStep = null;
    title(section.value ? sectionLabels[section.value] : characterName(session.choices.name));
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
  title('Saved characters');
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
    <h1>Level 1 character builder</h1>
    <p role="status">Loading saved characters…</p>
  </main>

  <main v-else-if="phase === 'roster'" class="app-shell entry">
    <div class="entry-card">
      <h1 id="character-view-heading" tabindex="-1">{{ destination.mode === 'dashboard' ? 'Saved characters' : `Choose a character for ${sectionLabels[destination.section]}` }}</h1>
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
      <p v-else-if="roster?.status === 'listed'" class="entry-intro">Start a level 1 Pathfinder character. Your characters are saved in this browser.</p>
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
        <a class="button button-primary" href="/">Saved characters</a>
        <button v-if="phase === 'error'" class="button button-secondary" type="button" @click="showLocation({ reload: true })">Retry loading</button>
      </div>
    </div>
  </main>

  <main v-else-if="active" class="app-shell editor">
    <div class="editor-heading">
      <div>
        <h1 id="character-view-heading" tabindex="-1">{{ section ? sectionLabels[section] : 'Character dashboard' }}</h1>
        <p v-if="view.mode === 'create'" class="step-indicator">Step {{ stepIndex + 1 }} of {{ characterSteps.length }}</p>
      </div>
      <a class="action-jump" href="#character-actions" @click.prevent="jumpToActions">Jump to actions</a>
    </div>
    <div class="character-workspace">
      <div class="character-content" @focusin="rememberContentFocus">
        <CharacterReview v-if="!section" :result="current" :choices="choices" :character-id="activeId" :edit-href="editHref" />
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
                <select id="character-race" v-model="choices.raceId" :aria-describedby="issue('race') ? 'race-error' : undefined">
                  <option value="">Select a race</option>
                  <option v-if="choices.raceId && !current.race" :value="choices.raceId">{{ choices.raceId }} (unavailable)</option>
                  <option v-for="race in catalog.races" :key="race.id" :value="race.id">{{ race.name }}</option>
                </select>
                <p v-if="issue('race')" id="race-error" class="section-note">{{ issue('race') }}</p>
              </div>
            </div>
            <div class="detail-grid faith-fields">
              <div class="field">
                <label for="character-deity">Deity <span class="section-note">Optional</span></label>
                <select id="character-deity" v-model="deityId" :aria-invalid="issue('deity') ? true : undefined"
                  :aria-describedby="issue('deity') ? 'deity-error' : current.deity ? 'deity-details' : undefined">
                  <option value="">No deity</option>
                  <option v-if="choices.deityId && !current.deity" :value="choices.deityId">{{ choices.deityId }} (unavailable)</option>
                  <option v-for="deity in catalog.deities" :key="deity.id" :value="deity.id">{{ deity.name }}</option>
                </select>
                <div v-if="current.deity" id="deity-details" class="deity-details">
                  <strong>{{ current.deity.alignment }}</strong>
                  <p>{{ current.deity.description }}</p>
                </div>
                <p v-if="issue('deity')" id="deity-error" class="error">{{ issue('deity') }}</p>
              </div>
              <div class="field">
                <label for="character-alignment">Alignment</label>
                <select id="character-alignment" v-model="choices.alignment" :aria-invalid="issue('alignment') ? true : undefined"
                  :aria-describedby="current.alignmentRestriction ? (issue('alignment') ? 'alignment-note alignment-error' : 'alignment-note') : undefined">
                  <option v-for="{ alignment, reason } in current.alignmentOptions" :key="alignment" :value="alignment"
                    :disabled="Boolean(reason)" :title="reason">{{ alignment || 'Unset' }}{{ reason ? ' (restricted)' : '' }}</option>
                </select>
                <p v-if="current.alignmentRestriction" id="alignment-note" class="section-note">{{ current.alignmentRestriction }}</p>
                <p v-if="issue('alignment')" id="alignment-error" class="error">
                  {{ choices.alignment ? 'Choose a permitted alignment to keep this deity.' : issue('alignment') }}
                </p>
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
          </section>

          <AbilityEditor v-else-if="section === 'abilities'" v-model="choices" :result="current" />

          <section v-else-if="section === 'class'" class="form-section" aria-label="Character class">
            <div class="field class-field">
              <label for="character-class">Class</label>
              <select id="character-class" v-model="choices.classId" :aria-describedby="issue('class') ? 'class-error' : undefined">
                <option value="">Select a class</option>
                <option v-if="choices.classId && !current.characterClass" :value="choices.classId">{{ choices.classId }} (unavailable)</option>
                <option v-for="entry in catalog.classes" :key="entry.id" :value="entry.id">{{ entry.name }}</option>
              </select>
              <p v-if="issue('class')" id="class-error" class="section-note">{{ issue('class') }}</p>
            </div>
          </section>

          <SkillsEditor v-else-if="section === 'skills'" v-model="active.pendingRanks"
            :catalog="catalog" :choices="choices" :result="current" :character-id="activeId" />
          <ChoiceEditor v-if="sectionGroups.length" ref="choiceEditor" v-model:active-group="activeGroup"
            :groups="sectionGroups" :inspector-target="inspectorTarget" @select="selectChoice" />
        </div>
      </div>
      <aside id="character-actions" class="character-actions" tabindex="-1" aria-labelledby="character-actions-heading">
        <h2 id="character-actions-heading">{{ section ? 'Step actions' : 'Character actions' }}</h2>
        <nav v-if="view.mode === 'create'" class="step-actions" aria-label="Creation steps">
          <a v-if="stepIndex > 0" class="action-text" :href="stepHref(characterSteps[stepIndex - 1])" data-journey="checkpoint">Previous</a>
          <a v-if="stepIndex < characterSteps.length - 1" class="button step-next"
            :class="section === 'skills' && pendingSkills ? 'button-secondary' : 'button-primary'"
            :href="stepHref(characterSteps[stepIndex + 1])" data-journey="checkpoint">Next</a>
          <a v-else class="button button-primary step-next" :href="dashboardHref" data-journey="finish">Finish creation</a>
        </nav>
        <a v-else-if="!section && resumeHref" :href="resumeHref" class="button button-primary resume-action" data-journey="checkpoint">Resume creation</a>
        <div v-if="pendingSkills" class="rank-actions">
          <p v-if="active.skillMessage" class="error" role="alert">{{ active.skillMessage }}</p>
          <template v-if="section === 'skills'">
            <div class="actions">
              <button id="apply-ranks" class="button button-primary" type="button" :disabled="active.status === 'conflict'" @click="save({ ranksOnly: true })">Apply ranks</button>
              <button id="cancel-ranks" class="button button-quiet" type="button" @click="cancelRanks">Cancel</button>
            </div>
          </template>
          <a v-else :href="sectionHref('edit', 'skills', activeId)">Review pending skill ranks</a>
        </div>
        <CharacterActions v-if="!section" :result="current" :edit-href="editHref" />
        <div ref="inspectorTarget"></div>
        <div class="save-controls">
          <div class="save-row">
            <button v-if="active.status === 'conflict'" type="button" class="button button-secondary" @click="showLocation({ reload: true })">Reload saved character</button>
            <button v-else class="button button-secondary" type="button" @click="save()">{{ active.message ? 'Retry saving' : 'Save' }}</button>
            <span class="save-status" :data-status="active.status" role="status">{{ saveLabel }}</span>
          </div>
          <p v-if="active.message" class="error" role="alert">{{ active.message }}</p>
          <a class="delete-link" href="#delete-character" aria-haspopup="dialog" @click.prevent="openDelete">Delete this character</a>
        </div>
        <nav class="character-links" aria-label="Character navigation">
          <a v-if="section" class="action-text" :href="dashboardHref">Return to dashboard</a>
          <a class="action-text" href="/">Saved characters</a>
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
