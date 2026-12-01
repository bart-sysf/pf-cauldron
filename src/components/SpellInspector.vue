<script setup lang="ts">
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome';
import { computed } from 'vue';
import type { Catalog, Spell } from '../catalog/types';
import type { Inventory } from '../engine/character';
import { componentStatus } from '../engine/spell-components';
import { icons } from '../icons';
import type { SpellText } from '../catalog/spell-texts-client';
import { domainName } from '../engine/spell-preparation';
import { domainSpellGrants } from '../engine/domains';

const props = defineProps<{
  spell: Spell; text?: SpellText; catalog: Catalog; failed?: boolean; classId?: string; inventory?: Inventory; resolvedLevel?: number; silent?: boolean;
  /** Shows a favorite star before the name; `favorite` is its state. */
  favoritable?: boolean; favorite?: boolean;
}>();
const emit = defineEmits<{ 'toggle-favorite': [] }>();
const capitalize = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);

const subline = computed(() => {
  const school = capitalize(props.spell.school)
    + (props.spell.subschool ? ` (${props.spell.subschool})` : '')
    + (props.spell.descriptors.length ? ` [${props.spell.descriptors.join(', ')}]` : '');
  const classes = Object.entries(props.spell.levels).map(([id, level]) =>
    `${props.catalog.classes.find((entry) => entry.id === id)?.name ?? capitalize(id)} ${level}`);
  if (props.classId === 'oracle' && props.resolvedLevel !== undefined) classes.unshift(`Oracle ${props.resolvedLevel}`);
  if (props.classId === 'magus' && props.resolvedLevel !== undefined && props.spell.levels.magus === undefined) classes.unshift(`Magus ${props.resolvedLevel}`);
  const domainKeys = new Set([...Object.keys(props.catalog.spellGrants.domains),
    ...props.catalog.choiceOptions.flatMap(({ subdomain }) => subdomain ? [subdomain.spellKey] : [])]);
  const domains = [...domainKeys].flatMap((domain) =>
    Object.entries(domainSpellGrants(props.catalog, domain)).filter(([, rows]) => rows.some(({ spellId }) => spellId === props.spell.id))
      .map(([level]) => `${domainName(props.catalog, domain)} domain ${level}`));
  return [school, [...classes, ...domains].join(' · ')].filter(Boolean).join(' · ');
});
const source = computed(() => props.catalog.sourceByKind.spells?.[props.spell.id] ?? 'Pathfinder Reference Document');
const status = computed(() => props.classId ? componentStatus(props.catalog, props.spell.id, props.classId, props.inventory) : []);
const fields = computed(() => (<[string, string | undefined][]>[
  ['Casting time', props.text?.castingTime], ['Components', props.text?.components], ['Casting', props.silent ? 'Silent' : undefined], ['Range', props.text?.range],
  ['Target', props.text?.target], ['Area', props.text?.area], ['Effect', props.text?.effect], ['Duration', props.text?.duration],
  ['Save', props.text?.save], ['SR', props.text?.spellResistance],
]).filter((row): row is [string, string] => Boolean(row[1])));
</script>

<template>
  <article class="spell-inspector" :aria-label="spell.name">
    <h3 class="spell-inspector-name">
      <button v-if="favoritable" type="button" class="star" :aria-pressed="favorite" :aria-label="`Favorite ${spell.name}`"
        @click="emit('toggle-favorite')">
        <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M10 1.8l2.4 5.2 5.6.6-4.2 3.8 1.2 5.6L10 14.2 5 17l1.2-5.6L2 7.6l5.6-.6z" /></svg>
      </button>
      <span>{{ spell.name }}</span>
    </h3>
    <ul v-if="status.length" class="component-status" aria-label="Components">
      <li v-for="row in status" :key="row.label" :class="row.ok ? 'is-ok' : 'is-missing'">
        <FontAwesomeIcon :icon="row.ok ? icons.check : icons.warning" aria-hidden="true" />
        <span v-if="!row.ok" class="visually-hidden">Missing: </span> {{ row.label }} · {{ row.detail }}
      </li>
    </ul>
    <p class="spell-subline">{{ subline }}</p>
    <p v-if="failed" class="section-note">Spell details couldn't load. Reload the page to try again.</p>
    <p v-else-if="!text" class="section-note" role="status">Loading spell details…</p>
    <template v-else>
      <dl class="stat spell-stats">
        <div v-for="[label, value] in fields" :key="label"><dt>{{ label }}</dt><dd>{{ value }}</dd></div>
      </dl>
      <p v-for="(paragraph, index) in text.description" :key="index" class="spell-text">{{ paragraph }}</p>
      <p class="section-note">Source: <a :href="text.source" target="_blank" rel="noopener">{{ source }}</a></p>
    </template>
    <slot />
  </article>
</template>
