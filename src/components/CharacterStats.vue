<script setup lang="ts">
import { computed } from 'vue';
import { abilities as abilityIds, abilityNames, type evaluateCharacter } from '../engine/character';
import type { ExplainKey } from '../engine/explain';
import { conditionalAmount, vsText } from '../engine/features';
import ExplainNumber from './ExplainNumber.vue';

type Result = ReturnType<typeof evaluateCharacter>;
const props = defineProps<{
  stats: Result['stats'];
  /** Built or current scores: the dashboard passes the current ones, such as raged Strength. */
  abilities?: Record<keyof Result['abilities'], { score: number | null; modifier: number | null }>;
  /** A line under a score that differs from the built one, such as `18 +4 Rage`. */
  abilityLines?: Partial<Record<keyof Result['abilities'], string>>;
  iterativeAttacks: number[];
  conditionals: Result['conditionals'];
  defenses: Result['defenses'];
  states: Result['states'];
  spellFailure?: number;
  equipment?: Result['equipment'];
}>();
defineEmits<{ toggleState: [id: string] }>();

function signed(value: number | null) {
  return value === null ? '—' : value >= 0 ? `+${value}` : String(value);
}

const targetLabels: Record<string, string> = {
  saves: 'Saves', ac: 'AC', fort: 'Fortitude', ref: 'Reflex', will: 'Will', attack: 'Attack', melee: 'Melee attack',
  ranged: 'Ranged attack', damage: 'Damage', 'melee-damage': 'Melee damage', cmb: 'CMB', cmd: 'CMD', speed: 'Speed', initiative: 'Initiative', hp: 'HP',
};
const lines = computed(() => props.conditionals.filter(({ target }) => !target.startsWith('skill:')).map((entry) =>
  `${targetLabels[entry.target] ?? entry.target} ${conditionalAmount(entry)}${entry.vs === 'always' ? '' : ` ${vsText(entry.vs)}`} (${entry.sources.join(', ')})`));
type Cell = [label: string, value: string | number, note?: string, line?: string, key?: ExplainKey];
const abilityCells = computed<Cell[]>(() => props.abilities ? abilityIds.map((id) => {
  const ability = props.abilities![id];
  return [abilityNames[id], ability.score ?? '—', signed(ability.modifier), props.abilityLines?.[id], `ability:${id}`];
}) : []);
const groups = computed(() => [
  ...(abilityCells.value.length ? [{ name: 'Abilities', cells: abilityCells.value }] : []),
  { name: 'Defense', cells: [
    ['Max HP', props.stats.hp ?? '—', undefined, undefined, 'hp'],
    ['AC', props.stats.ac ?? '—', undefined, undefined, 'ac'],
    ['Touch AC', props.stats.touchAc ?? '—', undefined, undefined, 'touch'],
    ['Flat-footed AC', props.stats.flatFootedAc ?? '—', undefined, undefined, 'flat'],
    ['Fortitude (CON)', signed(props.stats.fort), undefined, undefined, 'fort'],
    ['Reflex (DEX)', signed(props.stats.ref), undefined, undefined, 'ref'],
    ['Will (WIS)', signed(props.stats.will), undefined, undefined, 'will'],
  ] },
  { name: 'Offense', cells: [
    ['Initiative', signed(props.stats.initiative), undefined, undefined, 'initiative'],
    ['Base attack bonus', props.iterativeAttacks.length ? props.iterativeAttacks.map(signed).join('/') : '—', undefined, undefined, 'bab'],
    ['Melee attack', signed(props.stats.melee), undefined, undefined, 'melee'],
    ['Ranged attack', signed(props.stats.ranged), undefined, undefined, 'ranged'],
    ['CMB', signed(props.stats.cmb), undefined, undefined, 'cmb'],
    ['CMD', props.stats.cmd ?? '—', undefined, undefined, 'cmd'],
  ] },
  { name: 'Movement', cells: [
    ['Speed', props.stats.speed === null ? '—' : `${props.stats.speed} ft`, undefined, undefined, 'speed'],
    ['Size', props.stats.size === 'small' ? 'Small' : 'Medium'],
    ...(props.spellFailure ? [['Arcane spell failure', `${props.spellFailure}%`]] : []),
    ...(props.equipment?.magusSpellFailure !== undefined
      ? [['Magus arcane spell failure', `${props.equipment.magusSpellFailure}% for somatic spells`]] : []),
  ] },
] as { name: string; cells: Cell[] }[]);

