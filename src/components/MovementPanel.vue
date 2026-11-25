<script setup lang="ts">
import { computed } from 'vue';
import { movement } from '../engine/combat';
import { signed, useTable, type TableProps } from './useTable';

const props = defineProps<TableProps>();
const { state, commit } = useTable(props);

const flags = computed(() => props.result.progression.combatFlags);
const terrain = computed(() => state.value.difficultTerrain === true);
const moves = computed(() => movement(props.result.stats.speed, flags.value, terrain.value, props.result.equipment.armor?.category === 'heavy'));
const basis = computed(() => {
  const info = props.result.progression.speedInfo;
  if (info.base === null) return '';
  const parts = [`Base ${info.base} ft`, ...info.parts.map(({ source, value }) => `${source} ${signed(value)}`)];
  if (info.slowed) parts.push(`${info.slowed.source} ${signed(info.slowed.amount)}`);
  if (flags.value.has('half-speed')) parts.push('half speed');
  return parts.join(' · ');
});
const cells = computed(() => {
  const m = moves.value;
  const feet = (value: number, note?: string) => ({ value: value > 0 ? `${value} ft` : 'Not now', note: value > 0 ? note : undefined });
  return [
    { id: 'move', label: 'Move', ...feet(m.move) },
    { id: 'double', label: 'Double move', ...feet(m.double) },
    { id: 'run', label: flags.value.has('no-run') || m.run === 0 ? 'Run' : `Run ×${props.result.equipment.armor?.category === 'heavy' ? 3 : 4}`, ...feet(m.run) },
    { id: 'charge', label: 'Charge', ...feet(m.charge, 'straight line') },
  ];
});
const step = computed(() => `5-foot step: ${moves.value.step ? 'yes' : 'no'} · Climb and swim ${moves.value.climb} ft with a check`);
function toggleTerrain() {
  commit({ ...state.value, difficultTerrain: !terrain.value });
}
</script>

<template>
  <section class="table-panel movement-panel" aria-labelledby="movement-heading">
    <div class="panel-heading">
      <h2 id="movement-heading">Movement</h2>
      <span v-if="basis" class="section-note">{{ basis }}</span>
    </div>
    <p v-if="moves.noMove" class="section-note movement-note">You can't move while grappled.</p>
    <p v-else-if="moves.prone" class="section-note movement-note">Prone: crawl 5 ft as a move action, or stand up as a move action</p>
    <ul class="movement-grid">
      <li v-for="cell in cells" :key="cell.id" :class="{ none: cell.value === 'Not now' }">
        <span class="cell-label">{{ cell.label }}</span>
        <strong>{{ cell.value }}</strong>
        <small v-if="cell.note">{{ cell.note }}</small>
      </li>
    </ul>
    <p class="section-note">{{ step }}</p>
    <div class="setting-row terrain-row" :class="{ on: terrain }">
      <div class="setting-text">
        <strong id="terrain-label">Difficult terrain</strong>
        <span class="section-note">{{ terrain ? 'Every square costs double. No running, charging or 5-foot step.' : 'Rubble, undergrowth, deep snow, shallow water.' }}</span>
      </div>
      <button type="button" class="switch" :aria-pressed="terrain" aria-labelledby="terrain-label" @click="toggleTerrain">{{ terrain ? 'On' : 'Off' }}</button>
    </div>
  </section>
</template>
