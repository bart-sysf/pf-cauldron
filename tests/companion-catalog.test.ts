import { expect, it } from 'vitest';
import { characterCatalog } from '../src/catalog/character-catalog';
import { coreCatalog } from '../src/catalog/core';
import { createCharacter, evaluateCharacter, type AdvancementEntry, type CharacterChoices } from '../src/engine/character';
import { evaluateCompanion } from '../src/engine/companion';
import { createCharacterStorage } from '../src/storage/character-storage';

// id, owning pack, type, size, natural armor, from the companion ledger (features/cauldron-companion-catalog/companion-ledger.md).
const ledger: [string, string, string, string, number][] = [
  ['anglerfish', 'uw', 'animal', 'small', 1],
  ['archaeopteryx', 'uw', 'animal', 'small', 1],
  ['armorfish', 'uw', 'animal', 'small', 6],
  ['bustard', 'uw', 'animal', 'medium', 2],
  ['capybara', 'uw', 'animal', 'medium', 1],
  ['cattle', 'uw', 'animal', 'medium', 2],
  ['chimpanzee', 'uw', 'animal', 'small', 1],
  ['eohippus', 'uw', 'animal', 'small', 2],
  ['falcon', 'uw', 'animal', 'small', 1],
  ['giant-frilled-lizard', 'uw', 'animal', 'medium', 4],
  ['grizzly-bear', 'uw', 'animal', 'medium', 1],
  ['hammerhead-shark', 'uw', 'animal', 'medium', 3],
  ['llama', 'uw', 'animal', 'small', 1],
  ['marsupial-devil', 'uw', 'animal', 'small', 1],
  ['marsupial-lion', 'uw', 'animal', 'medium', 1],
  ['giant-mole', 'uw', 'animal', 'small', 1],
  ['moose', 'uw', 'animal', 'medium', 2],
  ['ornithomimosaur', 'uw', 'animal', 'medium', 1],
  ['giant-owl', 'uw', 'animal', 'medium', 2],
  ['panda', 'uw', 'animal', 'small', 2],
  ['giant-porcupine', 'uw', 'animal', 'small', 1],
  ['prionosuchus', 'uw', 'animal', 'medium', 2],
  ['reef-snake', 'uw', 'animal', 'medium', 2],
  ['reindeer', 'uw', 'animal', 'medium', 2],
  ['saber-toothed-cat', 'uw', 'animal', 'medium', 1],
  ['giant-salamander', 'uw', 'animal', 'medium', 3],
  ['giant-skunk', 'uw', 'animal', 'medium', 1],
  ['spitting-cobra', 'uw', 'animal', 'small', 2],
  ['giant-squid', 'uw', 'animal', 'medium', 1],
  ['wolfdog', 'uw', 'animal', 'medium', 2],
  ['yak', 'uw', 'animal', 'large', 4],
  ['zebra', 'uw', 'animal', 'large', 2],
  ['giant-assassin-bug', 'uw', 'vermin', 'small', 2],
  ['giant-caterpillar', 'uw', 'vermin', 'small', 2],
  ['giant-cockroach', 'uw', 'vermin', 'small', 1],
  ['giant-dragonfly', 'uw', 'vermin', 'small', 2],
  ['eurypterid', 'uw', 'vermin', 'medium', 2],
  ['giant-locust', 'uw', 'vermin', 'small', 3],
  ['giant-mantis-shrimp', 'uw', 'vermin', 'small', 3],
  ['giant-mosquito', 'uw', 'vermin', 'small', 1],
  ['giant-solifugid', 'uw', 'vermin', 'small', 1],
  ['web-tyrant-spider', 'uw', 'vermin', 'small', 1],
  ['giant-termite', 'uw', 'vermin', 'small', 2],
  ['giant-whiptail-centipede', 'uw', 'vermin', 'medium', 3],
  ['corpse-eater-fungus', 'uw', 'plant', 'small', 2],
  ['creeping-puffball', 'uw', 'plant', 'small', 1],
  ['gulper-plant', 'uw', 'plant', 'medium', 1],
  ['hunting-cactus', 'uw', 'plant', 'medium', 3],
  ['rash-creeper', 'uw', 'plant', 'small', 1],
  ['slithering-sundew', 'uw', 'plant', 'medium', 1],
  ['snapping-flytrap', 'uw', 'plant', 'medium', 2],
  ['sniper-cactus', 'uw', 'plant', 'small', 2],
  ['giant-ant', 'um', 'vermin', 'small', 2],
  ['giant-beetle', 'um', 'vermin', 'small', 6],
  ['giant-centipede', 'um', 'vermin', 'small', 2],
  ['giant-crab', 'um', 'vermin', 'small', 5],
  ['giant-leech', 'um', 'vermin', 'small', 0],
  ['giant-mantis', 'um', 'vermin', 'medium', 3],
  ['giant-scorpion', 'um', 'vermin', 'medium', 1],
  ['giant-slug', 'um', 'vermin', 'medium', 4],
  ['giant-spider', 'um', 'vermin', 'small', 0],
  ['giant-wasp', 'um', 'vermin', 'medium', 2],
  ['arctic-fox', 'uw', 'familiar', 'tiny', 0],
  ['arctic-hare', 'uw', 'familiar', 'tiny', 0],
  ['arctic-tern', 'uw', 'familiar', 'tiny', 0],
  ['armadillo', 'uw', 'familiar', 'tiny', 2],
  ['butterfly', 'uw', 'familiar', 'diminutive', 0],
  ['moth', 'uw', 'familiar', 'diminutive', 0],
  ['margay-cat', 'uw', 'familiar', 'tiny', 0],
  ['chicken', 'uw', 'familiar', 'tiny', 0],
  ['cockroach', 'uw', 'familiar', 'diminutive', 0],
  ['creeper-ivy', 'uw', 'familiar', 'tiny', 1],
  ['dodo', 'uw', 'familiar', 'small', 0],
  ['popoto-dolphin', 'uw', 'familiar', 'small', 1],
  ['dwarf-caiman', 'uw', 'familiar', 'small', 3],
  ['dweomer-cap', 'uw', 'familiar', 'tiny', 0],
  ['ermine', 'uw', 'familiar', 'tiny', 1],
  ['fire-salamander', 'uw', 'familiar', 'diminutive', 0],
  ['flowering-lattice', 'uw', 'familiar', 'diminutive', 0],
  ['horned-lizard', 'uw', 'familiar', 'diminutive', 1],
  ['ioun-wyrd', 'uw', 'familiar', 'tiny', 0],
  ['giant-isopod', 'uw', 'familiar', 'tiny', 3],
  ['jerboa', 'uw', 'familiar', 'diminutive', 0],
  ['kakapo', 'uw', 'familiar', 'tiny', 0],
  ['koala', 'uw', 'familiar', 'small', 0],
  ['lamprey', 'uw', 'familiar', 'tiny', 1],
  ['lemming', 'uw', 'familiar', 'diminutive', 0],
  ['leopard-slug', 'uw', 'familiar', 'diminutive', 0],
  ['marine-iguana', 'uw', 'familiar', 'small', 3],
  ['meerkat', 'uw', 'familiar', 'tiny', 0],
  ['mole', 'uw', 'familiar', 'diminutive', 0],
  ['mongoose', 'uw', 'familiar', 'tiny', 1],
  ['osprey', 'uw', 'familiar', 'tiny', 0],
  ['parrot', 'uw', 'familiar', 'tiny', 0],
  ['peafowl', 'uw', 'familiar', 'small', 0],
  ['penguin', 'uw', 'familiar', 'small', 1],
  ['petrifern', 'uw', 'familiar', 'diminutive', 2],
  ['platypus', 'uw', 'familiar', 'tiny', 0],
  ['ptarmigan', 'uw', 'familiar', 'tiny', 0],
  ['pufferfish', 'uw', 'familiar', 'tiny', 0],
  ['puffin', 'uw', 'familiar', 'diminutive', 0],
  ['rabbit', 'uw', 'familiar', 'tiny', 0],
  ['ravenous-tumbleweed', 'uw', 'familiar', 'tiny', 1],
  ['razor-fern', 'uw', 'familiar', 'tiny', 0],
  ['rhamphorhynchus', 'uw', 'familiar', 'tiny', 0],
  ['sawleg-locust', 'uw', 'familiar', 'tiny', 1],
  ['sea-krait', 'uw', 'familiar', 'tiny', 1],
  ['seal', 'uw', 'familiar', 'small', 1],
  ['shimmerwing-dragonfly', 'uw', 'familiar', 'tiny', 0],
  ['skunk', 'uw', 'familiar', 'tiny', 0],
  ['snail-kite', 'uw', 'familiar', 'tiny', 0],
  ['spiny-starfish', 'uw', 'familiar', 'tiny', 2],
  ['squirrel', 'uw', 'familiar', 'diminutive', 0],
  ['suture-vine', 'uw', 'familiar', 'tiny', 0],
  ['tarsier', 'uw', 'familiar', 'diminutive', 0],
  ['toucan', 'uw', 'familiar', 'tiny', 0],
  ['vampire-squid', 'uw', 'familiar', 'tiny', 0],
  ['wallaby', 'uw', 'familiar', 'small', 0],
  ['giant-tardigrade', 'uw', 'familiar', 'diminutive', 1],
  ['donkey-rat', 'um', 'familiar', 'small', 0],
  ['goat', 'um', 'familiar', 'small', 1],
  ['hedgehog', 'um', 'familiar', 'diminutive', 1],
  ['pig', 'um', 'familiar', 'small', 1],
  ['thrush', 'um', 'familiar', 'diminutive', 0],
  ['turtle', 'um', 'familiar', 'tiny', 6],
];

