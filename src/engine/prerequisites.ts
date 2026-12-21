import type { OwnedEffect } from './effects';
import { isWeaponProficient } from './proficiency';
import { castingScoreBonus, highestCastableLevel, learnableSpellLevel, type ListAddition } from './spell-progression';
import { arcaneClasses } from './spell-items';
import { evaluateScale } from './scale';
import { subdomainRagePowerPrefix } from './domains';
import { abilityNames, modifiesFeature, type AbilityId, type Catalog, type CharacterClass, type Feat, type Feature, type Prerequisite } from '../catalog/types';
import { isExtractCaster } from './extracts';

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
  /** Effects of owned features, picked options, feats and items. */
  owned?: readonly OwnedEffect[];
  /** Option ids the character picked, without features borrowed through `featuresOf`. */
  selected?: ReadonlySet<string>;
  /** Spells that feats and picks add to each class's list, by class id. */
  listAdditions?: ReadonlyMap<string, ReadonlyMap<string, ListAddition>>;
  /** Effective casting level of each class: its level plus the levels prestige classes advance. */
  castingLevels?: ReadonlyMap<string, number>;
  /** Features the character has now, with the level that gates them. */
  active?: readonly { feature: Feature; level: number }[];
}

export const ruleId = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function domainName(catalog: Catalog, id: string) {
  return catalog.choiceOptions.find((option) => option.id === `cleric-domain-${id}`)?.name
    ?? id.replaceAll('-', ' ').replace(/^./, (char) => char.toUpperCase());
}

const channelFeats = new Set(['alignment-channel', 'channel-smite', 'command-undead', 'elemental-channel', 'extra-channel', 'improved-channel', 'selective-channeling', 'turn-undead']);
const hasFeature = (catalog: Catalog, context: RuleContext, id: string) => context.features?.has(id)
  || id.startsWith('barbarian-rage-power-') && context.features?.has(subdomainRagePowerPrefix + id)
  || /^(cleric-domain|druid-bond|inquisitor-domain)-/.test(id)
    && catalog.choiceOptions.some((option) => option.subdomainOf === id && context.features?.has(option.id));
type FeatSubject = { feat?: true; weapon?: string; channelFeat?: string };

export function featSubject(feat: Feat): FeatSubject {
  const { parameter } = feat;
  if (channelFeats.has(feat.id)) return { feat: true, channelFeat: feat.id };
  return parameter?.kind === 'weapon' ? { feat: true, weapon: parameter.target } : { feat: true };
}

export function castingClasses(catalog: Catalog, context: RuleContext) {
  return [...(context.classLevels ?? new Map<string, number>())].flatMap(([classId, level]) => {
    const cls = catalog.classes.find(({ id }) => id === classId);
    const casting = cls?.progression?.casting;
    if (!cls || !casting || isExtractCaster(classId)) return [];
    const score = context.abilities?.[casting.ability]?.score ?? null;
    const bonus = castingScoreBonus(context.owned ?? [], classId, (id) => context.features?.has(id) ?? false);
    const highest = highestCastableLevel(cls, context.castingLevels?.get(classId) ?? level, score === null ? null : score + bonus);
    return highest >= 0 ? [{ cls, highest, prepared: casting.mode !== 'known' }] : [];
  });
}
/** Sneak attack dice from every class's sneak attack, plus the dice modifiers owned features add to it. */
export function sneakAttackDice(catalog: Catalog, context: RuleContext) {
  if (!context.features?.has('sneak-attack')) return 0;
  const mine = catalog.features.filter(({ source }) => source.kind === 'class' && 'featureId' in source
    && source.featureId === 'sneak-attack' && context.classLevels?.has(source.classId));
  const modifiers = { str: null, dex: null, con: null, int: null, wis: null, cha: null };
  let total = 0;
  for (const feature of mine) {
    const dice = feature.values?.find(({ label }) => label === 'Extra damage')?.dice;
    if (feature.source.kind !== 'class' || !dice) continue;
    total += evaluateScale(dice.count, { level: context.classLevels!.get(feature.source.classId)!, totalLevel: context.level, modifiers }) ?? 0;
  }
  for (const { effect } of context.owned ?? []) {
    if (effect.kind !== 'feature-modifier' || effect.value !== 'Extra damage' || !effect.amount
      || !mine.some((feature) => modifiesFeature(effect, feature))) continue;
    const owner = catalog.features.find((feature) => feature.effects.includes(effect));
    if (owner?.source.kind !== 'class') continue;
    total += evaluateScale(effect.amount, { level: context.classLevels?.get(owner.source.classId) ?? 0, totalLevel: context.level, modifiers }) ?? 0;
  }
  return total;
}

