# ドパ漫 エンジンとUIの約束

持ち主：PM（変えるときは PM の承認が要る。`CLAUDE.md`）。3節〜8節・9.5節・9.6節は、D-002 により T-101 で dev-engine が実装と一緒に書いた（PM の承認の代わりに PO が受け入れる）。

## 1. 原則

- エンジンは**純粋な関数**。状態と操作を受け取り、新しい状態とイベントを返す。DOM、`localStorage`、`Date.now()`、`Math.random()` に触らない
- 乱数はシード付き。**同じシードと同じ操作の並びなら、必ず同じ結果になる**
- UIは**ゲームのルールを持たない**。状態とイベントを描くだけ。確率の計算や判定をUI側でやり直さない
- 状態は JSON にできる素の値だけ（関数・クラス・`undefined`・循環参照を入れない）
- 数値はすべて `src/engine/config.js`（`Dopa.config`）から読む

## 2. 名前空間

モジュールではなく、`globalThis.Dopa` に登録する普通のスクリプト（`docs/dev-plan.md` 8節）。読み込む順は `src/engine/order.json` → `src/ui/order.json`。

| 名前 | 中身 | 持ち主 |
| --- | --- | --- |
| `Dopa.config` | ゲームの数値 | dev-engine |
| `Dopa.util` | 共通の小道具（ランク、丸め、深いコピー） | dev-engine |
| `Dopa.rng` | シード付き乱数 | dev-engine |
| `Dopa.slot` | スロットの役の抽選（伸びのリール・出来のリール・札） | dev-engine |
| `Dopa.rules` | 規則の小さな関数（地力、審査員の点数、票、見込み） | dev-engine |
| `Dopa.engine` | 状態と操作 | dev-engine |
| `Dopa.save` | 保存の形（文字列にする／読む） | dev-engine |
| `Dopa.sim` | 多数回の自動プレイ（`?sim` と `tools/sim.mjs` が使う） | dev-engine |
| `Dopa.presets` | 見本の局面を作る（9.6節） | dev-engine |
| `Dopa.ui` | 画面 | dev-ui |

## 3. エンジンの入口

```js
Dopa.engine.create(options) -> state
Dopa.engine.apply(state, action) -> { state, events }
Dopa.engine.view(state) -> view        // 画面が読むための、平らにした形（7節）
Dopa.engine.actions(state) -> [action] // いま出せる操作（UI はこれでボタンを出す）
Dopa.engine.outlook(state) -> { key, label, p } | null   // 見込み（view.outlook と同じもの。p は確率。画面には出さない）
Dopa.engine.resultOf(state) -> result | null              // 結果（view.result と同じもの）
```

- `apply` は渡された `state` を**書き換えない**。新しい `state` を返す
- 出せない操作（`actions(state)` にないもの。`pick` の添字違い、解放していない型の `form` を含む）を渡したら `{ state, events: [{ type: 'rejected', reason }] }` を返す（例外は投げない。返す `state` は渡したものそのもの）
- `view` と `outlook` はゲームの乱数を引かない（何度呼んでも同じ）。決勝・最終決戦の見込みは、決まった種（`config.outlook.seed`）の乱数で `config.outlook.samples` 回ためして数える
- **乱数を引く順**（変えると見本と基準画像が全部変わる。足すときは最後に足す）：
  - `create`：審査員7人の好み → 明かす順
  - `form`：上の語 → 下の語 → 能力の揺れ（ネタ・しゃべり・華）→ 相手の上の語 → 相手の下の語 → 相手9組の決勝の合計点 → 自分の出番 → （`next` で）1回戦の札3枚
  - `pick`：伸ばす能力ごとに（役 → 伸び）
  - `perform`：予選＝出来の役／決勝＝出来の役 → 審査員7人の揺れ／最終決戦＝出来の役 → 審査員ごとに（自分の揺れ → 相手2組の揺れ）
  - `next`：次のラウンドに入るときに札3枚

### create の options

| 名前 | 中身 |
| --- | --- |
| `seed` | 整数か文字列。UI は起動時に作る（`?seed=` があればそれ） |
| `mode` | `'normal'`（通常）/ `'easy'`（接待） |
| `unlocked` | 解放した型の key の配列（保存の `profile.unlocked` をそのまま渡す）。はじめから使える型（しゃべくり）は渡さなくても入る |

## 4. 局面（phase）と画面

