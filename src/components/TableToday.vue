<script setup lang="ts">
import { turnedOffExpansionSpell } from '../catalog/character-catalog';
import { computed, ref } from 'vue';
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome';
import type { PreparedSpell } from '../engine/character';
import { evaluateCompanion } from '../engine/companion';
import { customName } from '../engine/customization';
import { dayHours, logMagicDay, projectLabel } from '../engine/crafting';
import { materialList, returnComponents } from '../engine/spell-components';
import { castPrepared, restorePrepared } from '../engine/spell-casting';
import { isPreparedCaster, prepContext, validPreparedInstance } from '../engine/spell-preparation';
import { spellLevelFor } from '../engine/spell-progression';
import { extractClassIds, isExtractCaster } from '../engine/extracts';
import { fullRestHealing, rest, restPresets, spendUse, spentUseCount, useSlot } from '../engine/session';
import ExplainNumber from './ExplainNumber.vue';
import { icons } from '../icons';
import RestoreSpellSheet from './RestoreSpellSheet.vue';
import WitchHexes from './WitchHexes.vue';
import AfflictionsPanel from './AfflictionsPanel.vue';
import AlchemistPowers from './AlchemistPowers.vue';
import AlchemistExtracts from './AlchemistExtracts.vue';
import InspirationPanel from './InspirationPanel.vue';
import KiPanel from './KiPanel.vue';
import { kiCounter, ninjaKiFeature } from '../engine/ki';
import MagusRecall from './MagusRecall.vue';
import SheetDialog from './SheetDialog.vue';
import SpellComponentSheet from './SpellComponentSheet.vue';
import { flash } from './useFlash';
import { ids } from './useInventory';
import { useSpellComponents } from './useSpellComponents';
import { useTable, type TableProps } from './useTable';
import { useTableUndo } from './useTableUndo';
import { useTableConsumable } from './useTableConsumable';

const props = defineProps<TableProps>();
const emit = defineEmits<{ grit: [] }>();
const { state, commit, locked } = useTable(props);
const { apply } = useTableUndo(props);
const { error: itemError, useOne } = useTableConsumable(props);
const remedies = computed(() => (props.choices.inventory?.entries ?? []).flatMap((entry) => {
  if (entry.location === 'stored') return [];
  const item = props.catalog.items.find(({ id }) => id === entry.itemId);
  if (!item?.onUse || !item.consumable) return [];
  return [{ key: entry.key, name: customName(props.catalog, entry), quantity: entry.quantity }];
}));
const casts = useSpellComponents(props);
const recalling = ref<number>();
const canRecall = computed(() => (props.result.progression.classHistory.find(({ id }) => id === 'magus')?.level ?? 0) >= 4);
const checksPreparation = (id: string) => id === 'magus' || id === 'witch';
function validClassCast(classId: string, index: number, choices = props.choices) {
  const ctx = prepContext(props.catalog, choices, props.result.progression, classId);
  const rows = choices.spells?.classes[classId]?.prepared ?? [];
  return Boolean(ctx && !rows[index]?.cast && validPreparedInstance(rows, index, ctx));
}
const silent = computed(() => props.result.progression.ownedFeatureIds.has('oracle-curse-deaf'));

const unit = { day: '', rounds: ' rounds', minutes: ' minutes', feet: ' ft', points: ' points' } as const;

const extractIds = computed(() => extractClassIds(props.result.progression.classHistory, props.choices.spells?.classes));
// Inspiration has its own panel.
const ninjaKi = computed(() => props.result.features.some(({ id }) => id === ninjaKiFeature));
const uses = computed(() => props.result.features.flatMap((feature) => {
  if (feature.id === 'investigator-inspiration' || feature.id === ninjaKiFeature || (ninjaKi.value && feature.id === kiCounter)) return [];
  if (feature.usesMax === undefined || feature.usesPer === undefined || feature.usesMax < 1) return [];
  const spent = Math.min(feature.usesMax, spentUseCount(state.value, feature.id));
  const step = feature.usesPer === 'feet' ? 5 : 1;
  return [{ id: feature.id, name: feature.name, max: feature.usesMax, left: feature.usesMax - spent, per: feature.usesPer, step, unit: unit[feature.usesPer] }];
}));
const unavailable = computed(() => props.result.features.filter((feature) => feature.unavailable));
function pip(entry: typeof uses.value[number], index: number) {
  // The first pips are available; a click on one spends it, and a click on a spent one gives it back.
  commit(spendUse(state.value, entry.id, index < entry.left ? 1 : -1, entry.max));
}
function step(entry: typeof uses.value[number], direction: 1 | -1) {
  commit(spendUse(state.value, entry.id, -direction * entry.step, entry.max));
}

