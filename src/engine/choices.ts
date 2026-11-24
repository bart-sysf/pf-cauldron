import {
  abilityNames, standardGroups, type AbilityId, type Catalog, type CharacterClass, type ChoiceEffect,
  type ChoiceGrant, type ChoicePool, type GrantOwner, type Prerequisite, type Race, type StatTarget,
} from '../catalog/types';
import type { SourcedEffect } from './features';
import { firstPrerequisite, type RuleContext } from './prerequisites';

export interface EvaluatedChoiceOption {
  id: string;
  name: string;
  source: string;
  detail: string[];
  reason?: string;
  automatic?: boolean;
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
}

type Picks = Record<string, string[]>;
type FinalScores = Record<AbilityId, { score: number | null; modifier: number | null }>;
type Identity = { race?: Race; characterClass?: CharacterClass; favoredAtStart?: boolean };
type Context = Identity & { scores?: FinalScores; rules?: RuleContext };
type Option = Omit<EvaluatedChoiceOption, 'reason'> & { effects: ChoiceEffect[]; blocked?: string };

interface SlotDefinition {
  id: string;
  name: string;
  grant: ChoiceGrant;
  owner?: string;
  allowance: number;
  reason?: string;
  replaceable: boolean;
  picks: string[];
}

const stats: Record<StatTarget, string> = {
  hp: 'maximum HP', initiative: 'initiative', ac: 'AC', fort: 'Fortitude save',
  ref: 'Reflex save', will: 'Will save', saves: 'saves', attack: 'attack rolls', melee: 'melee attack rolls',
  ranged: 'ranged attack rolls', damage: 'damage', cmb: 'CMB', cmd: 'CMD', speed: 'speed',
};

const quietEffects = new Set<ChoiceEffect['kind']>(['rule-feature', 'skill-substitute', 'class-skill', 'defense', 'language', 'weapon-critical', 'flag']);

function amountText(value: number | object) {
  return typeof value === 'number' ? `${value >= 0 ? '+' : ''}${value}` : 'A scaling bonus to';
}

