<script setup lang="ts">
import { computed, ref } from 'vue';
import { abilityNames, abilities, type CustomModifier } from '../engine/character';
import {
  addCustom, applyDamage, applyHeal, applyNonlethal, applyTemp, hpState, hpStateNames, removeCustom, toggleEffect,
} from '../engine/session';
import type { BonusType } from '../catalog/types';
import SheetDialog from './SheetDialog.vue';
import { saveNames, useTable, type TableProps } from './useTable';

const props = defineProps<TableProps>();
const { state, commit, maxHp, conScore, customText } = useTable(props);

const current = computed(() => maxHp.value === null ? null : maxHp.value - state.value.damage);
const tag = computed(() => maxHp.value === null ? undefined : hpState(maxHp.value, state.value, conScore.value));
const bar = computed(() => {
  const max = maxHp.value;
  if (!max) return { good: 0, nonlethal: 0, temp: 0 };
  const now = Math.max(0, max - state.value.damage);
  const nonlethal = Math.min(state.value.nonlethal, now);
  const good = now - nonlethal;
  const temp = Math.min(state.value.temp, Math.max(0, max - now));
  const pct = (value: number) => `${Math.round(value / max * 1000) / 10}%`;
  return { good: pct(good), nonlethal: pct(nonlethal), temp: pct(Math.max(temp, state.value.temp ? 0.04 * max : 0)) };
});

const conditions = computed(() => props.catalog.conditions.filter(({ category }) => category === 'condition'));
const buffs = computed(() => props.catalog.conditions.filter(({ category }) => category === 'buff'));
const chips = computed(() => state.value.effects.flatMap((id) => {
  const entry = props.catalog.conditions.find((condition) => condition.id === id);
  return entry ? [{ id, name: entry.name, buff: entry.category === 'buff' }] : [];
}));

function endEffect(id: string, name: string) {
  commit(toggleEffect(props.catalog, state.value, id), `${name} ended`);
}
function endCustom(modifier: CustomModifier) {
  commit(removeCustom(state.value, modifier.id), `${modifier.label} ended`);
}

// Adjust sheet
const adjustOpen = ref(false);
const amount = ref<number | string>(5);
const amountError = ref('');
function openAdjust() {
  amount.value = 5;
  amountError.value = '';
  adjustOpen.value = true;
}
function adjust(kind: 'damage' | 'nonlethal' | 'heal' | 'temp') {
  const value = Number(amount.value);
  if (!Number.isInteger(value) || value < 1) {
    amountError.value = 'Enter a whole number of 1 or more.';
    return;
  }
  const max = maxHp.value ?? 0;
  const next = kind === 'damage' ? applyDamage(state.value, value) : kind === 'nonlethal' ? applyNonlethal(state.value, value, max)
    : kind === 'heal' ? applyHeal(state.value, value) : applyTemp(state.value, value);
  const message = { damage: `Took ${value} damage`, nonlethal: `Took ${value} nonlethal damage`, heal: `Healed ${value}`, temp: `${value} temporary HP` }[kind];
  adjustOpen.value = false;
  commit(next, message);
}

// Effects sheet
const effectsOpen = ref(false);
const label = ref('Custom modifier');
const target = ref('skill:all');
const bonus = ref<number | string>(2);
const bonusType = ref<BonusType>('untyped');
const customError = ref('');
const bonusTypes: BonusType[] = ['untyped', 'circumstance', 'competence', 'enhancement', 'insight', 'luck', 'morale', 'resistance', 'sacred', 'profane'];
function openEffects() {
  customError.value = '';
  effectsOpen.value = true;
}
function addModifier() {
  const text = label.value.trim() || 'Custom modifier';
  const value = Number(bonus.value);
  if (text.length > 40) customError.value = 'Use 40 characters or fewer for what it\'s from.';
  else if (!Number.isInteger(value) || value === 0 || value < -20 || value > 20) customError.value = 'Enter a bonus from −20 to 20, not 0.';
  else {
    const [kind, id] = target.value.split(':') as ['skill' | 'save' | 'ability', string];
    const modifier: CustomModifier = {
      id: crypto.randomUUID(), label: text, value, bonusType: bonusType.value,
      target: kind === 'skill' ? { kind, skill: id } : kind === 'save' ? { kind, save: id as 'fort' | 'ref' | 'will' | 'saves' }
        : { kind, ability: id as typeof abilities[number] },
    };
    customError.value = '';
    commit(addCustom(state.value, modifier), `Added ${text}`);
    label.value = 'Custom modifier';
    bonus.value = 2;
    return;
  }
}
const tagClass = computed(() => tag.value === 'dead' || tag.value === 'dying' ? 'danger' : 'warn');
</script>

