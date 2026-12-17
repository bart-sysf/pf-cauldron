<script setup lang="ts">
import ExplainNumber from './ExplainNumber.vue';
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome';
import { computed, nextTick, ref } from 'vue';
import { turnedOffExpansionSpell } from '../catalog/character-catalog';
import type { Catalog } from '../catalog/types';
import type { Inventory, PreparedSpell } from '../engine/character';
import {
  domainName, domainSpellMatches, findSpell, heldDomains, isOpposition, metamagicTag, preparationSlots, preparedDomainProblem, preparedSpellLevel, spellAvailability, spontaneousKind, spontaneousSpell, validPreparedInstance,
  type SlotKind,
} from '../engine/spell-preparation';
import { componentLine, slotWarning } from '../engine/spell-components';
import { icons } from '../icons';
import SavedPreparationsMenu from './SavedPreparationsMenu.vue';
import type { SpellsApi } from './useSpells';
import { isExtractCaster } from '../engine/extracts';

const props = defineProps<{ catalog: Catalog; api: SpellsApi; channelHref: string; compact: boolean; inventory?: Inventory }>();
const ctx = computed(() => props.api.ctx.value!);
const prepared = computed(() => props.api.prepared.value);
const domains = computed(() => heldDomains(ctx.value));
const orisons = computed(() => ctx.value.characterClass.progression?.casting?.mode === 'spellbook' ? 'Cantrips' : 'Orisons');

interface Row { key: string; level: number; kind: SlotKind; index?: number; entry?: PreparedSpell; double?: boolean }
const levels = computed(() => {
  const slots = preparationSlots(ctx.value);
  const numbers = [...new Set([...slots.map(({ level }) => level), ...prepared.value.map(({ slotLevel }) => slotLevel)])].sort((a, b) => a - b);
  return numbers.map((level) => {
    const capacity = slots.find((row) => row.level === level);
    const rows: Row[] = [];
    const entries = prepared.value.map((entry, index) => ({ entry, index })).filter(({ entry }) => entry.slotLevel === level);
    for (const kind of ['domain', 'school'] as const) {
      const mine = entries.filter(({ entry }) => entry.slot === kind);
      for (const { entry, index } of mine) rows.push({ key: `${level}:${kind}:${index}`, level, kind, index, entry });
      for (let open = mine.length; open < (capacity?.[kind] ?? 0); open++) rows.push({ key: `${level}:${kind}:e${open}`, level, kind });
    }
    const regular = entries.filter(({ entry }) => entry.slot === 'regular');
    const skipped = new Set<number>();
    for (const { entry, index } of regular) {
      if (skipped.has(index)) continue;
      const spell = findSpell(props.catalog, entry.spellId);
      const pair = spell && isOpposition(spell, ctx.value)
        ? regular.find((other) => other.index !== index && !skipped.has(other.index) && other.entry.spellId === entry.spellId) : undefined;
      if (pair) skipped.add(pair.index);
      rows.push({ key: `${level}:regular:${index}`, level, kind: 'regular', index, entry, double: Boolean(pair) });
    }
    for (let open = regular.length; open < (capacity?.regular ?? 0); open++) rows.push({ key: `${level}:regular:e${open}`, level, kind: 'regular' });
    const used = regular.length;
    const domainFilled = rows.some((row) => row.kind === 'domain' && row.entry);
    const schoolFilled = rows.some((row) => row.kind === 'school' && row.entry);
    return {
      level, rows, capacity, used, total: capacity?.regular ?? 0, domainFilled, schoolFilled,
      hasDomain: Boolean(capacity?.domain), hasSchool: Boolean(capacity?.school),
    };
  });
});
const flat = computed(() => levels.value.flatMap(({ rows }) => rows));
const rovingKey = ref('');
const rovingIndex = computed(() => Math.max(0, flat.value.findIndex(({ key }) => key === rovingKey.value)));
const sourceProblem = (id: string) => turnedOffExpansionSpell(props.catalog, id, 'Remove it from your prepared spells', ctx.value.characterClass.id);
const warningFor = (row: Row) => row.entry
  ? sourceProblem(row.entry.spellId)?.message ?? slotWarning(props.catalog, row.entry.spellId, ctx.value.characterClass.id, props.inventory)
  : undefined;
const lineFor = (row: Row) => row.entry ? componentLine(props.catalog, row.entry.spellId, ctx.value.characterClass.id, props.inventory) : undefined;
const slotName = (row: Row) => row.entry
  ? sourceProblem(row.entry.spellId)?.name ?? props.api.spellName(row.entry.spellId)
  : `an empty level ${row.level} slot`;
