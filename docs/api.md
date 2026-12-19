# ドパ漫 エンジンとUIの約束

持ち主：PM（変えるときは PM の承認が要る。`CLAUDE.md`）。

**0.2「結成10年物語」（M2）の約束です。** 0.1（1大会3分）の約束は git の履歴（`f2b92f8` までの `docs/api.md`）にあります。企画の作り直し（D-U6）で、0.1 の 3〜8節・9.5節・9.6節は 0.2 のものに置き換えます。

- この文書の 3〜8節・9.5節は、M2 の計画（2026-12-19、PM）で**骨組み**（節と、決めておく約束の要点）だけを書いた。**細かい名前と中身は、実装するエンジンのタスク（`docs/backlog.md` の T-411〜T-416）で dev-engine が埋める。** 埋めるときは、骨組みの約束（とくに1節と「UI が持たないもの」）を変えない。変える必要があれば、報告に「api.md の約束を変えたい」と書いて PM に上げる
- 9.6節の見本の画面と名前は、PM が決めた（画面のタスクの完了条件と同じ）。局面の中身は T-415 で dev-engine が作る
- T-401 で画面を title だけにし、T-411 で 0.1 のエンジン（型・札・1大会の流れ・0.1 の保存・sim・見本）を片付けた。T-411 のあとのエンジンは、結成ガチャから1年目の `year` に入るところまで（`Dopa.save`・`Dopa.sim`・`Dopa.presets` は T-415・T-416 で作る。それまでは名前空間がない）

## 1. 原則

- エンジンは**純粋な関数**。状態と操作を受け取り、新しい状態とイベントを返す。DOM、`localStorage`、`Date.now()`、`Math.random()` に触らない
- 乱数はシード付き。**同じシードと同じ操作の並びなら、必ず同じ結果になる**
- **乱数は用途ごとの流れに分ける**（例：結成ガチャ／その年の自分の年表／ライバル／大会／エンディング。年ごとに流れの種を作る）。1つの規則を足しても、ほかの流れの結果が変わらないようにする（見本と基準画像を守る。0.1 の「1本の流れに足すときは最後に足す」より強い約束）。分け方と種の作り方は T-411 で決めて 3節に書く
- 乱数の引く順は **T-416（バランス）の合格で固める**。そのあと（画面のタスクが基準画像を作ったあと）に変えると、見本と基準画像が全部変わる。変えるときは、変える前に報告する
- 状態は JSON にできる素の値だけ（関数・クラス・`undefined`・循環参照を入れない）。続きからの保存に丸ごと入れるので、**10年目の終わりで 200KB 以下**にする（ライバル40組と10年分の年表を含む）
- 数値はすべて `src/engine/config.js`（`Dopa.config`）から読む
- **UI はゲームのルールを持たない。** 状態とイベントを描くだけ。確率の計算や判定を UI 側でやり直さない。0.2 では、とくに次のものを**エンジンが作って view とイベントで渡す**（UI は並べて描くだけ。文を組み立てない、数を数え直さない）：
  - 年表の行（月、出来事の名前、能力とゲージの増減、予選の点数とボーダーと「あと◯点」、文の中の審査員の名前）
  - 審査員の補足ウィンドウの中身（どんな人か、破天荒への向き、採点の傾向、好み（分かっていない分は「？」）、縁、今年の審査員か、決勝で自分に付けた点の記録）
  - 審査員の名前の見せ方（「権田 鉄心（重鎮）」の形の文字列）
  - 事件の確率の％、危険水域の知らせ、見込み（高い／五分／厳しい）、素質の星、前評判の印（◎○▲）、二つ名、年末のニュースの文、エンディングの題名と文、称号、コピーの文面
  - いま出せる操作（`actions`）と、2回押しにする操作の印
- UI が持ってよいのは、演出（流れる速さ、リールの止まり方、押したら一気に出す）、どのウィンドウが開いているか、2回押しの1回目の状態、選びかけの状態（「先輩と飲み歩く」で審査員を選ぶ前の札の選択など）だけ

## 2. 名前空間

モジュールではなく、`globalThis.Dopa` に登録する普通のスクリプト（`docs/dev-plan.md` 8節）。読み込む順は `src/engine/order.json` → `src/ui/order.json`。ファイルを分けるのは自由（例：`career.js`・`rivals.js`・`contest.js`・`ending.js`）。名前空間は次のとおり。

| 名前 | 中身 | 持ち主 |
| --- | --- | --- |
| `Dopa.config` | ゲームの数値と、文の表（審査員12人、持ち味、方針、出来事、分かれ道、事件、二つ名、エンディング、称号） | dev-engine |
| `Dopa.util` | 共通の小道具（ランク、丸め、深いコピー） | dev-engine |
| `Dopa.rng` | シード付き乱数（用途ごとの流れを作る口を足す） | dev-engine |
| `Dopa.rules` | 規則の小さな関数（地力、予選の点、決勝の点の式、事件の確率、見込み、エンディングの重み） | dev-engine |
| `Dopa.engine` | 状態と操作、view、審査員の補足 | dev-engine |
| `Dopa.save` | 保存の形（profile、続きから、v1 の引き継ぎ） | dev-engine |
| `Dopa.sim` | 多数回の自動プレイ（`tools/sim.mjs` が使う） | dev-engine |
| `Dopa.presets` | 見本の局面を作る（9.6節） | dev-engine |
| `Dopa.ui` | 画面 | dev-ui |

