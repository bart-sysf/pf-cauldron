<script setup lang="ts">
import { computed } from 'vue';
import type { Catalog } from '../catalog/types';
import { emptySession, type CharacterChoices, type evaluateCharacter } from '../engine/character';
import { characterHref } from '../engine/character-sections';
import { activeEffectNames } from '../engine/session';
import CharacterStats from './CharacterStats.vue';

const props = defineProps<{
  catalog: Catalog;
  result: ReturnType<typeof evaluateCharacter>;
  choices: CharacterChoices;
  characterId: string;
}>();
defineEmits<{ toggleState: [id: string] }>();
const activeEffects = computed(() => activeEffectNames(props.catalog, props.choices.session ?? emptySession()));
const tableHref = computed(() => characterHref({ mode: 'table' }, props.characterId));
</script>

<template>
  <article class="review-sheet dashboard-stats" aria-labelledby="statistics-heading">
    <div class="review-body">
      <section class="review-section">
        <h2 id="statistics-heading">Statistics</h2>
        <CharacterStats :stats="result.stats" :iterative-attacks="result.progression.iterativeAttacks"
          :conditionals="result.conditionals" :defenses="result.defenses" :states="result.states"
          :spell-failure="result.stats.spellFailure" :equipment="result.equipment" @toggle-state="$emit('toggleState', $event)" />
        <p v-if="activeEffects.length" class="active-effects">Active: {{ activeEffects.join(', ') }} · <a :href="tableHref">At the table</a></p>
      </section>
    </div>
  </article>
</template>
