import {
  abilityNames, alignmentNames, type AbilityId, type ActivationClock, type ActivationDuration, type ActivationExpiry, type BonusType, type Catalog, type CharacterEffect, type Slot,
} from '../catalog/types';
import { changePicks, makeChoiceEvaluator, type CharacterIssue, type ChoiceCommand } from './choices';
import { extraAllowance, sameAllowance, type OwnedEffect } from './effects';
import { abilityIds, evaluateAbilityGeneration, type AbilityGeneration } from './ability-generation';
import { characterProgression, favoredClasses, oldLevelPicks, startingLevelGrants, startingRuleContext, type StartingState } from './progression';
import { classEligibility } from './prerequisites';
import { alternateTraits, favoredClassLimit, raceEffects } from './racial-traits';
import { ruleChoiceIssues } from './rule-choices';
import { spellIssues } from './spell-preparation';
import { inventoryIssues } from './source-issues';
import { turnedOffMessage } from '../catalog/character-catalog';
import type { SourcedEffect } from './features';
import type { Customization } from './customization';
import type { HomebrewSource } from './homebrew';
import type { Affliction } from './afflictions';

export { abilityNames };
export const alignments = ['', ...alignmentNames] as const;
export const characterSteps = ['information', 'abilities', 'class', 'skills', 'languages', 'feats'] as const;
export type CharacterStep = typeof characterSteps[number];
export type { EvaluatedChoiceGroup } from './choices';

export const abilities = abilityIds;
export const level = 1;
/** Skill ranks the owned effects add to the first level's budget; an effect object counts once. */
const rankBonus = (owned: readonly OwnedEffect[]) =>
  [...new Set(owned.map(({ effect }) => effect))].reduce((sum, effect) => effect.kind === 'skill-ranks' ? sum + effect.value : sum, 0);

export const rulesetVersion = 'pf1e:advancement:1';

export const handednessOptions = ['', 'left', 'right', 'ambidextrous'] as const;
export type Handedness = typeof handednessOptions[number];

export interface AdvancementEntry {
  classId: string;
  hitDieResult: number;
  abilityIncrease?: AbilityId;
  /** The spellcasting class a prestige level advances. */
  castingClassId?: string;
  /** `'hp'`, `'skill'` or a favored-benefit option id with `favored`. */
  favoredBenefit?: string;
  skillRanks: Record<string, number>;
  picks: Record<string, string[]>;
  replacements: { grantId: string; previousId: string; optionId: string }[];
}

