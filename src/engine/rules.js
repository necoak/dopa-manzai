'use strict';
// 規則の小さな関数（企画書4節・5節）。Dopa.rules。
// どれも純粋な関数。乱数を引くものは、渡された rng だけを進める。
// engine.js（状態と操作）と sim.js（自動プレイ）と見込みの計算が使う。

(function (global) {
  const Dopa = (global.Dopa = global.Dopa || {});

  const rules = {};

  rules.modeOf = function (key) {
    return Dopa.util.find(Dopa.config.modes, key) || Dopa.config.modes[0];
  };

  rules.roundOf = function (key) {
    return Dopa.util.find(Dopa.config.rounds, key);
  };

  rules.comboTypeOf = function (key) {
    return Dopa.util.find(Dopa.config.comboTypes, key);
  };

  rules.abilityOf = function (key) {
    return Dopa.util.find(Dopa.config.abilities, key);
  };

  // 予選の地力：3つを同じ重みで平均（切り捨て。企画書4節）
  rules.prelimBase = function (abilities) {
    return Math.floor(Dopa.util.total(abilities));
  };

  // 審査員の好みの重みでの地力（切り捨て。企画書4節）
  rules.weightedBase = function (abilities, like) {
    const J = Dopa.config.judges;
    let sum = 0;
    let wsum = 0;
    for (const key of Dopa.config.abilityKeys) {
      const w = key === like ? J.likeWeight : J.otherWeight;
      sum += abilities[key] * w;
      wsum += w;
    }
    return Math.floor(sum / wsum);
  };

  // 決勝・最終決戦の自分の点数（審査員1人分。企画書5節「決勝の点数」）
  rules.judgeScore = function (abilities, like, perfDelta, jitter) {
    const F = Dopa.config.final;
    const w = rules.weightedBase(abilities, like);
    const raw = F.base + (w - F.center) * F.abilityCoef + perfDelta * F.perfCoef + jitter;
    return Dopa.util.clamp(Math.floor(raw), F.min, F.max);
  };

  // 最終決戦の相手の点数（審査員1人分。企画書5節「最終決戦の票」）
  rules.rivalVoteScore = function (finalTotal, jitter) {
    return Math.floor(finalTotal / Dopa.config.judges.list.length) + jitter;
  };

  // 札が伸ばす能力と倍率。lowest は札を選んだときのいちばん低い能力（同じなら abilityKeys の先のもの）
  rules.cardTargets = function (card, abilities) {
    const keys = Dopa.config.abilityKeys;
    if (card.target === 'all') return keys.map((k) => ({ ability: k, mult: card.mult }));
    if (card.target === 'lowest') return [{ ability: rules.lowestAbility(abilities), mult: card.mult }];
    return [{ ability: card.target, mult: card.mult }];
  };

  rules.lowestAbility = function (abilities) {
    let best = null;
    for (const k of Dopa.config.abilityKeys) if (best === null || abilities[k] < abilities[best]) best = k;
    return best;
  };

  // リールの伸び × 倍率（切り捨て。伸びが1以上なら最低 cards.minGrowth。企画書5節）
  rules.scaledGrowth = function (growth, mult) {
    if (growth <= 0) return 0;
    return Math.max(Dopa.config.cards.minGrowth, Math.floor(growth * mult));
  };

  // 決勝の順位：合計点の高い順。同じ点なら出番の早いほうが上
  rules.rankEntries = function (entries) {
    return entries.slice().sort((a, b) => b.total - a.total || a.order - b.order);
  };

  // 見えている審査員の好みの数（企画書4節「ネタ好き 2人／しゃべり好き 1人／？ 4人」）
  rules.likeCounts = function (judges) {
    const counts = {};
    for (const k of Dopa.config.abilityKeys) counts[k] = 0;
    let hidden = 0;
    for (const j of judges) {
      if (j.visible) counts[j.like] += 1;
      else hidden += 1;
    }
    return { counts, hidden };
  };

  // 達成したことで解放される型（以前に解放したかどうかは見ない）
  rules.unlocksFor = function (reachedFinal, won) {
    const out = [];
    for (const t of Dopa.config.comboTypes) {
      if (t.unlock === 'always') continue;
      if (t.unlock === 'final' && (reachedFinal || won)) out.push(t.key);
      if (t.unlock === 'win' && won) out.push(t.key);
    }
    return out;
  };

  // 確率 → 見込みの言葉（config.outlook.levels）
  rules.outlookLevel = function (p) {
    for (const lv of Dopa.config.outlook.levels) if (p >= lv.min) return lv;
    const levels = Dopa.config.outlook.levels;
    return levels[levels.length - 1];
  };

  // ---------------------------------------------------------------------------
  // 見込み（企画書9節 U9）：いまの能力のまま、次の舞台を通る確率
  //   予選：地力 ＋ 出来 ≥ ボーダー の確率（出来のリールの分布から正確に）
  //   決勝：上位3組に入る確率／最終決戦：優勝する確率。決まった種の乱数で samples 回ためす
  //   （ゲームの乱数は引かない。見えていない審査員の好みと、決勝の相手の点数は、わからないものとして引き直す）
  // ---------------------------------------------------------------------------
  rules.chance = function (state) {
    const config = Dopa.config;
    const round = rules.roundOf(state.round);
    if (!round) return null;
    const mode = rules.modeOf(state.mode);
    const perf = Dopa.slot.probabilities(config.performReel, mode);
    if (round.kind === 'prelim') {
      const base = rules.prelimBase(state.abilities);
      let p = 0;
      for (const row of perf) if (base + row.tier.delta >= round.border) p += row.prob;
      return p;
    }
    const O = config.outlook;
    const F = config.final;
    const rng = Dopa.rng.create(O.seed);
    const keys = config.abilityKeys;
    let ok = 0;
    for (let i = 0; i < O.samples; i += 1) {
      const delta = Dopa.slot.draw(rng, config.performReel, mode).delta;
      const likes = state.judges.map((j) => (j.visible ? j.like : keys[rng.int(keys.length)]));
      const scores = likes.map((like) => rules.judgeScore(state.abilities, like, delta, rng.between(F.jitter[0], F.jitter[1])));
      if (round.kind === 'final') {
        let total = 0;
        for (const s of scores) total += s;
        const me = { total, order: state.order, me: true };
        const entries = [me];
        for (let r = 0; r < state.rivals.length; r += 1) {
          entries.push({ total: rng.between(F.rivalMean - F.rivalSpread, F.rivalMean + F.rivalSpread), order: state.rivals[r].order });
        }
        const ranked = rules.rankEntries(entries);
        if (ranked.indexOf(me) < F.advance) ok += 1;
      } else {
        const tally = rules.voteTally(state, scores, rng);
        if (tally.place === 1) ok += 1;
      }
    }
    return ok / O.samples;
  };

  // 最終決戦の票。myScores：自分の審査員ごとの点数。rng で相手の揺れを引く
  // 返す：{ votes: [{ judge, to }], counts: [票], order: 順位の並び（entries の添字）, place: 自分の順位 }
  rules.voteTally = function (state, myScores, rng) {
    const V = Dopa.config.vote;
    const finalists = state.finalists; // [{ name, total, me }]
    const votes = [];
    const counts = finalists.map(() => 0);
    for (let j = 0; j < myScores.length; j += 1) {
      let best = -1;
      let bestScore = -Infinity;
      for (let f = 0; f < finalists.length; f += 1) {
        const entry = finalists[f];
        const score = entry.me ? myScores[j] : rules.rivalVoteScore(entry.total, rng.between(V.rivalJitter[0], V.rivalJitter[1]));
        // 同じ点なら決勝の合計点が高いほう（さらに同じなら先に並んでいるほう）
        if (score > bestScore || (score === bestScore && entry.total > finalists[best].total)) {
          best = f;
          bestScore = score;
        }
        votes[j] = votes[j] || { judge: j, scores: [] };
        votes[j].scores.push(score);
      }
      votes[j].to = best;
      counts[best] += 1;
    }
    // 票の多い順。同数なら決勝の合計点が高いほう
    const order = finalists.map((_, i) => i).sort((a, b) => counts[b] - counts[a] || finalists[b].total - finalists[a].total || a - b);
    const meIndex = finalists.findIndex((f) => f.me);
    return { votes, counts, order, place: order.indexOf(meIndex) + 1 };
  };

  Dopa.rules = rules;
})(typeof globalThis !== 'undefined' ? globalThis : this);
