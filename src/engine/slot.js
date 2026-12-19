'use strict';
// スロット（企画書5節・6節）。Dopa.slot。
// 役の確率にモードの倍率（boost）を掛けたあと、合計が1になるように割り戻して1つ引く。
// 伸びのリール（config.growthReel）と出来のリール（config.performReel）の両方に使う。

(function (global) {
  const Dopa = (global.Dopa = global.Dopa || {});

  const slot = {};

  // reel：config.growthReel か config.performReel。mode：config.modes の1つ
  slot.probabilities = function (reel, mode) {
    const from = reel.tiers.findIndex((t) => t.key === reel.boostFrom);
    const boost = mode && typeof mode.boost === 'number' ? mode.boost : 1;
    const raw = reel.tiers.map((tier, i) => ({ tier, prob: tier.prob * (from >= 0 && i >= from ? boost : 1) }));
    let sum = 0;
    for (const row of raw) sum += row.prob;
    if (sum <= 0) return reel.tiers.map((tier) => ({ tier, prob: 1 / reel.tiers.length }));
    return raw.map((row) => ({ tier: row.tier, prob: row.prob / sum }));
  };

  slot.draw = function (rng, reel, mode) {
    return rng.weighted(slot.probabilities(reel, mode), (r) => r.prob).tier;
  };

  // 伸びのリールの役の伸び（growth の幅から1つ）
  slot.drawGrowth = function (rng, tier) {
    return rng.between(tier.growth[0], tier.growth[1]);
  };

  // 札を1枚引く（出やすさ prob）
  slot.drawCard = function (rng) {
    return rng.weighted(Dopa.config.cards.list, (c) => c.prob);
  };

  Dopa.slot = slot;
})(typeof globalThis !== 'undefined' ? globalThis : this);
