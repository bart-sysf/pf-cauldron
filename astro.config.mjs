// @ts-check
import { readFileSync } from 'node:fs';
import { defineConfig } from 'astro/config';
import vue from '@astrojs/vue';
import node from '@astrojs/node';
import { AstroPWAIntegration } from '@vite-pwa/astro';

// CI passes the release version; a local build is `<VERSION>-dev`.
const appVersion = process.env.APP_VERSION || `${readFileSync(new URL('./VERSION', import.meta.url), 'utf8').trim()}-dev`;
// Workbox matches the allowlist against pathname + search.
const builderPages = /^\/(?:dashboard|table|spells|shop|inventory|craft|companion|equipment|settings|homebrew|level-up)\/?(?:\?|$)/;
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
  integrations: [vue(), bundleServer, AstroPWAIntegration({
    registerType: 'prompt',
    injectRegister: false,
    manifest: false,
    maximumFileSizeToCacheInBytes: 50_000_000,
    generateSW: {
      cacheId: 'cauldron',
      globPatterns: ['**/*.{js,css,html,woff2,svg,png,webmanifest}', 'data/**/*.json'],
      // Every builder page is the same shell as index.html, so only that copy is cached.
      globIgnores: ['create/**', 'edit/**', 'companion/**', 'craft/**', 'dashboard/**', 'equipment/**', 'inventory/**', 'level-up/**', 'settings/**', 'homebrew/**', 'shop/**', 'spells/**', 'table/**', 'link/**', 'view/**'],
      // The Astro integration records index.html at its route, /.
      navigateFallback: '/',
      navigateFallbackDenylist: [/^\/api\//],
      navigateFallbackAllowlist: [builderPages, sectionPages],
      ignoreURLParametersMatching: [/.*/],
      cleanupOutdatedCaches: true,
    },
  })],
  vite: { define: { __APP_VERSION__: JSON.stringify(appVersion) } },
});
