'use strict';
// 多数回の自動プレイ。Dopa.sim。
// `?sim`（ブラウザ）と `tools/sim.mjs`（Node）が同じこのコードを使う（docs/dev-plan.md 8節）。
//
// 札の選び方（企画書10節）：
//   smart（かしこい）：見えている審査員の好みにいちばん多い能力を伸ばす札。
//     札の値打ち＝Σ（倍率 ×（1 ＋ 2 × その能力を好きな見えている審査員の数））がいちばん大きい札
//     （好みが見えていなければ、単独ライブ・合宿の順に、いちばん低い能力を伸ばす札が勝つ）。同じ値打ちなら左の札
//   random（でたらめ）：3枚から乱数で選ぶ。乱数はゲームの乱数とは別（シードから作る）で、ゲームの引く順を変えない

(function (global) {
  const Dopa = (global.Dopa = global.Dopa || {});

  const sim = {};
  const STRATEGY_SALT = 'strategy'; // でたらめの選び方の乱数のシードに混ぜる文字

  sim.cardValue = function (state, cardKey) {
    const card = Dopa.util.find(Dopa.config.cards.list, cardKey);
    const { counts } = Dopa.rules.likeCounts(state.judges);
    let value = 0;
    for (const t of Dopa.rules.cardTargets(card, state.abilities)) value += t.mult * (1 + 2 * counts[t.ability]);
    return value;
  };

  // 札の添字を返す
  sim.choose = function (state, strategy, rng) {
    if (strategy === 'random') return rng.int(state.hand.length);
    let best = 0;
    let bestValue = -Infinity;
    for (let i = 0; i < state.hand.length; i += 1) {
      const v = sim.cardValue(state, state.hand[i]);
      if (v > bestValue) {
        best = i;
        bestValue = v;
      }
    }
    return best;
  };

  // 1大会。options: { seed, mode, strategy, combo }
  sim.playOne = function (options) {
    const strategy = options.strategy || 'smart';
    const combo = options.combo || Dopa.config.comboTypes[0].key;
    const pickRng = Dopa.rng.create(Dopa.rng.toSeed(STRATEGY_SALT + ':' + options.seed));
    let state = Dopa.engine.create({ seed: options.seed, mode: options.mode, unlocked: [combo] });
    let rejected = 0;
    // 上限は無限ループの歯止め（ゲームの数値ではない）
    for (let guard = 0; guard < 1000 && state.phase !== 'result'; guard += 1) {
      let action;
      if (state.phase === 'form') action = state.combo ? { type: 'next' } : { type: 'form', combo };
      else if (state.phase === 'practice') action = { type: 'pick', index: sim.choose(state, strategy, pickRng) };
      else action = Dopa.engine.actions(state)[0];
      const r = Dopa.engine.apply(state, action);
      if (r.events.some((e) => e.type === 'rejected')) {
        rejected += 1;
        break;
      }
      state = r.state;
    }
    const ended = state.phase === 'result';
    const o = state.outcome || {};
    const passed = (key) => state.history.some((h) => h.round === key && h.passed);
    return {
      seed: options.seed,
      mode: options.mode,
      strategy,
      ended,
      rejected,
      rounds: state.roundsPlayed,
      passedR1: passed('r1'),
      revival: state.revivalUsed > 0,
      reachedFinal: state.history.some((h) => h.kind === 'final'),
      reachedVote: state.history.some((h) => h.kind === 'vote'),
      won: !!o.won,
      reached: o.reached || null,
      finalTotal: state.final ? state.final.total : null,
      abilityTotal: state.abilities ? Dopa.rules.prelimBase(state.abilities) : null,
    };
  };

  // n 大会。options: { n, mode, strategy, combo, seedFrom }
  sim.many = function (options) {
    const rows = [];
    const from = options.seedFrom || 1;
    for (let i = 0; i < options.n; i += 1) rows.push(sim.playOne({ seed: from + i, mode: options.mode, strategy: options.strategy, combo: options.combo }));
    return rows;
  };

  sim.stats = function (rows) {
    const n = rows.length;
    const rate = (f) => (n ? rows.filter(f).length / n : 0);
    let roundsMin = Infinity;
    let roundsMax = 0;
    let finalSum = 0;
    let finalN = 0;
    let baseSum = 0;
    for (const r of rows) {
      roundsMin = Math.min(roundsMin, r.rounds);
      roundsMax = Math.max(roundsMax, r.rounds);
      if (r.finalTotal !== null) {
        finalSum += r.finalTotal;
        finalN += 1;
      }
      baseSum += r.abilityTotal || 0;
    }
    const [lo, hi] = Dopa.config.roundsPerTournament;
    return {
      n,
      r1Rate: rate((r) => r.passedR1),
      revivalRate: rate((r) => r.revival),
      finalRate: rate((r) => r.reachedFinal),
      voteRate: rate((r) => r.reachedVote),
      winRate: rate((r) => r.won),
      endedRate: rate((r) => r.ended && !r.rejected && r.rounds >= lo && r.rounds <= hi),
      roundsMin: n ? roundsMin : 0,
      roundsMax,
      finalTotalMean: finalN ? finalSum / finalN : 0,
      baseMean: n ? baseSum / n : 0,
      unfinished: rows.filter((r) => !r.ended).length,
    };
  };

  Dopa.sim = sim;
})(typeof globalThis !== 'undefined' ? globalThis : this);
