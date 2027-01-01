import {test} from 'node:test';
import assert from 'node:assert/strict';
import {firstDifference, linksOf, localeKeysOf, nativeMarkup} from '../../tools/compat/markup.mjs';

const differs = (a, b) => firstDifference(nativeMarkup(a), nativeMarkup(b)) !== null;

test('two requests of the same page count as equal', () => {
  assert.equal(differs('<p nonce="a">\n  <b>x</b></p><!-- 1 -->', '<p nonce="b"><b>x</b></p>'), false);
  assert.equal(differs('<i data-x="{&#34;a&#34;:1,&#34;b&#34;:2}">', '<i data-x="{&#34;b&#34;:2,&#34;a&#34;:1}">'), false);
});

test('changed, added and missing markup counts as different', () => {
  assert.equal(differs('<a class="item">x</a>', '<a class="item active">x</a>'), true);
  assert.equal(differs('<p>x</p>', '<p>x</p><p>y</p>'), true);
  assert.equal(differs('<i data-x="{&#34;a&#34;:1}">', '<i data-x="{&#34;a&#34;:2}">'), true);
});

test('links are the targets of anchors and forms only', () => {
  const html = '<a data-href="/no" href="/a?b=1&amp;c=2">x</a><a href="#">y</a><form data-action="/no" action="/f"></form><link href="/no">';
  assert.deepEqual([...linksOf(html)], ['/a?b=1&c=2', '/f']);
});

test('an untranslated key is found in text and labels', () => {
  assert.deepEqual([...localeKeysOf('<p>repo.wiki.pages</p><i title="repo.blame"></i><b>plain text</b>')], ['repo.wiki.pages', 'repo.blame']);
});
