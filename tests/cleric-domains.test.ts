import { describe, expect, it } from 'vitest';
import { coreCatalog } from '../src/catalog/core';
import { createCharacter, evaluateCharacter, type CharacterChoices } from '../src/engine/character';

function cleric(overrides: Partial<CharacterChoices> = {}, picks: string[] = []): CharacterChoices {
  return {
    ...createCharacter(), raceId: 'human', classId: 'cleric', deityId: 'sarenrae', alignment: 'Neutral Good',
    picks: { 'cleric-domain:cleric:1': picks }, ...overrides,
  };
}
function domainSlot(choices: CharacterChoices) {
  const result = evaluateCharacter(coreCatalog, choices);
  const slot = result.choiceGroups.find(({ id }) => id === 'class-features')?.slots.find(({ id }) => id === 'cleric-domain:cleric:1');
  if (!slot) throw new Error('cleric-domain slot missing');
  return slot;
}
const reason = (choices: CharacterChoices, id: string) =>
  domainSlot(choices).options.find((option) => option.id === `cleric-domain-${id}`)?.reason;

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