const casters = computed(() => props.result.progression.classHistory.flatMap((entry) => {
  if (isExtractCaster(entry.id)) return [];
  const characterClass = props.catalog.classes.find(({ id }) => id === entry.id);
  const casting = entry.casting;
  if (!casting || !characterClass) return [];
  const prepares = isPreparedCaster(characterClass);
  const known = [...casting.granted, ...casting.learned, ...(casting.castOnly ?? [])];
  const levels = casting.slots.filter(({ level, accessible }) => level >= 1 && accessible).map((slot) => {
    const total = (slot.base ?? 0) + slot.bonus + slot.extra;
    const used = Math.min(total, state.value.slotsUsed[entry.id]?.[slot.level] ?? 0);
    return {
      level: slot.level, total, used, left: total - used,
      spells: prepares ? [] : [...new Map(known.filter((spell) => spellLevelFor(spell, entry.id, casting) === slot.level).map((spell) => [spell.id, spell])).values()],
    };
  });
  const orisons = [...new Map(known.filter((spell) => casting.slots[0]?.atWill && spellLevelFor(spell, entry.id, casting) === 0).map((spell) => [spell.id, spell])).values()];
  const stored = props.choices.spells?.classes[entry.id]?.prepared ?? [];
  const available = stored.flatMap((spell, index) =>
    turnedOffExpansionSpell(props.catalog, spell.spellId, undefined, entry.id) ? [] : [{ spell, index }]);
  // Shaman spirit magic: one slot for each castable spell level.
  const spirit = (casting.spiritMagic ?? []).map(({ level }) => ({ level, spent: (state.value.slotsUsed['shaman-spirit-magic']?.[level] ?? 0) > 0 }));
  return [{
    id: entry.id, name: entry.name, prepares, levels, orisons, spirit,
    prepared: [...new Set(available.filter(({ spell }) => spell.slotLevel >= 1).map(({ spell }) => spell.slotLevel))].sort((a, b) => a - b)
      .map((level) => ({ level, entries: available.filter(({ spell }) => spell.slotLevel === level) })),
    cantrips: available.filter(({ spell }) => spell.slotLevel === 0).map(({ spell }) => spell),
  }];
}));
const spellName = (id: string) => props.catalog.spells.find((spell) => spell.id === id)?.name ?? id;
function cast(classId: string, level: number, total: number, spellId: string, name: string) {
  casts.begin(spellId, classId, { name, anyway: true }, (result) =>
    apply({ ...(level ? { session: useSlot(state.value, classId, level, 1, total) } : {}), ...(result.inventory ? { inventory: result.inventory } : {}) }, `Cast ${name}${result.suffix}`));
}
function slotPip(classId: string, level: number, total: number, index: number, left: number) {
  commit(useSlot(state.value, classId, level, index < left ? 1 : -1, total));
}
function spiritPip(level: number, spent: boolean) {
  commit(useSlot(state.value, 'shaman-spirit-magic', level, spent ? -1 : 1, 1));
}
function setCast(classId: string, index: number, value: boolean, box?: HTMLInputElement) {
  if (locked.value) return;
  const spells = props.choices.spells;
  const entry = spells?.classes[classId];
  if (!spells || !entry) return;
  const spell = entry.prepared[index];
  if (value && spell) {
    const name = spellName(spell.spellId);
    // The box stays unticked until the cast goes through.
    if (box) box.checked = false;
    const snapshot = JSON.stringify(entry.prepared);
    if (checksPreparation(classId) && !validClassCast(classId, index)) return;
    casts.begin(spell.spellId, classId, { name, anyway: false }, (result) => {
      const latest = props.session.choices;
      if (checksPreparation(classId) && (snapshot !== JSON.stringify(latest.spells?.classes[classId]?.prepared) || !validClassCast(classId, index, latest))) return;
      const next = castPrepared(latest, classId, index, result.used);
      apply({ spells: next.spells, ...(classId === 'magus' ? { session: next.session } : {}),
        ...(result.inventory ? { inventory: result.inventory } : {}) }, result.used.length || result.suffix ? `Cast ${name}${result.suffix}` : '', false);
    });
    return;
  }
  if (!value && spell?.components?.length) {
    if (box) box.checked = true;
    restoring.value = { classId, index };
    return;
  }
  const prepared = entry.prepared.map((spell, at): PreparedSpell => at === index ? { ...spell, cast: value } : spell);
  props.session.choices.spells = { ...spells, classes: { ...spells.classes, [classId]: { ...entry, prepared } } };
  void props.session.flush();
}
const restoring = ref<{ classId: string; index: number }>();
const restoreSpell = computed(() => restoring.value && props.choices.spells?.classes[restoring.value.classId]?.prepared[restoring.value.index]);
const restoreComponents = computed(() => restoreSpell.value?.components?.length ? materialList(props.catalog, restoreSpell.value.components) : undefined);
function confirmRestore(choice: { returnComponents: boolean }) {
  const target = restoring.value;
  const spell = restoreSpell.value;
  if (!target || !spell) return;
  const next = restorePrepared(props.catalog, props.choices, target.classId, target.index, { endBuff: false });
  const back = choice.returnComponents && spell.components
    ? returnComponents(props.choices.inventory, props.catalog, spell.components, casts.fullName(spell.spellId), ids) : undefined;
  apply({ spells: next.spells, ...(back ? { inventory: back } : {}) },
    `Restored ${spellName(spell.spellId)}${back ? ` · returned ${restoreComponents.value}` : ''}`);
  restoring.value = undefined;
}
const hasToday = computed(() => ninjaKi.value || remedies.value.length || props.result.progression.grit || uses.value.length || unavailable.value.length || casters.value.some(({ levels, prepared, orisons, cantrips }) =>
  levels.length || prepared.length || orisons.length || cantrips.length));

