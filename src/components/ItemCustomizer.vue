<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { weaponGroupNames, type Catalog, type Item, type ItemAbility, type WeaponGroup } from '../catalog/types';
import type { InventoryEntry } from '../engine/character';
import { formatCoins } from '../engine/coins';
import {
  applicableAbilities, applicableMaterials, applicableModifications, creatureTypes, customName, customPrice, elementTypes, energyTypes, entryWeight,
  isDouble, isMasterwork, materialOf, modificationChoices, modificationOf, normalizeCustom, validateCustomization, type Customization,
} from '../engine/customization';
import { fuzzyFilter, highlightParts } from '../engine/fuzzy';

const props = defineProps<{ catalog: Catalog; balance: number; looting: boolean; debt?: boolean }>();
const emit = defineEmits<{ submit: [mode: 'buy' | 'upgrade', custom: Customization, loot?: boolean] }>();

type Mode = 'buy' | 'upgrade';
const dialog = ref<HTMLDialogElement>();
const mode = ref<Mode>('buy');
const item = ref<Item>();
const base = reactive({ size: 'medium' as 'small' | 'medium', strengthRating: undefined as number | undefined, quantity: 1, owned: 0 });

interface EndState { enhancement: number; abilities: string[] }
const first = reactive<EndState>({ enhancement: 0, abilities: [] });
const second = reactive<EndState>({ enhancement: 0, abilities: [] });
const masterwork = ref(false);
const material = ref('');
const strengthened = ref(false);
const spikes = ref(false);
const throwing = ref(false);
const amentum = ref(false);
const barding = ref<'' | 'medium' | 'large'>('');
const modification = ref('');
const modificationChoice = ref('');
const kilt = ref(false);
const choices = reactive<Record<string, string>>({});
const abilitySearch = ref('');

function fill(state: EndState, source?: { enhancement?: number; abilities?: string[] }) {
  state.enhancement = source?.enhancement ?? 0;
  state.abilities = [...(source?.abilities ?? [])];
}

/** Opens the editor for a shop item (`entry` omitted) or an owned entry. */
function open(target: { item: Item; size: 'small' | 'medium'; strengthRating?: number; quantity?: number; entry?: InventoryEntry }) {
  item.value = target.item;
  mode.value = target.entry ? 'upgrade' : 'buy';
  base.size = target.size;
  base.strengthRating = target.strengthRating;
  base.quantity = Math.max(1, target.quantity ?? 1);
  const entry = target.entry;
  base.owned = entry ? customPrice(props.catalog, entry) : 0;
  fill(first, entry);
  fill(second, entry?.second);
  masterwork.value = Boolean(entry?.masterwork);
  material.value = entry?.material ?? '';
  strengthened.value = Boolean(entry?.strengthened && materialOf(props.catalog, entry.material)?.strengthened);
  spikes.value = Boolean(entry?.spikes);
  throwing.value = Boolean(entry?.throwing);
  amentum.value = Boolean(entry?.amentum);
  barding.value = entry?.barding ?? '';
  modification.value = entry?.modification ?? '';
  modificationChoice.value = entry?.modificationChoice ?? '';
  kilt.value = Boolean(entry?.kilt);
  abilitySearch.value = '';
  for (const key of Object.keys(choices)) delete choices[key];
  Object.assign(choices, entry?.choices ?? {});
  dialog.value?.showModal();
}
defineExpose({ open });

const materials = computed(() => item.value ? applicableMaterials(props.catalog, item.value) : []);
const selectedMaterial = computed(() => materialOf(props.catalog, material.value));
watch(selectedMaterial, (selected) => {
  if (!selected?.strengthened) strengthened.value = false;
});
const abilities = computed(() => item.value ? applicableAbilities(props.catalog, item.value) : []);
const abilityMatches = computed(() => new Map(fuzzyFilter(abilities.value, abilitySearch.value.trim(), (ability) => ability.name)
  .map(({ item, match }) => [item.id, highlightParts(item.name, match.indices)] as const)));
