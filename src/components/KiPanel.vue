<script setup lang="ts">
import { computed } from 'vue';
import { abilityNames } from '../catalog/types';
import { emptySession } from '../engine/character';
import { kiActions, ninjaKiFeature, spendKiAction } from '../engine/ki';
import { flash } from './useFlash';
import type { TableProps } from './useTable';
import { useTableUndo } from './useTableUndo';

const props = defineProps<TableProps>();
const { apply } = useTableUndo(props);
const unlocked = computed(() => props.result.features.some(({ id }) => id === ninjaKiFeature));
const pool = computed(() => props.result.progression.ki);
const owned = computed(() => props.result.progression.ownedFeatureIds);
const actions = computed(() => pool.value ? kiActions(pool.value, owned.value) : []);
const options = computed(() => new Map(props.catalog.choiceOptions.map((option) => [option.id, option])));
const locked = computed(() => props.session.status === 'conflict');
const shared = computed(() => (props.result.progression.classHistory.find(({ id }) => id === 'monk')?.level ?? 0) >= 4);

function spend(id: string) {
  if (!pool.value || locked.value) return;
  const outcome = spendKiAction(props.session.choices.session ?? emptySession(), pool.value, owned.value, id);
  if (!outcome.ok) {
    flash(outcome.message);
    return;
  }
  const { action, session } = outcome;
  const note = action.id === 'manual' ? 'Spent 1 ki' : `Spent ${action.cost} ki · ${action.name}`;
  apply({ session }, note);
}
</script>

<template>
  <section v-if="unlocked" class="table-panel" aria-label="Ki pool">
    <div class="panel-heading">
      <h2>Ki pool</h2>
      <span v-if="pool" class="ki-balance" aria-live="polite">{{ pool.left }} of {{ pool.maximum }} left · {{ abilityNames[pool.ability] }}</span>
    </div>
    <p v-if="!pool" class="section-note">
      {{ shared ? 'Resolve the shared ki ability in the level that unlocked your second pool.' : 'Set your Charisma score to calculate your ki.' }}
    </p>
    <template v-else>
      <p v-if="pool.left" class="section-note">
        Jump checks count as having a running start.<template v-if="pool.ninjaLevel >= 10"> Halve jump DCs within your movement limit.</template>
      </p>
      <ul class="inv-list">
        <li v-for="action in actions" :key="action.id" class="ki-action">
          <span class="inv-main">
            <strong>{{ action.name }}</strong>
            <small v-if="action.action">{{ action.cost }} ki · {{ action.action }}</small>
            <small>{{ action.note }}</small>
            <small v-for="id in action.upgrades" :key="id"><b>{{ options.get(id)?.name }}</b> · {{ options.get(id)?.note }}</small>
          </span>
          <button type="button" class="button button-secondary" :disabled="locked || pool.left < action.cost"
            :aria-label="action.id === 'manual' ? action.name : `Use ${action.name}`" @click="spend(action.id)">
            {{ action.id === 'manual' ? action.name : 'Use' }}
          </button>
        </li>
      </ul>
    </template>
  </section>
</template>
