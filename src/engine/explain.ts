/** Explains the sheet's calculated numbers. Totals come from the sheet; the parts are rebuilt from its `trace`. */
import { abilityNames, type AbilityId, type BonusType, type Catalog, type Effect, type ManeuverId } from '../catalog/types';
import { ageAdjustment, ignoresAgePenalties, type CharacterChoices } from './character';
import { characterHref, homebrewHref, levelEditHref, type CharacterView } from './character-sections';
import { acCmdTypes, conditionalAmount, matchesSkill, panelLine, partsOf, situationalLines, vsText, type TraceModifier } from './features';
import { maneuverLines, ownItems, type ManeuverBab } from './maneuvers';
import type { characterProgression } from './progression';
import { scaleParts } from './scale';
import { isExtractCaster } from './extracts';
import { dcNotes } from './spell-modifiers';
import { castingModifier, slotTotal } from './spell-progression';

export type StatKey = 'hp' | 'initiative' | 'ac' | 'touch' | 'flat' | 'fort' | 'ref' | 'will' | 'bab' | 'cmb' | 'cmd' | 'melee' | 'ranged' | 'speed';
export type ExplainKey = StatKey | `ability:${AbilityId}` | `skill:${string}` | `weapon:${string}` | `feature:${string}`
  | `slots:${string}:${number}` | `maneuver:${ManeuverId}:${'cmb' | 'cmd'}`;
export type Dropped = 'stacking' | 'max-dex' | 'touch' | 'lost-dex';
export interface ExplainPart {
  label: string; value: number; bonusType?: BonusType; note?: string; session?: true;
  dropped?: Dropped; href?: string; opens?: ExplainKey;
  /** A dropped bonus as high as the one of its type that counts. */
  equal?: true;
}
export interface ExplainSection {
  id: string; title: string; total: number; format: 'bonus' | 'number' | 'feet'; parts: ExplainPart[];
  /** The total without effects; absent when it is equal or unknown. */
  without?: number;
  /** Counted parts add up to total. */
  adds: boolean;
}
export interface Explanation {
  key: ExplainKey; title: string; combat: boolean; sections: ExplainSection[]; situational: string[];
  unapplied: { name: string; text: string }[];
}
export type ExplainSheet = ReturnType<typeof characterProgression>;
export interface ExplainInput { catalog: Catalog; choices: CharacterChoices; characterId: string; sheet: ExplainSheet; combat: boolean }

export const signed = (value: number) => value >= 0 ? `+${value}` : `-${-value}`;

const statFields = {
  hp: 'hp', initiative: 'initiative', ac: 'ac', touch: 'touchAc', flat: 'flatFootedAc', fort: 'fort', ref: 'ref', will: 'will',
  bab: 'bab', cmb: 'cmb', cmd: 'cmd', melee: 'melee', ranged: 'ranged', speed: 'speed',
} as const satisfies Record<StatKey, keyof ExplainSheet['stats']>;
const statTitles: Record<StatKey, string> = {
  hp: 'Maximum hit points', initiative: 'Initiative', ac: 'AC', touch: 'Touch AC', flat: 'Flat-footed AC', fort: 'Fortitude', ref: 'Reflex',
  will: 'Will', bab: 'Base attack bonus', cmb: 'CMB', cmd: 'CMD', melee: 'Melee attack', ranged: 'Ranged attack', speed: 'Speed',
};
const bonusStats = new Set<StatKey>(['initiative', 'fort', 'ref', 'will', 'bab', 'cmb', 'melee', 'ranged']);
const abilityCaps = (id: AbilityId) => id.toUpperCase();
const usesTitles = { day: 'Uses per day', rounds: 'Rounds per day', minutes: 'Minutes per day', feet: 'Feet per day', points: 'Points' } as const;

// Links.

interface Owner { kind: 'feature' | 'feat' | 'option' | 'race' | 'class'; id: string }
const owners = new WeakMap<Catalog, Map<Effect, Owner>>();
function ownerOf(catalog: Catalog, effect: Effect) {
  let index = owners.get(catalog);
  if (!index) {
    index = new Map();
    const lists: [Owner['kind'], readonly { id: string; effects?: readonly Effect[] }[]][] = [
      ['feature', catalog.features], ['feat', catalog.feats], ['option', catalog.choiceOptions], ['race', catalog.races], ['class', catalog.classes],
    ];
    for (const [kind, list] of lists) {
      for (const { id, effects } of list) for (const item of effects ?? []) if (!index.has(item)) index.set(item, { kind, id });
    }
    owners.set(catalog, index);
  }
  return index.get(effect);
}

