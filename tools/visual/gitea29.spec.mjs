import {expect} from 'playwright/test';
import {compare, expectUnclipped, open, views, reactionPicker, state, test} from './support.mjs';

const {repo} = state;

// A pixel match alone cannot detect controls missing on both sides of a new baseline.
async function fits(page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize().width);
}

function feature(name, route, exercise) {
  test(name, async ({page, reference, native}, testInfo) => {
    await Promise.all(views(page, reference, native).map(async ([p, server]) => {
      await open(p, server.url + route);
      await exercise(p, p === native);
      if (p !== native) await fits(p);
    }));
    await compare(page, reference, testInfo, 'feature.png', native);
  });
}

feature('Dashboard overview', '/', async p => {
  await expect(p.locator('.dashboard-navbar a[data-url*="tab=overview"]')).toBeVisible();
  await expect(p.locator('.dashboard-overview section')).toHaveCount(3);
  await p.locator(`.dashboard-overview a[href="${repo}/pulls/2"]`).click({trial: true});
});

feature('Workflow pin', repo + '/actions', async (p, native) => {
  const pin = p.locator('.workflow-pin-button');
  // Stock Gitea reveals the pin on hover. Both screenshots show the resting state.
  if (native) await p.locator('.item:has(> .workflow-pin-button)').hover();
  await expect(pin).toBeVisible();
  await pin.click({trial: true});
});

feature('Project automation', repo + '/projects/1/workflows', async p => {
  const workflows = p.locator('#project-workflows');
  await expect(workflows.locator('nav .header')).toBeVisible();
  await expect(workflows.locator('nav [aria-current="page"] [aria-label="Enabled"]')).toBeVisible();
  await workflows.getByRole('button', {name: 'Edit'}).click();
  await workflows.getByRole('button', {name: 'Save'}).click({trial: true});
  await expect(workflows.getByText('Move to column', {exact: true})).toBeVisible();
});

feature('Runner group access', '/-/admin/actions/runner-groups/1', async p => {
  await expect(p.locator('input[name="repo_access"][value="selected"]')).toBeChecked();
  await p.locator('.multiple.search.selection.dropdown').click({trial: true});
});

feature('Immutable release, digest and reactions', repo + '/releases', async p => {
  const release = p.locator('#release-list');
  await expect(release.getByText('Immutable', {exact: true})).toBeVisible();
  await release.locator('.release-asset-digest button[data-clipboard-text^="sha256:"]').click({trial: true});
  const trigger = release.locator('.select-reaction');
  await trigger.click();
  const picker = await reactionPicker(p, trigger);
  await expectUnclipped(picker);
  await picker.locator('[data-reaction-content="+1"]').click();
  const reaction = release.locator('.bottom-reactions > button[data-reaction-content="+1"]');
  await expect(reaction).toHaveAttribute('data-has-reacted', 'true');
  await expect(reaction).toBeVisible();
  // Restore the original state so every project tests the same action.
  await reaction.click();
  await expect(reaction).toHaveCount(0);
  await trigger.click();
  await expectUnclipped(await reactionPicker(p, trigger));
});

feature('Review one commit', repo + '/pulls/2/commits', async (p, native) => {
  // In stock Gitea only the SHA opens the commit inside its PR.
  const title = p.getByRole('link', {name: 'Update src/layout.ts'}).first();
  if (native) {
    // The native mobile table hides this column. Follow its own link to the same PR route.
    const sha = p.locator('tr').filter({has: title}).locator('.sha a[href*="/pulls/2/commits/"]');
    await p.goto(new URL(await sha.getAttribute('href'), p.url()).href);
  } else {
    await title.click();
  }
  const bar = p.locator('[data-commit-single-index="2"]');
  await expect(bar).toHaveAttribute('data-commit-total-count', '3');
  await bar.locator('.js-previous-commit-link').click({trial: true});
  await bar.locator('.js-next-commit-link').click({trial: true});
  await bar.locator('a[href*="/pulls/2/files"]').click({trial: true});
});

feature('Rendered Markdown diff', repo + '/pulls/2/files', async p => {
  await p.locator('button[data-toggle-selector^="#diff-rendered-"]').click();
  await expect(p.locator('.rich-diff .rich-diff-added').first()).toBeVisible();
  await expect(p.locator('.rich-diff')).toContainText('dark');
});

feature('Multi-line code suggestion', repo + '/pulls/2/files', async p => {
  const suggestion = p.locator('.code-suggestion');
  await expect(suggestion.locator('.code-suggestion-row.add-code')).toHaveCount(2);
  await suggestion.locator('[data-global-click="toggleCodeSuggestionBatch"]:visible').click({trial: true});
  await suggestion.locator('button.show-modal:visible').click({trial: true});
  await suggestion.evaluate(el => el.scrollIntoView({block: 'center'}));
});

