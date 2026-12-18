# Ultimate Combat catalog

The Pathfinder First Edition mechanics in this directory are Open Game Content
under the Open Game License version 1.0a, from the Pathfinder Roleplaying Game
Ultimate Combat (© 2011, Paizo Publishing, LLC; Authors: Dennis Baker, Jesse
Benner, Benjamin Bruck, Jason Bulmahn, Brian J. Cortijo, Jim Groves, Tim
Hitchcock, Richard A. Hunt, Colin McComb, Jason Nelson, Tom Phillips, Patrick
Renie, Sean K Reynolds, and Russ Taylor). The book is listed in Section 15 of
the [Open Game License](../core/OGL-1.0a.txt). All files were collected on
2026-11-28 from the legacy PRD on Archives of Nethys.

- `feats.yaml` holds the 224 feats a Core or Advanced Player's Guide character
  can take, including the style, teamwork, critical and performance feats.
  Vehicle and siege feats, and feats that need a class or
  archetype Cauldron doesn't have yet, are left out until those land.
  [UC feats](https://legacy.aonprd.com/ultimateCombat/ultimateCombatFeats.html)
- Guided Hand now uses Wisdom on attacks with the deity’s favored weapon when Wisdom gives the higher modifier.
- `features-feats.yaml` holds one stance per style feat. The combat Options
  panel switches it on and off.
- `class-choice-options.yaml` adds the 17 Ultimate Combat teamwork feats to the
  inquisitor's teamwork feat choice.
- `spells.yaml` holds the 136 spells with at least one Core-class or inquisitor
  level, with those levels only. Communal spells take their school and
  descriptors from the spell they extend. `texts/spells.yaml` holds their stat
  lines and descriptions and loads on the Spells tab only.
- Nine spells without a Core-class level were added on 2026-12-04 from their
  AoN spell pages, with original summaries: Abjuring Step, the six bomb
  admixtures (Caging, Languid, Lightning Lash, Shadow, Targeted and Viper),
  Mask Dweomer (Communal) and Mutagenic Touch. That makes 145 spells.
  `spell-levels-alchemist.yaml`, `spell-levels-magus.yaml` and
  `spell-levels-witch.yaml` add the 28 alchemist, 31 magus and 43 witch levels
  of the AoN class spell lists (read 2026-12-03).
  [UC spell lists](https://legacy.aonprd.com/ultimateCombat/ultimateCombatSpellLists.html) · [UC spell index](https://legacy.aonprd.com/ultimateCombat/ultimateCombatSpellIndex.html)
- `items-firearms.yaml` holds the 21 firearms (16 early, 5 advanced) and 11
  kinds of firearm ammunition from the firearms chapter, at emerging-guns
  prices. Siege firearms come with vehicles and siege engines. The adamantine
  bullet is the adamantine material on firearm bullets (1 gp + 60 gp, the
  book's 61 gp), and the black powder keg is 100 doses. The dragon pistol uses
  the table's 20-ft. range increment; its description says 10 ft.
  [UC firearms](https://legacy.aonprd.com/ultimateCombat/combat/firearms.html)
- `items-gear.yaml` holds the gunsmith's kit, the powder horn and the
  gunslinger's kit from Ultimate Equipment.
  [UE adventuring gear](https://legacy.aonprd.com/ultimateEquipment/gear/adventuringGear.html)
- `item-abilities.yaml` holds the firearm special abilities: dry load, lucky,
  greater lucky, reliable and greater reliable.
  [UE weapon special abilities](https://legacy.aonprd.com/ultimateEquipment/magicArmsAndArmor/weaponSpecialAbilities.html)
- `feats-firearms.yaml` holds Gunsmithing, Exotic Weapon Proficiency
  (firearms), Rapid Reload for each firearm, and the Core one-weapon feats
  (Weapon Focus through Shatter Defenses) for each firearm, written like the
  Core entries for the longbow.
- `class-choice-options-firearms.yaml` adds Firearms to the fighter's weapon
  training groups.

The sheet computes the bonuses it has a statistic for. The rest of each rule is
shown as text.

- `classes-samurai.yaml` defines the samurai and its 20 levels. [Samurai](https://legacy.aonprd.com/ultimateCombat/classes/samurai.html)
- `features-samurai.yaml` defines samurai, Ronin and Order of the Warrior features. [Samurai](https://legacy.aonprd.com/ultimateCombat/classes/samurai.html)
- `class-choice-grants-samurai.yaml` defines slots for the samurai’s order, mount, weapon expertise and bonus feats. [Samurai](https://legacy.aonprd.com/ultimateCombat/classes/samurai.html)
- `class-choice-options-samurai.yaml` defines the UC order, samurai mount, longbow expertise and cavalier teamwork picks. [Samurai](https://legacy.aonprd.com/ultimateCombat/classes/samurai.html) · [UC feats](https://legacy.aonprd.com/ultimateCombat/ultimateCombatFeats.html)
- `feats-samurai.yaml` defines Horse Master. [UC feats](https://legacy.aonprd.com/ultimateCombat/ultimateCombatFeats.html)

- `classes-gunslinger.yaml`, `features-gunslinger.yaml`, `class-choice-grants-gunslinger.yaml`
  and `class-choice-options-gunslinger.yaml` cover the base Gunslinger through level 20.
  [Gunslinger](https://legacy.aonprd.com/ultimateCombat/classes/gunslinger.html) · [Ultimate Combat corrections](https://store.paizo.com/pathfinder-roleplaying-game-ultimate-combat-ogl-pdf/)
- `feats-grit.yaml` covers Amateur Gunslinger and the seven Ultimate Combat grit feats.
  [UC feats](https://legacy.aonprd.com/ultimateCombat/ultimateCombatFeats.html)

## Wondrous items

`items-wondrous.yaml` contains 3 wondrous item records owned by
Ultimate Combat, including separate entries for printed price variants.
The rules notes are original text.

PCGen identifies the Ultimate Combat printings. The item descriptions use the
Ultimate Equipment slotless reprints.
[PCGen Ultimate Combat item data](https://github.com/PCGen/pcgen/blob/49f3c0529821/data/pathfinder/paizo/roleplaying_game/ultimate_combat/uc_equip_magic_items.lst)
[Ultimate Equipment slotless items](https://legacy.aonprd.com/ultimateEquipment/wondrousItems/slotless.html)

## Magic bullets

`items-specific-weapons.yaml` adds the lesser and greater burrowing bullets, which Ultimate Combat owns like the tracer bullet. Ultimate Equipment reprints all three. Each bullet is bought one at a time and counts as a firearm bullet.

## Class archetypes

Options are in `class-choice-options-archetypes.yaml` and feature rules are in `features-archetypes.yaml`. Rules checked on 2026-12-03. [Tactician](https://www.d20pfsrd.com/classes/core-classes/fighter/archetypes/paizo-fighter-archetypes/tactician/).

Other archetypes join with the class options wave.

## Mundane arms and armor

`items-weapons.yaml` adds iron-tipped distance arrows (priced per arrow), collected on 2026-12-03 from Archives of Nethys, with an original note. The throwing shield and the amentum are customizations of a light or heavy shield and a javelin, not records. `feats-weapons.yaml`, generated by the workspace script `features/cauldron-mundane-arms-armor/gen-weapon-feats.cjs`, adds Exotic Weapon Proficiency (Throwing shield). Left out: the corvus, firewyrm, culverin and the blast, chain and smoke shot, which come with vehicles and siege engines. The adamantine bullet is the adamantine material on a firearm bullet.
[Iron-tipped distance arrow](https://aonprd.com/EquipmentWeaponsDisplay.aspx?ItemName=Arrow,%20iron-tipped%20distance)

## Ninja

`classes-ninja.yaml` and `features-ninja.yaml` cover the Ultimate Combat Ninja (pp. 13–17). `class-choice-grants-ninja.yaml` and `class-choice-options-ninja.yaml` cover the 42 direct tricks and 17 eligible Core Rogue talents. The class progression, action costs and trick rules follow the workspace Ninja ledger. The two talent paths expand into the eligible choices in the same picker. Archetypes and later-source talents are deferred.

## Item activations, batch 1

Activated powers were added on 2026-12-04 to existing records, following the workspace item activations batch 1 ledger, which re-read the rules from the legacy PRD on 2026-12-03. Records, prices and notes are unchanged. `items-specific-weapons.yaml` adds the hit and miss powers of the lesser and greater burrowing bullets.

## Full spell descriptions

On 2026-12-16, short summaries (200 characters or fewer) in `texts/spells.yaml`
that lacked damage and rules were replaced with the Open Game Content
description from each entry's `source` page. Longer text was left as it was.

Item effects in this directory follow the item notes (the audit ledger rows); no new source text was added.

Weapon property and item numbers (weapon properties with effects and tags, Defending and Guardian, strike enhancement, weapon fields) follow the item notes (the audit ledger rows); no new source text was added.
