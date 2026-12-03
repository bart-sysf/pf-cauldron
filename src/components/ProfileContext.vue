<script setup lang="ts">
import { computed } from 'vue';
import { abilityNames, type Alignment, type Catalog } from '../catalog/types';
import type { CharacterChoices, evaluateCharacter } from '../engine/character';
import { alignmentNotes } from '../engine/alignment-notes';
import { alternateTraits, raceTraitNames, raceTypeText } from '../engine/racial-traits';
import DeityDomains from './DeityDomains.vue';

const props = defineProps<{ catalog: Catalog; result: ReturnType<typeof evaluateCharacter>; choices: CharacterChoices; section: string }>();

const humanize = (id: string) => id.replaceAll('-', ' ').replace(/^./, (char) => char.toUpperCase());
const raceAdjustments = computed(() => props.result.race?.effects.flatMap((effect) =>
  effect.kind === 'ability-adjustment'
    ? [`${effect.value >= 0 ? '+' : ''}${effect.value} ${effect.ability === 'chosen' ? 'to one ability score' : abilityNames[effect.ability]}`] : []) ?? []);
const traits = computed(() => alternateTraits(props.catalog, props.choices.raceId, props.choices.picks));
const raceFeatures = computed(() => props.catalog.features.filter(({ id, source }) =>
  (source.kind === 'race' && source.raceId === props.result.race?.id && !traits.value.replaced.has(id))
  || (source.kind === 'option' && source.optionIds.some((option) => traits.value.optionIds.includes(option)))));
const traitNames = computed(() => props.result.race ? raceTraitNames(props.catalog, props.result.race, traits.value.replaced) : []);
const raceLanguages = computed(() => props.result.race?.languages.map(humanize) ?? []);
const alignment = computed(() => alignmentNotes[props.choices.alignment as Alignment]);
const classFeatures = computed(() => {
  const entry = props.result.characterClass;
  if (!entry) return [];
  return entry.archetypeChanges ? entry.progression?.levels[0]?.features ?? entry.features : entry.features;
});
const skillNames = computed(() => props.result.characterClass?.classSkills.map((id) =>
  props.catalog.skills.find((skill) => skill.id === id)?.name ?? humanize(id)) ?? []);
const attackBonus = computed(() => ({ fast: 'Full', medium: 'Three-quarters', slow: 'Half' })[props.result.characterClass?.progression?.bab ?? 'slow']);
const goodSaves = computed(() => (props.result.characterClass?.progression?.goodSaves ?? [])
  .map((save) => ({ fort: 'Fortitude (CON)', ref: 'Reflex (DEX)', will: 'Will (WIS)' })[save]).join(', ') || 'None');
const showProfile = computed(() => props.section === 'information');
const showClass = computed(() => props.section === 'class');
</script>

<template>
  <div class="profile-context">
    <template v-if="showProfile">
      <section class="context-card" aria-labelledby="context-race">
        <h3 id="context-race">{{ result.race?.name ?? 'Race' }}</h3>
        <template v-if="result.race">
          <p><strong>Type</strong> {{ raceTypeText(result.race) }}</p>
          <p v-if="raceAdjustments.length"><strong>Ability adjustments</strong> {{ raceAdjustments.join(', ') }}</p>
          <p v-else-if="result.race.id === 'human'"><strong>Ability adjustments</strong> +2 to one ability of your choice</p>
          <p v-if="traitNames.length"><strong>Traits</strong> {{ traitNames.join(', ') }}</p>
          <ul v-if="raceFeatures.length">
            <li v-for="feature in raceFeatures" :key="feature.id"><strong>{{ feature.name }}</strong> {{ feature.summary }}</li>
          </ul>
          <p v-if="raceLanguages.length"><strong>Languages</strong> {{ raceLanguages.join(', ') }}</p>
        </template>
        <p v-else class="section-note">Choose a race to see its traits and adjustments.</p>
      </section>
      <section class="context-card" aria-labelledby="context-deity">
        <h3 id="context-deity">{{ result.deity?.name ?? 'Deity' }}</h3>
        <template v-if="result.deity">
          <p>{{ result.deity.description }}</p>
          <p><strong>Alignment</strong> {{ result.deity.alignment }}</p>
          <DeityDomains :catalog="catalog" :deity="result.deity" :choices="choices" />
          <p v-if="result.deity.favoredWeapon"><strong>Favored weapon</strong> {{ humanize(result.deity.favoredWeapon) }}</p>
          <p><strong>Followers may be</strong> {{ result.deity.allowedAlignments.join(', ') }}</p>
        </template>
        <p v-else class="section-note">A deity is optional. Clerics and inquisitors who choose one pick their domains from its list.</p>
      </section>
      <section class="context-card" aria-labelledby="context-alignment">
        <h3 id="context-alignment">{{ choices.alignment ? `${choices.alignment} · ${alignment?.title}` : 'Alignment' }}</h3>
        <p v-if="alignment">{{ alignment.text }}</p>
        <p v-else class="section-note">Choose an alignment to see how that character is expected to act.</p>
      </section>
    </template>
    <section v-else-if="showClass" class="context-card" aria-labelledby="context-class">
      <h3 id="context-class">{{ result.characterClass?.name ?? 'Class' }}</h3>
      <template v-if="result.characterClass">
        <p><strong>Hit die</strong> d{{ result.characterClass.hitDie }} · <strong>Skill ranks</strong> {{ result.characterClass.skillRanks }} + Int per level</p>
        <p><strong>Base attack</strong> {{ attackBonus }} · <strong>Good saves</strong> {{ goodSaves }}</p>
        <p v-if="classFeatures.length"><strong>Features</strong> {{ classFeatures.join(', ') }}</p>
        <details v-if="skillNames.length" class="context-skills">
          <summary><strong>Class skills</strong> ({{ skillNames.length }})</summary>
          <p>{{ skillNames.join(', ') }}</p>
        </details>
      </template>
      <p v-else class="section-note">Choose a class to see its role and features.</p>
    </section>
    <section v-if="showClass && result.deity && ['cleric', 'inquisitor', 'druid'].includes(choices.classId)" class="context-card" aria-labelledby="class-deity-heading">
      <h3 id="class-deity-heading">{{ result.deity.name }}</h3>
      <DeityDomains :catalog="catalog" :deity="result.deity" :choices="choices" />
    </section>
  </div>
</template>
