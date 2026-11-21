<script setup lang="ts">
import { abilities, abilityNames, type evaluateCharacter } from '../engine/character';
import CharacterStats from './CharacterStats.vue';

const { result } = defineProps<{
  result: ReturnType<typeof evaluateCharacter>;
  name: string;
  summaryLabel: string;
}>();
defineEmits<{ edit: [field?: string] }>();

function signed(value: number | null) {
  return value === null ? '—' : value >= 0 ? `+${value}` : String(value);
}

function issueLabel(field: string) {
  const choiceGroup = result.choiceGroups.find((entry) => entry.slots.some((slot) => slot.field === field || slot.selected.some((pick) => pick.field === field)));
  if (choiceGroup) return choiceGroup.name;
  const [group, id] = field.split(':');
  if (group === 'ability') return abilities.find((ability) => ability === id) ? abilityNames[id as keyof typeof abilityNames] : 'Ability score';
  if (group === 'skill' || group === 'skills') return 'Skills';
  const labels: Record<string, string> = { name: 'Character name', race: 'Race', class: 'Class' };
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
          <h3 id="feature-review-heading">Granted race and class features</h3>
          <p v-if="!result.race && !result.characterClass" class="section-note">Choose a race and class to see their features.</p>
          <div v-for="entry in [result.race, result.characterClass].filter((item) => item !== undefined)" :key="entry.id" class="feature-group">
            <h4>{{ entry.name }}</h4>
            <p>{{ entry.features.join(', ') }}</p>
            <ul v-if="entry.situational.length" class="situational-list">
              <li v-for="detail in entry.situational" :key="detail">{{ detail }}</li>
            </ul>
          </div>
        </section>
        <div>
          <section class="review-section" aria-labelledby="choice-review-heading">
            <h3 id="choice-review-heading">Character choices</h3>
            <div v-for="group in result.choiceGroups" :key="group.id" class="review-choice-group">
              <h4>{{ group.name }} <span class="section-note">· {{ group.used }} / {{ group.allowed }}</span></h4>
              <p v-for="grant in group.granted" :key="grant.id" class="section-note">{{ grant.name }} · Granted by {{ grant.owner }} · Source: {{ grant.source }}</p>
              <template v-for="slot in group.slots" :key="slot.id">
                <p v-if="!slot.selected.length && slot.allowed" class="section-note">{{ slot.name }} · Unselected</p>
                <div v-for="pick in slot.selected" :key="pick.field" class="review-pick">
                  <button type="button" class="issue-link" @click="$emit('edit', pick.field)">{{ pick.name }}{{ pick.effective ? '' : ' · Inactive conflict' }}</button>
                  <p class="section-note">{{ slot.name }}<span v-if="slot.owner"> · Granted by {{ slot.owner }}</span><span v-if="pick.source"> · Source: {{ pick.source }}</span></p>
                  <p v-for="detail in pick.detail" :key="detail" class="section-note">{{ detail }}</p>
                  <p v-if="pick.reason" class="error">{{ pick.reason }}</p>
                </div>
              </template>
            </div>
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
