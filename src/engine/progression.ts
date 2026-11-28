import { type AbilityId, type Catalog, type CharacterClass } from '../catalog/types';
import type { AdvancementEntry, CharacterChoices } from './character';
import type { CharacterIssue, EvaluatedChoiceGroup } from './choices';
import { extraAllowance, ownedEffects, sameAllowance, type OwnedEffect } from './effects';
import { activeFeatures, evaluateSheet, type SheetInput, type SourcedEffect } from './features';
import { emptySession } from './character';
import { hasSessionEffects, sessionEffects } from './session';
import { evaluateGrants, featPool, levelGrants, type LevelGrant } from './level-grants';
import { classEligibility, featSubject, firstPrerequisite, ruleId, type RuleContext } from './prerequisites';
import { alternateTraits } from './racial-traits';
import { favoredEffects, favoredOptions, favoredViews } from './favored';
import { alignedCasters, opposedSpellReason } from './spell-preparation';
import { classCasting, spellChoices, spellReplacement } from './spell-progression';

export const levelCap = 20;
const abilities = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const;
const saves = ['fort', 'ref', 'will'] as const;
type AbilityScores = Record<AbilityId, { base: number | null; adjustment: number; score: number | null; modifier: number | null }>;

interface OwnedFeat {
  id: string;
  grantId: string;
  totalLevel: number;
  classLevel: number;
  bypass?: boolean;
}
export interface StartingState {
  abilities: AbilityScores;
  effects: SourcedEffect[];
  skillRanks: Record<string, number>;
  featSlots: { id: string; grantId: string }[];
  traitIds: string[];
}

function startingClass(catalog: Catalog, choices: CharacterChoices) {
  return catalog.classes.find(({ id }) => id === choices.classId);
}

export function baseProgression(entry: CharacterClass, level: number) {
  if (level < 1) return { bab: 0, fort: 0, ref: 0, will: 0 };
  if (!entry.progression) return { bab: entry.bab, fort: entry.fort, ref: entry.ref, will: entry.will };
  const { bab, goodSaves } = entry.progression;
  const attack = bab === 'fast' ? level : bab === 'medium' ? Math.floor(level * 3 / 4) : Math.floor(level / 2);
  const save = (id: typeof saves[number]) => goodSaves.includes(id) ? 2 + Math.floor(level / 2) : Math.floor(level / 3);
  return { bab: attack, fort: save('fort'), ref: save('ref'), will: save('will') };
}

export function hitPointsGained(result: number, constitution: number) {
  return Math.max(1, result + constitution);
}
export function rollHitDie(hitDie: number) {
  if (![6, 8, 10, 12].includes(hitDie)) throw new RangeError('Unsupported Hit Die.');
  const random = new Uint32Array(1);
  const limit = Math.floor(0x1_0000_0000 / hitDie) * hitDie;
  do { crypto.getRandomValues(random); } while (random[0] >= limit);
  return random[0] % hitDie + 1;
}

function rawClasses(choices: CharacterChoices) {
  const result = new Map<string, number>();
  for (const id of [choices.classId, ...choices.advancement.map(({ classId }) => classId)]) {
    if (id) result.set(id, (result.get(id) ?? 0) + 1);
  }
  return result;
}

function classFeatures(catalog: Catalog, classes: ReadonlyMap<string, number>, picked: ReadonlySet<string>) {
  const features = new Set(picked);
  for (const [id, level] of classes) {
    const entry = catalog.classes.find((candidate) => candidate.id === id);
    for (const row of entry?.progression?.levels.slice(0, level) ?? []) {
      for (const featureId of row.featureIds ?? []) {
        features.add(featureId);
        features.add(featureId.replace(new RegExp(`-${id}$`), ''));
      }
      for (const feature of row.features) features.add(ruleId(feature.split(/\s+\d/)[0]));
    }
  }
  return features;
}

function baseTotals(catalog: Catalog, classes: ReadonlyMap<string, number>) {
  const totals = { bab: 0, fort: 0, ref: 0, will: 0 };
  for (const [id, level] of classes) {
    const entry = catalog.classes.find((candidate) => candidate.id === id);
    if (!entry) continue;
    const base = baseProgression(entry, level);
    totals.bab += base.bab;
    for (const save of saves) totals[save] += base[save];
  }
  return totals;
}

function maxCasterLevel(catalog: Catalog, classes: ReadonlyMap<string, number>) {
  let highest = 0;
  for (const [id, level] of classes) {
    const casting = catalog.classes.find((candidate) => candidate.id === id)?.progression?.casting;
    if (casting && level >= casting.firstLevel) highest = Math.max(highest, level - casting.casterLevelOffset);
  }
  return highest;
}

export function startingRuleContext(catalog: Catalog, choices: CharacterChoices, scores: AbilityScores, featIds: string[] = []) {
  const classes = new Map(choices.classId ? [[choices.classId, 1]] : []);
  return makeRuleContext(catalog, choices, classes, scores, choices.skillRanks, new Set(), featIds);
}

