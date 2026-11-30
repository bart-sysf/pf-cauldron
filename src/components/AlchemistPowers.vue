<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { emptySession, type MutagenDose } from '../engine/character';
import { bombRow, changeAlchemist, feralMutagenAttacks, mutagenEffects, mutagenTier, type AlchemistAction } from '../engine/alchemist';
import type { TableProps } from './useTable';
import { useTableUndo } from './useTableUndo';

const props = defineProps<TableProps>();
const { apply } = useTableUndo(props);
const state = computed(() => props.choices.session ?? emptySession());
const features = computed(() => props.result.progression.ownedFeatureIds);
const available = computed(() => features.value.has('alchemist-bomb'));
const mode = ref('fire');
const modifiers = ref<string[]>([]);
const pointBlank = ref(false);
watch(mode, (value) => { if (value === 'dispelling-bomb') modifiers.value = modifiers.value.filter((id) => id === 'delayed-bomb'); });
const selection = computed(() => ({ mode: mode.value, modifiers: modifiers.value, pointBlank: pointBlank.value }));
const bomb = computed(() => bombRow(props.result, state.value, selection.value));
const tier = computed(() => mutagenTier(features.value));
const scoreCount = computed(() => ({ base: 1, greater: 2, grand: 3, true: 3 })[tier.value]);
const scores = ref<MutagenDose['scores']>(['str', 'dex', 'con']);
const confirmed = ref(false);
const minutes = ref(1);
const error = ref('');
const locked = computed(() => props.session.status === 'conflict');
const effective = computed(() => mutagenEffects(state.value, features.value).length > 0);
const naturalAttacks = computed(() => feralMutagenAttacks(props.result, state.value));
const discoveries = computed(() => props.result.features.filter(({ id }) => /^alchemist-(?:grand-)?discovery-/.test(id)));
const name = (id: string) => props.catalog.features.find((row) => row.id === `alchemist-discovery-${id}`)?.name ?? 'Fire bomb';
function change(action: AlchemistAction, message: string) {
  if (locked.value) return;
  const next = changeAlchemist(props.result, state.value, action);
  error.value = next.ok ? '' : next.message;
  if (next.ok) apply({ session: next.session }, message);
}
</script>

<template>
  <section v-if="available || state.alchemist" class="table-panel" aria-label="Alchemist powers">
    <h2>Alchemist powers</h2>
    <p v-if="error" role="alert">{{ error }}</p>
    <p v-if="!available">Alchemist actions and effects are suspended. Enable APG to recover stored choices and doses.</p>
    <template v-if="available">
      <h3>Bombs · {{ bomb.remaining }} / {{ bomb.maximum }}</h3>
      <label class="field">Bomb mode
        <select v-model="mode"><option v-for="id in bomb.modes" :key="id" :value="id">{{ name(id) }}</option></select>
      </label>
      <fieldset v-if="bomb.modifiers.length"><legend>Bomb modifiers</legend>
        <label v-for="id in bomb.modifiers.filter((id) => mode !== 'dispelling-bomb' || id === 'delayed-bomb')" :key="id" class="check-row"><input v-model="modifiers" type="checkbox" :value="id" />{{ name(id) }}</label>
      </fieldset>
      <label v-if="state.options?.['point-blank-shot']" class="check-row"><input v-model="pointBlank" type="checkbox" />Target is within 30 ft.</label>
      <p>Standard action, provokes · ranged touch {{ bomb.attack >= 0 ? '+' : '' }}{{ bomb.attack }} · {{ bomb.range }} ft. increment</p>
      <p v-if="!bomb.dispelling">{{ bomb.dice }}d{{ bomb.sides }} {{ bomb.directBonus >= 0 ? '+' : '−' }} {{ Math.abs(bomb.directBonus) }} {{ bomb.element }} · {{ bomb.splash }} splash in {{ bomb.radius }} ft. · Reflex DC {{ bomb.dc }} half</p>
      <p v-if="!bomb.dispelling" class="section-note">Critical: multiply the base 1d{{ bomb.sides }} and flat damage; the other {{ Math.max(0, bomb.dice - 1) }} dice are outside the multiplier. Apply other situational modifiers at the table.</p>
      <p v-for="reminder in bomb.reminders" :key="reminder" class="section-note">{{ reminder }}</p>
      <button type="button" class="button button-secondary" :disabled="locked || !bomb.remaining || Boolean(bomb.invalid)" @click="change({ kind: 'throw', selection }, 'Recorded bomb throw')">Record throw</button>
      <p v-if="bomb.invalid">{{ bomb.invalid }}</p>
    </template>
    <h3>Mutagen</h3>
    <p v-if="state.alchemist?.dose">Stored {{ state.alchemist.dose.tier }} dose: {{ state.alchemist.dose.scores.join(', ') }}
      <button type="button" class="button button-secondary" :disabled="locked || !available" @click="change({ kind: 'drink' }, 'Drank mutagen')">Drink mutagen</button>
    </p>
    <template v-if="state.alchemist?.active">
      <p>{{ state.alchemist.active.tier }} mutagen · {{ state.alchemist.active.scores.join(', ') }} · {{ state.alchemist.active.roundsLeft }} rounds ({{ state.alchemist.active.roundsLeft / 10 }} minutes) remaining{{ effective ? '' : ' · suspended: restore the class or tier discovery' }}</p>
      <p v-if="effective">Natural armor +{{ ({ base: 2, greater: 4, grand: 6, true: 8 })[state.alchemist.active.tier] }}; alchemical physical bonuses {{ ({ base: '+4', greater: '+6/+4', grand: '+8/+6/+4', true: '+8/+8/+8' })[state.alchemist.active.tier] }} in selected order. Each Str, Dex or Con selection imposes −2 Int, Wis or Cha respectively.</p>
      <template v-if="naturalAttacks.length"><p>Feral Mutagen · +2 competence to Intimidate. These are primary natural attacks; resolve mixing them with weapon attacks at the table.</p><p v-for="attack in naturalAttacks" :key="attack.name">{{ attack.text }}</p></template>
      <button type="button" class="button button-secondary" :disabled="locked" @click="change({ kind: 'dismiss' }, 'Dismissed mutagen')">Dismiss mutagen</button>
      <label class="field">In-game minutes<input v-model.number="minutes" type="number" min="1" max="1200" step="1" /></label>
      <button type="button" class="button button-secondary" :disabled="locked" @click="change({ kind: 'advance', minutes }, 'Advanced mutagen time')">Advance mutagen time</button>
    </template>
    <fieldset v-if="available"><legend>Brew {{ tier }} mutagen</legend>
      <label v-for="index in scoreCount" :key="index" class="field">Physical score {{ index }} (bonus order)
        <select v-model="scores[index - 1]"><option value="str">Strength</option><option value="dex">Dexterity</option><option value="con">Constitution</option></select>
      </label>
      <label class="check-row"><input v-model="confirmed" type="checkbox" />I spent one hour brewing.</label>
      <button type="button" class="button button-secondary" :disabled="locked || !confirmed" @click="change({ kind: 'brew', scores: scores.slice(0, scoreCount), confirmed }, 'Recorded brewed mutagen')">Record brewed dose</button>
    </fieldset>
    <details v-for="row in discoveries" :key="row.id"><summary>{{ row.name }}</summary><p>{{ row.summary }}</p></details>
  </section>
</template>
