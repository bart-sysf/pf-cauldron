<script setup lang="ts">
import SearchableSelect from './SearchableSelect.vue';
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome';
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import type { AbilityId, Catalog } from '../catalog/types';
import { abilities, abilityNames, evaluateCharacter, type AdvancementEntry, type CharacterChoices } from '../engine/character';
import { changePicks, type ChoiceCommand } from '../engine/choices';
import { evaluateAdvancement, rollHitDie } from '../engine/progression';
import { favoredOptions } from '../engine/favored';
import { learnableSpellLevel, spellLevelFor } from '../engine/spell-progression';
import { characterCatalog, unfilteredCatalog } from '../catalog/character-catalog';
import { disabledSourceMatches } from '../catalog/source-search';
import { evaluateLevelEdit, levelRows } from '../engine/level-edit';
import { newClassPreview } from '../engine/class-preview';
import { flash } from './useFlash';
import type { DraftSession } from '../storage/draft-session';
import ChoiceEditor from './ChoiceEditor.vue';
import { fuzzyMatch, highlightParts } from '../engine/fuzzy';
import { dashboardActions } from '../engine/dashboard-actions';
import { familyCount, groupSkills, toggleFavoriteSkill } from '../engine/skill-allocation';
import HeartIcon from './HeartIcon.vue';
import RankStepper from './RankStepper.vue';
import SkillFamilyHeading from './SkillFamilyHeading.vue';
import { revealElement, useSkillFamilies } from './useSkillFamilies';
import { hitDieIcon, icons } from '../icons';
import { characterHref } from '../engine/character-sections';

const props = defineProps<{
  catalog: Catalog;
  choices: CharacterChoices;
  result: ReturnType<typeof evaluateCharacter>;
  session: DraftSession;
  dashboardHref: string;
  block?: string;
  editHref: (field: string) => string;
  editLevel?: number;
  focusField?: string;
}>();
const emit = defineEmits<{ applied: []; reload: [] }>();
const snapshotsHref = computed(() => characterHref({ mode: 'snapshots' }, props.session.id));

// Editing level n replaces advancement[n - 2]; the character as it stood before that level is the basis.
const editIndex = computed(() => props.editLevel !== undefined && props.editLevel <= props.result.totalLevel ? props.editLevel - 2 : undefined);
const noSuchLevel = computed(() => props.editLevel !== undefined && props.editLevel > props.result.totalLevel);
const base = computed(() => editIndex.value === undefined ? props.result
  : evaluateCharacter(props.catalog, { ...props.choices, advancement: props.choices.advancement.slice(0, editIndex.value) }));
const classes = computed(() => props.catalog.classes.filter((entry) =>
  (base.value.classBreakdown.find(({ id }) => id === entry.id)?.level ?? 0) < (entry.progression?.levels.length ?? 1)));
const newDraft = (classId: string): AdvancementEntry => ({ classId, hitDieResult: 0, skillRanks: {}, picks: {}, replacements: [] });
const existing = editIndex.value === undefined ? undefined : props.choices.advancement[editIndex.value];
const draft = ref(existing ? JSON.parse(JSON.stringify(existing)) as AdvancementEntry
  : newDraft(classes.value.some(({ id }) => id === props.choices.classId) ? props.choices.classId : ''));
