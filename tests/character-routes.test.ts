import { describe, expect, it } from 'vitest';
import { characterSteps } from '../src/engine/character';
import { characterHref, characterRoute, homebrewHref, levelEditHref, sectionForField, type CharacterView } from '../src/engine/character-sections';

const origin = 'https://featforge.test';
const id = 'id /+&?=💠 %2F';

describe('character page URLs', () => {
  const views: CharacterView[] = [
    { mode: 'dashboard' },
    { mode: 'level-up' },
    { mode: 'shop' },
    { mode: 'inventory' },
    { mode: 'craft' },
    { mode: 'companion' },
    { mode: 'spells' },
    { mode: 'table' },
    { mode: 'print' },
    { mode: 'settings' },
    { mode: 'snapshots' },
    { mode: 'character-sources' },
    { mode: 'homebrew' },
    ...characterSteps.flatMap((section): CharacterView[] => [
      { mode: 'create', section }, { mode: 'edit', section },
    ]),
  ];

  it.each(views)('round trips %j without changing an opaque ID', (view) => {
    const href = characterHref(view, id);
    expect(characterRoute(new URL(href, origin))).toEqual({ kind: 'character', view, id, field: undefined });
    expect(href.split('?')[0]).toBe('section' in view ? `/${view.mode}/${view.section}/` : `/${view.mode}/`);
  });

  it('links the shop and inventory pages by character ID', () => {
    expect(characterHref({ mode: 'shop' }, 'abc')).toBe('/shop/?character=abc');
    expect(characterHref({ mode: 'inventory' }, 'abc')).toBe('/inventory/?character=abc');
    expect(characterHref({ mode: 'craft' }, 'abc')).toBe('/craft/?character=abc');
    expect(characterRoute(new URL('/craft/?character=a', origin))).toEqual({ kind: 'character', view: { mode: 'craft' }, id: 'a' });
    expect(characterRoute(new URL('/craft/', origin))).toEqual({ kind: 'choose', view: { mode: 'craft' } });
    expect(characterHref({ mode: 'spells' }, 'abc')).toBe('/spells/?character=abc');
  });

  it('links the Sources and Snapshots pages by character ID', () => {
    expect(characterHref({ mode: 'character-sources' }, 'abc')).toBe('/character-sources/?character=abc');
    expect(characterHref({ mode: 'snapshots' }, 'abc')).toBe('/snapshots/?character=abc');
  });

  it('routes the homebrew editor with its source', () => {
    expect(homebrewHref('abc', 'hb-sarenrae01')).toBe('/homebrew/?character=abc&source=hb-sarenrae01');
    expect(characterRoute(new URL('/homebrew/?character=abc&source=hb-sarenrae01', origin)))
      .toEqual({ kind: 'character', view: { mode: 'homebrew' }, id: 'abc', field: undefined, source: 'hb-sarenrae01' });
    expect(characterRoute(new URL('/homebrew/', origin))).toEqual({ kind: 'choose', view: { mode: 'homebrew' } });
  });

  it('routes the Companion page', () => {
    expect(characterHref({ mode: 'companion' }, 'abc')).toBe('/companion/?character=abc');
    expect(characterRoute(new URL('/companion/?character=a', origin))).toEqual({ kind: 'character', view: { mode: 'companion' }, id: 'a' });
    expect(characterRoute(new URL('/companion/', origin))).toEqual({ kind: 'choose', view: { mode: 'companion' } });
  });

  it('routes the print sheet page', () => {
    expect(characterRoute(new URL('/print/?character=abc', origin))).toEqual({ kind: 'character', view: { mode: 'print' }, id: 'abc' });
    expect(characterHref({ mode: 'print' }, 'abc')).toBe('/print/?character=abc');
    expect(characterRoute(new URL('/print/', origin))).toEqual({ kind: 'choose', view: { mode: 'print' } });
  });

  it('routes the At the table page', () => {
    expect(characterRoute(new URL('/table/?character=abc', origin))).toEqual({ kind: 'character', view: { mode: 'table' }, id: 'abc' });
    expect(characterHref({ mode: 'table' }, 'abc')).toBe('/table/?character=abc');
    expect(characterRoute(new URL('/table/', origin))).toEqual({ kind: 'choose', view: { mode: 'table' } });
  });

  it('routes the Settings page', () => {
    expect(characterRoute(new URL('/settings/?character=abc', origin))).toEqual({ kind: 'character', view: { mode: 'settings' }, id: 'abc' });
    expect(characterHref({ mode: 'settings' }, 'abc')).toBe('/settings/?character=abc');
    expect(characterRoute(new URL('/settings/', origin))).toEqual({ kind: 'choose', view: { mode: 'settings' } });
  });

  it('sends the old equipment page to the inventory and keeps the query', () => {
    expect(characterRoute(new URL('/shop/?character=a', origin))).toEqual({ kind: 'character', view: { mode: 'shop' }, id: 'a' });
    expect(characterRoute(new URL('/inventory/?character=a', origin))).toEqual({ kind: 'character', view: { mode: 'inventory' }, id: 'a' });
    expect(characterRoute(new URL('/equipment/?character=a&focus=x', origin)))
      .toEqual({ kind: 'character', view: { mode: 'inventory' }, id: 'a', field: 'x', redirect: true });
    expect(characterRoute(new URL('/inventory/?character=a', origin))).not.toHaveProperty('redirect');
  });

  it('requires a single saved character ID for a direct advancement link', () => {
    expect(characterRoute(new URL('/level-up/?character=', origin))).toEqual({ kind: 'choose', view: { mode: 'level-up' } });
  });

  it('keeps a valid destination for omitted, blank and repeated IDs', () => {
    const view = { mode: 'edit', section: 'skills' };
    for (const query of ['', '?character=', '?character=%20', '?character=a&character=a']) {
      expect(characterRoute(new URL('/edit/skills/' + query, origin))).toEqual({ kind: 'choose', view });
    }
  });

  it('recognizes legacy bookmarks and ignores invalid paths or legacy fragments', () => {
    expect(characterRoute(new URL('/#/create/feats', origin))).toEqual({ kind: 'legacy', view: { mode: 'create', section: 'feats' } });
    expect(characterRoute(new URL('/#/edit/typo', origin))).toEqual({ kind: 'roster' });
    expect(characterRoute(new URL('/edit/typo/', origin))).toEqual({ kind: 'unknown' });
    expect(characterRoute(new URL('/sources/', origin))).toEqual({ kind: 'unknown' });
    expect(characterRoute(new URL('/guide/sync/', origin))).toEqual({ kind: 'unknown' });
  });

  it.each(['gender', 'handedness', 'region', 'bio', 'age', 'hair', 'height', 'eyes', 'weight'])(
    'resolves a direct profile correction for %s',
    (field) => expect(sectionForField(field, [])).toBe('information'),
  );

  it('preserves precise correction targets on direct editor links', () => {
    const view = { mode: 'edit', section: 'skills' } as const;
    expect(characterRoute(new URL(characterHref(view, id, 'skill:ride'), origin))).toEqual({ kind: 'character', view, id, field: 'skill:ride' });
  });
});

describe('level edit routes', () => {
  const route = (path: string) => characterRoute(new URL(path, origin));
  it('reads a level of 2 or more on the level-up page only', () => {
    expect(route('/level-up/?character=a&level=3')).toMatchObject({ kind: 'character', id: 'a', level: 3 });
    for (const path of ['/level-up/?character=a&level=1', '/level-up/?character=a&level=x', '/level-up/?character=a&level=2.5', '/dashboard/?character=a&level=3']) {
      expect(route(path)).not.toHaveProperty('level');
    }
  });

  it('builds level edit links', () => {
    expect(levelEditHref('a', 3)).toBe('/level-up/?character=a&level=3');
    expect(levelEditHref('a', 3, 'skills')).toBe('/level-up/?character=a&level=3&focus=skills');
  });
});
