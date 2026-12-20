// ドパ漫の画面の土台（画面の切り替え、演出の順番、遊びの流れ、保存、審査員の補足ウィンドウ、起動）。
// UI はゲームのルールを持たない（CLAUDE.md「コードの決まり」）。エンジンの view・actions・events・judgeBook を描くだけ。
// 画面と見本は Dopa.ui.listScreens()・listPresets() に登録する（docs/api.md 9節）。
// 画面ごとの描き方は src/ui/screens.js（title・gacha・judges）、src/ui/screens-year.js（year・timeline・fork・incident）、
// src/ui/screens-contest.js（stage・lineup・final・vote）、src/ui/screens-end.js（yearEnd・ending・result・book）。
// 起動は src/ui/boot.js。
//
// T-421：view.phase で画面を切り替える。T-424 で作成中の表示を消し、全部の局面を画面で通れるようにした。
(function () {
  'use strict';
  var Dopa = (globalThis.Dopa = globalThis.Dopa || {});
  var ui = (Dopa.ui = Dopa.ui || {});
  var doc = globalThis.document;

  // 画面の一覧（tools/shot.mjs と e2e が読む）。局面（phase）と画面の対応は docs/api.md 4節
  var SCREENS = ['title', 'gacha', 'judges', 'year', 'timeline', 'fork', 'incident', 'stage', 'lineup', 'final', 'vote', 'yearEnd', 'ending', 'result', 'book'];
  var PHASE_SCREEN = {
    gacha: 'gacha',
    year: 'year',
    timeline: 'timeline',
    fork: 'fork',
    incident: 'incident',
    stage: 'stage',
    lineup: 'lineup',
    final: 'final',
    vote: 'vote',
    yearEnd: 'yearEnd',
    ending: 'ending',
    result: 'result',
  };

  // 見本の一覧（{ screen, preset }）。エンジンの見本（Dopa.presets.list()。docs/api.md 9.6節）のうち、
  // 登録した画面の名前つきの見本を、その並びのまま出す
  function presetList() {
    var list = [];
    try {
      list = Dopa.presets && typeof Dopa.presets.list === 'function' ? Dopa.presets.list() : [];
    } catch (e) {
      list = [];
    }
    return list.filter(function (p) { return p.preset && SCREENS.indexOf(p.screen) >= 0; });
  }

  ui.listScreens = function () {
    return SCREENS.slice();
  };
  ui.listPresets = function () {
    return presetList().map(function (p) { return { screen: p.screen, preset: p.preset }; });
  };
  ui.screenOfPhase = function (phase) {
    return PHASE_SCREEN[phase] || null;
  };

  // 演出のテンポ（ミリ秒。画面の見せ方の値で、ゲームの数値ではない）
  var TEMPO = {
    reel: 600, // リールが止まるまで
    reelGap: 250, // 2本目以降のリールが止まる間
    row: 300, // 年表の1行（企画書5節「1行あたり約0.3秒」）
    jackpot: 900, // 大当たりの札を出しておく間
    pause: 300, // 区切りの間
    tick: 70, // 回っているリールの絵が変わる間
    confirm: 3000, // 2回押しの1回目を覚えておく間
    reducedScale: 0.2, // 動きを減らす設定のときの倍率
  };
  ui.TEMPO = TEMPO;

  var app = (ui.app = {
    screen: 'title',
    live: false, // 本番の遊び（演出を動かす）。確認用の URL では false
    state: null, // エンジンの state（タイトルでは null）
    view: null,
    events: [],
    profile: null, // 保存の profile（docs/api.md 8節）
    run: null, // 続きから
    mode: 'normal',
    seed: null, // ?seed= のときの種
    popup: null, // 開いている補足ウィンドウの審査員の key
    overlay: null, // 開いている重ね（'history' これまでの年表）
    sel: null, // 選びかけの状態（year の方針と審査員、book のタブと組）
    back: null, // judges・名鑑から戻る先（'title' か 'play'）
    prevView: null, // ひとつ前の view（決勝の演出で、披露の前の暫定の上位3組を出すのに使う）
    site: null, // 公開先の見分けの上書き（見本の ui.site。'series' / 'moved'。G-10）。なければ location.hostname で決める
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
  ui.reducedMotion = reducedMotion;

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
  // 演出の途中で主ボタンや画面を押したら、残りを全部すぐに呼ぶ（企画書 V2・5節「押すと最後まで一気に出る」）。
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
        s.fn(true);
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
        s.fn(false);
        if (i === seq.steps.length - 1) seqFinish();
      }, t));
    });
  }

  ui.anim = {
    // wait ミリ秒待ってから fn を呼ぶ（前の段のあとから数える）。fn(skipped) の skipped は、押して飛ばしたときと見本のとき true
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
        if (i % 2 === 0 && ui.sound) ui.sound.play('spin');
      }, TEMPO.tick);
      seq.spins.push(node);
    },
    stop: function (node, text) {
      if (node._spin && ui.sound) ui.sound.play('stop');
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
    // 自己テスト用：まだの段を1つだけすぐに呼ぶ（skipped は true）。最後の段なら演出を終える。呼んだら true
    step: function () {
      for (var i = 0; i < seq.steps.length; i++) {
        var s = seq.steps[i];
        if (s.done) continue;
        s.done = true;
        s.fn(true);
        if (i === seq.steps.length - 1) seqFinish();
        return true;
      }
      return false;
    },
  };

  // ---- 内側のスクロールの手がかり（D-018 (3)） ----
  // .scroll の枠で中身がまだ下に続くときだけ data-more を付ける（CSS が下端のぼかしと「下に続く」の印を出す）
  function scrollHints() {
    if (!doc || !doc.querySelectorAll) return;
    var list = doc.querySelectorAll('.scroll');
    for (var i = 0; i < list.length; i++) {
      var n = list[i];
      var more = n.scrollHeight - n.clientHeight - n.scrollTop > 2;
      if (more !== n.hasAttribute('data-more')) {
        if (more) n.setAttribute('data-more', '1');
        else n.removeAttribute('data-more');
      }
    }
  }
  ui.scrollHints = scrollHints;
  var hintsWired = false;
  function wireScrollHints() {
    if (hintsWired || !doc || !doc.addEventListener) return;
    hintsWired = true;
    doc.addEventListener('scroll', scrollHints, true);
    try {
      if (globalThis.addEventListener) globalThis.addEventListener('resize', scrollHints);
      // 行が足される（年表の演出・補足ウィンドウ）たびに見直す
      if (typeof globalThis.MutationObserver === 'function' && doc.body) new globalThis.MutationObserver(scrollHints).observe(doc.body, { childList: true, subtree: true });
    } catch (e) {
      /* なくても遊べる */
    }
  }

  // 主ボタンの押し方：演出の途中なら最後まで飛ばすだけ。終わっていれば fn
  ui.primary = function (fn) {
    return function (ev) {
      if (seq.running) {
        seqFlush();
        if (ev && ev.stopPropagation) ev.stopPropagation();
        return;
      }
      fn(ev);
    };
  };

  // 2回押しのボタン（data-confirm。取り返せない選択）。1回目で印を付け、もう一度押すと fn。間があいたら印を外す
  ui.confirmButton = function (label, fn) {
    var btn = el('button', { type: 'button', class: 'confirm', 'data-confirm': true }, [label]);
    var timer = null;
    btn.addEventListener('click', function () {
      if (btn.getAttribute('data-armed') === '1') {
        if (timer) clearTimeout(timer);
        fn();
        return;
      }
      btn.setAttribute('data-armed', '1');
      btn.textContent = 'もう一度押すと「' + label + '」';
      timer = setTimeout(function () {
        btn.removeAttribute('data-armed');
        btn.textContent = label;
      }, TEMPO.confirm);
    });
    return btn;
  };

  // ---- 保存（docs/api.md 8節。文字列の出し入れは src/ui/storage.js の ui.store、形は Dopa.save） ----
  function saveApi() {
    return Dopa.save || null;
  }
  function storageKeys() {
    var s = (Dopa.config && Dopa.config.storage) || {};
    return { v2: s.key, v1: s.legacyKey };
  }

  // 起動のとき：v2 と v1 を読み、load する。changed なら書き戻す。v1 は読むだけ（消さない・書かない）
  ui.loadSaved = function () {
    var S = saveApi();
    var keys = storageKeys();
    var r = null;
    try {
      r = S.load(ui.store.read(keys.v2), ui.store.read(keys.v1));
    } catch (e) {
      r = null;
    }
    if (!r) {
      try {
        r = { profile: S.empty(), run: null, changed: false };
      } catch (e2) {
        r = { profile: null, run: null, changed: false };
      }
    }
    app.profile = r.profile;
    app.run = r.run || null;
    if (r.changed) ui.persist();
    return r;
  };

  // いまの profile と run を v2 に書く（確認用の URL では ui.store が書かない）
  ui.persist = function () {
    var S = saveApi();
    if (!S || !app.profile) return false;
    try {
      return ui.store.write(storageKeys().v2, S.serialize({ profile: app.profile, run: app.run }));
    } catch (e) {
      return false;
    }
  };

  // 続きからの要約（読めない run なら null。タイトルは null なら「続きから」を出さない）
  ui.runSummary = function () {
    var S = saveApi();
    if (!S || !app.run) return null;
    try {
      var info = S.runInfo(app.run);
      if (!info) return null;
      if (!S.resume(app.run)) return null;
      return info;
    } catch (e) {
      return null;
    }
  };

  function createOptions() {
    var S = saveApi();
    try {
      return S && app.profile ? S.createOptions(app.profile) : {};
    } catch (e) {
      return {};
    }
  }

  // 区切り（view.checkpoint）で途中のプレイを書く。結果に入ったら名鑑に足し（同じプレイは Dopa.save.add が二重に足さない）、
  // 続きからを消す（結果のあとで開き直して、同じプレイをやり直さないように）
  function afterStep(view) {
    var S = saveApi();
    if (!S || !app.state) return;
    var changed = false;
    try {
      if (view.phase === 'result') {
        var added = S.add(app.profile, app.state);
        if (added && added.profile) app.profile = added.profile;
        app.run = null;
        changed = true;
      } else if (view.checkpoint) {
        var run = S.suspend(app.state);
        if (run) {
          app.run = run;
          changed = true;
        }
      }
    } catch (e) {
      changed = false;
    }
    if (changed) ui.persist();
  }

  // ---- 遊びの流れ ----
  // state を受け取り、view を作って、局面の画面を描く
  function enter(state, events) {
    var view;
    try {
      view = Dopa.engine.view(state);
    } catch (e) {
      return abandon();
    }
    var screen = ui.screenOfPhase(view.phase);
    if (!screen) return abandon();
    app.prevView = app.view;
    app.state = state;
    app.view = view;
    app.events = events || [];
    app.popup = null;
    app.overlay = null;
    if (view.phase !== 'year') app.sel = null;
    afterStep(view);
    show(screen);
  }
  ui.enter = enter;

  // 壊れた run などで先へ進めないとき：run を捨ててタイトルへ（D-012 (2)）
  function abandon() {
    app.run = null;
    app.state = null;
    app.view = null;
    app.events = [];
    app.sel = null;
    ui.persist();
    show('title');
  }
  ui.abandon = abandon;

  // 操作を1つ出す。apply は try/catch で包み、落ちたら run を捨ててタイトルへ戻す（D-012 (2)）
  ui.act = function (action) {
    if (!app.state) return;
    var r;
    var left;
    try {
      r = Dopa.engine.apply(app.state, action);
      if ((r.events || []).some(function (ev) { return ev.type === 'rejected'; })) return; // 出せない操作は何も変えない
      left = Dopa.engine.actions(r.state);
    } catch (e) {
      return abandon();
    }
    if (!left.length) {
      // 結果を閉じた（finish）。続きからを消してタイトルへ
      app.state = null;
      app.view = null;
      app.run = null;
      app.sel = null;
      ui.persist();
      show('title');
      return;
    }
    ui.buzz(12);
    enter(r.state, r.events);
  };

  // 結成する：create → roll（docs/api.md 3節）。途中のプレイは消して書く（8節）
  ui.newGame = function () {
    var seed = app.seed !== null ? app.seed : Math.floor(Math.random() * 2147483646) + 1;
    var r;
    try {
      var state = Dopa.engine.create(Object.assign({ seed: seed, mode: app.mode }, createOptions()));
      r = Dopa.engine.apply(state, { type: 'roll' });
    } catch (e) {
      return abandon();
    }
    app.run = null;
    app.sel = null;
    app.site = null;
    ui.persist();
    enter(r.state, r.events);
  };

  // 続きから
  ui.resume = function () {
    var S = saveApi();
    var state = null;
    try {
      state = S ? S.resume(app.run) : null;
      if (state) {
        Dopa.engine.view(state);
        Dopa.engine.actions(state);
      }
    } catch (e) {
      state = null;
    }
    if (!state) return abandon();
    app.sel = null;
    app.site = null;
    enter(state, []);
  };

  // judges の画面・名鑑から戻る
  ui.goBack = function () {
    var back = app.back;
    app.back = null;
    if (back === 'play' && app.state) {
      enter(app.state, []);
      return;
    }
    show('title');
  };

  ui.openJudges = function () {
    app.back = app.state ? 'play' : 'title';
    show('judges');
  };

  ui.openBook = function () {
    app.back = 'title';
    app.state = null;
    app.view = null;
    app.sel = { tab: 'records', record: 0 };
    show('book');
  };

  // ---- 審査員の補足ウィンドウ（data-judge。どの画面からも開け、閉じると元の画面に戻る） ----
  ui.judgeCards = function () {
    try {
      return Dopa.engine.judgeBook(app.state || null);
    } catch (e) {
      return [];
    }
  };

  ui.openJudge = function (key) {
    var card = ui.judgeCards().filter(function (c) { return c.key === key; })[0];
    if (!card) return false;
    ui.closeOverlay();
    app.popup = key;
    doc.getElementById('app').appendChild(ui.judgePopup(card));
    return true;
  };

  ui.closeOverlay = function () {
    app.popup = null;
    app.overlay = null;
    var root = doc.getElementById('app');
    if (!root) return;
    var nodes = root.querySelectorAll('[data-overlay]');
    for (var i = 0; i < nodes.length; i++) nodes[i].parentNode.removeChild(nodes[i]);
  };

  // 重ねる窓の枠（補足ウィンドウ・これまでの年表）。中身は .scroll、いちばん下に「閉じる」
  ui.overlayBox = function (kind, head, body) {
    var close = el('button', { type: 'button', class: 'primary', 'data-primary': true, 'data-close': true, onclick: function (ev) { ev.stopPropagation(); ui.closeOverlay(); } }, ['閉じる']);
    var box = el('div', { class: 'overlay', 'data-overlay': kind, role: 'dialog', 'aria-modal': 'true' }, [
      el('div', { class: 'sheet' }, [head, el('div', { class: 'sheet-body scroll' }, body), el('div', { class: 'actions' }, [close])]),
    ]);
    box.addEventListener('click', function (ev) {
      if (ev.target === box) ui.closeOverlay();
    });
    return box;
  };

  ui.judgePopup = function (c) {
    var pref = function (label, p) {
      return el('div', { class: 'pref' }, [el('span', { class: 'k', 'data-nowrap': true, text: label }), el('span', { class: p.known ? 'v' : 'v unknown', 'data-nowrap': true, text: p.label })]);
    };
    var head = el('div', { class: 'sheet-head' }, [
      ui.art ? ui.art.face(c.key) : null,
      el('p', { class: 'kana', text: c.kana }),
      el('h2', { 'data-name': true, text: c.display }),
      el('p', { class: 'badge panel-' + c.panel, 'data-nowrap': true, text: c.panelLabel }),
    ]);
    var body = [
      el('p', { class: 'about', text: c.about }),
      el('div', { class: 'facts' }, [
        el('div', { class: 'fact' }, [el('span', { class: 'k', 'data-nowrap': true, text: '破天荒への向き' }), el('span', { class: 'v', text: c.stance.label + '（' + c.stance.note + '）' })]),
        el('div', { class: 'fact' }, [el('span', { class: 'k', 'data-nowrap': true, text: '採点' }), el('span', { class: 'v', text: c.scoring.label })]),
      ]),
      el('div', { class: 'prefs' }, [pref('好きな芸風', c.likeStyle), pref('苦手な芸風', c.dislikeStyle), pref('好きな能力', c.likeAbility)]),
      c.hint ? el('p', { class: 'hint', text: c.hint }) : null,
      ui.bondBar(c.bond, c.bondMax),
      el('div', { class: 'finals' }, [
        el('p', { class: 'k', text: '決勝で自分に付けた点' }),
        c.finals.length
          ? el('ul', { class: 'chips' }, c.finals.map(function (f) { return el('li', { 'data-nowrap': true, text: f.yearLabel + ' ' + f.score + '点' }); }))
          : el('p', { class: 'none', text: 'まだない' }),
      ]),
    ];
    var box = ui.overlayBox('judge', head, body);
    box.setAttribute('data-judge-popup', c.key);
    return box;
  };

  // 縁のバー（0〜上限）
  ui.bondBar = function (bond, max) {
    var pct = max > 0 ? Math.max(0, Math.min(100, (bond / max) * 100)) : 0;
    return el('div', { class: 'bond' }, [
      el('span', { class: 'k', 'data-nowrap': true, text: '縁' }),
      el('span', { class: 'bar', 'aria-hidden': 'true' }, [el('span', { class: 'fill', style: 'width:' + pct + '%' })]),
      el('span', { class: 'v', 'data-nowrap': true, text: bond + ' / ' + max }),
    ]);
  };

  // 押せる審査員の名前（文の中の部品）。押すと補足ウィンドウ（data-judge）
  ui.judgeName = function (key, text) {
    return el('span', { class: 'jname', 'data-judge': key, tabindex: '0', role: 'link', text: text });
  };

  // 文の部品の配列（docs/api.md 7.3節）を描く。judge のある部品だけを押せる名前にする（文は切り分けない）
  ui.parts = function (parts, cls) {
    return el('span', { class: cls || 'parts' }, (parts || []).map(function (p) {
      return p.judge ? ui.judgeName(p.judge, p.text) : doc.createTextNode(p.text);
    }));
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
    if (app.state && app.view) root.setAttribute('data-phase', app.view.phase);
    else root.removeAttribute('data-phase');
    var popup = app.popup;
    app.popup = null;
    RENDER[screen](root);
    try {
      if (app.live && globalThis.scrollTo) globalThis.scrollTo(0, 0);
    } catch (e) {
      /* なくてもよい */
    }
    seqStart();
    if (popup) ui.openJudge(popup);
    wireScrollHints();
    scrollHints();
  }
  ui.show = show;

  // data-judge の名前を押したら補足ウィンドウ（どの画面でも同じ。1か所で受ける）
  function onRootClick(ev) {
    var t = ev.target && ev.target.closest ? ev.target.closest('[data-judge]') : null;
    if (!t) return;
    ev.stopPropagation();
    ui.openJudge(t.getAttribute('data-judge'));
  }
  function onRootKey(ev) {
    if (ev.key !== 'Enter' && ev.key !== ' ') return;
    var t = ev.target && ev.target.getAttribute ? ev.target.getAttribute('data-judge') : null;
    if (!t) return;
    ev.preventDefault();
    ui.openJudge(t);
  }

  // ---- 見本 ----
  // 見本・?screen= の局面を app に入れる（保存は読まない・書かない）
  function loadPreset(screen, preset) {
    var m = null;
    try {
      m = Dopa.presets.make(screen, preset || null);
    } catch (e) {
      m = null;
    }
    if (!m) throw new Error('見本が作れない: ' + screen + ':' + (preset || '（なし）'));
    app.state = m.state || null;
    app.view = m.view || null;
    app.events = m.events || [];
    app.profile = m.profile || null;
    app.run = m.run || null;
    var u = m.ui || {};
    app.popup = u.popup || null;
    app.site = u.site || null;
    app.overlay = null;
    app.sel = u.policy ? { policy: u.policy, judge: null } : u.tab ? { tab: u.tab, record: u.record || 0 } : null;
    app.prevView = null;
    app.back = screen === 'judges' ? (app.state ? 'play' : 'title') : null;
  }

  // 見本があるか（listPresets() に載っているか）
  function knownPreset(screen, preset) {
    return ui.listPresets().some(function (p) { return p.screen === screen && p.preset === preset; });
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
    if (q.has('seed')) {
      var n = parseInt(q.get('seed'), 10);
      app.seed = isFinite(n) ? n : q.get('seed');
    }
    if (!root._dopaWired) {
      root.addEventListener('click', onRootClick);
      root.addEventListener('keydown', onRootKey);
      root._dopaWired = true;
    }

    var want = ui.params.screen || null;
    var known = want === null || SCREENS.indexOf(want) >= 0;

    var failure = null;
    try {
      if (want && known) {
        if (ui.params.preset && !knownPreset(want, ui.params.preset)) throw new Error('知らない見本: ' + want + ':' + ui.params.preset);
        if (ui.params.preset) html.setAttribute('data-preset', ui.params.preset);
        loadPreset(want, ui.params.preset);
        show(want);
      } else {
        // ふつうに開いたとき（確認用の URL では ui.store が読まない・書かないので、空の profile になる）
        ui.loadSaved();
        show('title');
        if (!known) root.setAttribute('data-screen-unknown', want);
      }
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

  // 自己テストが画面を元に戻すための入口（見本を開き直す）
  ui.reopen = function (screen, preset) {
    loadPreset(screen, preset);
    show(screen);
  };
})();
