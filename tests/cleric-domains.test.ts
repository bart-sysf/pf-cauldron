import { describe, expect, it } from 'vitest';
import { coreCatalog } from '../src/catalog/core';
import { characterCatalog } from '../src/catalog/character-catalog';
import { createCharacter, emptySession, evaluateCharacter, type CharacterChoices } from '../src/engine/character';
import { fillDomainSlots, prepContext } from '../src/engine/spell-preparation';
import { rest, spendUse, spentUseCount, startState, stateBlocked } from '../src/engine/session';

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

it('Gozreh clerics can choose the APG Oceans subdomain', () => {
  const choice = cleric({ deityId: 'gozreh', alignment: 'Neutral', disabledSources: [] });
  expect(domainSlot(choice).options).toContainEqual(expect.objectContaining({ id: 'cleric-domain-oceans', reason: undefined }));
});

it('registers all APG subdomain pairings and generated choice sources', () => {
  const catalog = characterCatalog(coreCatalog, { disabledSources: ['divine-anthology', 'inner-sea-gods'] });
  const apgSubdomains = catalog.subdomains.filter(({ id }) => catalog.sourceIdByKind.subdomains[id] === 'apg');
  expect(apgSubdomains).toHaveLength(66);
  expect(apgSubdomains.flatMap(({ parents }) => parents)).toHaveLength(70);
  expect(catalog.deities.filter(({ id }) => catalog.deitySubdomains[id])).toHaveLength(20);
  const clericChoices = catalog.choiceOptions.filter(({ grantId, subdomain }) => grantId === 'cleric-domain' && subdomain);
  expect(clericChoices).toHaveLength(70);
  for (const { id } of clericChoices) expect(coreCatalog.sourceIdByKind['choice-options'][id]).toBe('apg');
});

it('lets Iomedae clerics take Law alongside Archon (Good) and blocks duplicate Archon', () => {
  const slot = domainSlot(cleric({ deityId: 'iomedae', alignment: 'Lawful Good' }, ['cleric-domain-archon-good']));
  expect(slot.options.find(({ id }) => id === 'cleric-domain-law')?.reason).toBeUndefined();
  expect(slot.options.find(({ id }) => id === 'cleric-domain-good')?.reason).toBe('Already covered by Archon (Good).');
  expect(slot.options.find(({ id }) => id === 'cleric-domain-archon-law')?.reason).toBe('Already selected as Archon (Good).');
  expect(domainSlot(cleric({ deityId: '', alignment: 'Lawful Good', divineConcept: 'Justice' }, ['cleric-domain-archon-good']))
    .options.find(({ id }) => id === 'cleric-domain-tactics')?.reason).toBe('A deity-less character can select one subdomain.');
});

it('offers Ice to Druids, excludes Metal, and applies Feather passive effects', () => {
  const choice = cleric({
    classId: 'druid', deityId: '', divineConcept: 'Nature', alignment: 'Neutral', generation: { method: 'manual' },
    baseScores: { str: 10, dex: 10, con: 10, int: 10, wis: 18, cha: 10 }, picks: { 'druid-bond:druid:1': ['druid-bond-feather'] },
  });
  const result = evaluateCharacter(coreCatalog, choice);
  const options = result.choiceGroups.flatMap(({ slots }) => slots).find(({ id }) => id === 'druid-bond:druid:1')!.options;
  expect(options.find(({ id }) => id === 'druid-bond-ice')).toMatchObject({ reason: undefined });
  expect(options.some(({ id }) => id === 'druid-bond-metal')).toBe(false);
  expect(result.skills.find(({ id }) => id === 'fly')?.classSkill).toBe(true);
  expect(result.conditionals).toContainEqual(expect.objectContaining({ target: 'initiative', value: 2 }));
  expect(result.features.some(({ id }) => id === 'domain-animal-speak-with-animals')).toBe(false);
});

const advance = (classId: string, picks: Record<string, string[]> = {}) => ({ classId, hitDieResult: 4, skillRanks: {}, picks, replacements: [] });
const manual = { generation: { method: 'manual' as const }, baseScores: { str: 10, dex: 10, con: 12, int: 10, wis: 18, cha: 10 } };

