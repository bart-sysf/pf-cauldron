<script setup lang="ts">
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome';
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue';
import { abilityNames, maneuverNames, type Catalog, type Gear, type Item, type Service, type Wondrous } from '../catalog/types';
import { formatCoins } from '../engine/coins';
import type { Customization } from '../engine/customization';
import { isCustomizable } from '../engine/customization';
import { effectDescription } from '../engine/choices';
import { maneuverText, vsText } from '../engine/features';
import { fuzzyFilter, highlightParts } from '../engine/fuzzy';
import { actionText } from '../engine/activation';
import { acquire, gunsmithUpgradeKey, isBasicAmmo, ownedCount, priceRangeProblem, sell, unitPrice, unitWeight } from '../engine/inventory';
import ScrapSale from './ScrapSale.vue';
import SpellbookContents from './SpellbookContents.vue';
import { payService, type ServicePayment } from '../engine/services';
import { icons } from '../icons';
import ItemCustomizer from './ItemCustomizer.vue';
import SpellItemDialog, { type SpellItemPurchase } from './SpellItemDialog.vue';
import AntivenomDialog, { type AntivenomPurchase } from './AntivenomDialog.vue';
import { poisonLine } from '../engine/poisons';
import type { DraftSession } from '../storage/draft-session';
import type { CharacterChoices, evaluateCharacter } from '../engine/character';
import { ids, slotNames, useInventory } from './useInventory';
import { characterHref } from '../engine/character-sections';
import { materialHint, materialHintText } from '../engine/material-hint';
import { shopSpecs } from '../engine/shop-specs';

const props = defineProps<{
  catalog: Catalog;
  choices: CharacterChoices;
  result: ReturnType<typeof evaluateCharacter>;
  session: DraftSession;
  characterId: string;
}>();
const state = useInventory(props);
const {
  inventory, size, looting, error, goldText, goldError, startText, startError, characterName, starting, needsStartingGold, balance, debt,
  sellPercent, rows, wealth, wealthReference,
} = state;

const baseCategories = [
  { id: 'weapon', label: 'Weapons' }, { id: 'ammunition', label: 'Ammunition' }, { id: 'armor', label: 'Armor' },
  { id: 'shield', label: 'Shields' }, { id: 'adventuring', label: 'Adventuring gear' }, { id: 'substance', label: 'Substances' }, { id: 'poison', label: 'Poisons' },
  { id: 'component', label: 'Spell components' },
  { id: 'tool', label: 'Tools and kits' }, { id: 'clothing', label: 'Clothing' },
  { id: 'food', label: 'Food and drink' }, { id: 'entertainment', label: 'Entertainment' }, { id: 'trade', label: 'Trade goods' },
  { id: 'animal', label: 'Animals and mounts' }, { id: 'tack', label: 'Tack and animal gear' }, { id: 'transport', label: 'Vehicles' },
  { id: 'service', label: 'Lodging and services' }, { id: 'wondrous', label: 'Magic items' },
  { id: 'spell-item', label: 'Potions, scrolls and wands' },
] as const;
type CategoryId = typeof baseCategories[number]['id'] | 'homebrew';
/** The Homebrew category is listed last, and only when the character's catalog has such items. */
const categories = computed<readonly { id: CategoryId; label: string }[]>(() =>
  props.catalog.items.some(({ id }) => id.startsWith('hb-')) ? [...baseCategories, { id: 'homebrew', label: 'Homebrew' }] : baseCategories);
const categoryOf = (item: Item): CategoryId => item.id.startsWith('hb-') ? 'homebrew' : item.type === 'gear' ? item.section : item.type;

const search = ref('');
const query = computed(() => search.value.trim());
/** Materials aren't items: a search naming one points to Customize on the base armor or weapon. */
const materialNote = computed(() => {
  const names = materialHint(props.catalog.materials, query.value);
  return names && materialHintText(names);
});
const panel = ref<'shop' | 'owned' | 'gold'>('shop');
const owned = computed(() => new Map([...new Set((inventory.value?.entries ?? []).map(({ itemId }) => itemId))].map((id) => [id, ownedCount(inventory.value, id)])));
const category = ref<CategoryId>('weapon');
const quantities = reactive<Record<string, number>>({});
const serviceQuantities = reactive<Record<string, number>>({});
const itemPrices = reactive<Record<string, number>>({});
const servicePrices = reactive<Record<string, number>>({});
const serviceQuantityLabels = { night: 'Nights', day: 'Days', mile: 'Miles', hour: 'Hours' } as const;
const ratings = reactive<Record<string, number>>({});
const picks = reactive<Record<string, string[]>>({});
/** The skill or maneuver chosen for an item with `pick`, and the refusal when it is missing. */
const itemPicks = reactive<Record<string, string>>({});
const pickMessages = reactive<Record<string, string>>({});
const pickOptions = (item: Item) => item.pick?.kind === 'maneuver'
  ? Object.entries(maneuverNames).map(([id, name]) => ({ id, name: name.charAt(0).toUpperCase() + name.slice(1) }))
  : props.catalog.skills.map(({ id, name }) => ({ id, name }));
