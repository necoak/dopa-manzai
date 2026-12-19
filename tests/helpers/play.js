'use strict';
// エンジンのテストの小道具：1大会を進める。

// 1大会を最後まで（finish の前まで）進める。pick(state) は札の添字を返す（省くと左の札）
function playToEnd(Dopa, opts) {
  const o = opts || {};
  const combo = o.combo || 'shabekuri';
  let state = Dopa.engine.create({ seed: o.seed, mode: o.mode || 'normal', unlocked: o.unlocked || [combo] });
  const all = [];
  const steps = [];
  for (let guard = 0; guard < 100 && state.phase !== 'result'; guard += 1) {
    let action;
    if (state.phase === 'form') action = state.combo ? { type: 'next' } : { type: 'form', combo };
    else if (state.phase === 'practice') action = { type: 'pick', index: o.pick ? o.pick(state) : 0 };
    else action = Dopa.engine.actions(state)[0];
    const r = Dopa.engine.apply(state, action);
    steps.push({ action, before: state, after: r.state, events: r.events });
    all.push(...r.events);
    state = r.state;
  }
  return { state, events: all, steps };
}

// 条件に合うまでシードを順にためす
function findSeed(Dopa, cond, opts, limit) {
  for (let seed = 1; seed <= (limit || 3000); seed += 1) {
    const run = playToEnd(Dopa, Object.assign({}, opts, { seed }));
    if (cond(run)) return Object.assign({ seed }, run);
  }
  return null;
}

// vm の中で作られた値を、このテストの世界の素の値にする
function plain(value) {
  return JSON.parse(JSON.stringify(value));
}

module.exports = { playToEnd, findSeed, plain };
