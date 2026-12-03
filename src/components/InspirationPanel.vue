<script setup lang="ts">
import { computed } from 'vue';
import { inspirationView, spendInspiration } from '../engine/investigator';
import { emptySession } from '../engine/character';
import { flash } from './useFlash';
import type { TableProps } from './useTable';
import { useTableUndo } from './useTableUndo';

const props = defineProps<TableProps>();
const { apply } = useTableUndo(props);
const locked = computed(() => props.session.status === 'conflict');
const view = computed(() => inspirationView(props.catalog, props.result, props.choices.session ?? emptySession()));
const freeNames = computed(() => (view.value?.freeSkills ?? [])
  .map((id) => props.catalog.skills.find((skill) => skill.id === id)?.name ?? id).join(', '));

function spend(cost: number) {
  if (!view.value || locked.value) return;
  const outcome = spendInspiration(props.choices.session ?? emptySession(), view.value, cost);
  if (!outcome.ok) {
    flash(outcome.message);
    return;
  }
  apply({ session: outcome.session }, `Spent ${cost} inspiration`);
}
</script>

<template>
  <section v-if="view" class="table-panel" aria-label="Inspiration">
    <div class="panel-heading">
      <h2>Inspiration</h2>
      <span aria-live="polite" class="inspiration-balance">{{ view.left }} of {{ view.maximum }} left · {{ view.die }}<template v-if="view.tenacious"> · roll twice, keep the higher</template></span>
    </div>
    <p class="section-note">Roll the die yourself and add it after seeing the result. One use per roll.</p>
    <div class="equipment-actions">
      <button type="button" class="button button-secondary" :disabled="locked || view.left < 1" @click="spend(1)">Spend 1 · skill or ability check</button>
      <button type="button" class="button button-secondary" :disabled="locked || view.left < view.attackSaveCost" @click="spend(view.attackSaveCost)">Spend {{ view.attackSaveCost }} · attack or save</button>
    </div>
    <p class="section-note">{{ view.allSkills ? 'Free on every skill and ability check' : freeNames ? `Free: ${freeNames}` : 'Free: no trained Knowledge, Linguistics or Spellcraft yet' }}</p>
  </section>
</template>
