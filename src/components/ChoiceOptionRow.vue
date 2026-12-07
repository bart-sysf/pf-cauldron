<script setup lang="ts">
import type { ChoiceOptionResult } from '../engine/choice-option-groups';
import { highlightParts } from '../engine/fuzzy';

defineProps<{
  result: ChoiceOptionResult;
  expanded: boolean;
  listLayout: boolean;
  groupReason?: string;
  slotReason?: string;
}>();
defineEmits<{ inspect: [event: MouseEvent]; select: [] }>();
</script>

<template>
  <li>
    <button type="button" class="choice-option" :class="{ 'is-unavailable': !!result.option.reason }"
      :data-choice-result="result.key" :aria-expanded="expanded"
      :aria-controls="expanded ? 'choice-inspection' : undefined"
      :aria-describedby="result.option.reason
        ? result.option.reason === groupReason ? 'choice-group-reason'
          : result.option.reason === slotReason ? 'choice-slot-reason' : `candidate-reason-${result.key}`
        : undefined"
      @click="$emit('inspect', $event)" @dblclick="listLayout && $emit('select')">
      <span><template v-for="(part, index) in highlightParts(result.option.name, result.indices)" :key="index"><mark v-if="part.mark">{{ part.text }}</mark><template v-else>{{ part.text }}</template></template></span>
      <span class="section-note">{{ result.option.automatic ? 'Automatic' : result.option.reason ? 'Unavailable' : 'Eligible' }}<template v-if="!listLayout"> · Inspect</template></span>
    </button>
    <p v-if="result.option.reason && result.option.reason !== slotReason && result.option.reason !== groupReason"
      :id="`candidate-reason-${result.key}`" class="candidate-reason">{{ result.option.reason }}</p>
  </li>
</template>
