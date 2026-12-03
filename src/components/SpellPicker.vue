<script setup lang="ts">
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome';
import { computed, nextTick, ref, watch } from 'vue';
import type { Catalog, Spell } from '../catalog/types';
import type { Inventory } from '../engine/character';
import { fuzzyFilter, highlightParts } from '../engine/fuzzy';
import {
  domainSpellMatches, effectiveLevel, heldDomains, metamagicFor, prepare, replaceAt, spellAvailability, type Availability, type PrepareOptions,
} from '../engine/spell-preparation';
import { icons } from '../icons';
import { spellLevelFor } from '../engine/spell-progression';
import { domainSpellGrants } from '../engine/domains';
import SpellInspector from './SpellInspector.vue';
import DisabledSourceResults from './DisabledSourceResults.vue';
import { disabledSourceMatches } from '../catalog/source-search';
import type { SpellsApi } from './useSpells';
import { isExtractCaster } from '../engine/extracts';

const props = defineProps<{ catalog: Catalog; api: SpellsApi; inventory?: Inventory; sourcesHref: string }>();
const emit = defineEmits<{ prepared: [] }>();

const ctx = computed(() => props.api.ctx.value!);
const target = computed(() => props.api.active.value);
const search = ref('');
const onlyDomain = ref(false);
const onlyFavorites = ref(false);
const school = ref('');
const showUnavailable = ref(false);
const pageSize = 60;
const limit = ref(pageSize);
const results = ref<HTMLElement>();
const inspected = ref('');
const chosen = ref<string[]>([]);
const heightenTo = ref(0);
const problem = ref('');
const infuse = ref(false);
const combine = ref(false);
const combinedFormulaId = ref('');

const hasDomains = computed(() => heldDomains(ctx.value).length > 0);
const domainSpellIds = computed(() => new Set(heldDomains(ctx.value).flatMap((domain) =>
  Object.values(domainSpellGrants(props.catalog, domain)).flatMap((entries) => entries.map(({ spellId }) => spellId)))));
const classId = computed(() => ctx.value.characterClass.id);
const slotLevelOf = (spell: Spell) => spellLevelFor(spell, classId.value, ctx.value.casting);
const disabledMatches = computed(() => {
  if (!target.value) return [];
  const slot = target.value.slot;
  return disabledSourceMatches(props.catalog, search.value, { spells: { classId: classId.value,
    accepts: (spell) => {
      if (onlyFavorites.value && !props.api.favorites.value.includes(spell.id)) return false;
      if (school.value && spell.school !== school.value) return false;
      if (slot === 'domain' || onlyDomain.value) return domainSpellIds.value.has(spell.id);
      return slotLevelOf(spell) !== undefined;
    },
  } });
});
const orisons = computed(() => ctx.value.characterClass.progression?.casting?.mode === 'spellbook' ? 'Cantrip' : 'Orison');
const heading = computed(() => {
  const slot = target.value;
  if (!slot) return 'Spells';
  const label = slot.level === 0 ? `${orisons.value} slot` : `Level ${slot.level}${slot.slot === 'regular' ? '' : ` ${slot.slot}`} slot`;
  return label;
});
const schools = computed(() => [...new Set(props.catalog.spells.filter((spell) => slotLevelOf(spell) !== undefined).map(({ school }) => school))].sort());
const owned = computed(() => isExtractCaster(classId.value) ? [] : props.catalog.feats.filter((feat) => feat.metamagic !== undefined && ctx.value.feats.has(feat.id)));
const secondFormulae = computed(() => props.catalog.spells.filter((spell) => slotLevelOf(spell) !== undefined
  && spellAvailability(spell, ctx.value, { level: slotLevelOf(spell)!, slot: 'regular' }).ok));

