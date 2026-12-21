import { maneuverNames, type AbilityId, type Catalog, type CharacterClass, type Effect, type ManeuverId, type Spell } from '../catalog/types';
import { turnedOffMessage } from '../catalog/character-catalog';
import type { AdvancementEntry, CharacterChoices } from './character';
import type { CharacterIssue, EvaluatedChoiceGroup } from './choices';
import { extraAllowance, ownedEffects, sameAllowance, type OwnedEffect } from './effects';
import { activeFeatures, evaluateSheet, type FeatureView, type SheetInput, type SourcedEffect } from './features';
import { maneuverViews, type ManeuverBab } from './maneuvers';
import { emptySession } from './character';
import { activeOptions, type OptionContext } from './combat';
import { transferredEnhancements } from './activation';
import { arcaneClasses } from './spell-items';
import { hasSessionEffects, sessionEffects } from './session';
import { mutagenEffects } from './alchemist';
import { configuredOptions, evaluateGrants, featPool, levelGrants, type LevelGrant } from './level-grants';
import { classEligibility, featSubject, firstPrerequisite, prerequisiteReason, ruleId, type RuleContext } from './prerequisites';
import { alternateTraits } from './racial-traits';
import { favoredEffects, favoredOptions, favoredViews } from './favored';
import { ruleChoiceEffects, ruleChoiceValues, ruleChoiceViews, type RuleChoiceView } from './rule-choices';
import { alignedCasters, opposedSpellReason } from './spell-preparation';
import { shamanDay } from './shaman';
import { castingLevel, castingScoreBonus, classCasting, listAdditions, raceCastingBonus, highestCastableLevel, learnableSpellLevel, spellChoices, spellReplacement, witchPatronSpells, type ListAddition, type MagusSpellOrigin, type OracleSpellContext } from './spell-progression';
import { isWeaponProficient } from './proficiency';
import { domainPowerLevels, subdomainRageId, subdomainRagePowerPrefix } from './domains';
import { evaluateScale } from './scale';
import { isExtractCaster } from './extracts';
import { kiAbilities, kiCounter, kiLevels } from './ki';

export const levelCap = 20;
const gnomeOracleReward = 'apg-favored-gnome-oracle';
const humanOracleReward = 'apg-favored-human-oracle';
const dwarfOracleReward = 'apg-favored-dwarf-oracle';
const amateurDeeds = new Set(['gunslinger-deed-deadeye', 'gunslinger-deed-gunslingers-dodge', 'gunslinger-deed-quick-clear']);
const maneuverMastery = 'oracle-revelation-battle-maneuver-mastery';
const weaponMastery = 'oracle-revelation-battle-weapon-mastery';
const maneuvers = Object.keys(maneuverNames) as ManeuverId[];
const effectiveCurseLevel = (classes: ReadonlyMap<string, number>, rewards: number) => {
  const oracle = classes.get('oracle') ?? 0;
  const other = [...classes.values()].reduce((total, level) => total + level, -oracle);
  return oracle + Math.floor(other / 2) + Math.floor(rewards / 2);
};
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
  const save = (id: typeof saves[number]) => entry.prestige
    ? Math.floor((level + 1) / (goodSaves.includes(id) ? 2 : 3))
    : goodSaves.includes(id) ? 2 + Math.floor(level / 2) : Math.floor(level / 3);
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
  // A class talent can borrow the rule identity of a talent from another class; a race sub-choice can borrow a race option's.
  for (const { id, grantId, featuresOf } of catalog.choiceOptions) {
    if (!featuresOf || !picked.has(id)) continue;
    const grant = catalog.choiceGrants.find((entry) => entry.id === grantId);
    if (grant?.owner?.kind === 'class') {
      features.add(featuresOf);
      continue;
    }
    if (grant?.owner?.kind !== 'race' || picked.has(featuresOf)) continue;
    if (grant.requiresOption && !grant.requiresOption.some((required) => picked.has(required))) continue;
    features.add(featuresOf);
  }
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

function maxCasterLevel(catalog: Catalog, classes: ReadonlyMap<string, number>, advances: ReadonlyMap<string, number>) {
  let highest = 0;
  for (const [id, classLevel] of classes) {
    const level = castingLevel(classLevel, advances.get(id) ?? 0);
    const casting = catalog.classes.find((candidate) => candidate.id === id)?.progression?.casting;
    if (!isExtractCaster(id) && casting && level >= casting.firstLevel) highest = Math.max(highest, level - casting.casterLevelOffset);
  }
  return highest;
}

export function startingRuleContext(catalog: Catalog, choices: CharacterChoices, scores: AbilityScores,
  featIds: string[] = [], selected: ReadonlySet<string> = new Set()) {
  const classes = new Map(choices.classId ? [[choices.classId, 1]] : []);
  const ranks = Object.fromEntries(Object.entries(choices.skillRanks).filter(([, rank]) => rank === 1));
  return makeRuleContext(catalog, choices, classes, scores, ranks, selected, featIds);
}

function makeRuleContext(catalog: Catalog, choices: CharacterChoices, classes: Map<string, number>,
  scores: AbilityScores, ranks: Record<string, number>, selected: ReadonlySet<string>, featIds: string[],
  oracleWeapons: ReadonlyMap<string, number> = new Map(), picked: ReadonlyMap<string, ReadonlyMap<string, ListAddition>> = new Map(),
  advances: ReadonlyMap<string, number> = new Map(), wanderingSpirit?: string): RuleContext {
  const features = classFeatures(catalog, classes, selected);
  const level = [...classes.values()].reduce((sum, value) => sum + value, 0);
  const feats = new Set<string>();
  const addFeat = (id: string) => {
    const feat = catalog.feats.find((entry) => entry.id === id);
    if (!feat) return;
    feats.add(id);
    if (feat.parameter) feats.add(feat.parameter.baseId);
  };
  for (const id of featIds) addFeat(id);
  for (const [weapon, count] of oracleWeapons) {
    if (count < 4) continue;
    const proficiency = catalog.feats.find(({ id }) => id === `martial-weapon-proficiency-${weapon}` || id === `exotic-weapon-proficiency-${weapon}`);
    if (proficiency) addFeat(proficiency.id);
  }
  const oracleLevel = classes.get('oracle') ?? 0;
  const maneuver = [...selected].find((id) => id.startsWith('oracle-maneuver-'))?.slice('oracle-maneuver-'.length);
  if (maneuver && selected.has(maneuverMastery)) {
    for (const [minimum, prefix] of [[7, 'improved'], [11, 'greater']] as const) {
      const id = `${prefix}-${maneuver}`;
      if (oracleLevel >= minimum && catalog.feats.some((feat) => feat.id === id)) addFeat(id);
    }
  }
  const weapon = [...selected].find((id) => id.startsWith('oracle-mastered-weapon-'))?.slice('oracle-mastered-weapon-'.length);
  if (weapon && selected.has(weaponMastery)) {
    for (const [minimum, prefix] of [[1, 'weapon-focus'], [8, 'improved-critical'], [12, 'greater-weapon-focus']] as const) {
      const id = `${prefix}-${weapon}`;
      if (oracleLevel >= minimum && catalog.feats.some((feat) => feat.id === id)) addFeat(id);
    }
  }
  const replaced = new Set(alternateTraits(catalog, choices.raceId, choices.picks).replaced.keys());
  const activation = () => activeFeatures(catalog, { raceId: choices.raceId, classLevels: classes, totalLevel: level, selected, feats, replaced, wanderingSpirit });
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
    for (const { effect } of owned) {
      if (effect.kind !== 'grant-feat') continue;
      if (effect.minimumAbility && (scores[effect.minimumAbility.ability].score ?? 0) < effect.minimumAbility.value) continue;
      addFeat(effect.id);
    }
  }
  const proficiencies = new Set(catalog.classes.filter(({ id }) => classes.has(id)).flatMap(({ proficiencies }) => proficiencies ?? []));
  for (const [weapon, count] of oracleWeapons) if (count >= 4) proficiencies.add(weapon);
  for (const { feature } of active) if (feature.source.kind === 'race') features.add(feature.id);
  for (const { effect, origin } of owned) {
    if (effect.kind === 'rule-feature') features.add(effect.id);
    // An item makes its wearer proficient on weapon lines only, so it never counts for prerequisites.
    if (effect.kind === 'proficiency' && origin !== 'item') proficiencies.add(effect.id);
  }
  const deity = catalog.deities.find(({ id }) => id === choices.deityId);
  // Stays in code: the favored weapon comes from the chosen deity, not from catalog features.
  if ((classes.has('cleric') || classes.has('inquisitor')) && deity?.favoredWeapon) proficiencies.add(deity.favoredWeapon);
  return {
    raceId: choices.raceId, classId: choices.classId, classLevels: classes, abilities: scores,
    level, skillRanks: ranks,
    bab: baseTotals(catalog, classes).bab, casterLevel: maxCasterLevel(catalog, classes, advances),
    castingLevels: new Map([...classes].map(([id, level]) => [id, castingLevel(level, advances.get(id) ?? 0)])),
    features, feats, proficiencies, owned, selected, active,
    listAdditions: new Map([...classes.keys()].map((id) => [id, listAdditions(owned, id, picked.get(id))])),
    deityId: choices.deityId || undefined, alignment: choices.alignment || undefined,
  };
}

