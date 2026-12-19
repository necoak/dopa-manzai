'use strict';
// 企画書から書いたテスト（持ち主：qa。T-102。T-302 で api.md に合わせて通す）。
//
// ここは `docs/game-design.md` の文章だけから期待値を書き、実装（src/engine/）の中身は見ない。
// 数字は企画書の表から写す（config.js から読まない。config と企画書が食い違ったら、ここが落ちて知らせる）。
// イベントと view の「名前」は docs/api.md の3〜8節にあり、tests/flow/contract.js の1か所に集めてある。
//
// 大会は、出せる操作からでたらめに選んで最後まで遊ばせる（contract.js の playTournament）。
// 節の名前を、テスト名の頭に付ける。

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { loadEngine } = require('../helpers/engine.js');
const { need, T, playTournament, pickedSteps, performSteps, prelimRounds, finalsOf, showdownsOf, overOf } = require('./contract.js');

const Dopa = loadEngine();

// ---------------------------------------------------------------------------
// 企画書の数字（表から写したもの）
// ---------------------------------------------------------------------------
const CAP = 100; // 3節 能力の上限
const BORDERS = [28, 39, 48, 51]; // 2節 1回戦・準々決勝・準決勝・敗者復活戦（2026-12-19 に測った値。最初の仮は 40・50・60・64）
const JITTER = 4; // 3節 初期能力の揺れ −4〜+4
const STYLE_START = { shabekuri: [30, 40, 25], konto: [40, 28, 30], double: [33, 30, 38] }; // 3節（ネタ／しゃべり／華）
const RANKS = [['S', 80], ['A', 70], ['B', 60], ['C', 50], ['D', 40], ['E', 30], ['F', 20], ['G', 0]]; // 4節
const ABILITY_LABELS = ['ネタ', 'しゃべり', '華'];
const JUDGE_TITLES = ['重鎮', '理論派', '辛口', '人情派', '新しもの好き', '大御所', '職人肌']; // 4節
const JUDGES = 7;
const FIRST_VISIBLE = 3; // 4節 はじめに見えているのは3人分
const WEIGHT_FAVORITE = 2; // 4節 好きな能力の重み
const WEIGHT_OTHER = 1;
const CARDS = { ネタ書き: 0.26, 劇場の出番: 0.26, 営業まわり: 0.26, 合宿: 0.12, 単独ライブ: 0.1 }; // 5節
// 5節 伸びのリール：[伸びの下限, 上限, 通常の確率（%）]。順に 伸びなし・小・中・大・特大・ドパ級
const GROWTH = [[0, 0, 12], [6, 8, 40], [11, 14, 28], [18, 22, 14], [28, 32, 5], [45, 50, 1]];
const GROWTH_BOOSTED = [4, 5]; // 6節 接待で倍率が掛かる：特大・ドパ級
// 5節 出来のリール：[足し引き, 通常の確率（%）]。順に すべった・いまひとつ・まずまず・ウケた・大ウケ・爆笑
const SHOW = [[-12, 8], [-5, 20], [0, 34], [5, 24], [10, 11], [18, 3]];
const SHOW_BOOSTED = [4, 5]; // 6節 接待で倍率が掛かる：大ウケ・爆笑
const BOOST = 4.0; // 6節（2026-12-19 に測った値。最初の仮は 3.0）
// 5節 決勝の点数 clamp(基準 + (地力 − 50) × 係数 + 出来 × 係数 + 揺れ, 最低, 最高)
const FINAL = { base: 85, powerCoef: 0.3, showCoef: 0.5, jitter: 2, min: 70, max: 99 };
const FINAL_MAX_TOTAL = 693; // 7人×99
const OTHERS = 9;
const OTHERS_MEAN = 590; // 5節 平均590、ばらつき ±35 の一様（2026-12-19 に測った値。最初の仮は 615）
const OTHERS_RANGE = [OTHERS_MEAN - 35, OTHERS_MEAN + 35];
const ORDER_RANGE = [1, 10];
const VOTE_JITTER = 4; // 5節 最終決戦：相手の点数は「決勝の点数の1人分の平均＋揺れ −4〜+4」
const NAME_COMBOS = 100; // 3節 上の語10 × 下の語10
const RECORDS_MAX = 30; // 7節
const STORAGE_KEY = 'dopamanzai.v1'; // 7節

const RUNS = 500;
const cache = {};
function runs(mode) {
  if (!cache[mode]) {
    cache[mode] = [];
    for (let seed = 1; seed <= RUNS; seed += 1) cache[mode].push(playTournament(Dopa, { seed, mode }));
  }
  return cache[mode];
}
const bothModes = () => runs('normal').concat(runs('easy'));

const values = (view) => Array.from(view.abilities, (a) => a.value);
const floorMean = (xs) => Math.floor(xs.reduce((s, x) => s + x, 0) / xs.length);
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

// 観測した回数 count が、確率 p から 4.5σ（と 0.3pt）以内にあること
function assertFreq(count, n, p, label) {
  assert.ok(n > 0, `${label}：数えた件数が0`);
  const sd = Math.sqrt((p * (1 - p)) / n);
  const tol = 4.5 * sd + 0.003;
  assert.ok(Math.abs(count / n - p) <= tol, `${label}：${((count / n) * 100).toFixed(2)}%（企画書 ${(p * 100).toFixed(2)}%、n=${n}、許容 ±${(tol * 100).toFixed(2)}pt）`);
}

