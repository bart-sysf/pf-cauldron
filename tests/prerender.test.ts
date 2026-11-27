import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = new URL('../src/pages/', import.meta.url).pathname;

function files(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    return entry.isDirectory() ? files(path) : [path];
  });
}

describe('prerender flags', () => {
  const pages = files(root).filter((path) => !relative(root, path).startsWith('api/'));
  const routes = files(root).filter((path) => relative(root, path).startsWith('api/'));

  it('prerenders every page', () => {
    expect(pages.length).toBeGreaterThan(0);
    for (const path of pages) {
      expect(readFileSync(path, 'utf8'), relative(root, path)).toMatch(/export const prerender = true;/);
    }
  });

  it('keeps API routes on demand', () => {
    for (const path of routes) {
      expect(readFileSync(path, 'utf8'), relative(root, path)).toMatch(/export const prerender = false;/);
    }
  });
});