interface OracleStep {
  reward?: string;
  gnomeRewards?: number;
  previousCurseLevel?: number;
  weapons?: ReadonlyMap<string, number>;
  startingExtra?: number;
  startingFeats?: StartingState['featSlots'];
  startingExtraHex?: number;
  startingExtraDiscovery?: number;
}

function spellLevelGrants(catalog: Catalog, choices: CharacterChoices, entry: CharacterClass, level: number,
  scores: AbilityScores, features: ReadonlySet<string>, learned: ReadonlySet<string>, oracle: OracleSpellContext,
  picks: Record<string, string[]>, featureLevel = level): LevelGrant[] {
  const casting = entry.progression?.casting;
  if (!casting) return [];
  const aligned = alignedCasters.includes(entry.id);
  const deity = aligned ? catalog.deities.find(({ id }) => id === choices.deityId) : undefined;
  const spellIndex = new Map(catalog.spells.map((spell) => [spell.id, spell]));
  const source = catalog.sourceByKind.classes[entry.id];
  const recorded = picks[`spells:${entry.id}:${level}:${level === 1 ? '1' : 'book'}`] ?? [];
  const paid = new Set(choices.inventory?.log.flatMap((transaction) => {
    if (transaction.undone) return [];
    const id = (entry.id === 'magus' || isExtractCaster(entry.id)) && transaction.kind === 'scribe' && transaction.spellbookClass === entry.id
      ? transaction.spellId : entry.id === 'witch' && transaction.witchLearning?.learned ? transaction.witchLearning.spellId : undefined;
    return id && !recorded.includes(id) ? [id] : [];
  }));
  const raw = scores[casting.ability].score;
  const score = raw === null ? null : raw + raceCastingBonus(catalog, choices.raceId, entry.id, features);
  return spellChoices(catalog, entry, level, score, features, learned, oracle, paid, featureLevel)
    .map((grant) => ({
      id: grant.id, name: grant.name, count: grant.count, optional: grant.optional, groupId: 'class-features', source,
      options: grant.spellIds.flatMap((id) => {
        const spell = spellIndex.get(id);
        return spell ? [{
          id, name: spell.name, source: catalog.sourceByKind.spells[id],
          ...(aligned ? { restriction: opposedSpellReason(spell, choices.alignment, deity?.alignment, deity?.name) } : {}),
          detail: [`Level ${learnableSpellLevel(spell, entry.id, features)}`, spell.school, ...spell.descriptors], effects: [], prerequisites: [],
        }] : [];
      }),
    }));
}

function magusChoices(catalog: Catalog, entry: CharacterClass, level: number, context: RuleContext,
  selected: ReturnType<typeof evaluateGrants>['selected'], score: number | null, learned: ReadonlySet<string>): LevelGrant[] {
  if (entry.id !== 'magus') return [];
  const source = catalog.sourceByKind.classes.magus;
  const groupId = 'class-features';
  const result: LevelGrant[] = [];
  const took = (id: string) => selected.some(({ option }) => option.id === `magus-arcana-${id}`);
  const blending = took('spell-blending-one') || took('spell-blending-two');
  const available = blending || level === 19 ? catalog.spells.filter(({ id, levels }) =>
    levels.wizard !== undefined && levels.magus === undefined && !learned.has(id)) : [];
  const borrow = (suffix: string, name: string, count: number, atLevel: (level: number) => boolean) => {
    result.push({
      id: `spells:magus:${level}:${suffix}`, name, source, groupId, count,
      options: available.filter(({ levels }) => atLevel(levels.wizard)).map(({ id, name, levels, school }) => ({
        id, name, source: catalog.sourceByKind.spells[id], detail: [`Level ${levels.wizard}`, school], effects: [], prerequisites: [],
      })),
    });
  };
  if (blending) {
    const two = took('spell-blending-two');
    const highest = highestCastableLevel(entry, level, score);
    borrow('blend', 'Spell Blending', two ? 2 : 1, (spellLevel) => spellLevel <= highest - Number(two));
  }
  if (level === 19) {
    for (let spellLevel = 0; spellLevel <= 6; spellLevel++) {
      borrow(`access:${spellLevel}`, `Greater Spell Access (Level ${spellLevel})`, 2, (candidate) => candidate === spellLevel);
    }
  }
  if (took('broad-study')) result.push({
    id: `magus-broad-study:magus:${level}`, name: 'Broad Study class', source, groupId, count: 1,
    options: catalog.classes.filter(({ id, progression }) =>
      id !== 'magus' && !isExtractCaster(id) && progression?.casting && context.classLevels?.has(id)).map(({ id, name }) => ({
        id: `magus-study-${id}`, name, source: catalog.sourceByKind.classes[id], detail: [], effects: [], prerequisites: [],
      })),
  });
  if (took('familiar') && !['wizard-bond-familiar', 'sorcerer-bond-familiar', 'witch-familiar-bond', 'shaman-spirit-animal'].some((id) => context.features?.has(id))) {
    const grant = catalog.choiceGrants.find(({ id }) => id === 'magus-familiar');
    if (grant) result.push({
      id: `magus-familiar:magus:${level}`, name: grant.name, source, groupId, count: 1, options: configuredOptions(catalog, grant),
    });
  }
  return result;
}