| phase | 中の状態 | 出せる操作 | 画面 |
| --- | --- | --- | --- |
| （state なし） | — | — | `title`（モード選択。「結成する」で `create`）、`book`（`profile` だけを描く） |
| `form` | `view.formed === false` | 解放した型ごとに `form` | `form`（型を選ぶ） |
| `form` | `view.formed === true` | `next` | `form`（コンビ名のリールが止まり、初期能力が出たところ。主ボタンで1回戦へ） |
| `practice` | — | `pick`（0〜2） | `practice`（ネタ合わせ。札3枚） |
| `stage` | `view.performed === false` | `perform` | `stage`（舞台。「ネタを披露」） |
| `stage` | `view.performed === true` | `next` | `stage`（結果が出たところ。主ボタンで次のラウンドか結果へ） |
| `result` | `view.finished === false` | `finish`（1回だけ） | `result` |
| `result` | `view.finished === true` | なし | `result` |

- 画面の切り替えは `view.phase` を見る（`practice` → `practice`、`stage` → `stage`、…）。`title` と `book` はエンジンの局面ではなく、UI が持つ
- 舞台の中身は `view.round.kind` で描き分ける：`prelim`（1回戦・準々決勝・準決勝・敗者復活戦）、`final`（決勝）、`vote`（最終決戦）
- `result` に入ったら、UI は `Dopa.save.add(profile, state)` で名鑑に足して保存する（8節）。`finish` は「結果を閉じた」しるしで、保存とは別（押さなくてもよい）

## 5. 操作（action）

```js
{ type: 'form', combo: 'shabekuri' }  // 型を選んで結成（コンビ名のリールと初期能力が決まる）
{ type: 'next' }                      // 進む（結成のあと → 1回戦、舞台のあと → 次のラウンドか結果）
{ type: 'pick', index: 0 }            // 札を1枚選ぶ（0〜2）。伸びのリールが回り、舞台へ
{ type: 'perform' }                   // ネタを披露（出来のリール。決勝は審査員7人の点数、最終決戦は7票まで一度に決まる）
{ type: 'finish' }                    // 結果を閉じる
```

型の key：`shabekuri`（しゃべくり）、`konto`（コント漫才）、`double`（ダブルボケ）。

## 6. イベント（events）

1回の `apply` が返すイベントは、起きた順に並ぶ。演出はこの順に見せる。

| type | いつ | 主な中身 |
| --- | --- | --- |
| `formed` | `form` | `combo`、`comboLabel`、`name`、`upper`・`lower`（語）、`upperIndex`・`lowerIndex`（`config.names` の添字。リールを止める位置）、`jitter`（能力ごとの揺れ）、`abilities`、`order`（決勝の出番） |
| `roundStarted` | `next`（ラウンドに入る） | `round`、`label`、`kind`、`border`（予選だけ。決勝・最終決戦は null）、`cards`（札3枚。7節の `cards` と同じ形） |
| `cardPicked` | `pick` | `index`、`key`、`label`、`target`、`mult`、`abilities`、`abilityLabels` |
| `growthReel` | `pick`（伸ばす能力ごと。合宿は3本） | `ability`、`abilityLabel`、`tier`、`tierLabel`、`raw`（リールの伸び）、`mult`、`growth`（実際の伸び）、`before`、`after`、`rankBefore`、`rankAfter`、`rankUp` |
| `performReel` | `perform`（最初） | `tier`、`label`、`delta`（出来の足し引き） |
| `prelimScored` | `perform`（予選） | `round`、`label`、`perf`、`base`（地力）、`score`、`border`、`diff`（点数 − ボーダー）、`passed`、`short`（届かなかったときの「あと◯点」。通れば 0）、`next`（`qf`/`sf`/`final`/`revival`/`end`）、`nextLabel` |
| `judgeRevealed` | `perform`（予選を通ったとき、1人） | `judge`（添字）、`key`、`title`、`like`、`likeLabel` |
| `judgesRevealed` | `perform`（決勝。まだ見えていなかった人） | `judges: [{ judge, key, title, like, likeLabel }]` |
| `finalScores` | `perform`（決勝） | `scores: [{ judge, key, title, like, likeLabel, weighted（その審査員の重みでの地力）, score }]`（7人、審査員の並び順）、`total`、`perf` |
| `finalBoard` | `perform`（決勝） | `board`（10組を出番順。`{ name, total, order, me, rank }`）、`standings`（10組を順位順）、`provisionalBefore`（自分より先の組だけの暫定の上位3組）、`provisionalWithMe`（自分の番までの暫定の上位3組）、`top`（最終の上位3組）、`rank`、`total`、`advanced`、`short`（落ちたとき、3位に届くまで「あと◯点」）、`cutTotal` |
| `votes` | `perform`（最終決戦） | `votes: [{ judge, key, title, like, likeLabel, to（entries の添字）, toName, toMe, scores（3組それぞれの、その審査員の目での点数） }]`（7票、審査員の並び順。1票ずつ開く演出に使う）、`entries: [{ name, me, finalTotal, votes, place }]`（決勝の順位順の3組）、`counts`、`winner`、`winnerName`、`place`（自分の順位）、`won`、`myVotes` |
| `tournamentOver` | `next`（結果へ） | 7節の `result` と同じ中身 |
| `typeUnlocked` | `next`（結果へ。新しく解放した型ごと） | `combo`、`label` |
| `finished` | `finish` | — |
| `rejected` | 出せない操作 | `reason` |

