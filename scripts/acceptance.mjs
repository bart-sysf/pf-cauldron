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
  const setValue = (expression, value, target = browser.context) => evaluate(`(() => {
    const control = ${expression};
    control.value = ${quote(String(value))};
    control.dispatchEvent(new Event('input', { bubbles: true }));
    control.dispatchEvent(new Event('change', { bubbles: true }));
  })()`, target);
  const set = (control, value) => perform(id(control), expression => setValue(expression, value));
  const at = (path, character) => wait(
    `location.pathname + location.search === ${quote(route(path, character))}
      && !!document.querySelector('main:not([aria-busy="true"])')`,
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
    const edit = query(`a[aria-label=${quote(`Edit ${label.toLowerCase()}`)}]`);
    await activate(`(${edit}) ?? (${link(label)})`);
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

  async function choose(label, key = ENTER, checkReturn = false) {
    const tile = `(${labeled('.choice-tile .choice-tile-name', label)})?.closest('.choice-tile')`;
    if (await evaluate(`!!(${tile})`)) {
      await activate(tile, key);
      await wait(`${tile}.getAttribute('aria-checked') === 'true'`, `Tile ${label} was not applied`);
      return;
    }
    if (!await evaluate(`!!(${option(label)})`)) await set('choice-search', label);
    await activate(option(label), key);
    await wait(`document.activeElement.id === 'inspected-choice-heading'`, `Inspector did not focus for ${label}`);
    assert(!await evaluate(`document.querySelector('.editor-action-area')?.contains(${id('choice-inspection')})`), 'Inspector is inside the editor action area');
    assert.equal(await evaluate(`document.querySelectorAll('#choice-inspection').length`), 1);
    assert.match(await text(id('choice-inspection')), /source/i);
    if (checkReturn) {
      await activate(button('Back to choice'), key);
      await wait(`document.activeElement === ${option(label)}`, 'Returning from the inspector did not focus the same option');
    }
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

  async function assertActionOrder(form = '.builder-form') {
    assert.equal(await evaluate(`document.querySelectorAll('main .editor-action-area').length`), 1);
    assert(await evaluate(`(() => {
      const heading = document.querySelector('.editor-heading');
      const actions = document.querySelector('.editor-action-area');
      const form = ${query(form)};
      const follows = (first, second) => Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING);
      return heading && actions && form && follows(heading, actions) && follows(actions, form)
        && heading.getBoundingClientRect().bottom <= actions.getBoundingClientRect().top
        && actions.getBoundingClientRect().bottom <= form.getBoundingClientRect().top;
    })()`), 'Expected heading, editor actions, and form in that visual and DOM order');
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

  async function allocateLevelRanks(target = browser.context) {
    const skillSection = query('section[aria-labelledby="advance-skills-heading"]');
    await until(() => evaluate(`!!${skillSection}`, target), 'Level up skill allocation did not render');
    const status = await evaluate(`${skillSection}.querySelector('[role="status"]').textContent`, target);
    const totals = status.match(/(\d+)\s*\/\s*(\d+)/);
    assert(totals, 'Level up skill ranks did not show totals');
    let remaining = Number(totals[2]) - Number(totals[1]);
    await evaluate(`${skillSection}.querySelector('details').open = true`, target);
    const inputs = JSON.parse(await evaluate(`JSON.stringify([...(${skillSection}).querySelectorAll('input[type="number"]')]
      .map(input => ({ label: input.getAttribute('aria-label'), max: Number(input.max), used: Number(input.value) })))`, target));
    for (const input of inputs) {
      if (!remaining) break;
      const counts = Math.min(remaining, input.max - input.used);
      if (counts <= 0) continue;
      await setValue(query(`input[aria-label=${quote(input.label)}]`), input.used + counts, target);
      remaining -= counts;
    }
    assert.equal(remaining, 0, 'The draft did not accept the skill rank allowance');
  }

  const applyLevel = button('Apply level');
  const readyToLevel = target => until(
    () => evaluate(`Boolean((${applyLevel}) && !(${applyLevel}).disabled)`, target),
    'Apply level did not enable after completing the draft',
  );

  async function chooseInGrant(category, grantId, label) {
    const categoryButton = query(`button.choice-category[aria-label^=${quote(category)}]`);
    if (await evaluate(`!!${categoryButton}`)) await activate(categoryButton);
    if (grantId && await evaluate(`!!${id('choice-target')}`)) await set('choice-target', grantId);
    await choose(label);
  }

  const hpTotal = async () => Number(await text(`(${labeled('.stat-grid dt', 'Max HP')})?.nextElementSibling`));

  try {
    await browser.resize(1440, 900);
    await go('/');
    await browser.command('browsingContext.activate', { context: browser.context });
    await evaluate('window.focus()');
    await wait(`(${query('main h1')})?.textContent.trim() === 'Dashboard'
      && !!${query('.roster-empty')}`, 'Empty Dashboard did not finish restoring saved characters');
    assert.equal(await text(query('main h1')), 'Dashboard');
    assert.equal(await text(query('main h2')), 'Saved characters');
    assert.match(await text(query('.roster-empty')), /No characters saved yet/);
    assert(await evaluate(`!!${query('footer a[href="/sources/"]')} && !!${query('footer a[href="/privacy/"]')}`));
    await browser.screenshot(join(output, 'desktop-empty-dashboard.png'));
    const name = 'Aster Vale';
    const first = await startCharacter(name);
    assert.equal(await active(), 'character-view-heading');
    await assertActionOrder();
    const deitySearch = id('character-deity-search');
    await wait(`!!${deitySearch}`, 'Deity dropdown does not offer a search field');
    assert(await evaluate(`!${id('character-handedness-search')}`), 'Short dropdown offers a search field');
    await set('character-deity-search', 'sare');
    assert.deepEqual(JSON.parse(await evaluate(`JSON.stringify([...(${id('character-deity')}).options].map(option => option.value))`)), ['', 'sarenrae']);
    await set('character-deity', 'sarenrae');
    await set('character-deity-search', 'no matching deity');
    assert.equal(await evaluate(`${id('character-deity')}.value`), 'sarenrae', 'Filtering cleared the selected deity');
    await set('character-deity', '');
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
    await set('ability:con', 12);
    await choose('Constitution', ENTER, true);
    await activate(button('Save'));
    await saved();
    const savedAbilities = await record(first);
    await activate(button('Save'));
    await saved();
    assert.equal((await record(first)).revision, savedAbilities.revision, 'Unchanged Save increased the revision');
    await activate(link('Return to character'));
    await at('/dashboard/', first);
    await assertColumns();
    const resume = `(${link('Resume creation')}) ?? (${link('Resume')})`;
    assert.equal(await evaluate(`(${resume}).getAttribute('href')`), route('/create/abilities/', first));
    await activate(resume);
    await at('/create/abilities/', first);
    await activate(link('Next'));
    await at('/create/class/', first);
    await set('character-class', 'fighter');
    await chooseInGrant('Favored class benefit', undefined, '+1 maximum HP');
    await activate(link('Next'));
    await at('/create/skills/', first);

    const rank = skill => id(`skill:${skill}`);
    await budget(5);
    await activate(rank('climb'));
    await saved();
    assert.deepEqual((await record(first)).record.choices.skillRanks, { climb: 1 });
    await activate(rank('ride'));
    await saved();
    assert.deepEqual((await record(first)).record.choices.skillRanks, { climb: 1, ride: 1 });
    await activate(rank('ride'));
    await saved();
    assert.deepEqual((await record(first)).record.choices.skillRanks, { climb: 1 });
    await budget(4);
    await activate(rank('ride'));
    await saved();
    await activate(rank('swim'));
    await saved();
    assert.deepEqual((await record(first)).record.choices.skillRanks, { climb: 1, ride: 1, swim: 1 });
    assert.equal(await evaluate(`${rank('swim')}.getAttribute('aria-checked')`), 'true');
    assert.match(await text(`${rank('swim')}.closest('.choice-tile-wrap')`), /\+4/);
    await activate(rank('perception'));
    await activate(rank('acrobatics'));
    await budget(0);
    await saved();
    assert.equal(await evaluate(`${rank('stealth')}.getAttribute('aria-disabled')`), 'true', 'A new buy is enabled after spending the last rank');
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
    await set('choice-search', 'Improved Initiative');
    await doubleClick(option('Improved Initiative'));
    await wait(`document.activeElement.getAttribute('aria-label')?.includes('Clear Improved Initiative')`, 'Double-click did not assign the eligible feat');
    assert.equal(await evaluate(`[...document.querySelectorAll('.selected-choice')].filter(row => row.textContent.includes('Improved Initiative')).length`), 1);
    await activate(link('Finish creation'));
    await at('/dashboard/', first);
    await saved();
    assert.equal((await record(first)).record.choices.creationStep, null);
    assert.equal(await text(query('main h1')), name);
    assert.match(await text(query('.action-widget')), /0 open actions/);
    assert.match(await text(query('.action-widget')), /profile reminders/);
    await activate(query('.action-widget > summary'));
    const genderReminder = query('[data-profile="true"] a[href*="focus=gender"]');
    await activate(genderReminder);
    await wait(`location.pathname === '/edit/information/' && document.activeElement.id === 'character-gender'`, 'Gender reminder did not open the focused field');
    await set('character-gender', 'Woman');
    await set('character-handedness', 'left');
    await activate(link('Return to character'));
    await at('/dashboard/', first);
    assert.match(await text(query('.action-widget')), /0 open actions/);
    const optional = query('.optional-profile summary');
    await activate(optional);
    await activate(query('.optional-profile a[href*="focus=bio"]'));
    await wait(`location.pathname === '/edit/information/' && document.activeElement.id === 'character-bio'`, 'Optional Bio reminder did not open the focused field');
    const bio = 'Chronicles the roads between Sandpoint and Magnimar.\n' + 'Northbound'.repeat(40);
    await set('character-bio', bio);
    await set('character-region', 'Varisia');
    await activate(link('Return to character'));
    await at('/dashboard/', first);
    await reload();
    await wait(`!!${optional}`, 'Saved sheet did not reappear after reload');
    await activate(optional);
    assert.equal(await text(query('.bio-summary')), bio);
    assert.deepEqual((await record(first)).record.choices.bio, bio);
    await activate(optional);
    await evaluate('scrollTo(0, 0)');
    await browser.screenshot(join(output, 'desktop-dashboard.png'));
    console.log('Passed desktop wizard, ranked skills, save revisions and feat selection.');

    await openSection('Ability scores', '/edit/abilities/', first);
    await set('ability:dex', 10);
    await activate(link('Return to character'));
    const conflict = `[...document.querySelectorAll('#character-actions .issue-link')].find(el => el.textContent.includes('Dodge'))`;
    await activate(conflict);
    await wait(`location.pathname === '/edit/feats/' && new URLSearchParams(location.search).get('character') === ${quote(first)}`, 'Correction opened a different character or section');
    await wait(`document.activeElement.id.startsWith('choice-clear-')`, 'Correction did not focus the retained choice');
    await activate('document.activeElement');
    await activate(link('Return to character'));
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
    await activate(link('Return to character'));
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
    await browser.resize(390, 844);
    await assertNoOverflow();
    await assertActionOrder();
    assert.equal(await evaluate(`[...document.querySelectorAll('.editor-action-area a')].filter(el => el.textContent.trim() === 'Return to character').length`), 1);
    assert(await evaluate(`${rank('climb')}.getBoundingClientRect().height >= 44`), 'Rank button is too small for touch');
    await activate(rank('climb'), SPACE);
    await budget(1);
    await saved();
    const { climb: refunded, ...withoutClimb } = trained;
    assert.deepEqual((await record(first)).record.choices.skillRanks, withoutClimb);
    await activate(link('Return to character'));
    await activate(charLink('/', null));
    await activate(charLink('/dashboard/', second));
    await at('/dashboard/', second);
    await openSection('Skills', '/edit/skills/', second);
    assert(!await evaluate(`document.querySelector('.skill-tile[aria-checked="true"]')`), 'Another character received a rank');
    await activate(link('Return to character'));
    await activate(charLink('/', null));
    await activate(charLink('/dashboard/', first));
    await at('/dashboard/', first);
    await openSection('Skills', '/edit/skills/', first);
    await budget(1);
    assert.deepEqual((await record(first)).record.choices.skillRanks, withoutClimb);
    await activate(rank('climb'), SPACE);
    await saved();
    await budget(0);
    assert.deepEqual((await record(first)).record.choices.skillRanks, trained);
    await activate(link('Return to character'));
    await at('/dashboard/', first);
    const jump = query('a[href="#character-actions"]');
    assert.equal(await evaluate(`document.querySelectorAll('#character-actions').length`), 1);
    await activate(jump);
    await wait(`${id('character-actions')}.contains(document.activeElement)`, 'Phone jump link did not focus the actions region');
    await openSection('Character information', '/edit/information/', first);
    await set('character-name', 'Aster Vale, Pathfinder Society Chronicler and Explorer of the Northern Reaches');
    await activate(link('Return to character'));
    await at('/dashboard/', first);
    await assertNoOverflow();
    await activate(optional);
    await assertNoOverflow();
    assert.equal(await text(query('.bio-summary')), bio);
    assert(await evaluate(`/pre-line|pre-wrap|break-spaces/.test(getComputedStyle(${query('.bio-summary')}).whiteSpace)`), 'The phone layout did not preserve Bio line breaks');
    await activate(optional);
    await evaluate('scrollTo(0, 0)');
    await browser.screenshot(join(output, 'phone-dashboard.png'));
    await openSection('Ability scores', '/edit/abilities/', first);
    await set('ability:dex', 14);
    await activate(link('Return to character'));
    await at('/dashboard/', first);
    await openSection('Feats and other choices', '/edit/feats/', first);
    await choose('Dodge', SPACE);
    await assertNoOverflow();
    await browser.screenshot(join(output, 'phone-feat-editor.png'));
    await browser.resize(768, 900);
    await evaluate(`document.documentElement.style.zoom = '200%'`);
    await assertNoOverflow();
    await assertActionOrder();
    await evaluate(`document.documentElement.style.zoom = ''`);
    await activate(link('Return to character'));
    await at('/dashboard/', first);
    const startLevel = await record(first);
    const startingHP = await hpTotal();
    await activate(link('Level up'));
    await at('/level-up/', first);
    const levelForm = '#level-up-form';
    await assertActionOrder(levelForm);
    await set('hit-die-result', 4);
    await set('advance-class', 'rogue');
    assert.equal(await evaluate(`${id('hit-die-result')}.value`), '', 'Switching classes retained the old Hit Die result');
    await browser.resize(390, 844);
    await assertNoOverflow();
    await assertActionOrder(levelForm);
    await browser.screenshot(join(output, 'phone-level-up.png'));
    await browser.resize(768, 900);
    await evaluate(`document.documentElement.style.zoom = '200%'`);
    await assertNoOverflow();
    await assertActionOrder(levelForm);
    await evaluate(`document.documentElement.style.zoom = ''`);
    await browser.resize(1440, 900);

    await activate(button('Roll d8'), SPACE);
    const roll = await evaluate(`Number(${id('hit-die-result')}.value)`);
    assert(roll >= 1 && roll <= 8 && Number.isInteger(roll));
    await set('hit-die-result', 6);
    assert.match(await text(query('.hp-preview')), /Constitution \+2.*HP gained \+8/);
    await browser.screenshot(join(output, 'desktop-level-up.png'));
    await activate(link('Cancel'));
    await at('/dashboard/', first);
    assert.deepEqual(await record(first), startLevel, 'Cancelling advancement changed the saved character');

    await activate(link('Level up'));
    await at('/level-up/', first);
    await set('hit-die-result', 1);
    await evaluate('history.back()');
    await at('/dashboard/', first);
    assert.deepEqual(await record(first), startLevel, 'Back navigation changed the saved character');

    await activate(link('Level up'));
    await at('/level-up/', first);
    await set('advance-class', 'rogue');
    await set('hit-die-result', 6);
    await allocateLevelRanks();
    await readyToLevel();

    const stale = await browser.command('browsingContext.create', { type: 'tab', background: true });
    await browser.navigate(origin + route('/level-up/', first), stale.context);
    await until(() => evaluate(`!!${id('advance-class')}`, stale.context), 'Second tab Level up did not load');
    await setValue(id('advance-class'), 'rogue', stale.context);
    await setValue(id('hit-die-result'), 6, stale.context);
    await allocateLevelRanks(stale.context);
    await readyToLevel(stale.context);

    await evaluate(`(() => {
      const originalPut = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (...args) {
        if (this.name === 'roster') {
          IDBObjectStore.prototype.put = originalPut;
          throw new DOMException('Acceptance write rejected', 'QuotaExceededError');
        }
        return originalPut.apply(this, args);
      };
    })()`);
    await activate(applyLevel);
    await wait(`document.querySelector('.editor-action-area [role="alert"]')?.textContent.includes('Acceptance write rejected')`, 'Failed level save was not explained');
    await at('/level-up/', first);
    assert.equal(await evaluate(`Number(${id('hit-die-result')}.value)`), 6);
    assert.deepEqual(await record(first), startLevel, 'A failed write changed the saved character');

    await doubleClick(applyLevel);
    await at('/dashboard/', first);
    await saved();
    const advanced = await record(first);
    assert.equal(advanced.revision, startLevel.revision + 1, 'Submitting one level produced more than one revision');
    assert.equal(advanced.record.choices.advancement.length, 1);
    assert.equal(advanced.record.choices.advancement[0].hitDieResult, 6);
    assert.match(await text(query('.sheet-heading')), /Level 2.*Fighter 1.*Rogue 1/);
    assert.equal(await hpTotal(), startingHP + 8);

    await evaluate(`(${applyLevel}).click()`, stale.context);
    await until(() => evaluate(`!!(${button('Reload saved character')})`, stale.context), 'Second tab did not detect a stale revision');
    assert.deepEqual(await record(first), advanced, 'The stale tab replaced the committed advancement');
    await browser.command('browsingContext.close', { context: stale.context });
    await browser.command('browsingContext.activate', { context: browser.context });
    await reload();
    await wait(`(${query('.sheet-heading')})?.textContent.includes('Rogue 1')`, 'Committed multiclass level was absent after reload');
    assert.equal(await hpTotal(), startingHP + 8);

    await activate(link('Level up'));
    await at('/level-up/', first);
    await set('advance-class', 'fighter');
    await set('hit-die-result', 3);
    await set('advance-favored', 'hp');
    await allocateLevelRanks();
    await chooseInGrant('Level feat', undefined, 'Toughness');
    await chooseInGrant('Class bonus feats', undefined, 'Weapon Finesse');
    await readyToLevel();
    await activate(applyLevel);
    await at('/dashboard/', first);
    await wait(`(${query('.sheet-heading')})?.textContent.includes('Fighter 2')`, 'Repeat-class advancement was not rendered');
    assert.match(await text(query('.sheet-heading')), /Level 3.*Fighter 2.*Rogue 1/);

    await activate(link('Level up'));
    await at('/level-up/', first);
    await set('advance-class', 'wizard');
    await set('hit-die-result', 3);
    await set('ability-increase', 'str');
    await allocateLevelRanks();
    await chooseInGrant('Class choices', 'wizard-school:wizard:1', 'Universalist');
    await chooseInGrant('Class choices', 'wizard-bond:wizard:1', 'Familiar');
    await chooseInGrant('Class choices', 'wizard-familiar:wizard:1', 'Rat');
    for (const spell of ['Mage Armor', 'Magic Missile', 'Shield', 'Charm Person', 'Grease']) {
      await chooseInGrant('Class choices', 'spells:wizard:1:1', spell);
    }
    await readyToLevel();
    await activate(applyLevel);
    await at('/dashboard/', first);
    await wait(`(${query('.sheet-heading')})?.textContent.includes('Wizard 1')`, 'Wizard multiclass level was not rendered');
    const wizardLevel = (await record(first)).record.choices.advancement.at(-1);
    assert.equal(wizardLevel.classId, 'wizard');
    assert.deepEqual(wizardLevel.picks['wizard-familiar:wizard:1'], ['wizard-familiar-rat']);
    assert(wizardLevel.picks['spells:wizard:1:1'].includes('magic-missile'));
    assert.match(await text(`${query('#class-review-heading')}?.closest("section")`), /Magic Missile/);
    console.log('Passed roll and override, level cancellation, atomic retry, stale-tab rejection, repeat and multiclass advancement, and Wizard spell choices.');

    await go('/level-up/', second);
    await wait(`/(?:finish|complete).*creation/i.test(document.querySelector('main').innerText)`, 'Incomplete character could directly level up');
    await go('/level-up/', 'missing / advancement&character');
    await wait(`/character not found/i.test(document.querySelector('main').innerText)`, 'Missing advancement record was not explained');

    await browser.resize(390, 844);
    await go('/create/information/', second);
    await wait(`!!${id('character-name')}`, 'Phone creation editor did not load');
    await assertActionOrder();
    await assertNoOverflow();
    await browser.resize(768, 900);
    await evaluate(`document.documentElement.style.zoom = '200%'`);
    await assertActionOrder();
    await assertNoOverflow();
    await evaluate(`document.documentElement.style.zoom = ''`);

    await go('/edit/information/', second);
    await wait(`!!${id('character-name')}`, 'Deletion fixture did not load');
    await activate(labeled('.delete-disclosure summary', 'More actions'));
    await activate(link('Delete this character'));
    await wait(`${id('delete-character')}.open`, 'Deletion confirmation did not open');
    await activate(button('Delete character'));
    await at('/');
    await wait(`!!${charLink('/dashboard/', first)} && !${charLink('/dashboard/', second)}`, 'Roster did not reflect the confirmed deletion');
    assert.equal((await readRoster()).length, 1);
    await browser.screenshot(join(output, 'desktop-populated-dashboard.png'));
    await browser.resize(390, 844);
    await assertNoOverflow();
    await browser.screenshot(join(output, 'phone-populated-dashboard.png'));
    await activate(link('Rules disclaimer'));
    await at('/disclaimer/');
    assert.equal(await text(query('main h1')), 'Rules disclaimer');
    assert.match(await text(query('main')), /Check unusual cases with your GM/);
    await activate(link('Privacy Policy'));
    await at('/privacy/');
    assert.match(await text(query('main h1')), /Privacy Policy/);
    assert.match(await text(query('main')), /placeholder/i);
    assert(await evaluate(`document.querySelector('footer').getBoundingClientRect().bottom >= innerHeight - 1`), 'Short-page footer does not reach the bottom of the viewport');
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