const ordinal = (n: number) => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`;

/** One grant per level of each `spell-list-choice` feat taken at this level (Fey Spell Versatility), and empty grants that keep old picks visible. */
function listChoiceGrants(catalog: Catalog, selected: ReturnType<typeof evaluateGrants>['selected'], picks: Record<string, string[]>): LevelGrant[] {
  return catalog.feats.flatMap((feat) => feat.effects.flatMap((effect) => {
    if (effect.kind !== 'spell-list-choice') return [];
    const taken = selected.some(({ option }) => option.featId === feat.id);
    const lowest = (spell: Spell) => Math.min(...effect.fromClasses.flatMap((id) => spell.levels[id] ?? []));
    return effect.levels.flatMap((level): LevelGrant[] => {
      const id = `spells:${effect.classId}:fey:${level}`;
      if (!taken && !picks[id]?.length) return [];
      return [{
        id, name: `Fey spell (${ordinal(level)})`, groupId: 'class-features', source: catalog.sourceByKind.feats[feat.id], count: Number(taken),
        listAddition: { classId: effect.classId, level, origin: feat.name },
        options: catalog.spells.filter((spell) => spell.levels[effect.classId] === undefined && lowest(spell) === level
          && (effect.schools?.includes(spell.school) || spell.descriptors.some((descriptor) => effect.descriptors?.includes(descriptor))))
          .map((spell) => ({
            id: spell.id, name: spell.name, source: catalog.sourceByKind.spells[spell.id],
            detail: [`Level ${level}`, spell.school, ...spell.descriptors], effects: [], prerequisites: [],
          })),
      }];
    });
  }));
}

// Stays in code: this generates extra choices (spells, talents, feats); it applies no mechanics.
function secondaryChoices(catalog: Catalog, entry: CharacterClass, classLevel: number,
  selected: ReturnType<typeof evaluateGrants>['selected'], scores: AbilityScores): LevelGrant[] {
  const granted = (id: string) => selected.some(({ option }) => option.id === id);
  const source = catalog.sourceByKind.classes[entry.id];
  const groupId = 'class-features';
  const result: LevelGrant[] = [];
  const prefix = entry.id;
  if (prefix === 'rogue' || prefix === 'investigator' || prefix === 'ninja') {
    const talentPrefix = prefix === 'rogue' ? 'rogue-talent' : `${prefix}-rogue-talent`;
    for (const [talent, spellLevel] of [['minor', 0], ['major', 1]] as const) {
      if (!granted(`${talentPrefix}-${talent}-magic`)) continue;
      result.push({
        id: `${prefix}-${talent}-magic:${prefix}:${classLevel}`,
        name: talent === 'minor' ? 'Minor Magic cantrip' : 'Major Magic spell',
        source, groupId, count: 1,
        options: catalog.spells.filter(({ levels }) => levels.wizard === spellLevel || levels.sorcerer === spellLevel)
          .map((spell) => ({
            id: `${prefix}-${talent}-magic-${spell.id}`, name: spell.name, source: catalog.sourceByKind.spells[spell.id],
            detail: [spell.school, ...spell.descriptors], effects: [], prerequisites: [],
          })),
      });
    }
    if (granted(`${talentPrefix}-skill-mastery`)) result.push({
      id: `${prefix}-skill-mastery:${prefix}:${classLevel}`, name: 'Skill Mastery skills', source, groupId,
      count: Math.max(1, 3 + (scores.int.modifier ?? 0)),
      options: catalog.skills.map((skill) => ({
        id: `${prefix}-skill-mastery-${skill.id}`, name: skill.name, source: catalog.sourceByKind.skills[skill.id],
        detail: ['You can take 10 with this skill under pressure.'], effects: [], prerequisites: [],
      })),
    });
  }
  if (prefix === 'rogue' || prefix === 'ninja') {
    const isNinja = prefix === 'ninja';
    const featChoices = [
      ['combat-trick', 'combat', 'Combat Trick feat'],
      ['feat', 'general', isNinja ? 'Master Trick feat' : 'Rogue talent feat'],
      ['weapon-training', 'combat', 'Weapon Training focus'],
      ['style-master', 'combat', 'Style Master feat'],
    ] as const;
    for (const [talent, category, name] of featChoices) {
      if (!granted(`${isNinja ? 'ninja-trick' : 'rogue-talent'}-${talent}`)) continue;
      let options = featPool(catalog, category);
      if (talent === 'weapon-training') {
        const focus = new Set(catalog.feats.filter(({ parameter }) => parameter?.baseId === 'weapon-focus').map(({ id }) => id));
        options = options.filter(({ id }) => focus.has(id));
      }
      if (talent === 'style-master') {
        const styles = new Set(catalog.features.flatMap(({ source, state }) =>
          source.kind === 'feat' && state?.stance ? [source.featId] : []));
        options = options.filter(({ id }) => styles.has(id));
      }
      result.push({ id: `${prefix}-${talent}:${prefix}:${classLevel}`, name, source, groupId, count: 1, options });
    }
  }
  if (prefix === 'investigator') {
    if (granted('investigator-talent-unconventional-inspiration')) result.push({
      id: `investigator-unconventional-inspiration:investigator:${classLevel}`, name: 'Unconventional Inspiration skill',
      source, groupId, count: 1,
      options: catalog.skills.map((skill) => ({
        id: `investigator-unconventional-inspiration-${skill.id}`, name: skill.name, source: catalog.sourceByKind.skills[skill.id],
        detail: ['Inspiration costs nothing on this skill.'], effects: [], prerequisites: [],
      })),
    });
  }
  if (entry.id === 'fighter' && classLevel === 20) {
    result.push({
      id: 'fighter-weapon-mastery:fighter:20', name: 'Weapon mastery', source, groupId, count: 1,
      options: catalog.feats.filter(({ parameter }) => parameter?.baseId === 'weapon-focus' && !['ray', 'grapple', 'bomb'].includes(parameter.target))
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

function gritDeedGrant(catalog: Catalog, totalLevel: number, featId: string, slotId: string): LevelGrant[] {
  if (featId !== 'amateur-gunslinger' && featId !== 'signature-deed') return [];
  const trueGrit = catalog.choiceGrants.find(({ id }) => id === 'gunslinger-true-grit');
  if (!trueGrit || !catalog.feats.some(({ id }) => id === featId)) return [];
  const amateur = featId === 'amateur-gunslinger';
  const options = configuredOptions(catalog, trueGrit);
  return [{
    id: `gunslinger-${amateur ? 'amateur' : 'signature'}:character:${totalLevel}:${slotId}`,
    name: amateur ? 'Amateur Gunslinger deed' : 'Signature Deed', groupId: 'class-features',
    source: catalog.sourceByKind.feats[featId], count: 1, allowRepeat: true,
    options: amateur ? options.filter(({ id }) => amateurDeeds.has(id)).map((option) => ({ ...option, prerequisites: [] })) : options,
  }];
}

const requiresClassLevel = (rule: (ReturnType<typeof configuredOptions>)[number]['prerequisites'][number]): boolean => rule.kind === 'minimum-class-level'
  || rule.kind === 'any-of' && rule.rules.some(requiresClassLevel);

function subdomainRageGrant(catalog: Catalog, options: ReadonlySet<string>, levels: ReadonlyMap<string, number>,
  classId: string, totalLevel: number, picks: Record<string, string[]>): LevelGrant[] {
  const id = `subdomain-rage-power:character:${totalLevel}`;
  const level = domainPowerLevels(catalog, options, levels).get(subdomainRageId) ?? 0;
  if (level !== 12 && level !== 16 && !picks[id]?.length) return [];
  const previousLevels = new Map(levels);
  previousLevels.set(classId, Math.max(0, (levels.get(classId) ?? 0) - 1));
  const previous = domainPowerLevels(catalog, options, previousLevels).get(subdomainRageId) ?? 0;
  const due = (level === 12 || level === 16) && level > previous;
  if (!due && !picks[id]?.length) return [];
  const grant = catalog.choiceGrants.find((entry) => entry.id === 'barbarian-rage-power');
  if (!grant) return [];
  return [{
    id, name: 'Rage subdomain power', groupId: 'class-features', source: catalog.sourceByKind.features[subdomainRageId], count: Number(due),
    options: configuredOptions(catalog, grant).filter(({ prerequisites }) => !prerequisites.some(requiresClassLevel)).map((option) => ({
      ...option, id: subdomainRagePowerPrefix + option.id, effects: [],
      restriction: options.has(option.id) ? 'Already selected as a Barbarian rage power.' : undefined,
    })),
  }];
}

function sharedKiGrant(catalog: Catalog, levels: ReadonlyMap<string, number>, advancing: string, totalLevel: number): LevelGrant[] {
  const { ninjaLevel, monkLevel } = kiLevels(levels);
  if (!ninjaLevel || !monkLevel) return [];
  const previous = new Map(levels);
  previous.set(advancing, (levels.get(advancing) ?? 0) - 1);
  const prior = kiLevels(previous);
  if (prior.ninjaLevel && prior.monkLevel) return [];
  const source = catalog.sourceByKind.classes.ninja;
  return [{
    id: `shared-ki-ability:character:${totalLevel}`, name: 'Shared ki ability', source, groupId: 'class-features', count: 1,
    options: kiAbilities.map(({ id, name }) => ({
      id: `shared-ki-ability-${id}`, name, source, detail: [`Use ${name} to calculate your combined Ninja and Monk ki pool.`],
      effects: [], prerequisites: [],
    })),
  }];
}

interface CastingTarget { cls: CharacterClass; level: number; featureLevel: number; learned: ReadonlySet<string> }

function evaluateNewGrants(catalog: Catalog, choices: CharacterChoices, entry: CharacterClass, classLevel: number,
  totalLevel: number, context: RuleContext, picks: Record<string, string[]>, learned: ReadonlySet<string>, scores: AbilityScores,
  validateProfile = true, applied: ReadonlySet<string> = new Set(), step: OracleStep = {}, castingTarget?: CastingTarget) {
  const inactiveRarityPick = choices.house?.firearms === 'everywhere' ? 'gunslinger-starter:gunslinger:1' : 'gunslinger-training:gunslinger:1';
  const activePicks = Object.fromEntries(Object.entries(picks).filter(([id]) => id !== inactiveRarityPick));
  const featurePicks = Object.fromEntries(Object.entries(activePicks).filter(([id]) => !id.startsWith('spells:')));
  // Extra choices apply to the first instance of a grant only. Picked feats can add more, so repeat until stable.
  const pending = (owned: readonly OwnedEffect[]) => new Map([...extraAllowance(owned)].filter(([id]) => !applied.has(id)));
  const kiGrants = sharedKiGrant(catalog, context.classLevels ?? new Map(), entry.id, totalLevel);
  let extra = pending(context.owned ?? []);
  for (let pass = 0; ; pass++) {
    const grants = [
      ...levelGrants(catalog, entry, classLevel, totalLevel, extra, context.features, choices.raceId)
        .filter(({ id }) => !id.startsWith('gunslinger-amateur-exchange:') || (totalLevel > 1 && context.feats?.has('amateur-gunslinger'))),
      ...kiGrants,
    ];
    const features = evaluateGrants(catalog, choices, grants, featurePicks, context, validateProfile);
    const curseLevel = effectiveCurseLevel(context.classLevels ?? new Map(), step.gnomeRewards ?? 0);
    const oracle = { curseLevel, favoredSpell: step.reward === humanOracleReward };
    const oracleGrants: LevelGrant[] = [];
    const oracleGrant = (grantId: string, instance: string, count: number) => {
      const id = `${instance}:character:${totalLevel}`;
      if (count <= 0 && !picks[id]?.length) return;
      const grant = catalog.choiceGrants.find(({ id }) => id === grantId);
      if (!grant) return;
      oracleGrants.push({
        id, name: instance === 'oracle-extra-revelation' ? 'Extra Revelation' : grant.name,
        groupId: grant.groupId, source: grant.source, count: Math.max(0, count),
        options: configuredOptions(catalog, grant),
      });
    };
    const extraRevelations = (step.startingExtra ?? 0) + features.selected.filter(({ option }) => option.featId === 'extra-revelation').length;
    oracleGrant('oracle-revelation', 'oracle-extra-revelation', extraRevelations);
    const tongues = features.features.has('oracle-curse-tongues');
    const priorTongues = context.features?.has('oracle-curse-tongues');
    const languageCount = tongues ? (priorTongues ? Number(curseLevel >= 5 && (step.previousCurseLevel ?? 0) < 5)
      : curseLevel >= 5 ? 2 : 1) : 0;
    oracleGrant('oracle-tongues', 'oracle-tongues', languageCount);
    const withOracle = oracleGrants.length ? evaluateGrants(catalog, choices, [...grants, ...oracleGrants], featurePicks, context, validateProfile) : features;
    const considerHumanReward = entry.id === 'oracle' && choices.raceId === 'human'
      && favoredOptions(catalog, choices.raceId, entry.id).some(({ id }) => id === humanOracleReward);
    const awakenedNow = withOracle.features.has('alchemist-grand-discovery-awakened-intellect')
      && !context.features?.has('alchemist-grand-discovery-awakened-intellect') && scores.int.score !== null;
    const spellScores = awakenedNow ? { ...scores, int: { ...scores.int, score: scores.int.score! + 2,
      modifier: Math.floor((scores.int.score! - 8) / 2) } } : scores;
    const spells = spellLevelGrants(catalog, choices, entry, context.castingLevels?.get(entry.id) ?? classLevel, spellScores,
      withOracle.features, learned, { ...oracle, favoredSpell: considerHumanReward }, picks, classLevel);
    // A prestige level adds the spells known of the class it advances, in that class's own grants.
    if (castingTarget) spells.push(...spellLevelGrants(catalog, choices, castingTarget.cls, castingTarget.level, spellScores,
      withOracle.features, castingTarget.learned, { ...oracle, favoredSpell: false }, picks, castingTarget.featureLevel)
      .filter(({ id }) => /^spells:[a-z-]+:\d+:\d+$/.test(id)));
    const favoredSpellId = `spells:oracle:${classLevel}:favored`;
    const favoredSpell = spells.find(({ id }) => id === favoredSpellId);
    const pickedSpells = favoredSpell ? new Set(spells.filter(({ id }) => id !== favoredSpellId).flatMap(({ id, count, options }) =>
      (picks[id] ?? []).slice(0, count).filter((pick) => options.some(({ id, restriction }) => id === pick && !restriction)))) : new Set<string>();
    const favoredSpellReason = considerHumanReward && !favoredSpell?.options.some(({ id }) => !pickedSpells.has(id))
      ? 'No eligible new spell below your highest castable spell level.' : undefined;
    const activeSpells = spells.filter(({ id }) => id !== favoredSpellId || (oracle.favoredSpell && !favoredSpellReason));
    const secondary = secondaryChoices(catalog, entry, classLevel, features.selected, scores);
    secondary.push(...subdomainRageGrant(catalog, features.features, context.classLevels ?? new Map(), entry.id, totalLevel, picks));
    const gritChoices = [
      ...features.selected.flatMap(({ grant, option }) => option.featId ? [{ id: option.featId, grantId: grant.id }] : []),
      ...(step.startingFeats ?? []),
    ];
    if (totalLevel === 1 && !context.features?.has('gunslinger-grit') && context.feats?.has('amateur-gunslinger')
      && !gritChoices.some(({ id }) => id === 'amateur-gunslinger')) {
      gritChoices.push({ id: 'amateur-gunslinger', grantId: 'granted' });
    }
    if (entry.id === 'gunslinger' && classLevel === 11 && context.feats?.has('signature-deed')) {
      gritChoices.push({ id: 'signature-deed', grantId: 'granted' });
    }
    secondary.push(...gritChoices.flatMap(({ id, grantId }) => gritDeedGrant(catalog, totalLevel, id, grantId)));
    if (context.classLevels?.has('alchemist')) {
      const discovery = catalog.choiceGrants.find(({ id }) => id === 'alchemist-discovery');
      const extras = (step.startingExtraDiscovery ?? 0) + features.selected.filter(({ option }) => option.featId === 'extra-discovery').length;
      const prefix = `alchemist-extra-discovery:character:${totalLevel}:`;
      const instances = new Set(Object.keys(picks).filter((id) => id.startsWith(prefix)));
      for (let ordinal = 1; ordinal <= extras; ordinal++) instances.add(prefix + ordinal);
      if (discovery) for (const id of [...instances].sort()) secondary.push({
        id, groupId: 'class-features', name: 'Extra Discovery', source: catalog.sourceByKind.feats['extra-discovery'],
        count: Number(Number(id.slice(prefix.length)) <= extras), options: configuredOptions(catalog, discovery),
      });
    }
    const witchLevel = context.classLevels?.get('witch') ?? 0;
    const shamanLevel = context.classLevels?.get('shaman') ?? 0;
    if (witchLevel || shamanLevel) {
      // Extra Hex adds a slot for the class with more levels, the Witch on a tie.
      const hexClass = shamanLevel > witchLevel ? 'shaman' : 'witch';
      const hexGrant = catalog.choiceGrants.find(({ id }) => id === `${hexClass}-hex`);
      const extras = (step.startingExtraHex ?? 0) + features.selected.filter(({ option }) => option.featId === 'extra-hex').length;
      const extraPrefix = `${hexClass}-extra-hex:character:${totalLevel}:`;
      const extraIds = new Set(Object.keys(picks).filter((id) => id.startsWith(extraPrefix)));
      for (let ordinal = 1; ordinal <= extras; ordinal++) extraIds.add(extraPrefix + ordinal);
      if (hexGrant) for (const id of [...extraIds].sort()) secondary.push({
        id, groupId: 'class-features', name: 'Extra Hex', source: catalog.sourceByKind.feats['extra-hex'],
        count: Number(Number(id.slice(extraPrefix.length)) <= extras), options: configuredOptions(catalog, hexGrant),
      });
    }
    if (witchLevel) {
      const spellHexId = `witch-spell-hex:character:${totalLevel}`;
      const spellHex = features.selected.some(({ option }) => option.featId === 'spell-hex');
      if (spellHex || picks[spellHexId]?.length) {
        const patron = witchPatronSpells(catalog, witchLevel, features.features).filter(({ level }) => level === 1);
        secondary.push({
          id: spellHexId, groupId: 'class-features', name: 'Spell Hex', source: catalog.sourceByKind.feats['spell-hex'],
          count: Number(spellHex),
          options: catalog.spells.filter(({ id, levels }) => levels.witch === 1 || patron.some(({ spell }) => spell === id))
            .map(({ id, name }) => ({
              id: `witch-spell-hex-${id}`, name, source: catalog.sourceByKind.spells[id], detail: [], effects: [], prerequisites: [],
            })),
        });
      }
    }
    secondary.push(...magusChoices(catalog, entry, classLevel, context, features.selected, scores.int.score, learned));
    secondary.push(...listChoiceGrants(catalog, features.selected, picks));
    if (context.classLevels?.has('oracle')) {
      const source = catalog.sourceByKind.classes.oracle;
      const weaponContext = { raceId: choices.raceId, proficiencies: new Set(context.proficiencies) };
      if (withOracle.features.has('oracle-revelation-battle-skill-at-arms')) weaponContext.proficiencies.add('martial-weapons');
      const weaponItems = catalog.items.filter((item) => item.type === 'weapon');
      const option = (id: string, name: string, detail: string[] = []): LevelGrant['options'][number] =>
        ({ id, name, source, detail, effects: [], prerequisites: [] });
      const newRevelation = (id: string) => withOracle.selected.some(({ option }) => option.id === id);
      const groupId = 'class-features';
      if (newRevelation(maneuverMastery)) secondary.push({
        id: `oracle-maneuver-mastery:character:${totalLevel}`, name: 'Maneuver mastery', groupId, source, count: 1,
        options: maneuvers.map(id => option(`oracle-maneuver-${id}`, id.replaceAll('-', ' '))),
      });
      if (newRevelation(weaponMastery)) {
        const targets = new Set(catalog.feats.filter(({ parameter }) => parameter?.baseId === 'weapon-focus').map(({ parameter }) => parameter!.target));
        secondary.push({
          id: `oracle-weapon-mastery:character:${totalLevel}`, name: 'Weapon mastery', groupId, source, count: 1,
          options: weaponItems.filter(({ id }) => targets.has(id) && isWeaponProficient(catalog, id, weaponContext))
            .map(({ id, name }) => option(`oracle-mastered-weapon-${id}`, name)),
        });
      }
      const favoredId = `oracle-favored-weapon:oracle:${classLevel}`;
      if (entry.id === 'oracle' && (step.reward === dwarfOracleReward || picks[favoredId]?.length)) {
        secondary.push({
          id: favoredId, name: 'Favored class weapon', groupId, source, allowRepeat: true, count: Number(step.reward === dwarfOracleReward),
          options: weaponItems.filter(({ id }) => (step.weapons?.get(id) ?? 0) < 4 && !isWeaponProficient(catalog, id, weaponContext))
            .map(({ id, name }) => option(id, name)),
        });
      }
    }
    const result = evaluateGrants(catalog, choices, [...grants, ...oracleGrants, ...activeSpells, ...secondary], activePicks, context, validateProfile);
    const fromPicks = result.selected.flatMap(({ option }) => option.featId
      ? option.effects.map((effect): OwnedEffect => ({ effect, source: option.name, origin: 'feat' })) : []);
    const next = pending([...(context.owned ?? []), ...fromPicks]);
    if (pass >= 2 || sameAllowance(extra, next)) {
      if (oracle.favoredSpell && favoredSpellReason) result.issues.push({ field: 'favored-benefit', message: favoredSpellReason });
      return { ...result, favored: step.reward, favoredSpellReason,
        extraApplied: grants.flatMap(({ id, extra: added }) => added ? [id.split(':')[0]] : []) };
    }
    extra = next;
  }
}

/** `outside` carries effects from later levels, which can add choices to the starting grants. */
export function startingLevelGrants(catalog: Catalog, choices: CharacterChoices, starting: StartingState,
  outside: readonly OwnedEffect[] = []) {
  const entry = startingClass(catalog, choices);
  const seed = startingRuleContext(catalog, choices, starting.abilities,
    starting.featSlots.map(({ id }) => id), new Set(starting.traitIds));
  const context = outside.length ? { ...seed, owned: [...(seed.owned ?? []), ...outside] } : seed;
  const favored = entry && favoredClasses(choices).includes(entry.id) && favoredOptions(catalog, choices.raceId, entry.id)
    .find(({ id }) => choices.picks['favored-benefit']?.length === 1 && id === choices.picks['favored-benefit'][0])?.id;
  return entry ? evaluateNewGrants(catalog, choices, entry, 1, 1, context, startingLevelPicks(choices, true), new Set(), starting.abilities,
    !choices.advancement.length, undefined, {
      reward: favored || undefined, gnomeRewards: Number(favored === gnomeOracleReward),
      startingExtra: starting.featSlots.filter(({ id }) => id === 'extra-revelation').length,
      startingFeats: starting.featSlots,
      startingExtraHex: starting.featSlots.filter(({ id }) => id === 'extra-hex').length,
      startingExtraDiscovery: starting.featSlots.filter(({ id }) => id === 'extra-discovery').length,
    })
    : { ...evaluateGrants(catalog, choices, [], startingLevelPicks(choices, true), context),
        favored: undefined, favoredSpellReason: undefined, extraApplied: [] as string[] };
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
  magusOrigins: Map<string, MagusSpellOrigin>;
  /** Spells that level-grant picks add to a class's list, by class (Fey Spell Versatility). */
  listAdditions: Map<string, Map<string, ListAddition>>;
  gnomeOracleRewards: number;
  humanOracleRewards: number;
  oracleWeapons: Map<string, number>;
  issues: CharacterIssue[];
  /** Grants whose extra choices an earlier level already used. */
  extraApplied: Set<string>;
  /** Casting levels that prestige classes added to each class. */
  castingAdvances: Map<string, number>;
  /** The classes each spellcasting prestige class can advance, fixed at its first level. */
  castingTargets: Map<string, string[]>;
  /** Level ability increases in order, for the explanations. */
  abilityIncreases: { ability: AbilityId; level: number }[];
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
    magusOrigins: new Map(initial.magusOrigins),
    listAdditions: new Map([...initial.listAdditions].map(([id, spells]) => [id, new Map(spells)])),
    gnomeOracleRewards: initial.gnomeOracleRewards,
    humanOracleRewards: initial.humanOracleRewards,
    oracleWeapons: new Map(initial.oracleWeapons),
    issues: [...initial.issues],
    extraApplied: new Set(initial.extraApplied),
    castingAdvances: new Map(initial.castingAdvances),
    castingTargets: new Map(initial.castingTargets),
    abilityIncreases: [...initial.abilityIncreases],
  };
}

function gritSelection(grant: string, option: string) {
  const deedGrant = /^gunslinger-(amateur|signature|true-grit):/.exec(grant);
  return deedGrant ? option.replace('gunslinger-deed-', `gunslinger-${deedGrant[1]}-deed-`) : option;
}

function startingState(catalog: Catalog, choices: CharacterChoices, starting: StartingState,
  grants: ReturnType<typeof startingLevelGrants>) {
  const selected = new Set(starting.traitIds);
  const learned = new Set<string>();
  const purchasedFeats = starting.featSlots.map(({ id, grantId }) => ({ id, grantId, totalLevel: 1, classLevel: 1 }));
  const effects = [...starting.effects];
  const oracleWeapons = new Map<string, number>();
  for (const id of alternateTraits(catalog, choices.raceId, choices.picks).optionIds) selected.add(id);
  for (const { grant, option } of grants.selected) {
    if (grant.id.startsWith('spells:') && !grant.listAddition) learned.add(option.id);
    else if (grant.id.startsWith('oracle-favored-weapon:')) oracleWeapons.set(option.id, 1);
    else selected.add(gritSelection(grant.id, option.id));
    if (option.featId) purchasedFeats.push({ id: option.featId, grantId: grant.id, totalLevel: 1, classLevel: 1 });
    effects.push(...option.effects.map((effect): SourcedEffect => option.featId
      ? { effect, source: option.name } : { effect, source: option.name, classId: choices.classId || undefined, pickLevel: 1 }));
  }
  // Stays in code: wizard-specialist marks a spellcasting rule, not a sheet effect.
  if (grants.features.has('wizard-specialist')) selected.add('wizard-specialist');
  return {
    scores: starting.abilities, ranks: starting.skillRanks, effects, purchasedFeats, selected,
    classes: new Map(startingClass(catalog, choices) ? [[choices.classId, 1]] : []),
    learned: new Map([[choices.classId, learned]]), issues: [], extraApplied: new Set(grants.extraApplied),
    magusOrigins: new Map<string, MagusSpellOrigin>(),
    listAdditions: new Map<string, Map<string, ListAddition>>(),
    gnomeOracleRewards: Number(grants.favored === gnomeOracleReward),
    humanOracleRewards: grants.selected.filter(({ grant }) => grant.id === 'spells:oracle:1:favored').length,
    oracleWeapons, castingAdvances: new Map<string, number>(), castingTargets: new Map<string, string[]>(),
    abilityIncreases: [] as ProgressState['abilityIncreases'],
  } satisfies ProgressState;
}

function futureRankBudget(catalog: Catalog, choices: CharacterChoices, state: ProgressState, history: AdvancementEntry[],
  owned: readonly OwnedEffect[]) {
  const modifier = permanentScores(state).int.modifier;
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

function permanentScores(state: ProgressState): AbilityScores {
  const intel = state.scores.int;
  if (intel.score === null) return state.scores;
  const awakened = state.selected.has('alchemist-grand-discovery-awakened-intellect') ? 2 : 0;
  const acuity = state.effects.find(({ classId, source }) => classId === 'oracle' && source === 'Mental Acuity');
  const modifiers = Object.fromEntries(abilities.map((id) => [id, state.scores[id].modifier])) as Record<AbilityId, number | null>;
  const bonus = awakened + (state.selected.has('oracle-revelation-lore-mental-acuity') && acuity?.effect.kind === 'ability-bonus' ? evaluateScale(acuity.effect.value, {
    level: state.classes.get('oracle') ?? 0, pickLevel: acuity.pickLevel, modifiers,
  }) ?? 0 : 0);
  const score = intel.score + bonus;
  return { ...state.scores, int: { ...intel, score, modifier: Math.floor((score - 10) / 2) } };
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
  const raw = state.scores[casting.ability].score;
  const score = raw === null ? null : raw + raceCastingBonus(catalog, context.raceId, entry.id, context.features ?? new Set());
  return spellReplacement(catalog, entry, level, score, context.features ?? new Set(), learned, previousId, alignment,
    { curseLevel: effectiveCurseLevel(state.classes, state.gnomeOracleRewards) });
}

function addFeatureChoices(state: ProgressState, entry: CharacterClass, totalLevel: number, classLevel: number,
  evaluated: ReturnType<typeof evaluateGrants>) {
  const learned = state.learned.get(entry.id) ?? new Set<string>();
  state.learned.set(entry.id, learned);
  for (const { option, grant } of evaluated.selected) {
    if (grant.listAddition) {
      const { classId, level, origin } = grant.listAddition;
      const additions = state.listAdditions.get(classId) ?? new Map<string, ListAddition>();
      state.listAdditions.set(classId, additions);
      additions.set(option.id, { level, origin });
    } else if (grant.id.startsWith('spells:')) {
      const owner = /^spells:([a-z][a-z0-9-]*):/.exec(grant.id)?.[1] ?? entry.id;
      if (owner === entry.id) learned.add(option.id);
      else state.learned.set(owner, new Set([...state.learned.get(owner) ?? [], option.id]));
      if (grant.id === `spells:oracle:${classLevel}:favored`) state.humanOracleRewards++;
      if (grant.id === `spells:magus:${classLevel}:blend`) state.magusOrigins.set(option.id, 'spell-blending');
      if (grant.id.startsWith('spells:magus:19:access:')) state.magusOrigins.set(option.id, 'greater-spell-access');
    }
    else if (grant.id.startsWith('oracle-favored-weapon:')) state.oracleWeapons.set(option.id, (state.oracleWeapons.get(option.id) ?? 0) + 1);
    else state.selected.add(gritSelection(grant.id, option.id));
    if (option.featId) state.purchasedFeats.push({
      id: option.featId, grantId: grant.id, totalLevel, classLevel,
    });
    const revelation = option.id.startsWith('oracle-revelation-');
    state.effects.push(...option.effects.map((effect): SourcedEffect => option.featId
      ? { effect, source: option.name }
      : { effect, source: option.name, classId: revelation ? 'oracle' : entry.id,
          pickLevel: revelation ? state.classes.get('oracle') : classLevel }));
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
    add('class', draft.classId && !entry ? turnedOffMessage(catalog, ['classes'], draft.classId)
      ?? `The saved class ${draft.classId} is unavailable. Enable its source to restore its rules.`
      : 'Choose a class with progression available for its next level.');
    return { next, issues, entry, classLevel, totalLevel, abilityDue, groups: [] as EvaluatedChoiceGroup[],
      favoredDue: false, favoredSpellReason: undefined, hpGain: null, rankBudget: null, replacementChoices: [] as ReplacementChoice[],
      castingTargets: [] as CastingTargetOption[] };
  }
  const alignmentIssue = classEligibility(catalog, entry, choices.alignment, choices.deityId, choices.divineConcept);
  const parent = entry.alternateOf && next.classes.has(entry.alternateOf)
    ? catalog.classes.find(({ id }) => id === entry.alternateOf) : undefined;
  const alternate = parent ? entry : catalog.classes.find(({ id, alternateOf }) => alternateOf === entry.id && next.classes.has(id));
  const targetIds = entry.advancesSpellcasting
    ? classLevel === 1 ? castingTargetIds(catalog, previous.classes) : previous.castingTargets.get(entry.id) ?? [] : [];
  const castingTargets = targetIds.flatMap((id) => {
    const name = catalog.classes.find((candidate) => candidate.id === id)?.name;
    return name ? [{ id, name }] : [];
  });
  const classIssue = alternate
    ? { field: 'class', message: `A character can't have levels in both ${(parent ?? entry).name} and ${alternate.name}.` }
    : validateAlignment && !(entry.prestige && classLevel === 1) ? alignmentIssue : undefined;
  // A prestige class checks its requirements against the character before its first level.
  const unmet: CharacterIssue[] = [];
  if (!alternate && validateAlignment && entry.prestige && classLevel === 1) {
    const before = makeRuleContext(catalog, choices, previous.classes, permanentScores(previous), previous.ranks, previous.selected,
      previous.purchasedFeats.map(({ id }) => id), previous.oracleWeapons, previous.listAdditions, previous.castingAdvances);
    for (const rule of entry.requirements ?? []) {
      const message = prerequisiteReason(catalog, rule, before);
      if (message) unmet.push({ field: 'prestige', message });
    }
    if (alignmentIssue) unmet.push(alignmentIssue);
  }
  if (classIssue || unmet.length) {
    issues.push(...(classIssue ? [classIssue] : unmet));
    return { next, issues, entry, classLevel, totalLevel, abilityDue, groups: [] as EvaluatedChoiceGroup[],
      favoredDue: false, favoredSpellReason: undefined, hpGain: null, rankBudget: null, replacementChoices: [] as ReplacementChoice[],
      castingTargets };
  }
  next.classes.set(entry.id, classLevel);
  let advanced: string | undefined;
  if (entry.advancesSpellcasting) {
    next.castingTargets.set(entry.id, targetIds);
    const chosen = targetIds.find((id) => id === draft.castingClassId);
    advanced = chosen ?? (!validateAlignment && targetIds.length === 1 ? targetIds[0] : undefined);
    if (advanced) next.castingAdvances.set(advanced, (next.castingAdvances.get(advanced) ?? 0) + 1);
    else if (validateAlignment) {
      add(targetIds.length ? 'casting-class' : 'prestige',
        targetIds.length ? 'Choose the spellcasting class this level advances.' : 'Requires a spellcasting class taken before this class.');
    }
  }
  if (abilityDue && draft.abilityIncrease && abilities.includes(draft.abilityIncrease)) {
    if (next.scores[draft.abilityIncrease].score !== null) next.abilityIncreases.push({ ability: draft.abilityIncrease, level: totalLevel });
    updateAbility(next, draft.abilityIncrease);
  }
  else if (abilityDue || draft.abilityIncrease) add('ability-increase', abilityDue ? 'Choose one ability to increase.' : 'This level has no ability increase.');

  const favoredDue = !entry.prestige && favoredClasses(choices).includes(entry.id);
  const favoredChoice = draft.favoredBenefit === 'hp' || draft.favoredBenefit === 'skill'
    || favoredOptions(catalog, choices.raceId, entry.id).some(({ id }) => id === draft.favoredBenefit);
  if (favoredDue && !favoredChoice) add('favored-benefit', 'Choose a favored class benefit.');
  if (!favoredDue && draft.favoredBenefit) add('favored-benefit', 'The selected class is not a favored class.');
  if (favoredDue && favoredChoice && draft.favoredBenefit === gnomeOracleReward) next.gnomeOracleRewards++;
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
  const context = makeRuleContext(catalog, choices, next.classes, permanentScores(next), next.ranks, next.selected,
    next.purchasedFeats.map(({ id }) => id), next.oracleWeapons, next.listAdditions, next.castingAdvances);
  const advancedClass = advanced ? catalog.classes.find(({ id }) => id === advanced) : undefined;
  const castingTarget = advancedClass?.progression?.casting?.mode === 'known' ? {
    cls: advancedClass, level: castingLevel(next.classes.get(advancedClass.id) ?? 0, next.castingAdvances.get(advancedClass.id) ?? 0),
    featureLevel: next.classes.get(advancedClass.id) ?? 0, learned: next.learned.get(advancedClass.id) ?? new Set<string>(),
  } : undefined;
  const replacementDeedPrefix = `gunslinger-amateur:character:${totalLevel}:replacement:`;
  const levelPicks = Object.fromEntries(Object.entries(draft.picks).filter(([id]) => !id.startsWith(replacementDeedPrefix)));
  const evaluated = evaluateNewGrants(catalog, choices, entry, classLevel, totalLevel, context,
    levelPicks, next.learned.get(entry.id) ?? new Set(), permanentScores(next), validateAlignment, previous.extraApplied,
    {
      reward: favoredDue && favoredChoice ? draft.favoredBenefit : undefined, gnomeRewards: next.gnomeOracleRewards,
      previousCurseLevel: effectiveCurseLevel(previous.classes, previous.gnomeOracleRewards), weapons: previous.oracleWeapons,
    }, castingTarget);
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
  const replacementContext = { ...context, features: evaluated.features };
  for (const previousId of previous.learned.get(entry.id) ?? []) {
    const options = replacementOptions(catalog, entry, classLevel, next, replacementContext, previousId);
    if (options.length) replacements.push({ kind: 'spell', grantId: spellId, previousId, options });
  }
  if (fighterId) {
    for (const feat of previous.purchasedFeats.filter(({ grantId }) => grantId.startsWith('fighter-bonus'))) {
      const remaining = next.purchasedFeats.filter((option) => option !== feat);
      const nextContext = makeRuleContext(catalog, choices, next.classes, permanentScores(next), next.ranks, next.selected, remaining.map(({ id }) => id), next.oracleWeapons, next.listAdditions, next.castingAdvances);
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
    const replaced = makeRuleContext(catalog, choices, next.classes, next.scores, next.ranks, next.selected, updated.map(({ id }) => id), undefined, next.listAdditions, next.castingAdvances);
    const stranded = updated.find(({ id }) => {
      const other = catalog.feats.find((candidate) => candidate.id === id);
      return other?.prerequisites.some((rule) => (rule.kind === 'any-of' ? rule.rules : [rule]).some((part) => part.kind === 'feat'
        && (part.id === oldFeat.id || part.id === oldFeat.parameter?.baseId))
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
    if (oldFeat.id === 'amateur-gunslinger' && !replaced.feats?.has(oldFeat.id)) {
      next.selected = new Set([...next.selected].filter((id) => !id.startsWith('gunslinger-amateur-deed-')));
    }
    if (newFeat.id === 'amateur-gunslinger') {
      const grants = gritDeedGrant(catalog, totalLevel, newFeat.id, `replacement:${removed.grantId}`);
      const picks = Object.fromEntries(grants.map(({ id }) => [id, draft.picks[id] ?? []]));
      const deed = evaluateGrants(catalog, choices, grants, picks, replaced, validateAlignment);
      addFeatureChoices(next, entry, totalLevel, classLevel, deed);
      issues.push(...deed.issues);
      for (const group of deed.groups) {
        const existing = evaluated.groups.find(({ id }) => id === group.id);
        if (existing) {
          existing.slots.push(...group.slots);
          existing.used += group.used;
          existing.allowed += group.allowed;
        } else evaluated.groups.push(group);
      }
    }
  }
  return { next, issues, entry, classLevel, totalLevel, abilityDue, favoredDue, favoredSpellReason: evaluated.favoredSpellReason,
    hpGain, rankBudget, groups: evaluated.groups, replacementChoices: replacements, castingTargets };
}

interface CastingTargetOption { id: string; name: string }

/** The classes a prestige class can advance: casting classes held before its first level, except extract casters. */
function castingTargetIds(catalog: Catalog, classes: ReadonlyMap<string, number>) {
  return [...classes.keys()].filter((id) => !isExtractCaster(id)
    && catalog.classes.find((candidate) => candidate.id === id)?.progression?.casting);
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

/** A feature list entry with the line for each choice its feature or favored class option asks for. */
function withRuleChoices(view: FeatureView, views: readonly RuleChoiceView[], kind: 'feature' | 'favored'): FeatureView {
  const extra = ruleChoiceValues(views, kind, view.id);
  return extra.length ? { ...view, values: [...view.values, ...extra] } : view;
}

function summarize(catalog: Catalog, choices: CharacterChoices, state: ProgressState, combat = false) {
  const recordedClasses = rawClasses(choices);
  const classes = state.classes;
  const basis = baseTotals(catalog, classes);
  const startingEntry = startingClass(catalog, choices);
  const totalLevel = 1 + choices.advancement.length;
  // Today's wandering hexes act like picked hexes for the sheet, but never reach the grants or their prerequisites.
  const shamanLevel = classes.get('shaman') ?? 0;
  const shamanToday = shamanLevel ? shamanDay(catalog, choices, shamanLevel, undefined, state.selected) : undefined;
  if (shamanToday?.wanderingHexes.length) state = { ...state, selected: new Set([...state.selected, ...shamanToday.wanderingHexes]) };
  const context = makeRuleContext(catalog, choices, state.classes, permanentScores(state), state.ranks, state.selected,
    state.purchasedFeats.map(({ id }) => id), state.oracleWeapons, state.listAdditions, state.castingAdvances, shamanToday?.wanderingSpirit);
  const classBreakdown = [...recordedClasses.entries()].map(([id, level]) => ({
    id, name: catalog.classes.find((entry) => entry.id === id)?.name ?? id, level,
  }));
  const classSkills = new Set(catalog.classes.filter(({ id }) => classes.has(id)).flatMap(({ classSkills }) => classSkills));
  const favored = favoredClasses(choices);
  const unavailableLevels = new Set(state.issues.filter(({ field }) => field === 'class').map(({ level }) => level));
  const effectiveAdvancement = choices.advancement.filter((_, index) => !unavailableLevels.has(index + 2));
  const hitDice = [...(startingEntry ? [startingEntry.hitDie] : []), ...effectiveAdvancement.flatMap((entry) => {
    const cls = catalog.classes.find(({ id }) => id === entry.classId);
    return cls && Number.isInteger(entry.hitDieResult) && entry.hitDieResult >= 1 && entry.hitDieResult <= cls.hitDie ? [entry.hitDieResult] : [];
  })];
  const hasClass = classes.size > 0;
  const iterativeAttacks = hasClass ? [basis.bab] : [];
  for (let attack = basis.bab - 5; attack > 0; attack -= 5) iterativeAttacks.push(attack);
  const session = choices.session ?? emptySession();
  const extraGrit = state.purchasedFeats.filter(({ id }) => id === 'extra-grit').length || Number(context.feats?.has('extra-grit') ?? false);
  const ruleChoices = ruleChoiceViews(catalog, choices, context, state);
  const inherent = (choices.inherentBonuses ?? []).map(({ itemId, ability, value }): SourcedEffect => ({
    effect: { kind: 'ability-bonus', ability, value, bonusType: 'inherent' }, source: catalog.items.find(({ id }) => id === itemId)?.name ?? itemId,
  }));
  state = { ...state, effects: [...state.effects, ...favoredEffects(catalog, choices), ...ruleChoiceEffects(catalog, ruleChoices, context, state), ...inherent] };
  // Options count as gates once they are on and what they need is on: first those with no `when`, then those whose `when` holds.
  const optionContext: OptionContext = {
    catalog, bab: basis.bab, casterLevel: context.casterLevel ?? 0, classLevels: state.classes, totalLevel,
    modifiers: { str: null, dex: null, con: null, int: null, wis: null, cha: null }, ranks: state.ranks,
    feats: context.feats ?? new Set(), features: context.features ?? new Set(), selected: state.selected,
    states: new Set(choices.activeStates ?? []), owned: context.owned ?? [], uses: new Map(),
    mountedArchery: Boolean(context.feats?.has('mounted-archery') || context.features?.has('mounted-archer')),
  };
  const activeOptionIds = new Set(activeOptions(session, optionContext).map(({ id }) => id));
  const sheetInput: SheetInput = {
    catalog, race: catalog.races.find(({ id }) => id === choices.raceId), classLevels: state.classes, totalLevel,
    selected: state.selected, wanderingSpirit: shamanToday?.wanderingSpirit, feats: context.feats ?? new Set(), replaced: new Set(alternateTraits(catalog, choices.raceId, choices.picks).replaced.keys()), purchasedFeats: new Set(state.purchasedFeats.map(({ id }) => id)),
    oracleCurseLevel: effectiveCurseLevel(state.classes, state.gnomeOracleRewards),
    deityFavoredWeapon: catalog.deities.find(({ id }) => id === choices.deityId)?.favoredWeapon,
    magusEnhancement: combat ? session.magus?.enhancement : undefined,
    tableGrit: session.grit, extraGrit, spentKi: session.spentUses[kiCounter] ?? 0,
    nonproficiencyReductions: state.oracleWeapons,
    transferred: transferredEnhancements(catalog, choices),
    scores: state.scores, activeStates: choices.activeStates ?? [], options: session.options, activeOptionIds, optionContext, mounted: session.mounted !== undefined,
    abilityDamage: session.abilityDamage, abilityDrain: session.abilityDrain, sourcedEffects: [...state.effects, ...mutagenEffects(session, context.features ?? new Set()), ...sessionEffects(catalog, session, optionContext)], base: basis,
    hasClass, hitDice,
    favoredHp: effectiveAdvancement.filter(({ classId, favoredBenefit }) => favoredBenefit === 'hp' && favored.includes(classId)).length,
    ranks: state.ranks, classSkills,
    classBab: (classId) => {
      const entry = catalog.classes.find(({ id }) => id === classId);
      return entry ? baseProgression(entry, state.classes.get(classId) ?? 0).bab : 0;
    },
    equipment: {
      inventory: choices.inventory, proficiencies: context.proficiencies ?? new Set(), iterativeAttacks,
      wielder: { classIds: new Set(classes.keys()), raceId: choices.raceId, alignment: choices.alignment, proficiencies: context.proficiencies },
      ...(combat ? { combat: { includeCarried: true, freeAmmo: choices.house?.freeAmmo === true, spentUses: session.spentUses } } : {}),
    },
  };
  const sheet = evaluateSheet(sheetInput);
  // Only a session with effects needs a second pass to show what the effects change.
  const baseline = hasSessionEffects(session)
    ? evaluateSheet({ ...sheetInput, options: undefined, activeOptionIds: new Set(), mounted: false, transferred: undefined, sourcedEffects: state.effects,
        tableGrit: session.grit && { points: session.grit.points } })
    : sheet;
  const scoreBonus = (classId: string) => castingScoreBonus(context.owned ?? [], classId,
    (held) => state.selected.has(held) || (context.features?.has(held) ?? false));
  // Worn items count for spell levels and bonus spells; a temporary boost at the table raises only the save DC.
  const slotScores = (classId: string) => classId === 'witch' || isExtractCaster(classId) ? sheet.scores : baseline.scores;
  const boosted = (score: number | null, bonus: number) => score === null ? null : score + bonus;
  const classHistory = classBreakdown.flatMap(({ id, name }) => {
    const entry = catalog.classes.find((candidate) => candidate.id === id);
    const level = classes.get(id);
    if (!entry || !level) return [];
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
      casting: casting && classCasting(catalog, entry, castingLevel(level, state.castingAdvances.get(id) ?? 0),
        boosted(slotScores(id)[casting.ability].score, scoreBonus(id)), context.features ?? new Set(),
        state.learned.get(entry.id) ?? new Set(), { curseLevel: effectiveCurseLevel(state.classes, state.gnomeOracleRewards) },
        id === 'magus' ? state.magusOrigins : undefined, scoreBonus(id),
        listAdditions(context.owned ?? [], id, state.listAdditions.get(id)), level,
        id === 'shaman' ? { wanderingSpirit: shamanToday?.wanderingSpirit } : undefined,
        arcaneClasses.includes(id) ? doubledSlots(context.owned ?? []) : undefined),
    }];
  });
  // The Combat view compares against the character with no states and no table effects at all.
  const plain = combat && (hasSessionEffects(session) || session.magus?.enhancement || (choices.activeStates ?? []).length)
    ? evaluateSheet({ ...sheetInput, activeStates: [], options: undefined, activeOptionIds: new Set(), mounted: false, transferred: undefined, magusEnhancement: undefined, sourcedEffects: state.effects,
        tableGrit: session.grit && { points: session.grit.points } })
    : baseline === sheet || !combat ? sheet : baseline;
  const { stats, skills } = sheet;
  const selectedFeatures = [...state.selected].flatMap((id) => {
    const option = catalog.choiceOptions.find((option) => id === option.id || id.startsWith(option.id + ':'));
    if (option) return [{ id, name: option.name, note: option.note, source: option.source }];
    const magic = /^(?:rogue|investigator|ninja)-(minor|major)-magic-(.+)$/.exec(id);
    const spell = magic && catalog.spells.find(({ id }) => id === magic[2]);
    if (magic && spell) return [{
      id, name: spell.name, note: `${magic[1] === 'minor' ? 'Minor Magic' : 'Major Magic'} spell-like ability`,
      source: catalog.sourceByKind.spells[spell.id],
    }];
    const [, prefix, skillId] = /^((?:rogue|ninja|investigator)-skill-mastery|investigator-unconventional-inspiration)-(.+)$/.exec(id) ?? [];
    const skill = skillId && catalog.skills.find(({ id }) => id === skillId);
    const note = prefix?.endsWith('-skill-mastery') ? 'Skill Mastery' : 'Unconventional Inspiration';
    return skill ? [{ id, name: skill.name, note, source: catalog.sourceByKind.skills[skill.id] }] : [];
  });
  const feats = catalog.feats.filter(({ id }) => context.feats?.has(id));
  const extraRevelation = feats.find(({ id }) => id === 'extra-revelation');
  const extraCount = extraRevelation ? state.purchasedFeats.filter(({ id }) => id === extraRevelation.id).length : 0;
  const featViews: FeatureView[] = extraRevelation && extraCount > 1 ? [{
    id: extraRevelation.id, name: extraRevelation.name, group: 'Feats', values: [], adjustments: [],
    summary: `Taken ${extraCount} times. ${extraRevelation.note ?? ''}`.trim(),
  }] : [];
  if (sheet.grit) {
    for (const feat of feats.filter(({ id }) => ['amateur-gunslinger', 'deft-shootist-deed', 'signature-deed'].includes(id))) {
      if (feat.id === 'amateur-gunslinger' && state.classes.has('gunslinger')) continue;
      const prefix = feat.id === 'amateur-gunslinger' ? 'gunslinger-amateur-deed-' : 'gunslinger-signature-deed-';
      const deed = catalog.choiceOptions.find(({ id }) => state.selected.has(id.replace(/^gunslinger-deed-/, prefix)) && id.startsWith('gunslinger-deed-'));
      featViews.push({ id: feat.id, name: feat.name, group: 'Feats', summary: feat.note ?? '', adjustments: [], values: [
        ...(deed ? [{ label: 'Deed', text: deed.name }] : []),
        ...(feat.id === 'amateur-gunslinger' ? [{ label: 'Grit', text: `${sheet.grit.points} of ${sheet.grit.maximum}` }] : []),
        ...(feat.id === 'deft-shootist-deed' && sheet.grit.points ? [{ label: 'Active', text: 'Shooting and reloading do not provoke' }] : []),
      ] });
    }
  }
  const mastered = [...state.selected].find((id) => id.startsWith('oracle-maneuver-'))?.slice('oracle-maneuver-'.length) as ManeuverId | undefined;
  const oracleLevel = state.classes.get('oracle') ?? 0;
  const magusLevel = state.classes.get('magus') ?? 0;
  // Maneuver Mastery replaces the base attack bonus of the class with the character level.
  const maneuverBab: ManeuverBab[] = [
    ...(mastered && maneuvers.includes(mastered) && state.selected.has(maneuverMastery)
      ? [{ id: mastered, label: 'Maneuver Mastery', value: oracleLevel - sheetInput.classBab('oracle') }] : []),
    ...maneuvers.filter((id) => state.selected.has(`magus-arcana-maneuver-mastery-${id}`))
      .map((id) => ({ id, label: 'Maneuver Mastery (Magus)', value: magusLevel - sheetInput.classBab('magus') })),
  ];
  const classSkillBudget = futureRankBudget(catalog, choices, state, choices.advancement, context.owned ?? []);
  const automaticLanguages = [...new Set((context.owned ?? []).flatMap(({ effect }) => effect.kind === 'language' ? [effect.id] : []))];
  const trace = {
    ...sheet.trace, maneuverBab, built: state.scores, abilityIncreases: state.abilityIncreases,
    classes: [...state.classes].flatMap(([id, level]) => {
      const entry = catalog.classes.find((candidate) => candidate.id === id);
      if (!entry) return [];
      const { bab, fort, ref, will } = baseProgression(entry, level);
      return [{ id, name: entry.name, level, bab, fort, ref, will }];
    }),
  };
  return {
    trace,
    totalLevel, classBreakdown, classHistory, classSkills, stats, base: basis, iterativeAttacks, skills, feats, selectedFeatures, grit: sheet.grit, ki: sheet.ki,
    conditionals: sheet.conditionals, spellModifiers: sheet.spellModifiers, defenses: sheet.defenses, ruleChoices, features: [
      ...sheet.features.map((view) => withRuleChoices(view, ruleChoices, 'feature')), ...favoredViews(catalog, choices, {
        curseRewards: state.gnomeOracleRewards, learnedRewards: state.humanOracleRewards, weapons: state.oracleWeapons,
      }).map((view) => withRuleChoices(view, ruleChoices, 'favored')), ...featViews,
    ], states: sheet.states, stateChoices: sheet.stateChoices, maneuvers: maneuverViews({ stats, trace: sheet.trace }, maneuverBab),
    baseSaves: { fort: basis.fort, ref: basis.ref, will: basis.will },
    currentAbilities: sheet.scores, abilityEffects: sheet.abilityEffects, abilitySources: sheet.abilitySources, saveAbilities: sheet.saveAbilities, saveParts: sheet.saveParts,
    rangedParts: sheet.rangedParts, damageParts: sheet.damageParts, meleeDamageParts: sheet.meleeDamageParts,
    baseline: { stats: baseline.stats, scores: baseline.scores, skills: baseline.skills, saveParts: baseline.saveParts },
    optionContext: sheet.optionContext, automaticLanguages, equipment: sheet.equipment, owned: context.owned ?? [], combatFlags: sheet.combatFlags, uncannyDodge: sheet.uncannyDodge, acParts: sheet.acParts, speedInfo: sheet.speedInfo,
    plain: { stats: plain.stats, weapons: plain.equipment.weapons, twoWeapon: plain.equipment.twoWeapon },
    proficiencies: context.proficiencies ?? new Set<string>(),
    nonproficiencyReductions: state.oracleWeapons,
    ownedFeatureIds: context.features ?? new Set<string>(), ownedFeatIds: context.feats ?? new Set<string>(),
    skillBudget: classSkillBudget, spentRanks: Object.values(state.ranks).reduce((sum, rank) => sum + rank, 0),
  };
}

/** Spell level → the name of the item that doubles its base slots (a Ring of wizardry); the first item for a level counts. */
function doubledSlots(owned: readonly { effect: Effect; source: string }[]): Map<number, string> {
  const doubled = new Map<number, string>();
  for (const { effect, source } of owned) {
    if (effect.kind === 'double-slots' && !doubled.has(effect.level)) doubled.set(effect.level, source);
  }
  return doubled;
}

/** The sheet for the Combat view: carried weapons, option damage and a no-effects comparison. */
export function combatSummary(catalog: Catalog, choices: CharacterChoices, progression: { state: ProgressState }) {
  return { ...summarize(catalog, choices, progression.state, true), state: progression.state };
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
