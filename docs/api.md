# ドパ漫 エンジンとUIの約束

持ち主：PM（変えるときは PM の承認が要る。`CLAUDE.md`）。

**0.2「結成10年物語」（M2）の約束です。** 0.1（1大会3分）の約束は git の履歴（`f2b92f8` までの `docs/api.md`）にあります。企画の作り直し（D-U6）で、0.1 の 3〜8節・9.5節・9.6節は 0.2 のものに置き換えます。

- この文書の 3〜8節・9.5節は、M2 の計画（2026-12-19、PM）で**骨組み**（節と、決めておく約束の要点）だけを書いた（3〜8節と 9.6節は T-415 までに埋めた。9.5節は T-416 で埋める）。**細かい名前と中身は、実装するエンジンのタスク（`docs/backlog.md` の T-411〜T-416）で dev-engine が埋める。** 埋めるときは、骨組みの約束（とくに1節と「UI が持たないもの」）を変えない。変える必要があれば、報告に「api.md の約束を変えたい」と書いて PM に上げる
- 9.6節の見本の画面と名前は、PM が決めた（画面のタスクの完了条件と同じ）。局面の中身は T-415 で dev-engine が作る
- T-401 で画面を title だけにし、T-411 で 0.1 のエンジン（型・札・1大会の流れ・0.1 の保存・sim・見本）を片付けた。T-411 のあとのエンジンは、結成ガチャから1年目の `year` に入るところまで（`Dopa.save`・`Dopa.sim`・`Dopa.presets` は T-415・T-416 で作る。それまでは名前空間がない）
- T-412 で1年の流れ（方針・年表・1〜3回戦・分かれ道・事件・縁・持ち味の年の効き・接待）を足した。3回戦を通ったあとの準々決勝から先は T-413・T-414 で差し込む。それまでは年表の `next` で年末（仮）へ進み、10年目の年末と引退の事件のあとは、エンディング（仮）→ 結果（仮）で終わる（T-415 で作り直す）
- T-413 でライバル40組（`src/engine/contest.js`、`Dopa.contest`）、準々決勝・準決勝・敗者復活戦の舞台（phase `stage`）、今年の審査員の発表、年末のニュースを足した
- T-414 で決勝の顔ぶれ（phase `lineup`）・決勝（`final`）・最終決戦（`vote`）・王者の年を足した（`src/engine/final.js`、`Dopa.final`）。準決勝で上位9組に入るか敗者復活戦を勝つと決勝の顔ぶれへ進む。10組すべてを企画書8節の同じ式で採点する（`Dopa.rules.finalScore`）。D-009 (4) でライバルの毎年の乱数をライバルごとの流れに分けた（3節。T-413 のライバルの値は変わった）。D-006 (2) で持ち味「場を読む」の明かしを決勝の顔ぶれからにした（7.2節）。D-009 (2) で二つ名の付き方を直した（7.4節）
- T-415 で終わり方（年末の続ける／解散、10年の満了、事件で引退）・エンディング20種・結果と称号・芸風の解放（`src/engine/ending.js`、`Dopa.ending`）、保存 v2（続きから・名鑑・図鑑・0.1 の名鑑の引き継ぎ。`src/engine/save.js`、`Dopa.save`）、見本37（`src/engine/presets.js`、`Dopa.presets`）、自動プレイの選び方（`src/engine/sim.js`、`Dopa.sim.choose`。`playOne`・`many`・`stats` は T-416）を足した。PM から預かった直し：7.1節の `view.yearEnd` の一覧に `final` を足し、7.4節の `view.vote.groups` の組の形を実装に合わせて書いた
- T-416 で `Dopa.sim` の `playOne`・`many`・`stats` と `bondsOff` を足し（9.5節）、`tools/sim.mjs` が I1〜I13 を全部測るようにした。バランスの調整は `config.js` の値だけ（規則の形は変えていない）。乱数の引く順はここで固めた（3節）。PO の決定で直したもの：年末（`yearEnd`）も区切り（D-011 (5)）、「事件なし」にボヤを数えない（D-011 (2)）、見本に `year:popup`・`ending:disband` を足して39（D-011 (4)）、9.6節の表を `Dopa.presets.list()` の並びに（D-012 (3)）

## 1. 原則

- エンジンは**純粋な関数**。状態と操作を受け取り、新しい状態とイベントを返す。DOM、`localStorage`、`Date.now()`、`Math.random()` に触らない
- 乱数はシード付き。**同じシードと同じ操作の並びなら、必ず同じ結果になる**
- **乱数は用途ごとの流れに分ける**（例：結成ガチャ／その年の自分の年表／ライバル／大会／エンディング。年ごとに流れの種を作る）。1つの規則を足しても、ほかの流れの結果が変わらないようにする（見本と基準画像を守る。0.1 の「1本の流れに足すときは最後に足す」より強い約束）。分け方と種の作り方は T-411 で決めて 3節に書く
- 乱数の引く順は **T-416（バランス）で固めた**（3節）。そのあと（画面のタスクが基準画像を作ったあと）に変えると、見本と基準画像が全部変わる。変えるときは、変える前に報告する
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
| `Dopa.career` | 1年の流れ（`src/engine/career.js`。T-412）。`Dopa.engine` の中から使う内部の名前空間で、画面は読まない | dev-engine |
| `Dopa.contest` | ライバルと大会の舞台・今年の審査員の発表・年末のニュース（`src/engine/contest.js`。T-413）。`Dopa.engine` の中から使う内部の名前空間で、画面は読まない | dev-engine |
| `Dopa.final` | 決勝の顔ぶれ・決勝・最終決戦（`src/engine/final.js`。T-414）。`Dopa.engine` の中から使う内部の名前空間で、画面は読まない（sim とテストは `breakdown`・`expectedTotal`・`resolveAll` を読む） | dev-engine |
| `Dopa.ending` | 終わり方・エンディングの候補と重みと抽選・称号・芸風の解放・結果（`src/engine/ending.js`。T-415）。`Dopa.engine`・`Dopa.save`・`Dopa.presets` の中から使う内部の名前空間で、画面は読まない（画面は `view.ending`・`view.result` を読む。テストと sim は `context`・`weights`・`draw`・`titleOf`・`earnedStyles` を読む） | dev-engine |
| `Dopa.engine` | 状態と操作、view、審査員の補足 | dev-engine |
| `Dopa.save` | 保存の形（profile、続きから、v1 の引き継ぎ、名鑑・図鑑の画面の形。8節。`src/engine/save.js`。T-415） | dev-engine |
| `Dopa.sim` | 多数回の自動プレイ（`tools/sim.mjs` が使う）。T-415 で遊び方の選び方 `choose` を置いた（見本が使う。9.5節）。T-416 で `playOne`・`many`・`stats` を足した | dev-engine |
| `Dopa.presets` | 見本の局面を作る（9.6節。`src/engine/presets.js`。T-415） | dev-engine |
| `Dopa.ui` | 画面 | dev-ui |

## 3. エンジンの入口（T-411 で埋めた）

