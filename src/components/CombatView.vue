<script setup lang="ts">
import { computed, provide } from 'vue';
import { extractClassIds } from '../engine/extracts';
import { combatSummary } from '../engine/progression';
import ActivatedItems from './ActivatedItems.vue';
import ActiveSpells from './ActiveSpells.vue';
import AttacksPanel from './AttacksPanel.vue';
import GunslingerPanel from './GunslingerPanel.vue';
import InspirationPanel from './InspirationPanel.vue';
import KiPanel from './KiPanel.vue';
import MagusPanel from './MagusPanel.vue';
import ManeuversPanel from './ManeuversPanel.vue';
import DefensePanel from './DefensePanel.vue';
import MountedPanel from './MountedPanel.vue';
import MovementPanel from './MovementPanel.vue';
import OptionsPanel from './OptionsPanel.vue';
import SpecialAttacksPanel from './SpecialAttacksPanel.vue';
import SpellsPanel from './SpellsPanel.vue';
import TableCompanion from './TableCompanion.vue';
import TableInventory from './TableInventory.vue';
import TableNotes from './TableNotes.vue';
import TableSaves from './TableSaves.vue';
import WitchHexes from './WitchHexes.vue';
import AlchemistPowers from './AlchemistPowers.vue';
import AlchemistExtracts from './AlchemistExtracts.vue';
import TableStatus from './TableStatus.vue';
import AfflictionsPanel from './AfflictionsPanel.vue';
import { explainSourceKey } from './useExplain';
import type { TableProps } from './useTable';

const props = defineProps<TableProps & { wide: boolean }>();
// The Combat view needs carried weapons, option damage and a no-effects comparison, which the shared sheet leaves out.
const combat = computed(() => combatSummary(props.catalog, props.choices, props.result.progression));
provide(explainSourceKey, { sheet: combat, combat: true });
const shared = computed(() => ({ catalog: props.catalog, choices: props.choices, result: props.result, session: props.session }));
const full = computed(() => ({ ...shared.value, combat: combat.value }));
const extractIds = computed(() => extractClassIds(props.result.progression.classHistory, props.choices.spells?.classes));
</script>

<template>
  <div v-if="wide" class="equipment-columns table-columns combat-columns">
    <div class="equipment-main">
      <AttacksPanel v-bind="full" />
      <ManeuversPanel v-bind="full" />
      <ActivatedItems v-bind="shared" />
      <GunslingerPanel v-bind="full" />
      <InspirationPanel v-bind="shared" />
      <KiPanel v-bind="shared" />
      <OptionsPanel v-bind="full" />
      <MountedPanel v-bind="shared" />
      <SpecialAttacksPanel v-bind="full" />
      <MagusPanel v-if="combat.classHistory.some(({ id }) => id === 'magus')" v-bind="full" />
      <WitchHexes v-bind="shared" />
      <AlchemistPowers v-bind="shared" />
      <AlchemistExtracts v-for="id in extractIds" :key="id" v-bind="shared" :class-id="id" />
      <ActiveSpells v-bind="full" />
      <SpellsPanel v-bind="full" />
    </div>
    <aside class="equipment-side" aria-label="Defense and status">
      <TableStatus v-bind="shared" />
      <AfflictionsPanel v-bind="shared" />
      <TableCompanion v-bind="shared" />
      <DefensePanel v-bind="full" />
      <TableSaves v-bind="shared" />
      <MovementPanel v-bind="shared" />
      <TableInventory v-bind="shared" quick />
      <TableNotes v-bind="shared" />
    </aside>
  </div>
  <div v-else class="table-stack">
    <TableStatus v-bind="shared" />
    <AfflictionsPanel v-bind="shared" />
    <TableCompanion v-bind="shared" />
    <AttacksPanel v-bind="full" />
    <ManeuversPanel v-bind="full" />
    <ActivatedItems v-bind="shared" />
    <GunslingerPanel v-bind="full" />
    <InspirationPanel v-bind="shared" />
    <KiPanel v-bind="shared" />
    <OptionsPanel v-bind="full" />
    <MountedPanel v-bind="shared" />
    <SpecialAttacksPanel v-bind="full" />
    <MagusPanel v-if="combat.classHistory.some(({ id }) => id === 'magus')" v-bind="full" />
    <WitchHexes v-bind="shared" />
    <AlchemistPowers v-bind="shared" />
    <AlchemistExtracts v-for="id in extractIds" :key="id" v-bind="shared" :class-id="id" />
    <ActiveSpells v-bind="full" />
    <SpellsPanel v-bind="full" />
    <DefensePanel v-bind="full" />
    <TableSaves v-bind="shared" />
    <MovementPanel v-bind="shared" />
    <TableInventory v-bind="shared" quick />
    <TableNotes v-bind="shared" />
  </div>
</template>
