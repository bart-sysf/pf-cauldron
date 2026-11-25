<script setup lang="ts">
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome';
import { computed, reactive, ref } from 'vue';
import { icons } from '../icons';
import { abilityNames, type Catalog, type Item, type Wondrous } from '../catalog/types';
import type { evaluateCharacter, CharacterChoices, InventoryEntry } from '../engine/character';
import { formatCoins, parseCoins } from '../engine/coins';
import {
  customName, customPrice, entryWeight as customWeight, isCustomizable, type Customization,
} from '../engine/customization';
import { fuzzyFilter, highlightParts } from '../engine/fuzzy';
import {
  acquire, adjustGold, allowedGrips, customize, discard, equip, rollStartingGold, sell, setLocation, startInventory, startingGold,
  undoLast, unequip, unitPrice, unitWeight, wealthByLevel, type Ids, type Outcome,
} from '../engine/inventory';
import { isWeaponProficient } from '../engine/proficiency';
import type { DraftSession } from '../storage/draft-session';
import ItemCustomizer from './ItemCustomizer.vue';

const props = defineProps<{
  catalog: Catalog;
  choices: CharacterChoices;
  result: ReturnType<typeof evaluateCharacter>;
  session: DraftSession;
  dashboardHref: string;
}>();

const categories = [
  { id: 'weapon', label: 'Weapons' }, { id: 'ammunition', label: 'Ammunition' }, { id: 'armor', label: 'Armor' },
  { id: 'shield', label: 'Shields' }, { id: 'adventuring', label: 'Adventuring gear' }, { id: 'substance', label: 'Substances' },
  { id: 'tool', label: 'Tools and kits' }, { id: 'clothing', label: 'Clothing' }, { id: 'wondrous', label: 'Magic items' },
] as const;
const categoryOf = (item: Item) => item.type === 'gear' ? item.section : item.type;

const inventory = computed(() => props.choices.inventory);
const size = computed(() => props.result.stats.size);
const looting = ref(false);
const status = ref('');
const error = ref('');
const goldText = ref('');
const goldError = ref('');
const startText = ref('');
const startError = ref('');
const search = ref('');
const category = ref<typeof categories[number]['id']>('weapon');
const quantities = reactive<Record<string, number>>({});
const ratings = reactive<Record<string, number>>({});
const actionQuantities = reactive<Record<string, number>>({});
const picks = reactive<Record<string, string[]>>({});
const customizer = ref<InstanceType<typeof ItemCustomizer>>();
const characterName = computed(() => props.choices.name.trim() || 'Unnamed character');
const catalogItem = (id: string) => props.catalog.items.find((item) => item.id === id);

function ids(): Ids {
  return { key: crypto.randomUUID(), id: crypto.randomUUID(), at: new Date().toISOString() };
}
function commit(outcome: Outcome<object>, message = '') {
  status.value = '';
  error.value = '';
  if (!outcome.ok) {
    error.value = outcome.message;
    return false;
  }
  props.session.choices.inventory = outcome.inventory;
  void props.session.flush();
  status.value = message;
  return true;
}

const starting = computed(() => startingGold(props.catalog, props.choices.classId));
function begin(cp: number, label: string) {
  commit(startInventory(cp, label, ids()));
}
function takeAverage() {
  if (starting.value) begin(starting.value.averageCp, `Starting gold: ${formatCoins(starting.value.averageCp)}`);
}
function rollGold() {
  if (!starting.value) return;
  const cp = rollStartingGold(starting.value.dice);
  begin(cp, `Starting gold: ${formatCoins(cp)}`);
}
function enterStart() {
  const parsed = parseCoins(startText.value);
  startError.value = '';
  if (!parsed.ok) startError.value = parsed.message;
  else if (parsed.cp < 0) startError.value = 'Starting gold cannot be negative.';
  else begin(parsed.cp, `Starting gold: ${formatCoins(parsed.cp)}`);
}
function applyGold() {
  goldError.value = '';
  const parsed = parseCoins(goldText.value);
  if (!parsed.ok) {
    goldError.value = parsed.message;
    return;
  }
  if (!inventory.value) return;
  const outcome = adjustGold(inventory.value, parsed.cp, ids());
  if (!outcome.ok) goldError.value = outcome.message;
  else if (commit(outcome)) goldText.value = '';
}

