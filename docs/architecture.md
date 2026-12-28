# Architecture

## Overview

Cauldron is an Astro site (`output: 'server'`, `@astrojs/node` standalone) with Vue islands. Almost every page is prerendered. Only the sync API routes run on demand. The rules live as YAML, are validated at build time and reach the browser as one versioned JSON file. The browser computes the character sheet and keeps characters in IndexedDB. Sync is optional.

```mermaid
flowchart LR
  YAML[src/data/pf1e YAML] --> Load[loadCatalog: parse + Zod]
  Load --> JSON[/data/version/catalog.json/]
  JSON --> Gate[CatalogGate]
  Gate --> Engine[src/engine]
  Engine --> Sheet[Builder and play sheet]
  Sheet <--> IDB[(IndexedDB)]
  Sheet <-. optional .-> Sync[Sync API]
  Sync --> Store[(S3 or memory store)]
```

## Rules catalog

- **Load.** `src/catalog/core.ts` globs `src/data/pf1e/*/*.yaml`. `loadCatalog` (`src/catalog/load.ts`) parses each document with `yaml` and validates it with the Zod schema in `src/catalog/schema.ts`, including cross-references between documents. Every document has a `kind`. Each source directory has one `manifest` document.
- **Build output.** The build prerenders `/data/<version>/catalog.json` and `/data/<version>/spell-texts.json` (`src/pages/data/[version]/*.json.ts`). `<version>` is the app version, so every release has new URLs and caches never serve stale rules. A bad YAML file fails `astro build`.
- **Client load.** `CatalogGate.vue` fetches the catalog through `src/catalog/client-catalog.ts` (`loadBaseCatalog`, `baseCatalog()`) before it mounts the builder, the shared sheet or the link page. Spell texts load on demand through `src/catalog/spell-texts-client.ts`. Client code must not import `src/catalog/core.ts`, `yaml` or the Zod schema.

## Engine

`src/engine/` turns the catalog and a character's saved choices into the sheet. It covers character derivation (`character.ts`), features and effects, prerequisites, inventory, crafting and spells, among other topics. It has no UI code.

Spell save DCs and caster levels are worked out per spell (`spell-modifiers.ts`): the DC in a spell level's heading is the base DC, and each spell adds the bonuses that match its school, subschool or descriptors.

`evaluateSheet` also returns a `trace` of what it used, and `src/engine/explain.ts` rebuilds each number's parts from it for the "Explain numbers" popup, taking the totals from the sheet. A new part of a number must also be added to `explain.ts`; `tests/explain.test.ts` fails if it isn't.

## Storage

Characters live in IndexedDB, per origin (`src/storage/character-storage.ts`). A record stores the `sourceVersions` it was created with (`manifest.id` to `manifest.version`). A record is kept only if each recorded source version equals the current manifest version, or the source no longer exists. A version bump without a migration makes existing characters fail to load. The optional `ruleChoices` field holds the picks that feats, traits and favored class options ask for, by rule choice id; it needs no schema version.

## Sync

Sync is optional and stores one character per object.

- Routes: `src/pages/api/sync/[id].ts` (the owner's read, write and delete) and `src/pages/api/share/[id]/[token].ts` (read-only sharing). The logic is in `src/server/sync-api.ts`.
- The owner holds a secret. The server validates it against a pattern and keys objects by `<id>-<sha256(secret)>`. The hash is the read token for sharing.
- Every write carries the revision it is based on. A stale revision returns 409 with the current record.
- Bodies are capped at 256 KB (262,144 bytes) and read with a streaming limit.
- The store is S3 (or an S3-compatible endpoint) when `AWS_BUCKET` is set. In `pnpm dev` an in-memory store is used. Without either, the API answers 503.
- The app limits requests and new characters per address in memory (`src/server/rate-limit.ts`), and answers 429 with `Retry-After` above the limit.
- A link adds or connects a character only after a question on `/link/`, and `attach` refuses without that answer.
- `scripts/script-policy.mjs` gives every built page a `script-src` policy with the hashes of its inline scripts.

## Offline

A service worker precaches the app shell, assets and `data/**/*.json`. It is registered with `registerType: 'prompt'`, so an update waits until the user accepts it. `navigateFallback` serves the shell for builder routes, and `/api/` is denied.

## Build checks

- `pnpm run check:offline` (`scripts/offline-check.mjs`) fails when a `data/**/*.json` file is not precached, when `index.html` exceeds 200,000 bytes, or when an `_astro/*.js` chunk contains catalog YAML.
- `pnpm run check:server` (`scripts/server-smoke.mjs`) starts the built server and checks its routes, data files, script policy and limits.
- `tests/prerender.test.ts` checks that pages and API routes carry the right `prerender` flag.

## Icons

`src/icons.ts` exports `icons` and `hitDieIcon`. It imports the `@cauldron/icon-set` alias, which resolves at build time. By default that is `src/icons/free.ts` (Font Awesome Free). When `CAULDRON_ICON_KIT` names a directory prepared by `scripts/icon-kit.sh`, the alias resolves to `kit.mjs` in that directory, which uses a Font Awesome Pro kit. Vitest and the type checker always use the Free set.
