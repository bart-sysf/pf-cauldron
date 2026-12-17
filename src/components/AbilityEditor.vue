<script setup lang="ts">
import SearchableSelect from './SearchableSelect.vue';
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome';
import { icons } from '../icons';
import { nextTick, ref, toRaw } from 'vue';
import type { AbilityId } from '../catalog/types';
import {
  assignRoll, generateRolls, pointBuyCosts, requiresAbilityMethodConfirmation, resetPointBuy,
  setPointBuyBudget, setPointBuyScore, switchAbilityMethod, type AbilityMethod, type PointBuyBudget,
} from '../engine/ability-generation';
import { coreCatalog } from '../catalog/core';
import { abilities, abilityNames, type CharacterChoices, type evaluateCharacter } from '../engine/character';

const choices = defineModel<CharacterChoices>({ required: true });
const { result } = defineProps<{ result: ReturnType<typeof evaluateCharacter> }>();
const presets: { points: PointBuyBudget; name: string }[] = [
  { points: 10, name: 'Low Fantasy' }, { points: 15, name: 'Standard Fantasy' },
  { points: 20, name: 'High Fantasy' }, { points: 25, name: 'Epic Fantasy' },
];
const pending = ref<'point-buy' | 'roll' | 'reroll' | 'reset' | null>(null);
const cancelButton = ref<HTMLButtonElement>();
const methodSelect = ref<HTMLSelectElement>();
const budgetSelect = ref<HTMLSelectElement>();
const rollButton = ref<HTMLButtonElement>();
const resetButton = ref<HTMLButtonElement>();
const issue = (field: string) => result.issues.find((entry) => entry.field === field)?.message;

function update(next: CharacterChoices | undefined) {
  if (next && next !== toRaw(choices.value)) choices.value = next;
}

function confirm(action: NonNullable<typeof pending.value>) {
  pending.value = action;
  void nextTick(() => cancelButton.value?.focus());
}

function closeConfirmation(accepted: boolean) {
  const action = pending.value;
  pending.value = null;
  if (accepted) {
    const draft = toRaw(choices.value);
    if (action === 'reset') update(resetPointBuy(draft, true));
    else if (action === 'reroll') update(generateRolls(draft, true));
    else if (action) update(switchAbilityMethod(draft, action, true));
  }
  void nextTick(() => {
    if (action === 'reset') (resetButton.value?.disabled ? budgetSelect.value : resetButton.value)?.focus();
    else if (action === 'reroll') rollButton.value?.focus();
    else methodSelect.value?.focus();
  });
}

function changeMethod(event: Event) {
  const select = event.target as HTMLSelectElement;
  const method = select.value as AbilityMethod;
  const draft = toRaw(choices.value);
  if (method !== 'manual' && requiresAbilityMethodConfirmation(draft, method)) {
    select.value = draft.generation.method;
    confirm(method);
  } else update(switchAbilityMethod(draft, method));
}

function adjust(ability: AbilityId, change: number, apply: boolean) {
  const draft = toRaw(choices.value);
  const next = setPointBuyScore(draft, ability, (draft.baseScores[ability] ?? 10) + change);
  if (apply) update(next);
  return next !== undefined;
}

function setScore(ability: AbilityId, event: Event) {
  const input = event.target as HTMLInputElement;
  choices.value.baseScores[ability] = Number.isNaN(input.valueAsNumber) ? null : input.valueAsNumber;
}

const bookName = (itemId: string) => coreCatalog.items.find(({ id }) => id === itemId)?.name ?? itemId;
function removeInherent(index: number) {
  const next = (choices.value.inherentBonuses ?? []).filter((_, at) => at !== index);
  if (next.length) choices.value.inherentBonuses = next; else delete choices.value.inherentBonuses;
}

function signed(value: number | null) {
  return value === null ? '—' : value >= 0 ? `+${value}` : String(value);
}
</script>

