<script setup lang="ts">
import { computed, ref } from 'vue';
import type { Catalog, Item, SpellItem } from '../catalog/types';
import { formatCoins } from '../engine/coins';
import { scrollKinds, spellItemBasis, spellItemPrice, wandCharges, type SpellKind } from '../engine/spell-items';
import SearchableSelect from './SearchableSelect.vue';

export interface SpellItemPurchase {
  itemId: string;
  quantity: number;
  spell: { spellId: string; casterLevel: number; kind?: SpellKind; charges?: number };
  loot?: boolean;
}

const props = defineProps<{ catalog: Catalog; balance: number; looting: boolean; debt?: boolean }>();
const emit = defineEmits<{ submit: [purchase: SpellItemPurchase] }>();

const dialog = ref<HTMLDialogElement>();
const item = ref<SpellItem>();
const spellId = ref('');
const kind = ref<SpellKind>('arcane');
const casterLevel = ref(1);
const charges = ref(wandCharges);
const quantity = ref(1);

/** Opens the dialog for a Potion, Scroll or Wand item. */
function open(target: Item) {
  if (target.type !== 'spell-item') return;
  item.value = target;
  spellId.value = '';
  kind.value = 'arcane';
  casterLevel.value = 1;
  charges.value = wandCharges;
  quantity.value = 1;
  dialog.value?.showModal();
}
defineExpose({ open });

const form = computed(() => item.value?.form);
const formName = computed(() => form.value ? form.value[0]!.toUpperCase() + form.value.slice(1) : '');
const eligible = computed(() => {
  const current = form.value;
  if (!current) return [];
  return props.catalog.spells.filter((spell) => spellItemBasis(props.catalog, spell, current) !== undefined || current === 'scroll' && scrollKinds(spell).length)
    .sort((a, b) => a.name.localeCompare(b.name));
});
const options = computed(() => eligible.value.map((spell) => ({ value: spell.id, label: spell.name })));
const spell = computed(() => props.catalog.spells.find(({ id }) => id === spellId.value));
const kinds = computed(() => form.value === 'scroll' && spell.value ? scrollKinds(spell.value) : []);
const activeKind = computed<SpellKind | undefined>(() => form.value !== 'scroll' ? undefined : kinds.value.includes(kind.value) ? kind.value : kinds.value[0]);
const basis = computed(() => spell.value && form.value ? spellItemBasis(props.catalog, spell.value, form.value, activeKind.value) : undefined);
const minCl = computed(() => basis.value?.minCl ?? 1);
/** Keeps the caster level in range when the spell or kind changes the minimum. */
const level = computed({
  get: () => Math.min(20, Math.max(minCl.value, casterLevel.value)),
  set: (value: number) => { casterLevel.value = value; },
});
const count = computed(() => form.value === 'wand' ? 1 : Math.max(1, Math.floor(quantity.value) || 1));
const chargeCount = computed(() => Math.min(wandCharges, Math.max(1, Math.floor(charges.value) || 1)));
const unit = computed(() => basis.value && form.value
  ? spellItemPrice(form.value, basis.value.level, level.value, form.value === 'wand' ? chargeCount.value : undefined) : 0);
const cost = computed(() => props.looting ? 0 : unit.value * count.value);
const afford = computed(() => cost.value <= props.balance || Boolean(props.debt));
const kindLabel = { arcane: 'Arcane', divine: 'Divine' } as const;

function submit(loot = false) {
  if (!item.value || !spell.value || !basis.value || (!loot && !afford.value)) return;
  emit('submit', {
    itemId: item.value.id, quantity: count.value, loot: loot || undefined,
    spell: {
      spellId: spell.value.id, casterLevel: level.value, kind: activeKind.value,
      ...(form.value === 'wand' ? { charges: chargeCount.value } : {}),
    },
  });
  dialog.value?.close();
}
</script>

<template>
  <dialog ref="dialog" class="customizer-dialog" aria-labelledby="spell-item-heading">
    <form v-if="item" method="dialog" @submit.prevent="submit()">
      <h2 id="spell-item-heading">{{ formName }} of…</h2>
      <div class="customizer-fields spell-item-fields">
        <div class="field spell-item-wide">
          <label for="spell-item-spell">Spell</label>
          <SearchableSelect id="spell-item-spell" v-model="spellId" search-label="Search spells" placeholder="Choose a spell" :options="options" />
        </div>
        <fieldset v-if="kinds.length > 1" class="field kind-choice spell-item-wide">
          <legend>Kind</legend>
          <label v-for="option in kinds" :key="option" class="check-row">
            <input v-model="kind" type="radio" name="spell-item-kind" :value="option" /> {{ kindLabel[option] }}
          </label>
        </fieldset>
        <p v-else-if="kinds.length === 1" class="section-note spell-item-wide">{{ kindLabel[kinds[0]!] }} scroll</p>
        <div class="field">
          <label for="spell-item-cl">Caster level</label>
          <div class="step-field">
            <button type="button" class="button button-secondary stepper-button" aria-label="Lower caster level" :disabled="level <= minCl" @click="level = level - 1">-</button>
            <input id="spell-item-cl" v-model.number="level" type="number" :min="minCl" max="20" step="1" inputmode="numeric" />
            <button type="button" class="button button-secondary stepper-button" aria-label="Raise caster level" :disabled="level >= 20" @click="level = level + 1">+</button>
          </div>
          <p v-if="basis" class="section-note">Minimum caster level {{ minCl }}.</p>
        </div>
        <div v-if="form === 'wand'" class="field">
          <label for="spell-item-charges">Charges</label>
          <input id="spell-item-charges" v-model.number="charges" type="number" min="1" max="50" step="1" inputmode="numeric" />
        </div>
        <div v-else class="field">
          <label for="spell-item-quantity">Quantity</label>
          <input id="spell-item-quantity" v-model.number="quantity" type="number" min="1" step="1" inputmode="numeric" />
        </div>
      </div>
      <dl class="customizer-summary">
        <div><dt>Price</dt><dd data-testid="spell-item-price">{{ basis ? formatCoins(unit) : '—' }}<template v-if="basis && count > 1"> each</template></dd></div>
      </dl>
      <p class="section-note">Costly material components are not included in the price.</p>
      <p v-if="basis && !afford" class="error" role="alert">Costs {{ formatCoins(cost) }}; you have {{ formatCoins(balance) }}.</p>
      <div class="actions">
        <button type="button" class="button button-secondary" @click="dialog?.close()">Cancel</button>
        <button type="submit" class="button button-primary" :disabled="!basis || !afford">{{ looting ? 'Take' : 'Buy' }}</button>
      </div>
      <p v-if="basis && !afford" class="loot-note">
        <button type="button" class="link-button" @click="submit(true)">Treat as loot</button>
      </p>
    </form>
  </dialog>
</template>
