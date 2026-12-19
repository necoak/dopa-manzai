'use strict';
// 状態と操作（docs/api.md 3節〜7節）。Dopa.engine。
// 純粋な関数：DOM、localStorage、Date.now()、Math.random() に触らない。
// apply は渡された state を書き換えず、新しい state とイベントを返す。
//
// 1大会の流れ（企画書2節）：
//   form（型を選んで結成 → next）
//   → practice（札3枚から1枚 pick）→ stage（perform → next）を、ラウンドごとにくり返す
//   → result（finish）
// ラウンド：1回戦 → 準々決勝 → 準決勝（落ちたら敗者復活戦。1大会に1回）→ 決勝 → 最終決戦
//
// 乱数を引く順（変えると見本と基準画像が全部変わる。docs/api.md 3節）：
//   create：審査員の好み（7人ぶん int）→ 明かす順（shuffle）
//   form  ：上の語 → 下の語 → 揺れ（ネタ・しゃべり・華）→ 相手の上の語（shuffle）→ 相手の下の語（shuffle）
//           → 相手9組の決勝の合計点 → 自分の出番 → 1回戦の札3枚
//   pick  ：伸ばす能力ごとに（役 → 伸び）
//   perform：予選＝出来の役／決勝＝出来の役 → 審査員7人の揺れ／最終決戦＝出来の役 → 審査員ごとに（自分の揺れ → 相手の揺れ2組）
//   next  ：次のラウンドに入るときに札3枚

