'use strict';
// T-412 の差し戻し（回9）の直し（D-007）。
// (2) 一度明かした審査員の好みは、縁が30を割っても「？」に戻さない（企画書7節、docs/api.md 7.2節）
// (3) 危険水域の知らせは「80以上」。事件の確率の％は、ちょうど半分でもそろう四捨五入（docs/api.md 7.1節）

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine } = require('../helpers/engine.js');
const { plain, startYear, act, playYear } = require('../helpers/play.js');

const Dopa = loadEngine();
const E = Dopa.engine;
const R = Dopa.rules;
const config = plain(Dopa.config);
const REVEAL = config.judgePrefs.revealBond;

function edit(state, fn) {
  const s = plain(state);
  fn(s);
  return s;
}
const judgeOf = (s, key) => s.judges.find((j) => j.key === key);
const cardOf = (s, key) => plain(E.judgeBook(s)).find((c) => c.key === key);
// 持ち味なし（場を読む・綱渡り上手・火種持ちの効きを外す）
const noTraits = (s) => s.combo.members.forEach((m) => { m.traits = []; });

// ---------------------------------------------------------------------------
// (2) 明かした好みは戻らない
// ---------------------------------------------------------------------------

test('D-007 (2)：縁が30をまたいで明かした好みは、年末の減り（−yearlyDecay） で30を割っても「？」に戻らない（revealed が立つ）', () => {
  let dropped = 0;
  for (let seed = 1; seed <= 300; seed += 1) {
    const s0 = edit(startYear(Dopa, { seed }), (s) => {
      noTraits(s);
      s.chaos = 30;
      s.judges.forEach((j) => { j.bond = 0; });
      judgeOf(s, 'tomoshibi').bond = REVEAL - 3;
    });
    assert.equal(judgeOf(s0, 'tomoshibi').revealed, false);
    assert.equal(cardOf(s0, 'tomoshibi').prefsKnown, false);
    const y = playYear(Dopa, s0, { key: 'theater' });
    if (y.state.phase !== 'yearEnd') continue;
    const j = judgeOf(y.state, 'tomoshibi');
    const rev = y.events.some((e) => e.type === 'prefsRevealed' && e.judge === 'tomoshibi');
    const card = cardOf(y.state, 'tomoshibi');
    // 明かしの知らせと印は一致する
    assert.equal(j.revealed, rev, 'seed ' + seed);
    if (rev) {
      assert.equal(card.prefsKnown, true, 'seed ' + seed + '：縁 ' + j.bond);
      assert.equal(card.likeStyle.known, true);
      assert.equal(card.likeAbility.known, true);
      assert.equal(card.hint, null);
      if (j.bond < REVEAL) dropped += 1;
    } else {
      assert.equal(card.prefsKnown, false, 'seed ' + seed);
    }
    // 保存の形（JSON）を通しても印は残る
    assert.equal(cardOf(plain(y.state), 'tomoshibi').prefsKnown, card.prefsKnown);
  }
  assert.ok(dropped >= 3, '年末の減り（−yearlyDecay） で30を割った例：' + dropped);
});

test('D-007 (2)：縁が30以上の人は、そのあと年末の減り（−yearlyDecay）・炎上の −10 で下がっても「？」に戻らない（下げる前に印を立てる）。次の年に入っても同じ', () => {
  let below = 0;
  let flames = 0;
  for (let seed = 1; seed <= 120; seed += 1) {
    // 手で作った局面：縁は30以上だが印はまだない
    let st = edit(startYear(Dopa, { seed }), (s) => {
      noTraits(s);
      s.chaos = 75;
      s.judges.forEach((j) => { j.bond = 0; j.revealed = false; });
      judgeOf(s, 'gonda').bond = REVEAL + 2;
    });
    assert.equal(cardOf(st, 'gonda').prefsKnown, true);
    for (let year = 0; year < 2 && st.phase === 'year'; year += 1) {
      st = act(Dopa, st, { type: 'policy', key: 'underground' }).state;
      for (let i = 0; i < 60 && ['timeline', 'fork', 'incident'].includes(st.phase); i += 1) {
        const acts = E.actions(st);
        const r = act(Dopa, st, acts[acts.length - 1]);
        if (r.events.some((e) => e.type === 'incident' && e.incident && e.incident.key === 'flame')) flames += 1;
        st = r.state;
        if (['ending', 'result'].includes(st.phase)) break;
        assert.equal(cardOf(st, 'gonda').prefsKnown, true, 'seed ' + seed + '：縁 ' + judgeOf(st, 'gonda').bond);
        if (judgeOf(st, 'gonda').bond < REVEAL) below += 1;
      }
      if (st.phase !== 'yearEnd') break;
      assert.equal(judgeOf(st, 'gonda').revealed, true);
      assert.equal(cardOf(st, 'gonda').prefsKnown, true);
      st = act(Dopa, st, { type: 'continue' }).state;
      if (st.phase === 'year') assert.equal(cardOf(st, 'gonda').prefsKnown, true);
    }
  }
  assert.ok(below > 20, '30を割った局面：' + below);
  assert.ok(flames > 0, '炎上：' + flames);
});