const itemsByCategory = computed(() => props.catalog.items.filter((item) => categoryOf(item) === category.value)
  .sort((a, b) => a.name.localeCompare(b.name)));
const shopRows = computed(() => {
  const query = search.value.trim();
  const pool = query ? props.catalog.items : itemsByCategory.value;
  return fuzzyFilter(pool, query, (item) => item.name).map(({ item, match }) => ({
    item, parts: highlightParts(item.name, match.indices),
  }));
});
const quantityOf = (item: Item) => quantities[item.id] ?? item.bundle ?? 1;
const ratingOf = (item: Item) => ratings[item.id] ?? 0;
const rated = (item: Item) => item.id === 'composite-longbow' || item.id === 'composite-shortbow';
const priceOf = (item: Item) => unitPrice(item, rated(item) ? ratingOf(item) : undefined);
const costOf = (item: Item) => priceOf(item) * Math.max(1, Math.floor(quantityOf(item)));
const balance = computed(() => inventory.value?.coins ?? 0);
const proficiency = computed(() => ({ raceId: props.choices.raceId, proficiencies: props.result.proficiencies }));
function notProficient(item: Item) {
  if (item.type === 'weapon') return !isWeaponProficient(props.catalog, item.id, proficiency.value);
  if (item.type === 'armor' || item.type === 'shield') return !props.result.proficiencies.has(item.proficiency);
  return false;
}
const pickedAbilities = (item: Item) => item.type === 'wondrous' && item.abilityChoice
  ? picks[item.id] ?? item.abilityChoice.from.slice(0, 2) : [];
const pickProblem = (item: Item) => item.type === 'wondrous' && item.abilityChoice
  && (new Set(pickedAbilities(item)).size !== item.abilityChoice.count || pickedAbilities(item).length !== item.abilityChoice.count);
function setPick(item: Wondrous, index: number, value: string) {
  const next = [...pickedAbilities(item)];
  next[index] = value;
  picks[item.id] = next;
}
function take(item: Item, custom?: Customization) {
  if (!inventory.value) return;
  const quantity = Math.floor(quantityOf(item));
  const choices = item.type === 'wondrous' && item.abilityChoice ? { abilities: pickedAbilities(item).join(',') } : undefined;
  const outcome = acquire(inventory.value, props.catalog, {
    itemId: item.id, quantity, size: size.value, strengthRating: rated(item) ? ratingOf(item) : undefined, free: looting.value,
    custom: custom ?? (choices ? { choices } : undefined),
  }, ids());
  const bought = outcome.ok ? outcome.inventory.log.at(-1)?.label.replace(/^(Bought|Looted)\s*/, '') : '';
  commit(outcome, outcome.ok ? `${looting.value ? 'Looted' : 'Bought'} ${bought}.` : '');
}
function openShopCustomizer(item: Item) {
  customizing.value = undefined;
  shopTarget.value = item;
  customizer.value?.open({ item, size: size.value, strengthRating: rated(item) ? ratingOf(item) : undefined, quantity: Math.floor(quantityOf(item)) });
}
function openOwnedCustomizer(entry: InventoryEntry, item: Item) {
  customizing.value = entry;
  shopTarget.value = undefined;
  customizer.value?.open({ item, size: entry.size, strengthRating: entry.strengthRating, quantity: entry.quantity, entry });
}
const customizing = ref<InventoryEntry>();
function applyCustom(mode: 'buy' | 'upgrade', custom: Customization) {
  const target = customizing.value;
  if (mode === 'upgrade' && target && inventory.value) {
    const outcome = customize(inventory.value, props.catalog, target.key, custom, { free: looting.value }, ids());
    commit(outcome, outcome.ok ? outcome.inventory.log.at(-1)?.label ?? '' : '');
  } else if (shopTarget.value) {
    take(shopTarget.value, custom);
  }
}
const shopTarget = ref<Item>();

