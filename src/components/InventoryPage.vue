<script setup lang="ts">
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome';
import { computed, reactive, ref } from 'vue';
import type { Catalog, Item } from '../catalog/types';
import type { InventoryEntry } from '../engine/character';
import { formatCoins } from '../engine/coins';
import { isCustomizable, type Customization } from '../engine/customization';
import {
  claimGunsmithStarter, customize, discard, equipAt, gunsmithStarter, gunsmithUpgradeKey, isContainer, isHoldableGear, isWearable, putIn, sell, setLocation, suggestedLocation, swapTarget, takeOut, unequip,
  setBroken, setUses, wornSlots, type EquipLocation, type WornSlot,
} from '../engine/inventory';
import { customName } from '../engine/customization';
import { carrierLoad, isCarrier } from '../engine/mounts';
import { allowedGrips, setPick } from '../engine/inventory';
import { maneuverNames } from '../catalog/types';
import EquipButton from './EquipButton.vue';
import EquipDialog from './EquipDialog.vue';
import { icons } from '../icons';
import ItemCustomizer from './ItemCustomizer.vue';
import ScrapSale from './ScrapSale.vue';
import SpellbookContents from './SpellbookContents.vue';
import type { DraftSession } from '../storage/draft-session';
import type { CharacterChoices, evaluateCharacter } from '../engine/character';
import { flash } from './useFlash';
import { ids, slotNames, useInventory, wornLabels } from './useInventory';
import { harvestNote, isPoison, poisonDc, poisonedText, poisonLine, preservePoison, spoiled } from '../engine/poisons';

const pickDraft = reactive<Record<string, string>>({});
const pickOptions = (item: Item) => item.pick?.kind === 'maneuver'
  ? Object.entries(maneuverNames).map(([id, name]) => ({ id, name: name.charAt(0).toUpperCase() + name.slice(1) }))
  : props.catalog.skills.map(({ id, name }) => ({ id, name }));
const pickText = (item: Item, value: string) => `${item.pick?.kind === 'maneuver' ? 'Maneuver' : 'Skill'}: ${pickOptions(item).find(({ id }) => id === value)?.name ?? value}`;
function savePick(entry: InventoryEntry) {
  const held = props.choices.inventory;
  if (held) state.commit(setPick(held, props.catalog, entry.key, pickDraft[entry.key] ?? ''));
}

const props = defineProps<{
  catalog: Catalog;
  choices: CharacterChoices;
  result: ReturnType<typeof evaluateCharacter>;
  session: DraftSession;
}>();
const state = useInventory(props);
const {
  inventory, looting, error, startText, startError, characterName, starting, needsStartingGold, balance, debt, rows, log, unavailable,
} = state;

type Row = { entry: InventoryEntry; item: Item };
const actionQuantities = reactive<Record<string, number>>({});
const customizer = ref<InstanceType<typeof ItemCustomizer>>();
const customizing = ref<InventoryEntry>();

const byKey = computed(() => new Map(rows.value.map((row) => [row.entry.key, row])));
const holderOf = (entry: InventoryEntry) => entry.container ? byKey.value.get(entry.container) : undefined;
/** Contents of a container that is not worn show under it; a missing holder leaves the entry loose. */
const contentsOf = (key: string) => rows.value.filter(({ entry }) => entry.container === key);
const carried = computed(() => rows.value.filter(({ entry }) => entry.location === 'carried'
  && (!entry.container || !holderOf(entry) || holderOf(entry)!.entry.location === 'stored')));
