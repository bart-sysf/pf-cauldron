import type { AbilityId, Catalog, Companion, CompanionAttack, CompanionSize, CompanionSpeed } from '../catalog/types';
import type { CharacterChoices, CompanionChoices, evaluateCharacter } from './character';
import { optionDetail } from './choices';
import { companionTricks } from './companion-tricks';

export type CompanionKind = 'animal' | 'mount' | 'familiar';
type Result = ReturnType<typeof evaluateCharacter>;
type Maneuver = NonNullable<Companion['speed']['flyManeuver']>;

export interface CompanionAttackView {
  name: string; count: number; bonus: number; damage: string | null; note?: string;
  secondary: boolean; ranged: boolean; touch: boolean; or: boolean;
  /** The finished line, for example `2 claws +5 (1d2-4)`. */
  text: string;
}

export interface CompanionView {
  entryId: string; optionId: string; kind: CompanionKind; label: string; subLabel: string;
  name: string; species: string; classId: string; className: string; classLevel: number;
  /** Effective level: the class levels that grant this companion added together (a ranger counts as level minus 3), plus Boon Companion. */
  level: number;
  /** Each contributing class with its level, such as `Druid 4`, in class order, then any Boon Companion increase. */
  levelParts: string[];
  /** The species' advancement level, for animal companions and mounts that have one. */
  advancementLevel?: 4 | 7;
  /** Whether the +2 Dex and +2 Con option replaces the advancement. */
  dexCon: boolean;
  hd: number; bab: number; size: CompanionSize;
  speed: Companion['speed'];
  abilities: Record<AbilityId, { score: number; modifier: number }>;
  hp: number; ac: number; touchAc: number; flatFootedAc: number; initiative: number;
  saves: { fort: number; ref: number; will: number };
  cmb: number; cmd: number; sr?: number;
  attacks: CompanionAttackView[];
  special: string[];
  skills: { id: string; name: string; ranks: number; total: number }[];
  feats: { id: string; name: string }[];
  allowance?: {
    skills: number; feats: number; bonusTricks: number; tricks: number; increases: number;
    allowedFeats: string[]; allowedSkills: string[];
  };
  masterBenefit?: string;
  issues: string[];
}

export { companionTricks };

const row = (hd: number, bab: number, fort: number, ref: number, will: number, skills: number, feats: number, natural: number,
  strDex: number, tricks: number) => ({ hd, bab, fort, ref, will, skills, feats, natural, strDex, tricks });
/** Animal companion progression by effective level (index = level - 1). */
export const companionProgression: readonly ReturnType<typeof row>[] = [
  row(2, 1, 3, 3, 0, 2, 1, 0, 0, 1), row(3, 2, 3, 3, 1, 3, 2, 0, 0, 1), row(3, 2, 3, 3, 1, 3, 2, 2, 1, 2),
  row(4, 3, 4, 4, 1, 4, 2, 2, 1, 2), row(5, 3, 4, 4, 1, 5, 3, 2, 1, 2), row(6, 4, 5, 5, 2, 6, 3, 4, 2, 3),
  row(6, 4, 5, 5, 2, 6, 3, 4, 2, 3), row(7, 5, 5, 5, 2, 7, 4, 4, 2, 3), row(8, 6, 6, 6, 2, 8, 4, 6, 3, 4),
  row(9, 6, 6, 6, 3, 9, 5, 6, 3, 4), row(9, 6, 6, 6, 3, 9, 5, 6, 3, 4), row(10, 7, 7, 7, 3, 10, 5, 8, 4, 5),
  row(11, 8, 7, 7, 3, 11, 6, 8, 4, 5), row(12, 9, 8, 8, 4, 12, 6, 8, 4, 5), row(12, 9, 8, 8, 4, 12, 6, 10, 5, 6),
  row(13, 9, 8, 8, 4, 13, 7, 10, 5, 6), row(14, 10, 9, 9, 4, 14, 7, 10, 5, 6), row(15, 11, 9, 9, 5, 15, 8, 12, 6, 7),
  row(15, 11, 9, 9, 5, 15, 8, 12, 6, 7), row(16, 12, 10, 10, 5, 16, 8, 12, 6, 7),
];

