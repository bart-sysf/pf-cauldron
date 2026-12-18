<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  attackWithFlame, endLasting, lastingDc, lastingFor, lastingRows, sentence, spendCharge, startLasting, stopConcentrating,
  type CombatNumbers, type LastingRow,
} from '../engine/lasting-spells';
import { findSpell } from '../engine/spell-preparation';
import { spellLevelFor } from '../engine/spell-progression';
import SheetDialog from './SheetDialog.vue';
import type { CombatProps } from './useCombat';
import { ids } from './useInventory';
import { useTableUndo } from './useTableUndo';

const props = defineProps<CombatProps>();
const { apply } = useTableUndo(props);
const locked = computed(() => props.session.status === 'conflict');

const casters = computed(() => props.result.progression.classHistory.flatMap((entry) =>
  entry.casting && entry.casting.casterLevel >= 1 ? [{ id: entry.id, name: entry.name, casting: entry.casting }] : []));
const shown = computed(() => casters.value.length > 0 || Boolean(props.choices.session?.activeSpells?.length));
const numbers = computed<CombatNumbers>(() => ({
  bab: props.combat.base.bab, iterativeAttacks: props.combat.iterativeAttacks, melee: props.combat.stats.melee, ranged: props.combat.stats.ranged,
  abilities: props.combat.currentAbilities, classHistory: props.result.progression.classHistory,
}));
const rows = computed(() => lastingRows(props.catalog, props.choices, numbers.value));

function change(result: { choices: typeof props.choices; flash: string }) {
  apply({ session: result.choices.session }, result.flash);
}
const spend = (row: LastingRow) => change(spendCharge(props.catalog, props.choices, row.key));
const attack = (row: LastingRow) => change(attackWithFlame(props.catalog, props.choices, row.key));
const stop = (row: LastingRow) => change(stopConcentrating(props.catalog, props.choices, row.key));
const end = (row: LastingRow) => change(endLasting(props.catalog, props.choices, row.key));

// Add by hand
const adding = ref(false);
const spellId = ref('');
const by = ref<'self' | 'ally'>('self');
const classId = ref('');
const casterLevel = ref<number | string>('');
const dc = ref<number | string>('');
const error = ref('');
const options = computed(() => props.catalog.lastingSpells
  .map(({ id }) => ({ id, name: sentence(findSpell(props.catalog, id)?.name ?? id) }))
  .sort((a, b) => a.name.localeCompare(b.name)));
const entry = computed(() => spellId.value ? lastingFor(props.catalog, spellId.value) : undefined);
const needsDc = computed(() => Boolean(entry.value?.lines.some(({ save }) => save)));

function defaults() {
  if (by.value !== 'self') return;
  const caster = casters.value.find(({ id }) => id === classId.value);
  casterLevel.value = caster?.casting.casterLevel ?? '';
  const spell = spellId.value ? findSpell(props.catalog, spellId.value) : undefined;
  if (!caster || !spell || !needsDc.value) { dc.value = ''; return; }
  const level = spellLevelFor(spell, caster.id, caster.casting) ?? Math.min(...Object.values(spell.levels));
  dc.value = lastingDc(props.catalog, numbers.value.classHistory, props.combat.spellModifiers, props.combat.currentAbilities, caster.id, spell.id, level);
}
watch([spellId, classId], defaults);
watch(by, (who) => {
  if (who === 'self') defaults();
  else { casterLevel.value = ''; dc.value = ''; }
});

function open() {
  adding.value = true;
  error.value = '';
  spellId.value = '';
  casterLevel.value = '';
  dc.value = '';
  by.value = casters.value.length ? 'self' : 'ally';
  classId.value = casters.value[0]?.id ?? '';
  defaults();
}
function submit() {
  const level = Number(casterLevel.value);
  if (!spellId.value) error.value = 'Choose a spell.';
  else if (casterLevel.value === '' || !Number.isInteger(level) || level < 1 || level > 40) error.value = 'Caster level must be 1 to 40.';
  else if (needsDc.value && (dc.value === '' || !Number.isInteger(Number(dc.value)) || Number(dc.value) < 1 || Number(dc.value) > 99)) error.value = 'Enter the save DC.';
  else {
    const ally = by.value === 'ally';
    const started = startLasting(props.catalog, props.choices, {
      spellId: spellId.value, casterLevel: level, by: by.value, ...(needsDc.value ? { dc: Number(dc.value) } : {}), ...(ally ? {} : { classId: classId.value }),
    }, ids().key);
    const name = sentence(findSpell(props.catalog, spellId.value)?.name ?? spellId.value);
    apply({ session: started.choices.session }, `Added ${name}${ally ? ` (ally, CL ${level})` : ''} · ${started.tail}`);
    adding.value = false;
    return;
  }
}
</script>

