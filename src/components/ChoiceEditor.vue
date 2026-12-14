<script setup lang="ts">
import ChoiceOptionRow from './ChoiceOptionRow.vue';
import SearchableSelect from './SearchableSelect.vue';
import DisabledSourceResults from './DisabledSourceResults.vue';
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome';
import { computed, nextTick, ref, watch } from 'vue';
import { unfilteredCatalog } from '../catalog/character-catalog';
import { standardGroups, type Catalog, type TraitList } from '../catalog/types';
import { disabledSourceMatches, type SourceSearchScope } from '../catalog/source-search';
import type { EvaluatedChoiceGroup } from '../engine/character';
import { choiceTiles, showsTileDetails, usesTiles, type ChoiceTile } from '../engine/choice-tiles';
import { icons } from '../icons';
import { featChoices, replacementNotes, replacementNoteText, slotReplacements, type EvaluatedChoiceSlot } from '../engine/choices';
import { alternateTraitGroup } from '../engine/racial-traits';
import { choiceOptionGroups } from '../engine/choice-option-groups';
import { fuzzyFilter, fuzzyMatch, highlightParts } from '../engine/fuzzy';
import { domainGrants } from '../engine/domains';
import { traitGrant } from '../engine/character-traits';
import { learnableSpellLevel } from '../engine/spell-progression';

const props = defineProps<{ catalog: Catalog; sourcesHref: string; groups: EvaluatedChoiceGroup[]; activeGroup: string; inspectorTarget?: HTMLElement }>();
const emit = defineEmits<{
  'update:activeGroup': [id: string];
  select: [command: { slotId: string; optionId: string } | { slotId: string; index: number }];
}>();
const showAll = ref(false);
const search = ref('');
const traitList = ref<TraitList | ''>('');
const pageSize = 20;
const limit = ref(pageSize);
const childLimit = ref(pageSize);
const openFamily = ref('');
const targetId = ref('');
const inspectedId = ref('');
const inspectionFromSelected = ref(false);
const inspectedSlotId = ref('');
const featWorkspaceId = '$feats';
const isFeatSlot = ({ poolKind }: EvaluatedChoiceSlot) => poolKind === 'feats' || poolKind === 'unavailable';
const workspaces = computed<EvaluatedChoiceGroup[]>(() => {
  const slots = props.groups.flatMap((entry) => entry.slots.filter(isFeatSlot));
  if (!slots.length) return props.groups;
  const otherGroups = props.groups.flatMap((entry) => {
    const remaining = entry.slots.filter((slot) => !isFeatSlot(slot));
    if (remaining.length === entry.slots.length) return [entry];
    if (!remaining.length && !entry.granted.length) return [];
    return [{
      ...entry, slots: remaining,
      used: remaining.reduce((total, slot) => total + slot.used, 0),
      allowed: remaining.reduce((total, slot) => total + slot.allowed, 0),
      reason: remaining.length === 1 ? remaining[0].reason : undefined,
    }];
  });
  return [{
    id: featWorkspaceId,
    name: 'Feats',
    slots,
    granted: [],
    used: slots.reduce((total, slot) => total + slot.used, 0),
    allowed: slots.reduce((total, slot) => total + slot.allowed, 0),
  }, ...otherGroups];
});
const group = computed(() => workspaces.value.find((entry) => entry.id === props.activeGroup) ?? workspaces.value[0]);
const isFeats = computed(() => group.value?.id === featWorkspaceId);
const isFeatList = computed(() => isFeats.value || group.value?.id === standardGroups.levelFeat
  || group.value?.id === standardGroups.classFeats);
const listLayout = computed(() => isFeatList.value
  || !!group.value?.slots.some((entry) => !entry.replaceable && entry.options.length > 0));
const slot = computed(() => group.value?.slots.find((entry) => entry.id === targetId.value)
  ?? group.value?.slots.find((entry) => entry.allowed > 0) ?? group.value?.slots[0]);
const selected = computed(() => group.value?.slots.flatMap((entry) => entry.selected.map((pick) => ({
  ...pick, slotId: entry.id, slotName: entry.name, inspectable: entry.options.some(({ id }) => id === pick.id),
}))) ?? []);
const featOptions = computed(() => isFeats.value ? featChoices(group.value?.slots ?? []) : []);
const featAllowances = computed(() => ([
  { category: 'general', label: 'General feat slots' },
  { category: 'combat', label: 'Combat-only feat slots' },
]).map(({ category, label }) => {
  const open = group.value?.slots.filter((slot) => slot.featCategory === category && slot.used < slot.allowed) ?? [];
  return { label, open };
}));
const options = computed(() => isFeats.value ? featOptions.value : slot.value?.options ?? []);
const traitLists = computed(() => [...new Set(options.value.flatMap(({ traitList }) => traitList ? [traitList] : []))].sort());
const filtered = computed(() => {
  const candidates = options.value.filter((option) => (showAll.value || !option.reason)
    && (!traitList.value || option.traitList === traitList.value));
  if (!isFeatList.value) return choiceOptionGroups(candidates, search.value);
  return choiceOptionGroups(candidates, search.value, props.catalog.feats, unfilteredCatalog(props.catalog).feats);
});
const nameParts = (name: string, indices: number[]) => highlightParts(name, indices);
const visible = computed(() => filtered.value.slice(0, limit.value));
const visibleResults = computed(() => new Set(visible.value.flatMap((row) => row.kind === 'option'
  ? [row.key]
  : [row.key, ...(row.key === openFamily.value ? row.children.slice(0, childLimit.value).map(({ key }) => key) : [])])));