function setItemPick(item: Item, value: string) {
  itemPicks[item.id] = value;
  delete pickMessages[item.id];
}
const customizer = ref<InstanceType<typeof ItemCustomizer>>();
const shopTarget = ref<Item>();
const spellDialog = ref<InstanceType<typeof SpellItemDialog>>();
function takeSpellItem(purchase: SpellItemPurchase) {
  if (!inventory.value) return;
  const outcome = acquire(inventory.value, props.catalog, {
    itemId: purchase.itemId, quantity: purchase.quantity, size: size.value, free: looting.value || purchase.loot, spell: purchase.spell,
  }, ids());
  state.commitWithUndo(outcome);
}

const antivenomDialog = ref<InstanceType<typeof AntivenomDialog>>();
function takeAntivenom(purchase: AntivenomPurchase) {
  if (!inventory.value) return;
  state.commitWithUndo(acquire(inventory.value, props.catalog, {
    itemId: purchase.itemId, quantity: purchase.quantity, size: size.value, free: looting.value || purchase.loot, poisonId: purchase.poisonId,
  }, ids()));
}

function pay(payment: ServicePayment) {
  if (inventory.value) state.commitWithUndo(payService(inventory.value, props.catalog, payment, ids()));
}
function takeService(service: Service) {
  if (service.spellcasting) spellDialog.value?.open(service);
  else pay({
    serviceId: service.id,
    units: serviceQuantities[service.id] ?? 1,
    price: service.priceRange ? Math.round((servicePrices[service.id] ?? service.price / 100) * 100) : undefined,
  });
}

const itemsByCategory = computed(() => props.catalog.items.filter((item) => categoryOf(item) === category.value)
  .sort((a, b) => a.name.localeCompare(b.name)));
/** Shop filters are page state: Proficient starts on, Affordable off. */
const proficientOnly = ref(true);
const affordableOnly = ref(false);
// Affordable counts only the balance, so Loot mode and Affordable exclude each other.
watch(affordableOnly, (on) => { if (on) looting.value = false; });
watch(looting, (on) => { if (on) affordableOnly.value = false; });
/** Within the balance, ignoring Allow debt. Potions, scrolls, wands and antivenom are priced in their dialog, so they stay. */
const affordable = (item: Item) => item.type === 'spell-item' || (item.type === 'gear' && item.antivenom === true)
  || (!item.lootOnly && costOf(item) <= balance.value);
const matchingItems = computed(() =>
  fuzzyFilter(query.value ? props.catalog.items : itemsByCategory.value, query.value, (item) => item.name)
    .filter(({ item }) => (!proficientOnly.value || !notProficient(item)) && (!affordableOnly.value || affordable(item))));
const itemsPerPage = 40;
const itemPage = ref(0);
watch([query, category, () => props.catalog.items, proficientOnly, affordableOnly], () => { itemPage.value = 0; });
/** The pager under the list also brings the top of the new page into view. */
function turnPageBelow(step: 1 | -1) {
  itemPage.value += step;
  document.getElementById('shop-item-pager')?.scrollIntoView({ block: 'start' });
}
const firstItem = computed(() => itemPage.value * itemsPerPage);
const lastItem = computed(() => Math.min(firstItem.value + itemsPerPage, matchingItems.value.length));
const shopRows = computed(() =>
  matchingItems.value.slice(firstItem.value, lastItem.value).map(({ item, match }) => ({
    item, parts: highlightParts(item.name, match.indices), specs: shopSpecs(item, size.value),
    source: props.catalog.sourceIdByKind.items?.[item.id] !== 'core' || props.catalog.reprintedIn.items?.[item.id]
      ? props.catalog.sourceByKind.items?.[item.id] : undefined,
  })));
