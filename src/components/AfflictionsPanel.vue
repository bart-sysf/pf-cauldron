<script setup lang="ts">
import { computed, ref } from 'vue';
import type { AbilityId, AfflictionUnit, PoisonDamage } from '../catalog/types';
import { addAbilityLoss, addAffliction, afflictionLine, removeAffliction, reportSave, type Affliction } from '../engine/afflictions';
import { damageLabel, isPoison } from '../engine/poisons';
import { applyDamage } from '../engine/session';
import SearchableSelect from './SearchableSelect.vue';
import SheetDialog from './SheetDialog.vue';
import { useTable, type TableProps } from './useTable';
import { useTableUndo } from './useTableUndo';

const props = defineProps<TableProps>();
const { state, locked } = useTable(props);
const { apply } = useTableUndo(props);

const afflictions = computed(() => state.value.afflictions ?? []);
/** The last save's result, with the rolled amounts still to enter. */
const result = ref<{ id: string; message: string; damage: PoisonDamage[] }>();
const amounts = ref<Record<number, number | string>>({});
const amountError = ref('');

function report(affliction: Affliction, passed: boolean) {
  if (locked.value) return;
  const outcome = reportSave(state.value, affliction.id, passed);
  const damage = outcome.damage ?? [];
  result.value = { id: affliction.id, message: outcome.message, damage };
  amounts.value = Object.fromEntries(damage.map((entry, index) => [index, typeof entry.amount === 'number' ? entry.amount : '']));
  amountError.value = '';
  apply({ session: outcome.session }, outcome.message);
}
function applyAmounts() {
  const pending = result.value;
  if (!pending) return;
  let next = state.value;
  const parts: string[] = [];
  for (const [index, entry] of pending.damage.entries()) {
    const value = Number(amounts.value[index]);
    if (!Number.isInteger(value) || value < 0 || value > 99) {
      amountError.value = 'Enter each rolled amount as a whole number from 0 to 99.';
      return;
    }
    if (!value) continue;
    next = entry.target === 'hp' ? applyDamage(next, value) : addAbilityLoss(next, entry.target as AbilityId, value, Boolean(entry.drain));
    parts.push(`${value} ${damageLabel(entry).replace(/ \(.*\)$/, '')}`);
  }
  result.value = undefined;
  apply({ session: next }, parts.length ? `Took ${parts.join(', ')}` : 'No damage taken');
}
function remove(affliction: Affliction) {
  if (result.value?.id === affliction.id) result.value = undefined;
  apply({ session: removeAffliction(state.value, affliction.id) }, `${affliction.name} removed`);
}

// Add sheet
const adding = ref(false);
const mode = ref<'catalog' | 'other'>('catalog');
const poisonId = ref('');
const rolledSaves = ref<number | string>('');
const name = ref('');
const dc = ref<number | string>(14);
const everyCount = ref<number | string>(1);
const everyUnit = ref<AfflictionUnit>('round');
const saves = ref<number | string>('');
const cure = ref<number | string>('');
const effect = ref('');
const addError = ref('');
const poisons = computed(() => props.catalog.items.filter(isPoison).sort((a, b) => a.name.localeCompare(b.name)));
const options = computed(() => poisons.value.map((poison) => ({ value: poison.id, label: poison.name })));
const chosen = computed(() => poisons.value.find(({ id }) => id === poisonId.value));
const diceSaves = computed(() => typeof chosen.value?.poison.saves === 'string' ? chosen.value.poison.saves : undefined);
const unitPlural = computed(() => {
  const unit = chosen.value?.poison.every?.unit ?? 'round';
  return `${unit[0]!.toUpperCase()}${unit.slice(1)}s`;
});
function openAdd() {
  mode.value = 'catalog';
  poisonId.value = '';
  rolledSaves.value = '';
  name.value = '';
  dc.value = 14;
  everyCount.value = 1;
  everyUnit.value = 'round';
  saves.value = '';
  cure.value = '';
  effect.value = '';
  addError.value = '';
  adding.value = true;
}
const blankOr = (value: number | string, min: number, max: number) => {
  const text = String(value).trim();
  if (!text) return null;
  const number = Number(text);
  return Number.isInteger(number) && number >= min && number <= max ? number : undefined;
};
function add() {
  const id = crypto.randomUUID();
  if (mode.value === 'catalog') {
    if (!chosen.value) {
      addError.value = 'Choose a poison.';
      return;
    }
    const rolled = diceSaves.value ? blankOr(rolledSaves.value, 1, 100) : null;
    if (diceSaves.value && !rolled) {
      addError.value = `Enter the number you rolled on ${diceSaves.value}.`;
      return;
    }
    const before = afflictions.value.some(({ itemId }) => itemId === chosen.value!.id);
    const next = addAffliction(state.value, props.catalog, { itemId: chosen.value.id, ...(rolled ? { saves: rolled } : {}) }, id);
    adding.value = false;
    apply({ session: next }, before ? `Another dose of ${chosen.value.name}` : `${chosen.value.name} added`);
    return;
  }
  const text = name.value.trim();
  const saveDc = blankOr(dc.value, 1, 60);
  const count = blankOr(everyCount.value, 1, 60);
  const saveCount = blankOr(saves.value, 1, 100);
  const cureCount = blankOr(cure.value, 1, 5);
  if (!text || text.length > 80) addError.value = 'Enter a name of 1 to 80 characters.';
  else if (!saveDc) addError.value = 'Enter a DC from 1 to 60.';
  else if (!count) addError.value = 'Enter an interval from 1 to 60.';
  else if (saveCount === undefined) addError.value = 'Enter a number of saves from 1 to 100, or leave it empty.';
  else if (cureCount === undefined) addError.value = 'Enter saves to cure from 1 to 5, or leave it empty.';
  else if (effect.value.length > 500) addError.value = 'Use 500 characters or fewer for the effect.';
  else {
    const manual = {
      name: text, dc: saveDc, every: { count, unit: everyUnit.value }, effect: effect.value.trim() || 'See the source',
      ...(saveCount ? { saves: saveCount } : {}), ...(cureCount ? { cure: cureCount } : {}),
    };
    adding.value = false;
    apply({ session: addAffliction(state.value, props.catalog, { manual }, id) }, `${text} added`);
  }
}
const units: AfflictionUnit[] = ['round', 'minute', 'hour', 'day'];
</script>

