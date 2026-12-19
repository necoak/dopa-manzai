'use strict';
// エンジンのテストの小道具（0.2）。

// vm の中で作られた値を、このテストの世界の素の値にする
function plain(value) {
  return JSON.parse(JSON.stringify(value));
}

// 結成ガチャを rolls 回引く（commit すれば1年目の year に入る）
function form(Dopa, opts) {
  const o = opts || {};
  let state = Dopa.engine.create({ seed: o.seed === undefined ? 1 : o.seed, mode: o.mode || 'normal', unlocked: o.unlocked });
  const events = [];
  for (let i = 0; i < (o.rolls === undefined ? 1 : o.rolls); i += 1) {
    const r = Dopa.engine.apply(state, { type: 'roll' });
    events.push(...r.events);
    state = r.state;
  }
  if (o.commit) {
    const r = Dopa.engine.apply(state, { type: 'commit' });
    events.push(...r.events);
    state = r.state;
  }
  return { state, events };
}

// 1年目の year まで進めた state（結成して commit）
function startYear(Dopa, opts) {
  return form(Dopa, Object.assign({ commit: true }, opts || {})).state;
}

// 操作を1つ出す（rejected なら例外。テストを分かりやすく落とすため）
function act(Dopa, state, action) {
  const r = Dopa.engine.apply(state, action);
  if (r.events[0] && r.events[0].type === 'rejected') throw new Error('rejected: ' + JSON.stringify(action) + ' ' + r.events[0].reason);
  return r;
}

// いまの phase が stopPhases のどれかになるまで、choose(state, actions) で選んだ操作を出し続ける。
// choose を省くと、出せる操作の最後（主ボタン。分かれ道ならいちばん安全な選択肢）を出す
function playUntil(Dopa, state, stopPhases, choose, limit) {
  let s = state;
  const events = [];
  for (let i = 0; i < (limit || 5000); i += 1) {
    if (stopPhases.indexOf(s.phase) >= 0) break;
    const acts = Dopa.engine.actions(s);
    if (!acts.length) break;
    const a = choose ? choose(s, acts) : acts[acts.length - 1];
    const r = act(Dopa, s, a);
    events.push(...r.events);
    s = r.state;
  }
  return { state: s, events };
}

// 方針を選んで、その年の年末（または終わり）まで進める
function playYear(Dopa, state, policy, choose) {
  const r = act(Dopa, state, Object.assign({ type: 'policy' }, policy));
  const rest = playUntil(Dopa, r.state, ['yearEnd', 'ending', 'result'], choose);
  return { state: rest.state, events: r.events.concat(rest.events) };
}

// 決まった種の小さな乱数（テストの操作の選び方。ゲームの乱数とは別）
function lcg(seed) {
  let x = (seed >>> 0) || 1;
  return (n) => {
    x = (Math.imul(x, 1103515245) + 12345) >>> 0;
    return (x >>> 8) % n;
  };
}

module.exports = { plain, form, startYear, act, playUntil, playYear, lcg };
