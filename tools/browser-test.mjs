// End-to-end check of test/playground.html in headless Chrome, driven over the
// DevTools protocol with real (trusted) key events. No npm dependencies.
//
//   node tools/browser-test.mjs [path/to/chrome]
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const here = dirname(fileURLToPath(import.meta.url));
const CHROME =
  process.argv[2] ||
  process.env.CHROME ||
  ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(
    existsSync
  );
if (!CHROME) throw new Error('Chrome not found; pass its path as an argument');

const profile = mkdtempSync(join(process.env.TMPDIR || tmpdir(), 'videonav-chrome-'));
const chrome = spawn(
  CHROME,
  [
    '--headless=new',
    '--remote-debugging-port=0',
    `--user-data-dir=${profile}`,
    '--allow-file-access-from-files',
    '--autoplay-policy=no-user-gesture-required',
    '--window-size=1280,800',
    'about:blank',
  ],
  { stdio: 'ignore' }
);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function devtoolsPort() {
  const file = join(profile, 'DevToolsActivePort');
  for (let i = 0; i < 100; i++) {
    if (existsSync(file)) {
      const port = readFileSync(file, 'utf8').split('\n')[0];
      if (port) return port;
    }
    await sleep(100);
  }
  throw new Error('Chrome did not start');
}

let ws;
let nextId = 1;
const pending = new Map();
function send(method, params = {}) {
  const id = nextId++;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((res, rej) => pending.set(id, { res, rej }));
}

async function evaluate(expr) {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || expr);
  return r.result.value;
}

const KEYS = {
  ArrowUp: 38,
  ArrowDown: 40,
  ArrowLeft: 37,
  ArrowRight: 39,
  Enter: 13,
  Escape: 27,
  ' ': 32,
};
async function press(key) {
  const code = KEYS[key];
  const base = { key, windowsVirtualKeyCode: code, nativeVirtualKeyCode: code };
  await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...base });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
  await sleep(450); // let smooth scrolling settle
}

const focused = () => evaluate('VideoNav.nav.current ? VideoNav.nav.current.id : null');

const results = [];
async function check(name, fn) {
  try {
    await fn();
    results.push(['ok', name]);
  } catch (e) {
    results.push(['FAIL', name, e.message]);
  }
}

