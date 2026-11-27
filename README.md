# Cauldron

Cauldron is a local character builder for Pathfinder First Edition. The Core starter catalog covers an unequipped level 1 Human or Dwarf Fighter or Rogue, including point-buy, rolled or manually entered ability scores, skill ranks, feats, languages, and a favored class benefit.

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

The browser saves your character roster in IndexedDB. Use the same browser, host and port to reopen a bookmark. For example, `localhost:4321` and `127.0.0.1:4321` have separate rosters. Clearing this site’s browser data removes that roster.

## Create and resume a character

Open **Saved characters** at `/` to start a new character or reopen a sheet. New characters start with Character information, followed by Ability scores, Class and favored benefit, Skills, Languages, and Feats and other choices. Every step allows incomplete inputs and offers a return to the dashboard. Name, race and class are required for completion. Deity and appearance details are optional and do not change statistics. Selecting a Core Rulebook deity makes a compatible alignment required for completion. Physical descriptions accept plain text and units.

The roster shows an open-action count for each character. The dashboard shows the whole character, derived unequipped statistics and remaining actions. Each editable heading opens its standalone editor, including sections that are still empty. Correction actions open the relevant control for a missing choice or retained conflict. Skills disclose their ranks and totals. Automatic grants and selected choices retain their granting owner and source. Changes to race, class or abilities keep invalid selections visible until cleared.

**Resume creation** opens the saved wizard step or the earliest unresolved section after Finish. Standalone edits preserve the wizard checkpoint. Bookmark a sheet at `/dashboard/?character=<id>` or a step at `/create/abilities/?character=<id>` or `/edit/skills/?character=<id>`. These links support direct loads, reload, and browser history. Older hash bookmarks open the same step and ask you to choose a sheet when the roster contains several.

### Generate ability scores

- **Point buy** starts six base scores at 10 with a Standard Fantasy budget of 15. Low (10), High (20) and Epic (25) presets are available. Purchases use the Core cumulative costs for scores 7–18, and lowering scores refunds points. The budget must be spent exactly for completion. Changing a preset keeps allocations and can expose an overage.
- **Roll** generates six independent 4d6 results, dropping the lowest die from each. Assign each result once, including separately identified equal totals. Assignments and actual dice survive saving and reloading. Only an intentional roll or reroll creates new dice.
- **Manual** accepts six whole-number base scores from 3–18, with blank entries allowed while incomplete. It has no point budget.

Method changes that replace entered values can be cancelled. Racial adjustments apply after base generation, including selectable adjustments on the ability page. The dashboard shows base, racial adjustment, final score and modifier separately.

The roster upgrade automatically moves a compatible single-character save under its original ID. Early saves reopen with manual ability generation and optional identity details blank. Unsupported records stay intact and the roster shows a recovery notice. If an older tab blocks the upgrade, close old Cauldron tabs and retry. If two tabs change the same character, Cauldron preserves the first committed revision and offers the other tab a reload. The character menu’s **Delete this character** link asks for confirmation before removing the sheet from this browser.

### Buy skill ranks

In **Skills**, Buy or Refund stages rank changes and updates the preview totals and remaining allowance. Each level 1 skill holds up to one rank. A trained class skill receives +3 in addition to its rank and ability modifier. **Apply ranks** or **Save** commits the batch. **Cancel** clears the pending changes. The dashboard displays saved assignments and links to a pending batch. Leaving the page with an uncommitted batch can prompt you to stay.

### Craft potions, scrolls, wands and alchemy

The **Craft** tab at `/craft/?character=<id>` follows the Core Rulebook. It tracks one project at a time, pays the raw materials when the project starts and puts the finished item in the Inventory. Cauldron has no calendar, so the page states the one-magic-item-a-day rule and trusts you. It never rolls dice. Roll at the table and enter the check total. **Take 10** fills it in.

