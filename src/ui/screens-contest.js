// ドパ漫の画面(3)：大会（stage・lineup・final・vote。T-423）。
// どの画面も、エンジンの view・actions・events を描くだけ（点・順位・票・暫定の上位3組・「あと◯点」はエンジンが作る。docs/api.md 7.4節）。
// UI が持つのは演出だけ：出来のリールが止まる、審査員7人の点が1人ずつ止まる、暫定の上位3組が入れ替わる、票が1票ずつ開く。
// 演出は ui.anim に積み、押すと最後まで一気に出る（相手の組の演出も、押すと飛ばせる）。見本・自己テストでは止まった見た目。
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;
  var el = ui.el;
  var R = ui.screens;
  var app = ui.app;

  // 演出のテンポ（ミリ秒。見せ方の値で、ゲームの数値ではない）
  // 0.2.1（D-020 (7)）：相手の組は1組約0.8秒（60＋60×7＋120＋200）、自分の点は1人約0.25秒、票は1票約0.3秒
  var T = {
    reel: 700, // 出来のリールが止まるまで
    judgeMine: 250, // 自分の組：審査員1人の点が止まる間
    judgeOther: 60, // 相手の組：出来と審査員1人の点が出る間
    total: 300, // 自分の組：合計を出すまで
    totalOther: 120, // 相手の組：合計を出すまで
    rest: 200, // 組と組のあいだ
    vote: 300, // 最終決戦の1票が開く間
    step: 250, // 結果の行を出すまで
    hot: 90, // 決勝で審査員の枠を光らせる点（見せ方の目安。この点以上の枠が光る）
  };

  function judgesTool() {
    return el('button', { type: 'button', class: 'tool', 'data-open': 'judges', onclick: function () { ui.openJudges(); } }, ['審査員']);
  }

  // 審査員の名前の短い形（名簿の名前の姓。見せ方だけ）
  function judgeName(key) {
    var j = (app.view.judges || []).filter(function (x) { return x.key === key; })[0];
    return j ? j.name : key;
  }
  function judgeShort(key) {
    return judgeName(key).split(' ')[0];
  }

  // 出来のリール（役の名前を回して止める）
  function performLabels() {
    try {
      return Dopa.config.performReel.tiers.map(function (t) { return t.label; });
    } catch (e) {
      return [];
    }
  }
  function performReel(perform, cls) {
    return el('span', { class: 'preel ' + (cls || '') + (perform ? ' pr-' + perform.key : ''), 'data-perform': perform ? perform.key : '', 'data-nowrap': true, text: perform ? perform.label : '？' });
  }
  // 本番の遊びのときだけ回して止める。止めたあとに then を呼ぶ
  function spinPerform(node, perform) {
    ui.anim.spin(node, performLabels());
    ui.anim.add(T.reel, function () {
      ui.anim.stop(node, perform.label);
      ui.buzz(perform.delta > 0 ? 20 : 8);
      ui.reactPerform(perform, null);
    });
  }

  // 押すと演出を最後まで飛ばす（画面のどこを押しても。主ボタンは ui.primary が同じことをする）
  // 演出を始めたボタンの click は、描き直しのあとも古い画面まで伝わる。古い画面（もう表示していない）では飛ばさない（D-018 (1)）
  function skipOnTap(screenNode) {
    screenNode.addEventListener('click', function () {
      if (screenNode.isConnected && ui.anim.running()) ui.anim.flush();
    });
  }

  // 今年の審査員の発表（7人。押すと補足。新しく入った人の印）
  ui.panelBox = function (panel, compact) {
    if (!panel) return null;
    var chips = panel.judges.map(function (j) {
      return el('li', { class: j.isNew ? 'pj new' : 'pj', 'data-panel-judge': j.key }, [
        ui.judgeName(j.key, j.name),
        j.isNew ? el('span', { class: 'pnew', 'data-nowrap': true, text: '新' }) : null,
      ]);
    });
    var moves = [];
    if (!compact && panel.joined && panel.joined.length) moves.push(el('p', { class: 'pmove', text: '入った：' + panel.joined.map(function (x) { return x.display; }).join('、') }));
    if (!compact && panel.left && panel.left.length) moves.push(el('p', { class: 'pmove', text: '外れた：' + panel.left.map(function (x) { return x.display; }).join('、') }));
    return el('section', { class: 'panel-box', 'data-panel': panel.at }, [
      el('p', { class: 'ph' }, [el('span', { class: 'pt', 'data-nowrap': true, text: panel.title }), el('span', { class: 'px', text: panel.text })]),
      el('ul', { class: 'pjs' }, chips),
    ].concat(moves));
  };

  // ---------------------------------------------------------------------
  // stage（準々決勝・準決勝・敗者復活戦）
  // ---------------------------------------------------------------------
  function fieldRow(f, extra) {
    return el('li', { class: f.me ? 'frow me' : 'frow', 'data-field': f.id || '' }, [
      el('span', { class: 'fn', 'data-name': 'clip', text: f.name + (f.me ? '（自分）' : '') }),
      el('span', { class: 'fy', 'data-nowrap': true, text: f.yearLabel || '' }),
      extra || null,
    ]);
  }

  // 符号つきの数（+3・−1・±0。見せ方だけ）
  function signed(n) {
    return n > 0 ? '+' + n : n < 0 ? '\u2212' + -n : '\u00b10';
  }

  function rankingRows(ranking, round) {
    return el('ol', { class: 'ranking r-' + round }, ranking.map(function (r) {
      var mark = r.mark === 'final' ? '決勝' : r.mark === 'revival' ? '復活戦' : r.winner ? '決勝へ' : '';
      return el('li', { class: 'rrow' + (r.me ? ' me' : '') + (r.mark ? ' m-' + r.mark : '') + (r.winner ? ' m-final' : ''), 'data-rank-row': r.rank }, [
        el('span', { class: 'rr', 'data-nowrap': true, text: r.rank + '位' }),
        el('span', { class: 'rn', 'data-name': 'clip', text: r.name + (r.me ? '（自分）' : '') }),
        round === 'revival' ? el('span', { class: 'rv', 'data-nowrap': true, text: r.score + ' ' + signed(r.vote) }) : null,
        el('span', { class: 'rs', 'data-nowrap': true, text: (round === 'revival' ? r.total : r.score) + '点' }),
        el('span', { class: 'rm', 'data-nowrap': true, text: mark }),
      ]);
    }));
  }

  R.stage = function (root) {
    var v = app.view;
    var s = v.stage;
    var res = s.result;
    var screen = el('div', { class: 'screen stage r-' + s.round + (res ? (res.passed ? ' passed' : ' failed') : '') });
    var head = ui.playHead(v, s.monthLabel + '・' + s.roundLabel, [judgesTool()]);
    var rule = el('section', { class: 'stage-rule' }, [
      el('p', { class: 'sr', 'data-nowrap': true, text: s.roundLabel }),
      el('p', { class: 'su', 'data-rule': true, text: s.rule }),
    ]);
    var parts = [head, rule];
    var fresh = (app.events || []).some(function (e) { return e.type === 'stagePerformed'; });
    var anim = app.live && fresh && res;

    if (!res) {
      // 披露の前：見込みと顔ぶれ（準決勝・敗者復活戦）
      if (s.outlook) parts.push(el('p', { class: 'outlook o-' + s.outlook.key, 'data-outlook': s.outlook.key, text: s.outlook.text }));
      if (s.field && s.field.length) {
        parts.push(el('p', { class: 'fh', 'data-nowrap': true, text: '顔ぶれ ' + s.field.length + '組' }));
        parts.push(el('ol', { class: 'field scroll', 'data-field-list': true }, s.field.map(function (f) {
          return fieldRow(f, s.round === 'revival' && f.sfRank ? el('span', { class: 'fx', 'data-nowrap': true, text: '準決勝' + f.sfRank + '位' }) : f.nicknameLabel ? el('span', { class: 'fx', 'data-nowrap': true, text: f.nicknameLabel }) : null);
        })));
      } else {
        parts.push(ui.art.stage(v.combo, { react: 'wait' }));
      }
    } else {
      // 披露のあと：出来のリール、点、ボーダーか順位、通過か
      var reel = performReel(res.perform);
      var scoreLine = el('p', { class: 'sscore', 'data-score': res.score }, [
        el('span', { class: 'n', 'data-nowrap': true, text: String(res.score) }),
        el('span', { class: 'u', 'data-nowrap': true, text: '点' }),
      ]);
      var detail = [];
      if (s.round === 'qf') {
        detail.push(el('span', { class: 'sb', 'data-nowrap': true, text: 'ボーダー ' + res.border }));
        detail.push(el('span', { class: 'sd', text: res.shortText }));
      } else {
        if (res.voteText) detail.push(el('span', { class: 'sb', 'data-nowrap': true, text: res.voteText + '・合計 ' + res.total }));
        detail.push(el('span', { class: 'sd', 'data-nowrap': true, text: res.rankLabel + (res.ranking ? ' / ' + res.ranking.length + '組' : '') }));
      }
      var verdict = el('p', { class: 'verdict ' + (res.passed ? 'ok' : 'ng'), 'data-verdict': res.passed ? 'pass' : 'out', text: res.resultLabel });
      var resultBox = el('section', { class: 'sresult' }, [
        el('p', { class: 'pl' }, [el('span', { class: 'k', 'data-nowrap': true, text: '出来' }), reel]),
        scoreLine,
        el('p', { class: 'sdetail' }, detail),
        verdict,
      ]);
      parts.push(ui.art.stage(v.combo, { react: anim ? 'wait' : ui.art.reactionOf(res.perform) }));
      parts.push(resultBox);
      var after = [];
      if (res.ranking) {
        var box = el('div', { class: 'rank-box scroll', 'data-ranking': true }, [rankingRows(res.ranking, s.round)]);
        parts.push(box);
        after.push(box);
        ui.anim.after(function () {
          var me = box.querySelector('.rrow.me');
          if (me) box.scrollTop = Math.max(0, me.offsetTop - box.clientHeight / 2);
        });
      }
      if (s.panel) {
        var pb = ui.panelBox(s.panel, true);
        parts.push(pb);
        after.push(pb);
      }
      if (anim) {
        [scoreLine, detail.length ? resultBox.querySelector('.sdetail') : null, verdict].concat(after).forEach(function (n) { if (n) n.classList.add('hide'); });
        spinPerform(reel, res.perform);
        ui.anim.add(T.step, function () { scoreLine.classList.remove('hide'); });
        ui.anim.add(T.step, function () { resultBox.querySelector('.sdetail').classList.remove('hide'); });
        ui.anim.add(T.step, function () {
          verdict.classList.remove('hide');
          ui.buzz(res.passed ? [30, 40, 30] : 10);
          ui.sound.play(res.passed ? 'pass' : 'out');
        });
        after.forEach(function (n) { ui.anim.add(T.step, function () { n.classList.remove('hide'); }); });
        ui.anim.after(function () {
          [scoreLine, resultBox.querySelector('.sdetail'), verdict].concat(after).forEach(function (n) { n.classList.remove('hide'); });
        });
      }
    }
    var actions = el('div', { class: 'actions' }, ui.actionButtons(v.actions));
    parts.push(actions);
    parts.forEach(function (n) { if (n) screen.appendChild(n); });
    skipOnTap(screen);
    root.appendChild(screen);
  };

  // ---------------------------------------------------------------------
  // lineup（決勝の顔ぶれ：10組の表、今年の審査員7人、ネタの順番の選択）
  // 一覧の枠だけ縦スクロールしてよい（Q-17。data-allow-scroll は一覧の枠だけ）
  // ---------------------------------------------------------------------
  // 審査員1人の好みと、自分の芸風との相性（好き・苦手が分かっていて、自分の芸風と同じなら印）
  function affinity(j, myStyle) {
    if (j.likeStyle && j.likeStyle.known && j.likeStyle.key === myStyle) return 'like';
    if (j.dislikeStyle && j.dislikeStyle.known && j.dislikeStyle.key === myStyle) return 'dislike';
    return null;
  }
  var AFF_LABEL = { like: '芸風が好き', dislike: '芸風が苦手' };

  R.lineup = function (root) {
    var v = app.view;
    var l = v.lineup;
    var myStyle = v.combo ? v.combo.style.key : null;
    var rows = l.entries.map(function (e) {
      var cls = 'lrow' + (e.me ? ' me' : '') + (e.hidden ? ' hidden' : '') + (e.markKey ? ' mk-' + e.markKey : '');
      return el('li', { class: cls, 'data-entry': e.id || 'revival' }, [
        el('span', { class: 'lm' }, [el('span', { class: 'mk', 'data-nowrap': true, text: e.mark || '　' }), el('span', { class: 'ml', 'data-nowrap': true, text: e.markLabel || '' })]),
        el('div', { class: 'lb' }, [
          el('p', { class: 'ln' }, [
            el('span', { class: 'nm', 'data-name': 'clip', text: e.name }),
            e.meLabel ? el('span', { class: 'meL', 'data-nowrap': true, text: e.meLabel }) : null,
          ]),
          e.hidden
            ? el('p', { class: 'ls', text: e.note })
            : el('p', { class: 'ls' }, [
                el('span', { 'data-nowrap': true, text: e.styleLabel }),
                el('span', { 'data-nowrap': true, text: e.yearLabel }),
                el('span', { 'data-nowrap': true, text: '決勝' + e.finalsLabel }),
                e.revival ? el('span', { class: 'rv', 'data-nowrap': true, text: '敗者復活' }) : null,
              ]),
        ]),
        e.nicknameLabel ? el('span', { class: 'nick', 'data-nowrap': true, text: e.nicknameLabel }) : null,
      ]);
    });
    var judges = l.judges.map(function (j) {
      var aff = affinity(j, myStyle);
      return el('li', { class: 'lj' + (aff ? ' a-' + aff : ''), 'data-judge': j.key, role: 'link', tabindex: '0' }, [
        ui.art.face(j.key),
        el('span', { class: 'jn', 'data-name': 'clip', text: j.name }),
        el('span', { class: 'jl', 'data-nowrap': true, text: '好き ' + j.likeStyle.label }),
        el('span', { class: 'jb', 'data-nowrap': true, text: '縁 ' + j.bond }),
        aff ? el('span', { class: 'ja', 'data-nowrap': true, text: AFF_LABEL[aff] }) : null,
      ]);
    });
    var list = el('div', { class: 'lineup-list scroll', 'data-allow-scroll': true }, [
      el('ol', { class: 'lrows' }, rows),
      el('p', { class: 'lh', text: '今年の審査員7人（押すと、くわしく見られる）' }),
      el('ul', { class: 'ljs' }, judges),
    ]);
    // ネタの順番：エンジンの actions（order）に、ネタの短い説明（view.lineup.neta）を添える
    var netaOf = {};
    l.neta.forEach(function (n) { netaOf[n.key] = n; });
    var orders = v.actions.filter(function (a) { return a.type === 'order'; });
    var btns = orders.filter(function (a) { return !a.primary; }).concat(orders.filter(function (a) { return a.primary; })).map(function (a) {
      var n = netaOf[a.first];
      return el('button', {
        type: 'button',
        class: a.primary ? 'opt primary' : 'opt',
        'data-primary': a.primary ? true : null,
        'data-order': a.first,
        onclick: ui.primary(function () { ui.act(a); }),
      }, [el('span', { class: 'ol', text: a.label }), n ? el('span', { class: 'on', text: n.note }) : null]);
    });
    root.appendChild(
      el('div', { class: 'screen lineup' }, [
        ui.playHead(v, l.title, [judgesTool()]),
        el('p', { class: 'ltext', text: l.text }),
        list,
        el('div', { class: 'actions' }, btns),
      ]),
    );
  };

  // ---------------------------------------------------------------------
  // final（決勝：出番の順の10組、暫定の上位3組、審査員7人の点、「あと◯点」）
  // ---------------------------------------------------------------------
  function standingsBox(list) {
    var cells = [0, 1, 2].map(function (i) {
      var s = list[i];
      return el('li', { class: 'st' + (s && s.me ? ' me' : '') + (s ? '' : ' empty'), 'data-standing': i + 1 }, [
        el('span', { class: 'sk', 'data-nowrap': true, text: '暫定' + (i + 1) + '位' }),
        el('span', { class: 'sn', 'data-name': 'clip', text: s ? s.name : '―' }),
        el('span', { class: 'sp', 'data-nowrap': true, text: s ? s.total + '点' : '' }),
      ]);
    });
    return el('ol', { class: 'standings', 'data-standings': true }, cells);
  }
  function fillStandings(box, list) {
    var fresh = standingsBox(list);
    box.parentNode.replaceChild(fresh, box);
    return fresh;
  }

  // 出番の順の1行（披露の前は点を出さない）
  function orderRow(o, shownAsPerformed) {
    var done = shownAsPerformed && o.performed;
    var hidden = o.hidden && !done;
    var row = el('li', { class: 'orow' + (o.me ? ' me' : '') + (done ? ' done' : '') + (done && o.inTop ? ' top' : ''), 'data-slot': o.slot }, [
      el('span', { class: 'os', 'data-nowrap': true, text: o.slotLabel }),
      el('span', { class: 'on', 'data-name': 'clip', text: (hidden ? '敗者復活の1組' : o.name) + (o.me ? '（自分）' : '') }),
      el('span', { class: 'op', 'data-nowrap': true, text: done && o.perform ? o.perform.label : '' }),
      el('span', { class: 'ot', 'data-nowrap': true, text: done ? o.total + '点' : '' }),
      el('span', { class: 'or', 'data-nowrap': true, text: done ? o.rank + '位' : '' }),
    ]);
    return row;
  }

  // 決勝の演出の途中で、披露済みの行をその時点の一覧（finalScored の order）で書き直す（D-031。画面で順位を計算しない）。
  // curSlot の行に cur を付け、ほかの行の cur は外す。まだ披露していない行（伏せた行）はそのまま
  function refreshRows(rowNodes, order, curSlot) {
    order.forEach(function (o) {
      if (!o.performed) return;
      var old = rowNodes[o.slot];
      var fresh = orderRow(o, true);
      if (old && old.parentNode) old.parentNode.replaceChild(fresh, old);
      rowNodes[o.slot] = fresh;
    });
    Object.keys(rowNodes).forEach(function (s) { rowNodes[s].classList.toggle('cur', Number(s) === curSlot); });
  }

  // 芸風の相性の分（エンジンの文字「好み+3」など）。幅320でも枠に収まるよう、言葉と数を2行に分けて置く（D-018 (5)。文字はそのまま）
  function styleLabel(label) {
    var m = /^(.*?)([+\-\u2212\u00b1].*)$/.exec(label);
    var kids = m && m[1] ? [el('span', { class: 'k', text: m[1] }), el('span', { class: 'n', text: m[2] })] : [label];
    return el('span', { class: 'sx st', 'data-aff-style': label }, kids);
  }

  // 審査員7人の点の枠。自分の組は、その人との縁と、芸風の好き・苦手（分かっているときだけ）を添える
  function scoreCells(judges, entry, mine) {
    var cards = {};
    if (mine) ui.judgeCards().forEach(function (c) { cards[c.key] = c; });
    var myStyle = app.view.combo ? app.view.combo.style.key : null;
    var byJudge = {};
    var affBy = {};
    ((entry && entry.scores) || []).forEach(function (s) {
      byJudge[s.judge] = s.score;
      if (s.affinity) affBy[s.judge] = s.affinity;
    });
    // 点に入った縁と芸風の相性の分（D-016 (2)。エンジンの final の内訳。自分の組の点が出たあとだけ）
    var itemOf = function (a, key) { return a ? a.items.filter(function (x) { return x.key === key; })[0] || null : null; };
    return judges.map(function (j) {
      var c = cards[j.key];
      var aff = c ? affinity(c, myStyle) : null;
      var a = mine ? affBy[j.key] : null;
      var bondItem = itemOf(a, 'bond');
      var styleItem = itemOf(a, 'style');
      var sx = null;
      if (a) sx = el('span', { class: 'sx', 'data-nowrap': true, 'data-aff-bond': bondItem ? bondItem.label : '', text: bondItem ? bondItem.label : '縁±0' });
      else if (mine && c) sx = el('span', { class: 'sx', 'data-nowrap': true, text: '縁' + c.bond + (aff === 'like' ? '♥' : aff === 'dislike' ? '×' : '') });
      var hot = byJudge[j.key] !== undefined && byJudge[j.key] >= T.hot;
      return el('li', { class: 'sc' + (aff ? ' a-' + aff : '') + (hot ? ' hot' : ''), 'data-hot': hot ? true : null, 'data-judge': j.key, 'data-score-judge': j.key, role: 'link', tabindex: '0' }, [
        ui.art.face(j.key),
        el('span', { class: 'sj', 'data-name': 'clip', text: judgeShort(j.key) }),
        el('span', { class: 'sv', 'data-nowrap': true, 'data-v': byJudge[j.key] !== undefined ? byJudge[j.key] : '', text: byJudge[j.key] !== undefined ? String(byJudge[j.key]) : '・' }),
        sx,
        styleItem ? styleLabel(styleItem.label) : null,
      ]);
    });
  }

  // いま見せている組の点の枠（名前・出来・7人の点・合計）
  function nowBox(f, entry, caption) {
    var mine = !!(entry && entry.me);
    var who = entry ? (entry.hidden && !entry.performed ? '敗者復活の1組' : entry.name) + (mine ? '（自分）' : '') : '';
    var box = el('section', { class: 'now' + (mine ? ' mine' : ''), 'data-now': entry ? entry.slot : '' }, [
      el('p', { class: 'nh' }, [
        el('span', { class: 'ns', 'data-nowrap': true, text: entry ? entry.slotLabel : '' }),
        el('span', { class: 'nn', 'data-name': 'clip', text: who }),
        performReel(entry && entry.performed ? entry.perform : null, 'small'),
        el('span', { class: 'nt', 'data-nowrap': true, text: entry && entry.performed ? entry.total + '点' : '' }),
      ]),
      el('ol', { class: 'scores' }, scoreCells(f.judges, entry && entry.performed ? entry : null, mine)),
      caption ? el('p', { class: 'cap', 'data-gap': true, text: caption }) : null,
    ]);
    return box;
  }

  // 自分の組の点の見方（縁と芸風の相性が点に効く。企画書8節）
  var MINE_NOTE = '点に入った縁と、芸風の相性の分。「好み」は芸風が好き、「苦手」は芸風が苦手な審査員';

  R.final = function (root) {
    var v = app.view;
    var f = v.final;
    var me = f.me;
    var screen = el('div', { class: 'screen final' });
    var scored = (app.events || []).filter(function (e) { return e.type === 'finalScored'; });
    var anim = app.live && scored.length > 0;

    // 止まった見た目（見本・演出のあと）で、点の枠に出す組：自分が披露したら自分、まだなら最後に披露した組
    var restEntry = null;
    if (me.performed) restEntry = f.order.filter(function (o) { return o.me; })[0];
    else f.order.forEach(function (o) { if (o.performed) restEntry = o; });
    var res = f.result;
    var caption = res ? res.resultLabel + '（' + res.meRankLabel + '）' + (me.gapText ? '・' + me.gapText : '') : me.performed ? me.gapText : '次は自分の番（' + me.slotLabel + '）' + (me.gapText ? '・' + me.gapText : '');

    var head = ui.playHead(v, '決勝・1本目 ' + f.neta.first.label + '／2本目 ' + f.neta.second.label, [judgesTool()]);
    var stand = standingsBox(f.standings);
    var list = el('ol', { class: 'orows' }, f.order.map(function (o) { return orderRow(o, true); }));
    var box = el('div', { class: 'order-box scroll', 'data-order-list': true }, [list]);
    var now = nowBox(f, restEntry, caption);
    var note = me.performed ? el('p', { class: 'mine-note', text: MINE_NOTE }) : null;
    var actions = el('div', { class: 'actions' }, ui.actionButtons(v.actions));
    // 舞台（D-026）：自分の番なら2人が立つ。相手の組のときは2人を隠し、客席だけが反応する
    var restMine = !!(restEntry && restEntry.me);
    var stageArt = ui.art.stage(v.combo, { empty: !restMine, react: restEntry && restEntry.performed ? ui.art.reactionOf(restEntry.perform) : 'wait' });
    [head, stand, stageArt, box, now, note, actions].forEach(function (n) { if (n) screen.appendChild(n); });
    skipOnTap(screen);
    root.appendChild(screen);

    if (!anim) return;

    // ---- 演出：この操作で披露した組を、出番の順に1組ずつ見せる ----
    var bySlot = {};
    scored.forEach(function (e) { bySlot[e.entry.slot] = true; });
    // はじめの見た目：この操作の前の時点の一覧（くじのときは finalDrawn の order、披露のときは前の view）で出す。
    // 前に披露した組の「◯位」もその時点の順位にする（D-031）。前の一覧がなければ、この操作で披露した組を伏せる
    var drawn = (app.events || []).filter(function (e) { return e.type === 'finalDrawn'; })[0];
    var before0 = drawn && drawn.order ? drawn.order : app.prevView && app.prevView.phase === 'final' ? app.prevView.final.order : null;
    var rowNodes = {};
    list.textContent = '';
    f.order.forEach(function (o, i) {
      var p0 = before0 && before0[i] && before0[i].slot === o.slot ? before0[i] : null;
      var n = p0 ? orderRow(p0, true) : orderRow(o, !bySlot[o.slot]);
      rowNodes[o.slot] = n;
      list.appendChild(n);
    });
    var prev = app.prevView && app.prevView.phase === 'final' ? app.prevView.final.standings : [];
    stand = fillStandings(stand, prev);
    var curNow = now;
    var setNow = function (entry, cap, showScores) {
      var fresh = nowBox(f, Object.assign({}, entry, { performed: !!showScores }), cap);
      curNow.parentNode.replaceChild(fresh, curNow);
      curNow = fresh;
      return fresh;
    };
    if (note) note.classList.add('hide');
    actions.classList.add('hide');
    setNow(scored[0].entry, '', false);

    scored.forEach(function (ev, k) {
      var e = ev.entry;
      var mine = !!e.me;
      var nodeRef = {};
      // その組の番：名前を出し、点を伏せた枠にする
      ui.anim.add(k === 0 ? 0 : T.rest, function () {
        var nb = setNow(e, mine ? '自分の番' : '', true);
        stageArt.classList.toggle('empty', !mine);
        stageArt.setAttribute('data-react', 'wait');
        // 点を伏せる（1人ずつ止める）
        Array.prototype.forEach.call(nb.querySelectorAll('.sv'), function (s) { s.textContent = '・'; s.classList.add('wait'); });
        nb.querySelector('.nt').textContent = '';
        var pr = nb.querySelector('.preel');
        pr.textContent = '？';
        nodeRef.box = nb;
        nodeRef.reel = pr;
        var row = rowNodes[e.slot];
        if (row) {
          row.classList.add('cur');
          if (box.scrollHeight > box.clientHeight) box.scrollTop = Math.max(0, row.offsetTop - box.clientHeight / 2);
        }
      });
      // 出来のリール（自分の組は回して止める。相手の組はすぐ出す）
      if (mine) {
        ui.anim.add(0, function () {
          ui.anim.spin(nodeRef.reel, performLabels());
        });
        ui.anim.add(T.reel, function () {
          ui.anim.stop(nodeRef.reel, e.perform.label);
          ui.buzz(e.perform.delta > 0 ? 20 : 8);
          ui.reactPerform(e.perform, screen);
        });
      } else {
        ui.anim.add(T.judgeOther, function (skipped) {
          if (nodeRef.reel) nodeRef.reel.textContent = e.perform ? e.perform.label : '';
          // 相手の組の客席の反応（小さめ・短め。押して飛ばしたときは鳴らさない。D-022）
          if (!skipped && e.perform) ui.crowd.react(e.perform.key, { small: true });
        });
      }
      // 7人の点が1人ずつ止まる
      (e.scores || []).forEach(function (sc, i) {
        ui.anim.add(mine ? T.judgeMine : T.judgeOther, function () {
          var cell = nodeRef.box && nodeRef.box.querySelectorAll('.sv')[i];
          var hot = sc.score >= T.hot;
          if (cell) {
            cell.textContent = String(sc.score);
            cell.classList.remove('wait');
            if (app.live) cell.classList.add('stopped');
            if (hot && cell.parentNode) {
              cell.parentNode.classList.add('hot');
              cell.parentNode.setAttribute('data-hot', '');
            }
          }
          if (mine) {
            ui.buzz(6);
            ui.sound.play(hot ? 'hot' : 'score', { i: i });
          }
        });
      });
      // 合計、出番の行、暫定の上位3組
      var wasTop = function (list) { return !!(list && list[0] && list[0].me); };
      ui.anim.add(mine ? T.total : T.totalOther, function () {
        if (nodeRef.box) nodeRef.box.querySelector('.nt').textContent = e.total + '点';
        var before = stand ? Array.prototype.some.call(stand.querySelectorAll('.st.me'), function (n) { return n.getAttribute('data-standing') === '1'; }) : false;
        // 披露済みの全部の行を、その時点の順位（ev.order）で書き直す（D-031。後の組が点を越えたら前の組の「◯位」も変わる）
        refreshRows(rowNodes, ev.order || [e], e.slot);
        stand = fillStandings(stand, ev.standings || []);
        if (app.live) stand.classList.add('swap');
        if (mine) ui.buzz(e.inTop ? [30, 40, 30] : 12);
        // 暫定1位に上がったとき（自分の組）
        if (mine && wasTop(ev.standings) && !before) {
          ui.sound.play('rank');
          ui.fx.burst('暫定1位！', 'rank', screen);
        }
      });
    });
    ui.anim.after(function () {
      // 止まった見た目にそろえる（押して飛ばしたときも同じ）
      list.textContent = '';
      f.order.forEach(function (o) { list.appendChild(orderRow(o, true)); });
      stand = fillStandings(stand, f.standings);
      stageArt.classList.toggle('empty', !restMine);
      if (restEntry && restEntry.performed) stageArt.setAttribute('data-react', ui.art.reactionOf(restEntry.perform));
      var fresh = nowBox(f, restEntry, caption);
      curNow.parentNode.replaceChild(fresh, curNow);
      curNow = fresh;
      if (note) note.classList.remove('hide');
      actions.classList.remove('hide');
    });
  };

  // ---------------------------------------------------------------------
  // vote（最終決戦：3組、7票が1票ずつ開く、優勝）
  // ---------------------------------------------------------------------
  // 組の印（D-016 (3)）：3組を出番の順に 1・2・3 の番号と色で見分ける（色だけに頼らず番号を添える）
  function groupNo(vv, id) {
    for (var i = 0; i < vv.groups.length; i++) if (vv.groups[i].id === id) return i + 1;
    return 0;
  }
  function groupTag(n) {
    return el('span', { class: 'vk g' + n, 'data-group-no': n, 'data-nowrap': true, text: String(n) });
  }

  // done：票が開ききった（止まった見た目）。演出の途中は優勝の印を付けない（D-031 (3)。最後の結果を先に見せない）
  function groupCard(g, shownVotes, n, done) {
    var pips = [];
    for (var i = 0; i < 7; i++) pips.push(el('span', { class: i < shownVotes ? 'pip on' : 'pip', 'aria-hidden': 'true' }));
    return el('li', { class: 'vg g' + n + (g.me ? ' me' : '') + (g.place === 1 && g.performed && done !== false ? ' win' : ''), 'data-group': g.id }, [
      el('p', { class: 'vn' }, [
        groupTag(n),
        el('span', { class: 'nm', 'data-name': 'clip', text: g.name + (g.me ? '（自分）' : '') }),
        el('span', { class: 'vt', 'data-nowrap': true, 'data-votes': g.votes === null ? '' : g.votes, text: g.performed ? shownVotes + '票' : '' }),
      ]),
      el('p', { class: 'vs' }, [
        el('span', { 'data-nowrap': true, text: g.styleLabel }),
        el('span', { 'data-nowrap': true, text: '決勝 ' + g.finalTotal + '点（' + g.finalRank + '位）' }),
        g.performed && g.perform ? el('span', { class: 'vp', 'data-nowrap': true, text: g.perform.label }) : null,
      ]),
      el('p', { class: 'pips' }, pips),
    ]);
  }

  function voteCells(vv, opened) {
    return vv.judges.map(function (j, i) {
      var vote = vv.votes ? vv.votes[i] : null;
      var open = vote && i < opened;
      var n = open ? groupNo(vv, vote.id) : 0;
      return el('li', { class: 'vc' + (open && vote.me ? ' me' : '') + (n ? ' g' + n : ''), 'data-judge': j.key, 'data-vote-judge': j.key, 'data-vote-group': n || '', role: 'link', tabindex: '0' }, [
        el('span', { class: 'sj', 'data-name': 'clip', text: judgeShort(j.key) }),
        open
          ? el('span', { class: 'vrow' }, [groupTag(n), el('span', { class: 'vv', 'data-name': 'clip', text: vote.name })])
          : el('span', { class: 'vv', 'data-name': 'clip', text: '・' }),
      ]);
    });
  }

  // 「笑い納め杯 ◯年目」（大会名は config、年はエンジンの yearLabel）
  ui.cupText = function (v) {
    var name = (Dopa.config && Dopa.config.tournament) || '';
    return name + (v.yearLabel ? ' ' + v.yearLabel : '');
  };
  // 何回目の優勝か（エンジンが数える。D-020 (1)。キーがなければ出さない）
  ui.winCountText = function (v) {
    var m = (v.vote && v.vote.me) || {};
    var t = m.winsText || m.winCountText || m.winsLabel || (v.vote && v.vote.winsText) || null;
    if (t) return t;
    var n = typeof m.winCount === 'number' ? m.winCount : typeof m.wins === 'number' ? m.wins : null;
    return n ? n + '回目の優勝' : null;
  };

  R.vote = function (root) {
    var v = app.view;
    var vv = v.vote;
    var screen = el('div', { class: 'screen vote' + (vv.me && vv.me.place === 'won' ? ' won' : '') });
    var fresh = (app.events || []).filter(function (e) { return e.type === 'votePerformed'; })[0];
    var anim = app.live && fresh && vv.votes;
    var countFor = function (g, opened) {
      var n = 0;
      (vv.votes || []).forEach(function (x, i) { if (i < opened && x.id === g.id) n++; });
      return n;
    };
    var groups = el('ol', { class: 'vgroups' }, vv.groups.map(function (g, i) { return groupCard(g, g.performed ? g.votes : 0, i + 1); }));
    var cells = el('ol', { class: 'vcells' }, voteCells(vv, 7));
    var result = vv.resultText
      ? el('p', { class: 'vresult' + (vv.me && vv.me.place === 'won' ? ' won' : ''), 'data-vote-result': vv.me ? vv.me.place : '' }, [
          el('span', { class: 'vr', text: vv.resultText }),
          vv.me ? el('span', { class: 'vm', 'data-nowrap': true, text: '自分：' + vv.me.placeLabel + '（' + vv.me.votesLabel + '）' }) : null,
        ])
      : el('p', { class: 'vneta', text: '2本目：' + vv.neta.label + '（' + vv.neta.note + '）' });
    var actions = el('div', { class: 'actions' }, ui.actionButtons(v.actions));
    var myGroup = vv.groups.filter(function (g) { return g.me; })[0] || null;
    var stageArt = ui.art.stage(v.combo, { react: !anim && myGroup && myGroup.performed ? ui.art.reactionOf(myGroup.perform) : 'wait' });
    [ui.playHead(v, vv.title + '・7人が1票ずつ', [judgesTool()]), stageArt, groups, el('p', { class: 'vh', text: '審査員7人の票' }), cells, result, actions].forEach(function (n) { screen.appendChild(n); });
    skipOnTap(screen);
    root.appendChild(screen);
    // 優勝の画面全面の演出（D-020 (10)）。本番の遊びでは票が開ききったあと、見本では止まった見た目で出す
    var won = !!(vv.me && vv.me.place === 'won');
    var showWin = function (fanfare) {
      if (!screen.isConnected || root.querySelector('[data-win-overlay]')) return;
      var next = v.actions.filter(function (a) { return a.primary; })[0] || null;
      root.appendChild(ui.winOverlay({
        cupText: ui.cupText(v),
        name: v.combo ? v.combo.name : '',
        countText: ui.winCountText(v),
        nextLabel: next ? next.label : '次へ',
      }, function () { if (next) ui.act(next); }));
      if (fanfare) ui.sound.play('fanfare');
    };
    if (!anim) {
      if (won) showWin(false);
      return;
    }

    // ---- 演出：自分の出来のリール → 7票が1票ずつ開く → 優勝 ----
    var redraw = function (opened) {
      var g2 = el('ol', { class: 'vgroups' }, vv.groups.map(function (g, i) { return groupCard(g, countFor(g, opened), i + 1, opened >= vv.votes.length); }));
      groups.parentNode.replaceChild(g2, groups);
      groups = g2;
      var c2 = el('ol', { class: 'vcells' }, voteCells(vv, opened));
      cells.parentNode.replaceChild(c2, cells);
      cells = c2;
    };
    redraw(0);
    result.classList.add('hide');
    actions.classList.add('hide');
    var mineCard = groups.querySelector('.vg.me .vp');
    if (mineCard && fresh.perform) {
      mineCard.textContent = '？';
      ui.anim.add(0, function () { ui.anim.spin(groups.querySelector('.vg.me .vp'), performLabels()); });
      ui.anim.add(T.reel, function () {
        var n = groups.querySelector('.vg.me .vp');
        if (n) ui.anim.stop(n, fresh.perform.label);
        ui.reactPerform(fresh.perform, screen);
      });
    }
    vv.votes.forEach(function (x, i) {
      ui.anim.add(T.vote, function () {
        redraw(i + 1);
        ui.buzz(x.me ? 15 : 5);
        ui.sound.play('vote', { me: x.me });
      });
    });
    ui.anim.add(T.step, function () {
      result.classList.remove('hide');
      if (won) ui.buzz([40, 60, 40, 60, 120]);
    });
    ui.anim.after(function () {
      redraw(7);
      result.classList.remove('hide');
      actions.classList.remove('hide');
      if (won) showWin(true);
    });
  };
})();
