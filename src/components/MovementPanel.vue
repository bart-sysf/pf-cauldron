<script setup lang="ts">
import { computed } from 'vue';
import { movement } from '../engine/combat';
import { canRide, evaluateCompanion } from '../engine/companion';
import type { TableSession } from '../engine/character';
import { signed, useTable, type TableProps } from './useTable';

const props = defineProps<TableProps>();
const { state, commit } = useTable(props);

const flags = computed(() => props.result.progression.combatFlags);
const terrain = computed(() => state.value.difficultTerrain === true);

// Riding
const mounted = computed(() => state.value.mounted);
const companion = computed(() => evaluateCompanion(props.catalog, props.choices, props.result));
const rideable = computed(() => canRide(companion.value, props.result.stats.size));
const ridingCompanion = computed(() => mounted.value?.mount === 'companion' && rideable.value);
const mountSpeed = computed(() => ridingCompanion.value ? companion.value!.speed.land : mounted.value?.speed ?? 50);
const moves = computed(() => mounted.value
  ? movement(mountSpeed.value, new Set(), terrain.value, false)
  : movement(props.result.stats.speed, flags.value, terrain.value, props.result.equipment.armor?.category === 'heavy'));
const riding = computed(() => mounted.value
  ? `${ridingCompanion.value ? `Riding ${companion.value!.name}` : 'Riding a mount'}: speed ${mountSpeed.value} ft.` : '');
function setMounted(next: TableSession['mounted']) {
  const { mounted: _old, ...rest } = state.value;
  commit(next ? { ...rest, mounted: next } : rest);
}
function toggleMounted() {
  setMounted(mounted.value ? undefined : rideable.value ? { mount: 'companion' } : { mount: 'other', speed: 50 });
}
function chooseMount(kind: 'companion' | 'other') {
  setMounted(kind === 'companion' ? { mount: 'companion', ...(mounted.value?.move ? { move: mounted.value.move } : {}) }
    : { mount: 'other', speed: mounted.value?.speed ?? 50, ...(mounted.value?.move ? { move: mounted.value.move } : {}) });
}
function setSpeed(event: Event) {
  const value = Number((event.target as HTMLInputElement).value);
  if (!Number.isInteger(value) || value < 5 || value > 120 || mounted.value?.mount !== 'other') return;
  setMounted({ ...mounted.value, speed: value });
}
const mountMoves = [
  { id: undefined, label: 'Up to speed' }, { id: 'double', label: 'Double move' }, { id: 'run', label: 'Running' },
] as const;
function setMove(move: 'double' | 'run' | undefined) {
  if (!mounted.value) return;
  const { move: _move, ...rest } = mounted.value;
  setMounted(move ? { ...rest, move } : rest);
}

const basis = computed(() => {
  if (mounted.value) return riding.value;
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
    <div class="setting-row mounted-row" :class="{ on: mounted }">
      <div class="setting-text">
        <strong id="mounted-label">Mounted</strong>
        <span class="section-note">Move at your mount's speed</span>
      </div>
      <button type="button" class="switch" :aria-pressed="mounted !== undefined" aria-labelledby="mounted-label" @click="toggleMounted">{{ mounted ? 'On' : 'Off' }}</button>
    </div>
    <template v-if="mounted">
      <fieldset class="mount-choice" role="radiogroup">
        <legend>Mount</legend>
        <label v-if="rideable && companion" class="check-row">
          <input type="radio" name="mount" :checked="ridingCompanion" @change="chooseMount('companion')" />
          {{ companion.name }} ({{ companion.speed.land }} ft.)
        </label>
        <label class="check-row">
          <input type="radio" name="mount" :checked="!ridingCompanion" @change="chooseMount('other')" />
          Other mount
        </label>
        <label v-if="!ridingCompanion" class="inline-field mount-speed">Speed (ft.)
          <input type="number" inputmode="numeric" min="5" max="120" step="5" :value="mountSpeed" @change="setSpeed" />
        </label>
      </fieldset>
      <div class="mount-move">
        <span id="mount-move-label" class="mount-move-label">Mount moves this turn</span>
        <div class="seg" role="group" aria-labelledby="mount-move-label">
          <button v-for="entry in mountMoves" :key="entry.label" type="button" :aria-pressed="mounted.move === entry.id" @click="setMove(entry.id)">{{ entry.label }}</button>
        </div>
      </div>
    </template>
  </section>
</template>