function makeRuleContext(catalog: Catalog, choices: CharacterChoices, classes: Map<string, number>,
  scores: AbilityScores, ranks: Record<string, number>, selected: ReadonlySet<string>, featIds: string[]): RuleContext {
  const features = classFeatures(catalog, classes, selected);
  const level = [...classes.values()].reduce((sum, value) => sum + value, 0);
  const feats = new Set<string>();
  const addFeat = (id: string) => {
    feats.add(id);
    const parameter = catalog.feats.find((entry) => entry.id === id)?.parameter;
    if (parameter) feats.add(parameter.baseId);
  };
  for (const id of featIds) addFeat(id);
  const replaced = new Set(alternateTraits(catalog, choices.raceId, choices.picks).replaced.keys());
  const activation = () => activeFeatures(catalog, { raceId: choices.raceId, classLevels: classes, totalLevel: level, selected, feats, replaced });
  const ownedNow = (active: ReturnType<typeof activation>) => ownedEffects(catalog, {
    activeFeatures: active, selectedOptionIds: selected, featIds: feats, inventory: choices.inventory,
  });
  // Granted feats can unlock feat-sourced features, which can grant more feats. Feats and items grant feats too.
  let active = activation();
  let owned = ownedNow(active);
  for (let size = -1; size !== feats.size;) {
    size = feats.size;
    active = activation();
    owned = ownedNow(active);
    for (const { effect } of owned) if (effect.kind === 'grant-feat') addFeat(effect.id);
  }
  const proficiencies = new Set(catalog.classes.filter(({ id }) => classes.has(id)).flatMap(({ proficiencies }) => proficiencies ?? []));
  for (const { feature } of active) if (feature.source.kind === 'race') features.add(feature.id);
  for (const { effect } of owned) {
    if (effect.kind === 'rule-feature') features.add(effect.id);
    if (effect.kind === 'proficiency') proficiencies.add(effect.id);
  }
  const deity = catalog.deities.find(({ id }) => id === choices.deityId);
  // Stays in code: the favored weapon comes from the chosen deity, not from catalog features.
  if ((classes.has('cleric') || classes.has('inquisitor')) && deity?.favoredWeapon) proficiencies.add(deity.favoredWeapon);
  return {
    raceId: choices.raceId, classId: choices.classId, classLevels: classes, abilities: scores,
    level, skillRanks: ranks,
    bab: baseTotals(catalog, classes).bab, casterLevel: maxCasterLevel(catalog, classes),
    features, feats, proficiencies, owned,
    deityId: choices.deityId || undefined, alignment: choices.alignment || undefined,
  };
}

function spellLevelGrants(catalog: Catalog, choices: CharacterChoices, entry: CharacterClass, level: number,
  scores: AbilityScores, features: ReadonlySet<string>, learned: ReadonlySet<string>): LevelGrant[] {
  const casting = entry.progression?.casting;
  if (!casting) return [];
  const aligned = alignedCasters.includes(entry.id);
  const deity = aligned ? catalog.deities.find(({ id }) => id === choices.deityId) : undefined;
  const spellIndex = new Map(catalog.spells.map((spell) => [spell.id, spell]));
  const source = catalog.sourceByKind.classes[entry.id];
  return spellChoices(catalog, entry, level, scores[casting.ability].score, features, learned)
    .map((grant) => ({
      id: grant.id, name: grant.name, count: grant.count, optional: grant.optional, groupId: 'class-features', source,
      options: grant.spellIds.flatMap((id) => {
        const spell = spellIndex.get(id);
        return spell ? [{
          id, name: spell.name, source: catalog.sourceByKind.spells[id],
          ...(aligned ? { restriction: opposedSpellReason(spell, choices.alignment, deity?.alignment, deity?.name) } : {}),
          detail: [`Level ${spell.levels[entry.id]}`, spell.school, ...spell.descriptors], effects: [], prerequisites: [],
        }] : [];
      }),
    }));
}

