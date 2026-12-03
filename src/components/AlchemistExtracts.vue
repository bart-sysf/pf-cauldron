<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { loadSpellTexts } from '../catalog/spell-texts-client';
import type { SpellText } from '../catalog/spell-texts-client';
import { changeExtract, type ExtractAction } from '../engine/alchemist-extracts';
import { componentAsk, componentLine, type Choice } from '../engine/spell-components';
import { prepContext, spellAvailability, validPreparedInstance } from '../engine/spell-preparation';
import { durationLabel } from '../engine/spell-casting';
import { isExtractCaster } from '../engine/extracts';
import { ids } from './useInventory';
import type { TableProps } from './useTable';
import { useTableUndo } from './useTableUndo';

const props = withDefaults(defineProps<TableProps & { classId?: string }>(), { classId: 'alchemist' });
const { apply } = useTableUndo(props);
const ctx = computed(() => prepContext(props.catalog, props.choices, props.result.progression, props.classId));
const rows = computed(() => props.choices.spells?.classes[props.classId]?.prepared ?? []);
const className = computed(() => props.catalog.classes.find(({ id }) => id === props.classId)?.name ?? props.classId);
/** With two extract classes each panel names its class after the word Extracts. */
const heading = computed(() => new Set(props.result.progression.classHistory.map(({ id }) => id).filter(isExtractCaster)).size > 1
  ? `Extracts · ${className.value}` : `${className.value} extracts`);
const formulaLevel = (id: string) => props.catalog.spells.find((spell) => spell.id === id)?.levels[props.classId];
const texts = ref<ReadonlyMap<string, SpellText>>();
const recipient = ref('');
const universal = ref('');
const overrideMissing = ref(false);
const holdEffect = ref(false);
const componentChoices = ref<Choice[]>([{}, {}, {}]);
const editing = ref<number>();
const error = ref('');
const locked = computed(() => props.session.status === 'conflict');
const formulaIds = computed(() => {
  const row = editing.value === undefined ? undefined : rows.value[editing.value];
  return row ? [row.spellId, ...(row.combinedFormulaId ? [row.combinedFormulaId] : [])]
    .flatMap((id) => id === 'universal-formula' && universal.value ? [id, universal.value] : [id]) : [];
});
const asks = computed(() => formulaIds.value.map((id) => ({ id, ask: componentAsk(props.catalog, id, props.classId), line: componentLine(props.catalog, id, props.classId, props.choices.inventory) })));
const universalOptions = computed(() => ctx.value ? props.catalog.spells.filter((spell) =>
  (spell.levels[props.classId] ?? 99) <= 3 && spellAvailability(spell, ctx.value!, { level: spell.levels[props.classId], slot: 'regular' }).ok) : []);
const name = (id: string) => props.catalog.spells.find((row) => row.id === id)?.name ?? id;
const canUse = (index: number) => Boolean(ctx.value && validPreparedInstance(rows.value, index, ctx.value));
onMounted(() => { void loadSpellTexts().then((value) => { texts.value = value; }); });
function open(index: number) {
  editing.value = index; recipient.value = ''; universal.value = ''; overrideMissing.value = false;
  holdEffect.value = false; componentChoices.value = [{}, {}, {}]; error.value = '';
}
function act(index: number, action: ExtractAction) {
  if (locked.value) return;
  const next = changeExtract(props.catalog, props.choices, props.result, index, action, ids, props.classId);
  error.value = next.ok ? '' : next.message;
  if (!next.ok) return;
  apply({ spells: next.choices.spells, inventory: next.choices.inventory, session: next.choices.session },
    action.kind === 'handoff' ? `Handed extract to ${recipient.value.trim()}` : action.kind === 'discard' ? 'Recorded discarded extract' : 'Recorded extract consumption');
  editing.value = undefined;
}
function consume(index: number, kind: 'drink' | 'consumed') {
  act(index, { kind, universalFormulaId: universal.value || undefined, components: componentChoices.value,
    overrideMissing: overrideMissing.value, holdEffect: holdEffect.value });
}
</script>