type PicksByLevel = Record<number, Record<string, string[]>>;
type Taken = [classId: string, picks?: Record<string, string[]>];
const scores = { str: 14, dex: 12, con: 14, int: 10, wis: 14, cha: 10 };

/** Levels in order; the first entry is the starting class with its level 1 picks. */
function character(taken: Taken[], changes: Partial<CharacterChoices> = {}): CharacterChoices {
  const [[classId, first = {}], ...rest] = taken;
  return {
    ...createCharacter(), generation: { method: 'manual' }, creationStep: null, raceId: 'human', classId, favoredClassIds: [classId],
    baseScores: scores, picks: first, disabledSources: [],
    advancement: rest.map(([next, picks = {}]): AdvancementEntry => ({ classId: next, hitDieResult: 1, skillRanks: {}, picks, replacements: [] })),
    ...changes,
  };
}
/** One class to `level`, with picks by class level. */
const single = (classId: string, level: number, picks: PicksByLevel = {}, changes: Partial<CharacterChoices> = {}) =>
  character(Array.from({ length: level }, (_, index): Taken => [classId, picks[index + 1] ?? {}]), changes);
const evaluate = (choices: CharacterChoices) => {
  const catalog = characterCatalog(coreCatalog, choices);
  const result = evaluateCharacter(catalog, choices);
  return { result, companion: evaluateCompanion(catalog, choices, result) };
};
const attacks = (view: { attacks: { text: string }[] } | null) => view?.attacks.map(({ text }) => text);
const score = (view: ReturnType<typeof evaluateCompanion>, id: 'str' | 'dex' | 'con') => view?.abilities[id].score;