function links({ catalog, choices, characterId }: ExplainInput) {
  const page = (view: CharacterView) => characterHref(view, characterId);
  const section = (name: 'information' | 'abilities' | 'skills' | 'feats') => page({ mode: 'edit', section: name });
  const pickHref = (ids: readonly string[]) => {
    const has = (picks: Record<string, string[]>) => Object.values(picks).some((list) => list.some((id) => ids.includes(id)));
    const at = choices.advancement.findIndex(({ picks }) => has(picks));
    if (at >= 0) return levelEditHref(characterId, at + 2);
    return has(choices.picks) ? section('feats') : undefined;
  };
  const effectHref = (effect: Effect) => {
    const owner = ownerOf(catalog, effect);
    if (!owner) return undefined;
    if (owner.kind === 'feat' || owner.kind === 'option') return pickHref([owner.id]);
    if (owner.kind === 'race') return section('information');
    if (owner.kind !== 'feature') return undefined;
    const source = catalog.features.find(({ id }) => id === owner.id)?.source;
    if (source?.kind === 'feat') return pickHref([source.featId]);
    if (source?.kind === 'option') return pickHref(source.optionIds);
    if (source?.kind === 'race') return section('information');
    if (source?.kind === 'homebrew') return homebrewHref(characterId, source.sourceId);
    return undefined;
  };
  return {
    section,
    level: (level: number) => levelEditHref(characterId, level),
    modifier: ({ session, item, effect }: TraceModifier) => session ? page({ mode: 'table' })
      : item ? page({ mode: 'inventory' }) : effect ? effectHref(effect) : undefined,
  };
}

// Parts.

type Draft = ExplainPart & { keep?: true };
const part = (label: string, value: number, extra: Partial<Draft> = {}): Draft => ({ label, value, ...extra });
/** A part that stays when it is 0: a base or an ability modifier. */
const kept = (label: string, value: number, extra: Partial<Draft> = {}) => part(label, value, { ...extra, keep: true });
const abilityPart = (ability: AbilityId, value: number, source?: string) =>
  kept(abilityCaps(ability), value, { opens: `ability:${ability}`, ...(source !== undefined ? { note: source } : {}) });

/** One part per modifier, with the ones that stacking ignores marked. */
function modifierParts(items: readonly TraceModifier[], href: (item: TraceModifier) => string | undefined): Draft[] {
  const marked = partsOf(items);
  return items.map((item, index) => {
    const { ignored } = marked[index]!;
    const link = href(item);
    const equal = ignored && items.some((other, at) => !marked[at]!.ignored && other.bonusType === item.bonusType && other.value === item.value);
    return part(item.source, item.value, {
      ...(item.bonusType && item.bonusType !== 'untyped' ? { bonusType: item.bonusType } : {}),
      ...(item.session ? { session: item.session } : {}), ...(link ? { href: link } : {}),
      ...(ignored ? { dropped: 'stacking' as const } : {}), ...(equal ? { equal: true as const } : {}), ...(item.note ? { note: item.note } : {}),
    });
  });
}

function makeSection(id: string, title: string, total: number, format: ExplainSection['format'], drafts: Draft[], without?: number | null): ExplainSection {
  const parts = drafts.filter(({ value, keep }) => keep || value !== 0).map(({ keep: _keep, ...rest }) => rest);
  return {
    id, title, total, format, parts,
    ...(without !== undefined && without !== null && without !== total ? { without } : {}),
    adds: parts.reduce((sum, { value, dropped }) => sum + (dropped ? 0 : value), 0) === total,
  };
}

/** The sheet an ability or skill is compared with. The Combat view's comparison, without states such as rage, has neither. */
const without = ({ sheet, combat }: ExplainInput) => combat ? undefined : sheet.baseline;

/** What one maneuver adds to the general CMB or CMD: its own bonuses and its base attack bonus replacements. */
interface ManeuverExtra { items: readonly TraceModifier[]; bab: readonly ManeuverBab[] }

