'use strict';
// 1年の流れ（企画書5節・6節・7節・8節の1〜3回戦・11節。T-412）。Dopa.career（エンジンの内部。画面は読まない）。
// engine.js の apply・view・actions から呼ぶ。純粋な計算で、渡された state（apply が複製したもの）を書き換えて、イベントを足す。
//
// 1年の進め方（docs/api.md 4節）：
//   year（方針を選ぶ）→ policy → 止まるところまで月を進める
//     止まるところ：分かれ道（phase 'fork'）、事件（'incident'）、予選での敗退（'timeline'、stop 'miss'）、
//     3回戦の通過（'timeline'、stop 'qualified'）、大会に出ない年の12月の終わり（'timeline'、stop 'yearDone'）
//   timeline の next → 3回戦を通ったなら準々決勝の舞台（stage。T-413。contest.js）、ほかは年末（yearEnd）→ continue → 次の年の year
//   stage（準々決勝 → 準決勝 →（10〜20位なら）敗者復活戦）→（決勝に進出したら）lineup → final →（上位3組なら）vote → 年末（T-414。final.js）
//   1〜9年目の年末の disband（解散）、10年目の年末の next、または引退の事件の next → ending → result → finish（T-415。ending.js）
//
// 1か月の中の順（state.cursor.step）：
//   'main'    ：休みの月なら休みの行。予選の月なら1〜3回戦の行（敗退なら止まる）。活動の月なら、はじめに分かれ道の抽選
//               （出たらその月は分かれ道の行になり、止まる。選ぶと 'incident' から続ける）、出なければ月の出来事の行
//   'incident'：休みの月でなければ、事件の抽選（出たら止まる。next で 'after' から続ける）
//   'after'   ：7月ならエントリーの行。3回戦を通ったら止まる。次の月へ
//
// 乱数の流れ 'year'（Dopa.rng.stream(seed, 'year', 年)。policy で作り、分かれ道・事件で止まっても state.rng.year から続きを引く）。
// 1か月の中で引く順（docs/api.md 3節）：
//   休みの月：引かない
//   活動の月：分かれ道が出るか chance（その年 maxPerYear 回に達していなければ）→ 出たら どれか weighted → 審査員 int（要るものだけ）
//             出なければ 月の出来事の段 weighted → grow の項目ごとに（能力 int → 伸び between）× count → 人気 between → 破天荒 between
//             → 縁の審査員 int（theater・random のとき）→ 縁 between → 持ち味の抽選 chance →（当たれば）色 weighted → 持ち味 int → 付く人 int（同じ数のとき）
//   予選の月：出来のリール weighted
//   分かれ道を選んだ：芸風の抽選 int（style の選択肢）、付く人 int（traitAdd で同じ数のとき）
//   どの月も（休みでなければ）事件が起きるか chance → 重さ weighted → 文 int →（炎上なら）赤の持ち味 int → 付く人 int（同じ数のとき）

