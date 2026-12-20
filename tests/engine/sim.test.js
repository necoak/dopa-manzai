'use strict';
// バランス検証の入口（T-416。docs/api.md 9.5節）：Dopa.sim の playOne・many・stats と bondsOff、
// 遊び方の年末の解散（D-011 (1)）、年末の区切り（D-011 (5)）、エンディングの文とヒント（D-012 (1)(4)）。

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine } = require('../helpers/engine.js');
const { plain, act } = require('../helpers/play.js');

const Dopa = loadEngine();
const E = Dopa.engine;
const config = plain(Dopa.config);

const STRATEGIES = ['smart', 'random', 'aggressive'];
const rows = {};
for (const st of STRATEGIES) rows[st] = plain(Dopa.sim.many({ n: 40, strategy: st, seedFrom: 1 }));

test('playOne：同じシード・遊び方なら同じ要約（別に読み込んだエンジンでも同じ）。どのプレイも結果に着いて閉じる（1〜10年）', () => {
  const other = loadEngine();
  for (const st of STRATEGIES) {
    const a = plain(Dopa.sim.playOne({ seed: 7, strategy: st }));
    assert.deepEqual(plain(Dopa.sim.playOne({ seed: 7, strategy: st })), a, st + '：2回目も同じ');
    assert.deepEqual(plain(other.sim.playOne({ seed: 7, strategy: st })), a, st + '：別のエンジンでも同じ');
    for (const r of rows[st]) {
      assert.ok(r.done, st + ' シード ' + r.seed + ' が結果に着いていない');
      assert.ok(r.endYear >= 1 && r.endYear <= config.years && r.years === r.endYear);
      assert.ok(['full', 'disband', 'retire'].includes(r.reason));
      assert.ok(config.endings.some((e) => e.key === r.ending));
      assert.ok(config.titles.some((t) => t.key === r.title));
    }
  }
  // many のシードは seedFrom から順に
  assert.deepEqual(rows.smart.map((r) => r.seed), Array.from({ length: 40 }, (_, i) => i + 1));
  assert.deepEqual(plain(Dopa.sim.many({ n: 3, strategy: 'random', seedFrom: 5 })), rows.random.slice(4, 7));
});

test('playOne の要約は、同じシードで手で回したプレイの state と合う（優勝の年・決勝の年と順位・分かれ道・事件・エンディング・決勝の顔ぶれ）', () => {
  const seed = 3;
  const s0 = Dopa.sim.playOne({ seed, strategy: 'smart' });
  let s = E.create({ seed });
  s = act(Dopa, s, { type: 'roll' }).state;
  s = act(Dopa, s, { type: 'commit' }).state;
  const finals = [];
  for (let i = 0; i < 3000; i += 1) {
    const a = Dopa.sim.choose(s, 'smart', () => config.simPlay.chanceSteps - 1); // かしこいは優勝しても解散しない引き
    if (!a) break;
    const before = s.phase;
    s = act(Dopa, s, a).state;
    if (before !== 'yearEnd' && s.phase === 'yearEnd') finals.push(plain(s.season.final.finalists));
  }
  const sum = plain(s0);
  if (!sum.won || sum.reason !== 'disband') {
    assert.equal(sum.winYear, s.winYear);
    assert.deepEqual(sum.finalYears, plain(s.history).filter((h) => config.finalReaches.includes(h.reach)).map((h) => h.year));
    assert.equal(sum.forks, s.history.reduce((n, h) => n + h.forks, 0));
    assert.equal(sum.ending, s.end.ending);
    assert.equal(sum.finals.length, finals.length);
    // 前年の決勝に出た組：前の年の10組と重なる数（名前のない組を除く）
    for (let y = 1; y < finals.length; y += 1) {
      const prev = finals[y - 1].filter((id) => id.charAt(0) !== 'f');
      const want = finals[y].filter((id) => id.charAt(0) !== 'f' && prev.includes(id)).length;
      assert.equal(sum.finals[y].prev, want, (y + 1) + '年目の前年の組');
    }
    assert.equal(sum.finals[0].prev, null, '1年目は前年がない');
  }
  for (const f of sum.finals) {
    assert.equal(f.scores, 70, '10組×7人');
    assert.ok(f.top1 >= f.top3 && f.top3 >= f.top10);
    assert.ok(f.atMax >= 0 && f.atMax <= f.scores);
  }
});