const rows = computed(() => (inventory.value?.entries ?? []).flatMap((entry) => {
  const item = catalogItem(entry.itemId);
  return item ? [{ entry, item }] : [];
}));
const slotNames: Record<Wondrous['slot'], string> = {
  belt: 'Belt', body: 'Body', chest: 'Chest', eyes: 'Eyes', feet: 'Feet', hands: 'Hands', head: 'Head', headband: 'Headband',
  neck: 'Neck', ring: 'Ring', shoulders: 'Shoulders', wrists: 'Wrists',
};
const slotLabel = (entry: InventoryEntry, item: Item) => {
  if (entry.location === 'stored') return 'Stored';
  if (entry.location === 'carried') return 'Carried';
  if (item.type === 'wondrous') return `Worn: ${slotNames[item.slot].toLowerCase()}`;
  if (item.type === 'armor') return 'Worn';
  if (item.type === 'shield') return 'Shield';
  return entry.grip === 'two-handed' ? 'Both hands' : entry.grip === 'off' ? 'Off hand' : 'Main hand';
};
const equippedRows = computed(() => rows.value.filter(({ entry }) => entry.location === 'equipped'));
const carriedRows = computed(() => rows.value.filter(({ entry }) => entry.location !== 'equipped'));
const gripLabels = { main: 'Wield in main hand', off: 'Wield in off hand', 'two-handed': 'Wield in two hands' } as const;
const gripsFor = (item: Item) => item.type === 'weapon' ? allowedGrips(item) : [];
const canEquip = (item: Item) => item.type === 'armor' || item.type === 'shield' || item.type === 'wondrous';
const entryWeight = (entry: InventoryEntry) => Math.round(customWeight(props.catalog, entry) * entry.quantity * 100) / 100;
const entryValue = (entry: InventoryEntry) => customPrice(props.catalog, entry) * entry.quantity;
const abilityNotes = (entry: InventoryEntry) => [...new Set([...(entry.abilities ?? []), ...(entry.second?.abilities ?? [])])].flatMap((id) => {
  const ability = props.catalog.itemAbilities.find((candidate) => candidate.id === id);
  const choice = entry.choices?.[id];
  return ability ? [`${ability.name}${choice ? ` (${choice})` : ''}: ${ability.note.replace('{type}', choice ?? 'the chosen type')}`] : [];
});
function effectSummary(item: Wondrous) {
  const names: Record<string, string> = { ac: 'AC', saves: 'all saves', speed: 'speed' };
  const parts = item.effects.flatMap((effect) => {
    if (effect.kind === 'ability-bonus' && typeof effect.value === 'number') return [`+${effect.value} ${abilityNames[effect.ability]}`];
    if (effect.kind === 'stat-modifier' && typeof effect.value === 'number') return [`+${effect.value} ${names[effect.stat] ?? effect.stat}${effect.bonusType ? ` (${effect.bonusType.replace('-', ' ')})` : ''}`];
    if (effect.kind === 'skill-modifier' && typeof effect.value === 'number') {
      const skill = props.catalog.skills.find(({ id }) => id === effect.skill)?.name ?? effect.skill;
      return [`+${effect.value} ${skill}${effect.vs ? ` ${effect.vs}` : ''}`];
    }
    return [];
  });
  return parts.join(', ');
}
const quantityFor = (entry: InventoryEntry) => Math.min(entry.quantity, Math.max(1, Math.floor(actionQuantities[entry.key] ?? entry.quantity)));
const displayName = (entry: InventoryEntry, _item: Item) =>
  `${customName(props.catalog, entry)}${entry.strengthRating ? ` (rating ${entry.strengthRating})` : ''}${entry.size !== size.value ? ` (${entry.size})` : ''}`;

function wield(entry: InventoryEntry, grip?: NonNullable<InventoryEntry['grip']>) {
  if (!inventory.value) return;
  const outcome = equip(inventory.value, props.catalog, entry.key, grip);
  const moved = outcome.ok ? outcome.moved : [];
  commit(outcome, moved.length ? `Moved ${moved.join(', ')} to carried.` : '');
}
function relocate(entry: InventoryEntry, location: 'carried' | 'stored') {
  if (inventory.value) commit(location === 'carried' ? unequip(inventory.value, entry.key) : setLocation(inventory.value, entry.key, location));
}
function remove(kind: 'sell' | 'discard', entry: InventoryEntry) {
  if (!inventory.value) return;
  const action = kind === 'sell' ? sell : discard;
  commit(action(inventory.value, props.catalog, entry.key, quantityFor(entry), ids()));
}