// ---------------------------------------------------------------------------
// 2節 基本ゲームループ・ラウンドとボーダー
// ---------------------------------------------------------------------------
test('2節 ボーダー：1回戦28・準々決勝39・準決勝48・敗者復活戦51で、点数がボーダー以上なら通過', () => {
  for (const run of bothModes()) {
    for (const r of prelimRounds(run)) {
      assert.ok(BORDERS.includes(r.border), `seed ${run.seed}：ボーダー ${r.border} は企画書にない`);
      assert.equal(r.passed, r.score >= r.border, `seed ${run.seed}：点数 ${r.score}、ボーダー ${r.border}、通過 ${r.passed}`);
    }
  }
});

test('2節 ラウンドの順：落ちたら敗退（準決勝だけ敗者復活戦へ。1大会に1回）。通ったら次へ。準決勝か敗者復活戦に通れば決勝へ', () => {
  const seen = { loseFirst: 0, revival: 0, revivalPass: 0, finals: 0 };
  // 企画書の流れ：ボーダー → 通ったとき／落ちたときの次のボーダー（null = 予選の終わり。決勝か敗退）
  const flow = { 28: [39, null], 39: [48, null], 48: [null, 51], 51: [null, null] };
  const nextLabel = { 28: ['qf', 'end'], 39: ['sf', 'end'], 48: ['final', 'revival'], 51: ['final', 'end'] }; // api.md 6節 prelimScored.next
  for (const run of bothModes()) {
    const rounds = prelimRounds(run);
    const borders = rounds.map((r) => r.border);
    const expected = [];
    let next = 28;
    let toFinals = false;
    for (const r of rounds) {
      expected.push(next);
      if (r.border !== next) break;
      const [onPass, onFail] = flow[r.border];
      assert.equal(r.next, nextLabel[r.border][r.passed ? 0 : 1], `seed ${run.seed}：ボーダー ${r.border} のあとの行き先（next）`);
      if (r.passed && (r.border === 48 || r.border === 51)) toFinals = true;
      next = r.passed ? onPass : onFail;
      if (next === null) break;
    }
    assert.deepEqual(borders, expected, `seed ${run.seed}：ラウンドの順が企画書と違う（ボーダーの並び ${borders}）`);
    assert.equal(next, null, `seed ${run.seed}：通ったのに次のラウンド（ボーダー ${next}）がない`);
    assert.equal(finalsOf(run).length, toFinals ? 1 : 0, `seed ${run.seed}：決勝に進むのは「準決勝か敗者復活戦に通った」ときだけ`);
    // ネタ合わせは、予選のラウンドごと・決勝の前・最終決戦の前に1回ずつ。1大会で最大6回（企画書 2節）
    const practices = run.log.filter((st) => st.after.phase === 'practice' && st.before.phase !== 'practice').length;
    const expectedPractices = rounds.length + (toFinals ? 1 : 0) + showdownsOf(run).length;
    assert.equal(practices, expectedPractices, `seed ${run.seed}：ネタ合わせが ${practices} 回（期待 ${expectedPractices}）`);
    assert.ok(practices <= 6, `seed ${run.seed}：ネタ合わせが ${practices} 回（最大6回）`);
    if (borders.length === 1 && !rounds[0].passed) seen.loseFirst += 1;
    if (borders.includes(51)) seen.revival += 1;
    if (borders.includes(51) && toFinals) seen.revivalPass += 1;
    if (toFinals) seen.finals += 1;
  }
  assert.ok(seen.loseFirst > 0, '1回戦で敗退する大会が1つもない');
  assert.ok(seen.revival > 0, '敗者復活戦に回る大会が1つもない');
  assert.ok(seen.finals > 0, '決勝に進む大会が1つもない');
  assert.ok(seen.revivalPass > 0, '敗者復活戦に通って決勝に進む大会が1つもない');
});

test('2節 予選の点数＝地力（3つの能力の平均の切り捨て）＋出来。出来のリールは1ラウンドに1本', () => {
  const deltas = SHOW.map(([d]) => d);
  for (const run of runs('normal')) {
    for (const r of prelimRounds(run)) {
      const base = floorMean(values(r.before));
      assert.equal(r.base, base, `seed ${run.seed}：地力 ${r.base}（能力 ${values(r.before)} の平均の切り捨ては ${base}）`);
      assert.ok(deltas.includes(r.delta), `seed ${run.seed}：出来 ${r.delta} は企画書の役にない`);
      assert.equal(r.score, r.base + r.delta, `seed ${run.seed}：点数 ${r.score} ≠ 地力 ${r.base} ＋ 出来 ${r.delta}`);
      assert.equal(r.reelCount, 1, `seed ${run.seed}：1ラウンドの出来のリールが ${r.reelCount} 本`);
    }
  }
});

