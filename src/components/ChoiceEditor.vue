<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { standardGroups } from '../catalog/types';
import type { EvaluatedChoiceGroup } from '../engine/character';

const props = defineProps<{ groups: EvaluatedChoiceGroup[]; activeGroup: string }>();
const emit = defineEmits<{
  'update:activeGroup': [id: string];
  select: [command: { slotId: string; optionId: string } | { slotId: string; index: number }];
}>();
const showAll = ref(false);
const search = ref('');
const limit = ref(20);
const targetId = ref('');
const inspectedId = ref('');
const featGroupIds = new Set([standardGroups.levelFeat, standardGroups.racialFeats, standardGroups.classFeats]);
const workspaces = computed<EvaluatedChoiceGroup[]>(() => {
  const featGroups = props.groups.filter(({ id }) => featGroupIds.has(id));
  const first = featGroups[0];
  if (!first) return props.groups;
  const feats = {
    id: first.id,
    name: 'Feats',
    slots: featGroups.flatMap(({ slots }) => slots),
    granted: featGroups.flatMap(({ granted }) => granted),
    used: featGroups.reduce((total, entry) => total + entry.used, 0),
    allowed: featGroups.reduce((total, entry) => total + entry.allowed, 0),
  };
  return props.groups.filter(({ id }) => id === first.id || !featGroupIds.has(id))
    .map((entry) => entry.id === first.id ? feats : entry);
});
const group = computed(() => workspaces.value.find((entry) => entry.id === props.activeGroup) ?? workspaces.value[0]);
const isFeats = computed(() => !!group.value && featGroupIds.has(group.value.id));
const listLayout = computed(() => isFeats.value
  || group.value?.slots.some((entry) => !entry.replaceable && entry.options.length > 0));
const slot = computed(() => group.value?.slots.find((entry) => entry.id === targetId.value)
  ?? group.value?.slots.find((entry) => entry.allowed > 0) ?? group.value?.slots[0]);
const selected = computed(() => group.value?.slots.flatMap((entry) => entry.selected.map((pick) => ({
  ...pick, slotId: entry.id, slotName: entry.name, inspectable: entry.options.some(({ id }) => id === pick.id),
}))) ?? []);
const filtered = computed(() => (slot.value?.options ?? []).filter((option) => (showAll.value || !option.reason) && option.name.toLocaleLowerCase().includes(search.value.trim().toLocaleLowerCase())));
const visible = computed(() => filtered.value.slice(0, limit.value));
const inspected = computed(() => slot.value?.options.find((entry) => entry.id === inspectedId.value));
const inspectedPick = computed(() => listLayout.value
  ? slot.value?.selected.find(({ id }) => id === inspectedId.value)
  : undefined);
const searchInput = ref<HTMLInputElement>();
const inspectionHeading = ref<HTMLElement>();
const selectedHeading = ref<HTMLElement>();
const results = ref<HTMLElement>();
watch(() => group.value?.id, () => {
  showAll.value = false;
  search.value = '';
  limit.value = 20;
  targetId.value = group.value?.slots.find((entry) => entry.allowed > 0)?.id ?? group.value?.slots[0]?.id ?? '';
  inspectedId.value = '';
}, { immediate: true });
watch([search, showAll, targetId], () => { limit.value = 20; });
watch(() => slot.value?.id, () => { inspectedId.value = ''; });

async function inspect(id: string, event: MouseEvent) {
  if (!listLayout.value && inspectedId.value === id) {
    inspectedId.value = '';
    return;
  }
  inspectedId.value = id;
  if (listLayout.value && event.detail > 0 && !('pointerType' in event && event.pointerType === 'touch')) return;
  await nextTick();
  inspectionHeading.value?.focus();
}

async function inspectSelected(slotId: string, id: string) {
  targetId.value = slotId;
  await nextTick();
  inspectedId.value = id;
  await nextTick();
  inspectionHeading.value?.focus();
}

function selectOption(id: string) {
  const target = slot.value;
  const option = target?.options.find((entry) => entry.id === id);
  if (target && option && !option.reason && !option.automatic) {
    emit('select', { slotId: target.id, optionId: option.id });
  }
}

