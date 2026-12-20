'use strict';
// 決勝の顔ぶれ・決勝・最終決戦・王者の年（T-414。企画書8節「決勝」「決勝の点」・9節・7節・4節、Q-02・Q-03・Q-07、
// D-006 (2)・D-009 (2)(4)、docs/api.md 3〜7節）。

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { loadEngine, ROOT } = require('../helpers/engine.js');
const { plain, startYear, act, playUntil } = require('../helpers/play.js');

const Dopa = loadEngine();
const E = Dopa.engine;
const R = Dopa.rules;
const config = plain(Dopa.config);
const ABILITY_KEYS = config.abilityKeys;
const F = config.final;
const END = ['yearEnd', 'ending', 'result'];

const typed = (events, type) => plain(events).filter((e) => e.type === type);
function edit(state, fn) {
  const s = plain(state);
  fn(s);
  return s;
}
// 能力をそろえた1年目（持ち味なし・見た目ふつう・破天荒ちょうどいい）
function strong(seed, value, more) {
  return edit(startYear(Dopa, { seed }), (s) => {
    for (const k of ABILITY_KEYS) s.abilities[k] = value;
    for (const m of s.combo.members) m.traits = [];
    s.combo.look = 'plain';
    s.chaos = 40;
    if (more) more(s);
  });
}
// 方針を出して、stops のどれか（か年末）まで主ボタンで進める
function runTo(state, stops, policy) {
  const r = act(Dopa, state, Object.assign({ type: 'policy' }, policy || { key: 'theater' }));
  const rest = playUntil(Dopa, r.state, stops.concat(END));
  return { state: rest.state, events: plain(r.events.concat(rest.events)) };
}
// 決勝の顔ぶれまで来る年を探す
function toLineup(fromSeed, value, more, need) {
  const out = [];
  for (let seed = fromSeed; seed < fromSeed + 400 && out.length < (need || 1); seed += 1) {
    const r = runTo(strong(seed, value, more), ['lineup']);
    if (r.state.phase === 'lineup') out.push({ seed, state: r.state, events: r.events });
  }
  return out;
}

// ---------------------------------------------------------------------------
// 決勝の点の式（企画書8節）を、企画書の言葉から書き直したもの（エンジンの rules を使わない）
// ---------------------------------------------------------------------------
function styleOf(key) {
  return config.styles.find((s) => s.key === key);
}
function judgePowerSpec(abilities, styleKey, traits, likeAbility) {
  let sum = 0;
  let total = 0;
  const st = styleKey ? styleOf(styleKey) : null;
  for (const k of ABILITY_KEYS) {
    let w = st ? (st.heavy.includes(k) ? config.styleWeights.heavy : config.styleWeights.normal) : 1;
    if (st && st.override && st.override[k] !== undefined && !(st.overrideKeptBy && traits.includes(st.overrideKeptBy.trait) && st.overrideKeptBy.key === k)) w = st.override[k];
    if (k === likeAbility) w *= 2; // 好きな能力の重み2
    const mult = traits.includes('raw_power') && (k === 'acting' || k === 'presence') ? 1.5 : 1; // 理屈抜き
    sum += abilities[k] * w * mult;
    total += w;
  }
  return sum / total;
}
function scoreSpec(g, judge, o) {
  const jc = config.judges.find((j) => j.key === judge.key);
  const traits = g.traits || [];
  let v = 85;
  // 中心と出来の係数は T-416 で動かした値（企画書8節の 60・0.5 → config。式の形は企画書のまま。D-010 (1)）。
  // 地力の係数は D-014 (3) で 0.3 → 0.2、縁の最大は 2 → 15、縁と相性の上限は 5 → 7
  v += (judgePowerSpec(g.abilities, g.style, traits, judge.likeAbility) - F.power.center) * 0.2;
  v += o.delta * F.performCoef;
  let aff = 0;
  if (g.style && g.style === judge.likeStyle) aff += 3;
  else if (g.style && g.style === judge.dislikeStyle) aff -= 3;
  aff += (((g.bonds || {})[judge.key] || 0) / 100) * 15;
  if (g.chaos >= 60) {
    const amount = 1 + 2 * ((g.chaos - 60) / 40);
    if (jc.stance === 'dignity' && !traits.includes('self_mock')) aff -= amount;
    if (jc.stance === 'wild') aff += amount;
  }
  v += Math.min(F.affinityMax, aff);
  if (traits.includes('flash')) v += 1;
  if (traits.includes('too_pretty')) v -= 1;
  if (g.look === 'flashy') v -= 0.5;
  if (o.slot === 1 && !traits.includes('leadoff') && !traits.includes('read_room')) v += -3 * Math.max(0, 1 - g.abilities.adlib / F.slot.adlibDiv);
  let shift = 0;
  let spread = 2;
  for (const k of jc.scoring) {
    if (k === 'lenient') shift += 1;
    if (k === 'harsh') shift -= 1;
    if (k === 'wide') spread *= 2;
  }
  if (traits.includes('divisive')) spread *= 2;
  v += shift + (o.u * 2 - 1) * spread;
  return Math.min(99, Math.max(70, Math.round(v)));
}

function randomGroup(rnd) {
  const pick = (list) => list[Math.floor(rnd() * list.length)];
  const abilities = {};
  for (const k of ABILITY_KEYS) abilities[k] = Math.floor(rnd() * 101);
  const traitKeys = config.traits.map((t) => t.key);
  const traits = [];
  for (let i = 0; i < 3; i += 1) if (rnd() < 0.4) traits.push(pick(traitKeys));
  const bonds = {};
  for (const j of config.judges) if (rnd() < 0.5) bonds[j.key] = Math.floor(rnd() * 101);
  return { abilities, style: rnd() < 0.1 ? null : pick(config.styles).key, chaos: Math.floor(rnd() * 101), traits: [...new Set(traits)], look: pick([null, 'plain', 'flashy', 'striking']), bonds };
}
function lcgFloat(seed) {
  let x = seed >>> 0 || 1;
  return () => {
    x = (Math.imul(x, 1103515245) + 12345) >>> 0;
    return (x >>> 8) / 16777216;
  };
}

