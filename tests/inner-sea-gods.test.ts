import { gzipSync } from 'node:zlib';
import { expect, it } from 'vitest';
import { characterCatalog } from '../src/catalog/character-catalog';
import { coreCatalog } from '../src/catalog/core';
import { loadCatalog } from '../src/catalog/load';
import { disabledSourceMatches } from '../src/catalog/source-search';
import { createCharacter, evaluateCharacter, type CharacterChoices } from '../src/engine/character';
import { rest, spendUse } from '../src/engine/session';
import { files } from './catalog-files';
import { deityIds, traitIds } from './fixtures/inner-sea-gods';

const character = (traits: string[] = [], extra: Partial<CharacterChoices> = {}): CharacterChoices => ({
  ...createCharacter(), generation: { method: 'manual' }, creationStep: null, classId: 'fighter',
  raceId: 'human', alignment: 'Neutral', favoredClassIds: ['fighter'], disabledSources: [],
  baseScores: { str: 12, dex: 15, con: 12, int: 10, wis: 15, cha: 8 },
  picks: { 'character-traits': traits }, ...extra,
});
const sheet = (choices: CharacterChoices) => evaluateCharacter(characterCatalog(coreCatalog, choices), choices);
const slot = (result: ReturnType<typeof sheet>, id = 'character-traits') =>
  result.choiceGroups.flatMap(({ slots }) => slots).find((entry) => entry.id === id);
const reason = (trait: string, deityId?: string) =>
  slot(sheet(character([], { deityId })))?.options.find((entry) => entry.id === trait)?.reason;

it('requires the named deity and applies the trait', () => {
  expect(reason('isg-trait-talented-organizer', 'iomedae')).toBe('Requires Milani as your deity.');
  expect(reason('isg-trait-talented-organizer', 'milani')).toBeUndefined();
  const without = sheet(character([], { deityId: 'milani' })).skills.find(({ id }) => id === 'sense-motive')!;
  const picked = sheet(character(['isg-trait-talented-organizer'], { deityId: 'milani' }))
    .skills.find(({ id }) => id === 'sense-motive')!;
  expect(picked.total! - without.total!).toBe(1);
  expect(without.classSkill).toBe(false);
  expect(picked.classSkill).toBe(true);
});

it('accepts any deity of the trait\'s groups', () => {
  for (const [trait, deities] of [
    ['isg-trait-demonic-persuasion', ['abraxas', 'lamashtu']],
    ['isg-trait-flames-of-hell', ['mephistopheles', 'asmodeus']],
    ['isg-trait-elven-polytheist', ['calistria', 'desna', 'findeladlara', 'ketephys', 'nethys', 'yuelral']],
    ['isg-trait-propitiation', ['torag', 'angradd', 'bolka', 'trudd']],
    ['isg-trait-unspeakable-bond', ['cthulhu', 'azathoth']],
    ['isg-trait-worthless-pawn', ['cthulhu']],
  ] as const) {
    for (const deityId of deities) expect(reason(trait, deityId), `${trait} ${deityId}`).toBeUndefined();
    expect(reason(trait, 'iomedae'), trait).toBeDefined();
  }
  expect(reason('isg-trait-demonic-persuasion')).toBe('Requires a demon lord as your deity.');
  expect(reason('isg-trait-demonic-persuasion', 'iomedae')).toBe('Requires a demon lord as your deity.');
  expect(reason('isg-trait-worthless-pawn', 'azathoth')).toBe('Requires a Great Old One as your deity.');
});

const packIds = (kind: string) => Object.entries(coreCatalog.sourceIdByKind[kind] ?? {})
  .filter(([, pack]) => pack === 'inner-sea-gods').map(([id]) => id);

it('offers every trait in the Religion list and every deity', () => {
  const result = sheet(character());
  const offered = slot(result)!.options.filter(({ id }) => id.startsWith('isg-trait-'));
  expect(offered.map(({ id }) => id).sort()).toEqual([...traitIds].sort());
  expect(offered.every(({ traitList }) => traitList === 'religion')).toBe(true);
  expect(traitIds).toHaveLength(112);
  expect(packIds('deities').sort()).toEqual([...deityIds].sort());
  expect(deityIds).toHaveLength(142);
});

it('shows conditional bonuses as their own lines without changing totals', () => {
  for (const [trait, deityId, save, bonus, conditional] of [
    ['isg-trait-accident-resistant', 'zyphus', 'ref', 0,
      { target: 'ref', value: 2, vs: 'while denied your Dexterity bonus or in a surprise round' }],
    ['isg-trait-purity-of-faith', 'iomedae', 'will', 1,
      { target: 'saves', value: 1, vs: 'spells and effects from evil outsiders' }],
  ] as const) {
    const before = sheet(character([], { deityId }));
    const after = sheet(character([trait], { deityId }));
    expect(after.stats[save]! - before.stats[save]!, trait).toBe(bonus);
    expect(after.conditionals).toContainEqual(expect.objectContaining(conditional));
  }
});

