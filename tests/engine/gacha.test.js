'use strict';
// 結成ガチャ（企画書2節、docs/api.md 3〜6節、backlog T-411 の完了条件3・5）。

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine } = require('../helpers/engine.js');
const { plain, form } = require('../helpers/play.js');

const Dopa = loadEngine();
const config = plain(Dopa.config);
const E = Dopa.engine;

const traitColor = Object.fromEntries(config.traits.map((t) => [t.key, t.color]));
const lookRank = Object.fromEntries(config.gauges.looks.map((l) => [l.key, l.rank]));

// seed ごとに n 回引いた結果を集める
function many(n, opts) {
  const out = [];
  let state = E.create(Object.assign({ seed: 11 }, opts));
  for (let i = 0; i < n; i += 1) {
    state = E.apply(state, { type: 'roll' }).state;
    out.push(plain(state));
  }
  return out;
}

test('create は gacha から始まり、引く前に出せるのは roll だけ', () => {
  const s = E.create({ seed: 1 });
  assert.equal(s.phase, 'gacha');
  assert.equal(s.combo, null);
  assert.deepEqual(plain(E.actions(s)), [{ type: 'roll' }]);
  const r = E.apply(s, { type: 'commit' });
  assert.equal(r.state, s, '出せない操作は渡した state をそのまま返す');
  assert.equal(r.events.length, 1);
  assert.equal(r.events[0].type, 'rejected');
  assert.equal(typeof r.events[0].reason, 'string');
});

test('roll は何度でも出せ、commit で1年目の year に入る', () => {
  let state = E.create({ seed: 2 });
  for (let i = 1; i <= 30; i += 1) {
    const r = E.apply(state, { type: 'roll' });
    assert.equal(r.events[0].type, 'rolled');
    assert.equal(r.events[0].count, i);
    state = r.state;
    assert.equal(state.phase, 'gacha');
    assert.deepEqual(plain(E.actions(state)).map((a) => a.type), ['roll', 'commit']);
  }
  const r = E.apply(state, { type: 'commit' });
  assert.deepEqual(plain(r.events.map((e) => e.type)), ['formed', 'yearStarted']);
  assert.equal(r.state.phase, 'year');
  assert.equal(r.state.year, 1);
  assert.equal(r.events[1].yearLabel, '1年目');
  // 結成したあとは引き直せない
  assert.equal(E.apply(r.state, { type: 'roll' }).events[0].type, 'rejected');
  assert.equal(E.apply(r.state, { type: 'commit' }).events[0].type, 'rejected');
});

test('apply は渡された state を書き換えない', () => {
  const s = E.create({ seed: 3 });
  const before = JSON.stringify(s);
  const r1 = E.apply(s, { type: 'roll' });
  assert.equal(JSON.stringify(s), before);
  const mid = JSON.stringify(r1.state);
  E.apply(r1.state, { type: 'roll' });
  E.apply(r1.state, { type: 'commit' });
  assert.equal(JSON.stringify(r1.state), mid);
});

test('知らない操作・形の悪い操作は rejected（例外を投げない）', () => {
  const s = E.create({ seed: 4 });
  for (const a of [{ type: 'nope' }, {}, null, 'roll', { type: 'policy', key: 'theater' }]) {
    const r = E.apply(s, a);
    assert.equal(r.state, s);
    assert.equal(r.events[0].type, 'rejected');
  }
  assert.equal(E.apply(null, { type: 'roll' }).events[0].type, 'rejected');
});

test('同じシードと同じ操作なら同じ結果（state とイベント）', () => {
  const a = form(Dopa, { seed: 'abc', rolls: 5, commit: true });
  const b = form(Dopa, { seed: 'abc', rolls: 5, commit: true });
  assert.deepEqual(plain(a.state), plain(b.state));
  assert.deepEqual(plain(a.events), plain(b.events));
  const c = form(Dopa, { seed: 'abd', rolls: 5, commit: true });
  assert.notDeepEqual(plain(a.state.combo), plain(c.state.combo));
});

test('roll を何回しても、ガチャ以外の流れ（審査員の好み）は変わらない', () => {
  const base = plain(E.create({ seed: 77 }).judges);
  for (const rolls of [1, 2, 9, 40]) {
    const f = form(Dopa, { seed: 77, rolls, commit: true });
    assert.deepEqual(plain(f.state.judges), base, rolls + '回');
  }
});

test('芸風は解放した芸風（はじめは3つ）からだけ出る', () => {
  const seen = new Set(many(600).map((s) => s.combo.style));
  assert.deepEqual([...seen].sort(), config.startStyles.slice().sort());
  const all = new Set(many(1500, { unlocked: ['venom', 'double', 'kaien'] }).map((s) => s.combo.style));
  assert.deepEqual([...all].sort(), config.styles.map((s) => s.key).sort());
  const one = new Set(many(400, { unlocked: ['kaien', 'nope'] }).map((s) => s.combo.style));
  assert.deepEqual([...one].sort(), config.startStyles.concat(['kaien']).sort());
});

test('2人の役：ダブルボケは2人ともボケ、ほかはボケとツッコミ', () => {
  for (const s of many(1500, { unlocked: ['double'] })) {
    const roles = s.combo.members.map((m) => m.role);
    if (s.combo.style === 'double') assert.deepEqual(roles, ['boke', 'boke']);
    else assert.deepEqual(roles.slice().sort(), ['boke', 'tsukkomi']);
  }
});

