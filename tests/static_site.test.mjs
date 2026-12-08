import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile, stat} from 'node:fs/promises';
import path from 'node:path';
import {assets, root} from '../build.mjs';

test('standalone launchers, documentation and Pages workflow are present', async () => {
  for (const file of ['README.md', 'start.cmd', 'start.ps1', 'serve.py', 'package.json',
    'tests/README.md', '.github/README.md', '.github/workflows/README.md', '.github/workflows/pages.yml']) {
    assert.ok((await stat(path.join(root, file))).isFile(), file);
  }
});

test('publish list contains only runtime assets and third-party license', async () => {
  assert.equal(new Set(assets).size, assets.length);
  for (const name of assets) {
    assert.ok(!name.includes('..') && !name.startsWith('/'));
    assert.ok((await stat(path.join(root, name))).isFile(), name);
    assert.ok(!/dogolab-fw|ota-key|\.log$/.test(name), name);
  }
  assert.ok(assets.includes('vendor/LICENSE-esptool-js'));
});

test('resources resolve within any GitHub Pages repository subpath', async () => {
  for (const file of assets.filter(name => /\.(html|mjs)$/.test(name))) {
    const text = await readFile(path.join(root, file), 'utf8');
    const references = [...text.matchAll(/(?:src|href)=["']([^"']+)["']/g),
      ...text.matchAll(/(?:from\s*|import\s*\()["']([^"']+)["']/g)];
    for (const [, reference] of references) {
      if (/^(?:https?:|#|data:)/.test(reference)) continue;
      const url = new URL(reference, `https://example.github.io/custom-repository/${file}`);
      assert.ok(url.pathname.startsWith('/custom-repository/'), `${file}: ${reference}`);
      const resource = url.pathname.slice('/custom-repository/'.length) || 'index.html';
      assert.ok(assets.includes(resource), `${file}: missing ${resource}`);
    }
  }
});
