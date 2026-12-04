<script setup lang="ts">
import { computed } from 'vue';
import type { Catalog } from '../catalog/types';
import { abilityNames, type CharacterChoices, type CompanionChoices, type evaluateCharacter } from '../engine/character';
import { characterHref } from '../engine/character-sections';
import { changePicks } from '../engine/choices';
import { evaluateGrants, levelGrants } from '../engine/level-grants';
import { companionTricks, evaluateCompanion, oracleMountOptions, replaceOracleMount } from '../engine/companion';
import type { DraftSession } from '../storage/draft-session';
import RankStepper from './RankStepper.vue';
import SearchableSelect from './SearchableSelect.vue';
import { signed } from './useTable';
import { useTableUndo } from './useTableUndo';

const props = defineProps<{
  catalog: Catalog;
  choices: CharacterChoices;
  result: ReturnType<typeof evaluateCharacter>;
  session: DraftSession;
  characterId: string;
}>();
const { apply } = useTableUndo(props);

const view = computed(() => evaluateCompanion(props.catalog, props.choices, props.result));
const picks = computed<CompanionChoices>(() => props.choices.companion ?? {});
const classHref = computed(() => characterHref({ mode: 'edit', section: 'class' }, props.characterId));
const allowance = computed(() => view.value?.allowance);
const mountChoice = computed(() => {
  const { catalog, choices, result } = props;
  const rider = result.classBreakdown.find(({ id }) => id === 'cavalier' || id === 'samurai');
  if (!rider || (view.value && view.value.classId !== rider.id)) return;
  const slotId = `${rider.id}-mount:${rider.id}:1`;
  let groups = result.choiceGroups;
  const index = choices.classId === rider.id ? -1 : choices.advancement.findIndex(({ classId }) => classId === rider.id);
  const entry = index < 0 ? undefined : choices.advancement[index];
  const currentPicks = entry?.picks ?? choices.picks;
  if (entry) {
    const riderClass = catalog.classes.find(({ id }) => id === rider.id);
    const grant = riderClass && levelGrants(catalog, riderClass, 1, 1).find(({ id }) => id === slotId);
    if (!grant) return;
    groups = evaluateGrants(catalog, choices, [grant], { [slotId]: currentPicks[slotId] ?? [] }, {
      raceId: choices.raceId, classId: rider.id, classLevels: new Map(result.classBreakdown.map(({ id, level }) => [id, level])),
    }).groups;
  }
  const slot = groups.flatMap(({ slots }) => slots).find(({ id }) => id === slotId);
  return slot && { slot, groups, currentPicks, index };
});
const mountOptions = computed(() => mountChoice.value?.slot.options.map(({ id, name, reason }) =>
  ({ value: id, label: name, disabled: Boolean(reason), title: reason })) ?? []);
const bondedOptions = computed(() => oracleMountOptions(props.catalog, props.result).map(({ id, name }) => ({ value: id, label: name })));
const unavailableBond = computed(() => Boolean(picks.value.oracleMount && !bondedOptions.value.some(({ value }) => value === picks.value.oracleMount)));
const showBondedPicker = computed(() => bondedOptions.value.length > 0 || (unavailableBond.value && !view.value && !mountChoice.value));

function chooseBondedMount(id: string) {
  if (props.session.status === 'conflict') return;
  const next = replaceOracleMount(props.catalog, props.result, picks.value, id);
  const option = bondedOptions.value.find(({ value }) => value === next?.oracleMount);
  if (next && option) apply({ companion: next }, `Chose ${option.label} as bonded mount`);
}

function chooseMount(id: string) {
  const choice = mountChoice.value;
  if (!choice || props.session.status === 'conflict') return;
  const { slot, groups, currentPicks, index } = choice;
  const next = changePicks(currentPicks, groups, { slotId: slot.id, optionId: id });
  if (!next) return;
  if (index < 0) props.session.choices.picks = next;
  else props.session.choices.advancement = props.choices.advancement.map((entry, at) => at === index ? { ...entry, picks: next } : entry);
  void props.session.flush();
}

const subLine = computed(() => {
  const companion = view.value;
  if (!companion) return '';
  const parts = [companion.species, companion.subLabel, companion.levelParts.join(', ')];
  if (companion.kind !== 'familiar' && (companion.classId !== 'druid' || companion.level !== companion.classLevel || companion.levelParts.length > 1)) {
    parts.push(`as a level ${companion.level} druid companion`);
  }
  if (companion.kind === 'familiar' && companion.levelParts.length > 1) parts.push(`familiar level ${companion.level}`);
  return parts.join(' · ');
});

