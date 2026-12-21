import { describe, expect, it } from 'vitest';
import { characterCatalog } from '../src/catalog/character-catalog';
import { coreCatalog } from '../src/catalog/core';
import { loadCatalog } from '../src/catalog/load';
import { createCharacter, evaluateCharacter, type CharacterChoices } from '../src/engine/character';
import { explain, type ExplainSheet } from '../src/engine/explain';
import { files } from './catalog-files';

const character = (raceId: string, picks: Record<string, string[]> = {}, extra: Partial<CharacterChoices> = {}): CharacterChoices => ({
  ...createCharacter(), generation: { method: 'manual' }, creationStep: null, name: 'Aster Vale', raceId, classId: 'fighter',
  alignment: 'Neutral', favoredClassIds: ['fighter'],
  baseScores: { str: 14, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }, skillRanks: {},
  picks: { 'favored-benefit': ['favored-hp'], ...picks }, ...extra,
});
const off = (...disabledSources: string[]) => ({ disabledSources } as Partial<CharacterChoices>);
const sheet = (choices: CharacterChoices) => evaluateCharacter(characterCatalog(coreCatalog, choices), choices);
const ids = (choices: CharacterChoices) => sheet(choices).features.map(({ id }) => id);
const slotOf = (choices: CharacterChoices, id: string) => sheet(choices).choiceGroups.flatMap(({ slots }) => slots).find((entry) => entry.id === id);
const feature = (result: ReturnType<typeof sheet>, id: string) => result.features.find((entry) => entry.id === id);
const skill = (result: ReturnType<typeof sheet>, id: string) => result.skills.find((entry) => entry.id === id)!;
const grantOf = (race: string) => ['dwarf', 'gnome', 'half-elf', 'half-orc', 'halfling', 'human'].includes(race) ? `apg-${race}-alternate-traits` : `arg-${race}-alternate-traits`;
const levels = (count: number, skillRanks: Record<string, number> = {}) =>
  Array.from({ length: count }, () => ({ classId: 'fighter', hitDieResult: 1, skillRanks, picks: {}, replacements: [] }));

const sheetOf = (choices: CharacterChoices): ExplainSheet => evaluateCharacter(characterCatalog(coreCatalog, choices), choices).progression;
const explainer = (choices: CharacterChoices) => {
  const s = sheetOf(choices);
  return (key: 'speed') => explain({ catalog: coreCatalog, choices, characterId: 'c1', sheet: s, combat: false }, key);
};

describe('R1: picker conflicts', () => {
  it('halfling Fleet of Foot conflicts with Outrider (both replace Sure-footed)', () => {
    const grant = grantOf('halfling');
    const both = character('halfling', { [grant]: ['arg-halfling-fleet-of-foot', 'apg-halfling-outrider'] });
    expect(ids(both)).toContain('arg-halfling-fleet-of-foot');
    expect(ids(both)).not.toContain('halfling-outrider');
    const slot = slotOf(both, grant)!;
    expect(slot.selected[1]!.reason).toContain('Sure-footed');
    // Clearing Fleet of Foot makes Outrider effective.
    const cleared = character('halfling', { [grant]: ['apg-halfling-outrider'] });
    expect(ids(cleared)).toContain('halfling-outrider');
    expect(ids(cleared)).not.toContain('arg-halfling-fleet-of-foot');
  });

  it('orc Feral conflicts with Smeller (both replace Weapon familiarity)', () => {
    const grant = grantOf('orc');
    const both = character('orc', { [grant]: ['arg-orc-feral', 'arg-orc-smeller'] });
    expect(ids(both)).toContain('arg-orc-feral');
    expect(ids(both)).not.toContain('arg-orc-smeller');
    const slot = slotOf(both, grant)!;
    expect(slot.selected[1]!.reason).toContain('Weapon familiarity');
  });

  it('dwarf Xenophobic alone takes effect (no other dwarf option replaces dwarf-languages)', () => {
    const grant = grantOf('dwarf');
    const result = sheet(character('dwarf', { [grant]: ['arg-dwarf-xenophobic'] }));
    expect(feature(result, 'arg-dwarf-xenophobic')).toBeDefined();
    expect(feature(result, 'dwarf-languages')).toBeUndefined();
  });
});

