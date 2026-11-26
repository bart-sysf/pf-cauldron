<script setup lang="ts">
import { computed, ref } from 'vue';
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome';
import type { PreparedSpell } from '../engine/character';
import { customName } from '../engine/customization';
import { isPreparedCaster } from '../engine/spell-preparation';
import { fullRestHealing, rest, restPresets, spendUse, useSlot } from '../engine/session';
import { icons } from '../icons';
import SheetDialog from './SheetDialog.vue';
import { flash } from './useFlash';
import { useTable, type TableProps } from './useTable';

const props = defineProps<TableProps>();
const { state, commit, locked } = useTable(props);

const unit = { day: '', rounds: ' rounds', minutes: ' minutes', feet: ' ft', points: ' points' } as const;

const uses = computed(() => props.result.features.flatMap((feature) => {
  if (feature.usesMax === undefined || feature.usesPer === undefined || feature.usesMax < 1) return [];
  const spent = Math.min(feature.usesMax, state.value.spentUses[feature.id] ?? 0);
  const step = feature.usesPer === 'feet' ? 5 : 1;
  return [{ id: feature.id, name: feature.name, max: feature.usesMax, left: feature.usesMax - spent, per: feature.usesPer, step, unit: unit[feature.usesPer] }];
}));
function pip(entry: typeof uses.value[number], index: number) {
  // The first pips are available; a click on one spends it, and a click on a spent one gives it back.
  commit(spendUse(state.value, entry.id, index < entry.left ? 1 : -1, entry.max));
}
function step(entry: typeof uses.value[number], direction: 1 | -1) {
  commit(spendUse(state.value, entry.id, -direction * entry.step, entry.max));
}

const casters = computed(() => props.result.progression.classHistory.flatMap((entry) => {
  const characterClass = props.catalog.classes.find(({ id }) => id === entry.id);
  if (!entry.casting || !characterClass) return [];
  const prepares = isPreparedCaster(characterClass);
  const known = [...entry.casting.granted, ...entry.casting.learned];
  const levels = entry.casting.slots.filter(({ level, accessible }) => level >= 1 && accessible).map((slot) => {
    const total = (slot.base ?? 0) + slot.bonus + slot.extra;
    const used = Math.min(total, state.value.slotsUsed[entry.id]?.[slot.level] ?? 0);
    return {
      level: slot.level, total, used, left: total - used,
      spells: prepares ? [] : [...new Map(known.filter((spell) => spell.levels[entry.id] === slot.level).map((spell) => [spell.id, spell])).values()],
    };
  });
  const orisons = [...new Map(known.filter((spell) => spell.levels[entry.id] === 0).map((spell) => [spell.id, spell])).values()];
  const stored = props.choices.spells?.classes[entry.id]?.prepared ?? [];
  const preparedSpells = stored.map((spell, index) => ({ spell, index }));
  return [{
    id: entry.id, name: entry.name, prepares, levels, orisons,
    prepared: [...new Set(preparedSpells.filter(({ spell }) => spell.slotLevel >= 1).map(({ spell }) => spell.slotLevel))].sort((a, b) => a - b)
      .map((level) => ({ level, entries: preparedSpells.filter(({ spell }) => spell.slotLevel === level) })),
    cantrips: preparedSpells.filter(({ spell }) => spell.slotLevel === 0).map(({ spell }) => spell),
  }];
}));
const spellName = (id: string) => props.catalog.spells.find((spell) => spell.id === id)?.name ?? id;
function cast(classId: string, level: number, total: number, name: string) {
  commit(useSlot(state.value, classId, level, 1, total), `Cast ${name}`);
}
function slotPip(classId: string, level: number, total: number, index: number, left: number) {
  commit(useSlot(state.value, classId, level, index < left ? 1 : -1, total));
}
function setCast(classId: string, index: number, value: boolean) {
  if (locked.value) return;
  const spells = props.choices.spells;
  const entry = spells?.classes[classId];
  if (!spells || !entry) return;
  const prepared = entry.prepared.map((spell, at): PreparedSpell => at === index ? { ...spell, cast: value } : spell);
  props.session.choices.spells = { ...spells, classes: { ...spells.classes, [classId]: { ...entry, prepared } } };
  void props.session.flush();
}
const hasToday = computed(() => uses.value.length || casters.value.some(({ levels, prepared, orisons, cantrips }) =>
  levels.length || prepared.length || orisons.length || cantrips.length));

