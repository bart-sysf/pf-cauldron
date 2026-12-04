<script setup lang="ts">
import { computed } from 'vue';
import { unfilteredCatalog } from '../catalog/character-catalog';
import type { Catalog, Gear } from '../catalog/types';

const props = defineProps<{ catalog: Catalog; book: NonNullable<Gear['spellbook']> }>();
const spellNames = computed(() => new Map(unfilteredCatalog(props.catalog).spells.map(({ id, name }) => [id, name])));
const levels = computed(() => {
  const grouped = new Map<number, string[]>();
  for (const { id, level } of props.book.spells) {
    const names = grouped.get(level) ?? [];
    names.push(spellNames.value.get(id) ?? id);
    grouped.set(level, names);
  }
  return [...grouped].sort(([a], [b]) => a - b);
});
const levelLabel = (level: number) => level === 0 ? '0-level' : `${level}${['th', 'st', 'nd', 'rd'][level] ?? 'th'}`;
</script>

<template>
  <span class="section-note"><strong>Spells:</strong></span>
  <span v-for="[level, names] in levels" :key="level" class="section-note">{{ levelLabel(level) }}: {{ names.join(', ') }}</span>
  <span v-if="book.missing" class="section-note">Not in Cauldron: {{ book.missing }}</span>
  <span v-if="book.ritual" class="section-note">Preparation ritual — {{ book.ritual.name }}: {{ book.ritual.summary }}</span>
</template>
