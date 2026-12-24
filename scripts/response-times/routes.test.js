'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { listEndpoints } = require('./routes');
const { ROOT } = require('./update');

test('gives every .md and .vue file its page and leaves out the files of VuePress and the assets', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'response-times-'));
  try {
    for (const file of [
      'index.md',
      'en/README.md',
      'de/readme.md',
      'en/faq.md',
      'en/price-index.md',
      'en/map.vue',
      'en/logo.svg',
      '.vuepress/notes.md',
    ]) {
      fs.mkdirSync(path.dirname(path.join(root, 'src', file)), {
        recursive: true,
      });
      fs.writeFileSync(path.join(root, 'src', file), '');
    }
    assert.deepEqual(listEndpoints(root).sort(), [
      '/',
      '/de/',
      '/en/',
      '/en/faq.html',
      '/en/map.html',
      '/en/price-index.html',
    ]);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('finds the pages of the site', () => {
  const pages = listEndpoints(ROOT);
  for (const page of ['/', '/en/', '/de/imprint.html']) assert.ok(pages.includes(page), page);
});