test('2節 大会の終わり：必ず終わり、終わりのイベントは1回だけ。優勝するのは最終決戦で勝った大会だけ。到達したラウンドと順位が流れと合う', () => {
  for (const run of bothModes()) {
    assert.ok(run.ended, `seed ${run.seed}：${run.steps} 手で終わらない`);
    const overs = overOf(run);
    assert.equal(overs.length, 1, `seed ${run.seed}：終わりのイベントが ${overs.length} 個`);
    const result = overs[0];
    const finals = finalsOf(run);
    const showdowns = showdownsOf(run);
    assert.ok(showdowns.length <= 1);
    assert.equal(need(result.won, 'tournamentOver.won'), showdowns.length === 1 && showdowns[0].won, `seed ${run.seed}：優勝の判定`);
    assert.equal(need(result.reachedFinal, 'tournamentOver.reachedFinal'), finals.length === 1, `seed ${run.seed}：決勝進出の判定`);
    if (showdowns.length) assert.equal(result.place, showdowns[0].place, `seed ${run.seed}：最終決戦の順位`);
    else if (finals.length) assert.equal(result.place, finals[0].rank, `seed ${run.seed}：決勝の順位`);
    else assert.equal(result.place, null, `seed ${run.seed}：予選で落ちたのに順位がある`);
    if (result.won) assert.equal(result.place, 1);
  }
});

// ---------------------------------------------------------------------------
// 3節 コンビの作成
// ---------------------------------------------------------------------------
test('3節 初期能力：型ごとに企画書の値（しゃべくり 30／40／25、コント漫才 40／28／30、ダブルボケ 33／30／38）に −4〜+4 の揺れ。両端が出る。上限100', () => {
  for (const [combo, start] of Object.entries(STYLE_START)) {
    let lo = Infinity;
    let hi = -Infinity;
    for (let seed = 1; seed <= 300; seed += 1) {
      const run = playTournament(Dopa, { seed, mode: 'normal', unlocked: ['konto', 'double'], combo, maxSteps: 1 });
      const formed = run.views[1];
      assert.equal(formed.formed, true, `${combo} seed ${seed}：結成のあとで formed でない`);
      values(formed).forEach((x, i) => {
        const d = x - start[i];
        assert.ok(Math.abs(d) <= JITTER, `${combo} seed ${seed}：初期能力 ${values(formed)}（${start} から ±${JITTER} を超えている）`);
        assert.ok(x <= CAP);
        lo = Math.min(lo, d);
        hi = Math.max(hi, d);
      });
    }
    assert.equal(lo, -JITTER, `${combo}：揺れ −4 が一度も出ない`);
    assert.equal(hi, JITTER, `${combo}：揺れ +4 が一度も出ない`);
  }
});

test('3節 型の解放：はじめはしゃべくりだけ。解放していない型は選べない', () => {
  const state = Dopa.engine.create({ seed: 3, mode: 'normal' });
  const offered = Array.from(Dopa.engine.actions(state)).filter((a) => a.type === 'form').map((a) => a.combo); // vm の中の配列は、こちらの realm に写してから比べる
  assert.deepEqual(offered, ['shabekuri']);
  const r = Dopa.engine.apply(state, { type: 'form', combo: 'konto' });
  assert.ok(r.events.some((e) => e.type === T.rejected), '解放していない型で結成できてしまう');
  const all = Dopa.engine.create({ seed: 3, mode: 'normal', unlocked: ['konto', 'double'] });
  assert.deepEqual(Array.from(Dopa.engine.actions(all)).filter((a) => a.type === 'form').map((a) => a.combo).sort(), ['double', 'konto', 'shabekuri']);
});

test('3節 能力はどの時点でも 0〜100 に収まる', () => {
  for (const run of bothModes()) for (const v of run.views) for (const x of values(v)) assert.ok(Number.isFinite(x) && x >= 0 && x <= CAP, `seed ${run.seed}：能力 ${x}`);
});

test('3節 コンビ名：上の語10×下の語10の100通りだけで、自分と相手9組は重ならず、禁止語に当たらない', async () => {
  const names = new Set();
  for (const run of bothModes()) {
    const mine = need(run.events.find((e) => e.type === T.formed), 'formed').name;
    names.add(mine);
    for (const f of finalsOf(run)) {
      const all = [mine].concat(f.others.map((o) => o.name));
      assert.equal(new Set(all).size, OTHERS + 1, `seed ${run.seed}：自分と相手の名前に重なりがある ${all}`);
      for (const o of f.others) names.add(o.name);
    }
  }
  assert.ok(names.size <= NAME_COMBOS, `名前が ${names.size} 通りある（企画書は ${NAME_COMBOS} 通り）`);
  assert.ok(names.size >= NAME_COMBOS - 5, `${RUNS * 2} 大会で名前が ${names.size} 通りしか出ない（企画書は ${NAME_COMBOS} 通り）`);
  const { FORBIDDEN } = await import(pathToFileURL(path.resolve(__dirname, '..', '..', 'tools', 'check-words.mjs')).href);
  const res = FORBIDDEN.flatMap((g) => g.words.map((w) => new RegExp(w.pattern, 'iu')));
  for (const name of names) {
    const line = name.normalize('NFKC');
    assert.deepEqual(res.filter((re) => re.test(line)).map(String), [], `コンビ名「${name}」が禁止語に当たる`);
  }
});

