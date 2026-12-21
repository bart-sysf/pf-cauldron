<script setup lang="ts">
import { computed } from 'vue';
import { abilities, abilityNames, ageCategories, type CharacterChoices, type CharacterStep, type evaluateCharacter } from '../engine/character';
import { choiceGroupsForSection, levelEditHref, sectionHref, sectionLabels } from '../engine/character-sections';
import { conditionalAmount } from '../engine/features';
import { casterLevelFor } from '../engine/spell-modifiers';
import { ruleChoiceText } from '../engine/rule-choices';
import { classLevelRows, levelRows } from '../engine/level-edit';
import { alternateTraits, raceTraitNames } from '../engine/racial-traits';
import ExplainNumber from './ExplainNumber.vue';
import CharacterFeatures from './CharacterFeatures.vue';
import HeartIcon from './HeartIcon.vue';
import type { Catalog } from '../catalog/types';

const props = defineProps<{
  catalog: Catalog;
  result: ReturnType<typeof evaluateCharacter>;
  choices: CharacterChoices;
  characterId: string;
  editHref: (field: string) => string;
  only?: CharacterStep;
  /** A shared sheet: no edit links, no favorite hearts. */
  readonly?: boolean;
}>();
defineEmits<{ toggleFavorite: [id: string]; toggleState: [id: string] }>();
const favorites = computed(() => props.choices.favoriteSkills ?? []);
/** Favorites first, each group in the table's original order. */
const skillRows = computed(() => {
  const hearted = new Set(favorites.value);
  return [...props.result.skills.filter(({ id }) => hearted.has(id)), ...props.result.skills.filter(({ id }) => !hearted.has(id))];
});