function statParts(input: ExplainInput, key: StatKey, extra?: ManeuverExtra): Draft[] {
  const { sheet } = input;
  const { trace, stats } = sheet;
  const href = links(input).modifier;
  const list = (...targets: string[]) => targets.flatMap((target) => trace.byStat.get(target) ?? []);
  const mods = (...targets: string[]) => modifierParts(list(...targets), href);
  const babPart = () => kept('Base attack bonus', stats.bab!, { opens: 'bab' });
  const size = (value: number) => part('Size', value);
  switch (key) {
    case 'hp': {
      const con = trace.scores.con.modifier!;
      const dice = trace.hitDice;
      const rolled = dice.reduce((sum, die) => sum + die, 0);
      return [
        kept('Hit Dice', rolled, { note: dice.join(', ') }),
        kept('CON', con * dice.length, { opens: 'ability:con', note: `${signed(con)} × ${dice.length} ${dice.length === 1 ? 'level' : 'levels'}` }),
        part('Minimum 1 per level', dice.reduce((sum, die) => sum + Math.max(1, die + con) - die - con, 0)),
        part('Favored class', trace.favoredHp),
        ...mods('hp'),
      ];
    }
    case 'initiative': {
      const { ability, modifier, source } = trace.choices.initiative;
      return [abilityPart(ability, modifier!, source), ...mods('initiative')];
    }
    case 'ac':
    case 'touch':
    case 'flat': {
      const { ability, modifier, source } = trace.choices.ac;
      const dexToAc = trace.dexToAc!;
      const lost = key === 'flat' ? trace.deniedDex || !trace.flatFootedKept : trace.deniedDex;
      const touchTypes = new Set<BonusType>(['armor', 'shield', 'natural', 'natural-enhancement']);
      const drop = (entry: Draft): Draft => {
        if (entry.dropped) return entry;
        if (key === 'touch' && entry.bonusType && touchTypes.has(entry.bonusType)) return { ...entry, dropped: 'touch' };
        if (lost && entry.bonusType === 'dodge') return { ...entry, dropped: 'lost-dex' };
        return entry;
      };
      const dexterity = abilityPart(ability, dexToAc, source);
      return [
        kept('Base', 10),
        lost && dexToAc > 0 ? { ...dexterity, dropped: 'lost-dex' } : dexterity,
        part(abilityCaps(ability), modifier! - dexToAc, { dropped: 'max-dex' }),
        size(trace.sizeModifier),
        ...mods('ac').map(drop),
      ];
    }
    case 'fort':
    case 'ref':
    case 'will': {
      const { ability, modifier, source } = trace.choices[key];
      return [
        ...trace.classes.map((cls) => kept(`${cls.name} ${cls.level}`, cls[key])),
        abilityPart(ability, modifier!, source),
        ...mods(key, 'saves'),
      ];
    }
    case 'bab':
      return trace.classes.map((cls) => kept(`${cls.name} ${cls.level}`, cls.bab));
    case 'cmb': {
      const { ability, modifier, source } = trace.choices.cmb;
      return [
        babPart(), ...(extra?.bab ?? []).map(({ label, value }) => part(label, value)),
        part('Class level as base attack bonus', trace.cmbAdjustment), abilityPart(ability, modifier!, source),
        size(trace.specialSize), ...modifierParts([...list('cmb'), ...extra?.items ?? []], href),
      ];
    }
    case 'cmd': {
      const { ability, source } = trace.choices.cmd;
      const cmdAbility = trace.cmdAbility!;
      const fromAc = list('ac').filter(({ bonusType = 'untyped', value }) => (value < 0 && bonusType !== 'size') || acCmdTypes.has(bonusType));
      const dexterity = abilityPart(ability, cmdAbility, source);
      return [
        kept('Base', 10), babPart(), abilityPart('str', trace.scores.str.modifier!),
        trace.deniedDex && cmdAbility > 0 ? { ...dexterity, dropped: 'lost-dex' } : dexterity,
        size(trace.specialSize),
        ...modifierParts(fromAc, href).map((entry): Draft =>
          trace.deniedDex && !entry.dropped && entry.bonusType === 'dodge' ? { ...entry, dropped: 'lost-dex' } : entry),
        ...modifierParts([...list('cmd'), ...extra?.items ?? []], href),
      ];
    }
    case 'melee':
    case 'ranged': {
      const ability = key === 'melee' ? 'str' : 'dex';
      return [
        babPart(), abilityPart(ability, trace.scores[ability].modifier!), size(trace.sizeModifier), ...mods('attack', key),
        part('Armor or shield without proficiency', trace.attackPenalty),
      ];
    }
    case 'speed': {
      const race = input.catalog.races.find(({ id }) => id === input.choices.raceId);
      const information = links(input).section('information');
      return [
        kept(trace.speedSource ?? race?.name ?? 'Race', trace.raceSpeed!, { href: information }),
        part('Lame', trace.racialSpeed! - trace.raceSpeed!),
        ...mods('speed'),
        part(trace.slowSource ?? 'Load', trace.slowDelta),
      ];
    }
  }
}

