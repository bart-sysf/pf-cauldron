<script setup lang="ts">
import { computed } from 'vue';
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome';
import type { PowerCombat } from '../catalog/types';
import type { FeatureView } from '../engine/features';
import { ninjaKiFeature } from '../engine/ki';
import { powerLine } from '../engine/power-line';
import { spendUse, spentUseCount } from '../engine/session';
import { icons } from '../icons';
import ExplainNumber from './ExplainNumber.vue';
import type { CombatProps } from './useCombat';
import { signed, useTable } from './useTable';
import { useTableUndo } from './useTableUndo';

const props = defineProps<CombatProps>();
const { state } = useTable(props);
const { apply } = useTableUndo(props);

const unit = { day: 'today', rounds: 'rounds', minutes: 'minutes', feet: 'ft', points: 'points' } as const;
const touchBonus = (attack: PowerCombat['attack']) => attack === 'melee-touch' ? signed(props.combat.stats.melee)
  : attack === 'ranged-touch' ? signed(props.combat.stats.ranged) : undefined;

const powers = computed(() => props.result.features.flatMap((view) => {
  const owner = props.catalog.features.find(({ id }) => id === view.id);
  if (!owner || view.usesMax === undefined || view.usesPer === undefined || view.usesMax < 1) return [];
  // Inspiration and Ninja ki have their own panels.
  if ((owner.state && !owner.state.story) || view.id === 'investigator-inspiration' || view.id === ninjaKiFeature) return [];
  const spent = Math.min(view.usesMax, spentUseCount(state.value, view.id));
  const lifeChannel = view.id === 'oracle-revelation-life-channel';
  const undeadServitude = view.id === 'oracle-revelation-bones-undead-servitude';
  const noun = view.id.includes('channel-energy') || lifeChannel || undeadServitude ? 'channel' : 'use';
  const alternatives = props.catalog.feats.filter(({ id, spends }) => props.result.progression.ownedFeatIds.has(id)
    && (spends === view.id || (lifeChannel && spends === 'cleric-channel-energy' && id !== 'command-undead')
      || (undeadServitude && id === 'command-undead'))).map((feat) => ({
    id: feat.id, name: feat.name, line: powerLine({ combat: feat.combat, values: owner.values }, view, touchBonus(feat.combat?.attack)),
  }));
  const line = powerLine(owner, view, touchBonus(owner.combat?.attack));
  return [{
    view, id: view.id, name: view.name, max: view.usesMax, left: view.usesMax - spent, per: view.usesPer, noun,
    source: owner.source.kind === 'option' ? view.group : '',
    action: line.action, effect: line.effect, details: line.details, dc: line.dc,
    alternatives,
    perWord: unit[view.usesPer],
  }];
}));

function use(power: typeof powers.value[number], label = power.name) {
  if (power.left < 1) return;
  const left = power.left - 1;
  apply({ session: spendUse(state.value, power.id, 1, power.max) },
    `Used ${label} · ${left} of ${power.max} ${power.noun === 'channel' ? 'channels' : 'uses'} left`);
}
function pip(power: typeof powers.value[number], index: number) {
  apply({ session: spendUse(state.value, power.id, index < power.left ? 1 : -1, power.max) }, '', false);
}
function step(power: typeof powers.value[number], direction: 1 | -1) {
  const size = power.per === 'feet' ? 5 : 1;
  apply({ session: spendUse(state.value, power.id, -direction * size, power.max) }, '', false);
}
</script>

<template>
  <section v-if="powers.length" class="table-panel special-panel" aria-labelledby="special-heading">
    <div class="panel-heading">
      <h2 id="special-heading">Special attacks</h2>
      <span class="section-note">Powers with limited uses</span>
    </div>
    <ul class="power-list">
      <li v-for="power in powers" :key="power.id" class="power">
        <div class="power-head">
          <strong>{{ power.name }}<span v-if="power.source" class="section-note"> · {{ power.source }}</span></strong>
          <span class="section-note power-count">{{ power.left }} of <ExplainNumber :k="`feature:${power.id}`" :label="`${power.name} uses`">{{ power.max }}</ExplainNumber> {{ power.perWord }}</span>
        </div>
        <p v-if="power.action" class="power-action">{{ power.action }}</p>
        <p class="power-effect">{{ power.effect }}</p>
        <p v-if="power.details.length || power.dc !== undefined" class="power-action">{{ power.details.join(' · ') }}<template v-if="power.dc !== undefined"><template v-if="power.details.length"> · </template>DC <ExplainNumber :k="`feature:${power.id}`" :label="`${power.name} save DC`">{{ power.dc }}</ExplainNumber></template></p>
        <div class="power-use">
          <span v-if="power.per === 'day'" class="pips" role="group" :aria-label="`${power.name} uses`">
            <button v-for="index in power.max" :key="index" type="button" class="pip" :class="{ spent: index - 1 >= power.left }"
              :aria-pressed="index - 1 >= power.left" :aria-label="index - 1 < power.left ? `Spend one use of ${power.name}` : `Give back one use of ${power.name}`"
              @click="pip(power, index - 1)" />
          </span>
          <span v-else class="stepper" role="group" :aria-label="power.name">
            <button type="button" class="button button-secondary stepper-button" :disabled="power.left <= 0" :aria-label="`Spend ${power.name}`" @click="step(power, -1)"><FontAwesomeIcon :icon="icons.minus" /></button>
            <button type="button" class="button button-secondary stepper-button" :disabled="power.left >= power.max" :aria-label="`Give back ${power.name}`" @click="step(power, 1)"><FontAwesomeIcon :icon="icons.plus" /></button>
          </span>
          <button type="button" class="button button-secondary" :disabled="power.left < 1" :aria-label="`Use ${power.name}`" @click="use(power)">Use</button>
        </div>
        <template v-if="power.alternatives.length">
          <h4 class="power-alt-heading">Or spend a {{ power.noun === 'channel' ? 'channel' : 'use' }} on</h4>
          <ul class="power-alternatives">
            <li v-for="alt in power.alternatives" :key="alt.id">
              <div class="power-head"><strong>{{ alt.name }}</strong>
                <button type="button" class="button button-secondary" :disabled="power.left < 1" :aria-label="`Use ${alt.name}`" @click="use(power, alt.name)">Use</button></div>
              <p v-if="alt.line.action" class="power-action">{{ alt.line.action }}</p>
              <p class="power-effect">{{ alt.line.effect }}</p>
            </li>
          </ul>
        </template>
      </li>
    </ul>
  </section>
</template>