## 3. エンジンの入口（T-411 で埋めた）

```js
Dopa.engine.create(options) -> state        // phase 'gacha'
Dopa.engine.apply(state, action) -> { state, events }
Dopa.engine.view(state) -> view             // 画面が読む平らな形（7節）
Dopa.engine.actions(state) -> [action]      // いま出せる操作。空 = 終わった（result を閉じたあと）
Dopa.engine.judgeBook(state | null) -> [judgeCard]   // 審査員12人の補足の中身（7.2節）。state が null なら、プレイの外（タイトルからの名簿）の形
Dopa.engine.resultOf(state) -> result | null
```

- `apply` は渡された `state` を**書き換えない**
- 出せない操作は `{ state, events: [{ type: 'rejected', reason }] }`（例外を投げない。返す `state` は渡したものそのもの）
- `view`・`judgeBook`・`resultOf` はゲームの乱数を引かない（何度呼んでも同じ）。見込みの計算に乱数が要るなら、決まった種の別の乱数を使う（0.1 の `config.outlook` と同じ考え）
- 出せない操作のイベントは `{ type: 'rejected', reason, action }`（`reason` は短い日本語の文、`action` は出された操作の `type`）。出せるかどうかは `actions(state)` に同じ `type` があるかで決める（操作の形が悪い・state がないときも rejected）
- `actions(state)` の要素は操作そのもの（`apply` にそのまま渡せる）。2回押しにする操作には `confirm: true` が付く（4節）。`apply` は `confirm` や、view が足す `label`・`primary` を読まない

### 乱数の流れ（T-411 で決めた）

乱数は用途ごとの流れに分ける。流れの種は `Dopa.rng.stream(seed, name, index)`（プレイの種 `seed`・流れの名前 `name`・年などの番号 `index` を `'/'` でつないだ文字列から、`Dopa.rng.toSeed` で 32bit の整数を作る）。続きから引く流れは、続きの位置（32bit の整数）を `state.rng[name]` に持つ。1つの流れで引く回数が変わっても、ほかの流れの結果は変わらない（`roll` を何回しても審査員の好みは同じ。テスト）。

| 流れ | 種 | いつ引くか | 持ち方 | タスク |
| --- | --- | --- | --- | --- |
| 審査員の好み | `stream(seed, 'judges')` | `create` で1回だけ | 引いた結果を `state.judges` に持つ（流れは残さない） | T-411 |
| 結成ガチャ | `stream(seed, 'gacha')` | `roll` のたびに続きから | `state.rng.gacha` | T-411 |
| その年の自分の年表・分かれ道・事件 | `stream(seed, 'year', 年)` を予定 | — | — | T-412 で決めて書く |
| ライバル・大会・エンディング | `stream(seed, 'rivals', 年)`・`stream(seed, 'contest', 年)`・`stream(seed, 'ending')` を予定 | — | — | T-413〜T-415 で決めて書く |

各流れの中で引く順（変えると、見本と基準画像が変わる。T-416 の合格で固める）：

- **審査員の好み**（`create`）：審査員12人を config の順に、1人ずつ「好きな芸風（`int(6)`。芸風6つの config の順）→ 苦手な芸風があるか（`chance(config.judgePrefs.dislikeChance)`）→ あれば苦手な芸風（好きな芸風を除いた5つから `int(5)`）→ 好きな能力（`int(6)`）」
- **結成ガチャ**（`roll`）：芸風（解放した芸風の並び `state.unlocked` から `int`）→ 2人を順に（見た目 `weighted` → 持ち味の個数 `weighted` → 持ち味ごとに（色 `weighted` → その色の中でコンビがまだ持っていないものから持ち味 `weighted`。候補がなければその1つは飛ばす））→ 能力6つを config の順に揺れ（`between`）→ 破天荒（`between`）→ コンビ名の上の語（`int`）→ 下の語（`int`）

### create が返す state（T-411 の範囲）

`{ v: 2, seed, mode, unlocked, phase: 'gacha', rng: { gacha }, gacha: { rolls, reels }, combo, abilities, chaos, popularity, yearStart, year, judges, panel, history }`。`create` はまだガチャを引かない（`combo` は null、`actions` は `roll` だけ）。画面は「結成する」で `create` → `roll` を続けて呼ぶ。中身の名前は画面が読まない（画面は `view` と `judgeBook` だけを読む）。

