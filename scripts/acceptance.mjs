import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

async function until(check, message, timeout = 8000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const result = await check();
    if (result) return result;
    await delay(50);
  }
  throw new Error(message);
}

async function freePort() {
  const server = createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address();
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  return port;
}

async function withFirefox(callback) {
  const port = await freePort();
  const profile = await mkdtemp(join(tmpdir(), 'featforge-acceptance-profile-'));
  const firefox = spawn('firefox', [
    '--headless', '--no-remote', '--profile', profile,
    '--remote-debugging-port', String(port), 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'] });
  let log = '';
  let launchError;
  firefox.stderr.setEncoding('utf8');
  firefox.stderr.on('data', chunk => { log += chunk; });
  firefox.on('error', error => { launchError = error; });

  let socket;
  try {
    await until(() => {
      if (launchError) throw launchError;
      if (firefox.exitCode !== null) throw new Error(log);
      return log.includes('WebDriver BiDi listening');
    }, 'Firefox did not start WebDriver BiDi');

    socket = new WebSocket(`ws://127.0.0.1:${port}/session`);
    await once(socket, 'open', { signal: AbortSignal.timeout(8000) });
    let commandId = 0;
    const pending = new Map();
    const events = [];
    socket.addEventListener('message', ({ data }) => {
      const response = JSON.parse(data);
      if (response.type === 'event') {
        events.push(response);
        return;
      }
      pending.get(response.id)?.(response);
    });

    async function command(method, params = {}) {
      const id = ++commandId;
      const response = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`Firefox timed out running ${method}`)), 10000);
        pending.set(id, reply => {
          clearTimeout(timer);
          resolve(reply);
        });
        socket.send(JSON.stringify({ id, method, params }));
      }).finally(() => pending.delete(id));
      if (response.type !== 'success') throw new Error(`${method}: ${response.message}`);
      return response.result;
    }

    await command('session.new', { capabilities: {} });
    await command('session.subscribe', { events: ['log.entryAdded'] });
    // The initial about:blank tab can retain an unfocused content window in headless Firefox.
    const { context } = await command('browsingContext.create', { type: 'tab', background: false });
    const browser = {
      context,
      command,
      events,
      async evaluate(expression, target = context) {
        const response = await command('script.evaluate', {
          expression, target: { context: target }, awaitPromise: true,
        });
        if (response.type === 'exception') throw new Error(response.exceptionDetails.text);
        return response.result.value;
      },
      navigate(url, target = context) {
        const destination = new URL(url);
        if (!['localhost', '127.0.0.1', '[::1]'].includes(destination.hostname)
          || !['http:', 'https:'].includes(destination.protocol)
          || destination.username || destination.password) {
          throw new Error('Use a loopback HTTP origin');
        }
        return command('browsingContext.navigate', { context: target, url, wait: 'complete' });
      },
      resize(width, height) {
        return command('browsingContext.setViewport', { context, viewport: { width, height } });
      },
      async screenshot(path) {
        const { data } = await command('browsingContext.captureScreenshot', { context });
        await writeFile(path, Buffer.from(data, 'base64'));
      },
      key(value) {
        return command('input.performActions', { context, actions: [{
          type: 'key', id: 'keyboard', actions: [
            { type: 'keyDown', value }, { type: 'keyUp', value },
          ],
        }] });
      },
    };
    return await callback(browser);
  } finally {
    socket?.close();
    if (firefox.pid && firefox.exitCode === null && firefox.signalCode === null) {
      const exited = once(firefox, 'exit');
      firefox.kill('SIGTERM');
      const forceKill = setTimeout(() => firefox.kill('SIGKILL'), 3000);
      await exited.finally(() => clearTimeout(forceKill));
    }
    await rm(profile, { recursive: true, force: true });
  }
}

const origin = new URL(process.argv[2] ?? 'http://localhost:4321/').origin;
const output = await mkdtemp(join(tmpdir(), 'featforge-acceptance-screenshots-'));
const quote = JSON.stringify;
const id = name => `document.getElementById(${quote(name)})`;
const query = selector => `document.querySelector(${quote(selector)})`;
const labeled = (selector, label) => (
  `[...document.querySelectorAll(${quote(selector)})].find(el => el.textContent.trim() === ${quote(label)})`
);
const button = label => labeled('button', label);
const link = label => labeled('a', label);
const option = label => `(${labeled('.choice-option > span:first-child', label)})?.parentElement`;
const route = (path, character) => path + (character ? '?' + new URLSearchParams({ character }) : '');
const ENTER = '\uE006';
const SPACE = '\uE00D';

