'use strict';
// flow のテストが、エンジンの出すイベントと view の「名前」に求めるものを集める所（持ち主：qa）。
//
// 0.1 の名前（form・practice・stage、札・出来のリール・予選のラウンドなど）は、T-402 で片付けた
// （0.1 の企画書は D-U6 で置き換わった。緩めたのではなく、仕様の差し替え。0.1 のテストは git の履歴にある）。
// 0.2 の通しの確かめは `tests/flow/spec.test.js`（企画書 0.2 の節ごと。T-411〜T-424 の検証で足し、T-431 で17節と突き合わせた。
// T-417 は D-013 で T-431 にまとめた）。0.2 の名前（year・timeline・fork・incident・lineup・judges・final・vote・yearEnd・ending など。
// docs/api.md）は、spec.test.js が api.md の表と1対1で確かめる。

// 方針：tests/flow/ のテストは、企画書（docs/game-design.md）から期待値を書き、
// 実装（src/engine/）の中身は見ない。名前（イベントの type や項目）だけは docs/api.md に合わせ、ここに集める。
// 名前が見つからないときは need() が、何が見つからないかを書いて落ちる。

const need = (value, what) => {
  if (value === undefined || value === null) throw new Error(`api.md の名前が見つからない：${what}（tests/flow/contract.js を docs/api.md に合わせて直す）`);
  return value;
};

// 小さな決まった乱数（エンジンの乱数には頼らない。操作の選び方を、エンジンと独立にするため）
function makeRandom(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

module.exports = { need, makeRandom };
