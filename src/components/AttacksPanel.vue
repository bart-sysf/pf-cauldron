<script setup lang="ts">
import { computed, ref } from 'vue';
import { equip, setBroken } from '../engine/inventory';
import { customName } from '../engine/customization';
import type { WeaponLine } from '../engine/equipment';
import WeaponCard from './WeaponCard.vue';
import { type CombatProps } from './useCombat';
import { signed } from './useTable';
import { useTableUndo } from './useTableUndo';
import { clearPoison, poisonedText } from '../engine/poisons';
import { emptySession } from '../engine/character';
import { spendRazorEdge } from '../engine/session';

const props = defineProps<CombatProps>();
const { apply } = useTableUndo(props);

const weapons = computed(() => props.combat.equipment.weapons);
const plain = (line: WeaponLine) => props.combat.plain.weapons.find(({ key }) => key === line.key);
const inHand = computed(() => weapons.value.filter((line) => line.inHand));
const carried = computed(() => weapons.value.filter((line) => !line.inHand));
const two = computed(() => props.combat.equipment.twoWeapon);
const flanking = computed(() => Boolean(props.choices.session?.options?.flanking));

const sneakAttack = computed(() => props.result.features.find(({ id }) => id === 'rogue-sneak-attack' || id === 'ninja-sneak-attack'));
const sneakDice = computed(() => sneakAttack.value?.values.find(({ label }) => label === 'Extra damage')?.text);
const sneakNote = computed(() => props.catalog.features.find(({ id }) => id === sneakAttack.value?.id)?.combatNote ?? '');
const sneakRange = computed(() => sneakAttack.value?.values.find(({ label }) => label === 'Ranged limit')?.text ?? '30 ft');
function sneak(line: WeaponLine) {
  if (!sneakDice.value) return undefined;
  if (line.kind === 'melee' && flanking.value) return `Sneak attack +${sneakDice.value} (flanking)`;
  return `Sneak attack +${sneakDice.value} ${sneakNote.value}${line.kind === 'melee' ? '' : ` within ${sneakRange.value}`}`;
}

/** Investigator studied strike while Studying a target is on, with the owned studied-strike talents. */
const studiedStrikeTalents = ['blinding-strike', 'confusing-strike', 'deafening-strike', 'repositioning-strike',
  'sapping-offensive', 'sickening-offensive', 'stealing-strike', 'toppling-strike'].map((slug) => `investigator-talent-${slug}`);
const studiedDice = computed(() => props.result.states.some(({ id, active }) => id === 'studied-combat' && active)
  ? props.result.features.find(({ id }) => id === 'investigator-studied-strike')?.values.find(({ label }) => label === 'Extra damage')?.text
  : undefined);
const studiedTalents = computed(() => props.catalog.choiceOptions
  .filter(({ id }) => studiedStrikeTalents.includes(id) && props.result.progression.ownedFeatureIds.has(id)).map(({ name }) => name));
function studied(line: WeaponLine) {
  if (!studiedDice.value || line.kind !== 'melee') return undefined;
  return [`Studied strike +${studiedDice.value} (ends studied combat)`, ...studiedTalents.value].join(' · ');
}
const extraDamage = (line: WeaponLine) => [sneak(line), studied(line)].filter(Boolean).join(' · ') || undefined;

const bab = computed(() => props.combat.stats.bab);
const subtitle = computed(() => `BAB ${signed(bab.value)} · CMB ${signed(props.combat.stats.cmb)}`);

function draw(line: WeaponLine) {
  const inventory = props.choices.inventory;
  const key = line.key.replace(/:thrown$/, '');
  if (!inventory) return;
  const outcome = equip(inventory, props.catalog, key, line.grip);
  if (!outcome.ok) {
    props.session.message = outcome.message;
    return;
  }
  const entry = inventory.entries.find((candidate) => candidate.key === key);
  const name = entry ? customName(props.catalog, entry) : line.name;
  apply({ inventory: outcome.inventory }, `Drew ${name}${outcome.moved.length ? ` · ${outcome.moved.join(', ')} back to carried` : ''}`);
}
function setBrokenLine(line: WeaponLine, on: boolean, cause?: 'misfire') {
  const inventory = props.choices.inventory;
  const key = line.key.replace(/:(thrown|melee)$/, '');
  const entry = inventory?.entries.find((candidate) => candidate.key === key);
  if (!inventory || !entry) return;
  const outcome = setBroken(inventory, props.catalog, key, on, { key: crypto.randomUUID(), id: crypto.randomUUID(), at: new Date().toISOString() }, cause);
  if (!outcome.ok) {
    props.session.message = outcome.message;
    return;
  }
  const name = customName(props.catalog, entry);
  apply({ inventory: outcome.inventory }, cause ? `${name} misfired` : on ? `${name} is broken` : `${name} is repaired`);
}
/** Poison on the line's weapon, and on ammunition it fires that isn't stored. */
function poisonsFor(line: WeaponLine) {
  const inventory = props.choices.inventory;
  const entry = inventory?.entries.find((candidate) => candidate.key === line.key.replace(/:(thrown|melee)$/, ''));
  if (!inventory || !entry) return [];
  const own = entry.poisoned ? [{ key: entry.key, text: poisonedText(props.catalog, entry)! }] : [];
  const weapon = props.catalog.items.find(({ id }) => id === entry.itemId);
  if (weapon?.type !== 'weapon' || !weapon.ammo) return own;
  const ammo = inventory.entries.filter((candidate) => {
    const item = candidate.poisoned && candidate.location !== 'stored' ? props.catalog.items.find(({ id }) => id === candidate.itemId) : undefined;
    return item?.type === 'ammunition' && (item.id === weapon.ammo || item.countsAs === weapon.ammo);
  });
  return [...own, ...ammo.map((candidate) => ({
    key: candidate.key, text: `${customName(props.catalog, candidate)} ×${candidate.quantity} · ${poisonedText(props.catalog, candidate)}`,
  }))];
}
/** Spends one razor-sharp edge; rest restores them. */
function useEdge(line: WeaponLine) {
  const razor = line.razor;
  if (!razor || razor.left < 1) return;
  apply({ session: spendRazorEdge(props.choices.session ?? emptySession(), razor.key, razor.max) },
    `${line.name}: edge used · ${razor.left - 1} of ${razor.max} left`);
}
function endPoison(key: string, used: boolean) {
  const inventory = props.choices.inventory;
  const entry = inventory?.entries.find((candidate) => candidate.key === key);
  if (!inventory || !entry?.poisoned) return;
  const outcome = clearPoison(inventory, key);
  if (!outcome.ok) {
    props.session.message = outcome.message;
    return;
  }
  const poison = props.catalog.items.find(({ id }) => id === entry.poisoned!.itemId)?.name ?? 'The poison';
  apply({ inventory: outcome.inventory }, used ? `${poison} used up` : `Wiped ${poison} off ${customName(props.catalog, entry)}`);
}
const twoNote = computed(() => {
  const t = two.value;
  if (!t) return '';
  return `Full attack · ${t.feat ? 'Two-Weapon Fighting' : 'no Two-Weapon Fighting feat'}${t.light ? ', light off-hand' : ''}`;
});
const twoDamage = (line: WeaponLine) => `${line.damage} · ${line.critical}`;
const twoOpen = ref(false);
</script>

