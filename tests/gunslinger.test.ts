import { expect, it } from 'vitest';
import { characterCatalog } from '../src/catalog/character-catalog';
import { coreCatalog } from '../src/catalog/core';
import { createCharacter, emptySession, evaluateCharacter, type CharacterChoices } from '../src/engine/character';
import { gunslingerView, resolveGunslinger, type GunslingerAction } from '../src/engine/gunslinger';
import { undoLast } from '../src/engine/inventory';
import { combatSummary, evaluateAdvancement } from '../src/engine/progression';
import { rest, startEncounter, startTurn } from '../src/engine/session';
import { inventoryOf, owned } from './helpers';

const advance = (classId: string, picks: Record<string, string[]> = {}) =>
  ({ classId, hitDieResult: 6, skillRanks: {}, picks, replacements: [] });

function character(classId: string, extra: Partial<CharacterChoices> = {}): CharacterChoices {
  return {
    ...createCharacter(), generation: { method: 'manual' }, creationStep: null,
    classId, raceId: 'human', favoredClassIds: [classId],
    baseScores: { str: 10, dex: 18, con: 12, int: 10, wis: 14, cha: 8 },
    picks: { 'human-adjustment': ['racial-con'], 'favored-benefit': ['favored-hp'] },
    ...extra,
  };
}

const evaluated = new WeakMap<CharacterChoices, ReturnType<typeof evaluateCharacter>>();
function sheet(choices: CharacterChoices) {
  const saved = evaluated.get(choices);
  if (saved) return saved;
  const result = evaluateCharacter(characterCatalog(coreCatalog, choices), choices);
  evaluated.set(choices, result);
  return result;
}

it('offers Gunslinger at creation and grants Gunsmithing at first class level', () => {
  const result = sheet(character('gunslinger'));
  expect(result.characterClass).toMatchObject({ id: 'gunslinger', hitDie: 10, skillRanks: 4 });
  expect(result.progression.ownedFeatIds.has('gunsmithing')).toBe(true);
  expect(result.choiceGroups.flatMap(({ slots }) => slots).find(({ id }) => id === 'gunslinger-starter:gunslinger:1')?.options.map(({ id }) => id))
    .toEqual(expect.arrayContaining(['gunslinger-starter-blunderbuss', 'gunslinger-starter-musket', 'gunslinger-starter-pistol']));
});

it('adds Dexterity damage and limits the broken misfire penalty only for the trained pistol', () => {
  const choices = character('gunslinger', {
    advancement: [advance('gunslinger'), advance('gunslinger'), advance('gunslinger'),
      advance('gunslinger', { 'gunslinger-training:gunslinger:5': ['gunslinger-training-pistol'] })],
    inventory: inventoryOf([
      owned('pistol', 'equipped', { grip: 'main', broken: true }),
      owned('musket', 'carried', { broken: true }),
    ]),
  });
  const result = combatSummary(characterCatalog(coreCatalog, choices), choices, sheet(choices).progression);
  expect(result.equipment.weapons.find(({ key }) => key === 'e0')).toMatchObject({
    damage: '1d8+2', firearm: { misfire: '1–3 (5 ft.)' },
  });
  expect(result.equipment.weapons.find(({ key }) => key === 'e1')?.firearm?.misfire).toBe('1–6 (5 ft.)');
});

it('keeps the first Extra Grit copy effective for an amateur and rejects a second copy', () => {
  const choices = character('fighter');
  choices.picks['level-one'] = ['amateur-gunslinger'];
  choices.picks['human-bonus'] = ['extra-grit'];
  choices.advancement = [advance('fighter'), advance('fighter', { 'level-feat:character:3': ['extra-grit'] })];
  const result = sheet(choices);
  expect(result.progression.ownedFeatIds.has('amateur-gunslinger')).toBe(true);
  expect(result.progression.state.purchasedFeats.filter(({ id }) => id === 'extra-grit')).toHaveLength(1);
  expect(result.progression.grit).toEqual({ points: 3, daily: 3, maximum: 4 });
});

