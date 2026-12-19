'use strict';
// 見本（preset）を作る小道具。Dopa.presets（docs/api.md 9.6節）。
// 画面の見本（企画書9節「画面一覧」）に使う局面を、シードと操作の並びで作る。
// ふつうのエンジンの操作だけで作るので、作った state はそのまま apply・view に渡せる。
//
// 条件に合う局面は、config.presets.seedFrom から順にシードをためして最初に見つかったものを使う
// （乱数の結果に合わせて探すので、config の値を動かしても見本が作れなくなりにくい。毎回同じものが返る）。
// 札は sim の「かしこい」の選び方で選ぶ。

(function (global) {
  const Dopa = (global.Dopa = global.Dopa || {});

  const presets = {};

  // 1大会を、stop(state, events) が true を返すところまで進める。最後まで行って止まらなければ null
  function playUntil(seed, opts, stop) {
    const combo = opts.combo || Dopa.config.comboTypes[0].key;
    let state = Dopa.engine.create({ seed, mode: opts.mode || 'normal', unlocked: opts.unlocked || [combo] });
    let events = [];
    if (stop(state, events)) return { state, events };
    for (let guard = 0; guard < 100; guard += 1) {
      const acts = Dopa.engine.actions(state);
      if (!acts.length) return null;
      let action;
      if (state.phase === 'form') action = state.combo ? { type: 'next' } : { type: 'form', combo };
      else if (state.phase === 'practice') action = { type: 'pick', index: Dopa.sim.choose(state, 'smart') };
      else action = acts[0];
      const r = Dopa.engine.apply(state, action);
      state = r.state;
      events = r.events;
      if (stop(state, events)) return { state, events };
      if (state.phase === 'result' && state.finished) return null;
    }
    return null;
  }

  function search(opts, stop) {
    const P = Dopa.config.presets;
    for (let i = 0; i < P.tries; i += 1) {
      const found = playUntil(P.seedFrom + i, opts, stop);
      if (found) return Object.assign({ seed: P.seedFrom + i }, found);
    }
    return null;
  }

  const atStage = (key, cond) => (s) => s.phase === 'stage' && s.performed && s.round === key && cond(s);

  // 名鑑の見本：シードを順に1大会ずつ遊び、save.add で積む
  function sampleProfile(count) {
    const P = Dopa.config.presets;
    let profile = Dopa.save.empty();
    let wins = 0;
    for (let i = 0; i < P.tries && (profile.records.length < count || wins === 0); i += 1) {
      const mode = i % 2 === 0 ? 'easy' : 'normal';
      const combo = profile.unlocked[i % profile.unlocked.length];
      const done = playUntil(P.seedFrom + i, { mode, unlocked: profile.unlocked, combo }, (s) => s.phase === 'result');
      if (!done) continue;
      const r = Dopa.save.add(profile, done.state);
      profile = r.profile;
      if (r.record && r.record.won) wins += 1;
    }
    return profile;
  }

  // 見本の一覧（企画書9節）。screen → preset → 作り方
  const table = {
    form: {
      first: () => ({ state: Dopa.engine.create({ seed: Dopa.config.presets.seedFrom, mode: 'normal', unlocked: [] }), events: [] }),
      all: () => ({ state: Dopa.engine.create({ seed: Dopa.config.presets.seedFrom, mode: 'normal', unlocked: Dopa.config.comboTypes.map((t) => t.key) }), events: [] }),
    },
    practice: {
      r1: () => search({}, (s) => s.phase === 'practice' && s.round === 'r1'),
      final: () => search({}, (s) => s.phase === 'practice' && s.round === 'final'),
    },
    stage: {
      pass: () => search({}, atStage('r1', (s) => s.stage.passed)),
      miss: () => search({}, (s) => s.phase === 'stage' && s.performed && (s.round === 'r1' || s.round === 'qf') && !s.stage.passed && s.stage.short === Dopa.config.presets.missShort),
      revival: () => search({}, atStage('revival', (s) => s.stage.passed)),
      final: () => search({}, atStage('final', (s) => s.stage.advanced)),
      vote: () => search({}, atStage('vote', (s) => s.stage.won)),
    },
    result: {
      win: () => search({}, (s) => s.phase === 'result' && s.outcome.won),
      lose: () => search({}, (s) => s.phase === 'result' && s.outcome.reached === 'revival'),
    },
    book: {
      empty: () => ({ state: null, events: [], profile: Dopa.save.empty() }),
      some: () => ({ state: null, events: [], profile: sampleProfile(Dopa.config.presets.bookRecords) }),
    },
  };

  // 見本の名前の一覧：[{ screen, preset }]
  presets.list = function () {
    const out = [];
    for (const screen of Object.keys(table)) for (const preset of Object.keys(table[screen])) out.push({ screen, preset });
    return out;
  };

  // 見本を作る。返す：{ seed, state, events, view, profile } か、知らない見本なら null
  //   state：その局面の state（book は null）。events：その局面に入った操作のイベント（演出の見本に使う）
  //   view：Dopa.engine.view(state)。profile：名鑑の見本（book と form 以外は Dopa.save.empty()）
  const cache = {};
  presets.make = function (screen, preset) {
    const key = screen + '/' + preset;
    if (!table[screen] || !table[screen][preset]) return null;
    if (!cache[key]) {
      const found = table[screen][preset]();
      if (!found) return null;
      const profile = found.profile || Dopa.save.empty();
      if (screen === 'form' && preset === 'all') profile.unlocked = Dopa.config.comboTypes.map((t) => t.key);
      cache[key] = JSON.stringify({
        seed: found.seed === undefined ? Dopa.config.presets.seedFrom : found.seed,
        state: found.state,
        events: found.events || [],
        view: found.state ? Dopa.engine.view(found.state) : null,
        profile,
      });
    }
    return JSON.parse(cache[key]);
  };

  Dopa.presets = presets;
})(typeof globalThis !== 'undefined' ? globalThis : this);
