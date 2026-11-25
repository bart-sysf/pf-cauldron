<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { characterHref, sectionHref } from '../engine/character-sections';
import { scribe, type ScribeSource } from '../engine/inventory';
import { formatCoins } from '../engine/coins';
import KnownSpells from './KnownSpells.vue';
import ScribeDialog from './ScribeDialog.vue';
import SavedPreparationsMenu from './SavedPreparationsMenu.vue';
import SpellbookView from './SpellbookView.vue';
import SpellInspector from './SpellInspector.vue';
import SpellPicker from './SpellPicker.vue';
import SpellPreparation from './SpellPreparation.vue';
import { ids, useInventory } from './useInventory';
import { useSpells, type SpellsProps } from './useSpells';

const props = defineProps<SpellsProps>();
const api = useSpells(props);
const inventory = useInventory(props);
const { casters, caster, ctx, active } = api;

const view = ref<'prepared' | 'book'>('prepared');
const inspected = ref('');
const board = ref<InstanceType<typeof SpellPreparation>>();
const scribeDialog = ref<InstanceType<typeof ScribeDialog>>();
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
const isWizard = computed(() => caster.value?.id === 'wizard');
watch(() => caster.value?.id, () => { view.value = 'prepared'; inspected.value = ''; });
const inspectedSpell = computed(() => api.spell(inspected.value));
const channelHref = computed(() => sectionHref('edit', 'class', props.session.id));

function closeSheet() {
  api.sheetOpen.value = false;
  api.active.value = undefined;
  void nextTick(() => board.value?.restoreFocus());
}
function trap(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    event.preventDefault();
    closeSheet();
    return;
  }
  if (event.key !== 'Tab' || !sheet.value) return;
  const focusable = [...sheet.value.querySelectorAll<HTMLElement>('a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), [tabindex="0"]')]
    .filter((element) => element.offsetParent !== null);
  if (!focusable.length) return;
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
}
watch(() => api.sheetOpen.value && narrow.value, (open) => {
  if (open) void nextTick(() => document.getElementById('spell-search')?.focus());
});

function addScribed(spellId: string, source: ScribeSource, free: boolean) {
  const current = props.choices.inventory;
  if (!current) return;
  const outcome = scribe(current, props.catalog, spellId, source, { free }, ids());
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
    <div v-if="casters.length > 1" class="seg class-switch" role="group" aria-label="Spellcasting class">
      <button v-for="entry in casters" :key="entry.id" type="button" :aria-pressed="entry.id === caster.id" @click="api.chooseClass(entry.id)">
        {{ entry.name }} {{ entry.level }}</button>
    </div>
    <div v-if="isWizard" class="seg sub-tabs" role="group" aria-label="Wizard spells">
      <button type="button" :aria-pressed="view === 'prepared'" @click="view = 'prepared'">Prepared</button>
      <button type="button" :aria-pressed="view === 'book'" @click="view = 'book'">Spellbook</button>
    </div>
    <p class="visually-hidden" role="status">{{ heading }}</p>

    <div class="equipment-columns spells-columns">
      <div class="equipment-main">
        <SpellPreparation v-if="caster.prepares && view === 'prepared'" ref="board" :catalog="catalog" :api="api" :channel-href="channelHref" :compact="narrow" />
        <SpellbookView v-else-if="caster.prepares" :catalog="catalog" :api="api" :inspected="inspected" :log="choices.inventory?.log ?? []"
          @inspect="inspected = $event" @add="scribeDialog?.open($event)" />
        <KnownSpells v-else :catalog="catalog" :api="api" :inspected="inspected" @inspect="inspected = $event" />
      </div>

      <aside class="equipment-side" aria-label="Spell details">
        <template v-if="caster.prepares && view === 'prepared'">
          <section v-if="!narrow && active" class="form-section equipment-block spell-side">
            <SpellPicker :catalog="catalog" :api="api" />
          </section>
          <section v-else-if="!narrow" class="form-section equipment-block spell-side">
            <h2>Spells</h2>
            <p class="section-note">Choose a slot on the board to see the spells that fit it.</p>
          </section>
        </template>
        <section v-else-if="inspectedSpell" class="form-section equipment-block spell-side">
          <SpellInspector :spell="inspectedSpell" :text="api.texts.value?.get(inspected)" :catalog="catalog" :failed="api.textsFailed.value" />
        </section>
        <section v-else class="form-section equipment-block spell-side">
          <h2>Spells</h2>
          <p class="section-note">Choose a spell to read its rules.</p>
        </section>
      </aside>
    </div>

    <div v-if="narrow && api.sheetOpen.value && active && caster.prepares" class="sheet-backdrop" @click.self="closeSheet">
      <div ref="sheet" class="spell-sheet" role="dialog" aria-modal="true" aria-label="Choose a spell" @keydown="trap">
        <div class="sheet-scroll"><SpellPicker :catalog="catalog" :api="api" @prepared="closeSheet" /></div>
        <div class="sheet-footer">
          <SavedPreparationsMenu :api="api" />
          <button type="button" class="button button-secondary" :disabled="!api.fillable.value" @click="api.fillSlots">Fill empty slots</button>
          <button type="button" class="button button-secondary" @click="closeSheet">Close</button>
        </div>
      </div>
    </div>
    <ScribeDialog v-if="isWizard" ref="scribeDialog" :catalog="catalog" :ctx="ctx" :inventory="choices.inventory" :character-id="session.id" @add="addScribed" />
  </template>
</template>
