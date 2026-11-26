import { coreCatalog } from '../src/catalog/core';
import {
  createCharacter, emptySession, evaluateCharacter, type AdvancementEntry, type CharacterChoices, type Inventory, type InventoryEntry,
} from '../src/engine/character';

type Spec = Omit<InventoryEntry, 'key'>;
export function inventory(entries: Spec[], coins = 0): Inventory {
  return { coins, log: [], entries: entries.map((entry, index) => ({ key: `e${index}`, ...entry })) };
}
export const worn = (itemId: string, grip?: InventoryEntry['grip']): Spec =>
  ({ itemId, quantity: 1, location: 'equipped', size: 'medium', ...(grip ? { grip } : {}) });
export const carried = (itemId: string, quantity = 1): Spec => ({ itemId, quantity, location: 'carried', size: 'medium' });

const base = (changes: Partial<CharacterChoices>): CharacterChoices => ({
  ...createCharacter(), generation: { method: 'manual' }, creationStep: null, ...changes,
});
export const entry = (classId: string, picks: Record<string, string[]> = {}, skillRanks: Record<string, number> = {}): AdvancementEntry =>
  ({ classId, hitDieResult: 4, skillRanks, picks, replacements: [] });

/** Human barbarian 3: Str 16 (racial +2), Dex 14, Con 14. Chain shirt, greatsword in two hands, longbow, javelin and 38 arrows carried. */
export function barbarian(changes: Partial<CharacterChoices> = {}): CharacterChoices {
  return base({
    raceId: 'human', classId: 'barbarian', favoredClassIds: ['barbarian'],
    baseScores: { str: 14, dex: 14, con: 14, int: 10, wis: 12, cha: 8 },
    picks: { 'human-adjustment': ['racial-str'], 'level-one': ['power-attack'], 'human-bonus': ['dodge'] },
    advancement: [entry('barbarian'), entry('barbarian', { 'level-feat:character:3': ['improved-initiative'] })],
    inventory: inventory([
      worn('chain-shirt'), worn('greatsword', 'two-handed'), carried('longbow'), carried('javelin'), carried('arrows', 38),
    ]),
    ...changes,
  });
}

/** Human rogue 3: Dex 17 (racial +2), Acrobatics 3 ranks. Leather armor, short sword main and dagger off hand, shortbow and 20 arrows carried. */
export function rogue(changes: Partial<CharacterChoices> = {}): CharacterChoices {
  return base({
    raceId: 'human', classId: 'rogue', favoredClassIds: ['rogue'],
    baseScores: { str: 12, dex: 15, con: 12, int: 14, wis: 10, cha: 10 },
    picks: { 'human-adjustment': ['racial-dex'], 'level-one': ['weapon-finesse'], 'human-bonus': ['two-weapon-fighting'] },
    skillRanks: { acrobatics: 1 },
    advancement: [entry('rogue', {}, { acrobatics: 1 }), entry('rogue', { 'level-feat:character:3': ['dodge'] }, { acrobatics: 1 })],
    inventory: inventory([
      worn('leather'), worn('short-sword', 'main'), worn('dagger', 'off'), carried('shortbow'), carried('arrows', 20),
    ]),
    ...changes,
  });
}

/** Human cleric 3: Wis 17 (racial +2), Healing and Protection domains. Breastplate, heavy wooden shield, heavy mace; light crossbow and 20 bolts carried. */
export function cleric(changes: Partial<CharacterChoices> = {}): CharacterChoices {
  return base({
    raceId: 'human', classId: 'cleric', favoredClassIds: ['cleric'], alignment: 'Neutral Good', divineConcept: 'Nature',
    baseScores: { str: 12, dex: 10, con: 12, int: 10, wis: 15, cha: 13 },
    picks: {
      'human-adjustment': ['racial-wis'], 'cleric-domain:cleric:1': ['cleric-domain-healing', 'cleric-domain-protection'],
      'cleric-channel:cleric:1': ['cleric-channel-positive'], 'level-one': ['combat-casting'], 'human-bonus': ['channel-smite'],
    },
    advancement: [entry('cleric'), entry('cleric', { 'level-feat:character:3': ['turn-undead'] })],
    inventory: inventory([
      worn('breastplate'), worn('heavy-wooden-shield'), worn('heavy-mace', 'main'), carried('light-crossbow'), carried('crossbow-bolts', 20),
    ]),
    ...changes,
  });
}

export const evaluate = (choices: CharacterChoices) => evaluateCharacter(coreCatalog, choices);
export const withSession = (choices: CharacterChoices, session: Partial<ReturnType<typeof emptySession>>): CharacterChoices =>
  ({ ...choices, session: { ...emptySession(), ...session } });
export { coreCatalog };
