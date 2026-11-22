import { describe, expect, it } from 'vitest';
import { coreCatalog } from '../src/catalog/core';
import { classCasting, spellChoices, spellReplacement } from '../src/engine/spell-progression';

const coreClass = (id: string) => coreCatalog.classes.find((entry) => entry.id === id)!;
const empty = new Set<string>();

describe('spell progression', () => {
  it('starts Ranger casting at level four and distinguishes a zero base slot', () => {
    const ranger = coreClass('ranger');
    expect(classCasting(coreCatalog, ranger, 3, 14, empty, empty)).toBeUndefined();

    const level4 = classCasting(coreCatalog, ranger, 4, 14, empty, empty)!;
    expect(level4.casterLevel).toBe(1);
    expect(level4.slots).toContainEqual({ level: 1, base: 0, bonus: 1, extra: 0, atWill: false, accessible: true });

    const withoutBonus = classCasting(coreCatalog, ranger, 4, 11, empty, empty)!;
    expect(withoutBonus.slots).toContainEqual({ level: 1, base: 0, bonus: 0, extra: 0, atWill: false, accessible: false });
  });

  it('grants Wizard cantrips, starts the spellbook, and permits later additions across castable levels', () => {
    const wizard = coreClass('wizard');
    const specialization = new Set(['wizard-school-evocation', 'wizard-opposition-enchantment']);
    const casting = classCasting(coreCatalog, wizard, 1, 14, specialization, empty)!;
    expect(casting.granted.map(({ id }) => id)).toContain('detect-magic');
    expect(casting.granted.map(({ id }) => id)).not.toContain('daze');
    expect(casting.slots.find(({ level }) => level === 1)?.extra).toBe(1);
    expect(classCasting(coreCatalog, wizard, 1, 14, new Set(['wizard-school-universalist']), empty)!
      .slots.find(({ level }) => level === 1)?.extra).toBe(0);

    expect(spellChoices(coreCatalog, wizard, 1, 14, specialization, empty)).toEqual([
      expect.objectContaining({ id: 'spells:wizard:1:1', count: 5 }),
    ]);

    const [additions] = spellChoices(coreCatalog, wizard, 3, 14, specialization, new Set(['magic-missile']));
    expect(additions).toMatchObject({ id: 'spells:wizard:3:book', count: 2 });
    expect(additions.spellIds).toEqual(expect.arrayContaining(['daze', 'mage-armor', 'blur']));
    expect(additions.spellIds).not.toContain('magic-missile');
    expect(additions.spellIds).not.toContain('fireball');

    const [lowIntelligence] = spellChoices(coreCatalog, wizard, 3, 11, specialization, empty);
    expect(lowIntelligence.spellIds).not.toContain('blur');
  });

  it('requires already learned, same-level Bard replacements below the highest castable spell', () => {
    const bard = coreClass('bard');
    const alreadyLearned = new Set(['cure-light-wounds', 'sound-burst']);
    expect(spellReplacement(coreCatalog, bard, 5, 16, empty, alreadyLearned, 'cure-light-wounds')).toContain('charm-person');
    expect(spellReplacement(coreCatalog, bard, 5, 16, empty, alreadyLearned, 'cure-light-wounds')).not.toContain('blur');
    expect(spellReplacement(coreCatalog, bard, 5, 16, empty, alreadyLearned, 'sound-burst')).toEqual([]);
    expect(spellReplacement(coreCatalog, bard, 5, 11, empty, alreadyLearned, 'cure-light-wounds')).toEqual([]);
    expect(spellReplacement(coreCatalog, bard, 4, 16, empty, alreadyLearned, 'cure-light-wounds')).toEqual([]);
    expect(spellReplacement(coreCatalog, bard, 5, 16, empty, empty, 'cure-light-wounds')).toEqual([]);
  });

  it('tracks bloodline bonus spells separately from Sorcerer learned choices and replacements', () => {
    const sorcerer = coreClass('sorcerer');
    const features = new Set(['sorcerer-bloodline-aberrant']);
    const learned = new Set(['mage-armor']);
    const casting = classCasting(coreCatalog, sorcerer, 3, 16, features, learned)!;
    expect(casting.learned.map(({ id }) => id)).toEqual(['mage-armor']);
    expect(casting.granted.map(({ id }) => id)).toEqual(['enlarge-person']);
    expect(spellChoices(coreCatalog, sorcerer, 3, 16, features, learned).flatMap(({ spellIds }) => spellIds))
      .not.toContain('enlarge-person');
    expect(spellReplacement(coreCatalog, sorcerer, 4, 16, features, learned, 'mage-armor')).not.toContain('enlarge-person');
    expect(spellReplacement(coreCatalog, sorcerer, 4, 16, features, new Set(['enlarge-person']), 'enlarge-person')).toEqual([]);
  });

  it('does not supply casting progression for martial classes', () => {
    expect(classCasting(coreCatalog, coreClass('fighter'), 3, 12, empty, empty)).toBeUndefined();
  });
});
