'use strict';
// 共通の小道具。ランク、丸め、ロジスティック、深いコピーなど。
// ここに「ゲームの数値」は置かない。数値はすべて src/engine/config.js（CLAUDE.md）。
//
// モジュールではなく普通のスクリプト。globalThis.Dopa に登録する（docs/dev-plan.md 8節）。

(function (global) {
  const Dopa = (global.Dopa = global.Dopa || {});

  const util = {};

  // よく呼ぶ組み込みの関数を先に手元に置く（テストと sim は vm の中でエンジンを動かすので、毎回探すと遅い。T-413。値は変わらない）
  const floor = Math.floor;
  const isArray = Array.isArray;
  const keysOf = Object.keys;
  const Str = String;

  util.clamp = function (value, min, max) {
    if (value < min) return min;
    if (value > max) return max;
    return value;
  };

  // 画面に出す数値（内部は小数でもよい。表示は切り捨て）
  util.show = function (value) {
    return floor(value);
  };

  // 数値 → ランク（G〜S）。config.ranks の min を上から見る
  util.rankOf = function (value) {
    const ranks = Dopa.config.ranks;
    const v = util.show(value);
    for (const r of ranks) if (v >= r.min) return r.rank;
    return ranks[ranks.length - 1].rank;
  };

  // ランクの強さ（G=0 … S=7）。ランクどうしの比較に使う
  util.rankScore = function (rank) {
    const ranks = Dopa.config.ranks;
    const i = ranks.findIndex((r) => r.rank === rank);
    return i < 0 ? 0 : ranks.length - 1 - i;
  };

  util.average = function (values) {
    if (!values.length) return 0;
    let sum = 0;
    for (const v of values) sum += v;
    return sum / values.length;
  };

  // 総合（全能力の平均）
  util.total = function (abilities) {
    return util.average(Dopa.config.abilityKeys.map((k) => abilities[k]));
  };

  // 上位n能力の平均（評価に使う）
  util.topAverage = function (abilities, n) {
    const values = Dopa.config.abilityKeys.map((k) => abilities[k]).sort((a, b) => b - a);
    return util.average(values.slice(0, n));
  };

  // 差からロジスティックで確率を出す（差0で50%。scale が小さいほど差が効く）
  util.logistic = function (diff, scale) {
    return 1 / (1 + Math.exp(-diff / scale));
  };

  util.find = function (list, key) {
    for (const item of list) if (item.key === key) return item;
    return null;
  };

  util.keyed = function (list) {
    const out = {};
    for (const item of list) out[item.key] = item;
    return out;
  };

  // JSON にできる素の値だけの深いコピー（docs/api.md 1節）。
  // apply は渡された state を書き換えないので、入口でこれを通す
  // （組み込みの Array を毎回探さないよう、配列は [] に push で作る。テストと sim は vm の中で動かすので、そのほうが速い。T-413）
  function clone(value) {
    if (value === null || typeof value !== 'object') return value;
    if (isArray(value)) {
      const out = [];
      const n = value.length;
      for (let i = 0; i < n; i += 1) out.push(clone(value[i]));
      return out;
    }
    const out = {};
    const keys = keysOf(value);
    for (let i = 0; i < keys.length; i += 1) {
      const key = keys[i];
      const v = value[key];
      if (v === undefined) continue; // undefined は state に入れない（docs/api.md 1節）
      out[key] = clone(v);
    }
    return out;
  }
  util.clone = clone;

  // 小数の見た目をそろえる（イベントに入れる数字など）
  util.round = function (value, digits) {
    const p = Math.pow(10, digits || 0);
    return Math.round(value * p) / p;
  };

  const FILL = /\{(\w+)\}/g;
  // 文のひな形の {名前} を値で埋める（文はエンジンが組み立てて view とイベントで渡す。docs/api.md 1節）
  util.fill = function (template, values) {
    return Str(template).replace(FILL, (m, k) => (values && values[k] !== undefined && values[k] !== null ? Str(values[k]) : m));
  };

  Dopa.util = util;
})(typeof globalThis !== 'undefined' ? globalThis : this);