interface Row { spell: Spell; availability: Availability; level: number; viaMetamagic: boolean }
const rows = computed<Row[]>(() => {
  const slot = target.value;
  if (!slot) return [];
  const query = search.value.trim();
  const pool = props.catalog.spells.filter((spell) => slotLevelOf(spell) !== undefined || domainSpellIds.value.has(spell.id))
    .sort((a, b) => a.name.localeCompare(b.name));
  const matches = new Set(fuzzyFilter(pool, query, ({ name }) => name).map(({ item }) => item.id));
  const result: Row[] = [];
  for (const spell of pool) {
    const level = slotLevelOf(spell);
    const grants = domainSpellIds.value.has(spell.id) ? domainSpellMatches(spell.id, ctx.value) : [];
    const domainLevel = (grants.find((grant) => grant.level === slot.level) ?? grants[0])?.level;
    const forSlot = slot.slot === 'domain' ? domainLevel : level;
    if (!matches.has(spell.id)) continue;
    if (onlyDomain.value && !domainSpellIds.value.has(spell.id)) continue;
    if (onlyFavorites.value && !props.api.favorites.value.includes(spell.id)) continue;
    if (school.value && spell.school !== school.value) continue;
    const baseLevel = forSlot ?? (slot.slot === 'regular' && onlyDomain.value ? domainLevel ?? level : level);
    if (baseLevel === undefined) continue;
    const viaMetamagic = baseLevel < slot.level && !query && metamagicFor(baseLevel, slot.level, ctx.value) !== undefined;
    if (!query && (combine.value ? baseLevel > slot.level - 2 : baseLevel !== slot.level && !viaMetamagic)) continue;
    result.push({ spell, availability: spellAvailability(spell, ctx.value, slot), level: baseLevel, viaMetamagic });
  }
  return result;
});
const unavailableCount = computed(() => rows.value.filter(({ availability }) => !availability.ok).length);
const shown = computed(() => rows.value.filter(({ availability }) => showUnavailable.value || availability.ok));
const groups = computed(() => {
  const favorites = new Set(props.api.favorites.value);
  const query = search.value.trim();
  const list = [
    { id: 'favorites', label: 'Favorites', rows: shown.value.filter(({ spell }) => favorites.has(spell.id)) },
    { id: 'level', label: query ? 'Matching spells' : target.value?.level === 0 ? orisons.value + 's' : `Level ${target.value?.level}`,
      rows: shown.value.filter(({ spell, viaMetamagic }) => !favorites.has(spell.id) && !viaMetamagic) },
    { id: 'metamagic', label: 'With metamagic', rows: shown.value.filter(({ spell, viaMetamagic }) => !favorites.has(spell.id) && viaMetamagic) },
  ];
  return list.filter((group) => group.rows.length);
});
const visibleGroups = computed(() => {
  let remaining = limit.value;
  return groups.value.flatMap((group) => {
    const rows = group.rows.slice(0, remaining);
    remaining -= rows.length;
    return rows.length ? [{ ...group, rows }] : [];
  });
});
const nextCount = computed(() => Math.min(pageSize, shown.value.length - limit.value));
const parts = (spell: Spell) => highlightParts(spell.name, fuzzyFilter([spell], search.value, ({ name }) => name)[0]?.match.indices ?? []);

const spell = computed(() => props.api.spell(inspected.value));
const spellLevel = computed(() => {
  const found = spell.value;
  if (!found || !target.value) return 0;
  return rows.value.find((row) => row.spell.id === found.id)?.level ?? slotLevelOf(found) ?? 0;
});
const options = computed<PrepareOptions>(() => ({
  infused: infuse.value ? true : undefined,
  combinedFormulaId: combine.value ? combinedFormulaId.value || undefined : undefined,
  metamagic: chosen.value.length ? chosen.value : undefined,
  heightenTo: chosen.value.includes('heighten-spell') ? heightenTo.value || undefined : undefined,
}));
const effective = computed(() => effectiveLevel(spellLevel.value, options.value, ctx.value));
/** The spell the active slot holds now; preparing another spell replaces it. */
const held = computed(() => target.value?.index !== undefined ? props.api.prepared.value[target.value.index] : undefined);
const attempt = computed(() => {
  if (!spell.value || !target.value) return undefined;
  return held.value && target.value.index !== undefined
    ? replaceAt(props.api.prepared.value, target.value.index, spell.value.id, options.value, ctx.value)
    : prepare(props.api.prepared.value, spell.value.id, target.value, options.value, ctx.value);
});
const inSlot = computed(() => {
  const slot = target.value;
  return slot?.index !== undefined && props.api.prepared.value[slot.index]?.spellId === inspected.value;
});
const text = computed(() => props.api.texts.value?.get(inspected.value));
const doubled = computed(() => {
  const duration = text.value?.duration;
  const number = duration && /^(\d+)(.*)$/.exec(duration);
  return number ? `${Number(number[1]) * 2}${number[2]}` : 'duration doubled';
});
const resultLine = computed(() => {
  if (!effective.value.ok) return effective.value.message;
  const notes = chosen.value.flatMap((id) => id === 'extend-spell' ? [`lasts ${doubled.value}`]
    : id === 'silent-spell' ? ['no verbal component'] : id === 'still-spell' ? ['no somatic component'] : []);
  return [`Uses a level ${effective.value.level} slot`, ...notes].join(' · ');
});
const actionLabel = computed(() => {
  const slot = target.value;
  if (!slot) return '';
  if (held.value) return `Replace ${props.api.spellName(held.value.spellId)}`;
  return slot.slot === 'domain' ? 'Prepare in domain slot' : slot.slot === 'school' ? `Prepare in a level ${slot.level} school slot` : `Prepare in a level ${slot.level} slot`;
});
const unavailableReason = computed(() => {
  const found = spell.value;
  const slot = target.value;
  if (!found || !slot) return '';
  const availability = spellAvailability(found, ctx.value, slot);
  return availability.ok ? '' : availability.reason;
});

