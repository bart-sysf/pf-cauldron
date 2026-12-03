<script setup lang="ts">
import { computed, ref } from 'vue';
import type { Catalog, Gear, Item } from '../catalog/types';
import { formatCoins } from '../engine/coins';
import { customPrice } from '../engine/customization';
import { isPoison } from '../engine/poisons';
import SearchableSelect from './SearchableSelect.vue';

export interface AntivenomPurchase { itemId: string; quantity: number; poisonId: string; loot?: boolean }

const props = defineProps<{ catalog: Catalog; balance: number; looting: boolean; debt?: boolean }>();
const emit = defineEmits<{ submit: [purchase: AntivenomPurchase] }>();

const dialog = ref<HTMLDialogElement>();
const item = ref<Gear>();
const poisonId = ref('');
const quantity = ref(1);

/** Opens the poison picker for an antivenom. */
function open(target: Item) {
  if (target.type !== 'gear' || !target.antivenom) return;
  item.value = target;
  poisonId.value = '';
  quantity.value = 1;
  dialog.value?.showModal();
}
defineExpose({ open });

const poisons = computed(() => props.catalog.items.filter(isPoison).sort((a, b) => a.name.localeCompare(b.name)));
const unitOf = (id: string) => item.value ? customPrice(props.catalog, { itemId: item.value.id, size: 'medium', poisonId: id }) : 0;
const options = computed(() => poisons.value.map((poison) => ({ value: poison.id, label: `${poison.name} (${formatCoins(unitOf(poison.id))})` })));
const chosen = computed(() => poisons.value.find(({ id }) => id === poisonId.value));
const unit = computed(() => chosen.value ? unitOf(chosen.value.id) : 0);
const count = computed(() => Math.max(1, Math.floor(quantity.value) || 1));
const cost = computed(() => props.looting ? 0 : unit.value * count.value);
const afford = computed(() => cost.value <= props.balance || Boolean(props.debt));

function submit(loot = false) {
  if (!item.value || !chosen.value || (!loot && !afford.value)) return;
  emit('submit', { itemId: item.value.id, quantity: count.value, poisonId: chosen.value.id, loot: loot || undefined });
  dialog.value?.close();
}
</script>

<template>
  <dialog ref="dialog" class="customizer-dialog" aria-labelledby="antivenom-heading">
    <form v-if="item" method="dialog" @submit.prevent="submit()">
      <h2 id="antivenom-heading">{{ item.name }} for…</h2>
      <div class="customizer-fields spell-item-fields">
        <div class="field spell-item-wide">
          <label for="antivenom-poison">Poison</label>
          <SearchableSelect id="antivenom-poison" v-model="poisonId" search-label="Search poisons" placeholder="Choose a poison" :options="options" />
        </div>
        <div class="field">
          <label for="antivenom-quantity">Quantity</label>
          <input id="antivenom-quantity" v-model.number="quantity" type="number" min="1" step="1" inputmode="numeric" />
        </div>
      </div>
      <dl class="customizer-summary">
        <div><dt>Price</dt><dd data-testid="antivenom-price">{{ chosen ? formatCoins(unit) : '—' }}<template v-if="chosen && count > 1"> each</template></dd></div>
      </dl>
      <p class="section-note">Half the price of the poison it is made for.</p>
      <p v-if="chosen && !afford" class="error" role="alert">Costs {{ formatCoins(cost) }}; you have {{ formatCoins(balance) }}.</p>
      <div class="actions">
        <button type="button" class="button button-secondary" @click="dialog?.close()">Cancel</button>
        <button type="submit" class="button button-primary" :disabled="!chosen || !afford">{{ looting ? 'Take' : 'Buy' }}</button>
      </div>
      <p v-if="chosen && !afford" class="loot-note">
        <button type="button" class="link-button" @click="submit(true)">Treat as loot</button>
      </p>
    </form>
  </dialog>
</template>