test('8節 権利：コンビ名の語（上10×下10）の100通りすべてと、config のすべての文字列が、禁止語に当たらない。名前は上の語＋下の語', async () => {
  const names = Dopa.config.names;
  const upper = Array.from(names.upper);
  const lower = Array.from(names.lower);
  assert.equal(upper.length, 10, '上の語は10語');
  assert.equal(lower.length, 10, '下の語は10語');
  assert.equal(new Set(upper).size + new Set(lower).size, 20, '語に重なりがある');
  const { FORBIDDEN } = await import(pathToFileURL(path.resolve(__dirname, '..', '..', 'tools', 'check-words.mjs')).href);
  const res = FORBIDDEN.flatMap((g) => g.words.map((w) => new RegExp(w.pattern, 'iu')));
  const hit = (text) => res.filter((re) => re.test(String(text).normalize('NFKC'))).map(String);
  let combos = 0;
  for (const u of upper) {
    for (const l of lower) {
      combos += 1;
      assert.deepEqual(hit(u + l), [], `コンビ名「${u}${l}」が禁止語に当たる`);
    }
  }
  assert.equal(combos, NAME_COMBOS);
  // 結成のイベントの名前は、上の語＋下の語
  const formed = need(runs('normal')[0].events.find((e) => e.type === T.formed), 'formed');
  assert.equal(formed.name, formed.upper + formed.lower);
  // config のすべての文字列（札の名前、ラウンドの名前、画面の文言など）
  const strings = [];
  (function walk(x, where) {
    if (typeof x === 'string') strings.push([where, x]);
    else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) walk(v, `${where}.${k}`);
  })(Dopa.config, 'config');
  assert.ok(strings.length > 50, `config の文字列が ${strings.length} 個しかない`);
  for (const [where, text] of strings) assert.deepEqual(hit(text), [], `${where}「${text}」が禁止語に当たる`);
});

// ---------------------------------------------------------------------------
// 4節 能力・審査員
// ---------------------------------------------------------------------------
test('4節 能力は3つ（ネタ・しゃべり・華）。G〜Sの8段階で、S 80・A 70・B 60・C 50・D 40・E 30・F 20・G 0。地力は平均の切り捨て', () => {
  for (const run of runs('normal').slice(0, 150)) {
    for (const v of run.views) {
      if (!v.formed) continue;
      assert.deepEqual(Array.from(v.abilities, (a) => a.label), ABILITY_LABELS);
      for (const a of v.abilities) assert.equal(a.rank, RANKS.find(([, min]) => a.value >= min)[0], `${a.label}=${a.value}`);
      assert.equal(v.base, floorMean(values(v)), `seed ${run.seed}：地力 ${v.base}`);
    }
  }
});

test('4節 審査員：7人。肩書きは企画書の7つ。好きな能力は大会ごとに決まり、はじめは3人分が見える。予選に通るたびに1人分ずつ明かされ、決勝で全員', () => {
  const abilityKeys = Array.from(runs('normal')[0].views.find((v) => v.formed).abilities, (a) => a.key);
  const likeSeen = new Set();
  const patterns = new Set();
  for (const run of bothModes()) {
    let passes = 0;
    let finalDone = false;
    for (const step of run.log) {
      passes += step.events.filter((e) => e.type === T.prelim && e.passed).length;
      if (step.events.some((e) => e.type === T.finalScores)) finalDone = true;
      const v = step.after;
      assert.equal(v.judges.length, JUDGES);
      assert.deepEqual(Array.from(v.judges, (j) => j.title).sort(), JUDGE_TITLES.slice().sort(), `seed ${run.seed}：審査員の肩書き`);
      const shown = v.judges.filter((j) => j.visible);
      for (const j of v.judges) assert.equal(j.like !== null && j.like !== undefined, j.visible, `seed ${run.seed}：見えていない審査員の好みが漏れている`);
      for (const j of shown) {
        assert.ok(abilityKeys.includes(j.like), `seed ${run.seed}：好きな能力 ${j.like} が能力にない`);
        likeSeen.add(j.like);
      }
      if (v.phase === 'practice') assert.equal(shown.length, finalDone ? JUDGES : Math.min(JUDGES, FIRST_VISIBLE + passes), `seed ${run.seed}：ネタ合わせで見える審査員 ${shown.length} 人（予選に ${passes} 回通った）`);
    }
    for (const f of finalsOf(run)) {
      assert.equal(f.after.judges.filter((j) => j.visible).length, JUDGES, `seed ${run.seed}：決勝の舞台で全員が明かされない`);
      patterns.add(Array.from(f.after.judges, (j) => j.like).join(','));
    }
  }
  assert.deepEqual(Array.from(likeSeen).sort(), abilityKeys.slice().sort(), '3つの能力のどれもが好みとして出る');
  assert.ok(patterns.size > 20, `審査員の好みの並びが大会ごとに変わらない（${patterns.size} 通り）`);
});

// ---------------------------------------------------------------------------
// 5節 スロットの役
// ---------------------------------------------------------------------------
test('5節 札：3枚出る。札は企画書の5種類で、出る確率は 26・26・26・12・10%', () => {
  const count = Object.fromEntries(Object.keys(CARDS).map((k) => [k, 0]));
  let n = 0;
  for (const run of bothModes()) {
    for (const step of run.log) {
      if (step.after.phase !== 'practice' || step.before.phase === 'practice') continue; // ラウンドに入った手だけ数える
      assert.equal(step.after.cards.length, 3, `seed ${run.seed}：札が ${step.after.cards.length} 枚`);
      for (const c of step.after.cards) {
        assert.ok(c.label in CARDS, `seed ${run.seed}：札「${c.label}」は企画書にない`);
        count[c.label] += 1;
        n += 1;
      }
    }
  }
  for (const [label, p] of Object.entries(CARDS)) assertFreq(count[label], n, p, `札「${label}」の出やすさ`);
});