interface Contribution { classId: string; bondId?: string; offset: number }
interface CompanionSource {
  grantId: string;
  kind: CompanionKind;
  classId: string;
  contributions: readonly Contribution[];
  subLabel?: string;
  divine?: true;
}

const animalContributions = [
  { classId: 'druid', bondId: 'druid-bond-companion', offset: 0 },
  { classId: 'druid', bondId: 'druid-bond-animal', offset: -3 },
  { classId: 'ranger', bondId: 'ranger-bond-animal', offset: -3 },
  { classId: 'cleric', bondId: 'cleric-domain-animal', offset: -3 },
  { classId: 'inquisitor', bondId: 'inquisitor-domain-animal', offset: -3 },
];
const familiarContributions = [
  { classId: 'wizard', bondId: 'wizard-bond-familiar', offset: 0 },
  { classId: 'sorcerer', bondId: 'sorcerer-bond-familiar', offset: 0 },
  { classId: 'magus', bondId: 'magus-arcana-familiar', offset: 0 },
  { classId: 'witch', bondId: 'witch-familiar-bond', offset: 0 },
  { classId: 'shaman', bondId: 'shaman-spirit-animal', offset: 0 },
];
const sources: readonly CompanionSource[] = [
  { grantId: 'druid-companion', kind: 'animal', classId: 'druid', contributions: animalContributions },
  { grantId: 'ranger-companion', kind: 'animal', classId: 'ranger', contributions: animalContributions },
  { grantId: 'cleric-companion', kind: 'animal', classId: 'cleric', contributions: animalContributions },
  { grantId: 'inquisitor-companion', kind: 'animal', classId: 'inquisitor', contributions: animalContributions },
  { grantId: 'druid-domain-companion', kind: 'animal', classId: 'druid', contributions: animalContributions },
  {
    grantId: 'paladin-mount', kind: 'mount', classId: 'paladin', subLabel: 'Divine bond mount', divine: true,
    contributions: [{ classId: 'paladin', bondId: 'paladin-bond-mount', offset: 0 }],
  },
  { grantId: 'wizard-familiar', kind: 'familiar', classId: 'wizard', contributions: familiarContributions },
  { grantId: 'sorcerer-familiar', kind: 'familiar', classId: 'sorcerer', contributions: familiarContributions },
  { grantId: 'magus-familiar', kind: 'familiar', classId: 'magus', contributions: familiarContributions },
  { grantId: 'witch-familiar', kind: 'familiar', classId: 'witch', contributions: familiarContributions },
  { grantId: 'shaman-spirit-animal', kind: 'familiar', classId: 'shaman', contributions: familiarContributions },
  {
    grantId: 'cavalier-mount', kind: 'mount', classId: 'cavalier', subLabel: 'Cavalier mount',
    contributions: [{ classId: 'cavalier', offset: 0 }],
  },
  {
    grantId: 'samurai-mount', kind: 'mount', classId: 'samurai', subLabel: 'Samurai mount',
    contributions: [{ classId: 'samurai', offset: 0 }],
  },
];
const oracleBond = 'oracle-revelation-nature-bonded-mount';
const oracleSource: CompanionSource = {
  grantId: 'oracle-bonded-mount', kind: 'mount', classId: 'oracle', subLabel: 'Oracle bonded mount',
  contributions: [{ classId: 'oracle', offset: 0 }],
};
export const oracleMountIds = ['camel', 'horse', 'pony', 'wolf', 'dog', 'boar'] as const satisfies
  readonly NonNullable<CompanionChoices['oracleMount']>[];