## 7. view（画面が読む形）

```js
{
  phase, version, title, tournament,          // 'ドパ漫'、'笑い納め杯'
  mode, modeLabel,                            // 'normal' / 'easy'、'通常' / '接待'
  formed,                                     // 結成したか
  comboTypes: [{ key, label, start: [{ key, label, value }], unlocked, unlockNote }],   // form の型の一覧（3つ）
  combo: { type, label, name, upper, lower } | null,
  abilities: [{ key, label, value, rank, delta }],    // ネタ・しゃべり・華。rank は G〜S、delta は結成からの伸び。結成前は []
  base,                                       // 予選の地力（3つの平均の切り捨て）。結成前は null
  round: { key, label, kind, border, number } | null, // number は何ラウンド目か（1〜）
  order,                                      // 決勝の出番（1〜10）
  cards: [{ index, key, label, target, mult, abilities, abilityLabels }] | null,   // practice のときだけ
  judges: [{ judge, key, title, visible, like, likeLabel }],  // 7人。見えていない人は like: null、likeLabel: '？'
  likes: { items: [{ key, label, count }], hidden, text },     // text は「ネタ好き 2人／しゃべり好き 1人／？ 4人」
  outlook: { key, label, round } | null,      // 見込み。'high' 高い／'even' 五分／'hard' 厳しい。practice と、stage の披露の前だけ
  performed,                                  // stage で披露したか
  stage: { ... } | null,                      // stage で披露したあとだけ。下の表
  final: { ... } | null,                      // 決勝の practice・stage のとき。下の表
  vote: { ... } | null,                       // 最終決戦の practice・stage のとき。下の表
  history: [{ round, label, kind, score, border, passed, short }],   // 出たラウンド（決勝は score が合計、最終決戦は score が票の数）
  result: { ... } | null,                     // result のとき。下の表
  finished
}
```

`stage`（披露したあと）：

| kind | 中身 |
| --- | --- |
| `prelim` | `round`、`perf: { tier, label, delta }`、`base`、`score`、`border`、`diff`、`passed`、`short`、`next` |
| `final` | `round`、`total`、`rank`、`advanced`、`short`、`next` |
| `vote` | `round`、`place`、`myVotes`、`won`、`next` |

`final`（決勝）：

| 名前 | 中身 |
| --- | --- |
| `order`、`entries`（10）、`advance`（3） | 自分の出番、組の数、最終決戦に進む数 |
| `board` | 10組を出番順。`{ name, order, me, performed, total, rank }`。披露の前は、自分より先の組だけ `performed: true` と `total` があり、`rank` は null。披露のあとは全組 |
| `top` | 暫定の上位3組（披露の前は自分より先の組だけで。披露のあとは最終）。`{ name, total, order, me, rank }` |
| `scores`、`total`、`rank`、`advanced`、`short`、`perf` | 披露のあとだけ（前は null）。`scores` は `finalScores` イベントと同じ7人分 |

`vote`（最終決戦）：`entries: [{ name, me, finalTotal, votes, place }]`（3組）。披露のあとは `votes`（`votes` イベントと同じ7票）、`counts`、`winner`、`place`、`myVotes`、`perf` も入る（前は null）。

`result`：

