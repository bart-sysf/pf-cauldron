<script setup lang="ts">
import { level, type evaluateCharacter } from '../engine/character';

defineProps<{ stats: ReturnType<typeof evaluateCharacter>['stats'] }>();

function signed(value: number | null) {
  return value === null ? '—' : value >= 0 ? `+${value}` : String(value);
}
</script>

<template>
  <dl class="stat-grid">
    <div><dt>Level</dt><dd>{{ level }}</dd></div>
    <div><dt>Max HP</dt><dd>{{ stats.hp ?? '—' }}</dd></div>
    <div><dt>Unarmored AC</dt><dd>{{ stats.ac ?? '—' }}</dd></div>
    <div><dt>Initiative</dt><dd>{{ signed(stats.initiative) }}</dd></div>
    <div><dt>Base attack bonus</dt><dd>{{ signed(stats.bab) }}</dd></div>
    <div><dt>Fortitude</dt><dd>{{ signed(stats.fort) }}</dd></div>
    <div><dt>Reflex</dt><dd>{{ signed(stats.ref) }}</dd></div>
    <div><dt>Will</dt><dd>{{ signed(stats.will) }}</dd></div>
  </dl>
</template>