const wealth = computed(() => {
  const items = rows.value.reduce((sum, { entry }) => sum + entryValue(entry), 0);
  return balance.value + items;
});
const wealthReference = computed(() => {
  const level = props.result.totalLevel;
  if (level <= 1) return starting.value ? `Class average starting gold: ${formatCoins(starting.value.averageCp)}` : '';
  return `Wealth by level for level ${level}: ${formatCoins(wealthByLevel(level))}`;
});

const log = computed(() => [...(inventory.value?.log ?? [])].reverse());
const undoable = computed(() => inventory.value?.log.findLast((entry) => !entry.undone)?.id);
function undo() {
  if (inventory.value) commit(undoLast(inventory.value, props.catalog), 'Undid the latest change.');
}
const when = (at: string) => new Date(at).toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' });
const amount = (cp: number) => cp === 0 ? '' : cp > 0 ? `+${formatCoins(cp)}` : formatCoins(cp);
const load = computed(() => props.result.equipment.load);
const loadText = computed(() => load.value.category === 'over'
  ? `Over the heavy load limit (${load.value.limit} lb)`
  : `${load.value.category[0].toUpperCase()}${load.value.category.slice(1)} · ${load.value.weight} of ${load.value.limit} lb`);
</script>

<template>
  <nav class="sheet-bar" aria-label="Equipment">
    <div class="app-shell sheet-bar-inner">
      <a class="sheet-back" :href="dashboardHref" :aria-label="`Return to the character sheet for ${characterName}`"><FontAwesomeIcon :icon="icons.arrowLeft" class="button-icon" />{{ characterName }}</a>
      <span class="sheet-location">Equipment</span>
      <div class="sheet-end">
        <span class="sheet-status" :data-status="session.status" role="status">{{ session.status === 'saved' ? 'Saved' : session.status === 'saving' ? 'Saving…' : 'Not saved' }}</span>
      </div>
    </div>
  </nav>
  <div class="editor-heading">
    <div>
      <h1 id="character-view-heading" tabindex="-1">Equipment</h1>
    </div>
  </div>
  <div class="equipment-page">
    <p class="visually-hidden" role="status" aria-live="polite">{{ error || status }}</p>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-else-if="status" class="section-note equipment-status">{{ status }}</p>

    <section v-if="!inventory" class="form-section equipment-block" aria-labelledby="starting-heading">
      <h2 id="starting-heading">Starting gold</h2>
      <p class="section-note">Choose how much gold {{ characterName }} starts with. You can adjust the balance later.</p>
      <div v-if="starting" class="equipment-actions">
        <button type="button" class="button button-primary" @click="takeAverage">Take average ({{ formatCoins(starting.averageCp) }})</button>
        <button type="button" class="button button-secondary" @click="rollGold">Roll {{ starting.dice }}d6 × 10 gp</button>
      </div>
      <form class="equipment-form" @submit.prevent="enterStart">
        <label for="starting-amount">Enter amount</label>
        <div class="equipment-actions">
          <input id="starting-amount" v-model="startText" type="text" @keydown.enter.prevent="enterStart" inputmode="decimal" autocomplete="off" placeholder="175" />
          <button type="submit" class="button button-secondary">Use amount</button>
        </div>
        <p v-if="startError" class="error" role="alert">{{ startError }}</p>
      </form>
    </section>

    <template v-else>
      <section class="form-section equipment-block" aria-labelledby="gold-heading">
        <div class="equipment-head">
          <h2 id="gold-heading">Gold</h2>
          <button type="button" class="button button-secondary" :aria-pressed="looting" @click="looting = !looting">Looting</button>
        </div>
        <dl class="equipment-wealth">
          <div><dt>Balance</dt><dd data-testid="balance">{{ formatCoins(balance) }}</dd></div>
          <div><dt>Total wealth</dt><dd>{{ formatCoins(wealth) }}</dd></div>
        </dl>
        <p v-if="wealthReference" class="section-note">{{ wealthReference }}</p>
        <form class="equipment-form" @submit.prevent="applyGold">
          <label for="gold-amount">Add or spend gold</label>
          <div class="equipment-actions">
            <input id="gold-amount" v-model="goldText" type="text" @keydown.enter.prevent="applyGold" inputmode="decimal" autocomplete="off" placeholder="25 or -3 sp"
              :aria-invalid="Boolean(goldError)" aria-describedby="gold-error" />
            <button type="submit" class="button button-secondary">Apply</button>
          </div>
          <p id="gold-error" class="error" role="alert">{{ goldError }}</p>
        </form>
      </section>

      <section class="form-section equipment-block" aria-labelledby="equipped-heading">
        <h2 id="equipped-heading">Equipped</h2>
        <p v-if="!equippedRows.length" class="section-note">Nothing equipped.</p>
        <ul v-else class="equipment-list">
          <li v-for="{ entry, item } in equippedRows" :key="entry.key" class="inventory-row">
            <span class="equipment-name"><strong>{{ displayName(entry, item) }}</strong>
              <span class="section-note">× {{ entry.quantity }} · {{ entryWeight(entry) }} lb · {{ formatCoins(entryValue(entry)) }} · {{ slotLabel(entry, item) }}</span>
              <span v-for="note in abilityNotes(entry)" :key="note" class="section-note">{{ note }}</span></span>
            <div class="equipment-actions">
              <button v-if="isCustomizable(item)" type="button" class="button button-secondary" @click="openOwnedCustomizer(entry, item)">Customize</button>
              <button type="button" class="button button-secondary" @click="relocate(entry, 'carried')">Unequip</button>
              <button type="button" class="button button-secondary" @click="relocate(entry, 'stored')">Store</button>
              <button type="button" class="button button-secondary" @click="remove('sell', entry)">Sell</button>
              <button type="button" class="button button-secondary" @click="remove('discard', entry)">Discard</button>
            </div>
          </li>
        </ul>
      </section>

      <section class="form-section equipment-block" aria-labelledby="inventory-heading">
        <h2 id="inventory-heading">Inventory</h2>
        <p v-if="!carriedRows.length" class="section-note">Nothing carried or stored.</p>
        <ul v-else class="equipment-list">
          <li v-for="{ entry, item } in carriedRows" :key="entry.key" class="inventory-row">
            <div class="equipment-name">
              <strong>{{ displayName(entry, item) }}</strong>
              <span class="section-note">× {{ entry.quantity }} · {{ entryWeight(entry) }} lb · {{ formatCoins(entryValue(entry)) }} · {{ slotLabel(entry, item) }}</span>
              <span v-for="note in abilityNotes(entry)" :key="note" class="section-note">{{ note }}</span>
            </div>
            <div class="equipment-actions">
              <button v-if="isCustomizable(item)" type="button" class="button button-secondary" @click="openOwnedCustomizer(entry, item)">Customize</button>
              <button v-if="canEquip(item)" type="button" class="button button-secondary" @click="wield(entry)">Equip</button>
              <button v-for="grip in gripsFor(item)" :key="grip" type="button" class="button button-secondary" @click="wield(entry, grip)">{{ gripLabels[grip] }}</button>
              <button v-if="entry.location === 'stored'" type="button" class="button button-secondary" @click="relocate(entry, 'carried')">Carry</button>
              <button v-else type="button" class="button button-secondary" @click="relocate(entry, 'stored')">Store</button>
            </div>
            <div class="equipment-actions">
              <label :for="`qty-${entry.key}`" class="visually-hidden">Quantity to sell or discard</label>
              <input v-if="entry.quantity > 1" :id="`qty-${entry.key}`" v-model.number="actionQuantities[entry.key]" type="number" min="1" :max="entry.quantity" step="1"
                :placeholder="String(entry.quantity)" class="equipment-quantity" />
              <button type="button" class="button button-secondary" @click="remove('sell', entry)">Sell</button>
              <button type="button" class="button button-secondary" @click="remove('discard', entry)">Discard</button>
            </div>
          </li>
        </ul>
        <p class="section-note equipment-load">Load: {{ loadText }}</p>
      </section>

      <section class="form-section equipment-block" aria-labelledby="shop-heading">
        <h2 id="shop-heading">Shop</h2>
        <div class="field">
          <label for="shop-search">Search items</label>
          <input id="shop-search" v-model="search" type="search" autocomplete="off" />
        </div>
        <div v-if="!search.trim()" class="equipment-tabs" role="group" aria-label="Item categories">
          <button v-for="entry in categories" :key="entry.id" type="button" class="button button-secondary"
            :aria-pressed="category === entry.id" @click="category = entry.id">{{ entry.label }}</button>
        </div>
        <p v-if="!shopRows.length" class="section-note">No matching items.</p>
        <ul class="equipment-list shop-list">
          <li v-for="{ item, parts } in shopRows" :key="item.id" class="inventory-row">
            <div class="equipment-name">
              <strong><template v-for="(part, index) in parts" :key="index"><mark v-if="part.mark">{{ part.text }}</mark><template v-else>{{ part.text }}</template></template></strong>
              <span v-if="notProficient(item)" class="equipment-tag">Not proficient</span>
              <span class="section-note">{{ formatCoins(priceOf(item)) }} · {{ unitWeight(item, size) }} lb<template v-if="item.bundle"> each</template></span>
              <span v-if="item.type === 'wondrous'" class="section-note">{{ slotNames[item.slot] }} slot · {{ effectSummary(item) }}</span>
              <span v-if="item.note" class="section-note">{{ item.note }}</span>
              <span v-if="!looting && costOf(item) > balance" class="section-note">Costs {{ formatCoins(costOf(item)) }}; you have {{ formatCoins(balance) }}.</span>
            </div>
            <div class="equipment-actions">
              <template v-if="rated(item)">
                <label :for="`rating-${item.id}`" class="visually-hidden">Strength rating</label>
                <select :id="`rating-${item.id}`" :value="ratingOf(item)" @change="ratings[item.id] = Number(($event.target as HTMLSelectElement).value)">
                  <option v-for="rating in [0, 1, 2, 3, 4, 5]" :key="rating" :value="rating">Rating {{ rating }}</option>
                </select>
              </template>
              <template v-if="item.type === 'wondrous' && item.abilityChoice">
                <label v-for="index in [0, 1]" :key="index" :for="`pick-${item.id}-${index}`" class="visually-hidden">Ability {{ index + 1 }}</label>
                <select v-for="index in [0, 1]" :id="`pick-${item.id}-${index}`" :key="`select-${index}`" :value="pickedAbilities(item)[index]"
                  @change="setPick(item, index, ($event.target as HTMLSelectElement).value)">
                  <option v-for="ability in item.abilityChoice.from" :key="ability" :value="ability">{{ abilityNames[ability] }}</option>
                </select>
              </template>
              <button v-if="isCustomizable(item)" type="button" class="button button-secondary" @click="openShopCustomizer(item)">Customize and buy</button>
              <label :for="`buy-${item.id}`" class="visually-hidden">Quantity</label>
              <input :id="`buy-${item.id}`" :value="quantityOf(item)" type="number" min="1" step="1" class="equipment-quantity"
                @input="quantities[item.id] = Number(($event.target as HTMLInputElement).value)" />
              <button type="button" class="button button-primary" :disabled="(!looting && costOf(item) > balance) || Boolean(pickProblem(item))" @click="take(item)">{{ looting ? 'Take' : 'Buy' }}</button>
            </div>
          </li>
        </ul>
      </section>

      <section class="form-section equipment-block" aria-labelledby="log-heading">
        <h2 id="log-heading">Transaction log</h2>
        <p v-if="!log.length" class="section-note">No transactions yet.</p>
        <ol v-else class="equipment-list log-list">
          <li v-for="entry in log" :key="entry.id" :class="{ undone: entry.undone }">
            <span class="equipment-name"><span class="section-note">{{ when(entry.at) }}</span> {{ entry.label }}
              <span v-if="entry.undone" class="equipment-tag">Undone</span></span>
            <span class="log-amount">{{ amount(entry.cp) }}</span>
            <button v-if="entry.id === undoable" type="button" class="button button-secondary" @click="undo">Undo</button>
          </li>
        </ol>
      </section>
    </template>
  </div>
  <ItemCustomizer ref="customizer" :catalog="catalog" :balance="balance" :looting="looting" @submit="applyCustom" />
</template>