describe('R2: base speed', () => {
  it('halfling with Fleet of Foot: 30 ft.', () => {
    const result = sheet(character('halfling', { [grantOf('halfling')]: ['arg-halfling-fleet-of-foot'] }));
    expect(result.stats.speed).toBe(30);
  });

  it('goblin with Cave Crawler: 20 ft., Climb 10 ft., +8 racial Climb, no Fast', () => {
    const result = sheet(character('goblin', { [grantOf('goblin')]: ['arg-goblin-cave-crawler'] }));
    const plain = sheet(character('goblin'));
    expect(result.stats.speed).toBe(20);
    expect(result.defenses).toEqual(expect.arrayContaining([expect.objectContaining({ kind: 'movement', label: expect.stringMatching(/Climb.*10/) })]));
    expect(skill(result, 'climb').total).toBe(skill(plain, 'climb').total! + 8);
    expect(feature(result, 'goblin-fast')).toBeUndefined();
  });

  it('hobgoblin with Bandy-Legged: 20 ft.', () => {
    const result = sheet(character('hobgoblin', { [grantOf('hobgoblin')]: ['arg-hobgoblin-bandy-legged'] }));
    expect(result.stats.speed).toBe(20);
  });

  it('merfolk with Strongtail: 15 ft., Swim 30 ft., +8 racial Swim', () => {
    const result = sheet(character('merfolk', { [grantOf('merfolk')]: ['arg-merfolk-strongtail'] }));
    expect(result.stats.speed).toBe(15);
    const swim = result.defenses.find(({ kind, label }) => kind === 'movement' && /Swim/.test(label));
    expect(swim?.label).toMatch(/30/);
    expect(feature(result, 'merfolk-swim')).toBeUndefined();
  });

  it('without a pick, every race keeps its current speed', () => {
    expect(sheet(character('halfling')).stats.speed).toBe(20);
    expect(sheet(character('goblin')).stats.speed).toBe(30);
    expect(sheet(character('hobgoblin')).stats.speed).toBe(30);
    expect(sheet(character('merfolk')).stats.speed).toBe(5);
  });
});

describe('R3: speed explanation', () => {
  it('halfling with Fleet of Foot shows "Fleet of Foot" as the first speed part', () => {
    const choices = character('halfling', { [grantOf('halfling')]: ['arg-halfling-fleet-of-foot'] });
    const explained = explainer(choices)('speed');
    const section = explained!.sections[0]!;
    const first = section.parts[0]!;
    expect(first.label).toBe('Fleet of Foot');
    expect(first.value).toBe(30);
    const sum = section.parts.filter((p) => !p.dropped).reduce((acc, p) => acc + (p.value ?? 0), 0);
    expect(sum).toBe(sheet(choices).stats.speed);
  });
});

describe('R4: automatic languages', () => {
  it('dwarf with Xenophobic speaks Dwarven only (not Common)', () => {
    const result = sheet(character('dwarf', { [grantOf('dwarf')]: ['arg-dwarf-xenophobic'] }));
    expect(result.languages.automatic).toEqual(['dwarven']);
  });

  it('orc with Feral has no automatic languages', () => {
    const result = sheet(character('orc', { [grantOf('orc')]: ['arg-orc-feral'] }));
    expect(result.languages.automatic).toEqual([]);
  });
});

