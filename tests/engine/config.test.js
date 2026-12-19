'use strict';
// config.js の形のテスト。数値はすべて config に置く（CLAUDE.md）。ここでは形と整合だけを見る。

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadConfig } = require('../helpers/engine.js');

const config = loadConfig();

function sumProb(list) {
  return list.reduce((a, t) => a + t.prob, 0);
}

test('伸びのリール・出来のリール・札の確率の合計は1', () => {
  for (const [name, list] of [
    ['伸び', config.growthReel.tiers],
    ['出来', config.performReel.tiers],
    ['札', config.cards.list],
  ]) {
    const sum = sumProb(list);
    assert.ok(Math.abs(sum - 1) < 1e-9, `${name} の合計 ${sum}`);
  }
});

test('伸びのリールは伸びの小さい順、出来のリールは足し引きの小さい順。接待の境目の役がある', () => {
  let last = -1;
  for (const t of config.growthReel.tiers) {
    assert.ok(t.growth[0] <= t.growth[1], t.key);
    assert.ok(t.growth[0] >= last, `${t.key} が前の役より小さい`);
    last = t.growth[0];
  }
  for (let i = 1; i < config.performReel.tiers.length; i += 1) assert.ok(config.performReel.tiers[i].delta > config.performReel.tiers[i - 1].delta);
  assert.ok(config.growthReel.tiers.some((t) => t.key === config.growthReel.boostFrom));
  assert.ok(config.performReel.tiers.some((t) => t.key === config.performReel.boostFrom));
});

test('ランクは S から G まで、min の大きい順（企画書4節）', () => {
  assert.deepEqual(config.ranks.map((r) => r.rank), ['S', 'A', 'B', 'C', 'D', 'E', 'F', 'G']);
  assert.deepEqual(config.ranks.map((r) => r.min), [80, 70, 60, 50, 40, 30, 20, 0]);
});

test('能力はネタ・しゃべり・華の3つ（企画書4節）', () => {
  assert.deepEqual(config.abilityKeys, ['neta', 'talk', 'hana']);
  assert.deepEqual(config.abilities.map((a) => a.label), ['ネタ', 'しゃべり', '華']);
});

test('型は3つ。はじめから使えるのはしゃべくりだけ（企画書3節）', () => {
  assert.deepEqual(config.comboTypes.map((t) => t.label), ['しゃべくり', 'コント漫才', 'ダブルボケ']);
  assert.deepEqual(config.comboTypes.map((t) => t.unlock), ['always', 'final', 'win']);
  for (const t of config.comboTypes) assert.deepEqual(Object.keys(t.start).sort(), config.abilityKeys.slice().sort());
});

test('審査員は7人、肩書きは企画書のとおり、はじめに見えるのは3人', () => {
  assert.deepEqual(config.judges.list.map((j) => j.title), ['重鎮', '理論派', '辛口', '人情派', '新しもの好き', '大御所', '職人肌']);
  assert.equal(config.judges.visibleAtStart, 3);
  assert.equal(config.judges.revealPerPass, 1);
});

test('コンビ名の語は上10・下10で、重ならない', () => {
  assert.equal(config.names.upper.length, 10);
  assert.equal(config.names.lower.length, 10);
  assert.equal(new Set(config.names.upper).size, 10);
  assert.equal(new Set(config.names.lower).size, 10);
});

test('ラウンドは1回戦・準々決勝・準決勝・敗者復活戦・決勝・最終決戦。予選のボーダーは上がっていく', () => {
  assert.deepEqual(config.rounds.map((r) => r.label), ['1回戦', '準々決勝', '準決勝', '敗者復活戦', '決勝', '最終決戦']);
  const borders = config.rounds.filter((r) => r.kind === 'prelim').map((r) => r.border);
  for (let i = 1; i < borders.length; i += 1) assert.ok(borders[i] > borders[i - 1]);
  for (const r of config.rounds) {
    if (r.onPass) assert.ok(config.rounds.some((x) => x.key === r.onPass), r.key);
    if (r.onMiss) assert.ok(config.rounds.some((x) => x.key === r.onMiss), r.key);
  }
  assert.equal(config.final.entries, 10);
  assert.equal(config.final.advance, 3);
  assert.equal(config.vote.finalists, 3);
});

test('モードの最初は通常、2つ目は接待', () => {
  assert.deepEqual(config.modes.map((m) => m.label), ['通常', '接待']);
  assert.equal(config.modes[0].boost, 1);
  assert.ok(config.modes[1].boost > 1);
});

test('保存のキーと名鑑の上限（企画書7節）', () => {
  assert.equal(config.storage.key, 'dopamanzai.v1');
  assert.equal(config.storage.maxRecords, 30);
});

test('結果の文面のひな形に URL とハッシュタグがない（企画書8節）', () => {
  for (const [k, v] of Object.entries(config.text)) {
    const s = Array.isArray(v) ? v.join('') : v;
    assert.ok(!/https?:|#/.test(s), k);
  }
});
