<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { alchemySkillTotal } from '../engine/crafting';
import { customName } from '../engine/customization';
import type { Catalog } from '../catalog/types';
import { loadSpellTexts } from '../catalog/spell-texts-client';
import type { SpellText } from '../catalog/spell-texts-client';
import type { CharacterChoices, CraftForm, evaluateCharacter } from '../engine/character';
import { characterHref } from '../engine/character-sections';
import { formatCoins, parseCoins } from '../engine/coins';
import {
  abandonProject, alchemyCheck, alchemyItems, alchemyQuote, checkOptions, checkSkills, craftingClasses, dayBlocker, dayHours,
  defaultComponentCp, eligibleSpells, finishGunsmithUpgrade, finishMagic, formVerbs, gunsmithingItems, gunsmithingQuote, gunsmithUpgradePrice, kitMessage, logGunsmithingDay, logMagicDay,
  magicQuote, noAbilityMessage, ownedForms, projectLabel, repairFirearm, startAlchemy, startGunsmithing, startGunsmithUpgrade, startMagic, unparsedComponentCost,
  type CraftOutcome,
} from '../engine/crafting';
import { craftComponents, materialList } from '../engine/spell-components';
import { minCasterLevel } from '../engine/spell-items';
import type { DraftSession } from '../storage/draft-session';
import SearchableSelect from './SearchableSelect.vue';
import SheetDialog from './SheetDialog.vue';
import { signed } from './useTable';
import { useTableUndo } from './useTableUndo';
import { ids } from './useInventory';
import { isExtractCaster } from '../engine/extracts';
import { addAffliction } from '../engine/afflictions';
import { emptySession } from '../engine/character';
import { harvest, hasPoisonUse } from '../engine/poisons';
import HarvestPoisonDialog from './HarvestPoisonDialog.vue';

const props = defineProps<{
  catalog: Catalog;
  choices: CharacterChoices;
  result: ReturnType<typeof evaluateCharacter>;
  session: DraftSession;
  characterId: string;
}>();
const { apply } = useTableUndo(props);

const inventory = computed(() => props.choices.inventory);
const crafting = computed(() => props.choices.crafting);
const project = computed(() => crafting.value?.project);
const history = computed(() => crafting.value?.history ?? []);
const inventoryHref = computed(() => characterHref({ mode: 'inventory' }, props.characterId));
const error = ref('');

/** Applies an engine outcome through the shared Undo, or shows why it was refused. */
function run(outcome: CraftOutcome): boolean {
  error.value = '';
  if (!outcome.ok) {
    error.value = outcome.message;
    return false;
  }
  const next = outcome.choices;
  apply({ inventory: next.inventory, session: next.session, spells: next.spells, crafting: next.crafting }, outcome.message);
  return true;
}

// Harvesting poison adds the doses to the inventory; an exposure goes to Afflictions at the table.
const harvestDialog = ref<InstanceType<typeof HarvestPoisonDialog>>();
const poisonUse = computed(() => hasPoisonUse(props.result.progression.ownedFeatureIds));
const itemName = (itemId: string) => props.catalog.items.find(({ id }) => id === itemId)?.name ?? itemId;
function takeHarvest(itemId: string, doses: number) {
  error.value = '';
  if (!inventory.value) return;
  const outcome = harvest(inventory.value, props.catalog, itemId, doses, ids());
  if (!outcome.ok) {
    error.value = outcome.message;
    return;
  }
  apply({ inventory: outcome.inventory }, `Harvested ${doses} ${doses === 1 ? 'dose' : 'doses'} of ${itemName(itemId)}`);
}
function addExposure(itemId: string, doses: number, saves?: number) {
  error.value = '';
  const before = props.choices.session ?? emptySession();
  const next = addAffliction(before, props.catalog, { itemId, doses, ...(saves ? { saves } : {}) }, ids().id);
  if (next === before) {
    error.value = `${itemName(itemId)} could not be added to Afflictions.`;
    return;
  }
  apply({ session: next }, `${itemName(itemId)} added to Afflictions at the table`);
}

