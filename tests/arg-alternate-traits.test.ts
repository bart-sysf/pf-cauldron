import { describe, expect, it } from 'vitest';
import { characterCatalog } from '../src/catalog/character-catalog';
import { coreCatalog } from '../src/catalog/core';
import { createCharacter, evaluateCharacter, type CharacterChoices } from '../src/engine/character';

const elfGrant = 'apg-elf-alternate-traits';
const catGrant = 'arg-catfolk-alternate-traits';
const mermaidGrant = 'arg-merfolk-alternate-traits';
const character = (raceId: string, picks: Record<string, string[]> = {}, extra: Partial<CharacterChoices> = {}): CharacterChoices => ({
  ...createCharacter(), generation: { method: 'manual' }, creationStep: null, name: 'Aster Vale', raceId, classId: 'fighter',
  alignment: 'Neutral', favoredClassIds: ['fighter'],
  baseScores: { str: 14, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }, skillRanks: {},
  picks: { 'favored-benefit': ['favored-hp'], ...picks }, ...extra,
});
const sheet = (choices: CharacterChoices) => evaluateCharacter(characterCatalog(coreCatalog, choices), choices);
const names = (choices: CharacterChoices) => sheet(choices).features.map(({ id }) => id);
const slotOf = (choices: CharacterChoices, id: string) =>
  sheet(choices).choiceGroups.flatMap(({ slots }) => slots).find((entry) => entry.id === id);

it('Fleet-Footed trades Keen Senses and Weapon Familiarity for Run and initiative', () => {
  const plain = sheet(character('elf'));
  const fleet = sheet(character('elf', { [elfGrant]: ['arg-elf-fleet-footed'] }));
  expect(fleet.features.map(({ id }) => id)).not.toContain('elf-keen-senses');
  expect(fleet.features.map(({ id }) => id)).not.toContain('elf-weapon-familiarity');
  expect(fleet.features.map(({ id }) => id)).toContain('arg-elf-fleet-footed');
  expect(fleet.stats.initiative).toBe(plain.stats.initiative + 2);
  expect(fleet.progression.ownedFeatIds.has('run')).toBe(true);
});

