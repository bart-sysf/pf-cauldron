<script setup lang="ts">
import { abilityAbbr } from '../engine/ability-substitution';
import { toggleStateIds } from '../engine/session';
import SearchableSelect from './SearchableSelect.vue';
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome';
import { computed, nextTick, onMounted, onUnmounted, provide, reactive, ref, shallowRef, toRaw, watch } from 'vue';
import { registerSW } from 'virtual:pwa-register';
import type { Catalog } from '../catalog/types';
import { characterCatalog } from '../catalog/character-catalog';
import { download } from './download';
import {
  applyChoice, characterSteps, createCharacter, evaluateCharacter, favoredAfterClassChange, rulesetVersion, withSecondFavored,
  ageCategories, type AgeCategory, type CharacterChoices, type CharacterStep,
} from '../engine/character';
import {
  characterHref, characterRoute, choiceGroupsForSection, sectionForField, sectionHref, sectionLabels, type CharacterView,
} from '../engine/character-sections';
import type { ChoiceCommand } from '../engine/choices';
import { evaluateCompanion, oracleMountOptions } from '../engine/companion';
import { levelCap } from '../engine/progression';
import { alternateTraits, favoredClassLimit, raceTypeText } from '../engine/racial-traits';
import { exportDocument, exportFileName, rosterDocument, rosterFileName } from '../engine/export-file';
import { readinessReminders } from '../engine/readiness';
import { toggleFavoriteSkill, toggleSkillRank } from '../engine/skill-allocation';
import { icons } from '../icons';
import { createCharacterStorage, type SyncLink } from '../storage/character-storage';
import { createSyncClient } from '../sync/sync-client';
import { createSyncService } from '../sync/sync-service';
import { createDraftSession, type DraftSession } from '../storage/draft-session';
import AbilityEditor from './AbilityEditor.vue';
import FlashNotices from './FlashNotices.vue';
import { flash, flashPending } from './useFlash';
import { captureInstallPrompt } from './useInstall';
import CharacterActions from './CharacterActions.vue';
import CharacterHeader from './CharacterHeader.vue';
import PrintSheet from './PrintSheet.vue';
import CharacterNav from './CharacterNav.vue';
import CharacterReview from './CharacterReview.vue';
import { revealElement } from './useSkillFamilies';
import DashboardStats from './DashboardStats.vue';
import ChoiceEditor from './ChoiceEditor.vue';
import RuleChoices from './RuleChoices.vue';
import { setRuleChoice } from '../engine/rule-fill';
import ProfileContext from './ProfileContext.vue';
import SkillsEditor from './SkillsEditor.vue';
import LevelUp from './LevelUp.vue';
import ShopPage from './ShopPage.vue';
import InventoryPage from './InventoryPage.vue';
import CraftPage from './CraftPage.vue';
import CompanionPage from './CompanionPage.vue';
import SpellsPage from './SpellsPage.vue';
import TablePage from './TablePage.vue';
import InstallHint from './InstallHint.vue';
import CharacterSnapshots from './CharacterSnapshots.vue';
import SettingsPage from './SettingsPage.vue';
import SourcesPage from './SourcesPage.vue';
import HomebrewPage from './HomebrewPage.vue';
import type { HomebrewPeer } from '../engine/homebrew';
import SyncConflictSheet from './SyncConflictSheet.vue';
import SyncDialog from './SyncDialog.vue';
import ExplainDialog from './ExplainDialog.vue';
import { explainHostKey, useExplainHost } from './useExplain';
import { isExtractCaster } from '../engine/extracts';

const { baseCatalog } = defineProps<{ baseCatalog: Catalog }>();
const storage = createCharacterStorage({
  rulesetVersion,
  sourceVersions: Object.fromEntries(baseCatalog.manifests.map((manifest) => [manifest.id, manifest.version])),
  onCommitted: (id, revision) => sync.committed(id, revision),
});
const sync = createSyncService({ storage, client: createSyncClient(), reactiveMap: () => reactive(new Map()) as never });
const links = shallowRef(new Map<string, SyncLink>());
async function refreshLinks() {
  try { links.value = new Map((await storage.listSync()).map((link) => [link.id, link])); } catch { /* sync links are optional */ }
}
const syncOpen = ref(false);
const conflictOpen = ref(false);
const syncBusy = ref(false);
const syncError = ref('');
const deleteRemote = ref(true);
type RosterResult = Awaited<ReturnType<typeof storage.list>>;

const phase = ref<'loading' | 'roster' | 'missing' | 'error' | 'character'>('loading');
const view = ref<CharacterView>({ mode: 'dashboard' });
const editLevel = ref<number>();
const focusField = ref<string>();
const homebrewSourceId = ref<string>();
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
const catalog = computed(() => characterCatalog(baseCatalog, choices.value));
const current = computed(() => evaluateCharacter(catalog.value, choices.value));
const activeId = computed(() => active.value?.id ?? '');
const explainHost = useExplainHost(() => phase.value === 'character' && active.value
  ? { catalog: catalog.value, choices: choices.value, characterId: activeId.value, sheet: current.value.progression, combat: false }
  : undefined);