test('5節 札の効き方：ネタ書き・劇場の出番・営業まわりは能力1つ（×1.0）、合宿は3つ（×0.5）、単独ライブはいちばん低い能力（×1.5）。切り捨てで、伸びが1以上なら最低1', () => {
  const used = {};
  for (const run of bothModes()) {
    for (const step of pickedSteps(run)) {
      const label = step.card.label;
      assert.ok(label in CARDS, `seed ${run.seed}：札「${label}」は企画書にない`);
      assert.ok(Array.from(step.before.cards, (c) => c.label).includes(label), `seed ${run.seed}：出ていない札「${label}」を使った`);
      used[label] = (used[label] || 0) + 1;
      const keys = Array.from(step.before.abilities, (a) => a.key);
      const single = { ネタ書き: 0, 劇場の出番: 1, 営業まわり: 2 };
      if (label in single) {
        assert.equal(step.grows.length, 1);
        assert.equal(step.grows[0].ability, keys[single[label]], `seed ${run.seed}：札「${label}」が違う能力に効いた`);
        assert.equal(step.grows[0].mult, 1.0);
      } else if (label === '合宿') {
        assert.equal(step.grows.length, 3, `seed ${run.seed}：合宿のリールが ${step.grows.length} 本`);
        assert.deepEqual(step.grows.map((g) => g.ability).sort(), keys.slice().sort());
        for (const g of step.grows) assert.equal(g.mult, 0.5);
      } else {
        assert.equal(label, '単独ライブ');
        assert.equal(step.grows.length, 1);
        const lowest = Math.min(...values(step.before));
        const target = step.before.abilities.find((a) => a.key === step.grows[0].ability);
        assert.equal(target.value, lowest, `seed ${run.seed}：単独ライブがいちばん低い能力に効いていない`);
        assert.equal(step.grows[0].mult, 1.5);
      }
      for (const g of step.grows) {
        const exp = g.raw >= 1 ? Math.max(1, Math.floor(g.raw * g.mult)) : 0;
        const was = step.before.abilities.find((a) => a.key === g.ability).value;
        assert.equal(g.before, was, `seed ${run.seed}：growthReel.before が view と違う`);
        if (was + exp <= CAP) {
          assert.equal(g.growth, exp, `seed ${run.seed}：札「${label}」、リールの伸び ${g.raw} × ${g.mult} → ${g.growth}（期待 ${exp}）`);
          assert.equal(g.after, was + exp);
        } else {
          assert.equal(g.after, CAP);
          assert.ok(g.growth <= exp);
        }
        assert.equal(step.after.abilities.find((a) => a.key === g.ability).value, g.after, `seed ${run.seed}：view の能力が伸びのあとと違う`);
      }
    }
  }
  for (const label of Object.keys(CARDS)) assert.ok(used[label] > 0, `札「${label}」が一度も選ばれていない`);
});

const tierOf = (raw) => GROWTH.findIndex(([lo, hi]) => raw >= lo && raw <= hi);

test('5節 伸びのリール：役の伸びは 0・6〜8・11〜14・18〜22・28〜32・45〜50。通常の確率は 12・40・28・14・5・1%', () => {
  const count = GROWTH.map(() => 0);
  let n = 0;
  for (const run of runs('normal')) {
    for (const step of pickedSteps(run)) {
      for (const g of step.grows) {
        const tier = tierOf(g.raw);
        assert.ok(tier >= 0, `seed ${run.seed}：リールの伸び ${g.raw} は企画書の幅にない`);
        count[tier] += 1;
        n += 1;
      }
    }
  }
  GROWTH.forEach(([, , pct], i) => assertFreq(count[i], n, pct / 100, `伸びの役 ${i}（通常）`));
});

test('5節 出来のリール：足し引きは −12・−5・0・+5・+10・+18。通常の確率は 8・20・34・24・11・3%', () => {
  const count = SHOW.map(() => 0);
  let n = 0;
  for (const run of runs('normal')) {
    for (const s of performSteps(run)) {
      for (const r of s.reels) {
        const i = SHOW.findIndex(([d]) => d === r.delta);
        assert.ok(i >= 0, `seed ${run.seed}：出来 ${r.delta} は企画書の役にない`);
        count[i] += 1;
        n += 1;
      }
    }
  }
  SHOW.forEach(([d, pct], i) => assertFreq(count[i], n, pct / 100, `出来の役 ${d}（通常）`));
});

