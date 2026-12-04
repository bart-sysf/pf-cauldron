# Cauldron specific weapon ledger

Companion to the [specific weapons spec](../cauldron-specific-weapons.md). These are the implementation values. Prices are in gp; author them in cp (× 100). [Core](https://legacy.aonprd.com/coreRulebook/magicItems/weapons.html) · [APG](https://legacy.aonprd.com/advancedPlayersGuide/magicItems/weapons.html) · [UE table and entries](https://legacy.aonprd.com/ultimateEquipment/magicArmsAndArmor/specificMagicWeapons.html) · [UI weapons (d20pfsrd)](https://www.d20pfsrd.com/magic-items/magic-weapons/specific-magic-weapons/)

## Counts and ownership

- UE prints 93 price rows. 4 are nonmagical builds that customization already makes, so they get no ID. Of the other 89, 30 are Core, 15 APG and 3 UC (the existing `tracer-bullet` and two burrowing bullets), and 41 are new in UE. UI adds 6 weapons. The Launcher of Distraction waits for the heavy wrist launcher in the mundane equipment spec. That gives **94 new IDs**: Core 30, APG 15, UC 2, UE 41 and UI 6. `ue/reprints-weapons.yaml` lists the 48 Core, APG and UC IDs, including `tracer-bullet`.
- **Weapon notation.** Each weapon is written as `<base id> +E[/+E2] [ability, …] {material}`.
  - The record copies every field of the base weapon (or base ammunition) except `id`, `name`, `price`, `weight` and `note`.
  - It sets `fixed: { enhancement: E, abilities, material, second: { enhancement: E2 } }`, with `second` only for double weapons.
  - Ammunition records are `type: ammunition`, `bundle: 1`, `countsAs: <base ammo id>`, with `firearm: { kind: early }` for bullets, like `tracer-bullet`.
  - `bane(x)` sets `fixed.choices: { bane: x }`. A qualifier in brackets goes in the note, for example `bane(humanoid)[giant]`.
- **Wielder and situational rules.** `W:` rows become `fixed.wielder` entries, and `N:` rows become `fixed.notes` shown on the attack line.
- **Powers.** Powers use the rods ledger convention:
  - "N/day" is a `<power>-uses` resource with `{ kind: uses, capacity: N, reset: rest }`.
  - A "never" pool is `reset: never`.
  - Placement is `wielded`, or `held` for a weapon that isn't wielded as one.
  - Outcomes without an effect have `effects: []`, and a single outcome uses ID `cast`.
  - Effects are self reminders `{ target: self, label, duration, clock: owner-round, expiry: [end-encounter] }`.
  - The player reports every roll.

## Core Rulebook (`core`)

| Weapon | ID | Price | Wt | Build | Powers and rules |
| --- | --- | ---: | ---: | --- | --- |
| Sleep arrow | `sleep-arrow` | 132 | 0.1 | `arrows` +1 | Note: nonlethal; DC 11 Will or asleep. |
| Screaming bolt | `screaming-bolt` | 267 | 0.1 | `crossbow-bolts` +2 | Note: enemies within 20 ft of the path, DC 14 Will or shaken. |
| Javelin of lightning | `javelin-of-lightning` | 1,500 | 2 | `javelin` (no enhancement, `consumable: true`) | `bolt` "Lightning bolt" standard, `consume: true` → `cast`. Rules: 5d6 electricity, DC 14 Reflex half. |
| Slaying arrow | `slaying-arrow` | 2,282 | 0.1 | `arrows` +1 | Note: keyed creature type chosen when found; DC 20 Fortitude or 50 damage. |
| Slaying arrow, greater | `slaying-arrow-greater` | 4,057 | 0.1 | `arrows` +1 | Note: as slaying arrow; DC 23 or 100 damage. |
| Shatterspike | `shatterspike` | 4,315 | 4 | `longsword` +1 | N: "+4 on sunder with Improved Sunder; damages weapons up to +4". |
| Dagger of venom | `dagger-of-venom` | 8,302 | 1 | `dagger` +1 | `poison` "Poison" free, trigger "You hit this round", 1/day → `cast`. Rules: poison, DC 14. |
| Trident of warning | `trident-of-warning` | 10,115 | 4 | `trident` +2 | Note: detects aquatic predators within 680 ft. |
| Assassin's dagger | `assassins-dagger` | 10,302 | 1 | `dagger` +2 | N: "+1 DC to death attacks". |
| Shifter's sorrow | `shifters-sorrow` | 12,780 | 10 | `two-bladed-sword` +1/+1 {alchemical-silver} | N: "+2d6 vs shapechangers; DC 15 Will or revert". |
| Trident of fish command | `trident-of-fish-command` | 18,650 | 4 | `trident` +1 | `command` "Charm aquatic animals" standard, 3/day → `cast`. Rules: up to 14 HD, DC 16 Will. |
| Flame tongue | `flame-tongue` | 20,715 | 4 | `longsword` +1 [flaming-burst] | `ray` "Fiery ray" standard, 1/day → `cast`. Rules: 30 ft, ranged touch, 4d6 fire. |
| Luck blade (0 wishes) | `luck-blade-0` | 22,060 | 2 | `short-sword` +2 | `heldEffects` saves +1 luck. `good-fortune` "Good fortune" immediate, 1/day → `cast`. |
| Sword of subtlety | `sword-of-subtlety` | 22,310 | 2 | `short-sword` +1 | N: "+4 attack and damage on sneak attacks". |
| Sword of the planes | `sword-of-the-planes` | 22,315 | 4 | `longsword` +1 | N: "+2 on elemental planes or vs their natives, +3 Astral/Ethereal, +4 other planes or vs outsiders". |
| Nine lives stealer | `nine-lives-stealer` | 23,057 | 4 | `longsword` +2 | Resource `lives: { kind: uses, capacity: 9, reset: never }`. `steal` "Steal a life" trigger "Confirmed critical hit" → `slain` (spend 1), `resisted` (spend 0). Note: evil; good wielders gain 2 negative levels. |
| Oathbow | `oathbow` | 25,600 | 3 | `composite-longbow` +2 (strength rating 2) | `oath` "Swear an oath" free, 1/day → `cast` "Sworn enemy" `{ kind: rounds, rounds: 100800 }`, expiry `[dismiss]`. N: "vs sworn enemy +5, +2d6, ×4 crit; masterwork vs others". |
| Sword of life stealing | `sword-of-life-stealing` | 25,715 | 4 | `longsword` +2 | Note: black iron, descriptive only; a critical hit bestows a negative level and grants 1d6 temporary hp. |
| Mace of terror | `mace-of-terror` | 38,552 | 8 | `heavy-mace` +2 | `terror` "Terror" standard, 3/day → `cast`. Rules: 30-ft cone fear, DC 16 Will partial. |
| Life-drinker | `life-drinker` | 40,320 | 12 | `greataxe` +1 | N: "2 negative levels per hit; wielder gains 1 for 1 hour". |
| Sylvan scimitar | `sylvan-scimitar` | 47,315 | 4 | `scimitar` +3 | N: "outdoors in temperate climate: Cleave and +1d6". |
| Rapier of puncturing | `rapier-of-puncturing` | 50,320 | 2 | `rapier` +2 [wounding] | `puncture` "Puncture" standard, 3/day → `cast`. Rules: touch attack, 1d6 Con damage. |
| Sun blade | `sun-blade` | 50,335 | 2 | `bastard-sword` +2 | N: "+4 vs evil; double damage vs undead; wielded as a short sword". `sunlight` "Sunlight" standard, 1/day → `cast` "Sunlight" `{ kind: rounds, rounds: 20 }`. |
| Frost brand | `frost-brand` | 54,475 | 8 | `greatsword` +3 [frost] | N: "absorbs the first 10 fire damage per round". `dispel` "Dispel fire" standard, at will → `cast`. Rules: 1d20+14 vs DC 11 + CL. |
| Dwarven thrower | `dwarven-thrower` | 60,312 | 5 | `warhammer` +2 | W: race `dwarf` → +3 [returning]. N: "hurled 30 ft; +2d8 vs giants, +1d8 others". |
| Luck blade (1 wish) | `luck-blade-1` | 62,360 | 2 | as `luck-blade-0` | Plus resource `wishes: { capacity: 1, reset: never }` and `wish` "Wish" standard, spend 1 → `cast`. |
| Mace of smiting | `mace-of-smiting` | 75,312 | 8 | `heavy-mace` +3 {adamantine} | N: "+5 vs constructs; destroys a construct on a critical; ×4 vs outsiders". |
| Luck blade (2 wishes) | `luck-blade-2` | 102,660 | 2 | as `luck-blade-1` | `wishes` capacity 2. |
| Holy avenger | `holy-avenger` | 120,630 | 4 | `longsword` +2 {cold-iron} | W: class `paladin` → +5 [holy]. N: "paladin: SR 5 + paladin level to wielder and adjacent allies". `dispel` "Greater dispel magic" standard, at will (paladin) → `cast`. |
| Luck blade (3 wishes) | `luck-blade-3` | 142,960 | 2 | as `luck-blade-1` | `wishes` capacity 3. |

## Advanced Player's Guide (`apg`)

| Weapon | ID | Price | Wt | Build | Powers and rules |
| --- | --- | ---: | ---: | --- | --- |
| Dustburst bullet | `dustburst-bullet` | 196 | 0.5 | `sling-bullets` +1 | `dust` "Dust cloud" (item activations batch 1). Note: a dust cloud follows the target for 1d6 rounds; DC 13 Fortitude. |
| Tangle bolt | `tangle-bolt` | 226 | 0.1 | `crossbow-bolts` +1 [seeking] | Note: the target is entangled as by a tanglefoot bag. |
| Searing arrow | `searing-arrow` | 1,516 | 0.1 | `arrows` +1 [flaming] | Note: 1d6 fire for 3 rounds; Heal DC 10 (self DC 15) removes it. |
| Sizzling arrow | `sizzling-arrow` | 1,516 | 0.1 | `arrows` +1 [corrosive] | Note: 1d6 acid for 3 rounds; same removal. |
| Lance of jousting | `lance-of-jousting` | 4,310 | 10 | `lance` +1 | N: "mounted target: Ride DC 10 + damage or unhorsed". |
| Boulderhead mace | `boulderhead-mace` | 6,812 | 8 | `heavy-mace` +1 | `boulder` "Boulder" standard, 1/day → `cast` "Head regrowing" `{ kind: rounds, rounds: 14400 }`, expiry `[]`. Rules: 3d8+5, DC 19 Reflex half; unusable as a weapon until it regrows. |
| Beaststrike club | `beaststrike-club` | 7,300 | 3 | `club` +1 | Note: change the damage type as a standard action. |
| Trident of stability | `trident-of-stability` | 9,815 | 4 | `trident` +1 | Note: immovable bar, +10 CMD, halts a fall. |
| Blade of binding | `blade-of-binding` | 12,350 | 8 | `greatsword` +1 | Note: free grapple on a hit; chain entangles (Escape Artist DC 20). |
| Shieldsplitter lance | `shieldsplitter-lance` | 18,310 | 10 | `lance` +1 [keen] | N: "damages the target's shield too". |
| Ricochet hammer | `ricochet-hammer` | 20,301 | 2 | `light-hammer` +1 [returning] | Note: ricochets to additional targets. |
| Sparkwake starknife | `sparkwake-starknife` | 21,324 | 3 | `starknife` +1 [shock] | `bolt` "Lightning bolt" standard, 1/day → `cast`. Rules: 8d6, DC 14 Reflex half. |
| Undercutting axe | `undercutting-axe` | 23,310 | 6 | `battleaxe` +1 [bane(humanoid)[giant]] | `enfeeble` "Maximized ray of enfeeblement" swift, 1/day → `cast` "Enfeebled" `{ kind: rounds, rounds: 7 }`. Rules: −11 Str, DC 16 Fortitude half. |
| Spirit blade | `spirit-blade` | 48,502 | 1 | `dagger` +3 [ghost-touch] | `dispel` "Dispel magic" standard, 1/day → `cast`. |
| Guarding blade | `guarding-blade` | 65,310 | 2 | `short-sword` +1 [dancing] | `guard` "Guard the fallen wielder" (item activations batch 1). Note: guards an unconscious wielder for 4 rounds. |

## Ultimate Combat (`uc`)

| Weapon | ID | Price | Wt | Build | Powers and rules |
| --- | --- | ---: | ---: | --- | --- |
| Burrowing bullet, lesser | `burrowing-bullet-lesser` | 1,722 | 0 | `firearm-bullet` +1 | `burrow` "Burrow" (item activations batch 1). Note: the target is staggered 1d3 rounds; Heal DC 15 removes it. |
| Burrowing bullet, greater | `burrowing-bullet-greater` | 3,447 | 0 | `firearm-bullet` +1 | `burrow` "Burrow" (item activations batch 1). Note: staggered 1d3+2 rounds; Heal DC 20. |

## Ultimate Equipment (`ue`)

| Weapon | ID | Price | Wt | Build | Powers and rules |
| --- | --- | ---: | ---: | --- | --- |
| Alchemist's bullet | `alchemists-bullet` | 330 | 0.5 | `sling-bullets` +1 | Note: holds one splash weapon that also strikes on a hit. |
| Hushing arrow | `hushing-arrow` | 547 | 0.05 | `arrows` +1 | Note: DC 13 Will or silenced 5 rounds. |
| Hushing arrow, greater | `hushing-arrow-greater` | 1,047 | 0.05 | `arrows` +1 | Note: DC 16. |
| Dust bolt | `dust-bolt` | 1,730 | 0.1 | `crossbow-bolts` +1 [bane(outsider)[water]] | Note: cup of dust, DC 14 Fortitude. |
| Bloodletting kukri | `bloodletting-kukri` | 6,308 | 2 | `kukri` +1 | N: "critical: 2 bleed, gain temporary hp equal to bleed". |
| Fighter's fork | `fighters-fork` | 7,315 | 4 | `trident` +1 | Note: lengthen for reach or shorten to light as a swift action. |
| Everflowing aspergillum | `everflowing-aspergillum` | 7,805 | 4 | `battle-aspergillum` +1 | Note: holy water as a ranged touch, full-round action. |
| Hurricane quarterstaff | `hurricane-quarterstaff` | 7,840 | 4 | `quarterstaff` +1/+1 | `gust` "Gust of wind" standard, 1/day → `cast` "Gust of wind" `{ kind: rounds, rounds: 1 }`. Rules: DC 13; monks or ninjas can spend 1 ki for another use. |
| Gloom blade | `gloom-blade` | 8,810 | 2 | `short-sword` +1 | N: "+2 in darkness; masterwork in bright light". |
| Frostbite sling | `frostbite-sling` | 9,380 | 0 | `sling` +1 [frost] | `snowball` "Snowball" standard, 3/day → `cast`. Rules: ranged touch, 1d6+6 nonlethal cold, fatigued. |
| Dagger of doubling | `dagger-of-doubling` | 10,302 | 1 | `dagger` +1 | Note: splits into two +1 daggers as a swift action. |
| Earthenflail | `earthenflail` | 11,315 | 10 | `heavy-flail` +1 [shattering] | Note: suppress shattering as a swift action to phase through earth and stone. |
| Swift obsidian greataxe | `swift-obsidian-greataxe` | 11,320 | 12 | `greataxe` +1 [keen] | N: "+10 ft speed when charging". `rally` "Swift allies" standard, 1/day → `cast` "Swift allies" `{ kind: rounds, rounds: 1 }`. |
| Polarity hammer | `polarity-hammer` | 12,310 | 10 | `meteor-hammer` +1/+1 | Note: meteor and fortress mode bonuses vs metal foes. |
| Dragoncatch guisarme | `dragoncatch-guisarme` | 13,308 | 5 | `guisarme` +1 [bane(dragon)] | Note: trip winged flyers to prone and entangled. |
| Ten-ring sword | `ten-ring-sword` | 14,315 | 4 | `nine-ring-broadsword` +2 | Note: tenth ring slot. |
| Triton's trident | `tritons-trident` | 15,065 | 4 | `trident` +1 [bane(monstrous humanoid)] | `push` "Hydraulic push" standard, 3/day → `cast`. `torrent` "Hydraulic torrent" standard, 1/day → `cast`. Rules: CMB +6. |
| Mace of smiting, lesser | `mace-of-smiting-lesser` | 16,012 | 8 | `heavy-mace` +1 {adamantine} | N: "+3 vs constructs; ×4 crit vs constructs; ×3 vs outsiders". |
| Disarming blade | `disarming-blade` | 17,820 | 2 | `rapier` +1 [dueling] | Note: move a disarmed weapon 5 ft as a swift action. |
| Lash of the howler | `lash-of-the-howler` | 18,305 | 3 | `scorpion-whip` +1 [vicious] | Note: quills sicken, DC 14 Reflex. |
| Quarterstaff of vaulting | `quarterstaff-of-vaulting` | 19,100 | 4 | `quarterstaff` +1/+1 {darkwood} | `heldEffects`: `acrobatics` +5 competence. |
| Firedrake pistol | `firedrake-pistol` | 20,300 | 4 | `pistol` +1 [flaming] | Note: burning hands cone for one ammunition, standard action. |
| Spirit caller | `spirit-caller` | 25,302 | 2 | `mere-club` +1 [ghost-touch] | Note: traps a spirit (DC 16 Will); +2 undead bane while holding one. |
| Dwarfbond hammer | `dwarfbond-hammer` | 25,312 | 5 | `warhammer` +1 | W: race `dwarf` → +2 [returning]. N: "hurled 20 ft; +1d8 vs giants". |
| Cutthroat's apprentice | `cutthroats-apprentice` | 33,910 | 2 | `short-sword` +1 [dancing] | `dance` "Dance" standard, wielded, 2/day → `active`, 8 rounds; hides the dancing property's power. Note: dances 8 rounds twice per day and flanks. |
| Ghoul's lament | `ghouls-lament` | 35,312 | 5 | `warhammer` +1 [ghost-touch, disruption] | `topple` "Topple undead" free, trigger "You hit an undead", 3/day → `failed`, `resisted`. Rules: DC 20 Fortitude or prone. |
| Hellscourge | `hellscourge` | 39,305 | 3 | `scorpion-whip` +1 [unholy] | `heldEffects`: `intimidate` +5 competence. Note: fear escalation; hamatula hide synergy. |
| Dragon's doom | `dragons-doom` | 40,310 | 12 | `halberd` +2 [bane(dragon)] | `pierce` "Ignore dragon DR" free, 3/day → `cast`. |
| Valor's minion | `valors-minion` | 41,335 | 6 | `bastard-sword` +2 [holy] | Note: spend an extra challenge or smite for +3 effective levels. |
| Summoner's sorrow | `summoners-sorrow` | 42,816 | 10 | `glaive` +2 {cold-iron} | N: "+2d6 vs summoned creatures". `dismiss` "Dismissal" free, 1/day → `cast`. Rules: DC 17 Will. |
| Heartswood spear | `heartswood-spear` | 50,302 | 6 | `spear` +2 [bane(undead)] | Note: swung as a staff, it deals bludgeoning with disruption. |
| Blade of the rising sun | `blade-of-the-rising-sun` | 51,850 | 6 | `katana` +1 [glorious, bane(undead)] | `sacrifice` "Sacrificial strike" standard, `consume: true` → `cast`. Rules: sunburst DC 22. |
| Bloodthirst dagger | `bloodthirst-dagger` | 60,802 | 1 | `dagger` +2 [wounding] | N: "+1 damage per bleeding wound (max +10)". |
| Warbringer | `warbringer` | 61,375 | 8 | `falchion` +3 [keen, vicious] | Note: a critical grants 1 round of rage; target DC 14 Will. |
| Pistol of the infinite sky | `pistol-of-the-infinite-sky` | 73,300 | 4 | `pistol` +5 | Note: never needs reloading and never misfires. |
| Blade of the sword-saint | `blade-of-the-sword-saint` | 75,350 | 6 | `katana` +3 [ki-intensifying] | Note: usable as unarmed for Deflect and Snatch Arrows; monk weapon. |
| Scimitar of the spellthief | `scimitar-of-the-spellthief` | 75,815 | 4 | `scimitar` +1 [keen, heartseeker, spellstealing] | `heldEffects`: `spellcraft` and `use-magic-device` +2. |
| Spider's fang | `spiders-fang` | 79,102 | 1 | `punching-dagger` +2 [keen, wounding] | `poison` "Poison" free, trigger "You hit a living creature", 2/day → `cast`. Rules: DC 20. |
| Demonsorrow curve blade | `demonsorrow-curve-blade` | 90,469 | 7 | `elven-curve-blade` +3 [holy, bane(outsider)[demon]] {cold-iron} | Note: demons within 60 ft cannot teleport. |
| Void scythe | `void-scythe` | 95,318 | 10 | `scythe` +1 [brilliant-energy] | Note: channel negative energy to charge the blade. |
| Bastard's sting | `bastards-sting` | 123,035 | 6 | `bastard-sword` +2 {adamantine} | W: class `antipaladin` → +5 [unholy] (inactive until that class exists). Note: antipaladin aura of negative energy and unholy blight. |

## Ultimate Intrigue (`ui`)

| Weapon | ID | Price | Wt | Build | Powers and rules |
| --- | --- | ---: | ---: | --- | --- |
| Dart of recovery | `dart-of-recovery` | 206 | 0.5 | `dart` +1 | Note: recall as a swift action; deals no damage but delivers poison. |
| Prying star | `prying-star` | 646 | 0.1 | `shuriken` +1 | Note: becomes an invisible sensor for 9 minutes. |
| Courtesan's ire | `courtesans-ire` | 10,305 | 0 | `fighting-fan` +1 | `blades` "Blade spray" standard, 3/day → `cast`. Rules: 15-ft cone, 3d4, DC 14 Reflex half. |
| Serpent's fang | `serpents-fang` | 10,302 | 1 | `dagger` +1 | Note: stores 5 injury poison doses, applied as a swift action. |
| Mind's eye blade | `minds-eye-blade` | 36,302 | 1 | `dagger` +2 | `probe` "Read the mind" free, trigger "Sneak attack or coup de grace", 3/day → `cast`. Rules: DC 16 Will, then DC 21 Bluff. |
| Silent sentry crossbow | `silent-sentry-crossbow` | 38,335 | 2 | `light-crossbow` +2 [endless-ammunition] | `alarm` "Alarm line" standard, 3/day → `cast` "Alarm line" `{ kind: rounds, rounds: 3600 }`, expiry `[]`. N: "sniping penalty −5 less". |

## Weapon special abilities

| Pack | ID | Name | appliesTo | Price | Note (and `weapon` fields) |
| --- | --- | --- | --- | --- | --- |
| `ue` | `heartseeker` | Heartseeker | `[melee]` | `{ bonus: 1 }` | Ignores concealment miss chance against most living targets (not aberrations, oozes, plants, elementals or heartless creatures). |
| `ui` | `peaceful` | Peaceful | `[melee, ranged, ammunition]` | `{ bonus: 2 }` | A creature with nonlethal damage from it is shaken 1 round each time it deals lethal damage to a living creature. |
| `ui` | `silencing` | Silencing | `[melee, ranged, ammunition]` | `{ bonus: 2 }` | Silent draw and attacks; muffle a hit target; on a critical, silence the target (DC 13 Will, +2 per multiplier above ×2) for rounds equal to the multiplier. |
| `ui` | `slithering` | Slithering | `[melee]` | `{ bonus: 1 }` | Halves the target's cover AC bonus and the squeezing attack penalty; adds the enhancement to CMD vs disarm and sunder. |
| `ui` | `truthful` | Truthful | `[melee]` | `{ bonus: 2 }` | Ignores illusion miss chances and figments; dispels figments and shadow conjurations it hits. |
| `ui` | `umbral` | Umbral | `[melee]` | `{ bonus: 3 }` | Concealment against attacks on the weapon; darkvision 30 ft while grasped; 20-ft darkness on command. |
| `ui` | `unseen` | Unseen | `[melee]` | `{ bonus: 2 }` | Invisible on command; −1 attack without Blind-Fight; the first attack denies Dex to AC. |
| `dungeoneers-handbook` | `breaking` | Breaking | `[melee, ranged, ammunition]` | `{ bonus: 1 }` | On command: +2d6 against objects and crystalline creatures; ignores hardness 5 or less. |
| `dungeoneers-handbook` | `shattering` | Shattering | `[melee, ranged, ammunition]` | `{ bonus: 2 }` | Functions as breaking; on a critical +1d10 (×3: 2d10, ×4: 3d10) against objects and crystalline creatures; ignores hardness 10 or less. `excludes: [breaking]`. |

Liberating is from *Weapon Master's Handbook*, not UI, and stays for that pack.