- **Potions, scrolls and wands** need Brew Potion, Scribe Scroll or Craft Wand. Pick a spell the class can cast (a wizard needs it in the spellbook, a sorcerer or bard needs to know it) and a caster level. The market price, materials (half the price plus costly material components, ×50 for a wand), time and DC follow from them. A potion or scroll of 250 gp or less takes 2 hours, anything else 8 hours per 1,000 gp. **Accelerate** adds 5 to the DC and halves the time. The component cost is prefilled from a fixed “worth N gp” material component in the spell text and stays editable.
- **Logging work** adds 8 hours for a downtime day or 2 for an adventuring day, and expends the spell as if cast: a prepared entry, or a slot for a spontaneous caster. When the hours are done, record the check. Meeting the DC makes the item, missing by 1 to 4 wastes the materials, and missing by 5 or more makes a cursed item that your GM describes.
- **Alchemy** makes the Core Craft (alchemy) items (acid, alchemist's fire, smokestick, tindertwig, antitoxin, sunrod, tanglefoot bag, thunderstone) in quantities up to 99. Record a weekly or daily check, optionally at +10 DC. Progress is the total times the DC, and a check that misses by 5 or more ruins half the materials, which you pay for again.
- Every Craft action has one step of **Undo**, and a finished project goes in a short history. Abandoning a project loses its materials.

### Spell components

Spells with a costly material component, a costly focus or a divine focus (DF) check the Inventory before they are cast. Components are catalog items in the **Spell components** Shop category, one item per distinct material and value (for example Gold dust (25 gp)). Cheap components stay covered by the spell component pouch.

- **What counts.** Only equipped and carried entries count, including entries in a container. Stored entries never do. Materials are used up by the cast. A focus and a divine focus (a holy symbol for clerics and paladins, holly and mistletoe for druids and rangers) only have to be carried.
- **Casting.** The Combat and At the table screens show a line under each spell: `Uses Gold dust (25 gp)` or `Missing Gold dust (25 gp)`. Combat and spontaneous casters get a **Cast anyway** button when something is missing. Ticking a prepared spell on At the table opens a sheet instead. A spell that scales with a count, such as Animate dead, or has two costs, such as Restoration, opens the same sheet to ask for the count or the cost. Casting anyway still uses up the materials you carry.
- **Restoring.** Restoring a cast spell offers **Return components**, checked by default. The **Return components when you restore a spell** setting on the Settings page changes that default per character. At the table, **Undo** puts everything back, including the materials. Resting forgets what a cast used.
- **Crafting.** A potion, scroll or wand uses carried component items first and prefills the **Costly material components** coins only for the rest. For a spell with a count or two costs, crafting uses the base quantity and the first cost, and the extra goes in the coin field.
- **Catalog.** A spell's optional `components` holds `df`, `materials`, `foci`, `variants` and a `note`. Item ids are checked when the catalog loads. `df` follows the spell's Components line.

## Sync and share

Sync keeps one character up to date on several devices. No account or personal details are involved.

- **Turn on sync.** In a character's menu, choose **Sync to another device**, then **Turn on sync**. Cauldron stores the character on its server under a secret link and shows it as a QR code, with **Copy link** and, where the device supports it, **Share**.
- **Open the edit link.** `/link/#c=<id>&k=<secret>` puts the character in that browser's roster and links it. The secrets stay in the URL fragment, which browsers never send to a server. Both devices then push their changes after a short delay and pull the other's when the app opens, becomes visible or comes back online.
- **Conflicts.** When both devices changed, a sheet asks which version to keep. Nothing is overwritten silently.
- **Stop syncing.** **Stop syncing** deletes the synced copy and revokes every link. Deleting a linked character offers to delete the synced copy too. To rotate a link, stop syncing and turn it on again.
- **Read-only link.** `/view/#c=<id>&r=<token>` shows the sheet without edit controls. **Save a copy to this device** keeps an unlinked copy.
- **Export all characters.** The roster's **Export all characters** downloads one `cauldron-roster-<date>.json` file. **Import characters** accepts it and single character exports. Neither includes sync links.

Server settings, read at request time:

| Variable | Purpose |
| --- | --- |
| `AWS_BUCKET` | S3 bucket for synced characters. Without it, sync answers 503 (in `pnpm dev`, an in-memory store is used instead). |
| `AWS_REGION` or `AWS_DEFAULT_REGION` | Region, default `eu-central-1`. |
| `AWS_ENDPOINT` | Optional S3-compatible endpoint (path-style addressing). |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | Credentials from the AWS SDK default chain. |

Each character is one object, `characters/<id>-<readToken>.json`, where the read token is the base64url SHA-256 of the write secret. Objects are capped at 256 KB. The bucket's lifecycle rule (set up outside this repository) expires them 365 days after the last change. Rate limiting belongs to the ingress.

## Rules sources

Core deity names and descriptive references use [Paizo’s Community Use Policy](https://paizo.com/licenses/communityuse). The policy notice and maintainer contact appear on the site’s Rules sources and license page at `/sources/`. See the [catalog provenance](src/data/pf1e/core/PROVENANCE.md) and the [included Open Game License](src/data/pf1e/core/OGL-1.0a.txt) for the rules content.

## Package and release

Build the site before packaging it so Docker uses the checked output. The build writes `dist/client` (static files and the service worker) and `dist/server/entry.mjs`, which is bundled to run without `node_modules`.

```sh
pnpm run build
docker build --target production -t pf-featforge:local .
docker run --rm --read-only --tmpfs /tmp -p 127.0.0.1:4387:8080 pf-featforge:local
```

The image runs `node dist/server/entry.mjs` as the `node` user. `pnpm run check:offline` checks the precache in `dist/client`, and `pnpm run check:server` starts the built server from a copy without `node_modules` and checks its main routes.

Open [the local image](http://localhost:4387/). The same image serves the roster, dashboard, section URLs, rules sources and generated assets. To check the character flow in an isolated headless Firefox profile, run `node scripts/acceptance.mjs http://localhost:4387/`.

Pull requests check types, tests, the built output, the server smoke test and HTTP responses from the image. A qualifying merge into `main` publishes a GitHub release and the image `ghcr.io/bart-sysf/pf-featforge:<version>`. Semantic-release selects the version. `breaking:` requests a major bump, `feat:` a minor bump, and `fix:` or `chore:` a patch bump. The Git tag, `VERSION` and `CHANGELOG.md` come from that release. A Trivy scan reports fixable high and critical findings after the image publishes.

GHCR controls package visibility separately from repository visibility. The first publish creates a private package by default. Sign in to GHCR with package read access before inspecting or pulling a private image.

```sh
gh release view --repo bart-sysf/pf-featforge v<version>
docker buildx imagetools inspect ghcr.io/bart-sysf/pf-featforge:<version>
```

If GitHub release succeeds but the image upload fails, rerun the original approved workflow so it can recover that version from the Git tag and publish the verified image. An existing tag stays intact. For a defective release, merge a reviewed fix or revert to release a new version. Use a roster-aware build on the same browser origin to recover after the database upgrade. Any live deployment requires a separate SyS-F orchestrator pull request.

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

### Add a race or class choice

Put each bundled source in its own directory under `src/data/pf1e/`, with one `manifest` document. Give entities and options unique IDs across all sources. Group IDs and grant IDs each have their own namespace. Keep them stable because stored drafts refer to grant slots and option IDs.

A `choice-groups` entry sets the category name and its order. A `choice-grants` entry gives that group an allowance, a pool and an optional owner. The owner can require a named race or class, or any class. A fixed allowance takes one to ten picks. Language grants use the final Intelligence modifier and the race's `bonusLanguages` list. Feat grants specify `general` or `combat`. A fixed feat allowance creates one slot per pick and uses the grant ID for the first, then appends `:2`, `:3`, and so on. Existing `extra-feat` race and class effects produce the same slots.

A `choice-options` entry can join an existing group or target one grant using `grantId`. Requirements can name a `race` or `class`, require `any-class`, or check a `minimum-ability` against the final ability score. Options can modify a statistic or add skill ranks. An ability adjustment pool takes one pick and accepts explicit ability adjustments with identity-based requirements. This lets adjustments count toward later qualifications.

The test-only Training source adds [Stone hall practice and Drill routine](tests/fixtures/catalog/extension/grants.yaml) for Dwarves and Fighters. Its [options](tests/fixtures/catalog/extension/options.yaml) also add Extra Training to Core's favored class benefit category. A grant points to the race or class that provides the allowance. The manifest identifies the source book for each option.

### Add conditions, buffs and consumables

A `conditions` document lists the conditions and buffs players toggle on At the table. Each entry has a `category` (`condition` or `buff`), a plain-words `summary`, `effects` in the same vocabulary as features (without `when`) and optional `replaces` IDs. Activating an entry removes the ones it replaces. A condition can also set `perTurn: damage` (it takes the amount a player enters at the start of each turn, like bleed), `spell` (the spell ID whose Cast starts it) and `duration` (`perLevel` rounds per caster level, or fixed `rounds`; exactly one). The effect `{ kind: combat-flag, flag: … }` switches a combat rule: `flat-footed`, `denied-dex`, `half-speed`, `no-run`, `no-move`, `prone`, `no-two-hands`, `no-actions` or `extra-attack`. The loader rejects an unknown `replaces` ID or an invalid effect reference.

```yaml
kind: conditions
entries:
  - id: fatigued
    name: Fatigued
    category: condition
    summary: "−2 Str and Dex. Can't run or charge."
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

A feature's `state` can list `blockedBy` condition IDs that stop it starting and an `after` condition with `roundsPerRound` that follows it (rage and fatigue). A feature can add `combatNote` (text after its first dice on attack cards) and `combat` (`action`, `reach`, `attack`, `effect` with `{dice}`, `{amount}` and `{dc}`) for the Special attacks panel; a feat can add `spends` (the feature ID whose uses it spends) and `combat`. The loader rejects an unknown `spell`, `blockedBy`, `after.effect` or `spends` ID, a `duration` with both fields, and an unknown class, race, feat, option, `featureId`, granted feat, language or skill, a `when` that names no state, a duplicate state ID, and a `minLevel` above 20. The test-only Training source adds a [feature with a scaled use count and a state](tests/fixtures/catalog/extension/features.yaml).

Choice workspaces route by stable standard group IDs and typed grant pools. Ability adjustments appear in Ability scores, the favored benefit in Class, and language grants in Languages. Feats and other choices holds the remaining grants. Unknown or inactive saved slots remain reachable for correction.
