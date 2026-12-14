import { expect, it } from 'vitest';
import { coreCatalog } from '../src/catalog/core';

// id, source, spokenBy, summary: the exact text from the feature spec's Language text table.
const table: [string, string, string, string][] = [
  ['common', 'core', "Humans and the core races", "The everyday trade tongue most humanoids use to talk across racial lines."],
  ['abyssal', 'core', "Demons and other chaotic evil outsiders", "A harsh, guttural tongue of the chaotic evil planes, full of threats and curses."],
  ['aklo', 'core', "Derros, inhuman or otherworldly monsters, evil fey", "An ancient, unsettling language of alien and otherworldly beings."],
  ['aquan', 'core', "Aquatic creatures, water-based creatures", "The flowing elemental tongue of water creatures."],
  ['auran', 'core', "Flying creatures, air-based creatures", "The breathy elemental tongue of air creatures and many fliers."],
  ['celestial', 'core', "Angels and other good outsiders", "The musical language of the good-aligned planes."],
  ['draconic', 'core', "Dragons, reptilian humanoids", "An old, sibilant tongue of dragons and many reptilian peoples."],
  ['druidic', 'core', "Druids only", "A secret language that druids learn with their class and may not teach to anyone else."],
  ['dwarven', 'core', "Dwarves", "A blunt, consonant-heavy tongue rich in words for stone, metal and craft."],
  ['elven', 'core', "Elves, half-elves", "A fluid, melodic language with a long written tradition."],
  ['giant', 'core', "Cyclopses, ettins, giants, ogres, trolls", "The booming shared tongue of giants and their brutish kin."],
  ['gnoll', 'core', "Gnolls", "A yipping, barking language of gnolls."],
  ['gnome', 'core', "Gnomes", "A quick, inventive tongue that readily borrows words from other languages."],
  ['goblin', 'core', "Bugbears, goblins, hobgoblins", "The coarse common speech of goblinoids."],
  ['halfling', 'core', "Halflings", "A homely tongue halflings use among family and friends."],
  ['ignan', 'core', "Fire-based creatures", "The crackling elemental tongue of fire creatures."],
  ['infernal', 'core', "Devils and other lawful evil outsiders", "The precise, legalistic language of devils and their contracts."],
  ['orc', 'core', "Orcs, half-orcs", "A harsh, guttural language of orcs."],
  ['sylvan', 'core', "Centaurs, fey creatures, plant creatures, unicorns", "The lilting tongue of fey and creatures of the wild."],
  ['terran', 'core', "Earth-based creatures", "The grinding elemental tongue of earth creatures."],
  ['undercommon', 'core', "Drow, duergar, morlocks, svirfneblin", "The trade tongue of peoples who live deep underground."],
  ['catfolk', 'arg', "Catfolk", "The racial tongue of catfolk."],
  ['tengu', 'arg', "Tengus", "The croaking racial tongue of tengus."],
  ['drow-sign-language', 'arg', "Drow", "A silent hand language drow use to communicate without sound."],
  ['dziriak', 'arg', "D'ziriaks", "The clicking tongue of d'ziriaks. Fetchlings understand it but cannot speak it."],
  ['aboleth', 'arg', "Aboleths and other deep-sea aberrations", "An ancient, alien tongue of aboleths and the creatures they rule."],
  ['boggard', 'arg', "Boggards", "The croaking language of the frog-like boggards."],
  ['grippli', 'arg', "Gripplis", "The chirping language of the frog-like gripplis."],
  ['nagaji', 'arg', "Nagaji", "The sibilant racial tongue of nagaji."],
  ['samsaran', 'arg', "Samsarans", "The racial tongue of samsarans."],
  ['strix', 'arg', "Strix", "The racial tongue of the winged strix."],
  ['vanaran', 'arg', "Vanaras", "The racial tongue of vanaras."],
  ['vishkanya', 'arg', "Vishkanyas", "The soft-spoken racial tongue of vishkanyas."],
  ['wayang', 'arg', "Wayangs", "The racial tongue of wayangs."],
  ['cyclops', 'bestiary', "Cyclopses", "The ancient language of cyclopses, who also speak Giant."],
  ['dark-folk', 'bestiary', "Dark creepers, dark stalkers and other dark folk", "A whispering tongue the dark folk use among themselves."],
  ['necril', 'bestiary', "Many intelligent undead", "A muttering language of the dead and of those who deal with them."],
  ['sphinx', 'bestiary', "Sphinxes", "The language sphinxes prefer among themselves. Most also speak Common and Draconic."],
  ['treant', 'bestiary', "Treants", "The slow, rumbling speech of treants."],
  ['vegepygmy', 'bestiary', "Vegepygmies", "Not spoken: vegepygmies communicate with rhythmic taps, beats and clicks."],
  ['protean', 'bestiary-2', "Proteans", "A shifting language that changes so fast that few outsiders follow it without magic."],
  ['rougarou', 'bestiary-6', "Rougarous", "The racial language rougarous use among themselves."],
];
const guard = ['Golarion', 'Darklands', 'Whispering Way', 'Taldane', 'Inner Sea', 'Absalom', 'Nemret', 'Orv'];

it('holds every Linguistics language with its source', () => {
  expect(coreCatalog.languages.map(({ id }) => id).sort()).toEqual(table.map(([id]) => id).sort());
  for (const [id, source] of table) {
    expect(coreCatalog.sourceIdByKind.languages[id], id).toBe(source);
  }
  expect(coreCatalog.languages.find(({ id }) => id === 'druidic')?.secret).toBe(true);
  expect(coreCatalog.languages.filter(({ secret }) => secret).map(({ id }) => id)).toEqual(['druidic']);
});

it('gives every language its spoken-by and summary text', () => {
  for (const [id, , spokenBy, summary] of table) {
    const language = coreCatalog.languages.find((entry) => entry.id === id)!;
    expect(language.spokenBy, id).toBe(spokenBy);
    expect(language.summary, id).toBe(summary);
    for (const word of guard) expect(`${language.spokenBy} ${language.summary}`, id).not.toMatch(new RegExp(`\\b${word}\\b`, 'i'));
  }
});
