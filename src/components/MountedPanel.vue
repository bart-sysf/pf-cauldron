<script setup lang="ts">
import { computed } from 'vue';
import { signed, type TableProps } from './useTable';

const props = defineProps<TableProps>();

const mounted = computed(() => props.choices.session?.mounted !== undefined);
const ride = computed(() => props.result.skills.find(({ id }) => id === 'ride')?.total);
const has = (id: string) => props.result.progression.ownedFeatIds.has(id);
const lance = computed(() => (props.choices.inventory?.entries ?? []).some((entry) => entry.itemId === 'lance' && entry.location !== 'stored'));

const classReminders = [
  ["Cavalier's charge", "Cavalier's charge: +4 on mounted charge attacks and no AC penalty."],
  ['Mighty charge', 'Mighty charge: doubled threat range on a mounted charge; free bull rush, disarm, sunder or trip on a hit.'],
  ['Supreme charge', 'Supreme charge: double damage on a mounted charge, triple with a lance.'],
  ['Mounted archer', 'Mounted archer: ranged penalty only -2 on a double move, -4 while running.'],
];

const reminders = computed(() => [
  'Full attack only if your mount moves 5 feet or less.',
  "Control a mount that isn't combat trained: Ride DC 20, move action.",
  'Fight with a combat-trained mount: Ride DC 10, free action.',
  'Stay in the saddle: Ride DC 5. When your mount falls: Ride DC 15 to land softly, or take 1d6.',
  'Casting: concentration DC 10 + spell level if your mount moves before and after; DC 15 + spell level while it runs.',
  ...(has('mounted-combat') ? ['Mounted Combat: once per round when your mount is hit, roll Ride as an immediate action; the hit is negated if your result beats the attack roll.'] : []),
  ...(has('ride-by-attack') ? ["Ride-By Attack: on a mounted charge, keep moving after the attack, up to double your mount's speed; the target gets no attack of opportunity."] : []),
  ...(has('spirited-charge') ? ['Spirited Charge: a mounted charge deals double damage, triple with a lance.'] : []),
  ...(has('trample') ? ["Trample: your overrun target can't avoid you; your mount gets a hoof attack (+4) against a target you knock down."] : []),
  ...(has('mounted-archery') ? ['Mounted Archery: ranged penalties while mounted are halved.'] : []),
  ...classReminders.filter(([name]) => props.result.features.some((feature) => feature.name === name)).map(([, text]) => text),
  ...(has('unseat') && lance.value ? ['Unseat: when your mounted lance charge hits, make a free bull rush to knock the target off its mount.'] : []),
  ...(lance.value ? ['Lance: double damage on a mounted charge; while mounted you can wield it in one hand.'] : []),
]);
</script>

<template>
  <section v-if="mounted" class="table-panel mounted-panel" aria-labelledby="mounted-heading">
    <div class="panel-heading">
      <h2 id="mounted-heading">Mounted</h2>
      <strong class="mounted-ride">Ride {{ signed(ride) }}</strong>
    </div>
    <ul class="companion-list">
      <li v-for="line in reminders" :key="line">{{ line }}</li>
    </ul>
  </section>
</template>
