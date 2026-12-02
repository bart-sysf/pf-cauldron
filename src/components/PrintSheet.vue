<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref, shallowRef } from 'vue';
import { loadSpellTexts, type SpellText } from '../catalog/spell-texts-client';
import type { Catalog } from '../catalog/types';
import type { CharacterChoices } from '../engine/character';
import { printSheet, type PrintOptions } from '../engine/print-sheet';

const props = defineProps<{ catalog: Catalog; choices: CharacterChoices; backHref?: string }>();
const emit = defineEmits<{ close: [] }>();

const base = printSheet(props.catalog, props.choices, { spells: false, gear: false, companion: false, spellText: false });
const options = reactive<PrintOptions>({ ...base.available, spellText: false });
const texts = shallowRef<Map<string, SpellText>>();
const textStatus = ref<'idle' | 'loading' | 'ready' | 'failed'>('idle');
const sheet = computed(() => printSheet(props.catalog, props.choices, options, texts.value));
const hasSpells = computed(() => base.available.spells);
const showSpells = computed(() => options.spells && sheet.value.casters.length > 0);

async function loadTexts() {
  if (textStatus.value !== 'idle') return;
  textStatus.value = 'loading';
  try {
    texts.value = await loadSpellTexts();
    textStatus.value = 'ready';
  } catch {
    textStatus.value = 'failed';
  }
}
if (options.spells && hasSpells.value) void loadTexts();

let previousTitle = '';
onMounted(() => {
  previousTitle = document.title;
  document.title = `${sheet.value.name} · Character sheet · Cauldron`;
});
onUnmounted(() => { document.title = previousTitle; });

const print = () => window.print();
const speedText = (speed: { land: number; climb?: number; swim?: number; burrow?: number; fly?: number }) =>
  [`${speed.land} ft.`, ...(['climb', 'swim', 'burrow', 'fly'] as const).flatMap((mode) => speed[mode] ? [`${mode} ${speed[mode]} ft.`] : [])].join(', ');
const range = (count: number) => Array.from({ length: count }, (_, index) => index);
const levelLabel = (level: number) => level === 0 ? 'Level 0' : `Level ${level}`;
</script>