- `combo`：`{ name, style, members: [{ role, look, traits }], look, stars }`（2人の見た目からコンビの見た目を決める。Q-11）
- `judges`：12人ぶん `{ key, likeStyle, dislikeStyle（null あり）, likeAbility, bond, revealed, finals: [{ year, score }] }`
- `panel`：今年の審査員7人の key（発表の前は null。T-413）

### create の options

| 名前 | 中身 |
| --- | --- |
| `seed` | 整数か文字列 |
| `mode` | `'normal'`（通常）/ `'easy'`（接待） |
| `unlocked` | 解放した芸風の key の配列（保存の `profile.unlocked`）。はじめから使える3つは渡さなくても入る。知らない key は無視する。`state.unlocked` は config の芸風の並び順 |

省いた `seed` は 1、知らない `mode` は `'normal'`。

## 4. 局面（phase）と画面（骨組み。T-411〜T-415 で埋める。gacha と2回押しの印は T-411 で埋めた）

1プレイ＝結成から最長10年。phase は次のとおり（名前は変えてよいが、画面との対応は変えない）。

| phase | いつ | 主な操作 | 画面 |
| --- | --- | --- | --- |
| （state なし） | — | — | `title`、`book`、`judges`（プレイの外の名簿） |
| `gacha` | 結成ガチャ | `roll`（何度でも）、`commit`（この2人でいく） | `gacha` |
| `year` | 年のはじめ | `policy`（方針。「先輩と飲み歩く」は審査員の key を添える） | `year` |
| `timeline` | 年表が止まったところ（予選の敗退、10月まで流れ終わった、など） | `next` | `timeline` |
| `fork` | 分かれ道 | `choose`（2〜3択の添字） | `fork` |
| `incident` | 事件 | `next` | `incident` |
| `stage` | 準々決勝・準決勝・敗者復活戦 | `perform`、`next` | `stage` |
| `lineup` | 決勝の顔ぶれ | `order`（1本目に出すネタ：鉄板／勝負） | `lineup` |
| `final` | 決勝（出番のくじのあと） | `perform`、`next` | `final` |
| `vote` | 最終決戦 | `perform`、`next` | `vote` |
| `yearEnd` | 年末のまとめ | `continue`、`disband`（10年目と引退のあとはなく `next`） | `yearEnd` |
| `ending` | その後の人生 | `next` | `ending` |
| `result` | 結果 | `finish`（1回だけ） | `result` |

決めておくこと（埋めるタスク）：

- 年表の進め方（T-412）：`policy` を受けたら、エンジンは止まるところ（分かれ道・事件・予選での敗退・10月の終わり）まで月を進め、その間の行をイベントで返す。止まるところでだけ phase が変わる。「伝説の一日」などの大当たりは止めずに、行に印を付ける（UI が短い札を出して自動で進む）
- 大会に出ない年（活動自粛で出られない、優勝のあとに続けた王者の年）の流れ（T-412・T-414）
- **2回押しの印（T-411 で決めた）**：取り返せない操作は、`actions(state)` の要素に `confirm: true` を付ける（`disband` など。T-415）。`view.actions` にもそのまま付く。UI は `confirm` の付いた操作を2回押し（`data-confirm`）にし、いちばん下に置かない。主ボタン（`data-primary`）にする操作は `view.actions` の `primary: true`（並びの最後の、`confirm` のない操作）
- **gacha（T-411）**：`create` の直後は `roll` だけ（ボタンの文字「結成する」）。1回以上引いたら `roll`（「引き直す」）と `commit`（「この2人でいく」。1回押しの主ボタン。Q-12）。`roll` は何度でも出せる。`commit` で `phase: 'year'`、`year: 1` に入る
- **year（T-411 の時点）**：T-412 までは `year` で止まる（`actions` は空。終わったわけではない）。T-412 で `policy` が入る
- 「続きから」で保存してよい区切り（年のはじめ、分かれ道、大会のラウンドの区切り。企画書12節）を `view.checkpoint` で示す（T-415）
- ライバルの組の扱い：決勝・最終決戦で相手の組の点は、自分と**同じ式**で、エンジンが出す（UI は止まり方の演出だけ。T-414）

## 5. 操作（action）（骨組み）

```js
{ type: 'roll' }                               // 結成ガチャを引く（引き直し）
{ type: 'commit' }                             // この2人でいく
{ type: 'policy', key: 'theater' }             // 今年の方針。key は config の方針の key
{ type: 'policy', key: 'drink', judge: 'gonda' }   // 先輩と飲み歩く（会に顔を出す審査員）
{ type: 'choose', index: 0 }                   // 分かれ道の選択
{ type: 'order', first: 'steady' }             // 決勝の1本目（'steady' 鉄板 / 'gamble' 勝負）。もう1本は最終決戦用
{ type: 'perform' }                            // 舞台・決勝・最終決戦でネタを披露
{ type: 'next' }                               // 進む
{ type: 'continue' } / { type: 'disband' }     // 年末：続ける／解散する
{ type: 'finish' }                             // 結果を閉じる
```

