'use strict';
// 自動プレイの選び方（企画書15節「バランス設計」の遊び方。docs/api.md 9.5節）。Dopa.sim。
// T-415 で見本（presets.js）が使う選び方 choose を置き、T-416 で playOne・many・stats を足した（tools/sim.mjs が使う）。
//
// 遊び方（strategy）：
//   smart（かしこい）：能力の低いところ（芸風の重みの大きい能力）を伸ばす方針を選び、破天荒を60前後に保つ（60以上なら破天荒の下がる方針）。
//                      地力（rules.judgePower）が育ったら、去年の審査員のうち縁のいちばん低い人と飲み歩いて縁を育てる（simPlay.smart.panelDrink。D-014 (3)）。
//                      次に、好みの分かった審査員が自分の芸風を好きで、縁がまだ低ければ、その人と先輩と飲み歩く。
//                      分かれ道はいちばん安全なもの（最後の選択肢）。
//                      決勝の1本目は鉄板。優勝した年の年末だけ、simPlay.smart.disbandAfterWin の割合で解散する（D-011 (1)。T-416）。ほかの年は解散しない
//   random（でたらめ）：出せる操作から等しく選ぶ（方針は5つから等しく、先輩と飲み歩くなら審査員を12人から）。
//                      年末は simPlay.random.disbandChance の割合で解散する（D-011 (1)。T-416。等しく選ぶと半分が1年目で解散する）
//   aggressive（攻め）：毎年「地下ライブで尖る」か「先輩と飲み歩く」（年で交互）、分かれ道はいつも最初の選択肢（攻める）。解散しない
// pick(n) は 0〜n−1 の整数を返す関数（でたらめと、かしこいの優勝した年の年末に使う。ゲームの乱数とは別。ゲームの乱数の流れは変えない）。
// 選び方は view と state を読むだけで、ゲームの乱数を引かない。