const erastil = { deityId: 'erastil', alignment: 'Lawful Neutral' } as const;
const clericAnimal = { 'cleric-domain:cleric:1': ['cleric-domain-animal', 'cleric-domain-plant'] };
const cleric = (level: number, animal = 'wolfdog', extra: PicksByLevel = {}) =>
  single('cleric', level, { 1: clericAnimal, 4: animal ? { 'cleric-companion:cleric:4': [`cleric-companion-${animal}`] } : {}, ...extra }, erastil);
const inquisitor = (level: number) => single('inquisitor', level, {
  1: { 'inquisitor-domain:inquisitor:1': ['inquisitor-domain-animal'] },
  4: { 'inquisitor-companion:inquisitor:4': ['inquisitor-companion-wolfdog'] },
}, { deityId: 'erastil', alignment: 'Lawful Good' });
const druid = (level: number, animal = 'wolfdog', companion?: CharacterChoices['companion'], extra: PicksByLevel = {}) => single('druid', level, {
  1: { 'druid-bond:druid:1': ['druid-bond-companion'], 'druid-companion:druid:1': [`druid-companion-${animal}`] }, ...extra,
}, { alignment: 'Neutral', ...(companion ? { companion } : {}) });
const wizard = (level: number, familiar: string, extra: Taken[] = []) => character([
  ['wizard', { 'wizard-bond:wizard:1': ['wizard-bond-familiar'], 'wizard-familiar:wizard:1': [`wizard-familiar-${familiar}`] }],
  ...Array.from({ length: level - 1 }, (): Taken => ['wizard']), ...extra,
]);
const optionsOf = (grantId: string) => coreCatalog.choiceOptions.filter((option) => option.grantId === grantId);