<template>
  <section class="form-section generation-section" aria-label="Generate base ability scores">
    <div class="detail-grid">
      <div class="field">
        <label for="ability-method">Ability method</label>
        <select id="ability-method" ref="methodSelect" :value="choices.generation.method" @change="changeMethod">
          <option value="point-buy">Point buy</option>
          <option value="roll">Roll 4d6, drop the lowest</option>
          <option value="manual">Manual entry</option>
        </select>
      </div>
      <div v-if="choices.generation.method === 'point-buy'" class="field">
        <label for="point-buy-budget">Fantasy preset</label>
        <select id="point-buy-budget" ref="budgetSelect" :value="choices.generation.budget"
          @change="update(setPointBuyBudget(toRaw(choices), Number(($event.target as HTMLSelectElement).value) as PointBuyBudget))">
          <option v-for="{ name, points } in presets" :key="points" :value="points">{{ name }} ({{ points }} points)</option>
        </select>
      </div>
    </div>

    <section v-if="pending" class="confirmation generation-confirmation" aria-labelledby="generation-confirmation-heading">
      <h2 id="generation-confirmation-heading">{{ pending === 'reroll' ? 'Replace these rolls?' : pending === 'reset' ? 'Reset point buy?' : 'Change ability method?' }}</h2>
      <p v-if="pending === 'roll' || pending === 'reroll'">A new set of six rolls will replace the current base scores and clear their assignments.</p>
      <p v-else-if="pending === 'reset'">All six base scores will return to 10. Your current fantasy preset stays selected.</p>
      <p v-else>Point buy will replace the current base scores with six 10s and start with 15 points.</p>
      <div class="actions">
        <button ref="cancelButton" type="button" class="button button-secondary" @click="closeConfirmation(false)">Cancel</button>
        <button type="button" class="button button-danger" @click="closeConfirmation(true)">
          {{ pending === 'reroll' ? 'Reroll and clear assignments' : pending === 'reset' ? 'Reset scores' : 'Change method' }}
        </button>
      </div>
    </section>

    <div v-if="choices.generation.method === 'point-buy'" class="generation-status">
      <p class="budget-line" role="status"><strong>{{ result.generation.spent }} spent</strong> · {{ result.generation.remaining }} remaining</p>
      <p v-if="issue('ability-method')" :class="['section-note', { error: (result.generation.remaining ?? 0) < 0 }]">{{ issue('ability-method') }}</p>
      <button ref="resetButton" class="button button-secondary" type="button" :disabled="Object.values(choices.baseScores).every((value) => value === 10)"
        @click="confirm('reset')">Reset point buy</button>
    </div>
    <div v-else class="generation-status">
      <p class="budget-line" role="status"><strong>{{ result.generation.assigned }} / 6</strong> assigned</p>
      <template v-if="choices.generation.method === 'roll'">
        <p class="section-note">Choose a roll for each ability. Choosing a roll already assigned to another ability moves or swaps it.</p>
        <ol v-if="choices.generation.rolls.length" class="roll-results" aria-label="Rolled results">
          <li v-for="(roll, index) in choices.generation.rolls" :key="roll.id">
            <span>Roll {{ index + 1 }}</span><strong>{{ roll.total }}</strong><span>Dice {{ roll.dice.join(', ') }}</span>
          </li>
        </ol>
        <button ref="rollButton" type="button" class="button button-secondary"
          @click="choices.generation.rolls.length ? confirm('reroll') : update(generateRolls(toRaw(choices)))">
          <FontAwesomeIcon :icon="icons.diceD20" class="button-icon" />{{ choices.generation.rolls.length ? 'Reroll scores' : 'Roll scores' }}
        </button>
      </template>
      <p v-else class="section-note">Enter whole numbers from 3 to 18.</p>
    </div>

    <p v-if="!result.race" class="section-note error prereq-note">Choose a race in <a href="#/edit/information">Character information</a> to apply its adjustments.</p>
    <table class="builder-table ability-table">
      <thead><tr><th scope="col">Ability</th><th scope="col">Base</th><th scope="col">{{ choices.ageCategory ? 'Race, age' : 'Race' }}</th><th scope="col">Final</th><th scope="col"><abbr title="Modifier">Mod</abbr></th></tr></thead>
      <tbody>
        <template v-for="ability in abilities" :key="ability">
          <tr>
            <th scope="row">
              <label v-if="choices.generation.method !== 'point-buy'" :for="`ability:${ability}`">{{ abilityNames[ability] }}</label>
              <span v-else :id="`label-${ability}`">{{ abilityNames[ability] }}</span>
              <SearchableSelect v-if="choices.generation.method === 'roll'" :id="`ability:${ability}`" class="roll-assignment"
                :model-value="choices.generation.assignments[ability] ?? ''" :search-label="`Search ${abilityNames[ability]} rolls`"
                :aria-describedby="issue(`ability:${ability}`) ? `score-error-${ability}` : undefined"
                placeholder="Unassigned" :options="choices.generation.rolls.map((roll, index) => ({
                  value: roll.id, label: `Roll ${index + 1} (${roll.total})`,
                }))" @update:model-value="update(assignRoll(toRaw(choices), ability, $event || null))" />
            </th>
            <td>
              <div v-if="choices.generation.method === 'point-buy'" :id="`ability:${ability}`" class="score-stepper" tabindex="-1" role="group" :aria-labelledby="`label-${ability}`"
                :aria-describedby="issue(`ability:${ability}`) ? `score-error-${ability}` : undefined">
                <button class="button button-secondary" type="button" :aria-label="`Lower ${abilityNames[ability]}`" :disabled="!adjust(ability, -1, false)" @click="adjust(ability, -1, true)">-</button>
                <span>{{ choices.baseScores[ability] ?? '—' }}</span>
                <button class="button button-secondary" type="button" :aria-label="`Raise ${abilityNames[ability]}`" :disabled="!adjust(ability, 1, false)" @click="adjust(ability, 1, true)">+</button>
                <small class="section-note">{{ pointBuyCosts[choices.baseScores[ability] ?? 10] ?? '—' }} pts</small>
              </div>
              <input v-else-if="choices.generation.method === 'manual'" :id="`ability:${ability}`" type="number" min="3" max="18" step="1" inputmode="numeric"
                :value="choices.baseScores[ability] ?? ''" :aria-invalid="choices.baseScores[ability] !== null && !!issue(`ability:${ability}`)"
                :aria-describedby="issue(`ability:${ability}`) ? `score-error-${ability}` : undefined" @input="setScore(ability, $event)" />
              <template v-else>{{ result.abilities[ability].base ?? '—' }}</template>
            </td>
            <td>{{ signed(result.abilities[ability].adjustment) }}</td>
            <td class="emphasis">{{ result.abilities[ability].score ?? '—' }}</td>
            <td>{{ signed(result.abilities[ability].modifier) }}</td>
          </tr>
          <tr v-if="issue(`ability:${ability}`)" class="table-error">
            <td :id="`score-error-${ability}`" colspan="5" class="error">{{ issue(`ability:${ability}`) }}</td>
          </tr>
        </template>
      </tbody>
    </table>
    <template v-if="choices.inherentBonuses?.length">
      <h3 class="skill-heading">Inherent bonuses</h3>
      <ul class="inv-list inherent-list">
        <li v-for="(bonus, index) in choices.inherentBonuses" :key="`${bonus.itemId}:${index}`">
          <span class="inv-main">{{ bookName(bonus.itemId) }}: +{{ bonus.value }} {{ abilityNames[bonus.ability] }}</span>
          <button type="button" class="button button-secondary" :aria-label="`Remove ${bookName(bonus.itemId)}`" @click="removeInherent(index)">Remove</button>
        </li>
      </ul>
    </template>
  </section>
</template>