// Rest
const level = computed(() => props.result.totalLevel);
const presets = computed(() => restPresets(level.value));
const open = ref(false);
const preset = ref('night');
const healed = ref<number | string>(0);
const error = ref('');
const fullHp = computed(() => props.choices.house?.fullHpRest === true);
function openRest() {
  preset.value = 'night';
  healed.value = fullHp.value ? fullRestHealing(state.value) : presets.value[0]!.hp;
  error.value = '';
  open.value = true;
}
function choose(id: string) {
  preset.value = id;
  healed.value = presets.value.find((entry) => entry.id === id)!.hp;
}
const dailyItems = computed(() => (props.choices.inventory?.entries ?? []).flatMap((entry) => {
  const item = props.catalog.items.find(({ id }) => id === entry.itemId);
  return item?.uses?.per === 'day' && entry.usesTotal !== undefined && (entry.usesLeft ?? 0) < entry.usesTotal ? [customName(props.catalog, entry)] : [];
}));
const changes = computed(() => {
  const session = state.value;
  const amount = Math.max(0, Math.floor(Number(healed.value) || 0));
  const healing = Math.min(amount, session.damage);
  const lines: string[] = [session.damage > 0 ? `Heal ${healing} HP${fullHp.value && healing === session.damage ? ' (back to full)' : ''}` : 'HP already full'];
  if (session.nonlethal) lines.push(`Clear ${session.nonlethal} nonlethal damage`);
  if (session.temp) lines.push('Temporary HP ends');
  const slotsSpent = Object.values(session.slotsUsed).some((used) => used.some((count) => count > 0));
  const castCount = Object.values(props.choices.spells?.classes ?? {}).some(({ prepared }) => prepared.some(({ cast }) => cast));
  if (slotsSpent || castCount || Object.values(session.spentUses).some((count) => count > 0)) lines.push('Restore spells and daily uses');
  if (session.effects.includes('exhausted')) lines.push('Exhausted becomes Fatigued');
  else if (session.effects.includes('fatigued')) lines.push('Fatigued ends');
  const buffs = session.effects.flatMap((id) => {
    const entry = props.catalog.conditions.find((condition) => condition.id === id);
    return entry?.category === 'buff' ? [entry.name] : [];
  });
  if (buffs.length) lines.push(`Buffs end: ${buffs.join(', ')}`);
  if (dailyItems.value.length) lines.push(`Restore daily item uses: ${dailyItems.value.join(', ')}`);
  return lines;
});
function applyRest() {
  const amount = Number(healed.value);
  if (!Number.isInteger(amount) || amount < 0) {
    error.value = 'Enter a whole number of HP, 0 or more.';
    return;
  }
  if (locked.value) return;
  const next = rest(props.catalog, props.choices, amount);
  props.session.choices.session = next.session;
  if (next.spells) props.session.choices.spells = next.spells;
  if (next.inventory) props.session.choices.inventory = next.inventory;
  void props.session.flush();
  open.value = false;
  flash('Rested');
}
</script>

