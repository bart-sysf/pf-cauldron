# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Pathfinder First Edition players building and playing Core Rulebook characters from level 1 to 20, GMs who view shared sheets, and contributors extending the catalog.

## Product Purpose

Players create a character through skippable guided steps, review and edit it on a dashboard, level it up, equip it, cast and craft, play it at the table, sync it between devices, and learn the app from the in-app guide. Contributors can add a catalog entry in YAML using existing rules and see it work in the builder.

## Operating Context

Cauldron is prerendered pages with a small sync API backed by S3. Each browser origin keeps its own roster in IndexedDB, and a character is stored on the server only after the player turns on sync for it. A stable URL opens each saved character and its section editors. Hosted at cauldron.sysf.app on the SyS-F K3s cluster. Cauldron is labelled Preview in every header, because it is still being play-tested and may have bugs.

## Capabilities and Constraints

The Core catalog offers all seven Core races and eleven Core classes. The builder covers six scores, skills, feats, languages and a favored class benefit at every level. The dashboard derives statistics, including worn armor and wielded weapons: hit points, initiative, AC with touch and flat-footed values, base attack, melee and ranged attack, CMB, CMD, saves, speed and size. It lists class, race and feat features with their uses per day, save DCs and scaling numbers, shows situational bonuses (such as +2 vs fear) under the statistic they modify, and lists defenses and senses. Barbarians can toggle rage, which recomputes the statistics and is saved with the character. The dashboard displays partial results and links unresolved choices to their controls. Ability generation offers point buy, 4d6 drop lowest and manual entry; race adjustments apply to generated base scores. Identity includes all nine alignments and optional appearance details with no mechanical effects.

The wizard follows Character information → Ability scores → Class and favored benefit → Skills → Languages → Feats and other choices → Dashboard. Players can leave inputs incomplete and edit sections in any order. Opening a sheet from the roster lands on its dashboard. Resume creation opens the saved wizard position or the earliest unresolved section after Finish. Section URLs support reload and browser history. Each character has its own saved draft and skill preview while the builder stays open. Compatible legacy saves retain their choices and IDs.

Every character view shares one frame: a header with the character and save status, and a navigation bar with the Dashboard, Spells (for casters), Shop, Inventory and Craft. The Shop buys and sells with a Loot switch, optional debt and a sell rate; the Inventory carries, stores and equips, including containers. Prepare spells, keep a spellbook and level a character up to 20. A multi-page guide at /guide/ explains every part of the app. At the table is a phone-first play sheet with a Roleplay view and a Combat view. Combat shows every weapon's attack and damage with rage, conditions, buffs and combat options already counted, a Draw button for carried weapons, rounds and durations with one Start my turn button, spells, special attacks, defense and movement. A per-character Settings page holds house rules and the option tap mode. Roleplay has skill totals that include active conditions and buffs, hit points with Adjust, daily feature uses, spell slots and prepared spells cast, consumables and items with uses, session notes and a Rest action that resets the day. Favorite skills show first there, on the Dashboard and in the skills editors. The Shop sells potions, scrolls and wands priced from a chosen spell and caster level, and the Inventory edits the uses of kits and wands. The Craft page makes potions, scrolls and wands with Brew Potion, Scribe Scroll and Craft Wand, and alchemical items with Craft (alchemy), as one project at a time that pays materials, logs work and takes the check total the player rolled. Casting spends the costly material components a spell names from the Inventory and checks the focus or divine focus it needs, with a clear warning and a Cast anyway override; Restore can give the materials back, and crafting uses the components a character carries. Each character chooses which rules sources it uses and can carry its own homebrew sources of items and boons whose effects count like catalog effects; a source can be turned off, exported to a file, imported, or copied from another character in the same browser. Every page works in light and dark; the Appearance setting in the character menu overrides the system theme. Catalog authors can write feat and item effects in YAML, including feature modifiers (uses, DC, values or notes on named features) and extra choices on a choice grant, and the dashboard reflects them.