const speedText = computed(() => {
  const speed = view.value?.speed;
  if (!speed) return '';
  const fly = speed.fly ? `fly ${speed.fly} ft. (${speed.flyManeuver ?? 'average'})` : '';
  return [speed.land > 0 ? `${speed.land} ft.` : '', speed.climb ? `climb ${speed.climb} ft.` : '', speed.swim ? `swim ${speed.swim} ft.` : '',
    speed.burrow ? `burrow ${speed.burrow} ft.` : '', fly].filter(Boolean).join(', ');
});

const dexConLabel = computed(() => view.value?.advancementLevel
  ? `Take +2 Dex and +2 Con instead of the ${view.value.advancementLevel}th-level advancement` : '');
function setDexCon(checked: boolean) {
  change({ dexCon: checked ? true : undefined },
    checked ? `${view.value?.name} takes +2 Dex and +2 Con instead of its advancement` : `${view.value?.name} takes its advancement`);
}

/** Saves picks through the shared Undo. */
function change(patch: Partial<CompanionChoices>, message: string) {
  const next: CompanionChoices = { ...picks.value, ...patch };
  for (const key of Object.keys(next) as (keyof CompanionChoices)[]) {
    const value = next[key];
    if (value === undefined || (Array.isArray(value) && !value.length) || (typeof value === 'object' && !Array.isArray(value) && !Object.keys(value).length)) delete next[key];
  }
  apply({ companion: Object.keys(next).length ? next : undefined }, message);
}

function rename(event: Event) {
  const name = (event.target as HTMLInputElement).value.slice(0, 40);
  const next: CompanionChoices = { ...picks.value, name };
  if (!name.trim()) delete next.name;
  props.session.choices.companion = next;
  void props.session.flush();
}

const abilityEntries = Object.entries(abilityNames) as [keyof typeof abilityNames, string][];
const increaseLevels = [4, 9, 14, 20];
const increaseSlots = computed(() => increaseLevels.slice(0, allowance.value?.increases ?? 0).map((level, index) => ({
  level, index, value: picks.value.increases?.[index] ?? '',
})));
function setIncrease(index: number, value: string) {
  const list = [...(picks.value.increases ?? [])];
  if (value) list[index] = value as never;
  else list.splice(index, 1);
  change({ increases: list }, value ? `${view.value?.name} gains ${abilityNames[value as keyof typeof abilityNames]} at level ${increaseLevels[index]}` : `${view.value?.name} loses an ability increase`);
}

const featName = (id: string) => props.catalog.feats.find((feat) => feat.id === id)?.name ?? id;
const featFull = computed(() => (picks.value.feats?.length ?? 0) >= (allowance.value?.feats ?? 0));
const featOptions = computed(() => (allowance.value?.allowedFeats ?? [])
  .filter((id) => !picks.value.feats?.includes(id)).map((id) => ({ value: id, label: featName(id) })));
function addFeat(id: string) {
  if (!id || featFull.value) return;
  change({ feats: [...(picks.value.feats ?? []), id] }, `${view.value?.name} learns ${featName(id)}`);
}
function removeFeat(id: string) {
  change({ feats: (picks.value.feats ?? []).filter((entry) => entry !== id) }, `${view.value?.name} drops ${featName(id)}`);
}

const trickFull = computed(() => (picks.value.tricks?.length ?? 0) >= (allowance.value?.tricks ?? 0));
function toggleTrick(id: string, name: string, on: boolean) {
  const list = picks.value.tricks ?? [];
  change({ tricks: on ? [...list, id] : list.filter((entry) => entry !== id) }, on ? `${view.value?.name} learns ${name}` : `${view.value?.name} forgets ${name}`);
}

const skillRows = computed(() => view.value?.skills ?? []);
const spent = computed(() => skillRows.value.reduce((sum, skill) => sum + skill.ranks, 0));
function stepRank(id: string, name: string, delta: number) {
  const ranks = { ...(picks.value.skillRanks ?? {}) };
  const next = (ranks[id] ?? 0) + delta;
  if (next > 0) ranks[id] = next;
  else delete ranks[id];
  change({ skillRanks: ranks }, `${view.value?.name} ${delta > 0 ? 'gains' : 'loses'} a rank in ${name}`);
}
</script>