const stored = computed(() => rows.value.filter(({ entry }) => entry.location === 'stored'));
const equippedHolders = computed(() => rows.value.filter(({ entry, item }) => entry.location === 'equipped' && isContainer(item)));
const equippedContainers = computed(() => equippedHolders.value.filter(({ item }) => !isCarrier(item)));
/** Equipped pack animals and vehicles. */
const equippedCarriers = computed(() => equippedHolders.value.filter(({ item }) => isCarrier(item)));
const equippedRows = computed(() => rows.value.filter(({ entry }) => entry.location === 'equipped'));
const main = computed(() => equippedRows.value.find(({ entry, item }) => item.type === 'weapon' && (entry.grip === 'main' || entry.grip === 'two-handed')));
const off = computed(() => equippedRows.value.find(({ entry, item }) => item.type === 'weapon' && entry.grip === 'off'));
const armor = computed(() => equippedRows.value.find(({ item }) => item.type === 'armor'));
const shield = computed(() => equippedRows.value.find(({ item }) => item.type === 'shield'));
/** Equipped magic items and mundane gear worn on a slot, in slot order. */
const worn = computed(() => equippedRows.value.flatMap(({ entry, item }) => {
  const slot: WornSlot | undefined = item.type === 'wondrous' ? item.slot : entry.worn;
  return slot ? [{ entry, item, slot }] : [];
}).sort((left, right) => wornSlots.indexOf(left.slot) - wornSlots.indexOf(right.slot)));
const plain = (name: string) => name.replace(/ \(empty\)$/, '');

const gripLabels = { main: 'Main hand', off: 'Off hand', 'two-handed': 'Two hands' } as const;
const gripsFor = (item: Item) => item.type === 'weapon' ? allowedGrips(item) : [];
const canEquip = (item: Item) => item.type === 'armor' || item.type === 'shield' || item.type === 'wondrous' || isContainer(item);
const quantityFor = (entry: InventoryEntry) => Math.min(entry.quantity, Math.max(1, Math.floor(actionQuantities[entry.key] ?? entry.quantity)));
const capacityText = (item: Item) => {
  if (!isContainer(item)) return '';
  return [item.container.volume, item.container.pounds ? `up to ${item.container.pounds} lb` : ''].filter(Boolean).join(' · ');
};
const contentSummary = (key: string, item: Item) => {
  const inside = contentsOf(key);
  const pounds = Math.round(inside.reduce((sum, { entry }) => sum + state.entryWeight(entry), 0) * 100) / 100;
  return [`${inside.reduce((sum, { entry }) => sum + entry.quantity, 0)} ${inside.length === 1 && inside[0].entry.quantity === 1 ? 'item' : 'items'}`,
    `${pounds} lb`, capacityText(item)].filter(Boolean).join(' · ');
};

/** An animal's load against its limits, or a vehicle's contents and capacity. */
function carrierSummary(key: string, item: Item) {
  const load = carrierLoad(props.catalog, inventory.value, key);
  if (!load?.limits) return contentSummary(key, item);
  return `Load ${load.weight} lb. · light up to ${load.limits.light} lb. · heavy up to ${load.limits.heavy} lb. (plus the rider)`;
}

const equipDialog = ref<InstanceType<typeof EquipDialog>>();
const equippable = (item: Item) => gripsFor(item).length > 0 || canEquip(item) || isWearable(item);
const suggestion = (entry: InventoryEntry, item: Item) =>
  inventory.value ? suggestedLocation(entry, item, inventory.value, props.catalog) : undefined;
const swapFor = (entry: InventoryEntry, location?: EquipLocation) =>
  location && inventory.value ? swapTarget(location, inventory.value, props.catalog, entry.key) : undefined;
