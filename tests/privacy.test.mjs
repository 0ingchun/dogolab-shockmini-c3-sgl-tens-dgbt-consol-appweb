import test from 'node:test';
import assert from 'node:assert/strict';
import {readdir, readFile} from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {root} from '../build.mjs';

async function sources(folder = root) {
  const files = [];
  for (const item of await readdir(folder, {withFileTypes: true})) {
    if (['.git', 'dist', 'vendor', 'node_modules', '__pycache__'].includes(item.name)) continue;
    const file = path.join(folder, item.name);
    if (item.isDirectory()) files.push(...await sources(file));
    else if (item.isFile()) files.push(file);
  }
  return files;
}

test('source contains no machine paths, credential tokens or real device addresses', async () => {
  const patterns = [/\b[A-Z]:[\\/]Users[\\/]/i, /\/home\/[^/\s]+\//,
    /github[_]pat_[A-Za-z0-9_]{20,}/, /gh[pousr]_[A-Za-z0-9]{20,}/,
    /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/];
  for (const file of await sources()) {
    const text = await readFile(file, 'utf8');
    for (const pattern of patterns) assert.ok(!pattern.test(text), `Sensitive marker in ${path.relative(root,file)}`);
    for (const [mac] of text.matchAll(/\b(?:[a-f0-9]{2}:){5}[a-f0-9]{2}\b/gi)) {
      assert.equal(mac.toUpperCase(), 'AA:BB:CC:DD:EE:FF', `Non-placeholder address in ${path.relative(root,file)}`);
    }
  }
});

test('vendored upstream bundle remains unmodified', async () => {
  const bytes = await readFile(path.join(root, 'vendor/esptool-js-0.7.1.js'));
  assert.equal(createHash('sha256').update(bytes).digest('hex'), 'd6a4b0b7c9b747a7370cfa976164a962f56332d5faa7c3b45cdb95a2a8b1d456');
});
