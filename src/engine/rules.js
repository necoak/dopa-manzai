'use strict';
// 規則の小さな関数（docs/api.md 2節）。Dopa.rules。
// 乱数を引かない純粋な計算だけを置く（引くものは engine.js が、決まった流れの乱数で行う）。
// 数値はすべて Dopa.config から読む。
//
// T-411 で置いたもの：表を引く、地力（芸風の重み）、破天荒の帯と毎月の事件の確率、素質の星、コンビの見た目。
// T-412 で足したもの：事件の確率の持ち味と方針の効き、確率の見せ方（D-006）、事件の重さの重み、予選の点と出来のリール、見込み。
// T-413 で足したもの：持ち味「理屈抜き」の地力、舞台（準々決勝・準決勝・敗者復活戦）の地力と出来の分布、敗者復活戦の投票。
// 持ち味の効きのうち決勝のもの（決勝の ±1 など）は T-414 で足す。

(function (global) {
  const Dopa = (global.Dopa = global.Dopa || {});

  const rules = {};

  // よく呼ぶ Math の関数を先に手元に置く（テストと sim は vm の中でエンジンを動かすので、毎回探すと遅い。T-413。値は変わらない）
  const floor = Math.floor;
  const max = Math.max;
  const min = Math.min;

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
  rules.forkOf = (key) => lookup(C().forks.list, key, '分かれ道');
  rules.severityOf = (key) => lookup(C().incidents.severities, key, '事件の重さ');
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

  // 地力＝6つの能力を芸風の重みで平均したもの（企画書3節）。
  // 持ち味「理屈抜き」（演技と圧が地力に1.5倍で効く。T-413）：その能力の値を powerMult 倍にして足す（割る数＝重みの合計は変えない）
  rules.power = function (abilities, styleKey, traitKeys) {
    const w = rules.weightsOf(styleKey, traitKeys);
    const raw = rules.hasTrait(traitKeys, 'raw_power') ? C().traitEffects.raw_power.powerMult : null;
    let sum = 0;
    let total = 0;
    for (const key of C().abilityKeys) {
      const mult = raw && raw[key] !== undefined ? raw[key] : 1;
      sum += abilities[key] * w[key] * mult;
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

  // コンビ（2人）の持ち味の key の一覧
  rules.comboTraits = function (combo) {
    if (!combo) return [];
    const out = [];
    for (const m of combo.members) for (const t of m.traits) out.push(t);
    return out;
  };
  rules.hasTrait = (traitKeys, key) => (traitKeys || []).indexOf(key) >= 0;

  // 帯だけで決まる毎月の事件の確率（企画書6節の表）。危険水域は min で prob、max で probAtMax（その間は直線）
  rules.bandRate = function (chaos) {
    const g = C().gauges.chaos;
    const band = rules.chaosBand(chaos);
    let p = band.prob;
    if (band.probAtMax !== undefined && g.max > band.min) {
      const t = Dopa.util.clamp((chaos - band.min) / (g.max - band.min), 0, 1);
      p = band.prob + (band.probAtMax - band.prob) * t;
    }
    return p;
  };

  // 毎月の事件の確率（企画書6節）。帯の確率 → 持ち味「火種持ち」の下限 → 方針の倍率（地下ライブで尖る・先輩と飲み歩く）
  // → 持ち味「綱渡り上手」の半分 → モードの倍率（接待は半分。企画書11節）。opts：{ traits, policy }（省けば効きなし）
  rules.incidentRate = function (chaos, modeKey, opts) {
    const config = C();
    const o = opts || {};
    const traits = o.traits || [];
    const fx = config.traitEffects;
    let p = rules.bandRate(chaos);
    if (rules.hasTrait(traits, 'tinder')) p = Math.max(p, fx.tinder.incidentFloor);
    if (o.policy) {
      const pe = config.policyEffects[o.policy] || {};
      if (pe.incidentMult !== undefined) p *= pe.incidentMult;
    }
    if (rules.hasTrait(traits, 'tightrope')) p *= fx.tightrope.incidentMult;
    p *= rules.modeOf(modeKey).incidentMult;
    return Dopa.util.clamp(p, 0, 1);
  };

  // 確率を「0.25%」「0.5%」「6%」「10.5%」の形の文字列にする（D-006 (1)：1%未満は小数2桁、1%以上は小数1桁。末尾の0は付けない）
  rules.percentText = function (p) {
    const P = C().percent;
    const v = p * P.scale;
    const digits = v < P.smallBelow ? P.smallDigits : P.digits;
    const unit = Math.pow(10, digits);
    // 整数で四捨五入する（D-007 (3)）。まず guardDigits 桁ぶん細かい整数にして浮動小数のずれを消し、
    // そのあと半分を足して整数の割り算で切る（8.25%→8.3%、10.05%→10.1%。ちょうど半分は上へ）
    const guard = Math.pow(10, P.guardDigits);
    const fine = Math.round(v * unit * guard) + guard / 2;
    const n = (fine - (fine % guard)) / guard;
    return String(n / unit) + '%';
  };

  // 事件の重さの重み（企画書6節「破天荒が高いほど、重い事件が出やすくなります」）。引退は retireFrom 以上のときだけ
  rules.severityWeights = function (chaos) {
    const config = C();
    const g = config.gauges.chaos;
    const W = config.incidents.weights;
    const band = rules.chaosBand(chaos);
    const out = {};
    for (const sev of config.incidents.severities) {
      let w = W[band.key][sev.key];
      if (band.key === 'danger' && g.max > band.min) {
        const t = Dopa.util.clamp((chaos - band.min) / (g.max - band.min), 0, 1);
        w = W.danger[sev.key] + (W.dangerAtMax[sev.key] - W.danger[sev.key]) * t;
      }
      if (sev.key === 'retire' && chaos < g.retireFrom) w = 0;
      out[sev.key] = w;
    }
    return out;
  };

  // ---------------------------------------------------------------------------
  // 予選（企画書8節）：点数＝地力（芸風の重み）＋通好みの足し＋出来（出来のリール）
  // ---------------------------------------------------------------------------
  rules.prelimPower = function (abilities, styleKey, traitKeys) {
    let p = rules.power(abilities, styleKey, traitKeys);
    if (rules.hasTrait(traitKeys, 'niche')) p += C().traitEffects.niche.prelimPower;
    return p;
  };

  // 出来のリールの確率（合計1）。ctx：{ abilities, chaos, mode, traits, style, look, prelim, december, qualStep }
  //   破天荒の帯（優等生は上の役 ×、好感度の盾で消える。危ない・危険水域は上下とも ×）、ボケ（上の役）、構成（すべった）、
  //   予選だけの効き（見た目「強烈」の下の役、影絵で分かるの「すべった」）、自分たちの型（システム漫才の上の役）、
  //   息切れ（12月の上の役）、接待（上の役）を重みに掛けて割り戻す。qualStep 段だけ上にずらす（ネタ作りにこもる）
  rules.performProbs = function (ctx) {
    const config = C();
    const R = config.performReel;
    const fx = config.traitEffects;
    const traits = ctx.traits || [];
    const band = rules.chaosBand(ctx.chaos);
    const bm = R.bands[band.key];
    let top = bm.top;
    if (band.key === 'model' && top < 1 && fx.goodwill.keepTop && rules.hasTrait(traits, 'goodwill')) top = 1;
    const ab = ctx.abilities;
    top *= Dopa.util.clamp(1 + (ab.boke - R.boke.center) * R.boke.perPoint, R.boke.min, R.boke.max);
    if (rules.hasTrait(traits, 'own_style') && ctx.style === fx.own_style.style) top *= fx.own_style.topMult;
    if (ctx.december && rules.hasTrait(traits, 'short_breath')) top *= fx.short_breath.decemberTopMult;
    top *= rules.modeOf(ctx.mode).performBoost;
    let flop = Dopa.util.clamp(1 - (ab.structure - R.structure.center) * R.structure.perPoint, R.structure.min, R.structure.max);
    let bot = bm.bottom;
    if (ctx.prelim) {
      const le = config.lookEffects[ctx.look] || {};
      if (le.prelimBottomMult !== undefined) bot *= le.prelimBottomMult;
      if (rules.hasTrait(traits, 'silhouette')) flop *= fx.silhouette.prelimFlopMult;
    }
    let probs = R.tiers.map((tier) => {
      let w = tier.prob;
      if (R.top.indexOf(tier.key) >= 0) w *= top;
      if (R.bottom.indexOf(tier.key) >= 0) w *= bot;
      if (tier.key === R.flop) w *= flop;
      return max(0, w);
    });
    const step = ctx.qualStep || 0;
    for (let s = 0; s < step; s += 1) {
      const shifted = probs.map(() => 0);
      for (let i = 0; i < probs.length; i += 1) shifted[min(i + 1, probs.length - 1)] += probs[i];
      probs = shifted;
    }
    let sum = 0;
    for (const w of probs) sum += w;
    return R.tiers.map((tier, i) => ({ tier, prob: sum > 0 ? probs[i] / sum : 1 / R.tiers.length }));
  };

  // 舞台（T-413）：準々決勝は予選（ボーダーのあるラウンド）なので予選の地力（通好み +3）、準決勝・敗者復活戦は地力だけ
  rules.isPrelimRound = function (round) {
    return round !== C().stages.sf.key && round !== C().stages.revival.key;
  };
  rules.stagePower = function (abilities, styleKey, traitKeys, round) {
    return rules.isPrelimRound(round) ? rules.prelimPower(abilities, styleKey, traitKeys) : rules.power(abilities, styleKey, traitKeys);
  };
  // 舞台の出来のリールの分布。ctx は performProbs と同じ（prelim・december・qualStep は round から決める。qualStep は予選のときだけ ctx.qualStep）
  rules.stageProbs = function (ctx, round) {
    const prelim = rules.isPrelimRound(round);
    return rules.performProbs(Object.assign({}, ctx, { prelim, december: !prelim, qualStep: prelim ? ctx.qualStep || 0 : 0 }));
  };

  // 敗者復活戦の投票の点（企画書8節「予選の式の点＋人気×係数」。Q-01）。応援される人柄は強く、通好みは不利（企画書4節）
  rules.revivalVote = function (popularity, traitKeys) {
    const config = C();
    let v = popularity * config.stages.revival.popularityCoef;
    let bonus = 0;
    for (const key of ['beloved', 'niche']) {
      if (!rules.hasTrait(traitKeys, key)) continue;
      const fx = config.traitEffects[key];
      v *= fx.voteMult;
      bonus += fx.voteBonus;
    }
    return Math.round(v + bonus);
  };

  // 予選の点数（表示は切り捨て）
  rules.prelimScore = function (power, delta) {
    return floor(power + delta);
  };

  // ボーダーを通る確率（出来のリールの分布から正確に。乱数を引かない）
  rules.passProb = function (power, border, probs) {
    let p = 0;
    for (const row of probs) if (rules.prelimScore(power, row.tier.delta) >= border) p += row.prob;
    return p;
  };

  // 確率 → 見込みの言葉（config.outlook.levels）
  rules.outlookLevel = function (p) {
    const levels = C().outlook.levels;
    for (const lv of levels) if (p >= lv.min) return lv;
    return levels[levels.length - 1];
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
