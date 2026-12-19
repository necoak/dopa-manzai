# ドパ漫 検証の記録

持ち主：qa。1タスク1行で追記する（再検証は、新しい行を足す）。「確かめたこと」の先頭に、ゲートの要約と対象の HEAD を書く（`.claude/agents/qa.md`）。

| 日 | タスク | 判定 | 確かめたこと | 残した課題 |
| --- | --- | --- | --- | --- |
| 2026-12-19 | T-102 | 部分合格（check.test.js 合格／flow は T-101 の途中のエンジンに対して spec 22 件・play 5 件が合格） | 対象 HEAD 82ec673＋作業ツリー（T-101 作業中）。ゲート（gate.mjs）は T-101 と同時のため回していない。`tools/check-words.mjs` に題材のグループ「実在の漫才の大会・番組・事務所・コンビ・審査員を務めた人（ドパ漫）」を足した（約90パターン。大会・賞レース・番組・事務所・歴代優勝コンビ・審査員のフルネーム・本物の演出の呼び名）。見本は allowed 約80語・banned 約40語。`node --test tests/static/check.test.js` 5件合格、`tests/static` の check・guards・setup は計51件合格、`node tools/check.mjs` 全19項目合格。`tests/flow/spec.test.js`（企画書から書いた22件）と `tests/flow/play.test.js`（5件）は、書いた時点のエンジン（企画書の更新後の数値）で合格。保存・型の解放・権利（100通りの名前と config の全文字列）も確かめる。イベントと view の名前は `tests/flow/contract.js` に集約（docs/api.md の3〜8節に合わせた） | check.test.js の最後の1件（ビルドして静的チェック）は、確認のため1回だけビルドが走った。flow は T-302 で最終のエンジンに対して再実行する。`tests/flow/selftest-power.test.js` は画面（T-201）待ちで未実行。企画書の数値表を変えたら spec.test.js の定数も同じ値に直す |
