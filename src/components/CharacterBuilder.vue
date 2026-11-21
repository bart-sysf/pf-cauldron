<script setup lang="ts">
import { computed, nextTick, onMounted, ref, shallowRef, watch } from 'vue';
import type { AbilityId, Catalog } from '../catalog/types';
import { abilities, abilityNames, applyChoice, createCharacter, evaluateCharacter, rulesetVersion } from '../engine/character';
import { createCharacterStorage, type LoadResult } from '../storage/character-storage';
import CharacterActions from './CharacterActions.vue';
import CharacterReview from './CharacterReview.vue';
import CharacterStats from './CharacterStats.vue';
import ChoiceEditor from './ChoiceEditor.vue';

const { catalog } = defineProps<{ catalog: Catalog }>();
const storage = createCharacterStorage({
  rulesetVersion,
  sourceVersions: Object.fromEntries(catalog.manifests.map((manifest) => [manifest.id, manifest.version])),
});

const phase = ref<'loading' | 'start' | 'editor'>('loading');
const view = ref<'edit' | 'review'>('edit');
const saved = shallowRef<LoadResult>({ status: 'empty' });
const choices = ref(createCharacter());
const current = computed(() => evaluateCharacter(catalog, choices.value));
const showErrors = ref(false);
const confirmReplacement = ref(false);
const saveStatus = ref<'saved' | 'saving' | 'unsaved'>('unsaved');
const saveMessage = ref('');
let saveSequence = 0
let pendingReplacement = false
let saveQueue = Promise.resolve();

const choiceEditor = ref<InstanceType<typeof ChoiceEditor>>();
const activeGroup = ref('level-feat');
const characterName = computed(() => choices.value.name.trim() || 'Unnamed character');
const savedName = computed(() => saved.value.status === 'restored' ? saved.value.record.choices.name.trim() : '');
const summaryLabel = computed(() => [current.value.race?.name, current.value.characterClass?.name].filter(Boolean).join(' · '));
const issue = (field: string) => current.value.issues.find((entry) => entry.field === field)?.message;
const saveLabel = computed(() => {
  if (saveStatus.value === 'saved') return 'Saved on this browser';
  if (saveStatus.value === 'saving') return 'Saving…';
  return 'Changes unsaved';
});

async function loadStart() {
  saved.value = await storage.load();
  phase.value = 'start';
}

onMounted(loadStart);

function snapshot() {
  const draft = choices.value;
  return {
    ...draft,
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
  if (phase.value === 'editor') void saveDraft();
}, { deep: true, flush: 'sync' });

function focusWhenReady(id: string) {
  void nextTick(() => document.getElementById(id)?.focus());
}

function openEditor(replace = false) {
  const restores = saved.value.status === 'restored' && !replace;
  const previous = saved.value.status === 'restored' ? saved.value.record.choices : null;
  phase.value = 'start';
  choices.value = restores && previous ? structuredClone(previous) : createCharacter();
  view.value = 'edit';
  activeGroup.value = 'level-feat';
  showErrors.value = false;
  confirmReplacement.value = false;
  saveMessage.value = '';
  saveStatus.value = restores ? 'saved' : 'unsaved';
  phase.value = 'editor';
  focusWhenReady('character-name');
  if (!restores) void saveDraft(replace);
}

function requestReplacement() {
  confirmReplacement.value = true;
  focusWhenReady('cancel-replacement');
}

function cancelReplacement() {
  confirmReplacement.value = false;
  focusWhenReady('new-character');
}

function openReview() {
  view.value = 'review';
  showErrors.value = true;
  focusWhenReady('review-heading');
}

async function edit(field = 'name') {
  view.value = 'edit';
  await nextTick();
  if (await choiceEditor.value?.focusField(field)) return;
  const targets: Record<string, string> = {
    name: 'character-name', race: 'character-race', class: 'character-class', skills: 'skills-heading',
  };
  focusWhenReady(targets[field] ?? field);
}

