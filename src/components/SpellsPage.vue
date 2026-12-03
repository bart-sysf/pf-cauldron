<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { characterHref, sectionHref } from '../engine/character-sections';
import { scribe, type ScribeSource } from '../engine/inventory';
import { formatCoins } from '../engine/coins';
import KnownSpells from './KnownSpells.vue';
import MagusKnowledgePool from './MagusKnowledgePool.vue';
import WitchLearnDialog from './WitchLearnDialog.vue';
import ScribeDialog from './ScribeDialog.vue';
import SavedPreparationsMenu from './SavedPreparationsMenu.vue';
import SpellbookView from './SpellbookView.vue';
import SpellInspector from './SpellInspector.vue';
import { spellLevelFor } from '../engine/spell-progression';
import SpellPicker from './SpellPicker.vue';
import SpellPreparation from './SpellPreparation.vue';
import { trapFocus } from './useFocusTrap';
import { ids, useInventory } from './useInventory';
import { useSpells, type SpellsProps } from './useSpells';
import { isExtractCaster } from '../engine/extracts';

const props = defineProps<SpellsProps>();
const api = useSpells(props);
const inventory = useInventory(props);
const { casters, caster, ctx, active } = api;
const sourcesHref = computed(() => characterHref({ mode: 'character-sources' }, props.session.id));

const view = ref<'prepared' | 'book'>('prepared');
const inspected = ref('');
const board = ref<InstanceType<typeof SpellPreparation>>();
const scribeDialog = ref<InstanceType<typeof ScribeDialog>>();
const learnDialog = ref<InstanceType<typeof WitchLearnDialog>>();
const isWitch = computed(() => caster.value?.id === 'witch');
const isAlchemist = computed(() => isExtractCaster(caster.value?.id));
const latestLearning = computed(() => {
  const latest = props.choices.inventory?.log.findLast(({ undone }) => !undone);
  return latest?.kind === 'learn-witch' || (isAlchemist.value && latest?.kind === 'scribe' && latest.spellbookClass === caster.value?.id) ? latest : undefined;
});
const sheet = ref<HTMLElement>();

// Phone layout: the picker opens as a bottom sheet.
const narrow = ref(false);
let query: MediaQueryList | undefined;
const onQuery = () => { narrow.value = Boolean(query?.matches); };
onMounted(() => {
  query = window.matchMedia('(max-width: 52rem)');
  onQuery();
  query.addEventListener('change', onQuery);
});
onUnmounted(() => query?.removeEventListener('change', onQuery));

const mode = computed(() => caster.value?.casting && caster.value.characterClass.progression?.casting?.mode);
const hasBook = computed(() => mode.value === 'spellbook');
watch(() => caster.value?.id, () => { view.value = 'prepared'; inspected.value = ''; });
const inspectedSpell = computed(() => api.spell(inspected.value));
const channelHref = computed(() => sectionHref('edit', 'class', props.session.id));

function closeSheet() {
  api.sheetOpen.value = false;
  api.active.value = undefined;
  void nextTick(() => board.value?.restoreFocus());
}
const trap = (event: KeyboardEvent) => trapFocus(event, sheet.value, closeSheet);
watch(() => api.sheetOpen.value && narrow.value, (open) => {
  if (open) void nextTick(() => document.getElementById('spell-search')?.focus());
});

function addScribed(spellId: string, source: ScribeSource, free: boolean,
  confirmation?: { accessConfirmed: boolean; studySucceeded: boolean; wizardBook: boolean }) {
  const current = props.choices.inventory;
  const owner = caster.value?.id;
  const book = ctx.value;
  if (!current || !book || (owner !== 'wizard' && owner !== 'magus' && !isExtractCaster(owner))) return;
  const outcome = scribe(current, props.catalog, spellId, source,
    { free, book: book.spellbook, casting: book.casting, abilityScore: book.abilityScore, ...confirmation }, ids(), owner);
  const spell = props.catalog.spells.find(({ id }) => id === spellId);
  const paid = outcome.ok ? -(outcome.inventory.log.at(-1)?.cp ?? 0) : 0;
  inventory.commitWithUndo(outcome, `Scribed ${spell?.name} for ${formatCoins(paid)}`);
}
const heading = computed(() => caster.value ? `${caster.value.name} spells` : 'Spells');
</script>