const kindLabels: Record<CompanionKind, { label: string; subLabel: string }> = {
  animal: { label: 'Companion', subLabel: 'Animal companion' },
  mount: { label: 'Mount', subLabel: 'Mount' },
  familiar: { label: 'Familiar', subLabel: 'Familiar' },
};
const abilityOrder: AbilityId[] = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
const increaseLevels = [4, 9, 14, 20];
const sizeOrder = ['fine', 'diminutive', 'tiny', 'small', 'medium', 'large', 'huge', 'gargantuan', 'colossal'];
const armorSize: Record<CompanionSize, number> = { diminutive: 4, tiny: 2, small: 1, medium: 0, large: -1 };
const specialSize: Record<CompanionSize, number> = { diminutive: -4, tiny: -2, small: -1, medium: 0, large: 1 };
const stealthSize: Record<CompanionSize, number> = { diminutive: 12, tiny: 8, small: 4, medium: 0, large: -4 };
const flySize: Record<CompanionSize, number> = { diminutive: 6, tiny: 4, small: 2, medium: 0, large: -2 };
const maneuverBonus: Record<Maneuver, number> = { clumsy: -8, poor: -4, average: 0, good: 4, perfect: 8 };
const classSkills = ['acrobatics', 'climb', 'fly', 'perception', 'stealth', 'swim'];
const simpleSkills = [...classSkills, 'escape-artist', 'intimidate', 'survival'];
const simpleFeats = ['acrobatic', 'agile-maneuvers', 'armor-proficiency-light', 'armor-proficiency-medium', 'armor-proficiency-heavy',
  'athletic', 'blind-fight', 'combat-reflexes', 'diehard', 'dodge', 'endurance', 'great-fortitude', 'improved-bull-rush',
  'improved-initiative', 'improved-overrun', 'intimidating-prowess', 'iron-will', 'lightning-reflexes', 'mobility', 'power-attack',
  'run', 'spring-attack', 'stealthy', 'toughness', 'weapon-finesse'];

const modifier = (score: number) => Math.floor((score - 10) / 2);
const signed = (value: number) => value < 0 ? String(value) : `+${value}`;
const plural = (name: string) => name === 'Hoof' ? 'hooves' : `${name.toLowerCase()}s`;
const count = (value: number, noun: string) => `${value} ${noun}${value === 1 ? '' : 's'}`;

/** Dice with the signed bonus, for example `1d6+1` or `1d3-4`; flat damage adds the bonus, at least 1. Null without damage. */
export function companionDamageText(dice: string | undefined, bonus: number): string | null {
  if (!dice) return null;
  if (/^\d+$/.test(dice)) return String(Math.max(1, Number(dice) + bonus));
  return bonus ? `${dice}${signed(bonus)}` : dice;
}

/** A rider can use a mount that walks and is larger than the rider. */
export function canRide(view: CompanionView | null, riderSize: string): boolean {
  if (!view || view.kind === 'familiar' || view.speed.land <= 0) return false;
  const rider = sizeOrder.indexOf(riderSize);
  return sizeOrder.indexOf(view.size) > (rider < 0 ? sizeOrder.indexOf('medium') : rider);
}

interface Block {
  size: CompanionSize; speed: CompanionSpeed; abilities: Record<AbilityId, number>; naturalArmor: number; attacks: CompanionAttack[]; special: string[];
}

/** The entry's stat block after the 4th or 7th level advancement, or after +2 Dex and +2 Con taken instead of it. */
function advanced(entry: Companion, level: number, dexCon = false): Block {
  const reached = entry.advancement && level >= entry.advancement.level ? entry.advancement : undefined;
  const advancement = dexCon ? undefined : reached;
  const abilities = { ...entry.abilities };
  for (const id of abilityOrder) abilities[id] += advancement?.abilities[id] ?? 0;
  if (dexCon && reached) { abilities.dex += 2; abilities.con += 2; }
  const replaced = new Set(advancement?.replaces ?? []);
  return {
    size: advancement?.size ?? entry.size, speed: { ...entry.speed, ...advancement?.speed }, abilities,
    naturalArmor: entry.naturalArmor + (advancement?.naturalArmor ?? 0),
    attacks: advancement?.attacks ?? entry.attacks,
    special: [...entry.special.filter((item) => !replaced.has(item)), ...(advancement?.special ?? [])],
  };
}