<template>
  <div class="editor-heading">
    <div><h1 id="character-view-heading" tabindex="-1">{{ view?.label ?? (mountChoice || showBondedPicker ? 'Mount' : 'Companion') }}</h1></div>
  </div>

  <section v-if="mountChoice" class="form-section" aria-labelledby="mount-choice-label">
    <div class="field">
      <label id="mount-choice-label" for="mount-choice">{{ mountChoice.slot.name }}</label>
      <SearchableSelect id="mount-choice" :model-value="mountChoice.currentPicks[mountChoice.slot.id]?.[0] ?? ''" :options="mountOptions"
        search-label="Search mounts" placeholder="Choose a mount" @update:model-value="chooseMount" />
    </div>
  </section>

  <section v-if="showBondedPicker" class="form-section" aria-labelledby="bonded-mount-label">
    <div class="field">
      <label id="bonded-mount-label" for="bonded-mount">Bonded mount</label>
      <SearchableSelect id="bonded-mount" :model-value="unavailableBond ? '' : picks.oracleMount ?? ''" :options="bondedOptions"
        search-label="Search mounts" placeholder="Choose a mount" :disabled="!bondedOptions.length" @update:model-value="chooseBondedMount" />
      <p v-if="unavailableBond" class="section-note">The saved bonded mount is unavailable. {{ bondedOptions.length ? 'Choose another mount to replace it.' : 'Restore access to Bonded Mount to choose a mount.' }}</p>
    </div>
  </section>

  <section v-if="!view && !mountChoice && !showBondedPicker" class="form-section companion-empty">
    <p>This character has no companion. Druids, rangers from level 4 (hunter's bond), paladins from level 5 (divine bond), wizards and arcane-bloodline sorcerers choose one in their class features.</p>
    <p><a class="button button-secondary" :href="classHref">Choose class features</a></p>
  </section>

  <template v-if="view">
    <section class="form-section companion-identity" aria-labelledby="companion-name-heading">
      <h2 id="companion-name-heading" class="visually-hidden">{{ view.label }} name</h2>
      <div class="field companion-name">
        <label for="companion-name">Name</label>
        <input id="companion-name" type="text" maxlength="40" autocomplete="off" :placeholder="view.species" :value="picks.name ?? ''" @input="rename" />
      </div>
      <p class="section-note companion-subline">{{ subLine }}</p>
      <p v-if="view.masterBenefit" class="companion-benefit">Master gains: {{ view.masterBenefit }}</p>
    </section>

    <section class="form-section" aria-labelledby="companion-stats-heading">
      <h2 id="companion-stats-heading">Stats</h2>
      <dl class="customizer-summary companion-abilities">
        <div v-for="[id, name] in abilityEntries" :key="id">
          <dt>{{ name }}</dt><dd>{{ view.abilities[id].score }} ({{ signed(view.abilities[id].modifier) }})</dd>
        </div>
      </dl>
      <dl class="customizer-summary">
        <div><dt>Hit dice</dt><dd>{{ view.hd }}</dd></div>
        <div><dt>Hit points</dt><dd>{{ view.hp }}</dd></div>
        <div><dt>AC</dt><dd>AC {{ view.ac }} · touch {{ view.touchAc }} · flat-footed {{ view.flatFootedAc }}</dd></div>
        <div><dt>Initiative</dt><dd>{{ signed(view.initiative) }}</dd></div>
        <div><dt>Saves</dt><dd>Fort {{ signed(view.saves.fort) }} · Ref {{ signed(view.saves.ref) }} · Will {{ signed(view.saves.will) }}</dd></div>
        <div><dt>Base attack</dt><dd>{{ signed(view.bab) }}</dd></div>
        <div><dt>CMB</dt><dd>{{ signed(view.cmb) }}</dd></div>
        <div><dt>CMD</dt><dd>{{ view.cmd }}</dd></div>
        <div><dt>Speed</dt><dd>{{ speedText }}</dd></div>
        <div v-if="view.sr"><dt>Spell resistance</dt><dd>{{ view.sr }}</dd></div>
      </dl>
      <h3>Attacks</h3>
      <ul class="companion-list">
        <li v-for="attack in view.attacks" :key="attack.text">{{ attack.text }}</li>
      </ul>
      <h3>Special</h3>
      <ul class="companion-list">
        <li v-for="item in view.special" :key="item">{{ item }}</li>
      </ul>
    </section>

    <section v-if="view.kind === 'familiar'" class="form-section" aria-labelledby="companion-skills-heading">
      <h2 id="companion-skills-heading">Skills</h2>
      <ul class="companion-skill-list">
        <li v-for="skill in skillRows" :key="skill.id"><span>{{ skill.name }}</span><strong>{{ signed(skill.total) }}</strong></li>
      </ul>
    </section>

    <section v-if="allowance" class="form-section companion-choices" aria-labelledby="companion-choices-heading">
      <h2 id="companion-choices-heading">Choices</h2>
      <ul v-if="view.issues.length" class="companion-issues" role="status">
        <li v-for="issue in view.issues" :key="issue" class="error">{{ issue }}</li>
      </ul>

      <div v-if="view.kind !== 'familiar' && view.advancementLevel" class="companion-group">
        <label class="check-row companion-dex-con" for="companion-dex-con">
          <input id="companion-dex-con" type="checkbox" :checked="view.dexCon" @change="setDexCon(($event.target as HTMLInputElement).checked)" />
          <span>{{ dexConLabel }}</span>
        </label>
      </div>

      <fieldset v-if="increaseSlots.length" class="field companion-group">
        <legend>Ability increases</legend>
        <div class="companion-increases">
          <div v-for="slot in increaseSlots" :key="slot.level" class="field">
            <label :for="`companion-increase-${slot.level}`">Level {{ slot.level }}</label>
            <select :id="`companion-increase-${slot.level}`" :value="slot.value" :disabled="slot.index > (picks.increases?.length ?? 0)"
              @change="setIncrease(slot.index, ($event.target as HTMLSelectElement).value)">
              <option value="">Choose</option>
              <option v-for="[id, name] in abilityEntries" :key="id" :value="id">{{ name }}</option>
            </select>
          </div>
        </div>
      </fieldset>

      <div class="companion-group" role="group" aria-labelledby="companion-feats-heading">
        <h3 id="companion-feats-heading">Feats ({{ picks.feats?.length ?? 0 }} of {{ allowance.feats }})</h3>
        <ul v-if="view.feats.length" class="companion-list companion-feat-list">
          <li v-for="feat in view.feats" :key="feat.id">
            <span>{{ feat.name }}</span>
            <button type="button" class="button button-secondary" :aria-label="`Remove ${feat.name}`" @click="removeFeat(feat.id)">Remove</button>
          </li>
        </ul>
        <SearchableSelect id="companion-feat-add" model-value="" search-label="Search feats" placeholder="Add a feat"
          :options="featOptions" :disabled="featFull" @update:model-value="addFeat" />
      </div>

      <fieldset class="field companion-group">
        <legend>Tricks ({{ picks.tricks?.length ?? 0 }} of {{ allowance.tricks }})</legend>
        <p class="section-note">{{ allowance.bonusTricks }} bonus {{ allowance.bonusTricks === 1 ? 'trick needs' : 'tricks need' }} no training.</p>
        <label v-for="trick in companionTricks" :key="trick.id" class="check-row companion-trick">
          <input type="checkbox" :checked="picks.tricks?.includes(trick.id)" :disabled="trickFull && !picks.tricks?.includes(trick.id)"
            @change="toggleTrick(trick.id, trick.name, ($event.target as HTMLInputElement).checked)" />
          <span><strong>{{ trick.name }}</strong> · DC {{ trick.dc }} · {{ trick.text }}</span>
        </label>
      </fieldset>

      <div class="companion-group" role="group" aria-labelledby="companion-ranks-heading">
        <h3 id="companion-ranks-heading">Skill ranks ({{ spent }} of {{ allowance.skills }})</h3>
        <ul class="companion-skill-list">
          <li v-for="skill in skillRows" :key="skill.id">
            <span>{{ skill.name }}</span>
            <span class="companion-rank">
              <RankStepper :name="skill.name" :added="skill.ranks" :can-add="skill.ranks < view.hd && spent < allowance.skills"
                @add="stepRank(skill.id, skill.name, 1)" @remove="stepRank(skill.id, skill.name, -1)" />
              <strong>{{ signed(skill.total) }}</strong>
            </span>
          </li>
        </ul>
      </div>
    </section>
  </template>
</template>
