<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import { gunslingerView, recoveryRules, resolveGunslinger, type GunslingerAction } from '../engine/gunslinger';
import type { CombatProps } from './useCombat';
import { ids } from './useInventory';
import { useTableUndo } from './useTableUndo';

const props = defineProps<CombatProps>();
const { apply } = useTableUndo(props);
const view = computed(() => gunslingerView(props.catalog, props.choices, props.combat));
type Deed = NonNullable<ReturnType<typeof gunslingerView>>['deeds'][number];
type Action = Deed['actions'][number];
const selections = reactive<Record<string, string>>({});
const selectionKey = (option: Action) => JSON.stringify(option.action);
function selected(deed: Deed) {
  const ordinary = deed.actions.filter(({ action }) => !action.signature);
  return ordinary.find((option) => selectionKey(option) === selections[deed.id]) ?? ordinary[0];
}
function signature(deed: Deed, option: Action) {
  const key = JSON.stringify({ ...option.action, signature: true });
  return deed.actions.find((option) => selectionKey(option) === key);
}

const event = ref<'critical' | 'killing-blow'>('critical');
const eligible = ref(false);
const inCombat = ref(false);
const elapsed = ref<number | ''>(1);
const error = ref('');
const locked = computed(() => props.session.status === 'conflict');
const needsCombatConfirmation = computed(() => props.choices.trackTurns === false && !props.choices.session?.encounter);
const label = (deed: Deed, option: Action) => deed.id === 'utility-shot' ? 'Stop own bleeding'
  : deed.id === 'quick-clear' ? 'Quick Clear'
    : deed.id === 'secret-stash' ? 'Retrieve ammunition'
      : deed.actions.filter(({ action }) => !action.signature).length > 1 ? 'Record action' : option.label;
const costText = (option: Action) => option.cost === undefined ? '' : ` · ${option.cost} grit`;

function run(action: GunslingerAction) {
  error.value = '';
  const outcome = resolveGunslinger(props.catalog, props.choices, props.combat,
    action.deedId === 'secret-stash' ? { ...action, inCombat: inCombat.value } : action, ids());
  if (!outcome.ok) {
    error.value = outcome.message;
    return;
  }
  apply({ session: outcome.choices.session, ...(outcome.choices.inventory !== props.choices.inventory ? { inventory: outcome.choices.inventory } : {}) }, outcome.message);
  if (action.deedId === 'recover') eligible.value = false;
  if (action.deedId === 'secret-stash') inCombat.value = false;
}
</script>

<template>
  <section v-if="view" class="table-panel" aria-labelledby="grit-heading">
    <div class="panel-heading">
      <h2 id="grit-heading" tabindex="-1">Grit and deeds</h2>
      <span aria-live="polite" class="grit-balance">{{ view.points }} of {{ view.maximum }} grit</span>
    </div>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <form class="grit-controls" @submit.prevent="run({ deedId: 'recover', event, eligible })">
      <p class="section-note">{{ recoveryRules }}</p>
      <div class="field">
        <label for="grit-recovery">Recovery event</label>
        <select id="grit-recovery" v-model="event" @change="eligible = false">
          <option value="critical">Confirmed firearm critical hit</option>
          <option value="killing-blow">Qualifying firearm killing blow</option>
        </select>
      </div>
      <label class="check-row"><input v-model="eligible" type="checkbox" /> This attack qualifies</label>
      <div class="equipment-actions">
        <button type="submit" class="button button-primary" :disabled="locked || !eligible || view.points >= view.maximum">Regain 1 grit</button>
      </div>
    </form>

    <div v-if="view.signature" class="grit-controls">
      <p class="section-note">Signature Deed {{ view.signatureUsed ? 'used this round' : 'available this round' }}.</p>
      <div v-if="choices.trackTurns === false" class="equipment-actions">
        <button type="button" class="button button-secondary" :disabled="locked" @click="run({ deedId: 'new-round' })">New round</button>
      </div>
    </div>

    <form v-if="view.noNameRounds" class="grit-controls" @submit.prevent="run({ deedId: 'no-name-time', rounds: Number(elapsed) })">
      <p class="section-note">No Name · +10 Disguise · {{ view.noNameRounds }} rounds left</p>
      <div class="field">
        <label for="no-name-elapsed">Elapsed rounds outside combat</label>
        <input id="no-name-elapsed" v-model.number="elapsed" type="number" min="1" step="1" required />
      </div>
      <div class="equipment-actions">
        <button type="submit" class="button button-secondary" :disabled="locked">Advance duration</button>
        <button type="button" class="button button-secondary" :disabled="locked" @click="run({ deedId: 'no-name-time', rounds: 'end' })">End No Name</button>
      </div>
    </form>

    <details v-for="deed in view.deeds" :key="deed.id" class="grit-deed" :data-deed="deed.id">
      <summary>{{ deed.name }}</summary>
      <div class="grit-deed-body">
        <p class="section-note">{{ deed.summary }}</p>
        <p v-if="deed.reason" class="section-note">{{ deed.reason }}</p>
        <template v-for="option in [selected(deed)]" :key="deed.id">
          <template v-if="option">
            <div v-if="deed.actions.filter(({ action }) => !action.signature).length > 1" class="field">
              <label :for="`grit-action-${deed.id}`">Action for {{ deed.name }}</label>
              <select :id="`grit-action-${deed.id}`" :value="selectionKey(option)"
                @change="selections[deed.id] = ($event.target as HTMLSelectElement).value">
                <option v-for="possible in deed.actions.filter(({ action }) => !action.signature)" :key="selectionKey(possible)" :value="selectionKey(possible)">
                  {{ possible.label }}
                </option>
              </select>
            </div>
            <p v-if="option.detail && option.detail !== option.label" class="section-note">{{ option.detail }}</p>
            <p v-if="option.reason" class="section-note">{{ option.reason }}</p>
            <label v-if="deed.id === 'secret-stash' && needsCombatConfirmation" class="check-row">
              <input v-model="inCombat" type="checkbox" /> I am in combat
            </label>
            <div class="equipment-actions">
              <button type="button" class="button button-secondary"
                :disabled="locked || Boolean(option.reason) || (deed.id === 'secret-stash' && needsCombatConfirmation && !inCombat)"
                @click="run(option.action)">{{ label(deed, option) }}{{ costText(option) }}</button>
              <template v-for="discount in [signature(deed, option)]" :key="deed.id">
                <button v-if="discount" type="button" class="button button-secondary" :disabled="locked || Boolean(discount.reason)"
                  @click="run(discount.action)">Use Signature Deed{{ costText(discount) }}</button>
              </template>
            </div>
          </template>
        </template>
      </div>
    </details>
  </section>
</template>

<style scoped>
.grit-balance { white-space: nowrap; }
.grit-controls, .grit-deed { margin-block: 0.75rem; }
.grit-controls, .grit-deed-body { display: grid; gap: 0.5rem; min-width: 0; }
.grit-deed-body { margin-top: 0.5rem; }
.grit-deed { border-top: 1px solid var(--line); padding-block-start: 0.5rem; }
.grit-deed summary { cursor: pointer; font-weight: 600; }
.grit-controls :is(select, input[type='number']), .grit-deed select { width: 100%; min-width: 0; }
</style>