<template>
  <section class="table-panel table-today" aria-labelledby="today-heading">
    <div class="panel-heading">
      <h2 id="today-heading">Today</h2>
      <button type="button" class="button button-secondary" @click="openRest">Rest</button>
    </div>
    <p v-if="!hasToday" class="section-note">Nothing to track yet. Daily powers and spell slots show up here.</p>

    <template v-if="uses.length">
      <h3 class="skill-heading">Feature uses</h3>
      <ul class="use-list">
        <li v-for="entry in uses" :key="entry.id" class="use-row">
          <span class="use-name">{{ entry.name }}</span>
          <template v-if="entry.per === 'day'">
            <span class="pips" role="group" :aria-label="`${entry.name} uses`">
              <button v-for="index in entry.max" :key="index" type="button" class="pip" :class="{ spent: index - 1 >= entry.left }"
                :aria-pressed="index - 1 >= entry.left" :aria-label="index - 1 < entry.left ? `Spend one use of ${entry.name}` : `Give back one use of ${entry.name}`"
                @click="pip(entry, index - 1)" />
            </span>
            <span class="use-count">{{ entry.left }} of {{ entry.max }} left</span>
          </template>
          <template v-else>
            <span class="stepper" role="group" :aria-label="entry.name">
              <button type="button" class="button button-secondary stepper-button" :disabled="entry.left <= 0" :aria-label="`Spend ${entry.step}${entry.unit} of ${entry.name}`"
                @click="step(entry, -1)"><FontAwesomeIcon :icon="icons.minus" /></button>
              <span class="use-count">{{ entry.left }} of {{ entry.max }}{{ entry.unit }}</span>
              <button type="button" class="button button-secondary stepper-button" :disabled="entry.left >= entry.max" :aria-label="`Give back ${entry.step}${entry.unit} of ${entry.name}`"
                @click="step(entry, 1)"><FontAwesomeIcon :icon="icons.plus" /></button>
            </span>
            <span class="meter" aria-hidden="true"><span :style="{ inlineSize: `${entry.left / entry.max * 100}%` }" /></span>
          </template>
        </li>
      </ul>
    </template>

    <template v-for="caster in casters" :key="caster.id">
      <template v-if="caster.levels.length || caster.orisons.length || caster.prepared.length || caster.cantrips.length">
        <h3 class="skill-heading">{{ caster.name }} spells</h3>
        <p v-if="caster.orisons.length || caster.cantrips.length" class="section-note">At will: {{ [...caster.orisons.map(({ name }) => name), ...caster.cantrips.map(({ spellId }) => spellName(spellId))].join(', ') }}</p>
        <template v-if="!caster.prepares">
          <div v-for="slot in caster.levels" :key="slot.level" class="slot-group">
            <div class="slot-head">
              <span class="use-name">Level {{ slot.level }}</span>
              <span class="pips" role="group" :aria-label="`${caster.name} level ${slot.level} slots`">
                <button v-for="index in slot.total" :key="index" type="button" class="pip" :class="{ spent: index - 1 >= slot.left }"
                  :aria-pressed="index - 1 >= slot.left" :aria-label="index - 1 < slot.left ? `Use a level ${slot.level} slot` : `Restore a level ${slot.level} slot`"
                  @click="slotPip(caster.id, slot.level, slot.total, index - 1, slot.left)" />
              </span>
              <span class="use-count">{{ slot.left }} of {{ slot.total }} left</span>
            </div>
            <ul class="cast-list">
              <li v-for="spell in slot.spells" :key="spell.id">
                <span>{{ spell.name }}</span>
                <button type="button" class="button button-secondary" :disabled="slot.left < 1" :aria-label="`Cast ${spell.name}`"
                  @click="cast(caster.id, slot.level, slot.total, spell.name)">Cast</button>
              </li>
            </ul>
          </div>
        </template>
        <template v-else>
          <div v-for="group in caster.prepared" :key="group.level" class="slot-group">
            <h4 class="skill-family">Level {{ group.level }}</h4>
            <ul class="cast-list">
              <li v-for="{ spell, index } in group.entries" :key="index">
                <label class="check-row">
                  <input type="checkbox" :checked="Boolean(spell.cast)" @change="setCast(caster.id, index, ($event.target as HTMLInputElement).checked)" />
                  <span>{{ spellName(spell.spellId) }}</span>
                </label>
              </li>
            </ul>
          </div>
        </template>
      </template>
    </template>
  </section>

  <SheetDialog v-if="open" title="Rest" label-id="rest-title" @close="open = false">
    <form id="rest-form" class="sheet-form" @submit.prevent="applyRest">
      <p v-if="fullHp" class="rest-house"><strong>Resting restores full HP (house rule)</strong></p>
      <fieldset v-else class="rest-presets">
        <legend>How long</legend>
        <label v-for="entry in presets" :key="entry.id" class="rest-option">
          <input type="radio" name="rest-preset" :value="entry.id" :checked="preset === entry.id" @change="choose(entry.id)" />
          <span><strong>{{ entry.label }}</strong><small>{{ entry.detail }} · = {{ entry.hp }} HP</small></span>
        </label>
      </fieldset>
      <div class="field">
        <label for="rest-hp">HP healed</label>
        <input id="rest-hp" v-model="healed" type="number" inputmode="numeric" min="0" step="1" />
        <p v-if="error" class="error" role="alert">{{ error }}</p>
      </div>
      <div>
        <h3 class="skill-heading">What changes</h3>
        <ul class="change-list"><li v-for="line in changes" :key="line">{{ line }}</li></ul>
      </div>
    </form>
    <template #footer>
      <button type="submit" form="rest-form" class="button button-primary">Rest</button>
      <button type="button" class="button button-secondary" @click="open = false">Cancel</button>
    </template>
  </SheetDialog>
</template>
