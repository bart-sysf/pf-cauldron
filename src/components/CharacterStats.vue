<script setup lang="ts">
import type { evaluateCharacter } from '../engine/character';

defineProps<{ stats: ReturnType<typeof evaluateCharacter>['stats']; iterativeAttacks: number[] }>();

function signed(value: number | null) {
  return value === null ? '—' : value >= 0 ? `+${value}` : String(value);
}
</script>

<template>
  <dl class="stat-grid">
    <div><dt>Max HP</dt><dd>{{ stats.hp ?? '—' }}</dd></div>
    <div><dt>Unarmored AC</dt><dd>{{ stats.ac ?? '—' }}</dd></div>
    <div><dt>Initiative</dt><dd>{{ signed(stats.initiative) }}</dd></div>
    <div><dt>Base attack bonus</dt><dd>{{ iterativeAttacks.length ? iterativeAttacks.map(signed).join('/') : '—' }}</dd></div>
    <div><dt>Fortitude</dt><dd>{{ signed(stats.fort) }}</dd></div>
    <div><dt>Reflex</dt><dd>{{ signed(stats.ref) }}</dd></div>
    <div><dt>Will</dt><dd>{{ signed(stats.will) }}</dd></div>
  </dl>
</template>
