'use strict';
// 決勝の顔ぶれ・決勝・最終決戦（企画書8節「決勝」「決勝の点」・9節「決勝の顔ぶれ」・4節の持ち味・7節の明かし。Q-02・Q-03・Q-07。T-414）。
// Dopa.final（エンジンの内部。画面は読まない。画面は view の lineup・final・vote を読む）。
// contest.js・career.js・engine.js から呼ぶ。純粋な計算で、渡された state（apply が複製したもの）を書き換えて、イベントを足す。
//
// 進め方（docs/api.md 4節）：
//   準決勝で9位以内・敗者復活戦で勝った舞台の next → enterLineup（phase 'lineup'。決勝の顔ぶれ。敗者復活の組は「当日に発表」の枠）
//   lineup：order（1本目のネタ）→ 出番のくじ → 自分より前の組が披露（phase 'final'）
//   final：perform（自分の出来 → 自分の7人の点 → 自分より後の組）→ next（上位3組なら最終決戦 'vote' へ、ほかは最終決戦を決めて年末へ）
//   vote：perform（3組がもう1本ずつ。7票）→ next（年末へ）
//   自分が決勝に出ない年（予選・準決勝で敗退、王者の年、出場できない年）は、年末（contest.closeSeason）で resolveAll がまとめて決める
//
// どの組も同じ式（rules.finalScore。企画書8節「自分も相手も同じ式で採点します」）。
//
// 乱数の流れ（docs/api.md 3節）：
//   'final' 年：出番のくじ（決勝の10組を shuffle）
//   'final' 年/組の id（ライバル・名前のない組）：勝負を1本目に出すか chance → 決勝の出来 weighted → 揺れ next ×7（今年の審査員の並び）
//                                               → 最終決戦の出来 weighted → 揺れ next ×7。いつ呼んでも同じ値（続きを持たない）
//   'final' 年/me（自分）：揺れ next ×7（決勝）→ 揺れ next ×7（最終決戦）
//   'contest' 年（自分の舞台の続き）：決勝の perform で決勝の出来 weighted、最終決戦の perform で最終決戦の出来 weighted、
//                                    優勝したら 持ち味（青）int → 付く人 int（2人の持ち味の数が同じときだけ）
// 組ごとに流れを分けたので、自分のネタの順番や出来で、ほかの組の点は変わらない。

