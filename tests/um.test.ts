import { IDBFactory } from 'fake-indexeddb';
import { expect, it } from 'vitest';
import { characterCatalog } from '../src/catalog/character-catalog';
import { coreCatalog } from '../src/catalog/core';
import { allSpellTexts } from '../src/catalog/spell-texts';
import { createCharacter, emptySession, evaluateCharacter, type CharacterChoices } from '../src/engine/character';
import { exportDocument } from '../src/engine/export-file';
import { firstPrerequisite } from '../src/engine/prerequisites';
import { useSlot } from '../src/engine/session';
import { castPrepared, cureCandidates } from '../src/engine/spell-casting';
import { metamagicFor, metamagicTag, prepare, prepContext, spellAvailability } from '../src/engine/spell-preparation';
import { createCharacterStorage } from '../src/storage/character-storage';

const book = 'Pathfinder RPG Ultimate Magic';
const character = (classId: string, extra: Partial<CharacterChoices> = {}): CharacterChoices => ({
  ...createCharacter(), generation: { method: 'manual' }, creationStep: null, classId, raceId: 'human',
  alignment: 'Lawful Good', deityId: 'iomedae', favoredClassIds: [classId],
  baseScores: { str: 12, dex: 12, con: 12, int: 16, wis: 16, cha: 14 }, ...extra,
});
const sheet = (choices: CharacterChoices) => evaluateCharacter(characterCatalog(coreCatalog, choices), choices);
const advance = (classId: string, picks: CharacterChoices['picks'] = {}) => ({
  classId, hitDieResult: 5, skillRanks: {}, picks, replacements: [],
});
const spell = (id: string) => coreCatalog.spells.find((entry) => entry.id === id);
const learned = (choices: CharacterChoices) =>
  sheet(choices).progression.classHistory.find(({ id }) => id === choices.classId)?.casting?.learned.map(({ id }) => id);

it('bundles 227 UM spells by default and loads their individual spell texts', () => {
  expect(coreCatalog.manifests).toContainEqual(expect.objectContaining({ id: 'um', book }));
  const catalog = characterCatalog(coreCatalog, character('wizard', { disabledSources: ['uc'] }));
  const spells = catalog.spells.filter(({ id }) => catalog.sourceIdByKind.spells[id] === 'um');
  expect(spells).toHaveLength(227);
  expect(new Set(spells.map(({ id }) => id)).size).toBe(227);
  expect(catalog.spells.some(({ id }) => id === 'litany-of-sloth')).toBe(false);
  const texts = allSpellTexts();
  for (const { id, levels } of spells) {
    expect(Object.keys(levels).length, id).toBeGreaterThan(0);
    // Oracle's Vessel was added later from its current AoN page.
    expect(texts.get(id)?.source, id).toContain(id === 'oracle-s-vessel' ? 'https://aonprd.com/SpellDisplay.aspx' : 'https://legacy.aonprd.com/ultimateMagic/spells/');
  }
  expect(texts.get('cold-ice-strike')).toMatchObject({ range: '30 ft.', area: '30-ft. line' });
});

it('uses the corrected class levels and descriptors', () => {
  expect(spell('blood-transcription')?.levels).toEqual({ wizard: 2, magus: 2, alchemist: 2, investigator: 2, witch: 2 });
  expect(spell('haunting-mists')?.levels.bard).toBe(2);
  expect(spell('oracle-s-vessel')?.levels).toEqual({ oracle: 4 });
  expect(spell('ear-piercing-scream')).toMatchObject({
    school: 'evocation', descriptors: ['sonic'], levels: { bard: 1, inquisitor: 1, sorcerer: 1, wizard: 1 },
  });
});

it('restores a learned Inquisitor spell from its saved choice', () => {
  const picks = { 'spells:inquisitor:1:1': ['ear-piercing-scream'] };
  const choices = character('inquisitor', { picks: structuredClone(picks), disabledSources: ['um'] });
  expect(sheet(choices).issues).toContainEqual(expect.objectContaining({
    field: 'choice:spells:inquisitor:1:1:0',
    message: expect.stringContaining(`Ear-Piercing Scream comes from ${book}, which is turned off`),
  }));
  expect(learned(choices)).not.toContain('ear-piercing-scream');
  const enabled = { ...choices, disabledSources: [] };
  expect(learned(enabled)).toContain('ear-piercing-scream');
  const casting = sheet(enabled).progression.classHistory.find(({ id }) => id === 'inquisitor')?.casting;
  const slot = casting!.slots.find(({ level }) => level === 1)!;
  expect(useSlot(emptySession(), 'inquisitor', 1, 1, (slot.base ?? 0) + slot.bonus + slot.extra).slotsUsed).toEqual({ inquisitor: [0, 1] });
  expect(choices.picks).toEqual(picks);
});

