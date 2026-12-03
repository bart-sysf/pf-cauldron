<script setup lang="ts">
import { computed, ref, toRaw } from 'vue';
import { bonusTypes, homebrewByteLimit, homebrewBytes, homebrewSourceSchema, statTargets } from '../catalog/homebrew-schema';
import { abilityNames, type BonusType, type Slot, type StatTarget } from '../catalog/types';
import { effectDescription } from '../engine/choices';
import { characterHref } from '../engine/character-sections';
import { acquire } from '../engine/inventory';
import type { HomebrewEffect, HomebrewEntry, HomebrewSource } from '../engine/homebrew';
import { homebrewId } from '../engine/homebrew';
import SheetDialog from './SheetDialog.vue';
import { flash } from './useFlash';
import type { TableProps } from './useTable';
import { ids, slotNames, useInventory } from './useInventory';

const props = defineProps<TableProps & { characterId: string; sourceId?: string }>();
const locked = computed(() => props.session.status === 'conflict');
const sourcesHref = computed(() => characterHref({ mode: 'character-sources' }, props.characterId));
const shopHref = computed(() => characterHref({ mode: 'shop' }, props.characterId));
const state = useInventory(props);

const source = computed(() => props.choices.homebrew?.find(({ id }) => id === props.sourceId));
const nameDraft = ref<string>();
const nameError = ref('');

/** Saves `next` as the source, stamping the change time. Returns a message when it cannot be saved. */
function commitSource(next: HomebrewSource): string | undefined {
  const all = (props.choices.homebrew ?? []).map((entry) => entry.id === next.id ? { ...toRaw(next), updatedAt: new Date().toISOString() } : toRaw(entry));
  if (homebrewBytes(all) > homebrewByteLimit) return "This character can't hold more homebrew (max 20 sources, 100 KB).";
  props.session.choices.homebrew = structuredClone(all);
  void props.session.flush();
}
function saveName(event: Event) {
  const input = event.target as HTMLInputElement;
  const current = source.value;
  if (!current || locked.value) return;
  const value = input.value.trim();
  if (value === current.name) { nameError.value = ''; input.value = value; return; }
  if (!value || value.length > 60) {
    nameError.value = 'Use 1 to 60 characters.';
    return;
  }
  nameError.value = commitSource({ ...toRaw(current), name: value }) ?? '';
  input.value = value;
}

const stats: Record<StatTarget, string> = {
  hp: 'Hit points', initiative: 'Initiative', ac: 'AC', fort: 'Fortitude (CON)', ref: 'Reflex (DEX)', will: 'Will (WIS)', saves: 'All saves',
  attack: 'Attack', melee: 'Melee attack', ranged: 'Ranged attack', damage: 'Damage', 'melee-damage': 'Melee damage',
  cmb: 'CMB', cmd: 'CMD', speed: 'Speed',
};
const kinds: { id: HomebrewEffect['kind']; label: string }[] = [
  { id: 'stat-modifier', label: 'Bonus to a statistic' }, { id: 'skill-modifier', label: 'Bonus to a skill' },
  { id: 'ability-bonus', label: 'Bonus to an ability score' }, { id: 'extra-choice', label: 'Extra pick' },
  { id: 'class-skill', label: 'Class skill' }, { id: 'language', label: 'Language' }, { id: 'grant-feat', label: 'Bonus feat' },
  { id: 'proficiency', label: 'Proficiency' }, { id: 'defense', label: 'Defense or sense' },
];
const defenses = [
  { id: 'dr', label: 'DR' }, { id: 'resist', label: 'Resistance' }, { id: 'immunity', label: 'Immunity' },
  { id: 'sr', label: 'SR' }, { id: 'sense', label: 'Sense' }, { id: 'movement', label: 'Movement' },
] as const;
const proficiencies = [
  ['simple', 'Simple weapons'], ['martial', 'Martial weapons'], ['light-armor', 'Light armor'], ['medium-armor', 'Medium armor'],
  ['heavy-armor', 'Heavy armor'], ['shields', 'Shields'], ['tower-shields', 'Tower shields'],
] as const;