test('D-007 (2)：縁が30に届かない人の好みは「？」のまま（印は立たない）', () => {
  const s0 = edit(startYear(Dopa, { seed: 7 }), (s) => {
    noTraits(s);
    s.chaos = 0;
    s.judges.forEach((j) => { j.bond = 0; });
  });
  const y = playYear(Dopa, s0, { key: 'writing' });
  for (const j of y.state.judges) {
    if (j.bond < REVEAL) {
      assert.equal(j.revealed, false, j.key);
      assert.equal(cardOf(y.state, j.key).prefsKnown, false, j.key);
    }
  }
});

// ---------------------------------------------------------------------------
// (3) 危険水域の知らせの文
// ---------------------------------------------------------------------------

test('D-007 (3)：「危険水域が近い」の知らせは「80以上になると」引退がありうる、の文（80ちょうどで引退がある）', () => {
  const s = startYear(Dopa, { seed: 5 });
  const from = config.gauges.chaos.retireFrom;
  for (let c = config.gauges.chaos.warnAt; c < from; c += 1) {
    const w = plain(E.view(edit(s, (x) => { x.chaos = c; }))).yearPlan.warning;
    assert.equal(w.level, 'near');
    assert.equal(w.text, '危険水域が近い。破天荒が' + from + '以上になると、引退の事件が起きうる');
    assert.ok(!w.text.includes('超え'));
    assert.ok(!w.text.includes('{'));
  }
  // 80ちょうどで、引退が起きうる（重みが0でない）。知らせは danger
  assert.ok(R.severityWeights(from).retire > 0);
  assert.equal(R.severityWeights(from - 1).retire, 0);
  assert.equal(plain(E.view(edit(s, (x) => { x.chaos = from; }))).yearPlan.warning.level, 'danger');
});

// ---------------------------------------------------------------------------
// (3) ％の丸め（四捨五入。ちょうど半分は上）
// ---------------------------------------------------------------------------

test('D-007 (3)：％はちょうど半分でも四捨五入（上へ）にそろう。浮動小数のずれ（0.0824999…）でも同じ', () => {
  assert.equal(R.percentText(0.0825), '8.3%');
  assert.equal(R.percentText(0.06 + 0.09 * 0.25), '8.3%'); // 0.08249999999999999
  assert.equal(R.percentText(0.1005), '10.1%');
  assert.equal(R.percentText(0.06 + (0.09 * 9) / 20), '10.1%');
  assert.equal(R.percentText(0.0525), '5.3%');
  assert.equal(R.percentText(0.0075), '0.75%'); // 1%未満は小数2桁
  assert.equal(R.percentText(0.00125), '0.13%');
  assert.equal(R.percentText(0.00135), '0.14%');
  assert.equal(R.percentText(0.0005), '0.05%');
  assert.equal(R.percentText(0.00005), '0.01%');
  assert.equal(R.percentText(0.00004), '0%');
  assert.equal(R.percentText(0.0995), '10%'); // 9.95 → 10.0 → 末尾の0なし
  assert.equal(R.percentText(0.15), '15%');
  // 小数の 0.1 刻みの半分を全部（0.05%〜99.95%）：整数の計算で出した答えとそろう
  for (let k = 0; k < 1000; k += 1) {
    const tenths = k * 10 + 5; // 0.01% 単位で …5
    const p = tenths / 10000;
    if (p * 100 < config.percent.smallBelow) continue;
    const expect = Math.floor((tenths + 5) / 10) / 10;
    assert.equal(R.percentText(p), String(expect) + '%', String(p));
  }
});

test('D-007 (3)：view の事件の確率（破天荒80〜100）は、表の値を整数で四捨五入したものと同じ（85→8.3%、89→10.1%）', () => {
  const s = edit(startYear(Dopa, { seed: 9 }), noTraits);
  const band = config.gauges.chaos.bands.find((b) => b.key === 'danger');
  const max = config.gauges.chaos.max;
  // 確率を 0.001% 単位の整数で持つ（6% = 6000、15% = 15000）
  const lo = Math.round(band.prob * 100000);
  const hi = Math.round(band.probAtMax * 100000);
  for (let c = band.min; c <= max; c += 1) {
    const num = lo * (max - band.min) + (hi - lo) * (c - band.min); // 0.001% × (max − min)
    const den = max - band.min;
    // 小数1桁（0.1% = 100）へ四捨五入：floor((num/den + 50) / 100)
    const tenth = Math.floor((num + 50 * den) / (100 * den));
    const v = plain(E.view(edit(s, (x) => { x.chaos = c; }))).gauges.chaos;
    assert.equal(v.incidentText, String(tenth / 10) + '%', '破天荒 ' + c);
  }
  assert.equal(plain(E.view(edit(s, (x) => { x.chaos = 85; }))).gauges.chaos.incidentText, '8.3%');
  assert.equal(plain(E.view(edit(s, (x) => { x.chaos = 89; }))).gauges.chaos.incidentText, '10.1%');
});
