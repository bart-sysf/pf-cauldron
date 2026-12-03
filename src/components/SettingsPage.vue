<script setup lang="ts">
import { computed, ref } from 'vue';
import { characterHref } from '../engine/character-sections';
import { setTrackTurns } from '../engine/session';
import { type CharacterChoices } from '../engine/character';
import { useTheme, type Theme } from './useTheme';
import { flash } from './useFlash';
import type { TableProps } from './useTable';
import { useInventory } from './useInventory';

const props = defineProps<TableProps & { characterId: string }>();
const { theme, setTheme } = useTheme();
const themes: { id: Theme; label: string }[] = [{ id: 'system', label: 'System' }, { id: 'light', label: 'Light' }, { id: 'dark', label: 'Dark' }];

const locked = computed(() => props.session.status === 'conflict');
const sourcesHref = computed(() => characterHref({ mode: 'character-sources' }, props.characterId));
const snapshotsHref = computed(() => characterHref({ mode: 'snapshots' }, props.characterId));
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
const rarities = [
  { id: 'emerging', name: 'Emerging guns', detail: "Exotic weapons at full price. The book's default." },
  { id: 'commonplace', name: 'Commonplace guns', detail: "Martial weapons. Early firearms and their ammunition cost 25%." },
  { id: 'everywhere', name: 'Guns everywhere', detail: 'Simple weapons. All firearms and their ammunition cost 10%.' },
] as const;
const firearmsAvailable = computed(() => !props.choices.disabledSources?.includes('uc'));
const rarity = computed(() => props.choices.house?.firearms ?? 'emerging');
function chooseRarity(id: (typeof rarities)[number]['id']) {
  if (locked.value) return;
  const { firearms: _firearms, ...rest } = house.value ?? {};
  props.session.choices.house = id === 'emerging' ? rest : { ...rest, firearms: id };
  save();
  flash(`Firearms: ${rarities.find((mode) => mode.id === id)!.name}`);
}
const rules = [
  { id: 'freeAmmo', name: 'Basic ammunition is free',
    hint: "Plain arrows, bolts and bullets cost nothing in the Shop and aren't used up. Magic, masterwork and special-material ammunition still count. Firearm ammunition always counts.",
    messages: ['Basic ammunition is free', 'Basic ammunition counts again'] as [string, string] },
  { id: 'fullHpRest', name: 'Resting restores full HP',
    hint: 'Rest heals all damage instead of 1 HP per level. The Rest sheet skips the choice of rest.',
    messages: ['Resting restores full HP', 'Resting heals by level again'] as [string, string] },
] as const;

const shop = useInventory(props);
const { inventory, debt, sellMode, sellPercent } = shop;
const shopHref = computed(() => characterHref({ mode: 'shop' }, props.characterId));
const sellModes = [
  { id: 'half', label: 'Half', message: 'Gear sells for half the listed price' },
  { id: 'full', label: 'Full', message: 'Gear sells for the full listed price' },
  { id: 'custom', label: 'Custom', message: '' },
] as const;
function toggleDebt() {
  if (locked.value) return;
  const on = !debt.value;
  shop.toggleDebt(on);
  flash(on ? 'Debt allowed · the balance may go below 0' : 'Debt off · the balance stays at 0 or more');
}
function chooseSell(mode: 'half' | 'full' | 'custom') {
  if (locked.value) return;
  shop.chooseSell(mode);
  flash(sellModes.find(({ id }) => id === mode)!.message || `Gear sells for ${sellPercent.value}% of the listed price`);
}
const customPercent = ref<number | undefined>();
function setCustom(event: Event) {
  const value = Number((event.target as HTMLInputElement).value);
  customPercent.value = value;
  if (!locked.value && Number.isInteger(value) && value >= 0 && value <= 100) shop.chooseSell('custom', value);
}