it('retains an inactive rarity selection and restores it when the setting returns', () => {
  const choices = character('gunslinger', { house: { firearms: 'everywhere' } });
  choices.picks['gunslinger-starter:gunslinger:1'] = ['gunslinger-starter-musket'];
  choices.picks['gunslinger-training:gunslinger:1'] = ['gunslinger-training-pistol'];
  const everywhere = sheet(choices);
  expect(everywhere.progression.ownedFeatIds.has('gunsmithing')).toBe(false);
  expect(everywhere.progression.state.selected.has('gunslinger-training-pistol')).toBe(true);
  expect(everywhere.issues.some(({ field }) => field === 'choice:gunslinger-starter:gunslinger:1')).toBe(false);
  const emerging = sheet({ ...choices, house: {} });
  expect(emerging.progression.ownedFeatIds.has('gunsmithing')).toBe(true);
  expect(emerging.progression.state.selected.has('gunslinger-starter-musket')).toBe(true);
  expect(emerging.progression.state.selected.has('gunslinger-training-pistol')).toBe(false);
  expect(emerging.issues.some(({ field }) => field === 'choice:gunslinger-training:gunslinger:1')).toBe(false);
  expect(sheet({ ...choices, disabledSources: ['uc'] }).progression.grit).toBeUndefined();
  expect(sheet(choices).progression.state.selected.has('gunslinger-training-pistol')).toBe(true);
});

it('exchanges a valid Amateur feat when taking Gunslinger at character level 2', () => {
  const choices = character('fighter');
  choices.picks['level-one'] = ['amateur-gunslinger'];
  choices.picks['gunslinger-amateur:character:1:level-one'] = ['gunslinger-deed-quick-clear'];
  const fighter = sheet(choices);
  expect(fighter.progression.state.selected.has('gunslinger-amateur-deed-quick-clear')).toBe(true);
  expect(fighter.progression.grit).toEqual({ points: 1, maximum: 2, daily: 1 });
  const multiclass = sheet({ ...choices, advancement: [advance('gunslinger', {
    'gunslinger-amateur-exchange:gunslinger:1': ['gunslinger-exchange-extra-grit'],
  })] });
  expect(multiclass.progression.ownedFeatIds.has('gunsmithing')).toBe(true);
  expect(multiclass.progression.state.purchasedFeats.filter(({ id }) => id === 'extra-grit')).toHaveLength(1);
  expect(multiclass.progression.grit).toEqual({ points: 4, maximum: 4, daily: 4 });
});

it('lets Gunslingers buy Extra Grit again with a class bonus feat', () => {
  const choices = character('gunslinger', { advancement: [advance('gunslinger'), advance('gunslinger'), advance('gunslinger', {
    'gunslinger-bonus:gunslinger:4': ['extra-grit'],
  })] });
  choices.picks['level-one'] = ['extra-grit'];
  choices.picks['human-bonus'] = ['amateur-gunslinger'];
  const result = sheet(choices);
  expect(result.progression.ownedFeatIds.has('amateur-gunslinger')).toBe(false);
  expect(result.progression.grit).toEqual({ points: 6, maximum: 6, daily: 6 });
});

function grantFeat(id: string): NonNullable<CharacterChoices['homebrew']> {
  return [{ id: 'hb-deed-grant', name: 'Deed grant', updatedAt: '2026-11-30T10:00:00Z', entries: [
    { id: 'hb-deed-boon', kind: 'boon', name: 'Deed boon', description: '', effects: [{ kind: 'grant-feat', id }] },
  ] }];
}

it('opens a choice for granted Amateur Gunslinger and suspends it when Ultimate Combat is off', () => {
  const choices = character('fighter', { homebrew: grantFeat('amateur-gunslinger') });
  choices.picks['gunslinger-amateur:character:1:granted'] = ['gunslinger-deed-deadeye'];
  choices.picks['level-one'] = ['extra-grit'];
  expect(view(choices)?.deeds.map(({ id }) => id)).toEqual(['deadeye']);
  expect(view(choices)?.points).toBe(3);
  expect(view({ ...choices, disabledSources: ['uc'] })).toBeUndefined();
});

it('opens a granted Signature Deed choice at Gunslinger 11', () => {
  const choices = gunslinger(11, { homebrew: grantFeat('signature-deed') }, {
    11: { 'gunslinger-signature:character:11:granted': ['gunslinger-deed-quick-clear'] },
  });
  expect(applied(choices, { deedId: 'quick-clear', weaponKey: 'e0', mode: 'move', signature: true }).session?.grit)
    .toEqual({ points: 2, signatureUsed: true });
});

