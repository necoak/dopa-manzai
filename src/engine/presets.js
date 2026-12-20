'use strict';
// 見本の局面（docs/api.md 9.6節）。Dopa.presets。画面のゲート（tools/shot.mjs・e2e）と画面の見本が使う。
// ふつうの操作（シード＋操作の並び。方針と分かれ道は Dopa.sim.choose の遊び方で選ぶ）で作り、条件に合う局面を、
// 決まったシード（from）から順にためして最初に見つけたものを返す。乱数を固定しているので、何度呼んでも同じ。
// from は、1 から順にためして最初に見つかったシード（T-415 で調べて置いた。数を変えると見本と基準画像が変わる）。
// 規則や数値が変わって from で見つからなくなっても、そこから count 個のシードを順にためす（遅くなるが、同じ考えで見つかる）。
// 局面は、その画面の見せ場が出るところにする（決勝の採点の途中、最終決戦の票が割れる、など。T-415）。

(function (global) {
  const Dopa = (global.Dopa = global.Dopa || {});

  const presets = {};

  function U() {
    return Dopa.util;
  }
  function E() {
    return Dopa.engine;
  }

  const STEP_LIMIT = 3000; // 1プレイの操作の上限（10年で約200）
  const SEARCH = 400; // from から順にためすシードの数

  // 1プレイを進め、stop(state, events, prev) が true になった局面を返す（ならなければ null）。
  // opts：mode、strategy（'smart' 既定）、override(state, acts) → 操作か null（遊び方より先に見る）、rolls（結成ガチャを引く回数）
  function play(seed, opts, stop) {
    const o = opts || {};
    let x = (seed * 2654435761) >>> 0 || 1;
    const pick = (n) => {
      x = (Math.imul(x, 1103515245) + 12345) >>> 0;
      return (x >>> 8) % n;
    };
    let state = E().create({ seed, mode: o.mode || 'normal' });
    let r = null;
    for (let i = 0; i < (o.rolls || 1); i += 1) {
      r = E().apply(state, { type: 'roll' });
      state = r.state;
    }
    let prev = state;
    r = E().apply(state, { type: 'commit' });
    state = r.state;
    if (stop(state, r.events, prev)) return { seed, state, events: r.events };
    for (let i = 0; i < STEP_LIMIT; i += 1) {
      const acts = E().actions(state);
      if (!acts.length) return null;
      const a = (o.override && o.override(state, acts)) || Dopa.sim.choose(state, o.strategy || 'smart', pick);
      prev = state;
      r = E().apply(state, a);
      state = r.state;
      if (r.events.length && r.events[0].type === 'rejected') return null;
      if (stop(state, r.events, prev)) return { seed, state, events: r.events };
    }
    return null;
  }

  function search(from, opts, stop) {
    for (let seed = from; seed < from + SEARCH; seed += 1) {
      const found = play(seed, opts, stop);
      if (found) return found;
    }
    return null;
  }

  function view(s) {
    return E().view(s);
  }

  // 年末に解散する（year 年目以降の最初の年末で。cond があればそれも満たすとき）
  function disbandAt(year, cond) {
    return (s, acts) => (s.phase === 'yearEnd' && s.year >= year && (!cond || cond(s)) ? acts.find((a) => a.type === 'disband') || null : null);
  }

  // =========================================================================
  // 見本の名鑑（book・title:returning）。決まったプレイを順に profile に足し、0.1 の見本の保存を引き継ぐ
  // =========================================================================

  // 0.1 の保存の見本（dopamanzai.v1 の形。名前は架空の語の組み合わせ）
  function sampleV1() {
    const n = Dopa.config.names;
    const name = (i, j) => n.upper[i] + n.lower[j];
    const records = [
      { name: name(3, 5), comboLabel: 'しゃべくり', modeLabel: '通常', reached: 'final', reachedLabel: '決勝 4位', won: false, score: 612, scoreKind: 'final' },
      { name: name(11, 2), comboLabel: 'コント漫才', modeLabel: '通常', reached: 'vote', reachedLabel: '優勝', won: true, score: 655, scoreKind: 'final' },
      { name: name(20, 14), comboLabel: 'しゃべくり', modeLabel: '接待', reached: 'sf', reachedLabel: '準決勝で敗退', won: false, score: 47, scoreKind: 'prelim' },
    ].map((r, i) => Object.assign({ no: 3 - i, id: 'v1-' + i, combo: 'shabekuri', place: null }, r));
    return JSON.stringify({ format: 1, profile: { records, played: 3, wins: 1, finals: 2, best: 655, bestPrelim: 52, unlocked: ['shabekuri', 'konto'] } });
  }

  // 名鑑に足すプレイ（古い順）。どれも終わり（result）まで進める
  const SAMPLE_PLAYS = [
    { from: 1, opts: { override: disbandAt(2) } },
    { from: 2, opts: { strategy: 'aggressive' } },
    { from: 3, opts: {} },
    { from: 4, opts: { override: disbandAt(5) } },
    { from: 5, opts: { strategy: 'aggressive' } },
    { from: 6, opts: { override: disbandAt(4) } },
    { from: 7, opts: {} },
    { key: 'win' }, // 優勝して10年を終えたプレイ（result:win と同じ）
    { from: 9, opts: { override: disbandAt(7) } },
  ];

  let sampleCache = null;
  function sampleProfile() {
    if (sampleCache) return U().clone(sampleCache);
    let profile = Dopa.save.load(null, sampleV1()).profile;
    for (const sp of SAMPLE_PLAYS) {
      const found = sp.key === 'win' ? build('result', 'win') : search(sp.from, sp.opts, (s) => s.phase === 'result');
      if (found) profile = Dopa.save.add(profile, found.state).profile;
    }
    sampleCache = profile;
    return U().clone(profile);
  }

  // =========================================================================
  // 42の局面（docs/api.md 9.6節の表の順＝この並び）
  // =========================================================================

  const isPhase = (p) => (s) => s.phase === p;

  const TABLE = [
    // ---- title・book（state なし） ----
    { screen: 'title', preset: null, make: () => ({ seed: null, state: null, events: [], profile: Dopa.save.empty(), run: null }) },
    {
      screen: 'title',
      preset: 'returning',
      // 続きから：6年目の分かれ道（年表の途中）で止めた run。名鑑と図鑑は見本の名鑑
      make: () => {
        const f = search(1, {}, (s) => s.phase === 'fork' && s.year === 6);
        return f && { seed: f.seed, state: null, events: [], profile: sampleProfile(), run: Dopa.save.suspend(f.state) };
      },
    },
    // 公開先の見分けの上書き（G-10・T-501。docs/api.md 9節「公開先の見分け」）。局面は title（なし）と同じで、ui.site だけが違う
    { screen: 'title', preset: 'series-link', make: () => ({ seed: null, state: null, events: [], profile: Dopa.save.empty(), run: null, ui: { site: 'series' } }) },
    { screen: 'title', preset: 'moved', make: () => ({ seed: null, state: null, events: [], profile: Dopa.save.empty(), run: null, ui: { site: 'moved' } }) },
    { screen: 'book', preset: null, make: () => ({ seed: null, state: null, events: [], profile: Dopa.save.empty() }) },
    { screen: 'book', preset: 'some', make: () => ({ seed: null, state: null, events: [], profile: sampleProfile() }) },
    { screen: 'book', preset: 'endings', make: () => ({ seed: null, state: null, events: [], profile: sampleProfile(), ui: { tab: 'endings' } }) },
    {
      screen: 'book',
      preset: 'history',
      // これまでの年表：見本の名鑑のうち、10年を終えた組（いちばん新しいもの）を開く
      make: () => {
        const profile = sampleProfile();
        const at = profile.records.findIndex((r) => r.reason === 'full');
        return at < 0 ? null : { seed: null, state: null, events: [], profile, ui: { tab: 'history', record: at } };
      },
    },
    // ---- gacha ----
    { screen: 'gacha', preset: null, from: 1, stop: isPhase('gacha'), gacha: true },
    {
      screen: 'gacha',
      preset: 'rich',
      // 文字がいちばん多い引き：2人とも持ち味2個で、金を含む（引き直しを続けて、最初に出たもの）
      make: () => {
        for (let seed = 1; seed < 1 + SEARCH; seed += 1) {
          let s = E().create({ seed });
          for (let i = 0; i < 200; i += 1) {
            const r = E().apply(s, { type: 'roll' });
            s = r.state;
            const ms = s.combo.members;
            const traits = Dopa.rules.comboTraits(s.combo);
            if (ms[0].traits.length === 2 && ms[1].traits.length === 2 && traits.some((k) => Dopa.rules.traitOf(k).color === 'gold')) return { seed, state: s, events: r.events };
          }
        }
        return null;
      },
    },
    // ---- judges ----
    {
      screen: 'judges',
      preset: null,
      from: 1,
      // プレイ中の3年目の年末：今年の審査員の印（発表のあと）、縁のある人、好みが見えた人が混ざる。
      // 好みが見えた人を作るため、1〜3年目は先輩と飲み歩く（会に顔を出す審査員は名簿のいちばん上の人）
      opts: { override: (s, acts) => (s.phase === 'year' && s.year <= 3 ? acts.find((a) => a.key === 'drink' && a.judge === Dopa.config.judges[0].key) : null) },
      stop: (s) => s.phase === 'yearEnd' && s.year === 3 && !!s.panel && s.judges.some((j) => j.bond >= Dopa.config.judgePrefs.revealBond) && s.judges.some((j) => j.bond === 0),
    },
    {
      screen: 'judges',
      preset: 'popup',
      from: 1,
      // 補足ウィンドウ：縁30以上で好みが見えている人で、決勝で付けた点の記録がある人を開く
      stop: (s) => s.phase === 'yearEnd' && s.judges.some((j) => j.bond >= Dopa.config.judgePrefs.revealBond && j.finals.length > 0),
      ui: (s) => ({ popup: s.judges.filter((j) => j.bond >= Dopa.config.judgePrefs.revealBond && j.finals.length > 0).sort((a, b) => b.bond - a.bond)[0].key }),
    },
    // ---- year ----
    { screen: 'year', preset: null, from: 1, stop: (s) => s.phase === 'year' && s.year === 2 },
    { screen: 'year', preset: 'drink', from: 1, stop: (s) => s.phase === 'year' && s.year === 2, ui: () => ({ policy: 'drink' }) },
    {
      screen: 'year',
      preset: 'danger',
      from: 1,
      opts: { strategy: 'aggressive' },
      stop: (s) => s.phase === 'year' && Dopa.rules.dangerNear(s.chaos),
    },
    {
      screen: 'year',
      preset: 'popup',
      from: 1,
      // year の画面から補足ウィンドウを開く（D-011 (4)。T-416）：2年目以降の年のはじめで、縁30以上で好みが見えている人を開く
      stop: (s) => s.phase === 'year' && s.year >= 2 && s.judges.some((j) => j.bond >= Dopa.config.judgePrefs.revealBond),
      ui: (s) => ({ popup: s.judges.filter((j) => j.bond >= Dopa.config.judgePrefs.revealBond).sort((a, b) => b.bond - a.bond)[0].key }),
    },
    // 売れっ子の年のはじめ（D-021 (5)）：ネタ作り・地下が選べない札
    { screen: 'year', preset: 'busy', from: 1, stop: (s) => s.phase === 'year' && s.busy },
    // ---- timeline ----
    { screen: 'timeline', preset: null, from: 1, stop: (s) => s.phase === 'timeline' && s.stop.reason === 'qualified' && s.timeline.every((r) => r.kind !== 'rest') },
    {
      screen: 'timeline',
      preset: 'miss',
      from: 1,
      stop: (s) => {
        if (s.phase !== 'timeline' || s.stop.reason !== 'miss') return false;
        const q = s.timeline[s.timeline.length - 1].qualifier;
        return !!q && q.diff <= -1 && q.diff >= -3;
      },
    },
    // 売れっ子の年（優勝の次の年。D-020 (2)）：テレビの仕事の行がある年表（名前は 0.2 の「王者の年」のまま）
    { screen: 'timeline', preset: 'champ', from: 1, stop: (s) => s.phase === 'timeline' && s.busy && !!s.stop && s.timeline.some((r) => r.kind === 'champion') },
    // ---- fork・incident ----
    { screen: 'fork', preset: null, from: 1, stop: (s) => s.phase === 'fork' && !s.fork.judge && Dopa.rules.forkOf(s.fork.key).options.length === 2 },
    { screen: 'fork', preset: 'judge', from: 1, stop: (s) => s.phase === 'fork' && !!s.fork.judge && Dopa.rules.forkOf(s.fork.key).options.length === 3 },
    { screen: 'incident', preset: null, from: 1, opts: { strategy: 'aggressive' }, stop: (s) => s.phase === 'incident' && s.incident.key === 'flame' },
    { screen: 'incident', preset: 'retire', from: 1, opts: { strategy: 'aggressive' }, stop: (s) => s.phase === 'incident' && s.incident.retire },
    // ---- stage ----
    { screen: 'stage', preset: null, from: 1, stop: (s) => s.phase === 'stage' && s.stage.round === 'qf' && !s.stage.performed },
    { screen: 'stage', preset: 'qf', from: 1, stop: (s) => s.phase === 'stage' && s.stage.round === 'qf' && s.stage.performed && view(s).stage.result.passed },
    { screen: 'stage', preset: 'semi', from: 1, stop: (s) => s.phase === 'stage' && s.stage.round === 'sf' && s.stage.performed && view(s).stage.result.rank <= Dopa.config.stages.sf.finalists },
    { screen: 'stage', preset: 'revival', from: 1, stop: (s) => s.phase === 'stage' && s.stage.round === 'revival' && s.stage.performed && view(s).stage.result.passed },
    // ---- lineup・final・vote ----
    { screen: 'lineup', preset: null, from: 1, stop: isPhase('lineup') },
    {
      screen: 'final',
      preset: null,
      from: 1,
      // 採点の途中：自分の番の前で、先に3組以上が披露して暫定の上位3組が出ている
      stop: (s) => {
        if (s.phase !== 'final') return false;
        const f = view(s).final;
        return !f.me.performed && f.shown >= 3;
      },
    },
    {
      screen: 'final',
      preset: 'scored',
      from: 1,
      stop: (s) => s.phase === 'final' && !!view(s).final.result && view(s).final.result.toVote,
    },
    {
      screen: 'final',
      preset: 'out',
      from: 1,
      stop: (s) => s.phase === 'final' && !!view(s).final.result && !view(s).final.result.toVote,
    },
    { screen: 'vote', preset: null, from: 1, stop: (s) => s.phase === 'vote' && !view(s).vote.performed },
    {
      screen: 'vote',
      preset: 'win',
      from: 1,
      // 票が割れて優勝：7票のうち自分は5票以下で、ほかの組にも票が入った
      stop: (s) => {
        if (s.phase !== 'vote') return false;
        const v = view(s).vote;
        return v.performed && v.me.place === 'won' && v.me.votes <= 5;
      },
    },
    // ---- yearEnd ----
    {
      screen: 'yearEnd',
      preset: null,
      from: 1,
      // ふつうの年末：準々決勝より先まで進み、ライバルのニュース3行以上、縁の変化あり、続ける／解散
      stop: (s) => {
        if (s.phase !== 'yearEnd' || s.year < 2 || s.year >= Dopa.config.years) return false;
        const y = view(s).yearEnd;
        return ['qf', 'sf', 'revival'].indexOf(y.reach) >= 0 && y.news.length >= 3 && y.bonds.length > 0;
      },
    },
    { screen: 'yearEnd', preset: 'champion', from: 1, stop: (s) => s.phase === 'yearEnd' && s.yearEnd.reach === 'won' && s.year < Dopa.config.years },
    { screen: 'yearEnd', preset: 'last', from: 1, stop: (s) => s.phase === 'yearEnd' && s.year === Dopa.config.years },
    // ---- ending・result ----
    { screen: 'ending', preset: null, from: 1, stop: (s) => s.phase === 'ending' && s.end.reason === 'full' },
    { screen: 'ending', preset: 'retire', from: 1, opts: { strategy: 'aggressive' }, stop: (s) => s.phase === 'ending' && s.end.reason === 'retire' },
    // 解散のエンディング（D-011 (4)。T-416）：4年目以降の最初の年末で解散する
    { screen: 'ending', preset: 'disband', from: 1, opts: { override: disbandAt(4) }, stop: (s) => s.phase === 'ending' && s.end.reason === 'disband' },
    {
      screen: 'result',
      preset: null,
      from: 1,
      // 優勝しないで終わった結果：決勝に出たあと（毒舌の解放）、5年目以降の年末で解散
      opts: { override: disbandAt(5, (s) => s.history.some((h) => Dopa.config.finalReaches.indexOf(h.reach) >= 0)) },
      stop: (s) => s.phase === 'result' && s.winYear === null && s.end.reason === 'disband',
    },
    // 優勝して10年を終えた結果（T-416 で、かしこいが優勝した年に解散することがあるので、満了に絞った）
    { screen: 'result', preset: 'win', from: 1, stop: (s) => s.phase === 'result' && s.winYear !== null && s.end.reason === 'full' },
  ];

  function find(screen, preset) {
    return TABLE.find((t) => t.screen === screen && t.preset === (preset === undefined ? null : preset)) || null;
  }

  function build(screen, preset) {
    const t = find(screen, preset);
    if (!t) return null;
    if (t.make) return t.make();
    if (t.gacha) {
      const s0 = E().create({ seed: t.from });
      const r = E().apply(s0, { type: 'roll' });
      return { seed: t.from, state: r.state, events: r.events };
    }
    const found = search(t.from, t.opts, t.stop);
    if (!found) return null;
    if (t.ui) found.ui = t.ui(found.state);
    return found;
  }

  presets.list = function () {
    return TABLE.map((t) => ({ screen: t.screen, preset: t.preset }));
  };

  // 見本を作る。知らない見本は null。返す：{ seed, state, events, view, profile, run, runInfo, book, judgeBook, ui }
  //   state・view：その局面（title・book は null）。profile：その画面で使う保存の形（プレイ中の画面は空の profile）
  //   run・runInfo：続きから（title:returning だけ）。book：Dopa.save.book(profile)。judgeBook：審査員12人の補足（state がなければ名簿の形）
  //   ui：画面の選びかけの状態の目安（judges:popup・year:popup の popup、year:drink の policy、book の tab・record、title:series-link・title:moved の site）。なければ null
  const cache = {};
  presets.make = function (screen, preset) {
    const id = screen + ':' + (preset === undefined || preset === null ? '' : preset);
    if (!find(screen, preset === undefined ? null : preset)) return null;
    if (!(id in cache)) {
      const b = build(screen, preset === undefined ? null : preset);
      if (!b) cache[id] = null;
      else {
        const profile = b.profile || Dopa.save.empty();
        cache[id] = {
          seed: b.seed === undefined ? null : b.seed,
          state: b.state || null,
          events: b.events || [],
          view: b.state ? E().view(b.state) : null,
          profile,
          run: b.run || null,
          runInfo: b.run ? Dopa.save.runInfo(b.run) : null,
          book: Dopa.save.book(profile),
          judgeBook: E().judgeBook(b.state || null),
          ui: b.ui || null,
        };
      }
    }
    return cache[id] === null ? null : U().clone(cache[id]);
  };

  Dopa.presets = presets;
})(typeof globalThis !== 'undefined' ? globalThis : this);
