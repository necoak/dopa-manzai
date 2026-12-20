'use strict';
// ドパ漫のゲームの数値と文の表（0.2「結成10年物語」）。企画書 docs/game-design.md の表と1対1で対応させる。
// コードに数値を直書きしない（CLAUDE.md「コードの決まり」）。どの節の表から来た値かをコメントに書く。
//
// 企画書の数値はすべて仮。値を動かすのは node tools/sim.mjs で不変条件（企画書15節「バランス設計」）を測りながら（T-416）。
// 規則の形（式そのもの）を変えるときは PO の判断が要る。
// 「（仮・T-411）」と書いたものは、企画書に数がなく、T-411 で dev-engine が置いた値（T-416 で測って動かす）。
//
// 企画書3節・4節の「添付の表の元」の列の名前は禁止語なので、ここには写さない（持ち味は「持ち味」の列の名前だけ）。
//
// T-411 で置いたのは土台（能力・ゲージ・芸風・持ち味・審査員・方針・結成ガチャ）。
// T-412 で1年の流れ（年表・月の出来事の表・予選の1〜3回戦・出来のリール・見込み・持ち味の効き・分かれ道・事件・確率の見せ方）を足した。
// 「（仮）」「仮・T-412」と書いたものは、企画書に数がなく T-412 で dev-engine が置いた値（T-416 で測って動かす）。
// T-413 で大会の舞台とライバル、T-414 で決勝・最終決戦（決勝の点の式・ネタ・前評判・最終決戦の票）を足した。
// 「仮・T-414」と書いたものは、企画書に数がなく T-414 で dev-engine が置いた値（T-416 で測って動かす）。
// T-415 でエンディング・称号・保存の形の版を足した（「仮・T-415」は T-416 で測って動かす）。
//
// モジュールではなく普通のスクリプト。globalThis.Dopa に登録する（docs/dev-plan.md 8節）。