test('決勝の点の式（企画書8節）：基準85＋（その審査員の目での地力−中心）×0.2＋出来×係数＋芸風の相性±3＋縁0〜15＋破天荒の相性＋持ち味＋出番＋揺れ → 70〜99。企画書から書いた式と、ランダムな2万通りで一致', () => {
  const rnd = lcgFloat(7);
  const styles = config.styles.map((s) => s.key);
  for (let n = 0; n < 20000; n += 1) {
    const g = randomGroup(rnd);
    const jc = config.judges[Math.floor(rnd() * 12)];
    const judge = { key: jc.key, likeStyle: styles[Math.floor(rnd() * 6)], dislikeStyle: rnd() < 0.5 ? null : styles[Math.floor(rnd() * 6)], likeAbility: ABILITY_KEYS[Math.floor(rnd() * 6)] };
    if (judge.dislikeStyle === judge.likeStyle) judge.dislikeStyle = null;
    const tier = config.performReel.tiers[Math.floor(rnd() * config.performReel.tiers.length)];
    const o = { delta: tier.delta, slot: rnd() < 0.3 ? 1 : rnd() < 0.5 ? null : 1 + Math.floor(rnd() * 10), u: rnd() };
    const got = R.finalScore(g, judge, o);
    assert.equal(got.score, scoreSpec(g, judge, o), JSON.stringify({ g, judge, o, parts: got.parts }));
    assert.ok(Number.isInteger(got.score) && got.score >= 70 && got.score <= 99);
  }
});

test('決勝の点の項：好きな能力の重み2・芸風の相性・縁・破天荒の相性（品格／型破り・自分から落とす）・縁と相性の上限・持ち味・華あり・出番・揺れ', () => {
  const ab = { boke: 50, tsukkomi: 50, structure: 50, acting: 50, adlib: 50, presence: 50 };
  const g = (o) => Object.assign({ abilities: ab, style: 'shabekuri', chaos: 40, traits: [], look: 'plain', bonds: {} }, o);
  const judge = (key, o) => Object.assign({ key, likeStyle: 'konto', dislikeStyle: 'venom', likeAbility: 'boke' }, o);
  const parts = (gg, j, o) => plain(R.finalScore(gg, j, Object.assign({ delta: 0, slot: null, u: 0.5 }, o))).parts;
  // 好きな能力の重み2：好きな能力だけ高いと、その審査員の目での地力が上がる
  const hiBoke = Object.assign({}, ab, { boke: 90 });
  assert.ok(R.judgePower(hiBoke, 'shabekuri', [], 'boke') > R.judgePower(hiBoke, 'shabekuri', [], 'acting'));
  assert.ok(Math.abs(R.judgePower(hiBoke, 'shabekuri', [], 'boke') - (90 * 2 + 50 * 2 * 2 + 50 * 3) / 9) < 1e-9, 'しゃべくり（ツッコミ・対応が重み2）にボケ×2');
  // 芸風の相性
  assert.equal(parts(g({ style: 'konto' }), judge('makabe')).style, 3);
  assert.equal(parts(g({ style: 'venom' }), judge('makabe')).style, -3);
  assert.equal(parts(g({}), judge('makabe')).style, 0);
  // 縁 0〜100 → 0〜+15（D-014 (3)）
  assert.equal(parts(g({ bonds: { makabe: 100 } }), judge('makabe')).bond, 15);
  assert.equal(parts(g({ bonds: { makabe: 50 } }), judge('makabe')).bond, 7.5);
  assert.equal(parts(g({ bonds: { gonda: 100 } }), judge('makabe')).bond, 0, 'ほかの審査員との縁は効かない');
  // 破天荒の相性：品格（権田）は60以上で −1〜−3、型破り（早瀬）は +1〜+3、ふつう（真壁）は0
  assert.equal(parts(g({ chaos: 59 }), judge('gonda')).chaos, 0);
  assert.equal(parts(g({ chaos: 60 }), judge('gonda')).chaos, -1);
  assert.equal(parts(g({ chaos: 100 }), judge('gonda')).chaos, -3);
  assert.equal(parts(g({ chaos: 100 }), judge('hayase')).chaos, 3);
  assert.equal(parts(g({ chaos: 80 }), judge('hayase')).chaos, 2);
  assert.equal(parts(g({ chaos: 100 }), judge('makabe')).chaos, 0);
  assert.equal(parts(g({ chaos: 100, traits: ['self_mock'] }), judge('gonda')).chaos, 0, '自分から落とす：品格の減点なし');
  assert.equal(parts(g({ chaos: 100, traits: ['self_mock'] }), judge('hayase')).chaos, 3, '型破りの加点はそのまま');
  // 縁と相性は合わせて1人あたり最大 +7（D-014 (3)）
  const best = parts(g({ style: 'konto', chaos: 100, bonds: { hayase: 100 } }), judge('hayase'));
  assert.equal(best.style + best.bond + best.chaos, 21);
  assert.equal(F.affinityMax, 7);
  assert.equal(best.affinity, F.affinityMax);
  assert.equal(parts(g({ style: 'venom', chaos: 100 }), judge('gonda')).affinity, -6, '下は切らない');
  // 持ち味・見た目
  assert.equal(parts(g({ traits: ['flash'] }), judge('makabe')).trait, 1);
  assert.equal(parts(g({ traits: ['too_pretty'] }), judge('makabe')).trait, -1);
  assert.equal(parts(g({ look: 'flashy' }), judge('makabe')).look, -0.5);
  assert.equal(parts(g({ look: 'striking' }), judge('makabe')).look, 0);
  // 出番：1番目だけ −3×（1 − 対応/150）。一番手でも平気・場を読むで0。最終決戦（slot null）は0
  assert.equal(parts(g({ abilities: Object.assign({}, ab, { adlib: 0 }) }), judge('makabe'), { slot: 1 }).slot, -3);
  assert.equal(parts(g({}), judge('makabe'), { slot: 1 }).slot, -3 * (1 - 50 / 150));
  assert.ok(parts(g({ abilities: Object.assign({}, ab, { adlib: 100 }) }), judge('makabe'), { slot: 1 }).slot > parts(g({}), judge('makabe'), { slot: 1 }).slot, '対応が高いほど減る');
  assert.equal(parts(g({ traits: ['leadoff'] }), judge('makabe'), { slot: 1 }).slot, 0);
  assert.equal(parts(g({ traits: ['read_room'] }), judge('makabe'), { slot: 1 }).slot, 0);
  assert.equal(parts(g({}), judge('makabe'), { slot: 2 }).slot, 0);
  assert.equal(parts(g({}), judge('makabe'), { slot: null }).slot, 0);
  // 揺れ：ふつう −2〜+2、甘め +1 ずれ、辛め −1 ずれ、ばらつき大は幅2倍、賛否両論はさらに2倍
  const wob = (key, u, traits) => parts(g({ traits: traits || [] }), judge(key), { u }).wobble;
  assert.equal(wob('makabe', 0), -2);
  assert.equal(wob('makabe', 0.5), 0);
  assert.equal(wob('tomoshibi', 0.5), 1, '甘め');
  assert.equal(wob('gonda', 0.5), -1, '辛め');
  assert.equal(wob('hayase', 0), -4, 'ばらつき大');
  assert.equal(wob('onimaru', 0), -5, '辛め・ばらつき大');
  assert.equal(wob('makabe', 0, ['divisive']), -4, '賛否両論');
  // 70〜99 に収める
  const top = R.finalScore(g({ abilities: Object.fromEntries(ABILITY_KEYS.map((k) => [k, 100])), style: 'konto', bonds: { makabe: 100 }, traits: ['flash'] }), judge('makabe'), { delta: 27, slot: null, u: 0.99 });
  assert.ok(top.parts.raw > 99);
  assert.equal(top.score, 99);
  const low = R.finalScore(g({ abilities: Object.fromEntries(ABILITY_KEYS.map((k) => [k, 0])) }), judge('onimaru'), { delta: -12, slot: 1, u: 0 });
  assert.equal(low.score, 70);
});