// Stays in code: this generates extra choices (spells, talents, feats); it applies no mechanics.
function secondaryChoices(catalog: Catalog, entry: CharacterClass, classLevel: number,
  selected: ReturnType<typeof evaluateGrants>['selected'], scores: AbilityScores): LevelGrant[] {
  const granted = (id: string) => selected.some(({ option }) => option.id === id);
  const source = catalog.sourceByKind.classes[entry.id];
  const groupId = 'class-features';
  const result: LevelGrant[] = [];
  if (entry.id === 'rogue') {
    for (const [talent, spellLevel] of [['minor', 0], ['major', 1]] as const) {
      if (!granted(`rogue-talent-${talent}-magic`)) continue;
      result.push({
        id: `rogue-${talent}-magic:rogue:${classLevel}`,
        name: talent === 'minor' ? 'Minor Magic cantrip' : 'Major Magic spell',
        source, groupId, count: 1,
        options: catalog.spells.filter(({ levels }) => levels.wizard === spellLevel || levels.sorcerer === spellLevel)
          .map((spell) => ({
            id: `rogue-${talent}-magic-${spell.id}`, name: spell.name, source: catalog.sourceByKind.spells[spell.id],
            detail: [spell.school, ...spell.descriptors], effects: [], prerequisites: [],
          })),
      });
    }
    for (const [talent, category, name] of [
      ['combat-trick', 'combat', 'Combat Trick feat'], ['feat', 'general', 'Rogue talent feat'],
      ['weapon-training', 'combat', 'Weapon Training focus'],
    ] as const) {
      if (!granted(`rogue-talent-${talent}`)) continue;
      const options = featPool(catalog, category);
      result.push({
        id: `rogue-${talent}:rogue:${classLevel}`, name, source, groupId, count: 1,
        options: talent === 'weapon-training' ? options.filter(({ id }) => id.startsWith('weapon-focus-')) : options,
      });
    }
    if (granted('rogue-talent-skill-mastery')) result.push({
      id: `rogue-skill-mastery:rogue:${classLevel}`, name: 'Skill Mastery skills', source, groupId,
      count: Math.max(1, 3 + (scores.int.modifier ?? 0)),
      options: catalog.skills.map((skill) => ({
        id: `rogue-skill-mastery-${skill.id}`, name: skill.name, source: catalog.sourceByKind.skills[skill.id],
        detail: ['You can take 10 with this skill under pressure.'], effects: [], prerequisites: [],
      })),
    });
  }
  if (entry.id === 'fighter' && classLevel === 20) {
    result.push({
      id: 'fighter-weapon-mastery:fighter:20', name: 'Weapon mastery', source, groupId, count: 1,
      options: catalog.feats.filter(({ parameter }) => parameter?.baseId === 'weapon-focus' && !['ray', 'grapple'].includes(parameter.target))
        .map((feat) => ({
          id: `fighter-weapon-mastery-${feat.parameter!.target}`, name: feat.name.match(/\((.*)\)/)?.[1] ?? feat.parameter!.target,
          source, detail: ['Critical threats with this weapon automatically confirm and its critical multiplier increases by one.'],
          effects: [], prerequisites: [],
        })),
    });
  }
  return result;
}

function startingLevelPicks(choices: CharacterChoices, dynamic: boolean) {
  return Object.fromEntries(Object.entries(choices.picks).filter(([id]) =>
    (/^[a-z][a-z0-9-]*:(?:[a-z][a-z0-9-]*:)+\d+(?::[a-z0-9-]+)?$/.test(id) || id.startsWith('spells:')) === dynamic,
  ));
}
export const oldLevelPicks = (choices: CharacterChoices) => startingLevelPicks(choices, false);

function evaluateNewGrants(catalog: Catalog, choices: CharacterChoices, entry: CharacterClass, classLevel: number,
  totalLevel: number, context: RuleContext, picks: Record<string, string[]>, learned: ReadonlySet<string>, scores: AbilityScores,
  validateProfile = true, applied: ReadonlySet<string> = new Set()) {
  const featurePicks = Object.fromEntries(Object.entries(picks).filter(([id]) => !id.startsWith('spells:')));
  // Extra choices apply to the first instance of a grant only. Picked feats can add more, so repeat until stable.
  const pending = (owned: readonly OwnedEffect[]) => new Map([...extraAllowance(owned)].filter(([id]) => !applied.has(id)));
  let extra = pending(context.owned ?? []);
  for (let pass = 0; ; pass++) {
    const grants = levelGrants(catalog, entry, classLevel, totalLevel, extra);
    const features = evaluateGrants(catalog, choices, grants, featurePicks, context, validateProfile);
    const spells = spellLevelGrants(catalog, choices, entry, classLevel, scores, features.features, learned);
    const secondary = secondaryChoices(catalog, entry, classLevel, features.selected, scores);
    const result = evaluateGrants(catalog, choices, [...grants, ...spells, ...secondary], picks, context, validateProfile);
    const fromPicks = result.selected.flatMap(({ option }) => option.featId
      ? option.effects.map((effect): OwnedEffect => ({ effect, source: option.name, origin: 'feat' })) : []);
    const next = pending([...(context.owned ?? []), ...fromPicks]);
    if (pass >= 2 || sameAllowance(extra, next)) {
      return { ...result, extraApplied: grants.flatMap(({ id, extra: added }) => added ? [id.split(':')[0]] : []) };
    }
    extra = next;
  }
}