```js
Dopa.engine.create(options) -> state        // phase 'gacha'
Dopa.engine.apply(state, action) -> { state, events }
Dopa.engine.view(state) -> view             // 画面が読む平らな形（7節）
Dopa.engine.actions(state) -> [action]      // いま出せる操作。空 = 終わった（result を閉じたあと）
Dopa.engine.judgeBook(state | null) -> [judgeCard]   // 審査員12人の補足の中身（7.2節）。state が null なら、プレイの外（タイトルからの名簿）の形
Dopa.engine.resultOf(state) -> result | null    // 結果（7.4節の view.result と同じ形）。phase が ending・result のときだけ。ほかは null（T-415）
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
| その年の自分の年表・分かれ道・事件 | `stream(seed, 'year', 年)` | `policy` で作り、止まるところまで続けて引く。分かれ道の `choose`・事件の `next` で続きから | `state.rng.year`（次の年の `policy` で作り直す） | T-412 |
| はじめのライバル40組 | `stream(seed, 'rivals', 0)` | `commit` で1回だけ | 引いた結果を `state.rivals` に持つ（流れは残さない） | T-413 |
| その年のライバル1組（事件・縁・大会の出来） | `stream(seed, 'rivals', 年 + '/' + 組の id)`（例：`'3/r12'`） | `policy` で組ごとに作り、その組の分を全部引く | 引いた結果を `state.season`・`state.rivals` に持つ（流れは残さない） | T-414（D-009 (4)。T-413 は1本の流れ） |
| 名前のない組の点 | `stream(seed, 'rivals', 年)` | `policy` で1回だけ | 引いた結果を `state.season.fillers` に持つ | T-414 |
| 年末のライバル1組の伸び | `stream(seed, 'rivalGrow', 年 + '/' + 組の id)` | 年末（`yearEnd` に入るとき）に組ごとに1回 | 持たない | T-414（D-009 (4)） |
| 年末の新結成の k 組目（0から） | `stream(seed, 'rivalNew', 結成の年 + '/' + k)` | 年末に1組ずつ | 持たない | T-414（D-009 (4)） |
| ライバルの名前の並び | `stream(seed, 'names')` | 組を作るたびに同じ並びを作り直す（`shuffle` を1回） | 持たない | T-414（D-009 (4)） |
| 自分の舞台の出来（準々決勝・準決勝・敗者復活戦・決勝・最終決戦）と、優勝の持ち味 | `stream(seed, 'contest', 年)` | `policy` で作る。`perform` のたびに続きから | `state.rng.contest` | T-413・T-414 |
| 今年の審査員の発表 | `stream(seed, 'panel', 年)` | 発表のとき（準々決勝を通った `perform`、それ以外の年は年末）に1回だけ | 引いた結果を `state.panel` に持つ | T-413 |
| 出番のくじ | `stream(seed, 'final', 年)` | `order`（自分が決勝に出た年）か年末（出ない年）に1回だけ | 引いた結果を `state.season.final.order` に持つ | T-414 |
| 決勝・最終決戦の1組（ライバル・名前のない組） | `stream(seed, 'final', 年 + '/' + 組の id)` | その組が披露するとき。いつ作り直しても同じ値（続きを持たない） | 引いた結果を `state.season.final.scores`・`vote` に持つ | T-414 |
| 決勝・最終決戦の自分の揺れ | `stream(seed, 'final', 年 + '/me')` | 自分が披露するとき（同じく作り直す） | 持たない | T-414 |
| エンディング | `stream(seed, 'ending')` | 終わるとき（年末の `disband`・10年目の年末の `next`・引退の事件の `next`）に1回だけ | 引いた結果を `state.end.ending` に持つ（流れは残さない） | T-415 |

**乱数の引く順は T-416 で固めた**（下の表の流れの分け方・種の作り方と、各流れの中で引く順。T-416 はバランスの調整で `config.js` の値を動かしたが、引く順は T-415 のときから変えていない）。これより後のタスクでエンジンを直すときは、引く順といまある値の意味を変えない。変えざるをえないときは、変える前に報告する（見本と基準画像が全部変わる。1節）。

- sim（`Dopa.sim`。9.5節）の遊び方の選び方の乱数（でたらめの選択と、かしこいの優勝した年の解散）は、ゲームの流れとは別の乱数（`Dopa.rng.toSeed('sim/' + 遊び方 + '/' + シード)` から作る線形合同法。`pick(n)` を呼んだ順に引く）。ゲームの乱数の流れには入らない

各流れの中で引く順（変えると、見本と基準画像が変わる。T-416 で固めた）：

- **審査員の好み**（`create`）：審査員12人を config の順に、1人ずつ「好きな芸風（`int(6)`。芸風6つの config の順）→ 苦手な芸風があるか（`chance(config.judgePrefs.dislikeChance)`）→ あれば苦手な芸風（好きな芸風を除いた5つから `int(5)`）→ 好きな能力（`int(6)`）」
- **結成ガチャ**（`roll`）：芸風（解放した芸風の並び `state.unlocked` から `int`）→ 2人を順に（見た目 `weighted` → 持ち味の個数 `weighted` → 持ち味ごとに（色 `weighted` → その色の中でコンビがまだ持っていないものから持ち味 `weighted`。候補がなければその1つは飛ばす））→ 能力6つを config の順に揺れ（`between`）→ 破天荒（`between`）→ コンビ名の上の語（`int`）→ 下の語（`int`）
- **その年の年表**（`policy`・`choose`・`next`。T-412）：1月から月ごとに、次の順で引く（`src/engine/career.js` の冒頭にも同じことを書いた）
  - 休みの月（活動自粛）：引かない
  - 活動の月（予選のある年の1〜7月、大会に出ない年の1〜12月）：その年の分かれ道が `config.forks.maxPerYear` 回に届いていなければ、分かれ道が出るか（`chance(config.forks.monthlyChance)`）→ 出たら どの分かれ道か（`weighted`。重み＝`weight`×今年の方針の `policyWeight`×王者の仕事の月なら `championWeight`。出る条件に合うものだけ）→ 審査員が要るものは審査員（`int(12)`。先輩と飲み歩くの年の `chosenOrRandom` は選んだ審査員で、引かない）。出なければ 月の出来事の段（`weighted`）→ `grow` の項目ごとに count 回（能力 `int` → 伸び `between`）→ 人気（`between`）→ 破天荒（`between`）→ 縁の審査員（`theater` は3人から `int`、`random` は12人から `int`、`chosen` は引かない）→ 縁（`between`）→ 持ち味の段なら 得るか（`chance(config.traitGain.jackpotChance)`）→ 当たれば 色（`weighted`）→ その色でコンビが持っていないものから持ち味（`int`）→ 付く人（2人の持ち味の数が同じときだけ `int(2)`）
  - 予選の月（8〜10月）：出来のリール（`weighted`）
  - どの月も（休みの月と、敗退した予選の月を除く）、月の中身のあとに事件が起きるか（`chance(rules.incidentRate(...))`）→ 起きたら 重さ（`weighted`）→ 文（`int`）→ 炎上なら 赤の持ち味（`int`）→ 付く人（同じ数のとき `int(2)`）
  - 分かれ道を選んだとき（`choose`）：芸風の抽選の選択肢は 芸風（`int`。解放した芸風のうち今と違うもの）、持ち味が付く選択肢は 付く人（同じ数のとき `int(2)`）。そのあと、その月の事件の抽選から続ける
- **はじめのライバル**（`commit`。T-413、T-414 で名前の引き方を変えた）：40組を並び順に、1組ずつ `newRival`（芸風 `weighted` → 伸びしろ `weighted`（同期は S・A の中から）→ 能力6つを config の順に（揺れ `between` → 上乗せ `between`）→ 破天荒（芸風の幅 `between` → 足し `between`）→ 人気 `between` → 持ち味の数 `weighted` → 持ち味ごとに（色 `weighted` → 持ち味 `int`））。結成2年目より上の組は、続けて「伸びる → 縁を足す → 縁 −5」（`growYears`・`gainBonds`）。並び順の i 番目は結成 (i mod 9)+1 年目で、0番目が同期。id は `'r' + (i + 1)`
- **ライバルの名前**（T-414。D-009 (4)）：上の語＋下の語の全部（600）から自分のコンビ名を除き、流れ `'names'` で `shuffle` した並びの、組を作った枠の番目の名前。枠は、はじめの組が i（0〜39）、結成 n 年目（n ≥ 2）に新しく結成した k 組目が `40 × (n − 1) + k`。枠ごとに決まるので、ライバルどうしでも自分とも重ならず、ほかの組が残る・外れるで名前がずれない（乱数は引かない。`rivalNames` は使った名前の記録で、重なりの確かめには使わない）。D-016 の追加 (a)：枠の順に、並びの「枠の番目」から順に見て、まだどの枠も使っていない名前のうち、上の語が「その時にいるはずの組と自分」でいちばん使われていないものの最初の1つを選ぶ（上の語の重なりを減らす）。「いるはずの組」は枠の数だけで決める（優勝・引退で外れたことは数えず、結成10年目の卒業でだけ外れ、新結成は卒業で減った分を足して40組に戻す（最低2組）と見なす。その年にそれより多く結成した枠は、同じ年の前の枠も数える）。自分の選択で名前が変わらない（D-009 (4)）。乱数の流れ・引く順は変えない
- **その年のライバル1組**（`policy`。流れ `'rivals'` 年/組の id。T-414 で組ごとの流れに分けた）：ライバルの並び順に組ごとに、(1) 事件：起きるか `chance`（毎月の確率 `rules.incidentRate`（通常のモード）を12か月分にしたもの）→ 起きたら 重さ `weighted` → 文 `int`（同期の引退は炎上に読み替える）。(2) 縁：引退していなければ、人数 `weighted` → 1人ずつ審査員 `int`（まだ選んでいない人から）。(3) 大会：出られるなら、1回戦から出来 `weighted`（落ちたらそこまで）→ 準々決勝の出来 `weighted` →（準々決勝を通ったら）準決勝の出来 `weighted` → 敗者復活戦の出来 `weighted`。そのあと流れ `'rivals'` 年で (4) 名前のない組：30 −（準々決勝を通ったライバルの数）組ぶん、点 `between`。自分の操作で引く回数が変わらないので、ライバルの結果は自分の方針や舞台の結果によらない。組ごとの流れなので、ほかの組がいる・いない（自分の優勝で、優勝するはずだった組が残るなど）でも変わらない（テスト。D-009 (4)）
- **年末のライバルの1年**（`yearEnd` に入るとき。10年目は引かない）：卒業・優勝・引退の組を外し、残った組の縁 −5（引かない）→ 並び順に組ごとの流れ `'rivalGrow'` 年/組の id で伸びる（能力6つを config の順に（伸び `between` → 芸風の重みの大きい能力なら足し `between`）→ 人気 `between` → 売れる `chance` →（当たれば）伸び `between` → 破天荒 `between`）→ 新結成 max(2, 40 − 残った数) 組を、k 組目（0から）ごとに流れ `'rivalNew'` 次の年/k で `newRival`。新しい組の id は `'r' + (結成の年 × 1000 + k + 1)`（例：3年目に結成した1組目は `r3001`。`config.rivals.idBlock`）
- **自分の舞台**（`perform`。T-413・T-414）：出来のリール `weighted` を1回（準々決勝・準決勝・敗者復活戦・決勝・最終決戦の順に、出たラウンドだけ。決勝は1本目のネタ、最終決戦は2本目のネタの形）。最終決戦で優勝したら続けて 持ち味（青のうちコンビが持っていないもの）`int` → 付く人 `int(2)`（2人の持ち味の数が同じときだけ）
- **出番のくじ**（T-414）：決勝の10組（`season.final.finalists` の並び）を `shuffle`
- **決勝・最終決戦の1組**（ライバル・名前のない組。T-414）：勝負を1本目に出すか `chance`（破天荒 × `config.rivalGambleFirst`）→ 決勝の出来 `weighted`（1本目のネタの形）→ 揺れ `next` ×7（今年の審査員の並び）→ 最終決戦の出来 `weighted`（2本目のネタの形）→ 揺れ `next` ×7。最終決戦に残らない組も同じ数を引く（流れを作り直すので、引く回数は結果に効かない）
- **決勝・最終決戦の自分の揺れ**（T-414）：揺れ `next` ×7（決勝）→ 揺れ `next` ×7（最終決戦）
- **エンディング**（終わるとき。T-415）：候補（`config.endings` の並び順のうち、条件に当てはまるもの。7.4節）から `weighted` を1回（重み＝基本×倍率の積）。流れは seed だけで決まるので、同じ終わりの状態でもシードが違えば別のエンディングになりうる（D-U5「確定演出は要らない」）
- **今年の審査員**（発表のとき。T-413）：前の年の顔ぶれがなければ 12人を `shuffle` して前から7人。あれば 入れ替わる人数 `weighted`（1か2）→ 抜ける人を1人ずつ `int`（前の年の7人から）→ 入る人を1人ずつ `int`（ほかの5人から）。並びは config の審査員の順

### create が返す state（T-411 の範囲）

`{ v: 2, seed, mode, unlocked, phase: 'gacha', rng: { gacha }, gacha: { rolls, reels }, combo, abilities, chaos, popularity, yearStart, year, judges, panel, history, policy, cursor, contest, champion, winYear, rest, forks, incidents, timeline, stop, fork, incident, yearEnd, end, finished, rivals, rivalSeq, rivalNames, season, stage, prevPanel, panelYear, panelChange }`（`winYear` は T-414）（`policy` から後ろは T-412 で足した1年の流れの持ち物。`rng.year` は `policy` で足す）。`create` はまだガチャを引かない（`combo` は null、`actions` は `roll` だけ）。画面は「結成する」で `create` → `roll` を続けて呼ぶ。中身の名前は画面が読まない（画面は `view` と `judgeBook` だけを読む）。

- `combo`：`{ name, style, members: [{ role, look, traits }], look, stars }`（2人の見た目からコンビの見た目を決める。Q-11）
- `judges`：12人ぶん `{ key, likeStyle, dislikeStyle（null あり）, likeAbility, bond, revealed, finals: [{ year, score }] }`
- `panel`：今年の審査員7人の key（発表の前は null。T-413）
- `yearStart`：その年のはじめの `{ abilities, chaos, popularity }`（view の能力の `delta` の元）。`commit` と `continue`（年のはじめ）で作り直す
- `history`：年ごとの要約（7.1節の `history`）。年末と引退で1行ずつ足す
- `policy`：今年の方針 `{ key, judge }`（`judge` は先輩と飲み歩くだけ。年のはじめは null）
- `contest`：今年の大会 `{ status, round, reach }`。`status` は `pending`（エントリー前）／`entered`／`out`（敗退。`reach` に敗退したラウンドの key）／`qualified`（3回戦を通過）／`barred`（活動自粛で出られない）／`none`（王者の年）
- `champion`：優勝したか（T-414。最終決戦で優勝したときに立てる。立っていると、次の年から大会に出ず、7月に「王者は大会に出ない」、8〜12月は王者の仕事の表。Q-07）。`winYear`：優勝した年（なければ null。T-414）
- `rest`：活動自粛の残りの月（年をまたいで持ち越す）
- `cursor`：年表の続きの位置 `{ month, step, kind }`、`timeline`：今年の年表の行（7.3節）、`stop`：年表が止まった理由 `{ reason }`、`fork`：分かれ道 `{ key, judge, month }`、`incident`：事件の中身、`forks`・`incidents`：今年の分かれ道の数と事件の重さ
- `yearEnd`・`end`・`finished`：年末のまとめ、終わり方 `{ reason, year, month, ending }`（`reason` は `full` 10年の満了／`disband` 解散／`retire` 事件で引退、`year` は終わった年、`ending` はエンディングの key。T-415）、結果を閉じたか
- T-415 で足した持ち物（画面は読まない）：`seen`（`{ endings, traits }`。create の `seenEndings`・`seenTraits`。結果の「新しく見た」の元）、`traitLog`（このプレイで持った持ち味の key。結成した2人の分から始まり、あとから付いた分を足す。外れても消さない。持ち味の図鑑）
- T-413 で足した持ち物（画面は読まない。`view` を読む）：`rivals`（いまいるライバル。1組は `{ id, name, style, growth, formed, abilities, chaos, popularity, traits, bonds, finals, lastFinal, runnerUp, revival, won, sync }`。`formed` は結成した年を自分の年の数え方で（自分の結成が1。結成何年目＝今の年 − formed + 1）、`bonds` は縁のある審査員だけの `{ key: 1〜100 }`、`finals` は決勝に出た回数、`lastFinal`・`runnerUp`・`revival`・`won` はそれぞれ最近の決勝・最終決戦の2位（T-414）・敗者復活から上がった・優勝の年、`sync` は同期。id は3節「はじめのライバル」「年末のライバルの1年」）、`rivalSeq`・`rivalNames`（作った組の数と、このプレイで使った名前）、`season`（今年のライバルの事件・大会の出来と、準決勝・敗者復活戦・決勝・最終決戦の決まり、年末のニュース。年のはじめに片付ける）、`stage`（自分の舞台 `{ round, performed, result }`）、`prevPanel`・`panelYear`・`panelChange`（前の年の7人、発表した年、今年の入れ替わり `{ joined, left, at }`）。`contest` に `qf`・`sf`・`sfTier`・`revival`・`revivalTier`・`log`（自分の舞台の点と、年末に見せるラウンドの結果）を足し、`status` に `final`（決勝に進出）を足した。`out` の `reach` は `r1`〜`r3` に `qf`・`sf`・`revival` を足した
- T-414 で足した持ち物（画面は読まない）：`contest.finalRank`（決勝の自分の順位）・`contest.place`（`final` 決勝で4〜10位／`third`／`runnerUp`／`won`。最終決戦の前は null）。`season.final`：`{ finalists, revival, neta, order, shown, scores, ranking, top, vote, winner, runnerUp, third }`。`finalists` は決勝の10組（準決勝の上位9組を準決勝の順に＋敗者復活の1組）、`revival` は敗者復活の組の id（自分なら `'me'`）、`neta` は自分のネタの順 `{ first, second }`、`order` は出番の順（くじ）、`shown` は出番の順の前から披露した組の数、`scores` は組の id → `{ tier, neta, judges: [今年の審査員の並びの7人の点], total }`、`ranking` は10組が披露し終わったら `[{ id, total, rank }]`、`top` は上位3組、`vote` は最終決戦 `{ order, scores, votes: [{ judge, id }], counts: { id: 票 }, ranking: [{ id, votes, rank }], tie }`、`winner`・`runnerUp`・`third` は最終決戦の1〜3位（自分は `'me'`）。自分が決勝に出ない年は、年末（`yearEnd` に入るとき）に `Dopa.final.resolveAll` がライバルと名前のない組だけで決める（王者の年もライバルの大会は進む）

### create の options

| 名前 | 中身 |
| --- | --- |
| `seed` | 整数か文字列 |
| `mode` | `'normal'`（通常）/ `'easy'`（接待） |
| `unlocked` | 解放した芸風の key の配列（保存の `profile.unlocked`）。はじめから使える3つは渡さなくても入る。知らない key は無視する。`state.unlocked` は config の芸風の並び順 |
| `seenEndings`・`seenTraits` | 前に見たエンディング・持ったことのある持ち味の key の配列（T-415。保存の profile から `Dopa.save.createOptions(profile)` で作る）。結果の「新しく見たエンディング・持ち味」と「新しく解放した芸風」は、これと `unlocked` に入っていないもの。知らない key は捨てる。省くと空 |

省いた `seed` は 1、知らない `mode` は `'normal'`。

## 4. 局面（phase）と画面（T-411〜T-415 で埋めた）

1プレイ＝結成から最長10年。phase は次のとおり（名前は変えてよいが、画面との対応は変えない）。

| phase | いつ | 主な操作 | 画面 |
| --- | --- | --- | --- |
| （state なし） | — | — | `title`、`book`、`judges`（プレイの外の名簿） |
| `gacha` | 結成ガチャ | `roll`（何度でも）、`commit`（この2人でいく） | `gacha` |
| `year` | 年のはじめ | `policy`（方針。「先輩と飲み歩く」は審査員の key を添える） | `year` |
| `timeline` | 年表が止まったところ（予選の敗退、10月まで流れ終わった、など） | `next` | `timeline` |
| `fork` | 分かれ道 | `choose`（2〜3択の添字） | `fork` |
| `incident` | 事件 | `next` | `incident` |
| `stage` | 準々決勝・準決勝・敗者復活戦（T-413） | `perform`（披露の前）、`next`（披露のあと） | `stage` |
| `lineup` | 決勝の顔ぶれ（T-414） | `order`（1本目に出すネタ：鉄板／勝負） | `lineup` |
| `final` | 決勝（出番のくじのあと。T-414） | `perform`、`next` | `final` |
| `vote` | 最終決戦（T-414） | `perform`、`next` | `vote` |
| `yearEnd` | 年末のまとめ | `continue`、`disband`（2回押し。10年目は `next`。引退の事件は年末を通らない） | `yearEnd` |
| `ending` | その後の人生 | `next` | `ending` |
| `result` | 結果 | `finish`（1回だけ） | `result` |

決めておくこと（埋めるタスク）：

- 年表の進め方（T-412）：`policy` を受けたら、エンジンは止まるところ（分かれ道・事件・予選での敗退・10月の終わり）まで月を進め、その間の行をイベントで返す。止まるところでだけ phase が変わる。「伝説の一日」などの大当たりは止めずに、行に印を付ける（UI が短い札を出して自動で進む）
  - **決めたこと（T-412）**：1年は12か月。予選のある年は、1〜7月が活動（7月の活動の行のあとにエントリーの行）、8〜10月が1〜3回戦（年表の行。ボーダー 30・40・50。活動はしない）。分かれ道は活動の月のはじめに抽選し、出たらその月は分かれ道の行になる（その月の活動の行はない）。事件は月の中身のあとに抽選する（休みの月はない）
  - 止まるところと phase：分かれ道 → `fork`（`choose` で続きが流れる）、事件 → `incident`（`next` で続き。引退なら `ending` へ）、予選での敗退 → `timeline`（`stop.reason` が `miss`）、3回戦の通過 → `timeline`（`qualified`）、大会に出ない年の12月の終わり → `timeline`（`yearDone`）。`timeline` の `next` は年末（`yearEnd`）へ。ただし `qualified` の `next` は準々決勝の舞台（`stage`）へ（T-413。ボタンの文字「準々決勝へ」）
  - 予選で敗退したら、その年は年末へ（11〜12月の行は出さない。Q-06）
- 大会に出ない年（T-412 で決めた）：
  - 活動自粛（炎上）：休む3か月（その月の次から）が、今年の7〜12月に1か月でもかかれば、その年は出られない（Q-05）。出られなくなったときに「活動自粛で今年は出場できない」の行を出し、8〜12月のうち休みでない月は「大会のない月」の表で流して12月まで進む（Q-06）。休みは年をまたいで持ち越す
  - 王者の年（Q-07）：ふつうの年と同じく方針を選び、分かれ道・事件（引退を含む）も起きる。7月に「王者は大会に出ない」の行、8〜12月は「王者の仕事」の表。`state.champion` を立てるのは T-414（審査員の発表を年末に出すのは T-413・T-414）
- **2回押しの印（T-411 で決めた）**：取り返せない操作は、`actions(state)` の要素に `confirm: true` を付ける（`disband`。T-415）。`view.actions` にもそのまま付く。UI は `confirm` の付いた操作を2回押し（`data-confirm`）にし、いちばん下に置かない。主ボタン（`data-primary`）にする操作は `view.actions` の `primary: true`（並びの最後の、`confirm` のない操作）
- **gacha（T-411）**：`create` の直後は `roll` だけ（ボタンの文字「結成する」）。1回以上引いたら `roll`（「引き直す」）と `commit`（「この2人でいく」。1回押しの主ボタン。Q-12）。`roll` は何度でも出せる。`commit` で `phase: 'year'`、`year: 1` に入る
- **year（T-412）**：`actions` は方針の操作。先輩と飲み歩く以外の4つは1つずつ `{ type: 'policy', key }`、先輩と飲み歩くは審査員12人ぶん `{ type: 'policy', key: 'drink', judge }`（config の審査員の順）で、全部で16。どれも `apply` にそのまま渡せる。`view.actions` の policy には `primary` を付けない（札と審査員を選ぶのは UI の選びかけの状態で、選んだあとの決めるボタンを UI が主ボタンにする。文字は `view.yearPlan.decideLabel`「この方針でいく」）。先輩と飲み歩くの操作には `judgeDisplay` を足す
- **timeline・incident・ending（T-412）**：`next` だけ（主ボタン。ending は「結果へ」）。**fork**：選択肢ごとに `{ type: 'choose', index }`（並びの最後が主ボタン。分かれ道の最後の選択肢は、いちばん安全なもの）。**yearEnd（T-415）**：1〜9年目は `[{ type: 'disband', confirm: true }, { type: 'continue' }]`（「解散する」は2回押しで主ボタンでない、「次の年へ」が主ボタン）。優勝した年も同じ（D-U6 (3)）。10年目は `next`（「その後の人生へ」）だけ。**result**：`finish`（「閉じる」。1回だけ。閉じたら `actions` は空）
- **終わり方（T-415。企画書5節・10節）**：10年の満了（10年目の年末の `next`）／解散（1〜9年目の年末の `disband`。その年の要約は年末で足してある）／事件で引退（引退の事件の `next`。年末を通らない。要約の到達は `retired`）。どれも `ended` イベントで phase `ending`（その後の人生）→ `next` → `result`（結果）→ `finish`。エンディングは終わるときに1回だけ抽選する（3節の流れ `ending`）
- **stage（T-413）**：準々決勝（11月、ボーダー58）→ 準決勝（12月、30組の順位で上位9組が決勝）→ 敗者復活戦（12月、準決勝の10〜20位の11組から1組）。どのラウンドも、披露の前は `perform`（「ネタを披露する」。主ボタン）だけ、披露のあとは `next` だけ。`next` の行き先と文字：準々決勝を通った →「準決勝へ」（準決勝の舞台）／準決勝で10〜20位 →「敗者復活戦へ」／準決勝で9位以内・敗者復活戦で勝った →「決勝の顔ぶれへ」（`lineup`。T-414）／それ以外（準々決勝・準決勝・敗者復活戦の敗退）→「年末へ」（`yearEnd`）
  - 準々決勝の「通過」は、点がボーダー以上で、かつ準々決勝の点の上位30組（ライバルを含む）に入ったとき。ボーダー以上でも30組に入れなければ敗退（`result.cut` が true）
  - 予選＝ボーダーのあるラウンド（1〜3回戦と準々決勝）。予選だけの効き（見た目「強烈」の下の役、持ち味「影絵で分かる」、通好みの地力 +3）と、ネタ作りにこもるの「予選の出来 +1段」は準々決勝まで効く。準決勝・敗者復活戦は「予選と同じ式」（地力＋出来）だが予選だけの効きはなく、12月の効き（持ち味「息切れ」）が効く
  - 準決勝の顔ぶれ：準々決勝を通った組（ライバルと自分）を準々決勝の点の上位から30組。足りなければ名前のない組（`filler`）で埋める。準決勝の順位は準決勝の点の順（同じ点なら 準々決勝の点 → 自分 → ライバルの並び順）
  - 敗者復活戦：点＝敗者復活戦の出来の点＋投票（`round(人気 × 0.3 × 持ち味の倍率 ＋ 持ち味の足し)`。応援される人柄 ×1.5・+3、通好み ×0.5・−3）。いちばん上の1組が決勝へ（同じ点なら準決勝の順位が上の組）
  - 今年の審査員の発表（Q-21）：準々決勝を通ったら、その `perform` で（イベント `panelAnnounced`、`view.stage.panel`）。それ以外の年（予選・準々決勝で敗退、出場できない、王者の年）は年末に入るときに（`view.yearEnd.panel`）。年のはじめ（`continue`）で「発表前」に戻る
- **lineup・final・vote（T-414。企画書8節「決勝：10組がどう戦うか」・Q-02・Q-03）**：
  - 決勝の顔ぶれ（`lineup`）：準決勝の上位9組と敗者復活の1組の10組。敗者復活の組は、自分でなければ「敗者復活の1組（決勝の当日に発表）」の枠にし、くじで呼ばれて披露するまで名前と id を出さない（自分が復活したら自分の行）。自分が準決勝で9位以内のときは、決勝の顔ぶれに入るときに敗者復活戦を決める（乱数は引かない。ライバルの出来は年のはじめに引いてある）。`actions` は `{ type: 'order', first: 'gamble' }`（「勝負を1本目に出す」）と `{ type: 'order', first: 'steady' }`（「鉄板を1本目に出す」。主ボタン）。もう1本は最終決戦用
  - `order` で出番のくじ（1〜10番）を引き、自分より前の組が順に披露する（イベント `finalDrawn` → `finalScored` × 組の数）。phase は `final`。`final` の `actions` は、自分の披露の前は `perform`（「ネタを披露する」）、披露のあとは `next`
  - `final` の `perform`：自分の出来のリール → 自分の7人の点 → 自分より後の組が順に披露 → 10組の順位（`finalScored` × 組の数 → `finalRanked`）。審査員ごとに、自分に付けた点を記録する（7.2節の `finals`）。今年の審査員7人の好みを明かす（企画書7節「その人が審査員の年に決勝に出る」。`prefsRevealed`）
  - `final` の `next`：自分が上位3組なら「最終決戦へ」（`vote`。`voteOpened`）、それ以外は「年末へ」（最終決戦はライバルと名前のない組だけで決まる）
  - `vote`：上位3組が決勝の順位の下から（3位 → 2位 → 1位）もう1本ずつ披露する（相手も出来のリール）。`perform`（「2本目を披露する」）で3組の7人の点と7票（審査員の並び順）を一度に出し（`votePerformed`）、自分が優勝したら `crowned`（と持ち味の `traitGained`）。`next`（「年末へ」）で年末へ
  - **最終決戦の決まり**：審査員1人が1票を、その審査員の目での点（決勝と同じ式。出番の不利はない）がいちばん高い組に入れる。1人の審査員の中で点が並んだら、決勝の合計点が高い組、それも同じなら決勝の順位が上の組に入れる。**票が並んだら**（7票なので 3・3・1 のとき）、決勝の合計点が高い組、それも同じなら決勝の順位が上の組が優勝（`config.vote.tieBreak` = `['finalTotal', 'finalRank']`）。決勝の順位は合計点の高い順で、合計点が同じなら準決勝の順位が上の組が上（`config.final.tieBreak` = `'sfRank'`）
  - 優勝したら `state.champion` を立てる（次の年から王者の年。Q-07）。持ち味（青）を1つ得る（Q-08 (2)）。ライバルの優勝した組は `won`（その年の年末に外れる）、最終決戦の2位のライバルは `runnerUp`（次の年の二つ名「前年の準優勝」）
  - 持ち味「場を読む」：決勝の顔ぶれに入ったときに、12人全員の好みの明かした印を立てる（D-006 (2)。`prefsRevealed`。一度立てたら下ろさない）。出番の不利もなくなる
- **王者の年（Q-07。T-414 で `state.champion` を立てた）**：ふつうの年と同じく方針を選ぶ。7月に「王者は大会に出ない」の行、8〜12月は王者の仕事の表（T-412）。大会の舞台・決勝には出ない。今年の審査員の発表は年末（Q-21）。ライバルの大会（予選から最終決戦まで）は年末に決まり、ニュースに出る
- `checkpoint`（T-412・T-413・T-414・T-416）：`year`（年のはじめ）と `fork`（分かれ道）と、`stage` の披露の前（大会のラウンドの区切り）、`lineup`、`final` の自分の披露の前、`vote` の披露の前、`yearEnd`（年末。続ける／解散を選ぶところ。D-011 (5)・T-416）で true
- 「続きから」で保存してよい区切り（年のはじめ、分かれ道、大会のラウンドの区切り。企画書12節）を `view.checkpoint` で示す。UI は `checkpoint` が true になったら `Dopa.save.suspend(state)` を書く（8節）。`suspend` は区切りでない局面（年表の途中・事件・披露のあと・エンディング・結果を閉じる前）でも run を作れて、`resume` で同じ局面に戻る（その先の結果も同じ。T-415 のテスト）が、自動で書くのは区切りだけにする（区切りのあいだで閉じたら、前の区切りからやり直す。乱数は state に入っているので、同じ操作なら同じ結果になる）
- ライバルの組の扱い：決勝・最終決戦で相手の組の点は、自分と**同じ式**で、エンジンが出す（UI は止まり方の演出だけ。T-414）

## 5. 操作（action）

```js
{ type: 'roll' }                               // 結成ガチャを引く（引き直し）
{ type: 'commit' }                             // この2人でいく
{ type: 'policy', key: 'theater' }             // 今年の方針。key は config の方針の key
{ type: 'policy', key: 'drink', judge: 'gonda' }   // 先輩と飲み歩く（会に顔を出す審査員）
{ type: 'choose', index: 0 }                   // 分かれ道の選択
{ type: 'order', first: 'steady' }             // 決勝の1本目（'steady' 鉄板 / 'gamble' 勝負）。もう1本は最終決戦用（T-414）
{ type: 'perform' }                            // 舞台・決勝・最終決戦でネタを披露（stage・final・vote の披露の前だけ出せる）
{ type: 'next' }                               // 進む
{ type: 'continue' } / { type: 'disband' }     // 年末：続ける／解散する（disband は 1〜9年目だけ。2回押し。T-415）
{ type: 'finish' }                             // 結果を閉じる
```

- T-412：`apply` は、`actions(state)` の1つと type・`key`・`judge`・`index`・`first`（T-414）がそろう操作だけを受け付ける（`confirm`・`label`・`primary` は読まない）。方針の形が違うときの `reason`：知らない方針「知らない方針です」、先輩と飲み歩くで審査員がない・知らない審査員「先輩と飲み歩くは、会に顔を出す審査員を1人選んでください」、ほかの方針に審査員を添えた「審査員を選ぶのは「先輩と飲み歩く」だけです」。分かれ道にない選択肢は「その選択肢はありません」

key の名前（T-411 で config に決めた。`config.js` の表の並び順）：

| 種類 | key（ラベル） |
| --- | --- |
| 芸風 `config.styles` | `shabekuri`（しゃべくり）、`konto`（コント漫才）、`system`（システム漫才）、`venom`（毒舌）、`double`（ダブルボケ）、`kaien`（怪演） |
| 能力 `config.abilities` | `boke`（ボケ）、`tsukkomi`（ツッコミ）、`structure`（構成）、`acting`（演技）、`adlib`（対応）、`presence`（圧） |
| 持ち味・金 `config.traits` | `read_room`（場を読む）、`own_style`（自分たちの型）、`raw_power`（理屈抜き）、`beloved`（応援される人柄）、`word_demon`（言葉の鬼） |
| 持ち味・青 | `goodwill`（好感度の盾）、`tightrope`（綱渡り上手）、`self_mock`（自分から落とす）、`flash`（一閃ツッコミ）、`leadoff`（一番手でも平気）、`silhouette`（影絵で分かる）、`soft_tough`（こわもて優しい）、`swap`（入れ替わり） |
| 持ち味・赤 | `tinder`（火種持ち）、`night_post`（深夜の投稿癖）、`divisive`（賛否両論）、`niche`（通好み）、`too_pretty`（顔が良すぎる）、`short_breath`（息切れ） |
| 持ち味の色 `config.traitColors` | `gold`（金）、`blue`（青）、`red`（赤） |
| ネタ `config.neta`（T-414） | `steady`（鉄板）、`gamble`（勝負） |
| 前評判の印 `config.final.marks`（T-414） | `favorite`（◎ 本命）、`rival`（○ 対抗）、`dark`（▲ 穴）。無印は `markKey` が null |
| 方針 `config.policies` | `theater`（劇場で叩き上げ）、`writing`（ネタ作りにこもる）、`tv`（テレビで売る）、`underground`（地下ライブで尖る）、`drink`（先輩と飲み歩く。`judge` を添える） |
| 審査員 `config.judges` | `gonda`（権田 鉄心）、`makabe`（真壁 論）、`onimaru`（鬼丸 しぶき）、`yunohana`（湯ノ花 ぬくみ）、`hayase`（早瀬 キララ）、`daimon`（大門 寿一）、`nomita`（鑿田 匠）、`fudesaka`（筆坂 ペン太）、`tomoshibi`（灯 もぎり）、`makuai`（幕間 ゆらぎ）、`kamenoya`（亀の家 長寿）、`anizaki`（兄崎 ハジメ） |
| 役 `config.roles` | `boke`（ボケ）、`tsukkomi`（ツッコミ） |
| 見た目 `config.gauges.looks` | `plain`（ふつう）、`flashy`（華あり）、`striking`（強烈） |
| 破天荒の帯 `config.gauges.chaos.bands` | `model`（優等生）、`fine`（ちょうどいい）、`risky`（危ない）、`danger`（危険水域） |
| 破天荒への向き `config.judgeStances` | `dignity`（品格）、`neutral`（ふつう）、`wild`（型破り） |
| 採点の傾向 `config.judgeScorings` | `lenient`（甘め）、`normal`（ふつう）、`harsh`（辛め）、`wide`（ばらつき大） |
| モード `config.modes` | `normal`（通常）、`easy`（接待） |

## 6. イベント（events）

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

T-412 で決めたイベント（起きた順に並ぶ。年表の行は1行ごとに `timelineRow`）：

| type | いつ | 中身 |
| --- | --- | --- |
| `policyChosen` | `policy` | `key`、`label`、`judge`・`judgeDisplay`（先輩と飲み歩くだけ。ほかは null） |
| `timelineRow` | 年表の行が1つ増えた（月の出来事・予選・エントリー・休み・分かれ道・選んだ結果・事件） | `row`（7.3節の行そのもの） |
| `prefsRevealed` | 縁が30をまたいで、その審査員の好みが分かった | `judge`、`judgeDisplay`、`text`（「権田 鉄心（重鎮）の好みが分かった」） |
| `traitGained`・`traitLost` | 持ち味が付いた・外れた（大当たり・炎上・分かれ道。Q-08） | `member`（0か1）、`key`、`label`、`color`、`text` |
| `styleChanged` | 分かれ道の芸風の抽選で芸風が変わった（Q-10） | `from`、`to`、`label`、`text` |
| `forkOpened` | 分かれ道が出た（phase `fork`） | `fork`（7.4節の `view.fork` と同じ形） |
| `forkChosen` | `choose` | `key`、`index`、`label`、`deltas`（選んだ結果の増減） |
| `incident` | 事件が起きた（phase `incident`） | `incident`（7.4節の `view.incident` と同じ形） |
| `timelineStopped` | 年表が止まった（phase `timeline`） | `reason`（`miss`／`qualified`／`yearDone`）、`label` |
| `yearEnded` | `timeline` の `next`（年末へ） | `year`、`reach`、`reachLabel`、`bonds`（年末の縁の −5 の変化 `[{ judge, judgeDisplay, before, after, delta }]`） |
| `yearStarted` | `continue`（次の年のはじめ） | `year`、`yearLabel` |
| `ended` | 終わったとき（10年目の年末の `next`、1〜9年目の年末の `disband`、引退の事件の `next`。T-415 で作り直した）。phase `ending` | `reason`（`full`／`disband`／`retire`）、`label`（「10年の満了」「解散」「事件で引退」）、`year`（終わった年）、`ending`（7.4節の `view.ending` と同じ形。T-415）。`ending` の `next`（結果へ）と `finish` はイベントを出さない（結果は `view.result`・`resultOf`） |

T-413 で決めたイベント（起きた順に並ぶ）：

| type | いつ | 中身 |
| --- | --- | --- |
| `stageOpened` | 舞台に入った（`qualified` の `next`、準決勝・敗者復活戦へ進む `next`） | `stage`（7.4節の `view.stage` と同じ形。披露の前） |
| `stagePerformed` | `perform` | `round`（`qf`／`sf`／`revival`）、`roundLabel`、`result`（7.4節の `view.stage.result` と同じ形） |
| `panelAnnounced` | 今年の審査員の発表（準々決勝を通った `perform` のあと、それ以外の年は `yearEnded` のあと） | `at`（`stage`／`yearEnd`）、`panel`（7.4節の発表の形） |
| `newsReported` | 年末に入るとき（`yearEnded`・`panelAnnounced` のあと） | `year`、`news`（`view.yearEnd.news` と同じ） |

`yearEnded` の中身は T-412 のまま（ニュースと発表は別のイベントにした）。

T-414 で決めたイベント（起きた順に並ぶ。`prefsRevealed`・`traitGained`・`traitLost` は T-412 と同じ形で、決勝の顔ぶれ（場を読む）・決勝の披露（今年の審査員7人）・優勝の持ち味でも出る）：

| type | いつ | 中身 |
| --- | --- | --- |
| `lineupOpened` | 決勝の顔ぶれに入った（舞台の `next`） | `lineup`（7.4節の `view.lineup` と同じ形） |
| `finalDrawn` | `order`（出番のくじ） | `neta`（`{ first, second }`。それぞれ `{ key, label, note }`）、`order`（10組の出番の順。7.4節の `view.final.order` の形で、まだ誰も披露していない） |
| `finalScored` | 1組が決勝で披露した（`order` で自分より前の組、`perform` で自分と後の組） | `entry`（その組の `view.final.order` の1行。披露したあと。敗者復活の組ならここで名前が出て `revealedText`「◯◯が、敗者復活から決勝へ」が付く）、`standings`（その時点の暫定の上位3組）、`order`（その時点の出番の一覧。`view.final.order` と同じ形の全10行で、披露済みの組の `rank`・`inTop` はその時点の順位。D-031）。自分の行だけ `perform`（出来のリールの役 `{ key, label, delta }`）と `reveals`（好みが分かった審査員 `[{ judge, judgeDisplay, text }]`）が付く |
| `finalRanked` | `perform` で10組が披露し終わった | `result`（7.4節の `view.final.result`） |
| `voteOpened` | `final` の `next`（自分が上位3組） | `vote`（7.4節の `view.vote`。披露の前） |
| `votePerformed` | `vote` の `perform` | `perform`（自分の2本目の出来の役）、`vote`（7.4節の `view.vote`。披露のあと） |
| `crowned` | 自分が優勝した（`votePerformed` のあと） | `year`、`name`（コンビ名）、`text`（「◯◯が優勝」）、`wins`（優勝の回数）・`streak`（いまの連続の優勝の数。D-020 (1)） |

## 7. view（画面が読む形）

### 7.1 上の段

全部の phase で、少なくとも次がある（名前は埋めるタスクが決める）。

- `phase`、`version`（`config.version` そのまま。1.0 からは `'1.0'`。版の上げ方は10.1節）、`title`、`tournament`（`'笑い納め杯'`）、`mode`・`modeLabel`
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
| `year`・`yearLabel`・`years`・`month` | 何年目（ガチャのあいだは 0）、「3年目」（ガチャのあいだは null）、全部の年数（10）、年表の途中の月（phase が `timeline`・`fork`・`incident` のときだけ。ほかは null） |
| `combo` | 引く前は null。`{ name, style: { key, label, feature }, stars, look: { key, label, effect }, members: [{ index, role, roleLabel, look, lookLabel, traits: [{ key, label, color, colorLabel, effect }] }], traitCount }` |
| `abilities` | 引く前は null。`[{ key, label, value, rank, delta }]`（config の順。`delta` はその年のはじめからの増減。ガチャのあいだは 0） |
| `gauges` | 引く前は null。`{ chaos: { label, value, band, bandLabel, incidentRate, incidentText, dangerNear, dangerText }, popularity: { label, value }, look: { key, label } }`。`incidentText` は毎月の事件の確率の％の文字列（D-006 (1)：1%未満は小数2桁、1%以上は小数1桁、末尾の0は付けない。「0.25%」「0.5%」「6%」「10.5%」。接待は半分。丸めは四捨五入で、ちょうど半分は上へ（8.25%→「8.3%」、10.05%→「10.1%」。浮動小数のずれは `config.percent.guardDigits` の桁で整数にそろえて消す。D-007 (3)））。T-412 から、`incidentRate` には持ち味（綱渡り上手は半分、火種持ちは帯の確率が低くても下限）と、年表の途中（`timeline`・`fork`・`incident`）なら今年の方針（地下ライブで尖る・先輩と飲み歩くは上がる）の効きが入る。`dangerNear` は破天荒が `config.gauges.chaos.warnAt`（70）以上で80未満のとき true、`dangerText` は「危険水域が近い」（そうでなければ null） |
| `judges` | 12人 `[{ key, name, title, display, bond, panel, panelLabel }]`。`panel` は `'before'`（発表前）／`'in'`（今年の審査員）／`'out'` |
| `actions` | `actions(state)` の操作に `label`（ボタンの文字）と `primary`（主ボタン）を足したもの。2回押しは `confirm: true`。year の policy は `primary` が付かず、先輩と飲み歩くには `judgeDisplay` が付く（4節） |
| `checkpoint` | `year`（年のはじめ）と `fork`（分かれ道）と、`stage` の披露の前（大会のラウンドの区切り。T-413）、`lineup`、`final` の自分の披露の前、`vote` の披露の前（T-414）、`yearEnd`（年末。年末で閉じても年末から再開できる。D-011 (5)・T-416）で true |
| `gacha` | phase が `gacha` のときだけ。`{ rolls, reels }`。`reels` は引く前は null、引いたあとは `{ style: { index, items }, upper: { index, items }, lower: { index, items } }`（`items` はリールに並べる文字の配列、`index` は止まる位置） |
| `yearPlan` | phase が `year` のときだけ（`year` は年の数に使うので、方針の札はこの名前）。`{ policies: [{ key, label, growsText, gaugeText, costText, needsJudge }], decideLabel, recommend, recommendJudge, recommendLabel, outlook, contestText, lastYear, warning }`。`decideLabel`：決めるボタンの文字「この方針でいく」。`outlook`：3回戦まで通る見込み `{ key: 'high'/'even'/'hard', label: '高い'/'五分'/'厳しい', text: '3回戦まで通る見込み：高い' }`（Q-18。方針ごとには出さない。王者の年は null。能力は、年のはじめの値に7月までの伸びの期待値（方針5つの平均。上限100で切る）を足したもの（`Dopa.career.expectedAbilities`。D-014 (4)・T-416）。段の境目 `config.outlook.levels` は sim の実測に合わせた（「厳しい」は実際の通過が30%未満、「高い」は80%以上））。`contestText`：王者の年は「今年は大会に出ない」、ほかは null。`lastYear`：去年の `history` の1行（1年目は null）。`recommend`（D-016 (1)）：おすすめの方針の key。かしこい遊び方（`Dopa.sim.choose(state, 'smart')`）の方針と同じ選び方（`Dopa.career.recommendPolicy`。sim も同じ関数を使う）で、乱数を引かず state を変えない。従うかはプレイヤーの自由（主ボタンの扱いは変えない）。`recommendJudge`：`recommend` が `'drink'`（先輩と飲み歩く）のときは、おすすめの審査員の key、ほかは null。`recommendLabel`：印の文字「おすすめ」（`config.text.recommend`）。`warning`：破天荒が70〜79で `{ level: 'near', text }`（「危険水域が近い。破天荒が80以上になると、引退の事件が起きうる」。80 は `config.gauges.chaos.retireFrom`。D-007 (3)）、80以上で `{ level: 'danger', text }`、ほかは null |
| `history` | 年ごとの要約の配列（年末と引退で1行ずつ足す。Q-20：「これまでの年表」で読み返す）。1行は `{ year, yearLabel, policy, policyLabel, judge, judgeDisplay, reach, reachLabel, forks, incidents, highlights }`。`reach` は `r1`・`r2`・`r3`（その回戦で敗退）／`qf`「準々決勝で敗退」／`sf`「準決勝で敗退」／`revival`「敗者復活戦で敗退」／`final`「決勝に進出」（決勝で4〜10位）／`third`「最終決戦で3位」／`runnerUp`「準優勝」／`won`「優勝」（T-414）／`qualified`（3回戦を通過。T-413 からは年末の到達には出ない。準々決勝の舞台へ進むため）／`barred`（活動自粛で出場できず）／`champion`（王者の年）／`retired`（事件で引退）。`incidents` はその年の事件の重さの key、`highlights` は大当たり・事件・芸風の変化・持ち味を得たことの短い文 |
| `timeline` | phase が `timeline`・`fork`・`incident` のときだけ。`{ year, yearLabel, policy: { key, label, judge, judgeDisplay }, rows, stop }`。`rows` は今年の行（7.3節）、`stop` は phase が `timeline` のときだけ `{ reason, label }`（`miss`「予選で敗退」／`qualified`「3回戦を通過」／`yearDone`「1年が終わった」） |
| `fork`・`incident` | その phase のときだけ（7.4節） |
| `yearEnd` | phase が `yearEnd` のときだけ（T-414・T-415 で足した）。`{ year, yearLabel, reach, reachLabel, bonds, last, notice, money, rounds, news, panel, panelLabel, final }`（`money` は D-020。下の「D-020 で変えたもの」）。`notice`（T-415）：年末の知らせ `{ key, text }`（`choose`「続けるか、解散するか。…」／`champion` 優勝した年「王者は次の年から大会に出ない。続けた年は年表だけが流れる」／`last` 10年目「10年目の年末。ここで終わり、その後の人生へ」）。`bonds` は年末の縁の −5 の変化、`last` は10年目か。T-413：`rounds` は今年の自分のラウンドの結果 `[{ round, roundLabel, score, resultLabel, detail }]`（1〜3回戦と舞台。出た順。`detail` は「ボーダー 58点」「15位」）、`news` は年末のニュース3〜5行 `[{ key, text, rival }]`（`key` は `winner` 優勝／`sync` 同期の決勝／`flame` 活動自粛／`retire` 引退／`graduate` 卒業／`revival` 敗者復活から決勝／`firstFinal` 初の決勝／`formed` 新結成／`finalist` そのほかの決勝の組。`rival` は名前を出した組の id か null。事件の中身はぼかす：企画書13節）、`panel` は年末に今年の審査員を発表した年だけ発表の形（7.4節）、ほかは null。`panelLabel` は「今年の審査員」。T-414：`rounds` に決勝（`final`。`score` は7人の合計、`detail`「4位」、`resultLabel`「最終決戦に進出」／「決勝4位」）と最終決戦（`vote`。`score` は票の数、`detail`「3票」、`resultLabel`「優勝」／「準優勝」／「最終決戦で3位」）が続く。`news` の行に `me`（自分の行か。自分が優勝した年の `winner` の行だけ true で、`rival` は null）を足した。自分が優勝した年は `winner` の行が自分の優勝（「◯◯が、初の決勝で優勝」）。`final`：自分が決勝に出た年だけ `{ rank, rankLabel, total, place, placeLabel, votes, winner: { id, me, name } }`（`place` は `final`／`third`／`runnerUp`／`won`、`votes` は最終決戦の自分の票（出ていなければ null））、ほかの年は null |
| `stage` | phase が `stage` のときだけ（T-413。7.4節） |
| `lineup`・`final`・`vote` | その phase のときだけ（T-414。7.4節）。ほかは null |
| `ending` | phase が `ending`・`result` のときだけ（T-415。7.4節の `view.ending`）。ほかは null |
| `result` | phase が `result` のときだけ（T-415。7.4節の `view.result`。`resultOf(state)` と同じ形で、`resultOf` は `ending` の phase でも返す）。ほかは null |
| `money`・`moneyText` | 所持金（万円。D-020 (5)）。結成の前は null。`money` は数（マイナスもある）、`moneyText` は「10万円」 |

**D-020（0.2.1）で変えたもの**（この節と 3節・4節・7.3節・7.4節のうち、ここと違う「王者の年」の記述は、ここが正）：

- **王者の年をやめた**：優勝した組も次の年の大会に出る（10年連続の優勝もありうる）。ライバルの優勝組は今までどおり年末に外れる。`state.contest.status` に `none` は出ない。年表に「王者は大会に出ない」の行は出ない。到達 `champion`（王者の年）は出ない（`config.simPlay.noContestReaches` は `['barred', 'retired']`）。`yearPlan.outlook` は毎年出る。`yearPlan.contestText` はいつも null。`view.incident.contest` は引退のときだけ null
- 優勝の回数：state に `wins`（回数）・`winYears`（優勝した年の配列）・`streak`（いまの連続）・`bestStreak`（連続の最大）を足した。`winYear` は**初めて**優勝した年のまま。イベント `crowned` に `wins`・`streak` を足した。年末のニュースの自分の優勝の行は、連続なら「◯◯が{n}連覇（{n}年連続の優勝）」、連続でない2回目からは「◯◯が、{n}度目の優勝」
- 称号：`config.titles` のいちばん上に「{n}連覇」（key `streak`、`cond.streakMin: 2`。label の {n} に連続で優勝した数の最大を差し込む。D-021 (3)。名鑑の記録に `streak` を足した）を足した。エンディングの倍率に `wins`（殿堂入り）・`money`（冠番組の司会者）・`moneyLow`（会社員）を足した（`config.endingRules.winsCap`・`moneyCap`・`moneyLowCap`）
- **売れっ子の年**（優勝の次の年。state の `busy`）：`actions(state)` に「ネタ作りにこもる」と「地下ライブで尖る」の policy が出ない（出すと `rejected`、理由は `config.text.busyDisabled`）。`yearPlan.policies[]` に `disabled`（真偽）と `disabledReason`（文か null）を足した。`yearPlan.busy` は売れっ子の年なら `{ text }`、ほかは null。どの方針でも、活動の月のはじめに `config.busy.tvChance` で、その月の出来事がテレビの仕事（`config.activities.champion`。行の `kind` は `champion`、`kindLabel` は「テレビの仕事」）に置き換わる（乱数：その年だけ、活動の月のはじめに `chance` を1回引く。分かれ道の抽選より前）
- **飲み歩く**：`yearPlan.drinkJudges[]`（12人。config の並び）＝ `{ key, name, title, display, desc, kind, kindLabel, effects, cost, costText, bond }`。`kind` は審査員の向きで `wild`（型破り。飲むと破天荒が上がる）／`proper`（品格。下がる）／`normal`（ふつう。変わらない）、`kindLabel` は「型破り」「品格」「ふつう」、`desc` はどんな人か（judgeCard の `about` と同じ）。`effects` は `[{ key: 'chaos', label: '破天荒', text: '上がる'/'下がる'/'変わらない', sign }, { key: 'ability', label: 好きな能力の名前, text: '伸びる', ability: 能力の key }, { key: 'bond', label: '縁', text: '伸びる' }]`。`costText` は「飲み代 1か月 約{n}万円」（生活費を含む目安）。飲み歩くの月の出来事で伸びる能力は、好みが明かされていなくても、飲んだ審査員の好きな能力（表の pool `liked`）。札の能力も、好みが明かされていなくても**いつも実際の能力名**で出す（「その先輩が教えてくれるもの」として見せる。D-U8 (2)・PO の追加）。judgeCard（7.2節）の好み（好きな芸風・苦手・好きな能力）を明かす決まり（縁30など）は変えない。破天荒は表の向きごとの幅
- **所持金**（万円）：はじめ `config.money.start`（10）。年表の行が出る月ごとに、収入（`config.money.income[表][段]`。ネタ作りにこもるは0、飲み歩くはマイナス）− 生活費（`living`）。予選の月は `qualifier`、休みの月は収入なし。年末に到達で賞金（`prize`）。月のはじめに所持金がマイナスなら「バイト漬け」（その月の能力の伸び ×`broke.growMult`、バイト代 +`broke.income`）。所持金の計算は乱数を引かない
- `view.yearEnd.money`：`{ label, start, prize, prizeLabel, prizeText, total, totalText, delta, deltaText }`（`start` はその年のはじめ、`prize` は賞金、`total` は年末の所持金）
- `view.result` に `wins`・`winsText`（「優勝 3回」。0回は null）・`bestStreak`・`streakText`（「3連覇」。2未満は null）・`money`・`moneyText` を足した
- state の版（`v`）を 3 にした（0.2 の途中の保存は「続きから」に出ない）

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
| `prefsKnown` | 好みが明かされているか：明かした印 `state.judges[i].revealed` が立っている／縁が今 30 以上。印を立てるのは、縁が `config.judgePrefs.revealBond`（30）以上になったとき（T-412）、その人が審査員の年に自分が決勝で披露したとき（T-414）、持ち味「場を読む」を持つコンビが決勝の顔ぶれに入ったとき（12人全員。D-006 (2)。T-414。**持っているだけでは明かさない**）。**印は一度立てたら下ろさないので、あとで縁が30を割っても「？」に戻らない**（D-007 (2)）。ガチャの途中と `judgeBook(null)` では false |
| `likeStyle`・`dislikeStyle`・`likeAbility` | `{ known, key, label }`。分からなければ `{ known: false, key: null, label: '？' }`。苦手な芸風がない人は、分かったら `{ known: true, key: null, label: 'なし' }` |
| `hint` | 分かっていないときの「縁が30以上になる／その人が審査員の年に決勝に出る／持ち味「場を読む」で分かる」。分かっていれば null |
| `bond`・`bondMax` | 縁（0〜100）と上限（100） |
| `panel`・`panelLabel` | `'before'`「発表前」／`'in'`「今年の審査員」／`'out'`「今年は審査員ではない」 |
| `finals` | `[{ year, yearLabel, score }]`（決勝（10組の披露）で自分に付けた点。自分が決勝で披露したときに、今年の審査員7人に1つずつ積む。最終決戦の点は積まない。T-414） |

`judgeBook(null)`（プレイの外の名簿）は、好みが全部「？」とヒント、縁0、「発表前」、`finals` は空。

### 7.3 年表の行

年表の行は、エンジンが**表示に使う形まで作って**渡す。

- 月（1〜12）と見せ方（「4月」）、出来事の種類（活動・予選・分かれ道・事件・大当たり・王者の仕事、など）
- 出来事の名前（「劇場の顔に」）と、増減の一覧 `[{ key, label, delta }]`（能力、ゲージ、縁）
- 予選の行は、点数・ボーダー・差・通過か・「あと◯点」
- **文の中の審査員は、部品で渡す**：`[{ text: '先輩の' }, { judge: 'gonda', text: '権田 鉄心（重鎮）' }, { text: 'に飲みに誘われた' }]` の形。UI は `judge` のある部品を押せる名前にするだけで、文を切り分けない
- 止まった行か（分かれ道・事件・敗退）、大当たりの印

行の名前（T-412 で決めた。`view.timeline.rows` と `timelineRow` の `row`）：

| 名前 | 中身 |
| --- | --- |
| `index`・`year`・`month`・`monthLabel` | その年の何行目か（0から）、何年目、月（1〜12）、「4月」 |
| `kind`・`kindLabel` | 種類：`activity`「活動」（方針の月の出来事）／`entry`「エントリー」（7月のエントリー、活動自粛で出られない、王者は出ない）／`qualifier`「予選」（1〜3回戦）／`fork`「分かれ道」／`choice`「選んだ」（分かれ道で選んだ結果）／`incident`「事件」／`rest`「活動自粛」（休みの月）／`champion`「テレビの仕事」（売れっ子の年の置き換わり。D-020。0.2 の王者の仕事）／`offseason`「大会のない月」 |
| `key`・`name` | 出来事の key と名前（月の出来事の段「劇場の顔に」、予選は「1回戦」、事件は重さ「炎上・活動自粛」、選んだ結果は選択肢「攻める」） |
| `text` | 文の部品の配列（いつもある。審査員は `{ judge, text }`。分かれ道と事件は文、ほかは名前1つ） |
| `deltas` | 増減 `[{ key, label, delta, text }]`。`key` は能力の key・`chaos`（破天荒）・`popularity`（人気）・`bond`（1人の審査員との縁。`judge`・`judgeDisplay` が付く。`label` は「縁」、分かれ道では「その人との縁」）・`bondAll`（「縁（全員）」。いちばん大きく下がった人の増減）。`text` は「+4」「−10」。上限・下限で切ったあとの実際の増減で、0 は載せない |
| `traits` | その行で付いた・外れた持ち味 `[{ member, key, label, color, change: 'gain'/'lose', text }]` |
| `reveals` | その行で好みが分かった審査員 `[{ judge, judgeDisplay, text }]` |
| `style` | 芸風が変わった（Q-10）`{ from, fromLabel, to, toLabel, text }`。ほかは null |
| `qualifier` | 予選の行だけ `{ round, roundLabel, score, border, diff, passed, resultLabel, shortText, perform: { key, label, delta } }`。`diff` は点数 − ボーダー、`resultLabel` は「通過」／「敗退」、`shortText` は敗退「あと6点」・通過「9点上」、`perform` は出来のリールの役。ほかは null |
| `stop` | 止まった行か（分かれ道・事件・予選の敗退） |
| `jackpot` | 大当たり（月の出来事のいちばん上の段。止めない） |
| `money`・`moneyText` | その月の所持金の増減（万円。D-020 (5)。0 なら `moneyText` は null）と「+4万円」「−2万円」 |
| `broke` | バイト漬けの月か（D-020 (5)。そのとき `text` の最後に「バイト漬け（伸びが落ちた）」の部品が付く） |

### 7.4 phase ごとの中身（埋めるタスク）

| 中身 | 要点 | タスク |
| --- | --- | --- |
| `gacha` | リール3本の結果、素質の星、引いた回数（T-411 で埋めた。名前は 7.1節の表） | T-411 |
| `year` | 方針5つの札（企画書5節の表の文）、1〜3回戦の見込み、去年の結果、危険水域の知らせ（T-412 で埋めた。名前は 7.1節の `yearPlan`） | T-412 |
| `timeline` | その年の行（7.3節）、止まった理由、次に進む先（T-412 で埋めた。名前は 7.1節の `timeline`。次に進む先はボタンの文字 `view.actions[0].label`） | T-412 |
| `fork` | 文（部品の形）、2〜3の選択肢と、それぞれの増減の目安（T-412 で埋めた。下の表） | T-412 |
| `incident` | 重さ、文、増減、休む月、大会に出られるか（T-412 で埋めた。下の表） | T-412 |
| `stage` | ラウンド（準々決勝・準決勝・敗者復活戦）、披露の前の見込み、披露のあとの点・ボーダーか順位・差・通過か。準決勝の順位表、敗者復活の投票、今年の審査員の発表（T-413 で埋めた。下の表） | T-413 |
| `lineup` | 10組の一覧（前評判、コンビ名、芸風、結成何年目、決勝何回目、二つ名、自分の印）、今年の審査員7人（好み、縁）、ネタ2本の説明（T-414 で埋めた。下の表） | T-414 |
| `final` | 出番順の10組（披露したか、7人の点、合計、順位）、暫定の上位3組、自分の点（7人）、「あと◯点」（T-414 で埋めた。下の表） | T-414 |
| `vote` | 3組、7票（1票ずつ開く順）、票の数、優勝（T-414 で埋めた。下の表） | T-414 |
| `yearEnd` | 自分の到達、ライバルのニュース、縁の変化、続ける／解散（王者の年の知らせ、10年目はエンディングへ） | T-413・T-414・T-415 |
| `ending` | エンディングの題名、その後の人生の3〜4行、10年の年表の要約（T-415 で埋めた。下の `view.ending`） | T-415 |
| `result` | 実績（何年目で優勝、なければ最高の到達、決勝の回数、終わり方、称号）、コピーの文面（URL・ハッシュタグなし）、新しく解放した芸風、新しく見たエンディング・持ち味（T-415 で埋めた。下の `view.result`） | T-415 |

`view.fork`（T-412）：`{ key, month, monthLabel, text, judge, judgeDisplay, options: [{ index, label, effects, note }] }`。`text` は文の部品（審査員が出るものは `{ judge, text: '権田 鉄心（重鎮）' }` を含む）、`judge` はその分かれ道の審査員（いなければ null）。`effects` は増減の目安 `[{ key, label, delta, text }]`（7.3節の `deltas` と同じ形。持ち味の倍率を掛けた値で、上限・下限で切る前。縁は `label`「その人との縁」と `judge`・`judgeDisplay`）、`note` は1行の目安の文（「人気 +8、破天荒 +12」「芸風が変わる抽選」「持ち味「一番手でも平気」が付く」「変化なし」）。選択肢の並びは `actions` の `choose` の `index` と同じ。

`view.stage`（T-413）：`{ round, roundLabel, year, yearLabel, month, monthLabel, performed, rule, border, outlook, field, result, panel }`。
- `round`：`qf`「準々決勝」（11月）／`sf`「準決勝」（12月）／`revival`「敗者復活戦」（12月）。`rule` は「ボーダー 58点」「上位9組が決勝へ」「10〜20位の11組から、投票で1組が決勝へ」、`border` は準々決勝だけ 58（ほかは null）
- `outlook`：披露の前だけ `{ key, label, text }`（「準々決勝を通る見込み：高い」「決勝に残る見込み：五分」「敗者復活の見込み：厳しい」。乱数を引かずに、出来のリールの分布から出す。準決勝はほかの組の地力の9番目、敗者復活戦はほかの組の地力＋投票のいちばん上を越える確率）。披露のあとは null
- `field`：準決勝と敗者復活戦の顔ぶれ（準々決勝は null）。組の形は `{ id, me, filler, name, style, styleLabel, yearN, yearLabel, nickname, nicknameLabel }`（`me` は自分、`filler` は名前のない組で名前は「（名前のない組）」、`yearLabel` は「結成7年目」、`nickname`・`nicknameLabel` は二つ名（企画書9節。なければ null））。敗者復活戦はさらに `sfRank`（準決勝の順位）と `vote`（投票の点）。点は出さない（披露の前にほかの組の出来を見せない）
- `result`：披露のあとだけ。どのラウンドも `perform: { key, label, delta }`（出来のリールの役）、`score`、`passed`、`resultLabel`。準々決勝は `border`・`diff`（点 − ボーダー）・`cut`（ボーダー以上でも上位30組に入れなかった）・`shortText`（「9点上」「あと6点」「準々決勝の点の上位30組に入れなかった」）。準決勝は `rank`・`rankLabel`（「12位」）・`total`（30）・`revival`（10〜20位で敗者復活戦へ）・`ranking`（30組の順位表。組の形に `score`・`rank`・`mark`（`final` 上位9組／`revival` 10〜20位／null））。敗者復活戦は `vote`・`voteText`（「投票 12」）・`total`（点＋投票）・`rank`・`rankLabel`・`ranking`（11組。組の形に `score`・`vote`・`total`・`rank`・`winner`）。`resultLabel`：準々決勝「通過」／「敗退」、準決勝「決勝に進出」／「敗者復活戦へ」／「準決勝で敗退」、敗者復活戦「敗者復活で決勝へ」／「敗者復活ならず」
- `panel`：準々決勝を通った披露のあとだけ、今年の審査員の発表の形。ほかは null

今年の審査員の発表の形（`view.stage.panel`・`view.yearEnd.panel`・`panelAnnounced` の `panel`。T-413）：`{ year, yearLabel, title, text, at, judges, joined, left }`。`title` は「今年の審査員」、`text` は「今年の審査員7人が発表された」、`at` は `stage`／`yearEnd`。`judges` は7人（config の審査員の順）`[{ key, name, title, display, bond, isNew, newLabel, prefsKnown, likeStyle, dislikeStyle, likeAbility }]`（好みは 7.2節の judgeCard と同じ形で、分かっていなければ「？」。`isNew` は前の年から入れ替わって入った人、`newLabel` は「新しく入った」か null）。`joined`・`left` は入った人・外れた人 `[{ key, display }]`（1年目は空）。発表のあと、`view.judges` と judgeCard の `panel` は `in`／`out` になる

二つ名（`nickname`。企画書9節の表の9つ）：`runner_up` 前年の準優勝（去年の最終決戦で2位）／`regular` 決勝の常連（決勝に3回以上）／`first_final` 初の決勝（今年の決勝が初めて）／`last_year` 最後の年（結成10年目）／`sync` 同期の宿敵／`tv_star` テレビの人気者（人気80以上）／`monster` 地下の怪物（破天荒70以上で人気40未満）／`craftsman` 劇場の職人（構成とツッコミが70以上で、しかもその2つがその組のいちばん得意な2つ＝ほかの4つの能力より低くない。D-009 (2)。T-414）／`revival` 敗者復活から（今年、敗者復活戦から決勝へ）。当てはまるものが2つ以上なら、`config.nicknamePriority` の順（`runner_up` → `revival` → `last_year` → `sync` → `tv_star` → `monster` → `craftsman` → `regular` → `first_final`）で最初の1つ（D-009 (2)。T-414。決勝の顔ぶれには「決勝」の列（初／◯回目）があるので、回数で決まる2つをいちばん後ろにした。T-413 は表の上から）。舞台の顔ぶれと決勝の顔ぶれで同じものを使う。決勝の10組（`lineup`・`final`・`vote` と年末の決勝の組）では、同じ二つ名は `config.final.nicknameSame`（2）組まで：準決勝の順（`season.final.finalists` の順）に見て、3組目からは `nicknamePriority` の次に当てはまる二つ名（まだ2組に達していないもの）を付け、なければ二つ名なし（D-016 の追加 (b)。`Dopa.final.nicknames(state)`）

`view.lineup`（T-414。phase `lineup` のときだけ）：`{ year, yearLabel, title, text, entries, judges, neta }`。
- `title`「決勝の顔ぶれ」、`text`「10組が決勝に進んだ。1本目に出すネタを選ぶ（もう1本は最終決戦用）」
- `entries`：10組。前評判の目安の高い順（印の順）で、敗者復活の枠（自分でないとき）がいちばん後ろ。組の形は 7.4節の `view.stage` の組の形（`id, me, filler, name, style, styleLabel, yearN, yearLabel, nickname, nicknameLabel`）に `finals`（決勝の回数。今年を含む）・`finalsLabel`（「初」「3回目」）・`sfRank`（準決勝の順位）・`revival`（敗者復活の組か）・`meLabel`（自分の行は「（自分）」、ほかは null）・`hidden`（false）・`note`（null）・`mark`（「◎」「○」「▲」か空の文字）・`markKey`（`favorite`／`rival`／`dark`／null）・`markLabel`（「本命」「対抗」「穴」か null）を足したもの。敗者復活の枠は `{ id: null, hidden: true, name: '敗者復活の1組', note: '決勝の当日に発表', revival: true, mark: '', markKey: null, ... }`（ほかの名前は null）
- 前評判の印（企画書9節）：今年の審査員7人の目での、出来・揺れ・出番を除いた決勝の点（式の残り）の合計を目安に、上から ◎1組・○2組・▲2組、ほかは無印（`config.final.marks`）。敗者復活の枠には付けない。乱数は引かない
- `judges`：今年の審査員7人（config の順）`[{ key, name, title, display, bond, prefsKnown, likeStyle, dislikeStyle, likeAbility }]`（好みは 7.2節の judgeCard と同じ形。`bond` は自分との縁）
- `neta`：`[{ key, label, note }]`（`steady`「鉄板」・`gamble`「勝負」。`note` は短い説明）

`view.final`（T-414。phase `final` のときだけ）：`{ year, yearLabel, neta, judges, order, shown, size, standings, me, result }`。
- `neta`：`{ first, second }`（自分のネタの順。それぞれ `{ key, label, note }`）、`judges`：今年の審査員7人 `[{ key, display }]`（点の並びと同じ順）
- `order`：出番の順の10行。組の形（`view.lineup` の組の形から印を除いたもの）に `slot`（1〜10）・`slotLabel`（「3番」）・`performed`・`perform`（出来の役 `{ key, label, delta }`。披露の前は null）・`scores`（`[{ judge, judgeDisplay, score }]` の7人。披露の前は null）・`total`（披露の前は null）・`rank`（披露した組の中の暫定の順位。披露の前は null）・`inTop`（暫定の上位3組か）。**披露の前の組の点は出さない**。敗者復活の組は、自分でなければ披露するまで `hidden: true` の枠（`id` は null）
- `shown`：披露した組の数（出番の順の前から）、`size`：10
- `standings`：暫定の上位3組 `[{ id, me, name, total, rank, rankLabel }]`（`rankLabel`「暫定1位」）
- `me`：`{ slot, slotLabel, performed, perform, scores, total, rank, inTop, gapText }`。自分の披露のあと、`me.scores`（と `order` の自分の行の `scores`）の7人それぞれに `affinity` を足す（D-016 (2)。相手の組には足さない）：`{ bond, style, chaos, total, capped, items }`。点の式（`rules.finalScore`）の縁・芸風の相性・破天荒の相性の項で、上限 `config.final.affinityMax`（+7）で切ったあとに実際に点に入った分（`Dopa.final.breakdown` の `parts` から作る。`bond + style + chaos = total = parts.affinity`）。上限を超えたときは、超えた分を縁から引く（芸風の相性と破天荒の相性は合わせても +6 なので、縁から引けば足りる）。`capped` は上限で切ったか。`items` は見せ方 `[{ key, value, label }]`（`key` は `bond`「縁+4」／`style`「好み+3」・「苦手−3」／`chaos`「破天荒+2」。四捨五入して0の項は入れない。文字は `config.text.finalText.affinity*`）。`gapText` は、披露の前は「暫定3位の点 612点」（披露した組が3組に満たなければ null）、披露のあとは「暫定3位以内」か「暫定3位まで あと12点」
- `result`：10組が披露し終わったら `{ ranking, top, meRank, meRankLabel, toVote, resultLabel }`（`ranking` は10組の組の形に `total`・`rank`・`rankLabel`・`top`。`resultLabel`「最終決戦に進出」／「決勝4位」）、その前は null

`view.vote`（T-414。phase `vote` のときだけ）：`{ year, yearLabel, title, neta, judges, groups, performed, votes, winner, tie, resultText, me }`。

`view.vote.me`（D-020。最終決戦を披露したあと）に `winCount`（優勝の回数。今年の優勝を含む）と `winsText` を足した。`winsText` は自分が優勝した年だけ：連覇中は「{n}連覇」を優先、2回目からは「{n}回目の優勝」、初めては「初優勝」（`config.text.voteText.winStreak`・`winNth`・`winFirst`）。優勝していなければ null。画面の優勝の全面の演出が読む
- `title`「最終決戦」、`neta`：自分の2本目のネタ `{ key, label, note }`、`judges`：今年の審査員7人 `[{ key, display }]`
- `groups`：披露の順（決勝の3位 → 2位 → 1位）の3組。組の形は、`view.lineup` の組の形から `hidden`・`note` と前評判の印（`mark`・`markKey`・`markLabel`）を除いたもの（`id, me, filler, name, style, styleLabel, yearN, yearLabel, nickname, nicknameLabel, finals, finalsLabel, sfRank, revival, meLabel`。3組はもう名前が出ているので枠はない）に、`finalTotal`（決勝の合計点）・`finalRank`・`performed`・`perform`・`scores`（7人の点。この点で票が決まる）・`total`・`votes`・`votesLabel`（「3票」）・`place`（最終決戦の順位）を足したもの。披露の前は `perform` から後ろが null（`performed` は false）
- `votes`：披露のあと、審査員の並び順の7票 `[{ judge, judgeDisplay, id, me, name }]`（この順に1票ずつ開く）。披露の前は null
- `winner`：`{ id, me, name }`、`tie`：票が並んで決まりで決めたか、`resultText`「◯◯が優勝」／「票が並び、決勝の点の高い◯◯が優勝」、`me`：`{ place, placeLabel, votes, votesLabel }`（`place` は `won`「優勝」／`runnerUp`「準優勝」／`third`「3位」）。披露の前はどれも null（`tie` は false）

`view.ending`（T-415。phase が `ending`・`result` のとき）：`{ key, title, heading, lines, added, reason, reasonLabel, year, yearLabel, endedText, name, summary }`。
- `key`・`title`：エンディング（`config.endings`。下の表）。`heading`「その後の人生」。`lines`：その後の人生の文（3〜4行。コンビ名・年数などを差し込んだあと）。`added`：T-415 で足した5種か
- `reason`・`reasonLabel`：終わり方（`full`「10年の満了」／`disband`「解散」／`retire`「事件で引退」）、`year`・`yearLabel`：終わった年、`endedText`：「10年を走りきった」／「6年目で解散」／「5年目に事件で引退」、`name`：コンビ名
- `summary`：年ごとの要約 `[{ year, yearLabel, policy, policyLabel, reach, reachLabel }]`（10年の年表の要約。`view.history` の行から増減と出来事を除いたもの。名鑑の「これまでの年表」と同じ形）

`view.result`（T-415。phase が `result` のとき。`resultOf(state)` は `ending` の phase でも同じものを返す）：`{ heading, name, style, styleLabel, mode, modeLabel, reason, reasonLabel, year, yearLabel, won, winYear, winYearLabel, best, bestLabel, achievement, finals, finalsLabel, title, ending, copyText, unlocked, newEndings, newTraits, closed }`。
- 実績：`won`・`winYear`（何年目で優勝。なければ null）、`best`・`bestLabel`（最高の到達。優勝なら `won`。大会の記録がなければ null）、`achievement`（「7年目で優勝」／「最高の到達：準決勝で敗退」／「大会の記録なし」）、`finals`・`finalsLabel`（決勝に出た年の数。「決勝 3回」／「決勝なし」）、`reason`・`reasonLabel`（終わり方）
- `title`：称号 `{ key, label, note, heading }`（`heading`「称号」。下の表。Q-14）、`ending`：`{ key, title }`
- `copyText`：コピーの文面（5行を改行でつないだもの。URL・ハッシュタグなし。企画書10節・13節）：「ドパ漫 ver 0.2「笑い納め杯」」「コンビ名（芸風・モード）」「実績／決勝の回数／終わり方」「称号：…」「その後：エンディングの題名」
- `unlocked`：このプレイで新しく解放した芸風 `[{ key, label, note, text }]`（企画書2節：毒舌＝決勝に1回出る、ダブルボケ＝優勝する、怪演＝事件なしで10年を終える（満了だけ。数える事件は炎上・活動自粛と引退だけで、小さなボヤは数えない。`config.endingRules.cleanCounts`。D-011 (2)・T-416）。create の `unlocked` に入っていたものは出ない。`text`「芸風「毒舌」を解放した」）
- `newEndings`・`newTraits`：初めて見たエンディング `[{ key, title, text }]`・初めて持った持ち味 `[{ key, label, color, colorLabel, text }]`（create の `seenEndings`・`seenTraits` に入っていないもの。持ち味はこのプレイで持ったもの全部＝`state.traitLog`）
- `closed`：`finish` で閉じたか
- 名鑑に足すのは UI（`Dopa.save.add(profile, state)`。8節）。`add` の戻りの `unlocked`・`newEndings`・`newTraits` は、保存の profile と比べたもの（create に profile から作った options を渡していれば、`view.result` と同じ中身）

エンディング（`config.endings`。企画書10節の15種＋T-415 で足した5種。Q-15）：終わったときの状態（終わり方・能力・人気・破天荒・実績・方針の年数・縁・持ち味・見た目・芸風）で `cond` に当てはまるものを候補にし、重み＝`base`×倍率（`boosts`）の積で、流れ `ending` から1つ抽選する。`Dopa.ending.weights(ctx)`（＝`Dopa.rules.endingWeights`）が候補と重みを返す。条件と倍率の書き方は `src/engine/config.js` の `endings` の注。題名・条件・重みの数は企画書10節（PO が写す）と config が正で、この文書には写さない。図鑑の「？」のときに出す条件のヒントは `hint`。

称号（`config.titles`。Q-14）：上から見て、当てはまった最初の1つ（2年以上続けて優勝「{n}連覇」（n は連続で優勝した数の最大を差し込む。key `streak`。D-020 (1)・D-021 (3)）／10年目に優勝「最後の年の奇跡」／4年目までに優勝「電光石火の王者」／優勝「笑い納めの王者」／最高が準優勝「あと一票の人」／事件で引退「破天荒の果て」／決勝3回以上「決勝の住人」／決勝1回以上「決勝の舞台を踏んだ」／事件なしで10年「品行方正の十年」（小さなボヤは事件に数えない。D-011 (2)・T-416）／3年目までに解散「早すぎた解散」／最高が準決勝・敗者復活戦「準決勝の壁」／最高が準々決勝「準々決勝の挑戦者」／そのほか「予選の旅人」）。

`view.incident`（T-412）：`{ key, label, month, monthLabel, text, deltas, traits, rateText, rest, contest, retire }`。`key` は `small`（小さなボヤ）／`flame`（炎上・活動自粛）／`retire`（引退）、`text` は文の部品（中身はぼかす。企画書13節）、`deltas`・`traits` は7.3節と同じ形、`rateText` はその月の事件の確率（％の文字列）、`rest` は炎上のとき `{ months: [5, 6, 7], text: '5月・6月・7月は休む' }`（ほかは null）、`contest` は `{ barred, text }`（`text`：「今年の大会には出られない」／「今年の大会には出られる」／「今年の大会は終わっている」。引退と王者の年は null）、`retire` は引退か（`next` の文字が「その後の人生へ」になる）。

## 8. 保存（T-415 で埋めた）

```js
Dopa.save.empty() -> profile
Dopa.save.load(textV2, textV1) -> { profile, run, broken, imported, changed }   // 起動のときの入口（v2 を読み、0.1 の名鑑を1回だけ引き継ぐ）
Dopa.save.parse(textV2) -> { profile, run, broken }     // 壊れていても例外を投げない。読めないときは empty() と broken: true
Dopa.save.serialize({ profile, run }) -> string          // dopamanzai.v2 に書く文字列。run がなければ null
Dopa.save.importV1(textV1) -> legacy | null              // 0.1 の名鑑（dopamanzai.v1）→ profile.legacy の形。なければ・読めなければ null
Dopa.save.add(profile, state) -> { profile, record, unlocked, newEndings, newTraits }   // 終わったプレイを名鑑に足す（渡した profile は書き換えない）
Dopa.save.toRecord(state) -> record | null               // 終わった state（ending・result）→ 名鑑の1組
Dopa.save.createOptions(profile) -> { unlocked, seenEndings, seenTraits }   // create に足して渡す
Dopa.save.suspend(state) -> run | null                   // 続きから（結成ガチャの途中と、結果を閉じたあとは null）
Dopa.save.resume(run) -> state | null                    // 形・版が合わなければ null（例外を投げない）
Dopa.save.runInfo(run) -> { name, year, yearLabel, phase, phaseLabel, modeLabel, label } | null   // タイトルの「続きから」の要約
Dopa.save.book(profile) -> book                          // 名鑑・図鑑の画面に渡す形（下）
```

- **キーは `dopamanzai.v2`**（`config.storage.key`）の1つ。中身は `{ format: 2, profile, run }`（`format` は `config.storage.format`。違えば読めない＝broken）。profile と run を1つの文字列に入れる（書くのは「名鑑に足したとき」と「区切りで suspend したとき」。どちらも全部を書き直す）
- 読み書きは UI 側（`src/ui/storage.js`）で必ず try/catch に包む。使えなくても遊べる（`CLAUDE.md`）。`?seed=`・`?screen=`・`?preset=`・`?selftest` で開いたときは保存しない（0.1 と同じ）
- **起動のとき**：UI は `dopamanzai.v2` と `dopamanzai.v1` の文字列を読み、`load(textV2, textV1)` を呼ぶ。`changed` が true なら `serialize({ profile, run })` を v2 に書き戻す。**`dopamanzai.v1` は読むだけで、書き換えも消しもしない**（公開中の 0.1 と同じ端末で遊ぶ人がいる）
- **0.1 の名鑑の引き継ぎ（Q-19）**：profile がまだ 0.1 を見ていなければ（`legacyChecked` が false）、v1 の名鑑を `profile.legacy`（名鑑の下の「0.1 の大会」の別枠）に写し、`legacyChecked` を立てる（v1 がない・壊れているときも立てる。引き継ぎは1回だけ）。**0.2 の優勝の回数・名鑑・解放とは合算しない**（0.1 の型の解放も 0.2 の芸風に持ち込まない）。`imported` は引き継いだ組の数
- **続きから**：`view.checkpoint` が true になったら、UI は `suspend(state)` の run を書く（4節）。タイトルは `runInfo(run)` が null でなければ「続きから」を主ボタンにする（Q-13）。`resume(run)` が null（エンジンの版が変わった・形が壊れた）なら「続きから」を出さない。新しく結成するとき、または `result` に入ったとき（名鑑に足すのと同時。D-015 (3)）に run を null にして書く。名鑑に足すのは `result` に入ったとき（`add`。同じプレイを二度足さない）。結果の画面で閉じて開き直しても、同じプレイをやり直せない
- run の形：`{ format: config.storage.runFormat, v: engine.STATE_VERSION, state }`（state は JSON にした写し。resume は run と共有しない写しを返す）。resume は format・版・phase ごとの持ち物（分かれ道なら `fork` など）を確かめ、`view` と `actions` が作れるものだけを返す
- **解放は保存をまたいで効く**：`create(Object.assign({ seed, mode }, Dopa.save.createOptions(profile)))` で結成ガチャに入る（`unlocked`）。結果の「新しく見た」も、この options（`seenEndings`・`seenTraits`）と比べる

```js
profile = {
  records: [record],      // 名鑑。新しい順、30組まで（config.storage.maxRecords。超えたら古い順に消す）
  played, wins,           // 0.2 で終えたプレイの数、優勝の回数（30組を超えても数え続ける）
  fastestWin,             // 最速の優勝の年（なければ null）
  finals,                 // 決勝に出た年の合計
  endings: { key: 回数 },  // エンディングの図鑑（見たもの）
  traits: [key],          // 持ち味の図鑑（持ったことのある持ち味。config の並び）
  unlocked: [key],        // 解放した芸風（はじめの3つを含む。config の並び）
  legacy,                 // 0.1 の大会 { records: [{ name, comboLabel, modeLabel, reachedLabel, won, score }], played, wins, finals } か null
  legacyChecked           // 0.1 の保存を見たか
}
record = { id, no, name, style, mode, reason, year, winYear, best, finals, ending, title, traits, history: [{ y, p, r }] }
```

- 名鑑の1組に残すのは年ごとの1行の要約（`history` の `y` 年・`p` 方針の key・`r` 到達の key）まで（Q-20。10年分の年表はそのまま残さない）。ラベルは残さず、`book(profile)` が付ける
- `add` の戻り：`record`（足した1組。終わっていない state なら null で profile はそのまま）、`unlocked`（新しく解放した芸風 `[{ key, label, note }]`）、`newEndings`（`[{ key, title }]`）、`newTraits`（`[{ key, label, color }]`）。どれも渡した profile と比べたもの。名鑑のいちばん上と同じ id（同じプレイ）は二重に足さない
- `parse`：壊れた組・知らない芸風・知らないエンディング・知らない持ち味の key は捨てる（捨てた組があれば `broken: true`）。run は形だけ見て返す（読めるかは `resume` で決まる）

`book(profile)`（名鑑・図鑑の画面。UI は並べて描くだけ）：

```js
{
  labels: { records, endings, traits, history, legacy },          // 「名鑑」「エンディングの図鑑」「持ち味の図鑑」「これまでの年表」「0.1 の大会」
  stats: { played, playedLabel, wins, winsLabel, fastestWin, fastestLabel, finals },   // 「9組」「優勝 1回」「最速の優勝 7年目」／「最速の優勝 なし」
  records: [{ id, no, name, style, styleLabel, mode, modeLabel, reason, reasonLabel, year, yearLabel, won, winYear,
              achievement, finals, finalsLabel, ending, endingTitle, title, titleLabel,
              history: [{ year, yearLabel, policy, policyLabel, reach, reachLabel }] }],   // history は view.ending.summary と同じ形
  endings: [{ key, seen, count, title, hint }],   // 20種（config の並び）。見ていなければ title「？」と hint（候補になる条件の短い文）
  endingsSeen, endingsTotal,
  traits: [{ key, seen, color, colorLabel, label, effect }],   // 19（config の並び）。持ったことがなければ label「？」・effect null
  traitsSeen, traitsTotal,
  styles: [{ key, label, unlocked, note }],      // 芸風6つと解放の条件
  legacy: { title, note, played, wins, finals, records } | null   // 0.1 の大会（Q-19。組がなければ null）
}
```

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

### 公開先の見分け（G-10。T-503。UI の仕事）

- タイトルの下のほうの小さな1行は、`location.hostname` から UI が決める。エンジンは関わらない（state・view に入れない）
- 見分けと文言は UI の1か所（例：`src/ui/` の `SITE` の表と `Dopa.ui.siteKind(hostname)`）にまとめる。`siteKind` は純粋な関数で、`'series'`（`.pages.dev` で終わる）／`'moved'`（`.github.io` で終わる）／`null`（それ以外：ファイル・`localhost`・`127.0.0.1`・空文字）を返す
- `'series'`：リンク「ドパシリーズのほかのゲーム」、`href="../"` ちょうど（相対。`http(s)://` を入れない）。目印 `data-series-link`
- `'moved'`：リンクにしない文だけ「新しい場所で遊べます：dopa-games.pages.dev（ここで遊んだ名鑑は引き継がれません）」。目印 `data-moved`（`<a>` を使わない）
- `null`：何も出さない（目印も置かない）
- 見本の上書き：`Dopa.presets.make` の戻り値の `ui.site`（`'series'` / `'moved'`）があれば、`location.hostname` の代わりにそれを使う（9.6節の `title:series-link`・`title:moved`）

