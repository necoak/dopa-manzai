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
// 年表・分かれ道・事件（T-412）、大会とライバル（T-413・T-414）、エンディング・称号・保存（T-415）の表は、そのタスクで足す。
//
// モジュールではなく普通のスクリプト。globalThis.Dopa に登録する（docs/dev-plan.md 8節）。

(function (global) {
  const Dopa = (global.Dopa = global.Dopa || {});

  // =========================================================================
  // 基本（企画書の冒頭・1節・13節）
  // =========================================================================
  const version = '0.2'; // 企画書の冒頭。タイトル画面に「ver 0.2」と出す
  const title = 'ドパ漫';
  const tournament = '笑い納め杯'; // 企画書13節「権利」：架空の大会名
  const years = 10; // 企画書1節：最長10年。10年目の大会のあとで必ず終わる

  // 保存（企画書12節。中身は T-415 で埋める）
  const storage = {
    key: 'dopamanzai.v2',
    legacyKey: 'dopamanzai.v1', // 0.1 の名鑑。読むだけで消さない（docs/api.md 8節）
    maxRecords: 30, // 名鑑に残す数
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
      yearlyDecay: 5, // 年末に全員 −5（企画書7節）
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
  // ライバルのために語を増やす（上30語×下20語の目安。企画書13節）のは T-413
  const names = {
    upper: ['ちくわ', '夜明け', 'こたつ', '湯たんぽ', '綿あめ', '灯台', '回覧板', '鉛筆', '金平糖', 'ふすま'],
    lower: ['商会', '座', 'ダイヤル', '通信', '工房', '堂', '横丁', '便', '楽団', '研究所'],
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
  const panel = {
    size: 7, // 毎年7人（企画書7節）。入れ替わりの人数などは T-413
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
    { key: 'drink', label: '先輩と飲み歩く', grows: ['adlib'], growsText: '対応', gaugeText: '縁（選んだ審査員）大、破天荒 +', costText: 'ネタの能力がほぼ伸びない。事件の確率が上がる', needsJudge: true },
  ];

  // =========================================================================
  // 難易度モード（企画書11節）。接待は事件の確率が半分。活動のリールと出来のリールの上の役の出やすさの数値は T-412
  // =========================================================================
  const modes = [
    { key: 'normal', label: '通常', note: '当たりは控えめ', incidentMult: 1 },
    { key: 'easy', label: '接待', note: '当たりやすい。事件の確率が半分', incidentMult: 0.5 },
  ];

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
    policies,
    modes,
    text,
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
