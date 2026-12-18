<script setup lang="ts">
import { turnedOffExpansionSpell } from '../catalog/character-catalog';
import { computed, onMounted, ref } from 'vue';
import type { PreparedSpell } from '../engine/character';
import { materialList, returnComponents } from '../engine/spell-components';
import { lastingFor, leftText, sentence, startLasting } from '../engine/lasting-spells';
import { actionLabel, buffForSpell, castCure, castPrepared, cureCandidates, cureDice, cureSpellId, durationLabel, lastingFromRow, resolveRange, restorePrepared, saveLabel, startBuff } from '../engine/spell-casting';
import { findSpell, isPreparedCaster, prepContext, validPreparedInstance } from '../engine/spell-preparation';
import { castingModifier, domainSpellBonus, spellLevelFor } from '../engine/spell-progression';
import { useSlot } from '../engine/session';
import { loadSpellTexts } from '../catalog/spell-texts-client';
import type { SpellText } from '../catalog/spell-texts-client';
import CureSheet, { type CureChoice } from './CureSheet.vue';
import ExplainNumber from './ExplainNumber.vue';
import MagusRecall from './MagusRecall.vue';
import RestoreSpellSheet from './RestoreSpellSheet.vue';
import SheetDialog from './SheetDialog.vue';
import SpellInspector from './SpellInspector.vue';
import SpellComponentSheet from './SpellComponentSheet.vue';
import { ids } from './useInventory';
import { useSpellComponents, type CastResult } from './useSpellComponents';
import type { CombatProps } from './useCombat';
import { signed, useTable } from './useTable';
import { useTableUndo } from './useTableUndo';
import { isExtractCaster } from '../engine/extracts';
import { casterLevelFor, concentrationFor, situationalSpellLines, spellNumbers, spellResistanceFor } from '../engine/spell-modifiers';

const props = defineProps<CombatProps>();
const { state } = useTable(props);
const { apply } = useTableUndo(props);
const casts = useSpellComponents(props);
const recalling = ref<number>();
const canRecall = computed(() => (props.combat.classHistory.find(({ id }) => id === 'magus')?.level ?? 0) >= 4);

const checksPreparation = (id: string) => id === 'magus' || id === 'witch';
function validClassCast(classId: string, index: number, choices = props.choices) {
  const ctx = prepContext(props.catalog, choices, props.result.progression, classId);
  const rows = choices.spells?.classes[classId]?.prepared ?? [];
  return Boolean(ctx && !rows[index]?.cast && validPreparedInstance(rows, index, ctx));
}

const texts = ref<Map<string, SpellText>>(new Map());
const textsFailed = ref(false);
onMounted(async () => {
  try {
    texts.value = await loadSpellTexts();
  } catch {
    textsFailed.value = true;
  }
});

// The full spell text, opened by its name.
const reading = ref<{ spellId: string; classId: string; level?: number }>();
const read = computed(() => {
  const target = reading.value;
  if (!target) return undefined;
  const spell = findSpell(props.catalog, target.spellId);
  const casting = props.result.progression.classHistory.find(({ id }) => id === target.classId)?.casting;
  return spell && casting ? { ...target, spell, level: target.level ?? spellLevelFor(spell, target.classId, casting) } : undefined;
});
const openText = (spellId: string, classId: string, level?: number) => { reading.value = { spellId, classId, level }; };

const ordinal = (level: number) => `${level}${level === 1 ? 'st' : level === 2 ? 'nd' : level === 3 ? 'rd' : 'th'}`;
const spellName = (id: string) => sentence(props.catalog.spells.find((spell) => spell.id === id)?.name ?? id);
const mods = computed(() => props.result.progression.spellModifiers);
/** A spell's caster level and save DC with the bonuses that always apply to it. */
function numbers(classId: string, spellId: string, casterLevel: number, dc: number) {
  const bonus = spellNumbers(mods.value, classId, findSpell(props.catalog, spellId));
  return { cl: casterLevel + bonus.casterLevel, dc: dc + bonus.dc };
}
const silent = computed(() => props.result.progression.ownedFeatureIds.has('oracle-curse-deaf'));

/** Action, range and save of a spell at a caster level and DC. */
function detail(spellId: string, casterLevel: number, dc: number) {
  const text = texts.value.get(spellId);
  if (!text) return { line: '', duration: '' };
  const line = [actionLabel(text.castingTime), resolveRange(text.range, casterLevel), saveLabel(text.save, dc)].filter(Boolean).join(' · ');
  return { line, duration: durationLabel(text.duration, casterLevel) };
}

