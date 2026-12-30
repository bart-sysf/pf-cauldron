# Contributing to Cauldron

Thanks for helping. This guide explains how to report problems, change code and add or maintain rules data.

## Ways to help

- **Bug reports.** Use the bug form. Say which version you run (shown in the app footer).
- **Rules errors.** Use the rules form. Give the book, the page and a link to the legacy PRD or Archives of Nethys.
- **New sources.** Suggest a book with the source form, or add it yourself (see [Adding a rules source](#adding-a-rules-source)).
- **Code.** Fixes and features.

## Before you start

Open an issue, or comment on an existing one, before you start anything larger than a fix. Everyone taking part follows the [Code of Conduct](CODE_OF_CONDUCT.md).

## Development setup

See the [README quick start](README.md#quick-start). [docs/architecture.md](docs/architecture.md) explains how the pieces fit together.

## Making a change

1. Create a branch.
2. For a bug, write a failing test first.
3. Run `pnpm test`, `pnpm run check` and `pnpm run build`. Also run `pnpm run check:offline` for anything that touches pages, the catalog or the service worker.
4. Open a pull request. Commits and the PR title start with `feat:`, `fix:`, `chore:` or `breaking:`. semantic-release reads them on `main`: `breaking:` makes a major release, `feat:` a minor one and the others a patch. A `breaking:` body describes the update users must make.

The maintainer merges. Workflows on pull requests from forks need maintainer approval before they run.

## Adding a rules source

1. Create `src/data/pf1e/<id>/manifest.yaml`. For example, the Carrion Crown manifest:

   ```yaml
   kind: manifest
   category: adventure-path
   id: carrion-crown
   name: Carrion Crown campaign traits
   book: Carrion Crown Player's Guide
   version: 1.0.0
   ruleset: pf1e
   license: OGL-1.0a
   sourceUrl: https://downloads.paizo.com/CarrionCrown_PlayersGuide.pdf
   defaultOff: true
   ```

   Use `rulebook`, `campaign-setting`, `player-companion` or `adventure-path` to group the book on the Sources page. `defaultOff: true` leaves the source disabled for new characters until the player enables it. Omit it for a source that is on by default.
2. Add data documents. Each document has a `kind`. IDs are unique across all sources and stable forever. See [docs/catalog-authoring.md](docs/catalog-authoring.md).
3. Put spell texts in `<id>/texts/spells.yaml`.
4. Write `PROVENANCE.md`: the book, its copyright line, the collection date, what each file holds, what is left out and any corrections to the source.
5. Add the book's Section 15 line, and the line of any intermediate source you copied from, to `src/data/pf1e/core/OGL-1.0a.txt`.
6. Export the provenance in `src/catalog/notices.ts` and render it in `src/pages/sources.astro`.
7. Add the source root to `tests/catalog.test.ts` and write `tests/<id>.test.ts`.
8. Update the guide pages (`src/pages/guide/`) and the README feature list if players see the source.
9. Run the checks.

## Maintaining a source

- Never rename or delete an ID. Saved characters reference IDs, and grant IDs name slots.
- Fix data in place.
- Leave the manifest `version` unchanged for fixes and additions. A character records the source versions it was created with and fails to load when one differs from the current manifest. A change that really needs a new version needs a migration in `src/storage/character-storage.ts` in the same PR.
- Record corrections in the source's `PROVENANCE.md`.

## What you may copy

- Mechanics and text that are Open Game Content, from the legacy PRD or Archives of Nethys, with the Section 15 line of the book.
- Facts cross-checked against other datasets, with their Section 15 line when you copy their text.
- Never Product Identity: Golarion place and character names, deity names outside the Community Use cases listed in [the core provenance](src/data/pf1e/core/PROVENANCE.md), art and adventure plots.
- Never non-OGL Paizo text.
- Original summaries are preferred over copied text.

## Performance rules

- Client components get the catalog from `baseCatalog()` or props. They never import `src/catalog/core.ts`, `yaml` or the Zod schema, because that bundles the whole catalog into the client.
- Spell text comes from `spell-texts-client.ts`, so the large texts load on demand.
- Pages don't pass the catalog as island props. Astro serializes props into the HTML, and the old pages were 8.4 MB.
- `index.html` stays under 200 KB.
- New `data/**/*.json` files must be precached, or the app breaks offline.
- New prerendered pages need `export const prerender = true` (`tests/prerender.test.ts` checks this).
- Tests that stub globals, mock modules, use fake timers or fake IndexedDB go in the `isolated` list in `vitest.config.ts`, so their state doesn't leak into other tests.

## Package and release

This section is for maintainers. Build the site before packaging it so Docker uses the checked output. The build writes `dist/client` (static files and the service worker) and `dist/server/entry.mjs`, which is bundled to run without `node_modules`.

```sh
pnpm run build
docker build --target production -t pf-cauldron:local .
docker run --rm --read-only --tmpfs /tmp -p 127.0.0.1:4387:8080 pf-cauldron:local
```

The image runs `node dist/server/entry.mjs` as the `node` user. `pnpm run check:offline` checks the precache in `dist/client`, and `pnpm run check:server` starts the built server from a copy without `node_modules` and checks its main routes.

Open [the local image](http://localhost:4387/). The same image serves the roster, dashboard, section URLs, guide, rules sources and generated assets. To check the character flow in an isolated headless Firefox profile, run `node scripts/acceptance.mjs http://localhost:4387/`.

Pull requests check types, tests, the built output, the server smoke test and HTTP responses from the image. A qualifying merge into `main` publishes a GitHub release and the image `ghcr.io/bart-sysf/pf-cauldron:<version>`. Semantic-release selects the version. `breaking:` requests a major bump, `feat:` a minor bump, and `fix:` or `chore:` a patch bump. The release makes the Git tag and no commit. Release notes are on GitHub's Releases page. Before the release, a Trivy scan reports fixable high and critical findings; it warns and does not stop the release.

```sh
gh release view --repo bart-sysf/pf-cauldron v<version>
docker buildx imagetools inspect ghcr.io/bart-sysf/pf-cauldron:<version>
```

If the GitHub release succeeds but the image upload fails, rerun the original approved workflow so it can recover that version from the Git tag and publish the verified image. An existing tag stays intact. For a defective release, merge a reviewed fix or revert to release a new version. Any live deployment is a separate change in the hosting configuration.
