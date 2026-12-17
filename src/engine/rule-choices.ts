/** Choices that feats, traits and favored class options ask for: the views for the screen, the effects of valid picks and the issues of open ones. */
import { maneuverNames, type Catalog, type Effect, type Feature, type RuleChoice, type RulePool } from '../catalog/types';
import type { CharacterChoices } from './character';
import type { CharacterIssue } from './choices';
import { favoredPicks, scaled, steps as favoredSteps } from './favored';
import type { SourcedEffect } from './features';
import { castingClasses, type RuleContext } from './prerequisites';
import { isExtractCaster } from './extracts';
import { fillEffect } from './rule-fill';
import { learnableSpellLevel } from './spell-progression';

export interface RuleChoiceSlot {
  /** `rule:elemental-focus-energy:0`, the id of the field and the key of the open action. */
  field: string;
  /** `Energy type`, or `Skill 1` and `Skill 2` with more than one slot. */
  label: string;
  value: string;
  /** The picked option's name. */
  text?: string;
  /** Favored sources: how many steps this slot gets. */
  steps?: number;
  /** Why the value gives no bonus. */
  reason?: 'unavailable' | 'duplicate';
  /** Empty, and every option is used by another slot. */
  full?: true;
  /** What the player does by hand for the picked option, such as `Apply the proficiency yourself.` */
  note?: string;
}
export interface RuleChoiceOption { id: string; name: string; detail?: string }
export interface RuleChoiceView {
  id: string;
  name: string;
  source: RuleChoice['source'];
  sourceName: string;
  slots: RuleChoiceSlot[];
  options: RuleChoiceOption[];
  /** Why there is nothing to pick. */
  empty?: string;
}

interface Input {
  catalog: Catalog;
  choices: CharacterChoices;
  context: RuleContext;
  state: {
    selected: ReadonlySet<string>;
    ranks: Readonly<Record<string, number>>;
    effects: readonly SourcedEffect[];
    purchasedFeats: readonly { id: string }[];
  };
  /** The picks of favored class options, by option id. */
  favored: ReadonlyMap<string, number>;
}