const spiritMagicKey = 'shaman-spirit-magic';
const spiritNames = computed(() => new Map(props.catalog.choiceOptions.filter(({ grantId }) => grantId === 'shaman-spirit').map(({ id, name }) => [id, name])));
const casters = computed(() => props.result.progression.classHistory.flatMap((entry) => {
  if (isExtractCaster(entry.id)) return [];
  const characterClass = props.catalog.classes.find(({ id }) => id === entry.id);
  const casting = entry.casting;
  if (!casting || !characterClass || casting.casterLevel < 1) return [];
  const prepares = isPreparedCaster(characterClass);
  const modifier = castingModifier(props.result.currentAbilities, casting);
  const cl = casting.casterLevel;
  const known = [...casting.granted, ...casting.learned, ...(casting.castOnly ?? [])];
  const unique = (list: typeof known) => [...new Map(list.map((spell) => [spell.id, spell])).values()];
  const stored = props.choices.spells?.classes[entry.id]?.prepared ?? [];
  const available = stored.flatMap((spell, index) => {
    if (turnedOffExpansionSpell(props.catalog, spell.spellId, undefined, entry.id)) return [];
    if (entry.id === 'witch') {
      const context = prepContext(props.catalog, props.choices, props.result.progression, entry.id);
      if (!context || !validPreparedInstance(stored, index, context)) return [];
    }
    const found = checksPreparation(entry.id) ? findSpell(props.catalog, spell.spellId) : undefined;
    const base = found && spellLevelFor(found, entry.id, casting);
    const saveLevel = checksPreparation(entry.id) ? spell.heightenTo ?? base ?? spell.slotLevel : spell.slotLevel;
    const rowCl = spell.slot === 'domain' ? cl + domainSpellBonus(props.result.progression.owned, entry.id, spell.domain) : cl;
    return [{ spell, index, ...numbers(entry.id, spell.spellId, rowCl, 10 + modifier + saveLevel) }];
  });
  const slotLevels = casting.slots.filter(({ level, accessible }) => level >= 1 && accessible);
  const levels = slotLevels.map((slot) => {
    const total = (slot.base ?? 0) + slot.bonus + slot.extra;
    const dc = 10 + slot.level + modifier;
    const rows = prepares
      ? available.filter(({ spell }) => spell.slotLevel === slot.level)
      : [];
    const preparedCount = rows.length;
    const spiritMagic = casting.spiritMagic?.find((entry) => entry.level === slot.level);
    const spiritLeft = spiritMagic ? 1 - Math.min(1, state.value.slotsUsed[spiritMagicKey]?.[slot.level] ?? 0) : 0;
    const used = prepares ? rows.filter(({ spell }) => spell.cast).length : Math.min(total, state.value.slotsUsed[entry.id]?.[slot.level] ?? 0);
    const count = prepares ? preparedCount : total;
    return {
      level: slot.level, total, count, left: count - used, dc, defensive: 15 + 2 * slot.level, rows,
      known: prepares ? [] : unique(known.filter((spell) => spellLevelFor(spell, entry.id, casting) === slot.level))
        .map((spell) => ({ ...spell, ...numbers(entry.id, spell.id, cl, dc) })),
      spirit: spiritMagic && {
        left: spiritLeft,
        spells: spiritMagic.spells.map(({ id, spirit, note }) => ({
          id, note, name: spellName(id), spirit: spiritNames.value.get(spirit) ?? spirit, ...numbers(entry.id, id, cl, dc),
        })),
      },
      cure: entry.id === 'cleric' ? cureSpellId(slot.level) : undefined,
      cureCl: numbers(entry.id, cureSpellId(slot.level) ?? '', cl, dc).cl,
    };
  });
  const orisons = prepares
    ? available.filter(({ spell }) => spell.slotLevel === 0).map(({ spell }) => ({ id: spell.spellId, name: spellName(spell.spellId) }))
    : unique(known.filter((spell) => casting.slots[0]?.atWill && spellLevelFor(spell, entry.id, casting) === 0)).map(({ id, name }) => ({ id, name: sentence(name) }));
  return [{ id: entry.id, name: entry.name, prepares, cl, modifier, levels, orisons, patronNotes: casting.patronNotes, conc: concentrationFor(mods.value, entry.id, casterLevelFor(mods.value, entry.id, cl), modifier),
    resistance: spellResistanceFor(mods.value, entry.id, casterLevelFor(mods.value, entry.id, cl)), situational: situationalSpellLines(mods.value, entry.id) }];
}));
const touchLine = computed(() => `Melee touch ${signed(props.combat.stats.melee)} · Ranged touch ${signed(props.combat.stats.ranged)}`);
const casterLine = ({ conc, resistance }: { conc: { value: number; defensive?: number }; resistance?: number }) =>
  `Concentration ${signed(conc.value)}${conc.defensive !== undefined ? ` (${signed(conc.defensive)} defensively)` : ''}`
  + (resistance === undefined ? '' : ` · Spell resistance ${signed(resistance)}`);