const skillTargets = computed(() => [...props.catalog.skills.map(({ id, name }) => ({ id, name })),
  { id: 'knowledge', name: 'All Knowledge' }, { id: 'all', name: 'All skills' }]);
const skillName = (id: string) => skillTargets.value.find((entry) => entry.id === id)?.name ?? id;
const known = computed(() => new Set([...props.choices.advancement.map(({ classId }) => classId), props.choices.classId]));
/** Grants this character can use: a class or the race it has, or any class. */
const grantOptions = computed(() => props.catalog.choiceGrants.filter(({ pool, owner }) => pool.kind !== 'ability-adjustments'
  && (!owner || owner.kind === 'any-class' || (owner.kind === 'race' ? owner.id === props.choices.raceId : known.value.has(owner.id))))
  .map((grant) => {
    const { owner } = grant;
    const named = owner?.kind === 'race' ? props.catalog.races.find(({ id }) => id === owner.id)
      : owner?.kind === 'class' ? props.catalog.classes.find(({ id }) => id === owner.id) : undefined;
    return { id: grant.id, label: `${grant.name}${named ? ` (${named.name})` : ''}` };
  }).sort((a, b) => a.label.localeCompare(b.label)));
const languages = computed(() => props.catalog.languages.filter(({ secret }) => !secret));
const weapons = computed(() => props.catalog.items.filter(({ type }) => type === 'weapon'));
const proficiencyName = (id: string) => proficiencies.find(([key]) => key === id)?.[1] ?? props.catalog.items.find((item) => item.id === id)?.name ?? id;

/** A saved effect that refers to something this character's catalog doesn't have. */
function missing(effect: HomebrewEffect) {
  switch (effect.kind) {
    case 'skill-modifier': return !skillTargets.value.some(({ id }) => id === effect.skill);
    case 'class-skill': return !props.catalog.skills.some(({ id }) => id === effect.skill);
    case 'extra-choice': return !props.catalog.choiceGrants.some(({ id }) => id === effect.grant);
    case 'grant-feat': return !props.catalog.feats.some(({ id }) => id === effect.id);
    case 'language': return !props.catalog.languages.some(({ id }) => id === effect.id);
    case 'proficiency': return !proficiencies.some(([id]) => id === effect.id) && !weapons.value.some(({ id }) => id === effect.id);
    default: return false;
  }
}
function describe(effect: HomebrewEffect) {
  const name = effect.kind === 'skill-modifier' || effect.kind === 'class-skill' ? skillName(effect.skill)
    : effect.kind === 'grant-feat' ? props.catalog.feats.find(({ id }) => id === effect.id)?.name
      : effect.kind === 'language' ? props.catalog.languages.find(({ id }) => id === effect.id)?.name : undefined;
  if (effect.kind === 'proficiency') return `Proficiency with ${proficiencyName(effect.id)}`;
  return effectDescription(effect, name, props.catalog);
}
function lines(entry: HomebrewEntry) {
  return entry.effects.map((effect) => ({ text: describe(effect), missing: missing(effect) }));
}
const kindText = (entry: HomebrewEntry) => entry.kind === 'item'
  ? `Item · ${entry.slot === 'none' ? 'Carried' : slotNames[entry.slot]}`
  : `Boon${entry.usesPerDay ? ` · ${entry.usesPerDay}/day` : ''}`;

interface Draft {
  id: string; isNew: boolean; kind: 'item' | 'boon'; name: string; description: string; slot: Slot | 'none';
  price: number | string; weight: number | string; uses: number | string; effects: HomebrewEffect[];
}
const draft = ref<Draft>();
const errors = ref<Record<string, string>>({});
const effectKind = ref<HomebrewEffect['kind']>('stat-modifier');

