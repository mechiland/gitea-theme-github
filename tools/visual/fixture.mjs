import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import {randomBytes} from 'node:crypto';
import {execFileSync, spawnSync} from 'node:child_process';

export const OWNER = 'visual-owner';
export const PASSWORD = 'visual-fixture-password-2026'; // Disposable, loopback-only test instances.
export const REPO = `/${OWNER}/theme-playground`;
export const ISSUE_FORM_PATH = '.gitea/ISSUE_TEMPLATE/feedback.yaml';
const DATE = '2026-01-01T00:00:00Z';
const identity = {name: 'Visual Owner', email: 'owner@example.invalid'};
const commit = {author: identity, committer: identity, dates: {author: DATE, committer: DATE}};
const docker = (...args) => execFileSync('docker', args, {encoding: 'utf8'}).trim();
const issueForm = `name: Feature request
about: Describe a change you would like to see.
title: '[Request] '
body:
  - type: markdown
    attributes:
      value: Tell us what you would like to change.
  - type: dropdown
    id: priority
    attributes:
      label: Priority
      description: Choose the relative priority.
      options:
        - Normal
        - Urgent
  - type: textarea
    id: context
    attributes:
      label: Background
      description: Describe what happens today.
      placeholder: A short example helps.
    validations:
      required: true
  - type: textarea
    id: outcome
    attributes:
      label: Goal
      placeholder: Describe the result you want.
`;

async function freePort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

