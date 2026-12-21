import { parseDocument } from 'yaml';
import { spellItemBasis } from '../engine/spell-items';
import { domainGrants, subdomainKey } from '../engine/domains';
import { creatureTypes, customKind, elementTypes, energyTypes } from '../engine/customization';
import { fillEffect } from '../engine/rule-fill';
import { characterEffect, documentSchema } from './schema';
import {
  abilityNames, maneuverNames, gateIds, sessionGates, standardGroups, weaponGroupNames, type AbilityId, type Catalog, type ChoiceGrant, type ChoiceOption,
  type ActivationResource, type Entity, type Effect, type GrantOwner, type Item, type ItemActivation, type Manifest, type Prerequisite, type RuleChoice,
} from './types';

function fail(location: string, message: string): never {
  throw new Error(`${location}: ${message}`);
}

function parse(path: string, text: string) {
  const yaml = parseDocument(text, { uniqueKeys: true });
  if (yaml.errors.length) fail(path, yaml.errors[0].message);
  let value: unknown;
  try {
    value = yaml.toJS();
  } catch (error) {
    fail(path, String(error));
  }
  const result = documentSchema.safeParse(value);
  if (!result.success) {
    const issue = result.error.issues[0];
    fail(`${path}: ${issue.path.join('.') || '$'}`, issue.message);
  }
  return { path, document: result.data };
}

function directory(path: string) {
  return path.slice(0, path.lastIndexOf('/') + 1) || './';
}

function register(locations: Map<string, string>, id: string, location: string, kind: string) {
  const previous = locations.get(id);
  if (previous) fail(location, `duplicate ${kind} ${id}; first declared at ${previous}`);
  locations.set(id, location);
}

function references(location: string, values: string[], valid: { has(id: string): boolean }) {
  const seen = new Set<string>();
  for (const [index, value] of values.entries()) {
    if (!valid.has(value)) fail(`${location}.${index}`, `unknown reference ${value}`);
    if (seen.has(value)) fail(`${location}.${index}`, `duplicate reference ${value}`);
    seen.add(value);
  }
}

