import { traitGrant } from '../engine/character-traits';
import { homebrewBoon, homebrewItem, type HomebrewSource } from '../engine/homebrew';
import type { CharacterChoices } from '../engine/character';
import { archetypePicks, delayTable, effectiveArchetypes } from '../engine/archetypes';
import type { Amount, Catalog, CharacterClass } from './types';

interface ArchetypeRemoval { classId: string; grantId: string; levels?: number[]; by: string }

export interface TurnedOff { name: string; source: string }
export interface CharacterCatalog extends Catalog {
  /** `${kind}:${id}` → the entry's name and source label, for entries removed because their source is off. */
  turnedOff: Record<string, TurnedOff>;
  archetypeRemovals: ArchetypeRemoval[];
}
type Choices = Pick<CharacterChoices, 'disabledSources' | 'homebrew' | 'house'>
  & Partial<Pick<CharacterChoices, 'picks' | 'advancement'>>;

/** Catalog list → the key kind used in `sourceIdByKind` and `turnedOff`. */
const lists = {
  races: 'races', features: 'features', classes: 'classes', skills: 'skills', feats: 'feats', deities: 'deities',
  languages: 'languages', spells: 'spells', items: 'items', services: 'services', conditions: 'conditions', combatOptions: 'combat-options', companions: 'companions', lastingSpells: 'lasting-spells',
  materials: 'item-materials', itemAbilities: 'item-abilities', modifications: 'item-modifications', choiceOptions: 'choice-options', choiceGrants: 'choice-grants',
} as const;

const plain = new WeakMap<Catalog, CharacterCatalog>();
const cached = new WeakMap<Catalog, Map<string, CharacterCatalog>>();
const baseCatalogs = new WeakMap<Catalog, Catalog>();
const keep = 8;

export const unfilteredCatalog = (catalog: Catalog) => baseCatalogs.get(catalog) ?? catalog;

const changeList = (current: string[], change: { add?: string[]; remove?: string[] } | undefined) =>
  change ? [...new Set([...current.filter((id) => !change.remove?.includes(id)), ...change.add ?? []])] : current;

function applyArchetypes(catalog: CharacterCatalog, choices: Choices): CharacterCatalog {
  const applied = effectiveArchetypes(archetypePicks(catalog, choices));
  if (!applied.length) return catalog;

  const replacedSteps = new Map<string, Set<number>>();
  const archetypeRemovals: ArchetypeRemoval[] = [];
  const classes = catalog.classes.map((entry): CharacterClass => {
    const picks = applied.filter(({ classId }) => classId === entry.id);
    if (!picks.length || !entry.progression) return entry;
    const replacements = picks.flatMap(({ option }) => option.archetype.replaces ?? []);
    const additions = picks.flatMap(({ option }) => option.archetype.adds ?? []);
    const bloodlineSpellLevels = new Set(picks.flatMap(({ option }) => option.archetype.removesBloodlineSpellAt ?? []));
    for (const { featureId, levels } of replacements) {
      if (!levels) continue;
      const key = `${entry.id}:${featureId}`;
      const steps = replacedSteps.get(key) ?? new Set<number>();
      for (const level of levels) steps.add(level);
      replacedSteps.set(key, steps);
    }
    const levels = entry.progression.levels.map((row) => {
      const ids = row.featureIds ?? [];
      const removed = ids.map((id) => id === 'bloodline-spell' && bloodlineSpellLevels.has(row.level)
        || replacements.some(({ featureId, levels }) => featureId === id && (!levels || levels.includes(row.level))));
      const added = additions.filter(({ level }) => row.level === level);
      if (!removed.includes(true) && !added.length) return row;
      return {
        ...row,
        features: row.features.filter((_, index) => !removed[index]).concat(added.flatMap(({ features }) => features)),
        featureIds: ids.filter((_, index) => !removed[index]).concat(added.flatMap(({ featureIds }) => featureIds)),
      };
    });
    let { classSkills, proficiencies, skillRanks } = entry;
    const removedGrants: NonNullable<CharacterClass['archetypeChanges']>['removedGrants'] = [];
    const bonusFeats: Record<string, string[]> = {};
    for (const { option } of picks) {
      const archetype = option.archetype;
      classSkills = changeList(classSkills, archetype.classSkills);
      if (archetype.proficiencies) proficiencies = changeList(proficiencies ?? [], archetype.proficiencies);
      skillRanks = archetype.skillRanks ?? skillRanks;
      for (const removal of archetype.removesGrants ?? []) {
        removedGrants.push({ ...removal, by: option.name });
        archetypeRemovals.push({ classId: entry.id, grantId: removal.id, levels: removal.levels, by: option.name });
      }
      for (const rule of archetype.bonusFeats ?? []) {
        const ids = catalog.feats.filter(({ id, parameter, note }) =>
          rule.feats?.includes(id) || (parameter && rule.feats?.includes(parameter.baseId))
          || (rule.teamwork && note?.startsWith('Teamwork feat.'))).map(({ id }) => id);
        bonusFeats[rule.grantId] = [...new Set([...bonusFeats[rule.grantId] ?? [], ...ids])];
      }
    }
    return {
      ...entry, classSkills, proficiencies, skillRanks,
      progression: { ...entry.progression, levels }, archetypeChanges: { removedGrants, bonusFeats },
    };
  });

  const choiceGrants = catalog.choiceGrants.filter(({ id, trigger, owner }) =>
    trigger || owner?.kind !== 'class' || !archetypeRemovals.some(({ classId, grantId, levels }) =>
      owner.id === classId && grantId === id && (!levels || levels.includes(1))));
  const features = catalog.features.map((feature) => {
    const { source } = feature;
    if (source.kind !== 'class' || !('featureId' in source)) return feature;
    const replaced = replacedSteps.get(`${source.classId}:${source.featureId}`);
    if (!replaced) return feature;
    const delay = <T extends Amount | undefined>(amount: T): T =>
      typeof amount === 'object' && amount.table ? { ...amount, table: delayTable(amount.table, replaced) } : amount;
    return {
      ...feature,
      uses: feature.uses && { ...feature.uses, amount: delay(feature.uses.amount) },
      dc: delay(feature.dc),
      values: feature.values?.map((value) => ({ ...value, amount: delay(value.amount) })),
      effects: feature.effects.map((effect) => {
        switch (effect.kind) {
          case 'defense':
            return { ...effect, value: delay(effect.value) };
          case 'ability-bonus':
          case 'skill-modifier':
          case 'stat-modifier':
          case 'shield-bonus':
          case 'spell-modifier':
            return { ...effect, value: delay(effect.value) };
          case 'armor-adjustment':
            return { ...effect, maxDex: delay(effect.maxDex), checkPenalty: delay(effect.checkPenalty) };
          default:
            return effect;
        }
      }),
    };
  });
  return { ...catalog, classes, features, choiceGrants, archetypeRemovals };
}

