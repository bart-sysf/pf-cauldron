import { abilityNames, type AbilityId, type Catalog, type CharacterClass, type Prerequisite } from '../catalog/types';

export interface RuleContext {
  raceId?: string;
  classId?: string;
  classLevels?: ReadonlyMap<string, number>;
  level?: number;
  abilities?: Record<AbilityId, { score: number | null }>;
  skillRanks?: Readonly<Record<string, number>>;
  bab?: number;
  casterLevel?: number;
  feats?: ReadonlySet<string>;
  features?: ReadonlySet<string>;
  proficiencies?: ReadonlySet<string>;
  deityId?: string;
  alignment?: string;
}

export const ruleId = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function domainName(catalog: Catalog, id: string) {
  return catalog.choiceOptions.find((option) => option.id === `cleric-domain-${id}`)?.name
    ?? id.replaceAll('-', ' ').replace(/^./, (char) => char.toUpperCase());
}

export function prerequisiteReason(catalog: Catalog, rule: Prerequisite, context: RuleContext): string | undefined {
  switch (rule.kind) {
    case 'race':
      if (context.raceId !== rule.id) return `Requires ${catalog.races.find(({ id }) => id === rule.id)?.name ?? rule.id} as your race.`;
      break;
    case 'class':
      if (context.classId !== rule.id && !context.classLevels?.has(rule.id)) {
        return `Requires ${catalog.classes.find(({ id }) => id === rule.id)?.name ?? rule.id} as your class.`;
      }
      break;
    case 'any-class':
      if (!context.classId) return 'Choose a class to unlock this choice.';
      break;
    case 'minimum-ability':
      if ((context.abilities?.[rule.ability].score ?? 0) < rule.value) return `Requires ${abilityNames[rule.ability]} ${rule.value}.`;
      break;
    case 'minimum-bab':
      if ((context.bab ?? 0) < rule.value) return `Requires base attack bonus +${rule.value}.`;
      break;
    case 'minimum-character-level':
      if ((context.level ?? 0) < rule.value) return `Requires character level ${rule.value}.`;
      break;
    case 'minimum-caster-level':
      if ((context.casterLevel ?? 0) < rule.value) return `Requires caster level ${rule.value}.`;
      break;
    case 'minimum-class-level':
      if ((context.classLevels?.get(rule.id) ?? 0) < rule.value) return `Requires ${catalog.classes.find(({ id }) => id === rule.id)?.name ?? rule.id} level ${rule.value}.`;
      break;
    case 'skill-ranks':
      if ((context.skillRanks?.[rule.id] ?? 0) < rule.value) {
        return `Requires ${rule.value} ${rule.value === 1 ? 'rank' : 'ranks'} in ${catalog.skills.find(({ id }) => id === rule.id)?.name ?? rule.id}.`;
      }
      break;
    case 'feat':
      if (!context.feats?.has(rule.id)) return `Requires ${catalog.feats.find(({ id }) => id === rule.id)?.name ?? rule.id}.`;
      break;
    case 'class-feature':
      if (!context.features?.has(rule.id)) return `Requires ${catalog.choiceOptions.find(({ id }) => id === rule.id)?.name ?? rule.id.replaceAll('-', ' ')}.`;
      break;
    case 'proficiency': {
      const proficiency = context.proficiencies;
      if (rule.id === 'ray' || rule.id === 'grapple' || rule.id === 'unarmed-strike' || proficiency?.has(rule.id)) break;
      const martial = catalog.feats.some(({ id }) => id === `martial-weapon-proficiency-${rule.id}`);
      const exotic = catalog.feats.some(({ id }) => id === `exotic-weapon-proficiency-${rule.id}`);
      if (martial && proficiency?.has('martial-weapons')) break;
      if (exotic && proficiency?.has('martial-weapons') && (
        context.raceId === 'dwarf' && rule.id.includes('dwarven')
        || context.raceId === 'elf' && rule.id.includes('elven')
        || context.raceId === 'gnome' && rule.id.includes('gnome')
        || context.raceId === 'half-orc' && rule.id.includes('orc')
        || context.raceId === 'halfling' && rule.id.includes('halfling')
      )) break;
      if (!martial && !exotic && proficiency?.has('simple-weapons')
        && catalog.feats.some(({ id }) => id === `weapon-focus-${rule.id}`)) break;
      return `Requires proficiency with ${rule.id.replaceAll('-', ' ')}.`;
    }
    case 'deity-domain': {
      const deity = catalog.deities.find(({ id }) => id === context.deityId);
      if (deity && !(deity.domains ?? []).includes(rule.id)) return `${deity.name} doesn't grant the ${domainName(catalog, rule.id)} domain.`;
      break;
    }
    case 'alignment-domain':
      if (!(context.alignment ?? '').split(' ').includes(rule.component)) {
        const id = { Lawful: 'law', Chaotic: 'chaos', Good: 'good', Evil: 'evil' }[rule.component];
        return `The ${domainName(catalog, id)} domain requires ${rule.component === 'Evil' ? 'an' : 'a'} ${rule.component.toLowerCase()} alignment.`;
      }
      break;
    case 'special':
      return rule.note;
  }
}

export function firstPrerequisite(catalog: Catalog, rules: Prerequisite[], context: RuleContext) {
  for (const rule of rules) {
    const reason = prerequisiteReason(catalog, rule, context);
    if (reason) return reason;
  }
}

export function classEligibility(catalog: Catalog, characterClass: CharacterClass, alignment: string, deityId?: string, divineConcept?: string) {
  const issue = (message: string, field = 'alignment') => ({ field, message });
  switch (characterClass.progression?.alignment) {
    case 'nonlawful':
      if (!alignment || alignment.startsWith('Lawful')) return issue('Barbarians require a nonlawful alignment.');
      break;
    case 'neutral-axis':
      if (!alignment.includes('Neutral')) return issue('Druids require a neutral alignment on at least one axis.');
      break;
    case 'lawful':
      if (!alignment.startsWith('Lawful')) return issue('Monks require a lawful alignment.');
      break;
    case 'lawful-good':
      if (alignment !== 'Lawful Good') return issue('Paladins require a lawful good alignment.');
      break;
    case 'cleric': {
      const deity = catalog.deities.find(({ id }) => id === deityId);
      if (deityId && !deity) return issue('Choose a supported deity or enter a divine concept.', 'deity');
      if (deity && !deity.allowedAlignments.some((entry) => entry === alignment)) {
        return issue(`Clerics of ${deity.name} require one of these alignments: ${deity.allowedAlignments.join(', ')}.`);
      }
      if (!deityId && !divineConcept?.trim()) return issue('Choose a deity or enter a GM-approved divine concept.', 'divine-concept');
      break;
    }
  }
}
