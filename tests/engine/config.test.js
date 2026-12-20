'use strict';
// config.js の形のテスト（0.2）。企画書 docs/game-design.md の表を1対1で写しているかを見る。
// 期待の値は企画書の表から書いた（実装から写していない）。数値の大きさは T-416 で動くので、形と整合だけを見る。

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadConfig } = require('../helpers/engine.js');

const config = loadConfig();
const labels = (list) => list.map((x) => x.label);

test('版は 0.2。画面が読む title と tournament のキーが残っている', () => {
  assert.equal(config.version, '1.0.1'); // D-U11（1.0.1）
  assert.match(config.version, /^\d+\.\d+(\.\d+)?$/); // docs/api.md 10.1節
  assert.equal(config.title, 'ドパ漫');
  assert.equal(config.tournament, '笑い納め杯');
  assert.equal(config.years, 10);
});

test('能力は6つ（企画書3節）。ランクは S80〜G0', () => {
  assert.deepEqual(labels(config.abilities), ['ボケ', 'ツッコミ', '構成', '演技', '対応', '圧']);
  assert.deepEqual(config.abilityKeys, config.abilities.map((a) => a.key));
  assert.equal(new Set(config.abilityKeys).size, 6);
  assert.deepEqual(config.ranks.map((r) => r.rank), ['S', 'A', 'B', 'C', 'D', 'E', 'F', 'G']);
  assert.deepEqual(config.ranks.map((r) => r.min), [80, 70, 60, 50, 40, 30, 20, 0]);
  assert.deepEqual(config.abilityRange, { min: 0, max: 100 });
});

test('ゲージ：破天荒の帯と毎月の事件の確率（企画書6節）、人気、見た目3種、縁（企画書3節・7節）', () => {
  const c = config.gauges.chaos;
  assert.equal(c.min, 0);
  assert.equal(c.max, 100);
  // 上から 80・60・30・0 の帯
  assert.deepEqual(c.bands.map((b) => [b.label, b.min, b.prob]), [
    ['危険水域', 80, 0.06],
    ['危ない', 60, 0.02],
    ['ちょうどいい', 30, 0.005],
    ['優等生', 0, 0],
  ]);
  assert.equal(c.bands[0].probAtMax, 0.15); // 100で 15%
  assert.equal(c.retireFrom, 80); // 引退は80以上のときだけ
  assert.ok(c.warnAt < c.retireFrom, '危険水域が近い知らせは80に届く前');
  assert.deepEqual([config.gauges.popularity.min, config.gauges.popularity.max], [0, 100]);
  assert.deepEqual(labels(config.gauges.looks), ['ふつう', '華あり', '強烈']);
  // Q-11：強烈 ＞ 華あり ＞ ふつう
  const rank = Object.fromEntries(config.gauges.looks.map((l) => [l.label, l.rank]));
  assert.ok(rank['強烈'] > rank['華あり'] && rank['華あり'] > rank['ふつう']);
  assert.deepEqual([config.gauges.bond.min, config.gauges.bond.max, config.gauges.bond.start, config.gauges.bond.yearlyDecay], [0, 100, 0, 3]); // 年末の減りは D-014 (3) で 5 → 3
});

test('芸風は6つ（企画書2節）。重みの大きい能力と、はじめの3つ・解放の条件', () => {
  const byLabel = Object.fromEntries(config.styles.map((s) => [s.label, s]));
  const ab = Object.fromEntries(config.abilities.map((a) => [a.label, a.key]));
  const expect = [
    ['しゃべくり', ['ツッコミ', '対応'], 'はじめから'],
    ['コント漫才', ['演技', 'ボケ'], 'はじめから'],
    ['システム漫才', ['構成', 'ツッコミ'], 'はじめから'],
    ['毒舌', ['ツッコミ', '圧'], '決勝に1回出る'],
    ['ダブルボケ', ['ボケ', '演技'], '優勝する'],
    ['怪演', ['演技', '圧'], '事件なしで10年を終える'],
  ];
  assert.deepEqual(labels(config.styles), expect.map((e) => e[0]));
  for (const [label, heavy, unlock] of expect) {
    const s = byLabel[label];
    assert.deepEqual(s.heavy.slice().sort(), heavy.map((h) => ab[h]).sort(), label);
    assert.equal(s.unlockNote, unlock, label);
    assert.deepEqual(Object.keys(s.start).sort(), config.abilityKeys.slice().sort(), label + ' の能力の形');
    assert.ok(s.chaos[0] <= s.chaos[1], label + ' の破天荒の幅');
  }
  assert.deepEqual(config.startStyles.map((k) => config.styles.find((s) => s.key === k).label), ['しゃべくり', 'コント漫才', 'システム漫才']);
  assert.deepEqual(config.styles.map((s) => s.unlock), ['always', 'always', 'always', 'final', 'win', 'clean10']);
  assert.equal(byLabel['ダブルボケ'].bothBoke, true);
});