export function archetypeRemovalMessage(catalog: Catalog, slotId: string): string | undefined {
  const [id, classId, level = '1'] = slotId.split(':');
  const removal = (catalog as Partial<CharacterCatalog>).archetypeRemovals?.find(({ grantId, classId: owner, levels }) =>
    id === grantId && (!classId || owner === classId) && (!levels || levels.includes(Number(level))));
  return removal && `Replaced by ${removal.by}. Clear this choice.`;
}

function build(base: Catalog, disabled: Set<string>, homebrew: HomebrewSource[], rarity: 'commonplace' | 'everywhere' | undefined, choices: Choices): CharacterCatalog {
  const turnedOff: Record<string, TurnedOff> = {};
  const labels = new Map(base.manifests.map((manifest) => [manifest.id, manifest.book ?? manifest.name]));
  const catalog: Catalog = { ...base, spellGrants: {
    domains: { ...base.spellGrants.domains }, bloodlines: { ...base.spellGrants.bloodlines }, oracle: { ...base.spellGrants.oracle },
    witch: { ...base.spellGrants.witch }, shaman: { ...base.spellGrants.shaman },
  } };
  // An entry that another source reprints stays while any of its sources is on.
  const off = (kind: string, id: string) => {
    const manifest = base.sourceIdByKind[kind]?.[id];
    if (manifest === undefined || !disabled.has(manifest)) return undefined;
    return (base.reprintedIn[kind]?.[id] ?? []).every((other) => disabled.has(other)) ? manifest : undefined;
  };
  const reprintBook = (kind: string, id: string) => {
    const manifest = base.sourceIdByKind[kind]?.[id];
    if (manifest === undefined || !disabled.has(manifest)) return undefined;
    const other = base.reprintedIn[kind]?.[id]?.find((entry) => !disabled.has(entry));
    return other && labels.get(other);
  };
  for (const [list, kind] of Object.entries(lists) as [keyof typeof lists, string][]) {
    const entries = base[list] as { id: string; name: string }[];
    (catalog[list] as unknown[]) = entries.filter((entry) => {
      const manifest = off(kind, entry.id) ??
        (disabled.has('apg') && entry.id.startsWith('witch-') ? 'apg' : undefined);
      if (manifest === undefined) return true;
      turnedOff[`${kind}:${entry.id}`] = { name: entry.name, source: labels.get(manifest) ?? manifest };
      return false;
    });
  }
  catalog.choiceOptions = catalog.choiceOptions.filter((option) => {
    if (option.grantId !== 'wizard-sword-binder-sword' && option.grantId !== 'arg-tengu-exotic-weapon-training-weapons') return true;
    const weapon = option.effects.find((effect) => effect.kind === 'proficiency');
    const manifest = weapon && off('items', weapon.id);
    if (!manifest) return true;
    turnedOff[`choice-options:${option.id}`] = { name: option.name, source: labels.get(manifest) ?? manifest };
    return false;
  });
  const sourceByKind: Record<string, Record<string, string>> = {
    ...base.sourceByKind, items: { ...base.sourceByKind.items }, features: { ...base.sourceByKind.features },
  };
  for (const [list, kind] of [['choiceOptions', 'choice-options'], ['choiceGrants', 'choice-grants']] as const) {
    if (sourceByKind[kind]) sourceByKind[kind] = { ...sourceByKind[kind] };
    (catalog[list] as { id: string; source?: string }[]) = (catalog[list] as { id: string; source?: string }[]).map((entry) => {
      const book = reprintBook(kind, entry.id);
      if (book === undefined) return entry;
      if (sourceByKind[kind]) sourceByKind[kind][entry.id] = book;
      return { ...entry, source: book };
    });
  }
  for (const feature of catalog.features) {
    const book = reprintBook('features', feature.id);
    if (book !== undefined) sourceByKind.features[feature.id] = book;
  }
  for (const item of catalog.items) {
    const book = reprintBook('items', item.id);
    if (book !== undefined) sourceByKind.items[item.id] = book;
  }
  // Campaign traits share the standard trait allowance with APG traits.
  if (!catalog.choiceGrants.some(({ id }) => id === traitGrant)) {
    const grant = base.choiceGrants.find(({ id }) => id === traitGrant);
    const trait = catalog.choiceOptions.find(({ groupId, traitList }) => groupId === traitGrant && traitList);
    if (grant && trait) catalog.choiceGrants.push({ ...grant, source: trait.source });
  }
  if (rarity === 'everywhere') {
    catalog.classes = catalog.classes.map((entry) => entry.id !== 'gunslinger' || !entry.progression ? entry : {
      ...entry,
      features: entry.features.filter((name) => name !== 'Gunsmith').concat('Gun Training'),
      progression: {
        ...entry.progression,
        levels: entry.progression.levels.map((row) => row.level !== 1 ? row : {
          ...row,
          features: row.features.filter((name) => name !== 'Gunsmith').concat('Gun Training'),
          featureIds: (row.featureIds ?? []).filter((id) => id !== 'gunslinger-gunsmith').concat('gunslinger-training'),
        }),
      },
    });
    catalog.choiceGrants = catalog.choiceGrants.filter(({ id }) => id !== 'gunslinger-starter')
      .map((grant) => grant.id === 'gunslinger-training' && grant.trigger
        ? { ...grant, trigger: { ...grant.trigger, levels: [1, ...grant.trigger.levels] } } : grant);
  }
  const classIds = new Set(catalog.classes.map(({ id }) => id));
  catalog.spells = catalog.spells.map((spell) => {
    const levels = Object.entries(spell.levels);
    const enabled = levels.filter(([id]) => classIds.has(id) && !off(`spell-levels:${id}`, spell.id));
    for (const [classId] of levels) {
      const manifest = off(`spell-levels:${classId}`, spell.id);
      if (manifest) turnedOff[`spell-levels:${classId}:${spell.id}`] = { name: spell.name, source: labels.get(manifest) ?? manifest };
    }
    return enabled.length === levels.length ? spell : { ...spell, levels: Object.fromEntries(enabled) };
  });
  for (const key of ['domains', 'bloodlines', 'oracle', 'witch', 'shaman'] as const) {
    const kind = `spell-grants:${key}`;
    for (const id of Object.keys(base.spellGrants[key])) {
      const manifest = off(kind, id) ?? (key === 'witch' && disabled.has('apg') ? 'apg' : undefined);
      if (manifest === undefined) continue;
      delete catalog.spellGrants[key][id];
      turnedOff[`${kind}:${id}`] = { name: id, source: labels.get(manifest) ?? manifest };
    }
  }
  const sourceById = { ...base.sourceById };
  const items = [...catalog.items];
  const features = [...catalog.features];
  for (const source of homebrew) {
    for (const entry of source.entries) {
      const kind = entry.kind === 'item' ? 'items' : 'features';
      if (disabled.has(source.id)) {
        turnedOff[`${kind}:${entry.id}`] = { name: entry.name, source: source.name };
        continue;
      }
      if (entry.kind === 'item') items.push(homebrewItem(entry));
      else features.push(homebrewBoon(entry, source));
      sourceById[entry.id] = source.name;
      sourceByKind[kind][entry.id] = source.name;
    }
  }
  const factor = (kind: 'early' | 'advanced') => rarity === 'everywhere' ? 0.1 : rarity === 'commonplace' && kind === 'early' ? 0.25 : 1;
  const priced = rarity === undefined ? items : items.map((item) => {
    if (item.type === 'weapon' && item.firearm) {
      return { ...item, price: Math.round(item.price * factor(item.firearm.kind)), proficiency: rarity === 'everywhere' ? 'simple' as const : 'martial' as const };
    }
    if (item.type === 'ammunition' && item.firearm) return { ...item, price: Math.round(item.price * factor(item.firearm.kind)) };
    return item;
  });
  // A kit whose contents are missing is not for sale: its source or one of its items' sources is off.
  const have = new Set(priced.map(({ id }) => id));
  const kept = priced.filter((item) => {
    if (item.type !== 'gear' || !item.kit) return true;
    const missing = item.kit.find(({ item: id }) => !have.has(id));
    if (!missing) return true;
    const manifest = base.sourceIdByKind.items?.[missing.item];
    turnedOff[`items:${item.id}`] = { name: item.name, source: (manifest && labels.get(manifest)) ?? missing.item };
    return false;
  });
  const availableArchetypeGrants = new Set(catalog.choiceOptions.filter(({ archetype }) => archetype).map(({ grantId }) => grantId));
  const savedArchetypeClasses = new Set(archetypePicks(base, choices).map(({ classId }) => classId));
  catalog.choiceGrants = catalog.choiceGrants.filter(({ id, trigger }) => trigger?.kind !== 'class-level'
    || id !== `${trigger.classId}-archetype` || availableArchetypeGrants.has(id) || savedArchetypeClasses.has(trigger.classId));
  return applyArchetypes({ ...catalog, items: kept, features, sourceById, sourceByKind, turnedOff, archetypeRemovals: [] }, choices);
}

