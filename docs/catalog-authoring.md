# Extend the catalog

This is the reference for the YAML catalog documents. For the full checklist of adding a rules source, including provenance, notices and tests, see [CONTRIBUTING.md](../CONTRIBUTING.md#adding-a-rules-source).

Add a YAML file under `src/data/pf1e/core/`. Each entry needs a unique stable ID. For example, this fictional combat feat grants +1 Will to a character with at least 13 final Wisdom.

```yaml
kind: feats
entries:
  - id: steady-watch
    name: Steady Watch
    category: combat
    prerequisites:
      - { kind: minimum-ability, ability: wis, value: 13 }
    effects:
      - { kind: stat-modifier, stat: will, value: 1 }
```

The loader includes this file in the next build. An existing rule operation needs only YAML. A new operation needs corresponding schema and engine support. Run `pnpm test` and `pnpm run build` to validate the catalog. See the [expansion fixture](../tests/fixtures/catalog/extension/feats.yaml) and [rules provenance](../src/data/pf1e/core/PROVENANCE.md) for examples and the [Open Game License](../src/data/pf1e/core/OGL-1.0a.txt) for distribution terms.

Weapons, ammunition, armor and shields carry a `made` list describing their composition. Material entries define their `fits` rules, `price` parts, `weight` and changes to `armor`, `shield` or `weapon` statistics. They can also specify a `penalty`, a `fragile` quality and optional `strengthened` rules. [Bone](../src/data/pf1e/ue/item-materials.yaml) is half price and fragile, reduces weapon damage or the item's armor or shield bonus, and can be magically strengthened to remove those drawbacks.

An `item-modifications` document defines weapon and armor modifications ([Adventurer's Armory 2](../src/data/pf1e/adventurers-armory-2/item-modifications.yaml)). Each entry lists what it fits in `appliesTo` (`melee`, `ranged`, `ammunition`, `armor`), its mundane `price` in copper pieces and added `weight`, optional `requires` rules (`damageTypes`, `notProjectile`, `bludgeoningMelee`), a `choice` of `quality` or `group`, and `noShift` weapons that keep their category and pay twice. `weapon` adds an attack-line `note` (`{multiplier}` becomes the critical multiplier), a `critical` note, the razor-sharp counter or dual-balanced two-weapon fighting. `armor` changes the bonus, maximum Dex and check penalty, adds spikes or a card note, and `drawback` holds what Armor Adept removes: a bonus or check penalty change, one category heavier, a speed penalty, effects and a note. An item carries one modification, and a magic item pays half again.

Gear such as `fighters-kit` can define a `kit` list. Each part references an `item`, defaults to a quantity of one and can include a `spell` for a potion, scroll or wand. A scroll part can name its `kind` (`arcane` or `divine`), a wand part its `uses` (charges), and a weapon or armor part a `custom` with `masterwork` or a `material`. Spell items are made at the spell's minimum caster level. The shop unpacks the kit into inventory items and logs one transaction that can be undone together.

Gear and services can set a `priceRange` in copper pieces. The entry's `price` equals the minimum, and the maximum is optional. For example, `banner` accepts 1–20 gp. The inventory records the paid unit price and uses it to calculate resale value.

Gear such as `earplugs` sets `wornOnly: true` to apply its effects only while the item occupies a worn slot.

A `services` document defines payments that only appear in the gold log. For example, `common-inn-stay` costs 50 cp per night. A service with `spellcasting: true` calculates the price from the selected spell, caster level and costly components.

A `spell-levels` document adds class levels to spells defined elsewhere. APG lists `{ spell: cure-light-wounds, levels: { inquisitor: 1 } }` to add the spell to the inquisitor list. The loader checks that the spell and class exist and that the spell has no level for that class yet.

Oracle uses the enabled cleric list for ordinary spell choices. APG's `spell-grants-oracle.yaml` lists automatic spells under the mystery or curse option that grants them. Each entry gives the spell ID, Oracle spell level, unlock threshold and whether the threshold uses Oracle or effective curse level. The builder grants cure or inflict spells from the option picked on the first Oracle level. At the table, Oracle spell slots and revelation counters reset on rest. Nature's Bonded Mount is picked on the Mount tab.

An `any-of` prerequisite passes when one of its `rules` passes. Crane Style uses `{ kind: any-of, rules: [{ kind: minimum-bab, value: 2 }, { kind: minimum-class-level, id: monk, value: 1 }] }`.

A `deity-group` prerequisite (`groups` and a `label`) passes when the character's deity carries one of those `groups`, and its message reads "Requires <label> as your deity." Deities list their groups in their optional `groups` field: `archdevil`, `demon-lord`, `dwarven`, `eldest`, `elemental-lord`, `elven`, `empyreal-lord`, `great-old-one`, `horseman` or `outer-god`. The loader rejects a rule whose groups no deity has.

A `feat-count` prerequisite checks whether the character has at least `count` of the listed feat `ids`. The `label` names the group of feats in the requirement message.

A stat or skill modifier with a `when` list applies while every listed gate is on. Crane Style's extra dodge AC while fighting defensively uses `when: [crane-style, fighting-defensively]`.

A `skill-modifier` can add `atTenRanks`, the value it takes once the character has 10 ranks in that skill (Alertness: `value: 2, atTenRanks: 4`). It needs a single skill. The `skill` groups are `knowledge`, `craft`, `perform`, `profession` and `all`.

Three effects change what armor, shields and spells do. Put each on the feat or its feature record, never on both.

- `armor-adjustment` changes the armor worn: `maxDex`, `checkPenalty` (how much the penalty shrinks), `ignorePenalty` (`armor`, or `all` to include the shield) and `normalSpeed`. `categories` limits it to `light`, `medium` or `heavy` armor, and `skill` or `ability` (`str`, `dex`) narrows a penalty rule. The item's own numbers on Inventory don't change.
- `shield-bonus` raises the AC bonus of the shield in use.
- `spell-modifier` adds to `stat: dc`, `caster-level`, `concentration` or `spell-resistance`. `schools`, `subschools` and `descriptors` limit a DC or caster level to matching spells, `classId` or `arcane: true` to a class, and `defensive: true` to casting defensively. With `vs` it is only a line with its condition, never a number, and takes no spell filter.

The gate `equipment-armored` is on with armor or a shield. `equipment-two-weapons` is on with a main-hand and an off-hand weapon, or a double weapon in two hands. Unarmed weapons don't count.

The `fighting-defensively` and `total-defense` gates follow the corresponding combat options.

Set `state.stance: true` on a feat feature to add a style toggle. Stances spend no uses. The usual limit is one active style, or two with Combat Style Master. Set `state.encounter: true` to end the stance when the encounter ends or the character rests.

## Add a race or class choice

Put each bundled source in its own directory under `src/data/pf1e/`, with one `manifest` document. Give entities and options unique IDs across all sources. Group IDs and grant IDs each have their own namespace. Keep them stable because stored drafts refer to grant slots and option IDs.

A `choice-groups` entry sets the category name and its order. A `choice-grants` entry gives that group an allowance, a pool and an optional owner. The owner can require a named race or class, or any class. A fixed allowance takes one to ten picks. Language grants use the final Intelligence modifier (with the race's `bonusLanguages` list) or, with a `skill-ranks` allowance, the saved ranks in that skill. Feat grants specify `general` or `combat`. A feat pool can also set `baseIds` to list only feats of those families (a feat's family is its `parameter.baseId`): the human Focused Study slots use `baseIds: [skill-focus]` and list only Skill Focus feats, and a saved off-family pick shows "This slot requires a Skill Focus feat." and grants nothing. The loader rejects a `baseIds` entry that is no feat's family. A fixed feat allowance creates one slot per pick and uses the grant ID for the first, then appends `:2`, `:3`, and so on. Existing `extra-feat` race and class effects produce the same slots.

A `choice-options` entry can join an existing group or target one grant using `grantId`. Requirements can name a `race` or `class`, require `any-class`, or check a `minimum-ability` against the final ability score. Options can modify a statistic or add skill ranks. An ability adjustment pool takes one or two picks and accepts explicit ability adjustments with identity-based requirements. This lets adjustments count toward later qualifications. A two-pick pool (the human Dual Talent) takes two different options, each adding its own adjustment.

A class can set `alternateOf` to its parent class ID. The samurai sets `alternateOf: cavalier` so a character cannot advance in both classes.

A prestige class sets `prestige: true`. Its `requirements` use the same prerequisites as a feat, and Level Up checks them against the character before the first level, so ranks bought at that level don't count. Replaying saved levels never re-checks them. Prestige classes are left out of the starting class and favored class pickers, never earn a favored class benefit, and use the prestige save table (a good save is `⌊(level + 1) / 2⌋`, a poor save `⌊(level + 1) / 3⌋`), so the first-level `ref`, `fort` and `will` are 1 for a good save. `advancesSpellcasting: true` makes each level add one effective casting level to a casting class held before the first level, which the player picks in Level Up when more than one qualifies. It needs `prestige: true`, like `requirements`. The `sneak-attack-dice` prerequisite (`value`) checks the total sneak attack dice, and `castable-spell-level` takes `arcane: true` to count only arcane casters. A `feature-modifier` with `value` and `amount` also adjusts a value that has `dice`: the amount is added to the dice count, and the adjustment reads like "Trickster sneak attack +1d6". Arcane Trickster is the example. A modifier can only name feature ids that load with it, so a modifier that must reach a class feature from other sources uses `classFeatures` instead of `features`: `classFeatures: [sneak-attack]` modifies every active class feature whose `featureId` is `sneak-attack`, such as the core rogue's and the Ultimate Combat ninja's. The loader checks that some class progression lists that `featureId`.

A choice option can set `companion` to the ID of its companion entry. For example, `cavalier-mount-horse` sets `companion: horse`.

An effect can use the `charge` gate for the Charge option and the `mounted` gate for a mounted rider. Cavalier's charge uses `when: [charge, mounted]` so its attack and AC adjustments apply together on a mounted charge.

An option in a class-owned grant can use `featuresOf` to activate the features of another option at the owning class level. An inquisitor's War domain uses `featuresOf: cleric-domain-war`. If the character also holds War as a cleric, both class levels count for its powers. An option in a race-owned grant can also use `featuresOf`: it lends the target option's features the character level, but only while its grant's `requiresOption` is met and the target is not picked directly. The human Mixed Heritage second Heart uses this to borrow a different Heart trait.

An alternate racial trait is a `choice-options` entry in an `alternate-racial-traits` grant owned by a race. `replaces` lists the race feature IDs it removes. The entry's effects live on a `features` entry whose source is that option. For example, the dwarf Ancient Enmity option has `replaces: [dwarf-hatred]` and `prerequisites: [{ kind: race, id: dwarf }]`. An option can also set `requiresTrait: { ids, label }` — only in an `alternate-racial-traits` grant, naming options of the same grant — so it applies only after one of those options is accepted: the human Mixed Heritage requires a Heart of the … trait. Options with `requiresTrait` read after the options they require, in saved order; a saved pick whose requirement is unmet shows "<name> requires <label>. Pick one first.", and the picker blocks it with "Requires <label>."

Three effects let an alternate racial trait change numbers the sheet would otherwise read from the race alone. `base-speed` (`{ kind: base-speed, value: 30 }`) replaces the race's base speed; armor and load slowing apply from that value, and the speed explanation names the trait. `language-rules` (`{ kind: language-rules, automatic: [dwarven], intelligenceBonus: false, linguisticsPerRank: 0.5 }`) replaces the race's automatic languages (`automatic: []` means none), removes the Intelligence bonus-language allowance (`intelligenceBonus: false`), or changes how many languages each Linguistics rank teaches (`linguisticsPerRank: 0.5` or `2`, default 1). A `class-skill` effect takes an optional `ifClassSkill: { value: 2, bonusType: racial }` that adds the bonus while any of the character's classes already has the skill as a class skill (catfolk Curiosity). All three belong on a race feature or an alternate-racial-trait option feature; the loader rejects them on feats, items and other features. A languages-pool grant with a `fixed` allowance (the Polyglot language pick) needs `requiresOption` set to the option that grants it.

A `grant-feat` effect on a feature can take `minimumAbility: { ability, value }` (the drow Darklands Stalker gates Nimble Moves on Dexterity 13): the feat is granted only while the permanent ability score meets the value, and a null score fails the gate. A `feat-equivalent` effect (`{ kind: feat-equivalent, id }`) counts as that feat for feat prerequisites only; it adds no feat and none of the feat's effects (the tengu Claw Attack counts as Improved Unarmed Strike). Both belong on features only; the loader rejects them on feats, items, conditions and options. An options-pool grant can use an `intelligence-plus` allowance (`{ kind: intelligence-plus, base: 3 }`): the allowance is the base plus the positive Intelligence modifier, capped at the number of options left in the loaded catalog (the tengu Exotic Weapon Training eastern weapons). Weapon-pick options whose weapon's source is turned off are dropped by the same filter that hides the sword binder's swords; the filter applies to the grant ids `wizard-sword-binder-sword` and `arg-tengu-exotic-weapon-training-weapons`, and a saved pick of a dropped option shows the existing turned-off-source message.

A choice grant with `trait` belongs to that race feature and disappears when the trait is replaced. A grant with `requiresOption` exists only while that option is an effective pick. `requiresOption` takes one option id or a list of ids, and the grant exists while any listed id is effective: an alternate trait pick, an effective character trait, or an available sub-pick — a pick within the allowance of another options-pool grant the same race owns whose own requirement is met. A sub-pick's `featuresOf` target counts as held as well, so a borrowed trait meets a grant that names the original trait option: the human Mixed Heritage second Heart of the Fields opens the Heart of the Fields Craft or Profession pick without naming the ARG option in the APG grant. A saved pick whose grant's requirement is unmet stays listed with "Requires <label>. Clear this choice."; `requiresLabel` names the requirement in that message, and without it the listed options' names are joined with " or ". A trigger grant with `requiresOption` (the human Focused Study picks at levels 8 and 16) appears at its levels only while the requirement holds. Race effects of kind `extra-feat` and `skill-ranks` take a `trait` too, and a race's `favoredClassTrait` names the trait that gives its second favored class.

A favored class option is a `choice-options` entry in `favored-benefit` with `favored: { perPicks: n, max: m }`. Its numeric stat, skill or feature-use effects apply once for every `n` picks, rounded down, multiplied by that count; `max` (1 to 20) caps the number of steps at the printed maximum. The dwarf fighter option is the example.

A feature `state` can have a `duration`: `{ rounds: <amount> }`, `{ minutes: <amount> }` (10 rounds each) or `{ hours: true }`. With turn tracking on, a rounds or minutes state starts with its rounds and Start my turn takes one off; when the last goes, the state ends and its effects leave the totals. Hours have no countdown and last until switched off or rest. Ending the encounter ends states with a rounds duration, and a rest ends every state with a duration. Not with `story`, and not on a feature whose `uses.per` is `rounds` (those spend rounds like rage). The switch appears on the Combat view by the kind of feature: with daily uses it spends a use, with uses per `minutes` it spends the duration from the reserve (a minute, or 60 for hours) and offers "Another minute" or "Another hour", and without uses it is free. `state.spends: { features: [id, …] }` on a feature without uses spends one use of the first listed feature that has one left (Channeled Shield Wall spends channel energy). Gate an effect on a state with `when`, and skip it while another state is on with `unless`, as Studied Defense does.

A number can count one class's levels: `classLevel: monk` makes the `level` term and `otherLevels` read that class (0 without it), so `{ level: {}, otherLevels: { divisor: 4 }, classLevel: monk }` gives a monk their monk level plus one per four levels in other classes, and anyone else one per four character levels. The explanation names "Monk level N" and "Other class levels N".

The `races` prerequisite (`ids` of at least two races) passes for any listed race. The `racial-trait` prerequisite passes while any listed race feature is active, so a replaced trait fails it. A metamagic feat can set `metamagic: 0` for no level increase.

The test-only Training source adds [Stone hall practice and Drill routine](../tests/fixtures/catalog/extension/grants.yaml) for Dwarves and Fighters. Its [options](../tests/fixtures/catalog/extension/options.yaml) also add Extra Training to Core's favored class benefit category. A grant points to the race or class that provides the allowance. The manifest identifies the source book for each option.

A combat option is a `combat-options` entry (`src/data/pf1e/<source>/combat-options.yaml`). It is either a switch in the Options panel or, with `action` and `lines`, an action line under a weapon in hand.

- **Who has it.** `feats`, `features` and `choiceOptions` list what gives the option; with none of them everyone has it. `when` lists states or options that must be on ("Needs Raging"), `excludes` switches other options off, `blockedBy` lists conditions, `terrain: true` blocks it on difficult terrain, and `blockedText` is the reason.
- **Numbers.** `step` is a number that `perStep` effects and damage multiply (`{ base: 1, level: { divisor: 4 }, levelBasis: bab }` is Power Attack's). `levelBasis` also takes `bab` and `caster-level`. An effect in `effects` is a `stat-modifier` that exists while the option is on; `negative` flips its sign, and `ranks` counts it only with that many skill ranks. `damage` adds to weapon damage by attack kind, with `twoHanded` and `offHand` multipliers. `extraAttacks` adds attacks to the line of that kind, `noAttacks` blocks every weapon, and `spends` takes uses of a feature (Raging Brutality spends rage rounds) when it is switched on and again at each Start my turn while kept on.
- **Text.** The tile writes the numbers itself, then `values` and `notes`. Write notes for what the app does not apply to anyone else (a bleed, a daze).
- **Action lines.** `action.kind` is `vital-strike` (`dice` 2 to 4), `single-attack` (an `attack` and `damage` change, or `strength` to replace the grip's Strength multiplier) or `note`, where `{hit}` stands for the weapon's first attack. `lines` limits it to attack kinds, a grip, weapon groups or weapon ids, and `replaces` hides actions it supersedes.
- **Changing an option from a feat or feature.** `option-modifier` replaces the two-handed multiplier (`twoHanded`), frees the first attack of a two-handed weapon (`firstAttack: two-handed`), adds Vital Strike's `dieBonus` and `confirm`, or adds a `note`. A `stat-modifier` with `when: <option id>` counts while that option is on, and shows on its tile as `<source>: <value>`.

The flags `double-slice`, `shield-master` and `two-handed-thrower` change how weapon lines are built.

## Spell components

A spell's optional `components` holds `df`, `materials`, `foci`, `variants` and a `note`. Item ids are checked when the catalog loads. `df` follows the spell's Components line.

## Add conditions, buffs and consumables

A `conditions` document lists the conditions and buffs players toggle on At the table. Each entry has a `category` (`condition` or `buff`), a plain-words `summary`, `effects` in the same vocabulary as features (without `when`) and optional `replaces` IDs. Activating an entry removes the ones it replaces. A condition can also set `perTurn: damage` (it takes the amount a player enters at the start of each turn, like bleed), `spell` (the spell ID whose Cast starts it) and `duration` (`perLevel` rounds per caster level, or fixed `rounds`; exactly one). The effect `{ kind: combat-flag, flag: … }` switches a combat rule: `flat-footed`, `denied-dex`, `half-speed`, `no-run`, `no-move`, `prone`, `no-two-hands`, `no-actions` or `extra-attack`. The loader rejects an unknown `replaces` ID or an invalid effect reference.

```yaml
kind: conditions
entries:
  - id: fatigued
    name: Fatigued
    category: condition
    summary: "-2 Str and Dex. Can't run or charge."
    replaces: [exhausted]
    effects:
      - { kind: ability-bonus, ability: str, value: -2, bonusType: untyped }
```

Items can set `consumable: true` (spent one at a time and removed at zero) or `uses: { count: 10 }` (a counter that stays at zero; `per: day` restores it on rest). A `type: spell-item` item with `form: potion`, `scroll` or `wand` lets the player pick a spell; code prices it from the spell level and caster level, so its `price` is 0. Spells with `potion: true` are offered as potions. Wands take spells of 4th level or lower and 50 charges.

## Lasting spells

A `lasting-spells` document lists spells that leave something on the battlefield, such as Spiritual Weapon or Call Lightning. Casting one from the Spells or Magus panel adds it to the Active spells panel on the Combat view. An entry's `id` is the spell's id (checked when the catalog loads, one entry per spell). Rule text stays in `texts/spells.yaml`.

- `duration`: `{ unit: round | minute | hour, perLevel }` or a fixed `{ rounds }`. Rounds are the unit the panel counts in (a minute is 10 rounds, an hour 600).
- `concentration: true` starts the spell concentrating: no countdown until the player stops concentrating, then it lasts its caster level in rounds. It needs a per-level duration.
- `dismissible: true` labels the end button `Dismiss` instead of `End`.
- `charges: { count, label: bolts | stones, button }` adds a counter and a button that spends one; the last one ends the spell. `attackCost: { rounds, button }` adds a button that takes rounds off the duration. An entry has one or the other.
- `lines` (at least one) each have a `label` and optional `action`, `attack`, `damage`, `critical`, `save` and `text`.

An amount is a whole number, or `{ every, max }`: one per `every` caster levels (default 1), up to `max`. `{ every: 3, max: 5 }` is 3 at caster level 11.

A line shows its parts in this order: `action`; the attack bonus (`base` is `bab`, `caster-level`, `melee` or `ranged`, plus an `ability` modifier or `casting` for the casting class's ability, `bonusOnly` to count a negative modifier as 0, an `enhancement` bonus, and `iterative` for a bonus for each iterative attack); the damage (`count`d`sides` plus `bonus`, then `type` and `per`); the threat range (`critical: { threat, multiplier }`, or `deity` for the favored weapon of the character's deity, else the alignment weapon); and the save (`Reflex DC 15 negates`, with the DC typed or worked out when the spell is cast). `text` follows as a note. A spell cast by an ally leaves out the attack and the deity threat range. A line with `critical: deity` needs an `attack`.

```yaml
kind: lasting-spells
entries:
  - id: spiritual-weapon
    duration: { unit: round, perLevel: 1 }
    dismissible: true
    lines:
      - label: Weapon
        action: "Move: new target"
        attack: { base: bab, ability: wis, iterative: true }
        damage: { count: 1, sides: 8, bonus: { every: 3, max: 5 }, type: force }
        critical: deity
        text: "One attack in the round it appears or changes target."
```

## Power lines

A feature or feat with `uses` shows in Special attacks. Give it a `combat` line so the player sees what to do at the table:

```yaml
combat: { action: "Standard", reach: "30 ft", attack: ranged-touch, effect: "{dice} force; hits automatically" }
```

- `action` is one of `Standard`, `Move`, `Swift`, `Immediate`, `Free`, `Full-round`, `1 minute`, `10 minutes`, `1 hour`, or exactly `{text}` when a value names the action. A catalog test checks this and that every power with uses (apart from states, Investigator inspiration and Ninja ki) has a line.
- `reach` is free text (`30 ft`, `15-ft cone`, `With one melee attack`). `attack` is `melee-touch` or `ranged-touch` and adds the touch bonus. `effect` is the effect with finished numbers.
- Quote every string. Inside a flow map a plain value can't contain `,` or `{`.
- Placeholders work in `action`, `reach` and `effect`. `{dice}`, `{amount}` and `{text}` read the record's first value; `{dice2}`, `{amount3}` and so on read the second and third. A value is found by its label, so a table row that isn't reached yet doesn't shift the others and its placeholder shows `—`.
  - `{dice}` is the leading number or dice of the value's text (`1d6 per round` gives `1d6`). `{amount}` is the same without its sign, so write `+{amount}` for a bonus. `{text}` is the whole text. `{dc}` is the save DC.
- Values the line doesn't use, and the DC when it doesn't use `{dc}`, show in a details line under the effect. Without a `combat` line, the summary, every value and the DC show.

## Item bonuses

- **`ability-check`** is a line under an ability score for bonuses on plain ability checks. It never changes a score, modifier or skill total. `vs` is optional and shows as written: `{ kind: ability-check, ability: cha, value: 2, bonusType: competence }`.
- **`until-dismissed`** is an activation duration for at-will switches. It has no countdown, so Start my turn and ending the encounter leave it on. It ends when the player ends it, when the item leaves its placement, or at a rest. An outcome that uses it can't mix in another duration: `duration: { kind: until-dismissed }`.
- **`pick`** is a skill or maneuver chosen per copy of an item, next to `wornOnly` on gear. `chosen` in its effects is replaced by the pick, and every skill or maneuver must give valid effects: `pick: { kind: skill, effects: [{ kind: skill-modifier, skill: chosen, value: 2, bonusType: circumstance }] }`.
- **`inherent`** is on a consumable gear item that is read at the table: `inherent: { ability: int, value: 2 }` saves a permanent inherent bonus on the character. The highest inherent bonus to one ability counts.

## Item weapon numbers

- **`enhancement`** is an amount that follows the enhancement bonus of the weapon end, armor or shield that holds the property, times `multiplier` (default 1). It works only as the `value` of an item ability's `effects` or of its activations' `sheet` effects, and can't combine with `level`, `table`, `ability`, `otherLevels` or `classLevel`: `{ kind: skill-modifier, skill: swim, value: { enhancement: { multiplier: 2 } } }`. Defending and Guardian save the number in the activation record when the power starts.
- **Property effects** apply while the weapon is in a hand (or worn, for a weapon worn on the body), not while it is carried or stored. Armor and shield property effects apply while worn.
- **`{type}`** in an effect's `vs` (like `{energy}` in a `defense` label) takes the creature type chosen on that copy: `{ kind: stat-modifier, stat: ac, value: 2, vs: "against {type} (also DR 2/—)" }`.
- **`weapon.sizeUp`** on a property makes that end's damage dice one size larger (Core Rulebook Table 6-5; a Small copy uses the weapon's Medium dice). A shield with it bashes one size larger: `weapon: { sizeUp: true }`.
- **`weapon.bashEnhancement`** makes a shield's bash count as at least that enhancement: `weapon: { sizeUp: true, bashEnhancement: 1 }`.
- **`weapon.enhancementWhen`** raises the enhancement bonus on the lines while a feature state is on, up to +5; the state must exist: `weapon: { enhancementWhen: { state: rage, value: 2 } }`.
- **`weapon.transfer`** marks a property whose power moves the enhancement bonus off the weapon's attack and damage lines. Pair it with an until-dismissed activation whose `sheet` effect uses `{ enhancement: {} }`: `weapon: { transfer: true }`.
- **`strike-enhancement`** is a worn item's enhancement bonus on unarmed strikes and natural attacks, 1 to 5. The highest counts. With `perRound: true` the lines note how many attacks per round get it: `{ kind: strike-enhancement, value: 3, perRound: true }`.
- **`strengthMinimum`** on a weapon with `strength: full` gives −2 on attacks below a Strength score, per size: `strengthMinimum: { small: 17, medium: 19 }`.
- **`oneHandedStrength`** on a weapon adds 1× Strength to damage in two hands, not 1½×: `oneHandedStrength: true`.
- **`lineNotes`** on a weapon shows notes on its lines: `lineNotes: ["+1 fire damage while lit"]`.
- A worn item's `proficiency` effect counts on weapon lines only. It doesn't change feat prerequisites or the Proficiencies panel.

## Item spell and armor numbers

- **`double-slots`** doubles the base slots of one spell level for every arcane class (bard, magus, sorcerer, witch, wizard) while the item is worn: `{ kind: double-slots, level: 1 }`. Slots per day show it as an item part; the first item for a level counts.
- **`armor-adjustment.feature`** counts the adjustment only while the character has that feature: `{ kind: armor-adjustment, maxDex: 2, feature: drow-weapon-familiarity }`.
- **`armor-adjustment.floor`** with `checkPenalty` shrinks the armor check penalty by that amount but never lifts it above `floor` (a penalty already above it stays): `{ kind: armor-adjustment, checkPenalty: 1, floor: -1 }`.
- **`ignore-age-penalties`** is a `flag` on a worn wondrous item that cancels the physical age penalties; the mental bonuses stay: `{ kind: flag, flag: ignore-age-penalties }`.
- **`onUse.rounds`** may now be up to 14,400 (one day of rounds): `onUse: { condition: item-armor-ointment, rounds: 4800 }`.

## Poisons and antivenom

A poison is `type: gear` with `section: poison` and a `poison` block; each needs the other. The block holds `type` (`contact`, `ingested`, `inhaled` or `injury`), the Fortitude `dc`, an optional `onset` text, `every` (the save interval as `{ count, unit }` with `round`, `minute`, `hour` or `day`; omit it for a single save), `saves` (the number of ongoing saves, or dice text such as `1d6` the player rolls; it needs `every`, and without it the poison lasts until cured), `cure` (consecutive saves to end it; omit for none), the `effect` in plain words and an optional `damage` list. Each damage entry names a `target` ability or `hp`, an `amount` (a number or dice text), `drain: true` for ability drain (not for `hp`), and `when: initial` or `when: secondary` when it applies only on the first or on later failed saves. The Shop and Inventory show the block as one line, the affliction tracker runs the saves, and failed saves ask the player for the rolled damage.

```yaml
  - id: medium-spider-venom
    name: "Medium spider venom"
    type: gear
    section: poison
    price: 15000
    weight: 0
    consumable: true
    craft: { skill: craft-alchemy, dc: 14 }
    poison: { type: injury, dc: 14, every: { count: 1, unit: round }, saves: 4, cure: 1, effect: "1d2 Str damage", damage: [{ target: str, amount: "1d2" }] }
```

`antivenom: true` marks gear that is made for one poison. The shop asks which poison, prices it at half that poison's price (so its own `price` is 0) and names it after the poison, and each poison makes its own stack.

## Containers, animals and vehicles

A `type: gear` item can set `container`: `volume` is guide text, `pounds` an enforced capacity (1 to 20,000), and `extradimensional: true` keeps the contents out of the owner's load. `carrier: true` marks a pack animal or land vehicle: once equipped, it holds gear like a backpack, and neither it nor its contents count toward the owner's load. A carrier can't be extradimensional. A carrier without an `animal` needs `section: transport`; a vehicle without `pounds` has no limit.

An item with `section: animal` can set `animal`. A pet is `animal: {}`, which keeps it out of the owner's load. A mount or pack animal gives `size`, `strength` and `speed` (`land`, plus optional `climb`, `swim`, `fly` and `flyManeuver`), with `quadruped: true` for creatures with more than two legs. Its carrying capacity is the Strength row times the size multiplier, and its heavy load caps what goes on it. `riders` lists the rider sizes (`small`, `medium`) it can carry; the Movement panel offers it as a mount to those characters. `combatTrained: true` and `exoticSaddle: true` show as notes. A carrier with an `animal` needs `animal.strength`.

```yaml
  - id: horse-light-combat-trained
    name: "Horse, light (combat trained)"
    type: gear
    section: animal
    price: 11000
    weight: 1200
    animal: { size: large, quadruped: true, strength: 16, speed: { land: 50 }, riders: [small, medium], combatTrained: true }
    container: { carrier: true }
```

Barding is not a record. Any armor that can be customized has a Barding option (`barding: medium` or `large` on the inventory entry): the base price ×2 or ×4 and the Medium weight ×1 or ×2, with other costs unchanged. The character can't equip barding. Put on an animal, it must match the animal's size, and medium or heavy barding slows the mount and grounds a flyer.

## Add a class, race or feat feature

A `features` document describes what a feature does on the sheet. Put it in a file such as `features-classes.yaml`. Each entry needs a `source` (a class `featureId` from the progression table, a class `level`, a `race`, a `feat`, or selected `option` IDs), a plain-words `summary`, and a list of `effects`. A feature is active while its source is present and the owner's level reaches `minLevel`. Inactive features never appear on the sheet.

Any number can be a plain value or a `Scale`. A Scale adds an optional `base`, a `level` term (`multiplier`, `divisor` and `offset`, rounded down), a `table` of `[level, value]` rows (the highest row at or below the level applies), an `ability` modifier (`abilityPositive` ignores penalties) and a `min` and `max`. Rage rounds per day are `{ base: 2, level: { multiplier: 2 }, ability: con }`. Use `uses`, `dc` and `values` to show these numbers on the sheet, and `effects` to change statistics, skills, defenses and senses. Bonuses carry a `bonusType`. Same-type bonuses take the highest, except `untyped` and `dodge` bonuses, which sum. Penalties always sum.

An effect with `vs` never changes a total. It appears as its own line, such as `Will +1 vs fear (Bravery)`. A condition that starts with `with`, `in`, `to`, `for`, `against`, `while`, `when`, `on`, `during`, `under`, `at`, `after` or `as` is shown as written; any other gets `vs ` in front. A `stat-modifier` on `cmb` or `cmd` takes `maneuvers: [trip, disarm]` (at least one, no duplicates, from bull-rush, dirty-trick, disarm, drag, grapple, overrun, reposition, steal, sunder, trip; never with `weapon` or `weaponGroup`). Without `vs` it counts in the CMB or CMD of those maneuvers in the Maneuvers panel and nowhere else, and it still shows as a line such as `+4 to trip`. With `vs` it stays a line of those maneuvers, such as `+4 racial CMD while standing on the ground`. The effect `{ kind: maneuver-safe, maneuvers: [trip] }` marks maneuvers that don't provoke an attack of opportunity. Homebrew can't use `maneuvers`. A feature with `state` becomes a toggle on the dashboard, and an effect with `when` applies only while that state is on. The toggle is saved with the character in `activeStates`.

```yaml
kind: features
entries:
  - id: barbarian-rage
    name: Rage
    source: { kind: class, classId: barbarian, featureId: rage }
    type: Ex
    summary: "Enter a fury that boosts Strength, Constitution and Will at the cost of AC."
    uses: { amount: { base: 2, level: { multiplier: 2 }, ability: con }, per: rounds }
    state: { id: rage, name: Raging }
    effects:
      - { kind: ability-bonus, ability: str, value: 4, bonusType: morale, when: rage }
      - { kind: stat-modifier, stat: ac, value: -2, when: rage }
  - id: fighter-bravery
    name: Bravery
    source: { kind: class, classId: fighter, featureId: bravery }
    summary: "A bonus on Will saves against fear."
    effects:
      - { kind: stat-modifier, stat: will, value: { table: [[2, 1], [6, 2], [10, 3]] }, vs: fear }
```

A feature with `uses.per: day` and a `state` spends one use when activated in Options. Set `encounter: true` to end it automatically when the encounter ends. For Judgment, the state lists `choices` with IDs that effects reference through `when`, and `choose` scales the number of active judgments from one to three.

A feature's `state` can list `blockedBy` condition IDs that stop it starting and an `after` condition with `roundsPerRound` that follows it (rage and fatigue). A feature can add `combatNote` (text after its first dice on attack cards) and `combat` (`action`, `reach`, `attack`, `effect` with `{dice}`, `{amount}` and `{dc}`) for the Special attacks panel; a feat can add `spends` (the feature ID whose uses it spends) and `combat`. The loader rejects an unknown `spell`, `blockedBy`, `after.effect` or `spends` ID, a `duration` with both fields, and an unknown class, race, feat, option, `featureId`, granted feat, language or skill, a `when` that names no state, a duplicate state ID, and a `minLevel` above 20. The test-only Training source adds a [feature with a scaled use count and a state](../tests/fixtures/catalog/extension/features.yaml).

Choice workspaces route by stable standard group IDs and typed grant pools. Ability adjustments appear in Ability scores, the favored benefit in Class, and language grants in Languages. Feats and other choices holds the remaining grants. Unknown or inactive saved slots remain reachable for correction.

The APG Witch prepares from the familiar’s separate spell collection. The APG and Ultimate Magic Witch spell-level overlays preserve the original sources of existing spells. The Witch’s patron adds spells at even Witch levels. Learning attempts live in the inventory log so one Undo can reverse the attempt and restore a used scroll.

The ACG Shaman marks each spirit ability with `shamanSpirit: ability | greater | true | manifestation | animal` and names its spirit option as the only `source.optionIds` entry. It carries no `minLevel`: the Shaman level decides when it applies, from the main spirit at 1, 8, 16 and 20, and from today's wandering spirit at 4, 12 and 20 with the full Shaman level. `spell-grants` documents may hold `shaman:`, one list per `shaman-spirit-*` option with exactly one spell at each level from 1 to 9; a spell the character's sources lack is skipped. The wandering spirit and wandering hexes are saved in `session.shaman` (`wanderingSpirit`, `wanderingHexes`), checked by `shamanDay` in `src/engine/shaman.ts` and cleared by a rest. Spirit magic is one slot for each castable spell level, counted in `session.slotsUsed['shaman-spirit-magic']`. A Witch Hex option (`shaman-witch-hex-*`) borrows a Witch hex record through `featuresOf`, and the hex panel shows it with Wisdom and shaman level.

The APG Alchemist keeps a class-specific formula book, mixes extracts and brews eligible known formulae as potions. Extract progression does not satisfy spellcasting prerequisites or permit scroll and wand creation. Infusion records the recipient while keeping the daily slot committed; Combine Extracts spends one slot two levels above the higher formula. Rest starts the next preparation day and clears recipient and consumption state. Bomb throws use a shared daily counter. Mutagen doses, derived bonuses and remaining in-game time are shared between Combat and Today. Use Start my turn or Advance mutagen time to advance the timer; ending an encounter preserves it. Discovery cards describe effects the player resolves at the table. APG source toggles suspend actions and effects while retaining stored choices and doses. Keep character exports before opening Alchemist records in an older build.

The Ultimate Combat Gunslinger advances through level 20, with firearm training and deed choices on the character sheet. In emerging or commonplace gun settings, claim the battered starting firearm in Inventory. You can sell it for the rolled scrap value or restore it through Gunsmithing in Craft. In At the table, use **Grit and deeds** to track the Gunslinger or Amateur Gunslinger pool, record recoveries, and spend grit on deeds. Undo restores grit together with any recorded change to your character or inventory.

## Choices inside a rule

A `rule-choices` document (`src/data/pf1e/<source>/rule-choices.yaml`) lets a feat, a trait or class feature, or a favored class option ask the player for one value. The pick is saved in `CharacterChoices.ruleChoices`, from the rule choice id to one value per slot, and can change at any time.

```yaml
kind: rule-choices
entries:
  - id: elemental-focus-energy
    name: Energy type
    source: { kind: feat, id: elemental-focus }
    pool: { kind: energy }
    effects:
      - { kind: spell-modifier, stat: dc, value: 1, descriptors: [chosen] }
```

- `source` is a `feat`, a `feature` or a `favored` option. `count` gives more slots per copy; `slotPer` (favored only) gives one slot for every that many steps.
- `pool` lists the values: `options` (listed with their own effects), `energy`, `spell` (`castable`, `focused`), `casting-class`, `skill` (`groups`, `ability`, `ids`, `minRanks`), `maneuver`, `shield`, `weapon`, `grant` (the options of another choice, `owned`, `except`) and `power`.
- In `effects`, an id or list entry that is exactly `chosen` becomes the picked value, and `{chosen}` in `vs`, `label` or `note` becomes its text. The filled effect must still be valid; the loader checks it for every value it knows.
- `pickedFor` limits the values to those picked for another rule choice, `limit: hit-dice` caps a caster level bonus at the character level, `heldValue` replaces the value when the character also owns the picked option, and `scale: half-favored-enemy` uses half the favored enemy bonus.
- New effects: `{ kind: shield-cmd, when: equipment-shield-heavy }` adds the worn shield's base bonus and its feat bonuses to CMD, and `{ kind: spell-perfection, spells: [fireball] }` counts feat bonuses to that spell twice. A `spell-modifier` takes `spells: [fireball]` for one spell.
- A rule choice stays while its source feat, feature or option is in the catalog. Picks of a rule the character no longer has stay saved and do nothing.

## Substitute an ability

Use `ability-substitute` when a rule uses a different ability modifier for an existing statistic.

| Field | Values |
| --- | --- |
| `kind` | `ability-substitute` |
| `ability` | The new ability, one of `str`, `dex`, `con`, `int`, `wis` or `cha` |
| `from` | One or more ordinary abilities the effect can replace. Omit the new ability from this list. |
| `target` | `skill`, `fort`, `ref`, `will`, `ac`, `cmb`, `cmd`, `initiative`, `attack` or `damage` |
| `skill` | Required for `skill` only. Use a skill ID or the `knowledge`, `craft` or `perform` family. |
| `mode` | Omit for a mandatory replacement. Use `best` when the new ability applies only if it gives a higher value. |
| `weapon` | Optional weapon ID or `deity-favored`, which uses the character's chosen deity's favored weapon. |
| `attack` | Optional attack mode, one of `melee`, `thrown` or `ranged`. |
| `oneHanded` | Optional `true`. Requires the main-hand grip, a free off hand and no worn shield. |

The weapon fields apply to `attack` and `damage` only. The sheet checks `from` against the ordinary ability for the stat or weapon line, including Weapon Finesse for melee attacks. It uses the highest applicable mandatory replacement first, with ties going to the first in record order. An applicable `best` effect can then replace that result if its value is strictly higher. Weapon damage swaps apply to melee and thrown weapons with `strength: full`. They compare the damage contribution after grip scaling, including half damage in the off hand and one-and-a-half damage with a qualifying two-handed grip.

Pragmatic Activator always uses Intelligence for Use Magic Device.

```yaml
- { kind: ability-substitute, ability: int, from: [cha], target: skill, skill: use-magic-device }
```

Fencing Grace uses Dexterity for melee damage with a one-handed rapier when it gives a higher value.

```yaml
- { kind: ability-substitute, ability: dex, from: [str], target: damage, weapon: rapier, attack: melee, oneHanded: true, mode: best }
```
