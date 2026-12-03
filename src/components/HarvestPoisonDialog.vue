<script setup lang="ts">
import { computed, ref } from 'vue';
import type { Catalog } from '../catalog/types';
import { harvestDc, harvestResult, isPoison, type HarvestMethod } from '../engine/poisons';
import SearchableSelect from './SearchableSelect.vue';

const props = defineProps<{ catalog: Catalog; poisonUse: boolean; improved: boolean }>();
const emit = defineEmits<{ harvest: [itemId: string, doses: number]; exposed: [itemId: string, doses: number, saves?: number] }>();

const dialog = ref<HTMLDialogElement>();
const method = ref<HarvestMethod>('dead');
const poisonId = ref('');
const cr = ref<number | string>('');
const hd = ref<number | string>('');
const wis = ref<number | string>(0);
const con = ref<number | string>(0);
const total = ref<number | string>('');
const extra = ref<number | string>('');
const exposedDoses = ref<number | string>(1);
const askingExposure = ref(false);
const exposedSaves = ref<number | string>('');

function open() {
  method.value = 'dead';
  poisonId.value = '';
  cr.value = '';
  hd.value = '';
  wis.value = 0;
  con.value = 0;
  total.value = '';
  extra.value = '';
  exposedDoses.value = 1;
  askingExposure.value = false;
  exposedSaves.value = '';
  dialog.value?.showModal();
}
defineExpose({ open });

const methods: { id: HarvestMethod; label: string }[] = [
  { id: 'dead', label: 'Dead creature' }, { id: 'hazard', label: 'Hazard' }, { id: 'living', label: 'Living creature' },
];
const poisons = computed(() => props.catalog.items.filter(isPoison).sort((a, b) => a.name.localeCompare(b.name)));
const options = computed(() => poisons.value.map((poison) => ({ value: poison.id, label: poison.name })));
const chosen = computed(() => poisons.value.find(({ id }) => id === poisonId.value));
const whole = (value: number | string) => {
  const text = String(value).trim();
  const number = Number(text);
  return text !== '' && Number.isInteger(number) ? number : undefined;
};
const dc = computed(() => {
  if (method.value === 'living') {
    const dice = whole(hd.value);
    const modifier = whole(wis.value);
    return dice !== undefined && dice >= 1 && modifier !== undefined ? harvestDc('living', { hd: dice, wis: modifier }) : undefined;
  }
  const rating = whole(cr.value);
  return rating !== undefined && rating >= 0 && rating <= 40 ? harvestDc(method.value, { cr: rating }) : undefined;
});
const dcText = computed(() => dc.value === undefined ? '' : `${method.value === 'living' ? 'Handle Animal' : 'Survival'} DC ${dc.value}`);
const checkTotal = computed(() => whole(total.value));
const conModifier = computed(() => whole(con.value) ?? 0);
const extraNeeded = computed(() => props.improved && method.value !== 'living');
const extraDoses = computed(() => {
  const value = whole(extra.value);
  return value !== undefined && value >= 1 && value <= 4 ? value : undefined;
});
const outcome = computed(() => dc.value === undefined || checkTotal.value === undefined ? undefined : harvestResult({
  method: method.value, dc: dc.value, total: checkTotal.value, con: conModifier.value,
  extra: extraNeeded.value ? extraDoses.value ?? 0 : 0, poisonUse: props.poisonUse,
}));
const ready = computed(() => Boolean(chosen.value && outcome.value?.ok && (!extraNeeded.value || extraDoses.value)));
const resultText = computed(() => {
  const result = outcome.value;
  if (!result) return '';
  if (result.ok) return `Success: ${result.doses} ${result.doses === 1 ? 'dose' : 'doses'}.`;
  if (!result.exposed) return 'The venom is lost.';
  return method.value === 'living' ? 'It injects you.' : "The venom is lost, and you're exposed to 1d3 doses.";
});

function take() {
  const result = outcome.value;
  if (!chosen.value || !result?.ok || !ready.value) return;
  emit('harvest', chosen.value.id, result.doses);
  dialog.value?.close();
}
const diceSaves = computed(() => typeof chosen.value?.poison.saves === 'string' ? chosen.value.poison.saves : undefined);
function exposed() {
  if (!chosen.value) return;
  const saves = whole(exposedSaves.value);
  const rolled = diceSaves.value ? (saves !== undefined && saves >= 1 && saves <= 100 ? saves : undefined) : undefined;
  if (diceSaves.value && (method.value === 'living' || askingExposure.value) && rolled === undefined) {
    askingExposure.value = true;
    return;
  }
  if (method.value === 'living') {
    emit('exposed', chosen.value.id, 1, rolled);
    dialog.value?.close();
    return;
  }
  const doses = whole(exposedDoses.value);
  if (!askingExposure.value) {
    askingExposure.value = true;
    return;
  }
  if (doses === undefined || doses < 1 || doses > 3) return;
  emit('exposed', chosen.value.id, doses, rolled);
  dialog.value?.close();
}
</script>

