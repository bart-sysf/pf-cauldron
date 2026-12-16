<script setup lang="ts">
import type { ExplainKey } from '../engine/explain';
import { useExplainTrigger } from './useExplain';

const props = defineProps<{ k: ExplainKey; label: string; /** The number shows "—". */ none?: boolean }>();
const { active, open } = useExplainTrigger();
</script>

<template>
  <button v-if="active && !props.none" type="button" class="explain-number" aria-haspopup="dialog" @click="open(props.k)"><slot /><span class="visually-hidden">{{ ` ${label}, show calculation` }}</span></button>
  <slot v-else />
</template>
