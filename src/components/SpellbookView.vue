<script setup lang="ts">
import { computed, reactive } from 'vue';
import type { Catalog } from '../catalog/types';
import type { InventoryTransaction } from '../engine/character';
import { formatCoins } from '../engine/coins';
import { spellbookCapacity, spellPages } from '../engine/inventory';
import { isOpposition, type PrepContext } from '../engine/spell-preparation';
import { spellLevelFor } from '../engine/spell-progression';
import type { SpellsApi } from './useSpells';
import { isExtractCaster } from '../engine/extracts';

const props = defineProps<{ catalog: Catalog; api: SpellsApi; inspected: string; log: InventoryTransaction[]; canUndo?: boolean; locked?: boolean }>();
const emit = defineEmits<{ inspect: [id: string]; add: []; undo: [] }>();
const ctx = computed(() => props.api.ctx.value as PrepContext);
const open = reactive<Record<number, boolean>>({});
const sourceNames = { scroll: 'Scroll', spellbook: 'Another spellbook', other: 'Research' } as const;

const ids = computed(() => [...(ctx.value.spellbook ?? [])]);
const owner = computed(() => isExtractCaster(ctx.value.characterClass.id) ? ctx.value.characterClass.id : ctx.value.characterClass.id === 'magus' ? 'magus' : 'wizard');
const alchemist = computed(() => isExtractCaster(owner.value));
const witch = computed(() => ctx.value.characterClass.id === 'witch');
const pagesOf = (id: string) => witch.value ? 0 : spellPages(props.catalog, id, owner.value, ctx.value.casting);
const levelOf = (id: string) => {
  const spell = props.api.spell(id);
  return spell ? spellLevelFor(spell, ctx.value.characterClass.id, ctx.value.casting) ?? 0 : 0;
};
const pages = computed(() => ids.value.reduce((sum, id) => sum + pagesOf(id), 0));
const scribed = computed(() => new Map(props.log.filter((entry) => entry.kind === 'scribe'
  && (entry.spellbookClass ?? 'wizard') === owner.value && !entry.undone && entry.spellId).map((entry) => [entry.spellId!, entry])));
const learned = computed(() => new Set(ctx.value.casting.learned.map(({ id }) => id)));
function sourceOf(id: string) {
  if (witch.value) {
    if (ctx.value.casting.spellLevels?.[id] !== undefined) return 'Patron';
    if (learned.value.has(id)) return 'Level-up';
    const attempt = props.log.findLast(({ kind, witchLearning, undone }) =>
      kind === 'learn-witch' && !undone && witchLearning?.spellId === id && witchLearning.learned);
    return attempt?.witchLearning ? (attempt.witchLearning.method === 'scroll' ? 'Scroll' : 'Teaching') : 'Cantrip';
  }
  const entry = scribed.value.get(id);
  if (entry) return `${sourceNames[entry.source as keyof typeof sourceNames] ?? 'Scribed'} · ${formatCoins(-entry.cp)}`;
  const origin = ctx.value.casting.magusSpellOrigins?.[id];
  if (origin) return origin === 'spell-blending' ? 'Spell Blending' : 'Greater Spell Access';
  const listed = ctx.value.casting.listOrigins?.[id];
  if (listed) return listed;
  return learned.value.has(id) ? `Level ${Math.max(1, levelOf(id))} pick` : 'Starting cantrip';
}
const levels = computed(() => {
  const byLevel = new Map<number, string[]>();
  for (const id of ids.value) {
    const level = levelOf(id);
    byLevel.set(level, [...byLevel.get(level) ?? [], id]);
  }
  return [...byLevel].sort(([a], [b]) => a - b).map(([level, list]) => ({
    level,
    spells: list.map((id) => props.catalog.spells.find((spell) => spell.id === id)!).sort((a, b) => a.name.localeCompare(b.name)),
    pages: list.reduce((sum, id) => sum + pagesOf(id), 0),
  }));
});
const collapsed = (group: { level: number; spells: unknown[] }) => !(open[group.level] ?? !(group.level === 0 || group.spells.length > 6));
</script>

<template>
  <div class="spellbook">
    <section class="form-section equipment-block" aria-labelledby="book-heading">
      <h2 id="book-heading">{{ witch ? 'Familiar spells' : alchemist ? 'Formula book' : 'Spellbook' }}</h2>
      <p v-if="alchemist" class="section-note">{{ pages }} pages in your formula collection. A standard volume holds 100 pages; manage additional volumes at the table.</p>
      <p v-else-if="!witch" class="book-pages" role="status"><strong>{{ pages }} of {{ spellbookCapacity }} pages</strong></p>
      <div v-if="!witch" class="book-meter" aria-hidden="true"><span :style="{ inlineSize: `${Math.min(100, pages)}%` }"></span></div>
      <button type="button" class="button button-secondary" :disabled="locked || ctx.missingFamiliar" @click="emit('add')">{{ witch ? 'Learn spell' : alchemist ? 'Copy formula' : 'Add to spellbook' }}</button>
      <button v-if="canUndo" type="button" class="button button-secondary" @click="emit('undo')">Undo learning attempt</button>
      <p v-if="ctx.missingFamiliar">Choose a familiar before learning or preparing Witch spells.</p>
    </section>
    <section v-for="group in levels" :key="group.level" class="form-section equipment-block" :aria-labelledby="`book-level-${group.level}`">
      <div class="board-level">
        <h3 :id="`book-level-${group.level}`">{{ group.level === 0 ? 'Cantrips' : `Level ${group.level}` }}</h3>
        <span class="choice-count-pill">{{ group.spells.length }} {{ group.spells.length === 1 ? 'spell' : 'spells' }}<template v-if="!witch"> · {{ group.pages }} {{ group.pages === 1 ? 'page' : 'pages' }}</template></span>
      </div>
      <button v-if="collapsed(group)" type="button" class="link-button" :aria-expanded="false" @click="open[group.level] = true">
        Show {{ group.spells.length }} {{ group.level === 0 ? 'cantrips' : 'spells' }} ▸</button>
      <template v-else>
        <button v-if="group.level === 0 || group.spells.length > 6" type="button" class="link-button" :aria-expanded="true" @click="open[group.level] = false">Hide ▾</button>
        <ul class="spell-list">
          <li v-for="spell in group.spells" :key="spell.id" class="spell-row" :class="{ 'is-inspected': inspected === spell.id }">
            <button type="button" class="star" :aria-pressed="api.favorites.value.includes(spell.id)" :aria-label="`Favorite ${spell.name}`"
              @click="api.toggleFavorite(spell.id)">
              <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M10 1.8l2.4 5.2 5.6.6-4.2 3.8 1.2 5.6L10 14.2 5 17l1.2-5.6L2 7.6l5.6-.6z" /></svg>
            </button>
            <button type="button" class="spell-pick" :aria-current="inspected === spell.id ? 'true' : undefined" @click="emit('inspect', spell.id)">
              <span class="spell-pick-name">{{ spell.name }} <span v-if="isOpposition(spell, ctx)" class="mm">Opposition · 2 slots</span></span>
              <span class="spell-note">{{ sourceOf(spell.id) }}<template v-if="!witch"> · {{ Math.max(1, group.level) }} {{ group.level <= 1 ? 'page' : 'pages' }}</template><template v-else-if="ctx.casting.patronNotes?.[spell.id]"> · {{ ctx.casting.patronNotes[spell.id] }}</template></span>
            </button>
          </li>
        </ul>
      </template>
    </section>
  </div>
</template>