function inspect(id: string) {
  inspected.value = id;
  void nextTick(() => document.querySelector('.spell-selected')?.scrollIntoView({ block: 'nearest' }));
  problem.value = '';
  const found = props.api.spell(id);
  const slot = target.value;
  chosen.value = [];
  if (found && slot) {
    const base = rows.value.find((row) => row.spell.id === id)?.level ?? slotLevelOf(found) ?? slot.level;
    const fit = metamagicFor(base, slot.level, ctx.value);
    chosen.value = fit?.metamagic ?? [];
    heightenTo.value = fit?.heightenTo ?? slot.level;
  }
}
function toggleMeta(id: string, on: boolean) {
  chosen.value = on ? [...chosen.value, id] : chosen.value.filter((entry) => entry !== id);
  if (id === 'heighten-spell' && on) heightenTo.value = target.value?.level ?? 1;
}
function doPrepare(id = inspected.value, plain = false) {
  const slot = target.value;
  if (!slot || (plain && held.value?.spellId === id)) return;
  problem.value = props.api.prepareSpell(id, slot, plain ? {} : options.value) ?? '';
  if (!problem.value) emit('prepared');
}
async function loadMore() {
  const previousLimit = limit.value;
  limit.value += pageSize;
  await nextTick();
  results.value?.querySelectorAll<HTMLButtonElement>('.spell-pick')[previousLimit]?.focus();
}
watch([search, onlyDomain, onlyFavorites, school, showUnavailable, combine, () => props.catalog,
  () => target.value?.level, () => target.value?.slot], () => {
  limit.value = pageSize;
  if (results.value) results.value.scrollTop = 0;
});
watch(target, (slot, before) => {
  infuse.value = false;
  combine.value = false;
  combinedFormulaId.value = '';
  // Moving between slots of the same level and kind keeps the search, so a run of slots fills from one list.
  if (!slot || !before || slot.level !== before.level || slot.slot !== before.slot) search.value = '';
  const held = slot?.index !== undefined ? props.api.prepared.value[slot.index]?.spellId : undefined;
  if (held) inspect(held);
  else {
    inspected.value = '';
    chosen.value = [];
    problem.value = '';
  }
}, { immediate: true });
</script>

