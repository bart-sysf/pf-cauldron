import { expect, it } from 'vitest';
import { characterCatalog } from '../src/catalog/character-catalog';
import { coreCatalog } from '../src/catalog/core';
import { createCharacter, evaluateCharacter, type CharacterChoices } from '../src/engine/character';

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
  expect(picked.total - without.total).toBe(1);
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
