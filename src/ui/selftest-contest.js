// 画面ごとの自己テスト（T-423：stage・lineup・final・vote、T-424：yearEnd・ending・result・book と、3通りの終わり方の通しプレイ）。
// 検査用の1枚 dist/index.test.html にだけ入る。動かす項目（【動き】）は、最後に見本を開き直して元の見た目に戻す。
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;
  var app = ui.app;

  function text(node) {
    return (node && node.textContent) || '';
  }
  function q(ctx, sel) {
    return ctx.root.querySelector(sel);
  }
  function qa(ctx, sel) {
    return Array.prototype.slice.call(ctx.root.querySelectorAll(sel));
  }
  function root() {
    return document.getElementById('app');
  }
  function screenNow() {
    return root().getAttribute('data-screen');
  }
  function restore(ctx) {
    var p = ctx.params || {};
    ui.reopen(p.screen || 'title', p.preset || null);
  }
  function lowestButton(ctx) {
    var low = null;
    qa(ctx, 'button').forEach(function (b) {
      if (b.disabled || b.closest('[data-overlay]') || b.closest('.scroll')) return;
      var r = b.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return;
      if (!low || r.bottom > low.r.bottom) low = { b: b, r: r };
    });
    return low ? low.b : null;
  }
  function missing(hay, list) {
    return list.filter(function (s) { return s !== null && s !== undefined && hay.indexOf(String(s)) < 0; });
  }
  function result(miss, detail) {
    return miss.length ? miss.join('・') : { ok: true, detail: detail };
  }
  // いちばん下が主ボタンで、文字がエンジンの主ボタンの label と同じ
  function primaryAtBottom(ctx) {
    var low = lowestButton(ctx);
    var a = app.view ? app.view.actions.filter(function (x) { return x.primary; })[0] : null;
    if (!low || !low.hasAttribute('data-primary')) return 'いちばん下が主ボタンでない';
    if (a && text(low).indexOf(a.label) < 0) return '主ボタンの文字が「' + a.label + '」でない：' + text(low);
    return { ok: true, detail: 'いちばん下は「' + text(low).slice(0, 20) + '」' };
  }
  // 演出の見た目を本番の遊びにして描き直し、途中で押すと1回で最後まで出るか（相手の組の演出を飛ばせるか）
  function skipCheck(ctx, screen, check) {
    var live = app.live;
    app.live = true;
    try {
      ui.show(screen);
      if (!ui.anim.running()) return '演出が動いていない';
      var mid = check(true);
      if (mid !== true) return '演出の途中の見た目：' + mid;
      root().querySelector('.screen').click();
      if (ui.anim.running()) return '1回押しても演出が終わらない';
      var end = check(false);
      if (end !== true) return '押したあとの見た目：' + end;
      var p = root().querySelector('[data-primary]');
      if (!p || p.closest('.hide')) return '押したあとに主ボタンが見えない';
      return { ok: true, detail: '途中で1回押して最後まで出た' };
    } finally {
      ui.anim.flush();
      app.live = live;
      restore(ctx);
    }
  }

  // ---------------------------------------------------------------------
  // stage
  // ---------------------------------------------------------------------
  ui.registerSelfTest('stage：ラウンド・きまり・見込み（披露の前）、出来・点・ボーダーか順位・通過か（披露のあと）・順位表・今年の審査員が view と合う', function (ctx) {
    var s = app.view.stage;
    var t = text(ctx.root);
    var miss = missing(t, [s.roundLabel, s.rule]);
    if (!s.result) {
      if (s.outlook) miss = miss.concat(missing(t, [s.outlook.text]));
      if (s.field && qa(ctx, '[data-field]').length !== s.field.length) miss.push('顔ぶれの数');
    } else {
      var r = s.result;
      miss = miss.concat(missing(t, [r.perform.label, r.resultLabel]));
      if (text(q(ctx, '[data-score]')).indexOf(String(r.score)) < 0) miss.push('点');
      if (s.round === 'qf') miss = miss.concat(missing(t, [r.shortText, 'ボーダー ' + r.border]));
      else miss = miss.concat(missing(t, [r.rankLabel]));
      if (r.ranking) {
        var rows = qa(ctx, '[data-rank-row]');
        if (rows.length !== r.ranking.length) miss.push('順位表の行の数 ' + rows.length + '/' + r.ranking.length);
        else r.ranking.forEach(function (x, i) { if (text(rows[i]).indexOf(x.name) < 0) miss.push('順位表 ' + x.rank + '位'); });
      }
      if (s.panel) {
        var keys = qa(ctx, '[data-panel] [data-judge]').map(function (n) { return n.getAttribute('data-judge'); });
        s.panel.judges.forEach(function (j) { if (keys.indexOf(j.key) < 0) miss.push('審査員 ' + j.name); });
      }
    }
    return result(miss, s.roundLabel + (s.result ? '・' + s.result.score + '点・' + s.result.resultLabel : '・披露の前'));
  }, { screen: 'stage' });

  ui.registerSelfTest('stage：主ボタン（エンジンの文字）がいちばん下', primaryAtBottom, { screen: 'stage' });

  ui.registerSelfTest('stage【動き】：披露する → 点が出る、通過・敗退のあとは次の局面へ進む', function (ctx) {
    try {
      var guard = 0;
      while (app.view && app.view.phase === 'stage' && guard++ < 6) root().querySelector('[data-primary]').click();
      var ph = app.view ? app.view.phase : screenNow();
      return ['lineup', 'yearEnd', 'stage'].indexOf(ph) >= 0 ? { ok: true, detail: '→ ' + ph } : '思わない局面：' + ph;
    } finally {
      restore(ctx);
    }
  }, { screen: 'stage' });

  ui.registerSelfTest('stage【動き】：出来のリールと点の演出は、押すと1回で最後まで出る', function (ctx) {
    if (!app.view.stage.result) return { ok: true, detail: '披露の前（演出なし）' };
    var ev = app.events;
    if (!ev.some(function (e) { return e.type === 'stagePerformed'; })) return { ok: true, detail: '演出のイベントなし' };
    return skipCheck(ctx, 'stage', function (mid) {
      var v = root().querySelector('[data-verdict]');
      if (mid) return v && v.closest('.hide') ? true : '途中なのに結果が見えている';
      return v && !v.closest('.hide') ? true : '結果が見えない';
    });
  }, { screen: 'stage' });

  // ---------------------------------------------------------------------
  // lineup
  // ---------------------------------------------------------------------
  ui.registerSelfTest('lineup：10組（印・名前・芸風・結成何年目・決勝何回目・二つ名・自分の印・敗者復活の枠）と今年の審査員7人（好み・縁）が view と合う', function (ctx) {
    var l = app.view.lineup;
    var rows = qa(ctx, '[data-entry]');
    var miss = [];
    if (rows.length !== l.entries.length) miss.push('組の数 ' + rows.length);
    l.entries.forEach(function (e, i) {
      var t = text(rows[i]);
      miss = miss.concat(missing(t, [e.name, e.mark, e.markLabel, e.styleLabel, e.yearLabel, e.finalsLabel, e.nicknameLabel, e.meLabel, e.note]).map(function (m) { return (i + 1) + '行目の' + m; }));
    });
    var js = qa(ctx, '.lj[data-judge]');
    if (js.length !== l.judges.length) miss.push('審査員の数 ' + js.length);
    l.judges.forEach(function (j, i) {
      var t = text(js[i]);
      miss = miss.concat(missing(t, [j.name, '縁 ' + j.bond, j.likeStyle.label]).map(function (m) { return j.key + 'の' + m; }));
    });
    return result(miss, l.entries.length + '組・審査員' + l.judges.length + '人');
  }, { screen: 'lineup' });

  ui.registerSelfTest('lineup：一覧の枠だけが縦スクロール（Q-17）で、ネタの順番の主ボタンがいちばん下', function (ctx) {
    var sc = qa(ctx, '[data-allow-scroll]');
    if (sc.length !== 1 || !sc[0].classList.contains('lineup-list')) return 'data-allow-scroll が一覧の枠だけでない';
    if (qa(ctx, '[data-order]').length !== app.view.actions.filter(function (a) { return a.type === 'order'; }).length) return 'ネタの順番のボタンの数';
    return primaryAtBottom(ctx);
  }, { screen: 'lineup' });

  ui.registerSelfTest('lineup【動き】：審査員を押すと補足ウィンドウが開き、閉じると戻る。ネタを選ぶと決勝へ', function (ctx) {
    try {
      var j = q(ctx, '.lj[data-judge]');
      j.click();
      var pop = root().querySelector('[data-judge-popup]');
      if (!pop || pop.getAttribute('data-judge-popup') !== j.getAttribute('data-judge')) return '補足ウィンドウが開かない';
      pop.querySelector('[data-close]').click();
      if (root().querySelector('[data-overlay]') || screenNow() !== 'lineup') return '閉じても戻らない';
      root().querySelector('[data-primary]').click();
      return screenNow() === 'final' ? { ok: true, detail: '補足を開いて閉じ、鉄板で決勝へ' } : '決勝へ進まない：' + screenNow();
    } finally {
      restore(ctx);
    }
  }, { screen: 'lineup' });

  // ---------------------------------------------------------------------
  // final
  // ---------------------------------------------------------------------
  function finalMatches(ctx) {
    var f = app.view.final;
    var miss = [];
    var rows = qa(ctx, '[data-slot]');
    if (rows.length !== f.order.length) return ['出番の行の数 ' + rows.length];
    f.order.forEach(function (o, i) {
      var t = text(rows[i]);
      if (o.performed) miss = miss.concat(missing(t, [o.slotLabel, o.name, o.total + '点', o.rank + '位']).map(function (m) { return o.slotLabel + 'の' + m; }));
      else if (/\d+点/.test(t)) miss.push(o.slotLabel + '（披露の前）に点が出ている');
    });
    var st = qa(ctx, '[data-standing]');
    f.standings.forEach(function (s, i) {
      if (text(st[i]).indexOf(s.name) < 0 || text(st[i]).indexOf(s.total + '点') < 0) miss.push('暫定' + (i + 1) + '位');
    });
    if (f.me.gapText && text(ctx.root).indexOf(f.me.gapText) < 0) miss.push(f.me.gapText);
    if (f.me.performed) {
      f.me.scores.forEach(function (s) {
        var cell = q(ctx, '[data-now] [data-score-judge="' + s.judge + '"] .sv');
        if (!cell || text(cell) !== String(s.score)) miss.push(s.judgeDisplay + 'の点');
      });
      if (!q(ctx, '[data-now] .sx')) miss.push('自分の点の縁の内訳');
    }
    if (f.result && text(ctx.root).indexOf(f.result.resultLabel) < 0) miss.push(f.result.resultLabel);
    return miss;
  }

  ui.registerSelfTest('final：出番の順の10組（披露した組の点と順位。披露の前は点なし）・暫定の上位3組・自分の7人の点と縁・「あと◯点」が view と合う', function (ctx) {
    var f = app.view.final;
    return result(finalMatches(ctx), f.shown + '組が披露・' + (f.me.gapText || ''));
  }, { screen: 'final' });

  ui.registerSelfTest('final：自分の組の7人の点の内訳（縁 ±◯・好み／苦手。D-016 (2)）が view の affinity と合う', function (ctx) {
    var f = app.view.final;
    if (!f.me.performed) return { ok: true, detail: '自分の披露の前（内訳はまだない）' };
    var miss = [];
    var n = 0;
    f.me.scores.forEach(function (s) {
      var a = s.affinity;
      if (!a) return miss.push(s.judgeDisplay + 'の内訳が view にない');
      var cell = q(ctx, '[data-now] [data-score-judge="' + s.judge + '"]');
      if (!cell) return miss.push(s.judgeDisplay + 'の枠');
      var bond = a.items.filter(function (x) { return x.key === 'bond'; })[0];
      var style = a.items.filter(function (x) { return x.key === 'style'; })[0];
      var b = cell.querySelector('[data-aff-bond]');
      if (!b || b.getAttribute('data-aff-bond') !== (bond ? bond.label : '') || (bond && text(b) !== bond.label)) miss.push(s.judgeDisplay + 'の縁');
      var st = cell.querySelector('[data-aff-style]');
      if (style ? !st || text(st) !== style.label : !!st) miss.push(s.judgeDisplay + 'の好み・苦手');
      n += a.items.length;
    });
    return result(miss, '7人・内訳 ' + n + '項');
  }, { screen: 'final' });

  ui.registerSelfTest('final：主ボタン（エンジンの文字）がいちばん下', primaryAtBottom, { screen: 'final' });

  ui.registerSelfTest('final【動き】：相手の組の演出（7人の点・暫定の上位3組の入れ替わり）は、押すと1回で最後まで出る', function (ctx) {
    var scored = app.events.filter(function (e) { return e.type === 'finalScored'; });
    if (!scored.length) return { ok: true, detail: '演出のイベントなし' };
    return skipCheck(ctx, 'final', function (mid) {
      if (mid) {
        // 途中：この操作で披露する組のうち、最後の組の点はまだ出ていない
        var last = scored[scored.length - 1].entry;
        var row = root().querySelector('[data-slot="' + last.slot + '"]');
        return row && text(row).indexOf(last.total + '点') < 0 ? true : '始まったばかりなのに最後の組の点が出ている';
      }
      var miss = finalMatches({ root: root() });
      return miss.length ? miss.join('・') : true;
    });
  }, { screen: 'final' });

  // 出番の一覧の「◯位」（披露済みの行）に同じ番号が2つないか。want（その時点の一覧：finalScored の order か前の view）があれば、
  // 1..n の番号で、want の順位と上位の印に合うか
  function finalRankRows(want) {
    var rows = Array.prototype.slice.call(root().querySelectorAll('.orows [data-slot]'));
    var ranks = [];
    var miss = [];
    rows.forEach(function (r) {
      var m = /^(\d+)位$/.exec(text(r.querySelector('.or')));
      if (!m) return;
      var n = Number(m[1]);
      if (ranks.indexOf(n) >= 0) miss.push(n + '位が2つ');
      ranks.push(n);
      var w = want ? want[Number(r.getAttribute('data-slot')) - 1] : null;
      if (w && w.rank !== n) miss.push(w.slotLabel + 'が' + n + '位（' + w.rank + '位のはず）');
      if (w && r.classList.contains('top') !== !!w.inTop) miss.push(w.slotLabel + 'の上位の印');
    });
    if (want && want.filter(function (o) { return o.performed; }).length !== ranks.length) miss.push('披露済みの行の数 ' + ranks.length);
    return { n: ranks.length, miss: miss };
  }
  // 演出を1段ずつ進め、段ごとに出番の一覧の「◯位」を確かめる。wantOf(披露済みの行の数) はその時点の一覧（分からなければ null）
  function stepRanks(wantOf) {
    var steps = 0;
    var checked = 0;
    for (var guard = 0; guard < 500; guard++) {
      var n = finalRankRows(null).n;
      var want = wantOf(n);
      var r = finalRankRows(want);
      if (r.miss.length) return { error: steps + '段目のあと：' + r.miss.join('・') };
      if (want) checked++;
      if (!ui.anim.running() || !ui.anim.step()) break;
      steps++;
    }
    return { steps: steps, checked: checked };
  }
  function orderByCount(events) {
    var by = {};
    events.forEach(function (e) {
      if (e.type === 'finalScored' && e.order) by[e.order.filter(function (o) { return o.performed; }).length] = e.order;
      if (e.type === 'finalDrawn' && e.order) by[0] = e.order;
    });
    return by;
  }

  ui.registerSelfTest('final【動き】：演出の途中（合計が出るたび）も、出番の一覧の「◯位」に同じ番号が2つ出ず、その時点の順位（finalScored の order）と合う（D-031）', function (ctx) {
    var live = app.live;
    var detail = [];
    try {
      // (1) この見本の演出を描き直して、1段ずつ見る（見本は前の view がないので、はじめの段は重なりだけを見る）
      var scored = app.events.filter(function (e) { return e.type === 'finalScored'; });
      if (scored.length) {
        var by = orderByCount(app.events);
        app.live = true;
        ui.show('final');
        if (!ui.anim.running()) return '演出が動いていない';
        var a = stepRanks(function (n) { return by[n] || null; });
        if (a.error) return '見本の演出：' + a.error;
        var end = finalRankRows(app.view.final.order);
        if (end.miss.length) return '見本の演出のあと：' + end.miss.join('・');
        detail.push('見本の演出 ' + scored.length + '組・' + a.steps + '段・順位を見た段 ' + a.checked);
        ui.anim.flush();
        app.live = live;
        restore(ctx);
      }
      // (2) 自分の披露の前なら、本番と同じに押して披露し、自分と後の組の演出を1段ずつ見る（はじめの段は前の view と合う）
      var perform = app.view.actions.filter(function (x) { return x.type === 'perform'; })[0];
      if (perform) {
        app.live = true;
        root().querySelector('[data-primary]').click();
        if (!ui.anim.running()) return '披露の演出が動いていない';
        var prev = app.prevView && app.prevView.phase === 'final' ? app.prevView.final.order : null;
        var by2 = orderByCount(app.events);
        if (prev) by2[prev.filter(function (o) { return o.performed; }).length] = prev;
        var b = stepRanks(function (n) { return by2[n] || null; });
        if (b.error) return '披露の演出：' + b.error;
        var end2 = finalRankRows(app.view.final.order);
        if (end2.miss.length) return '披露の演出のあと：' + end2.miss.join('・');
        detail.push('披露の演出 ' + app.events.filter(function (e) { return e.type === 'finalScored'; }).length + '組・' + b.steps + '段・順位を見た段 ' + b.checked);
      }
      return detail.length ? { ok: true, detail: detail.join('／') } : { ok: true, detail: '演出のイベントなし' };
    } finally {
      ui.anim.flush();
      app.live = live;
      restore(ctx);
    }
  }, { screen: 'final' });

  ui.registerSelfTest('final【動き】：披露・次へで、最終決戦か年末へ進む', function (ctx) {
    try {
      var guard = 0;
      while (app.view && app.view.phase === 'final' && guard++ < 4) root().querySelector('[data-primary]').click();
      var ph = app.view ? app.view.phase : null;
      return ph === 'vote' || ph === 'yearEnd' ? { ok: true, detail: '→ ' + ph } : '進まない：' + ph;
    } finally {
      restore(ctx);
    }
  }, { screen: 'final' });

  // ---------------------------------------------------------------------
  // vote
  // ---------------------------------------------------------------------
  ui.registerSelfTest('vote：3組・7票（審査員の並び順）・票の数・優勝の文が view と合う', function (ctx) {
    var vv = app.view.vote;
    var miss = [];
    var gs = qa(ctx, '[data-group]');
    if (gs.length !== 3) miss.push('組の数 ' + gs.length);
    vv.groups.forEach(function (g, i) {
      var t = text(gs[i]);
      miss = miss.concat(missing(t, [g.name, g.finalTotal + '点']));
      if (g.performed) miss = miss.concat(missing(t, [g.votesLabel, g.perform.label]));
    });
    var cells = qa(ctx, '[data-vote-judge]');
    if (cells.length !== vv.judges.length) miss.push('審査員の数 ' + cells.length);
    if (vv.votes) vv.votes.forEach(function (x, i) { if (text(cells[i]).indexOf(x.name) < 0) miss.push(x.judgeDisplay + 'の票'); });
    if (vv.resultText) miss = miss.concat(missing(text(ctx.root), [vv.resultText, vv.me.placeLabel]));
    return result(miss, vv.resultText || '披露の前');
  }, { screen: 'vote' });

  ui.registerSelfTest('vote：3組の印（番号と色。D-016 (3)）が組と票でそろい、開いた票はどの組に入れたかを番号で示す', function (ctx) {
    var vv = app.view.vote;
    var miss = [];
    var gs = qa(ctx, '[data-group]');
    var colors = {};
    vv.groups.forEach(function (g, i) {
      var tag = gs[i] && gs[i].querySelector('[data-group-no]');
      if (!tag || text(tag) !== String(i + 1)) return miss.push(g.name + 'の番号');
      colors[i + 1] = getComputedStyle(tag).backgroundColor;
    });
    if (colors[1] === colors[2] || colors[2] === colors[3] || colors[1] === colors[3]) miss.push('3組の色が同じ');
    var cells = qa(ctx, '[data-vote-judge]');
    (vv.votes || []).forEach(function (x, i) {
      var no = 0;
      vv.groups.forEach(function (g, k) { if (g.id === x.id) no = k + 1; });
      var cell = cells[i];
      var tag = cell && cell.querySelector('[data-group-no]');
      if (!cell || cell.getAttribute('data-vote-group') !== String(no) || !tag || text(tag) !== String(no)) return miss.push(x.judgeDisplay + 'の票の番号');
      if (getComputedStyle(tag).backgroundColor !== colors[no]) miss.push(x.judgeDisplay + 'の票の色');
    });
    return result(miss, vv.votes ? '7票' : '披露の前');
  }, { screen: 'vote' });

  ui.registerSelfTest('vote：主ボタン（エンジンの文字）がいちばん下', primaryAtBottom, { screen: 'vote' });

  ui.registerSelfTest('vote【動き】：7票が1票ずつ開く演出は、押すと1回で最後まで出る', function (ctx) {
    if (!app.view.vote.votes || !app.events.some(function (e) { return e.type === 'votePerformed'; })) return { ok: true, detail: '披露の前（演出なし）' };
    var vv = app.view.vote;
    return skipCheck(ctx, 'vote', function (mid) {
      var cells = root().querySelectorAll('[data-vote-judge]');
      var opened = Array.prototype.filter.call(cells, function (c, i) { return text(c).indexOf(vv.votes[i].name) >= 0; }).length;
      if (mid) return opened < 7 ? true : '始まったばかりなのに7票が開いている';
      return opened === 7 ? true : '7票が開いていない：' + opened;
    });
  }, { screen: 'vote' });

  ui.registerSelfTest('vote【動き】：票が開ききるまで優勝の組の印（win）を出さない。開ききったら優勝の組にだけ付く（D-031 (3)）', function (ctx) {
    if (!app.view.vote.votes || !app.events.some(function (e) { return e.type === 'votePerformed'; })) return { ok: true, detail: '披露の前（演出なし）' };
    var vv = app.view.vote;
    var live = app.live;
    app.live = true;
    try {
      ui.show('vote');
      if (!ui.anim.running()) return '演出が動いていない';
      var steps = 0;
      for (var guard = 0; guard < 100 && ui.anim.running(); guard++) {
        var cells = root().querySelectorAll('[data-vote-judge]');
        var opened = Array.prototype.filter.call(cells, function (c, i) { return text(c).indexOf(vv.votes[i].name) >= 0; }).length;
        if (opened < vv.votes.length && root().querySelector('.vg.win')) return steps + '段目のあと（' + opened + '票）に優勝の印が出ている';
        if (!ui.anim.step()) break;
        steps++;
      }
      var win = Array.prototype.map.call(root().querySelectorAll('.vg.win'), function (n) { return n.getAttribute('data-group'); });
      var want = vv.groups.filter(function (g) { return g.place === 1 && g.performed; }).map(function (g) { return String(g.id); });
      if (win.join(',') !== want.join(',')) return '開ききったあとの優勝の印 ' + win.join(',') + '（' + want.join(',') + 'のはず）';
      return { ok: true, detail: steps + '段・優勝の印は最後だけ' };
    } finally {
      ui.anim.flush();
      app.live = live;
      restore(ctx);
    }
  }, { screen: 'vote' });

  ui.registerSelfTest('vote【動き】：披露・次へで年末へ進む', function (ctx) {
    try {
      var guard = 0;
      while (app.view && app.view.phase === 'vote' && guard++ < 4) root().querySelector('[data-primary]').click();
      return app.view && app.view.phase === 'yearEnd' ? { ok: true, detail: '→ yearEnd' } : '年末へ進まない';
    } finally {
      restore(ctx);
    }
  }, { screen: 'vote' });

  // ---------------------------------------------------------------------
  // yearEnd
  // ---------------------------------------------------------------------
  ui.registerSelfTest('yearEnd：到達・今年のラウンド・ニュース・縁の変化・知らせ・今年の審査員が view と合う', function (ctx) {
    var y = app.view.yearEnd;
    var t = text(ctx.root);
    var miss = missing(t, [y.reachLabel, y.notice ? y.notice.text : null]);
    var rs = qa(ctx, '[data-round]');
    if (rs.length !== y.rounds.length) miss.push('ラウンドの数');
    y.rounds.forEach(function (r, i) { miss = miss.concat(missing(text(rs[i]), [r.roundLabel, String(r.score), r.detail, r.resultLabel])); });
    y.news.forEach(function (n) { if (t.indexOf(n.text) < 0) miss.push('ニュース'); });
    y.bonds.forEach(function (b) { if (t.indexOf(b.before + '→' + b.after) < 0) miss.push(b.judgeDisplay + 'の縁'); });
    if (y.panel && qa(ctx, '[data-panel] [data-judge]').length !== y.panel.judges.length) miss.push('今年の審査員');
    return result(miss, y.reachLabel + '・ニュース' + y.news.length + '行');
  }, { screen: 'yearEnd' });

  ui.registerSelfTest('yearEnd：「続ける」が主ボタンでいちばん下、「解散する」は2回押しで上（10年目は解散なし）', function (ctx) {
    var hasDisband = app.view.actions.some(function (a) { return a.type === 'disband'; });
    var c = q(ctx, '[data-confirm]');
    if (hasDisband && (!c || text(c) !== '解散する')) return '「解散する」の2回押しがない';
    if (!hasDisband && c) return '10年目なのに2回押しがある';
    return primaryAtBottom(ctx);
  }, { screen: 'yearEnd' });

  ui.registerSelfTest('yearEnd【動き】：「解散する」は1回押しでは決まらず、2回押しで解散のその後の人生へ', function (ctx) {
    var c = q(ctx, '[data-confirm]');
    if (!c) return { ok: true, detail: '解散のボタンなし（10年目）' };
    try {
      c.click();
      if (screenNow() !== 'yearEnd' || app.view.phase !== 'yearEnd') return '1回押しで決まった';
      root().querySelector('[data-confirm]').click();
      if (app.view.phase !== 'ending' || app.view.ending.reason !== 'disband') return '2回押しても解散にならない';
      return { ok: true, detail: '1回目は印だけ、2回目で ' + app.view.ending.endedText };
    } finally {
      restore(ctx);
    }
  }, { screen: 'yearEnd' });

  // ---------------------------------------------------------------------
  // ending・result
  // ---------------------------------------------------------------------
  ui.registerSelfTest('ending：題名・その後の人生の行・終わり方・10年の要約が view と合い、「結果へ」が主ボタン', function (ctx) {
    var e = app.view.ending;
    var t = text(ctx.root);
    var miss = missing(t, [e.title, e.endedText, e.reasonLabel, e.name].concat(e.lines));
    if (qa(ctx, '[data-summary] [data-history-year]').length !== e.summary.length) miss.push('要約の年の数');
    var p = primaryAtBottom(ctx);
    if (p !== true && !p.ok) miss.push(p);
    return result(miss, e.title + '（' + e.reasonLabel + '）');
  }, { screen: 'ending' });

  ui.registerSelfTest('result：実績・称号・その後・コピーの文面（URL・ハッシュタグなし）・解放と新しく見たものが view と合い、「閉じる」が主ボタン', function (ctx) {
    var r = app.view.result;
    var t = text(ctx.root);
    var miss = missing(t, [r.achievement, r.finalsLabel, r.reasonLabel, r.title.label, r.ending.title]);
    if (text(q(ctx, '[data-copy-text]')) !== r.copyText) miss.push('コピーの文面');
    if (/https?:|#/.test(r.copyText)) miss.push('文面に URL かハッシュタグ');
    r.unlocked.concat(r.newEndings, r.newTraits).forEach(function (x) { if (t.indexOf(x.text) < 0) miss.push(x.text); });
    var p = primaryAtBottom(ctx);
    if (p !== true && !p.ok) miss.push(p);
    return result(miss, r.achievement + '・' + r.title.label);
  }, { screen: 'result' });

  ui.registerSelfTest('result【動き】：コピーに失敗したら、文面を選べる形で見せる', function (ctx) {
    var real = ui.copyText;
    ui.copyText = function (s, done) { done(false); };
    try {
      q(ctx, '[data-copy]').click();
      var ta = root().querySelector('[data-copy-area]');
      if (!ta || ta.value !== app.view.result.copyText) return '選べる文面が出ない';
      if (root().querySelector('[data-copy-status]').getAttribute('data-copy-status') !== 'ng') return '失敗の知らせがない';
      return { ok: true, detail: '失敗 → 選べる文面' };
    } finally {
      ui.copyText = real;
      restore(ctx);
    }
  }, { screen: 'result' });

  // ---------------------------------------------------------------------
  // book
  // ---------------------------------------------------------------------
  ui.registerSelfTest('book：成績・タブ4つ・名鑑／エンディング／持ち味／年表の中身が Dopa.save.book と合う。一覧の枠だけ縦スクロール', function (ctx) {
    var bk = Dopa.save.book(app.profile || Dopa.save.empty());
    var tab = root().querySelector('[data-book-tab]').getAttribute('data-book-tab');
    var miss = missing(text(ctx.root), [bk.stats.playedLabel, bk.stats.winsLabel, bk.stats.fastestLabel]);
    if (qa(ctx, '[data-tab]').length !== 4) miss.push('タブの数');
    var sc = qa(ctx, '[data-allow-scroll]');
    if (sc.length !== 1 || !sc[0].classList.contains('book-body')) miss.push('data-allow-scroll が一覧の枠だけでない');
    if (tab === 'records') {
      if (qa(ctx, '[data-record]').length !== bk.records.length) miss.push('名鑑の組の数');
      bk.records.forEach(function (r, i) { miss = miss.concat(missing(text(q(ctx, '[data-record="' + i + '"]')), [r.name, r.achievement, r.titleLabel])); });
      if (bk.legacy && text(q(ctx, '[data-legacy]')).indexOf(bk.legacy.title) < 0) miss.push('0.1 の大会');
    } else if (tab === 'endings') {
      if (qa(ctx, '[data-ending-key]').length !== bk.endings.length) miss.push('エンディングの数');
      bk.endings.forEach(function (e) { miss = miss.concat(missing(text(q(ctx, '[data-ending-key="' + e.key + '"]')), [e.title, e.hint])); });
    } else if (tab === 'traits') {
      if (qa(ctx, '.dex-traits [data-trait]').length !== bk.traits.length) miss.push('持ち味の数');
    } else if (tab === 'history' && bk.records.length) {
      var i = Math.min(bk.records.length - 1, (app.sel && app.sel.record) || 0);
      if (qa(ctx, '[data-history-record] [data-history-year]').length !== bk.records[i].history.length) miss.push('年表の年の数');
    }
    var p = primaryAtBottom(ctx);
    if (p !== true && !p.ok) miss.push(p);
    return result(miss, tab + '・' + bk.stats.playedLabel);
  }, { screen: 'book' });

  ui.registerSelfTest('book【動き】：タブを押すと中身が変わり、名鑑の組を押すとその組の年表が出る', function (ctx) {
    try {
      var seen = [];
      ['endings', 'traits', 'history', 'records'].forEach(function (k) {
        root().querySelector('[data-tab="' + k + '"]').click();
        seen.push(root().querySelector('[data-book-tab]').getAttribute('data-book-tab'));
      });
      if (seen.join() !== 'endings,traits,history,records') return 'タブで切り替わらない：' + seen.join();
      var rec = root().querySelector('[data-record]');
      if (rec) {
        rec.click();
        if (!root().querySelector('[data-history-record]')) return '組を押しても年表が出ない';
      }
      return { ok: true, detail: seen.join('→') + (rec ? '→組の年表' : '') };
    } finally {
      restore(ctx);
    }
  }, { screen: 'book' });

  // ---------------------------------------------------------------------
  // 通しプレイ（3通りの終わり方）：結成から結果まで画面のボタンだけで進め、名鑑に残り、開き直しても残る
  // ---------------------------------------------------------------------
  // way：full（10年の満了。sim の「かしこい」の操作を画面で押し、決勝の顔ぶれ・決勝を通る）／disband（2年目以降の最初の年末で解散）／retire（地下ライブで尖る、分かれ道は最初）
  // full は sim の「かしこい」が選ぶ操作を、画面のボタンを押して出す（決勝まで通るように）
  function clickAction(a) {
    var r = root();
    if (a.type === 'policy') {
      r.querySelector('[data-policy="' + a.key + '"]').click();
      if (a.judge) root().querySelector('[data-pick="' + a.judge + '"]').click();
      root().querySelector('[data-decide]').click();
      return true;
    }
    if (a.type === 'choose') return r.querySelector('[data-option="' + a.index + '"]').click(), true;
    if (a.type === 'order') return r.querySelector('[data-order="' + a.first + '"]').click(), true;
    var label = (app.view.actions.filter(function (x) { return x.type === a.type; })[0] || {}).label;
    var btn = Array.prototype.filter.call(r.querySelectorAll('button'), function (b) { return text(b) === label; })[0];
    if (!btn) return false;
    btn.click();
    return true;
  }

  function playThrough(way) {
    var seenScreens = {};
    var ending = null;
    var policy = way === 'retire' ? 'underground' : 'theater';
    for (var steps = 0; steps < 3000; steps++) {
      var s = screenNow();
      if (s === 'title') return { steps: steps, ending: ending, screens: seenScreens };
      if (ui.listScreens().indexOf(s) < 0) return { error: '登録のない画面：' + s };
      seenScreens[s] = (seenScreens[s] || 0) + 1;
      if (s === 'ending') ending = app.view.ending.reason;
      if (way === 'full' && s !== 'gacha' && s !== 'result' && s !== 'ending') {
        var a = Dopa.sim.choose(app.state, 'smart');
        if (!a) return { error: s + ' で選ぶ操作がない' };
        if (!clickAction(a)) return { error: s + ' に「' + a.type + '」のボタンがない' };
        continue;
      }
      if (s === 'year') {
        root().querySelector('[data-policy="' + policy + '"]').click();
        root().querySelector('[data-decide]').click();
        continue;
      }
      if (s === 'fork' && way === 'retire') {
        root().querySelector('[data-option="0"]').click();
        continue;
      }
      if (s === 'yearEnd' && way === 'disband' && app.view.year >= 2) {
        var c = root().querySelector('[data-confirm]');
        if (c) {
          c.click();
          if (screenNow() !== 'yearEnd') return { error: '解散が1回押しで決まった' };
          root().querySelector('[data-confirm]').click();
          continue;
        }
      }
      var p = root().querySelector('[data-primary]');
      if (!p) return { error: s + ' に主ボタンがない' };
      p.click();
    }
    return { error: '3000回押しても結果まで着かない' };
  }

  ['full', 'disband', 'retire'].forEach(function (way) {
    var label = { full: '10年の満了', disband: '解散', retire: '事件で引退' }[way];
    ui.registerSelfTest('title【動き】：通しプレイ（' + label + '）。結成から結果まで画面で進み、名鑑に残り、開き直しても残る（メモリの保存）', function (ctx) {
      if (ctx.params.preset) return { ok: true, detail: '見本では動かさない' };
      var keys = Dopa.config.storage;
      var mem = {};
      var memStore = {
        read: function (k) { return Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : null; },
        write: function (k, v) { mem[k] = String(v); return true; },
        disable: function () {},
        enabled: function () { return true; },
      };
      var real = ui.store;
      var saved = { profile: app.profile, run: app.run, seed: app.seed };
      ui.store = memStore;
      var tries = [];
      try {
        // 終わり方が狙いどおりになるシードを、1 から順にためす（エンジンの値が変わっても通るように）
        for (var seed = 1; seed <= 8; seed++) {
          mem = {};
          ui.loadSaved();
          ui.show('title');
          app.seed = seed;
          root().querySelector('[data-new]').click();
          var r = playThrough(way);
          if (r.error) return 'シード' + seed + '：' + r.error;
          tries.push(seed + ':' + r.ending);
          if (r.ending !== way) continue;
          if (!r.screens.result) return '結果の画面を通っていない';
          if (way === 'full' && !(r.screens.lineup && r.screens.final)) { tries[tries.length - 1] += '（決勝なし）'; continue; }
          var v2 = JSON.parse(mem[keys.key]);
          if (!v2.profile || v2.profile.records.length !== 1) return '名鑑に記録が残っていない';
          if (v2.run) return '結果を閉じたのに続きからが残る';
          // 開き直す
          app.profile = null;
          ui.loadSaved();
          ui.openBook();
          var recs = root().querySelectorAll('[data-record]');
          if (recs.length !== 1 || text(recs[0]).indexOf(v2.profile.records[0].name) < 0) return '開き直した名鑑に記録がない';
          return { ok: true, detail: 'シード' + seed + '：' + r.steps + '回で結果まで。' + Object.keys(r.screens).join('・') };
        }
        return '狙いの終わり方にならない：' + tries.join(' ');
      } finally {
        ui.store = real;
        app.profile = saved.profile;
        app.run = saved.run;
        app.seed = saved.seed;
        app.state = null;
        app.view = null;
        restore(ctx);
      }
    }, { screen: 'title' });
  });

  // ---------------------------------------------------------------------
  // 0.2.1（D-020 (10)）：優勝の画面全面の演出
  // ---------------------------------------------------------------------
  ui.registerSelfTest('vote：優勝したら画面全面の「優勝！」（コンビ名・笑い納め杯 ◯年目）が出て、押すと次へ進む。優勝でなければ出ない', function (ctx) {
    var vv = app.view.vote;
    var won = !!(vv.me && vv.me.place === 'won');
    var o = root().querySelector('[data-win-overlay]');
    if (!won) return o ? '優勝していないのに出ている' : { ok: true, detail: '優勝でない（出ない）' };
    if (!o) return '優勝の全面の演出がない';
    var t = text(o);
    var miss = missing(t, ['優勝！', app.view.combo.name, Dopa.config.tournament, app.view.yearLabel, ui.winCountText(app.view)]);
    if (miss.length) return '足りない：' + miss.join('・');
    var r = o.getBoundingClientRect();
    if (r.width < window.innerWidth - 1 || r.height < window.innerHeight - 1) return '画面全面でない';
    if (!o.querySelector('.confetti')) return '紙吹雪がない';
    try {
      o.querySelector('[data-win-next]').click();
      if (!app.view || app.view.phase === 'vote') return '押しても次へ進まない';
    } finally {
      restore(ctx);
    }
    return { ok: true, detail: t.replace(/\s+/g, ' ').slice(0, 40) };
  }, { screen: 'vote' });

  ui.registerSelfTest('final：90点以上の審査員の枠が光る（D-020 (8)）', function (ctx) {
    var cells = qa(ctx, '[data-score-judge]');
    var bad = [];
    var hot = 0;
    cells.forEach(function (c) {
      var v = parseInt(c.querySelector('.sv').getAttribute('data-v'), 10);
      var on = c.classList.contains('hot');
      if (on) hot++;
      if (isFinite(v) && (v >= 90) !== on) bad.push(c.getAttribute('data-score-judge') + ':' + v);
    });
    return bad.length ? '光り方が点と合わない：' + bad.join('・') : { ok: true, detail: '光る枠 ' + hot + '個' };
  }, { screen: 'final' });

  // ---------------------------------------------------------------------
  // 0.2.1（D-022）：客席の反応の音。出来の段ごとに鳴らす関数が、決めた反応の名前で呼ばれる（音そのものは確かめない）
  // ---------------------------------------------------------------------
  ui.registerSelfTest('stage：出来の段ごとに客席の反応の音を鳴らす関数が呼ばれる（すべった＝シーン・いまひとつ＝クスクス・まずまず／ウケた＝ははは・大ウケ＝大きな笑い・爆笑＝大爆笑と拍手）。音を切ると鳴らさない', function () {
    var want = { flop: 'silence', meh: 'giggle', ok: 'haha', good: 'haha', great: 'laugh', roar: 'uproar' };
    var tiers = Dopa.config.performReel.tiers;
    var orig = ui.crowd.play;
    var calls = [];
    var miss = [];
    try {
      ui.crowd.play = function (name, opt) { calls.push({ name: name, small: !!(opt && opt.small) }); return false; };
      tiers.forEach(function (t) {
        calls = [];
        ui.reactPerform(t, null);
        if (!want[t.key]) miss.push(t.key + ':表にない段');
        else if (calls.length !== 1 || calls[0].name !== want[t.key] || calls[0].small) miss.push(t.key + '→' + (calls[0] ? calls[0].name : 'なし'));
        calls = [];
        ui.crowd.react(t.key, { small: true });
        if (calls.length !== 1 || !calls[0].small) miss.push(t.key + ':相手の組（小さめ）');
      });
    } finally {
      ui.crowd.play = orig;
    }
    // 音を切ると鳴らさない（本番の遊びの形にして確かめる）
    var live = app.live;
    var muted = ui.sound.muted();
    try {
      app.live = true;
      ui.sound.setMuted(true);
      if (ui.crowd.play('haha') !== false) miss.push('音を切っても鳴らす');
      if (!ui.crowd.last || ui.crowd.last.name !== 'haha') miss.push('呼ばれた記録がない');
    } finally {
      app.live = live;
      ui.sound.setMuted(muted);
    }
    return miss.length ? miss.join('・') : { ok: true, detail: tiers.length + '段' };
  }, { screen: 'stage' });
})();
