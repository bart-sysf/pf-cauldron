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

export type CharacterView = { mode: 'dashboard' } | { mode: 'create' | 'edit'; section: CharacterStep };

export type CharacterRoute =
  | { kind: 'roster' | 'unknown' }
  | { kind: 'choose' | 'legacy'; view: CharacterView }
  | { kind: 'character'; view: CharacterView; id: string; field?: string };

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
  const view = /^\/dashboard\/?$/.test(url.pathname) ? { mode: 'dashboard' } as const : sectionView(url.pathname);
  if (!view) return { kind: 'unknown' };
  const [id, ...duplicates] = url.searchParams.getAll('character');
  if (!id?.trim() || duplicates.length) return { kind: 'choose', view };
  return { kind: 'character', view, id, field: url.searchParams.get('focus') ?? undefined };
}

export function characterHref(view: CharacterView, id: string, field?: string) {
  const query = new URLSearchParams({ character: id });
  if (field) query.set('focus', field);
  const path = view.mode === 'dashboard' ? '/dashboard/' : `/${view.mode}/${view.section}/`;
  return `${path}?${query}`;
}

export function sectionHref(mode: 'create' | 'edit', section: CharacterStep, id: string, field?: string) {
  return characterHref({ mode, section }, id, field);
}

type ChoiceSection = Extract<CharacterStep, 'abilities' | 'class' | 'languages' | 'feats'>;

function groupSection(id: string): ChoiceSection {
  if (id === standardGroups.ability) return 'abilities';
  if (id === standardGroups.favored) return 'class';
  if (id === standardGroups.languages) return 'languages';
  return 'feats';
}

function slotSection(id: string, { poolKind }: EvaluatedChoiceSlot): ChoiceSection {
  if (poolKind === 'ability-adjustments') return 'abilities';
  if (poolKind === 'languages') return 'languages';
  if (poolKind === 'options' && id === standardGroups.favored) return 'class';
  return 'feats';
}

export function choiceGroupsForSection(groups: EvaluatedChoiceGroup[], section: CharacterStep) {
  return groups.flatMap((group) => {
    const slots = group.slots.filter((slot) => slotSection(group.id, slot) === section);
    const primary = groupSection(group.id) === section;
    const granted = primary ? group.granted : [];
    if (!slots.length && !granted.length && !(primary && !group.slots.length)) return [];
    return [{
      ...group, slots, granted,
      used: slots.reduce((sum, slot) => sum + slot.used, 0),
      allowed: slots.reduce((sum, slot) => sum + slot.allowed, 0),
      reason: slots.length === 1 ? slots[0].reason : slots.length === group.slots.length ? group.reason : undefined,
    }];
  });
}

export function sectionForField(field: string, groups: EvaluatedChoiceGroup[]): CharacterStep {
  if (['name', 'race', 'deity', 'alignment'].includes(field)) return 'information';
  if (field === 'class') return 'class';
  if (field === 'ability-method' || field.startsWith('ability:')) return 'abilities';
  if (field === 'skills' || field.startsWith('skill:')) return 'skills';
  for (const group of groups) {
    const slot = group.slots.find((entry) => entry.field === field || entry.selected.some((pick) => pick.field === field));
    if (slot) return slotSection(group.id, slot);
  }
  return 'feats';
}