it('opens the Amateur choice when Fighter replaces a bonus feat', () => {
  const choices = character('fighter', { advancement: [advance('fighter', { 'fighter-bonus:fighter:2': ['dodge'] }), advance('fighter')] });
  const replacement = { grantId: 'fighter-replacement:fighter:4', previousId: 'dodge', optionId: 'amateur-gunslinger' };
  const grantId = 'gunslinger-amateur:character:4:replacement:fighter-bonus:fighter:2';
  const draft = { ...advance('fighter'), replacements: [replacement] };
  expect(evaluateAdvancement(catalogOf(choices), choices, sheet(choices), draft).groups.flatMap(({ slots }) => slots)
    .find(({ id }) => id === grantId)?.options).toHaveLength(3);
  const advanced = { ...choices, advancement: [...choices.advancement, { ...draft, picks: { [grantId]: ['gunslinger-deed-quick-clear'] } }] };
  expect(view(advanced)?.deeds.map(({ id }) => id)).toEqual(['quick-clear']);
});

function gunslinger(level: number, extra: Partial<CharacterChoices> = {}, featPicks: Record<number, Record<string, string[]>> = {}) {
  return character('gunslinger', {
    picks: { 'human-adjustment': ['racial-con'], 'favored-benefit': ['favored-hp'], 'gunslinger-starter:gunslinger:1': ['gunslinger-starter-pistol'] },
    advancement: Array.from({ length: level - 1 }, (_, index) => advance('gunslinger', featPicks[index + 2])),
    inventory: inventoryOf([owned('pistol', 'equipped', { grip: 'main', broken: true, breakCause: 'misfire' })], 1000),
    ...extra,
  });
}

const catalogOf = (choices: CharacterChoices) => characterCatalog(coreCatalog, choices);
const view = (choices: CharacterChoices) => gunslingerView(catalogOf(choices), choices, sheet(choices).progression);
const resolve = (choices: CharacterChoices, action: GunslingerAction) => resolveGunslinger(catalogOf(choices), choices, sheet(choices).progression, action,
  { id: 'table-action', key: 'table-item', at: '2026-11-30T10:00:00Z' });
const applied = (choices: CharacterChoices, action: GunslingerAction) => {
  const result = resolve(choices, action);
  if (!result.ok) throw new Error(result.message);
  return result.choices;
};

const unlocks = [
  [1, ['deadeye', 'gunslingers-dodge', 'quick-clear']], [3, ['gunslinger-initiative', 'pistol-whip', 'utility-shot']],
  [7, ['dead-shot', 'startling-shot', 'targeting']], [11, ['bleeding-wound', 'expert-loading', 'lightning-reload']],
  [15, ['evasive', 'menacing-shot', 'slingers-luck']], [19, ['cheat-death', 'deaths-shot', 'stunning-shot']],
] as const;

it.each(Array.from({ length: 20 }, (_, index) => index + 1))('unlocks deeds and full base attack at Gunslinger level %i', (level) => {
  const choices = gunslinger(level);
  const result = sheet(choices);
  expect(result.stats.bab).toBe(level);
  expect(gunslingerView(catalogOf(choices), choices, result.progression)?.deeds.map(({ id }) => id))
    .toEqual(unlocks.flatMap(([at, deeds]) => at <= level ? [...deeds] : []));
});

it('updates Nimble, initiative and Evasive with armor, flat-footed and grit', () => {
  const choices = gunslinger(15);
  const result = sheet(choices);
  expect(result.stats).toMatchObject({ initiative: 6, ac: 18, flatFootedAc: 18 });
  expect(result.defenses.map(({ label }) => label)).toContain('Improved Uncanny Dodge (Gunslinger 15)');
  const spent = { ...choices, session: { ...emptySession(), grit: { points: 0 }, effects: ['flat-footed'] } };
  expect(sheet(spent).stats).toMatchObject({ initiative: 4, ac: 10, flatFootedAc: 10 });
  const armored = { ...choices, inventory: inventoryOf([owned('chainmail')]) };
  expect(sheet(armored).progression.acParts).not.toContainEqual(expect.objectContaining({ source: 'Nimble' }));
}, 20_000);

it('distinguishes firearm Weapon Training from pistol Gun Training on a multiclass sheet', () => {
  const choices = character('fighter', {
    advancement: Array.from({ length: 9 }, (_, index) => index < 4
      ? advance('fighter', index === 3 ? { 'fighter-weapon-training:fighter:5': ['fighter-weapon-training-firearms'] } : {})
      : advance('gunslinger', index === 8 ? { 'gunslinger-training:gunslinger:5': ['gunslinger-training-pistol'] } : {})),
    inventory: inventoryOf([owned('pistol', 'equipped', { grip: 'main' }), owned('musket', 'carried')]),
  });
  const summary = combatSummary(catalogOf(choices), choices, sheet(choices).progression);
  expect(summary.equipment.weapons.find(({ key }) => key === 'e0')).toMatchObject({ damage: '1d8+5' });
  expect(summary.equipment.weapons.find(({ key }) => key === 'e1')).toMatchObject({ damage: '1d12+1' });
});