// Casting
interface CastInfo { classId: string; dc: number; origin?: { classId: string; index: number } }
function afterCast(next: typeof props.choices, name: string, spellId: string, cl: number, cast: CastInfo, result?: CastResult) {
  const buff = startBuff(props.catalog, next, name, spellId, cl);
  let { choices, flash } = buff;
  if (lastingFor(props.catalog, spellId)) {
    const lasting = startLasting(props.catalog, choices, { spellId, casterLevel: cl, dc: cast.dc, by: 'self', classId: cast.classId, origin: cast.origin }, ids().key);
    choices = lasting.choices;
    flash = flash === `Cast ${name}` ? `Cast ${name} · ${lasting.tail}` : `${flash} · ${lasting.tail}`;
  }
  apply({ session: choices.session, spells: choices.spells, ...(result?.inventory ? { inventory: result.inventory } : {}) }, flash + (result?.suffix ?? ''));
}
function witchFailure(spell: PreparedSpell) {
  if (spell.metamagic?.includes('still-spell')) return false;
  const components = texts.value.get(spell.spellId)?.components;
  return props.combat.stats.spellFailure > 0 && (!components || /(?:^|[,/ ]+)S(?:[,/ ]|$)/.test(components));
}
const lineOf = (spellId: string, classId: string) => casts.lineFor(spellId, classId);
function castRow(classId: string, index: number, spell: PreparedSpell, cl: number, dc: number) {
  const name = spellName(spell.spellId);
  const snapshot = JSON.stringify(props.choices.spells?.classes[classId]?.prepared);
  if (checksPreparation(classId) && !validClassCast(classId, index)) return;
  casts.begin(spell.spellId, classId, { name, anyway: true }, (result) => {
    const latest = props.session.choices;
    if (checksPreparation(classId) && (snapshot !== JSON.stringify(latest.spells?.classes[classId]?.prepared) || !validClassCast(classId, index, latest))) return;
    afterCast(castPrepared(latest, classId, index, result.used), name, spell.spellId, cl, { classId, dc, origin: { classId, index } }, result);
  });
}
function castKnown(classId: string, level: number, total: number, spellId: string, cl: number, dc: number) {
  const name = spellName(spellId);
  casts.begin(spellId, classId, { name, anyway: true }, (result) => {
    const session = useSlot(state.value, classId, level, 1, total);
    afterCast({ ...props.choices, session }, name, spellId, cl, { classId, dc }, result);
  });
}
/** Spirit magic: one spontaneous slot for each spell level, spent by a spirit spell of exactly that level. */
function castSpirit(level: number, spellId: string, cl: number, dc: number) {
  const name = spellName(spellId);
  casts.begin(spellId, 'shaman', { name, anyway: true }, (result) => {
    const session = useSlot(state.value, spiritMagicKey, level, 1, 1);
    afterCast({ ...props.choices, session }, name, spellId, cl, { classId: 'shaman', dc }, result);
  });
}
function spiritPip(level: number, left: number) {
  apply({ session: useSlot(state.value, spiritMagicKey, level, left > 0 ? 1 : -1, 1) }, '', false);
}
function slotPip(classId: string, level: number, total: number, index: number, left: number) {
  apply({ session: useSlot(state.value, classId, level, index < left ? 1 : -1, total) }, '', false);
}

