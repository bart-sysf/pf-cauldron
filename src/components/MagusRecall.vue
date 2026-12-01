<script setup lang="ts">
import { computed, ref } from 'vue';
import { characterCatalog } from '../catalog/character-catalog';
import { baseCatalog } from '../catalog/client-catalog';
import { evaluateCharacter } from '../engine/character';
import { magusLevel, poolRemaining, recallCost, recallOptions, recallSpell } from '../engine/magus';
import SheetDialog from './SheetDialog.vue';
import type { TableProps } from './useTable';
import { useTableUndo } from './useTableUndo';

const props = defineProps<TableProps & { index: number }>();
const emit = defineEmits<{ close: [] }>();
const { apply } = useTableUndo(props);
const rows = computed(() => props.choices.spells?.classes.magus?.prepared ?? []);
const snapshot = JSON.stringify(rows.value);
const row = computed(() => rows.value[props.index]);
const name = computed(() => props.catalog.spells.find(({ id }) => id === row.value?.spellId)?.name);
const level = computed(() => magusLevel(props.result.progression));
const points = computed(() => poolRemaining(props.result.features, props.choices.session));
const options = computed(() => recallOptions(props.catalog, props.choices, props.result.progression, props.index));
const replacement = ref('');
const cost = computed(() => recallCost(level.value, row.value?.slotLevel ?? 0, Boolean(replacement.value)));
const problem = ref('');

function confirm() {
  const choices = props.session.choices;
  if (snapshot !== JSON.stringify(choices.spells?.classes.magus?.prepared ?? [])) {
    problem.value = 'That preparation changed. Reopen Recall to use the current slot.';
    return;
  }
  const catalog = characterCatalog(baseCatalog(), choices);
  const sheet = evaluateCharacter(catalog, choices).progression;
  const outcome = recallSpell(catalog, choices, sheet, props.index, replacement.value || undefined);
  if (!outcome.ok) {
    problem.value = outcome.message;
    return;
  }
  const picked = options.value.find(({ id }) => id === replacement.value);
  apply({ session: outcome.choices.session, spells: outcome.choices.spells },
    `${picked ? `Prepared ${picked.name}` : `Recalled ${name.value}`} · spent ${cost.value} pool ${cost.value === 1 ? 'point' : 'points'}`);
  emit('close');
}
</script>

<template>
  <SheetDialog :title="`Recall ${name ?? 'spell'}`" label-id="magus-recall-title" @close="emit('close')">
    <div class="sheet-form">
      <div v-if="level >= 11" class="field">
        <label for="recall-replacement">Prepare another spell</label>
        <select id="recall-replacement" v-model="replacement">
          <option value="">Recall the same preparation</option>
          <option v-for="spell in options" :key="spell.id" :value="spell.id">{{ spell.name }}</option>
        </select>
      </div>
      <p class="section-note">{{ cost }} Arcane Pool {{ cost === 1 ? 'point' : 'points' }} · {{ points }} available</p>
      <p v-if="problem" class="error" role="alert">{{ problem }}</p>
    </div>
    <template #footer>
      <button type="button" class="button button-primary" :disabled="cost > points || !row?.cast || session.status === 'conflict'" @click="confirm">{{ replacement ? 'Prepare spell' : 'Confirm Recall' }}</button>
      <button type="button" class="button button-secondary" @click="emit('close')">Cancel</button>
    </template>
  </SheetDialog>
</template>
