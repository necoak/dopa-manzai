'use strict';
// view と actions（docs/api.md 4節・7節）。gacha と year のはじめの範囲（T-411）。

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine } = require('../helpers/engine.js');
const { plain, form } = require('../helpers/play.js');

const Dopa = loadEngine();
const config = plain(Dopa.config);
const E = Dopa.engine;

test('上の段：版・名前・大会名・モード・年・審査員12人の短い形', () => {
  const v = plain(E.view(E.create({ seed: 1, mode: 'easy' })));
  assert.equal(v.phase, 'gacha');
  assert.equal(v.version, '0.2.1'); // D-021 (6)
  assert.equal(v.title, 'ドパ漫');
  assert.equal(v.tournament, '笑い納め杯');
  assert.equal(v.mode, 'easy');
  assert.equal(v.modeLabel, '接待');
  assert.equal(v.year, 0);
  assert.equal(v.yearLabel, null);
  assert.equal(v.combo, null);
  assert.equal(v.abilities, null);
  assert.equal(v.gauges, null);
  assert.equal(v.judges.length, 12);
  assert.deepEqual(v.judges[0], { key: 'gonda', name: '権田 鉄心', title: '重鎮', display: '権田 鉄心（重鎮）', bond: 0, panel: 'before', panelLabel: '発表前' });
  assert.equal(v.checkpoint, false);
  assert.deepEqual(v.gacha, { rolls: 0, reels: null });
  assert.deepEqual(v.history, []);
});

test('gacha の actions：引く前は「結成する」、引いたあとは「引き直す」と主ボタン「この2人でいく」（Q-12：1回押し）', () => {
  const v0 = plain(E.view(E.create({ seed: 1 })));
  assert.deepEqual(v0.actions, [{ type: 'roll', label: '結成する', primary: true }]);
  const v1 = plain(E.view(form(Dopa, { seed: 1 }).state));
  assert.deepEqual(v1.actions, [
    { type: 'roll', label: '引き直す', primary: false },
    { type: 'commit', label: 'この2人でいく', primary: true },
  ]);
  assert.ok(v1.actions.every((a) => !a.confirm), 'ガチャに2回押しの操作はない');
  // view の actions は actions(state) と同じ操作（文字と印を足しただけ）
  assert.deepEqual(v1.actions.map((a) => a.type), plain(E.actions(form(Dopa, { seed: 1 }).state)).map((a) => a.type));
});

test('gacha の view：リール3本の位置と並び、コンビ（芸風・星・2人の役・見た目・持ち味）、能力6とランク、破天荒', () => {
  const f = form(Dopa, { seed: 31, rolls: 4 });
  const v = plain(E.view(f.state));
  const s = plain(f.state);
  assert.equal(v.gacha.rolls, 4);
  assert.equal(v.gacha.reels.style.items[v.gacha.reels.style.index], v.combo.style.label);
  assert.equal(v.gacha.reels.upper.items[v.gacha.reels.upper.index] + v.gacha.reels.lower.items[v.gacha.reels.lower.index], v.combo.name);
  assert.deepEqual(v.gacha.reels.style.items, ['しゃべくり', 'コント漫才', 'システム漫才']);
  assert.equal(v.combo.stars, s.combo.stars);
  assert.equal(v.combo.members.length, 2);
  for (const [i, m] of v.combo.members.entries()) {
    assert.equal(m.role, s.combo.members[i].role);
    assert.equal(m.roleLabel, m.role === 'boke' ? 'ボケ' : 'ツッコミ');
    assert.ok(['ふつう', '華あり', '強烈'].includes(m.lookLabel));
    assert.deepEqual(m.traits.map((t) => t.key), s.combo.members[i].traits);
    for (const t of m.traits) {
      const c = config.traits.find((x) => x.key === t.key);
      assert.deepEqual(t, { key: c.key, label: c.label, color: c.color, colorLabel: config.traitColors.find((x) => x.key === c.color).label, effect: c.effect });
    }
  }
  assert.equal(v.combo.traitCount, s.combo.members.reduce((n, m) => n + m.traits.length, 0));
  assert.deepEqual(v.abilities.map((a) => a.label), ['ボケ', 'ツッコミ', '構成', '演技', '対応', '圧']);
  for (const a of v.abilities) {
    assert.equal(a.value, s.abilities[a.key]);
    assert.equal(a.rank, config.ranks.find((r) => a.value >= r.min).rank);
    assert.equal(a.delta, 0);
  }
  assert.equal(v.gauges.chaos.value, s.chaos);
  assert.equal(v.gauges.popularity.value, s.popularity);
  assert.equal(v.gauges.look.key, s.combo.look);
});