const identity = computed(() => [
  ['Gender', props.choices.gender.trim()],
  ['Age category', ageCategories.find(({ id }) => id === props.choices.ageCategory)?.name],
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
const laterLevels = computed(() => levelRows(props.catalog, props.choices));
const classRows = computed(() => props.result.classBreakdown.length >= 2 ? classLevelRows(props.catalog, props.choices) : []);
const showCasterLevel = computed(() => classRows.value.some(({ casterLevel }) => casterLevel !== null));
const reviewSections = ['abilities', 'class', 'skills', 'languages', 'feats'] as const;
const grantedFeats = computed(() => {
  const picked = new Set(props.result.choiceGroups.flatMap(({ slots }) => slots.flatMap((slot) =>
    slot.selected.filter(({ effective }) => effective).map(({ id }) => id))));
  return props.result.progression.feats.filter(({ id }) => !picked.has(id));
});
const sections = computed(() => reviewSections.filter((id) => !props.only || id === props.only).map((id) => ({
  id, groups: choiceGroupsForSection(props.result.choiceGroups, id),
})));

function signed(value: number | null) {
  return value === null ? '—' : value >= 0 ? `+${value}` : String(value);
}

function skillLines(id: string) {
  return props.result.conditionals.filter(({ target }) => target === `skill:${id}`)
    .map((entry) => `${conditionalAmount(entry)} ${entry.vs} (${entry.sources.join(', ')})`);
}

function editLink(section: CharacterStep) {
  return sectionHref('edit', section, props.characterId);
}

const ruleChoiceLine = (featId: string) => ruleChoiceText(props.result.progression.ruleChoices, 'feat', featId);
type Group = ReturnType<typeof choiceGroupsForSection>[number];
const featLabels = new Set(['Combat feat', 'General feat']);
/** One entry per slot: bold title, description, who chose what, and conflicts that stay links. */
function choiceEntries(group: Group) {
  const granted = group.granted.map((grant) => ({
    key: `granted:${grant.id}`, title: grant.name, description: grant.detail, meta: `Granted by ${grant.owner}`, remaining: 0,
    conflicts: [] as { name: string; href: string; reason?: string }[], unselected: false, choice: undefined as string | undefined,
  }));
  const slots = group.slots.filter((slot) => slot.used || slot.allowed).map((slot) => {
    const effective = slot.selected.filter((pick) => pick.effective);
    const feat = slot.poolKind === 'feats';
    const remaining = Math.max(0, slot.allowed - effective.length);
    const description = effective.flatMap((pick) => pick.detail.filter((line) => !featLabels.has(line)));
    const added = slot.extra ? ` · +${slot.extra.count} from ${slot.extra.sources.join(', ')}` : '';
    return {
      key: slot.id,
      title: feat && effective.length ? effective[0].name : slot.name,
      description: feat ? description.slice(-1) : [...new Set(description)],
      meta: feat ? `${slot.name}${slot.owner ? ` · Granted by ${slot.owner}` : ''}${added}`
        : `Chosen: ${effective.length ? effective.map((pick) => pick.name).join(', ') : 'nothing yet'}${remaining && effective.length ? ` · ${remaining} more to choose` : ''}${added}`,
      remaining: feat ? 0 : remaining,
      conflicts: slot.selected.filter((pick) => !pick.effective)
        .map((pick) => ({ name: pick.name, href: props.editHref(pick.field), reason: pick.reason })),
      unselected: feat && !effective.length,
      choice: feat && effective.length ? ruleChoiceText(props.result.progression.ruleChoices, 'feat', effective[0].id) : undefined,
    };
  });
  return [...granted, ...slots];
}
</script>

<template>
  <article class="review-sheet character-dashboard">
    <div class="review-body">
      <slot name="overview" />
      <CharacterFeatures v-if="!only" :features="result.features" :readonly="readonly" @toggle-state="$emit('toggleState', $event)" />
      <section v-if="!only" class="review-section" aria-labelledby="information-review-heading">
        <div class="review-section-heading">
          <h2 id="information-review-heading">Character information</h2>
          <a v-if="!readonly" class="edit-link" :href="editLink('information')" aria-label="Edit character information">Edit</a>
        </div>
        <dl v-if="identity.length" class="identity-grid compact-identity-grid">
          <div v-for="[label, value] in identity" :key="label"><dt>{{ label }}</dt><dd>{{ value }}</dd></div>
        </dl>
        <div v-if="choices.bio.trim() || optional.length || result.optionalConflicts.length" class="dashboard-details optional-profile">
          <p v-if="choices.bio.trim()" class="bio-summary">{{ choices.bio }}</p>
          <dl v-if="optional.length" class="identity-grid">
            <div v-for="[label, value] in optional" :key="label"><dt>{{ label }}</dt><dd>{{ value }}</dd></div>
          </dl>
          <ul v-if="result.optionalConflicts.length" class="optional-prompts">
            <li v-for="item in result.optionalConflicts" :key="item.field" class="error">
              <template v-if="readonly">{{ item.message }}</template>
              <a v-else class="issue-link" :href="editHref(item.field)">{{ item.message }}</a>
            </li>
          </ul>
        </div>
      </section>
      <section v-for="section in sections" :key="section.id" class="review-section" :aria-labelledby="`${section.id}-review-heading`">
        <div class="review-section-heading">
          <h2 :id="`${section.id}-review-heading`">{{ sectionLabels[section.id] }}</h2>
          <a v-if="!only && !readonly" class="edit-link" :href="editLink(section.id)" :aria-label="`Edit ${sectionLabels[section.id].toLowerCase()}`">Edit</a>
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
          <template v-if="classRows.length">
            <h3 class="level-list-heading">Classes</h3>
            <table class="builder-table class-levels-table">
              <caption class="section-note">Levels, base attack and base saves per class</caption>
              <thead>
                <tr>
                  <th scope="col">Class</th><th scope="col">Levels</th><th scope="col">BAB</th><th scope="col">Fort</th><th scope="col">Ref</th><th scope="col">Will</th>
                  <th v-if="showCasterLevel" scope="col">CL</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in classRows" :key="row.id">
                  <th scope="row">{{ row.name }} {{ row.level }}</th>
                  <td>{{ row.levels }}</td><td>{{ signed(row.bab) }}</td><td>{{ signed(row.fort) }}</td><td>{{ signed(row.ref) }}</td><td>{{ signed(row.will) }}</td>
                  <td v-if="showCasterLevel">{{ row.casterLevel ?? '—' }}</td>
                </tr>
              </tbody>
            </table>
          </template>
          <template v-if="!only && laterLevels.length">
            <h3 class="level-list-heading">Later levels</h3>
            <ol class="level-list">
              <li v-for="row in laterLevels" :key="row.level">
                <span>Level {{ row.level }} · {{ row.name }} {{ row.classLevel }}</span>
                <a v-if="!readonly" class="edit-link" :href="levelEditHref(characterId, row.level)" :aria-label="`Edit level ${row.level}`">Edit</a>
              </li>
            </ol>
          </template>
          <details v-if="result.race || result.progression.classHistory.length" class="dashboard-details">
            <summary>Level history</summary>
            <div v-if="result.race" class="feature-group">
              <h3>{{ result.race.name }}</h3>
              <p>{{ raceTraitNames(catalog, result.race, alternateTraits(catalog, choices.raceId, choices.picks).replaced).join(', ') }}</p>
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
          <template v-for="entry in result.progression.classHistory" :key="entry.id">
            <details v-if="entry.casting" class="dashboard-details">
              <summary>{{ entry.name }} spellcasting · Caster level {{ casterLevelFor(result.progression.spellModifiers, entry.id, entry.casting.casterLevel) }}</summary>
              <table class="builder-table">
                <thead><tr><th scope="col">Spell level</th><th scope="col">Base slots</th><th scope="col">Ability bonus</th><th scope="col">Extra slots</th><th v-if="entry.casting.slots.some(({ item }) => item)" scope="col">Item</th></tr></thead>
                <tbody>
                  <tr v-for="slot in entry.casting.slots" :key="slot.level">
                    <th scope="row">{{ slot.level }}</th><td>{{ slot.atWill ? 'At will' : slot.base ?? '—' }}</td>
                    <td>{{ slot.bonus }}</td><td>{{ slot.extra }}</td><td v-if="entry.casting.slots.some(({ item }) => item)">{{ slot.item ?? 0 }}</td>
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
                <tr v-for="skill in skillRows" :key="skill.id">
                  <th scope="row">
                    <button v-if="!readonly" type="button" class="heart-button heart-inline" :class="{ on: favorites.includes(skill.id) }" :aria-pressed="favorites.includes(skill.id)"
                      :aria-label="favorites.includes(skill.id) ? `Remove ${skill.name} from favorites` : `Add ${skill.name} to favorites`"
                      @click="$emit('toggleFavorite', skill.id)"><HeartIcon :filled="favorites.includes(skill.id)" /></button>
                    {{ skill.name }} <span class="skill-ability">{{ skill.ability.toUpperCase() }}</span></th>
                  <td>{{ result.characterClass ? skill.classSkill ? 'Yes' : 'No' : '—' }}</td>
                  <td>{{ skill.rank }}</td>
                  <td :class="{ emphasis: !skill.unavailable && !skill.blocked }"><template v-if="skill.blocked || skill.unavailable">{{ skill.blocked ?? 'Untrained' }}</template><ExplainNumber v-else :k="`skill:${skill.id}`" :label="`${skill.name} total`" :none="only !== undefined || skill.total === null">{{ signed(skill.total) }}</ExplainNumber>
                    <small v-for="alternative in skill.alternatives" :key="alternative.name" class="section-note">
                      {{ signed(alternative.total) }} via {{ alternative.name }}
                    </small>
                    <small v-for="line in skillLines(skill.id)" :key="line" class="section-note">{{ line }}</small>
                  </td>
                </tr>
              </tbody>
            </table>
            <div v-for="[id, rank] in result.inactiveSkills" :key="id" class="review-pick">
              <template v-if="readonly">{{ id }} · {{ rank }} retained rank · Unavailable skill</template>
              <a v-else class="issue-link" :href="editHref(`skill:${id}`)">{{ id }} · {{ rank }} retained rank · Unavailable skill</a>
            </div>
          </details>
        </template>
        <p v-if="section.id === 'languages'" class="section-note">{{ result.languages.automatic.length + result.languages.validChoices.length }} effective languages · {{ result.languages.bonusChoices.length }} / {{ result.languages.budget ?? '—' }} bonus languages selected<template v-if="result.languages.linguisticsRanks > 0 || result.languages.linguisticsChoices.length > 0"> · {{ result.languages.linguisticsChoices.length }} / {{ result.languages.linguisticsBudget }} Linguistics languages</template></p>
        <ul v-if="section.id === 'feats' && grantedFeats.length" class="choice-list" aria-label="Granted feats">
          <li v-for="feat in grantedFeats" :key="feat.id" class="choice-entry">
            <p class="choice-title"><strong>{{ feat.name }}</strong></p>
            <p v-if="feat.note" class="choice-description">{{ feat.note }}</p>
            <p class="choice-meta">Granted</p>
            <p v-if="ruleChoiceLine(feat.id)" class="choice-meta">{{ ruleChoiceLine(feat.id) }}</p>
          </li>
        </ul>
        <ul v-for="group in section.groups.filter((entry) => choiceEntries(entry).length)" :key="group.id" class="choice-list" :aria-label="group.name">
          <li v-for="entry in choiceEntries(group)" :key="entry.key" class="choice-entry">
            <p class="choice-title"><strong>{{ entry.title }}</strong></p>
            <p v-for="line in entry.description" :key="line" class="choice-description">{{ line }}</p>
            <p class="choice-meta">{{ entry.unselected ? 'Not chosen yet' : entry.meta }}</p>
            <p v-if="entry.choice" class="choice-meta">{{ entry.choice }}</p>
            <p v-for="conflict in entry.conflicts" :key="conflict.name" class="choice-conflict">
              <a v-if="!only && !readonly" class="issue-link" :href="conflict.href">{{ conflict.name }} · Inactive conflict</a>
              <template v-else>{{ conflict.name }}<template v-if="readonly"> · Inactive conflict</template></template>
              <span v-if="conflict.reason" class="error"> {{ conflict.reason }}</span>
            </p>
          </li>
        </ul>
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
.dashboard-details summary { color: var(--ink); font-weight: 600; cursor: pointer; list-style: none; display: flex; align-items: center; gap: .5rem; min-height: 2.25rem; }
.dashboard-details summary::-webkit-details-marker { display: none; }
.dashboard-details summary::after { content: ''; width: .45rem; height: .45rem; border-inline-end: 2px solid var(--muted); border-block-end: 2px solid var(--muted); rotate: 45deg; translate: 0 -.1rem; transition: rotate .15s; }
.dashboard-details[open] summary::after { rotate: -135deg; translate: 0 .1rem; }
.choice-list { list-style: none; margin: .75rem 0 0; padding: 0; display: grid; gap: .85rem; }
.choice-entry p { margin: 0; }
.choice-description, .choice-meta { color: var(--muted); font-size: .875rem; }
.choice-meta { margin-block-start: .15rem; }
.choice-conflict { margin-block-start: .35rem; padding: .5rem .75rem; border-radius: .375rem; background: var(--error-ground); }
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
