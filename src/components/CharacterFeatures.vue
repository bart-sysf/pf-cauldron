<script setup lang="ts">
import { computed } from 'vue';
import type { evaluateCharacter } from '../engine/character';

const props = defineProps<{ features: ReturnType<typeof evaluateCharacter>['features']; readonly?: boolean }>();
defineEmits<{ toggleState: [id: string] }>();

const groups = computed(() => {
  const result: { name: string; features: typeof props.features }[] = [];
  for (const feature of props.features) {
    const group = result.find(({ name }) => name === feature.group);
    if (group) group.features.push(feature);
    else result.push({ name: feature.group, features: [feature] });
  }
  return result;
});
const meta = (feature: typeof props.features[number]) => [
  feature.uses,
  feature.dc === undefined ? undefined : feature.dc === null ? 'DC —' : `DC ${feature.dc}`,
  ...feature.values.map(({ label, text }) => `${label} ${text}`),
].filter(Boolean).join(' · ');
</script>

<template>
  <section v-if="features.length" class="review-section" aria-labelledby="features-heading">
    <h2 id="features-heading">Features and abilities</h2>
    <div v-for="group in groups" :key="group.name" class="feature-list">
      <h3>{{ group.name }}</h3>
      <div v-for="feature in group.features" :key="feature.id" class="feature-group">
        <p class="feature-name"><strong>{{ feature.name }}</strong><span v-if="feature.type" class="feature-tag"> ({{ feature.type }})</span></p>
        <p v-if="meta(feature)" class="feature-meta">{{ meta(feature) }}</p>
        <p v-if="feature.unavailable" class="feature-meta feature-unavailable">{{ feature.unavailable }}</p>
        <p v-if="feature.adjustments.length" class="feature-adjustments">Includes {{ feature.adjustments.join(', ') }}</p>
        <p class="feature-summary">{{ feature.summary }}</p>
        <template v-if="feature.state?.story">
          <p v-if="readonly" class="feature-meta">{{ feature.state.active ? 'Goal completed' : 'Goal open' }}</p>
          <button v-else type="button" class="switch" :aria-pressed="feature.state.active" @click="$emit('toggleState', feature.state.id)">Goal completed</button>
        </template>
      </div>
    </div>
  </section>
</template>