feature('Merge queue', repo + '/queue/main', async p => {
  await expect(p.getByRole('heading', {name: /Merge queue/})).toBeVisible();
  await p.locator('h2 a[href$="/src/branch/main"]').click({trial: true});
});

for (const [name, path] of [['File', '/src/branch/main/guide.md'], ['Wiki', '/wiki/Design']]) {
  feature(name + ' searchable outline', repo + path, async (p, native) => {
    if (name === 'File') {
      await expect(p.locator('.file-codeowners')).toBeVisible();
    } else if (!native) {
      // Verify the real clone target before normalizing the two instances' random ports.
      const clone = p.locator('.gh-wiki-clone-url');
      await expect(clone).toBeVisible();
      await expect(clone).toHaveValue(`${new URL(p.url()).origin}${repo}.wiki.git`);
      await clone.evaluate(input => {
        const url = new URL(input.value);
        url.port = '3000';
        input.value = url.href;
      });
    }
    await p.locator('button[data-global-init="initTocPopup"]').click();
    const popup = p.locator('.tippy-box:has(.toc-menu)');
    await expect(popup.locator('.toc-menu a')).toHaveCount(8);
    await popup.locator('.toc-filter input').fill('co');
    await expect(popup.locator('.toc-menu a:visible')).toHaveCount(2);
    await popup.locator('a[href="#colors"]').click({trial: true});
  });
}

feature('Bitbucket migration options', '/repo/migrate?service_type=12', async p => {
  await p.getByRole('link', {name: 'Data Center / Server'}).click({trial: true});
  await expect(p.getByRole('link', {name: /Cloud/})).toBeVisible();
});

feature('Device authorization', '/login/oauth/device', async p => {
  await p.locator('#oauth2-device-panel input[name="user_code"]').fill('ABCD-EFGH');
  await p.locator('#oauth2-device-panel button[type="submit"]').click({trial: true});
});

feature('Token expiration and commit status permissions', '/user/settings/applications', async p => {
  const panel = p.locator('#access-token-panel');
  await panel.locator('[data-global-init="initExpiresField"] select').selectOption('custom');
  await expect(panel.locator('input[type="date"]')).toBeVisible();
  const scopes = panel.locator('input[name="scope-commitstatus"]');
  await expect(scopes).toHaveCount(3);
  for (const option of await scopes.all()) await option.click({trial: true});
  await scopes.first().evaluate(el => el.scrollIntoView({block: 'center'}));
});

feature('Shortcut help and search focus', repo, async p => {
  await p.keyboard.press('s');
  await expect(p.locator('.global-shortcut-wrapper input[name="q"]')).toBeFocused();
  await p.keyboard.press('Escape');
  await p.keyboard.press('?');
  const help = p.locator('#global-shortcut-help');
  await expect(help).toBeVisible();
  await expect(help.locator('kbd').filter({hasText: /^s$/i})).toBeVisible();
});

feature('Unified code search', repo + '/search?q=Palette', async p => {
  await expect(p.locator('.repo-search-result')).toContainText('Palette');
  await p.locator('.repo-search-result a[href*="/src/"]').first().click({trial: true});
});

feature('Project workflow entry', repo + '/projects/1', async p => {
  const link = p.locator('.project-header a[href$="/workflows"]');
  await expect(link).not.toHaveCSS('font-size', '0px');
  await link.click({trial: true});
});

feature('Branch deletion and queue policy', repo + '/settings/branches/edit?rule_name=main', async p => {
  await expect(p.locator('input[name="enable_deletion"]').first()).toBeVisible();
  await expect(p.locator('input[name="require_merge_queue"]')).toBeChecked();
  await p.locator('[name="merge_queue_max_entries_to_build"]').click({trial: true});
  await p.locator('#merge_queue_box').evaluate(el => el.scrollIntoView({block: 'center'}));
});

feature('PR queue entry', repo + '/pulls/2', async p => {
  const footer = p.locator('.merge-box-footer');
  await footer.getByRole('button', {name: 'Merge when ready'}).click({trial: true});
  await footer.locator('a[href$="/queue/main"]').click({trial: true});
  await footer.evaluate(el => el.scrollIntoView({block: 'center'}));
});

feature('Latest release option', repo + '/releases/new', async p => {
  await p.locator('input[name="make_latest"]').click({trial: true});
});

