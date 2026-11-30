<script setup lang="ts">
import { ref, watch } from 'vue';
import type { DisabledSourceMatch } from '../catalog/source-search';

const props = defineProps<{ matches: DisabledSourceMatch[]; settingsHref: string }>();
const limit = ref(20);
watch(() => props.matches, () => { limit.value = 20; });
</script>

<template>
  <section v-if="matches.length" class="disabled-source-results" aria-label="From disabled rules sources">
    <h3 class="minor-heading">From disabled rules sources</h3>
    <ul class="choice-results">
      <li v-for="match in matches.slice(0, limit)" :key="`${match.kind}:${match.id}`" :data-disabled-choice="match.id">
        <strong>{{ match.name }}</strong><span v-if="match.contextLabel" class="section-note"> · {{ match.contextLabel }}</span>
        <p class="section-note">{{ match.sourceLabels.join(' and ') }} {{ match.sourceLabels.length === 1 ? 'is' : 'are' }} off.</p>
      </li>
    </ul>
    <button v-if="matches.length > limit" type="button" class="button button-secondary" @click="limit += 20">Show next {{ Math.min(20, matches.length - limit) }}</button>
    <a :href="settingsHref">Open Sources in Settings</a>
  </section>
</template>

<style scoped>
.disabled-source-results { margin-block: 1rem; }
.disabled-source-results li { padding: .55rem 0; border-bottom: 1px solid var(--line); }
.disabled-source-results > a { display: inline-flex; align-items: center; min-height: 2.75rem; }
</style>