const inputDie = ref(existing ? String(existing.hitDieResult) : '');
const saving = ref(false);
const message = ref('');
const activeGroup = ref('');
const choiceEditor = ref<InstanceType<typeof ChoiceEditor>>();
const inspector = ref<HTMLElement>();
const skillSearch = ref('');
function catalogWithDraft(choices: CharacterChoices, pending: AdvancementEntry, index?: number) {
  const advancement = index === undefined ? [...choices.advancement, pending]
    : choices.advancement.map((entry, at) => at === index ? pending : entry);
  return characterCatalog(unfilteredCatalog(props.catalog), { ...choices, advancement });
}
const draftCatalog = computed(() => catalogWithDraft(props.choices, draft.value, editIndex.value));
const evaluation = computed(() => {
  const catalog = draftCatalog.value;
  if (editIndex.value !== undefined) return evaluateLevelEdit(catalog, props.choices, editIndex.value, draft.value);
  const current = catalog === props.catalog ? props.result : evaluateCharacter(catalog, props.choices);
  return evaluateAdvancement(catalog, props.choices, current, draft.value);
});
const classOptions = computed(() => {
  if (editIndex.value !== undefined) {
    const row = levelRows(props.catalog, props.choices)[editIndex.value];
    return row ? [{ id: row.classId, title: `${row.name} ${row.classLevel}` }] : [];
  }
  return classes.value.map((entry) => {
    const level = props.result.classBreakdown.find(({ id }) => id === entry.id)?.level ?? 0;
    return { ...entry, title: level ? `${entry.name} ${level} → ${level + 1}` : `${entry.name} 1` };
  });
});
const favorites = computed(() => new Set(props.choices.favoriteSkills ?? []));
function toggleHeart(id: string) {
  if (props.session.status === 'conflict') return;
  props.session.choices.favoriteSkills = toggleFavoriteSkill(props.choices, id);
  void props.session.flush();
}
const characterName = computed(() => props.choices.name.trim() || 'Unnamed character');
const visibleSkills = computed(() => {
  return base.value.skills.flatMap((skill) => {
    const match = fuzzyMatch(skillSearch.value, skill.name);
    return match || draft.value.skillRanks[skill.id]
      ? [{ ...skill, parts: highlightParts(skill.name, match?.indices ?? []) }] : [];
  });
});
const needed = computed(() => evaluation.value.issues.flatMap(({ field, message }) => {
  if (field === 'hit-die') return [{ field, label: 'Roll hit die' }];
  if (field === 'prestige') return [{ field, label: 'Meet the class requirements' }];
  if (field === 'casting-class') return [{ field, label: 'Choose a spellcasting class' }];
  if (field === 'class') return [{ field, label: 'Choose a class' }];
  if (field === 'ability-increase') return [{ field, label: 'Choose an ability increase' }];
  if (field === 'favored-benefit') return [{ field, label: 'Choose a favored class benefit' }];
  if (field === 'skills') {
    const count = /\d+/.exec(message)?.[0];
    return [{ field, label: message.startsWith('Remove') ? `Remove ${count} ranks` : count ? `Spend ${count} ranks` : message }];
  }
  if (field === 'character') return [];
  return [{ field, label: message }];
}).filter((item, index, items) => items.findIndex(({ field }) => field === item.field) === index));
const requirements = computed(() => evaluation.value.issues.filter(({ field }) => field === 'prestige').map(({ message }) => message));
const castingTargets = computed(() => evaluation.value.castingTargets);
// One spellcasting class to advance needs no choice; with several the player picks.
watch(castingTargets, (targets) => {
  if (targets.length === 1 && draft.value.castingClassId !== targets[0].id) draft.value.castingClassId = targets[0].id;
}, { immediate: true });
onMounted(() => {
  if (props.focusField) void nextTick(() => focusNeeded(props.focusField!));
});
async function focusNeeded(field: string) {
  const targets: Record<string, string> = {
    'hit-die': 'hit-die-result', class: 'advance-class', prestige: 'advance-class', 'casting-class': 'casting-class', 'ability-increase': 'ability-increase',
    'favored-benefit': 'advance-favored', skills: 'advance-skill-search',
  };
  const direct = document.getElementById(targets[field] ?? field);
  if (direct) {
    revealElement(direct);
    await nextTick();
    direct.focus();
    return;
  }
  if (await choiceEditor.value?.focusField(field)) return;
  if (['alignment', 'deity', 'divine-concept'].includes(field)) location.assign(props.editHref(field));
}
// A class the character does not have yet: show what its first level brings.
const newClass = computed(() => editIndex.value === undefined && evaluation.value.entry && evaluation.value.classLevel === 1
  ? newClassPreview(props.catalog, evaluation.value.entry, {
    proficiencies: base.value.proficiencies, progression: base.value.progression, race: { id: props.choices.raceId },
  }) : undefined);
