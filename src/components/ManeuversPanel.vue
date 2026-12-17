<script setup lang="ts">
import { computed } from 'vue';
import { conditionalAmount, panelLine, situationalLines, vsText } from '../engine/features';
import ConditionalLines from './ConditionalLines.vue';
import ExplainNumber from './ExplainNumber.vue';
import type { CombatProps } from './useCombat';
import { signed } from './useTable';

const props = defineProps<CombatProps>();

const capital = (text: string) => text.replace(/^./, (first) => first.toUpperCase());
const views = computed(() => props.combat.maneuvers);
const special = computed(() => views.value.filter(({ special }) => special));
const stats = computed(() => props.combat.stats);
const numbers = (cmb: number | null, cmd: number | null) => `CMB ${cmb === null ? '—' : signed(cmb)} · CMD ${cmd ?? '—'}`;
const closing = computed(() => {
  if (special.value.length === views.value.length) return '';
  const base = `${special.value.length ? 'Others' : 'All maneuvers'}: ${numbers(stats.value.cmb, stats.value.cmd)}`;
  return `${base} · provoke an attack of opportunity`;
});
const lineText = (line: ReturnType<typeof situationalLines>[number]) =>
  `${conditionalAmount(line)} ${line.target.toUpperCase()} ${vsText(line.vs)} · ${line.sources.join(', ')}`;
const general = computed(() => situationalLines(props.combat.trace.conditionals.filter(({ maneuvers }) => !maneuvers), ['cmb']).map((line) => panelLine(line, undefined)));
</script>

<template>
  <section class="table-panel maneuvers-panel" aria-labelledby="maneuvers-heading">
    <h2 id="maneuvers-heading">Maneuvers</h2>
    <ul v-if="special.length" class="maneuver-list">
      <li v-for="view in special" :key="view.id" class="maneuver-row">
        <span class="maneuver-name">{{ capital(view.name) }}</span>
        <span class="maneuver-numbers">
          CMB <strong><ExplainNumber :k="`maneuver:${view.id}:cmb`" :label="`${view.name} CMB`" :none="view.cmb === null">{{ view.cmb === null ? '—' : signed(view.cmb) }}</ExplainNumber></strong>
          · CMD <strong><ExplainNumber :k="`maneuver:${view.id}:cmd`" :label="`${view.name} CMD`" :none="view.cmd === null">{{ view.cmd ?? '—' }}</ExplainNumber></strong>
        </span>
        <span v-if="view.safe" class="maneuver-safe">Doesn't provoke</span>
        <ul v-if="view.lines.length" class="skill-situational maneuver-lines">
          <li v-for="line in view.lines" :key="lineText(line)">{{ lineText(line) }}</li>
        </ul>
      </li>
    </ul>
    <p v-if="closing" class="section-note">{{ closing }}</p>
    <p class="section-note">Disarm, sunder and trip also add the attack bonuses of the weapon you use.</p>
    <ConditionalLines :lines="general" />
  </section>
</template>
