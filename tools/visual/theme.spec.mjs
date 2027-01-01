import {expect} from 'playwright/test';
import {ISSUE_FORM_PATH} from './fixture.mjs';
import {test, state, open, compare, views, preview, expectUnclipped, reactionPicker} from './support.mjs';

function menuTrigger(page, prefix, kind) {
  // Gitea 29 dropped .context-dropdown but kept the comment header's kebab icon.
  const selector = kind === 'context-dropdown' ? '.comment-header-right .ui.dropdown:has(.octicon-kebab-horizontal)' : '.select-reaction';
  return page.locator(`${prefix} ${selector}`).first();
}

async function openMenu(page, prefix, kind) {
  const trigger = menuTrigger(page, prefix, kind);
  await trigger.scrollIntoViewIfNeeded();
  await trigger.evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().top - 180));
  await trigger.click();
  const menu = await trigger.getAttribute('data-global-click') === 'onReactionPickerClick'
    ? await reactionPicker(page, trigger) : trigger.locator('> .menu');
  await expect(menu).toBeVisible();
  // Fomantic finishes its transition bookkeeping after the menu becomes visible.
  await page.waitForTimeout(300);
  return menu;
}

for (const [name, route] of [
  ['repository', ''],
  ['issue list', '/issues'],
  ['issue conversation', '/issues/1'],
  ['blank issue form', '/issues/new'],
]) {
  test(name, async ({page, reference, native}, testInfo) => {
    await Promise.all(views(page, reference, native).map(([p, server]) => open(p, server.url + state.repo + route)));
    await compare(page, reference, testInfo, 'page.png', native);
  });
}

test('YAML issue form aligns and separates its fields', async ({page, native}, testInfo) => {
  const route = state.repo + `/issues/new?template=${encodeURIComponent(ISSUE_FORM_PATH)}`;
  await open(page, state.candidate.url + route);
  if (native) await open(native, state.native.url + route);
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
  const png = await page.screenshot({animations: 'disabled', caret: 'hide'});
  await testInfo.attach('issue-form', {body: png, contentType: 'image/png'});
  await preview(page, native, testInfo, png);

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
  test(`PR ${view} menus`, async ({page, reference, native}, testInfo) => {
    const suffix = `/pulls/2${view === 'conversation' ? '' : `/files?style=${view}`}`;
    const prefix = view === 'conversation' ? '.code-comments-list' : '.code-diff .comment-code-cloud';
    const pages = views(page, reference, native);
    await Promise.all(pages.map(([p, server]) => open(p, server.url + state.repo + suffix)));
    for (const kind of ['context-dropdown', 'select-reaction']) {
      if (native) await openMenu(native, prefix, kind);
      await openMenu(reference, prefix, kind);
      const menu = await openMenu(page, prefix, kind);
      await expectUnclipped(menu);
      await compare(page, reference, testInfo, `${kind}.png`, native);
      for (const [p] of pages) await p.mouse.click(4, 180);
    }
    if (view === 'split' && testInfo.project.use.viewport.width === 390) {
      const trigger = menuTrigger(page, prefix, 'context-dropdown');
      const scroller = page.locator('.code-diff-split').filter({has: page.locator('.comment-code-cloud')}).first();
      await scroller.evaluate((el) => { el.scrollLeft = 80; });
      expect(await scroller.evaluate((el) => el.scrollLeft)).toBe(80);
      await trigger.click();
      await expectUnclipped(trigger.locator('> .menu'));
      await page.mouse.click(4, 180);
      await expect.poll(() => scroller.evaluate((el) => el.scrollLeft)).toBe(80);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    }
  });
}

test('PR reply editor', async ({page, reference, native}, testInfo) => {
  for (const [p, server] of views(page, reference, native)) {
    await open(p, server.url + state.repo + '/pulls/2');
    const reply = p.locator('.code-comments-list .comment-form-reply').first();
    await reply.click();
    await expect(p.locator('.code-comments-list form.comment-form').first()).toBeVisible();
    await reply.evaluate((el) => window.scrollBy(0, el.closest('.conversation-holder').getBoundingClientRect().top - 20));
  }
  await compare(page, reference, testInfo, 'reply.png', native);
});

// These overview pages complement the more specific menu and form regression checks.
if (state.preview) {
  for (const [name, route] of [
    ['Source file', state.repo + '/src/branch/main/src/colors.go'],
    ['Commit history', state.repo + '/commits/branch/main'],
    ['Pull request list', state.repo + '/pulls'],
    ['Pull request', state.repo + '/pulls/2'],
    ['Files changed', state.repo + '/pulls/2/files'],
    ['Profile settings', '/user/settings'],
  ]) {
    test(name, async ({page, native}, testInfo) => {
      await Promise.all([open(page, state.candidate.url + route), open(native, state.native.url + route)]);
      await preview(page, native, testInfo);
    });
  }
}