// Rest
const level = computed(() => props.result.totalLevel);
const presets = computed(() => restPresets(level.value));
const open = ref(false);
const preset = ref('night');
const healed = ref<number | string>(0);
const error = ref('');
const project = computed(() => props.choices.crafting?.project);
const magicProject = computed(() => project.value?.kind === 'magic' && project.value.hoursDone < project.value.hoursNeeded ? project.value : undefined);
const craftDay = ref(true);
const craftMode = ref<keyof typeof dayHours>('downtime');
const fullHp = computed(() => props.choices.house?.fullHpRest === true);
const companion = computed(() => evaluateCompanion(props.catalog, props.choices, props.result));
/** What rest heals the companion: all of it with the full-HP house rule, otherwise its hit dice. */
const companionHealing = computed(() => {
  const damage = state.value.companion?.damage ?? 0;
  return companion.value && damage > 0 ? Math.min(damage, fullHp.value ? damage : companion.value.hd) : 0;
});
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
  if (companionHealing.value > 0 && companion.value) lines.push(`${companion.value.name} heals ${companionHealing.value} hit points`);
  if (session.mounted) lines.push('Dismount');
  if (session.temp) lines.push('Temporary HP ends');
  const slotsSpent = Object.values(session.slotsUsed).some((used) => used.some((count) => count > 0));
  const castCount = Object.values(props.choices.spells?.classes ?? {}).some(({ prepared }) => prepared.some(({ cast }) => cast));
  if (slotsSpent || castCount || Object.values(session.spentUses).some((count) => count > 0)) lines.push('Restore spells and daily uses');
  if (session.magus?.enhancement) lines.push('Arcane Pool weapon enhancement ends');
  if (session.magus?.knowledge?.length) lines.push('Knowledge Pool access and temporary preparations end');
  if (session.effects.includes('exhausted')) lines.push('Exhausted becomes Fatigued');
  else if (session.effects.includes('fatigued')) lines.push('Fatigued ends');
  const buffs = session.effects.flatMap((id) => {
    const entry = props.catalog.conditions.find((condition) => condition.id === id);
    return entry?.category === 'buff' ? [entry.name] : [];
  });
  if (buffs.length) lines.push(`Buffs end: ${buffs.join(', ')}`);
  if (dailyItems.value.length) lines.push(`Restore daily item uses: ${dailyItems.value.join(', ')}`);
  if (magicProject.value && craftDay.value) lines.push(`Another day on ${projectLabel(props.catalog, magicProject.value)} (${dayHours[craftMode.value]} hours)`);
  return lines;
});
function applyRest() {
  const amount = Number(healed.value);
  if (!Number.isInteger(amount) || amount < 0) {
    error.value = 'Enter a whole number of HP, 0 or more.';
    return;
  }
  if (locked.value) return;
  const next = rest(props.catalog, props.choices, amount, companionHealing.value, preset.value.endsWith('day') ? 24 : 8, Boolean(props.result.progression.grit),
    presets.value.find((entry) => entry.id === preset.value)?.mult ?? 1);
  props.session.choices.activeStates = next.activeStates;
  props.session.choices.session = next.session;
  if (next.spells) props.session.choices.spells = next.spells;
  if (next.inventory) props.session.choices.inventory = next.inventory;
  let message = 'Rested';
  if (magicProject.value && craftDay.value) {
    const day = logMagicDay(props.catalog, { ...props.choices, session: next.session, spells: next.spells ?? props.choices.spells, inventory: next.inventory ?? props.choices.inventory }, props.result, craftMode.value);
    if (day.ok) {
      props.session.choices.crafting = day.choices.crafting;
      props.session.choices.session = day.choices.session;
      if (day.choices.spells) props.session.choices.spells = day.choices.spells;
      message = `Rested · ${day.message}`;
    } else message = `Rested · ${day.message}`;
  }
  void props.session.flush();
  open.value = false;
  flash(message);
}
</script>