function abilitySections(input: ExplainInput, ability: AbilityId): ExplainSection[] | undefined {
  const { sheet, choices, catalog } = input;
  const { trace } = sheet;
  const { score, modifier } = trace.scores[ability];
  const built = trace.built[ability];
  if (score === null || modifier === null || built.base === null || built.score === null) return undefined;
  const to = links(input);
  const increases = trace.abilityIncreases.filter((increase) => increase.ability === ability);
  const age = ageAdjustment(choices, ability, catalog);
  const mantle = ['str', 'dex', 'con'].includes(ability) && choices.ageCategory ? ignoresAgePenalties(catalog, choices) : undefined;
  const race = catalog.races.find(({ id }) => id === choices.raceId);
  const drain = trace.abilityDrain[ability] ?? 0;
  const damage = trace.abilityDamage[ability] ?? 0;
  const compare = without(input)?.scores[ability];
  return [
    makeSection('score', 'Score', score, 'number', [
      kept('Starting score', built.base, { href: to.section('abilities') }),
      part(race?.name ?? 'Race', built.adjustment - age - increases.length, { href: to.section('information') }),
      mantle ? kept(`Age (${mantle})`, 0, { href: to.section('information') }) : part('Age', age, { href: to.section('information') }),
      ...increases.map(({ level }) => part(`Level ${level} increase`, 1, { href: to.level(level) })),
      part('Minimum 1', built.score - (built.base + built.adjustment)),
      ...modifierParts(trace.abilityBonuses.get(ability) ?? [], to.modifier),
      part('Ability drain', -drain, { session: true }),
    ], compare?.score),
    makeSection('modifier', 'Modifier', modifier, 'bonus', [
      kept(`Score ${score}`, Math.floor((score - 10) / 2), { note: `(${score} − 10) ÷ 2, rounded down` }),
      part('Ability damage', -Math.floor(damage / 2), { session: true }),
    ], compare?.modifier),
  ];
}

function skillSection(input: ExplainInput, id: string) {
  const { sheet } = input;
  const skill = sheet.skills.find((entry) => entry.id === id);
  if (!skill || skill.total === null || skill.blocked) return undefined;
  const to = links(input);
  const matching = [...sheet.trace.bySkill].filter(([target]) => matchesSkill(target, skill.id)).flatMap(([, list]) => list);
  const { bits } = skill;
  return {
    title: skill.name,
    section: makeSection('total', skill.name, skill.total, 'bonus', [
      part('Ranks', skill.rank, { href: to.section('skills') }),
      part('Class skill', bits.classBonus),
      abilityPart(skill.ability, bits.abilityModifier!, skill.abilitySource),
      part('Skill Focus', bits.focus),
      part('Size', bits.size),
      part('Armor check penalty', bits.penalty),
      ...modifierParts(matching, to.modifier),
    ], without(input)?.skills.find((entry) => entry.id === id)?.total),
  };
}

