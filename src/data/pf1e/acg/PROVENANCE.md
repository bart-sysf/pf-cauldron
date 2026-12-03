# Advanced Class Guide catalog

The Pathfinder First Edition mechanics in this directory are Open Game Content
under the Open Game License version 1.0a. They come from Paizo's Pathfinder RPG
Advanced Class Guide, 2014 (PZO1129). See the Advanced Class Guide entry in
Section 15 of the [Open Game License](../core/OGL-1.0a.txt).

Collected 2026-12-03 from the Archives of Nethys pages for the
[Investigator](https://aonprd.com/ClassDisplay.aspx?ItemName=Investigator),
its [talents](https://aonprd.com/InvestigatorTalents.aspx) and the
[Empiricist](https://aonprd.com/ArchetypeDisplay.aspx?FixedName=Investigator%20Empiricist),
cross-checked against the d20pfsrd investigator pages. Summaries and notes are
original wording.

- `classes-investigator.yaml` contains the Investigator, levels 1 to 20. Extracts
  use the alchemist formula list through `casting.spellList: alchemist`.
- `features-investigator.yaml` contains the class features, the Empiricist
  features and the talents that change the sheet or show a DC.
- `class-choice-grants-investigator.yaml` contains the investigator talent
  grant. The loader generates the archetype grant.
- `class-choice-options-investigator.yaml` contains the 28 Advanced Class Guide
  talents, eight alchemist discoveries, nine rogue talents and the Empiricist.
  Discoveries and rogue talents turn on the existing Advanced Player's Guide and
  Core feature records at investigator level.
- `feats.yaml` contains Extra Inspiration and Extra Investigator Talent.
- `favored-class-options.yaml` contains the favored class options for the seven
  Core races.

## Deferred entries

| Entry | Reason |
| --- | --- |
| Other Investigator archetypes | Class options wave |
| Investigator talents from later books (33) | Class options wave |
| Alchemist discoveries *mutagen* and *poison conversion* | No discovery record in the catalog |
| Rogue talents with no catalog record (30): assault leader, black market connections, camouflage, canny observer, charmer, coax information, combat swipe, convincing lie, cunning trigger, deft palm, expert leaper, fast fingers, fast getaway, fast picks, firearm training, guileful polyglot, grit, hard to fool, hold breath, honeyed words, iron guts, lasting poison, nimble climber, peerless maneuver, quick disguise, quick trapsmith, rope master, strong stroke, terrain mastery, wall scrambler | Class options wave |
| Amateur Investigator feat | Needs a second inspiration source |
| Favored class options for non-Core races | Not in scope |

## Notes

- The Empiricist replaces swift alchemy with unfailing logic for the whole
  ability, as its 16th-level paragraph states.
- Inspiration dice are rolled by the player. Cauldron tracks the pool, the cost
  and the skills where it is free.