// ---------------------------------------------------------------------------
// 6節 難易度モード
// ---------------------------------------------------------------------------
test('6節 接待：伸びの特大以上と出来の大ウケ以上が4.0倍になり、全体が合計1に割り戻される', () => {
  const growCount = GROWTH.map(() => 0);
  const showCount = SHOW.map(() => 0);
  let gn = 0;
  let sn = 0;
  for (const run of runs('easy')) {
    for (const step of pickedSteps(run)) for (const g of step.grows) { growCount[tierOf(g.raw)] += 1; gn += 1; }
    for (const s of performSteps(run)) for (const r of s.reels) { showCount[SHOW.findIndex(([d]) => d === r.delta)] += 1; sn += 1; }
  }
  const boosted = (pcts, idx) => {
    const w = pcts.map((p, i) => (idx.includes(i) ? p * BOOST : p));
    const sum = w.reduce((a, b) => a + b, 0);
    return w.map((x) => x / sum);
  };
  const gp = boosted(GROWTH.map((g) => g[2]), GROWTH_BOOSTED);
  const sp = boosted(SHOW.map((s) => s[1]), SHOW_BOOSTED);
  growCount.forEach((c, i) => assertFreq(c, gn, gp[i], `伸びの役 ${i}（接待）`));
  showCount.forEach((c, i) => assertFreq(c, sn, sp[i], `出来の役 ${i}（接待）`));
});

test('6節 接待は通常より決勝に進みやすい', () => {
  const rate = (mode) => runs(mode).filter((r) => finalsOf(r).length).length / RUNS;
  assert.ok(rate('easy') > rate('normal'), `接待 ${rate('easy')} / 通常 ${rate('normal')}`);
});

// ---------------------------------------------------------------------------
// 5節 決勝の点数・最終決戦の票
// ---------------------------------------------------------------------------
// その審査員の重みでの地力（好きな能力の重み2、ほかは1。切り捨て）
function weightedPower(abilities, like) {
  const w = abilities.map((a) => (a.key === like ? WEIGHT_FAVORITE : WEIGHT_OTHER));
  return Math.floor(abilities.reduce((sum, a, i) => sum + a.value * w[i], 0) / w.reduce((a, b) => a + b, 0));
}
// 企画書の式の中心と、揺れ（±2）と切り捨てを含めた幅
function scoreRange(power, delta) {
  const center = FINAL.base + (power - 50) * FINAL.powerCoef + delta * FINAL.showCoef;
  return [clamp(Math.floor(center) - FINAL.jitter - 1, FINAL.min, FINAL.max), clamp(Math.ceil(center) + FINAL.jitter + 1, FINAL.min, FINAL.max)];
}

test('5節 決勝：出番は1〜10番目。相手9組の合計は 555〜625（平均590）。自分の点数は審査員ごとに 70〜99 で式の幅に収まる。上位3組が最終決戦へ。暫定の上位3組が出る', () => {
  const orders = new Set();
  const othersAll = [];
  let finalsSeen = 0;
  for (const run of bothModes()) {
    for (const f of finalsOf(run)) {
      finalsSeen += 1;
      assert.equal(f.scores.length, JUDGES);
      assert.equal(f.others.length, OTHERS, `seed ${run.seed}：相手が ${f.others.length} 組`);
      assert.ok(Number.isInteger(f.order) && f.order >= ORDER_RANGE[0] && f.order <= ORDER_RANGE[1], `seed ${run.seed}：出番 ${f.order}`);
      orders.add(f.order);
      assert.deepEqual(f.board.map((b) => b.order).sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], `seed ${run.seed}：10組の出番が1〜10でそろわない`);
      for (const o of f.others) {
        assert.ok(o.total >= OTHERS_RANGE[0] && o.total <= OTHERS_RANGE[1], `seed ${run.seed}：相手の合計 ${o.total}`);
        othersAll.push(o.total);
      }
      assert.equal(f.reelCount, 1, `seed ${run.seed}：決勝の出来のリールが ${f.reelCount} 本（1本だけ回し、7人で共通）`);
      f.scores.forEach((s, j) => {
        assert.ok(Number.isInteger(s.score) && s.score >= FINAL.min && s.score <= FINAL.max, `seed ${run.seed}：審査員 ${j} の点数 ${s.score}`);
        const power = weightedPower(Array.from(f.before.abilities), s.like);
        assert.equal(s.weighted, power, `seed ${run.seed}：審査員 ${j}（${s.title}）の重みでの地力 ${s.weighted}（期待 ${power}）`);
        const [lo, hi] = scoreRange(power, f.delta);
        assert.ok(s.score >= lo && s.score <= hi, `seed ${run.seed}：審査員 ${j}（${s.title}）の点数 ${s.score}。式から期待する幅は ${lo}〜${hi}（地力 ${power}、出来 ${f.delta}）`);
      });
      assert.equal(f.total, f.scores.reduce((a, s) => a + s.score, 0), `seed ${run.seed}：合計が7人の和でない`);
      assert.ok(f.total <= FINAL_MAX_TOTAL);
      // 上位3組
      const totals = f.board.map((b) => b.total).sort((a, b) => b - a);
      assert.deepEqual(f.top.map((t) => t.total), totals.slice(0, 3), `seed ${run.seed}：最終の上位3組が合計の高い順でない`);
      // 順位：合計の高い順。同点は出番の早いほうが上（企画書 2節）
      const above = f.others.filter((o) => o.total > f.total || (o.total === f.total && o.order < f.order)).length;
      assert.equal(f.rank, above + 1, `seed ${run.seed}：順位 ${f.rank}（自分より上の相手 ${above} 組）`);
      assert.equal(f.advanced, f.rank <= 3, `seed ${run.seed}：順位 ${f.rank} なのに advanced=${f.advanced}`);
      assert.equal(f.advanced, f.top.some((t) => t.me), `seed ${run.seed}：advanced と上位3組の中身が食い違う`);
      assert.equal(showdownsOf(run).length, f.advanced ? 1 : 0, `seed ${run.seed}：最終決戦に進むのは上位3組だけ`);
      // 暫定：自分より先に出た組だけでの上位3組
      const earlier = f.board.filter((b) => !b.me && b.order < f.order).map((b) => b.total).sort((a, b) => b - a).slice(0, 3);
      assert.deepEqual(f.provisionalBefore.map((t) => t.total), earlier, `seed ${run.seed}：自分の番の前の暫定の上位3組`);
    }
  }
  assert.ok(finalsSeen >= 20, `決勝まで進んだ大会が ${finalsSeen} しかなく、確かめきれない`);
  assert.ok(orders.size >= 8, `出番が ${orders.size} 通りしか出ない`);
  const mean = othersAll.reduce((a, b) => a + b, 0) / othersAll.length;
  assert.ok(Math.abs(mean - OTHERS_MEAN) < 5, `相手の合計の平均 ${mean.toFixed(1)}（企画書 ${OTHERS_MEAN}）`);
});