(function (global) {
  const Dopa = (global.Dopa = global.Dopa || {});

  const career = {};

  function C() {
    return Dopa.config;
  }
  function R() {
    return Dopa.rules;
  }
  function U() {
    return Dopa.util;
  }

  // =========================================================================
  // 小道具
  // =========================================================================

  function traitsOf(state) {
    return R().comboTraits(state.combo);
  }
  function has(state, key) {
    return traitsOf(state).indexOf(key) >= 0;
  }
  function monthLabel(m) {
    return U().fill(C().text.monthLabel, { n: m });
  }
  function signed(n) {
    return (n > 0 ? '+' : n < 0 ? '−' : '±') + Math.abs(n);
  }
  function judgeIndex(key) {
    return C().judges.findIndex((j) => j.key === key);
  }
  function isRoundMonth(m) {
    return C().qualifiers.rounds.some((r) => r.month === m);
  }
  function firstRoundMonth() {
    return C().qualifiers.rounds[0].month;
  }
  function lastRoundMonth() {
    const rs = C().qualifiers.rounds;
    return rs[rs.length - 1].month;
  }
  // 大会に出ている途中か（エントリー前を含む）
  function contestLive(state) {
    return state.contest && (state.contest.status === 'pending' || state.contest.status === 'entered');
  }
  // その年の最後の月（予選のある年は3回戦の月、出ない年は12月）
  function lastMonth(state) {
    return contestLive(state) ? lastRoundMonth() : C().calendar.months;
  }
  // その月の種類（main で何をするか）
  function monthKind(state, m) {
    const cal = C().calendar;
    if (state.champion && m >= cal.championFrom) return 'champion';
    if (state.contest && state.contest.status === 'entered' && isRoundMonth(m)) return 'qualifier';
    if (state.contest && (state.contest.status === 'barred' || state.contest.status === 'out') && m >= firstRoundMonth()) return 'offseason';
    return 'activity';
  }
  // 月の出来事の表と、方針ごとの効き
  function tableOf(state, kind) {
    const config = C();
    if (kind === 'champion') return { table: config.activities.champion, fx: config.championPolicyEffects };
    if (kind === 'offseason') return { table: config.activities.offseason, fx: {} };
    return { table: config.activities[state.policy.key], fx: config.policyEffects[state.policy.key] || {} };
  }
  // 好みが分かっているか。持ち味「場を読む」は決勝の顔ぶれ（lineup）に入ったときに明かした印を立てる（D-006 (2)。final.js）ので、ここでは見ない
  function prefsKnownFor(state, j) {
    const p = C().judgePrefs;
    return !!(j.revealed || j.bond >= p.revealBond);
  }
  // 縁が明かしの値（30）以上なら、明かした印を立てる。一度立てたら、縁が30を割っても下ろさない（D-007 (2)）
  function latchReveal(j) {
    if (j.bond >= C().judgePrefs.revealBond) j.revealed = true;
  }

  // =========================================================================
  // 行と増減
  // =========================================================================

  function newRow(state, kind, key, name, text) {
    const t = C().text;
    const m = state.cursor.month;
    return {
      index: state.timeline.length,
      year: state.year,
      month: m,
      monthLabel: monthLabel(m),
      kind,
      kindLabel: t.rowKinds[kind],
      key,
      name,
      text: text || [{ text: name }],
      deltas: [],
      traits: [],
      reveals: [],
      style: null,
      qualifier: null,
      stop: false,
      jackpot: false,
    };
  }

  function pushRow(state, events, row) {
    state.timeline.push(row);
    events.push({ type: 'timelineRow', row: U().clone(row) });
  }

  // 増減を行に足す（同じ key・同じ審査員の増減はまとめる。0 は載せない）
  function noteDelta(row, entry) {
    if (!row || !entry.delta) return;
    const same = row.deltas.find((d) => d.key === entry.key && (d.judge || null) === (entry.judge || null));
    if (same) {
      same.delta += entry.delta;
      same.text = signed(same.delta);
      if (!same.delta) row.deltas.splice(row.deltas.indexOf(same), 1);
      return;
    }
    row.deltas.push(Object.assign({}, entry, { text: signed(entry.delta) }));
  }

  function changeAbility(state, row, key, amount) {
    const before = state.abilities[key];
    state.abilities[key] = R().clampAbility(before + amount);
    noteDelta(row, { key, label: R().abilityOf(key).label, delta: state.abilities[key] - before });
  }

  function changeChaos(state, row, amount) {
    const g = C().gauges.chaos;
    const before = state.chaos;
    state.chaos = U().clamp(before + amount, g.min, g.max);
    noteDelta(row, { key: 'chaos', label: g.label, delta: state.chaos - before });
  }

  function changePopularity(state, row, amount) {
    const g = C().gauges.popularity;
    const before = state.popularity;
    state.popularity = U().clamp(before + amount, g.min, g.max);
    noteDelta(row, { key: 'popularity', label: g.label, delta: state.popularity - before });
  }

  // 1人の審査員との縁。label を省けば「縁」。縁が明かしの値をまたいだら、好みが分かった知らせ
  function changeBond(state, row, events, judgeKey, amount, label) {
    const g = C().gauges.bond;
    const j = state.judges[judgeIndex(judgeKey)];
    const knownBefore = prefsKnownFor(state, j);
    const before = j.bond;
    j.bond = U().clamp(before + amount, g.min, g.max);
    latchReveal(j);
    noteDelta(row, { key: 'bond', label: label || C().text.bond, judge: judgeKey, judgeDisplay: R().judgeDisplay(judgeKey), delta: j.bond - before });
    if (!knownBefore && prefsKnownFor(state, j)) revealNote(row, events, judgeKey);
  }

  function revealNote(row, events, judgeKey) {
    const display = R().judgeDisplay(judgeKey);
    const text = U().fill(C().text.prefsRevealed, { name: display });
    if (row) row.reveals.push({ judge: judgeKey, judgeDisplay: display, text });
    events.push({ type: 'prefsRevealed', judge: judgeKey, judgeDisplay: display, text });
  }

  // 人気の伸び（増えるときだけ、見た目「華あり」・持ち味「顔が良すぎる」・テレビの仕事の「こわもて優しい」の倍率）
  function popularityGain(state, amount, tvWork) {
    if (amount <= 0) return amount;
    const config = C();
    let mult = 1;
    const le = config.lookEffects[state.combo.look] || {};
    if (le.popularityMult !== undefined) mult *= le.popularityMult;
    if (has(state, 'too_pretty')) mult *= config.traitEffects.too_pretty.popularityMult;
    if (tvWork && has(state, 'soft_tough')) mult *= config.traitEffects.soft_tough.tvPopularityMult;
    return Math.round(amount * mult);
  }

  // 能力の伸び（増えるときだけ、言葉の鬼・一閃ツッコミの倍率）
  function abilityGain(state, key, amount) {
    if (amount <= 0) return amount;
    let mult = 1;
    const fx = C().traitEffects;
    for (const t of traitsOf(state)) {
      const g = fx[t] && fx[t].growMult;
      if (g && g[key] !== undefined) mult *= g[key];
    }
    return Math.round(amount * mult);
  }

  // 縁の伸び（増えるときだけ、応援される人柄の倍率）
  function bondGain(state, amount) {
    if (amount <= 0) return amount;
    return has(state, 'beloved') ? Math.round(amount * C().traitEffects.beloved.bondMult) : amount;
  }

  // 毎月のクセ（深夜の投稿癖：毎月、破天荒が +2）
  function monthTick(state, row) {
    if (has(state, 'night_post')) changeChaos(state, row, C().traitEffects.night_post.monthlyChaos);
  }

  // =========================================================================
  // 持ち味が付く・外れる（Q-08）
  // =========================================================================

  function memberLabel(state, i) {
    const m = state.combo.members[i];
    return U().fill(C().text.member, { n: i + 1, role: R().roleOf(m.role).label });
  }

  function noteTrait(state, row, events, i, key, change) {
    const t = R().traitOf(key);
    const text = U().fill(change === 'gain' ? C().text.traitGained : C().text.traitLost, { member: memberLabel(state, i), label: t.label });
    const entry = { member: i, key, label: t.label, color: t.color, change, text };
    if (row) row.traits.push(entry);
    events.push({ type: change === 'gain' ? 'traitGained' : 'traitLost', member: i, key, label: t.label, color: t.color, text });
  }

  // 持ち味を1つ付ける。付く人は持ち味の少ないほう（同じならくじ）。いっぱいなら古いものと入れ替える
  function addTrait(state, rng, row, events, key) {
    if (has(state, key)) return;
    const ms = state.combo.members;
    let i = 0;
    if (ms[0].traits.length === ms[1].traits.length) i = rng.int(2);
    else if (ms[1].traits.length < ms[0].traits.length) i = 1;
    const m = ms[i];
    if (m.traits.length >= C().traitRules.maxPerMember) {
      const old = m.traits.shift();
      noteTrait(state, row, events, i, old, 'lose');
    }
    m.traits.push(key);
    if (state.traitLog && state.traitLog.indexOf(key) < 0) state.traitLog.push(key); // このプレイで持った持ち味（持ち味の図鑑。T-415）
    noteTrait(state, row, events, i, key, 'gain');
  }

  function removeTrait(state, row, events, key) {
    state.combo.members.forEach((m, i) => {
      const at = m.traits.indexOf(key);
      if (at >= 0) {
        m.traits.splice(at, 1);
        noteTrait(state, row, events, i, key, 'lose');
      }
    });
  }

  // 候補（key の配列）から、コンビがまだ持っていないものを1つ選んで付ける
  function addOneOf(state, rng, row, events, candidates) {
    const free = candidates.filter((k) => !has(state, k));
    if (!free.length) return;
    addTrait(state, rng, row, events, free[rng.int(free.length)]);
  }

  // 大当たりの持ち味の抽選（Q-08 (1)：青か赤を1つ。金は出ない）
  function jackpotTrait(state, rng, row, events) {
    const g = C().traitGain;
    if (!rng.chance(g.jackpotChance)) return;
    const colors = Object.keys(g.colorWeights).map((key) => ({ key, w: g.colorWeights[key] }));
    const color = rng.weighted(colors, (c) => c.w).key;
    addOneOf(state, rng, row, events, C().traits.filter((t) => t.color === color).map((t) => t.key));
  }

  // =========================================================================
  // 月の中身
  // =========================================================================

  function restRow(state, events) {
    const t = C().text;
    const row = newRow(state, 'rest', 'rest', t.rest);
    monthTick(state, row);
    state.rest -= 1;
    pushRow(state, events, row);
  }

  // 月の出来事の段を選ぶ（接待は boost の段 ×activityBoost。優等生の帯の modelNoneMult はいちばん下の段に掛ける）
  function drawTier(state, rng, table, fx) {
    const mode = R().modeOf(state.mode);
    const model = R().chaosBand(state.chaos).key === 'model';
    return rng.weighted(table, (tier) => {
      let w = tier.prob;
      if (tier.boost) w *= mode.activityBoost;
      if (model && fx.modelNoneMult !== undefined && tier === table[0]) w *= fx.modelNoneMult;
      return w;
    });
  }

  function poolOf(state, pool) {
    if (Array.isArray(pool)) return pool.slice();
    if (pool === 'neta') return C().netaAbilities.slice();
    return R().policyOf(state.policy.key).grows.slice();
  }

  function pickBondJudge(state, rng, who) {
    if (who === 'chosen') return state.policy.judge;
    if (who === 'theater') {
      const list = R().policyOf('theater').bondJudges;
      return list[rng.int(list.length)];
    }
    const all = C().judges;
    return all[rng.int(all.length)].key;
  }

  function activityRow(state, rng, events, kind) {
    const { table, fx } = tableOf(state, kind);
    const tier = drawTier(state, rng, table, fx);
    const row = newRow(state, kind, tier.key, tier.label);
    row.jackpot = !!tier.jackpot;
    for (const g of tier.grow || []) {
      const rest = poolOf(state, g.pool);
      for (let i = 0; i < g.count && rest.length; i += 1) {
        const key = rest.splice(rng.int(rest.length), 1)[0];
        changeAbility(state, row, key, abilityGain(state, key, rng.between(g.range[0], g.range[1])));
      }
    }
    if (tier.popularity) changePopularity(state, row, popularityGain(state, rng.between(tier.popularity[0], tier.popularity[1]), !!fx.tvWork));
    if (tier.chaos) changeChaos(state, row, rng.between(tier.chaos[0], tier.chaos[1]));
    if (tier.bond) {
      const judge = pickBondJudge(state, rng, tier.bond.who);
      changeBond(state, row, events, judge, bondGain(state, rng.between(tier.bond.range[0], tier.bond.range[1])));
    }
    if (tier.trait) jackpotTrait(state, rng, row, events);
    monthTick(state, row);
    pushRow(state, events, row);
  }

  // 1〜3回戦（企画書8節）。敗退なら true
  function qualifierRow(state, rng, events) {
    const config = C();
    const t = config.text;
    const m = state.cursor.month;
    const ri = config.qualifiers.rounds.findIndex((r) => r.month === m);
    const round = config.qualifiers.rounds[ri];
    const traits = traitsOf(state);
    const power = R().prelimPower(state.abilities, state.combo.style, traits);
    const probs = R().performProbs({
      abilities: state.abilities,
      chaos: state.chaos,
      mode: state.mode,
      traits,
      style: state.combo.style,
      look: state.combo.look,
      prelim: true,
      qualStep: (config.policyEffects[state.policy.key] || {}).qualStep || 0,
    });
    const tier = rng.weighted(probs, (r) => r.prob).tier;
    const score = R().prelimScore(power, tier.delta);
    const passed = score >= round.border;
    const diff = score - round.border;
    const row = newRow(state, 'qualifier', round.key, round.label);
    row.qualifier = {
      round: round.key,
      roundLabel: round.label,
      score,
      border: round.border,
      diff,
      passed,
      resultLabel: passed ? t.pass : t.miss,
      shortText: passed ? U().fill(t.over, { n: diff }) : U().fill(t.short, { n: -diff }),
      perform: { key: tier.key, label: tier.label, delta: tier.delta },
    };
    monthTick(state, row);
    if (passed) {
      state.contest.round = ri + 1;
      if (ri === config.qualifiers.rounds.length - 1) state.contest.status = 'qualified';
    } else {
      state.contest.status = 'out';
      state.contest.reach = round.key;
      row.stop = true;
    }
    pushRow(state, events, row);
    return !passed;
  }

  // 分かれ道（企画書5節）。出たら true
  function tryFork(state, rng, events, kind) {
    const config = C();
    const F = config.forks;
    if (state.forks >= F.maxPerYear) return false;
    if (!rng.chance(F.monthlyChance)) return false;
    const traits = traitsOf(state);
    const others = state.unlocked.filter((k) => k !== state.combo.style);
    const list = F.list.filter((f) => {
      if (f.requiresTrait && traits.indexOf(f.requiresTrait) < 0) return false;
      if (f.lacksTrait && traits.indexOf(f.lacksTrait) >= 0) return false;
      if (f.needsStyles && !others.length) return false;
      return true;
    });
    const fork = rng.weighted(list, (f) => f.weight * ((f.policyWeight || {})[state.policy.key] || 1) * (kind === 'champion' && f.championWeight ? f.championWeight : 1));
    let judge = null;
    if (fork.judge === 'chosenOrRandom' && state.policy.key === 'drink') judge = state.policy.judge;
    else if (fork.judge) judge = config.judges[rng.int(config.judges.length)].key;
    state.forks += 1;
    state.fork = { key: fork.key, judge, month: state.cursor.month };
    const row = newRow(state, 'fork', fork.key, config.text.rowKinds.fork, forkText(fork, judge));
    row.stop = true;
    pushRow(state, events, row);
    state.phase = 'fork';
    events.push({ type: 'forkOpened', fork: career.forkView(state) });
    return true;
  }

  function forkText(fork, judge) {
    return fork.text.map((p) => (typeof p === 'string' ? { text: p } : { judge, text: R().judgeDisplay(judge) }));
  }

  // 事件（企画書6節）。出たら true
  function tryIncident(state, rng, events) {
    const config = C();
    const t = config.text;
    const rate = R().incidentRate(state.chaos, state.mode, { traits: traitsOf(state), policy: state.policy.key });
    if (!rng.chance(rate)) return false;
    const weights = R().severityWeights(state.chaos);
    const sev = rng.weighted(config.incidents.severities, (s) => weights[s.key]);
    const texts = config.incidents.texts[sev.key];
    const sentence = texts[rng.int(texts.length)];
    const row = newRow(state, 'incident', sev.key, sev.label, [{ text: sentence }]);
    row.stop = true;
    const m = state.cursor.month;
    const info = { key: sev.key, label: sev.label, month: m, rate, restMonths: [], barred: false, retire: sev.key === 'retire' };
    if (sev.popularity) changePopularity(state, row, sev.popularity);
    if (sev.chaos) changeChaos(state, row, sev.chaos);
    if (sev.bondAll) {
      const g = config.gauges.bond;
      // 行に載せるのは、いちばん大きく下がった人の実際の増減（全員が0なら載せない）
      let most = 0;
      for (const j of state.judges) {
        latchReveal(j); // 下げる前に、明かした分を印に残す（D-007 (2)）
        const before = j.bond;
        j.bond = U().clamp(before + sev.bondAll, g.min, g.max);
        most = Math.min(most, j.bond - before);
      }
      noteDelta(row, { key: 'bondAll', label: t.bondAll, delta: most });
    }
    if (sev.restMonths) {
      state.rest = sev.restMonths;
      for (let k = 1; k <= sev.restMonths; k += 1) info.restMonths.push(((m - 1 + k) % config.calendar.months) + 1);
      // Q-05：休みが7〜12月（今年のうち）に1か月でもかかれば、その年は大会に出られない
      const q = config.qualifiers;
      const hits = info.restMonths.some((x, k) => m + k + 1 <= config.calendar.months && x >= q.blockedFrom && x <= q.blockedTo);
      const open = state.contest && (contestLive(state) || state.contest.status === 'qualified');
      if (hits && open) {
        state.contest.status = 'barred';
        info.barred = true;
      }
    }
    if (sev.redTraits) addOneOf(state, rng, row, events, sev.redTraits);
    if (info.retire) state.end = { reason: 'retire', year: state.year, month: m };
    state.incident = info;
    state.incidents.push(sev.key);
    pushRow(state, events, row);
    if (info.barred) {
      const b = newRow(state, 'entry', 'barred', t.entryBarred);
      pushRow(state, events, b);
    }
    state.phase = 'incident';
    events.push({ type: 'incident', incident: career.incidentView(state) });
    return true;
  }

  function entryRow(state, events) {
    const t = C().text;
    if (state.champion) {
      pushRow(state, events, newRow(state, 'entry', 'champion', t.entryChampion));
      return;
    }
    if (state.contest.status !== 'pending') return; // 活動自粛で出られない年は、出られなくなったときに1行出している
    state.contest.status = 'entered';
    pushRow(state, events, newRow(state, 'entry', 'entry', t.entry));
  }

  // 止まるところまで月を進める
  function run(state, events) {
    const config = C();
    const rng = Dopa.rng.create(state.rng.year);
    for (;;) {
      const c = state.cursor;
      if (c.month > lastMonth(state)) {
        stopAt(state, events, 'yearDone');
        break;
      }
      if (c.step === 'main') {
        c.kind = state.rest > 0 ? 'rest' : monthKind(state, c.month);
        if (c.kind === 'rest') restRow(state, events);
        else if (c.kind === 'qualifier') {
          if (qualifierRow(state, rng, events)) {
            stopAt(state, events, 'miss');
            break;
          }
        } else {
          if (tryFork(state, rng, events, c.kind)) {
            c.step = 'incident';
            break;
          }
          activityRow(state, rng, events, c.kind);
        }
        c.step = 'incident';
      }
      if (c.step === 'incident') {
        c.step = 'after';
        if (c.kind !== 'rest' && tryIncident(state, rng, events)) break;
      }
      if (c.month === config.calendar.entryMonth) entryRow(state, events);
      if (state.contest && state.contest.status === 'qualified' && c.month === lastRoundMonth()) {
        stopAt(state, events, 'qualified');
        break;
      }
      c.month += 1;
      c.step = 'main';
    }
    state.rng.year = rng.save();
  }

  function stopAt(state, events, reason) {
    state.phase = 'timeline';
    state.stop = { reason };
    events.push({ type: 'timelineStopped', reason, label: C().text.stops[reason] });
  }

  // =========================================================================
  // 操作
  // =========================================================================

  // policy：今年の方針（企画書5節）。先輩と飲み歩くは審査員を添える
  career.policy = function (state, action, events) {
    const p = R().policyOf(action.key);
    state.policy = { key: p.key, judge: p.needsJudge ? action.judge : null };
    state.rng.year = Dopa.rng.stream(state.seed, 'year', state.year);
    state.cursor = { month: 1, step: 'main', kind: null };
    state.contest = { status: state.champion ? 'none' : 'pending', round: 0, reach: null };
    state.forks = 0;
    state.incidents = [];
    state.timeline = [];
    state.stop = null;
    state.fork = null;
    state.incident = null;
    state.stage = null;
    // ライバルのその年（事件・縁・大会の出来）を先に引く（流れ 'rivals' 年。自分の操作で引く回数が変わらない。contest.js）
    Dopa.contest.openSeason(state);
    events.push({
      type: 'policyChosen',
      key: p.key,
      label: p.label,
      judge: state.policy.judge,
      judgeDisplay: state.policy.judge ? R().judgeDisplay(state.policy.judge) : null,
    });
    state.phase = 'timeline';
    run(state, events);
  };

  // choose：分かれ道の選択（企画書5節）
  career.choose = function (state, action, events) {
    const config = C();
    const t = config.text;
    const fork = R().forkOf(state.fork.key);
    const option = fork.options[action.index];
    const judge = state.fork.judge;
    const rng = Dopa.rng.create(state.rng.year);
    const row = newRow(state, 'choice', fork.key, option.label);
    for (const e of option.effects) {
      if (e.type === 'popularity') changePopularity(state, row, popularityGain(state, e.value, false));
      else if (e.type === 'chaos') changeChaos(state, row, e.value);
      else if (e.type === 'ability') changeAbility(state, row, e.key, abilityGain(state, e.key, e.value));
      else if (e.type === 'bond') changeBond(state, row, events, judge, bondGain(state, e.value), t.bondThat);
      else if (e.type === 'traitAdd') addTrait(state, rng, row, events, e.key);
      else if (e.type === 'traitRemove') removeTrait(state, row, events, e.key);
      else if (e.type === 'style') changeStyle(state, rng, row, events);
    }
    monthTick(state, row);
    pushRow(state, events, row);
    events.push({ type: 'forkChosen', key: fork.key, index: action.index, label: option.label, deltas: U().clone(row.deltas) });
    state.fork = null;
    state.phase = 'timeline';
    state.rng.year = rng.save();
    run(state, events);
  };

  // 芸風が変わる抽選（Q-10）：解放した芸風のうち今と違うものから等確率。ダブルボケになったら2人ともボケ、
  // ダブルボケから変わったら2人目がツッコミ。能力はそのまま（重みだけが変わる）
  function changeStyle(state, rng, row, events) {
    const others = state.unlocked.filter((k) => k !== state.combo.style);
    if (!others.length) return;
    const from = state.combo.style;
    const to = others[rng.int(others.length)];
    state.combo.style = to;
    const toStyle = R().styleOf(to);
    const roles = C().roles;
    state.combo.members.forEach((m, i) => {
      m.role = toStyle.bothBoke ? roles[0].key : roles[i].key;
    });
    const label = toStyle.label;
    row.style = { from, fromLabel: R().styleOf(from).label, to, toLabel: label, text: U().fill(C().text.styleChanged, { label }) };
    events.push({ type: 'styleChanged', from, to, label, text: row.style.text });
  }

  // next（timeline・incident）
  career.next = function (state, events) {
    if (state.phase === 'incident') {
      const retire = state.incident && state.incident.retire;
      state.incident = null;
      if (retire) {
        pushHistory(state, 'retired');
        enterEnding(state, events, 'retire');
        return;
      }
      state.phase = 'timeline';
      run(state, events);
      return;
    }
    if (state.phase === 'timeline') {
      // 3回戦を通ったら準々決勝の舞台へ（T-413）。ほかは年末へ
      if (state.stop && state.stop.reason === 'qualified') Dopa.contest.enterQuarter(state, events);
      else enterYearEnd(state, events);
      return;
    }
    if (state.phase === 'stage') {
      if (Dopa.contest.next(state, events)) enterYearEnd(state, events);
      return;
    }
    if (state.phase === 'final' || state.phase === 'vote') {
      if (Dopa.final.next(state, events)) enterYearEnd(state, events);
      return;
    }
    if (state.phase === 'yearEnd') {
      enterEnding(state, events, 'full');
      return;
    }
    if (state.phase === 'ending') {
      state.phase = 'result';
      return;
    }
  };

  // =========================================================================
  // 年末（T-413 でニュースと審査員の発表を足した。続ける／解散は T-415）・次の年・終わり
  // =========================================================================

  function reachOf(state) {
    const c = state.contest;
    if (!c) return 'champion';
    if (c.status === 'out') return c.reach;
    if (c.status === 'final') return c.place || 'final'; // 決勝で4〜10位・最終決戦で3位・準優勝・優勝（T-414）
    if (c.status === 'qualified') return 'qualified';
    if (c.status === 'barred') return 'barred';
    return 'champion';
  }

  function pushHistory(state, reach) {
    const p = R().policyOf(state.policy.key);
    const highlights = [];
    for (const row of state.timeline) {
      if (row.jackpot || row.kind === 'incident') highlights.push(row.name);
      if (row.style) highlights.push(row.style.text);
      for (const tr of row.traits) if (tr.change === 'gain') highlights.push(tr.text);
    }
    state.history.push({
      year: state.year,
      yearLabel: U().fill(C().text.yearLabel, { n: state.year }),
      policy: p.key,
      policyLabel: p.label,
      judge: state.policy.judge,
      judgeDisplay: state.policy.judge ? R().judgeDisplay(state.policy.judge) : null,
      reach,
      reachLabel: C().text.reach[reach],
      forks: state.forks,
      incidents: state.incidents.slice(),
      highlights,
    });
  }

  function enterYearEnd(state, events) {
    const g = C().gauges.bond;
    const bonds = [];
    for (const j of state.judges) {
      latchReveal(j); // 下げる前に、明かした分を印に残す（D-007 (2)）
      const before = j.bond;
      j.bond = U().clamp(before - g.yearlyDecay, g.min, g.max); // 企画書7節：年末に全員 −yearlyDecay（T-416 で 3。D-014）
      if (j.bond !== before) bonds.push({ judge: j.key, judgeDisplay: R().judgeDisplay(j.key), before, after: j.bond, delta: j.bond - before });
    }
    const reach = reachOf(state);
    pushHistory(state, reach);
    state.yearEnd = { reach, bonds };
    state.phase = 'yearEnd';
    state.stage = null;
    events.push({ type: 'yearEnded', year: state.year, reach, reachLabel: C().text.reach[reach], bonds: U().clone(bonds) });
    // 大会の決まり・審査員の発表（準々決勝に出ない・落ちた年。Q-21）・ライバルの1年・年末のニュース（T-413。contest.js）
    Dopa.contest.closeSeason(state, events);
  }

  career.continueYear = function (state, events) {
    state.year += 1;
    state.phase = 'year';
    state.policy = null;
    state.cursor = null;
    state.contest = null;
    state.forks = 0;
    state.incidents = [];
    state.timeline = [];
    state.stop = null;
    state.yearEnd = null;
    Dopa.contest.resetYear(state);
    state.yearStart = { abilities: U().clone(state.abilities), chaos: state.chaos, popularity: state.popularity };
    events.push({ type: 'yearStarted', year: state.year, yearLabel: U().fill(C().text.yearLabel, { n: state.year }) });
  };

  // 終わる（10年の満了・解散・事件で引退）。エンディングの抽選と view は ending.js（T-415）
  function enterEnding(state, events, reason) {
    Dopa.ending.enter(state, events, reason);
  }

  // disband：1〜9年目の年末に解散する（2回押し。企画書5節「大会のあと：続ける／解散する」。T-415）
  career.disband = function (state, events) {
    enterEnding(state, events, 'disband');
  };

  career.finish = function (state) {
    state.finished = true;
  };

  // =========================================================================
  // actions（engine.actions から）
  // =========================================================================

  career.actions = function (state) {
    const config = C();
    if (state.phase === 'year') {
      const out = [];
      for (const p of config.policies) {
        if (p.needsJudge) for (const j of config.judges) out.push({ type: 'policy', key: p.key, judge: j.key });
        else out.push({ type: 'policy', key: p.key });
      }
      return out;
    }
    if (state.phase === 'fork') return R().forkOf(state.fork.key).options.map((o, i) => ({ type: 'choose', index: i }));
    if (state.phase === 'stage') return Dopa.contest.actions(state);
    if (state.phase === 'lineup' || state.phase === 'final' || state.phase === 'vote') return Dopa.final.actions(state);
    if (state.phase === 'timeline' || state.phase === 'incident' || state.phase === 'ending') return [{ type: 'next' }];
    // 年末：1〜9年目は 解散する（2回押し。いちばん下に置かない）と 次の年へ（主ボタン）。10年目はその後の人生へ（T-415）
    if (state.phase === 'yearEnd') return state.year < config.years ? [{ type: 'disband', confirm: true }, { type: 'continue' }] : [{ type: 'next' }];
    if (state.phase === 'result') return state.finished ? [] : [{ type: 'finish' }];
    return [];
  };

  career.actionLabel = function (state, a) {
    const config = C();
    const t = config.text.actions;
    if (a.type === 'policy') return R().policyOf(a.key).label;
    if (state.phase === 'lineup' || state.phase === 'final' || state.phase === 'vote') return Dopa.final.actionLabel(state, a);
    if (a.type === 'choose') return R().forkOf(state.fork.key).options[a.index].label;
    if (a.type === 'next') {
      if (state.phase === 'incident') return state.incident && state.incident.retire ? t.retire : t.incident;
      if (state.phase === 'timeline') return state.stop && state.stop.reason === 'qualified' ? t.toQuarter : t.toYearEnd;
      if (state.phase === 'stage') return Dopa.contest.nextLabel(state);
      if (state.phase === 'yearEnd') return t.last;
      if (state.phase === 'ending') return t.ending;
    }
    return t[a.type] || a.type;
  };

  // =========================================================================
  // view の中身（engine.view から。乱数を引かない）
  // =========================================================================

  // 増減の目安（分かれ道の選択肢。持ち味の倍率を掛けた値。上限・下限で切る前）
  function optionPreview(state, option, judge) {
    const config = C();
    const t = config.text;
    const out = [];
    const notes = [];
    for (const e of option.effects) {
      let entry = null;
      if (e.type === 'popularity') entry = { key: 'popularity', label: config.gauges.popularity.label, delta: popularityGain(state, e.value, false) };
      else if (e.type === 'chaos') entry = { key: 'chaos', label: config.gauges.chaos.label, delta: e.value };
      else if (e.type === 'ability') entry = { key: e.key, label: R().abilityOf(e.key).label, delta: abilityGain(state, e.key, e.value) };
      else if (e.type === 'bond') entry = { key: 'bond', label: t.bondThat, judge, judgeDisplay: R().judgeDisplay(judge), delta: bondGain(state, e.value) };
      else if (e.type === 'style') notes.push(t.styleLottery);
      else if (e.type === 'traitAdd') notes.push(U().fill(t.traitAdd, { label: R().traitOf(e.key).label }));
      else if (e.type === 'traitRemove') notes.push(U().fill(t.traitRemove, { label: R().traitOf(e.key).label }));
      if (entry) {
        entry.text = signed(entry.delta);
        out.push(entry);
        notes.push(entry.label + ' ' + entry.text);
      }
    }
    return { effects: out, note: notes.length ? notes.join('、') : t.noChange };
  }

  career.forkView = function (state) {
    if (state.phase !== 'fork' || !state.fork) return null;
    const fork = R().forkOf(state.fork.key);
    const judge = state.fork.judge;
    return {
      key: fork.key,
      month: state.fork.month,
      monthLabel: monthLabel(state.fork.month),
      text: forkText(fork, judge),
      judge,
      judgeDisplay: judge ? R().judgeDisplay(judge) : null,
      options: fork.options.map((o, i) => Object.assign({ index: i, label: o.label }, optionPreview(state, o, judge))),
    };
  };

  career.incidentView = function (state) {
    if (state.phase !== 'incident' || !state.incident) return null;
    const config = C();
    const t = config.text;
    const inc = state.incident;
    const row = state.timeline.slice().reverse().find((r) => r.kind === 'incident');
    const rest = inc.restMonths.length ? { months: inc.restMonths.slice(), text: U().fill(t.restMonths, { list: inc.restMonths.map(monthLabel).join('・') }) } : null;
    let contestText = null;
    if (!inc.retire && !state.champion) {
      if (inc.barred) contestText = t.contestBarred;
      else if (state.contest && (contestLive(state) || state.contest.status === 'qualified')) contestText = t.contestOpen;
      else contestText = t.contestOver;
    }
    return {
      key: inc.key,
      label: inc.label,
      month: inc.month,
      monthLabel: monthLabel(inc.month),
      text: U().clone(row.text),
      deltas: U().clone(row.deltas),
      traits: U().clone(row.traits),
      rateText: R().percentText(inc.rate),
      rest,
      contest: { barred: inc.barred, text: contestText },
      retire: inc.retire,
    };
  };

  career.timelineView = function (state) {
    if (['timeline', 'fork', 'incident'].indexOf(state.phase) < 0 || !state.policy) return null;
    const p = R().policyOf(state.policy.key);
    const stop = state.phase === 'timeline' && state.stop ? { reason: state.stop.reason, label: C().text.stops[state.stop.reason] } : null;
    return {
      year: state.year,
      yearLabel: U().fill(C().text.yearLabel, { n: state.year }),
      policy: { key: p.key, label: p.label, judge: state.policy.judge, judgeDisplay: state.policy.judge ? R().judgeDisplay(state.policy.judge) : null },
      rows: U().clone(state.timeline),
      stop,
    };
  };

  // 見込み（Q-18）：3回戦まで通る見込み。1〜3回戦を通る確率の積（方針の効きは入れない）。能力は D-014 (4) から7月までの伸びの期待値を足したもの
  // 7月（エントリーの月）までの伸びの期待値を足した能力（D-014 (4)。見込みに使う。乱数を引かない）。
  // 方針5つそれぞれの1か月の伸びの期待値（月の出来事の段の重み：接待の boost・優等生の帯の modelNoneMult を含む／
  // 段の grow の項目ごとに、pool から選ばれる確率 × range の平均 × 持ち味の伸びの倍率）を方針5つで平均し、
  // entryMonth か月ぶんを足して上限で切る。分かれ道・事件・休みは見ない
  career.expectedAbilities = function (state) {
    const config = C();
    const mode = R().modeOf(state.mode);
    const model = R().chaosBand(state.chaos).key === 'model';
    const gain = {};
    for (const k of config.abilityKeys) gain[k] = 0;
    for (const p of config.policies) {
      const table = config.activities[p.key];
      const fx = config.policyEffects[p.key] || {};
      const weights = table.map((tier, i) => {
        let w = tier.prob;
        if (tier.boost) w *= mode.activityBoost;
        if (model && fx.modelNoneMult !== undefined && i === 0) w *= fx.modelNoneMult;
        return w;
      });
      const total = weights.reduce((t, w) => t + w, 0);
      table.forEach((tier, i) => {
        for (const g of tier.grow || []) {
          const pool = Array.isArray(g.pool) ? g.pool : g.pool === 'neta' ? config.netaAbilities : p.grows;
          const share = Math.min(g.count, pool.length) / pool.length;
          const mean = (g.range[0] + g.range[1]) / 2;
          for (const k of pool) gain[k] += (weights[i] / total) * share * mean * growMultOf(state, k);
        }
      });
    }
    const months = config.calendar.entryMonth;
    const out = {};
    for (const k of config.abilityKeys) out[k] = Math.min(config.abilityRange.max, state.abilities[k] + (gain[k] / config.policies.length) * months);
    return out;
  };

  function growMultOf(state, key) {
    let mult = 1;
    const fx = C().traitEffects;
    for (const t of traitsOf(state)) {
      const g = fx[t] && fx[t].growMult;
      if (g && g[key] !== undefined) mult *= g[key];
    }
    return mult;
  }

  // 3回戦まで通る見込み（Q-18）。能力は7月までの伸びの期待値を足したもの（D-014 (4)）
  career.qualifyChance = function (state) {
    const config = C();
    const traits = traitsOf(state);
    const abilities = career.expectedAbilities(state);
    const power = R().prelimPower(abilities, state.combo.style, traits);
    const probs = R().performProbs({ abilities, chaos: state.chaos, mode: state.mode, traits, style: state.combo.style, look: state.combo.look, prelim: true, qualStep: 0 });
    let p = 1;
    for (const r of config.qualifiers.rounds) p *= R().passProb(power, r.border, probs);
    return p;
  };

  // =========================================================================
  // 方針のおすすめ（D-016 (1)）：かしこい遊び方（Dopa.sim.choose(state, 'smart')）の方針の選び方。
  // acts は actions(state)（year の policy の操作）。返すのはその1つ。state を読むだけで、乱数を引かない
  // =========================================================================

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

  career.recommendPolicy = function (state, acts) {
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
  };

  career.yearPlanExtra = function (state) {
    const config = C();
    const t = config.text;
    let outlook = null;
    if (!state.champion) {
      const lv = R().outlookLevel(career.qualifyChance(state));
      outlook = { key: lv.key, label: lv.label, text: U().fill(t.outlook, { label: lv.label }) };
    }
    const g = config.gauges.chaos;
    let warning = null;
    if (state.chaos >= g.retireFrom) warning = { level: 'danger', text: t.warnDanger };
    else if (R().dangerNear(state.chaos)) warning = { level: 'near', text: U().fill(t.warnNear, { retireFrom: g.retireFrom }) };
    // おすすめ（D-016 (1)）：かしこい遊び方の選び方と同じ。飲み歩くなら審査員の key も
    const rec = state.phase === 'year' ? career.recommendPolicy(state, Dopa.engine.actions(state)) : null;
    return {
      decideLabel: t.decide,
      recommend: rec ? rec.key : null,
      recommendJudge: rec && rec.judge ? rec.judge : null,
      recommendLabel: rec ? t.recommend : null,
      outlook,
      contestText: state.champion ? t.noContest : null,
      lastYear: state.history.length ? U().clone(state.history[state.history.length - 1]) : null,
      warning,
    };
  };

  career.yearEndView = function (state) {
    if (state.phase !== 'yearEnd' || !state.yearEnd) return null;
    const t = C().text;
    return Object.assign(
      {
        year: state.year,
        yearLabel: U().fill(t.yearLabel, { n: state.year }),
        reach: state.yearEnd.reach,
        reachLabel: t.reach[state.yearEnd.reach],
        bonds: U().clone(state.yearEnd.bonds),
        last: state.year >= C().years,
        notice: yearEndNotice(state),
      },
      Dopa.contest.yearEndExtra(state), // rounds・news・panel・panelLabel（T-413）
      { final: Dopa.final.yearEndFinal(state) }, // 決勝の結果（自分が決勝に出た年だけ。T-414）
    );
  };

  // 年末の知らせ（T-415）：10年目 last／優勝した年 champion（王者は次の年から大会に出ない）／ほか choose（続けるか解散するか）
  function yearEndNotice(state) {
    const n = C().text.yearEndNote;
    let key = 'choose';
    if (state.year >= C().years) key = 'last';
    else if (state.yearEnd.reach === 'won') key = 'champion';
    return { key, text: n[key] };
  }

  career.endingView = function (state) {
    return Dopa.ending.view(state);
  };

  career.month = function (state) {
    if (['timeline', 'fork', 'incident'].indexOf(state.phase) < 0 || !state.cursor) return null;
    return state.cursor.month;
  };

  // 持ち味を1つ付ける（候補のうちコンビがまだ持っていないものから。final.js の優勝の青。Q-08 (2)）
  career.gainOneOf = function (state, rng, events, candidates) {
    addOneOf(state, rng, null, events, candidates);
  };

  Dopa.career = career;
})(typeof globalThis !== 'undefined' ? globalThis : this);
