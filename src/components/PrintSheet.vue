<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref, shallowRef } from 'vue';
import { loadSpellTexts, type SpellText } from '../catalog/spell-texts-client';
import type { Catalog } from '../catalog/types';
import type { CharacterChoices } from '../engine/character';
import { printSheet, type PrintOptions } from '../engine/print-sheet';
import '../styles/print-sheet.css';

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
const version = __APP_VERSION__;
const today = new Date().toLocaleDateString();
const headerRows = computed<{ label: string; value: string; span?: number }[][]>(() => {
  const { header } = sheet.value;
  return [
    [
      { label: 'Player', value: '' }, { label: 'Level', value: header.level },
      { label: 'Race', value: header.race }, { label: 'Gender (Age)', value: header.genderAge },
      { label: 'Height (Size)', value: header.heightSize }, { label: 'Weight', value: header.weight },
    ],
    [{ label: 'Deity & Alignment', value: header.deityAlignment, span: 2 }, { label: 'Languages', value: header.languages, span: 4 }],
  ];
});
const skillColumns = computed(() => {
  const skills = sheet.value.printedSkills;
  const midpoint = Math.ceil(skills.length / 2);
  return [skills.slice(0, midpoint), skills.slice(midpoint)];
});
const combatBasics = computed(() => {
  const { basics } = sheet.value;
  return [
    { label: 'Max HP', value: basics.maxHp },
    { label: 'Wounds / HP Lost', value: '' },
    { label: 'Current HP', value: '' },
    { label: 'Initiative', value: basics.initiative },
    { label: 'Speed', value: basics.speed },
    { label: 'DR', value: basics.dr },
  ];
});
const acTotals = computed(() => [
  { label: 'AC', value: sheet.value.ac.total },
  { label: 'Touch', value: sheet.value.ac.touch },
  { label: 'Flat', value: sheet.value.ac.flat },
]);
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
    <section class="print-block">
      <h1>{{ sheet.name }}</h1>
      <table class="identity">
        <tbody>
          <template v-for="(row, index) in headerRows" :key="index">
            <tr><td v-for="field in row" :key="field.label" class="val" :colspan="field.span">{{ field.value }}</td></tr>
            <tr><td v-for="field in row" :key="field.label" class="topline" :colspan="field.span">{{ field.label }}</td></tr>
          </template>
        </tbody>
      </table>
    </section>

    <div class="two-col core-grid">
      <section class="print-block">
        <h2>Ability Scores</h2>
        <div class="three-col">
          <div v-for="ability in sheet.abilities" :key="ability.id" class="stat-box">
            <span class="sname">{{ ability.id }}</span>
            <span class="score">{{ ability.score }}</span>
            <span class="mod">{{ ability.modifier }}</span>
          </div>
        </div>
      </section>

      <section class="print-block">
        <h2>Combat Basics</h2>
        <div class="three-col">
          <div v-for="basic in combatBasics" :key="basic.label"
            :class="[basic.label === 'Initiative' ? 'mini-inv' : 'mini', { 'manual-hp': !basic.value }]">
            <span class="mname">{{ basic.label }}</span>
            <span class="mval">{{ basic.value }}</span>
          </div>
        </div>
      </section>

      <section class="print-block print-saves">
        <h2>Saves</h2>
        <table class="border">
          <thead><tr><th scope="col">Save</th><th scope="col">Total</th><th scope="col">Base</th><th scope="col">Ability</th><th scope="col">Misc</th></tr></thead>
          <tbody>
            <tr v-for="save in sheet.saves" :key="save.name">
              <th scope="row">{{ save.name }}<small>{{ save.ability }}</small></th>
              <td class="val shaded">{{ save.total }}</td><td>{{ save.base }}</td><td>{{ save.abilityMod }}</td><td>{{ save.misc }}</td>
            </tr>
          </tbody>
        </table>
        <div class="note-box">
          <strong>Conditional saves</strong>
          <p v-for="(note, index) in sheet.saveNotes" :key="index">{{ note }}</p>
        </div>
      </section>

      <section class="print-block">
        <h2>Notes</h2>
        <div v-for="line in 4" :key="line" class="ruled"></div>
      </section>
    </div>

    <section class="print-block">
      <h2>Defense &amp; Attacks</h2>
      <div class="ac-equation">
        <template v-for="(stat, index) in acTotals" :key="stat.label">
          <span v-if="index" class="ac-op">:</span>
          <div :class="['ac-component', { shaded: index === 0 }]">
            <span class="acl">{{ stat.label }}</span><span class="acv">{{ stat.value }}</span>
          </div>
        </template>
        <span class="ac-op">=</span>
        <div class="ac-component"><span class="acl">Base</span><span class="acv">10</span></div>
        <template v-for="(part, index) in sheet.ac.parts" :key="index">
          <span class="ac-term">
            <span class="ac-op">+</span>
            <span class="ac-component"><span class="acl">{{ part.label }}</span><span class="acv">{{ part.value }}</span></span>
          </span>
        </template>
      </div>
      <p class="help-text">
        <b>Touch AC</b> ignores Armor, Shield, and Natural Armor —
        <b>Flat-footed AC</b> ignores Dexterity and Dodge —
        <b>Deflection</b> and <b>Size</b> apply to all three —
        * Armor bonus reduced by check penalty if not proficient —
        Max Dex cap limits Dex bonus when wearing armor
      </p>
      <div class="attack-row">
        <div v-for="stat in sheet.attackRow" :key="stat.label" class="mini">
          <span class="mname">{{ stat.label }}</span><span class="mval">{{ stat.value }}</span>
        </div>
      </div>
      <p class="help-text">
        <b>CMB</b> = BAB + Str + Size — <b>CMD</b> = 10 + BAB + Str + Dex + Size —
        <b>SR</b>: attacker rolls d20 + caster level ≥ SR to affect you
      </p>
    </section>

    <section class="print-block print-skills">
      <h2>Skills</h2>
      <div class="two-col">
        <table v-for="(skills, column) in skillColumns" :key="column" class="border">
          <thead><tr><th scope="col">Skill</th><th scope="col">Total</th><th scope="col">Ranks</th><th scope="col">Misc</th></tr></thead>
          <tbody>
            <tr v-for="skill in skills" :key="skill.name">
              <th scope="row" :class="{ 'class-skill': skill.classSkill }">
                <span v-if="skill.untrained" aria-label="usable untrained">◆</span>{{ skill.name }}<span v-if="skill.armorCheck" aria-label="armor check penalty applies">*</span>
                <small>{{ skill.ability }} ({{ skill.abilityMod }})</small>
              </th>
              <td class="val shaded">{{ skill.total }}</td><td>{{ skill.ranks }}</td><td>{{ skill.misc }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="help-text"><b>Bold</b> = class skill with rank (+3 bonus) &nbsp; ◆ = usable untrained &nbsp; * = armor check penalty applies</p>
      <div class="note-box">
        <strong>Conditional skills</strong>
        <p v-for="(note, index) in sheet.skillNotes" :key="index">{{ note }}</p>
      </div>
    </section>

    <div class="two-col">
      <section class="print-block">
        <h2>Special Abilities</h2>
        <p v-if="!sheet.features.length">None.</p>
        <table v-else class="feature-table">
          <tbody>
            <template v-for="group in sheet.features" :key="group.group">
              <tr v-for="(item, index) in group.items" :key="index">
                <td>
                  <strong>{{ item.name }}</strong><template v-if="item.type"> ({{ item.type }})</template>
                  <em class="src"> [{{ group.group }}]</em>
                  <div v-if="item.summary">{{ item.summary }}</div>
                </td>
                <td class="feature-uses">
                  <template v-if="item.boxes">
                    <div>{{ item.ki ? item.uses : `Uses/day ${item.boxes}` }}</div>
                    <span v-for="box in item.boxes" :key="box" class="tick" aria-hidden="true"></span>
                    <span class="visually-hidden">{{ item.ki ? item.uses : `${item.boxes} per day` }}</span>
                  </template>
                  <template v-else>{{ item.uses }}</template>
                </td>
              </tr>
            </template>
          </tbody>
        </table>
      </section>
      <section class="print-block">
        <h2>Feats</h2>
        <p v-if="!sheet.feats.length">None.</p>
        <ul v-else class="feat-list">
          <li v-for="(feat, index) in sheet.feats" :key="index"><strong>{{ feat.name }}</strong><template v-if="feat.note"> ({{ feat.note }})</template></li>
        </ul>
      </section>
    </div>
    <section class="print-block note-box">
      <strong>Conditional combat</strong>
      <p v-for="(note, index) in sheet.combatNotes" :key="index">{{ note }}</p>
    </section>

    <section class="print-block">
      <h2>Weapons</h2>
      <p v-if="!sheet.weapons.length">None.</p>
      <div v-else class="table-scroll">
        <table class="border weapon-table">
          <thead><tr><th scope="col">Weapon</th><th scope="col">Type</th><th scope="col">Attack</th><th scope="col">Damage</th><th scope="col">Critical</th><th scope="col">Range</th></tr></thead>
          <tbody v-for="(weapon, index) in sheet.weapons" :key="index" class="weapon-lines">
            <tr>
              <th scope="row"><strong>{{ weapon.name }}</strong><span v-if="weapon.light" aria-label="light weapon"> △</span></th>
              <td>{{ weapon.type }}</td><td>{{ weapon.attack }}</td><td>{{ weapon.damage }}</td><td>{{ weapon.critical }}</td><td>{{ weapon.range }}</td>
            </tr>
            <tr v-if="weapon.increments" class="shaded"><td colspan="6">Range increments (−2 each): {{ weapon.increments }}</td></tr>
            <tr v-if="weapon.special"><td colspan="6" class="eq-detail"><b>Special:</b> {{ weapon.special }}</td></tr>
          </tbody>
          <tbody v-if="sheet.twoWeapon">
            <tr class="shaded"><th scope="row" colspan="2"><strong>Two-weapon full attack</strong></th>
              <td>{{ sheet.twoWeapon.attacks }}</td><td colspan="3">{{ sheet.twoWeapon.damage }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="print-block">
      <h2>Armor &amp; Shields</h2>
      <p v-if="!sheet.armorRows.length">None.</p>
      <template v-else>
        <table class="border armor-table">
          <thead><tr><th scope="col">Name</th><th scope="col">Type</th><th scope="col">Bonus</th></tr></thead>
          <tbody>
            <tr v-for="(armor, index) in sheet.armorRows" :key="index"><th scope="row">{{ armor.name }}</th><td>{{ armor.type }}</td><td>{{ armor.bonus }}</td></tr>
          </tbody>
        </table>
        <p class="help-text">{{ sheet.armorLine }}</p>
      </template>
    </section>

    <section v-if="showSpells" class="print-spells">
      <h2>{{ sheet.casters.some(caster => caster.prepares) ? 'Prepared Spells' : 'Spells' }}</h2>
      <div v-for="caster in sheet.casters" :key="caster.classId" class="print-caster">
        <h3 class="caster-head">{{ caster.name }} — caster level {{ caster.casterLevel }} · {{ caster.ability }}</h3>
        <p v-if="caster.notes.length" class="help-text">{{ caster.notes.join(' · ') }}</p>
        <section v-for="row in caster.levels" :key="row.level" class="print-block spell-level-block">
          <h4 class="spell-level-head">
            {{ row.head }}
            <template v-if="row.level > 0 && !row.atWill">
              <span v-for="box in row.boxes" :key="box" class="tick" aria-hidden="true"></span>
              <span v-for="mark in row.marks" :key="mark" class="tick tick-mark" aria-hidden="true">{{ mark }}</span>
              <span v-if="row.boxes || row.marks.length" class="visually-hidden">
                {{ row.boxes }} regular slots{{ row.marks.includes('D') ? ', one domain slot' : '' }}{{ row.marks.includes('S') ? ', one school slot' : '' }}
              </span>
            </template>
          </h4>
          <div class="table-scroll">
            <table class="border spell-table">
              <thead><tr><th scope="col">Spell</th><th scope="col">Uses</th><th scope="col">Save &amp; DC &amp; SR</th>
                <th scope="col">Range</th><th scope="col">Time &amp; Duration</th><th scope="col">Effect</th></tr></thead>
              <tbody>
                <tr v-for="(entry, index) in row.rows" :key="index">
                  <th scope="row">
                    <strong>{{ entry.spell.name }}</strong><template v-if="entry.spell.tag"> ({{ entry.spell.tag }})</template>
                    <small v-if="entry.spell.school">{{ entry.spell.school }}</small>
                    <small v-if="entry.metamagic">{{ entry.metamagic }}</small>
                  </th>
                  <td>
                    <span v-if="row.level === 0 || entry.uses === 'at-will'" aria-label="at will">∞</span>
                    <template v-else-if="entry.uses">
                      <span v-for="box in entry.uses" :key="box" class="tick" aria-hidden="true"></span>
                      <span class="visually-hidden">{{ entry.uses }} prepared</span>
                    </template>
                  </td>
                  <td>{{ entry.save }}</td><td>{{ entry.range }}</td><td>{{ entry.timeAndDuration }}</td><td>{{ entry.effect }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
        <section v-if="caster.spellbook?.length" class="print-block">
          <h4>Spellbook</h4>
          <p v-for="book in caster.spellbook" :key="book.level">
            <strong>{{ levelLabel(book.level) }}</strong>: {{ book.spells.map(({ name }) => name).join(', ') }}
          </p>
        </section>
      </div>
    </section>

    <div :class="{ 'print-page-start': sheet.gear }">
      <template v-if="sheet.gear">
        <section class="print-block print-gear">
          <h2>Equipment</h2>
          <div class="table-scroll">
            <table class="border inventory">
              <thead><tr><th scope="col">Item</th><th scope="col">Location</th><th scope="col">Qty</th><th scope="col">Weight</th><th scope="col">Uses</th></tr></thead>
              <tbody>
                <template v-for="group in sheet.gear.groups" :key="group.label">
                  <tr v-for="(row, index) in group.rows" :key="index">
                    <th scope="row">{{ row.name }}</th><td>{{ row.location }}</td><td>{{ row.quantity }}</td><td>{{ row.weight }}</td><td>{{ row.charges }}</td>
                  </tr>
                </template>
                <tr v-for="line in 5" :key="line" class="inventory-write-in"><td></td><td></td><td></td><td></td><td></td></tr>
                <tr class="shaded"><th scope="row" colspan="3"><strong>Totals</strong></th><td>{{ sheet.gear.load.weight }}</td><td></td></tr>
              </tbody>
            </table>
          </div>
          <p class="help-text">
            Light load: no penalty —
            Medium: −3 check penalty, max Dex +3, −10ft speed —
            Heavy: −6 check penalty, max Dex +1, −10ft speed —
            Lift overhead = heavy max; lift off ground = 2×; drag = 5×
          </p>
        </section>
        <div class="two-col">
          <section class="print-block mini">
            <span class="mname">Encumbrance</span>
            <span class="mval">{{ sheet.gear.load.category }} · {{ sheet.gear.load.weight }}</span>
            <span>{{ sheet.gear.load.limits }}</span>
          </section>
          <section class="print-block mini">
            <span class="mname">Coins</span><span class="mval">{{ sheet.gear.coinsText }}</span>
          </section>
        </div>
      </template>

      <section class="print-block">
        <h2>Proficiencies</h2>
        <p><strong>Weapons:</strong> {{ sheet.proficiencies.weapons }}</p>
        <p><strong>Armor:</strong> {{ sheet.proficiencies.armor }}</p>
        <p><strong>Shields:</strong> {{ sheet.proficiencies.shields }}</p>
      </section>

      <section v-if="sheet.companion" class="print-block print-companion">
        <h2>Companion</h2>
        <p class="detail-line"><strong>{{ sheet.companion.name }}</strong> · {{ sheet.companion.species }} · level {{ sheet.companion.level }}</p>
        <dl class="companion-abilities">
          <div v-for="(ability, id) in sheet.companion.abilities" :key="id"><dt>{{ id.toUpperCase() }}</dt><dd>{{ ability.score }} ({{ ability.modifier >= 0 ? '+' : '' }}{{ ability.modifier }})</dd></div>
        </dl>
        <p class="detail-line"><strong>HP</strong> {{ sheet.companion.hp }}
          <span class="write-label">Current <span class="write-in"></span></span>
          <span class="write-label">Nonlethal <span class="write-in"></span></span>
          <span class="write-label">Temp <span class="write-in"></span></span>
        </p>
        <p class="detail-line">AC {{ sheet.companion.ac }} · Touch {{ sheet.companion.touchAc }} · Flat-footed {{ sheet.companion.flatFootedAc }} · Initiative {{ sheet.companion.initiative >= 0 ? '+' : '' }}{{ sheet.companion.initiative }}</p>
        <p class="detail-line">Fort {{ sheet.companion.saves.fort }} · Ref {{ sheet.companion.saves.ref }} · Will {{ sheet.companion.saves.will }} · BAB {{ sheet.companion.bab }} · CMB {{ sheet.companion.cmb }} · CMD {{ sheet.companion.cmd }}</p>
        <p class="detail-line">Speed {{ speedText(sheet.companion.speed) }}</p>
        <p v-if="sheet.companion.attacks.length" class="detail-line"><strong>Attacks</strong> {{ sheet.companion.attacks.map(({ text }) => text).join('; ') }}</p>
        <p v-if="sheet.companion.special.length" class="detail-line"><strong>Special</strong> {{ sheet.companion.special.join(', ') }}</p>
        <p v-if="sheet.companion.skills.length" class="detail-line"><strong>Skills</strong> {{ sheet.companion.skills.map(({ name, total }) => `${name} ${total >= 0 ? '+' : ''}${total}`).join(', ') }}</p>
        <p v-if="sheet.companion.feats.length" class="detail-line"><strong>Feats</strong> {{ sheet.companion.feats.map(({ name }) => name).join(', ') }}</p>
      </section>

    </div>

    <div class="print-page-start">
      <section v-if="sheet.bio" class="print-block">
        <h2>Biography</h2>
        <p class="biography">{{ sheet.bio }}</p>
      </section>
      <section class="print-block print-notes">
        <h2>Notes</h2>
        <div v-for="line in 8" :key="line" class="ruled"></div>
      </section>

      <section v-if="sheet.appendix.length" class="print-appendix">
        <h2>Spell descriptions</h2>
        <article v-for="spell in sheet.appendix" :key="spell.id" class="print-block print-spell-text">
          <h3>{{ spell.name }}</h3>
          <p class="help-text"><template v-for="(stat, at) in spell.stats" :key="stat.label"><template v-if="at"> · </template><strong>{{ stat.label }}</strong> {{ stat.value }}</template></p>
          <p v-for="(paragraph, at) in spell.description" :key="at">{{ paragraph }}</p>
        </article>
      </section>

      <footer>Cauldron {{ version }} — {{ today }} — Character: {{ sheet.name }}</footer>
    </div>
  </article>
</template>