export async function startGitea({version, label, packageDir, directory, servers}) {
  const gitea29 = version.startsWith('29.');
  const data = path.join(directory, label, 'data');
  const custom = path.join(data, 'gitea');
  fs.mkdirSync(path.join(custom, 'conf'), {recursive: true});
  // The package replaces SVGs for every theme. A stock comparison must have no custom assets.
  if (packageDir) {
    for (const folder of ['public', 'templates']) fs.cpSync(path.join(packageDir, folder), path.join(custom, folder), {recursive: true});
  }
  // Chromium accepts localhost as a WebAuthn relying party for the virtual security key.
  const url = `http://${gitea29 ? 'localhost' : '127.0.0.1'}:${await freePort()}`;
  fs.writeFileSync(path.join(custom, 'conf/app.ini'), `APP_NAME = Theme visual tests
RUN_MODE = prod
[database]
DB_TYPE = sqlite3
PATH = /data/gitea/gitea.db
[repository]
ROOT = /data/git/repositories
DEFAULT_BRANCH = main
[server]
APP_DATA_PATH = /data/gitea
ROOT_URL = ${url}/
DISABLE_SSH = ${!gitea29}
OFFLINE_MODE = true
[security]
INSTALL_LOCK = true
SECRET_KEY = ${randomBytes(32).toString('hex')}
[service]
DISABLE_REGISTRATION = true
[mailer]
ENABLED = false
[cron]
ENABLED = false
[actions]
ENABLED = ${gitea29}
[ui]
THEMES = ${packageDir ? 'gitea-auto,github-auto,github-light,github-dark' : 'gitea-auto,gitea-light,gitea-dark'}
DEFAULT_THEME = ${packageDir ? 'github-auto' : 'gitea-auto'}
[other]
SHOW_FOOTER_TEMPLATE_LOAD_TIME = false
[log]
MODE = console
LEVEL = Warn
`);
  const name = `theme-visual-${label}-${randomBytes(5).toString('hex')}`;
  console.log(`Starting Gitea ${version} (${label}) at ${url}`);
  docker('run', '-d', '--name', name, '--label', 'purpose=gitea-theme-visual-ci',
    '-e', `USER_UID=${process.getuid?.() || 1000}`, '-e', 'USER_GID=1000',
    '-p', `127.0.0.1:${new URL(url).port}:3000`,
    '--mount', `type=bind,src=${data},dst=/data`, `docker.gitea.com/gitea:${version}`);
  const server = {name, url, data, label, gitea29};
  servers.push(server); // Cleanup also runs when readiness or seeding fails.
  let ready = false;
  for (let attempt = 0; attempt < 120; attempt++) {
    try {
      const response = await fetch(`${url}/api/v1/version`, {signal: AbortSignal.timeout(2000)});
      if (response.ok && (await response.json()).version === version) { ready = true; break; }
    } catch { /* Gitea is initializing its own disposable database. */ }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  if (!ready) throw new Error(`Gitea ${version} (${label}) did not become ready`);
  docker('exec', '--user', 'git', name, 'gitea', 'admin', 'user', 'create',
    '--config', '/data/gitea/conf/app.ini', '--username', OWNER, '--password', PASSWORD,
    '--email', identity.email, '--admin', '--must-change-password=false');
  if (gitea29) {
    // The source filter is conditional. No OAuth sign-in or external provider request is made.
    docker('exec', '--user', 'git', name, 'gitea', 'admin', 'auth', 'add-oauth',
      '--config', '/data/gitea/conf/app.ini', '--name', 'visual-provider', '--provider', 'github',
      '--key', 'fixture', '--secret', 'fixture');
  }
  await seed(server);
  return server;
}

async function seed({url, name, data, gitea29}) {
  const flush = () => docker('exec', '--user', 'git', name, 'gitea', 'manager', 'flush-queues', '--config', '/data/gitea/conf/app.ini', '--timeout', '10s');
  async function api(method, route, body, user = OWNER) {
    const headers = {authorization: `Basic ${Buffer.from(`${user}:${PASSWORD}`).toString('base64')}`};
    if (!(body instanceof FormData)) headers['content-type'] = 'application/json';
    const response = await fetch(`${url}/api/v1${route}`, {
      method, headers,
      body: body instanceof FormData ? body : JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) throw new Error(`${method} ${route}: ${response.status} ${(await response.text()).slice(0, 400)}`);
    return response.status === 204 ? null : response.json();
  }
  await api('POST', '/admin/users', {username: 'visual-reviewer', full_name: 'Visual Reviewer', email: 'reviewer@example.invalid', password: PASSWORD, must_change_password: false});
  await api('POST', '/user/repos', {name: 'theme-playground', description: 'A small repository for visual regression tests.', private: false, auto_init: false, default_branch: 'main'});
  const colors = 'package colors\n\nfunc Palette() []string {\n\treturn []string{\n\t\t"default",\n\t\t"muted",\n\t}\n}\n';
  const layout = 'export const spacing = {\n  small: 4,\n  medium: 8,\n};\n';
  const readme = '# Theme playground\n\nA stable fixture for GitHub theme visual tests.\n\n## Components\n\n- Buttons, navigation and repository files\n- Issue comments and pull request reviews\n\n| Theme | Schemes |\n| --- | --- |\n| GitHub | Light and dark |\n\n> [!NOTE]\n> Review menus must remain visible outside their thread.\n';
  const repo = `/repos${REPO}`;
  const files = {'README.md': readme, 'src/colors.go': colors, 'src/layout.ts': layout, [ISSUE_FORM_PATH]: issueForm};
  if (gitea29) {
    // Eight headings enable the searchable outline. The workflow is manual only and has no runner.
    files['guide.md'] = '# Design guide\n\n## Install\n\nCopy the files.\n\n## Configure\n\n### Colors\n\nChoose light mode.\n\n### Spacing\n\n## Review\n\n## Publish\n\n## Support\n';
    files['.gitea/workflows/checks.yml'] = 'name: Theme checks\non: workflow_dispatch\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - run: echo check\n';
    files['.gitea/CODEOWNERS'] = '*.md @visual-owner\n';
  }
  await api('POST', `${repo}/contents`, {...commit, branch: 'main', message: 'Add visual fixtures', files: Object.entries(files).map(([file, content]) => ({operation: 'create', path: file, content: Buffer.from(content).toString('base64')}))});
  const label = await api('POST', `${repo}/labels`, {name: 'bug', color: 'd73a4a', description: 'Something is not working'});
  await api('POST', `${repo}/issues`, {title: 'Keep review menus fully visible', body: 'Comment menus should extend beyond the review thread.\n\n- [x] Desktop\n- [ ] Mobile\n\n```css\n.review-thread { overflow: visible; }\n```', labels: [label.id]});
  await api('POST', `${repo}/issues/1/comments`, {body: 'Please check light and dark themes, including the last menu item.'}, 'visual-reviewer');
  const edits = [['src/colors.go', colors.replace('"muted",', '"accent",\n\t\t"success",')], ['src/layout.ts', layout.replace('small: 4', 'small: 8')]];
  if (gitea29) edits.push(['guide.md', files['guide.md'].replace('light mode', 'light or dark mode')]);
  for (const [file, content] of edits) {
    const previous = await api('GET', `${repo}/contents/${file}?ref=main`);
    await api('PUT', `${repo}/contents/${file}`, {...commit, branch: file.endsWith('.go') ? 'main' : 'review-menu', ...(file.endsWith('.go') ? {new_branch: 'review-menu'} : {}), sha: previous.sha, message: `Update ${file}`, content: Buffer.from(content).toString('base64')});
  }
  // Finish push hooks before creating the PR, so a late hook cannot add an extra timeline event.
  flush();
  await api('POST', `${repo}/pulls`, {base: 'main', head: 'review-menu', title: 'Refine palette and spacing', body: 'Keep the thread actions usable in every diff view.'});
  await api('POST', `${repo}/pulls/2/reviews`, {event: 'COMMENT', body: 'A couple of small review comments.', comments: [
    {path: 'src/colors.go', new_position: 6, body: 'Could we sort these colors alphabetically?'},
    {path: 'src/layout.ts', new_position: 2, body: 'Please keep the spacing scale consistent.'},
  ]}, 'visual-reviewer');
  if (gitea29) {
    await api('POST', `${repo}/pulls/2/reviews`, {event: 'COMMENT', comments: [
      {path: 'src/colors.go', start_line: 5, start_side: 'RIGHT', line: 6, side: 'RIGHT', body: '```suggestion\n\t\t"primary",\n\t\t"secondary",\n```'},
    ]}, 'visual-reviewer');
    await api('PATCH', repo, {immutable_releases: true});
    // Upload before publishing. Gitea locks the attachments on publication.
    const release = await api('POST', `${repo}/releases`, {tag_name: 'v1.0.0', target_commitish: 'main', name: 'Theme preview', body: 'Try the new color palette.', draft: true});
    const upload = new FormData();
    upload.append('attachment', new Blob(['Theme preview']), 'theme.txt');
    await api('POST', `${repo}/releases/${release.id}/assets`, upload);
    await api('PATCH', `${repo}/releases/${release.id}`, {draft: false, make_latest: 'true'});
    await api('POST', `${repo}/wiki/new`, {title: 'Design', content_base64: Buffer.from(files['guide.md']).toString('base64'), message: 'Add design guide'});
    const project = await api('POST', `${repo}/projects`, {title: 'Design review', template_type: 'basic_kanban'});
    await api('POST', `${repo}/projects/${project.id}/workflows`, {event: 'item_added_to_project', actions: {add_label_ids: [label.id]}});
    await api('POST', '/admin/actions/runner-groups', {name: 'Theme checks'});
    await api('POST', `${repo}/branch_protections`, {rule_name: 'main', require_merge_queue: true});
    await seedModule(url, path.join(path.dirname(data), 'module'));
  }
  flush();
}

function buildModuleArchive(directory) {
  fs.mkdirSync(path.join(directory, 'modules/color'), {recursive: true});
  fs.writeFileSync(path.join(directory, 'main.tf'), 'variable "palette" {\n  type = string\n}\noutput "theme" {\n  value = var.palette\n}\n');
  fs.writeFileSync(path.join(directory, 'modules/color/main.tf'), 'variable "color" {\n  type = string\n}\n');
  return execFileSync('tar', ['-czf', '-', '-C', directory, 'main.tf', 'modules'], {
    env: {...process.env, COPYFILE_DISABLE: '1'},
  });
}

// Gitea displays the compressed byte count. Repacking with different mtimes can change it.
let moduleArchive;
async function seedModule(url, directory) {
  moduleArchive ??= buildModuleArchive(directory);
  const response = await fetch(`${url}/api/packages/-/terraform/modules/${OWNER}/theme/visual/1.0.0`, {
    method: 'PUT', headers: {authorization: `Basic ${Buffer.from(`${OWNER}:${PASSWORD}`).toString('base64')}`},
    body: moduleArchive, signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`Terraform module upload failed: ${response.status}`);
}

async function registerTestKey(page, url) {
  const session = await page.context().newCDPSession(page);
  await session.send('WebAuthn.enable');
  await session.send('WebAuthn.addVirtualAuthenticator', {options: {
    protocol: 'ctap2', transport: 'internal', hasResidentKey: true,
    hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true,
  }});
  await page.goto(url + '/user/settings/security');
  await page.fill('#nickname', 'Test device');
  await page.click('#register-webauthn');
  await page.locator('[data-modal="#rename-webauthn-nickname"]').waitFor();
}

export async function login(browser, server, directory, label) {
  const context = await browser.newContext({locale: 'en-US'});
  await context.addCookies([{name: 'lang', value: 'en-US', domain: new URL(server.url).hostname, path: '/'}]);
  try {
    const page = await context.newPage();
    await page.goto(`${server.url}/user/login`, {waitUntil: 'load'});
    await page.fill('#user_name', OWNER);
    await page.fill('#password', PASSWORD);
    await Promise.all([
      page.waitForURL((url) => !url.pathname.startsWith('/user/login')),
      page.locator('form.ui.form button.ui.primary.button').first().click(),
    ]);
    if (server.gitea29) await registerTestKey(page, server.url);
    const storageState = path.join(directory, `${label}-session.json`);
    await context.storageState({path: storageState});
    return {url: server.url, storageState};
  } finally { await context.close(); }
}

export function cleanup(servers, output) {
  for (const server of servers.reverse()) {
    try {
      const logs = spawnSync('docker', ['logs', server.name], {encoding: 'utf8'});
      fs.writeFileSync(path.join(output, `${server.label}.log`), (logs.stdout || '') + (logs.stderr || ''));
    } catch { /* Preserve the original failure. */ }
    // The image creates root-owned SSH files in /data even when Gitea uses USER_UID.
    // Restore ownership inside this disposable container before removing its bind-mounted directory.
    try {
      docker('exec', '--user', 'root', server.name, 'chown', '-R', `${process.getuid?.() ?? 1000}:${process.getgid?.() ?? 1000}`, '/data');
    } catch (error) { console.error(`Could not restore fixture ownership for ${server.name}: ${error.message}`); }
    try { docker('rm', '-f', server.name); } catch (error) { console.error(`Could not remove test container ${server.name}: ${error.message}`); }
  }
}