test('持ち味は1人0〜2個、コンビの中で重ならない。金・青・赤とも、0〜2個のどれも出る', () => {
  const colors = new Set();
  const counts = new Set();
  for (const s of many(1500)) {
    const all = [];
    for (const m of s.combo.members) {
      assert.ok(m.traits.length >= 0 && m.traits.length <= 2);
      counts.add(m.traits.length);
      for (const t of m.traits) {
        assert.ok(traitColor[t], '知らない持ち味 ' + t);
        colors.add(traitColor[t]);
        all.push(t);
      }
    }
    assert.equal(new Set(all).size, all.length, '持ち味が重なった');
  }
  assert.deepEqual([...colors].sort(), ['blue', 'gold', 'red']);
  assert.deepEqual([...counts].sort(), [0, 1, 2]);
});

test('見た目：2人それぞれ3種のどれか。コンビの見た目は目立つほう（Q-11）。怪演は「強烈」が出やすい', () => {
  let kaien = 0;
  let kaienStriking = 0;
  let other = 0;
  let otherStriking = 0;
  for (const s of many(3000, { unlocked: ['kaien'] })) {
    const looks = s.combo.members.map((m) => m.look);
    for (const l of looks) assert.ok(l in lookRank);
    const best = looks.reduce((a, b) => (lookRank[b] > lookRank[a] ? b : a));
    assert.equal(s.combo.look, best);
    for (const l of looks) {
      if (s.combo.style === 'kaien') {
        kaien += 1;
        if (l === 'striking') kaienStriking += 1;
      } else {
        other += 1;
        if (l === 'striking') otherStriking += 1;
      }
    }
  }
  assert.ok(kaienStriking / kaien > (otherStriking / other) * 1.5, '怪演で強烈が出やすくない');
});

test('能力6と破天荒の初期値：芸風の形＋揺れの範囲、0〜100。重みの大きい能力が平均で高い', () => {
  const byStyle = {};
  for (const s of many(2000, { unlocked: ['venom', 'double', 'kaien'] })) {
    const style = config.styles.find((x) => x.key === s.combo.style);
    for (const k of config.abilityKeys) {
      const v = s.abilities[k];
      assert.ok(Number.isInteger(v) && v >= 0 && v <= 100);
      assert.ok(v >= style.start[k] + config.gacha.jitter[0] && v <= style.start[k] + config.gacha.jitter[1], k);
    }
    assert.ok(s.chaos >= style.chaos[0] && s.chaos <= style.chaos[1]);
    assert.equal(s.popularity, config.gauges.popularity.start);
    (byStyle[style.key] = byStyle[style.key] || []).push(s.abilities);
  }
  for (const style of config.styles) {
    const rows = byStyle[style.key];
    const avg = (k) => rows.reduce((a, r) => a + r[k], 0) / rows.length;
    const heavy = style.heavy.map(avg);
    const others = config.abilityKeys.filter((k) => style.heavy.indexOf(k) < 0).map(avg);
    assert.ok(Math.min(...heavy) > Math.max(...others) - 0.01, style.label + ' の重みの大きい能力が高くない');
  }
});

test('素質の星は1〜5で、どれも出る。能力の合計と金の数が多いほど星が多い', () => {
  const seen = new Set();
  for (const s of many(3000)) {
    assert.ok(Number.isInteger(s.combo.stars) && s.combo.stars >= 1 && s.combo.stars <= 5);
    seen.add(s.combo.stars);
    // 星は「能力の合計＋金×点」の段階
    const gold = s.combo.members.reduce((n, m) => n + m.traits.filter((t) => traitColor[t] === 'gold').length, 0);
    const score = config.abilityKeys.reduce((a, k) => a + s.abilities[k], 0) + gold * config.gacha.stars.goldPoints;
    const expect = config.gacha.stars.levels.find((l) => score >= l.min).stars;
    assert.equal(s.combo.stars, expect);
  }
  assert.deepEqual([...seen].sort(), [1, 2, 3, 4, 5]);
});

test('コンビ名は上の語＋下の語。イベントのリールの位置と合う', () => {
  let state = E.create({ seed: 9 });
  for (let i = 0; i < 50; i += 1) {
    const r = E.apply(state, { type: 'roll' });
    state = r.state;
    const reels = plain(r.events[0].reels);
    assert.equal(state.combo.name, config.names.upper[reels.upper] + config.names.lower[reels.lower]);
    assert.equal(state.unlocked[reels.style], state.combo.style);
    assert.equal(r.events[0].combo.name, state.combo.name);
  }
});

test('state は JSON にできる素の値だけ（undefined・関数を入れない）', () => {
  const s = form(Dopa, { seed: 5, rolls: 3, commit: true }).state;
  const json = JSON.stringify(s);
  assert.deepEqual(JSON.parse(json), plain(s));
  (function walk(v, p) {
    assert.notEqual(v, undefined, p);
    assert.notEqual(typeof v, 'function', p);
    if (v && typeof v === 'object') for (const k of Object.keys(v)) walk(v[k], p + '.' + k);
  })(s, 'state');
});

test('接待でも同じ規則で引ける（mode は state に残る）。知らない mode は通常', () => {
  assert.equal(E.create({ seed: 1, mode: 'easy' }).mode, 'easy');
  assert.equal(E.create({ seed: 1, mode: 'zzz' }).mode, 'normal');
  assert.equal(E.create({ seed: 1 }).mode, 'normal');
});