/** `outside` carries effects from later levels, which can add choices to the starting grants. */
export function startingLevelGrants(catalog: Catalog, choices: CharacterChoices, starting: StartingState,
  outside: readonly OwnedEffect[] = []) {
  const entry = startingClass(catalog, choices);
  const seed = startingRuleContext(catalog, choices, starting.abilities, starting.featSlots.map(({ id }) => id));
  const context = outside.length ? { ...seed, owned: [...(seed.owned ?? []), ...outside] } : seed;
  return entry ? evaluateNewGrants(catalog, choices, entry, 1, 1, context, startingLevelPicks(choices, true), new Set(), starting.abilities, !choices.advancement.length)
    : { ...evaluateGrants(catalog, choices, [], startingLevelPicks(choices, true), context), extraApplied: [] as string[] };
}

export function favoredClasses(choices: CharacterChoices) {
  // An empty list means the starting class is the favored class (PF1: chosen at 1st level, fixed).
  return choices.favoredClassIds.length ? choices.favoredClassIds : choices.classId ? [choices.classId] : [];
}

interface ProgressState {
  scores: AbilityScores;
  ranks: Record<string, number>;
  effects: SourcedEffect[];
  classes: Map<string, number>;
  purchasedFeats: OwnedFeat[];
  selected: Set<string>;
  learned: Map<string, Set<string>>;
  issues: CharacterIssue[];
  /** Grants whose extra choices an earlier level already used. */
  extraApplied: Set<string>;
}
function detachedState(initial: ProgressState): ProgressState {
  return {
    scores: { ...initial.scores },
    ranks: { ...initial.ranks },
    effects: [...initial.effects],
    classes: new Map(initial.classes),
    purchasedFeats: [...initial.purchasedFeats],
    selected: new Set(initial.selected),
    learned: new Map([...initial.learned.entries()].map(([id, spells]) => [id, new Set(spells)])),
    issues: [...initial.issues],
    extraApplied: new Set(initial.extraApplied),
  };
}

function startingState(catalog: Catalog, choices: CharacterChoices, starting: StartingState,
  grants: ReturnType<typeof startingLevelGrants>) {
  const selected = new Set(starting.traitIds);
  const learned = new Set<string>();
  const purchasedFeats = starting.featSlots.map(({ id, grantId }) => ({ id, grantId, totalLevel: 1, classLevel: 1 }));
  const effects = [...starting.effects];
  for (const id of alternateTraits(catalog, choices.raceId, choices.picks).optionIds) selected.add(id);
  for (const { grant, option } of grants.selected) {
    if (grant.id.startsWith('spells:')) learned.add(option.id);
    else selected.add(option.id);
    if (option.featId) purchasedFeats.push({ id: option.featId, grantId: grant.id, totalLevel: 1, classLevel: 1 });
    effects.push(...option.effects.map((effect): SourcedEffect => option.featId
      ? { effect, source: option.name } : { effect, source: option.name, classId: choices.classId || undefined, pickLevel: 1 }));
  }
  // Stays in code: wizard-specialist marks a spellcasting rule, not a sheet effect.
  if (grants.features.has('wizard-specialist')) selected.add('wizard-specialist');
  return {
    scores: starting.abilities, ranks: starting.skillRanks, effects, purchasedFeats, selected,
    classes: new Map(choices.classId ? [[choices.classId, 1]] : []),
    learned: new Map([[choices.classId, learned]]), issues: [], extraApplied: new Set(grants.extraApplied),
  } satisfies ProgressState;
}

function futureRankBudget(catalog: Catalog, choices: CharacterChoices, state: ProgressState, history: AdvancementEntry[],
  owned: readonly OwnedEffect[]) {
  const modifier = state.scores.int.modifier;
  if (modifier === null) return null;
  const classRanks = [...state.classes.entries()].reduce((sum, [id, level]) => {
    const entry = catalog.classes.find((candidate) => candidate.id === id);
    return entry ? sum + level * Math.max(1, entry.skillRanks + modifier) : sum;
  }, 0);
  if (!startingClass(catalog, choices)) return null;
  const levels = history.length + 1;
  // A feat's effects arrive through the pick and through the owned list; each effect counts once.
  const additional = [...new Set([...state.effects.map(({ effect }) => effect), ...owned.map(({ effect }) => effect)])]
    .reduce((sum, effect) => effect.kind === 'skill-ranks' ? sum + effect.value * (effect.perLevel ? levels : 1) : sum, 0);
  const favored = favoredClasses(choices);
  const rewards = history.filter(({ classId, favoredBenefit }) => favoredBenefit === 'skill' && favored.includes(classId)).length;
  return classRanks + additional + rewards;
}

function updateAbility(state: ProgressState, ability: AbilityId) {
  const previous = state.scores[ability];
  if (previous.score === null) return;
  const score = previous.score + 1;
  state.scores[ability] = { ...previous, adjustment: previous.adjustment + 1, score, modifier: Math.floor((score - 10) / 2) };
}

