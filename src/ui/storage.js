// localStorage の読み書き（CLAUDE.md：必ず try/catch で包み、使えなくても遊べるようにする）。
// ?seed・?screen・?preset・?selftest で開いたときは、本物の保存を読み書きしない（docs/api.md 8節・9節「URL の引数」）。
// 保存の形（profile）は Dopa.save が決める。ここは文字列の出し入れだけ。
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

  // 名鑑と解放（Dopa.save の profile）。壊れていても、読めなくても遊べる（空の profile を返す）
  store.loadProfile = function () {
    var raw = store.read(Dopa.config.storage.key);
    if (raw === null || raw === undefined) return Dopa.save.empty();
    try {
      return Dopa.save.parse(raw).profile || Dopa.save.empty();
    } catch (e) {
      return Dopa.save.empty();
    }
  };

  store.saveProfile = function (profile) {
    if (!profile) return false;
    try {
      return store.write(Dopa.config.storage.key, Dopa.save.serialize(profile));
    } catch (e) {
      return false;
    }
  };

  ui.store = store;
})();