interface AttackRules {
  bab: number; str: number; dex: number; size: CompanionSize; finesse: boolean; hd: number; con: number; level: number; animal: boolean;
  attackBonus?: number; damageBonus?: number;
}

export function attackViews(attacks: CompanionAttack[], rules: AttackRules): CompanionAttackView[] {
  const sizeBonus = armorSize[rules.size];
  const natural = attacks.filter((attack) => !attack.or && !attack.ranged);
  const total = natural.reduce((sum, attack) => sum + attack.count, 0);
  const multiattack = rules.animal && rules.level >= 9;
  const grouped = multiattack && total >= 3;
  const extra = multiattack && !grouped ? natural.find((attack) => !attack.secondary) : undefined;
  const dc = 10 + Math.floor(rules.hd / 2) + rules.con;
  const meleeAbility = rules.finesse ? Math.max(rules.str, rules.dex) : rules.str;
  const views: CompanionAttackView[] = [];
  const add = (attack: CompanionAttack, name: string, bonus: number, damageBonus: number, countOverride?: number) => {
    bonus += rules.attackBonus ?? 0;
    damageBonus += rules.damageBonus ?? 0;
    const attackCount = countOverride ?? attack.count;
    const damage = companionDamageText(attack.damage, damageBonus);
    const note = attack.note?.replaceAll('{dc}', String(dc));
    const inner = [damage, note].filter(Boolean).join(' ');
    const label = attackCount > 1 ? `${attackCount} ${plural(name)}` : name;
    const line = `${label} ${signed(bonus)}${inner ? ` (${inner})` : ''}`;
    views.push({
      name, count: attackCount, bonus, damage, ...(note ? { note } : {}), secondary: Boolean(attack.secondary),
      ranged: Boolean(attack.ranged), touch: Boolean(attack.touch), or: Boolean(attack.or), text: attack.or ? `or ${line}` : line,
    });
  };
  for (const attack of attacks) {
    if (attack.ranged) { add(attack, attack.name, rules.bab + rules.dex + sizeBonus, rules.str); continue; }
    const single = rules.animal && !extra && (attack.or || total === 1);
    const penalty = attack.secondary ? (grouped ? 2 : 5) : 0;
    const damageBonus = attack.secondary ? (rules.str > 0 ? Math.floor(rules.str / 2) : rules.str)
      : single ? Math.floor(rules.str * 1.5) : rules.str;
    add(attack, attack.name, rules.bab + meleeAbility + sizeBonus - penalty, damageBonus);
  }
  if (extra) {
    add(extra, `${extra.name} (multiattack)`, rules.bab + meleeAbility + sizeBonus - 5, rules.str, 1);
  }
  return views;
}

const progressionSpecials = (level: number) => [
  'Link', 'Share spells',
  ...(level >= 15 ? ['Improved evasion'] : level >= 3 ? ['Evasion'] : []),
  ...(level >= 6 ? ['Devotion (+4 morale on Will saves against enchantments)'] : []),
  ...(level >= 9 ? ['Multiattack'] : []),
];

/** Skill Focus and similar bonuses apply once per matching feat id. */
function skillTotal(args: {
  abilityMod: number; ranks: number; classSkill: boolean; size: CompanionSize; id: string; maneuver: Maneuver; focus: boolean; racial?: number;
}) {
  const { id, size } = args;
  const sizePart = id === 'stealth' ? stealthSize[size] : id === 'fly' ? flySize[size] + maneuverBonus[args.maneuver] : 0;
  const focus = args.focus ? (args.ranks >= 10 ? 6 : 3) : 0;
  return args.abilityMod + args.ranks + (args.classSkill && args.ranks > 0 ? 3 : 0) + sizePart + focus + (args.racial ?? 0);
}

