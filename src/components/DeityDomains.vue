<script setup lang="ts">
import { computed } from 'vue';
import type { Catalog, Deity } from '../catalog/types';
import { unfilteredCatalog } from '../catalog/character-catalog';
import { firstPrerequisite } from '../engine/prerequisites';
import type { CharacterChoices } from '../engine/character';

const props = defineProps<{ catalog: Catalog; deity: Deity; choices: CharacterChoices }>();
const domains = computed(() => {
  const { catalog, deity, choices } = props;
  const base = unfilteredCatalog(catalog);
  const grants = catalog.deitySubdomains[deity.id] ?? {};
  const grantId = choices.classId === 'druid' ? 'druid-bond' : choices.classId === 'inquisitor' ? 'inquisitor-domain' : 'cleric-domain';
  return (deity.domains ?? []).map((parent) => ({
    id: parent,
    name: catalog.choiceOptions.find(({ id }) => id === `cleric-domain-${parent}`)?.name ?? parent,
    variants: (grants[parent] ?? []).flatMap((id) => {
      const subdomain = catalog.subdomains.find((entry) => entry.id === id);
      if (!subdomain) return [];
      const option = base.choiceOptions.find((choice) => choice.grantId === grantId
        && choice.subdomain?.parentDomainId === parent && choice.subdomain.subdomainId === id);
      const source = base.sourceByKind.subdomains[id];
      const manifestId = base.sourceIdByKind.subdomains[id];
      const reason = choices.disabledSources?.includes(manifestId) ? `${source} is off.` : !option
        ? 'Unavailable for this class.' : firstPrerequisite(catalog, option.prerequisites, { deityId: deity.id, alignment: choices.alignment });
      return [{ id, name: subdomain.name, reason }];
    }),
  }));
});
</script>

<template>
  <div v-if="domains.length" class="deity-domains">
    <p><strong>Domains</strong></p>
    <ul>
      <li v-for="domain in domains" :key="domain.id">
        {{ domain.name }}
        <ul v-if="domain.variants.length" :aria-label="`${domain.name} subdomains`">
          <li v-for="variant in domain.variants" :key="variant.id">{{ variant.name }}<span v-if="variant.reason" class="section-note"> · {{ variant.reason }}</span></li>
        </ul>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.deity-domains { margin-block-start: .45rem; }
.deity-domains ul ul { margin-block-start: 0; }
</style>
