<script setup lang="ts">
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome';
import { computed, nextTick, onBeforeUnmount, ref, useAttrs, watch } from 'vue';
import { fuzzyFilter, highlightParts } from '../engine/fuzzy';
import { icons } from '../icons';
import DisabledSourceResults from './DisabledSourceResults.vue';
import type { DisabledSourceMatch } from '../catalog/source-search';

defineOptions({ inheritAttrs: false });

const props = defineProps<{
  id: string;
  searchLabel: string;
  options: { value: string; label: string; disabled?: boolean; title?: string; group?: string; detail?: string }[];
  placeholder?: string;
  disabled?: boolean;
  disabledMatches?: (query: string) => DisabledSourceMatch[];
  sourcesHref?: string;
}>();
const model = defineModel<string>({ required: true });
const attrs = useAttrs();
const triggerAttrs = computed(() => {
  const { class: _class, style: _style, ...rest } = attrs;
  return rest;
});

const root = ref<HTMLElement>();
const trigger = ref<HTMLButtonElement>();
const searchInput = ref<HTMLInputElement>();
const listbox = ref<HTMLElement>();
const open = ref(false);
const query = ref('');
const active = ref(-1);
const page = ref(0);
const pageSize = 50;

const canSearch = computed(() => !props.disabled && (!!props.disabledMatches || props.options.length + Number(props.placeholder !== undefined) > 4));
const term = computed(() => query.value.trim());
const sourceResults = computed(() => term.value && props.sourcesHref ? props.disabledMatches?.(term.value) ?? [] : []);
const entries = computed(() => {
  const rows = fuzzyFilter(props.options, term.value, (option) => option.label).map(({ item, match }) => ({
    ...item, indices: match.indices,
  }));
  if (props.placeholder !== undefined && !term.value) {
    rows.unshift({ value: '', label: props.placeholder, indices: [] });
  }
  return rows;
});
const pageStart = computed(() => page.value * pageSize);
const pageCount = computed(() => Math.ceil(entries.value.length / pageSize));
const visibleEntries = computed(() => entries.value.slice(pageStart.value, pageStart.value + pageSize)
  .map((entry, offset) => ({ ...entry, index: pageStart.value + offset, parts: highlightParts(entry.label, entry.indices) })));
const selectedLabel = computed(() =>
  props.options.find(({ value }) => value === model.value)?.label ?? props.placeholder ?? model.value);
const listboxId = computed(() => `${props.id}-listbox`);
const activeId = computed(() => open.value && active.value >= 0 ? `${props.id}-opt-${active.value}` : undefined);
const status = computed(() => {
  if (!term.value) return '';
  return entries.value.length ? `${entries.value.length} of ${props.options.length} options` : sourceResults.value.length ? '' : 'No matching options.';
});

function moveActive(step: 1 | -1) {
  const count = entries.value.length;
  const from = active.value >= 0 ? active.value
    : step === 1 ? pageStart.value - 1 : pageStart.value + visibleEntries.value.length;
  for (let i = 1; i <= count; i++) {
    const index = (from + step * i + count * 2) % count;
    if (!entries.value[index].disabled) return index;
  }
  return active.value;
}

function edge(step: 1 | -1) {
  const list = entries.value;
  const order = step === 1 ? list.keys() : [...list.keys()].reverse();
  for (const index of order) if (!list[index].disabled) return index;
  return -1;
}

function scrollActive() {
  void nextTick(() => document.getElementById(`${props.id}-opt-${active.value}`)?.scrollIntoView?.({ block: 'nearest' }));
}

function activate(index: number) {
  active.value = index;
  page.value = index < 0 ? 0 : Math.floor(index / pageSize);
  scrollActive();
}

function changePage(step: 1 | -1) {
  page.value += step;
  active.value = visibleEntries.value.find((entry) => !entry.disabled)?.index ?? -1;
  if (listbox.value) listbox.value.scrollTop = 0;
  if (step === -1 ? page.value === 0 : page.value + 1 === pageCount.value) searchInput.value?.focus();
}

function openPopup(initial = '') {
  if (props.disabled || open.value) return;
  if (initial) query.value = initial;
  open.value = true;
  document.addEventListener('pointerdown', onOutside);
  const selected = entries.value.findIndex(({ value, disabled }) => value === model.value && !disabled);
  void nextTick(() => (searchInput.value ?? trigger.value)?.focus());
  activate(!initial && selected >= 0 ? selected : edge(1));
}

