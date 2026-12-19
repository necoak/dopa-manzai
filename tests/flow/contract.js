'use strict';
// flow のテストが、エンジンの出すイベントと view の「名前」に求めるものを集めた所（持ち主：qa）。
//
// tests/flow/ のテストは、企画書（docs/game-design.md）から期待値を書き、実装（src/engine/）の中身は見ない。
// 名前（イベントの type や項目）だけは docs/api.md の3〜8節に合わせる。api.md が変わったら、ここだけを直す
// （テストの本文は、企画書の数字と言葉で書いてある）。名前が見つからないときは need() が、何が見つからないかを書いて落ちる。
//
// 1大会の流れ（api.md 4・5節）：
//   create → form（型を選ぶ）→ form（formed。next）→ practice（pick）→ stage（perform）→ stage（performed。next）→ … → result（finish）
//   actions(state) が空 = 大会が終わった
const need = (value, what) => {
  if (value === undefined || value === null) throw new Error(`api.md の名前が見つからない：${what}（tests/flow/contract.js を docs/api.md に合わせて直す）`);
  return value;
};

const T = {
  formed: 'formed',
  cardPicked: 'cardPicked',
  grow: 'growthReel',
  perform: 'performReel',
  prelim: 'prelimScored',
  finalScores: 'finalScores',
  finalBoard: 'finalBoard',
  votes: 'votes',
  over: 'tournamentOver',
  unlocked: 'typeUnlocked',
  rejected: 'rejected',
};

