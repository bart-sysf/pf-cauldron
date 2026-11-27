<script setup lang="ts">
import { computed, ref } from 'vue';
import { evaluateCompanion } from '../engine/companion';
import { applyCompanionDamage, applyCompanionHeal, applyCompanionNonlethal, companionHpState, companionStateNames } from '../engine/session';
import { characterHref } from '../engine/character-sections';
import { useTable, type TableProps } from './useTable';
import { useTableUndo } from './useTableUndo';

const props = defineProps<TableProps>();
const { state } = useTable(props);
const { apply } = useTableUndo(props);

const view = computed(() => evaluateCompanion(props.catalog, props.choices, props.result));
const hp = computed(() => state.value.companion);
const current = computed(() => view.value ? view.value.hp - (hp.value?.damage ?? 0) : 0);
const tag = computed(() => view.value ? companionHpState(view.value.hp, hp.value, view.value.abilities.con.score) : undefined);
const href = computed(() => characterHref({ mode: 'companion' }, props.session.id));

const amount = ref<number | string>(5);
const error = ref('');
function adjust(kind: 'damage' | 'nonlethal' | 'heal') {
  const companion = view.value;
  const value = Number(amount.value);
  if (!companion) return;
  if (!Number.isInteger(value) || value < 1 || value > 999) {
    error.value = 'Enter a whole number from 1 to 999.';
    return;
  }
  error.value = '';
  const next = kind === 'damage' ? applyCompanionDamage(hp.value, value)
    : kind === 'nonlethal' ? applyCompanionNonlethal(hp.value, value, companion.hp) : applyCompanionHeal(hp.value, value);
  const message = { damage: `${companion.name} takes ${value} damage`, nonlethal: `${companion.name} takes ${value} nonlethal damage`,
    heal: `${companion.name} heals ${value}` }[kind];
  const { companion: _old, ...rest } = state.value;
  apply({ session: next.damage || next.nonlethal ? { ...rest, companion: next } : rest }, message);
}
</script>

<template>
  <section v-if="view" class="table-panel table-companion" aria-labelledby="table-companion-heading">
    <div class="panel-heading">
      <div>
        <h2 id="table-companion-heading">{{ view.name }}</h2>
        <p class="section-note companion-card-sub">{{ view.species }} · {{ view.subLabel }}</p>
      </div>
      <a class="button button-secondary" :href="href">Open companion page</a>
    </div>
    <p class="hp-line">
      <strong class="hp-value" aria-label="Companion hit points">{{ current }} / {{ view.hp }} hp</strong>
      <span v-if="hp?.nonlethal" class="hp-extra nonlethal">{{ hp.nonlethal }} nonlethal</span>
      <span v-if="tag" class="state-tag" :class="tag === 'disabled' ? 'warn' : 'danger'">{{ companionStateNames[tag] }}</span>
    </p>
    <div class="companion-adjust">
      <div class="field companion-amount">
        <label class="visually-hidden" for="companion-amount">Companion hit point amount</label>
        <input id="companion-amount" v-model="amount" type="number" inputmode="numeric" min="1" max="999" step="1" :disabled="session.status === 'conflict'"
          :aria-invalid="error ? true : undefined" :aria-describedby="error ? 'companion-amount-error' : undefined" />
      </div>
      <button type="button" class="button button-secondary" :disabled="session.status === 'conflict'" @click="adjust('damage')">Damage</button>
      <button type="button" class="button button-secondary" :disabled="session.status === 'conflict'" @click="adjust('nonlethal')">Nonlethal</button>
      <button type="button" class="button button-primary" :disabled="session.status === 'conflict'" @click="adjust('heal')">Heal</button>
    </div>
    <p v-if="error" id="companion-amount-error" class="error" role="alert">{{ error }}</p>
    <ul class="companion-list companion-card-lines">
      <li>AC {{ view.ac }} · touch {{ view.touchAc }} · flat-footed {{ view.flatFootedAc }}</li>
      <li>Fort {{ view.saves.fort >= 0 ? '+' : '' }}{{ view.saves.fort }} · Ref {{ view.saves.ref >= 0 ? '+' : '' }}{{ view.saves.ref }} · Will {{ view.saves.will >= 0 ? '+' : '' }}{{ view.saves.will }}</li>
      <li>Init {{ view.initiative >= 0 ? '+' : '' }}{{ view.initiative }} · Speed {{ view.speed.land }} ft.</li>
      <li v-for="attack in view.attacks" :key="attack.text">{{ attack.text }}</li>
    </ul>
  </section>
</template>
