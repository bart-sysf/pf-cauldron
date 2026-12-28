// Gives every built page a policy that allows only its own site's scripts and its own inline scripts.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const charset = '<meta charset="utf-8">';

export function inlineScriptHashes(html) {
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\b[^>]*>/gi)]
    .filter(([, attributes]) => !/\ssrc\s*=/i.test(attributes));
  return [...new Set(scripts.map(([, , source]) => `'sha256-${createHash('sha256').update(source).digest('base64')}'`))];
}

export function addScriptPolicy(html) {
  if (!html.includes(charset)) throw new Error('A built page has no charset tag to put the script policy after.');
  const sources = ["'self'", ...inlineScriptHashes(html)].join(' ');
  return html.replace(charset, () => `${charset}<meta http-equiv="content-security-policy" content="script-src ${sources}">`);
}

export const htmlFiles = (directory) => readdirSync(directory, { recursive: true })
  .filter((name) => name.endsWith('.html'))
  .map((name) => join(directory, name));

/** @returns {import('astro').AstroIntegration} */
export function scriptPolicy() {
  return {
    name: 'cauldron-script-policy',
    hooks: {
      'astro:build:done': ({ dir }) => {
        for (const file of htmlFiles(fileURLToPath(dir))) writeFileSync(file, addScriptPolicy(readFileSync(file, 'utf8')));
      },
    },
  };
}
