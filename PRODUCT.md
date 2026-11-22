# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Pathfinder First Edition players building a basic level 1 character and contributors extending the starter catalog.

## Product Purpose

Players can create a level 1 character through skippable guided steps, review the whole character on a dashboard, edit any section, save and reopen it. Contributors can add a catalog entry in YAML using existing rules and see it work in the builder.

## Operating Context

The first milestone runs on localhost. A browser origin holds one editable character in IndexedDB. A player confirms before replacing a saved draft.

## Capabilities and Constraints

The Core starter catalog offers Human, Dwarf, Fighter and Rogue. The builder covers six scores, level 1 skills, feats, languages, and a favored class benefit. The dashboard derives basic statistics for an unequipped character, displays partial results, and links unresolved choices to their controls. Ability generation offers point buy, 4d6 drop lowest and manual entry; race adjustments apply to generated base scores. Identity includes all nine alignments and optional appearance details with no mechanical effects.

The wizard follows Character information → Ability scores → Class and favored benefit → Skills → Languages → Feats and other choices → Dashboard. Players can leave inputs incomplete and edit sections in any order. Reopening a save lands on the dashboard, and Resume creation preserves the intentional wizard position or opens the earliest unresolved section after the sequence ends. Section URLs support reload and browser history while sharing one draft and save queue. Existing compatible saves retain their choices and reopen with manual ability generation.
