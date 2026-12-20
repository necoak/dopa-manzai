'use strict';
// 終わり方・エンディング・結果（企画書5節「続ける／解散する」・10節・Q-14・Q-15・D-U5・D-U6。T-415）。Dopa.ending
// （エンジンの内部。画面は view の ending・result を読む。保存（save.js）と見本（presets.js）も使う）。
// 純粋な計算。enter は渡された state（apply が複製したもの）を書き換えて、イベントを足す。
//
// 終わり方（state.end.reason）：full 10年の満了（10年目の年末の next）／disband 解散（1〜9年目の年末の disband。2回押し）／
// retire 事件で引退（引退の事件の next。年末を通らない）。どれも phase 'ending'（その後の人生）→ next → 'result'（結果）→ finish。
//
// エンディングの決め方（企画書10節）：終わったときの状態（終わり方・能力・ゲージ・実績）で候補を絞り（config.endings の cond）、
// 重み＝ base × 倍率の積（boosts）を計算し、流れ 'ending' で抽選する（確定演出はない）。
// 乱数の流れ 'ending'（Dopa.rng.stream(seed, 'ending')）：終わるときに1回だけ、候補（config.endings の並び順）から weighted を1回。
// 流れは seed だけで決まるので、同じ終わりの状態でもシードが違えば別のエンディングになりうる。ほかの流れには触らない。

