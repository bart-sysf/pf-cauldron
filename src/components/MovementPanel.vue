<script setup lang="ts">
import { computed, ref } from 'vue';
import { movement } from '../engine/combat';
import { mountInfo, rideableMounts, terrains, travelPace, travelPaths, type MountInfo, type TravelPath } from '../engine/mounts';
import { canRide, evaluateCompanion } from '../engine/companion';
import type { TableSession } from '../engine/character';
import ExplainNumber from './ExplainNumber.vue';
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
const riderSize = computed(() => props.result.stats.size === 'small' ? 'small' : 'medium');
/** Equipped owned animals this character can ride. */
const ownedMounts = computed(() => rideableMounts(props.catalog, props.choices.inventory, riderSize.value));
/** The chosen owned mount; undefined once it is sold, stored or dropped, which falls back to "Other mount". */
const ownedMount = computed(() => mounted.value?.mount === 'other' && mounted.value.key
  ? mountInfo(props.catalog, props.choices.inventory, mounted.value.key) : undefined);
const mountSpeed = computed(() => ridingCompanion.value ? companion.value!.speed.land : ownedMount.value?.speed ?? mounted.value?.speed ?? 50);
const runTriple = computed(() => mounted.value ? Boolean(ownedMount.value?.runTriple) : props.result.equipment.armor?.category === 'heavy');
const moves = computed(() => mounted.value
  ? movement(mountSpeed.value, new Set(), terrain.value, runTriple.value)
  : movement(props.result.stats.speed, flags.value, terrain.value, runTriple.value));
const mountName = computed(() => ridingCompanion.value ? companion.value!.name : ownedMount.value?.name);
const riding = computed(() => mounted.value ? `${mountName.value ? `Riding ${mountName.value}` : 'Riding a mount'}: speed ${mountSpeed.value} ft.` : '');
function mountLabel(mount: MountInfo) {
  const extra = [mount.fly ? `fly ${mount.fly.speed} ft.${mount.fly.maneuver ? ` ${mount.fly.maneuver}` : ''}` : '', mount.climb ? `climb ${mount.climb} ft.` : '']
    .filter(Boolean);
  return `${mount.name} (${[`${mount.speed} ft.`, ...extra].join(', ')})`;
}
const mountNotes = computed(() => {
  const mount = ownedMount.value;
  if (!mount) return [];
  return [
    ...(mount.grounded ? ["Can't fly in this barding."] : []),
    ...(mount.combatTrained ? [] : ['Not combat trained: controlling it in a fight takes a DC 20 Ride check each round.']),
    ...(mount.exoticSaddle ? ['Needs an exotic saddle.'] : []),
  ];
});
function setMounted(next: TableSession['mounted']) {
  const { mounted: _old, ...rest } = state.value;
  commit(next ? { ...rest, mounted: next } : rest);
}
function toggleMounted() {
  setMounted(mounted.value ? undefined : rideable.value ? { mount: 'companion' } : { mount: 'other', speed: 50 });
}
function chooseMount(kind: 'companion' | 'other', key?: string) {
  const move = mounted.value?.move ? { move: mounted.value.move } : {};
  if (kind === 'companion') setMounted({ mount: 'companion', ...move });
  // An owned mount keeps the last typed speed, so "Other mount" can fall back to it.
  else if (key) setMounted({ mount: 'other', key, ...(mounted.value?.speed ? { speed: mounted.value.speed } : {}), ...move });
  else setMounted({ mount: 'other', speed: mounted.value?.speed ?? 50, ...move });
}
function setSpeed(event: Event) {
  const value = Number((event.target as HTMLInputElement).value);
  if (!Number.isInteger(value) || value < 5 || value > 120 || mounted.value?.mount !== 'other') return;
  const { key: _key, ...rest } = mounted.value;
  setMounted({ ...rest, speed: value });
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
    { id: 'run', label: (!mounted.value && flags.value.has('no-run')) || m.run === 0 ? 'Run' : `Run ×${runTriple.value ? 3 : 4}`, ...feet(m.run) },
    { id: 'charge', label: 'Charge', ...feet(m.charge, 'straight line') },
  ];
});
const step = computed(() => `5-foot step: ${moves.value.step ? 'yes' : 'no'} · Climb and swim ${moves.value.climb} ft with a check`);