test('stats：率と平均（I1〜I13 の元の数）', () => {
  const st = plain(Dopa.sim.stats(rows.smart));
  assert.equal(st.n, 40);
  assert.equal(st.winRate, rows.smart.filter((r) => r.won).length / 40);
  assert.equal(st.finalRate, rows.smart.filter((r) => r.finalYears.length > 0).length / 40);
  assert.equal(st.retireRate, rows.smart.filter((r) => r.retired).length / 40);
  assert.equal(st.doneRate, 1);
  const years = rows.smart.reduce((n, r) => n + r.years, 0);
  assert.equal(st.forksPerYear, rows.smart.reduce((n, r) => n + r.forks, 0) / years);
  assert.equal(Object.values(st.endings).reduce((a, b) => a + b, 0), 40);
  const lineups = [];
  for (const r of rows.smart) for (const f of r.finals) if (f.prev !== null) lineups.push(f.prev);
  assert.ok(Math.abs(st.lineupPrev - lineups.reduce((a, b) => a + b, 0) / lineups.length) < 1e-9);
  assert.ok(st.gap1to10 >= st.gap1to3 && st.gap1to3 >= 0);
  assert.equal(plain(Dopa.sim.stats([])).n, 0);
});

test('bondsOff（I8 の比べ方）：自分の縁の項だけを0にする。ほかの乱数の流れ・ライバルの点は変わらない', () => {
  // 決勝に出た年がある かしこい のプレイ
  const seed = rows.smart.find((r) => r.myFinals.length > 0).seed;
  const on = plain(Dopa.sim.playOne({ seed, strategy: 'smart' }));
  const off = plain(Dopa.sim.playOne({ seed, strategy: 'smart', bondsOff: true }));
  assert.equal(off.bondsOff, true);
  // 最初の決勝の年までは同じ道をたどる
  const firstFinal = on.myFinals[0].year;
  assert.deepEqual(off.reaches.slice(0, firstFinal - 1), on.reaches.slice(0, firstFinal - 1));
  // 決勝の点：縁のある自分の組だけが変わる。縁を全員0にした state と同じ点
  let s = E.create({ seed });
  s = act(Dopa, s, { type: 'roll' }).state;
  s = act(Dopa, s, { type: 'commit' }).state;
  for (let i = 0; i < 3000 && !(s.phase === 'final' && s.season.final.scores.me); i += 1) s = act(Dopa, s, Dopa.sim.choose(s, 'smart')).state;
  assert.equal(s.phase, 'final');
  const withBond = plain(s);
  withBond.judges.forEach((j, i) => (j.bond = 20 + i * 5));
  const zero = plain(withBond);
  zero.judges.forEach((j) => (j.bond = 0));
  const flagged = Object.assign(plain(withBond), { sim: { bondsOff: true } });
  const sc = (st) => plain(Dopa.final.breakdown(st, 'me')).map((b) => b.score);
  assert.deepEqual(sc(flagged), sc(zero), 'bondsOff は縁0と同じ点');
  assert.ok(sc(withBond).reduce((a, b) => a + b, 0) >= sc(zero).reduce((a, b) => a + b, 0));
  const rival = s.season.final.finalists.find((id) => id !== 'me' && id.charAt(0) === 'r');
  assert.deepEqual(plain(Dopa.final.breakdown(flagged, rival)), plain(Dopa.final.breakdown(withBond, rival)), 'ライバルの点は変わらない');
  // ふつうのプレイの state には sim がない
  assert.equal(E.create({ seed: 1 }).sim, undefined);
});

test('遊び方の年末（D-011 (1)）：でたらめは年10〜15%ほどで解散、かしこいは優勝した年だけ一定の割合で解散、攻めは解散しない。pick がなければ解散しない', () => {
  assert.ok(config.simPlay.random.disbandChance >= 0.1 && config.simPlay.random.disbandChance <= 0.15);
  assert.ok(config.simPlay.smart.disbandAfterWin > 0 && config.simPlay.smart.disbandAfterWin < 1);
  // でたらめ：年末（1〜9年目）に解散した割合
  let ends = 0;
  let disbands = 0;
  for (const r of plain(Dopa.sim.many({ n: 300, strategy: 'random', seedFrom: 1001 }))) {
    const yearEnds = r.reason === 'disband' ? r.endYear : r.reason === 'retire' ? r.endYear - 1 : Math.min(r.endYear, config.years - 1);
    ends += yearEnds;
    if (r.reason === 'disband') disbands += 1;
  }
  const rate = disbands / ends;
  assert.ok(rate > 0.08 && rate < 0.17, 'でたらめの年末の解散 ' + (rate * 100).toFixed(1) + '%');
  // かしこい：解散するのは優勝した年の年末だけ。攻め：解散しない
  for (const r of rows.smart) if (r.reason === 'disband') assert.equal(r.winYear, r.endYear, 'かしこいが解散するのは優勝した年');
  assert.ok(rows.aggressive.every((r) => r.reason !== 'disband'));
  // 優勝した年の年末の局面で：pick の値で解散・続けるが分かれる。pick がなければ続ける
  const champ = Dopa.presets.make('yearEnd', 'champion').state;
  const steps = config.simPlay.chanceSteps;
  assert.equal(Dopa.sim.choose(champ, 'smart', () => 0).type, 'disband');
  assert.equal(Dopa.sim.choose(champ, 'smart', () => steps - 1).type, 'continue');
  assert.equal(Dopa.sim.choose(champ, 'smart').type, 'continue');
  assert.equal(Dopa.sim.choose(champ, 'aggressive', () => 0).type, 'continue');
  // 優勝していない年末は、かしこいは pick が何でも続ける
  const plainEnd = Dopa.presets.make('yearEnd', null).state;
  assert.equal(Dopa.sim.choose(plainEnd, 'smart', () => 0).type, 'continue');
  assert.equal(Dopa.sim.choose(plainEnd, 'random', () => 0).type, 'disband');
  assert.equal(Dopa.sim.choose(plainEnd, 'random', () => steps - 1).type, 'continue');
});