const inspectedSlot = computed(() => isFeats.value
  ? group.value?.slots.find((entry) => entry.id === inspectedSlotId.value
    && entry.selected.some((pick) => pick.id === inspectedId.value))
  : slot.value);
const inspectedFeatTarget = computed(() => featOptions.value.find((option) => option.id === inspectedId.value)?.target);
const inspected = computed(() => (inspectedSlot.value?.options ?? options.value).find((entry) => entry.id === inspectedId.value));
const inspectedPick = computed(() => inspectedSlot.value?.selected.find(({ id }) => id === inspectedId.value));
const slotReason = computed(() => isFeats.value ? undefined : slot.value?.reason);
/** Languages with no bonus picks only list the known languages. */
const compactLanguages = (entry?: EvaluatedChoiceGroup) => entry?.id === standardGroups.languages && entry.allowed === 0
  && !entry.slots.some(({ selected }) => selected.length);
const tileGroup = (entry?: EvaluatedChoiceGroup) => !!entry && !compactLanguages(entry)
  && ![featWorkspaceId, standardGroups.levelFeat, standardGroups.classFeats].includes(entry.id) && usesTiles(entry);
const stacked = computed(() => tileGroup(group.value));
const archetypeSlot = (slot: EvaluatedChoiceSlot) => slot.id.split(':')[0].endsWith('-archetype');
const hasDetails = computed(() => !stacked.value
  || (group.value?.slots.some((entry) => !archetypeSlot(entry) && entry.options.some(({ id }) => showsTileDetails(entry, id))) ?? false));
const singleSlot = computed(() => (group.value?.slots.length ?? 0) === 1);
const knownLanguages = computed(() => group.value?.id === standardGroups.languages && group.value.granted.length
  ? group.value.granted.map(({ name }) => name).join(', ') : '');
const openTargetId = ref('');
const targetSearch = ref('');
const showUnavailable = ref(false);
const firstWithRoom = (slots: EvaluatedChoiceSlot[] | undefined) => slots?.find((entry) => entry.used < entry.allowed)?.id ?? '';
const openSlot = computed(() => !stacked.value ? undefined
  : singleSlot.value ? group.value?.slots[0] : group.value?.slots.find((entry) => entry.id === openTargetId.value));
const openTiles = computed(() => openSlot.value ? choiceTiles(openSlot.value) : []);
const unavailableCount = computed(() => openSlot.value && archetypeSlot(openSlot.value)
  ? 0 : openTiles.value.filter((tile) => tile.unavailable).length);
/** Why alternate racial traits are unavailable, shown without opening them: one sentence per blocking pick. */
const replacementLines = computed(() => openSlot.value && group.value?.id === alternateTraitGroup
  ? replacementNotes(props.catalog, openSlot.value, slotReplacements(props.catalog, openSlot.value)).map(replacementNoteText) : []);