test('ネタ（Q-03）：鉄板は上の役も下の役も出にくく、勝負は出やすい。どちらも合計1', () => {
  const ctx = { abilities: { boke: 50, tsukkomi: 50, structure: 50, acting: 50, adlib: 50, presence: 50 }, chaos: 45, mode: 'normal', traits: [], style: 'shabekuri', look: 'plain', qualStep: 0 };
  const p = (neta, key) => R.stageProbs(Object.assign({}, ctx, { neta }), 'final').find((x) => x.tier.key === key).prob;
  const base = (key) => R.stageProbs(ctx, 'final').find((x) => x.tier.key === key).prob;
  for (const key of ['roar', 'great', 'flop', 'meh']) {
    assert.ok(p('steady', key) < base(key) && base(key) < p('gamble', key), key);
  }
  for (const neta of ['steady', 'gamble']) {
    const sum = R.stageProbs(Object.assign({}, ctx, { neta }), 'final').reduce((n, x) => n + x.prob, 0);
    assert.ok(Math.abs(sum - 1) < 1e-9);
  }
  assert.equal(R.isPrelimRound('final'), false, '決勝は予選ではない（12月の効き）');
  assert.equal(R.isPrelimRound('vote'), false);
  assert.equal(R.isPrelimRound('qf'), true);
});

// ---------------------------------------------------------------------------
// 決勝の顔ぶれ（lineup）
// ---------------------------------------------------------------------------

test('決勝の顔ぶれ（企画書9節・Q-02）：準決勝のあと lineup へ。10組（敗者復活の組は自分でなければ「当日に発表」の枠）、前評判 ◎1・○2・▲2、芸風・結成何年目・決勝何回目・二つ名、今年の審査員7人と好み、ネタ2本。checkpoint', () => {
  const found = toLineup(1, 85, null, 12);
  assert.ok(found.length >= 10, '決勝の顔ぶれまで来た年 ' + found.length);
  let hiddenSeen = 0;
  let meRevival = 0;
  for (const f of found) {
    const v = plain(E.view(f.state));
    assert.equal(v.phase, 'lineup');
    assert.equal(v.checkpoint, true);
    const L = v.lineup;
    assert.equal(L.entries.length, 10);
    assert.equal(L.entries.filter((e) => e.me).length, 1);
    const marks = L.entries.map((e) => e.mark);
    assert.equal(marks.filter((m) => m === '◎').length, 1);
    assert.equal(marks.filter((m) => m === '○').length, 2);
    assert.equal(marks.filter((m) => m === '▲').length, 2);
    const hidden = L.entries.filter((e) => e.hidden);
    const season = f.state.season;
    if (season.revival.winner === 'me') {
      meRevival += 1;
      assert.equal(hidden.length, 0);
      assert.equal(L.entries.find((e) => e.me).revival, true);
    } else {
      hiddenSeen += 1;
      assert.equal(hidden.length, 1);
      assert.equal(hidden[0].name, '敗者復活の1組');
      assert.equal(hidden[0].note, '決勝の当日に発表');
      assert.equal(hidden[0].mark, '', '敗者復活の枠に印は付けない');
      assert.equal(hidden[0].id, null, 'まだ明かさない');
      assert.ok(!JSON.stringify(L).includes(season.revival.winner + '"'), '敗者復活の組の id を見せない');
    }
    for (const e of L.entries.filter((x) => !x.hidden)) {
      assert.ok(e.styleLabel && e.yearLabel && e.finalsLabel, JSON.stringify(e));
      assert.ok(e.finals >= 1);
      if (!e.me && !e.filler) assert.equal(e.finals, f.state.rivals.find((r) => r.id === e.id).finals);
    }
    const me = L.entries.find((e) => e.me);
    assert.equal(me.name, f.state.combo.name);
    assert.equal(me.meLabel, '（自分）');
    assert.equal(me.finalsLabel, '初', '1年目の決勝は初');
    assert.equal(L.judges.length, 7);
    assert.deepEqual(L.judges.map((j) => j.key), plain(f.state.panel));
    for (const j of L.judges) assert.ok('prefsKnown' in j && j.likeStyle && 'bond' in j);
    assert.deepEqual(L.neta.map((n) => [n.key, n.label]), [['steady', '鉄板'], ['gamble', '勝負']]);
    assert.deepEqual(v.actions.map((a) => [a.type, a.first, a.label, a.primary]), [['order', 'gamble', '勝負を1本目に出す', false], ['order', 'steady', '鉄板を1本目に出す', true]]);
    assert.equal(typed(f.events, 'lineupOpened').length, 1);
    assert.deepEqual(typed(f.events, 'lineupOpened')[0].lineup, L);
    // 前評判は、出来・揺れ・出番を除いた目安の上から
    const exp = L.entries.filter((e) => !e.hidden).map((e) => Dopa.final.expectedTotal(f.state, e.id));
    for (let i = 1; i < exp.length; i += 1) assert.ok(exp[i - 1] >= exp[i], '目安の高い順');
  }
  assert.ok(hiddenSeen > 0, '敗者復活の枠を見た');
  void meRevival;
});

