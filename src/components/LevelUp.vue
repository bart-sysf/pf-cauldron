<script setup lang="ts">
import SearchableSelect from './SearchableSelect.vue';
import { computed, nextTick, ref } from 'vue';
import type { AbilityId, Catalog } from '../catalog/types';
import { abilities, abilityNames, evaluateCharacter, type AdvancementEntry, type CharacterChoices } from '../engine/character';
import { changePicks, type ChoiceCommand } from '../engine/choices';
import { evaluateAdvancement, rollHitDie } from '../engine/progression';
import type { DraftSession } from '../storage/draft-session';
import ChoiceEditor from './ChoiceEditor.vue';
import { fuzzyMatch, highlightParts } from '../engine/fuzzy';

const props = defineProps<{
  catalog: Catalog;
  choices: CharacterChoices;
  result: ReturnType<typeof evaluateCharacter>;
  session: DraftSession;
  dashboardHref: string;
  block?: string;
  editHref: (field: string) => string;
}>();
const emit = defineEmits<{ applied: []; reload: [] }>();

const classes = computed(() => props.catalog.classes.filter((entry) =>
  (props.result.classBreakdown.find(({ id }) => id === entry.id)?.level ?? 0) < (entry.progression?.levels.length ?? 1)));
const newDraft = (classId: string): AdvancementEntry => ({ classId, hitDieResult: 0, skillRanks: {}, picks: {}, replacements: [] });
const draft = ref(newDraft(classes.value.some(({ id }) => id === props.choices.classId) ? props.choices.classId : ''));
const inputDie = ref('');
const saving = ref(false);
const message = ref('');
const activeGroup = ref('');
const choiceEditor = ref<InstanceType<typeof ChoiceEditor>>();
const inspector = ref<HTMLElement>();
const skillSearch = ref('');
const evaluation = computed(() => evaluateAdvancement(props.catalog, props.choices, props.result, draft.value));
const classOptions = computed(() => classes.value.map((entry) => {
  const level = props.result.classBreakdown.find(({ id }) => id === entry.id)?.level ?? 0;
  return { ...entry, title: level ? `${entry.name} ${level} → ${level + 1}` : `${entry.name} 1` };
}));
const characterName = computed(() => props.choices.name.trim() || 'Unnamed character');
const pendingIssues = computed(() => evaluation.value.issues.filter(({ field }) => field !== 'hit-die'));
const visibleSkills = computed(() => {
  return props.result.skills.flatMap((skill) => {
    const match = fuzzyMatch(skillSearch.value, skill.name);
    return match || draft.value.skillRanks[skill.id]
      ? [{ ...skill, parts: highlightParts(skill.name, match?.indices ?? []) }] : [];
  });
});
const rankCount = computed(() => Object.values(draft.value.skillRanks).reduce((sum, count) => sum + count, 0));
const replacementTargets = computed(() => evaluation.value.replacementChoices.filter(({ grantId }, index, grants) =>
  grants.findIndex((grant) => grant.grantId === grantId) === index));