(function (global) {
  const Dopa = (global.Dopa = global.Dopa || {});

  const sim = {};

  function C() {
    return Dopa.config;
  }
  function R() {
    return Dopa.rules;
  }

  function policyAction(acts, key, judge) {
    return acts.find((a) => a.type === 'policy' && a.key === key && (judge === undefined || a.judge === judge)) || null;
  }

  // 方針の値打ち：伸ばす能力の 重み ×（100 − 今の値）の合計
  function policyValue(state, p) {
    const w = R().weightsOf(state.combo.style, R().comboTraits(state.combo));
    let v = 0;
    for (const k of p.grows) v += w[k] * (100 - state.abilities[k]);
    return v;
  }

  function smartPolicy(state, acts) {
    const config = C();
    const SMART = config.simPlay.smart;
    const chaos = state.chaos;
    let keys = config.policies.filter((p) => !p.needsJudge).map((p) => p.key);
    if (chaos >= SMART.chaosHigh) keys = keys.filter((k) => SMART.calm.indexOf(k) >= 0);
    else if (chaos >= SMART.chaosLow) keys = keys.filter((k) => k !== 'underground');
    // 地力が育ったら、去年の審査員のうち縁のいちばん低い人と飲み歩いて縁を育てる（D-014 (3)。T-416）
    const PD = SMART.panelDrink;
    if (state.year >= SMART.drinkFromYear && chaos < PD.chaosBelow && state.prevPanel) {
      const power = R().judgePower(state.abilities, state.combo.style, R().comboTraits(state.combo), null);
      if (power >= PD.powerMin) {
        let low = null;
        for (const j of state.judges) {
          if (state.prevPanel.indexOf(j.key) < 0 || j.bond >= PD.bondBelow) continue;
          if (!low || j.bond < low.bond) low = j;
        }
        const a = low && policyAction(acts, 'drink', low.key);
        if (a) return a;
      }
    }
    // 好みの分かった審査員が自分の芸風を好きで、縁がまだ低い：その人と飲み歩く（破天荒が低いときだけ）
    if (state.year >= SMART.drinkFromYear && chaos < SMART.chaosLow) {
      const cards = Dopa.engine.judgeBook(state);
      const fav = cards.filter((c) => c.prefsKnown && c.likeStyle.key === state.combo.style && c.bond < SMART.drinkBondBelow);
      if (fav.length) {
        fav.sort((a, b) => a.bond - b.bond);
        const a = policyAction(acts, 'drink', fav[0].key);
        if (a) return a;
      }
    }
    let best = null;
    for (const k of keys) {
      const v = policyValue(state, R().policyOf(k));
      if (!best || v > best.v) best = { k, v };
    }
    return policyAction(acts, best.k);
  }

  function aggressivePolicy(state, acts) {
    if (state.year % 2 === 1) return policyAction(acts, 'underground');
    // 縁がいちばん高い審査員と飲み歩く（同じなら config の順）
    let judge = state.judges[0];
    for (const j of state.judges) if (j.bond > judge.bond) judge = j;
    return policyAction(acts, 'drink', judge.key);
  }

  function randomPolicy(acts, pick) {
    const keys = [];
    for (const a of acts) if (keys.indexOf(a.key) < 0) keys.push(a.key);
    const key = keys[pick(keys.length)];
    const list = acts.filter((a) => a.key === key);
    return list[pick(list.length)];
  }

  // 確率 p で当たる（pick(n) を1回使う。pick がなければ外れ）
  function pickChance(pick, p) {
    if (!pick || !(p > 0)) return false;
    const n = C().simPlay.chanceSteps;
    return pick(n) < Math.round(p * n);
  }

  // 年末（1〜9年目）：解散するか（でたらめは毎年 random.disbandChance、かしこいは優勝した年だけ smart.disbandAfterWin。D-011 (1)・T-416）
  function yearEndAction(state, strategy, acts, pick) {
    const disband = acts.find((a) => a.type === 'disband');
    const go = acts.find((a) => a.type !== 'disband');
    if (!disband) return go;
    const P = C().simPlay;
    if (strategy === 'random') return pickChance(pick, P.random.disbandChance) ? disband : go;
    if (strategy === 'smart' && state.yearEnd && state.yearEnd.reach === 'won') return pickChance(pick, P.smart.disbandAfterWin) ? disband : go;
    return go;
  }

  // いまの state で、遊び方 strategy が出す操作（actions(state) の1つ）。出せる操作がなければ null
  sim.choose = function (state, strategy, pick) {
    const acts = Dopa.engine.actions(state);
    if (!acts.length) return null;
    const plain = acts.filter((a) => !a.confirm);
    if (state.phase === 'yearEnd') return yearEndAction(state, strategy, acts, pick);
    if (strategy === 'random') {
      if (acts[0].type === 'policy') return randomPolicy(acts, pick);
      return acts[pick(acts.length)];
    }
    if (acts[0].type === 'policy') return strategy === 'aggressive' ? aggressivePolicy(state, acts) : smartPolicy(state, acts);
    if (state.phase === 'fork' && strategy === 'aggressive') return acts[0];
    return plain[plain.length - 1] || acts[acts.length - 1];
  };

  // =========================================================================
  // 1プレイ・多数回・集計（T-416。docs/api.md 9.5節。tools/sim.mjs が使う）
  // =========================================================================

  const STEP_LIMIT = 5000; // 1プレイの操作の上限（10年で約200。これを超えたら「結果に着かない」に数える）

  // でたらめ（と、かしこいの優勝した年の解散）の選び方の乱数。シードと遊び方から作る（ゲームの乱数とは別）
  function picker(seed, strategy) {
    let x = Dopa.rng.toSeed('sim/' + strategy + '/' + seed) || 1;
    return (n) => {
      x = (Math.imul(x, 1103515245) + 12345) >>> 0;
      return (x >>> 8) % n;
    };
  }

  // 年末に入ったときの、その年の決勝（10組の点と顔ぶれ）の要約
  function finalSummary(state, seenFinal) {
    const F = state.season && state.season.final;
    if (!F || !F.ranking) return null;
    const cfg = C().final;
    let scores = 0;
    let atMax = 0;
    let atMin = 0;
    for (const id of F.finalists) {
      const sc = F.scores[id];
      if (!sc) continue;
      for (const v of sc.judges) {
        scores += 1;
        if (v >= cfg.clamp.max) atMax += 1;
        if (v <= cfg.clamp.min) atMin += 1;
      }
    }
    const R0 = F.ranking;
    // 前年の決勝に出た組・初の決勝の組（名前のない組は数えない。自分を含む）
    const prevSet = seenFinal.byYear[state.year - 1] || null;
    let prev = 0;
    let first = 0;
    const ids = [];
    for (const id of F.finalists) {
      if (id.charAt(0) === 'f') continue;
      ids.push(id);
      if (prevSet && prevSet.indexOf(id) >= 0) prev += 1;
      if (!seenFinal.ever[id]) first += 1;
    }
    for (const id of ids) seenFinal.ever[id] = true;
    seenFinal.byYear[state.year] = ids;
    return {
      year: state.year,
      top1: R0[0].total,
      top3: R0[Math.min(2, R0.length - 1)].total,
      top10: R0[R0.length - 1].total,
      scores,
      atMax,
      atMin,
      prev: prevSet ? prev : null,
      first,
      winner: F.winner,
      mine: !!F.scores.me,
    };
  }

  // 1プレイ（最長10年）。opts：{ seed, mode, strategy, bondsOff }。返すのは要約（docs/api.md 9.5節）
  sim.playOne = function (opts) {
    const o = opts || {};
    const strategy = o.strategy || 'smart';
    const seed = o.seed === undefined ? 1 : o.seed;
    const pick = picker(seed, strategy);
    const E = Dopa.engine;
    let state = E.create({ seed, mode: o.mode || 'normal' });
    if (o.bondsOff) state.sim = { bondsOff: true };
    state = E.apply(state, { type: 'roll' }).state;
    state = E.apply(state, { type: 'commit' }).state;
    const finals = [];
    const revival = [];
    const seenFinal = { ever: {}, byYear: {} };
    const outlookAt = {}; // 年 → 年のはじめ（方針を選ぶ前）の3回戦まで通る見込みの確率（王者の年はなし。乱数を引かない）
    let steps = 0;
    for (; steps < STEP_LIMIT; steps += 1) {
      if (state.phase === 'year' && !state.champion && outlookAt[state.year] === undefined) outlookAt[state.year] = Dopa.career.qualifyChance(state);
      const a = sim.choose(state, strategy, pick);
      if (!a) break;
      const before = state.phase;
      const popularity = state.popularity;
      state = E.apply(state, a).state;
      if (before !== 'yearEnd' && state.phase === 'yearEnd') {
        const fs = finalSummary(state, seenFinal);
        if (fs) {
          if (fs.mine) fs.rank = state.contest.finalRank;
          finals.push(fs);
        }
        const F = state.season && state.season.final;
        const reach = state.yearEnd.reach;
        if (reach === 'revival' || (F && F.revival === 'me')) revival.push({ year: state.year, popularity: Dopa.util.show(popularity), won: reach !== 'revival' });
      }
    }
    const history = state.history;
    const end = state.end || null;
    const done = !!end && state.finished && E.actions(state).length === 0;
    const reaches = history.map((h) => h.reach);
    // 見込みと実際（D-014 (4)）：大会に出た年（1回戦を戦った年）ごとに、年のはじめの見込みの段と、3回戦を通ったか
    const outlooks = [];
    for (const h of history) {
      if (C().simPlay.noContestReaches.indexOf(h.reach) >= 0 || outlookAt[h.year] === undefined) continue;
      const p = outlookAt[h.year];
      outlooks.push({ year: h.year, p, level: R().outlookLevel(p).key, passed: C().simPlay.qualifierOutReaches.indexOf(h.reach) < 0 });
    }
    const finalYears = history.filter((h) => C().finalReaches.indexOf(h.reach) >= 0).map((h) => h.year);
    const r = done ? E.resultOf(state) : null;
    let forks = 0;
    const incidents = { small: 0, flame: 0, retire: 0 };
    for (const h of history) {
      forks += h.forks;
      for (const k of h.incidents) incidents[k] = (incidents[k] || 0) + 1;
    }
    return {
      seed,
      mode: state.mode,
      strategy,
      bondsOff: !!o.bondsOff,
      done,
      steps,
      reason: end ? end.reason : null,
      endYear: end ? end.year : state.year,
      years: history.length,
      winYear: state.winYear,
      won: state.winYear !== null && state.winYear !== undefined,
      finalYears,
      myFinals: finals.filter((f) => f.mine).map((f) => ({ year: f.year, rank: f.rank, won: f.winner === 'me' })),
      retired: !!end && end.reason === 'retire',
      forks,
      incidents,
      reaches,
      outlooks,
      ending: end ? end.ending : null,
      title: r ? r.title.key : null,
      finals: finals.map((f) => ({ year: f.year, top1: f.top1, top3: f.top3, top10: f.top10, scores: f.scores, atMax: f.atMax, atMin: f.atMin, prev: f.prev, first: f.first, mine: f.mine })),
      revival,
    };
  };

  // 多数回。opts：{ n, mode, strategy, bondsOff, seedFrom }（シードは seedFrom から n 個の整数）
  sim.many = function (opts) {
    const o = opts || {};
    const n = o.n || 0;
    const from = o.seedFrom === undefined ? 1 : o.seedFrom;
    const out = [];
    for (let i = 0; i < n; i += 1) out.push(sim.playOne({ seed: from + i, mode: o.mode, strategy: o.strategy, bondsOff: o.bondsOff }));
    return out;
  };

  function median(list) {
    if (!list.length) return null;
    const a = list.slice().sort((x, y) => x - y);
    const m = a.length >> 1;
    return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
  }
  function mean(list) {
    if (!list.length) return null;
    let s = 0;
    for (const v of list) s += v;
    return s / list.length;
  }

  // 要約の配列 → I1〜I13 を測るのに要る数（率は 0〜1）
  sim.stats = function (rows) {
    const n = rows.length;
    const rate = (f) => (n ? rows.filter(f).length / n : 0);
    const years = rows.reduce((t, r) => t + r.years, 0);
    const forks = rows.reduce((t, r) => t + r.forks, 0);
    const finals = [];
    for (const r of rows) for (const f of r.finals) finals.push(f);
    const lineups = finals.filter((f) => f.prev !== null);
    const myFinals = [];
    for (const r of rows) for (const f of r.myFinals) myFinals.push(f);
    const revival = [];
    for (const r of rows) for (const v of r.revival) revival.push(v);
    const endings = {};
    const titles = {};
    const reasons = {};
    for (const r of rows) {
      if (r.ending) endings[r.ending] = (endings[r.ending] || 0) + 1;
      if (r.title) titles[r.title] = (titles[r.title] || 0) + 1;
      if (r.reason) reasons[r.reason] = (reasons[r.reason] || 0) + 1;
    }
    // I2（D-014 (1)）：simPlay.finalShareYears の年のうち、大会に出た年（noContestReaches 以外）と、そのうち決勝に進んだ年
    const FY = C().simPlay.finalShareYears;
    let contestYears = 0;
    let contestFinals = 0;
    for (const r of rows) {
      r.reaches.forEach((reach, i) => {
        const y = i + 1;
        if (y < FY.from || y > FY.to || C().simPlay.noContestReaches.indexOf(reach) >= 0) return;
        contestYears += 1;
        if (C().finalReaches.indexOf(reach) >= 0) contestFinals += 1;
      });
    }
    // 見込みの段ごとの、実際に3回戦を通った率（D-014 (4)）
    const outlookPass = {};
    for (const lv of C().outlook.levels) outlookPass[lv.key] = { n: 0, passed: 0 };
    for (const r of rows) for (const o of r.outlooks) {
      outlookPass[o.level].n += 1;
      if (o.passed) outlookPass[o.level].passed += 1;
    }
    const scoreN = finals.reduce((t, f) => t + f.scores, 0);
    const gaps13 = finals.map((f) => f.top1 - f.top3);
    return {
      n,
      winRate: rate((r) => r.won),
      finalRate: rate((r) => r.finalYears.length > 0),
      contestYears,
      contestFinals,
      finalShare: contestYears ? contestFinals / contestYears : null,
      outlookPass,
      earlyFinalRate: rate((r) => r.finalYears.some((y) => y <= C().simPlay.earlyYears)),
      winYearMedian: median(rows.filter((r) => r.won).map((r) => r.winYear)),
      winYears: rows.filter((r) => r.won).map((r) => r.winYear),
      retireRate: rate((r) => r.retired),
      doneRate: rate((r) => r.done && r.endYear >= 1 && r.endYear <= C().years),
      forksPerYear: years ? forks / years : 0,
      years,
      myFinals: myFinals.length,
      myFinalRank: mean(myFinals.map((f) => f.rank)),
      myFinalWinRate: myFinals.length ? myFinals.filter((f) => f.won).length / myFinals.length : null,
      lineupYears: lineups.length,
      lineupPrev: mean(lineups.map((f) => f.prev)),
      lineupFirst: mean(lineups.map((f) => f.first)),
      finalYears: finals.length,
      atMaxRate: scoreN ? finals.reduce((t, f) => t + f.atMax, 0) / scoreN : 0,
      atMinRate: scoreN ? finals.reduce((t, f) => t + f.atMin, 0) / scoreN : 0,
      gap1to10: mean(finals.map((f) => f.top1 - f.top10)),
      gap1to3: mean(gaps13),
      gap1to3Median: median(gaps13),
      gaps1to3: gaps13,
      revivalTries: revival.length,
      revivalWins: revival.filter((v) => v.won).length,
      revival,
      endings,
      titles,
      reasons,
    };
  };

  Dopa.sim = sim;
})(typeof globalThis !== 'undefined' ? globalThis : this);