const domainGrant = computed(() => domainGrants.find((grant) => openSlot.value?.id.startsWith(`${grant}:`)));
const tileSearchable = computed(() => !!domainGrant.value || group.value?.id === traitGrant || (openSlot.value?.options.length ?? 0) > 12);
function sourceScope(target: EvaluatedChoiceSlot | undefined): SourceSearchScope {
  if (group.value?.id === traitGrant) return { traits: true, traitList: traitList.value || undefined };
  if (isFeats.value) return {
    feats: group.value?.slots.every(({ featCategory }) => featCategory === 'combat') ? 'combat' : 'general',
    traits: !workspaces.value.some(({ id }) => id === traitGrant),
  };
  if (domainGrant.value) return { domainGrant: domainGrant.value };
  if (group.value?.id === standardGroups.levelFeat) return { feats: 'general' };
  if (group.value?.id === standardGroups.classFeats) return { feats: target?.id.startsWith('gunslinger-bonus:') ? 'grit' : 'combat' };
  const [kind, classId, rawClassLevel, spellLevel] = target?.id.split(':') ?? [];
  if (kind !== 'spells' || !classId) return {};
  const row = props.catalog.classes.find(({ id }) => id === classId)?.progression?.levels.find(({ level }) => level === Number(rawClassLevel));
  const max = (row?.slots ?? row?.known)?.findLastIndex((entry) => entry != null) ?? -1;
  return { spells: {
    classId,
    accepts: (spell) => {
      const level = learnableSpellLevel(spell, classId, new Set());
      return level !== undefined && (/^\d$/.test(spellLevel) ? level === Number(spellLevel) : level <= max - Number(spellLevel === 'favored'));
    },
    overlayClass: () => classId === 'oracle' ? 'cleric' : classId,
  } };
}
const disabledListMatches = computed(() => disabledSourceMatches(props.catalog, search.value, sourceScope(slot.value)));
const disabledTileMatches = computed(() => disabledSourceMatches(props.catalog, targetSearch.value, sourceScope(openSlot.value)));
const shownTiles = computed(() => {
  const showBlocked = showUnavailable.value || (openSlot.value && archetypeSlot(openSlot.value));
  const tiles = openTiles.value.filter((tile) => showBlocked || !tile.unavailable);
  if (!tileSearchable.value || !targetSearch.value.trim()) return tiles.map((tile) => ({ tile, indices: [] as number[] }));
  const parents = domainGrant.value ? new Map(props.catalog.choiceOptions.flatMap(({ id, subdomain }) => subdomain ? [[id, subdomain.parentDomainId] as const] : [])) : undefined;
  return fuzzyFilter(tiles, targetSearch.value, (tile) => `${tile.name}${parents?.has(tile.id) ? ' ' + parents.get(tile.id) : ''}`)
    .map(({ item, match }) => ({ tile: item, indices: match.indices.filter((index) => index < item.name.length) }));
});
const inactivePatron = (target: EvaluatedChoiceSlot) => target.id.startsWith('witch-patron:') && target.selected.some(({ effective }) => !effective);
const targetPicks = (target: EvaluatedChoiceSlot) => target.selected.filter(({ effective }) => effective).map(({ name }) => name);
const tileField = (target: EvaluatedChoiceSlot, tile: ChoiceTile) =>
  tile.pickIndex === undefined ? undefined : target.selected.find(({ index }) => index === tile.pickIndex)?.field;
const tileSubline = (tile: ChoiceTile) => tile.automatic ? 'Automatic' : tile.checked && !tile.effective ? 'Not active' : '';
const ineffectiveReasons = computed(() => openTiles.value.filter((tile) => tile.checked && !tile.effective && tile.reason));
const searchInput = ref<HTMLInputElement>();
const inspectionHeading = ref<HTMLElement>();
const inspectionOrigin = ref<HTMLElement>();
const selectedHeading = ref<HTMLElement>();
const results = ref<HTMLElement>();
const inspectionPanel = ref<HTMLElement>();
function clearInspection() {
  inspectedId.value = '';
  inspectedSlotId.value = '';
  inspectionFromSelected.value = false;
  inspectionOrigin.value = undefined;
}
watch(() => group.value?.id, () => {
  openTargetId.value = !stacked.value || !group.value ? '' : singleSlot.value ? group.value.slots[0].id : firstWithRoom(group.value.slots);
  // Feats list every candidate so a blocked feat shows why; other groups start with what can be chosen.
  showAll.value = isFeats.value;
  search.value = '';
  traitList.value = '';
  limit.value = pageSize;
  openFamily.value = '';
  targetId.value = group.value?.slots.find((entry) => entry.allowed > 0)?.id ?? group.value?.slots[0]?.id ?? '';
  clearInspection();
}, { immediate: true });
watch(traitLists, (lists) => {
  if (traitList.value && !lists.includes(traitList.value)) traitList.value = '';
});
watch(search, (query) => {
  const first = filtered.value[0];
  openFamily.value = query.trim() && first?.kind === 'family' && !fuzzyMatch(query, first.label) ? first.key : '';
  childLimit.value = pageSize;
});
watch(openFamily, () => { childLimit.value = pageSize; });
watch([search, showAll, targetId, traitList], () => { limit.value = pageSize; });
watch(visible, (rows) => {
  if (!rows.some(({ key }) => key === openFamily.value)) openFamily.value = '';
});
watch(() => slot.value?.id, () => {
  if (!inspectionFromSelected.value) clearInspection();
});
watch([visibleResults, selected], async ([shown, picks]) => {
  if (stacked.value) return;
  const active = document.activeElement;
  const resultLost = (element: Element | null | undefined) => {
    const key = element instanceof HTMLElement ? element.dataset.choiceResult : undefined;
    return !!key && !shown.has(key);
  };
  const familyOf = (element: Element | null | undefined) =>
    element?.closest<HTMLElement>('[data-choice-family]')?.dataset.choiceFamily;
  const lostSelection = inspectionFromSelected.value
    && !picks.some(({ id, slotId }) => id === inspectedId.value && slotId === inspectedSlotId.value);
  const lostInspection = lostSelection || resultLost(inspectionOrigin.value);
  const focusedInspection = lostInspection && inspectionPanel.value?.contains(active);
  const closedPanel = active?.closest('.choice-family-panel') && familyOf(active) !== openFamily.value;
  const lostFocus = resultLost(active) || focusedInspection || closedPanel;
  const family = familyOf(focusedInspection ? inspectionOrigin.value : active);
  if (lostInspection) clearInspection();
  if (!lostFocus) return;
  await nextTick();
  if (family && shown.has(family)) document.getElementById(`choice-family-${family}`)?.focus();
  else if (lostSelection) (selectedHeading.value ?? searchInput.value)?.focus();
  else searchInput.value?.focus();
});
watch(openTargetId, () => {
  targetSearch.value = '';
  showUnavailable.value = false;
  inspectedId.value = '';
  inspectedSlotId.value = '';
});