<template>
  <section v-if="shown" class="table-panel active-spells" aria-labelledby="active-spells-heading">
    <div class="panel-heading">
      <h2 id="active-spells-heading">Active spells</h2>
      <button type="button" class="button button-secondary" :disabled="locked" @click="open">Add active spell</button>
    </div>
    <p v-if="!rows.length" class="section-note">No active spells.</p>
    <ul v-else class="equipment-list">
      <li v-for="row in rows" :key="row.key" class="inventory-row activated-row active-spell">
        <div class="equipment-name">
          <strong>{{ row.title }}</strong>
          <span class="section-note">{{ row.left }}<template v-if="row.charges"> · {{ row.charges }}</template></span>
          <template v-for="line in row.lines" :key="line.label">
            <span v-if="line.parts.length"><strong>{{ line.label }}</strong> · {{ line.parts.join(' · ') }}</span>
            <span v-else><strong>{{ line.label }}</strong></span>
            <span v-if="line.text" class="section-note">{{ line.text }}</span>
          </template>
        </div>
        <div class="equipment-actions">
          <button v-if="row.spend" type="button" class="button button-secondary" :disabled="locked" @click="spend(row)">{{ row.spend }}</button>
          <button v-if="row.attack" type="button" class="button button-secondary" :disabled="locked" @click="attack(row)">{{ row.attack }}</button>
          <button v-if="row.stop" type="button" class="button button-secondary" :disabled="locked" @click="stop(row)">Stop concentrating</button>
          <button type="button" class="button button-quiet" :disabled="locked" :aria-label="`${row.end} ${row.title}`" @click="end(row)">{{ row.end }}</button>
        </div>
      </li>
    </ul>
  </section>

  <SheetDialog v-if="adding" title="Add active spell" label-id="active-spell-form-title" @close="adding = false">
    <form id="active-spell-form" class="sheet-form" @submit.prevent="submit">
      <div class="field">
        <label for="active-spell-spell">Spell</label>
        <select id="active-spell-spell" v-model="spellId">
          <option value="">Choose a spell</option>
          <option v-for="option in options" :key="option.id" :value="option.id">{{ option.name }}</option>
        </select>
      </div>
      <fieldset class="field">
        <legend>Cast by</legend>
        <label class="check-row"><input v-model="by" type="radio" name="active-spell-by" value="self" :disabled="!casters.length" /> Me</label>
        <label class="check-row"><input v-model="by" type="radio" name="active-spell-by" value="ally" /> An ally</label>
      </fieldset>
      <div v-if="by === 'self'" class="field">
        <label for="active-spell-class">Class</label>
        <select id="active-spell-class" v-model="classId">
          <option v-for="caster in casters" :key="caster.id" :value="caster.id">{{ caster.name }}</option>
        </select>
      </div>
      <div class="field">
        <label for="active-spell-cl">Caster level</label>
        <input id="active-spell-cl" v-model="casterLevel" type="number" inputmode="numeric" min="1" max="40" step="1" />
      </div>
      <div v-if="needsDc" class="field">
        <label for="active-spell-dc">Save DC</label>
        <input id="active-spell-dc" v-model="dc" type="number" inputmode="numeric" min="1" max="99" step="1" />
      </div>
      <p v-if="error" id="active-spell-error" class="field-error" role="alert">{{ error }}</p>
    </form>
    <template #footer>
      <button type="submit" form="active-spell-form" class="button button-primary">Add</button>
      <button type="button" class="button button-secondary" @click="adding = false">Cancel</button>
    </template>
  </SheetDialog>
</template>