<template>
  <div class="spell-picker-stack">
  <section class="spell-picker spell-block" aria-labelledby="picker-heading">
    <h2 id="picker-heading">{{ heading }}</h2>
    <div class="field">
      <label for="spell-search">Search spells</label>
      <input id="spell-search" v-model="search" type="search" autocomplete="off" />
    </div>
    <div class="picker-filters">
      <label v-if="hasDomains" class="check-row"><input v-model="onlyDomain" type="checkbox" /> Domain spells</label>
      <label class="check-row"><input v-model="onlyFavorites" type="checkbox" /> Favorites</label>
      <label class="visually-hidden" for="spell-school">School</label>
      <select id="spell-school" v-model="school" class="picker-select">
        <option value="">All schools</option>
        <option v-for="name in schools" :key="name" :value="name">{{ name.charAt(0).toUpperCase() + name.slice(1) }}</option>
      </select>
    </div>
    <label class="switch-row"><input v-model="showUnavailable" type="checkbox" role="switch" />
      <span><strong>Show unavailable ({{ unavailableCount }})</strong></span></label>
    <div ref="results" class="picker-results">
    <p v-if="!groups.length && !disabledMatches.length" class="section-note" role="status">No matching spells.</p>
    <section v-for="group in visibleGroups" :key="group.id" :aria-labelledby="`picker-group-${group.id}`">
      <h3 :id="`picker-group-${group.id}`" class="group-heading">{{ group.label }}</h3>
      <ul class="spell-list">
        <li v-for="row in group.rows" :key="row.spell.id" class="spell-row" :class="{ 'is-unavailable': !row.availability.ok, 'is-inspected': inspected === row.spell.id }">
          <button type="button" class="star" :aria-pressed="api.favorites.value.includes(row.spell.id)" :aria-label="`Favorite ${row.spell.name}`"
            @click="api.toggleFavorite(row.spell.id)">
            <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M10 1.8l2.4 5.2 5.6.6-4.2 3.8 1.2 5.6L10 14.2 5 17l1.2-5.6L2 7.6l5.6-.6z" /></svg>
          </button>
          <button type="button" class="spell-pick" :aria-current="inspected === row.spell.id ? 'true' : undefined"
            @click="inspect(row.spell.id)" @dblclick="row.availability.ok && doPrepare(row.spell.id, true)">
            <span class="spell-pick-name"><template v-for="(part, index) in parts(row.spell)" :key="index"><mark v-if="part.mark">{{ part.text }}</mark><template v-else>{{ part.text }}</template></template>
              <span v-if="search.trim() || row.viaMetamagic" class="spell-level-tag">L{{ row.level }}</span></span>
            <span v-if="!row.availability.ok" class="spell-reason"><span aria-hidden="true">⊘</span> {{ row.availability.reason }}</span>
            <span v-else-if="row.availability.note" class="spell-note">{{ row.availability.note }}</span>
          </button>
        </li>
      </ul>
    </section>
    <button v-if="nextCount > 0" type="button" class="button button-secondary spell-more" @click="loadMore">
      Show next {{ nextCount }} {{ nextCount === 1 ? 'spell' : 'spells' }}
    </button>
    <DisabledSourceResults :matches="disabledMatches" :sources-href="sourcesHref" />
    </div>
  </section>

  <section class="spell-block spell-selected" aria-label="Selected spell">
    <fieldset v-if="isExtractCaster(classId)"><legend>Extract mixing · one minute per dose</legend>
      <label v-if="ctx.features.has('alchemist-discovery-infusion')" class="check-row"><input v-model="infuse" type="checkbox" />Infuse</label>
      <label v-if="ctx.features.has('alchemist-discovery-combine-extracts')" class="check-row"><input v-model="combine" type="checkbox" />Combine extracts</label>
      <label v-if="combine" class="field">Second formula<select v-model="combinedFormulaId"><option value="">Choose a known formula</option><option v-for="formula in secondFormulae" :key="formula.id" :value="formula.id">{{ formula.name }} (level {{ slotLevelOf(formula) }})</option></select></label>
      <p class="section-note">Combined extracts occupy one slot two levels above the higher formula. Empty slots may be mixed later.</p>
    </fieldset>
    <template v-if="spell">
      <SpellInspector :spell="spell" :text="text" :catalog="catalog" :failed="api.textsFailed.value" :class-id="ctx.characterClass.id"
        :resolved-level="slotLevelOf(spell)" :inventory="inventory"
        favoritable :favorite="api.favorites.value.includes(spell.id)" @toggle-favorite="api.toggleFavorite(spell.id)">
        <div class="spell-prepare">
          <template v-if="owned.length && !unavailableReason">
            <fieldset class="metamagic">
              <legend>Metamagic</legend>
              <label v-for="feat in owned" :key="feat.id" class="check-row">
                <input type="checkbox" :checked="chosen.includes(feat.id)" @change="toggleMeta(feat.id, ($event.target as HTMLInputElement).checked)" />
                {{ feat.name }} ({{ feat.metamagic === 'heighten' ? 'any level' : `+${feat.metamagic}` }})
              </label>
              <div v-if="chosen.includes('heighten-spell')" class="field">
                <label for="heighten-level">Heighten to level</label>
                <select id="heighten-level" v-model.number="heightenTo">
                  <option v-for="level in 9" :key="level" :value="level">{{ level }}</option>
                </select>
              </div>
            </fieldset>
          </template>
          <p v-if="target && !unavailableReason" class="spell-result" role="status">{{ resultLine }}</p>
          <p v-if="problem" class="error" role="alert">{{ problem }}</p>
          <p v-if="!target" class="section-note">Choose a slot on the board to prepare this spell.</p>
          <p v-else-if="inSlot" class="spell-in-slot"><FontAwesomeIcon :icon="icons.check" class="button-icon" />Prepared in this slot</p>
          <template v-else-if="attempt?.ok">
            <button type="button" class="button button-primary" @click="doPrepare()">{{ actionLabel }}</button>
          </template>
          <template v-else-if="attempt">
            <button v-if="attempt.message.startsWith('No free')" type="button" class="button button-secondary" disabled>{{ attempt.message }}</button>
            <template v-else>
              <button type="button" class="button button-secondary" disabled>Can't prepare</button>
              <p class="spell-box">{{ attempt.message }}</p>
            </template>
          </template>
        </div>
      </SpellInspector>
    </template>
    <p v-else class="section-note">Choose a spell in the list to read its rules and prepare it.</p>
  </section>
  </div>
</template>