function close(restoreFocus = false) {
  if (!open.value) return;
  open.value = false;
  query.value = '';
  document.removeEventListener('pointerdown', onOutside);
  if (restoreFocus) trigger.value?.focus();
}

function onOutside(event: Event) {
  if (!root.value?.contains(event.target as Node)) close();
}

function onFocusOut(event: FocusEvent) {
  const next = event.relatedTarget as Node | null;
  if (open.value && next && !root.value?.contains(next)) close();
}

function pick(index: number) {
  const entry = entries.value[index];
  if (!entry || entry.disabled) return;
  if (entry.value !== model.value) model.value = entry.value;
  close(true);
}

function onKeydown(event: KeyboardEvent) {
  const printable = event.key.length === 1 && event.key !== ' ' && !event.ctrlKey && !event.metaKey && !event.altKey;
  if (!open.value) {
    if (['Enter', ' ', 'ArrowDown'].includes(event.key) || (event.key === 'ArrowDown' && event.altKey)) {
      event.preventDefault();
      openPopup();
    } else if (printable && event.target === trigger.value) {
      event.preventDefault();
      openPopup(canSearch.value ? event.key : '');
    }
    return;
  }
  switch (event.key) {
    case 'ArrowDown':
      event.preventDefault();
      activate(moveActive(1));
      break;
    case 'ArrowUp':
      event.preventDefault();
      activate(moveActive(-1));
      break;
    case 'Home':
      if (!searchInput.value) { event.preventDefault(); activate(edge(1)); }
      break;
    case 'End':
      if (!searchInput.value) { event.preventDefault(); activate(edge(-1)); }
      break;
    case 'Enter':
      event.preventDefault();
      pick(active.value);
      break;
    case ' ':
      if (!searchInput.value) { event.preventDefault(); pick(active.value); }
      break;
    case 'Escape':
      event.preventDefault();
      event.stopPropagation();
      close(true);
      break;
    case 'Tab':
      if (!event.shiftKey && event.target === searchInput.value && (pageCount.value > 1 || sourceResults.value.length)) break;
      trigger.value?.focus();
      close();
      break;
  }
}

function onTriggerClick(event: MouseEvent) {
  if (event.detail === 0) return; // keyboard activation is handled on keydown
  if (open.value) close(true);
  else openPopup();
}

watch([query, () => props.options], () => { if (open.value) activate(edge(1)); });
watch(() => props.disabled, (value) => { if (value) close(); });
onBeforeUnmount(() => document.removeEventListener('pointerdown', onOutside));
</script>

<template>
  <div ref="root" class="combo" :class="attrs.class" :style="attrs.style as any" @focusout="onFocusOut">
    <button :id="id" ref="trigger" v-bind="triggerAttrs" type="button" class="combo-trigger" aria-haspopup="listbox"
      :aria-expanded="open" :aria-controls="open ? listboxId : undefined" :aria-activedescendant="open && !canSearch ? activeId : undefined"
      :disabled="disabled" @click="onTriggerClick" @keydown="onKeydown">
      <span class="combo-value">{{ selectedLabel }}</span>
      <FontAwesomeIcon :icon="icons.chevronDown" class="combo-chevron" />
    </button>
    <div v-if="open" class="combo-pop">
      <input v-if="canSearch" :id="`${id}-search`" ref="searchInput" v-model="query" class="combo-search" role="combobox"
        type="text" autocomplete="off" :aria-label="searchLabel" :aria-controls="listboxId" aria-expanded="true"
        aria-autocomplete="list" :aria-activedescendant="activeId" :placeholder="searchLabel" @keydown="onKeydown" />
      <div v-if="pageCount > 1" class="combo-pager" @keydown.esc="onKeydown">
        <button :id="`${id}-previous`" type="button" class="button button-secondary" :disabled="page === 0"
          @click="changePage(-1)">Previous</button>
        <span role="status">{{ pageStart + 1 }}–{{ pageStart + visibleEntries.length }} of {{ entries.length }}</span>
        <button :id="`${id}-next`" type="button" class="button button-secondary" :disabled="page + 1 === pageCount"
          @click="changePage(1)">Next</button>
      </div>
      <ul v-if="entries.length" :id="listboxId" ref="listbox" class="combo-list" role="listbox" :aria-label="searchLabel" tabindex="-1"
        @mousedown.prevent>
        <template v-for="(entry, offset) in visibleEntries" :key="entry.value || '__placeholder'">
          <li v-if="entry.group && entry.group !== visibleEntries[offset - 1]?.group"
            class="combo-group" role="presentation">{{ entry.group }}</li>
          <li :id="`${id}-opt-${entry.index}`"
            role="option" class="combo-option" :class="{ 'is-active': entry.index === active }"
            :aria-posinset="entry.index + 1" :aria-setsize="entries.length"
            :aria-selected="entry.value === model" :aria-disabled="entry.disabled || undefined" :title="entry.title"
            :aria-label="entry.group ? [entry.label, entry.group, entry.detail].join(', ') : undefined"
            @click="pick(entry.index)" @mousemove="!entry.disabled && (active = entry.index)">
            <span class="combo-label">
              <template v-for="(part, partIndex) in entry.parts" :key="partIndex">
                <mark v-if="part.mark">{{ part.text }}</mark>
                <template v-else>{{ part.text }}</template>
              </template>
              <span v-if="entry.detail" class="combo-detail">{{ entry.detail }}</span>
            </span>
            <FontAwesomeIcon v-if="entry.value === model" :icon="icons.check" class="combo-check" />
          </li>
        </template>
      </ul>
      <p v-if="pageCount <= 1 && status" class="combo-status" role="status">{{ status }}</p>
      <div v-if="sourceResults.length && sourcesHref" class="combo-source-results">
        <DisabledSourceResults :matches="sourceResults" :sources-href="sourcesHref" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.combo { position: relative; min-width: 0; max-width: 100%; }