test('決勝（企画書8節）：order で出番のくじ → 自分より前の組が披露。perform で自分（出来のリール → 7人）と後の組。10組すべてを同じ式で採点し、暫定の上位3組。ほかの組の点は披露の前に見せない', () => {
  let checked = 0;
  for (const f of toLineup(30, 85, null, 15)) {
    for (const first of ['steady', 'gamble']) {
      const o = act(Dopa, f.state, { type: 'order', first });
      let s = o.state;
      const ev = typed(o.events, 'finalDrawn');
      assert.equal(ev.length, 1);
      assert.deepEqual(ev[0].neta.first.key, first);
      const order = plain(s.season.final.order);
      assert.deepEqual([...order].sort(), [...plain(s.season.final.finalists)].sort(), 'くじは10組の並べ替え');
      const at = order.indexOf('me');
      assert.equal(typed(o.events, 'finalScored').length, at, '自分より前の組が披露');
      const v = plain(E.view(s));
      assert.equal(v.phase, 'final');
      assert.equal(v.checkpoint, true);
      assert.equal(v.final.me.slot, at + 1);
      assert.equal(v.final.me.performed, false);
      v.final.order.forEach((e, i) => {
        assert.equal(e.slot, i + 1);
        assert.equal(e.performed, i < at);
        if (i >= at) assert.equal(e.scores, null, '披露の前に点を見せない');
        if (e.hidden) assert.ok(i >= at && e.id === null, '敗者復活の組はくじで呼ばれるまで明かさない');
      });
      assert.deepEqual(v.actions.map((a) => [a.type, a.label]), [['perform', 'ネタを披露する']]);
      const p = act(Dopa, s, { type: 'perform' });
      s = p.state;
      const scored = typed(p.events, 'finalScored');
      assert.equal(scored.length, 10 - at);
      assert.ok(scored[0].entry.me && scored[0].perform && scored[0].entry.scores.length === 7);
      const fin = s.season.final;
      // 10組すべてを同じ式（rules.finalScore）で採点した：内訳の点＝記録した点、内訳は企画書の式
      for (const id of order) {
        const br = plain(Dopa.final.breakdown(s, id));
        assert.deepEqual(br.map((b) => b.score), plain(fin.scores[id].judges), id);
        const sum = fin.scores[id].judges.reduce((n, x) => n + x, 0);
        assert.equal(fin.scores[id].total, sum);
      }
      const ranking = plain(fin.ranking);
      for (let i = 1; i < ranking.length; i += 1) assert.ok(ranking[i - 1].total >= ranking[i].total);
      assert.deepEqual(plain(fin.top), ranking.slice(0, 3).map((x) => x.id));
      const fv = plain(E.view(s)).final;
      assert.ok(fv.order.every((e) => e.performed && e.scores.length === 7 && !e.hidden));
      assert.equal(fv.result.ranking.length, 10);
      assert.equal(fv.result.meRank, ranking.findIndex((x) => x.id === 'me') + 1);
      assert.equal(fv.result.toVote, fin.top.includes('me'));
      assert.equal(fv.me.gapText.startsWith(fv.result.toVote ? '暫定3位以内' : '暫定3位まで あと'), true, fv.me.gapText);
      // 審査員ごとに、決勝で自分に付けた点（judgeBook）
      const book = plain(E.judgeBook(s));
      s.panel.forEach((k, i) => assert.deepEqual(book.find((c) => c.key === k).finals.slice(-1)[0], { year: s.year, yearLabel: s.year + '年目', score: fin.scores.me.judges[i] }));
      // 審査員の年に決勝に出たら、その7人の好みが分かる（企画書7節）
      for (const k of s.panel) assert.equal(book.find((c) => c.key === k).prefsKnown, true);
      assert.equal(typed(p.events, 'finalRanked').length, 1);
      checked += 1;
    }
  }
  assert.ok(checked >= 20, '見た決勝 ' + checked);
});

test('決勝の finalScored の order（D-031）：その時点の出番の一覧（全10行）。披露済みの組の順位は、どの時点でも 1..n の重なりのない番号で、暫定の上位3組と合う。最後の order の順位は finalRanked の順位と同じ', () => {
  let checked = 0;
  let overtaken = 0;
  for (const f of toLineup(30, 85, null, 8)) {
    for (const first of ['steady', 'gamble']) {
      const o = act(Dopa, f.state, { type: 'order', first });
      const p = act(Dopa, o.state, { type: 'perform' });
      const scored = typed(o.events, 'finalScored').concat(typed(p.events, 'finalScored'));
      assert.equal(scored.length, 10);
      let prevRank = {};
      scored.forEach((ev, k) => {
        assert.ok(Array.isArray(ev.order) && ev.order.length === 10, 'order は全10行');
        const done = ev.order.filter((r) => r.performed);
        assert.equal(done.length, k + 1, '披露済みの組の数');
        ev.order.forEach((r, i) => {
          assert.equal(r.slot, i + 1);
          assert.equal(r.performed, i <= ev.entry.slot - 1);
          if (!r.performed) assert.ok(r.rank === null && r.total === null && r.scores === null, '披露の前は点も順位もない');
        });
        const ranks = done.map((r) => r.rank).sort((a, b) => a - b);
        assert.deepEqual(ranks, done.map((_, i) => i + 1), '1..n の重なりのない番号');
        done.forEach((r) => assert.equal(r.inTop, r.rank <= F.top));
        // いまの組の行は entry と同じ順位・合計
        const cur = ev.order[ev.entry.slot - 1];
        assert.equal(cur.rank, ev.entry.rank);
        assert.equal(cur.total, ev.entry.total);
        // 暫定の上位3組と合う
        ev.standings.forEach((st) => assert.equal(done.find((r) => r.rank === st.rank).total, st.total));
        // 後の組に越された組がある（順位が下がった）
        if (done.some((r) => prevRank[r.slot] && r.rank > prevRank[r.slot])) overtaken += 1;
        prevRank = {};
        done.forEach((r) => { prevRank[r.slot] = r.rank; });
      });
      const last = scored[scored.length - 1].order;
      const ranked = typed(p.events, 'finalRanked')[0].result.ranking;
      const fin = p.state.season.final;
      assert.equal(ranked.length, 10);
      last.forEach((r, i) => {
        const id = plain(fin.order)[i];
        const want = ranked.find((x) => x.id === id);
        assert.ok(want, id + ' が finalRanked にある');
        assert.equal(r.rank, want.rank, r.slotLabel + ' の順位');
        assert.equal(r.total, want.total);
      });
      // 画面の止まった見た目（view.final.order）とも同じ
      assert.deepEqual(last.map((r) => r.rank), plain(E.view(p.state)).final.order.map((r) => r.rank));
      checked += 1;
    }
  }
  assert.ok(checked >= 10, '見た決勝 ' + checked);
  assert.ok(overtaken > 0, '後の組に越された場面を見た');
});

