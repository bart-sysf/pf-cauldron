<script setup lang="ts">
import { computed, onMounted, ref, shallowRef, watch } from 'vue';
import { characterCatalog } from '../catalog/character-catalog';
import { baseCatalog } from '../catalog/client-catalog';
import { loadSpellTexts } from '../catalog/spell-texts-client';
import type { SpellText } from '../catalog/spell-texts-client';
import { emptySession, evaluateCharacter } from '../engine/character';
import { abilityBonus, customName } from '../engine/customization';
import {
  candidateKey, enhanceWeapon, enhancementBudget, enhancementProblem, heldWeapons, includesCombat, includesStrike, magusCandidates,
  magusLevel, magusRolls, magusSpellFailure, magusSpellMode, magusTouchRoll, magusWeapons, magusAbilities, poolRemaining, setEnhancementRounds,
  type MagusAction, type TrueMagusBonus,
} from '../engine/magus';
import { combatSummary } from '../engine/progression';
import { spendUse, useSlot } from '../engine/session';
import { lastingDc, lastingFor, sentence, startLasting } from '../engine/lasting-spells';
import { buffForSpell, castPrepared, startBuff } from '../engine/spell-casting';
import { spellNumbers } from '../engine/spell-modifiers';
import SheetDialog from './SheetDialog.vue';
import SpellComponentSheet from './SpellComponentSheet.vue';
import type { CombatProps } from './useCombat';
import { ids } from './useInventory';
import { useSpellComponents } from './useSpellComponents';
import { signed } from './useTable';
import { useTableUndo } from './useTableUndo';

const props = defineProps<CombatProps>();
const { apply } = useTableUndo(props);
const casts = useSpellComponents(props);
const texts = shallowRef<ReadonlyMap<string, SpellText>>(new Map());
const textProblem = ref('');
onMounted(async () => {
  try { texts.value = await loadSpellTexts(); }
  catch { textProblem.value = 'Spell details could not load. Reload to see eligible casts.'; }
});
const level = computed(() => magusLevel(props.combat));
const points = computed(() => poolRemaining(props.combat.features, props.choices.session));
const locked = computed(() => props.session.status === 'conflict');
const enhancement = computed(() => props.choices.session?.magus?.enhancement);
const held = computed(() => heldWeapons(props.catalog, props.choices.inventory));
const target = ref('');
const bonus = ref<number | string>(1);
const abilities = ref<string[]>([]);
const enhancing = ref(false);
const enhanceError = ref('');
const pick = computed(() => ({ key: target.value, bonus: bonus.value === '' ? -1 : Number(bonus.value), abilities: abilities.value }));
const properties = computed(() => level.value >= 5 ? props.catalog.itemAbilities.filter((property) =>
  magusAbilities.includes(property.id) && abilityBonus(property) <= enhancementBudget(level.value)) : []);
const problem = computed(() => enhancementProblem(props.catalog, props.choices.inventory, level.value, pick.value));
const activeProblem = computed(() => enhancement.value && enhancementProblem(props.catalog, props.choices.inventory, level.value, enhancement.value));
const activeName = computed(() => {
  const entry = props.choices.inventory?.entries.find(({ key }) => key === enhancement.value?.key);
  return entry ? customName(props.catalog, entry) : 'Missing weapon';
});
const specialProperties = computed(() => props.catalog.itemAbilities.filter(({ id }) =>
  (id === 'dancing' || id === 'vorpal') && enhancement.value?.abilities.includes(id)));

function latest() {
  const choices = props.session.choices;
  const catalog = characterCatalog(baseCatalog(), choices);
  const result = evaluateCharacter(catalog, choices);
  return { choices, catalog, sheet: combatSummary(catalog, choices, result.progression) };
}
function openEnhance() {
  target.value = held.value[0]?.entry.key ?? '';
  bonus.value = 1;
  abilities.value = [];
  enhanceError.value = '';
  enhancing.value = true;
}
function confirmEnhance() {
  if (!enhancing.value || locked.value) return;
  const { choices, catalog, sheet } = latest();
  const outcome = enhanceWeapon(catalog, choices, sheet, pick.value);
  if (!outcome.ok) {
    enhanceError.value = outcome.message;
    return;
  }
  const entry = choices.inventory?.entries.find(({ key }) => key === pick.value.key);
  apply({ session: outcome.choices.session }, `Enhanced ${entry ? customName(catalog, entry) : 'weapon'} · spent 1 pool point`);
  enhancing.value = false;
}
function adjustRounds(rounds: number) {
  const state = props.session.choices.session;
  if (!state) return;
  const next = setEnhancementRounds(state, rounds);
  if (next !== state) apply({ session: next }, rounds ? `Weapon enhancement · ${rounds} rounds left` : 'Ended weapon enhancement');
}