| 名前 | 中身 |
| --- | --- |
| `won`、`place` | 優勝したか。順位（最終決戦は 1〜3、決勝で落ちたら 4〜10、予選で落ちたら null） |
| `reached`、`reachedLabel`、`roundLabel` | 到達したラウンドの key と、画面に出す言い方（「優勝」「最終決戦 準優勝」「決勝 5位」「準々決勝で敗退」） |
| `reachedFinal` | 決勝に進んだか |
| `score`、`scoreKind` | 決勝の合計点（`'final'`）か、予選の最高点（`'prelim'`） |
| `votes`、`short` | 最終決戦の自分の票（なければ null）。届かなかった「あと◯点」（予選はボーダーまで、決勝は3位まで。それ以外は 0） |
| `name`、`combo`、`comboLabel`、`mode`、`modeLabel` | コンビと型とモード |
| `unlocks` | 新しく解放した型 `[{ combo, label }]` |
| `shareText` | コピー用の文面（改行入り。URL とハッシュタグは入れない） |

## 8. 保存

```js
Dopa.save.empty() -> profile
Dopa.save.toRecord(state) -> record | null            // result でなければ null
Dopa.save.add(profile, state) -> { profile, record, unlocked }   // 1大会を足した新しい profile（渡した profile は書き換えない）
Dopa.save.serialize(profile) -> string
Dopa.save.parse(string) -> { profile, broken }        // 壊れていても例外を投げない。読めないときは empty() と broken: true
```

```js
profile = {
  records: [record],     // 名鑑。新しい順、30組まで（超えたら古い順に消す）
  played, wins, finals,  // 大会の数、優勝の回数、決勝進出の回数
  best,                  // 決勝の合計点の最高（なければ null）
  bestPrelim,            // 予選の点数の最高（なければ null）
  unlocked               // 解放した型の key（create の unlocked に渡す）
}
record = { no, id, name, combo, comboLabel, mode, modeLabel, reached, reachedLabel, won, place, score, scoreKind }
```

- キーは `dopamanzai.v1`（`config.storage.key`）
- 読み書きは UI 側（`src/ui/storage.js`）で必ず try/catch に包む。使えなくても遊べる（`CLAUDE.md`）
- `?seed=`・`?screen=`・`?preset=`・`?selftest` で開いたときは保存しない
- `add` の `unlocked` は、この大会で新しく解放した型（result の `unlocks` と同じ。`profile.unlocked` にもう入っていたものは出ない）

## 9. 画面の約束（tools/shot.mjs と e2e と品質ゲートが読む）

| 約束 | 中身 |
| --- | --- |
| `Dopa.ui.listScreens()` | 撮れる画面の名前の配列 |
| `Dopa.ui.listPresets()` | 見本の配列（`{ screen, preset }`）。`?screen=X&preset=名前` で開ける |
| `Dopa.ui.registerSelfTest(名前, fn, { screen })` | 自己テストの項目を足す登録口（`src/ui/testapi.js`。本番の1枚にも入る）。`fn(ctx)` は `true` / `false` / 文字列（不合格の理由）/ `{ ok, detail }` を返す。Promise でもよい。`screen` を付けるとその画面のときだけ動く |
| `Dopa.ui.runSelfTest()` | 登録された項目を走らせる（`src/ui/selftest*.js`。検査用の `dist/index.test.html` にだけ入り、本番の1枚には入らない）。全画面に共通の項目は `src/ui/selftest.js` |
| `<html data-ready="1">` | 起動が終わったら立てる。失敗したら `data-ready="error"` と `data-error` |
| `<html data-selftest="running" / "pass" / "fail">` | `?selftest` のとき。項目が0件でも `fail` |
| `<pre id="selftest-result">` | 自己テストの結果の JSON（`{ screen, viewport: { width, height }, passed, failed, results: [{ name, ok, detail }] }`） |
| `#app[data-screen="名前"]` | いま出ている画面 |
| `#app[data-screen-unknown="値"]` | 知らない `?screen=` が来たとき |

### 画面側の目印（自己テストが読む）

| 目印 | 中身 |
| --- | --- |
| `data-primary` | その画面でふつうに進む主ボタン（企画書 V1） |
| `data-confirm` | 2回押しのボタン（引退する・削除など、取り返せない選択）。いちばん下の行に置かない |
| `data-nowrap` | 1行で見せる文字（能力名など）。折れたら不合格 |
| `data-name` | 選手の名前。`"clip"` は末尾を「…」で省いてよい小さな枠 |
| `data-allow-overflow` / `data-allow-scroll` | はみ出し／縦に1画面の検査から外す（意図したものだけ） |
| CSS の `--tap-min`・`--fs-min` | タップする場所の最小（44px）と、文字の最小（12px。企画書 U6） |

