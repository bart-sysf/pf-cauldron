export interface GuideTopic { slug: string; title: string; summary: string }
export interface GuideLink { href: string; title: string }

export const guideIndex: GuideLink = { href: '/guide/', title: 'Cauldron guide' };

export const guideTopics: readonly GuideTopic[] = [
  { slug: 'getting-started', title: 'Getting started', summary: 'Create your first character, find it again and read the dashboard.' },
  { slug: 'building', title: 'Build and level up', summary: 'Ability scores, skills, feats and class choices, and levelling up to 20.' },
  { slug: 'gear', title: 'Gear, shop and inventory', summary: 'Starting gold, buying and selling, loot, customizing items and carrying gear.' },
  { slug: 'spells', title: 'Spells', summary: 'Preparing and casting spells, the spellbook and costly components.' },
  { slug: 'at-the-table', title: 'At the table', summary: 'The play sheet: hit points, conditions, combat, rounds, resting and house rules.' },
  { slug: 'crafting', title: 'Crafting', summary: 'Brew potions, scribe scrolls, craft wands and make alchemical items.' },
  { slug: 'homebrew', title: 'Sources and homebrew', summary: 'Turn rules sources on or off per character, and add your own items and boons.' },
  { slug: 'sync', title: 'Sync, sharing and backups', summary: 'Use a character on several devices, share a read-only sheet, export and import.' },
  { slug: 'your-data', title: 'Install, offline and your data', summary: 'Install Cauldron, use it offline and understand where characters are saved.' },
];

export const guideHref = (slug: string) => `/guide/${slug}/`;

/** Previous and next links for a topic; the ends link back to the index. */
export function guideNeighbours(slug: string): { previous: GuideLink; next: GuideLink } {
  const index = guideTopics.findIndex((topic) => topic.slug === slug);
  if (index < 0) throw new Error(`Unknown guide topic: ${slug}`);
  const link = (topic: GuideTopic): GuideLink => ({ href: guideHref(topic.slug), title: topic.title });
  return {
    previous: index === 0 ? guideIndex : link(guideTopics[index - 1]!),
    next: index === guideTopics.length - 1 ? guideIndex : link(guideTopics[index + 1]!),
  };
}