async function selectChoice(command: { slotId: string; optionId: string } | { slotId: string; index: number }) {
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

function setScore(ability: AbilityId, event: Event) {
  const input = event.target as HTMLInputElement;
  choices.value.baseScores[ability] = Number.isNaN(input.valueAsNumber) ? null : input.valueAsNumber;
}

function toggleRank(id: string, event: Event) {
  const input = event.target as HTMLInputElement;
  if (input.checked) choices.value.skillRanks[id] = 1;
  else delete choices.value.skillRanks[id];
}

function signed(number: number | null) {
  if (number === null) return '—';
  return number >= 0 ? `+${number}` : String(number);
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
      <button v-if="phase === 'editor' && !confirmReplacement" id="new-character" class="button button-quiet button-header" type="button" @click="requestReplacement">
        New character
      </button>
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
      <p v-if="saved.status === 'restored'"><strong>{{ savedName || 'Unnamed character' }}</strong> is saved in this browser.</p>
      <p v-if="saved.status === 'recovery'" class="feedback error" role="status">{{ saved.reason }}</p>
      <p v-if="saved.status === 'error'" class="feedback error" role="status">{{ saved.message }} Your saved character could not be loaded.</p>

      <div v-if="!confirmReplacement" class="actions">
        <button v-if="saved.status === 'restored'" class="button button-primary" type="button" @click="openEditor()">Resume character</button>
        <button v-if="saved.status === 'empty'" class="button button-primary" type="button" @click="openEditor()">Start a character</button>
        <button v-if="saved.status === 'restored' || saved.status === 'recovery'" id="new-character" type="button" class="button button-secondary" @click="requestReplacement">
          {{ saved.status === 'recovery' ? 'Replace saved character' : 'New character' }}
        </button>
        <button v-if="saved.status === 'error'" class="button button-secondary" type="button" @click="loadStart">Retry loading</button>
      </div>

      <section v-else class="confirmation" aria-labelledby="entry-replace-heading">
        <h2 id="entry-replace-heading">Replace the saved character?</h2>
        <p>Starting over replaces the character stored in this browser.</p>
        <div class="actions">
          <button id="cancel-replacement" class="button button-secondary" type="button" @click="cancelReplacement">Cancel</button>
          <button class="button button-danger" type="button" @click="openEditor(true)">Replace saved character</button>
        </div>
      </section>
    </div>
  </main>

  <main v-else class="app-shell editor">
    <section v-if="confirmReplacement" class="confirmation" aria-labelledby="replace-heading">
      <h2 id="replace-heading">Replace the saved character?</h2>
      <p>Starting over replaces the character stored in this browser.</p>
      <div class="actions">
        <button id="cancel-replacement" class="button button-secondary" type="button" @click="cancelReplacement">Keep editing</button>
        <button class="button button-danger" type="button" @click="openEditor(true)">Replace saved character</button>
      </div>
    </section>

    <div class="editor-heading">
      <div>
        <h1>{{ view === 'edit' ? 'Character builder' : 'Character review' }}</h1>
        <p>Level 1 · {{ catalog.manifest.name }}</p>
      </div>
      <div class="editor-actions">
        <span class="save-status" :data-status="saveStatus" role="status">{{ saveLabel }}</span>
        <button v-if="view === 'edit'" class="button button-secondary" type="button" @click="openReview">Review character</button>
        <button v-else class="button button-secondary" type="button" @click="edit()">Edit character</button>
      </div>
    </div>

    <div v-if="saveMessage && saveStatus === 'unsaved'" class="save-error">
      <p role="alert">{{ saveMessage }}</p>
      <button class="button button-secondary" type="button" @click="saveDraft()">Retry saving</button>
    </div>

    <CharacterReview v-if="view === 'review'" :result="current" :name="characterName"
      :summary-label="summaryLabel" @edit="edit" />

    <div v-else class="editor-grid">
      <aside class="live-sheet" aria-label="Character dashboard">
        <CharacterActions :result="current" dashboard @edit="edit" />
        <section class="live-statistics" aria-labelledby="live-sheet-heading">
          <div class="sheet-heading">
            <h2 id="live-sheet-heading">{{ characterName }}</h2>
            <p>{{ summaryLabel || 'Level 1 character' }}</p>
          </div>
          <div class="sheet-body">
            <CharacterStats :stats="current.stats" />
            <p class="sheet-state" :data-complete="current.complete" role="status">
              {{ current.complete ? 'Character complete' : 'Character in progress' }}
            </p>
          </div>
        </section>
      </aside>
      <form class="builder-form" novalidate @submit.prevent="openReview">
        <section class="form-section" aria-labelledby="details-heading">
          <h2 id="details-heading">Character details</h2>
          <div class="detail-grid">
            <div class="field character-name">
              <label for="character-name">Character name</label>
              <input id="character-name" v-model="choices.name" type="text" autocomplete="off"
                :aria-invalid="showErrors && !!issue('name')" aria-describedby="name-error" />
              <p v-if="showErrors && issue('name')" id="name-error" class="error">{{ issue('name') }}</p>
            </div>
            <div class="field">
              <label for="character-race">Race</label>
              <select id="character-race" v-model="choices.raceId" :aria-invalid="showErrors && !!issue('race')" aria-describedby="race-error">
                <option value="">Select a race</option>
                <option v-if="choices.raceId && !current.race" :value="choices.raceId">{{ choices.raceId }} (unavailable)</option>
                <option v-for="race in catalog.races" :key="race.id" :value="race.id">{{ race.name }}</option>
              </select>
              <p v-if="showErrors && issue('race')" id="race-error" class="error">{{ issue('race') }}</p>
            </div>
            <div class="field">
              <label for="character-class">Class</label>
              <select id="character-class" v-model="choices.classId" :aria-invalid="showErrors && !!issue('class')" aria-describedby="class-error">
                <option value="">Select a class</option>
                <option v-if="choices.classId && !current.characterClass" :value="choices.classId">{{ choices.classId }} (unavailable)</option>
                <option v-for="entry in catalog.classes" :key="entry.id" :value="entry.id">{{ entry.name }}</option>
              </select>
              <p v-if="showErrors && issue('class')" id="class-error" class="error">{{ issue('class') }}</p>
            </div>
          </div>
        </section>

        <section class="form-section" aria-labelledby="abilities-heading">
          <h2 id="abilities-heading">Ability scores</h2>
          <p class="section-note">Enter whole numbers from 3 to 18 before racial adjustments.</p>
          <table class="builder-table ability-table">
            <thead><tr><th scope="col">Ability</th><th scope="col">Base</th><th scope="col">Race</th><th scope="col">Final</th><th scope="col"><abbr title="Modifier">Mod</abbr></th></tr></thead>
            <tbody>
              <template v-for="ability in abilities" :key="ability">
                <tr>
                  <th scope="row"><label :for="`ability:${ability}`">{{ abilityNames[ability] }}</label></th>
                  <td>
                    <input :id="`ability:${ability}`" type="number" min="3" max="18" step="1" inputmode="numeric"
                      :aria-label="`${abilityNames[ability]} base score`" :value="choices.baseScores[ability] ?? ''"
                      :aria-invalid="(showErrors || choices.baseScores[ability] !== null) && !!issue(`ability:${ability}`)"
                      :aria-describedby="`score-error-${ability}`" @input="setScore(ability, $event)" />
                  </td>
                  <td>{{ current.abilities[ability].adjustment ? signed(current.abilities[ability].adjustment) : '—' }}</td>
                  <td class="emphasis">{{ current.abilities[ability].score ?? '—' }}</td>
                  <td>{{ signed(current.abilities[ability].modifier) }}</td>
                </tr>
                <tr v-if="(showErrors || choices.baseScores[ability] !== null) && issue(`ability:${ability}`)" class="table-error">
                  <td :id="`score-error-${ability}`" colspan="5" class="error">{{ issue(`ability:${ability}`) }}</td>
                </tr>
              </template>
            </tbody>
          </table>
        </section>

        <ChoiceEditor ref="choiceEditor" v-model:active-group="activeGroup" :groups="current.choiceGroups" @select="selectChoice" />

        <section class="form-section" aria-labelledby="skills-heading">
          <h2 id="skills-heading" tabindex="-1">Skills</h2>
          <p v-if="current.skillBudget === null" class="section-note">Choose a class and enter Intelligence to calculate the rank budget.</p>
          <p v-else class="budget-line"><strong>{{ current.spentRanks }} / {{ current.skillBudget }}</strong> ranks assigned</p>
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

        <div class="form-end">
          <button type="submit" class="button button-primary">Review character</button>
        </div>
      </form>

    </div>
  </main>
</template>