try {
  const port = await devtoolsPort();
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const page = targets.find((t) => t.type === 'page');
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r));
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data);
    const p = pending.get(msg.id);
    if (!p) return;
    pending.delete(msg.id);
    msg.error ? p.rej(new Error(msg.error.message)) : p.res(msg.result);
  });

  await send('Page.enable');
  await send('Runtime.enable');
  const url = pathToFileURL(resolve(here, '../test/playground.html')).href;
  await send('Page.navigate', { url });
  await sleep(1500);
  await evaluate('document.getElementById("video").readyState >= 1 || new Promise(r => document.getElementById("video").addEventListener("loadedmetadata", r))');

  await check('first press focuses the player', async () => {
    await press('ArrowDown');
    assert.equal(await focused(), 'video');
    assert.equal(await evaluate('document.querySelector("[data-videonav=highlight]").style.display'), 'block');
  });

  await check('select on player toggles play/pause', async () => {
    await press('Enter');
    assert.equal(await evaluate('document.getElementById("video").paused'), false);
    await press('Enter');
    assert.equal(await evaluate('document.getElementById("video").paused'), true);
  });

  await check('right on player seeks forward 10s, left seeks back', async () => {
    await evaluate('document.getElementById("video").currentTime = 20');
    await press('ArrowRight');
    assert.equal(Math.round(await evaluate('document.getElementById("video").currentTime')), 30);
    await press('ArrowLeft');
    assert.equal(Math.round(await evaluate('document.getElementById("video").currentTime')), 20);
  });

  await check('up from player reaches the header', async () => {
    await press('ArrowUp');
    assert.match(await focused(), /^nav-/);
  });

  await check('down from player enters the carousel row', async () => {
    await press('ArrowDown'); // back to player
    assert.equal(await focused(), 'video');
    await press('ArrowDown');
    // The card most directly below the player's centre.
    assert.match(await focused(), /^row1-\d+$/);
  });

  await check('right walks the row and scrolls it into view', async () => {
    const start = Number((await focused()).split('-')[1]);
    for (let i = start; i < 7; i++) await press('ArrowRight');
    assert.equal(await focused(), 'row1-7');
    const r = await evaluate('(() => { const r = document.getElementById("row1-7").getBoundingClientRect(); return [r.left, r.right, innerWidth]; })()');
    assert.ok(r[0] >= 0 && r[1] <= r[2], `row1-7 not in view: ${r}`);
  });

  await check('down from the row goes to the grid, then the dialog button', async () => {
    await press('ArrowDown');
    assert.match(await focused(), /^grid-/);
    await press('ArrowDown');
    assert.match(await focused(), /^grid-/);
    await press('ArrowDown');
    assert.equal(await focused(), 'open-dialog');
  });

  await check('select opens the dialog; navigation is trapped inside; back closes it', async () => {
    await press('Enter');
    assert.equal(await evaluate('document.getElementById("dialog").open'), true);
    await press('ArrowDown'); // current (open-dialog) is outside the dialog -> re-focus inside it
    assert.match(await focused(), /^dlg-/);
    await press('ArrowRight');
    await press('ArrowRight');
    assert.match(await focused(), /^dlg-/);
    await press('Escape');
    assert.equal(await evaluate('document.getElementById("dialog").open'), false);
  });

  await check('iframe player: select and seek are forwarded into the frame', async () => {
    await evaluate('VideoNav.nav.focus(document.getElementById("frame-player"))');
    await sleep(500);
    const fv = 'document.getElementById("frame-player").contentDocument.getElementById("v")';
    await evaluate(`${fv}.readyState >= 1 || new Promise(r => ${fv}.addEventListener("loadedmetadata", r))`);
    await press('Enter');
    assert.equal(await evaluate(`${fv}.paused`), false);
    await press('Enter');
    assert.equal(await evaluate(`${fv}.paused`), true);
    await evaluate(`${fv}.currentTime = 5`);
    await press('ArrowRight');
    assert.equal(Math.round(await evaluate(`${fv}.currentTime`)), 15);
  });

  await check('keys pressed inside the iframe are forwarded to the top frame', async () => {
    await evaluate('VideoNav.nav.focus(document.getElementById("open-dialog"))');
    // Put keyboard focus inside the frame, as a trackpad click would.
    await evaluate('document.getElementById("frame-player").contentDocument.getElementById("v").setAttribute("tabindex", "0")');
    await evaluate('document.getElementById("frame-player").contentDocument.getElementById("v").focus()');
    await press('ArrowDown');
    // Focus should have jumped to the iframe player (forwarded input marks it current) and moved down from it.
    assert.equal(await focused(), 'footer-link');
  });

  await check('typing in search is not hijacked; down escapes the field', async () => {
    await evaluate('VideoNav.nav.focus(document.getElementById("search"))');
    await press('Enter'); // activate -> focus field
    assert.equal(await evaluate('document.activeElement.id'), 'search');
    await send('Input.insertText', { text: 'jkl ' });
    assert.equal(await evaluate('document.getElementById("search").value'), 'jkl ');
    await press('ArrowLeft'); // caret movement, not navigation
    assert.equal(await focused(), 'search');
    await press('ArrowDown');
    assert.notEqual(await focused(), 'search');
  });

  // ---- Dropout adapter, against a fixture imitating the real browse page ----
  await send('Page.navigate', { url: pathToFileURL(resolve(here, '../test/fixtures/dropout-browse.html')).href });
  await sleep(1000);

  await check('dropout: first press starts at the header; hidden/excluded items are skipped', async () => {
    await press('ArrowDown');
    assert.equal(await focused(), 'nav-browse');
    await press('ArrowRight');
    assert.equal(await focused(), 'nav-d20');
    await press('ArrowRight'); // the off-site Store link is excluded
    assert.equal(await focused(), 'nav-d20');
  });

  await check('dropout: down goes to the hero button, not the background image link', async () => {
    await press('ArrowDown');
    assert.match(await focused(), /^hero-0-/);
    if ((await focused()) === 'hero-0-trailer') await press('ArrowLeft');
    assert.equal(await focused(), 'hero-0-watch');
  });

  await check('dropout: right past the last hero button pages the hero', async () => {
    await press('ArrowRight');
    assert.equal(await focused(), 'hero-0-trailer');
    await press('ArrowRight');
    await sleep(300);
    assert.equal(await focused(), 'hero-1-watch');
  });

  await check('dropout: down from hero enters the first row (skipping the row title)', async () => {
    await press('ArrowDown');
    assert.match(await focused(), /^r0-[0-3]$/);
  });

  await check('dropout: right at the end of the visible cards pages the slick row', async () => {
    await evaluate('VideoNav.nav.focus(document.getElementById("r0-3"))');
    await press('ArrowRight');
    await sleep(700);
    assert.equal(await focused(), 'r0-4');
    // The carousel's clip box must never be scrolled; that misaligns the row.
    assert.equal(await evaluate('document.querySelector(".slick-list").scrollLeft'), 0);
    const inView = await evaluate(`(() => {
      const r = document.getElementById("r0-4").getBoundingClientRect();
      const l = document.querySelector(".slick-list").getBoundingClientRect();
      return r.left >= l.left - 2 && r.right <= l.right + 2;
    })()`);
    assert.equal(inView, true, 'r0-4 should be inside the visible row');
  });

  await check('dropout: wraps around at the end of a row and back', async () => {
    for (let i = 4; i < 11; i++) {
      await press('ArrowRight');
      if (i === 7) await sleep(700); // that press paged the row
    }
    assert.equal(await focused(), 'r0-11');
    await press('ArrowRight');
    await sleep(700);
    assert.equal(await focused(), 'r0-0');
    await press('ArrowLeft');
    await sleep(700);
    assert.equal(await focused(), 'r0-11');
    assert.equal(await evaluate('document.querySelector(".slick-list").scrollLeft'), 0);
  });

  await check('dropout: a second press while a row is paging is queued, not misdirected', async () => {
    await evaluate('VideoNav.nav.focus(document.getElementById("r2-3"))');
    const code = 39;
    const key = { key: 'ArrowRight', windowsVirtualKeyCode: code, nativeVirtualKeyCode: code };
    // Two quick presses: the first pages the row, the second lands mid-animation.
    for (let i = 0; i < 2; i++) {
      await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...key });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', ...key });
      await sleep(100);
      assert.match((await focused()) || '', /^r2-/, 'focus left the row mid-page');
    }
    await sleep(900);
    assert.equal(await focused(), 'r2-5');
  });

  await check('dropout: up/down move between adjacent rows, even after paging one', async () => {
    await evaluate('VideoNav.nav.focus(document.getElementById("r1-1"))');
    await press('ArrowUp');
    assert.match(await focused(), /^r0-\d+$/);
    await press('ArrowDown');
    assert.match(await focused(), /^r1-\d+$/);
    // Page row 1 so its columns hold different items than row 0's.
    await evaluate('VideoNav.nav.focus(document.getElementById("r1-3"))');
    await press('ArrowRight');
    await sleep(700);
    assert.equal(await focused(), 'r1-4');
    await press('ArrowUp');
    assert.match(await focused(), /^r0-\d+$/);
    await press('ArrowDown');
    await press('ArrowDown');
    assert.match(await focused(), /^r2-\d+$/);
    await evaluate('VideoNav.nav.focus(document.getElementById("r0-11"))');
  });

  await check('dropout: up from rightmost card reaches "View all"', async () => {
    await press('ArrowUp');
    assert.equal(await focused(), 'r0-more');
  });

  // ---- Dropout series page + search overlay fixture ----
  await send('Page.navigate', { url: pathToFileURL(resolve(here, '../test/fixtures/dropout-series.html')).href });
  await sleep(1000);

  await check('series: one stop per episode (title link skipped)', async () => {
    await evaluate('VideoNav.nav.focus(document.getElementById("ep0"))');
    await press('ArrowRight');
    assert.equal(await focused(), 'ep1');
    await press('ArrowLeft');
    await press('ArrowDown');
    assert.equal(await focused(), 'ep4');
  });

  await check('series: season select is changed with up/down, A commits, B cancels', async () => {
    await evaluate('VideoNav.nav.focus(document.getElementById("season"))');
    await press('Enter');
    await press('ArrowDown');
    assert.equal(await evaluate('document.getElementById("season").value'), 's2');
    assert.deepEqual(await evaluate('window.seasonChanges'), []);
    await press('Enter');
    assert.deepEqual(await evaluate('window.seasonChanges'), ['s2']);
    await press('Enter');
    await press('ArrowDown');
    await press('Escape');
    assert.equal(await evaluate('document.getElementById("season").value'), 's2');
    assert.deepEqual(await evaluate('window.seasonChanges'), ['s2']);
    // Out of editing mode, down navigates again.
    await press('ArrowDown');
    assert.match(await focused(), /^ep\d$/);
  });

  await check('series: share opens a modal, focus moves into it, back closes it', async () => {
    await evaluate('VideoNav.nav.focus(document.getElementById("share"))');
    await press('Enter');
    assert.equal(await evaluate('document.getElementById("modal-share").classList.contains("open")'), true);
    const inModal = await evaluate('document.getElementById("modal-share").contains(VideoNav.nav.current)');
    assert.equal(inModal, true);
    await press('Escape'); // leaves the URL field
    await press('Escape'); // closes the modal
    assert.equal(await evaluate('document.getElementById("modal-share").classList.contains("open")'), false);
  });

  await check('search: opening it puts focus in the search box; back blurs then closes', async () => {
    await evaluate('VideoNav.nav.focus(document.getElementById("search-nav-toggle"))');
    await press('Enter');
    assert.equal(await evaluate('document.activeElement.id'), 'search-input');
    await send('Input.insertText', { text: 'noise' });
    assert.equal(await evaluate('document.getElementById("search-input").value'), 'noise');
    await press('Escape');
    assert.notEqual(await evaluate('document.activeElement.id'), 'search-input');
    await press('Escape');
    assert.equal(await evaluate('document.getElementById("search").classList.contains("Search-module__hide")'), true);
  });
} finally {
  ws?.close();
  chrome.kill();
  await sleep(300);
  rmSync(profile, { recursive: true, force: true });
}

for (const [status, name, err] of results) console.log(`${status.padEnd(4)} ${name}${err ? '\n       ' + err : ''}`);
const failed = results.filter((r) => r[0] === 'FAIL').length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
