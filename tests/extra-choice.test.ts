import { describe, expect, it } from 'vitest';
import { createCharacter, evaluateCharacter, type CharacterChoices } from '../src/engine/character';
import { levelGrants } from '../src/engine/level-grants';
import { extendedCatalog, inventoryOf, owned } from './helpers';

const domains = ['cleric-domain-healing', 'cleric-domain-good', 'cleric-domain-sun'];
function cleric(picks: Record<string, string[]>, extra: Partial<CharacterChoices> = {}): CharacterChoices {
  return {
    ...createCharacter(), generation: { method: 'manual' }, creationStep: null, raceId: 'human', classId: 'cleric',
    favoredClassIds: ['cleric'], deityId: 'sarenrae', alignment: 'Neutral Good',
    baseScores: { str: 10, dex: 10, con: 10, int: 10, wis: 16, cha: 14 },
    picks: { 'human-adjustment': ['racial-wis'], 'cleric-channel:cleric:1': ['cleric-channel-positive'], ...picks }, ...extra,
  };
}
const slotOf = (choices: CharacterChoices, id: string) => {
  const result = evaluateCharacter(extendedCatalog, choices);
  return { result, slot: result.choiceGroups.flatMap(({ slots }) => slots).find((entry) => entry.id === id)! };
};
const phylactery = (location: 'equipped' | 'carried' = 'equipped') => inventoryOf([owned('phylactery-of-the-twin-sun', location)]);

describe('extra choices', () => {
  it('gives two domain picks by default', () => {
    const { slot } = slotOf(cleric({ 'cleric-domain:cleric:1': domains.slice(0, 2), 'level-one': ['toughness'] }), 'cleric-domain:cleric:1');
    expect(slot).toMatchObject({ allowed: 2, used: 2 });
    expect(slot.extra).toBeUndefined();
  });

  it('gives three domain picks with an extension feat', () => {
    const choices = cleric({ 'cleric-domain:cleric:1': domains, 'level-one': ['test-third-domain'] });
    const { slot, result } = slotOf(choices, 'cleric-domain:cleric:1');
    expect(slot).toMatchObject({ allowed: 3, used: 3, extra: { count: 1, sources: ['Test Third Domain'] } });
    expect(slot.selected.every(({ effective }) => effective)).toBe(true);
    expect(result.mechanicalIssues.filter(({ field }) => field.startsWith('choice:cleric-domain'))).toEqual([]);
  });

  it('gives three domain picks with an equipped item and an overage after unequipping it', () => {
    const picks = { 'cleric-domain:cleric:1': domains, 'level-one': ['toughness'] };
    const worn = slotOf(cleric(picks, { inventory: phylactery() }), 'cleric-domain:cleric:1');
    expect(worn.slot).toMatchObject({ allowed: 3, used: 3, extra: { count: 1, sources: ['Phylactery of the Twin Sun'] } });
    expect(worn.result.mechanicalIssues.filter(({ field }) => field.startsWith('choice:cleric-domain'))).toEqual([]);

    const carried = slotOf(cleric(picks, { inventory: phylactery('carried') }), 'cleric-domain:cleric:1');
    expect(carried.slot.allowed).toBe(2);
    expect(carried.slot.reason).toBe('Clear 1 to bring this choice within its allowance.');
    expect(carried.result.mechanicalIssues.map(({ message }) => message))
      .toContain('Clear 1 to bring this choice within its allowance.');
    expect(carried.slot.selected[2]).toMatchObject({ effective: false, reason: 'Clear 1 to bring this choice within its allowance.' });
  });

  it('adds a feat slot and keeps its pick as a conflict when the source feat is removed', () => {
    const picks = { 'level-one': ['test-extra-slot'], 'level-one:2': ['toughness'] };
    const granted = slotOf(cleric(picks), 'level-one:2');
    expect(granted.slot).toMatchObject({ allowed: 1, used: 1 });
    expect(granted.slot.selected[0].effective).toBe(true);

    const removed = slotOf(cleric({ ...picks, 'level-one': ['dodge'] }), 'level-one:2');
    expect(removed.slot.allowed).toBe(0);
    const reason = 'Granted by Test Extra Slot or Test Extra Slot Two, which is no longer active.';
    expect(removed.slot.selected[0]).toMatchObject({ effective: false, reason });
    expect(removed.result.mechanicalIssues.map(({ message }) => message)).toContain(reason);
  });

  it('settles a feat pick that adds a feat slot that is itself filled', () => {
    const picks = { 'level-one': ['test-extra-slot'], 'level-one:2': ['test-extra-slot-two'], 'level-one:3': ['toughness'] };
    const { slot, result } = slotOf(cleric(picks), 'level-one:3');
    expect(slot).toMatchObject({ allowed: 1, used: 1 });
    expect(slot.selected[0].effective).toBe(true);
    expect(result.mechanicalIssues.filter(({ field }) => field.startsWith('choice:level-one'))).toEqual([]);
  });

  it('does not take the same feat twice to open another slot', () => {
    const picks = { 'level-one': ['test-extra-slot'], 'level-one:2': ['test-extra-slot'], 'level-one:3': ['toughness'] };
    const { slot } = slotOf(cleric(picks), 'level-one:3');
    expect(slot).toMatchObject({ allowed: 0 });
    expect(slot.selected[0].effective).toBe(false);
  });
});

describe('extra choices across levels', () => {
  const entry = (picks: Record<string, string[]> = {}) => ({
    classId: 'cleric', hitDieResult: 4, favoredBenefit: 'hp' as const, skillRanks: {}, picks, replacements: [],
  });
  it('lets a feat taken at level 3 add a third domain to the level 1 grant', () => {
    const choices = cleric({ 'cleric-domain:cleric:1': domains, 'level-one': ['toughness'] }, {
      advancement: [entry(), entry({ 'level-feat:character:3': ['test-third-domain'] })],
    });
    const { result } = slotOf(choices, 'cleric-domain:cleric:1');
    expect(result.mechanicalIssues.filter(({ field }) => field.startsWith('choice:cleric-domain'))).toEqual([]);
    const without = cleric({ 'cleric-domain:cleric:1': domains, 'level-one': ['toughness'] }, { advancement: [entry(), entry()] });
    expect(slotOf(without, 'cleric-domain:cleric:1').result.mechanicalIssues.map(({ message }) => message))
      .toContain('Clear 1 to bring this choice within its allowance.');
  });

  it('adds one extra mercy pick for Extra Mercy, at the first mercy level only', () => {
    const paladin = coreCatalogWith();
    const grants = (extra: Map<string, { count: number; sources: string[] }>, level: number) =>
      levelGrants(extendedCatalog, extendedCatalog.classes.find(({ id }) => id === 'paladin')!, level, level, extra)
        .find(({ id }) => id.startsWith('paladin-mercy'));
    expect(paladin).toBeDefined();
    expect(grants(new Map(), 3)?.count).toBe(1);
    expect(grants(new Map([['paladin-mercy', { count: 1, sources: ['Extra Mercy'] }]]), 3)?.count).toBe(2);
    const mercy = extendedCatalog.feats.find(({ id }) => id === 'extra-mercy')!;
    expect(mercy.effects).toEqual([{ kind: 'extra-choice', grant: 'paladin-mercy', count: 1 }]);
  });
});

function coreCatalogWith() {
  return extendedCatalog.choiceGrants.find(({ id }) => id === 'paladin-mercy');
}
