'use strict';
// 版の meta（G-09。docs/api.md 10.1節。T-502）。tools/build.mjs が config.js の版を読み、
// dist の2枚の <head> に <meta name="dopa-version" content="（版）"> をちょうど1つ書き入れる。形が違えばビルドを止める。

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');

const ROOT = path.resolve(__dirname, '..', '..');
const BUILD = path.join(ROOT, 'tools', 'build.mjs');
const CONFIG = path.join(ROOT, 'src', 'engine', 'config.js');
const DIST = path.join(ROOT, 'dist', 'index.html');
const DIST_TEST = path.join(ROOT, 'dist', 'index.test.html');

// config.js を別に動かして読んだ版（ビルドの読み方とは別の道で確かめる）
function configVersion() {
  const sandbox = {};
  sandbox.globalThis = sandbox;
  vm.runInNewContext(fs.readFileSync(CONFIG, 'utf8'), sandbox);
  return sandbox.Dopa.config.version;
}

function headOf(html) {
  const m = /<head>([\s\S]*?)<\/head>/i.exec(html);
  assert.ok(m, '<head> がない');
  return m[1];
}

function metas(text) {
  return [...text.matchAll(/<meta\b[^>]*\bname="dopa-version"[^>]*>/gi)].map((m) => m[0]);
}

test('dist の2枚の <head> に dopa-version の meta がちょうど1つあり、content が config.version と一致する', () => {
  execFileSync(process.execPath, [BUILD], { cwd: ROOT, encoding: 'utf8' });
  const version = configVersion();
  assert.match(version, /^\d+\.\d+(\.\d+)?$/);
  for (const file of [DIST, DIST_TEST]) {
    const html = fs.readFileSync(file, 'utf8');
    assert.strictEqual(metas(html).length, 1, path.basename(file) + ' の dopa-version の meta が1つでない');
    const inHead = metas(headOf(html));
    assert.strictEqual(inHead.length, 1, path.basename(file) + ' の meta が <head> の中にない');
    assert.strictEqual(inHead[0], `<meta name="dopa-version" content="${version}">`);
  }
});

test('src/index.html に版を直書きしていない', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src', 'index.html'), 'utf8');
  assert.ok(!/dopa-version/.test(src), 'src/index.html に dopa-version がある');
});

test('readVersion：形の合う版は通し、形が違う・読めないときは止める', async () => {
  const { readVersion, injectVersion } = await import(pathToFileURL(BUILD).href);
  const cfg = (v) => `(function (g) { const D = (g.Dopa = g.Dopa || {}); D.config = { version: ${v} }; })(globalThis);`;
  for (const ok of ["'0.2'", "'0.2.1'", "'1.0'", "'1.0.1'", "'1.10'"]) assert.strictEqual(readVersion(cfg(ok)), eval(ok));
  for (const bad of ["'1'", "'v1.0'", "'1.0.0.1'", "'1.0 '", "'1.0-beta'", "''", '1.0', 'undefined', 'null']) {
    assert.throws(() => readVersion(cfg(bad)), /形が違います/, bad + ' で止まらない');
  }
  assert.throws(() => readVersion('throw new Error("x");'), /読めません/);
  assert.throws(() => readVersion('globalThis.Dopa = {};'), /形が違います/);
  // 差し込み：<meta charset> のすぐあとに1つ。目印がない・直書きがあるときは止める
  const html = '<head>\n<meta charset="utf-8">\n<title>t</title>\n</head>';
  assert.strictEqual(injectVersion(html, '1.0'), '<head>\n<meta charset="utf-8">\n<meta name="dopa-version" content="1.0">\n<title>t</title>\n</head>');
  assert.throws(() => injectVersion('<head></head>', '1.0'), /ちょうど1つ/);
  assert.throws(() => injectVersion(html.replace('<title>', '<meta name="dopa-version" content="0.1"><title>'), '1.0'), /直書き/);
});