key の名前（T-411 で config に決めた。`config.js` の表の並び順）：

| 種類 | key（ラベル） |
| --- | --- |
| 芸風 `config.styles` | `shabekuri`（しゃべくり）、`konto`（コント漫才）、`system`（システム漫才）、`venom`（毒舌）、`double`（ダブルボケ）、`kaien`（怪演） |
| 能力 `config.abilities` | `boke`（ボケ）、`tsukkomi`（ツッコミ）、`structure`（構成）、`acting`（演技）、`adlib`（対応）、`presence`（圧） |
| 持ち味・金 `config.traits` | `read_room`（場を読む）、`own_style`（自分たちの型）、`raw_power`（理屈抜き）、`beloved`（応援される人柄）、`word_demon`（言葉の鬼） |
| 持ち味・青 | `goodwill`（好感度の盾）、`tightrope`（綱渡り上手）、`self_mock`（自分から落とす）、`flash`（一閃ツッコミ）、`leadoff`（一番手でも平気）、`silhouette`（影絵で分かる）、`soft_tough`（こわもて優しい）、`swap`（入れ替わり） |
| 持ち味・赤 | `tinder`（火種持ち）、`night_post`（深夜の投稿癖）、`divisive`（賛否両論）、`niche`（通好み）、`too_pretty`（顔が良すぎる）、`short_breath`（息切れ） |
| 持ち味の色 `config.traitColors` | `gold`（金）、`blue`（青）、`red`（赤） |
| 方針 `config.policies` | `theater`（劇場で叩き上げ）、`writing`（ネタ作りにこもる）、`tv`（テレビで売る）、`underground`（地下ライブで尖る）、`drink`（先輩と飲み歩く。`judge` を添える） |
| 審査員 `config.judges` | `gonda`（権田 鉄心）、`makabe`（真壁 論）、`onimaru`（鬼丸 しぶき）、`yunohana`（湯ノ花 ぬくみ）、`hayase`（早瀬 キララ）、`daimon`（大門 寿一）、`nomita`（鑿田 匠）、`fudesaka`（筆坂 ペン太）、`tomoshibi`（灯 もぎり）、`makuai`（幕間 ゆらぎ）、`kamenoya`（亀の家 長寿）、`anizaki`（兄崎 ハジメ） |
| 役 `config.roles` | `boke`（ボケ）、`tsukkomi`（ツッコミ） |
| 見た目 `config.gauges.looks` | `plain`（ふつう）、`flashy`（華あり）、`striking`（強烈） |
| 破天荒の帯 `config.gauges.chaos.bands` | `model`（優等生）、`fine`（ちょうどいい）、`risky`（危ない）、`danger`（危険水域） |
| 破天荒への向き `config.judgeStances` | `dignity`（品格）、`neutral`（ふつう）、`wild`（型破り） |
| 採点の傾向 `config.judgeScorings` | `lenient`（甘め）、`normal`（ふつう）、`harsh`（辛め）、`wide`（ばらつき大） |
| モード `config.modes` | `normal`（通常）、`easy`（接待） |

## 6. イベント（events）（骨組み）

1回の `apply` が返すイベントは、起きた順に並ぶ。演出はこの順に見せる。種類の名前と中身は、実装のタスクがこの節に表で書く（0.1 の6節の形）。少なくとも次のことが分かるイベントを出す。

| いつ | 中身（要点） | タスク |
| --- | --- | --- |
| ガチャを引いた | 芸風・2人（役・見た目・持ち味）・能力6・破天荒・素質の星・コンビ名。リールを止める位置（表の添字） | T-411 |
| 月が進んだ（年表の1行） | 7.3節の行そのもの | T-412 |
| 分かれ道が出た／選んだ | 文、選択肢と、選んだ結果の増減 | T-412 |
| 事件 | 重さ（ボヤ・活動自粛・引退）、文、増減、大会に出られなくなったか | T-412 |
| 予選（1〜3回戦） | 年表の行として（点数、ボーダー、差、通過か） | T-412・T-413 |
| 準々決勝・準決勝・敗者復活戦 | 出来のリール、点数、ボーダーか順位、通過か。準決勝は約30組の順位表 | T-413 |
| 今年の審査員の発表 | 7人（入れ替わった人の印）、縁、分かっている好み | T-413 |
| 決勝の顔ぶれ | 10組（敗者復活の枠を含む）、前評判、二つ名 | T-414 |
| 出番のくじ・決勝の1組ずつの点 | 組ごとに審査員7人の点と合計、暫定の上位3組。自分の組は出来のリールも | T-414 |
| 最終決戦の票 | 7票（審査員の並び順）、組ごとの票、優勝 | T-414 |
| 年末のまとめ | 自分の到達、ライバルのニュース3〜5行、縁の変化 | T-413・T-414 |
| 終わり | 終わり方（満了・解散・引退）、エンディング、新しく解放した芸風・新しく見たエンディング・持ち味 | T-415 |
| 出せない操作 | `{ type: 'rejected', reason }` | T-411 |

