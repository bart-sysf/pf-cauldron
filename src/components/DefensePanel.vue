<script setup lang="ts">
import { computed } from 'vue';
import { panelLine, situationalLines } from '../engine/features';
import ConditionalLines from './ConditionalLines.vue';
import ExplainNumber from './ExplainNumber.vue';
import { tone, type CombatProps } from './useCombat';
import { signed } from './useTable';

const props = defineProps<CombatProps>();

const stats = computed(() => props.combat.stats);
const plain = computed(() => props.combat.plain.stats);
const main = computed(() => [
  { id: 'ac' as const, label: 'AC', value: stats.value.ac, tone: tone(stats.value.ac, plain.value.ac) },
  { id: 'touch' as const, label: 'Touch', value: stats.value.touchAc, tone: tone(stats.value.touchAc, plain.value.touchAc) },
  { id: 'flat' as const, label: 'Flat-footed', value: stats.value.flatFootedAc, tone: tone(stats.value.flatFootedAc, plain.value.flatFootedAc) },
  { id: 'cmd' as const, label: 'CMD', value: stats.value.cmd, tone: tone(stats.value.cmd, plain.value.cmd) },
]);
const more = computed(() => [
  { id: 'cmb' as const, label: 'CMB', value: stats.value.cmb, text: signed(stats.value.cmb), tone: tone(stats.value.cmb, plain.value.cmb) },
  { id: 'initiative' as const, label: 'Init', value: stats.value.initiative, text: signed(stats.value.initiative), tone: tone(stats.value.initiative, plain.value.initiative) },
  { id: 'speed' as const, label: 'Speed', value: stats.value.speed, text: stats.value.speed === null ? '—' : `${stats.value.speed} ft`, tone: tone(stats.value.speed, plain.value.speed) },
]);
/** Lines of the other numbers: all bonuses to AC apart from the prone ones, CMD without maneuvers, initiative and speed. */
const lines = computed(() => situationalLines(props.combat.trace.conditionals.filter(({ maneuvers }) => !maneuvers),
  ['ac', 'cmd', 'initiative', 'speed']).filter(({ target, sources }) => !(target === 'ac' && sources.length === 1 && sources[0] === 'Prone'))
  .map((line) => panelLine(line)));
const flags = computed(() => props.combat.combatFlags);
const denied = computed(() => flags.value.has('denied-dex') || (flags.value.has('flat-footed') && !props.combat.uncannyDodge));
const situational = computed(() => {
  const lines: string[] = [];
  if (props.combat.uncannyDodge) lines.push('Uncanny dodge: you keep your Dex bonus to AC when caught flat-footed or attacked by an unseen foe.');
  const armor = props.combat.equipment.armor;
  if (armor?.needsAdept) lines.push(`Needs ${armor.needsAdept}`);
  lines.push(...armor?.notes ?? []);
  const prone = props.combat.conditionals.filter(({ target, vs, sources }) => target === 'ac' && vs.startsWith('against ') && sources.length === 1 && sources[0] === 'Prone');
  if (flags.value.has('prone') && prone.length) {
    lines.push(prone.map(({ value, vs }, index) => `${signed(value)}${index === 0 ? ' AC' : ''} ${vs}`).join(', '));
  }
  for (const { kind, label } of props.combat.defenses) {
    if (kind === 'dr' || kind === 'sr' || kind === 'resist' || kind === 'immunity') lines.push(label);
  }
  if (denied.value) lines.push('You lose your Dex bonus to AC and Dodge');
  return lines;
});
</script>

<template>
  <section class="table-panel" aria-labelledby="defense-heading">
    <h2 id="defense-heading">Defense</h2>
    <ul class="defense-grid">
      <li v-for="cell in main" :key="cell.id" :class="cell.tone">
        <span class="cell-label">{{ cell.label }}</span>
        <strong><ExplainNumber :k="cell.id" :label="cell.label" :none="cell.value === null">{{ cell.value ?? '—' }}</ExplainNumber></strong>
      </li>
    </ul>
    <ul class="defense-row">
      <li v-for="cell in more" :key="cell.id" :class="cell.tone">
        <span class="cell-label">{{ cell.label }}</span>
        <strong><ExplainNumber :k="cell.id" :label="cell.label" :none="cell.value === null">{{ cell.text }}</ExplainNumber></strong>
      </li>
    </ul>
    <ul v-if="situational.length" class="skill-situational">
      <li v-for="line in situational" :key="line">{{ line }}</li>
    </ul>
    <ConditionalLines :lines="lines" />
  </section>
</template>
