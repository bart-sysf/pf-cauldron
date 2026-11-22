<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue';
import type { Catalog } from '../catalog/types';
import {
  alignments, applyChoice, characterSteps, createCharacter, evaluateCharacter, rulesetVersion, type CharacterStep,
} from '../engine/character';
import { choiceGroupsForSection, sectionForField, sectionHref, sectionLabels, viewFromHash, type CharacterView } from '../engine/character-sections';
import type { ChoiceCommand } from '../engine/choices';
import { createCharacterStorage, type LoadResult } from '../storage/character-storage';
import AbilityEditor from './AbilityEditor.vue';
import CharacterReview from './CharacterReview.vue';
import ChoiceEditor from './ChoiceEditor.vue';

const { catalog } = defineProps<{ catalog: Catalog }>();
const storage = createCharacterStorage({
  rulesetVersion,
  sourceVersions: Object.fromEntries(catalog.manifests.map((manifest) => [manifest.id, manifest.version])),
});
const phase = ref<'loading' | 'start' | 'character'>('loading');
const view = ref<CharacterView>({ mode: 'dashboard' });
const saved = shallowRef<LoadResult>({ status: 'empty' });
const choices = ref(createCharacter());
const current = computed(() => evaluateCharacter(catalog, choices.value));
const confirmReplacement = ref(false);
const saveStatus = ref<'saved' | 'saving' | 'unsaved'>('unsaved');
const saveMessage = ref('');
let saveSequence = 0;
let pendingReplacement = false;
let saveQueue = Promise.resolve();

const choiceEditor = ref<InstanceType<typeof ChoiceEditor>>();
const activeGroup = ref('');
const section = computed(() => view.value.mode === 'dashboard' ? undefined : view.value.section);
const stepIndex = computed(() => section.value ? characterSteps.indexOf(section.value) : -1);
const sectionGroups = computed(() => section.value ? choiceGroupsForSection(current.value.choiceGroups, section.value) : []);
const issue = (field: string) => current.value.issues.find((entry) => entry.field === field)?.message;
const resumeHref = computed(() => {
  if (current.value.complete) return;
  const unresolved = current.value.issues.map(({ field }) => sectionForField(field, current.value.choiceGroups));
  const next = choices.value.creationStep ?? characterSteps.find((step) => unresolved.includes(step));
  return next && sectionHref('create', next);
});
const saveLabel = computed(() => {
  if (saveStatus.value === 'saved') return 'Saved on this browser';
  if (saveStatus.value === 'saving') return 'Saving…';
  return 'Changes unsaved';
});
const appearance = [
  { key: 'hair', label: 'Hair' }, { key: 'height', label: 'Height' }, { key: 'age', label: 'Age' },
  { key: 'eyes', label: 'Eyes' }, { key: 'weight', label: 'Weight' },
] as const;

function focusWhenReady(id: string) {
  void nextTick(() => document.getElementById(id)?.focus());
}

function applyLocation({ checkpoint = false, focus = true } = {}) {
  if (phase.value !== 'character') return;
  const next = viewFromHash(location.hash);
  if (next.mode === 'dashboard' && location.hash) history.replaceState(null, '', location.pathname + location.search);
  if (next.mode !== view.value.mode || (next.mode !== 'dashboard' && next.section !== section.value)) activeGroup.value = '';
  view.value = next;
  if (checkpoint && next.mode === 'create') choices.value.creationStep = next.section;
  if (focus) focusWhenReady('character-view-heading');
}

function handleHashChange() {
  applyLocation({ checkpoint: true });
}

async function loadStart() {
  phase.value = 'loading';
  saved.value = await storage.load();
  if (saved.value.status === 'restored') {
    choices.value = structuredClone(saved.value.record.choices);
    saveStatus.value = 'saved';
    phase.value = 'character';
    applyLocation({ focus: !!location.hash });
  } else {
    phase.value = 'start';
  }
}

onMounted(() => {
  window.addEventListener('hashchange', handleHashChange);
  void loadStart();
});
onUnmounted(() => window.removeEventListener('hashchange', handleHashChange));

function snapshot() {
  const draft = choices.value;
  const generation = draft.generation;
  return {
    ...draft,
    generation: generation.method === 'roll'
      ? { ...generation, assignments: { ...generation.assignments }, rolls: generation.rolls.map((roll) => ({ ...roll, dice: [...roll.dice] as typeof roll.dice })) }
      : { ...generation },
    baseScores: { ...draft.baseScores },
    skillRanks: { ...draft.skillRanks },
    picks: Object.fromEntries(Object.entries(draft.picks).map(([id, picks]) => [id, [...picks]])),
  };
}

