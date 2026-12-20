'use strict';
// 大会とライバル（企画書7節「今年の審査員の発表」・8節「大会」・9節「ライバル」。T-413）。Dopa.contest（エンジンの内部。画面は読まない）。
// career.js と engine.js から呼ぶ。純粋な計算で、渡された state（apply が複製したもの）を書き換えて、イベントを足す。
//
// 1年の大会の進め方（docs/api.md 4節）：
//   policy（年のはじめ）：openSeason … ライバルのその年（事件・縁・1〜3回戦・準々決勝・準決勝・敗者復活戦の出来）を先に全部引く。
//                                       自分の選び方で引く回数が変わらないので、ライバルの結果は自分の操作によらない
//   3回戦を通った timeline の next：enterQuarter → phase 'stage'（準々決勝）
//   stage：perform（自分の出来を引く）→ next（準決勝・敗者復活戦・決勝の顔ぶれ（final.js）・年末へ）
//   年末（career の enterYearEnd）：closeSeason … 準決勝・敗者復活戦の決まり、審査員の発表（まだなら）、決勝と最終決戦（自分が出ない年。final.js）、
//                                               ライバルの1年（卒業・優勝・引退の組を外す、縁 −5、伸びる、新結成）、年末のニュース
//
// 乱数の流れ（docs/api.md 3節）。D-009 (4)：ライバルの毎年の分は、ライバルごとの流れに分けた（T-414）。
// だから自分が優勝してある組が残っても（ほかの組が外れても）、ほかの組の事件・縁・大会の出来・伸びは変わらない：
//   'rivals' 0（commit で1回）：はじめの40組
//   'rivals' 年/組の id（policy で1回）：その組の事件 → 縁 → 大会（1回戦〜準々決勝、通れば準決勝・敗者復活戦）
//   'rivals' 年（policy で1回）：名前のない組の点
//   'rivalGrow' 年/組の id（年末）：その組の1年の伸び
//   'rivalNew' 結成の年/何組目（年末）：新しく結成する組
//   'names'（名前の並び。乱数を引いて作る並びで、組を作った枠の順に割り当てる。毎回同じ並びを作り直す）
//   'contest' 年（policy で作る。state.rng.contest）：自分の舞台の出来（準々決勝 → 準決勝 → 敗者復活戦 → 決勝 → 最終決戦。披露するたびに1回）
//   'panel' 年（発表のときに1回）：今年の審査員7人
//   'final' 年・'final' 年/組の id（決勝。final.js）
// それぞれの中の引く順は docs/api.md 3節と、下の関数の頭のコメント。

