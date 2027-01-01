import fs from 'node:fs';
import path from 'node:path';
import {test as base, expect} from 'playwright/test';

export const state = JSON.parse(fs.readFileSync(process.env.VISUAL_STATE, 'utf8'));
function fixture(server) {
  return async ({browser}, use, testInfo) => {
    if (!server) return use(null);
    const context = await browser.newContext({
      storageState: server.storageState,
      viewport: testInfo.project.use.viewport,
      colorScheme: testInfo.project.use.colorScheme,
      locale: 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce',
    });
    try { await use(await context.newPage()); }
    finally { await context.close(); }
  };
}
export const test = base.extend({reference: fixture(state.reference), native: fixture(state.native)});

export function views(page, reference, native) {
  const pairs = [[page, state.candidate], [reference, state.reference]];
  if (native) pairs.push([native, state.native]);
  return pairs;
}

export async function open(page, url, now = new Date('2027-01-01T12:00:00Z')) {
  const pending = new Set();
  let lastRequest = Date.now();
  const ignore = (request) => ['eventsource', 'websocket'].includes(request.resourceType()) || /\.sharedworker\.|\/user\/events/.test(request.url());
  page.on('request', (request) => {
    if (!ignore(request)) { pending.add(request); lastRequest = Date.now(); }
  });
  const done = (request) => { if (pending.delete(request)) lastRequest = Date.now(); };
  page.on('requestfinished', done);
  page.on('requestfailed', done);
  await page.clock.setFixedTime(now);
  const origin = new URL(url).origin;
  await page.route('**/*', (route) => new URL(route.request().url()).origin === origin
    ? route.continue() : route.abort());
  const response = await page.goto(url, {waitUntil: 'load'});
  expect(response.status()).toBe(200);
  await expect(page.locator('html')).toHaveAttribute('data-theme', origin === state.native?.url ? 'gitea-auto' : 'github-auto');
  // Wait for lazy Vue/CSS chunks too; the notification SharedWorker never finishes its request.
  await page.waitForFunction(() => window.config?.frontendInited);
  await expect.poll(() => pending.size === 0 && Date.now() - lastRequest >= 300, {timeout: 15_000}).toBe(true);
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => {
    // Seeded issue timestamps are created by Gitea; normalize their visible relative-time elements.
    for (const time of document.querySelectorAll('relative-time')) {
      time.setAttribute('datetime', '2026-01-01T00:00:00Z');
    }
  });
}

// The public artifact contains only pairs of PNGs. Keep sessions, reports and traces separate.
export async function preview(page, native, testInfo, githubPng, suffix = '') {
  if (!native) return;
  const key = testInfo.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') + suffix;
  const out = path.join(state.preview, testInfo.project.name);
  fs.mkdirSync(out, {recursive: true});
  fs.writeFileSync(path.join(out, key + '-github.png'), githubPng ?? await page.screenshot({animations: 'disabled', caret: 'hide'}));
  await native.screenshot({path: path.join(out, key + '-native.png'), animations: 'disabled', caret: 'hide'});
}

export async function compare(page, reference, testInfo, name, native) {
  // A trial click hovers the last emoji. Tippy marks its tooltip hidden while it is
  // still fading, so wait for the tooltip to unmount on all three pages.
  for (const p of [reference, page, native].filter(Boolean)) {
    await p.mouse.move(0, 0);
    await expect(p.locator('.tippy-box[role="tooltip"]')).toHaveCount(0);
  }
  const expected = testInfo.snapshotPath(name);
  fs.mkdirSync(path.dirname(expected), {recursive: true});
  await reference.screenshot({path: expected, animations: 'disabled', caret: 'hide'});
  // Wait for the matching frame before saving a preview. A tooltip can still be fading
  // after its state changes. On failure Playwright attaches the actual frame and diff.
  await expect(page).toHaveScreenshot(name);
  const actual = testInfo.outputPath(name);
  const png = await page.screenshot({path: actual, animations: 'disabled', caret: 'hide'});
  await testInfo.attach(name, {path: actual, contentType: 'image/png'});
  await preview(page, native, testInfo, png, name === 'select-reaction.png' ? '-reactions' : '');
}

export async function reactionPicker(page, trigger) {
  // Gitea 29 mounts the reaction picker under document.body, linked to its button by aria-controls.
  await expect(trigger).toHaveAttribute('aria-controls', /.+/);
  const menu = page.locator(`[id="${await trigger.getAttribute('aria-controls')}"] .reaction-picker`);
  await expect(menu).toBeVisible();
  return menu;
}

export async function expectUnclipped(menu) {
  const items = menu.locator('> .item');
  expect(await items.count()).toBeGreaterThan(0);
  const hits = await items.evaluateAll((elements) => elements.map((el) => {
    const r = el.getBoundingClientRect();
    return {text: el.textContent.trim(), clickable: el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))};
  }));
  expect(hits.filter((item) => !item.clickable), 'Every menu item must be painted above surrounding content').toEqual([]);
  await items.last().click({trial: true});
}
