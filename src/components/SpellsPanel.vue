<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import type { PreparedSpell } from '../engine/character';
import { concentration, actionLabel, buffForSpell, castCure, castPrepared, cureCandidates, cureDice, cureSpellId, durationLabel, resolveRange, restorePrepared, saveLabel, startBuff } from '../engine/spell-casting';
import { isPreparedCaster } from '../engine/spell-preparation';
import { useSlot } from '../engine/session';
import { loadSpellTexts, type SpellText } from '../catalog/spell-texts';
import CureSheet, { type CureChoice } from './CureSheet.vue';
import SheetDialog from './SheetDialog.vue';
import type { CombatProps } from './useCombat';
import { signed, useTable } from './useTable';
import { useTableUndo } from './useTableUndo';

const props = defineProps<CombatProps>();
const { state } = useTable(props);
const { apply } = useTableUndo(props);

const texts = ref<Map<string, SpellText>>(new Map());
onMounted(async () => { texts.value = await loadSpellTexts(); });

const ordinal = (level: number) => `${level}${level === 1 ? 'st' : level === 2 ? 'nd' : level === 3 ? 'rd' : 'th'}`;
/** Spell names read as sentence case here: Cure light wounds, Shield of faith. */
const sentence = (name: string) => name.charAt(0) + name.slice(1).toLowerCase();
const spellName = (id: string) => sentence(props.catalog.spells.find((spell) => spell.id === id)?.name ?? id);
const combatCasting = computed(() => props.result.progression.ownedFeatIds.has('combat-casting'));

/** Action, range and save of a spell at a caster level and DC. */
function detail(spellId: string, casterLevel: number, dc: number) {
  const text = texts.value.get(spellId);
  if (!text) return { line: '', duration: '' };
  const line = [actionLabel(text.castingTime), resolveRange(text.range, casterLevel), saveLabel(text.save, dc)].filter(Boolean).join(' · ');
  return { line, duration: durationLabel(text.duration, casterLevel) };
}

const casters = computed(() => props.result.progression.classHistory.flatMap((entry) => {
  const characterClass = props.catalog.classes.find(({ id }) => id === entry.id);
  const casting = entry.casting;
  if (!casting || !characterClass || casting.casterLevel < 1) return [];
  const prepares = isPreparedCaster(characterClass);
  const modifier = props.result.currentAbilities[casting.ability].modifier ?? 0;
  const cl = casting.casterLevel;
  const known = [...casting.granted, ...casting.learned];
  const unique = (list: typeof known) => [...new Map(list.map((spell) => [spell.id, spell])).values()];
  const stored = props.choices.spells?.classes[entry.id]?.prepared ?? [];
  const slotLevels = casting.slots.filter(({ level, accessible }) => level >= 1 && accessible);
  const levels = slotLevels.map((slot) => {
    const total = (slot.base ?? 0) + slot.bonus + slot.extra;
    const dc = 10 + slot.level + modifier;
    const rows = prepares
      ? stored.flatMap((spell, index) => spell.slotLevel === slot.level ? [{ spell, index }] : [])
      : [];
    const preparedCount = rows.length;
    const used = prepares ? rows.filter(({ spell }) => spell.cast).length : Math.min(total, state.value.slotsUsed[entry.id]?.[slot.level] ?? 0);
    const count = prepares ? preparedCount : total;
    return {
      level: slot.level, total, count, left: count - used, dc, defensive: 15 + 2 * slot.level, rows,
      known: prepares ? [] : unique(known.filter((spell) => spell.levels[entry.id] === slot.level)),
      cure: entry.id === 'cleric' ? cureSpellId(slot.level) : undefined,
    };
  });
  const orisons = prepares
    ? stored.filter(({ slotLevel }) => slotLevel === 0).map(({ spellId }) => spellName(spellId))
    : unique(known.filter((spell) => spell.levels[entry.id] === 0)).map(({ name }) => sentence(name));
  return [{ id: entry.id, name: entry.name, prepares, cl, modifier, levels, orisons, conc: concentration(cl, modifier, combatCasting.value) }];
}));
const touchLine = computed(() => `Melee touch ${signed(props.combat.stats.melee)} · Ranged touch ${signed(props.combat.stats.ranged)}`);
const concLine = (conc: { value: number; defensive?: number }) =>
  `Concentration ${signed(conc.value)}${conc.defensive !== undefined ? ` (${signed(conc.defensive)} defensively)` : ''}`;