type SelectCommand = { slotId: string; optionId: string } | { slotId: string; index: number };
async function send(command: SelectCommand) {
  const before = stacked.value ? group.value?.slots.find((entry) => entry.id === command.slotId) : undefined;
  const wasFull = !before || before.used >= before.allowed;
  emit('select', command);
  if (!before || wasFull || !('optionId' in command)) return;
  await nextTick();
  await nextTick();
  const slots = group.value?.slots ?? [];
  const updated = slots.find((entry) => entry.id === command.slotId);
  if (!updated || updated.used < updated.allowed || openTargetId.value !== updated.id) return;
  const at = slots.indexOf(updated);
  const next = slots.slice(at + 1).find((entry) => entry.used < entry.allowed)
    ?? slots.slice(0, at).find((entry) => entry.used < entry.allowed);
  if (next) openTargetId.value = next.id;
}

function toggleTarget(id: string) {
  openTargetId.value = openTargetId.value === id ? '' : id;
}

function toggleTile(target: EvaluatedChoiceSlot, tile: ChoiceTile) {
  if (tile.disabled) return;
  if (tile.checked) {
    if (tile.pickIndex !== undefined) void send({ slotId: target.id, index: tile.pickIndex });
    return;
  }
  void send({ slotId: target.id, optionId: tile.id });
}

async function inspectTile(slotId: string, id: string, event: MouseEvent) {
  const origin = event.currentTarget;
  targetId.value = slotId;
  await nextTick();
  if (origin instanceof HTMLElement) inspectionOrigin.value = origin;
  inspectedSlotId.value = '';
  inspectedId.value = id;
  await nextTick();
  inspectionHeading.value?.focus();
}

async function inspect(id: string, event: MouseEvent) {
  if (!listLayout.value && inspectedId.value === id) {
    inspectedId.value = '';
    return;
  }
  if (event.currentTarget instanceof HTMLElement) inspectionOrigin.value = event.currentTarget;
  inspectedSlotId.value = '';
  inspectionFromSelected.value = false;
  inspectedId.value = id;
  if (listLayout.value && event.detail > 0 && !('pointerType' in event && event.pointerType === 'touch')) return;
  await nextTick();
  inspectionHeading.value?.focus();
}

async function inspectSelected(slotId: string, id: string, event: MouseEvent) {
  const origin = event.currentTarget;
  if (!isFeats.value) targetId.value = slotId;
  await nextTick();
  if (origin instanceof HTMLElement) inspectionOrigin.value = origin;
  inspectionFromSelected.value = true;
  inspectedSlotId.value = slotId;
  inspectedId.value = id;
  await nextTick();
  inspectionHeading.value?.focus();
}

function returnToChoice() {
  if (inspectionOrigin.value?.isConnected) inspectionOrigin.value.focus();
  else searchInput.value?.focus();
}

function selectOption(id: string) {
  const option = options.value.find((entry) => entry.id === id);
  if (!option || option.reason || option.automatic) return;
  const target = isFeats.value ? featOptions.value.find((entry) => entry.id === id)?.target : slot.value;
  if (!target) return;
  if (isFeats.value) inspectedSlotId.value = target.id;
  void send({ slotId: target.id, optionId: id });
}

function closeInspectedFamily(event: KeyboardEvent) {
  if (!openFamily.value || inspectionFromSelected.value
    || inspectionOrigin.value?.closest<HTMLElement>('[data-choice-family]')?.dataset.choiceFamily !== openFamily.value) return;
  event.preventDefault();
  event.stopPropagation();
  openFamily.value = '';
}

function toggleFamily(key: string) {
  openFamily.value = openFamily.value === key ? '' : key;
}