(function (global) {
  const Dopa = (global.Dopa = global.Dopa || {});

  const contest = {};

  function C() {
    return Dopa.config;
  }
  function R() {
    return Dopa.rules;
  }
  function U() {
    return Dopa.util;
  }

  const ME = 'me';

  // よく呼ぶ組み込みのものを先に手元に置く（テストと sim は vm の中でエンジンを動かすので、毎回探すと遅い。値は変わらない）
  const floor = Math.floor;
  const round = Math.round;
  const mathMax = Math.max;
  const mathMin = Math.min;
  const pow = Math.pow;
  const keysOf = Object.keys;
  const assign = Object.assign;
  const SetOf = Set;

  // =========================================================================
  // 小道具
  // =========================================================================

  function yearN(r, year) {
    return year - r.formed + 1;
  }
  function yearLabelOf(n) {
    return U().fill(C().text.yearLabel, { n });
  }
  function monthLabel(m) {
    return U().fill(C().text.monthLabel, { n: m });
  }
  function rivalById(state, id) {
    for (const r of state.rivals) if (r.id === id) return r;
    return null;
  }
  function entryOf(state, id) {
    for (const e of state.season.entries) if (e.id === id) return e;
    return null;
  }
  function growthOf(key) {
    for (const g of C().rivals.growths) if (g.key === key) return g;
    return C().rivals.growths[0];
  }
  function playerTraits(state) {
    return R().comboTraits(state.combo);
  }
  function normalMode() {
    return C().modes[0].key;
  }
  function stageOf(round) {
    return C().stages[round];
  }
  function finalsLabel(n) {
    const t = C().text;
    return n <= 1 ? t.finalsFirst : U().fill(t.finalsNth, { n });
  }

  // 書き換える前に自分の写しに取り替える（engine.apply は rivals の1組ずつと season を前の state と共有している。engine.js の cloneState）
  function ownRivals(state) {
    state.rivals = state.rivals.map((r) => U().clone(r));
  }
  function ownRival(state, id) {
    const i = state.rivals.findIndex((r) => r.id === id);
    if (i < 0) return null;
    state.rivals[i] = U().clone(state.rivals[i]);
    return state.rivals[i];
  }
  function ownSeason(state) {
    if (state.season) state.season = U().clone(state.season);
  }

  // 出来のリールの1回（分布から引く）
  function drawTier(rng, probs) {
    return rng.weighted(probs, (row) => row.prob).tier;
  }

  // ライバルの出来の文脈（見た目は持たない。モードは通常。ネタ作りの +1段はない）
  function rivalCtx(r) {
    return { abilities: r.abilities, chaos: r.chaos, mode: normalMode(), traits: r.traits, style: r.style, look: null, qualStep: 0 };
  }
  // 自分の出来の文脈（予選のときだけネタ作りにこもるの +1段）
  function playerCtx(state) {
    const pe = (state.policy && C().policyEffects[state.policy.key]) || {};
    return { abilities: state.abilities, chaos: state.chaos, mode: state.mode, traits: playerTraits(state), style: state.combo.style, look: state.combo.look, qualStep: pe.qualStep || 0 };
  }
  function rivalPower(r, round) {
    return R().stagePower(r.abilities, r.style, r.traits, round);
  }
  function playerPower(state, round) {
    return R().stagePower(state.abilities, state.combo.style, playerTraits(state), round);
  }

  // =========================================================================
  // ライバルを作る・育てる（企画書9節）
  // =========================================================================

  // 名前の並び（D-009 (4)。T-414）：上の語＋下の語の全部から自分の名前を除き、流れ 'names' で shuffle した並び。
  // 組を作った枠（slot）ごとに名前が1つに決まる（はじめの組は 0〜39、結成 f 年目（f ≥ 2）の k 組目は count ×（f − 1）＋ k）。
  // 枠だけで決まるので、自分の選択や優勝で、ほかの組の名前は変わらない（D-009 (4)）。乱数の続きは持たない（毎回同じ並びを作り直す）。
  //
  // 上の語の重なりを減らす（D-016 の追加 (a)）：枠の順に、並びの「枠の番目」から順に見て、まだどの枠も使っていない名前のうち、
  // 上の語が「その時にいるはずの組と自分」でいちばん使われていないものの最初の1つを選ぶ。
  // 「いるはずの組」は枠の数だけで決める（優勝・引退で外れることは数えず、結成10年目の卒業だけで外れ、新結成は卒業で減った分を
  // 足して count 組に戻す（最低 minNew 組）と見なした組）。実際の組と少しずれるが、自分の選択で名前が変わらないようにするため
  let poolCache = { key: null, list: null, names: null, slots: null };
  function namePool(state) {
    const N = C().names;
    const own = state.combo ? state.combo.name : '';
    const key = state.seed + '/' + own;
    if (poolCache.key === key) return poolCache;
    const all = [];
    for (let u = 0; u < N.upper.length; u += 1) for (const l of N.lower) if (N.upper[u] + l !== own) all.push({ name: N.upper[u] + l, u });
    const list = Dopa.rng.create(Dopa.rng.stream(state.seed, 'names')).shuffle(all);
    // 自分の上の語（いちばん長く一致するもの）
    let ownU = -1;
    for (let u = 0; u < N.upper.length; u += 1) if (own.indexOf(N.upper[u]) === 0 && (ownU < 0 || N.upper[u].length > N.upper[ownU].length)) ownU = u;
    poolCache = { key, list, ownU, names: {}, used: {}, base: [], done: -1 };
    return poolCache;
  }
  // 枠 slot の結成の年と、何組目か（はじめの組は k = −1）
  function slotInfo(slot) {
    const RV = C().rivals;
    if (slot < RV.count) return { formed: 1 - (slot % RV.startYears), k: -1 };
    return { formed: Math.floor(slot / RV.count) + 1, k: slot % RV.count };
  }
  // 枠 slot の名前を、枠の順に決めていく
  function nameAt(state, slot) {
    const P = namePool(state);
    const RV = C().rivals;
    const nUpper = C().names.upper.length;
    while (P.done < slot) {
      const s = P.done + 1;
      const info = slotInfo(s);
      if (info.k === 0) {
        // 結成 f 年目のはじめ：いるはずの組の数から、いるはずの新結成の数を決める
        let alive = 0;
        for (const b of P.base) if (b.formed > info.formed - RV.graduateAt) alive += 1;
        P.newBase = mathMax(RV.minNew, RV.count - alive);
      }
      const counts = [];
      for (let u = 0; u < nUpper; u += 1) counts.push(0);
      if (P.ownU >= 0) counts[P.ownU] += 1;
      for (const b of P.base) if (b.formed > info.formed - RV.graduateAt) counts[b.u] += 1;
      // 同じ年の、いるはずの数を超えた枠（優勝・引退で外れた分の新結成）は、その年の自分より前の枠を数える
      if (info.k >= P.newBase) for (let k = P.newBase; k < info.k; k += 1) counts[P.names[s - info.k + k].u] += 1;
      let low = Infinity;
      for (const c of counts) low = mathMin(low, c);
      let pick = null;
      let fallback = null;
      for (let i = 0; i < P.list.length && !pick; i += 1) {
        const e = P.list[(s + i) % P.list.length];
        if (P.used[e.name]) continue;
        if (counts[e.u] === low) pick = e;
        else if (!fallback) fallback = e;
      }
      pick = pick || fallback || P.list[s % P.list.length];
      P.names[s] = pick;
      P.used[pick.name] = true;
      if (info.k < 0 || info.k < P.newBase) P.base.push({ formed: info.formed, u: pick.u });
      P.done = s;
    }
    return P.names[slot].name;
  }
  // 新しく結成する組の枠と id（結成の年 formed ≥ 2 の k 組目。0から）
  function newSlot(formed, k) {
    return C().rivals.count * (formed - 1) + k;
  }
  function newId(formed, k) {
    return 'r' + (formed * C().rivals.idBlock + k + 1);
  }

  // 1組を作る。引く順：芸風 weighted → 伸びしろ weighted → 能力6つを config の順に（揺れ between → 上乗せ between）
  //   → 破天荒（芸風の幅 between → 足し between）→ 人気 between → 持ち味の数 weighted → 持ち味ごとに（色 weighted → 持ち味 int）。
  // 名前は枠 slot の名前（namePool。引かない）、id は渡されたもの
  function newRival(state, rng, formed, growthKeys, slot, id) {
    const config = C();
    const RV = config.rivals;
    const style = rng.weighted(config.styles, (s) => RV.styleWeights[s.key] || 0);
    const pool = growthKeys ? RV.growths.filter((g) => growthKeys.indexOf(g.key) >= 0) : RV.growths;
    const growth = rng.weighted(pool, (g) => g.weight);
    const name = nameAt(state, slot);
    const abilities = {};
    for (const key of config.abilityKeys) {
      const v = style.start[key] + rng.between(RV.jitter[0], RV.jitter[1]) + rng.between(RV.startBonus[0], RV.startBonus[1]);
      abilities[key] = R().clampAbility(v);
    }
    const g = config.gauges;
    const chaos = U().clamp(rng.between(style.chaos[0], style.chaos[1]) + rng.between(RV.chaos.extra[0], RV.chaos.extra[1]), g.chaos.min, g.chaos.max);
    const popularity = U().clamp(rng.between(RV.popularity.start[0], RV.popularity.start[1]), g.popularity.min, g.popularity.max);
    const counts = RV.traitCountWeights.map((w, n) => ({ n, w }));
    const count = rng.weighted(counts, (c) => c.w).n;
    const traits = [];
    for (let i = 0; i < count; i += 1) {
      const color = rng.weighted(config.traitColors, (c) => config.gacha.traitColorWeights[c.key]).key;
      const candidates = config.traits.filter((t) => t.color === color && traits.indexOf(t.key) < 0);
      if (!candidates.length) continue;
      traits.push(candidates[rng.int(candidates.length)].key);
    }
    state.rivalSeq += 1;
    state.rivalNames.push(name);
    return {
      id,
      name,
      style: style.key,
      growth: growth.key,
      formed, // 結成した年（自分の年の数え方。自分の結成が1。結成何年目＝今の年 − formed + 1）
      abilities,
      chaos,
      popularity,
      traits,
      bonds: {}, // 審査員との縁（key → 1〜100。0 の人は持たない。Q-04）
      finals: 0, // 決勝に出た回数
      lastFinal: null, // いちばん最近に決勝に出た年
      runnerUp: null, // 最終決戦で2位だった年（二つ名「前年の準優勝」。T-414）
      revival: null, // 敗者復活戦から決勝に上がった年（二つ名「敗者復活から」）
      won: null, // 優勝した年（次の年から出ない）
      sync: false, // 同期（自分と同じ年に結成。伸びしろ A 以上）
    };
  }

  // 1年分伸びる。引く順：能力6つを config の順に（伸び between → 重みの大きい能力なら足し between）→ 人気 between → 売れる chance →（当たれば）伸び between → 破天荒 between
  function grow(rng, r) {
    const config = C();
    const RV = config.rivals;
    const g = growthOf(r.growth);
    const heavy = R().styleOf(r.style).heavy;
    for (const key of config.abilityKeys) {
      let amount = rng.between(g.ability[0], g.ability[1]);
      if (heavy.indexOf(key) >= 0) amount += rng.between(RV.heavyBonus[0], RV.heavyBonus[1]);
      r.abilities[key] = R().clampAbility(r.abilities[key] + amount);
    }
    const gp = config.gauges.popularity;
    let pop = rng.between(g.popularity[0], g.popularity[1]);
    if (rng.chance(RV.popularity.breakChance)) pop += rng.between(RV.popularity.breakRange[0], RV.popularity.breakRange[1]);
    r.popularity = U().clamp(r.popularity + pop, gp.min, gp.max);
    const gc = config.gauges.chaos;
    r.chaos = U().clamp(r.chaos + rng.between(RV.chaos.yearly[0], RV.chaos.yearly[1]), gc.min, gc.max);
  }

  // はじめの組の、結成から今までの年数ぶんの伸び（years 年。1年ずつ grow をくり返すより引く回数が少ない形。commit の1回だけ）。
  // 引く順：能力6つを config の順に（伸び between（1年の幅の years 倍）→ 重みの大きい能力なら足し between（years 倍））
  //   → 人気 between（years 倍）→ 売れる chance（years 年のうち1回でも）→（当たれば）伸び between → 破天荒を1年ずつ between
  function growYears(rng, r, years) {
    const config = C();
    const RV = config.rivals;
    const g = growthOf(r.growth);
    const heavy = R().styleOf(r.style).heavy;
    for (const key of config.abilityKeys) {
      let amount = rng.between(g.ability[0] * years, g.ability[1] * years);
      if (heavy.indexOf(key) >= 0) amount += rng.between(RV.heavyBonus[0] * years, RV.heavyBonus[1] * years);
      r.abilities[key] = R().clampAbility(r.abilities[key] + amount);
    }
    const gp = config.gauges.popularity;
    let pop = rng.between(g.popularity[0] * years, g.popularity[1] * years);
    if (rng.chance(1 - pow(1 - RV.popularity.breakChance, years))) pop += rng.between(RV.popularity.breakRange[0], RV.popularity.breakRange[1]);
    r.popularity = U().clamp(r.popularity + pop, gp.min, gp.max);
    const gc = config.gauges.chaos;
    for (let k = 0; k < years; k += 1) r.chaos = U().clamp(r.chaos + rng.between(RV.chaos.yearly[0], RV.chaos.yearly[1]), gc.min, gc.max);
  }

  // 縁を足す（Q-04：人気に比例した量を1〜2人に）。引く順：人数 weighted → 1人ずつ審査員 int（まだ選んでいない人から）。
  // mult は量の倍率（はじめの組が、これまでの年に貯めた分。ふだんは1）
  function gainBonds(rng, r, mult) {
    const config = C();
    const B = config.rivals.bonds;
    const n = rng.weighted(B.countWeights, (c) => c.weight).n;
    let amount = mathMax(B.min, round(r.popularity * B.perPopularity)) * (mult || 1);
    if (R().hasTrait(r.traits, 'beloved')) amount = round(amount * config.traitEffects.beloved.bondMult);
    const pool = config.judges.map((j) => j.key);
    const g = config.gauges.bond;
    for (let i = 0; i < n && pool.length; i += 1) {
      const key = pool.splice(rng.int(pool.length), 1)[0];
      r.bonds[key] = U().clamp((r.bonds[key] || 0) + amount, g.min, g.max);
    }
  }

  // 年末の縁 −5（自分と同じ減り。0 になった人は消す）
  function decayBonds(r) {
    const g = C().gauges.bond;
    for (const key of keysOf(r.bonds)) {
      const v = U().clamp(r.bonds[key] - g.yearlyDecay, g.min, g.max);
      if (v > 0) r.bonds[key] = v;
      else delete r.bonds[key];
    }
  }

  // commit：はじめのライバル count 組（流れ 'rivals' 0）。並び順に結成1〜9年目をくり返す。最初の1組が同期（結成1年目、伸びしろ A 以上）。
  // 結成2年目より上の組は、(年数−1) 年ぶん伸び（growYears）、そのあと縁を min(年数−1, initBondYears) 年分まとめて足して −5 する
  contest.createRivals = function (state) {
    const RV = C().rivals;
    const rng = Dopa.rng.create(Dopa.rng.stream(state.seed, 'rivals', 0));
    state.rivals = [];
    state.rivalSeq = 0;
    state.rivalNames = [];
    for (let i = 0; i < RV.count; i += 1) {
      const n = (i % RV.startYears) + 1;
      const sync = i === 0;
      const r = newRival(state, rng, state.year - (n - 1), sync ? RV.rivalGrowths : null, i, 'r' + (i + 1));
      r.sync = sync;
      if (n > 1) {
        growYears(rng, r, n - 1);
        gainBonds(rng, r, mathMin(n - 1, RV.initBondYears));
        decayBonds(r);
      }
      state.rivals.push(r);
    }
  };

  // =========================================================================
  // その年のライバル（policy で1回。流れ 'rivals' 年/組の id と 'rivals' 年）
  // =========================================================================

  // ライバルごとの流れ（D-009 (4)。T-414）：'rivals' 年/組の id。その組の分を全部引く。引く順：
  //   (1) 事件：起きるか chance（毎月の確率を incidentMonths か月分に）→ 起きたら 重さ weighted → 文 int
  //       （同期の引退は炎上に読み替える。引かない）。ボヤは人気と破天荒が下がる、炎上は今年の大会に出ない、引退は今年出ずに年末に消える
  //   (2) 縁：引退していなければ gainBonds（人数 weighted → 1人ずつ審査員 int）
  //   (3) 大会：出られるなら、1回戦から出来 weighted（落ちたらそこまで）→ 準々決勝の出来 weighted
  //       → 準々決勝を通ったら 準決勝の出来 weighted → 敗者復活戦の出来 weighted
  // そのあと（流れ 'rivals' 年）：(4) 名前のない組：準決勝の size に足りない数（自分が出ないときの数）だけ、点 between
  contest.openSeason = function (state) {
    const config = C();
    const RV = config.rivals;
    const Y = state.year;
    ownRivals(state);
    const season = { year: Y, incidents: [], entries: [], fillers: [], sf: null, revival: null, final: null, graduates: [], formed: 0, news: null };
    const out = {};
    const sevs = config.incidents.severities;
    const rounds = config.qualifiers.rounds;
    const qf = config.stages.qf;
    const g = config.gauges;
    let passers = 0;
    for (const r of state.rivals) {
      const rng = Dopa.rng.create(Dopa.rng.stream(state.seed, 'rivals', Y + '/' + r.id));
      const monthly = R().incidentRate(r.chaos, normalMode(), { traits: r.traits });
      const p = 1 - pow(1 - monthly, RV.incidentMonths);
      if (rng.chance(p)) {
        const w = R().severityWeights(r.chaos);
        let key = rng.weighted(sevs, (x) => w[x.key]).key;
        const cause = rng.int(RV.incidentCauses.length);
        if (key === 'retire' && r.sync) key = 'flame';
        const sev = R().severityOf(key);
        if (sev.popularity) r.popularity = U().clamp(r.popularity + sev.popularity, g.popularity.min, g.popularity.max);
        if (sev.chaos) r.chaos = U().clamp(r.chaos + sev.chaos, g.chaos.min, g.chaos.max);
        if (key !== 'small') out[r.id] = key;
        season.incidents.push({ id: r.id, name: r.name, key, cause });
      }
      if (out[r.id] !== 'retire') gainBonds(rng, r);
      if (out[r.id]) continue;
      const entry = { id: r.id, reach: null, qf: null, sf: null, sfTier: null, rev: null, revTier: null };
      const probs = R().stageProbs(rivalCtx(r), qf.key);
      const power = rivalPower(r, qf.key);
      for (const round of rounds) {
        const score = R().prelimScore(power, drawTier(rng, probs).delta);
        if (score < round.border) {
          entry.reach = round.key;
          break;
        }
      }
      if (!entry.reach) {
        entry.qf = R().prelimScore(power, drawTier(rng, probs).delta);
        entry.reach = entry.qf >= qf.border ? 'passed' : qf.key;
      }
      if (entry.reach === 'passed') {
        passers += 1;
        const sfProbs = R().stageProbs(rivalCtx(r), config.stages.sf.key);
        const sfPower = rivalPower(r, config.stages.sf.key);
        const sfTier = drawTier(rng, sfProbs);
        entry.sf = R().prelimScore(sfPower, sfTier.delta);
        entry.sfTier = sfTier.key;
        const revTier = drawTier(rng, sfProbs);
        entry.rev = R().prelimScore(sfPower, revTier.delta);
        entry.revTier = revTier.key;
      }
      season.entries.push(entry);
    }
    const F = config.stages.fillerScore;
    const frng = Dopa.rng.create(Dopa.rng.stream(state.seed, 'rivals', Y));
    for (let i = passers; i < config.stages.sf.size; i += 1) season.fillers.push(frng.between(F[0], F[1]));
    season.out = out;
    state.season = season;
    // 自分の舞台の持ち物（準々決勝・準決勝・敗者復活戦の点と、年末に見せるラウンドの結果）
    if (state.contest) assign(state.contest, { qf: null, sf: null, sfTier: null, revival: null, revivalTier: null, log: [] });
    state.rng.contest = Dopa.rng.stream(state.seed, 'contest', Y);
  };

  // =========================================================================
  // 準決勝・敗者復活戦の決まり（乱数を引かない。出来は openSeason と自分の perform で引いてある）。決勝は final.js
  // =========================================================================

  function tierOf(key) {
    for (const t of C().performReel.tiers) if (t.key === key) return t;
    return null;
  }

  // 準決勝の顔ぶれ（企画書8節・Q-01）：準々決勝を通った組を、準々決勝の点の上位から size 組。足りなければ名前のない組で埋める。
  // 同じ点なら自分が先、そのあとライバルの並び順
  function semiField(state, withMe) {
    const S = C().stages.sf;
    const list = [];
    state.season.entries.forEach((e, i) => {
      if (e.reach === 'passed') list.push({ id: e.id, qf: e.qf, order: i });
    });
    if (withMe) list.push({ id: ME, qf: state.contest.qf, order: -1 });
    list.sort((a, b) => b.qf - a.qf || a.order - b.order);
    const field = list.slice(0, S.size).map((x) => ({ id: x.id, qf: x.qf, filler: false }));
    let k = 0;
    while (field.length < S.size) {
      k += 1;
      field.push({ id: 'f' + k, qf: null, filler: true, fillerIndex: k - 1 });
    }
    return field;
  }

  // 準決勝の順位（自分が準決勝に出たなら自分の点も入れる）。上位 finalists 組を決勝に出た組として記録する
  function resolveSemis(state) {
    const season = state.season;
    if (season.sf) return;
    const S = C().stages.sf;
    const withMe = !!(state.contest && state.contest.sf !== null && state.contest.sf !== undefined);
    const field = semiField(state, withMe);
    const scored = field.map((f, i) => {
      if (f.id === ME) return { id: ME, score: state.contest.sf, tier: state.contest.sfTier, qf: f.qf, at: i };
      if (f.filler) return { id: f.id, score: season.fillers[f.fillerIndex], tier: null, qf: f.qf, at: i };
      const e = entryOf(state, f.id);
      return { id: f.id, score: e.sf, tier: e.sfTier, qf: f.qf, at: i };
    });
    scored.sort((a, b) => b.score - a.score || (b.qf === null ? -1 : b.qf) - (a.qf === null ? -1 : a.qf) || (a.id === ME ? -1 : b.id === ME ? 1 : 0) || a.at - b.at);
    season.sf = { ranking: scored.map((x, i) => ({ id: x.id, score: x.score, tier: x.tier, qf: x.qf, rank: i + 1 })) };
    for (const x of season.sf.ranking.slice(0, S.finalists)) markFinalist(state, x.id, false);
  }

  function markFinalist(state, id, viaRevival) {
    const r = ownRival(state, id);
    if (!r) return;
    r.finals += 1;
    r.lastFinal = state.year;
    if (viaRevival) r.revival = state.year;
  }

  // 敗者復活戦（企画書8節・Q-01）：準決勝の from〜to 位。点＝予選の式の点（敗者復活戦の出来）＋投票。いちばん上の1組が決勝へ
  function resolveRevival(state) {
    const season = state.season;
    if (season.revival) return;
    resolveSemis(state);
    const V = C().stages.revival;
    const cands = season.sf.ranking.slice(V.from - 1, V.to);
    const scored = cands.map((c) => {
      let score;
      let tier = null;
      let vote = 0;
      if (c.id === ME) {
        score = state.contest.revival;
        tier = state.contest.revivalTier;
        vote = R().revivalVote(state.popularity, playerTraits(state));
      } else if (c.id.charAt(0) === 'f') {
        score = c.score;
      } else {
        const e = entryOf(state, c.id);
        const r = rivalById(state, c.id);
        score = e.rev;
        tier = e.revTier;
        vote = R().revivalVote(r.popularity, r.traits);
      }
      return { id: c.id, score, tier, vote, total: score + vote, sfRank: c.rank };
    });
    scored.sort((a, b) => b.total - a.total || a.sfRank - b.sfRank);
    season.revival = { ranking: scored.map((x, i) => assign({}, x, { rank: i + 1 })), winner: scored.length ? scored[0].id : null };
    if (season.revival.winner) markFinalist(state, season.revival.winner, true);
  }

  // =========================================================================
  // 今年の審査員の発表（企画書7節・Q-21。流れ 'panel' 年）
  // =========================================================================

  // 引く順：前の年の顔ぶれがなければ 12人を shuffle して前から7人。あれば 入れ替わる人数 weighted → 抜ける人を1人ずつ int（前の年の7人から）
  //   → 入る人を1人ずつ int（ほかの5人から）。並びは config の審査員の順
  function announcePanel(state, events, where) {
    if (state.panelYear === state.year) return false;
    const config = C();
    const P = config.panel;
    const rng = Dopa.rng.create(Dopa.rng.stream(state.seed, 'panel', state.year));
    const keys = config.judges.map((j) => j.key);
    let panel;
    const joined = [];
    const left = [];
    if (!state.prevPanel) {
      panel = rng.shuffle(keys).slice(0, P.size);
    } else {
      const n = rng.weighted(P.swapWeights, (s) => s.weight).n;
      const stay = state.prevPanel.slice();
      const others = keys.filter((k) => stay.indexOf(k) < 0);
      for (let i = 0; i < n && stay.length; i += 1) left.push(stay.splice(rng.int(stay.length), 1)[0]);
      for (let i = 0; i < n && others.length; i += 1) joined.push(others.splice(rng.int(others.length), 1)[0]);
      panel = stay.concat(joined);
    }
    const order = (k) => keys.indexOf(k);
    panel.sort((a, b) => order(a) - order(b));
    joined.sort((a, b) => order(a) - order(b));
    left.sort((a, b) => order(a) - order(b));
    state.panel = panel;
    state.panelYear = state.year;
    state.panelChange = { joined, left, at: where };
    events.push({ type: 'panelAnnounced', at: where, panel: contest.panelView(state) });
    return true;
  }

  // 発表の中身（7人の名前・肩書き・縁・分かっている好み、入れ替わった人の印）。乱数を引かない
  contest.panelView = function (state) {
    if (!state.panel || state.panelYear !== state.year || !state.panelChange) return null;
    const config = C();
    const t = config.text;
    const book = Dopa.engine.judgeBook(state);
    const ch = state.panelChange;
    const who = (k) => ({ key: k, display: R().judgeDisplay(k) });
    return {
      year: state.year,
      yearLabel: yearLabelOf(state.year),
      title: t.panel.title,
      text: t.panel.text,
      at: ch.at,
      judges: state.panel.map((k) => {
        const c = book.find((x) => x.key === k);
        return {
          key: k,
          name: c.name,
          title: c.title,
          display: c.display,
          bond: c.bond,
          isNew: ch.joined.indexOf(k) >= 0,
          newLabel: ch.joined.indexOf(k) >= 0 ? t.panel.joined : null,
          prefsKnown: c.prefsKnown,
          likeStyle: c.likeStyle,
          dislikeStyle: c.dislikeStyle,
          likeAbility: c.likeAbility,
        };
      }),
      joined: ch.joined.map(who),
      left: ch.left.map(who),
    };
  };

  // =========================================================================
  // 二つ名（企画書9節。乱数を引かない）
  // =========================================================================

  // 当てはまるものを全部、config.nicknamePriority の順で（D-016 の追加 (b)。決勝の10組で同じ二つ名を2組までにするのに使う）
  contest.nicknameHits = function (state, r) {
    const config = C();
    const Y = state.year;
    const byKey = {};
    for (const n of config.nicknames) byKey[n.key] = n;
    const hits = [];
    for (const key of config.nicknamePriority) {
      const n = byKey[key];
      let hit = false;
      if (n.cond === 'runnerUpLastYear') hit = r.runnerUp === Y - 1;
      else if (n.cond === 'finals') hit = r.finals >= n.min;
      else if (n.cond === 'firstFinal') hit = r.lastFinal === Y && r.finals === 1;
      else if (n.cond === 'lastYear') hit = yearN(r, Y) >= config.rivals.graduateAt;
      else if (n.cond === 'sync') hit = !!r.sync;
      else if (n.cond === 'popularity') hit = r.popularity >= n.min;
      else if (n.cond === 'underground') hit = r.chaos >= n.chaosMin && r.popularity < n.popularityBelow;
      else if (n.cond === 'abilities') hit = n.keys.every((k) => r.abilities[k] >= n.min) && (!n.top || topAbilities(r.abilities, n.keys));
      else if (n.cond === 'revival') hit = r.revival === Y;
      if (hit) hits.push({ key: n.key, label: n.label });
    }
    return hits;
  };

  // 当てはまるもののうち、config.nicknamePriority の順で最初の1つ（D-009 (2)。T-414）
  contest.nickname = function (state, r) {
    return contest.nicknameHits(state, r)[0] || null;
  };

  // keys の能力が、その組のほかのどの能力よりも低くない（その組の得意な能力が keys）
  function topAbilities(abilities, keys) {
    let low = Infinity;
    for (const k of keys) low = mathMin(low, abilities[k]);
    for (const k of C().abilityKeys) if (keys.indexOf(k) < 0 && abilities[k] > low) return false;
    return true;
  }

  // 組の見せ方（自分・ライバル・名前のない組）
  function entryView(state, id) {
    const t = C().text;
    if (id === ME) {
      const st = R().styleOf(state.combo.style);
      return { id, me: true, filler: false, name: state.combo.name, style: st.key, styleLabel: st.label, yearN: state.year, yearLabel: U().fill(t.rivalYear, { n: state.year }), nickname: null, nicknameLabel: null };
    }
    const r = rivalById(state, id);
    if (!r) return { id, me: false, filler: true, name: t.filler, style: null, styleLabel: null, yearN: null, yearLabel: null, nickname: null, nicknameLabel: null };
    const st = R().styleOf(r.style);
    const nick = contest.nickname(state, r);
    const n = yearN(r, state.year);
    return { id, me: false, filler: false, name: r.name, style: st.key, styleLabel: st.label, yearN: n, yearLabel: U().fill(t.rivalYear, { n }), nickname: nick ? nick.key : null, nicknameLabel: nick ? nick.label : null };
  }

  // ライバル1組の短い見せ方（年末のニュースや、T-414 の決勝の顔ぶれで使う）
  contest.rivalView = function (state, r) {
    const v = entryView(state, r.id);
    return assign(v, { finals: r.finals, finalsLabel: r.finals ? finalsLabel(r.finals) : null, popularity: U().show(r.popularity), sync: !!r.sync });
  };

  // =========================================================================
  // 自分の舞台（phase 'stage'）
  // =========================================================================

  contest.enterQuarter = function (state, events) {
    openStage(state, events, C().stages.qf.key);
  };

  function openStage(state, events, round) {
    state.phase = 'stage';
    state.stage = { round, performed: false, result: null };
    events.push({ type: 'stageOpened', stage: contest.stageView(state) });
  }

  // 見込み（乱数を引かない）。準決勝と敗者復活戦は、ほかの組の地力（＋投票）から目安の点を作り、それを越える確率
  function outlookOf(state, round) {
    const config = C();
    const t = config.text;
    const probs = R().stageProbs(playerCtx(state), round);
    const power = playerPower(state, round);
    let p;
    if (round === config.stages.qf.key) {
      p = R().passProb(power, config.stages.qf.border, probs);
    } else if (round === config.stages.sf.key) {
      const others = semiField(state, true)
        .filter((f) => f.id !== ME)
        .map((f) => (f.filler ? (config.stages.fillerScore[0] + config.stages.fillerScore[1]) / 2 : rivalPower(rivalById(state, f.id), round)))
        .sort((a, b) => b - a);
      const k = config.stages.sf.finalists;
      const mark = others.length >= k ? others[k - 1] : 0;
      p = R().passProb(power, floor(mark) + 1, probs);
    } else {
      const others = revivalCands(state)
        .filter((c) => c.id !== ME)
        .map((c) => {
          const r = rivalById(state, c.id);
          return r ? rivalPower(r, round) + R().revivalVote(r.popularity, r.traits) : c.score;
        });
      const best = others.length ? mathMax.apply(null, others) : 0;
      const vote = R().revivalVote(state.popularity, playerTraits(state));
      p = R().passProb(power + vote, floor(best) + 1, probs);
    }
    const lv = R().outlookLevel(p);
    return { key: lv.key, label: lv.label, text: U().fill(t.stage.outlook[round], { label: lv.label }) };
  }

  // 敗者復活戦の顔ぶれ（準決勝の from〜to 位）。敗者復活戦の舞台は準決勝を決めたあとなので、ここでは決めない（view から呼ぶので書き換えない）
  function revivalCands(state) {
    const V = C().stages.revival;
    if (!state.season || !state.season.sf) return [];
    return state.season.sf.ranking.slice(V.from - 1, V.to);
  }

  function ruleOf(round) {
    const config = C();
    const t = config.text.stage;
    if (round === config.stages.qf.key) return U().fill(t.border, { n: config.stages.qf.border });
    if (round === config.stages.sf.key) return U().fill(t.sfRule, { n: config.stages.sf.finalists });
    const V = config.stages.revival;
    return U().fill(t.revivalRule, { from: V.from, to: V.to, n: V.to - V.from + 1 });
  }

  // perform：自分の出来を引く（流れ 'contest' 年。1回の披露で1回 weighted）
  contest.perform = function (state, events) {
    const config = C();
    const t = config.text;
    const st = state.stage;
    const round = st.round;
    ownSeason(state);
    const rng = Dopa.rng.create(state.rng.contest);
    const tier = drawTier(rng, R().stageProbs(playerCtx(state), round));
    state.rng.contest = rng.save();
    const score = R().prelimScore(playerPower(state, round), tier.delta);
    const perform = { key: tier.key, label: tier.label, delta: tier.delta };
    const c = state.contest;
    let result;
    if (round === config.stages.qf.key) {
      const border = config.stages.qf.border;
      c.qf = score;
      const over = score >= border;
      const inField = over && semiField(state, true).some((f) => f.id === ME);
      const passed = over && inField;
      const diff = score - border;
      result = {
        perform,
        score,
        border,
        diff,
        passed,
        cut: over && !inField,
        resultLabel: passed ? t.pass : t.miss,
        shortText: over && !inField ? U().fill(t.stage.cut, { n: config.stages.sf.size }) : over ? U().fill(t.over, { n: diff }) : U().fill(t.short, { n: -diff }),
      };
      if (!passed) {
        c.status = 'out';
        c.reach = round;
      }
    } else if (round === config.stages.sf.key) {
      c.sf = score;
      c.sfTier = tier.key;
      resolveSemis(state);
      const ranking = state.season.sf.ranking;
      const me = ranking.find((x) => x.id === ME);
      const S = config.stages.sf;
      const V = config.stages.revival;
      const finalist = me.rank <= S.finalists;
      const toRevival = !finalist && me.rank >= V.from && me.rank <= V.to;
      result = {
        perform,
        score,
        rank: me.rank,
        rankLabel: U().fill(t.stage.rank, { n: me.rank }),
        total: ranking.length,
        passed: finalist,
        revival: toRevival,
        resultLabel: finalist ? t.stage.sfFinal : toRevival ? t.stage.sfRevival : t.stage.sfOut,
        ranking: ranking.map((x) => assign(entryView(state, x.id), { score: x.score, rank: x.rank, mark: x.rank <= S.finalists ? 'final' : x.rank >= V.from && x.rank <= V.to ? 'revival' : null })),
      };
      if (finalist) c.status = 'final';
      else if (!toRevival) {
        c.status = 'out';
        c.reach = round;
      }
    } else {
      c.revival = score;
      c.revivalTier = tier.key;
      resolveRevival(state);
      const rv = state.season.revival;
      const me = rv.ranking.find((x) => x.id === ME);
      const won = rv.winner === ME;
      result = {
        perform,
        score,
        vote: me.vote,
        voteText: U().fill(t.stage.vote, { n: me.vote }),
        total: me.total,
        rank: me.rank,
        rankLabel: U().fill(t.stage.rank, { n: me.rank }),
        passed: won,
        resultLabel: won ? t.stage.revivalWon : t.stage.revivalLost,
        ranking: rv.ranking.map((x) => assign(entryView(state, x.id), { score: x.score, vote: x.vote, total: x.total, rank: x.rank, winner: x.id === rv.winner })),
      };
      if (won) c.status = 'final';
      else {
        c.status = 'out';
        c.reach = round;
      }
    }
    c.log.push({ round, roundLabel: stageOf(round).label, score, resultLabel: result.resultLabel, detail: result.rankLabel || U().fill(t.stage.border, { n: config.stages.qf.border }) });
    st.performed = true;
    st.result = result;
    events.push({ type: 'stagePerformed', round, roundLabel: stageOf(round).label, result: U().clone(result) });
    // 今年の審査員の発表（Q-21）：準々決勝を通った年は、準々決勝の結果の舞台で
    if (round === config.stages.qf.key && result.passed) announcePanel(state, events, 'stage');
  };

  // next（stage を披露したあと）。年末へ進むときは true を返す（career が年末に入る）
  contest.next = function (state, events) {
    const config = C();
    const st = state.stage;
    const res = st.result;
    if (st.round === config.stages.qf.key && res.passed) {
      openStage(state, events, config.stages.sf.key);
      return false;
    }
    if (st.round === config.stages.sf.key && res.revival) {
      openStage(state, events, config.stages.revival.key);
      return false;
    }
    // 決勝に進出（準決勝で9位以内・敗者復活戦で勝った）：決勝の顔ぶれへ（T-414。final.js）
    if (state.contest.status === 'final') {
      Dopa.final.enterLineup(state, events);
      return false;
    }
    return true; // 準々決勝・準決勝・敗者復活戦で敗退
  };

  contest.actions = function (state) {
    return state.stage && state.stage.performed ? [{ type: 'next' }] : [{ type: 'perform' }];
  };

  contest.nextLabel = function (state) {
    const config = C();
    const t = config.text.actions;
    const st = state.stage;
    if (st.round === config.stages.qf.key && st.result.passed) return t.toSemi;
    if (st.round === config.stages.sf.key && st.result.revival) return t.toRevival;
    if (state.contest.status === 'final') return t.toLineup;
    return t.toYearEnd;
  };

  contest.stageView = function (state) {
    if (state.phase !== 'stage' || !state.stage) return null;
    const config = C();
    const st = state.stage;
    const cfg = stageOf(st.round);
    let field = null;
    if (st.round === config.stages.sf.key) field = semiField(state, true).map((f) => entryView(state, f.id));
    else if (st.round === config.stages.revival.key) {
      field = revivalCands(state).map((c) => {
        const r = rivalById(state, c.id);
        const vote = c.id === ME ? R().revivalVote(state.popularity, playerTraits(state)) : r ? R().revivalVote(r.popularity, r.traits) : 0;
        return assign(entryView(state, c.id), { sfRank: c.rank, vote });
      });
    }
    const announced = st.round === config.stages.qf.key && st.performed && st.result.passed ? contest.panelView(state) : null;
    return {
      round: st.round,
      roundLabel: cfg.label,
      year: state.year,
      yearLabel: yearLabelOf(state.year),
      month: cfg.month,
      monthLabel: monthLabel(cfg.month),
      performed: st.performed,
      rule: ruleOf(st.round),
      border: st.round === config.stages.qf.key ? config.stages.qf.border : null,
      outlook: st.performed ? null : outlookOf(state, st.round),
      field,
      result: st.result ? U().clone(st.result) : null,
      panel: announced,
    };
  };

  // =========================================================================
  // 年末（career の enterYearEnd から）
  // =========================================================================

  // 審査員をまだ発表していなければ発表し（Q-21：yearEnd で）、準決勝・敗者復活戦・決勝・最終決戦をまだ決めていなければ決め
  // （自分が決勝に出ない年。王者の年もライバルの大会は進む。final.js）、ライバルの1年を進め、ニュースを作る。
  // 年末のライバルの1年：卒業・優勝・引退の組を外す → 残った組の縁 −5 → 並び順に grow（流れ 'rivalGrow' 年/組の id）
  //   → 新結成（max(minNew, count − 残った数) 組。結成は次の年。k 組目は流れ 'rivalNew' 次の年/k）。10年目の年末はライバルを進めない（終わるので）
  contest.closeSeason = function (state, events) {
    const config = C();
    const RV = config.rivals;
    ownSeason(state);
    ownRivals(state);
    const season = state.season;
    const Y = state.year;
    announcePanel(state, events, 'yearEnd');
    if (!season) return;
    Dopa.final.resolveAll(state);
    // ニュースに使う名前と決勝の回数は、組を外す前に写しておく
    const snapshot = {};
    for (const r of state.rivals) snapshot[r.id] = { name: r.name, finals: r.finals, sync: !!r.sync };
    const gone = [];
    for (const r of state.rivals) {
      if (yearN(r, Y) >= RV.graduateAt) {
        season.graduates.push(r.name);
        gone.push(r.id);
      } else if (r.won === Y || (season.out && season.out[r.id] === 'retire')) gone.push(r.id);
    }
    if (Y < config.years) {
      state.rivals = state.rivals.filter((r) => gone.indexOf(r.id) < 0);
      for (const r of state.rivals) decayBonds(r);
      for (const r of state.rivals) grow(Dopa.rng.create(Dopa.rng.stream(state.seed, 'rivalGrow', Y + '/' + r.id)), r);
      const n = mathMax(RV.minNew, RV.count - state.rivals.length);
      const formed = Y + 1;
      for (let k = 0; k < n; k += 1) {
        const rng = Dopa.rng.create(Dopa.rng.stream(state.seed, 'rivalNew', formed + '/' + k));
        state.rivals.push(newRival(state, rng, formed, null, newSlot(formed, k), newId(formed, k)));
      }
      season.formed = n;
    }
    season.news = buildNews(state, snapshot);
    events.push({ type: 'newsReported', year: Y, news: U().clone(season.news) });
  };

  // 年末のニュース（企画書9節「年末のニュース」。3〜5行。事件の中身はぼかす：企画書13節）
  function buildNews(state, snapshot) {
    const config = C();
    const t = config.text.newsText;
    const N = config.news;
    const season = state.season;
    const fin = season.final;
    const lines = [];
    const said = new SetOf();
    const add = (key, text, id, me) => {
      lines.push({ key, text, rival: id || null, me: !!me });
      if (id) said.add(id);
    };
    // 決勝に出たライバル（優勝した組は年末に外れるので、外す前の写しから名前と回数を読む）
    const finalists = fin ? fin.finalists.filter((id) => snapshot[id]) : [];
    const finalInfo = {};
    for (const id of finalists) finalInfo[id] = snapshot[id];
    for (const key of N.order) {
      if (key === 'winner' && fin && fin.winner === ME) {
        // 自分の優勝（T-414）。決勝の回数は今年を含む
        // D-020 (1)：連続で優勝したら「◯連覇」、前にも優勝していたら「◯度目の優勝」
        const n = myFinals(state);
        const name = state.combo.name;
        let text;
        if ((state.streak || 0) >= 2) text = U().fill(t.winnerStreak, { name, n: state.streak });
        else if ((state.wins || 0) >= 2) text = U().fill(t.winnerAgain, { name, n: state.wins });
        else text = n <= 1 ? U().fill(t.winnerFirst, { name }) : U().fill(t.winner, { name, n });
        add(key, text, null, true);
      } else if (key === 'winner' && fin && fin.winner && finalInfo[fin.winner]) {
        const w = finalInfo[fin.winner];
        add(key, w.finals <= 1 ? U().fill(t.winnerFirst, { name: w.name }) : U().fill(t.winner, { name: w.name, n: w.finals }), fin.winner);
      } else if (key === 'sync') {
        const id = finalists.find((x) => !said.has(x) && finalInfo[x].sync);
        if (id) add(key, finalInfo[id].finals <= 1 ? U().fill(t.syncFirst, { name: finalInfo[id].name }) : U().fill(t.sync, { name: finalInfo[id].name, n: finalInfo[id].finals }), id);
      } else if (key === 'flame' || key === 'retire') {
        for (const inc of season.incidents) if (inc.key === key) add(key, U().fill(t[key], { name: inc.name, cause: config.rivals.incidentCauses[inc.cause] }), inc.id);
      } else if (key === 'graduate' && season.graduates.length) {
        const shown = season.graduates.slice(0, N.graduateNames);
        const names = shown.join(t.joinName);
        const rest = season.graduates.length - shown.length;
        add(key, rest > 0 ? U().fill(t.graduateMany, { names, n: rest }) : U().fill(t.graduate, { names }));
      } else if (key === 'revival' && season.revival && season.revival.winner && finalInfo[season.revival.winner] && !said.has(season.revival.winner)) {
        add(key, U().fill(t.revival, { name: finalInfo[season.revival.winner].name }), season.revival.winner);
      } else if (key === 'firstFinal') {
        for (const id of finalists) if (!said.has(id) && finalInfo[id].finals === 1) add(key, U().fill(t.firstFinal, { name: finalInfo[id].name }), id);
      } else if (key === 'formed' && season.formed > 0) {
        add(key, U().fill(t.formed, { n: season.formed }));
      } else if (key === 'finalist') {
        for (const id of finalists) if (!said.has(id)) add(key, finalInfo[id].finals <= 1 ? U().fill(t.firstFinal, { name: finalInfo[id].name }) : U().fill(t.finalist, { name: finalInfo[id].name, n: finalInfo[id].finals }), id);
      }
    }
    return lines.slice(0, N.max);
  }

  // 年末の view に足すもの：自分のラウンドの結果（1〜3回戦の行と舞台）、ニュース、審査員の発表（yearEnd で発表した年だけ）
  contest.yearEndExtra = function (state) {
    const t = C().text;
    const rounds = [];
    for (const row of state.timeline) {
      if (row.kind !== 'qualifier') continue;
      const q = row.qualifier;
      rounds.push({ round: q.round, roundLabel: q.roundLabel, score: q.score, resultLabel: q.resultLabel, detail: U().fill(t.stage.border, { n: q.border }) });
    }
    if (state.contest && state.contest.log) for (const x of state.contest.log) rounds.push(U().clone(x));
    return {
      rounds,
      news: state.season && state.season.news ? U().clone(state.season.news) : [],
      panel: state.panelChange && state.panelChange.at === 'yearEnd' ? contest.panelView(state) : null,
      panelLabel: t.panel.title,
    };
  };

  // 年のはじめ（continue）：今年の大会の持ち物を片付け、今年の審査員を「前の年の顔ぶれ」にする（次の発表の入れ替わりの元）
  contest.resetYear = function (state) {
    if (state.panel) state.prevPanel = state.panel.slice();
    state.panel = null;
    state.panelChange = null;
    state.season = null;
    state.stage = null;
  };

  // 自分が決勝に出た回数（今年を含む。history の到達と、今年の大会が決勝に進んだか。T-414）
  function myFinals(state) {
    const fin = C().finalReaches;
    let n = 0;
    for (const h of state.history) if (h.year !== state.year && fin.indexOf(h.reach) >= 0) n += 1;
    if (state.contest && state.contest.status === 'final') n += 1;
    return n;
  }

  // final.js が使う小道具（エンジンの内部）
  contest.internal = { rivalById, entryOf, entryView, ownSeason, ownRival, ownRivals, resolveSemis, resolveRevival, yearN, finalsLabel, myFinals, rivalCtx, playerCtx, playerTraits, normalMode, drawTier };
  contest.ME = ME;
  Dopa.contest = contest;
})(typeof globalThis !== 'undefined' ? globalThis : this);
