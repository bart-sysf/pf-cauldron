# FeatForge

FeatForge is a local character builder for Pathfinder First Edition. The Core starter catalog covers an unequipped level 1 Human or Dwarf Fighter or Rogue, including manually entered ability scores, skill ranks, feats, languages, and a favored class benefit.

## Develop locally

Use Node 22.23.4 or newer and npm.

```sh
npm ci
npm run dev -- --background
```

Open [the development site](http://localhost:4321). Use `npm run astro -- dev status` and `npm run astro -- dev logs` to inspect the server, and `npm run astro -- dev stop` to stop it.

```sh
npm test
npm run check
npm run build
npm run preview
```

Open [the built preview](http://localhost:4321) after stopping the development server. Use `npm run astro -- preview stop` to stop the preview. FeatForge runs as a static site and requires no remote API.

The browser stores one character, complete or incomplete, in IndexedDB. Use the same browser, host and port to resume. For example, `localhost:4321` and `127.0.0.1:4321` store separate characters. Clearing this site's browser data removes the save.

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

The loader includes this file in the next build. An existing rule operation needs only YAML. A new operation needs corresponding schema and engine support. Run `npm test` and `npm run build` to validate the catalog. See the [expansion fixture](tests/fixtures/catalog/extension.yaml) and [rules provenance](src/data/pf1e/core/PROVENANCE.md) for examples and the [Open Game License](src/data/pf1e/core/OGL-1.0a.txt) for distribution terms.