// Cleric cure
const cureFor = ref<{ classId: string; level: number; cl: number; id: string }>();
const cureChoices = computed<CureChoice[]>(() => {
  const target = cureFor.value;
  if (!target) return [];
  const caster = casters.value.find(({ id }) => id === target.classId);
  return cureCandidates(props.choices, target.classId, target.level, props.catalog).map((index) => {
    const spell = props.choices.spells!.classes[target.classId]!.prepared[index]!;
    const { cl, dc } = numbers(target.classId, spell.spellId, caster?.cl ?? 1, 10 + spell.slotLevel + (caster?.modifier ?? 0));
    return { index, name: spellName(spell.spellId), level: spell.slotLevel, line: detail(spell.spellId, cl, dc).line };
  });
});
function openCure(classId: string, level: number, cl: number, id: string) {
  cureFor.value = { classId, level, cl, id };
}
function confirmCure(index: number) {
  const target = cureFor.value;
  if (!target) return;
  const gaveUp = props.choices.spells!.classes[target.classId]!.prepared[index]!;
  const next = castCure(props.choices, target.classId, index, target.id);
  apply({ spells: next.spells }, `Cast ${spellName(target.id)} · gave up ${spellName(gaveUp.spellId)}`);
  cureFor.value = undefined;
}
const cureLabel = (id: string, cl: number) => {
  const dice = cureDice(texts.value.get(id)?.description.join(' ') ?? '', cl);
  return `${spellName(id)}${dice ? ` (${dice})` : ''}`;
};

// Restore
const restoring = ref<{ classId: string; index: number; cl: number }>();
const restoreSpell = computed(() => restoring.value && props.choices.spells?.classes[restoring.value.classId]?.prepared[restoring.value.index]);
const restoreBuff = computed(() => {
  const spell = restoreSpell.value;
  if (!spell || spell.castAs) return undefined;
  const buff = buffForSpell(props.catalog, spell.spellId, restoring.value!.cl);
  if (buff && state.value.effects.includes(buff.conditionId)) {
    const name = props.catalog.conditions.find(({ id }) => id === buff.conditionId)?.name ?? buff.conditionId;
    const rounds = state.value.rounds?.[buff.conditionId];
    return { name, left: rounds ? leftText(rounds) : undefined };
  }
  const record = lastingFromRow(props.choices, restoring.value!.classId, restoring.value!.index, spell.spellId);
  if (!record) return undefined;
  return { name: spellName(record.spellId), left: record.rounds !== undefined && !record.concentrating ? leftText(record.rounds) : 'concentrating' };
});
const restoreComponents = computed(() => restoreSpell.value?.components?.length ? materialList(props.catalog, restoreSpell.value.components) : undefined);
function openRestore(classId: string, index: number, cl: number) {
  restoring.value = { classId, index, cl };
}
function confirmRestore(choice: { endBuff: boolean; returnComponents: boolean }) {
  const target = restoring.value;
  const spell = restoreSpell.value;
  if (!target || !spell) return;
  const ending = choice.endBuff;
  const next = restorePrepared(props.catalog, props.choices, target.classId, target.index, { endBuff: ending });
  const back = choice.returnComponents && spell.components
    ? returnComponents(props.choices.inventory, props.catalog, spell.components, casts.fullName(spell.spellId), ids) : undefined;
  apply({ spells: next.spells, session: next.session, ...(back ? { inventory: back } : {}) },
    `Restored ${spellName(spell.spellId)}${ending ? ` · ${restoreBuff.value!.name} ended` : ''}${back ? ` · returned ${restoreComponents.value}` : ''}`);
  restoring.value = undefined;
}
const restoreText = computed(() => {
  const spell = restoreSpell.value;
  if (!spell) return '';
  return spell.castAs
    ? `This undoes ${spellName(spell.castAs)} and gives the ${ordinal(spell.slotLevel)}-level slot back to ${spellName(spell.spellId)}.`
    : `This gives back the ${ordinal(spell.slotLevel)}-level slot, so you can cast ${spellName(spell.spellId)} again.`;
});
</script>