const ability = (id: AbilityId) => evaluation.value.next.scores[id].score;
const signed = (value: number | null) => value === null ? '—' : value >= 0 ? `+${value}` : String(value);
const dieFaces: Record<number, string> = {
  6: '3,3 21,3 21,21 3,21',
  8: '12,2 22,12 12,22 2,12',
  10: '12,2 22,9 18,21 6,21 2,9',
  12: '12,2 21,8 21,16 12,22 3,16 3,8',
};
const dieEdges: Record<number, string> = {
  6: 'M3 3l5 5h13M8 8v13', 8: 'M12 2 8 12l4 10 4-10-4-10M2 12h20',
  10: 'M12 2 7 12l5 9 5-9-5-10M2 9l5 3m10 0 5-3', 12: 'm12 6 6 4-2 7H8l-2-7 6-4ZM12 2v4m9 2-3 2m3 6-5 1m-4 5-4-5m-5-1 5 1m-5-9 3 2',
};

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
  return props.catalog.spells.find((entry) => entry.id === id)?.name
    ?? props.catalog.feats.find((entry) => entry.id === id)?.name ?? id;
}
function operation(grantId: string) {
  return draft.value.replacements.find((entry) => entry.grantId === grantId);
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
    const result = await props.session.commit((current) =>
      evaluateAdvancement(props.catalog, current, evaluateCharacter(props.catalog, current), pending).commit);
    if (result.ok) emit('applied');
    else message.value = result.message;
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <nav class="sheet-bar" aria-label="Level up">
    <div class="app-shell sheet-bar-inner">
      <a class="sheet-back" :href="dashboardHref" :aria-label="`Cancel level up and return to the character sheet for ${characterName}`">← {{ characterName }}</a>
      <span class="sheet-location">Level up · Level {{ result.totalLevel }}<template v-if="!block"> → {{ result.totalLevel + 1 }}</template></span>
      <div class="sheet-end">
        <span v-if="!block" class="sheet-status" :data-tone="evaluation.commit ? 'ok' : 'busy'" role="status">{{ evaluation.commit ? 'Ready to apply' : `${pendingIssues.length || 'Some'} ${pendingIssues.length === 1 ? 'choice' : 'choices'} needed` }}</span>
        <button v-if="session.status === 'conflict'" type="button" class="button button-secondary sheet-action" @click="emit('reload')">Reload saved character</button>
        <button v-else-if="!block" type="submit" form="level-up-form" class="button button-primary sheet-apply" :disabled="!evaluation.commit || saving">
          {{ saving ? 'Applying level…' : 'Apply level' }}
        </button>
      </div>
    </div>
  </nav>
  <p v-if="message" class="error sheet-error" role="alert">{{ message }}</p>
  <div class="editor-heading">
    <div>
      <h1 id="character-view-heading" tabindex="-1">Level up</h1>
    </div>
  </div>
  <div v-if="block" class="form-section">
    <p role="status">{{ block }}</p>
    <ul v-if="result.mechanicalIssues.length">
      <li v-for="issue in result.mechanicalIssues" :key="issue.field">
        <a :href="editHref(issue.field)">{{ issue.message }}</a>
      </li>
    </ul>
    <a v-if="Object.keys(session.pendingRanks).length" :href="editHref('skills')">Review pending skill ranks</a>
  </div>
  <div v-else class="character-workspace">
  <form id="level-up-form" class="builder-form advancement-form" @submit.prevent="apply">
    <fieldset :disabled="saving">
      <section class="form-section" aria-labelledby="advance-class-heading">
        <h2 id="advance-class-heading">Class and hit points</h2>
        <div class="detail-grid">
          <div class="field">
            <label for="advance-class">Class to advance</label>
            <SearchableSelect id="advance-class" :model-value="draft.classId" search-label="Search classes" placeholder="Select a class"
              :options="classOptions.map(({ id, title }) => ({ value: id, label: title }))" @update:model-value="changeClass" />
          </div>
          <div v-if="evaluation.entry" class="field">
            <label for="hit-die-result">Hit Die result</label>
            <div class="die-control">
              <input id="hit-die-result" type="number" required min="1" :max="evaluation.entry.hitDie" step="1"
                :value="inputDie" @input="updateDie(($event.target as HTMLInputElement).value)" />
              <button type="button" class="button button-secondary" @click="updateDie(String(rollHitDie(evaluation.entry!.hitDie)))">
                <svg class="die-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
                  <polygon :points="dieFaces[evaluation.entry.hitDie]" />
                  <path :d="dieEdges[evaluation.entry.hitDie]" />
                </svg>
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

      <section v-if="evaluation.entry && (evaluation.abilityDue || evaluation.favoredDue)" class="form-section" aria-labelledby="advance-rewards-heading">
        <h2 id="advance-rewards-heading">Level benefits</h2>
        <div class="detail-grid">
          <div v-if="evaluation.abilityDue" class="field">
            <label for="ability-increase">Ability increase</label>
            <SearchableSelect id="ability-increase" :model-value="draft.abilityIncrease ?? ''" search-label="Search abilities"
              placeholder="Choose an ability" @update:model-value="draft.abilityIncrease = ($event || undefined) as AbilityId | undefined"
              :options="abilities.map((id) => ({
                value: id, label: `${abilityNames[id]} (${result.abilities[id].score} → ${ability(id) === result.abilities[id].score ? (ability(id) ?? 0) + 1 : ability(id)})`,
              }))" />
          </div>
          <div v-if="evaluation.favoredDue" class="field">
            <label for="advance-favored">Favored class benefit</label>
            <SearchableSelect id="advance-favored" :model-value="draft.favoredBenefit ?? ''" search-label="Search benefits"
              placeholder="Choose a benefit" :options="[{ value: 'hp', label: '+1 maximum HP' }, { value: 'skill', label: '+1 skill rank' }]"
              @update:model-value="draft.favoredBenefit = ($event || undefined) as typeof draft.favoredBenefit" />
          </div>
        </div>
      </section>

      <section v-if="evaluation.rankBudget !== null" class="form-section" aria-labelledby="advance-skills-heading">
        <h2 id="advance-skills-heading">Skill ranks</h2>
        <p role="status">{{ rankCount }} / {{ evaluation.rankBudget }} ranks assigned</p>
        <div class="field">
          <label for="advance-skill-search">Find a skill</label>
          <input id="advance-skill-search" v-model="skillSearch" type="search" />
        </div>
        <details class="dashboard-details">
          <summary>Allocate ranks</summary>
          <table class="builder-table">
            <thead><tr><th scope="col">Skill</th><th scope="col">Current ranks</th><th scope="col">Add ranks</th></tr></thead>
            <tbody><tr v-for="skill in visibleSkills" :key="skill.id">
              <th scope="row"><template v-for="(part, partIndex) in skill.parts" :key="partIndex"><mark v-if="part.mark">{{ part.text }}</mark><template v-else>{{ part.text }}</template></template></th><td>{{ skill.rank }}</td>
              <td><input type="number" min="0" :max="evaluation.totalLevel - skill.rank" step="1" :aria-label="`Add ranks to ${skill.name}`"
                :value="draft.skillRanks[skill.id] || ''" @input="updateRanks(skill.id, ($event.target as HTMLInputElement).value)" /></td>
            </tr></tbody>
          </table>
        </details>
      </section>

      <ChoiceEditor v-if="evaluation.groups.length" ref="choiceEditor" v-model:active-group="activeGroup" :groups="evaluation.groups"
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
      <button v-if="session.status === 'conflict'" type="button" class="button button-secondary step-next" @click="emit('reload')">Reload saved character</button>
      <button v-else type="submit" class="button button-primary step-next" :disabled="!evaluation.commit || saving">{{ saving ? 'Applying level…' : 'Apply level' }}</button>
    </nav>
  </form>
  <aside class="editor-context" aria-label="What this level does">
    <section v-if="evaluation.entry" class="context-card" aria-labelledby="level-preview-heading">
      <h3 id="level-preview-heading">At level {{ result.totalLevel + 1 }}</h3>
      <p>{{ evaluation.preview.classBreakdown.map(({ name, level }) => `${name} ${level}`).join(' / ') }}</p>
      <dl class="level-preview">
        <div><dt>Maximum HP</dt><dd>{{ result.stats.hp ?? '—' }} → {{ evaluation.preview.stats.hp ?? '—' }}</dd></div>
        <div><dt>Base attack bonus</dt><dd>{{ signed(result.stats.bab) }} → {{ signed(evaluation.preview.stats.bab) }}</dd></div>
        <div><dt>Fortitude</dt><dd>{{ signed(result.stats.fort) }} → {{ signed(evaluation.preview.stats.fort) }}</dd></div>
        <div><dt>Reflex</dt><dd>{{ signed(result.stats.ref) }} → {{ signed(evaluation.preview.stats.ref) }}</dd></div>
        <div><dt>Will</dt><dd>{{ signed(result.stats.will) }} → {{ signed(evaluation.preview.stats.will) }}</dd></div>
      </dl>
      <details v-if="pendingIssues.length" class="dashboard-details">
        <summary>Choices still needed ({{ pendingIssues.length }})</summary>
        <ul><li v-for="issue in pendingIssues" :key="`${issue.field}:${issue.message}`">{{ issue.message }}</li></ul>
      </details>
    </section>
    <p v-else class="context-card section-note">Choose a class to advance to see what the level adds.</p>
    <div ref="inspector" class="advancement-inspector"></div>
  </aside>
  </div>
</template>

<style scoped>
.advancement-form > fieldset { border: 0; margin: 0; padding: 0; min-inline-size: 0; }
.advancement-form .form-section + .form-section { margin-block-start: 1.5rem; }
.die-control { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; }
.die-control input { inline-size: 5rem; }
.die-icon { inline-size: 1.25rem; block-size: 1.25rem; margin-inline-end: .35rem; vertical-align: middle; }
.hp-preview { margin-block-end: 0; }
.advancement-form td input { inline-size: 4rem; }
.advancement-inspector:empty { display: none; }
.level-preview { display: grid; gap: .25rem; margin: .5rem 0 0; }
.level-preview > div { display: flex; justify-content: space-between; gap: .75rem; }
.level-preview dd { margin-inline-start: 0; font-variant-numeric: tabular-nums; font-weight: 650; }
.level-preview dt { color: var(--muted); }
</style>