## 9.5 バランス検証の入口（T-416 で埋めた。`choose` は T-415 で置いた）

```js
Dopa.sim.choose(state, strategy, pick) -> action | null   // T-415。その遊び方がいま出す操作（actions(state) の1つ）。見本（9.6節）と playOne が使う
Dopa.sim.playOne({ seed, mode, strategy, bondsOff }) -> summary   // 1プレイ（最長10年）。結成ガチャは1回だけ引いて結成し、result を閉じる（finish）まで進める
Dopa.sim.many({ n, mode, strategy, bondsOff, seedFrom }) -> [summary]   // シード seedFrom 〜 seedFrom + n − 1（整数）の playOne
Dopa.sim.stats(rows) -> stats   // I1〜I13 を測るのに要る数
```

- `strategy`：`'smart'`（かしこい）、`'random'`（でたらめ）、`'aggressive'`（攻め）。企画書15節。`mode`：`'normal'`／`'easy'`（省くと通常）
  - かしこい：能力の低いところ（芸風の重み×(100−値)の合計が大きい方針）を選び、破天荒が60以上なら破天荒の下がる方針（ネタ作りにこもる・テレビで売る）、40以上なら地下ライブで尖るを選ばない。3年目から（`drinkFromYear`）、**次の規則を先に見る**（D-014 (3)・T-416）：破天荒が `config.simPlay.smart.panelDrink.chaosBelow`（60）未満で、去年の審査員（`state.prevPanel`）がいて、`Dopa.rules.judgePower(state.abilities, 芸風, コンビの持ち味, null)` が `panelDrink.powerMin`（85）以上なら、去年の審査員のうち縁が `panelDrink.bondBelow`（60）未満の人の中で縁がいちばん低い人（同じなら config の順）と先輩と飲み歩く（当てはまる人がいなければ次へ）。そのあと、好みの分かった審査員が自分の芸風を好きで縁が60未満なら（破天荒が40未満のとき）その人と先輩と飲み歩く。分かれ道は最後の選択肢、決勝の1本目は鉄板。年末は続ける。**ただし優勝した年の年末は `config.simPlay.smart.disbandAfterWin`（0.5）の割合で解散する**（D-011 (1)・T-416）
  - でたらめ：出せる操作から等しく選ぶ（方針は5つから等しく、先輩と飲み歩くなら審査員を12人から）。**年末（1〜9年目）は `config.simPlay.random.disbandChance`（0.12）の割合で解散する**（D-011 (1)：年10〜15%ほど。T-416。T-415 は等しく選んでいた）
  - 攻め：奇数年に地下ライブで尖る、偶数年（と、売れっ子の年で地下ライブを選べない奇数年。D-021 (2)）に縁のいちばん高い審査員と先輩と飲み歩く、分かれ道は最初の選択肢、年末は続ける
  - `pick(n)`（0〜n−1）は、でたらめの選択と、かしこいの優勝した年の解散にだけ使う。割合は `pick(config.simPlay.chanceSteps)` < 割合×`chanceSteps` で決める。`pick` を渡さないと、かしこいは解散しない（見本と同じ）。`playOne` の `pick` はシードと遊び方から作る（3節の終わり。ゲームの乱数の流れは変えない）