<template>
  <section v-if="casters.length" class="table-panel spells-panel" aria-labelledby="spells-heading">
    <div class="panel-heading">
      <h2 id="spells-heading">Spells</h2>
      <span v-if="silent" class="section-note">Silent casting</span>
    </div>
    <p class="spell-line">{{ touchLine }}<template v-if="casters.length === 1"> · {{ casterLine(casters[0]!) }}</template></p>
    <template v-for="caster in casters" :key="caster.id">
      <p v-if="casters.length > 1" class="spell-line">{{ caster.name }}: {{ casterLine(caster) }}</p>
      <p v-for="line in caster.situational" :key="line" class="section-note">{{ line }}</p>
    </template>
    <template v-for="caster in casters" :key="caster.id">
      <h3 v-if="casters.length > 1" class="skill-heading">{{ caster.name }}</h3>
      <ul v-if="caster.orisons.length" class="pill-row" aria-label="At will"><li v-for="(orison, index) in caster.orisons" :key="index" class="pill"><button type="button" class="spell-open" aria-haspopup="dialog" @click="openText(orison.id, caster.id)">{{ orison.name }}</button></li></ul>
      <div v-for="level in caster.levels" :key="level.level" class="spell-level">
        <div class="spell-level-head">
          <h4>{{ ordinal(level.level) }} level</h4>
          <span class="section-note">{{ level.left }} of {{ level.count }} left · DC <ExplainNumber :k="`slots:${caster.id}:${level.level}`" :label="`${caster.name} level ${level.level} save DC`">{{ level.dc }}</ExplainNumber> · defensively DC {{ level.defensive }}</span>
        </div>
        <ul class="spell-rows">
          <template v-if="caster.prepares">
            <li v-for="{ spell, index, dc, cl: rowCl } in level.rows" :key="index" class="spell-row" :class="{ cast: spell.cast }">
              <div class="spell-text">
                <strong><button type="button" class="spell-open" aria-haspopup="dialog" @click="openText(spell.spellId, caster.id)">{{ spellName(spell.spellId) }}</button><span v-if="spell.slot === 'domain'" class="pill pill-d" title="Domain slot">D</span></strong>
                <span class="section-note">{{ detail(spell.spellId, rowCl, dc).line }}</span>
                <span v-if="caster.patronNotes?.[spell.spellId]" class="section-note">{{ caster.patronNotes[spell.spellId] }}</span>
                <span class="section-note">{{ spell.castAs ? `Cast as ${spellName(spell.castAs)}` : spell.cast ? 'Cast' : detail(spell.spellId, rowCl, level.dc).duration }}</span>
                <span v-if="!spell.cast && caster.id === 'witch' && witchFailure(spell)" class="section-note">
                  {{ combat.stats.spellFailure }}% arcane spell failure for somatic spells
                </span>
                <span v-if="!spell.cast && lineOf(spell.spellId, caster.id)" class="component-line" :class="{ error: lineOf(spell.spellId, caster.id)!.missing }">{{ lineOf(spell.spellId, caster.id)!.text }}</span>
              </div>
              <button v-if="spell.cast" type="button" class="button button-quiet" :aria-label="`Restore ${spellName(spell.spellId)}`" @click="openRestore(caster.id, index, caster.cl)">Restore</button>
              <button v-else type="button" class="button button-secondary" :aria-label="`Cast ${spellName(spell.spellId)}${lineOf(spell.spellId, caster.id)?.missing ? ' anyway' : ''}`"
                :disabled="checksPreparation(caster.id) && !validClassCast(caster.id, index)"
                @click="castRow(caster.id, index, spell, rowCl, dc)">{{ lineOf(spell.spellId, caster.id)?.missing ? 'Cast anyway' : 'Cast' }}</button>
              <button v-if="spell.cast && caster.id === 'magus' && canRecall" type="button" class="button button-secondary"
                :aria-label="`Recall ${spellName(spell.spellId)}`" @click="recalling = index">Recall</button>
            </li>
            <li v-if="level.cure && caster.id === 'cleric'" class="spell-row">
              <div class="spell-text">
                <strong><button type="button" class="spell-open" aria-haspopup="dialog" @click="openText(level.cure, caster.id)">{{ cureLabel(level.cure, level.cureCl) }}</button></strong>
                <span class="section-note">Spontaneous: gives up a prepared {{ ordinal(level.level) }}-level spell that isn't a domain spell</span>
              </div>
              <button type="button" class="button button-secondary" :disabled="!cureCandidates(choices, caster.id, level.level, catalog).length"
                :aria-label="`Cast ${spellName(level.cure)}`" @click="openCure(caster.id, level.level, level.cureCl, level.cure)">Cast</button>
            </li>
          </template>
          <template v-else>
            <li v-for="spell in level.known" :key="spell.id" class="spell-row">
              <div class="spell-text">
                <strong><button type="button" class="spell-open" aria-haspopup="dialog" @click="openText(spell.id, caster.id)">{{ sentence(spell.name) }}</button></strong>
                <span class="section-note">{{ detail(spell.id, spell.cl, spell.dc).line }}</span>
                <span class="section-note">{{ detail(spell.id, spell.cl, spell.dc).duration }}</span>
                <span v-if="lineOf(spell.id, caster.id)" class="component-line" :class="{ error: lineOf(spell.id, caster.id)!.missing }">{{ lineOf(spell.id, caster.id)!.text }}</span>
              </div>
              <button type="button" class="button button-secondary" :disabled="level.left < 1" :aria-label="`Cast ${sentence(spell.name)}${lineOf(spell.id, caster.id)?.missing ? ' anyway' : ''}`"
                @click="castKnown(caster.id, level.level, level.total, spell.id, spell.cl, spell.dc)">{{ lineOf(spell.id, caster.id)?.missing ? 'Cast anyway' : 'Cast' }}</button>
            </li>
            <li class="spell-pips">
              <span class="pips" role="group" :aria-label="`${caster.name} level ${level.level} slots`">
                <button v-for="n in level.total" :key="n" type="button" class="pip" :class="{ spent: n - 1 >= level.left }" :aria-pressed="n - 1 >= level.left"
                  :aria-label="n - 1 < level.left ? `Use a level ${level.level} slot` : `Restore a level ${level.level} slot`"
                  @click="slotPip(caster.id, level.level, level.total, n - 1, level.left)" />
              </span>
            </li>
          </template>
          <template v-if="level.spirit">
            <li class="spell-row spirit-magic-head">
              <div class="spell-text">
                <strong>Spirit magic</strong>
                <span class="section-note">{{ level.spirit.left }} of 1 left · DC {{ level.dc }}</span>
              </div>
              <span class="pips" role="group" :aria-label="`Spirit magic level ${level.level} slot`">
                <button type="button" class="pip" :class="{ spent: level.spirit.left < 1 }" :aria-pressed="level.spirit.left < 1"
                  :aria-label="level.spirit.left > 0 ? `Use the level ${level.level} spirit magic slot` : `Restore the level ${level.level} spirit magic slot`"
                  @click="spiritPip(level.level, level.spirit.left)" />
              </span>
            </li>
            <li v-for="spell in level.spirit.spells" :key="spell.id" class="spell-row spirit-magic-spell">
              <div class="spell-text">
                <strong><button type="button" class="spell-open" aria-haspopup="dialog" @click="openText(spell.id, caster.id, level.level)">{{ spell.name }}</button></strong>
                <span class="section-note">{{ spell.spirit }} spirit<template v-if="spell.note"> · {{ spell.note }}</template></span>
                <span class="section-note">{{ detail(spell.id, spell.cl, spell.dc).line }}</span>
                <span class="section-note">{{ detail(spell.id, spell.cl, spell.dc).duration }}</span>
                <span v-if="lineOf(spell.id, caster.id)" class="component-line" :class="{ error: lineOf(spell.id, caster.id)!.missing }">{{ lineOf(spell.id, caster.id)!.text }}</span>
              </div>
              <button type="button" class="button button-secondary" :disabled="level.spirit.left < 1"
                :aria-label="`Cast ${spell.name} with spirit magic${lineOf(spell.id, caster.id)?.missing ? ' anyway' : ''}`"
                @click="castSpirit(level.level, spell.id, spell.cl, spell.dc)">{{ lineOf(spell.id, caster.id)?.missing ? 'Cast anyway' : 'Cast' }}</button>
            </li>
          </template>
        </ul>
      </div>
    </template>
  </section>

  <SheetDialog v-if="read" title="Spell details" label-id="spell-details-title" @close="reading = undefined">
    <div class="spell-details">
      <SpellInspector :spell="read.spell" :text="texts.get(read.spellId)" :failed="textsFailed" :catalog="catalog" :class-id="read.classId"
        :inventory="choices.inventory" :resolved-level="read.level" :silent="silent" />
    </div>
  </SheetDialog>
  <CureSheet v-if="cureFor" :cure="spellName(cureFor.id)" :choices="cureChoices" @close="cureFor = undefined" @confirm="confirmCure" />
  <MagusRecall v-if="recalling !== undefined" :index="recalling" v-bind="props" @close="recalling = undefined" />

  <RestoreSpellSheet v-if="restoring && restoreSpell" :title="`Restore ${spellName(restoreSpell.spellId)}?`" :text="restoreText" :buff="restoreBuff"
    :components="restoreComponents" :return-default="choices.returnComponents !== false" @close="restoring = undefined" @confirm="confirmRestore" />
  <SpellComponentSheet v-if="casts.pending.value" :catalog="catalog" :spell-id="casts.pending.value.spellId" :class-id="casts.pending.value.classId"
    :inventory="choices.inventory" :name="casts.pending.value.name" @close="casts.pending.value = undefined"
    @cast="(choice) => casts.confirm(choice)" />
</template>
