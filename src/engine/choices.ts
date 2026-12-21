import { traitGrant, traitListHolders } from './character-traits';
import {
  abilityNames, standardGroups, type AbilityId, type Catalog, type CharacterClass, type ChoiceEffect, type Effect,
  type ChoiceGrant, type ChoicePool, type Feat, type GrantOwner, type Prerequisite, type Race, type StatTarget, type TraitList,
  type BonusType, type SpellStat,
} from '../catalog/types';
import { archetypeRemovalMessage, turnedOffMessage, type CharacterCatalog } from '../catalog/character-catalog';
import { extraAllowance, extraChoiceSources, sameAllowance, type ExtraAllowance, type OwnedEffect } from './effects';
import { maneuverText, type SourcedEffect } from './features';
import { maneuverNames } from '../catalog/types';
import { vsText } from './modifiers';
import { featSubject, firstPrerequisite, type RuleContext } from './prerequisites';
import { alternateTraitGroup, type AlternateTraits } from './racial-traits';

export interface EvaluatedChoiceOption {
  id: string;
  name: string;
  source: string;
  detail: string[];
  reason?: string;
  automatic?: boolean;
  traitList?: TraitList;
}

export interface SelectedChoice {
  id: string;
  name: string;
  source?: string;
  detail: string[];
  field: string;
  reason?: string;
  effective: boolean;
  index: number;
}

export interface GrantedChoice {
  id: string;
  name: string;
  owner: string;
  source: string;
  detail: string[];
}

export interface EvaluatedChoiceSlot {
  id: string;
  name: string;
  poolKind: ChoicePool['kind'] | 'unavailable';
  featCategory?: Extract<ChoicePool, { kind: 'feats' }>['category'];
  owner?: string;
  source: string;
  /** Picks added by feats or items, already part of `allowed`. */
  extra?: ExtraAllowance;
  used: number;
  allowed: number;
  replaceable: boolean;
  rule?: string;
  reason?: string;
  field: string;
  options: EvaluatedChoiceOption[];
  selected: SelectedChoice[];
}

export interface EvaluatedChoiceGroup {
  id: string;
  name: string;
  slots: EvaluatedChoiceSlot[];
  granted: GrantedChoice[];
  used: number;
  allowed: number;
  reason?: string;
}

export interface CharacterIssue {
  field: string;
  message: string;
  groupId?: string;
  /** The advancement level the issue comes from (2 and up). */
  level?: number;
}

type Picks = Record<string, string[]>;
type FinalScores = Record<AbilityId, { score: number | null; modifier: number | null }>;

export interface LanguageRules {
  automatic: string[] | undefined;
  intelligenceBonus: boolean;
  perRank: number;
  source?: string;
}

/** Collects the language-rules effects from the race's own features and its effective alternate trait options. */
function languageRulesFor(catalog: Catalog, race: Race | undefined, traits: AlternateTraits | undefined): LanguageRules {
  const result: LanguageRules = { automatic: undefined, intelligenceBonus: true, perRank: 1 };
  if (!race) return result;
  const features = catalog.features;
  const optionName = (id: string) => catalog.choiceOptions.find((o) => o.id === id)?.name ?? id;
  // Race features first, then options in optionIds order. The last automatic and linguisticsPerRank win.
  for (const feature of features) {
    if (feature.source.kind !== 'race' || feature.source.raceId !== race.id) continue;
    if (traits?.replaced.has(feature.id)) continue;
    for (const effect of feature.effects) {
      if (effect.kind !== 'language-rules') continue;
      if (effect.automatic !== undefined) result.automatic = effect.automatic;
      if (effect.intelligenceBonus === false) { result.intelligenceBonus = false; result.source = feature.name; }
      if (effect.linguisticsPerRank !== undefined) result.perRank = effect.linguisticsPerRank;
    }
  }
  for (const optionId of traits?.optionIds ?? []) {
    for (const feature of features) {
      if (feature.source.kind !== 'option' || !feature.source.optionIds.includes(optionId)) continue;
      for (const effect of feature.effects) {
        if (effect.kind !== 'language-rules') continue;
        if (effect.automatic !== undefined) result.automatic = effect.automatic;
        if (effect.intelligenceBonus === false) { result.intelligenceBonus = false; result.source = optionName(optionId); }
        if (effect.linguisticsPerRank !== undefined) result.perRank = effect.linguisticsPerRank;
      }
    }
  }
  return result;
}

type Identity = {
  race?: Race; characterClass?: CharacterClass; favoredAtStart?: boolean; traits?: AlternateTraits; activeStates?: readonly string[];
  /** Languages the race's own picked options grant, such as the tiefling's Abyssal or Infernal. */
  raceLanguages?: ReadonlySet<string>;
  /** Total saved ranks per skill id. */
  skillRanks?: Readonly<Record<string, number>>;
  /** Language id to the grant id of the first language slot that picked it. */
  languagePicks?: ReadonlyMap<string, string>;
  /** Merged language-rules from the race's features and effective alternate trait options. */
  languageRules?: LanguageRules;
  /** The race's automatic languages after language-rules overrides, plus raceLanguages. */
  automaticLanguages?: ReadonlySet<string>;
};
type Context = Identity & { scores?: FinalScores; rules?: RuleContext };
type Option = Omit<EvaluatedChoiceOption, 'reason'> & {
  effects: ChoiceEffect[]; blocked?: string; replaces?: string[]; favored?: boolean;
};

interface SlotDefinition {
  id: string;
  name: string;
  grant: ChoiceGrant;
  owner?: string;
  extra?: ExtraAllowance;
  allowance: number;
  reason?: string;
  replaceable: boolean;
  picks: string[];
}

const stats: Record<StatTarget, string> = {
  hp: 'maximum HP', initiative: 'initiative', ac: 'AC', fort: 'Fortitude save',
  ref: 'Reflex save', will: 'Will save', saves: 'saves', attack: 'attack rolls', melee: 'melee attack rolls',
  ranged: 'ranged attack rolls', damage: 'damage', 'melee-damage': 'melee damage', cmb: 'CMB', cmd: 'CMD', speed: 'speed',
};

const ordinal = (value: number) => `${value}${['th', 'st', 'nd', 'rd'][value] ?? 'th'}`;
const quietEffects = new Set<ChoiceEffect['kind']>(['rule-feature', 'skill-substitute', 'class-skill', 'defense', 'language', 'weapon-critical', 'flag']);

function amountText(value: number | object) {
  return typeof value === 'number' ? `${value >= 0 ? '+' : ''}${value}` : 'A scaling bonus to';
}

const unitNames = { uses: 'uses', dc: 'DC' };
const capital = (text: string) => text.replace(/^./, (char) => char.toUpperCase());

const spellStatNames: Record<SpellStat, string> = {
  dc: 'save DC', 'caster-level': 'caster level', concentration: 'concentration', 'spell-resistance': 'caster level checks against spell resistance',
};