test('持ち味は19（企画書4節：金5・青8・赤6）。名前と効果は表のまま', () => {
  const expect = {
    gold: [
      ['場を読む', '決勝で全員の審査員の好みが見える。出番順の不利がなくなる'],
      ['自分たちの型', 'システム漫才で、出来のリールの上の役が出やすい'],
      ['理屈抜き', '演技と圧が、地力に1.5倍で効く'],
      ['応援される人柄', '縁が1.5倍で貯まる。敗者復活戦の投票に強い'],
      ['言葉の鬼', 'ボケの伸びが1.5倍'],
    ],
    blue: [
      ['好感度の盾', '破天荒が低くても、出来のリールの上の役が減らない'],
      ['綱渡り上手', '事件の確率が半分'],
      ['自分から落とす', '毒舌でも「品格」の審査員に減点されない'],
      ['一閃ツッコミ', 'ツッコミの伸びが1.5倍。決勝で全員から +1'],
      ['一番手でも平気', '出番が1番目でも減点なし'],
      ['影絵で分かる', '予選の出来で「すべった」が出ない'],
      ['こわもて優しい', 'テレビの仕事で人気が2倍伸びる'],
      ['入れ替わり', 'ダブルボケで、ツッコミの重みも残る'],
    ],
    red: [
      ['火種持ち', '破天荒が低くても、毎月わずかに事件の確率がある'],
      ['深夜の投稿癖', '毎月、破天荒が +2'],
      ['賛否両論', '審査員の点のばらつきが2倍'],
      ['通好み', '予選の地力 +3、敗者復活戦の投票で不利'],
      ['顔が良すぎる', '人気の伸び +50%、決勝で全員から −1'],
      ['息切れ', '12月（準決勝から最終決戦まで）の出来で上の役が出にくい'],
    ],
  };
  for (const color of ['gold', 'blue', 'red']) {
    assert.deepEqual(config.traits.filter((t) => t.color === color).map((t) => [t.label, t.effect]), expect[color], color);
  }
  assert.equal(config.traits.length, 19);
  assert.equal(new Set(config.traits.map((t) => t.key)).size, 19);
  assert.deepEqual(labels(config.traitColors), ['金', '青', '赤']);
  assert.equal(config.traitRules.maxPerMember, 2);
});

test('持ち味の表に「添付の表の元」の列を写していない（企画書4節。名前は持ち味の列だけ）', () => {
  // 元の列の名前は禁止語（tools/check-words.mjs）。ここでは、表の項目が決めたキーだけを持つことを見る
  for (const t of config.traits) assert.deepEqual(Object.keys(t).sort(), ['color', 'effect', 'key', 'label'], t.label);
});

test('審査員は12人（企画書7節の表のまま：名前・読み・肩書き・どんな人か・破天荒への向き・採点の傾向）', () => {
  const expect = [
    ['権田 鉄心', 'ごんだ てっしん', '重鎮', '漫才ひと筋50年。礼儀に厳しく、舞台の上の品を何より大事にする', '品格', '辛め'],
    ['真壁 論', 'まかべ ろん', '理論派', 'ネタの設計図が見える人。伏線の回収に点が甘い', 'ふつう', 'ふつう'],
    ['鬼丸 しぶき', 'おにまる しぶき', '辛口', '褒めるのは年に一度。点のばらつきが大きく、刺さったときは跳ねる', 'ふつう', '辛め・ばらつき大'],
    ['湯ノ花 ぬくみ', 'ゆのはな ぬくみ', '人情派', '二人の関係性が見える漫才に弱い。苦労話を知っていると点が上がる', '品格', '甘め'],
    ['早瀬 キララ', 'はやせ きらら', '新しもの好き', '見たことのない形に目がない。荒っぽくても新しければ買う', '型破り', 'ばらつき大'],
    ['大門 寿一', 'だいもん じゅいち', '大御所', 'テレビの司会で長く第一線にいる。売れる力を見抜く', '品格', 'ふつう'],
    ['鑿田 匠', 'のみた たくみ', '職人肌', '間（ま）の0.1秒にこだわる。手数より精度', 'ふつう', '辛め'],
    ['筆坂 ペン太', 'ふでさか ぺんた', '放送作家', '数々の番組を書いてきた裏方。ことばの選び方を見る', 'ふつう', 'ふつう'],
    ['灯 もぎり', 'ともしび もぎり', '劇場の支配人', '若手の劇場を30年守ってきた。劇場で汗をかいた組を覚えている', 'ふつう', '甘め'],
    ['幕間 ゆらぎ', 'まくあい ゆらぎ', 'コント一筋', '演技と設定の作り込みを見る。漫才でも芝居の上手さに点が出る', '型破り', 'ふつう'],
    ['亀の家 長寿', 'かめのや ちょうじゅ', '寄席の古株', '寄席の高座に半世紀。古い型を大事にするが、温かい', '品格', '甘め'],
    ['兄崎 ハジメ', 'あにざき はじめ', '若手の兄貴分', '飲みの席で若手の面倒を見る兄貴分。勢いのある組が好き', '型破り', '甘め'],
  ];
  const stance = Object.fromEntries(config.judgeStances.map((s) => [s.key, s.label]));
  const scoring = Object.fromEntries(config.judgeScorings.map((s) => [s.key, s.label]));
  assert.deepEqual(
    config.judges.map((j) => [j.name, j.kana, j.title, j.about, stance[j.stance], j.scoring.map((k) => scoring[k]).join('・')]),
    expect,
  );
  assert.equal(new Set(config.judges.map((j) => j.key)).size, 12);
  assert.equal(config.panel.size, 7);
  assert.equal(config.judgePrefs.revealBond, 30);
  assert.equal(config.judgePrefs.likeAbilityWeight, 2);
  assert.ok(config.traits.some((t) => t.key === config.judgePrefs.revealTrait && t.label === '場を読む'));
});