/** Per-entry activation balances. A resource without a balance holds its acquisition default. */
export interface ActivationState {
  balances?: Record<string, number>;
  /** The staff took a charge from a caster since the last recovery. */
  recharged?: true;
}
/** One thing an item power did: a running effect, a pending reminder or a cooldown. */
export interface ActivationRecord {
  key: string;
  kind: 'active' | 'pending' | 'cooldown';
  itemId: string;
  /** The inventory entry that started it; the entry can be gone while an independent record stays. */
  entryKey: string;
  propertyId?: string;
  power: string;
  outcome: string;
  /** Shown to the player. */
  label: string;
  condition?: string;
  sheet?: CharacterEffect[];
  suspends?: { conditions: string[]; pause?: true };
  target?: { key: string; name: string };
  clock: ActivationClock;
  expiry: ActivationExpiry[];
  duration: ActivationDuration;
  /** Rounds left on a timer. A concentration without a cap has none. */
  rounds?: number;
  /** The round-pool resource this record pays one round from at each owner round. */
  pool?: string;
  concentrating?: true;
  tail?: number;
  /** Owner-turn records: expires at the `boundary` of the first turn after `after`. */
  boundary?: 'start' | 'end';
  after?: number;
  /** The confirmed inputs: a roll, or the trigger event. */
  rolled?: number;
}
export interface InventoryEntry extends Customization {
  form?: string;
  /** Worn armor or a shield with modes: the selected mode. The first mode applies when none is set. */
  mode?: string;
  /** Unique within the inventory. */
  key: string;
  itemId: string;
  /** Integer of at least 1. */
  quantity: number;
  /** Unit price paid in copper for gear with a price range. */
  paid?: number;
  location: 'equipped' | 'carried' | 'stored';
  /** Weapons with location `equipped` only. */
  grip?: 'main' | 'off' | 'two-handed';
  /** Mundane gear with location `equipped`: where it is worn. */
  worn?: Slot | 'other';
  /** Character size when acquired. */
  size: 'small' | 'medium';
  /** Composite bows, 0 to 5. */
  strengthRating?: number;
  /** Key of the equipped container entry that holds this entry. Only for entries that are carried. */
  container?: string;
  activationState?: ActivationState;
  /** Items with uses: remaining and total. Set on acquire from the item's `uses.count` (50 for wands). */
  usesLeft?: number;
  usesTotal?: number;
  /** Potion, scroll and wand entries. */
  spellId?: string;
  /** 1 to 20. */
  casterLevel?: number;
  /** Effective level of the spell used to make a Witch-crafted item. */
  spellLevel?: number;
  /** Scrolls only. */
  spellKind?: 'arcane' | 'divine';
  /** Spell items from a failed crafting check. */
  cursed?: true;
  /** A firearm with the broken condition. */
  broken?: true;
  breakCause?: 'misfire';
  battered?: true;
  /** A weapon or ammunition unit coated with a poison dose. */
  poisoned?: { itemId: string; dc: number };
  /** Antivenom: the poison it is made for. */
  poisonId?: string;
  /** ISO time a poison dose was harvested; it spoils after 24 hours unless preserved. */
  harvested?: string;
  /** A preserved dose's DC when it differs from the item's. */
  poisonDc?: number;
}
export interface WitchLearning {
  spellId: string;
  method: 'scroll' | 'familiar';
  checkTotal: number;
  learned: boolean;
  spellcraftRanks: number;
}
export interface InventoryTransaction {
  witchLearning?: WitchLearning;
  id: string;
  /** ISO timestamp. */
  at: string;
  kind: 'start' | 'gold' | 'buy' | 'sell' | 'loot' | 'discard' | 'upgrade' | 'scribe' | 'use' | 'craft' | 'crafted' | 'component' | 'service' | 'learn-witch' | 'gunsmith-award';
  label: string;
  /** Signed change to the balance in copper pieces. */
  cp: number;
  key?: string;
  itemId?: string;
  quantity?: number;
  /** Kit purchases record the quantities added to their target stacks. */
  parts?: { key: string; quantity: number }[];
  /** Sell and discard: the removed units, for undo. Upgrade and use: the units before the change. */
  entry?: InventoryEntry;
  /** Sell and discard of a container: keys of the contents it released, for undo. */
  released?: string[];
  /** Scribe only: the spell written into the spellbook. */
  spellId?: string;
  /** Scribe only: absent for Wizard spellbooks. */
  spellbookClass?: 'magus' | 'alchemist' | 'investigator';
  /** Scribe only: where the spell was copied from. */
  source?: 'scroll' | 'spellbook' | 'other';
  /** This transaction is part of a table action and must be undone there. */
  tableEffect?: true;
  undone?: boolean;
}
export interface Inventory {
  coins: number;
  entries: InventoryEntry[];
  log: InventoryTransaction[];
  /** The balance may go below zero. */
  allowDebt?: boolean;
  /** Percent of the listed price a sale pays, 0 to 100. Half when absent. */
  sellPercent?: number;
}

export const customStats = ['attack', 'melee', 'ranged', 'damage', 'ac', 'cmb', 'cmd', 'initiative'] as const;
export type CustomStat = typeof customStats[number];
export const customStatNames: Record<CustomStat, string> = {
  attack: 'Attack', melee: 'Melee attack', ranged: 'Ranged attack', damage: 'Damage', ac: 'AC', cmb: 'CMB', cmd: 'CMD', initiative: 'Initiative',
};

export interface CustomModifier {
  id: string;
  /** 1 to 40 characters. */
  label: string;
  target: { kind: 'skill'; skill: string }
    | { kind: 'save'; save: 'fort' | 'ref' | 'will' | 'saves' }
    | { kind: 'ability'; ability: AbilityId }
    | { kind: 'stat'; stat: CustomStat };
  /** -20 to 20, never 0. */
  value: number;
  bonusType: BonusType;
}
/** A `combat-options` catalog id. */
export type CombatOptionId = string;
/** `amount` is a whole number or dice such as `2d4` or `1d6+1`. */
export interface OngoingDamage { id: string; label: string; amount: string }
export interface Reminder { id: string; label: string; amount: string }

/** State that changes during play and resets on rest. */
export interface WitchHexCooldown { hexId: string; label: string; untilMinute: number }
export interface WitchHexSession { minute: number; cooldowns: WitchHexCooldown[]; dreamTargets?: string[] }

