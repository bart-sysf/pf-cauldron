import type { Catalog } from '../catalog/types';
import type { TableSession, evaluateCharacter } from './character';
import { spendUse, spentUseCount } from './session';

type Evaluated = ReturnType<typeof evaluateCharacter>;

export const inspirationId = 'investigator-inspiration';

export interface InspirationView {
  maximum: number; left: number;
  /** '1d6', '1d8', '2d6' or '2d8'. */
  die: string;
  /** Tenacious Inspiration: roll one extra die and keep the higher. */
  tenacious: boolean;
  attackSaveCost: 1 | 2;
  /** True Inspiration or Master Intellect. */
  allSkills: boolean;
  /** Skill ids where inspiration costs nothing (empty when allSkills). */
  freeSkills: string[];
}

const talent = (slug: string) => `investigator-talent-${slug}`;
const unconventional = 'investigator-unconventional-inspiration-';
/** Skills that a talent makes free when trained. */
const trainedTalentSkills: [string, string[]][] = [
  [talent('expanded-inspiration'), ['diplomacy', 'heal', 'perception', 'profession-*', 'sense-motive']],
  [talent('underworld-inspiration'), ['bluff', 'disable-device', 'disguise', 'intimidate', 'sleight-of-hand']],
  [talent('device-talent'), ['use-magic-device']],
];
const matches = (pattern: string, id: string) => pattern.endsWith('*') ? id.startsWith(pattern.slice(0, -1)) : pattern === id;

/** The investigator's inspiration pool, die and free skills, or undefined without the feature. The player rolls the dice. */
export function inspirationView(catalog: Catalog, result: Evaluated, session: TableSession): InspirationView | undefined {
  const feature = result.features.find(({ id }) => id === inspirationId);
  if (!feature?.usesMax || feature.usesMax < 1) return undefined;
  const owned = (id: string) => result.progression.ownedFeatureIds.has(id);
  const maximum = feature.usesMax;
  const left = Math.max(0, maximum - spentUseCount(session, inspirationId));
  const count = owned('investigator-true-inspiration') ? 2 : 1;
  const sides = owned(talent('amazing-inspiration')) ? 8 : 6;
  const allSkills = owned('investigator-true-inspiration') || owned('investigator-master-intellect');
  const trained = new Set(result.skills.filter(({ rank }) => rank >= 1).map(({ id }) => id));
  const inspired = owned(talent('inspired-intelligence'));
  const free = allSkills ? [] : catalog.skills.filter(({ id }) => {
    if (id.startsWith('knowledge-') || id === 'linguistics' || id === 'spellcraft') {
      if (inspired || trained.has(id)) return true;
    }
    if (owned(unconventional + id)) return true;
    return trained.has(id) && trainedTalentSkills.some(([option, skills]) => owned(option) && skills.some((pattern) => matches(pattern, id)));
  });
  return {
    maximum, left, die: `${count}d${sides}`, tenacious: owned(talent('tenacious-inspiration')),
    attackSaveCost: owned(talent('combat-inspiration')) ? 1 : 2, allSkills,
    freeSkills: free.sort((a, b) => a.name.localeCompare(b.name)).map(({ id }) => id),
  };
}

export function spendInspiration(session: TableSession, view: InspirationView, cost: number):
  { ok: true; session: TableSession } | { ok: false; message: string } {
  if (cost > view.left) return { ok: false, message: 'Not enough inspiration.' };
  return { ok: true, session: spendUse(session, inspirationId, cost, view.maximum) };
}