/** Abilities that match the search, plus any already checked on this end. */
const visibleAbilities = (end: EndState) => abilities.value.filter((ability) => abilityMatches.value.has(ability.id) || end.abilities.includes(ability.id))
  .map((ability) => ({ ability, parts: abilityMatches.value.get(ability.id) ?? [{ text: ability.name, mark: false }] }));
const unavailableAbilities = (end: EndState) => end.abilities.filter((id) => !abilities.value.some((ability) => ability.id === id));
const double = computed(() => isDouble(item.value));
const canSpike = computed(() => (item.value?.type === 'armor' && !item.value.builtInSpikes)
  || (item.value?.type === 'shield' && item.value.id !== 'tower-shield' && item.value.id !== 'buckler' && !item.value.bash?.weapon));
const modifications = computed(() => item.value ? applicableModifications(props.catalog, item.value) : []);
const selectedModification = computed(() => modificationOf(props.catalog, modification.value || undefined));
const choiceOptions = computed(() => modificationChoices(selectedModification.value, item.value));
watch(selectedModification, (selected, previous) => {
  if (previous && selected?.id !== previous.id) modificationChoice.value = '';
});
const choiceText = (value: string) => selectedModification.value?.choice === 'group' ? weaponGroupNames[value as WeaponGroup] : value[0]!.toUpperCase() + value.slice(1);
const canKilt = computed(() => item.value?.type === 'armor' && item.value.category !== 'heavy' && item.value.id !== 'armored-kilt');
const canThrow = computed(() => item.value?.type === 'shield' && Boolean(item.value.bash));
const canWind = computed(() => item.value?.id === 'javelin');
const canBard = computed(() => item.value?.type === 'armor');
const ammunition = computed(() => item.value?.type === 'ammunition');

const custom = computed<Customization>(() => normalizeCustom(props.catalog, {
  masterwork: masterwork.value, material: material.value || undefined, strengthened: strengthened.value,
  enhancement: first.enhancement, abilities: first.abilities, choices,
  second: double.value ? { enhancement: second.enhancement, abilities: second.abilities } : undefined, spikes: spikes.value,
  throwing: canThrow.value && throwing.value, amentum: canWind.value && amentum.value,
  barding: canBard.value && barding.value ? barding.value : undefined,
  modification: modification.value || undefined, modificationChoice: modificationChoice.value || undefined,
  kilt: canKilt.value && kilt.value,
}));
const entryLike = computed(() => ({ itemId: item.value?.id ?? '', size: base.size, strengthRating: base.strengthRating, ...custom.value }));
const problem = computed(() => item.value ? validateCustomization(props.catalog, entryLike.value) : undefined);
const forced = computed(() => isMasterwork(props.catalog, { ...custom.value, masterwork: false }));
const name = computed(() => item.value ? customName(props.catalog, entryLike.value) : '');
const unitPrice = computed(() => item.value ? customPrice(props.catalog, entryLike.value) : 0);
const weight = computed(() => item.value ? entryWeight(props.catalog, entryLike.value) : 0);
const unitCost = computed(() => mode.value === 'buy' ? unitPrice.value : Math.max(0, unitPrice.value - base.owned));
const cost = computed(() => props.looting ? 0 : unitCost.value * base.quantity);
const afford = computed(() => cost.value <= props.balance || Boolean(props.debt));
const priceText = (ability: { price: { bonus: number } | { gp: number } }) =>
  'bonus' in ability.price ? `+${ability.price.bonus} bonus` : formatCoins(ability.price.gp * 100);

const buttonLabel = computed(() => {
  if (mode.value === 'buy') return props.looting ? 'Loot' : `Buy for ${formatCoins(cost.value)}`;
  if (props.looting) return 'Upgrade as loot';
  return cost.value === 0 ? 'Save' : `Upgrade for ${formatCoins(cost.value)}`;
});

function toggle(state: EndState, id: string, on: boolean) {
  state.abilities = on ? [...state.abilities, id] : state.abilities.filter((other) => other !== id);
  if (!on && !first.abilities.includes(id) && !second.abilities.includes(id)) delete choices[id];
}
function removeUnavailable(end: EndState) {
  for (const id of unavailableAbilities(end)) toggle(end, id, false);
}
const choiceValues = (kind: NonNullable<ItemAbility['choice']>) =>
  kind === 'creature-type' ? creatureTypes : kind === 'element' ? elementTypes : energyTypes;

