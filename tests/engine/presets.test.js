'use strict';
// 見本（企画書9節「画面一覧」）を作る小道具 Dopa.presets のテスト。

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine } = require('../helpers/engine.js');
const { plain } = require('../helpers/play.js');

const Dopa = loadEngine();

const EXPECT = {
  'form/first': (p) => p.state.phase === 'form' && !p.state.combo && p.view.comboTypes.filter((t) => t.unlocked).length === 1,
  'form/all': (p) => p.state.phase === 'form' && p.view.comboTypes.every((t) => t.unlocked),
  'practice/r1': (p) => p.view.phase === 'practice' && p.view.round.key === 'r1' && p.view.cards.length === 3 && !!p.view.outlook,
  'practice/final': (p) => p.view.phase === 'practice' && p.view.round.key === 'final' && !!p.view.final && !!p.view.outlook,
  'stage/pass': (p) => p.view.phase === 'stage' && p.view.stage.kind === 'prelim' && p.view.stage.passed,
  'stage/miss': (p) => p.view.phase === 'stage' && p.view.stage.kind === 'prelim' && !p.view.stage.passed && p.view.stage.short === 3,
  'stage/revival': (p) => p.view.phase === 'stage' && p.view.round.key === 'revival' && p.view.performed,
  'stage/final': (p) => p.view.phase === 'stage' && p.view.round.key === 'final' && p.view.final.scores.length === 7,
  'stage/vote': (p) => p.view.phase === 'stage' && p.view.round.key === 'vote' && p.view.vote.votes.length === 7,
  'result/win': (p) => p.view.phase === 'result' && p.view.result.won,
  'result/lose': (p) => p.view.phase === 'result' && !p.view.result.won,
  'book/empty': (p) => p.state === null && p.profile.records.length === 0,
  'book/some': (p) => p.state === null && p.profile.records.length >= 8 && p.profile.wins >= 1,
};

test('企画書9節の見本がすべて作れ、それぞれの局面になっている', () => {
  const list = plain(Dopa.presets.list()).map((x) => x.screen + '/' + x.preset);
  assert.deepEqual(list.sort(), Object.keys(EXPECT).sort());
  for (const key of Object.keys(EXPECT)) {
    const [screen, preset] = key.split('/');
    const p = Dopa.presets.make(screen, preset);
    assert.ok(p, key + ' が作れない');
    assert.ok(EXPECT[key](p), key + ' の局面が違う');
  }
});

test('見本は何度作っても同じ。作った state はそのまま操作できる', () => {
  const a = Dopa.presets.make('stage', 'final');
  const b = Dopa.presets.make('stage', 'final');
  assert.deepEqual(plain(a), plain(b));
  const r = Dopa.engine.apply(a.state, { type: 'next' });
  assert.notEqual(r.events[0].type, 'rejected');
  assert.equal(Dopa.presets.make('stage', 'nope'), null);
});