test('年末（yearEnd）も区切り（D-011 (5)）：view.checkpoint が true。年末で suspend → resume すると、そこから同じ操作で同じ結果', () => {
  const ye = Dopa.presets.make('yearEnd', null).state;
  assert.equal(E.view(ye).checkpoint, true);
  assert.equal(E.view(Dopa.presets.make('yearEnd', 'last').state).checkpoint, true, '10年目の年末も');
  const run = Dopa.save.suspend(ye);
  const back = Dopa.save.resume(JSON.parse(JSON.stringify(run)));
  assert.ok(back);
  const finish = (st0) => {
    let st = st0;
    for (let i = 0; i < 3000; i += 1) {
      const a = Dopa.sim.choose(st, 'smart');
      if (!a) break;
      st = act(Dopa, st, a).state;
    }
    return plain(E.view(st));
  };
  assert.deepEqual(finish(back), finish(ye));
  assert.deepEqual(Dopa.save.runInfo(run).phase, 'yearEnd');
});

test('エンディングの文とヒント（D-012 (1)(4)）：実在の話を思わせる言い回しを替えた。あと一歩の名人のヒントは「準決勝以上へ2回以上」', () => {
  const all = JSON.stringify(config.endings);
  assert.ok(!all.includes('反省してます'));
  assert.ok(!all.includes('いちばん面白かった'));
  const almost = config.endings.find((e) => e.key === 'almost');
  assert.ok(almost.hint.includes('準決勝以上へ2回以上'));
  assert.equal(almost.cond.deepMin, 2);
  assert.ok(config.endingRules.deepReaches.includes('sf'), '準決勝で敗退した年も数える（準決勝以上）');
});

test('かしこいの「去年の審査員と飲み歩く」（D-014 (3)）：地力が powerMin 以上・破天荒が chaosBelow 未満・3年目から・去年の審査員がいるとき、縁が bondBelow 未満のうち縁のいちばん低い人（同じなら config の順）と飲み歩く', () => {
  const PD = config.simPlay.smart.panelDrink;
  const base = plain(require('../helpers/play.js').startYear(Dopa, { seed: 11 }));
  const keys = config.judges.map((j) => j.key);
  const prev = [keys[1], keys[3], keys[4], keys[6], keys[8], keys[9], keys[11]];
  const make = (fn) => {
    const s = plain(base);
    s.year = config.simPlay.smart.drinkFromYear;
    s.chaos = PD.chaosBelow - 1;
    s.prevPanel = prev.slice();
    for (const k of config.abilityKeys) s.abilities[k] = 95;
    s.judges.forEach((j) => (j.bond = 70));
    // 去年の審査員の縁：keys[3] と keys[8] が同じいちばん低い値。去年いない keys[0] はもっと低い
    s.judges.forEach((j) => {
      if (j.key === keys[1]) j.bond = 30;
      if (j.key === keys[3] || j.key === keys[8]) j.bond = 10;
      if (j.key === keys[0]) j.bond = 0;
    });
    if (fn) fn(s);
    return s;
  };
  const power = (s) => Dopa.rules.judgePower(s.abilities, s.combo.style, Dopa.rules.comboTraits(s.combo), null);
  const s = make();
  assert.ok(power(s) >= PD.powerMin);
  const before = JSON.stringify(s);
  const a = plain(Dopa.sim.choose(s, 'smart'));
  assert.deepEqual([a.type, a.key, a.judge], ['policy', 'drink', keys[3]], '縁が同じなら config の順で前の人');
  assert.equal(JSON.stringify(s), before, 'state を変えない（乱数を引かない）');
  const isPanelDrink = (st) => {
    const x = Dopa.sim.choose(st, 'smart');
    return x.key === 'drink' && prev.indexOf(x.judge) >= 0;
  };
  // 条件の1つでも外れたら、この規則は働かない
  assert.ok(!isPanelDrink(make((x) => (x.year = config.simPlay.smart.drinkFromYear - 1))), '年が早い');
  assert.ok(!isPanelDrink(make((x) => (x.chaos = PD.chaosBelow))), '破天荒が高い');
  assert.ok(!isPanelDrink(make((x) => (x.prevPanel = null))), '去年の審査員がいない');
  assert.ok(!isPanelDrink(make((x) => { for (const k of config.abilityKeys) x.abilities[k] = PD.powerMin - 10; })), '地力が足りない');
  assert.ok(!isPanelDrink(make((x) => x.judges.forEach((j) => (j.bond = Math.max(j.bond, PD.bondBelow))))), '去年の審査員の縁がみな bondBelow 以上');
});