describe('R5: Intelligence bonus languages', () => {
  it('Xenophobic: intelligenceBonus false gives allowance 0 with the reason', () => {
    const grant = grantOf('dwarf');
    const choices = character('dwarf', { [grant]: ['arg-dwarf-xenophobic'] }, { baseScores: { str: 14, dex: 10, con: 10, int: 14, wis: 10, cha: 10 } });
    const slot = slotOf(choices, 'bonus-languages');
    expect(slot?.reason).toContain('no bonus languages from a high Intelligence');
    expect(slot?.allowed).toBe(0);
  });

  it('Feral keeps its Intelligence bonus languages from the orc list', () => {
    const grant = grantOf('orc');
    const choices = character('orc', { [grant]: ['arg-orc-feral'] }, { baseScores: { str: 14, dex: 10, con: 10, int: 14, wis: 10, cha: 10 } });
    const slot = slotOf(choices, 'bonus-languages');
    // Orc Int 14 - 2 racial = 12, modifier +1.
    expect(slot?.allowed).toBe(1);
    expect(slot?.reason).toBeUndefined();
  });
});

describe('R6: Linguistics allowance', () => {
  it('Xenophobic dwarf with 1 rank gets 0 (no slot); without Xenophobic gets 1', () => {
    const grant = grantOf('dwarf');
    const base = { skillRanks: { linguistics: 1 } };
    const xeno = sheet(character('dwarf', { [grant]: ['arg-dwarf-xenophobic'] }, base));
    expect(xeno.languages.linguisticsBudget).toBe(0);
    const plain = sheet(character('dwarf', {}, base));
    expect(plain.languages.linguisticsBudget).toBe(1);
  });

  it('Xenophobic dwarf with 3 ranks (via advancement) gets 1', () => {
    const grant = grantOf('dwarf');
    const choices = character('dwarf', { [grant]: ['arg-dwarf-xenophobic'] }, {
      skillRanks: { linguistics: 1 },
      advancement: levels(2, { linguistics: 1 }),
      baseScores: { str: 14, dex: 10, con: 10, int: 14, wis: 10, cha: 10 },
    });
    const result = sheet(choices);
    expect(result.languages.linguisticsBudget).toBe(1);
  });

  it('Truespeaker aasimar with 1 rank gets 2', () => {
    const grant = grantOf('aasimar');
    const result = sheet(character('aasimar', { [grant]: ['arg-aasimar-truespeaker'] }, { skillRanks: { linguistics: 1 } }));
    expect(result.languages.linguisticsBudget).toBe(2);
  });

  it('tengu with Gifted Linguist and 1 rank gets 2', () => {
    const base = { skillRanks: { linguistics: 1 } };
    const gifted = sheet(character('tengu', {}, base));
    expect(gifted.languages.linguisticsBudget).toBe(2);
    const plain = sheet(character('tengu', { [grantOf('tengu')]: ['arg-tengu-carrion-sense'] }, base));
    expect(plain.languages.linguisticsBudget).toBe(1);
  });
});

describe('R7: Polyglot language', () => {
  it('halfling with Polyglot gets a required one-pick slot "Polyglot language"', () => {
    const grant = grantOf('halfling');
    const choices = character('halfling', { [grant]: ['arg-halfling-polyglot'] });
    const slot = slotOf(choices, 'arg-halfling-polyglot-language');
    expect(slot).toBeDefined();
    expect(slot!.name).toBe('Polyglot language');
    expect(slot!.allowed).toBe(1);
  });

  it('picking Elven adds it to the known languages', () => {
    const grant = grantOf('halfling');
    const picks = { [grant]: ['arg-halfling-polyglot'], 'arg-halfling-polyglot-language': ['elven'] };
    const result = sheet(character('halfling', picks));
    expect(result.languages.validChoices).toContain('elven');
    expect(result.languages.fixedChoices).toContain('elven');
  });

  it('while empty, the slot asks "Choose a Polyglot language."', () => {
    const grant = grantOf('halfling');
    const choices = character('halfling', { [grant]: ['arg-halfling-polyglot'] });
    const result = sheet(choices);
    const issue = result.issues.find(({ field }) => field === 'choice:arg-halfling-polyglot-language');
    expect(issue?.message).toBe('Choose a Polyglot language.');
  });

  it('clearing Polyglot leaves the saved pick with "Requires Polyglot. Clear this choice."', () => {
    const picks = { 'arg-halfling-polyglot-language': ['elven'] };
    const choices = character('halfling', picks);
    const slot = slotOf(choices, 'arg-halfling-polyglot-language');
    expect(slot?.selected[0]?.reason).toBe('Requires Polyglot. Clear this choice.');
  });
});