function toggleTurns() {
  if (locked.value) return;
  const next = setTrackTurns(props.catalog, props.choices as CharacterChoices, !trackTurns.value);
  props.session.choices.trackTurns = next.trackTurns;
  props.session.choices.activeStates = next.activeStates;
  props.session.choices.session = next.session;
  save();
  flash(next.trackTurns === false ? 'Turns off · manage combat options manually' : 'Turns and rounds tracked');
}
const returnComponents = computed(() => props.choices.returnComponents !== false);
function toggleReturnComponents() {
  if (locked.value) return;
  props.session.choices.returnComponents = !returnComponents.value;
  save();
  flash(props.session.choices.returnComponents ? 'Restored spells return their components' : 'Restored spells keep their components used');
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
    <div>
      <h1 id="character-view-heading" tabindex="-1">Settings</h1>
      <p class="section-note">Rules sources and homebrew are on the <a :href="sourcesHref">Sources page</a>, and saved versions on the <a :href="snapshotsHref">Snapshots page</a>.</p>
    </div>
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
            <span class="section-note">Start encounter, Start my turn, durations in rounds and ongoing damage. With tracking off, manage combat options and durations manually.</span>
          </div>
          <button type="button" class="switch" :aria-pressed="trackTurns" aria-labelledby="rule-track-turns" @click="toggleTurns">{{ trackTurns ? 'On' : 'Off' }}</button>
        </li>
        <li class="setting-row" :class="{ on: returnComponents }">
          <div class="setting-text">
            <strong id="rule-return-components">Return components when you restore a spell</strong>
            <span class="section-note">Restoring a cast spell gives its material components back to the inventory.</span>
          </div>
          <button type="button" class="switch" :aria-pressed="returnComponents" aria-labelledby="rule-return-components" @click="toggleReturnComponents">{{ returnComponents ? 'On' : 'Off' }}</button>
        </li>
      </ul>
      <template v-if="firearmsAvailable">
        <p id="firearms-intro" class="section-note taps-intro">Firearms: how common guns are in your campaign.</p>
        <div class="tap-modes" role="radiogroup" aria-labelledby="firearms-intro">
          <label v-for="mode in rarities" :key="mode.id" class="tap-mode" :class="{ on: rarity === mode.id }">
            <input type="radio" name="firearm-rarity" :value="mode.id" :checked="rarity === mode.id" @change="chooseRarity(mode.id)" />
            <span><strong>{{ mode.name }}</strong><small>{{ mode.detail }}</small></span>
          </label>
        </div>
      </template>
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

    <section class="table-panel" aria-labelledby="shop-settings-heading">
      <div class="panel-heading">
        <h2 id="shop-settings-heading">Shop</h2>
        <span class="section-note">For {{ name }}</span>
      </div>
      <p v-if="!inventory" class="section-note error prereq-note">Set starting gold in the <a :href="shopHref">Shop</a> first. Debt and the sell rate are saved with the gold.</p>
      <template v-else>
        <ul class="setting-list">
          <li class="setting-row" :class="{ on: debt }">
            <div class="setting-text">
              <strong id="rule-debt">Allow debt</strong>
              <span class="section-note">The balance may go below 0 gp. Choosing Buy with debt in the Shop turns this on.</span>
            </div>
            <button type="button" class="switch" :aria-pressed="debt" aria-labelledby="rule-debt" @click="toggleDebt">{{ debt ? 'On' : 'Off' }}</button>
          </li>
        </ul>
        <p class="section-note taps-intro" id="sell-intro">What gear sells for. Half follows the rules; trade goods always sell at full price.</p>
        <div class="seg settings-seg" role="group" aria-labelledby="sell-intro">
          <button v-for="mode in sellModes" :key="mode.id" type="button" :aria-pressed="sellMode === mode.id" @click="chooseSell(mode.id)">{{ mode.label }}</button>
        </div>
        <div v-if="sellMode === 'custom'" class="field sell-custom">
          <label for="sell-percent">Percent of the listed price</label>
          <input id="sell-percent" class="equipment-quantity" type="number" min="0" max="100" step="1"
            :value="customPercent ?? sellPercent" @input="setCustom" />
        </div>
      </template>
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
