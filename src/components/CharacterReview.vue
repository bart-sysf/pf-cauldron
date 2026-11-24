<script setup lang="ts">
import { computed } from 'vue';
import { abilities, abilityNames, type CharacterChoices, type CharacterStep, type evaluateCharacter } from '../engine/character';
import { choiceGroupsForSection, sectionHref, sectionLabels } from '../engine/character-sections';
import CharacterFeatures from './CharacterFeatures.vue';
import CharacterStats from './CharacterStats.vue';

const props = defineProps<{
  result: ReturnType<typeof evaluateCharacter>;
  choices: CharacterChoices;
  characterId: string;
  editHref: (field: string) => string;
  only?: CharacterStep;
}>();
defineEmits<{ toggleState: [id: string] }>();

const identity = computed(() => [
  ['Gender', props.choices.gender.trim()],
  ['Handedness', ({ left: 'Left-handed', right: 'Right-handed', ambidextrous: 'Ambidextrous' } as Record<string, string>)[props.choices.handedness]],
  ['Region', props.choices.region.trim()],
].filter(([, value]) => value));
const optional = computed(() => [
  ['Deity', props.result.deity?.name],
  ['Alignment', props.choices.alignment],
  ['Divine concept', props.choices.divineConcept?.trim()],
  ...(['age', 'hair', 'height', 'eyes', 'weight'] as const).map((key) =>
    [key.charAt(0).toUpperCase() + key.slice(1), props.choices[key].trim()]),
].filter(([, value]) => value));
const reviewSections = ['abilities', 'class', 'skills', 'languages', 'feats'] as const;
const sections = computed(() => reviewSections.filter((id) => !props.only || id === props.only).map((id) => ({
  id, groups: choiceGroupsForSection(props.result.choiceGroups, id),
})));

function signed(value: number | null) {
  return value === null ? '—' : value >= 0 ? `+${value}` : String(value);
}

function skillLines(id: string) {
  return props.result.conditionals.filter(({ target }) => target === `skill:${id}`)
    .map(({ value, vs, sources }) => `${signed(value)} ${vs} (${sources.join(', ')})`);
}

function editLink(section: CharacterStep) {
  return sectionHref('edit', section, props.characterId);
}
</script>