it('loads the companion catalog records', () => {
  expect(ledger).toHaveLength(125);
  for (const [id, pack, type, size, naturalArmor] of ledger) {
    const entry = coreCatalog.companions.find((candidate) => candidate.id === id);
    expect(entry, id).toMatchObject({ id, type, size, naturalArmor });
    expect(coreCatalog.sourceIdByKind.companions[id], id).toBe(pack);
    expect(entry!.speed, id).toBeDefined();
    expect(entry!.abilities, id).toBeDefined();
    expect(Array.isArray(entry!.attacks) && Array.isArray(entry!.special), id).toBe(true);
  }
});

it('links every companion option to a record and leaves vermin and plants without options', () => {
  const counts = Object.fromEntries(['druid-companion', 'ranger-companion', 'cleric-companion', 'inquisitor-companion', 'druid-domain-companion',
    'wizard-familiar', 'sorcerer-familiar', 'magus-familiar', 'witch-familiar'].map((grant) => [grant, optionsOf(grant).length]));
  expect(counts).toEqual({
    'druid-companion': 49, 'ranger-companion': 44, 'cleric-companion': 49, 'inquisitor-companion': 49, 'druid-domain-companion': 49,
    'wizard-familiar': 80, 'sorcerer-familiar': 80, 'magus-familiar': 80, 'witch-familiar': 80,
  });
  for (const entry of coreCatalog.companions) {
    if (entry.type === 'vermin' || entry.type === 'plant') expect(entry.optionIds, entry.id).toEqual([]);
    else expect(entry.optionIds.length, entry.id).toBeGreaterThan(0);
  }
  const linked = new Set(coreCatalog.companions.flatMap(({ optionIds }) => optionIds));
  for (const grant of Object.keys(counts)) for (const option of optionsOf(grant)) expect(linked.has(option.id), option.id).toBe(true);
  expect(optionsOf('ranger-companion').some(({ id }) => id === 'ranger-companion-wolfdog')).toBe(true);
  expect(optionsOf('druid-companion').some(({ id }) => id === 'druid-companion-dire-rat')).toBe(false);
});

it('gives an Animal domain cleric a companion at cleric level minus 3', () => {
  const { result, companion } = evaluate(cleric(4));
  expect(coreCatalog.choiceGrants.find(({ id }) => id === 'cleric-companion')?.name).toBe('Cleric animal companion');
  expect(result.issues.map(({ message }) => message).filter((message) => message.includes('animal companion'))).toEqual([]);
  expect(evaluate(cleric(4, '')).result.issues.map(({ message }) => message)).toContain('Level 4: Choose 1 for Cleric animal companion.');
  expect(companion).toMatchObject({ entryId: 'wolfdog', kind: 'animal', level: 1, levelParts: ['Cleric 4'], hd: 2, bab: 1, ac: 14 });
  expect(attacks(companion)).toEqual(['Bite +3 (1d6+3)']);
});

it('gives Animal domain inquisitors and druids their companion three levels lower', () => {
  expect(evaluate(inquisitor(6)).companion).toMatchObject({ level: 3, levelParts: ['Inquisitor 6'] });
  const domainDruid = single('druid', 5, {
    1: { 'druid-bond:druid:1': ['druid-bond-animal'] }, 4: { 'druid-domain-companion:druid:4': ['druid-domain-companion-wolfdog'] },
  }, { alignment: 'Neutral' });
  const { result, companion } = evaluate(domainDruid);
  expect(coreCatalog.choiceGrants.find(({ id }) => id === 'druid-domain-companion')?.name).toBe('Animal domain companion');
  expect(result.issues.map(({ message }) => message).filter((message) => message.includes('companion'))).toEqual([]);
  expect(companion).toMatchObject({ level: 2, levelParts: ['Druid 5'] });
});

