import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {launchBrowser} from '../shoot/lib/browser.mjs';

const root = path.resolve(import.meta.dirname, '../../dist/preview');
const base = process.argv[2] || 'https://preview.test/gitea-theme-github/';
const errors = [];
const browser = await launchBrowser();
try {
  const page = await browser.newPage({locale: 'en-US', viewport: {width: 1440, height: 960}});
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => { if (response.status() >= 400) errors.push(response.url()); });
  const requests = new Set();
  page.on('request', request => { if (request.resourceType() === 'image') requests.add(request.url()); });
  if (!process.argv[2]) {
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (!url.href.startsWith(base)) return route.abort();
      const file = url.pathname.slice(new URL(base).pathname.length) || 'index.html';
      const target = path.join(root, file);
      if (!target.startsWith(root + path.sep) || !fs.existsSync(target)) return route.fulfill({status: 404});
      return route.fulfill({path: target});
    });
  }
  async function check(width, count = 2) {
    await page.waitForFunction(({width, count}) => {
      const images = [...document.querySelectorAll('#images img')];
      return images.length === count && images.every(img => img.complete && img.naturalWidth === width);
    }, {width, count}, {timeout: 15000});
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), page.viewportSize().width);
  }
  async function shot(name) {
    if (process.env.PREVIEW_SHOTS) await page.screenshot({path: path.join(process.env.PREVIEW_SHOTS, name + '.png')});
  }
  await page.goto(base);
  await check(1440);
  assert.equal(requests.size, 2, 'Only the selected screenshot pair should load');
  await shot('desktop');
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await shot('bottom');
  await page.evaluate(() => window.scrollTo(0, 0));
  const split = page.locator('#split');
  const box = await split.boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + 60;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - box.width / 4, y, {steps: 8});
  await page.mouse.up();
  const position = Number(await split.inputValue());
  assert(position > 20 && position < 30);
  await split.press('ArrowRight');
  assert.equal(Number(await split.inputValue()), position + 1);
  await page.click('[data-value="dark"]');
  await page.click('[data-value="mobile"]');
  await check(390);
  await page.click('#expand');
  assert(await page.locator('dialog[open] #viewer').isVisible());
  await page.keyboard.press('Escape');
  await page.waitForSelector('#home #viewer');
  await page.fill('#search', 'split diff menu');
  await page.press('#search', 'Enter');
  await check(390);
  assert.equal(new URL(page.url()).searchParams.get('scene'), 'split');
  await shot('dark');
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.click('#share');
  await page.waitForFunction(async () => (await navigator.clipboard.readText()) === location.href);
  await page.reload();
  await check(390);
  assert.equal(Number(await split.inputValue()), position + 1);
  assert(await page.locator('#images .native').getAttribute('src').then(src => src.includes('/split/dark-390-')));
  await page.click('[data-value="native"]');
  await check(390, 1);
  await page.click('[data-value="github"]');
  await check(390, 1);
  for (const version of await page.locator('#version option').evaluateAll(options => options.map(option => option.value))) {
    await page.selectOption('#version', version);
    await check(390, 1);
    assert((await page.locator('#images img').getAttribute('src')).includes('/' + version + '/split/'));
  }
  await page.setViewportSize({width: 390, height: 844});
  await page.goto(base + '?lang=zh');
  await check(390);
  await shot('mobile');
  await page.selectOption('#scene', 'issue-conversation');
  await check(390);
  assert.equal(await page.textContent('h1'), '议题讨论');
  await page.click('[data-value="dark"]');
  await check(390);
  await shot('mobile-dark');
  await page.setViewportSize({width: 320, height: 740});
  await check(390);
  assert.deepEqual(errors, []);
  console.log('Preview OK: lazy loading, slider, share links, themes, versions and responsive layout.');
} finally {
  await browser.close();
}
