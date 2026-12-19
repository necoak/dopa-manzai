'use strict';
// 規則の小さな関数（docs/api.md 2節）。Dopa.rules。
// 乱数を引かない純粋な計算だけを置く（引くものは engine.js が、決まった流れの乱数で行う）。
// 数値はすべて Dopa.config から読む。
//
// T-411 で置いたもの：表を引く、地力（芸風の重み）、破天荒の帯と毎月の事件の確率、素質の星、コンビの見た目。
// 持ち味の効き（地力の1.5倍、事件の確率の半分など）は、効く場面を作るタスク（T-412〜T-414）で足す。

(function (global) {
  const Dopa = (global.Dopa = global.Dopa || {});

  const rules = {};

  function C() {
    return Dopa.config;
  }

  function lookup(list, key, what) {
    for (const item of list) if (item.key === key) return item;
    throw new Error('知らない' + what + 'の key: ' + key);
  }

  rules.styleOf = (key) => lookup(C().styles, key, '芸風');
  rules.traitOf = (key) => lookup(C().traits, key, '持ち味');
  rules.judgeOf = (key) => lookup(C().judges, key, '審査員');
  rules.lookOf = (key) => lookup(C().gauges.looks, key, '見た目');
  rules.abilityOf = (key) => lookup(C().abilities, key, '能力');
  rules.policyOf = (key) => lookup(C().policies, key, '方針');
  rules.roleOf = (key) => lookup(C().roles, key, '役');
  rules.colorOf = (key) => lookup(C().traitColors, key, '持ち味の色');
  rules.stanceOf = (key) => lookup(C().judgeStances, key, '破天荒への向き');
  rules.scoringOf = (key) => lookup(C().judgeScorings, key, '採点の傾向');
  // 知らないモードは通常（最初のモード）にする
  rules.modeOf = function (key) {
    const modes = C().modes;
    for (const m of modes) if (m.key === key) return m;
    return modes[0];
  };

  rules.isStyle = (key) => C().styles.some((s) => s.key === key);
  rules.isJudge = (key) => C().judges.some((j) => j.key === key);

  // 能力の値を範囲に収める
  rules.clampAbility = function (value) {
    const r = C().abilityRange;
    return Dopa.util.clamp(value, r.min, r.max);
  };

  // 芸風の重み（企画書2節・3節）。traitKeys はコンビの持ち味の key（2人ぶん）
  rules.weightsOf = function (styleKey, traitKeys) {
    const config = C();
    const style = rules.styleOf(styleKey);
    const keep = style.overrideKeptBy && (traitKeys || []).indexOf(style.overrideKeptBy.trait) >= 0 ? style.overrideKeptBy.key : null;
    const out = {};
    for (const key of config.abilityKeys) {
      let w = style.heavy.indexOf(key) >= 0 ? config.styleWeights.heavy : config.styleWeights.normal;
      if (style.override && style.override[key] !== undefined && key !== keep) w = style.override[key];
      out[key] = w;
    }
    return out;
  };

  // 地力＝6つの能力を芸風の重みで平均したもの（企画書3節）
  rules.power = function (abilities, styleKey, traitKeys) {
    const w = rules.weightsOf(styleKey, traitKeys);
    let sum = 0;
    let total = 0;
    for (const key of C().abilityKeys) {
      sum += abilities[key] * w[key];
      total += w[key];
    }
    return total > 0 ? sum / total : 0;
  };

  // 破天荒の帯（企画書6節）
  rules.chaosBand = function (value) {
    const bands = C().gauges.chaos.bands;
    for (const b of bands) if (value >= b.min) return b;
    return bands[bands.length - 1];
  };

  // 毎月の事件の確率（企画書6節の表）。危険水域は min で prob、max で probAtMax（その間は直線）。
  // モードの倍率（接待は半分。企画書11節）を掛ける。持ち味の効き（綱渡り上手・火種持ち）は T-412 で足す
  rules.incidentRate = function (chaos, modeKey) {
    const g = C().gauges.chaos;
    const band = rules.chaosBand(chaos);
    let p = band.prob;
    if (band.probAtMax !== undefined && g.max > band.min) {
      const t = Dopa.util.clamp((chaos - band.min) / (g.max - band.min), 0, 1);
      p = band.prob + (band.probAtMax - band.prob) * t;
    }
    return p * rules.modeOf(modeKey).incidentMult;
  };

  // 確率を「0.5%」「6%」の形の文字列にする（小数1桁まで。末尾の .0 は付けない）
  rules.percentText = function (p) {
    const v = Math.round(p * 1000) / 10;
    return (Number.isInteger(v) ? String(v) : v.toFixed(1)) + '%';
  };

  // 危険水域が近いか（企画書6節「80に届く前に知らせる」）
  rules.dangerNear = function (chaos) {
    const g = C().gauges.chaos;
    return chaos >= g.warnAt && chaos < g.retireFrom;
  };

  // コンビの見た目（Q-11：2人のうち目立つほう。強烈 ＞ 華あり ＞ ふつう）
  rules.comboLook = function (lookKeys) {
    let best = null;
    for (const key of lookKeys) {
      const look = rules.lookOf(key);
      if (!best || look.rank > best.rank) best = look;
    }
    return best;
  };

  // 素質の星（企画書2節：能力の合計と持ち味の金の数から決める）
  rules.starsOf = function (abilities, traitKeys) {
    const config = C();
    const s = config.gacha.stars;
    let score = 0;
    for (const key of config.abilityKeys) score += abilities[key];
    for (const key of traitKeys || []) if (rules.traitOf(key).color === 'gold') score += s.goldPoints;
    for (const level of s.levels) if (score >= level.min) return level.stars;
    return s.levels[s.levels.length - 1].stars;
  };

  // 審査員の表示名（企画書7節「権田 鉄心（重鎮）」）
  rules.judgeDisplay = function (key) {
    const j = rules.judgeOf(key);
    return Dopa.util.fill(C().text.judgeDisplay, { name: j.name, title: j.title });
  };

  // 解放した芸風の key（はじめの3つ＋保存の profile.unlocked）。config の並び順
  rules.availableStyles = function (unlocked) {
    const extra = Array.isArray(unlocked) ? unlocked : [];
    return C()
      .styles.filter((s) => s.unlock === 'always' || extra.indexOf(s.key) >= 0)
      .map((s) => s.key);
  };

  Dopa.rules = rules;
})(typeof globalThis !== 'undefined' ? globalThis : this);