// Overland travel: local only, not saved.
const travelTerrain = ref('plains');
const travelPath = ref<TravelPath>('road');
const travelSpeed = computed(() => mounted.value ? mountSpeed.value : props.result.stats.speed);
const miles = (value: number) => `${Number(value.toFixed(2))} ${value === 1 ? 'mile' : 'miles'}`;
const pace = computed(() => travelSpeed.value ? travelPace(travelSpeed.value, travelTerrain.value, travelPath.value) : undefined);
const travelNotes = computed(() => mounted.value
  ? ['A mount can hustle, but it takes lethal damage and becomes fatigued.',
    "In a forced march, the mount's Constitution checks fail automatically and the damage is lethal."]
  : ['Hustling a second hour deals 1 nonlethal damage, doubling each hour after; it makes you fatigued.',
    'Each hour past 8 needs a Constitution check (DC 10 + 2 per extra hour); failure deals 1d6 nonlethal damage and fatigue.']);
function toggleTerrain() {
  commit({ ...state.value, difficultTerrain: !terrain.value });
}
</script>

<template>
  <section class="table-panel movement-panel" aria-labelledby="movement-heading">
    <div class="panel-heading">
      <h2 id="movement-heading">Movement</h2>
      <span v-if="basis" class="section-note"><ExplainNumber k="speed" :label="`Speed ${result.stats.speed} ft`" :none="mounted !== undefined || result.stats.speed === null">{{ basis }}</ExplainNumber></span>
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
    <div class="overland" role="group" aria-labelledby="overland-heading">
      <h3 id="overland-heading" class="overland-heading">Overland travel</h3>
      <div class="overland-fields">
        <div class="field">
          <label for="overland-terrain">Terrain</label>
          <select id="overland-terrain" v-model="travelTerrain">
            <option v-for="entry in terrains" :key="entry.id" :value="entry.id">{{ entry.name }}</option>
          </select>
        </div>
        <div class="field">
          <label for="overland-path">Path</label>
          <select id="overland-path" v-model="travelPath">
            <option v-for="entry in travelPaths" :key="entry.id" :value="entry.id">{{ entry.name }}</option>
          </select>
        </div>
      </div>
      <template v-if="pace">
        <p class="overland-pace" data-testid="overland-walk">Walk: {{ miles(pace.walkHour) }} an hour, {{ miles(pace.walkDay) }} a day (8 hours)</p>
        <p class="overland-pace" data-testid="overland-hustle">Hustle: {{ miles(pace.hustleHour) }} an hour</p>
      </template>
      <p v-for="note in travelNotes" :key="note" class="section-note">{{ note }}</p>
    </div>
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
        <label v-for="mount in ownedMounts" :key="mount.key" class="check-row">
          <input type="radio" name="mount" :checked="ownedMount?.key === mount.key" @change="chooseMount('other', mount.key)" />
          {{ mountLabel(mount) }}
        </label>
        <label class="check-row">
          <input type="radio" name="mount" :checked="!ridingCompanion && !ownedMount" @change="chooseMount('other')" />
          Other mount
        </label>
        <label v-if="!ridingCompanion && !ownedMount" class="inline-field mount-speed">Speed (ft.)
          <input type="number" inputmode="numeric" min="5" max="120" step="5" :value="mountSpeed" @change="setSpeed" />
        </label>
      </fieldset>
      <p v-for="note in mountNotes" :key="note" class="section-note mount-note">{{ note }}</p>
      <div class="mount-move">
        <span id="mount-move-label" class="mount-move-label">Mount moves this turn</span>
        <div class="seg" role="group" aria-labelledby="mount-move-label">
          <button v-for="entry in mountMoves" :key="entry.label" type="button" :aria-pressed="mounted.move === entry.id" @click="setMove(entry.id)">{{ entry.label }}</button>
        </div>
      </div>
    </template>
  </section>
</template>
