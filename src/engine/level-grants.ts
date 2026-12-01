import { standardGroups, type Catalog, type CharacterClass, type ChoiceEffect, type ChoiceGrant, type Feat, type Prerequisite, type SubdomainChoice } from '../catalog/types';
import { domainPick, subdomainRagePowerPrefix } from './domains';
import type { CharacterChoices } from './character';
import { turnedOffMessage, turnedOffExpansionSpell } from '../catalog/character-catalog';
import { effectDescription, turnedOffName, type CharacterIssue, type EvaluatedChoiceGroup, type EvaluatedChoiceSlot } from './choices';
import type { ExtraAllowance } from './effects';
import { featSubject, firstPrerequisite, type RuleContext } from './prerequisites';

export interface LevelOption {
  id: string;
  name: string;
  source: string;
  detail: string[];
  effects: ChoiceEffect[];
  prerequisites: Prerequisite[];
  companion?: string;
  featId?: string;
  featSubject?: ReturnType<typeof featSubject>;
  restriction?: string;
  repeat?: boolean;
  subdomainOf?: string;
  subdomain?: SubdomainChoice;
}
export interface LevelGrant {
  id: string;
  name: string;
  groupId: string;
  source: string;
  count: number;
  optional?: boolean;
  allowRepeat?: boolean;
  prerequisites?: Prerequisite[];
  options: LevelOption[];
  /** Picks added by feats or items; already part of `count`. */
  extra?: ExtraAllowance;
}

function featToOption(catalog: Catalog, feat: Feat, ignorePrerequisites = false): LevelOption {
  return {
    id: feat.id, name: feat.name, source: catalog.sourceByKind.feats[feat.id], featId: feat.id,
    detail: [...(feat.note ? [feat.note] : []), ...feat.effects.map((effect) => effectDescription(effect, undefined, catalog))],
    effects: feat.effects, featSubject: featSubject(feat), prerequisites: ignorePrerequisites ? [] : feat.prerequisites,
    repeat: feat.repeatable,
  };
}

const featOption = (catalog: Catalog, id: string, ignorePrerequisites = false) =>
  catalog.feats.filter((feat) => feat.id === id || feat.parameter?.baseId === id)
    .map((feat) => featToOption(catalog, feat, ignorePrerequisites));

export function featPool(catalog: Catalog, category: 'general' | 'combat') {
  return catalog.feats.filter((feat) => category === 'general' || feat.category === 'combat')
    .map((feat) => featToOption(catalog, feat));
}

const magusBonusFeats = new Set([
  'brew-potion', 'craft-magic-arms-and-armor', 'craft-rod', 'craft-staff', 'craft-wand', 'craft-wondrous-item',
  'forge-ring', 'scribe-scroll', 'create-reliquary-arms-and-shields', 'create-sanguine-elixir',
  'burning-spell', 'concussive-spell', 'echoing-spell', 'flaring-spell', 'rime-spell', 'thanatopic-spell',
  'threnodic-spell', 'toppling-spell',
]);

function classRestriction(catalog: Catalog, choices: CharacterChoices, optionId: string, context: RuleContext) {
  const deity = catalog.deities.find(({ id }) => id === choices.deityId);
  if (optionId.startsWith('cleric-channel-')) {
    const alignment = `${choices.alignment} ${deity?.alignment ?? ''}`;
    if (alignment.includes('Good') && optionId !== 'cleric-channel-positive') return 'Good clerics and clerics of good deities channel positive energy.';
    if (alignment.includes('Evil') && optionId !== 'cleric-channel-negative') return 'Evil clerics and clerics of evil deities channel negative energy.';
  }
  if (optionId.startsWith('wizard-opposition-') && context.features?.has(optionId.replace('opposition', 'school'))) {
    return 'Choose an opposition school different from your specialization.';
  }
  if (optionId === 'magus-arcana-broad-study' && !catalog.classes.some(({ id, progression }) =>
    !['magus', 'alchemist'].includes(id) && progression?.casting && context.classLevels?.has(id))) {
    return 'Requires levels in another enabled spellcasting class.';
  }
}