const earlier = computed(() => editIndex.value === undefined ? dashboardActions(props.result) : []);
const earlierOpen = ref(false);
const skillGroups = computed(() => groupSkills(visibleSkills.value));
const rankCap = computed(() => evaluation.value.totalLevel);
const remainingRanks = computed(() => (evaluation.value.rankBudget ?? 0) - rankCount.value);
const canAddRank = (skill: { id: string; rank: number }) => remainingRanks.value > 0
  && skill.rank + (draft.value.skillRanks[skill.id] ?? 0) < rankCap.value;
const addedOf = (id: string) => draft.value.skillRanks[id] ?? 0;
const skillLists = computed(() => [
  { id: 'general', heading: '', skills: skillGroups.value.general.map((skill) => ({ ...skill, label: skill.name })) }, ...skillGroups.value.families,
]);
// A family starts collapsed unless a skill in it gets ranks on this level, is a favorite or has an issue. A search shows every match.
const skillIssue = (id: string) => evaluation.value.issues.some(({ field }) => field === `skill:${id}`);
const { isExpanded, toggle: toggleFamily, expand } = useSkillFamilies(() => props.session.id, () => skillGroups.value.families
  .filter(({ skills }) => skills.some((skill) => addedOf(skill.id) > 0 || favorites.value.has(skill.id) || skillIssue(skill.id))).map(({ id }) => id));
const familyOpen = (id: string) => isExpanded(id) || skillSearch.value.trim() !== '';
function stepRank(id: string, by: number) {
  updateRanks(id, String(Math.max(0, addedOf(id) + by)));
}
const totalOf = (skill: { id: string; total: number | null }) =>
  evaluation.value.preview.skills.find(({ id }) => id === skill.id)?.total ?? skill.total;
function rankLine(skill: { id: string; rank: number; total: number | null }) {
  const added = addedOf(skill.id);
  const total = totalOf(skill);
  const text = total === null ? '' : ` · total ${total >= 0 ? '+' : '-'}${Math.abs(total)}`;
  return `${added ? `${skill.rank} → ${skill.rank + added}` : skill.rank} ranks${text}`;
}
const rankCount = computed(() => Object.values(draft.value.skillRanks).reduce((sum, count) => sum + count, 0));
const replacementTargets = computed(() => evaluation.value.replacementChoices.filter(({ grantId }, index, grants) =>
  grants.findIndex((grant) => grant.grantId === grantId) === index));
const ability = (id: AbilityId) => evaluation.value.next.scores[id].score;
const signed = (value: number | null) => value === null ? '—' : value >= 0 ? `+${value}` : String(value);