function placeName(location: EquipLocation) {
  if (location.kind === 'grip') return gripLabels[location.grip];
  if (location.kind === 'slot' || location.kind === 'wear') return wornLabels[location.slot];
  return location.kind;
}
/** Equips or wears at a location and says what happened; a swap can be undone from the notice. */
function equipAtLocation(key: string, location: EquipLocation) {
  const previous = inventory.value;
  const entry = previous?.entries.find((candidate) => candidate.key === key);
  if (!previous || !entry) return;
  const swapped = swapTarget(location, previous, props.catalog, key);
  const name = customName(props.catalog, entry);
  const outcome = equipAt(previous, props.catalog, key, location);
  if (!state.commit(outcome)) return;
  if (swapped) {
    flash(`Swapped ${swapped} for ${name}`, { label: 'Undo', run: () => { state.commit({ ok: true, inventory: previous }); } });
  } else if (location.kind === 'grip') flash(`Wielding ${name} in ${placeName(location)}`);
  else if (location.kind === 'wear' || location.kind === 'slot') flash(`Wearing ${name} on ${placeName(location)}`);
  else flash(`Equipped ${name}`);
}
function equipHere(entry: InventoryEntry, item: Item) {
  const location = suggestion(entry, item);
  if (location) equipAtLocation(entry.key, location);
  else equipDialog.value?.open(entry, item);
}
function relocate(entry: InventoryEntry, location: 'carried' | 'stored') {
  if (inventory.value) state.commit(location === 'carried' ? unequip(inventory.value, entry.key) : setLocation(inventory.value, entry.key, location));
}
function onPutIn(entry: InventoryEntry, event: Event) {
  const select = event.target as HTMLSelectElement;
  const target = select.value;
  select.value = '';
  if (target && inventory.value) state.commit(putIn(inventory.value, props.catalog, entry.key, target));
}
const starter = computed(() => gunsmithStarter(props.catalog, props.choices, props.result.progression));
const restoring = computed(() => gunsmithUpgradeKey(props.choices.crafting));
function claimStarter() {
  state.commitWithUndo(claimGunsmithStarter(props.catalog, props.choices, props.result.progression, ids()));
}
function remove(kind: 'sell' | 'discard', entry: InventoryEntry, scrapGp?: number) {
  if (!inventory.value) return;
  const action = kind === 'sell' ? sell : discard;
  state.commitWithUndo(action(inventory.value, props.catalog, entry.key, quantityFor(entry), ids(), { scrapGp, crafting: props.choices.crafting }));
}
/** The Set uses… form: which entry, and the numbers typed so far. */
const settingUses = ref<{ key: string; left: number | string; total: number | string }>();
const usesError = ref('');
const panel = ref<'carried' | 'equipped' | 'stored' | 'log'>('carried');
const usesName = computed(() => {
  const entry = inventory.value?.entries.find(({ key }) => key === settingUses.value?.key);
  return entry ? customName(props.catalog, entry) : '';
});
function openUses(entry: InventoryEntry, event?: Event) {
  (event?.target as HTMLElement | undefined)?.closest('details')?.removeAttribute('open');
  usesError.value = '';
  settingUses.value = { key: entry.key, left: entry.usesLeft ?? 0, total: entry.usesTotal ?? 1 };
}
function saveUses() {
  const form = settingUses.value;
  if (!form || !inventory.value) return;
  const outcome = setUses(inventory.value, form.key, Number(form.left), Number(form.total));
  if (!outcome.ok) {
    usesError.value = outcome.message;
    return;
  }
  settingUses.value = undefined;
  state.commit(outcome, 'Uses saved');
}
const isFirearm = (item: Item) => item.type === 'weapon' && Boolean(item.firearm);
function toggleBroken(entry: InventoryEntry, event?: Event) {
  (event?.target as HTMLElement | undefined)?.closest('details')?.removeAttribute('open');
  if (!inventory.value) return;
  const broken = !entry.broken;
  state.commit(setBroken(inventory.value, props.catalog, entry.key, broken, ids()), `${state.displayName(entry)} is ${broken ? 'broken' : 'repaired'}`);
}
const usesText = (entry: InventoryEntry) => entry.usesTotal === undefined ? '' : ` · ${entry.usesLeft}/${entry.usesTotal} uses`;
function out(entry: InventoryEntry) {
  if (inventory.value) state.commit(takeOut(inventory.value, entry.key));
}
// Poisons
const hasFeat = (id: string) => props.result.progression.ownedFeatIds.has(id);
const now = () => new Date().toISOString();
const poisonNotes = (entry: InventoryEntry, item: Item) => [
  ...(isPoison(item) ? [poisonLine(item, poisonDc(props.catalog, entry))] : []),
  ...(entry.harvested ? [harvestNote(props.catalog, entry, now())!] : []),
  ...(entry.poisoned ? [poisonedText(props.catalog, entry)!] : []),
];
/** The Preserve form: which harvested dose, and the Craft (alchemy) total typed so far. */
const preserving = ref<{ key: string; total: number | string }>();
const preserveError = ref('');
const preservingEntry = computed(() => inventory.value?.entries.find(({ key }) => key === preserving.value?.key));
function openPreserve(entry: InventoryEntry) {
  preserveError.value = '';
  preserving.value = { key: entry.key, total: '' };
}
function savePreserve() {
  const form = preserving.value;
  const entry = preservingEntry.value;
  if (!form || !entry || !inventory.value) return;
  const outcome = preservePoison(inventory.value, props.catalog, form.key, Number(form.total), hasFeat('natural-poison-harvester'), now());
  if (!outcome.ok) {
    preserveError.value = outcome.message;
    return;
  }
  preserving.value = undefined;
  state.commit(outcome, `Preserved ${state.displayName(entry)}`);
}
function openCustomizer(entry: InventoryEntry, item: Item) {
  customizing.value = entry;
  customizer.value?.open({ item, size: entry.size, strengthRating: entry.strengthRating, quantity: entry.quantity, entry });
}
function applyCustom(_mode: 'buy' | 'upgrade', custom: Customization, loot?: boolean) {
  const target = customizing.value;
  if (!target || !inventory.value) return;
  const outcome = customize(inventory.value, props.catalog, target.key, custom, { free: looting.value || Boolean(loot), crafting: props.choices.crafting }, ids());
  state.commitWithUndo(outcome);
}
</script>

