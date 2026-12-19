'use strict';
// エンジンの入口（docs/api.md 3節〜7節）のテスト。企画書の規則1つごとに1つ以上。

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine } = require('../helpers/engine.js');
const { playToEnd, findSeed, plain } = require('../helpers/play.js');

const Dopa = loadEngine();
const config = Dopa.config;
const E = Dopa.engine;

function formed(seed, opts) {
  const o = opts || {};
  let s = E.create({ seed, mode: o.mode || 'normal', unlocked: o.unlocked });
  s = E.apply(s, { type: 'form', combo: o.combo || 'shabekuri' }).state;
  return s;
}

function practice(seed, opts) {
  return E.apply(formed(seed, opts), { type: 'next' }).state;
}

// ---------------------------------------------------------------------------
// 決定性と純粋さ（docs/api.md 1節）
// ---------------------------------------------------------------------------
test('同じシードと同じ操作なら、同じ結果になる', () => {
  for (const mode of ['normal', 'easy']) {
    const a = playToEnd(Dopa, { seed: 42, mode });
    const b = playToEnd(Dopa, { seed: 42, mode });
    assert.deepEqual(plain(a), plain(b));
  }
  const c = playToEnd(Dopa, { seed: 43 });
  const d = playToEnd(Dopa, { seed: 42 });
  assert.notDeepEqual(plain(c.state), plain(d.state));
});

test('apply は渡された state を書き換えない（全部の操作で）', () => {
  for (let seed = 1; seed <= 30; seed += 1) {
    const { steps } = playToEnd(Dopa, { seed });
    for (const step of steps) {
      const before = JSON.stringify(step.before);
      E.apply(step.before, step.action);
      assert.equal(JSON.stringify(step.before), before, step.action.type);
    }
  }
});

test('state は JSON にできる素の値だけ（undefined・関数を入れない）', () => {
  const { steps } = playToEnd(Dopa, { seed: 5, mode: 'easy' });
  for (const step of steps) {
    const s = step.after;
    assert.equal(JSON.stringify(plain(s)), JSON.stringify(Dopa.util.clone(s)));
    assert.equal(typeof s.rng, 'number');
  }
});

test('view と見込みはゲームの乱数を進めない（何度呼んでも同じ）', () => {
  const s = practice(9);
  const rng = s.rng;
  const a = JSON.stringify(E.view(s));
  const b = JSON.stringify(E.view(s));
  assert.equal(a, b);
  assert.equal(s.rng, rng);
});

// ---------------------------------------------------------------------------
// 出せない操作（docs/api.md 3節）
// ---------------------------------------------------------------------------
test('出せない操作は rejected を返し、例外を投げず、state もそのまま', () => {
  const s = E.create({ seed: 1 });
  const bad = [{ type: 'perform' }, { type: 'pick', index: 0 }, { type: 'finish' }, { type: 'next' }, { type: 'form', combo: 'double' }, { type: 'form', combo: 'nope' }, {}, null, { type: 'spin' }];
  for (const action of bad) {
    const r = E.apply(s, action);
    assert.equal(r.state, s);
    assert.equal(r.events.length, 1);
    assert.equal(r.events[0].type, 'rejected');
    assert.equal(typeof r.events[0].reason, 'string');
  }
  const p = practice(1);
  for (const action of [{ type: 'pick', index: 3 }, { type: 'pick', index: -1 }, { type: 'pick' }, { type: 'perform' }, { type: 'form', combo: 'shabekuri' }]) {
    assert.equal(E.apply(p, action).events[0].type, 'rejected', JSON.stringify(action));
  }
  const res = playToEnd(Dopa, { seed: 1 }).state;
  const fin = E.apply(res, { type: 'finish' });
  assert.equal(fin.events[0].type, 'finished');
  assert.equal(E.apply(fin.state, { type: 'finish' }).events[0].type, 'rejected');
  assert.deepEqual(plain(E.actions(fin.state)), []);
});