test('I2 の数（D-014 (1)）：finalShare は、5〜10年目のうち大会に出た年（王者・活動自粛・引退の年を除く）のうち、決勝に進んだ年の割合', () => {
  const st = plain(Dopa.sim.stats(rows.smart));
  const FY = config.simPlay.finalShareYears;
  let n = 0;
  let f = 0;
  for (const r of rows.smart) r.reaches.forEach((reach, i) => {
    if (i + 1 < FY.from || i + 1 > FY.to || config.simPlay.noContestReaches.includes(reach)) return;
    n += 1;
    if (config.finalReaches.includes(reach)) f += 1;
  });
  assert.equal(st.contestYears, n);
  assert.equal(st.contestFinals, f);
  assert.equal(st.finalShare, n ? f / n : null);
  assert.equal(plain(Dopa.sim.stats([])).finalShare, null);
});

test('見込み（Q-18・D-014 (4)）：能力は7月までの伸びの期待値（方針5つの平均）を足したもの（上限100）。要約の outlooks は大会に出た年ごとの見込みと、3回戦を通ったか', () => {
  const s = require('../helpers/play.js').startYear(Dopa, { seed: 5 });
  const ex = plain(Dopa.career.expectedAbilities(s));
  for (const k of config.abilityKeys) assert.ok(ex[k] >= s.abilities[k] && ex[k] <= config.abilityRange.max, k);
  assert.ok(config.abilityKeys.some((k) => ex[k] > s.abilities[k]), 'どれかは伸びる');
  const top = plain(s);
  for (const k of config.abilityKeys) top.abilities[k] = 99;
  for (const v of Object.values(Dopa.career.expectedAbilities(top))) assert.equal(v, config.abilityRange.max, '上限で切る');
  // 伸びの期待値を足した能力で見込みを出す：今の能力に期待値を足した state と、伸びを見ない見込みが同じ
  const grown = plain(s);
  grown.abilities = ex;
  assert.ok(Dopa.career.qualifyChance(s) >= 0 && Dopa.career.qualifyChance(s) <= 1);
  assert.ok(Dopa.career.qualifyChance(grown) >= Dopa.career.qualifyChance(s), '伸びた state の見込みは下がらない');
  for (const r of rows.smart) {
    for (const o of r.outlooks) {
      const reach = r.reaches[o.year - 1];
      assert.ok(!config.simPlay.noContestReaches.includes(reach));
      assert.equal(o.passed, !config.simPlay.qualifierOutReaches.includes(reach));
      assert.equal(o.level, Dopa.rules.outlookLevel(o.p).key);
    }
  }
  const st = plain(Dopa.sim.stats(rows.smart));
  assert.equal(Object.values(st.outlookPass).reduce((t, o) => t + o.n, 0), rows.smart.reduce((t, r) => t + r.outlooks.length, 0));
});

test('I13 の不具合（D-021 (2)）：攻めが売れっ子の年に地下ライブを選べず止まっていた（シード 637）。どの遊び方も売れっ子の年に操作を出し、結果に着く', () => {
  const r = Dopa.sim.playOne({ seed: 637, strategy: 'aggressive' });
  assert.ok(r.done, '結果に着く');
  assert.ok(r.endYear >= 1 && r.endYear <= 10);
  // 売れっ子の年のはじめに、3つの遊び方がどれも出せる操作を返す
  let s = Dopa.engine.create({ seed: 3 });
  s = Dopa.engine.apply(s, { type: 'roll' }).state;
  s = Dopa.engine.apply(s, { type: 'commit' }).state;
  s = Object.assign(JSON.parse(JSON.stringify(s)), { busy: true, chaos: 70 });
  for (const year of [1, 2]) {
    const st = Object.assign({}, s, { year });
    for (const strategy of ['smart', 'random', 'aggressive']) {
      const a = Dopa.sim.choose(st, strategy, () => 0);
      assert.ok(a && a.type === 'policy' && !config.busy.disabled.includes(a.key), strategy + ' ' + year + '年目：' + JSON.stringify(a));
    }
  }
});