/** `+1 racial save DC for shadow spells`, the wording of an effect and of a DC note. */
export function spellModifierText(modifier: { stat: SpellStat; value: number | object; bonusType?: BonusType; schools?: string[];
  subschools?: string[]; descriptors?: string[]; spells?: string[]; spellNames?: string[]; classId?: string; arcane?: true; defensive?: true; vs?: string }, className = modifier.classId) {
  const tags = [...new Set([...modifier.schools ?? [], ...modifier.subschools ?? [], ...modifier.descriptors ?? []])];
  const type = modifier.bonusType && modifier.bonusType !== 'untyped' ? ` ${modifier.bonusType.replaceAll('-', ' ')}` : '';
  return `${amountText(modifier.value)}${type} ${spellStatNames[modifier.stat]}`
    + (tags.length ? ` for ${tags.join(' or ')} spells` : '')
    + (modifier.spells ? ` for ${(modifier.spellNames ?? modifier.spells).join(' or ')}` : '')
    + (modifier.arcane ? ' for arcane spells' : modifier.classId ? ` for ${className} spells` : '')
    + (modifier.defensive ? ' when casting defensively' : '')
    + (modifier.vs ? ` ${vsText(modifier.vs)}` : '');
}

export function effectDescription(effect: Effect, skillName?: string, catalog?: Catalog): string {
  const bound = 'weapon' in effect && effect.weapon ? ` with ${effect.weapon.replaceAll('-', ' ')}` : '';
  const vs = 'vs' in effect && effect.vs ? ` ${effect.vs}` : bound;
  switch (effect.kind) {
    case 'double-slots': return `Double base ${ordinal(effect.level)}-level arcane slots`;
    case 'strike-enhancement': return `+${effect.value} enhancement on unarmed strikes and natural attacks${effect.perRound ? ' (attacks per round by BAB)' : ''}`;
    case 'proficiency': return `Proficiency with ${effect.id.replaceAll('-', ' ')}`;
    case 'grant-feat':
      return effect.minimumAbility
        ? `Grants the ${skillName ?? effect.id} feat with ${abilityNames[effect.minimumAbility.ability]} ${effect.minimumAbility.value} or higher`
        : `Grants the ${skillName ?? effect.id} feat`;
    case 'feat-equivalent': {
      const featName = catalog?.feats.find(({ id }) => id === effect.id)?.name ?? effect.id;
      return `Counts as ${featName} for feat prerequisites`;
    }
    case 'skill-focus': return `+3 ${skillName ?? effect.skill} (+6 at 10 ranks)`;
    case 'skill-modifier': return `${amountText(effect.value)} ${skillName ?? effect.skill}${vs}`
      + (effect.atTenRanks === undefined ? '' : ` (${amountText(effect.atTenRanks)} at 10 ranks)`);
    case 'armor-adjustment': {
      const where = effect.categories ? ` in ${effect.categories.join(' or ')} armor` : '';
      const skill = effect.skill && (catalog?.skills.find(({ id }) => id === effect.skill)?.name ?? capital(effect.skill.replaceAll('-', ' ')));
      if (effect.normalSpeed) return `Normal speed${where || ' in armor'}`;
      if (effect.ignorePenalty) return `No armor check penalty${skill ? ` on ${skill}` : ''}${where}`;
      if (effect.checkPenalty !== undefined && effect.maxDex !== undefined) return `Higher maximum Dexterity bonus and smaller armor check penalty${where}`;
      if (effect.maxDex !== undefined) return `Higher maximum Dexterity bonus${where}`;
      const on = effect.ability ? ` on ${abilityNames[effect.ability]} skills` : skill ? ` on ${skill}` : '';
      return `Smaller armor check penalty${on}${where}`;
    }
    case 'shield-bonus': return `${amountText(effect.value)} AC from your shield`;
    case 'spell-modifier': return spellModifierText({
      ...effect, spellNames: effect.spells?.map((id) => catalog?.spells.find((spell) => spell.id === id)?.name.toLowerCase() ?? id),
    }, catalog?.classes.find(({ id }) => id === effect.classId)?.name.toLowerCase() ?? effect.classId);
    case 'shield-cmd': return 'Shield bonus to CMD';
    case 'spell-perfection': return `Double feat bonuses for ${effect.spells.map((id) => catalog?.spells.find((spell) => spell.id === id)?.name.toLowerCase() ?? id).join(' or ')}`;
    case 'stat-modifier': {
      if (effect.maneuvers && (effect.stat === 'cmb' || effect.stat === 'cmd')) {
        return `${amountText(effect.value)} ${stats[effect.stat]} ${maneuverText(effect.stat, effect.maneuvers, effect.vs)}`;
      }
      return `${amountText(effect.value)} ${stats[effect.stat]}${vs}`;
    }
    case 'maneuver-safe': {
      const names = Object.keys(maneuverNames).filter((id) => effect.maneuvers.includes(id as never)).map((id) => maneuverNames[id as keyof typeof maneuverNames]);
      const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} or ${names.at(-1)}` : names[0];
      return `No attack of opportunity when you ${list}`;
    }
    case 'starting-wealth': return effect.fixed ? `Starting wealth ${effect.gp} gp` : `+${effect.gp} gp starting wealth`;
    case 'skill-ranks': return `+${effect.value} skill ${effect.value === 1 ? 'rank' : 'ranks'}`;
    case 'ability-adjustment': return `${effect.value >= 0 ? '+' : ''}${effect.value} ${effect.ability === 'chosen' ? 'chosen ability' : abilityNames[effect.ability]}`;
    case 'ability-substitute': {
      const { target, skill, weapon } = effect;
      const name = target === 'skill'
        ? skillName ?? catalog?.skills.find(({ id }) => id === skill)?.name ?? capital((skill ?? '').replaceAll('-', ' '))
        : target === 'fort' || target === 'ref' || target === 'will' ? `${stats[target]}s` : stats[target];
      const condition = weapon === 'deity-favored' ? " with your deity's favored weapon"
        : weapon ? ` with ${catalog?.items.find(({ id }) => id === weapon)?.name ?? capital(weapon.replaceAll('-', ' '))}` : '';
      const from = effect.from.map((ability) => abilityNames[ability]).join(' or ');
      return `Use ${abilityNames[effect.ability]} instead of ${from} for ${name}${condition}${effect.mode === 'best' ? ' when it is higher' : ''}`;
    }
    case 'ability-bonus': return `${amountText(effect.value)} ${abilityNames[effect.ability]}`;
    case 'class-skill': {
      if (effect.ifClassSkill) {
        const name = skillName ?? effect.skill;
        return `${name} is a class skill; +${effect.ifClassSkill.value} ${effect.ifClassSkill.bonusType} if a class already has it`;
      }
      return `${skillName ?? effect.skill} is a class skill`;
    }
    case 'base-speed': return `Base speed ${effect.value} ft.`;
    case 'language-rules': {
      const parts: string[] = [];
      if (effect.automatic !== undefined) {
        if (effect.automatic.length === 0) parts.push('No automatic languages');
        else {
          const names = effect.automatic.map((id) => catalog?.languages.find((l) => l.id === id)?.name ?? id);
          parts.push(`Speaks only ${names.join(', ')}`);
        }
      }
      if (effect.intelligenceBonus === false) parts.push('No bonus languages from Intelligence');
      if (effect.linguisticsPerRank !== undefined) {
        parts.push(effect.linguisticsPerRank === 0.5
          ? '1 language per 2 Linguistics ranks'
          : `${effect.linguisticsPerRank} languages per Linguistics rank`);
      }
      return parts.join('; ');
    }
    case 'untrained-skill': return `${skillName ?? effect.skill} can be used untrained`;
    case 'skill-substitute': return `Can use this skill in place of other skills`;
    case 'defense': return effect.label;
    case 'rule-feature': return `Counts as ${effect.id.replaceAll('-', ' ')}`;
    case 'language': return `Speak ${effect.id}`;
    case 'weapon-critical': return `Doubles the threat range of ${effect.weapon.replaceAll('-', ' ')}`;
    case 'flag': return effect.flag === 'weapon-finesse' ? 'Use Dexterity for attacks with light weapons'
      : effect.flag === 'steady-speed' ? 'Armor and load do not slow you'
        : effect.flag === 'double-slice' ? 'The off-hand weapon adds full Strength to damage'
          : effect.flag === 'two-handed-thrower' ? 'Thrown with two hands, a weapon adds 1½ × Strength to damage'
            : effect.flag === 'shield-master' ? 'No penalty on shield attacks beside another weapon; the shield\'s enhancement counts'
              : 'Keeps Dexterity bonus when flat-footed';
    case 'ability-check': return `${amountText(effect.value)} ${abilityNames[effect.ability]} checks${vs}`;
    case 'option-modifier': return `Changes the ${effect.option.replaceAll('-', ' ')} option`;
    case 'combat-flag': return `Combat rule: ${effect.flag.replaceAll('-', ' ')}`;
    case 'extra-feat': return `+${effect.count} bonus ${effect.category} ${effect.count === 1 ? 'feat' : 'feats'}`;
    case 'skill-unavailable': return 'Some skills are unavailable';
    case 'cmb-class-level': return 'Uses class level for CMB';
    case 'natural-attack': return `${effect.name} (${effect.damage.medium} ${effect.damageType}) natural attack`;
    case 'casting-score': return `+${effect.value} ${catalog?.classes.find(({ id }) => id === effect.classId)?.name ?? effect.classId} casting ability score with the matching bloodline`;
    case 'domain-caster-level': return `+${effect.value} caster level for the matching domain`;
    case 'spell-list': return `Adds ${Object.keys(effect.spells).length} spells to the ${catalog?.classes.find(({ id }) => id === effect.classId)?.name ?? effect.classId} spell list`;
    case 'spell-list-choice': return `Choose ${effect.levels.length} spells for the ${catalog?.classes.find(({ id }) => id === effect.classId)?.name ?? effect.classId} spell list`;
    case 'extra-choice': {
      const name = catalog?.choiceGrants.find(({ id }) => id === effect.grant)?.name ?? effect.grant.replaceAll('-', ' ');
      return `+${effect.count} ${effect.count === 1 ? 'choice' : 'choices'}: ${capital(name)}`;
    }
    case 'feature-modifier': {
      const names = [
        ...(effect.features ?? []).map((id) => catalog?.features.find((feature) => feature.id === id)?.name ?? id.replaceAll('-', ' ')),
        ...(effect.classFeatures ?? []).map((id) => catalog?.features.find((feature) => feature.source.kind === 'class'
          && 'featureId' in feature.source && feature.source.featureId === id)?.name ?? id.replaceAll('-', ' ')),
      ];
      const label = capital(names.join(', '));
      const parts = [
        effect.uses !== undefined ? `${amountText(effect.uses)} ${unitNames.uses}` : '',
        effect.dc !== undefined ? `${amountText(effect.dc)} ${unitNames.dc}` : '',
        effect.value && effect.amount !== undefined ? `${amountText(effect.amount)} ${effect.value}` : '',
      ].filter(Boolean);
      if (effect.note && !parts.length) return effect.note;
      return `${label}: ${parts.join(', ')}`;
    }
  }
}

function ownerName(catalog: Catalog, owner: GrantOwner | undefined, context: Identity) {
  if (owner?.kind === 'race') return catalog.races.find(({ id }) => id === owner.id)?.name;
  if (owner?.kind === 'class') return catalog.classes.find(({ id }) => id === owner.id)?.name;
  if (owner?.kind === 'any-class') return context.characterClass?.name;
}

function conditionReason(catalog: Catalog, condition: Prerequisite, context: Context) {
  if (condition.kind === 'race' && context.race?.id !== condition.id) {
    return `Requires ${ownerName(catalog, condition, context)} as your race.`;
  }
  if (condition.kind === 'class' && context.characterClass?.id !== condition.id) {
    return `Requires ${ownerName(catalog, condition, context)} as your class.`;
  }
  if (condition.kind === 'any-class' && !context.characterClass) return 'Choose a class to unlock this choice.';
  if (condition.kind === 'minimum-ability') {
    const score = context.scores?.[condition.ability].score;
    if (score == null || score < condition.value) return `Requires ${abilityNames[condition.ability]} ${condition.value}.`;
  }
}

function firstBlocked(catalog: Catalog, conditions: Prerequisite[], context: Context, subject?: ReturnType<typeof featSubject>) {
  return firstPrerequisite(catalog, conditions, {
    raceId: context.race?.id, classId: context.characterClass?.id, abilities: context.scores, ...context.rules,
  }, subject);
}

/** A grant of another race or class is hidden; it shows only while it still holds a pick, so the pick can be cleared. */
function foreignOwner(owner: GrantOwner | undefined, context: Context) {
  if (owner?.kind === 'race') return context.race?.id !== owner.id;
  if (owner?.kind === 'class') return context.characterClass?.id !== owner.id;
  return false;
}

function getPicks(picks: Picks, id: string) {
  return Object.hasOwn(picks, id) ? picks[id] : [];
}

/**
 * Picks that count as available sub-choices for `requiresOption`: within the allowance of an options-pool grant the
 * character's race owns, whose own requirement is met directly (one level deep), and that isn't blocked. An option
 * whose `featuresOf` target is already an effective alternate trait is blocked ("Already covered by …").
 * The alternate trait slot itself is excluded: its effective picks already count directly, and a conflicted pick
 * must not meet a requirement.
 */
function availableSubPicks(catalog: Catalog, picks: Picks, context: Context, effectiveTraits: ReadonlySet<string>) {
  const result = new Set<string>();
  const metDirectly = (grant: ChoiceGrant) => !grant.requiresOption || grant.requiresOption.some((id) =>
    context.traits?.optionIds.includes(id) || effectiveTraits.has(id));
  for (const grant of catalog.choiceGrants) {
    if (grant.groupId === alternateTraitGroup) continue;
    if (grant.pool.kind !== 'options' || grant.owner?.kind !== 'race' || grant.owner.id !== context.race?.id) continue;
    if (!metDirectly(grant)) continue;
    const allowance = grant.allowance.kind === 'fixed' ? grant.allowance.count : 0;
    for (const id of getPicks(picks, grant.id).slice(0, allowance)) {
      const option = catalog.choiceOptions.find((candidate) => candidate.id === id);
      if (!option) continue;
      if (option.featuresOf && context.traits?.optionIds.includes(option.featuresOf)) continue;
      if (firstBlocked(catalog, option.prerequisites, context)) continue;
      result.add(id);
      // A sub-pick that lends a trait through `featuresOf` counts as having that trait for `requiresOption`.
      if (option.featuresOf) result.add(option.featuresOf);
    }
  }
  return result;
}

/** The names `requiresOption` lists in messages, or its `requiresLabel`. */
function requiresLabel(catalog: Catalog, grant: ChoiceGrant) {
  return grant.requiresLabel ?? (grant.requiresOption ?? [])
    .map((id) => catalog.choiceOptions.find((option) => option.id === id)?.name ?? id).join(' or ');
}

/** Bonus feat slots that feats, items and features add with `extra-feat`; race and class ones are catalog grants. */
function effectGrants(catalog: Catalog, owned: readonly OwnedEffect[]): ChoiceGrant[] {
  const known = new Set(catalog.choiceGrants.map(({ id }) => id));
  const source = catalog.manifest.book ?? catalog.manifest.name;
  const result: ChoiceGrant[] = [];
  for (const { effect, source: name } of owned) {
    if (effect.kind !== 'extra-feat' || known.has(effect.id)) continue;
    known.add(effect.id);
    result.push({
      id: effect.id, name: `${name} bonus feat`, groupId: standardGroups.classFeats, source, required: true,
      allowance: { kind: 'fixed', count: effect.count }, pool: { kind: 'feats', category: effect.category },
    });
  }
  return result;
}

function slotDefinitions(catalog: Catalog, picks: Picks, context: Context,
  extra: ReadonlyMap<string, ExtraAllowance> = new Map(), owned: readonly OwnedEffect[] = [],
  effectiveTraits: ReadonlySet<string> = new Set()) {
  const subPicks = availableSubPicks(catalog, picks, context, effectiveTraits);
  return [...catalog.choiceGrants, ...effectGrants(catalog, owned)].flatMap((grant): SlotDefinition[] => {
    if (grant.trigger) return [];
    if (foreignOwner(grant.owner, context) && !Object.keys(picks).some((id) => (id === grant.id || id.startsWith(`${grant.id}:`)) && picks[id].length)) {
      return [];
    }
    const owner = ownerName(catalog, grant.owner, context);
    let reason = grant.owner && conditionReason(catalog, grant.owner, context);
    const replacedBy = grant.trait ? context.traits?.replaced.get(grant.trait) : undefined;
    const requiresMet = !grant.requiresOption || grant.requiresOption.some((id) =>
      context.traits?.optionIds.includes(id) || effectiveTraits.has(id) || subPicks.has(id));
    const needs = grant.requiresOption && !requiresMet ? requiresLabel(catalog, grant) : undefined;
    if (replacedBy || needs) {
      if (!Object.keys(picks).some((id) => (id === grant.id || id.startsWith(`${grant.id}:`)) && picks[id].length)) return [];
      reason ??= replacedBy ? `Replaced by ${replacedBy}. Clear this choice.` : `Requires ${needs}. Clear this choice.`;
    }
    if (grant.id === 'favored-benefit' && context.favoredAtStart === false && context.characterClass) {
      reason ??= 'The starting class is not a favored class.';
    }
    const added = extra.get(grant.id);
    let allowance = grant.allowance.kind === 'fixed' ? grant.allowance.count : 0;
    if (grant.allowance.kind === 'skill-ranks') {
      const perRank = grant.allowance.skill === 'linguistics' ? (context.languageRules?.perRank ?? 1) : 1;
      allowance = Math.floor((context.skillRanks?.[grant.allowance.skill] ?? 0) * perRank);
      const own = getPicks(picks, grant.id);
      if (!allowance && !own.length) return [];
      if (!allowance) reason ??= `Clear ${own.length} to bring this choice within its allowance.`;
    } else if (grant.allowance.kind === 'intelligence-plus') {
      const intelligence = context.scores?.int.modifier ?? 0;
      const optionsInPool = catalog.choiceOptions.filter((option) => option.grantId === grant.id).length;
      allowance = Math.min(grant.allowance.base + Math.max(0, intelligence), optionsInPool);
    } else if (grant.pool.kind === 'languages' && grant.allowance.kind === 'intelligence') {
      const intelligence = context.scores?.int.modifier;
      if (!context.race) reason ??= 'Choose a race to see its bonus languages.';
      else if (context.languageRules && !context.languageRules.intelligenceBonus) {
        reason ??= `${context.languageRules.source}: no bonus languages from a high Intelligence.`;
      }
      else if (intelligence == null) reason ??= 'Enter Intelligence to determine your bonus languages.';
      else if (intelligence <= 0) reason ??= 'A positive final Intelligence modifier grants bonus languages.';
      else allowance = intelligence;
    }
    const base = allowance;
    if (added && grant.pool.kind !== 'ability-adjustments') allowance += added.count;
    const count = grant.pool.kind === 'feats' ? allowance : 1;
    const slots = Array.from({ length: count }, (_, index): SlotDefinition => {
      const id = index ? `${grant.id}:${index + 1}` : grant.id;
      return {
        grant, id, name: count === 1 ? grant.name : `${grant.name} ${index + 1}`,
        owner: owner ?? (grant.allowance.kind === 'intelligence' ? context.race?.name : undefined),
        allowance: reason ? 0 : grant.pool.kind === 'feats' ? 1 : allowance,
        extra: grant.pool.kind === 'feats' && index < base ? undefined : added,
        reason, replaceable: grant.pool.kind !== 'languages' && (grant.pool.kind === 'feats' || allowance === 1),
        picks: getPicks(picks, id),
      };
    });
    if (grant.pool.kind !== 'feats') return slots;
    // A feat slot granted by a source that is gone keeps its pick as a conflict.
    const lost = Object.keys(picks).flatMap((id) => {
      const match = new RegExp(`^${grant.id}:(\\d+)$`).exec(id);
      return match && Number(match[1]) > count && picks[id].length ? [{ id, index: Number(match[1]) }] : [];
    });
    const sources = extraChoiceSources(catalog, grant.id);
    return [...slots, ...lost.map(({ id, index }): SlotDefinition => ({
      grant, id, name: `${grant.name} ${index}`, owner, allowance: 0, replaceable: true, picks: getPicks(picks, id),
      reason: `Granted by ${sources.length ? sources.join(' or ') : 'another source'}, which is no longer active.`,
    }))];
  });
}

function allowsFeatCategory(catalog: Catalog, grant: ChoiceGrant, feat: Feat) {
  if (grant.pool.kind !== 'feats') return true;
  if (grant.pool.baseIds && !(feat.parameter?.baseId !== undefined && grant.pool.baseIds.includes(feat.parameter.baseId))) return false;
  if (grant.pool.category !== 'combat' || feat.category === 'combat') return true;
  const owner = grant.owner;
  return owner?.kind === 'class' && catalog.classes.find(({ id }) => id === owner.id)
    ?.archetypeChanges?.bonusFeats[grant.id]?.includes(feat.id);
}

/** The family names a `baseIds` feat pool lists, from a member feat's name up to " (". */
function featFamilyNames(catalog: Catalog, baseIds: string[]) {
  return baseIds.map((baseId) => {
    const member = catalog.feats.find((feat) => feat.parameter?.baseId === baseId);
    return member ? member.name.split(' (')[0] : baseId;
  });
}

/** Why a saved feat pick is outside its slot's `baseIds` family, if it is. */
function offFamilyReason(catalog: Catalog, grant: ChoiceGrant, optionId: string) {
  if (grant.pool.kind !== 'feats' || !grant.pool.baseIds) return undefined;
  const feat = catalog.feats.find(({ id }) => id === optionId);
  if (!feat || (feat.parameter?.baseId !== undefined && grant.pool.baseIds.includes(feat.parameter.baseId))) return undefined;
  return `This slot requires a ${featFamilyNames(catalog, grant.pool.baseIds).join(' or ')} feat.`;
}

function candidateOptions(catalog: Catalog, definition: SlotDefinition, context: Context): Option[] {
  const { grant } = definition;
  const pool = grant.pool;
  if (pool.kind === 'feats') {
    const open = catalog.feats.filter((feat) => feat.story && context.rules?.feats?.has(feat.id)
      && !context.activeStates?.includes(`${feat.id}-goal`));
    const family = pool.baseIds ? catalog.feats.filter((feat) =>
      feat.parameter?.baseId !== undefined && pool.baseIds!.includes(feat.parameter.baseId)) : catalog.feats;
    return family.map((feat) => ({
      id: feat.id, name: feat.name, source: catalog.sourceByKind.feats[feat.id],
      detail: [
        ...(feat.story && open.some(({ id }) => id !== feat.id)
          ? [`Warning: ${open.filter(({ id }) => id !== feat.id).map(({ name }) => name).join(', ')} is not completed yet. Ultimate Campaign allows one uncompleted story feat at a time.`]
          : []),
        feat.story ? 'Story feat' : feat.category === 'combat' ? 'Combat feat' : 'General feat',
        ...(feat.story ? [`Goal: ${feat.story.goal}`] : []),
        ...feat.effects.map((effect) => effectDescription(effect, undefined, catalog)), ...(feat.note ? [feat.note] : []),
      ],
      effects: feat.effects,
      blocked: !allowsFeatCategory(catalog, grant, feat)
        ? 'This slot requires a combat feat.' : firstBlocked(catalog, feat.prerequisites, context, featSubject(feat)),
    }));
  }
  if (pool.kind === 'languages') {
    return catalog.languages.map((language) => {
      const automatic = context.automaticLanguages?.has(language.id) ?? false;
      const ranked = grant.allowance.kind === 'skill-ranks';
      const fixed = grant.allowance.kind === 'fixed';
      const allowed = !language.secret && (ranked || fixed || context.race?.openBonusLanguages || context.race?.bonusLanguages.includes(language.id));
      const other = context.languagePicks?.get(language.id);
      const taken = other && other !== grant.id
        ? other === 'bonus-languages' ? 'Already chosen as a bonus language.'
          : other === 'linguistics-languages' ? 'Already chosen as a Linguistics language.'
            : `Already chosen under ${catalog.choiceGrants.find((g) => g.id === other)?.name ?? other}.`
        : undefined;
      const unavailable = ranked || fixed ? (language.secret ? `${language.name} is a secret language.` : undefined)
        : context.race && !allowed ? `${context.race.name} does not grant this as a bonus language.` : undefined;
      return {
        ...language, source: catalog.sourceByKind.languages[language.id], effects: [], automatic,
        detail: [`Spoken by: ${language.spokenBy}.`, language.summary,
          automatic ? `You already speak ${language.name}.` : `Learn to speak ${language.name}.`],
        blocked: automatic ? `Granted automatically by ${context.race?.name}.` : unavailable ?? taken,
      };
    });
  }
  const picked = new Set(definition.picks);
  const holders = grant.id === traitGrant ? traitListHolders(catalog, definition.picks) : undefined;
  const adopted = holders !== undefined && picked.has('apg-trait-adopted');
  return catalog.choiceOptions.filter((option) => option.groupId === grant.groupId
    && (!option.grantId || option.grantId === grant.id)).flatMap((option) => {
    const list = option.traitList;
    const holder = list && holders?.get(list);
    const holderName = holder && holder !== option.id ? catalog.choiceOptions.find(({ id }) => id === holder)?.name : undefined;
    const prerequisites = adopted && list === 'race'
      ? option.prerequisites.filter(({ kind }) => kind !== 'race') : option.prerequisites;
    const blocked = firstBlocked(catalog, prerequisites, context)
      ?? (holderName ? `You already have a ${list} trait: ${holderName}.` : undefined)
      ?? (option.requiresTrait && !picked.has(option.id)
        && !option.requiresTrait.ids.some((id) => context.traits?.optionIds.includes(id))
        ? `Requires ${option.requiresTrait.label}.` : undefined)
      ?? (option.replaces && !picked.has(option.id) ? replacedAlready(catalog, option.replaces, context) : undefined)
      ?? (option.featuresOf && catalog.choiceGrants.find((entry) => entry.id === option.grantId)?.owner?.kind === 'race'
        && context.traits?.optionIds.includes(option.featuresOf)
        ? `Already covered by ${catalog.choiceOptions.find((entry) => entry.id === option.featuresOf)?.name ?? option.featuresOf}.`
        : undefined);
    // Favored class options for another race or class are left out unless they are picked.
    if (option.favored && !picked.has(option.id)
      && firstBlocked(catalog, option.prerequisites.filter(({ kind }) => kind === 'race' || kind === 'class'), context)) return [];
    return [{
      id: option.id, name: option.name, source: option.source,
      effects: option.effects, replaces: option.replaces, favored: Boolean(option.favored),
      detail: [...(list ? [`${capital(list)} trait`] : []), ...optionDetail(catalog, option)], traitList: list,
      blocked,
    }];
  });
}

const featureName = (catalog: Catalog, id: string) => catalog.features.find((feature) => feature.id === id)?.name ?? id;

function replacedAlready(catalog: Catalog, replaces: string[], context: Context) {
  const shared = replaces.find((id) => context.traits?.replaced.has(id));
  if (!shared) return;
  return `Replaces ${featureName(catalog, shared)}, which ${context.traits!.replaced.get(shared)} already replaces.`;
}

/** The lines a class choice tile shows for an option: its effects, then its note. */
export function optionDetail(catalog: Catalog, option: { name: string; effects: ChoiceEffect[]; note?: string; groupId?: string; replaces?: string[] }): string[] {
  const replaces = option.groupId === alternateTraitGroup && option.replaces?.length
    ? [`Replaces: ${option.replaces.map((id) => featureName(catalog, id)).join(', ')}`] : [];
  return [...replaces, ...option.effects.filter(({ kind }) => !quietEffects.has(kind)).map((effect) => effectDescription(effect, 'skill' in effect
    ? catalog.skills.find(({ id }) => id === effect.skill)?.name : undefined, catalog)).filter((detail) => detail !== option.name),
  ...(option.note ? [option.note] : [])];
}

export function turnedOffName(catalog: Catalog, id: string) {
  const turnedOff = (catalog as Partial<CharacterCatalog>).turnedOff;
  return (turnedOff?.[`feats:${id}`] ?? turnedOff?.[`choice-options:${id}`] ?? turnedOff?.[`languages:${id}`])?.name;
}

function fieldId(slotId: string) {
  const safeId = slotId.replace(/[^a-z0-9:-]/gi, (character) => `_${character.charCodeAt(0).toString(16)}_`);
  return `choice:${safeId}`;
}

function evaluateSlot(catalog: Catalog, definition: SlotDefinition, context: Context, featSlots: SlotDefinition[]) {
  const { grant, id, name, owner, allowance, picks, replaceable } = definition;
  const field = fieldId(id);
  const overage = allowance > 0 && picks.length > allowance;
  const overageReason = overage ? `Clear ${picks.length - allowance} to bring this choice within its allowance.` : undefined;
  const issues: CharacterIssue[] = [];
  const effects: SourcedEffect[] = [];
  const addIssue = (target: string, message: string) => issues.push({ field: target, message, groupId: grant.groupId });
  function duplicate(optionId: string) {
    if (picks.indexOf(optionId) !== picks.lastIndexOf(optionId)) return 'Choose each option only once in this slot.';
    if (grant.pool.kind === 'feats') {
      const other = featSlots.find((slot) => slot.id !== id && slot.picks.includes(optionId));
      if (other && optionId === 'extra-grit' && !context.rules?.features?.has('gunslinger-grit')) {
        const first = featSlots.find((slot) => slot.picks.length === 1 && slot.picks[0] === optionId);
        if (first && first.id !== id) return 'Only a Gunslinger can take Extra Grit more than once.';
      } else if (other && !catalog.feats.some(({ id, repeatable }) => id === optionId && repeatable)) return `Already selected in ${other.name}.`;
    }
  }

  const conflicts = context.traits?.conflicts ?? new Map<string, string>();
  const candidates = candidateOptions(catalog, definition, context).sort((a, b) =>
    a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  const byId = new Map(candidates.map((option) => [option.id, option]));
  const selected: SelectedChoice[] = picks.map((optionId, index) => {
    const option = byId.get(optionId);
    const reason = !option ? turnedOffMessage(catalog, ['feats', 'choice-options', 'languages'], optionId)
        ?? offFamilyReason(catalog, grant, optionId) ?? 'This option is unavailable in the current catalog.'
      : option.automatic ? option.blocked
        : definition.reason ?? overageReason ?? conflicts.get(optionId) ?? option.blocked ?? duplicate(optionId);
    const target = `${field}:${index}`;
    if (reason) addIssue(target, reason);
    else if (option && !option.favored) effects.push(...option.effects.map((effect) => ({ effect, source: option.name })));
    return {
      id: optionId, name: option?.name ?? turnedOffName(catalog, optionId) ?? optionId, source: option?.source, detail: option?.detail ?? [],
      field: target, reason, effective: !reason, index,
    };
  });
  if (grant.required && picks.length < allowance) {
    const remaining = allowance - picks.length;
    const prompt = grant.pool.kind === 'feats' ? 'Choose a feat.'
      : grant.pool.kind === 'languages'
        ? grant.allowance.kind === 'fixed'
          ? `Choose a ${grant.name}.`
          : `Choose ${remaining} more bonus ${remaining === 1 ? 'language' : 'languages'}.`
        : `Choose ${remaining === 1 ? 'an option' : `${remaining} more options`} for ${name}.`;
    addIssue(field, prompt);
  }
  const fullReason = !replaceable && allowance > 0 && picks.length >= allowance
    ? 'Clear a selection to free an allowance.' : undefined;
  const rule = grant.pool.kind === 'feats'
    ? grant.pool.baseIds ? `${featFamilyNames(catalog, grant.pool.baseIds).join(' or ')} feats only.`
      : grant.pool.category === 'combat' ? 'Combat feats only.' : 'General and combat feats are allowed.'
    : undefined;
  const slot: EvaluatedChoiceSlot = {
    id, name, owner, poolKind: grant.pool.kind, source: grant.source, field, used: picks.length, allowed: allowance,
    extra: definition.extra,
    featCategory: grant.pool.kind === 'feats' ? grant.pool.category : undefined,
    replaceable, rule, reason: definition.reason ?? overageReason ?? fullReason, selected,
    options: candidates.map(({ id, name, source, detail, automatic, blocked, traitList }) => ({
      id, name, source, detail, automatic, ...(traitList && { traitList }),
      reason: blocked ?? definition.reason ?? overageReason ?? duplicate(id)
        ?? (picks.includes(id) ? 'Already selected in this slot.' : fullReason),
    })),
  };
  return { groupId: grant.groupId, slot, issues, effects };
}

function unavailableSlot(catalog: Catalog, id: string, picks: string[]) {
  const groupId = catalog.choiceGroups.find(({ id }) => id === standardGroups.levelFeat)?.id ?? catalog.choiceGroups[0].id;
  const field = fieldId(id);
  const reason = archetypeRemovalMessage(catalog, id)
    ?? turnedOffMessage(catalog, ['choice-grants'], id.split(':')[0]) ?? 'This slot is unavailable in the current catalog.';
  const selected: SelectedChoice[] = picks.map((optionId, index) => {
    const option = [...catalog.feats, ...catalog.choiceOptions, ...catalog.languages].find(({ id }) => id === optionId);
    return {
      id: optionId, name: option?.name ?? turnedOffName(catalog, optionId) ?? optionId, source: option && catalog.sourceById[option.id],
      field: `${field}:${index}`, reason, effective: false, index, detail: [],
    };
  });
  const slot: EvaluatedChoiceSlot = {
    id, name: `Unavailable slot (${id})`, poolKind: 'unavailable', source: 'Saved character', field, used: picks.length,
    allowed: 0, replaceable: false, reason, selected, options: [],
  };
  return {
    groupId, slot, effects: [] as SourcedEffect[],
    issues: selected.map((pick) => ({ field: pick.field, groupId, message: reason })),
  };
}

/** Languages granted by options picked in grants the character's race owns, while each grant's requirement holds. */
function raceLanguages(catalog: Catalog, picks: Picks, context: Context) {
  const granted = new Set<string>();
  const race = context.race;
  if (!race) return granted;
  const subPicks = availableSubPicks(catalog, picks, context, new Set());
  for (const grant of catalog.choiceGrants) {
    if (grant.owner?.kind !== 'race' || grant.owner.id !== race.id) continue;
    const met = !grant.requiresOption || grant.requiresOption.some((id) =>
      context.traits?.optionIds.includes(id) || subPicks.has(id));
    if (!met) continue;
    for (const id of picks[grant.id] ?? []) {
      const option = catalog.choiceOptions.find((candidate) => candidate.id === id);
      for (const effect of option?.effects ?? []) if (effect.kind === 'language') granted.add(effect.id);
    }
  }
  return granted;
}

export function makeChoiceEvaluator(catalog: Catalog, picks: Picks, base: Identity) {
  const languagePicks = new Map<string, string>();
  for (const grant of catalog.choiceGrants) {
    if (grant.pool.kind !== 'languages') continue;
    for (const id of picks[grant.id] ?? []) if (!languagePicks.has(id)) languagePicks.set(id, grant.id);
  }
  const raceLangs = raceLanguages(catalog, picks, base);
  const languageRules = languageRulesFor(catalog, base.race, base.traits);
  const automaticLanguages = new Set([...(languageRules.automatic ?? base.race?.languages ?? []), ...raceLangs]);
  const identity: Identity = {
    ...base, raceLanguages: raceLangs, languagePicks, languageRules, automaticLanguages,
  };
  const evaluate = (definition: SlotDefinition, context: Context, featSlots: SlotDefinition[] = []) =>
    evaluateSlot(catalog, definition, context, featSlots);
  const adjustments = slotDefinitions(catalog, picks, identity)
    .filter(({ grant }) => grant.pool.kind === 'ability-adjustments')
    .map((slot) => evaluate(slot, identity));

  return {
    adjustments: adjustments.flatMap(({ effects }) => effects.map(({ effect }) => effect)),
    finish(scores: FinalScores, rules?: RuleContext, outside: readonly OwnedEffect[] = rules?.owned ?? []) {
      // Feats picked in these slots can add slots of their own, so settle the allowances over a few passes.
      let extra = extraAllowance(outside);
      let feats = new Set<string>();
      let proficiencies = new Set<string>();
      let context: Context = identity;
      let definitions: SlotDefinition[] = [];
      let featSlots: SlotDefinition[] = [];
      for (let pass = 0; pass < 3; pass++) {
        feats = new Set(rules?.feats);
        proficiencies = new Set(rules?.proficiencies);
        context = { ...identity, scores, rules: { ...rules, feats, proficiencies } };
        const owned: OwnedEffect[] = [...outside];
        definitions = slotDefinitions(catalog, picks, context, extra, outside);
        featSlots = definitions.filter(({ grant, allowance }) => grant.pool.kind === 'feats' && allowance > 0);
        for (let changed = true; changed;) {
          changed = false;
          for (const slot of featSlots) {
            const candidate = slot.picks.length === 1 ? catalog.feats.find(({ id }) => id === slot.picks[0]) : undefined;
            if (!candidate || feats.has(candidate.id) || !allowsFeatCategory(catalog, slot.grant, candidate)
              || (!candidate.repeatable && featSlots.some((other) => other !== slot && other.picks.includes(candidate.id)))
              || firstBlocked(catalog, candidate.prerequisites, context, featSubject(candidate))) continue;
            if (candidate.parameter) feats.add(candidate.parameter.baseId);
            for (const effect of candidate.effects) if (effect.kind === 'proficiency') proficiencies.add(effect.id);
            owned.push(...candidate.effects.map((effect): OwnedEffect => ({ effect, source: candidate.name, origin: 'feat' })));
            feats.add(candidate.id);
            changed = true;
          }
        }
        // A picked option can add picks of its own, such as an Ultimate Campaign drawback adding a trait.
        for (const slot of definitions) {
          if (slot.grant.pool.kind !== 'options') continue;
          for (const id of slot.picks.slice(0, slot.allowance)) {
            const option = catalog.choiceOptions.find((entry) => entry.id === id && entry.groupId === slot.grant.groupId
              && (!entry.grantId || entry.grantId === slot.grant.id));
            if (!option || firstBlocked(catalog, option.prerequisites, context)) continue;
            owned.push(...option.effects.filter((effect) => effect.kind === 'extra-choice')
              .map((effect): OwnedEffect => ({ effect, source: option.name, origin: 'option' })));
          }
        }
        const next = extraAllowance(owned);
        if (sameAllowance(extra, next)) break;
        extra = next;
      }
      const traitDefinition = definitions.find(({ id }) => id === traitGrant);
      const traits = traitDefinition && evaluate(traitDefinition, context, featSlots);
      const effectiveTraits = new Set(traits?.slot.selected.filter(({ effective }) => effective).map(({ id }) => id));
      if (effectiveTraits.size) definitions = slotDefinitions(catalog, picks, context, extra, outside, effectiveTraits);
      const knownSlots = new Set(definitions.map(({ id }) => id));
      const slots = [
        ...adjustments,
        ...definitions.filter(({ grant }) => grant.pool.kind !== 'ability-adjustments')
          .map((slot) => slot.id === traitGrant && traits ? traits : evaluate(slot, context, featSlots)),
        ...Object.entries(picks)
          .filter(([id, entries]) => entries.length && !knownSlots.has(id))
          .map(([id, entries]) => unavailableSlot(catalog, id, entries)),
      ];
      const automatic = grantedChoices(catalog, identity.race, identity.automaticLanguages ?? new Set());
      const choiceGroups: EvaluatedChoiceGroup[] = catalog.choiceGroups.map((group) => {
        const groupSlots = slots.filter(({ groupId }) => groupId === group.id).map(({ slot }) => slot);
        const used = groupSlots.reduce((sum, slot) => sum + slot.used, 0);
        const allowed = groupSlots.reduce((sum, slot) => sum + slot.allowed, 0);
        const granted = automatic[group.id] ?? [];
        return {
          ...group, slots: groupSlots, used, allowed, granted,
          reason: groupSlots.length === 1 ? groupSlots[0].reason
            : !groupSlots.length && !granted.length ? 'This category has no choice grants in the current catalog.' : undefined,
        };
      });
      const languageSlots = definitions.filter(({ grant }) => grant.pool.kind === 'languages');
      const effectiveFrom = (kind: 'intelligence' | 'skill-ranks' | 'fixed') => {
        const ids = new Set(languageSlots.filter(({ grant }) => grant.allowance.kind === kind).map(({ id }) => id));
        return slots.filter(({ slot }) => ids.has(slot.id))
          .flatMap(({ slot }) => slot.selected.filter(({ effective }) => effective).map(({ id }) => id));
      };
      const bonusChoices = effectiveFrom('intelligence');
      const linguisticsChoices = effectiveFrom('skill-ranks');
      const fixedChoices = effectiveFrom('fixed');
      const linguisticsBudget = languageSlots
        .filter(({ grant }) => grant.allowance.kind === 'skill-ranks' && grant.allowance.skill === 'linguistics')
        .reduce((sum, slot) => sum + slot.allowance, 0);
      return {
        choiceGroups, issues: slots.flatMap(({ issues }) => issues),
        effects: slots.flatMap(({ effects }) => effects).filter(({ effect }) => effect.kind !== 'ability-adjustment'),
        languages: {
          automatic: [...(identity.automaticLanguages ?? new Set<string>())],
          budget: identity.race && scores.int.modifier !== null
            ? languageSlots.filter(({ grant }) => grant.allowance.kind === 'intelligence').reduce((sum, slot) => sum + slot.allowance, 0) : null,
          validChoices: [...bonusChoices, ...linguisticsChoices, ...fixedChoices],
          bonusChoices, linguisticsChoices, fixedChoices,
          linguisticsRanks: identity.skillRanks?.linguistics ?? 0,
          linguisticsBudget,
        },
      };
    },
  };
}

function grantedChoices(catalog: Catalog, race: Race | undefined, automaticLanguages: ReadonlySet<string>): Record<string, GrantedChoice[]> {
  if (!race) return {};
  return {
    [standardGroups.languages]: [...automaticLanguages].flatMap((id) => {
      const language = catalog.languages.find((language) => language.id === id);
      return language ? [{ ...language, owner: race.name, source: catalog.sourceByKind.languages[id], detail: [] }] : [];
    }),
    [standardGroups.ability]: race.effects.flatMap((effect) => {
      if (effect.kind !== 'ability-adjustment' || effect.ability === 'chosen') return [];
      const { ability, value } = effect;
      return [{
        id: ability, name: effectDescription({ kind: 'ability-adjustment', ability, value }), owner: race.name,
        source: catalog.sourceByKind.races[race.id], detail: [],
      }];
    }),
  };
}

export type ChoiceCommand = { slotId: string; optionId: string } | { slotId: string; index: number };

export function featChoices(slots: EvaluatedChoiceSlot[]) {
  const ordered = [
    ...slots.filter(({ featCategory }) => featCategory === 'combat'),
    ...slots.filter(({ featCategory }) => featCategory === 'general'),
  ];
  const byId = new Map<string, { slot: EvaluatedChoiceSlot; option: EvaluatedChoiceOption }[]>();
  for (const slot of ordered) {
    for (const option of slot.options) {
      const candidate = { slot, option };
      const entries = byId.get(option.id);
      if (entries) entries.push(candidate);
      else byId.set(option.id, [candidate]);
    }
  }
  return [...byId.values()].map((entries) => {
    const compatible = entries.filter(({ slot, option }) => slot.allowed > 0 && !option.reason);
    const available = compatible.find(({ slot }) => slot.used < slot.allowed);
    if (available) return { ...available.option, target: available.slot };
    const fallback = entries.find(({ slot }) => slot.featCategory === 'general') ?? entries[0];
    return {
      ...fallback.option,
      target: undefined,
      reason: compatible.length ? 'No compatible feat slots are open. Clear a selected feat to make room.' : fallback.option.reason,
    };
  }).sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

/** Return a new map for accepted commands. Browsing and rejected commands have no saveable change. */
export function changePicks(picks: Picks, groups: EvaluatedChoiceGroup[], command: ChoiceCommand): Picks | undefined {
  const slot = groups.flatMap(({ slots }) => slots).find(({ id }) => id === command.slotId);
  if (!slot) return;
  const selected = getPicks(picks, slot.id);
  let values: string[];
  if ('index' in command) {
    if (!Number.isInteger(command.index) || command.index < 0 || command.index >= selected.length) return;
    values = selected.filter((_, index) => index !== command.index);
  } else {
    const option = slot.options.find(({ id }) => id === command.optionId);
    if (!option || option.reason || option.automatic || !slot.allowed || selected.includes(option.id)
      || (selected.length >= slot.allowed && !slot.replaceable)) return;
    values = slot.replaceable ? [option.id] : [...selected, option.id];
  }
  const next = { ...picks, [slot.id]: values };
  if (!values.length) delete next[slot.id];
  return next;
}

export interface ReplacementNote { trait: string; replaced: string[]; blocked: number }
/**
 * Why options of an alternate racial trait slot are unavailable: for each picked trait that blocks at least one unpicked
 * option, the features it replaces and how many options replace one of them too.
 */
export function replacementNotes(catalog: Catalog, slot: EvaluatedChoiceSlot, traits: Pick<AlternateTraits, 'replaced'>): ReplacementNote[] {
  const picked = new Set(slot.selected.map(({ id }) => id));
  const options = new Map(catalog.choiceOptions.map((option) => [option.id, option]));
  const blockedBy = new Map<string, number>();
  for (const { id } of slot.options) {
    const shared = picked.has(id) ? undefined : options.get(id)?.replaces?.find((feature) => traits.replaced.has(feature));
    const trait = shared && traits.replaced.get(shared);
    if (trait) blockedBy.set(trait, (blockedBy.get(trait) ?? 0) + 1);
  }
  return slot.selected.flatMap(({ id }) => {
    const option = options.get(id);
    const blocked = option && blockedBy.get(option.name);
    return option?.replaces && blocked
      ? [{ trait: option.name, replaced: option.replaces.map((feature) => featureName(catalog, feature)), blocked }] : [];
  });
}

/** The replaced-feature map of a slot's effective picks, for views that have the slot but not the race and picks. */
export function slotReplacements(catalog: Catalog, slot: EvaluatedChoiceSlot): Pick<AlternateTraits, 'replaced'> {
  const replaced = new Map<string, string>();
  for (const { id, effective } of slot.selected) {
    const option = effective ? catalog.choiceOptions.find((candidate) => candidate.id === id) : undefined;
    for (const feature of option?.replaces ?? []) if (!replaced.has(feature)) replaced.set(feature, option!.name);
  }
  return { replaced };
}

/** `Plagueborn replaces Intimidating and Orc ferocity. 8 other traits replace one of those and are unavailable.` */
export function replacementNoteText({ trait, replaced, blocked }: ReplacementNote): string {
  const names = replaced.length < 2 ? replaced.join('') : `${replaced.slice(0, -1).join(', ')} and ${replaced.at(-1)}`;
  const others = blocked === 1 ? '1 other trait replaces' : `${blocked} other traits replace`;
  return `${trait} replaces ${names}. ${others} ${replaced.length === 1 ? 'it' : 'one of those'} and ${blocked === 1 ? 'is' : 'are'} unavailable.`;
}