function weaponSections(input: ExplainInput, key: string) {
  const { sheet, combat } = input;
  // Only the Combat view records a full breakdown.
  if (!combat) return undefined;
  // `<line key>|<action id>` explains an action line with the weapon's numbers plus the action's changes.
  const [lineKey = '', actionId] = key.split('|');
  const base = sheet.equipment.weapons.find((entry) => entry.key === lineKey);
  if (!base) return undefined;
  const action = actionId ? base.actions?.find(({ id }) => id === actionId) : undefined;
  if (actionId && !action) return undefined;
  const line = action ? {
    ...base, name: `${base.name}: ${action.name}`, hit: action.attack ?? base.hit, attacks: [action.attack ?? base.hit],
    damageBonus: action.breakdown.damage.reduce((sum, { value, ignored }) => sum + (ignored ? 0 : value), 0),
    breakdown: { attack: action.breakdown.attack.length ? action.breakdown.attack : base.breakdown.attack, damage: action.breakdown.damage },
  } : base;
  const { trace } = sheet;
  const melee = line.kind === 'melee';
  const plain = action ? undefined : sheet.plain.weapons.find((entry) => entry.key === lineKey);
  const always = (target: string) => trace.conditionals.find((group) => group.target === target && group.vs === 'always')?.items ?? [];
  const counted = (parts: typeof line.breakdown.attack): Draft[] => parts.filter(({ ignored }) => !ignored).map(({ label, value }) => {
    const ability = /^(Str|Dex)\b/.exec(label)?.[1]?.toLowerCase() as AbilityId | undefined;
    return ability ? kept(label, value, { opens: `ability:${ability}` }) : part(label, value, label === 'Base attack bonus' ? { keep: true } : {});
  });
  const dropped = (items: readonly TraceModifier[]) => modifierParts(items, () => undefined).filter((entry) => entry.dropped);
  const attack = counted(line.breakdown.attack);
  const bab = attack.find(({ label }) => label === 'Base attack bonus');
  if (bab && line.attacks.length > 1) bab.note = `Full attack ${line.attacks.map(signed).join('/')}`;
  const sections = [makeSection('attack', 'Attack', line.hit, 'bonus', [
    ...attack,
    ...dropped([...trace.byStat.get('attack') ?? [], ...trace.byStat.get(melee ? 'melee' : 'ranged') ?? []]),
  ], plain?.hit)];
  if (line.breakdown.damage.length) {
    sections.push(makeSection('damage', 'Damage bonus', line.damageBonus, 'bonus', [
      ...counted(line.breakdown.damage),
      ...dropped([...always('damage'), ...melee ? always('melee-damage') : []]),
    ], plain?.damageBonus));
  }
  return { title: line.name, sections };
}

function featureSections(input: ExplainInput, id: string) {
  const { sheet, catalog } = input;
  const view = sheet.features.find((entry) => entry.id === id);
  const feature = catalog.features.find((entry) => entry.id === id);
  const traced = sheet.trace.features.get(id);
  if (!view || !feature || !traced) return undefined;
  const { trace } = sheet;
  const to = links(input);
  const context = {
    level: traced.level, totalLevel: sheet.totalLevel, modifiers: traced.modifiers, classLevels: traced.classLevels,
    className: (classId: string) => catalog.classes.find(({ id }) => id === classId)?.name ?? classId,
  };
  const terms = (amount: Parameters<typeof scaleParts>[0]): Draft[] => scaleParts(amount, context).map(({ label, value }) => {
    const ability = typeof amount === 'number' ? undefined : amount.ability;
    if (!ability || label !== abilityCaps(ability)) return part(label, value, label === 'Base' ? { keep: true } : {});
    // Features use the score without items and effects.
    return traced.modifiers[ability] === trace.scores[ability].modifier
      ? abilityPart(ability, value) : kept(label, value, { note: 'without items and effects' });
  });
  const adjustments = (items: readonly TraceModifier[]) => items.map((item) => {
    const link = to.modifier(item);
    return part(item.source, item.value, { ...(item.session ? { session: item.session } : {}), ...(link ? { href: link } : {}) });
  });
  const sections: ExplainSection[] = [];
  if (view.usesMax !== undefined) {
    const { ki } = trace;
    let parts: Draft[] = [];
    if (ki && (id === 'monk-ki-pool' || id === 'ninja-ki-pool')) {
      parts = [
        kept('Half of Monk and Ninja levels', Math.floor((ki.ninjaLevel + ki.monkLevel) / 2)),
        abilityPart(ki.ability, trace.built[ki.ability].modifier!),
        ...adjustments(trace.kiModifiers),
      ];
      const sum = parts.reduce((total, entry) => total + entry.value, 0);
      parts.push(part('Minimum 0', Math.max(0, -sum)));
    } else if (feature.uses) {
      parts = [...terms(feature.uses.amount), ...adjustments(traced.uses), part('Rage powers from the subdomain', traced.sharedRage)];
    }
    sections.push(makeSection('uses', usesTitles[view.usesPer ?? 'points'], view.usesMax, 'number', parts));
  }
  if (view.dc !== undefined && view.dc !== null && feature.dc !== undefined) {
    sections.push(makeSection('dc', 'Save DC', view.dc, 'number', [...terms(feature.dc), ...adjustments(traced.dc)]));
  }
  return sections.length ? { title: view.name, sections } : undefined;
}

