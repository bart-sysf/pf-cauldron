<script setup lang="ts">
import { computed } from 'vue';
import { abilities, abilityNames, type CharacterChoices, type evaluateCharacter } from '../engine/character';
import { choiceGroupsForSection, sectionHref, sectionLabels } from '../engine/character-sections';
import CharacterActions from './CharacterActions.vue';
import CharacterStats from './CharacterStats.vue';

const props = defineProps<{
  result: ReturnType<typeof evaluateCharacter>;
  choices: CharacterChoices;
  resumeHref?: string;
}>();
defineEmits<{ edit: [field: string] }>();

const identity = computed(() => [
  ['Race', props.result.race?.name || '—'],
  ['Class', props.result.characterClass?.name || '—'],
  ['Alignment', props.choices.alignment || '—'],
  ...(['hair', 'height', 'age', 'eyes', 'weight'] as const)
    .filter((field) => props.choices[field])
    .map((field) => [field.charAt(0).toUpperCase() + field.slice(1), props.choices[field]]),
]);
const reviewSections = ['abilities', 'class', 'skills', 'languages', 'feats'] as const;
const sections = computed(() => reviewSections.map((id) => ({
  id, groups: choiceGroupsForSection(props.result.choiceGroups, id),
})));

function signed(value: number | null) {
  return value === null ? '—' : value >= 0 ? `+${value}` : String(value);
}
</script>

<template>
  <article class="review-sheet character-dashboard">
    <header class="sheet-heading">
      <h2 id="review-heading" tabindex="-1">{{ choices.name.trim() || 'Unnamed character' }}</h2>
      <p>Level 1<span v-if="result.race"> · {{ result.race.name }}</span><span v-if="result.characterClass"> · {{ result.characterClass.name }}</span><span v-if="choices.alignment"> · {{ choices.alignment }}</span></p>
    </header>
    <div class="review-body">
      <div class="dashboard-status">
        <p class="sheet-state" :data-complete="result.complete" role="status">{{ result.complete ? 'Character complete' : 'Character in progress' }}</p>
        <a v-if="resumeHref" :href="resumeHref" class="button button-primary">Resume creation</a>
      </div>
      <CharacterActions :result="result" dashboard @edit="$emit('edit', $event)" />
      <section class="review-section" aria-labelledby="information-review-heading">
        <h3 id="information-review-heading"><a href="#/edit/information">Character information</a></h3>
        <dl class="identity-grid">
          <div v-for="[label, value] in identity" :key="label"><dt>{{ label }}</dt><dd>{{ value }}</dd></div>
        </dl>
      </section>
      <section class="review-section" aria-labelledby="statistics-heading">
        <h3 id="statistics-heading">Unequipped statistics</h3>
        <p class="section-note">Derived from <a href="#/edit/information">race</a>, <a href="#/edit/abilities">abilities</a>, <a href="#/edit/class">class</a> and <a href="#/edit/feats">choices</a>. Unknown figures appear as —.</p>
        <CharacterStats :stats="result.stats" />
      </section>
      <section v-for="section in sections" :key="section.id" class="review-section" :aria-labelledby="`${section.id}-review-heading`">
        <h3 :id="`${section.id}-review-heading`"><a :href="sectionHref('edit', section.id)">{{ sectionLabels[section.id] }}</a></h3>
        <template v-if="section.id === 'abilities'">
          <p class="section-note">
            {{ result.generation.method === 'point-buy' ? 'Point buy' : result.generation.method === 'roll' ? '4d6 drop lowest' : 'Manual entry' }}
            <template v-if="result.generation.method === 'point-buy'"> · {{ result.generation.spent ?? '—' }} points spent · {{ result.generation.remaining ?? '—' }} remaining</template>
            <template v-else> · {{ result.generation.assigned }} / 6 {{ result.generation.method === 'roll' ? 'results assigned' : 'valid entries' }}</template>
          </p>
          <table class="builder-table ability-review-table">
            <caption class="section-note">Base scores, racial adjustments, final scores and modifiers</caption>
            <thead><tr><th scope="col">Ability</th><th scope="col">Base</th><th scope="col">Race</th><th scope="col">Final</th><th scope="col"><abbr title="Modifier">Mod</abbr></th></tr></thead>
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
          <p class="section-note">Race and class features come from <a href="#/edit/information">Character information</a> and <a href="#/edit/class">Class</a>.</p>
          <p v-if="!result.race && !result.characterClass" class="section-note">Choose a race and class to see their features.</p>
          <div v-for="entry in [result.race, result.characterClass].filter((item) => item !== undefined)" :key="entry.id" class="feature-group">
            <h4>{{ entry.name }}</h4>
            <p>{{ entry.features.join(', ') }}</p>
            <ul v-if="entry.situational.length" class="situational-list">
              <li v-for="detail in entry.situational" :key="detail">{{ detail }}</li>
            </ul>
          </div>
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
                  <td :class="{ emphasis: !skill.unavailable }">{{ skill.unavailable ? 'Untrained' : signed(skill.total) }}</td>
                </tr>
              </tbody>
            </table>
            <div v-for="[id, rank] in result.inactiveSkills" :key="id" class="review-pick">
              <button class="issue-link" type="button" @click="$emit('edit', `skill:${id}`)">{{ id }} · {{ rank }} retained rank · Unavailable skill</button>
            </div>
          </details>
        </template>
        <p v-if="section.id === 'languages'" class="section-note">{{ result.languages.automatic.length + result.languages.validChoices.length }} effective languages · {{ result.languages.validChoices.length }} / {{ result.languages.budget ?? '—' }} bonus languages selected</p>
        <p v-if="section.id === 'feats' && !section.groups.length" class="section-note">No additional choice grants in the current catalog.</p>
        <div v-for="group in section.groups" :key="group.id" class="review-choice-group">
          <h4>{{ group.name }} <span class="section-note">· {{ group.used }} / {{ group.allowed }}</span></h4>
          <p v-if="group.reason" class="section-note">{{ group.reason }}</p>
          <div v-for="grant in group.granted" :key="grant.id" class="review-pick">
            <p>{{ grant.name }} <span class="section-note">· Automatic</span></p>
            <p class="section-note">Granted by {{ grant.owner }} · Source: {{ grant.source }}</p>
            <p v-for="detail in grant.detail" :key="detail" class="section-note">{{ detail }}</p>
          </div>
          <template v-for="slot in group.slots" :key="slot.id">
            <p v-if="!slot.selected.length" class="section-note">{{ slot.name }} · {{ slot.allowed ? 'Unselected' : slot.reason || 'No allowance' }}</p>
            <div v-for="pick in slot.selected" :key="pick.field" class="review-pick" :data-effective="pick.effective">
              <button type="button" class="issue-link" @click="$emit('edit', pick.field)">{{ pick.name }}{{ pick.effective ? '' : ' · Inactive conflict' }}</button>
              <p class="section-note">{{ slot.name }}<span v-if="slot.owner"> · Granted by {{ slot.owner }}</span> · Source: {{ pick.source || slot.source }}</p>
              <p v-for="detail in pick.detail" :key="detail" class="section-note">{{ detail }}</p>
              <p v-if="pick.reason" class="error">{{ pick.reason }}</p>
            </div>
          </template>
        </div>
      </section>
    </div>
  </article>
</template>

<style scoped>
.character-dashboard { width: 100%; }
.dashboard-status { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: .75rem; padding-block: 1rem; }
.dashboard-status .sheet-state { margin: 0; }
.dashboard-status .button { text-decoration: none; }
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