const unavailable = (row: Row) => {
  if (!row.entry || row.index === undefined) return;
  const disabled = sourceProblem(row.entry.spellId);
  if (disabled) return disabled.message;
  if (row.entry.slot !== 'domain' && ctx.value.characterClass.id !== 'witch' && !isExtractCaster(ctx.value.characterClass.id)) return;
  const spell = findSpell(props.catalog, row.entry.spellId);
  if (!spell) return 'This spell is unavailable.';
  const domainProblem = preparedDomainProblem(row.entry, ctx.value);
  if (domainProblem) return domainProblem;
  const availability = spellAvailability(spell, ctx.value, { level: row.level, slot: row.kind });
  if (!availability.ok) return availability.reason;
  if (!validPreparedInstance(prepared.value, row.index, ctx.value)) return 'This preparation does not fit the available slots.';
};

function isActive(row: Row) {
  const active = props.api.active.value;
  if (!active || active.level !== row.level || active.slot !== row.kind) return false;
  if (row.index !== undefined) return active.index === row.index;
  return active.index === undefined && flat.value.find((other) => other.level === row.level && other.kind === row.kind && other.index === undefined)?.key === row.key;
}
function activate(row: Row, event?: Event) {
  rovingKey.value = row.key;
  props.api.activate({ level: row.level, slot: row.kind, index: row.index });
  const trigger = event?.currentTarget;
  lastTrigger = trigger instanceof HTMLElement ? trigger : undefined;
}
let lastTrigger: HTMLElement | undefined;
defineExpose({ restoreFocus: () => { if (lastTrigger?.isConnected) lastTrigger.focus(); } });
function focusRow(index: number) {
  const row = flat.value[index];
  if (!row) return;
  rovingKey.value = row.key;
  void nextTick(() => document.getElementById(`slot-${row.key}`)?.focus());
}
function onKey(event: KeyboardEvent, row: Row, index: number) {
  if (event.target !== event.currentTarget) return;
  if (event.key === 'ArrowDown') { event.preventDefault(); focusRow(Math.min(flat.value.length - 1, index + 1)); }
  else if (event.key === 'ArrowUp') { event.preventDefault(); focusRow(Math.max(0, index - 1)); }
  else if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); activate(row, event); }
  else if ((event.key === 'Delete' || event.key === 'Backspace') && row.index !== undefined) { event.preventDefault(); props.api.removeAt(row.index); focusRow(Math.min(index, flat.value.length - 2)); }
}
/** Switches the domain and shows the new domain spell in the side column; on a phone the sheet stays closed. */
function switchDomain(row: Row) {
  props.api.domainAt(row.level);
  if (!props.compact) props.api.activate({ level: row.level, slot: 'domain', index: row.index });
}
const baseLevel = (entry: PreparedSpell) => {
  const spell = findSpell(props.catalog, entry.spellId);
  if (!spell) return entry.slotLevel;
  return preparedSpellLevel(spell, entry, ctx.value) ?? entry.slotLevel;
};
const domainNote = (entry: PreparedSpell) => entry.slot === 'domain'
  ? domainSpellMatches(entry.spellId, ctx.value, entry.domain).find(({ level }) => level === baseLevel(entry))?.note
  : undefined;
const emptyLabel = (row: Row) => {
  const word = orisons.value.toLowerCase().slice(0, -1);
  return row.level === 0 ? `Choose ${/^[aeiou]/.test(word) ? 'an' : 'a'} ${word}` : `Choose a level ${row.level} spell`;
};
const kind = computed(() => spontaneousKind(ctx.value));
const lowerWord = computed(() => kind.value === 'positive' ? 'cure' : kind.value === 'negative' ? 'inflict' : 'summon');
const spontaneousNote = (level: number) => spontaneousSpell(level, ctx.value);
const day = computed(() => props.api.wandering.value);
const pickedHexes = computed(() => day.value?.day.wanderingHexes ?? []);
function chooseSpirit(event: Event) {
  const value = (event.target as HTMLSelectElement).value;
  props.api.setWandering({ ...(value ? { wanderingSpirit: value } : {}), wanderingHexes: pickedHexes.value });
}
function chooseHex(index: number, event: Event) {
  const value = (event.target as HTMLSelectElement).value;
  const list = [...pickedHexes.value];
  if (value) list[index] = value;
  else list.splice(index, 1);
  props.api.setWandering({ ...(day.value?.day.wanderingSpirit ? { wanderingSpirit: day.value.day.wanderingSpirit } : {}), wanderingHexes: list });
}
const status = computed(() => props.api.basedOnName.value
  ? `Based on “${props.api.basedOnName.value}”${props.api.changed.value ? ' · changed' : ''}` : '');
