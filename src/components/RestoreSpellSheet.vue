<script setup lang="ts">
import { ref } from 'vue';
import SheetDialog from './SheetDialog.vue';

const props = defineProps<{
  title: string;
  text?: string;
  /** A buff or active spell the cast started and that is still on: its name and time left. Hidden when absent. */
  buff?: { name: string; left?: string };
  /** The materials the cast used, as a list. Hidden when absent. */
  components?: string;
  returnDefault: boolean;
}>();
const emit = defineEmits<{ confirm: [choice: { endBuff: boolean; returnComponents: boolean }]; close: [] }>();
const endBuff = ref(true);
const giveBack = ref(props.returnDefault);
</script>

<template>
  <SheetDialog :title="title" label-id="restore-title" @close="emit('close')">
    <div class="sheet-form">
      <p v-if="text">{{ text }}</p>
      <label v-if="buff" class="check-row">
        <input v-model="endBuff" type="checkbox" />
        <span>Also end {{ buff.name }}{{ buff.left ? ` (${buff.left})` : '' }}</span>
      </label>
      <label v-if="components" class="check-row">
        <input id="restore-return-components" v-model="giveBack" type="checkbox" />
        <span>Return {{ components }}</span>
      </label>
    </div>
    <template #footer>
      <button type="button" class="button button-primary" data-autofocus
        @click="emit('confirm', { endBuff: Boolean(buff) && endBuff, returnComponents: Boolean(components) && giveBack })">Restore</button>
      <button type="button" class="button button-secondary" @click="emit('close')">Keep it cast</button>
    </template>
  </SheetDialog>
</template>