const action = ref<MagusAction>('combat');
const actions = { combat: 'Spell Combat', strike: 'Spellstrike', combined: 'Spell Combat + Spellstrike' };
const castOrder = ref<'before' | 'after'>('before');
const weaponKey = ref('');
const spellKey = ref('');
const defensive = ref(true);
const penalty = ref<number | string>(0);
const sameTarget = ref(false);
const trueBonus = ref<TrueMagusBonus | ''>('');
const still = ref(false);
const meleeRay = ref(false);
const int = computed(() => Math.max(0, props.combat.currentAbilities.int.modifier ?? 0));
const weapons = computed(() => magusWeapons(props.catalog, props.choices, props.combat, action.value));
const candidates = computed(() => magusCandidates(props.catalog, props.choices, props.combat, action.value, texts.value, { includeTableOnly: true }));
const options = computed(() => candidates.value.filter(({ tableOnly }) => !tableOnly));
const tableOnly = computed(() => texts.value.size ? candidates.value.filter((candidate) => candidate.tableOnly) : []);
const weapon = computed(() => weapons.value.find(({ key }) => key === weaponKey.value));
const spell = computed(() => options.value.find((entry) => candidateKey(entry) === spellKey.value));
const stillId = 'magus-arcana-still-magic';
const stillAvailable = computed(() => spell.value?.classId === 'magus' && !spell.value.still
  && props.combat.ownedFeatureIds.has(stillId) && !props.choices.session?.spentUses[stillId]);
const rolls = computed(() => weapon.value && spell.value ? magusRolls(props.combat, action.value, weapon.value, spell.value, {
  defensive: defensive.value, penalty: Number(penalty.value), sameTarget: sameTarget.value, bonus: trueBonus.value,
}) : undefined);
const failure = computed(() => spell.value ? magusSpellFailure(props.combat, spell.value, still.value && Boolean(stillAvailable.value)) : undefined);
const poolStrike = computed(() => props.combat.features.find(({ id }) => id === 'magus-arcana-pool-strike')?.values[0]?.text);
const canChooseRay = computed(() => !includesStrike(action.value)
  && magusSpellMode(spell.value?.text, props.combat.ownedFeatureIds.has('magus-arcana-close-range')).rayTouch);
const touch = computed(() => !includesStrike(action.value) && spell.value && rolls.value
  ? magusTouchRoll(props.combat, spell.value.text, rolls.value.attackModifier, meleeRay.value) : undefined);
const results = ref<Record<string, string>>({});
const castError = ref('');
watch(level, (current) => { if (current < 2) action.value = 'combat'; });
watch(weapons, (list) => { if (!list.some(({ key }) => key === weaponKey.value)) weaponKey.value = list[0]?.key ?? ''; }, { immediate: true });
watch(options, (list) => {
  if (!list.some((entry) => candidateKey(entry) === spellKey.value)) spellKey.value = list[0] ? candidateKey(list[0]) : '';
}, { immediate: true });
watch([action, weaponKey, spellKey, defensive, penalty, sameTarget, trueBonus, meleeRay], () => { results.value = {}; castError.value = ''; });
watch([action, spellKey], () => { still.value = false; meleeRay.value = false; });

function roll(key: string, modifier: number, dc?: number) {
  const natural = Math.floor(Math.random() * 20) + 1;
  results.value = { ...results.value, [key]: `Natural ${natural} ${signed(modifier)} = ${natural + modifier}${dc === undefined ? '' : ` · DC ${dc}`}` };
}
const expression = (modifier: number) => `1d20${signed(modifier)}`;
const ordinaryAttackRolls = computed(() => [
  ...(rolls.value?.attacks ?? []).map((modifier, index) => ({ key: `attack-${index}`, label: `Attack ${index + 1}`, modifier })),
  ...(rolls.value?.delivery === undefined ? [] : [{ key: 'delivery', label: 'Spellstrike delivery', modifier: rolls.value.delivery }]),
  ...(touch.value ? [{ key: 'touch', label: touch.value.label, modifier: touch.value.value }] : []),
]);