(function (global) {
  const Dopa = (global.Dopa = global.Dopa || {});

  const engine = {};
  const STATE_VERSION = 1;

  function R() {
    return Dopa.rules;
  }

  function judgeInfo(state, index) {
    const config = Dopa.config;
    const base = config.judges.list[index];
    const j = state.judges[index];
    const ability = R().abilityOf(j.like);
    return {
      judge: index,
      key: base.key,
      title: base.title,
      like: j.like,
      likeLabel: ability.likeLabel,
    };
  }

  function comboNameOf(upperIndex, lowerIndex) {
    const N = Dopa.config.names;
    return N.upper[upperIndex] + N.lower[lowerIndex];
  }

  function unlockedList(list) {
    const out = [];
    for (const t of Dopa.config.comboTypes) {
      if (t.unlock === 'always' || (Array.isArray(list) && list.indexOf(t.key) >= 0)) out.push(t.key);
    }
    return out;
  }

  // options: { seed, mode, unlocked }
  //   unlocked：解放した型の key の配列（保存から。はじめから使える型はなくても入る）
  engine.create = function (options) {
    const opts = options || {};
    const config = Dopa.config;
    const seed = Dopa.rng.toSeed(opts.seed === undefined ? 1 : opts.seed);
    const rng = Dopa.rng.create(seed);
    const keys = config.abilityKeys;
    const judges = config.judges.list.map(() => ({ like: keys[rng.int(keys.length)], visible: false }));
    const revealOrder = rng.shuffle(config.judges.list.map((_, i) => i));
    for (let i = 0; i < config.judges.visibleAtStart && i < revealOrder.length; i += 1) judges[revealOrder[i]].visible = true;
    return {
      v: STATE_VERSION,
      seed,
      rng: rng.save(),
      mode: R().modeOf(opts.mode).key,
      unlocked: unlockedList(opts.unlocked),
      phase: 'form',
      combo: null,
      abilities: null,
      start: null,
      judges,
      revealOrder,
      revealed: Math.min(config.judges.visibleAtStart, revealOrder.length),
      rivals: [],
      order: null,
      round: null,
      hand: null,
      performed: false,
      next: null,
      revivalUsed: 0,
      roundsPlayed: 0,
      history: [],
      stage: null,
      final: null,
      finalists: null,
      vote: null,
      outcome: null,
      finished: false,
    };
  };

  engine.actions = function (state) {
    if (!state) return [];
    if (state.phase === 'form') {
      if (!state.combo) return state.unlocked.map((key) => ({ type: 'form', combo: key }));
      return [{ type: 'next' }];
    }
    if (state.phase === 'practice') return state.hand.map((_, i) => ({ type: 'pick', index: i }));
    if (state.phase === 'stage') return state.performed ? [{ type: 'next' }] : [{ type: 'perform' }];
    if (state.phase === 'result' && !state.finished) return [{ type: 'finish' }];
    return [];
  };

  function reject(state, reason) {
    return { state, events: [{ type: 'rejected', reason }] };
  }

  function sameAction(a, b) {
    if (a.type !== b.type) return false;
    if (a.type === 'form') return a.combo === b.combo;
    if (a.type === 'pick') return a.index === b.index;
    return true;
  }

  // ---------------------------------------------------------------------------
  // ラウンドに入る：札3枚を引いて practice へ
  // ---------------------------------------------------------------------------
  function enterRound(state, rng, key, events) {
    const config = Dopa.config;
    const round = R().roundOf(key);
    state.round = key;
    state.hand = [];
    for (let i = 0; i < config.cards.handSize; i += 1) state.hand.push(Dopa.slot.drawCard(rng).key);
    state.phase = 'practice';
    state.performed = false;
    state.next = null;
    state.stage = null;
    state.roundsPlayed += 1;
    if (key === 'revival') state.revivalUsed += 1;
    events.push({
      type: 'roundStarted',
      round: key,
      label: round.label,
      kind: round.kind,
      border: round.border,
      cards: state.hand.map((c) => cardInfo(c, state.abilities)),
    });
  }

  function cardInfo(key, abilities) {
    const card = Dopa.util.find(Dopa.config.cards.list, key);
    const targets = R().cardTargets(card, abilities);
    return {
      key: card.key,
      label: card.label,
      target: card.target,
      mult: card.mult,
      abilities: targets.map((t) => t.ability),
      abilityLabels: targets.map((t) => R().abilityOf(t.ability).label),
    };
  }

  function revealNext(state, events) {
    const J = Dopa.config.judges;
    for (let n = 0; n < J.revealPerPass && state.revealed < state.revealOrder.length; n += 1) {
      const index = state.revealOrder[state.revealed];
      state.revealed += 1;
      state.judges[index].visible = true;
      events.push(Object.assign({ type: 'judgeRevealed' }, judgeInfo(state, index)));
    }
  }

  function endTournament(state, info) {
    state.next = 'end';
    state.outcome = info;
  }

  function bestPrelim(state) {
    let best = null;
    for (const h of state.history) if (h.kind === 'prelim' && (best === null || h.score > best)) best = h.score;
    return best;
  }

  // ---------------------------------------------------------------------------
  // 舞台
  // ---------------------------------------------------------------------------
  function performPrelim(state, rng, round, mode, events) {
    const config = Dopa.config;
    const perf = Dopa.slot.draw(rng, config.performReel, mode);
    const base = R().prelimBase(state.abilities);
    const score = base + perf.delta;
    const passed = score >= round.border;
    const diff = score - round.border;
    const short = passed ? 0 : round.border - score;
    events.push({ type: 'performReel', tier: perf.key, label: perf.label, delta: perf.delta });
    let next = null;
    if (passed) next = round.onPass;
    else if (round.onMiss === 'revival' && state.revivalUsed < config.revival.perTournament) next = 'revival';
    const stage = { kind: 'prelim', round: round.key, perf: { tier: perf.key, label: perf.label, delta: perf.delta }, base, score, border: round.border, diff, passed, short, next: next || 'end' };
    state.stage = stage;
    state.history.push({ round: round.key, kind: 'prelim', score, border: round.border, passed, short });
    events.push(Object.assign({ type: 'prelimScored', label: round.label, nextLabel: next ? R().roundOf(next).label : null }, stage));
    if (passed) revealNext(state, events);
    if (next) state.next = next;
    else endTournament(state, { won: false, reached: round.key, place: null, short, scoreKind: 'prelim', score: bestPrelim(state) });
  }

  function performFinal(state, rng, round, mode, events) {
    const config = Dopa.config;
    const F = config.final;
    const perf = Dopa.slot.draw(rng, config.performReel, mode);
    events.push({ type: 'performReel', tier: perf.key, label: perf.label, delta: perf.delta });
    const scores = state.judges.map((j, i) => {
      const jitter = rng.between(F.jitter[0], F.jitter[1]);
      const score = R().judgeScore(state.abilities, j.like, perf.delta, jitter);
      return Object.assign(judgeInfo(state, i), { weighted: R().weightedBase(state.abilities, j.like), score });
    });
    let total = 0;
    for (const s of scores) total += s.score;
    // 決勝の舞台で全員が明かされる
    const newly = [];
    for (let i = 0; i < state.judges.length; i += 1) {
      if (!state.judges[i].visible) {
        state.judges[i].visible = true;
        newly.push(judgeInfo(state, i));
      }
    }
    state.revealed = state.revealOrder.length;
    if (newly.length) events.push({ type: 'judgesRevealed', judges: newly });
    events.push({ type: 'finalScores', scores, total, perf: { tier: perf.key, label: perf.label, delta: perf.delta } });

    const entries = state.rivals.map((r) => ({ name: r.name, total: r.total, order: r.order, me: false }));
    entries.push({ name: state.combo.name, total, order: state.order, me: true });
    const ranked = R().rankEntries(entries).map((e, i) => Object.assign({}, e, { rank: i + 1 }));
    const me = ranked.find((e) => e.me);
    const advanced = me.rank <= F.advance;
    const third = ranked[F.advance - 1];
    const cutLine = advanced ? ranked[F.advance] : third; // 落ちた組から見たときの3位
    const short = advanced ? 0 : third.total - total + (third.order < state.order ? 1 : 0);
    const before = R().rankEntries(entries.filter((e) => !e.me && e.order < state.order)).slice(0, F.advance);
    const upToMe = R().rankEntries(entries.filter((e) => e.order <= state.order)).slice(0, F.advance);
    const board = ranked.slice().sort((a, b) => a.order - b.order);
    state.final = { perf: { tier: perf.key, label: perf.label, delta: perf.delta }, scores, total, board, rank: me.rank, advanced, short };
    state.stage = { kind: 'final', round: round.key, total, rank: me.rank, advanced, short, next: advanced ? 'vote' : 'end' };
    state.history.push({ round: round.key, kind: 'final', score: total, border: null, passed: advanced, short });
    events.push({
      type: 'finalBoard',
      board,
      standings: ranked,
      provisionalBefore: before,
      provisionalWithMe: upToMe,
      top: ranked.slice(0, F.advance),
      rank: me.rank,
      total,
      advanced,
      short,
      cutTotal: cutLine ? cutLine.total : null,
    });
    if (advanced) {
      state.finalists = ranked.slice(0, config.vote.finalists).map((e) => ({ name: e.name, total: e.total, order: e.order, me: e.me }));
      state.next = 'vote';
    } else {
      endTournament(state, { won: false, reached: round.key, place: me.rank, short, scoreKind: 'final', score: total });
    }
  }

  function performVote(state, rng, round, mode, events) {
    const config = Dopa.config;
    const F = config.final;
    const perf = Dopa.slot.draw(rng, config.performReel, mode);
    events.push({ type: 'performReel', tier: perf.key, label: perf.label, delta: perf.delta });
    // 審査員ごとに：自分の揺れ → 並びの順に相手の揺れ
    const finalists = state.finalists;
    const V = config.vote;
    const votes = [];
    const counts = finalists.map(() => 0);
    for (let j = 0; j < state.judges.length; j += 1) {
      const like = state.judges[j].like;
      const mine = R().judgeScore(state.abilities, like, perf.delta, rng.between(F.jitter[0], F.jitter[1]));
      let best = -1;
      let bestScore = -Infinity;
      const scores = [];
      for (let f = 0; f < finalists.length; f += 1) {
        const e = finalists[f];
        const s = e.me ? mine : R().rivalVoteScore(e.total, rng.between(V.rivalJitter[0], V.rivalJitter[1]));
        scores.push(s);
        if (s > bestScore || (s === bestScore && e.total > finalists[best].total)) {
          best = f;
          bestScore = s;
        }
      }
      counts[best] += 1;
      votes.push(Object.assign(judgeInfo(state, j), { to: best, toName: finalists[best].name, toMe: !!finalists[best].me, scores }));
    }
    const order = finalists.map((_, i) => i).sort((a, b) => counts[b] - counts[a] || finalists[b].total - finalists[a].total || a - b);
    const meIndex = finalists.findIndex((f) => f.me);
    const place = order.indexOf(meIndex) + 1;
    const winner = order[0];
    const entries = finalists.map((f, i) => ({ name: f.name, me: f.me, finalTotal: f.total, votes: counts[i], place: order.indexOf(i) + 1 }));
    state.vote = { perf: { tier: perf.key, label: perf.label, delta: perf.delta }, votes, counts, entries, winner, place, myVotes: counts[meIndex] };
    state.stage = { kind: 'vote', round: round.key, place, myVotes: counts[meIndex], won: place === 1, next: 'end' };
    state.history.push({ round: round.key, kind: 'vote', score: counts[meIndex], border: null, passed: place === 1, short: 0 });
    events.push({ type: 'votes', votes, entries, counts, winner, winnerName: finalists[winner].name, place, won: place === 1, myVotes: counts[meIndex] });
    endTournament(state, { won: place === 1, reached: round.key, place, short: 0, scoreKind: 'final', score: state.final.total, votes: counts[meIndex] });
  }

  engine.apply = function (input, action) {
    const config = Dopa.config;
    if (!input || typeof input !== 'object') return reject(input, '状態がありません');
    if (!action || typeof action !== 'object') return reject(input, '操作がありません');
    const type = action.type;
    const allowed = engine.actions(input).some((a) => sameAction(a, action));
    if (!allowed) return reject(input, 'いまは出せない操作: ' + type);

    const state = Dopa.util.clone(input);
    const events = [];
    const rng = Dopa.rng.create(state.rng);
    const mode = R().modeOf(state.mode);

    if (type === 'form') {
      const t = R().comboTypeOf(action.combo);
      const N = config.names;
      const upper = rng.int(N.upper.length);
      const lower = rng.int(N.lower.length);
      const abilities = {};
      const jitter = {};
      for (const k of config.abilityKeys) {
        jitter[k] = rng.between(config.combo.startJitter[0], config.combo.startJitter[1]);
        abilities[k] = Dopa.util.clamp(t.start[k] + jitter[k], 0, config.combo.abilityCap);
      }
      state.combo = { type: t.key, label: t.label, upper, lower, name: comboNameOf(upper, lower) };
      state.abilities = abilities;
      state.start = Object.assign({}, abilities);
      // 相手9組：自分と同じ語を使わない（上の語・下の語の残り9つずつを混ぜて組にする）
      const uppers = rng.shuffle(N.upper.map((_, i) => i).filter((i) => i !== upper));
      const lowers = rng.shuffle(N.lower.map((_, i) => i).filter((i) => i !== lower));
      const F = config.final;
      const rivalCount = F.entries - 1;
      const totals = [];
      for (let i = 0; i < rivalCount; i += 1) totals.push(rng.between(F.rivalMean - F.rivalSpread, F.rivalMean + F.rivalSpread));
      state.order = rng.between(1, F.entries);
      state.rivals = [];
      let slot = 1;
      for (let i = 0; i < rivalCount; i += 1) {
        if (slot === state.order) slot += 1;
        state.rivals.push({ name: comboNameOf(uppers[i % uppers.length], lowers[i % lowers.length]), total: totals[i], order: slot });
        slot += 1;
      }
      events.push({
        type: 'formed',
        combo: t.key,
        comboLabel: t.label,
        name: state.combo.name,
        upper: N.upper[upper],
        lower: N.lower[lower],
        upperIndex: upper,
        lowerIndex: lower,
        jitter,
        abilities: Object.assign({}, abilities),
        order: state.order,
      });
      state.rng = rng.save();
      return { state, events };
    }

    if (type === 'next' && state.phase === 'form') {
      enterRound(state, rng, config.firstRound, events);
      state.rng = rng.save();
      return { state, events };
    }

    if (type === 'pick') {
      const card = Dopa.util.find(config.cards.list, state.hand[action.index]);
      const targets = R().cardTargets(card, state.abilities);
      events.push(Object.assign({ type: 'cardPicked', index: action.index }, cardInfo(card.key, state.abilities)));
      for (const t of targets) {
        const tier = Dopa.slot.draw(rng, config.growthReel, mode);
        const raw = Dopa.slot.drawGrowth(rng, tier);
        const before = state.abilities[t.ability];
        const after = Dopa.util.clamp(before + R().scaledGrowth(raw, t.mult), 0, config.combo.abilityCap);
        state.abilities[t.ability] = after;
        const rankBefore = Dopa.util.rankOf(before);
        const rankAfter = Dopa.util.rankOf(after);
        events.push({
          type: 'growthReel',
          ability: t.ability,
          abilityLabel: R().abilityOf(t.ability).label,
          tier: tier.key,
          tierLabel: tier.label,
          raw,
          mult: t.mult,
          growth: after - before,
          before,
          after,
          rankBefore,
          rankAfter,
          rankUp: rankAfter !== rankBefore,
        });
      }
      state.hand = null;
      state.phase = 'stage';
      state.performed = false;
      state.rng = rng.save();
      return { state, events };
    }

    if (type === 'perform') {
      const round = R().roundOf(state.round);
      if (round.kind === 'prelim') performPrelim(state, rng, round, mode, events);
      else if (round.kind === 'final') performFinal(state, rng, round, mode, events);
      else performVote(state, rng, round, mode, events);
      state.performed = true;
      state.rng = rng.save();
      return { state, events };
    }

    if (type === 'next' && state.phase === 'stage') {
      if (state.next === 'end') {
        state.phase = 'result';
        const result = resultOf(state);
        events.push(Object.assign({ type: 'tournamentOver' }, result));
        for (const u of result.unlocks) events.push(Object.assign({ type: 'typeUnlocked' }, u));
      } else {
        enterRound(state, rng, state.next, events);
      }
      state.rng = rng.save();
      return { state, events };
    }

    if (type === 'finish') {
      state.finished = true;
      events.push({ type: 'finished' });
      return { state, events };
    }
    return reject(input, '知らない操作: ' + type);
  };

  // ---------------------------------------------------------------------------
  // 結果（企画書2節5）
  // ---------------------------------------------------------------------------
  function fill(template, values) {
    return template.replace(/\{(\w+)\}/g, (m, k) => (values[k] === undefined || values[k] === null ? '' : String(values[k])));
  }

  function resultOf(state) {
    const config = Dopa.config;
    const T = config.text;
    const o = state.outcome;
    if (!o) return null;
    const round = R().roundOf(o.reached);
    const reachedFinal = state.history.some((h) => h.kind === 'final');
    const won = !!o.won;
    let reachedLabel;
    if (won) reachedLabel = T.reachedWin;
    else if (round.kind === 'vote') reachedLabel = round.label + ' ' + T.placeLabel[o.place - 1];
    else if (round.kind === 'final') reachedLabel = fill(T.finalRank, { rank: o.place });
    else reachedLabel = fill(T.reachedOut, { round: round.label });
    const unlocks = R()
      .unlocksFor(reachedFinal, won)
      .filter((k) => state.unlocked.indexOf(k) < 0)
      .map((k) => ({ combo: k, label: R().comboTypeOf(k).label }));
    const mode = R().modeOf(state.mode);
    const values = {
      tournament: config.tournament,
      title: config.title,
      version: config.version,
      name: state.combo.name,
      combo: state.combo.label,
      mode: mode.label,
      round: round.label,
      rank: o.place,
      place: o.place ? T.placeLabel[o.place - 1] : '',
      short: o.short,
      score: o.score,
      votes: o.votes,
    };
    let template;
    if (won) template = T.shareWin;
    else if (round.kind === 'vote') template = T.shareVoteLose;
    else if (round.kind === 'final') template = T.shareFinalLose;
    else template = T.sharePrelimLose;
    return {
      won,
      place: o.place,
      reached: o.reached,
      reachedLabel,
      roundLabel: round.label,
      reachedFinal,
      score: o.score,
      scoreKind: o.scoreKind,
      votes: o.votes === undefined ? null : o.votes,
      short: o.short,
      name: state.combo.name,
      combo: state.combo.type,
      comboLabel: state.combo.label,
      mode: mode.key,
      modeLabel: mode.label,
      unlocks,
      shareText: fill(template, values),
    };
  }
  engine.resultOf = resultOf;

  // ---------------------------------------------------------------------------
  // view（docs/api.md 7節）：画面が描くのに要るものを平らにして入れる
  // ---------------------------------------------------------------------------
  function likeSummary(state) {
    const config = Dopa.config;
    const { counts, hidden } = R().likeCounts(state.judges);
    const items = config.abilities.map((a) => ({ key: a.key, label: a.likeLabel, count: counts[a.key] }));
    const parts = items.filter((i) => i.count > 0).map((i) => i.label + ' ' + i.count + '人');
    if (hidden > 0) parts.push(config.judges.hiddenLabel + ' ' + hidden + '人');
    return { items, hidden, text: parts.join('／') };
  }

  const outlookMemo = { key: null, p: null };
  engine.outlook = function (state) {
    if (!state || !(state.phase === 'practice' || (state.phase === 'stage' && !state.performed))) return null;
    // 同じ局面なら前の答えを使う（決勝・最終決戦は数百回ためすので。答えは state だけで決まる）
    const key = JSON.stringify([state.seed, state.rng, state.mode, state.round, state.abilities, state.judges, state.finalists, state.order]);
    let p;
    if (outlookMemo.key === key) p = outlookMemo.p;
    else {
      p = R().chance(state);
      outlookMemo.key = key;
      outlookMemo.p = p;
    }
    if (p === null) return null;
    const lv = R().outlookLevel(p);
    return { key: lv.key, label: lv.label, p };
  };

  engine.view = function (state) {
    const config = Dopa.config;
    const mode = R().modeOf(state.mode);
    const round = state.round ? R().roundOf(state.round) : null;
    const v = {
      phase: state.phase,
      version: config.version,
      title: config.title,
      tournament: config.tournament,
      mode: mode.key,
      modeLabel: mode.label,
      formed: !!state.combo,
      comboTypes: config.comboTypes.map((t) => ({
        key: t.key,
        label: t.label,
        start: config.abilityKeys.map((k) => ({ key: k, label: R().abilityOf(k).label, value: t.start[k] })),
        unlocked: state.unlocked.indexOf(t.key) >= 0,
        unlockNote: t.unlockNote,
      })),
      combo: state.combo ? { type: state.combo.type, label: state.combo.label, name: state.combo.name, upper: config.names.upper[state.combo.upper], lower: config.names.lower[state.combo.lower] } : null,
      abilities: state.abilities
        ? config.abilities.map((a) => ({
            key: a.key,
            label: a.label,
            value: state.abilities[a.key],
            rank: Dopa.util.rankOf(state.abilities[a.key]),
            delta: state.abilities[a.key] - state.start[a.key],
          }))
        : [],
      base: state.abilities ? R().prelimBase(state.abilities) : null,
      round: round
        ? {
            key: round.key,
            label: round.label,
            kind: round.kind,
            border: round.border,
            number: state.roundsPlayed,
          }
        : null,
      order: state.order,
      cards: state.phase === 'practice' && state.hand ? state.hand.map((c, i) => Object.assign({ index: i }, cardInfo(c, state.abilities))) : null,
      judges: state.judges.map((j, i) => {
        const base = config.judges.list[i];
        return j.visible
          ? { judge: i, key: base.key, title: base.title, visible: true, like: j.like, likeLabel: R().abilityOf(j.like).likeLabel }
          : { judge: i, key: base.key, title: base.title, visible: false, like: null, likeLabel: config.judges.hiddenLabel };
      }),
      likes: likeSummary(state),
      outlook: null,
      performed: state.phase === 'stage' ? state.performed : false,
      stage: state.phase === 'stage' && state.performed ? Dopa.util.clone(state.stage) : null,
      final: null,
      vote: null,
      history: state.history.map((h) => Object.assign({ label: R().roundOf(h.round).label }, h)),
      result: state.phase === 'result' ? resultOf(state) : null,
      finished: !!state.finished,
    };
    const o = engine.outlook(state);
    if (o) v.outlook = { key: o.key, label: o.label, round: round.label };
    // 決勝：自分の番の前は、自分より先の組だけが出た（暫定）。自分の番のあとは全組
    if (round && round.kind === 'final' && (state.phase === 'stage' || state.phase === 'practice')) {
      if (state.final) {
        v.final = {
          order: state.order,
          board: state.final.board.map((e) => Object.assign({ performed: true }, e)),
          top: state.final.board.slice().sort((a, b) => a.rank - b.rank).slice(0, config.final.advance),
          scores: state.final.scores,
          total: state.final.total,
          rank: state.final.rank,
          advanced: state.final.advanced,
          short: state.final.short,
          perf: state.final.perf,
          advance: config.final.advance,
          entries: config.final.entries,
        };
      } else {
        const done = state.rivals.filter((r) => r.order < state.order);
        const board = [];
        for (const r of state.rivals) board.push({ name: r.name, order: r.order, me: false, performed: r.order < state.order, total: r.order < state.order ? r.total : null, rank: null });
        board.push({ name: state.combo.name, order: state.order, me: true, performed: false, total: null, rank: null });
        board.sort((a, b) => a.order - b.order);
        v.final = {
          order: state.order,
          board,
          top: R()
            .rankEntries(done.map((r) => ({ name: r.name, total: r.total, order: r.order, me: false })))
            .slice(0, config.final.advance)
            .map((e, i) => Object.assign({ rank: i + 1 }, e)),
          scores: null,
          total: null,
          rank: null,
          advanced: null,
          short: null,
          perf: null,
          advance: config.final.advance,
          entries: config.final.entries,
        };
      }
    }
    if (round && round.kind === 'vote' && state.finalists && (state.phase === 'stage' || state.phase === 'practice')) {
      v.vote = state.vote
        ? Dopa.util.clone(state.vote)
        : { perf: null, votes: null, counts: null, winner: null, place: null, myVotes: null, entries: state.finalists.map((f) => ({ name: f.name, me: f.me, finalTotal: f.total, votes: null, place: null })) };
    }
    return v;
  };

  Dopa.engine = engine;
})(typeof globalThis !== 'undefined' ? globalThis : this);