it('reports a disabled prepared spell and restores the saved row unchanged', () => {
  const prepared = [{ spellId: 'forbid-action', slotLevel: 1, slot: 'regular' }] as const;
  const choices = character('cleric', {
    disabledSources: ['um'],
    spells: { favorites: ['forbid-action'], classes: { cleric: { prepared: [{ ...prepared[0] }], saved: [] } } },
  });
  const message = expect.stringContaining(`Forbid Action comes from ${book}, which is turned off`);
  expect(sheet(choices).issues).toContainEqual(expect.objectContaining({ field: 'spells:cleric:1', message }));
  expect(sheet({ ...choices, disabledSources: [] }).issues).not.toContainEqual(expect.objectContaining({ field: 'spells:cleric:1' }));
  expect(cureCandidates(choices, 'cleric', 1, characterCatalog(coreCatalog, choices))).toEqual([]);
  expect(cureCandidates(choices, 'cleric', 1, coreCatalog)).toEqual([0]);
  expect(choices.spells?.classes.cleric?.prepared).toEqual(prepared);
  expect(choices.spells?.favorites).toEqual(['forbid-action']);
});

it('prepares and casts a Wizard spell with Piercing in its own slot', () => {
  const choices = character('wizard', {
    picks: {
      'level-one': ['piercing-spell'], 'human-bonus': ['rime-spell'],
      'spells:wizard:1:1': ['ear-piercing-scream'],
    },
    advancement: [advance('wizard'), advance('wizard')],
  });
  const catalog = characterCatalog(coreCatalog, choices);
  const ctx = prepContext(catalog, choices, sheet(choices).progression, 'wizard')!;
  const options = metamagicFor(1, 2, ctx);
  expect(options).toEqual({ metamagic: ['piercing-spell'] });
  expect(metamagicTag('piercing-spell')).toBe('Piercing');
  expect(spellAvailability(spell('ear-piercing-scream')!, ctx, { level: 1, slot: 'regular' })).toEqual({ ok: true });
  expect(spellAvailability(spell('forbid-action')!, ctx, { level: 1, slot: 'regular' }).ok).toBe(false);
  const result = prepare([], 'ear-piercing-scream', { level: 2, slot: 'regular' }, options!, ctx);
  expect(result).toEqual({ ok: true, prepared: [{ spellId: 'ear-piercing-scream', slotLevel: 2, slot: 'regular', metamagic: ['piercing-spell'] }] });
  if (!result.ok) throw new Error(result.message);
  const loaded = { ...choices, spells: { favorites: [], classes: { wizard: { prepared: result.prepared, saved: [] } } } };
  expect(castPrepared(loaded, 'wizard', 0).spells?.classes.wizard?.prepared)
    .toEqual([{ ...result.prepared[0], cast: true }]);
  const manual = coreCatalog.feats.filter(({ id, metamagic }) =>
    catalog.sourceIdByKind.feats[id] === 'um' && id.endsWith('-spell') && metamagic === undefined);
  expect(manual).toHaveLength(8);
  for (const feat of manual) expect(feat.note).toMatch(/Slot adjustment \+[123]\./);
});

it('checks Ensemble in both teamwork grants and in UC teamwork counts', () => {
  const rules = [
    coreCatalog.feats.find(({ id }) => id === 'ensemble')!,
    ...['inquisitor', 'cavalier'].map((id) => coreCatalog.choiceOptions.find((option) => option.id === `${id}-teamwork-ensemble`)!),
  ];
  for (const { prerequisites } of rules) {
    expect(firstPrerequisite(coreCatalog, prerequisites, { skillRanks: { 'perform-oratory': 5 } })).toBeUndefined();
    expect(firstPrerequisite(coreCatalog, prerequisites, { skillRanks: { 'perform-oratory': 3, 'perform-sing': 2 } })).toBeDefined();
  }
  for (const option of rules.slice(1)) expect(option.effects).toContainEqual({ kind: 'grant-feat', id: 'ensemble' });
  const ucEntries = [...coreCatalog.feats, ...coreCatalog.choiceOptions];
  const counts = ucEntries.flatMap(({ prerequisites }) => prerequisites).filter((rule) =>
    rule.kind === 'feat-count' && rule.label.startsWith('other teamwork feat'));
  expect(counts.length).toBeGreaterThan(0);
  for (const rule of counts) {
    if (rule.kind !== 'feat-count') continue;
    expect(rule.ids).toContain('ensemble');
    const feats = new Set(['ensemble', ...rule.ids.filter((id) => id !== 'ensemble').slice(0, rule.count - 1)]);
    expect(firstPrerequisite(coreCatalog, [rule], { feats })).toBeUndefined();
    feats.delete('ensemble');
    expect(firstPrerequisite(coreCatalog, [rule], { feats })).toBeDefined();
  }
});