it('spends grit and clears only a wielded misfire, with legacy breaks retained', () => {
  const choices = gunslinger(1);
  const action = { deedId: 'quick-clear', weaponKey: 'e0', mode: 'move' } as const;
  const legacy = { ...choices, inventory: inventoryOf([owned('pistol', 'equipped', { grip: 'main', broken: true })]) };
  expect(resolve(legacy, action).ok).toBe(false);
  const standard = applied(choices, { ...action, mode: 'standard' });
  expect(standard.session?.grit?.points).toBe(2);
  const moved = applied(choices, action);
  expect(moved.session?.grit?.points).toBe(1);
  expect(moved.inventory!.entries[0]).not.toHaveProperty('breakCause');
  expect(moved.inventory!.entries[0]).not.toHaveProperty('broken');
  expect(choices.inventory!.entries[0].breakCause).toBe('misfire');
});

it('checks Deadeye range, applies its cumulative cost and respects both grit reductions', () => {
  const low = gunslinger(3);
  const deadeye = { deedId: 'deadeye', weaponKey: 'e0', increment: 3 } as const;
  expect(resolve(low, deadeye)).toMatchObject({ ok: true, message: 'Deadeye · touch AC, −4 to hit' });
  for (const increment of [1, 2.5, 6]) expect(resolve(low, { ...deadeye, increment }).ok).toBe(false);
  const choices = gunslinger(20, { trackTurns: false }, {
    11: { 'level-feat:character:11': ['signature-deed'], 'gunslinger-signature:character:11:level-feat:character:11': ['gunslinger-deed-deadeye'] },
    20: { 'gunslinger-true-grit:gunslinger:20': ['gunslinger-deed-deadeye', 'gunslinger-deed-quick-clear'] },
  });
  expect(applied(choices, deadeye).session?.grit?.points).toBe(1);
  const discounted = applied(choices, { ...deadeye, signature: true });
  expect(discounted.session?.grit).toEqual({ points: 2, signatureUsed: true });
  expect(resolve(discounted, { ...deadeye, signature: true }).ok).toBe(false);
  expect(applied(discounted, { deedId: 'new-round' }).session?.grit).toEqual({ points: 2 });
  const spent = { ...choices, session: { ...emptySession(), grit: { points: 0 } } };
  expect(resolve(spent, { deedId: 'quick-clear', weaponKey: 'e0', mode: 'standard' }).ok).toBe(true);
  expect(resolve(spent, { deedId: 'quick-clear', weaponKey: 'e0', mode: 'move' }).ok).toBe(false);
}, 25_000);

it('regains only confirmed eligible grit and rests or suspends the existing balance', () => {
  const choices = gunslinger(4, { session: { ...emptySession(), grit: { points: 0 } } });
  expect(resolve(choices, { deedId: 'recover', event: 'critical', eligible: false }).ok).toBe(false);
  expect(resolve(choices, { deedId: 'recover', event: 'critical', eligible: true, deathsShot: true }).ok).toBe(false);
  const recovered = applied(choices, { deedId: 'recover', event: 'killing-blow', eligible: true });
  expect(view(recovered)?.points).toBe(1);
  const full = rest(catalogOf(recovered), recovered, 0);
  expect(view(full)?.points).toBe(2);
  expect(resolve(full, { deedId: 'recover', event: 'critical', eligible: true }).ok).toBe(false);
  const disabled = { ...recovered, disabledSources: ['uc'] };
  expect(view(disabled)).toBeUndefined();
  expect(rest(catalogOf(disabled), disabled, 0).session?.grit).toEqual({ points: 1 });
  expect(view({ ...disabled, disabledSources: [] })?.points).toBe(1);
  expect(view({ ...recovered, baseScores: { ...recovered.baseScores, wis: 18 } })?.points).toBe(1);
  expect(view({ ...choices, session: { ...emptySession(), grit: { points: 999 } } })?.points).toBe(2);
}, 20_000);