async function loadMore(family?: string) {
  const pageLimit = family ? childLimit : limit;
  const shown = pageLimit.value;
  pageLimit.value += pageSize;
  await nextTick();
  const list = family ? document.getElementById(`choice-variants-${family}`) : results.value;
  list?.querySelectorAll<HTMLButtonElement>(':scope > li > [data-choice-result]')[shown]?.focus();
}

function clearSearch() {
  search.value = '';
  searchInput.value?.focus();
}

async function focusField(field: string) {
  const destination = workspaces.value.find((entry) => entry.slots.some((item) => item.field === field || item.selected.some((pick) => pick.field === field)))
    ?? workspaces.value.find((entry) => entry.id === field);
  if (!destination) return false;
  emit('update:activeGroup', destination.id);
  await nextTick();
  const target = destination.slots.find((entry) => entry.field === field || entry.selected.some((pick) => pick.field === field));
  if (target && !isFeats.value) targetId.value = target.id;
  if (tileGroup(destination) && target) {
    openTargetId.value = target.id;
    await nextTick();
    (document.getElementById(`choice-clear-${field}`) ?? document.getElementById(`choice-target-${target.field}`)
      ?? document.getElementById(`choice-tiles-${target.id}`))?.focus();
    return true;
  }
  await nextTick();
  (document.getElementById(`choice-clear-${field}`) ?? searchInput.value)?.focus();
  return true;
}
defineExpose({ focusField });
</script>

