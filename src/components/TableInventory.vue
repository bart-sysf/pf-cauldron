<script setup lang="ts">
import { computed, ref } from 'vue';
import type { Item } from '../catalog/types';
import { emptySession, type InventoryEntry } from '../engine/character';
import { customName, isBasicAmmo } from '../engine/customization';
import { spellLevelFor } from '../engine/spell-progression';
import { arcaneClasses, divineClasses, spellItemBasis } from '../engine/spell-items';
import type { TableProps } from './useTable';
import { useTableConsumable } from './useTableConsumable';
import { isExtractCaster } from '../engine/extracts';
import { addAffliction } from '../engine/afflictions';
import { appliesToWeapon, applyPoison, harvestNote, hasPoisonUse, isPoison, poisonDc, poisonLine, poisonTargets, spoiled } from '../engine/poisons';
import { ids } from './useInventory';
import { useTableUndo } from './useTableUndo';
import SheetDialog from './SheetDialog.vue';

const props = defineProps<TableProps & { quick?: boolean }>();
const { error, useOne } = useTableConsumable(props);

const freeAmmo = computed(() => props.choices.house?.freeAmmo === true);
/** Basic ammunition isn't counted under the free-ammunition house rule, so it is plain gear. */
const isConsumable = (item: Item, entry: InventoryEntry) =>
  !(freeAmmo.value && isBasicAmmo(entry, item)) && (item.type === 'ammunition' || item.consumable === true);
const rows = computed(() => (props.choices.inventory?.entries ?? []).flatMap((entry) => {
  const item = props.catalog.items.find(({ id }) => id === entry.itemId);
  return item && entry.location !== 'stored' ? [{ entry, item }] : [];
}));
const consumables = computed(() => rows.value.filter(({ entry, item }) => entry.usesTotal === undefined && isConsumable(item, entry)));
const withUses = computed(() => rows.value.filter(({ entry }) => entry.usesTotal !== undefined));
const gear = computed(() => rows.value.filter(({ entry, item }) => entry.usesTotal === undefined && !isConsumable(item, entry)));

const name = (entry: InventoryEntry) => customName(props.catalog, entry);
const note = (item: Item) => item.type === 'spell-item' ? undefined : item.note;

/** Casting classes with their caster level and the spells on their list. */
const scrollNote = (entry: InventoryEntry, item: Item) => {
  if (item.type !== 'spell-item' || item.form !== 'scroll' || !entry.spellId || !entry.casterLevel) return undefined;
  const spell = props.catalog.spells.find(({ id }) => id === entry.spellId);
  if (!spell) return undefined;
  const classes = entry.spellKind === 'arcane' ? arcaneClasses : entry.spellKind === 'divine' ? divineClasses : undefined;
  const levels = props.result.progression.classHistory.filter(({ id, casting }) => !isExtractCaster(id) && casting && (!classes || classes.includes(id)) && spellLevelFor(spell, id, casting) !== undefined)
    .map(({ casting }) => casting!.casterLevel);
  if (!levels.length) return 'Not on your list: Use Magic Device';
  return entry.casterLevel > Math.max(...levels) ? `Caster level check DC ${entry.casterLevel + 1}` : undefined;
};
function alchemistNote(entry: InventoryEntry, item: Item) {
  if (!props.result.progression.ownedFeatureIds.has('alchemist-alchemy')) return undefined;
  if (item.type === 'spell-item' && item.form === 'wand' && entry.spellId
    && props.catalog.spells.some(({ id, levels }) => id === entry.spellId && levels.alchemist !== undefined)) return 'Listed Alchemist formula: eligible for spell-trigger use, regardless of extract access or book contents.';
  return undefined;
}
function wandMastery(entry: InventoryEntry, item: Item) {
  if (item.type !== 'spell-item' || item.form !== 'wand'
    || !props.result.progression.ownedFeatureIds.has('magus-arcana-wand-mastery')) return;
  const spell = props.catalog.spells.find(({ id }) => id === entry.spellId);
  const basis = spell && spellItemBasis(props.catalog, spell, 'wand');
  if (basis) return `Wand Mastery · save DC ${10 + basis.level + (props.result.currentAbilities.int.modifier ?? 0)}`;
}
const equippedLabel = (entry: InventoryEntry) => entry.location === 'equipped' ? 'Equipped' : '';