const formLabels: Record<CraftForm, string> = { potion: 'Potion (Brew Potion)', scroll: 'Scroll (Scribe Scroll)', wand: 'Wand (Craft Wand)' };
const forms = computed(() => ownedForms(props.result));
const classes = computed(() => craftingClasses(props.result).filter(({ id }) => !isExtractCaster(id) || form.value === 'potion'));
const form = ref<CraftForm>(forms.value[0] ?? 'potion');
const classId = ref(craftingClasses(props.result)[0]?.id ?? '');
const spellId = ref('');
const casterLevel = ref(1);
const componentText = ref('');
const accelerate = ref(false);
const texts = ref<Map<string, SpellText>>();
onMounted(() => { void loadSpellTexts().then((loaded) => { texts.value = loaded; }); });

const activeForm = computed(() => forms.value.includes(form.value) ? form.value : forms.value[0]);
const activeClass = computed(() => classes.value.find(({ id }) => id === classId.value) ?? classes.value[0]);
const eligible = computed(() => activeForm.value && activeClass.value
  ? eligibleSpells(props.catalog, props.choices, props.result, activeForm.value, activeClass.value.id) : []);
const spellOptions = computed(() => eligible.value.map(({ spell, level }) => ({ value: spell.id, label: `${spell.name} (level ${level})` })));
const chosen = computed(() => eligible.value.find(({ spell }) => spell.id === spellId.value));
const minLevel = computed(() => chosen.value && activeClass.value ? isExtractCaster(activeClass.value.id) ? activeClass.value.casting.casterLevel : minCasterLevel(props.catalog, activeClass.value.id, chosen.value.level) ?? 1 : 1);
const maxLevel = computed(() => activeClass.value?.casting.casterLevel ?? 1);
const levelProblem = computed(() => chosen.value && (!Number.isInteger(casterLevel.value) || casterLevel.value < minLevel.value || casterLevel.value > maxLevel.value)
  ? `Choose a caster level from ${minLevel.value} to ${maxLevel.value}.` : '');
const componentsHint = computed(() => chosen.value ? texts.value?.get(chosen.value.spell.id)?.components : undefined);

// A new spell, form or class resets what depends on it: the caster level, the components and the choice itself.
watch([activeForm, () => activeClass.value?.id], () => {
  if (spellId.value && !eligible.value.some(({ spell }) => spell.id === spellId.value)) spellId.value = '';
});
const plan = computed(() => chosen.value?.spell.components && activeForm.value && activeClass.value
  ? craftComponents(props.catalog, inventory.value, activeForm.value, activeClass.value.id, chosen.value.spell.id) : undefined);
const fromInventory = computed(() => plan.value?.fromInventory.length ? materialList(props.catalog, plan.value.fromInventory) : '');
const prefill = () => {
  if (plan.value) {
    componentText.value = plan.value.coinCp ? formatCoins(plan.value.coinCp) : '';
    return;
  }
  const cost = activeForm.value ? defaultComponentCp(activeForm.value, componentsHint.value) : undefined;
  componentText.value = cost === undefined ? '' : formatCoins(cost);
};
watch([spellId, activeForm], prefill);
// Loading the spell texts must not overwrite what the player typed meanwhile.
watch(texts, () => { if (!componentText.value.trim()) prefill(); });
watch(spellId, () => { casterLevel.value = minLevel.value; });

const componentParsed = computed(() => {
  if (!componentText.value.trim()) return { ok: true as const, cp: 0 };
  const parsed = parseCoins(componentText.value);
  return parsed.ok && parsed.cp < 0 ? { ok: false as const, message: 'Enter the component cost as coins, for example 25 gp.' } : parsed;
});
const componentCp = computed(() => componentParsed.value.ok ? componentParsed.value.cp : 0);
const quote = computed(() => chosen.value && activeForm.value && activeClass.value && !levelProblem.value
  ? magicQuote(props.catalog, activeForm.value, activeClass.value.id, chosen.value.spell, casterLevel.value, accelerate.value, componentCp.value, chosen.value.level) : undefined);
const quick = computed(() => quote.value?.hoursNeeded === 2);
const magicSkills = computed(() => activeForm.value ? checkOptions(props.result, checkSkills[activeForm.value]) : []);
const skillNames = computed(() => activeForm.value ? checkSkills[activeForm.value].map((id) => props.catalog.skills.find((skill) => skill.id === id)?.name ?? id).join(' or ') : '');
const shortCoins = (cost: number) => inventory.value && !inventory.value.allowDebt && cost > inventory.value.coins
  ? `Costs ${formatCoins(cost)}; you have ${formatCoins(inventory.value.coins)}.` : '';
