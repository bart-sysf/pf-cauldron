<script setup lang="ts">
import { computed, onBeforeUnmount } from 'vue';
import type { CombatOptionId } from '../engine/character';
import {
  availableOptions, combatOptionNames, nextOptionState, optionDisabled, optionDamage, optionPenalty, type OptionState, type TapMode,
} from '../engine/combat';
import { setOption } from '../engine/session';
import DayStateBlock from './DayStateBlock.vue';
import RageBlock from './RageBlock.vue';
import StanceBlock from './StanceBlock.vue';
import type { CombatProps } from './useCombat';
import { flash } from './useFlash';
import { signed, useTable } from './useTable';

const props = defineProps<CombatProps>();
const { state, commit } = useTable(props);

const tracked = computed(() => props.choices.trackTurns !== false);
const mode = computed<TapMode>(() => tracked.value ? props.choices.optionTaps ?? 'cycle' : 'kept');
const hint = computed(() => !tracked.value ? 'Tap: on or off' : mode.value === 'cycle' ? 'Tap: this turn · again: keep on'
  : mode.value === 'turn' ? 'Tap: on for this turn' : 'Tap: on until you tap it off');
const note = computed(() => !tracked.value ? 'Options stay on until you tap them off.'
  : mode.value === 'cycle' ? 'Options end when you start your next turn unless kept on. Long-press to keep one on straight away.'
    : mode.value === 'turn' ? 'Options end when you start your next turn. Change this in Settings.'
      : 'Options stay on until you tap them off. Change this in Settings.');

const bab = computed(() => props.combat.stats.bab ?? 0);
const mainWeapon = computed(() => props.combat.equipment.weapons.find(({ inHand, kind }) => inHand && kind === 'melee'));
const ranks = computed(() => props.result.skills.find(({ id }) => id === 'acrobatics')?.rank ?? 0);
const effectText = computed<Record<CombatOptionId, string>>(() => {
  const p = optionPenalty(bab.value);
  const defensivePenalty = props.result.progression.ownedFeatIds.has('crane-style') ? -2 : -4;
  const dodge = (base: number) => `+${ranks.value >= 3 ? base + 1 : base} dodge AC`;
  const grip = mainWeapon.value?.grip ?? 'main';
  const light = mainWeapon.value ? mainWeapon.value.category === 'light' || mainWeapon.value.category === 'unarmed' : false;
  const dmg = optionDamage({ ...state.value, options: { 'power-attack': 'kept' } }, bab.value, 'melee', grip, light);
  return {
    'power-attack': `-${p} melee, +${dmg} damage${grip === 'two-handed' && !light ? ' two-handed' : ''}`,
    'combat-expertise': `-${p} melee, +${p} dodge AC`,
    'deadly-aim': `-${p} ranged, +${2 * p} ranged damage`,
    'rapid-shot': '-2 ranged, one extra shot',
    'point-blank-shot': '+1 ranged attack and damage within 30 ft',
    flanking: '+2 melee attack',
    'fighting-defensively': `${defensivePenalty} attacks, ${dodge(2)}`,
    'total-defense': `${dodge(4)}, no attacks`,
    charge: '+2 melee, -2 AC',
    'higher-ground': '+1 melee',
  };
});
const tiles = computed(() => availableOptions(props.result.progression.ownedFeatIds).map((id) => ({
  id, name: combatOptionNames[id], text: effectText.value[id], state: state.value.options?.[id] as OptionState,
  disabled: optionDisabled(state.value, id),
})));

function mainLine() {
  const weapon = props.combat.equipment.weapons.find(({ inHand }) => inHand);
  return weapon ? `${weapon.name} ${signed(weapon.hit)}, ${weapon.damage}` : undefined;
}
function change(id: CombatOptionId, next: OptionState) {
  const name = combatOptionNames[id];
  const session = setOption(state.value, id, next);
  commit(session);
  // The next sheet isn't ready yet, so the flash reads the numbers from this change's own evaluation.
  queueMicrotask(() => {
    const ac = props.result.stats.ac;
    const weapon = mainLine();
    const label = !tracked.value ? `${name} ${next ? 'on' : 'off'}`
      : next === 'kept' ? `${name} kept on` : next === 'turn' ? `${name} on this turn` : `${name} off`;
    flash(`${label}${id === 'total-defense' && next ? ` · AC ${ac}, no attacks` : weapon ? ` · ${weapon}${ac !== null ? ` · AC ${ac}` : ''}` : ''}`);
  });
}

// A press held for 500 ms keeps an option on straight away, and the click that follows is ignored.
let timer: ReturnType<typeof setTimeout> | undefined;
let held: CombatOptionId | undefined;
function press(id: CombatOptionId) {
  held = undefined;
  if (!tracked.value || mode.value !== 'cycle') return;
  clearTimeout(timer);
  timer = setTimeout(() => {
    if (optionDisabled(state.value, id) && !state.value.options?.[id]) return;
    held = id;
    change(id, 'kept');
  }, 500);
}
function release() {
  clearTimeout(timer);
}
function tap(tile: { id: CombatOptionId; state: OptionState; disabled?: string }) {
  if (held === tile.id) { held = undefined; return; }
  const next = nextOptionState(tile.state, mode.value);
  // A disabled option can still be turned off, so it never gets stuck on.
  if (tile.disabled && next !== undefined) return;
  change(tile.id, next);
}
onBeforeUnmount(() => clearTimeout(timer));
const stateLabel = (value: OptionState) => value === 'turn' ? 'on this turn' : value === 'kept' ? 'kept on' : 'off';
</script>

<template>
  <section class="table-panel options-panel" aria-labelledby="options-heading">
    <div class="panel-heading">
      <h2 id="options-heading">Options</h2>
      <span class="section-note">{{ hint }}</span>
    </div>
    <RageBlock :catalog="props.catalog" :choices="props.choices" :result="props.result" :session="props.session" />
    <DayStateBlock :catalog="props.catalog" :choices="props.choices" :result="props.result" :session="props.session" />
    <StanceBlock :catalog="props.catalog" :choices="props.choices" :result="props.result" :session="props.session" />
    <ul class="option-grid">
      <li v-for="tile in tiles" :key="tile.id">
        <button type="button" class="option-tile" :class="tile.state" :aria-pressed="Boolean(tile.state)" :aria-disabled="tile.disabled ? true : undefined"
          :aria-label="`${tile.name}, ${stateLabel(tile.state)}`" @pointerdown="press(tile.id)" @pointerup="release" @pointerleave="release" @pointercancel="release"
          @click="tap(tile)">
          <span class="option-name">{{ tile.name }}</span>
          <span class="option-text">{{ tile.disabled ?? tile.text }}</span>
          <span v-if="tile.state" class="option-state">
            <span class="option-dot" :class="tile.state" aria-hidden="true" />
            <template v-if="tracked">
              <span v-if="tile.state === 'kept'" class="option-pin" aria-hidden="true" />
              {{ tile.state === 'turn' ? 'THIS TURN' : 'KEPT ON' }}
            </template>
          </span>
        </button>
      </li>
    </ul>
    <p class="section-note">{{ note }}</p>
  </section>
</template>