/** A spell effect on the battlefield. Ends by countdown, charges, dismissal or rest. */
export interface ActiveSpell {
  key: string;
  spellId: string;
  casterLevel: number;
  /** Stored only when the entry has a line with a save. */
  dc?: number;
  by: 'self' | 'ally';
  /** The casting class, for `casting` attacks; set only with `by: 'self'`. */
  classId?: string;
  /** At least 1; absent while concentrating. */
  rounds?: number;
  concentrating?: true;
  charges?: number;
  /** The prepared row that cast it. */
  origin?: { classId: string; index: number };
}

export interface MutagenDose { tier: 'base' | 'greater' | 'grand' | 'true'; scores: ('str' | 'dex' | 'con')[] }
export interface TableSession {
  grit?: { points: number; signatureUsed?: true; noNameRounds?: number };
  alchemist?: { dose?: MutagenDose; active?: MutagenDose & { roundsLeft: number } };
  witchHexes?: WitchHexSession;
  magus?: { enhancement?: { key: string; bonus: number; abilities: string[]; rounds: number }; knowledge?: string[] };
  /** Today's wandering spirit (an option id) and wandering hexes. A rest clears them. */
  shaman?: { wanderingSpirit?: string; wanderingHexes?: string[] };
  damage: number;
  nonlethal: number;
  temp: number;
  /** Ids from `conditions` documents. */
  effects: string[];
  custom: CustomModifier[];
  /** Feature id → amount spent. */
  spentUses: Record<string, number>;
  /** Class id → used slots per spell level (index = level). */
  slotsUsed: Record<string, number[]>;
  /** At most 10 000 characters. */
  notes: string;
  /** Rounds left (≥ 1), keyed by a condition id, `custom:<id>` or `ongoing:<id>`. */
  rounds?: Record<string, number>;
  /** Damage each turn for per-turn conditions such as bleed (≥ 1). */
  amounts?: Record<string, number>;
  ongoing?: OngoingDamage[];
  reminders?: Reminder[];
  /** Absent when not in combat. */
  encounter?: { round: number; acted: boolean };
  /** Turns started this encounter, kept only while an item activation needs them. The turn is open until End my turn or the next Start my turn. */
  activationTurn?: { turn: number; open?: true };
  itemActivations?: ActivationRecord[];
  activeSpells?: ActiveSpell[];
  /** A staff took a charge from this caster since the last rest. */
  rechargedToday?: true;
  /** Entry key and power → confirmed event keys, to reject a duplicate submission. */
  activationEvents?: Record<string, string[]>;
  /** Absent means off. */
  options?: Record<CombatOptionId, 'turn' | 'kept'>;
  /** State id → rounds spent in the current activation. */
  stateRounds?: Record<string, number>;
  difficultTerrain?: boolean;
  /** The companion's damage. Absent when it has taken none. */
  companion?: { damage: number; nonlethal: number };
  /**
   * Absent when not riding. `move` is what the mount does this turn; absent means up to its speed. `key` names an owned
   * animal in the inventory and is set only with `mount: 'other'`.
   */
  mounted?: { mount: 'companion' | 'other'; key?: string; speed?: number; move?: 'double' | 'run' };
  /** Poisons affecting the character. They last through rest and the end of an encounter. */
  afflictions?: Affliction[];
  /** Ability damage and drain, 1 to 99 per ability. */
  abilityDamage?: Partial<Record<AbilityId, number>>;
  abilityDrain?: Partial<Record<AbilityId, number>>;
}
export function emptySession(): TableSession {
  return { damage: 0, nonlethal: 0, temp: 0, effects: [], custom: [], spentUses: {}, slotsUsed: {}, notes: '' };
}