export function configuredOptions(catalog: Catalog, grant: ChoiceGrant): LevelOption[] {
  if (grant.id === 'gunslinger-bonus') return catalog.feats.filter(({ category, grit }) => category === 'combat' || grit)
    .map((feat) => featToOption(catalog, feat));
  if (grant.pool.kind === 'feats') return featPool(catalog, grant.pool.category);
  return catalog.choiceOptions.filter((option) => option.groupId === grant.groupId && (!option.grantId || option.grantId === grant.id))
    .filter(({ id }) => grant.id !== 'gunslinger-training' || catalog.items.some((item) => item.id === id.slice('gunslinger-training-'.length)
      && item.type === 'weapon' && item.firearm))
    .flatMap((option) => {
      const scorpionUpdate = option.companion === 'greensting-scorpion' || option.id === 'witch-familiar-greensting-scorpion'
        ? catalog.features.find(({ id }) => id === 'witch-greensting-scorpion-initiative') : undefined;
      const patronSpells = (catalog.spellGrants.witch[option.id] ?? []).flatMap(({ spell, level, at, note }) => {
        const named = catalog.spells.find(({ id }) => id === spell);
        return named ? [`Witch ${at} · Level ${level} · ${named.name}${note ? ` · ${note}` : ''}`] : [];
      });
      const base: LevelOption = {
        id: option.id, name: option.name, source: option.source,
        detail: [...(option.note ? [option.note] : []), ...patronSpells],
        effects: option.effects.filter((effect) => effect.kind !== 'grant-feat' && !scorpionUpdate),
        prerequisites: option.prerequisites, companion: option.companion,
        subdomainOf: option.subdomainOf,
        subdomain: option.subdomain,
        repeat: option.repeatable ?? (option.id === 'rogue-talent-skill-mastery' || option.id === 'gunslinger-exchange-extra-grit'),
      };
      const granted = option.effects.find((effect) => effect.kind === 'grant-feat');
      if (!granted || granted.kind !== 'grant-feat') return [base];
      return featOption(catalog, granted.id, grant.ignorePrerequisites).map((feat) => ({
        ...base, featId: feat.id, featSubject: feat.featSubject,
        id: feat.id === granted.id ? base.id : `${base.id}:${feat.id}`,
        name: feat.id === granted.id ? base.name : feat.name,
        detail: [...base.detail, ...feat.detail],
        effects: [...base.effects, ...feat.effects],
        prerequisites: [...base.prerequisites, ...feat.prerequisites],
      }));
    });
}