見本（`listPresets()`）は、開くたびに同じ見た目になるようにする（乱数を固定し、時刻や終わらないアニメーションを入れない）。e2e が基準画像と許容0画素で比べる（S-01）。

### URL の引数

| 引数 | 中身 |
| --- | --- |
| `?screen=名前` | その画面を直接開く |
| `?preset=名前` | その画面の見本 |
| `?seed=N` | 乱数のシードを固定する（このとき保存しない） |
| `?selftest` | 画面内の自己テストを走らせる |
| `?sim` | 同じエンジンで数万人分を回し、結果を出す（見本のゲームでは作っていない。ゲームごとに足す） |
| `?name=long` | 選手の名前を8文字の見本にする（名前の折れの確認） |

## 9.5 バランス検証の入口

```js
Dopa.sim.playOne({ seed, mode, strategy, combo }) -> { seed, mode, strategy, ended, rejected, rounds, passedR1, revival, reachedFinal, reachedVote, won, reached, finalTotal, abilityTotal }
Dopa.sim.many({ n, mode, strategy, combo, seedFrom }) -> [summary]
Dopa.sim.stats(rows) -> { n, r1Rate, revivalRate, finalRate, voteRate, winRate, endedRate, roundsMin, roundsMax, finalTotalMean, baseMean, unfinished }
Dopa.sim.choose(state, strategy, rng) -> 札の添字   // 'smart'（かしこい）/ 'random'（でたらめ。rng が要る）
```

- `strategy`：`'smart'`（かしこい。札の値打ち＝Σ 倍率 ×（1 ＋ 2 × その能力を好きな見えている審査員の数）がいちばん大きい札。同じなら左）/ `'random'`（でたらめ。シードから作った別の乱数で選ぶので、ゲームの乱数の引く順は変わらない）
- `combo` を省くとしゃべくり（はじめから使える型）
- `tools/sim.mjs`（とゲームで足すブラウザの `?sim`）が同じこのコードを使う（`docs/dev-plan.md` 8節）。不変条件は企画書10節の I1〜I6

## 9.6 見本（preset）を作る入口

```js
Dopa.presets.list() -> [{ screen, preset }]
Dopa.presets.make(screen, preset) -> { seed, state, events, view, profile } | null   // 知らない見本は null
```

企画書9節の見本を、ふつうの操作（シード＋操作の並び。札は「かしこい」で選ぶ）で作る。条件に合う局面を、`config.presets.seedFrom` から順にシードをためして最初に見つけたものを返す（何度呼んでも同じ。作った `state` はそのまま `apply`・`view` に渡せる）。

| screen | preset | 局面 |
| --- | --- | --- |
| `form` | `first` | 結成の前。解放はしゃべくりだけ（`profile.unlocked` もそれだけ） |
| `form` | `all` | 結成の前。3つとも解放（`profile.unlocked` も3つ） |
| `practice` | `r1` | 1回戦のネタ合わせ |
| `practice` | `final` | 決勝のネタ合わせ（`view.final` に暫定の順位） |
| `stage` | `pass` | 1回戦で披露して通過したところ |
| `stage` | `miss` | 1回戦か準々決勝で「あと3点」で敗退したところ（`config.presets.missShort`） |
| `stage` | `revival` | 敗者復活戦で披露して通過したところ |
| `stage` | `final` | 決勝で点数が出て、最終決戦に進んだところ |
| `stage` | `vote` | 最終決戦の票が開いて、優勝したところ |
| `result` | `win` | 優勝の結果（型の解放の知らせ付き） |
| `result` | `lose` | 準決勝で落ち、敗者復活戦でも届かなかった結果（`reachedLabel` は「敗者復活戦で敗退」） |
| `book` | `empty` | `state` は null。`profile` は空 |
| `book` | `some` | `state` は null。`profile` は数大会ぶん（8組以上、優勝1回以上） |

- `events` は、その局面に入った操作のイベント（演出の見本に使ってよい。見本は動きを止めた見た目にする）
- 結成したあとの form の見た目が要るときは、`form/first` の `state` に `{ type: 'form', combo: 'shabekuri' }` を `apply` する

## 10. 変えるとき

この約束を変えるときは、PM の承認が要ります（`CLAUDE.md`）。変えたら、この文書と `docs/decisions.md` の両方を直してから、エンジンとUIの担当に伝えます。