<template>
  <dialog ref="dialog" class="customizer-dialog harvest-dialog" aria-labelledby="harvest-heading">
    <form method="dialog" @submit.prevent="take">
      <h2 id="harvest-heading">Harvest poison</h2>
      <fieldset class="field kind-choice">
        <legend>Method</legend>
        <label v-for="entry in methods" :key="entry.id" class="check-row">
          <input v-model="method" type="radio" name="harvest-method" :value="entry.id" /> {{ entry.label }}
        </label>
      </fieldset>
      <div class="customizer-fields spell-item-fields">
        <div class="field spell-item-wide">
          <label for="harvest-poison">Poison</label>
          <SearchableSelect id="harvest-poison" v-model="poisonId" search-label="Search poisons" placeholder="Choose a poison" :options="options" />
        </div>
        <template v-if="method === 'living'">
          <div class="field">
            <label for="harvest-hd">Hit Dice</label>
            <input id="harvest-hd" v-model="hd" type="number" min="1" max="60" step="1" inputmode="numeric" />
          </div>
          <div class="field">
            <label for="harvest-wis">Wis modifier</label>
            <input id="harvest-wis" v-model="wis" type="number" min="-5" max="20" step="1" inputmode="numeric" />
          </div>
        </template>
        <div v-else class="field">
          <label for="harvest-cr">CR</label>
          <input id="harvest-cr" v-model="cr" type="number" min="0" max="40" step="1" inputmode="numeric" />
        </div>
        <div v-if="method !== 'hazard'" class="field">
          <label for="harvest-con">Con modifier</label>
          <input id="harvest-con" v-model="con" type="number" min="-5" max="20" step="1" inputmode="numeric" />
        </div>
        <div class="field">
          <label for="harvest-total">Check total</label>
          <input id="harvest-total" v-model="total" type="number" step="1" inputmode="numeric" :disabled="dc === undefined" />
        </div>
      </div>
      <p v-if="dcText" class="harvest-dc" data-testid="harvest-dc"><strong>{{ dcText }}</strong></p>
      <p v-if="method === 'living' && dcText" class="section-note">At most {{ Math.max(1, conModifier) }} {{ Math.max(1, conModifier) === 1 ? 'dose' : 'doses' }} a day from one creature.</p>
      <p v-if="method === 'dead' && poisonUse" class="section-note">Poison use: a failed harvest never exposes you.</p>
      <div v-if="extraNeeded && outcome?.ok" class="field">
        <label for="harvest-extra">Extra doses (1d4)</label>
        <input id="harvest-extra" v-model="extra" type="number" min="1" max="4" step="1" inputmode="numeric" />
      </div>
      <p v-if="resultText" class="harvest-result" role="status">{{ resultText }}</p>
      <div v-if="outcome && !outcome.ok && outcome.exposed" class="harvest-exposure">
        <div v-if="askingExposure && diceSaves" class="field">
          <label for="harvest-exposed-saves">Rounds of saves ({{ diceSaves }})</label>
          <input id="harvest-exposed-saves" v-model="exposedSaves" type="number" min="1" max="100" step="1" inputmode="numeric" />
        </div>
        <div v-if="askingExposure && method !== 'living'" class="field">
          <label for="harvest-exposed">Doses (1d3)</label>
          <input id="harvest-exposed" v-model="exposedDoses" type="number" min="1" max="3" step="1" inputmode="numeric" />
        </div>
        <button type="button" class="button button-secondary" @click="exposed">{{ askingExposure ? 'Add the affliction' : 'I was exposed' }}</button>
      </div>
      <div class="actions">
        <button type="button" class="button button-secondary" @click="dialog?.close()">Cancel</button>
        <button type="submit" class="button button-primary" :disabled="!ready">{{ outcome?.ok ? `Add ${outcome.doses} ${outcome.doses === 1 ? 'dose' : 'doses'}` : 'Add doses' }}</button>
      </div>
    </form>
  </dialog>
</template>