const ordinal = (n: number) => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`;

/** A class that grants a proficiency counts as having the proficiency feat, e.g. a fighter's Shield Proficiency. */
function grantedProficiencyFeat(catalog: Catalog, featId: string, context: RuleContext) {
  const feat = catalog.feats.find(({ id }) => id === featId);
  const granted = feat?.effects.flatMap((effect) => effect.kind === 'proficiency' ? [effect.id] : []) ?? [];
  return granted.length > 0 && feat?.effects.length === granted.length && granted.every((id) => context.proficiencies?.has(id));
}

export function prerequisiteReason(catalog: Catalog, rule: Prerequisite, context: RuleContext, subject?: FeatSubject): string | undefined {
  switch (rule.kind) {
    case 'race':
      if (context.raceId !== rule.id) return `Requires ${catalog.races.find(({ id }) => id === rule.id)?.name ?? rule.id} as your race.`;
      break;
    case 'deity':
      if (context.deityId !== rule.id) return `Requires ${catalog.deities.find(({ id }) => id === rule.id)?.name ?? rule.id} as your deity.`;
      break;
    case 'deity-group': {
      const deity = catalog.deities.find(({ id }) => id === context.deityId);
      if (!deity?.groups?.some((group) => rule.groups.includes(group))) return `Requires ${rule.label} as your deity.`;
      break;
    }
    case 'races':
      if (!context.raceId || !rule.ids.includes(context.raceId)) {
        const names = rule.ids.map((id) => catalog.races.find((race) => race.id === id)?.name ?? id);
        return `Requires ${names.join(', ').replace(/, ([^,]*)$/, ' or $1')} as your race.`;
      }
      break;
    case 'racial-trait':
      if (!rule.ids.some((id) => context.features?.has(id))) {
        return `Requires the ${catalog.features.find(({ id }) => id === rule.ids[0])?.name.toLowerCase() ?? rule.ids[0]} racial trait.`;
      }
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
    case 'minimum-class-level': {
      const expertise = rule.id === 'fighter' && subject?.weapon
        && context.features?.has(`samurai-weapon-expertise-${subject.weapon}`);
      const magus = context.classLevels?.get('magus') ?? 0;
      const training = rule.id === 'fighter' && subject?.feat && magus >= 10 ? Math.floor(magus / 2) : 0;
      const level = (context.classLevels?.get(rule.id) ?? 0) + (expertise ? context.classLevels?.get('samurai') ?? 0 : 0) + training;
      if (level < rule.value) return `Requires ${catalog.classes.find(({ id }) => id === rule.id)?.name ?? rule.id} level ${rule.value}.`;
      break;
    }
    case 'skill-ranks':
      if ((context.skillRanks?.[rule.id] ?? 0) < rule.value) {
        return `Requires ${rule.value} ${rule.value === 1 ? 'rank' : 'ranks'} in ${catalog.skills.find(({ id }) => id === rule.id)?.name ?? rule.id}.`;
      }
      break;
    case 'feat': {
      const equivalent = context.owned?.some(({ effect }) => effect.kind === 'feat-equivalent' && effect.id === rule.id);
      if (!context.feats?.has(rule.id) && !grantedProficiencyFeat(catalog, rule.id, context) && !equivalent) {
        return `Requires ${catalog.feats.find(({ id }) => id === rule.id)?.name ?? rule.id}.`;
      }
      break;
    }
    case 'feat-count':
      if (rule.ids.filter((id) => context.feats?.has(id)).length < rule.count) return `Requires ${rule.count} ${rule.label}.`;
      break;
    case 'any-of': {
      const reasons: string[] = [];
      for (const child of rule.rules) {
        const reason = prerequisiteReason(catalog, child, context, subject);
        if (reason === undefined) return;
        reasons.push(reason.replace(/^Requires /, '').replace(/\.$/, ''));
      }
      return `Requires ${rule.label ?? reasons.join(' or ')}.`;
    }
    case 'class-feature':
      if (rule.id === 'channel-energy' && subject?.channelFeat) {
        const modifier = subject.channelFeat === 'extra-channel' || subject.channelFeat === 'improved-channel';
        if (context.features?.has('oracle-revelation-life-channel') && subject.channelFeat !== 'command-undead') break;
        if (context.features?.has('oracle-revelation-bones-undead-servitude') && (modifier || subject.channelFeat === 'command-undead')) break;
      }
      if (!hasFeature(catalog, context, rule.id)) return `Requires ${catalog.choiceOptions.find(({ id }) => id === rule.id)?.name ?? rule.id.replaceAll('-', ' ')}.`;
      break;
    case 'without-choice': {
      const owned = rule.ids.find((id) => context.selected?.has(id));
      if (owned) return `Already covered by ${catalog.choiceOptions.find(({ id }) => id === owned)?.name ?? owned.replaceAll('-', ' ')}.`;
      break;
    }
    case 'without-class-feature': {
      const owned = rule.ids.find((id) => hasFeature(catalog, context, id));
      if (owned) return `Already covered by ${catalog.choiceOptions.find(({ id }) => id === owned)?.name ?? owned.replaceAll('-', ' ')}.`;
      break;
    }
    case 'proficiency':
      if (rule.id === 'ray' || rule.id === 'grapple' || rule.id === 'unarmed-strike'
        || isWeaponProficient(catalog, rule.id, context)) break;
      return `Requires proficiency with ${rule.id.replaceAll('-', ' ')}.`;
    case 'deity-alignment': {
      const deity = catalog.deities.find(({ id }) => id === context.deityId);
      if (!deity) return 'Requires a deity whose alignment matches yours.';
      if (context.alignment !== deity.alignment) {
        return `Requires your alignment to match ${deity.name}'s (${deity.alignment}).`;
      }
      break;
    }
    case 'deity-domain': {
      const deity = catalog.deities.find(({ id }) => id === context.deityId);
      if (deity && !(deity.domains ?? []).includes(rule.id)) return `${deity.name} doesn't grant the ${domainName(catalog, rule.id)} domain.`;
      if (rule.subdomain) {
        const subdomain = catalog.subdomains.find(({ id }) => id === rule.subdomain);
        if (!deity && subdomain?.apocryphal) return `Requires a deity that grants the ${subdomain.name} subdomain.`;
        if (deity && !catalog.deitySubdomains[deity.id]?.[rule.id]?.includes(rule.subdomain)) {
          return `${deity.name} doesn't grant the ${subdomain?.name ?? rule.subdomain} subdomain.`;
        }
      }
      break;
    }
    case 'alignment-domain':
      if (!(context.alignment ?? '').split(' ').includes(rule.component)) {
        const id = { Lawful: 'law', Chaotic: 'chaos', Good: 'good', Evil: 'evil' }[rule.component];
        return `The ${domainName(catalog, id)} domain requires ${rule.component === 'Evil' ? 'an' : 'a'} ${rule.component.toLowerCase()} alignment.`;
      }
      break;
    case 'castable-spell-level':
      if (!castingClasses(catalog, context).some(({ cls, highest, prepared }) =>
        highest >= rule.value && (!rule.prepared || prepared) && (!rule.arcane || arcaneClasses.includes(cls.id)))) {
        return `Requires the ability to ${rule.prepared ? 'prepare' : 'cast'} ${ordinal(rule.value)}-level ${rule.arcane ? 'arcane ' : ''}spells.`;
      }
      break;
    case 'sneak-attack-dice':
      if (sneakAttackDice(catalog, context) < rule.value) return `Requires sneak attack +${rule.value}d6.`;
      break;
    case 'castable-spell': {
      const classes = castingClasses(catalog, context);
      const ok = rule.ids.some((spellId) => {
        const spell = catalog.spells.find(({ id }) => id === spellId);
        return spell && classes.some(({ cls, highest }) => {
          const at = learnableSpellLevel(spell, cls.id, context.features ?? new Set()) ?? context.listAdditions?.get(cls.id)?.get(spell.id)?.level;
          return at !== undefined && at <= highest;
        });
      });
      if (!ok) return `Requires the ability to cast ${rule.label}.`;
      break;
    }
    case 'special':
      return rule.note;
  }
}

export function firstPrerequisite(catalog: Catalog, rules: Prerequisite[], context: RuleContext, subject?: FeatSubject) {
  for (const rule of rules) {
    const reason = prerequisiteReason(catalog, rule, context, subject);
    if (reason) return reason;
  }
}

export function classEligibility(catalog: Catalog, characterClass: CharacterClass, alignment: string, deityId?: string, divineConcept?: string) {
  const issue = (message: string, field = 'alignment') => ({ field, message });
  switch (characterClass.progression?.alignment) {
    case 'nonlawful':
      if (!alignment || alignment.startsWith('Lawful')) return issue(`${characterClass.name}s require a nonlawful alignment.`);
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
        return issue(`${characterClass.name}s of ${deity.name} require one of these alignments: ${deity.allowedAlignments.join(', ')}.`);
      }
      if (!deityId && !divineConcept?.trim()) return issue('Choose a deity or enter a GM-approved divine concept.', 'divine-concept');
      break;
    }
  }
}
