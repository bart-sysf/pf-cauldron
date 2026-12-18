# Advanced Player's Guide catalog

The Pathfinder First Edition mechanics in this directory are Open Game Content
under the Open Game License version 1.0a, from the Pathfinder Roleplaying Game
Advanced Player's Guide (© 2010, Paizo Publishing, LLC; Author: Jason Bulmahn).
The book is listed in Section 15 of the [Open Game License](../core/OGL-1.0a.txt).
All files were collected on 2026-11-28 from the legacy PRD on Archives of Nethys.

- `subdomains.yaml` and `features-subdomains.yaml` cover all 66 APG
  subdomains and their 70 parent associations, with original mechanics summaries.
  Deity permissions use the Archives of Nethys profiles of the 20 bundled deities.
  [APG subdomains](https://legacy.aonprd.com/advancedplayersguide/coreClasses/cleric.html#subdomains)
  · [Paizo APG FAQ](https://paizo.com/paizo/faq/v5748nruor1fn)
  · [Deity index](https://aonprd.com/DeitiesByGroup.aspx)
  · [Hungry Pit](https://legacy.aonprd.com/advancedplayersguide/spells/hungryPit.html)

- `features-races.yaml`, `alternate-racial-traits.yaml` and
  `alternate-trait-choices.yaml` hold the 50 alternate racial traits for the
  seven Core races. Each one replaces the Core racial traits it names.
  [Advanced races](https://legacy.aonprd.com/advancedPlayersGuide/advancedRaces.html)
- `favored-class-options.yaml` holds the 44 favored class options for Core race
  and Core class pairs, and the 2 for the inquisitor (half-orc, human). Options for
  the other APG base classes arrive with those classes.
  [Advanced races](https://legacy.aonprd.com/advancedPlayersGuide/advancedRaces.html)
- `feats.yaml` holds the 155 feats a Core character can take, including Additional Traits. Feats that need an
  APG class feature are left out until those land.
  [APG feats](https://legacy.aonprd.com/advancedPlayersGuide/advancedFeats.html)
- `spells.yaml` holds the 215 spells with at least one Core-class level and the
  20 inquisitor-only spells, with Core class and inquisitor levels (43 APG spells
  are on the inquisitor list). `texts/spells.yaml` holds their stat lines and
  descriptions and loads on the Spells tab only.
  [APG spell lists](https://legacy.aonprd.com/advancedPlayersGuide/advancedSpellLists.html) · [APG spell index](https://legacy.aonprd.com/advancedPlayersGuide/advancedSpellIndex.html)
- `classes.yaml`, `features-classes.yaml`, `class-choice-grants.yaml` and
  `class-choice-options.yaml` hold the inquisitor: its progression, class
  features, judgments, a domain from the 33 Core domains and the 11 teamwork
  feats as bonus feats.
  [Inquisitor](https://legacy.aonprd.com/advancedPlayersGuide/baseClasses/inquisitor.html)
- `spell-levels.yaml` adds inquisitor levels to 158 Core Rulebook spells.
  [Inquisitor spells](https://legacy.aonprd.com/advancedPlayersGuide/baseClasses/inquisitor.html#inquisitor-spells)

The sheet computes the bonuses it has a statistic for. The rest of each rule is
shown as text.

- `character-traits.yaml`, `features-traits.yaml`, `trait-choice-grants.yaml` and `trait-choice-options.yaml`
  hold 76 character traits from APG pp. 326–333 and their sub-choices.
  [Combat](https://aonprd.com/Traits.aspx?Type=Basic%20(Combat)),
  [faith](https://aonprd.com/Traits.aspx?Type=Basic%20(Faith)),
  [magic](https://aonprd.com/Traits.aspx?Type=Basic%20(Magic)),
  [social](https://aonprd.com/Traits.aspx?Type=Basic%20(Social)),
  [race](https://aonprd.com/Traits.aspx?Type=Race),
  [religion](https://aonprd.com/Traits.aspx?Type=Religion),
  [regional](https://aonprd.com/Traits.aspx?Type=Region).

- `classes-cavalier.yaml` defines the cavalier and its 20 levels. [Cavalier](https://legacy.aonprd.com/advancedPlayersGuide/baseClasses/cavalier.html)
- `features-cavalier.yaml` defines the cavalier’s features and the six APG orders. [Cavalier](https://legacy.aonprd.com/advancedPlayersGuide/baseClasses/cavalier.html)
- `class-choice-grants-cavalier.yaml` defines the slots for orders, mounts, teamwork feats, combat feats and Mounted Mastery. [Cavalier](https://legacy.aonprd.com/advancedPlayersGuide/baseClasses/cavalier.html)
- `class-choice-options-cavalier.yaml` defines the APG order, mount, teamwork and Mounted Mastery picks, including the shared samurai orders. [Cavalier](https://legacy.aonprd.com/advancedPlayersGuide/baseClasses/cavalier.html)
- `favored-class-options-cavalier.yaml` defines the elf and human cavalier favored class benefits. [Advanced races](https://legacy.aonprd.com/advancedPlayersGuide/advancedRaces.html)
- `feats-cavalier.yaml` defines Practiced Tactician. [APG feats](https://legacy.aonprd.com/advancedPlayersGuide/advancedFeats.html)

## Oracle

- `classes-oracle.yaml`, `features-oracle.yaml`, `class-choice-grants-oracle.yaml` and `class-choice-options-oracle.yaml` define the class, ten mysteries, six curses and revelations from APG pp. 42–52, using the second-printing corrections. [Oracle](https://legacy.aonprd.com/advancedPlayersGuide/baseClasses/oracle.html) · [Paizo APG FAQ](https://paizo.com/paizo/faq/v5748nruor1fn)
- `spell-grants-oracle.yaml` records the mystery and Haunted curse spells at their Oracle spell levels. The grants reuse the Open Game Content spell entries in the enabled sources. [Oracle](https://legacy.aonprd.com/advancedPlayersGuide/baseClasses/oracle.html)
- `feats.yaml` includes Extra Revelation (APG p. 158). `favored-class-options.yaml` includes the dwarf, gnome and human Oracle rewards. [APG feats](https://legacy.aonprd.com/advancedPlayersGuide/advancedFeats.html) · [Advanced races](https://legacy.aonprd.com/advancedPlayersGuide/advancedRaces.html)

Lore Keeper, Sidestep Secret and Nature’s Whispers now use catalog effects for their ability substitutions.

## Witch

Witch progression, spell overlays, 12 patrons, 27 hexes and Extra Hex are summarized from the [Advanced Player’s Guide Witch](https://legacy.aonprd.com/advancedPlayersGuide/baseClasses/witch.html) and [APG feats](https://legacy.aonprd.com/advancedPlayersGuide/advancedFeats.html#extra-hex). New spell stat lines retain individual PRD references in the text entries. Familiar profiles use the [published familiar statistics](https://legacy.aonprd.com/ultimateMagic/magic/newFamiliars.html) or the Bestiary’s dog and octopus with the young template, as directed by APG. The APG greensting scorpion benefit grants +2 initiative.

## Alchemist

Alchemist class progression, 29 ordinary discoveries, six grand discoveries and formula levels are summarized from the [APG Alchemist](https://legacy.aonprd.com/advancedPlayersGuide/baseClasses/alchemist.html), APG pp. 26–33. Extra Bombs and Extra Discovery use the [APG feats](https://legacy.aonprd.com/advancedPlayersGuide/advancedFeats.html); bomb Weapon Focus variants use the Core feat prerequisites and the Alchemist bomb proficiency. Starting wealth uses the [APG base-class table](https://legacy.aonprd.com/advancedPlayersGuide/advancedBaseClasses.html#starting-wealth).

The ten Alchemist-only formula records, component doses and Bomber’s Eye reminder use original summaries of the individual legacy PRD spell entries linked in `texts/spells.yaml`. Formula-copying reminders use [Core magical writings](https://legacy.aonprd.com/coreRuleBook/magic.html#arcane-magical-writings). These rules are Open Game Content under the OGL 1.0a; existing license and Section 15 attribution apply.

## Wondrous items

`items-wondrous.yaml` contains 62 wondrous item records owned by
Advanced Player’s Guide, including separate entries for printed price variants.
The rules notes are original text.
[Advanced Player’s Guide wondrous items](https://legacy.aonprd.com/advancedPlayersGuide/magicItems/wondrousItems.html)

## Magic rings

`items-rings.yaml` adds 17 ring records from the workspace magic ring ledger (2026-12-02), using original rules summaries and printed variant and pair prices. Existing IDs and owners remain unchanged. Core and APG rings are reprinted in UE; Ring of Maniacal Devices remains UE-owned with an APG reprint. Ring of Continuation uses Paizo’s corrected 10-minutes-per-level threshold. Only the five listed passive bonuses and three configured powers are automated; other mechanics remain reference notes for play at the table.

## Magic staves

`items-staves.yaml` adds 17 APG-owned staves at their Ultimate Equipment market prices. UE reprints every entry. The original APG prices documented by the staff ledger and timer audit include Cackling Wrath (23,600 gp), Hoarding (30,016 gp), Many Rays (52,800 gp), Obstacles (25,800 gp), Performance (26,800 gp), Revelations (20,400 gp), Rigor (13,600 gp), Shrieking (14,400 gp), Stealth (18,400 gp), Toxins (12,600 gp) and Weather (44,200 gp).

## Metamagic rods

`items-metamagic-rods.yaml` adds 51 Advanced Player's Guide metamagic rods, including every grade of each elemental variant. Ultimate Equipment reprints them at the same prices.

## Specific magic weapons

`items-specific-weapons.yaml` adds 15 Advanced Player's Guide specific weapons and ammunition with original summaries. Ultimate Equipment reprints them at the same prices. Abilities first printed in the APG, such as corrosive, live in the Ultimate Equipment ability list.

## Specific magic armor and shields

`items-specific-armor.yaml` adds 17 Advanced Player's Guide armors and 2 shields with original summaries. Giant-hide armor has one record per giant kind; the stone, fire and frost giant hides share a price. Ultimate Equipment reprints all 19. Mistmail's fog form and Folding plate's brooch stay in the notes, and their powers only record their use.

## Class archetypes

Options are in `class-choice-options-archetypes.yaml` and feature rules are in `features-archetypes.yaml`. Rules checked on 2026-12-03. [Archer](https://www.d20pfsrd.com/classes/core-classes/fighter/archetypes/paizo-fighter-archetypes/archer/), [Two-Handed Fighter](https://www.d20pfsrd.com/classes/core-classes/fighter/archetypes/paizo-fighter-archetypes/two-handed-fighter/), [Scout](https://www.d20pfsrd.com/classes/core-classes/rogue/archetypes/paizo-rogue-archetypes/scout/), [Thug](https://www.d20pfsrd.com/classes/core-classes/rogue/archetypes/paizo-rogue-archetypes/thug/), [Guide](https://www.d20pfsrd.com/classes/core-classes/ranger/archetypes/paizo-ranger-archetypes/guide/).

Other archetypes join with the class options wave.

## Item activations, batch 1

Activated powers were added on 2026-12-04 to existing records, following the workspace item activations batch 1 ledger, which re-read the rules from the legacy PRD on 2026-12-03. Records, prices and notes are unchanged. `items-wondrous.yaml` adds powers to the Horn of antagonism, Clamor box and Scabbard of vigor, and `items-specific-weapons.yaml` to the Guarding blade and Dustburst bullet.

## Inquisitor animal companion

Inquisitors use their level as the cleric level for domain powers ([Inquisitor](https://aonprd.com/ClassDisplay.aspx?ItemName=Inquisitor)), so an inquisitor with the Animal domain chooses an animal companion at inquisitor level 4, as a druid three levels lower. AoN doesn't state this directly; Cauldron infers it. `class-choice-grants.yaml` adds the grant, and `class-choice-options-companions.yaml` (generated by `features/cauldron-companion-catalog/gen-companion-options.cjs` in the workspace) offers the 17 Core species.

## Full spell descriptions

On 2026-12-16, short summaries (200 characters or fewer) in `texts/spells.yaml`
that lacked damage and rules were replaced with the Open Game Content
description from each entry's `source` page. Longer text was left as it was.

Item effects in this directory follow the item notes (the audit ledger rows); no new source text was added.

`lasting-spells.yaml` is derived from the spell texts in `texts/spells.yaml` of this source: durations, damage and save lines of spells that stay on the battlefield.

Item spell and armor numbers (spell-modifier effects, Ring of wizardry, armor adjustments, Armor ointment, Mantle of immortality) follow the item notes (the audit ledger rows); no new source text was added.