it('stacks a druid nature bond with the cleric Animal domain into one companion', () => {
  const choices = character([
    ['druid', { 'druid-bond:druid:1': ['druid-bond-companion'], 'druid-companion:druid:1': ['druid-companion-wolfdog'] }],
    ['druid'], ['druid'], ['druid'], ['cleric', clericAnimal], ['cleric'], ['cleric'], ['cleric'],
  ], erastil);
  const { result, companion } = evaluate(choices);
  expect(companion).toMatchObject({ entryId: 'wolfdog', level: 5, levelParts: ['Druid 4', 'Cleric 4'] });
  expect(result.issues.map(({ message }) => message).filter((message) => message.includes('companion'))).toEqual([]);
});

it('shows the Animal domain companion power for inquisitors from level 4', () => {
  const power = (level: number) => evaluateCharacter(coreCatalog, inquisitor(level)).features.find(({ id }) => id === 'domain-animal-animal-companion');
  expect(power(3)).toBeUndefined();
  expect(power(4)?.values).toEqual([{ label: 'Effective druid level', text: '1' }]);
});

it('applies the new familiars’ master benefits', () => {
  const sheet = (familiar: string) => evaluateCharacter(coreCatalog, wizard(1, familiar));
  const cat = sheet('cat');
  const skill = (result: ReturnType<typeof sheet>, id: string) => result.skills.find((entry) => entry.id === id)!.total ?? 0;
  expect(sheet('arctic-hare').stats.initiative! - cat.stats.initiative!).toBe(4);
  expect(skill(sheet('squirrel'), 'escape-artist') - skill(cat, 'escape-artist')).toBe(3);
  const butterfly = sheet('butterfly');
  const performs = coreCatalog.skills.filter(({ id }) => id.startsWith('perform-'));
  expect(performs).toHaveLength(9);
  for (const { id } of performs) expect(skill(butterfly, id) - skill(cat, id), id).toBe(3);
  expect(sheet('turtle').stats.ac! - cat.stats.ac!).toBe(1);
  expect(sheet('mole').conditionals).toContainEqual(expect.objectContaining({ target: 'skill:perception', value: 3, vs: 'smell, taste and touch' }));
  expect(sheet('dweomer-cap').conditionals).toContainEqual(expect.objectContaining({ target: 'skill:spellcraft', value: 3, vs: 'to identify magic items' }));
  for (const id of ['wizard-familiar-ravenous-tumbleweed', 'wizard-familiar-spiny-starfish']) {
    const option = coreCatalog.choiceOptions.find((candidate) => candidate.id === id);
    expect(option?.effects, id).toEqual([]);
    expect(option?.note, id).toBeTruthy();
  }
  expect(coreCatalog.choiceOptions.find(({ id }) => id === 'magus-familiar-octopus')).toBeDefined();
});

it('shows the new familiars’ stat blocks, with copies named for themselves', () => {
  const hare = evaluate(wizard(1, 'arctic-hare')).companion!;
  expect(hare).toMatchObject({ kind: 'familiar', species: 'Arctic hare', speed: { land: 50 } });
  expect(hare.special).toContain('+4 Stealth in snow');
  const toucan = evaluate(wizard(1, 'toucan')).companion!;
  const raven = evaluate(wizard(1, 'raven')).companion!;
  expect(toucan.species).toBe('Toucan');
  expect(toucan.special).toContain("Can't speak");
  expect(toucan.special.some((entry) => entry.startsWith('Speaks'))).toBe(false);
  expect(toucan.abilities).toEqual(raven.abilities);
  expect(attacks(toucan)).toEqual(attacks(raven));
  expect(evaluate(wizard(1, 'mole')).companion?.attacks.map(({ text }) => text)).toEqual(['2 claws +4 (1)']);
});