<template>
  <div class="print-options" role="region" aria-label="Print options">
    <h1>Print sheet</h1>
    <label v-if="base.available.spells"><input v-model="options.spells" type="checkbox" @change="options.spells && loadTexts()" /> Spells</label>
    <label v-if="base.available.gear"><input v-model="options.gear" type="checkbox" /> Gear and money</label>
    <label v-if="base.available.companion"><input v-model="options.companion" type="checkbox" /> Companion</label>
    <label v-if="base.available.spells && options.spells"><input v-model="options.spellText" type="checkbox" /> Full spell descriptions</label>
    <p class="print-status" role="status">
      <template v-if="textStatus === 'loading'">Loading spell details…</template>
      <template v-else-if="textStatus === 'failed'">Couldn't load spell details. The sheet prints spell names only.</template>
    </p>
    <a v-if="backHref" class="button button-secondary" :href="backHref">Back</a>
    <button v-else type="button" class="button button-secondary" @click="emit('close')">Back to sheet</button>
    <button type="button" class="button button-primary" :disabled="textStatus === 'loading'" @click="print">Print</button>
  </div>

  <article class="print-sheet" aria-label="Character sheet">
    <section class="print-block print-identity">
      <h1>{{ sheet.name }}</h1>
      <dl class="print-pairs">
        <div v-for="row in sheet.identity" :key="row.label"><dt>{{ row.label }}</dt><dd :class="{ 'print-blank': !row.value }">{{ row.value }}</dd></div>
      </dl>
    </section>

    <div class="print-core">
      <div class="print-column">
        <section class="print-block">
          <h2>Abilities</h2>
          <table class="print-table">
            <thead><tr><th scope="col">Ability</th><th scope="col">Score</th><th scope="col">Mod</th><th scope="col">Temp</th></tr></thead>
            <tbody>
              <tr v-for="ability in sheet.abilities" :key="ability.id">
                <th scope="row">{{ ability.name }}</th><td>{{ ability.score }}</td><td>{{ ability.modifier }}</td><td class="print-blank"></td>
              </tr>
            </tbody>
          </table>
        </section>

        <section class="print-block">
          <h2>Combat</h2>
          <p class="print-hp"><strong>HP</strong> {{ sheet.hp }}
            <span class="write-label">Current <span class="write-in"></span></span>
            <span class="write-label">Nonlethal <span class="write-in"></span></span>
            <span class="write-label">Temp <span class="write-in"></span></span>
          </p>
          <dl class="print-pairs print-grid">
            <div v-for="row in sheet.combat" :key="row.label"><dt>{{ row.label }}</dt><dd>{{ row.value }}</dd></div>
          </dl>
          <p v-if="sheet.armor" class="print-line">
            <strong>Armor</strong> check penalty {{ sheet.armor.checkPenalty }} · max Dex {{ sheet.armor.maxDex ?? '—' }} · spell failure {{ sheet.armor.spellFailure }}%
          </p>
          <ul v-if="sheet.situational.length" class="print-list"><li v-for="line in sheet.situational" :key="line">{{ line }}</li></ul>
          <ul v-if="sheet.defenses.length" class="print-list"><li v-for="line in sheet.defenses" :key="line">{{ line }}</li></ul>
        </section>
      </div>

      <section class="print-block print-skills">
        <h2>Skills</h2>
        <table class="print-table">
          <thead><tr><th scope="col"><span class="visually-hidden">Class skill</span></th><th scope="col">Skill</th><th scope="col">Ability</th><th scope="col">Ranks</th><th scope="col">Total</th></tr></thead>
          <tbody>
            <tr v-for="skill in sheet.skills" :key="skill.name">
              <td class="print-mark"><span v-if="skill.classSkill" aria-label="Class skill">●</span></td>
              <th scope="row">{{ skill.name }}<span v-if="skill.trainedOnly" aria-label="trained only">*</span>
                <span v-for="note in skill.notes" :key="note" class="print-note">{{ note }}</span></th>
              <td>{{ skill.ability }}</td><td>{{ skill.ranks }}</td><td>{{ skill.total }}</td>
            </tr>
          </tbody>
        </table>
        <p class="print-note">● class skill · * trained only</p>
      </section>

      <section class="print-block print-attacks">
        <h2>Attacks</h2>
        <p v-if="!sheet.attacks.length" class="print-note">None.</p>
        <table v-else class="print-table">
          <thead><tr><th scope="col">Weapon</th><th scope="col">Attack</th><th scope="col">Damage</th><th scope="col">Critical</th><th scope="col">Range</th><th scope="col">Type</th><th scope="col">Notes</th></tr></thead>
          <tbody>
            <tr v-for="(attack, index) in sheet.attacks" :key="index">
              <th scope="row">{{ attack.name }}<span v-if="attack.ammo" class="print-note">{{ attack.ammo }}</span></th>
              <td>{{ attack.attack }}</td><td>{{ attack.damage }}</td><td>{{ attack.critical }}</td><td>{{ attack.range }}</td><td>{{ attack.type }}</td><td>{{ attack.notes }}</td>
            </tr>
          </tbody>
        </table>
      </section>
    </div>

    <section class="print-block print-languages">
      <h2>Languages</h2>
      <p>{{ sheet.languages.length ? sheet.languages.join(', ') : '—' }}</p>
    </section>

    <section v-if="sheet.feats.length || sheet.features.length" class="print-features">
      <div v-if="sheet.feats.length" class="print-block">
        <h2>Feats</h2>
        <ul class="print-list"><li v-for="feat in sheet.feats" :key="feat.name"><strong>{{ feat.name }}</strong><template v-if="feat.note"> ({{ feat.note }})</template></li></ul>
      </div>
      <div v-for="group in sheet.features" :key="group.group" class="print-block">
        <h2>{{ group.group }}</h2>
        <div v-for="item in group.items" :key="item.name" class="print-feature">
          <p><strong>{{ item.name }}</strong><template v-if="item.type"> ({{ item.type }})</template>
            <template v-if="item.boxes"> <span v-for="box in range(item.boxes)" :key="box" class="tick" aria-hidden="true"></span><span class="visually-hidden">{{ item.boxes }} per day</span></template>
            <template v-if="item.meta"> · {{ item.meta }}</template></p>
          <p v-if="item.summary" class="print-note">{{ item.summary }}</p>
        </div>
      </div>
    </section>

    <section v-if="showSpells" class="print-spells">
      <div v-for="caster in sheet.casters" :key="caster.classId" class="print-block print-caster">
        <h2>{{ caster.name }} spells</h2>
        <p class="print-line">Caster level {{ caster.casterLevel }} · {{ caster.ability }}</p>
        <div v-for="row in caster.levels" :key="row.level" class="print-level">
          <h3>{{ levelLabel(row.level) }}
            <span v-if="row.atWill" class="print-note">at will</span>
            <template v-else>
              <span v-for="box in range(row.boxes)" :key="box" class="tick" aria-hidden="true"></span>
              <span v-for="(mark, at) in row.marks" :key="`${mark}${at}`" class="tick tick-mark" aria-hidden="true">{{ mark }}</span>
              <span class="visually-hidden">{{ row.boxes }} per day</span>
            </template>
            <span v-if="row.dc !== null" class="print-note">Save DC {{ row.dc }}</span></h3>
          <ul v-if="row.spells.length" class="print-list">
            <li v-for="({ spell, box }, at) in row.spells" :key="`${spell.id}${at}`">
              <span v-if="box" class="tick" aria-hidden="true"></span>
              <strong>{{ spell.name }}</strong><span v-if="spell.tag" class="print-note"> ({{ spell.tag }})</span>
              <span v-if="spell.school" class="print-note"> {{ spell.school }}</span>
              <span v-if="spell.line" class="print-note"> · {{ spell.line }}</span>
            </li>
          </ul>
        </div>
        <template v-if="caster.spellbook?.length">
          <h3>Spellbook</h3>
          <div v-for="book in caster.spellbook" :key="book.level" class="print-level">
            <p><strong>{{ levelLabel(book.level) }}</strong>: {{ book.spells.map(({ name }) => name).join(', ') }}</p>
          </div>
        </template>
      </div>
    </section>

    <section v-if="sheet.gear" class="print-block print-gear">
      <h2>Gear and money</h2>
      <p class="print-line"><strong>Coins</strong> {{ sheet.gear.coins }}</p>
      <div v-for="group in sheet.gear.groups" :key="group.label">
        <h3>{{ group.label }}</h3>
        <table class="print-table">
          <thead><tr><th scope="col">Item</th><th scope="col">Qty</th><th scope="col">Weight</th><th scope="col">Charges</th></tr></thead>
          <tbody>
            <tr v-for="(row, at) in group.rows" :key="at"><th scope="row">{{ row.name }}</th><td>{{ row.quantity }}</td><td>{{ row.weight }}</td><td>{{ row.charges ?? '' }}</td></tr>
          </tbody>
        </table>
      </div>
      <p class="print-line"><strong>Carried</strong> {{ sheet.gear.load.weight }} · {{ sheet.gear.load.category }} load · {{ sheet.gear.load.limits }}</p>
    </section>

    <section v-if="sheet.companion" class="print-block print-companion">
      <h2>Companion</h2>
      <p class="print-line"><strong>{{ sheet.companion.name }}</strong> · {{ sheet.companion.species }} · level {{ sheet.companion.level }}</p>
      <dl class="print-pairs print-grid">
        <div v-for="(ability, id) in sheet.companion.abilities" :key="id"><dt>{{ id.toUpperCase() }}</dt><dd>{{ ability.score }} ({{ ability.modifier >= 0 ? '+' : '' }}{{ ability.modifier }})</dd></div>
      </dl>
      <p class="print-hp"><strong>HP</strong> {{ sheet.companion.hp }}
        <span class="write-label">Current <span class="write-in"></span></span>
        <span class="write-label">Nonlethal <span class="write-in"></span></span>
        <span class="write-label">Temp <span class="write-in"></span></span>
      </p>
      <p class="print-line">AC {{ sheet.companion.ac }} · Touch {{ sheet.companion.touchAc }} · Flat-footed {{ sheet.companion.flatFootedAc }} · Initiative {{ sheet.companion.initiative >= 0 ? '+' : '' }}{{ sheet.companion.initiative }}</p>
      <p class="print-line">Fort {{ sheet.companion.saves.fort }} · Ref {{ sheet.companion.saves.ref }} · Will {{ sheet.companion.saves.will }} · BAB {{ sheet.companion.bab }} · CMB {{ sheet.companion.cmb }} · CMD {{ sheet.companion.cmd }}</p>
      <p class="print-line">Speed {{ speedText(sheet.companion.speed) }}</p>
      <p v-if="sheet.companion.attacks.length" class="print-line"><strong>Attacks</strong> {{ sheet.companion.attacks.map(({ text }) => text).join('; ') }}</p>
      <p v-if="sheet.companion.special.length" class="print-line"><strong>Special</strong> {{ sheet.companion.special.join(', ') }}</p>
      <p v-if="sheet.companion.skills.length" class="print-line"><strong>Skills</strong> {{ sheet.companion.skills.map(({ name, total }) => `${name} ${total >= 0 ? '+' : ''}${total}`).join(', ') }}</p>
      <p v-if="sheet.companion.feats.length" class="print-line"><strong>Feats</strong> {{ sheet.companion.feats.map(({ name }) => name).join(', ') }}</p>
    </section>

    <section v-if="sheet.appendix.length" class="print-appendix">
      <h2>Spell descriptions</h2>
      <article v-for="spell in sheet.appendix" :key="spell.id" class="print-block print-spell-text">
        <h3>{{ spell.name }}</h3>
        <p class="print-note"><template v-for="(stat, at) in spell.stats" :key="stat.label"><template v-if="at"> · </template><strong>{{ stat.label }}</strong> {{ stat.value }}</template></p>
        <p v-for="(paragraph, at) in spell.description" :key="at">{{ paragraph }}</p>
      </article>
    </section>

    <section class="print-block print-notes">
      <h2>Notes</h2>
      <div v-for="line in range(8)" :key="line" class="ruled"></div>
    </section>
  </article>
</template>
