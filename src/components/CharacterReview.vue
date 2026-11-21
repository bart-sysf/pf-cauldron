<script setup lang="ts">
import type { Catalog } from '../catalog/types';
import { abilities, abilityNames, type CharacterChoices, type evaluateCharacter } from '../engine/character';
import CharacterStats from './CharacterStats.vue';

const { catalog } = defineProps<{
  catalog: Catalog;
  result: ReturnType<typeof evaluateCharacter>;
  name: string;
  summaryLabel: string;
  favoredBonus: CharacterChoices['favoredBonus'];
}>();
defineEmits<{ edit: [field?: string] }>();

const languageName = (id: string) => catalog.languages.find((language) => language.id === id)?.name ?? id;

function signed(value: number | null) {
  return value === null ? '—' : value >= 0 ? `+${value}` : String(value);
}

function issueLabel(field: string) {
  const [group, id] = field.split(':');
  if (group === 'ability') return abilities.find((ability) => ability === id) ? abilityNames[id as keyof typeof abilityNames] : 'Ability score';
  if (group === 'feat') return 'Feat';
  if (group === 'skill' || group === 'skills') return 'Skills';
  if (group === 'language' || group === 'languages') return 'Languages';
  const labels: Record<string, string> = { name: 'Character name', race: 'Race', class: 'Class', favored: 'Favored class', racialAbility: 'Racial ability' };
  return labels[field] ?? 'Character details';
}
</script>

<template>
  <article class="review-sheet">
    <header class="sheet-heading">
      <h2 id="review-heading" tabindex="-1">{{ name }}</h2>
      <p>{{ summaryLabel || 'Level 1 character' }}</p>
    </header>
    <div class="review-body">
      <p class="sheet-state" :data-complete="result.complete" role="status">{{ result.complete ? 'Character complete' : 'Character in progress' }}</p>
      <section v-if="result.issues.length" class="review-issues" aria-labelledby="review-issues-heading">
        <h3 id="review-issues-heading">Choices to finish</h3>
        <ul>
          <li v-for="{ field, message } in result.issues" :key="field">
            <button class="issue-link" type="button" @click="$emit('edit', field)">{{ issueLabel(field) }} · {{ message }}</button>
          </li>
        </ul>
      </section>
      <section class="review-section" aria-labelledby="statistics-heading">
        <h3 id="statistics-heading">Unequipped statistics</h3>
        <CharacterStats :stats="result.stats" />
      </section>
      <section class="review-section" aria-labelledby="score-review-heading">
        <h3 id="score-review-heading">Ability scores</h3>
        <table class="builder-table">
          <thead><tr><th scope="col">Ability</th><th scope="col">Base</th><th scope="col">Race</th><th scope="col">Final</th><th scope="col"><abbr title="Modifier">Mod</abbr></th></tr></thead>
          <tbody>
            <tr v-for="ability in abilities" :key="ability">
              <th scope="row">{{ abilityNames[ability] }}</th>
              <td>{{ result.abilities[ability].base ?? '—' }}</td>
              <td>{{ result.abilities[ability].adjustment ? signed(result.abilities[ability].adjustment) : '—' }}</td>
              <td class="emphasis">{{ result.abilities[ability].score ?? '—' }}</td>
              <td>{{ signed(result.abilities[ability].modifier) }}</td>
            </tr>
          </tbody>
        </table>
      </section>
      <div class="review-columns">
        <section class="review-section" aria-labelledby="feature-review-heading">
          <h3 id="feature-review-heading">Race and class features</h3>
          <p v-if="!result.race && !result.characterClass" class="section-note">Choose a race and class to see their features.</p>
          <div v-for="entry in [result.race, result.characterClass].filter((item) => item !== undefined)" :key="entry.id" class="feature-group">
            <h4>{{ entry.name }}</h4>
            <p>{{ entry.features.join(', ') }}</p>
            <ul v-if="entry.situational.length" class="situational-list">
              <li v-for="detail in entry.situational" :key="detail">{{ detail }}</li>
            </ul>
          </div>
          <p v-if="result.characterClass" class="feature-group">
            <strong>Favored class benefit</strong>
            <span v-if="favoredBonus === 'hp'"> · +1 maximum HP</span>
            <span v-else-if="favoredBonus === 'skill'"> · +1 skill rank</span>
            <span v-else> · Choose a benefit</span>
          </p>
        </section>
        <div>
          <section class="review-section" aria-labelledby="feat-review-heading">
            <h3 id="feat-review-heading">Feats</h3>
            <dl class="choice-list">
              <div v-for="slot in result.featSlots" :key="slot.id">
                <dt>{{ slot.source }} feat</dt>
                <dd>
                  {{ slot.options.find((option) => option.id === slot.selected)?.name || slot.selected || 'Unselected' }}
                  <span v-if="slot.selected && !slot.contributed" class="error"> · Inactive</span>
                  <small v-if="slot.contributed && catalog.feats.find((feat) => feat.id === slot.selected)?.note" class="section-note">
                    {{ catalog.feats.find((feat) => feat.id === slot.selected)?.note }}
                  </small>
                </dd>
              </div>
            </dl>
          </section>
          <section class="review-section" aria-labelledby="language-review-heading">
            <h3 id="language-review-heading">Languages</h3>
            <dl class="choice-list">
              <div><dt>Starting</dt><dd>{{ result.languages.automatic.map(languageName).join(', ') || '—' }}</dd></div>
              <div><dt>Bonus</dt><dd>{{ result.languages.validChoices.map(languageName).join(', ') || '—' }}</dd></div>
            </dl>
          </section>
        </div>
      </div>
      <section class="review-section" aria-labelledby="skill-review-heading">
        <h3 id="skill-review-heading">Skills</h3>
        <p v-if="result.skillBudget !== null" class="section-note">{{ result.spentRanks }} / {{ result.skillBudget }} ranks assigned</p>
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
      </section>
      <div class="form-end">
        <button type="button" class="button button-primary" @click="$emit('edit')">Edit character</button>
      </div>
    </div>
  </article>
</template>
