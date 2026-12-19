// ドパ漫の画面。M2 の移行のあいだ（T-401〜T-416）は title（仮）だけ（docs/backlog.md T-401）。
// title（仮）はボタンを置かない（押しても何も起きないボタンを出さない。企画書 V3）。版の表示も出さない
// （エンジンの config の版が変わっても見た目が変わらないように）。名前と大会名は Dopa.config から読む。
// 0.2 の画面（title・gacha・year …）は T-421〜T-424 で、エンジンの view とイベントを描く形で足す。
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;
  var el = ui.el;
  var R = ui.screens;

  // ---------------------------------------------------------------------
  // title（仮）
  // ---------------------------------------------------------------------
  R.title = function (root) {
    root.appendChild(
      el('div', { class: 'screen title' }, [
        el('div', { class: 'spot', 'aria-hidden': 'true', 'data-allow-overflow': true }),
        el('div', { class: 'title-head' }, [
          el('p', { class: 'cup', 'data-nowrap': true, text: Dopa.config.tournament }),
          el('h1', { 'data-nowrap': true, text: Dopa.config.title }),
          el('p', { class: 'sub', 'data-nowrap': true, text: 'ドーパミン漫才' }),
          el('p', { class: 'story', 'data-nowrap': true, text: '結成10年物語' }),
        ]),
        el('div', { class: 'wip', 'data-wip': true }, [
          el('p', { class: 'wip-head', 'data-nowrap': true, text: 'ただいま作り直し中' }),
          el('p', { class: 'wip-body', text: 'ガチャで組んだコンビを、10年かけて育てるゲームに生まれ変わります。遊べるようになるまで、もう少しお待ちください。' }),
        ]),
        el('p', { class: 'disclaimer', text: '実在の大会・団体・人物とは関係ありません' }),
      ]),
    );
  };
})();