function updateDie(value: string) {
  inputDie.value = value;
  draft.value.hitDieResult = value === '' ? 0 : Number(value);
}
function changeClass(id: string) {
  draft.value = {
    ...newDraft(id), abilityIncrease: draft.value.abilityIncrease, skillRanks: draft.value.skillRanks,
    picks: Object.fromEntries(Object.entries(draft.value.picks).filter(([id]) => id.startsWith('level-feat:character:'))),
  };
  inputDie.value = '';
  message.value = '';
  activeGroup.value = '';
}
async function changeChoice(command: ChoiceCommand) {
  const next = changePicks(draft.value.picks, evaluation.value.groups, command);
  if (!next) return;
  draft.value.picks = next;
  const slot = evaluation.value.groups.flatMap(({ slots }) => slots).find(({ id }) => id === command.slotId);
  const selected = 'optionId' in command && slot?.selected.find(({ id }) => id === command.optionId);
  await nextTick();
  const target = selected || slot;
  if (target) await choiceEditor.value?.focusField(target.field);
}
function updateRanks(id: string, value: string) {
  const ranks = { ...draft.value.skillRanks };
  if (value === '' || value === '0') delete ranks[id];
  else ranks[id] = Number(value);
  draft.value.skillRanks = ranks;
}
function replacementName(id: string) {
  const spell = props.catalog.spells.find((entry) => entry.id === id);
  if (spell && draft.value.classId === 'oracle') {
    const casting = evaluation.value.preview.classHistory.find(({ id }) => id === 'oracle')?.casting;
    const level = spellLevelFor(spell, 'oracle', casting);
    return level === undefined ? spell.name : `${spell.name} (level ${level})`;
  }
  return spell?.name ?? props.catalog.feats.find((entry) => entry.id === id)?.name ?? id;
}
function operation(grantId: string) {
  return draft.value.replacements.find((entry) => entry.grantId === grantId);
}
const sourcesHref = computed(() => characterHref({ mode: 'character-sources' }, props.session.id));
function replacementSourceMatches(grantId: string, kind: 'feat' | 'spell', query: string) {
  if (kind === 'feat') return disabledSourceMatches(props.catalog, query, { feats: 'combat' });
  const classId = draft.value.classId;
  const progression = evaluation.value.preview;
  const features = progression.ownedFeatureIds;
  const previous = props.catalog.spells.find(({ id }) => id === operation(grantId)?.previousId);
  const casting = progression.classHistory.find(({ id }) => id === classId)?.casting;
  const level = previous && spellLevelFor(previous, classId, casting);
  if (level === undefined) return [];
  return disabledSourceMatches(props.catalog, query, { spells: {
    classId,
    accepts: (spell) => learnableSpellLevel(spell, classId, features) === level,
    overlayClass: (spell) => classId !== 'oracle' ? classId : spell.levels.cleric === level ? 'cleric' : 'druid',
  } });
}
function changeReplacement(grantId: string, previousId: string, optionId = '') {
  const other = draft.value.replacements.filter((entry) => entry.grantId !== grantId);
  draft.value.replacements = previousId ? [...other, { grantId, previousId, optionId }] : other;
}
async function apply() {
  if (saving.value || props.block || !evaluation.value.commit) return;
  saving.value = true;
  message.value = '';
  try {
    const pending = JSON.parse(JSON.stringify(draft.value)) as AdvancementEntry;
    const index = editIndex.value;
    const result = await props.session.commit((current) => {
      const catalog = catalogWithDraft(current, pending, index);
      return index === undefined
        ? evaluateAdvancement(catalog, current, evaluateCharacter(catalog, current), pending).commit
        : evaluateLevelEdit(catalog, current, index, pending).commit;
    });
    if (result.ok) {
      if (index !== undefined) {
        const level = index + 2;
        const savedCatalog = characterCatalog(unfilteredCatalog(props.catalog), result.record.choices);
        const later = evaluateCharacter(savedCatalog, result.record.choices).mechanicalIssues
          .some((issue) => issue.level !== undefined && issue.level > level);
        flash(later ? `Saved level ${level} · Check the open actions for later levels` : `Saved level ${level}`);
      }
      emit('applied');
    } else message.value = result.message;
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <nav class="sheet-bar" aria-label="Level up">
    <div class="app-shell sheet-bar-inner">
      <a class="sheet-back" :href="dashboardHref" :aria-label="`Cancel ${editLevel !== undefined ? 'level edit' : 'level up'} and return to the character sheet for ${characterName}`"><FontAwesomeIcon :icon="icons.arrowLeft" class="button-icon" />{{ characterName }}</a>
      <span v-if="editLevel !== undefined" class="sheet-location">Edit level {{ editLevel }}</span>
      <span v-else class="sheet-location">Level up · Level {{ result.totalLevel }}<template v-if="!block"> <FontAwesomeIcon :icon="icons.arrowRight" class="value-arrow" /> {{ result.totalLevel + 1 }}</template></span>
      <div class="sheet-end">
        <span v-if="!block && evaluation.commit" class="sheet-status" data-tone="ok" role="status">Ready to apply</span>
        <span v-else-if="!block" class="sheet-status still-needed" data-tone="busy" role="status">Still needed:
          <button v-for="item in needed" :key="item.field" type="button" class="link-button" @click="focusNeeded(item.field)">{{ item.label }}</button></span>
        <button v-if="session.status === 'conflict'" type="button" class="button button-secondary sheet-action" @click="emit('reload')">Reload saved character</button>
        <button v-else-if="!block" type="submit" form="level-up-form" class="button button-primary sheet-apply" :disabled="!evaluation.commit || saving">
          {{ editIndex !== undefined ? (saving ? 'Saving level…' : `Save level ${editLevel}`) : saving ? 'Applying level…' : 'Apply level' }}
        </button>
      </div>
    </div>
  </nav>
  <p v-if="message" class="error sheet-error" role="alert">{{ message }}</p>
  <div class="editor-heading">
    <div>
      <h1 id="character-view-heading" tabindex="-1">{{ editLevel !== undefined ? `Edit level ${editLevel}` : 'Level up' }}</h1>
    </div>
  </div>
  <div v-if="noSuchLevel" class="form-section">
    <p role="status">This character has no level {{ editLevel }}.</p>
    <p><a :href="dashboardHref">Back to the character sheet</a></p>
  </div>
  <div v-else-if="block" class="form-section">
    <p role="status">{{ block }}</p>
  </div>
  <p v-if="editLevel === undefined && !block" class="section-note level-up-snapshot">Want to keep this version? <a :href="snapshotsHref">Save a snapshot</a> before you level up, so you can roll back.</p>
  <div v-if="!block && !noSuchLevel && earlier.length" class="earlier-actions">
    <p>{{ earlier.length }} open {{ earlier.length === 1 ? 'action' : 'actions' }} from earlier levels won't block this level up.
      <button type="button" class="button button-secondary" :aria-expanded="earlierOpen" aria-controls="earlier-actions-list"
        @click="earlierOpen = !earlierOpen">{{ earlierOpen ? 'Hide' : 'Show' }}</button></p>
    <ul v-if="earlierOpen" id="earlier-actions-list">
      <li v-for="action in earlier" :key="action.field" :class="{ error: action.conflict }">
        <a :href="editHref(action.field)"><strong v-if="action.label">{{ action.label }} · </strong>{{ action.message }}</a>
      </li>
    </ul>
  </div>
  <div v-if="!block && !noSuchLevel" class="character-workspace">
  <form id="level-up-form" class="builder-form advancement-form" @submit.prevent="apply">
    <fieldset :disabled="saving">
      <section class="form-section" aria-labelledby="advance-class-heading">
        <h2 id="advance-class-heading">Class and hit points</h2>
        <div class="detail-grid">
          <div class="field">
            <label for="advance-class">Class to advance</label>
            <SearchableSelect id="advance-class" :model-value="draft.classId" search-label="Search classes" placeholder="Select a class"
              :disabled="editIndex !== undefined"
              :options="classOptions.map(({ id, title }) => ({ value: id, label: title }))" @update:model-value="changeClass" />
            <p v-if="editIndex !== undefined" class="section-note">The class of a past level can't change.</p>
            <ul v-if="requirements.length" class="error prestige-requirements">
              <li v-for="requirement in requirements" :key="requirement">{{ requirement }}</li>
            </ul>
          </div>
          <div v-if="castingTargets.length > 1" class="field">
            <label for="casting-class">Spellcasting class</label>
            <SearchableSelect id="casting-class" :model-value="draft.castingClassId ?? ''" search-label="Search spellcasting classes"
              placeholder="Choose a spellcasting class" :options="castingTargets.map(({ id, name }) => ({ value: id, label: name }))"
              @update:model-value="draft.castingClassId = $event || undefined" />
            <p class="section-note">Each level adds one casting level to this class.</p>
          </div>
          <div v-if="evaluation.entry" class="field">
            <label for="hit-die-result">Hit Die result</label>
            <div class="die-control">
              <input id="hit-die-result" type="number" required min="1" :max="evaluation.entry.hitDie" step="1"
                :value="inputDie" @input="updateDie(($event.target as HTMLInputElement).value)" />
              <button type="button" class="button button-secondary" @click="updateDie(String(rollHitDie(evaluation.entry!.hitDie)))">
                <FontAwesomeIcon :icon="hitDieIcon(evaluation.entry.hitDie)" class="button-icon" />
                Roll d{{ evaluation.entry.hitDie }}
              </button>
            </div>
          </div>
        </div>
        <p v-if="evaluation.entry" class="hp-preview" role="status">
          Constitution {{ signed(evaluation.next.scores.con.modifier) }} · HP gained <strong>{{ signed(evaluation.hpGain) }}</strong>
        </p>
        <p v-if="inputDie && evaluation.issues.some(({ field }) => field === 'hit-die')" class="error">
          {{ evaluation.issues.find(({ field }) => field === 'hit-die')?.message }}
        </p>
        <p v-for="issue in evaluation.issues.filter(({ field }) => ['alignment', 'deity', 'divine-concept'].includes(field))"
          :key="issue.field" class="error">{{ issue.message }} <a :href="editHref(issue.field)">Edit character information</a></p>
      </section>

      <section v-if="evaluation.entry" class="form-section" aria-labelledby="advance-rewards-heading">
        <h2 id="advance-rewards-heading">Level benefits</h2>
        <div class="detail-grid">
          <div v-if="evaluation.abilityDue" class="field">
            <label for="ability-increase">Ability increase</label>
            <SearchableSelect id="ability-increase" :model-value="draft.abilityIncrease ?? ''" search-label="Search abilities"
              placeholder="Choose an ability" @update:model-value="draft.abilityIncrease = ($event || undefined) as AbilityId | undefined"
              :options="abilities.map((id) => ({
                value: id, label: `${abilityNames[id]} (${base.abilities[id].score} → ${ability(id) === base.abilities[id].score ? (ability(id) ?? 0) + 1 : ability(id)})`,
              }))" />
          </div>
          <div v-if="evaluation.favoredDue" class="field">
            <label for="advance-favored">Favored class benefit</label>
            <SearchableSelect id="advance-favored" :model-value="draft.favoredBenefit ?? ''" search-label="Search benefits"
              placeholder="Choose a benefit" :options="[{ value: 'hp', label: '+1 maximum HP' }, { value: 'skill', label: '+1 skill rank' },
                ...favoredOptions(catalog, choices.raceId, evaluation.entry.id).map((option) => ({
                  value: option.id, label: option.name,
                  disabled: option.id === 'apg-favored-human-oracle' && !!evaluation.favoredSpellReason,
                  title: option.id === 'apg-favored-human-oracle' ? evaluation.favoredSpellReason : undefined,
                }))]"
              @update:model-value="draft.favoredBenefit = $event || undefined" />
          </div>
        </div>
        <p v-if="!evaluation.favoredDue" class="section-note">{{ evaluation.entry.name }} is not a favored class, so this level gives no favored class benefit.</p>
      </section>

      <section v-if="evaluation.rankBudget !== null" class="form-section" aria-labelledby="advance-skills-heading">
        <h2 id="advance-skills-heading">Skill ranks</h2>
        <p id="advance-ranks-budget" role="status">{{ rankCount }} of {{ evaluation.rankBudget }} ranks used · {{ remainingRanks }} remaining · up to {{ rankCap }} ranks per skill</p>
        <div class="field">
          <label for="advance-skill-search">Find a skill</label>
          <input id="advance-skill-search" v-model="skillSearch" type="search" />
        </div>
        <template v-for="(list, index) in skillLists" :key="list.id">
          <section v-if="list.skills.length" :class="index ? 'skill-family' : undefined" :aria-labelledby="index ? `advance-skills-${list.id}` : undefined">
            <SkillFamilyHeading v-if="index" level="h3" :heading-id="`advance-skills-${list.id}`" :controls="`family-${list.id}`" :heading="list.heading"
              :count="familyCount(list.skills.map(({ id }) => ({ rank: addedOf(id) })))" :expanded="familyOpen(list.id)" @toggle="toggleFamily(list.id)" />
            <div v-show="!index || familyOpen(list.id)" :id="index ? `family-${list.id}` : undefined" class="rank-tiles"
              @cauldron-reveal="index && expand(list.id)">
              <div v-for="skill in list.skills" :id="`skill:${skill.id}`" :key="skill.id" class="rank-tile" tabindex="-1" :data-added="addedOf(skill.id) > 0">
                <button type="button" class="heart-button heart-inline" :class="{ on: favorites.has(skill.id) }" :aria-pressed="favorites.has(skill.id)"
                  :aria-label="favorites.has(skill.id) ? `Remove ${skill.name} from favorites` : `Add ${skill.name} to favorites`" @click="toggleHeart(skill.id)">
                  <HeartIcon :filled="favorites.has(skill.id)" />
                </button>
                <span class="rank-tile-text">
                  <span>{{ skill.label }}</span>
                  <span class="rank-tile-sub">{{ rankLine(skill) }}</span>
                  <span v-if="skill.classSkill" class="skill-class-badge">Class skill</span>
                </span>
                <RankStepper :name="skill.name" :added="addedOf(skill.id)" :can-add="canAddRank(skill)"
                  @add="stepRank(skill.id, 1)" @remove="stepRank(skill.id, -1)" />
              </div>
            </div>
          </section>
        </template>
      </section>

      <ChoiceEditor v-if="evaluation.groups.length" ref="choiceEditor" v-model:active-group="activeGroup" :groups="evaluation.groups"
        :catalog="catalog" :sources-href="sourcesHref"
        :inspector-target="inspector" @select="changeChoice" />
      <section v-if="replacementTargets.length" class="form-section">
        <h2>Optional replacements</h2>
        <div v-for="record in replacementTargets" :key="record.grantId" class="detail-grid">
          <div class="field">
            <label :for="record.grantId">Replace a {{ record.kind }}</label>
            <SearchableSelect :id="record.grantId" :model-value="operation(record.grantId)?.previousId ?? ''"
              :search-label="`Search current ${record.kind}s`" placeholder="Keep current choices"
              @update:model-value="changeReplacement(record.grantId, $event)"
              :options="evaluation.replacementChoices.filter(({ grantId }) => grantId === record.grantId)
                .map(({ previousId }) => ({ value: previousId, label: replacementName(previousId) }))" />
          </div>
          <div v-if="operation(record.grantId)" class="field">
            <label :for="`new-${record.grantId}`">New {{ record.kind }}</label>
            <SearchableSelect :id="`new-${record.grantId}`" :model-value="operation(record.grantId)?.optionId ?? ''"
              :search-label="`Search replacement ${record.kind}s`" placeholder="Choose a replacement"
              :disabled-matches="(query) => replacementSourceMatches(record.grantId, record.kind, query)" :sources-href="sourcesHref"
              @update:model-value="changeReplacement(record.grantId, operation(record.grantId)!.previousId, $event)"
              :options="(evaluation.replacementChoices.find((item) => item.grantId === record.grantId
                && item.previousId === operation(record.grantId)?.previousId)?.options ?? [])
                .map((id) => ({ value: id, label: replacementName(id) }))" />
          </div>
        </div>
      </section>

    </fieldset>
    <nav class="form-end step-actions" aria-label="Level up actions">
      <a :href="dashboardHref" class="action-text">Cancel</a>
      <span v-if="!evaluation.commit" class="still-needed">Still needed:
        <button v-for="item in needed" :key="item.field" type="button" class="link-button" @click="focusNeeded(item.field)">{{ item.label }}</button></span>
      <button v-if="session.status === 'conflict'" type="button" class="button button-secondary step-next" @click="emit('reload')">Reload saved character</button>
      <button v-else type="submit" class="button button-primary step-next" :disabled="!evaluation.commit || saving">{{ editIndex !== undefined ? (saving ? 'Saving level…' : `Save level ${editLevel}`) : saving ? 'Applying level…' : 'Apply level' }}</button>
    </nav>
  </form>
  <aside class="editor-context" aria-label="What this level does">
    <section v-if="evaluation.entry" class="context-card" aria-labelledby="level-preview-heading">
      <h3 id="level-preview-heading">At level {{ base.totalLevel + 1 }}</h3>
      <p>{{ evaluation.preview.classBreakdown.map(({ name, level }) => `${name} ${level}`).join(' / ') }}</p>
      <dl class="level-preview">
        <div><dt>Maximum HP</dt><dd>{{ base.stats.hp ?? '—' }} <FontAwesomeIcon :icon="icons.arrowRight" class="value-arrow" /> {{ evaluation.preview.stats.hp ?? '—' }}</dd></div>
        <div><dt>Base attack bonus</dt><dd>{{ signed(base.stats.bab) }} <FontAwesomeIcon :icon="icons.arrowRight" class="value-arrow" /> {{ signed(evaluation.preview.stats.bab) }}</dd></div>
        <div><dt>Fortitude (CON)</dt><dd>{{ signed(base.stats.fort) }} <FontAwesomeIcon :icon="icons.arrowRight" class="value-arrow" /> {{ signed(evaluation.preview.stats.fort) }}</dd></div>
        <div><dt>Reflex (DEX)</dt><dd>{{ signed(base.stats.ref) }} <FontAwesomeIcon :icon="icons.arrowRight" class="value-arrow" /> {{ signed(evaluation.preview.stats.ref) }}</dd></div>
        <div><dt>Will (WIS)</dt><dd>{{ signed(base.stats.will) }} <FontAwesomeIcon :icon="icons.arrowRight" class="value-arrow" /> {{ signed(evaluation.preview.stats.will) }}</dd></div>
      </dl>
    </section>
    <p v-else class="context-card section-note">Choose a class to advance to see what the level adds.</p>
    <section v-if="newClass" class="context-card" aria-labelledby="new-class-heading">
      <h3 id="new-class-heading">New class: {{ newClass.name }}</h3>
      <p><strong>Hit die</strong> d{{ newClass.hitDie }} · <strong>Skill ranks</strong> {{ newClass.skillRanks }} + Int per level</p>
      <p><strong>Base attack</strong> {{ newClass.attack }} · <strong>Good saves</strong> {{ newClass.goodSaves }}</p>
      <p><strong>Level 1 features</strong> {{ newClass.features.join(', ') }}</p>
      <p v-if="newClass.proficiencies.length"><strong>New proficiencies</strong> {{ newClass.proficiencies.join(', ') }}</p>
      <details v-if="newClass.classSkills.length" class="context-skills">
        <summary><strong>New class skills</strong> ({{ newClass.classSkills.length }})</summary>
        <p>{{ newClass.classSkills.join(', ') }}</p>
      </details>
    </section>
    <div ref="inspector" class="advancement-inspector"></div>
  </aside>
  </div>
</template>

<style scoped>
.advancement-form > fieldset { border: 0; margin: 0; padding: 0; min-inline-size: 0; }
.advancement-form .form-section + .form-section { margin-block-start: 1.5rem; }
.die-control { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; }
.die-control input { inline-size: 5rem; }
.hp-preview { margin-block-end: 0; }
.advancement-form td input { inline-size: 4rem; }
.advancement-inspector:empty { display: none; }
.level-preview { display: grid; gap: .25rem; margin: .5rem 0 0; }
.level-preview > div { display: flex; justify-content: space-between; gap: .75rem; }
.level-preview dd { margin-inline-start: 0; font-variant-numeric: tabular-nums; font-weight: 650; }
.level-preview dt { color: var(--muted); }
</style>