const { apply } = useTableUndo(props);
const now = () => new Date().toISOString();
const poisonUse = computed(() => hasPoisonUse(props.result.progression.ownedFeatureIds));
/** The poison dose being applied, while the weapon list is open. */
const applying = ref<InventoryEntry>();
const targets = computed(() => poisonTargets(props.choices.inventory, props.catalog));
/** After applying without poison use: the poison the player may have been exposed to. */
const exposure = ref<{ itemId: string; dc: number; name: string; dice?: string }>();
const exposureSaves = ref<number | string>('');
const diceSaves = (itemId: string) => {
  const item = props.catalog.items.find(({ id }) => id === itemId);
  return isPoison(item) && typeof item.poison.saves === 'string' ? item.poison.saves : undefined;
};
function applyTo(weaponKey: string) {
  const dose = applying.value;
  const inventory = props.choices.inventory;
  applying.value = undefined;
  if (!dose || !inventory || props.session.status === 'conflict') return;
  const outcome = applyPoison(inventory, props.catalog, dose.key, weaponKey, ids(), now());
  if (!outcome.ok) {
    error.value = outcome.message;
    return;
  }
  error.value = '';
  apply({ inventory: outcome.inventory }, outcome.inventory.log.at(-1)!.label);
  exposureSaves.value = '';
  exposure.value = poisonUse.value ? undefined
    : { itemId: dose.itemId, dc: poisonDc(props.catalog, dose), name: name(dose), dice: diceSaves(dose.itemId) };
}
function exposed() {
  const poison = exposure.value;
  if (!poison) return;
  const saves = Number(exposureSaves.value);
  if (poison.dice && (!Number.isInteger(saves) || saves < 1 || saves > 100)) {
    error.value = `Enter the number you rolled on ${poison.dice}.`;
    return;
  }
  exposure.value = undefined;
  const before = props.choices.session ?? emptySession();
  const session = addAffliction(before, props.catalog, { itemId: poison.itemId, dc: poison.dc, ...(poison.dice ? { saves } : {}) }, ids().id);
  if (session === before) {
    error.value = `${poison.name} could not be added to Afflictions.`;
    return;
  }
  error.value = '';
  apply({ session }, `${poison.name} added to Afflictions`);
}
</script>

