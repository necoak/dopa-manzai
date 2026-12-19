'use strict';
// ドパ漫のゲームの数値。企画書 docs/game-design.md の表と1対1で対応させる。
// コードに数値を直書きしない（CLAUDE.md「コードの決まり」）。どの表から来た値かをコメントに書く。
//
// 値を動かすのは node tools/sim.mjs で不変条件（企画書10節「バランス設計」）を測りながら。
// 規則の形（式そのもの）を変えるときは PO の判断が要る。
// 「仮→測った値」のように書いたものは、T-101 で sim を回して企画書の仮の値から動かしたもの。
//
// モジュールではなく普通のスクリプト。globalThis.Dopa に登録する（docs/dev-plan.md 8節）。

(function (global) {
  const Dopa = (global.Dopa = global.Dopa || {});

  // =========================================================================
  // 基本
  // =========================================================================
  const version = '0.1'; // 企画書の冒頭。タイトル画面に「ver 0.1」と出す
  const title = 'ドパ漫';
  const tournament = '笑い納め杯'; // 企画書8節「権利」：架空の大会名

  // 保存（企画書7節）
  const storage = {
    key: 'dopamanzai.v1',
    maxRecords: 30, // 名鑑に残す数。超えたら古い順に消す
  };

  // =========================================================================
  // 能力（企画書4節）
  // =========================================================================
  const abilities = [
    { key: 'neta', label: 'ネタ', likeLabel: 'ネタ好き' },
    { key: 'talk', label: 'しゃべり', likeLabel: 'しゃべり好き' },
    { key: 'hana', label: '華', likeLabel: '華好き' },
  ];
  const abilityKeys = abilities.map((a) => a.key);

  // 能力の見せ方（企画書4節：G〜Sの8段階）。上から見て最初に min 以上になったもの
  const ranks = [
    { rank: 'S', min: 80 },
    { rank: 'A', min: 70 },
    { rank: 'B', min: 60 },
    { rank: 'C', min: 50 },
    { rank: 'D', min: 40 },
    { rank: 'E', min: 30 },
    { rank: 'F', min: 20 },
    { rank: 'G', min: 0 },
  ];

  // =========================================================================
  // コンビの作成（企画書3節）
  // =========================================================================
  // 型の表。start はネタ／しゃべり／華。unlock：always はじめから、final どこかで決勝に進んだら、win どこかで優勝したら
  const comboTypes = [
    { key: 'shabekuri', label: 'しゃべくり', start: { neta: 30, talk: 40, hana: 25 }, unlock: 'always', unlockNote: 'はじめから' },
    { key: 'konto', label: 'コント漫才', start: { neta: 40, talk: 28, hana: 30 }, unlock: 'final', unlockNote: 'どこかで決勝に進んだら' },
    { key: 'double', label: 'ダブルボケ', start: { neta: 33, talk: 30, hana: 38 }, unlock: 'win', unlockNote: 'どこかで優勝したら' },
  ];
  const combo = {
    startJitter: [-4, 4], // 各能力に足す揺れ（一様。両端を含む）
    abilityCap: 100, // 能力の上限
  };

  // コンビ名の語（企画書3節「コンビ名」）。各10語。実在のコンビ名と一致・酷似しないもの（企画書8節）。
  // 上の語＋下の語の100通りは tests/engine/names.test.js が禁止語の検査に通す
  const names = {
    upper: ['ちくわ', '夜明け', 'こたつ', '湯たんぽ', '綿あめ', '灯台', '回覧板', '鉛筆', '金平糖', 'ふすま'],
    lower: ['商会', '座', 'ダイヤル', '通信', '工房', '堂', '横丁', '便', '楽団', '研究所'],
  };

  // =========================================================================
  // 審査員（企画書4節「審査員」）。名前は付けず、架空の肩書きで呼ぶ
  // =========================================================================
  const judges = {
    list: [
      { key: 'elder', title: '重鎮' },
      { key: 'theory', title: '理論派' },
      { key: 'harsh', title: '辛口' },
      { key: 'warm', title: '人情派' },
      { key: 'novelty', title: '新しもの好き' },
      { key: 'talker', title: '大御所' },
      { key: 'glam', title: '職人肌' },
    ],
    likeWeight: 2, // 好きな能力の重み
    otherWeight: 1, // ほかの能力の重み
    visibleAtStart: 3, // はじめに見えている人数
    revealPerPass: 1, // 予選のラウンドに通るたびに明かす人数（決勝の舞台で全員が明かされる）
    hiddenLabel: '？',
  };

  // =========================================================================
  // スロット（企画書5節）
  // =========================================================================
  // ネタ合わせの札。target：能力の key、all＝3つとも、lowest＝いちばん低い能力。prob は出やすさ
  const cards = {
    handSize: 3, // 札は3枚（同じ能力が重なってもよい）
    list: [
      { key: 'write', label: 'ネタ書き', target: 'neta', mult: 1.0, prob: 0.26 },
      { key: 'theater', label: '劇場の出番', target: 'talk', mult: 1.0, prob: 0.26 },
      { key: 'tour', label: '営業まわり', target: 'hana', mult: 1.0, prob: 0.26 },
      { key: 'camp', label: '合宿', target: 'all', mult: 0.5, prob: 0.12 },
      { key: 'solo', label: '単独ライブ', target: 'lowest', mult: 1.5, prob: 0.1 },
    ],
    minGrowth: 1, // 倍率を掛けて切り捨てたあとの最低（伸びが1以上のときだけ）
  };

  // 伸びのリール（企画書5節「伸びのリール」）。growth の幅（両端を含む）と確率（通常）
  // 仮→測った値：伸びを企画書の約2倍にした（小 3〜4→6〜8、中 6〜8→11〜14、大 10〜12→18〜22、特大 15〜18→28〜32、ドパ級 25〜30→45〜50）。
  // 1枚の札で能力の平均が +4 前後伸び、ラウンドごとに上がるボーダーに追いつけるように
  const growthReel = {
    tiers: [
      { key: 'none', label: '伸びなし', growth: [0, 0], prob: 0.12 },
      { key: 'small', label: '小', growth: [6, 8], prob: 0.4 },
      { key: 'mid', label: '中', growth: [11, 14], prob: 0.28 },
      { key: 'big', label: '大', growth: [18, 22], prob: 0.14 },
      { key: 'huge', label: '特大', growth: [28, 32], prob: 0.05 },
      { key: 'dopa', label: 'ドパ級', growth: [45, 50], prob: 0.01 },
    ],
    boostFrom: 'huge', // 接待の倍率が効く境目（特大以上。企画書6節）
  };

  // 出来のリール（企画書5節「出来のリール（舞台）」）。delta は点数への足し引き
  const performReel = {
    tiers: [
      { key: 'flop', label: 'すべった', delta: -12, prob: 0.08 },
      { key: 'meh', label: 'いまひとつ', delta: -5, prob: 0.2 },
      { key: 'ok', label: 'まずまず', delta: 0, prob: 0.34 },
      { key: 'good', label: 'ウケた', delta: 5, prob: 0.24 },
      { key: 'great', label: '大ウケ', delta: 10, prob: 0.11 },
      { key: 'roar', label: '爆笑', delta: 18, prob: 0.03 },
    ],
    boostFrom: 'great', // 接待の倍率が効く境目（大ウケ以上。企画書6節）
  };

  // =========================================================================
  // ラウンドとボーダー（企画書2節「ラウンドとボーダー」）
  // =========================================================================
  // kind：prelim 予選（点数 ≥ ボーダー）、final 決勝、vote 最終決戦。
  // onPass / onMiss：通ったら・落ちたら進むラウンド。null は敗退。onMiss の revival は1大会に1回（revival.perTournament）
  // 仮→測った値：ボーダー 40/50/60/64 → 28/39/48/51（能力の伸びと出来の分布に合わせ、I1・I2 を満たすように）
  const rounds = [
    { key: 'r1', label: '1回戦', kind: 'prelim', border: 28, onPass: 'qf', onMiss: null },
    { key: 'qf', label: '準々決勝', kind: 'prelim', border: 39, onPass: 'sf', onMiss: null },
    { key: 'sf', label: '準決勝', kind: 'prelim', border: 48, onPass: 'final', onMiss: 'revival' },
    { key: 'revival', label: '敗者復活戦', kind: 'prelim', border: 51, onPass: 'final', onMiss: null },
    { key: 'final', label: '決勝', kind: 'final', border: null, onPass: 'vote', onMiss: null },
    { key: 'vote', label: '最終決戦', kind: 'vote', border: null, onPass: null, onMiss: null },
  ];
  const firstRound = 'r1';
  const revival = { perTournament: 1 }; // 敗者復活戦は1大会に1回
  // 1大会のラウンドの数の範囲（I6。1回戦で敗退〜敗者復活を通って最終決戦まで）
  const roundsPerTournament = [1, 6];

  // 決勝（企画書5節「決勝の点数」）
  // 審査員1人ずつ：clamp(floor(base + (重みでの地力 − center) × abilityCoef + 出来 × perfCoef + 揺れ), min, max)
  const final = {
    entries: 10, // 10組
    advance: 3, // 上位3組が最終決戦へ
    base: 85,
    center: 50,
    abilityCoef: 0.3,
    perfCoef: 0.5,
    jitter: [-2, 2],
    min: 70,
    max: 99,
    // 相手9組の合計点（大会の始めに決める。一様。両端を含む）
    // 仮→測った値：平均 615 → 590（I2・I3 を満たすように）
    rivalMean: 590,
    rivalSpread: 35,
  };

  // 最終決戦（企画書5節「最終決戦の票」）。相手の1人分の点数＝floor(決勝の合計 / 審査員の数) ＋ 揺れ
  const vote = {
    finalists: 3,
    rivalJitter: [-4, 4],
  };

  // 見込みの目安（企画書9節 U9 の扱い）。次のラウンドを通る確率 p から言葉にする。上から見て最初に p ≥ min
  // 決勝と最終決戦は、決まった種の乱数で samples 回ためして数える（ゲームの乱数は引かない）
  const outlook = {
    levels: [
      { key: 'high', label: '高い', min: 0.65 },
      { key: 'even', label: '五分', min: 0.35 },
      { key: 'hard', label: '厳しい', min: 0 },
    ],
    samples: 300,
    seed: 20261220,
  };

  // =========================================================================
  // 難易度モード（企画書6節）。boost は伸びの特大以上と出来の大ウケ以上に掛ける倍率（掛けたあと合計1に割り戻す）
  // =========================================================================
  const modes = [
    { key: 'normal', label: '通常', boost: 1.0, note: '当たりは控えめ' },
    { key: 'easy', label: '接待', boost: 4.0, note: '当たりやすい' }, // 仮→測った値：3.0 → 4.0（I4 を満たすように）
  ];

  // =========================================================================
  // 結果の文面（企画書2節5・8節。URL とハッシュタグは入れない）
  // =========================================================================
  const text = {
    reachedWin: '優勝',
    reachedOut: '{round}で敗退',
    placeLabel: ['優勝', '準優勝', '3位'],
    finalRank: '決勝 {rank}位',
    shareWin: '{tournament}で優勝！\nコンビ「{name}」（{combo}・{mode}）\n最終決戦 {votes}票／決勝 {score}点\n{title} ver {version}',
    shareVoteLose: '{tournament} 最終決戦で{place}\nコンビ「{name}」（{combo}・{mode}）\n最終決戦 {votes}票／決勝 {score}点\n{title} ver {version}',
    shareFinalLose: '{tournament} 決勝 {rank}位（あと{short}点で最終決戦）\nコンビ「{name}」（{combo}・{mode}）\n決勝 {score}点\n{title} ver {version}',
    sharePrelimLose: '{tournament} {round}で敗退（あと{short}点）\nコンビ「{name}」（{combo}・{mode}）\n{title} ver {version}',
  };

  // =========================================================================
  // 見本（企画書9節「画面一覧」の見本。src/engine/presets.js）。ゲームの数値ではなく、見本を探す道具の値
  // =========================================================================
  const presets = {
    seedFrom: 1, // このシードから順にためす
    tries: 3000, // ためすシードの数の上限
    missShort: 3, // stage の miss：「あと3点」
    bookRecords: 8, // book の some：名鑑に入れる組の数（優勝が1組入るまで足す）
  };

  Dopa.config = {
    version,
    title,
    tournament,
    storage,
    abilities,
    abilityKeys,
    ranks,
    comboTypes,
    combo,
    names,
    judges,
    cards,
    growthReel,
    performReel,
    rounds,
    firstRound,
    revival,
    roundsPerTournament,
    final,
    vote,
    outlook,
    modes,
    text,
    presets,
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
