<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import {
  activate, activationRows, advanceRound, deactivate, endConcentration, endTurnActivations, endTurnRelevant, recharge, renameTarget, restore, spendRound, switchForm, switchMode,
  type ActivationResult, type ActivationRow,
} from '../engine/activation';
import { emptySession, type ActivationRecord } from '../engine/character';
import { ids } from './useInventory';
import type { TableProps } from './useTable';
import { useTableUndo } from './useTableUndo';
import { casterClasses } from '../engine/staves';

const props = defineProps<TableProps>();
const { apply } = useTableUndo(props);
const casters = computed(() => casterClasses(props.result));
const rows = computed(() => activationRows(props.catalog, props.choices, casters.value));
const session = computed(() => props.choices.session ?? emptySession());
const inEncounter = computed(() => props.choices.trackTurns !== false && session.value.encounter !== undefined);
const locked = computed(() => props.session.status === 'conflict');
const error = ref('');

/** The form for a power that needs input: which outcome, the reported roll, and who it affects. */
interface Form { eventKey: string; outcome: string; roll: string | number; targets: string[]; done: boolean }
const forms = reactive<Record<string, Form>>({});
const needsForm = (row: ActivationRow) => row.trigger !== undefined || row.outcomes.length > 1 || row.outcomes.some(({ roll, targets }) => roll || targets);
const selected = (row: ActivationRow) => row.outcomes.find(({ id }) => id === forms[row.id]?.outcome) ?? row.outcomes[0]!;

function commit(result: ActivationResult) {
  if (!result.ok) {
    error.value = result.message;
    return false;
  }
  error.value = '';
  apply({ session: result.choices.session, inventory: result.choices.inventory }, result.note);
  return true;
}
function open(row: ActivationRow) {
  forms[row.id] = { eventKey: crypto.randomUUID(), outcome: row.outcomes[0]!.id, roll: '', targets: [], done: false };
}
function start(row: ActivationRow) {
  const form = forms[row.id] ?? { eventKey: crypto.randomUUID(), outcome: row.outcomes[0]!.id, roll: '', targets: [], done: false };
  const outcome = selected(row);
  const result = activate(props.catalog, props.choices, {
    entryKey: row.entryKey, propertyId: row.propertyId, power: row.power, outcome: form.outcome || outcome.id, eventKey: form.eventKey,
    casterLevel: row.casting?.casterLevel,
    roll: String(form.roll ?? '').trim() === '' ? undefined : Number(form.roll),
    targets: form.targets.filter((name) => typeof name === 'string' && name.trim()),
  }, ids());
  if (commit(result)) {
    form.done = true;
    delete forms[row.id];
  }
}
const activateLabel = (row: ActivationRow) => row.trigger ? 'Record trigger' : row.action.startsWith('At will') ? 'Use' : 'Activate';

const timeText = (record: ActivationRecord) => {
  if (record.pool) {
    const entry = props.choices.inventory?.entries.find(({ key }) => key === record.entryKey);
    const left = entry?.activationState?.balances?.[record.pool];
    return left === undefined ? 'Active' : `Active · ${left} ${left === 1 ? 'round' : 'rounds'} left in the pool`;
  }
  if (record.boundary) return `Until the ${record.boundary} of your next turn`;
  if (record.concentrating) return record.rounds ? `Concentrating · up to ${record.rounds} rounds` : 'Concentrating';
  return `${record.rounds} ${record.rounds === 1 ? 'round' : 'rounds'} left`;
};
const manual = (record: ActivationRecord) => record.clock === 'reported' || !inEncounter.value;
const rename = (record: ActivationRecord, event: Event) =>
  apply({ session: renameTarget(props.choices, record.key, (event.target as HTMLInputElement).value).session }, '');

function end(record: ActivationRecord) {
  commit(record.concentrating ? endConcentration(props.choices, record.key) : deactivate(props.choices, record.key));
}
function endTurn() {
  const result = endTurnActivations(props.catalog, props.choices);
  apply({ session: result.choices.session }, result.notes.length ? `Turn ended · ${result.notes.join(' · ')}` : 'Turn ended');
}
function recover(row: ActivationRow) {
  if (!row.recovery) return;
  const { resource, kind } = row.recovery;
  commit(kind === 'recharge' ? recharge(props.catalog, props.choices, row.entryKey, row.propertyId, resource)
    : restore(props.catalog, props.choices, row.entryKey, row.propertyId, resource));
}
const showEndTurn = computed(() => endTurnRelevant(session.value));
</script>

