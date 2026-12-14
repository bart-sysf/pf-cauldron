<script setup lang="ts">
import { computed } from 'vue';
import type { TableProps } from './useTable';

const props = defineProps<TableProps>();
const languages = computed(() => [...new Set([...props.result.languages.automatic, ...props.result.languages.validChoices])]
  .map((id) => {
    const language = props.catalog.languages.find((entry) => entry.id === id);
    return { id, name: language?.name ?? id, spokenBy: language?.spokenBy, summary: language?.summary };
  }));
const senses = computed(() => props.result.defenses.filter(({ kind }) => kind === 'sense').map(({ label }) => label));
</script>

<template>
  <section class="table-panel" aria-labelledby="languages-heading">
    <h2 id="languages-heading">Languages and senses</h2>
    <dl class="plain-list">
      <div><dt>Languages</dt><dd>
        <ul v-if="languages.length" class="language-list">
          <li v-for="language in languages" :key="language.id">
            <details>
              <summary>{{ language.name }}</summary>
              <template v-if="language.spokenBy">
                <p>Spoken by: {{ language.spokenBy }}.</p>
                <p>{{ language.summary }}</p>
              </template>
            </details>
          </li>
        </ul>
        <template v-else>None</template>
      </dd></div>
      <div><dt>Senses</dt><dd>{{ senses.length ? senses.join(', ') : 'Normal vision' }}</dd></div>
    </dl>
  </section>
</template>

<style scoped>
.language-list { list-style: none; margin: 0; padding: 0; }
.language-list summary { cursor: pointer; }
.language-list p { margin: 0.25rem 0 0; overflow-wrap: anywhere; }
</style>