function openForm(kind: 'item' | 'boon', entry?: HomebrewEntry) {
  errors.value = {};
  effectKind.value = 'stat-modifier';
  draft.value = {
    id: entry?.id ?? homebrewId(), isNew: !entry, kind, name: entry?.name ?? '', description: entry?.description ?? '',
    slot: entry?.kind === 'item' ? entry.slot : 'none',
    price: entry?.kind === 'item' ? entry.price / 100 : 0, weight: entry?.kind === 'item' ? entry.weight : 0,
    uses: entry?.kind === 'boon' ? entry.usesPerDay ?? '' : '', effects: structuredClone(toRaw(entry?.effects ?? [])),
  };
}
function blankEffect(kind: HomebrewEffect['kind']): HomebrewEffect {
  switch (kind) {
    case 'stat-modifier': return { kind, stat: 'ac', value: 1, bonusType: 'untyped' };
    case 'skill-modifier': return { kind, skill: skillTargets.value[0]?.id ?? 'all', value: 1, bonusType: 'untyped' };
    case 'ability-bonus': return { kind, ability: 'str', value: 1, bonusType: 'enhancement' };
    case 'extra-choice': return { kind, grant: grantOptions.value[0]?.id ?? 'level-one', count: 1 };
    case 'class-skill': return { kind, skill: props.catalog.skills[0]?.id ?? 'acrobatics' };
    case 'language': return { kind, id: languages.value[0]?.id ?? 'common' };
    case 'grant-feat': return { kind, id: props.catalog.feats[0]?.id ?? 'toughness' };
    case 'proficiency': return { kind, id: 'simple' };
    case 'defense': return { kind, defense: 'dr', label: '' };
  }
}
function addEffect() {
  if (draft.value && draft.value.effects.length < 8) draft.value.effects.push(blankEffect(effectKind.value));
}
const asNumber = (value: number | string) => value === '' ? NaN : Number(value);

function toEntry(form: Draft): HomebrewEntry {
  const base = { id: form.id, name: form.name.trim(), description: form.description, effects: structuredClone(toRaw(form.effects)) };
  if (form.kind === 'boon') {
    const uses = asNumber(form.uses);
    return { ...base, kind: 'boon', ...(form.uses === '' ? {} : { usesPerDay: uses }) };
  }
  return { ...base, kind: 'item', slot: form.slot, price: Math.round(asNumber(form.price) * 100), weight: asNumber(form.weight) };
}
const fieldNames: Record<string, string> = { name: 'name', description: 'description', price: 'price', weight: 'weight', usesPerDay: 'uses' };
function save() {
  const form = draft.value;
  const current = source.value;
  if (!form || !current || locked.value) return;
  const entry = toEntry(form);
  const index = current.entries.findIndex(({ id }) => id === form.id);
  const entries = index < 0 ? [...toRaw(current).entries, entry] : toRaw(current).entries.map((other, at) => at === index ? entry : other);
  const next = { ...toRaw(current), entries };
  const parsed = homebrewSourceSchema.safeParse(next);
  if (!parsed.success) {
    const found: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const path = issue.path.slice(2).join('.');
      if (issue.path[0] !== 'entries' || issue.path[1] !== (index < 0 ? entries.length - 1 : index)) found.form ??= issue.message;
      else found[path || 'form'] ??= Number.isNaN(entry.kind === 'item' ? entry.price : 0) && path === 'price' ? 'Enter a price.' : issue.message;
    }
    errors.value = found;
    return;
  }
  const failure = commitSource(next);
  if (failure) { errors.value = { form: failure }; return; }
  draft.value = undefined;
  flash(`${form.isNew ? 'Created' : 'Saved'} ${entry.name}`);
}
const removing = ref<HomebrewEntry>();
function removeEntry() {
  const entry = removing.value;
  const current = source.value;
  removing.value = undefined;
  if (!entry || !current || locked.value) return;
  commitSource({ ...toRaw(current), entries: toRaw(current).entries.filter(({ id }) => id !== entry.id) });
  flash(`Deleted ${entry.name}`);
}
function addToInventory(entry: HomebrewEntry) {
  if (!state.inventory.value || entry.kind !== 'item' || locked.value) return;
  const outcome = acquire(state.inventory.value, props.catalog, { itemId: entry.id, quantity: 1, size: state.size.value, free: true }, ids());
  state.commit(outcome, `Added ${entry.name} to the inventory`);
}
const bonusLabel = (type: BonusType) => type === 'natural-enhancement' ? 'Natural enhancement' : type[0].toUpperCase() + type.slice(1);
</script>