/** The catalog one character plays with: the bundled one minus turned-off sources, plus its enabled homebrew. */
export function characterCatalog(base: Catalog, choices: Choices): CharacterCatalog {
  const disabled = new Set((choices.disabledSources ?? []).filter((id) => id !== 'core'));
  const homebrew = choices.homebrew ?? [];
  const rarity = choices.house?.firearms;
  const archetypeIds = archetypePicks(base, choices).map(({ option, eligible }) => [option.id, eligible]);
  if (!homebrew.length && !disabled.size && rarity === undefined && !archetypeIds.length) {
    let result = plain.get(base);
    if (!result) {
      result = { ...base, turnedOff: {}, archetypeRemovals: [] };
      plain.set(base, result);
      baseCatalogs.set(result, base);
    }
    return result;
  }
  const key = JSON.stringify({ d: [...disabled].sort(), h: homebrew, f: rarity ?? null, a: archetypeIds });
  let byKey = cached.get(base);
  if (!byKey) cached.set(base, byKey = new Map());
  let result = byKey.get(key);
  if (result) {
    byKey.delete(key);
    byKey.set(key, result);
    return result;
  }
  result = build(base, disabled, homebrew, rarity, choices);
  baseCatalogs.set(result, base);
  byKey.set(key, result);
  while (byKey.size > keep) byKey.delete(byKey.keys().next().value!);
  return result;
}