await withFirefox(async browser => {
  const { evaluate } = browser;
  const wait = (expression, message) => until(() => evaluate(expression), message);
  const active = () => evaluate('document.activeElement.id');
  const text = expression => evaluate(`(${expression})?.textContent.trim()`);

  async function perform(expression, method) {
    await wait(`!!(${expression})`, `Missing control ${expression}`);
    await method(expression);
  }

  const activate = (expression, key = ENTER) => perform(expression, async control => {
    await evaluate(`(${control}).focus()`);
    await browser.key(key);
  });
  const set = (control, value) => perform(id(control), expression => evaluate(`(() => {
    const control = ${expression};
    control.value = ${quote(String(value))};
    control.dispatchEvent(new Event('input', { bubbles: true }));
    control.dispatchEvent(new Event('change', { bubbles: true }));
  })()`));
  const at = (path, character) => wait(
    `location.pathname + location.search === ${quote(route(path, character))}`,
    `Expected route ${route(path, character)}`,
  );
  const go = (path, character) => browser.navigate(origin + route(path, character));
  const reload = () => browser.command('browsingContext.reload', { context: browser.context, wait: 'complete' });
  const saved = () => wait(
    `document.querySelector('.save-status')?.dataset.status === 'saved'`,
    'Character did not report a saved state',
  );
  const assertNoOverflow = async () => assert(
    await evaluate('document.documentElement.scrollWidth <= innerWidth'),
    'The page overflows the viewport',
  );
  const openSection = async (label, path, character) => {
    await activate(`(${labeled('.review-section a', label)}) ?? (${link(label)})`);
    await at(path, character);
  };

  async function readRoster() {
    const json = await evaluate(`new Promise((resolve, reject) => {
      const open = indexedDB.open('featforge', 2);
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        const tx = db.transaction('roster', 'readonly');
        const request = tx.objectStore('roster').getAll();
        tx.onabort = () => { db.close(); reject(tx.error); };
        tx.oncomplete = () => { db.close(); resolve(JSON.stringify(request.result)); };
      };
    })`);
    return JSON.parse(json);
  }

  const record = async character => (await readRoster()).find(row => row.id === character);

  async function startCharacter(name) {
    await activate(id('new-character'));
    await wait(`location.pathname === '/create/information/' && !!${id('character-name')}`, 'New character did not start');
    const character = await evaluate(`new URLSearchParams(location.search).get('character')`);
    assert(character, 'Missing new character ID');
    await set('character-name', name);
    return character;
  }

  async function choose(label, key = ENTER) {
    await activate(option(label), key);
    await wait(`document.activeElement.id === 'inspected-choice-heading'`, `Inspector did not focus for ${label}`);
    assert(await evaluate(`${id('character-actions')}.contains(${id('choice-inspection')})`), 'Inspector is outside the action column');
    assert.equal(await evaluate(`document.querySelectorAll('#choice-inspection').length`), 1);
    assert.match(await text(id('choice-inspection')), /source/i);
    await activate(button(`Select ${label}`), key);
    await wait(`document.activeElement.getAttribute('aria-label')?.startsWith('Clear ')`, `Selected row did not focus for ${label}`);
  }

  async function doubleClick(expression) {
    await wait(`!!(${expression})`, 'Double-click target is missing');
    const point = JSON.parse(await evaluate(`(() => {
      const control = ${expression};
      control.scrollIntoView({ block: 'center' });
      const { x, y, width, height } = control.getBoundingClientRect();
      return JSON.stringify({ x: Math.round(x + width / 2), y: Math.round(y + height / 2) });
    })()`));
    const press = [{ type: 'pointerDown', button: 0 }, { type: 'pointerUp', button: 0 }];
    await browser.command('input.performActions', { context: browser.context, actions: [{
      id: 'mouse', type: 'pointer', parameters: { pointerType: 'mouse' },
      actions: [{ type: 'pointerMove', ...point }, ...press, ...press],
    }] });
  }

  async function budget(remaining) {
    const expected = new RegExp(`\\b${remaining}\\s+(?:ranks?\\s+)?remaining\\b`, 'i');
    assert.match(await text(id('skills-budget')), expected);
  }

  async function assertColumns() {
    assert(await evaluate(`(() => {
      const main = document.querySelector('.review-section, .form-section');
      const actions = ${id('character-actions')};
      const content = main?.getBoundingClientRect();
      const sidebar = actions?.getBoundingClientRect();
      return content?.width > 0 && sidebar?.width > 0 && content.right <= sidebar.left;
    })()`), 'Character content and actions are not in separate columns');
  }

  async function modifiedLinkOpens(expression, expectedUrl) {
    await wait(`!!(${expression})`, 'Modified-click link is missing');
    const point = JSON.parse(await evaluate(`(() => {
      const anchor = ${expression};
      anchor.scrollIntoView({ block: 'center' });
      const { x, y, width, height } = anchor.getBoundingClientRect();
      return JSON.stringify({ x: Math.round(x + width / 2), y: Math.round(y + height / 2) });
    })()`));
    const { contexts: before } = await browser.command('browsingContext.getTree', { maxDepth: 0 });
    await browser.command('input.performActions', { context: browser.context, actions: [
      { id: 'modifiers', type: 'key', actions: [
        { type: 'keyDown', value: '\uE009' }, { type: 'pause' }, { type: 'pause' }, { type: 'keyUp', value: '\uE009' },
      ] },
      { id: 'mouse', type: 'pointer', parameters: { pointerType: 'mouse' }, actions: [
        { type: 'pointerMove', ...point }, { type: 'pointerDown', button: 0 }, { type: 'pointerUp', button: 0 },
      ] },
    ] });
    const opened = await until(async () => {
      const { contexts } = await browser.command('browsingContext.getTree', { maxDepth: 0 });
      return contexts.find(entry => entry.url === expectedUrl && !before.some(old => old.context === entry.context));
    }, 'Ctrl+click did not open the original href in a new tab');
    await browser.command('browsingContext.close', { context: opened.context });
    await browser.command('browsingContext.activate', { context: browser.context });
  }

  try {
    await browser.resize(1440, 900);
    await go('/');
    await browser.command('browsingContext.activate', { context: browser.context });
    await evaluate('window.focus()');
    await wait(`document.querySelector('astro-island:not([ssr])') !== null`, 'Character builder did not hydrate');
    const name = 'Aster Vale';
    const first = await startCharacter(name);
    assert.equal(await active(), 'character-view-heading');
    await assertColumns();
    await set('character-race', 'human');
    await set('character-alignment', 'Lawful Good');
    await activate(link('Next'));
    await at('/create/abilities/', first);
    await activate(link('Previous'));
    await at('/create/information/', first);
    await activate(link('Next'));
    await at('/create/abilities/', first);
    await set('ability-method', 'manual');
    for (const ability of ['str', 'dex', 'con', 'int', 'wis', 'cha']) {
      await set(`ability:${ability}`, ['dex', 'int'].includes(ability) ? 14 : 10);
    }
    await choose('Constitution');
    await activate(button('Save'));
    await saved();
    const savedAbilities = await record(first);
    await activate(button('Save'));
    await saved();
    assert.equal((await record(first)).revision, savedAbilities.revision, 'Unchanged Save increased the revision');
    await activate(link('Return to dashboard'));
    await at('/dashboard/', first);
    await assertColumns();
    const resume = `(${link('Resume creation')}) ?? (${link('Resume')})`;
    assert.equal(await evaluate(`(${resume}).getAttribute('href')`), route('/create/abilities/', first));
    await activate(resume);
    await at('/create/abilities/', first);
    await activate(link('Next'));
    await at('/create/class/', first);
    await set('character-class', 'fighter');
    await choose('+1 maximum HP');
    await activate(link('Next'));
    await at('/create/skills/', first);

    const rank = skill => id(`skill:${skill}`);
    await budget(5);
    await activate(rank('climb'));
    await activate(id('apply-ranks'));
    await saved();
    const initial = await record(first);
    assert.deepEqual(initial.record.choices.skillRanks, { climb: 1 });
    await activate(rank('ride'));
    await activate(rank('swim'));
    await budget(2);
    assert.deepEqual((await record(first)).record.choices.skillRanks, { climb: 1 });
    await activate(id('cancel-ranks'));
    await budget(4);
    await activate(rank('ride'));
    await activate(rank('swim'));
    await activate(id('apply-ranks'));
    await saved();
    const batch = await record(first);
    assert.deepEqual(batch.record.choices.skillRanks, { climb: 1, ride: 1, swim: 1 });
    assert.equal(batch.revision, initial.revision + 1, 'Apply generated multiple writes');
    assert.match(await text(`${rank('swim')}.closest('tr')`), /\+4/);
    await activate(rank('perception'));
    await activate(rank('acrobatics'));
    await budget(0);
    assert(await evaluate(`${rank('stealth')}.disabled`), 'A new buy is enabled after spending the last rank');
    await activate(button('Save'));
    await saved();
    const trained = { climb: 1, ride: 1, swim: 1, perception: 1, acrobatics: 1 };
    assert.deepEqual((await record(first)).record.choices.skillRanks, trained);
    await reload();
    await at('/create/skills/', first);
    await wait(`!!${rank('ride')}`, 'Direct Skills page did not load the record');
    await budget(0);
    assert.deepEqual((await record(first)).record.choices.skillRanks, trained);

    await activate(link('Next'));
    await at('/create/languages/', first);
    await choose('Dwarven');
    await choose('Giant');
    await activate(link('Next'));
    await at('/create/feats/', first);
    await choose('Dodge');
    await choose('Iron Will');
    await doubleClick(option('Improved Initiative'));
    await wait(`document.activeElement.getAttribute('aria-label')?.includes('Clear Improved Initiative')`, 'Double-click did not assign the eligible feat');
    assert.equal(await evaluate(`[...document.querySelectorAll('.selected-choice')].filter(row => row.textContent.includes('Improved Initiative')).length`), 1);
    await activate(link('Finish creation'));
    await at('/dashboard/', first);
    await saved();
    assert.equal((await record(first)).record.choices.creationStep, null);
    assert.equal(await text(query('.sheet-state')), 'Character complete');
    await evaluate('scrollTo(0, 0)');
    await browser.screenshot(join(output, 'desktop-dashboard.png'));
    console.log('Passed desktop wizard, ranked skills, save revisions and feat selection.');

    await openSection('Ability scores', '/edit/abilities/', first);
    await set('ability:dex', 10);
    await activate(link('Return to dashboard'));
    const conflict = `[...document.querySelectorAll('#character-actions .issue-link')].find(el => el.textContent.includes('Dodge'))`;
    await activate(conflict);
    await wait(`location.pathname === '/edit/feats/' && new URLSearchParams(location.search).get('character') === ${quote(first)}`, 'Correction opened a different character or section');
    await wait(`document.activeElement.id.startsWith('choice-clear-')`, 'Correction did not focus the retained choice');
    await activate('document.activeElement');
    await activate(link('Return to dashboard'));
    await at('/dashboard/', first);
    assert(!await evaluate(`!!(${conflict})`), 'Corrected conflict is still listed');
    await saved();
    assert.equal((await record(first)).record.choices.creationStep, null, 'Standalone edits advanced the wizard checkpoint');

    const charLink = (path, character) => query(`a[href=${quote(route(path, character))}]`);
    await activate(charLink('/', null));
    await at('/');
    await modifiedLinkOpens(charLink('/dashboard/', first), origin + route('/dashboard/', first));
    await at('/');
    await go('/sources/');
    await browser.navigate(origin + '/#/edit/skills');
    await at('/edit/skills/', first);
    await activate(link('Return to dashboard'));
    await activate(charLink('/', null));
    const second = await startCharacter(name);
    assert.notEqual(first, second);
    await set('character-race', 'human');
    await activate(link('Next'));
    await at('/create/abilities/', second);
    await activate(link('Next'));
    await at('/create/class/', second);
    await set('character-class', 'rogue');
    await saved();
    await activate(charLink('/', null));
    await at('/');
    for (const character of [first, second]) {
      const anchor = charLink('/dashboard/', character);
      await wait(`(${anchor})?.textContent.includes(${quote(name)})`, 'Roster omitted a named character');
      assert.match(await text(`(${anchor}).querySelector('.roster-id')`), /ID .+/);
    }
    assert.notEqual(
      await text(`(${charLink('/dashboard/', first)}).querySelector('.roster-id')`),
      await text(`(${charLink('/dashboard/', second)}).querySelector('.roster-id')`),
    );
    await activate(charLink('/dashboard/', first));
    await at('/dashboard/', first);
    await evaluate('history.back()');
    await at('/');
    await evaluate('history.forward()');
    await at('/dashboard/', first);
    await go('/dashboard/', second);
    await saved();
    assert.equal((await record(first)).record.choices.classId, 'fighter');
    assert.equal((await record(second)).record.choices.classId, 'rogue');
    assert.equal((await record(second)).record.choices.creationStep, 'class');
    assert.deepEqual((await record(first)).record.choices.skillRanks, trained);
    await go('/dashboard/', 'missing / saved&character');
    await wait(`/character.*(?:could not|missing|not found|does not exist)/is.test(document.body.innerText)`, 'Missing character was not explained');
    assert.equal((await readRoster()).length, 2, 'Opening a missing ID created a record');
    await browser.navigate(origin + '/#/edit/skills');
    await wait(`!!${charLink('/edit/skills/', first)} && !!${charLink('/edit/skills/', second)}`, 'Legacy bookmark did not offer both saved characters');
    await activate(charLink('/edit/skills/', first));
    await at('/edit/skills/', first);
    console.log('Passed correction, duplicate names, history, modified clicks and legacy bookmarks.');

    await browser.resize(768, 900);
    await assertNoOverflow();
    await browser.resize(375, 800);
    await assertNoOverflow();
    await wait(`!!${id('character-actions')}`, 'Phone actions region missing');
    const jump = query('a[href="#character-actions"]');
    assert.equal(await evaluate(`document.querySelectorAll('#character-actions').length`), 1);
    assert(await evaluate(`Boolean(${rank('climb')}.compareDocumentPosition(${id('character-actions')}) & Node.DOCUMENT_POSITION_FOLLOWING)`));
    await activate(jump);
    await wait(`${id('character-actions')}.contains(document.activeElement)`, 'Jump link did not focus the actions region');
    assert(await evaluate(`${rank('climb')}.getBoundingClientRect().height >= 44`), 'Rank button is too small for touch');
    await activate(rank('climb'), SPACE);
    await budget(1);
    await activate(link('Return to dashboard'));
    await activate(charLink('/', null));
    await activate(charLink('/dashboard/', second));
    await at('/dashboard/', second);
    await openSection('Skills', '/edit/skills/', second);
    assert(!await evaluate(`document.querySelector('.allocation-table [data-pending="true"]')`), 'Another character received a pending rank');
    await activate(link('Return to dashboard'));
    await activate(charLink('/', null));
    await activate(charLink('/dashboard/', first));
    await at('/dashboard/', first);
    await openSection('Skills', '/edit/skills/', first);
    await budget(1);
    assert.deepEqual((await record(first)).record.choices.skillRanks, trained);
    await activate(id('cancel-ranks'), SPACE);
    await budget(0);
    await activate(link('Return to dashboard'));
    await at('/dashboard/', first);
    await openSection('Character information', '/edit/information/', first);
    await set('character-name', 'Aster Vale, Pathfinder Society Chronicler and Explorer of the Northern Reaches');
    await activate(link('Return to dashboard'));
    await assertNoOverflow();
    await browser.screenshot(join(output, 'phone-dashboard.png'));
    await openSection('Ability scores', '/edit/abilities/', first);
    await set('ability:dex', 14);
    await activate(link('Return to dashboard'));
    await at('/dashboard/', first);
    await openSection('Feats and other choices', '/edit/feats/', first);
    await choose('Dodge', SPACE);
    await assertNoOverflow();
    await browser.screenshot(join(output, 'phone-feat-editor.png'));
    await browser.resize(768, 900);
    await evaluate(`document.documentElement.style.zoom = '200%'`);
    await assertNoOverflow();
    await evaluate(`document.documentElement.style.zoom = ''`);
    await go('/sources/');
    assert(await evaluate(`/license|sources|provenance/i.test(document.body.innerText)`));
    assert.equal(await evaluate(`!!${id('character-view-heading')}`), false, 'Sources mounted the character builder');
    console.log(`Browser acceptance passed at ${origin}. Screenshots: ${output}`);
  } catch (error) {
    const state = await evaluate(`JSON.stringify({
      url: location.href,
      focus: document.activeElement?.outerHTML.slice(0, 200),
      text: document.body?.innerText.slice(0, 1500),
    })`).catch(() => '');
    console.error(state);
    const errors = browser.events.filter(event => event.params?.level === 'error').map(event => event.params.text);
    if (errors.length) console.error(errors.join('\n'));
    throw error;
  }
});
