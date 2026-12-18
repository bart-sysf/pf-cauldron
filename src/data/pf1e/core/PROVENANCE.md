# Core Rulebook catalog

The Pathfinder First Edition mechanics in this directory are Open Game Content
under the Open Game License version 1.0a. This includes the original rules
summaries in the race, class, feat and choice files. The included license
preserves the official wording and complete Section 15 notice list, with a
final copyright notice for the catalog’s original Open Game Content.
[Open Game License and Section 15](OGL-1.0a.txt) · [Source declaration](https://legacy.aonprd.com/openGameLicense.html)

The application code is MIT-licensed (see `LICENSE`) and is not Open Game
Content; the visual design is outside the catalog’s Open Game Content
designation too. Deity names and references are not Open Game Content. They are
used under Paizo's Community Use Policy wherever they appear: the deity records
in `deities.yaml`, deity prerequisites on traits and feats, the deity lists of
the APG subdomains (`../apg/subdomains.yaml`), and the Harrow deck in
`../ue/items-gear.yaml`, and the Inner Sea Gods deity records in
`../inner-sea-gods/deities.yaml`. The twenty existing deity records
were cross-checked for alignment, portfolio, domains and favored weapon against
Archives of Nethys. Cleric eligibility and choices use the one-step alignment
rule, the deity's domains and the character's alignment. The class also allows
a GM-approved divine concept with compatible domains.
[Paizo Community Use Policy](https://paizo.com/licenses/communityuse) · [Archives of Nethys deity index](https://aonprd.com/DeitiesByGroup.aspx) · [Cleric rules](https://legacy.aonprd.com/coreRulebook/classes/cleric.html#domains)

## Character and advancement rules

- Race data covers all seven Core Rulebook races, including ability adjustments,
  starting and bonus languages, size and racial traits. Half-Elf and Half-Orc
  each have their own adjustment choice. Gnome Obsessive and Half-Elf
  Adaptability have their own skill choices. The Human and Half-Elf bonus
  language list uses eligible languages in the active catalog.
  [Core races](https://legacy.aonprd.com/coreRulebook/races.html)
- Level rows track named features and spell access at their owning class level.
  Character level controls general feats, ability increases and maximum skill
  ranks. Base attack bonus and base saves use each class’s cumulative values and
  add across classes. Hit points use the starting maximum or the later recorded
  die result plus Constitution, with a minimum of one HP per level. Eligible
  favored class levels add the recorded reward.
  [Character advancement](https://legacy.aonprd.com/coreRulebook/classes.html#character-advancement) · [Constitution](https://legacy.aonprd.com/coreRulebook/gettingStarted.html#constitution-con)
- Skills use the Core governing abilities, class lists, trained-only flags and
  individual specialties. The class skill bonus requires at least one rank.
  Feats use Core names, categories, prerequisites and passive effects where the
  sheet has a corresponding statistic. Toughness uses its total Hit Dice
  scaling. Dodge’s AC bonus applies while the character retains Dexterity to AC.
  [Skill acquisition](https://legacy.aonprd.com/coreRulebook/usingSkills.html) · [Skill descriptions](https://legacy.aonprd.com/coreRulebook/skillDescriptions.html) · [Craft](https://legacy.aonprd.com/coreRulebook/skills/craft.html) · [Profession](https://legacy.aonprd.com/coreRulebook/skills/profession.html) · [Core feats](https://legacy.aonprd.com/coreRulebook/feats.html)
- Ability generation uses the Core purchase costs for base scores 7–18.
  Low, Standard, High and Epic budgets are 10, 15, 20 and 25. The rolled method
  uses six independent sets of four six-sided dice and drops each set’s lowest
  die. Manual entry accepts whole base scores 3–18. Racial adjustments apply
  after generation. Modifiers use the rounded-down value of (score - 10) ÷ 2.
  Exact-budget completion, saved assignments and cancellation are application
  behavior. [Ability generation](https://legacy.aonprd.com/coreRulebook/gettingStarted.html#generating-ability-scores)
- Alignment uses the lawful, neutral and chaotic axis and the good, neutral and
  evil axis, with Neutral at the center. [Alignment](https://legacy.aonprd.com/coreRulebook/additionalRules.html#alignment)

Agile Maneuvers uses Dexterity for CMB, and Intimidating Prowess adds Strength to Intimidate.

## Passive magic items reprinted in Ultimate Equipment

`items-magic.yaml` holds 19 passive worn items that the Core Rulebook prints and
Ultimate Equipment reprints: 15 rings of energy resistance (minor, major and
greater for acid, cold, electricity, fire and sonic), goggles of minute seeing,
goggles of night, the vest of escape and the periapt of health. Prices use the
full item entries. Each rules summary is original text. Charged, command-word and
slotless items are left out.
[Core rings](https://legacy.aonprd.com/coreRulebook/magicItems/rings.html) · [Core wondrous items](https://legacy.aonprd.com/coreRulebook/magicItems/wondrousItems.html) · [UE rings](https://legacy.aonprd.com/ultimateEquipment/ringsRodsStaves/rings.html) · [UE eyes](https://legacy.aonprd.com/ultimateEquipment/wondrousItems/eyes.html) · [UE chest](https://legacy.aonprd.com/ultimateEquipment/wondrousItems/chest.html) · [UE neck](https://legacy.aonprd.com/ultimateEquipment/wondrousItems/neck.html)

## Companions

`companions.yaml` holds the 18 Core animal companions (including the ranger's
dire rat) and the 11 Core familiars. Each entry is the base stat block; the
engine derives hit dice, saves, natural armor and attacks from the owner's
level. Sources (Open Game Content): the Core Rulebook animal companion and
familiar rules and the Bestiary stat blocks for the familiars and the dire rat.
[Animal companions](https://www.d20pfsrd.com/classes/core-classes/druid/animal-companions/) · [Familiars](https://www.d20pfsrd.com/classes/core-classes/wizard/familiar/) · [Bestiary animals](https://www.d20pfsrd.com/bestiary/monster-listings/animals/)

## Class and choice sources

Class progressions and the class-owned choice pools and prerequisites come from
the original Core class tables and rules sections. The prose in the catalog
summarizes when selected abilities apply. Stat and skill totals use the effects
the sheet can calculate from the character's saved choices.

| Class and source | Choice and progression data |
| --- | --- |
| [Barbarian](https://legacy.aonprd.com/coreRulebook/classes/barbarian.html) | Rage powers, gated powers and stackable selections |
| [Bard](https://legacy.aonprd.com/coreRulebook/classes/bard.html) | Versatile Performance specialties, spells per day and spells known |
| [Cleric](https://legacy.aonprd.com/coreRulebook/classes/cleric.html) | Domains, channel polarity, spells per day and domain slots |
| [Druid](https://legacy.aonprd.com/coreRulebook/classes/druid.html) | Nature bond, domain or animal companion, spells per day |
| [Fighter](https://legacy.aonprd.com/coreRulebook/classes/fighter.html) | Combat bonus feats, replacement levels and weapon training groups |
| [Monk](https://legacy.aonprd.com/coreRulebook/classes/monk.html) | Bonus feat pools, flurry, unarmed damage, AC and speed progressions |
| [Paladin](https://legacy.aonprd.com/coreRulebook/classes/paladin.html) | Mercies, divine bond, mount and delayed casting |
| [Ranger](https://legacy.aonprd.com/coreRulebook/classes/ranger.html) | Favored enemies and terrains, combat styles, hunter’s bond and delayed casting |
| [Rogue](https://legacy.aonprd.com/coreRulebook/classes/rogue.html) | Talents, advanced talents and their dependencies |
| [Sorcerer](https://legacy.aonprd.com/coreRulebook/classes/sorcerer.html) | Bloodlines, ancestry, bloodline feats and spells, spells per day and spells known |
| [Wizard](https://legacy.aonprd.com/coreRulebook/classes/wizard.html) | Arcane school, opposition, bond, familiars, spells per day and spellbook access |

`spells.yaml` uses the Core spell lists and spell stat blocks for stable spell
IDs, names, eligible class levels, schools and descriptors. The individual
spell entries explain effects and descriptors that depend on a casting choice.
`spell-grants.yaml` maps domain spells by spell level and bloodline spells by
sorcerer class level. The domain list includes 33 Core domains. The bloodline
list includes 10 Core bloodlines. Schools and bloodlines have access rules in
their individual class sections.
[Core spell lists](https://legacy.aonprd.com/coreRulebook/spellLists.html) · [Spell index](https://legacy.aonprd.com/coreRulebook/spellIndex.html) · [Magic and bonus slots](https://legacy.aonprd.com/coreRulebook/magic.html)

The sheet records rules that affect persistent character totals and choices.
Notes describe combat-only modifiers, equipment-dependent benefits, daily
selections, ability uses and immunities. Spell progression records access and
selected spells for future preparation support. Daily preparation, spent slots,
casting and resolution are outside the sheet’s scope.

Equipment facts: a sale pays half the listed price, except trade goods, which
sell at full value ([Core Rulebook, Selling](https://aonprd.com/Rules.aspx?ID=109)).
Container capacities are guide text from the Ultimate Equipment item pages:
backpack about 2 cubic feet, belt pouch 100–200 coins or two apples, sack about
4 cubic feet, basket about 2 cubic feet, small chest 2 cubic feet, bucket 1–2
gallons, barrel none ([Misc. equipment](https://aonprd.com/EquipmentMiscDisplay.aspx?ItemName=Backpack%20(common))).
Saddlebags hold 20 lb per side, 40 lb in all, and cost 4 gp and weigh 8 lb
(Core Rulebook p.159; Ultimate Equipment p.81). Only the saddlebags capacity is enforced.

Catalog extension fixtures use synthetic sources to exercise references and
advancement grants.

Spell texts (`texts/spells.yaml`): the casting time, components, range, target,
area, effect, duration, saving throw, spell resistance and description of all 623
Core spells come from the Core Rulebook spell pages on the legacy PRD at
legacy.aonprd.com (https://legacy.aonprd.com/coreRulebook/spellIndex.html),
collected 2026-11-25. Open Game Content under the OGL 1.0a. The file loads on the
Spells tab only and is not part of the eager catalog.

The Core race traits Obsessive, Adaptability, Bonus feat and Skilled are listed as features so alternate racial traits can replace them.

## Wondrous items

`items-wondrous.yaml` contains 232 wondrous item records owned by
Core Rulebook, including separate entries for printed price variants.
The rules notes are original text.
[Core Rulebook wondrous items](https://legacy.aonprd.com/coreRulebook/magicItems/wondrousItems.html)

## Magic rings

`items-rings.yaml` adds 31 ring records from the workspace magic ring ledger (2026-12-02), using original rules summaries and printed variant and pair prices. Existing IDs and owners remain unchanged. Core and APG rings are reprinted in UE; Ring of Maniacal Devices remains UE-owned with an APG reprint. Ring of Continuation uses Paizo’s corrected 10-minutes-per-level threshold. Only the five listed passive bonuses and three configured powers are automated; other mechanics remain reference notes for play at the table.

## Magic staves

`items-staves.yaml` adds 20 Core staves. `items-activated.yaml` retains Staff of Transmutation and its Blink outcome while adding its other five spells. Ultimate Equipment reprints all 21 records. Spell summaries use the catalog spell records and the staff ledger's prices, powers and timers. Staff of the Magi is deferred to artifacts.

## Magic rods

`items-rods.yaml` adds 18 ordinary rods. `items-metamagic-rods.yaml` adds 18 metamagic rods. Ultimate Equipment reprints both sets at the same prices. Absorption tracks spell levels at the table pending spell storage support, and the Python's snake is deferred to companion work.

## Specific magic weapons

`items-specific-weapons.yaml` adds 30 Core specific weapons and ammunition from the workspace weapon ledger (2026-12-02), with original summaries. Each record copies its base weapon and carries its fixed enhancement, special abilities and material, so it can't be customized and sells for its printed price. Ultimate Equipment reprints all 30 at the same prices. The holy avenger attacks as +5 holy only for a character with paladin levels and as a +2 cold iron longsword otherwise; the dwarven thrower is +3 returning for a dwarf. The luck blade uses the 3-wish price (142,960 gp) from the Ultimate Equipment table. The sword of life stealing's black iron is description only. Masterwork silver daggers and masterwork cold iron longswords are customization builds; their customized prices match the table.

## Specific magic armor and shields

`items-specific-armor.yaml` adds 6 Core specific armors, 5 specific shields and two named builds from the workspace armor ledger (2026-12-02), with original summaries. A nonmagical item gets a record only when its printed name differs from the name customization gives it: Elven chain (mithral chainmail) and Dwarven plate (adamantine full plate) qualify, while the mithral shirt, dragonhide plate, adamantine breastplate and the darkwood, mithral and living steel shields stay customization builds. Each record copies its base armor or shield and carries its fixed enhancement, special abilities, material, spikes and printed statistics, so it can't be customized and sells for its printed price. `items-activated.yaml` keeps Mithral full plate of speed under its ID as +1 mithral full plate with its haste pool. Mithral's −3 armor check penalty now includes its masterwork point, so the computed statistics match the printed ones. Ultimate Equipment reprints all 14 records. Price parity: Dwarven plate matches adamantine full plate (16,500 gp), but Elven chain (5,150 gp) costs more than mithral chainmail (4,150 gp).

## Mounts, tack and transport

`items-mounts.yaml` adds the 28 Core rows of the "Mounts and Related Gear" and "Transport" tables, collected on 2026-12-03 from the [Core equipment chapter](https://legacy.aonprd.com/coreRulebook/equipment.html), with original notes. `saddlebags` in `items-gear.yaml` moves to the tack section. `services.yaml` adds stabling. Core prints "—" as the weight of an animal, so each animal record uses the Ultimate Equipment weight. Every live animal has an `animal` block. A mount or pack animal carries its size, Strength, speeds and rider sizes from its Bestiary stat block, and its carrying capacity uses the Core [carrying capacity](https://legacy.aonprd.com/coreRulebook/additionalRules.html#carrying-capacity) size multipliers for quadrupeds and bipeds. Cauldron uses the Bestiary light horse's Strength 16, although the Core Mounts and Vehicles table lists a medium load (175–525 lb.) that fits Strength 14. Donkeys and mules use pony statistics. Pack animals and land vehicles are carriers: gear put on them leaves the character's load. The rider's own weight is not added to a mount's load, and a barded animal's "only its rider and saddlebags" rule stays in the guide.

Barding is a customization of any armor that can be customized: twice the armor price and its weight for a Medium mount, four times the price and twice the weight for a Large one. Masterwork, material and magic costs don't scale, as in "Armor for Unusual Creatures". Ships and other water vessels are bought but carry no gear.

## Poisons

`items-poisons.yaml` adds 34 poisons from the "Sample Poisons" table, collected on 2026-12-03 from the [Core glossary](https://legacy.aonprd.com/coreRulebook/glossary.html#poison), with the Afflictions rules for doses, frequency and cure. Green prismatic poison is a spell effect with no price, so it has no record. Each record is `section: poison`, weighs 0, is consumable, can be crafted with Craft (alchemy) at the poison's DC, and carries a `poison` block: type, DC, onset, save frequency, number of saves, consecutive saves to cure, the effect and its ability or hit point damage. The Shop and Inventory show that block instead of a note. Core prints Oil of taggit's onset as "min." and Small centipede poison's cure as "save"; these records use the Ultimate Equipment values, 1 minute and 1 save. Ultimate Equipment adds confusion for 1 round to Bloodroot, which its note says.

## Item activations, batch 1

Activated powers were added on 2026-12-04 to existing records, following the workspace item activations batch 1 ledger, which re-read the rules from the legacy PRD on 2026-12-03. Records, prices and notes are unchanged. `item-abilities.yaml` adds the animated and dancing powers.

## Animal domain companions

`class-choice-grants.yaml` adds the Animal domain companion: a cleric with the Animal domain chooses one at cleric level 4, and a druid whose nature bond is the Animal domain at druid level 4, as a druid three levels lower ([Animal domain](https://aonprd.com/DomainDisplay.aspx?ItemName=Animal)). Companion levels from different classes stack, and a character keeps one companion. `class-choice-options-companions.yaml` offers the 17 Core species the druid can choose (every Core animal except the ranger-only dire rat). It is generated by `features/cauldron-companion-catalog/gen-companion-options.cjs` in the workspace.

`languages.yaml` entries carry `spokenBy` and `summary` text; the summaries are original Cauldron text.

`classes.yaml` and `features-classes.yaml` hold the Core Rulebook Arcane Trickster prestige class ([Arcane Trickster](https://legacy.aonprd.com/coreRulebook/prestigeClasses/arcaneTrickster.html)) with original feature summaries.

Item effects in this directory follow the item notes (the audit ledger rows); no new source text was added.

`lasting-spells.yaml` is derived from the spell texts in `texts/spells.yaml` of this source: durations, damage and save lines of spells that stay on the battlefield.

Weapon property and item numbers (weapon properties with effects and tags, Defending and Guardian, strike enhancement, weapon fields) follow the item notes (the audit ledger rows); no new source text was added.

Item spell and armor numbers (spell-modifier effects, Ring of wizardry, armor adjustments, Armor ointment, Mantle of immortality) follow the item notes (the audit ledger rows); no new source text was added.
