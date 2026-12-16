<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
import { abilityNames, abilities, customStatNames, customStats, type CustomModifier, type Reminder } from '../engine/character';
import { searchEffects } from '../engine/effect-search';
import {
  addCustom, addOngoing, applyDamage, applyHeal, applyNonlethal, applyTemp, damageAmountPattern, hpState, hpStateNames, removeCustom,
  removeOngoing, removeReminder, setAmount, setRounds, toggleEffect,
} from '../engine/session';
import type { AbilityId, BonusType } from '../catalog/types';
import { addAbilityLoss, clearAbilityLoss, lowerAbilityLoss } from '../engine/afflictions';
import ExplainNumber from './ExplainNumber.vue';
import EncounterRow from './EncounterRow.vue';
import SheetDialog from './SheetDialog.vue';
import { saveNames, useTable, type TableProps } from './useTable';
import { useTableUndo } from './useTableUndo';

const props = defineProps<TableProps>();
const { state, commit, maxHp, conScore, customText } = useTable(props);
const { apply } = useTableUndo(props);
const tracked = computed(() => props.choices.trackTurns !== false);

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

const pickerEffects = computed(() => props.catalog.conditions.filter(({ id, itemOnly }) =>
  !itemOnly || state.value.effects.includes(id)));
const conditions = computed(() => pickerEffects.value.filter(({ category }) => category === 'condition'));
const buffs = computed(() => pickerEffects.value.filter(({ category }) => category === 'buff'));
const roundsLeft = (key: string) => tracked.value ? state.value.rounds?.[key] : undefined;
const chips = computed(() => state.value.effects.flatMap((id) => {
  const entry = props.catalog.conditions.find((condition) => condition.id === id);
  if (!entry) return [];
  const amount = entry.perTurn ? state.value.amounts?.[id] ?? 1 : undefined;
  return [{ id, name: amount === undefined ? entry.name : `${entry.name} ${amount}`, plain: entry.name, buff: entry.category === 'buff', rounds: roundsLeft(id) }];
}));
const customChips = computed(() => state.value.custom.map((modifier) => ({ modifier, rounds: roundsLeft(`custom:${modifier.id}`) })));
const ongoingChips = computed(() => (state.value.ongoing ?? []).map((entry) => ({ entry, rounds: roundsLeft(`ongoing:${entry.id}`) })));
const reminders = computed(() => tracked.value ? state.value.reminders ?? [] : []);
const roundsText = (rounds: number) => `${rounds} ${rounds === 1 ? 'round' : 'rounds'} left`;

function endEffect(id: string, name: string) {
  commit(toggleEffect(props.catalog, state.value, id), `${name} ended`);
}
function endCustom(modifier: CustomModifier) {
  commit(removeCustom(state.value, modifier.id), `${modifier.label} ended`);
}
function endOngoing(id: string, label: string) {
  commit(removeOngoing(state.value, id), `${label} ended`);
}

// Adjust sheet
const adjustOpen = ref(false);
const amount = ref<number | string>(5);
const amountError = ref('');
/** Set when the sheet opens from a reminder: only damage from that source applies. */
const from = ref<Reminder>();
function openAdjust(reminder?: Reminder) {
  amount.value = 5;
  amountError.value = '';
  from.value = reminder;
  adjustOpen.value = true;
}
function closeAdjust() {
  adjustOpen.value = false;
  from.value = undefined;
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
  const bleeding = kind === 'heal' && state.value.effects.includes('bleed');
  const source = from.value;
  const message = { damage: source ? `Took ${value} damage from ${source.label}` : `Took ${value} damage`, nonlethal: `Took ${value} nonlethal damage`,
    heal: `Healed ${value}${bleeding ? ' · Bleed stopped' : ''}`, temp: `${value} temporary HP` }[kind];
  closeAdjust();
  apply({ session: source ? removeReminder(next, source.id) : next }, message);
}