async function saveDraft(replace = false) {
  const sequence = ++saveSequence;
  saveStatus.value = 'saving';
  const draft = snapshot();
  saveQueue = saveQueue.then(async () => {
    if (replace) pendingReplacement = true;
    const result = await (pendingReplacement ? storage.replace(draft, true) : storage.save(draft));
    if (result.ok) {
      pendingReplacement = false;
      saved.value = { status: 'restored', record: result.record };
    }
    if (sequence !== saveSequence) return;
    saveStatus.value = result.ok ? 'saved' : 'unsaved';
    saveMessage.value = result.ok ? '' : result.message;
  });
  await saveQueue;
}

watch(choices, () => {
  if (phase.value === 'character') void saveDraft();
}, { deep: true, flush: 'sync' });

function openNew(replace = false) {
  phase.value = 'start';
  choices.value = createCharacter();
  confirmReplacement.value = false;
  saveMessage.value = '';
  saveStatus.value = 'unsaved';
  phase.value = 'character';
  navigate(sectionHref('create', 'information'));
  void saveDraft(replace);
}

function requestReplacement() {
  confirmReplacement.value = true;
  focusWhenReady('cancel-replacement');
}

function cancelReplacement() {
  confirmReplacement.value = false;
  focusWhenReady('new-character');
}

function navigate(hash: string, focus = true) {
  if (location.hash !== hash) history.pushState(null, '', location.pathname + location.search + hash);
  applyLocation({ focus });
}

function showDashboard(event: MouseEvent, finish = false) {
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  if (finish) choices.value.creationStep = null;
  navigate('');
}

function stepHref(step: CharacterStep | undefined) {
  return step ? sectionHref('create', step) : location.pathname + location.search;
}

async function edit(field: string) {
  const destination = sectionForField(field, current.value.choiceGroups);
  navigate(sectionHref('edit', destination), false);
  await nextTick();
  if (await choiceEditor.value?.focusField(field)) return;
  const targets: Record<string, string> = {
    name: 'character-name', race: 'character-race', class: 'character-class', skills: 'skills-budget',
  };
  (document.getElementById(targets[field] ?? field) ?? document.getElementById('character-view-heading'))?.focus();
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
  focusWhenReady('choice-search');
}

function toggleRank(id: string, event: Event) {
  if ((event.target as HTMLInputElement).checked) choices.value.skillRanks[id] = 1;
  else delete choices.value.skillRanks[id];
}

function signed(value: number | null) {
  return value === null ? '—' : value >= 0 ? `+${value}` : String(value);
}
</script>

