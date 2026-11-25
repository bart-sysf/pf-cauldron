<script setup lang="ts">
import { computed } from 'vue';
import { setTrackTurns } from '../engine/session';
import type { CharacterChoices } from '../engine/character';
import { useTheme, type Theme } from './useTheme';
import { flash } from './useFlash';
import type { TableProps } from './useTable';

const props = defineProps<TableProps>();
const { theme, setTheme } = useTheme();
const themes: { id: Theme; label: string }[] = [{ id: 'system', label: 'System' }, { id: 'light', label: 'Light' }, { id: 'dark', label: 'Dark' }];

const locked = computed(() => props.session.status === 'conflict');
const name = computed(() => props.choices.name.trim() || 'Unnamed character');
const house = computed(() => props.choices.house ?? {});
const trackTurns = computed(() => props.choices.trackTurns !== false);
const taps = computed(() => props.choices.optionTaps ?? 'cycle');

function save() {
  void props.session.flush();
}
function setHouse(rule: 'freeAmmo' | 'fullHpRest', on: boolean, messages: [string, string]) {
  if (locked.value) return;
  props.session.choices.house = { ...house.value, [rule]: on };
  save();
  flash(messages[on ? 0 : 1]);
}
const rules = [
  { id: 'freeAmmo', name: 'Basic ammunition is free',
    hint: "Plain arrows, bolts and bullets cost nothing in the Shop and aren't used up. Magic, masterwork and special-material ammunition still count.",
    messages: ['Basic ammunition is free', 'Basic ammunition counts again'] as [string, string] },
  { id: 'fullHpRest', name: 'Resting restores full HP',
    hint: 'Rest heals all damage instead of 1 HP per level. The Rest sheet skips the choice of rest.',
    messages: ['Resting restores full HP', 'Resting heals by level again'] as [string, string] },
] as const;

function toggleTurns() {
  if (locked.value) return;
  const next = setTrackTurns(props.choices as CharacterChoices, !trackTurns.value);
  props.session.choices.trackTurns = next.trackTurns;
  props.session.choices.session = next.session;
  save();
  flash(next.trackTurns === false ? 'Turns off · everything stays on until you turn it off' : 'Turns and rounds tracked');
}
const tapModes = [
  { id: 'cycle', name: 'Tap for this turn, again to keep on', detail: 'Tap once: on until your next turn. Tap again: kept on. A third tap: off. A long press keeps it on straight away.',
    message: 'Options: tap for this turn, again to keep on' },
  { id: 'turn', name: 'This turn only', detail: 'Every tap turns an option on until your next turn. Nothing stays on.', message: 'Options: this turn only' },
  { id: 'kept', name: 'Keep on only', detail: 'A tap turns an option on until you tap it off. Start my turn leaves options alone.', message: 'Options: keep on only' },
] as const;
function chooseTaps(id: 'cycle' | 'turn' | 'kept') {
  if (locked.value) return;
  props.session.choices.optionTaps = id;
  save();
  flash(tapModes.find((mode) => mode.id === id)!.message);
}
</script>

<template>
  <div class="editor-heading">
    <div><h1 id="character-view-heading" tabindex="-1">Settings</h1></div>
  </div>
  <div class="settings-stack">
    <section class="table-panel" aria-labelledby="house-heading">
      <div class="panel-heading">
        <h2 id="house-heading">House rules</h2>
        <span class="section-note">For {{ name }}</span>
      </div>
      <p class="section-note">Rules your table plays differently from the Core Rulebook. They are saved with this character and travel with it.</p>
      <ul class="setting-list">
        <li v-for="rule in rules" :key="rule.id" class="setting-row" :class="{ on: house[rule.id] }">
          <div class="setting-text">
            <strong :id="`rule-${rule.id}`">{{ rule.name }}</strong>
            <span class="section-note">{{ rule.hint }}</span>
          </div>
          <button type="button" class="switch" :aria-pressed="Boolean(house[rule.id])" :aria-labelledby="`rule-${rule.id}`"
            @click="setHouse(rule.id, !house[rule.id], rule.messages)">{{ house[rule.id] ? 'On' : 'Off' }}</button>
        </li>
      </ul>
    </section>

    <section class="table-panel" aria-labelledby="combat-options-heading">
      <div class="panel-heading">
        <h2 id="combat-options-heading">Combat options</h2>
        <span class="section-note">For {{ name }}</span>
      </div>
      <ul class="setting-list">
        <li class="setting-row" :class="{ on: trackTurns }">
          <div class="setting-text">
            <strong id="rule-track-turns">Track turns and rounds</strong>
            <span class="section-note">Start encounter, Start my turn, durations in rounds and ongoing damage. Off: every option and effect simply stays on until you turn it off.</span>
          </div>
          <button type="button" class="switch" :aria-pressed="trackTurns" aria-labelledby="rule-track-turns" @click="toggleTurns">{{ trackTurns ? 'On' : 'Off' }}</button>
        </li>
      </ul>
      <template v-if="trackTurns">
        <p class="section-note taps-intro" id="taps-intro">What a tap on Power Attack, Flanking or Charge does.</p>
        <div class="tap-modes" role="radiogroup" aria-labelledby="taps-intro">
          <label v-for="mode in tapModes" :key="mode.id" class="tap-mode" :class="{ on: taps === mode.id }">
            <input type="radio" name="option-taps" :value="mode.id" :checked="taps === mode.id" @change="chooseTaps(mode.id)" />
            <span><strong>{{ mode.name }}</strong><small>{{ mode.detail }}</small></span>
          </label>
        </div>
      </template>
      <p v-else class="section-note taps-intro">Tap modes need turns. A tap turns an option on or off.</p>
    </section>

    <section class="table-panel" aria-labelledby="appearance-heading">
      <div class="panel-heading">
        <h2 id="appearance-heading">Appearance</h2>
        <span class="section-note">This browser</span>
      </div>
      <div class="seg settings-seg" role="group" aria-label="Appearance">
        <button v-for="option in themes" :key="option.id" type="button" :aria-pressed="theme === option.id" @click="setTheme(option.id)">{{ option.label }}</button>
      </div>
      <p class="section-note">Also in the ⋯ menu. System follows your device.</p>
    </section>
  </div>
</template>