test('5節 最終決戦：審査員7人が1票ずつ。各審査員は、その目での点数がいちばん高い組に入れる。いちばん多い組が優勝（同数なら決勝の合計点が高いほう）', () => {
  let seen = 0;
  let won = 0;
  for (const run of bothModes()) {
    const finals = finalsOf(run);
    for (const s of showdownsOf(run)) {
      seen += 1;
      assert.equal(s.entries.length, 3);
      assert.deepEqual(s.entries.map((e) => e.name).sort(), finals[0].top.map((t) => t.name).sort(), `seed ${run.seed}：最終決戦の3組が決勝の上位3組と違う`);
      assert.equal(s.votes.length, JUDGES);
      assert.equal(s.reelCount, 1, `seed ${run.seed}：最終決戦の出来のリールが ${s.reelCount} 本`);
      const meIdx = s.entries.findIndex((e) => e.me);
      assert.ok(meIdx >= 0);
      const judges = s.after.judges;
      s.votes.forEach((v, j) => {
        assert.ok([0, 1, 2].includes(v.to), `seed ${run.seed}：票 ${v.to}`);
        assert.equal(v.scores.length, 3);
        assert.equal(v.scores[v.to], Math.max(...v.scores), `seed ${run.seed}：審査員 ${j} が、点数のいちばん高い組に入れていない（${v.scores} → ${v.to}）`);
        assert.equal(v.toMe, v.to === meIdx);
        // 自分の点数：決勝と同じ式
        const power = weightedPower(Array.from(s.before.abilities), judges[j].like);
        const [lo, hi] = scoreRange(power, s.delta);
        assert.ok(v.scores[meIdx] >= lo && v.scores[meIdx] <= hi, `seed ${run.seed}：審査員 ${j} の見た自分の点数 ${v.scores[meIdx]}（式から ${lo}〜${hi}）`);
        // 相手の点数：決勝の点数の1人分の平均＋揺れ −4〜+4
        s.entries.forEach((e, k) => {
          if (k === meIdx) return;
          const avg = e.finalTotal / JUDGES;
          assert.ok(Math.abs(v.scores[k] - avg) <= VOTE_JITTER + 1, `seed ${run.seed}：相手の点数 ${v.scores[k]}（決勝の1人分の平均 ${avg.toFixed(1)} ± ${VOTE_JITTER}）`);
        });
      });
      assert.deepEqual(s.counts, [0, 1, 2].map((k) => s.votes.filter((v) => v.to === k).length), `seed ${run.seed}：票の集計`);
      assert.equal(s.counts.reduce((a, b) => a + b, 0), JUDGES);
      const max = Math.max(...s.counts);
      assert.equal(s.counts[s.winner], max, `seed ${run.seed}：優勝が最多の票でない（票 ${s.counts}、優勝 ${s.winner}）`);
      const tied = s.entries.filter((_, k) => s.counts[k] === max);
      assert.equal(s.entries[s.winner].finalTotal, Math.max(...tied.map((e) => e.finalTotal)), `seed ${run.seed}：同数のとき、決勝の合計点が高いほうが勝っていない`);
      assert.equal(s.won, s.winner === meIdx);
      assert.equal(s.won, s.place === 1);
      assert.ok([1, 2, 3].includes(s.place));
      if (s.won) won += 1;
    }
  }
  assert.ok(seen >= 10, `最終決戦まで進んだ大会が ${seen} しかなく、確かめきれない`);
  assert.ok(won > 0 && won < seen, `優勝 ${won} / 最終決戦 ${seen}：勝ちと負けの両方が出る`);
});