const magicReason = computed(() => {
  if (!inventory.value) return noInventoryText;
  if (!chosen.value) return 'Choose a spell.';
  if (levelProblem.value) return levelProblem.value;
  if (!componentParsed.value.ok) return componentParsed.value.message;
  if (!magicSkills.value.length) return noAbilityMessage;
  return quote.value ? shortCoins(quote.value.materialsCp) : '';
});
const noInventoryText = 'Set starting gold on the Inventory page first.';
function startMagicProject() {
  if (!activeForm.value || !activeClass.value || !chosen.value || magicReason.value) return;
  if (run(startMagic(props.catalog, props.choices, props.result, {
    form: activeForm.value, classId: activeClass.value.id, spellId: chosen.value.spell.id,
    casterLevel: casterLevel.value, accelerated: accelerate.value, componentCp: componentCp.value,
  }, ids()))) {
    spellId.value = '';
    accelerate.value = false;
  }
}

// Alchemy
const items = computed(() => alchemyItems(props.catalog));
const itemId = ref(items.value[0]?.id ?? '');
const quantity = ref(1);
const item = computed(() => items.value.find(({ id }) => id === itemId.value) ?? items.value[0]);
const quantityValue = computed(() => Number.isInteger(quantity.value) && quantity.value >= 1 && quantity.value <= 99 ? quantity.value : 1);
const alchemy = computed(() => item.value ? alchemyQuote(props.catalog, item.value.id, quantityValue.value) : undefined);
const alchemySkill = computed(() => props.result.skills.find(({ id }) => id === 'craft-alchemy'));
const alchemyTotal = computed(() => alchemySkillTotal(props.result));
const alchemyReason = computed(() => {
  if (!inventory.value) return noInventoryText;
  if (!Number.isInteger(quantity.value) || quantity.value < 1 || quantity.value > 99) return 'Choose a quantity from 1 to 99.';
  if (alchemyTotal.value === null) return noAbilityMessage;
  return alchemy.value ? shortCoins(alchemy.value.materialsCp) : '';
});
function startAlchemyProject() {
  if (!item.value || alchemyReason.value) return;
  run(startAlchemy(props.catalog, props.choices, { itemId: item.value.id, quantity: quantityValue.value }, ids()));
}

// Gunsmithing
const ownsGunsmithing = computed(() => props.result.progression.ownedFeatIds.has('gunsmithing'));
const hasKit = computed(() => Boolean(inventory.value?.entries.some(({ itemId }) => itemId === 'gunsmiths-kit')));
const gunItems = computed(() => gunsmithingItems(props.catalog));
const gunId = ref('');
const gunQuantity = ref(1);
const gun = computed(() => gunItems.value.find(({ id }) => id === gunId.value) ?? gunItems.value[0]);
const gunQuantityOk = computed(() => Number.isInteger(gunQuantity.value) && gunQuantity.value >= 1 && gunQuantity.value <= 999);
const gunQuote = computed(() => gun.value && gunQuantityOk.value ? gunsmithingQuote(props.catalog, gun.value.id, gunQuantity.value) : undefined);
const alchemyRanks = computed(() => alchemySkill.value?.rank ?? 0);
const gunReason = computed(() => {
  if (!inventory.value) return noInventoryText;
  if (!hasKit.value) return kitMessage;
  if (!gunQuantityOk.value) return 'Choose a quantity from 1 to 999.';
  if (!gunQuote.value) return '';
  if (gunQuote.value.needsAlchemy && alchemyRanks.value < 1) return 'Alchemical cartridges need 1 rank in Craft (alchemy).';
  return shortCoins(gunQuote.value.materialsCp);
});
function startGunProject() {
  if (!gun.value || gunReason.value) return;
  run(startGunsmithing(props.catalog, props.choices, props.result, { itemId: gun.value.id, quantity: gunQuantity.value }, ids()));
}
const gunProject = computed(() => project.value?.kind === 'gunsmithing' || project.value?.kind === 'gunsmith-upgrade' ? project.value : undefined);
function logGunDay() {
  run(gunProject.value?.kind === 'gunsmith-upgrade'
    ? finishGunsmithUpgrade(props.catalog, props.choices, props.result, ids()) : logGunsmithingDay(props.catalog, props.choices, ids()));
}
const batteredGuns = computed(() => props.result.progression.state.classes.has('gunslinger')
  ? (inventory.value?.entries ?? []).filter((entry) => entry.battered && props.catalog.items.some((item) => item.id === entry.itemId && item.type === 'weapon' && item.firearm)) : []);