it('gates Extended Bane and adds three rounds of bane at Inquisitor 5', () => {
  const picks = { 'level-feat:character:5': ['extended-bane'] };
  const choices = character('inquisitor', {
    advancement: [advance('inquisitor'), advance('inquisitor'), advance('inquisitor'), advance('inquisitor', picks)],
  });
  const feat = coreCatalog.feats.find(({ id }) => id === 'extended-bane')!;
  expect(firstPrerequisite(coreCatalog, feat.prerequisites, {})).toBeDefined();
  const uses = (result: ReturnType<typeof sheet>) => result.features.find(({ id }) => id === 'inquisitor-bane')?.usesMax;
  expect(uses(sheet(choices))).toBe(8);
  const off = sheet({ ...choices, disabledSources: ['um'] });
  expect(uses(off)).toBe(5);
  expect(off.issues).toContainEqual(expect.objectContaining({
    message: expect.stringContaining(`Extended Bane comes from ${book}, which is turned off`),
  }));
  expect(choices.advancement[3]?.picks).toEqual(picks);
});

it('applies Pure Faith and Uncanny Alertness as conditional saves and stacking skill bonuses', () => {
  const choices = character('paladin', {
    picks: { 'level-one': ['alertness'], 'human-bonus': ['uncanny-alertness'] },
    advancement: [advance('paladin'), advance('paladin', { 'level-feat:character:3': ['pure-faith'] })],
  });
  const enabled = sheet(choices);
  const disabled = sheet({ ...choices, disabledSources: ['um'] });
  expect(enabled.conditionals).toEqual(expect.arrayContaining([
    expect.objectContaining({ target: 'saves', value: 4, vs: 'poison' }),
    expect.objectContaining({ target: 'saves', value: 2, vs: 'sleep and charm effects' }),
  ]));
  expect(enabled.stats).toEqual(disabled.stats);
  for (const id of ['perception', 'sense-motive']) {
    expect(enabled.skills.find((skill) => skill.id === id)?.total)
      .toBe(disabled.skills.find((skill) => skill.id === id)!.total! + 1);
  }
});

it('round-trips a disabled UM source with its learned, prepared and feat choices', () => {
  const prepared = [{ spellId: 'forbid-action', slotLevel: 1, slot: 'regular' as const }];
  const choices = character('inquisitor', {
    disabledSources: ['um'],
    picks: { 'spells:inquisitor:1:1': ['ear-piercing-scream'], 'level-one': ['piercing-spell'] },
    advancement: [advance('cleric')],
    spells: {
      favorites: ['forbid-action'],
      classes: { cleric: { prepared, saved: [{ id: 'morning', name: 'Morning', prepared }] } },
    },
  });
  const storage = createCharacterStorage({
    indexedDB: new IDBFactory(), rulesetVersion: 'pf1e:um-tests', sourceVersions: { um: '1.0.0' },
  });
  const record = storage.exportRecord('um-character', choices);
  const file = exportDocument(record, '1', new Date('2026-11-29T00:00:00Z'));
  expect(storage.readImport(JSON.stringify(file))).toMatchObject({
    ok: true, choices: { disabledSources: ['um'], picks: choices.picks, spells: choices.spells },
  });
});