provide(explainHostKey, { open: explainHost.open });
watch(() => [view.value.mode, 'section' in view.value ? view.value.section : '', activeId.value].join(), () => explainHost.close());
const activeLink = computed(() => links.value.get(activeId.value));
const activeSyncStatus = computed(() => activeLink.value ? sync.status.get(activeId.value) ?? 'synced' : undefined);
const activeConflict = computed(() => sync.conflicts.get(activeId.value));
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
const lockedSection = computed(() => committed.value && section.value === 'abilities');
const favoredCount = computed(() => favoredClassLimit(catalog.value.races.find(({ id }) => id === choices.value.raceId),
  alternateTraits(catalog.value, choices.value.raceId, choices.value.picks).replaced));
const dashboardHref = computed(() => characterHref({ mode: 'dashboard' }, activeId.value));
const resumeHref = computed(() => {
  const { creationStep, advancement } = choices.value;
  if (creationStep && advancement.length === 0 && current.value.mechanicalIssues.length > 0) {
    return sectionHref('create', creationStep, activeId.value);
  }
});
const levelUpBlock = computed(() => {
  const editing = editLevel.value !== undefined;
  if (editing) {
    if (active.value?.status === 'conflict') return 'Reload the saved character to resolve the current save conflict.';
    if (active.value?.revision == null || active.value.status === 'unsaved') return 'Save this character first.';
    return;
  }
  if (current.value.totalLevel >= levelCap) return 'This character has reached the level 20 cap.';
  if (active.value?.status === 'conflict') return 'Reload the saved character to resolve the current save conflict.';
  if (active.value?.revision == null || active.value.status === 'unsaved') return 'Save this character first.';
  if (!current.value.characterClass?.progression) return 'Choose a class first.';
  if (current.value.abilities.con.modifier === null) return 'Set Constitution before leveling up.';
});
// A complete character without advancement is finished: same effect as "Finish creation".
watch(
  () => phase.value === 'character' && view.value.mode === 'dashboard' && active.value && choices.value.creationStep !== null
    && choices.value.advancement.length === 0 && current.value.mechanicalIssues.length === 0 ? active.value : undefined,
  (session) => {
    if (!session) return;
    session.choices.creationStep = null;
    void session.flush();
  },
  { immediate: true },
);
const casts = computed(() => current.value.progression.classHistory.some(({ casting }) => casting && casting.casterLevel >= 1));
const companion = computed(() => evaluateCompanion(catalog.value, choices.value, current.value));
const companionLabel = computed(() => companion.value?.label
  ?? (oracleMountOptions(catalog.value, current.value).length ? 'Mount' : undefined));
const levelUpHref = computed(() => characterHref({ mode: 'level-up' }, activeId.value));
const snapshotsHref = computed(() => characterHref({ mode: 'snapshots' }, activeId.value));
const sourcesHref = computed(() => characterHref({ mode: 'character-sources' }, activeId.value));
const snapshotCount = computed(() => choices.value.snapshots?.length ?? 0);
const reminders = computed(() => readinessReminders(catalog.value, choices.value, current.value));
const showActions = computed(() => current.value.issues.length > 0 || reminders.value.length > 0);
const classLine = computed(() => current.value.classBreakdown.map(({ name, level }) => `${name} ${level}`).join(' / '));
const identityLine = computed(() => [current.value.race?.name, classLine.value].filter(Boolean).join(' · '));
const overviewIdentity = computed(() => [
  current.value.race?.name,
  current.value.classBreakdown.length === 1 ? current.value.classBreakdown[0].name : classLine.value,
].filter(Boolean).join(' · '));
const editorLabel = computed(() => section.value
  ? `${sectionLabels[section.value]}${view.value.mode === 'create' ? ` · Step ${stepIndex.value + 1} of ${characterSteps.length}` : ''}` : undefined);
const destinationTitle = computed(() => destination.value.mode === 'dashboard' ? 'Dashboard'
  : ['settings', 'snapshots', 'character-sources', 'homebrew'].includes(destination.value.mode) ? 'Choose a character'
  : destination.value.mode === 'table' ? 'Choose a character for the table'
  : destination.value.mode === 'print' ? 'Choose a character to print'
  : destination.value.mode === 'level-up' ? 'Choose a character to level up'
    : destination.value.mode === 'shop' ? 'Choose a character for the shop'
      : destination.value.mode === 'inventory' ? 'Choose a character for the inventory'
        : destination.value.mode === 'craft' ? 'Choose a character to craft for'
        : destination.value.mode === 'companion' ? 'Choose a character for the companion page'
        : destination.value.mode === 'spells' ? 'Choose a character for spells'
    : 'section' in destination.value ? `Choose a character for ${sectionLabels[destination.value.section]}` : 'Dashboard');
const saveState = computed<{ label: string; tone: 'ok' | 'busy' | 'error'; action?: 'retry' | 'reload' }>(() => {
  const session = active.value;
  if (session?.status === 'saved') return { label: 'Saved', tone: 'ok' };
  if (session?.status === 'conflict') return { label: 'Save conflict', tone: 'error', action: 'reload' };
  if (session?.status === 'unsaved' && session.message) return { label: 'Not saved', tone: 'error', action: 'retry' };
  return { label: 'Saving…', tone: 'busy' };
});
const appearance = [
  { key: 'hair', label: 'Hair' }, { key: 'height', label: 'Height' }, { key: 'age', label: 'Age' },
  { key: 'eyes', label: 'Eyes' }, { key: 'weight', label: 'Weight' },
] as const;

const ageNote = computed(() => {
  const age = ageCategories.find(({ id }) => id === choices.value.ageCategory);
  return age ? `${age.physical} Str, Dex and Con, +${age.mental} Int, Wis and Cha.` : 'No ability changes.';
});
function setAgeCategory(event: Event) {
  const id = (event.target as HTMLSelectElement).value as AgeCategory | '';
  if (id) choices.value.ageCategory = id;
  else delete choices.value.ageCategory;
}

