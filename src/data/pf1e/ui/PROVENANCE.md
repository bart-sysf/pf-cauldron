# Ultimate Intrigue catalog

The Pathfinder First Edition mechanics in this directory are Open Game Content
under the Open Game License version 1.0a, from Pathfinder Roleplaying Game
Ultimate Intrigue (© 2016, Paizo Inc.; Authors: Jesse Benner, John Bennett,
Logan Bonner, Robert Brookes, Jason Bulmahn, Ross Byers, Robert N. Emerson,
Amanda Hamon Kunz, Steven Helt, Thurston Hillman, Tim Hitchcock, Mikko Kallio,
Rob McCreary, Jason Nelson, Tom Phillips, Stephen Radney-MacFarland, Thomas M.
Reid, Alexander Riggs, David N. Ross, David Schwartz, Mark Seifter, and Linda
Zayas-Palmer). See the Ultimate Intrigue entry in
Section 15 of the [Open Game License](../core/OGL-1.0a.txt).

All files were collected on 2026-11-30. Spell levels, schools, descriptors,
components and stat lines come from the Foundry VTT Pathfinder 1e system data
(`packs/spells`, commit 33ee168f3f76) and were checked against the PCGen
Ultimate Intrigue data set (`ui_spells.lst`); the one difference (Aura of the
Unremarkable, no witch level) was settled on Archives of Nethys. Feat text and
prerequisites come from the PCGen data set (`ui_feats.lst`). Each spell links to
its Archives of Nethys page.
[Foundry PF1e](https://gitlab.com/foundryvtt_pathfinder1e/foundryvtt-pathfinder1) ·
[PCGen Ultimate Intrigue data](https://github.com/PCGen/pcgen/tree/master/data/pathfinder/paizo/roleplaying_game/ultimate_intrigue)

- `spells.yaml` holds the 100 spells (pp. 203–229) with at least one level for a
  supported class, with those levels only. Oracles use the cleric levels. Crime
  of Opportunity (antipaladin and mesmerist only) is left out.
  `texts/spells.yaml` holds their stat lines and short descriptions and loads on
  the Spells tab only.
- `feats.yaml` holds 96 of the book's 104 feats (pp. 75–95). Left out until their
  classes or rules land: Agent of Fear, Notorious Vigilante and Startling
  Getaway (vigilante); Cat and Mouse, Enrage Opponent, Lightning Draw and
  Structural Strike (swashbuckler); True Deception (master of disguise talent).
- Fey Spell Lore adds its ten spells to that druid's list, and Fey Spell
  Versatility gives the ranger one pick per spell level 1–4 from the bard,
  sorcerer/wizard and witch enchantment, illusion and curse spells, which then
  joins that ranger's list ([AoN](https://aonprd.com/FeatDisplay.aspx?ItemName=Fey%20Spell%20Lore)).
- `spell-levels-witch.yaml` adds Deflect Blame as witch 3. Corrections from the
  AoN spell pages (2026-12-03): Deceitful Veneer is wizard 5, not witch 5, and
  Pack Empathy is not a witch spell.
- Fencing Grace and Starry Grace now use Dexterity for damage when it gives the higher modifier and the other hand is free.
- `features-feats.yaml` holds one stance per style feat (Fox, Owl and Street
  Style). The combat Options panel switches it on and off.
- `class-choice-options.yaml` adds the three teamwork feats to the inquisitor's
  and cavalier's teamwork feat choices.

The vigilante class, archetypes, social talents, magic items and the influence,
verbal duel, infiltration and heist rules are not included yet.

The sheet computes the bonuses it has a statistic for. The rest of each feat is
shown as text.

## Wondrous items

`items-wondrous.yaml` contains 37 wondrous item records owned by
Ultimate Intrigue, including separate entries for printed price variants.
The rules notes are original text.

PCGen supplies the item list and prices. The descriptions come from the
individual Archives of Nethys wondrous item entries.
[PCGen Ultimate Intrigue item data](https://github.com/PCGen/pcgen/blob/49f3c0529821/data/pathfinder/paizo/roleplaying_game/ultimate_intrigue/ui_equip_magic_items.lst)
[Archives of Nethys example entry, Accent Pill](https://aonprd.com/MagicWondrousDisplay.aspx?FinalName=Accent+Pill)

## Magic rings

`items-rings.yaml` adds 6 ring records from the workspace magic ring ledger (2026-12-02), using original rules summaries and printed variant and pair prices. Existing IDs and owners remain unchanged. Core and APG rings are reprinted in UE; Ring of Maniacal Devices remains UE-owned with an APG reprint. Ring of Continuation uses Paizo’s corrected 10-minutes-per-level threshold. Only the five listed passive bonuses and three configured powers are automated; other mechanics remain reference notes for play at the table.

## Specific magic weapons and properties

`items-specific-weapons.yaml` adds 6 Ultimate Intrigue weapons, and `item-abilities.yaml` adds the peaceful, silencing, slithering, truthful, umbral and unseen weapon properties, with original summaries from the d20pfsrd pages that carry the Ultimate Intrigue Section 15 line. The Launcher of Distraction waits for the heavy wrist launcher. Liberating comes from Weapon Master's Handbook, not Ultimate Intrigue, and is left out.
[Specific magic weapons](https://www.d20pfsrd.com/magic-items/magic-weapons/specific-magic-weapons/) · [Weapon special abilities](https://www.d20pfsrd.com/magic-items/magic-weapons/magic-weapon-special-abilities/)

## Specific magic armor and shields

`items-specific-armor.yaml` adds Diviner's blight and the Lockpick shield with original summaries from their d20pfsrd pages, which carry the Ultimate Intrigue Section 15 line.
[Diviner's blight](https://www.d20pfsrd.com/magic-items/magic-armor/specific-magic-armor/diviner-s-blight/) · [Lockpick shield](https://www.d20pfsrd.com/magic-items/magic-armor/specific-magic-shields/lockpick-shield/)

## Weapons and ammunition

`items-weapons.yaml` adds the wrist launcher, heavy wrist launcher, spring blade and featherweight darts, collected on 2026-12-03 from their Archives of Nethys equipment pages, with original notes. Ammunition is priced per piece. Hand crossbow proficiency covers both wrist launchers. `feats-weapons.yaml` is generated by the workspace script `features/cauldron-mundane-arms-armor/gen-weapon-feats.cjs`. It adds Exotic Weapon Proficiency for both launchers and the ten Core one-weapon feats (Weapon Focus through Shatter Defenses) for each new weapon, written like the Core entries. Hiding a launcher or a spring blade stays a note.
[Wrist launcher](https://aonprd.com/EquipmentWeaponsDisplay.aspx?ItemName=Wrist%20launcher)

## Mundane gear

`items-gear.yaml` adds 31 records from the Archives of Nethys equipment entries collected on 2026-12-03, including three puzzle heel variants and the Vigilante's kit. The rules notes use original wording. Poison lip paint (collected on 2026-12-03) is adventuring gear; the poison mixed into it is bought separately, and its delivery stays in the note.

## Full spell descriptions

On 2026-12-16, short summaries (200 characters or fewer) in `texts/spells.yaml`
that lacked damage and rules were replaced with the Open Game Content
description from each entry's `source` page. Longer text was left as it was.

`conditions.yaml` holds item-only buffs for Ultimate Intrigue consumables, and item effects in this directory follow the item notes (the audit ledger rows); no new source text was added.

Weapon property and item numbers (weapon properties with effects and tags, Defending and Guardian, strike enhancement, weapon fields) follow the item notes (the audit ledger rows); no new source text was added.