export type CraftForm = 'potion' | 'scroll' | 'wand';
export interface MagicProject {
  kind: 'magic';
  id: string;
  /** ISO timestamp. */
  startedAt: string;
  form: CraftForm;
  classId: string;
  spellId: string;
  /** The crafter's class level for the spell, 0 to 9. */
  spellLevel: number;
  casterLevel: number;
  /** Scrolls only. */
  spellKind?: 'arcane' | 'divine';
  accelerated: boolean;
  /** Market price in cp, without components. */
  basePrice: number;
  /** Costly material components in cp (already ×50 for a wand). */
  componentCp: number;
  /** cp paid at the start: floor(basePrice / 2) + componentCp. */
  materialsCp: number;
  hoursNeeded: number;
  hoursDone: number;
  days: number;
}
export interface AlchemyProject {
  kind: 'alchemy';
  id: string;
  startedAt: string;
  itemId: string;
  /** 1 to 99. */
  quantity: number;
  /** price × quantity, cp. */
  targetCp: number;
  progressCp: number;
  /** floor(targetCp / 3), the original cost. */
  originalMaterialsCp: number;
  /** Total paid, including replacements. */
  materialsCp: number;
  checks: number;
}
export interface GunsmithingProject {
  kind: 'gunsmithing';
  id: string;
  startedAt: string;
  itemId: string;
  /** 1 to 999. */
  quantity: number;
  /** cp paid at the start. */
  materialsCp: number;
  daysNeeded: number;
  daysDone: number;
}
export interface GunsmithUpgradeProject extends Omit<GunsmithingProject, 'kind' | 'quantity' | 'daysNeeded' | 'daysDone'> {
  kind: 'gunsmith-upgrade';
  key: string;
  quantity: 1;
  daysNeeded: 1;
  daysDone: 0;
}
export type CraftProject = MagicProject | AlchemyProject | GunsmithingProject | GunsmithUpgradeProject;
export interface CraftRecord { id: string; at: string; label: string; outcome: 'crafted' | 'failed' | 'cursed' | 'abandoned' }
export interface Crafting { project?: CraftProject; history: CraftRecord[] }

/** The player's picks for an animal companion or mount. Familiars have none. */
export interface CompanionChoices {
  name?: string;
  oracleMount?: 'camel' | 'horse' | 'pony' | 'wolf' | 'dog' | 'boar';
  increases?: AbilityId[];
  feats?: string[];
  tricks?: string[];
  skillRanks?: Record<string, number>;
  /** Take +2 Dex and +2 Con instead of the species' 4th- or 7th-level advancement. */
  dexCon?: true;
}

/** The character as it was when the snapshot was saved, without its own snapshots and homebrew. */
export type SnapshotChoices = Omit<CharacterChoices, 'snapshots' | 'homebrew'>;

export interface CharacterSnapshot {
  id: string;
  /** Trimmed, 1 to 60 characters. */
  name: string;
  /** ISO timestamp. */
  savedAt: string;
  choices: SnapshotChoices;
}

export interface CharacterChoices {
  name: string;
  gender: string;
  handedness: Handedness;
  region: string;
  bio: string;
  alignment: string;
  deityId?: string;
  divineConcept?: string;
  hair: string;
  height: string;
  age: string;
  /** Aging effects. Absent means adult; `age` itself is free text and changes nothing. */
  ageCategory?: AgeCategory;
  eyes: string;
  weight: string;
  generation: AbilityGeneration;
  creationStep: CharacterStep | null;
  raceId: string;
  classId: string;
  favoredClassIds: string[];
  advancement: AdvancementEntry[];
  baseScores: Record<AbilityId, number | null>;
  skillRanks: Record<string, number>;
  picks: Record<string, string[]>;
  /** IDs of toggled states (for example `rage`). Optional so older saved records load unchanged. */
  activeStates?: string[];
  /** Gold and gear. Optional so records saved before the equipment page load unchanged. */
  inventory?: Inventory;
  /** Spell preparation and favorites. Optional so older records load unchanged. */
  /** Play state (hit points, conditions, uses). Optional so older records load unchanged. */
  session?: TableSession;
  /** Crafting projects. Optional so older records load unchanged. */
  crafting?: Crafting;
  /** Picks for the animal companion or mount. */
  companion?: CompanionChoices;
  /** Rules this table plays differently, saved with the character. */
  house?: { freeAmmo?: boolean; fullHpRest?: boolean; firearms?: 'commonplace' | 'everywhere' };
  /** What a tap on a combat option does. Absent means `cycle`. */
  optionTaps?: 'cycle' | 'turn' | 'kept';
  /** Absent means on. */
  trackTurns?: boolean;
  /** Restore gives used components back by default. Absent means on. */
  returnComponents?: boolean;
  /** Skill ids, in the order they were favorited. */
  favoriteSkills?: string[];
  /** Rule choice id → one value per slot, such as `{ "elemental-focus-energy": ["fire"] }`. An empty slot before a filled one is `''`. */
  ruleChoices?: Record<string, string[]>;
  /** Permanent inherent bonuses from books read at the table, in reading order. Optional so older records load unchanged. */
  inherentBonuses?: { itemId: string; ability: AbilityId; value: number }[];
  /** Source ids turned off for this character: bundled manifest ids other than `core`, or homebrew source ids. Absent means all on. */
  disabledSources?: string[];
  /** The character's own homebrew sources, in the order the player created or imported them. */
  homebrew?: HomebrewSource[];
  /** Saved versions of this character, newest first. Absent means none. */
  snapshots?: CharacterSnapshot[];
  spells?: {
    /** Spell ids, in the order they were starred. */
    favorites: string[];
    /** Keyed by class id. Prepared casters only. */
    classes: Record<string, {
      prepared: PreparedSpell[];
      saved: SavedPreparation[];
      /** Id of the saved set the current preparation was loaded from or saved as. */
      basedOn?: string;
    }>;
  };
}
export interface PreparedSpell {
  infused?: true;
  infusion?: { recipient: string; state: 'outstanding' | 'used' | 'discarded' };
  combinedFormulaId?: string;
  /** Prepared with one day's access through Knowledge Pool. */
  knowledgePool?: true;
  /** Spell id cast in this spell's place (a cleric's cure). */
  castAs?: string;
  /** Slot level occupied after metamagic. 0 = orison/cantrip. */
  slotLevel: number;
  spellId: string;
  slot: 'regular' | 'domain' | 'school';
  /** Domain slots: the domain id (e.g. 'sun') the spell comes from. */
  domain?: string;
  /** Metamagic feat ids, in the order chosen. */
  metamagic?: string[];
  /** Heighten Spell: the effective spell level. */
  heightenTo?: number;
  /** Cast today. Cleared by a rest. */
  cast?: boolean;
  /** Materials this cast used up, for Restore. */
  components?: { itemId: string; quantity: number }[];
}
export interface SavedPreparation { id: string; name: string; prepared: PreparedSpell[] }

