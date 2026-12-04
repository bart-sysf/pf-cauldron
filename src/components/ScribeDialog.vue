<script setup lang="ts">
import DisabledSourceResults from './DisabledSourceResults.vue';
import { disabledSourceMatches } from '../catalog/source-search';
import { computed, nextTick, ref, watch } from 'vue';
import type { Catalog, Spell } from '../catalog/types';
import type { Inventory } from '../engine/character';
import { formatCoins } from '../engine/coins';
import { fuzzyFilter, highlightParts } from '../engine/fuzzy';
import { ownedSpellbookSources, pageProblem, scribeCost, type ScribeSource } from '../engine/inventory';
import { spellAvailability, wizardSchool, type PrepContext } from '../engine/spell-preparation';
import { characterHref } from '../engine/character-sections';
import { isExtractCaster } from '../engine/extracts';

const props = defineProps<{ catalog: Catalog; ctx: PrepContext; inventory?: Inventory; characterId: string }>();
const emit = defineEmits<{ add: [spellId: string, source: ScribeSource, free: boolean, confirmation?: { accessConfirmed: boolean; studySucceeded: boolean; wizardBook: boolean }] }>();
const dialog = ref<HTMLDialogElement>();
const search = ref('');
const picked = ref('');
const source = ref<ScribeSource>('scroll');
const free = ref(false);
const accessConfirmed = ref(false);
const studySucceeded = ref(false);
const wizardBook = ref(false);
let opener: HTMLElement | undefined;

const owner = computed(() => isExtractCaster(props.ctx.characterClass.id) ? props.ctx.characterClass.id : props.ctx.characterClass.id === 'magus' ? 'magus' : 'wizard');
const alchemist = computed(() => isExtractCaster(owner.value));
const levelOf = (spell: Spell) => spell.levels[owner.value];
const missing = computed(() => props.catalog.spells.filter((spell) => levelOf(spell) !== undefined && !props.ctx.spellbook?.has(spell.id))
  .sort((a, b) => (levelOf(a) - levelOf(b)) || a.name.localeCompare(b.name)));
const results = computed(() => fuzzyFilter(missing.value, search.value, ({ name }) => name).slice(0, 40)
  .map(({ item, match }) => ({
    spell: item, parts: highlightParts(item.name, match.indices),
    books: ownedSpellbookSources(props.catalog, props.inventory, item.id),
  })));
const disabledMatches = computed(() => disabledSourceMatches(props.catalog, search.value, { spells: {
  classId: owner.value,
  accepts: (spell) => levelOf(spell) !== undefined && !props.ctx.spellbook?.has(spell.id),
} }));
const spell = computed<Spell | undefined>(() => props.catalog.spells.find(({ id }) => id === picked.value));
watch(spell, (value) => { if (value?.levels.wizard === undefined) wizardBook.value = false; });
const level = computed(() => spell.value ? levelOf(spell.value) : 0);
const cost = computed(() => free.value ? 0 : scribeCost(level.value));
const dc = computed(() => 15 + level.value);
const specialty = computed(() => {
  const school = wizardSchool(props.ctx);
  return Boolean(spell.value && school && school !== 'universalist' && spell.value.school === school);
});
const lateFrom = (found: Spell) => {
  const availability = spellAvailability(found, { ...props.ctx, spellbook: undefined }, { level: levelOf(found), slot: 'regular' });
  return !availability.ok && /level \d+$/.test(availability.reason) ? availability.reason : '';
};
const problem = computed(() => {
  if (!spell.value || !props.inventory) return '';
  if (!missing.value.includes(spell.value)) return 'That spell is already in your spellbook.';
  if ((owner.value === 'magus' || alchemist.value) && (props.ctx.abilityScore ?? 0) < 10 + level.value) return `Needs Intelligence ${10 + level.value} to add that spell.`;
  if (alchemist.value && (!accessConfirmed.value || !studySucceeded.value)) return 'Confirm book access and a successful study check. Failed checks can be retried in one week.';
  if (alchemist.value && wizardBook.value && spell.value.levels.wizard === undefined) return 'This formula is not on the Wizard list.';
  const pages = pageProblem(props.catalog, props.ctx.spellbook ?? [], spell.value.id, owner.value, props.ctx.casting);
  if (pages) return pages;
  if (cost.value > props.inventory.coins && !props.inventory.allowDebt) return `Costs ${formatCoins(cost.value)}; you have ${formatCoins(props.inventory.coins)}.`;
  return '';
});