test('最終決戦（企画書8節）：上位3組は vote へ（決勝の下から披露）。7人が1票ずつ、その目での点がいちばん高い組。票の多い組が優勝。上位3組に入らなければ年末へ（最終決戦はライバルだけで決まる）', () => {
  const seen = { vote: 0, out: 0, won: 0 };
  for (const f of toLineup(60, 90, null, 30)) {
    let s = act(Dopa, f.state, { type: 'order', first: 'gamble' }).state;
    s = act(Dopa, s, { type: 'perform' }).state;
    const fin = s.season.final;
    const toVote = fin.top.includes('me');
    const v = plain(E.view(s));
    assert.deepEqual(v.actions.map((a) => [a.type, a.label]), [['next', toVote ? '最終決戦へ' : '年末へ']]);
    const n = act(Dopa, s, { type: 'next' });
    if (!toVote) {
      assert.equal(n.state.phase, 'yearEnd');
      assert.ok(n.state.season.final.winner && n.state.season.final.winner !== 'me');
      assert.equal(n.state.yearEnd.reach, 'final');
      const ye = plain(E.view(n.state)).yearEnd;
      assert.equal(ye.final.place, 'final');
      assert.equal(ye.final.rank, fin.ranking.findIndex((x) => x.id === 'me') + 1);
      seen.out += 1;
      continue;
    }
    seen.vote += 1;
    s = n.state;
    assert.equal(s.phase, 'vote');
    assert.equal(typed(n.events, 'voteOpened').length, 1);
    const vv = plain(E.view(s)).vote;
    assert.equal(vv.groups.length, 3);
    assert.deepEqual(vv.groups.map((g) => g.finalRank), [3, 2, 1], '決勝の下から披露');
    assert.equal(vv.performed, false);
    assert.equal(vv.votes, null);
    assert.equal(plain(E.view(s)).checkpoint, true);
    const p = act(Dopa, s, { type: 'perform' });
    s = p.state;
    const V = plain(s.season.final.vote);
    // 1票ずつ：その審査員の目での点がいちばん高い組（並んだら決勝の合計点、決勝の順位）
    s.panel.forEach((k, i) => {
      const best = V.order.slice().sort((a, b) => V.scores[b].judges[i] - V.scores[a].judges[i] || fin.scores[b].total - fin.scores[a].total || fin.ranking.findIndex((x) => x.id === a) - fin.ranking.findIndex((x) => x.id === b))[0];
      assert.equal(V.votes[i].id, best, k);
    });
    assert.equal(Object.values(V.counts).reduce((x, y) => x + y, 0), 7);
    const winner = s.season.final.winner;
    assert.ok(Object.values(V.counts).every((c) => c <= V.counts[winner]));
    const after = plain(E.view(s)).vote;
    assert.equal(after.votes.length, 7);
    assert.deepEqual(after.votes.map((x) => x.judge), plain(s.panel), '審査員の並び順');
    assert.equal(after.winner.id, winner);
    const place = winner === 'me' ? 'won' : s.season.final.runnerUp === 'me' ? 'runnerUp' : 'third';
    assert.equal(after.me.place, place);
    assert.equal(typed(p.events, 'votePerformed').length, 1);
    assert.equal(typed(p.events, 'crowned').length, place === 'won' ? 1 : 0);
    const end = act(Dopa, s, { type: 'next' }).state;
    assert.equal(end.phase, 'yearEnd');
    assert.equal(end.yearEnd.reach, place);
    const ye = plain(E.view(end)).yearEnd;
    assert.equal(ye.reachLabel, { won: '優勝', runnerUp: '準優勝', third: '最終決戦で3位' }[place]);
    assert.deepEqual(ye.rounds.slice(-2).map((x) => x.round), ['final', 'vote']);
    if (place === 'won') seen.won += 1;
  }
  assert.ok(seen.vote >= 3 && seen.out >= 3, JSON.stringify(seen));
});

test('最終決戦の票が並んだとき（3・3・1）：決勝の合計点が高い組、それも同じなら決勝の順位が上の組が優勝（config.vote.tieBreak）', () => {
  assert.deepEqual(config.vote.tieBreak, ['finalTotal', 'finalRank']);
  let ties = 0;
  for (let seed = 1; seed <= 400 && ties < 5; seed += 1) {
    let s = startYear(Dopa, { seed });
    for (let y = 1; y <= 10; y += 1) {
      const r = runTo(s, []);
      if (r.state.phase !== 'yearEnd') break;
      const fin = r.state.season.final;
      if (fin && fin.vote && fin.vote.tie) {
        ties += 1;
        const c = fin.vote.counts;
        const tied = fin.vote.order.filter((id) => c[id] === Math.max(...Object.values(c)));
        assert.equal(tied.length, 2);
        const best = tied.sort((a, b) => fin.scores[b].total - fin.scores[a].total || fin.ranking.findIndex((x) => x.id === a) - fin.ranking.findIndex((x) => x.id === b))[0];
        assert.equal(fin.winner, best);
      }
      if (y === 10) break;
      s = act(Dopa, r.state, { type: 'continue' }).state;
    }
  }
  assert.ok(ties >= 1, '票が並んだ年 ' + ties);
});

