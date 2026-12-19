'use strict';
// 保存（docs/api.md 8節・企画書7節）のテスト。

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine } = require('../helpers/engine.js');
const { playToEnd, findSeed, plain } = require('../helpers/play.js');

const Dopa = loadEngine();
const config = Dopa.config;
const S = Dopa.save;

test('終わっていない大会は名鑑に入らない', () => {
  const s = Dopa.engine.create({ seed: 1 });
  assert.equal(S.toRecord(s), null);
  const r = S.add(S.empty(), s);
  assert.equal(r.record, null);
  assert.equal(r.profile.played, 0);
});

test('名鑑の1組：コンビ名・型・モード・到達ラウンド・点数・優勝したか', () => {
  const { state } = playToEnd(Dopa, { seed: 2, mode: 'easy' });
  const rec = S.toRecord(state);
  for (const k of ['name', 'combo', 'mode', 'reached', 'reachedLabel', 'won', 'score', 'scoreKind']) assert.ok(k in rec, k);
  assert.equal(rec.name, state.combo.name);
  assert.equal(rec.mode, 'easy');
});

test('保存の往復：文字列にして読み戻すと同じ', () => {
  let profile = S.empty();
  for (let seed = 1; seed <= 20; seed += 1) profile = S.add(profile, playToEnd(Dopa, { seed, mode: seed % 2 ? 'easy' : 'normal' }).state).profile;
  const text = S.serialize(profile);
  const back = S.parse(text);
  assert.equal(back.broken, false);
  assert.deepEqual(plain(back.profile), plain(profile));
  assert.equal(profile.played, 20);
  assert.equal(profile.records.length, 20);
  assert.equal(profile.records[0].no, 20, '新しい順');
});

test('名鑑は30組まで。超えたら古い順に消す', () => {
  let profile = S.empty();
  for (let seed = 1; seed <= 40; seed += 1) profile = S.add(profile, playToEnd(Dopa, { seed }).state).profile;
  assert.equal(profile.records.length, config.storage.maxRecords);
  assert.equal(profile.played, 40);
  assert.equal(profile.records[0].no, 40);
  assert.equal(profile.records[profile.records.length - 1].no, 11);
  const back = S.parse(S.serialize(profile));
  assert.equal(back.profile.records.length, 30);
});

test('優勝の回数・決勝進出の回数・最高得点・解放した型が積み上がる', () => {
  const win = findSeed(Dopa, (r) => r.state.outcome.won);
  const lose = findSeed(Dopa, (r) => r.state.outcome.reached === 'r1');
  let p = S.empty();
  const a = S.add(p, lose.state);
  assert.deepEqual(plain(a.unlocked), []);
  assert.equal(a.profile.finals, 0);
  assert.equal(a.profile.best, null);
  const b = S.add(a.profile, win.state);
  assert.deepEqual(plain(b.unlocked), ['konto', 'double']);
  assert.equal(b.profile.wins, 1);
  assert.equal(b.profile.finals, 1);
  assert.equal(b.profile.best, win.state.final.total);
  assert.deepEqual(plain(b.profile.unlocked), ['shabekuri', 'konto', 'double']);
  // 渡した profile は書き換えない
  assert.equal(a.profile.wins, 0);
  const c = S.add(b.profile, win.state);
  assert.deepEqual(plain(c.unlocked), []);
  assert.equal(c.profile.wins, 2);
});

test('壊れた文字列は例外を投げず broken で知らせ、空の profile を返す', () => {
  for (const text of ['{', 'null', '[]', '"x"', '{"format":99,"profile":{"records":[]}}', '{"format":1}', '{"format":1,"profile":{"records":3}}']) {
    const r = S.parse(text);
    assert.equal(r.broken, true, text);
    assert.deepEqual(plain(r.profile), plain(S.empty()));
  }
  const ok = S.parse(null);
  assert.equal(ok.broken, false);
  assert.deepEqual(plain(ok.profile), plain(S.empty()));
});

test('壊れた1組は落として、残りを読む。知らない型は解放に入れない', () => {
  const profile = S.add(S.empty(), playToEnd(Dopa, { seed: 3 }).state).profile;
  const data = JSON.parse(S.serialize(profile));
  data.profile.records.push({ name: 1 });
  data.profile.unlocked.push('zzz');
  data.profile.wins = -5;
  const r = S.parse(JSON.stringify(data));
  assert.equal(r.broken, true);
  assert.equal(r.profile.records.length, 1);
  assert.deepEqual(plain(r.profile.unlocked), plain(profile.unlocked));
  assert.ok(!r.profile.unlocked.includes('zzz'));
  assert.equal(r.profile.wins, 0);
});
