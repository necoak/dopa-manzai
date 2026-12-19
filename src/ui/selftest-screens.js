// 画面ごとの自己テスト（ドパ漫の6画面）。検査用の1枚 dist/index.test.html にだけ入る。
// 画面を足したら、その画面の確かめごとをここに足す（docs/api.md 9節）。
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;

  function view() {
    return ui.app.state ? Dopa.engine.view(ui.app.state) : null;
  }
  function q(ctx, sel) {
    return ctx.root.querySelector(sel);
  }
  function qa(ctx, sel) {
    return ctx.root.querySelectorAll(sel);
  }
  function lastButtonIsPrimary(ctx) {
    var buttons = qa(ctx, '.actions button');
    if (!buttons.length) return 'ボタンがない';
    return buttons[buttons.length - 1].hasAttribute('data-primary') || 'いちばん下のボタンが主ボタンでない';
  }
  function text(ctx) {
    return ctx.root.textContent || '';
  }

  // ---- title ----
  ui.registerSelfTest('タイトル：主ボタン「結成する」がいちばん下にある', function (ctx) {
    var r = lastButtonIsPrimary(ctx);
    if (r !== true) return r;
    var p = q(ctx, '[data-primary]');
    return p.textContent.indexOf('結成') >= 0 || '主ボタンが「結成する」でない';
  }, { screen: 'title' });

  ui.registerSelfTest('タイトル：大会名と「実在の大会・団体・人物とは関係ありません」がある', function (ctx) {
    var t = text(ctx);
    if (t.indexOf(Dopa.config.tournament) < 0) return '大会名がない';
    if (t.indexOf('ver ' + Dopa.config.version) < 0) return '版がない';
    return t.indexOf('実在の大会・団体・人物とは関係ありません') >= 0 || '「関係ありません」の文がない';
  }, { screen: 'title' });

  ui.registerSelfTest('タイトル：モードの選択が通常と接待の2つ', function (ctx) {
    var n = qa(ctx, '.mode-btn').length;
    var on = qa(ctx, '.mode-btn[aria-pressed="true"]').length;
    return (n === Dopa.config.modes.length && on === 1) || 'モードのボタン ' + n + ' 個、選ばれているもの ' + on + ' 個';
  }, { screen: 'title' });

  // ---- form ----
  ui.registerSelfTest('結成：型の数と、押せる型が view と合う', function (ctx) {
    var v = view();
    if (v.formed) {
      var reels = qa(ctx, '.name-reel');
      if (reels.length !== 2) return 'コンビ名のリールが ' + reels.length + ' 本';
      var stopped = reels[0].textContent + reels[1].textContent;
      if (ui.params.name !== 'long' && stopped !== v.combo.name) return 'リールの止まった語「' + stopped + '」がコンビ名「' + v.combo.name + '」と違う';
      return { ok: true, detail: '結成のあと：' + v.combo.name };
    }
    var types = qa(ctx, 'button.type');
    if (types.length !== v.comboTypes.length) return '型のボタンが ' + types.length + ' 個（' + v.comboTypes.length + ' 個のはず）';
    var bad = [];
    v.comboTypes.forEach(function (t) {
      var b = q(ctx, 'button.type[data-combo="' + t.key + '"]');
      if (!b) bad.push(t.key + ' がない');
      else if (b.disabled === t.unlocked) bad.push(t.label + ' の押せる・押せないが違う');
      else if (!t.unlocked && b.textContent.indexOf(t.unlockNote) < 0) bad.push(t.label + ' に解放の条件がない');
    });
    return bad.length ? bad.join(' / ') : { ok: true, detail: '押せる型 ' + v.comboTypes.filter(function (t) { return t.unlocked; }).length + ' 個' };
  }, { screen: 'form' });

  ui.registerSelfTest('結成：結成のあとは主ボタンがいちばん下', function (ctx) {
    var v = view();
    if (!v.formed) return { ok: true, detail: '結成の前（型のボタンを押すと結成）' };
    return lastButtonIsPrimary(ctx);
  }, { screen: 'form' });

  // ---- practice ----
  ui.registerSelfTest('ネタ合わせ：札が3枚あって押せる', function (ctx) {
    var v = view();
    var cards = qa(ctx, 'button.card');
    if (cards.length !== Dopa.config.cards.handSize) return '札が ' + cards.length + ' 枚';
    for (var i = 0; i < cards.length; i++) {
      if (cards[i].disabled) return i + ' 枚目が押せない';
      if (cards[i].textContent.indexOf(v.cards[i].label) < 0) return i + ' 枚目の名前が view と違う';
    }
    var acts = Dopa.engine.actions(ui.app.state).filter(function (a) { return a.type === 'pick'; }).length;
    return acts === cards.length || 'エンジンの pick の操作が ' + acts + ' 個';
  }, { screen: 'practice' });

  ui.registerSelfTest('ネタ合わせ：能力3つ・審査員の好み・見込みが出ている', function (ctx) {
    var v = view();
    if (qa(ctx, '.tile').length !== Dopa.config.abilityKeys.length) return '能力の札の数が違う';
    if (!q(ctx, '.likes')) return '審査員の好みがない';
    var o = q(ctx, '.outlook');
    if (!o) return '見込みがない';
    return o.textContent.indexOf(v.outlook.label) >= 0 || '見込みの言葉が view と違う';
  }, { screen: 'practice' });

  ui.registerSelfTest('ネタ合わせ：決勝の前は暫定の上位が出ている', function (ctx) {
    var v = view();
    if (v.round.kind !== 'final') return { ok: true, detail: v.round.label + '（決勝ではない）' };
    var rows = qa(ctx, '.board .row').length;
    return rows === v.final.top.length || '暫定の上位の行が ' + rows + ' 行';
  }, { screen: 'practice' });

  // ---- stage ----
  ui.registerSelfTest('舞台：主ボタンがいちばん下', function (ctx) {
    return lastButtonIsPrimary(ctx);
  }, { screen: 'stage' });

  ui.registerSelfTest('舞台：予選の点数と通過・敗退が view と合う', function (ctx) {
    var v = view();
    if (!v.performed || v.round.kind !== 'prelim') return { ok: true, detail: v.performed ? v.round.label : '披露の前' };
    var s = v.stage;
    var shown = q(ctx, '.score-num');
    if (!shown || shown.textContent !== String(s.score)) return '点数が出ていない（' + (shown && shown.textContent) + '）';
    var verdict = q(ctx, '.verdict');
    if (!verdict || verdict.classList.contains('hide')) return '通過・敗退の知らせが見えない';
    if (verdict.getAttribute('data-verdict') !== (s.passed ? 'pass' : 'miss')) return '通過・敗退がエンジンと違う';
    if (!s.passed && verdict.textContent.indexOf('あと' + s.short + '点') < 0) return '敗退なのに「あと' + s.short + '点」がない';
    return { ok: true, detail: s.passed ? '通過' : 'あと' + s.short + '点' };
  }, { screen: 'stage' });

  ui.registerSelfTest('舞台：決勝は審査員7人の点数と合計と順位', function (ctx) {
    var v = view();
    if (!v.performed || v.round.kind !== 'final') return { ok: true, detail: '決勝の披露のあとではない' };
    var cells = qa(ctx, '.judge .j-score');
    var n = Dopa.config.judges.list.length;
    if (cells.length !== n) return '審査員の点数が ' + cells.length + ' 個（' + n + ' 個のはず）';
    for (var i = 0; i < cells.length; i++) if (cells[i].textContent !== String(v.final.scores[i].score)) return (i + 1) + '人目の点数が止まっていない';
    var total = q(ctx, '.total-num');
    if (!total || total.textContent !== String(v.final.total)) return '合計が view と違う';
    var rows = qa(ctx, '.standings .row').length;
    return rows === v.final.entries || '順位の行が ' + rows + ' 行（' + v.final.entries + ' 行のはず）';
  }, { screen: 'stage' });

  ui.registerSelfTest('舞台：最終決戦は7票が開いて、票の数が view と合う', function (ctx) {
    var v = view();
    if (!v.performed || v.round.kind !== 'vote') return { ok: true, detail: '最終決戦の披露のあとではない' };
    var votes = qa(ctx, '.ballot.open');
    var n = Dopa.config.judges.list.length;
    if (votes.length !== n) return '開いた票が ' + votes.length + ' 票（' + n + ' 票のはず）';
    var counts = qa(ctx, '.v-count');
    for (var i = 0; i < v.vote.entries.length; i++) if (counts[i].textContent !== String(v.vote.entries[i].votes)) return (i + 1) + '組目の票の数が違う';
    return { ok: true, detail: '自分 ' + v.vote.myVotes + '票' };
  }, { screen: 'stage' });

  ui.registerSelfTest('舞台：披露の前は「ネタを披露」と見込み', function (ctx) {
    var v = view();
    if (v.performed) return { ok: true, detail: '披露のあと' };
    var p = q(ctx, '[data-primary]');
    if (!p || p.textContent.indexOf('披露') < 0) return '主ボタンが「ネタを披露」でない';
    return !!q(ctx, '.outlook') || '見込みがない';
  }, { screen: 'stage' });

  // ---- result ----
  ui.registerSelfTest('結果：見出しが優勝かどうかと合い、文面がある', function (ctx) {
    var v = view();
    var h = q(ctx, 'h2');
    if (!h) return '見出しがない';
    if (h.getAttribute('data-won') !== (v.result.won ? '1' : '0')) return '見出しがエンジンの won と合わない';
    var area = q(ctx, 'textarea.share');
    if (!area || area.value !== v.result.shareText) return 'コピーする文面が view.result.shareText と違う';
    if (/https?:/.test(area.value)) return '文面に URL がある';
    return lastButtonIsPrimary(ctx);
  }, { screen: 'result' });

  ui.registerSelfTest('結果：解放の知らせが view と合う', function (ctx) {
    var v = view();
    var n = qa(ctx, '.unlock').length;
    return n === v.result.unlocks.length || '解放の知らせが ' + n + ' 個（' + v.result.unlocks.length + ' 個のはず）';
  }, { screen: 'result' });

  // ---- book ----
  ui.registerSelfTest('名鑑：件数と優勝の回数が保存の形と合う', function (ctx) {
    var p = ui.app.profile;
    var n = qa(ctx, '.record').length;
    if (n !== p.records.length) return '名鑑の行が ' + n + ' 行（' + p.records.length + ' 行のはず）';
    if (!p.records.length && !q(ctx, '.empty')) return '空のときの知らせがない';
    var wins = q(ctx, '[data-stat="wins"]');
    if (!wins || wins.textContent !== String(p.wins)) return '優勝の回数が違う';
    return lastButtonIsPrimary(ctx) === true ? { ok: true, detail: n + '組' } : lastButtonIsPrimary(ctx);
  }, { screen: 'book' });
})();
