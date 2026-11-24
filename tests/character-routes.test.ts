import { describe, expect, it } from 'vitest';
import { characterSteps } from '../src/engine/character';
import { characterHref, characterRoute, sectionForField, type CharacterView } from '../src/engine/character-sections';

const origin = 'https://featforge.test';
const id = 'id /+&?=💠 %2F';

describe('character page URLs', () => {
  const views: CharacterView[] = [
    { mode: 'dashboard' },
    { mode: 'level-up' },
    { mode: 'equipment' },
    ...characterSteps.flatMap((section): CharacterView[] => [
      { mode: 'create', section }, { mode: 'edit', section },
    ]),
  ];

  it.each(views)('round trips %j without changing an opaque ID', (view) => {
    const href = characterHref(view, id);
    expect(characterRoute(new URL(href, origin))).toEqual({ kind: 'character', view, id, field: undefined });
    expect(href.split('?')[0]).toBe('section' in view ? `/${view.mode}/${view.section}/` : `/${view.mode}/`);
  });

  it('links the equipment page by character ID', () => {
    expect(characterHref({ mode: 'equipment' }, 'abc')).toBe('/equipment/?character=abc');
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