function companionSource(catalog: Catalog, result: Result) {
  const owned = result.progression.ownedFeatureIds;
  for (const source of sources) {
    const option = catalog.choiceOptions.find((candidate) => candidate.grantId === source.grantId && owned.has(candidate.id));
    if (!option) continue;
    const entry = catalog.companions.find(({ optionIds }) => optionIds.includes(option.id));
    const classLevel = result.classBreakdown.find(({ id }) => id === source.classId)?.level ?? 0;
    const horseMaster = source.classId === 'cavalier' && result.progression.ownedFeatIds.has('horse-master');
    const parts = result.classBreakdown.flatMap(({ id, name, level: classLevel }) => {
      // A class with several bonds (a druid's nature bond companion or Animal domain) counts its best one.
      const shares = source.contributions.filter(({ classId, bondId }) => classId === id && (!bondId || owned.has(bondId)));
      const value = horseMaster ? classLevel
        : Math.max(0, ...shares.map(({ offset }) => classLevel + offset));
      return value > 0 ? [{ name, classLevel, value }] : [];
    });
    const level = Math.min(20, parts.reduce((sum, { value }) => sum + value, 0));
    if (!entry || level < 1) return null;
    return { source, option, entry, classLevel, level, levelParts: parts.map(({ name, classLevel }) => `${name} ${classLevel}`) };
  }
  return null;
}

export function oracleMountOptions(catalog: Catalog, result: Result) {
  if (!result.progression.ownedFeatureIds.has(oracleBond) || companionSource(catalog, result)) return [];
  const level = result.classBreakdown.find(({ id }) => id === 'oracle')?.level ?? 0;
  if (!level) return [];
  const species = result.race?.size === 'small'
    ? [...oracleMountIds.slice(2, 4), ...(level >= 4 ? oracleMountIds.slice(4) : [])]
    : oracleMountIds.slice(0, 2);
  return catalog.companions.filter(({ id }) => species.some((candidate) => candidate === id)
    && catalog.sourceIdByKind.companions[id] === 'core');
}

export function replaceOracleMount(catalog: Catalog, result: Result, current: CompanionChoices, id: string): CompanionChoices | undefined {
  const species = oracleMountIds.find((candidate) => candidate === id);
  if (!species || current.oracleMount === species || !oracleMountOptions(catalog, result).some(({ id }) => id === species)) return;
  return { ...(current.name ? { name: current.name } : {}), oracleMount: species };
}

function oracleCompanion(catalog: Catalog, choices: CharacterChoices, result: Result) {
  const entry = oracleMountOptions(catalog, result).find(({ id }) => id === choices.companion?.oracleMount);
  const option = catalog.choiceOptions.find(({ id }) => id === oracleBond);
  const oracle = result.classBreakdown.find(({ id }) => id === 'oracle');
  return entry && option && oracle ? {
    source: oracleSource, entry, option, classLevel: oracle.level, level: oracle.level, levelParts: [`${oracle.name} ${oracle.level}`],
  } : undefined;
}

/** Boon Companion: the effective level rises by 4, up to the character level (and 20). */
function boonCompanion(result: Result, level: number, levelParts: string[]) {
  if (!result.progression.ownedFeatIds.has('boon-companion')) return { level, levelParts };
  const characterLevel = result.classBreakdown.reduce((sum, { level: classLevel }) => sum + classLevel, 0);
  const boosted = Math.max(level, Math.min(20, characterLevel, level + 4));
  const increase = boosted - level;
  return { level: boosted, levelParts: [...levelParts, `Boon Companion +${increase}${increase < 4 ? ' (capped at character level)' : ''}`] };
}

