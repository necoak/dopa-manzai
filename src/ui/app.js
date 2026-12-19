// ドパ漫の画面の土台（画面の切り替え、演出の順番、起動）。
// UI はゲームのルールを持たない（CLAUDE.md「コードの決まり」）。画面と見本は Dopa.ui.listScreens()・listPresets() に登録する（docs/api.md 9節）。
// 画面ごとの描き方は src/ui/screens.js、起動は src/ui/boot.js。
//
// M2 の移行のあいだ（T-401〜T-416）は、画面は title（仮）だけ。0.1 のエンジンにも、0.2 のエンジンにも頼らない
// （エンジンの置き換えのあいだも画面のゲートが落ちないように。docs/decisions.md P-01）。
// エンジンの状態を描く画面は T-421 から足す。
(function () {
  'use strict';
  var Dopa = (globalThis.Dopa = globalThis.Dopa || {});
  var ui = (Dopa.ui = Dopa.ui || {});
  var doc = globalThis.document;

  // 画面の一覧（tools/shot.mjs と e2e が読む）
  var SCREENS = ['title'];
  // 見本の一覧（{ screen, preset }）。移行のあいだは空（docs/backlog.md T-401）
  var PRESETS = [];

  ui.listScreens = function () {
    return SCREENS.slice();
  };
  ui.listPresets = function () {
    return PRESETS.map(function (p) { return { screen: p.screen, preset: p.preset }; });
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

  var app = (ui.app = {
    screen: 'title',
    live: false, // 本番の遊び（演出を動かす・保存する）。確認用の URL では false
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

  // 見本があるか（listPresets() に載っているか）
  function knownPreset(screen, preset) {
    return PRESETS.some(function (p) { return p.screen === screen && p.preset === preset; });
  }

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

    var want = ui.params.screen || 'title';
    var known = SCREENS.indexOf(want) >= 0;
    var screen = known ? want : 'title';

    var failure = null;
    try {
      if (ui.params.preset) {
        if (!knownPreset(screen, ui.params.preset)) throw new Error('知らない見本: ' + screen + ':' + ui.params.preset);
        html.setAttribute('data-preset', ui.params.preset);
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
