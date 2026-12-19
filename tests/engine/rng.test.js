'use strict';
// シード付き乱数のテスト。docs/api.md 1節「同じシードと同じ操作の並びなら同じ結果」。

const test = require('node:test');
const assert = require('node:assert');
const { loadEngine } = require('../helpers/engine.js');

const Dopa = loadEngine();

test('同じシードなら同じ並びが出る', () => {
  const a = Dopa.rng.create(12345);
  const b = Dopa.rng.create(12345);
  for (let i = 0; i < 200; i += 1) assert.strictEqual(a.next(), b.next());
});

test('違うシードなら違う並びになる', () => {
  const a = Dopa.rng.create(1);
  const b = Dopa.rng.create(2);
  let same = 0;
  for (let i = 0; i < 100; i += 1) if (a.next() === b.next()) same += 1;
  assert.ok(same < 5, '違うシードなのに並びがほぼ同じ');
});

test('next は 0 以上 1 未満', () => {
  const r = Dopa.rng.create(7);
  for (let i = 0; i < 5000; i += 1) {
    const v = r.next();
    assert.ok(v >= 0 && v < 1, '範囲外: ' + v);
  }
});

test('save で状態を取り出し、create で続きから回せる', () => {
  const a = Dopa.rng.create(99);
  for (let i = 0; i < 10; i += 1) a.next();
  const saved = a.save();
  assert.strictEqual(typeof saved, 'number');
  assert.ok(Number.isInteger(saved) && saved >= 0, '状態が 32bit の整数でない');
  const b = Dopa.rng.create(saved);
  for (let i = 0; i < 20; i += 1) assert.strictEqual(a.next(), b.next());
});

test('between は両端を含み、範囲の外に出ない', () => {
  const r = Dopa.rng.create(3);
  const seen = {};
  for (let i = 0; i < 4000; i += 1) {
    const v = r.between(2, 5);
    assert.ok(v >= 2 && v <= 5, '範囲外: ' + v);
    seen[v] = true;
  }
  assert.deepStrictEqual(Object.keys(seen).map(Number).sort(), [2, 3, 4, 5]);
});

test('between は max <= min でも min を返す', () => {
  const r = Dopa.rng.create(4);
  assert.strictEqual(r.between(5, 5), 5);
  assert.strictEqual(r.between(5, 3), 5);
});

test('chance(0) は必ず偽、chance(1) は必ず真', () => {
  const r = Dopa.rng.create(5);
  for (let i = 0; i < 50; i += 1) {
    assert.strictEqual(r.chance(0), false);
    assert.strictEqual(r.chance(1), true);
  }
});

test('chance の出る割合が指定した確率に近い', () => {
  const r = Dopa.rng.create(11);
  let hit = 0;
  const n = 20000;
  for (let i = 0; i < n; i += 1) if (r.chance(0.3)) hit += 1;
  const rate = hit / n;
  assert.ok(Math.abs(rate - 0.3) < 0.02, '0.3 から離れすぎ: ' + rate);
});

test('weighted は重みに比例して選ぶ', () => {
  const r = Dopa.rng.create(13);
  const list = [
    { key: 'a', rate: 0.7 },
    { key: 'b', rate: 0.2 },
    { key: 'c', rate: 0.1 },
  ];
  const count = { a: 0, b: 0, c: 0 };
  const n = 30000;
  for (let i = 0; i < n; i += 1) count[r.weighted(list).key] += 1;
  assert.ok(Math.abs(count.a / n - 0.7) < 0.02, 'a: ' + count.a / n);
  assert.ok(Math.abs(count.b / n - 0.2) < 0.02, 'b: ' + count.b / n);
  assert.ok(Math.abs(count.c / n - 0.1) < 0.02, 'c: ' + count.c / n);
});

test('weighted は重みが0のものを選ばない', () => {
  const r = Dopa.rng.create(17);
  const list = [
    { key: 'a', rate: 1 },
    { key: 'zero', rate: 0 },
  ];
  for (let i = 0; i < 500; i += 1) assert.strictEqual(r.weighted(list).key, 'a');
});

test('shuffle は元の配列を書き換えず、中身を保つ', () => {
  const r = Dopa.rng.create(19);
  const src = [1, 2, 3, 4, 5, 6, 7, 8];
  const out = r.shuffle(src);
  assert.deepStrictEqual(src, [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepStrictEqual(out.slice().sort((a, b) => a - b), src);
});

test('文字列のシードも使える', () => {
  const a = Dopa.rng.create('ドパ漫');
  const b = Dopa.rng.create('ドパ漫');
  assert.strictEqual(a.next(), b.next());
  assert.notStrictEqual(Dopa.rng.toSeed('a'), Dopa.rng.toSeed('b'));
});

// ---- 用途ごとの流れ（docs/api.md 3節。T-411）----

test('stream：同じ種・名前・番号なら同じ種、どれかが違えば違う種', () => {
  const s = Dopa.rng.stream;
  assert.strictEqual(s(1, 'gacha'), s(1, 'gacha'));
  assert.strictEqual(s('abc', 'year', 3), s('abc', 'year', 3));
  const seen = new Set([s(1, 'gacha'), s(2, 'gacha'), s(1, 'judges'), s(1, 'year', 1), s(1, 'year', 2), s(1, 'year')]);
  assert.strictEqual(seen.size, 6);
  for (const v of seen) assert.ok(Number.isInteger(v) && v >= 0 && v <= 0xffffffff);
});

test('stream：流れどうしの並びが似ていない', () => {
  const a = Dopa.rng.create(Dopa.rng.stream(5, 'gacha'));
  const b = Dopa.rng.create(Dopa.rng.stream(5, 'judges'));
  let same = 0;
  for (let i = 0; i < 100; i += 1) if (a.int(6) === b.int(6)) same += 1;
  assert.ok(same < 40, '別の流れなのに並びが似ている: ' + same);
});