export function evaluateCompanion(catalog: Catalog, choices: CharacterChoices, result: Result): CompanionView | null {
  const found = companionSource(catalog, result) ?? oracleCompanion(catalog, choices, result);
  if (!found) return null;
  const { source, entry, option, classLevel } = found;
  const { level, levelParts } = boonCompanion(result, found.level, found.levelParts);
  const kind: CompanionKind = source.kind;
  const className = result.classBreakdown.find(({ id }) => id === source.classId)?.name ?? source.classId;
  const picks = choices.companion ?? {};
  const base = {
    entryId: entry.id, optionId: option.id, kind, label: kindLabels[kind].label, subLabel: source.subLabel ?? kindLabels[kind].subLabel,
    name: picks.name?.trim() || entry.name, species: entry.name,
    classId: source.classId, className, classLevel, level, levelParts,
  };
  const dexCon = kind !== 'familiar' && picks.dexCon === true;
  const block = advanced(entry, level, dexCon);
  const maneuver = block.speed.flyManeuver ?? 'average';
  const skillName = (id: string) => catalog.skills.find((skill) => skill.id === id)?.name ?? id;
  const skillAbility = (id: string) => catalog.skills.find((skill) => skill.id === id)?.ability ?? 'int';
  const toAbilities = (scores: Record<AbilityId, number>) =>
    Object.fromEntries(abilityOrder.map((id) => [id, { score: scores[id], modifier: modifier(scores[id]) }])) as CompanionView['abilities'];

  if (kind === 'familiar') {
    const band = Math.ceil(level / 2);
    const scores = { ...block.abilities, int: 5 + band };
    const abilities = toAbilities(scores);
    const size = block.size;
    const bab = result.stats.bab ?? 0;
    const hd = level;
    const natural = block.naturalArmor + band;
    const ac = 10 + abilities.dex.modifier + armorSize[size] + natural;
    const masterSaves = result.progression.baseSaves;
    const save = (own: number, master: number, ability: AbilityId) => Math.max(own, master) + abilities[ability].modifier;
    const sr = level >= 11 ? level + 5 : undefined;
    const special = [
      ...block.special,
      'Alertness (master, while within arm\'s reach)', 'Improved evasion', 'Share spells', 'Empathic link',
      ...(band >= 2 ? ['Deliver touch spells'] : []), ...(band >= 3 ? ['Speak with master'] : []),
      ...(band >= 4 ? ['Speak with animals of its kind'] : []), ...(sr ? [`Spell resistance ${sr}`] : []),
      ...(band >= 7 ? ['Scry on familiar (1/day)'] : []),
      ...((result.classBreakdown.find(({ id }) => id === 'witch')?.level ?? 0) >= 3 ? ['Deliver touch hexes'] : []),
    ];
    if (source.grantId === 'shaman-spirit-animal') {
      const spirit = catalog.choiceOptions.find(({ id, grantId }) => grantId === 'shaman-spirit' && result.progression.ownedFeatureIds.has(id));
      const animal = spirit && catalog.features.find(({ id }) => id === `${spirit.id}-animal`);
      if (spirit && animal) special.push(`Spirit (${spirit.name}): ${animal.summary}`);
    }
    const masterRanks = new Map(result.skills.filter(({ rank }) => rank > 0).map(({ id, rank }) => [id, rank]));
    const familiarClass = [...classSkills.filter((id) => id !== 'fly' || block.speed.fly), ...Object.keys(entry.skills ?? {})];
    const ids = [...new Set([...Object.keys(entry.skills ?? {}), ...familiarClass, ...masterRanks.keys()])]
      .filter((id) => catalog.skills.some((skill) => skill.id === id) && (id !== 'fly' || block.speed.fly));
    const skills = ids.map((id) => {
      const abilityMod = abilities[skillAbility(id) as AbilityId].modifier;
      const racial = entry.racial?.[id] ?? 0;
      const common = { abilityMod, size, id, maneuver, focus: false, racial };
      const own = entry.skills?.[id] ?? skillTotal({ ...common, ranks: 0, classSkill: false });
      const ranks = masterRanks.get(id) ?? 0;
      const master = ranks ? skillTotal({ ...common, ranks, classSkill: classSkills.includes(id) }) : own;
      return { id, name: skillName(id), ranks, total: Math.max(own, master) };
    }).sort((a, b) => a.name.localeCompare(b.name));
    const masterBenefit = optionDetail(catalog, option).join(' ');
    const attackList = attackViews(block.attacks.map(({ secondary: _secondary, ...attack }) => attack), {
      bab, str: abilities.str.modifier, dex: abilities.dex.modifier, size, finesse: true, hd, con: abilities.con.modifier, level, animal: false,
    });
    return {
      ...base, dexCon: false, hd, bab, size, speed: block.speed, abilities,
      hp: Math.floor((result.stats.hp ?? 0) / 2), ac, touchAc: ac - natural, flatFootedAc: ac - Math.max(0, abilities.dex.modifier),
      initiative: abilities.dex.modifier,
      saves: { fort: save(2, masterSaves.fort, 'con'), ref: save(2, masterSaves.ref, 'dex'), will: save(0, masterSaves.will, 'wis') },
      cmb: bab + (size === 'tiny' || size === 'diminutive' ? abilities.dex.modifier : abilities.str.modifier) + specialSize[size],
      cmd: 10 + bab + abilities.str.modifier + abilities.dex.modifier + specialSize[size],
      ...(sr ? { sr } : {}),
      attacks: attackList.length ? attackList : [{
        name: 'No attacks', count: 0, bonus: 0, damage: null, secondary: false, ranged: false, touch: false, or: false, text: 'No attacks',
      }],
      special, skills, feats: [], ...(masterBenefit ? { masterBenefit } : {}), issues: [],
    };
  }

  // Animal companion or mount.
  const progression = companionProgression[level - 1]!;
  const increaseCount = increaseLevels.filter((at) => at <= level).length;
  const requested = (picks.increases ?? []).filter((id): id is AbilityId => abilityOrder.includes(id));
  const scores = { ...block.abilities };
  scores.str += progression.strDex;
  scores.dex += progression.strDex;
  for (const id of requested.slice(0, increaseCount)) scores[id] += 1;
  if (source.divine || source.classId === 'oracle') scores.int = Math.max(scores.int, 6);
  const abilities = toAbilities(scores);
  const size = block.size;
  const hd = progression.hd;
  const bab = progression.bab;
  const issues: string[] = [];
  if (requested.length > increaseCount) issues.push(`Too many ability increases; only the first ${increaseCount} count.`);

  const allowedFeats = scores.int >= 3 ? catalog.feats.map(({ id }) => id)
    : [...simpleFeats, ...simpleSkills.map((id) => `skill-focus-${id}`)].filter((id) => catalog.feats.some((feat) => feat.id === id));
  const allowedSkills = (scores.int >= 3 ? catalog.skills.map(({ id }) => id) : simpleSkills)
    .filter((id) => id !== 'fly' || block.speed.fly);
  const chosenFeats = (picks.feats ?? []).filter((id) => catalog.feats.some((feat) => feat.id === id));
  const featName = (id: string) => catalog.feats.find((feat) => feat.id === id)?.name ?? id;
  const effectiveFeats = new Set(chosenFeats.slice(0, progression.feats).filter((id) => allowedFeats.includes(id)));
  if (chosenFeats.length > progression.feats) issues.push(`Remove ${count(chosenFeats.length - progression.feats, 'feat')}; this companion has ${progression.feats}.`);
  for (const id of chosenFeats) if (!allowedFeats.includes(id)) issues.push(`${featName(id)} isn't available to this companion.`);

  const ranks = Object.entries(picks.skillRanks ?? {}).filter(([id, value]) => allowedSkills.includes(id) && value > 0);
  const spent = ranks.reduce((sum, [, value]) => sum + value, 0);
  if (spent > progression.skills) issues.push(`Remove ${count(spent - progression.skills, 'skill rank')}; this companion has ${progression.skills}.`);
  const trickCap = 3 * scores.int + progression.tricks;
  const tricks = (picks.tricks ?? []).filter((id) => companionTricks.some((trick) => trick.id === id));
  if (tricks.length > trickCap) issues.push(`Remove ${count(tricks.length - trickCap, 'trick')}; this companion knows at most ${trickCap}.`);

  const has = (id: string) => effectiveFeats.has(id);
  const natural = block.naturalArmor + progression.natural;
  const dodge = has('dodge') ? 1 : 0;
  const ac = 10 + abilities.dex.modifier + armorSize[size] + natural + dodge;
  const saveOf = (own: number, ability: AbilityId, feat: string) => own + abilities[ability].modifier + (has(feat) ? 2 : 0);
  const rankOf = new Map(ranks.map(([id, value]) => [id, Math.min(value, hd)]));
  const skills = allowedSkills.map((id) => {
    const rank = rankOf.get(id) ?? 0;
    return {
      id, name: skillName(id), ranks: rank,
      total: skillTotal({
        abilityMod: abilities[skillAbility(id) as AbilityId].modifier, ranks: rank, classSkill: classSkills.includes(id), size, id, maneuver,
        focus: has(`skill-focus-${id}`),
      }),
    };
  });
  const nonDivineMount = source.classId === 'cavalier' || source.classId === 'samurai';
  const special = nonDivineMount
    ? [...new Set([...block.special, ...progressionSpecials(level).filter((entry) => entry !== 'Share spells'),
      'Combat trained', 'Light Armor Proficiency'])]
    : [...block.special, ...progressionSpecials(level)];
  let sr: number | undefined;
  if (source.divine) {
    if (classLevel >= 11) {
      const resist = hd >= 11 ? 15 : 10;
      const reduction = hd >= 11 ? '10/evil' : '5/evil';
      special.push(`Celestial: darkvision 60 ft., resist acid, cold and electricity ${resist}, DR ${reduction}, smite evil 1/day (+${Math.max(0, abilities.cha.modifier)} attack, +${hd} damage against an evil foe)`);
    }
    if (classLevel >= 15) { sr = classLevel + 11; special.push(`Spell resistance ${sr}`); }
  }
  const attackList = attackViews(block.attacks, {
    bab, str: abilities.str.modifier, dex: abilities.dex.modifier, size, finesse: has('weapon-finesse'), hd, con: abilities.con.modifier, level, animal: true,
  });
  return {
    ...base, ...(entry.advancement ? { advancementLevel: entry.advancement.level } : {}), dexCon,
    hd, bab, size, speed: block.speed, abilities,
    hp: Math.floor(4.5 * hd) + abilities.con.modifier * hd + (has('toughness') ? Math.max(3, hd) : 0),
    ac, touchAc: ac - natural, flatFootedAc: ac - Math.max(0, abilities.dex.modifier) - dodge,
    initiative: abilities.dex.modifier + (has('improved-initiative') ? 4 : 0),
    saves: {
      fort: saveOf(progression.fort, 'con', 'great-fortitude'), ref: saveOf(progression.ref, 'dex', 'lightning-reflexes'),
      will: saveOf(progression.will, 'wis', 'iron-will'),
    },
    cmb: bab + (size === 'tiny' || size === 'diminutive' ? abilities.dex.modifier : abilities.str.modifier) + specialSize[size],
    cmd: 10 + bab + abilities.str.modifier + abilities.dex.modifier + specialSize[size],
    ...(sr ? { sr } : {}),
    attacks: attackList, special, skills, feats: chosenFeats.map((id) => ({ id, name: featName(id) })),
    allowance: {
      skills: progression.skills, feats: progression.feats, bonusTricks: progression.tricks, tricks: trickCap,
      increases: increaseCount, allowedFeats, allowedSkills,
    },
    issues,
  };
}