function cast(failed: boolean) {
  if (locked.value || casts.pending.value) return;
  const selected = spell.value;
  const heldKey = weapon.value?.key;
  if (!selected || !heldKey) return;
  const mode = action.value;
  const usingStill = still.value && stillAvailable.value;
  castError.value = '';
  casts.begin(selected.spell.id, selected.classId, { name: selected.spell.name, anyway: false }, (costs) => {
    const { choices, catalog, sheet } = latest();
    const current = magusCandidates(catalog, choices, sheet, mode, texts.value).find((entry) => candidateKey(entry) === candidateKey(selected));
    const legalWeapon = magusWeapons(catalog, choices, sheet, mode).some(({ key }) => key === heldKey);
    const stillValid = !usingStill || (sheet.ownedFeatureIds.has(stillId) && !choices.session?.spentUses[stillId]);
    if (mode !== action.value || heldKey !== weaponKey.value || candidateKey(selected) !== spellKey.value
      || !current || current.snapshot !== selected.snapshot || !legalWeapon || !stillValid) {
      castError.value = 'The selected preparation, slot or weapon changed. Review the action before casting.';
      return;
    }
    let state = choices.session ?? emptySession();
    if (usingStill) state = spendUse(state, stillId, 1, 1);
    let next = { ...choices, session: state };
    if (current.index !== undefined && current.slotLevel > 0) {
      const cast = castPrepared(next, current.classId, current.index, costs.used);
      next = { ...cast, session: cast.session ?? state };
    } else if (current.index === undefined && current.slotLevel > 0) {
      next.session = useSlot(state, current.classId, current.slotLevel, 1, current.total);
    }
    let label = `${failed ? 'Recorded failed cast of' : 'Cast'} ${current.spell.name}`;
    const buffLevel = current.casterLevel + spellNumbers(props.combat.spellModifiers, current.classId, current.spell).casterLevel;
    if (!failed && !includesStrike(mode) && /^you\.?$/i.test(current.text?.target?.trim() ?? '') && buffForSpell(catalog, current.spell.id, buffLevel)) {
      const buff = startBuff(catalog, next, current.spell.name, current.spell.id, buffLevel);
      next = { ...buff.choices, session: buff.choices.session ?? state };
      label = buff.flash;
    }
    if (!failed && !includesStrike(mode) && lastingFor(catalog, current.spell.id)) {
      const dc = lastingDc(catalog, props.combat.classHistory, props.combat.spellModifiers, props.combat.currentAbilities, current.classId, current.spell.id, current.slotLevel);
      const lasting = startLasting(catalog, next, {
        spellId: current.spell.id, casterLevel: buffLevel, dc, by: 'self', classId: current.classId,
        ...(current.index !== undefined ? { origin: { classId: current.classId, index: current.index } } : {}),
      }, ids().key);
      next = { ...lasting.choices, session: lasting.choices.session ?? state };
      label = `Cast ${sentence(current.spell.name)} · ${lasting.tail}`;
    }
    apply({ session: next.session, spells: next.spells, ...(costs.inventory ? { inventory: costs.inventory } : {}) }, label + costs.suffix);
    still.value = false;
  });
}
</script>

