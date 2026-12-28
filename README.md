# Cauldron

Cauldron is a free Pathfinder First Edition (PF1e) character builder and play sheet that runs in the browser and works offline. Use it at https://cauldron.sysf.app.

> **Preview.** Cauldron is under active development. Rules coverage grows with each release.

## Features

- Rules from the Core Rulebook, Advanced Player's Guide, Advanced Class Guide, Ultimate Equipment, Ultimate Combat, Ultimate Magic, Ultimate Campaign, Ultimate Intrigue and Ultimate Wilderness, plus optional Carrion Crown campaign traits, Dungeoneer's Handbook weapon properties and Adventurer's Armory 1 and 2 equipment, including weapon and armor modifications.
- The Advanced Race Guide adds 16 featured and 14 uncommon races with their standard racial traits.
- Ultimate Wilderness adds 90 feats, 49 spells and 51 gear and item property records.
- A step-by-step builder with traits, feats, spells, skills and languages.
- Levels 1–20 with multiclassing and archetypes for Fighter, Rogue and Ranger.
- The Ultimate Combat Ninja through level 20, with ordinary and master tricks and a shared ki pool for Ninja/Monk characters.
- The Advanced Class Guide Investigator with its talents and the Empiricist archetype, with inspiration and studied combat at the table.
- The Advanced Class Guide Shaman with its ten spirits, 78 hexes, spirit magic, daily wandering spirit and hexes, and a spirit animal familiar.
- Optional Arcane Anthology and Divine Anthology rules, including apocryphal subdomains and spellbooks you can copy from.
- Optional Inner Sea Gods traits and deities.
- A play sheet for the table: combat, spells, conditions, rest and an inventory with a gold log.
- Crafting, companions and mounts.
- Per-character homebrew items and boons.
- An installable offline app (PWA).
- Optional sync between devices.

Player documentation lives in the app at `/guide/`.

## Quick start

You need Node 22.23.4 or newer and the pnpm version pinned in `package.json`. [Safe Chain](https://github.com/AikidoSec/safe-chain) is a recommendation for maintainers, not a requirement.

```sh
pnpm install --frozen-lockfile
pnpm run dev --background
```

Open http://localhost:4321. Use `pnpm exec astro dev status`, `astro dev logs` and `astro dev stop` to manage the server.

The browser keeps the roster per origin, so `localhost:4321` and `127.0.0.1:4321` have separate rosters.

## Checks

| Command | What it guards |
| --- | --- |
| `pnpm test` | Unit and catalog tests (Vitest). |
| `pnpm run check` | Type checks for Astro, Vue and TypeScript. |
| `pnpm run build` | The production build, including catalog validation. |
| `pnpm run check:offline` | The service worker precache and the size of the page shell. |
| `pnpm run check:server` | The built server starts without `node_modules` and answers its routes. |

## How it fits together

Rules live as YAML sources under `src/data/pf1e/`. The build validates them into a versioned catalog JSON file. In the browser, `CatalogGate` loads that catalog before the builder or the play sheet mounts. The engine in `src/engine/` computes the character sheet from the catalog and the saved choices. Characters are stored in IndexedDB, per origin. Optional sync copies a character to a server-side object store. See [docs/architecture.md](docs/architecture.md).

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md) first. [docs/catalog-authoring.md](docs/catalog-authoring.md) is the reference for rules data. Everyone taking part follows the [Code of Conduct](CODE_OF_CONDUCT.md). Report security issues as described in [SECURITY.md](SECURITY.md).

## Self-hosting

The release image is `ghcr.io/bart-sysf/pf-cauldron:<version>`:

```sh
docker run --rm --read-only --tmpfs /tmp -p 127.0.0.1:8080:8080 ghcr.io/bart-sysf/pf-cauldron:<version>
```

To build the image from source, see [Package and release](CONTRIBUTING.md#package-and-release).

Without `AWS_BUCKET` the sync API answers 503 and the app works fully offline. Server settings are read at request time:

| Variable | Purpose |
| --- | --- |
| `AWS_BUCKET` | S3 bucket for synced characters. Without it, sync answers 503 (in `pnpm dev`, an in-memory store is used instead). |
| `AWS_REGION` or `AWS_DEFAULT_REGION` | Region, default `eu-central-1`. |
| `AWS_ENDPOINT` | Optional S3-compatible endpoint (path-style addressing). |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | Credentials from the AWS SDK default chain. |

Each character is one object, `characters/<id>-<readToken>.json`, where the read token is the base64url SHA-256 of the write secret. Objects are capped at 256 KB. The server limits requests and new characters per address, and takes the address from the last value of X-Forwarded-For. Put it behind one proxy that sets that header, and run one copy of it.

## Icons

Builds use Font Awesome Free by default. To build with a Font Awesome Pro kit instead, install it outside the repo and point the build at it:

```sh
FONTAWESOME_PACKAGE_TOKEN=… sh scripts/icon-kit.sh /path/to/kit
CAULDRON_ICON_KIT=/path/to/kit pnpm run build
```

A self-hosted kit must contain the Pro light icons and a custom icon exported as `faCauldronDiceD20`. Otherwise leave `CAULDRON_ICON_KIT` unset.

## Licenses and notices

- **Code:** MIT, see [LICENSE](LICENSE).
- **Rules data** under `src/data/pf1e/`: Open Game Content under the [Open Game License 1.0a](src/data/pf1e/core/OGL-1.0a.txt). Provenance: [core](src/data/pf1e/core/PROVENANCE.md) · [APG](src/data/pf1e/apg/PROVENANCE.md) · [Advanced Class Guide](src/data/pf1e/acg/PROVENANCE.md) · [Ultimate Equipment](src/data/pf1e/ue/PROVENANCE.md) · [Ultimate Combat](src/data/pf1e/uc/PROVENANCE.md) · [Ultimate Magic](src/data/pf1e/um/PROVENANCE.md) · [Ultimate Campaign](src/data/pf1e/uca/PROVENANCE.md) · [Ultimate Intrigue](src/data/pf1e/ui/PROVENANCE.md) · [Ultimate Wilderness](src/data/pf1e/uw/PROVENANCE.md) · [Carrion Crown](src/data/pf1e/carrion-crown/PROVENANCE.md) · [Dungeoneer's Handbook](src/data/pf1e/dungeoneers-handbook/PROVENANCE.md) · [Adventurer's Armory](src/data/pf1e/adventurers-armory/PROVENANCE.md) · [Adventurer's Armory 2](src/data/pf1e/adventurers-armory-2/PROVENANCE.md).
- **Deity names and the Harrow deck** (deities, deity prerequisites, subdomain deity lists) are used under Paizo's Community Use Policy. Cauldron uses trademarks and/or copyrights owned by Paizo Inc., used under Paizo's Community Use Policy ([paizo.com/licenses/communityuse](https://paizo.com/licenses/communityuse)). We are expressly prohibited from charging you to use or access this content. Cauldron is not published, endorsed, or specifically approved by Paizo. For more information about Paizo Inc. and Paizo products, visit [paizo.com](https://paizo.com).
- **Third-party assets:** Font Awesome Free (icons CC BY 4.0, code MIT) and Bitter (SIL Open Font License).
- **Contributions** are accepted under the same terms: code is MIT, and data contributed to `src/data/pf1e/` is Open Game Content under OGL 1.0a.

The notices also appear in the app at `/sources/`.
