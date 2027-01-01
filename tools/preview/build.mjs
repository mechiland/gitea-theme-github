import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import octicons from '@primer/octicons';
import {ROOT} from '../../build/folders.mjs';
import {GITEA_VERSIONS, GITEA_SERIES} from '../../build/gitea-versions.mjs';
import {groups} from './scenes.mjs';

const input = path.join(ROOT, 'shots/preview');
const output = path.join(ROOT, 'dist/preview');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json')));
const commit = execFileSync('git', ['rev-parse', 'HEAD'], {cwd: ROOT, encoding: 'utf8'}).trim();
const requested = process.argv.slice(2);
const versions = GITEA_VERSIONS.filter(version => requested.length ? requested.includes(version) : fs.existsSync(path.join(input, version))).reverse();
assert(requested.every(v => versions.includes(v)), 'Unknown Gitea version');
for (const series of requested.length ? [] : GITEA_SERIES) {
  assert(versions.some(v => v.startsWith(series + '.')), 'Missing captures for Gitea ' + series);
}
const manifest = {
  version: pkg.version, commit, versions,
  groups: groups.map(([icon, en, zh, scenes]) => ({
    icon, label: [en, zh],
    scenes: scenes.map(([id, title, translation, , since]) => ({id, label: [title, translation], since})),
  })),
};

fs.rmSync(output, {recursive: true, force: true});
fs.mkdirSync(output, {recursive: true});
const ids = new Set();
let pairs = 0;
for (const [, , , scenes] of groups) {
  for (const [id, , , key, since] of scenes) {
    assert(/^[a-z0-9-]+$/.test(id) && !ids.has(id), 'Invalid or duplicate scene ' + id);
    ids.add(id);
    for (const version of versions) {
      if (since && parseInt(version) < since) continue;
      const directory = path.join(output, 'screens', version, id);
      fs.mkdirSync(directory, {recursive: true});
      for (const project of ['light-1440', 'dark-1440', 'light-390', 'dark-390']) {
        const width = Number(project.split('-')[1]);
        const [native, github] = ['native', 'github'].map(side => {
          const source = path.join(input, version, project, (key || id) + '-' + side + '.png');
          const png = fs.readFileSync(source);
          assert(png.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' &&
            png.readUInt32BE(16) === width && png.readUInt32BE(20) === (width === 390 ? 844 : 1000),
          'Invalid screenshot or viewport ' + source);
          fs.writeFileSync(path.join(directory, project + '-' + side + '.png'), png);
          return png;
        });
        assert(!native.equals(github), 'Identical native and themed captures at ' + directory + '/' + project);
        pairs++;
      }
    }
  }
}
const source = path.join(import.meta.dirname, 'site');
const html = fs.readFileSync(path.join(source, 'index.html'), 'utf8');
const symbols = new Set([...groups.map(([icon]) => icon), ...Array.from(html.matchAll(/#i-([a-z0-9-]+)/g), m => m[1])]);
const sprite = [...symbols].map(name => {
  const svg = octicons[name].toSVG();
  return svg.replace(/^<svg[^>]+viewBox="([^"]+)"[^>]*>/, '<symbol id="i-' + name + '" viewBox="$1">').replace('</svg>', '</symbol>');
}).join('');
fs.writeFileSync(path.join(output, 'index.html'), html.replace('<!-- icons -->', sprite).replaceAll('BUILD_ID', commit.slice(0, 12)));
fs.writeFileSync(path.join(output, 'manifest.json'), JSON.stringify(manifest));
for (const name of ['app.js', 'style.css']) fs.copyFileSync(path.join(source, name), path.join(output, name));
fs.writeFileSync(path.join(output, 'notice.txt'), ['NOTICE', 'LICENSE'].map(name => fs.readFileSync(path.join(ROOT, name), 'utf8')).join('\n'));
console.log('Built dist/preview with ' + pairs + ' screenshot pairs across Gitea ' + versions.join(', '));