/** Core Rulebook aging effects, as totals for each category. */
export const ageCategories = [
  { id: 'middle', name: 'Middle age', physical: -1, mental: 1 },
  { id: 'old', name: 'Old', physical: -3, mental: 2 },
  { id: 'venerable', name: 'Venerable', physical: -6, mental: 3 },
] as const;
export type AgeCategory = typeof ageCategories[number]['id'];
const physicalAbilities: ReadonlySet<AbilityId> = new Set(['str', 'dex', 'con']);

/** The name of the first worn wondrous item that cancels the physical age penalties (a Mantle of immortality). */
export function ignoresAgePenalties(catalog: Pick<Catalog, 'items'>, choices: Pick<CharacterChoices, 'inventory'>): string | undefined {
  for (const entry of choices.inventory?.entries ?? []) {
    if (entry.location !== 'equipped') continue;
    const item = catalog.items.find(({ id }) => id === entry.itemId);
    if (item?.type === 'wondrous' && item.effects.some((effect) => effect.kind === 'flag' && effect.flag === 'ignore-age-penalties')) return item.name;
  }
  return undefined;
}

export function ageAdjustment(choices: CharacterChoices, ability: AbilityId, catalog?: Pick<Catalog, 'items'>) {
  const age = ageCategories.find(({ id }) => id === choices.ageCategory);
  if (!age) return 0;
  if (!physicalAbilities.has(ability)) return age.mental;
  if (catalog && ignoresAgePenalties(catalog, choices)) return 0;
  const youthful = choices.advancement.some(({ picks }) =>
    Object.values(picks).some((ids) => ids.includes('alchemist-grand-discovery-eternal-youth')));
  return youthful ? 0 : age.physical;
}

export function createCharacter(catalog?: Pick<Catalog, 'manifests'>): CharacterChoices {
  const disabledSources = catalog?.manifests.filter(({ defaultOff }) => defaultOff).map(({ id }) => id).sort() ?? [];
  return {
    name: '',
    gender: '',
    handedness: '',
    region: '',
    bio: '',
    alignment: '',
    deityId: '',
    divineConcept: '',
    hair: '',
    height: '',
    age: '',
    eyes: '',
    weight: '',
    generation: { method: 'point-buy', budget: 15 },
    creationStep: 'information',
    raceId: '',
    classId: '',
    favoredClassIds: [],
    advancement: [],
    baseScores: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
    skillRanks: {},
    picks: {},
    activeStates: [],
    ...(disabledSources.length ? { disabledSources } : {}),
  };
}

interface AbilityResult {
  base: number | null;
  adjustment: number;
  score: number | null;
  modifier: number | null;
}

/** Total saved ranks per skill: the level 1 rank plus every rank bought at an advancement level. */
export function savedSkillRanks(choices: Pick<CharacterChoices, 'skillRanks' | 'advancement'>): Record<string, number> {
  const total: Record<string, number> = {};
  for (const [id, rank] of Object.entries(choices.skillRanks ?? {})) if (rank === 1) total[id] = 1;
  for (const entry of choices.advancement ?? []) {
    for (const [id, rank] of Object.entries(entry.skillRanks ?? {})) {
      if (Number.isInteger(rank) && rank >= 0) total[id] = (total[id] ?? 0) + rank;
    }
  }
  return total;
}