const sortedServices = computed(() => [...props.catalog.services].sort((a, b) => a.name.localeCompare(b.name)));
const serviceRows = computed(() => {
  if (!query.value && category.value !== 'service') return [];
  return fuzzyFilter(sortedServices.value, query.value, (service) => service.name)
    .filter(({ item: service }) => !affordableOnly.value || service.spellcasting || service.price <= balance.value).map(({ item: service, match }) => ({
    service, parts: highlightParts(service.name, match.indices),
  }));
});
const itemById = computed(() => new Map(props.catalog.items.map((item) => [item.id, item])));
const spellById = computed(() => new Map(props.catalog.spells.map((spell) => [spell.id, spell])));
const kitItemNames: Record<string, string> = {
  backpack: 'backpack', 'belt-pouch': 'belt pouch', 'hemp-rope': 'hemp rope', 'iron-pot': 'iron pot',
  soap: 'soap', 'trail-rations': 'trail rations', 'wooden-holy-symbol': 'wooden holy symbol',
};
function kitContents(kit: NonNullable<Gear['kit']>) {
  return kit.map(({ item, quantity = 1, spell }) => {
    const name = spell ? `potion of ${spellById.value.get(spell)?.name ?? spell}`
      : item === 'torch' && quantity > 1 ? 'torches' : kitItemNames[item] ?? itemById.value.get(item)?.name ?? item;
    return `${name.toLowerCase()}${quantity > 1 ? ` ×${quantity}` : ''}`;
  }).join(', ');
}
const quantityOf = (item: Item) => quantities[item.id] ?? item.bundle ?? 1;
const ratingOf = (item: Item) => ratings[item.id] ?? 0;
const rated = (item: Item) => item.id === 'composite-longbow' || item.id === 'composite-shortbow';
/** Basic ammunition is free under the house rule. */
const isFree = (item: Item) => props.choices.house?.freeAmmo === true && isBasicAmmo({}, item);
const priceOf = (item: Item) => isFree(item) ? 0 : unitPrice(item, rated(item) ? ratingOf(item) : undefined);
const purchasePrice = (item: Item) => item.type === 'gear' && item.priceRange
  ? Math.round((itemPrices[item.id] ?? item.price / 100) * 100) : undefined;
const costOf = (item: Item) => (purchasePrice(item) ?? priceOf(item)) * Math.max(1, Math.floor(quantityOf(item)));
const short = (item: Item) => !item.lootOnly && !looting.value && !debt.value && costOf(item) > balance.value
  && !(item.type === 'gear' && item.priceRange && priceRangeProblem(purchasePrice(item)!, item.priceRange));
const { notProficient } = state;
const pickedAbilities = (item: Item) => item.type === 'wondrous' && item.abilityChoice
  ? picks[item.id] ?? item.abilityChoice.from.slice(0, item.abilityChoice.count) : [];
const pickProblem = (item: Item) => item.type === 'wondrous' && item.abilityChoice
  && (new Set(pickedAbilities(item)).size !== item.abilityChoice.count || pickedAbilities(item).length !== item.abilityChoice.count);
function setPick(item: Wondrous, index: number, value: string) {
  const next = [...pickedAbilities(item)];
  next[index] = value;
  picks[item.id] = next;
}
function take(item: Item, custom?: Customization, asLoot = false, withDebt = false) {
  if (!inventory.value) return;
  if (item.pick && !itemPicks[item.id]) {
    pickMessages[item.id] = item.pick.kind === 'skill' ? 'Choose a skill.' : 'Choose a maneuver.';
    return;
  }
  const free = looting.value || asLoot || item.lootOnly === true;
  const quantity = Math.floor(quantityOf(item));
  const choices: Record<string, string> | undefined = item.type === 'wondrous' && item.abilityChoice ? { abilities: pickedAbilities(item).join(',') }
    : item.pick ? { pick: itemPicks[item.id]! } : undefined;
  const held = inventory.value;
  const outcome = acquire(withDebt ? { ...held, allowDebt: true } : held, props.catalog, {
    itemId: item.id, quantity, size: size.value, strengthRating: rated(item) ? ratingOf(item) : undefined, free,
    price: purchasePrice(item),
    freeAmmo: props.choices.house?.freeAmmo === true,
    custom: custom ?? (choices ? { choices } : undefined),
  }, ids());
  // A balance below zero needs Allow debt, so buying with debt switches it on.
  state.commitWithUndo(outcome);
}
function openCustomizer(item: Item) {
  shopTarget.value = item;
  customizer.value?.open({ item, size: size.value, strengthRating: rated(item) ? ratingOf(item) : undefined, quantity: Math.floor(quantityOf(item)) });
}
function applyCustom(_mode: 'buy' | 'upgrade', custom: Customization, loot?: boolean) {
  if (shopTarget.value) take(shopTarget.value, custom, Boolean(loot));
}