<template>
  <section v-if="ctx || rows.length" class="table-panel" :aria-label="heading">
    <h2>{{ heading }}</h2>
    <p class="section-note">Mix each dose in one minute. Drink as a standard action; the drinker receives its effect. Spent or handed-off slots stay committed until the next preparation day after rest.</p>
    <p v-if="!rows.length">Mix extracts on the Spells page. Empty slots may be filled later.</p>
    <p v-if="error" role="alert">{{ error }}</p>
    <article v-for="(row, index) in rows" :key="index" class="equipment-block">
      <h3>{{ name(row.spellId) }}<template v-if="row.combinedFormulaId"> + {{ name(row.combinedFormulaId) }}</template> · level {{ row.slotLevel }} slot</h3>
      <p v-if="!canUse(index)">Unavailable: restore the formula, ability, class source or discovery requirements. The row remains stored.</p>
      <template v-for="id in [row.spellId, ...(row.combinedFormulaId ? [row.combinedFormulaId] : [])]" :key="id">
        <p v-if="ctx" class="section-note">{{ name(id) }} · formula level {{ formulaLevel(id) }} · {{ className }} level {{ ctx.classLevel }}<template v-if="texts?.get(id)?.save"> · {{ texts.get(id)?.save }} DC {{ 10 + (formulaLevel(id) ?? 0) + (result.currentAbilities.int.modifier ?? 0) }}</template> · {{ durationLabel(texts?.get(id)?.duration, ctx.classLevel) }}</p>
        <details><summary>Effect and choices</summary><p v-for="paragraph in texts?.get(id)?.description" :key="paragraph">{{ paragraph }}</p></details>
      </template>
      <p v-if="row.infusion">{{ row.infusion.recipient }} · {{ row.infusion.state }} · level {{ row.slotLevel }} slot remains committed. Recipient resolves the effect manually.</p>
      <p v-else-if="row.cast">Consumed · slot committed until rest.</p>
      <details v-if="row.castAs"><summary>Selected effect: {{ name(row.castAs) }}</summary><p v-for="paragraph in texts?.get(row.castAs)?.description" :key="paragraph">{{ paragraph }}</p></details>
      <button v-if="!row.cast || row.infusion?.state === 'outstanding'" type="button" class="button button-secondary" :disabled="locked || !canUse(index)" @click="open(index)">{{ row.infusion ? 'Record recipient outcome' : 'Use extract' }}</button>
      <fieldset v-if="editing === index"><legend>Extract use</legend>
        <label v-if="formulaIds.includes('universal-formula')" class="field">Universal Formula effect
          <select v-model="universal"><option value="">Choose a known formula</option><option v-for="spell in universalOptions" :key="spell.id" :value="spell.id">{{ spell.name }}</option></select>
        </label>
        <div v-for="(entry, at) in asks" :key="at">
          <p v-if="entry.line">{{ entry.line.text }}</p>
          <label v-if="entry.ask?.per" class="field">{{ entry.ask.per.label }}<input v-model.number="componentChoices[at].count" type="number" :min="entry.ask.per.min" step="1" /></label>
          <label v-if="entry.ask?.variants" class="field">Component variant<select v-model.number="componentChoices[at].variant"><option v-for="(label, variant) in entry.ask.variants" :key="variant" :value="variant">{{ label }}</option></select></label>
        </div>
        <label class="check-row"><input v-model="overrideMissing" type="checkbox" />Use without missing materials (table approval).</label>
        <template v-if="row.infusion?.state === 'outstanding'">
          <button type="button" class="button button-secondary" :disabled="locked" @click="consume(index, 'consumed')">Record consumed</button>
          <button type="button" class="button button-secondary" :disabled="locked" @click="act(index, { kind: 'discard' })">Record discarded</button>
        </template>
        <template v-else>
          <label class="check-row"><input v-model="holdEffect" type="checkbox" />Hold this effect for Delayed Consumption; resolve it manually.</label>
          <button type="button" class="button button-secondary" :disabled="locked" @click="consume(index, 'drink')">Drink extract</button>
          <template v-if="row.infused">
            <label class="field">Recipient<input v-model="recipient" type="text" maxlength="60" /></label>
            <button type="button" class="button button-secondary" :disabled="locked" @click="act(index, { kind: 'handoff', recipient })">Hand off infused extract</button>
          </template>
        </template>
      </fieldset>
    </article>
  </section>
</template>