describe('R8: Curiosity', () => {
  it('catfolk with Curiosity has Knowledge (history) and Knowledge (local) as class skills', () => {
    const grant = grantOf('catfolk');
    const result = sheet(character('catfolk', { [grant]: ['arg-catfolk-curiosity'] }));
    expect(skill(result, 'knowledge-history').classSkill).toBe(true);
    expect(skill(result, 'knowledge-local').classSkill).toBe(true);
  });

  it('catfolk bard (both are bard class skills) gets +2 racial on both', () => {
    const grant = grantOf('catfolk');
    const choices = character('catfolk', { [grant]: ['arg-catfolk-curiosity'] }, { classId: 'bard', favoredClassIds: ['bard'] });
    const result = sheet(choices);
    const plain = sheet(character('catfolk', {}, { classId: 'bard', favoredClassIds: ['bard'] }));
    expect(skill(result, 'knowledge-history').total).toBe(skill(plain, 'knowledge-history').total! + 2);
    expect(skill(result, 'knowledge-local').total).toBe(skill(plain, 'knowledge-local').total! + 2);
  });

  it('catfolk fighter gets the class skills and no +2', () => {
    const grant = grantOf('catfolk');
    const result = sheet(character('catfolk', { [grant]: ['arg-catfolk-curiosity'] }));
    const plain = sheet(character('catfolk'));
    expect(skill(result, 'knowledge-history').total).toBe(skill(plain, 'knowledge-history').total);
    expect(skill(result, 'knowledge-local').total).toBe(skill(plain, 'knowledge-local').total);
  });

  it('catfolk with Curiosity gets +4 on Diplomacy to gather information (situational)', () => {
    const grant = grantOf('catfolk');
    const result = sheet(character('catfolk', { [grant]: ['arg-catfolk-curiosity'] }));
    expect(result.conditionals).toEqual(expect.arrayContaining([
      expect.objectContaining({ target: 'skill:diplomacy', value: 4 }),
    ]));
  });
});

