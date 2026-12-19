// ドパ漫の画面の土台（状態の持ち方、画面の切り替え、演出の順番、見本）。
// UI はゲームのルールを持たない（CLAUDE.md「コードの決まり」）。Dopa.engine の create / apply / view / actions を呼び、
// 返ってきた状態とイベントを描くだけ。画面と見本は Dopa.ui.listScreens()・listPresets() に登録する（docs/api.md 9節）。
// 画面ごとの描き方は src/ui/screens.js、起動は src/ui/boot.js。
(function () {
  'use strict';
  var Dopa = (globalThis.Dopa = globalThis.Dopa || {});
  var ui = (Dopa.ui = Dopa.ui || {});
  var doc = globalThis.document;

  // 画面の一覧（tools/shot.mjs と e2e が読む）
  var SCREENS = ['title', 'form', 'practice', 'stage', 'result', 'book'];
  // エンジンの見本（Dopa.presets.list()。企画書9節）に、画面側で足す見本（エンジンの見本に操作を1つ足したもの）
  var EXTRA_PRESETS = [
    { screen: 'form', preset: 'formed' }, // 結成のあと（コンビ名のリールが止まったところ）
    { screen: 'practice', preset: 'vote' }, // 最終決戦の前のネタ合わせ
    { screen: 'stage', preset: 'final-ready' }, // 決勝の披露の前
    { screen: 'stage', preset: 'vote-ready' }, // 最終決戦の披露の前
  ];

  ui.listScreens = function () {
    return SCREENS.slice();
  };
  ui.listPresets = function () {
    var list = Dopa.presets.list().concat(EXTRA_PRESETS);
    var out = [];
    SCREENS.forEach(function (s) {
      list.forEach(function (p) {
        if (p.screen === s) out.push({ screen: p.screen, preset: p.preset });
      });
    });
    return out;
  };

  // 演出のテンポ（ミリ秒。画面の見せ方の値で、ゲームの数値ではない）
  var TEMPO = {
    reel: 600, // リールが止まるまで
    reelGap: 250, // 2本目以降のリールが止まる間
    judge: 350, // 審査員1人ぶん
    vote: 500, // 1票ぶん
    pause: 300, // 区切りの間
    tick: 70, // 回っているリールの絵が変わる間
    reducedScale: 0.2, // 動きを減らす設定のときの倍率
  };
  ui.TEMPO = TEMPO;

  var DEFAULT_SEED = 1; // ?screen= で開くときのシード（ゲームの数値ではない）

  var app = (ui.app = {
    state: null,
    events: [],
    screen: 'title',
    mode: 'normal',
    profile: null,
    live: false, // 本番の遊び（演出を動かす・保存する）。確認用の URL では false
    saved: false,
    copied: null,
  });

  // ---- 道具 ----
  function el(tag, attrs, children) {
    var node = doc.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v === null || v === undefined || v === false) return;
        if (k === 'text') node.textContent = v;
        else if (k === 'class') node.className = v;
        else if (k === 'onclick') node.addEventListener('click', v);
        else node.setAttribute(k, v === true ? '' : v);
      });
    }
    (children || []).forEach(function (c) {
      if (c === null || c === undefined || c === false) return;
      node.appendChild(typeof c === 'string' || typeof c === 'number' ? doc.createTextNode(String(c)) : c);
    });
    return node;
  }
  ui.el = el;

  function reducedMotion() {
    try {
      return !!(globalThis.matchMedia && globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (e) {
      return false;
    }
  }

  // 振動（対応端末だけ。本番の遊びのときだけ）
  ui.buzz = function (pattern) {
    if (!app.live) return;
    try {
      if (globalThis.navigator && typeof globalThis.navigator.vibrate === 'function') globalThis.navigator.vibrate(pattern);
    } catch (e) {
      /* 振動できなくても遊べる */
    }
  };

  // いちばん長いコンビ名（?name=long の見本。名前の折れの確認）。語の一覧から作るだけ
  function longestName() {
    var longest = function (list) {
      return list.reduce(function (a, b) { return b.length > a.length ? b : a; }, '');
    };
    return longest(Dopa.config.names.upper) + longest(Dopa.config.names.lower);
  }
  ui.comboName = function (name) {
    return ui.params && ui.params.name === 'long' ? longestName() : name;
  };

  // ---- 演出の順番 ----
  // 画面を描くときに、止まった見た目を作る関数を順に積む（ui.anim.add）。本番の遊びでは時間をおいて順に呼び、
  // 確認用の URL（見本・自己テスト）ではすぐに全部呼ぶ（演出が終わった見た目で止める）。
  // 演出の途中で主ボタンを押したら、残りを全部すぐに呼ぶ（企画書 V2）。
  var seq = { steps: [], timers: [], spins: [], running: false, after: [] };

  function seqClear() {
    seq.timers.forEach(function (t) { clearTimeout(t); });
    seq.spins.forEach(function (n) { if (n._spin) { clearInterval(n._spin); n._spin = null; } });
    seq.timers = [];
    seq.spins = [];
    seq.steps = [];
    seq.after = [];
    seq.running = false;
  }

  function seqFinish() {
    var after = seq.after;
    seqClear();
    after.forEach(function (fn) { fn(); });
  }

  function seqFlush() {
    seq.timers.forEach(function (t) { clearTimeout(t); });
    seq.timers = [];
    seq.steps.forEach(function (s) {
      if (!s.done) {
        s.done = true;
        s.fn();
      }
    });
    seqFinish();
  }

  function seqStart() {
    if (!seq.steps.length) return seqFinish();
    if (!app.live) return seqFlush();
    seq.running = true;
    var scale = reducedMotion() ? TEMPO.reducedScale : 1;
    var t = 0;
    seq.steps.forEach(function (s, i) {
      t += s.wait * scale;
      seq.timers.push(setTimeout(function () {
        if (s.done) return;
        s.done = true;
        s.fn();
        if (i === seq.steps.length - 1) seqFinish();
      }, t));
    });
  }

  ui.anim = {
    // wait ミリ秒待ってから fn を呼ぶ（前の段のあとから数える）
    add: function (wait, fn) {
      seq.steps.push({ wait: wait, fn: fn, done: false });
    },
    // 演出が終わったら（飛ばしたときも）呼ぶ
    after: function (fn) {
      seq.after.push(fn);
    },
    // リールを回す（本番の遊びのときだけ。止めるのは ui.anim.stop）
    spin: function (node, labels) {
      if (!app.live || !labels.length) return;
      var i = 0;
      node.classList.add('spinning');
      node._spin = setInterval(function () {
        i = (i + 1) % labels.length;
        node.textContent = labels[i];
      }, TEMPO.tick);
      seq.spins.push(node);
    },
    stop: function (node, text) {
      if (node._spin) {
        clearInterval(node._spin);
        node._spin = null;
      }
      node.classList.remove('spinning');
      if (app.live) node.classList.add('stopped'); // 見本では動きを付けない（毎回同じ見た目）
      node.textContent = text;
    },
    running: function () {
      return seq.running;
    },
    flush: seqFlush,
  };

  // 主ボタンの押し方：演出の途中なら最後まで飛ばすだけ。終わっていれば fn
  ui.primary = function (fn) {
    return function () {
      if (seq.running) {
        seqFlush();
        return;
      }
      fn();
    };
  };

  // ---- 状態の作り方（エンジンを呼ぶだけ） ----
  function act(action) {
    var r = Dopa.engine.apply(app.state, action);
    app.state = r.state;
    app.events = r.events;
    return r;
  }
  ui.act = act;

  var PHASE_SCREEN = { form: 'form', practice: 'practice', stage: 'stage', result: 'result' };

  // 操作を出して、局面に合う画面を出す。結果に入ったら名鑑に残す（docs/api.md 4節）
  ui.go = function (action) {
    var r = act(action);
    if (r.events.some(function (e) { return e.type === 'rejected'; })) return;
    if (app.state.phase === 'result') recordResult();
    show(PHASE_SCREEN[app.state.phase] || 'title');
  };

  function recordResult() {
    if (app.saved) return;
    app.saved = true;
    try {
      var r = Dopa.save.add(app.profile || Dopa.save.empty(), app.state);
      app.profile = r.profile;
      ui.store.saveProfile(app.profile);
    } catch (e) {
      /* 保存できなくても遊べる */
    }
  }

  function newSeed() {
    if (ui.params && ui.params.seed !== null && ui.params.seed !== '' && Number.isFinite(Number(ui.params.seed))) return Number(ui.params.seed);
    return Math.floor(Math.random() * 4294967296); // 本番の1大会ごとのシード
  }

  // タイトルの「結成する」：新しい大会を作り、型の選択へ
  ui.startTournament = function () {
    app.state = Dopa.engine.create({ seed: newSeed(), mode: app.mode, unlocked: (app.profile && app.profile.unlocked) || [] });
    app.events = [];
    app.saved = false;
    app.copied = null;
    show('form');
  };

  // 結果を閉じる（finish は1回だけ）
  ui.closeResult = function () {
    if (app.state && app.state.phase === 'result' && Dopa.engine.actions(app.state).some(function (a) { return a.type === 'finish'; })) act({ type: 'finish' });
  };

  // ---- 見本 ----
  function fromPreset(screen, preset) {
    var p = Dopa.presets.make(screen, preset);
    if (!p) return null;
    return p;
  }

  function firstUnlocked(state) {
    var v = Dopa.engine.view(state);
    var t = v.comboTypes.filter(function (c) { return c.unlocked; })[0];
    return t ? t.key : null;
  }

  // 見本を読み込む。知らない見本なら false
  function loadPreset(screen, preset) {
    var p = null;
    var extra = null; // 見本の局面に足す操作
    if (screen === 'form' && preset === 'formed') {
      p = fromPreset('form', 'first');
      if (p) extra = [{ type: 'form', combo: firstUnlocked(p.state) }];
    } else if (screen === 'practice' && preset === 'vote') {
      p = fromPreset('stage', 'final');
      extra = [{ type: 'next' }];
    } else if (screen === 'stage' && preset === 'final-ready') {
      p = fromPreset('practice', 'final');
      extra = [{ type: 'pick', index: 0 }];
    } else if (screen === 'stage' && preset === 'vote-ready') {
      p = fromPreset('stage', 'final');
      extra = [{ type: 'next' }, { type: 'pick', index: 0 }];
    } else {
      p = fromPreset(screen, preset);
    }
    if (!p) return false;
    app.state = p.state;
    app.events = p.events || [];
    app.profile = p.profile || Dopa.save.empty();
    if (app.state) app.mode = app.state.mode || app.mode;
    if (extra) extra.forEach(act);
    app.saved = true; // 見本は保存しない
    return true;
  }

  // ?screen= だけで開いたときの局面（見本と同じ作り方。開くたびに同じ見た目）
  function loadDefault(screen) {
    if (screen === 'form') return loadPreset('form', 'first');
    if (screen === 'practice') return loadPreset('practice', 'r1');
    if (screen === 'stage') {
      // 1回戦の札を選んだところ（披露の前。伸びのリールが止まった見た目）
      if (!loadPreset('practice', 'r1')) return false;
      act({ type: 'pick', index: 0 });
      return true;
    }
    if (screen === 'result') return loadPreset('result', 'lose');
    return true;
  }

  // ---- 画面 ----
  var RENDER = (ui.screens = ui.screens || {});

  function show(screen) {
    seqClear();
    app.screen = screen;
    var root = doc.getElementById('app');
    root.textContent = '';
    root.setAttribute('data-screen', screen);
    root.removeAttribute('data-screen-unknown');
    RENDER[screen](root);
    try {
      if (app.live && globalThis.scrollTo) globalThis.scrollTo(0, 0);
    } catch (e) {
      /* なくてもよい */
    }
    seqStart();
  }
  ui.show = show;

  // ---- 起動（src/ui/boot.js から呼ぶ） ----
  function params() {
    try {
      return new globalThis.URLSearchParams(globalThis.location ? globalThis.location.search : '');
    } catch (e) {
      return new globalThis.URLSearchParams('');
    }
  }

  function render() {
    if (!doc) return;
    var root = doc.getElementById('app');
    if (!root) return;
    var html = doc.documentElement;
    var q = params();
    ui.params = { screen: q.get('screen'), preset: q.get('preset'), seed: q.get('seed'), name: q.get('name'), selftest: q.has('selftest') };
    var checking = q.has('seed') || q.has('screen') || q.has('preset') || q.has('selftest');
    if (checking) ui.store.disable();
    app.live = !(q.has('screen') || q.has('preset') || q.has('selftest'));
    app.profile = ui.store.loadProfile();

    var want = ui.params.screen || 'title';
    var known = SCREENS.indexOf(want) >= 0;
    var screen = known ? want : 'title';

    var failure = null;
    try {
      if (ui.params.preset) {
        if (!loadPreset(screen, ui.params.preset)) throw new Error('知らない見本: ' + screen + ':' + ui.params.preset);
        html.setAttribute('data-preset', ui.params.preset);
      } else if (!loadDefault(screen)) {
        throw new Error('画面の局面を作れません: ' + screen);
      }
      show(screen);
      if (!known) root.setAttribute('data-screen-unknown', want);
      html.setAttribute('data-ready', '1');
    } catch (e) {
      html.setAttribute('data-ready', 'error');
      html.setAttribute('data-error', String(e && e.message ? e.message : e));
      failure = e;
    }
    // 画面の描画で例外が出ても自己テストは走らせ、結果を DOM に残す（src/ui/selftest.js。検査用の1枚にだけ入る）
    if (ui.params.selftest && typeof ui.runSelfTest === 'function') ui.runSelfTest();
    if (failure) throw failure;
  }
  ui.render = render;
})();