<template>
  <section v-if="rows.length" class="table-panel activated-items" aria-labelledby="activated-items-heading">
    <h2 id="activated-items-heading">Activated items</h2>
    <p v-if="error" role="alert" class="field-error">{{ error }}</p>
    <button v-if="showEndTurn" type="button" class="button button-secondary" :disabled="locked" @click="endTurn">End my turn</button>
    <ul class="equipment-list">
      <li v-for="row in rows" :key="row.id" class="inventory-row activated-row" :data-testid="`activated-${row.entryKey}-${row.power}`">
        <div class="equipment-name">
          <strong>{{ row.itemName }}<template v-if="row.name"> · {{ row.name }}</template></strong>
          <span v-if="row.casting" class="section-note">CL {{ row.casting.casterLevel }} · DC {{ row.casting.dc ?? `${10 + row.casting.level} + emulated ability` }}</span>
          <span v-if="row.casting && !row.casting.listed" class="inv-flag">Not on your list: Use Magic Device</span>
          <span v-if="row.formName" class="section-note">Current form · {{ row.formName }}</span>
          <span v-if="row.modeName" class="section-note">Current mode · {{ row.modeName }}</span>
          <span class="section-note">{{ row.action }}<template v-if="row.durations.length"> · {{ row.durations.join(' / ') }}</template><template v-if="row.resource"> · {{ row.resource }}</template></span>
          <span v-if="row.rules" class="section-note">{{ row.rules }}</span>
          <span v-if="row.unmet" class="section-note" role="status">{{ row.unmet }}</span>
          <ul v-if="row.records.length" class="reminder-list" :aria-label="`${row.name} state`">
            <li v-for="record in row.records" :key="record.key" class="reminder">
              <span>
                <template v-if="record.target">
                  <label :for="`target-${record.key}`" class="visually-hidden">Name of the creature</label>
                  <input :id="`target-${record.key}`" :value="record.target.name" type="text" maxlength="40" class="inline-input" :disabled="locked" @change="rename(record, $event)" />
                  ·
                </template>
                <template v-else>{{ record.label }} ·</template>
                {{ timeText(record) }}
                <template v-if="record.target"> · {{ record.label }}</template>
              </span>
              <button v-if="record.pool && !inEncounter" type="button" class="button button-secondary" :disabled="locked"
                @click="commit(spendRound(props.catalog, props.choices, record.key))">Spend 1 round</button>
              <button v-else-if="!record.pool && manual(record)" type="button" class="button button-secondary" :disabled="locked"
                @click="commit(advanceRound(props.choices, record.key))">{{ record.boundary ? `Reach the ${record.boundary} of the turn` : 'Advance 1 round' }}</button>
              <button type="button" class="button button-quiet" :disabled="locked" @click="end(record)">{{ record.pool ? 'Deactivate' : record.concentrating ? 'End' : 'Dismiss' }}</button>
            </li>
          </ul>
          <div v-if="forms[row.id]" class="sheet-form activated-form">
            <label v-if="row.outcomes.length > 1" class="field">Result
              <select v-model="forms[row.id]!.outcome">
                <option v-for="outcome in row.outcomes" :key="outcome.id" :value="outcome.id">{{ outcome.name }}</option>
              </select>
            </label>
            <p v-if="selected(row).rules" class="section-note">{{ selected(row).rules }}</p>
            <label v-if="selected(row).roll" class="field">Result of {{ selected(row).roll!.label }} (rounds)
              <input v-model="forms[row.id]!.roll" type="number" inputmode="numeric" :min="selected(row).roll!.min" :max="selected(row).roll!.max" step="1" />
            </label>
            <label v-for="index in selected(row).targets" :key="index" class="field">Creature {{ selected(row).targets > 1 ? index : '' }} (optional)
              <input v-model="forms[row.id]!.targets[index - 1]" type="text" maxlength="40" />
            </label>
            <div class="equipment-actions">
              <button type="button" class="button button-primary" :disabled="locked || forms[row.id]!.done" @click="start(row)">Confirm</button>
              <button type="button" class="button button-secondary" @click="delete forms[row.id]">Cancel</button>
            </div>
          </div>
        </div>
        <div class="equipment-actions">
          <button v-if="row.outcomes.length && !forms[row.id]" type="button" class="button button-primary"
            :disabled="locked || Boolean(row.unmet) || (!needsForm(row) && row.active && row.records.some(({ pool, concentrating }) => pool || concentrating))"
            @click="needsForm(row) ? open(row) : start(row)">{{ activateLabel(row) }}</button>
          <button v-if="row.recovery" type="button" class="button button-secondary" :disabled="locked" @click="recover(row)">{{ row.recovery.label }}</button>
          <button v-if="row.gain" type="button" class="button button-secondary" :disabled="locked"
            @click="commit(restore(props.catalog, props.choices, row.entryKey, row.propertyId, row.gain.resource, 1))">{{ row.gain.label }}</button>
          <button v-for="form in row.forms" :key="form.id ?? 'base'" type="button" class="button button-secondary" :disabled="locked"
            :title="form.action" @click="commit(switchForm(props.catalog, props.choices, row.entryKey, form.id))">{{ form.label }}</button>
          <button v-for="mode in row.modes" :key="mode.id" type="button" class="button button-secondary" :disabled="locked"
            :title="mode.action" @click="commit(switchMode(props.catalog, props.choices, row.entryKey, mode.id))">{{ mode.label }}</button>
        </div>
      </li>
    </ul>
  </section>
</template>