- `bondsOff`：決勝の点の式（`Dopa.rules.finalScore`）の**自分の**縁の項を0にする（I8 の比べ方。ライバルの縁はそのまま。ほかの乱数の流れは変えない）。`playOne` は create の直後の state に `sim: { bondsOff: true }` を足し、`Dopa.final` の自分の組の形（縁）だけがそれを読む。ふつうのプレイの state には `sim` がない
- summary（1プレイの要約。JSON にできる素の値）：

```js
{
  seed, mode, strategy, bondsOff,
  done,            // 結果に着いて閉じた（I13）。steps は操作の数（上限 5000 を超えたら done は false）
  steps, reason,   // 終わり方 'full' / 'disband' / 'retire'
  endYear, years,  // 終わった年、history の年数
  winYear, won,    // 優勝の年（なければ null）
  finalYears,      // 自分が決勝に出た年（history の到達が final / third / runnerUp / won）
  myFinals: [{ year, rank, won }],   // 自分が出た決勝の順位（1〜10）と優勝したか
  retired, forks, incidents: { small, flame, retire }, reaches: [到達の key（年ごと）],
  outlooks: [{ year, p, level, passed }],   // 大会に出た年（到達が config.simPlay.noContestReaches でない年）ごとの、年のはじめの「3回戦まで通る見込み」の確率 p と段の key、実際に3回戦を通ったか（到達が qualifierOutReaches でない）。D-014 (4)
  ending, title,   // エンディングと称号の key
  finals: [{ year, top1, top3, top10, scores, atMax, atMin, prev, first, mine }],
  //   その年の決勝（自分が出ない年も、年末に決まったもの）：1位・3位・10位の合計点、7人×10組の点の数と、上限（99）・下限（70）に当たった数、
  //   前年の決勝に出た組の数（1年目は null）、初の決勝の組の数（このプレイで初めて決勝に出た組。名前のない組は数えない。自分を含む）、自分が出たか
  revival: [{ year, popularity, won }]   // 自分が敗者復活戦に出た年（そのときの人気と勝ったか）
}
```