/** Each source directory has a single manifest. References are checked after merging all sources. */
export function loadCatalog(files: Record<string, string>): Catalog {
  const documents = new Map<string, ReturnType<typeof parse>[]>();
  for (const [path, text] of Object.entries(files).sort(([a], [b]) => a.localeCompare(b))) {
    const key = directory(path);
    const file = parse(path, text);
    const siblings = documents.get(key);
    if (siblings) siblings.push(file);
    else documents.set(key, [file]);
  }
  const manifests: Manifest[] = [];
  const catalog: Omit<Catalog, 'manifest' | 'manifests' | 'sourceById' | 'sourceByKind' | 'sourceIdByKind' | 'reprintedIn'> = {
    races: [], features: [], classes: [], skills: [], feats: [], deities: [], languages: [], spells: [],
    spellGrants: { domains: {}, bloodlines: {}, oracle: {}, witch: {}, shaman: {} }, subdomains: [], deitySubdomains: {},
    choiceGroups: [], ruleChoices: [], choiceGrants: [], choiceOptions: [], items: [], services: [], materials: [], itemAbilities: [], modifications: [], conditions: [], combatOptions: [], companions: [], lastingSpells: [],
  };
  const entities = new Map<string, string>();
  const groupLocations = new Map<string, string>();
  const grantLocations = new Map<string, string>();
  const sourceById = new Map<string, string>();
  const typedSources = new Map<string, Map<string, string>>();
  const manifestIds = new Map<string, Map<string, string>>();
  let currentManifest = '';
  const reprints: { path: string; manifest: string; kind: string; ids: string[]; location: string }[] = [];
  function recordManifest(kind: string, id: string) {
    const byKind = manifestIds.get(kind) ?? new Map<string, string>();
    byKind.set(id, currentManifest);
    manifestIds.set(kind, byKind);
  }
  const spellLevels: { spell: string; levels: Record<string, number>; location: string }[] = [];
  const spellGrantLocations = {
    domains: new Map<string, string>(), bloodlines: new Map<string, string>(), oracle: new Map<string, string>(), witch: new Map<string, string>(),
    shaman: new Map<string, string>(),
  };
  function addEntity(kind: string, entry: Entity, location: string, source: string) {
    if (entry.id.startsWith('hb-')) fail(location, 'IDs starting with hb- are reserved for homebrew');
    const byKind = typedSources.get(kind) ?? new Map<string, string>();
    const key = `${kind}:${entry.id}`;
    if (entities.has(key)) fail(location, `duplicate ID ${entry.id}; first declared at ${entities.get(key)}`);
    entities.set(key, location);
    byKind.set(entry.id, source);
    typedSources.set(kind, byKind);
    recordManifest(kind, entry.id);
    if (!sourceById.has(entry.id)) sourceById.set(entry.id, source);
  }
  function addGrant(input: Omit<ChoiceGrant, 'requiresOption'> & { requiresOption?: string | string[] }, location: string) {
    if (input.id.startsWith('hb-')) fail(location, 'IDs starting with hb- are reserved for homebrew');
    const { requiresOption, ...rest } = input;
    const grant: ChoiceGrant = { ...rest };
    if (requiresOption !== undefined) {
      grant.requiresOption = typeof requiresOption === 'string' ? [requiresOption] : requiresOption;
    }
    recordManifest('choice-grants', grant.id);
    register(grantLocations, grant.id, location, 'slot ID');
    catalog.choiceGrants.push(grant);
  }
  function addOption(option: ChoiceOption, location: string) {
    addEntity('choice-options', option, location, option.source);
    catalog.choiceOptions.push(option);
  }

  for (const [path, sourceFiles] of documents) {
    const sourceManifests = sourceFiles.filter((file) => file.document.kind === 'manifest');
    if (!sourceManifests.length) fail(path, 'missing manifest');
    if (sourceManifests.length > 1) {
      fail(sourceManifests[1].path, `duplicate manifest; first declared at ${sourceManifests[0].path}`);
    }
    const manifestFile = sourceManifests[0];
    if (manifestFile.document.kind !== 'manifest') continue;
    const { kind: _kind, ...manifest } = manifestFile.document;
    const source = manifest.book ?? manifest.name;
    currentManifest = manifest.id;
    addEntity('manifest', manifest, `${manifestFile.path}: id`, source);
    manifests.push(manifest);

    for (const { path: file, document } of sourceFiles) {
      if (document.kind === 'manifest') continue;
      if (document.kind === 'reprints') {
        for (const [index, entry] of document.entries.entries()) {
          reprints.push({ path: file, manifest: manifest.id, kind: entry.kind, ids: entry.ids, location: `${file}: entries.${index}` });
        }
        continue;
      }
      if (document.kind === 'subdomains') {
        for (const [index, entry] of document.entries.entries()) {
          addEntity('subdomains', entry, `${file}: entries.${index}.id`, source);
          catalog.subdomains.push(entry);
        }
        for (const [deity, grants] of Object.entries(document.deities)) {
          if (!Object.hasOwn(catalog.deitySubdomains, deity)) catalog.deitySubdomains[deity] = {};
          const permissions = catalog.deitySubdomains[deity];
          for (const [parent, variants] of Object.entries(grants)) {
            if (!Object.hasOwn(permissions, parent)) permissions[parent] = [];
            const allowed = permissions[parent];
            for (const id of variants) {
              if (allowed.includes(id)) fail(file, `duplicate subdomain permission ${deity}.${parent}.${id}`);
              allowed.push(id);
            }
          }
        }
        continue;
      }
      if (document.kind === 'spell-levels') {
        for (const [index, entry] of document.entries.entries()) {
          for (const classId of Object.keys(entry.levels)) {
            recordManifest(`spell-levels:${classId}`, entry.spell);
          }
          spellLevels.push({ ...entry, location: `${file}: entries.${index}` });
        }
        continue;
      }
      if (document.kind === 'spell-grants') {
        for (const key of ['domains', 'bloodlines'] as const) {
          for (const [id, rows] of Object.entries(document[key] ?? {})) {
            register(spellGrantLocations[key], id, `${file}: ${key}.${id}`, 'spell grant');
            catalog.spellGrants[key][id] = rows;
            recordManifest(`spell-grants:${key}`, id);
          }
        }
        for (const key of ['oracle', 'witch', 'shaman'] as const) {
          for (const id of Object.keys(document[key] ?? {})) {
            register(spellGrantLocations[key], id, `${file}: ${key}.${id}`, 'spell grant');
            if (key === 'oracle') catalog.spellGrants.oracle[id] = document.oracle![id];
            else if (key === 'witch') catalog.spellGrants.witch[id] = document.witch![id];
            else catalog.spellGrants.shaman[id] = document.shaman![id];
            recordManifest(`spell-grants:${key}`, id);
          }
        }
        continue;
      }
      if (document.kind === 'lasting-spells') {
        // The entry's id is its spell's id; it has no name of its own.
        for (const [index, entry] of document.entries.entries()) {
          addEntity(document.kind, { id: entry.id, name: entry.id }, `${file}: entries.${index}.id`, source);
          catalog.lastingSpells.push(entry);
        }
        continue;
      }
      for (const [index, entry] of document.entries.entries()) {
        const location = `${file}: entries.${index}`;
        if (document.kind === 'choice-groups') {
          register(groupLocations, entry.id, `${location}.id`, 'group ID');
        } else if (document.kind === 'choice-grants') {
          addGrant({ ...document.entries[index], source }, `${location}.id`);
        } else if (document.kind === 'choice-options') {
          addOption({ ...document.entries[index], source }, `${location}.id`);
        } else {
          addEntity(document.kind, entry, `${location}.id`, source);
        }
        if (document.kind !== 'races' && document.kind !== 'classes') continue;
        const owner: GrantOwner = { kind: document.kind === 'races' ? 'race' : 'class', id: entry.id };
        const effects = document.entries[index].effects;
        for (const [effectIndex, effect] of effects.entries()) {
          const effectLocation = `${location}.effects.${effectIndex}`;
          if (effect.kind === 'extra-feat') {
            addGrant({
              id: effect.id, name: `${entry.name} bonus feat`, source, owner, required: true,
              groupId: owner.kind === 'race' ? standardGroups.racialFeats : standardGroups.classFeats,
              allowance: { kind: 'fixed', count: effect.count },
              pool: { kind: 'feats', category: effect.category },
              ...('trait' in effect && effect.trait ? { trait: effect.trait } : {}),
            }, `${effectLocation}.id`);
          }
          if (effect.kind === 'ability-adjustment' && effect.ability === 'chosen') {
            const id = `${entry.id}-adjustment`;
            addGrant({
              id, name: 'Chosen racial adjustment', groupId: standardGroups.ability, source, owner,
              required: true, allowance: { kind: 'fixed', count: 1 }, pool: { kind: 'ability-adjustments' },
            }, effectLocation);
            for (const [ability, name] of Object.entries(abilityNames)) {
              addOption({
                id: entry.id === 'human' ? `racial-${ability}` : `${entry.id}-racial-${ability}`,
                name, groupId: standardGroups.ability, grantId: id, source, prerequisites: [],
                effects: [{ kind: 'ability-adjustment', ability: ability as AbilityId, value: effect.value }],
              }, effectLocation);
            }
          }
        }
      }

      switch (document.kind) {
        case 'races': catalog.races.push(...document.entries); break;
        case 'features': catalog.features.push(...document.entries); break;
        case 'classes': catalog.classes.push(...document.entries); break;
        case 'skills': catalog.skills.push(...document.entries); break;
        case 'feats': catalog.feats.push(...document.entries); break;
        case 'spells': catalog.spells.push(...document.entries); break;
        case 'items': catalog.items.push(...document.entries); break;
        case 'services': catalog.services.push(...document.entries); break;
        case 'item-materials': catalog.materials.push(...document.entries); break;
        case 'item-abilities': catalog.itemAbilities.push(...document.entries); break;
        case 'item-modifications': catalog.modifications.push(...document.entries); break;
        case 'conditions': catalog.conditions.push(...document.entries); break;
        case 'combat-options': catalog.combatOptions.push(...document.entries); break;
        case 'companions': catalog.companions.push(...document.entries); break;
        case 'deities': catalog.deities.push(...document.entries); break;
        case 'languages': catalog.languages.push(...document.entries); break;
        case 'choice-groups': catalog.choiceGroups.push(...document.entries); break;
        case 'rule-choices': catalog.ruleChoices.push(...document.entries as unknown as RuleChoice[]); break;
      }
    }
  }

  const spellIndexes = new Map(catalog.spells.map(({ id }, index) => [id, index]));
  const subdomainKeys = new Map<string, string>();
  const powers = new Map(catalog.features.map((feature) => [feature.id, feature]));
  const baseChoices = new Map(catalog.choiceOptions.map((option) => [option.id, option]));
  for (const entry of catalog.subdomains) {
    const location = entities.get(`subdomains:${entry.id}`)!;
    currentManifest = manifestIds.get('subdomains')!.get(entry.id)!;
    const source = typedSources.get('subdomains')!.get(entry.id)!;
    references(`${location}.powerIds`, entry.powerIds, powers);
    references(`${location}.parents`, entry.parents.map(({ domain }) => domain), { has: (id) => Object.hasOwn(catalog.spellGrants.domains, id) });
    for (const parent of entry.parents) {
      const key = subdomainKey(entry, parent.domain);
      register(subdomainKeys, key, location, 'subdomain spell key');
      if (Object.hasOwn(catalog.spellGrants.domains, key)) fail(location, `subdomain spell key collides with ${key}`);
      references(`${location}.replaceFeatureIds`, parent.replaceFeatureIds, {
        has: (id) => {
          const feature = powers.get(id);
          return feature?.source.kind === 'option' && feature.source.optionIds.includes(`cleric-domain-${parent.domain}`);
        },
      });
      for (const [level, rows] of Object.entries(parent.spellOverrides)) {
        references(`${location}.spellOverrides.${level}`, rows.map(({ spellId }) => spellId), spellIndexes);
      }
      for (const grantId of domainGrants) {
        const option = baseChoices.get(`${grantId}-${parent.domain}`);
        if (!option || (grantId === 'druid-bond' && entry.id === 'metal')) continue;
        const parentName = option.name.replace(/ domain$/i, '');
        const prefix = entry.apocryphal ? 'Apocryphal ' : '';
        addOption({
          id: `${grantId}-${key}`, grantId, groupId: option.groupId, source,
          name: entry.parents.length > 1 ? `${entry.name} (${option.name})` : entry.name,
          subdomainOf: option.id, subdomain: { subdomainId: entry.id, parentDomainId: parent.domain, spellKey: key },
          note: `${prefix}${parentName} subdomain. ${grantId === 'inquisitor-domain' ? 'Gain its powers.' : 'Gain its powers and domain spells.'}`,
          prerequisites: [
            ...(entry.prerequisites ?? []),
            { kind: 'deity-domain', id: parent.domain, subdomain: entry.id },
            ...option.prerequisites.filter(({ kind }) => kind !== 'deity-domain'),
          ],
          effects: option.effects,
        }, location);
      }
    }
  }
  for (const [id, grants] of Object.entries(catalog.deitySubdomains)) {
    const deity = catalog.deities.find((entry) => entry.id === id);
    if (!deity) fail('deity subdomains', `unknown deity ${id}`);
    for (const [parent, variants] of Object.entries(grants)) {
      if (!deity.domains?.includes(parent)) fail(`deity subdomains: ${id}`, `unknown parent ${parent}`);
      references(`deity subdomains: ${id}.${parent}`, variants, {
        has: (key) => catalog.subdomains.some((subdomain) => subdomain.id === key && subdomain.parents.some(({ domain }) => domain === parent)),
      });
    }
  }
  for (const { spell: id, levels, location } of spellLevels) {
    const index = spellIndexes.get(id) ?? fail(`${location}.spell`, `unknown reference ${id}`);
    const spell = catalog.spells[index];
    for (const classId of Object.keys(levels)) {
      if (Object.hasOwn(spell.levels, classId)) fail(`${location}.levels.${classId}`, `${id} already lists ${classId}`);
    }
    catalog.spells[index] = { ...spell, levels: { ...spell.levels, ...levels } };
  }
  // A class with `casting.spellList` casts every spell on that class's list at the same level (the investigator uses the alchemist formulae).
  const castingClasses = new Set(catalog.classes.map(({ id }) => id));
  for (const entry of catalog.classes) {
    const list = entry.progression?.casting?.spellList;
    if (!list) continue;
    if (!castingClasses.has(list)) fail(`${entities.get(`classes:${entry.id}`)!.replace(/\.id$/, '')}.progression.casting.spellList`, `unknown reference ${list}`);
    catalog.spells = catalog.spells.map((spell) => Object.hasOwn(spell.levels, list) && !Object.hasOwn(spell.levels, entry.id)
      ? { ...spell, levels: { ...spell.levels, [entry.id]: spell.levels[list]! } } : spell);
  }
  catalog.classes.sort((a, b) => a.name.localeCompare(b.name));
  // Core races and languages lead the pickers; other sources follow in load order.
  const coreFirst = (kind: string) => (a: { id: string }, b: { id: string }) =>
    Number(manifestIds.get(kind)?.get(a.id) !== 'core') - Number(manifestIds.get(kind)?.get(b.id) !== 'core');
  catalog.races.sort(coreFirst('races'));
  catalog.languages.sort(coreFirst('languages'));
  const reprintedIn: Record<string, Record<string, string[]>> = {};
  for (const { path, manifest: reprinting, kind, ids } of reprints) {
    for (const id of ids) {
      const owner = manifestIds.get(kind)?.get(id) ?? fail(path, `unknown ${kind} ${id}`);
      if (owner === reprinting) fail(path, `${id} already belongs to ${owner}`);
      const byId = reprintedIn[kind] ??= {};
      const list = byId[id] ??= [];
      if (!list.includes(reprinting)) list.push(reprinting);
    }
  }

  const manifest = manifests.find(({ id }) => id === 'core') ?? manifests[0];
  if (!manifest) fail('catalog', 'missing manifest');
  for (const kind of ['races', 'classes', 'skills', 'feats', 'languages', 'choiceGroups', 'choiceGrants'] as const) {
    if (!catalog[kind].length) fail(`catalog: ${kind}`, 'expected at least one entry');
  }
  function checkOwner(location: string, predicate: GrantOwner | Prerequisite) {
    if (predicate.kind === 'race') references(location, [predicate.id], races);
    if (predicate.kind === 'deity') references(location, [predicate.id], deities);
    if (predicate.kind === 'deity-group' && !catalog.deities.some(({ groups }) => groups?.some((group) => predicate.groups.includes(group)))) {
      fail(location, `unknown deity group ${predicate.groups.join(', ')}`);
    }
    if (predicate.kind === 'class' || predicate.kind === 'minimum-class-level') references(location, [predicate.id], classes);
    if (predicate.kind === 'skill-ranks') references(location, [predicate.id], skills);
    if (predicate.kind === 'feat') references(location, [predicate.id], feats);
    if (predicate.kind === 'feat-count') references(`${location}.ids`, predicate.ids, feats);
    if (predicate.kind === 'any-of') predicate.rules.forEach((rule, index) => checkOwner(`${location}.rules.${index}`, rule));
    if (predicate.kind === 'without-class-feature') references(`${location}.ids`, predicate.ids, new Set([...optionIds, ...featureIds]));
    if (predicate.kind === 'without-choice') references(`${location}.ids`, predicate.ids, optionIds);
    // APG's Ironhide names the orc, which only the Advanced Race Guide adds.
    if (predicate.kind === 'races') references(`${location}.ids`, predicate.ids, new Set([...races, 'orc']));
    if (predicate.kind === 'castable-spell') references(`${location}.ids`, predicate.ids, spellIds);
    if (predicate.kind === 'racial-trait') references(`${location}.ids`, predicate.ids, raceFeatureIds);
  }

  const races = new Set(catalog.races.map(({ id }) => id));
  const deities = new Set(catalog.deities.map(({ id }) => id));
  const classes = new Map(catalog.classes.map((entry) => [entry.id, entry]));
  const feats = new Set(catalog.feats.map(({ id, parameter }) => parameter?.baseId ?? id).concat(catalog.feats.map(({ id }) => id)));
  const skills = new Set(catalog.skills.map(({ id }) => id));
  const languages = new Set(catalog.languages.map(({ id }) => id));
  const entryLocation = (kind: string, id: string) => entities.get(`${kind}:${id}`)!.replace(/\.id$/, '');
  const archetypeCounts = new Map<string, number>();
  const archetypeFeatures = new Map<string, Set<string>>();
  const existingGrants = new Map(catalog.choiceGrants.map((grant) => [grant.id, grant]));
  const knownArchetypeGrant = (id: string) => existingGrants.has(id) || id === 'wizard-bonus' || id === 'magus-bonus';
  for (const option of catalog.choiceOptions) {
    const archetype = option.archetype;
    if (!archetype) continue;
    const location = entryLocation('choice-options', option.id);
    const at = `${location}.archetype`;
    const { classId } = archetype;
    const entry = classes.get(classId) ?? fail(`${at}.classId`, `unknown reference ${classId}`);
    const grantId = `${classId}-archetype`;
    if (option.grantId !== grantId || option.groupId !== 'class-features') {
      fail(`${location}.grantId`, `archetype options use ${grantId}`);
    }
    const rows = entry.progression?.levels ?? [];
    if (rows.some(({ features, featureIds }) => features.length !== (featureIds?.length ?? 0))) {
      fail(at, `${classId} rows must align features and featureIds`);
    }
    for (const kind of ['replaces', 'alters'] as const) {
      for (const [index, { featureId, levels }] of (archetype[kind] ?? []).entries()) {
        const path = `${at}.${kind}.${index}`;
        const matching = rows.filter(({ featureIds }) => featureIds?.includes(featureId));
        if (!matching.length) fail(`${path}.featureId`, `unknown reference ${featureId}`);
        for (const level of levels ?? []) {
          if (!matching.some((row) => row.level === level)) {
            fail(`${path}.levels`, `${classId} has no ${featureId} at level ${level}`);
          }
        }
      }
    }
    const added = archetypeFeatures.get(classId) ?? new Set<string>();
    for (const [index, { featureIds }] of (archetype.adds ?? []).entries()) {
      for (const id of featureIds) {
        const source = powers.get(id)?.source;
        if (source?.kind !== 'class' || source.classId !== classId || !('featureId' in source) || source.featureId !== id) {
          fail(`${at}.adds.${index}.featureIds`, `unknown reference ${id}`);
        }
        added.add(id);
      }
    }
    archetypeFeatures.set(classId, added);
    for (const [index, { id, levels }] of (archetype.removesGrants ?? []).entries()) {
      const path = `${at}.removesGrants.${index}`;
      if (!knownArchetypeGrant(id)) fail(`${path}.id`, `unknown reference ${id}`);
      const trigger = existingGrants.get(id)?.trigger;
      if (trigger?.kind === 'class-level') {
        for (const level of levels ?? []) {
          if (!trigger.levels.includes(level)) fail(`${path}.levels`, `${id} has no level ${level}`);
        }
      }
    }
    for (const [index, bonus] of (archetype.bonusFeats ?? []).entries()) {
      if (!knownArchetypeGrant(bonus.grantId)) {
        fail(`${at}.bonusFeats.${index}.grantId`, `unknown reference ${bonus.grantId}`);
      }
    }
    references(`${at}.classSkills.add`, archetype.classSkills?.add ?? [], skills);
    references(`${at}.classSkills.remove`, archetype.classSkills?.remove ?? [], skills);
    archetypeCounts.set(classId, (archetypeCounts.get(classId) ?? 0) + 1);
  }
  for (const [classId, count] of archetypeCounts) {
    currentManifest = manifestIds.get('classes')!.get(classId)!;
    addGrant({
      id: `${classId}-archetype`, name: 'Archetype', groupId: 'class-features',
      owner: { kind: 'class', id: classId }, allowance: { kind: 'fixed', count: Math.min(3, count) },
      pool: { kind: 'options' }, required: false, trigger: { kind: 'class-level', classId, levels: [1] },
      source: typedSources.get('classes')!.get(classId)!,
    }, `${entryLocation('classes', classId)}.archetype`);
  }
  const optionIds = new Set(catalog.choiceOptions.map(({ id }) => id));
  const alternateTraitOptionIds = new Set(catalog.choiceOptions.filter(({ groupId }) => groupId === 'alternate-racial-traits').map(({ id }) => id));
  const stateLocations = new Map<string, string>();
  const stateOwners = new Map<string, { classId: string; name: string; encounter?: boolean }>();
  for (const feature of catalog.features) {
    if (!feature.state) continue;
    const { id, name, encounter } = feature.state;
    const location = `${entryLocation('features', feature.id)}.state.id`;
    const classId = feature.source.kind === 'class' ? feature.source.classId : undefined;
    const previous = stateOwners.get(id);
    const related = classId && previous && (classes.get(classId)?.alternateOf === previous.classId
      || classes.get(previous.classId)?.alternateOf === classId);
    if (related && previous.name === name && previous.encounter === encounter) {
      // Allow one pair of alternate classes to share a state, with the original location retained for errors.
      stateOwners.delete(id);
    } else {
      register(stateLocations, id, location, 'state ID');
      if (classId) stateOwners.set(id, { classId, name, encounter });
    }
    feature.state.choices?.forEach(({ id }, index) => {
      register(stateLocations, id, `${entryLocation('features', feature.id)}.state.choices.${index}.id`, 'state ID');
    });
  }
  const substituteSkills = new Set([...skills, 'knowledge', 'craft', 'perform']);
  const skillTargets = new Set([...substituteSkills, 'profession', 'all']);
  const shieldStates = ['buckler', 'light', 'heavy', 'tower'].map((type) => `equipment-shield-${type}`);
  const equipmentStates = new Set(['equipment-unarmored', 'equipment-not-heavy', 'equipment-armored', 'equipment-two-weapons', ...shieldStates]);
  const spellSchools = new Set(catalog.spells.map(({ school }) => school));
  const spellDescriptors = new Set(catalog.spells.flatMap(({ descriptors }) => descriptors ?? []));
  const combatOptionIds = new Map<string, string>();
  for (const [index, option] of catalog.combatOptions.entries()) {
    const location = entryLocation('combat-options', option.id) || `combat-options.${index}`;
    register(combatOptionIds, option.id, location, 'combat option ID');
    if (stateLocations.has(option.id)) fail(`${location}.id`, `${option.id} is also a state ID`);
  }
  const optionGates = new Set<string>([...combatOptionIds.keys(), ...sessionGates]);
  const weaponTargets = new Set([
    ...catalog.items.filter(({ type }) => type === 'weapon').map(({ id }) => id),
    ...catalog.feats.flatMap(({ parameter }) => parameter?.kind === 'weapon' ? [parameter.target] : []), 'unarmed-strike',
  ]);
  const featureIds = new Set(catalog.features.map(({ id }) => id));
  const raceFeatureRaces = new Map(catalog.features.flatMap(({ id, source }) => source.kind === 'race' ? [[id, source.raceId] as const] : []));
  const raceFeatureIds = new Set(raceFeatureRaces.keys());
  function checkTrait(location: string, trait: string | undefined, raceId: string | undefined) {
    if (trait === undefined) return;
    references(location, [trait], raceFeatureIds);
    if (raceId !== undefined && raceFeatureRaces.get(trait) !== raceId) fail(location, `${trait} is not a trait of ${raceId}`);
  }
  const grantIds = new Set(catalog.choiceGrants.map(({ id }) => id));
  const classFeatureIds = new Set(catalog.classes.flatMap(({ progression }) => progression?.levels.flatMap(({ featureIds }) => featureIds ?? []) ?? []));
  /** An amount, or anything nested in an effect field, that reads the property's enhancement bonus. */
  const usesEnhancement = (amount: unknown): boolean => typeof amount === 'object' && amount !== null
    && ('enhancement' in amount || Object.values(amount).some(usesEnhancement));
  function checkEffects(location: string, effects: Effect[], property = false, allowRaceOnly = false, featureContext = false) {
    effects.forEach((effect, index) => {
      const at = `${location}.${index}`;
      if (!allowRaceOnly && (effect.kind === 'base-speed' || effect.kind === 'language-rules')) {
        fail(at, `${effect.kind} belongs on a race feature or an alternate racial trait`);
      }
      if (!featureContext && effect.kind === 'feat-equivalent') {
        fail(at, 'feat-equivalent belongs on a feature');
      }
      if (!featureContext && effect.kind === 'grant-feat' && effect.minimumAbility) {
        fail(at, "minimumAbility belongs on a feature's grant-feat");
      }
      for (const [field, amount] of Object.entries(effect)) {
        if (property && field === 'value') continue;
        if (usesEnhancement(amount)) fail(`${at}.${field}.enhancement`, 'enhancement needs an item property');
      }
      if (effect.kind === 'feature-modifier') {
        if (effect.features) references(`${at}.features`, effect.features, featureIds);
        if (effect.classFeatures) references(`${at}.classFeatures`, effect.classFeatures, classFeatureIds);
      }
      if (effect.kind === 'armor-adjustment' && effect.feature) references(`${at}.feature`, [effect.feature], featureIds);
      if (effect.kind === 'extra-choice') references(`${at}.grant`, [effect.grant], grantIds);
      if (effect.kind === 'option-modifier') references(`${at}.option`, [effect.option], combatOptionIds);
      if (effect.kind === 'grant-feat') references(`${at}.id`, [effect.id], feats);
      if (effect.kind === 'feat-equivalent') references(`${at}.id`, [effect.id], feats);
      if (effect.kind === 'language') references(`${at}.id`, [effect.id], languages);
      if (effect.kind === 'language-rules' && effect.automatic) references(`${at}.automatic`, effect.automatic, languages);
      if (effect.kind === 'cmb-class-level') references(`${at}.classId`, [effect.classId], classes);
      if (effect.kind === 'spell-modifier') {
        if (effect.classId) references(`${at}.classId`, [effect.classId], classes);
        references(`${at}.schools`, effect.schools ?? [], spellSchools);
        references(`${at}.descriptors`, effect.descriptors ?? [], spellDescriptors);
      }
      if (effect.kind === 'skill-modifier' && effect.atTenRanks !== undefined && !skills.has(effect.skill)) {
        fail(`${at}.atTenRanks`, 'atTenRanks needs a single skill');
      }
      if (effect.kind === 'casting-score') {
        references(`${at}.classId`, [effect.classId], classes);
        references(`${at}.requires`, effect.requires, new Set([...optionIds, ...featureIds]));
      }
      if (effect.kind === 'domain-caster-level') references(`${at}.options`, effect.options, optionIds);
      if (effect.kind === 'spell-list' || effect.kind === 'spell-list-choice') references(`${at}.classId`, [effect.classId], classes);
      if (effect.kind === 'spell-list') references(`${at}.spells`, Object.keys(effect.spells), spellIndexes);
      if (effect.kind === 'spell-list-choice') references(`${at}.fromClasses`, effect.fromClasses, classes);
      if (effect.kind === 'skill-substitute') {
        references(`${at}.from`, [effect.from], skills);
        references(`${at}.skills`, effect.skills, skills);
      }
      if (effect.kind === 'skill-unavailable') references(`${at}.except`, effect.except, skills);
      else if ('skill' in effect && effect.skill !== undefined) {
        const targets = effect.kind === 'skill-focus' ? skills : effect.kind === 'ability-substitute' ? substituteSkills : skillTargets;
        references(`${at}.skill`, [effect.skill], targets);
      }
      for (const [field, gates] of [
        ['when', 'when' in effect ? effect.when : undefined],
        ['unless', 'unless' in effect ? effect.unless : undefined],
      ] as const) {
        for (const gate of gateIds(gates)) {
          if (!stateLocations.has(gate) && !equipmentStates.has(gate) && !optionGates.has(gate)) {
            fail(`${at}.${field}`, `unknown state ${gate}`);
          }
        }
      }
      if (effect.kind === 'ability-bonus' && effect.when?.startsWith('equipment-')) {
        fail(`${at}.when`, 'ability bonuses cannot depend on equipment states');
      }
      if (effect.kind === 'weapon-critical') references(`${at}.weapon`, [effect.weapon], weaponTargets);
      if (effect.kind === 'stat-modifier' && effect.weapon) references(`${at}.weapon`, [effect.weapon], weaponTargets);
      if (effect.kind === 'ability-substitute' && effect.weapon && effect.weapon !== 'deity-favored') {
        references(`${at}.weapon`, [effect.weapon], weaponTargets);
      }
    });
  }
  {
    const optionById = new Map(catalog.combatOptions.map((option) => [option.id, option]));
    for (const option of catalog.combatOptions) {
      const location = entryLocation('combat-options', option.id);
      references(`${location}.feats`, option.feats ?? [], feats);
      references(`${location}.features`, option.features ?? [], featureIds);
      references(`${location}.choiceOptions`, option.choiceOptions ?? [], optionIds);
      references(`${location}.excludes`, option.excludes ?? [], combatOptionIds);
      references(`${location}.replaces`, option.replaces ?? [], combatOptionIds);
      references(`${location}.blockedBy`, option.blockedBy ?? [], new Set(catalog.conditions.map(({ id }) => id)));
      if (option.spends) references(`${location}.spends.feature`, [option.spends.feature], featureIds);
      for (const gate of gateIds(option.when)) {
        if (!stateLocations.has(gate) && !combatOptionIds.has(gate) && !(sessionGates as readonly string[]).includes(gate)) fail(`${location}.when`, `unknown state or option ${gate}`);
        if (optionById.get(gate)?.when !== undefined) fail(`${location}.when`, `${gate} has its own when and can't be a gate`);
      }
      for (const [index, stat] of option.effects.entries()) {
        if (stat.ranks) references(`${location}.effects.${index}.ranks.skill`, [stat.ranks.skill], skills);
        if (stat.weapon) references(`${location}.effects.${index}.weapon`, [stat.weapon], weaponTargets);
      }
      if (option.extraAttacks?.weapon) references(`${location}.extraAttacks.weapon`, [option.extraAttacks.weapon], weaponTargets);
      for (const weapon of option.lines?.weapons ?? []) references(`${location}.lines.weapons`, [weapon], weaponTargets);
    }
  }
  for (const entry of catalog.classes) {
    const location = entryLocation('classes', entry.id);
    if (entry.alternateOf) {
      const parent = classes.get(entry.alternateOf) ?? fail(`${location}.alternateOf`, `unknown reference ${entry.alternateOf}`);
      if (parent.alternateOf) fail(`${location}.alternateOf`, `${parent.id} cannot itself be an alternate class`);
    }
    references(`${location}.classSkills`, entry.classSkills, skills);
    if (!entry.prestige && (entry.requirements || entry.advancesSpellcasting)) {
      fail(location, 'requirements and advancesSpellcasting need prestige: true');
    }
    const progression = entry.progression;
    if (!progression) continue;
    const first = progression.levels[0];
    const firstBab = progression.bab === 'fast' ? 1 : 0;
    if (entry.bab !== firstBab || (['fort', 'ref', 'will'] as const).some((save) =>
      entry[save] !== (progression.goodSaves.includes(save) ? (entry.prestige ? 1 : 2) : 0))) fail(location, 'first class level disagrees with progression');
    for (const row of progression.levels) {
      if (row.slots?.some((slot) => slot !== null) && (!progression.casting || row.level < progression.casting.firstLevel)) {
        fail(`${location}.progression.levels.${row.level - 1}.slots`, 'slots granted before casting begins');
      }
      if (row.known && progression.casting?.mode !== 'known') fail(location, 'spells known require a known caster');
    }
    if (!first) fail(location, 'first class level is missing');
  }
  const itemIds = new Map(catalog.items.map((entry) => [entry.id, entry]));
  const groupIds = new Set(Object.keys(weaponGroupNames));
  for (const entry of catalog.items) {
    const location = entryLocation('items', entry.id);
    if (entry.type === 'weapon') {
      if (entry.ammo && itemIds.get(entry.ammo)?.type !== 'ammunition') fail(`${location}.ammo`, `unknown reference ${entry.ammo}`);
      references(`${location}.groups`, entry.groups, groupIds);
      const gun = entry.firearm;
      if (gun) {
        if (gun.melee) {
          const melee = itemIds.get(gun.melee);
          if (melee?.type !== 'weapon' || melee.firearm) fail(`${location}.firearm.melee`, `unknown reference ${gun.melee}`);
        }
        if (entry.ammo) {
          const ammo = itemIds.get(entry.ammo);
          if (ammo?.type !== 'ammunition' || ammo.firearm?.kind !== gun.kind) {
            fail(`${location}.ammo`, 'ammo must be firearm ammunition of the same kind');
          }
        }
        if (gun.burst && gun.kind === 'advanced') fail(`${location}.firearm.burst`, 'burst is for early firearms');
      }
    }
    if (entry.type === 'ammunition' && entry.countsAs && itemIds.get(entry.countsAs)?.type !== 'ammunition') {
      fail(`${location}.countsAs`, `unknown reference ${entry.countsAs}`);
    }
    if (entry.effects) checkEffects(`${location}.effects`, entry.effects);
  }
  for (const material of catalog.materials) {
    const location = entryLocation('item-materials', material.id);
    for (const [index, rule] of material.fits.entries()) references(`${location}.fits.${index}.items`, rule.items ?? [], itemIds);
    for (const [index, rule] of (material.strengthened?.fits ?? []).entries()) {
      references(`${location}.strengthened.fits.${index}.items`, rule.items ?? [], itemIds);
    }
    references(`${location}.armor.checkPenaltyItems`, Object.keys(material.armor?.checkPenaltyItems ?? {}), itemIds);
    if (material.armor?.effects) checkEffects(`${location}.armor.effects`, material.armor.effects);
    if (material.shield?.effects) checkEffects(`${location}.shield.effects`, material.shield.effects);
  }
  const abilityIds = new Set(catalog.itemAbilities.map(({ id }) => id));
  for (const ability of catalog.itemAbilities) {
    const location = entryLocation('item-abilities', ability.id);
    references(`${location}.excludes`, ability.excludes ?? [], abilityIds);
    references(`${location}.requires.items`, ability.requires?.items ?? [], itemIds);
    if (ability.excludes?.includes(ability.id)) fail(`${location}.excludes`, 'an ability cannot exclude itself');
    if (ability.effects) checkEffects(`${location}.effects`, ability.effects, true);
    const when = ability.weapon?.enhancementWhen;
    if (when && !stateLocations.has(when.state)) fail(`${location}.weapon.enhancementWhen.state`, `unknown state ${when.state}`);
  }
  for (const modification of catalog.modifications) {
    const location = entryLocation('item-modifications', modification.id);
    references(`${location}.noShift`, modification.noShift ?? [], itemIds);
    if (modification.drawback?.effects) checkEffects(`${location}.drawback.effects`, modification.drawback.effects);
  }
  const conditionIds = new Set(catalog.conditions.map(({ id }) => id));
  for (const entry of catalog.items) {
    if (entry.onUse) references(`${entryLocation('items', entry.id)}.onUse.condition`, [entry.onUse.condition], conditionIds);
  }
  const placements: Record<string, string[]> = {
    wondrous: ['worn', 'held', 'carried'], armor: ['worn', 'carried'], shield: ['worn', 'wielded', 'carried'],
    weapon: ['wielded', 'held', 'carried'], ammunition: ['wielded', 'carried'], gear: ['worn', 'held', 'carried'], 'spell-item': ['held', 'carried'],
  };
  function checkActivations(activations: ItemActivation[] | undefined, resources: Record<string, ActivationResource> | undefined, location: string, owner: Item | undefined) {
    const pools = resources ?? {};
    if (activations === undefined) {
      if (resources !== undefined) fail(`${location}.activationResources`, 'resources require activations');
      return;
    }
    const seen = new Set<string>();
    for (const [index, power] of activations.entries()) {
      const at = `${location}.activations.${index}`;
      if (seen.has(power.id)) fail(`${at}.id`, `duplicate activation ${power.id}`);
      seen.add(power.id);
      if (power.spell) references(`${at}.spell.id`, [power.spell.id], spellIds);
      if (owner && power.placement && !placements[owner.type]!.includes(power.placement)) {
        fail(`${at}.placement`, `${power.placement} is not a placement for ${owner.type} items`);
      }
      if (power.trigger !== undefined && !(power.spell && power.spend)
        && power.outcomes.length < 2 && !power.outcomes.some(({ effects }) => effects.length)) {
        fail(`${at}.trigger`, 'a trigger needs outcomes to record');
      }
      const outcomeIds = new Set<string>();
      const spends = [power.spend, ...power.outcomes.map(({ spend }) => spend)];
      for (const [spendIndex, spend] of spends.entries()) {
        if (!spend) continue;
        const resource = pools[spend.resource];
        const where = spendIndex === 0 ? `${at}.spend` : `${at}.outcomes.${spendIndex - 1}.spend`;
        if (!resource) fail(`${where}.resource`, `unknown resource ${spend.resource}`);
        if (spend.amount > resource.capacity) fail(`${where}.amount`, `${spend.resource} holds only ${resource.capacity}`);
      }
      for (const [outcomeIndex, outcome] of power.outcomes.entries()) {
        const where = `${at}.outcomes.${outcomeIndex}`;
        if (outcomeIds.has(outcome.id)) fail(`${where}.id`, `duplicate outcome ${outcome.id}`);
        outcomeIds.add(outcome.id);
        if (outcome.effects.some(({ duration }) => duration.kind === 'until-dismissed')
          && outcome.effects.some(({ duration }) => duration.kind !== 'until-dismissed')) {
          fail(`${where}.effects`, 'an until-dismissed effect cannot share an outcome with another duration');
        }
        for (const [effectIndex, effect] of outcome.effects.entries()) {
          const here = `${where}.effects.${effectIndex}`;
          if (effect.condition) references(`${here}.condition`, [effect.condition], conditionIds);
          if (effect.condition && effect.target !== 'self') fail(`${here}.condition`, 'only a self effect applies a sheet condition');
          if (effect.sheet && effect.target !== 'self') fail(`${here}.sheet`, 'only a self effect changes the sheet');
          if (effect.suspends) references(`${here}.suspends.conditions`, effect.suspends.conditions, conditionIds);
          if (effect.suspends && effect.target !== 'self') fail(`${here}.suspends`, 'only a self effect suspends conditions');
          if (effect.sheet) checkEffects(`${here}.sheet`, effect.sheet, owner === undefined);
          if (effect.target === 'target' && !effect.label) fail(`${here}.label`, 'a target effect needs a label');
          if (effect.duration.kind === 'round-pool') {
            const resource = pools[effect.duration.resource];
            // A charge pool can pay rounds too, such as the Bottle of shadows' one charge per round of service.
            if (resource?.kind !== 'round-pool' && resource?.kind !== 'charges') fail(`${here}.duration.resource`, `unknown round pool ${effect.duration.resource}`);
            if (effect.clock === 'reported') fail(`${here}.clock`, 'a round pool is paid by the owner');
          }
          if (effect.duration.kind === 'charges-left' && pools[effect.duration.resource]?.kind !== 'charges') {
            fail(`${here}.duration.resource`, `unknown charge pool ${effect.duration.resource}`);
          }
          if (effect.duration.kind === 'turn-boundary' && effect.clock !== 'owner-turn') fail(`${here}.clock`, 'a turn boundary uses the owner-turn clock');
          if (effect.duration.kind === 'dice' && effect.duration.sides * effect.duration.count < 1) fail(`${here}.duration`, 'empty dice');
        }
      }
    }
  }
  const spellIds = new Set(catalog.spells.map(({ id }) => id));
  for (const entry of catalog.classes) {
    entry.requirements?.forEach((predicate, index) => checkOwner(`${entryLocation('classes', entry.id)}.requirements.${index}`, predicate));
  }
  const weaponIds = new Set(catalog.items.filter(({ type }) => type === 'weapon').map(({ id }) => id));
  const materialIds = new Set(catalog.materials.map(({ id }) => id));
  const classIds = new Set(catalog.classes.map(({ id }) => id));
  const raceIds = new Set(catalog.races.map(({ id }) => id));
  // Wielder variants may name a class no source adds yet; they stay inactive until it exists.
  const futureClasses = new Set(['antipaladin']);
  for (const entry of catalog.items) {
    const location = entryLocation('items', entry.id);
    if (entry.heldEffects) checkEffects(`${location}.heldEffects`, entry.heldEffects);
    if (entry.pick) {
      // Every value of the pool must give valid effects, as for a rule choice.
      const pool = entry.pick.kind === 'skill' ? catalog.skills.map(({ id }) => id) : Object.keys(maneuverNames);
      for (const value of pool) {
        const filled = entry.pick.effects.map((template) => fillEffect(template, value, 'sample'));
        for (const [index, effect] of filled.entries()) {
          const parsed = characterEffect.safeParse(effect);
          if (!parsed.success) fail(`${location}.pick.effects.${index}`, parsed.error.issues[0].message);
        }
        checkEffects(`${location}.pick.effects`, filled.map((effect) => characterEffect.parse(effect) as Effect));
      }
    }
    const fixed = entry.type === 'weapon' || entry.type === 'ammunition' || entry.type === 'armor' || entry.type === 'shield' ? entry.fixed : undefined;
    if (entry.type === 'weapon' && entry.hidesPropertyPowers && !fixed) fail(`${location}.hidesPropertyPowers`, 'requires fixed properties');
    if (fixed) {
      const second = 'second' in fixed ? fixed.second : undefined;
      references(`${location}.fixed.abilities`, fixed.abilities ?? [], abilityIds);
      references(`${location}.fixed.second.abilities`, second?.abilities ?? [], abilityIds);
      if (fixed.material) references(`${location}.fixed.material`, [fixed.material], materialIds);
      const kind = customKind(entry);
      const applied = [...(fixed.abilities ?? []), ...(second?.abilities ?? []), ...(fixed.wielder ?? []).flatMap(({ abilities }) => abilities ?? [])];
      for (const id of new Set(applied)) {
        const ability = catalog.itemAbilities.find((candidate) => candidate.id === id);
        // A thrown-weapon ability can be printed on a weapon the item itself makes throwable, such as the dwarven thrower.
        if (ability && kind && !ability.appliesTo.includes(kind) && !(entry.type === 'weapon' && ability.requires?.thrown)) {
          fail(`${location}.fixed.abilities`, `${id} does not apply to ${kind}`);
        }
      }
      for (const [index, variant] of (fixed.wielder ?? []).entries()) {
        const at = `${location}.fixed.wielder.${index}`;
        references(`${at}.abilities`, variant.abilities ?? [], abilityIds);
        if (variant.class && !futureClasses.has(variant.class)) references(`${at}.class`, [variant.class], classIds);
        if (variant.race) references(`${at}.race`, [variant.race], raceIds);
      }
      for (const id of entry.type === 'weapon' ? entry.hidesPropertyPowers ?? [] : []) {
        if (!applied.includes(id)) fail(`${location}.hidesPropertyPowers`, `${id} is not one of the item's fixed properties`);
      }
      const choices = fixed.choices ?? {};
      for (const id of new Set([...applied, ...Object.keys(choices)])) {
        const choice = applied.includes(id) ? catalog.itemAbilities.find((ability) => ability.id === id)?.choice : undefined;
        const values: readonly string[] | undefined = choice === 'creature-type' ? creatureTypes
          : choice === 'element' ? elementTypes : choice ? energyTypes : undefined;
        if (values ? !values.includes(choices[id] ?? '') : Object.hasOwn(choices, id)) {
          fail(`${location}.fixed.choices.${id}`, 'invalid fixed ability choice');
        }
      }
    }
    if ((entry.type === 'armor' || entry.type === 'shield') && entry.modes) {
      const seen = new Set<string>();
      for (const [index, mode] of entry.modes.entries()) {
        if (seen.has(mode.id)) fail(`${location}.modes.${index}.id`, `duplicate mode ${mode.id}`);
        seen.add(mode.id);
        checkEffects(`${location}.modes.${index}.effects`, mode.effects);
      }
    }
    if (entry.type === 'gear' || entry.type === 'weapon') {
      const seen = new Set<string>();
      for (const [index, form] of (entry.weaponForms ?? []).entries()) {
        const at = `${location}.weaponForms.${index}`;
        if (seen.has(form.id)) fail(`${at}.id`, `duplicate weapon form ${form.id}`);
        seen.add(form.id);
        references(`${at}.weapon`, [form.weapon], weaponIds);
        references(`${at}.abilities`, form.abilities ?? [], abilityIds);
        references(`${at}.second.abilities`, form.second?.abilities ?? [], abilityIds);
      }
    }
    if (entry.type === 'gear' && entry.spellbook) {
      entry.spellbook.spells.forEach(({ id }, index) =>
        references(`${location}.spellbook.spells.${index}.id`, [id], spellIds));
    }
    checkActivations(entry.activations, entry.activationResources, `${entryLocation('items', entry.id)}`, entry);
    if (entry.lootOnly && entry.activations === undefined && entry.type !== 'gear') fail(`${entryLocation('items', entry.id)}.lootOnly`, 'loot-only items must have activations');
  }
  for (const ability of catalog.itemAbilities) {
    checkActivations(ability.activations, ability.activationResources, entryLocation('item-abilities', ability.id), undefined);
  }
  for (const condition of catalog.conditions) {
    const location = entryLocation('conditions', condition.id);
    references(`${location}.replaces`, condition.replaces ?? [], conditionIds);
    if (condition.replaces?.includes(condition.id)) fail(`${location}.replaces`, 'a condition cannot replace itself');
    checkEffects(`${location}.effects`, condition.effects);
  }
  const companionIndexes = new Map(catalog.companions.map(({ id }, index) => [id, index]));
  for (const option of catalog.choiceOptions) {
    if (!option.companion) continue;
    const location = `${entryLocation('choice-options', option.id)}.companion`;
    const index = companionIndexes.get(option.companion) ?? fail(location, `unknown reference ${option.companion}`);
    const entry = catalog.companions[index];
    if (entry.optionIds.includes(option.id)) fail(location, `${option.id} is already listed by ${entry.id}`);
    catalog.companions[index] = { ...entry, optionIds: [...entry.optionIds, option.id] };
  }
  for (const entry of catalog.companions) {
    if ((entry.type === 'animal' || entry.type === 'familiar') && !entry.optionIds.length) fail('companions.yaml', `${entry.id} has no options`);
  }
  const companionOptionGrants = ['druid-companion', 'ranger-companion', 'paladin-mount', 'wizard-familiar', 'sorcerer-familiar',
    'cavalier-mount', 'samurai-mount', 'magus-familiar', 'cleric-companion', 'inquisitor-companion', 'druid-domain-companion', 'witch-familiar', 'shaman-spirit-animal'];
  const companionByOption = new Map<string, string>();
  for (const entry of catalog.companions) {
    const location = entryLocation('companions', entry.id);
    references(`${location}.optionIds`, entry.optionIds, optionIds);
    references(`${location}.skills`, Object.keys(entry.skills ?? {}), skills);
    references(`${location}.racial`, Object.keys(entry.racial ?? {}), skills);
    for (const optionId of entry.optionIds) {
      const other = companionByOption.get(optionId);
      if (other) fail(`${location}.optionIds`, `option ${optionId} is also used by ${other}`);
      companionByOption.set(optionId, entry.id);
    }
  }
  if (catalog.companions.length) {
    for (const option of catalog.choiceOptions) {
      if (option.grantId && companionOptionGrants.includes(option.grantId) && !companionByOption.has(option.id)) {
        fail('companions.yaml', `no companion entry for option ${option.id}`);
      }
    }
  }
  for (const condition of catalog.conditions) {
    if (condition.spell) references(`${entryLocation('conditions', condition.id)}.spell`, [condition.spell], spellIds);
  }
  for (const entry of catalog.lastingSpells) {
    const location = entryLocation('lasting-spells', entry.id);
    references(`${location}.id`, [entry.id], spellIds);
    if (entry.charges && entry.attackCost) fail(location, 'charges and attackCost can not both be set');
    if (entry.concentration && 'rounds' in entry.duration) fail(location, 'concentration needs a per-level duration');
    for (const [index, line] of entry.lines.entries()) {
      if (line.critical === 'deity' && !line.attack) fail(`${location}.lines.${index}`, 'critical deity needs an attack');
    }
  }
  for (const spell of catalog.spells) {
    const location = entryLocation('spells', spell.id);
    references(`${location}.levels`, Object.keys(spell.levels), classes);
    const { components } = spell;
    if (!components) continue;
    const checkUses = (at: string, uses: { item: string }[] | undefined) => {
      for (const [index, use] of (uses ?? []).entries()) {
        if (!itemIds.has(use.item)) fail(`${at}.${index}.item`, `unknown reference ${use.item}`);
      }
    };
    checkUses(`${location}.components.materials`, components.materials);
    checkUses(`${location}.components.foci`, components.foci);
    components.variants?.forEach((variant, index) => checkUses(`${location}.components.variants.${index}.materials`, variant.materials));
  }
  for (const key of ['domains', 'bloodlines'] as const) {
    for (const [id, rows] of Object.entries(catalog.spellGrants[key])) {
      const location = spellGrantLocations[key].get(id)!;
      for (const [level, spellId] of Object.entries(rows)) {
        if (Number(level) > (key === 'domains' ? 9 : 20)) fail(`${location}.${level}`, 'invalid grant level');
        references(`${location}.${level}`, [spellId], spellIds);
      }
    }
  }
  for (const [id, rows] of Object.entries(catalog.spellGrants.oracle)) {
    const location = spellGrantLocations.oracle.get(id)!;
    if (!optionIds.has(id)) fail(location, `unknown choice option ${id}`);
    const seen = new Set<string>();
    for (const [index, { spell }] of rows.entries()) {
      const at = `${location}.${index}.spell`;
      if (!spellIds.has(spell)) fail(at, `unknown reference ${spell}`);
      if (seen.has(spell)) fail(at, `duplicate spell ${spell}`);
      seen.add(spell);
    }
  }
  for (const [id, rows] of Object.entries(catalog.spellGrants.shaman)) {
    const location = spellGrantLocations.shaman.get(id)!;
    if (!id.startsWith('shaman-spirit-') || !catalog.choiceOptions.some((option) => option.id === id && option.grantId === 'shaman-spirit')) {
      fail(location, `unknown Shaman spirit ${id}`);
    }
    references(location, rows.map(({ spell }) => spell), spellIds);
    for (let level = 1; level <= 9; level++) {
      if (rows.filter((row) => row.level === level).length !== 1) fail(location, `spirit magic needs exactly one spell at level ${level}`);
    }
  }
  for (const [id, rows] of Object.entries(catalog.spellGrants.witch)) {
    const location = spellGrantLocations.witch.get(id)!;
    if (!catalog.choiceOptions.some((option) => option.id === id
      && (option.grantId === 'witch-patron' || option.archetype?.classId === 'witch'))) {
      fail(location, `unknown Witch patron ${id}`);
    }
    references(location, rows.map(({ spell }) => spell), spellIds);
    for (let level = 1; level <= 9; level++) {
      const atLevel = rows.filter((row) => row.level === level);
      if (id === 'witch-patron-water' && level === 1) {
        const choices = new Set(catalog.choiceOptions.filter(({ grantId }) => grantId === 'witch-water').map(({ id }) => id));
        if (atLevel.length !== 2 || new Set(atLevel.map(({ choice }) => choice)).size !== 2 ||
            atLevel.some(({ choice }) => !choice || !choices.has(choice))) {
          fail(location, 'Water requires two distinct first-level variants');
        }
      } else if (atLevel.length !== 1 || atLevel[0].choice !== undefined) {
        fail(location, `expected one unconditional grant at spell level ${level}`);
      }
    }
  }
  for (const race of catalog.races) {
    const location = entryLocation('races', race.id);
    checkEffects(`${location}.effects`, race.effects);
    checkTrait(`${location}.favoredClassTrait`, race.favoredClassTrait, race.id);
    race.effects.forEach((effect, index) => {
      if ('trait' in effect) checkTrait(`${location}.effects.${index}.trait`, effect.trait, race.id);
    });
    references(`${location}.languages`, race.languages, languages);
    references(`${location}.bonusLanguages`, race.bonusLanguages, languages);
    if (race.bonusLanguages.some((id) => race.languages.includes(id))) {
      fail(`${location}.bonusLanguages`, 'automatic language cannot also be a bonus option');
    }
  }
  for (const feature of catalog.features) {
    const location = entryLocation('features', feature.id);
    const { source, trait, minimumAbility } = feature;
    if (trait && (source.kind !== 'race' || trait === feature.id || raceFeatureRaces.get(trait) !== source.raceId)) {
      fail(`${location}.trait`, `unknown racial trait ${trait}`);
    }
    if (minimumAbility && feature.effects.length) {
      fail(`${location}.minimumAbility`, 'minimumAbility only gates uses; move effects to another feature');
    }
    if (feature.state?.stance && (source.kind !== 'feat' || feature.uses || feature.state.choices)) {
      fail(`${location}.state`, 'stances belong to a feat and have no uses or choices');
    }
    if (source.kind === 'class') {
      references(`${location}.source.classId`, [source.classId], classes);
      if ('featureId' in source) {
        const rows = catalog.classes.find(({ id }) => id === source.classId)?.progression?.levels ?? [];
        if (!rows.some((row) => row.featureIds?.includes(source.featureId))
          && !archetypeFeatures.get(source.classId)?.has(source.featureId)) {
          fail(`${location}.source.featureId`, `unknown reference ${source.featureId}`);
        }
      }
    }
    if (source.kind === 'race') references(`${location}.source.raceId`, [source.raceId], races);
    if (source.kind === 'feat') references(`${location}.source.featId`, [source.featId], feats);
    if (feature.shamanSpirit) {
      const spirits = source.kind === 'option' ? source.optionIds.filter((id) => id.startsWith('shaman-spirit-')) : [];
      if (spirits.length !== 1 || source.kind !== 'option' || source.optionIds.length !== 1) {
        fail(`${location}.shamanSpirit`, 'a spirit feature needs exactly one shaman-spirit-* option as its source');
      }
      if (feature.minLevel !== undefined) fail(`${location}.minLevel`, 'a spirit feature is gated by its tier, not minLevel');
    }
    if (source.kind === 'option') {
      references(`${location}.source.optionIds`, source.optionIds, optionIds);
      references(`${location}.source.levelOf`, source.levelOf, classes);
    }
    checkEffects(`${location}.effects`, feature.effects, false, true, true);
    for (const [index, effect] of feature.effects.entries()) {
      if (effect.kind !== 'base-speed' && effect.kind !== 'language-rules') continue;
      const allowed = source.kind === 'race'
        || (source.kind === 'option' && source.optionIds.every((id) => alternateTraitOptionIds.has(id)));
      if (!allowed) fail(`${location}.effects.${index}`, `${effect.kind} belongs on a race feature or an alternate racial trait`);
    }
    if (feature.state?.spends) references(`${location}.state.spends.features`, feature.state.spends.features, featureIds);
    if (feature.state?.duration && feature.uses?.per === 'rounds') fail(`${location}.state.duration`, 'a state that spends rounds has no duration');
    if (feature.state?.duration && 'rounds' in feature.state.duration && feature.uses?.per === 'minutes') fail(`${location}.state.duration`, 'a minutes reserve needs a minutes or hours duration');
    if (feature.state?.spends && feature.uses) fail(`${location}.state.spends`, 'spends needs a feature without uses');
    const duration = feature.state?.duration;
    for (const [field, amount] of [['uses.amount', feature.uses?.amount], ['dc', feature.dc],
      ['state.duration', duration && !('hours' in duration) ? ('rounds' in duration ? duration.rounds : duration.minutes) : undefined]] as const) {
      if (amount && typeof amount !== 'number' && amount.classLevel) references(`${location}.${field}.classLevel`, [amount.classLevel], classes);
    }
    if (feature.state?.blockedBy) references(`${location}.state.blockedBy`, feature.state.blockedBy, conditionIds);
    if (feature.state?.after) references(`${location}.state.after.effect`, [feature.state.after.effect], conditionIds);
  }
  for (const feat of catalog.feats) {
    const location = entryLocation('feats', feat.id);
    if (feat.spends) references(`${location}.spends`, [feat.spends], featureIds);
    checkEffects(`${location}.effects`, feat.effects);
    if (feat.story && !catalog.features.some(({ source, state }) =>
      source.kind === 'feat' && source.featId === feat.id && state?.id === `${feat.id}-goal` && state.story)) {
      fail(location.split(': ')[0], `story feat ${feat.id} needs a feature with state ${feat.id}-goal`);
    }
    if (feat.parameter?.kind === 'skill') references(`${location}.parameter.target`, [feat.parameter.target], skills);
    if (feat.parameter?.kind === 'deity') references(`${location}.parameter.target`, [feat.parameter.target], deities);
    feat.prerequisites.forEach((predicate, index) => checkOwner(`${entryLocation('feats', feat.id)}.prerequisites.${index}`, predicate));
  }

  for (const grant of catalog.choiceGrants) {
    const location = grantLocations.get(grant.id)!;
    if (!groupLocations.has(grant.groupId)) fail(location, `unknown group ${grant.groupId}`);
    if (grant.owner) checkOwner(`${location}.owner`, grant.owner);
    checkTrait(`${location}.trait`, grant.trait, grant.owner?.kind === 'race' ? grant.owner.id : undefined);
    if (grant.requiresOption) references(`${location}.requiresOption`, grant.requiresOption, optionIds);
    grant.prerequisites?.forEach((predicate, index) => checkOwner(`${location}.prerequisites.${index}`, predicate));
    if (grant.trigger?.kind === 'class-level') {
      const trigger = grant.trigger;
      references(`${location}.trigger.classId`, [trigger.classId], classes);
      const progression = catalog.classes.find(({ id }) => id === trigger.classId)?.progression;
      const max = progression?.levels.length ?? 1;
      if (trigger.levels.some((level) => level > max)) fail(location, 'trigger references an unavailable class level');
    }
    const ranked = grant.allowance.kind === 'intelligence' || grant.allowance.kind === 'skill-ranks';
    const fixedLanguage = grant.pool.kind === 'languages' && grant.allowance.kind === 'fixed' && grant.requiresOption !== undefined;
    if ((grant.pool.kind === 'languages') !== (ranked || fixedLanguage)) {
      fail(location, 'language pools require an Intelligence or skill-ranks allowance; other pools require a fixed count');
    }
    if (grant.allowance.kind === 'intelligence-plus' && grant.pool.kind !== 'options') {
      fail(location, 'an intelligence-plus allowance needs an options pool');
    }
    if (grant.allowance.kind === 'skill-ranks') references(`${location}.allowance.skill`, [grant.allowance.skill], skills);
    if (grant.pool.kind === 'ability-adjustments' && (grant.allowance.kind !== 'fixed' || ![1, 2].includes(grant.allowance.count))) {
      fail(location, 'an ability adjustment grant takes one or two picks');
    }
    if (grant.pool.kind === 'feats' && grant.pool.baseIds) {
      for (const baseId of grant.pool.baseIds) {
        if (!catalog.feats.some((feat) => feat.parameter?.baseId === baseId)) fail(location, `unknown feat family ${baseId}`);
      }
    }
  }

  for (const option of catalog.choiceOptions) {
    const location = entryLocation('choice-options', option.id);
    if (!groupLocations.has(option.groupId)) fail(`${location}.groupId`, `unknown group ${option.groupId}`);
    const targets = catalog.choiceGrants.filter((grant) => grant.groupId === option.groupId
      && (!option.grantId || grant.id === option.grantId)
      && (grant.pool.kind === 'options' || grant.pool.kind === 'ability-adjustments'));
    if (!targets.length) fail(`${location}.grantId`, `unknown choice grant ${option.grantId ?? 'for ' + option.groupId}`);
    if (option.featuresOf) {
      references(`${location}.featuresOf`, [option.featuresOf], optionIds);
      if (!targets.some(({ id, owner }) => id === option.grantId && (owner?.kind === 'class' || owner?.kind === 'race'))) {
        fail(location, 'featuresOf needs a class- or race-owned grant');
      }
    }
    if (option.requiresTrait) {
      references(`${location}.requiresTrait.ids`, option.requiresTrait.ids, optionIds);
      if (option.groupId !== 'alternate-racial-traits') fail(`${location}.requiresTrait`, 'requiresTrait belongs on alternate racial trait options');
      for (const id of option.requiresTrait.ids) {
        const target = catalog.choiceOptions.find((candidate) => candidate.id === id);
        if (!target || target.groupId !== option.groupId || target.grantId !== option.grantId) {
          fail(`${location}.requiresTrait`, 'requiresTrait needs options of the same alternate trait grant');
        }
      }
    }
    if (option.subdomainOf) {
      const parent = catalog.choiceOptions.find(({ id }) => id === option.subdomainOf);
      if (!parent || parent.subdomainOf || parent.grantId !== option.grantId || parent.groupId !== option.groupId) {
        fail(`${location}.subdomainOf`, 'expected a base domain in the same grant');
      }
    }
    const adjustment = targets.some((grant) => grant.pool.kind === 'ability-adjustments');
    if (adjustment && (
      targets.some((grant) => grant.pool.kind !== 'ability-adjustments')
      || option.prerequisites.some(({ kind }) => kind === 'minimum-ability')
      || option.effects.some(({ kind }) => kind !== 'ability-adjustment')
    )) fail(location, 'ability adjustment choices require identity-based predicates and explicit ability effects');
    if (!adjustment && option.effects.some(({ kind }) => kind === 'ability-adjustment')) {
      fail(location, 'an ability adjustment effect requires an ability adjustment pool');
    }
    checkEffects(`${location}.effects`, option.effects);
    option.prerequisites.forEach((predicate, index) => checkOwner(`${location}.prerequisites.${index}`, predicate));
    if (option.replaces) {
      references(`${location}.replaces`, option.replaces, raceFeatureIds);
      const raceRule = option.prerequisites.find((rule) => rule.kind === 'race');
      const raceId = raceRule && 'id' in raceRule ? raceRule.id : undefined;
      if (raceId) {
        for (const [index, id] of option.replaces.entries()) checkTrait(`${location}.replaces.${index}`, id, raceId);
      }
    }
    if (option.favored) {
      const numeric = option.effects.every((effect) =>
        (effect.kind === 'stat-modifier' || effect.kind === 'skill-modifier') && typeof effect.value === 'number'
        || effect.kind === 'feature-modifier' && typeof effect.uses === 'number'
        || effect.kind === 'spell-modifier' && typeof effect.value === 'number');
      if (option.groupId !== standardGroups.favored) fail(`${location}.favored`, 'favored options belong to the favored-benefit group');
      if (!numeric) fail(`${location}.favored`, 'favored options take numeric stat, skill or feature-use effects');
    }
  }

  const ruleChoiceIds = new Map(catalog.ruleChoices.map((choice) => [choice.id, choice]));
  const sourceChecks = { feat: feats, feature: featureIds, favored: optionIds } as const;
  for (const choice of catalog.ruleChoices) {
    const location = entryLocation('rule-choices', choice.id);
    if (choice.id === 'chosen') fail(`${location}.id`, 'the id chosen is reserved');
    references(`${location}.source.id`, [choice.source.id], sourceChecks[choice.source.kind]);
    if (choice.slotPer !== undefined && choice.source.kind !== 'favored') fail(`${location}.slotPer`, 'slotPer applies to favored sources only');
    if (choice.limit && choice.pool.kind !== 'casting-class') fail(`${location}.limit`, 'limit applies to a casting-class pool only');
    if (choice.pickedFor !== undefined) {
      references(`${location}.pickedFor`, [choice.pickedFor], ruleChoiceIds);
      if (choice.pickedFor === choice.id) fail(`${location}.pickedFor`, 'a rule choice cannot be picked for itself');
    }
    const pool = choice.pool;
    if (pool.kind === 'grant') references(`${location}.pool.grant`, [pool.grant], grantIds);
    if (pool.kind === 'power') references(`${location}.pool.classId`, [pool.classId], classes);
    if (pool.kind === 'weapon') references(`${location}.pool.ids`, pool.ids, itemIds);
    if (pool.kind === 'skill') {
      if (pool.ids) references(`${location}.pool.ids`, pool.ids, skills);
      if (!pool.ids && !pool.groups && !pool.ability) fail(`${location}.pool`, 'a skill pool needs groups, ability or ids');
    }
    if (pool.kind === 'options') {
      const seen = new Set<string>();
      for (const [index, option] of pool.options.entries()) {
        if (option.id === 'chosen') fail(`${location}.pool.options.${index}.id`, 'the id chosen is reserved');
        if (seen.has(option.id)) fail(`${location}.pool.options.${index}.id`, `duplicate option ${option.id}`);
        seen.add(option.id);
      }
    }
    const skillGroup = (prefix: string) => catalog.skills.filter(({ id }) => id.startsWith(`${prefix}-`)).map(({ id }) => id);
    const samples: { value: string; effects: typeof choice.effects }[] = (() => {
      const all = (values: readonly string[]) => values.map((value) => ({ value, effects: choice.effects }));
      switch (pool.kind) {
        case 'options': return pool.options.map(({ id: value, effects }) => ({ value, effects }));
        case 'energy': return all(elementTypes);
        case 'maneuver': return all(Object.keys(maneuverNames));
        case 'shield': return all(shieldStates);
        case 'weapon': return all(pool.ids);
        case 'skill': return all(pool.ids ?? [...(pool.groups ?? []).flatMap(skillGroup),
          ...(pool.ability ? catalog.skills.filter(({ ability }) => ability === pool.ability).map(({ id }) => id) : [])]);
        case 'grant': return all(catalog.choiceOptions.filter(({ grantId }) => grantId === pool.grant).map(({ id }) => id));
        case 'spell': return all(catalog.spells.slice(0, 1).map(({ id }) => id));
        case 'casting-class': return all(catalog.classes.filter(({ progression }) => progression?.casting).slice(0, 1).map(({ id }) => id));
        case 'power': return all(catalog.features.slice(0, 1).map(({ id }) => id));
      }
    })();
    if (!samples.length) fail(`${location}.pool`, 'the pool has no values');
    for (const { value, effects } of samples) {
      const filled = effects.map((template) => fillEffect(template, value, 'sample'));
      for (const [index, effect] of filled.entries()) {
        const parsed = characterEffect.safeParse(effect);
        if (!parsed.success) fail(`${location}.effects.${index}`, parsed.error.issues[0].message);
      }
      checkEffects(`${location}.effects`, filled.map((effect) => characterEffect.parse(effect) as Effect));
    }
  }

  catalog.choiceGroups.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
  catalog.choiceGrants.sort((a, b) => a.id.localeCompare(b.id));
  const loaded: Catalog = { manifest, manifests, reprintedIn, ...catalog, sourceById: Object.fromEntries(sourceById),
    sourceByKind: Object.fromEntries([...typedSources].map(([kind, sources]) => [kind, Object.fromEntries(sources)])),
    sourceIdByKind: Object.fromEntries([...manifestIds].map(([kind, ids]) => [kind, Object.fromEntries(ids)])),
  };
  const spells = new Map(loaded.spells.map((spell) => [spell.id, spell]));
  for (const entry of loaded.items) {
    if (entry.type !== 'gear' || !entry.kit) continue;
    for (const [index, part] of entry.kit.entries()) {
      const at = `${entryLocation('items', entry.id)}.kit.${index}`;
      const content = itemIds.get(part.item) ?? fail(`${at}.item`, `unknown reference ${part.item}`);
      if (content.type === 'gear' && content.kit) fail(`${at}.item`, 'kit contents must be individual items');
      if (part.spell !== undefined) {
        const spell = spells.get(part.spell) ?? fail(`${at}.spell`, `unknown reference ${part.spell}`);
        if (content.type !== 'spell-item' || !spellItemBasis(loaded, spell, content.form, part.kind)) {
          fail(`${at}.spell`, `kit spells must be available as ${content.type === 'spell-item' ? content.form : 'potion'}s`);
        }
      } else if (content.type === 'spell-item') {
        fail(`${at}.spell`, 'a kit potion, scroll or wand requires a spell');
      }
      if (part.custom?.material && !materialIds.has(part.custom.material)) fail(`${at}.custom.material`, `unknown reference ${part.custom.material}`);
    }
  }
  return loaded;
}
