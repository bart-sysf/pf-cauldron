// Checks the built site for offline use: one shared HTML shell for every builder route, all of it precached.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const builderPage = /^(?:index\.html|(?:dashboard|companion|craft|equipment|inventory|level-up|settings|snapshots|character-sources|homebrew|shop|spells|table|print)\/index\.html|(?:create|edit)\/[^/]+\/index\.html)$/;
const versionedData = /^data\/.+\.json$/;
const clientBundle = /^_astro\/[^/]+\.js$/;
const catalogYaml = /\bkind: (?:feats|spells|races|spell-texts)\b/;
const guidePage = /^guide\/(?:[^/]+\/)?index\.html$/;

// The worker lists a page by its route (`guide/sync`), not by its file name.
const precachesRoute = (worker, route) => new RegExp(`url:["'\`]${route}["'\`]`).test(worker);

/** @param {Map<string, Buffer>} files dist-relative path to file content */
export function offlineProblems(files) {
  const problems = [];
  const worker = files.get('sw.js');
  if (!worker) problems.push('missing sw.js');
  const shell = files.get('index.html');
  if (shell && shell.length > 200_000) {
    problems.push(`builder shell index.html is ${shell.length} bytes, over 200000`);
  }
  for (const [path, content] of files) {
    if (clientBundle.test(path) && catalogYaml.test(content.toString('utf8'))) {
      problems.push(`client bundle ${path} contains catalog YAML`);
    }
    if (path !== 'index.html' && builderPage.test(path) && (!shell || !content.equals(shell))) {
      problems.push(`builder page ${path} differs from index.html`);
    }
  }
  if (worker) {
    const text = worker.toString('utf8');
    if (!precachesRoute(text, '/')) problems.push('sw.js does not precache the builder shell at /');
    if (text.includes('table/index.html')) problems.push('sw.js precaches table/index.html');
    for (const path of files.keys()) {
      if (guidePage.test(path) && !precachesRoute(text, path.replace(/\/?index\.html$/, ''))) problems.push(`not precached: ${path}`);
      if ((path.startsWith('_astro/') || versionedData.test(path)) && !text.includes(path)) problems.push(`not precached: ${path}`);
    }
  }
  return problems;
}

function readTree(root) {
  const files = new Map();
  const visit = (directory) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) visit(path);
      else files.set(relative(root, path).split(sep).join('/'), readFileSync(path));
    }
  };
  visit(root);
  return files;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const problems = offlineProblems(readTree(fileURLToPath(new URL('../dist/client/', import.meta.url))));
  for (const problem of problems) console.error(problem);
  process.exit(problems.length ? 1 : 0);
}