<template>
  <section class="table-panel attacks-panel" aria-labelledby="attacks-heading">
    <div class="panel-heading">
      <h2 id="attacks-heading">Attacks</h2>
      <span class="section-note">{{ subtitle }}</span>
    </div>
    <p v-if="combat.grapple" class="section-note">Grapple CMB {{ signed(combat.grapple.cmb) }} · king crab familiar</p>
    <p v-if="combat.masteredManeuver" class="section-note">Maneuver mastery · {{ combat.masteredManeuver.name }} CMB {{ signed(combat.masteredManeuver.cmb) }}</p>
    <p v-for="maneuver in combat.magusManeuvers" :key="maneuver.name" class="section-note">Maneuver Mastery · {{ maneuver.name }} CMB {{ signed(maneuver.cmb) }}</p>
    <p v-if="!weapons.length" class="section-note">No weapon in hand. Equip one on the Inventory page.</p>
    <ul class="weapon-list">
      <WeaponCard v-for="line in inHand" :key="line.key" :line="line" :plain="plain(line)" :sneak="extraDamage(line)" :poisons="poisonsFor(line)"
        @poison-used="(key) => endPoison(key, true)" @poison-wiped="(key) => endPoison(key, false)" @broken="(on, cause) => setBrokenLine(line, on, cause)"
        @edge-used="useEdge(line)" />
      <li v-if="two" class="weapon weapon-hand weapon-both" :class="{ blocked: two.blocked }">
        <button type="button" class="weapon-main" :aria-expanded="twoOpen" @click="twoOpen = !twoOpen">
          <span class="weapon-name">Both weapons<small>{{ twoNote }}</small></span>
          <span class="weapon-attack">{{ two.blocked ? 'Unavailable' : two.attacks.map(signed).join('/') }}</span>
          <span class="weapon-damage">{{ two.main.name }} + {{ two.off.name }}</span>
        </button>
        <p v-if="two.blocked" class="weapon-note">{{ two.blocked }}</p>
        <p class="weapon-note">Main: {{ two.main.name }} {{ twoDamage(two.main) }} {{ two.main.attacks.map(signed).join('/') }}</p>
        <p class="weapon-note">Off: {{ two.off.name }} {{ twoDamage(two.off) }} {{ two.off.attacks.map(signed).join('/') }}</p>
        <p class="weapon-note">Penalties {{ signed(two.penalties[0]) }} main, {{ signed(two.penalties[1]) }} off hand · off hand adds ½ Str to damage</p>
        <div v-if="twoOpen" class="weapon-breakdown">
          <ul>
            <li v-for="row in two.rows" :key="row.label"><span>{{ row.label }}</span><span>{{ signed(row.main) }} / {{ signed(row.off) }}</span></li>
          </ul>
        </div>
      </li>
    </ul>
    <template v-if="carried.length">
      <h3 class="skill-heading">Carried · draw first</h3>
      <ul class="weapon-list">
        <WeaponCard v-for="line in carried" :key="line.key" :line="line" :plain="plain(line)" :sneak="extraDamage(line)" :poisons="poisonsFor(line)" carried
          @poison-used="(key) => endPoison(key, true)" @poison-wiped="(key) => endPoison(key, false)" @draw="draw(line)" @broken="(on, cause) => setBrokenLine(line, on, cause)" />
      </ul>
      <p class="section-note">Drawing a weapon is a move action, or part of a move with BAB +1 or higher.</p>
    </template>
  </section>
</template>