<template>
  <section class="table-panel" aria-labelledby="table-inventory-heading">
    <h2 id="table-inventory-heading">{{ quick ? 'Quick items' : 'Inventory' }}</h2>
    <p v-if="!choices.inventory" class="section-note">No inventory yet. Start one on the Inventory page.</p>
    <p v-else-if="!rows.length" class="section-note">Nothing carried.</p>
    <p v-else-if="quick && !consumables.length && !freeAmmo" class="section-note">No consumables.</p>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <div v-if="exposure" class="poison-exposure" role="status">
      <p>Roll d%: on 1–5 you're exposed to {{ exposure.name }} (Fort DC {{ exposure.dc }}). The dose stays on the weapon.</p>
      <div v-if="exposure.dice" class="field">
        <label for="exposure-saves">Rounds of saves ({{ exposure.dice }})</label>
        <input id="exposure-saves" v-model="exposureSaves" type="number" inputmode="numeric" min="1" max="100" step="1" />
      </div>
      <div class="equipment-actions">
        <button type="button" class="button button-secondary" @click="exposed">I was exposed</button>
        <button type="button" class="button button-secondary" @click="exposure = undefined">Not exposed</button>
      </div>
    </div>
    <p v-if="result.progression.ownedFeatureIds.has('alchemist-throw-anything')" class="section-note">Other thrown splash weapons: add Intelligence modifier ({{ result.currentAbilities.int.modifier }}) to direct and splash damage. Apply Bomber’s Eye’s thrown benefits when active.</p>
    <p v-for="{ entry, item } in rows.filter(({ entry, item }) => alchemistNote(entry, item))" :key="`alchemist-${entry.key}`" class="section-note">{{ name(entry) }} · {{ alchemistNote(entry, item) }}</p>

    <template v-if="consumables.length">
      <h3 class="skill-heading">Consumables</h3>
      <ul class="inv-list">
        <li v-for="{ entry, item } in consumables" :key="entry.key">
          <span class="inv-main"><strong>{{ name(entry) }}</strong><small v-if="isPoison(item)" class="poison-line">{{ poisonLine(item, poisonDc(catalog, entry)) }}</small>
            <small v-if="note(item)">{{ note(item) }}</small><small v-if="scrollNote(entry, item)" class="inv-flag">{{ scrollNote(entry, item) }}</small>
            <small v-if="entry.harvested" :class="{ 'inv-flag': spoiled(entry, now()) }">{{ harvestNote(catalog, entry, now()) }}</small></span>
          <span class="inv-qty">×{{ entry.quantity }}</span>
          <span class="inv-actions">
            <button v-if="appliesToWeapon(item)" type="button" class="button button-secondary" :aria-label="`Apply ${name(entry)} to a weapon`"
              @click="applying = entry">Apply to weapon</button>
            <button type="button" class="button button-secondary" :aria-label="`${item.type === 'gear' && item.inherent ? 'Read' : 'Use one'} ${name(entry)}`" @click="useOne(entry.key)">{{ item.type === 'gear' && item.inherent ? 'Read' : 'Use one' }}</button>
          </span>
        </li>
      </ul>
    </template>

    <template v-if="withUses.length && !quick">
      <h3 class="skill-heading">Uses left</h3>
      <ul class="inv-list">
        <li v-for="{ entry, item } in withUses" :key="entry.key">
          <span class="inv-main"><strong>{{ name(entry) }}</strong><small v-if="note(item)">{{ note(item) }}</small>
            <small v-if="wandMastery(entry, item)" class="inv-flag">{{ wandMastery(entry, item) }}</small></span>
          <span class="inv-qty">{{ entry.usesLeft }}/{{ entry.usesTotal }}{{ item.uses?.per === 'day' ? ' today' : '' }}</span>
          <button type="button" class="button button-secondary" :disabled="(entry.usesLeft ?? 0) < 1" :aria-label="`Use one of ${name(entry)}`"
            @click="useOne(entry.key)">Use one</button>
        </li>
      </ul>
    </template>

    <template v-if="gear.length && !quick">
      <h3 class="skill-heading">Gear</h3>
      <ul class="inv-list inv-gear">
        <li v-for="{ entry, item } in gear" :key="entry.key">
          <span class="inv-main"><strong>{{ name(entry) }}</strong><small v-if="note(item)">{{ note(item) }}</small></span>
          <span class="inv-qty">{{ entry.quantity > 1 ? `×${entry.quantity}` : equippedLabel(entry) }}</span>
        </li>
      </ul>
    </template>
    <p v-if="quick && freeAmmo" class="section-note">Basic ammunition is free (house rule), so it isn't counted here.</p>
    <SheetDialog v-if="applying" :title="`Apply ${name(applying)}`" label-id="apply-poison-title" @close="applying = undefined">
      <p v-if="!targets.length" class="section-note">No weapon or ammunition to coat. Stored ones are left out.</p>
      <ul v-else class="inv-list apply-targets">
        <li v-for="target in targets" :key="target.key">
          <span class="inv-main"><strong>{{ name(target) }}</strong><small>{{ target.poisoned ? 'Already poisoned' : target.quantity > 1 ? `One of ${target.quantity}` : equippedLabel(target) || 'Carried' }}</small></span>
          <button type="button" class="button button-primary" :aria-label="`Apply to ${name(target)}`" @click="applyTo(target.key)">Apply</button>
        </li>
      </ul>
    </SheetDialog>
  </section>
</template>