test('actions は局面ごとに出せる操作だけを返す', () => {
  const s = E.create({ seed: 1, unlocked: ['konto'] });
  assert.deepEqual(plain(E.actions(s)), [{ type: 'form', combo: 'shabekuri' }, { type: 'form', combo: 'konto' }]);
  assert.deepEqual(plain(E.actions(formed(1))), [{ type: 'next' }]);
  assert.deepEqual(plain(E.actions(practice(1))), [0, 1, 2].map((index) => ({ type: 'pick', index })));
  const st = E.apply(practice(1), { type: 'pick', index: 0 }).state;
  assert.deepEqual(plain(E.actions(st)), [{ type: 'perform' }]);
  const done = E.apply(st, { type: 'perform' }).state;
  assert.deepEqual(plain(E.actions(done)), [{ type: 'next' }]);
});

// ---------------------------------------------------------------------------
// コンビの作成（企画書3節）
// ---------------------------------------------------------------------------
test('結成：初期能力は型の値 ±4、コンビ名は上の語＋下の語', () => {
  for (const t of config.comboTypes) {
    for (let seed = 1; seed <= 100; seed += 1) {
      const r = E.apply(E.create({ seed, unlocked: [t.key] }), { type: 'form', combo: t.key });
      const s = r.state;
      for (const k of config.abilityKeys) {
        assert.ok(Math.abs(s.abilities[k] - t.start[k]) <= 4, `${t.key} ${k}=${s.abilities[k]}`);
      }
      assert.equal(s.combo.name, config.names.upper[s.combo.upper] + config.names.lower[s.combo.lower]);
      const ev = r.events.find((e) => e.type === 'formed');
      assert.equal(ev.name, s.combo.name);
      assert.equal(s.phase, 'form');
    }
  }
});

test('解放していない型では結成できない。しゃべくりはいつでも使える', () => {
  const s = E.create({ seed: 3 });
  assert.deepEqual(plain(s.unlocked), ['shabekuri']);
  assert.equal(E.apply(s, { type: 'form', combo: 'konto' }).events[0].type, 'rejected');
  const all = E.create({ seed: 3, unlocked: ['double', 'konto', 'zzz'] });
  assert.deepEqual(plain(all.unlocked), ['shabekuri', 'konto', 'double']);
});

