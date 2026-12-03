import { standardGroups } from '../catalog/types';
import { characterSteps, type CharacterStep } from './character';
import type { EvaluatedChoiceGroup, EvaluatedChoiceSlot } from './choices';

export const sectionLabels: Record<CharacterStep, string> = {
  information: 'Character information',
  abilities: 'Ability scores',
  class: 'Class and favored benefit',
  skills: 'Skills',
  languages: 'Languages',
  feats: 'Feats and other choices',
};

export type CharacterView = { mode: 'dashboard' | 'table' | 'print' | 'level-up' | 'shop' | 'inventory' | 'craft' | 'companion' | 'spells' | 'settings' | 'snapshots' | 'character-sources' | 'homebrew' } | { mode: 'create' | 'edit'; section: CharacterStep };

export type CharacterRoute =
  | { kind: 'roster' | 'unknown' }
  | { kind: 'choose' | 'legacy'; view: CharacterView }
  | { kind: 'character'; view: CharacterView; id: string; field?: string; level?: number; source?: string; redirect?: boolean };

function sectionView(path: string): CharacterView | undefined {
  const match = /^\/(create|edit)\/([^/]+)\/?$/.exec(path);
  const mode = match?.[1];
  const section = characterSteps.find((step) => step === match?.[2]);
  if (section && (mode === 'create' || mode === 'edit')) return { mode, section };
}

export function characterRoute(url: URL): CharacterRoute {
  if (url.pathname === '/') {
    const view = sectionView(url.hash.slice(1));
    return view ? { kind: 'legacy', view } : { kind: 'roster' };
  }
  const standalone = /^\/(dashboard|table|print|level-up|shop|inventory|craft|companion|spells|settings|snapshots|character-sources|homebrew|equipment)\/?$/.exec(url.pathname);
  const mode = standalone?.[1];
  // The old equipment page is the inventory now.
  const redirect = mode === 'equipment';
  const view: CharacterView | undefined = mode === 'equipment' ? { mode: 'inventory' }
    : mode === 'dashboard' || mode === 'table' || mode === 'print' || mode === 'level-up' || mode === 'shop' || mode === 'inventory' || mode === 'craft' || mode === 'companion' || mode === 'spells' || mode === 'settings' || mode === 'snapshots' || mode === 'character-sources' || mode === 'homebrew' ? { mode } : sectionView(url.pathname);
  if (!view) return { kind: 'unknown' };
  const [id, ...duplicates] = url.searchParams.getAll('character');
  if (!id?.trim() || duplicates.length) return { kind: 'choose', view };
  const levelText = view.mode === 'level-up' ? url.searchParams.get('level') : null;
  const level = levelText !== null && /^\d+$/.test(levelText) && Number(levelText) >= 2 ? Number(levelText) : undefined;
  const source = view.mode === 'homebrew' ? url.searchParams.get('source') : null;
  return { kind: 'character', view, id, field: url.searchParams.get('focus') ?? undefined,
    ...(level !== undefined ? { level } : {}), ...(source ? { source } : {}), ...(redirect ? { redirect } : {}) };
}

export function characterHref(view: CharacterView, id: string, field?: string) {
  const query = new URLSearchParams({ character: id });
  if (field) query.set('focus', field);
  const path = 'section' in view ? `/${view.mode}/${view.section}/` : `/${view.mode}/`;
  return `${path}?${query}`;
}

export function levelEditHref(id: string, level: number, field?: string) {
  const query = new URLSearchParams({ character: id, level: String(level) });
  if (field) query.set('focus', field);
  return `/level-up/?${query}`;
}

export function homebrewHref(id: string, sourceId: string) {
  return `/homebrew/?${new URLSearchParams({ character: id, source: sourceId })}`;
}

export function sectionHref(mode: 'create' | 'edit', section: CharacterStep, id: string, field?: string) {
  return characterHref({ mode, section }, id, field);
}

type ChoiceSection = Extract<CharacterStep, 'abilities' | 'class' | 'languages' | 'feats'>;

function groupSection(id: string): ChoiceSection {
  if (id === standardGroups.ability) return 'abilities';
  if (id === standardGroups.favored || id === 'class-features') return 'class';
  if (id === standardGroups.languages) return 'languages';
  return 'feats';
}

function slotSection(id: string, { poolKind }: EvaluatedChoiceSlot): ChoiceSection {
  if (poolKind === 'ability-adjustments') return 'abilities';
  if (poolKind === 'languages') return 'languages';
  if (poolKind === 'options' && (id === standardGroups.favored || id === 'class-features')) return 'class';
  return 'feats';
}

export function choiceGroupsForSection(groups: EvaluatedChoiceGroup[], section: CharacterStep) {
  return groups.flatMap((group) => {
    const slots = group.slots.filter((slot) => slotSection(group.id, slot) === section);
    const primary = groupSection(group.id) === section;
    if (group.id === 'class-features' && !slots.length) return [];
    const granted = primary ? group.granted : [];
    if (!slots.length && !granted.length && !(primary && !group.slots.length)) return [];
    if (section === 'feats' && !granted.length && !slots.some(({ allowed, used }) => allowed || used)) return [];
    return [{
      ...group, slots, granted,
      used: slots.reduce((sum, slot) => sum + slot.used, 0),
      allowed: slots.reduce((sum, slot) => sum + slot.allowed, 0),
      reason: slots.length === 1 ? slots[0].reason : slots.length === group.slots.length ? group.reason : undefined,
    }];
  });
}

export function sectionForField(field: string, groups: EvaluatedChoiceGroup[]): CharacterStep {
  if (['name', 'race', 'gender', 'handedness', 'deity', 'alignment', 'divine-concept', 'region', 'bio', 'age', 'hair', 'height', 'eyes', 'weight'].includes(field)) return 'information';
  if (field === 'class' || field === 'favored-classes') return 'class';
  if (field === 'ability-method' || field.startsWith('ability:')) return 'abilities';
  if (field === 'skills' || field.startsWith('skill:')) return 'skills';
  for (const group of groups) {
    const slot = group.slots.find((entry) => entry.field === field || entry.selected.some((pick) => pick.field === field));
    if (slot) return slotSection(group.id, slot);
  }
  return 'feats';
}