const restoreReason = computed(() => hasKit.value ? shortCoins(gunsmithUpgradePrice) : kitMessage);
function startRestore(key: string) {
  run(startGunsmithUpgrade(props.catalog, props.choices, props.result, key, ids()));
}
const brokenGuns = computed(() => (inventory.value?.entries ?? []).filter(({ broken }) => broken).map((entry) => ({
  entry, name: props.catalog.items.find(({ id }) => id === entry.itemId)?.name ?? entry.itemId,
})));
function repair(key: string) {
  run(repairFirearm(props.catalog, props.choices, props.result, key, ids()));
}

// The active project
const magic = computed(() => project.value?.kind === 'magic' ? project.value : undefined);
const alchemyProject = computed(() => project.value?.kind === 'alchemy' ? project.value : undefined);
const label = computed(() => project.value ? projectLabel(props.catalog, project.value) : '');
const materialsPaid = computed(() => project.value ? formatCoins(project.value.materialsCp) : '');
const mode = ref<keyof typeof dayHours>('downtime');
const blocker = computed(() => dayBlocker(props.catalog, props.choices, props.result));
const hoursDone = computed(() => magic.value?.hoursDone ?? 0);
const hoursNeeded = computed(() => magic.value?.hoursNeeded ?? 1);
const worked = computed(() => !!magic.value && magic.value.hoursDone >= magic.value.hoursNeeded);
const magicDc = computed(() => magic.value ? 5 + magic.value.casterLevel + (magic.value.accelerated ? 5 : 0) : 0);
const projectSkills = computed(() => magic.value ? checkOptions(props.result, checkSkills[magic.value.form]) : []);
const skillId = ref('');
/** The skill picked in the form, or the one with the highest total. */
const selectedSkill = computed(() => projectSkills.value.find(({ id }) => id === skillId.value)
  ?? projectSkills.value.reduce<typeof projectSkills.value[number] | undefined>((best, option) => !best || option.total > best.total ? option : best, undefined));
const total = ref('');
const period = ref<'week' | 'day'>('week');
const harder = ref(false);
const alchemyDc = computed(() => {
  const base = alchemyProject.value && props.catalog.items.find(({ id }) => id === alchemyProject.value!.itemId);
  return (base?.type === 'gear' ? base.craft?.dc ?? 0 : 0) + (harder.value ? 10 : 0);
});
const checkSkillTotal = computed(() => magic.value ? selectedSkill.value?.total ?? null : alchemyTotal.value);
function take10() {
  if (checkSkillTotal.value !== null) total.value = String(10 + checkSkillTotal.value);
}
const totalValue = computed(() => /^[-+−]?\d+$/.test(total.value.trim()) ? Number(total.value.trim().replace('−', '-')) : Number.NaN);
const totalProblem = ref('');
function clearCheck() { total.value = ''; totalProblem.value = ''; }
function logDay() {
  if (blocker.value) return;
  run(logMagicDay(props.catalog, props.choices, props.result, mode.value));
}
function recordMagic() {
  if (!selectedSkill.value) return;
  const outcome = finishMagic(props.catalog, props.choices, props.result, { skillId: selectedSkill.value.id, total: totalValue.value }, ids());
  totalProblem.value = outcome.ok ? '' : outcome.message;
  if (outcome.ok && run(outcome)) clearCheck();
}
function recordAlchemy(instant = false) {
  const outcome = alchemyCheck(props.catalog, props.choices, { period: period.value, harder: harder.value, total: totalValue.value, instant }, ids());
  totalProblem.value = outcome.ok ? '' : outcome.message;
  if (outcome.ok && run(outcome)) clearCheck();
}
const confirming = ref(false);
function abandon() {
  confirming.value = false;
  run(abandonProject(props.catalog, props.choices, ids()));
}
const outcomeLabels = { crafted: 'Crafted', failed: 'Failed', cursed: 'Cursed', abandoned: 'Abandoned' } as const;
const when = (at: string) => new Date(at).toLocaleDateString();
</script>