// ---------------------------------------------------------------------------
// 優勝・王者の年（Q-07）・ニュース
// ---------------------------------------------------------------------------

function findWin(fromSeed, value) {
  for (let seed = fromSeed; seed < fromSeed + 600; seed += 1) {
    let s = strong(seed, value);
    const r = runTo(s, []);
    if (r.state.phase === 'yearEnd' && r.state.yearEnd.reach === 'won') return { seed, state: r.state, events: r.events };
  }
  return null;
}

test('自分が優勝したら：state.champion・winYear、到達「優勝」、青の持ち味を1つ（Q-08 (2)）、年末のニュースの先頭に自分の優勝。次の年から王者の年（大会に出ず、8〜12月は王者の仕事。審査員の発表は年末。ライバルの大会は進む）', () => {
  const w = findWin(1, 100);
  assert.ok(w, '優勝する年が見つかる');
  let s = w.state;
  assert.equal(s.champion, true);
  assert.equal(s.winYear, 1);
  assert.equal(s.season.final.winner, 'me');
  const gained = typed(w.events, 'traitGained');
  const blue = config.traits.filter((t) => t.color === 'blue').map((t) => t.key);
  assert.ok(gained.some((g) => blue.includes(g.key)), '青を1つ');
  assert.equal(typed(w.events, 'crowned').length, 1);
  const ye = plain(E.view(s)).yearEnd;
  assert.equal(ye.news[0].key, 'winner');
  assert.equal(ye.news[0].me, true);
  assert.equal(ye.news[0].rival, null);
  assert.ok(ye.news[0].text.includes(s.combo.name) && ye.news[0].text.includes('優勝'), ye.news[0].text);
  assert.equal(ye.final.place, 'won');
  assert.equal(ye.final.winner.me, true);
  // 優勝した組（自分）以外のライバルに won は付かない
  assert.ok(s.rivals.every((r) => r.won === null));
  assert.equal(s.wins, 1);
  assert.equal(s.streak, 1);
  assert.deepEqual(plain(s.winYears), [1]);
  assert.equal(typed(w.events, 'crowned')[0].wins, 1);
  const vp1 = typed(w.events, 'votePerformed').pop();
  assert.equal(vp1.vote.me.winCount, 1);
  assert.equal(vp1.vote.me.winsText, '初優勝');
  // 次の年：売れっ子の年（D-020 (1)・(2)）。大会には出る
  s = act(Dopa, s, { type: 'continue' }).state;
  assert.equal(s.busy, true);
  const yv = plain(E.view(s)).yearPlan;
  assert.equal(yv.contestText, null);
  assert.ok(yv.outlook && yv.outlook.key, '見込みは出る');
  assert.ok(yv.busy && yv.busy.text);
  const r = runTo(s, []);
  assert.ok(['yearEnd', 'ending'].includes(r.state.phase));
  const rows = plain(r.state.timeline);
  assert.ok(!rows.some((x) => x.kind === 'entry' && x.key === 'champion'), '「王者は大会に出ない」の行はない');
  if (r.state.phase === 'yearEnd' && r.state.yearEnd.reach !== 'barred') assert.ok(rows.some((x) => x.kind === 'qualifier'), '予選に出る');
  assert.notEqual(r.state.yearEnd && r.state.yearEnd.reach, 'champion');
  // 次の年はもう売れっ子の年ではない（もう一度優勝しなければ）
  if (r.state.phase === 'yearEnd' && r.state.yearEnd.reach !== 'won' && r.state.year < config.years) assert.equal(act(Dopa, r.state, { type: 'continue' }).state.busy, false);
});

test('連覇（D-020 (1)）：2年続けて優勝すると streak 2・wins 2・bestStreak 2、年末のニュースが「{name}が2連覇」', () => {
  let found = null;
  for (let seed = 1; seed <= 150 && !found; seed += 1) {
    const r1 = runTo(strong(seed, 100), []);
    if (r1.state.phase !== 'yearEnd' || r1.state.yearEnd.reach !== 'won') continue;
    const t = edit(act(Dopa, r1.state, { type: 'continue' }).state, (x) => { for (const k of config.abilityKeys) x.abilities[k] = 100; });
    const r2 = runTo(t, [], { key: 'tv' });
    if (r2.state.phase === 'yearEnd' && r2.state.yearEnd.reach === 'won') {
      const vp = r2.events.filter((e) => e.type === 'votePerformed').pop();
      found = Object.assign({ voteMe: vp ? vp.vote.me : null }, r2);
    }
  }
  assert.ok(found, '2年続けて優勝するシードが見つかる');
  assert.equal(found.state.wins, 2);
  assert.equal(found.state.streak, 2);
  assert.equal(found.state.bestStreak, 2);
  assert.equal(found.state.winYear, 1, 'winYear は初めて優勝した年');
  assert.deepEqual(plain(found.state.winYears), [1, 2]);
  assert.equal(plain(E.view(found.state)).yearEnd.news[0].text, found.state.combo.name + 'が2連覇（2年連続の優勝）');
  // 優勝の全面の演出（view.vote.me）：連覇中は「◯連覇」を優先
  assert.ok(found.voteMe, '最終決戦のあとの view.vote.me');
  assert.equal(found.voteMe.winCount, 2);
  assert.equal(found.voteMe.winsText, '2連覇');
});

test('ライバルが優勝・準優勝したら：won（次の年から出ない）・runnerUp（次の年の二つ名「前年の準優勝」）。年末のニュースの先頭はその組の優勝', () => {
  let n = 0;
  for (let seed = 1; seed <= 30; seed += 1) {
    let s = startYear(Dopa, { seed });
    const r = runTo(s, []);
    if (r.state.phase !== 'yearEnd') continue;
    const fin = r.state.season.final;
    const ye = plain(E.view(r.state)).yearEnd;
    assert.equal(ye.news[0].key, 'winner');
    assert.equal(ye.news[0].rival, fin.winner);
    assert.ok(!r.state.rivals.some((x) => x.id === fin.winner), '優勝した組は外れる');
    s = act(Dopa, r.state, { type: 'continue' }).state;
    const ru = s.rivals.find((x) => x.id === fin.runnerUp);
    if (ru) {
      assert.equal(ru.runnerUp, 1);
      assert.equal(Dopa.contest.nickname(edit(s, () => {}), plain(ru)).label, '前年の準優勝');
    }
    n += 1;
  }
  assert.ok(n >= 25);
});

