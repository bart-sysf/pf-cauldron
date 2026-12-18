# Ultimate Equipment catalog

The Pathfinder First Edition mechanics in this directory are Open Game Content
under the Open Game License version 1.0a, from the Pathfinder Roleplaying Game
Ultimate Equipment (© 2012 Paizo Publishing, LLC; Authors: Dennis Baker, Jesse
Benner, Benjamin Bruck, Ross Byers, Brian J. Cortijo, Ryan Costello, Mike
Ferguson, Matt Goetz, Jim Groves, Tracy Hurley, Matt James, Jonathan H. Keith,
Michael Kenway, Hal MacLean, Jason Nelson, Tork Shaw, Owen KC Stephens, and Russ
Taylor). The book is listed in Section 15 of the
[Open Game License](../core/OGL-1.0a.txt). All files were collected on
2026-11-28 from the legacy PRD on Archives of Nethys.

- `items-weapons.yaml` holds the 93 weapons and 7 kinds of ammunition that are
  not in the Core Rulebook. Weapon groups follow the book's fighter weapon
  groups. Firearms, firearm ammunition, shield bashes, armor spikes, the
  throwing shield and the amentum are left out.
  [Weapons](https://legacy.aonprd.com/ultimateEquipment/armsAndArmor/weapons.html)
- `items-armor.yaml` holds 22 armors and 5 shields.
  [Armor](https://legacy.aonprd.com/ultimateEquipment/armsAndArmor/armor.html)
- `item-materials.yaml` holds the 13 special materials and 5 primitive
  materials the Core Rulebook lacks. Wyroot is listed once per life point
  capacity.
  [Special materials](https://legacy.aonprd.com/ultimateEquipment/armsAndArmor/materials.html)
- `item-abilities.yaml` holds the 94 weapon, ammunition, armor and shield
  special abilities the Core Rulebook lacks. Firearm-only abilities (dry load,
  lucky, reliable) are left out.
  [Weapon special abilities](https://legacy.aonprd.com/ultimateEquipment/magicArmsAndArmor/weaponSpecialAbilities.html) · [Armor special abilities](https://legacy.aonprd.com/ultimateEquipment/magicArmsAndArmor/armorSpecialAbilities.html)
- `items-gear.yaml` holds the 437 gear entries the Core Rulebook lacks: adventuring
  gear, 28 kits that unpack into their contents, alchemical remedies, tools and
  weapons, clothing, food and drink, entertainment, trade goods and tools and skill
  kits. Firearm gear (gunslinger's kit, gunsmith's kit, powder horn) is left out.
  [Adventuring gear](https://legacy.aonprd.com/ultimateEquipment/gear/adventuringGear.html) · [Alchemical remedies](https://legacy.aonprd.com/ultimateEquipment/gear/alchemicalRemedies.html) · [Alchemical tools](https://legacy.aonprd.com/ultimateEquipment/gear/alchemicalTools.html) · [Alchemical weapons](https://legacy.aonprd.com/ultimateEquipment/gear/alchemicalWeapons.html) · [Clothing](https://legacy.aonprd.com/ultimateEquipment/gear/clothing.html) · [Entertainment and trade goods](https://legacy.aonprd.com/ultimateEquipment/gear/entertainmentAndTradeGoods.html) · [Food and drink](https://legacy.aonprd.com/ultimateEquipment/gear/foodAndDrink.html) · [Tools and skill kits](https://legacy.aonprd.com/ultimateEquipment/gear/toolsAndSkillKits.html)
- `services.yaml` holds the 26 lodging and services entries, which are paid for
  rather than carried.
  [Lodging and services](https://legacy.aonprd.com/ultimateEquipment/gear/lodgingAndServices.html)
- `items-magic.yaml` holds 12 passive worn magic items: the ring of maniacal
  devices, belt of tumbling, gloves of larceny, healer's gloves, snakeskin
  tunic, acrobat slippers, eyes of keen sight and amulets of bullet protection
  +1 to +5. Everything else in the magic item chapters, including charged,
  command-word and slotless items, specific weapons and armor, rods, staves,
  artifacts and cursed or intelligent items, is left out. Prices follow the
  errata dated May 19, 2016. The sheet lists situational bonuses separately and
  does not add them to totals.
  [Rings](https://legacy.aonprd.com/ultimateEquipment/ringsRodsStaves/rings.html) · [Belts](https://legacy.aonprd.com/ultimateEquipment/wondrousItems/belts.html) · [Hands](https://legacy.aonprd.com/ultimateEquipment/wondrousItems/hands.html) · [Chest](https://legacy.aonprd.com/ultimateEquipment/wondrousItems/chest.html) · [Feet](https://legacy.aonprd.com/ultimateEquipment/wondrousItems/feet.html) · [Eyes](https://legacy.aonprd.com/ultimateEquipment/wondrousItems/eyes.html) · [Neck](https://legacy.aonprd.com/ultimateEquipment/wondrousItems/neck.html) · [Errata](https://store.paizo.com/pathfinder-roleplaying-game-ultimate-equipment-ogl-pdf/)

The sheet computes the bonuses it has a statistic for. The rest of each rule is
shown as text.

Corrections to the source: the PRD weapons table gives the taiaha 1d8/1d4
(Small) and 1d10/1d6 (Medium). Its description gives 1d8 for a Medium club end,
so the catalog uses 1d6/1d3 and 1d8/1d4.

More corrections to the source: the PRD gives a poor inn stay as 2 gp, more than a
common one; the catalog uses the Core Rulebook's 2 sp. The trade goods table lists
cloves and saffron twice (1 gp and 2 gp, and 15 gp); the catalog keeps the Core
Rulebook's 15 gp. The shaving kit is 15 sp in the table and 15 gp in its
description; the catalog uses the table. Trade good pelts have no listed weight
and weigh 0, as does livestock, which is not carried.

- `feats.yaml` adds 930 weapon-specific feats for the 93 Ultimate Equipment weapons from the Core longbow feat entries. [Core feats](https://legacy.aonprd.com/coreRulebook/feats.html)
- `feats-proficiency.yaml` adds Exotic Weapon Proficiency for 44 and Martial Weapon Proficiency for 40 Ultimate Equipment base weapons, written like the Core entries. The workspace script `features/cauldron-mundane-arms-armor/gen-weapon-feats.cjs` generates it.
- The light and heavy shields, the quickdraw shields and the klar carry a `bash` profile from the Core Rulebook weapon table. The buckler, tower shield and madu don't bash; a nonproficient madu bash stays as text.
- `class-choice-options-samurai.yaml` adds weapon expertise for the katana, naginata and wakizashi. [Samurai](https://legacy.aonprd.com/ultimateCombat/classes/samurai.html)

## Wondrous items

`items-wondrous.yaml` contains 458 wondrous item records owned by
Ultimate Equipment, including separate entries for printed price variants.
The rules notes are original text.

The Ultimate Equipment PRD lists the entries by slot.

- [Belts](https://legacy.aonprd.com/ultimateEquipment/wondrousItems/belts.html)
- [Body](https://legacy.aonprd.com/ultimateEquipment/wondrousItems/body.html)
- [Chest](https://legacy.aonprd.com/ultimateEquipment/wondrousItems/chest.html)
- [Eyes](https://legacy.aonprd.com/ultimateEquipment/wondrousItems/eyes.html)
- [Feet](https://legacy.aonprd.com/ultimateEquipment/wondrousItems/feet.html)
- [Hands](https://legacy.aonprd.com/ultimateEquipment/wondrousItems/hands.html)
- [Headbands](https://legacy.aonprd.com/ultimateEquipment/wondrousItems/headbands.html)
- [Head](https://legacy.aonprd.com/ultimateEquipment/wondrousItems/head.html)
- [Neck](https://legacy.aonprd.com/ultimateEquipment/wondrousItems/neck.html)
- [Shoulders](https://legacy.aonprd.com/ultimateEquipment/wondrousItems/shoulders.html)
- [Slotless](https://legacy.aonprd.com/ultimateEquipment/wondrousItems/slotless.html)
- [Wrists](https://legacy.aonprd.com/ultimateEquipment/wondrousItems/wrists.html)

Both belts of mighty hurling now use Strength on thrown attack rolls.

## Magic rings

`items-rings.yaml` adds 33 ring records from the workspace magic ring ledger (2026-12-02), using original rules summaries and printed variant and pair prices. Existing IDs and owners remain unchanged. Core and APG rings are reprinted in UE; Ring of Maniacal Devices remains UE-owned with an APG reprint. Ring of Continuation uses Paizo’s corrected 10-minutes-per-level threshold. Only the five listed passive bonuses and three configured powers are automated; other mechanics remain reference notes for play at the table.

## Magic staves

`items-staves.yaml` adds 39 UE records, including five chromatic Dragon Staff variants. `reprints-staves.yaml` covers 21 Core and 17 APG staves. APG-owned staves use UE market prices. Staff of Eidolons is deferred until the Summoner spells are available, and Staff of the Magi is deferred to artifacts.

## Magic rods

`items-rods.yaml` adds 22 ordinary rods. `reprints-rods.yaml` lists all 18 Core ordinary rods. The dwarven longhammer and conditional ordinary rod bonuses remain in the rules notes until the corresponding weapons and effects are supported.

`items-metamagic-rods.yaml` adds 27 Ultimate Equipment metamagic rods. `reprints-metamagic-rods.yaml` lists 69 Core and Advanced Player's Guide entries. The +3 price table mentions Widen Spell, but the book prints no Widen rod entry, so it is omitted.

## Specific magic weapons

`items-specific-weapons.yaml` adds 41 weapons first printed in Ultimate Equipment, and `reprints-weapons.yaml` lists the 48 Core, APG and Ultimate Combat weapons and ammunition the book reprints. The table prints 93 price rows: four are nonmagical builds that customization already makes (masterwork silver dagger 322 gp, masterwork cold iron longsword 330 gp, adamantine dagger 3,002 gp and adamantine battleaxe 3,010 gp; their customized prices match), so they get no records. Two internal inconsistencies resolve to the price table: the luck blade with 3 wishes (the entry heading says 4) and the lesser mace of smiting at 16,012 gp (the entry says 15,012). Weapon form switches (fighter's fork, polarity hammer, heartswood spear) stay in the notes. Bastard's sting's antipaladin form stays inactive until that class exists. The earthenflail's shattering comes from the Dungeoneer's Handbook source and stays fixed when that source is off. The heartseeker property was already in `item-abilities.yaml`.

## Specific magic armor and shields

`items-specific-armor.yaml` adds 12 armors and 16 shields first printed in Ultimate Equipment, and `reprints-armor.yaml` lists the 33 Core and APG records the book reprints at the same prices. The generic special material row and the material shields are customization builds. Their customized prices match the table except the darkwood buckler (customization 205 gp, table 203 gp). Invincible armor and Prismatic plate have player-chosen modes whose effects apply while they are worn. The Collapsible tower's tower form is a timed power. Mail of malevolence is +2 unrighteous for an evil wearer and nonmagical chainmail for anyone else. Structural transforms stay in the notes: Equestrian plate's barding, Warden of the woods' weapons, the Scarab breastplate's swarm and the Breastplate of vanishing's pocket space. So do the Caster's shield scroll, rage-dependent Hamatula hide effects and shield-bash extras.

## Advanced Player's Guide gear

`items-gear.yaml` also includes the blanket and five cage sizes, and `items-mounts.yaml` the animal harness and dog sled, as Ultimate Equipment records. `../apg/reprints-gear.yaml` makes them available from either rulebook. Prices and weights were collected from the Archives of Nethys equipment entries on 2026-12-03.

## Animals, mounts and transport

`items-mounts.yaml` adds 69 records from "Animals, Mounts, and Related Gear" and its Transport table, collected on 2026-12-03 from the [legacy PRD](https://legacy.aonprd.com/ultimateEquipment/gear/animalsAndTransports.html): 57 animals and eggs, the animal harness and falconry gauntlet, and 10 vehicles. `reprints-mounts.yaml` lists the 26 Core mounts, tack and vehicles the book reprints at the Core price. `services.yaml` adds 17 passage fares, priced per mile, from [Lodging and services](https://legacy.aonprd.com/ultimateEquipment/gear/lodgingAndServices.html). The three chariots share one fare. The raft has no purchase price, so it only has a fare.

Conventions: a printed range uses its midpoint, ounces are converted to pounds and rounded to two decimals, and UE prints no vehicle weights, so vehicles weigh 0. Where two tables differ, the record follows the Mounts, Farm or Guard table over the Pets table, and its note names the other value: the camel weighs 1,500 lb. (Farm table 1,000), the pig costs 20 gp (Pets table 10 gp), and the combat-trained riding dire bat weighs 450 lb. (description table 250). The owl appears twice with different prices and purposes, so it has two records. "Cat, Small" in the Guard table is the hunting cat. Eggs have no `animal` block. Pets have an empty `animal` block, so they stay out of the load but can't be ridden or loaded. The riding gecko uses giant gecko statistics with the giant template, and the yak uses bison statistics. Cages are already Ultimate Equipment records. Barding is the armor customization option. Messenger and road toll already exist as services.

## Poisons

`items-poisons.yaml` adds azure lily pollen, indigo dreams and swampseer poison, collected on 2026-12-03 from the [Ultimate Equipment poisons](https://legacy.aonprd.com/ultimateEquipment/gear/poisons.html). `reprints-poisons.yaml` lists the 34 Core poisons the book reprints, so they stay available with either book on. Where Core and Ultimate Equipment differ, the Core records follow Ultimate Equipment (see the Core provenance).

## Item activations, batch 1

Activated powers were added on 2026-12-04 to existing records, following the workspace item activations batch 1 ledger, which re-read the rules from the legacy PRD on 2026-12-03. Records, prices and notes are unchanged. `items-wondrous.yaml` and `items-rings.yaml` add powers to 23 wondrous items and the Decoy ring. `item-abilities.yaml` adds the expeditious, adhesive, righteous, unrighteous, unbound and vigilant powers, and `conditions.yaml` adds the item-only *righteous might* condition. The Decoy ring record moved from one-line to block form.

Item effects in this directory follow the item notes (the audit ledger rows); no new source text was added.

Weapon property and item numbers (weapon properties with effects and tags, Defending and Guardian, strike enhancement, weapon fields) follow the item notes (the audit ledger rows); no new source text was added.

Item spell and armor numbers (spell-modifier effects, Ring of wizardry, armor adjustments, Armor ointment, Mantle of immortality) follow the item notes (the audit ledger rows); no new source text was added.
