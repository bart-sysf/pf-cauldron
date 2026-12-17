<script setup lang="ts">
import { computed } from 'vue';
import type { WeaponLine } from '../engine/equipment';
import { tone } from './useCombat';
import { useExplainTrigger } from './useExplain';
import { signed } from './useTable';

const props = defineProps<{
  line: WeaponLine;
  /** The same weapon with no states or table effects. */
  plain?: WeaponLine;
  sneak?: string;
  /** A carried weapon: compact, with a Draw button. */
  carried?: boolean;
  /** Poison on this weapon or its ammunition: the entry key and the text to show. */
  poisons?: { key: string; text: string }[];
}>();
const emit = defineEmits<{ draw: []; broken: [on: boolean, cause?: 'misfire']; 'poison-used': [key: string]; 'poison-wiped': [key: string]; 'edge-used': [] }>();
const { active: explains, open: explain } = useExplainTrigger();
function press() {
  if (explains.value) explain(`weapon:${props.line.key}`);
}
const mark = computed(() => ({ 'explain-mark': explains.value }));

const categoryNames = { unarmed: 'Unarmed', light: 'Light', 'one-handed': 'One-handed', 'two-handed': 'Two-handed', ranged: 'Ranged' } as const;
const attackText = computed(() => props.line.attacks.map(signed).join('/'));
const attackTone = computed(() => tone(props.line.hit, props.plain?.hit));
const damageTone = computed(() => tone(props.line.damageBonus, props.plain?.damageBonus));
const sub = computed(() => `${categoryNames[props.line.category]} · ${props.line.damageType}`);
const details = computed(() => [props.line.critical, props.line.range ? `${props.line.range} ft` : ''].filter(Boolean).join(' · '));
const without = computed(() => props.plain && (props.plain.hit !== props.line.hit || props.plain.damage !== props.line.damage)
  ? `${signed(props.plain.hit)}, ${props.plain.damage} without effects` : '');
const ammo = computed(() => {
  const entry = props.line.ammo;
  if (!entry) return '';
  return entry.quantity === 'free' ? `${entry.name}: free (house rule)` : entry.quantity === 0 ? `${entry.name}: none carried` : `${entry.name} ×${entry.quantity}`;
});
const unavailable = computed(() => props.line.blocked !== undefined);
const actions = computed(() => props.carried ? [] : props.line.actions ?? []);
function pressAction(id: string) {
  if (explains.value) explain(`weapon:${props.line.key}|${id}`);
}
const f = computed(() => props.line.firearm);
</script>

<template>
  <li class="weapon" :class="{ 'weapon-carried': carried, 'weapon-hand': !carried, blocked: unavailable }">
    <component :is="explains ? 'button' : 'div'" class="weapon-main" :type="explains ? 'button' : undefined" :aria-haspopup="explains ? 'dialog' : undefined" @click="press">
      <span class="weapon-name">{{ line.name }}<small>{{ sub }}</small></span>
      <template v-if="carried">
        <span class="weapon-quiet">
          <span :class="[attackTone, unavailable ? undefined : mark]">{{ unavailable ? 'Unavailable' : signed(line.hit) }}</span> · <span :class="[damageTone, mark]">{{ line.damage }}</span><template v-if="line.multiplier"> ×{{ line.multiplier }}</template>
        </span>
        <small class="weapon-sub-line">{{ details }}</small>
      </template>
      <template v-else>
        <span class="weapon-attack" :class="[attackTone, unavailable ? undefined : mark]">{{ unavailable ? 'Unavailable' : attackText }}</span>
        <span class="weapon-damage"><span :class="[damageTone, mark]">{{ line.damage }}</span><template v-if="line.multiplier"> ×{{ line.multiplier }}</template> · {{ details }}</span>
      </template>
    </component>
    <button v-if="carried" type="button" class="button button-secondary draw-button" :aria-label="`Draw ${line.name}`" @click="emit('draw')">Draw</button>
    <p v-if="unavailable" class="weapon-note">{{ line.blocked }}</p>
    <p v-else-if="without" class="weapon-note">{{ without }}</p>
    <p v-if="ammo" class="weapon-note">{{ ammo }}</p>
    <div v-for="action in actions" :key="action.id" class="weapon-action" data-testid="weapon-action">
      <p class="weapon-note">
        <strong>{{ action.name }}</strong>
        <template v-if="action.attack !== undefined"> <component :is="explains ? 'button' : 'span'" :type="explains ? 'button' : undefined" :class="mark" data-testid="action-attack" @click="pressAction(action.id)">{{ signed(action.attack) }}</component></template>
        <template v-if="action.damage"> · <component :is="explains ? 'button' : 'span'" :type="explains ? 'button' : undefined" :class="mark" data-testid="action-damage" @click="pressAction(action.id)">{{ action.damage }}</component></template>
      </p>
      <p v-if="action.note" class="weapon-note">{{ action.note }}</p>
    </div>
    <div v-if="f" class="weapon-firearm" data-testid="weapon-firearm">
      <p class="weapon-note">Misfire {{ f.misfire }} · Capacity {{ f.capacity }}</p>
      <p v-if="f.range" class="weapon-note">{{ f.range }}</p>
      <p class="weapon-note">{{ f.load }}</p>
      <ul v-if="f.loads.length" class="weapon-note-list">
        <li v-for="row in f.loads" :key="row.name">{{ row.name }} ×{{ row.quantity }} · misfire {{ row.misfire }}<template v-if="row.load"> · {{ row.load }}</template></li>
      </ul>
      <p v-else-if="f.usesAmmo" class="weapon-note">No firearm ammunition carried</p>
      <p v-if="f.powder" class="weapon-note">Black powder: {{ f.powder.doses }} doses ({{ f.powder.shots }} shots)</p>
      <ul v-if="f.notes.length" class="weapon-note-list"><li v-for="note in f.notes" :key="note">{{ note }}</li></ul>
      <p v-if="f.breakCause === 'misfire'" class="weapon-note">Broken by misfire</p>
      <div class="equipment-actions">
        <button type="button" class="button button-secondary" data-testid="weapon-broken" :aria-pressed="f.broken"
          @click="emit('broken', !f.broken)">{{ f.broken ? 'Mark repaired' : 'Mark broken' }}</button>
        <button v-if="f.breakCause !== 'misfire'" type="button" class="button button-secondary" @click="emit('broken', true, 'misfire')">Mark misfire</button>
      </div>
    </div>
    <div v-for="poison in poisons ?? []" :key="poison.key" class="weapon-poison">
      <p class="weapon-note"><strong>{{ poison.text }}</strong></p>
      <p class="weapon-note">A natural 1 exposes you and uses up the poison.</p>
      <div class="equipment-actions">
        <button type="button" class="button button-secondary" @click="emit('poison-used', poison.key)">Hit: poison used</button>
        <button type="button" class="button button-secondary" @click="emit('poison-wiped', poison.key)">Wipe off</button>
      </div>
    </div>
    <div v-if="line.razor && !carried" class="weapon-razor" data-testid="weapon-razor">
      <p class="weapon-note">Razor-sharp edge {{ line.razor.left }} / {{ line.razor.max }}</p>
      <div class="equipment-actions">
        <button type="button" class="button button-secondary" :disabled="line.razor.left < 1" @click="emit('edge-used')">Edge used</button>
      </div>
    </div>
    <p v-if="sneak" class="weapon-note">{{ sneak }}</p>
    <ul v-if="line.notes.length && !carried" class="weapon-note-list"><li v-for="note in line.notes" :key="note">{{ note }}</li></ul>
  </li>
</template>