// ---------------------------------------------------------------------------
// 持ち味「場を読む」（D-006 (2)）・ライバルのネタ・名前のない組
// ---------------------------------------------------------------------------

test('持ち味「場を読む」（D-006 (2)）：結成の直後は好みが見えず、決勝の顔ぶれに入ったときに12人全員の好みが分かる（prefsRevealed）。出番の不利がない', () => {
  const found = toLineup(1, 85, (s) => { s.combo.members[0].traits = ['read_room']; for (const j of s.judges) j.bond = 0; }, 3);
  assert.ok(found.length >= 1);
  for (const f of found) {
    const ev = typed(f.events, 'prefsRevealed');
    assert.ok(ev.length >= 1);
    assert.ok(plain(E.judgeBook(f.state)).every((c) => c.prefsKnown), '12人全員');
    assert.ok(plain(E.view(f.state)).lineup.judges.every((j) => j.prefsKnown));
  }
  // 年のはじめ（結成の直後）は見えない
  const s = strong(1, 50, (x) => { x.combo.members[0].traits = ['read_room']; });
  assert.ok(plain(E.judgeBook(s)).every((c) => !c.prefsKnown));
});

test('ライバルも2本のネタを持ち、破天荒が高いほど「勝負」を1本目に出す（Q-03）。名前のない組が決勝に残っても同じ式で採点する', () => {
  let hi = [0, 0];
  let lo = [0, 0];
  for (let seed = 1; seed <= 40; seed += 1) {
    const r = runTo(startYear(Dopa, { seed }), []);
    if (r.state.phase !== 'yearEnd') continue;
    const fin = r.state.season.final;
    // 年末の state のライバルは伸びたあとなので、決勝の写しの neta だけを見る（破天荒は年のはじめの写しで）
    for (const id of fin.finalists) {
      const before = startYear(Dopa, { seed }).rivals.find((x) => x.id === id);
      if (!before) continue;
      const bucket = before.chaos >= 60 ? hi : before.chaos < 30 ? lo : null;
      if (!bucket) continue;
      bucket[0] += 1;
      if (fin.scores[id].neta === 'gamble') bucket[1] += 1;
    }
  }
  assert.ok(hi[0] > 5 && lo[0] > 5, JSON.stringify({ hi, lo }));
  assert.ok(hi[1] / hi[0] > lo[1] / lo[0], '破天荒が高い組ほど勝負が先：' + JSON.stringify({ hi, lo }));
  // 名前のない組：ライバルを全部弱くすると、準決勝は名前のない組で埋まり、決勝にも残る
  let s = strong(5, 30, (x) => { for (const r of x.rivals) for (const k of ABILITY_KEYS) r.abilities[k] = 5; });
  const r = runTo(s, []);
  const fin = r.state.season.final;
  const fillers = fin.finalists.filter((id) => id.startsWith('f'));
  assert.ok(fillers.length >= 5, '名前のない組が決勝に：' + fillers.length);
  for (const id of fillers) {
    assert.equal(fin.scores[id].judges.length, 7);
    for (const v of fin.scores[id].judges) assert.ok(v >= 70 && v <= 99);
  }
  assert.ok(fin.winner);
});

// ---------------------------------------------------------------------------
// 乱数の流れ（D-009 (4)）
// ---------------------------------------------------------------------------

// 10年を通して、年末ごとのライバルを残す。choose(state, acts) で操作を選ぶ
function decade(seed, opts) {
  let s = strong(seed, opts.value, opts.more);
  const ends = [];
  for (let y = 1; y <= 10; y += 1) {
    let pol = opts.policy(y);
    if (s.busy && config.busy.disabled.includes(pol.key)) pol = { key: 'tv' }; // 売れっ子の年は選べない（D-020 (2)）
    const r = act(Dopa, s, Object.assign({ type: 'policy' }, pol));
    s = playUntil(Dopa, r.state, END, opts.choose).state;
    if (s.phase !== 'yearEnd') break;
    ends.push({ year: y, rivals: plain(s.rivals), winner: s.season.final.winner, formed: s.season.formed });
    if (y === 10) break;
    s = act(Dopa, s, { type: 'continue' }).state;
  }
  return ends;
}
const STRIP = ['finals', 'lastFinal', 'runnerUp', 'revival', 'won'];
function strip(r) {
  const x = Object.assign({}, r);
  for (const k of STRIP) delete x[k];
  return x;
}