<template>
  <header class="app-header">
    <div class="app-shell app-header-inner">
      <div class="app-brand">
        <span class="wordmark">FeatForge</span>
        <span class="brand-divider" aria-hidden="true"></span>
        <span class="ruleset-label">Pathfinder 1e</span>
      </div>
      <button v-if="phase === 'character' && !confirmReplacement" id="new-character" class="button button-quiet button-header" type="button" @click="requestReplacement">New character</button>
    </div>
  </header>

  <main v-if="phase === 'loading'" class="app-shell entry" aria-busy="true">
    <h1>Level 1 character builder</h1>
    <p role="status">Checking for a saved character…</p>
  </main>

  <main v-else-if="phase === 'start'" class="app-shell entry">
    <div class="entry-card">
      <h1>Level 1 character builder</h1>
      <p class="entry-intro">Build a Pathfinder First Edition character with the {{ catalog.manifest.name }}.</p>
      <p v-if="saved.status === 'recovery'" class="feedback error" role="status">{{ saved.reason }}</p>
      <p v-if="saved.status === 'error'" class="feedback error" role="status">{{ saved.message }} Your saved character could not be loaded.</p>
      <div v-if="!confirmReplacement" class="actions">
        <button v-if="saved.status === 'empty'" class="button button-primary" type="button" @click="openNew()">Start a character</button>
        <button v-if="saved.status === 'recovery'" id="new-character" type="button" class="button button-secondary" @click="requestReplacement">Replace saved character</button>
        <button v-if="saved.status === 'error'" class="button button-secondary" type="button" @click="loadStart">Retry loading</button>
      </div>
      <section v-else class="confirmation" aria-labelledby="entry-replace-heading">
        <h2 id="entry-replace-heading">Replace the saved character?</h2>
        <p>Starting over replaces the character stored in this browser.</p>
        <div class="actions">
          <button id="cancel-replacement" class="button button-secondary" type="button" @click="cancelReplacement">Cancel</button>
          <button class="button button-danger" type="button" @click="openNew(true)">Replace saved character</button>
        </div>
      </section>
    </div>
  </main>

  <main v-else class="app-shell editor" :class="{ 'section-editor': section }">
    <section v-if="confirmReplacement" class="confirmation" aria-labelledby="replace-heading">
      <h2 id="replace-heading">Replace the saved character?</h2>
      <p>Starting over replaces the character stored in this browser.</p>
      <div class="actions">
        <button id="cancel-replacement" class="button button-secondary" type="button" @click="cancelReplacement">Keep editing</button>
        <button class="button button-danger" type="button" @click="openNew(true)">Replace saved character</button>
      </div>
    </section>

    <div class="editor-heading">
      <div>
        <p v-if="view.mode === 'create'" class="step-indicator">Step {{ stepIndex + 1 }} of {{ characterSteps.length }}</p>
        <h1 id="character-view-heading" tabindex="-1">{{ section ? sectionLabels[section] : 'Character dashboard' }}</h1>
      </div>
      <div class="editor-actions">
        <span class="save-status" :data-status="saveStatus" role="status">{{ saveLabel }}</span>
        <a v-if="section" class="button button-secondary" :href="stepHref(undefined)" @click="showDashboard($event)">Return to dashboard</a>
      </div>
    </div>

    <div v-if="saveMessage && saveStatus === 'unsaved'" class="save-error">
      <p role="alert">{{ saveMessage }}</p>
      <button class="button button-secondary" type="button" @click="saveDraft()">Retry saving</button>
    </div>

    <CharacterReview v-if="!section" :result="current" :choices="choices" :resume-href="resumeHref" @edit="edit" />

    <template v-else>
      <nav v-if="view.mode === 'create'" class="step-actions" aria-label="Creation steps">
        <a v-if="stepIndex > 0" class="button button-secondary" :href="stepHref(characterSteps[stepIndex - 1])">Back</a>
        <a v-if="stepIndex < characterSteps.length - 1" class="button button-primary" :href="stepHref(characterSteps[stepIndex + 1])">Next</a>
        <a v-else class="button button-primary" :href="stepHref(undefined)" @click="showDashboard($event, true)">Finish creation</a>
      </nav>
      <div :key="section" class="builder-form">
        <section v-if="section === 'information'" class="form-section" aria-label="Identity and appearance">
          <div class="detail-grid">
            <div class="field character-name">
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
            <div class="field">
              <label for="character-alignment">Alignment</label>
              <select id="character-alignment" v-model="choices.alignment">
                <option v-for="alignment in alignments" :key="alignment" :value="alignment">{{ alignment || 'Unset' }}</option>
              </select>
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

        <section v-else-if="section === 'skills'" class="form-section" aria-label="Skill ranks and totals">
          <p id="skills-budget" tabindex="-1" v-if="current.skillBudget === null" class="section-note">Choose a <a href="#/edit/class">class</a> and enter Intelligence in <a href="#/edit/abilities">Ability scores</a> to calculate the rank budget.</p>
          <p id="skills-budget" tabindex="-1" v-else class="budget-line"><strong>{{ current.spentRanks }} / {{ current.skillBudget }}</strong> ranks assigned</p>
          <p v-if="issue('skills')" :class="['section-note', { error: current.skillBudget !== null && current.spentRanks > current.skillBudget }]">{{ issue('skills') }}</p>
          <p v-if="current.skillBudget !== null && current.spentRanks > current.skillBudget" class="section-note">Skill totals omit ranks while the budget is exceeded.</p>
          <table class="builder-table skills-table">
            <thead><tr><th scope="col">Skill</th><th scope="col"><abbr title="Class skill">Class</abbr></th><th scope="col">Rank</th><th scope="col">Total</th></tr></thead>
            <tbody>
              <tr v-for="skill in current.skills" :key="skill.id">
                <th scope="row">
                  <label :for="`skill:${skill.id}`">{{ skill.name }} <span class="skill-ability">{{ skill.ability.toUpperCase() }}</span></label>
                  <small v-if="issue(`skill:${skill.id}`)" class="error">{{ issue(`skill:${skill.id}`) }}</small>
                </th>
                <td>{{ current.characterClass ? skill.classSkill ? 'Yes' : 'No' : '—' }}</td>
                <td><input :id="`skill:${skill.id}`" type="checkbox" :checked="!!skill.rank" :aria-label="`Assign a rank to ${skill.name}`" @change="toggleRank(skill.id, $event)" /></td>
                <td :class="{ emphasis: !skill.unavailable }">{{ skill.unavailable ? 'Untrained' : signed(skill.total) }}</td>
              </tr>
            </tbody>
          </table>
          <div v-for="[id, rank] in current.inactiveSkills" :key="id" class="invalid-choice">
            <span>{{ id }} · {{ rank }} inactive {{ rank === 1 ? 'rank' : 'ranks' }}</span>
            <button :id="`skill:${id}`" class="button button-quiet" type="button" @click="delete choices.skillRanks[id]">Remove rank</button>
          </div>
        </section>

        <ChoiceEditor v-if="sectionGroups.length" ref="choiceEditor" v-model:active-group="activeGroup" :groups="sectionGroups" @select="selectChoice" />
      </div>
    </template>
  </main>
</template>