/** What a magic item does, in the words the inspector uses. */
function effectSummary(item: Wondrous) {
  const names: Record<string, string> = { ac: 'AC', cmb: 'CMB', cmd: 'CMD', saves: 'all saves', speed: 'speed', fort: 'Fortitude', ref: 'Reflex', will: 'Will' };
  return item.effects.flatMap((effect) => {
    if (effect.kind === 'ability-bonus' && typeof effect.value === 'number') return [`+${effect.value} ${abilityNames[effect.ability]}`];
    if (effect.kind === 'stat-modifier' && typeof effect.value === 'number') {
      return [`+${effect.value} ${names[effect.stat] ?? effect.stat}${effect.bonusType ? ` (${effect.bonusType.replace('-', ' ')})` : ''}${effect.maneuvers && (effect.stat === 'cmb' || effect.stat === 'cmd') ? ` ${maneuverText(effect.stat, effect.maneuvers, effect.vs)}` : effect.vs ? ` ${vsText(effect.vs)}` : ''}`];
    }
    if (effect.kind === 'skill-modifier' && typeof effect.value === 'number') {
      const skill = props.catalog.skills.find(({ id }) => id === effect.skill)?.name ?? effect.skill;
      return [`+${effect.value} ${skill}${effect.vs ? ` ${vsText(effect.vs)}` : ''}`];
    }
    if (effect.kind === 'defense' && typeof effect.value !== 'object') {
      if (effect.defense === 'resist') return [`Resist ${effect.label} ${effect.value}`];
      if (effect.defense === 'immunity') return [`Immune to ${effect.label}`];
      if (effect.defense === 'sense') return [effect.value === undefined ? effect.label : `${effect.label} ${effect.value} ft`];
      return [];
    }
    if (effect.kind === 'untrained-skill') {
      const skill = props.catalog.skills.find(({ id }) => id === effect.skill)?.name ?? effect.skill;
      return [`${skill} can be used untrained`];
    }
    if (effect.kind === 'feature-modifier' || effect.kind === 'extra-choice') return [effectDescription(effect, undefined, props.catalog)];
    return [];
  }).join(', ');
}

const locationHint = (entry: { location: string; container?: string }) => {
  if (entry.location === 'equipped') return 'Equipped';
  if (entry.location === 'stored') return 'Stored';
  return entry.container ? 'In a container' : 'Carried';
};
const restoring = computed(() => gunsmithUpgradeKey(props.choices.crafting));
function sellStack(key: string, quantity: number, scrapGp?: number) {
  if (!inventory.value) return;
  const entry = inventory.value.entries.find((candidate) => candidate.key === key);
  const outcome = sell(inventory.value, props.catalog, key, quantity, ids(), { freeAmmo: props.choices.house?.freeAmmo === true, scrapGp, crafting: props.choices.crafting });
  const equipped = entry?.location === 'equipped';
  state.commitWithUndo(outcome, equipped && entry && outcome.ok
    ? `Unequipped and sold ${state.displayName(entry)} for ${formatCoins(outcome.inventory.coins - inventory.value.coins)}` : undefined);
}
/** Your gear grouped by type, in the shop's category order, each group sorted by name. */
const gearGroups = computed(() => categories.value.flatMap(({ id, label }) => {
  const entries = rows.value.filter(({ item }) => categoryOf(item) === id)
    .sort((a, b) => state.displayName(a.entry).localeCompare(state.displayName(b.entry)));
  return entries.length ? [{ id, label, entries }] : [];
}));
const lootInfoOpen = ref(false);
const lootInfo = ref<HTMLElement>();
function closeLootInfo(event: Event) {
  if (event instanceof KeyboardEvent ? event.key === 'Escape' : !lootInfo.value?.contains(event.target as Node)) lootInfoOpen.value = false;
}
onMounted(() => {
  document.addEventListener('click', closeLootInfo);
  document.addEventListener('keydown', closeLootInfo);
});
onUnmounted(() => {
  document.removeEventListener('click', closeLootInfo);
  document.removeEventListener('keydown', closeLootInfo);
});
const settingsHref = computed(() => characterHref({ mode: 'settings' }, props.characterId));
const sellRate = computed(() => sellPercent.value === 50 ? 'half the listed price' : sellPercent.value === 100 ? 'the full listed price' : `${sellPercent.value}% of the listed price`);
</script>