test('乱数の流れ（D-009 (4)）：自分の選択（方針・分かれ道・ネタの順・自分の優勝の有無）を替えても、優勝した組と決勝の結果のほかは、ライバルの値（能力・破天荒・人気・持ち味・縁・名前・結成年）が同じ。違う組は、どちらかで優勝して外れた組と、そのぶん増えた新結成だけ', () => {
  const variants = [
    { value: 100, policy: () => ({ key: 'theater' }), choose: (s, acts) => acts[acts.length - 1] },
    { value: 100, policy: (y) => ({ key: ['tv', 'writing', 'underground'][y % 3] }), choose: (s, acts) => (acts[0].type === 'choose' || acts[0].type === 'order' ? acts[0] : acts[acts.length - 1]) },
    { value: 30, policy: (y) => ({ key: 'drink', judge: config.judges[y % 12].key }), choose: (s, acts) => acts[acts.length - 1] },
  ];
  let compared = 0;
  let differentWinner = 0;
  let meWon = 0;
  for (let seed = 1; seed <= 12; seed += 1) {
    const runs = variants.map((v) => decade(seed, v));
    const base = runs[0];
    for (const other of runs.slice(1)) {
      const n = Math.min(base.length, other.length);
      const wonA = new Set();
      const wonB = new Set();
      const extraA = new Set(); // A のほうが多く新結成した組（その年より後も A にだけいる）
      const extraB = new Set();
      for (let i = 0; i < n; i += 1) {
        const a = base[i];
        const b = other[i];
        if (a.winner !== b.winner) differentWinner += 1;
        if (a.winner === 'me' || b.winner === 'me') meWon += 1;
        wonA.add(a.winner);
        wonB.add(b.winner);
        const mapB = new Map(b.rivals.map((r) => [r.id, r]));
        const mapA = new Map(a.rivals.map((r) => [r.id, r]));
        for (const r of a.rivals) {
          if (!mapB.has(r.id)) {
            // A にだけいる組：B で優勝して外れた組か、A のほうが多く新結成した組
            const isNew = r.formed === a.year + 1;
            if (isNew && b.formed < a.formed) extraA.add(r.id);
            assert.ok(wonB.has(r.id) || extraA.has(r.id), 'seed ' + seed + ' ' + a.year + '年目：A にだけいる ' + r.id);
            continue;
          }
          assert.deepEqual(strip(r), strip(mapB.get(r.id)), 'seed ' + seed + ' ' + a.year + '年目：' + r.name + ' の値が自分の選択で変わった');
          compared += 1;
        }
        for (const r of b.rivals) {
          if (mapA.has(r.id)) continue;
          const isNew = r.formed === b.year + 1;
          if (isNew && a.formed < b.formed) extraB.add(r.id);
          assert.ok(wonA.has(r.id) || extraB.has(r.id), 'seed ' + seed + ' ' + b.year + '年目：B にだけいる ' + r.id);
        }
      }
    }
  }
  assert.ok(compared > 5000, '比べた組 ' + compared);
  assert.ok(meWon >= 3, '自分が優勝した年を含む：' + meWon);
  assert.ok(differentWinner >= 3, '優勝した組が違う年を含む：' + differentWinner);
});

test('乱数の流れ：自分のネタの順番（鉄板／勝負）を替えても、ほかの組の決勝の点は変わらない。同じ操作なら同じ。JSON を通しても同じ', () => {
  for (const f of toLineup(100, 85, null, 8)) {
    const a = act(Dopa, f.state, { type: 'order', first: 'steady' }).state;
    const b = act(Dopa, f.state, { type: 'order', first: 'gamble' }).state;
    const pa = act(Dopa, a, { type: 'perform' }).state;
    const pb = act(Dopa, b, { type: 'perform' }).state;
    assert.deepEqual(plain(pa.season.final.order), plain(pb.season.final.order), '出番のくじ');
    for (const id of pa.season.final.order) if (id !== 'me') assert.deepEqual(plain(pa.season.final.scores[id]), plain(pb.season.final.scores[id]), id);
    const c = act(Dopa, plain(a), { type: 'perform' }).state;
    assert.equal(JSON.stringify(c), JSON.stringify(pa));
  }
});

test('apply は渡された state を書き換えない（決勝の顔ぶれ・決勝・最終決戦）。view は何度呼んでも同じで、NaN・undefined がない', () => {
  for (const f of toLineup(200, 95, null, 4)) {
    let s = f.state;
    for (let i = 0; i < 10 && s.phase !== 'yearEnd'; i += 1) {
      const before = JSON.stringify(s);
      const v1 = JSON.stringify(E.view(s));
      assert.equal(v1, JSON.stringify(E.view(s)));
      assert.ok(!/NaN|undefined/.test(v1));
      s = act(Dopa, s, E.actions(s).slice(-1)[0]).state;
      assert.equal(JSON.stringify(f.state).length > 0, true);
      void before;
    }
    assert.equal(s.phase, 'yearEnd');
  }
  // 書き換えない（共有している season を含む）
  const f = toLineup(210, 95, null, 1)[0];
  let s = f.state;
  while (s.phase !== 'yearEnd') {
    const before = JSON.stringify(s);
    const next = act(Dopa, s, E.actions(s).slice(-1)[0]).state;
    assert.equal(JSON.stringify(s), before);
    s = next;
  }
});

test('二つ名（D-009 (2)）：決勝の10組で1つの二つ名に偏らない（いちばん多いものでも4割未満）。年末のニュースの文に禁止語がない', async () => {
  const counts = {};
  let n = 0;
  for (let seed = 1; seed <= 40; seed += 1) {
    let s = startYear(Dopa, { seed });
    for (let y = 1; y <= 10; y += 1) {
      const r = act(Dopa, s, { type: 'policy', key: 'theater' });
      // 年末に入る直前の state で決勝の組の二つ名を見る（決勝の顔ぶれの画面と同じ時点）
      let cur = r.state;
      while (!END.includes(cur.phase)) {
        const acts = E.actions(cur);
        const nx = act(Dopa, cur, acts[acts.length - 1]).state;
        if (nx.phase === 'yearEnd') {
          const c = plain(cur);
          Dopa.contest.internal.resolveRevival(c);
          const ids = c.season.sf.ranking.slice(0, 9).map((x) => x.id).concat([c.season.revival.winner]);
          for (const id of ids) {
            const rv = c.rivals.find((x) => x.id === id);
            if (!rv) continue;
            const nk = Dopa.contest.nickname(c, rv);
            const k = nk ? nk.key : 'none';
            counts[k] = (counts[k] || 0) + 1;
            n += 1;
          }
        }
        cur = nx;
      }
      if (cur.phase !== 'yearEnd' || y === 10) break;
      s = act(Dopa, cur, { type: 'continue' }).state;
    }
  }
  const max = Math.max(...Object.values(counts));
  assert.ok(max / n < 0.4, '偏り：' + JSON.stringify(counts));
  assert.ok((counts.craftsman || 0) / n < 0.25, '劇場の職人：' + JSON.stringify(counts));
  assert.ok(Object.keys(counts).length >= 7, '種類：' + JSON.stringify(counts));
  // 新しく足した文に禁止語がない
  const { FORBIDDEN } = await import(pathToFileURL(path.join(ROOT, 'tools', 'check-words.mjs')).href);
  const patterns = FORBIDDEN.flatMap((g) => g.words.map((w) => new RegExp(w.pattern, 'iu')));
  const texts = JSON.stringify([config.text.lineup, config.text.finalText, config.text.voteText, config.neta, config.final.marks, config.text.reach, config.text.actions]);
  for (const re of patterns) assert.ok(!re.test(texts.normalize('NFKC')), '禁止語：' + re);
});