(function (global) {
  const Dopa = (global.Dopa = global.Dopa || {});

  const ending = {};

  function C() {
    return Dopa.config;
  }
  function R() {
    return Dopa.rules;
  }
  function U() {
    return Dopa.util;
  }

  function yearLabel(n) {
    return U().fill(C().text.yearLabel, { n });
  }

  // =========================================================================
  // 終わったときの状態（エンディングの候補・重み、称号、解放の材料）
  // =========================================================================

  // 最高の到達の段（config.endingRules.reachOrder の添字。大会の記録がなければ -1）
  function bestIndex(history) {
    const order = C().endingRules.reachOrder;
    let best = -1;
    for (const h of history) best = Math.max(best, order.indexOf(h.reach));
    return best;
  }

  // state → 材料。reason を渡すと、まだ終わっていない state でも「その終わり方で終えたら」の材料を作る（見本とテスト用）
  ending.context = function (state, reason) {
    const config = C();
    const er = config.endingRules;
    const history = state.history || [];
    const end = state.end || {};
    const abilities = {};
    for (const k of config.abilityKeys) abilities[k] = U().show(state.abilities[k]);
    const policyYears = {};
    for (const p of config.policies) policyYears[p.key] = 0;
    for (const h of history) if (policyYears[h.policy] !== undefined) policyYears[h.policy] += 1;
    const bonds = {};
    let bondSum = 0;
    for (const j of state.judges) {
      bonds[j.key] = U().show(j.bond);
      bondSum += bonds[j.key];
    }
    const bi = bestIndex(history);
    return {
      reason: reason || end.reason || null,
      year: end.year || state.year,
      won: state.winYear !== null && state.winYear !== undefined,
      winYear: state.winYear === undefined ? null : state.winYear,
      wins: state.wins || 0, // 優勝の回数（D-020 (1)）
      bestStreak: state.bestStreak || 0, // 連続で優勝した数の最大（D-020 (1)）
      money: state.money === null || state.money === undefined ? C().money.start : state.money, // 所持金（D-020 (5)）
      finals: history.filter((h) => config.finalReaches.indexOf(h.reach) >= 0).length,
      deep: history.filter((h) => er.deepReaches.indexOf(h.reach) >= 0).length,
      best: bi >= 0 ? er.reachOrder[bi] : null,
      bestIndex: bi,
      // 事件なし（芸風「怪演」の解放・称号「品行方正の十年」）：数えるのは er.cleanCounts の重さ（炎上・活動自粛と引退）だけ。小さなボヤは数えない（D-011 (2)。T-416）
      clean: history.every((h) => !(h.incidents || []).some((k) => er.cleanCounts.indexOf(k) >= 0)),
      abilities,
      popularity: U().show(state.popularity),
      chaos: U().show(state.chaos),
      look: state.combo.look,
      style: state.combo.style,
      traits: R().comboTraits(state.combo),
      policyYears,
      bonds,
      bondSum,
    };
  };

  function condOk(cond, ctx) {
    const c = cond || {};
    if (c.reasons && c.reasons.indexOf(ctx.reason) < 0) return false;
    if (c.won && !ctx.won) return false;
    if (c.notWon && ctx.won) return false;
    if (c.finalsMin !== undefined && ctx.finals < c.finalsMin) return false;
    if (c.deepMin !== undefined && ctx.deep < c.deepMin) return false;
    if (c.popularityMin !== undefined && ctx.popularity < c.popularityMin) return false;
    if (c.chaosMin !== undefined && ctx.chaos < c.chaosMin) return false;
    if (c.ability && ctx.abilities[c.ability.key] < c.ability.min) return false;
    if (c.anyAbility && !c.anyAbility.keys.some((k) => ctx.abilities[k] >= c.anyAbility.min)) return false;
    if (c.policyYears && (ctx.policyYears[c.policyYears.key] || 0) < c.policyYears.min) return false;
    return true;
  }

  // 倍率1つ（docs/api.md 7.4節・config.endings の注）
  function boostOf(b, ctx) {
    const config = C();
    const er = config.endingRules;
    const years = config.years;
    let x = 0;
    switch (b.by) {
      case 'ability':
        x = ctx.abilities[b.key] / 100;
        break;
      case 'popularity':
        x = ctx.popularity / 100;
        break;
      case 'popularityLow':
        x = 1 - ctx.popularity / 100;
        break;
      case 'chaos':
        x = ctx.chaos / 100;
        break;
      case 'winEarly':
        x = ctx.won ? (years - ctx.winYear + 1) / years : 0;
        break;
      case 'finals':
        x = Math.min(1, ctx.finals / er.finalsCap);
        break;
      case 'deep':
        x = Math.min(1, ctx.deep / er.deepCap);
        break;
      case 'bond':
        x = (ctx.bonds[b.judge] || 0) / 100;
        break;
      case 'bondSum':
        x = Math.min(1, ctx.bondSum / er.bondSumCap);
        break;
      case 'policyYears':
        x = Math.min(1, (ctx.policyYears[b.key] || 0) / years);
        break;
      case 'modest':
        x = 1 - Math.max(0, ctx.bestIndex + 1) / er.reachOrder.length;
        break;
      case 'wins':
        x = Math.max(0, (ctx.wins || 0) - 1) / er.winsCap;
        break;
      case 'money':
        x = Math.max(0, ctx.money || 0) / er.moneyCap;
        break;
      case 'moneyLow':
        x = Math.max(0, -(ctx.money || 0)) / er.moneyLowCap;
        break;
      case 'won':
        return ctx.won ? b.mult : 1;
      case 'look':
        return ctx.look === b.key ? b.mult : 1;
      case 'trait':
        return ctx.traits.indexOf(b.key) >= 0 ? b.mult : 1;
      case 'style':
        return b.keys.indexOf(ctx.style) >= 0 ? b.mult : 1;
      default:
        return 1;
    }
    return 1 + b.coef * U().clamp(x, 0, 1);
  }

  // 候補と重み（config.endings の並び順。当てはまらないものは入れない）。Dopa.rules.endingWeights と同じもの
  ending.weights = function (ctx) {
    const out = [];
    for (const e of C().endings) {
      if (!condOk(e.cond, ctx)) continue;
      let w = e.base;
      for (const b of e.boosts || []) w *= boostOf(b, ctx);
      out.push({ key: e.key, weight: w });
    }
    return out;
  };

  // 抽選（流れ 'ending' で weighted を1回）。候補がなければ（表がどれも当てはまらないとき）表の最後の、終わり方の合うもの
  ending.draw = function (seed, ctx) {
    const list = ending.weights(ctx);
    if (!list.length) {
      const fallback = C().endings.filter((e) => !e.cond.reasons || e.cond.reasons.indexOf(ctx.reason) >= 0);
      return (fallback[fallback.length - 1] || C().endings[0]).key;
    }
    const rng = Dopa.rng.create(Dopa.rng.stream(seed, 'ending'));
    return rng.weighted(list, (c) => c.weight).key;
  };

  ending.endingOf = function (key) {
    return C().endings.find((e) => e.key === key) || null;
  };

  // 称号（config.titles の上から、当てはまる最初の1つ）
  ending.titleOf = function (ctx) {
    for (const t of C().titles) {
      const c = t.cond;
      if (c.won && !ctx.won) continue;
      if (c.streakMin !== undefined && !((ctx.bestStreak || 0) >= c.streakMin)) continue;
      if (c.winYearMin !== undefined && !(ctx.won && ctx.winYear >= c.winYearMin)) continue;
      if (c.winYearMax !== undefined && !(ctx.won && ctx.winYear <= c.winYearMax)) continue;
      if (c.bestIn && (ctx.won || c.bestIn.indexOf(ctx.best) < 0)) continue;
      if (c.reasons && c.reasons.indexOf(ctx.reason) < 0) continue;
      if (c.finalsMin !== undefined && ctx.finals < c.finalsMin) continue;
      if (c.clean && !ctx.clean) continue;
      if (c.yearMax !== undefined && ctx.year > c.yearMax) continue;
      return c.streakMin !== undefined ? Object.assign({}, t, { label: U().fill(t.label, { n: ctx.bestStreak }) }) : t; // 「{n}連覇」（D-021 (3)）
    }
    return C().titles[C().titles.length - 1];
  };

  // このプレイで解放の条件を満たした芸風（はじめから使えるものは入れない。config の並び順）
  ending.earnedStyles = function (ctx) {
    return C()
      .styles.filter((s) => (s.unlock === 'final' && ctx.finals >= 1) || (s.unlock === 'win' && ctx.won) || (s.unlock === 'clean10' && ctx.reason === 'full' && ctx.clean))
      .map((s) => s.key);
  };

  // =========================================================================
  // 終わる（career.js から）
  // =========================================================================

  ending.enter = function (state, events, reason) {
    if (!state.end) state.end = { reason, year: state.year, month: null, ending: null };
    if (!state.end.ending) state.end.ending = ending.draw(state.seed, ending.context(state));
    state.phase = 'ending';
    events.push({ type: 'ended', reason: state.end.reason, label: C().text.endReasons[state.end.reason], year: state.end.year, ending: ending.view(state) });
  };

  // =========================================================================
  // view（乱数を引かない）
  // =========================================================================

  function fillLines(e, state, ctx) {
    const values = { name: state.combo.name, years: ctx.year, winYear: ctx.winYear, finals: ctx.finals };
    return e.lines.map((l) => U().fill(l, values));
  }

  // 年ごとの要約（エンディングのカード・名鑑の「これまでの年表」と同じ形）
  ending.summary = function (history) {
    return history.map((h) => ({ year: h.year, yearLabel: h.yearLabel, policy: h.policy, policyLabel: h.policyLabel, reach: h.reach, reachLabel: h.reachLabel }));
  };

  ending.view = function (state) {
    if ((state.phase !== 'ending' && state.phase !== 'result') || !state.end || !state.end.ending) return null;
    const t = C().text;
    const ctx = ending.context(state);
    const e = ending.endingOf(state.end.ending);
    return {
      key: e.key,
      title: e.title,
      heading: t.ending.title,
      lines: fillLines(e, state, ctx),
      added: !!e.added,
      reason: ctx.reason,
      reasonLabel: t.endReasons[ctx.reason],
      year: ctx.year,
      yearLabel: yearLabel(ctx.year),
      endedText: U().fill(t.ending.endedAt[ctx.reason], { n: ctx.year }),
      name: state.combo.name,
      summary: ending.summary(state.history),
    };
  };

  function achievementText(ctx) {
    const t = C().text;
    if (ctx.won) return U().fill(t.result.won, { n: ctx.winYear });
    if (ctx.best) return U().fill(t.result.best, { label: t.reach[ctx.best] });
    return t.result.none;
  }

  function finalsText(ctx) {
    const t = C().text.result;
    return ctx.finals > 0 ? U().fill(t.finals, { n: ctx.finals }) : t.finalsNone;
  }

  // 結果（終わったあと。phase が ending・result のとき）。seen はこのプレイを始める前に見たもの（create の seenEndings・seenTraits）
  ending.result = function (state) {
    if (!state || (state.phase !== 'ending' && state.phase !== 'result') || !state.end || !state.end.ending) return null;
    const config = C();
    const t = config.text;
    const ctx = ending.context(state);
    const e = ending.endingOf(state.end.ending);
    const style = R().styleOf(state.combo.style);
    const mode = R().modeOf(state.mode);
    const title = ending.titleOf(ctx);
    const achievement = achievementText(ctx);
    const finals = finalsText(ctx);
    const copyText = t.result.copy
      .map((line) =>
        U().fill(line, {
          game: config.title,
          version: config.version,
          tournament: config.tournament,
          name: state.combo.name,
          style: style.label,
          mode: mode.label,
          achievement,
          finals,
          reason: t.endReasons[ctx.reason],
          title: title.label,
          ending: e.title,
        }),
      )
      .join('\n');
    const seen = state.seen || { endings: [], traits: [] };
    const unlocked = ending
      .earnedStyles(ctx)
      .filter((k) => state.unlocked.indexOf(k) < 0)
      .map((k) => {
        const s = R().styleOf(k);
        return { key: k, label: s.label, note: s.unlockNote, text: U().fill(t.result.unlocked, { label: s.label }) };
      });
    const newEndings = seen.endings.indexOf(e.key) >= 0 ? [] : [{ key: e.key, title: e.title, text: U().fill(t.result.newEnding, { title: e.title }) }];
    const newTraits = (state.traitLog || [])
      .filter((k) => seen.traits.indexOf(k) < 0)
      .map((k) => {
        const tr = R().traitOf(k);
        return { key: k, label: tr.label, color: tr.color, colorLabel: R().colorOf(tr.color).label, text: U().fill(t.result.newTrait, { label: tr.label }) };
      });
    return {
      heading: t.result.title,
      name: state.combo.name,
      style: style.key,
      styleLabel: style.label,
      mode: mode.key,
      modeLabel: mode.label,
      reason: ctx.reason,
      reasonLabel: t.endReasons[ctx.reason],
      year: ctx.year,
      yearLabel: yearLabel(ctx.year),
      won: ctx.won,
      winYear: ctx.winYear,
      winYearLabel: ctx.won ? yearLabel(ctx.winYear) : null,
      best: ctx.won ? 'won' : ctx.best,
      bestLabel: ctx.won ? t.reach.won : ctx.best ? t.reach[ctx.best] : null,
      achievement,
      // 優勝の回数・連覇・所持金（D-020 (1)・(5)）
      wins: ctx.wins,
      winsText: ctx.wins > 0 ? U().fill(t.result.wins, { n: ctx.wins }) : null,
      bestStreak: ctx.bestStreak,
      streakText: ctx.bestStreak >= 2 ? U().fill(t.result.streak, { n: ctx.bestStreak }) : null,
      money: ctx.money,
      moneyText: Dopa.career.moneyText(ctx.money),
      finals: ctx.finals,
      finalsLabel: finals,
      title: { key: title.key, label: title.label, note: title.note, heading: t.result.titleLabel },
      ending: { key: e.key, title: e.title },
      copyText,
      unlocked,
      newEndings,
      newTraits,
      closed: !!state.finished,
    };
  };

  ending.resultView = function (state) {
    return state.phase === 'result' ? ending.result(state) : null;
  };

  Dopa.ending = ending;
  if (Dopa.rules) Dopa.rules.endingWeights = ending.weights;
})(typeof globalThis !== 'undefined' ? globalThis : this);
