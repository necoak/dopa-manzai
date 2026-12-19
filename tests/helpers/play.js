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

module.exports = { plain, form };