// Casting
function afterCast(next: typeof props.choices, name: string, spellId: string, cl: number, extra = '') {
  const { choices, flash } = startBuff(props.catalog, next, name, spellId, cl);
  apply({ session: choices.session, spells: choices.spells }, extra ? `${flash} · ${extra}` : flash);
}
function castRow(classId: string, index: number, spell: PreparedSpell, cl: number) {
  afterCast(castPrepared(props.choices, classId, index), spellName(spell.spellId), spell.spellId, cl);
}
function castKnown(classId: string, level: number, total: number, spellId: string, cl: number) {
  const session = useSlot(state.value, classId, level, 1, total);
  afterCast({ ...props.choices, session }, spellName(spellId), spellId, cl);
}
function slotPip(classId: string, level: number, total: number, index: number, left: number) {
  apply({ session: useSlot(state.value, classId, level, index < left ? 1 : -1, total) }, '', false);
}

// Cleric cure
const cureFor = ref<{ classId: string; level: number; cl: number; id: string }>();
const cureChoices = computed<CureChoice[]>(() => {
  const target = cureFor.value;
  if (!target) return [];
  return cureCandidates(props.choices, target.classId, target.level).map((index) => {
    const spell = props.choices.spells!.classes[target.classId]!.prepared[index]!;
    const cl = casters.value.find(({ id }) => id === target.classId)?.cl ?? 1;
    return { index, name: spellName(spell.spellId), level: spell.slotLevel, line: detail(spell.spellId, cl, 10 + spell.slotLevel + (casters.value.find(({ id }) => id === target.classId)?.modifier ?? 0)).line };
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
const endBuff = ref(true);
const restoreSpell = computed(() => restoring.value && props.choices.spells?.classes[restoring.value.classId]?.prepared[restoring.value.index]);
const restoreBuff = computed(() => {
  const spell = restoreSpell.value;
  if (!spell || spell.castAs) return undefined;
  const buff = buffForSpell(props.catalog, spell.spellId, restoring.value!.cl);
  if (!buff || !state.value.effects.includes(buff.conditionId)) return undefined;
  const name = props.catalog.conditions.find(({ id }) => id === buff.conditionId)?.name ?? buff.conditionId;
  return { name, left: state.value.rounds?.[buff.conditionId] };
});
function openRestore(classId: string, index: number, cl: number) {
  restoring.value = { classId, index, cl };
  endBuff.value = true;
}
function confirmRestore() {
  const target = restoring.value;
  const spell = restoreSpell.value;
  if (!target || !spell) return;
  const ending = Boolean(restoreBuff.value) && endBuff.value;
  const next = restorePrepared(props.catalog, props.choices, target.classId, target.index, { endBuff: ending });
  apply({ spells: next.spells, session: next.session },
    `Restored ${spellName(spell.spellId)}${ending ? ` · ${restoreBuff.value!.name} ended` : ''}`);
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
    </div>
    <p class="spell-line">{{ touchLine }}<template v-if="casters.length === 1"> · {{ concLine(casters[0]!.conc) }}</template></p>
    <p v-for="caster in casters.length > 1 ? casters : []" :key="caster.id" class="spell-line">{{ caster.name }}: {{ concLine(caster.conc) }}</p>
    <template v-for="caster in casters" :key="caster.id">
      <h3 v-if="casters.length > 1" class="skill-heading">{{ caster.name }}</h3>
      <ul v-if="caster.orisons.length" class="pill-row" aria-label="At will"><li v-for="name in caster.orisons" :key="name" class="pill">{{ name }}</li></ul>
      <div v-for="level in caster.levels" :key="level.level" class="spell-level">
        <div class="spell-level-head">
          <h4>{{ ordinal(level.level) }} level</h4>
          <span class="section-note">{{ level.left }} of {{ level.count }} left · DC {{ level.dc }} · defensively DC {{ level.defensive }}</span>
        </div>
        <ul class="spell-rows">
          <template v-if="caster.prepares">
            <li v-for="{ spell, index } in level.rows" :key="index" class="spell-row" :class="{ cast: spell.cast }">
              <div class="spell-text">
                <strong>{{ spellName(spell.spellId) }}<span v-if="spell.slot === 'domain'" class="pill pill-d" title="Domain slot">D</span></strong>
                <span class="section-note">{{ detail(spell.spellId, caster.cl, level.dc).line }}</span>
                <span class="section-note">{{ spell.castAs ? `Cast as ${spellName(spell.castAs)}` : spell.cast ? 'Cast' : detail(spell.spellId, caster.cl, level.dc).duration }}</span>
              </div>
              <button v-if="spell.cast" type="button" class="button button-quiet" :aria-label="`Restore ${spellName(spell.spellId)}`" @click="openRestore(caster.id, index, caster.cl)">Restore</button>
              <button v-else type="button" class="button button-secondary" :aria-label="`Cast ${spellName(spell.spellId)}`" @click="castRow(caster.id, index, spell, caster.cl)">Cast</button>
            </li>
            <li v-if="level.cure && caster.id === 'cleric'" class="spell-row">
              <div class="spell-text">
                <strong>{{ cureLabel(level.cure, caster.cl) }}</strong>
                <span class="section-note">Spontaneous: gives up a prepared {{ ordinal(level.level) }}-level spell that isn't a domain spell</span>
              </div>
              <button type="button" class="button button-secondary" :disabled="!cureCandidates(choices, caster.id, level.level).length"
                :aria-label="`Cast ${spellName(level.cure)}`" @click="openCure(caster.id, level.level, caster.cl, level.cure)">Cast</button>
            </li>
          </template>
          <template v-else>
            <li v-for="spell in level.known" :key="spell.id" class="spell-row">
              <div class="spell-text">
                <strong>{{ sentence(spell.name) }}</strong>
                <span class="section-note">{{ detail(spell.id, caster.cl, level.dc).line }}</span>
                <span class="section-note">{{ detail(spell.id, caster.cl, level.dc).duration }}</span>
              </div>
              <button type="button" class="button button-secondary" :disabled="level.left < 1" :aria-label="`Cast ${sentence(spell.name)}`"
                @click="castKnown(caster.id, level.level, level.total, spell.id, caster.cl)">Cast</button>
            </li>
            <li class="spell-pips">
              <span class="pips" role="group" :aria-label="`${caster.name} level ${level.level} slots`">
                <button v-for="n in level.total" :key="n" type="button" class="pip" :class="{ spent: n - 1 >= level.left }" :aria-pressed="n - 1 >= level.left"
                  :aria-label="n - 1 < level.left ? `Use a level ${level.level} slot` : `Restore a level ${level.level} slot`"
                  @click="slotPip(caster.id, level.level, level.total, n - 1, level.left)" />
              </span>
            </li>
          </template>
        </ul>
      </div>
    </template>
  </section>

  <CureSheet v-if="cureFor" :cure="spellName(cureFor.id)" :choices="cureChoices" @close="cureFor = undefined" @confirm="confirmCure" />

  <SheetDialog v-if="restoring && restoreSpell" :title="`Restore ${spellName(restoreSpell.spellId)}?`" label-id="restore-title" @close="restoring = undefined">
    <div class="sheet-form">
      <p>{{ restoreText }}</p>
      <label v-if="restoreBuff" class="check-row">
        <input v-model="endBuff" type="checkbox" />
        <span>Also end {{ restoreBuff.name }}{{ restoreBuff.left ? ` (${restoreBuff.left} rounds left)` : '' }}</span>
      </label>
    </div>
    <template #footer>
      <button type="button" class="button button-primary" data-autofocus @click="confirmRestore">Restore</button>
      <button type="button" class="button button-secondary" @click="restoring = undefined">Keep it cast</button>
    </template>
  </SheetDialog>
</template>