it('raises the companion level with Boon Companion up to the character level', () => {
  const boon = { 'level-feat:character:3': ['boon-companion'] };
  const feat = coreCatalog.feats.find(({ id }) => id === 'boon-companion');
  expect(feat).toMatchObject({ repeatable: true, prerequisites: [{ kind: 'any-of', label: 'Animal companion or familiar class feature' }] });
  expect(coreCatalog.sourceIdByKind.feats['boon-companion']).toBe('uw');
  expect(evaluate(cleric(5)).companion?.level).toBe(2);
  expect(evaluate(cleric(5, 'wolfdog', { 3: boon })).companion).toMatchObject({
    level: 5, levelParts: ['Cleric 5', 'Boon Companion +3 (capped at character level)'],
  });
  expect(evaluate(druid(3, 'wolf', undefined, { 3: boon })).companion).toMatchObject({
    level: 3, levelParts: ['Druid 3', 'Boon Companion +0 (capped at character level)'],
  });
  const fighters = (picks: Record<string, string[]> = {}): Taken[] => [['fighter'], ['fighter'], ['fighter'], ['fighter', picks]];
  expect(evaluate(wizard(5, 'cat', fighters())).companion).toMatchObject({ level: 5, hd: 5 });
  expect(evaluate(wizard(5, 'cat', fighters({ 'level-feat:character:9': ['boon-companion'] }))).companion).toMatchObject({
    kind: 'familiar', level: 9, hd: 9, levelParts: ['Wizard 5', 'Boon Companion +4'],
  });
});

it('trades the 4th-level advancement for +2 Dex and +2 Con', () => {
  const normal = evaluate(druid(4)).companion!;
  expect([score(normal, 'str'), score(normal, 'dex'), score(normal, 'con')]).toEqual([18, 16, 15]);
  expect(attacks(normal)).toEqual(['Bite +7 (1d6+6 plus 1d4 bleed)']);
  expect(normal).toMatchObject({ advancementLevel: 4, dexCon: false });
  const traded = evaluate(druid(4, 'wolfdog', { dexCon: true })).companion!;
  expect([score(traded, 'str'), score(traded, 'dex'), score(traded, 'con')]).toEqual([16, 18, 15]);
  expect(attacks(traded)).toEqual(['Bite +6 (1d6+4)']);
  expect(traded.dexCon).toBe(true);
  const early = evaluate(druid(3, 'wolfdog', { dexCon: true })).companion!;
  expect([score(early, 'str'), score(early, 'dex'), score(early, 'con')]).toEqual([16, 16, 13]);
  const familiar = evaluate({ ...wizard(5, 'cat'), companion: { dexCon: true } }).companion!;
  expect(familiar.advancementLevel).toBeUndefined();
  expect(familiar.abilities.dex.score).toBe(15);
});

it('applies the advancement speed of the giant mole', () => {
  expect(evaluate(druid(3, 'giant-mole')).companion?.speed).toEqual({ land: 20, burrow: 10 });
  expect(evaluate(druid(4, 'giant-mole')).companion?.speed).toEqual({ land: 20, burrow: 20 });
  expect(evaluate(druid(4, 'giant-mole', { dexCon: true })).companion?.speed).toEqual({ land: 20, burrow: 10 });
});

it('stores the Dex and Con choice', () => {
  const storage = createCharacterStorage({ rulesetVersion: 'pf1e:advancement:1', sourceVersions: { core: '2.0.0', uw: '1.0.0' } });
  const choices = druid(4, 'wolfdog', { dexCon: true });
  const record = storage.exportRecord('druid', choices);
  const wrapper = { format: 'cauldron-character', formatVersion: 1, record };
  expect(storage.readImport(JSON.stringify(wrapper))).toMatchObject({ ok: true, choices: { companion: { dexCon: true } } });
  const invalid = { ...record, choices: { ...record.choices, companion: { dexCon: false } } };
  expect(storage.readImport(JSON.stringify({ ...wrapper, record: invalid }))).toMatchObject({ ok: false });
});

it('removes the UW companions when UW is turned off', () => {
  const off = characterCatalog(coreCatalog, { disabledSources: ['uw'] });
  const ids = off.choiceOptions.filter(({ grantId }) => grantId === 'druid-companion').map(({ id }) => id);
  expect(ids).toHaveLength(17);
  expect(ids).not.toContain('druid-companion-wolfdog');
  expect(off.choiceOptions.filter(({ grantId }) => grantId === 'wizard-familiar')).toHaveLength(17 + 6);
  const choices = { ...druid(4), disabledSources: ['uw'] };
  const { result } = evaluate(choices);
  expect(result.issues.map(({ message }) => message)).toContainEqual(expect.stringMatching(/Wolfdog comes from .*turned off/));
});
