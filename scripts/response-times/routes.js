'use strict';

/*
 * Every page of the site: VuePress builds one page per .md and .vue file below src/, readme and index (in any case) as the
 * page of their directory, every other file as `<name>.html`. The 404.html VuePress adds is the answer for a path
 * without a page, so it has no row.
 */

const fs = require('node:fs');
const path = require('node:path');

function listEndpoints(root) {
  const source = path.join(root, 'src');

  const pagesOf = (directory) =>
    fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) return entry.name === '.vuepress' ? [] : pagesOf(file);
      if (!/\.(?:md|vue)$/.test(entry.name)) return [];
      const page = `/${path.relative(source, file).split(path.sep).join('/')}`;
      return [page.replace(/\/(?:readme|index)\.(?:md|vue)$/i, '/').replace(/\.(?:md|vue)$/, '.html')];
    });
  return pagesOf(source);
}

module.exports = { listEndpoints };