test('破天荒のゲージ：帯の呼び名と、毎月の事件の確率の％の文字列（企画書6節・U9）、危険水域が近いか', () => {
  const s = plain(form(Dopa, { seed: 32, commit: true }).state);
  const at = (chaos, mode) => plain(E.view(Object.assign(plain(s), { chaos, mode: mode || 'normal' }))).gauges.chaos;
  assert.deepEqual([at(0).bandLabel, at(0).incidentText], ['優等生', '0%']);
  assert.deepEqual([at(29).bandLabel, at(29).incidentText], ['優等生', '0%']);
  assert.deepEqual([at(30).bandLabel, at(30).incidentText], ['ちょうどいい', '0.5%']);
  assert.deepEqual([at(60).bandLabel, at(60).incidentText], ['危ない', '2%']);
  assert.deepEqual([at(80).bandLabel, at(80).incidentText], ['危険水域', '6%']);
  assert.deepEqual([at(90).bandLabel, at(90).incidentText], ['危険水域', '10.5%']);
  assert.deepEqual([at(100).bandLabel, at(100).incidentText], ['危険水域', '15%']);
  assert.equal(at(60, 'easy').incidentText, '1%'); // 接待は半分（企画書11節）
  assert.equal(at(69).dangerNear, false);
  assert.equal(at(70).dangerNear, true);
  assert.equal(at(70).dangerText, '危険水域が近い');
  assert.equal(at(79).dangerNear, true);
  assert.equal(at(80).dangerNear, false); // もう危険水域
});

test('commit のあと：1年目の year。方針5つの札の文、続きから保存してよい区切り', () => {
  const v = plain(E.view(form(Dopa, { seed: 33, commit: true }).state));
  assert.equal(v.phase, 'year');
  assert.equal(v.year, 1);
  assert.equal(v.yearLabel, '1年目');
  assert.equal(v.years, 10);
  assert.equal(v.checkpoint, true);
  assert.equal(v.gacha, null);
  assert.deepEqual(v.yearPlan.policies.map((p) => p.label), ['劇場で叩き上げ', 'ネタ作りにこもる', 'テレビで売る', '地下ライブで尖る', '先輩と飲み歩く']);
  assert.deepEqual(v.yearPlan.policies.map((p) => p.needsJudge), [false, false, false, false, true]);
  assert.ok(v.combo && v.abilities && v.gauges);
});

test('view は何度呼んでも同じで、state を書き換えない。resultOf は終わるまで null', () => {
  const s = form(Dopa, { seed: 34, rolls: 2 }).state;
  const before = JSON.stringify(s);
  assert.deepEqual(plain(E.view(s)), plain(E.view(s)));
  assert.equal(JSON.stringify(s), before);
  assert.equal(E.resultOf(s), null);
});

test('地力は芸風の重みの平均（企画書3節）。ダブルボケはツッコミの代わりにボケが2倍、持ち味「入れ替わり」でツッコミの重みが残る', () => {
  const R = Dopa.rules;
  const ab = { boke: 60, tsukkomi: 30, structure: 40, acting: 50, adlib: 20, presence: 40 };
  // しゃべくり：ツッコミ・対応が2、ほかが1 → (60+60+40+50+40+40)/8
  assert.equal(R.power(ab, 'shabekuri', []), (60 + 30 * 2 + 40 + 50 + 20 * 2 + 40) / 8);
  const w = plain(R.weightsOf('double', []));
  assert.equal(w.tsukkomi, 0);
  assert.equal(w.boke, 2 * config.styleWeights.heavy);
  assert.equal(plain(R.weightsOf('double', ['swap'])).tsukkomi, config.styleWeights.normal);
  assert.equal(plain(R.weightsOf('shabekuri', ['swap'])).tsukkomi, config.styleWeights.heavy);
});