// ---------------------------------------------------------------------------
// 9節 U9：見込みの目安
// ---------------------------------------------------------------------------
test('9節 U9：予選のネタ合わせに「次のラウンドを通る見込み：高い／五分／厳しい」の目安が出て、高いほど実際に通りやすい', () => {
  const stat = { 高い: [0, 0], 五分: [0, 0], 厳しい: [0, 0] };
  for (const run of bothModes()) {
    const rounds = prelimRounds(run);
    let idx = 0;
    for (const step of run.log) {
      if (step.after.phase !== 'practice' || step.before.phase === 'practice') continue;
      const v = step.after;
      if (v.round.kind !== 'prelim') continue;
      assert.ok(v.outlook, `seed ${run.seed}：予選のネタ合わせに見込みがない`);
      assert.ok(v.outlook.label in stat, `見込み「${v.outlook.label}」`);
      const r = rounds[idx];
      idx += 1;
      assert.ok(r, `seed ${run.seed}：ネタ合わせのあとに舞台がない`);
      stat[v.outlook.label][1] += 1;
      if (r.passed) stat[v.outlook.label][0] += 1;
    }
  }
  const rate = (k) => stat[k][0] / stat[k][1];
  for (const k of Object.keys(stat)) assert.ok(stat[k][1] > 0, `見込み「${k}」が一度も出ない`);
  if (stat.高い[1] >= 30 && stat.厳しい[1] >= 30) assert.ok(rate('高い') > rate('厳しい'), `実際の通過率：高い ${rate('高い')}、五分 ${rate('五分')}、厳しい ${rate('厳しい')}`);
});

// ---------------------------------------------------------------------------
// 7節 保存・解放（api.md 8節）
// ---------------------------------------------------------------------------
test('7節 保存：キーは dopamanzai.v1。名鑑は新しい順に30組まで。敗退も残る。優勝・決勝進出の回数と最高得点が合う。往復しても同じ', () => {
  assert.equal(Dopa.config.storage.key, STORAGE_KEY);
  let profile = Dopa.save.empty();
  const all = runs('easy').slice(0, 45);
  let wins = 0;
  let finals = 0;
  let best = null;
  all.forEach((run, i) => {
    const frozen = JSON.stringify(profile);
    const added = Dopa.save.add(profile, run.state);
    assert.equal(JSON.stringify(profile), frozen, 'save.add が渡された profile を書き換えた');
    profile = added.profile;
    const f = finalsOf(run)[0];
    if (overOf(run)[0].won) wins += 1;
    if (f) {
      finals += 1;
      best = Math.max(best === null ? -Infinity : best, f.total);
    }
    assert.equal(profile.played, i + 1);
    assert.equal(profile.records.length, Math.min(i + 1, RECORDS_MAX), `${i + 1} 組めのあとの名鑑の数`);
    assert.equal(profile.records[0].name, need(run.events.find((e) => e.type === T.formed), 'formed').name, '名鑑の先頭が、いま終わった大会（新しい順）でない');
  });
  assert.equal(profile.wins, wins);
  assert.equal(profile.finals, finals);
  assert.equal(profile.best, best);
  assert.ok(profile.wins > 0, '優勝が1回もなく、確かめきれない');
  for (const r of profile.records) for (const k of ['name', 'combo', 'mode', 'reached', 'won', 'score']) assert.ok(k in r, `名鑑の記録に ${k} がない`);
  const back = Dopa.save.parse(Dopa.save.serialize(profile));
  assert.equal(back.broken, false);
  assert.deepEqual(JSON.parse(JSON.stringify(back.profile)), JSON.parse(JSON.stringify(profile)), '保存して読み戻すと変わる');
});

test('3節・7節 型の解放：コント漫才は「どこかで決勝に進んだら」、ダブルボケは「どこかで優勝したら」。解放は保存され、次の大会で選べる', () => {
  let profile = Dopa.save.empty();
  assert.deepEqual(Array.from(profile.unlocked).filter((k) => k !== 'shabekuri'), []);
  let sawKonto = false;
  let sawDouble = false;
  for (const run of runs('easy')) {
    const reachedFinal = finalsOf(run).length > 0;
    const won = overOf(run)[0].won;
    const added = Dopa.save.add(profile, run.state);
    const before = Array.from(profile.unlocked);
    const after = Array.from(added.profile.unlocked);
    if (reachedFinal) assert.ok(after.includes('konto'), `seed ${run.seed}：決勝に進んだのにコント漫才が解放されない`);
    if (won) assert.ok(after.includes('double'), `seed ${run.seed}：優勝したのにダブルボケが解放されない`);
    if (!before.includes('konto') && !reachedFinal) assert.ok(!after.includes('konto'), `seed ${run.seed}：決勝に進んでいないのにコント漫才が解放された`);
    if (!before.includes('double') && !won) assert.ok(!after.includes('double'), `seed ${run.seed}：優勝していないのにダブルボケが解放された`);
    for (const k of after) assert.ok(before.includes(k) || Array.from(added.unlocked, (u) => u.combo || u).includes(k), `seed ${run.seed}：新しく解放した型が add の unlocked に出ない`);
    if (after.includes('konto')) sawKonto = true;
    if (after.includes('double')) sawDouble = true;
    profile = added.profile;
    if (sawKonto && sawDouble) break;
  }
  assert.ok(sawKonto && sawDouble, '2つの型が解放される場面が確かめられない');
  // 保存した解放を create に渡すと、その型が選べる
  const state = Dopa.engine.create({ seed: 9, mode: 'normal', unlocked: Array.from(profile.unlocked) });
  assert.deepEqual(Array.from(Dopa.engine.actions(state)).filter((a) => a.type === 'form').map((a) => a.combo).sort(), ['double', 'konto', 'shabekuri']);
});
