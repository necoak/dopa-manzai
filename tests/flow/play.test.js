'use strict';
// 通しプレイの自動テスト（持ち主：qa。T-102 でドパ漫用に書き直した）。
// エンジンを、出せる操作（actions）からでたらめに選んで多数回最後まで遊ばせ、
// 例外が出ないこと、能力が 0〜上限に収まること、必ず結果に着くこと、同じシードなら同じ結果になること、
// 渡した state を書き換えないこと、state が JSON にできること、保存データが壊れないことを確かめる。
// 数の整合（点数・票・出番の範囲など）は spec.test.js が企画書から確かめる。
// イベントと view の名前は docs/api.md の3〜8節のとおり（tests/flow/contract.js に集めてある）。

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine } = require('../helpers/engine.js');
const { playTournament, T } = require('./contract.js');

const Dopa = loadEngine();
const RUNS = 1500;
const CAP = 100; // 企画書 3節
const MAX_STEPS = 120; // 1大会の操作の数の見張り（1ラウンド＝札1枚＋披露1回。企画書 2節）

// state は素の JSON にできる値だけ（関数・undefined・NaN・循環参照がない）。vm の中のオブジェクトなので、型は名前で見る
function assertPlainJson(value, where, depth = 0) {
  assert.ok(depth < 40, `${where}：深すぎる（循環参照？）`);
  const t = typeof value;
  if (value === null || t === 'string' || t === 'boolean') return;
  if (t === 'number') return assert.ok(Number.isFinite(value), `${where}：数値が有限でない（${value}）`);
  assert.equal(t, 'object', `${where}：${t} が入っている`);
  const tag = Object.prototype.toString.call(value);
  assert.ok(tag === '[object Array]' || tag === '[object Object]', `${where}：${tag} が入っている`);
  for (const [k, v] of Object.entries(value)) assertPlainJson(v, `${where}.${k}`, depth + 1);
}

test(`ランダムな操作で ${RUNS} 大会を最後まで遊ばせても壊れない（通常・接待）`, () => {
  const ends = { champion: 0, other: 0 };
  for (let i = 0; i < RUNS; i += 1) {
    const mode = i % 2 === 0 ? 'normal' : 'easy';
    const run = playTournament(Dopa, { seed: 50000 + i, mode, maxSteps: MAX_STEPS });
    assert.ok(run.ended, `seed ${run.seed}（${mode}）：${MAX_STEPS} 手で終わらない`);
    assert.ok(!run.events.some((e) => e.type === T.rejected), `seed ${run.seed}：actions が出した操作が断られた`);
    const last = run.views[run.views.length - 1];
    assert.equal(last.phase, 'result', `seed ${run.seed}：終わりが結果の画面でない（${last.phase}）`);
    for (const v of run.views) {
      assert.ok(typeof v.phase === 'string' && v.phase, `seed ${run.seed}：view に phase がない`);
      if (!v.abilities) continue;
      for (const a of v.abilities) assert.ok(Number.isFinite(a.value) && a.value >= 0 && a.value <= CAP, `seed ${run.seed}：${a.label}=${a.value}`);
    }
    // state は素の JSON にできる（関数・undefined・循環参照がない）
    assertPlainJson(run.state, `seed ${run.seed} の state`);
    const over = run.events.filter((e) => e.type === T.over);
    assert.equal(over.length, 1, `seed ${run.seed}：大会の終わりのイベントが ${over.length} 個`);
    if (over[0].won) ends.champion += 1;
    else ends.other += 1;
  }
  assert.ok(ends.champion > 0 && ends.other > 0, `優勝 ${ends.champion} / それ以外 ${ends.other}：両方が出る`);
});

test('同じシードと同じ操作の選び方なら、同じ結果になる。シードが違えば変わる', () => {
  let differ = 0;
  for (let seed = 1; seed <= 60; seed += 1) {
    const a = playTournament(Dopa, { seed, mode: 'normal' });
    const b = playTournament(Dopa, { seed, mode: 'normal' });
    assert.equal(JSON.stringify(a.events), JSON.stringify(b.events), `seed ${seed}：同じシードで結果が変わる`);
    assert.equal(JSON.stringify(a.state), JSON.stringify(b.state));
    const c = playTournament(Dopa, { seed: seed + 1000, mode: 'normal' });
    if (JSON.stringify(a.events) !== JSON.stringify(c.events)) differ += 1;
  }
  assert.ok(differ >= 55, `シードが違っても結果が同じ大会が多い（違ったのは ${differ}/60）`);
});

test('出せない操作を渡しても例外を投げず、rejected を返して state を変えない', () => {
  const state = Dopa.engine.create({ seed: 7, mode: 'normal' });
  const before = JSON.stringify(state);
  for (const bad of [{ type: '__ない操作__' }, {}, { type: 'finish' }, { type: 'pick', index: 0 }, { type: 'perform' }, { type: 'form', combo: 'konto' }]) {
    const r = Dopa.engine.apply(state, bad);
    assert.equal(JSON.stringify(state), before, '渡した state が書き換わった');
    // 最初の局面は結成の前。結成・札・披露・結果を閉じる、のうち出せないものは断られる
    if (Dopa.engine.actions(state).some((a) => a.type === bad.type && a.combo === bad.combo)) continue;
    assert.ok(r.events.some((e) => e.type === T.rejected), `「${JSON.stringify(bad)}」が断られない`);
    assert.equal(JSON.stringify(r.state), before, '断ったのに state が変わった');
  }
});

test('1大会の操作の数が、企画書の「1ラウンド＝札1枚＋披露1回」から大きく外れない', () => {
  const steps = [];
  for (let seed = 1; seed <= 200; seed += 1) steps.push(playTournament(Dopa, { seed, mode: 'easy' }).steps);
  assert.ok(Math.max(...steps) <= MAX_STEPS, `最大 ${Math.max(...steps)} 手`);
  assert.ok(Math.min(...steps) >= 3, `最小 ${Math.min(...steps)} 手：短すぎる`);
});

test('保存データの読み込みは、壊れた文字列でも例外を投げない（企画書 7節。localStorage が壊れていても遊べる）', () => {
  assert.equal(typeof Dopa.save.parse, 'function');
  assert.equal(Dopa.save.parse(Dopa.save.serialize(Dopa.save.empty())).broken, false, '空の保存データが壊れていると判定される');
  const empty = JSON.parse(JSON.stringify(Dopa.save.empty()));
  for (const junk of ['', '{', 'null', '[]', '{"records":5}', 'あ', '{"v":999}', '{"records":[null,1,"x"]}', '"x"', '{"records":[],"played":"x","wins":-3}']) {
    let r;
    assert.doesNotThrow(() => { r = Dopa.save.parse(junk); }, `「${junk}」で例外`);
    assert.ok(r && typeof r === 'object' && r.profile && Array.isArray(r.profile.records), `「${junk}」の読み込み結果が profile でない`);
    for (const k of ['played', 'wins', 'finals']) assert.ok(Number.isInteger(r.profile[k]) && r.profile[k] >= 0, `「${junk}」：${k} が壊れたまま`);
  }
  assert.deepEqual(JSON.parse(JSON.stringify(Dopa.save.parse('{').profile)), empty, '読めないときは空の profile');
  assert.equal(Dopa.save.parse('{').broken, true);
});
