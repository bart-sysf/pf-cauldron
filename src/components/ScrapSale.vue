<script setup lang="ts">
import { ref } from 'vue';

defineProps<{ name: string; disabled?: boolean }>();
const emit = defineEmits<{ sell: [gold: number] }>();
const gold = ref<number | ''>('');
</script>

<template>
  <form class="equipment-actions" @submit.prevent="emit('sell', Number(gold))">
    <label>
      <span class="section-note">4d10 gp scrap roll</span>
      <input v-model.number="gold" type="number" min="4" max="40" step="1" required class="equipment-quantity"
        :aria-label="`Scrap roll for ${name}`" :disabled="disabled" />
    </label>
    <button type="submit" class="button button-secondary" :disabled="disabled">Sell for scrap</button>
  </form>
</template>