<template>
  <div class="editor-heading">
    <div><h1 id="character-view-heading" tabindex="-1">Homebrew</h1></div>
  </div>
  <p v-if="!source" class="section-note" role="alert">This homebrew source doesn't exist on this character. <a :href="sourcesHref">Back to Sources</a></p>
  <div v-else class="settings-stack">
    <p><a :href="sourcesHref">← Sources</a></p>
    <section class="table-panel" aria-labelledby="homebrew-source-heading">
      <div class="panel-heading">
        <h2 id="homebrew-source-heading">Source</h2>
        <span class="section-note">{{ source.entries.length }} {{ source.entries.length === 1 ? 'entry' : 'entries' }}</span>
      </div>
      <div class="field">
        <label for="source-name">Name</label>
        <input id="source-name" type="text" maxlength="80" autocomplete="off" :value="nameDraft ?? source.name" :disabled="locked"
          @input="nameDraft = ($event.target as HTMLInputElement).value" @blur="saveName($event); nameDraft = undefined" @keydown.enter.prevent="($event.target as HTMLInputElement).blur()" />
        <p v-if="nameError" class="error" role="alert">{{ nameError }}</p>
      </div>
    </section>

    <section class="table-panel" aria-labelledby="homebrew-entries-heading">
      <div class="panel-heading">
        <h2 id="homebrew-entries-heading">Entries</h2>
      </div>
      <p v-if="!state.inventory.value && source.entries.some(({ kind }) => kind === 'item')" class="section-note prereq-note">Set starting gold in the <a :href="shopHref">Shop</a> first. Then you can add items to the inventory.</p>
      <p v-if="!source.entries.length" class="section-note">No entries yet. Add an item to wear or carry, or a boon that is always on.</p>
      <ul class="setting-list">
        <li v-for="entry in source.entries" :key="entry.id" class="setting-row homebrew-card" :data-entry="entry.id">
          <div class="setting-text">
            <strong>{{ entry.name }}</strong>
            <span class="section-note">{{ kindText(entry) }}</span>
            <span v-if="entry.description" class="section-note">{{ entry.description }}</span>
            <span v-for="(line, index) in lines(entry)" :key="index" class="section-note">
              {{ line.text }}<template v-if="line.missing"> · <em>Not available for this character</em></template>
            </span>
            <span class="source-actions">
              <button type="button" class="button button-secondary" :disabled="locked" @click="openForm(entry.kind, entry)">Edit</button>
              <button type="button" class="button button-secondary" :disabled="locked" @click="removing = entry">Delete</button>
              <button v-if="entry.kind === 'item'" type="button" class="button button-secondary" :disabled="locked || !state.inventory.value" @click="addToInventory(entry)">Add to inventory</button>
            </span>
          </div>
        </li>
      </ul>
      <div class="source-buttons">
        <button type="button" class="button button-secondary" :disabled="locked || source.entries.length >= 100" @click="openForm('item')">Add item</button>
        <button type="button" class="button button-secondary" :disabled="locked || source.entries.length >= 100" @click="openForm('boon')">Add boon</button>
      </div>
    </section>
  </div>

  <SheetDialog v-if="draft" :title="`${draft.isNew ? 'Add' : 'Edit'} ${draft.kind === 'item' ? 'item' : 'boon'}`" label-id="homebrew-entry-title" wide @close="draft = undefined">
    <form class="sheet-form homebrew-form" @submit.prevent="save">
      <div class="field">
        <label for="entry-name">Name</label>
        <input id="entry-name" v-model="draft.name" type="text" maxlength="80" autocomplete="off" data-autofocus />
        <p v-if="errors.name" class="error" role="alert">{{ errors.name }}</p>
      </div>
      <div class="field">
        <label for="entry-description">Description</label>
        <textarea id="entry-description" v-model="draft.description" rows="3" maxlength="1200"></textarea>
        <p v-if="errors.description" class="error" role="alert">{{ errors.description }}</p>
      </div>
      <template v-if="draft.kind === 'item'">
        <div class="field">
          <label for="entry-slot">Where it is worn</label>
          <select id="entry-slot" v-model="draft.slot">
            <option value="none">Not worn · works while carried</option>
            <option v-for="(label, slot) in slotNames" :key="slot" :value="slot">{{ label }}</option>
          </select>
        </div>
        <div class="field">
          <label for="entry-price">Price (gp)</label>
          <input id="entry-price" v-model="draft.price" type="number" min="0" step="0.01" inputmode="decimal" />
          <p v-if="errors.price" class="error" role="alert">{{ errors.price }}</p>
        </div>
        <div class="field">
          <label for="entry-weight">Weight (lb)</label>
          <input id="entry-weight" v-model="draft.weight" type="number" min="0" step="0.01" inputmode="decimal" />
          <p v-if="errors.weight" class="error" role="alert">{{ errors.weight }}</p>
        </div>
      </template>
      <div v-else class="field">
        <label for="entry-uses">Uses per day (blank for none)</label>
        <input id="entry-uses" v-model="draft.uses" type="number" min="1" max="20" step="1" inputmode="numeric" />
        <p v-if="errors.usesPerDay" class="error" role="alert">{{ errors.usesPerDay }}</p>
      </div>

      <fieldset class="homebrew-effects">
        <legend>Effects</legend>
        <p v-if="!draft.effects.length" class="section-note">No effects. The entry is for roleplay only.</p>
        <div v-for="(effect, index) in draft.effects" :key="index" class="homebrew-effect-row" role="group" :aria-label="`Effect ${index + 1}: ${kinds.find(({ id }) => id === effect.kind)?.label}`">
          <strong>{{ kinds.find(({ id }) => id === effect.kind)?.label }}</strong>
          <template v-if="effect.kind === 'stat-modifier'">
            <select v-model="effect.stat" aria-label="Statistic"><option v-for="stat in statTargets" :key="stat" :value="stat">{{ stats[stat] }}</option></select>
            <input v-model.number="effect.value" type="number" step="1" aria-label="Value" />
            <select v-model="effect.bonusType" aria-label="Bonus type"><option v-for="type in bonusTypes" :key="type" :value="type">{{ bonusLabel(type) }}</option></select>
            <input v-model="effect.vs" type="text" maxlength="40" placeholder="vs (optional)" aria-label="Only against (optional)" />
          </template>
          <template v-else-if="effect.kind === 'skill-modifier'">
            <select v-model="effect.skill" aria-label="Skill"><option v-for="skill in skillTargets" :key="skill.id" :value="skill.id">{{ skill.name }}</option></select>
            <input v-model.number="effect.value" type="number" step="1" aria-label="Value" />
            <select v-model="effect.bonusType" aria-label="Bonus type"><option v-for="type in bonusTypes" :key="type" :value="type">{{ bonusLabel(type) }}</option></select>
            <input v-model="effect.vs" type="text" maxlength="40" placeholder="vs (optional)" aria-label="Only against (optional)" />
          </template>
          <template v-else-if="effect.kind === 'ability-bonus'">
            <select v-model="effect.ability" aria-label="Ability"><option v-for="(label, ability) in abilityNames" :key="ability" :value="ability">{{ label }}</option></select>
            <input v-model.number="effect.value" type="number" step="1" aria-label="Value" />
            <select v-model="effect.bonusType" aria-label="Bonus type"><option v-for="type in bonusTypes" :key="type" :value="type">{{ bonusLabel(type) }}</option></select>
          </template>
          <template v-else-if="effect.kind === 'extra-choice'">
            <select v-model="effect.grant" aria-label="Choice"><option v-for="grant in grantOptions" :key="grant.id" :value="grant.id">{{ grant.label }}</option></select>
            <input v-model.number="effect.count" type="number" min="1" max="3" step="1" aria-label="Count" />
          </template>
          <template v-else-if="effect.kind === 'class-skill'">
            <select v-model="effect.skill" aria-label="Skill"><option v-for="skill in catalog.skills" :key="skill.id" :value="skill.id">{{ skill.name }}</option></select>
          </template>
          <template v-else-if="effect.kind === 'language'">
            <select v-model="effect.id" aria-label="Language"><option v-for="language in languages" :key="language.id" :value="language.id">{{ language.name }}</option></select>
          </template>
          <template v-else-if="effect.kind === 'grant-feat'">
            <select v-model="effect.id" aria-label="Feat"><option v-for="feat in catalog.feats" :key="feat.id" :value="feat.id">{{ feat.name }}</option></select>
          </template>
          <template v-else-if="effect.kind === 'proficiency'">
            <select v-model="effect.id" aria-label="Proficiency">
              <option v-for="[id, label] in proficiencies" :key="id" :value="id">{{ label }}</option>
              <option v-for="weapon in weapons" :key="weapon.id" :value="weapon.id">{{ weapon.name }}</option>
            </select>
          </template>
          <template v-else>
            <select v-model="effect.defense" aria-label="Kind"><option v-for="defense in defenses" :key="defense.id" :value="defense.id">{{ defense.label }}</option></select>
            <input v-model="effect.label" type="text" maxlength="40" placeholder="Label, for example fire" aria-label="Label" />
            <input :value="effect.value ?? ''" type="number" min="1" max="100" step="1" placeholder="Value" aria-label="Value (optional)"
              @input="effect.value = ($event.target as HTMLInputElement).value === '' ? undefined : Number(($event.target as HTMLInputElement).value)" />
          </template>
          <button type="button" class="button button-secondary" @click="draft.effects.splice(index, 1)">Remove</button>
          <p v-if="errors[`effects.${index}.value`] || errors[`effects.${index}.label`] || errors[`effects.${index}`]" class="error" role="alert">
            {{ errors[`effects.${index}.value`] ?? errors[`effects.${index}.label`] ?? errors[`effects.${index}`] }}</p>
        </div>
        <div class="effect-add">
          <label for="effect-kind">Kind of effect</label>
          <select id="effect-kind" v-model="effectKind"><option v-for="kind in kinds" :key="kind.id" :value="kind.id">{{ kind.label }}</option></select>
          <button type="button" class="button button-secondary" :disabled="draft.effects.length >= 8" @click="addEffect">Add effect</button>
        </div>
        <p v-if="errors.effects" class="error" role="alert">{{ errors.effects }}</p>
      </fieldset>
      <p v-if="errors.form" class="error" role="alert">{{ errors.form }}</p>
    </form>
    <template #footer>
      <div class="actions">
        <button type="button" class="button button-secondary" @click="draft = undefined">Cancel</button>
        <button type="button" class="button button-primary" @click="save">Save</button>
      </div>
    </template>
  </SheetDialog>

  <SheetDialog v-if="removing" :title="`Delete ${removing.name}?`" label-id="homebrew-delete-title" @close="removing = undefined">
    <div class="sheet-form"><p>Delete {{ removing.name }}? Inventory items made from it will need to be removed.</p></div>
    <template #footer>
      <div class="actions">
        <button type="button" class="button button-secondary" data-autofocus @click="removing = undefined">Cancel</button>
        <button type="button" class="button button-primary" @click="removeEntry">Delete</button>
      </div>
    </template>
  </SheetDialog>
</template>