<template>
  <section class="table-panel table-status" aria-labelledby="status-heading">
    <div class="status-line">
      <h2 id="status-heading" class="visually-hidden">Status</h2>
      <p class="hp-line">
        <span class="hp-label">HP</span>
        <strong class="hp-value" aria-label="Hit points">{{ current ?? '—' }} / {{ maxHp ?? '—' }}</strong>
        <span v-if="state.nonlethal" class="hp-extra nonlethal">Nonlethal {{ state.nonlethal }}</span>
        <span v-if="state.temp" class="hp-extra temp">Temp {{ state.temp }}</span>
        <span v-if="tag" class="state-tag" :class="tagClass">{{ hpStateNames[tag] }}</span>
      </p>
      <button type="button" class="button button-secondary" :disabled="maxHp === null" @click="openAdjust">Adjust</button>
    </div>
    <div class="hp-bar" role="img" :aria-label="`${current ?? 0} of ${maxHp ?? 0} hit points`">
      <span class="bar-good" :style="{ inlineSize: bar.good }" /><span class="bar-nl" :style="{ inlineSize: bar.nonlethal }" /><span class="bar-temp" :style="{ inlineSize: bar.temp }" />
    </div>
    <ul class="chip-row" aria-label="Active effects">
      <li v-for="chip in chips" :key="chip.id">
        <button type="button" class="chip" :class="chip.buff ? 'chip-buff' : 'chip-condition'" :aria-label="`${chip.name}. End it`"
          @click="endEffect(chip.id, chip.name)">{{ chip.name }}</button>
      </li>
      <li v-for="modifier in state.custom" :key="modifier.id">
        <button type="button" class="chip chip-custom" :title="modifier.label" :aria-label="`${modifier.label}, ${customText(modifier)}. End it`"
          @click="endCustom(modifier)">{{ customText(modifier) }}</button>
      </li>
      <li><button type="button" class="chip chip-add" @click="openEffects">+ Condition or buff</button></li>
    </ul>
  </section>

  <SheetDialog v-if="adjustOpen" title="Adjust hit points" label-id="adjust-title" @close="adjustOpen = false">
    <form class="sheet-form" @submit.prevent>
      <div class="field">
        <label for="adjust-amount">Amount</label>
        <input id="adjust-amount" v-model="amount" data-autofocus type="number" inputmode="numeric" min="1" step="1"
          :aria-invalid="amountError ? true : undefined" :aria-describedby="amountError ? 'adjust-error' : undefined" />
        <p v-if="amountError" id="adjust-error" class="error">{{ amountError }}</p>
      </div>
      <div class="adjust-buttons">
        <button type="button" class="button button-secondary" @click="adjust('damage')">Damage</button>
        <button type="button" class="button button-secondary" @click="adjust('nonlethal')">Nonlethal</button>
        <button type="button" class="button button-primary" @click="adjust('heal')">Heal</button>
        <button type="button" class="button button-secondary" @click="adjust('temp')">Temp HP</button>
      </div>
      <p class="section-note">Temporary HP absorb damage first and don't stack: you keep the higher amount.</p>
    </form>
  </SheetDialog>

  <SheetDialog v-if="effectsOpen" title="Conditions and buffs" label-id="effects-title" @close="effectsOpen = false">
    <div class="sheet-form">
      <fieldset class="effect-group">
        <legend>Conditions</legend>
        <label v-for="entry in conditions" :key="entry.id" class="effect-row">
          <input type="checkbox" :checked="state.effects.includes(entry.id)" @change="commit(toggleEffect(catalog, state, entry.id))" />
          <span><strong>{{ entry.name }}</strong><small>{{ entry.summary }}</small></span>
        </label>
      </fieldset>
      <fieldset class="effect-group">
        <legend>Buffs</legend>
        <label v-for="entry in buffs" :key="entry.id" class="effect-row">
          <input type="checkbox" :checked="state.effects.includes(entry.id)" @change="commit(toggleEffect(catalog, state, entry.id))" />
          <span><strong>{{ entry.name }}</strong><small>{{ entry.summary }}</small></span>
        </label>
      </fieldset>
      <form class="custom-form" @submit.prevent="addModifier">
        <h3>Custom modifier</h3>
        <div class="field">
          <label for="custom-label">What it's from</label>
          <input id="custom-label" v-model="label" type="text" maxlength="40" autocomplete="off" />
        </div>
        <div class="field">
          <label for="custom-target">Applies to</label>
          <select id="custom-target" v-model="target">
            <option value="skill:all">All skills</option>
            <option v-for="skill in catalog.skills" :key="skill.id" :value="`skill:${skill.id}`">{{ skill.name }}</option>
            <option value="save:saves">All saves</option>
            <option v-for="save in (['fort', 'ref', 'will'] as const)" :key="save" :value="`save:${save}`">{{ saveNames[save] }}</option>
            <option v-for="ability in abilities" :key="ability" :value="`ability:${ability}`">{{ abilityNames[ability] }}</option>
          </select>
        </div>
        <div class="detail-grid">
          <div class="field">
            <label for="custom-bonus">Bonus</label>
            <input id="custom-bonus" v-model="bonus" type="number" inputmode="numeric" min="-20" max="20" step="1" />
          </div>
          <div class="field">
            <label for="custom-type">Bonus type</label>
            <select id="custom-type" v-model="bonusType"><option v-for="type in bonusTypes" :key="type" :value="type">{{ type[0]!.toUpperCase() + type.slice(1) }}</option></select>
          </div>
        </div>
        <p v-if="customError" class="error" role="alert">{{ customError }}</p>
        <button type="submit" class="button button-primary">Add modifier</button>
      </form>
    </div>
  </SheetDialog>
</template>
