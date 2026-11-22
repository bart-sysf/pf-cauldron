# Core starter catalog

The game mechanics in this directory, including the concise original mechanical
summaries in `races.yaml` and `classes.yaml`, are Open Game Content under the
Open Game License version 1.0a. See [the included license](OGL-1.0a.txt), including
its Section 15 copyright notices.

Paizo deity names and descriptive references in `deities.yaml` are used under
[Paizo’s Community Use Policy](https://paizo.com/licenses/communityuse). The
application code, visual design and these deity references are outside the Open
Game Content designation. See the Community Use notice on the site’s Rules
sources and license page.

Mechanics were transcribed into a small level 1 subset on 2026-11-21 from the
legacy official Reference Document, hosted by Archives of Nethys:

- Races, ability adjustments, traits and languages: https://legacy.aonprd.com/coreRulebook/races.html
- Fighter numbers, class skills and features: https://legacy.aonprd.com/coreRulebook/classes/fighter.html
- Original Rogue numbers, class skills and features: https://legacy.aonprd.com/coreRulebook/classes/rogue.html
- Skill abilities and trained-only flags: https://legacy.aonprd.com/coreRulebook/skillDescriptions.html
- Feat categories, prerequisites and effects: https://legacy.aonprd.com/coreRulebook/feats.html
- General character creation rules: https://legacy.aonprd.com/coreRulebook/gettingStarted.html
- Ability generation, purchase costs and modifiers: https://legacy.aonprd.com/coreRulebook/gettingStarted.html#generating-ability-scores
- The nine alignments and one-step distance: https://legacy.aonprd.com/coreRulebook/additionalRules.html#alignment
- Source Open Content declaration and exact OGL text: https://legacy.aonprd.com/openGameLicense.html

`OGL-1.0a.txt` preserves the official page's license text and complete Section 15
notice list, with a final copyright notice for this catalog's original Open Game
Content. HTML markup is removed and HTML character entities are decoded; the
license wording is unchanged. The full notice list is retained even though this
starter uses only Core mechanics. The source declaration identifies the game
mechanics as Open Game Content and excludes the source's Product Identity.

Coverage: Human and Dwarf; original Fighter and Rogue at level 1; sixteen skills;
Dodge, Improved Initiative, Toughness and Iron Will; eight languages. Human bonus
languages are intentionally a subset. Context-sensitive racial and class benefits
are displayed separately from unconditional numeric totals. Dodge is represented
in the unequipped AC total; its dodge bonus is lost when denied Dexterity to AC.
Toughness is modeled at level 1 only. No equipment effects are calculated.

The separate `tests/fixtures/catalog/extension.yaml` is synthetic test content,
not an additional published feat. It demonstrates supported operations without
claiming a new source rule.

Ability generation uses the Core purchase costs for base scores 7–18:
−4, −2, −1, 0, 1, 2, 3, 5, 7, 10, 13 and 17 respectively. Fantasy budgets
are Low 10, Standard 15, High 20 and Epic 25. The rolled method uses six
independent sets of four six-sided dice, dropping each set's lowest die. Manual
entry accepts whole-number base scores 3–18. Racial adjustments apply after
generation. Ability modifiers use floor((final score − 10) / 2). Exact-budget
completion, saved assignments and cancellation are application behavior.

Alignment combines lawful/neutral/chaotic with good/neutral/evil, using “Neutral”
for the center. The catalog includes the twenty deities from the Pathfinder RPG
Core Rulebook’s Deities of Golarion table. Names, deity alignments and portfolios
were cross-checked against Archives of Nethys:
https://aonprd.com/DeitiesByGroup.aspx

For this builder, selecting a deity requires a character alignment within one
step of the deity’s alignment on either axis, following the Core cleric rule.
Deity, alignment and appearance have no effects on derived statistics.
