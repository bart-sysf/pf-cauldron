import { parseDocument } from 'yaml';
import { documentSchema } from './schema';
import { baseFeatSlotId, type Catalog, type Manifest } from './types';

function fail(path: string, field: string, message: string): never {
  throw new Error(`${path}: ${field}: ${message}`);
}

function parse(path: string, text: string) {
  const yaml = parseDocument(text, { uniqueKeys: true });
  if (yaml.errors.length) fail(path, '$', yaml.errors[0].message);
  let value: unknown;
  try {
    value = yaml.toJS();
  } catch (error) {
    fail(path, '$', String(error));
  }
  const result = documentSchema.safeParse(value);
  if (!result.success) {
    const issue = result.error.issues[0];
    fail(path, issue.path.join('.') || '$', issue.message);
  }
  return result.data;
}

/** Parse YAML text keyed by source path. Additional files use the same validation as Core. */
export function loadCatalog(files: Record<string, string>): Catalog {
  let manifest: Manifest | undefined;
  const catalog: Omit<Catalog, 'manifest'> = { races: [], classes: [], skills: [], feats: [], languages: [] };
  const locations = new Map<string, string>();
  const ids = new Set<string>();
  const slots = new Set([baseFeatSlotId]);

  for (const [path, text] of Object.entries(files).sort(([left], [right]) => left.localeCompare(right))) {
    const document = parse(path, text);
    if (document.kind === 'manifest' && manifest) fail(path, 'kind', 'duplicate manifest');
    const entries = document.kind === 'manifest' ? [document] : document.entries;

    for (const [index, entry] of entries.entries()) {
      const field = document.kind === 'manifest' ? '' : `entries.${index}.`;
      if (ids.has(entry.id)) fail(path, `${field}id`, `duplicate ID ${entry.id}`);
      ids.add(entry.id);
      locations.set(entry.id, `${path}: entries.${index}`);
      if (document.kind !== 'races' && document.kind !== 'classes') continue;

      for (const [effectIndex, effect] of document.entries[index].effects.entries()) {
        if (effect.kind !== 'extra-feat') continue;
        if (slots.has(effect.id)) fail(path, `${field}effects.${effectIndex}.id`, `duplicate slot ID ${effect.id}`);
        slots.add(effect.id);
      }
    }

    switch (document.kind) {
      case 'manifest': {
        const { kind, ...source } = document;
        manifest = source;
        break;
      }
      case 'races': catalog.races.push(...document.entries); break;
      case 'classes': catalog.classes.push(...document.entries); break;
      case 'skills': catalog.skills.push(...document.entries); break;
      case 'feats': catalog.feats.push(...document.entries); break;
      case 'languages': catalog.languages.push(...document.entries); break;
    }
  }

  if (!manifest) fail('catalog', 'manifest', 'missing manifest');
  for (const [kind, entries] of Object.entries(catalog)) {
    if (!entries.length) fail('catalog', kind, 'expected at least one entry');
  }

  function references(owner: string, field: string, values: string[], valid: Set<string>) {
    const seen = new Set<string>();
    for (const [index, value] of values.entries()) {
      const location = `${locations.get(owner)}.${field}.${index}`;
      if (!valid.has(value)) throw new Error(`${location}: unknown reference ${value}`);
      if (seen.has(value)) throw new Error(`${location}: duplicate reference ${value}`);
      seen.add(value);
    }
  }

  const skills = new Set(catalog.skills.map(({ id }) => id));
  const languages = new Set(catalog.languages.map(({ id }) => id));
  for (const entry of catalog.classes) references(entry.id, 'classSkills', entry.classSkills, skills);
  for (const race of catalog.races) {
    references(race.id, 'languages', race.languages, languages);
    references(race.id, 'bonusLanguages', race.bonusLanguages, languages);
    if (race.bonusLanguages.some((id) => race.languages.includes(id))) {
      throw new Error(`${locations.get(race.id)}.bonusLanguages: automatic language cannot also be a bonus option`);
    }
  }
  return { manifest, ...catalog };
}
