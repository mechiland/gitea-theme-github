import fs from 'node:fs';
import path from 'node:path';
import {test as base, expect} from 'playwright/test';
import {ISSUE_FORM_PATH} from './fixture.mjs';

const state = JSON.parse(fs.readFileSync(process.env.VISUAL_STATE, 'utf8'));
const test = base.extend({
  reference: async ({browser}, use, testInfo) => {
    const context = await browser.newContext({
      storageState: state.reference.storageState,
      viewport: testInfo.project.use.viewport,
      colorScheme: testInfo.project.use.colorScheme,
      locale: 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce',
    });
    await use(await context.newPage());
    await context.close();
  },
});

async function open(page, url) {
  const pending = new Set();
  let lastRequest = Date.now();
  const ignore = (request) => ['eventsource', 'websocket'].includes(request.resourceType()) || /\.sharedworker\.|\/user\/events/.test(request.url());
  page.on('request', (request) => {
    if (!ignore(request)) { pending.add(request); lastRequest = Date.now(); }
  });
  const done = (request) => { if (pending.delete(request)) lastRequest = Date.now(); };
  page.on('requestfinished', done);
  page.on('requestfailed', done);
  await page.clock.setFixedTime(new Date('2027-01-01T12:00:00Z'));
  const origin = new URL(url).origin;
  await page.route('**/*', (route) => new URL(route.request().url()).origin === origin
    ? route.continue() : route.abort());
  const response = await page.goto(url, {waitUntil: 'load'});
  expect(response.status()).toBe(200);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'github-auto');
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

async function compare(page, reference, testInfo, name) {
  // The actionability probe moves the pointer; do not compare its emoji tooltip with an unhovered reference.
  for (const p of [reference, page]) {
    await p.mouse.move(0, 0);
    await expect(p.locator('.tippy-box[data-state="visible"]')).toHaveCount(0);
  }
  const expected = testInfo.snapshotPath(name);
  fs.mkdirSync(path.dirname(expected), {recursive: true});
  await reference.screenshot({path: expected, animations: 'disabled', caret: 'hide'});
  const actual = testInfo.outputPath(name);
  await page.screenshot({path: actual, animations: 'disabled', caret: 'hide'});
  await testInfo.attach(name, {path: actual, contentType: 'image/png'});
  await expect(page).toHaveScreenshot(name);
}

async function openMenu(page, prefix, kind) {
  const trigger = page.locator(`${prefix} .${kind}`).first();
  await trigger.scrollIntoViewIfNeeded();
  await trigger.evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().top - 180));
  await trigger.click();
  await expect(trigger.locator('> .menu')).toBeVisible();
  // Fomantic finishes its transition bookkeeping after the menu becomes visible.
  await page.waitForTimeout(300);
  return trigger;
}

async function expectUnclipped(trigger) {
  const items = trigger.locator('> .menu > .item');
  expect(await items.count()).toBeGreaterThan(0);
  const hits = await items.evaluateAll((elements) => elements.map((el) => {
    const r = el.getBoundingClientRect();
    return {text: el.textContent.trim(), clickable: el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))};
  }));
  expect(hits.filter((item) => !item.clickable), 'Every menu item must be painted above surrounding content').toEqual([]);
  await items.last().click({trial: true});
}

for (const [name, route] of [
  ['repository', ''],
  ['issue list', '/issues'],
  ['issue conversation', '/issues/1'],
  ['blank issue form', '/issues/new'],
]) {
  test(name, async ({page, reference}, testInfo) => {
    await open(reference, state.reference.url + state.repo + route);
    await open(page, state.candidate.url + state.repo + route);
    await compare(page, reference, testInfo, 'page.png');
  });
}

