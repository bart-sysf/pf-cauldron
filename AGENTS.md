Read `CONTRIBUTING.md` and `docs/architecture.md` before changing code or rules data.

## Product rules

- **The player rolls the dice.** The app never rolls a game result on its own as part of an action. Model random results as player-reported outcomes or roll inputs (as `ActivateRequest.roll` does), and never call `Math.random` for a game result in an engine step. The app may roll only when the player clicks a dice icon, in a feature planned and confirmed for it. Existing player-triggered rolls (starting gold, the Magus panel roll button) follow this rule.
- **Old saves load forward; old builds don't read new saves.** Cauldron will run live with real characters, so a change to saved data ships a migration that loads records from earlier builds, with the user's steps in the PR's Before merge and After merge sections. Only the maintainer deploys, so don't plan compatibility, rollout caveats or docs for an older build reading data a newer build wrote.

## Development

When starting the dev server, use background mode:

```
astro dev --background
```

Manage the background server with `astro dev stop`, `astro dev status`, and `astro dev logs`.

## Documentation

Full documentation: https://docs.astro.build

Consult these guides before working on related tasks:

- [Adding pages, dynamic routes, or middleware](https://docs.astro.build/en/guides/routing/)
- [Working with Astro components](https://docs.astro.build/en/basics/astro-components/)
- [Using React, Vue, Svelte, or other framework components](https://docs.astro.build/en/guides/framework-components/)
- [Adding or managing content](https://docs.astro.build/en/guides/content-collections/)
- [Adding styles or using Tailwind](https://docs.astro.build/en/guides/styling/)
- [Supporting multiple languages](https://docs.astro.build/en/guides/internationalization/)