<template>
  <section class="table-panel table-today" aria-labelledby="today-heading">
    <div class="panel-heading">
      <h2 id="today-heading">Today</h2>
      <button type="button" class="button button-secondary" @click="openRest"><FontAwesomeIcon :icon="icons.moon" class="button-icon" aria-hidden="true" />Rest</button>
    </div>
    <p v-if="!hasToday" class="section-note">Nothing to track yet. Daily powers and spell slots show up here.</p>
    <p v-if="itemError" class="error" role="alert">{{ itemError }}</p>
    <template v-if="remedies.length">
      <h3 class="skill-heading">Remedies</h3>
      <ul class="inv-list">
        <li v-for="remedy in remedies" :key="remedy.key">
          <span class="inv-main"><strong>{{ remedy.name }}</strong></span>
          <span class="inv-qty">×{{ remedy.quantity }}</span>
          <button type="button" class="button button-secondary" :aria-label="`Use one ${remedy.name}`" @click="useOne(remedy.key)">Use one</button>
        </li>
      </ul>
    </template>
    <div v-if="result.progression.grit" class="equipment-actions">
      <span>{{ result.progression.grit.points }} of {{ result.progression.grit.maximum }} grit</span>
      <button type="button" class="button button-secondary" @click="emit('grit')">Grit and deeds</button>
    </div>

    <template v-if="uses.length || unavailable.length">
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
            <span class="use-count">{{ entry.left }} of <ExplainNumber :k="`feature:${entry.id}`" :label="`${entry.name} uses`">{{ entry.max }}</ExplainNumber> left</span>
          </template>
          <template v-else>
            <span class="stepper" role="group" :aria-label="entry.name">
              <button type="button" class="button button-secondary stepper-button" :disabled="entry.left <= 0" :aria-label="`Spend ${entry.step}${entry.unit} of ${entry.name}`"
                @click="step(entry, -1)"><FontAwesomeIcon :icon="icons.minus" /></button>
              <span class="use-count">{{ entry.left }} of <ExplainNumber :k="`feature:${entry.id}`" :label="`${entry.name} uses`">{{ entry.max }}</ExplainNumber>{{ entry.unit }}</span>
              <button type="button" class="button button-secondary stepper-button" :disabled="entry.left >= entry.max" :aria-label="`Give back ${entry.step}${entry.unit} of ${entry.name}`"
                @click="step(entry, 1)"><FontAwesomeIcon :icon="icons.plus" /></button>
            </span>
            <span class="meter" aria-hidden="true"><span :style="{ inlineSize: `${entry.left / entry.max * 100}%` }" /></span>
          </template>
        </li>
        <li v-for="feature in unavailable" :key="feature.id" class="use-row">
          <span class="use-name">{{ feature.name }}</span>
          <span class="use-count use-unavailable">{{ feature.unavailable }}</span>
        </li>
      </ul>
    </template>

    <template v-for="caster in casters" :key="caster.id">
      <template v-if="caster.levels.length || caster.orisons.length || caster.prepared.length || caster.cantrips.length">
        <h3 class="skill-heading">{{ caster.name }} spells{{ silent ? ' · Silent' : '' }}</h3>
        <div v-if="caster.id === 'oracle' && caster.orisons.length" class="slot-group">
          <h4 class="skill-family">Orisons at will</h4>
          <ul class="cast-list">
            <li v-for="spell in caster.orisons" :key="spell.id">
              <span>{{ spell.name }}</span>
              <button type="button" class="button button-secondary" :aria-label="`Cast ${spell.name}`" @click="cast(caster.id, 0, 0, spell.id, spell.name)">Cast</button>
            </li>
          </ul>
        </div>
        <p v-else-if="caster.orisons.length || caster.cantrips.length" class="section-note">At will: {{ [...caster.orisons.map(({ name }) => name), ...caster.cantrips.map(({ spellId }) => spellName(spellId))].join(', ') }}</p>
        <template v-if="!caster.prepares">
          <div v-for="slot in caster.levels" :key="slot.level" class="slot-group">
            <div class="slot-head">
              <span class="use-name">Level {{ slot.level }}</span>
              <span class="pips" role="group" :aria-label="`${caster.name} level ${slot.level} slots`">
                <button v-for="index in slot.total" :key="index" type="button" class="pip" :class="{ spent: index - 1 >= slot.left }"
                  :aria-pressed="index - 1 >= slot.left" :aria-label="index - 1 < slot.left ? `Use a level ${slot.level} slot` : `Restore a level ${slot.level} slot`"
                  @click="slotPip(caster.id, slot.level, slot.total, index - 1, slot.left)" />
              </span>
              <span class="use-count">{{ slot.left }} of <ExplainNumber :k="`slots:${caster.id}:${slot.level}`" :label="`${caster.name} level ${slot.level} slots`">{{ slot.total }}</ExplainNumber> left</span>
            </div>
            <ul class="cast-list">
              <li v-for="spell in slot.spells" :key="spell.id">
                <span>{{ spell.name }}</span>
                <button type="button" class="button button-secondary" :disabled="slot.left < 1"
                  :aria-label="`Cast ${spell.name}${casts.lineFor(spell.id, caster.id)?.missing ? ' anyway' : ''}`"
                  @click="cast(caster.id, slot.level, slot.total, spell.id, spell.name)">{{ casts.lineFor(spell.id, caster.id)?.missing ? 'Cast anyway' : 'Cast' }}</button>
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
                  <input type="checkbox" :checked="Boolean(spell.cast)" :disabled="checksPreparation(caster.id) && !spell.cast && !validClassCast(caster.id, index)"
                    @change="setCast(caster.id, index, ($event.target as HTMLInputElement).checked, $event.target as HTMLInputElement)" />
                  <span>{{ spellName(spell.spellId) }}</span>
                </label>
                <button v-if="spell.cast && caster.id === 'magus' && canRecall" type="button" class="button button-secondary"
                  :aria-label="`Recall ${spellName(spell.spellId)}`" @click="recalling = index">Recall</button>
              </li>
            </ul>
          </div>
        </template>
        <div v-if="caster.spirit.length" class="slot-group">
          <div class="slot-head">
            <span class="use-name">Spirit magic</span>
            <span class="pips" role="group" aria-label="Spirit magic slots">
              <button v-for="slot in caster.spirit" :key="slot.level" type="button" class="pip" :class="{ spent: slot.spent }" :aria-pressed="slot.spent"
                :aria-label="slot.spent ? `Restore the level ${slot.level} spirit magic slot` : `Use the level ${slot.level} spirit magic slot`"
                @click="spiritPip(slot.level, slot.spent)" />
            </span>
            <span class="use-count">{{ caster.spirit.filter(({ spent }) => !spent).length }} of {{ caster.spirit.length }} left</span>
          </div>
        </div>
      </template>
    </template>
  </section>

  <AfflictionsPanel v-bind="props" />
  <WitchHexes v-bind="props" />
  <AlchemistPowers v-bind="props" />
  <InspirationPanel v-bind="props" />
  <KiPanel v-bind="props" />
  <AlchemistExtracts v-for="id in extractIds" :key="id" v-bind="props" :class-id="id" />
  <MagusRecall v-if="recalling !== undefined" :index="recalling" v-bind="props" @close="recalling = undefined" />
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
      <fieldset v-if="magicProject" class="rest-presets">
        <legend>Crafting</legend>
        <label class="check-row"><input v-model="craftDay" type="checkbox" /> <span>Log another crafting day on {{ projectLabel(catalog, magicProject) }}</span></label>
        <div v-if="craftDay" class="field">
          <label for="rest-craft-mode">Time spent crafting</label>
          <select id="rest-craft-mode" v-model="craftMode"><option value="downtime">Downtime (8 hours)</option><option value="adventuring">Adventuring (2 hours)</option></select>
        </div>
      </fieldset>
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

  <RestoreSpellSheet v-if="restoring && restoreSpell" :title="`Restore ${spellName(restoreSpell.spellId)}?`" :components="restoreComponents"
    :return-default="choices.returnComponents !== false" @close="restoring = undefined" @confirm="confirmRestore" />
  <SpellComponentSheet v-if="casts.pending.value" :catalog="catalog" :spell-id="casts.pending.value.spellId" :class-id="casts.pending.value.classId"
    :inventory="choices.inventory" :name="casts.pending.value.name" @close="casts.pending.value = undefined"
    @cast="(choice) => casts.confirm(choice)" />
</template>
