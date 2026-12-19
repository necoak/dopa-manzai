'use strict';
// 名前と文の権利（企画書13節）：コンビ名の全通りと、config の文（審査員・持ち味・芸風・方針など）を、
// 禁止語の検査（tools/check-words.mjs）に通す。

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { loadConfig, ROOT } = require('../helpers/engine.js');

const config = loadConfig();

async function patterns() {
  const { FORBIDDEN } = await import(pathToFileURL(path.join(ROOT, 'tools', 'check-words.mjs')).href);
  const out = [];
  for (const g of FORBIDDEN) for (const w of g.words) out.push({ group: g.group, re: new RegExp(w.pattern, 'iu') });
  return out;
}

function hitsOf(list, texts) {
  const hits = [];
  for (const t of texts) {
    const s = String(t).normalize('NFKC');
    for (const p of list) if (p.re.test(s)) hits.push(t + '（' + p.group + '）');
  }
  return hits;
}

test('コンビ名の全通り（上の語×下の語）が、どれも禁止語に当たらない', async () => {
  const names = [];
  for (const up of config.names.upper) for (const lo of config.names.lower) names.push(up + lo);
  assert.equal(names.length, config.names.upper.length * config.names.lower.length);
  assert.deepEqual(hitsOf(await patterns(), names), []);
});

test('config の文字列（審査員・持ち味・芸風・方針・ゲージ・画面に渡す文）が、どれも禁止語に当たらない', async () => {
  const texts = [];
  (function walk(v) {
    if (typeof v === 'string') texts.push(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  })(config);
  assert.ok(texts.length > 100);
  assert.deepEqual(hitsOf(await patterns(), texts), []);
});

test('大会名は架空の「笑い納め杯」で、紛らわしい形ではない（企画書13節）', () => {
  assert.equal(config.tournament, '笑い納め杯');
  assert.ok(!/[A-Za-zＡ-Ｚａ-ｚ]-?1|グランプリ|漫才大賞/.test(config.tournament));
});

test('コンビ名は8文字以内（幅320でも崩さない。企画書 V10）', () => {
  for (const up of config.names.upper) for (const lo of config.names.lower) assert.ok(Array.from(up + lo).length <= 8, up + lo);
});

test('コンビ名の語は重ならない', () => {
  assert.equal(new Set(config.names.upper).size, config.names.upper.length);
  assert.equal(new Set(config.names.lower).size, config.names.lower.length);
});
