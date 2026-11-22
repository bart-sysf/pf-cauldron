import { parseDocument } from 'yaml';
import { documentSchema } from './schema';
import {
  abilityNames, standardGroups, type AbilityId, type Catalog, type ChoiceGrant, type ChoiceOption,
  type Entity, type GrantOwner, type Manifest, type Prerequisite,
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

function references(location: string, values: string[], valid: Set<string>) {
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
  const catalog: Omit<Catalog, 'manifest' | 'manifests' | 'sourceById'> = {
    races: [], classes: [], skills: [], feats: [], deities: [], languages: [],
    choiceGroups: [], choiceGrants: [], choiceOptions: [],
  };
  const entities = new Map<string, string>();
  const groupLocations = new Map<string, string>();
  const grantLocations = new Map<string, string>();
  const sourceById = new Map<string, string>();
  function addEntity(entry: Entity, location: string, source: string) {
    register(entities, entry.id, location, 'ID');
    sourceById.set(entry.id, source);
  }
  function addGrant(grant: ChoiceGrant, location: string) {
    register(grantLocations, grant.id, location, 'slot ID');
    catalog.choiceGrants.push(grant);
  }
  function addOption(option: ChoiceOption, location: string) {
    addEntity(option, location, option.source);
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
    addEntity(manifest, `${manifestFile.path}: id`, source);
    manifests.push(manifest);

    for (const { path: file, document } of sourceFiles) {
      if (document.kind === 'manifest') continue;
      for (const [index, entry] of document.entries.entries()) {
        const location = `${file}: entries.${index}`;
        if (document.kind === 'choice-groups') {
          register(groupLocations, entry.id, `${location}.id`, 'group ID');
        } else if (document.kind === 'choice-grants') {
          addGrant({ ...document.entries[index], source }, `${location}.id`);
        } else if (document.kind === 'choice-options') {
          addOption({ ...document.entries[index], source }, `${location}.id`);
        } else {
          addEntity(entry, `${location}.id`, source);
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
        case 'classes': catalog.classes.push(...document.entries); break;
        case 'skills': catalog.skills.push(...document.entries); break;
        case 'feats': catalog.feats.push(...document.entries); break;
        case 'deities': catalog.deities.push(...document.entries); break;
        case 'languages': catalog.languages.push(...document.entries); break;
        case 'choice-groups': catalog.choiceGroups.push(...document.entries); break;
      }
    }
  }

  const manifest = manifests.find(({ id }) => id === 'core') ?? manifests[0];
  if (!manifest) fail('catalog', 'missing manifest');
  for (const kind of ['races', 'classes', 'skills', 'feats', 'languages', 'choiceGroups', 'choiceGrants'] as const) {
    if (!catalog[kind].length) fail(`catalog: ${kind}`, 'expected at least one entry');
  }
  function checkOwner(location: string, predicate: GrantOwner | Prerequisite) {
    if (predicate.kind === 'race') references(location, [predicate.id], races);
    if (predicate.kind === 'class') references(location, [predicate.id], classes);
  }

  const races = new Set(catalog.races.map(({ id }) => id));
  const classes = new Set(catalog.classes.map(({ id }) => id));
  const skills = new Set(catalog.skills.map(({ id }) => id));
  const languages = new Set(catalog.languages.map(({ id }) => id));
  const entryLocation = (id: string) => entities.get(id)!.replace(/\.id$/, '');
  for (const entry of catalog.classes) references(`${entryLocation(entry.id)}.classSkills`, entry.classSkills, skills);
  for (const race of catalog.races) {
    const location = entryLocation(race.id);
    references(`${location}.languages`, race.languages, languages);
    references(`${location}.bonusLanguages`, race.bonusLanguages, languages);
    if (race.bonusLanguages.some((id) => race.languages.includes(id))) {
      fail(`${location}.bonusLanguages`, 'automatic language cannot also be a bonus option');
    }
  }
  for (const feat of catalog.feats) {
    feat.prerequisites.forEach((predicate, index) => checkOwner(`${entryLocation(feat.id)}.prerequisites.${index}`, predicate));
  }

  for (const grant of catalog.choiceGrants) {
    const location = grantLocations.get(grant.id)!;
    if (!groupLocations.has(grant.groupId)) fail(location, `unknown group ${grant.groupId}`);
    if (grant.owner) checkOwner(`${location}.owner`, grant.owner);
    if ((grant.pool.kind === 'languages') !== (grant.allowance.kind === 'intelligence')) {
      fail(location, 'language pools require an Intelligence allowance; other pools require a fixed count');
    }
    if (grant.pool.kind === 'ability-adjustments' && (grant.allowance.kind !== 'fixed' || grant.allowance.count !== 1)) {
      fail(location, 'an ability adjustment takes one pick');
    }
  }

  for (const option of catalog.choiceOptions) {
    const location = entryLocation(option.id);
    if (!groupLocations.has(option.groupId)) fail(`${location}.groupId`, `unknown group ${option.groupId}`);
    const targets = catalog.choiceGrants.filter((grant) => grant.groupId === option.groupId
      && (!option.grantId || grant.id === option.grantId)
      && (grant.pool.kind === 'options' || grant.pool.kind === 'ability-adjustments'));
    if (!targets.length) fail(`${location}.grantId`, `unknown choice grant ${option.grantId ?? 'for ' + option.groupId}`);
    const adjustment = targets.some((grant) => grant.pool.kind === 'ability-adjustments');
    if (adjustment && (
      targets.some((grant) => grant.pool.kind !== 'ability-adjustments')
      || option.prerequisites.some(({ kind }) => kind === 'minimum-ability')
      || option.effects.some(({ kind }) => kind !== 'ability-adjustment')
    )) fail(location, 'ability adjustment choices require identity-based predicates and explicit ability effects');
    if (!adjustment && option.effects.some(({ kind }) => kind === 'ability-adjustment')) {
      fail(location, 'an ability adjustment effect requires an ability adjustment pool');
    }
    option.prerequisites.forEach((predicate, index) => checkOwner(`${location}.prerequisites.${index}`, predicate));
  }

  catalog.choiceGroups.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
  catalog.choiceGrants.sort((a, b) => a.id.localeCompare(b.id));
  return { manifest, manifests, ...catalog, sourceById: Object.fromEntries(sourceById) };
}
