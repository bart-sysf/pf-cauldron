<script setup lang="ts">
import ExplainNumber from './ExplainNumber.vue';
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome';
import { computed } from 'vue';
import type { Catalog, Spell } from '../catalog/types';
import type { Inventory } from '../engine/character';
import { componentLine } from '../engine/spell-components';
import { dcModifier, type PrepContext } from '../engine/spell-preparation';
import { regularSlots, spellLevelFor } from '../engine/spell-progression';
import { icons } from '../icons';
import type { SpellsApi } from './useSpells';

const props = defineProps<{ catalog: Catalog; api: SpellsApi; inspected: string; inventory?: Inventory }>();
const emit = defineEmits<{ inspect: [id: string] }>();
const ctx = computed(() => props.api.ctx.value as PrepContext);
const modifier = computed(() => dcModifier(ctx.value));
const abbreviation = computed(() => ctx.value.casting.ability.charAt(0).toUpperCase() + ctx.value.casting.ability.slice(1));
function grantLabel(spell: Spell) {
  const { casting, characterClass } = ctx.value;
  const origin = casting.grantOrigins?.[spell.id];
  if (origin) return origin[0].toUpperCase() + origin.slice(1);
  if (characterClass.id === 'sorcerer' && casting.granted.some(({ id }) => id === spell.id)) return 'Bloodline';
}
function grantNote(spell: Spell) {
  const { casting } = ctx.value;
  if (spell.id === 'summon-monster-v' && casting.grantOrigins?.[spell.id] === 'mystery'
    && !casting.learned.some(({ id }) => id === spell.id)) return 'Flame mystery grant: fire elementals only.';
}

const lineFor = (spell: Spell) => componentLine(props.catalog, spell.id, ctx.value.characterClass.id, props.inventory);
const levels = computed(() => ctx.value.casting.slots.filter((slot) => slot.accessible).map((slot) => {
  const classId = ctx.value.characterClass.id;
  const known = [...new Map([...ctx.value.casting.granted, ...ctx.value.casting.learned].map((spell) => [spell.id, spell])).values()]
    .filter((spell: Spell) => spellLevelFor(spell, classId, ctx.value.casting) === slot.level).sort((a, b) => a.name.localeCompare(b.name));
  const perDay = slot.atWill ? 'at will' : `${regularSlots(slot)} per day${slot.bonus ? ` (${(slot.base ?? 0) + (slot.item ?? 0)} + ${slot.bonus} ${abbreviation.value})` : ''}`;
  return { level: slot.level, known, perDay, dc: modifier.value === null ? null : 10 + slot.level + modifier.value };
}));
</script>

<template>
  <div class="known-spells">
    <p class="section-note">Spell picks stay in creation and level up.</p>
    <p v-for="line in api.dcNotes.value" :key="line" class="section-note">{{ line }}</p>
    <section v-for="group in levels" :key="group.level" class="form-section equipment-block known-level" :aria-labelledby="`known-${group.level}`">
      <div class="board-level">
        <h3 :id="`known-${group.level}`">{{ group.level === 0 ? (ctx.characterClass.id === 'oracle' ? 'Orisons' : 'Cantrips') : `Level ${group.level}` }}</h3>
        <span class="choice-count-pill">{{ group.perDay }}</span>
        <span v-if="group.dc !== null" class="board-dc">Save DC <ExplainNumber :k="`slots:${ctx.characterClass.id}:${group.level}`" :label="`Level ${group.level} save DC`">{{ group.dc }}</ExplainNumber></span>
      </div>
      <p v-if="!group.known.length" class="section-note">No spells known at this level.</p>
      <ul v-else class="spell-list">
        <li v-for="spell in group.known" :key="spell.id" class="spell-row" :class="{ 'is-inspected': inspected === spell.id }">
          <button type="button" class="star" :aria-pressed="api.favorites.value.includes(spell.id)" :aria-label="`Favorite ${spell.name}`"
            @click="api.toggleFavorite(spell.id)">
            <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M10 1.8l2.4 5.2 5.6.6-4.2 3.8 1.2 5.6L10 14.2 5 17l1.2-5.6L2 7.6l5.6-.6z" /></svg>
          </button>
          <button type="button" class="spell-pick" :aria-current="inspected === spell.id ? 'true' : undefined" @click="emit('inspect', spell.id)">
            <span class="spell-pick-name">{{ spell.name }} <span v-if="grantLabel(spell)" class="mm">{{ grantLabel(spell) }}</span></span>
            <span v-if="grantNote(spell)" class="section-note">{{ grantNote(spell) }}</span>
            <span v-if="lineFor(spell)" class="slot-warning" :class="{ 'is-met': !lineFor(spell)!.missing }"><FontAwesomeIcon :icon="lineFor(spell)!.missing ? icons.warning : icons.check" class="button-icon" aria-hidden="true" />{{ lineFor(spell)!.text }}</span>
          </button>
        </li>
      </ul>
    </section>
  </div>
</template>