(function (global) {
  const Dopa = (global.Dopa = global.Dopa || {});

  // =========================================================================
  // 基本（企画書の冒頭・1節・13節）
  // =========================================================================
  const version = '1.0.1'; // 企画書の冒頭。タイトル画面に「ver 1.0.1」と出す。1.0（D-U9）→ 1.0.1（D-U11。iPhone の結成ガチャの札の崩れの直し）。版の上げ方は docs/api.md 10.1節
  const title = 'ドパ漫';
  const tournament = '笑い納め杯'; // 企画書13節「権利」：架空の大会名
  const years = 10; // 企画書1節：最長10年。10年目の大会のあとで必ず終わる

  // 保存（企画書12節。docs/api.md 8節。T-415）
  const storage = {
    key: 'dopamanzai.v2',
    legacyKey: 'dopamanzai.v1', // 0.1 の名鑑。読むだけで消さない（docs/api.md 8節）
    maxRecords: 30, // 名鑑に残す数
    // T-415：形の版
    format: 2, // 保存の文字列（dopamanzai.v2）の中の format。違えば読めない（broken）
    runFormat: 1, // 続きから（run）の形の版。エンジンの state の版（engine.STATE_VERSION）とあわせて見て、違えば resume は null
    legacyFormat: 1, // 0.1 の保存（dopamanzai.v1）の format
    legacyMax: 30, // 0.1 から引き継ぐ名鑑の数（0.1 の名鑑も30組まで）
  };

  // =========================================================================
  // 能力（企画書3節「6つの能力」）。0〜100、G〜S の8段階
  // =========================================================================
  const abilities = [
    { key: 'boke', label: 'ボケ', meaning: '0から笑いを作る発想とワード', effect: '出来のリールの上の役が出やすくなる' },
    { key: 'tsukkomi', label: 'ツッコミ', meaning: '拾って増幅する一言', effect: '地力' },
    { key: 'structure', label: '構成', meaning: 'ネタの設計、伏線', effect: '出来のリールの「すべった」が出にくくなる' },
    { key: 'acting', label: '演技', meaning: '憑依、動きの説得力', effect: '地力。コント漫才・怪演で重い' },
    { key: 'adlib', label: '対応', meaning: '客席を読む、アドリブ', effect: '出番順の不利を減らす。テレビの仕事の伸び' },
    { key: 'presence', label: '圧', meaning: '声と勢い、つかみ', effect: '予選の地力。大きな会場ほど効く' },
  ];
  const abilityKeys = abilities.map((a) => a.key);
  const abilityRange = { min: 0, max: 100 };

  // ランク（企画書3節：S 80以上、A 70、B 60、C 50、D 40、E 30、F 20、G 0）。上から見て最初に min 以上になったもの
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
  // ゲージ（企画書3節「4つのゲージ」・6節「破天荒と事件」・7節「縁の育て方」）
  // =========================================================================
  const gauges = {
    // 破天荒（0〜100）。帯ごとの毎月の事件の確率（企画書6節の表）。上から見て最初に min 以上になった帯。
    // 危険水域（80〜100）は 80 で prob、100 で probAtMax（その間は直線）
    chaos: {
      label: '破天荒',
      min: 0,
      max: 100,
      bands: [
        { key: 'danger', label: '危険水域', min: 80, prob: 0.06, probAtMax: 0.15, effect: 'さらに振れ幅が大きい' },
        { key: 'risky', label: '危ない', min: 60, prob: 0.02, effect: '出来のリールの上の役も下の役も出やすい（振れ幅が大きい）。「型破り」の審査員に好かれる' },
        { key: 'fine', label: 'ちょうどいい', min: 30, prob: 0.005, effect: '効きなし' },
        { key: 'model', label: '優等生', min: 0, prob: 0, effect: '出来のリールの上の役が出にくい（持ち味「好感度の盾」で消える）。テレビの仕事が来やすい' },
      ],
      warnAt: 70, // 企画書6節「80に届く前に、画面で危険水域が近いと知らせる」。この値以上で80未満なら知らせる（仮・T-411）
      retireFrom: 80, // 企画書6節：引退は破天荒が80以上のときだけ起きる
    },
    // 人気（0〜100）。結成したときの値（仮・T-411。企画書に初期値の記述がない）
    popularity: { label: '人気', min: 0, max: 100, start: 5 },
    // 見た目（企画書3節）。2人それぞれがガチャで決まり、変わらない。
    // コンビの見た目は2人のうち目立つほう（Q-11：強烈 ＞ 華あり ＞ ふつう）＝ rank の大きいほう
    looks: [
      { key: 'plain', label: 'ふつう', rank: 0, effect: '効きなし' },
      { key: 'flashy', label: '華あり', rank: 1, effect: '人気が伸びやすいが、決勝で「顔で笑われている」と少し割り引かれる' },
      { key: 'striking', label: '強烈', rank: 2, effect: '出てきた瞬間のつかみ（予選の出来の下の役が出にくい）' },
    ],
    // 審査員との縁（審査員ごとに 0〜100。企画書7節「縁の育て方」）
    bond: {
      label: '縁',
      min: 0,
      max: 100,
      start: 0,
      yearlyDecay: 3, // 年末に全員 −3（企画書7節の −5 から T-416 で 3 に。D-014 (3)。動かしてよい幅 3〜4）
    },
  };

  // =========================================================================
  // 芸風（企画書2節「芸風」）。heavy＝重みの大きい能力。
  // unlock：always はじめから／final 決勝に1回出る／win 優勝する／clean10 事件なしで10年を終える（解放の判定は T-415）
  // 地力＝6つの能力を芸風の重みで平均したもの（企画書3節）。重みは heavy が styleWeights.heavy、ほかが styleWeights.normal。
  // override はその芸風だけの重み（ダブルボケ：ツッコミの代わりにボケの重みが2倍）。
  // overrideKeptBy：その持ち味があると、key の重みは override を使わず元の重みのまま（持ち味「入れ替わり」：ツッコミの重みも残る）
  // start は結成したときの能力の形（企画書2節「芸風ごとの形に揺れを足す」。値は仮・T-411）、chaos ははじめの破天荒の幅（仮・T-411）
  // =========================================================================
  const styleWeights = { heavy: 2, normal: 1 };
  const styles = [
    {
      key: 'shabekuri',
      label: 'しゃべくり',
      heavy: ['tsukkomi', 'adlib'],
      feature: '安定して点が出る。出番順の不利に強い',
      unlock: 'always',
      unlockNote: 'はじめから',
      start: { boke: 26, tsukkomi: 34, structure: 26, acting: 22, adlib: 34, presence: 26 },
      chaos: [10, 35],
    },
    {
      key: 'konto',
      label: 'コント漫才',
      heavy: ['acting', 'boke'],
      feature: '上振れが大きい',
      unlock: 'always',
      unlockNote: 'はじめから',
      start: { boke: 34, tsukkomi: 26, structure: 24, acting: 34, adlib: 22, presence: 26 },
      chaos: [15, 40],
    },
    {
      key: 'system',
      label: 'システム漫才',
      heavy: ['structure', 'tsukkomi'],
      feature: 'ハマると強い（持ち味「自分たちの型」が出やすい）',
      unlock: 'always',
      unlockNote: 'はじめから',
      start: { boke: 26, tsukkomi: 34, structure: 34, acting: 22, adlib: 24, presence: 26 },
      chaos: [10, 35],
      traitBias: { own_style: 4 }, // 持ち味「自分たちの型」の出やすさの倍率（仮・T-411）
    },
    {
      key: 'venom',
      label: '毒舌',
      heavy: ['tsukkomi', 'presence'],
      feature: '破天荒が高いほど強いが、事件にも近い',
      unlock: 'final',
      unlockNote: '決勝に1回出る',
      start: { boke: 26, tsukkomi: 34, structure: 22, acting: 22, adlib: 26, presence: 34 },
      chaos: [35, 55],
    },
    {
      key: 'double',
      label: 'ダブルボケ',
      heavy: ['boke', 'acting'],
      feature: 'ボケが2人。ツッコミの代わりにボケの重みが2倍',
      unlock: 'win',
      unlockNote: '優勝する',
      start: { boke: 38, tsukkomi: 18, structure: 26, acting: 34, adlib: 24, presence: 26 },
      chaos: [20, 45],
      bothBoke: true, // 2人ともボケ
      override: { boke: 4, tsukkomi: 0 },
      overrideKeptBy: { trait: 'swap', key: 'tsukkomi' },
    },
    {
      key: 'kaien',
      label: '怪演',
      heavy: ['acting', 'presence'],
      feature: '見た目「強烈」が出やすい。好き嫌いが分かれる',
      unlock: 'clean10',
      unlockNote: '事件なしで10年を終える',
      start: { boke: 28, tsukkomi: 22, structure: 22, acting: 34, adlib: 24, presence: 34 },
      chaos: [25, 50],
      lookBias: { striking: 3 }, // 見た目「強烈」の出やすさの倍率（仮・T-411）
    },
  ];
  const startStyles = styles.filter((s) => s.unlock === 'always').map((s) => s.key);

  // =========================================================================
  // 持ち味（企画書4節）。金5・青8・赤6。名前は「持ち味」の列のまま（「添付の表の元」の列は写さない）
  // effect は企画書の「効果」の列の文。効きの数値は、効く場面を作るタスク（T-412〜T-414）で足す
  // =========================================================================
  const traitColors = [
    { key: 'gold', label: '金', note: 'めったに出ない、強い' },
    { key: 'blue', label: '青', note: 'よい持ち味' },
    { key: 'red', label: '赤', note: 'クセ。マイナスだが、ガチャで出るとドラマになる' },
  ];
  const traits = [
    // 金
    { key: 'read_room', label: '場を読む', color: 'gold', effect: '決勝で全員の審査員の好みが見える。出番順の不利がなくなる' },
    { key: 'own_style', label: '自分たちの型', color: 'gold', effect: 'システム漫才で、出来のリールの上の役が出やすい' },
    { key: 'raw_power', label: '理屈抜き', color: 'gold', effect: '演技と圧が、地力に1.5倍で効く' },
    { key: 'beloved', label: '応援される人柄', color: 'gold', effect: '縁が1.5倍で貯まる。敗者復活戦の投票に強い' },
    { key: 'word_demon', label: '言葉の鬼', color: 'gold', effect: 'ボケの伸びが1.5倍' },
    // 青
    { key: 'goodwill', label: '好感度の盾', color: 'blue', effect: '破天荒が低くても、出来のリールの上の役が減らない' },
    { key: 'tightrope', label: '綱渡り上手', color: 'blue', effect: '事件の確率が半分' },
    { key: 'self_mock', label: '自分から落とす', color: 'blue', effect: '毒舌でも「品格」の審査員に減点されない' },
    { key: 'flash', label: '一閃ツッコミ', color: 'blue', effect: 'ツッコミの伸びが1.5倍。決勝で全員から +1' },
    { key: 'leadoff', label: '一番手でも平気', color: 'blue', effect: '出番が1番目でも減点なし' },
    { key: 'silhouette', label: '影絵で分かる', color: 'blue', effect: '予選の出来で「すべった」が出ない' },
    { key: 'soft_tough', label: 'こわもて優しい', color: 'blue', effect: 'テレビの仕事で人気が2倍伸びる' },
    { key: 'swap', label: '入れ替わり', color: 'blue', effect: 'ダブルボケで、ツッコミの重みも残る' },
    // 赤
    { key: 'tinder', label: '火種持ち', color: 'red', effect: '破天荒が低くても、毎月わずかに事件の確率がある' },
    { key: 'night_post', label: '深夜の投稿癖', color: 'red', effect: '毎月、破天荒が +2' },
    { key: 'divisive', label: '賛否両論', color: 'red', effect: '審査員の点のばらつきが2倍' },
    { key: 'niche', label: '通好み', color: 'red', effect: '予選の地力 +3、敗者復活戦の投票で不利' },
    { key: 'too_pretty', label: '顔が良すぎる', color: 'red', effect: '人気の伸び +50%、決勝で全員から −1' },
    { key: 'short_breath', label: '息切れ', color: 'red', effect: '12月（準決勝から最終決戦まで）の出来で上の役が出にくい' },
  ];
  const traitRules = {
    maxPerMember: 2, // 企画書4節：2人それぞれが0〜2個（Q-08：1人2個まで）
  };

  // =========================================================================
  // 役（企画書2節「2人」）
  // =========================================================================
  const roles = [
    { key: 'boke', label: 'ボケ' },
    { key: 'tsukkomi', label: 'ツッコミ' },
  ];

  // =========================================================================
  // 結成ガチャ（企画書2節）。確率と星の境目はすべて仮・T-411（企画書に数がない）
  // 引く順は docs/api.md 3節
  // =========================================================================
  const gacha = {
    jitter: [-6, 6], // 能力ごとに芸風の形へ足す揺れ（一様。両端を含む）
    // 1人ぶんの見た目の出やすさ（芸風の lookBias を掛ける）
    lookWeights: { plain: 60, flashy: 25, striking: 15 },
    // 1人ぶんの持ち味の個数の出やすさ（添字が個数。0〜traitRules.maxPerMember）
    traitCountWeights: [45, 40, 15],
    // 持ち味1つの色の出やすさ（色が決まったら、その色の中から芸風の traitBias を掛けて引く。コンビの中で重ならない）
    traitColorWeights: { gold: 10, blue: 55, red: 35 },
    // 素質の星（企画書2節：能力の合計と持ち味の金の数から決める）。点＝能力6つの合計＋金の数×goldPoints。
    // 上から見て最初に点が min 以上になった星
    stars: {
      goldPoints: 20,
      levels: [
        { stars: 5, min: 188 },
        { stars: 4, min: 175 },
        { stars: 3, min: 165 },
        { stars: 2, min: 156 },
        { stars: 1, min: 0 },
      ],
    },
  };

  // コンビ名の語（企画書2節「コンビ名は上の語＋下の語のリール」・13節）。実在のコンビ名と一致・酷似しないもの。
  // 上の語＋下の語の全通りは tests/engine/names.test.js が禁止語の検査に通す。
  // T-413 でライバルのために上30語×下20語に増やした（企画書13節）。自分の結成ガチャも同じ語のリールから引く。
  // 足した語は身の回りの物（上）と、店・団体の呼び名（下）。実在のコンビ名・番組名・事務所名と重ならない語を選んだ
  const names = {
    upper: [
      'ちくわ', '夜明け', 'こたつ', '湯たんぽ', '綿あめ', '灯台', '回覧板', '鉛筆', '金平糖', 'ふすま',
      '風鈴', '縁側', '物干し', '時刻表', '万華鏡', '雨戸', '輪ゴム', '下駄箱', '三輪車', '竹とんぼ',
      '夕焼け', '駄菓子', '乾電池', '茶柱', '土鍋', '黒電話', '角砂糖', '豆電球', '糸電話', '鳩時計',
    ],
    lower: [
      '商会', '座', 'ダイヤル', '通信', '工房', '堂', '横丁', '便', '楽団', '研究所',
      '書房', '製作所', '本舗', '文庫', '商店', '荘', '印刷', '運輸', '電機', '倉庫',
    ],
  };

  // =========================================================================
  // 審査員（企画書7節「12人」）。名前・読み・肩書き・どんな人か・破天荒への向き・採点の傾向は、どのプレイでも同じ。
  // stance：dignity 品格／neutral ふつう／wild 型破り。scoring：lenient 甘め／normal ふつう／harsh 辛め／wide ばらつき大
  // 向きと傾向の点への効き（数値）は T-414
  // =========================================================================
  const judgeStances = [
    { key: 'dignity', label: '品格', note: '破天荒が高いと減点' },
    { key: 'neutral', label: 'ふつう', note: '破天荒で点は変わらない' },
    { key: 'wild', label: '型破り', note: '破天荒が高いと加点' },
  ];
  const judgeScorings = [
    { key: 'lenient', label: '甘め' },
    { key: 'normal', label: 'ふつう' },
    { key: 'harsh', label: '辛め' },
    { key: 'wide', label: 'ばらつき大' },
  ];
  const judges = [
    { key: 'gonda', name: '権田 鉄心', kana: 'ごんだ てっしん', title: '重鎮', about: '漫才ひと筋50年。礼儀に厳しく、舞台の上の品を何より大事にする', stance: 'dignity', scoring: ['harsh'] },
    { key: 'makabe', name: '真壁 論', kana: 'まかべ ろん', title: '理論派', about: 'ネタの設計図が見える人。伏線の回収に点が甘い', stance: 'neutral', scoring: ['normal'] },
    { key: 'onimaru', name: '鬼丸 しぶき', kana: 'おにまる しぶき', title: '辛口', about: '褒めるのは年に一度。点のばらつきが大きく、刺さったときは跳ねる', stance: 'neutral', scoring: ['harsh', 'wide'] },
    { key: 'yunohana', name: '湯ノ花 ぬくみ', kana: 'ゆのはな ぬくみ', title: '人情派', about: '二人の関係性が見える漫才に弱い。苦労話を知っていると点が上がる', stance: 'dignity', scoring: ['lenient'] },
    { key: 'hayase', name: '早瀬 キララ', kana: 'はやせ きらら', title: '新しもの好き', about: '見たことのない形に目がない。荒っぽくても新しければ買う', stance: 'wild', scoring: ['wide'] },
    { key: 'daimon', name: '大門 寿一', kana: 'だいもん じゅいち', title: '大御所', about: 'テレビの司会で長く第一線にいる。売れる力を見抜く', stance: 'dignity', scoring: ['normal'] },
    { key: 'nomita', name: '鑿田 匠', kana: 'のみた たくみ', title: '職人肌', about: '間（ま）の0.1秒にこだわる。手数より精度', stance: 'neutral', scoring: ['harsh'] },
    { key: 'fudesaka', name: '筆坂 ペン太', kana: 'ふでさか ぺんた', title: '放送作家', about: '数々の番組を書いてきた裏方。ことばの選び方を見る', stance: 'neutral', scoring: ['normal'] },
    { key: 'tomoshibi', name: '灯 もぎり', kana: 'ともしび もぎり', title: '劇場の支配人', about: '若手の劇場を30年守ってきた。劇場で汗をかいた組を覚えている', stance: 'neutral', scoring: ['lenient'] },
    { key: 'makuai', name: '幕間 ゆらぎ', kana: 'まくあい ゆらぎ', title: 'コント一筋', about: '演技と設定の作り込みを見る。漫才でも芝居の上手さに点が出る', stance: 'wild', scoring: ['normal'] },
    { key: 'kamenoya', name: '亀の家 長寿', kana: 'かめのや ちょうじゅ', title: '寄席の古株', about: '寄席の高座に半世紀。古い型を大事にするが、温かい', stance: 'dignity', scoring: ['lenient'] },
    { key: 'anizaki', name: '兄崎 ハジメ', kana: 'あにざき はじめ', title: '若手の兄貴分', about: '飲みの席で若手の面倒を見る兄貴分。勢いのある組が好き', stance: 'wild', scoring: ['lenient'] },
  ];
  // 毎回変わる好み（企画書7節「毎回変わるもの」）。プレイごとに審査員の流れで引く（docs/api.md 3節）
  const judgePrefs = {
    dislikeChance: 0.6, // 苦手な芸風を持つ確率（企画書7節「0〜1つ」。仮・T-411）
    likeAbilityWeight: 2, // 好きな能力の重み（企画書7節：重み2）
    revealBond: 30, // 好みが明かされる縁（企画書7節：縁が30以上）
    revealTrait: 'read_room', // 好みが明かされる持ち味（企画書7節：持ち味「場を読む」）
  };
  // 今年の審査員（企画書7節「今年の審査員の発表」・Q-21。T-413）。12人から7人。
  // 1年目（前の年の顔ぶれがない年）は12人から抽選、2年目からは前の年の7人から swapWeights の人数が抜け、ほかの5人から同じ人数が入る。
  // 準々決勝のあとに必ず決まる（通過した年は stage、それ以外の年は yearEnd で発表）
  const panel = {
    size: 7, // 毎年7人（企画書7節）
    swapWeights: [
      { n: 1, weight: 50 }, // 前の年から1人が入れ替わる（仮・T-413）
      { n: 2, weight: 50 }, // 2人が入れ替わる（仮・T-413）
    ],
  };

  // =========================================================================
  // 今年の方針（企画書5節「今年の方針」）。文は表のまま。grows は「よく伸びる」の能力の key（人気は文の中だけ）
  // bondJudges は「劇場で叩き上げ」で縁が伸びる3人（企画書7節「縁の育て方」）。月の出来事の表・伸びの数値は T-412
  // =========================================================================
  const policies = [
    { key: 'theater', label: '劇場で叩き上げ', grows: ['tsukkomi', 'adlib', 'structure'], growsText: 'ツッコミ・対応・構成', gaugeText: '縁（劇場に来る審査員）小', costText: '人気がほぼ伸びない', bondJudges: ['tomoshibi', 'kamenoya', 'nomita'] },
    { key: 'writing', label: 'ネタ作りにこもる', grows: ['boke', 'structure', 'acting'], growsText: 'ボケ・構成・演技', gaugeText: '破天荒 −、予選の出来 +1段', costText: '人気が下がる。縁が伸びない' },
    { key: 'tv', label: 'テレビで売る', grows: ['adlib'], growsText: '対応・人気', gaugeText: '縁（共演した審査員）中、破天荒 −', costText: 'ネタの能力の伸びが半分' },
    { key: 'underground', label: '地下ライブで尖る', grows: ['boke', 'presence', 'acting'], growsText: 'ボケ・圧・演技（大きく）', gaugeText: '破天荒 ++、人気（通に）小', costText: '事件の確率が上がる' },
    // 先輩と飲み歩くの grows は月の出来事の表では使わない（伸びるのは飲んだ審査員の好きな能力。D-020 (3)。表の pool 'liked'）。
    // 札の文は企画書5節の表のまま（0.2.1 の中身に合わせた文は PO が企画書を直してから写す。相手ごとの中身は yearPlan.drinkJudges）
    { key: 'drink', label: '先輩と飲み歩く', grows: ['adlib'], growsText: '対応', gaugeText: '縁（選んだ審査員）大、破天荒 +', costText: 'ネタの能力がほぼ伸びない。事件の確率が上がる', needsJudge: true },
  ];

  // =========================================================================
  // 難易度モード（企画書11節）。接待は事件の確率が半分（incidentMult）。
  // 活動のリールの上の役（表の boost: true の段）と、出来のリールの上の役（performReel.top）の出やすさに倍率を掛ける
  // （activityBoost・performBoost。仮・T-412）
  // =========================================================================
  const modes = [
    { key: 'normal', label: '通常', note: '当たりは控えめ', incidentMult: 1, activityBoost: 1, performBoost: 1 },
    { key: 'easy', label: '接待', note: '当たりやすい。事件の確率が半分', incidentMult: 0.5, activityBoost: 2, performBoost: 2 },
  ];

  // =========================================================================
  // 1年の流れ（企画書5節「年表」・8節「大会」。T-412）
  // 1年は12か月。予選のある年は、1〜7月が活動、7月にエントリー、8〜10月が1〜3回戦（年表の行）、11月から舞台（T-413）。
  // 大会に出ない年（活動自粛で出られない）は1〜12月を年表で流す（Q-06）。D-020 (1) で王者の年はなくなり、優勝した組も次の年の大会に出る
  // =========================================================================
  const calendar = {
    months: 12,
    entryMonth: 7, // 企画書8節：7月 エントリー（年表の1行）
  };

  // 予選の1〜3回戦（企画書8節の表。ボーダーは仮）。点数＝地力（芸風の重み）＋出来（出来のリール）。点数 ≥ ボーダーで通過
  const qualifiers = {
    rounds: [
      { key: 'r1', label: '1回戦', month: 8, border: 30 },
      { key: 'r2', label: '2回戦', month: 9, border: 40 },
      { key: 'r3', label: '3回戦', month: 10, border: 50 },
    ],
    // 活動自粛の休みがこの月の範囲に1か月でもかかれば、その年は大会に出られない（Q-05）
    blockedFrom: 7,
    blockedTo: 12,
  };

  // 出来のリール（企画書8節「出来のリールは 0.1 と同じ形に、破天荒と構成の補正を足す」）。delta は点数への足し引き、prob は重み（合計100）
  // top：上の役、bottom：下の役、flop：「すべった」
  const performReel = {
    tiers: [
      // delta は T-416 で 0.1 の値（−12・−5・0・5・10・18）の1.5倍に（D-008 (6)：準決勝の顔ぶれが毎年同じになりすぎるのを直す）
      { key: 'flop', label: 'すべった', delta: -18, prob: 8 },
      { key: 'meh', label: 'いまひとつ', delta: -8, prob: 20 },
      { key: 'ok', label: 'まずまず', delta: 0, prob: 34 },
      { key: 'good', label: 'ウケた', delta: 8, prob: 24 },
      { key: 'great', label: '大ウケ', delta: 15, prob: 11 },
      { key: 'roar', label: '爆笑', delta: 27, prob: 3 },
    ],
    top: ['great', 'roar'],
    bottom: ['flop', 'meh'],
    flop: 'flop',
    // 破天荒の帯ごとの倍率（企画書6節「舞台への効き」。仮・T-412）。優等生は上の役が出にくい（持ち味「好感度の盾」で消える）、
    // 危ない・危険水域は上の役も下の役も出やすい（振れ幅が大きい）
    bands: {
      model: { top: 0.6, bottom: 1 },
      fine: { top: 1, bottom: 1 },
      risky: { top: 1.4, bottom: 1.4 },
      danger: { top: 1.8, bottom: 1.8 },
    },
    // ボケ（企画書3節「出来のリールの上の役が出やすくなる」）：上の役に 1 + (ボケ − center) × perPoint を掛ける（min〜max に収める。仮・T-412）
    boke: { center: 50, perPoint: 0.01, min: 0.6, max: 1.5 },
    // 構成（企画書3節「出来のリールの『すべった』が出にくくなる」）：すべったに 1 − (構成 − center) × perPoint を掛ける（仮・T-412）
    structure: { center: 50, perPoint: 0.015, min: 0.3, max: 1.5 },
    // ネタ作りにこもる（企画書5節「予選の出来 +1段」）：出た役を1段上げる（いちばん上はそのまま）
  };

  // 見込み（企画書8節・14節 U9。Q-18：3回戦まで通る見込みを1つ）。
  // 1〜3回戦をそれぞれ通る確率の積 p を、出来のリールの分布から正確に出す（乱数を引かない）。上から見て最初に p ≥ min。
  // 能力は年のはじめの値に、7月までの伸びの期待値（方針5つの平均）を足したもの（D-014 (4)。career.expectedAbilities）。
  // 境目は T-416 で sim の実測に合わせた（D-014 (4)：「厳しい」は実際の通過が30%未満、「高い」は80%以上。五分の min は 0.3 から 0.2 に）
  const outlook = {
    levels: [
      { key: 'high', label: '高い', min: 0.6 },
      { key: 'even', label: '五分', min: 0.2 },
      { key: 'hard', label: '厳しい', min: 0 },
    ],
  };

  // 持ち味の効き（企画書4節。1年の流れに効くもの。T-412）。持ち味の表（traits）には効果の文だけを置き、数はここに置く
  const traitEffects = {
    tightrope: { incidentMult: 0.5 }, // 綱渡り上手：事件の確率が半分
    tinder: { incidentFloor: 0.004 }, // 火種持ち：破天荒が低くても、毎月わずかに事件の確率がある（帯の確率がこれより低ければ、これにする。仮）
    night_post: { monthlyChaos: 2 }, // 深夜の投稿癖：毎月、破天荒が +2
    // 応援される人柄：縁が1.5倍で貯まる（増えるときだけ）。敗者復活戦の投票に強い（投票の点に voteMult を掛け、voteBonus を足す。仮・T-413）
    beloved: { bondMult: 1.5, voteMult: 1.5, voteBonus: 3 },
    word_demon: { growMult: { boke: 1.5 } }, // 言葉の鬼：ボケの伸びが1.5倍
    flash: { growMult: { tsukkomi: 1.5 }, finalBonus: 1 }, // 一閃ツッコミ：ツッコミの伸びが1.5倍。決勝（と最終決戦）で全員から +1（T-414）
    soft_tough: { tvPopularityMult: 2 }, // こわもて優しい：テレビの仕事で人気が2倍伸びる
    too_pretty: { popularityMult: 1.5, finalBonus: -1 }, // 顔が良すぎる：人気の伸び +50%。決勝（と最終決戦）で全員から −1（T-414）
    goodwill: { keepTop: true }, // 好感度の盾：優等生の帯でも、出来のリールの上の役が減らない
    silhouette: { prelimFlopMult: 0 }, // 影絵で分かる：予選の出来で「すべった」が出ない
    // 通好み：予選の地力 +3（1〜3回戦と準々決勝。T-413 で「予選」＝ボーダーのあるラウンドと決めた）。
    // 敗者復活戦の投票で不利（投票の点に voteMult を掛け、voteBonus を足す。仮・T-413）
    niche: { prelimPower: 3, voteMult: 0.5, voteBonus: -3 },
    own_style: { style: 'system', topMult: 1.5 }, // 自分たちの型：システム漫才で、出来のリールの上の役が出やすい（仮）
    short_breath: { decemberTopMult: 0.6 }, // 息切れ：12月（準決勝・敗者復活戦・決勝・最終決戦）の出来で上の役が出にくい（仮）
    // 理屈抜き：演技と圧が、地力に1.5倍で効く（T-413）。地力の重み付きの平均で、その能力の値を powerMult 倍にして足す
    // （割る数＝重みの合計は変えない。演技と圧が高いほど地力が上がる）
    raw_power: { powerMult: { acting: 1.5, presence: 1.5 } },
    // 賛否両論：審査員の点のばらつきが2倍（決勝・最終決戦の揺れの幅を wobbleMult 倍。T-414）
    divisive: { wobbleMult: 2 },
    // 自分から落とす：毒舌でも「品格」の審査員に減点されない（決勝・最終決戦の破天荒の相性で、品格の減点を受けない。rules.chaosFit。T-414）
    // 一番手でも平気・場を読む：出番の不利がなくなる（final.slot.freeTraits。T-414）
  };
  // 見た目の効き（企画書3節）。コンビの見た目で決まる（Q-11）
  const lookEffects = {
    flashy: { popularityMult: 1.2, finalBonus: -0.5 }, // 華あり：人気が伸びやすい（仮）。決勝（と最終決戦）で「顔で笑われている」と少し割り引かれる（審査員1人あたり。仮・T-414）
    striking: { prelimBottomMult: 0.7 }, // 強烈：予選の出来の下の役が出にくい（仮）
  };
  // 持ち味があとから付く・外れる（Q-08）。
  // (1) 大当たり（表の trait: true の段）で、青か赤を1つ得る抽選（金は出ない）。(3) 炎上で赤を1つ（incidents の flame.redTraits から）。
  // (4) 分かれ道の一部の選択肢（forks の traitAdd・traitRemove）。1人 traitRules.maxPerMember 個まで（超えたら古いものと入れ替え）。
  // 付く人は、持ち味の少ないほう（同じならくじ）。(2) 優勝で青を1つ（winColor の色から、コンビがまだ持っていないもの。T-414）
  const traitGain = {
    jackpotChance: 0.5, // 大当たりで持ち味を得る確率（仮）
    colorWeights: { blue: 70, red: 30 },
    winColor: 'blue', // Q-08 (2)：優勝で青を1つ
  };

  // ネタの能力（企画書5節「ネタの能力の伸びが半分」「ネタの能力がほぼ伸びない」の「ネタの能力」。対応以外の5つ）
  const netaAbilities = ['boke', 'tsukkomi', 'structure', 'acting', 'presence'];

  // 方針ごとの効き（企画書5節の表の「ゲージ」「損」のうち、月の出来事の表の外のもの）
  //   incidentMult：事件の確率の倍率（地下ライブで尖る・先輩と飲み歩く「事件の確率が上がる」。仮）
  //   qualStep：予選の出来を何段上げるか（ネタ作りにこもる「予選の出来 +1段」）
  //   tvWork：テレビの仕事（持ち味「こわもて優しい」が効く）
  //   modelNoneMult：破天荒が優等生の帯のとき、いちばん下の段（空振り）の重みに掛ける倍率（企画書6節「テレビの仕事が来やすい」。仮）
  const policyEffects = {
    theater: {},
    writing: { qualStep: 1 },
    tv: { tvWork: true, modelNoneMult: 0.5 },
    underground: { incidentMult: 1.5 },
    drink: { incidentMult: 1.3 },
  };

  // 月の出来事の表（企画書5節「月の出来事の例」。Q-09：劇場で叩き上げは企画書の表のまま、ほかの4つは同じ形（5段、確率の合計100）で dev-engine が作った。仮）
  // T-416：grow の range（能力の伸びの幅）は、どれも T-415 までの値の1.6倍（四捨五入）にした（I4：優勝の年が遅すぎるのを直す。PO が企画書5節に写す）。
  // ただし先輩と飲み歩くの「大物の席に呼ばれた」のネタの能力 [1, 2] は、企画書5節の「ネタの能力がほぼ伸びない」に合わせてそのまま
  // 段の中身：
  //   grow：[{ pool, count, range }]。pool は 'grows'（方針の「よく伸びる」能力）／'neta'（ネタの能力）／能力の key の配列。
  //         pool から count 個を重ならないように選び、それぞれ range の幅（両端を含む）で伸ばす
  //   popularity・chaos：range の幅で増減。bond：{ who, range }。who は 'theater'（方針の bondJudges から1人）／'random'（12人から1人）／'chosen'（選んだ審査員）
  //   trait：持ち味を得る抽選（traitGain）。jackpot：大当たり（止めずに印を付ける）。boost：接待で出やすくなる段
  const activities = {
    theater: [
      { key: 'none', label: '出番なし', prob: 10 },
      { key: 'usual', label: 'いつもの出番', prob: 45, grow: [{ pool: 'grows', count: 1, range: [5, 8] }] },
      { key: 'good', label: '手応えあり', prob: 28, grow: [{ pool: 'grows', count: 2, range: [6, 10] }] },
      { key: 'face', label: '劇場の顔に', prob: 12, grow: [{ pool: 'grows', count: 3, range: [8, 13] }], bond: { who: 'theater', range: [5, 5] }, boost: true },
      { key: 'legend', label: '伝説の一日', prob: 5, grow: [{ pool: 'grows', count: 3, range: [16, 22] }], trait: true, jackpot: true, boost: true },
    ],
    writing: [
      { key: 'stuck', label: '一行も書けない', prob: 10, popularity: [-2, -1] },
      { key: 'draft', label: '一本書き上げた', prob: 45, grow: [{ pool: 'grows', count: 1, range: [5, 8] }], popularity: [-1, -1] },
      { key: 'good', label: '手応えのある新ネタ', prob: 28, grow: [{ pool: 'grows', count: 2, range: [6, 10] }], chaos: [-2, -1], popularity: [-1, -1] },
      { key: 'gem', label: '会心の新ネタ', prob: 12, grow: [{ pool: 'grows', count: 3, range: [8, 13] }], chaos: [-3, -2], popularity: [-1, -1], boost: true },
      { key: 'legend', label: 'ネタが降りてきた夜', prob: 5, grow: [{ pool: 'grows', count: 3, range: [16, 22] }], chaos: [-3, -2], trait: true, jackpot: true, boost: true },
    ],
    tv: [
      { key: 'none', label: 'オーディション落ち', prob: 15 },
      { key: 'small', label: 'ひな壇の端で一言', prob: 40, grow: [{ pool: 'grows', count: 1, range: [3, 6] }], popularity: [1, 3] },
      { key: 'good', label: '爪あとを残した', prob: 28, grow: [{ pool: 'grows', count: 1, range: [5, 8] }, { pool: 'neta', count: 1, range: [2, 3] }], popularity: [3, 5], chaos: [-2, -1] },
      { key: 'costar', label: '審査員と共演', prob: 12, grow: [{ pool: 'grows', count: 1, range: [6, 10] }], popularity: [4, 6], bond: { who: 'random', range: [4, 8] }, chaos: [-2, -1], boost: true },
      { key: 'legend', label: '番組の伝説回', prob: 5, grow: [{ pool: 'grows', count: 1, range: [13, 19] }, { pool: 'neta', count: 2, range: [3, 6] }], popularity: [10, 14], bond: { who: 'random', range: [4, 8] }, trait: true, jackpot: true, boost: true },
    ],
    underground: [
      { key: 'empty', label: '客が3人', prob: 12, chaos: [1, 2] },
      { key: 'usual', label: 'いつもの地下', prob: 40, grow: [{ pool: 'grows', count: 1, range: [6, 10] }], chaos: [2, 3] },
      { key: 'hot', label: '客席が沸いた', prob: 28, grow: [{ pool: 'grows', count: 2, range: [8, 11] }], chaos: [3, 4], popularity: [1, 1] },
      { key: 'wild', label: '噂になった夜', prob: 15, grow: [{ pool: 'grows', count: 3, range: [10, 14] }], chaos: [4, 6], popularity: [1, 2], boost: true },
      { key: 'legend', label: '伝説の地下ライブ', prob: 5, grow: [{ pool: 'grows', count: 3, range: [19, 26] }], chaos: [6, 8], popularity: [2, 3], trait: true, jackpot: true, boost: true },
    ],
    // 先輩と飲み歩く（D-020 (3)）：能力は飲んだ審査員の好きな能力（pool 'liked'。好みが明かされていなくても、その人の好きな能力）。
    // 破天荒は飲んだ審査員の向き（judges の stance）で変わる：chaos は向きごとの幅（wild 型破り：上がる／dignity 品格：下がる／neutral ふつう：0）。
    // 能力の伸びは「ほぼ伸びない」の小ささ（I1：伸びる先が好きな能力になって優勝率が上がりすぎるのを抑えた。D-020 (6)）
    drink: [
      { key: 'alone', label: '誰もつかまらない', prob: 12, chaos: { wild: [1, 1], dignity: [0, 0], neutral: [0, 0] } },
      { key: 'usual', label: '先輩の話を聞く夜', prob: 40, grow: [{ pool: 'liked', count: 1, range: [1, 1] }], bond: { who: 'chosen', range: [2, 4] }, chaos: { wild: [1, 2], dignity: [-1, 0], neutral: [0, 0] } },
      { key: 'deep', label: '朝まで語り合った', prob: 28, grow: [{ pool: 'liked', count: 1, range: [1, 2] }], bond: { who: 'chosen', range: [8, 12] }, chaos: { wild: [2, 3], dignity: [-1, -1], neutral: [0, 0] } },
      { key: 'big', label: '大物の席に呼ばれた', prob: 15, grow: [{ pool: 'liked', count: 1, range: [1, 2] }, { pool: 'neta', count: 1, range: [1, 2] }], bond: { who: 'chosen', range: [8, 12] }, popularity: [1, 2], chaos: { wild: [2, 3], dignity: [-1, -1], neutral: [0, 0] }, boost: true },
      { key: 'legend', label: '運命の一夜', prob: 5, grow: [{ pool: 'liked', count: 1, range: [3, 5] }], bond: { who: 'chosen', range: [12, 15] }, popularity: [2, 4], chaos: { wild: [3, 4], dignity: [-2, -1], neutral: [0, 0] }, trait: true, jackpot: true, boost: true },
    ],
    // テレビの仕事（D-020 (2)：売れっ子の年（優勝の次の年）は、どの方針でも活動の月の一部がこの表に置き換わる（busy.tvChance）。
    // 人気・所持金が増え、ネタの能力はほとんど伸びない。0.2 の「王者の仕事」の表をそのまま使う。key は champion のまま）
    champion: [
      { key: 'quiet', label: '取材が1本', prob: 15, popularity: [1, 2] },
      { key: 'show', label: '特番に呼ばれた', prob: 40, grow: [{ pool: ['adlib'], count: 1, range: [2, 5] }], popularity: [3, 5] },
      { key: 'costar', label: '審査員と共演', prob: 28, popularity: [3, 5], bond: { who: 'random', range: [4, 8] } },
      { key: 'crown', label: '冠の企画が決まった', prob: 12, grow: [{ pool: ['adlib'], count: 1, range: [5, 8] }], popularity: [6, 9], bond: { who: 'random', range: [4, 8] }, boost: true },
      { key: 'legend', label: '王者の伝説回', prob: 5, grow: [{ pool: ['adlib'], count: 1, range: [8, 13] }, { pool: 'neta', count: 1, range: [3, 5] }], popularity: [10, 14], trait: true, jackpot: true, boost: true },
    ],
    // 大会に出ない秋（Q-06：活動自粛で出られない年の8〜12月のうち、休みでない月）
    offseason: [
      { key: 'quiet', label: '静かな月', prob: 20, chaos: [-2, -1] },
      { key: 'practice', label: '来年に向けて稽古', prob: 45, grow: [{ pool: 'grows', count: 1, range: [3, 6] }] },
      { key: 'newneta', label: '来年のネタができた', prob: 22, grow: [{ pool: 'grows', count: 2, range: [5, 8] }] },
      { key: 'comeback', label: '復帰の舞台で受けた', prob: 10, grow: [{ pool: 'grows', count: 1, range: [5, 8] }], popularity: [2, 4], boost: true },
      { key: 'legend', label: '伝説の復帰ライブ', prob: 3, grow: [{ pool: 'grows', count: 3, range: [10, 14] }], popularity: [3, 5], trait: true, jackpot: true, boost: true },
    ],
  };
  const championPolicyEffects = { tvWork: true }; // テレビの仕事（売れっ子の年の置き換わり）は、持ち味「こわもて優しい」が効く

  // 売れっ子の年（D-020 (2)。優勝の次の年）。方針の disabled は選べない（yearPlan.policies[].disabled・disabledReason）。
  // どの方針でも、活動の月のはじめに tvChance で、その月の出来事がテレビの仕事（activities.champion）に置き換わる
  const busy = {
    tvChance: 0.5,
    disabled: ['writing', 'underground'],
  };

  // 所持金（万円。D-020 (5)）。乱数を引かない（月の出来事の段・方針・大会の結果で決まる）。
  //   年表の行が出る月ごとに：その月の収入（income[表][段の key]。ない段は0。ネタ作りにこもるは収入なし。飲み歩くは飲み代でマイナス）− 生活費 living。
  //   予選の月は qualifier、休みの月は収入なし。分かれ道・事件の行は増減しない。
  //   月のはじめ（活動の月）に所持金が broke.below 未満なら「バイト漬け」：その月の能力の伸び ×broke.growMult、バイト代 +broke.income。
  //   年末に、その年の到達で賞金 prize[到達]（ないものは0）
  const money = {
    start: 10,
    living: 2,
    income: {
      theater: { none: 2, usual: 4, good: 5, face: 7, legend: 12 },
      writing: {},
      tv: { none: 0, small: 4, good: 6, costar: 8, legend: 20 },
      underground: { empty: 1, usual: 3, hot: 4, wild: 5, legend: 8 },
      drink: { alone: 0, usual: -4, deep: -6, big: -3, legend: -5 },
      champion: { quiet: 6, show: 12, costar: 12, crown: 20, legend: 40 },
      offseason: { quiet: 1, practice: 2, newneta: 2, comeback: 4, legend: 6 },
    },
    qualifier: 0,
    prize: { sf: 10, revival: 10, final: 50, third: 100, runnerUp: 200, won: 1000 },
    broke: { below: 0, growMult: 0.7, income: 4 },
  };

  // 飲み歩くの相手の見え方（D-020 (3)。yearPlan.drinkJudges[].kind）。審査員の向き（stance）→ kind
  const drinkKinds = { wild: 'wild', dignity: 'proper', neutral: 'normal' };

  // 分かれ道（企画書5節「分かれ道」。年に0〜2回、平均で年1回の目安）。Q-09：企画書の5つ＋ dev-engine が足したもの。
  // 活動の月（休みと予選の月を除く）のはじめに monthlyChance で出る（その年 maxPerYear 回まで）。出たら、その月は分かれ道の行になる。
  // どれが出るかは weight × policyWeight[今年の方針]（× championWeight：王者の年）。requiresTrait はその持ち味があるときだけ、
  // lacksTrait はその持ち味がないときだけ、needsStyles は今と違う芸風を選べるときだけ出る。
  // judge：'random'（12人から1人）／'chosenOrRandom'（先輩と飲み歩くの年は選んだ審査員、ほかは12人から1人）。
  // text は文の部品（{ judge: true } のところに審査員の名前が入る。docs/api.md 7.3節）。
  // options の最後が、ふつうに進む主ボタン（いちばん安全な選択肢）。effects の type：
  //   popularity・chaos（value）、ability（key, value）、bond（value。その分かれ道の審査員との縁）、style（芸風が変わる抽選。Q-10）、
  //   traitAdd・traitRemove（key。Q-08 (4)）
  const forks = {
    monthlyChance: 0.15,
    maxPerYear: 2,
    list: [
      {
        key: 'live_edge',
        weight: 10,
        policyWeight: { tv: 3 },
        championWeight: 3,
        text: ['生放送で、ぎりぎりの発言を振られた'],
        options: [
          { label: '攻める', effects: [{ type: 'popularity', value: 8 }, { type: 'chaos', value: 12 }] },
          { label: 'かわす', effects: [{ type: 'ability', key: 'adlib', value: 3 }] },
        ],
      },
      {
        key: 'all_night',
        weight: 10,
        policyWeight: { drink: 3 },
        judge: 'chosenOrRandom',
        text: ['審査員の', { judge: true }, 'に、朝まで飲みに誘われた'],
        options: [
          { label: '行く', effects: [{ type: 'bond', value: 15 }, { type: 'chaos', value: 6 }] },
          { label: '断る', effects: [{ type: 'ability', key: 'structure', value: 3 }] },
        ],
      },
      {
        key: 'reply_post',
        weight: 10,
        policyWeight: { underground: 2 },
        text: ['深夜に、言い返したい書き込みを見つけた'],
        options: [
          { label: '言い返す', effects: [{ type: 'popularity', value: 4 }, { type: 'chaos', value: 15 }] },
          { label: '寝る', effects: [] },
        ],
      },
      {
        key: 'cm_offer',
        weight: 6,
        policyWeight: { tv: 2 },
        championWeight: 2,
        text: ['企業のCMの話が来た。ただしネタの毒を抜く条件'],
        options: [
          { label: '受ける', effects: [{ type: 'popularity', value: 10 }, { type: 'chaos', value: -15 }, { type: 'ability', key: 'boke', value: -3 }] },
          { label: '断る', effects: [{ type: 'chaos', value: 3 }] },
        ],
      },
      {
        key: 'change_dir',
        weight: 5,
        policyWeight: { writing: 2 },
        needsStyles: true,
        text: ['相方が「ネタの方向を変えたい」と言い出した'],
        options: [
          { label: '乗る', effects: [{ type: 'style' }] },
          { label: '今のまま', effects: [{ type: 'ability', key: 'structure', value: 4 }] },
        ],
      },
      {
        key: 'critique',
        weight: 8,
        policyWeight: { theater: 2 },
        judge: 'random',
        text: ['楽屋で', { judge: true }, 'に、ネタのダメ出しをされた'],
        options: [
          { label: '食い下がる', effects: [{ type: 'ability', key: 'presence', value: 3 }, { type: 'chaos', value: 6 }, { type: 'bond', value: -5 }] },
          { label: '聞き流す', effects: [] },
          { label: '素直に直す', effects: [{ type: 'ability', key: 'structure', value: 4 }, { type: 'bond', value: 5 }] },
        ],
      },
      {
        key: 'first_slot',
        weight: 6,
        lacksTrait: 'leadoff',
        text: ['大きなライブで、一番手の出番を頼まれた'],
        options: [
          { label: '受ける', effects: [{ type: 'ability', key: 'presence', value: 3 }, { type: 'traitAdd', key: 'leadoff' }] },
          { label: '断る', effects: [] },
        ],
      },
      {
        key: 'stop_posting',
        weight: 12,
        requiresTrait: 'night_post',
        text: ['相方に「夜中の投稿は、もうやめよう」と言われた'],
        options: [
          { label: '続ける', effects: [{ type: 'popularity', value: 3 }, { type: 'chaos', value: 4 }] },
          { label: 'やめる', effects: [{ type: 'traitRemove', key: 'night_post' }, { type: 'popularity', value: -2 }] },
        ],
      },
    ],
  };

  // 事件（企画書6節「事件の重さは3段階」）。毎月、活動のあとに rules.incidentRate の確率で起き、重さを帯ごとの重みで選ぶ。
  // 破天荒が高いほど重い事件が出やすい。引退は破天荒が gauges.chaos.retireFrom（80）以上のときだけ（それより下の帯は重み0）。
  // 危険水域は破天荒80で weights.danger、100で weights.dangerAtMax（その間は直線。仮・T-412）
  // 中身はぼかす（企画書13節：「生放送の発言」「書き込み」「週刊誌の報道」まで）
  const incidents = {
    severities: [
      { key: 'small', label: '小さなボヤ', popularity: -5, chaos: -10 },
      { key: 'flame', label: '炎上・活動自粛', chaos: -30, bondAll: -10, restMonths: 3, redTraits: ['tinder', 'night_post', 'divisive'] },
      { key: 'retire', label: '引退' },
    ],
    weights: {
      model: { small: 85, flame: 15, retire: 0 },
      fine: { small: 80, flame: 20, retire: 0 },
      risky: { small: 65, flame: 35, retire: 0 },
      danger: { small: 45, flame: 35, retire: 20 },
      dangerAtMax: { small: 25, flame: 35, retire: 40 },
    },
    texts: {
      small: ['生放送の発言が、少しだけ話題になった', '書き込みが、小さく燃えた', '週刊誌に、小さく載った'],
      flame: ['生放送の発言が大きく燃えた', '書き込みが燃え広がった', '週刊誌の報道で炎上した'],
      retire: ['週刊誌の報道が決定打になり、2人は引退を決めた', '生放送の発言が止めとなり、2人は引退を決めた'],
    },
  };

  // =========================================================================
  // 大会の舞台（企画書8節。T-413）。準々決勝・準決勝・敗者復活戦。決勝・最終決戦は T-414
  // 「予選」＝ボーダーのあるラウンド（1〜3回戦と準々決勝）。予選だけの効き（見た目「強烈」の下の役、持ち味「影絵で分かる」の
  // 「すべった」、通好みの地力 +3）と、ネタ作りにこもるの「予選の出来 +1段」は準々決勝まで効き、12月（準決勝・敗者復活戦）には効かない。
  // 12月の効き（持ち味「息切れ」）は準決勝・敗者復活戦で効く（T-413 で決めた）
  // =========================================================================
  const stages = {
    qf: { key: 'qf', label: '準々決勝', month: 11, border: 58 }, // 企画書8節：点数 ≥ ボーダー（58。仮）
    // 準決勝：約30組が予選と同じ式（地力＋出来）で披露し、上位9組が決勝（Q-01）。準々決勝の通過が size を超えたら準々決勝の点の上位 size 組、
    // 足りなければ名前のない組で埋める。同じ点の並びは：準決勝の点 → 準々決勝の点 → 自分 → ライバルの並び順
    sf: { key: 'sf', label: '準決勝', month: 12, size: 30, finalists: 9 },
    // 敗者復活戦：準決勝の from〜to 位が披露し、「予選の式の点＋投票（人気×popularityCoef。持ち味で倍率と足し）」の最上位1組（Q-01）。
    // 同じ点なら準決勝の順位が上の組
    revival: { key: 'revival', label: '敗者復活戦', month: 12, from: 10, to: 20, popularityCoef: 0.15 }, // 係数は T-416 で 0.3 から 0.15 に（D-009 (1)）
    // 名前のない組（準決勝が size に足りないとき）の準決勝の点（一様。両端を含む。仮・T-413）。敗者復活戦の点も同じ値（人気0）
    fillerScore: [44, 56],
    // 決勝・最終決戦（T-414。ラウンドの名前と月。年末に見せるラウンドの結果と、自分の舞台の出来の流れで使う）
    final: { key: 'final', label: '決勝', month: 12 },
    vote: { key: 'vote', label: '最終決戦', month: 12 },
  };

  // =========================================================================
  // 決勝の点（企画書8節「決勝の点（審査員1人ずつ）」。T-414）。自分もライバルも名前のない組も同じ式（rules.finalScore）：
  //   点 = base
  //      + (その審査員の目での地力 − power.center) × power.coef    … 好きな能力の重み judgePrefs.likeAbilityWeight 倍
  //      + 出来 × performCoef                                        … 出来のリールの役の delta
  //      + 芸風の相性（好きな芸風 style.like、苦手な芸風 style.dislike）
  //      + 縁（その組の縁 0〜100 を 0〜bondMax に）
  //      + 破天荒の相性（品格：破天荒 chaosFit.from 以上で −min〜−max、型破り：+min〜+max）
  //        … 芸風の相性・縁・破天荒の相性は、合わせて1人あたり affinityMax まで（企画書8節「縁と相性は、合わせても最大 +5 前後」）
  //      + 持ち味（一閃ツッコミ +1、顔が良すぎる −1）・見た目（華あり −0.5）
  //      + 出番（slot.penalties の出番だけ。×（1 − 対応 / slot.adlibDiv）。slot.freeTraits の持ち味で0）
  //      + 揺れ（−wobble.range〜+wobble.range。採点の傾向で shift だけずらし、spreadMult 倍に広げる。賛否両論は2倍）
  //   → 四捨五入して clamp.min〜clamp.max に収める（企画書8節：70〜99）
  // 基準・係数・相性の数は企画書8節のまま。出番の対応の効き、揺れの傾向ごとの形、上限の切り方、名前のない組の形は仮・T-414
  // =========================================================================
  const final = {
    base: 85,
    power: { center: 85, coef: 0.2 }, // 中心は企画書8節の 60 から T-416 で 85 に（D-010 (1)：上限99に張り付くのを直す）。係数は T-416 で 0.3 から 0.2 に（D-014 (3)。幅 0.15〜0.2）
    performCoef: 0.12, // 企画書8節の 0.5 から T-416 で 0.12 に（D-010 (1)。出来のリールの delta を1.5倍にしたので、効きは 0.1 の値で 0.18 ぶん）
    style: { like: 3, dislike: -3 },
    bondMax: 15, // T-416 で 2 から 15 に（D-014 (3)：縁が効くように。幅 12〜15）
    chaosFit: { from: 60, min: 1, max: 3, stances: { dignity: -1, neutral: 0, wild: 1 } },
    affinityMax: 7, // T-416 で 5 から 7 に（D-014 (3)。幅 6〜7）
    slot: { penalties: [-3], adlibDiv: 150, freeTraits: ['leadoff', 'read_room'] },
    wobble: { range: 2, shift: { lenient: 1, harsh: -1 }, spreadMult: { wide: 2 } },
    clamp: { min: 70, max: 99 },
    nicknameSame: 2, // 決勝の10組で同じ二つ名を付けるのは、この組数まで。超えた組は nicknamePriority の次に当てはまるもの（D-016 の追加 (b)）
    // 名前のない組（準決勝が30組に足りないときに埋めた組）が決勝に残ったときの形（仮・T-414）：能力はどれも ability、芸風なし、破天荒 chaos、
    // 持ち味・縁なし。出来のリールはライバルと同じ（通常のモード）
    filler: { ability: 50, chaos: 40 },
    top: 3, // 暫定の上位3組が最終決戦（企画書8節）
    // 決勝の合計点が同じなら、準決勝の順位が上の組を上にする（敗者復活の組は準決勝の10〜20位なので、上位9組より下）
    tieBreak: 'sfRank',
    // 前評判の印（企画書9節：◎ 本命、○ 対抗、▲ 穴、無印）。地力と今年の審査員との相性から、出来・揺れ・出番を除いた決勝の点の合計
    // （乱数を引かない目安）の上から count 組ずつ。敗者復活の組（当日に発表）は印を付けない（仮・T-414）
    marks: [
      { key: 'favorite', mark: '◎', label: '本命', count: 1 },
      { key: 'rival', mark: '○', label: '対抗', count: 2 },
      { key: 'dark', mark: '▲', label: '穴', count: 2 },
    ],
  };

  // ネタ2本（企画書8節「決勝」・Q-03）。能力は同じで、出来のリールの形だけが違う。top・bottom は上の役・下の役（すべったを含む）の重みに掛ける倍率（仮・T-414）。
  // 自分は lineup で1本目を選び、もう1本は最終決戦用。ライバル（と名前のない組）も2本持ち、
  // 破天荒 × rivalGambleFirst の確率で「勝負」を1本目に出す（Q-03「破天荒が高いほど勝負を先に出す」。仮・T-414）
  const neta = [
    { key: 'steady', label: '鉄板', note: '安定する。大ウケも、すべるのも少ない', top: 0.6, bottom: 0.6 },
    { key: 'gamble', label: '勝負', note: '上振れが大きい。爆笑も、すべるのも多い', top: 1.6, bottom: 1.6 },
  ];
  const rivalGambleFirst = 0.01;

  // 最終決戦（企画書8節）。上位3組がもう1本ずつ披露（相手も出来のリール）。出番は決勝の順位の下から（3位 → 2位 → 1位）。
  // 審査員7人が1票ずつ：その審査員の目での点（決勝と同じ式。出番の不利はない）がいちばん高い組。
  // 1人の審査員の中で点が並んだら、決勝の合計点が高い組、それも同じなら決勝の順位が上の組に入れる。
  // 票が並んだら（7票なので 3・3・1 のとき）tieBreak の順に比べる：決勝の合計点が高い組 → 決勝の順位が上の組
  const vote = {
    tieBreak: ['finalTotal', 'finalRank'],
  };

  // =========================================================================
  // ライバル（企画書9節。Q-04。T-413）。数値はすべて仮・T-413（T-416 で測って動かす）
  // 毎年：はじめ（policy）に組ごとの流れで事件・縁・大会（1〜3回戦・準々決勝・準決勝・敗者復活戦の出来）を引き（D-009 (4)）、
  //       年末に卒業・優勝・引退の組を外し、縁を −5、伸びしろに応じて1年分伸び、減った分を新しく結成して count 組に戻す
  // =========================================================================
  const rivals = {
    count: 40, // 約40組（企画書9節）
    minNew: 2, // 毎年の新結成の最低数（Q-04：減った分を足して約40組に戻す。最低2組）
    startYears: 9, // はじめは結成1〜9年目（企画書9節）。並び順に1年目から9年目をくり返して割り当てる（同期は1年目）
    graduateAt: 10, // 結成10年目の大会が終わったら卒業（企画書9節）
    // 芸風の出やすさ（ライバルは解放と関係なく6つから）
    styleWeights: { shabekuri: 24, konto: 22, system: 18, venom: 13, double: 10, kaien: 13 },
    // 伸びしろ（企画書9節「S〜C」）。weight：出やすさ、ability：1年に能力ごとに伸びる幅、popularity：1年の人気の伸び
    growths: [
      // ability は T-416 で動かした（T-413 の仮：S [8, 11]・A [7, 9]・B [6, 8]・C [4, 7]）
      { key: 'S', label: 'S', weight: 10, ability: [9, 12], popularity: [3, 9] },
      { key: 'A', label: 'A', weight: 25, ability: [8, 10], popularity: [2, 8] },
      { key: 'B', label: 'B', weight: 45, ability: [7, 9], popularity: [1, 7] },
      { key: 'C', label: 'C', weight: 20, ability: [6, 8], popularity: [0, 6] },
    ],
    rivalGrowths: ['S', 'A'], // 同期の伸びしろ（企画書9節「伸びしろ A 以上」）。この中から growths の weight で引く
    heavyBonus: [0, 2], // 芸風の重みの大きい能力に、毎年さらに足す幅
    jitter: [-6, 6], // はじめの能力の揺れ（芸風の形に足す。能力ごと）
    startBonus: [4, 10], // はじめの能力の上乗せ（能力ごと。結成1年目の地力が自分と同じくらいになる幅）
    chaos: { extra: [-10, 30], yearly: [-3, 10] }, // はじめの破天荒（芸風の幅に足す）と、1年ごとの増減（T-416 で [-6, 8] から [-3, 10] に）
    popularity: { start: [0, 8], breakChance: 0.12, breakRange: [8, 16] }, // はじめの人気、1年に一度の「売れる」の確率と伸び
    traitCountWeights: [50, 35, 15], // 持ち味の数（2人ぶんで0〜2個）の出やすさ。色は結成ガチャの traitColorWeights
    // 縁（Q-04：毎年、人気に比例した量を1〜2人の審査員に足し、年末に −5）。量＝max(min, 人気×perPopularity) を四捨五入
    bonds: { countWeights: [{ n: 1, weight: 60 }, { n: 2, weight: 40 }], perPopularity: 0.1, min: 1 }, // perPopularity は T-416 で 0.25 から 0.1 に（D-014 (3)。幅 0.08〜0.12）
    initBondYears: 3, // はじめの組の縁：結成からの年数ぶん（この年数まで）まとめて足す
    incidentMonths: 12, // 事件：毎月の確率（rules.incidentRate。通常のモード）を1年分にして、1年に1回抽選する
    incidentCauses: ['生放送の発言', '書き込み', '週刊誌の報道'], // ニュースの文（企画書13節：中身はぼかす）
    // 新しく結成した組の id：'r' ＋（結成の年 × idBlock ＋ 何組目（1から））。はじめの組は 'r1'〜'r40'。
    // 結成の年と何組目で決まるので、ほかの組が残る・外れるで id がずれない（D-009 (4)。T-414）
    idBlock: 1000,
  };

  // 二つ名（企画書9節の表。並びは企画書の表のまま）。cond の中身は contest.js が読む。
  // 当てはまるものが2つ以上なら、nicknamePriority の順で最初の1つ（D-009 (2)。T-414）
  const nicknames = [
    { key: 'runner_up', label: '前年の準優勝', cond: 'runnerUpLastYear' }, // 去年の最終決戦で2位（T-414）
    { key: 'regular', label: '決勝の常連', cond: 'finals', min: 3 }, // 決勝に3回以上
    { key: 'first_final', label: '初の決勝', cond: 'firstFinal' }, // 今年が初めての決勝
    { key: 'last_year', label: '最後の年', cond: 'lastYear' }, // 結成10年目
    { key: 'sync', label: '同期の宿敵', cond: 'sync' }, // 自分と同じ年に結成
    { key: 'tv_star', label: 'テレビの人気者', cond: 'popularity', min: 80 }, // 人気が80以上
    { key: 'monster', label: '地下の怪物', cond: 'underground', chaosMin: 70, popularityBelow: 40 }, // 破天荒が70以上で、人気が40未満
    // 構成とツッコミが A 以上で、しかもその2つがその組のいちばん得意な2つ（ほかの4つより低くない）。
    // A 以上だけだと、年数を重ねた組のほとんどに付いてしまう（準決勝の顔ぶれの28%）ので絞った（D-009 (2)。T-414）
    { key: 'craftsman', label: '劇場の職人', cond: 'abilities', keys: ['structure', 'tsukkomi'], min: 70, top: true },
    { key: 'revival', label: '敗者復活から', cond: 'revival' }, // 敗者復活戦で上がってきた（今年）
  ];
  // 二つ名の優先の順（D-009 (2)。T-414）。決勝の顔ぶれには「決勝」の列（初／◯回目）があるので、
  // 回数で決まる「決勝の常連」「初の決勝」はいちばん後ろにし、組の性格が分かるものを先にする（企画書9節の画面の例と同じ付き方）
  const nicknamePriority = ['runner_up', 'revival', 'last_year', 'sync', 'tv_star', 'monster', 'craftsman', 'regular', 'first_final'];

  // 決勝に出た年の到達（history の reach。決勝で4〜10位・最終決戦で3位・準優勝・優勝。T-414）。自分の決勝の回数を数えるのに使う
  const finalReaches = ['final', 'third', 'runnerUp', 'won'];

  // 年末のニュース（企画書9節「年末のニュース」。3〜5行）。上から順に、当てはまるものを max 行まで並べる。
  // 新結成の行（10年目のほかはいつもある）と、決勝に出たほかの組の行（finalist）で、3行に届かせる。
// winner は優勝した組（自分が優勝した年は自分の行。T-414）
  const news = {
    min: 3,
    max: 5,
    order: ['winner', 'sync', 'flame', 'retire', 'graduate', 'revival', 'firstFinal', 'formed', 'finalist'],
    graduateNames: 2, // 卒業の行に名前を出す組の数（ほかは「ほか◯組」）
  };

  // =========================================================================
  // エンディング（企画書10節「エンディングの決め方」。Q-15・D-U5。T-415）。決め方：
  //   1. 終わったときの状態（終わり方・能力・ゲージ・実績）で、cond に当てはまるものだけを候補にする
  //   2. 候補ごとに 重み ＝ base × 倍率の積（boosts。実績の倍率・能力の倍率）
  //   3. 流れ 'ending' で重みに応じて1つ抽選（確定演出はない。同じ状態でも、シードが違えば別のものになりうる）
  // 企画書10節の表の15種（並びは表のまま）＋ T-415 で足した5種（added: true。PO が企画書に写す）。
  // cond の項目（全部を満たすと候補）：
  //   reasons：終わり方（full 10年の満了／disband 解散／retire 事件で引退）のどれか。won：優勝した。notWon：優勝していない
  //   finalsMin：決勝に出た年の数。popularityMin・chaosMin：終わったときの人気・破天荒。ability：{ key, min } その能力が min 以上
  //   anyAbility：{ keys, min } どれか1つが min 以上。policyYears：{ key, min } その方針を選んだ年の数。deepMin：準決勝以上（準決勝・敗者復活戦・決勝）に進んだ年の数
  // boosts（倍率。1 ＋ coef × x、または条件に当てはまれば mult 倍）。x はどれも 0〜1：
  //   ability（能力/100）、popularity（人気/100）、popularityLow（1 − 人気/100）、chaos（破天荒/100）、
  //   winEarly（優勝した年が早いほど。(years − 優勝の年 + 1) / years。優勝していなければ0）、finals（決勝の年の数 / endingRules.finalsCap。1で頭打ち）、
  //   deep（準決勝以上の年の数 / endingRules.deepCap）、bond（その審査員との縁/100）、bondSum（12人の縁の合計 / endingRules.bondSumCap）、
  //   policyYears（その方針の年の数 / years）、modest（実績が少ないほど。1 − 最高の到達の段 / 段の数）、
  //   won・look・trait・style（当てはまれば mult 倍）、
  //   wins（優勝の回数。(回数 − 1) / endingRules.winsCap）、money（所持金 / endingRules.moneyCap）、moneyLow（−所持金 / endingRules.moneyLowCap）（D-020）
  // lines はその後の人生の文（3〜4行。{name} コンビ名、{years} 終わった年、{winYear} 優勝の年、{finals} 決勝の回数を差し込む）。
  // hint は図鑑の「？」のときに出す、候補になる条件の短い文。重みと base は仮・T-415（T-416 の I12 で測って動かす）。
  // 文に実在の番組名・サービス名・事務所名・大会名を入れない（企画書13節）
  // =========================================================================
  const endingRules = {
    finalsCap: 5,
    deepCap: 5,
    winsCap: 4, // wins の x ＝ (優勝の回数 − 1) / winsCap（1回なら0。D-020 (1)）
    moneyCap: 1500, // money の x ＝ 所持金 / moneyCap（マイナスは0。D-020 (5)）
    moneyLowCap: 50, // moneyLow の x ＝ −所持金 / moneyLowCap（プラスは0。D-020 (5)）
    bondSumCap: 300,
    // 最高の到達の段（modest と結果の「最高の到達」）。下から順。ここにない到達（自粛・王者の年・引退）は段に数えない
    reachOrder: ['r1', 'r2', 'r3', 'qf', 'sf', 'revival', 'final', 'third', 'runnerUp', 'won'],
    deepReaches: ['sf', 'revival', 'final', 'third', 'runnerUp', 'won'], // 準決勝以上に進んだ年（deepMin・deep）
    cleanCounts: ['flame', 'retire'], // 「事件なし」（怪演の解放・品行方正の十年）で数える事件の重さ。小さなボヤは数えない（D-011 (2)。T-416）
  };
  const NOT_RETIRE = ['full', 'disband'];
  const endings = [
    {
      key: 'hall_of_fame',
      title: '漫才の殿堂入り',
      base: 14,
      cond: { won: true, reasons: NOT_RETIRE },
      boosts: [{ by: 'winEarly', coef: 2 }, { by: 'finals', coef: 1 }, { by: 'wins', coef: 2 }], // wins：優勝の回数（D-020 (1)）
      hint: '優勝して、10年を終えるか解散する',
      lines: ['{winYear}年目の笑い納め杯で、{name}は頂点に立った。', 'そのあとも劇場に立ち続け、若手が「目標の人」に挙げるコンビになった。', '漫才の歴史を語るとき、{name}の名前は必ず出てくる。'],
    },
    {
      key: 'mc',
      title: '冠番組の司会者',
      base: 6,
      cond: { popularityMin: 60, reasons: NOT_RETIRE },
      boosts: [{ by: 'ability', key: 'adlib', coef: 2 }, { by: 'popularity', coef: 2 }, { by: 'won', mult: 1.5 }, { by: 'money', coef: 0.5 }], // money：所持金（D-020 (5)）
      hint: '人気60以上で終える',
      lines: ['人気に火がついた{name}に、二人の名前が付いた番組が始まった。', 'ゲストの話を拾って笑いに変える腕は、{years}年の舞台で磨いたものだ。', '深夜から始まった番組は、いつのまにか看板番組になった。'],
    },
    {
      key: 'supporting',
      title: 'ひな壇の名脇役',
      base: 6,
      cond: { popularityMin: 40, reasons: NOT_RETIRE },
      boosts: [{ by: 'ability', key: 'adlib', coef: 2 }, { by: 'finals', coef: 1 }],
      hint: '人気40以上で終える',
      lines: ['大勢が並ぶバラエティの後ろの列で、{name}はいつも一言で場をさらう。', '主役にはならなかったが、どの番組からも声がかかる。', '「困ったら{name}を呼べ」が、作り手たちの合言葉になった。'],
    },
    {
      key: 'theater_star',
      title: '劇場の看板',
      base: 8,
      cond: { policyYears: { key: 'theater', min: 3 }, reasons: NOT_RETIRE },
      boosts: [{ by: 'ability', key: 'structure', coef: 1 }, { by: 'ability', key: 'tsukkomi', coef: 1 }, { by: 'bond', judge: 'tomoshibi', coef: 2 }],
      hint: '「劇場で叩き上げ」を3年以上選んで終える',
      lines: ['{name}は、叩き上げた劇場の看板になった。', '毎晩の出番はいつも満員で、遠くから見に来る客も多い。', '劇場の支配人は「あの二人がいる限り、ここは大丈夫」と笑う。'],
    },
    {
      key: 'actor',
      title: '俳優に転身',
      base: 5,
      cond: { ability: { key: 'acting', min: 60 } },
      boosts: [{ by: 'ability', key: 'acting', coef: 2 }, { by: 'look', key: 'flashy', mult: 1.5 }],
      hint: '演技 B以上で終える',
      lines: ['ネタの中で見せた芝居が、映画の監督の目に留まった。', '{name}の二人は、いまやドラマの脇を固める俳優だ。', 'たまに舞台で漫才をやると、昔からのファンが泣いて喜ぶ。'],
    },
    {
      key: 'writer',
      title: '売れっ子の放送作家',
      base: 5,
      cond: { ability: { key: 'structure', min: 60 } },
      boosts: [{ by: 'ability', key: 'structure', coef: 2 }, { by: 'ability', key: 'boke', coef: 1 }, { by: 'bond', judge: 'fudesaka', coef: 2 }],
      hint: '構成 B以上で終える',
      lines: ['ネタの設計図を描く力は、舞台の外でも求められた。', '{name}の二人は、いくつもの番組の台本を書く放送作家になった。', '終わりの字幕に名前が流れるたび、劇場の仲間が拍手を送る。'],
    },
    {
      key: 'solo',
      title: 'ピン芸人で再起',
      base: 8,
      cond: { reasons: ['disband'] },
      boosts: [{ by: 'ability', key: 'boke', coef: 1.5 }, { by: 'ability', key: 'presence', coef: 1.5 }],
      hint: '解散する',
      lines: ['{name}を解散したあと、一人はピン芸人として舞台に戻った。', '一人で取る笑いも、一人で浴びるすべりも、全部自分のものだ。', '数年後、一人芸の大会の決勝で、その名前がまた呼ばれた。'],
    },
    {
      key: 'judge_side',
      title: '審査員の側へ',
      base: 10,
      cond: { finalsMin: 3, reasons: ['full'] },
      boosts: [{ by: 'bondSum', coef: 2 }, { by: 'won', mult: 2 }],
      hint: '決勝に3回以上出て、10年を終える',
      lines: ['決勝の常連だった{name}に、ある年、審査員の席の声がかかった。', '自分たちが立った舞台を、今度は向こう側から見る。', '若手の一本に付ける一点の重さを、誰よりも知っている。'],
    },
    {
      key: 'underground',
      title: '地下の伝説',
      base: 6,
      cond: { chaosMin: 70 },
      boosts: [{ by: 'chaos', coef: 2 }, { by: 'policyYears', key: 'underground', coef: 3 }],
      hint: '破天荒70以上で終える',
      lines: ['{name}は、最後まで尖ることをやめなかった。', '小さなライブハウスの客は、今も「あの夜の{name}」の話をする。', 'テレビには映らないが、芸人たちのあいだでは伝説だ。'],
    },
    {
      key: 'net_hit',
      title: 'ネットで大当たり',
      base: 4,
      cond: { chaosMin: 50 },
      boosts: [{ by: 'popularity', coef: 2 }, { by: 'trait', key: 'night_post', mult: 2 }],
      hint: '破天荒50以上で終える',
      lines: ['夜中に上げた短い動画が、ひと晩で何百万回も見られた。', '{name}の名前は、劇場を知らない若い人にまで届いた。', '「まだ漫才もやってます」が、今の二人の決まり文句だ。'],
    },
    {
      key: 'hometown',
      title: '故郷で営業の人気者',
      base: 5,
      cond: { reasons: ['full', 'disband'] },
      boosts: [{ by: 'popularityLow', coef: 1.5 }, { by: 'look', key: 'striking', mult: 1.5 }],
      hint: '10年を終えるか、解散する',
      lines: ['{name}は、二人が育った町に帰った。', 'お祭りと商店街の催しには、必ず二人が呼ばれる。', '子どもたちは、テレビの芸人より{name}のネタをまねする。'],
    },
    {
      key: 'best_friends',
      title: '相方とは今も親友',
      base: 6,
      cond: { reasons: ['disband'] },
      boosts: [{ by: 'bondSum', coef: 1.5 }, { by: 'trait', key: 'beloved', mult: 2 }],
      hint: '解散する',
      lines: ['{name}は解散したが、二人の付き合いは変わらない。', '月に一度は同じ店で飲み、昔のネタの話で朝まで笑う。', '「いつかまたやろうな」は、まだ実現していない。'],
    },
    {
      key: 'office',
      title: '静かに引退、会社員へ',
      base: 5,
      cond: { reasons: ['disband', 'full'] },
      boosts: [{ by: 'modest', coef: 3 }, { by: 'moneyLow', coef: 1 }], // moneyLow：所持金のマイナス（D-020 (5)）
      hint: '解散するか、10年を終える',
      lines: ['{name}の二人は、静かに舞台を降りた。', '背広で働く毎日でも、宴会の司会だけは誰にも負けない。', '年末になると、テレビの前で笑い納め杯を見ている。'],
    },
    {
      key: 'backstage',
      title: '謹慎のあと、裏方で再出発',
      base: 10,
      cond: { reasons: ['retire'] },
      boosts: [{ by: 'ability', key: 'structure', coef: 2 }],
      hint: '事件で引退する',
      lines: ['騒ぎのあと、{name}は表舞台から消えた。', '数年がたち、劇場の構成作家の中に、一人の名前が戻ってきた。', '自分たちがなくしたものを、後輩にはなくさせないと決めている。'],
    },
    {
      key: 'streamer',
      title: '謹慎のあと、動画配信で復活',
      base: 10,
      cond: { reasons: ['retire'] },
      boosts: [{ by: 'popularity', coef: 2 }, { by: 'chaos', coef: 1 }],
      hint: '事件で引退する',
      lines: ['騒ぎのあと、{name}はテレビから姿を消した。', '一年後、二人は自分たちで動画の配信を始めた。', '二人が台所で夕飯を作るだけの配信を、毎回たくさんの人が見ている。'],
    },
    // ---- T-415 で足した5種（Q-15。PO が企画書10節に写す） ----
    {
      key: 'champion_exit',
      title: '王者のまま解散',
      base: 50, // T-416 で 10 から 50 に（I12：どのエンディングも0.5%以上）
      added: true,
      cond: { won: true, reasons: ['disband'] },
      boosts: [{ by: 'winEarly', coef: 1 }],
      hint: '優勝して、解散する',
      lines: ['{winYear}年目に笑い納め杯を制した{name}は、{years}年目の暮れに解散を選んだ。', '「いちばん上で終わりたかった」とだけ、二人は話した。', '最後の舞台で選んだのは、優勝したときのネタだった。'],
    },
    {
      key: 'reunion',
      title: '十年後の再結成',
      base: 6,
      added: true,
      cond: { popularityMin: 25, reasons: ['disband', 'retire'] },
      boosts: [{ by: 'bondSum', coef: 1 }, { by: 'popularity', coef: 1 }, { by: 'finals', coef: 2 }],
      hint: '人気25以上で、解散するか引退する',
      lines: ['{name}が舞台を降りて、十年がたった。', 'ある日の一本の電話で、二人はまた同じ舞台の袖に立っていた。', '再結成のライブの券は、売り出してから数分でなくなった。'],
    },
    {
      key: 'teacher',
      title: 'お笑いの学校の先生',
      base: 4,
      added: true,
      cond: { anyAbility: { keys: ['structure', 'tsukkomi'], min: 50 }, reasons: ['full', 'disband'] },
      boosts: [{ by: 'ability', key: 'structure', coef: 1 }, { by: 'ability', key: 'tsukkomi', coef: 1 }, { by: 'finals', coef: 1 }],
      hint: '構成かツッコミ C以上で、10年を終えるか解散する',
      lines: ['{name}の二人は、お笑いの学校で教えることになった。', 'ツッコミの間、ネタの組み立て方。{years}年で覚えたことを全部話す。', '教え子の名前を笑い納め杯の決勝で見るのが、今の楽しみだ。'],
    },
    {
      key: 'troupe',
      title: '劇団を旗揚げ',
      base: 5,
      added: true,
      cond: { ability: { key: 'acting', min: 50 }, chaosMin: 40, reasons: ['full', 'disband'] },
      boosts: [{ by: 'ability', key: 'acting', coef: 1.5 }, { by: 'style', keys: ['konto', 'kaien'], mult: 1.5 }],
      hint: '演技 C以上・破天荒40以上で、10年を終えるか解散する',
      lines: ['{name}の二人は、漫才の中の芝居をもっと広げたくなった。', '小さな劇団を旗揚げし、自分たちで書いた芝居を打っている。', '客席の笑い声は、漫才のころと同じ大きさだ。'],
    },
    {
      key: 'almost',
      title: 'あと一歩の名人',
      base: 8,
      added: true,
      cond: { notWon: true, deepMin: 2, reasons: ['full'] },
      boosts: [{ by: 'deep', coef: 2 }],
      hint: '優勝せずに、準決勝以上へ2回以上進んで10年を終える',
      lines: ['{name}は、とうとう優勝には届かなかった。', 'それでも準決勝の常連として、何度も客席をわかせた。', 'あの年の準決勝のネタを、今も覚えている客がいる。'],
    },
  ];

  // 称号（企画書10節「結果の画面」・Q-14。T-415）。上から見て、cond に当てはまった最初の1つ。
  // cond の項目：won、winYearMin・winYearMax（優勝の年）、bestIn（最高の到達がこのどれか。優勝していないとき）、reasons（終わり方）、
  // finalsMin（決勝の年の数）、clean（事件が1回もない）、yearMax（終わった年がこれ以下）。{} はいつも当てはまる（最後の1つ）。
  // 名前は既存のゲームの能力名・実在の大会の呼び名と重ねない（企画書13節。qa が権利を見る）
  // streakMin（連続で優勝した数の最大がこれ以上。D-020 (1)）。「{n}連覇」の n には連続で優勝した数の最大を差し込む（D-021 (3)）
  const titles = [
    { key: 'streak', label: '{n}連覇', note: '2年以上続けて優勝', cond: { won: true, streakMin: 2 } },
    { key: 'miracle', label: '最後の年の奇跡', note: '10年目に優勝', cond: { won: true, winYearMin: 10 } },
    { key: 'lightning', label: '電光石火の王者', note: '4年目までに優勝', cond: { won: true, winYearMax: 4 } },
    { key: 'champion', label: '笑い納めの王者', note: '優勝', cond: { won: true } },
    { key: 'one_vote', label: 'あと一票の人', note: '最高の到達が準優勝', cond: { bestIn: ['runnerUp'] } },
    { key: 'scandal', label: '破天荒の果て', note: '事件で引退', cond: { reasons: ['retire'] } },
    { key: 'resident', label: '決勝の住人', note: '決勝に3回以上', cond: { finalsMin: 3 } },
    { key: 'finalist', label: '決勝の舞台を踏んだ', note: '決勝に1回以上', cond: { finalsMin: 1 } },
    { key: 'clean', label: '品行方正の十年', note: '事件なしで10年を終える', cond: { reasons: ['full'], clean: true } },
    { key: 'early_split', label: '早すぎた解散', note: '3年目までに解散', cond: { reasons: ['disband'], yearMax: 3 } },
    { key: 'wall', label: '準決勝の壁', note: '最高の到達が準決勝・敗者復活戦', cond: { bestIn: ['sf', 'revival'] } },
    { key: 'challenger', label: '準々決勝の挑戦者', note: '最高の到達が準々決勝', cond: { bestIn: ['qf'] } },
    { key: 'traveler', label: '予選の旅人', note: 'そのほか', cond: {} },
  ];

  // 芸風の解放（企画書2節の unlock。T-415）：final 決勝に1回出る／win 優勝する／clean10 事件なしで10年を終える（満了だけ）。
  // 解放は保存の profile.unlocked に残り、次のプレイの create({ unlocked }) で結成ガチャに入る

  // 自動プレイの遊び方「かしこい」の目安（企画書15節。Dopa.sim.choose・見本。仮・T-415。T-416 で動かしてよい）
  const simPlay = {
    smart: {
      chaosHigh: 60, // これ以上なら破天荒の下がる方針（calm）だけから選ぶ（「破天荒を60前後に保つ」）
      chaosLow: 40, // これ以上なら「地下ライブで尖る」を選ばない。これ未満のときだけ飲み歩く
      calm: ['writing', 'tv'], // 破天荒の下がる方針
      drinkBondBelow: 60, // 好みの分かった審査員と飲み歩くのは、縁がこれ未満のとき
      drinkFromYear: 3, // 飲み歩くのはこの年から
      disbandAfterWin: 0.5, // 優勝した年の年末に解散する割合（D-011 (1)。T-416）
      // 地力が育ったら去年の審査員と飲み歩いて縁を育てる（D-014 (3)。T-416）：drinkFromYear 以降、破天荒が chaosBelow 未満、
      // 去年の審査員（prevPanel）がいて、審査員の目を除いた決勝の地力（rules.judgePower）が powerMin 以上なら、
      // 去年の審査員のうち縁が bondBelow 未満の人の中で縁がいちばん低い人（同じなら config の順）と飲み歩く。
      // powerMin は 80〜88、chaosBelow は 55〜65 の幅で動かしてよい
      panelDrink: { powerMin: 85, chaosBelow: 60, bondBelow: 60 },
    },
    random: {
      disbandChance: 0.12, // でたらめが年末（1〜9年目）に解散する割合（D-011 (1)：年10〜15%ほど。T-416）
    },
    chanceSteps: 1000, // 割合を pick(n) で引くときの n
    earlyYears: 2, // I3「1〜2年目に決勝に出る率」の年
    finalShareYears: { from: 5, to: 10 }, // I2「5〜10年目、大会に出た年のうち決勝に進んだ年の割合」の年（D-014 (1)）
    noContestReaches: ['barred', 'retired'], // 大会に出なかった年の到達（活動自粛・大会の前に引退。D-020 (1) で王者の年はなくなった）
    qualifierOutReaches: ['r1', 'r2', 'r3'], // 3回戦までに敗退した到達（見込みと実際の答え合わせ。D-014 (4)）
  };

  // 確率の見せ方（D-006 (1)：1%未満は小数2桁、1%以上は小数1桁。末尾の0は付けない）
  const percent = {
    scale: 100, // 確率 → ％
    smallBelow: 1, // この％未満は smallDigits 桁
    smallDigits: 2,
    digits: 1,
    guardDigits: 6, // 丸める前に、この桁より下の浮動小数のずれを整数にそろえて消す（D-007 (3)：8.25%→8.3%、10.05%→10.1% の四捨五入）
  };

  // =========================================================================
  // 画面に渡す文（エンジンが組み立てて view とイベントで渡す。docs/api.md 1節）
  // =========================================================================
  const text = {
    yearLabel: '{n}年目',
    judgeDisplay: '{name}（{title}）', // 企画書7節「権田 鉄心（重鎮）」
    unknown: '？', // 好みがまだ分からないとき（企画書7節）
    none: 'なし', // 苦手な芸風がないとき
    prefsHint: '縁が{bond}以上になる／その人が審査員の年に決勝に出る／持ち味「場を読む」で分かる',
    panelBefore: '発表前',
    panelIn: '今年の審査員',
    panelOut: '今年は審査員ではない',
    dangerNear: '危険水域が近い',
    actions: {
      rollFirst: '結成する',
      roll: '引き直す',
      commit: 'この2人でいく',
      // T-412：1年の流れ
      toYearEnd: '年末へ', // 年表が止まったところ（予選の敗退・10月の終わり・12月の終わり）から。T-413 で準々決勝へ差し込む
      incident: '続ける',
      retire: 'その後の人生へ',
      continue: '次の年へ',
      last: 'その後の人生へ', // 10年目の年末
      disband: '解散する', // 1〜9年目の年末（2回押し。T-415）
      ending: '結果へ',
      finish: '閉じる',
      // T-413：大会の舞台
      toQuarter: '準々決勝へ', // 3回戦を通ったところ（timeline の stop 'qualified'）から
      perform: 'ネタを披露する',
      toSemi: '準決勝へ',
      toRevival: '敗者復活戦へ',
      // T-414：決勝・最終決戦
      toLineup: '決勝の顔ぶれへ', // 準決勝で9位以内・敗者復活戦で勝った舞台から
      orderSteady: '鉄板を1本目に出す',
      orderGamble: '勝負を1本目に出す',
      performFinal: 'ネタを披露する',
      performVote: '2本目を披露する',
      toVote: '最終決戦へ',
    },
    // ---- T-412：1年の流れ（企画書5節・6節・8節） ----
    decide: 'この方針でいく', // year：札（と審査員）を選んだあとに押す主ボタン（UI が持つ選びかけの状態を決める）
    recommend: 'おすすめ', // year：方針の札と、飲み歩く審査員の札に付ける小さな印（D-016 (1)）
    monthLabel: '{n}月',
    rowKinds: {
      activity: '活動',
      entry: 'エントリー',
      qualifier: '予選',
      fork: '分かれ道',
      choice: '選んだ',
      incident: '事件',
      rest: '活動自粛',
      champion: 'テレビの仕事', // 売れっ子の年の置き換わり（D-020 (2)。key は champion のまま）
      offseason: '大会のない月',
    },
    rest: '活動自粛中',
    entry: 'エントリー',
    entryBarred: '活動自粛で今年は出場できない', // Q-05
    pass: '通過',
    miss: '敗退',
    short: 'あと{n}点',
    over: '{n}点上',
    bond: '縁',
    bondThat: 'その人との縁',
    bondAll: '縁（全員）',
    noChange: '変化なし',
    styleLottery: '芸風が変わる抽選',
    styleChanged: '芸風が「{label}」に変わった',
    traitAdd: '持ち味「{label}」が付く',
    traitRemove: '持ち味「{label}」が外れる',
    traitGained: '{member}が持ち味「{label}」を得た',
    traitLost: '{member}の持ち味「{label}」が外れた',
    member: '{n}人目（{role}）',
    prefsRevealed: '{name}の好みが分かった',
    stops: {
      fork: '分かれ道',
      incident: '事件',
      miss: '予選で敗退',
      qualified: '3回戦を通過',
      yearDone: '1年が終わった',
    },
    restMonths: '{list}は休む',
    contestBarred: '今年の大会には出られない',
    contestOpen: '今年の大会には出られる',
    contestOver: '今年の大会は終わっている',
    outlook: '3回戦まで通る見込み：{label}',
    // 売れっ子の年（D-020 (2)）
    busy: '売れっ子の年：優勝でチヤホヤされ、テレビの仕事で大忙し。ネタ作りの暇はない（大会には出られる）',
    busyDisabled: '売れっ子の年は、ネタ作りや地下ライブに回す暇がない',
    // 所持金（D-020 (5)）
    money: {
      label: '所持金',
      amount: '{n}万円',
      delta: '{sign}{n}万円',
      broke: 'バイト漬け（伸びが落ちた）',
      prize: '賞金',
    },
    // 飲み歩く（D-020 (3)。yearPlan.drinkJudges）
    drink: {
      chaos: '破天荒',
      up: '上がる',
      down: '下がる',
      flat: '変わらない',
      grow: '伸びる',
      bond: '縁',
      cost: '飲み代 1か月 約{n}万円',
    },
    warnNear: '危険水域が近い。破天荒が{retireFrom}以上になると、引退の事件が起きうる', // {retireFrom} は gauges.chaos.retireFrom（80。D-007 (3)）
    warnDanger: '危険水域。引退の事件が起きうる',
    reach: {
      r1: '1回戦で敗退',
      r2: '2回戦で敗退',
      r3: '3回戦で敗退',
      qualified: '3回戦を通過',
      barred: '活動自粛で出場できず',
      retired: '事件で引退',
      // T-413：準々決勝から先（決勝の中の到達は T-414 で足す）
      qf: '準々決勝で敗退',
      sf: '準決勝で敗退',
      revival: '敗者復活戦で敗退',
      final: '決勝に進出', // 決勝で4〜10位（T-414 で最終決戦の到達を足した）
      // T-414：最終決戦
      third: '最終決戦で3位',
      runnerUp: '準優勝',
      won: '優勝',
    },
    // ---- T-413：大会の舞台・ライバル・今年の審査員・年末のニュース（企画書7〜9節） ----
    stage: {
      border: 'ボーダー {n}点',
      sfRule: '上位{n}組が決勝へ',
      revivalRule: '{from}〜{to}位の{n}組から、投票で1組が決勝へ',
      outlook: {
        qf: '準々決勝を通る見込み：{label}',
        sf: '決勝に残る見込み：{label}',
        revival: '敗者復活の見込み：{label}',
      },
      rank: '{n}位',
      cut: '準々決勝の点の上位{n}組に入れなかった',
      sfFinal: '決勝に進出',
      sfRevival: '敗者復活戦へ',
      sfOut: '準決勝で敗退',
      revivalWon: '敗者復活で決勝へ',
      revivalLost: '敗者復活ならず',
      vote: '投票 {n}',
    },
    rivalYear: '結成{n}年目',
    filler: '（名前のない組）',
    finalsFirst: '初',
    finalsNth: '{n}回目',
    panel: {
      title: '今年の審査員',
      text: '今年の審査員7人が発表された',
      joined: '新しく入った',
      left: '外れた',
    },
    newsText: {
      winnerFirst: '{name}が、初の決勝で優勝',
      winnerStreak: '{name}が{n}連覇（{n}年連続の優勝）', // 自分が連続で優勝した年（D-020 (1)）
      winnerAgain: '{name}が、{n}度目の優勝', // 自分が前にも優勝していて、連続ではない年
      winner: '{name}が、{n}回目の決勝で悲願の優勝',
      syncFirst: '同期の{name}、初の決勝へ',
      sync: '同期の{name}、{n}回目の決勝へ',
      flame: '{name}、{cause}で活動自粛',
      retire: '{name}、{cause}が決定打になり引退',
      graduate: '{names}、出場資格を終えて卒業',
      graduateMany: '{names}ほか{n}組が、出場資格を終えて卒業',
      revival: '{name}が、敗者復活戦から決勝へ',
      firstFinal: '{name}が、初の決勝へ',
      finalist: '{name}が、{n}回目の決勝へ',
      formed: '来年に向けて、{n}組が新しく結成',
      joinName: '・',
    },
    // ---- T-414：決勝の顔ぶれ・決勝・最終決戦（企画書8節・9節） ----
    lineup: {
      title: '決勝の顔ぶれ',
      text: '10組が決勝に進んだ。1本目に出すネタを選ぶ（もう1本は最終決戦用）',
      hiddenName: '敗者復活の1組',
      hiddenNote: '決勝の当日に発表',
      me: '（自分）',
      noMark: '',
    },
    finalText: {
      drawn: '出番のくじが決まった',
      slot: '{n}番',
      performed: '{name}の点',
      total: '合計 {n}点',
      rank: '{n}位',
      provisional: '暫定{n}位',
      toTop: '暫定{top}位まで あと{n}点',
      inTop: '暫定{top}位以内',
      topNow: '暫定{top}位の点 {n}点',
      toVote: '最終決戦に進出',
      out: '決勝{n}位',
      revealed: '{name}が、敗者復活から決勝へ',
      // 自分の組の審査員ごとの縁と相性の内訳（D-016 (2)。数は四捨五入した整数に符号。7人の枠が狭いので空白を入れない）
      affinityBond: '縁{n}',
      affinityLike: '好み{n}',
      affinityDislike: '苦手{n}',
      affinityChaos: '破天荒{n}',
    },
    voteText: {
      title: '最終決戦',
      votes: '{n}票',
      won: '優勝',
      runnerUp: '準優勝',
      third: '3位',
      champion: '{name}が優勝',
      tie: '票が並び、決勝の点の高い{name}が優勝',
      winFirst: '初優勝', // view.vote.me.winsText（D-020）
      winNth: '{n}回目の優勝',
      winStreak: '{n}連覇',
    },
    endReasons: {
      full: '10年の満了',
      disband: '解散',
      retire: '事件で引退',
    },
    // ---- T-415：年末の知らせ・エンディング・結果・保存（企画書5節・10節・12節） ----
    yearEndNote: {
      champion: '優勝！ 来年は売れっ子の年。テレビの仕事で忙しく、ネタ作りの暇はない。大会には出られるので、連覇をねらえる',
      last: '10年目の年末。ここで終わり、その後の人生へ',
      choose: '続けるか、解散するか。解散すると、いまの状態でその後の人生へ',
    },
    ending: {
      title: 'その後の人生',
      years: '{n}年',
      endedAt: { full: '10年を走りきった', disband: '{n}年目で解散', retire: '{n}年目に事件で引退' },
    },
    result: {
      title: '結果',
      won: '{n}年目で優勝',
      best: '最高の到達：{label}',
      none: '大会の記録なし',
      finals: '決勝 {n}回',
      finalsNone: '決勝なし',
      wins: '優勝 {n}回', // D-020 (1)
      streak: '{n}連覇',
      titleLabel: '称号',
      unlocked: '芸風「{label}」を解放した',
      newEnding: '新しいエンディング「{title}」',
      newTrait: '新しい持ち味「{label}」',
      // コピーの文面（URL・ハッシュタグなし。企画書10節・13節）。行ごとに {…} を埋めて改行でつなぐ
      copy: ['{game} ver {version}「{tournament}」', '{name}（{style}・{mode}）', '{achievement}／{finals}／{reason}', '称号：{title}', 'その後：{ending}'],
    },
    book: {
      records: '名鑑',
      endings: 'エンディングの図鑑',
      traits: '持ち味の図鑑',
      history: 'これまでの年表',
      legacy: '0.1 の大会',
      legacyNote: '0.1（1大会）の記録。0.2 の記録とは合算しない',
      unknown: '？',
      played: '{n}組',
      wins: '優勝 {n}回',
      fastest: '最速の優勝 {n}年目',
      fastestNone: '最速の優勝 なし',
    },
    run: {
      label: '{name}・{year}年目',
      phase: {
        year: '年のはじめ',
        timeline: '年表',
        fork: '分かれ道',
        incident: '事件',
        stage: '大会',
        lineup: '決勝の顔ぶれ',
        final: '決勝',
        vote: '最終決戦',
        yearEnd: '年末',
        ending: 'その後の人生',
        result: '結果',
      },
    },
  };

  Dopa.config = {
    version,
    title,
    tournament,
    years,
    storage,
    abilities,
    abilityKeys,
    abilityRange,
    ranks,
    gauges,
    styleWeights,
    styles,
    startStyles,
    traitColors,
    traits,
    traitRules,
    roles,
    gacha,
    names,
    judgeStances,
    judgeScorings,
    judges,
    judgePrefs,
    panel,
    stages,
    final,
    neta,
    rivalGambleFirst,
    vote,
    rivals,
    nicknames,
    nicknamePriority,
    finalReaches,
    news,
    policies,
    modes,
    calendar,
    qualifiers,
    performReel,
    outlook,
    traitEffects,
    lookEffects,
    traitGain,
    netaAbilities,
    policyEffects,
    activities,
    championPolicyEffects,
    busy,
    money,
    drinkKinds,
    forks,
    incidents,
    percent,
    endingRules,
    endings,
    titles,
    simPlay,
    text,
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
