<script setup lang="ts">
import { computed, ref } from 'vue';
import { fuzzyMatch } from '../engine/fuzzy';
import { inspirationView } from '../engine/investigator';
import {
  compressFamily, familyCount, groupFavorites, groupSkills, skillFamilies, toggleFavoriteSkill, type SkillFamily,
} from '../engine/skill-allocation';
import SkillFamilyHeading from './SkillFamilyHeading.vue';
import TableSkillRow from './TableSkillRow.vue';
import { useSkillFamilies } from './useSkillFamilies';
import { signed, useTable, type TableProps } from './useTable';

const props = defineProps<TableProps>();
const { locked, state } = useTable(props);
const inspiration = computed(() => inspirationView(props.catalog, props.result, state.value));
const freeSkills = computed(() => new Set(inspiration.value?.freeSkills));
/** The inspiration die on skills where spending costs nothing. */
const inspirationFor = (id: string) => inspiration.value && (inspiration.value.allSkills || freeSkills.value.has(id)) ? inspiration.value.die : undefined;

const query = ref('');
const open = ref<string[]>([]);
const favorites = computed(() => props.choices.favoriteSkills ?? []);
const baseline = computed(() => new Map(props.result.baseline.skills.map((skill) => [skill.id, skill.total])));

type Skill = typeof props.result.skills[number];
const visible = computed(() => props.result.skills.filter(({ unavailable }) => !unavailable));
const sorted = (skills: Skill[]) => [...skills].sort((a, b) => a.name.localeCompare(b.name));

interface Row { skill: Skill; label: string }
interface Section { id: string; heading?: string; count?: string; rows: Row[]; other?: { name: string; total: number; from: boolean } }

const full = (skill: Skill): Row => ({ skill, label: skill.name });
function familySection(family: SkillFamily, heading: string, skills: Skill[], hearts: readonly string[] = []): Section {
  const label = (skill: Skill) => /\(([^)]+)\)$/.exec(skill.name)?.[1]?.replace(/^./, (c) => c.toUpperCase()) ?? skill.name;
  const { rows, other } = compressFamily(skills, hearts, family);
  return { id: family, heading, count: familyCount(skills), rows: rows.map((skill) => ({ skill, label: label(skill) })), other };
}
const groups = computed(() => {
  const all = visible.value;
  const favored = groupFavorites(all, favorites.value);
  const favoriteIds = new Set(favorites.value);
  const favorite: Section[] = [
    ...(favored.general.length ? [{ id: 'fav-general', rows: favored.general.map(full) } as Section] : []),
    ...favored.families.map((family) => ({
      id: `fav-${family.id}`, heading: family.heading, count: familyCount(family.skills.map(({ id }) => all.find((skill) => skill.id === id)!)),
      rows: family.skills.map((skill) => ({ skill: all.find(({ id }) => id === skill.id)!, label: skill.label })),
    } as Section)),
  ];
  const rest = all.filter(({ id }) => !favoriteIds.has(id));
  const grouped = groupSkills(rest);
  const others: Section[] = [
    { id: 'general', rows: sorted(grouped.general as Skill[]).map(full) },
    ...skillFamilies.flatMap(({ id, heading }) => {
      const members = grouped.families.find((family) => family.id === id)?.skills as Skill[] | undefined;
      if (!members) return [];
      const section = familySection(id, heading, members);
      return section.rows.length || section.other ? [section] : [];
    }),
  ];
  return { favorite, others };
});
const results = computed(() => {
  const text = query.value.trim();
  if (!text) return undefined;
  return visible.value.flatMap((skill) => {
    const match = fuzzyMatch(text, skill.name);
    return match ? [{ skill, score: match.score }] : [];
  }).sort((a, b) => b.score - a.score).map(({ skill }) => full(skill));
});