<template>
  <div class="editor-heading">
    <div><h1 id="character-view-heading" tabindex="-1">Spells</h1></div>
  </div>

  <section v-if="!casters.length" class="form-section equipment-block" aria-live="polite">
    <p>This character doesn't cast spells yet.</p>
    <p><a :href="characterHref({ mode: 'dashboard' }, session.id)">Dashboard</a></p>
  </section>

  <template v-else-if="caster && ctx">
    <div v-if="casters.length > 1 || hasBook" class="spell-switches">
      <div v-if="casters.length > 1" class="seg class-switch" role="group" aria-label="Spellcasting class">
        <button v-for="entry in casters" :key="entry.id" type="button" :aria-pressed="entry.id === caster.id" @click="api.chooseClass(entry.id)">
          {{ entry.name }} {{ entry.level }}</button>
      </div>
      <div v-if="hasBook" class="seg sub-tabs" role="group" :aria-label="heading">
        <button type="button" :aria-pressed="view === 'prepared'" @click="view = 'prepared'">Prepared</button>
        <button type="button" :aria-pressed="view === 'book'" @click="view = 'book'">{{ isWitch ? 'Familiar spells' : isAlchemist ? 'Formula book' : 'Spellbook' }}</button>
      </div>
    </div>
    <p class="visually-hidden" role="status">{{ heading }}</p>

    <div class="equipment-columns spells-columns">
      <div class="equipment-main">
        <MagusKnowledgePool v-if="caster.id === 'magus' && caster.level >= 7 && view === 'prepared'"
          :catalog="catalog" :choices="choices" :result="result" :session="session" />
        <SpellPreparation v-if="caster.prepares && view === 'prepared'" ref="board" :catalog="catalog" :api="api" :channel-href="channelHref" :compact="narrow" :inventory="choices.inventory" />
        <SpellbookView v-else-if="caster.prepares" :catalog="catalog" :api="api" :inspected="inspected" :log="choices.inventory?.log ?? []"
          :can-undo="(isWitch || isAlchemist) && !!latestLearning && session.status !== 'conflict'" :locked="session.status === 'conflict'"
          @inspect="inspected = $event" @add="isWitch ? learnDialog?.open() : scribeDialog?.open()"
          @undo="latestLearning && inventory.undoTransaction(latestLearning.id)" />
        <KnownSpells v-else :catalog="catalog" :api="api" :inspected="inspected" :inventory="choices.inventory" @inspect="inspected = $event" />
      </div>

      <aside class="equipment-side" aria-label="Spell details">
        <template v-if="caster.prepares && view === 'prepared'">
          <SpellPicker v-if="!narrow && active" :catalog="catalog" :api="api" :inventory="choices.inventory" :sources-href="sourcesHref" />
          <section v-else-if="!narrow" class="form-section equipment-block spell-side">
            <h2>Spells</h2>
            <p class="section-note">Choose a slot on the board to see the spells that fit it.</p>
          </section>
        </template>
        <section v-else-if="inspectedSpell" class="form-section equipment-block spell-side">
          <p v-if="ctx?.casting.patronNotes?.[inspected]">{{ ctx.casting.patronNotes[inspected] }}</p>
          <SpellInspector :spell="inspectedSpell" :text="api.texts.value?.get(inspected)" :catalog="catalog" :failed="api.textsFailed.value" :class-id="caster.id" :inventory="choices.inventory"
            :resolved-level="spellLevelFor(inspectedSpell, caster.id, api.ctx.value?.casting)" :silent="result.progression.ownedFeatureIds.has('oracle-curse-deaf')"
            favoritable :favorite="api.favorites.value.includes(inspectedSpell.id)" @toggle-favorite="api.toggleFavorite(inspectedSpell.id)" />
        </section>
        <section v-else class="form-section equipment-block spell-side">
          <h2>Spells</h2>
          <p class="section-note">Choose a spell to read its rules.</p>
        </section>
      </aside>
    </div>

    <div v-if="narrow && api.sheetOpen.value && active && caster.prepares" class="sheet-backdrop" @click.self="closeSheet">
      <div ref="sheet" class="spell-sheet" role="dialog" aria-modal="true" aria-label="Choose a spell" @keydown="trap">
        <div class="sheet-scroll"><SpellPicker :catalog="catalog" :api="api" :inventory="choices.inventory" :sources-href="sourcesHref" @prepared="closeSheet" /></div>
        <div class="sheet-footer">
          <SavedPreparationsMenu :api="api" />
          <button type="button" class="button button-secondary" :disabled="!api.fillable.value" @click="api.fillSlots">Fill empty slots</button>
          <button type="button" class="button button-secondary" @click="closeSheet">Close</button>
        </div>
      </div>
    </div>
    <WitchLearnDialog v-if="isWitch" ref="learnDialog" :catalog="catalog" :choices="choices" :result="result" :session="session" />
    <ScribeDialog v-else-if="hasBook" :key="caster.id" ref="scribeDialog" :catalog="catalog" :ctx="ctx" :inventory="choices.inventory" :character-id="session.id" @add="addScribed" />
  </template>
</template>