describe('R9: other effects', () => {
  it('Bandy-Legged: +2 racial on Climb and Ride, +2 racial CMD vs bull rush and trip', () => {
    const grant = grantOf('hobgoblin');
    const result = sheet(character('hobgoblin', { [grant]: ['arg-hobgoblin-bandy-legged'] }));
    const plain = sheet(character('hobgoblin'));
    expect(skill(result, 'climb').total).toBe(skill(plain, 'climb').total! + 2);
    expect(skill(result, 'ride').total).toBe(skill(plain, 'ride').total! + 2);
    expect(result.conditionals).toEqual(expect.arrayContaining([
      expect.objectContaining({ target: 'cmd', value: 2 }),
    ]));
  });

  it('Polyglot: +2 racial on Linguistics, Linguistics is a class skill', () => {
    const grant = grantOf('halfling');
    const base = { skillRanks: { linguistics: 1 } };
    const result = sheet(character('halfling', { [grant]: ['arg-halfling-polyglot'] }, base));
    const plain = sheet(character('halfling', {}, base));
    // +2 racial, plus +3 class-skill bonus with 1 rank (Polyglot makes Linguistics a class skill).
    expect(skill(result, 'linguistics').total).toBe(skill(plain, 'linguistics').total! + 5);
    expect(skill(result, 'linguistics').classSkill).toBe(true);
    expect(skill(result, 'linguistics').parts).toEqual(expect.arrayContaining([
      expect.objectContaining({ source: 'Polyglot', value: 2 }),
    ]));
  });

  it('Truespeaker: +2 untyped on Linguistics and Sense Motive', () => {
    const grant = grantOf('aasimar');
    const base = { skillRanks: { linguistics: 1, 'sense-motive': 1 } };
    const result = sheet(character('aasimar', { [grant]: ['arg-aasimar-truespeaker'] }, base));
    const plain = sheet(character('aasimar', {}, base));
    expect(skill(result, 'linguistics').total).toBe(skill(plain, 'linguistics').total! + 2);
    expect(skill(result, 'sense-motive').total).toBe(skill(plain, 'sense-motive').total! + 2);
  });

  it('Xenophobic: +1 untyped on saves against mind-affecting effects other than fear', () => {
    const grant = grantOf('dwarf');
    const result = sheet(character('dwarf', { [grant]: ['arg-dwarf-xenophobic'] }));
    expect(result.conditionals).toEqual(expect.arrayContaining([
      expect.objectContaining({ target: 'saves', value: 1 }),
    ]));
  });

  it('Feral: Survival is a class skill, +1 racial on melee attack and damage at negative hp', () => {
    const grant = grantOf('orc');
    const result = sheet(character('orc', { [grant]: ['arg-orc-feral'] }));
    expect(skill(result, 'survival').classSkill).toBe(true);
    expect(result.conditionals).toEqual(expect.arrayContaining([
      expect.objectContaining({ target: 'melee', value: 1 }),
      expect.objectContaining({ target: 'melee-damage', value: 1 }),
    ]));
  });

  it('each replaced feature and its effects disappear', () => {
    const fleet = sheet(character('halfling', { [grantOf('halfling')]: ['arg-halfling-fleet-of-foot'] }));
    expect(feature(fleet, 'halfling-slow-speed')).toBeUndefined();
    expect(feature(fleet, 'halfling-sure-footed')).toBeUndefined();
    const polyglot = sheet(character('halfling', { [grantOf('halfling')]: ['arg-halfling-polyglot'] }));
    expect(feature(polyglot, 'halfling-keen-senses')).toBeUndefined();
    const cave = sheet(character('goblin', { [grantOf('goblin')]: ['arg-goblin-cave-crawler'] }));
    expect(feature(cave, 'goblin-fast')).toBeUndefined();
    const bandy = sheet(character('hobgoblin', { [grantOf('hobgoblin')]: ['arg-hobgoblin-bandy-legged'] }));
    expect(feature(bandy, 'hobgoblin-normal-speed')).toBeUndefined();
    const strongtail = sheet(character('merfolk', { [grantOf('merfolk')]: ['arg-merfolk-strongtail'] }));
    expect(feature(strongtail, 'merfolk-swim')).toBeUndefined();
    const curiosity = sheet(character('catfolk', { [grantOf('catfolk')]: ['arg-catfolk-curiosity'] }));
    expect(feature(curiosity, 'catfolk-natural-hunter')).toBeUndefined();
    const xeno = sheet(character('dwarf', { [grantOf('dwarf')]: ['arg-dwarf-xenophobic'] }));
    expect(feature(xeno, 'dwarf-languages')).toBeUndefined();
    const true_ = sheet(character('aasimar', { [grantOf('aasimar')]: ['arg-aasimar-truespeaker'] }));
    expect(feature(true_, 'aasimar-skilled')).toBeUndefined();
    const feral = sheet(character('orc', { [grantOf('orc')]: ['arg-orc-feral'] }));
    expect(feature(feral, 'orc-weapon-familiarity')).toBeUndefined();
  });
});