function featReplacementId(entry: CharacterClass, level: number) {
  return entry.id === 'fighter' && level % 4 === 0 ? `fighter-replacement:fighter:${level}` : '';
}
function spellReplacementId(entry: CharacterClass, level: number) {
  return `spell-replacement:${entry.id}:${level}`;
}
function replacementOptions(catalog: Catalog, entry: CharacterClass, level: number,
  state: ProgressState, context: RuleContext, previousId: string) {
  const casting = entry.progression?.casting;
  const learned = state.learned.get(entry.id) ?? new Set<string>();
  if (!casting) return [];
  const deity = alignedCasters.includes(entry.id) ? catalog.deities.find(({ id }) => id === context.deityId) : undefined;
  const alignment = alignedCasters.includes(entry.id) ? { alignment: context.alignment, deityAlignment: deity?.alignment } : undefined;
  return spellReplacement(catalog, entry, level, state.scores[casting.ability].score, context.features ?? new Set(), learned, previousId, alignment);
}

function addFeatureChoices(state: ProgressState, entry: CharacterClass, totalLevel: number, classLevel: number,
  evaluated: ReturnType<typeof evaluateGrants>) {
  const learned = state.learned.get(entry.id) ?? new Set<string>();
  state.learned.set(entry.id, learned);
  for (const { option, grant } of evaluated.selected) {
    if (grant.id.startsWith('spells:')) learned.add(option.id);
    else state.selected.add(option.id);
    if (option.featId) state.purchasedFeats.push({
      id: option.featId, grantId: grant.id, totalLevel, classLevel,
    });
    state.effects.push(...option.effects.map((effect): SourcedEffect => option.featId
      ? { effect, source: option.name } : { effect, source: option.name, classId: entry.id, pickLevel: classLevel }));
  }
  if (evaluated.features.has('wizard-specialist')) state.selected.add('wizard-specialist');
}

