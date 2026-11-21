# FeatForge

FeatForge is a local character builder for Pathfinder First Edition. The Core starter catalog covers an unequipped level 1 Human or Dwarf Fighter or Rogue, including point-buy, rolled or manually entered ability scores, skill ranks, feats, languages, and a favored class benefit.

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
pnpm run preview
```

Open [the built preview](http://localhost:4321) after stopping the development server. Use `pnpm exec astro preview stop` to stop the preview. FeatForge runs as a static site and requires no remote API.

The browser stores one character, complete or incomplete, in IndexedDB. Use the same browser, host and port to resume. For example, `localhost:4321` and `127.0.0.1:4321` store separate characters. Clearing this site's browser data removes the save.

## Create and resume a character

New characters start with Character information, followed by Ability scores, Class and favored benefit, Skills, Languages, and Feats and other choices. Every step allows incomplete inputs and offers a return to the dashboard. Name, race and class are required for completion. Alignment and appearance details are optional and do not change statistics. Physical descriptions accept plain text and units.

The dashboard shows the whole character, derived unequipped statistics and remaining actions. Each editable heading opens its standalone editor, including sections that are still empty. Correction actions open the relevant control for a missing choice or retained conflict. Skills disclose their ranks and totals. Automatic grants and selected choices retain their granting owner and source. Changes to race, class or abilities keep invalid selections visible until cleared.

Restoring at the root opens the dashboard. **Resume creation** returns an unfinished character to its saved wizard step. After the final step, it returns to the earliest unresolved section. Standalone edits preserve the wizard checkpoint. Section URLs such as `/#/edit/skills` and `/#/create/abilities` support reload and browser Back/Forward. Keep the same origin to retain access to the browser save.

### Generate ability scores

- **Point buy** starts six base scores at 10 with a Standard Fantasy budget of 15. Low (10), High (20) and Epic (25) presets are available. Purchases use the Core cumulative costs for scores 7–18, and lowering scores refunds points. The budget must be spent exactly for completion. Changing a preset keeps allocations and can expose an overage.
- **Roll** generates six independent 4d6 results, dropping the lowest die from each. Assign each result once, including separately identified equal totals. Assignments and actual dice survive saving and reloading. Only an intentional roll or reroll creates new dice.
- **Manual** accepts six whole-number base scores from 3–18, with blank entries allowed while incomplete. It has no point budget.

Method changes that replace entered values can be cancelled. Racial adjustments apply after base generation, including selectable adjustments on the ability page. The dashboard shows base, racial adjustment, final score and modifier separately.

Existing supported saves reopen as manual characters, with optional identity details blank. Saving intentionally upgrades their format; older application versions may show unsupported-format recovery for upgraded saves. Keep those records intact when rolling back the application and use a compatible reader to recover them. Save/retry status and confirmed replacement remain available throughout the flow.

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

Choice workspaces route by stable standard group IDs and typed grant pools. Ability adjustments appear in Ability scores, the favored benefit in Class, and language grants in Languages. Feats and other choices holds the remaining grants. Unknown or inactive saved slots remain reachable for correction.
