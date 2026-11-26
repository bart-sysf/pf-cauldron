<script setup lang="ts">
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome';
import { computed } from 'vue';
import { characterHref, type CharacterView } from '../engine/character-sections';
import { icons } from '../icons';

const props = defineProps<{
  view: CharacterView;
  characterId: string;
  /** Section editors: the location text after the back link. */
  editorLabel?: string;
  backHref?: string;
  /** The character has a spellcasting class that can cast. */
  casts?: boolean;
}>();

const tabs = computed(() => ([
  { mode: 'dashboard', label: 'Dashboard' }, { mode: 'table', label: 'At the table' }, ...(props.casts ? [{ mode: 'spells', label: 'Spells' }] : []),
  { mode: 'shop', label: 'Shop' }, { mode: 'inventory', label: 'Inventory' }, { mode: 'craft', label: 'Craft' },
] as { mode: 'dashboard' | 'table' | 'spells' | 'shop' | 'inventory' | 'craft'; label: string }[]).map(({ mode, label }) => ({
  label, href: characterHref({ mode }, props.characterId), current: props.view.mode === mode,
})));
</script>

<template>
  <nav class="character-nav" aria-label="Character">
    <div class="app-shell character-nav-inner">
      <template v-if="editorLabel !== undefined">
        <a class="nav-back" :href="backHref"><FontAwesomeIcon :icon="icons.arrowLeft" class="button-icon" />Dashboard</a>
        <span class="sheet-location">{{ editorLabel }}</span>
      </template>
      <template v-else>
        <a v-for="tab in tabs" :key="tab.label" class="nav-tab" :href="tab.href" :aria-current="tab.current ? 'page' : undefined">{{ tab.label }}</a>
      </template>
    </div>
  </nav>
</template>
