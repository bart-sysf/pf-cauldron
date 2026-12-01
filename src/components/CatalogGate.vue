<script setup lang="ts">
import { defineAsyncComponent, onMounted, ref, shallowRef } from 'vue';
import { loadBaseCatalog } from '../catalog/client-catalog';
import type { Catalog } from '../catalog/types';

defineProps<{ view: 'builder' | 'shared' | 'link' }>();

const views = {
  builder: defineAsyncComponent(() => import('./CharacterBuilder.vue')),
  shared: defineAsyncComponent(() => import('./SharedSheet.vue')),
  link: defineAsyncComponent(() => import('./LinkPage.vue')),
};

const status = ref<'loading' | 'ready' | 'failed'>('loading');
const catalog = shallowRef<Catalog>();

async function retry() {
  status.value = 'loading';
  try {
    catalog.value = await loadBaseCatalog();
    status.value = 'ready';
  } catch {
    status.value = 'failed';
  }
}

onMounted(retry);
</script>

<template>
  <p v-if="status === 'loading'" class="section-note catalog-status" role="status">Loading the rules…</p>
  <div v-else-if="status === 'failed'" class="catalog-status">
    <p class="error" role="alert">Couldn't load the rules. Check your connection and try again.</p>
    <button type="button" class="button button-secondary" @click="retry">Try again</button>
  </div>
  <component v-else-if="catalog" :is="views[view]" v-bind="view === 'builder' ? { baseCatalog: catalog } : { catalog }" />
</template>