function applyEntry(catalog: Catalog, choices: CharacterChoices, previous: ProgressState,
  prior: AdvancementEntry[], draft: AdvancementEntry, validateAlignment: boolean) {
  const totalLevel = prior.length + 2;
  const entry = catalog.classes.find(({ id }) => id === draft.classId);
  const issues: CharacterIssue[] = [];
  const next = detachedState(previous);
  const add = (field: string, message: string) => issues.push({ field, message });
  const classLevel = (next.classes.get(draft.classId) ?? 0) + 1;
  const abilityDue = totalLevel % 4 === 0;
  if (totalLevel > levelCap) add('class', 'The character level cap is 20.');
  if (!entry || classLevel > (entry.progression?.levels.length ?? 1)) {
    add('class', draft.classId && !entry ? `The saved class ${draft.classId} is unavailable. Enable its source to restore its rules.`
      : 'Choose a class with progression available for its next level.');
    return { next, issues, entry, classLevel, totalLevel, abilityDue, groups: [] as EvaluatedChoiceGroup[],
      favoredDue: false, hpGain: null, rankBudget: null, replacementChoices: [] as ReplacementChoice[] };
  }
  const alignmentIssue = classEligibility(catalog, entry, choices.alignment, choices.deityId, choices.divineConcept);
  const parent = entry.alternateOf && next.classes.has(entry.alternateOf)
    ? catalog.classes.find(({ id }) => id === entry.alternateOf) : undefined;
  const alternate = parent ? entry : catalog.classes.find(({ id, alternateOf }) => alternateOf === entry.id && next.classes.has(id));
  const classIssue = alternate
    ? { field: 'class', message: `A character can't have levels in both ${(parent ?? entry).name} and ${alternate.name}.` }
    : validateAlignment ? alignmentIssue : undefined;
  if (classIssue) {
    issues.push(classIssue);
    return { next, issues, entry, classLevel, totalLevel, abilityDue, groups: [] as EvaluatedChoiceGroup[],
      favoredDue: false, hpGain: null, rankBudget: null, replacementChoices: [] as ReplacementChoice[] };
  }
  next.classes.set(entry.id, classLevel);
  if (abilityDue && draft.abilityIncrease && abilities.includes(draft.abilityIncrease)) updateAbility(next, draft.abilityIncrease);
  else if (abilityDue || draft.abilityIncrease) add('ability-increase', abilityDue ? 'Choose one ability to increase.' : 'This level has no ability increase.');

  const favoredDue = favoredClasses(choices).includes(entry.id);
  const favoredChoice = draft.favoredBenefit === 'hp' || draft.favoredBenefit === 'skill'
    || favoredOptions(catalog, choices.raceId, entry.id).some(({ id }) => id === draft.favoredBenefit);
  if (favoredDue && !favoredChoice) add('favored-benefit', 'Choose a favored class benefit.');
  if (!favoredDue && draft.favoredBenefit) add('favored-benefit', 'The selected class is not a favored class.');
  const validDie = Number.isInteger(draft.hitDieResult) && draft.hitDieResult >= 1 && draft.hitDieResult <= entry.hitDie;
  if (!validDie) add('hit-die', `Enter a whole number from 1 to ${entry.hitDie}.`);
  const constitution = next.scores.con.modifier;
  const hpGain = validDie && constitution !== null ? hitPointsGained(draft.hitDieResult, constitution) : null;
  let spent = 0;
  for (const [key, count] of Object.entries(draft.skillRanks)) {
    const rank = Object.hasOwn(next.ranks, key) ? next.ranks[key] : 0;
    if (!catalog.skills.some(({ id }) => id === key) || !Number.isInteger(count) || count < 0 || rank + count > totalLevel) {
      add(`skill:${key}`, `Use a nonnegative purchase without exceeding ${totalLevel} ranks in this skill.`);
      continue;
    }
    if (count) next.ranks[key] = rank + count;
    spent += count;
  }
  const context = makeRuleContext(catalog, choices, next.classes, next.scores, next.ranks, next.selected,
    next.purchasedFeats.map(({ id }) => id));
  const evaluated = evaluateNewGrants(catalog, choices, entry, classLevel, totalLevel, context,
    draft.picks, next.learned.get(entry.id) ?? new Set(), next.scores, validateAlignment, previous.extraApplied);
  for (const id of evaluated.extraApplied) next.extraApplied.add(id);
  addFeatureChoices(next, entry, totalLevel, classLevel, evaluated);
  const totalRankBudget = futureRankBudget(catalog, choices, next, [...prior, draft], context.owned ?? []);
  const rankBudget = totalRankBudget === null ? null : totalRankBudget - Object.values(previous.ranks).reduce((sum, rank) => sum + rank, 0);
  if (rankBudget === null || spent !== rankBudget) {
    add('skills', rankBudget === null ? 'Resolve Intelligence before allocating ranks.'
      : spent < rankBudget ? `Assign ${rankBudget - spent} more skill ranks.` : `Remove ${spent - rankBudget} skill ranks.`);
  }
  issues.push(...evaluated.issues);

  const replacements: ReplacementChoice[] = [];
  const spellId = spellReplacementId(entry, classLevel);
  const fighterId = featReplacementId(entry, classLevel);
  const used = new Set<string>();
  for (const previousId of previous.learned.get(entry.id) ?? []) {
    const options = replacementOptions(catalog, entry, classLevel, next, context, previousId);
    if (options.length) replacements.push({ kind: 'spell', grantId: spellId, previousId, options });
  }
  if (fighterId) {
    for (const feat of previous.purchasedFeats.filter(({ grantId }) => grantId.startsWith('fighter-bonus'))) {
      const remaining = next.purchasedFeats.filter((option) => option !== feat);
      const nextContext = makeRuleContext(catalog, choices, next.classes, next.scores, next.ranks, next.selected, remaining.map(({ id }) => id));
      const options = featPool(catalog, 'combat').filter((option) => !nextContext.feats?.has(option.id)
        && option.id !== feat.id && !firstPrerequisite(catalog, option.prerequisites, nextContext, option.featSubject));
      if (options.length) replacements.push({ kind: 'feat', grantId: fighterId, previousId: feat.id, options: options.map(({ id }) => id) });
    }
  }
  for (const operation of draft.replacements) {
    const record = replacements.find(({ grantId, previousId }) => grantId === operation.grantId && previousId === operation.previousId);
    if (used.has(operation.grantId) || !record?.options.includes(operation.optionId)) {
      add('replacement', 'This replacement is unavailable for the selected level.');
      continue;
    }
    used.add(operation.grantId);
    if (record.kind === 'spell') {
      const learned = next.learned.get(entry.id)!;
      learned.delete(operation.previousId);
      learned.add(operation.optionId);
      continue;
    }
    const removed = next.purchasedFeats.find(({ id, grantId }) => id === operation.previousId && grantId.startsWith('fighter-bonus'))!;
    const oldFeat = catalog.feats.find(({ id }) => id === operation.previousId)!;
    const newFeat = catalog.feats.find(({ id }) => id === operation.optionId)!;
    const updated = next.purchasedFeats.filter((feat) => feat !== removed);
    updated.push({ ...removed, id: newFeat.id });
    const replaced = makeRuleContext(catalog, choices, next.classes, next.scores, next.ranks, next.selected, updated.map(({ id }) => id));
    const stranded = updated.find(({ id }) => {
      const other = catalog.feats.find((candidate) => candidate.id === id);
      return other?.prerequisites.some((rule) => rule.kind === 'feat'
        && (rule.id === oldFeat.id || rule.id === oldFeat.parameter?.baseId)
        && firstPrerequisite(catalog, [rule], replaced, featSubject(other)));
    });
    if (stranded) {
      add('replacement', `This would invalidate ${catalog.feats.find(({ id }) => id === stranded.id)?.name ?? stranded.id}.`);
      continue;
    }
    next.purchasedFeats = updated;
    next.effects = [
      ...next.effects.filter(({ effect }) => !oldFeat.effects.some((previous) => previous === effect)),
      ...newFeat.effects.map((effect): SourcedEffect => ({ effect, source: newFeat.name })),
    ];
  }
  return { next, issues, entry, classLevel, totalLevel, abilityDue, favoredDue, hpGain, rankBudget, groups: evaluated.groups, replacementChoices: replacements };
}