function slotSections(input: ExplainInput, classId: string, level: number) {
  const { sheet } = input;
  const entry = sheet.classHistory.find(({ id }) => id === classId);
  const casting = entry?.casting;
  const slot = casting?.slots.find((candidate) => candidate.level === level);
  if (!entry || !casting || !slot?.accessible) return undefined;
  const ability = casting.ability;
  const sections: ExplainSection[] = [];
  if (!slot.atWill) {
    sections.push(makeSection('slots', 'Slots per day', slotTotal(slot), 'number', [
      kept(`${entry.name} ${entry.level}`, slot.base ?? 0),
      part(`Bonus spells from ${abilityCaps(ability)}`, slot.bonus, { opens: `ability:${ability}` }),
      part('Domain or school slot', slot.extra),
      ...(slot.item ? [part(slot.itemSource ?? 'Item', slot.item)] : []),
    ]));
  }
  const modifier = castingModifier(sheet.currentAbilities, casting);
  const score = sheet.currentAbilities[ability].score;
  sections.push(makeSection('dc', 'Save DC', 10 + level + modifier, 'number', [
    kept('Base', 10),
    kept('Spell level', level),
    kept(abilityCaps(ability), modifier, {
      opens: `ability:${ability}`, ...(score !== null ? { note: `current score ${score + (casting.scoreBonus ?? 0)}` } : {}),
    }),
  ]));
  return { title: `${entry.name} level ${level} spells`, sections };
}

// Situational bonuses and rules the sheet doesn't add.

/** The modifier targets that change a key's number. */
function targetsOf(input: ExplainInput, key: ExplainKey): string[] {
  if (key === 'ac' || key === 'touch' || key === 'flat') return ['ac'];
  if (key === 'fort' || key === 'ref' || key === 'will') return [key, 'saves'];
  if (key === 'melee' || key === 'ranged') return ['attack', key];
  if (key.startsWith('skill:')) return [key];
  if (key.startsWith('weapon:')) {
    const line = input.sheet.equipment.weapons.find((entry) => `weapon:${entry.key}` === key);
    return ['attack', 'damage', ...line?.kind === 'melee' ? ['melee', 'melee-damage'] : ['ranged']];
  }
  return key in statFields ? [key] : [];
}

