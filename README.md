# Cauldron

Cauldron is a free Pathfinder First Edition character workbench at https://cauldron.sysf.app. It covers the full Core Rulebook (7 races, 11 classes, levels 1–20 with multiclassing), plus the alchemist, cavalier, inquisitor, oracle and witch classes, character traits, alternate racial traits, favored class options, feats and spells from the Advanced Player's Guide. Ultimate Equipment adds weapons, armor, special materials, special abilities, gear, kits, services and a first batch of passive worn magic items (rings of energy resistance, amulets of bullet protection and more). Ultimate Combat adds the Samurai and Gunslinger classes, grit feats, feats with style stances, spells and firearms. The 2011 Pathfinder RPG Ultimate Magic catalog adds the magus class, 226 spells and feats for supported classes. Ultimate Campaign adds 138 character traits, drawbacks that grant an extra trait, and story feats whose goals you can mark completed. Ultimate Intrigue adds 100 spells for supported classes, 94 feats including the Fox, Owl and Street style stances, and teamwork feats for inquisitors and cavaliers. Optional Carrion Crown campaign traits can be enabled per character. It also supports crafting, companions and mounts, per-character homebrew items and boons, a play sheet for the table and optional sync between devices. Player documentation lives in the app at `/guide/`.

## Develop locally

Use Node 22.23.4 or newer and the pnpm version pinned in `package.json`. Run `pnpm safe-chain-verify` from a directory without a JavaScript project to confirm Safe Chain before installing dependencies.

```sh
pnpm install --frozen-lockfile
pnpm run dev --background
```

