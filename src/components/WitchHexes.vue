<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { loadSpellTexts } from '../catalog/spell-texts-client';
import type { SpellText } from '../catalog/spell-texts-client';
import { emptySession } from '../engine/character';
import { changeWitchHexes, remainingHexMinutes, witchHexRows, witchHexState, type WitchHexRow } from '../engine/witch';
import { flash } from './useFlash';
import type { TableProps } from './useTable';
import { useTableUndo } from './useTableUndo';

const props = defineProps<TableProps>();
const { apply } = useTableUndo(props);
const texts = ref<ReadonlyMap<string, SpellText>>();
const rows = computed(() => witchHexRows(props.catalog, props.result, texts.value));
const state = computed(() => props.choices.session ?? emptySession());
const hexState = computed(() => witchHexState(state.value));
const locked = computed(() => props.session.status === 'conflict');
const editing = ref('');
const label = ref('');
const error = ref('');
const minutes = ref<number | string>('');
const reminders = computed(() => props.catalog.feats.filter(({ id }) =>
  ['accursed-hex', 'split-hex', 'split-major-hex'].includes(id) && props.result.progression.ownedFeatIds.has(id)));

watch(() => props.result.progression.ownedFeatIds.has('spell-hex'), (owned) => {
  if (owned && !texts.value) void loadSpellTexts().then((value) => { texts.value = value; }).catch(() => {});
}, { immediate: true });
function change(action: Parameters<typeof changeWitchHexes>[3], message: string) {
  if (locked.value) return false;
  const next = changeWitchHexes(props.catalog, props.result, state.value, action, texts.value);
  error.value = next.ok ? '' : next.message;
  if (!next.ok) return false;
  if (next.session === state.value) flash(message);
  else apply({ session: next.session }, message);
  return true;
}
function open(row: WitchHexRow) {
  editing.value = row.id;
  label.value = '';
  error.value = '';
}
function record(row: WitchHexRow, target: string, outcome?: Extract<Parameters<typeof changeWitchHexes>[3], { kind: 'use' }>['outcome']) {
  if (change({ kind: 'use', id: row.id, label: target, outcome }, row.name)) editing.value = '';
}
function advance(value: number | string) {
  if (change({ kind: 'advance', minutes: Number(value) }, `Advanced hex clock by ${value} minutes`)) minutes.value = '';
}
const time = (value: number) => {
  const hours = Math.floor(value / 60);
  const remainder = value % 60;
  return [hours ? `${hours} hr` : '', remainder ? `${remainder} min` : ''].filter(Boolean).join(' ');
};
</script>