function situationalFor(input: ExplainInput, key: ExplainKey) {
  const [kind, classId = '', stat] = key.split(':');
  if (kind === 'slots') {
    const mods = isExtractCaster(classId) ? [] : input.sheet.spellModifiers;
    return dcNotes(mods, classId).map((text) => ({ text, sources: [] as string[] }));
  }
  const { trace } = input.sheet;
  // A maneuver lists the general lines and its own conditions; the bonuses it counts are not situational.
  // Ability checks have no total to add to, so Explain lists every line, `always` included.
  if (kind === 'ability') {
    return situationalLines(trace.conditionals, [`check:${classId}`], { always: true }).map((entry) => ({
      text: panelLine(entry), sources: entry.sources }));
  }
  const lines = kind === 'maneuver'
    ? [...situationalLines(trace.conditionals.filter(({ maneuvers }) => !maneuvers), [stat!]),
      ...maneuverLines(trace, classId as ManeuverId).filter(({ target }) => target === stat)]
    : situationalLines(trace.conditionals, targetsOf(input, key), { skipWeaponBound: key.startsWith('weapon:') });
  return lines.map((entry) => ({ text: `${conditionalAmount(entry)} ${vsText(entry.vs)} (${entry.sources.join(', ')})`, sources: entry.sources }));
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const saveWords = { fort: 'Fortitude', ref: 'Reflex', will: 'Will' } as const;

/** Whether a sentence is about the key's number; undefined for keys without unapplied rules. */
function mentions(input: ExplainInput, key: ExplainKey): ((sentence: string) => boolean) | undefined {
  const match = (term: RegExp) => (sentence: string) => term.test(sentence);
  if (key === 'fort' || key === 'ref' || key === 'will') {
    // The save's name is matched with its capital, so "you will" doesn't count.
    const name = new RegExp(`\\b${saveWords[key]}\\b`);
    // "Will saves" is only about Will: a sentence that names other saves says nothing about this one.
    const named = new RegExp(`\\b(?:${Object.values(saveWords).join('|')})\\b`);
    return (sentence) => !/\bDC\b/.test(sentence)
      && (name.test(sentence) || (!named.test(sentence) && /\bsaving throws?\b|\bsaves\b/i.test(sentence)));
  }
  if (key.startsWith('weapon:')) return match(/\battack rolls?\b/i);
  if (key.startsWith('skill:')) {
    const skill = input.catalog.skills.find(({ id }) => `skill:${id}` === key);
    return skill && match(new RegExp(`(?<![\\w])${escape(skill.name)}(?![\\w])`, 'i'));
  }
  const terms: Partial<Record<ExplainKey, RegExp>> = {
    ac: /\bAC\b|\barmor class\b/i, touch: /\bAC\b|\barmor class\b/i, flat: /\bAC\b|\barmor class\b/i,
    initiative: /\binitiative\b/i, cmb: /\bCMB\b|\bcombat maneuver (?:checks?|bonus)\b/i, cmd: /\bCMD\b|\bcombat maneuver defense\b/i,
    hp: /\bhit points?\b|\bhp\b/i, speed: /\bspeed\b/i, melee: /\battack rolls?\b/i, ranged: /\battack rolls?\b/i,
  };
  const term = terms[key];
  return term && match(term);
}

function unappliedFor(input: ExplainInput, key: ExplainKey, counted: readonly string[]) {
  const about = mentions(input, key);
  if (!about) return [];
  const { catalog, sheet } = input;
  const targets = targetsOf(input, key);
  const skill = key.startsWith('skill:') ? catalog.skills.find(({ id }) => `skill:${id}` === key) : undefined;
  const armorTouches = ['ac', 'touch', 'flat', 'speed'].includes(key) || skill?.ability === 'str' || skill?.ability === 'dex';
  const applies = (effects: readonly Effect[]) => effects.some((effect) =>
    (effect.kind === 'armor-adjustment' && armorTouches)
    || (effect.kind === 'shield-bonus' && (key === 'ac' || key === 'flat'))
    || (effect.kind === 'stat-modifier' && targets.includes(effect.stat))
    || (effect.kind === 'skill-modifier' && key.startsWith('skill:') && matchesSkill(effect.skill, key.slice('skill:'.length))));
  // A feat or feature whose choices are all made is counted by the sheet, so nothing is left to apply by hand.
  const chosen = new Set(sheet.ruleChoices.filter(({ slots }) => slots.every(({ value, reason }) => value && !reason)).map(({ source }) => source.id));
  const candidates = [
    ...sheet.features.map(({ id, name, summary }) => ({ id, name, text: summary, effects: catalog.features.find((entry) => entry.id === id)?.effects ?? [] })),
    ...sheet.feats.map(({ id, name, note, effects }) => ({ id, name, text: note ?? '', effects })),
  ];
  const seen = new Set<string>();
  return candidates.flatMap(({ id, name, text, effects }) => {
    if (seen.has(name) || chosen.has(id) || applies(effects) || counted.some((label) => label === name || label.startsWith(`${name} (`))) return [];
    const sentence = text.split(/(?<=[.;!?])\s+/).find((entry) => about(entry) && /(?:[+−–-]\s?\d|\bbonus|\bpenalt)/i.test(entry));
    if (!sentence) return [];
    seen.add(name);
    return [{ name, text: sentence }];
  });
}

// The explanation.

function sectionsFor(input: ExplainInput, key: ExplainKey): { title: string; sections: ExplainSection[] } | undefined {
  const { sheet } = input;
  const [kind, id = '', level] = key.split(':');
  if (kind === 'ability') {
    const sections = abilitySections(input, id as AbilityId);
    return sections && { title: abilityNames[id as AbilityId], sections };
  }
  if (kind === 'skill') {
    const found = skillSection(input, id);
    return found && { title: found.title, sections: [found.section] };
  }
  if (kind === 'weapon') return weaponSections(input, key.slice('weapon:'.length));
  if (kind === 'feature') return featureSections(input, key.slice('feature:'.length));
  if (kind === 'slots') return slotSections(input, id, Number(level));
  if (kind === 'maneuver') {
    const stat = level as 'cmb' | 'cmd';
    const total = sheet.maneuvers.find((entry) => entry.id === id)?.[stat];
    if (total === null || total === undefined) return undefined;
    const title = `${id.replace('-', ' ').replace(/^./, (first) => first.toUpperCase())} ${stat.toUpperCase()}`;
    const extra = { items: ownItems(sheet.trace, stat, id as ManeuverId), bab: sheet.trace.maneuverBab.filter((entry) => entry.id === id) };
    return { title, sections: [makeSection('total', title, total, stat === 'cmb' ? 'bonus' : 'number', statParts(input, stat, stat === 'cmb' ? extra : { ...extra, bab: [] }))] };
  }
  const stat = key as StatKey;
  const total = sheet.stats[statFields[stat]];
  if (total === null || total === undefined) return undefined;
  const format = stat === 'speed' ? 'feet' : bonusStats.has(stat) ? 'bonus' : 'number';
  const title = statTitles[stat];
  return { title, sections: [makeSection('total', title, total, format, statParts(input, stat), (input.combat ? input.sheet.plain : input.sheet.baseline).stats[statFields[stat]])] };
}

/** How the sheet got a number, or undefined when it has none or the key no longer exists. */
export function explain(input: ExplainInput, key: ExplainKey): Explanation | undefined {
  const found = sectionsFor(input, key);
  if (!found) return undefined;
  const situational = situationalFor(input, key);
  const counted = [...found.sections.flatMap(({ parts }) => parts.map(({ label }) => label)), ...situational.flatMap(({ sources }) => sources)];
  return {
    key, ...found, combat: input.combat, situational: situational.map(({ text }) => text), unapplied: unappliedFor(input, key, counted),
  };
}

// Text.

export const totalText = (section: ExplainSection, value = section.total) =>
  section.format === 'bonus' ? signed(value) : section.format === 'feet' ? `${value} ft` : String(value);
/** Parts are signed, except the first counted part of a number or a distance. */
export function partValue(section: ExplainSection, entry: ExplainPart) {
  const first = section.format !== 'bonus' && entry === section.parts.find(({ dropped }) => !dropped);
  return first ? String(entry.value) : signed(entry.value);
}
export const typeText = (bonusType: BonusType) => bonusType.replaceAll('-', ' ');
export function droppedReason(entry: ExplainPart, key: ExplainKey) {
  switch (entry.dropped) {
    case 'stacking': {
      const type = entry.bonusType ? typeText(entry.bonusType) : 'untyped';
      return entry.equal ? `${type} bonuses don't stack` : `a higher ${type} bonus applies`;
    }
    case 'max-dex': return 'above the maximum Dexterity bonus of your armor or load';
    case 'touch': return 'touch attacks ignore it';
    case 'lost-dex': return key === 'flat' ? 'lost while flat-footed' : 'lost while you are denied your Dexterity bonus';
    default: return '';
  }
}
export const withoutLabel = (combat: boolean) => combat ? 'Without states or active effects' : 'Without active effects';
export const countedSum = (section: ExplainSection) => section.parts.reduce((sum, { value, dropped }) => sum + (dropped ? 0 : value), 0);

/** The plain text behind "Copy calculation". It holds no character name. */
export function explanationText(value: Explanation): string {
  const lines: string[] = [];
  const several = value.sections.length > 1;
  if (several) lines.push(value.title);
  for (const section of value.sections) {
    lines.push(`${several ? section.title : value.title}: ${totalText(section)}`);
    const width = Math.max(0, ...section.parts.map((entry) => partValue(section, entry).length));
    const line = (entry: ExplainPart) => `  ${partValue(section, entry).padStart(width)}  ${entry.label}`
      + `${entry.bonusType ? ` (${typeText(entry.bonusType)})` : ''}${entry.note ? ` (${entry.note})` : ''}`;
    lines.push(...section.parts.filter(({ dropped }) => !dropped).map(line));
    const dropped = section.parts.filter((entry) => entry.dropped);
    if (dropped.length) lines.push('Not counted:', ...dropped.map((entry) => `${line(entry)}: ${droppedReason(entry, value.key)}`));
    if (section.without !== undefined) {
      lines.push(`${withoutLabel(value.combat)}: ${totalText(section, section.without)} (${signed(section.total - section.without)})`);
    }
    if (!section.adds) lines.push(`Parts add up to ${countedSum(section)}, but the sheet shows ${section.total}.`);
  }
  if (value.situational.length) lines.push('Only in some situations:', ...value.situational.map((entry) => `  ${entry}`));
  if (value.unapplied.length) lines.push('Rules to apply yourself:', ...value.unapplied.map(({ name, text }) => `  ${name}: ${text}`));
  return lines.join('\n');
}