T-411 で決めたイベント：

| type | いつ | 中身 |
| --- | --- | --- |
| `rolled` | `roll` | `count`（何回目の引きか）、`reels: { style, upper, lower }`（リールを止める位置。`style` は `view.gacha.reels.style.items` の添字、`upper`・`lower` はコンビ名の語の添字）、`combo`・`abilities`・`gauges`（引いた直後の view と同じ形。7.1節） |
| `formed` | `commit` | `combo`（view と同じ形） |
| `yearStarted` | `commit`（のちに年のはじめごと） | `year`、`yearLabel`（「1年目」） |
| `rejected` | 出せない操作 | `reason`（短い日本語の文）、`action`（出された操作の `type`） |

## 7. view（画面が読む形）（骨組み）

### 7.1 上の段

全部の phase で、少なくとも次がある（名前は埋めるタスクが決める）。

- `phase`、`version`（`'0.2'`）、`title`、`tournament`（`'笑い納め杯'`）、`mode`・`modeLabel`
- `year`（1〜10）と、その見せ方（「3年目」）、いまの月（年表の途中なら）
- コンビ：名前、芸風、素質の星、2人（役・見た目・持ち味（名前・色・効果の短い説明））
- 能力6つ `{ key, label, value, rank, delta }`（ランクは G〜S）
- ゲージ：破天荒（値、帯の呼び名、**毎月の事件の確率の％の文字列**、危険水域が近いか）、人気、見た目
- 審査員12人の短い形（key、名前、肩書き、表示名「権田 鉄心（重鎮）」、縁、今年の審査員か（発表の前は分からない））。補足の中身は 7.2節
- いま出せる操作の一覧（`actions(state)` と同じもの。ボタンの文字と 2回押しの印つき）
- `checkpoint`（続きから保存してよい区切りか）
- phase ごとの中身：`gacha`、`year`（方針5つの札：よく伸びる・ゲージ・損の文、予選の見込み）、`timeline`、`fork`、`incident`、`stage`、`lineup`、`final`、`vote`、`yearEnd`、`ending`、`result`
- `history`：年ごとの1行の要約（何年目、方針、到達、主な出来事）と、今のコンビのこれまでの年表（「これまでの年表」で読み返す）

T-411 で決めた名前（gacha と year のはじめの範囲。ほかの phase の中身は埋めるタスクが足す）：

| 名前 | 中身 |
| --- | --- |
| `phase`・`version`・`title`・`tournament`・`mode`・`modeLabel` | 上のとおり（`modeLabel` は「通常」「接待」） |
| `year`・`yearLabel`・`years`・`month` | 何年目（ガチャのあいだは 0）、「3年目」（ガチャのあいだは null）、全部の年数（10）、年表の途中の月（T-412 まで null） |
| `combo` | 引く前は null。`{ name, style: { key, label, feature }, stars, look: { key, label, effect }, members: [{ index, role, roleLabel, look, lookLabel, traits: [{ key, label, color, colorLabel, effect }] }], traitCount }` |
| `abilities` | 引く前は null。`[{ key, label, value, rank, delta }]`（config の順。`delta` はその年のはじめからの増減。ガチャのあいだは 0） |
| `gauges` | 引く前は null。`{ chaos: { label, value, band, bandLabel, incidentRate, incidentText, dangerNear, dangerText }, popularity: { label, value }, look: { key, label } }`。`incidentText` は毎月の事件の確率の％の文字列（「0.5%」「6%」「10.5%」。接待は半分）。`dangerNear` は破天荒が `config.gauges.chaos.warnAt`（70）以上で80未満のとき true、`dangerText` は「危険水域が近い」（そうでなければ null） |
| `judges` | 12人 `[{ key, name, title, display, bond, panel, panelLabel }]`。`panel` は `'before'`（発表前）／`'in'`（今年の審査員）／`'out'` |
| `actions` | `actions(state)` の操作に `label`（ボタンの文字）と `primary`（主ボタン）を足したもの。2回押しは `confirm: true` |
| `checkpoint` | T-411 では `year` のはじめだけ true（ほかの区切りは T-412〜T-415） |
| `gacha` | phase が `gacha` のときだけ。`{ rolls, reels }`。`reels` は引く前は null、引いたあとは `{ style: { index, items }, upper: { index, items }, lower: { index, items } }`（`items` はリールに並べる文字の配列、`index` は止まる位置） |
| `yearPlan` | phase が `year` のときだけ（`year` は年の数に使うので、方針の札はこの名前）。T-411 では `{ policies: [{ key, label, growsText, gaugeText, costText, needsJudge }] }`。見込み・去年の結果・危険水域の知らせは T-412 |
| `history` | T-411 では空の配列（T-412） |

### 7.2 審査員の補足（judgeCard）