<template>
  <div class="editor-heading">
    <div><h1 id="character-view-heading" tabindex="-1">Inventory</h1></div>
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

  <section v-if="starter" class="form-section equipment-block" aria-labelledby="gunsmith-award-heading">
    <h2 id="gunsmith-award-heading">Gunsmith</h2>
    <p class="section-note">Your starting {{ starter.name.toLowerCase() }} works normally for you. Anyone else treats it as broken.</p>
    <button type="button" class="button button-primary" @click="claimStarter">Claim battered firearm</button>
  </section>

  <div v-if="inventory && !needsStartingGold" class="view-switch panel-switch">
    <div class="seg" role="group" aria-label="Inventory panel">
      <button type="button" :aria-pressed="panel === 'carried'" @click="panel = 'carried'">Carried</button>
      <button type="button" :aria-pressed="panel === 'equipped'" @click="panel = 'equipped'">Equipped</button>
      <button type="button" :aria-pressed="panel === 'stored'" @click="panel = 'stored'">Stored</button>
      <button type="button" :aria-pressed="panel === 'log'" @click="panel = 'log'">Log</button>
    </div>
  </div>
  <div v-if="inventory && !needsStartingGold" class="equipment-columns" :class="`panels-${panel}`">
    <div class="equipment-main">
      <section v-if="settingUses" class="form-section equipment-block" aria-labelledby="uses-heading">
        <h2 id="uses-heading">Set uses for {{ usesName }}</h2>
        <form class="uses-form" @submit.prevent="saveUses">
          <div class="field"><label for="uses-left">Uses left</label>
            <input id="uses-left" v-model="settingUses.left" type="number" min="0" step="1" inputmode="numeric" /></div>
          <div class="field"><label for="uses-total">Total</label>
            <input id="uses-total" v-model="settingUses.total" type="number" min="1" max="100" step="1" inputmode="numeric" /></div>
          <button type="submit" class="button button-primary">Save</button>
          <button type="button" class="button button-secondary" @click="settingUses = undefined">Cancel</button>
          <p v-if="usesError" class="error" role="alert">{{ usesError }}</p>
        </form>
      </section>

      <section v-if="unavailable.length" class="form-section equipment-block" aria-labelledby="unavailable-heading">
        <h2 id="unavailable-heading">Not available</h2>
        <p class="section-note">These items no longer count for {{ characterName }}. Remove them, or turn their source back on from the Sources page.</p>
        <ul class="equipment-list">
          <li v-for="{ entry, name, source } in unavailable" :key="entry.key" class="inventory-row">
            <div class="equipment-name">
              <strong>{{ name }}</strong>
              <span class="section-note">{{ source ? `From ${source} (turned off)` : 'No longer in its homebrew source' }}</span>
            </div>
            <button type="button" class="button button-secondary" :disabled="restoring === entry.key" @click="state.removeUnavailable(entry.key, name)">Remove</button>
          </li>
        </ul>
      </section>

      <section v-if="preserving && preservingEntry" class="form-section equipment-block" aria-labelledby="preserve-heading">
        <h2 id="preserve-heading">Preserve {{ state.displayName(preservingEntry) }}</h2>
        <form class="uses-form" @submit.prevent="savePreserve">
          <div class="field"><label for="preserve-total">Craft (alchemy) total</label>
            <input id="preserve-total" v-model="preserving.total" type="number" step="1" inputmode="numeric" /></div>
          <button type="submit" class="button button-primary">Preserve</button>
          <button type="button" class="button button-secondary" @click="preserving = undefined">Cancel</button>
          <p class="section-note">DC {{ poisonDc(catalog, preservingEntry) }}.<template v-if="hasFeat('natural-poison-harvester')"> +2 from Natural Poison Harvester (add it to your total).</template></p>
          <p v-if="preserveError" class="error" role="alert">{{ preserveError }}</p>
        </form>
      </section>

      <section class="form-section equipment-block panel-carried" aria-labelledby="carried-heading">
        <div class="container-heading">
          <h2 id="carried-heading">Carried</h2>
        </div>
        <p v-if="!carried.length" class="section-note">Nothing carried.</p>
        <ul v-else class="equipment-list">
          <template v-for="{ entry, item } in carried" :key="entry.key">
            <li class="inventory-row">
              <div class="equipment-name">
                <strong>{{ state.displayName(entry) }}</strong>
                <span v-if="entry.broken" class="section-note">{{ entry.breakCause === 'misfire' ? 'Broken by misfire' : 'Broken' }}</span>
                <span v-if="entry.battered" class="section-note">Anyone else treats this firearm as broken.</span>
                <span v-if="state.notProficient(item, entry)" class="equipment-tag">Not proficient</span>
                <span class="section-note">× {{ entry.quantity }}{{ usesText(entry) }} · {{ state.entryWeight(entry) }} lb · {{ formatCoins(state.entryValue(entry)) }}</span>
                <span v-if="item.type === 'gear' && item.note" class="section-note">{{ item.note }}</span>
                <SpellbookContents v-if="item.type === 'gear' && item.spellbook" :catalog="catalog" :book="item.spellbook" />
                <span v-for="note in poisonNotes(entry, item)" :key="note" class="section-note poison-line">{{ note }}</span>
                <span v-for="note in state.activationNotes(entry)" :key="note" class="section-note">{{ note }}</span>
                <span v-for="note in state.abilityNotes(entry)" :key="note" class="section-note">{{ note }}</span>
                <span v-if="item.pick && entry.choices?.pick" class="section-note">{{ pickText(item, entry.choices.pick) }}</span>
                <span v-else-if="item.pick" class="equipment-actions">
                  <label :for="`pick-${entry.key}`" class="section-note">{{ item.pick.kind === 'skill' ? 'Skill' : 'Maneuver' }}</label>
                  <select :id="`pick-${entry.key}`" :value="pickDraft[entry.key] ?? ''" @change="pickDraft[entry.key] = ($event.target as HTMLSelectElement).value">
                    <option value="">Choose…</option>
                    <option v-for="option in pickOptions(item)" :key="option.id" :value="option.id">{{ option.name }}</option>
                  </select>
                  <button type="button" class="button button-secondary" :disabled="!pickDraft[entry.key]" @click="savePick(entry)">Save</button>
                </span>
              </div>
              <div class="equipment-actions">
                <button v-if="entry.harvested && !spoiled(entry, now())" type="button" class="button button-secondary" @click="openPreserve(entry)">Preserve</button>
                <button v-if="isHoldableGear(item)" type="button" class="button button-secondary"
                  @click="inventory && state.commit(equipAt(inventory, catalog, entry.key, { kind: 'hold' }))">Hold</button>
                <EquipButton v-if="equippable(item)" :name="state.displayName(entry)" :location="suggestion(entry, item)"
                  :swap="swapFor(entry, suggestion(entry, item))" @equip="equipHere(entry, item)"
                  @elsewhere="equipDialog?.open(entry, item, $event)" />
                <template v-if="equippedHolders.length && !isContainer(item)">
                  <label :for="`put-${entry.key}`" class="visually-hidden">Put in</label>
                  <select :id="`put-${entry.key}`" class="row-select" @change="onPutIn(entry, $event)">
                    <option value="">Put in…</option>
                    <option v-for="holder in equippedHolders" :key="holder.entry.key" :value="holder.entry.key">{{ plain(holder.item.name) }}</option>
                  </select>
                </template>
                <button type="button" class="button button-secondary" @click="relocate(entry, 'stored')">Store</button>
                <details class="row-menu">
                  <summary :aria-label="`More actions for ${state.displayName(entry)}`"><FontAwesomeIcon :icon="icons.ellipsis" /></summary>
                  <div class="row-menu-panel">
                    <button v-if="isCustomizable(item)" type="button" class="button button-secondary" :disabled="restoring === entry.key" @click="openCustomizer(entry, item)">Customize</button>
                    <button v-if="isFirearm(item)" type="button" class="button button-secondary" @click="toggleBroken(entry, $event)">{{ entry.broken ? 'Mark repaired' : 'Mark broken' }}</button>
                    <button v-if="entry.usesTotal !== undefined" type="button" class="button button-secondary" @click="openUses(entry, $event)">Set uses…</button>
                    <template v-if="entry.quantity > 1">
                      <label :for="`qty-${entry.key}`" class="visually-hidden">Quantity to sell or discard</label>
                      <input :id="`qty-${entry.key}`" v-model.number="actionQuantities[entry.key]" type="number" min="1" :max="entry.quantity" step="1"
                        :placeholder="String(entry.quantity)" class="equipment-quantity" />
                    </template>
                    <ScrapSale v-if="entry.battered" :name="state.displayName(entry)" :disabled="restoring === entry.key" @sell="(gp) => remove('sell', entry, gp)" />
                    <button v-else-if="!item.lootOnly" type="button" class="button button-secondary" @click="remove('sell', entry)">Sell</button>
                    <button type="button" class="button button-secondary" :disabled="restoring === entry.key" @click="remove('discard', entry)">Discard</button>
                  </div>
                </details>
              </div>
            </li>
            <li v-for="inside in contentsOf(entry.key)" :key="inside.entry.key" class="inventory-row nested-row">
              <div class="equipment-name">
                <strong>{{ state.displayName(inside.entry) }}</strong>
                <span v-if="state.notProficient(inside.item, inside.entry)" class="equipment-tag">Not proficient</span>
                <span class="section-note">× {{ inside.entry.quantity }} · in {{ plain(item.name) }}</span>
                <SpellbookContents v-if="inside.item.type === 'gear' && inside.item.spellbook" :catalog="catalog" :book="inside.item.spellbook" />
              </div>
              <button type="button" class="button button-secondary" @click="out(inside.entry)">Take out</button>
            </li>
          </template>
        </ul>
        <p class="section-note equipment-load">Load: {{ state.loadText.value }}</p>
      </section>

      <section class="form-section equipment-block panel-stored" aria-labelledby="stored-heading">
        <h2 id="stored-heading">Stored</h2>
        <p class="section-note">Left at home, in camp or with a mount. Stored items don't count toward your load, and you can't use them in an encounter: their bonuses don't apply until you carry them again.</p>
        <p v-if="!stored.length" class="section-note">Nothing stored.</p>
        <ul v-else class="equipment-list">
          <li v-for="{ entry, item } in stored" :key="entry.key" class="inventory-row">
            <div class="equipment-name">
              <strong>{{ state.displayName(entry) }}</strong>
              <span v-if="entry.broken" class="section-note">Broken</span>
              <span v-if="state.notProficient(item, entry)" class="equipment-tag">Not proficient</span>
              <span class="section-note">× {{ entry.quantity }}{{ usesText(entry) }} · {{ formatCoins(state.entryValue(entry)) }}</span>
              <span v-if="item.type === 'gear' && item.note" class="section-note">{{ item.note }}</span>
              <SpellbookContents v-if="item.type === 'gear' && item.spellbook" :catalog="catalog" :book="item.spellbook" />
              <span v-for="note in poisonNotes(entry, item)" :key="note" class="section-note poison-line">{{ note }}</span>
              <span v-for="note in state.activationNotes(entry)" :key="note" class="section-note">{{ note }}</span>
            </div>
            <div class="equipment-actions">
              <button v-if="isFirearm(item)" type="button" class="button button-secondary" @click="toggleBroken(entry)">{{ entry.broken ? 'Mark repaired' : 'Mark broken' }}</button>
              <button v-if="entry.usesTotal !== undefined" type="button" class="button button-secondary" @click="openUses(entry)">Set uses…</button>
              <button v-if="entry.harvested && !spoiled(entry, now())" type="button" class="button button-secondary" @click="openPreserve(entry)">Preserve</button>
              <button type="button" class="button button-secondary" @click="relocate(entry, 'carried')">Carry</button>
              <ScrapSale v-if="entry.battered" :name="state.displayName(entry)" :disabled="restoring === entry.key" @sell="(gp) => remove('sell', entry, gp)" />
              <button v-else-if="!item.lootOnly" type="button" class="button button-secondary" @click="remove('sell', entry)">Sell</button>
              <button type="button" class="button button-secondary" :disabled="restoring === entry.key" @click="remove('discard', entry)">Discard</button>
            </div>
          </li>
        </ul>
      </section>

      <section class="form-section equipment-block panel-log" aria-labelledby="log-heading">
        <h2 id="log-heading">Transaction log</h2>
        <p v-if="!log.length" class="section-note">No transactions yet.</p>
        <ol v-else class="equipment-list log-list">
          <li v-for="entry in log" :key="entry.id" :class="{ undone: entry.undone }">
            <span class="equipment-name"><span class="section-note">{{ state.when(entry.at) }}</span> {{ entry.label }}
              <span v-if="entry.undone" class="equipment-tag">Undone</span>
              <span v-else-if="entry.tableEffect" class="section-note"> Undo is available immediately in At the table.</span></span>
            <span class="log-amount">{{ state.amount(entry.cp) }}</span>
            <button v-if="!entry.tableEffect && entry.id === state.undoable.value" type="button" class="button button-secondary" @click="state.undo">Undo</button>
          </li>
        </ol>
      </section>
    </div>

    <aside class="equipment-side panel-equipped" aria-label="Equipped gear">
      <section class="form-section equipment-block" aria-labelledby="equipped-heading">
        <h2 id="equipped-heading">Equipped</h2>
        <h3 class="group-heading">Hands</h3>
        <ul class="equipped-list">
          <li><span class="slot-label">Main hand</span>
            <template v-if="main">
              <span class="equipment-name"><strong>{{ state.displayName(main.entry) }}</strong><span v-if="main.entry.broken" class="section-note">Broken</span><span v-if="main.entry.grip === 'two-handed'" class="section-note">Both hands</span><span v-if="state.notProficient(main.item, main.entry)" class="equipment-tag">Not proficient</span></span>
              <button type="button" class="button-icon-only" :aria-label="`Unequip ${state.displayName(main.entry)}`" title="Unequip" @click="relocate(main.entry, 'carried')"><FontAwesomeIcon :icon="icons.unequip" /></button>
            </template>
            <em v-else class="empty">Empty</em></li>
          <li><span class="slot-label">Off hand</span>
            <template v-if="main?.entry.grip === 'two-handed'"><em class="empty">Both hands</em></template>
            <template v-else-if="off">
              <span class="equipment-name"><strong>{{ state.displayName(off.entry) }}</strong><span v-if="off.entry.broken" class="section-note">Broken</span><span v-if="state.notProficient(off.item, off.entry)" class="equipment-tag">Not proficient</span></span>
              <button type="button" class="button-icon-only" :aria-label="`Unequip ${state.displayName(off.entry)}`" title="Unequip" @click="relocate(off.entry, 'carried')"><FontAwesomeIcon :icon="icons.unequip" /></button>
            </template>
            <em v-else class="empty">Empty</em></li>
        </ul>
        <h3 class="group-heading">Body</h3>
        <ul class="equipped-list">
          <li><span class="slot-label">Armor</span>
            <template v-if="armor">
              <span class="equipment-name"><strong>{{ state.displayName(armor.entry) }}</strong><span v-if="state.notProficient(armor.item)" class="equipment-tag">Not proficient</span></span>
              <button type="button" class="button-icon-only" :aria-label="`Unequip ${state.displayName(armor.entry)}`" title="Unequip" @click="relocate(armor.entry, 'carried')"><FontAwesomeIcon :icon="icons.unequip" /></button>
            </template>
            <em v-else class="empty">Empty</em></li>
          <li><span class="slot-label">Shield</span>
            <template v-if="shield">
              <span class="equipment-name"><strong>{{ state.displayName(shield.entry) }}</strong><span v-if="state.notProficient(shield.item)" class="equipment-tag">Not proficient</span></span>
              <button type="button" class="button-icon-only" :aria-label="`Unequip ${state.displayName(shield.entry)}`" title="Unequip" @click="relocate(shield.entry, 'carried')"><FontAwesomeIcon :icon="icons.unequip" /></button>
            </template>
            <em v-else class="empty">Empty</em></li>
        </ul>
        <template v-if="worn.length">
          <h3 class="group-heading">Worn</h3>
          <ul class="equipped-list">
            <li v-for="{ entry, item, slot } in worn" :key="entry.key">
              <span class="slot-label">{{ wornLabels[slot] }}</span>
              <span class="equipment-name"><strong>{{ state.displayName(entry) }}</strong>
                <span v-if="item.note && (item.type === 'wondrous' || item.type === 'gear')" class="section-note">{{ item.note }}</span></span>
              <button type="button" class="button-icon-only" :aria-label="`Unequip ${state.displayName(entry)}`" title="Unequip" @click="relocate(entry, 'carried')"><FontAwesomeIcon :icon="icons.unequip" /></button>
            </li>
          </ul>
        </template>
        <section v-for="{ entry, item } in equippedContainers" :key="entry.key" class="container-group" :aria-label="plain(item.name)">
          <div class="container-heading">
            <h3 class="group-heading">{{ plain(item.name) }}</h3>
            <button type="button" class="button-icon-only" :aria-label="`Unequip ${state.displayName(entry)}`" title="Unequip" @click="relocate(entry, 'carried')"><FontAwesomeIcon :icon="icons.unequip" /></button>
          </div>
          <p class="section-note">{{ contentSummary(entry.key, item) }}</p>
          <ul v-if="contentsOf(entry.key).length" class="equipped-list">
            <li v-for="inside in contentsOf(entry.key)" :key="inside.entry.key">
              <span class="equipment-name"><strong>{{ state.displayName(inside.entry) }}</strong>
                <span v-if="state.notProficient(inside.item, inside.entry)" class="equipment-tag">Not proficient</span>
                <span class="section-note">× {{ inside.entry.quantity }}</span>
                <span v-if="inside.item.type === 'gear' && inside.item.note" class="section-note">{{ inside.item.note }}</span>
                <SpellbookContents v-if="inside.item.type === 'gear' && inside.item.spellbook" :catalog="catalog" :book="inside.item.spellbook" />
                <span v-for="note in poisonNotes(inside.entry, inside.item)" :key="note" class="section-note poison-line">{{ note }}</span></span>
              <button type="button" class="button button-secondary" @click="out(inside.entry)">Take out</button>
            </li>
          </ul>
        </section>
        <template v-if="equippedCarriers.length">
          <h3 class="group-heading">Animals and vehicles</h3>
          <section v-for="{ entry, item } in equippedCarriers" :key="entry.key" class="container-group carrier-group" :aria-label="item.name">
            <div class="container-heading">
              <h4 class="carrier-heading">{{ state.displayName(entry) }}</h4>
              <button type="button" class="button-icon-only" :aria-label="`Unequip ${state.displayName(entry)}`" title="Unequip" @click="relocate(entry, 'carried')"><FontAwesomeIcon :icon="icons.unequip" /></button>
            </div>
            <p class="section-note carrier-load">{{ carrierSummary(entry.key, item) }}</p>
            <ul v-if="contentsOf(entry.key).length" class="equipped-list">
              <li v-for="inside in contentsOf(entry.key)" :key="inside.entry.key">
                <span class="equipment-name"><strong>{{ state.displayName(inside.entry) }}</strong>
                  <span class="section-note">× {{ inside.entry.quantity }} · {{ state.entryWeight(inside.entry) }} lb</span></span>
                <button type="button" class="button button-secondary" @click="out(inside.entry)">Take out</button>
              </li>
            </ul>
          </section>
        </template>
        <p class="section-note equipment-load">Load: {{ state.loadText.value }}</p>
      </section>
    </aside>
  </div>
  <EquipDialog v-if="inventory" ref="equipDialog" :catalog="catalog" :inventory="inventory" @confirm="equipAtLocation" />
  <ItemCustomizer ref="customizer" :catalog="catalog" :balance="balance" :looting="looting" :debt="debt" @submit="applyCustom" />
</template>
