// 画面ごとの自己テスト。検査用の1枚 dist/index.test.html にだけ入る。
// 画面を足したら、その画面の確かめごとをここに足す（docs/api.md 9節）。
// M2 の移行のあいだ（T-401〜T-416）は title（仮）の項目だけ（docs/backlog.md T-401）。
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;

  function text(ctx) {
    return ctx.root.textContent || '';
  }

  // ---- title（仮） ----
  ui.registerSelfTest('タイトル（仮）：名前・大会名・「結成10年物語」・作り直し中の知らせ・「実在の大会・団体・人物とは関係ありません」がある', function (ctx) {
    var t = text(ctx);
    var miss = [];
    if (t.indexOf(Dopa.config.title) < 0) miss.push('名前');
    if (t.indexOf(Dopa.config.tournament) < 0) miss.push('大会名');
    if (t.indexOf('結成10年物語') < 0) miss.push('「結成10年物語」');
    var wip = ctx.root.querySelector('[data-wip]');
    if (!wip || !(wip.textContent || '').trim()) miss.push('作り直し中の知らせ');
    if (t.indexOf('実在の大会・団体・人物とは関係ありません') < 0) miss.push('「関係ありません」の文');
    return miss.length ? miss.join('・') + 'がない' : { ok: true, detail: Dopa.config.title + '／' + Dopa.config.tournament };
  }, { screen: 'title' });

  ui.registerSelfTest('タイトル（仮）：ボタンを置かない（押しても何も起きないボタンを出さない。V3）', function (ctx) {
    var n = ctx.root.querySelectorAll('button, a[href], input, select, textarea, [role="button"], [data-tap]').length;
    return n === 0 || '押せるものが ' + n + ' 個ある';
  }, { screen: 'title' });

  ui.registerSelfTest('タイトル（仮）：版の表示を出さない', function (ctx) {
    var t = text(ctx);
    return !/ver\s*\.?\s*\d|バージョン/i.test(t) || '版の表示がある';
  }, { screen: 'title' });
})();