**補足ウィンドウの中身は、すべてエンジンが作る。** UI は名前が押されたら、`judgeBook(state)` の該当の1枚を描くだけ。

- 名前、読み、肩書き、表示名、どんな人か（2〜3行。企画書7節の表の文）
- 破天荒への向き（品格／ふつう／型破り）と、採点の傾向（甘め・辛め・ばらつき大）
- 好きな芸風・苦手な芸風・好きな能力：分かっていれば名前、まだなら「？」。どうすれば分かるかのヒント（縁30／審査員の年に決勝に出る／持ち味「場を読む」）
- 自分との縁（0〜100。バーで描く値）
- 今年の審査員か（発表の前は「発表前」）
- 決勝で自分に付けた点の記録（年と点）

judgeCard の名前（T-411 で決めた。`judgeBook` は config の審査員の順に12枚）：

| 名前 | 中身 |
| --- | --- |
| `key`・`name`・`kana`・`title`・`display`・`about` | 企画書7節の表のまま。`display` は「権田 鉄心（重鎮）」 |
| `stance` | `{ key, label, note }`（品格／ふつう／型破り。`note` は「破天荒が高いと減点」など） |
| `scoring` | `{ keys, label }`（`label` は「辛め・ばらつき大」のように「・」でつないだ文字） |
| `prefsKnown` | 好みが明かされているか：縁が `config.judgePrefs.revealBond`（30）以上／その人が審査員の年に決勝に出た（`state.judges[i].revealed`。T-414 で立てる）／結成したコンビ（2人のどちらか）が持ち味「場を読む」を持つ。ガチャの途中と `judgeBook(null)` では false |
| `likeStyle`・`dislikeStyle`・`likeAbility` | `{ known, key, label }`。分からなければ `{ known: false, key: null, label: '？' }`。苦手な芸風がない人は、分かったら `{ known: true, key: null, label: 'なし' }` |
| `hint` | 分かっていないときの「縁が30以上になる／その人が審査員の年に決勝に出る／持ち味「場を読む」で分かる」。分かっていれば null |
| `bond`・`bondMax` | 縁（0〜100）と上限（100） |
| `panel`・`panelLabel` | `'before'`「発表前」／`'in'`「今年の審査員」／`'out'`「今年は審査員ではない」 |
| `finals` | `[{ year, yearLabel, score }]`（決勝で自分に付けた点。T-414 で積む） |

`judgeBook(null)`（プレイの外の名簿）は、好みが全部「？」とヒント、縁0、「発表前」、`finals` は空。

### 7.3 年表の行

年表の行は、エンジンが**表示に使う形まで作って**渡す。

- 月（1〜12）と見せ方（「4月」）、出来事の種類（活動・予選・分かれ道・事件・大当たり・王者の仕事、など）
- 出来事の名前（「劇場の顔に」）と、増減の一覧 `[{ key, label, delta }]`（能力、ゲージ、縁）
- 予選の行は、点数・ボーダー・差・通過か・「あと◯点」
- **文の中の審査員は、部品で渡す**：`[{ text: '先輩の' }, { judge: 'gonda', text: '権田 鉄心（重鎮）' }, { text: 'に飲みに誘われた' }]` の形。UI は `judge` のある部品を押せる名前にするだけで、文を切り分けない
- 止まった行か（分かれ道・事件・敗退）、大当たりの印

### 7.4 phase ごとの中身（埋めるタスク）

| 中身 | 要点 | タスク |
| --- | --- | --- |
| `gacha` | リール3本の結果、素質の星、引いた回数（T-411 で埋めた。名前は 7.1節の表） | T-411 |
| `year` | 方針5つの札（企画書5節の表の文）、1〜3回戦の見込み、去年の結果、危険水域の知らせ | T-412 |
| `timeline` | その年の行（7.3節）、止まった理由、次に進む先 | T-412 |
| `fork` | 文（部品の形）、2〜3の選択肢と、それぞれの増減の目安 | T-412 |
| `incident` | 重さ、文、増減、休む月、大会に出られるか | T-412 |
| `stage` | ラウンド（準々決勝・準決勝・敗者復活戦）、披露の前の見込み、披露のあとの点・ボーダーか順位・差・通過か。準決勝の順位表、敗者復活の投票、今年の審査員の発表 | T-413 |
| `lineup` | 10組の一覧（前評判、コンビ名、芸風、結成何年目、決勝何回目、二つ名、自分の印）、今年の審査員7人（好み、縁）、ネタ2本の説明 | T-414 |
| `final` | 出番順の10組（披露したか、7人の点、合計、順位）、暫定の上位3組、自分の点（7人）、「あと◯点」 | T-414 |
| `vote` | 3組、7票（1票ずつ開く順）、票の数、優勝 | T-414 |
| `yearEnd` | 自分の到達、ライバルのニュース、縁の変化、続ける／解散（王者の年の知らせ、10年目はエンディングへ） | T-413・T-414・T-415 |
| `ending` | エンディングの題名、その後の人生の3〜4行、10年の年表の要約 | T-415 |
| `result` | 実績（何年目で優勝、なければ最高の到達、決勝の回数、終わり方、称号）、コピーの文面（URL・ハッシュタグなし）、新しく解放した芸風、新しく見たエンディング・持ち味 | T-415 |