// 小さな決まった乱数（エンジンの乱数には頼らない。操作の選び方を、エンジンと独立にするため）
function makeRandom(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// 1大会を、出せる操作からでたらめに選んで最後まで遊ぶ。
//   options.unlocked：create に渡す解放済みの型。options.combo：form で選ぶ型の key（なければ出せるものからでたらめ）
//   options.pickCard：札の選び方 (view, rand) -> 添字（なければでたらめ）
// 戻り：{ seed, mode, steps, ended, events, steps_（操作ごとの { action, before, after, events }）, views, state }
function playTournament(Dopa, { seed, mode, unlocked, combo, pickCard, maxSteps = 400 } = {}) {
  const rand = makeRandom(seed * 7919 + 13);
  let state = Dopa.engine.create({ seed, mode, unlocked });
  const views = [Dopa.engine.view(state)];
  const events = [];
  const log = [];
  let ended = false;
  for (;;) {
    const actions = Dopa.engine.actions(state);
    if (!actions.length) {
      ended = true;
      break;
    }
    if (log.length >= maxSteps) break;
    let action;
    if (combo && actions.some((a) => a.type === 'form')) action = need(actions.find((a) => a.type === 'form' && a.combo === combo), `form の操作（型 ${combo}）`);
    else if (pickCard && actions.some((a) => a.type === 'pick')) action = actions.find((a) => a.type === 'pick' && a.index === pickCard(views[views.length - 1], rand));
    else action = actions[Math.floor(rand() * actions.length)];
    const before = JSON.stringify(state);
    const r = Dopa.engine.apply(state, action);
    if (JSON.stringify(state) !== before) throw new Error(`apply が渡された state を書き換えた（seed ${seed}、${log.length} 手め）`);
    const beforeView = views[views.length - 1];
    state = r.state;
    const afterView = Dopa.engine.view(state);
    views.push(afterView);
    for (const e of r.events) events.push(e);
    log.push({ action, before: beforeView, after: afterView, events: Array.from(r.events) });
  }
  return { seed, mode, steps: log.length, ended, events, log, views, state };
}

// ---------------------------------------------------------------------------
// 1手（log の1つ）から、テストが読む形に取り出す
// ---------------------------------------------------------------------------
const one = (step, type) => {
  const found = step.events.filter((e) => e.type === type);
  return found.length ? found[0] : null;
};

// 札を選んだ手：{ card: { label, mult, abilities }, grows: [{ ability, raw, mult, growth, before, after }], before, after }
function pickedSteps(run) {
  const out = [];
  for (const step of run.log) {
    const p = one(step, T.cardPicked);
    if (!p) continue;
    out.push({
      before: step.before,
      after: step.after,
      card: { label: need(p.label, 'cardPicked.label'), mult: need(p.mult, 'cardPicked.mult'), abilities: Array.from(need(p.abilities, 'cardPicked.abilities')) },
      grows: step.events.filter((e) => e.type === T.grow).map((e) => ({
        ability: need(e.ability, 'growthReel.ability'),
        raw: need(e.raw, 'growthReel.raw'),
        mult: need(e.mult, 'growthReel.mult'),
        growth: need(e.growth, 'growthReel.growth'),
        before: need(e.before, 'growthReel.before'),
        after: need(e.after, 'growthReel.after'),
      })),
    });
  }
  return out;
}

// 舞台の披露の手：出来のリール（performReel.delta）は、予選・決勝・最終決戦のどれも1本
function performSteps(run) {
  return run.log.filter((s) => s.action.type === 'perform').map((s) => {
    const reels = s.events.filter((e) => e.type === T.perform);
    return { step: s, reels: reels.map((e) => ({ delta: need(e.delta, 'performReel.delta') })), before: s.before, after: s.after };
  });
}

// 予選の1ラウンド：{ border, score, base, delta, passed, next, before, after }
function prelimRounds(run) {
  const out = [];
  for (const s of performSteps(run)) {
    const e = one(s.step, T.prelim);
    if (!e) continue;
    out.push({
      border: need(e.border, 'prelimScored.border'),
      score: need(e.score, 'prelimScored.score'),
      base: need(e.base, 'prelimScored.base'),
      passed: need(e.passed, 'prelimScored.passed'),
      next: need(e.next, 'prelimScored.next'),
      delta: s.reels[0].delta,
      reelCount: s.reels.length,
      before: s.before,
      after: s.after,
    });
  }
  return out;
}

// 決勝：{ scores: [{ like, weighted, score, title }]（7人）, total, order, others: [{ name, total, order }], me, rank, advanced, top, provisionalBefore, delta, reelCount, before, after }
function finalsOf(run) {
  const out = [];
  for (const s of performSteps(run)) {
    const sc = one(s.step, T.finalScores);
    if (!sc) continue;
    const bd = need(one(s.step, T.finalBoard), 'finalBoard');
    const board = Array.from(need(bd.board, 'finalBoard.board'));
    const me = need(board.find((b) => b.me), 'finalBoard.board の me');
    out.push({
      scores: Array.from(need(sc.scores, 'finalScores.scores'), (x) => ({ like: x.like, weighted: need(x.weighted, 'scores[].weighted'), score: need(x.score, 'scores[].score'), title: x.title })),
      total: need(sc.total, 'finalScores.total'),
      order: need(me.order, 'board[me].order'),
      board,
      others: board.filter((b) => !b.me).map((b) => ({ name: b.name, total: need(b.total, 'board[].total'), order: b.order })),
      myName: me.name,
      rank: need(bd.rank, 'finalBoard.rank'),
      advanced: need(bd.advanced, 'finalBoard.advanced'),
      top: Array.from(need(bd.top, 'finalBoard.top')),
      provisionalBefore: Array.from(need(bd.provisionalBefore, 'finalBoard.provisionalBefore')),
      delta: s.reels[0].delta,
      reelCount: s.reels.length,
      before: s.before,
      after: s.after,
    });
  }
  return out;
}

// 最終決戦：{ votes: [{ to, toMe, scores: [3] }]（7票）, entries: [{ name, me, finalTotal, votes }], counts, winner, won, place, delta, reelCount, before, after }
function showdownsOf(run) {
  const out = [];
  for (const s of performSteps(run)) {
    const v = one(s.step, T.votes);
    if (!v) continue;
    out.push({
      votes: Array.from(need(v.votes, 'votes.votes'), (x) => ({ to: need(x.to, 'votes[].to'), toMe: need(x.toMe, 'votes[].toMe'), scores: Array.from(need(x.scores, 'votes[].scores')) })),
      entries: Array.from(need(v.entries, 'votes.entries'), (x) => ({ name: x.name, me: x.me, finalTotal: need(x.finalTotal, 'entries[].finalTotal'), votes: x.votes })),
      counts: Array.from(need(v.counts, 'votes.counts')),
      winner: need(v.winner, 'votes.winner'),
      won: need(v.won, 'votes.won'),
      place: need(v.place, 'votes.place'),
      delta: s.reels[0].delta,
      reelCount: s.reels.length,
      before: s.before,
      after: s.after,
    });
  }
  return out;
}

const overOf = (run) => run.events.filter((e) => e.type === T.over);

module.exports = { need, T, makeRandom, playTournament, pickedSteps, performSteps, prelimRounds, finalsOf, showdownsOf, overOf };