function toggleHeart(id: string) {
  if (locked.value) return;
  // A new favorite opens its Favorites family, so the skill doesn't seem to vanish.
  const family = familyOf(id);
  if (family && !favorites.value.includes(id)) expandFamily(`fav-${family}`);
  props.session.choices.favoriteSkills = toggleFavoriteSkill(props.choices, id);
  void props.session.flush();
}
function toggleOpen(id: string) {
  open.value = open.value.includes(id) ? open.value.filter((entry) => entry !== id) : [...open.value, id];
}
// Craft and Perform keep their compression and start expanded; Knowledge and Profession start collapsed unless a skill in
// them is ranked or a favorite. Favorites families always hold favorites, so they start expanded.
const familyOf = (id: string) => skillFamilies.find((family) => id.startsWith(`${family.id}-`))?.id;
const { isExpanded, toggle: toggleFamily, expand: expandFamily } = useSkillFamilies(() => props.session.id, () => {
  const sections = [...groups.value.favorite, ...groups.value.others].filter(({ heading }) => heading);
  const open = new Set(visible.value.filter(({ id, rank }) => rank > 0 || favorites.value.includes(id)).flatMap(({ id }) => familyOf(id) ?? []));
  return sections.filter(({ id }) => id.startsWith('fav-') || id === 'craft' || id === 'perform' || open.has(id as SkillFamily)).map(({ id }) => id);
});
/** Family headings sit under Favorites / All skills when favorites exist, else straight under Skills. */
const familyHeading = computed(() => (groups.value.favorite.length ? 'h4' : 'h3') as 'h3' | 'h4');
</script>

<template>
  <section class="table-panel table-skills" aria-labelledby="skills-heading">
    <h2 id="skills-heading">Skills</h2>
    <div class="field skill-search">
      <label for="table-skill-search" class="visually-hidden">Search skills</label>
      <input id="table-skill-search" v-model="query" type="search" placeholder="Search skills" autocomplete="off" />
    </div>

    <template v-if="results">
      <p v-if="!results.length" class="section-note" role="status">No skills match.</p>
      <ul v-else class="skill-list">
        <TableSkillRow v-for="row in results" :key="row.skill.id" :skill="row.skill" :label="row.label" :inspiration="inspirationFor(row.skill.id)" :baseline="baseline.get(row.skill.id)" :favorite="favorites.includes(row.skill.id)"
            :open="open.includes(row.skill.id)" :conditionals="result.conditionals" @heart="toggleHeart(row.skill.id)" @toggle="toggleOpen(row.skill.id)" />
      </ul>
    </template>
    <template v-else>
      <template v-if="groups.favorite.length">
        <h3 class="skill-heading">Favorites</h3>
        <template v-for="section in groups.favorite" :key="section.id">
          <SkillFamilyHeading v-if="section.heading" class="skill-family" :level="familyHeading" :controls="`family-${section.id}`" :heading="section.heading"
            :count="section.count!" :expanded="isExpanded(section.id)" @toggle="toggleFamily(section.id)" />
          <ul v-show="!section.heading || isExpanded(section.id)" :id="section.heading ? `family-${section.id}` : undefined" class="skill-list">
            <TableSkillRow v-for="row in section.rows" :key="row.skill.id" :skill="row.skill" :label="row.label" :inspiration="inspirationFor(row.skill.id)" :baseline="baseline.get(row.skill.id)" :favorite="favorites.includes(row.skill.id)"
            :open="open.includes(row.skill.id)" :conditionals="result.conditionals" @heart="toggleHeart(row.skill.id)" @toggle="toggleOpen(row.skill.id)" />
          </ul>
        </template>
      </template>
      <h3 v-if="groups.favorite.length" class="skill-heading">All skills</h3>
      <template v-for="section in groups.others" :key="section.id">
        <SkillFamilyHeading v-if="section.heading" class="skill-family" :level="familyHeading" :controls="`family-${section.id}`" :heading="section.heading"
          :count="section.count!" :expanded="isExpanded(section.id)" @toggle="toggleFamily(section.id)" />
        <ul v-show="!section.heading || isExpanded(section.id)" :id="section.heading ? `family-${section.id}` : undefined" class="skill-list">
          <TableSkillRow v-for="row in section.rows" :key="row.skill.id" :skill="row.skill" :label="row.label" :inspiration="inspirationFor(row.skill.id)" :baseline="baseline.get(row.skill.id)" :favorite="favorites.includes(row.skill.id)"
            :open="open.includes(row.skill.id)" :conditionals="result.conditionals" @heart="toggleHeart(row.skill.id)" @toggle="toggleOpen(row.skill.id)" />
          <li v-if="section.other" class="skill-row other-row">
            <span class="skill-name">{{ section.other.name }}</span>
            <span class="skill-total">{{ section.other.from ? 'from ' : '' }}{{ signed(section.other.total) }}</span>
          </li>
        </ul>
      </template>
    </template>
  </section>
</template>
