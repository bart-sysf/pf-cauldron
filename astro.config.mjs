// @ts-check
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'astro/config';
import vue from '@astrojs/vue';
import node from '@astrojs/node';
import { AstroPWAIntegration } from '@vite-pwa/astro';
import { scriptPolicy } from './scripts/script-policy.mjs';

// CI passes the release version; a local build is `<VERSION>-dev`.
const appVersion = process.env.APP_VERSION || `${readFileSync(new URL('./VERSION', import.meta.url), 'utf8').trim()}-dev`;
// Font Awesome Free unless CAULDRON_ICON_KIT names a directory prepared by scripts/icon-kit.sh.
const iconKit = process.env.CAULDRON_ICON_KIT ? resolve(process.env.CAULDRON_ICON_KIT) : undefined;
const iconSet = iconKit ? join(iconKit, 'kit.mjs') : fileURLToPath(new URL('./src/icons/free.ts', import.meta.url));
if (iconKit && !existsSync(iconSet)) throw new Error(`CAULDRON_ICON_KIT is set, but ${iconSet} is missing. Run scripts/icon-kit.sh ${iconKit} first.`);
// Workbox matches the allowlist against pathname + search.
const builderPages = /^\/(?:dashboard|table|print|spells|shop|inventory|craft|companion|equipment|settings|snapshots|character-sources|homebrew|level-up)\/?(?:\?|$)/;
const sectionPages = /^\/(?:create|edit)\/(?:information|abilities|class|skills|languages|feats)\/?(?:\?|$)/;

// Bundle the server so dist/server runs without node_modules.
/** @type {import('astro').AstroIntegration} */
const bundleServer = {
  name: 'cauldron-bundle-server',
  hooks: {
    'astro:config:setup': ({ command, updateConfig }) => {
      if (command === 'build') updateConfig({ vite: { ssr: { noExternal: true } } });
    },
  },
};

export default defineConfig({
  output: 'server',
  // Only the sync API reads bodies, and it caps them at 256 KiB itself; this guards every other route.
  adapter: node({ mode: 'standalone', bodySizeLimit: 1_048_576 }),
  image: { endpoint: { route: '/_image', entrypoint: './src/server/no-images.ts' } },
  // The script policy stands before the PWA, which records a hash of every finished page.
  integrations: [vue(), bundleServer, scriptPolicy(), AstroPWAIntegration({
    registerType: 'prompt',
    injectRegister: false,
    manifest: false,
    maximumFileSizeToCacheInBytes: 50_000_000,
    generateSW: {
      cacheId: 'cauldron',
      globPatterns: ['**/*.{js,css,html,woff2,svg,png,webmanifest}', 'data/**/*.json'],
      // Every builder page is the same shell as index.html, so only that copy is cached.
      globIgnores: ['create/**', 'edit/**', 'companion/**', 'craft/**', 'dashboard/**', 'equipment/**', 'inventory/**', 'level-up/**', 'settings/**', 'snapshots/**', 'character-sources/**', 'homebrew/**', 'shop/**', 'spells/**', 'print/**', 'table/**', 'link/**', 'view/**'],
      // The Astro integration records index.html at its route, /.
      navigateFallback: '/',
      navigateFallbackDenylist: [/^\/api\//],
      navigateFallbackAllowlist: [builderPages, sectionPages],
      ignoreURLParametersMatching: [/.*/],
      cleanupOutdatedCaches: true,
    },
  })],
  vite: {
    define: { __APP_VERSION__: JSON.stringify(appVersion) },
    resolve: { alias: { '@cauldron/icon-set': iconSet } },
    ...(iconKit ? { server: { fs: { allow: ['.', iconKit] } } } : {}),
  },
});