<template>
  <div class="editor-heading">
    <div><h1 id="character-view-heading" tabindex="-1">Craft</h1></div>
  </div>
  <p v-if="inventory" class="craft-gold"><strong>Gold: {{ formatCoins(inventory.coins) }}</strong></p>
  <p v-else class="craft-gold">Set starting gold on the <a :href="inventoryHref">Inventory page</a> first.</p>
  <p class="section-note craft-note">Cauldron doesn't track the calendar. Craft at most one magic item a day, and log work only on days you spend crafting.</p>
  <p v-if="error" class="error" role="alert">{{ error }}</p>

  <section v-if="project" class="form-section equipment-block craft-project" aria-labelledby="craft-project-heading">
    <h2 id="craft-project-heading">{{ label }}</h2>
    <template v-if="magic">
      <p class="craft-progress-text">{{ magic.hoursDone }} of {{ magic.hoursNeeded }} hours</p>
      <progress :value="hoursDone" :max="hoursNeeded" :aria-label="`Progress on ${label}`" />
      <dl class="customizer-summary">
        <div><dt>Materials paid</dt><dd>{{ materialsPaid }}</dd></div>
        <div><dt>Check DC</dt><dd>{{ magicDc }}</dd></div>
      </dl>
      <form v-if="!worked" class="craft-form" @submit.prevent="logDay">
        <fieldset class="field">
          <legend>Log a crafting day</legend>
          <label class="check-row"><input v-model="mode" type="radio" name="craft-day" value="downtime" /> Downtime · {{ dayHours.downtime }} hours</label>
          <label class="check-row"><input v-model="mode" type="radio" name="craft-day" value="adventuring" /> Adventuring · {{ dayHours.adventuring }} hours of work</label>
        </fieldset>
        <p v-if="blocker" class="error" role="alert">{{ blocker }}</p>
        <div class="equipment-actions">
          <button id="craft-log-day" type="submit" class="button button-primary" :disabled="!!blocker">Log a crafting day</button>
        </div>
      </form>
      <form v-else class="craft-form" @submit.prevent="recordMagic">
        <fieldset class="field">
          <legend>Skill</legend>
          <label v-for="option in projectSkills" :key="option.id" class="check-row">
            <input type="radio" name="craft-skill" :value="option.id" :checked="selectedSkill?.id === option.id" @change="skillId = option.id" />
            {{ option.name }} {{ signed(option.total) }}
          </label>
        </fieldset>
        <div class="field">
          <label for="craft-total">Check total</label>
          <input id="craft-total" v-model="total" type="text" inputmode="numeric" autocomplete="off" placeholder="17" />
        </div>
        <p v-if="totalProblem" class="error" role="alert">{{ totalProblem }}</p>
        <div class="equipment-actions">
          <button id="craft-take-10" type="button" class="button button-secondary" :disabled="checkSkillTotal === null" @click="take10">Take 10</button>
          <button id="craft-record" type="submit" class="button button-primary">Record check</button>
        </div>
      </form>
    </template>
    <template v-else-if="gunProject">
      <p class="craft-progress-text">{{ gunProject.daysDone }} of {{ gunProject.daysNeeded }} {{ gunProject.daysNeeded === 1 ? 'day' : 'days' }}</p>
      <progress :value="gunProject.daysDone" :max="gunProject.daysNeeded" :aria-label="`Progress on ${label}`" />
      <dl class="customizer-summary">
        <div><dt>Materials paid</dt><dd>{{ materialsPaid }}</dd></div>
      </dl>
      <p v-if="blocker" class="error" role="alert">{{ blocker }}</p>
      <div class="equipment-actions">
        <button id="craft-log-gun-day" type="button" class="button button-primary" :disabled="Boolean(blocker)" @click="logGunDay">Log a day of work</button>
      </div>
    </template>
    <template v-else-if="alchemyProject">
      <p class="craft-progress-text">{{ formatCoins(alchemyProject.progressCp) }} of {{ formatCoins(alchemyProject.targetCp) }}</p>
      <progress :value="alchemyProject.progressCp" :max="alchemyProject.targetCp" :aria-label="`Progress on ${label}`" />
      <dl class="customizer-summary">
        <div><dt>Materials paid</dt><dd>{{ materialsPaid }}</dd></div>
        <div><dt>Checks made</dt><dd>{{ alchemyProject.checks }}</dd></div>
        <div><dt>Check DC</dt><dd>{{ alchemyDc }}</dd></div>
      </dl>
      <form class="craft-form" @submit.prevent="recordAlchemy()">
        <fieldset class="field">
          <legend>Period</legend>
          <label class="check-row"><input id="craft-period-week" v-model="period" type="radio" name="craft-period" value="week" /> A week of work</label>
          <label class="check-row"><input id="craft-period-day" v-model="period" type="radio" name="craft-period" value="day" /> A day of work</label>
        </fieldset>
        <label class="check-row"><input id="craft-harder" v-model="harder" type="checkbox" /> Harder (+10 DC, faster progress)</label>
        <div class="field">
          <label for="craft-total">Check total</label>
          <input id="craft-total" v-model="total" type="text" inputmode="numeric" autocomplete="off" placeholder="17" />
          <p class="section-note">Craft (alchemy) {{ signed(alchemyTotal) }}</p>
        </div>
        <p v-if="totalProblem" class="error" role="alert">{{ totalProblem }}</p>
        <div class="equipment-actions">
          <button id="craft-take-10" type="button" class="button button-secondary" :disabled="alchemyTotal === null" @click="take10">Take 10</button>
          <button id="craft-record" type="submit" class="button button-primary">Record check</button>
          <button v-if="result.progression.ownedFeatureIds.has('alchemist-instant-alchemy') && alchemyProject?.quantity === 1" type="button" class="button button-secondary" @click="recordAlchemy(true)">Make in one full-round action (DC {{ alchemyDc - (harder ? 10 : 0) }})</button>
        </div>
      </form>
    </template>
    <div class="equipment-actions craft-abandon">
      <button id="craft-abandon" type="button" class="button button-secondary" @click="confirming = true">Abandon project</button>
    </div>
  </section>

  <template v-else>
    <section v-if="forms.length" class="form-section equipment-block" aria-labelledby="craft-magic-heading">
      <h2 id="craft-magic-heading">Potions, scrolls and wands</h2>
      <form class="craft-form" @submit.prevent="startMagicProject">
        <fieldset class="field">
          <legend>Make a</legend>
          <label v-for="option in forms" :key="option" class="check-row">
            <input :id="`craft-form-${option}`" v-model="form" type="radio" name="craft-form" :value="option" /> {{ formLabels[option] }}
          </label>
        </fieldset>
        <div v-if="classes.length > 1" class="field">
          <label for="craft-class">Class</label>
          <select id="craft-class" v-model="classId">
            <option v-for="option in classes" :key="option.id" :value="option.id">{{ option.name }}</option>
          </select>
        </div>
        <div class="field">
          <label for="craft-spell">Spell</label>
          <SearchableSelect id="craft-spell" v-model="spellId" search-label="Search spells" placeholder="Choose a spell" :options="spellOptions" />
        </div>
        <div class="field">
          <label for="craft-caster-level">Caster level</label>
          <input id="craft-caster-level" v-model.number="casterLevel" type="number" :min="minLevel" :max="maxLevel" step="1" inputmode="numeric" />
          <p v-if="levelProblem" class="error" role="alert">{{ levelProblem }}</p>
          <p v-else-if="chosen" class="section-note">From {{ minLevel }} to {{ maxLevel }}.</p>
        </div>
        <div class="field">
          <label for="craft-components">Costly material components</label>
          <input id="craft-components" v-model="componentText" type="text" inputmode="decimal" autocomplete="off" placeholder="0 gp" />
          <p v-if="fromInventory" class="section-note">From your inventory: {{ fromInventory }}</p>
          <p v-if="componentsHint" class="section-note">Components: {{ componentsHint }}</p>
          <p v-if="unparsedComponentCost(componentsHint)" class="section-note">Enter the component cost your GM sets.</p>
          <p v-if="!componentParsed.ok" class="error" role="alert">{{ componentParsed.message }}</p>
        </div>
        <label v-if="!quick" class="check-row"><input id="craft-accelerate" v-model="accelerate" type="checkbox" /> Accelerate (+5 DC, half the time)</label>
        <dl class="customizer-summary">
          <div><dt>Market price</dt><dd>{{ quote ? formatCoins(quote.basePrice) : '—' }}</dd></div>
          <div><dt>Materials</dt><dd>{{ quote ? formatCoins(quote.materialsCp) : '—' }}</dd></div>
          <div><dt>Time</dt><dd>{{ quote ? `${quote.hoursNeeded} hours` : '—' }}</dd></div>
          <div><dt>Check DC</dt><dd>{{ quote ? `${quote.dc} · ${skillNames}` : '—' }}</dd></div>
        </dl>
        <p v-if="magicReason" class="section-note craft-reason">{{ magicReason }}</p>
        <div class="equipment-actions">
          <button id="craft-start-magic" type="submit" class="button button-primary" :disabled="!!magicReason">
            {{ activeForm ? formVerbs[activeForm].start : 'Start' }}<template v-if="quote"> · pay {{ formatCoins(quote.materialsCp) }}</template>
          </button>
        </div>
      </form>
    </section>

    <section class="form-section equipment-block" aria-labelledby="craft-alchemy-heading">
      <h2 id="craft-alchemy-heading">Alchemy</h2>
      <p v-if="result.progression.ownedFeatureIds.has('alchemist-alchemy') || result.progression.ownedFeatureIds.has('investigator-alchemy')" class="section-note">The check for making alchemical gear includes your Alchemist or Investigator level as a competence bonus, respecting other competence bonuses. Potion identification is a separate Craft (alchemy) check, resolved at the table.</p>
      <form class="craft-form" @submit.prevent="startAlchemyProject">
        <div class="field">
          <label for="craft-item">Item</label>
          <select id="craft-item" v-model="itemId">
            <option v-for="option in items" :key="option.id" :value="option.id">{{ option.name }} · DC {{ option.craft?.dc }}</option>
          </select>
        </div>
        <div class="field">
          <label for="craft-quantity">Quantity</label>
          <input id="craft-quantity" v-model.number="quantity" type="number" min="1" max="99" step="1" inputmode="numeric" />
        </div>
        <dl class="customizer-summary">
          <div><dt>Price</dt><dd>{{ alchemy ? formatCoins(alchemy.targetCp) : '—' }}</dd></div>
          <div><dt>Materials</dt><dd>{{ alchemy ? formatCoins(alchemy.materialsCp) : '—' }}</dd></div>
          <div><dt>Check DC</dt><dd>{{ alchemy ? `${alchemy.dc} · Craft (alchemy) ${signed(alchemyTotal)}` : '—' }}</dd></div>
        </dl>
        <p class="section-note">You need alchemical equipment. An alchemist's lab in your inventory adds +2.</p>
        <p v-if="alchemyReason" class="section-note craft-reason">{{ alchemyReason }}</p>
        <div class="equipment-actions">
          <button id="craft-start-alchemy" type="submit" class="button button-primary" :disabled="!!alchemyReason">
            Start<template v-if="alchemy"> · pay {{ formatCoins(alchemy.materialsCp) }}</template>
          </button>
        </div>
      </form>
    </section>
  </template>

  <section v-if="ownsGunsmithing" class="form-section equipment-block" aria-labelledby="craft-gunsmithing-heading">
    <h2 id="craft-gunsmithing-heading">Gunsmithing</h2>
    <form v-if="!project" class="craft-form" @submit.prevent="startGunProject">
      <div class="field">
        <label for="craft-gun-item">Item</label>
        <select id="craft-gun-item" v-model="gunId">
          <option v-for="option in gunItems" :key="option.id" :value="option.id">{{ option.name }}</option>
        </select>
      </div>
      <div class="field">
        <label for="craft-gun-quantity">Quantity</label>
        <input id="craft-gun-quantity" v-model.number="gunQuantity" type="number" min="1" max="999" step="1" inputmode="numeric" />
      </div>
      <dl class="customizer-summary">
        <div><dt>Price</dt><dd>{{ gunQuote ? formatCoins(gunQuote.priceCp) : '—' }}</dd></div>
        <div><dt>Materials</dt><dd>{{ gunQuote ? formatCoins(gunQuote.materialsCp) : '—' }}</dd></div>
        <div><dt>Time</dt><dd>{{ gunQuote ? (gunQuote.discretion ? "At your GM's discretion." : `${gunQuote.days} ${gunQuote.days === 1 ? 'day' : 'days'}`) : '—' }}</dd></div>
      </dl>
      <p v-if="gunQuote?.discretion" class="section-note">Advanced firearms and metal cartridges are made at your GM's discretion.</p>
      <p v-if="gunReason" class="section-note craft-reason">{{ gunReason }}</p>
      <div class="equipment-actions">
        <button id="craft-start-gun" type="submit" class="button button-primary" :disabled="!!gunReason">
          Start<template v-if="gunQuote"> · pay {{ formatCoins(gunQuote.materialsCp) }}</template>
        </button>
      </div>
    </form>
    <template v-if="!project && batteredGuns.length">
      <h3 class="group-heading">Restore a battered firearm</h3>
      <p class="section-note">One day of work and {{ formatCoins(gunsmithUpgradePrice) }} in materials restores it to masterwork quality.</p>
      <p v-if="restoreReason" class="section-note craft-reason">{{ restoreReason }}</p>
      <ul class="equipment-list">
        <li v-for="entry in batteredGuns" :key="entry.key" class="inventory-row">
          <strong>{{ customName(catalog, entry) }}</strong>
          <button type="button" class="button button-secondary" :disabled="Boolean(restoreReason)" @click="startRestore(entry.key)">Start restoration</button>
        </li>
      </ul>
    </template>
    <h3 class="group-heading">Repair a broken firearm</h3>
    <p v-if="!brokenGuns.length" class="section-note">No broken firearms.</p>
    <ul v-else class="equipment-list">
      <li v-for="{ entry, name } in brokenGuns" :key="entry.key" class="inventory-row">
        <div class="equipment-name"><strong>{{ name }}</strong><span class="section-note">× {{ entry.quantity }}</span></div>
        <button :id="`craft-repair-${entry.key}`" type="button" class="button button-secondary" :disabled="!hasKit"
          @click="repair(entry.key)">Repair</button>
      </li>
    </ul>
    <p v-if="brokenGuns.length && !hasKit" class="section-note craft-reason">{{ kitMessage }}</p>
  </section>

  <section v-if="inventory" class="form-section equipment-block" aria-labelledby="craft-harvest-heading">
    <h2 id="craft-harvest-heading">Harvest poison</h2>
    <p class="section-note">Take doses from a dead creature, a hazard or a living creature. They stay potent for 24 hours; Preserve them on the <a :href="inventoryHref">Inventory page</a>.</p>
    <div class="equipment-actions">
      <button id="craft-harvest" type="button" class="button button-secondary" @click="harvestDialog?.open()">Harvest poison</button>
    </div>
  </section>

  <section v-if="history.length" class="form-section equipment-block craft-history" aria-labelledby="craft-history-heading">
    <h2 id="craft-history-heading">Finished projects</h2>
    <ul class="equipment-list">
      <li v-for="record in history" :key="record.id">{{ record.label }} · {{ outcomeLabels[record.outcome] }} · {{ when(record.at) }}</li>
    </ul>
  </section>

  <HarvestPoisonDialog ref="harvestDialog" :catalog="catalog" :poison-use="poisonUse" :improved="result.progression.ownedFeatIds.has('improved-natural-poison-harvester')"
    @harvest="takeHarvest" @exposed="addExposure" />
  <SheetDialog v-if="confirming && project" title="Abandon project" label-id="craft-abandon-title" @close="confirming = false">
    <div class="sheet-form">
      <p>Abandon {{ label }}? The materials ({{ materialsPaid }}) are lost.</p>
    </div>
    <template #footer>
      <button type="button" class="button button-primary" @click="abandon">Abandon</button>
      <button type="button" class="button button-secondary" data-autofocus @click="confirming = false">Keep crafting</button>
    </template>
  </SheetDialog>
</template>
