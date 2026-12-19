'use strict';
// コンビ名の語（企画書3節・8節）：上の語＋下の語の100通りすべてを、禁止語の検査（tools/check-words.mjs）に通す。

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { loadConfig, ROOT } = require('../helpers/engine.js');

const config = loadConfig();

test('コンビ名の100通りが、どれも禁止語に当たらない', async () => {
  const { FORBIDDEN } = await import(pathToFileURL(path.join(ROOT, 'tools', 'check-words.mjs')).href);
  const patterns = [];
  for (const g of FORBIDDEN) for (const w of g.words) patterns.push({ group: g.group, re: new RegExp(w.pattern, 'i') });
  const hits = [];
  let count = 0;
  for (const up of config.names.upper) {
    for (const lo of config.names.lower) {
      const name = (up + lo).normalize('NFKC');
      count += 1;
      for (const p of patterns) if (p.re.test(name)) hits.push(name + '（' + p.group + '）');
    }
  }
  assert.equal(count, 100);
  assert.deepEqual(hits, []);
});

test('大会名は架空の「笑い納め杯」で、紛らわしい形ではない（企画書8節）', () => {
  assert.equal(config.tournament, '笑い納め杯');
  assert.ok(!/[A-Za-zＡ-Ｚａ-ｚ]-?1|グランプリ|漫才大賞/.test(config.tournament));
});

test('コンビ名は8文字以内（幅320でも崩さない。企画書 V10）', () => {
  for (const up of config.names.upper) for (const lo of config.names.lower) assert.ok(Array.from(up + lo).length <= 8, up + lo);
});