<template>
  <div class="editor-heading">
    <div><h1 id="character-view-heading" tabindex="-1">Shop</h1></div>
  </div>
  <p v-if="error" class="error" role="alert">{{ error }}</p>

  <section v-if="needsStartingGold" class="form-section equipment-block" aria-labelledby="starting-heading">
    <h2 id="starting-heading">Starting gold</h2>
    <p class="section-note">Choose how much gold {{ characterName }} starts with. You can adjust the balance later.</p>
    <div v-if="starting" class="equipment-actions">
      <button type="button" class="button button-primary" @click="state.takeAverage">{{ starting.fixedCp === undefined ? 'Take average' : 'Take fixed amount' }} ({{ formatCoins(starting.averageCp) }})</button>
      <button v-if="starting.dice !== undefined" type="button" class="button button-secondary" @click="state.rollGold">
        <template v-if="starting.fixedCp !== undefined">Roll ({{ formatCoins(starting.averageCp) }} fixed)</template>
        <template v-else>Roll {{ starting.dice }}d6 × 10 gp<template v-if="starting.bonusCp"> + {{ formatCoins(starting.bonusCp) }}</template></template>
      </button>
    </div>
    <form class="equipment-form" @submit.prevent="state.enterStart">
      <label for="starting-amount">Enter amount</label>
      <div class="equipment-actions">
        <input id="starting-amount" v-model="startText" type="text" @keydown.enter.prevent="state.enterStart" inputmode="decimal" autocomplete="off" placeholder="175" />
        <button type="submit" class="button button-secondary">Use amount</button>
      </div>
      <p v-if="startError" class="error" role="alert">{{ startError }}</p>
    </form>
  </section>

  <div v-if="inventory && !needsStartingGold" class="view-switch panel-switch">
    <div class="seg" role="group" aria-label="Shop panel">
      <button type="button" :aria-pressed="panel === 'shop'" @click="panel = 'shop'">Shop</button>
      <button type="button" :aria-pressed="panel === 'owned'" @click="panel = 'owned'">Owned</button>
      <button type="button" :aria-pressed="panel === 'gold'" @click="panel = 'gold'">Gold</button>
    </div>
    <span class="panel-balance" :class="{ negative: balance < 0 }">Balance {{ formatCoins(balance) }}<template v-if="looting"> · Loot mode</template></span>
  </div>
  <div v-if="inventory && !needsStartingGold" class="equipment-columns shop-columns" :class="`panels-${panel}`">
    <section class="form-section equipment-block equipment-main panel-shop" aria-labelledby="shop-heading">
      <h2 id="shop-heading">Items</h2>
      <div class="field">
        <label for="shop-search">Search items and services</label>
        <input id="shop-search" v-model="search" type="search" autocomplete="off" />
      </div>
      <div v-if="!query" class="equipment-tabs" role="group" aria-label="Item categories">
        <button v-for="entry in categories" :key="entry.id" type="button" class="button button-secondary"
          :aria-pressed="category === entry.id" @click="category = entry.id">{{ entry.label }}</button>
      </div>
      <p v-if="materialNote" class="section-note shop-material-hint" data-testid="shop-material-hint">{{ materialNote }}</p>
      <div class="shop-filters" role="group" aria-label="Item filters">
        <label class="switch-row"><input id="shop-proficient" v-model="proficientOnly" type="checkbox" role="switch" />
          <span><strong>Proficient</strong><small class="section-note">Only items you can use well</small></span></label>
        <label class="switch-row"><input id="shop-affordable" v-model="affordableOnly" type="checkbox" role="switch" />
          <span><strong>Affordable</strong><small class="section-note">Only what your balance pays for</small></span></label>
      </div>
      <p v-if="!matchingItems.length && !serviceRows.length" class="section-note">{{ category === 'service' && !query ? 'No services available.' : 'No matching items.' }}</p>
      <nav v-if="matchingItems.length > itemsPerPage" id="shop-item-pager" class="equipment-actions" aria-label="Item result pages">
        <button id="shop-previous-page" type="button" class="button button-secondary" aria-controls="shop-results"
          :disabled="itemPage === 0" @click="itemPage--">Previous</button>
        <span id="shop-item-range" class="section-note" aria-live="polite">{{ firstItem + 1 }}–{{ lastItem }} of {{ matchingItems.length }} items</span>
        <button id="shop-next-page" type="button" class="button button-secondary" aria-controls="shop-results"
          :disabled="lastItem >= matchingItems.length" @click="itemPage++">Next</button>
      </nav>
      <ul id="shop-results" class="equipment-list shop-list">
        <li v-for="{ item, parts, source, specs } in shopRows" :key="item.id" class="inventory-row">
          <div class="equipment-name">
            <strong><template v-for="(part, index) in parts" :key="index"><mark v-if="part.mark">{{ part.text }}</mark><template v-else>{{ part.text }}</template></template></strong>
            <span v-if="item.type === 'spell-item'" class="section-note">Priced from the spell and caster level<span v-if="owned.get(item.id)" class="equipment-tag equipment-tag-inline">Owned {{ owned.get(item.id) }}</span></span>
            <span v-else-if="item.type === 'gear' && item.antivenom" class="section-note">Half the price of its poison<span v-if="owned.get(item.id)" class="equipment-tag equipment-tag-inline">Owned {{ owned.get(item.id) }}</span></span>
            <span v-else-if="item.lootOnly" class="section-note">No market price · {{ unitWeight(item, size) }} lb<span v-if="owned.get(item.id)" class="equipment-tag equipment-tag-inline">Owned {{ owned.get(item.id) }}</span></span>
            <span v-else class="section-note">{{ isFree(item) ? 'Free (house rule)' : formatCoins(priceOf(item)) }} · {{ unitWeight(item, size) }} lb<template v-if="item.bundle"> each</template>
              <span v-if="notProficient(item)" class="equipment-tag equipment-tag-inline">Not proficient</span><span v-if="owned.get(item.id)" class="equipment-tag equipment-tag-inline">Owned {{ owned.get(item.id) }}</span></span>
            <span v-if="specs" class="section-note" data-testid="shop-specs">{{ specs }}</span>
            <span v-if="item.type === 'gear' && item.poison" class="section-note poison-line">{{ poisonLine(item) }}</span>
            <span v-if="item.type === 'gear' && item.container?.volume" class="section-note">Holds {{ item.container.volume }}</span>
            <span v-if="item.type === 'wondrous'" class="section-note">{{ [`${slotNames[item.slot]} slot`, effectSummary(item)].filter(Boolean).join(' · ') }}</span>
            <span v-if="query && item.type === 'gear'" class="section-note">{{ categories.find(({ id }) => id === categoryOf(item))?.label }}</span>
            <span v-if="item.type === 'gear' && item.craft" class="section-note">Craft (alchemy) DC {{ item.craft.dc }}</span>
            <span v-if="item.note" class="section-note">{{ item.note }}</span>
            <SpellbookContents v-if="item.type === 'gear' && item.spellbook" :catalog="catalog" :book="item.spellbook" />
            <span v-for="power in item.activations" :key="power.id" class="section-note" :data-testid="`power-${item.id}-${power.id}`">{{ power.name }} · {{ actionText(power.action) }} · {{ power.rules }}</span>
            <p v-if="item.type === 'gear' && item.kit" class="section-note" :data-testid="`kit-${item.id}`">Contents: {{ kitContents(item.kit) }}.</p>
            <span v-if="source" class="section-note">{{ source }}</span>
          </div>
          <div class="shop-actions">
           <div class="equipment-actions">
            <template v-if="rated(item)">
              <label :for="`rating-${item.id}`" class="visually-hidden">Strength rating</label>
              <select :id="`rating-${item.id}`" :value="ratingOf(item)" @change="ratings[item.id] = Number(($event.target as HTMLSelectElement).value)">
                <option v-for="rating in [0, 1, 2, 3, 4, 5]" :key="rating" :value="rating">Rating {{ rating }}</option>
              </select>
            </template>
            <template v-if="item.type === 'wondrous' && item.abilityChoice">
              <template v-for="n in item.abilityChoice.count" :key="n">
                <label :for="`pick-${item.id}-${n - 1}`" class="visually-hidden">{{ item.abilityChoice.count === 1 ? 'Ability' : `Ability ${n}` }}</label>
                <select :id="`pick-${item.id}-${n - 1}`" :value="pickedAbilities(item)[n - 1]"
                  @change="setPick(item, n - 1, ($event.target as HTMLSelectElement).value)">
                  <option v-for="ability in item.abilityChoice.from" :key="ability" :value="ability">{{ abilityNames[ability] }}</option>
                </select>
              </template>
            </template>
            <template v-if="item.pick">
              <label :for="`item-pick-${item.id}`" class="section-note">{{ item.pick.kind === 'skill' ? 'Skill' : 'Maneuver' }}</label>
              <select :id="`item-pick-${item.id}`" :value="itemPicks[item.id] ?? ''" @change="setItemPick(item, ($event.target as HTMLSelectElement).value)">
                <option value="">Choose…</option>
                <option v-for="option in pickOptions(item)" :key="option.id" :value="option.id">{{ option.name }}</option>
              </select>
            </template>
            <button v-if="item.type === 'spell-item'" type="button" class="button button-primary" @click="spellDialog?.open(item)">{{ item.name }}…</button>
            <button v-else-if="item.type === 'gear' && item.antivenom" type="button" class="button button-primary" @click="antivenomDialog?.open(item)">{{ item.name }}…</button>
            <template v-else>
            <button v-if="isCustomizable(item)" type="button" class="button button-secondary" @click="openCustomizer(item)">Customize</button>
            <label :for="`buy-${item.id}`" class="visually-hidden">Quantity</label>
            <input v-if="!item.uses && !item.activationResources && !item.singleUnit" :id="`buy-${item.id}`" :value="quantityOf(item)" type="number" min="1" step="1" class="equipment-quantity"
              @input="quantities[item.id] = Number(($event.target as HTMLInputElement).value)" />
            <template v-if="item.type === 'gear' && item.priceRange">
              <label :for="`price-${item.id}`" class="section-note">Price <span class="visually-hidden">in gp</span></label>
              <input :id="`price-${item.id}`" :value="itemPrices[item.id] ?? item.price / 100" type="number" step="0.01"
                :min="item.priceRange.min / 100" :max="item.priceRange.max === undefined ? undefined : item.priceRange.max / 100"
                class="equipment-quantity" @input="itemPrices[item.id] = ($event.target as HTMLInputElement).valueAsNumber" />
            </template>
            <button type="button" class="button button-primary" :disabled="short(item) || Boolean(pickProblem(item))" @click="take(item)">{{ looting || item.lootOnly ? 'Loot' : 'Buy' }}</button>
            </template>
           </div>
           <p v-if="pickMessages[item.id]" class="error" role="alert">{{ pickMessages[item.id] }}</p>
           <p v-if="item.type !== 'spell-item' && !(item.type === 'gear' && item.antivenom) && short(item)" class="loot-row"><button type="button" class="link-button" @click="take(item, undefined, true)">Treat as loot</button> · <button type="button" class="link-button" @click="take(item, undefined, false, true)">Buy with debt</button></p>
          </div>
        </li>
        <li v-for="{ service, parts } in serviceRows" :key="`service-${service.id}`" class="inventory-row">
          <div class="equipment-name">
            <strong><template v-for="(part, index) in parts" :key="index"><mark v-if="part.mark">{{ part.text }}</mark><template v-else>{{ part.text }}</template></template></strong>
            <span class="section-note">{{ service.spellcasting ? 'Varies' : formatCoins(service.price) }}<template v-if="service.per"> per {{ service.per }}</template></span>
            <span v-if="service.note" class="section-note">{{ service.note }}</span>
          </div>
          <div class="shop-actions">
            <div class="equipment-actions">
              <template v-if="!service.spellcasting">
                <label :for="`service-${service.id}`" class="visually-hidden">{{ service.per ? serviceQuantityLabels[service.per] : 'Times' }}</label>
                <input :id="`service-${service.id}`" :value="serviceQuantities[service.id] ?? 1" type="number" min="1" step="1"
                  class="equipment-quantity" @input="serviceQuantities[service.id] = ($event.target as HTMLInputElement).valueAsNumber" />
              </template>
              <template v-if="service.priceRange">
                <label :for="`price-${service.id}`" class="section-note">Price <span class="visually-hidden">in gp</span></label>
                <input :id="`price-${service.id}`" :value="servicePrices[service.id] ?? service.price / 100" type="number" step="0.01"
                  :min="service.priceRange.min / 100" :max="service.priceRange.max === undefined ? undefined : service.priceRange.max / 100"
                  class="equipment-quantity" @input="servicePrices[service.id] = ($event.target as HTMLInputElement).valueAsNumber" />
              </template>
              <button type="button" class="button button-primary" :data-testid="`pay-${service.id}`" @click="takeService(service)">Pay</button>
            </div>
          </div>
        </li>
      </ul>
      <nav v-if="matchingItems.length > itemsPerPage" class="equipment-actions shop-pager-bottom" aria-label="Item result pages, below the list">
        <button id="shop-previous-page-bottom" type="button" class="button button-secondary" aria-controls="shop-results"
          :disabled="itemPage === 0" @click="turnPageBelow(-1)">Previous</button>
        <span class="section-note">{{ firstItem + 1 }}–{{ lastItem }} of {{ matchingItems.length }} items</span>
        <button id="shop-next-page-bottom" type="button" class="button button-secondary" aria-controls="shop-results"
          :disabled="lastItem >= matchingItems.length" @click="turnPageBelow(1)">Next</button>
      </nav>
    </section>

    <aside class="equipment-side" aria-label="Gold and gear">
      <section class="form-section equipment-block panel-gold" aria-labelledby="gold-heading">
        <h2 id="gold-heading">Gold</h2>
        <dl class="equipment-wealth">
          <div><dt>Balance</dt><dd data-testid="balance" :class="{ negative: balance < 0 }">{{ formatCoins(balance) }}</dd></div>
          <div><dt>Total wealth</dt><dd>{{ formatCoins(wealth) }}</dd></div>
        </dl>
        <p v-if="wealthReference" class="section-note">{{ wealthReference }}</p>
        <form class="equipment-form" @submit.prevent="state.applyGold">
          <label for="gold-amount">Add or spend gold</label>
          <div class="equipment-actions">
            <input id="gold-amount" v-model="goldText" type="text" @keydown.enter.prevent="state.applyGold" inputmode="decimal" autocomplete="off" placeholder="25 or -3 sp"
              :aria-invalid="Boolean(goldError)" aria-describedby="gold-error" />
            <button type="submit" class="button button-secondary">Apply</button>
          </div>
          <p id="gold-error" class="error" role="alert">{{ goldError }}</p>
        </form>
        <div ref="lootInfo" class="switch-with-info">
          <label class="switch-row"><input id="switch-loot" v-model="looting" type="checkbox" role="switch" />
            <span><strong>Loot mode</strong><small class="section-note">Take items for free</small></span></label>
          <button type="button" class="info-button" aria-label="About loot mode" :aria-expanded="lootInfoOpen" aria-controls="loot-info"
            @click="lootInfoOpen = !lootInfoOpen"><FontAwesomeIcon :icon="icons.info" /></button>
          <p v-if="lootInfoOpen" id="loot-info" class="toggletip" role="status">Loot mode lets you take items from the shop for free. Use it to add the loot your GM handed out without changing your gold.</p>
        </div>
        <p class="section-note shop-settings-note">{{ debt ? 'Debt allowed' : 'No debt' }} · Gear sells for {{ sellRate }}. <a :href="settingsHref">Change in Settings</a></p>
      </section>

      <section class="form-section equipment-block panel-owned" aria-labelledby="gear-heading">
        <h2 id="gear-heading">Your gear</h2>
        <p v-if="!rows.length" class="section-note">Nothing owned yet.</p>
        <template v-else>
          <section v-for="group in gearGroups" :key="group.id" :aria-labelledby="`gear-group-${group.id}`">
            <h3 :id="`gear-group-${group.id}`" class="gear-group">{{ group.label }}</h3>
            <ul class="equipment-list">
              <li v-for="{ entry } in group.entries" :key="entry.key" class="gear-row">
                <span class="equipment-name"><strong>{{ state.displayName(entry) }}</strong>
                  <span class="section-note">× {{ entry.quantity }} · {{ locationHint(entry) }}<template v-if="!entry.battered"> · Sells for {{ formatCoins(state.salePrice(entry)) }}</template></span></span>
                <ScrapSale v-if="entry.battered" :name="state.displayName(entry)" :disabled="restoring === entry.key" @sell="(gp) => sellStack(entry.key, 1, gp)" />
                <button v-else type="button" class="button button-secondary" :aria-label="`Sell ${state.displayName(entry)}`" @click="sellStack(entry.key, entry.quantity)">Sell</button>
              </li>
            </ul>
          </section>
        </template>
      </section>
    </aside>
  </div>
  <ItemCustomizer ref="customizer" :catalog="catalog" :balance="balance" :looting="looting" :debt="debt" @submit="applyCustom" />
  <AntivenomDialog ref="antivenomDialog" :catalog="catalog" :balance="balance" :looting="looting" :debt="debt" @submit="takeAntivenom" />
  <SpellItemDialog ref="spellDialog" :catalog="catalog" :balance="balance" :looting="looting" :debt="debt" @submit="takeSpellItem" @pay="pay" />
</template>