- `stats(rows)`：`{ n, winRate, finalRate, contestYears, contestFinals, finalShare（I2。`config.simPlay.finalShareYears` の5〜10年目のうち大会に出た年の数・そのうち決勝に進んだ年の数・その割合。D-014 (1)）, outlookPass（見込みの段の key → `{ n, passed }`。D-014 (4)）, earlyFinalRate（1〜2年目＝config.simPlay.earlyYears までに決勝）, winYearMedian, winYears, retireRate, doneRate, forksPerYear, years, myFinals, myFinalRank, myFinalWinRate, lineupYears, lineupPrev, lineupFirst（2年目からの平均）, finalYears, atMaxRate, atMinRate, gap1to10, gap1to3, gap1to3Median, gaps1to3, revivalTries, revivalWins, revival, endings, titles, reasons }`（率は 0〜1、`endings`・`titles`・`reasons` は key → 回数）
- `tools/sim.mjs`（T-416）：同じこのコードを vm で読み、遊び方ごとに N プレイ（既定 4000、`--quick` 300）を worker で並べて回す（`--workers`。既定は CPU の数）。回すのは かしこい・でたらめ・攻め（通常）、かしこい（接待）、かしこい（通常・`bondsOff`）。シードは `--seed`（既定 1）から。企画書15節の I1〜I13 ごとに合否を出し、最後の行は `結果: 合格数/13 合格`
  - 測り方：遊び方の書いていない I3・I4・I8・I9・I11 は通常・かしこい、I13 は5つの回し方すべてで100%（Q-22）。I12 は かしこい・でたらめ・攻め の前から 3334 プレイずつ（合わせて 10002。Q-16）。I2 は通常・かしこいの `finalShare`（5〜10年目、大会に出た年のうち決勝に進んだ年の割合。目標 35〜60%。D-014 (1)。「決勝に1回以上出る率」`finalRate` は参考の行に移した）。I7 は接待・かしこい − 通常・かしこい。I8 は同じシードの 縁なし − 縁あり の、自分が出た決勝の平均順位の差（縁なし＝`bondsOff`：**自分の縁だけ**を0にする。ライバルの縁はそのまま。D-014 (2)）。I9 は2年目からの年の平均
  - 不変条件の表のあとに、遊び方ごとの数（I2 の割合と参考の「決勝に1回以上出る率」、優勝した年の分布・決勝に出た年の優勝率・敗者復活戦の勝率）、見込みと実際（見込みの段ごとの、実際に3回戦を通った率。遊び方ごとと4つを合わせたもの。D-014 (4)）、決勝の点（上限99に当たった割合・1位と10位の差・1位と3位の差の分布。D-010 (1)）と顔ぶれ、敗者復活戦の人気ごとの勝率（D-009 (1)）、エンディングと称号の分布、結成ガチャと1年の流れの参考の表を出す
  - 時間（4コアで測った値）：既定で約70〜80秒、`--quick` で約10秒