<template>
  <section class="form-section choices-section" aria-label="Character choices">
    <nav v-if="workspaces.length > 1" class="choice-index" aria-label="Choice categories">
      <button v-for="entry in workspaces" :key="entry.id" type="button" class="choice-category"
        :aria-current="group?.id === entry.id ? 'true' : undefined" aria-controls="choice-panel"
        :aria-label="`${entry.name}, ${entry.used} of ${entry.allowed} used`"
        @click="emit('update:activeGroup', entry.id)">
        <span>{{ entry.name }}</span><span class="choice-count">{{ entry.used }} / {{ entry.allowed }}</span>
      </button>
    </nav>
    <div v-if="group" id="choice-panel" class="choice-panel" :aria-label="group.name">
      <header class="choice-panel-heading">
        <h2>{{ group.name }}</h2>
        <p v-if="group.allowed !== 0" class="budget-line"><strong>{{ group.used }} / {{ group.allowed }}</strong> choices used</p>
      </header>
      <p v-if="group.reason" id="choice-group-reason" class="section-note">{{ group.reason }}</p>
      <p v-if="knownLanguages" class="known-languages"><strong>Known languages:</strong> {{ knownLanguages }}</p>
      <div v-else-if="group.granted.length" class="choice-granted">
        <h3 class="minor-heading">Granted automatically</h3>
        <div v-for="grant in group.granted" :key="grant.id" class="granted-row">
          <strong>{{ grant.name }}</strong>
          <p class="section-note">Granted by {{ grant.owner }} · Source: {{ grant.source }}</p>
          <p v-for="detail in grant.detail" :key="detail" class="section-note">{{ detail }}</p>
        </div>
      </div>
      <ul v-if="isFeats" class="feat-allowances" aria-label="Feat slots remaining">
        <li v-for="{ label, open } in featAllowances" :key="label">
          <strong>{{ label }}</strong>
          <span>{{ open.length }} remaining</span>
          <p v-if="open.length" class="section-note">{{ open.map(({ name }) => name).join(' · ') }}</p>
        </li>
      </ul>
      <template v-else-if="slot && !stacked && !compactLanguages(group)">
        <div v-if="group.slots.length > 1" class="field choice-target">
          <label for="choice-target">Choose a target</label>
          <SearchableSelect id="choice-target" :model-value="slot.id" search-label="Search choice targets"
            @update:model-value="targetId = $event" :options="group.slots.map((target) => ({
              value: target.id, label: `${target.name} · ${target.used} / ${target.allowed}`,
            }))" />
        </div>
        <h3 class="minor-heading" v-if="slot.name !== group.name">{{ slot.name }}</h3>
        <p class="section-note"><span v-if="slot.owner">Granted by {{ slot.owner }} · </span>Source: {{ slot.source }} · {{ slot.used }} / {{ slot.allowed }} used</p>
        <p v-if="slot.rule" class="section-note">{{ slot.rule }}</p>
        <p v-if="slot.reason && slot.reason !== group.reason" id="choice-slot-reason" class="section-note">{{ slot.reason }}</p>
      </template>
      <div v-if="stacked" class="choice-targets">
        <section v-for="target in group.slots" :key="target.id" class="choice-target-item">
          <h3 v-if="!singleSlot" class="choice-target-heading minor-heading">
            <button :id="`choice-target-${target.field}`" type="button" class="choice-target-header"
              :class="{ 'is-open': openTargetId === target.id }" :aria-expanded="openTargetId === target.id"
              :aria-controls="`choice-target-panel-${target.id}`" @click="toggleTarget(target.id)">
              <span class="choice-target-name">{{ target.name }}</span>
              <span class="choice-count-pill" :class="{ 'is-full': target.allowed > 0 && target.used >= target.allowed && !inactivePatron(target) }">
                {{ target.used }} / {{ target.allowed }}<template v-if="target.allowed > 0 && target.used >= target.allowed && !inactivePatron(target)"> <FontAwesomeIcon :icon="icons.check" /></template>
              </span>
              <span class="choice-target-sub section-note">{{ [target.owner, targetPicks(target).join(', ')].filter(Boolean).join(' · ') }}</span>
              <span v-if="target.reason && target.selected.length && !target.options.length" class="choice-target-sub section-note">{{ target.reason }}</span>
              <span v-if="inactivePatron(target)" class="choice-target-sub error">Choose a patron from an enabled source</span>
            </button>
          </h3>
          <h3 v-else-if="group.id === 'character-trait-choices' || archetypeSlot(target)" class="minor-heading">{{ target.name }}</h3>
          <div v-if="singleSlot || openTargetId === target.id" :id="`choice-target-panel-${target.id}`" class="choice-target-body">
            <p v-if="target.rule" class="section-note">{{ target.rule }}</p>
            <p v-if="target.reason && target.reason !== group.reason" class="section-note">{{ target.reason }}</p>
            <div v-if="tileSearchable" class="field choice-tile-search">
              <label :for="`choice-tile-search-${target.id}`">Search {{ target.name }}</label>
              <input :id="`choice-tile-search-${target.id}`" v-model="targetSearch" type="search" autocomplete="off" />
            </div>
            <div :id="`choice-tiles-${target.id}`" class="choice-tiles" :class="{ 'trait-choice-tiles': group.id === 'character-trait-choices' || group.id === 'alternate-racial-traits', 'archetype-choice-tiles': archetypeSlot(target) }"
              tabindex="-1" :role="target.allowed === 1 ? 'radiogroup' : 'group'" :aria-label="target.name">
              <div v-for="{ tile, indices } in shownTiles" :key="tile.id" class="choice-tile-wrap">
                <button :id="tileField(target, tile) ? `choice-clear-${tileField(target, tile)}` : undefined" type="button"
                  class="choice-tile" :class="{ 'is-radio': target.allowed === 1 }"
                  :role="target.allowed === 1 ? 'radio' : 'checkbox'" :aria-checked="tile.checked"
                  :aria-disabled="tile.disabled || undefined" :data-effective="tile.checked ? tile.effective : undefined"
                  :aria-describedby="tile.reason && !archetypeSlot(target) ? `tile-reason-${target.id}-${tile.id}` : undefined"
                  @click="toggleTile(target, tile)">
                  <span class="choice-tile-box" aria-hidden="true"></span>
                  <span class="choice-tile-text">
                    <span class="choice-tile-name">
                      <template v-for="(part, partIndex) in nameParts(tile.name, indices)" :key="partIndex">
                        <mark v-if="part.mark">{{ part.text }}</mark>
                        <template v-else>{{ part.text }}</template>
                      </template>
                    </span>
                    <template v-if="archetypeSlot(target)">
                      <span v-for="line in target.options.find(({ id }) => id === tile.id)?.detail" :key="line" class="choice-tile-sub">{{ line }}</span>
                      <span v-if="tile.reason" class="choice-tile-sub">{{ tile.reason }}</span>
                    </template>
                    <span v-if="tileSubline(tile)" class="choice-tile-sub">{{ tileSubline(tile) }}</span>
                  </span>
                </button>
                <span v-if="tile.reason && !archetypeSlot(target)" :id="`tile-reason-${target.id}-${tile.id}`" class="visually-hidden">{{ tile.reason }}</span>
                <button v-if="!archetypeSlot(target) && showsTileDetails(target, tile.id)" type="button" class="choice-tile-info"
                  :aria-label="`Details for ${tile.name}`" @click="inspectTile(target.id, tile.id, $event)"><FontAwesomeIcon :icon="icons.info" /></button>
              </div>
            </div>
            <p v-if="tileSearchable && targetSearch.trim() && !shownTiles.length && !disabledTileMatches.length" class="section-note" role="status">No matching options.</p>
            <p v-for="tile in ineffectiveReasons" :key="tile.id" class="error">{{ tile.name }}: {{ tile.reason }}</p>
            <p v-for="line in replacementLines" :key="line" class="section-note choice-replacement-note">{{ line }}</p>
            <button v-if="unavailableCount" type="button" class="button button-quiet choice-unavailable-toggle"
              :aria-pressed="showUnavailable" @click="showUnavailable = !showUnavailable">
              {{ showUnavailable ? 'Hide unavailable' : `Show ${unavailableCount} unavailable` }}
            </button>
            <DisabledSourceResults :matches="disabledTileMatches" :sources-href="sourcesHref" />
          </div>
        </section>
      </div>
      <div v-else-if="slot && !compactLanguages(group)" class="choice-layout" :class="{ 'choice-list-workspace': listLayout }">
        <div class="choice-available">
          <div class="choice-filters">
            <div v-if="listLayout" class="choice-list-heading">
              <h3 class="minor-heading">{{ isFeatList ? 'Available feats' : 'Available choices' }}</h3>
              <button type="button" class="button button-quiet choice-jump" @click="selectedHeading?.focus()">{{ isFeatList ? 'Selected feats' : 'Selected choices' }}</button>
            </div>
            <div class="choice-toolbar">
              <div class="field">
                <label for="choice-search">Search {{ group.name.toLocaleLowerCase() }} by name</label>
                <input id="choice-search" ref="searchInput" v-model="search" type="search" autocomplete="off" />
              </div>
              <div v-if="traitLists.length > 1" class="field">
                <label for="trait-list">Trait category</label>
                <select id="trait-list" v-model="traitList">
                  <option value="">All categories</option>
                  <option v-for="list in traitLists" :key="list" :value="list">{{ list[0].toUpperCase() + list.slice(1) }}</option>
                </select>
              </div>
              <button type="button" class="button button-secondary" @click="showAll = !showAll">{{ showAll ? 'Show eligible' : 'Show all' }}</button>
            </div>
          </div>
          <div class="choice-result-panel">
            <p class="section-note choice-result-count" role="status">{{ visible.length }} of {{ filtered.length }} {{ showAll ? 'matching choices' : 'eligible choices' }}</p>
            <p v-if="listLayout && visible.length" class="section-note choice-mouse-hint">Click to inspect. Double-click an eligible row to choose it.</p>
            <div v-if="!filtered.length" class="choice-empty">
              <p v-if="isFeats && !showAll && !search.trim() && featAllowances.every(({ open }) => !open.length)">No feat slots are open. Clear a selected feat to make room.</p>
              <p v-else-if="!disabledListMatches.length">{{ search.trim() ? 'No choices match this name.' : showAll ? 'There are no candidates.' : 'No eligible choices yet.' }}</p>
              <p v-if="!search.trim() && !showAll" class="section-note">{{ slot?.reason || group.reason ? 'Show all to browse the candidates.' : 'Show all to inspect options and their requirements.' }}</p>
              <button v-if="search" type="button" class="button button-quiet" @click="clearSearch">Clear search</button>
            </div>
            <ul v-else ref="results" class="choice-results" aria-label="Choice results">
              <template v-for="row in visible" :key="row.key">
                <ChoiceOptionRow v-if="row.kind === 'option'" :result="row" :list-layout="listLayout"
                  :expanded="inspectedId === row.key" :group-reason="group.reason" :slot-reason="slotReason"
                  @inspect="inspect(row.key, $event)" @select="selectOption(row.key)" />
                <li v-else :data-choice-family="row.key">
                  <button :id="`choice-family-${row.key}`" type="button" class="choice-option choice-family"
                    :data-choice-result="row.key" :aria-expanded="openFamily === row.key"
                    :aria-controls="`choice-family-panel-${row.key}`" @click="toggleFamily(row.key)"
                    @keydown.esc.stop.prevent="openFamily = ''">
                    <span><template v-for="(part, index) in nameParts(row.label, row.indices)" :key="index"><mark v-if="part.mark">{{ part.text }}</mark><template v-else>{{ part.text }}</template></template></span>
                    <span class="section-note">{{ row.children.length }} {{ row.children.length === 1 ? 'option' : 'options' }} <FontAwesomeIcon :icon="icons.chevronDown" /></span>
                  </button>
                  <div :id="`choice-family-panel-${row.key}`" :hidden="openFamily !== row.key"
                    class="choice-family-panel" @keydown.esc.stop.prevent="openFamily = ''">
                    <template v-if="openFamily === row.key">
                      <ul :id="`choice-variants-${row.key}`" class="choice-variants" :aria-label="row.label">
                        <ChoiceOptionRow v-for="child in row.children.slice(0, childLimit)" :key="child.key"
                          :result="child" :list-layout="listLayout" :expanded="inspectedId === child.key"
                          :group-reason="group.reason" :slot-reason="slotReason"
                          @inspect="inspect(child.key, $event)" @select="selectOption(child.key)" />
                      </ul>
                      <button v-if="childLimit < row.children.length" type="button" class="button button-secondary choice-more"
                        @click="loadMore(row.key)">Show next {{ Math.min(pageSize, row.children.length - childLimit) }} options</button>
                    </template>
                  </div>
                </li>
              </template>
            </ul>
            <button v-if="visible.length < filtered.length" type="button" class="button button-secondary choice-more" @click="loadMore()">Show next {{ Math.min(pageSize, filtered.length - visible.length) }}</button>
            <DisabledSourceResults :matches="disabledListMatches" :sources-href="sourcesHref" />
          </div>
        </div>
        <div class="choice-side">
          <section v-if="selected.length || listLayout" class="choice-selected" aria-labelledby="selected-choices-heading">
            <h3 id="selected-choices-heading" class="minor-heading" ref="selectedHeading" tabindex="-1">{{ isFeatList ? 'Selected feats' : listLayout ? 'Selected choices' : 'Selected choices and conflicts' }}</h3>
            <p v-if="!selected.length" class="section-note">{{ isFeatList ? 'No feats selected.' : 'No choices selected.' }}</p>
            <div v-for="pick in selected" :key="`${pick.slotId}:${pick.index}`" class="selected-choice" :data-effective="pick.effective">
              <div>
                <button v-if="pick.inspectable" type="button" class="issue-link selected-choice-name"
                  @click="inspectSelected(pick.slotId, pick.id, $event)">{{ pick.name }}</button>
                <strong v-else>{{ pick.name }}</strong><span v-if="!listLayout || !pick.effective"
                  :class="pick.effective ? 'section-note' : 'error'"> · {{ pick.effective ? 'Selected' : 'Inactive conflict' }}</span>
                <p class="section-note">{{ pick.slotName }}<span v-if="pick.source && !listLayout"> · Source: {{ pick.source }}</span></p>
                <template v-if="!listLayout">
                  <p v-for="detail in pick.detail" :key="detail" class="section-note">{{ detail }}</p>
                </template>
                <p v-if="pick.reason" :id="`choice-reason-${pick.field}`" class="error">{{ pick.reason }}</p>
              </div>
              <button :id="`choice-clear-${pick.field}`" type="button" class="button button-quiet"
                :aria-label="`Clear ${pick.name} from ${pick.slotName}`" :aria-describedby="pick.reason ? `choice-reason-${pick.field}` : undefined"
                @click="emit('select', { slotId: pick.slotId, index: pick.index })">Clear</button>
            </div>
          </section>
        </div>
      </div>
      <Teleport v-if="inspectorTarget && !compactLanguages(group) && (hasDetails || inspected)" :to="inspectorTarget">
        <section v-if="inspected" id="choice-inspection" ref="inspectionPanel" class="choice-inspection" aria-labelledby="inspected-choice-heading"
          @keydown.esc="closeInspectedFamily">
          <h3 id="inspected-choice-heading" ref="inspectionHeading" tabindex="-1">{{ inspected.name }}</h3>
          <p class="section-note"><span v-if="(inspectedSlot ?? inspectedFeatTarget)?.owner">Granted by {{ (inspectedSlot ?? inspectedFeatTarget)?.owner }} · </span>Source: {{ inspected.source }}</p>
          <p v-for="detail in inspected.detail" :key="detail">{{ detail }}</p>
          <p v-if="inspectedPick?.effective" class="section-note">Selected in {{ inspectedSlot?.name }}.</p>
          <p v-else-if="inspectedPick?.reason || inspected.reason" id="inspected-choice-reason" class="error">{{ inspectedPick?.reason ?? inspected.reason }}</p>
          <p v-else-if="inspectedFeatTarget" class="section-note">Uses {{ inspectedFeatTarget.name }}.</p>
          <p v-else class="section-note">{{ inspected.automatic ? 'Granted automatically' : 'Eligible' }}</p>
          <button v-if="inspectedPick && inspectedSlot" type="button" class="button button-secondary"
            @click="send({ slotId: inspectedSlot.id, index: inspectedPick.index })">Clear {{ inspected.name }}</button>
          <button v-else-if="!inspected.automatic" type="button" class="button button-primary" :disabled="!!inspected.reason"
            :aria-describedby="inspected.reason ? 'inspected-choice-reason' : undefined"
            @click="selectOption(inspected.id)">{{ !isFeats && slot?.replaceable && slot.used ? 'Replace with ' : 'Select ' }}{{ inspected.name }}</button>
          <button type="button" class="button button-quiet" @click="returnToChoice">Back to choice</button>
        </section>
        <section v-else class="choice-inspection" aria-label="Choice details">
          <h3>Choice details</h3>
          <p class="section-note">Open a choice to see its requirements and effects.</p>
        </section>
      </Teleport>
    </div>
  </section>
</template>