export function levelGrants(catalog: Catalog, characterClass: CharacterClass, classLevel: number, totalLevel: number,
  extra: ReadonlyMap<string, ExtraAllowance> = new Map(), priorFeatures?: ReadonlySet<string>): LevelGrant[] {
  const core = catalog.manifest.book ?? catalog.manifest.name;
  const result = catalog.choiceGrants.flatMap((grant): LevelGrant[] => {
    if (grant.id === 'witch-familiar' && ['wizard-bond-familiar', 'sorcerer-bond-familiar', 'magus-arcana-familiar']
      .some((id) => priorFeatures?.has(id))) return [];
    if ((grant.id === 'wizard-familiar' || grant.id === 'sorcerer-familiar') && priorFeatures?.has('witch-familiar-bond')) return [];
    const trigger = grant.trigger;
    if (!trigger || (grant.owner?.kind === 'class' && grant.owner.id !== characterClass.id)) return [];
    const subject = trigger.kind === 'class-level' ? characterClass.id : 'character';
    const level = trigger.kind === 'class-level' ? classLevel : totalLevel;
    if (!trigger.levels.includes(level) || (trigger.kind === 'class-level' && trigger.classId !== characterClass.id)) return [];
    const added = grant.pool.kind === 'options' ? extra.get(grant.id) : undefined;
    const prerequisites: Prerequisite[] = grant.id === 'wizard-familiar' || grant.id === 'sorcerer-familiar'
      ? [...grant.prerequisites ?? [], { kind: 'without-class-feature', ids: ['magus-arcana-familiar'] }]
      : grant.prerequisites ?? [];
    return [{
      id: `${grant.id}:${subject}:${level}`, groupId: grant.groupId, name: grant.name, source: grant.source,
      count: (grant.id === 'alchemist-discovery' && classLevel === 20 ? 1 : 0) + (grant.allowance.kind === 'fixed' ? grant.allowance.count : 0) + (added?.count ?? 0), extra: added,
      optional: !grant.required, prerequisites, allowRepeat: grant.allowRepeat,
      options: configuredOptions(catalog, grant),
    }];
  });
  if (totalLevel > 1 && totalLevel % 2 === 1) result.push({
    id: `level-feat:character:${totalLevel}`, groupId: standardGroups.levelFeat,
    name: `Level ${totalLevel} feat`, source: core, count: 1, options: featPool(catalog, 'general'),
  });
  if (totalLevel > 1 && classLevel === 1) {
    for (const effect of characterClass.effects) {
      if (effect.kind !== 'extra-feat') continue;
      result.push({
        id: `${effect.id}:${characterClass.id}:1`, groupId: standardGroups.classFeats,
        name: `${characterClass.name} bonus feat`, source: core, count: effect.count, options: featPool(catalog, effect.category),
      });
    }
  }
  if (characterClass.id === 'fighter' && classLevel % 2 === 0) result.push({
    id: `fighter-bonus:fighter:${classLevel}`, groupId: standardGroups.classFeats,
    name: 'Fighter bonus feat', source: core, count: 1, options: featPool(catalog, 'combat'),
  });
  if (characterClass.id === 'wizard' && classLevel % 5 === 0) result.push({
    id: `wizard-bonus:wizard:${classLevel}`, groupId: standardGroups.classFeats,
    name: 'Wizard bonus feat', source: core, count: 1,
    options: featPool(catalog, 'general').filter(({ id }) =>
      id === 'spell-mastery' || /^(brew-potion|craft-|forge-ring|scribe-scroll|empower-spell|enlarge-spell|extend-spell|heighten-spell|maximize-spell|quicken-spell|silent-spell|still-spell|widen-spell)/.test(id)),
  });
  if (characterClass.id === 'magus' && [5, 11, 17].includes(classLevel)) {
    const eligible = new Set(catalog.feats.filter(({ id, category, metamagic }) =>
      category === 'combat' || metamagic !== undefined || magusBonusFeats.has(id)).map(({ id }) => id));
    result.push({
      id: `magus-bonus:magus:${classLevel}`, groupId: standardGroups.classFeats,
      name: 'Magus bonus feat', source: catalog.sourceByKind.classes.magus, count: 1,
      options: featPool(catalog, 'general').filter(({ id }) => eligible.has(id)),
    });
  }
  return result;
}