function submit(loot = false) {
  if (problem.value || (!loot && !afford.value)) return;
  emit('submit', mode.value, custom.value, loot || undefined);
  dialog.value?.close();
}
</script>

<template>
  <dialog ref="dialog" class="customizer-dialog" aria-labelledby="customizer-heading">
    <form v-if="item" method="dialog" @submit.prevent="submit()">
      <h2 id="customizer-heading">Customize {{ item.name }}</h2>
      <div class="customizer-fields">
        <div class="field customizer-check">
          <span class="check-spacer" aria-hidden="true">&nbsp;</span>
          <label class="check-row"><input type="checkbox" :checked="masterwork || forced" :disabled="forced"
            @change="masterwork = ($event.target as HTMLInputElement).checked" /> Masterwork</label>
          <span v-if="forced" class="section-note">Always masterwork with this enhancement or material.</span>
        </div>
        <div class="field">
          <label for="customizer-material">Material</label>
          <select id="customizer-material" v-model="material" :aria-describedby="selectedMaterial ? 'customizer-material-note' : undefined">
            <option value="">None</option>
            <option v-for="entry in materials" :key="entry.id" :value="entry.id">{{ entry.name }}</option>
          </select>
        </div>
        <div v-if="selectedMaterial?.strengthened" class="field customizer-check">
          <span class="check-spacer" aria-hidden="true">&nbsp;</span>
          <label class="check-row"><input id="customizer-strengthened" v-model="strengthened" type="checkbox" /> Magically strengthened</label>
        </div>
        <p v-if="selectedMaterial" id="customizer-material-note" class="section-note customizer-material-note"
          data-testid="customizer-material-note">{{ selectedMaterial.note }}</p>
        <div class="field">
          <label for="customizer-enhancement">{{ double ? 'Enhancement, first end' : 'Enhancement' }}</label>
          <select id="customizer-enhancement" v-model.number="first.enhancement">
            <option v-for="level in [0, 1, 2, 3, 4, 5]" :key="level" :value="level">{{ level ? `+${level}` : 'None' }}</option>
          </select>
        </div>
        <div v-if="double" class="field">
          <label for="customizer-second">Enhancement, second end</label>
          <select id="customizer-second" v-model.number="second.enhancement">
            <option v-for="level in [0, 1, 2, 3, 4, 5]" :key="level" :value="level">{{ level ? `+${level}` : 'None' }}</option>
          </select>
        </div>
        <div v-if="canSpike" class="field customizer-check">
          <span class="check-spacer" aria-hidden="true">&nbsp;</span>
          <label class="check-row"><input v-model="spikes" type="checkbox" /> {{ item.type === 'armor' ? 'Armor spikes' : 'Shield spikes' }}</label>
        </div>
        <div v-if="canBard" class="field">
          <label for="customizer-barding">Barding</label>
          <select id="customizer-barding" v-model="barding">
            <option value="">None</option>
            <option value="medium">Medium mount</option>
            <option value="large">Large mount</option>
          </select>
        </div>
        <div v-if="modifications.length" class="field">
          <label for="customizer-modification">Modification</label>
          <select id="customizer-modification" v-model="modification" :aria-describedby="selectedModification ? 'customizer-modification-note' : undefined">
            <option value="">None</option>
            <option v-for="entry in modifications" :key="entry.id" :value="entry.id">{{ entry.name }}</option>
          </select>
        </div>
        <div v-if="selectedModification?.choice" class="field">
          <label for="customizer-modification-choice">{{ selectedModification.choice === 'group' ? 'Weapon group' : 'Quality' }}</label>
          <select id="customizer-modification-choice" v-model="modificationChoice">
            <option value="">Choose…</option>
            <option v-for="value in choiceOptions" :key="value" :value="value">{{ choiceText(value) }}</option>
          </select>
        </div>
        <p v-if="selectedModification" id="customizer-modification-note" class="section-note customizer-material-note"
          data-testid="customizer-modification-note">{{ selectedModification.note }}</p>
        <div v-if="canKilt" class="field customizer-check">
          <span class="check-spacer" aria-hidden="true">&nbsp;</span>
          <label class="check-row"><input v-model="kilt" type="checkbox" /> Armored kilt</label>
        </div>
        <div v-if="canThrow" class="field customizer-check">
          <span class="check-spacer" aria-hidden="true">&nbsp;</span>
          <label class="check-row"><input v-model="throwing" type="checkbox" /> Throwing shield</label>
        </div>
        <div v-if="canWind" class="field customizer-check">
          <span class="check-spacer" aria-hidden="true">&nbsp;</span>
          <label class="check-row"><input v-model="amentum" type="checkbox" /> Amentum</label>
        </div>
      </div>

      <div v-if="abilities.length" class="field customizer-search">
        <label for="customizer-ability-search">Search special abilities</label>
        <input id="customizer-ability-search" v-model="abilitySearch" type="search" autocomplete="off" />
      </div>
      <template v-for="(end, index) in (double ? [first, second] : [first])" :key="index">
        <fieldset v-if="abilities.length || unavailableAbilities(end).length" class="customizer-abilities">
          <legend>{{ double ? (index ? 'Special abilities, second end' : 'Special abilities, first end') : 'Special abilities' }}</legend>
          <button v-if="unavailableAbilities(end).length" class="button button-secondary" type="button" @click="removeUnavailable(end)">Remove unavailable abilities</button>
          <p v-if="abilities.length && !visibleAbilities(end).length" class="section-note" role="status">No matching special abilities.</p>
          <div v-for="{ ability, parts } in visibleAbilities(end)" :key="ability.id" class="customizer-ability">
            <label :for="`ability-${index}-${ability.id}`">
              <input :id="`ability-${index}-${ability.id}`" type="checkbox" :checked="end.abilities.includes(ability.id)"
                @change="toggle(end, ability.id, ($event.target as HTMLInputElement).checked)" />
              <span><template v-for="(part, at) in parts" :key="at"><mark v-if="part.mark">{{ part.text }}</mark><template v-else>{{ part.text }}</template></template></span> <span class="section-note">({{ priceText(ability) }})</span>
            </label>
            <select v-if="ability.choice && end.abilities.includes(ability.id)" :aria-label="`${ability.name} choice`"
              :value="choices[ability.id] ?? ''" @change="choices[ability.id] = ($event.target as HTMLSelectElement).value">
              <option value="">Choose…</option>
              <option v-for="value in choiceValues(ability.choice)" :key="value" :value="value">{{ value }}</option>
            </select>
          </div>
        </fieldset>
      </template>

      <dl class="customizer-summary">
        <div><dt>Result</dt><dd data-testid="customizer-name">{{ name }}</dd></div>
        <div><dt>Price</dt><dd data-testid="customizer-price">{{ formatCoins(unitPrice) }}<template v-if="ammunition"> per piece</template></dd></div>
        <div><dt>Weight</dt><dd>{{ weight }} lb<template v-if="ammunition"> each</template></dd></div>
        <div v-if="mode === 'upgrade'"><dt>To pay</dt><dd data-testid="customizer-difference">{{ looting ? 'Free' : formatCoins(cost) }}</dd></div>
      </dl>
      <p v-if="problem" class="error" role="alert">{{ problem }}</p>
      <p v-else-if="!afford" class="error" role="alert">Costs {{ formatCoins(cost) }}; you have {{ formatCoins(balance) }}.</p>
      <div class="actions">
        <button type="button" class="button button-secondary" @click="dialog?.close()">Cancel</button>
        <button type="submit" class="button button-primary" :disabled="Boolean(problem) || !afford">{{ buttonLabel }}</button>
      </div>
      <p v-if="!problem && !afford" class="loot-note">
        <button type="button" class="link-button" @click="submit(true)">Treat as loot</button>
      </p>
    </form>
  </dialog>
</template>
