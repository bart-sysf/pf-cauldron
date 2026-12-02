# Cauldron specific armor and shield ledger

Companion to the [specific armor spec](../cauldron-specific-armor.md). These are the implementation values. Prices are in gp; author them in cp (× 100). [Core](https://legacy.aonprd.com/coreRulebook/magicItems/armor.html) · [APG](https://legacy.aonprd.com/advancedPlayersGuide/magicItems/armor.html) · [UE](https://legacy.aonprd.com/ultimateEquipment/magicArmsAndArmor/specificMagicArmorShields.html) · [Diviner's blight](https://www.d20pfsrd.com/magic-items/magic-armor/specific-magic-armor/diviner-s-blight/) · [Lockpick shield](https://www.d20pfsrd.com/magic-items/magic-armor/specific-magic-shields/lockpick-shield/)

## Counts and ownership

- UE prints 40 armor rows and 27 shield rows. It reprints every Core and APG item, plus one generic "special material" row.
- **Named builds.** A nonmagical build gets a record only when its printed name differs from the name customization produces. Elven chain and Dwarven plate qualify. Mithral shirt, Dragonhide plate, Adamantine breastplate, Darkwood buckler, Darkwood shield, Mithral heavy shield and Living steel heavy shield stay customization builds, and tests check their prices.
- Giant-hide armor splits its "stone, fire, or frost giant" row into three IDs, one per giant kind.
- `mithral-full-plate-of-speed` already exists. It migrates to `fixed` and keeps its ID and activation.
- That gives **62 new IDs**:
  - Core: 6 armor, 5 shields and 2 named builds.
  - APG: 17 armor and 2 shields.
  - UE: 12 armor and 16 shields.
  - UI: 1 armor and 1 shield.
- `ue/reprints-armor.yaml` lists 33 IDs: the 7 Core armors (including the existing one), 2 named builds, 5 Core shields and 19 APG items.
- **Build notation.** A build is written as `<base id> +E [abilities] {material} (overrides)`. The record copies every field of the base armor or shield except `id`, `name`, `price`, `weight` and `note`. It sets `fixed: { enhancement: E, abilities, material, spikes, overrides }`, where `overrides` replaces the statistics the item prints differently. `W:` marks a wielder variant.
- **Effects.** "Worn effects" go in the item's `effects`, which `gearEffects` already applies while the item is worn. `modes` are player-chosen states, as described in the spec.
- **Powers.** Powers follow the rods convention, with `placement: worn`. "1/week" uses `reset: event, event: weekly use`, and "every 2 days" uses `event: two-day recharge`. The player reports every roll.

## Core Rulebook (`core`)

| Item | ID | Price | Wt | Build | Worn effects, modes and powers |
| --- | --- | ---: | ---: | --- | --- |
| Elven chain | `elven-chain` | 5,150 | 20 | `chainmail` +0 {mithral} | Named build; material gives light armor, max Dex +4, ACP −2, ASF 20%. |
| Dwarven plate | `dwarven-plate` | 16,500 | 50 | `full-plate` +0 {adamantine} | Named build; material gives DR 3/—. |
| Rhino hide | `rhino-hide` | 5,165 | 25 | `hide` +2 (checkPenalty −1) | Note: +2d6 damage on a charge. |
| Banded mail of luck | `banded-mail-of-luck` | 18,900 | 35 | `banded-mail` +3 | `luck` "Force a reroll" immediate, 1/week → `cast`. |
| Celestial armor | `celestial-armor` | 22,400 | 20 | `chainmail` +3 (category light, maxDex 8, checkPenalty −2, spellFailure 15) | `fly` "Fly" standard, 1/day → `cast` "Fly" `{ kind: rounds, rounds: 50 }`, `sheet: [{ kind: defense, defense: movement, label: Fly, value: 60 }]`. Note: good. |
| Plate armor of the deep | `plate-armor-of-the-deep` | 24,650 | 50 | `full-plate` +1 | Note: unarmored for Swim; water breathing; speak with water breathers. |
| Breastplate of command | `breastplate-of-command` | 25,400 | 30 | `breastplate` +2 | Note: +2 competence on Charisma checks and Leadership; allies' fear saves +2. |
| Demon armor | `demon-armor` | 52,260 | 50 | `full-plate` +4 | Note: claws 1d10 as +1 weapons with contagion (DC 14 Fortitude); a nonevil wearer gains 1 negative level. |
| Mithral full plate of speed (existing) | `mithral-full-plate-of-speed` | 26,500 | 25 | `full-plate` +1 {mithral} | Keep its `speed-rounds` pool and `speed` activation. |
| Spined shield | `spined-shield` | 5,580 | 15 | `heavy-steel-shield` +1 (`spikes: true`) | `spine` "Fire a spine" standard, 3/day → `cast`. Rules: +1, 120 ft, 1d10 (19–20/×2). |
| Caster's shield | `casters-shield` | 3,153 | 5 | `light-wooden-shield` +1 (spellFailure 5) | Note: holds one scroll spell up to 3rd level. |
| Lion's shield | `lions-shield` | 9,170 | 15 | `heavy-steel-shield` +2 | `bite` "Lion's bite" free, 3/day → `cast`. Rules: 2d6 at the wearer's BAB. |
| Winged shield | `winged-shield` | 17,257 | 10 | `heavy-wooden-shield` +3 | `fly` "Fly" standard, 1/day → `cast` "Winged flight" `{ kind: rounds, rounds: 50 }`. |
| Absorbing shield | `absorbing-shield` | 50,170 | 15 | `heavy-steel-shield` +1 | `disintegrate` "Disintegrate" standard, every 2 days → `cast`. Rules: melee touch. |

## Advanced Player's Guide (`apg`)

| Item | ID | Price | Wt | Build | Worn effects, modes and powers |
| --- | --- | ---: | ---: | --- | --- |
| Mistmail | `mistmail` | 2,250 | 25 | `chain-shirt` +1 | `fog` "Become fog" standard, 1/day → `cast`. Note: 20% concealment until dispersed. |
| Soothsayer's raiment | `soothsayers-raiment` | 10,300 | 40 | `chainmail` +1 | Note: an oracle with the attuned mystery gains its revelation, +1 daily use and +5 on divination percentages. |
| Boneless leather | `boneless-leather` | 12,160 | 15 | `leather` +1 | `escape-artist` +5 competence; `{ kind: stat-modifier, stat: cmd, value: 5 }`; `{ kind: defense, defense: dr, label: "piercing or slashing", value: 5 }`. Note: +5 Acrobatics to reduce falls. |
| Murderer's blackcloth | `murderers-blackcloth` | 12,405 | 10 | `padded` +1 [shadow] | Note: +1 bleed on sneak attacks for rogues with bleeding attack. |
| Folding plate | `folding-plate` | 12,650 | 50 | `full-plate` +1 | Note: becomes a brooch on command. |
| Armor of insults | `armor-of-insults` | 16,175 | 20 | `studded-leather` +1 | `insult` "Insults" standard, 1/day → `cast` "Goaded foes" `{ kind: rounds, rounds: 7 }`. Rules: DC 16 Will. |
| Buccaneer's breastplate | `buccaneers-breastplate` | 23,850 | 30 | `breastplate` +1 | Note: continual water walk. |
| Forsaken banded mail | `forsaken-banded-mail` | 25,400 | 35 | `banded-mail` +1 | `{ kind: defense, defense: sr, label: "vs divine spells and abilities", value: 19 }`. Note: no divine casting. |
| Giant-hide armor (ogre) | `giant-hide-armor-ogre` | 39,165 | 25 | `hide` +3 | `giant-form` "Giant form" standard, 1/day → `cast` "Giant form" `{ kind: rounds, rounds: 150 }`, expiry `[dismiss, end-encounter]`. Note: giant form I; matching giants +4, others +2 vs the wearer. |
| Giant-hide armor (hill giant) | `giant-hide-armor-hill-giant` | 46,665 | 25 | as ogre | Giant form I. |
| Giant-hide armor (stone giant) | `giant-hide-armor-stone-giant` | 54,165 | 25 | as ogre | Giant form I. |
| Giant-hide armor (fire giant) | `giant-hide-armor-fire-giant` | 54,165 | 25 | as ogre | Giant form I. |
| Giant-hide armor (frost giant) | `giant-hide-armor-frost-giant` | 54,165 | 25 | as ogre | Giant form I. |
| Giant-hide armor (troll) | `giant-hide-armor-troll` | 59,165 | 25 | as ogre | Giant form I. |
| Giant-hide armor (cloud giant) | `giant-hide-armor-cloud-giant` | 69,165 | 25 | as ogre | Giant form II. |
| Giant-hide armor (storm giant) | `giant-hide-armor-storm-giant` | 76,665 | 25 | as ogre | Giant form II. |
| Daystar half-plate | `daystar-half-plate` | 81,250 | 50 | `half-plate` +1 | `daylight` "Daylight" standard, at will → `cast` "Daylight" `{ kind: rounds, rounds: 100 }`. `sunburst` "Sunburst" standard, 1/day → `cast`. |
| Battlement shield | `battlement-shield` | 16,180 | 45 | `tower-shield` +2 | `wall` "Battlement wall" standard, 1/day → `cast`. Rules: hardness 8, 90 hp. |
| Fortress shield | `fortress-shield` | 19,180 | 45 | `tower-shield` +1 | `cube` "Iron cube" `minutes "1 full-round action"`, at will → `cast`. Rules: hardness 10, 30 hp per side; hold breath from round 3. |

## Ultimate Equipment (`ue`)

| Item | ID | Price | Wt | Build | Worn effects, modes and powers |
| --- | --- | ---: | ---: | --- | --- |
| Otyugh hide | `otyugh-hide` | 2,565 | 25 | `hide` +1 | `{ kind: stat-modifier, stat: saves, value: 2, bonusType: competence, vs: "disease, poison, nausea and sickness" }`. Note: sickening aura DC 13. |
| Morlock hide | `morlock-hide` | 8,910 | 15 | `leather` +1 [shadow] | `acrobatics`, `climb` and `escape-artist` +2 circumstance. |
| Equestrian plate | `equestrian-plate` | 10,650 | 50 | `full-plate` +2 | Note: splits into +2 banded mail and +1 banded barding. |
| Enchanted eelskin | `enchanted-eelskin` | 11,160 | 15 | `leather` +1 [slick] | Note: underwater shadow, swim 30 ft and water breathing. |
| Breastplate of vanishing | `breastplate-of-vanishing` | 15,200 | 15 | `breastplate` +1 {mithral} | `vanish` "Vanish into the armor" standard, at will → `cast`. |
| Catskin leather | `catskin-leather` | 18,910 | 15 | `leather` +1 [shadow] (checkPenalty 0, maxDex null) | `acrobatics` +5 competence. Note: half falling damage; sacrificial save. |
| Warden of the woods | `warden-of-the-woods` | 29,350 | 25 | `splint-mail` +3 {greenwood} | Note: detach strips as +1 greenwood weapons, −1 armor enhancement each. |
| Scarab breastplate | `scarab-breastplate` | 32,350 | 30 | `breastplate` +3 | `swarm` "Scarab swarm" move, 1/day → `cast`. Note: half damage from swarms. |
| Hamatula hide | `hamatula-hide` | 44,215 | 12 | `hide` +2 (`spikes: true`) | Note: raging barbs 1d8+6; fire resistance 10 while raging. |
| Mail of malevolence | `mail-of-malevolence` | 61,300 | 40 | `chainmail` +0; W: alignment evil → +2 [unrighteous] | Note: SR 21 against good spells and healing from negative channels, for evil wearers only. |
| Invincible armor | `invincible-armor` | 137,650 | 50 | `full-plate` +2 [impervious-armor, moderate-fortification] | Effects: resist 5 against acid, cold, electricity, fire and sonic. Modes (immediate action): `plate` "Heavy plate" DR 10 `bludgeoning or piercing`; `chain` "Chainmail" DR 10 `bludgeoning or slashing`; `scales` "Metal scales" DR 10 `piercing or slashing`. |
| Prismatic plate | `prismatic-plate` | 160,650 | 50 | `full-plate` +3 | Modes (swift action): `red` resist fire 30; `orange` resist acid 30; `yellow` resist electricity 30; `green` immunity poison; `blue` immunity petrification; `indigo` `{ stat-modifier, stat: saves, value: 8, bonusType: resistance, vs: "mind-affecting" }`; `violet` note dimensional anchor. |
| Living-steel and material shields | — | — | — | customization | No record. |
| Zombie skin shield | `zombie-skin-shield` | 2,159 | 15 | `light-steel-shield` +1 | `zombie` "Animate zombie" standard, 1/day → `cast` "Zombie" `{ kind: rounds, rounds: 50 }`. |
| Burglar's buckler | `burglars-buckler` | 4,655 | 5 | `buckler` +1 | `disable-device` and `sleight-of-hand` +2 competence. `tool` "Become a tool" standard, 1/day → `cast`. |
| Dragonslayer's shield | `dragonslayers-shield` | 7,170 | 15 | `heavy-steel-shield` +2 | `{ stat-modifier, stat: ref, value: 2, vs: "effects from outside your square" }`; `{ stat-modifier, stat: will, value: 2, bonusType: morale, vs: "frightful presence" }`. |
| Collapsible tower | `collapsible-tower` | 8,170 | 15 | `heavy-steel-shield` +2 | `tower` "Become a tower shield" swift, 3/day → `cast` "Tower shield" `{ kind: rounds, rounds: 10 }`, `sheet: [{ kind: stat-modifier, stat: ac, value: 2 }]`, expiry `[dismiss, lose-placement, end-encounter]`. |
| Caster's shield, greater | `casters-shield-greater` | 10,153 | 5 | `light-wooden-shield` +3 (spellFailure 5) | Note: holds one scroll spell up to 5th level. |
| Celestial shield | `celestial-shield` | 13,170 | 7 | `heavy-steel-shield` +2 [blinding] (checkPenalty 0, spellFailure 0) | `feather-fall` "Feather fall" immediate, 1/day → `cast`. |
| Maelstrom shield | `maelstrom-shield` | 14,170 | 10 | `heavy-steel-shield` +1 [bashing] | `push` "Hydraulic push" standard, 1/day → `cast`. |
| Volcanic shield | `volcanic-shield` | 14,170 | 10 | `heavy-steel-shield` +1 [bashing] | `flames` "Burning hands" standard, 1/day → `cast`. Note: flaming bash. |
| Tempest shield | `tempest-shield` | 15,170 | 10 | `heavy-steel-shield` +1 [bashing] | `gust` "Gust of wind" standard, 1/day → `cast` "Gust of wind" `{ kind: rounds, rounds: 1 }`. |
| Avalanche shield | `avalanche-shield` | 19,170 | 10 | `heavy-steel-shield` +1 [bashing] | `petrify` "Petrify" standard, 1/day → `failed`, `resisted`. Rules: DC 16 Fortitude. |
| Wyrmslayer's shield | `wyrmslayers-shield` | 20,170 | 15 | `heavy-steel-shield` +4 | As dragonslayer's, with will +6 morale. |
| Spell ward tower shield | `spell-ward-tower-shield` | 25,180 | 15 | `tower-shield` +2 [spell-resistance-13] | `{ stat-modifier, stat: ref, value: 4, bonusType: resistance, vs: "spells and spell-like abilities" }`. `ward` "Spell ward" immediate, 1/day → `cast`. |
| Quick block buckler | `quick-block-buckler` | 36,155 | 15 | `buckler` +3 [arrow-deflection] | Note: block a melee attack as an immediate action. |
| Belligerent shield | `belligerent-shield` | 36,170 | 15 | `heavy-steel-shield` +1 [animated, bashing] | Note: bashes independently each round. |
| Force tower | `force-tower` | 46,030 | 22 | `tower-shield` +1 [arrow-deflection, ghost-touch-armor] {mithral} | Note: deflects rays (DC 20 + spell level). |
| Elysian shield | `elysian-shield` | 52,620 | 45 | `tower-shield` +2 [ghost-touch-armor] | `negate` "Negate drain" immediate, 1/day → `cast`. `turn` "Turn undead" standard, 1/day → `cast`. |

## Ultimate Intrigue (`ui`)

| Item | ID | Price | Wt | Build | Worn effects, modes and powers |
| --- | --- | ---: | ---: | --- | --- |
| Diviner's blight | `diviners-blight` | 31,160 | 15 | `leather` +4 | `imitate` "Imitate a creature" `minutes "1 minute"`, 1/week → `cast`. Note: redirects scrying and location detection. |
| Lockpick shield | `lockpick-shield` | 7,159 | 6 | `light-steel-shield` +2 | `pick` "Pick or disable" standard, at will → `cast`. Note: Disable Device +10 total; the shield bonus is lost while working. |

## Customization price parity

These builds must cost exactly their table price through customization:

- Mithral shirt 1,100
- Dragonhide plate 3,300
- Adamantine breastplate 10,200
- Darkwood buckler 203
- Darkwood shield 257
- Mithral heavy shield 1,020
- Living steel heavy shield 120

Elven chain and Dwarven plate must also match their customized equivalents, mithral chainmail and adamantine full plate.