(function (global) {
  const Dopa = (global.Dopa = global.Dopa || {});

  const final = {};

  function C() {
    return Dopa.config;
  }
  function R() {
    return Dopa.rules;
  }
  function U() {
    return Dopa.util;
  }
  function K() {
    return Dopa.contest.internal;
  }

  const ME = 'me';

  function judgeIndex(key) {
    return C().judges.findIndex((j) => j.key === key);
  }
  function panelJudges(state) {
    return state.panel.map((k) => state.judges[judgeIndex(k)]);
  }
  function yearLabelOf(n) {
    return U().fill(C().text.yearLabel, { n });
  }
  function netaView(key) {
    const n = R().netaOf(key);
    return { key: n.key, label: n.label, note: n.note };
  }
  function otherNeta(key) {
    return C().neta.find((n) => n.key !== key).key;
  }
  function isFiller(id) {
    return id.charAt(0) === 'f';
  }

  // =========================================================================
  // 組の形（rules.finalScore に渡す）と出来の分布
  // =========================================================================

  function fillerAbilities() {
    const out = {};
    for (const k of C().abilityKeys) out[k] = C().final.filler.ability;
    return out;
  }

  function groupOf(state, id) {
    if (id === ME) {
      // sim の bondsOff（docs/api.md 9.5節。I8 の比べ方）：自分の縁の項を0にする（乱数の流れは変えない）
      const off = !!(state.sim && state.sim.bondsOff);
      const bonds = {};
      for (const j of state.judges) bonds[j.key] = off ? 0 : j.bond;
      return { abilities: state.abilities, style: state.combo.style, chaos: state.chaos, traits: K().playerTraits(state), look: state.combo.look, bonds };
    }
    const r = K().rivalById(state, id);
    if (r) return { abilities: r.abilities, style: r.style, chaos: r.chaos, traits: r.traits, look: null, bonds: r.bonds };
    return { abilities: fillerAbilities(), style: null, chaos: C().final.filler.chaos, traits: [], look: null, bonds: {} };
  }

  // 出来のリールの分布（決勝・最終決戦は12月：息切れが効き、予選だけの効きはない。ネタの形を掛ける）
  function probsOf(state, id, neta) {
    let ctx;
    if (id === ME) ctx = K().playerCtx(state);
    else {
      const r = K().rivalById(state, id);
      if (r) ctx = K().rivalCtx(r);
      else ctx = { abilities: fillerAbilities(), chaos: C().final.filler.chaos, mode: K().normalMode(), traits: [], style: null, look: null, qualStep: 0 };
    }
    return R().stageProbs(Object.assign({}, ctx, { neta }), C().stages.final.key);
  }

  function tierOf(key) {
    for (const t of C().performReel.tiers) if (t.key === key) return t;
    return null;
  }

  // 組ごとの乱数（ライバル・名前のない組。'final' 年/id。いつ呼んでも同じ）
  function drawsOf(state, id) {
    const n = state.panel.length;
    const rng = Dopa.rng.create(Dopa.rng.stream(state.seed, 'final', state.year + '/' + id));
    const g = groupOf(state, id);
    const gamble = C().neta[1].key;
    const steady = C().neta[0].key;
    const first = rng.chance(g.chaos * C().rivalGambleFirst) ? gamble : steady;
    const second = otherNeta(first);
    const tier1 = K().drawTier(rng, probsOf(state, id, first));
    const u1 = [];
    for (let i = 0; i < n; i += 1) u1.push(rng.next());
    const tier2 = K().drawTier(rng, probsOf(state, id, second));
    const u2 = [];
    for (let i = 0; i < n; i += 1) u2.push(rng.next());
    return { first, second, tier1, u1, tier2, u2 };
  }

  // 自分の揺れ（'final' 年/me）
  function myWobble(state, which) {
    const n = state.panel.length;
    const rng = Dopa.rng.create(Dopa.rng.stream(state.seed, 'final', state.year + '/' + ME));
    const u = [];
    for (let i = 0; i < n * 2; i += 1) u.push(rng.next());
    return which === 1 ? u.slice(0, n) : u.slice(n);
  }

  // 自分の出来（'contest' 年の続き）
  function drawMine(state, neta) {
    const rng = Dopa.rng.create(state.rng.contest);
    const tier = K().drawTier(rng, probsOf(state, ME, neta));
    state.rng.contest = rng.save();
    return tier;
  }

  // 7人の点（審査員の並びは今年の審査員 state.panel の順＝config の順）
  function scoreWith(state, id, tier, us, slot) {
    const g = groupOf(state, id);
    const judges = panelJudges(state).map((j, i) => R().finalScore(g, j, { delta: tier.delta, slot, u: us[i] }).score);
    let total = 0;
    for (const v of judges) total += v;
    return { judges, total };
  }

  // =========================================================================
  // 決勝の持ち物（season.final）
  // =========================================================================

  function sfRankOf(state, id) {
    const x = state.season.sf.ranking.find((r) => r.id === id);
    return x ? x.rank : C().stages.sf.size + 1;
  }

  // 決勝の10組（準決勝の上位9組＋敗者復活の1組。Q-02）。決めるときに敗者復活戦も決める（乱数を引かない）
  function ensureFinal(state) {
    const season = state.season;
    if (season.final) return season.final;
    K().resolveRevival(state);
    const finalists = season.sf.ranking.slice(0, C().stages.sf.finalists).map((x) => x.id);
    if (season.revival.winner) finalists.push(season.revival.winner);
    season.final = {
      finalists, // 上位9組（準決勝の順）＋敗者復活の1組
      revival: season.revival.winner, // 敗者復活の組（自分のこともある）
      neta: null, // 自分のネタの順 { first, second }（自分が決勝に出た年だけ）
      order: null, // 出番の順（くじ）
      shown: 0, // 出番の順の前から、披露した組の数
      scores: {}, // 組の id → { tier, neta, judges: [7人の点], total }
      ranking: null, // 10組が披露し終わったら [{ id, total, rank }]
      top: null, // 上位3組の id（最終決戦）
      vote: null, // 最終決戦 { order, scores, votes, counts, ranking, tie }
      winner: null,
      runnerUp: null,
      third: null,
    };
    return season.final;
  }

  // 出番のくじ（'final' 年）
  function drawLots(state) {
    const F = state.season.final;
    if (F.order) return;
    const rng = Dopa.rng.create(Dopa.rng.stream(state.seed, 'final', state.year));
    F.order = rng.shuffle(F.finalists);
  }

  // 1組が披露する（ライバル・名前のない組は組ごとの乱数、自分は渡された出来）
  function performGroup(state, id, mine) {
    const F = state.season.final;
    const slot = F.order.indexOf(id) + 1;
    let tier;
    let neta;
    let us;
    if (id === ME) {
      tier = mine;
      neta = F.neta.first;
      us = myWobble(state, 1);
    } else {
      const d = drawsOf(state, id);
      tier = d.tier1;
      neta = d.first;
      us = d.u1;
    }
    const s = scoreWith(state, id, tier, us, slot);
    F.scores[id] = { tier: tier.key, neta, judges: s.judges, total: s.total };
  }

  // 合計の高い順。同じなら準決勝の順位が上の組（config.final.tieBreak）
  function standings(state, ids) {
    const F = state.season.final;
    return ids
      .filter((id) => F.scores[id])
      .map((id) => ({ id, total: F.scores[id].total, sfRank: sfRankOf(state, id) }))
      .sort((a, b) => b.total - a.total || a.sfRank - b.sfRank)
      .map((x, i) => ({ id: x.id, total: x.total, rank: i + 1 }));
  }

  function rankFinal(state) {
    const F = state.season.final;
    F.ranking = standings(state, F.order);
    F.top = F.ranking.slice(0, C().final.top).map((x) => x.id);
  }

  // 最終決戦（企画書8節）：上位3組が決勝の順位の下から披露。審査員1人ずつ、その目での点がいちばん高い組に1票
  function runVote(state, mine) {
    const F = state.season.final;
    const V = C().vote;
    const order = F.top.slice().reverse();
    const finalRank = {};
    for (const x of F.ranking) finalRank[x.id] = x.rank;
    const scores = {};
    for (const id of order) {
      let tier;
      let neta;
      let us;
      if (id === ME) {
        tier = mine;
        neta = F.neta.second;
        us = myWobble(state, 2);
      } else {
        const d = drawsOf(state, id);
        tier = d.tier2;
        neta = d.second;
        us = d.u2;
      }
      const s = scoreWith(state, id, tier, us, null);
      scores[id] = { tier: tier.key, neta, judges: s.judges, total: s.total };
    }
    // 比べ方：決勝の合計点が高い組 → 決勝の順位が上の組（config.vote.tieBreak）
    const cmp = (a, b) => {
      for (const k of V.tieBreak) {
        if (k === 'finalTotal') {
          const d = F.scores[b].total - F.scores[a].total;
          if (d) return d;
        } else if (k === 'finalRank') {
          const d = finalRank[a] - finalRank[b];
          if (d) return d;
        }
      }
      return 0;
    };
    const votes = state.panel.map((key, i) => {
      let best = order[0];
      for (const id of order.slice(1)) {
        const d = scores[id].judges[i] - scores[best].judges[i];
        if (d > 0 || (d === 0 && cmp(id, best) < 0)) best = id;
      }
      return { judge: key, id: best };
    });
    const counts = {};
    for (const id of order) counts[id] = 0;
    for (const v of votes) counts[v.id] += 1;
    const ranked = order.slice().sort((a, b) => counts[b] - counts[a] || cmp(a, b));
    const tie = counts[ranked[0]] === counts[ranked[1]];
    F.vote = { order, scores, votes, counts, ranking: ranked.map((id, i) => ({ id, votes: counts[id], rank: i + 1 })), tie };
    F.winner = ranked[0];
    F.runnerUp = ranked[1] || null;
    F.third = ranked[2] || null;
    // ライバルの記録（優勝した組は次の年から出ない。準優勝は二つ名「前年の準優勝」）
    if (F.winner !== ME && K().rivalById(state, F.winner)) K().ownRival(state, F.winner).won = state.year;
    if (F.runnerUp && F.runnerUp !== ME && K().rivalById(state, F.runnerUp)) K().ownRival(state, F.runnerUp).runnerUp = state.year;
  }

  // 自分が出ない年の決勝と最終決戦（年末。乱数は組ごとの流れとくじだけ）。自分が出た年は、もう決まっている
  final.resolveAll = function (state) {
    const season = state.season;
    if (!season || !state.panel) return;
    K().resolveSemis(state);
    const F = ensureFinal(state);
    if (F.vote) return;
    drawLots(state);
    for (const id of F.order) if (!F.scores[id] && id !== ME) performGroup(state, id);
    F.shown = F.order.length;
    if (!F.ranking) rankFinal(state);
    runVote(state);
  };

  // =========================================================================
  // 好みの明かし（企画書7節・D-006 (2)・D-007）
  // =========================================================================

  function knownOf(j) {
    return j.revealed || j.bond >= C().judgePrefs.revealBond;
  }
  function reveal(state, events, keys) {
    const out = [];
    for (const key of keys) {
      const j = state.judges[judgeIndex(key)];
      const was = knownOf(j);
      j.revealed = true;
      if (was) continue;
      const display = R().judgeDisplay(key);
      const text = U().fill(C().text.prefsRevealed, { name: display });
      out.push({ judge: key, judgeDisplay: display, text });
      events.push({ type: 'prefsRevealed', judge: key, judgeDisplay: display, text });
    }
    return out;
  }

  // =========================================================================
  // 操作
  // =========================================================================

  // 決勝の顔ぶれへ（準決勝で9位以内・敗者復活戦で勝った舞台の next）。持ち味「場を読む」なら、ここで12人全員の好みが分かる（D-006 (2)）
  final.enterLineup = function (state, events) {
    K().ownSeason(state);
    ensureFinal(state);
    state.phase = 'lineup';
    state.stage = null;
    if (R().hasTrait(K().playerTraits(state), C().judgePrefs.revealTrait)) reveal(state, events, C().judges.map((j) => j.key));
    events.push({ type: 'lineupOpened', lineup: final.lineupView(state) });
  };

  // order：1本目のネタを決め、出番のくじを引き、自分より前の組が披露する
  final.order = function (state, action, events) {
    K().ownSeason(state);
    const F = state.season.final;
    F.neta = { first: action.first, second: otherNeta(action.first) };
    drawLots(state);
    state.phase = 'final';
    events.push({ type: 'finalDrawn', neta: { first: netaView(F.neta.first), second: netaView(F.neta.second) }, order: orderView(state, 0) });
    const at = F.order.indexOf(ME);
    for (let i = 0; i < at; i += 1) {
      performGroup(state, F.order[i]);
      F.shown = i + 1;
      events.push({ type: 'finalScored', entry: scoredView(state, F.order[i]), standings: standingsView(state), order: orderView(state, F.shown) });
    }
  };

  final.perform = function (state, events) {
    K().ownSeason(state);
    if (state.phase === 'final') performFinal(state, events);
    else performVote(state, events);
  };

  function performFinal(state, events) {
    const config = C();
    const t = config.text.finalText;
    const F = state.season.final;
    const tier = drawMine(state, F.neta.first);
    performGroup(state, ME, tier);
    const at = F.order.indexOf(ME);
    F.shown = at + 1;
    // 決勝で自分に付けた点の記録（judgeBook。7.2節）と、審査員の年に決勝に出たときの明かし（企画書7節）
    const mine = F.scores[ME];
    state.panel.forEach((key, i) => state.judges[judgeIndex(key)].finals.push({ year: state.year, score: mine.judges[i] }));
    const reveals = reveal(state, events, state.panel);
    events.push({ type: 'finalScored', entry: scoredView(state, ME), standings: standingsView(state), order: orderView(state, F.shown), perform: performView(tier), reveals });
    for (let i = at + 1; i < F.order.length; i += 1) {
      performGroup(state, F.order[i]);
      F.shown = i + 1;
      events.push({ type: 'finalScored', entry: scoredView(state, F.order[i]), standings: standingsView(state), order: orderView(state, F.shown) });
    }
    rankFinal(state);
    const me = F.ranking.find((x) => x.id === ME);
    const inTop = F.top.indexOf(ME) >= 0;
    state.contest.finalRank = me.rank;
    state.contest.place = inTop ? null : 'final';
    state.contest.log.push({
      round: config.stages.final.key,
      roundLabel: config.stages.final.label,
      score: me.total,
      resultLabel: inTop ? t.toVote : U().fill(t.out, { n: me.rank }),
      detail: U().fill(t.rank, { n: me.rank }),
    });
    events.push({ type: 'finalRanked', result: U().clone(resultView(state)) });
  }

  function performVote(state, events) {
    const config = C();
    const vt = config.text.voteText;
    const F = state.season.final;
    const tier = drawMine(state, F.neta.second);
    runVote(state, tier);
    const place = F.winner === ME ? 'won' : F.runnerUp === ME ? 'runnerUp' : 'third';
    state.contest.place = place;
    state.contest.log.push({
      round: config.stages.vote.key,
      roundLabel: config.stages.vote.label,
      score: F.vote.counts[ME],
      resultLabel: config.text.reach[place],
      detail: U().fill(vt.votes, { n: F.vote.counts[ME] }),
    });
    events.push({ type: 'votePerformed', perform: performView(tier), vote: final.voteView(state) });
    if (place === 'won') crown(state, events);
  }

  // 自分の優勝：次の年は売れっ子の年（D-020 (2)。大会には出る）。優勝の回数と連覇を数える（D-020 (1)）。持ち味（青）を1つ（Q-08 (2)）
  function crown(state, events) {
    const config = C();
    state.champion = true;
    if (state.winYear === null || state.winYear === undefined) state.winYear = state.year; // 初めて優勝した年
    const years = state.winYears || (state.winYears = []);
    state.streak = years.length && years[years.length - 1] === state.year - 1 ? (state.streak || 0) + 1 : 1;
    state.bestStreak = Math.max(state.bestStreak || 0, state.streak);
    years.push(state.year);
    state.wins = years.length;
    const rng = Dopa.rng.create(state.rng.contest);
    Dopa.career.gainOneOf(state, rng, events, config.traits.filter((t) => t.color === config.traitGain.winColor).map((t) => t.key));
    state.rng.contest = rng.save();
    events.push({ type: 'crowned', year: state.year, name: state.combo.name, text: U().fill(config.text.voteText.champion, { name: state.combo.name }), wins: state.wins, streak: state.streak });
  }

  // next（final・vote）。年末へ進むときは true（career が年末に入る）
  final.next = function (state, events) {
    K().ownSeason(state);
    const F = state.season.final;
    if (state.phase === 'final') {
      if (F.top.indexOf(ME) >= 0) {
        state.phase = 'vote';
        events.push({ type: 'voteOpened', vote: final.voteView(state) });
        return false;
      }
      runVote(state);
      return true;
    }
    return true;
  };

  final.actions = function (state) {
    if (state.phase === 'lineup') return C().neta.slice().reverse().map((n) => ({ type: 'order', first: n.key }));
    if (state.phase === 'final') return state.season.final.scores[ME] ? [{ type: 'next' }] : [{ type: 'perform' }];
    if (state.phase === 'vote') return state.season.final.vote ? [{ type: 'next' }] : [{ type: 'perform' }];
    return [];
  };

  final.actionLabel = function (state, a) {
    const t = C().text.actions;
    if (a.type === 'order') return a.first === C().neta[0].key ? t.orderSteady : t.orderGamble;
    if (a.type === 'perform') return state.phase === 'vote' ? t.performVote : t.performFinal;
    if (a.type === 'next') {
      if (state.phase === 'final' && state.season.final.top && state.season.final.top.indexOf(ME) >= 0) return t.toVote;
      return t.toYearEnd;
    }
    return t[a.type] || a.type;
  };

  // 続きから保存してよい区切り（決勝の顔ぶれ、決勝・最終決戦の披露の前）
  final.checkpoint = function (state) {
    if (state.phase === 'lineup') return true;
    if (state.phase === 'final') return !state.season.final.scores[ME];
    if (state.phase === 'vote') return !state.season.final.vote;
    return false;
  };

  // =========================================================================
  // view（乱数を引かない）
  // =========================================================================

  // 決勝の10組の二つ名（D-016 の追加 (b)）：10組の並び（finalists の順）で、同じ二つ名が config.final.nicknameSame 組を超えたら、
  // 超えた組には nicknamePriority の次に当てはまるもの（まだ nicknameSame 組に達していないもの）を付け、なければ二つ名なし。
  // 組の id → { key, label } か null。乱数を引かない
  function finalNicknames(state) {
    const F = state.season.final;
    const limit = C().final.nicknameSame;
    const out = {};
    const count = {};
    for (const id of F.finalists) {
      const r = id === ME ? null : K().rivalById(state, id);
      if (!r) continue;
      let pick = null;
      for (const h of Dopa.contest.nicknameHits(state, r)) {
        if ((count[h.key] || 0) < limit) {
          pick = h;
          break;
        }
      }
      if (pick) count[pick.key] = (count[pick.key] || 0) + 1;
      out[id] = pick;
    }
    return out;
  }

  // 組の見せ方（contest の組の形に、決勝の回数・敗者復活の印を足す）
  function entryOf(state, id) {
    const t = C().text;
    const v = K().entryView(state, id);
    const F = state.season.final;
    let finals = null;
    if (id === ME) finals = K().myFinals(state);
    else {
      const r = K().rivalById(state, id);
      if (r) finals = r.finals;
    }
    if (id === ME) v.name = state.combo.name;
    const nick = finalNicknames(state)[id];
    if (nick !== undefined) {
      v.nickname = nick ? nick.key : null;
      v.nicknameLabel = nick ? nick.label : null;
    }
    return Object.assign(v, {
      finals,
      finalsLabel: finals ? K().finalsLabel(finals) : null,
      sfRank: sfRankOf(state, id),
      revival: F.revival === id,
      meLabel: id === ME ? t.lineup.me : null,
    });
  }
  // 敗者復活の組をまだ明かさないか（自分ではなく、くじで呼ばれる前）
  function hiddenAt(state, id, shown) {
    const F = state.season.final;
    if (id !== F.revival || id === ME) return false;
    if (!F.order) return true;
    return F.order.indexOf(id) >= shown;
  }
  function hiddenEntry(state, id) {
    const t = C().text.lineup;
    return { id: null, me: false, filler: false, hidden: true, name: t.hiddenName, note: t.hiddenNote, style: null, styleLabel: null, yearN: null, yearLabel: null, nickname: null, nicknameLabel: null, finals: null, finalsLabel: null, sfRank: null, revival: true, meLabel: null };
  }
  function shownEntry(state, id, shown) {
    if (hiddenAt(state, id, shown)) return hiddenEntry(state, id);
    return Object.assign(entryOf(state, id), { hidden: false, note: null });
  }

  // 前評判の目安（出来・揺れ・出番を除いた7人の点の合計。乱数を引かない）
  function expectedTotal(state, id) {
    const g = groupOf(state, id);
    let sum = 0;
    for (const j of panelJudges(state)) sum += R().finalScore(g, j, { delta: 0, slot: null, u: 0.5 }).parts.raw;
    return sum;
  }

  function judgesView(state) {
    const book = Dopa.engine.judgeBook(state);
    return state.panel.map((k) => {
      const c = book.find((x) => x.key === k);
      return { key: k, name: c.name, title: c.title, display: c.display, bond: c.bond, prefsKnown: c.prefsKnown, likeStyle: c.likeStyle, dislikeStyle: c.dislikeStyle, likeAbility: c.likeAbility };
    });
  }

  final.lineupView = function (state) {
    if (state.phase !== 'lineup' || !state.season || !state.season.final) return null;
    const config = C();
    const t = config.text.lineup;
    const F = state.season.final;
    const visible = F.finalists.filter((id) => !hiddenAt(state, id, 0));
    const exp = {};
    for (const id of visible) exp[id] = expectedTotal(state, id);
    const sorted = visible.slice().sort((a, b) => exp[b] - exp[a] || sfRankOf(state, a) - sfRankOf(state, b));
    const markOf = {};
    let k = 0;
    for (const m of config.final.marks) for (let i = 0; i < m.count && k < sorted.length; i += 1, k += 1) markOf[sorted[k]] = m;
    const entries = sorted.map((id) => {
      const m = markOf[id] || null;
      return Object.assign(shownEntry(state, id, 0), { mark: m ? m.mark : t.noMark, markKey: m ? m.key : null, markLabel: m ? m.label : null });
    });
    for (const id of F.finalists) if (hiddenAt(state, id, 0)) entries.push(Object.assign(hiddenEntry(state, id), { mark: t.noMark, markKey: null, markLabel: null }));
    return {
      year: state.year,
      yearLabel: yearLabelOf(state.year),
      title: t.title,
      text: t.text,
      entries,
      judges: judgesView(state),
      neta: config.neta.map((n) => netaView(n.key)),
    };
  };

  function slotLabel(n) {
    return U().fill(C().text.finalText.slot, { n });
  }
  function performView(tier) {
    return { key: tier.key, label: tier.label, delta: tier.delta };
  }
  function scoresView(state, judges) {
    return state.panel.map((k, i) => ({ judge: k, judgeDisplay: R().judgeDisplay(k), score: judges[i] }));
  }

  // 出番の順の一覧（shown 組まで披露した時点）
  function orderView(state, shown) {
    const F = state.season.final;
    const st = standings(state, F.order.slice(0, shown));
    const rank = {};
    for (const x of st) rank[x.id] = x.rank;
    return F.order.map((id, i) => {
      const performed = i < shown;
      const sc = performed ? F.scores[id] : null;
      return Object.assign(shownEntry(state, id, shown), {
        slot: i + 1,
        slotLabel: slotLabel(i + 1),
        performed,
        perform: sc ? performView(tierOf(sc.tier)) : null,
        scores: sc ? scoresView(state, sc.judges) : null,
        total: sc ? sc.total : null,
        rank: performed ? rank[id] : null,
        inTop: performed ? rank[id] <= C().final.top : false,
      });
    });
  }

  function scoredView(state, id) {
    const F = state.season.final;
    const i = F.order.indexOf(id);
    const v = orderView(state, F.shown)[i];
    if (id === F.revival && id !== ME) v.revealedText = U().fill(C().text.finalText.revealed, { name: v.name });
    return v;
  }

  // 暫定の上位3組
  function standingsView(state) {
    const F = state.season.final;
    return standings(state, F.order.slice(0, F.shown))
      .slice(0, C().final.top)
      .map((x) => ({ id: x.id, me: x.id === ME, name: x.id === ME ? state.combo.name : shownEntry(state, x.id, F.shown).name, total: x.total, rank: x.rank, rankLabel: U().fill(C().text.finalText.provisional, { n: x.rank }) }));
  }

  function resultView(state) {
    const F = state.season.final;
    if (!F.ranking) return null;
    const t = C().text.finalText;
    const me = F.ranking.find((x) => x.id === ME);
    const toVote = !!me && F.top.indexOf(ME) >= 0;
    return {
      ranking: F.ranking.map((x) => Object.assign(entryOf(state, x.id), { total: x.total, rank: x.rank, rankLabel: U().fill(t.rank, { n: x.rank }), top: x.rank <= C().final.top })),
      top: F.top.slice(),
      meRank: me ? me.rank : null,
      meRankLabel: me ? U().fill(t.rank, { n: me.rank }) : null,
      toVote,
      resultLabel: me ? (toVote ? t.toVote : U().fill(t.out, { n: me.rank })) : null,
    };
  }

  function signedInt(n) {
    const v = Math.round(n);
    return (v > 0 ? '+' : v < 0 ? '−' : '±') + Math.abs(v);
  }
  // 自分の組の審査員ごとの縁と相性の内訳（D-016 (2)）。breakdown の parts から、上限 affinityMax で切ったあとに実際に効いた分。
  // 切った分は縁から引く（芸風の相性と破天荒の相性は合わせても上限に届かないので、切るのは縁だけで足りる）。
  // bond＋style＋chaos＝affinity（parts.affinity。点の式に入った値）。items は四捨五入して0でない項の見せ方
  function affinityView(parts) {
    const t = C().text.finalText;
    const cut = parts.style + parts.bond + parts.chaos - parts.affinity;
    const bond = parts.bond - cut;
    const items = [];
    if (Math.round(bond) !== 0) items.push({ key: 'bond', value: bond, label: U().fill(t.affinityBond, { n: signedInt(bond) }) });
    if (parts.style !== 0) items.push({ key: 'style', value: parts.style, label: U().fill(parts.style > 0 ? t.affinityLike : t.affinityDislike, { n: signedInt(parts.style) }) });
    if (Math.round(parts.chaos) !== 0) items.push({ key: 'chaos', value: parts.chaos, label: U().fill(t.affinityChaos, { n: signedInt(parts.chaos) }) });
    return { bond, style: parts.style, chaos: parts.chaos, total: parts.affinity, capped: cut > 0, items };
  }

  final.finalView = function (state) {
    if (state.phase !== 'final' || !state.season || !state.season.final || !state.season.final.order) return null;
    const config = C();
    const t = config.text.finalText;
    const F = state.season.final;
    const order = orderView(state, F.shown);
    const mine = order.find((x) => x.me);
    const top = config.final.top;
    const st = standingsView(state);
    let gapText = null;
    if (!mine.performed) {
      if (st.length >= top) gapText = U().fill(t.topNow, { top, n: st[top - 1].total });
    } else if (mine.inTop) gapText = U().fill(t.inTop, { top });
    else {
      const third = st[top - 1];
      gapText = U().fill(t.toTop, { top, n: third.total - mine.total });
    }
    // 自分の組の7人の点に、縁と相性の内訳を足す（D-016 (2)。相手の組には足さない）
    if (mine.scores) {
      const bd = final.breakdown(state, ME);
      mine.scores = mine.scores.map((s, i) => Object.assign({}, s, { affinity: affinityView(bd[i].parts) }));
    }
    return {
      year: state.year,
      yearLabel: yearLabelOf(state.year),
      neta: { first: netaView(F.neta.first), second: netaView(F.neta.second) },
      judges: state.panel.map((k) => ({ key: k, display: R().judgeDisplay(k) })),
      order,
      shown: F.shown,
      size: F.order.length,
      standings: st,
      me: {
        slot: mine.slot,
        slotLabel: mine.slotLabel,
        performed: mine.performed,
        perform: mine.perform,
        scores: mine.scores,
        total: mine.total,
        rank: mine.rank,
        inTop: mine.inTop,
        gapText,
      },
      result: F.ranking ? resultView(state) : null,
    };
  };

  final.voteView = function (state) {
    if (state.phase !== 'vote' || !state.season || !state.season.final || !state.season.final.top) return null;
    const config = C();
    const vt = config.text.voteText;
    const F = state.season.final;
    const V = F.vote;
    const order = V ? V.order : F.top.slice().reverse();
    const finalRank = {};
    for (const x of F.ranking) finalRank[x.id] = x.rank;
    const groups = order.map((id) => {
      const sc = V ? V.scores[id] : null;
      return Object.assign(entryOf(state, id), {
        finalTotal: F.scores[id].total,
        finalRank: finalRank[id],
        performed: !!V,
        perform: sc ? performView(tierOf(sc.tier)) : null,
        scores: sc ? scoresView(state, sc.judges) : null,
        total: sc ? sc.total : null,
        votes: V ? V.counts[id] : null,
        votesLabel: V ? U().fill(vt.votes, { n: V.counts[id] }) : null,
        place: V ? V.ranking.find((x) => x.id === id).rank : null,
      });
    });
    const nameOf = (id) => (id === ME ? state.combo.name : groups.find((g) => g.id === id).name);
    let me = null;
    if (V) {
      const rank = V.ranking.find((x) => x.id === ME).rank;
      const key = rank === 1 ? 'won' : rank === 2 ? 'runnerUp' : 'third';
      // winCount・winsText（D-020・画面の優勝の全面の演出）：優勝の回数（今年を含む）と「◯連覇」（連覇中は優先）／「◯回目の優勝」／「初優勝」。優勝していなければ winsText は null
      // votePerformed のイベントは crown（数を足す）の前に作るので、今年の優勝がまだ数に入っていなければ足して見せる
      const ys = state.winYears || [];
      const counted = ys.length > 0 && ys[ys.length - 1] === state.year;
      let wins = state.wins || 0;
      let streak = state.streak || 0;
      if (key === 'won' && !counted) {
        streak = ys.length && ys[ys.length - 1] === state.year - 1 ? streak + 1 : 1;
        wins += 1;
      }
      let winsText = null;
      if (key === 'won') winsText = streak >= 2 ? U().fill(vt.winStreak, { n: streak }) : wins >= 2 ? U().fill(vt.winNth, { n: wins }) : vt.winFirst;
      me = { place: key, placeLabel: vt[key], votes: V.counts[ME], votesLabel: U().fill(vt.votes, { n: V.counts[ME] }), winCount: wins, winsText };
    }
    return {
      year: state.year,
      yearLabel: yearLabelOf(state.year),
      title: vt.title,
      neta: netaView(F.neta.second),
      judges: state.panel.map((k) => ({ key: k, display: R().judgeDisplay(k) })),
      groups,
      performed: !!V,
      votes: V ? V.votes.map((v) => ({ judge: v.judge, judgeDisplay: R().judgeDisplay(v.judge), id: v.id, me: v.id === ME, name: nameOf(v.id) })) : null,
      winner: V ? { id: F.winner, me: F.winner === ME, name: nameOf(F.winner) } : null,
      tie: V ? V.tie : false,
      resultText: V ? U().fill(V.tie ? vt.tie : vt.champion, { name: nameOf(F.winner) }) : null,
      me,
    };
  };

  // 年末に見せる決勝の結果（自分が決勝に出た年だけ。ほかは null）
  final.yearEndFinal = function (state) {
    const F = state.season && state.season.final;
    if (!F || !F.ranking || !F.scores[ME]) return null;
    const t = C().text;
    const me = F.ranking.find((x) => x.id === ME);
    const place = state.contest.place || 'final';
    const nameOf = (id) => (id === ME ? state.combo.name : shownEntry(state, id, F.order.length).name);
    return {
      rank: me.rank,
      rankLabel: U().fill(t.finalText.rank, { n: me.rank }),
      total: me.total,
      place,
      placeLabel: t.reach[place],
      votes: F.vote && F.vote.counts[ME] !== undefined ? F.vote.counts[ME] : null,
      winner: F.winner ? { id: F.winner, me: F.winner === ME, name: nameOf(F.winner) } : null,
    };
  };

  // sim とテストが読む：決勝の点の内訳（今年の決勝で披露した組。式の項ごと。乱数を引かない）
  final.breakdown = function (state, id) {
    const F = state.season && state.season.final;
    if (!F || !F.scores[id]) return null;
    const g = groupOf(state, id);
    const slot = F.order.indexOf(id) + 1;
    const us = id === ME ? myWobble(state, 1) : drawsOf(state, id).u1;
    const tier = tierOf(F.scores[id].tier);
    return panelJudges(state).map((j, i) => Object.assign({ judge: j.key }, R().finalScore(g, j, { delta: tier.delta, slot, u: us[i] })));
  };
  final.expectedTotal = expectedTotal;
  // sim とテストが読む：決勝の10組の二つ名（同じ二つ名を nicknameSame 組までにしたあと。D-016 の追加 (b)）
  final.nicknames = function (state) {
    return state.season && state.season.final ? finalNicknames(state) : null;
  };

  final.ME = ME;
  Dopa.final = final;
})(typeof globalThis !== 'undefined' ? globalThis : this);
