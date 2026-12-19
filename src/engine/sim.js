'use strict';
// 自動プレイの選び方（企画書15節「バランス設計」の遊び方。docs/api.md 9.5節）。Dopa.sim。
// T-415 では、見本（presets.js）が使う選び方 choose だけを置く。playOne・many・stats は T-416 で足す（tools/sim.mjs は many があるかで測るかを決める）。
//
// 遊び方（strategy）：
//   smart（かしこい）：能力の低いところ（芸風の重みの大きい能力）を伸ばす方針を選び、破天荒を60前後に保つ（60以上なら破天荒の下がる方針）。
//                      好みの分かった審査員が自分の芸風を好きで、縁がまだ低ければ、その人と先輩と飲み歩く。分かれ道はいちばん安全なもの（最後の選択肢）。
//                      決勝の1本目は鉄板。解散しない
//   random（でたらめ）：出せる操作から等しく選ぶ（方針は5つから等しく、先輩と飲み歩くなら審査員を12人から）。解散も選ぶ
//   aggressive（攻め）：毎年「地下ライブで尖る」か「先輩と飲み歩く」（年で交互）、分かれ道はいつも最初の選択肢（攻める）。解散しない
// pick(n) は 0〜n−1 の整数を返す関数（でたらめのときだけ使う。ゲームの乱数とは別。ゲームの乱数の流れは変えない）。
// 選び方は view と state を読むだけで、乱数を引かない（smart・aggressive）。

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

  // いまの state で、遊び方 strategy が出す操作（actions(state) の1つ）。出せる操作がなければ null
  sim.choose = function (state, strategy, pick) {
    const acts = Dopa.engine.actions(state);
    if (!acts.length) return null;
    const plain = acts.filter((a) => !a.confirm);
    if (strategy === 'random') {
      if (acts[0].type === 'policy') return randomPolicy(acts, pick);
      return acts[pick(acts.length)];
    }
    if (acts[0].type === 'policy') return strategy === 'aggressive' ? aggressivePolicy(state, acts) : smartPolicy(state, acts);
    if (state.phase === 'fork' && strategy === 'aggressive') return acts[0];
    return plain[plain.length - 1] || acts[acts.length - 1];
  };

  Dopa.sim = sim;
})(typeof globalThis !== 'undefined' ? globalThis : this);