<template>
  <article class="review-sheet character-dashboard">
    <header v-if="!only" class="sheet-heading">
      <h1 id="character-view-heading" tabindex="-1">{{ choices.name.trim() || 'Unnamed character' }}</h1>
      <p><span v-if="result.race">{{ result.race.name }} · </span>Level {{ result.totalLevel }}<span v-if="result.classBreakdown.length"> · {{ result.classBreakdown.map(({ name, level }) => `${name} ${level}`).join(' / ') }}</span></p>
    </header>
    <div class="review-body">
      <section v-if="!only" class="review-section" aria-labelledby="statistics-heading">
        <h2 id="statistics-heading">Statistics</h2>
        <CharacterStats :stats="result.stats" :iterative-attacks="result.progression.iterativeAttacks"
          :conditionals="result.conditionals" :defenses="result.defenses" :states="result.states"
          :spell-failure="result.stats.spellFailure" :equipment="result.equipment" @toggle-state="$emit('toggleState', $event)" />
      </section>
      <CharacterFeatures v-if="!only" :features="result.features" />
      <section v-if="!only" class="review-section" aria-labelledby="information-review-heading">
        <div class="review-section-heading">
          <h2 id="information-review-heading">Character information</h2>
          <a class="edit-link" :href="editLink('information')" aria-label="Edit character information">Edit</a>
        </div>
        <dl v-if="identity.length" class="identity-grid compact-identity-grid">
          <div v-for="[label, value] in identity" :key="label"><dt>{{ label }}</dt><dd>{{ value }}</dd></div>
        </dl>
        <details v-if="choices.bio.trim() || optional.length || result.optionalDetails.length || result.optionalConflicts.length"
          class="dashboard-details optional-profile">
          <summary>Optional details</summary>
          <p v-if="choices.bio.trim()" class="bio-summary">{{ choices.bio }}</p>
          <dl v-if="optional.length" class="identity-grid">
            <div v-for="[label, value] in optional" :key="label"><dt>{{ label }}</dt><dd>{{ value }}</dd></div>
          </dl>
          <ul v-if="result.optionalDetails.length || result.optionalConflicts.length" class="optional-prompts">
            <li v-for="item in result.optionalConflicts" :key="item.field" class="error">
              <a class="issue-link" :href="editHref(item.field)">{{ item.message }}</a>
            </li>
            <li v-for="item in result.optionalDetails" :key="item.field">
              <a class="issue-link" :href="editHref(item.field)">{{ item.message }}</a>
            </li>
          </ul>
        </details>
      </section>
      <section v-for="section in sections" :key="section.id" class="review-section" :aria-labelledby="`${section.id}-review-heading`">
        <div class="review-section-heading">
          <h2 :id="`${section.id}-review-heading`">{{ sectionLabels[section.id] }}</h2>
          <a v-if="!only" class="edit-link" :href="editLink(section.id)" :aria-label="`Edit ${sectionLabels[section.id].toLowerCase()}`">Edit</a>
        </div>
        <template v-if="section.id === 'abilities'">
          <p class="section-note">
            {{ result.generation.method === 'point-buy' ? 'Point buy' : result.generation.method === 'roll' ? '4d6 drop lowest' : 'Manual entry' }}
            <template v-if="result.generation.method === 'point-buy'"> · {{ result.generation.spent ?? '—' }} points spent · {{ result.generation.remaining ?? '—' }} remaining</template>
            <template v-else> · {{ result.generation.assigned }} / 6 {{ result.generation.method === 'roll' ? 'results assigned' : 'valid entries' }}</template>
          </p>
          <table class="builder-table ability-review-table">
            <caption class="section-note">Base scores, adjustments, final scores and modifiers</caption>
            <thead><tr><th scope="col">Ability</th><th scope="col">Base</th><th scope="col">Adj.</th><th scope="col">Final</th><th scope="col"><abbr title="Modifier">Mod</abbr></th></tr></thead>
            <tbody>
              <tr v-for="ability in abilities" :key="ability">
                <th scope="row">{{ abilityNames[ability] }}</th>
                <td>{{ result.abilities[ability].base ?? '—' }}</td>
                <td>{{ signed(result.abilities[ability].adjustment) }}</td>
                <td class="emphasis">{{ result.abilities[ability].score ?? '—' }}</td>
                <td>{{ signed(result.abilities[ability].modifier) }}</td>
              </tr>
            </tbody>
          </table>
        </template>
        <template v-if="section.id === 'class'">
          <details v-if="result.race || result.progression.classHistory.length" class="dashboard-details">
            <summary>Class and racial notes</summary>
            <div v-if="result.race" class="feature-group">
              <h3>{{ result.race.name }}</h3>
              <p>{{ result.race.features.join(', ') }}</p>
            </div>
            <div v-for="entry in result.progression.classHistory" :key="entry.id" class="feature-group">
              <h3>{{ entry.name }} {{ entry.level }}</h3>
              <p v-if="entry.restriction" class="section-note">{{ entry.restriction }}</p>
              <ol class="situational-list">
                <li v-for="(row, index) in entry.features" :key="index">{{ row.join(', ') || 'No new features' }}</li>
              </ol>
              <dl v-if="entry.detail" class="identity-grid">
                <div v-for="(value, label) in entry.detail" :key="label"><dt>{{ label }}</dt><dd>{{ value }}</dd></div>
              </dl>
            </div>
          </details>
          <details v-if="result.progression.selectedFeatures.length" class="dashboard-details">
            <summary>Selected class features</summary>
            <div v-for="feature in result.progression.selectedFeatures" :key="feature.id" class="feature-group">
              <h3>{{ feature.name }}</h3>
              <p v-if="feature.note">{{ feature.note }}</p>
              <p class="section-note">{{ feature.source }}</p>
            </div>
          </details>
          <template v-for="entry in result.progression.classHistory" :key="entry.id">
            <details v-if="entry.casting" class="dashboard-details">
              <summary>{{ entry.name }} spellcasting · Caster level {{ entry.casting.casterLevel }}</summary>
              <table class="builder-table">
                <thead><tr><th scope="col">Spell level</th><th scope="col">Base slots</th><th scope="col">Ability bonus</th><th scope="col">Extra slots</th></tr></thead>
                <tbody>
                  <tr v-for="slot in entry.casting.slots" :key="slot.level">
                    <th scope="row">{{ slot.level }}</th><td>{{ slot.atWill ? 'At will' : slot.base ?? '—' }}</td>
                    <td>{{ slot.bonus }}</td><td>{{ slot.extra }}</td>
                  </tr>
                </tbody>
              </table>
              <p v-if="entry.casting.learned.length"><strong>Selected spells</strong> · {{ entry.casting.learned.map(({ name }) => name).join(', ') }}</p>
              <p v-if="entry.casting.granted.length"><strong>Granted spells</strong> · {{ entry.casting.granted.map(({ name }) => name).join(', ') }}</p>
            </details>
          </template>
        </template>
        <template v-if="section.id === 'skills'">
          <p class="section-note">{{ result.spentRanks }} / {{ result.skillBudget ?? '—' }} ranks assigned<span v-if="result.skillBudget === null"> · Class and final Intelligence determine the allowance.</span></p>
          <details class="dashboard-details">
            <summary>Skill ranks and totals</summary>
            <table class="builder-table skills-table">
              <thead><tr><th scope="col">Skill</th><th scope="col"><abbr title="Class skill">Class</abbr></th><th scope="col">Rank</th><th scope="col">Total</th></tr></thead>
              <tbody>
                <tr v-for="skill in result.skills" :key="skill.id">
                  <th scope="row">{{ skill.name }} <span class="skill-ability">{{ skill.ability.toUpperCase() }}</span></th>
                  <td>{{ result.characterClass ? skill.classSkill ? 'Yes' : 'No' : '—' }}</td>
                  <td>{{ skill.rank }}</td>
                  <td :class="{ emphasis: !skill.unavailable && !skill.blocked }">{{ skill.blocked ?? (skill.unavailable ? 'Untrained' : signed(skill.total)) }}
                    <small v-for="alternative in skill.alternatives" :key="alternative.name" class="section-note">
                      {{ signed(alternative.total) }} via {{ alternative.name }}
                    </small>
                    <small v-for="line in skillLines(skill.id)" :key="line" class="section-note">{{ line }}</small>
                  </td>
                </tr>
              </tbody>
            </table>
            <div v-for="[id, rank] in result.inactiveSkills" :key="id" class="review-pick">
              <a class="issue-link" :href="editHref(`skill:${id}`)">{{ id }} · {{ rank }} retained rank · Unavailable skill</a>
            </div>
          </details>
        </template>
        <p v-if="section.id === 'languages'" class="section-note">{{ result.languages.automatic.length + result.languages.validChoices.length }} effective languages · {{ result.languages.validChoices.length }} / {{ result.languages.budget ?? '—' }} bonus languages selected</p>
        <ul v-if="section.id === 'feats' && result.progression.feats.length" class="situational-list">
          <li v-for="feat in result.progression.feats" :key="feat.id">{{ feat.name }}</li>
        </ul>
        <details v-for="group in section.groups" :key="group.id" class="review-choice-group dashboard-details">
          <summary>{{ group.name }} <span class="section-note">· {{ group.used }} / {{ group.allowed }}</span></summary>
          <p v-if="group.reason" class="section-note">{{ group.reason }}</p>
          <div v-for="grant in group.granted" :key="grant.id" class="review-pick">
            <p>{{ grant.name }} <span class="section-note">· Automatic</span></p>
            <p class="section-note">Granted by {{ grant.owner }} · Source: {{ grant.source }}</p>
            <p v-for="detail in grant.detail" :key="detail" class="section-note">{{ detail }}</p>
          </div>
          <template v-for="slot in group.slots" :key="slot.id">
            <p v-if="!slot.selected.length" class="section-note">{{ slot.name }} · {{ slot.allowed ? 'Unselected' : slot.reason || 'No allowance' }}</p>
            <div v-for="pick in slot.selected" :key="pick.field" class="review-pick" :data-effective="pick.effective">
              <a v-if="!only" class="issue-link" :href="editHref(pick.field)">{{ pick.name }}{{ pick.effective ? '' : ' · Inactive conflict' }}</a>
              <p v-else>{{ pick.name }}</p>
              <p class="section-note">{{ slot.name }}<span v-if="slot.owner"> · Granted by {{ slot.owner }}</span> · Source: {{ pick.source || slot.source }}</p>
              <p v-for="detail in pick.detail" :key="detail" class="section-note">{{ detail }}</p>
              <p v-if="pick.reason" class="error">{{ pick.reason }}</p>
            </div>
          </template>
        </details>
      </section>
    </div>
  </article>
</template>

<style scoped>
.character-dashboard { width: 100%; }
.review-section-heading { display: flex; align-items: baseline; flex-wrap: wrap; gap: .25rem .75rem; }
.review-section-heading h2 { margin-block: 0; }
.identity-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: .75rem 1.25rem; margin-block: 1rem 0; }
.identity-grid dt { font-size: .8125rem; color: var(--muted); }
.identity-grid dd { margin: .1rem 0 0; overflow-wrap: anywhere; }
.dashboard-details { margin-block-start: .75rem; }
.dashboard-details summary { color: var(--green); font-weight: 600; cursor: pointer; }
.ability-review-table caption { text-align: start; margin-block: .35rem; }
.review-pick[data-effective="false"] { padding: .5rem .75rem; border-radius: .375rem; background: var(--error-ground); }
@media (max-width: 42rem) {
  .identity-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 24rem) {
  .identity-grid { grid-template-columns: minmax(0, 1fr); }
  .ability-review-table :is(th, td) { padding-inline: .15rem; }
  .skills-table :is(th, td) { padding-inline: .15rem; }
}
</style>