function open(from?: Event) {
  opener = from?.currentTarget instanceof HTMLElement ? from.currentTarget : undefined;
  search.value = '';
  picked.value = '';
  free.value = false;
  accessConfirmed.value = false;
  studySucceeded.value = false;
  wizardBook.value = false;
  source.value = alchemist.value ? 'spellbook' : 'scroll';
  dialog.value?.showModal();
  void nextTick(() => document.getElementById('scribe-search')?.focus());
}
function close() {
  dialog.value?.close();
}
function pick(id: string, books: string[]) {
  picked.value = id;
  if (!books.length) return;
  source.value = 'spellbook';
  if (alchemist.value) accessConfirmed.value = true;
}
function add() {
  if (!spell.value || problem.value) return;
  emit('add', spell.value.id, source.value, free.value, alchemist.value
    ? { accessConfirmed: accessConfirmed.value, studySucceeded: studySucceeded.value, wizardBook: wizardBook.value } : undefined);
  close();
}
defineExpose({ open });
</script>

<template>
  <dialog ref="dialog" class="equip-dialog scribe-dialog" aria-labelledby="scribe-title" @close="opener?.isConnected && opener.focus()">
    <h2 id="scribe-title">{{ alchemist ? 'Copy formula' : 'Add to spellbook' }}</h2>
    <template v-if="!inventory">
      <p class="section-note error prereq-note">Set your starting gold in the Shop first. Writing is recorded in the shop's transaction log.</p>
      <p><a :href="characterHref({ mode: 'shop' }, characterId)">Open the Shop</a></p>
      <div class="actions"><button type="button" class="button button-secondary" @click="close">Cancel</button></div>
    </template>
    <template v-else>
      <div class="field">
        <label for="scribe-search">Search {{ ctx.characterClass.name }} spells</label>
        <input id="scribe-search" v-model="search" type="search" autocomplete="off" />
      </div>
      <ul class="spell-list scribe-list">
        <li v-for="{ spell: option, parts, books } in results" :key="option.id" class="spell-row" :class="{ 'is-inspected': picked === option.id }">
          <button type="button" class="spell-pick" :aria-pressed="picked === option.id" @click="pick(option.id, books)">
            <span class="spell-pick-name"><template v-for="(part, index) in parts" :key="index"><mark v-if="part.mark">{{ part.text }}</mark><template v-else>{{ part.text }}</template></template>
              <span class="spell-level-tag">L{{ levelOf(option) }}</span></span>
            <span v-if="books.length" class="equipment-tag">In {{ books[0] }}<template v-if="books.length > 1"> +{{ books.length - 1 }}</template></span>
            <span v-if="lateFrom(option)" class="spell-note">{{ lateFrom(option) }}</span>
          </button>
        </li>
        <li v-if="!results.length && !disabledMatches.length" class="section-note">No spells left to add.</li>
      </ul>
      <DisabledSourceResults :matches="disabledMatches" :sources-href="characterHref({ mode: 'character-sources' }, characterId)" />
      <fieldset v-if="spell && !alchemist" class="scribe-source">
        <legend>Copy from</legend>
        <label class="check-row"><input v-model="source" type="radio" value="scroll" name="scribe-source" /> A scroll</label>
        <label class="check-row"><input v-model="source" type="radio" value="spellbook" name="scribe-source" /> Another spellbook</label>
        <label class="check-row"><input v-model="source" type="radio" value="other" name="scribe-source" /> Research or other</label>
      </fieldset>
      <template v-if="spell">
        <fieldset v-if="alchemist" class="scribe-source">
          <legend>Book access and study</legend>
          <label class="check-row"><input v-model="accessConfirmed" type="checkbox" /> I have access to the formula book.</label>
          <label v-if="spell.levels.wizard !== undefined" class="check-row"><input v-model="wizardBook" type="checkbox" /> Copying from a Wizard spellbook instead.</label>
          <label class="check-row"><input v-model="studySucceeded" type="checkbox" /> I studied for one hour and passed Spellcraft DC {{ dc }}.</label>
          <p class="section-note">{{ level }} {{ level === 1 ? 'page' : 'pages' }} · {{ level }} {{ level === 1 ? 'hour' : 'hours' }} of writing. No decipher check. Resolve access, elapsed study and fees to the owner at the table.</p>
        </fieldset>
        <p class="scribe-cost" role="status">Writing cost {{ formatCoins(scribeCost(level)) }} · Spellcraft DC {{ dc }}<template v-if="specialty">, +2 for your school</template> (roll at the table)</p>
        <label v-if="!alchemist" class="switch-row"><input v-model="free" type="checkbox" role="switch" /><span><strong>Free (no gold)</strong></span></label>
        <p class="section-note">Takes 1 hour to study. If the Spellcraft check fails, don't add it: you can try again in a week.</p>
        <p v-if="problem" class="error" role="alert">{{ problem }}</p>
      </template>
      <div class="actions">
        <button type="button" class="button button-secondary" @click="close">Cancel</button>
        <button type="button" class="button button-primary" :disabled="!spell || Boolean(problem)" @click="add">{{ free ? 'Add free' : `Add for ${formatCoins(cost)}` }}</button>
      </div>
    </template>
  </dialog>
</template>