<template>
  <section class="table-panel afflictions-panel" aria-labelledby="afflictions-heading">
    <div class="panel-heading">
      <h2 id="afflictions-heading">Afflictions</h2>
      <button type="button" class="button button-secondary" :disabled="locked" @click="openAdd">Add poison</button>
    </div>
    <p v-if="!afflictions.length && !result" class="section-note">No poison affects you.</p>
    <div v-if="result" class="affliction-result" role="status">
      <p>{{ result.message }}</p>
      <form v-if="result.damage.length" class="affliction-damage" @submit.prevent="applyAmounts">
        <div v-for="(entry, index) in result.damage" :key="index" class="field">
          <label :for="`affliction-amount-${index}`">{{ damageLabel(entry) }}</label>
          <input :id="`affliction-amount-${index}`" v-model="amounts[index]" type="number" inputmode="numeric" min="0" max="99" step="1" />
        </div>
        <p v-if="amountError" class="error" role="alert">{{ amountError }}</p>
        <div class="equipment-actions">
          <button type="submit" class="button button-primary">Apply</button>
          <button type="button" class="button button-secondary" @click="result = undefined">Skip</button>
        </div>
      </form>
      <button v-else type="button" class="button button-quiet" @click="result = undefined">Dismiss</button>
    </div>
    <ul v-if="afflictions.length" class="affliction-list">
      <li v-for="affliction in afflictions" :key="affliction.id" class="affliction">
        <div class="affliction-main">
          <strong>{{ affliction.name }}</strong>
          <small>{{ afflictionLine(affliction) }}</small>
          <small>{{ affliction.effect }}</small>
        </div>
        <div class="equipment-actions affliction-actions">
          <button type="button" class="button button-secondary" :aria-label="`${affliction.name}: save passed`" :disabled="locked" @click="report(affliction, true)">Passed</button>
          <button type="button" class="button button-secondary" :aria-label="`${affliction.name}: save failed`" :disabled="locked" @click="report(affliction, false)">Failed</button>
          <button type="button" class="button button-quiet" :aria-label="`Remove ${affliction.name}`" :disabled="locked" @click="remove(affliction)">Remove</button>
        </div>
      </li>
    </ul>
  </section>

  <SheetDialog v-if="adding" title="Add poison" label-id="add-affliction-title" @close="adding = false">
    <form class="sheet-form" @submit.prevent="add">
      <div class="seg" role="group" aria-label="Poison source">
        <button type="button" :aria-pressed="mode === 'catalog'" @click="mode = 'catalog'">From the catalog</button>
        <button type="button" :aria-pressed="mode === 'other'" @click="mode = 'other'">Other</button>
      </div>
      <template v-if="mode === 'catalog'">
        <div class="field">
          <label for="affliction-poison">Poison</label>
          <SearchableSelect id="affliction-poison" v-model="poisonId" search-label="Search poisons" placeholder="Choose a poison" :options="options" />
        </div>
        <div v-if="diceSaves" class="field">
          <label for="affliction-rolled">{{ unitPlural }} of saves ({{ diceSaves }})</label>
          <input id="affliction-rolled" v-model="rolledSaves" type="number" inputmode="numeric" min="1" max="100" step="1" />
        </div>
        <p v-if="chosen && afflictions.some(({ itemId }) => itemId === chosen!.id)" class="section-note">Already active: this adds a dose (+2 DC and half the duration).</p>
      </template>
      <template v-else>
        <div class="field">
          <label for="affliction-name">Name</label>
          <input id="affliction-name" v-model="name" type="text" maxlength="80" autocomplete="off" />
        </div>
        <div class="detail-grid">
          <div class="field">
            <label for="affliction-dc">DC</label>
            <input id="affliction-dc" v-model="dc" type="number" inputmode="numeric" min="1" max="60" step="1" />
          </div>
          <div class="field">
            <label for="affliction-every">Save every</label>
            <div class="inline-pair">
              <input id="affliction-every" v-model="everyCount" type="number" inputmode="numeric" min="1" max="60" step="1" />
              <select v-model="everyUnit" aria-label="Interval unit"><option v-for="unit in units" :key="unit" :value="unit">{{ unit }}</option></select>
            </div>
          </div>
          <div class="field">
            <label for="affliction-saves">Number of saves</label>
            <input id="affliction-saves" v-model="saves" type="number" inputmode="numeric" min="1" max="100" step="1" placeholder="Until cured" />
          </div>
          <div class="field">
            <label for="affliction-cure">Saves to cure</label>
            <input id="affliction-cure" v-model="cure" type="number" inputmode="numeric" min="1" max="5" step="1" placeholder="None" />
          </div>
        </div>
        <div class="field">
          <label for="affliction-effect">Effect</label>
          <input id="affliction-effect" v-model="effect" type="text" maxlength="500" autocomplete="off" />
        </div>
      </template>
      <p v-if="addError" class="error" role="alert">{{ addError }}</p>
      <button type="submit" class="button button-primary">Add</button>
    </form>
  </SheetDialog>
</template>