export function evaluateCharacter(catalog: Catalog, choices: CharacterChoices) {
  const generation = evaluateAbilityGeneration(choices);
  const issues: CharacterIssue[] = [...generation.issues];
  function issue(field: string, message: string) {
    issues.push({ field, message });
  }

  const race = catalog.races.find(({ id }) => id === choices.raceId);
  const characterClass = catalog.classes.find(({ id }) => id === choices.classId);
  const deity = catalog.deities.find(({ id }) => id === choices.deityId);
  const alignmentRestriction = deity ? `${deity.name} accepts these alignments: ${deity.allowedAlignments.join(', ')}.` : '';
  const alignmentOptions = alignments.map((alignment) => ({
    alignment,
    reason: alignment && deity && !deity.allowedAlignments.includes(alignment) ? alignmentRestriction : undefined,
  }));
  const profileReminders: CharacterIssue[] = [];
  if (!choices.name.trim()) profileReminders.push({ field: 'name', message: 'Enter a character name.' });
  if (!choices.gender.trim()) profileReminders.push({ field: 'gender', message: 'Enter a gender.' });
  if (!choices.handedness) profileReminders.push({ field: 'handedness', message: 'Choose a handedness.' });
  const optionalDetails: CharacterIssue[] = [
    ['deity', choices.deityId, 'Choose a deity'],
    ['alignment', choices.alignment, 'Choose an alignment'],
    ['region', choices.region, 'Add a region'],
    ['bio', choices.bio, 'Add a bio'],
    ['age', choices.age, 'Add an age'],
    ['hair', choices.hair, 'Add hair details'],
    ['height', choices.height, 'Add a height'],
    ['eyes', choices.eyes, 'Add eye details'],
    ['weight', choices.weight, 'Add a weight'],
  ].flatMap(([field, value, message]) => value?.trim() ? [] : [{ field: field!, message: message! }]);
  const optionalConflicts: CharacterIssue[] = [];
  if (choices.deityId && !deity) {
    optionalConflicts.push({ field: 'deity', message: turnedOffMessage(catalog, ['deities'], choices.deityId) ?? 'Choose a deity from the current catalog or clear this choice.' });
  }
  if (deity && choices.alignment && !deity.allowedAlignments.includes(choices.alignment as typeof deity.alignment)) {
    optionalConflicts.push({ field: 'alignment', message: alignmentRestriction });
  }
  if (!race) issue('race', choices.raceId ? turnedOffMessage(catalog, ['races'], choices.raceId) ?? 'Choose a race from the current catalog.' : 'Choose a race.');
  if (!characterClass) issue('class', choices.classId ? turnedOffMessage(catalog, ['classes'], choices.classId) ?? 'Choose a class from the current catalog.' : 'Choose a class.');
  if (characterClass?.prestige) issue('class', `${characterClass.name} can't be a starting class.`);

  const favored = favoredClasses(choices);
  const traits = alternateTraits(catalog, choices.raceId, choices.picks);
  const favoredLimit = favoredClassLimit(race, traits.replaced);
  const namedFavored = favored.filter((id) => catalog.classes.some((entry) => entry.id === id && !entry.prestige));
  if (characterClass && (namedFavored.length !== favoredLimit || new Set(namedFavored).size !== favoredLimit)) {
    issue('favored-classes', favoredLimit === 1 ? 'Choose a favored class.' : 'Choose a second favored class.');
  }
  if (characterClass && !choices.advancement.length) {
    const restriction = classEligibility(catalog, characterClass, choices.alignment, choices.deityId, choices.divineConcept);
    if (restriction) issues.push(restriction);
  }
  const choiceEvaluator = makeChoiceEvaluator(catalog, oldLevelPicks(choices), {
    race, characterClass, favoredAtStart: Boolean(characterClass && favored.includes(characterClass.id)), traits,
    activeStates: choices.activeStates ?? [], skillRanks: savedSkillRanks(choices),
  });
  const automaticEffects: SourcedEffect[] = [
    ...raceEffects(race, traits.replaced).map((effect) => ({ effect, source: race!.name })),
    ...(characterClass?.effects ?? []).map((effect) => ({ effect, source: characterClass!.name })),
  ];
  const adjustments = [...automaticEffects.map(({ effect }) => effect), ...choiceEvaluator.adjustments].filter(
    (effect) => effect.kind === 'ability-adjustment',
  );
  const scores = {} as Record<AbilityId, AbilityResult>;
  for (const ability of abilities) {
    const base = choices.baseScores[ability];
    const adjustment = adjustments.reduce((sum, effect) => effect.ability === ability ? sum + effect.value : sum, ageAdjustment(choices, ability, catalog));
    // No penalty takes a score below 1.
    const score = base !== null && generation.validAbilities.has(ability) ? Math.max(1, base + adjustment) : null;
    scores[ability] = { base, adjustment, score, modifier: score === null ? null : Math.floor((score - 10) / 2) };
  }

  const intelligence = scores.int.modifier;
  const rules = startingRuleContext(catalog, choices, scores, [], new Set(traits.optionIds));
  // Feats and items can add choices; the final progression knows every owned effect, so settle over a few passes.
  let outside = rules.owned ?? [];
  let oracleFeatures: ReadonlySet<string> | undefined;
  let result: { evaluated: ReturnType<typeof choiceEvaluator.finish>; skillBudget: number | null; spentRanks: number;
    inactiveSkills: [string, number][]; grants: ReturnType<typeof startingLevelGrants>;
    progression: ReturnType<typeof characterProgression> } | undefined;
  let pass = 0;
  for (;; pass++) {
    const evaluated = choiceEvaluator.finish(scores, oracleFeatures ? { ...rules, features: oracleFeatures } : rules, outside);
    const effects = [...automaticEffects, ...evaluated.effects];
    const passIssues: CharacterIssue[] = [];
    // A feat arrives through its pick and through the owned list; each effect counts once.
    const ranksFrom = [...new Set([...effects.map(({ effect }) => effect), ...outside.map(({ effect }) => effect)])];
    const skillBudget = characterClass && intelligence !== null
      ? Math.max(1, characterClass.skillRanks + intelligence) + ranksFrom.reduce((sum, effect) => effect.kind === 'skill-ranks' ? sum + effect.value : sum, 0)
      : null;
    const spentRanks = Object.values(choices.skillRanks).reduce(
      (sum, rank) => sum + (Number.isInteger(rank) && rank > 0 ? rank : 0), 0,
    );
    if (skillBudget !== null && spentRanks !== skillBudget) {
      const remaining = skillBudget - spentRanks;
      passIssues.push({ field: 'skills', message: remaining > 0
        ? `Assign ${remaining} more skill ${remaining === 1 ? 'rank' : 'ranks'}.`
        : `Remove ${-remaining} skill ${remaining === -1 ? 'rank' : 'ranks'} to stay within your budget.` });
    }
    const knownSkills = new Set(catalog.skills.map(({ id }) => id));
    const inactiveSkills = Object.entries(choices.skillRanks).filter(([id, rank]) => !knownSkills.has(id) && rank !== 0);
    for (const [id] of inactiveSkills) passIssues.push({ field: `skill:${id}`, message: turnedOffMessage(catalog, ['skills'], id, 'Remove the rank') ?? `Remove the rank in unavailable skill ${id}.` });
    const validRanks: Record<string, number> = {};
    for (const [id, rank] of Object.entries(choices.skillRanks)) {
      if (!knownSkills.has(id)) continue;
      if (rank !== 0 && rank !== 1) passIssues.push({ field: `skill:${id}`, message: 'At level 1, use zero or one rank.' });
      if (rank === 1 && skillBudget !== null && spentRanks <= skillBudget) validRanks[id] = 1;
    }
    const featSlots = evaluated.choiceGroups.flatMap(({ slots }) => slots.flatMap((slot) =>
      slot.featCategory ? slot.selected.filter(({ effective }) => effective).map(({ id }) => ({ id, grantId: slot.id })) : [],
    ));
    // Traits, their choices and the Ultimate Campaign drawback behind an extra trait take effect as selected options.
    // Alternate racial trait picks count too, so their granted and equivalent feats meet level-1 feat prerequisites.
    const traitIds = ['character-traits', 'character-trait-choices', 'alternate-trait-choices', 'drawbacks'].flatMap((groupId) =>
      evaluated.choiceGroups.find(({ id }) => id === groupId)?.slots
        .flatMap(({ selected }) => selected.filter(({ effective }) => effective).map(({ id }) => id)) ?? []);
    traitIds.push(...traits.optionIds);
    const starting: StartingState = { abilities: scores, effects, skillRanks: validRanks, featSlots, traitIds };
    const grants = startingLevelGrants(catalog, choices, starting, pass ? outside : []);
    const progression = characterProgression(catalog, choices, starting, grants);
    const oracleChannel = !oracleFeatures && characterClass?.id === 'oracle'
      && ['oracle-revelation-life-channel', 'oracle-revelation-bones-undead-servitude'].some((id) => grants.features.has(id));
    if (pass < 2 && (oracleChannel || !sameAllowance(extraAllowance(outside), extraAllowance(progression.owned))
      || rankBonus(outside) !== rankBonus(progression.owned))) {
      if (oracleChannel) oracleFeatures = grants.features;
      outside = progression.owned;
      continue;
    }
    issues.push(...passIssues);
    result = { evaluated, skillBudget, spentRanks, inactiveSkills, grants, progression };
    break;
  }
  const { evaluated, spentRanks, inactiveSkills, grants, progression } = result!;
  const mechanicalIssues = [...issues, ...evaluated.issues, ...grants.issues, ...progression.state.issues,
    ...spellIssues(catalog, choices, progression), ...inventoryIssues(catalog, choices), ...ruleChoiceIssues(progression.ruleChoices)];
  const groups = new Map(evaluated.choiceGroups.map((group) => [group.id, group]));
  if (grants.favoredSpellReason) {
    const favored = groups.get('favored-benefit')?.slots.find(({ id }) => id === 'favored-benefit');
    for (const option of favored?.options ?? []) {
      if (option.id === 'apg-favored-human-oracle') option.reason = grants.favoredSpellReason;
    }
    for (const option of favored?.selected ?? []) {
      if (option.id === 'apg-favored-human-oracle') {
        option.reason = grants.favoredSpellReason;
        option.effective = false;
      }
    }
  }
  for (const group of grants.groups) {
    const existing = groups.get(group.id);
    groups.set(group.id, existing ? {
      ...existing, slots: [...existing.slots, ...group.slots],
      used: existing.used + group.used, allowed: existing.allowed + group.allowed, reason: group.reason,
    } : group);
  }
  const skills = progression.skills.map((skill) => ({
    ...skill, rank: choices.advancement.length ? skill.rank : choices.skillRanks[skill.id] ?? 0,
  }));
  const languages = {
    ...evaluated.languages,
    automatic: [...new Set([...evaluated.languages.automatic, ...progression.automaticLanguages])],
  };
  return {
    complete: mechanicalIssues.length === 0,
    generation,
    issues: [...mechanicalIssues, ...profileReminders],
    mechanicalIssues,
    profileReminders,
    optionalDetails,
    optionalConflicts,
    totalLevel: progression.totalLevel,
    classBreakdown: progression.classBreakdown,
    progression,
    race,
    characterClass,
    deity,
    alignmentOptions,
    alignmentRestriction,
    abilities: progression.state.scores,
    currentAbilities: progression.currentAbilities,
    baseSaves: progression.baseSaves,
    abilityEffects: progression.abilityEffects,
    abilitySources: progression.abilitySources,
    saveAbilities: progression.saveAbilities,
    saveParts: progression.saveParts,
    baseline: progression.baseline,
    equipment: progression.equipment,
    optionContext: progression.optionContext,
    proficiencies: progression.proficiencies,
    stats: progression.stats,
    conditionals: progression.conditionals,
    defenses: progression.defenses,
    features: progression.features,
    states: progression.states,
    stateChoices: progression.stateChoices,
    startingSkills: { budget: result!.skillBudget, spent: spentRanks },
    skillBudget: progression.skillBudget,
    spentRanks: choices.advancement.length ? progression.spentRanks : spentRanks,
    skills,
    inactiveSkills,
    choiceGroups: [...groups.values()],
    languages,
  };
}

export function applyChoice(choices: CharacterChoices, result: ReturnType<typeof evaluateCharacter>, command: ChoiceCommand) {
  return changePicks(choices.picks, result.choiceGroups, command);
}

/** Favored class ids after the starting class changes from `previous` to `next`. */
export function favoredAfterClassChange(ids: string[], previous: string, next: string): string[] {
  if (!ids.length || ids[0] !== previous) return ids; // empty, or legacy explicit choice: keep
  const second = ids[1];
  return !second || second === next ? [] : [next, second];
}

/** Sets the half-elf second favored class; '' clears it. */
export function withSecondFavored(classId: string, second: string): string[] {
  return second && second !== classId ? [classId, second] : [];
}