describe('ARG alternate racial traits', () => {
  it('reports Urbanite as conflicting with Fleet-Footed and restores traits when it is cleared', () => {
    const choices = character('elf', { [elfGrant]: ['arg-elf-fleet-footed', 'arg-elf-urbanite'] });
    const slot = slotOf(choices, elfGrant)!;
    expect(slot.selected.map(({ reason }) => reason)).toEqual([undefined, expect.stringContaining('Keen senses')]);
    expect(names(choices)).not.toContain('arg-elf-urbanite');
    const urbanite = character('elf', { [elfGrant]: ['arg-elf-urbanite'] });
    expect(names(urbanite)).toContain('arg-elf-urbanite');
    expect(names(urbanite)).toContain('elf-weapon-familiarity');
    expect(names(urbanite)).not.toContain('elf-keen-senses');
  });

  it('adds 13 ARG options and keeps the seven APG elf reprints in APG', () => {
    const arg = coreCatalog.choiceOptions.filter(({ id }) => coreCatalog.sourceIdByKind['choice-options'][id] === 'arg' && id.startsWith('arg-') && coreCatalog.choiceOptions.find((o) => o.id === id)?.replaces);
    expect(arg).toHaveLength(13);
    for (const id of ['desert-runner', 'dreamspeaker', 'eternal-grudge', 'lightbringer', 'silent-hunter', 'spirit-of-the-waters', 'woodcraft']) {
      expect(coreCatalog.sourceIdByKind['choice-options'][`apg-elf-${id}`]).toBe('apg');
    }
  });

  it('shows every selectable elf option by source', () => {
    const ids = (disabledSources: string[]) => (slotOf(character('elf', {}, { disabledSources } as Partial<CharacterChoices>), elfGrant)?.options ?? []).map(({ id }) => id);
    expect(ids(['arg'])).toHaveLength(7);
    expect(ids(['apg'])).toHaveLength(13);
    expect(ids([])).toHaveLength(13);
    expect(ids(['apg', 'arg'])).toHaveLength(0);
  });

  it('keeps saved picks across source toggles and applies catfolk and merfolk options', () => {
    const picks = { [catGrant]: ['arg-catfolk-cats-claws', 'arg-catfolk-climber'] };
    const cat = sheet(character('catfolk', picks));
    expect(cat.features.map(({ id }) => id)).not.toContain('catfolk-natural-hunter');
    expect(cat.features.map(({ id }) => id)).not.toContain('catfolk-sprinter');
    expect(JSON.stringify(cat)).toContain('Claws');
    const off = character('catfolk', picks, { disabledSources: ['arg'] } as Partial<CharacterChoices>);
    expect(off.picks[catGrant]).toEqual(picks[catGrant]);
    const mer = sheet(character('merfolk', { [mermaidGrant]: ['arg-merfolk-seasinger'] }));
    expect(mer.features.map(({ id }) => id)).not.toContain('merfolk-low-light-vision');
  });

  it.each([[8, 10, false], [9, 11, true]])('tracks Envoy uses at base Intelligence %s (final %s)', (int, _final, available) => {
    const choices = character('elf', { [elfGrant]: ['arg-elf-envoy'] }, { baseScores: { str: 14, dex: 10, con: 10, int, wis: 10, cha: 10 } });
    const result = sheet(choices);
    const ids = ['comprehend-languages', 'detect-magic', 'detect-poison', 'read-magic'].map((spell) => `arg-elf-envoy-${spell}`);
    expect(result.features.map(({ id }) => id)).not.toContain('elf-elven-magic');
    for (const id of ids) {
      const feature = result.features.find((entry) => entry.id === id);
      expect(feature?.usesMax).toBe(available ? 1 : undefined);
      expect(feature?.usesPer).toBe(available ? 'day' : undefined);
    }
  });

  it('applies exactly one chosen element for Elemental Resistance', () => {
    const resists = (element: string) => sheet(character('elf', {
      [elfGrant]: ['arg-elf-elemental-resistance'], 'arg-elf-elemental-resistance-element': [`arg-elf-elemental-resistance-${element}`],
    })).defenses.filter(({ kind }) => kind === 'resist').map(({ label }) => label);
    expect(resists('fire')).toHaveLength(1);
    expect(resists('fire')[0]).toMatch(/fire/i);
    expect(resists('cold')).toHaveLength(1);
    expect(resists('cold')[0]).toMatch(/cold/i);
    const stale = character('elf', { 'arg-elf-elemental-resistance-element': ['arg-elf-elemental-resistance-fire'] });
    expect(sheet(stale).defenses.filter(({ kind }) => kind === 'resist')).toHaveLength(0);
  });

  it('gives Cat\'s Claws two claw attacks and Climber a climb speed', () => {
    const result = sheet(character('catfolk', { [catGrant]: ['arg-catfolk-cats-claws', 'arg-catfolk-climber'] }));
    expect(result.equipment.weapons.filter(({ name }) => /claw/i.test(name))).not.toHaveLength(0);
    expect(result.defenses).toEqual(expect.arrayContaining([expect.objectContaining({ kind: 'movement', label: expect.stringMatching(/Climb.*20/) })]));
  });

  it('blocks two picks that replace the same catfolk trait', () => {
    const slot = slotOf(character('catfolk', { [catGrant]: ['arg-catfolk-climber', 'arg-catfolk-nimble-faller'] }), catGrant)!;
    expect(slot.selected[1]?.reason).toContain('Sprinter');
  });

  it('turns ARG picks into source issues when ARG is off and restores them when on', () => {
    const picks = { [catGrant]: ['arg-catfolk-scent'] };
    const off = character('catfolk', picks, { disabledSources: ['arg'] } as Partial<CharacterChoices>);
    expect(sheet(off).features.map(({ id }) => id)).not.toContain('arg-catfolk-scent');
    expect(sheet(character('catfolk', picks)).features.map(({ id }) => id)).toContain('arg-catfolk-scent');
  });

  it('keeps an APG elf reprint when only APG is off', () => {
    const choices = character('elf', { [elfGrant]: ['apg-elf-woodcraft'] }, { disabledSources: ['apg'] } as Partial<CharacterChoices>);
    expect(names(choices)).toContain('elf-woodcraft');
    const arg = character('elf', { [elfGrant]: ['apg-elf-woodcraft'] }, { disabledSources: ['arg'] } as Partial<CharacterChoices>);
    expect(names(arg)).toContain('elf-woodcraft');
    const both = character('elf', { [elfGrant]: ['apg-elf-woodcraft'] }, { disabledSources: ['arg', 'apg'] } as Partial<CharacterChoices>);
    expect(names(both)).not.toContain('elf-woodcraft');
    expect(both.picks[elfGrant]).toEqual(['apg-elf-woodcraft']);
  });
});