async function loadMore() {
  const shown = visible.value.length;
  limit.value += 20;
  await nextTick();
  results.value?.querySelectorAll<HTMLButtonElement>('.choice-option')[shown]?.focus();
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
  if (target) targetId.value = target.id;
  await nextTick();
  (document.getElementById(`choice-clear-${field}`) ?? searchInput.value)?.focus();
  return true;
}
defineExpose({ focusField });
</script>

<template>
  <section class="form-section choices-section" aria-labelledby="choices-heading">
    <h2 id="choices-heading">Character choices</h2>
    <nav class="choice-index" aria-label="Choice categories">
      <button v-for="entry in workspaces" :key="entry.id" type="button" class="choice-category"
        :aria-current="group?.id === entry.id ? 'true' : undefined" aria-controls="choice-panel"
        :aria-label="`${entry.name}, ${entry.used} of ${entry.allowed} used`"
        @click="emit('update:activeGroup', entry.id)">
        <span>{{ entry.name }}</span><span class="choice-count">{{ entry.used }} / {{ entry.allowed }}</span>
      </button>
    </nav>
    <div v-if="group" id="choice-panel" class="choice-panel" :aria-label="group.name">
      <header class="choice-panel-heading">
        <h3>{{ group.name }}</h3>
        <p class="budget-line"><strong>{{ group.used }} / {{ group.allowed }}</strong> choices used</p>
      </header>
      <p v-if="group.reason" id="choice-group-reason" class="section-note">{{ group.reason }}</p>
      <div v-if="group.granted.length" class="choice-granted">
        <h4>Granted automatically</h4>
        <div v-for="grant in group.granted" :key="grant.id" class="granted-row">
          <strong>{{ grant.name }}</strong>
          <p class="section-note">Granted by {{ grant.owner }} · Source: {{ grant.source }}</p>
          <p v-for="detail in grant.detail" :key="detail" class="section-note">{{ detail }}</p>
        </div>
      </div>
      <template v-if="slot">
        <div v-if="group.slots.length > 1" class="field choice-target">
          <label for="choice-target">{{ isFeats ? 'Feat slot' : 'Choose a target' }}</label>
          <select id="choice-target" :value="slot.id" @change="targetId = ($event.target as HTMLSelectElement).value">
            <option v-for="target in group.slots" :key="target.id" :value="target.id">{{ target.name }} · {{ target.used }} / {{ target.allowed }}</option>
          </select>
        </div>
        <h4 v-if="slot.name !== group.name">{{ slot.name }}</h4>
        <p class="section-note"><span v-if="slot.owner">Granted by {{ slot.owner }} · </span>Source: {{ slot.source }}<span v-if="group.slots.length > 1"> · {{ slot.used }} / {{ slot.allowed }} used</span></p>
        <p v-if="slot.rule" class="section-note">{{ slot.rule }}</p>
        <p v-if="slot.reason && slot.reason !== group.reason" id="choice-slot-reason" class="section-note">{{ slot.reason }}</p>
      </template>
      <div class="choice-layout" :class="{ 'choice-list-workspace': listLayout }">
        <div class="choice-available">
          <div class="choice-filters">
            <div v-if="listLayout" class="choice-list-heading">
              <h4>{{ isFeats ? 'Available feats' : 'Available choices' }}</h4>
              <button type="button" class="button button-quiet choice-jump" @click="selectedHeading?.focus()">{{ isFeats ? 'Selected feats' : 'Selected choices' }}</button>
            </div>
            <div class="choice-toolbar">
              <div class="field">
                <label for="choice-search">Search {{ group.name.toLocaleLowerCase() }} by name</label>
                <input id="choice-search" ref="searchInput" v-model="search" type="search" autocomplete="off" />
              </div>
              <button type="button" class="button button-secondary" @click="showAll = !showAll">{{ showAll ? 'Show eligible' : 'Show all' }}</button>
            </div>
          </div>
          <div class="choice-result-panel">
            <p class="section-note choice-result-count" role="status">{{ visible.length }} of {{ filtered.length }} {{ showAll ? 'matching choices' : 'eligible choices' }}</p>
            <p v-if="listLayout && visible.length" class="section-note choice-mouse-hint">Click to inspect. Double-click an eligible row to choose it.</p>
            <div v-if="!filtered.length" class="choice-empty">
              <p>{{ search.trim() ? 'No choices match this name.' : showAll ? 'There are no candidates for this target.' : 'No eligible choices for this target yet.' }}</p>
              <p v-if="!search.trim() && !showAll" class="section-note">{{ slot?.reason || group.reason ? 'Show all to browse the candidates.' : 'Show all to inspect options and their requirements.' }}</p>
              <button v-if="search" type="button" class="button button-quiet" @click="clearSearch">Clear search</button>
            </div>
            <ul v-else ref="results" class="choice-results" aria-label="Choice results">
              <li v-for="option in visible" :key="option.id">
                <button type="button" class="choice-option" :aria-expanded="inspectedId === option.id"
                  :aria-controls="inspectedId === option.id ? 'choice-inspection' : undefined"
                  :aria-describedby="option.reason
                    ? option.reason === group.reason ? 'choice-group-reason'
                      : option.reason === slot?.reason ? 'choice-slot-reason' : `candidate-reason-${option.id}`
                    : undefined"
                  @click="inspect(option.id, $event)"
                  @dblclick="listLayout && selectOption(option.id)">
                  <span>{{ option.name }}</span><span class="section-note">{{ option.automatic ? 'Automatic' : option.reason ? 'Unavailable' : 'Eligible' }}<template v-if="!listLayout"> · Inspect</template></span>
                </button>
                <p v-if="option.reason && option.reason !== slot?.reason && option.reason !== group.reason" :id="`candidate-reason-${option.id}`" class="error candidate-reason">{{ option.reason }}</p>
              </li>
            </ul>
            <button v-if="visible.length < filtered.length" type="button" class="button button-secondary choice-more" @click="loadMore">Show next {{ Math.min(20, filtered.length - visible.length) }}</button>
          </div>
        </div>
        <div class="choice-side">
          <section v-if="inspected && slot" id="choice-inspection" class="choice-inspection" aria-labelledby="inspected-choice-heading">
            <h4 id="inspected-choice-heading" ref="inspectionHeading" tabindex="-1">{{ inspected.name }}</h4>
            <p class="section-note"><span v-if="slot.owner">Granted by {{ slot.owner }} · </span>Source: {{ inspected.source }}</p>
            <p v-for="detail in inspected.detail" :key="detail">{{ detail }}</p>
            <p v-if="inspectedPick?.effective" class="section-note">Selected in this slot.</p>
            <p v-else-if="inspected.reason" id="inspected-choice-reason" class="error">{{ inspectedPick?.reason ?? inspected.reason }}</p>
            <button v-if="!inspectedPick" type="button" class="button button-primary" :disabled="!!inspected.reason || inspected.automatic"
              :aria-describedby="inspected.reason ? 'inspected-choice-reason' : undefined"
              @click="selectOption(inspected.id)">{{ slot.replaceable && slot.used ? 'Replace with ' : 'Select ' }}{{ inspected.name }}</button>
          </section>
          <section v-else-if="listLayout" class="choice-inspection" aria-label="Option details">
            <h4>Option details</h4>
            <p class="section-note">Open a row to view its requirements and effects.</p>
          </section>
          <section v-if="selected.length || listLayout" class="choice-selected" aria-labelledby="selected-choices-heading">
            <h4 id="selected-choices-heading" ref="selectedHeading" tabindex="-1">{{ isFeats ? 'Selected feats' : listLayout ? 'Selected choices' : 'Selected choices and conflicts' }}</h4>
            <p v-if="!selected.length" class="section-note">{{ isFeats ? 'No feats selected.' : 'No choices selected.' }}</p>
            <div v-for="pick in selected" :key="`${pick.slotId}:${pick.index}`" class="selected-choice" :data-effective="pick.effective">
              <div>
                <button v-if="listLayout && pick.inspectable" type="button" class="issue-link selected-choice-name"
                  @click="inspectSelected(pick.slotId, pick.id)">{{ pick.name }}</button>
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
    </div>
  </section>
</template>
