<script setup lang="ts">
defineProps<{ filled: boolean }>();
</script>

<template>
  <svg class="heart-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path d="M12 20.4S3.2 15.1 3.2 8.9C3.2 6.2 5.3 4.2 7.9 4.2c1.6 0 3 .8 4.1 2.2 1.1-1.4 2.5-2.2 4.1-2.2 2.6 0 4.7 2 4.7 4.7 0 6.2-8.8 11.5-8.8 11.5z"
      :fill="filled ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" />
  </svg>
</template>