export function effectDescription(effect: ChoiceEffect, skillName?: string) {
  const bound = 'weapon' in effect && effect.weapon ? ` with ${effect.weapon.replaceAll('-', ' ')}` : '';
  const vs = 'vs' in effect && effect.vs ? ` ${effect.vs}` : bound;
  switch (effect.kind) {
    case 'proficiency': return `Proficiency with ${effect.id.replaceAll('-', ' ')}`;
    case 'grant-feat': return `Grants the ${skillName ?? effect.id} feat`;
    case 'skill-focus': return `+3 ${skillName ?? effect.skill} (+6 at 10 ranks)`;
    case 'skill-modifier': return `${amountText(effect.value)} ${skillName ?? effect.skill}${vs}`;
    case 'stat-modifier': return `${amountText(effect.value)} ${stats[effect.stat]}${vs}`;
    case 'skill-ranks': return `+${effect.value} skill ${effect.value === 1 ? 'rank' : 'ranks'}`;
    case 'ability-adjustment': return `${effect.value >= 0 ? '+' : ''}${effect.value} ${abilityNames[effect.ability]}`;
    case 'ability-bonus': return `${amountText(effect.value)} ${abilityNames[effect.ability]}`;
    case 'class-skill': return `${skillName ?? effect.skill} is a class skill`;
    case 'untrained-skill': return `${skillName ?? effect.skill} can be used untrained`;
    case 'skill-substitute': return `Can use this skill in place of other skills`;
    case 'defense': return effect.label;
    case 'rule-feature': return `Counts as ${effect.id.replaceAll('-', ' ')}`;
    case 'language': return `Speak ${effect.id}`;
    case 'weapon-critical': return `Doubles the threat range of ${effect.weapon.replaceAll('-', ' ')}`;
    case 'flag': return effect.flag === 'weapon-finesse' ? 'Use Dexterity for attacks with light weapons'
      : effect.flag === 'steady-speed' ? 'Armor and load do not slow you' : 'Keeps Dexterity bonus when flat-footed';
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

function firstBlocked(catalog: Catalog, conditions: Prerequisite[], context: Context) {
  return firstPrerequisite(catalog, conditions, {
    raceId: context.race?.id, classId: context.characterClass?.id, abilities: context.scores, ...context.rules,
  });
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

function slotDefinitions(catalog: Catalog, picks: Picks, context: Context) {
  return catalog.choiceGrants.flatMap((grant): SlotDefinition[] => {
    if (grant.trigger) return [];
    if (foreignOwner(grant.owner, context) && !Object.keys(picks).some((id) => (id === grant.id || id.startsWith(`${grant.id}:`)) && picks[id].length)) {
      return [];
    }
    const owner = ownerName(catalog, grant.owner, context);
    let reason = grant.owner && conditionReason(catalog, grant.owner, context);
    if (grant.id === 'favored-benefit' && context.favoredAtStart === false && context.characterClass) {
      reason ??= 'The starting class is not a favored class.';
    }
    let allowance = grant.allowance.kind === 'fixed' ? grant.allowance.count : 0;
    if (grant.pool.kind === 'languages') {
      const intelligence = context.scores?.int.modifier;
      if (!context.race) reason ??= 'Choose a race to see its bonus languages.';
      else if (intelligence == null) reason ??= 'Enter Intelligence to determine your bonus languages.';
      else if (intelligence <= 0) reason ??= 'A positive final Intelligence modifier grants bonus languages.';
      else allowance = intelligence;
    }
    const count = grant.pool.kind === 'feats' ? allowance : 1;
    return Array.from({ length: count }, (_, index) => {
      const id = index ? `${grant.id}:${index + 1}` : grant.id;
      return {
        grant, id, name: count === 1 ? grant.name : `${grant.name} ${index + 1}`,
        owner: owner ?? (grant.pool.kind === 'languages' ? context.race?.name : undefined),
        allowance: reason ? 0 : grant.pool.kind === 'feats' ? 1 : allowance,
        reason, replaceable: grant.pool.kind !== 'languages' && (grant.pool.kind === 'feats' || allowance === 1),
        picks: getPicks(picks, id),
      };
    });
  });
}

function candidateOptions(catalog: Catalog, definition: SlotDefinition, context: Context): Option[] {
  const { grant } = definition;
  const pool = grant.pool;
  if (pool.kind === 'feats') {
    return catalog.feats.map((feat) => ({
      id: feat.id, name: feat.name, source: catalog.sourceByKind.feats[feat.id],
      detail: [
        feat.category === 'combat' ? 'Combat feat' : 'General feat',
        ...feat.effects.map((effect) => effectDescription(effect)), ...(feat.note ? [feat.note] : []),
      ],
      effects: feat.effects,
      blocked: pool.category === 'combat' && feat.category !== 'combat'
        ? 'This slot requires a combat feat.' : firstBlocked(catalog, feat.prerequisites, context),
    }));
  }
  if (pool.kind === 'languages') {
    return catalog.languages.map((language) => {
      const automatic = context.race?.languages.includes(language.id);
      const allowed = !language.secret && (context.race?.openBonusLanguages || context.race?.bonusLanguages.includes(language.id));
      return {
        ...language, source: catalog.sourceByKind.languages[language.id], effects: [], automatic,
        detail: [automatic ? `You already speak ${language.name}.` : `Learn to speak ${language.name}.`],
        blocked: automatic ? `Granted automatically by ${context.race?.name}.`
          : context.race && !allowed ? `${context.race.name} does not grant this as a bonus language.` : undefined,
      };
    });
  }
  return catalog.choiceOptions.filter((option) => option.groupId === grant.groupId
    && (!option.grantId || option.grantId === grant.id)).map((option) => ({
    id: option.id, name: option.name, source: option.source,
    effects: option.effects,
    detail: [...option.effects.filter(({ kind }) => !quietEffects.has(kind)).map((effect) => effectDescription(effect, 'skill' in effect
      ? catalog.skills.find(({ id }) => id === effect.skill)?.name : undefined)).filter((detail) => detail !== option.name), ...(option.note ? [option.note] : [])],
    blocked: firstBlocked(catalog, option.prerequisites, context),
  }));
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
      if (other) return `Already selected in ${other.name}.`;
    }
  }

  const candidates = candidateOptions(catalog, definition, context).sort((a, b) =>
    a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  const byId = new Map(candidates.map((option) => [option.id, option]));
  const selected: SelectedChoice[] = picks.map((optionId, index) => {
    const option = byId.get(optionId);
    const reason = !option ? 'This option is unavailable in the current catalog.'
      : option.automatic ? option.blocked
        : definition.reason ?? overageReason ?? option.blocked ?? duplicate(optionId);
    const target = `${field}:${index}`;
    if (reason) addIssue(target, reason);
    else if (option) effects.push(...option.effects.map((effect) => ({ effect, source: option.name })));
    return {
      id: optionId, name: option?.name ?? optionId, source: option?.source, detail: option?.detail ?? [],
      field: target, reason, effective: !reason, index,
    };
  });
  if (grant.required && picks.length < allowance) {
    const remaining = allowance - picks.length;
    const prompt = grant.pool.kind === 'feats' ? 'Choose a feat.'
      : grant.pool.kind === 'languages'
        ? `Choose ${remaining} more bonus ${remaining === 1 ? 'language' : 'languages'}.`
        : `Choose ${remaining === 1 ? 'an option' : `${remaining} more options`} for ${name}.`;
    addIssue(field, prompt);
  }
  const fullReason = !replaceable && allowance > 0 && picks.length >= allowance
    ? 'Clear a selection to free an allowance.' : undefined;
  const rule = grant.pool.kind === 'feats'
    ? grant.pool.category === 'combat' ? 'Combat feats only.' : 'General and combat feats are allowed.'
    : undefined;
  const slot: EvaluatedChoiceSlot = {
    id, name, owner, poolKind: grant.pool.kind, source: grant.source, field, used: picks.length, allowed: allowance,
    featCategory: grant.pool.kind === 'feats' ? grant.pool.category : undefined,
    replaceable, rule, reason: definition.reason ?? overageReason ?? fullReason, selected,
    options: candidates.map(({ id, name, source, detail, automatic, blocked }) => ({
      id, name, source, detail, automatic,
      reason: blocked ?? definition.reason ?? overageReason ?? duplicate(id)
        ?? (picks.includes(id) ? 'Already selected in this slot.' : fullReason),
    })),
  };
  return { groupId: grant.groupId, slot, issues, effects };
}

function unavailableSlot(catalog: Catalog, id: string, picks: string[]) {
  const groupId = catalog.choiceGroups.find(({ id }) => id === standardGroups.levelFeat)?.id ?? catalog.choiceGroups[0].id;
  const field = fieldId(id);
  const reason = 'This slot is unavailable in the current catalog.';
  const selected: SelectedChoice[] = picks.map((optionId, index) => {
    const option = [...catalog.feats, ...catalog.choiceOptions, ...catalog.languages].find(({ id }) => id === optionId);
    return {
      id: optionId, name: option?.name ?? optionId, source: option && catalog.sourceById[option.id],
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

export function makeChoiceEvaluator(catalog: Catalog, picks: Picks, identity: Identity) {
  const evaluate = (definition: SlotDefinition, context: Context, featSlots: SlotDefinition[] = []) =>
    evaluateSlot(catalog, definition, context, featSlots);
  const adjustments = slotDefinitions(catalog, picks, identity)
    .filter(({ grant }) => grant.pool.kind === 'ability-adjustments')
    .map((slot) => evaluate(slot, identity));

  return {
    adjustments: adjustments.flatMap(({ effects }) => effects.map(({ effect }) => effect)),
    finish(scores: FinalScores, rules?: RuleContext) {
      const feats = new Set(rules?.feats);
      const proficiencies = new Set(rules?.proficiencies);
      const context = { ...identity, scores, rules: { ...rules, feats, proficiencies } };
      const definitions = slotDefinitions(catalog, picks, context);
      const featSlots = definitions.filter(({ grant, allowance }) => grant.pool.kind === 'feats' && allowance > 0);
      for (let changed = true; changed;) {
        changed = false;
        for (const slot of featSlots) {
          const candidate = slot.picks.length === 1 ? catalog.feats.find(({ id }) => id === slot.picks[0]) : undefined;
          if (!candidate || feats.has(candidate.id) || (slot.grant.pool.kind === 'feats' && slot.grant.pool.category === 'combat' && candidate.category !== 'combat')
            || featSlots.some((other) => other !== slot && other.picks.includes(candidate.id))
            || firstBlocked(catalog, candidate.prerequisites, context)) continue;
          if (candidate.parameter) feats.add(candidate.parameter.baseId);
          for (const effect of candidate.effects) if (effect.kind === 'proficiency') proficiencies.add(effect.id);
          feats.add(candidate.id);
          changed = true;
        }
      }
      const knownSlots = new Set(definitions.map(({ id }) => id));
      const slots = [
        ...adjustments,
        ...definitions.filter(({ grant }) => grant.pool.kind !== 'ability-adjustments').map((slot) => evaluate(slot, context, featSlots)),
        ...Object.entries(picks)
          .filter(([id, entries]) => entries.length && !knownSlots.has(id))
          .map(([id, entries]) => unavailableSlot(catalog, id, entries)),
      ];
      const automatic = grantedChoices(catalog, identity.race);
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
      const languageIds = new Set(languageSlots.map(({ id }) => id));
      const languageChoices = slots.filter(({ slot }) => languageIds.has(slot.id))
        .flatMap(({ slot }) => slot.selected.filter(({ effective }) => effective).map(({ id }) => id));
      return {
        choiceGroups, issues: slots.flatMap(({ issues }) => issues),
        effects: slots.flatMap(({ effects }) => effects).filter(({ effect }) => effect.kind !== 'ability-adjustment'),
        languages: {
          automatic: identity.race?.languages ?? [],
          budget: identity.race && scores.int.modifier !== null ? languageSlots.reduce((sum, slot) => sum + slot.allowance, 0) : null,
          validChoices: languageChoices,
        },
      };
    },
  };
}

function grantedChoices(catalog: Catalog, race: Race | undefined): Record<string, GrantedChoice[]> {
  if (!race) return {};
  return {
    [standardGroups.languages]: race.languages.flatMap((id) => {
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
