// ドパ漫の画面（title・form・practice・stage・result・book）。企画書9節「画面一覧」。
// エンジンの view とイベントを描くだけ（判定や確率の計算をしない）。演出は ui.anim に積む（src/ui/app.js）。
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;
  var el = ui.el;
  var app = ui.app;
  var anim = ui.anim;
  var T = ui.TEMPO;
  var R = ui.screens;

  function view() {
    return Dopa.engine.view(app.state);
  }

  function findEvent(type) {
    for (var i = 0; i < app.events.length; i++) if (app.events[i].type === type) return app.events[i];
    return null;
  }

  function roundLabel(key) {
    var r = Dopa.config.rounds.filter(function (x) { return x.key === key; })[0];
    return r ? r.label : null;
  }

  function actions(children) {
    return el('div', { class: 'actions' }, children);
  }

  function primaryButton(text, fn, attrs) {
    var a = { type: 'button', class: 'primary', 'data-primary': true, text: text, onclick: ui.primary(fn) };
    Object.keys(attrs || {}).forEach(function (k) { a[k] = attrs[k]; });
    return el('button', a);
  }

  function button(text, fn, cls) {
    return el('button', { type: 'button', class: cls || '', text: text, onclick: fn });
  }

  // 上の帯：ラウンド名・コンビ名・モード
  function bar(v, label) {
    return el('header', { class: 'bar' }, [
      el('span', { class: 'round', 'data-nowrap': true, text: label }),
      el('span', { class: 'cname', 'data-name': 'clip', text: v.combo ? ui.comboName(v.combo.name) : '' }),
      el('span', { class: 'mode mode-' + v.mode, 'data-nowrap': true, text: v.modeLabel }),
    ]);
  }

  // 能力の札（ネタ・しゃべり・華）。values を渡すとその値で描く（演出の前の値）
  function abilityTiles(list, opts) {
    opts = opts || {};
    return el(
      'div',
      { class: 'tiles' },
      list.map(function (a) {
        var delta = opts.delta === false ? null : a.delta;
        return el('div', { class: 'tile', 'data-ab': a.key }, [
          el('span', { class: 't-label', 'data-nowrap': true, text: a.label }),
          el('span', { class: 't-rank rank-' + a.rank, text: a.rank }),
          el('span', { class: 't-value', 'data-nowrap': true }, [
            el('b', { text: String(a.value) }),
            delta ? el('small', { text: (delta > 0 ? '+' : '') + delta }) : null,
          ]),
        ]);
      }),
    );
  }

  function setTile(root, key, value, rank) {
    var t = root.querySelector('.tile[data-ab="' + key + '"]');
    if (!t) return;
    var r = t.querySelector('.t-rank');
    r.className = 't-rank rank-' + rank;
    r.textContent = rank;
    t.querySelector('.t-value b').textContent = String(value);
    if (app.live) t.classList.add('bump');
  }

  // 見えている審査員の好み
  function likes(v) {
    var chips = v.likes.items
      .filter(function (it) { return it.count > 0; })
      .map(function (it) {
        return el('span', { class: 'chip like-' + it.key, 'data-nowrap': true, text: it.label + ' ' + it.count + '人' });
      });
    if (v.likes.hidden > 0) chips.push(el('span', { class: 'chip like-hidden', 'data-nowrap': true, text: '？ ' + v.likes.hidden + '人' }));
    return el('div', { class: 'likes' }, [el('span', { class: 'likes-title', 'data-nowrap': true, text: '審査員の好み' })].concat(chips));
  }

  function outlook(v) {
    if (!v.outlook) return null;
    return el('p', { class: 'outlook' }, [
      el('span', { text: v.outlook.round + 'の見込み ' }),
      el('strong', { class: 'ol-' + v.outlook.key, text: v.outlook.label }),
    ]);
  }

  function roundInfo(v) {
    var r = v.round;
    if (!r) return null;
    if (r.kind === 'prelim') {
      return el('div', { class: 'info' }, [
        el('span', { class: 'info-item' }, ['ボーダー ', el('b', { text: String(r.border) }), '点']),
        el('span', { class: 'info-item' }, ['地力 ', el('b', { text: String(v.base) })]),
      ]);
    }
    if (r.kind === 'final') {
      return el('div', { class: 'info' }, [
        el('span', { class: 'info-item' }, ['出番 ', el('b', { text: String(v.final.order) }), '番目／' + v.final.entries + '組']),
        el('span', { class: 'info-item' }, ['上位' + v.final.advance + '組が最終決戦へ']),
      ]);
    }
    return el('div', { class: 'info' }, [el('span', { class: 'info-item' }, ['審査員' + Dopa.config.judges.list.length + '人の票が多い組が優勝'])]);
  }

  // 暫定の上位（決勝の前）
  function topList(title, rows, opts) {
    opts = opts || {};
    return el('div', { class: 'board' + (opts.cls ? ' ' + opts.cls : '') }, [
      el('p', { class: 'board-title', text: title }),
      el(
        'ol',
        { class: 'rows' },
        rows.map(function (row, i) {
          return el('li', { class: 'row' + (row.me ? ' me' : '') }, [
            el('span', { class: 'r-rank', text: (row.rank || i + 1) + '位' }),
            el('span', { class: 'r-name', 'data-name': 'clip', text: row.me ? ui.comboName(row.name) : row.name }),
            el('span', { class: 'r-score', text: row.total === null || row.total === undefined ? '—' : String(row.total) }),
          ]);
        }),
      ),
    ]);
  }

  // ---------------------------------------------------------------------
  // title
  // ---------------------------------------------------------------------
  R.title = function (root) {
    var p = app.profile || Dopa.save.empty();
    var modes = Dopa.config.modes;
    var current = modes.filter(function (m) { return m.key === app.mode; })[0] || modes[0];
    root.appendChild(
      el('div', { class: 'screen title' }, [
        el('div', { class: 'spot', 'aria-hidden': 'true', 'data-allow-overflow': true }),
        el('div', { class: 'title-head' }, [
          el('p', { class: 'cup', text: Dopa.config.tournament }),
          el('h1', { text: Dopa.config.title }),
          el('p', { class: 'sub', text: 'ドーパミン漫才' }),
          el('p', { class: 'ver', text: 'ver ' + Dopa.config.version }),
        ]),
        el('p', { class: 'lead', text: '結成したてのコンビで、1大会を勝ち抜け' }),
        el('div', { class: 'stats' }, [
          el('span', { class: 'stat' }, ['優勝 ', el('b', { text: String(p.wins) }), '回']),
          el('span', { class: 'stat' }, ['出場 ', el('b', { text: String(p.played) }), '回']),
        ]),
        el('div', { class: 'modes', role: 'group', 'aria-label': 'モード' }, modes.map(function (m) {
          return el('button', {
            type: 'button',
            class: 'mode-btn' + (m.key === app.mode ? ' on' : ''),
            'aria-pressed': m.key === app.mode ? 'true' : 'false',
            'data-mode': m.key,
            text: m.label,
            onclick: function () {
              app.mode = m.key;
              ui.show('title');
            },
          });
        })),
        el('p', { class: 'note', text: current.label + '：' + current.note }),
        el('p', { class: 'disclaimer', text: '実在の大会・団体・人物とは関係ありません' }),
        actions([
          button('名鑑', function () { ui.show('book'); }, 'sub-btn'),
          primaryButton('結成する', ui.startTournament),
        ]),
      ]),
    );
  };

  // ---------------------------------------------------------------------
  // form
  // ---------------------------------------------------------------------
  R.form = function (root) {
    var v = view();
    if (!v.formed) return formChoose(root, v);
    return formDone(root, v);
  };

  function startLine(start) {
    return start.map(function (s) { return s.label + ' ' + s.value; }).join('・');
  }

  function formChoose(root, v) {
    root.appendChild(
      el('div', { class: 'screen form' }, [
        el('header', { class: 'bar' }, [
          el('button', { type: 'button', class: 'back', text: '戻る', onclick: function () { ui.show('title'); } }),
          el('span', { class: 'round grow1', 'data-nowrap': true, text: 'コンビを結成' }),
          el('span', { class: 'mode mode-' + v.mode, 'data-nowrap': true, text: v.modeLabel }),
        ]),
        el('p', { class: 'prompt', text: '型を選ぶと、コンビ名のリールが回る' }),
        el('div', { class: 'types' }, v.comboTypes.map(function (t) {
          return el('button', {
            type: 'button',
            class: 'type' + (t.unlocked ? '' : ' locked'),
            'data-combo': t.key,
            disabled: !t.unlocked,
            'aria-disabled': t.unlocked ? null : 'true',
            onclick: function () { ui.go({ type: 'form', combo: t.key }); },
          }, [
            el('span', { class: 'type-name', 'data-nowrap': true, text: t.label }),
            el('span', { class: 'type-start', text: startLine(t.start) }),
            el('span', { class: 'type-note', text: t.unlocked ? 'この型で結成' : '解放：' + t.unlockNote }),
          ]);
        })),
      ]),
    );
  }

  function formDone(root, v) {
    var ev = findEvent('formed');
    var upper = el('span', { class: 'reel name-reel', 'data-nowrap': true, text: '？' });
    var lower = el('span', { class: 'reel name-reel', 'data-nowrap': true, text: '？' });
    var name = el('p', { class: 'big-name hide', 'data-name': '', text: ui.comboName(v.combo.name) });
    var tiles = abilityTiles(v.abilities, { delta: false });
    tiles.classList.add('hide');
    var jitter = el('p', { class: 'note hide', text: '型：' + v.combo.label + '（能力に揺れが付きました）' });
    root.appendChild(
      el('div', { class: 'screen form-done' }, [
        bar(v, '結成'),
        el('p', { class: 'prompt', text: 'コンビ名' }),
        el('div', { class: 'name-reels' }, [upper, lower]),
        name,
        jitter,
        tiles,
        el('p', { class: 'note', text: '決勝に進めば、出番は ' + v.order + '番目' }),
        actions([primaryButton(roundLabel(Dopa.config.firstRound) + 'へ', function () { ui.go({ type: 'next' }); })]),
      ]),
    );
    var cfg = Dopa.config.names;
    var up = ev ? ev.upper : v.combo.upper;
    var low = ev ? ev.lower : v.combo.lower;
    if (ui.params && ui.params.name === 'long') {
      var full = ui.comboName(v.combo.name);
      up = full.slice(0, Math.ceil(full.length / 2));
      low = full.slice(Math.ceil(full.length / 2));
    }
    anim.spin(upper, cfg.upper);
    anim.spin(lower, cfg.lower);
    anim.add(T.reel, function () { anim.stop(upper, up); });
    anim.add(T.reelGap, function () { anim.stop(lower, low); });
    anim.add(T.pause, function () {
      name.classList.remove('hide');
      jitter.classList.remove('hide');
      tiles.classList.remove('hide');
      ui.buzz(20);
    });
  }

  // ---------------------------------------------------------------------
  // practice（ネタ合わせ）
  // ---------------------------------------------------------------------
  function cardDesc(c) {
    var mult = c.mult !== 1 ? ' ×' + c.mult : '';
    if (c.target === 'all') return '3つとも伸ばす' + mult;
    if (c.target === 'lowest') return 'いちばん低い' + c.abilityLabels.join('・') + 'を伸ばす' + mult;
    return c.abilityLabels.join('・') + 'を伸ばす' + mult;
  }

  R.practice = function (root) {
    var v = view();
    var extra = null;
    if (v.round.kind === 'final' && v.final) extra = topList('暫定の上位' + v.final.advance + '組', v.final.top, { cls: 'compact' });
    if (v.round.kind === 'vote' && v.vote) {
      extra = topList('最終決戦の3組（決勝の点）', v.vote.entries.map(function (e, i) { return { rank: i + 1, name: e.name, me: e.me, total: e.finalTotal }; }), { cls: 'compact' });
    }
    root.appendChild(
      el('div', { class: 'screen practice' }, [
        bar(v, v.round.label + 'の前'),
        abilityTiles(v.abilities),
        roundInfo(v),
        likes(v),
        outlook(v),
        extra,
        actions([el('p', { class: 'prompt', text: 'ネタ合わせ：札を1枚えらぶ' })].concat(v.cards.map(function (c) {
          return el('button', {
            type: 'button',
            class: 'card card-' + c.key,
            'data-card': String(c.index),
            onclick: function () { ui.go({ type: 'pick', index: c.index }); },
          }, [
            el('span', { class: 'card-name', 'data-nowrap': true, text: c.label }),
            el('span', { class: 'card-desc', text: cardDesc(c) }),
          ]);
        }))),
      ]),
    );
  };

  // ---------------------------------------------------------------------
  // stage（舞台）
  // ---------------------------------------------------------------------
  function perfLabels() {
    return Dopa.config.performReel.tiers.map(function (t) { return t.label; });
  }

  function perfText(perf) {
    return perf.label + ' ' + (perf.delta > 0 ? '+' : perf.delta < 0 ? '−' : '±') + Math.abs(perf.delta);
  }

  // 出来のリール
  function perfReel(perf) {
    var node = el('span', { class: 'reel perf-reel', 'data-nowrap': true, text: perf ? perfText(perf) : '？' });
    return { node: node, row: el('div', { class: 'perf' }, [el('span', { class: 'perf-title', 'data-nowrap': true, text: '出来' }), node]) };
  }

  function stopPerf(reel, perf) {
    anim.spin(reel.node, perfLabels());
    anim.add(T.reel, function () {
      anim.stop(reel.node, perfText(perf));
      reel.node.classList.add('tier-' + perf.tier);
    });
  }

  function nextButton(v) {
    var next = v.stage.next;
    var label = next === 'end' || !next ? '結果へ' : roundLabel(next) + 'へ';
    return primaryButton(label, function () { ui.go({ type: 'next' }); });
  }

  R.stage = function (root) {
    var v = view();
    if (!v.performed) return stageReady(root, v);
    if (v.round.kind === 'final') return stageFinal(root, v);
    if (v.round.kind === 'vote') return stageVote(root, v);
    return stagePrelim(root, v);
  };

  // 披露の前：選んだ札の伸びのリールを止めて見せる
  function stageReady(root, v) {
    var picked = findEvent('cardPicked');
    var growth = app.events.filter(function (e) { return e.type === 'growthReel'; });
    var tiles = abilityTiles(v.abilities);
    var rows = growth.map(function (g) {
      var reel = el('span', { class: 'reel grow-reel', 'data-nowrap': true, text: '？' });
      var gain = el('span', { class: 'g-gain', 'data-nowrap': true, text: '' });
      return { g: g, reel: reel, gain: gain, row: el('li', { class: 'grow' }, [el('span', { class: 'g-label', 'data-nowrap': true, text: g.abilityLabel }), reel, gain]) };
    });
    var growBox = picked
      ? el('div', { class: 'growth' }, [
          el('p', { class: 'board-title', text: 'ネタ合わせ：' + picked.label }),
          el('ul', { class: 'grows' }, rows.map(function (r) { return r.row; })),
        ])
      : null;
    var reel = perfReel(null);
    var extra = null;
    if (v.round.kind === 'final') extra = topList('暫定の上位' + v.final.advance + '組', v.final.top, { cls: 'compact' });
    if (v.round.kind === 'vote') extra = topList('最終決戦の3組（決勝の点）', v.vote.entries.map(function (e, i) { return { rank: i + 1, name: e.name, me: e.me, total: e.finalTotal }; }), { cls: 'compact' });
    root.appendChild(
      el('div', { class: 'screen stage ready' }, [
        bar(v, v.round.label),
        growBox,
        tiles,
        roundInfo(v),
        likes(v),
        extra,
        outlook(v),
        reel.row,
        actions([primaryButton('ネタを披露', function () { ui.go({ type: 'perform' }); })]),
      ]),
    );
    // 伸びのリール：演出の前は伸びる前の値で見せ、止まったら伸びた値にする
    var tierLabels = Dopa.config.growthReel.tiers.map(function (t) { return t.label; });
    rows.forEach(function (r) {
      if (app.live) setTile(root, r.g.ability, r.g.before, r.g.rankBefore);
      anim.spin(r.reel, tierLabels);
    });
    rows.forEach(function (r, i) {
      anim.add(i === 0 ? T.reel : T.reelGap, function () {
        anim.stop(r.reel, r.g.tierLabel);
        r.reel.classList.add('tier-' + r.g.tier);
        r.gain.textContent = '+' + r.g.growth + (r.g.rankUp ? ' ' + r.g.rankBefore + '→' + r.g.rankAfter : '');
        setTile(root, r.g.ability, r.g.after, r.g.rankAfter);
        if (r.g.tier === 'huge' || r.g.tier === 'dopa') ui.buzz(40);
      });
    });
  }

  // 予選・敗者復活戦の披露のあと
  function stagePrelim(root, v) {
    var s = v.stage;
    var reel = perfReel(null);
    var score = el('b', { class: 'score-num', text: '？' });
    var verdictText;
    var verdictCls;
    if (s.passed) {
      verdictText = '通過！ 次は' + roundLabel(s.next);
      verdictCls = 'pass';
    } else if (s.next === 'revival') {
      verdictText = 'あと' + s.short + '点… 敗者復活戦へ';
      verdictCls = 'miss';
    } else {
      verdictText = 'あと' + s.short + '点で敗退';
      verdictCls = 'miss';
    }
    var verdict = el('p', { class: 'verdict hide ' + verdictCls, 'data-verdict': s.passed ? 'pass' : 'miss', text: verdictText });
    var reveal = findEvent('judgeRevealed');
    var revealNote = reveal ? el('p', { class: 'note reveal hide', text: reveal.title + 'の好みが分かった：' + reveal.likeLabel }) : null;
    root.appendChild(
      el('div', { class: 'screen stage prelim' }, [
        bar(v, s.round ? roundLabel(s.round) : v.round.label),
        abilityTiles(v.abilities),
        el('div', { class: 'scoreboard' }, [
          el('div', { class: 'sb-cell' }, [el('span', { class: 'sb-label', text: 'ボーダー' }), el('b', { class: 'border-num', text: String(s.border) })]),
          el('div', { class: 'sb-cell me' }, [el('span', { class: 'sb-label', text: '点数' }), score]),
        ]),
        reel.row,
        el('p', { class: 'formula' }, ['地力 ' + s.base + ' ＋ 出来 ' + (s.perf.delta >= 0 ? '+' : '−') + Math.abs(s.perf.delta) + ' ＝ ' + s.score + '点']),
        verdict,
        revealNote,
        actions([nextButton(v)]),
      ]),
    );
    stopPerf(reel, s.perf);
    anim.add(T.pause, function () {
      score.textContent = String(s.score);
      verdict.classList.remove('hide');
      if (revealNote) revealNote.classList.remove('hide');
      ui.buzz(s.passed ? [30, 40, 30] : 60);
    });
  }

  // 決勝の披露のあと：審査員7人の点数リールが1人ずつ止まり、合計が数え上がる
  function stageFinal(root, v) {
    var f = v.final;
    var board = findEvent('finalBoard');
    var reel = perfReel(null);
    var cells = f.scores.map(function (sc) {
      var num = el('b', { class: 'j-score reel', text: '？' });
      return {
        sc: sc,
        num: num,
        node: el('li', { class: 'judge' }, [
          el('span', { class: 'j-head' }, [
            el('span', { class: 'j-title', 'data-nowrap': true, text: sc.title }),
            el('span', { class: 'j-like like-' + sc.like, 'data-nowrap': true, text: sc.likeLabel }),
          ]),
          num,
        ]),
      };
    });
    var total = el('b', { class: 'total-num', text: '0' });
    var boardBox = el('div', { class: 'board-slot' });
    var verdict = el('p', {
      class: 'verdict hide ' + (f.advanced ? 'pass' : 'miss'),
      'data-verdict': f.advanced ? 'pass' : 'miss',
      text: f.advanced ? f.rank + '位！ 最終決戦へ' : f.rank + '位　あと' + f.short + '点で最終決戦',
    });
    root.appendChild(
      el('div', { class: 'screen stage final' }, [
        bar(v, v.round.label),
        reel.row,
        el('ul', { class: 'judges' }, cells.map(function (c) { return c.node; })),
        el('p', { class: 'total' }, ['合計 ', total, '点']),
        boardBox,
        verdict,
        actions([nextButton(v)]),
      ]),
    );
    var setBoard = function (node) {
      boardBox.textContent = '';
      boardBox.appendChild(node);
    };
    // 演出の途中は、自分より先の組までの暫定の上位3組
    if (board && app.live) setBoard(topList('暫定の上位' + f.advance + '組', board.provisionalBefore));
    stopPerf(reel, f.perf);
    var sum = 0;
    var scoreLabels = [];
    for (var n = Dopa.config.final.min; n <= Dopa.config.final.max; n++) scoreLabels.push(String(n));
    cells.forEach(function (c) { anim.spin(c.num, scoreLabels); });
    cells.forEach(function (c) {
      anim.add(T.judge, function () {
        anim.stop(c.num, String(c.sc.score));
        sum += c.sc.score;
        total.textContent = String(sum);
      });
    });
    anim.add(T.pause, function () {
      total.textContent = String(f.total);
      if (board && app.live) setBoard(topList('暫定の上位' + f.advance + '組', board.provisionalWithMe));
    });
    anim.add(T.pause * 2, function () {
      var rows = board ? board.standings : f.board.slice().sort(function (a, b) { return a.rank - b.rank; });
      var list = topList('決勝の順位（上位' + f.advance + '組が最終決戦へ）', rows, { cls: 'standings scroll' });
      setBoard(list);
      verdict.classList.remove('hide');
      ui.buzz(f.advanced ? [30, 40, 30] : 60);
    });
  }

  // 最終決戦の披露のあと：7票が1票ずつ開く
  function stageVote(root, v) {
    var vt = v.vote;
    var reel = perfReel(null);
    var counts = vt.entries.map(function () { return 0; });
    var countNodes = vt.entries.map(function () { return el('b', { class: 'v-count', text: '0' }); });
    var entryRows = vt.entries.map(function (e, i) {
      return el('li', { class: 'row two-col' + (e.me ? ' me' : ''), 'data-entry': String(i) }, [
        el('span', { class: 'r-name', 'data-name': 'clip', text: e.me ? ui.comboName(e.name) : e.name }),
        el('span', { class: 'r-score' }, [countNodes[i], '票']),
      ]);
    });
    var voteCells = vt.votes.map(function (vo) {
      var to = el('span', { class: 'v-to', 'data-name': 'clip', text: '？' });
      return {
        vo: vo,
        to: to,
        node: el('li', { class: 'ballot' + (vo.toMe ? ' to-me' : '') }, [el('span', { class: 'j-title', 'data-nowrap': true, text: vo.title }), to]),
      };
    });
    var won = vt.place === 1;
    var verdict = el('p', {
      class: 'verdict hide ' + (won ? 'pass win' : 'miss'),
      'data-verdict': won ? 'pass' : 'miss',
      text: won ? '優勝！ ' + vt.myVotes + '票' : Dopa.config.text.placeLabel[vt.place - 1] + '（' + vt.myVotes + '票）',
    });
    root.appendChild(
      el('div', { class: 'screen stage vote' }, [
        bar(v, v.round.label),
        reel.row,
        el('div', { class: 'board' }, [el('p', { class: 'board-title', text: '票' }), el('ol', { class: 'rows' }, entryRows)]),
        el('ul', { class: 'ballots' }, voteCells.map(function (c) { return c.node; })),
        verdict,
        actions([nextButton(v)]),
      ]),
    );
    stopPerf(reel, vt.perf);
    voteCells.forEach(function (c) {
      anim.add(T.vote, function () {
        c.to.textContent = c.vo.toMe ? ui.comboName(c.vo.toName) : c.vo.toName;
        c.node.classList.add('open');
        counts[c.vo.to] += 1;
        countNodes[c.vo.to].textContent = String(counts[c.vo.to]);
        if (c.vo.toMe) ui.buzz(15);
      });
    });
    anim.add(T.pause, function () {
      vt.entries.forEach(function (e, i) { countNodes[i].textContent = String(e.votes); });
      verdict.classList.remove('hide');
      ui.buzz(won ? [40, 60, 40, 60, 80] : 60);
    });
  }

  // ---------------------------------------------------------------------
  // result
  // ---------------------------------------------------------------------
  function copyText(text, status, area) {
    var fallback = function () {
      try {
        area.focus();
        area.select();
      } catch (e) {
        /* 選べなくてもよい */
      }
      status.textContent = 'コピーできませんでした。文面を長押しして選んでください';
    };
    try {
      var nav = globalThis.navigator;
      if (nav && nav.clipboard && typeof nav.clipboard.writeText === 'function') {
        nav.clipboard.writeText(text).then(function () {
          status.textContent = 'コピーしました';
        }, fallback);
        return;
      }
    } catch (e) {
      /* 下で選ぶ */
    }
    fallback();
  }

  R.result = function (root) {
    var v = view();
    var r = v.result;
    var head = r.won ? '優勝！' : r.reachedLabel;
    var scoreLine = r.scoreKind === 'final'
      ? (r.votes !== null && r.votes !== undefined ? '最終決戦 ' + r.votes + '票／' : '') + '決勝 ' + r.score + '点'
      : '最高 ' + r.score + '点' + (r.short ? '（あと' + r.short + '点）' : '');
    var status = el('p', { class: 'copy-status', 'aria-live': 'polite', text: '' });
    var area = el('textarea', { class: 'share', readonly: true, rows: '4', 'aria-label': '結果の文面', text: r.shareText });
    root.appendChild(
      el('div', { class: 'screen result' }, [
        el('h2', { class: r.won ? 'win' : 'lose', 'data-won': r.won ? '1' : '0', text: head }),
        el('p', { class: 'big-name', 'data-name': '', text: ui.comboName(r.name) }),
        el('p', { class: 'note', text: r.comboLabel + '・' + r.modeLabel + '　' + scoreLine }),
        el('div', { class: 'scroll body' }, [
          r.unlocks.length
            ? el('div', { class: 'unlocks' }, r.unlocks.map(function (u) { return el('p', { class: 'unlock', text: '新しい型「' + u.label + '」を解放！' }); }))
            : null,
          el('ol', { class: 'history' }, v.history.map(function (h) {
            var detail = h.kind === 'prelim' ? h.score + '点／ボーダー' + h.border : h.kind === 'final' ? h.score + '点' : h.score + '票';
            return el('li', { class: 'h-row ' + (h.passed ? 'ok' : 'ng') }, [
              el('span', { class: 'h-label', 'data-nowrap': true, text: h.label }),
              el('span', { class: 'h-detail', 'data-nowrap': true, text: detail }),
              el('span', { class: 'h-mark', 'data-nowrap': true, text: h.passed ? '通過' : h.short ? 'あと' + h.short : '—' }),
            ]);
          })),
          area,
          el('div', { class: 'copy-row' }, [button('文面をコピー', function () { copyText(r.shareText, status, area); }, 'sub-btn'), status]),
        ]),
        actions([
          el('div', { class: 'two' }, [
            button('タイトルへ', function () { ui.closeResult(); ui.show('title'); }, 'sub-btn'),
            button('名鑑', function () { ui.closeResult(); ui.show('book'); }, 'sub-btn'),
          ]),
          primaryButton('もう一度', function () { ui.closeResult(); ui.startTournament(); }),
        ]),
      ]),
    );
  };

  // ---------------------------------------------------------------------
  // book（名鑑）
  // ---------------------------------------------------------------------
  R.book = function (root) {
    var p = app.profile || Dopa.save.empty();
    var list = p.records.length
      ? el('ol', { class: 'records' }, p.records.map(function (rec) {
          return el('li', { class: 'record' + (rec.won ? ' won' : '') }, [
            el('span', { class: 'rec-no', 'data-nowrap': true, text: 'No.' + rec.no }),
            el('span', { class: 'rec-name', 'data-name': 'clip', text: rec.name }),
            el('span', { class: 'rec-reached', 'data-nowrap': true, text: rec.reachedLabel }),
            el('span', { class: 'rec-sub', 'data-nowrap': true, text: rec.comboLabel + '・' + rec.modeLabel }),
            el('span', { class: 'rec-score', 'data-nowrap': true, text: rec.score === null || rec.score === undefined ? '—' : (rec.scoreKind === 'final' ? '決勝 ' : '予選 ') + rec.score + '点' }),
          ]);
        }))
      : el('p', { class: 'empty', text: 'まだ記録がありません。結成して大会に出よう' });
    root.appendChild(
      el('div', { class: 'screen book' }, [
        el('h2', { text: '名鑑' }),
        el('div', { class: 'stats grid' }, [
          el('span', { class: 'stat' }, ['出場 ', el('b', { 'data-stat': 'played', text: String(p.played) }), '回']),
          el('span', { class: 'stat' }, ['優勝 ', el('b', { 'data-stat': 'wins', text: String(p.wins) }), '回']),
          el('span', { class: 'stat' }, ['決勝進出 ', el('b', { text: String(p.finals) }), '回']),
          el('span', { class: 'stat' }, ['最高 決勝 ', el('b', { text: p.best === null ? '—' : String(p.best) }), '・予選 ', el('b', { text: p.bestPrelim === null ? '—' : String(p.bestPrelim) })]),
        ]),
        el('div', { class: 'scroll body' }, [list]),
        actions([primaryButton('タイトルへ', function () { ui.show('title'); })]),
      ]),
    );
  };
})();