// Effects sheet
const effectsOpen = ref(false);
const query = ref('');
const label = ref('Custom modifier');
const target = ref('skill:all');
const bonus = ref<number | string>(2);
const bonusType = ref<BonusType>('untyped');
const customRounds = ref<number | string>('');
const customError = ref('');
const ongoingLabel = ref('Ongoing damage');
const ongoingAmount = ref('');
const ongoingRounds = ref<number | string>('');
const ongoingError = ref('');
const shownConditions = computed(() => searchEffects(conditions.value, query.value));
const shownBuffs = computed(() => searchEffects(buffs.value, query.value));
const noMatch = computed(() => query.value.trim() !== '' && !shownConditions.value.length && !shownBuffs.value.length);
function closeEffects() {
  effectsOpen.value = false;
  query.value = '';
}
const wholeRounds = (value: number | string) => {
  const text = String(value).trim();
  if (!text) return null;
  const number = Number(text);
  return Number.isSafeInteger(number) && number >= 1 ? number : undefined;
};
function setEffectRounds(key: string, event: Event) {
  const value = wholeRounds((event.target as HTMLInputElement).value);
  if (value !== undefined) commit(setRounds(state.value, key, value));
}
function setBleed(id: string, event: Event) {
  const number = Number((event.target as HTMLInputElement).value);
  commit(setAmount(state.value, id, number));
}
async function addFromSearch() {
  label.value = query.value.trim().slice(0, 40);
  await nextTick();
  const field = document.getElementById('custom-label') as HTMLInputElement | null;
  field?.scrollIntoView({ block: 'center' });
  field?.focus();
}
const bonusTypes: BonusType[] = ['untyped', 'alchemical', 'circumstance', 'competence', 'enhancement', 'insight', 'luck', 'morale', 'resistance', 'sacred', 'profane'];
function openEffects() {
  customError.value = '';
  ongoingError.value = '';
  effectsOpen.value = true;
}
function addModifier() {
  const text = label.value.trim() || 'Custom modifier';
  const value = Number(bonus.value);
  const rounds = tracked.value ? wholeRounds(customRounds.value) : null;
  if (text.length > 40) customError.value = 'Use 40 characters or fewer for what it\'s from.';
  else if (!Number.isInteger(value) || value === 0 || value < -20 || value > 20) customError.value = 'Enter a bonus from -20 to 20, not 0.';
  else if (rounds === undefined) customError.value = 'Enter a whole number of rounds, 1 or more, or leave it empty.';
  else {
    const [kind, id] = target.value.split(':') as ['skill' | 'save' | 'ability' | 'stat', string];
    const modifier: CustomModifier = {
      id: crypto.randomUUID(), label: text, value, bonusType: bonusType.value,
      target: kind === 'skill' ? { kind, skill: id } : kind === 'save' ? { kind, save: id as 'fort' | 'ref' | 'will' | 'saves' }
        : kind === 'stat' ? { kind, stat: id as typeof customStats[number] } : { kind, ability: id as typeof abilities[number] },
    };
    customError.value = '';
    commit(setRounds(addCustom(state.value, modifier), `custom:${modifier.id}`, rounds), `Added ${text}`);
    label.value = 'Custom modifier';
    bonus.value = 2;
    customRounds.value = '';
  }
}
function addOngoingDamage() {
  const text = ongoingLabel.value.trim();
  const amountText = ongoingAmount.value.trim();
  const rounds = wholeRounds(ongoingRounds.value);
  if (text.length < 1 || text.length > 40) ongoingError.value = 'Use 1 to 40 characters for what it\'s from.';
  else if (!damageAmountPattern.test(amountText) || amountText === '0') ongoingError.value = 'Enter a whole number like 3, or dice like 2d4 or 1d6+1.';
  else if (rounds === undefined) ongoingError.value = 'Enter a whole number of rounds, 1 or more, or leave it empty.';
  else {
    ongoingError.value = '';
    commit(addOngoing(state.value, text, amountText, rounds ?? undefined), `Added ${text} ${amountText}`);
    ongoingLabel.value = 'Ongoing damage';
    ongoingAmount.value = '';
    ongoingRounds.value = '';
  }
}
// Ability damage and drain
const shortNames: Record<AbilityId, string> = { str: 'Str', dex: 'Dex', con: 'Con', int: 'Int', wis: 'Wis', cha: 'Cha' };
const losses = computed(() => (['damage', 'drain'] as const).flatMap((kind) =>
  abilities.flatMap((ability) => {
    const value = (kind === 'drain' ? state.value.abilityDrain : state.value.abilityDamage)?.[ability];
    if (!value) return [];
    const score = props.result.currentAbilities[ability].score;
    const warning = kind === 'damage' && score !== null && value >= score
      ? `${shortNames[ability]} damage equals your ${abilityNames[ability]}: ${ability === 'con' ? 'you die' : 'you fall unconscious'}.` : undefined;
    return [{ key: `${kind}-${ability}`, ability, drain: kind === 'drain', label: `${shortNames[ability]} ${kind} ${value}`, warning }];
  })));
