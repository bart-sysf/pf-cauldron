<script setup lang="ts">
import SearchableSelect from './SearchableSelect.vue';
import { computed, nextTick, ref, watch } from 'vue';
import type { EvaluatedChoiceGroup } from '../engine/character';
import { featChoices, type EvaluatedChoiceSlot } from '../engine/choices';

const props = defineProps<{ groups: EvaluatedChoiceGroup[]; activeGroup: string; inspectorTarget?: HTMLElement }>();
const emit = defineEmits<{
  'update:activeGroup': [id: string];
  select: [command: { slotId: string; optionId: string } | { slotId: string; index: number }];
}>();
const showAll = ref(false);
const search = ref('');
const limit = ref(20);
const targetId = ref('');
const inspectedId = ref('');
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
const listLayout = computed(() => isFeats.value
  || group.value?.slots.some((entry) => !entry.replaceable && entry.options.length > 0));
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
const filtered = computed(() => options.value.filter((option) => (showAll.value || !option.reason) && option.name.toLocaleLowerCase().includes(search.value.trim().toLocaleLowerCase())));
const visible = computed(() => filtered.value.slice(0, limit.value));
const inspectedSlot = computed(() => isFeats.value
  ? group.value?.slots.find((entry) => entry.id === inspectedSlotId.value
    && entry.selected.some((pick) => pick.id === inspectedId.value))
  : slot.value);
const inspectedFeatTarget = computed(() => featOptions.value.find((option) => option.id === inspectedId.value)?.target);
const inspected = computed(() => (inspectedSlot.value?.options ?? options.value).find((entry) => entry.id === inspectedId.value));
const inspectedPick = computed(() => inspectedSlot.value?.selected.find(({ id }) => id === inspectedId.value));
const slotReason = computed(() => isFeats.value ? undefined : slot.value?.reason);
const searchInput = ref<HTMLInputElement>();
const inspectionHeading = ref<HTMLElement>();
const inspectionOrigin = ref<HTMLElement>();
const selectedHeading = ref<HTMLElement>();
const results = ref<HTMLElement>();
watch(() => group.value?.id, () => {
  showAll.value = false;
  search.value = '';
  limit.value = 20;
  targetId.value = group.value?.slots.find((entry) => entry.allowed > 0)?.id ?? group.value?.slots[0]?.id ?? '';
  inspectedId.value = '';
  inspectedSlotId.value = '';
}, { immediate: true });
watch([search, showAll, targetId], () => {
  limit.value = 20;
  inspectedId.value = '';
  inspectedSlotId.value = '';
  inspectionOrigin.value = undefined;
});
watch(() => slot.value?.id, () => { inspectedId.value = ''; });

async function inspect(id: string, event: MouseEvent) {
  if (!listLayout.value && inspectedId.value === id) {
    inspectedId.value = '';
    return;
  }
  if (event.currentTarget instanceof HTMLElement) inspectionOrigin.value = event.currentTarget;
  inspectedSlotId.value = '';
  inspectedId.value = id;
  if (listLayout.value && event.detail > 0 && !('pointerType' in event && event.pointerType === 'touch')) return;
  await nextTick();
  inspectionHeading.value?.focus();
}