export function evaluateGrants(catalog: Catalog, choices: CharacterChoices, grants: LevelGrant[],
  picks: Record<string, string[]>, seedContext: RuleContext, validateProfile = true) {
  const features = new Set(seedContext.features);
  const feats = new Set(seedContext.feats);
  const selected = new Map<string, { grant: LevelGrant; option: LevelOption }>();
  const proficiencies = new Set(seedContext.proficiencies);
  const context = { ...seedContext, features, feats, proficiencies };
  const selections = grants.flatMap((grant) => (Object.hasOwn(picks, grant.id) ? picks[grant.id] : []).map((key, index) => ({
    grant, key, index, option: grant.options.find(({ id }) => id === key),
  })));
  const grantReason = (grant: LevelGrant) => firstPrerequisite(catalog, grant.prerequisites ?? [], context);
  const baseDomains = new Set(grants.flatMap(({ options }) => options.flatMap(({ subdomainOf }) => subdomainOf ? [subdomainOf] : [])));
  const previousDomains = [...seedContext.features ?? []].flatMap((id) => domainPick(id) ?? []);
  const subdomainKeys = new Set(catalog.choiceOptions.flatMap(({ subdomain }) => subdomain ? [subdomain.spellKey] : []));
  function domainConflict(grant: LevelGrant, option: LevelOption) {
    const domain = option.subdomainOf ?? option.id;
    if (grant.count === 1 || !baseDomains.has(domain)) return;
    for (const pick of selected.values()) {
      if (pick.grant !== grant || pick.option.id === option.id) continue;
      if ((pick.option.subdomainOf ?? pick.option.id) === domain) {
        return `Already covered by ${pick.option.name}.`;
      }
      if (option.subdomain && pick.option.subdomain) {
        if (option.subdomain.subdomainId === pick.option.subdomain.subdomainId) return `Already selected as ${pick.option.name}.`;
        if (!context.deityId) return 'A deity-less character can select one subdomain.';
      }
    }
  }
  function sharedDomainConflict(grant: LevelGrant, option: LevelOption) {
    const domain = domainPick(option.id);
    if (!domain || domain.grant === 'druid-bond') return;
    const other = previousDomains.filter(({ grant: source }) => source !== domain.grant && source !== 'druid-bond');
    if (!other.length || other.some(({ key }) => key === domain.key)) return;
    const current = grant.count === 1 ? []
      : [...selected.values()].filter((pick) => pick.grant === grant).map((pick) => domainPick(pick.option.id)?.key ?? '');
    if (!option.subdomain && !other.some(({ key }) => subdomainKeys.has(key)) && !current.some((key) => subdomainKeys.has(key))) return;
    if (current.some((key) => other.some((entry) => entry.key === key))) return;
    if (current.filter((key) => key !== domain.key).length < grant.count - 1) return;
    return 'Choose a shared domain or subdomain for Cleric and Inquisitor.';
  }
  // A mount can be replaced once the rider reaches the option's minimum class level.
  const mountLevels = new Map(context.classLevels);
  if (grants.some(({ options }) => options.some(({ companion }) => companion))) {
    const recorded = new Map<string, number>();
    if (choices.classId) recorded.set(choices.classId, 1);
    for (const { classId } of choices.advancement) recorded.set(classId, (recorded.get(classId) ?? 0) + 1);
    for (const [classId, level] of recorded) mountLevels.set(classId, Math.max(level, mountLevels.get(classId) ?? 0));
  }
  function optionReason(grant: LevelGrant, option: LevelOption) {
    return grantReason(grant)
      ?? (validateProfile || option.id === 'magus-arcana-broad-study' ? classRestriction(catalog, choices, option.id, context) : undefined)
      ?? option.restriction
      ?? domainConflict(grant, option)
      ?? sharedDomainConflict(grant, option)
      ?? (option.id.startsWith('barbarian-rage-power-') && features.has(subdomainRagePowerPrefix + option.id)
        ? 'Already selected as a Rage subdomain power.' : undefined)
      ?? (option.featId === 'extra-grit' && feats.has('extra-grit') && !features.has('gunslinger-grit')
        ? 'Only a Gunslinger can take Extra Grit more than once.' : undefined)
      ?? firstPrerequisite(catalog, option.prerequisites, option.companion ? { ...context, classLevels: mountLevels } : context, option.featSubject);
  }
  function discoveryOrderReason(grant: LevelGrant, option: LevelOption, index: number) {
    if (!option.id.startsWith('alchemist-discovery-') && !option.id.startsWith('alchemist-grand-discovery-')) return undefined;
    const before = new Set(seedContext.features);
    for (const entry of selections) {
      if (entry.grant === grant && entry.index === index) break;
      if (selected.has(`${entry.grant.id}:${entry.index}`)) before.add(entry.key);
    }
    return firstPrerequisite(catalog, option.prerequisites.filter((rule) => rule.kind === 'class-feature'
      && rule.id.startsWith('alchemist-discovery-')), { ...context, features: before });
  }
  for (let progress = true; progress;) {
    progress = false;
    for (const { grant, key, index, option } of selections) {
      const id = `${grant.id}:${index}`;
      if (selected.has(id) || !option || index >= grant.count || optionReason(grant, option) || discoveryOrderReason(grant, option, index)) continue;
      if (!option.repeat && ((!grant.allowRepeat && features.has(key)) || (option.featId && feats.has(option.featId)))) continue;
      if (selections.some((entry) => entry.grant === grant && entry.index < index && entry.key === key)) continue;
      selected.set(id, { grant, option });
      features.add(key);
      for (const effect of option.effects) if (effect.kind === 'proficiency') proficiencies.add(effect.id);
      for (const effect of option.effects) if (effect.kind === 'rule-feature') features.add(effect.id);
      if (key.startsWith('wizard-school-') && key !== 'wizard-school-universalist') features.add('wizard-specialist');
      if (option.featId) {
        feats.add(option.featId);
        const feat = catalog.feats.find((feat) => feat.id === option.featId);
        if (feat?.parameter) feats.add(feat.parameter.baseId);
      }
      progress = true;
    }
  }

  const issues: CharacterIssue[] = [];
  const groups = new Map<string, EvaluatedChoiceGroup>();
  const known = new Set(grants.map(({ id }) => id));
  for (const grant of grants) {
    const field = `choice:${grant.id}`;
    const group = groups.get(grant.groupId) ?? {
      id: grant.groupId, name: catalog.choiceGroups.find(({ id }) => id === grant.groupId)?.name ?? grant.name,
      slots: [], granted: [], used: 0, allowed: 0,
    };
    const addIssue = (field: string, message: string) => issues.push({ field, message, groupId: grant.groupId });
    const blocked = grantReason(grant);
    const values = selections.filter((entry) => entry.grant === grant);
    const active = !blocked;
    if (active && !grant.optional && values.length < grant.count) addIssue(field, `Choose ${grant.count - values.length} for ${grant.name}.`);
    const overage = active && values.length > grant.count ? `Clear ${values.length - grant.count} to bring this choice within its allowance.` : undefined;
    if (overage) addIssue(field, overage);
    const slot: EvaluatedChoiceSlot = {
      id: grant.id, name: grant.name, field, source: grant.source, poolKind: 'options', reason: blocked ?? overage, extra: grant.extra,
      used: values.length, allowed: active ? grant.count : 0, replaceable: active && grant.count === 1,
      selected: values.map(({ key, index, option }) => {
        const target = `${field}:${index}`;
        const effective = selected.has(`${grant.id}:${index}`);
        const spellClass = grant.id.startsWith('spells:') ? grant.id.split(':')[1] : undefined;
        const spellHexId = grant.id.startsWith('witch-spell-hex:') ? key.slice('witch-spell-hex-'.length) : undefined;
        const disabledSpell = !option && (spellClass || spellHexId)
          ? turnedOffExpansionSpell(catalog, spellHexId ?? key, undefined, spellClass ?? 'witch') : undefined;
        const reason = effective ? undefined
          : !option ? disabledSpell?.message ?? turnedOffMessage(catalog, ['feats', 'choice-options'], key) ?? 'This option is unavailable. Enable its source or clear the selection.'
            : discoveryOrderReason(grant, option, index) ?? optionReason(grant, option) ?? (index >= grant.count ? overage ?? 'This grant has no remaining choices.' : 'This choice is already selected.');
        if (reason) addIssue(target, reason);
        return { id: key, name: option?.name ?? disabledSpell?.name ?? turnedOffName(catalog, key) ?? key, field: target, detail: option?.detail ?? [], effective, index, reason, source: option?.source };
      }),
      options: grant.options.map((option) => ({
        ...option,
        reason: optionReason(grant, option)
          ?? (values.some(({ key }) => key === option.id) || (!grant.allowRepeat && !option.repeat && features.has(option.id))
            || (!option.repeat && option.featId && feats.has(option.featId)) ? 'Already selected.' : undefined),
      })),
    };
    if (!active && !values.length) continue;
    group.slots.push(slot);
    group.used += slot.used;
    group.allowed += slot.allowed;
    groups.set(grant.groupId, group);
  }
  for (const [id, values] of Object.entries(picks)) {
    if (!known.has(id) && values.length) issues.push({ field: `choice:${id}`, message: turnedOffMessage(catalog, ['choice-grants'], id.split(':')[0]) ?? 'This grant is unavailable. Enable its source or clear the selection.' });
  }
  return { groups: [...groups.values()], selected: [...selected.values()], features, feats, issues };
}
