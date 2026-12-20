// localStorage の読み書き（CLAUDE.md：必ず try/catch で包み、使えなくても遊べるようにする）。
// ?seed・?screen・?preset・?selftest で開いたときは、本物の保存を読み書きしない（docs/api.md 9節「URL の引数」）。
// ここは文字列の出し入れだけ。保存の形（キーと中身）はエンジンが決める（docs/api.md 8節）。
//
// 保存の形（dopamanzai.v2 の中身、続きから、v1 の名鑑の引き継ぎ）は Dopa.save（docs/api.md 8節）。それを読み書きする流れは
// src/ui/app.js の ui.loadSaved・ui.persist（起動のとき v2 と v1 を読む。v1 は読むだけで書かない・消さない。T-421）。
(function () {
  'use strict';
  var Dopa = (globalThis.Dopa = globalThis.Dopa || {});
  var ui = (Dopa.ui = Dopa.ui || {});

  var store = {};
  var disabled = false; // 確認用の URL で開いたとき

  store.disable = function () {
    disabled = true;
  };
  store.enabled = function () {
    return !disabled;
  };

  store.read = function (key) {
    if (disabled) return null;
    try {
      return globalThis.localStorage ? globalThis.localStorage.getItem(key) : null;
    } catch (e) {
      return null;
    }
  };

  store.write = function (key, value) {
    if (disabled) return false;
    try {
      if (!globalThis.localStorage) return false;
      globalThis.localStorage.setItem(key, value);
      return true;
    } catch (e) {
      return false;
    }
  };

  ui.store = store;
})();
