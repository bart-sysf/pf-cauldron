// @ts-check
import { readFileSync } from 'node:fs';
import { defineConfig } from 'astro/config';
import vue from '@astrojs/vue';

// CI passes the release version; a local build is `<VERSION>-dev`.
const appVersion = process.env.APP_VERSION || `${readFileSync(new URL('./VERSION', import.meta.url), 'utf8').trim()}-dev`;

export default defineConfig({
  integrations: [vue()],
  vite: { define: { __APP_VERSION__: JSON.stringify(appVersion) } },
});