interface ReplacementChoice {
  kind: 'feat' | 'spell';
  grantId: string;
  previousId: string;
  options: string[];
}

export function characterProgression(catalog: Catalog, choices: CharacterChoices, starting: StartingState,
  grants: ReturnType<typeof startingLevelGrants>) {
  let state: ProgressState = startingState(catalog, choices, starting, grants);
  for (const [index, entry] of choices.advancement.entries()) {
    const evaluated = applyEntry(catalog, choices, state, choices.advancement.slice(0, index), entry, false);
    state = evaluated.next;
    state.issues.push(...evaluated.issues.map(({ field, message }) => ({
      field, message: `Level ${index + 2}: ${message}`, level: index + 2,
    })));
  }
  return { ...summarize(catalog, choices, state), state };
}

function summarize(catalog: Catalog, choices: CharacterChoices, state: ProgressState, combat = false) {
  const classes = rawClasses(choices);
  const basis = baseTotals(catalog, classes);
  const startingEntry = startingClass(catalog, choices);
  const totalLevel = 1 + choices.advancement.length;
  const context = makeRuleContext(catalog, choices, state.classes, state.scores, state.ranks, state.selected,
    state.purchasedFeats.map(({ id }) => id));
  const classBreakdown = [...classes.entries()].map(([id, level]) => ({
    id, name: catalog.classes.find((entry) => entry.id === id)?.name ?? id, level,
  }));
  const classSkills = new Set(catalog.classes.filter(({ id }) => classes.has(id)).flatMap(({ classSkills }) => classSkills));
  const classHistory = classBreakdown.flatMap(({ id, name, level }) => {
    const entry = catalog.classes.find((candidate) => candidate.id === id);
    if (!entry) return [];
    const casting = entry.progression?.casting;
    const detail = entry.progression?.levels[level - 1]?.details;
    const otherBab = basis.bab - baseProgression(entry, level).bab;
    // Stays in code: the flurry of blows adjustment moves to the combat screen later.
    const flurry = detail?.['Flurry of blows'];
    const adjustedFlurry = flurry?.split('/').map((value) => {
      const modifier = Number(value) + otherBab;
      return modifier >= 0 ? `+${modifier}` : String(modifier);
    }).join('/');
    return [{
      id, name, level, features: entry.progression?.levels.slice(0, level).map((row) => row.features) ?? [entry.features],
      detail: adjustedFlurry && detail ? { ...detail, 'Flurry of blows': adjustedFlurry } : detail,
      restriction: classEligibility(catalog, entry, choices.alignment, choices.deityId, choices.divineConcept)?.message,
      casting: casting && classCasting(catalog, entry, level, state.scores[casting.ability].score, context.features ?? new Set(),
        state.learned.get(entry.id) ?? new Set()),
    }];
  });
  const favored = favoredClasses(choices);
  const hitDice = startingEntry ? [startingEntry.hitDie, ...choices.advancement.flatMap((entry) => {
    const cls = catalog.classes.find(({ id }) => id === entry.classId);
    return cls && Number.isInteger(entry.hitDieResult) && entry.hitDieResult >= 1 && entry.hitDieResult <= cls.hitDie ? [entry.hitDieResult] : [];
  })] : [];
  const iterativeAttacks = startingEntry ? [basis.bab] : [];
  for (let attack = basis.bab - 5; attack > 0; attack -= 5) iterativeAttacks.push(attack);
  const session = choices.session ?? emptySession();
  state = { ...state, effects: [...state.effects, ...favoredEffects(catalog, choices)] };
  const sheetInput: SheetInput = {
    catalog, race: catalog.races.find(({ id }) => id === choices.raceId), classLevels: state.classes, totalLevel,
    selected: state.selected, feats: context.feats ?? new Set(), replaced: new Set(alternateTraits(catalog, choices.raceId, choices.picks).replaced.keys()), purchasedFeats: new Set(state.purchasedFeats.map(({ id }) => id)),
    scores: state.scores, activeStates: choices.activeStates ?? [], options: session.options, mounted: session.mounted !== undefined, sourcedEffects: [...state.effects, ...sessionEffects(catalog, session, { bab: basis.bab, acrobaticsRanks: state.ranks.acrobatics ?? 0, mountedArchery: Boolean(context.feats?.has('mounted-archery') || context.features?.has('mounted-archer')) })], base: basis,
    hasClass: Boolean(startingEntry), hitDice,
    favoredHp: choices.advancement.filter(({ classId, favoredBenefit }) => favoredBenefit === 'hp' && favored.includes(classId)).length,
    ranks: state.ranks, classSkills,
    classBab: (classId) => {
      const entry = catalog.classes.find(({ id }) => id === classId);
      return entry ? baseProgression(entry, state.classes.get(classId) ?? 0).bab : 0;
    },
    equipment: {
      inventory: choices.inventory, proficiencies: context.proficiencies ?? new Set(), iterativeAttacks,
      ...(combat ? { combat: { includeCarried: true, freeAmmo: choices.house?.freeAmmo === true } } : {}),
    },
  };
  const sheet = evaluateSheet(sheetInput);
  // Only a session with effects needs a second pass to show what the effects change.
  const baseline = hasSessionEffects(session)
    ? evaluateSheet({ ...sheetInput, options: undefined, mounted: false, sourcedEffects: state.effects })
    : sheet;
  // The Combat view compares against the character with no states and no table effects at all.
  const plain = combat && (hasSessionEffects(session) || (choices.activeStates ?? []).length)
    ? evaluateSheet({ ...sheetInput, activeStates: [], options: undefined, mounted: false, sourcedEffects: state.effects })
    : baseline === sheet || !combat ? sheet : baseline;
  const { stats, skills } = sheet;
  const selectedFeatures = [...state.selected].flatMap((id) => {
    const option = catalog.choiceOptions.find((option) => id === option.id || id.startsWith(option.id + ':'));
    if (option) return [{ id, name: option.name, note: option.note, source: option.source }];
    const magic = /^rogue-(minor|major)-magic-(.+)$/.exec(id);
    const spell = magic && catalog.spells.find(({ id }) => id === magic[2]);
    if (magic && spell) return [{
      id, name: spell.name, note: `${magic[1] === 'minor' ? 'Minor Magic' : 'Major Magic'} spell-like ability`,
      source: catalog.sourceByKind.spells[spell.id],
    }];
    const mastered = id.match(/^rogue-skill-mastery-(.+)$/)?.[1];
    const skill = mastered && catalog.skills.find(({ id }) => id === mastered);
    return skill ? [{ id, name: skill.name, note: 'Skill Mastery', source: catalog.sourceByKind.skills[skill.id] }] : [];
  });
  const feats = catalog.feats.filter(({ id }) => context.feats?.has(id));
  const classSkillBudget = futureRankBudget(catalog, choices, state, choices.advancement, context.owned ?? []);
  const automaticLanguages = [...new Set((context.owned ?? []).flatMap(({ effect }) => effect.kind === 'language' ? [effect.id] : []))];
  return {
    totalLevel, classBreakdown, classHistory, classSkills, stats, base: basis, iterativeAttacks, skills, feats, selectedFeatures,
    conditionals: sheet.conditionals, defenses: sheet.defenses, features: [...sheet.features, ...favoredViews(catalog, choices)], states: sheet.states, stateChoices: sheet.stateChoices,
    baseSaves: { fort: basis.fort, ref: basis.ref, will: basis.will },
    currentAbilities: sheet.scores, abilityEffects: sheet.abilityEffects, saveParts: sheet.saveParts,
    baseline: { stats: baseline.stats, scores: baseline.scores, skills: baseline.skills, saveParts: baseline.saveParts },
    automaticLanguages, equipment: sheet.equipment, owned: context.owned ?? [], combatFlags: sheet.combatFlags, uncannyDodge: sheet.uncannyDodge, acParts: sheet.acParts, speedInfo: sheet.speedInfo,
    plain: { stats: plain.stats, weapons: plain.equipment.weapons, twoWeapon: plain.equipment.twoWeapon },
    proficiencies: context.proficiencies ?? new Set<string>(),
    ownedFeatureIds: context.features ?? new Set<string>(), ownedFeatIds: context.feats ?? new Set<string>(),
    skillBudget: classSkillBudget, spentRanks: Object.values(state.ranks).reduce((sum, rank) => sum + rank, 0),
  };
}

/** The sheet for the Combat view: carried weapons, option damage and a no-effects comparison. */
export function combatSummary(catalog: Catalog, choices: CharacterChoices, progression: { state: ProgressState }) {
  return summarize(catalog, choices, progression.state, true);
}

export function evaluateAdvancement(catalog: Catalog, choices: CharacterChoices,
  current: { progression: ReturnType<typeof characterProgression>; mechanicalIssues: CharacterIssue[] }, draft: AdvancementEntry) {
  const evaluated = applyEntry(catalog, choices, current.progression.state,
    choices.advancement, draft, true);
  // Open actions never block a level; only a missing Constitution does.
  const blocked = current.progression.state.scores.con.modifier === null;
  const issues = [...(blocked ? [{ field: 'character', message: 'Set Constitution before leveling up.' }] : []), ...evaluated.issues];
  const nextChoices = { ...choices, creationStep: null, advancement: [...choices.advancement, draft] };
  return {
    ...evaluated, issues,
    preview: summarize(catalog, nextChoices, evaluated.next),
    commit: issues.length ? undefined : nextChoices,
  };
}
