'use strict';

/*
 * Every page of the site: VuePress builds one page per Markdown file below src/, readme.md and index.md (in any case) as
 * the page of their directory, every other file as `<name>.html`.
 */

const fs = require('node:fs');
const path = require('node:path');

function listEndpoints(root) {
  const source = path.join(root, 'src');

  const pagesOf = (directory) =>
    fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) return entry.name === '.vuepress' ? [] : pagesOf(file);
      if (!entry.name.endsWith('.md')) return [];
      const page = `/${path.relative(source, file).split(path.sep).join('/')}`;
      return [page.replace(/\/(?:readme|index)\.md$/i, '/').replace(/\.md$/, '.html')];
    });
  return pagesOf(source);
}

module.exports = { listEndpoints };
