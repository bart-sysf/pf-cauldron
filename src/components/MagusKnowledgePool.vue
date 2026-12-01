<script setup lang="ts">
import { computed, ref } from 'vue';
import { characterCatalog } from '../catalog/character-catalog';
import { baseCatalog } from '../catalog/client-catalog';
import { evaluateCharacter } from '../engine/character';
import { knowledgePool, useKnowledgePool } from '../engine/magus';
import SheetDialog from './SheetDialog.vue';
import type { TableProps } from './useTable';
import { useTableUndo } from './useTableUndo';

const props = defineProps<TableProps>();
const { apply } = useTableUndo(props);
const available = computed(() => knowledgePool(props.catalog, props.choices, props.result.progression));
const picked = ref<string[]>([]);
const query = ref('');
const open = ref(false);
const problem = ref('');
const spells = computed(() => available.value.spells.filter(({ name }) => name.toLowerCase().includes(query.value.trim().toLowerCase()))
  .sort((a, b) => a.levels.magus - b.levels.magus || a.name.localeCompare(b.name)));
function begin() {
  picked.value = [];
  query.value = '';
  problem.value = '';
  open.value = true;
}
function confirm() {
  const choices = props.session.choices;
  const catalog = characterCatalog(baseCatalog(), choices);
  const sheet = evaluateCharacter(catalog, choices).progression;
  const outcome = useKnowledgePool(catalog, choices, sheet, picked.value);
  if (!outcome.ok) {
    problem.value = outcome.message;
    return;
  }
  apply({ session: outcome.choices.session }, `Knowledge Pool · spent ${picked.value.length} ${picked.value.length === 1 ? 'point' : 'points'}`);
  open.value = false;
}
</script>

<template>
  <section class="form-section equipment-block" aria-labelledby="knowledge-pool-heading">
    <h2 id="knowledge-pool-heading">Knowledge Pool</h2>
    <template v-if="choices.session?.magus?.knowledge?.length">
      <p class="section-note">Available until rest</p>
      <ul class="pill-row">
        <li v-for="id in choices.session.magus.knowledge" :key="id" class="pill">{{ catalog.spells.find((spell) => spell.id === id)?.name ?? id }}</li>
      </ul>
    </template>
    <template v-else>
      <p class="section-note">Spend one Arcane Pool point per spell before expending your first preparation of the day.</p>
      <button type="button" class="button button-secondary" :disabled="!available.spells.length || session.status === 'conflict'" @click="begin">Choose Knowledge Pool spells</button>
    </template>
  </section>
  <SheetDialog v-if="open" title="Knowledge Pool" label-id="knowledge-dialog-title" @close="open = false">
    <div class="sheet-form">
      <p class="section-note">{{ picked.length }} selected · choose up to {{ available.limit }} spells</p>
      <div class="field">
        <label for="knowledge-search">Search Magus spells</label>
        <input id="knowledge-search" v-model="query" type="search" autocomplete="off" />
      </div>
      <ul class="spell-list">
        <li v-for="spell in spells" :key="spell.id">
          <label class="check-row">
            <input v-model="picked" type="checkbox" :value="spell.id" :disabled="!picked.includes(spell.id) && picked.length >= available.limit" />
            <span>{{ spell.name }} · level {{ spell.levels.magus }}</span>
          </label>
        </li>
      </ul>
      <p v-if="problem" class="error" role="alert">{{ problem }}</p>
    </div>
    <template #footer>
      <button type="button" class="button button-primary" :disabled="!picked.length || picked.length > available.limit || session.status === 'conflict'" @click="confirm">Spend {{ picked.length }} {{ picked.length === 1 ? 'point' : 'points' }}</button>
      <button type="button" class="button button-secondary" @click="open = false">Cancel</button>
    </template>
  </SheetDialog>
</template>