## 9.6 見本（preset）を作る入口

```js
Dopa.presets.list() -> [{ screen, preset }]
Dopa.presets.make(screen, preset) -> { seed, state, events, view, profile } | null   // 知らない見本は null
```

ふつうの操作（シード＋操作の並び。方針と分かれ道は sim の「かしこい」で選ぶ）で作り、条件に合う局面を、決まったシードから順にためして最初に見つけたものを返す（何度呼んでも同じ。0.1 と同じ考え）。`preset` が null（`?screen=X` だけ）のときは、下の表の「（なし）」の局面を描く。

T-415 で決めたこと：

- 戻り値：`{ seed, state, events, view, profile, run, runInfo, book, judgeBook, ui }`。`state`・`view` はその局面（`title`・`book` は null）。`profile` はその画面で使う保存の形（プレイ中の画面は空の profile）、`run`・`runInfo` は続きから（`title:returning` だけ。ほかは null）、`book` は `Dopa.save.book(profile)`、`judgeBook` は `judgeBook(state)`（state がなければ名簿の形）。`ui` は画面の選びかけの状態の目安（`judges:popup`・`year:popup` は `{ popup: 審査員の key }`、`year:drink` は `{ policy: 'drink' }`、`book:endings` は `{ tab: 'endings' }`、`book:history` は `{ tab: 'history', record: 名鑑の添字 }`、`title:series-link` は `{ site: 'series' }`、`title:moved` は `{ site: 'moved' }`（9節「公開先の見分け」。T-501）。ほかは null）
- シードは 1 から順にためす（1つの見本で最大400）。遊び方は「かしこい」で、局面によって「攻め」（`year:danger`・`incident`・`incident:retire`・`ending:retire`）や、決まった操作（`judges` は1〜3年目に名簿のいちばん上の審査員と飲み歩く、`result` は決勝に出たあとの5年目以降の年末で解散する）を使う。`book`・`title:returning` の名鑑は、決まったプレイ9つ（解散・攻め・かしこい・優勝を含む）を足し、0.1 の見本の保存（架空の名前の3組）を引き継いだもの
- 見せ場：`final` は自分の番の前で先に3組以上が披露（暫定の上位3組と「暫定3位の点」）、`vote:win` は票が割れて（自分は5票以下）優勝、`title:returning` は6年目の分かれ道で止めた run、`judges` は3年目の年末（今年の審査員の印・縁のある人・好みが見えた人と「？」の人）、`result` は決勝に出たあとの解散（毒舌の解放の知らせ）
- 時間：Node で全部（D-021 で40）を作って約1〜2秒（いちばん重い `title:returning`・`book` の名鑑の見本で約0.3秒）。作ったものはエンジンの中で覚えておき、2回目からは写しを返す