describe('R10: saves and sources', () => {
  it('a no-pick character of each race keeps its speed', () => {
    for (const race of ['halfling', 'dwarf', 'hobgoblin', 'goblin', 'merfolk', 'catfolk', 'aasimar', 'orc', 'tengu']) {
      const result = sheet(character(race));
      expect(result.stats.speed, race).toBe(coreCatalog.races.find((r) => r.id === race)!.speed);
    }
  });

  it('the only visible change is one extra feature line for halflings, hobgoblins and dwarves', () => {
    expect(ids(character('halfling'))).toContain('halfling-slow-speed');
    expect(ids(character('hobgoblin'))).toContain('hobgoblin-normal-speed');
    expect(ids(character('dwarf'))).toContain('dwarf-languages');
  });

  it('turning ARG off for a saved Fleet of Foot pick returns speed to 20', () => {
    const grant = grantOf('halfling');
    const picks = { [grant]: ['arg-halfling-fleet-of-foot'] };
    const disabled = sheet(character('halfling', picks, off('arg')));
    expect(disabled.stats.speed).toBe(20);
    const enabled = sheet(character('halfling', picks));
    expect(enabled.stats.speed).toBe(30);
  });

  it('turning ARG off for a Cave Crawler goblin removes the pick (ARG race source issue)', () => {
    const grant = grantOf('goblin');
    const picks = { [grant]: ['arg-goblin-cave-crawler'] };
    const disabled = sheet(character('goblin', picks, off('arg')));
    // The goblin race itself is an ARG source, so the race is unavailable and the pick has no effect.
    expect(ids(character('goblin', picks, off('arg')))).not.toContain('arg-goblin-cave-crawler');
    const enabled = sheet(character('goblin', picks));
    expect(enabled.stats.speed).toBe(20);
    expect(feature(enabled, 'arg-goblin-cave-crawler')).toBeDefined();
  });
});

describe('R11: loader rejections', () => {
  it('rejects base-speed on a feat', () => {
    const yaml = `kind: feats
entries:
  - id: test-base-speed-feat
    name: Test feat
    category: general
    prerequisites: []
    effects:
      - { kind: base-speed, value: 30 }
`;
    expect(() => loadCatalog({ ...files(), 'test-feats.yaml': yaml }))
      .toThrow(/base-speed belongs on a race feature or an alternate racial trait/);
  });

  it('rejects language-rules on an item', () => {
    const yaml = `kind: items
entries:
  - id: test-language-item
    name: Test item
    type: gear
    section: wondrous
    price: 100
    weight: 1
    effects:
      - { kind: language-rules, automatic: [common] }
`;
    expect(() => loadCatalog({ ...files(), 'test-items.yaml': yaml }))
      .toThrow(/language-rules belongs on a race feature or an alternate racial trait/);
  });

  it('rejects base-speed on a class feature', () => {
    const yaml = `kind: features
entries:
  - id: test-class-feature
    name: Test feature
    source: { kind: class, classId: fighter, level: 1 }
    summary: A test feature.
    effects:
      - { kind: base-speed, value: 30 }
`;
    expect(() => loadCatalog({ ...files(), 'test-features.yaml': yaml }))
      .toThrow(/base-speed belongs on a race feature or an alternate racial trait/);
  });

  it('rejects language-rules with an unknown language', () => {
    const yaml = `kind: features
entries:
  - id: test-bad-language
    name: Test feature
    source: { kind: race, raceId: dwarf }
    summary: A test feature.
    effects:
      - { kind: language-rules, automatic: [unknown-language] }
`;
    expect(() => loadCatalog({ ...files(), 'test-features.yaml': yaml }))
      .toThrow(/unknown-language/);
  });

  it('rejects a fixed-allowance languages grant without requiresOption', () => {
    const yaml = `kind: choice-grants
entries:
  - id: test-fixed-languages
    name: Test languages
    groupId: bonus-languages
    allowance: { kind: fixed, count: 1 }
    pool: { kind: languages }
    required: false
`;
    expect(() => loadCatalog({ ...files(), 'test-grants.yaml': yaml }))
      .toThrow(/language pools require an Intelligence or skill-ranks allowance/);
  });
});