test('決勝の相手9組：自分と同じ語を使わず、名前が重ならない。出番は1〜10で重ならない', () => {
  for (let seed = 1; seed <= 200; seed += 1) {
    const s = formed(seed);
    assert.equal(s.rivals.length, 9);
    const names = new Set(s.rivals.map((r) => r.name));
    assert.equal(names.size, 9);
    assert.ok(!names.has(s.combo.name));
    const up = config.names.upper[s.combo.upper];
    const lo = config.names.lower[s.combo.lower];
    for (const r of s.rivals) {
      assert.ok(!r.name.startsWith(up), r.name);
      assert.ok(!r.name.endsWith(lo), r.name);
      assert.ok(r.total >= config.final.rivalMean - config.final.rivalSpread && r.total <= config.final.rivalMean + config.final.rivalSpread);
    }
    const orders = plain(s.rivals.map((r) => r.order).concat([s.order])).sort((a, b) => a - b);
    assert.deepEqual(orders, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  }
});

// ---------------------------------------------------------------------------
// 審査員（企画書4節）
// ---------------------------------------------------------------------------
test('審査員の好みは大会ごとにランダム。はじめに見えるのは3人', () => {
  const seen = new Set();
  for (let seed = 1; seed <= 50; seed += 1) {
    const s = E.create({ seed });
    assert.equal(s.judges.length, 7);
    assert.equal(s.judges.filter((j) => j.visible).length, 3);
    seen.add(s.judges.map((j) => j.like).join(','));
    const v = E.view(s);
    assert.equal(v.judges.filter((j) => j.visible).length, 3);
    for (const j of v.judges) if (!j.visible) assert.equal(j.like, null);
    assert.match(v.likes.text, /？ 4人$/);
  }
  assert.ok(seen.size > 40, '好みがランダムになっていない');
});

test('予選を通るたびに1人ずつ明かされ、決勝の舞台で全員が明かされる', () => {
  const run = findSeed(Dopa, (r) => r.state.history.some((h) => h.kind === 'final'));
  assert.ok(run);
  let visible = 3;
  for (const step of run.steps) {
    const after = step.after.judges.filter((j) => j.visible).length;
    const scored = step.events.find((e) => e.type === 'prelimScored');
    const revealed = step.events.filter((e) => e.type === 'judgeRevealed').length;
    if (scored) assert.equal(revealed, scored.passed ? 1 : 0);
    if (step.events.some((e) => e.type === 'finalScores')) assert.equal(after, 7);
    else assert.equal(after, visible + revealed);
    visible = after;
  }
});

// ---------------------------------------------------------------------------
// 札と伸び（企画書5節）
// ---------------------------------------------------------------------------
test('札は3枚。選ぶと、その札の能力ごとにリールが1本回り、伸びは倍率を掛けて切り捨て（伸びがあれば最低1）', () => {
  for (let seed = 1; seed <= 300; seed += 1) {
    const s = practice(seed);
    assert.equal(s.hand.length, 3);
    const index = seed % 3;
    const card = config.cards.list.find((c) => c.key === s.hand[index]);
    const r = E.apply(s, { type: 'pick', index });
    const reels = r.events.filter((e) => e.type === 'growthReel');
    const expect = card.target === 'all' ? 3 : 1;
    assert.equal(reels.length, expect, card.key);
    if (card.target === 'lowest') {
      const low = Math.min(...config.abilityKeys.map((k) => s.abilities[k]));
      assert.equal(s.abilities[reels[0].ability], low);
    }
    if (card.target !== 'all' && card.target !== 'lowest') assert.equal(reels[0].ability, card.target);
    for (const e of reels) {
      const scaled = e.raw > 0 ? Math.max(1, Math.floor(e.raw * card.mult)) : 0;
      assert.equal(e.after, Math.min(config.combo.abilityCap, e.before + scaled));
      assert.equal(e.growth, e.after - e.before);
      assert.equal(r.state.abilities[e.ability], e.after);
    }
    assert.equal(r.state.phase, 'stage');
  }
});

test('能力の上限は100', () => {
  let s = practice(7);
  s = Object.assign({}, s, { abilities: { neta: 99, talk: 99, hana: 99 } });
  for (let i = 0; i < 3; i += 1) {
    const r = E.apply(s, { type: 'pick', index: i });
    for (const k of config.abilityKeys) assert.ok(r.state.abilities[k] <= 100);
  }
  // 1大会を接待で回しても100を超えない
  for (let seed = 1; seed <= 200; seed += 1) {
    const { state } = playToEnd(Dopa, { seed, mode: 'easy' });
    for (const k of config.abilityKeys) assert.ok(state.abilities[k] <= config.combo.abilityCap);
  }
});

// ---------------------------------------------------------------------------
// 予選・敗者復活（企画書2節）
// ---------------------------------------------------------------------------
test('予選：点数＝地力（3つの平均の切り捨て）＋出来。ボーダー以上で通過、届かなければ「あと◯点」', () => {
  for (let seed = 1; seed <= 200; seed += 1) {
    const { steps } = playToEnd(Dopa, { seed });
    for (const step of steps) {
      const e = step.events.find((x) => x.type === 'prelimScored');
      if (!e) continue;
      const a = step.before.abilities;
      const base = Math.floor((a.neta + a.talk + a.hana) / 3);
      assert.equal(e.base, base);
      assert.equal(e.score, base + e.perf.delta);
      assert.equal(e.passed, e.score >= e.border);
      assert.equal(e.short, e.passed ? 0 : e.border - e.score);
      const round = config.rounds.find((r) => r.key === e.round);
      assert.equal(e.border, round.border);
    }
  }
});

test('ラウンドの遷移：1回戦→準々決勝→準決勝→（敗者復活戦）→決勝→最終決戦→結果', () => {
  const allowed = {
    r1: ['qf', 'end'],
    qf: ['sf', 'end'],
    sf: ['final', 'revival'],
    revival: ['final', 'end'],
    final: ['vote', 'end'],
    vote: ['end'],
  };
  const seenNext = new Set();
  for (let seed = 1; seed <= 400; seed += 1) {
    const { state, steps } = playToEnd(Dopa, { seed });
    assert.equal(state.phase, 'result');
    const order = [];
    for (const step of steps) {
      const started = step.events.find((e) => e.type === 'roundStarted');
      if (started) order.push(started.round);
      if (step.action.type === 'perform') {
        assert.ok(allowed[step.after.round].includes(step.after.next), `${step.after.round}→${step.after.next}`);
        seenNext.add(step.after.round + '>' + step.after.next);
      }
    }
    assert.equal(order[0], 'r1');
    for (let i = 1; i < order.length; i += 1) assert.ok(allowed[order[i - 1]].includes(order[i]), order.join(','));
    assert.equal(order.length, state.roundsPlayed);
    assert.ok(state.roundsPlayed >= 1 && state.roundsPlayed <= 6);
  }
  for (const k of ['r1>qf', 'r1>end', 'sf>revival', 'sf>final', 'revival>final', 'revival>end', 'final>vote', 'final>end', 'vote>end']) assert.ok(seenNext.has(k), k + ' が一度も起きない');
});

test('敗者復活戦は1大会に1回だけ（敗者復活戦で落ちたら敗退、準決勝に戻らない）', () => {
  let revivals = 0;
  for (let seed = 1; seed <= 400; seed += 1) {
    const { state, events } = playToEnd(Dopa, { seed });
    const n = events.filter((e) => e.type === 'roundStarted' && e.round === 'revival').length;
    assert.ok(n <= 1);
    assert.equal(state.revivalUsed, n);
    revivals += n;
  }
  assert.ok(revivals > 0);
  // 敗者復活戦をもう使った状態で準決勝に落ちたら、敗退になる
  const run = findSeed(Dopa, (r) => r.steps.some((s) => s.action.type === 'perform' && s.after.round === 'sf' && s.after.next === 'revival'));
  const step = run.steps.find((s) => s.action.type === 'perform' && s.after.round === 'sf');
  const used = Object.assign({}, step.before, { revivalUsed: config.revival.perTournament });
  const r = E.apply(used, { type: 'perform' });
  assert.equal(r.state.next, 'end');
  assert.equal(r.state.outcome.reached, 'sf');
});

// ---------------------------------------------------------------------------
// 決勝（企画書5節「決勝の点数」）
// ---------------------------------------------------------------------------
test('決勝：審査員7人の点数は式どおりで70〜99、合計は7人の和。上位3組が最終決戦へ', () => {
  let checked = 0;
  for (let seed = 1; seed <= 600 && checked < 40; seed += 1) {
    const { steps } = playToEnd(Dopa, { seed });
    const step = steps.find((s) => s.events.some((e) => e.type === 'finalScores'));
    if (!step) continue;
    checked += 1;
    const fs = step.events.find((e) => e.type === 'finalScores');
    const fb = step.events.find((e) => e.type === 'finalBoard');
    assert.equal(fs.scores.length, 7);
    let sum = 0;
    for (const sc of fs.scores) {
      assert.ok(sc.score >= config.final.min && sc.score <= config.final.max);
      assert.equal(typeof sc.title, 'string');
      assert.ok(config.abilityKeys.includes(sc.like));
      const w = Dopa.rules.weightedBase(step.before.abilities, sc.like);
      assert.equal(sc.weighted, w);
      const lo = Math.floor(config.final.base + (w - config.final.center) * config.final.abilityCoef + fs.perf.delta * config.final.perfCoef + config.final.jitter[0]);
      const hi = Math.floor(config.final.base + (w - config.final.center) * config.final.abilityCoef + fs.perf.delta * config.final.perfCoef + config.final.jitter[1]);
      assert.ok(sc.score >= Math.max(config.final.min, Math.min(lo, config.final.max)) && sc.score <= Math.min(config.final.max, Math.max(hi, config.final.min)), `${sc.score} ${lo}〜${hi}`);
      sum += sc.score;
    }
    assert.equal(fs.total, sum);
    assert.equal(fb.board.length, 10);
    assert.equal(fb.standings.length, 10);
    assert.equal(fb.top.length, 3);
    for (let i = 1; i < fb.standings.length; i += 1) assert.ok(fb.standings[i - 1].total >= fb.standings[i].total);
    const me = fb.standings.find((e) => e.me);
    assert.equal(me.total, fs.total);
    assert.equal(fb.advanced, me.rank <= 3);
    assert.equal(step.after.next, fb.advanced ? 'vote' : 'end');
    if (!fb.advanced) {
      assert.ok(fb.short >= 1);
      assert.ok(fs.total + fb.short >= fb.standings[2].total);
    }
    // 暫定の上位3組：自分より先の組だけ
    for (const e of fb.provisionalBefore) assert.ok(e.order < step.before.order);
    assert.ok(fb.provisionalBefore.length <= 3);
    if (fb.advanced) {
      assert.equal(step.after.finalists.length, 3);
      assert.ok(step.after.finalists.some((f) => f.me));
    }
  }
  assert.ok(checked >= 20, '決勝まで行く大会が少ない');
});

test('決勝の前の view：自分より先の組だけ点数が出ていて、暫定の上位3組がある', () => {
  const run = findSeed(Dopa, (r) => r.steps.some((s) => s.after.phase === 'practice' && s.after.round === 'final' && s.after.order >= 5));
  const step = run.steps.find((s) => s.after.phase === 'practice' && s.after.round === 'final');
  const v = E.view(step.after);
  assert.equal(v.final.board.length, 10);
  for (const e of v.final.board) assert.equal(e.performed, e.order < v.final.order);
  assert.equal(v.final.top.length, Math.min(3, v.final.order - 1));
  assert.equal(v.final.scores, null);
  assert.ok(v.outlook && ['high', 'even', 'hard'].includes(v.outlook.key));
});

// ---------------------------------------------------------------------------
// 最終決戦（企画書5節「最終決戦の票」）
// ---------------------------------------------------------------------------
test('最終決戦：票は7、3組のどれかに入る。いちばん多い組が優勝（同数なら決勝の合計点）', () => {
  let checked = 0;
  for (let seed = 1; seed <= 1500 && checked < 30; seed += 1) {
    const { steps, state } = playToEnd(Dopa, { seed });
    const step = steps.find((s) => s.events.some((e) => e.type === 'votes'));
    if (!step) continue;
    checked += 1;
    const ev = step.events.find((e) => e.type === 'votes');
    assert.equal(ev.votes.length, 7);
    assert.equal(ev.counts.reduce((a, b) => a + b, 0), 7);
    assert.equal(ev.entries.length, 3);
    for (const v of ev.votes) {
      assert.ok(v.to >= 0 && v.to < 3);
      assert.equal(v.scores.length, 3);
      assert.equal(v.scores[v.to], Math.max(...v.scores));
      assert.equal(typeof v.title, 'string');
    }
    const best = Math.max(...ev.counts);
    const tied = ev.entries.map((e, i) => i).filter((i) => ev.counts[i] === best);
    const winner = tied.sort((a, b) => ev.entries[b].finalTotal - ev.entries[a].finalTotal)[0];
    assert.equal(ev.winner, winner);
    assert.equal(ev.won, !!ev.entries[winner].me);
    assert.equal(state.outcome.won, ev.won);
    assert.equal(state.outcome.place, ev.place);
  }
  assert.ok(checked >= 10);
});

// ---------------------------------------------------------------------------
// 見込み（企画書9節 U9）
// ---------------------------------------------------------------------------
test('見込み：予選は出来の分布から正確に出し、高い／五分／厳しい のどれか', () => {
  const s = practice(4);
  const o = E.outlook(s);
  const base = Dopa.rules.prelimBase(s.abilities);
  let p = 0;
  for (const t of config.performReel.tiers) if (base + t.delta >= config.rounds[0].border) p += t.prob;
  assert.ok(Math.abs(o.p - p) < 1e-9);
  assert.ok(['high', 'even', 'hard'].includes(o.key));
  // 能力が高ければ高い、低ければ厳しい
  const strong = Object.assign({}, s, { abilities: { neta: 90, talk: 90, hana: 90 } });
  const weak = Object.assign({}, s, { abilities: { neta: 5, talk: 5, hana: 5 } });
  assert.equal(E.outlook(strong).key, 'high');
  assert.equal(E.outlook(weak).key, 'hard');
  assert.equal(E.view(strong).outlook.label, '高い');
  // 舞台が終わったら出さない
  const done = E.apply(E.apply(s, { type: 'pick', index: 0 }).state, { type: 'perform' }).state;
  assert.equal(E.view(done).outlook, null);
});

// ---------------------------------------------------------------------------
// 結果・解放（企画書2節5・3節）
// ---------------------------------------------------------------------------
test('結果：到達ラウンド・点数・文面がそろい、文面に URL とハッシュタグがない', () => {
  for (let seed = 1; seed <= 300; seed += 1) {
    const { state, events } = playToEnd(Dopa, { seed });
    const over = events.filter((e) => e.type === 'tournamentOver');
    assert.equal(over.length, 1);
    const v = E.view(state);
    assert.equal(v.phase, 'result');
    assert.ok(v.result.reachedLabel);
    assert.ok(v.result.shareText.includes(state.combo.name));
    assert.ok(!/https?:|#/.test(v.result.shareText));
    if (!v.result.won && v.result.reached !== 'vote') assert.ok(v.result.short >= 1);
  }
});

test('解放：決勝に進んだらコント漫才、優勝したらダブルボケ。もう解放したものは出さない', () => {
  const fin = findSeed(Dopa, (r) => r.state.history.some((h) => h.kind === 'final') && !r.state.outcome.won);
  const ev1 = fin.events.filter((e) => e.type === 'typeUnlocked').map((e) => e.combo);
  assert.deepEqual(ev1, ['konto']);
  const win = findSeed(Dopa, (r) => r.state.outcome.won);
  assert.deepEqual(win.events.filter((e) => e.type === 'typeUnlocked').map((e) => e.combo), ['konto', 'double']);
  const again = playToEnd(Dopa, { seed: win.seed, unlocked: ['shabekuri', 'konto', 'double'], combo: 'shabekuri' });
  assert.deepEqual(again.events.filter((e) => e.type === 'typeUnlocked'), []);
  const lost = findSeed(Dopa, (r) => r.state.outcome.reached === 'r1');
  assert.deepEqual(lost.events.filter((e) => e.type === 'typeUnlocked'), []);
});

test('モード：接待は伸びの特大以上と出来の大ウケ以上が当たりやすく、合計は1', () => {
  const normal = config.modes[0];
  const easy = config.modes[1];
  for (const reel of [config.growthReel, config.performReel]) {
    const pn = Dopa.slot.probabilities(reel, normal);
    const pe = Dopa.slot.probabilities(reel, easy);
    assert.ok(Math.abs(pe.reduce((a, r) => a + r.prob, 0) - 1) < 1e-9);
    const from = reel.tiers.findIndex((t) => t.key === reel.boostFrom);
    let hn = 0;
    let he = 0;
    for (let i = from; i < reel.tiers.length; i += 1) {
      hn += pn[i].prob;
      he += pe[i].prob;
    }
    assert.ok(he > hn);
  }
});