async function inspectSelected(slotId: string, id: string, event: MouseEvent) {
  const origin = event.currentTarget;
  if (isFeats.value) inspectedSlotId.value = slotId;
  else targetId.value = slotId;
  await nextTick();
  if (origin instanceof HTMLElement) inspectionOrigin.value = origin;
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
  emit('select', { slotId: target.id, optionId: id });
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
  if (target && !isFeats.value) targetId.value = target.id;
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
      <ul v-if="isFeats" class="feat-allowances" aria-label="Feat slots remaining">
        <li v-for="{ label, open } in featAllowances" :key="label">
          <strong>{{ label }}</strong>
          <span>{{ open.length }} remaining</span>
          <p v-if="open.length" class="section-note">{{ open.map(({ name }) => name).join(' · ') }}</p>
        </li>
      </ul>
      <template v-else-if="slot">
        <div v-if="group.slots.length > 1" class="field choice-target">
          <label for="choice-target">Choose a target</label>
          <SearchableSelect id="choice-target" :model-value="slot.id" search-label="Search choice targets"
            @update:model-value="targetId = $event" :options="group.slots.map((target) => ({
              value: target.id, label: `${target.name} · ${target.used} / ${target.allowed}`,
            }))" />
        </div>
        <h4 v-if="slot.name !== group.name">{{ slot.name }}</h4>
        <p class="section-note"><span v-if="slot.owner">Granted by {{ slot.owner }} · </span>Source: {{ slot.source }}<span v-if="group.slots.length > 1"> · {{ slot.used }} / {{ slot.allowed }} used</span></p>
        <p v-if="slot.rule" class="section-note">{{ slot.rule }}</p>
        <p v-if="slot.reason && slot.reason !== group.reason" id="choice-slot-reason" class="section-note">{{ slot.reason }}</p>
      </template>
      <div v-if="slot" class="choice-layout" :class="{ 'choice-list-workspace': listLayout }">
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
              <p v-if="isFeats && !showAll && !search.trim() && featAllowances.every(({ open }) => !open.length)">No feat slots are open. Clear a selected feat to make room.</p>
              <p v-else>{{ search.trim() ? 'No choices match this name.' : showAll ? 'There are no candidates.' : 'No eligible choices yet.' }}</p>
              <p v-if="!search.trim() && !showAll" class="section-note">{{ slot?.reason || group.reason ? 'Show all to browse the candidates.' : 'Show all to inspect options and their requirements.' }}</p>
              <button v-if="search" type="button" class="button button-quiet" @click="clearSearch">Clear search</button>
            </div>
            <ul v-else ref="results" class="choice-results" aria-label="Choice results">
              <li v-for="option in visible" :key="option.id">
                <button type="button" class="choice-option" :aria-expanded="inspectedId === option.id"
                  :aria-controls="inspectedId === option.id ? 'choice-inspection' : undefined"
                  :aria-describedby="option.reason
                    ? option.reason === group.reason ? 'choice-group-reason'
                      : option.reason === slotReason ? 'choice-slot-reason' : `candidate-reason-${option.id}`
                    : undefined"
                  @click="inspect(option.id, $event)"
                  @dblclick="listLayout && selectOption(option.id)">
                  <span>{{ option.name }}</span><span class="section-note">{{ option.automatic ? 'Automatic' : option.reason ? 'Unavailable' : 'Eligible' }}<template v-if="!listLayout"> · Inspect</template></span>
                </button>
                <p v-if="option.reason && option.reason !== slotReason && option.reason !== group.reason" :id="`candidate-reason-${option.id}`" class="error candidate-reason">{{ option.reason }}</p>
              </li>
            </ul>
            <button v-if="visible.length < filtered.length" type="button" class="button button-secondary choice-more" @click="loadMore">Show next {{ Math.min(20, filtered.length - visible.length) }}</button>
          </div>
        </div>
        <div class="choice-side">
          <Teleport v-if="inspectorTarget" :to="inspectorTarget">
            <section v-if="inspected" id="choice-inspection" class="choice-inspection" aria-labelledby="inspected-choice-heading">
              <h3 id="inspected-choice-heading" ref="inspectionHeading" tabindex="-1">{{ inspected.name }}</h3>
              <p class="section-note"><span v-if="(inspectedSlot ?? inspectedFeatTarget)?.owner">Granted by {{ (inspectedSlot ?? inspectedFeatTarget)?.owner }} · </span>Source: {{ inspected.source }}</p>
              <p v-for="detail in inspected.detail" :key="detail">{{ detail }}</p>
              <p v-if="inspectedPick?.effective" class="section-note">Selected in {{ inspectedSlot?.name }}.</p>
              <p v-else-if="inspectedPick?.reason || inspected.reason" id="inspected-choice-reason" class="error">{{ inspectedPick?.reason ?? inspected.reason }}</p>
              <p v-else-if="inspectedFeatTarget" class="section-note">Uses {{ inspectedFeatTarget.name }}.</p>
              <p v-else class="section-note">{{ inspected.automatic ? 'Granted automatically' : 'Eligible' }}</p>
              <button v-if="inspectedPick && inspectedSlot" type="button" class="button button-secondary"
                @click="emit('select', { slotId: inspectedSlot.id, index: inspectedPick.index })">Clear {{ inspected.name }}</button>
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
          <section v-if="selected.length || listLayout" class="choice-selected" aria-labelledby="selected-choices-heading">
            <h4 id="selected-choices-heading" ref="selectedHeading" tabindex="-1">{{ isFeats ? 'Selected feats' : listLayout ? 'Selected choices' : 'Selected choices and conflicts' }}</h4>
            <p v-if="!selected.length" class="section-note">{{ isFeats ? 'No feats selected.' : 'No choices selected.' }}</p>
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
    </div>
  </section>
</template>