| screen | preset | 局面 |
| --- | --- | --- |
| `title` | （なし） | 初めて（profile は空。続きからなし） |
| `title` | `returning` | 続きからあり（6年目の途中の run）、名鑑と図鑑に記録あり |
| `title` | `series-link` | 初めて（`title` と同じ）で、公開先の見分けを `'series'` に上書き（`ui: { site: 'series' }`）。シリーズのリンクが出る（G-10・T-501） |
| `title` | `moved` | 初めて（`title` と同じ）で、公開先の見分けを `'moved'` に上書き（`ui: { site: 'moved' }`）。引っ越しの案内の文が出る（G-10・T-501） |
| `book` | （なし） | 空 |
| `book` | `some` | 名鑑（8組以上、優勝1回以上、0.1 から引き継いだ記録を含む） |
| `book` | `endings` | エンディングの図鑑（見たもの＋「？」と条件のヒント）と持ち味の図鑑 |
| `book` | `history` | これまでの年表（1つのコンビの10年の要約） |
| `gacha` | （なし） | 1回引いたところ（ふつうの引き） |
| `gacha` | `rich` | 文字がいちばん多い引き（2人とも持ち味2個、金を含む） |
| `judges` | （なし） | 名簿12人。プレイ中の3年目（縁のある人、好みが見えた人、今年の審査員の印が混ざる） |
| `judges` | `popup` | 補足ウィンドウが開いている（縁30以上で好みが見えている人。決勝で付けた点の記録あり） |
| `year` | （なし） | 2年目のはじめ（去年の結果あり）。方針5つの札 |
| `year` | `drink` | 「先輩と飲み歩く」を選び、審査員12人から1人を選ぶところ |
| `year` | `danger` | 破天荒が危険水域の近く。知らせと事件の確率％ |
| `year` | `popup` | 年のはじめ（2年目以降）に、審査員の補足ウィンドウが開いている（縁30以上で好みが見えている人。`ui.popup` に審査員の key。D-011 (4)・T-416） |
| `year` | `busy` | 売れっ子の年（優勝の次の年）のはじめ。「ネタ作りにこもる」「地下ライブで尖る」が選べない（`disabled`・`disabledReason`）、`yearPlan.busy` の知らせ（D-021 (5)） |
| `timeline` | （なし） | 1〜10月が流れ終わり、3回戦を通って準々決勝へ進むところ（行がいちばん多い） |
| `timeline` | `miss` | 予選で「あと1〜3点」で敗退して止まったところ |
| `timeline` | `champ` | 売れっ子の年（優勝の次の年）の年表。テレビの仕事の行があり、大会にも出る（D-020 (2)。名前は 0.2 のまま） |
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
| `yearEnd` | `champion` | 優勝した年の年末（来年は売れっ子の年の知らせ。D-020） |
| `yearEnd` | `last` | 10年目の年末（続ける／解散はなく、エンディングへ） |
| `ending` | （なし） | 10年の満了のエンディング |
| `ending` | `retire` | 事件で引退のエンディング |
| `ending` | `disband` | 解散のエンディング（4年目以降の最初の年末で解散。D-011 (4)・T-416） |
| `result` | （なし） | 優勝しないで終わった結果 |
| `result` | `win` | 優勝して終わった結果（芸風の解放、新しいエンディングの知らせ） |