const attackText = (attacks: number[]) => attacks.map(signed).join('/');
const gearCells = computed<[string, string | number][]>(() => {
  const worn = props.equipment?.worn;
  const load = props.equipment?.load;
  return [
    ...(load && (load.weight || load.limits.light) ? [['Load', load.category === 'over' ? 'Over heavy load'
      : `${load.category[0].toUpperCase()}${load.category.slice(1)}`] as [string, string]] : []),
    ...(worn ? [['Armor check penalty', worn.checkPenalty < 0 ? `-${-worn.checkPenalty}` : 0] as [string, number]] : []),
    ...(worn?.maxDex === undefined ? [] : [['Max Dex bonus', `+${worn.maxDex}`] as [string, string]]),
  ];
});
</script>

<template>
  <div class="stat-block">
    <div v-if="states.length" class="state-toggles">
      <button v-for="state in states" :key="state.id" class="button button-secondary" type="button"
        :class="{ 'state-choice': state.parent }" :aria-pressed="state.active" @click="$emit('toggleState', state.id)">
        {{ state.parent || state.active ? state.name : `Not ${state.name.toLowerCase()}` }}
      </button>
    </div>
    <section v-for="group in groups" :key="group.name" class="stat-group" :aria-label="group.name">
      <h3 class="stat-subhead">{{ group.name }}</h3>
      <dl class="stat-grid">
        <div v-for="[label, value, note, line, key] in group.cells" :key="label">
          <dt>{{ label }}</dt><dd><ExplainNumber v-if="key" :k="key" :label="label" :none="value === '—'">{{ value }}</ExplainNumber><template v-else>{{ value }}</template></dd><small v-if="note" class="stat-note">{{ note }}</small>
          <small v-if="line" class="stat-note stat-line">{{ line }}</small>
        </div>
      </dl>
    </section>
    <section v-if="gearCells.length" class="stat-group" aria-label="Gear">
      <h3 class="stat-subhead">Gear</h3>
      <dl class="stat-grid">
        <div v-for="[label, value] in gearCells" :key="label"><dt>{{ label }}</dt><dd>{{ value }}</dd></div>
      </dl>
    </section>
    <p v-if="equipment?.armor?.needsAdept" class="defense-line" data-testid="armor-needs-adept">Needs {{ equipment.armor.needsAdept }}</p>
    <p v-for="note in equipment?.armor?.notes ?? []" :key="note" class="defense-line">{{ note }}</p>
    <p v-if="equipment?.bardSpellFailure !== undefined" class="defense-line">Bard spells: {{ equipment.bardSpellFailure }}% (light armor ignored)</p>
    <div v-if="equipment?.weapons.length" class="weapon-lines">
      <h3>Weapons</h3>
      <ul class="conditional-list weapon-list">
        <li v-for="line in equipment.weapons" :key="line.key">
          {{ line.name }} {{ attackText(line.attacks) }} ({{ line.damage }}, {{ line.critical }})
          <span v-if="line.notes.length" class="weapon-notes">{{ line.notes.join(' · ') }}</span>
        </li>
      </ul>
    </div>
    <ul v-if="lines.length" class="conditional-list">
      <li v-for="line in lines" :key="line">{{ line }}</li>
    </ul>
    <p v-if="defenses.length" class="defense-line"><strong>Defenses and senses:</strong> {{ defenses.map(({ label }) => label).join(', ') }}</p>
  </div>
</template>