<template>
  <section v-if="level" class="table-panel" aria-labelledby="magus-heading">
    <div class="panel-heading">
      <h2 id="magus-heading">Magus</h2>
      <span class="section-note" role="status">Arcane Pool · {{ points }} {{ points === 1 ? 'point' : 'points' }} left</span>
    </div>
    <div class="equipment-actions">
      <button type="button" class="button button-secondary" :disabled="!held.length || !points || locked" @click="openEnhance">Enhance weapon</button>
      <button v-if="enhancement" type="button" class="button button-quiet" :disabled="locked" @click="adjustRounds(0)">End enhancement</button>
    </div>
    <div v-if="enhancement" class="field">
      <p class="section-note">{{ activeName }} · +{{ enhancement.bonus }}<template v-if="enhancement.abilities.length"> · {{ enhancement.abilities.map((id) => catalog.itemAbilities.find((property) => property.id === id)?.name ?? id).join(', ') }}</template></p>
      <p v-if="activeProblem" class="section-note">Enhancement unavailable. {{ activeProblem }}</p>
      <p v-for="property in activeProblem ? [] : specialProperties" :key="property.id" class="section-note">{{ property.name }} · {{ property.note }}</p>
      <label for="magus-rounds">Enhancement rounds left</label>
      <select id="magus-rounds" :value="enhancement.rounds" :disabled="locked" @change="adjustRounds(Number(($event.target as HTMLSelectElement).value))">
        <option v-for="n in 10" :key="n" :value="n">{{ n }}</option>
      </select>
    </div>

    <div class="sheet-form">
      <div class="field">
        <label for="magus-action">Action</label>
        <select id="magus-action" v-model="action">
          <option v-for="mode in level >= 2 ? (['combat', 'strike', 'combined'] as const) : (['combat'] as const)" :key="mode" :value="mode">{{ actions[mode] }}</option>
        </select>
      </div>
      <details v-if="tableOnly.length">
        <summary>Spells to resolve at the table</summary>
        <p class="section-note">Confirm the casting time and range with your table, then use the regular spell controls to record the cast.</p>
        <ul>
          <li v-for="entry in tableOnly" :key="candidateKey(entry)">
            {{ entry.spell.name }} · {{ catalog.classes.find(({ id }) => id === entry.classId)?.name }} level {{ entry.slotLevel }}
            <template v-if="!entry.text?.components"> · {{ magusSpellFailure(combat, entry, false) }}% arcane spell failure if somatic</template>
          </li>
        </ul>
      </details>
      <div class="field">
        <label for="magus-weapon">Weapon</label>
        <select id="magus-weapon" v-model="weaponKey" :disabled="!weapons.length">
          <option v-if="!weapons.length" value="">No eligible weapon in hand</option>
          <option v-for="entry in weapons" :key="entry.key" :value="entry.key">{{ entry.name }}</option>
        </select>
      </div>
      <div class="field">
        <label for="magus-spell">Spell and slot</label>
        <select id="magus-spell" v-model="spellKey" :disabled="!options.length">
          <option v-if="!options.length" value="">No eligible spells</option>
          <option v-for="entry in options" :key="candidateKey(entry)" :value="candidateKey(entry)">
            {{ entry.spell.name }} · {{ catalog.classes.find(({ id }) => id === entry.classId)?.name }} {{ entry.index === undefined ? `level ${entry.slotLevel}` : `level ${entry.slotLevel}, preparation ${entry.index + 1}` }}
          </option>
        </select>
        <p v-if="textProblem" class="error" role="alert">{{ textProblem }}</p>
      </div>
      <template v-if="includesCombat(action)">
        <div class="field">
          <label for="magus-order">Casting order</label>
          <select id="magus-order" v-model="castOrder">
            <option value="before">Cast before the attacks</option>
            <option value="after">Cast after the attacks</option>
          </select>
        </div>
        <template v-if="level < 20">
          <label class="check-row"><input v-model="defensive" type="checkbox" /> <span>Cast defensively</span></label>
          <div v-if="defensive && int" class="field">
            <label for="magus-penalty">Additional attack penalty</label>
            <select id="magus-penalty" v-model.number="penalty">
              <option v-for="n in int + 1" :key="n" :value="n - 1">{{ n === 1 ? '0' : `−${n - 1}` }}</option>
            </select>
          </div>
        </template>
        <template v-else>
          <p class="section-note">True Magus waives the defensive concentration check during Spell Combat.</p>
          <label class="check-row"><input v-model="sameTarget" type="checkbox" /> <span>Spell and attacks share the same target</span></label>
          <div v-if="sameTarget" class="field">
            <label for="magus-true-bonus">True Magus bonus</label>
            <select id="magus-true-bonus" v-model="trueBonus">
              <option value="">No bonus selected</option>
              <option value="dc">+2 spell save DC</option>
              <option value="resistance">+2 to overcome spell resistance</option>
              <option value="attacks">+2 to attacks this turn</option>
            </select>
          </div>
        </template>
      </template>
      <label v-else class="check-row"><input v-model="defensive" type="checkbox" /> <span>Cast defensively</span></label>
      <label v-if="canChooseRay" class="check-row"><input v-model="meleeRay" type="checkbox" /> <span>Use Close Range to deliver one ray as a melee touch</span></label>
      <label v-if="stillAvailable" class="check-row"><input v-model="still" type="checkbox" /> <span>Apply Still Magic to this cast</span></label>
    </div>
    <p v-if="poolStrike && combat.stats.melee !== null" class="section-note">
      Pool Strike · melee touch {{ expression(combat.stats.melee) }} · {{ poolStrike }} energy damage · 1 Arcane Pool point
    </p>

    <template v-if="rolls && spell && weapon">
      <p v-if="includesCombat(action)" class="section-note">Full-round action · {{ castOrder === 'before' ? 'cast first' : 'attack first' }} · attack modifier {{ signed(rolls.attackModifier) }}</p>
      <p v-if="includesStrike(action)" class="section-note">Weapon critical {{ weapon.critical }} · spell damage ×2 on a confirmed critical.</p>
      <p v-if="spell.spell.id === 'shocking-grasp'" class="section-note">Add +3 to the delivery attack against a qualifying metal target.</p>
      <p v-if="spell.spell.id === 'force-hook-charge'" class="section-note">Choose whether to make your Spell Combat attacks from your starting or ending position.</p>
      <p v-if="includesStrike(action)" class="section-note">A missed delivery can hold the charge. Use your regular weapon attack for a held charge or remaining touches without spending another spell.</p>
      <p v-if="failure !== undefined" class="section-note">Arcane spell failure {{ failure }}%<template v-if="!spell.text?.components"> for a somatic spell</template>. Resolve it at the table.</p>
      <ul class="change-list">
        <li v-for="row in ordinaryAttackRolls" :key="row.key">
          <div class="equipment-actions">
            <span>{{ row.label }} {{ expression(row.modifier) }}</span>
            <button type="button" class="button button-secondary" :aria-label="`Roll attack for ${row.label}`" @click="roll(row.key, row.modifier)">Roll attack</button>
          </div>
          <p v-if="results[row.key]" role="status">{{ results[row.key] }}</p>
        </li>
        <li v-if="rolls.concentration">
          <div class="equipment-actions">
            <span>Defensive concentration {{ expression(rolls.concentration.modifier) }} · DC {{ rolls.concentration.dc }}</span>
            <button type="button" class="button button-secondary" @click="roll('concentration', rolls.concentration.modifier, rolls.concentration.dc)">Roll concentration</button>
          </div>
          <p v-if="results.concentration" role="status">{{ results.concentration }}</p>
        </li>
      </ul>
      <div class="equipment-actions">
        <button type="button" class="button button-primary" :disabled="locked || Boolean(casts.pending.value)" @click="cast(false)">Cast selected spell</button>
        <button type="button" class="button button-secondary" :disabled="locked || Boolean(casts.pending.value)" @click="cast(true)">Record failed cast</button>
      </div>
    </template>
    <p v-if="castError" class="error" role="alert">{{ castError }}</p>
  </section>

  <SheetDialog v-if="enhancing" title="Enhance weapon" label-id="magus-enhancement-title" @close="enhancing = false">
    <div class="sheet-form">
      <p class="section-note">Spend 1 Arcane Pool point for 10 rounds · total bonus budget +{{ enhancementBudget(level) }}</p>
      <div class="field">
        <label for="magus-enhancement-target">Held weapon</label>
        <select id="magus-enhancement-target" v-model="target">
          <option v-for="{ entry } in held" :key="entry.key" :value="entry.key">{{ customName(catalog, entry) }}</option>
        </select>
      </div>
      <div class="field">
        <label for="magus-enhancement-bonus">Enhancement bonus</label>
        <select id="magus-enhancement-bonus" v-model.number="bonus">
          <option v-for="n in enhancementBudget(level) + 1" :key="n" :value="n - 1">+{{ n - 1 }}</option>
        </select>
      </div>
      <fieldset v-if="properties.length">
        <legend>Weapon properties</legend>
        <label v-for="property in properties" :key="property.id" class="check-row">
          <input v-model="abilities" type="checkbox" :value="property.id" />
          <span>{{ property.name }} (+{{ abilityBonus(property) }})<small v-if="abilities.includes(property.id)">{{ property.note }}</small></span>
        </label>
      </fieldset>
      <p v-if="enhanceError || problem" class="error" role="alert">{{ enhanceError || problem }}</p>
    </div>
    <template #footer>
      <button type="button" class="button button-primary" :disabled="Boolean(problem) || !points || locked" @click="confirmEnhance">Spend 1 point</button>
      <button type="button" class="button button-secondary" @click="enhancing = false">Cancel</button>
    </template>
  </SheetDialog>

  <SpellComponentSheet v-if="casts.pending.value" :catalog="catalog" :spell-id="casts.pending.value.spellId" :class-id="casts.pending.value.classId"
    :inventory="choices.inventory" :name="casts.pending.value.name" @close="casts.pending.value = undefined" @cast="(choice) => casts.confirm(choice)" />
</template>
