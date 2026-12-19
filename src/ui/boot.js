// 起動。画面のファイル（src/ui/screens.js）が登録を終えてから描く。
// 本番の1枚では本文の最後にスクリプトがあるので、DOMContentLoaded のあと（自己テストのファイルも読み込まれたあと）に描く。
(function () {
  'use strict';
  var ui = globalThis.Dopa.ui;
  var doc = globalThis.document;
  if (!doc) return;
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', ui.render, { once: true });
  else ui.render();
})();