it('shares Ice powers across Cleric and Inquisitor levels without handing out Inquisitor spells', () => {
  const first = cleric({ ...manual, classId: 'inquisitor', deityId: 'pharasma', alignment: 'Neutral', picks: { 'inquisitor-domain:inquisitor:1': ['inquisitor-domain-ice'] },
    advancement: Array.from({ length: 6 }, () => advance('inquisitor')) });
  expect(evaluateCharacter(coreCatalog, first).features.some(({ id }) => id === 'domain-ice-body-of-ice')).toBe(false);
  const choice = { ...first, advancement: [...first.advancement, advance('cleric', { 'cleric-domain:cleric:1': ['cleric-domain-healing', 'cleric-domain-ice'] })] };
  const result = evaluateCharacter(coreCatalog, choice);
  expect(result.features.filter(({ id }) => id === 'domain-ice-body-of-ice')).toMatchObject([{ usesMax: 8 }]);
  expect(result.progression.classHistory.find(({ id }) => id === 'inquisitor')?.casting?.slots.every(({ extra }) => extra === 0)).toBe(true);
  const ctx = prepContext(coreCatalog, choice, result.progression, 'cleric')!;
  expect(fillDomainSlots([], ctx).map(({ slotLevel }) => slotLevel)).toEqual([1]);
});

it('grants Rage subdomain power choices at 12 and 16 and shares Barbarian rounds', () => {
  const choice = cleric({ ...manual, deityId: 'gorum', alignment: 'Chaotic Neutral',
    advancement: Array.from({ length: 16 }, (_, index) => index === 15 ? advance('barbarian') : advance('cleric',
      index === 10 ? { 'subdomain-rage-power:character:12': ['subdomain-rage:barbarian-rage-power-animal-fury'] }
        : index === 14 ? { 'subdomain-rage-power:character:16': ['subdomain-rage:barbarian-rage-power-guarded-stance'] } : {})),
    session: { ...emptySession(), spentUses: { 'domain-subdomain-rage': 3 } },
  }, ['cleric-domain-rage', 'cleric-domain-strength']);
  const result = evaluateCharacter(coreCatalog, choice);
  expect(result.features.filter(({ id }) => id === 'domain-subdomain-rage' || id === 'barbarian-rage'))
    .toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'barbarian-rage', usesMax: 21 }),
      expect.objectContaining({ id: 'domain-subdomain-rage', usesMax: undefined }),
    ]));
  expect(result.features).toContainEqual(expect.objectContaining({ id: 'barbarian-rage-power-animal-fury' }));
  expect(result.features).toContainEqual(expect.objectContaining({ id: 'barbarian-rage-power-guarded-stance' }));
  const started = startState(coreCatalog, choice, 'barbarian-rage', { features: result.features });
  expect(spentUseCount(started.choices.session!, 'barbarian-rage')).toBe(4);
});

it('keeps shared Rage rounds spent when APG is turned off', () => {
  const choice = cleric({ ...manual, deityId: 'gorum', alignment: 'Chaotic Neutral', disabledSources: ['apg'],
    advancement: [...Array.from({ length: 7 }, () => advance('cleric')), advance('barbarian')],
    session: { ...emptySession(), spentUses: { 'domain-subdomain-rage': 4, 'barbarian-rage': 3 } },
  }, ['cleric-domain-rage', 'cleric-domain-strength']);
  const catalog = characterCatalog(coreCatalog, choice);
  const result = evaluateCharacter(catalog, choice);
  expect(result.features.find(({ id }) => id === 'barbarian-rage')?.usesMax).toBe(5);
  expect(stateBlocked(catalog, choice, 'barbarian-rage', result)).toBe('No rounds left');
  const corrected = spendUse(choice.session!, 'barbarian-rage', -1, 5);
  expect(corrected.spentUses).toEqual({ 'domain-subdomain-rage': 4, 'barbarian-rage': 2 });
  const restored = evaluateCharacter(coreCatalog, { ...choice, disabledSources: [], session: corrected });
  expect(restored.features.find(({ id }) => id === 'barbarian-rage')?.usesMax).toBe(13);
  expect(spentUseCount(corrected, 'barbarian-rage')).toBe(6);
  expect(spentUseCount(rest(catalog, { ...choice, session: corrected }, 0).session!, 'barbarian-rage')).toBe(0);
});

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