function lowerLoss(ability: AbilityId, drain: boolean, label: string) {
  apply({ session: lowerAbilityLoss(state.value, ability, drain, 1) }, `${label}: 1 point removed`);
}
function clearLoss(ability: AbilityId, drain: boolean, label: string) {
  apply({ session: clearAbilityLoss(state.value, ability, drain) }, `${label} removed`);
}
const lossAbility = ref<AbilityId>('str');
const lossKind = ref<'damage' | 'drain'>('damage');
const lossAmount = ref<number | string>(1);
const lossError = ref('');
function addLoss() {
  const value = Number(lossAmount.value);
  if (!Number.isInteger(value) || value < 1 || value > 20) {
    lossError.value = 'Enter a whole number from 1 to 20.';
    return;
  }
  lossError.value = '';
  apply({ session: addAbilityLoss(state.value, lossAbility.value, value, lossKind.value === 'drain') },
    `${value} ${shortNames[lossAbility.value]} ${lossKind.value}`);
  lossAmount.value = 1;
}

const tagClass = computed(() => tag.value === 'dead' || tag.value === 'dying' ? 'danger' : 'warn');
</script>

<template>
  <section class="table-panel table-status" aria-labelledby="status-heading">
    <div class="status-line">
      <h2 id="status-heading" class="visually-hidden">Status</h2>
      <p class="hp-line">
        <span class="hp-label">HP</span>
        <strong class="hp-value" role="group" aria-label="Hit points">{{ current ?? '—' }} / <ExplainNumber k="hp" label="Maximum hit points" :none="maxHp === null">{{ maxHp ?? '—' }}</ExplainNumber></strong>
        <span v-if="state.nonlethal" class="hp-extra nonlethal">Nonlethal {{ state.nonlethal }}</span>
        <span v-if="state.temp" class="hp-extra temp">Temp {{ state.temp }}</span>
        <span v-if="tag" class="state-tag" :class="tagClass">{{ hpStateNames[tag] }}</span>
      </p>
      <button type="button" class="button button-secondary" :disabled="maxHp === null" @click="openAdjust()">Adjust</button>
    </div>
    <div class="hp-bar" role="img" :aria-label="`${current ?? 0} of ${maxHp ?? 0} hit points`">
      <span class="bar-good" :style="{ inlineSize: bar.good }" /><span class="bar-nl" :style="{ inlineSize: bar.nonlethal }" /><span class="bar-temp" :style="{ inlineSize: bar.temp }" />
    </div>
    <EncounterRow v-if="tracked" v-bind="props" />
    <ul v-if="reminders.length" class="reminder-list" aria-label="Damage due">
      <li v-for="reminder in reminders" :key="reminder.id" class="reminder">
        <span>{{ reminder.label }}: roll {{ reminder.amount }} damage</span>
        <button type="button" class="button button-secondary" @click="openAdjust(reminder)">Take damage</button>
        <button type="button" class="button button-quiet reminder-dismiss" :aria-label="`Dismiss ${reminder.label}`"
          @click="commit(removeReminder(state, reminder.id))">×</button>
      </li>
    </ul>
    <ul class="chip-row" aria-label="Active effects">
      <li v-for="chip in chips" :key="chip.id">
        <button type="button" class="chip" :class="chip.buff ? 'chip-buff' : 'chip-condition'"
          :aria-label="chip.rounds ? `Remove ${chip.name}, ${roundsText(chip.rounds)}` : `${chip.name}. End it`"
          @click="endEffect(chip.id, chip.plain)">{{ chip.name }}<template v-if="chip.rounds"><span class="chip-divider" aria-hidden="true" /><span class="chip-rounds">{{ chip.rounds }}</span></template></button>
      </li>
      <li v-for="{ modifier, rounds } in customChips" :key="modifier.id">
        <button type="button" class="chip chip-custom" :title="modifier.label"
          :aria-label="`${modifier.label}, ${customText(modifier)}${rounds ? `, ${roundsText(rounds)}` : ''}. End it`"
          @click="endCustom(modifier)">{{ customText(modifier) }}<template v-if="rounds"><span class="chip-divider" aria-hidden="true" /><span class="chip-rounds">{{ rounds }}</span></template></button>
      </li>
      <li v-for="{ entry, rounds } in ongoingChips" :key="entry.id">
        <button type="button" class="chip chip-ongoing" :aria-label="`Remove ${entry.label} ${entry.amount}${rounds ? `, ${roundsText(rounds)}` : ''}`"
          @click="endOngoing(entry.id, entry.label)">{{ entry.label }} {{ entry.amount }}<template v-if="rounds"><span class="chip-divider" aria-hidden="true" /><span class="chip-rounds">{{ rounds }}</span></template></button>
      </li>
      <li><button type="button" class="chip chip-add" @click="openEffects">+ Condition or buff</button></li>
    </ul>
    <div v-if="losses.length" class="ability-losses">
      <ul class="loss-list" aria-label="Ability damage and drain">
        <li v-for="loss in losses" :key="loss.key" class="loss-row">
          <span class="chip chip-condition loss-chip">{{ loss.label }}</span>
          <button type="button" class="button button-secondary loss-button" :aria-label="`Lower ${loss.label} by 1`" @click="lowerLoss(loss.ability, loss.drain, loss.label)">−1</button>
          <button type="button" class="button button-secondary loss-button" :aria-label="`Remove ${loss.label}`" @click="clearLoss(loss.ability, loss.drain, loss.label)">Remove</button>
          <p v-if="loss.warning" class="error loss-warning" role="alert">{{ loss.warning }}</p>
        </li>
      </ul>
      <p class="section-note">Lesser restoration removes 1d4 damage from one ability. Restoration removes all damage, and all drain from one ability.</p>
    </div>
  </section>

  <SheetDialog v-if="adjustOpen" :title="from ? `Damage from ${from.label}` : 'Adjust hit points'" label-id="adjust-title" @close="closeAdjust">
    <form class="sheet-form" @submit.prevent>
      <div class="field">
        <label for="adjust-amount">Amount</label>
        <input id="adjust-amount" v-model="amount" data-autofocus type="number" inputmode="numeric" min="1" step="1"
          :aria-invalid="amountError ? true : undefined" :aria-describedby="amountError ? 'adjust-error' : undefined" />
        <p v-if="amountError" id="adjust-error" class="error">{{ amountError }}</p>
      </div>
      <div v-if="from" class="adjust-buttons">
        <button type="button" class="button button-primary" @click="adjust('damage')">Take damage</button>
      </div>
      <div v-else class="adjust-buttons">
        <button type="button" class="button button-secondary" @click="adjust('damage')">Damage</button>
        <button type="button" class="button button-secondary" @click="adjust('nonlethal')">Nonlethal</button>
        <button type="button" class="button button-primary" @click="adjust('heal')">Heal</button>
        <button type="button" class="button button-secondary" @click="adjust('temp')">Temp HP</button>
      </div>
      <p v-if="!from" class="section-note">Temporary HP absorb damage first and don't stack: you keep the higher amount.</p>
    </form>
  </SheetDialog>

  <SheetDialog v-if="effectsOpen" title="Conditions and buffs" label-id="effects-title" @close="closeEffects">
    <div class="sheet-form">
      <div class="field">
        <label for="effects-search">Search</label>
        <input id="effects-search" v-model="query" type="search" data-autofocus autocomplete="off" placeholder="Name or effect, like “AC” or “bleed”" />
      </div>
      <p v-if="tracked && !noMatch" class="section-note">Add rounds to count an effect down each time you start your turn. Leave it empty to keep it until you remove it.</p>
      <div v-if="noMatch" class="no-match">
        <p>Nothing matches “{{ query.trim() }}”.</p>
        <button type="button" class="button button-secondary" @click="addFromSearch">Add “{{ query.trim() }}” as a custom modifier</button>
      </div>
      <template v-for="group in [{ id: 'conditions', title: 'Conditions', list: shownConditions }, { id: 'buffs', title: 'Buffs', list: shownBuffs }]" :key="group.id">
        <fieldset v-if="group.list.length" class="effect-group">
          <legend>{{ group.title }}</legend>
          <div v-for="entry in group.list" :key="entry.id" class="effect-item">
            <label class="effect-row">
              <input type="checkbox" :checked="state.effects.includes(entry.id)" @change="commit(toggleEffect(catalog, state, entry.id))" />
              <span><strong>{{ entry.name }}</strong><small>{{ entry.summary }}</small></span>
            </label>
            <div v-if="state.effects.includes(entry.id) && (tracked || entry.perTurn)" class="effect-extra">
              <label v-if="entry.perTurn" class="inline-field">Damage each turn
                <input type="number" inputmode="numeric" min="1" step="1" :value="state.amounts?.[entry.id] ?? 1" @change="setBleed(entry.id, $event)" /></label>
              <label v-if="tracked" class="inline-field">Rounds
                <input type="number" inputmode="numeric" min="1" step="1" placeholder="Until removed" :aria-label="`Rounds for ${entry.name}`"
                  :value="state.rounds?.[entry.id] ?? ''" @change="setEffectRounds(entry.id, $event)" /></label>
            </div>
          </div>
        </fieldset>
      </template>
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
            <option v-for="stat in customStats" :key="stat" :value="`stat:${stat}`">{{ customStatNames[stat] }}</option>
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
        <div v-if="tracked" class="field">
          <label for="custom-rounds">Rounds</label>
          <input id="custom-rounds" v-model="customRounds" type="number" inputmode="numeric" min="1" step="1" placeholder="Until removed" />
        </div>
        <p v-if="customError" class="error" role="alert">{{ customError }}</p>
        <button type="submit" class="button button-primary">Add modifier</button>
      </form>
      <form class="custom-form" @submit.prevent="addLoss">
        <h3>Ability damage or drain</h3>
        <div class="detail-grid">
          <div class="field">
            <label for="loss-ability">Ability</label>
            <select id="loss-ability" v-model="lossAbility"><option v-for="ability in abilities" :key="ability" :value="ability">{{ abilityNames[ability] }}</option></select>
          </div>
          <div class="field">
            <label for="loss-kind">Kind</label>
            <select id="loss-kind" v-model="lossKind"><option value="damage">Damage</option><option value="drain">Drain</option></select>
          </div>
        </div>
        <div class="field">
          <label for="loss-amount">Amount</label>
          <input id="loss-amount" v-model="lossAmount" type="number" inputmode="numeric" min="1" max="20" step="1" />
        </div>
        <p v-if="lossError" class="error" role="alert">{{ lossError }}</p>
        <button type="submit" class="button button-primary">Add ability damage or drain</button>
      </form>
      <form v-if="tracked" class="custom-form" @submit.prevent="addOngoingDamage">
        <h3>Ongoing damage</h3>
        <div class="field">
          <label for="ongoing-label">What it's from</label>
          <input id="ongoing-label" v-model="ongoingLabel" type="text" maxlength="40" autocomplete="off" />
        </div>
        <div class="detail-grid">
          <div class="field">
            <label for="ongoing-amount">Each turn</label>
            <input id="ongoing-amount" v-model="ongoingAmount" type="text" autocomplete="off" placeholder="3 or 2d4 or 1d6+1" />
          </div>
          <div class="field">
            <label for="ongoing-rounds">Rounds</label>
            <input id="ongoing-rounds" v-model="ongoingRounds" type="number" inputmode="numeric" min="1" step="1" placeholder="Until removed" />
          </div>
        </div>
        <p v-if="ongoingError" class="error" role="alert">{{ ongoingError }}</p>
        <button type="submit" class="button button-primary">Add ongoing damage</button>
      </form>
    </div>
  </SheetDialog>
</template>
