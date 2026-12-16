<script setup lang="ts">
import { computed } from 'vue';
import type { Catalog } from '../catalog/types';
import { emptySession, type CharacterChoices, type evaluateCharacter } from '../engine/character';
import { abilityLines } from '../engine/ability-lines';
import { characterHref } from '../engine/character-sections';
import { activeEffectNames } from '../engine/session';
import CharacterStats from './CharacterStats.vue';

const props = defineProps<{
  catalog: Catalog;
  result: ReturnType<typeof evaluateCharacter>;
  choices: CharacterChoices;
  characterId: string;
  /** A shared sheet: no state toggles and no link to the table. */
  readonly?: boolean;
}>();
defineEmits<{ toggleState: [id: string] }>();
const activeEffects = computed(() => activeEffectNames(props.catalog, props.choices.session ?? emptySession()));
// The card shows the current scores, such as raged Strength. A shared sheet also shows the built score under them.
const lines = computed(() => abilityLines(props.result));
const tableHref = computed(() => characterHref({ mode: 'table' }, props.characterId));
</script>

<template>
  <article class="review-sheet dashboard-stats" aria-labelledby="statistics-heading">
    <div class="review-body">
      <section class="review-section">
        <h2 id="statistics-heading">Statistics</h2>
        <CharacterStats :stats="result.stats" :abilities="result.currentAbilities" :ability-lines="readonly ? lines : undefined" :iterative-attacks="result.progression.iterativeAttacks"
          :conditionals="result.conditionals" :defenses="result.defenses" :states="readonly ? [] : result.states.filter(({ story }) => !story)"
          :spell-failure="result.stats.spellFailure" :equipment="result.equipment" @toggle-state="$emit('toggleState', $event)" />
        <p v-if="activeEffects.length" class="active-effects">Active: {{ activeEffects.join(', ') }}<template v-if="!readonly"> · <a :href="tableHref">At the table</a></template></p>
      </section>
    </div>
  </article>
</template>