it('opens the seven trait choices and applies Secret Knowledge', () => {
  const grants = coreCatalog.choiceGrants.filter(({ id }) => id.startsWith('isg-trait-'));
  expect(grants.map(({ id, required, allowance }) => [id.slice('isg-trait-'.length, -'-choice'.length), !!required, allowance]))
    .toEqual([
      ['affinity-for-the-elements', true], ['arcane-depth', true], ['elemental-resilience', true], ['eye-of-the-father', true],
      ['faithful-artist', true], ['intense-artist', true, 2], ['secret-knowledge', false],
    ].map(([id, required, count = 1]) => [id, required, { kind: 'fixed', count }]));
  const choices = character(['isg-trait-secret-knowledge'], { deityId: 'norgorber' });
  const skill = (value: CharacterChoices) => sheet(value).skills.find(({ id }) => id === 'knowledge-history')!;
  const picked = { ...choices, picks: { ...choices.picks,
    'isg-trait-secret-knowledge-choice': ['isg-trait-secret-knowledge-knowledge-history'] } };
  expect(skill(choices).classSkill).toBe(false);
  expect(skill(picked).classSkill).toBe(true);
  expect(skill(picked).parts).toContainEqual(expect.objectContaining({ value: 2, bonusType: 'trait' }));
});

it('tracks daily uses that a rest restores', () => {
  const daily = coreCatalog.features.filter(({ id, uses }) => id.startsWith('isg-trait-') && uses);
  expect(daily).toHaveLength(15);
  expect(daily.every(({ uses }) => uses!.per === 'day')).toBe(true);
  for (const [trait, deityId] of [['isg-trait-light-bringer', 'sarenrae'], ['isg-trait-stabilizing-touch', 'pharasma']]) {
    const choices = character([trait], { deityId });
    const view = sheet(choices).features.find(({ id }) => id === trait)!;
    expect(view).toMatchObject({ usesMax: 1 });
    expect(coreCatalog.features.find(({ id }) => id === trait)?.type).toBe('Sp');
    const spent = { ...choices, session: spendUse(rest(coreCatalog, choices, 0).session!, trait, 1, 1) };
    expect(spent.session.spentUses[trait]).toBe(1);
    expect(rest(coreCatalog, spent, 0).session!.spentUses[trait]).toBeUndefined();
  }
});

it('adds selectable deities with their alignment, domains and weapon', () => {
  expect(coreCatalog.deities.find(({ id }) => id === 'besmara')).toMatchObject({
    alignment: 'Chaotic Neutral', domains: ['chaos', 'trickery', 'war', 'water', 'weather'], favoredWeapon: 'rapier',
  });
  const cleric = sheet(character([], { classId: 'cleric', favoredClassIds: ['cleric'], alignment: 'Lawful Good', deityId: 'besmara' }));
  expect(cleric.optionalConflicts).toContainEqual(expect.objectContaining({ field: 'alignment' }));
  for (const deity of coreCatalog.deities.filter(({ id }) => deityIds.includes(id))) {
    const weapon = coreCatalog.items.find(({ id }) => id === deity.favoredWeapon);
    expect(deity.favoredWeapon === 'unarmed-strike' || weapon?.type === 'weapon', `${deity.id} ${deity.favoredWeapon}`).toBe(true);
  }
});

it('keeps reprinted deities and Child of Nature when their other book is off', () => {
  const choices = character([], { deityId: 'trudd', disabledSources: ['divine-anthology'] });
  const catalog = characterCatalog(coreCatalog, choices);
  expect(catalog.deities.some(({ id }) => id === 'trudd')).toBe(true);
  expect(catalog.deities.some(({ id }) => id === 'shizuru')).toBe(false);
  expect(reason('isg-trait-steady-strength', 'trudd')).toBeUndefined();
  expect(slot(sheet(choices))?.options.find(({ id }) => id === 'isg-trait-steady-strength')?.reason).toBeUndefined();
  for (const disabledSources of [['apg', 'uca'], []]) {
    const nature = slot(sheet(character([], { deityId: 'gozreh', disabledSources })))!
      .options.filter(({ id }) => id === 'apg-trait-child-of-nature');
    expect(nature).toHaveLength(1);
    expect(nature[0].reason).toBeUndefined();
  }
});

it('turns the pack off and explains saved picks', () => {
  const choices = character(['isg-trait-talented-organizer'], { deityId: 'milani', disabledSources: ['inner-sea-gods'] });
  const result = sheet(choices);
  const catalog = characterCatalog(coreCatalog, choices);
  expect(catalog.deities.some(({ id }) => id === 'milani')).toBe(false);
  expect(slot(result)?.options.some(({ id }) => id.startsWith('isg-trait-'))).toBe(false);
  expect(slot(result)?.selected[0]).toMatchObject({ effective: false, reason: expect.stringContaining('turned off') });
  expect(result.optionalConflicts).toContainEqual(expect.objectContaining({ field: 'deity', message: expect.stringContaining('turned off') }));
  expect(disabledSourceMatches(catalog, 'Talented Organizer', { traits: true }))
    .toContainEqual(expect.objectContaining({ id: 'isg-trait-talented-organizer' }));
});

it('keeps the pack small in the catalog download', () => {
  const owned = <T extends { id: string }>(entries: T[], kind: string) => {
    const ids = new Set(packIds(kind));
    return entries.filter(({ id }) => ids.has(id));
  };
  const pack = [
    owned(coreCatalog.deities, 'deities'), owned(coreCatalog.choiceOptions, 'choice-options'),
    owned(coreCatalog.choiceGrants, 'choice-grants'), owned(coreCatalog.features, 'features'),
  ];
  expect(pack.every(({ length }) => length > 0)).toBe(true);
  expect(gzipSync(JSON.stringify(pack)).byteLength).toBeLessThanOrEqual(40_000);
});

it('rejects a deity group that no deity has', () => {
  const feat = `kind: feats
entries:
  - id: test-horseman
    name: Test
    category: general
    prerequisites:
      - { kind: deity-group, groups: [horseman], label: a horseman }
    effects: []
`;
  expect(() => loadCatalog({ ...files(), 'test-horseman.yaml': feat })).toThrow(/test-horseman.yaml.*unknown deity group horseman/);
});
