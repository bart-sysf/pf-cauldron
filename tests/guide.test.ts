import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { guideNeighbours, guideTopics } from '../src/guide/topics';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const slugs = ['getting-started', 'building', 'gear', 'spells', 'at-the-table', 'crafting', 'homebrew', 'sync', 'your-data'];

describe('guide topics', () => {
  it('lists nine unique slugs in reading order', () => {
    expect(guideTopics.map((topic) => topic.slug)).toEqual(slugs);
    expect(new Set(slugs).size).toBe(9);
  });

  it('links each topic to its neighbours and the index at both ends', () => {
    expect(guideNeighbours('getting-started')).toEqual({
      previous: { href: '/guide/', title: 'Cauldron guide' },
      next: { href: '/guide/building/', title: 'Build and level up' },
    });
    expect(guideNeighbours('your-data')).toEqual({
      previous: { href: '/guide/sync/', title: 'Sync, sharing and backups' },
      next: { href: '/guide/', title: 'Cauldron guide' },
    });
    expect(() => guideNeighbours('nope')).toThrow();
  });
});

describe('guide pages', () => {
  it('has one page per topic and nothing else besides the index', () => {
    for (const slug of slugs) {
      const path = `src/pages/guide/${slug}.astro`;
      expect(existsSync(new URL(`../${path}`, import.meta.url)), path).toBe(true);
      expect(read(path)).toContain(`slug="${slug}"`);
    }
    const files = readdirSync(new URL('../src/pages/guide/', import.meta.url)).sort();
    expect(files).toEqual(['index.astro', ...slugs.map((slug) => `${slug}.astro`)].sort());
  });

  it('links the guide from the footer and the roster', () => {
    expect(read('src/components/SiteFooter.astro')).toContain('href="/guide/"');
    const builder = read('src/components/CharacterBuilder.vue');
    expect(builder).toContain('Getting started with Cauldron and other documentation');
    expect(builder).toContain('href="/guide/"');
  });
});