- 全42の局面（15画面＋見本27。T-415 の37に、T-416 で `year:popup` と `ending:disband` を、D-021 (5) で `year:busy` を、T-501（G-10）で `title:series-link`・`title:moved` を足した。D-011 (4)）。表の並びは `Dopa.presets.list()` の並びと同じ（D-012 (3)・T-416）。画面の担当は、足りないと分かった見本を足してよい（報告に書く）
- `events` は、その局面に入った操作のイベント（演出の見本に使ってよい。見本は動きを止めた見た目にする）

## 10. 変えるとき

この約束を変えるときは、PM の承認が要ります（`CLAUDE.md`）。変えたら、この文書と `docs/decisions.md` の両方を直してから、エンジンとUIの担当に伝えます。骨組みの節（3〜8節・9.5節）を埋めるのは、変えることに当たりません（埋めたタスクのコミットに入れ、検証の qa が約束と実装が合うかを見る）。

### 10.1 版の上げ方（G-09。D-U9。T-501・T-502）

- 版の正は `src/engine/config.js` の `version`（形は `0.2` か `0.2.1`。1.0 からは `1.0`・`1.0.1`・`1.1`）。不具合・文言・小さな調整は3つめ、新しい遊び・画面・バランスの大きな変更は2つめを上げる。1つめ（1.0 など）はユーザーが決める
- 上げるのは main に入れるとき（公開するとき）だけで、1回の取り込みで1回。作業ブランチの途中では上げない
- `docs/game-design.md` の「バージョン」の欄と `docs/changelog.md`（新しい順。`## 1.0（2026-12-20）` の下に遊ぶ人に分かる言葉で1〜3行）を合わせる（PO）
- `tools/build.mjs` は `dist/index.html`（と `dist/index.test.html`）の `<head>` に `<meta name="dopa-version" content="（config.version）">` を1つ書き入れる。ハブ（necoak/dopa-games）の公開の仕組みがこれを読む
