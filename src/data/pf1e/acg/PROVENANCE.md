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

## Shaman

Collected 2026-12-17 from the Archives of Nethys pages for the
[Shaman](https://aonprd.com/ClassDisplay.aspx?ItemName=Shaman),
its [spirits](https://aonprd.com/ShamanSpirits.aspx) (one page each at
`https://aonprd.com/ShamanSpiritDisplay.aspx?ItemName=<Spirit>`), its
[hexes](https://aonprd.com/ShamanHexes.aspx), the
[shaman spell list](https://aonprd.com/Spells.aspx?Class=Shaman) and the
[Extra Hex](https://aonprd.com/FeatDisplay.aspx?ItemName=Extra%20Hex) feat.
Summaries and notes are original wording.

- `classes-shaman.yaml` contains the Shaman, levels 1 to 20.
- `spell-levels-shaman.yaml` gives the 354 catalog spells on the shaman list their
  shaman level.
- `spell-grants-shaman.yaml` contains the nine spirit magic spells of each of the
  ten spirits.
- `class-choice-grants-shaman.yaml` contains the spirit, spirit animal and hex grants.
- `class-choice-options-shaman.yaml` contains the ten spirits, the 12 general hexes,
  the 49 spirit hexes and the 11 Core familiar copies of the spirit animal. The
  Advanced Player's Guide and Ultimate Magic keep the Witch Hex options and the
  familiar copies of their own books, and the Ultimate Wilderness keeps its 57 copies.
- `features-shaman.yaml` contains the class features, the hex features and the
  spirit abilities, greater, true and manifestation abilities and animal notes.
- `favored-class-options.yaml` contains the favored class options for the seven
  Core races.

### Deferred entries

| Entry | Reason |
| --- | --- |
| The 313 shaman-list spells with no catalog record (below) | No spell record in the catalog |
| Spirits from later books: Ancestors, Dark Tapestry, Frost, Mammoth, Slums, Tribe, Wood | Their sources are not in Cauldron |
| Hexes from later books: Draconic Resilience, Intimidating Display, Silkstring Snare, Wings | Their sources are not in Cauldron |
| Shaman archetypes | Class options wave |
| Metamagic on spirit magic, and a lower-level spirit magic spell in a higher slot | Not tracked |
| Rules that change no number on the sheet: Arcane Enlightenment, Fluid Magic, Friend to Animals' spontaneous summoning, Crashing Waves, Vortex Spells, Guiding Star, Enhanced Cures, Secret's bonus metamagic feat, Battle Master's bonus feats, the bonus feats in Extra Hex and the Witch Hex text, the true-ability spell-likes and every manifestation except fixed resistances, immunities and Heavens' save bonus | The summaries state the rule |

### Notes

- A spirit's feature records name the spirit option as their source. The level
  that applies is the full Shaman level: the main spirit's ability from 1st, greater
  from 8th, true from 16th and manifestation from 20th, and the wandering
  spirit's ability from 4th, greater from 12th and true from 20th. The
  wandering spirit never adds its manifestation, its spirit animal bonus or its hexes.
- The Air Barrier hex uses the state `shaman-air-barrier`, because the Oracle's
  Air Barrier revelation already holds `air-barrier`.
- The Witch Hex options apply the Witch hex records through `featuresOf`, so no
  Witch record changes.
- The Poison Steep option carries the Witch's rule in its note and has no
  prerequisite, so the Shaman hex list stays at 17 Witch Hex options without
  restriction.

### Shaman list spells not in the catalog

| Level | Spells |
| --- | --- |
| 0 |  |
| 1 | Alleviate Addiction, Antitoxin Touch, Aspect of the Nightingale, Barbed Chains, Blend with Surroundings, Burning Sands, Cheetah's Sprint, Coward's Cowl, Dancing Darkness, Darting Duplicate, Detect Charm, Discern Next of Kin, Dream Feast, Ears of the City, Endothermic Touch, Gentle Breeze, Gorum's Armor, Grasping Corpse, Hairline Fractures, Haze of Dreams, Heightened Awareness, Hex Vulnerability, Illusory Crowd, Incessant Buzzing, Instant Clot, Itching Curse, Mindlink, Monkey Fish, Nature's Paths, Pesh Vigor, Planar Orientation, Poisoned Egg, Positive Pulse, Preserve, Punishing Armor, Read Weather, Resist Starvation, Scarify, Secret Sign, Sense Spirit Magic, Shadow Trap, Skim, Skin Tag, Spirit Call, Spirit Share, Strand of the Tangled Knot, Thorn Javelin, Touch of Blindness, Twisted Futures, Unbreakable Heart, Waterproof, Wave Shield |
| 2 | Alluring Spores, Amplify Stench, Animal Purpose Training, Beastspeak, Beloved of the Forge, Blessing of Liberty, Bone Fists, Buoyancy, Burdened Thoughts, Calm Spirit, Celestial Companion, Contact Entity I, Curse of Keeping, Curse Terrain, Lesser, Dousing Rain, Dream Shield, Enshroud Thoughts, Extreme Buoyancy, Fear the Sun, Flickering Lights, Focused Scrutiny, Garrulous Grin, Harmless Form, Harvest Season, Healing Token, Huntmaster's Spear, Insect Scouts, Invigorating Poison, Lead Anchor, Life Pact, Locate Portal, Mage's Crawl Space, Mindshock, Mortal Terror, Necrostasis, Neutral Buoyancy, Night Blindness, Overstimulate, Pale Flame, Pinecone Bomb, Plant Voice, Protection from Spores, Quick Change, Radiation Ward, Raven's Flight, Reinvigorating Wind, Rock Whip, Scale Spikes, Secret Speech, Sense Fear, Shared Sacrifice, Shield Companion, Shield Of Shards, Sickening Entanglement, Solidify Earth, Spindrift Spritz, Spiritual Squire, Spore Burst, Stabilize Pressure, Storm Sight, Sun's Disdain, Suppress Charms and Compulsions, Touch of Bloodletting, Undeath Sense, Unsettling Presence, Venomous Bite, Wicker Horse, Wild Instinct |
| 3 | Air Breathing, Akashic Communion, Anchored Step, Aquatic Trail, Assume Appearance, Aura Sight, Burning Entanglement, Carrying Wind, Clear Grove, Contact Entity II, Contact High, Create Soul Gem, Curse of Befouled Fortune, Cursed Treasure, Detoxify, Draconic Malice, Ectoplasmic Snare, Fair is Foul, Final Sacrifice, Flesh Puppet, Font of Spirit Magic, Free Spirit, Hag's Seasoning, Harrowing, Healing Leak, Hex Glyph, Hollow Blades, Horrifying Visage, Irregular Size, Jealous Rage, Knell of the Depths, Life Current, Lover's Vengeance, Mantle of Calm, Mind Maze, Mindlocked Messenger, Motes of Dusk and Dawn, Nauseating Trail, Pierce Disguise, Polymorph Familiar, Pressure Adaptation, Qlippoth Appearance, Quell Energy, Revenant Armor, Scale Spikes, Greater, Shadowmind, Shield of Darkness, Shroud of Innocuity, Sky Swim, Speak with Haunt, Spectral Scout, Spotlight, Stench of Prey, Stricken Heart, Sylvan Hideaway, Thorny Entanglement, Toxic Rupture, Transfer Regeneration, Trial of Fire and Acid, Unlife Current, Venomous Promise, Wall of Mist, Wall of Split Illumination, Woodland Rune |
| 4 | Adjustable Polymorph, Air Geyser, Anti-Incorporeal Shell, Assume Appearance, Greater, Bit of Luck, Bloody Arrows, Borrow Corruption, Brightest Light, Charon's Dispensation, Claim Identity, Concealed Breath, Curse of Burning Sleep, Curse of Dragonflies, Curse Terrain, Flame Steed, Flaming Aura, Flesh Puppet Horde, Frigid Souls, Frosty Aura, Globe of Tranquil Water, Hunger for Flesh, Innocuous Shape, Instant Restoration, Life Blast, Malediction, Masochistic Shadow, Mischievous Shadow, Persistent Vigor, Phantasmal Reminder, Poisonous Cloud, Positive Pulse, Greater, Protection from Natural Attacks, Repugnant Taste, Rigor Mortis, Rising Water, Rope Tornado, Sessile Spirit, Slowing Mud, Soul Vault, Speak with Plane, Spellcurse, Spindrift Spritz, Mass, Spirit-Bound Blade, Sword to Snake, Thirsting Entanglement, Torpid Reanimation, Transplant Visage, Umbral Infusion, Wall of Brine, Watchful Animal, Wave Form |
| 5 | Alaznist's Jinx, Ancestral Memory, Awaken the Devoured, Ban Corruption, Befuddled Combatant, Bind Sage, Blood Tentacles, Blood Ties, Call Spirit, Cold Iron Fetters, Contact Entity III, Curse of Unexpected Death, Dahak's Release, Darkvault, Empathy Conduit, Feast on Fear, Hex Glyph, Greater, Hunter's Blessing, Imbue Hex, Mantle of the Magic Warriors, Pernicious Pranksters, Release the Hounds, Shadow Endurance, Shroud of Darkness, Siege Scatter, Soulswitch, Summon Kami, Sun's Disdain, Mass, Surface Excursion, Touch of Slumber, Vengeful Stinger, Vile Dog Transformation |
| 6 | Alleviate Corruption, Awaken Construct, Balance of Suffering, Baleful Shadow Transmutation, Besmara's Grasping Depths, Betraying Sting, Claim Identity, Greater, Cruel Jaunt, Curse Terrain, Greater, Flash Flood, Flesh Wall, Green Caress, Janni's Jaunt, Metabolic Molting, Primal Regression, Redcap's Touch, Shadow Transmutation, Speak with Soul, Summon Flight of Eagles, Summon Laborers, Withdraw Affliction, Wither Limb |
| 7 | Contact Entity IV, Fairy Ring Retreat, Frost Mammoth, Grim Stalker, Hunger for Flesh, Mass, Morning Sun, Planar Refuge, Plundered Power, Seismic Fissure, Soul Transfer, Speak with Waves, Umbral Strike, Verminous Transformation, Vision of Lamashtu |
| 8 | Curse Terrain, Supreme, Entomb, Phasic Challenge, Soulseeker, Symbol of Dispelling |
| 9 | Curse of Fell Seasons, Judgment Undone, Parasitic Soul, Rival's Weald, Shadow Transmutation, Greater |
