// ドパ漫の画面(1)：title・gacha・judges（T-421）。
// どの画面も、エンジンの view・actions・judgeBook を描くだけ（文を組み立てない、数を数え直さない。docs/api.md 1節）。
// 画面の共通の部品（見出し・能力・ゲージ・操作のボタン）もここに置き、src/ui/screens-year.js も使う。
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;
  var el = ui.el;
  var R = ui.screens;
  var app = ui.app;

  // ---------------------------------------------------------------------
  // 共通の部品
  // ---------------------------------------------------------------------

  // 主ボタン（いちばん下。data-primary）。演出の途中なら1回目は飛ばすだけ
  ui.primaryButton = function (label, fn) {
    return el('button', { type: 'button', class: 'primary', 'data-primary': true, onclick: ui.primary(fn) }, [label]);
  };

  // view.actions をボタンにする（label・primary・confirm はエンジンが付ける。docs/api.md 4節）。
  // 2回押し（confirm）は上に、主ボタンはいちばん下に置く（V1）
  ui.actionButtons = function (actions) {
    var list = (actions || []).slice();
    var confirm = list.filter(function (a) { return a.confirm; });
    var plain = list.filter(function (a) { return !a.confirm && !a.primary; });
    var primary = list.filter(function (a) { return !a.confirm && a.primary; });
    var out = [];
    confirm.forEach(function (a) { out.push(ui.confirmButton(a.label, function () { ui.act(a); })); });
    plain.forEach(function (a) { out.push(el('button', { type: 'button', onclick: ui.primary(function () { ui.act(a); }) }, [a.label])); });
    primary.forEach(function (a) { out.push(ui.primaryButton(a.label, function () { ui.act(a); })); });
    return out;
  };

  // 見出し：何年目・コンビ名・芸風（右に小さなボタンを足せる）
  // withDuo なら左に2人の小さな絵（D-026）
  ui.playHead = function (v, sub, tools, withDuo) {
    var c = v.combo;
    return el('header', { class: 'play-head' }, [
      withDuo && c && ui.art ? ui.art.duo(c, { cls: 'mini' }) : null,
      el('div', { class: 'who' }, [
        el('p', { class: 'year', 'data-nowrap': true }, [v.yearLabel || '結成']),
        el('p', { class: 'combo' }, [el('span', { class: 'cname', 'data-name': 'clip', text: c ? c.name : '' })]),
        sub ? el('p', { class: 'sub', 'data-name': 'clip', text: sub }) : null,
      ]),
      tools && tools.length ? el('div', { class: 'tools' }, tools) : null,
    ]);
  };

  // 能力6つ（ランクと値。年のはじめからの増減）
  ui.abilityGrid = function (abilities) {
    return el('div', { class: 'abil' }, (abilities || []).map(function (a) {
      var d = a.delta ? el('span', { class: a.delta > 0 ? 'd up' : 'd down', 'data-nowrap': true, text: (a.delta > 0 ? '+' : '−') + Math.abs(a.delta) }) : null;
      return el('div', { class: 'ab', 'data-ability': a.key }, [
        el('span', { class: 'k', 'data-nowrap': true, text: a.label }),
        el('span', { class: 'r rank-' + a.rank, 'data-nowrap': true, text: a.rank }),
        el('span', { class: 'n', 'data-nowrap': true, text: String(a.value) }),
        d,
      ]);
    }));
  };

  // ゲージ：破天荒（値・帯の呼び名・毎月の事件の確率の％）と人気
  ui.gaugeLine = function (g) {
    if (!g) return null;
    var ch = g.chaos;
    return el('div', { class: 'gauges' }, [
      el('div', { class: 'gauge chaos band-' + ch.band, 'data-gauge': 'chaos' }, [
        el('span', { class: 'k', 'data-nowrap': true, text: ch.label }),
        el('span', { class: 'n', 'data-nowrap': true, text: String(ch.value) }),
        el('span', { class: 'band', 'data-nowrap': true, text: ch.bandLabel }),
        el('span', { class: 'rate', 'data-nowrap': true, 'data-rate': true, text: '事件 ' + ch.incidentText + '/月' }),
      ]),
      el('div', { class: 'gauge pop', 'data-gauge': 'popularity' }, [
        el('span', { class: 'k', 'data-nowrap': true, text: g.popularity.label }),
        el('span', { class: 'n', 'data-nowrap': true, text: String(g.popularity.value) }),
      ]),
    ]);
  };

  // 持ち味の1つ（色の印・名前・効果の短い説明）
  ui.traitItem = function (t, withEffect) {
    return el('li', { class: 'trait color-' + t.color, 'data-trait': t.key }, [
      el('span', { class: 'dot', 'aria-hidden': 'true' }),
      el('span', { class: 'tl' }, [
        el('span', { class: 'tc', 'data-nowrap': true, text: t.colorLabel }),
        el('span', { class: 'tn', text: t.label }),
      ]),
      withEffect ? el('span', { class: 'te', text: t.effect }) : null,
    ]);
  };

  // ---------------------------------------------------------------------
  // 公開先の見分け（G-10。docs/api.md 9節「公開先の見分け」）。見分けの文字と文言はこの表だけに置く
  // ---------------------------------------------------------------------
  var SITE = {
    series: { suffix: '.pages.dev', text: 'ドパシリーズのほかのゲーム', href: '../' }, // 相対のリンク（http(s):// を入れない）
    moved: { suffix: '.github.io', text: '新しい場所で遊べます：dopa-games.pages.dev（ここで遊んだ名鑑は引き継がれません）' }, // リンクにしない文
  };
  ui.SITE = SITE;

  // hostname → 'series' / 'moved' / null（純粋な関数。途中一致は null）
  ui.siteKind = function (hostname) {
    var h = typeof hostname === 'string' ? hostname.toLowerCase() : '';
    var keys = Object.keys(SITE);
    for (var i = 0; i < keys.length; i++) {
      var suf = SITE[keys[i]].suffix;
      if (h.length > suf.length && h.slice(-suf.length) === suf) return keys[i];
    }
    return null;
  };

  // いまの公開先：見本の上書き（ui.site）があればそれ、なければ location.hostname
  function currentSite() {
    if (app.site && SITE[app.site]) return app.site;
    var host = '';
    try {
      host = (globalThis.location && globalThis.location.hostname) || '';
    } catch (e) {
      host = '';
    }
    return ui.siteKind(host);
  }

  // タイトルの下のほうの小さな1行（null のときは置かない）
  function siteLine() {
    var kind = currentSite();
    if (kind === 'series') return el('p', { class: 'site-line' }, [el('a', { class: 'series-link', href: SITE.series.href, 'data-series-link': true, text: SITE.series.text })]);
    if (kind === 'moved') return el('p', { class: 'site-line moved', 'data-moved': true, text: SITE.moved.text });
    return null;
  }

  // ---------------------------------------------------------------------
  // title（タイトル・モード・名鑑と審査員の名簿への入口・続きから・結成する）
  // ---------------------------------------------------------------------
  R.title = function (root) {
    var cfg = Dopa.config;
    var info = ui.runSummary();
    var modes = (cfg.modes || []).map(function (m) {
      var on = app.mode === m.key;
      return el('button', {
        type: 'button',
        class: on ? 'mode on' : 'mode',
        'data-mode': m.key,
        'aria-pressed': on ? 'true' : 'false',
        onclick: function () {
          app.mode = m.key;
          ui.show('title');
        },
      }, [el('span', { class: 'ml', 'data-nowrap': true, text: m.label }), el('span', { class: 'mn', text: m.note })]);
    });
    var actions = [];
    if (info) {
      actions.push(ui.confirmButton('新しく結成する', function () { ui.newGame(); }));
      actions.push(el('button', { type: 'button', class: 'primary', 'data-primary': true, 'data-continue': true, onclick: ui.primary(function () { ui.resume(); }) }, [
        el('span', { class: 'pl', text: '続きから' }),
        el('span', { class: 'ps', 'data-name': 'clip', text: info.label + '・' + info.phaseLabel }),
      ]));
    } else {
      actions.push(el('button', { type: 'button', class: 'primary', 'data-primary': true, 'data-new': true, onclick: ui.primary(function () { ui.newGame(); }) }, ['結成する']));
    }
    root.appendChild(
      el('div', { class: 'screen title' }, [
        el('div', { class: 'spot', 'aria-hidden': 'true', 'data-allow-overflow': true }),
        el('div', { class: 'title-head' }, [
          el('p', { class: 'cup', 'data-nowrap': true, 'data-tournament': true, text: cfg.tournament }),
          el('h1', { 'data-nowrap': true, text: cfg.title }),
          el('p', { class: 'ver', 'data-nowrap': true, 'data-version': true, text: 'ver ' + cfg.version }),
          el('p', { class: 'story', 'data-nowrap': true, text: '結成10年物語' }),
        ]),
        ui.art.stage(null, { silhouette: true, cls: 'title-stage', react: 'haha' }),
        el('div', { class: 'title-mid' }, [
          el('p', { class: 'label', 'data-nowrap': true, text: 'モード' }),
          el('div', { class: 'modes', role: 'group' }, modes),
          el('div', { class: 'links' }, [
            el('button', { type: 'button', 'data-open': 'book', onclick: function () { ui.openBook(); } }, ['名鑑・図鑑']),
            el('button', { type: 'button', 'data-open': 'judges', onclick: function () { ui.openJudges(); } }, ['審査員の名簿']),
            ui.soundButton(),
          ]),
        ]),
        el('p', { class: 'disclaimer', text: '実在の大会・団体・人物とは関係ありません' }),
        siteLine(),
        el('div', { class: 'actions' }, actions),
      ]),
    );
  };

  // ---------------------------------------------------------------------
  // gacha（結成ガチャ：芸風・コンビ名のリール、素質の星、2人、能力6、破天荒、引き直す、この2人でいく）
  // ---------------------------------------------------------------------
  R.gacha = function (root) {
    var v = app.view;
    var c = v.combo;
    var reels = v.gacha.reels;
    var rolled = (app.events || []).filter(function (e) { return e.type === 'rolled'; })[0];
    var maxStars = Dopa.config.gacha.stars.levels.reduce(function (m, l) { return Math.max(m, l.stars); }, 0);
    var stars = '';
    for (var i = 0; i < maxStars; i++) stars += i < c.stars ? '★' : '☆';

    var reelNode = function (name, reel) {
      return el('span', { class: 'reel', 'data-reel': name, 'data-nowrap': true, text: reel.items[reel.index] });
    };
    var rStyle = reelNode('style', reels.style);
    var rUpper = reelNode('upper', reels.upper);
    var rLower = reelNode('lower', reels.lower);

    var members = el('div', { class: 'members scroll' }, c.members.map(function (m) {
      return el('div', { class: 'member', 'data-member': m.index }, [
        ui.art.duo({ name: c.name, members: [m] }, { cls: 'member-art' }),
        el('p', { class: 'mh' }, [
          el('span', { class: 'mi', 'data-nowrap': true, text: (m.index + 1) + '人目' }),
          el('span', { class: 'role', 'data-nowrap': true, text: m.roleLabel }),
          el('span', { class: 'look', 'data-nowrap': true, text: '見た目 ' + m.lookLabel }),
        ]),
        m.traits.length
          ? el('ul', { class: 'traits' }, m.traits.map(function (t) { return ui.traitItem(t, true); }))
          : el('p', { class: 'none', text: '持ち味なし' }),
      ]);
    }));

    var body = el('div', { class: 'gacha-body' }, [
      el('p', { class: 'stars', 'data-nowrap': true }, [el('span', { class: 'k', text: '素質 ' }), el('span', { class: 'st', 'data-stars': c.stars, text: stars })]),
      el('p', { class: 'feature' }, [c.style.label + '：' + c.style.feature]),
      members,
      ui.abilityGrid(v.abilities),
      ui.gaugeLine(v.gauges),
    ]);

    root.appendChild(
      el('div', { class: 'screen gacha' }, [
        el('header', { class: 'gacha-head' }, [
          el('h2', { 'data-nowrap': true, text: '結成ガチャ' }),
          el('span', { class: 'rolls', 'data-nowrap': true, text: v.gacha.rolls + '回目' }),
        ]),
        el('div', { class: 'reels' }, [
          el('div', { class: 'rbox style' }, [el('span', { class: 'rk', 'data-nowrap': true, text: '芸風' }), rStyle]),
          el('div', { class: 'rbox name' }, [el('span', { class: 'rk', 'data-nowrap': true, text: 'コンビ名' }), el('span', { class: 'rname', 'data-name': true }, [rUpper, rLower])]),
        ]),
        body,
        el('div', { class: 'actions' }, ui.actionButtons(v.actions)),
      ]),
    );

    // リールが止まる演出（本番の遊びのときだけ回る。見本ではすぐに止まった見た目）
    if (rolled && app.live) {
      body.classList.add('hide');
      ui.anim.spin(rStyle, reels.style.items);
      ui.anim.spin(rUpper, reels.upper.items);
      ui.anim.spin(rLower, reels.lower.items);
      ui.anim.add(ui.TEMPO.reel, function () { ui.anim.stop(rStyle, reels.style.items[reels.style.index]); });
      ui.anim.add(ui.TEMPO.reelGap, function () { ui.anim.stop(rUpper, reels.upper.items[reels.upper.index]); });
      ui.anim.add(ui.TEMPO.reelGap, function () {
        ui.anim.stop(rLower, reels.lower.items[reels.lower.index]);
        ui.buzz(20);
      });
      ui.anim.add(ui.TEMPO.pause, function () { body.classList.remove('hide'); });
      ui.anim.after(function () { body.classList.remove('hide'); });
    }
  };

  // ---------------------------------------------------------------------
  // judges（審査員の名簿：12人の名前と肩書き、どんな人か、縁、今年の審査員の印、好み）
  // 一覧の枠だけ縦スクロールを許す（Q-17）。名前を押すと補足ウィンドウ
  // ---------------------------------------------------------------------
  R.judges = function (root) {
    var cards = ui.judgeCards();
    var v = app.state ? app.view : null;
    var list = el('div', { class: 'jlist scroll', 'data-allow-scroll': true }, cards.map(function (c) {
      var pref = function (label, p) {
        return el('span', { class: 'jp' }, [el('span', { class: 'k', 'data-nowrap': true, text: label }), el('span', { class: p.known ? 'v' : 'v unknown', 'data-nowrap': true, text: p.label })]);
      };
      return el('div', { class: 'jcard panel-' + c.panel, 'data-judge-row': c.key }, [
        el('div', { class: 'jtop' }, [
          el('button', { type: 'button', class: 'jbtn', 'data-judge': c.key }, [
            el('span', { class: 'jn', 'data-name': 'clip', text: c.name }),
            el('span', { class: 'jt', 'data-name': 'clip', text: c.title }),
          ]),
          el('span', { class: 'badge panel-' + c.panel, 'data-nowrap': true, text: c.panelLabel }),
        ]),
        el('p', { class: 'about' }, [ui.art.face(c.key), c.about]),
        el('div', { class: 'jprefs' }, [pref('好きな芸風', c.likeStyle), pref('苦手', c.dislikeStyle), pref('好きな能力', c.likeAbility)]),
        ui.bondBar(c.bond, c.bondMax),
      ]);
    }));
    root.appendChild(
      el('div', { class: 'screen judges' }, [
        el('header', { class: 'plain-head' }, [
          el('h2', { 'data-nowrap': true, text: '審査員の名簿' }),
          el('p', { class: 'sub', text: (v ? v.yearLabel + '・' : '') + '名前を押すと、くわしく見られる' }),
        ]),
        list,
        el('div', { class: 'actions' }, [ui.primaryButton('戻る', function () { ui.goBack(); })]),
      ]),
    );
  };
})();