.combo-trigger {
  display: flex; align-items: center; justify-content: space-between; gap: .5rem; width: 100%; min-width: 0; min-height: 2.625rem;
  padding: .45rem .625rem; border: 1px solid var(--field-line); border-radius: .375rem; background: var(--field-bg); color: var(--ink);
  font: inherit; text-align: start; cursor: pointer;
}
.combo-chevron { flex-shrink: 0; color: var(--muted); }
.combo-trigger:hover:not(:disabled) { border-color: var(--green); }
.combo-trigger:disabled { cursor: not-allowed; opacity: .6; }
.combo-value { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.combo-pop {
  position: absolute; inset-block-start: calc(100% + .25rem); inset-inline-start: 0; z-index: 30; display: grid; gap: .25rem;
  min-width: 100%; width: max-content; max-width: min(26rem, calc(100vw - 2rem)); padding: .375rem;
  background: var(--paper); border: 1px solid var(--field-line); border-radius: .375rem; box-shadow: 0 .5rem 1.5rem var(--shadow);
}
@media (max-width: 36rem) {
  #character-race + .combo-pop { inset-inline: auto 0; max-width: calc(100vw - 3.5rem); }
}
.combo-search {
  width: 100%; min-width: 0; min-height: 2.5rem; padding: .35rem .625rem; border: 1px solid var(--field-line); border-radius: .375rem;
  background: var(--field-bg); color: var(--ink); font: inherit; caret-color: var(--green);
}
.combo-list { max-height: 18rem; margin: 0; padding: 0; overflow-y: auto; overscroll-behavior: contain; list-style: none; }
.combo-option {
  display: flex; align-items: center; justify-content: space-between; gap: .5rem; min-height: 2.75rem; padding: .35rem .625rem;
  border-radius: .375rem; cursor: pointer; overflow-wrap: anywhere;
}
.combo-group { margin: .25rem .625rem; color: var(--muted); font-size: .875rem; font-weight: 650; }
.combo-detail { display: block; color: var(--muted); font-size: .8125rem; font-weight: 400; }
.combo-option.is-active { background: var(--selected); }
.combo-option[aria-selected="true"] { font-weight: 650; }
.combo-option[aria-disabled="true"] { color: var(--muted); cursor: not-allowed; opacity: .7; }
.combo-check { flex-shrink: 0; color: var(--green); }
.combo-status { margin: 0; padding: .125rem .625rem; color: var(--muted); font-size: .875rem; }
.combo-pager { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .25rem; font-size: .875rem; }
.combo-source-results { max-height: 16rem; overflow: auto; padding-inline: .625rem; overflow-wrap: anywhere; }
</style>
