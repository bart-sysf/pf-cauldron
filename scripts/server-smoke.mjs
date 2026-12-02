// Starts the built server from a copy of dist/ without node_modules and checks the main routes.
import { spawn } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createContext, runInContext } from 'node:vm';

const dist = fileURLToPath(new URL('../dist/', import.meta.url));

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

const problems = [];
const check = (condition, message) => { if (!condition) problems.push(message); };

function initializeWorker(source, clientDirectory, base) {
  const worker = {
    URL,
    location: new URL('/sw.js', base),
    registration: { scope: `${base}/` },
    addEventListener() {},
  };
  worker.self = worker;
  const context = createContext(worker);
  worker.importScripts = (name) => {
    const script = readFileSync(join(clientDirectory, name), 'utf8');
    runInContext(script, context, { filename: name });
  };
  runInContext(source, context, { filename: 'sw.js' });
}

const directory = mkdtempSync(join(tmpdir(), 'cauldron-smoke-'));
cpSync(dist, join(directory, 'dist'), { recursive: true });
const port = await freePort();
const env = { PATH: process.env.PATH, HOST: '127.0.0.1', PORT: String(port), NODE_ENV: 'production' };
const server = spawn(process.execPath, ['dist/server/entry.mjs'], { cwd: directory, env, stdio: ['ignore', 'pipe', 'pipe'] });
let output = '';
server.stdout.on('data', (chunk) => { output += chunk; });
server.stderr.on('data', (chunk) => { output += chunk; });
let exited = false;
server.once('exit', () => { exited = true; });

const base = `http://127.0.0.1:${port}`;
try {
  for (let attempt = 0; attempt < 50 && !exited; attempt++) {
    try { await fetch(`${base}/`); break; } catch { await new Promise((resolve) => setTimeout(resolve, 200)); }
  }
  check(!exited, `server exited early:\n${output}`);
  if (!exited) {
    const home = await fetch(`${base}/`);
    check(home.status === 200 && (home.headers.get('content-type') ?? '').includes('text/html'), 'GET / is not 200 HTML');
    for (const path of ['/', '/link/', '/view/']) {
      const html = await (path === '/' ? home : await fetch(`${base}${path}`)).text();
      check(!/<script[^>]+src=["']?(?:https?:)?\/\//i.test(html), `GET ${path} loads a third-party script`);
      check(/<img[^>]+src="\/bmc-button\.svg"/.test(html), `GET ${path} is missing the Buy me a coffee image`);
    }
    const bmc = await fetch(`${base}/bmc-button.svg`);
    check(bmc.status === 200 && (bmc.headers.get('content-type') ?? '').includes('image/svg+xml'), 'GET /bmc-button.svg is not 200 SVG');
    check((await fetch(`${base}/dashboard/`)).status === 200, 'GET /dashboard/ is not 200');
    const sources = await fetch(`${base}/sources/`);
    const sourcesHtml = await sources.text();
    check(sources.status === 200 && sourcesHtml.includes('<h3 id="ultimate-magic">Ultimate Magic</h3>')
      && sourcesHtml.includes('© 2011, Paizo Publishing, LLC'), 'GET /sources/ is missing Ultimate Magic attribution');
    check((await fetch(`${base}/missing/`)).status === 404, 'GET /missing/ is not 404');
    const api = await fetch(`${base}/api/sync/abc`, { headers: { Authorization: `Bearer ${'a'.repeat(43)}` } });
    const body = await api.json().catch(() => null);
    check(api.status === 503 && body?.error === 'not-configured', `GET /api/sync/abc gave ${api.status} ${JSON.stringify(body)}, expected 503 not-configured`);
    const asset = readdirSync(join(directory, 'dist/client/_astro')).find((name) => name.endsWith('.js'));
    check(Boolean(asset), 'no /_astro/*.js asset in the build');
    if (asset) {
      const response = await fetch(`${base}/_astro/${asset}`);
      check((response.headers.get('cache-control') ?? '').includes('immutable'), `/_astro/${asset} is not immutable`);
    }
    const missing = await fetch(`${base}/_astro/missing.js`);
    check(missing.status === 404, `GET /_astro/missing.js is ${missing.status}, expected 404`);
    const versions = readdirSync(new URL('../dist/client/data/', import.meta.url));
    check(versions.length === 1, `expected one data version directory, got ${versions.length}`);
    if (versions.length === 1) {
      const dataPath = `/data/${versions[0]}`;
      const catalogResponse = await fetch(`${base}${dataPath}/catalog.json`);
      const catalog = await catalogResponse.json().catch(() => null);
      check(catalogResponse.status === 200
        && (catalogResponse.headers.get('content-type') ?? '').includes('application/json')
        && Array.isArray(catalog?.manifests), `GET ${dataPath}/catalog.json is missing the catalog manifests`);

      const spellsResponse = await fetch(`${base}${dataPath}/spell-texts.json`);
      const spells = await spellsResponse.json().catch(() => null);
      check(spellsResponse.status === 200 && Array.isArray(spells?.entries) && spells.entries.length > 0,
        `GET ${dataPath}/spell-texts.json is missing spell text entries`);
    }
    const worker = await fetch(`${base}/sw.js`);
    check(worker.status === 200, 'GET /sw.js is not 200');
    if (worker.ok) {
      try {
        initializeWorker(await worker.text(), join(directory, 'dist/client'), base);
      } catch (error) {
        problems.push(`sw.js failed to initialize: ${error.message}`);
      }
    }
  }
} finally {
  server.kill();
  rmSync(directory, { recursive: true, force: true });
}

for (const problem of problems) console.error(problem);
process.exit(problems.length ? 1 : 0);