const energies = ['acid', 'cold', 'electricity', 'fire'];
const shields: [string, string][] = [['buckler', 'Buckler'], ['light', 'Light shield'], ['heavy', 'Heavy shield'], ['tower', 'Tower shield']];
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const lower = (name: string) => name.replace(/^[^(]*/, (head) => head.toLowerCase());
const unavailable = 'No longer available. Choose again.';
const duplicate = 'Already chosen.';
export const ruleChoiceReason = { unavailable, duplicate } as const;

function classSpellOptions(input: Input, pool: Extract<RulePool, { kind: 'spell' }>): RuleChoiceOption[] {
  const { catalog, context } = input;
  const classes = [...(context.classLevels ?? new Map<string, number>()).keys()].flatMap((classId) => {
    const casting = catalog.classes.find(({ id }) => id === classId);
    return casting?.progression?.casting && !isExtractCaster(classId) ? [casting] : [];
  });
  const highest = new Map(castingClasses(catalog, context).map(({ cls, highest }) => [cls.id, highest]));
  const schools = pool.focused ? new Set(catalog.feats.flatMap(({ id, parameter }) =>
    context.feats?.has(id) && parameter?.baseId === 'spell-focus' ? [parameter.target] : [])) : undefined;
  if (!classes.length) return [];
  const result: RuleChoiceOption[] = [];
  for (const spell of catalog.spells) {
    if (schools && !schools.has(spell.school)) continue;
    const levels: string[] = [];
    for (const cls of classes) {
      const level = learnableSpellLevel(spell, cls.id, context.features ?? new Set())
        ?? context.listAdditions?.get(cls.id)?.get(spell.id)?.level;
      if (level === undefined || (pool.castable && level > (highest.get(cls.id) ?? -1))) continue;
      levels.push(`${cls.name} ${level}`);
    }
    if (levels.length) result.push({ id: spell.id, name: spell.name, detail: levels.join(', ') });
  }
  return result;
}

function poolOptions(input: Input, pool: RulePool): { options: RuleChoiceOption[]; empty?: string } {
  const { catalog, context, state } = input;
  switch (pool.kind) {
    case 'options': return { options: pool.options.map(({ id, name, note }) => ({ id, name, ...(note ? { detail: note } : {}) })) };
    case 'energy': return { options: energies.map((id) => ({ id, name: capital(id) })) };
    case 'maneuver': return { options: Object.entries(maneuverNames).map(([id, name]) => ({ id, name: capital(name) })) };
    case 'shield': return { options: shields.map(([type, name]) => ({ id: `equipment-shield-${type}`, name })) };
    case 'weapon': {
      const needle = pool.nameIncludes?.toLowerCase();
      return { options: catalog.items.filter((item) => pool.ids.includes(item.id)
        || (needle !== undefined && item.type === 'weapon' && item.name.toLowerCase().includes(needle)))
        .map(({ id, name }) => ({ id, name })) };
    }
    case 'skill': {
      const prefixes = (pool.groups ?? []).map((group) => `${group}-`);
      const options = catalog.skills.filter(({ id, ability }) => (pool.ids?.includes(id) ?? false)
        || prefixes.some((prefix) => id.startsWith(prefix)) || (pool.ability !== undefined && ability === pool.ability))
        .filter(({ id }) => (state.ranks[id] ?? 0) >= (pool.minRanks ?? 0)).map(({ id, name }) => ({ id, name }));
      return { options, ...(options.length ? {} : { empty: 'No skill with enough ranks yet.' }) };
    }
    case 'casting-class': {
      const options = [...(context.classLevels ?? new Map<string, number>()).keys()].flatMap((classId) => {
        const cls = catalog.classes.find(({ id }) => id === classId);
        return cls?.progression?.casting && !isExtractCaster(classId) ? [{ id: cls.id, name: cls.name }] : [];
      });
      return { options, ...(options.length ? {} : { empty: 'No spellcasting class yet.' }) };
    }
    case 'spell': {
      const options = classSpellOptions(input, pool);
      const classes = [...(context.classLevels ?? new Map<string, number>()).keys()]
        .some((id) => catalog.classes.find((cls) => cls.id === id)?.progression?.casting && !isExtractCaster(id));
      return { options, ...(options.length ? {} : { empty: !classes || !(pool.castable || pool.focused) ? 'No spellcasting class yet.' : 'No spell you can cast fits yet.' }) };
    }
    case 'grant': {
      const options = catalog.choiceOptions
        .filter(({ id, grantId }) => grantId === pool.grant && (!pool.owned || state.selected.has(id))
          && !(pool.except ?? []).some((prefix) => id.startsWith(prefix)))
        .map(({ id, name }) => ({ id, name }));
      return { options, ...(options.length ? {} : { empty: pool.grant.includes('enemy') ? 'No favored enemy yet.' : 'Nothing to choose yet.' }) };
    }
    case 'power': {
      const options = (context.active ?? []).flatMap(({ feature }) => isDailyPower(feature, pool.classId) ? [{ id: feature.id, name: feature.name }] : []);
      return { options, ...(options.length ? {} : { empty: 'No daily power of this class yet.' }) };
    }
  }
}

/** A power from a domain, school or bloodline of the class that is used a number of times per day based on an ability. */
function isDailyPower(feature: Feature, classId: string) {
  const { source, uses } = feature;
  if (source.kind !== 'option' || !source.levelOf.includes(classId) || (feature.minLevel ?? 1) > 1 || uses?.per !== 'day') return false;
  const amount = uses.amount;
  return typeof amount === 'object' && amount.base === 3 && amount.ability !== undefined && amount.level === undefined;
}

function sourceOf(input: Input, choice: RuleChoice) {
  const { catalog, context, state } = input;
  const { kind, id } = choice.source;
  if (kind === 'feat') {
    const copies = state.purchasedFeats.filter((feat) => feat.id === id).length;
    return { copies: copies || (context.feats?.has(id) ? 1 : 0), name: catalog.feats.find((feat) => feat.id === id)?.name ?? id };
  }
  if (kind === 'feature') {
    return { copies: context.active?.some(({ feature }) => feature.id === id) ? 1 : 0, name: catalog.features.find((feature) => feature.id === id)?.name ?? id };
  }
  const option = catalog.choiceOptions.find((candidate) => candidate.id === id);
  return { copies: input.favored.has(id) ? 1 : 0, name: option?.name ?? id, option };
}

/** The views of every rule choice the character owes, in catalog order. */
export function ruleChoiceViews(catalog: Catalog, choices: CharacterChoices, context: RuleContext, state: Input['state']): RuleChoiceView[] {
  const input: Input = { catalog, choices, context, state, favored: favoredPicks(catalog, choices) };
  const built = new Map<string, RuleChoiceView | undefined>();
  const build = (choice: RuleChoice): RuleChoiceView | undefined => {
    if (built.has(choice.id)) return built.get(choice.id);
    built.set(choice.id, undefined);
    const source = sourceOf(input, choice);
    if (!source.copies) return undefined;
    let { options, empty } = poolOptions(input, choice.pool);
    if (choice.pickedFor) {
      const other = catalog.ruleChoices.find(({ id }) => id === choice.pickedFor);
      const otherView = other && build(other);
      const valid = new Set(otherView?.slots.filter(({ value, reason }) => value && !reason).map(({ value }) => value));
      options = options.filter(({ id }) => valid.has(id));
      const otherName = otherView?.sourceName ?? (other?.source.kind === 'feat' ? catalog.feats : catalog.features).find(({ id }) => id === other?.source.id)?.name ?? other?.name;
      empty = options.length ? undefined : `Choose for ${otherName ?? 'the other feat'} first.`;
    }
    const total = source.option ? favoredSteps(source.option, input.favored.get(choice.source.id) ?? 0) : 0;
    const count = choice.slotPer
      ? Math.max(1, Math.ceil(total / choice.slotPer)) : source.copies * (choice.count ?? 1);
    const saved = choices.ruleChoices?.[choice.id] ?? [];
    const slots: RuleChoiceSlot[] = [];
    for (let index = 0; index < count; index++) {
      const value = saved[index] ?? '';
      const slotSteps = choice.slotPer ? Math.min(choice.slotPer, total - index * choice.slotPer) : total;
      const slot: RuleChoiceSlot = {
        field: `rule:${choice.id}:${index}`, label: count > 1 ? `${choice.name} ${index + 1}` : choice.name, value,
        ...(source.option ? { steps: Math.max(0, slotSteps) } : {}),
      };
      const option = options.find(({ id }) => id === value);
      if (value && option) slot.text = option.name;
      if (value && option && choice.pool.kind === 'options') {
        const note = choice.pool.options.find(({ id }) => id === value)?.note;
        if (note) slot.note = note;
      }
      if (value && !option) slot.reason = 'unavailable';
      else if (value && slots.some((earlier) => earlier.value === value && !earlier.reason)) slot.reason = 'duplicate';
      slots.push(slot);
    }
    for (const slot of slots) {
      if (slot.value || empty) continue;
      const used = new Set(slots.filter((other) => other !== slot && other.value && !other.reason).map(({ value }) => value));
      if (options.length && options.every(({ id }) => used.has(id))) slot.full = true;
    }
    const view: RuleChoiceView = { id: choice.id, name: choice.name, source: choice.source, sourceName: source.name, slots, options, ...(empty ? { empty } : {}) };
    built.set(choice.id, view);
    return view;
  };
  return catalog.ruleChoices.flatMap((choice) => build(choice) ?? []);
}

function nightSense(catalog: Catalog, context: RuleContext): Effect {
  const racial = (context.active ?? []).filter(({ feature: { source } }) => source.kind === 'race'
    || (source.kind === 'option' && source.optionIds.some((id) => catalog.choiceOptions.find((option) => option.id === id)?.groupId === 'alternate-racial-traits')));
  const sees = racial.some(({ feature }) => feature.effects.some((effect) => effect.kind === 'defense' && effect.defense === 'sense'
    && (effect.label === 'Low-light vision' || effect.label === 'Darkvision')));
  return sees ? { kind: 'defense', defense: 'sense', label: 'Darkvision', value: 30, stacks: true } : { kind: 'defense', defense: 'sense', label: 'Low-light vision' };
}

/** Half the favored enemy bonus (rounded down) of the picked enemy, from its option and every increase. */
function halfFavoredEnemy(catalog: Catalog, effects: readonly SourcedEffect[], value: string) {
  const type = value.replace(/^ranger-favored-enemy-/, '');
  const owners = catalog.choiceOptions.filter(({ id }) => id === value || id === `ranger-favored-enemy-increase-${type}`);
  const mine = new Set<Effect>(owners.flatMap(({ effects: list }) => list.filter((effect) => effect.kind === 'stat-modifier' && effect.stat === 'attack')));
  const bonus = effects.reduce((sum, { effect }) => sum + (mine.has(effect) && 'value' in effect && typeof effect.value === 'number' ? effect.value : 0), 0);
  return Math.floor(bonus / 2);
}

/** The effects of the valid picks: one entry per effect, with the pick in its source name. */
export function ruleChoiceEffects(catalog: Catalog, views: readonly RuleChoiceView[], context: RuleContext, state: Input['state']): SourcedEffect[] {
  const result: SourcedEffect[] = [];
  for (const view of views) {
    const choice = catalog.ruleChoices.find(({ id }) => id === view.id)!;
    const feat = choice.source.kind === 'feat' ? { feat: true as const } : {};
    const picked: { effect: Effect; option: string }[] = [];
    for (const slot of view.slots) {
      const option = view.options.find(({ id }) => id === slot.value);
      if (!slot.value || slot.reason || !option) continue;
      const rule = choice.pool.kind === 'options' ? choice.pool.options.find(({ id }) => id === slot.value) : undefined;
      let effects: Effect[];
      if (rule?.nightSenses) effects = [nightSense(catalog, context)];
      else {
        const templates = rule ? rule.effects : choice.effects;
        effects = templates.map((template) => fillEffect(template, slot.value, choice.pool.kind === 'skill' ? option.name : lower(option.name)));
      }
      if (choice.heldValue !== undefined && state.selected.has(slot.value)) {
        effects = effects.map((effect) => 'value' in effect && typeof effect.value === 'number' ? { ...effect, value: choice.heldValue! } as Effect : effect);
      }
      if (choice.scale === 'half-favored-enemy') {
        const half = halfFavoredEnemy(catalog, state.effects, slot.value);
        effects = half ? effects.map((effect) => 'value' in effect && typeof effect.value === 'number' ? { ...effect, value: half } as Effect : effect) : [];
      }
      if (choice.pool.kind === 'casting-class' && choice.limit === 'hit-dice') {
        const cls = catalog.classes.find(({ id }) => id === slot.value);
        const casting = cls?.progression?.casting;
        const level = context.castingLevels?.get(slot.value) ?? 0;
        const own = casting && level >= casting.firstLevel ? level - casting.casterLevelOffset : 0;
        const room = (context.level ?? 0) - own;
        effects = room > 0 ? effects.map((effect) => 'value' in effect && typeof effect.value === 'number' ? { ...effect, value: Math.min(effect.value, room) } as Effect : effect) : [];
      }
      if (choice.source.kind === 'favored' && slot.steps !== undefined) effects = slot.steps ? effects.map((effect) => scaled(effect, slot.steps!)) : [];
      for (const effect of effects) picked.push({ effect, option: option.name });
    }
    // Copies of a feat don't stack, so effects that differ only in descriptors become one.
    const merged = new Map<string, { effect: Effect; options: string[] }>();
    for (const { effect, option } of picked) {
      const key = effect.kind === 'spell-modifier' && effect.descriptors
        ? JSON.stringify({ ...effect, descriptors: undefined }) : `${merged.size}:${JSON.stringify(effect)}`;
      const found = merged.get(key);
      if (!found) merged.set(key, { effect, options: [option] });
      else {
        if (effect.kind === 'spell-modifier' && found.effect.kind === 'spell-modifier') {
          found.effect = { ...found.effect, descriptors: [...new Set([...found.effect.descriptors ?? [], ...effect.descriptors ?? []])] };
        }
        found.options.push(option);
      }
    }
    for (const { effect, options } of merged.values()) {
      result.push({ effect, source: `${view.sourceName} (${[...new Set(options)].join(', ')})`, ...feat });
    }
  }
  return result;
}

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

/** One issue per empty slot and per pick that no longer fits. */
export function ruleChoiceIssues(views: readonly RuleChoiceView[]): CharacterIssue[] {
  return views.flatMap((view) => view.slots.flatMap((slot): CharacterIssue[] => {
    if (slot.reason) {
      const name = slot.text ?? view.options.find(({ id }) => id === slot.value)?.name ?? slot.value;
      return [{ field: slot.field, message: `${view.sourceName}: ${name} is ${slot.reason === 'duplicate' ? 'already chosen.' : 'no longer available. Choose again.'}` }];
    }
    if (slot.value || slot.full || view.empty) return [];
    return [{ field: slot.field, message: `${view.sourceName}: choose the ${lowerFirst(slot.label)}.` }];
  }));
}

/** A line such as `Energy type: Fire, Cold` for one feat, trait or favored option; nothing when there is nothing to pick. */
export function ruleChoiceText(views: readonly RuleChoiceView[], kind: RuleChoice['source']['kind'], id: string): string | undefined {
  const lines = views.filter(({ source }) => source.kind === kind && source.id === id).flatMap((view) => {
    const values = view.slots.flatMap(({ text }) => text ?? []);
    if (!values.length && view.empty) return [];
    return [`${view.name}: ${values.length ? values.join(', ') : 'not chosen yet'}`];
  });
  return lines.length ? lines.join('. ') : undefined;
}

/** The same lines as `ruleChoiceText`, as label and text pairs for a feature's values. */
export function ruleChoiceValues(views: readonly RuleChoiceView[], kind: RuleChoice['source']['kind'], id: string): { label: string; text: string }[] {
  return views.filter(({ source }) => source.kind === kind && source.id === id).flatMap((view) => {
    const values = view.slots.flatMap(({ text }) => text ?? []);
    if (!values.length && view.empty) return [];
    return [{ label: view.name, text: values.length ? values.join(', ') : 'not chosen yet' }];
  });
}