function inactiveSourceMessage(entry: TurnedOff, action: string) {
  return `${entry.name} comes from ${entry.source}, which is turned off for this character. ${action}, or turn ${entry.source} back on from the Sources page.`;
}

export function turnedOffMessage(catalog: Catalog, kinds: string[], id: string, action = 'Remove or change it'): string | undefined {
  const turnedOff = (catalog as Partial<CharacterCatalog>).turnedOff;
  for (const kind of kinds) {
    const entry = turnedOff?.[`${kind}:${id}`];
    if (entry) return inactiveSourceMessage(entry, action);
  }
}

/** Saved expansion spell selections become open actions while their source is disabled. */
export function turnedOffExpansionSpell(catalog: Catalog, id: string, action = 'Remove or change it', classId?: string) {
  const turnedOff = (catalog as Partial<CharacterCatalog>).turnedOff;
  const overlay = classId === 'witch' ? turnedOff?.[`spell-levels:witch:${id}`] : undefined;
  if (overlay) return { ...overlay, message: inactiveSourceMessage(overlay, action) };
  const sourceId = catalog.sourceIdByKind.spells?.[id];
  if (!['arg', 'uc', 'um', 'ui', 'uw', 'arcane-anthology', 'divine-anthology'].includes(sourceId ?? '')
    && !((classId === 'magus' || classId === 'witch') && sourceId === 'apg')) return;
  const entry = (catalog as Partial<CharacterCatalog>).turnedOff?.[`spells:${id}`];
  if (entry) return { ...entry, message: inactiveSourceMessage(entry, action) };
}