it('counts down No Name with tracked turns and resets Signature Deed on each new round', () => {
  const choices = gunslinger(11, {}, { 9: { 'level-feat:character:9': ['no-name'] },
    11: { 'level-feat:character:11': ['signature-deed'], 'gunslinger-signature:character:11:level-feat:character:11': ['gunslinger-deed-quick-clear'] } });
  choices.advancement[1].skillRanks.bluff = 3;
  choices.advancement[2].skillRanks.bluff = 1;
  choices.advancement[8].skillRanks.disguise = 1;
  const started = applied(choices, { deedId: 'no-name' });
  expect(started.session?.grit?.noNameRounds).toBe(1100);
  expect(sheet(started).skills.find(({ id }) => id === 'disguise')!.total! - sheet(choices).skills.find(({ id }) => id === 'disguise')!.total!).toBe(10);
  const encounter = { ...started, session: startEncounter({ ...started.session!, grit: { ...started.session!.grit!, signatureUsed: true } }) };
  expect(encounter.session.grit?.signatureUsed).toBeUndefined();
  const first = startTurn(catalogOf(encounter), encounter, { features: [] }).choices;
  expect(first.session?.grit?.noNameRounds).toBe(1099);
  const signed = applied(first, { deedId: 'quick-clear', weaponKey: 'e0', mode: 'move', signature: true });
  expect(signed.session?.grit?.signatureUsed).toBe(true);
  const second = startTurn(catalogOf(signed), signed, { features: [] }).choices;
  expect(second.session?.grit).toEqual({ points: 1, noNameRounds: 1098 });
  expect(applied(second, { deedId: 'no-name-time', rounds: 98 }).session?.grit?.noNameRounds).toBe(1000);
  expect(applied(second, { deedId: 'no-name-time', rounds: 'end' }).session?.grit?.noNameRounds).toBeUndefined();
  expect(rest(catalogOf(second), second, 0).session?.grit).toBeUndefined();
}, 15_000);

it('puts character-side changes in the same resolved state as the spend', () => {
  const choices = gunslinger(19, {}, { 3: { 'level-feat:character:3': ['mobility'] }, 5: { 'level-feat:character:5': ['leaping-shot-deed'] } });
  choices.picks['level-one'] = ['dodge'];
  const hp = sheet(choices).stats.hp!;
  const leaped = applied(choices, { deedId: 'leaping-shot' });
  expect(leaped.session).toMatchObject({ effects: ['prone'], grit: { points: 1 } });
  const mortallyWounded = { ...choices, session: { ...emptySession(), damage: hp + 4, nonlethal: 3, temp: 2 } };
  expect(applied(mortallyWounded, { deedId: 'cheat-death' }).session).toMatchObject({ damage: hp - 1, nonlethal: 3, temp: 2, grit: { points: 0 } });
  const bleeding = { ...choices, session: { ...emptySession(), effects: ['bleed'], rounds: { bleed: 4 }, amounts: { bleed: 3 }, ongoing: [{ id: 'bite', label: 'Bite bleed', amount: '1d6' }] } };
  const stopped = applied(bleeding, { deedId: 'utility-shot', bleedId: 'ongoing:bite' });
  expect(stopped.session).toMatchObject({ effects: ['bleed'], ongoing: [], grit: { points: 2 } });
  expect(applied(stopped, { deedId: 'utility-shot', bleedId: 'bleed' }).session).toMatchObject({ effects: [], rounds: {}, amounts: {} });
}, 15_000);

it('resolves Secret Stash as a single deed, charging the enabled load price and refusing partial Undo', () => {
  const choices = gunslinger(1, { house: { firearms: 'commonplace', freeAmmo: true }, trackTurns: false });
  choices.skillRanks['sleight-of-hand'] = 1;
  choices.picks['level-one'] = ['secret-stash-deed'];
  const action = { deedId: 'secret-stash', ammoId: 'firearm-bullet' } as const;
  expect(resolve(choices, action).ok).toBe(false);
  const stored = applied(choices, { ...action, inCombat: true });
  expect(stored.session?.grit).toEqual({ points: 1 });
  expect(stored.inventory?.coins).toBe(1000);
  expect(stored.inventory?.entries.slice(1).map(({ itemId, quantity }) => [itemId, quantity])).toEqual([['firearm-bullet', 1], ['black-powder', 1]]);
  expect(stored.inventory?.log.every(({ tableEffect }) => tableEffect)).toBe(true);
  expect(undoLast(stored.inventory!, catalogOf(stored)).ok).toBe(false);
  expect(choices.inventory?.entries).toHaveLength(1);
  const special = { ...action, ammoId: 'flare-cartridge', inCombat: true };
  expect(applied(choices, special).inventory?.coins).toBe(750);
  const poor = { ...choices, inventory: { ...choices.inventory!, coins: 200 } };
  expect(resolve(poor, special).ok).toBe(false);
  expect(poor.inventory.log).toEqual([]);
  expect(applied({ ...poor, inventory: { ...poor.inventory, allowDebt: true } }, special).inventory?.coins).toBe(-50);
});
