# Advanced Race Guide catalog

The Pathfinder First Edition mechanics in this directory are Open Game Content
under the Open Game License version 1.0a, from the Pathfinder Roleplaying Game
Advanced Race Guide (© 2012, Paizo Publishing, LLC; Authors: Dennis Baker,
Jesse Benner, Benjamin Bruck, Jason Bulmahn, Adam Daigle, Jim Groves, Tim
Hitchcock, Hal MacLean, Jason Nelson, Stephen Radney-MacFarland, Owen K.C.
Stephens, Todd Stewart, and Russ Taylor). The book is listed in Section 15 of
the [Open Game License](../core/OGL-1.0a.txt). The standard traits were collected from the legacy PRD's
[featured race pages](https://legacy.aonprd.com/advancedRaceGuide/featuredRaces.html)
on 2026-12-02 and [uncommon race pages](https://legacy.aonprd.com/advancedRaceGuide/uncommonRaces.html)
on 2026-12-03.

- `races.yaml` holds the 16 featured races with their standard ability
  adjustments, creature type and subtypes, size, speed and languages: aasimar,
  catfolk, dhampir, drow, fetchling, goblin, hobgoblin, ifrit, kobold, orc,
  oread, ratfolk, sylph, tengu, tiefling and undine. It also holds the 14
  uncommon races: changeling, duergar, gillman, grippli, kitsune, merfolk,
  nagaji, samsaran, strix, suli, svirfneblin, vanara, vishkanya and wayang.
- `features-races.yaml` holds each race's standard racial traits. Each racial
  spell-like ability is its own feature with its daily uses.
- `languages.yaml` adds Catfolk, Tengu, Drow Sign Language, D'ziriak, Aboleth,
  Boggard, Grippli, Nagaji, Samsaran, Strix, Vanaran, Vishkanya and Wayang.
  Fetchlings understand D'ziriak but cannot speak it.
- `choice-groups.yaml`, `choice-grants.yaml` and `choice-options.yaml` hold
  the tiefling's starting language, changeling hag heritage, samsaran shards
  of the past and suli elemental language.

The elemental and fiendish affinities raise the sorcerer's casting score for
the matching bloodline, and the domain caster level for the matching domain.
The Core elemental bloodline gained an element choice so the match is known.

The sheet computes the bonuses it has a statistic for. Light sensitivity, light
blindness, negative energy affinity, shadow blending, swarming, resist level
drain, poison use and the orc's ferocity are shown as text. The uncommon races
also show water dependency, amphibious, swamp stride, prehensile tail,
light and dark, constant nondetection, changelings being female, and spell DC
bonuses for schools and subschools as text.

The catalog omits “any human language” bonus-language entries because it has
no regional human languages. Changeling starting language is Common, and
Draconic appears once for nagaji as a starting language.

## Alternate racial traits

`alternate-racial-traits.yaml`, `features-races.yaml`,
`alternate-trait-choices.yaml` and `reprints-alternate-racial-traits.yaml`
hold the elf, catfolk and merfolk alternate racial traits, collected on
2026-12-14 from the legacy PRD's alternate racial traits sections for the
[elf](https://legacy.aonprd.com/advancedRaceGuide/coreRaces/elves.html#alternate-racial-traits),
[catfolk](https://legacy.aonprd.com/advancedRaceGuide/featuredRaces/catfolk.html#alternate-racial-traits) and
[merfolk](https://legacy.aonprd.com/advancedRaceGuide/uncommonRaces/merfolk.html#alternate-racial-traits).
There are 15 new options: elf Arcane Focus, Darkvision, Elemental Resistance
(with its element choice), Envoy, Fleet-Footed and Urbanite; catfolk Cat's
Claws, Clever Cat, Climber, Curiosity, Nimble Faller and Scent; merfolk
Darkvision, Seasinger and Strongtail. The seven elf options the Advanced Player's Guide also prints (Desert
Runner, Dreamspeaker, Eternal Grudge, Lightbringer, Silent Hunter, Spirit of the
Waters and Woodcraft) are reprints that stay owned by the APG.
Light sensitivity, the Arcane Focus concentration bonus, the Nimble Faller
landing rule and the Seasinger spell DC bonus appear as text for the player.

Curiosity and Strongtail are delivered: Curiosity uses the `ifClassSkill` field
on `class-skill` for its conditional +2 racial, and Strongtail uses the
`base-speed` effect for its land speed.

The other 34 races' alternate racial traits were collected the same way and are
reconciled entry by entry in [ALTERNATE-TRAITS.md](ALTERNATE-TRAITS.md). Of its
206 printed entries, 151 are new options (`arg-<race>-<trait>`), 42 are
Advanced Player's Guide options the ARG also prints (they keep their APG IDs and
stay available while either book is on), and 13 are deferred with the capability
each needs. The Core races use the APG `apg-<race>-alternate-traits` slots and
the other races use `arg-<race>-alternate-traits`. Races without a deliverable
option (changeling, samsaran, suli) have no picker. Options that need a fixed
sub-choice (a skill, a terrain, an element or a weapon) add a required choice
under Alternate trait choices. Situational rules that the sheet has no
calculation for appear as text in the option details and the dashboard feature
summaries.

Coverage by race (entries, added, reprinted, deferred):

| Race | Entries | Added | Reprinted | Deferred |
| --- | ---: | ---: | ---: | ---: |
| dwarf | 17 | 8 | 8 | 1 |
| gnome | 12 | 5 | 7 | 0 |
| half-elf | 9 | 3 | 6 | 0 |
| half-orc | 14 | 5 | 9 | 0 |
| halfling | 13 | 5 | 8 | 0 |
| human | 15 | 10 | 4 | 1 |
| aasimar | 9 | 8 | 0 | 1 |
| dhampir | 3 | 3 | 0 | 0 |
| drow | 6 | 6 | 0 | 0 |
| fetchling | 5 | 3 | 0 | 2 |
| goblin | 7 | 7 | 0 | 0 |
| hobgoblin | 9 | 9 | 0 | 0 |
| ifrit | 8 | 8 | 0 | 0 |
| kobold | 4 | 4 | 0 | 0 |
| orc | 4 | 4 | 0 | 0 |
| oread | 8 | 7 | 0 | 1 |
| ratfolk | 4 | 4 | 0 | 0 |
| sylph | 8 | 8 | 0 | 0 |
| tengu | 4 | 4 | 0 | 0 |
| tiefling | 7 | 7 | 0 | 0 |
| undine | 9 | 8 | 0 | 1 |
| changeling | 3 | 0 | 0 | 3 |
| duergar | 4 | 4 | 0 | 0 |
| gillman | 3 | 2 | 0 | 1 |
| grippli | 4 | 4 | 0 | 0 |
| kitsune | 2 | 2 | 0 | 0 |
| nagaji | 1 | 1 | 0 | 0 |
| samsaran | 1 | 0 | 0 | 1 |
| strix | 5 | 5 | 0 | 0 |
| suli | 1 | 0 | 0 | 1 |
| svirfneblin | 2 | 2 | 0 | 0 |
| vanara | 2 | 2 | 0 | 0 |
| vishkanya | 2 | 2 | 0 | 0 |
| wayang | 1 | 1 | 0 | 0 |

Not included yet: the deferred entries listed in the ledger, racial
favored class options, feats and archetypes, the age,
height and weight tables, and the Race Builder. Race point values appear only
on the Race Builder's example page and are not used.

The Advanced Race Guide is on for new characters. Turn it off per character in
Sources.

## Spells

`spells.yaml` holds the book's 92 spells and `texts/spells.yaml` their stat
lines with original one-sentence summaries, collected on 2026-12-03 from their
[Archives of Nethys spell pages](https://aonprd.com/SpellDisplay.aspx?ItemName=Blend).
Levels list only the classes Cauldron has; the investigator uses the alchemist
levels. The race a spell is associated with is noted in its text and doesn't
restrict it: AoN's class lists include these spells for every race. Vomit Twin
uses the creation subschool, and Hellmouth Lash lists the three energy
descriptors it can take. Potions of these spells are not included.

## Weapons and ammunition

`items-weapons.yaml` adds heartstake bolts (priced per bolt), the dwarven double waraxe, longaxe and longhammer, the dwarven boulder helmet, the jolting dart, the sea-knife and the ratfolk tailblade, collected on 2026-12-03 from their Archives of Nethys equipment pages, with original notes. The boulder helmet (head), sea-knife (feet) and tailblade (tail, worn in the "other" slot) attack without a hand. Dwarves are proficient with the dwarven weapons through weapon familiarity. `feats.yaml`, generated by the workspace script `features/cauldron-mundane-arms-armor/gen-weapon-feats.cjs`, adds Exotic or Martial Weapon Proficiency and the ten Core one-weapon feats for each weapon. The boulder helmet's bull rush, critical and spell failure rules stay as notes. Left out until the racial options land: the kobold tail attachments, which need Tail Terror, and the catfolk claw blades, which need the cat's claws trait.
[Sea-knife](https://aonprd.com/EquipmentWeaponsDisplay.aspx?ItemName=Sea-knife)

## Mundane gear

`items-gear.yaml` adds 68 gear entries and `conditions.yaml` adds six item-only buffs. The gear statistics were collected on 2026-12-03 from the Archives of Nethys equipment entries and the rules notes use original wording. Undine weaponshaft and Fleshgem (spikes) are deferred to racial options. Mounts and tack go to the mounts and transport spec, and poisons go to the poisons spec.

## Mounts and tack

`items-gear.yaml` adds the training harness. `reprints-mounts.yaml` lists the riding dire bat and riding gecko records, which Ultimate Equipment owns, so they stay available when only one of the two books is on. The training whip goes to the racial options spec, because it is a weapon with a 10 ft. reach that the weapon model has no field for. Collected on 2026-12-03 from the Archives of Nethys equipment entries, with original notes.

## Poisons

`items-poisons.yaml` adds black spider marsh poison and spellscorch, and `items-gear.yaml` the poison tattoo, collected on 2026-12-03 from the Archives of Nethys poison and equipment entries, with original notes. The tattoo's DC increase stays in its note.

`languages.yaml` entries carry `spokenBy` and `summary` text; the summaries are original Cauldron text.

## Full spell descriptions

On 2026-12-16, short summaries (200 characters or fewer) in `texts/spells.yaml`
that lacked damage and rules were replaced with the Open Game Content
description from each entry's `source` page. Longer text was left as it was.

Item effects in this directory follow the item notes (the audit ledger rows); no new source text was added.