test('方針は5つ（企画書5節の表のまま）。「先輩と飲み歩く」は審査員を選ぶ', () => {
  assert.deepEqual(
    config.policies.map((p) => [p.label, p.growsText, p.gaugeText, p.costText]),
    [
      ['劇場で叩き上げ', 'ツッコミ・対応・構成', '縁（劇場に来る審査員）小', '人気がほぼ伸びない'],
      ['ネタ作りにこもる', 'ボケ・構成・演技', '破天荒 −、予選の出来 +1段', '人気が下がる。縁が伸びない'],
      ['テレビで売る', '対応・人気', '縁（共演した審査員）中、破天荒 −', 'ネタの能力の伸びが半分'],
      ['地下ライブで尖る', 'ボケ・圧・演技（大きく）', '破天荒 ++、人気（通に）小', '事件の確率が上がる'],
      ['先輩と飲み歩く', '対応', '縁（選んだ審査員）大、破天荒 +', 'ネタの能力がほぼ伸びない。事件の確率が上がる'],
    ],
  );
  const ab = Object.fromEntries(config.abilities.map((a) => [a.key, a.label]));
  for (const p of config.policies) for (const k of p.grows) assert.ok(p.growsText.includes(ab[k]), p.label + ' の ' + k);
  assert.deepEqual(config.policies.filter((p) => p.needsJudge).map((p) => p.label), ['先輩と飲み歩く']);
  // 劇場で叩き上げの縁は 灯もぎり・亀の家長寿・鑿田匠 から（企画書7節）
  const name = Object.fromEntries(config.judges.map((j) => [j.key, j.name]));
  assert.deepEqual(config.policies[0].bondJudges.map((k) => name[k]).sort(), ['灯 もぎり', '亀の家 長寿', '鑿田 匠'].sort());
});

test('モードは通常と接待（企画書11節）。接待は事件の確率が半分', () => {
  assert.deepEqual(labels(config.modes), ['通常', '接待']);
  assert.equal(config.modes[0].incidentMult, 1);
  assert.equal(config.modes[1].incidentMult, 0.5);
});

test('結成ガチャの表の形：確率の重みは正、星は5〜1で境目が下がっていく', () => {
  const g = config.gacha;
  assert.ok(g.jitter[0] <= g.jitter[1]);
  assert.deepEqual(Object.keys(g.lookWeights).sort(), config.gauges.looks.map((l) => l.key).sort());
  assert.equal(g.traitCountWeights.length, config.traitRules.maxPerMember + 1);
  assert.deepEqual(Object.keys(g.traitColorWeights).sort(), config.traitColors.map((c) => c.key).sort());
  for (const w of [...Object.values(g.lookWeights), ...g.traitCountWeights, ...Object.values(g.traitColorWeights)]) assert.ok(w > 0);
  assert.deepEqual(g.stars.levels.map((l) => l.stars), [5, 4, 3, 2, 1]);
  for (let i = 1; i < g.stars.levels.length; i += 1) assert.ok(g.stars.levels[i].min < g.stars.levels[i - 1].min);
  assert.equal(g.stars.levels[g.stars.levels.length - 1].min, 0);
});

test('保存のキーは dopamanzai.v2、0.1 のキーは dopamanzai.v1、名鑑は30組（企画書12節）', () => {
  assert.equal(config.storage.key, 'dopamanzai.v2');
  assert.equal(config.storage.legacyKey, 'dopamanzai.v1');
  assert.equal(config.storage.maxRecords, 30);
});

test('画面に渡す文に URL とハッシュタグがない（企画書13節）', () => {
  const all = JSON.stringify(config);
  assert.ok(!/https?:/.test(all));
  assert.ok(!/[#＃]/.test(all));
});
