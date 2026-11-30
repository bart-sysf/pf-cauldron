<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import CombatView from './CombatView.vue';
import MovementPanel from './MovementPanel.vue';
import TableAbilities from './TableAbilities.vue';
import TableCompanion from './TableCompanion.vue';
import TableInventory from './TableInventory.vue';
import TableLanguages from './TableLanguages.vue';
import TableNotes from './TableNotes.vue';
import TableSkills from './TableSkills.vue';
import TableStatus from './TableStatus.vue';
import TableToday from './TableToday.vue';
import type { TableProps } from './useTable';

const props = defineProps<TableProps>();

const viewKey = computed(() => `cauldron:table-view:${props.session.id}`);
const view = ref<'roleplay' | 'combat'>('roleplay');
async function showGrit() {
  view.value = 'combat';
  await nextTick();
  const heading = document.getElementById('grit-heading');
  heading?.focus({ preventScroll: true });
  heading?.scrollIntoView({ block: 'center' });
}
try {
  if (sessionStorage.getItem(viewKey.value) === 'combat') view.value = 'combat';
} catch { /* the choice just isn't remembered */ }
watch(view, (value) => {
  try {
    sessionStorage.setItem(viewKey.value, value);
  } catch { /* the choice just isn't remembered */ }
});

// Wide layout: the shared main column plus the side column, as on Shop, Inventory and Spells.
const wide = ref(true);
let query: MediaQueryList | undefined;
const onQuery = () => { wide.value = !query?.matches; };
onMounted(() => {
  query = window.matchMedia('(max-width: 52rem)');
  onQuery();
  query.addEventListener('change', onQuery);
});
onUnmounted(() => query?.removeEventListener('change', onQuery));

const sections = {
  status: TableStatus, companion: TableCompanion, skills: TableSkills, abilities: TableAbilities, movement: MovementPanel, today: TableToday,
  inventory: TableInventory, languages: TableLanguages, notes: TableNotes,
} as const;
type Key = keyof typeof sections;
const phone: Key[] = ['status', 'companion', 'skills', 'abilities', 'movement', 'today', 'inventory', 'languages', 'notes'];
const main: Key[] = ['skills', 'abilities', 'movement', 'inventory', 'languages'];
const side: Key[] = ['status', 'companion', 'today', 'notes'];
</script>

<template>
  <div class="editor-heading">
    <div><h1 id="character-view-heading" tabindex="-1">At the table</h1></div>
  </div>
  <div class="view-switch">
    <div class="seg" role="group" aria-label="Table view">
      <button type="button" :aria-pressed="view === 'roleplay'" @click="view = 'roleplay'">Roleplay</button>
      <button type="button" :aria-pressed="view === 'combat'" @click="view = 'combat'">Combat</button>
    </div>
  </div>

  <CombatView v-if="view === 'combat'" v-bind="props" :wide="wide" />

  <div v-else-if="wide" class="equipment-columns table-columns">
    <div class="equipment-main">
      <component :is="sections[key]" v-for="key in main" :key="key" v-bind="props" />
    </div>
    <aside class="equipment-side" aria-label="Session">
      <component :is="sections[key]" v-for="key in side" :key="key" v-bind="props" v-on="key === 'today' ? { grit: showGrit } : {}" />
    </aside>
  </div>
  <div v-else class="table-stack">
    <component :is="sections[key]" v-for="key in phone" :key="key" v-bind="props" v-on="key === 'today' ? { grit: showGrit } : {}" />
  </div>
</template>