## 8. 保存（骨組み。T-415 で埋める）

```js
Dopa.save.empty() -> profile
Dopa.save.add(profile, state) -> { profile, record, unlocked, newEndings, newTraits }   // 終わったプレイ（result）を足す
Dopa.save.serialize(data) -> string
Dopa.save.parse(string) -> { profile, run, broken }     // 壊れていても例外を投げない
Dopa.save.importV1(stringV1) -> profile の足し分        // 0.1 の名鑑（dopamanzai.v1）の引き継ぎ
Dopa.save.suspend(state) -> run / resume(run) -> state | null   // 続きから（形が合わなければ null）
```

決めておくこと：

- キーは `dopamanzai.v2`（企画書12節）。1つのキーに profile と途中のプレイ（run）を入れるか、分けるか
- profile：名鑑（30組まで）、優勝の回数、最速の優勝の年、エンディングの図鑑、持ち味の図鑑、解放した芸風、0.1 から引き継いだ記録
- 0.1 のキー `dopamanzai.v1` は**読むだけで消さない**（公開中の 0.1 と同じ端末で遊ぶ人がいる）。引き継ぎは1回だけ（引き継いだ印を profile に持つ）
- 名鑑の1組に残すのは年ごとの1行の要約まで（10年分の年表をそのまま30組分は残さない。「これまでの年表」で読み返すのは、今のコンビと名鑑の要約）
- 読み書きは UI 側（`src/ui/storage.js`）で必ず try/catch に包む。`?seed=`・`?screen=`・`?preset=`・`?selftest` で開いたときは保存しない（0.1 と同じ）
- 途中のプレイの形の版（format）。エンジンの版が変わって読めない run は `resume` が null を返し、UI は「続きから」を出さない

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
| `data-confirm` | 2回押しのボタン（解散する・途中のプレイを消して新しく結成する、など取り返せない選択）。いちばん下の行に置かない |
| `data-nowrap` | 1行で見せる文字（能力名など）。折れたら不合格 |
| `data-name` | コンビ名・審査員の名前。`"clip"` は末尾を「…」で省いてよい小さな枠 |
| `data-judge="key"` | 押すと審査員の補足ウィンドウが開く名前（0.2 で足す）。どの画面でも同じ部品を使う |
| `data-allow-overflow` / `data-allow-scroll` | はみ出し／縦に1画面の検査から外す（意図したものだけ。どの画面で使ってよいかは `docs/backlog.md` の M2 の完了条件に書く） |
| CSS の `--tap-min`・`--fs-min` | タップする場所の最小（44px）と、文字の最小（12px。企画書 U6） |

見本（`listPresets()`）は、開くたびに同じ見た目になるようにする（乱数を固定し、時刻や終わらないアニメーションを入れない）。年表のように流れる画面の見本は、流れ終わった見た目にする。e2e が基準画像と許容0画素で比べる（S-01）。

### URL の引数

| 引数 | 中身 |
| --- | --- |
| `?screen=名前` | その画面を直接開く |
| `?preset=名前` | その画面の見本 |
| `?seed=N` | 乱数のシードを固定する（このとき保存しない） |
| `?selftest` | 画面内の自己テストを走らせる |
| `?name=long` | コンビ名を長い見本にする（名前の折れの確認） |

## 9.5 バランス検証の入口（骨組み。T-416 で埋める）

```js
Dopa.sim.playOne({ seed, mode, strategy, bondsOff }) -> summary   // 1プレイ（最長10年）
Dopa.sim.many({ n, mode, strategy, bondsOff, seedFrom }) -> [summary]
Dopa.sim.stats(rows) -> { ... }   // I1〜I13 を測るのに要る数
```

- `strategy`：`'smart'`（かしこい：能力の低いところと審査員の好みを見て方針を選び、破天荒を60前後に保つ。解散しない）、`'random'`（でたらめ。シードから作った別の乱数で選ぶので、ゲームの乱数の流れは変わらない）、`'aggressive'`（攻め：毎年「地下ライブで尖る」か「先輩と飲み歩く」、分かれ道はいつも攻める）。企画書15節
- `bondsOff`：決勝の点の式の縁の項を0にする（I8 の比べ方。ほかの乱数の流れは変えない）
- summary に少なくとも：終わり方、終わった年、優勝の年（なければ null）、決勝に出た年、事件で引退したか、分かれ道の回数、エンディングの key、決勝の順位（年ごと）、決勝の顔ぶれ（前年の決勝に出た組の数、初の決勝の組の数）
- `tools/sim.mjs` が同じこのコードを使い、企画書15節の I1〜I13 ごとに合否を出す。最後の行は `結果: 合格数/13 合格`。既定の回数で gate の中で回せる時間（目安10分以内）にし、`--quick` を持つ