Open [the development site](http://localhost:4321). Use `pnpm exec astro dev status` and `pnpm exec astro dev logs` to inspect the server, and `pnpm exec astro dev stop` to stop it.

```sh
pnpm test
pnpm run check
pnpm run build
pnpm run preview --background
```

Open [the built preview](http://localhost:4321) after stopping the development server. Use `pnpm exec astro preview stop` to stop the preview. Cauldron serves prerendered pages from a Node server (`@astrojs/node`, standalone). Only the sync API routes run on demand, and without a server store configured the app works fully offline with sync off.

The browser keeps the roster per origin, so `localhost:4321` and `127.0.0.1:4321` have separate rosters.

## Sync server

Sync stores one character per object. Server settings, read at request time:

| Variable | Purpose |
| --- | --- |
| `AWS_BUCKET` | S3 bucket for synced characters. Without it, sync answers 503 (in `pnpm dev`, an in-memory store is used instead). |
| `AWS_REGION` or `AWS_DEFAULT_REGION` | Region, default `eu-central-1`. |
| `AWS_ENDPOINT` | Optional S3-compatible endpoint (path-style addressing). |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | Credentials from the AWS SDK default chain. |

Each character is one object, `characters/<id>-<readToken>.json`, where the read token is the base64url SHA-256 of the write secret. Objects are capped at 256 KB. In production the bucket is `app-pf-cauldron` (`module "s3-pf-cauldron"` in sysf-orchestrator `terraform/legacy`), whose lifecycle expires objects 365 days after their last change. The ingress has no rate limiting yet.

## Hosting

Production runs on the SyS-F K3s cluster from sysf-orchestrator `k3s/apps/pf-featforge` at `cauldron.sysf.app`. Flux deploys each released image in the 1.x range. The pod maps the `/k3s/s3/pf-cauldron` parameter (`S3_*` keys) to the `AWS_*` variables above.

## Rules sources

The cavalier and samurai class rules come from the legacy PRD. [Cavalier](https://legacy.aonprd.com/advancedPlayersGuide/baseClasses/cavalier.html) · [Samurai](https://legacy.aonprd.com/ultimateCombat/classes/samurai.html)

Core deity names and descriptive references use [Paizo’s Community Use Policy](https://paizo.com/licenses/communityuse). The policy notice and maintainer contact appear on the site’s Rules sources and license page at `/sources/`. See the [catalog provenance](src/data/pf1e/core/PROVENANCE.md), the [Advanced Player's Guide provenance](src/data/pf1e/apg/PROVENANCE.md), the [Ultimate Equipment provenance](src/data/pf1e/ue/PROVENANCE.md), the [Ultimate Combat provenance](src/data/pf1e/uc/PROVENANCE.md), the [Ultimate Magic provenance](src/data/pf1e/um/PROVENANCE.md), the [Ultimate Campaign provenance](src/data/pf1e/uca/PROVENANCE.md), the [Ultimate Intrigue provenance](src/data/pf1e/ui/PROVENANCE.md), the [Carrion Crown Player's Guide provenance](src/data/pf1e/carrion-crown/PROVENANCE.md) and the [included Open Game License](src/data/pf1e/core/OGL-1.0a.txt) for the rules content.

## Package and release

Build the site before packaging it so Docker uses the checked output. The build writes `dist/client` (static files and the service worker) and `dist/server/entry.mjs`, which is bundled to run without `node_modules`.

```sh
pnpm run build
docker build --target production -t pf-cauldron:local .
docker run --rm --read-only --tmpfs /tmp -p 127.0.0.1:4387:8080 pf-cauldron:local
```

The image runs `node dist/server/entry.mjs` as the `node` user. `pnpm run check:offline` checks the precache in `dist/client`, and `pnpm run check:server` starts the built server from a copy without `node_modules` and checks its main routes.

Open [the local image](http://localhost:4387/). The same image serves the roster, dashboard, section URLs, guide, rules sources and generated assets. To check the character flow in an isolated headless Firefox profile, run `node scripts/acceptance.mjs http://localhost:4387/`.

Pull requests check types, tests, the built output, the server smoke test and HTTP responses from the image. A qualifying merge into `main` publishes a GitHub release and the image `ghcr.io/bart-sysf/pf-cauldron:<version>`. Semantic-release selects the version. `breaking:` requests a major bump, `feat:` a minor bump, and `fix:` or `chore:` a patch bump. The Git tag, `VERSION` and `CHANGELOG.md` come from that release. A Trivy scan reports fixable high and critical findings after the image publishes.

GHCR controls package visibility separately from repository visibility. The first publish creates a private package by default. Sign in to GHCR with package read access before inspecting or pulling a private image.

```sh
gh release view --repo bart-sysf/pf-cauldron v<version>
docker buildx imagetools inspect ghcr.io/bart-sysf/pf-cauldron:<version>
```

If GitHub release succeeds but the image upload fails, rerun the original approved workflow so it can recover that version from the Git tag and publish the verified image. An existing tag stays intact. For a defective release, merge a reviewed fix or revert to release a new version. Any live deployment requires a separate SyS-F orchestrator pull request.

## Extend the catalog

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

The loader includes this file in the next build. An existing rule operation needs only YAML. A new operation needs corresponding schema and engine support. Run `pnpm test` and `pnpm run build` to validate the catalog. See the [expansion fixture](tests/fixtures/catalog/extension/feats.yaml) and [rules provenance](src/data/pf1e/core/PROVENANCE.md) for examples and the [Open Game License](src/data/pf1e/core/OGL-1.0a.txt) for distribution terms.

Weapons, ammunition, armor and shields carry a `made` list describing their composition. Material entries define their `fits` rules, `price` parts, `weight` and changes to `armor`, `shield` or `weapon` statistics. They can also specify a `penalty`, a `fragile` quality and optional `strengthened` rules. [Bone](src/data/pf1e/ue/item-materials.yaml) is half price and fragile, reduces weapon damage or the item's armor or shield bonus, and can be magically strengthened to remove those drawbacks.

Gear such as `fighters-kit` can define a `kit` list. Each part references an `item`, defaults to a quantity of one and can include a `spell` for a potion. The shop unpacks the kit into inventory items and logs one transaction that can be undone together.

Gear and services can set a `priceRange` in copper pieces. The entry's `price` equals the minimum, and the maximum is optional. For example, `banner` accepts 1–20 gp. The inventory records the paid unit price and uses it to calculate resale value.

Gear such as `earplugs` sets `wornOnly: true` to apply its effects only while the item occupies a worn slot.

A `services` document defines payments that only appear in the gold log. For example, `common-inn-stay` costs 50 cp per night. A service with `spellcasting: true` calculates the price from the selected spell, caster level and costly components.

A `spell-levels` document adds class levels to spells defined elsewhere. APG lists `{ spell: cure-light-wounds, levels: { inquisitor: 1 } }` to add the spell to the inquisitor list. The loader checks that the spell and class exist and that the spell has no level for that class yet.

Oracle uses the enabled cleric list for ordinary spell choices. APG's `spell-grants-oracle.yaml` lists automatic spells under the mystery or curse option that grants them. Each entry gives the spell ID, Oracle spell level, unlock threshold and whether the threshold uses Oracle or effective curse level. The builder grants cure or inflict spells from the option picked on the first Oracle level. At the table, Oracle spell slots and revelation counters reset on rest. Nature's Bonded Mount is picked on the Mount tab.

An `any-of` prerequisite passes when one of its `rules` passes. Crane Style uses `{ kind: any-of, rules: [{ kind: minimum-bab, value: 2 }, { kind: minimum-class-level, id: monk, value: 1 }] }`.

A `feat-count` prerequisite checks whether the character has at least `count` of the listed feat `ids`. The `label` names the group of feats in the requirement message.

A stat or skill modifier with a `when` list applies while every listed gate is on. Crane Style's extra dodge AC while fighting defensively uses `when: [crane-style, fighting-defensively]`.

The `fighting-defensively` and `total-defense` gates follow the corresponding combat options.

Set `state.stance: true` on a feat feature to add a style toggle. Stances spend no uses. The usual limit is one active style, or two with Combat Style Master. Set `state.encounter: true` to end the stance when the encounter ends or the character rests.

### Add a race or class choice

Put each bundled source in its own directory under `src/data/pf1e/`, with one `manifest` document. Give entities and options unique IDs across all sources. Group IDs and grant IDs each have their own namespace. Keep them stable because stored drafts refer to grant slots and option IDs.

A `choice-groups` entry sets the category name and its order. A `choice-grants` entry gives that group an allowance, a pool and an optional owner. The owner can require a named race or class, or any class. A fixed allowance takes one to ten picks. Language grants use the final Intelligence modifier and the race's `bonusLanguages` list. Feat grants specify `general` or `combat`. A fixed feat allowance creates one slot per pick and uses the grant ID for the first, then appends `:2`, `:3`, and so on. Existing `extra-feat` race and class effects produce the same slots.

A `choice-options` entry can join an existing group or target one grant using `grantId`. Requirements can name a `race` or `class`, require `any-class`, or check a `minimum-ability` against the final ability score. Options can modify a statistic or add skill ranks. An ability adjustment pool takes one pick and accepts explicit ability adjustments with identity-based requirements. This lets adjustments count toward later qualifications.

A class can set `alternateOf` to its parent class ID. The samurai sets `alternateOf: cavalier` so a character cannot advance in both classes.

A choice option can set `companion` to the ID of its companion entry. For example, `cavalier-mount-horse` sets `companion: horse`.

An effect can use the `charge` gate for the Charge option and the `mounted` gate for a mounted rider. Cavalier's charge uses `when: [charge, mounted]` so its attack and AC adjustments apply together on a mounted charge.

An option in a class-owned grant can use `featuresOf` to activate the features of another option at the owning class level. An inquisitor's War domain uses `featuresOf: cleric-domain-war`. If the character also holds War as a cleric, both class levels count for its powers.

An alternate racial trait is a `choice-options` entry in an `alternate-racial-traits` grant owned by a race. `replaces` lists the race feature IDs it removes. The entry's effects live on a `features` entry whose source is that option. For example, the dwarf Ancient Enmity option has `replaces: [dwarf-hatred]` and `prerequisites: [{ kind: race, id: dwarf }]`.

A choice grant with `trait` belongs to that race feature and disappears when the trait is replaced. A grant with `requiresOption` exists only while that option is an effective pick. Race effects of kind `extra-feat` and `skill-ranks` take a `trait` too, and a race's `favoredClassTrait` names the trait that gives its second favored class.

A favored class option is a `choice-options` entry in `favored-benefit` with `favored: { perPicks: n }`. Its numeric stat, skill or feature-use effects apply once for every `n` picks, rounded down, multiplied by that count. The dwarf fighter option is the example.

The `races` prerequisite (`ids` of at least two races) passes for any listed race. The `racial-trait` prerequisite passes while any listed race feature is active, so a replaced trait fails it. A metamagic feat can set `metamagic: 0` for no level increase.

The test-only Training source adds [Stone hall practice and Drill routine](tests/fixtures/catalog/extension/grants.yaml) for Dwarves and Fighters. Its [options](tests/fixtures/catalog/extension/options.yaml) also add Extra Training to Core's favored class benefit category. A grant points to the race or class that provides the allowance. The manifest identifies the source book for each option.

### Spell components

A spell's optional `components` holds `df`, `materials`, `foci`, `variants` and a `note`. Item ids are checked when the catalog loads. `df` follows the spell's Components line.

### Add conditions, buffs and consumables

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

### Add a class, race or feat feature

A `features` document describes what a feature does on the sheet. Put it in a file such as `features-classes.yaml`. Each entry needs a `source` (a class `featureId` from the progression table, a class `level`, a `race`, a `feat`, or selected `option` IDs), a plain-words `summary`, and a list of `effects`. A feature is active while its source is present and the owner's level reaches `minLevel`. Inactive features never appear on the sheet.

Any number can be a plain value or a `Scale`. A Scale adds an optional `base`, a `level` term (`multiplier`, `divisor` and `offset`, rounded down), a `table` of `[level, value]` rows (the highest row at or below the level applies), an `ability` modifier (`abilityPositive` ignores penalties) and a `min` and `max`. Rage rounds per day are `{ base: 2, level: { multiplier: 2 }, ability: con }`. Use `uses`, `dc` and `values` to show these numbers on the sheet, and `effects` to change statistics, skills, defenses and senses. Bonuses carry a `bonusType`. Same-type bonuses take the highest, except `untyped` and `dodge` bonuses, which sum. Penalties always sum.

An effect with `vs` never changes a total. It appears as its own line, such as `Will +1 vs fear (Bravery)`. A feature with `state` becomes a toggle on the dashboard, and an effect with `when` applies only while that state is on. The toggle is saved with the character in `activeStates`.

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

A feature's `state` can list `blockedBy` condition IDs that stop it starting and an `after` condition with `roundsPerRound` that follows it (rage and fatigue). A feature can add `combatNote` (text after its first dice on attack cards) and `combat` (`action`, `reach`, `attack`, `effect` with `{dice}`, `{amount}` and `{dc}`) for the Special attacks panel; a feat can add `spends` (the feature ID whose uses it spends) and `combat`. The loader rejects an unknown `spell`, `blockedBy`, `after.effect` or `spends` ID, a `duration` with both fields, and an unknown class, race, feat, option, `featureId`, granted feat, language or skill, a `when` that names no state, a duplicate state ID, and a `minLevel` above 20. The test-only Training source adds a [feature with a scaled use count and a state](tests/fixtures/catalog/extension/features.yaml).

Choice workspaces route by stable standard group IDs and typed grant pools. Ability adjustments appear in Ability scores, the favored benefit in Class, and language grants in Languages. Feats and other choices holds the remaining grants. Unknown or inactive saved slots remain reachable for correction.

The APG Witch prepares from the familiar’s separate spell collection. The APG and Ultimate Magic Witch spell-level overlays preserve the original sources of existing spells. The Witch’s patron adds spells at even Witch levels. Learning attempts live in the inventory log so one Undo can reverse the attempt and restore a used scroll.

The APG Alchemist keeps a class-specific formula book, mixes extracts and brews eligible known formulae as potions. Extract progression does not satisfy spellcasting prerequisites or permit scroll and wand creation. Infusion records the recipient while keeping the daily slot committed; Combine Extracts spends one slot two levels above the higher formula. Rest starts the next preparation day and clears recipient and consumption state. Bomb throws use a shared daily counter. Mutagen doses, derived bonuses and remaining in-game time are shared between Combat and Today. Use Start my turn or Advance mutagen time to advance the timer; ending an encounter preserves it. Discovery cards describe effects the player resolves at the table. APG source toggles suspend actions and effects while retaining stored choices and doses. Keep character exports before opening Alchemist records in an older build.

The Ultimate Combat Gunslinger advances through level 20, with firearm training and deed choices on the character sheet. In emerging or commonplace gun settings, claim the battered starting firearm in Inventory. You can sell it for the rolled scrap value or restore it through Gunsmithing in Craft. In At the table, use **Grit and deeds** to track the Gunslinger or Amateur Gunslinger pool, record recoveries, and spend grit on deeds. Undo restores grit together with any recorded change to your character or inventory.