<template>
  <section v-if="rows.length" class="table-panel witch-hexes" aria-label="Witch hexes">
    <h2>Witch hexes</h2>
    <p v-if="error" role="alert">{{ error }}</p>
    <details v-for="row in rows" :key="row.id">
      <summary>{{ row.name }}<template v-if="row.save"> · {{ row.save }} DC {{ row.dc }}</template></summary>
      <p class="section-note">{{ row.action }}<template v-if="row.range"> · {{ row.range }}</template> · {{ row.source }}</p>
      <p>{{ row.summary }}</p>
      <p v-if="row.values.length">{{ row.values.join(' · ') }}</p>
      <div v-for="use in row.uses" :key="use.id">
        <span>{{ use.name }} · {{ Math.max(0, use.maximum - (state.spentUses[use.id] ?? 0)) }} / {{ use.maximum }} {{ use.unit }}</span>
        <button v-if="use.id !== row.id" type="button" class="button button-secondary"
          :disabled="locked || (state.spentUses[use.id] ?? 0) >= use.maximum"
          @click="change({ kind: 'use', id: row.id, useId: use.id }, use.name)">Use {{ use.name }}</button>
      </div>
      <template v-if="row.action !== 'Passive' && (!row.uses.length || row.uses.some(({ id }) => id === row.id))">
        <button v-if="editing !== row.id" type="button" class="button button-secondary" :disabled="locked" @click="open(row)">Record use</button>
        <div v-else class="hex-controls">
          <label v-if="row.cooldown || row.id === 'witch-hex-speak-in-dreams'" class="field">Target label (optional)
            <input v-model="label" type="text" maxlength="60" />
          </label>
          <p v-if="remainingHexMinutes(state, row.id, label)">Available in {{ time(remainingHexMinutes(state, row.id, label)) }}</p>
          <template v-else-if="label.trim() && row.cooldown === 'benefit'">
            <button type="button" class="button button-secondary" :disabled="locked" @click="record(row, label, 'benefit')">Mark benefit</button>
          </template>
          <template v-else-if="label.trim() && (row.cooldown === 'successful-save' || (row.cooldown === 'spell-hex' && (row.qualifyingSave || row.touchAttack)))">
            <button type="button" v-if="row.cooldown === 'successful-save' || row.qualifyingSave" class="button button-secondary" :disabled="locked" @click="record(row, label, 'save-succeeded')">Save succeeded</button>
            <button type="button" class="button button-secondary" :disabled="locked" @click="record(row, label, 'save-failed')">{{ row.cooldown === 'successful-save' || row.qualifyingSave ? 'Save failed' : 'Touch hit' }}</button>
            <button v-if="row.touchAttack" type="button" class="button button-secondary"
              :disabled="locked" @click="record(row, label, 'missed-touch')">Missed touch</button>
          </template>
          <template v-else-if="!label.trim() && row.id === 'witch-hex-speak-in-dreams'">
            <button type="button" class="button button-secondary" :disabled="locked" @click="record(row, '', 'new')">New creature</button>
            <button type="button" class="button button-secondary" :disabled="locked" @click="record(row, '', 'repeat')">Previously contacted</button>
          </template>
          <button v-else type="button" class="button button-secondary" :disabled="locked" @click="record(row, label)">Confirm use</button>
          <button v-if="row.cooldown" type="button" class="button button-secondary" :disabled="locked" @click="record(row, '')">Use without label</button>
          <button type="button" class="link-button" @click="editing = ''; error = ''">Cancel</button>
        </div>
      </template>
      <ul v-if="hexState.cooldowns.some(({ hexId }) => hexId === row.id)">
        <li v-for="target in hexState.cooldowns.filter(({ hexId }) => hexId === row.id)" :key="target.label">
          {{ target.label }} · Available in {{ time(target.untilMinute - hexState.minute) }}
          <button type="button" class="link-button" :aria-label="`Remove ${target.label}`" :disabled="locked"
            @click="change({ kind: 'remove', id: row.id, label: target.label }, `Removed ${target.label}`)">Remove</button>
        </li>
      </ul>
    </details>
    <p v-for="feat in reminders" :key="feat.id"><strong>{{ feat.name }}</strong> · {{ feat.note }}</p>
    <form class="hex-clock hex-controls" @submit.prevent="advance(minutes)">
      <h3>Advance hex clock</h3>
      <p>Elapsed in-game time: {{ hexState.minute }} minutes. Turns, encounters and rests leave this clock and target cooldowns in place. Rest restores daily uses.</p>
      <label class="field">In-game minutes <input v-model.number="minutes" type="number" min="1" max="1440" step="1" required /></label>
      <button type="submit" class="button button-secondary" :disabled="locked">Advance hex clock</button>
      <button type="button" class="button button-secondary" :disabled="locked" @click="advance(1440)">Advance 24 hours</button>
    </form>
  </section>
</template>


<style scoped>
.witch-hexes summary { cursor: pointer; padding-block: .4rem; font-weight: 600; }
.witch-hexes details { border-block-end: 1px solid var(--line); padding-block-end: .35rem; }
.witch-hexes details[open] { padding-block-end: .75rem; }
.witch-hexes details p { margin-block: .35rem; }
.witch-hexes details li { overflow-wrap: anywhere; }
.hex-controls { display: flex; flex-wrap: wrap; gap: .5rem; align-items: baseline; }
.hex-controls .field, .hex-controls > p, .hex-controls > h3 { flex: 1 0 100%; }
.hex-clock { margin-block-start: .75rem; }
.hex-clock h3 { margin: 0; }
.hex-clock p { margin: 0; }
</style>
