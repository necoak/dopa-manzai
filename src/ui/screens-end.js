// ドパ漫の画面(4)：年末・エンディング・結果・名鑑と図鑑（yearEnd・ending・result・book。T-424）。
// どの画面も、エンジンの view・actions と Dopa.save.book(profile) を描くだけ（文・数・称号・コピーの文面はエンジンが作る）。
// エンディングに確定演出は入れない（D-U5 (4)）。
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;
  var el = ui.el;
  var R = ui.screens;
  var app = ui.app;

  // ---------------------------------------------------------------------
  // yearEnd（自分の到達、今年のラウンド、ライバルのニュース、縁の変化、今年の審査員の発表、続ける／解散）
  // ---------------------------------------------------------------------
  R.yearEnd = function (root) {
    var v = app.view;
    var y = v.yearEnd;
    var tools = [
      ui.soundButton(),
      el('button', { type: 'button', class: 'tool', 'data-open': 'history', onclick: function () { ui.openHistory(); } }, ['年表']),
      el('button', { type: 'button', class: 'tool', 'data-open': 'judges', onclick: function () { ui.openJudges(); } }, ['審査員']),
    ];
    var reach = el('section', { class: 'reach r-' + y.reach, 'data-reach': y.reach }, [
      el('p', { class: 'rk', 'data-nowrap': true, text: y.yearLabel + 'の到達' }),
      el('p', { class: 'rl', text: y.reachLabel }),
      ui.moneyChip(v, y.money ? [{ label: '今年', text: y.money.deltaText }, { label: y.money.prizeLabel, text: y.money.prizeText }] : null),
      y.final ? el('p', { class: 'rf', 'data-final': y.final.place, text: '決勝 ' + y.final.total + '点・' + y.final.rankLabel + (y.final.votes !== null && y.final.votes !== undefined ? '・最終決戦 ' + y.final.votes + '票' : '') }) : null,
    ]);
    var body = [];
    if (y.rounds && y.rounds.length) {
      body.push(el('ol', { class: 'rounds', 'data-rounds': true }, y.rounds.map(function (r) {
        var ok = /通過|進出|優勝/.test(r.resultLabel);
        return el('li', { class: 'rd ' + (ok ? 'ok' : 'ng'), 'data-round': r.round }, [
          el('span', { class: 'rn', 'data-nowrap': true, text: r.roundLabel }),
          el('span', { class: 'rs', 'data-nowrap': true, text: r.score + (r.round === 'vote' ? '票' : '点') }),
          el('span', { class: 'rd2', text: r.detail }),
          el('span', { class: 'rr', text: r.resultLabel }),
        ]);
      })));
    }
    if (y.news && y.news.length) {
      body.push(el('p', { class: 'bh', 'data-nowrap': true, text: '年末のニュース' }));
      body.push(el('ul', { class: 'news', 'data-news': true }, y.news.map(function (n) {
        return el('li', { class: 'nw k-' + n.key + (n.me ? ' me' : ''), 'data-news-key': n.key, text: n.text });
      })));
    }
    if (y.bonds && y.bonds.length) {
      body.push(el('p', { class: 'bh', 'data-nowrap': true, text: '縁の変化（会わないと少し離れる）' }));
      body.push(el('ul', { class: 'bonds', 'data-bonds': true }, y.bonds.map(function (b) {
        return el('li', { class: 'bd', 'data-bond-judge': b.judge }, [
          ui.judgeName(b.judge, b.judgeDisplay),
          el('span', { class: 'bv', 'data-nowrap': true, text: b.before + '→' + b.after }),
        ]);
      })));
    }
    if (y.panel) body.push(ui.panelBox(y.panel, false));
    var screen = el('div', { class: 'screen yearEnd' + (y.last ? ' last' : '') }, [
      ui.playHead(v, '年末のまとめ', tools, true),
      reach,
      el('div', { class: 'ye-body scroll' }, body),
      y.notice ? el('p', { class: 'notice n-' + y.notice.key, 'data-notice': y.notice.key, text: y.notice.text }) : null,
      el('div', { class: 'actions' }, ui.actionButtons(v.actions)),
    ]);
    root.appendChild(screen);
  };

  // ---------------------------------------------------------------------
  // ending（その後の人生：題名、3〜4行、10年の要約。確定演出は入れない）
  // ---------------------------------------------------------------------
  R.ending = function (root) {
    var v = app.view;
    var e = v.ending;
    var card = el('section', { class: 'ending-card', 'data-ending': e.key }, [
      el('p', { class: 'eh', 'data-nowrap': true, text: e.heading }),
      el('h2', { class: 'et', text: e.title }),
      el('p', { class: 'ew' }, [el('span', { class: 'en', 'data-name': 'clip', text: e.name }), el('span', { class: 'ee', 'data-nowrap': true, text: e.endedText })]),
      el('div', { class: 'el' }, e.lines.map(function (t) { return el('p', { text: t }); })),
    ]);
    var summary = el('div', { class: 'ending-sum scroll', 'data-summary': true }, [el('p', { class: 'bh', 'data-nowrap': true, text: e.yearLabel + 'までの年表' })].concat(ui.historyRows(e.summary)));
    root.appendChild(
      el('div', { class: 'screen ending r-' + e.reason, 'data-reason': e.reason }, [
        el('header', { class: 'plain-head ending-head' }, [v.combo ? ui.art.duo(v.combo, { cls: 'mini' }) : null, el('p', { class: 'sub', 'data-nowrap': true, text: e.reasonLabel })]),
        card,
        summary,
        el('div', { class: 'actions' }, ui.actionButtons(v.actions)),
      ]),
    );
  };

  // ---------------------------------------------------------------------
  // result（実績、称号、コピーの文面、芸風の解放、新しいエンディング・持ち味）
  // ---------------------------------------------------------------------
  // コピー：使えれば clipboard、だめなら選んだ文字を copy。どちらも失敗したら、文面を選べる形で見せる
  function copyText(text, onDone) {
    var fallback = function () {
      var ok = false;
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        ok = !!(document.execCommand && document.execCommand('copy'));
        document.body.removeChild(ta);
      } catch (e) {
        ok = false;
      }
      onDone(ok);
    };
    try {
      if (globalThis.navigator && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        navigator.clipboard.writeText(text).then(function () { onDone(true); }, fallback);
        return;
      }
    } catch (e) {
      /* 下へ */
    }
    fallback();
  }
  ui.copyText = copyText;

  R.result = function (root) {
    var v = app.view;
    var r = v.result;
    var copyBox = el('pre', { class: 'copy', 'data-copy-text': true, text: r.copyText });
    var status = el('p', { class: 'copy-status', 'data-copy-status': '', text: '' });
    var copyBtn = el('button', {
      type: 'button',
      class: 'copy-btn',
      'data-copy': true,
      onclick: function () {
        ui.copyText(r.copyText, function (ok) {
          status.setAttribute('data-copy-status', ok ? 'ok' : 'ng');
          if (ok) {
            status.textContent = 'コピーした';
            return;
          }
          // 失敗：文面を選べる形で見せる
          status.textContent = 'コピーできなかった。下の文面を選んでコピーしてください';
          var ta = el('textarea', { class: 'copy-area', readonly: true, rows: '5', 'data-copy-area': true });
          ta.value = r.copyText;
          if (copyBox.parentNode) copyBox.parentNode.replaceChild(ta, copyBox);
          try {
            ta.focus();
            ta.select();
          } catch (e) {
            /* 選べなくても見える */
          }
        });
      },
    }, ['文面をコピー']);
    var news = [];
    (r.unlocked || []).forEach(function (u) { news.push(el('li', { class: 'nw unlock', 'data-unlocked': u.key, text: u.text + '（' + u.note + '）' })); });
    (r.newEndings || []).forEach(function (x) { news.push(el('li', { class: 'nw ending', 'data-new-ending': x.key, text: x.text })); });
    (r.newTraits || []).forEach(function (x) { news.push(el('li', { class: 'nw newtrait color-' + x.color, 'data-new-trait': x.key, text: x.text })); });
    var body = el('div', { class: 'res-body scroll' }, [
      el('section', { class: 'achv' + (r.won ? ' won' : ''), 'data-achievement': true }, [
        el('p', { class: 'ab', text: r.achievement }),
        el('p', { class: 'as' }, [
          el('span', { 'data-nowrap': true, text: r.finalsLabel }),
          el('span', { 'data-nowrap': true, text: r.reasonLabel }),
          el('span', { 'data-nowrap': true, text: r.yearLabel + 'まで' }),
        ]),
        ui.moneyChip(r && (typeof r.money === 'number' || r.moneyText) ? r : v),
      ]),
      el('section', { class: 'title-card', 'data-title': r.title.key }, [
        el('p', { class: 'tk', 'data-nowrap': true, text: r.title.heading }),
        el('p', { class: 'tl', text: r.title.label }),
        el('p', { class: 'tn', text: r.title.note }),
      ]),
      el('p', { class: 'ending-line', 'data-ending-title': r.ending.key }, [el('span', { class: 'k', 'data-nowrap': true, text: 'その後 ' }), r.ending.title]),
      news.length ? el('ul', { class: 'res-news', 'data-res-news': true }, news) : null,
      copyBox,
    ]);
    root.appendChild(
      el('div', { class: 'screen result' + (r.won ? ' won' : '') }, [
        el('header', { class: 'res-head' }, [
          el('p', { class: 'rh', 'data-nowrap': true, text: r.heading }),
          el('h2', { class: 'rn', 'data-name': true, text: r.name }),
          el('p', { class: 'rs', 'data-nowrap': true, text: r.styleLabel + '・' + r.modeLabel }),
        ]),
        body,
        // 「文面をコピー」は枠の外、主ボタンの上に置く（枠の中だと主ボタンの陰に隠れる。D-018 (4)）
        el('div', { class: 'copy-row' }, [copyBtn, status]),
        el('div', { class: 'actions' }, ui.actionButtons(v.actions)),
      ]),
    );
  };

  // ---------------------------------------------------------------------
  // book（名鑑・エンディングの図鑑・持ち味の図鑑・これまでの年表）。一覧の枠だけ縦スクロール（Q-17）
  // ---------------------------------------------------------------------
  var TABS = [
    { key: 'records', label: '名鑑' },
    { key: 'endings', label: 'エンディング' },
    { key: 'traits', label: '持ち味' },
    { key: 'history', label: '年表' },
  ];

  function bookOf() {
    try {
      return app.profile ? Dopa.save.book(app.profile) : Dopa.save.book(Dopa.save.empty());
    } catch (e) {
      return null;
    }
  }

  function recordCard(rec, i) {
    return el('button', {
      type: 'button',
      class: 'rec' + (rec.won ? ' won' : ''),
      'data-record': i,
      onclick: function () {
        app.sel = { tab: 'history', record: i };
        ui.show('book');
      },
    }, [
      el('span', { class: 'r1' }, [
        el('span', { class: 'no', 'data-nowrap': true, text: 'No.' + rec.no }),
        el('span', { class: 'nm', 'data-name': 'clip', text: rec.name }),
        el('span', { class: 'st', 'data-nowrap': true, text: rec.styleLabel + '・' + rec.modeLabel }),
      ]),
      el('span', { class: 'r2', text: rec.achievement + '／' + rec.finalsLabel + '／' + rec.reasonLabel + '（' + rec.yearLabel + '）' }),
      el('span', { class: 'r3', text: '称号 ' + rec.titleLabel + '・その後 ' + rec.endingTitle }),
    ]);
  }

  function recordsTab(bk) {
    var out = [];
    if (!bk.records.length) out.push(el('p', { class: 'none', text: 'まだ記録がない。結成して10年を走ると、ここに残る' }));
    else out.push(el('div', { class: 'recs' }, bk.records.map(recordCard)));
    out.push(el('p', { class: 'bh', 'data-nowrap': true, text: '芸風' }));
    out.push(el('ul', { class: 'styles' }, bk.styles.map(function (s) {
      return el('li', { class: s.unlocked ? 'sty on' : 'sty', 'data-style': s.key }, [
        el('span', { class: 'sl', 'data-nowrap': true, text: s.unlocked ? s.label : '？' }),
        el('span', { class: 'sn', text: s.unlocked ? s.note : '解放の条件：' + s.note }),
      ]);
    })));
    if (bk.legacy) {
      var lg = bk.legacy;
      out.push(el('section', { class: 'legacy', 'data-legacy': true }, [
        el('p', { class: 'bh', 'data-nowrap': true, text: lg.title }),
        el('p', { class: 'ln', text: lg.note }),
        el('p', { class: 'ls', text: lg.played + '組・優勝 ' + lg.wins + '回・決勝 ' + lg.finals + '回' }),
        el('ul', { class: 'lrecs' }, lg.records.map(function (x) {
          return el('li', { class: x.won ? 'lr won' : 'lr' }, [
            el('span', { class: 'nm', 'data-name': 'clip', text: x.name }),
            el('span', { class: 'lx', text: x.comboLabel + '・' + x.modeLabel + '・' + x.reachedLabel }),
          ]);
        })),
      ]));
    }
    return out;
  }

  function endingsTab(bk) {
    return [
      el('p', { class: 'count', 'data-nowrap': true, text: '見たもの ' + bk.endingsSeen + ' / ' + bk.endingsTotal }),
      el('ul', { class: 'dex' }, bk.endings.map(function (e) {
        return el('li', { class: e.seen ? 'dx seen' : 'dx', 'data-ending-key': e.key }, [
          el('span', { class: 'dt', text: e.title }),
          e.seen ? el('span', { class: 'dc', 'data-nowrap': true, text: e.count + '回' }) : el('span', { class: 'dh', text: e.hint || '' }),
        ]);
      })),
    ];
  }

  function traitsTab(bk) {
    return [
      el('p', { class: 'count', 'data-nowrap': true, text: '持ったもの ' + bk.traitsSeen + ' / ' + bk.traitsTotal }),
      el('ul', { class: 'traits dex-traits' }, bk.traits.map(function (t) {
        return el('li', { class: 'trait color-' + t.color + (t.seen ? ' seen' : ' unseen'), 'data-trait': t.key }, [
          el('span', { class: 'dot', 'aria-hidden': 'true' }),
          el('span', { class: 'tl' }, [el('span', { class: 'tc', 'data-nowrap': true, text: t.colorLabel }), el('span', { class: 'tn', text: t.label })]),
          t.effect ? el('span', { class: 'te', text: t.effect }) : null,
        ]);
      })),
    ];
  }

  function historyTab(bk, idx) {
    if (!bk.records.length) return [el('p', { class: 'none', text: 'まだ記録がない' })];
    var i = Math.max(0, Math.min(bk.records.length - 1, idx || 0));
    var rec = bk.records[i];
    var pick = function (to) {
      return function () {
        app.sel = { tab: 'history', record: to };
        ui.show('book');
      };
    };
    return [
      el('div', { class: 'hpick' }, [
        el('button', { type: 'button', class: 'tool', 'data-prev': true, disabled: i <= 0, onclick: pick(i - 1) }, ['前の組']),
        el('p', { class: 'hn' }, [el('span', { class: 'nm', 'data-name': 'clip', text: 'No.' + rec.no + ' ' + rec.name }), el('span', { class: 'hs', 'data-nowrap': true, text: rec.reasonLabel + '（' + rec.yearLabel + '）' })]),
        el('button', { type: 'button', class: 'tool', 'data-next': true, disabled: i >= bk.records.length - 1, onclick: pick(i + 1) }, ['次の組']),
      ]),
      el('div', { class: 'hbox', 'data-history-record': rec.id }, ui.historyRows(rec.history)),
    ];
  }

  R.book = function (root) {
    var bk = bookOf();
    var sel = app.sel && app.sel.tab ? app.sel : { tab: 'records', record: 0 };
    var head = el('header', { class: 'plain-head' }, [
      el('h2', { 'data-nowrap': true, text: '名鑑・図鑑' }),
      bk ? el('p', { class: 'sub', 'data-stats': true, text: bk.stats.playedLabel + '・' + bk.stats.winsLabel + '・' + bk.stats.fastestLabel }) : null,
    ]);
    var tabs = el('div', { class: 'tabs', role: 'tablist' }, TABS.map(function (t) {
      var on = sel.tab === t.key;
      return el('button', {
        type: 'button',
        role: 'tab',
        class: on ? 'tab on' : 'tab',
        'data-tab': t.key,
        'aria-selected': on ? 'true' : 'false',
        onclick: function () {
          app.sel = { tab: t.key, record: sel.record || 0 };
          ui.show('book');
        },
      }, [t.label]);
    }));
    var content = !bk
      ? [el('p', { class: 'none', text: '名鑑を読めなかった' })]
      : sel.tab === 'endings'
        ? endingsTab(bk)
        : sel.tab === 'traits'
          ? traitsTab(bk)
          : sel.tab === 'history'
            ? historyTab(bk, sel.record)
            : recordsTab(bk);
    root.appendChild(
      el('div', { class: 'screen book', 'data-book-tab': sel.tab }, [
        head,
        tabs,
        el('div', { class: 'book-body scroll', 'data-allow-scroll': true }, content),
        el('div', { class: 'actions' }, [ui.primaryButton('戻る', function () { ui.goBack(); })]),
      ]),
    );
  };
})();