## 9.6 見本（preset）を作る入口

```js
Dopa.presets.list() -> [{ screen, preset }]
Dopa.presets.make(screen, preset) -> { seed, state, events, view, profile } | null   // 知らない見本は null
```

ふつうの操作（シード＋操作の並び。方針と分かれ道は sim の「かしこい」で選ぶ）で作り、条件に合う局面を、決まったシードから順にためして最初に見つけたものを返す（何度呼んでも同じ。0.1 と同じ考え）。`preset` が null（`?screen=X` だけ）のときは、下の表の「（なし）」の局面を描く。

| screen | preset | 局面 |
| --- | --- | --- |
| `title` | （なし） | 初めて（profile は空。続きからなし） |
| `title` | `returning` | 続きからあり（6年目の途中の run）、名鑑と図鑑に記録あり |
| `gacha` | （なし） | 1回引いたところ（ふつうの引き） |
| `gacha` | `rich` | 文字がいちばん多い引き（2人とも持ち味2個、金を含む） |
| `judges` | （なし） | 名簿12人。プレイ中の3年目（縁のある人、好みが見えた人、今年の審査員の印が混ざる） |
| `judges` | `popup` | 補足ウィンドウが開いている（縁30以上で好みが見えている人。決勝で付けた点の記録あり） |
| `year` | （なし） | 2年目のはじめ（去年の結果あり）。方針5つの札 |
| `year` | `drink` | 「先輩と飲み歩く」を選び、審査員12人から1人を選ぶところ |
| `year` | `danger` | 破天荒が危険水域の近く。知らせと事件の確率％ |
| `timeline` | （なし） | 1〜10月が流れ終わり、3回戦を通って準々決勝へ進むところ（行がいちばん多い） |
| `timeline` | `miss` | 予選で「あと1〜3点」で敗退して止まったところ |
| `timeline` | `champ` | 優勝した次の年（王者の仕事。大会の行がない） |
| `fork` | （なし） | 2択の分かれ道 |
| `fork` | `judge` | 審査員が出てくる分かれ道（名前と肩書き。3択があれば3択） |
| `incident` | （なし） | 炎上・活動自粛（休む月、大会に出られるか） |
| `incident` | `retire` | 引退（その後の人生へ） |
| `stage` | （なし） | 準々決勝の披露の前（ボーダー、見込み） |
| `stage` | `qf` | 準々決勝を通過し、今年の審査員7人の発表が出たところ |
| `stage` | `semi` | 準決勝の順位が出て、決勝に進んだところ |
| `stage` | `revival` | 敗者復活戦で復活したところ |
| `lineup` | （なし） | 決勝の顔ぶれ（10組、審査員7人、ネタの順番の選択） |
| `final` | （なし） | 出番のくじのあと、自分の番の前（先の組の点と暫定の上位3組） |
| `final` | `scored` | 自分の点（7人）が出て、最終決戦に進んだところ |
| `final` | `out` | 決勝で4位以下（「あと◯点」） |
| `vote` | （なし） | 最終決戦の披露の前（3組） |
| `vote` | `win` | 7票が開いて優勝したところ |
| `yearEnd` | （なし） | ふつうの年末（到達、ライバルのニュース3〜5行、縁の変化、続ける／解散） |
| `yearEnd` | `champion` | 優勝した年の年末（続けた年は大会に出ない知らせ） |
| `yearEnd` | `last` | 10年目の年末（続ける／解散はなく、エンディングへ） |
| `ending` | （なし） | 10年の満了のエンディング |
| `ending` | `retire` | 事件で引退のエンディング |
| `result` | （なし） | 優勝しないで終わった結果 |
| `result` | `win` | 優勝して終わった結果（芸風の解放、新しいエンディングの知らせ） |
| `book` | （なし） | 空 |
| `book` | `some` | 名鑑（8組以上、優勝1回以上、0.1 から引き継いだ記録を含む） |
| `book` | `endings` | エンディングの図鑑（見たもの＋「？」と条件のヒント）と持ち味の図鑑 |
| `book` | `history` | これまでの年表（1つのコンビの10年の要約） |

- 全37の局面（15画面＋見本22）。画面の担当は、足りないと分かった見本を足してよい（報告に書く）
- `events` は、その局面に入った操作のイベント（演出の見本に使ってよい。見本は動きを止めた見た目にする）

## 10. 変えるとき

この約束を変えるときは、PM の承認が要ります（`CLAUDE.md`）。変えたら、この文書と `docs/decisions.md` の両方を直してから、エンジンとUIの担当に伝えます。骨組みの節（3〜8節・9.5節）を埋めるのは、変えることに当たりません（埋めたタスクのコミットに入れ、検証の qa が約束と実装が合うかを見る）。