feature('Issue and pull request creation permissions', repo + '/settings', async p => {
  for (const name of ['issues_creation_restriction', 'pulls_creation_restriction']) {
    await p.locator(`.dropdown:has(select[name="${name}"])`).click({trial: true});
  }
  await expect(p.locator('[name="enable_immutable_releases"]')).toBeChecked();
});

feature('Deploy credentials expire', repo + '/settings/keys', async p => {
  for (const type of ['ssh', 'token']) {
    const panel = '#add-deploy-key-' + type + '-panel';
    await p.locator(`button.show-panel[data-panel="${panel}"]`).click();
    await p.locator(panel + ' select[aria-label="Expiration"]').selectOption('custom');
    await p.locator(panel + ' input[type="date"]').click({trial: true});
  }
});

feature('Filter users by authentication source', '/-/admin/users', async p => {
  const filter = p.locator('#user-list-search-form .dropdown:has(input[name="source_id"])');
  await filter.click();
  await filter.getByText('visual-provider').click({trial: true});
});

feature('SSH migration form', '/repo/migrate?service_type=1', async p => {
  await p.locator('input[name="clone_addr"]').fill('git@example.invalid:owner/repository.git');
  await expect(p.locator('.ssh-key-field')).toBeVisible();
  await expect(p.locator('input[name="repo_name"]')).toHaveValue('repository');
});

test('Contribution history year navigation', async ({page}) => {
  // Available years start at account creation on the server, independent of the screenshot clock.
  await open(page, state.candidate.url + '/visual-owner?tab=activity', new Date());
  const years = page.locator('#heatmap-year-nav');
  const year = years.locator('a:not([href$="year=0"])').first();
  await year.click();
  await expect(year).toHaveClass(/active/);
  await expect(page.locator('.heatmap-svg')).toBeVisible();
  await years.locator('a[href$="year=0"]').click();
  await fits(page);
});

test('Migrate from the navigation menu', async ({page}) => {
  await open(page, state.candidate.url + repo);
  if (page.viewportSize().width < 768) {
    const actions = page.locator('.gh-app-header-end');
    const centers = await actions.locator('> .item:visible').evaluateAll(items => items.map(item => {
      const rect = item.getBoundingClientRect();
      return rect.y + rect.height / 2;
    }));
    expect(centers.length).toBeGreaterThanOrEqual(3);
    expect(Math.max(...centers) - Math.min(...centers), 'Mobile header actions share a row').toBeLessThan(2);
    await page.locator('.gh-app-header-menu summary').click();
  } else {
    await page.locator('.gh-app-header-create').click();
  }
  await page.locator('#navbar a[href="/repo/migrate"]:visible').click();
  await page.locator('.migrate-entry').filter({hasText: 'Bitbucket'}).click();
  await page.getByRole('link', {name: 'Data Center / Server'}).click();
  await expect(page.locator('input[name="clone_addr"]')).toBeVisible();
  await fits(page);
});

test('Wiki directory creation dialog', async ({page}) => {
  await open(page, state.candidate.url + repo + '/wiki/?action=_pages');
  await page.locator('button[data-modal="#wiki-new-directory-modal"]').click();
  const dialog = page.locator('#wiki-new-directory-modal');
  await dialog.locator('input[name="name"]').fill('Guides');
  await dialog.locator('button[type="submit"]').click({trial: true});
  await fits(page);
});

feature('Rename security key', '/user/settings/security', async p => {
  await p.locator('[data-modal="#rename-webauthn-nickname"]').click();
  const dialog = p.locator('#rename-webauthn-nickname');
  await expect(dialog.locator('input[name="name"]')).toHaveValue('Test device');
  await dialog.locator('button[type="submit"]').click({trial: true});
});

feature('Terraform module inputs and outputs', '/visual-owner/-/packages/terraform-module/theme%2Fvisual/1.0.0', async (p, native) => {
  const tables = p.locator('.packages-content-left table.ui.table');
  await expect(tables).toHaveCount(2);
  if (!native) for (const table of await tables.all()) {
    await expect(table.locator('th').first()).toHaveCSS('display', 'table-cell');
    await expect(table.locator('td').first()).toHaveCSS('display', 'table-cell');
  }
  const submodule = p.locator('a[href$="/modules/color"]');
  await submodule.click({trial: true});
  // Installation snippets contain the instance's random port. Normalize only that literal.
  await p.locator('.packages-content-left code').evaluateAll(nodes => {
    for (const node of nodes) {
      const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) walker.currentNode.data = walker.currentNode.data.replaceAll(location.host, 'localhost:3000');
    }
  });
  await tables.first().evaluate(el => el.scrollIntoView({block: 'center'}));
});