it('maps divine focus and tracked materials while leaving other prices in the rules', () => {
  expect(spell('spear-of-purity')?.components).toEqual({ df: 'required' });
  expect(spell('volcanic-storm')?.components).toEqual({ df: 'instead-of-material' });
  expect(spell('summon-minor-monster')?.components).toEqual({ df: 'instead-of-focus' });
  expect(spell('rain-of-frogs')?.components).toEqual({ df: 'instead-of-material' });
  const tracked = {
    'acidic-spray': 'acid', 'conjure-black-pudding': 'acid', 'transmute-blood-to-acid': 'acid',
    'temporary-resurrection': 'diamond-dust-500', 'raise-animal-companion': 'diamond-1000',
  };
  for (const [id, item] of Object.entries(tracked)) {
    expect(spell(id)?.components).toEqual({ materials: [{ item }] });
  }
  for (const id of ['holy-ice', 'unholy-ice']) {
    expect(spell(id)?.components?.note).toMatch(/tracked manually.*water or 5 pounds of powdered silver worth 25 gp/);
    expect(spell(id)?.components?.materials).toBeUndefined();
  }
  expect(coreCatalog.spells.filter(({ id, potion }) => coreCatalog.sourceIdByKind.spells[id] === 'um' && potion)).toEqual([]);
});

const added = [
  'abundant-revelations', 'accursed-critical', 'channeled-shield-wall', 'create-reliquary-arms-and-shields', 'detect-expertise',
  'divine-interference', 'eldritch-heritage', 'evolved-familiar', 'extra-arcana', 'extra-arcane-pool', 'extra-cantrips-or-orisons',
  'favored-judgment', 'fire-music', 'greater-eldritch-heritage', 'greater-spell-specialization', 'greater-wild-empathy',
  'implant-bomb', 'improved-eldritch-heritage', 'ki-stand', 'learn-ranger-trap', 'life-lure', 'moonlight-summons',
  'oracular-intuition', 'prodigy', 'prophetic-visionary', 'quarterstaff-master', 'remote-bomb', 'sacred-summons', 'shaping-focus',
  'skeleton-summoner', 'spell-specialization', 'spellsong', 'spontaneous-metafocus', 'starlight-summons', 'sunlight-summons',
  'theurgy', 'tripping-twirl', 'undead-master', 'unsanctioned-knowledge', 'versatile-channeler', 'warrior-priest', 'witch-knife',
];

it('offers the Ultimate Magic feats that a supported character can qualify for', () => {
  const um = coreCatalog.feats.filter(({ id }) => coreCatalog.sourceIdByKind.feats[id] === 'um').map(({ id }) => id);
  expect(added.filter((id) => !um.includes(id))).toEqual([]);
});

it('gates Divine Interference on divine caster level 10', () => {
  const rules = coreCatalog.feats.find(({ id }) => id === 'divine-interference')?.prerequisites ?? [];
  const at = (classId: string, level: number) =>
    firstPrerequisite(coreCatalog, rules, { classLevels: new Map([[classId, level]]), casterLevel: level });
  expect(rules.length).toBeGreaterThan(0);
  expect(at('cleric', 10)).toBeUndefined();
  expect(at('cleric', 9)).toBeDefined();
  expect(at('wizard', 12)).toBeDefined();
  expect(at('paladin', 12)).toBeDefined();
  expect(at('paladin', 13)).toBeUndefined();
});

it('accepts class features from real characters and refuses other classes', () => {
  const issue = (classId: string, feat: string) => sheet(character(classId, { picks: { 'level-one': [feat] } })).issues
    .find(({ field }) => field.startsWith('choice:level-one'))?.message;
  expect(issue('cleric', 'life-lure')).toBeUndefined();
  expect(issue('cleric', 'extra-cantrips-or-orisons')).toBeUndefined();
  expect(issue('fighter', 'life-lure')).toBeDefined();
  expect(issue('magus', 'extra-arcane-pool')).toBeUndefined();
  expect(issue('fighter', 'extra-arcane-pool')).toBeDefined();
  expect(issue('bard', 'spellsong')).toBeUndefined();
  expect(issue('wizard', 'spellsong')).toBeDefined();
});

it('adds two arcane pool points with Extra Arcane Pool', () => {
  const pool = (picks: CharacterChoices['picks']) => sheet(character('magus', { picks })).features
    .find(({ id }) => id === 'magus-arcane-pool')?.usesMax ?? 0;
  expect(pool({ 'level-one': ['extra-arcane-pool'] })).toBe(pool({}) + 2);
});

it('gives spell texts their damage and rules', () => {
  expect(allSpellTexts().get('spear-of-purity')?.description.join(' ')).toContain('1d8 points of damage per two caster levels');
});
