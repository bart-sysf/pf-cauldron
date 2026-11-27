import type { AbilityId } from '../catalog/types';
import { abilityNames, characterSteps, type CharacterStep, type evaluateCharacter } from './character';
import { sectionForField, sectionLabels } from './character-sections';

type Result = ReturnType<typeof evaluateCharacter>;

const fieldNames: Record<string, string> = {
  name: 'Character name', race: 'Race', class: 'Class', skills: 'Skills', alignment: 'Alignment', deity: 'Deity',
  gender: 'Gender', handedness: 'Handedness', region: 'Region', bio: 'Bio', age: 'Age', hair: 'Hair',
  height: 'Height', eyes: 'Eyes', weight: 'Weight', 'ability-method': 'Ability generation',
};

export interface DashboardAction {
  field: string;
  message: string;
  label?: string;
  conflict: boolean;
  profile: boolean;
  /** The advancement level the action comes from (2 and up). */
  level?: number;
  section: CharacterStep | 'spells' | 'inventory' | 'optional';
}
export interface ActionGroup {
  section: CharacterStep | 'spells' | 'inventory' | 'optional';
  label: string;
  /** The section the Edit link opens. */
  /** The section the Edit link opens; the Spells group opens the Spells tab. */
  editSection: CharacterStep;
  items: DashboardAction[];
}

/** Every open action, conflicts first. */
export function dashboardActions(result: Result): DashboardAction[] {
  const { choiceGroups, issues, profileReminders, skills, inactiveSkills, skillBudget, spentRanks, alignmentRestriction } = result;
  const fields = new Map<string, { label: string; conflict: boolean }>();
  for (const group of choiceGroups) {
    for (const slot of group.slots) {
      fields.set(slot.field, { label: slot.name, conflict: false });
      for (const pick of slot.selected) fields.set(pick.field, { label: pick.name, conflict: !pick.effective });
    }
  }
  for (const skill of skills) fields.set(`skill:${skill.id}`, { label: skill.name, conflict: skill.rank !== 0 && skill.rank !== 1 });
  for (const [id] of inactiveSkills) fields.set(`skill:${id}`, { label: id, conflict: true });
  fields.set('skills', { label: 'Skills', conflict: skillBudget !== null && spentRanks > skillBudget });
  const reminders = new Set(profileReminders.map(({ field }) => field));
  return issues.map(({ field, message, level }): DashboardAction => {
    const info = fields.get(field);
    const ability = field.startsWith('ability:') ? abilityNames[field.slice(8) as AbilityId] : undefined;
    const inventory = field.startsWith('inventory:');
    const conflict = inventory || (info?.conflict ?? (field === 'deity' || (field === 'alignment' && message === alignmentRestriction)));
    const profile = reminders.has(field);
    return {
      field, message, label: inventory ? 'Inventory' : info?.label ?? ability ?? fieldNames[field], conflict, profile, ...(level !== undefined ? { level } : {}),
      section: profile ? 'optional' : field.startsWith('spells:') ? 'spells' : inventory ? 'inventory' : sectionForField(field, choiceGroups),
    };
  }).sort((left, right) => Number(right.conflict) - Number(left.conflict));
}

/** Actions by section in step order, then optional details; conflicts lead each group. */
export function actionGroups(actions: readonly DashboardAction[]): ActionGroup[] {
  return [...characterSteps, 'spells' as const, 'inventory' as const, 'optional' as const].flatMap((section) => {
    const items = actions.filter((action) => action.section === section);
    return items.length ? [{
      section, label: section === 'optional' ? 'Optional details' : section === 'spells' ? 'Spells' : section === 'inventory' ? 'Inventory' : sectionLabels[section],
      editSection: section === 'optional' || section === 'spells' || section === 'inventory' ? 'information' as const : section, items,
    }] : [];
  });
}

export interface PrimaryInput {
  creationStep: CharacterStep | null;
  advancement: number;
  openActions: number;
  firstAction?: DashboardAction;
  resumeHref?: string;
  editHref: (field: string) => string;
  levelUpHref?: string;
  levelCapped: boolean;
}
export type PrimaryAction =
  | { kind: 'resume' | 'fix' | 'level-up'; label: string; href: string }
  | { kind: 'note'; label: string }
  | undefined;

/** The one button at the top of the character actions. */
export function primaryAction(input: PrimaryInput): PrimaryAction {
  if (input.creationStep !== null && input.advancement === 0 && input.openActions > 0 && input.resumeHref) {
    return { kind: 'resume', label: 'Continue creation', href: input.resumeHref };
  }
  if (input.openActions > 0 && input.firstAction) {
    return {
      kind: 'fix', label: `Fix ${input.openActions} open ${input.openActions === 1 ? 'action' : 'actions'}`,
      href: input.editHref(input.firstAction.field),
    };
  }
  if (input.levelUpHref) return { kind: 'level-up', label: 'Level up', href: input.levelUpHref };
  if (input.levelCapped) return { kind: 'note', label: 'Level 20 cap reached' };
}