const characterName = (name: string) => name.trim() || 'Unnamed character';
/** Other characters in this browser that hold homebrew, read each time Sources opens. */
const peers = shallowRef<HomebrewPeer[]>([]);
watch(() => phase.value === 'character' && view.value.mode === 'character-sources' ? activeId.value : '', async (id, _, onCleanup) => {
  peers.value = [];
  if (!id) return;
  let cancelled = false;
  onCleanup(() => { cancelled = true; });
  const list = await storage.list();
  if (cancelled || list.status !== 'listed' || activeId.value !== id) return;
  peers.value = list.characters.filter((entry) => entry.id !== id && entry.choices.homebrew?.length)
    .map((entry) => ({ id: entry.id, name: characterName(entry.choices.name), homebrew: structuredClone(toRaw(entry.choices.homebrew!)) }));
}, { immediate: true });
const rosterRows = computed(() => {
  if (roster.value?.status !== 'listed') return [];
  return roster.value.characters.map(({ id, choices }) => {
    const { race, totalLevel, classBreakdown, issues } = evaluateCharacter(characterCatalog(baseCatalog, choices), choices);
    const classes = classBreakdown.map(({ name, level }) => `${name} ${level}`).join(' / ');
    return {
      id, name: characterName(choices.name),
      details: [race?.name, `Level ${totalLevel}`, classes].filter(Boolean).join(' · '),
      outstanding: issues.length,
      synced: links.value.has(id),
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
  document.title = `${text} · Cauldron`;
}

function chooseRule(id: string, index: number, value: string) {
  const next = setRuleChoice(choices.value.ruleChoices, id, index, value);
  if (next) choices.value.ruleChoices = next;
  else delete choices.value.ruleChoices;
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
    'favored-classes': 'character-favored', 'divine-concept': 'character-divine-concept',
    gender: 'character-gender', handedness: 'character-handedness', region: 'character-region',
    bio: 'character-bio', age: 'character-age', hair: 'character-hair', height: 'character-height',
    eyes: 'character-eyes', weight: 'character-weight',
  };
  const target = document.getElementById(targets[field] ?? field);
  target?.closest('details')?.setAttribute('open', '');
  // A skill in a collapsed family opens its family first.
  revealElement(target);
  await nextTick();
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
    // The old equipment page is the inventory now; keep the query.
    if (route.redirect) history.replaceState(null, '', characterHref(route.view, route.id, route.field));
    active.value = session;
    view.value = route.view;
    editLevel.value = route.level;
    focusField.value = route.field;
    homebrewSourceId.value = route.source;
    phase.value = 'character';
    if (journey === 'checkpoint' && route.view.mode === 'create') session.choices.creationStep = route.view.section;
    if (journey === 'finish') session.choices.creationStep = null;
    title(route.view.mode === 'level-up' ? (route.level ? `Edit level ${route.level}` : 'Level up') : route.view.mode === 'table' ? 'At the table' : route.view.mode === 'print' ? 'Print sheet' : route.view.mode === 'settings' ? 'Settings' : route.view.mode === 'snapshots' ? 'Snapshots' : route.view.mode === 'character-sources' ? 'Sources' : route.view.mode === 'homebrew' ? 'Homebrew' : route.view.mode === 'shop' ? 'Shop' : route.view.mode === 'inventory' ? 'Inventory' : route.view.mode === 'craft' ? 'Craft' : route.view.mode === 'companion' ? (companion.value?.label ?? 'Companion') : route.view.mode === 'spells' ? 'Spells' : section.value ? sectionLabels[section.value] : characterName(session.choices.name));
    await nextTick();
    if (navigation !== routeSequence) return;
    if (route.field) {
      // The level page focuses its own field.
      if (route.view.mode !== 'level-up') await focusCorrection(route.field, navigation);
    } else if (focus) focusHeading();
    return;
  }

  active.value = undefined;
  phase.value = 'loading';
  destination.value = route.kind === 'choose' || route.kind === 'legacy' ? route.view : { mode: 'dashboard' };
  await Promise.all([...sessions.values()].map(({ settled }) => settled()));
  if (navigation !== routeSequence) return;
  const [list] = await Promise.all([storage.list(), refreshLinks()]);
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

onMounted(() => {
  document.addEventListener('click', onLink);
  window.addEventListener('popstate', onHistory);
  if (import.meta.env.PROD) {
    const update = registerSW({
      immediate: true,
      onNeedRefresh: () => flash('A new version of Cauldron is ready.', { label: 'Reload', run: () => void update() }, 600_000),
      onOfflineReady: () => flash('Cauldron now works offline.'),
    });
  }
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('online', onOnline);
  window.addEventListener('beforeinstallprompt', captureInstallPrompt);
  sync.onReplaced((id) => {
    void refreshLinks();
    if (active.value?.id !== id) return;
    void showLocation({ reload: true, focus: false });
    flash('Updated from another device');
  });
  sync.onNotice((message) => { void refreshLinks(); flash(message); });
  void refreshLinks();
  flashPending();
  void showLocation({ focus: false });
});
function pullActive() {
  if (phase.value === 'character' && activeId.value) void sync.pull(activeId.value).then(refreshLinks);
}
function onVisible() {
  if (document.visibilityState === 'visible') pullActive();
}
function onOnline() {
  pullActive();
}
watch(() => (phase.value === 'character' ? activeId.value : ''), (id) => {
  syncOpen.value = false;
  conflictOpen.value = false;
  if (id) pullActive();
});
watch(() => activeConflict.value !== undefined, (open) => { if (open) conflictOpen.value = true; });
watch(() => [...sync.status.entries()].join(), () => { void refreshLinks(); });
onUnmounted(() => {
  document.removeEventListener('visibilitychange', onVisible);
  window.removeEventListener('online', onOnline);
  window.removeEventListener('beforeinstallprompt', captureInstallPrompt);
  document.removeEventListener('click', onLink);
  window.removeEventListener('popstate', onHistory);
  sessions.forEach(({ stop }) => stop());
});

function newId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function openNew() {
  const id = newId();
  const session = createDraftSession(storage, id, createCharacter(baseCatalog), null);
  sessions.set(id, session);
  void session.flush();
  navigate(sectionHref('create', 'information', id));
}

function exportCharacter() {
  const session = active.value;
  if (!session) return;
  const now = new Date();
  const record = storage.exportRecord(session.id, toRaw(session.choices));
  download(`${JSON.stringify(exportDocument(record, __APP_VERSION__, now), null, 2)}\n`, exportFileName(session.choices.name, now));
  flash(`Exported ${characterName(session.choices.name)}`);
}

function exportRoster() {
  if (roster.value?.status !== 'listed') return;
  const choicesById = new Map(roster.value.characters.map((entry) => [entry.id, entry.choices]));
  const records = rosterRows.value.flatMap(({ id }) => {
    const entry = choicesById.get(id);
    return entry ? [storage.exportRecord(id, toRaw(entry))] : [];
  });
  if (!records.length) return;
  const now = new Date();
  download(`${JSON.stringify(rosterDocument(records, __APP_VERSION__, now), null, 2)}\n`, rosterFileName(now));
  flash(`Exported ${records.length} ${records.length === 1 ? 'character' : 'characters'}`);
}

const importInput = ref<HTMLInputElement>();
const importErrors = ref<string[]>([]);
async function importFiles(files: File[]) {
  importErrors.value = [];
  const imported: string[] = [];
  for (const file of files) {
    const parsed = storage.readImportFile(await file.text());
    if (!parsed.ok) {
      importErrors.value.push(`${file.name}: ${parsed.message}`);
      continue;
    }
    for (const position of parsed.skipped) {
      importErrors.value.push(`${file.name}: character ${position} uses a format or rules this version of Cauldron can't read.`);
    }
    for (const choices of parsed.characters) {
      const created = await storage.create(newId(), choices);
      if (created.ok) imported.push(characterName(choices.name));
      else importErrors.value.push(`${file.name}: ${created.message}`);
    }
  }
  roster.value = await storage.list();
  if (imported.length && !importErrors.value.length) {
    flash(imported.length === 1 ? `Imported ${imported[0]}` : `Imported ${imported.length} characters`);
  }
}
async function onImport(event: Event) {
  const input = event.target as HTMLInputElement;
  const files = [...(input.files ?? [])];
  input.value = '';
  if (files.length) await importFiles(files);
}

function stepHref(step: CharacterStep) {
  return sectionHref('create', step, activeId.value);
}

function editHref(field: string) {
  if (field.startsWith('spells:')) return characterHref({ mode: 'spells' }, activeId.value, field);
  if (field.startsWith('inventory:')) return characterHref({ mode: 'inventory' }, activeId.value, field);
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

function chooseClass(id: string) {
  choices.value.favoredClassIds = favoredAfterClassChange(choices.value.favoredClassIds, choices.value.classId, id);
  choices.value.classId = id;
}

const secondFavored = computed(() => {
  const [first, second] = choices.value.favoredClassIds;
  return first === choices.value.classId ? second ?? '' : '';
});
const legacyFavored = computed(() => {
  const ids = choices.value.favoredClassIds;
  if (favoredCount.value > 1 || !ids.length || (ids.length === 1 && ids[0] === choices.value.classId)) return undefined;
  return catalog.value.classes.find(({ id }) => id === ids[0])?.name ?? ids[0];
});

function levelApplied() {
  if (view.value.mode !== 'level-up') return;
  history.replaceState(null, '', dashboardHref.value);
  void showLocation();
}

function toggleSkill(id: string) {
  const session = active.value;
  if (!session || session.status === 'conflict') return;
  const ranks = toggleSkillRank(catalog.value, toRaw(session.choices), id);
  if (ranks) session.choices.skillRanks = ranks;
}

function toggleFavorite(id: string) {
  const session = active.value;
  if (!session || session.status === 'conflict') return;
  session.choices.favoriteSkills = toggleFavoriteSkill(session.choices, id);
  void session.flush();
}

function save() {
  const session = active.value;
  if (!session || session.status === 'conflict') return;
  void session.flush();
}

function toggleState(id: string) {
  const session = active.value;
  if (!session || session.status === 'conflict') return;
  const { states, stateChoices } = current.value;
  session.choices.activeStates = toggleStateIds([...states, ...stateChoices], session.choices.activeStates ?? [], id).active;
  void session.flush();
}

async function openSyncDialog() {
  syncError.value = '';
  await refreshLinks();
  syncOpen.value = true;
}
function openSyncStatus() {
  if (activeConflict.value) conflictOpen.value = true;
  else void openSyncDialog();
}
async function enableSync() {
  const session = active.value;
  if (!session || syncBusy.value) return;
  syncBusy.value = true;
  syncError.value = '';
  try {
    await session.settled();
    const result = await sync.enable(session.id);
    if (result.ok) await refreshLinks();
    else syncError.value = result.message;
  } finally {
    syncBusy.value = false;
  }
}
async function stopSync() {
  const session = active.value;
  if (!session || syncBusy.value) return;
  syncBusy.value = true;
  syncError.value = '';
  try {
    const result = await sync.stop(session.id);
    if (result.ok) await refreshLinks();
    else syncError.value = result.message;
  } finally {
    syncBusy.value = false;
  }
}
async function resolveConflict(keep: 'remote' | 'local') {
  const session = active.value;
  if (!session || syncBusy.value) return;
  syncBusy.value = true;
  try {
    await sync.resolve(session.id, keep);
    conflictOpen.value = false;
    await refreshLinks();
  } finally {
    syncBusy.value = false;
  }
}

function openDelete() {
  deleteError.value = '';
  deleteRemote.value = true;
  deleteDialog.value?.showModal();
}

async function deleteCharacter() {
  const session = active.value;
  if (!session || deleting.value) return;
  deleting.value = true;
  deleteError.value = '';
  try {
    await session.settled();
    if (activeLink.value && deleteRemote.value) {
      const remote = await sync.deleteRemote(session.id);
      if (!remote.ok) {
        deleteError.value = "Couldn't delete the synced copy. Try again or untick the box.";
        return;
      }
    }
    const result = await storage.remove(session.id, session.revision);
    if (!result.ok) {
      deleteError.value = result.message;
      return;
    }
    session.stop();
    sessions.delete(session.id);
    sync.status.delete(session.id);
    await refreshLinks();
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
const raceOptions = computed(() => catalogOptions(catalog.value.races, choices.value.raceId).map((option) => {
  const race = catalog.value.races.find(({ id }) => id === option.value);
  if (!race) return option;
  const title = `${raceTypeText(race)} · ${race.size === 'small' ? 'Small' : 'Medium'} · ${race.speed} ft`;
  if (catalog.value.sourceIdByKind.races?.[race.id] !== 'arg') return { ...option, title };
  const adjustments = race.effects.flatMap((effect) => effect.kind === 'ability-adjustment' && effect.ability !== 'chosen'
    ? [`${effect.value > 0 ? '+' : ''}${effect.value} ${abilityAbbr(effect.ability)}`] : []);
  return { ...option, title, group: 'Advanced Race Guide', detail: [adjustments.join(', '), title].filter(Boolean).join(' · ') };
}));
// Computed so an edit elsewhere keeps the same array, and the open list keeps its highlighted option.
const deityOptions = computed(() => catalogOptions(
  [...catalog.value.deities].sort((a, b) => a.name.localeCompare(b.name)), choices.value.deityId ?? ''));
function catalogOptions(entries: { id: string; name: string }[], selected: string) {
  const options = entries.map(({ id, name }) => ({ value: id, label: name }));
  if (selected && !entries.some(({ id }) => id === selected)) options.unshift({ value: selected, label: `${selected} (unavailable)` });
  return options;
}
</script>

<template>
  <CharacterHeader v-if="phase === 'character' && active" :name="characterName(choices.name)" :identity="identityLine"
    :status="saveState.label" :status-tone="saveState.tone" :status-action="saveState.action" :heading="false"
    :settings-href="characterHref({ mode: 'settings' }, activeId)" :sources-href="sourcesHref" :snapshots-href="snapshotsHref" :print-href="characterHref({ mode: 'print' }, activeId)"
    :sync-status="activeSyncStatus" @sync="openSyncDialog" @sync-status="openSyncStatus"
    @retry="save()" @reload="showLocation({ reload: true })" @delete="openDelete" @export="exportCharacter" />
  <header v-else class="app-header">
    <div class="app-shell app-header-inner">
      <div class="app-brand">
        <span class="brand-lockup"><a class="wordmark" href="/"><FontAwesomeIcon :icon="icons.cauldron" class="wordmark-icon" /><span class="wordmark-stack"><span class="preview-badge" title="Cauldron is in preview and may still have bugs">Preview</span><span class="wordmark-text">Cauldron</span></span></a></span>
        <span class="brand-divider" aria-hidden="true"></span>
        <span class="ruleset-label" aria-label="Pathfinder 1e character workbench">Pathfinder 1e<span class="ruleset-extra"> character workbench</span></span>
      </div>
    </div>
  </header>
  <FlashNotices />
  <CharacterNav v-if="phase === 'character' && active" :view="view" :character-id="activeId"
    :editor-label="editorLabel" :back-href="dashboardHref" :casts="casts" :companion="companionLabel" />
  <p v-if="phase === 'character' && active?.message" class="error sheet-error app-shell" role="alert">{{ active.message }}</p>

  <main v-if="phase === 'loading'" class="app-shell entry" aria-busy="true">
    <h1>Cauldron</h1>
    <p role="status">Loading saved characters…</p>
  </main>

  <main v-else-if="phase === 'roster'" class="app-shell entry">
    <div class="entry-card entry-roster">
      <h1 id="character-view-heading" tabindex="-1">{{ destinationTitle }}</h1>
      <p v-if="destination.mode === 'dashboard'" class="entry-intro">Create a Pathfinder First Edition character or reopen a saved one. Characters are saved in this browser.</p>
      <h2 v-if="destination.mode === 'dashboard'" class="roster-heading">Saved characters</h2>
      <InstallHint />
      <p v-if="roster?.status === 'error'" class="feedback error" role="alert">{{ roster.message }}</p>
      <p v-if="importErrors.length" class="feedback error" role="alert">
        <template v-for="(line, index) in importErrors" :key="index"><br v-if="index" />{{ line }}</template>
      </p>
      <p v-if="roster?.status === 'listed' && roster.recovery" class="feedback error" role="status">{{ roster.recovery }}</p>
      <ul v-if="rosterRows.length" class="roster-list">
        <li v-for="entry in rosterRows" :key="entry.id">
          <a :href="characterHref(destination, entry.id)">
            <span class="roster-character">
              <strong>{{ entry.name }}</strong>
              <span v-if="entry.details">{{ entry.details }}</span>
              <span v-if="(nameCounts.get(entry.name) ?? 0) > 1" class="roster-id">ID {{ distinguishingId(entry) }}</span>
              <span v-if="entry.synced" class="roster-synced"><FontAwesomeIcon :icon="icons.cloudCheck" class="button-icon" />Synced</span>
            </span>
            <span v-if="entry.outstanding === 0" class="roster-count roster-count-ready">
              <FontAwesomeIcon :icon="icons.diceD20" class="button-icon" />Ready to play</span>
            <span v-else class="roster-count roster-count-open">
              <FontAwesomeIcon :icon="icons.warning" class="button-icon" />{{ entry.outstanding }} open {{ entry.outstanding === 1 ? 'action' : 'actions' }}</span>
          </a>
        </li>
      </ul>
      <p v-else-if="roster?.status === 'listed'" class="roster-empty">No characters saved yet.</p>
      <div class="actions">
        <button id="new-character" type="button" class="button button-primary" @click="openNew">New character</button>
        <button type="button" class="button button-secondary" @click="importInput?.click()"><FontAwesomeIcon :icon="icons.upload" class="button-icon" />Import characters</button>
        <button v-if="rosterRows.length" type="button" class="button button-secondary" @click="exportRoster"><FontAwesomeIcon :icon="icons.fileDown" class="button-icon" />Export all characters</button>
        <input id="import-characters" ref="importInput" type="file" accept=".json,application/json" multiple hidden @change="onImport" />
        <button v-if="roster?.status === 'error'" type="button" class="button button-secondary" @click="showLocation()">Retry loading</button>
      </div>
      <p v-if="destination.mode === 'dashboard'" class="entry-guide entry-guide-below"><a href="/guide/">Getting started with Cauldron and other documentation</a></p>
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
    <LevelUp :key="`${activeId}:${editLevel ?? 'new'}`" :catalog="catalog" :choices="choices" :result="current" :session="active" :block="levelUpBlock"
      :edit-level="editLevel" :focus-field="focusField"
      :dashboard-href="dashboardHref" :edit-href="editHref" @reload="showLocation({ reload: true })" @applied="levelApplied" />
  </main>

  <main v-else-if="active && view.mode === 'print'" class="editor editor-sheet print-page">
    <PrintSheet :key="activeId" :catalog="catalog" :choices="choices" :back-href="dashboardHref" />
  </main>

  <main v-else-if="active && view.mode === 'table'" class="editor editor-sheet">
    <TablePage :key="activeId" :catalog="catalog" :choices="choices" :result="current" :session="active" />
  </main>

  <main v-else-if="active && view.mode === 'settings'" class="editor editor-sheet">
    <SettingsPage :key="activeId" :catalog="catalog" :choices="choices" :result="current"
      :session="active" :character-id="activeId" />
  </main>

  <main v-else-if="active && view.mode === 'snapshots'" class="editor editor-sheet">
    <div class="editor-heading"><div><h1 id="character-view-heading" tabindex="-1">Snapshots</h1></div></div>
    <CharacterSnapshots :key="activeId" :catalog="catalog" :choices="choices" :session="active" :locked="active.status === 'conflict'" />
  </main>

  <main v-else-if="active && view.mode === 'character-sources'" class="editor editor-sheet">
    <SourcesPage :key="activeId" :catalog="catalog" :base-catalog="baseCatalog" :peers="peers" :choices="choices" :result="current"
      :session="active" :character-id="activeId" @navigate="navigate" />
  </main>

  <main v-else-if="active && view.mode === 'homebrew'" class="editor editor-sheet">
    <HomebrewPage :key="`${activeId}:${homebrewSourceId}`" :catalog="catalog" :choices="choices" :result="current" :session="active"
      :character-id="activeId" :source-id="homebrewSourceId" />
  </main>

  <main v-else-if="active && view.mode === 'shop'" class="editor editor-sheet">
    <ShopPage :key="activeId" :catalog="catalog" :choices="choices" :result="current" :session="active" :character-id="activeId" />
  </main>

  <main v-else-if="active && view.mode === 'spells'" class="editor editor-sheet">
    <SpellsPage :key="activeId" :catalog="catalog" :choices="choices" :result="current" :session="active" />
  </main>

  <main v-else-if="active && view.mode === 'inventory'" class="editor editor-sheet">
    <InventoryPage :key="activeId" :catalog="catalog" :choices="choices" :result="current" :session="active" />
  </main>

  <main v-else-if="active && view.mode === 'craft'" class="editor editor-sheet">
    <CraftPage :key="activeId" :catalog="catalog" :choices="choices" :result="current" :session="active" :character-id="activeId" />
  </main>

  <main v-else-if="active && view.mode === 'companion'" class="editor editor-sheet">
    <CompanionPage :key="activeId" :catalog="catalog" :choices="choices" :result="current" :session="active" :character-id="activeId" />
  </main>

  <main v-else-if="active" class="editor editor-sheet" :class="{ 'dashboard-page': !section }">
    <div class="editor-heading">
      <div>
        <h1 id="character-view-heading" tabindex="-1">{{ section ? sectionLabels[section] : 'Dashboard' }}</h1>
      </div>
    </div>
    <div v-if="!section" class="dashboard-shortcuts">
      <a v-if="showActions" class="action-jump sheet-action-jump" href="#character-actions" @click.prevent="jumpToActions">Jump to character actions</a>
      <InstallHint />
    </div>
    <div class="character-workspace">
      <DashboardStats v-if="!section" :catalog="catalog" :result="current" :choices="choices" :character-id="activeId" @toggle-state="toggleState" />
      <div class="character-content" @focusin="rememberContentFocus">
        <CharacterReview v-if="!section" :catalog="catalog" :result="current" :choices="choices" :character-id="activeId" :edit-href="editHref" @toggle-favorite="toggleFavorite" @toggle-state="toggleState">
          <template #overview>
            <section class="review-section character-overview" aria-labelledby="character-overview-heading">
              <h2 id="character-overview-heading">{{ characterName(choices.name) }}</h2>
              <div class="character-overview-details">
                <p><strong>Level {{ current.totalLevel }}</strong><template v-if="overviewIdentity"> · {{ overviewIdentity }}</template></p>
                <a v-if="!levelUpBlock" :href="levelUpHref" class="edit-link">Level up</a>
                <p v-else-if="current.totalLevel >= levelCap" class="section-note">Level 20 cap reached</p>
                <a :href="snapshotsHref" class="edit-link">{{ snapshotCount ? `Snapshots (${snapshotCount})` : 'Snapshots' }}</a>
              </div>
            </section>
          </template>
        </CharacterReview>
        <div v-else-if="lockedSection" class="builder-form">
          <section class="form-section">
            <p>These starting choices were committed when this character advanced. The character sheet shows the current totals and details.</p>
            <CharacterReview :catalog="catalog" :result="current" :choices="choices" :character-id="activeId" :edit-href="editHref" :only="section" />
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
                  :options="raceOptions" />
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
              <div class="field">
                <label for="character-age-category">Age category</label>
                <select id="character-age-category" :value="choices.ageCategory ?? ''" aria-describedby="age-category-note" @change="setAgeCategory">
                  <option value="">Adult</option>
                  <option v-for="age in ageCategories" :key="age.id" :value="age.id">{{ age.name }}</option>
                </select>
                <p id="age-category-note" class="section-note">{{ ageNote }}</p>
              </div>
            </div>
            <div class="detail-grid faith-fields">
              <div class="field">
                <label for="character-deity">Deity <span class="section-note">Optional</span></label>
                <SearchableSelect id="character-deity" v-model="deityId" search-label="Search deities"
                  placeholder="No deity" :aria-invalid="issue('deity') ? true : undefined"
                  :aria-describedby="issue('deity') ? 'deity-error' : undefined"
                  :options="deityOptions" />
                <p v-if="issue('deity')" id="deity-error" class="error">{{ issue('deity') }}</p>
              </div>
              <div class="field">
                <label for="character-alignment">Alignment</label>
                <SearchableSelect id="character-alignment" v-model="choices.alignment" search-label="Search alignments"
                  :aria-invalid="issue('alignment') ? true : undefined"
                  :aria-describedby="issue('alignment') ? 'alignment-error' : undefined"
                  :options="current.alignmentOptions.map(({ alignment, reason }) => ({
                    value: alignment, label: (alignment || 'Unset') + (reason ? ' (restricted)' : ''), disabled: !!reason, title: reason,
                  }))" />
                <p v-if="issue('alignment')" id="alignment-error" class="error">
                  {{ issue('alignment') }}
                </p>
              </div>
              <div class="field">
                <label for="character-divine-concept">Divine concept <span class="section-note">For clerics and inquisitors without a deity</span></label>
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

          <AbilityEditor v-else-if="section === 'abilities'" v-model="choices" :result="current" :catalog="catalog" />

          <section v-else-if="section === 'class'" class="form-section" aria-label="Character class">
            <div class="field class-field">
              <label for="character-class">Class</label>
              <SearchableSelect id="character-class" :model-value="choices.classId" @update:model-value="chooseClass" search-label="Search classes"
                placeholder="Select a class" :disabled="committed" :aria-describedby="issue('class') ? 'class-error' : undefined"
                :options="catalogOptions(catalog.classes.filter(({ prestige, id }) => !prestige || id === choices.classId), choices.classId)" />
              <p v-if="committed" class="section-note">Class and favored classes were set when this character advanced. You can still change the choices below.</p>
              <p v-if="issue('class')" id="class-error" class="section-note">{{ issue('class') }}</p>
              <p v-if="isExtractCaster(choices.classId)" class="section-note">Formulae require Intelligence of at least 10 plus their level. If your historical Intelligence is below 11, no opening formula choice is available; improve the score to recover it.</p>
            </div>
            <p v-for="field in ['alignment', 'deity', 'divine-concept']" :key="field" class="section-note">
              <template v-if="current.mechanicalIssues.some((entry) => entry.field === field)">
                {{ issue(field) }} <a :href="editHref(field)">Edit {{ field.replace('-', ' ') }}</a>
              </template>
            </p>
            <div v-if="current.characterClass && favoredCount > 1" class="field class-field">
              <label for="character-favored">Second favored class</label>
              <SearchableSelect id="character-favored" :model-value="secondFavored" search-label="Search favored classes"
                placeholder="Choose a second favored class" :disabled="committed" :aria-describedby="issue('favored-classes') ? 'favored-error' : 'favored-note'"
                :options="catalog.classes.filter(({ id, prestige }) => id !== choices.classId && !prestige).map(({ id, name }) => ({ value: id, label: name }))"
                @update:model-value="choices.favoredClassIds = withSecondFavored(choices.classId, $event)" />
              <p id="favored-note" class="section-note">Half-elves have two favored classes. Your starting class, {{ current.characterClass.name }}, is the first.</p>
              <p v-if="issue('favored-classes')" id="favored-error" class="section-note">{{ issue('favored-classes') }}</p>
            </div>
            <div v-else-if="current.characterClass && legacyFavored" class="field">
              <p class="section-note">Favored class: {{ legacyFavored }}. Your starting class is {{ current.characterClass.name }}.</p>
              <div class="actions">
                <button id="character-favored" type="button" class="button button-secondary" :disabled="committed" @click="choices.favoredClassIds = []">Make {{ current.characterClass.name }} the favored class</button>
              </div>
            </div>
          </section>

          <SkillsEditor v-else-if="section === 'skills'"
            :catalog="catalog" :choices="choices" :result="current" :character-id="activeId" @toggle="toggleSkill" @favorite="toggleFavorite" />
          <RuleChoices v-if="section === 'feats'" :views="current.progression.ruleChoices" @choose="chooseRule" />
          <ChoiceEditor v-if="sectionGroups.length" ref="choiceEditor" v-model:active-group="activeGroup"
            :catalog="catalog" :sources-href="sourcesHref"
            :groups="sectionGroups" :inspector-target="inspectorTarget" @select="selectChoice" />
        </div>
        <nav v-if="section && view.mode === 'create'" class="form-end step-actions" aria-label="Creation steps">
          <a v-if="stepIndex > 0" class="action-text" :href="stepHref(characterSteps[stepIndex - 1])" data-journey="checkpoint">Previous</a>
          <a v-if="stepIndex < characterSteps.length - 1" class="button button-primary step-next"
            :href="stepHref(characterSteps[stepIndex + 1])" data-journey="checkpoint">Next: {{ sectionLabels[characterSteps[stepIndex + 1]] }}</a>
          <a v-else class="button button-primary step-next" :href="dashboardHref" data-journey="finish">Finish creation</a>
        </nav>
      </div>
      <aside v-if="section && !lockedSection" class="editor-context" aria-label="What your choices do">
        <ProfileContext :catalog="catalog" :result="current" :choices="choices" :section="section" />
        <div ref="inspectorTarget"></div>
      </aside>
      <aside v-if="!section && showActions" id="character-actions" class="character-actions" tabindex="-1" aria-labelledby="character-actions-heading">
        <h2 id="character-actions-heading" class="visually-hidden">Character actions</h2>
        <a v-if="resumeHref" :href="resumeHref" class="button button-primary resume-action" data-journey="checkpoint">Continue creation</a>
        <CharacterActions :result="current" :character-id="activeId" :edit-href="editHref" :reminders="reminders" />
        <a class="action-jump return-to-content" href="#character-view-heading" @click.prevent="jumpBack">Back to character content</a>
      </aside>
    </div>
  </main>

  <SyncDialog v-if="syncOpen && phase === 'character' && active" :name="characterName(choices.name)" :link="activeLink"
    :status="activeSyncStatus" :last-synced-at="activeLink?.lastSyncedAt ?? null" :busy="syncBusy" :error="syncError"
    :save-label="saveState.label" :save-tone="saveState.tone" @enable="enableSync" @stop="stopSync" @close="syncOpen = false" />
  <ExplainDialog v-if="explainHost.explanation.value" :explanation="explainHost.explanation.value" :nested="explainHost.nested.value"
    @open="explainHost.push" @back="explainHost.back" @close="explainHost.close" />
  <SyncConflictSheet v-if="conflictOpen && activeConflict && phase === 'character'" :catalog="catalog" :conflict="activeConflict"
    :busy="syncBusy" @resolve="resolveConflict" @close="conflictOpen = false" />

  <dialog v-if="phase === 'character' && active" id="delete-character" ref="deleteDialog" class="delete-dialog"
    aria-labelledby="delete-heading" aria-describedby="delete-description" @cancel="deleting && $event.preventDefault()">
  <h2 id="delete-heading">Delete this character?</h2>
  <p id="delete-description"><strong>{{ characterName(choices.name) }}</strong> will be permanently removed from this browser.</p>
  <label v-if="activeLink" class="delete-remote"><input v-model="deleteRemote" type="checkbox" :disabled="deleting" /> Also delete the synced copy for all devices</label>
  <p v-if="deleteError" class="error" role="alert">{{ deleteError }}</p>
  <div class="actions">
    <button class="button button-secondary" type="button" autofocus :disabled="deleting" @click="deleteDialog?.close()">Cancel</button>
    <button class="button button-danger" type="button" :disabled="deleting" @click="deleteCharacter">{{ deleting ? 'Deleting…' : 'Delete character' }}</button>
  </div>
  </dialog>
</template>