</script>

<template>
  <section class="spell-board" aria-labelledby="board-heading">
    <h2 id="board-heading" class="visually-hidden">Prepared spells</h2>
    <div class="board-toolbar">
      <SavedPreparationsMenu v-if="!compact" :api="api" />
      <button v-if="!compact" type="button" class="button button-secondary" :disabled="!api.fillable.value" @click="api.fillSlots">Fill empty slots</button>
      <button type="button" class="button button-secondary" @click="api.clearSlots">Clear all</button>
      <span v-if="status" class="board-status" role="status">{{ status }}</span>
    </div>
    <section v-if="day && day.level >= 4" class="shaman-day" aria-labelledby="spirits-today-heading">
      <h3 id="spirits-today-heading" class="skill-heading">Spirits today</h3>
      <p class="section-note">Your {{ day.mainSpirit?.name }} spirit is always with you. Each day you bond with a second spirit, and a rest clears the choice.</p>
      <div class="field">
        <label for="wandering-spirit">Wandering spirit</label>
        <select id="wandering-spirit" :value="day.day.wanderingSpirit ?? ''" @change="chooseSpirit">
          <option value="">Choose a spirit</option>
          <option v-for="spirit in day.spirits" :key="spirit.id" :value="spirit.id">{{ spirit.name }}</option>
        </select>
      </div>
      <div v-for="index in day.hexCount" :key="index" class="field">
        <label :for="`wandering-hex-${index}`">Wandering hex<template v-if="day.hexCount > 1"> {{ index }}</template></label>
        <select :id="`wandering-hex-${index}`" :value="pickedHexes[index - 1] ?? ''" @change="chooseHex(index - 1, $event)">
          <option value="">Choose a hex</option>
          <option v-for="hex in day.hexes.filter(({ id }) => id === pickedHexes[index - 1] || !pickedHexes.includes(id))" :key="hex.id" :value="hex.id">{{ hex.name }} · {{ hex.spirit }}</option>
        </select>
      </div>
      <p v-if="day.missing" class="section-note" role="status">{{ day.missing }}</p>
    </section>
    <p v-if="ctx.missingFamiliar" class="section-note">Choose a familiar before preparing Witch spells.</p>
    <p v-if="kind === 'unchosen'" class="section-note">
      <a :href="channelHref">Choose positive or negative energy</a> to see spontaneous spells.
    </p>
    <p v-for="line in api.dcNotes.value" :key="line" class="section-note board-dc-note">{{ line }}</p>
    <ul class="board" aria-label="Spell slots">
      <template v-for="group in levels" :key="group.level">
        <li class="board-level" role="presentation">
          <h3 :id="`spells:${ctx.characterClass.id}:${group.level}`" tabindex="-1">{{ group.level === 0 ? orisons : `Level ${group.level}` }}</h3>
          <span class="choice-count-pill" :class="{ 'is-full': group.used >= group.total && (!group.hasDomain || group.domainFilled) && (!group.hasSchool || group.schoolFilled) }">
            {{ group.used }} of {{ group.total }}<template v-if="group.hasDomain"> · domain <template v-if="group.domainFilled">✓</template><template v-else>open</template></template><template v-if="group.hasSchool"> · school <template v-if="group.schoolFilled">✓</template><template v-else>open</template></template>
          </span>
          <span v-if="group.capacity?.dc !== null && group.capacity" class="board-dc">Save DC <ExplainNumber :k="`slots:${ctx.characterClass.id}:${group.level}`" :label="`Level ${group.level} save DC`">{{ group.capacity.dc }}</ExplainNumber></span>
        </li>
        <li v-for="row in group.rows" :id="`slot-${row.key}`" :key="row.key" class="slot-row" :class="{ 'is-empty': !row.entry, 'is-active': isActive(row) }"
          :tabindex="flat[rovingIndex]?.key === row.key ? 0 : -1" :aria-current="isActive(row) ? 'true' : undefined"
          :aria-label="row.entry ? `${slotName(row)}, level ${row.level} ${row.kind} slot${warningFor(row) ? `, ${warningFor(row)}` : ''}` : `${emptyLabel(row)}, ${row.kind} slot`"
          @focus="rovingKey = row.key" @keydown="onKey($event, row, flat.indexOf(row))" @click="activate(row, $event)">
          <span class="slot-kind" aria-hidden="true">{{ row.kind === 'domain' ? 'DOM' : row.kind === 'school' ? 'SCH' : '' }}</span>
          <span v-if="row.kind === 'domain' && domains.length > 1 && row.entry" class="seg domain-toggle" role="group"
            :aria-label="`Domain for level ${row.level}: ${domains.map((domain) => domainName(catalog, domain)).join(' or ')}`" @click.stop>
            <button v-for="domain in domains" :key="domain" type="button" :aria-pressed="row.entry.domain === domain"
              @click="row.entry.domain !== domain && switchDomain(row)">{{ domainName(catalog, domain) }}</button>
          </span>
          <span class="slot-body">
            <template v-if="row.entry">
              <span class="slot-title">
                <button type="button" class="star slot-star" :aria-pressed="api.favorites.value.includes(row.entry.spellId)"
                  :aria-label="`Favorite ${api.spellName(row.entry.spellId)}`" @click.stop="api.toggleFavorite(row.entry.spellId)">
                  <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M10 1.8l2.4 5.2 5.6.6-4.2 3.8 1.2 5.6L10 14.2 5 17l1.2-5.6L2 7.6l5.6-.6z" /></svg>
                </button>
                <strong class="slot-name">{{ slotName(row) }}</strong>
              </span>
              <span v-if="row.entry.combinedFormulaId" class="slot-note">+ {{ api.spellName(row.entry.combinedFormulaId) }} · combined</span>
              <span v-if="row.entry.infused" class="slot-note">Infused<template v-if="row.entry.infusion"> · {{ row.entry.infusion.recipient }} · {{ row.entry.infusion.state }}</template></span>
              <span v-if="isExtractCaster(ctx.characterClass.id) && row.entry.cast" class="slot-note">Committed until rest</span>
              <span v-if="unavailable(row)" class="slot-warning">{{ unavailable(row) }}</span>
              <span v-if="domainNote(row.entry)" class="slot-note">{{ domainNote(row.entry) }}</span>
              <span v-if="ctx.casting.patronNotes?.[row.entry.spellId]" class="slot-note">{{ ctx.casting.patronNotes[row.entry.spellId] }}</span>
              <span v-if="ctx.casting.listOrigins?.[row.entry.spellId]" class="slot-note">{{ ctx.casting.listOrigins[row.entry.spellId] }}</span>
              <span v-for="id in row.entry.metamagic ?? []" :key="id" class="mm">{{ metamagicTag(id) }}</span>
              <span v-if="row.double" class="mm">Opposition · 2 slots</span>
              <span v-if="baseLevel(row.entry) !== row.entry.slotLevel" class="slot-note">Level {{ baseLevel(row.entry) }} spell in a level {{ row.entry.slotLevel }} slot</span>
              <span v-if="lineFor(row)" class="slot-warning" :class="{ 'is-met': !lineFor(row)!.missing }"><FontAwesomeIcon :icon="lineFor(row)!.missing ? icons.warning : icons.check" class="button-icon" aria-hidden="true" />{{ lineFor(row)!.text }}</span>
            </template>
            <span v-else class="slot-empty">{{ emptyLabel(row) }}</span>
          </span>
          <span v-if="row.entry && row.index !== undefined" class="row-tools" @click.stop>
            <button type="button" class="button-icon-only" :disabled="isExtractCaster(ctx.characterClass.id) && row.entry.cast" :aria-label="`Remove ${api.spellName(row.entry.spellId)}`" @click="api.removeAt(row.index!)">
              <FontAwesomeIcon :icon="icons.xmark" /></button>
          </span>
        </li>
        <li v-if="kind !== 'none' && kind !== 'unchosen' && group.level >= 1 && spontaneousNote(group.level)" class="board-note" role="presentation">
          <template v-if="group.level === 1">Any level 1 spell can become <b>{{ spontaneousNote(1)!.name }}</b></template>
          <template v-else>Any level {{ group.level }} spell can become <b>{{ spontaneousNote(group.level)!.name }}</b> or a lower {{ lowerWord }}</template>
        </li>
      </template>
    </ul>
    <p v-if="!levels.length" class="section-note">No spell slots yet.</p>
  </section>
</template>
