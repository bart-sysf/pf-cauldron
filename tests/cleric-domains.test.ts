import { describe, expect, it } from 'vitest';
import { coreCatalog } from '../src/catalog/core';
import { characterCatalog } from '../src/catalog/character-catalog';
import { createCharacter, evaluateCharacter, type CharacterChoices } from '../src/engine/character';
import { fillDomainSlots, prepContext } from '../src/engine/spell-preparation';

function cleric(overrides: Partial<CharacterChoices> = {}, picks: string[] = []): CharacterChoices {
  return {
    ...createCharacter(), raceId: 'human', classId: 'cleric', deityId: 'sarenrae', alignment: 'Neutral Good',
    picks: { 'cleric-domain:cleric:1': picks }, ...overrides,
  };
}
function domainSlot(choices: CharacterChoices) {
  const result = evaluateCharacter(characterCatalog(coreCatalog, choices), choices);
  const slot = result.choiceGroups.find(({ id }) => id === 'class-features')?.slots.find(({ id }) => id === 'cleric-domain:cleric:1');
  if (!slot) throw new Error('cleric-domain slot missing');
  return slot;
}
const reason = (choices: CharacterChoices, id: string) =>
  domainSlot(choices).options.find((option) => option.id === `cleric-domain-${id}`)?.reason;

it('offers the Ice subdomain to clerics of Pharasma when APG is enabled', () => {
  const choice = cleric({ deityId: 'pharasma' });
  expect(domainSlot(choice).options).toContainEqual(expect.objectContaining({ id: 'cleric-domain-ice', reason: undefined }));
  expect(reason(cleric({ deityId: 'gozreh' }), 'ice')).toBe("Gozreh doesn't grant the Ice subdomain.");
  expect(domainSlot({ ...choice, disabledSources: ['apg'] }).options.some(({ id }) => id === 'cleric-domain-ice')).toBe(false);
});

it.each([
  ['cleric-domain-water', 'cleric-domain-ice', 'Water'],
  ['cleric-domain-ice', 'cleric-domain-water', 'Ice'],
])('keeps %s and flags %s when both are saved', (first, second, name) => {
  const choice = cleric({ deityId: 'pharasma' }, [first, second]);
  expect(domainSlot(choice).selected).toMatchObject([
    { id: first, effective: true }, { id: second, effective: false, reason: `Already covered by ${name}.` },
  ]);
});

it('keeps Icicle, replaces cold resistance, and prepares Ice domain spells', () => {
  const advancement = Array.from({ length: 16 }, () => ({ classId: 'cleric', hitDieResult: 4, skillRanks: {}, picks: {}, replacements: [] }));
  const choice = cleric({
    deityId: 'pharasma', generation: { method: 'manual' },
    baseScores: { str: 10, dex: 10, con: 10, int: 10, wis: 18, cha: 10 }, advancement,
    picks: {
      'human-adjustment': ['racial-wis'], 'cleric-domain:cleric:1': ['cleric-domain-ice', 'cleric-domain-healing'],
    },
  });
  const atLevel = (level: number) => evaluateCharacter(coreCatalog, { ...choice, advancement: advancement.slice(0, level - 1) });
  expect(atLevel(7).features.map(({ id }) => id)).toContain('domain-ice-icicle');
  expect(atLevel(7).features.map(({ id }) => id)).not.toContain('domain-ice-body-of-ice');
  expect(atLevel(8).features).toContainEqual(expect.objectContaining({ id: 'domain-ice-body-of-ice', uses: '8 rounds/day' }));
  const result = atLevel(17);
  expect(result.features.map(({ id }) => id)).not.toContain('domain-water-cold-resistance');
  const ctx = prepContext(coreCatalog, choice, result.progression, 'cleric');
  expect(ctx).toBeDefined();
  expect(fillDomainSlots([], ctx!)).toEqual(expect.arrayContaining([
    { slotLevel: 1, spellId: 'obscuring-mist', slot: 'domain', domain: 'ice' },
    { slotLevel: 7, spellId: 'freezing-sphere', slot: 'domain', domain: 'ice' },
    { slotLevel: 9, spellId: 'polar-ray', slot: 'domain', domain: 'ice' },
  ]));
});

describe('cleric domain rules', () => {
  it.each([
    ['sarenrae', 'Neutral Good', 'healing', undefined],
    ['sarenrae', 'Neutral Good', 'good', undefined],
    ['sarenrae', 'Neutral Good', 'war', "Sarenrae doesn't grant the War domain."],
    ['', 'Neutral', 'good', 'The Good domain requires a good alignment.'],
    ['', 'Neutral', 'water', undefined],
    ['asmodeus', 'Lawful Evil', 'law', undefined],
    ['asmodeus', 'Lawful Neutral', 'evil', 'The Evil domain requires an evil alignment.'],
    ['', '', 'law', 'The Law domain requires a lawful alignment.'],
  ])('deity %s, alignment %s, domain %s', (deityId, alignment, domain, expected) => {
    const choices = cleric({ deityId, alignment, divineConcept: deityId ? '' : 'Nature' });
    expect(reason(choices, domain)).toBe(expected);
  });

  it('shows the deity reason when both rules fail', () => {
    expect(reason(cleric({ deityId: 'sarenrae', alignment: 'Neutral Good' }), 'evil'))
      .toBe("Sarenrae doesn't grant the Evil domain.");
  });

  it('retains a pick as a conflict after switching deity', () => {
    const picked = cleric({}, ['cleric-domain-healing']);
    expect(domainSlot(picked).selected[0]).toMatchObject({ effective: true });
    const switched = domainSlot({ ...picked, deityId: 'asmodeus', alignment: 'Lawful Evil' });
    expect(switched.selected[0]).toMatchObject({
      effective: false, reason: "Asmodeus doesn't grant the Healing domain.",
    });
    expect(switched.used).toBe(1);
  });

  it('retains an alignment domain pick without a matching alignment', () => {
    const picked = cleric({ deityId: '', divineConcept: 'Nature', alignment: 'Neutral' }, ['cleric-domain-good']);
    expect(domainSlot(picked).selected[0]).toMatchObject({
      effective: false, reason: 'The Good domain requires a good alignment.',
    });
  });

  it('keeps domain data and deities consistent', () => {
    const optionIds = new Set(coreCatalog.choiceOptions.map(({ id }) => id));
    const granted = new Set(coreCatalog.deities.flatMap(({ domains }) => domains ?? []));
    for (const id of granted) expect(optionIds.has(`cleric-domain-${id}`), id).toBe(true);
    for (const option of coreCatalog.choiceOptions) {
      for (const rule of option.prerequisites) {
        if (rule.kind === 'deity-domain') expect(granted.has(rule.id), rule.id).toBe(true);
      }
    }
  });
});