test('YAML issue form aligns and separates its fields', async ({page}, testInfo) => {
  await open(page, state.candidate.url + state.repo + `/issues/new?template=${encodeURIComponent(ISSUE_FORM_PATH)}`);
  const form = page.locator('#new-issue');
  const panel = form.locator('.avatar-content-left-arrow');
  const title = form.locator('#issue_title');
  const intro = form.getByText('Tell us what you would like to change.');
  const priority = form.getByRole('heading', {name: 'Priority'});
  const caption = form.getByText('Choose the relative priority.');
  const dropdown = form.locator('.selection.dropdown').filter({has: page.locator('[name="form-field-priority"]')});
  const background = form.getByRole('heading', {name: /Background/});
  const context = form.locator('textarea[name="form-field-context"]');
  const goal = form.getByRole('heading', {name: 'Goal'});
  const outcome = form.locator('textarea[name="form-field-outcome"]');
  const submit = form.getByRole('button', {name: 'Create issue'});
  await expect(outcome).toBeVisible();
  await testInfo.attach('issue-form', {body: await page.screenshot({animations: 'disabled', caret: 'hide'}), contentType: 'image/png'});

  const [frame, titleBox, introBox, priorityBox, captionBox, dropdownBox, backgroundBox, contextBox, goalBox, outcomeBox, submitBox] =
    await Promise.all([panel, title, intro, priority, caption, dropdown, background, context, goal, outcome, submit].map((locator) => locator.boundingBox()));
  expect.soft(titleBox.x - frame.x, 'Form inset').toBeGreaterThanOrEqual(12);
  for (const field of [introBox, dropdownBox, contextBox, outcomeBox]) {
    expect.soft(field.x, 'Fields share the title input’s left edge').toBeCloseTo(titleBox.x, 0);
  }
  for (const [previous, next] of [[titleBox, introBox], [introBox, priorityBox], [dropdownBox, backgroundBox], [contextBox, goalBox], [outcomeBox, submitBox]]) {
    expect.soft(next.y - (previous.y + previous.height), 'Space between fields').toBeGreaterThanOrEqual(12);
  }
  await expect.soft(priority).toHaveCSS('font-size', '14px');
  expect.soft(dropdownBox.y - (captionBox.y + captionBox.height), 'Space below the field description').toBeGreaterThanOrEqual(4);
});

for (const view of ['conversation', 'unified', 'split']) {
  test(`PR ${view} menus`, async ({page, reference}, testInfo) => {
    const suffix = `/pulls/2${view === 'conversation' ? '' : `/files?style=${view}`}`;
    const prefix = view === 'conversation' ? '.code-comments-list' : '.code-diff .comment-code-cloud';
    await open(reference, state.reference.url + state.repo + suffix);
    await open(page, state.candidate.url + state.repo + suffix);
    for (const kind of ['context-dropdown', 'select-reaction']) {
      await openMenu(reference, prefix, kind);
      const trigger = await openMenu(page, prefix, kind);
      await expectUnclipped(trigger);
      await compare(page, reference, testInfo, `${kind}.png`);
      for (const p of [reference, page]) await p.mouse.click(4, 180);
    }
    if (view === 'split' && testInfo.project.use.viewport.width === 390) {
      const trigger = page.locator(`${prefix} .context-dropdown`).first();
      const scroller = page.locator('.code-diff-split').filter({has: page.locator('.comment-code-cloud')}).first();
      await scroller.evaluate((el) => { el.scrollLeft = 80; });
      expect(await scroller.evaluate((el) => el.scrollLeft)).toBe(80);
      await trigger.click();
      await expectUnclipped(trigger);
      await page.mouse.click(4, 180);
      await expect.poll(() => scroller.evaluate((el) => el.scrollLeft)).toBe(80);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    }
  });
}

test('PR reply editor', async ({page, reference}, testInfo) => {
  for (const [p, server] of [[reference, state.reference], [page, state.candidate]]) {
    await open(p, server.url + state.repo + '/pulls/2');
    const reply = p.locator('.code-comments-list .comment-form-reply').first();
    await reply.click();
    await expect(p.locator('.code-comments-list form.comment-form').first()).toBeVisible();
    await reply.evaluate((el) => window.scrollBy(0, el.closest('.conversation-holder').getBoundingClientRect().top - 20));
  }
  await compare(page, reference, testInfo, 'reply.png');
});
