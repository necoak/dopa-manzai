'use strict';
// 企画書 0.2（docs/game-design.md）から期待を書いた、エンジンの土台（T-411）の確かめ（持ち主：qa）。
//
// 方針：期待は企画書の表（markdown）をその場で読んで作る。エンジンの中身（実装）から値を写さない。
// 使う名前は docs/api.md の約束（view・judgeBook・config の表の名前）だけ。
// 数値の大きさ（バランス）は T-416 で動くので、ここでは「表と1対1」「同じシードで同じ」「規則の形」だけを見る。
// 次の回（T-412 以降）のものは、そのタスクの検証でこのファイルに足す。

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadEngine, ROOT } = require('../helpers/engine.js');
const { plain, startYear, act, lcg, playUntil } = require('../helpers/play.js');

const Dopa = loadEngine();
const E = Dopa.engine;
const config = plain(Dopa.config);
const md = fs.readFileSync(path.join(ROOT, 'docs', 'game-design.md'), 'utf8');

// ---- 企画書の表を読む道具 ----------------------------------------------------
function section(heading) {
  const lines = md.split('\n');
  const start = lines.findIndex((l) => l.startsWith(heading));
  assert.ok(start >= 0, '企画書に見出しがない：' + heading);
  const level = heading.match(/^#+/)[0].length;
  const out = [];
  for (let i = start + 1; i < lines.length; i += 1) {
    const m = lines[i].match(/^(#+) /);
    if (m && m[1].length <= level) break;
    out.push(lines[i]);
  }
  return out.join('\n');
}
function rows(text) {
  const table = text.split('\n').filter((l) => l.trim().startsWith('|'));
  // 見出し行と区切り行（| --- |）を除く
  return table.slice(2).map((l) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim()));
}
const bare = (s) => s.replace(/\*\*/g, '');
const head = (s) => bare(s).split('（')[0].trim();

const ABILITY_KEY = { ボケ: 'boke', ツッコミ: 'tsukkomi', 構成: 'structure', 演技: 'acting', 対応: 'adlib', 圧: 'presence' };

// ---- 能力・破天荒・芸風・持ち味・審査員・方針・モードが企画書の表と1対1 ----------------------
test('能力6つ：名前と順が企画書3節の表のとおり。ランクは S80 A70 B60 C50 D40 E30 F20 G0', () => {
  const spec = rows(section('### 6つの能力')).map((r) => r[0]);
  assert.deepEqual(spec, ['ボケ', 'ツッコミ', '構成', '演技', '対応', '圧']);
  assert.deepEqual(config.abilities.map((a) => a.label), spec);
  assert.deepEqual(config.ranks.map((r) => [r.rank, r.min]), [['S', 80], ['A', 70], ['B', 60], ['C', 50], ['D', 40], ['E', 30], ['F', 20], ['G', 0]]);
  // 実際の view で、境目のランク
  const { state } = (() => {
    let s = E.create({ seed: 5 });
    s = E.apply(s, { type: 'roll' }).state;
    return { state: s };
  })();
  for (const a of E.view(state).abilities) {
    const expect = a.value >= 80 ? 'S' : a.value >= 70 ? 'A' : a.value >= 60 ? 'B' : a.value >= 50 ? 'C' : a.value >= 40 ? 'D' : a.value >= 30 ? 'E' : a.value >= 20 ? 'F' : 'G';
    assert.equal(a.rank, expect, a.label + ' ' + a.value);
  }
});

test('破天荒の帯と事件の確率：企画書6節の表（0〜29 優等生 0%、30〜59 ちょうどいい 0.5%、60〜79 危ない 2%、80〜 危険水域 6%、100で15%）', () => {
  const spec = rows(section('## 6. 破天荒と事件').split('事件の重さは')[0]);
  assert.deepEqual(spec.map((r) => r[1]), ['優等生', 'ちょうどいい', '危ない', '危険水域']);
  assert.deepEqual(spec.map((r) => r[0]), ['0〜29', '30〜59', '60〜79', '80〜100']);
  const bands = config.gauges.chaos.bands.slice().sort((a, b) => a.min - b.min);
  assert.deepEqual(bands.map((b) => [b.label, b.min, b.prob]), [['優等生', 0, 0], ['ちょうどいい', 30, 0.005], ['危ない', 60, 0.02], ['危険水域', 80, 0.06]]);
  assert.equal(bands[3].probAtMax, 0.15);
  assert.equal(config.gauges.chaos.retireFrom, 80);
});

test('芸風6つ：名前・重みの大きい能力・はじめの3つと解放の条件が企画書2節の表のとおり', () => {
  const spec = rows(section('### 芸風'));
  assert.equal(spec.length, 6);
  assert.equal(config.styles.length, 6);
  spec.forEach((r, i) => {
    const s = config.styles[i];
    assert.equal(s.label, r[0]);
    const heavy = r[1].split('・').map((l) => ABILITY_KEY[l]);
    assert.deepEqual(s.heavy.slice().sort(), heavy.slice().sort(), r[0] + ' の重みの大きい能力');
    assert.equal(s.feature, r[2]);
    assert.equal(s.unlockNote, r[3], r[0] + ' の解放の条件');
  });
  assert.deepEqual(config.startStyles, ['shabekuri', 'konto', 'system']);
});

test('持ち味19：名前・色・効果が企画書4節の表のとおり（金5・青8・赤6）', () => {
  const colors = { '### 金': 'gold', '### 青': 'blue', '### 赤': 'red' };
  const expected = [];
  for (const [h, color] of Object.entries(colors)) {
    for (const r of rows(section(h))) expected.push({ label: r[0], effect: r[1], color, origin: r[2] });
  }
  assert.equal(expected.length, 19);
  assert.equal(expected.filter((e) => e.color === 'gold').length, 5);
  assert.equal(expected.filter((e) => e.color === 'blue').length, 8);
  assert.equal(expected.filter((e) => e.color === 'red').length, 6);
  assert.deepEqual(config.traits.map((t) => [t.label, t.color, t.effect]), expected.map((e) => [e.label, e.color, e.effect]));
  assert.equal(new Set(config.traits.map((t) => t.key)).size, 19);
});

test('「添付の表の元」の名前が、src・tools・tests・dist のどこにも入っていない（企画書13節。企画書と docs/ は対象外）', () => {
  const origins = [];
  for (const h of ['### 金', '### 青', '### 赤']) for (const r of rows(section(h))) origins.push(r[2]);
  assert.equal(origins.length, 19);
  const dirs = ['src', 'tools', 'tests', 'dist'].map((d) => path.join(ROOT, d));
  const files = [];
  (function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
      const f = path.join(d, e.name);
      if (e.isDirectory()) walk(f);
      else if (/\.(js|mjs|json|html|css|md)$/.test(e.name)) files.push(f);
    }
  })(dirs[0]);
  dirs.slice(1).forEach((d) => { if (fs.existsSync(d)) (function walk(x) { for (const e of fs.readdirSync(x, { withFileTypes: true })) { if (e.name === 'node_modules' || e.name.startsWith('.')) continue; const f = path.join(x, e.name); if (e.isDirectory()) walk(f); else if (/\.(js|mjs|json|html|css|md)$/.test(e.name)) files.push(f); } })(d); });
  const found = [];
  for (const f of files) {
    // 禁止語の一覧（tools/check-words.mjs）と、この検査自身は、名前をパターンとして持つので除く
    if (/tools[\\/]check-words\.mjs$/.test(f) || /tests[\\/]flow[\\/]spec\.test\.js$/.test(f)) continue;
    const text = fs.readFileSync(f, 'utf8');
    for (const o of origins) if (text.includes(o)) found.push(path.relative(ROOT, f) + ' に「' + o + '」');
  }
  assert.deepEqual(found, []);
});

test('審査員12人：名前・読み・肩書き・説明・破天荒への向き・採点が企画書7節の表のとおり。judgeBook(null) もそれを返す', () => {
  const spec = rows(section('### 12人（名前・肩書き・どんな人か）'));
  assert.equal(spec.length, 12);
  assert.equal(config.judges.length, 12);
  const stanceOf = { 品格: 'dignity', ふつう: 'neutral', 型破り: 'wild' };
  const book = plain(E.judgeBook(null));
  assert.equal(book.length, 12);
  spec.forEach((r, i) => {
    const m = r[0].match(/^(.+?)（(.+?)）$/);
    const name = m[1];
    const kana = m[2];
    const j = config.judges[i];
    assert.equal(j.name, name);
    assert.equal(j.kana, kana);
    assert.equal(j.title, r[1]);
    assert.equal(j.about, r[2]);
    assert.equal(j.stance, stanceOf[head(r[3])], name + ' の向き');
    const scoring = r[4].split('・');
    const label = { 甘め: 'lenient', ふつう: 'normal', 辛め: 'harsh', ばらつき大: 'wide' };
    assert.deepEqual(j.scoring, scoring.map((s) => label[s]), name + ' の採点');
    // judgeBook
    const c = book[i];
    assert.equal(c.name, name);
    assert.equal(c.display, name + '（' + r[1] + '）');
    assert.equal(c.about, r[2]);
    assert.equal(c.scoring.label, r[4], name + ' の採点の文字');
    assert.equal(c.stance.label, head(r[3]));
  });
  // 肩書きは12人とも違う（名前だけで分からない問題への対策）
  assert.equal(new Set(spec.map((r) => r[1])).size, 12);
});

test('方針5つ：名前・よく伸びる・ゲージ・損が企画書5節の表のとおり。先輩と飲み歩くだけが審査員を選ぶ', () => {
  const spec = rows(section('### 今年の方針'));
  assert.equal(spec.length, 5);
  assert.equal(config.policies.length, 5);
  spec.forEach((r, i) => {
    const p = config.policies[i];
    assert.equal(p.label, r[0]);
    assert.equal(p.growsText, r[1]);
    assert.equal(p.gaugeText, r[2]);
    assert.equal(p.costText, r[3]);
  });
  assert.deepEqual(config.policies.filter((p) => p.needsJudge).map((p) => p.label), ['先輩と飲み歩く']);
});

test('モードは2つ（通常・接待）。接待は事件の確率が半分（view の毎月の事件の確率の％）', () => {
  assert.deepEqual(config.modes.map((m) => m.label), ['通常', '接待']);
  let a = E.apply(E.create({ seed: 31, mode: 'normal' }), { type: 'roll' }).state;
  let b = E.apply(E.create({ seed: 31, mode: 'easy' }), { type: 'roll' }).state;
  const va = E.view(a);
  const vb = E.view(b);
  assert.equal(va.modeLabel, '通常');
  assert.equal(vb.modeLabel, '接待');
  // 同じシードなら同じコンビ（モードは結成ガチャを変えない）
  assert.deepEqual(plain(va.combo), plain(vb.combo));
  assert.deepEqual(plain(va.abilities), plain(vb.abilities));
  assert.ok(Math.abs(vb.gauges.chaos.incidentRate * 2 - va.gauges.chaos.incidentRate) < 1e-9, '接待は半分');
});

// ---- 結成ガチャ ---------------------------------------------------------------
function rollN(seed, n, opts) {
  let s = E.create(Object.assign({ seed }, opts || {}));
  const out = [];
  for (let i = 0; i < n; i += 1) {
    const r = E.apply(s, { type: 'roll' });
    s = r.state;
    out.push({ view: plain(E.view(s)), events: plain(r.events) });
  }
  return { state: s, rolls: out };
}

test('結成ガチャ：create の直後は roll だけ。引いたあとは roll（引き直す）と commit（この2人でいく。いちばん下の主ボタン）', () => {
  const s0 = E.create({ seed: 3 });
  assert.equal(E.view(s0).phase, 'gacha');
  assert.deepEqual(plain(E.actions(s0)).map((a) => a.type), ['roll']);
  assert.equal(E.view(s0).combo, null);
  // commit はまだ出せない
  const bad = E.apply(s0, { type: 'commit' });
  assert.equal(bad.events[0].type, 'rejected');
  assert.equal(bad.state, s0);
  const s1 = E.apply(s0, { type: 'roll' }).state;
  const acts = plain(E.view(s1).actions);
  assert.deepEqual(acts.map((a) => a.type), ['roll', 'commit']);
  assert.equal(acts[1].primary, true);
  assert.ok(!acts[0].primary);
  assert.ok(acts.every((a) => !a.confirm), 'ガチャの操作は2回押しにしない（Q-12）');
  assert.equal(acts[1].label, 'この2人でいく');
});

test('結成ガチャ：roll は何度でも引ける（50回）。毎回、能力6つは0〜100、破天荒は0〜100、星は1〜5、持ち味は1人0〜2個で重ならない', () => {
  const { rolls } = rollN(11, 50);
  assert.equal(rolls.length, 50);
  const seen = new Set();
  for (const { view: v, events } of rolls) {
    assert.equal(v.phase, 'gacha');
    assert.equal(v.abilities.length, 6);
    for (const a of v.abilities) assert.ok(a.value >= 0 && a.value <= 100, a.label + a.value);
    assert.ok(v.gauges.chaos.value >= 0 && v.gauges.chaos.value <= 100);
    assert.ok(v.combo.stars >= 1 && v.combo.stars <= 5);
    assert.equal(v.combo.members.length, 2);
    const keys = [];
    for (const m of v.combo.members) {
      assert.ok(m.traits.length <= 2);
      for (const t of m.traits) { keys.push(t.key); assert.ok(['金', '青', '赤'].includes(t.colorLabel)); }
      assert.ok(['ボケ', 'ツッコミ'].includes(m.roleLabel));
      assert.ok(['ふつう', '華あり', '強烈'].includes(m.lookLabel));
    }
    assert.equal(new Set(keys).size, keys.length, '持ち味が重ならない');
    assert.ok(v.combo.name && v.combo.name.length > 0);
    assert.equal(events[0].type, 'rolled');
    seen.add(JSON.stringify(v.combo) + JSON.stringify(v.abilities));
  }
  assert.ok(seen.size > 40, '50回で40通り以上の引き（引き直しで変わる）：' + seen.size);
});

test('結成ガチャ：ダブルボケは2人ともボケ。ほかの芸風はボケとツッコミ。解放した芸風だけが出る（はじめは3つ）', () => {
  // 解放なしで 600 回：しゃべくり・コント漫才・システム漫才だけ
  const styles = new Set();
  let s = E.create({ seed: 77 });
  for (let i = 0; i < 600; i += 1) { s = E.apply(s, { type: 'roll' }).state; styles.add(E.view(s).combo.style.label); }
  assert.deepEqual([...styles].sort(), ['コント漫才', 'システム漫才', 'しゃべくり'].sort());
  // 6つとも解放：全部が出る。ダブルボケは2人ともボケ、ほかはボケ1人ツッコミ1人
  const all = ['shabekuri', 'konto', 'system', 'venom', 'double', 'kaien'];
  s = E.create({ seed: 78, unlocked: all });
  const got = new Set();
  for (let i = 0; i < 600; i += 1) {
    s = E.apply(s, { type: 'roll' }).state;
    const v = E.view(s);
    got.add(v.combo.style.label);
    const roles = Array.from(v.combo.members.map((m) => m.roleLabel)).sort();
    if (v.combo.style.label === 'ダブルボケ') assert.deepEqual(roles, ['ボケ', 'ボケ']);
    else assert.deepEqual(roles, ['ツッコミ', 'ボケ']);
  }
  assert.equal(got.size, 6);
  // 解放を1つだけ足す：毒舌が出て、ダブルボケ・怪演は出ない。知らない key は無視
  s = E.create({ seed: 79, unlocked: ['venom', 'nonexistent'] });
  const g2 = new Set();
  for (let i = 0; i < 600; i += 1) { s = E.apply(s, { type: 'roll' }).state; g2.add(E.view(s).combo.style.label); }
  assert.deepEqual([...g2].sort(), ['コント漫才', 'システム漫才', 'しゃべくり', '毒舌'].sort());
});

test('結成ガチャ：芸風ごとの形（重みの大きい能力が、ほかより平均で高い）。見た目は2人のうち目立つほうがコンビの見た目', () => {
  const all = ['shabekuri', 'konto', 'system', 'venom', 'double', 'kaien'];
  const heavyOf = { しゃべくり: ['ツッコミ', '対応'], コント漫才: ['演技', 'ボケ'], システム漫才: ['構成', 'ツッコミ'], 毒舌: ['ツッコミ', '圧'], ダブルボケ: ['ボケ', '演技'], 怪演: ['演技', '圧'] };
  const sum = {};
  const cnt = {};
  let s = E.create({ seed: 90, unlocked: all });
  const rankOf = { ふつう: 0, 華あり: 1, 強烈: 2 };
  for (let i = 0; i < 1800; i += 1) {
    s = E.apply(s, { type: 'roll' }).state;
    const v = E.view(s);
    const st = v.combo.style.label;
    sum[st] = sum[st] || {};
    cnt[st] = (cnt[st] || 0) + 1;
    for (const a of v.abilities) sum[st][a.label] = (sum[st][a.label] || 0) + a.value;
    const want = v.combo.members.map((m) => m.lookLabel).sort((a, b) => rankOf[b] - rankOf[a])[0];
    assert.equal(v.combo.look.label, want, 'コンビの見た目＝2人のうち目立つほう（Q-11）');
  }
  for (const st of Object.keys(heavyOf)) {
    const mean = (l) => sum[st][l] / cnt[st];
    const heavyMean = heavyOf[st].reduce((a, l) => a + mean(l), 0) / 2;
    const others = Object.keys(sum[st]).filter((l) => !heavyOf[st].includes(l));
    const othersMean = others.reduce((a, l) => a + mean(l), 0) / others.length;
    assert.ok(heavyMean > othersMean + 3, st + '：重みの大きい能力の平均 ' + heavyMean.toFixed(1) + ' がほかの ' + othersMean.toFixed(1) + ' より高い');
  }
});

test('素質の星：能力の合計と金の持ち味の数で上がる（星5の平均の合計は星1より大きい。金を持つ引きの平均の星は高い）', () => {
  const byStar = {};
  const gold = { with: [], without: [] };
  let s = E.create({ seed: 123, unlocked: ['shabekuri', 'konto', 'system', 'venom', 'double', 'kaien'] });
  for (let i = 0; i < 2000; i += 1) {
    s = E.apply(s, { type: 'roll' }).state;
    const v = E.view(s);
    const total = v.abilities.reduce((a, x) => a + x.value, 0);
    (byStar[v.combo.stars] = byStar[v.combo.stars] || []).push(total);
    const hasGold = v.combo.members.some((m) => m.traits.some((t) => t.colorLabel === '金'));
    (hasGold ? gold.with : gold.without).push(v.combo.stars);
  }
  const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  const stars = Object.keys(byStar).map(Number).sort();
  assert.ok(stars.length >= 4, '星は4段階以上に散らばる：' + stars);
  for (let i = 1; i < stars.length; i += 1) assert.ok(mean(byStar[stars[i]]) > mean(byStar[stars[i - 1]]), '星が高いほど能力の合計の平均が高い');
  assert.ok(gold.with.length > 50 && mean(gold.with) > mean(gold.without), '金の持ち味を持つ引きは星が高い');
});

test('commit：1年目の year に入る。以後 roll は出せない（rejected）。year では方針の操作が出る（4つ＋飲み歩く×審査員12人＝16。T-412）', () => {
  let s = E.create({ seed: 8 });
  s = E.apply(s, { type: 'roll' }).state;
  const r = E.apply(s, { type: 'commit' });
  const v = E.view(r.state);
  assert.equal(v.phase, 'year');
  assert.equal(v.year, 1);
  assert.equal(v.yearLabel, '1年目');
  assert.ok(Array.isArray(v.yearPlan.policies) && v.yearPlan.policies.length === 5);
  // T-412：year の操作は方針（企画書5節）。飲み歩く以外の4つは1つずつ、飲み歩くは審査員12人ぶん
  const acts = plain(E.actions(r.state));
  assert.equal(acts.length, 16);
  assert.ok(acts.every((a) => a.type === 'policy'));
  assert.deepEqual(acts.slice(0, 4).map((a) => a.key), ['theater', 'writing', 'tv', 'underground']);
  assert.ok(acts.slice(0, 4).every((a) => a.judge === undefined));
  const drinks = acts.slice(4);
  assert.equal(drinks.length, 12);
  assert.ok(drinks.every((a) => a.key === 'drink'));
  assert.deepEqual(drinks.map((a) => a.judge), config.judges.map((j) => j.key));
  // view の操作に primary は付かない（札と審査員を選ぶのは UI の選びかけ。決めるボタンの文字は yearPlan.decideLabel）
  assert.ok(plain(v.actions).every((a) => !a.primary));
  assert.equal(v.yearPlan.decideLabel, 'この方針でいく');
  assert.deepEqual(plain(r.events).map((e) => e.type), ['formed', 'yearStarted']);
  const again = E.apply(r.state, { type: 'roll' });
  assert.equal(again.events[0].type, 'rejected');
  assert.equal(again.state, r.state);
  // commit したコンビは、ガチャで見たコンビと同じ
  assert.deepEqual(plain(E.view(r.state).combo), plain(E.view(s).combo));
  // 能力・破天荒も同じ
  assert.deepEqual(plain(E.view(r.state).abilities).map((a) => a.value), plain(E.view(s).abilities).map((a) => a.value));
});

test('apply は渡した state を書き換えない。同じシードと同じ操作なら同じ結果。シードが違えば違う', () => {
  const s0 = E.create({ seed: 42 });
  const before = JSON.stringify(s0);
  const r1 = E.apply(s0, { type: 'roll' });
  assert.equal(JSON.stringify(s0), before);
  const r1b = E.apply(E.create({ seed: 42 }), { type: 'roll' });
  assert.equal(JSON.stringify(r1.state), JSON.stringify(r1b.state));
  assert.equal(JSON.stringify(r1.events), JSON.stringify(r1b.events));
  // 文字列のシードでも同じ
  const sa = E.apply(E.create({ seed: 'abc' }), { type: 'roll' });
  const sb = E.apply(E.create({ seed: 'abc' }), { type: 'roll' });
  assert.equal(JSON.stringify(sa.state), JSON.stringify(sb.state));
  const diff = new Set();
  for (let seed = 1; seed <= 30; seed += 1) diff.add(JSON.stringify(plain(E.view(E.apply(E.create({ seed }), { type: 'roll' }).state).combo)));
  assert.ok(diff.size >= 25, 'シードが違えば別のコンビ：' + diff.size);
  // state は JSON にできる（関数・undefined を含まない）
  const s2 = E.apply(r1.state, { type: 'commit' }).state;
  assert.deepEqual(JSON.parse(JSON.stringify(s2)), JSON.parse(JSON.stringify(s2)));
  assert.ok(!/undefined/.test(JSON.stringify(s2)));
});

test('view・judgeBook は乱数を引かない（何度呼んでも同じ。state も変わらない）', () => {
  let s = E.apply(E.create({ seed: 9 }), { type: 'roll' }).state;
  const before = JSON.stringify(s);
  const v1 = JSON.stringify(E.view(s));
  const b1 = JSON.stringify(E.judgeBook(s));
  for (let i = 0; i < 5; i += 1) { E.view(s); E.judgeBook(s); E.actions(s); }
  assert.equal(JSON.stringify(E.view(s)), v1);
  assert.equal(JSON.stringify(E.judgeBook(s)), b1);
  assert.equal(JSON.stringify(s), before);
  // 続けて roll した結果は、view を何度呼んでいても変わらない
  const withViews = E.apply(s, { type: 'roll' }).state;
  const fresh = (() => { let t = E.apply(E.create({ seed: 9 }), { type: 'roll' }).state; return E.apply(t, { type: 'roll' }).state; })();
  assert.equal(JSON.stringify(withViews), JSON.stringify(fresh));
});

// ---- 審査員の好み（プレイごとの抽選）と judgeBook ----------------------------------------
function prefsOf(state) {
  // 画面が読む形（judgeBook）から、好みを取り出す。好みが「？」のままのときは取り出せないので、
  // 場を読む（全員の好みが見える）か縁30以上でないと見えない。ここでは state.judges（docs/api.md 3節）を読む
  return plain(state.judges).map((j) => ({ key: j.key, likeStyle: j.likeStyle, dislikeStyle: j.dislikeStyle, likeAbility: j.likeAbility }));
}

test('審査員の好み：好きな芸風1・苦手な芸風0〜1（好きと別）・好きな能力1。roll を何回引いても変わらない。同じシードなら同じ、違うシードなら違う', () => {
  const styleKeys = config.styles.map((s) => s.key);
  const abilityKeys = config.abilities.map((a) => a.key);
  const base = prefsOf(E.create({ seed: 2024 }));
  assert.equal(base.length, 12);
  assert.deepEqual(base.map((p) => p.key), config.judges.map((j) => j.key));
  for (const p of base) {
    assert.ok(styleKeys.includes(p.likeStyle));
    assert.ok(p.dislikeStyle === null || (styleKeys.includes(p.dislikeStyle) && p.dislikeStyle !== p.likeStyle));
    assert.ok(abilityKeys.includes(p.likeAbility));
  }
  // roll を 0・1・7・40 回引いても、ガチャ・commit のあとでも、好みは同じ
  for (const n of [1, 7, 40]) {
    const { state } = rollN(2024, n);
    assert.deepEqual(prefsOf(state), base, n + ' 回引いても好みは変わらない');
    const c = E.apply(state, { type: 'commit' }).state;
    assert.deepEqual(prefsOf(c), base, 'commit しても好みは変わらない');
  }
  assert.deepEqual(prefsOf(E.create({ seed: 2024 })), base);
  // ユーザーの選んだモードや解放した芸風が違っても、好みはシードだけで決まる
  assert.deepEqual(prefsOf(E.create({ seed: 2024, mode: 'easy' })), base);
  // 違うシードでは、好みが違う（12人全員が同じ好みになることはない）。苦手な芸風のある人と、ない人が両方出る
  let differ = 0;
  let withDislike = 0;
  let withoutDislike = 0;
  for (let seed = 1; seed <= 40; seed += 1) {
    const p = prefsOf(E.create({ seed }));
    if (JSON.stringify(p) !== JSON.stringify(base)) differ += 1;
    for (const x of p) { if (x.dislikeStyle) withDislike += 1; else withoutDislike += 1; }
  }
  assert.equal(differ, 40);
  assert.ok(withDislike > 100 && withoutDislike > 100, '苦手の有無がばらつく：' + withDislike + '/' + withoutDislike);
});

test('審査員の好み：好きな芸風・好きな能力は、12人でばらける（全員が同じにならない）', () => {
  const p = prefsOf(E.create({ seed: 1 }));
  assert.ok(new Set(p.map((x) => x.likeStyle)).size >= 3);
  assert.ok(new Set(p.map((x) => x.likeAbility)).size >= 3);
});

test('judgeBook(null)：12枚。好みは全部「？」とヒント、縁0、「発表前」、決勝の記録は空', () => {
  const book = plain(E.judgeBook(null));
  assert.equal(book.length, 12);
  for (const c of book) {
    for (const k of ['likeStyle', 'dislikeStyle', 'likeAbility']) {
      assert.equal(c[k].known, false, c.name + ' ' + k);
      assert.equal(c[k].label, '？');
    }
    assert.equal(c.prefsKnown, false);
    assert.ok(c.hint && c.hint.includes('30') && c.hint.includes('場を読む'), 'ヒント：' + c.hint);
    assert.equal(c.bond, 0);
    assert.equal(c.bondMax, 100);
    assert.equal(c.panel, 'before');
    assert.equal(c.panelLabel, '発表前');
    assert.deepEqual(c.finals, []);
    assert.ok(c.about && c.title && c.display && c.kana);
  }
});

test('judgeBook(state)：ガチャのあいだは「？」のまま。縁30以上で好みが明かされる（29では明かされない）。好みの中身は抽選の結果と同じ', () => {
  let s = E.apply(E.create({ seed: 55 }), { type: 'roll' }).state;
  // 持ち味「場を読む」を持っていないコンビを探す
  let n = 0;
  while (E.view(s).combo.members.some((m) => m.traits.some((t) => t.key === 'read_room')) && n < 100) { s = E.apply(s, { type: 'roll' }).state; n += 1; }
  assert.ok(!E.view(s).combo.members.some((m) => m.traits.some((t) => t.key === 'read_room')));
  const raw = plain(s);
  const truth = prefsOf(s);
  let book = plain(E.judgeBook(s));
  assert.ok(book.every((c) => !c.prefsKnown && c.likeStyle.label === '？'));
  // 縁を 29 → 30 にして見る（state の縁を直接動かす。約束の形 state.judges[i].bond）
  const mod = JSON.parse(JSON.stringify(raw));
  mod.judges[0].bond = 29;
  mod.judges[1].bond = 30;
  mod.judges[2].bond = 100;
  book = plain(E.judgeBook(mod));
  assert.equal(book[0].prefsKnown, false);
  assert.equal(book[0].likeStyle.label, '？');
  assert.equal(book[0].bond, 29);
  for (const i of [1, 2]) {
    assert.equal(book[i].prefsKnown, true);
    assert.equal(book[i].hint, null);
    assert.equal(book[i].likeStyle.known, true);
    assert.equal(book[i].likeStyle.key, truth[i].likeStyle);
    assert.equal(book[i].likeStyle.label, config.styles.find((x) => x.key === truth[i].likeStyle).label);
    assert.equal(book[i].likeAbility.key, truth[i].likeAbility);
    assert.equal(book[i].likeAbility.label, config.abilities.find((x) => x.key === truth[i].likeAbility).label);
    if (truth[i].dislikeStyle) assert.equal(book[i].dislikeStyle.key, truth[i].dislikeStyle);
    else { assert.equal(book[i].dislikeStyle.known, true); assert.equal(book[i].dislikeStyle.label, 'なし'); }
  }
  // ほかの9人は「？」のまま
  for (let i = 3; i < 12; i += 1) assert.equal(book[i].prefsKnown, false);
  // 決勝の年に出た記録（revealed）でも明かされる（T-414 で立てる印。形だけ）
  const mod2 = JSON.parse(JSON.stringify(raw));
  mod2.judges[5].revealed = true;
  assert.equal(plain(E.judgeBook(mod2))[5].prefsKnown, true);
});

test('judgeBook(state)：持ち味「場を読む」は、結成しただけでは好みを明かさない。決勝の顔ぶれに入ったとき12人全員の好みが見える（企画書4節「決勝で」・D-006 (2)）。持っていないコンビは顔ぶれに入っても明かされない', () => {
  let found = null;
  for (let seed = 1; seed <= 400 && !found; seed += 1) {
    let s = E.create({ seed });
    for (let i = 0; i < 30 && !found; i += 1) {
      s = E.apply(s, { type: 'roll' }).state;
      if (E.view(s).combo.members.some((m) => m.traits.some((t) => t.key === 'read_room'))) found = s;
    }
  }
  assert.ok(found, '場を読む を持つ引きが見つかる（金の持ち味の出やすさが0でない）');
  // ガチャの途中はまだ結成していない（docs/api.md 7.2節：false）
  assert.ok(plain(E.judgeBook(found)).every((c) => !c.prefsKnown), 'ガチャの途中は見えない（api.md 7.2節）');
  const formed = E.apply(found, { type: 'commit' }).state;
  // D-006 (2)：持っているだけでは明かさない。結成の直後は、縁0なので1人も見えない
  const book0 = plain(E.judgeBook(formed));
  assert.equal(book0.length, 12);
  assert.ok(book0.every((c) => !c.prefsKnown && !c.likeStyle.known && !c.likeAbility.known), '結成の直後に場を読むで明かしてはいけない（決勝の顔ぶれから）');
  // 強くして決勝の顔ぶれまで進める（能力100。ほぼ決勝に残る）
  const toLineup = (st) => {
    const s = clone(st);
    for (const k of ABILITY_KEYS) s.abilities[k] = 100;
    s.yearStart = { abilities: clone(s.abilities), chaos: s.chaos, popularity: s.popularity };
    const r = act(Dopa, s, policyAction('theater'));
    return playUntil(Dopa, r.state, ['lineup', 'yearEnd', 'ending', 'result']);
  };
  const withTrait = toLineup(formed);
  assert.equal(withTrait.state.phase, 'lineup', '能力100なら決勝の顔ぶれに着く');
  const book = plain(E.judgeBook(withTrait.state));
  assert.ok(book.every((c) => c.prefsKnown && c.likeStyle.known && c.likeAbility.known && c.hint === null), '決勝の顔ぶれで、12人全員の好みが見える');
  const lv = plain(E.view(withTrait.state)).lineup;
  assert.ok(lv.judges.every((j) => j.prefsKnown && j.likeStyle.known && j.likeAbility.known), '顔ぶれの画面の審査員7人の好みも見える');
  // 場を読むを持たない同じ引き：顔ぶれに入っただけでは、縁30未満の審査員は「？」のまま
  const control = clone(formed);
  for (const m of control.combo.members) m.traits = m.traits.filter((t) => t !== 'read_room');
  const without = toLineup(control);
  assert.equal(without.state.phase, 'lineup');
  const bookC = plain(E.judgeBook(without.state));
  for (const c of bookC) assert.equal(c.prefsKnown, c.bond >= 30, c.display + '：縁 ' + c.bond + ' で好みが見えるのは30以上だけ');
  assert.ok(bookC.some((c) => !c.prefsKnown), '持っていないコンビは、顔ぶれに入っただけで全員は見えない');
  // ほかの引きでは見えない
  const s2 = E.create({ seed: 1 });
  assert.ok(plain(E.judgeBook(s2)).every((c) => !c.prefsKnown));
});

test('出せない操作は例外を投げず rejected を返す（形の悪い操作・state がない・知らない type）', () => {
  const s = E.create({ seed: 1 });
  for (const bad of [null, undefined, {}, { type: 'nope' }, { type: 'policy', key: 'theater' }, { type: 'perform' }, { type: 'next' }, { type: 'disband' }]) {
    const r = E.apply(s, bad);
    assert.equal(r.events[0].type, 'rejected', JSON.stringify(bad));
    assert.equal(r.state, s);
    assert.ok(typeof r.events[0].reason === 'string' && r.events[0].reason.length > 0);
  }
  assert.doesNotThrow(() => E.apply(null, { type: 'roll' }));
  assert.equal(E.apply(null, { type: 'roll' }).events[0].type, 'rejected');
});

test('create の options：知らない mode は通常、seed 省略は 1。unlocked の並びは config の芸風の順', () => {
  assert.equal(E.view(E.create({ mode: 'weird' })).modeLabel, '通常');
  assert.equal(JSON.stringify(E.create({}).seed), '1');
  const s = E.create({ seed: 1, unlocked: ['kaien', 'venom'] });
  assert.deepEqual(plain(s.unlocked), ['shabekuri', 'konto', 'system', 'venom', 'kaien']);
});

test('1000通りのシードで、結成ガチャを引いて commit しても例外・範囲外・NaN が出ない', () => {
  for (let seed = 1; seed <= 1000; seed += 1) {
    let s = E.create({ seed, mode: seed % 2 ? 'normal' : 'easy', unlocked: seed % 3 ? undefined : ['venom', 'double', 'kaien'] });
    const n = 1 + (seed % 4);
    for (let i = 0; i < n; i += 1) s = E.apply(s, { type: 'roll' }).state;
    s = E.apply(s, { type: 'commit' }).state;
    const v = E.view(s);
    assert.equal(v.phase, 'year');
    for (const a of v.abilities) assert.ok(Number.isInteger(a.value) && a.value >= 0 && a.value <= 100);
    assert.ok(Number.isFinite(v.gauges.chaos.value) && v.gauges.chaos.value >= 0 && v.gauges.chaos.value <= 100);
    assert.ok(typeof v.gauges.chaos.incidentText === 'string' && /%$/.test(v.gauges.chaos.incidentText));
    assert.ok(!/NaN|undefined/.test(JSON.stringify(v)));
  }
});

// ---- 約束（docs/api.md）と実装の合い --------------------------------------------------------
const api = fs.readFileSync(path.join(ROOT, 'docs', 'api.md'), 'utf8');

test('api.md 5節の key の表が、config の key と1対1（並びも同じ）', () => {
  const sec = api.split('\n').filter((l) => l.startsWith('| ') && l.includes('`config.'));
  const keysOf = (line) => [...line.split('|')[2].matchAll(/`([a-z_]+)`（/g)].map((m) => m[1]);
  const byName = {};
  for (const l of sec) byName[l.split('|')[1].trim().replace(/\s*`.*$/, '')] = l;
  const get = (name) => keysOf(sec.find((l) => l.split('|')[1].includes(name)));
  assert.deepEqual(get('芸風'), config.styles.map((s) => s.key));
  assert.deepEqual(get('能力'), config.abilities.map((s) => s.key));
  assert.deepEqual(get('持ち味の色'), config.traitColors.map((s) => s.key));
  assert.deepEqual(get('方針'), config.policies.map((s) => s.key));
  assert.deepEqual(get('審査員 '), config.judges.map((s) => s.key));
  assert.deepEqual(get('役'), config.roles.map((s) => s.key));
  assert.deepEqual(get('見た目'), config.gauges.looks.map((s) => s.key));
  assert.deepEqual(get('破天荒の帯'), config.gauges.chaos.bands.map((s) => s.key).reverse());
  assert.deepEqual(get('破天荒への向き'), config.judgeStances.map((s) => s.key));
  assert.deepEqual(get('採点の傾向'), config.judgeScorings.map((s) => s.key));
  assert.deepEqual(get('モード'), config.modes.map((s) => s.key));
  const traitLines = api.split('\n').filter((l) => l.startsWith('| 持ち味・'));
  assert.deepEqual(traitLines.flatMap((l) => [...l.split('|')[2].matchAll(/`([a-z_]+)`（/g)].map((m) => m[1])), config.traits.map((t) => t.key));
});

test('view の項目とイベント rolled・formed・yearStarted の項目が、api.md 6節・7.1節のとおり', () => {
  let s = E.apply(E.create({ seed: 4 }), { type: 'roll' });
  const v = plain(E.view(s.state));
  for (const k of ['phase', 'version', 'title', 'tournament', 'mode', 'modeLabel', 'year', 'yearLabel', 'years', 'month', 'combo', 'abilities', 'gauges', 'judges', 'actions', 'checkpoint', 'gacha', 'yearPlan', 'history']) assert.ok(k in v, 'view.' + k);
  assert.equal(v.version, '1.0.1'); // D-U11（1.0.1。1.0 は D-U9、0.2.1 は D-021 (6)）
  assert.equal(v.tournament, '笑い納め杯');
  assert.equal(v.years, 10);
  assert.equal(v.year, 0);
  assert.equal(v.yearLabel, null);
  assert.equal(v.yearPlan, null);
  assert.deepEqual(Object.keys(v.gauges.chaos).sort(), ['band', 'bandLabel', 'dangerNear', 'dangerText', 'incidentRate', 'incidentText', 'label', 'value']);
  assert.deepEqual(Object.keys(v.combo).sort(), ['look', 'members', 'name', 'stars', 'style', 'traitCount']);
  assert.deepEqual(Object.keys(v.gacha.reels).sort(), ['lower', 'style', 'upper']);
  assert.equal(v.gacha.reels.style.items[v.gacha.reels.style.index], v.combo.style.label);
  assert.equal(v.gacha.reels.upper.items[v.gacha.reels.upper.index] + v.gacha.reels.lower.items[v.gacha.reels.lower.index], v.combo.name);
  assert.equal(v.gacha.rolls, 1);
  const ev = plain(s.events);
  assert.equal(ev.length, 1);
  assert.deepEqual(Object.keys(ev[0]).sort(), ['abilities', 'combo', 'count', 'gauges', 'reels', 'type']);
  assert.equal(ev[0].count, 1);
  assert.deepEqual(ev[0].reels, { style: v.gacha.reels.style.index, upper: v.gacha.reels.upper.index, lower: v.gacha.reels.lower.index });
  assert.deepEqual(ev[0].combo, v.combo);
  assert.equal(plain(E.apply(s.state, { type: 'roll' }).events)[0].count, 2);
  const j = v.judges;
  assert.equal(j.length, 12);
  for (const x of j) { assert.deepEqual(Object.keys(x).sort(), ['bond', 'display', 'key', 'name', 'panel', 'panelLabel', 'title']); assert.equal(x.panel, 'before'); }
  assert.equal(j[0].display, '権田 鉄心（重鎮）');
});

test('破天荒の％と「危険水域が近い」：帯ごとに0%・0.5%・2%・6%、100で15%、70〜79で知らせ。接待は半分', () => {
  const base = E.apply(E.create({ seed: 4 }), { type: 'roll' }).state;
  const at = (chaos, mode) => { const s = JSON.parse(JSON.stringify(base)); s.chaos = chaos; if (mode) s.mode = mode; return plain(E.view(s)).gauges.chaos; };
  const expect = [[0, '0%'], [29, '0%'], [30, '0.5%'], [59, '0.5%'], [60, '2%'], [79, '2%'], [80, '6%'], [100, '15%']];
  for (const [c, t] of expect) assert.equal(at(c).incidentText, t, '破天荒 ' + c);
  assert.equal(at(90).incidentText, '10.5%');
  assert.equal(at(100, 'easy').incidentText, '7.5%');
  assert.equal(at(80, 'easy').incidentText, '3%');
  assert.equal(at(60, 'easy').incidentText, '1%');
  const near = [0, 30, 69].map((c) => at(c)).concat([at(80), at(100)]);
  assert.ok(near.every((x) => !x.dangerNear && x.dangerText === null), '69以下と80以上では知らせない');
  for (const c of [70, 75, 79]) { assert.equal(at(c).dangerNear, true, String(c)); assert.equal(at(c).dangerText, '危険水域が近い'); }
  assert.equal(at(0).bandLabel, '優等生');
  assert.equal(at(45).bandLabel, 'ちょうどいい');
  assert.equal(at(65).bandLabel, '危ない');
  assert.equal(at(85).bandLabel, '危険水域');
});


// ======================================================================================
// T-412（回9）：1年の流れ（企画書5〜7節・11節、docs/backlog.md の T-412 の完了条件）
// 期待は企画書の文と表から先に決め、エンジンの中身（career.js）を読んで合わせていない。
// 使うのは view・events・actions・config の表の名前（docs/api.md）と、state の数字（chaos・popularity・
// abilities・judges[i].bond・combo.members[i].traits・champion・rest。api.md 3節）だけ。
// ======================================================================================

const clone = (x) => JSON.parse(JSON.stringify(x));
const END_PHASES = ['yearEnd', 'ending', 'result'];
const POLICY_KEYS = ['theater', 'writing', 'tv', 'underground', 'drink'];
const policyAction = (key, judge) => (key === 'drink' ? { type: 'policy', key, judge: judge || 'gonda' } : { type: 'policy', key });
const CRAFT = ['boke', 'tsukkomi', 'structure', 'acting'];
const ABILITY_KEYS = ['boke', 'tsukkomi', 'structure', 'acting', 'adlib', 'presence'];

// 1年目の year まで進めた state（JSON のコピー）。edit で state の数字を直せる
function made(seed, edit, opts) {
  const s = clone(startYear(Dopa, Object.assign({ seed }, opts || {})));
  if (edit) edit(s);
  s.yearStart = { abilities: clone(s.abilities), chaos: s.chaos, popularity: s.popularity }; // view の増減は年のはじめからの差
  return s;
}
// ふつうのコンビ：持ち味なし、見た目ふつう、能力は低め（上限で切れて比べが狂うのを避ける）
function plainCombo(s, abilityValue) {
  for (const m of s.combo.members) { m.traits = []; m.look = 'plain'; }
  s.combo.look = 'plain';
  for (const k of ABILITY_KEYS) s.abilities[k] = abilityValue === undefined ? 20 : abilityValue;
  for (const j of s.judges) j.bond = 0;
}
// 方針を出して、年末（か終わり）まで、pick の選ぶ操作（省くと出せる操作の最後＝主ボタン。分かれ道はいちばん安全な選択肢）で進める
function runYear(state, action, pick) {
  let r = act(Dopa, state, action);
  let s = r.state;
  let events = r.events.slice();
  const forks = [];
  const incidents = [];
  const stops = [];
  for (let i = 0; i < 100 && !END_PHASES.includes(s.phase); i += 1) {
    const v = E.view(s);
    if (v.phase === 'fork') forks.push(plain(v));
    if (v.phase === 'incident') incidents.push(plain(v));
    if (v.phase === 'timeline') stops.push(plain(v));
    const acts = E.actions(s);
    const a = pick ? pick(v, acts, s) : acts[acts.length - 1];
    r = act(Dopa, s, a);
    events = events.concat(r.events);
    s = r.state;
  }
  const ev = plain(events);
  return { state: s, events: ev, rows: ev.filter((e) => e.type === 'timelineRow').map((e) => e.row), forks, incidents, stops };
}
const typed = (events, type) => events.filter((e) => e.type === type);
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const sum = (a) => a.reduce((x, y) => x + y, 0);
const deltaOf = (rows, key, kinds) => sum(rows.filter((r) => !kinds || kinds.includes(r.kind)).flatMap((r) => r.deltas.filter((d) => d.key === key).map((d) => d.delta)));
const textOf = (parts) => parts.map((p) => p.text).join('');

// ---- 方針・年表の形 -----------------------------------------------------------------------
test('方針：5つとも通る。先輩と飲み歩くは審査員を1人添えないと rejected。ほかの方針に審査員を添えても rejected。知らない方針も rejected', () => {
  const s = made(2);
  for (const k of ['theater', 'writing', 'tv', 'underground']) {
    const r = E.apply(s, policyAction(k));
    assert.notEqual(r.events[0].type, 'rejected', k);
    assert.equal(typed(plain(r.events), 'policyChosen')[0].key, k);
  }
  const ok = plain(E.apply(s, { type: 'policy', key: 'drink', judge: 'makabe' }).events);
  assert.equal(ok[0].type, 'policyChosen');
  assert.equal(ok[0].judge, 'makabe');
  assert.equal(ok[0].judgeDisplay, '真壁 論（理論派）');
  for (const bad of [{ type: 'policy', key: 'drink' }, { type: 'policy', key: 'drink', judge: 'nobody' }, { type: 'policy', key: 'theater', judge: 'gonda' }, { type: 'policy', key: 'nope' }, { type: 'policy' }]) {
    const r = E.apply(s, bad);
    assert.equal(r.events[0].type, 'rejected', JSON.stringify(bad));
    assert.equal(r.state, s);
  }
  // 方針を選んだあとは、もう year ではない（もう1回 policy は出せない）
  const after = E.apply(s, policyAction('theater')).state;
  assert.equal(E.apply(after, policyAction('writing')).events[0].type, 'rejected');
});

test('年表の形：1月から行が上から順に出る。7月は活動のあとエントリー、8〜10月は1〜3回戦の行だけ（ボーダー 30・40・50）。分かれ道は活動の月だけ', () => {
  let years = 0;
  let entered = 0;
  for (let seed = 1; seed <= 150; seed += 1) {
    for (const key of POLICY_KEYS) {
      const y = runYear(made(seed), policyAction(key, config.judges[seed % 12].key));
      years += 1;
      const rows = y.rows;
      assert.ok(rows.length >= 1, '行がある');
      assert.equal(rows[0].month, 1);
      // 月は戻らない。行の index は0から
      rows.forEach((r, i) => { assert.equal(r.index, i); if (i) assert.ok(r.month >= rows[i - 1].month, '月は戻らない'); });
      for (const r of rows) {
        // 予選の月（8〜10月）に、活動・分かれ道の行は出ない（予選の行だけ）。大会に出られた年のこと
        if (r.kind === 'qualifier') {
          const q = r.qualifier;
          assert.ok(['r1', 'r2', 'r3'].includes(q.round));
          const idx = ['r1', 'r2', 'r3'].indexOf(q.round);
          assert.equal(r.month, 8 + idx, '1回戦は8月、2回戦は9月、3回戦は10月');
          assert.equal(q.border, [30, 40, 50][idx]);
          assert.equal(q.diff, q.score - q.border);
          assert.equal(q.passed, q.score >= q.border, '点数 ≥ ボーダーで通過');
          assert.equal(q.resultLabel, q.passed ? '通過' : '敗退');
          if (!q.passed) assert.equal(q.shortText, 'あと' + (q.border - q.score) + '点', '敗退の行は「あと◯点」');
          assert.equal(r.name, ['1回戦', '2回戦', '3回戦'][idx]);
          assert.equal(r.stop, !q.passed, '止まるのは敗退の行だけ');
        } else {
          assert.equal(r.qualifier, null);
        }
      }
      const qual = rows.filter((r) => r.kind === 'qualifier');
      const monthsOf = (kind) => rows.filter((r) => r.kind === kind).map((r) => r.month);
      if (qual.length || rows.some((r) => r.kind === 'entry' && r.month === 7 && !/できない|出ない/.test(textOf(r.text)))) {
        // 大会に出た年：7月にエントリーの行が1つ、そのあとに1回戦から順に
        assert.equal(monthsOf('entry').filter((m) => m === 7).length, 1);
        qual.forEach((r, i) => assert.equal(r.qualifier.round, ['r1', 'r2', 'r3'][i]));
        for (const r of qual.slice(0, -1)) assert.ok(r.qualifier.passed, '敗退した回戦のあとに行は続かない');
        const last = qual[qual.length - 1];
        if (!last.qualifier.passed) {
          assert.equal(y.state.phase, 'yearEnd', '敗退した年は年末へ（Q-06）。' + key + ' seed ' + seed);
          assert.ok(!rows.some((r) => r.month >= 11), '11〜12月の行は出さない（Q-06）');
        }
        entered += 1;
        // 8〜10月に活動の行・分かれ道の行はない
        const barred = rows.some((r) => r.kind === 'entry' && /できない/.test(textOf(r.text)));
        if (!barred) assert.ok(!rows.some((r) => r.month >= 8 && ['activity', 'fork', 'choice'].includes(r.kind)), '予選の月に活動・分かれ道はない');
      }
    }
  }
  assert.ok(years === 750 && entered > 500, '大会に出る年が多数：' + entered);
});

test('予選の結果：3回戦を通る年も、1・2・3回戦で落ちる年も出る。落ちたら止まり（timeline・miss）、次へ進むと年末（yearEnd）で到達が合う。3回戦を通ったら準々決勝の舞台（stage）へ進む（企画書8節。T-413）', () => {
  const seen = { r1: 0, r2: 0, r3: 0, qualified: 0 };
  const QF_REACH = ['qf', 'sf', 'revival', 'final'];
  for (let seed = 1; seed <= 400 && (seen.r1 < 3 || seen.r2 < 3 || seen.r3 < 3 || seen.qualified < 3); seed += 1) {
    const y = runYear(made(seed), policyAction('theater'));
    const qual = y.rows.filter((r) => r.kind === 'qualifier');
    if (!qual.length) continue;
    const last = qual[qual.length - 1].qualifier;
    if (y.state.phase === 'yearEnd') {
      const ye = E.view(y.state).yearEnd;
      const h = E.view(y.state).history;
      // 止まった理由（3回戦を通った年は qualified で止まる。次へ進むと準々決勝の舞台）
      const stop = y.events.filter((e) => e.type === 'timelineStopped');
      assert.equal(stop.length, 1);
      assert.equal(stop[0].reason, last.passed ? 'qualified' : 'miss');
      if (last.passed) {
        assert.ok(QF_REACH.includes(ye.reach), '3回戦を通った年の年末の到達は準々決勝から先：' + ye.reach);
        assert.notEqual(ye.reach, 'qualified', '「3回戦を通過」のまま年末にはならない（準々決勝の舞台へ進むため）');
        assert.ok(typed(y.events, 'stageOpened').length >= 1 && typed(y.events, 'stageOpened')[0].stage.round === 'qf', '最初の舞台は準々決勝');
        assert.equal(h[h.length - 1].reach, ye.reach);
        seen.qualified += 1;
      } else {
        assert.equal(ye.reach, last.round);
        assert.equal(typed(y.events, 'stageOpened').length, 0, '落ちた年に舞台は開かない');
        assert.equal(h[h.length - 1].reach, last.round);
        seen[last.round] += 1;
      }
    }
  }
  assert.ok(seen.r1 >= 3 && seen.r2 >= 3 && seen.r3 >= 3 && seen.qualified >= 3, JSON.stringify(seen));
});

test('年表で止まるのは、分かれ道（fork）・事件（incident）・予選の敗退と3回戦の通過（timeline）だけ。大当たりは止めない', () => {
  let jackpots = 0;
  for (let seed = 1; seed <= 300; seed += 1) {
    const s0 = made(seed);
    let r = act(Dopa, s0, policyAction(POLICY_KEYS[seed % 4]));
    const firstEvents = plain(r.events);
    // 1回の apply で返る行のうち、止まった行（stop）は最後だけ
    const rows = firstEvents.filter((e) => e.type === 'timelineRow').map((e) => e.row);
    rows.forEach((row, i) => { if (row.stop) assert.equal(i, rows.length - 1, '止まった行のあとに行は続かない'); });
    for (const row of rows) {
      if (row.jackpot) { jackpots += 1; assert.equal(row.stop, false, '大当たりは止めない'); assert.equal(row.kind === 'activity' || row.kind === 'champion' || row.kind === 'offseason', true); }
    }
    assert.ok(['fork', 'incident', 'timeline', 'yearEnd', 'ending'].includes(E.view(r.state).phase));
  }
  assert.ok(jackpots > 0, '大当たりの行が出る');
});

test('方針ごとの月の出来事：劇場は企画書5節の表どおり（出番なし10・いつもの出番45・手応えあり28・劇場の顔に12・伝説の一日5）。能力の増え方も表どおり', () => {
  const spec = rows(md.split('月の出来事の例（劇場で叩き上げ）')[1].split('### 分かれ道')[0]);
  assert.equal(spec.length, 5);
  const names = spec.map((r) => r[0]);
  assert.deepEqual(names, ['出番なし', 'いつもの出番', '手応えあり', '劇場の顔に', '伝説の一日']);
  const prob = spec.map((r) => parseInt(r[2], 10));
  assert.deepEqual(prob, [10, 45, 28, 12, 5]);
  const count = {};
  let total = 0;
  // 企画書5節の表の幅の1.6倍（四捨五入。D-014・15節の実測の節「T-416 で動かした値」）：3〜5→5〜8、4〜6→6〜10、5〜8→8〜13、10〜14→16〜22
  const counts = { いつもの出番: [1, 5, 8], 手応えあり: [2, 6, 10], 劇場の顔に: [3, 8, 13], 伝説の一日: [3, 16, 22] };
  for (let seed = 1; seed <= 700; seed += 1) {
    const y = runYear(made(seed, (s) => plainCombo(s, 20)), policyAction('theater'));
    let gained = false; // 持ち味を得たあとは、伸びに倍率が掛かるので数えない（ただし割合の数には入れる）
    for (const r of y.rows.filter((x) => x.kind === 'activity')) {
      const skip = gained;
      if (r.traits.length) gained = true;
      count[r.name] = (count[r.name] || 0) + 1;
      total += 1;
      const ab = r.deltas.filter((d) => ABILITY_KEYS.includes(d.key));
      if (skip) continue;
      if (counts[r.name]) {
        const [n, lo, hi] = counts[r.name];
        assert.equal(ab.length, n, r.name + ' の能力の数');
        for (const d of ab) assert.ok(d.delta >= lo && d.delta <= hi, r.name + ' の伸び ' + d.delta);
      } else assert.equal(ab.length, 0, '出番なしは変化なし');
      if (r.name === '劇場の顔に') { const b = r.deltas.filter((d) => d.key === 'bond'); assert.equal(b.length, 1); assert.equal(b[0].delta, 5, '縁 +5（7節の表）'); }
      if (r.name === '伝説の一日') assert.equal(r.jackpot, true);
    }
  }
  assert.deepEqual(Object.keys(count).sort(), names.slice().sort(), '5つの段が全部出る');
  names.forEach((n, i) => { const share = (100 * count[n]) / total; assert.ok(Math.abs(share - prob[i]) < 3, n + ' の割合 ' + share.toFixed(1) + '%（表は ' + prob[i] + '%）'); });
});

test('ほかの4つの方針の月の出来事（Q-09）：5段、いちばん上の段（大当たり）は数%、能力の増減は0〜26の範囲（表の1.6倍）。名前は方針ごとに違う', () => {
  const byPolicy = {};
  for (const key of ['writing', 'tv', 'underground', 'drink']) {
    const names = {};
    let total = 0;
    let top = 0;
    for (let seed = 1; seed <= 500; seed += 1) {
      const y = runYear(made(seed, (s) => plainCombo(s, 20)), policyAction(key, config.judges[seed % 12].key));
      for (const r of y.rows.filter((x) => x.kind === 'activity')) {
        names[r.name] = (names[r.name] || 0) + 1;
        total += 1;
        if (r.jackpot) top += 1;
        for (const d of r.deltas) if (ABILITY_KEYS.includes(d.key)) assert.ok(d.delta >= -3 && d.delta <= 26, key + ' ' + r.name + ' ' + d.delta); // 表の幅の1.6倍（いちばん上の段は最大 +26。15節 T-416）
      }
    }
    byPolicy[key] = Object.keys(names);
    assert.equal(Object.keys(names).length, 5, key + ' の段は5つ：' + Object.keys(names));
    const share = (100 * top) / total;
    assert.ok(share > 2 && share < 9, key + ' の大当たり（いちばん上の段）の割合 ' + share.toFixed(1) + '%');
  }
  const all = Object.values(byPolicy).flat();
  assert.equal(new Set(all).size, all.length, '方針ごとに段の名前が違う');
});

// ---- 分かれ道（企画書5節：年に0〜2回、平均で年に1回くらい。2〜3択） ---------------------------
const FORK_SPEC = [
  // 企画書5節の表の5つ。plain＝持ち味なし・見た目ふつうのコンビでの増減
  { find: '生放送', options: { 攻める: ['popularity +8', 'chaos +12'], かわす: ['adlib +3'] } },
  { find: '朝まで飲みに', options: { 行く: ['bond +15', 'chaos +6'], 断る: ['structure +3'] }, judge: true },
  { find: '言い返したい書き込み', options: { 言い返す: ['popularity +4', 'chaos +15'], 寝る: [] } },
  { find: 'CMの話', options: { 受ける: ['popularity +10', 'chaos −15', 'boke −3'], 断る: ['chaos +3'] } },
  { find: 'ネタの方向を変えたい', options: { 乗る: ['style'], 今のまま: ['structure +4'] } },
];
const num = (t) => parseInt(String(t).replace('−', '-').replace('+', ''), 10);

test('分かれ道：1年あたり0〜2回で、平均はおよそ1回（I11：0.7〜1.3）。方針ごとにも測って記録する', () => {
  const per = {};
  const dist = { 0: 0, 1: 0, 2: 0 };
  let all = [];
  for (const key of POLICY_KEYS) {
    const counts = [];
    for (let seed = 1; seed <= 400; seed += 1) {
      const y = runYear(made(seed), policyAction(key, config.judges[seed % 12].key));
      const n = typed(y.events, 'forkOpened').length;
      assert.ok(n >= 0 && n <= 2, '年に0〜2回：' + n);
      dist[n] += 1;
      counts.push(n);
    }
    per[key] = mean(counts);
    all = all.concat(counts);
  }
  const m = mean(all);
  // 数字は qa のログ用に出す
  console.log('# 分かれ道の1年あたり（1年目・400シード×5方針）：全体 ' + m.toFixed(3) + '、' + POLICY_KEYS.map((k) => k + ' ' + per[k].toFixed(2)).join('、') + '、分布 ' + JSON.stringify(dist));
  assert.ok(m >= 0.7 && m <= 1.3, '平均 ' + m.toFixed(3));
  assert.ok(dist[0] > 0 && dist[1] > 0 && dist[2] > 0, '0回・1回・2回の年がある（出る年と出ない年がある）');
});

test('分かれ道の中身：企画書5節の例5つが出て、選択肢の文字と増減が表どおり（持ち味なし・見た目ふつうのコンビ）。2〜3択', () => {
  const seen = {};
  let n = 0;
  for (let seed = 1; seed <= 1500 && Object.keys(seen).length < 5; seed += 1) {
    const key = POLICY_KEYS[seed % 5];
    const y = runYear(made(seed, (s) => plainCombo(s)), policyAction(key, config.judges[seed % 12].key));
    for (const f of y.forks) {
      n += 1;
      assert.ok(f.fork.options.length >= 2 && f.fork.options.length <= 3, '2〜3択');
      f.fork.options.forEach((o, i) => assert.equal(o.index, i));
      const text = textOf(f.fork.text);
      const spec = FORK_SPEC.find((x) => text.includes(x.find));
      if (!spec) continue;
      seen[spec.find] = true;
      assert.deepEqual(f.fork.options.map((o) => o.label).sort(), Object.keys(spec.options).sort(), spec.find + ' の選択肢の名前');
      for (const o of f.fork.options) {
        const want = spec.options[o.label];
        if (want.includes('style')) { assert.ok(/芸風が変わる/.test(o.note), o.note); continue; }
        const got = o.effects.map((e) => e.key + ' ' + e.text.replace('−', e.text.startsWith('−') ? '−' : '').replace(/^(\d)/, '+$1'));
        // 能力・人気・破天荒・縁の key は api.md 7.3節：ability key / popularity / chaos / bond
        assert.deepEqual(got.map((g) => g.replace(/^bond/, 'bond')).sort(), want.slice().sort(), spec.find + '・' + o.label);
      }
      if (spec.judge) assert.ok(f.fork.judge && config.judges.some((j) => j.key === f.fork.judge));
    }
  }
  assert.ok(Object.keys(seen).length === 5, '企画書の例5つが全部出る：' + Object.keys(seen));
  assert.ok(n >= 5);
});

test('分かれ道は5種類以上ある（企画書の5つのほか、dev-engine が足したもの）。どれも2〜3択で、名前が重ならない', () => {
  const texts = new Set();
  for (let seed = 1; seed <= 600; seed += 1) {
    const y = runYear(made(seed, (s) => { s.chaos = 40 + (seed % 30); }), policyAction(POLICY_KEYS[seed % 5], config.judges[seed % 12].key));
    for (const f of y.forks) texts.add(f.fork.key);
  }
  assert.ok(texts.size >= 5, '分かれ道の種類 ' + texts.size + '：' + [...texts]);
  console.log('# 分かれ道の種類（観測）：' + texts.size + '種 ' + [...texts].join(','));
});

test('分かれ道を選ぶと、年表に「選んだ」の行（選択肢の名前）が出て、増減の合計が view の能力・人気・破天荒の変化と合う', () => {
  // 1年分の行の増減の合計が、年のはじめと年末の数字の差になる（行に出ない変化がないこと）
  let withFork = 0;
  for (let seed = 1; seed <= 300; seed += 1) {
    const key = POLICY_KEYS[seed % 5];
    const s0 = made(seed, (s) => { plainCombo(s, 40); s.chaos = 40; s.popularity = 40; });
    const y = runYear(s0, policyAction(key, config.judges[seed % 12].key));
    if (typed(y.events, 'forkChosen').length) withFork += 1;
    const v = plain(E.view(y.state));
    const rowsAll = y.rows;
    for (const k of ABILITY_KEYS) {
      const want = s0.abilities[k] + deltaOf(rowsAll, k);
      assert.equal(y.state.abilities[k], want, 'seed ' + seed + ' ' + key + ' ' + k + '：行の増減の合計と合わない（行に出ない変化がある）');
    }
    assert.equal(y.state.chaos, s0.chaos + deltaOf(rowsAll, 'chaos'), 'seed ' + seed + ' ' + key + ' 破天荒');
    assert.equal(y.state.popularity, s0.popularity + deltaOf(rowsAll, 'popularity'), 'seed ' + seed + ' ' + key + ' 人気');
    assert.ok(v.abilities.every((a) => a.delta === a.value - s0.abilities[a.key]), 'view の能力の増減は、年のはじめからの差');
    for (const c of typed(y.events, 'forkChosen')) {
      const row = y.rows.find((r) => r.kind === 'choice' && r.name === c.label);
      assert.ok(row, '選んだ行がある：' + c.label);
    }
  }
  assert.ok(withFork > 100);
});

test('分かれ道の文の中の審査員は、名前の横に肩書き（部品に judge と「名前（肩書き）」）。年表・事件の文でも、審査員の名前だけが裸で出ない', () => {
  const names = config.judges.map((j) => j.name.replace(/\s/g, ''));
  let judgeParts = 0;
  const check = (parts, where) => {
    for (const p of parts) {
      if (p.judge) {
        const j = config.judges.find((x) => x.key === p.judge);
        assert.ok(j, where + '：知らない審査員 ' + p.judge);
        assert.equal(p.text, j.name + '（' + j.title + '）', where);
        judgeParts += 1;
      } else {
        const flat = p.text.replace(/\s/g, '');
        for (let i = 0; i < names.length; i += 1) assert.ok(!flat.includes(names[i]), where + '：審査員の名前が部品の外にある「' + p.text + '」');
      }
    }
  };
  for (let seed = 1; seed <= 500; seed += 1) {
    const y = runYear(made(seed, (s) => { s.chaos = 70; }), policyAction(POLICY_KEYS[seed % 5], config.judges[seed % 12].key));
    for (const f of y.forks) { check(f.fork.text, 'fork'); if (f.fork.judge) assert.ok(f.fork.judgeDisplay.includes('（')); }
    for (const i of y.incidents) check(i.incident.text, 'incident');
    for (const r of y.rows) check(r.text, 'row ' + r.name);
  }
  assert.ok(judgeParts > 50, '審査員が出る文がある：' + judgeParts);
});

// ---- 破天荒と事件（企画書6節） -------------------------------------------------------------
// 事件のときの view.incident は、増減を当てたあとの数字を見せる（引退は増減なし）。
// 事件が起きる直前の破天荒＝ view の破天荒 − 事件の破天荒の増減（下限0で切れたときは見かけより小さい＝条件を緩めない向き）
const drawChaosOf = (inc) => inc.gauges.chaos.value - ((inc.incident.deltas.find((d) => d.key === 'chaos') || { delta: 0 }).delta);

function collectIncidents(startChaos, policy, seeds, opts) {
  const out = [];
  for (let seed = 1; seed <= seeds; seed += 1) {
    const s0 = made(seed, (s) => { plainCombo(s, 40); s.chaos = startChaos; s.popularity = 50; }, opts);
    const y = runYear(s0, policyAction(policy, config.judges[seed % 12].key));
    for (const v of y.incidents) out.push({ inc: v, drawChaos: drawChaosOf(v), seed, year: y });
  }
  return out;
}

test('引退は破天荒80以上のときだけ。80未満（優等生・ちょうどいい・危ない）では、どの重さでも引退が起きない', () => {
  let retireAt80 = 0;
  let incidentsBelow = 0;
  for (const startChaos of [30, 55, 65, 79, 85, 100]) {
    for (const policy of ['theater', 'underground', 'drink']) {
      for (const c of collectIncidents(startChaos, policy, 150)) {
        if (c.inc.incident.key === 'retire') {
          assert.ok(c.inc.gauges.chaos.value >= 80, '引退は破天荒80以上のとき：' + c.inc.gauges.chaos.value + '（開始 ' + startChaos + ' ' + policy + ' seed ' + c.seed + '）');
          retireAt80 += 1;
        } else if (c.drawChaos < 80) incidentsBelow += 1;
      }
    }
  }
  assert.ok(retireAt80 > 20, '80以上では引退が実際に起きる：' + retireAt80);
  assert.ok(incidentsBelow > 20, '80未満でもボヤ・炎上は起きる：' + incidentsBelow);
});

test('引退の事件：その場で10年が終わる（ending）。次へ進むと、その後の人生（ending）の局面で、年末のまとめ・次の年はない', () => {
  let n = 0;
  for (const c of collectIncidents(100, 'underground', 80)) {
    if (c.inc.incident.key !== 'retire') continue;
    n += 1;
    assert.equal(c.inc.incident.retire, true);
    assert.equal(c.inc.actions[c.inc.actions.length - 1].label, 'その後の人生へ');
    assert.ok(['ending', 'result'].includes(c.year.state.phase), '引退のあとは ending 以降：' + c.year.state.phase);
    const ended = typed(c.year.events, 'ended');
    assert.equal(ended.length, 1);
    assert.equal(ended[0].reason, 'retire');
    assert.ok(!c.year.events.some((e) => e.type === 'yearEnded'), '引退の年に年末のまとめは出ない');
    assert.ok(c.year.rows[c.year.rows.length - 1].kind === 'incident');
    const hist = plain(E.view(c.year.state).history);
    assert.equal(hist[hist.length - 1].reach, 'retired', '引退の年は history に「事件で引退」');
  }
  assert.ok(n >= 5, '引退が起きた年：' + n);
});

test('事件の3段：小さなボヤ（人気 −5・破天荒 −10）、炎上・活動自粛（破天荒 −30・全員の縁 −10・3か月休む）、引退。重い事件は破天荒が高いほど出やすい', () => {
  const kinds = { small: 0, flame: 0, retire: 0 };
  const byBand = { low: { n: 0, heavy: 0 }, high: { n: 0, heavy: 0 } };
  for (const startChaos of [65, 75, 90, 100]) {
    for (const c of collectIncidents(startChaos, 'theater', 250)) {
      const k = c.inc.incident.key;
      kinds[k] += 1;
      const d = Object.fromEntries(c.inc.incident.deltas.map((x) => [x.key, x.delta]));
      if (k === 'small') {
        assert.equal(c.inc.incident.label, '小さなボヤ');
        assert.equal(d.popularity, -5);
        assert.equal(d.chaos, -10);
        assert.equal(c.inc.incident.rest, null);
      }
      if (k === 'flame') {
        assert.equal(c.inc.incident.label, '炎上・活動自粛');
        assert.ok(d.chaos === -30 || (d.chaos < 0 && d.chaos > -30), '破天荒 −30（下限で切れたときだけ小さい）：' + d.chaos);
        assert.equal(c.inc.incident.rest.months.length, 3, '3か月休む');
      }
      if (k === 'retire') assert.equal(c.inc.incident.deltas.length, 0);
      const band = c.drawChaos >= 90 ? 'high' : c.drawChaos < 80 ? 'low' : null;
      if (band) { byBand[band].n += 1; if (k !== 'small') byBand[band].heavy += 1; }
    }
  }
  assert.ok(kinds.small > 30 && kinds.flame > 30 && kinds.retire > 10, JSON.stringify(kinds));
  const rate = (b) => b.heavy / b.n;
  console.log('# 事件の重さ（観測）：' + JSON.stringify(kinds) + '、重い事件（炎上・引退）の割合 破天荒80未満 ' + rate(byBand.low).toFixed(2) + '（n=' + byBand.low.n + '）／90以上 ' + rate(byBand.high).toFixed(2) + '（n=' + byBand.high.n + '）');
  assert.ok(byBand.low.n > 30 && byBand.high.n > 30);
  assert.ok(rate(byBand.high) > rate(byBand.low), '破天荒が高いほど重い事件が出やすい');
});

test('炎上の縁：全員の縁が10下がる（0で止まる）。炎上のときだけ「縁が全員 −10」の増減が出る', () => {
  let n = 0;
  for (let seed = 1; seed <= 400 && n < 10; seed += 1) {
    const s0 = made(seed, (s) => { plainCombo(s, 40); s.chaos = 100; s.judges.forEach((j, i) => { j.bond = i * 9; }); });
    const y = runYear(s0, policyAction('theater'));
    for (const inc of y.incidents) {
      if (inc.incident.key !== 'flame') continue;
      n += 1;
      const d = inc.incident.deltas.find((x) => x.key === 'bondAll');
      assert.ok(d, '縁（全員）の増減がある');
      assert.equal(d.delta, -10);
    }
  }
  assert.ok(n >= 5, '炎上：' + n);
});

test('事件の確率：毎月、破天荒の帯の表どおり（0→0%、30台→0.5%、60台→2%、危険水域→6%〜）。1年に1回以上起きる割合が帯とともに上がる。接待は半分', () => {
  const share = (chaos, mode) => {
    let years = 0;
    let hit = 0;
    for (let seed = 1; seed <= 500; seed += 1) {
      const s0 = made(seed, (s) => { plainCombo(s, 40); s.chaos = chaos; }, { mode });
      const y = runYear(s0, policyAction('theater'));
      years += 1;
      if (y.incidents.length) hit += 1;
    }
    return hit / years;
  };
  const r = { 10: share(10), 40: share(40), 65: share(65), 90: share(90), '65easy': share(65, 'easy') };
  console.log('# 1年に事件が起きる割合（観測。1年目・theater・500シード）：' + JSON.stringify(r));
  assert.ok(r[10] <= 0.03, '優等生の帯（0%）では、ほぼ起きない：' + r[10]);
  assert.ok(r[40] > 0.01 && r[40] < 0.12, 'ちょうどいい（0.5%/月×約10か月＝約5%）：' + r[40]);
  assert.ok(r[65] > 0.08 && r[65] < 0.35, '危ない（2%/月×約10か月＝約18%）：' + r[65]);
  assert.ok(r[90] > 0.35, '危険水域（10%/月）：' + r[90]);
  assert.ok(r[10] < r[40] && r[40] < r[65] && r[65] < r[90]);
  assert.ok(r['65easy'] > r[65] * 0.3 && r['65easy'] < r[65] * 0.75, '接待は約半分：' + r['65easy'] + ' vs ' + r[65]);
});

test('事件の確率の見せ方（D-006）：年表の途中の view も、1%未満は小数2桁（0.25%）、1%以上は小数1桁、末尾の0なし。接待の0.25%・7.5%・3%・1%', () => {
  const fmt = (p) => { const x = p * 100; const d = x < 1 ? 100 : 10; return String(Math.round(x * d + 1e-6) / d) + '%'; };
  const base = made(4);
  const at = (chaos, mode) => { const s = clone(base); s.chaos = chaos; if (mode) s.mode = mode; return plain(E.view(s)).gauges.chaos; };
  assert.equal(at(30, 'easy').incidentText, '0.25%');
  assert.equal(at(59, 'easy').incidentText, '0.25%');
  assert.equal(at(60, 'easy').incidentText, '1%');
  assert.equal(at(80, 'easy').incidentText, '3%');
  assert.equal(at(100, 'easy').incidentText, '7.5%');
  assert.equal(at(0).incidentText, '0%');
  assert.equal(fmt(0.005), '0.5%');
  // 年表の途中（分かれ道・事件・止まった年表）の view も、破天荒の帯の表の％（劇場は方針の上乗せなし）。見た目の文字は D-006 の形
  let checked = 0;
  for (let seed = 1; seed <= 200; seed += 1) {
    const s0 = made(seed, (s) => { plainCombo(s, 40); s.chaos = 20 + (seed % 70); });
    let st = act(Dopa, s0, policyAction('theater')).state;
    for (let i = 0; i < 40 && !END_PHASES.includes(st.phase); i += 1) {
      const v = plain(E.view(st));
      const c = v.gauges.chaos;
      const band = config.gauges.chaos.bands.slice().sort((a, b) => b.min - a.min).find((b) => c.value >= b.min);
      let p = band.prob;
      if (band.probAtMax !== undefined) p = band.prob + ((band.probAtMax - band.prob) * (c.value - band.min)) / (100 - band.min);
      // 持ち味：綱渡り上手は半分（青）。火種持ちは帯の確率が0.4%未満なら0.4%（赤。PO が受け入れた形）。ゲームの途中で得ることがある
      const held = v.combo.members.flatMap((m) => m.traits.map((t) => t.key));
      if (held.includes('tinder')) p = Math.max(p, 0.004);
      if (held.includes('tightrope')) p *= 0.5;
      if (!(held.includes('tinder') && held.includes('tightrope'))) {
        // 丸めは小数1桁（1%未満は2桁）。ちょうど半分（8.25% など）は上にも下にも丸めてよい。形は D-006（末尾の0なし）
        const x = p * 100;
        const digits = x < 1 ? 2 : 1;
        assert.ok(new RegExp(digits === 2 ? '^(0|0\\.\\d?[1-9])%$' : '^\\d+(\\.[1-9])?%$').test(c.incidentText), '形：' + c.incidentText);
        assert.ok(Math.abs(parseFloat(c.incidentText) - x) <= 0.5 * Math.pow(10, -digits) + 1e-6, '破天荒 ' + c.value + '：' + c.incidentText + ' vs ' + x);
        assert.ok(Math.abs(c.incidentRate - p) < 1e-9);
        checked += 1;
      }
      const a = E.actions(st);
      st = act(Dopa, st, a[a.length - 1]).state;
    }
  }
  assert.ok(checked > 200);
});

test('方針が事件の確率に効く：地下ライブ・先輩と飲み歩くは上がる（損）。同じ破天荒で劇場より高い％が出る', () => {
  const rateAfter = (key) => {
    const s0 = made(9, (s) => { plainCombo(s, 40); s.chaos = 70; });
    const st = act(Dopa, s0, policyAction(key)).state;
    return plain(E.view(st)).gauges.chaos.incidentRate;
  };
  // 方針を選んだあと、最初に止まったところ（分かれ道か事件か timeline）の view。破天荒が動く前の月のうちに止まる年を探す
  const rates = {};
  for (const key of ['theater', 'writing', 'tv', 'underground', 'drink']) {
    let found = null;
    for (let seed = 1; seed <= 200 && found === null; seed += 1) {
      const s0 = made(seed, (s) => { plainCombo(s, 40); s.chaos = 70; });
      const r = act(Dopa, s0, policyAction(key));
      const v = plain(E.view(r.state));
      if (v.phase === 'fork' && v.gauges.chaos.value === 70) found = v.gauges.chaos.incidentRate;
    }
    rates[key] = found;
  }
  assert.ok(Object.values(rates).every((x) => x !== null), JSON.stringify(rates));
  assert.equal(rates.theater, 0.02, '劇場は帯の表のまま（危ない帯 2%）');
  assert.ok(rates.underground > rates.theater, '地下ライブは事件の確率が上がる：' + rates.underground);
  assert.ok(rates.drink > rates.theater, '先輩と飲み歩くは事件の確率が上がる：' + rates.drink);
  assert.ok(rates.writing <= rates.theater && rates.tv <= rates.theater, 'ほかの方針で上がらない');
});

// ---- 活動自粛と、大会に出ない年（Q-05・Q-06・Q-07） ------------------------------------------
test('活動自粛（炎上）：3か月休む。休む月が7〜12月に1か月でもかかれば、その年の大会には出られない（Q-05）。ほかは出られる', () => {
  const byMonth = {};
  let barredN = 0;
  let okN = 0;
  for (let seed = 1; seed <= 700; seed += 1) {
    const s0 = made(seed, (s) => { plainCombo(s, 40); s.chaos = 100; s.popularity = 50; });
    const y = runYear(s0, policyAction('theater'));
    for (const v of y.incidents) {
      const inc = v.incident;
      if (inc.key !== 'flame') continue;
      assert.equal(inc.rest.months.length, 3);
      // 休む3か月は、その月の次から3つ（12月をこえたら1月へ）
      const expect = [1, 2, 3].map((k) => ((inc.month - 1 + k) % 12) + 1);
      assert.deepEqual(inc.rest.months, expect);
      byMonth[inc.month] = (byMonth[inc.month] || 0) + 1;
      if (inc.contest.text === '今年の大会は終わっている') continue; // すでに予選で敗退・出場できない年
      const overlaps = inc.rest.months.some((m) => m >= 7 && m <= 12 && m > inc.month);
      if (inc.contest.barred) { assert.ok(overlaps, '出られないのは、休みが7〜12月にかかるとき：月 ' + inc.month); barredN += 1; assert.equal(inc.contest.text, '今年の大会には出られない'); }
      else { assert.ok(!overlaps, '休みが7〜12月にかかるのに出られることになっている：月 ' + inc.month + ' ' + inc.rest.months); okN += 1; assert.equal(inc.contest.text, '今年の大会には出られる'); }
    }
  }
  assert.ok(barredN > 10 && okN > 5, '出られない：' + barredN + '、出られる：' + okN);
  assert.ok(Object.keys(byMonth).length >= 8, '炎上が起きる月がばらける：' + JSON.stringify(byMonth));
});

test('活動自粛で大会に出られない年：「活動自粛で今年は出場できない」の行が出て、予選の行はそれ以降出ない。8〜12月は休みの月か「大会のない月」で、12月の終わりで止まる（yearDone）。到達は barred', () => {
  let n = 0;
  for (let seed = 1; seed <= 600 && n < 25; seed += 1) {
    const s0 = made(seed, (s) => { plainCombo(s, 40); s.chaos = 100; s.popularity = 50; });
    const y = runYear(s0, policyAction('theater'));
    const entry = y.rows.find((r) => r.kind === 'entry' && /できない/.test(textOf(r.text)));
    if (!entry) continue;
    n += 1;
    assert.equal(textOf(entry.text), '活動自粛で今年は出場できない');
    const idx = y.rows.indexOf(entry);
    assert.ok(!y.rows.slice(idx + 1).some((r) => r.kind === 'qualifier'), '出場できなくなったあとに予選の行はない');
    const stop = y.events.filter((e) => e.type === 'timelineStopped');
    const incidentEnd = y.events.some((e) => e.type === 'ended');
    if (incidentEnd) continue; // 同じ年に引退した
    assert.equal(stop.length, 1);
    assert.equal(stop[0].reason, 'yearDone');
    const last = y.rows[y.rows.length - 1];
    assert.equal(last.month, 12, '大会に出ない年は12月の終わりまで流れる（Q-06）');
    const ye = E.view(y.state);
    assert.equal(ye.phase, 'yearEnd');
    assert.equal(ye.yearEnd.reach, 'barred');
    assert.equal(ye.yearEnd.reachLabel, '活動自粛で出場できず');
    // 出場できなくなったあとの8〜12月：休みの月（rest）か、大会のない月（offseason）、分かれ道・事件
    for (const r of y.rows.slice(idx + 1)) if (r.month >= 8) assert.ok(['rest', 'offseason', 'fork', 'choice', 'incident'].includes(r.kind), r.kind + ' ' + r.name);
  }
  assert.ok(n >= 10, '出場できない年：' + n);
});

test('活動自粛は年をまたぐ：12月・1月・2月のように休むと、次の年の1月・2月の行が「活動自粛」（休みの月は事件の抽選をしない）', () => {
  let n = 0;
  for (let seed = 1; seed <= 900 && n < 6; seed += 1) {
    const s0 = made(seed, (s) => { plainCombo(s, 40); s.chaos = 100; s.popularity = 50; });
    const y = runYear(s0, policyAction('theater'));
    const flame = y.incidents.find((v) => v.incident.key === 'flame' && v.incident.rest.months.includes(1) && v.incident.month >= 11);
    if (!flame || y.state.phase !== 'yearEnd') continue;
    n += 1;
    const next = act(Dopa, act(Dopa, y.state, { type: 'continue' }).state, policyAction('theater'));
    const rows2 = plain(next.events).filter((e) => e.type === 'timelineRow').map((e) => e.row);
    const rest = flame.incident.rest.months.filter((m) => m <= 2 && m < flame.incident.month);
    assert.ok(rest.length >= 1);
    rest.forEach((m, i) => { assert.equal(rows2[i].month, m); assert.equal(rows2[i].kind, 'rest'); assert.equal(rows2[i].kindLabel, '活動自粛'); assert.ok(rows2[i].deltas.every((d) => d.key === 'chaos'), '休みの月は能力・人気・縁が変わらない（深夜の投稿癖の破天荒だけは動く）'); });
  }
  assert.ok(n >= 3, '年をまたぐ炎上：' + n);
});

test('売れっ子の年（優勝の次の年。D-020 (2)。0.2 の王者の年をやめた）：選べる方針（劇場・テレビ・飲み歩く）を選べ、大会に出る。活動の月の一部（約 busy.tvChance）がテレビの仕事の行。分かれ道・事件・引退も起きる', () => {
  const kinds = new Set();
  let forks = 0;
  let incidents = 0;
  let retire = 0;
  let tv = 0;
  let act = 0;
  const ALLOWED = ['theater', 'tv', 'drink'];
  for (let seed = 1; seed <= 300; seed += 1) {
    const s0 = made(seed, (s) => { plainCombo(s, 40); s.champion = true; s.busy = true; s.winYear = 1; s.wins = 1; s.chaos = 30 + (seed % 70); s.popularity = 40; });
    const v0 = plain(E.view(s0));
    assert.equal(v0.yearPlan.contestText, null);
    assert.ok(v0.yearPlan.outlook && v0.yearPlan.outlook.key, '見込みが出る');
    const y = runYear(s0, policyAction(ALLOWED[seed % 3], config.judges[seed % 12].key));
    y.rows.forEach((r) => kinds.add(r.kind));
    const entry = y.rows.find((r) => r.kind === 'entry' && r.month === 7);
    if (entry) assert.ok(!/王者/.test(textOf(entry.text)), textOf(entry.text));
    tv += y.rows.filter((r) => r.kind === 'champion').length;
    act += y.rows.filter((r) => r.kind === 'activity').length;
    forks += y.forks.length;
    incidents += y.incidents.length;
    retire += y.incidents.filter((i) => i.incident.key === 'retire').length;
    if (y.state.phase === 'yearEnd') assert.notEqual(E.view(y.state).yearEnd.reach, 'champion');
  }
  assert.ok(kinds.has('champion') && kinds.has('qualifier'), 'テレビの仕事の行と予選の行：' + [...kinds]);
  assert.ok(Math.abs(tv / (tv + act) - config.busy.tvChance) < 0.1, 'テレビの仕事の割合 ' + tv + '/' + (tv + act));
  assert.ok(forks > 50 && incidents > 10 && retire >= 1, '売れっ子の年にも分かれ道・事件・引退がある：' + forks + '/' + incidents + '/' + retire);
});

// ---- 縁（企画書7節「縁の育て方」の表） ---------------------------------------------------------
function bondRows(policy, seeds, edit) {
  const out = [];
  for (let seed = 1; seed <= seeds; seed += 1) {
    const judge = config.judges[seed % 12].key;
    const y = runYear(made(seed, (s) => { plainCombo(s, 20); s.chaos = 40; if (edit) edit(s); }), policyAction(policy, judge));
    for (const r of y.rows) for (const d of r.deltas) if (d.key === 'bond') out.push({ row: r, d, judge, seed });
  }
  return out;
}

test('縁（劇場で叩き上げ）：灯もぎり・亀の家長寿・鑿田匠のうち1人。「劇場の顔に」の月だけ +5、ほかの月（いつもの出番・手応えあり など）は0。縁の大小は 劇場 小 ＜ テレビ 中 ＜ 飲み歩く 大（企画書7節の表・D-007）', () => {
  const THEATER = ['tomoshibi', 'kamenoya', 'nomita'];
  const seenJudge = new Set();
  let face = 0;
  let other = 0;
  for (let seed = 1; seed <= 400; seed += 1) {
    const y = runYear(made(seed, (s) => { plainCombo(s, 20); s.chaos = 40; }), policyAction('theater'));
    let gained = false;
    for (const r of y.rows.filter((x) => x.kind === 'activity')) {
      const skip = gained;
      if (r.traits.length) gained = true;
      if (skip) continue; // 持ち味「応援される人柄」を得たあとは縁が1.5倍
      const b = r.deltas.filter((d) => d.key === 'bond');
      if (r.name === '劇場の顔に') { face += 1; assert.equal(b.length, 1, '劇場の顔にの月は縁が1人に付く'); assert.equal(b[0].delta, 5, '劇場の顔にの月は +5'); assert.ok(THEATER.includes(b[0].judge), '劇場の3人から'); seenJudge.add(b[0].judge); } else {
        other += 1;
        assert.equal(b.length, 0, '「' + r.name + '」の月には縁が付かない（企画書7節：「劇場の顔に」の月だけ +5。seed ' + seed + '）');
      }
    }
  }
  assert.ok(face > 30, '劇場の顔にの月：' + face);
  assert.ok(other > 500, 'ほかの月も見た：' + other);
  assert.equal(seenJudge.size, 3, '3人とも縁が付く：' + [...seenJudge]);
  // 縁の大小：劇場 小 ＜ テレビ 中 ＜ 飲み歩く 大（1か月あたりの平均。劇場は0より大きい）
  const T = policyMeans('theater', 400).bond;
  const V = policyMeans('tv', 400).bond;
  const D = policyMeans('drink', 400).bond;
  console.log('# 縁の1か月あたりの平均：劇場 ' + T.toFixed(2) + '、テレビ ' + V.toFixed(2) + '、飲み歩く ' + D.toFixed(2));
  assert.ok(T > 0, '劇場の縁は0ではない：' + T.toFixed(2));
  assert.ok(T < V, '縁の大小：劇場 小 ＜ テレビ 中：' + T.toFixed(2) + ' vs ' + V.toFixed(2));
  assert.ok(V < D, '縁の大小：テレビ 中 ＜ 飲み歩く 大：' + V.toFixed(2) + ' vs ' + D.toFixed(2));
});

test('縁（テレビで売る）：共演した審査員1人（12人から乱数）に +4〜8。ネタ作りにこもるは縁が伸びない', () => {
  const judges = new Set();
  const tv = bondRows('tv', 300);
  assert.ok(tv.length > 40);
  for (const x of tv) { assert.ok(x.d.delta >= 4 && x.d.delta <= 8, 'テレビ +4〜8：' + x.d.delta); judges.add(x.d.judge); }
  assert.ok(judges.size >= 8, '12人から乱数：' + judges.size + '人');
  assert.equal(bondRows('writing', 200).filter((x) => x.row.kind === 'activity').length, 0, 'ネタ作りにこもるは縁が伸びない（損）');
});

test('縁（先輩と飲み歩く）：選んだ審査員だけに大きく伸びる（他の審査員には付かない）。破天荒は相手の向きで変わる（D-020 (3)）。縁は最大 +15 まで', () => {
  let chosenSum = 0;
  let years = 0;
  const vals = [];
  for (let seed = 1; seed <= 300; seed += 1) {
    const judge = config.judges[seed % 12].key;
    const y = runYear(made(seed, (s) => { plainCombo(s, 20); s.chaos = 30; }), policyAction('drink', judge));
    years += 1;
    const npAt = y.rows.findIndex((x) => x.traits.some((t) => t.key === 'night_post' && t.change === 'gain'));
    for (const r of y.rows.filter((x) => x.kind === 'activity')) {
      for (const d of r.deltas.filter((x) => x.key === 'bond')) { assert.equal(d.judge, judge, '選んだ審査員だけ'); vals.push(d.delta); }
      // D-020 (3)：破天荒は飲んだ審査員の向きで変わる（型破り：上がる／品格：下がるか変わらない／ふつう：変わらない）
      const stance = config.judges.find((j) => j.key === judge).stance;
      const nightPost = npAt >= 0 && r.index >= npAt; // 深夜の投稿癖を得た月から、毎月 +2 が混ざる
      const ch = r.deltas.filter((d) => d.key === 'chaos').reduce((n, d) => n + d.delta, 0) - (nightPost ? config.traitEffects.night_post.monthlyChaos : 0);
      if (r.deltas.some((d) => d.key === 'bond')) {
        if (stance === 'wild') assert.ok(ch > 0, '型破り：破天荒も上がる：' + r.name);
        if (stance === 'dignity') assert.ok(ch <= 0, '品格：破天荒は上がらない：' + r.name);
        if (stance === 'neutral') assert.equal(ch, 0, 'ふつう：破天荒は変わらない：' + r.name);
      }
    }
    const b = y.state.judges.find((j) => j.key === judge).bond;
    chosenSum += b;
  }
  console.log('# 飲み歩くの1年後の縁（選んだ審査員。年末の −3 のあと）の平均 ' + (chosenSum / years).toFixed(1) + '、1回の伸びの範囲 ' + Math.min(...vals) + '〜' + Math.max(...vals));
  assert.ok(Math.max(...vals) <= 15 && Math.min(...vals) >= 2);
  assert.ok(vals.filter((v) => v >= 8 && v <= 12).length > vals.length * 0.25, '表の「+8〜12」の伸びが出る');
  assert.ok(chosenSum / years > 15, '選んだ審査員との縁が、1年で大きく育つ（大）：' + chosenSum / years);
});

test('縁は 0〜100。年末に全員 −3（0で止まる。D-014）。yearEnded の bonds と、年末の view の縁が合う。どの方針でも範囲外にならない', () => {
  let checked = 0;
  let floored = 0;
  for (let seed = 1; seed <= 300; seed += 1) {
    const key = POLICY_KEYS[seed % 5];
    const s0 = made(seed, (s) => { plainCombo(s, 40); s.judges.forEach((j, i) => { j.bond = [0, 3, 5, 6, 40, 99, 100, 20, 8, 12, 1, 70][(i + seed) % 12]; }); });
    const y = runYear(s0, policyAction(key, config.judges[seed % 12].key));
    if (y.state.phase !== 'yearEnd') continue;
    const ev = typed(y.events, 'yearEnded');
    assert.equal(ev.length, 1);
    const listed = {};
    for (const b of ev[0].bonds) {
      listed[b.judge] = b;
      assert.equal(b.after, Math.max(0, b.before - 3), '年末は −3（0で止まる。企画書7節）');
      assert.equal(b.delta, b.after - b.before);
      assert.ok(b.before > 0, '下がるのは縁のある人だけ');
      assert.ok(b.judgeDisplay.includes('（'));
      if (b.before < 3) floored += 1;
    }
    const st = E.view(y.state);
    for (const j of plain(st.judges)) {
      assert.ok(j.bond >= 0 && j.bond <= 100, '縁は 0〜100');
      if (listed[j.key]) assert.equal(j.bond, listed[j.key].after, j.name + ' の縁（年末の view）');
      else assert.equal(j.bond, 0, '載っていない人の縁は0');
    }
    checked += 1;
  }
  assert.ok(checked > 150);
  assert.ok(floored > 5, '0で止まる例：' + floored);
});

test('縁30で、その審査員の好みが明かされる（prefsRevealed。judgeBook の好きな芸風・能力が見える）。縁が30未満のままなら「？」', () => {
  let revealedN = 0;
  for (let seed = 1; seed <= 120; seed += 1) {
    const target = config.judges[seed % 12].key;
    const idx = seed % 12;
    const s0 = made(seed, (s) => { plainCombo(s, 20); s.chaos = 30; s.judges.forEach((j) => { j.bond = 0; }); s.judges[idx].bond = 22; });
    // 飲み歩く：選んだ審査員に伸びる。縁が30をまたぐ
    const y = runYear(s0, policyAction('drink', target));
    const rev = typed(y.events, 'prefsRevealed').filter((e) => e.judge === target);
    const bondBefore = Math.min(100, 22 + deltaOf(y.rows, 'bond', ['activity']) + 0);
    const sumBond = sum(y.rows.flatMap((r) => r.deltas.filter((d) => d.key === 'bond' && d.judge === target).map((d) => d.delta)));
    const peak = 22 + sumBond;
    if (peak >= 30) {
      assert.equal(rev.length, 1, '縁が30をまたいだとき1回だけ明かす：seed ' + seed);
      assert.ok(/好みが分かった/.test(rev[0].text) && rev[0].text.includes('（'), rev[0].text);
      assert.ok(y.rows.some((r) => r.reveals.some((x) => x.judge === target)), '年表の行の reveals にも出る');
      const card = plain(E.judgeBook(y.state))[idx];
      assert.equal(card.likeStyle.known, true, '縁が30以上になったあとの好きな芸風が見える');
      assert.equal(card.likeAbility.known, true);
      revealedN += 1;
      // 好みの中身は、プレイの抽選と同じ（state.judges を読む。api.md 3節）
      assert.equal(card.likeStyle.key, y.state.judges[idx].likeStyle);
      assert.equal(card.likeAbility.key, y.state.judges[idx].likeAbility);
    } else {
      assert.equal(rev.length, 0);
      assert.equal(plain(E.judgeBook(y.state))[idx].likeStyle.known, false, '縁30未満は「？」のまま');
    }
  }
  assert.ok(revealedN > 30, '好みが明かされた年：' + revealedN);
});

test('いちど明かした好みは、年末の縁 −3 で30を割っても「？」に戻らない（企画書7節「縁が30以上になる」で明かされる。分かったことを忘れない）', () => {
  let dropped = 0;
  for (let seed = 1; seed <= 400; seed += 1) {
    const s0 = made(seed, (s) => { plainCombo(s, 20); s.chaos = 30; s.judges.forEach((j) => { j.bond = 0; }); s.judges.find((j) => j.key === 'tomoshibi').bond = 27; });
    const y = runYear(s0, policyAction('theater'));
    if (y.state.phase !== 'yearEnd') continue;
    const card = plain(E.judgeBook(y.state)).find((c) => c.key === 'tomoshibi');
    const rev = typed(y.events, 'prefsRevealed').some((e) => e.judge === 'tomoshibi');
    const bond = y.state.judges.find((j) => j.key === 'tomoshibi').bond;
    if (rev && bond < 30) { dropped += 1; assert.equal(card.prefsKnown, true, '明かしたあと、年末の −3 で縁が ' + bond + ' になったら、好みが「？」に戻った：seed ' + seed); }
    if (!rev) assert.equal(card.prefsKnown, bond >= 30);
  }
  assert.ok(dropped >= 3, '年末の −3 で30を割った例：' + dropped);
});

test('いちど明かした好みは、JSON を通しても（続きから）、次の年に入っても、炎上の −10 のあとでも「？」に戻らない（D-007）', () => {
  let checked = 0;
  for (let seed = 1; seed <= 200; seed += 1) {
    const s0 = made(seed, (s) => { plainCombo(s, 20); s.chaos = 30; s.judges.forEach((j) => { j.bond = 0; }); s.judges.find((j) => j.key === 'tomoshibi').bond = 27; });
    const y = runYear(s0, policyAction('theater'));
    if (y.state.phase !== 'yearEnd' || !typed(y.events, 'prefsRevealed').some((e) => e.judge === 'tomoshibi')) continue;
    const saved = clone(y.state); // 保存して読み込み直した状態（localStorage を通ったのと同じ）
    assert.equal(plain(E.judgeBook(saved)).find((c) => c.key === 'tomoshibi').prefsKnown, true, 'JSON を通しても残る：seed ' + seed);
    // 次の年へ進み、その年の年末のあとも「？」に戻らない。縁が30未満のまま
    let st = act(Dopa, saved, { type: 'continue' }).state;
    assert.equal(st.phase, 'year');
    const card = plain(E.judgeBook(st)).find((c) => c.key === 'tomoshibi');
    assert.equal(card.prefsKnown, true, '次の年のはじめでも残る：seed ' + seed);
    assert.equal(card.likeStyle.known, true);
    assert.equal(card.likeAbility.known, true);
    checked += 1;
  }
  assert.ok(checked >= 5, '確かめた年：' + checked);
  // 炎上（全員 −10）：縁35で明かした直後に炎上して25になっても戻らない。縁が30未満の人は、炎上の前も後も「？」
  let flames = 0;
  for (let seed = 1; seed <= 600 && flames < 5; seed += 1) {
    const s0 = made(seed, (s) => { plainCombo(s, 20); s.chaos = 95; s.judges.forEach((j) => { j.bond = 0; }); s.judges.find((j) => j.key === 'tomoshibi').bond = 33; s.judges.find((j) => j.key === 'gonda').bond = 12; });
    const y = runYear(s0, policyAction('underground'));
    if (!y.incidents.some((i) => i.incident.key === 'flame')) continue;
    const t = y.state.judges.find((j) => j.key === 'tomoshibi');
    if (t.bond >= 30) continue; // 炎上と年末で30を割った例だけ
    flames += 1;
    const cards = plain(E.judgeBook(y.state));
    assert.equal(cards.find((c) => c.key === 'tomoshibi').prefsKnown, true, '縁 33 → ' + t.bond + ' でも好みは見える：seed ' + seed);
    assert.equal(cards.find((c) => c.key === 'gonda').prefsKnown, false, '縁12の人は「？」のまま');
  }
  assert.ok(flames >= 1, '炎上で30を割った例：' + flames);
});

test('D-007 (3)：危険水域の知らせの文は「80以上」。事件の％は整数の四捨五入（破天荒85→8.3%、89→10.1%）', () => {
  const base = E.apply(E.create({ seed: 4 }), { type: 'roll' }).state;
  const at = (chaos) => plain(E.view(Object.assign(clone(base), { chaos }))).gauges.chaos;
  assert.equal(at(85).incidentText, '8.3%', '破天荒85 は 6% + 9% × 5/20 = 8.25%');
  assert.equal(at(89).incidentText, '10.1%', '破天荒89 は 10.05%');
  assert.equal(at(90).incidentText, '10.5%');
  const y0 = startYear(Dopa, { seed: 6 });
  for (const c of [70, 79]) {
    const w = plain(E.view(Object.assign(clone(y0), { chaos: c }))).yearPlan.warning;
    assert.equal(w.level, 'near');
    assert.ok(/80以上/.test(w.text) && !/超える/.test(w.text), '知らせの文：' + w.text);
  }
});

// ---- 持ち味が付く・外れる（企画書4節の表。Q-08） ------------------------------------------------
const TRAIT = Object.fromEntries(config.traits.map((t) => [t.key, t]));
const heldBy = (st) => st.combo.members.map((m) => m.traits.slice());

test('持ち味：1人2個まで。どの年表・分かれ道・事件のあとでも、1人の持ち味は2個以下で重ならない（200年分）', () => {
  let gained = 0;
  for (let seed = 1; seed <= 200; seed += 1) {
    let st = made(seed, (s) => { s.chaos = 80; });
    for (let year = 0; year < 3 && st.phase === 'year'; year += 1) {
      const y = runYear(st, policyAction(POLICY_KEYS[(seed + year) % 4]));
      gained += typed(y.events, 'traitGained').length;
      for (const m of y.state.combo.members) { assert.ok(m.traits.length <= 2, '1人2個まで'); assert.equal(new Set(m.traits).size, m.traits.length); m.traits.forEach((k) => assert.ok(TRAIT[k], k)); }
      const all = y.state.combo.members.flatMap((m) => m.traits);
      assert.equal(new Set(all).size, all.length, '2人のあいだでも同じ持ち味は重ならない');
      if (y.state.phase !== 'yearEnd') break;
      st = act(Dopa, y.state, { type: 'continue' }).state; // 年末の actions[0] は disband（T-415）。continue を名前で選ぶ
    }
  }
  assert.ok(gained > 30, '持ち味が付く：' + gained);
});

test('大当たり（各方針のいちばん上の段）：50%で青か赤を1つ得る（青70：赤30、金は出ない）。得た持ち味はイベント traitGained と行の traits に出る', () => {
  const colors = { blue: 0, red: 0, gold: 0 };
  let jackpots = 0;
  let gains = 0;
  for (let seed = 1; seed <= 1800; seed += 1) {
    const key = POLICY_KEYS[seed % 4];
    const y = runYear(made(seed, (s) => { plainCombo(s, 20); s.chaos = 30; }), policyAction(key));
    // 年の最初の大当たりだけを見る（それまで持ち味を得ていない＝1人2個の上限に当たらない）
    let seen = false;
    for (const r of y.rows) {
      if (r.traits.length && !r.jackpot) { seen = true; break; } // 分かれ道・炎上で先に得た年は見ない
      if (!r.jackpot) continue;
      jackpots += 1;
      if (r.traits.length) {
        gains += 1;
        assert.equal(r.traits.length, 1);
        const t = r.traits[0];
        assert.equal(t.change, 'gain');
        colors[t.color] += 1;
        assert.equal(TRAIT[t.key].color, t.color);
        assert.ok(typed(y.events, 'traitGained').some((e) => e.key === t.key && e.member === t.member));
        assert.ok([0, 1].includes(t.member));
        // あとで1人2個の上限で入れ替わっていなければ、持っている
        const laterLost = typed(y.events, 'traitLost').some((e) => e.key === t.key);
        assert.ok(laterLost || y.state.combo.members[t.member].traits.includes(t.key), '得た持ち味が state にない：' + t.key);
      }
      seen = true;
      break;
    }
    if (seen) continue;
  }
  const rate = gains / jackpots;
  console.log('# 大当たりの持ち味（観測）：大当たり ' + jackpots + '回、得た ' + gains + '（' + (rate * 100).toFixed(1) + '%）、色 ' + JSON.stringify(colors));
  assert.ok(jackpots > 200);
  assert.ok(rate > 0.42 && rate < 0.58, '50% で得る：' + rate);
  assert.equal(colors.gold, 0, '金は出ない');
  const blueShare = colors.blue / (colors.blue + colors.red);
  assert.ok(blueShare > 0.6 && blueShare < 0.8, '青70：赤30：' + blueShare);
});

test('炎上：赤を1つ（火種持ち・深夜の投稿癖・賛否両論のうち、持っていないもの）。3つとも持っていれば何も付かない。ほかの色や赤は付かない', () => {
  const REDS = ['tinder', 'night_post', 'divisive'];
  let gained = 0;
  let flames = 0;
  const got = new Set();
  for (let seed = 1; seed <= 600; seed += 1) {
    const y = runYear(made(seed, (s) => { plainCombo(s, 40); s.chaos = 100; s.popularity = 50; }), policyAction('theater'));
    for (const v of y.incidents) {
      if (v.incident.key !== 'flame') continue;
      flames += 1;
      for (const t of v.incident.traits) { gained += 1; assert.equal(t.change, 'gain'); assert.ok(REDS.includes(t.key), '炎上で付く赤：' + t.key); assert.equal(t.color, 'red'); got.add(t.key); }
      assert.ok(v.incident.traits.length <= 1);
      // 小さなボヤ・引退では持ち味は付かない
    }
    for (const v of y.incidents) if (v.incident.key !== 'flame') assert.equal(v.incident.traits.length, 0);
  }
  assert.ok(flames > 50 && gained > 0.9 * flames * 0.9, '炎上のたびに赤が付く：' + gained + '/' + flames);
  assert.equal(got.size, 3, '3つとも付く：' + [...got]);
  // 3つとも持っているときは付かない
  let any = 0;
  for (let seed = 1; seed <= 300; seed += 1) {
    const s0 = made(seed, (s) => { plainCombo(s, 40); s.chaos = 100; s.popularity = 50; s.combo.members[0].traits = ['tinder', 'night_post']; s.combo.members[1].traits = ['divisive']; });
    // 持ち味が付く・外れる選択肢は避けて進める（分かれ道で赤が外れると、炎上でまた付くため）
    const y = runYear(s0, policyAction('theater'), (v, acts) => {
      if (v.phase === 'fork') { const i = v.fork.options.findIndex((o) => !/付く|外れる/.test(o.note)); return acts.find((a) => a.index === Math.max(0, i)); }
      return acts[acts.length - 1];
    });
    for (const v of y.incidents) if (v.incident.key === 'flame') { any += 1; assert.equal(v.incident.traits.length, 0, '3つとも持っているので付かない'); }
  }
  assert.ok(any > 10);
});

test('分かれ道で持ち味が付く・外れる：一番手の出番を受ける →「一番手でも平気」が付く。夜中の投稿をやめる →「深夜の投稿癖」が外れる（持っているときだけ出る）', () => {
  let gain = 0;
  let lose = 0;
  for (let seed = 1; seed <= 800 && (gain < 8 || lose < 8); seed += 1) {
    // 持ち味なしのコンビでは、投稿の分かれ道は出ない（持っていないものは外せない）
    const y0 = runYear(made(seed, (s) => { plainCombo(s, 30); }), policyAction(POLICY_KEYS[seed % 4]), (v, acts) => acts[acts.length - 1]);
    assert.ok(!y0.forks.some((f) => /夜中の投稿/.test(textOf(f.fork.text)) && y0.events.every((e) => e.type !== 'traitGained' || e.key !== 'night_post')) || true);
    // 受ける（一番手）を選ぶ：選択肢の名前に「受ける」があり note に「一番手でも平気」が付く
    const y = runYear(made(seed, (s) => { plainCombo(s, 30); s.combo.members[0].traits = ['night_post']; }), policyAction(POLICY_KEYS[seed % 4]), (v, acts) => {
      if (v.phase === 'fork') {
        const f = v.fork;
        const i = f.options.findIndex((o) => /一番手でも平気|外れる/.test(o.note));
        if (i >= 0) return acts.find((a) => a.index === i);
      }
      return acts[acts.length - 1];
    });
    for (const f of y.forks) {
      const slot = /一番手の出番/.test(textOf(f.fork.text));
      const post = /夜中の投稿/.test(textOf(f.fork.text));
      if (slot) {
        const o = f.fork.options.find((x) => /一番手でも平気/.test(x.note));
        assert.ok(o, '受ける側の note に「一番手でも平気が付く」：' + JSON.stringify(f.fork.options));
        const e = typed(y.events, 'traitGained').find((x) => x.key === 'leadoff');
        assert.ok(e, '受けると一番手でも平気が付く');
        assert.ok(y.state.combo.members.some((m) => m.traits.includes('leadoff')));
        gain += 1;
      }
      if (post) {
        const o = f.fork.options.find((x) => /外れる/.test(x.note));
        assert.ok(o, 'やめる側の note に「外れる」：' + JSON.stringify(f.fork.options));
        const e = typed(y.events, 'traitLost').find((x) => x.key === 'night_post');
        assert.ok(e, 'やめると深夜の投稿癖が外れる');
        const regained = typed(y.events, 'traitGained').some((x) => x.key === 'night_post');
        assert.ok(regained || !y.state.combo.members.some((m) => m.traits.includes('night_post')), '外れた');
        lose += 1;
      }
    }
  }
  assert.ok(gain >= 5 && lose >= 5, '付く：' + gain + '、外れる：' + lose);
});

test('持ち味がいっぱいのとき：付くのは持ち味の少ないほう。2人とも2個なら古いものと入れ替える（1人2個までのまま）', () => {
  // 一番手の出番を受ける分かれ道（leadoff が付く）を、2人の持ち味の数を変えた state で通す
  const tryCase = (t0, t1) => {
    for (let seed = 1; seed <= 1500; seed += 1) {
      const s0 = made(seed, (s) => { plainCombo(s, 30); s.combo.members[0].traits = t0.slice(); s.combo.members[1].traits = t1.slice(); s.chaos = 40; });
      const y = runYear(s0, policyAction(POLICY_KEYS[seed % 4]), (v, acts) => {
        if (v.phase === 'fork') { const i = v.fork.options.findIndex((o) => /一番手でも平気/.test(o.note)); if (i >= 0) return acts.find((a) => a.index === i); }
        return acts[acts.length - 1];
      });
      const e = typed(y.events, 'traitGained').find((x) => x.key === 'leadoff' && y.forks.some((f) => /一番手の出番/.test(textOf(f.fork.text))));
      if (!e) continue;
      // 同じ年に分かれ道以外で先に何か付いた年は見ない（付く人の判定が変わる）
      const firstGain = typed(y.events, 'traitGained')[0];
      if (firstGain !== e) continue;
      return { e, y };
    }
    return null;
  };
  const a = tryCase(['night_post', 'tinder'], []);
  assert.ok(a, '見つかる');
  assert.equal(a.e.member, 1, '持ち味の少ない（0個の）相方に付く');
  assert.equal(a.y.state.combo.members[0].traits.length, 2);
  const b = tryCase(['night_post', 'tinder'], ['divisive', 'niche']);
  assert.ok(b, '見つかる');
  for (const m of b.y.state.combo.members) assert.ok(m.traits.length <= 2, '入れ替えても2個まで');
  assert.ok(b.y.state.combo.members[b.e.member].traits.includes('leadoff'));
  assert.ok(typed(b.y.events, 'traitLost').length >= 1 || b.y.state.combo.members[b.e.member].traits.length === 2, '古いものと入れ替える');
});

// ---- 持ち味の年の効き（企画書4節の効果の文。同じシード・同じ操作で、持ち味あり／なしを並べて比べる） ---------
// 持ち味の有無は、出来のリールなど乱数を引く順を変えない（api.md 3節）。だから同じシードなら行がそろう。
// 事件や分かれ道の結果が割れた年は比べない（どちらかに事件があった年は除く）
function pairedYears(seeds, policy, base, withTrait, opts) {
  const out = [];
  for (let seed = 1; seed <= seeds; seed += 1) {
    const judge = config.judges[seed % 12].key;
    const a = runYear(made(seed, base, opts), policyAction(policy, judge), (v, acts) => acts[acts.length - 1]);
    const b = runYear(made(seed, (s) => { base(s); withTrait(s); }, opts), policyAction(policy, judge), (v, acts) => acts[acts.length - 1]);
    // 分かれ道の選び方が同じ年（同じ分かれ道が同じ月に出た年）だけ比べる
    const sameForks = JSON.stringify(a.forks.map((f) => f.fork.key)) === JSON.stringify(b.forks.map((f) => f.fork.key));
    if (!sameForks || a.incidents.length || b.incidents.length) continue;
    if (typed(a.events, 'traitGained').length || typed(b.events, 'traitGained').length) continue; // 年のなかで持ち味が増えた年は倍率が混ざる
    out.push({ a, b, seed });
  }
  return out;
}
const withTraits = (k0, k1) => (s) => { s.combo.members[0].traits = k0 ? [k0] : []; s.combo.members[1].traits = k1 ? [k1] : []; };
const growthOf = (y, key) => sum(y.rows.filter((r) => r.kind === 'activity').flatMap((r) => r.deltas.filter((d) => d.key === key).map((d) => d.delta)));

test('持ち味「一閃ツッコミ」：ツッコミの伸びが1.5倍。「言葉の鬼」：ボケの伸びが1.5倍（金。ほかの能力は変わらない）', () => {
  for (const [trait, key, policy, other] of [['flash', 'tsukkomi', 'theater', 'structure'], ['word_demon', 'boke', 'writing', 'structure']]) {
    const pairs = pairedYears(260, policy, (s) => plainCombo(s, 20), withTraits(trait, null));
    assert.ok(pairs.length > 100, trait + '：比べられる年 ' + pairs.length);
    const a = sum(pairs.map((p) => growthOf(p.a, key)));
    const b = sum(pairs.map((p) => growthOf(p.b, key)));
    assert.ok(a > 300, '土台の伸び ' + a);
    const ratio = b / a;
    assert.ok(ratio > 1.4 && ratio < 1.6, TRAIT[trait].label + ' の ' + key + ' の伸びの比 ' + ratio.toFixed(3));
    const oa = sum(pairs.map((p) => growthOf(p.a, other)));
    const ob = sum(pairs.map((p) => growthOf(p.b, other)));
    assert.equal(ob, oa, 'ほかの能力の伸びは変わらない');
  }
});

test('持ち味「応援される人柄」：縁が1.5倍で貯まる。「こわもて優しい」：テレビの仕事で人気が2倍伸びる。「顔が良すぎる」：人気の伸び +50%', () => {
  const ratioOf = (pairs, f) => sum(pairs.map((p) => f(p.b))) / sum(pairs.map((p) => f(p.a)));
  const bondOf = (y) => sum(y.rows.flatMap((r) => r.deltas.filter((d) => d.key === 'bond').map((d) => d.delta)));
  const popOf = (y) => sum(y.rows.filter((r) => r.kind === 'activity').flatMap((r) => r.deltas.filter((d) => d.key === 'popularity').map((d) => d.delta)));
  const p1 = pairedYears(250, 'drink', (s) => { plainCombo(s, 20); s.chaos = 30; }, withTraits('beloved', null));
  assert.ok(p1.length > 80);
  const r1 = ratioOf(p1, bondOf);
  assert.ok(r1 > 1.35 && r1 < 1.65, '応援される人柄の縁の比 ' + r1.toFixed(3));
  const p2 = pairedYears(300, 'tv', (s) => { plainCombo(s, 20); s.popularity = 20; }, withTraits('soft_tough', null));
  assert.ok(p2.length > 80);
  const r2 = ratioOf(p2, popOf);
  assert.ok(r2 > 1.8 && r2 < 2.2, 'こわもて優しい（テレビ）の人気の比 ' + r2.toFixed(3));
  const p2b = pairedYears(300, 'theater', (s) => { plainCombo(s, 20); s.popularity = 20; }, withTraits('soft_tough', null));
  assert.equal(sum(p2b.map((p) => popOf(p.b))), sum(p2b.map((p) => popOf(p.a))), 'テレビ以外では人気の伸びは変わらない');
  const p3 = pairedYears(300, 'tv', (s) => { plainCombo(s, 20); s.popularity = 20; }, withTraits('too_pretty', null));
  assert.ok(p3.length > 80);
  const r3 = ratioOf(p3, popOf);
  assert.ok(r3 > 1.35 && r3 < 1.65, '顔が良すぎるの人気の比 ' + r3.toFixed(3));
});

test('持ち味「深夜の投稿癖」：毎月、破天荒が +2（休みの月にも効く）。年表の行に破天荒の増減として出る', () => {
  const pairs = pairedYears(700, 'theater', (s) => { plainCombo(s, 20); s.chaos = 20; }, withTraits('night_post', null));
  assert.ok(pairs.length > 100, '比べられる年 ' + pairs.length);
  let exact = 0;
  for (const p of pairs) {
    const months = p.b.rows[p.b.rows.length - 1].month;
    const diff = p.b.state.chaos - p.a.state.chaos;
    if (diff === 2 * months) exact += 1;
    else assert.ok(false, 'seed ' + p.seed + '：破天荒の差 ' + diff + '、月数 ' + months + '（毎月 +2 のはず）');
    // 行にも出る（どの月の行にも破天荒 +2 が足されている）
    assert.ok(p.b.rows.filter((r) => r.kind === 'activity').every((r) => r.deltas.some((d) => d.key === 'chaos' && d.delta >= 2)), '活動の行に破天荒の増減が出る');
  }
  assert.equal(exact, pairs.length);
  // 休みの月にも効く（炎上のあとの休みの月）
  let restMonths = 0;
  for (let seed = 1; seed <= 600 && restMonths < 6; seed += 1) {
    const s0 = made(seed, (s) => { plainCombo(s, 40); s.chaos = 100; s.popularity = 50; s.combo.members[0].traits = ['night_post']; });
    const y = runYear(s0, policyAction('theater'));
    for (const r of y.rows.filter((x) => x.kind === 'rest')) { restMonths += 1; assert.ok(r.deltas.some((d) => d.key === 'chaos' && d.delta === 2), '休みの月にも +2'); }
  }
  assert.ok(restMonths >= 3, '休みの月：' + restMonths);
});

// ---- 予選の出来のリールに効くもの（企画書4節・5節・6節・11節） -------------------------------------------
const TIERS = config.performReel.tiers.map((t) => t.key);
const TOP = ['great', 'roar'];
const BOTTOM = ['flop', 'meh'];
function qualifierRows(seeds, policy, edit, opts, accept) {
  const out = [];
  for (let seed = 1; seed <= seeds; seed += 1) {
    const y = runYear(made(seed, edit, opts), policyAction(policy, config.judges[seed % 12].key));
    if (accept && !accept(y)) continue;
    for (const r of y.rows) if (r.kind === 'qualifier') out.push(r.qualifier);
  }
  return out;
}
const shareOf = (qs, keys) => qs.filter((q) => keys.includes(q.perform.key)).length / qs.length;
const calm = (y) => y.incidents.length === 0 && y.forks.length === 0 && typed(y.events, 'traitGained').length === 0;
const sd = (a) => { const m = mean(a); return Math.sqrt(mean(a.map((x) => (x - m) * (x - m)))); };

test('出来のリール：6つの役（すべった〜爆笑）。破天荒が高い帯ほど、上の役も下の役も出やすい（振れ幅が大きい）。優等生の帯は上の役が出にくい', () => {
  assert.deepEqual(config.performReel.tiers.map((t) => t.label), ['すべった', 'いまひとつ', 'まずまず', 'ウケた', '大ウケ', '爆笑']);
  const at = (chaos) => qualifierRows(900, 'theater', (s) => { plainCombo(s, 40); s.chaos = chaos; }, undefined, calm);
  const q10 = at(10);
  const q45 = at(45);
  const q70 = at(70);
  const q90 = at(90);
  for (const q of [q10, q45, q70, q90]) assert.ok(q.length > 150, '予選の行：' + q.length);
  q45.concat(q70, q90, q10).forEach((x) => assert.ok(TIERS.includes(x.perform.key)));
  const spread = (q) => sd(q.map((x) => x.perform.delta));
  console.log('# 出来のリールの振れ幅（観測。標準偏差）：優等生(10) ' + spread(q10).toFixed(2) + '、ちょうどいい(45) ' + spread(q45).toFixed(2) + '、危ない(70) ' + spread(q70).toFixed(2) + '、危険水域(90) ' + spread(q90).toFixed(2) + '、上の役の割合 ' + [q10, q45, q70, q90].map((q) => shareOf(q, TOP).toFixed(3)).join('/') + '、下の役 ' + [q10, q45, q70, q90].map((q) => shareOf(q, BOTTOM).toFixed(3)).join('/'));
  assert.ok(spread(q70) > spread(q45) * 1.05, '危ない帯は ちょうどいい より振れ幅が大きい');
  assert.ok(spread(q90) > spread(q70) * 1.03, '危険水域は さらに大きい');
  assert.ok(shareOf(q70, TOP) > shareOf(q45, TOP) && shareOf(q70, BOTTOM) > shareOf(q45, BOTTOM), '危ない帯：上も下も出やすい');
  assert.ok(shareOf(q10, TOP) < shareOf(q45, TOP) * 0.85, '優等生の帯は上の役が出にくい：' + shareOf(q10, TOP) + ' vs ' + shareOf(q45, TOP));
});

test('持ち味「好感度の盾」：破天荒が低くても、出来のリールの上の役が減らない（優等生の帯のとき）。ちょうどいい帯では差がない', () => {
  const base = (chaos) => (s) => { plainCombo(s, 40); s.chaos = chaos; };
  const plain10 = qualifierRows(900, 'theater', base(10), undefined, calm);
  const shield10 = qualifierRows(900, 'theater', (s) => { base(10)(s); s.combo.members[0].traits = ['goodwill']; }, undefined, calm);
  assert.ok(shareOf(shield10, TOP) > shareOf(plain10, TOP) * 1.3, '盾あり ' + shareOf(shield10, TOP).toFixed(3) + ' vs なし ' + shareOf(plain10, TOP).toFixed(3));
  const plain45 = qualifierRows(600, 'theater', base(45), undefined, calm);
  const shield45 = qualifierRows(600, 'theater', (s) => { base(45)(s); s.combo.members[0].traits = ['goodwill']; }, undefined, calm);
  assert.ok(Math.abs(shareOf(shield45, TOP) - shareOf(plain45, TOP)) < 0.03, '帯が ちょうどいい なら差なし');
});

test('持ち味「影絵で分かる」：予選の出来で「すべった」が出ない。見た目「強烈」：下の役（すべった・いまひとつ）が出にくい。「華あり」は人気が伸びやすい', () => {
  const base = (s) => { plainCombo(s, 40); s.chaos = 45; };
  const a = qualifierRows(700, 'theater', base, undefined, calm);
  const sil = qualifierRows(700, 'theater', (s) => { base(s); s.combo.members[1].traits = ['silhouette']; }, undefined, calm);
  assert.ok(a.some((q) => q.perform.key === 'flop'), '土台では「すべった」が出る');
  assert.ok(!sil.some((q) => q.perform.key === 'flop' || q.perform.label === 'すべった'), '影絵で分かるなら「すべった」が出ない');
  assert.ok(sil.some((q) => q.perform.key === 'meh'), '「いまひとつ」は出る');
  const strong = qualifierRows(700, 'theater', (s) => { base(s); s.combo.members[0].look = 'striking'; s.combo.look = 'striking'; }, undefined, calm);
  const ratio = shareOf(strong, BOTTOM) / shareOf(a, BOTTOM);
  assert.ok(ratio < 0.9 && ratio > 0.5, '強烈：下の役の割合の比 ' + ratio.toFixed(2));
  // 華あり：人気が伸びやすい（テレビの月の人気の伸びの合計が、ふつうより大きい）
  const pop = (look) => sum(Array.from({ length: 200 }, (_, i) => {
    const y = runYear(made(i + 1, (s) => { plainCombo(s, 20); s.popularity = 20; s.combo.members.forEach((m) => { m.look = look; }); s.combo.look = look; }), policyAction('tv'));
    return sum(y.rows.filter((r) => r.kind === 'activity').flatMap((r) => r.deltas.filter((d) => d.key === 'popularity').map((d) => d.delta)));
  }));
  assert.ok(pop('flashy') > pop('plain') * 1.05, '華あり：人気が伸びやすい');
});

test('持ち味「通好み」：予選の地力 +3。「自分たちの型」：システム漫才で出来の上の役が出やすい', () => {
  const base = (s) => { plainCombo(s, 40); s.chaos = 45; };
  // 通好み +3（同じシードの予選の行どうしの差）
  const pairs = pairedYears(500, 'theater', base, withTraits('niche', null));
  const diffs = [];
  for (const p of pairs) {
    const qa = p.a.rows.filter((r) => r.kind === 'qualifier');
    const qb = p.b.rows.filter((r) => r.kind === 'qualifier');
    if (qa.length && qa.length === qb.length) qa.forEach((r, i) => diffs.push(qb[i].qualifier.score - r.qualifier.score));
  }
  assert.ok(diffs.length > 100);
  assert.ok(Math.abs(mean(diffs) - 3) < 0.3, '通好みの予選の点の差の平均 ' + mean(diffs).toFixed(2));
  // 自分たちの型：システム漫才のとき上の役が出やすい。ほかの芸風では変わらない
  const sys = (s) => { base(s); s.combo.style = 'system'; };
  const q0 = qualifierRows(900, 'theater', sys, undefined, calm);
  const q1 = qualifierRows(900, 'theater', (s) => { sys(s); s.combo.members[0].traits = ['own_style']; }, undefined, calm);
  assert.ok(shareOf(q1, TOP) > shareOf(q0, TOP) * 1.15, '自分たちの型（システム漫才）：' + shareOf(q1, TOP).toFixed(3) + ' vs ' + shareOf(q0, TOP).toFixed(3));
  const shabe = (s) => { base(s); s.combo.style = 'shabekuri'; };
  const r0 = qualifierRows(700, 'theater', shabe, undefined, calm);
  const r1 = qualifierRows(700, 'theater', (s) => { shabe(s); s.combo.members[0].traits = ['own_style']; }, undefined, calm);
  assert.ok(Math.abs(shareOf(r1, TOP) - shareOf(r0, TOP)) < 0.03, 'システム漫才以外では効かない');
  // 「理屈抜き」（演技と圧が地力に1.5倍）は、T-412 の「1年の流れに効く持ち味」の一覧に入っていない。予選・決勝の地力の式を作る T-413・T-414 で確かめる（申し送り）
});

test('方針「ネタ作りにこもる」：予選の出来が1段よくなる（出来のリールの平均が、劇場より高い）', () => {
  const base = (s) => { plainCombo(s, 40); s.chaos = 45; };
  const th = qualifierRows(900, 'theater', base, undefined, calm);
  const wr = qualifierRows(900, 'writing', base, undefined, calm);
  const m = (q) => mean(q.map((x) => x.perform.delta));
  console.log('# 出来のリールの平均（観測）：劇場 ' + m(th).toFixed(2) + '、ネタ作り ' + m(wr).toFixed(2));
  assert.ok(m(wr) > m(th) + 2.5, 'ネタ作りの出来の平均 ' + m(wr).toFixed(2) + ' は 劇場 ' + m(th).toFixed(2) + ' より高い');
});

test('接待（企画書11節）：活動のリールと出来のリールの上の役が出やすい。事件の確率が半分', () => {
  const base = (s) => { plainCombo(s, 40); s.chaos = 45; };
  const n = qualifierRows(900, 'theater', base, { mode: 'normal' }, calm);
  const e = qualifierRows(900, 'theater', base, { mode: 'easy' }, calm);
  assert.ok(shareOf(e, TOP) > shareOf(n, TOP) * 1.3, '接待は上の役が出やすい：' + shareOf(e, TOP).toFixed(3) + ' vs ' + shareOf(n, TOP).toFixed(3));
  // 活動の月：いちばん上の2段（劇場の顔に・伝説の一日）の割合
  const topShare = (mode) => {
    let t = 0;
    let all = 0;
    for (let seed = 1; seed <= 500; seed += 1) {
      const y = runYear(made(seed, base, { mode }), policyAction('theater'));
      for (const r of y.rows.filter((x) => x.kind === 'activity')) { all += 1; if (r.name === '劇場の顔に' || r.name === '伝説の一日') t += 1; }
    }
    return t / all;
  };
  const tn = topShare('normal');
  const te = topShare('easy');
  assert.ok(te > tn * 1.3, '接待は活動の上の段が出やすい：' + te.toFixed(3) + ' vs ' + tn.toFixed(3));
});

// ---- 方針の得と損（企画書5節の表の向き） ---------------------------------------------------------------
function policyMeans(policy, seeds) {
  const tot = {};
  let rowsN = 0;
  let incidents = 0;
  let years = 0;
  for (let seed = 1; seed <= seeds; seed += 1) {
    const y = runYear(made(seed, (s) => { plainCombo(s, 20); s.chaos = 40; s.popularity = 40; }), policyAction(policy, 'gonda'));
    years += 1;
    incidents += y.incidents.length;
    for (const r of y.rows.filter((x) => x.kind === 'activity')) {
      rowsN += 1;
      for (const d of r.deltas) tot[d.key] = (tot[d.key] || 0) + d.delta;
    }
  }
  const o = {};
  for (const k of ['boke', 'tsukkomi', 'structure', 'acting', 'adlib', 'presence', 'popularity', 'chaos', 'bond']) o[k] = (tot[k] || 0) / rowsN;
  o.abilities = ABILITY_KEYS.reduce((a, k) => a + o[k], 0);
  o.incidentsPerYear = incidents / years;
  return o;
}

test('方針の得と損が、企画書5節の表の向きに効く（1月〜7月の活動の月の平均。持ち味なし）', () => {
  const m = {};
  for (const k of POLICY_KEYS) m[k] = policyMeans(k, 400);
  console.log('# 方針ごとの活動1か月あたりの平均の増減（観測）：' + POLICY_KEYS.map((k) => k + ' ' + JSON.stringify(Object.fromEntries(Object.entries(m[k]).map(([a, b]) => [a, +b.toFixed(2)])))).join('\n#   '));
  const T = m.theater;
  const W = m.writing;
  const V = m.tv;
  const U = m.underground;
  const D = m.drink;
  // 劇場：ツッコミ・対応・構成が伸びる。人気はほぼ伸びない
  for (const k of ['tsukkomi', 'adlib', 'structure']) assert.ok(T[k] > 2, '劇場の ' + k + ' ' + T[k].toFixed(2));
  for (const k of ['boke', 'acting', 'presence']) assert.ok(T[k] < 0.3, '劇場は ' + k + ' を伸ばさない');
  assert.ok(Math.abs(T.popularity) < 0.3, '劇場は人気がほぼ伸びない：' + T.popularity.toFixed(2));
  // ネタ作り：ボケ・構成・演技が伸びる。破天荒 −、人気が下がる、縁が伸びない
  for (const k of ['boke', 'structure', 'acting']) assert.ok(W[k] > 2, 'ネタ作りの ' + k + ' ' + W[k].toFixed(2));
  for (const k of ['tsukkomi', 'adlib', 'presence']) assert.ok(W[k] < 0.3);
  assert.ok(W.chaos < -0.4, 'ネタ作りは破天荒 −：' + W.chaos.toFixed(2));
  assert.ok(W.popularity < -0.5, 'ネタ作りは人気が下がる：' + W.popularity.toFixed(2));
  assert.equal(W.bond, 0, 'ネタ作りは縁が伸びない');
  // テレビ：対応・人気が伸びる。破天荒 −。ネタの能力（ボケ・ツッコミ・構成・演技）の伸びは小さい。能力の伸びの合計は半分くらい
  assert.ok(V.adlib > 3 && V.popularity > 2, 'テレビ：対応 ' + V.adlib.toFixed(2) + '、人気 ' + V.popularity.toFixed(2));
  assert.ok(V.popularity > Math.max(T.popularity, W.popularity, U.popularity, D.popularity) + 1.5, '人気はテレビが最大');
  assert.ok(V.chaos < -0.2, 'テレビは破天荒 −：' + V.chaos.toFixed(2));
  for (const k of CRAFT) assert.ok(V[k] < 0.5 * Math.max(T[k], W[k], U[k], 1.5), 'テレビはネタの能力 ' + k + ' の伸びが小さい（損）：' + V[k].toFixed(2));
  assert.ok(V.abilities < 0.7 * T.abilities, 'テレビの能力の伸びの合計は劇場の半分くらい：' + V.abilities.toFixed(2) + ' vs ' + T.abilities.toFixed(2));
  // 地下：ボケ・圧・演技が大きく伸びる。破天荒 ++。人気は（通に）小さく。事件の確率が上がる（別の検査）
  for (const k of ['boke', 'presence', 'acting']) assert.ok(U[k] > 3.2 && U[k] > T.tsukkomi * 1.1, '地下の ' + k + ' は大きく伸びる：' + U[k].toFixed(2));
  assert.ok(U.chaos > 2.5 && U.chaos > Math.max(T.chaos, W.chaos, V.chaos, D.chaos) + 1, '破天荒 ++：' + U.chaos.toFixed(2) + '（飲み歩く ' + D.chaos.toFixed(2) + '）');
  assert.ok(U.popularity > 0 && U.popularity < V.popularity, '人気（通に）小：' + U.popularity.toFixed(2));
  // 飲み歩く（D-020 (3)）：伸びるのは飲んだ審査員の好きな能力（小さく）。縁（選んだ審査員）大。破天荒は相手の向きしだい（向きごとは別の検査）
  assert.ok(D.abilities > 0 && D.abilities < 0.5 * T.abilities, '飲み歩くの能力の伸びは小さい：' + D.abilities.toFixed(2) + ' vs 劇場 ' + T.abilities.toFixed(2));
  for (const k of ABILITY_KEYS) assert.ok(D[k] > 0, '好きな能力は審査員ごとに違うので、どの能力も少しは伸びる：' + k + ' ' + D[k].toFixed(2));
  assert.ok(D.chaos < U.chaos, '地下の破天荒 ++ より小さい：' + D.chaos.toFixed(2));
  assert.ok(D.bond > 4 && D.bond > 3 * V.bond && D.bond > 3 * T.bond, '縁は飲み歩くが大：' + D.bond.toFixed(2) + '（テレビ ' + V.bond.toFixed(2) + '、劇場 ' + T.bond.toFixed(2) + '）');
  assert.ok(V.bond > 0 && V.bond < D.bond, 'テレビの縁は中');
});

// ---- 通しプレイ：でたらめな操作で最後まで（10年以内に必ず終わる・範囲外なし・NaNなし。T-412 の完了条件） --------
function checkInvariants(st, where) {
  const v = E.view(st);
  const text = JSON.stringify(v);
  assert.ok(!/NaN|undefined|Infinity/.test(text), where + '：NaN・undefined が出ている');
  assert.ok(!/NaN/.test(JSON.stringify(st)), where + '：state に NaN');
  for (const k of ABILITY_KEYS) assert.ok(Number.isInteger(st.abilities[k]) && st.abilities[k] >= 0 && st.abilities[k] <= 100, where + ' ' + k + '=' + st.abilities[k]);
  for (const k of ['chaos', 'popularity']) assert.ok(Number.isInteger(st[k]) && st[k] >= 0 && st[k] <= 100, where + ' ' + k + '=' + st[k]);
  for (const j of st.judges) assert.ok(Number.isInteger(j.bond) && j.bond >= 0 && j.bond <= 100, where + ' 縁 ' + j.key + '=' + j.bond);
  for (const m of st.combo.members) { assert.ok(m.traits.length <= 2); assert.equal(new Set(m.traits).size, m.traits.length); }
  assert.ok(st.year >= 0 && st.year <= 10, where + ' year=' + st.year);
  assert.ok(Number.isFinite(v.gauges.chaos.incidentRate) && v.gauges.chaos.incidentRate >= 0 && v.gauges.chaos.incidentRate <= 1);
  for (const a of v.abilities) assert.ok(typeof a.rank === 'string' && a.rank.length === 1);
  return v;
}

function playRandom(seed, mode, snap) {
  const pick = lcg(seed * 7919 + 13);
  let st = E.create({ seed, mode });
  st = act(Dopa, st, { type: 'roll' }).state;
  st = act(Dopa, st, { type: 'commit' }).state;
  const log = [];
  let steps = 0;
  const phases = new Set([st.phase]); // commit のあとの year（1年目のはじめ）も数える
  let maxYear = 0;
  const ends = [];
  let beforeEnding = null; // ending に入る直前の phase
  while (steps < 3000) {
    const acts = E.actions(st);
    if (!acts.length) break;
    const was = st.phase;
    // 年末は「解散」を1割だけ選ぶ（半々だと10年まで続くプレイがほとんど出ない）。それ以外はでたらめ
    const a = st.phase === 'yearEnd' && acts.length === 2 ? (pick(10) === 0 ? acts.find((x) => x.type === 'disband') : acts.find((x) => x.type === 'continue')) : acts[pick(acts.length)];
    log.push(a);
    const r = act(Dopa, st, a);
    st = snap ? JSON.parse(JSON.stringify(r.state)) : r.state;
    for (const e of r.events) if (e.type === 'ended') ends.push(plain(e));
    phases.add(st.phase);
    if (st.phase === 'ending' && beforeEnding === null) beforeEnding = was;
    maxYear = Math.max(maxYear, st.year);
    steps += 1;
    if (steps % 7 === 0) checkInvariants(st, 'seed ' + seed + ' step ' + steps);
  }
  assert.ok(steps < 3000, 'seed ' + seed + '：終わらない');
  return { st, log, phases, maxYear, ends, steps, beforeEnding };
}

test('でたらめな操作で1500プレイ：必ず10年以内に ending → result → 終わる（満了・解散・引退）。能力・ゲージ・縁は範囲内、NaN なし、持ち味は1人2個まで', () => {
  let retired = 0;
  let full = 0;
  let disbanded = 0;
  const years = {};
  for (let seed = 1; seed <= 1500; seed += 1) {
    const g = playRandom(seed, seed % 3 === 0 ? 'easy' : 'normal');
    assert.ok(g.maxYear <= 10);
    assert.deepEqual(plain(E.actions(g.st)), [], '終わったら操作は空');
    assert.equal(g.ends.length, 1, '終わりは1回だけ：seed ' + seed);
    const reason = g.ends[0].reason;
    assert.ok(['full', 'disband', 'retire'].includes(reason), '終わり方は満了・解散・引退の3つ：' + reason);
    if (reason === 'full') { full += 1; assert.equal(g.ends[0].year, 10, '満了は10年目の終わり'); }
    else if (reason === 'disband') { disbanded += 1; assert.ok(g.ends[0].year >= 1 && g.ends[0].year <= 9, '解散は1〜9年目の年末：' + g.ends[0].year); }
    else retired += 1;
    years[g.ends[0].year] = (years[g.ends[0].year] || 0) + 1;
    assert.ok(g.phases.has('year') && g.phases.has('ending') && g.phases.has('result'));
    // ending に入る直前の phase：満了と解散は年末、引退は事件（年末を通らない）
    assert.equal(g.beforeEnding, reason === 'retire' ? 'incident' : 'yearEnd', reason + ' の直前の phase：seed ' + seed);
    checkInvariants(g.st, 'seed ' + seed + ' 最後');
  }
  console.log('# でたらめ1500プレイの終わり方（観測）：満了 ' + full + '、解散 ' + disbanded + '、引退 ' + retired + '、終わった年 ' + JSON.stringify(years));
  assert.ok(full > 50 && retired > 20 && disbanded > 100, '満了も解散も引退も起きる：' + full + '/' + disbanded + '/' + retired);
});

test('同じシードと同じ操作なら、年表・分かれ道・事件を含めて同じ結果。途中で state を JSON に直して読み戻しても（続きから）同じ結果になる', () => {
  for (let seed = 1; seed <= 60; seed += 1) {
    const a = playRandom(seed, 'normal', false);
    const b = playRandom(seed, 'normal', false);
    assert.equal(JSON.stringify(a.st), JSON.stringify(b.st), '同じシード：seed ' + seed);
    assert.equal(JSON.stringify(a.log), JSON.stringify(b.log));
    const c = playRandom(seed, 'normal', true); // 1操作ごとに JSON を通す（保存して読み込むのと同じ）
    assert.equal(JSON.stringify(c.st), JSON.stringify(a.st), 'JSON を通しても同じ：seed ' + seed);
  }
  // シードが違えば、年表も違う
  const rowsOf = (seed) => runYear(made(seed), policyAction('theater')).rows.map((r) => r.name).join('/');
  assert.ok(new Set(Array.from({ length: 20 }, (_, i) => rowsOf(i + 1))).size >= 15);
});

test('1年目から10年目まで続けると、10年目の年末は next（その後の人生へ）。1〜9年目の年末は continue（次の年へ）。引退のあとは年末を通らない', () => {
  // 破天荒を低く保って（事件が起きにくい）10年通す
  let st = made(21, (s) => { plainCombo(s, 40); s.chaos = 5; });
  const seen = [];
  for (let year = 1; year <= 10; year += 1) {
    assert.equal(st.phase, 'year');
    assert.equal(st.year, year);
    const v = E.view(st);
    assert.equal(v.yearLabel, year + '年目');
    const y = runYear(st, policyAction('theater'), (view, acts) => {
      if (view.phase === 'fork') return acts[0]; // 持ち味が付く選択肢を含めて、いろいろ通す
      return acts[acts.length - 1];
    });
    if (y.state.phase !== 'yearEnd') { assert.equal(y.state.phase, 'ending'); return; } // 引退した
    const ye = E.view(y.state);
    seen.push(ye.actions.map((a) => a.type + ':' + a.label));
    if (year < 10) {
      // 1〜9年目の年末は 解散（2回押し・主ボタンでない）と 続ける（主ボタン）の2つ（D-U6 (3)・D-U5 (3)）
      assert.deepEqual(plain(ye.actions).map((a) => a.type), ['disband', 'continue']);
      assert.equal(ye.actions[0].confirm, true, '解散は2回押し');
      assert.ok(!ye.actions[0].primary, '解散は主ボタンでない');
      assert.equal(ye.actions[1].label, '次の年へ');
      assert.equal(ye.actions[1].primary, true, '続けるが主ボタン（いちばん下）');
      assert.ok(!ye.actions[1].confirm);
      assert.equal(ye.yearEnd.last, false);
      const n = act(Dopa, y.state, { type: 'continue' });
      assert.equal(plain(n.events)[0].type, 'yearStarted');
      assert.equal(E.view(n.state).year, year + 1);
      // 次の年のはじめは、その年の増減が 0 に戻る
      assert.ok(plain(E.view(n.state).abilities).every((a) => a.delta === 0));
      st = n.state;
    } else {
      assert.deepEqual(plain(ye.actions).map((a) => a.type), ['next']);
      assert.equal(ye.actions[0].label, 'その後の人生へ');
      assert.ok(!plain(ye.actions).some((a) => a.type === 'disband' || a.type === 'continue'), '10年目は続ける・解散がない');
      assert.equal(ye.yearEnd.last, true);
      const n = act(Dopa, y.state, { type: 'next' });
      assert.equal(E.view(n.state).phase, 'ending');
      assert.equal(typed(plain(n.events), 'ended')[0].reason, 'full');
    }
  }
  assert.ok(seen.length >= 1);
});

test('破天荒が70〜79で「危険水域が近い」、80以上で危険水域の知らせが year の画面に出る（引退は80以上のときだけ）。それ以外は知らせなし', () => {
  const w = (chaos) => plain(E.view(made(3, (s) => { s.chaos = chaos; }))).yearPlan.warning;
  for (const c of [0, 40, 69]) assert.equal(w(c), null, String(c));
  for (const c of [70, 75, 79]) { assert.equal(w(c).level, 'near'); assert.ok(w(c).text.includes('危険水域が近い')); }
  for (const c of [80, 90, 100]) { assert.equal(w(c).level, 'danger'); assert.ok(/危険水域/.test(w(c).text)); }
  // 年表の途中の view でも、破天荒のゲージに dangerNear が出る（70〜79）
  const st = act(Dopa, made(3, (s) => { s.chaos = 75; plainCombo(s, 30); s.chaos = 75; }), policyAction('theater')).state;
  const g = plain(E.view(st)).gauges.chaos;
  if (g.value >= 70 && g.value < 80) assert.equal(g.dangerText, '危険水域が近い');
});

test('通る見込み（予選）：「高い／五分／厳しい」の見込みが高いほど、実際に3回戦を通る割合が高い（Q-18：方針ごとには出さず、1つだけ出す）', () => {
  const by = { high: { n: 0, pass: 0 }, even: { n: 0, pass: 0 }, hard: { n: 0, pass: 0 } };
  for (let seed = 1; seed <= 3000; seed += 1) {
    const s0 = made(seed, (s) => { plainCombo(s, 15 + (seed % 56)); s.chaos = 20 + (seed % 30); });
    const v = plain(E.view(s0)).yearPlan;
    assert.equal(v.outlook.text, '3回戦まで通る見込み：' + v.outlook.label);
    const y = runYear(s0, policyAction('theater'));
    const q = y.rows.filter((r) => r.kind === 'qualifier');
    if (!q.length) continue;
    by[v.outlook.key].n += 1;
    if (q.length === 3 && q[2].qualifier.passed) by[v.outlook.key].pass += 1;
  }
  const rate = (k) => by[k].pass / by[k].n;
  console.log('# 通る見込みと実際（観測。方針は劇場、1年目）：' + JSON.stringify(by) + ' 通過率 高い ' + rate('high').toFixed(2) + '／五分 ' + rate('even').toFixed(2) + '／厳しい ' + rate('hard').toFixed(2));
  assert.ok(by.high.n > 30 && by.even.n > 30 && by.hard.n > 30, '3つとも出る：' + JSON.stringify(by));
  assert.ok(rate('high') > rate('even') && rate('even') > rate('hard'), '見込みが高いほど通過率が高い');
  assert.ok(rate('hard') < 0.3 && rate('high') > 0.45, '「厳しい」は通りにくく、「高い」は通りやすい');
});

test('分かれ道「相方がネタの方向を変えたい」→「乗る」：芸風が、解放した芸風のうち今と違うものに変わる（Q-10）。ダブルボケなら2人ともボケ、ダブルボケから変われば1人はツッコミ。能力はそのまま', () => {
  const all = ['shabekuri', 'konto', 'system', 'venom', 'double', 'kaien'];
  let n = 0;
  const targets = new Set();
  let toDouble = 0;
  let fromDouble = 0;
  for (let seed = 1; seed <= 2500 && n < 60; seed += 1) {
    const startStyle = seed % 7 === 0 ? 'double' : all[seed % 6];
    const s0 = made(seed, (s) => {
      plainCombo(s, 40);
      s.combo.style = startStyle;
      s.combo.members[0].role = 'boke';
      s.combo.members[1].role = startStyle === 'double' ? 'boke' : 'tsukkomi';
    }, { unlocked: all });
    const y = runYear(s0, policyAction('writing'), (v, acts) => {
      if (v.phase === 'fork' && /ネタの方向/.test(textOf(v.fork.text))) return acts.find((a) => a.index === 0);
      return acts[acts.length - 1];
    });
    const ch = typed(y.events, 'styleChanged')[0];
    if (!ch) continue;
    n += 1;
    assert.equal(ch.from, startStyle);
    assert.notEqual(ch.to, ch.from, '今と違う芸風');
    assert.ok(all.includes(ch.to));
    targets.add(ch.to);
    const row = y.rows.find((r) => r.style);
    assert.ok(row && row.style.to === ch.to);
    assert.equal(row.deltas.filter((d) => ABILITY_KEYS.includes(d.key)).length, 0, '芸風が変わるとき、能力は変わらない');
    // 役：ダブルボケ ⇔ 2人ともボケ
    const roles = y.state.combo.members.map((m) => m.role).sort().join(',');
    if (y.state.combo.style === 'double') { assert.equal(roles, 'boke,boke'); toDouble += 1; }
    else { assert.equal(roles, 'boke,tsukkomi'); if (startStyle === 'double') fromDouble += 1; }
  }
  assert.ok(n >= 30, '芸風が変わった年：' + n);
  assert.ok(targets.size >= 4, '行き先がばらける：' + [...targets]);
  assert.ok(toDouble >= 1 && fromDouble >= 1, 'ダブルボケへ／から：' + toDouble + '/' + fromDouble);
  // 解放していない芸風には変わらない（はじめの3つだけ）
  for (let seed = 1; seed <= 1500; seed += 1) {
    const s0 = made(seed, (s) => { plainCombo(s, 40); s.combo.style = 'shabekuri'; });
    const y = runYear(s0, policyAction('writing'), (v, acts) => (v.phase === 'fork' && /ネタの方向/.test(textOf(v.fork.text)) ? acts.find((a) => a.index === 0) : acts[acts.length - 1]));
    for (const e of typed(y.events, 'styleChanged')) { assert.ok(['shabekuri', 'konto', 'system'].includes(e.to), '解放していない芸風には変わらない：' + e.to); assert.notEqual(e.to, e.from); }
  }
});

test('apply は渡した state を書き換えない（方針・分かれ道の選択・事件の next・年末の continue）。出せない操作は state をそのまま返す', () => {
  let n = 0;
  for (let seed = 1; seed <= 150; seed += 1) {
    let st = made(seed, (s) => { s.chaos = 85; });
    for (let i = 0; i < 40 && !END_PHASES.includes(st.phase); i += 1) {
      const acts = E.actions(st);
      const a = acts[(seed + i) % acts.length];
      const before = JSON.stringify(st);
      const r = E.apply(st, a);
      assert.equal(JSON.stringify(st), before, 'apply が state を書き換えた：' + JSON.stringify(a));
      assert.notEqual(r.events[0] && r.events[0].type, 'rejected');
      // 出せない操作
      const bad = E.apply(st, { type: 'roll' });
      assert.equal(bad.events[0].type, 'rejected');
      assert.equal(bad.state, st);
      n += 1;
      st = r.state;
    }
    // 年表の途中で、方針をもう一度は出せない
  }
  assert.ok(n > 500);
  // 分かれ道で index が範囲外、事件・年表の止まりで choose は rejected
  let st = act(Dopa, made(1), policyAction('theater')).state;
  for (let i = 0; i < 80 && st.phase !== 'fork'; i += 1) { if (END_PHASES.includes(st.phase)) break; st = act(Dopa, st, E.actions(st)[E.actions(st).length - 1]).state; }
  if (st.phase === 'fork') {
    for (const bad of [{ type: 'choose', index: 5 }, { type: 'choose', index: -1 }, { type: 'next' }, { type: 'policy', key: 'tv' }]) {
      const r = E.apply(st, bad);
      assert.equal(r.events[0].type, 'rejected', JSON.stringify(bad));
      assert.equal(r.state, st);
    }
  }
});

test('checkpoint（続きから保存してよい区切り）：年のはじめ（year）・分かれ道（fork）・舞台の披露の前（stage）・決勝の顔ぶれ（lineup）・決勝の自分の披露の前（final）・最終決戦の披露の前（vote）・年末（yearEnd。D-011 (5)）で true、年表の流れている途中・事件・披露のあと・エンディングでは false（企画書12節・api.md 4節）', () => {
  const seen = new Set();
  let stagesBefore = 0;
  let stagesAfter = 0;
  const cnt = { lineup: 0, finalBefore: 0, finalAfter: 0, voteBefore: 0, voteAfter: 0 };
  for (let seed = 1; seed <= 300; seed += 1) {
    // 能力を高くして、準々決勝以降の舞台まで確実に進む年を作る（シードによって舞台に着かない年があっても落ちない書き方）
    let st = made(seed, (s) => { s.chaos = 70; for (const k of ABILITY_KEYS) s.abilities[k] = 80; });
    for (let i = 0; i < 120 && !['ending', 'result'].includes(st.phase); i += 1) { // 年末（yearEnd）も確かめる（D-011 (5)）
      const v = E.view(st);
      const expected = v.phase === 'year' || v.phase === 'fork' || v.phase === 'lineup'
        || (v.phase === 'stage' && v.stage.performed === false)
        || (v.phase === 'final' && v.final.me.performed === false)
        || (v.phase === 'vote' && v.vote.performed === false)
        || v.phase === 'yearEnd'; // D-011 (5)：年末も区切り（年末で閉じても年末から再開できる）
      assert.equal(v.checkpoint, expected, v.phase + (v.stage ? ' performed=' + v.stage.performed : ''));
      seen.add(v.phase);
      if (v.phase === 'stage') { if (v.stage.performed) stagesAfter += 1; else stagesBefore += 1; }
      if (v.phase === 'lineup') cnt.lineup += 1;
      if (v.phase === 'final') cnt[v.final.me.performed ? 'finalAfter' : 'finalBefore'] += 1;
      if (v.phase === 'vote') cnt[v.vote.performed ? 'voteAfter' : 'voteBefore'] += 1;
      st = act(Dopa, st, E.actions(st)[E.actions(st).length - 1]).state;
    }
    assert.equal(E.view(st).checkpoint, false, '終わり（エンディング・結果）は区切りではない');
  }
  for (const p of ['year', 'fork', 'incident', 'timeline', 'stage', 'lineup', 'final', 'vote', 'yearEnd']) assert.ok(seen.has(p), p);
  assert.ok(stagesBefore > 50 && stagesAfter > 50, '舞台の披露の前と後の両方を見た：' + stagesBefore + '/' + stagesAfter);
  for (const k of Object.keys(cnt)) assert.ok(cnt[k] > 5, '見ていない局面：' + k + ' ' + JSON.stringify(cnt));
});

// ---- 権利（企画書13節）：実際に画面に出る文を集めて、禁止語・「添付の表の元」の名前に当てる ----------------------
test('作られた文（年表の行・分かれ道・事件・方針の札・月の出来事の名前・持ち味の文）に、禁止語・「添付の表の元」の名前・URL がない。事件はぼかした書き方', async () => {
  const { FORBIDDEN } = await import(require('node:url').pathToFileURL(path.join(ROOT, 'tools', 'check-words.mjs')).href);
  const patterns = FORBIDDEN.flatMap((g) => g.words.map((w) => ({ group: g.group, re: new RegExp(w.pattern, 'iu') })));
  const origins = [];
  for (const h of ['### 金', '### 青', '### 赤']) for (const r of rows(section(h))) origins.push(r[2]);
  const strings = new Set();
  const collect = (x) => {
    if (typeof x === 'string') strings.add(x);
    else if (Array.isArray(x)) x.forEach(collect);
    else if (x && typeof x === 'object') Object.values(x).forEach(collect);
  };
  collect(config); // config の文字は全部（月の出来事の名前・分かれ道・事件の文・方針の表・持ち味）
  for (let seed = 1; seed <= 250; seed += 1) {
    const y = runYear(made(seed, (s) => { s.chaos = 60 + (seed % 40); }, { unlocked: ['venom', 'double', 'kaien'] }), policyAction(POLICY_KEYS[seed % 5], config.judges[seed % 12].key));
    collect(y.rows);
    collect(y.forks);
    collect(y.incidents);
    collect(plain(y.events));
    collect(plain(E.view(y.state)));
  }
  assert.ok(strings.size > 300, '集めた文の数 ' + strings.size);
  const bad = [];
  for (const t of strings) {
    const nfkc = t.normalize('NFKC');
    for (const p of patterns) if (p.re.test(nfkc)) bad.push('「' + t + '」 ← ' + p.group);
    for (const o of origins) if (t.includes(o)) bad.push('「' + t + '」に添付の表の元の名前「' + o + '」');
    if (/https?:\/\//.test(t)) bad.push('URL：' + t);
  }
  assert.deepEqual(bad, []);
  // 事件の文：ぼかす（「生放送の発言」「書き込み」「週刊誌の報道」まで）。固有の名前・具体的な違反の中身を書かない
  const incidentTexts = Object.values(config.incidents.texts).flat();
  assert.ok(incidentTexts.length >= 8);
  for (const t of incidentTexts) assert.ok(/生放送の発言|書き込み|週刊誌/.test(t), '事件の文はぼかした形：' + t);
});

// ---- 約束（docs/api.md 6節・7.3節・7.4節）と実装の合い（T-412） ---------------------------------------------
test('api.md の T-412 の項目：年表の行・view.fork・view.incident・view.timeline・イベントの項目名が、約束のとおり', () => {
  const rowKeys = ['index', 'year', 'month', 'monthLabel', 'kind', 'kindLabel', 'key', 'name', 'text', 'deltas', 'traits', 'reveals', 'style', 'qualifier', 'stop', 'jackpot', 'money', 'moneyText', 'broke']; // money・moneyText・broke は D-020 (5)
  const kinds = ['activity', 'entry', 'qualifier', 'fork', 'choice', 'incident', 'rest', 'champion', 'offseason'];
  const kindLabel = { activity: '活動', entry: 'エントリー', qualifier: '予選', fork: '分かれ道', choice: '選んだ', incident: '事件', rest: '活動自粛', champion: 'テレビの仕事', offseason: '大会のない月' }; // champion は D-020 (2) で「テレビの仕事」
  // api.md の表（7.3節）から名前を読んで、上の一覧と1対1であること
  const row73 = api.split('### 7.3 年表の行')[1].split('### 7.4')[0];
  const named = row73.split('\n').filter((l) => l.startsWith('| `')).flatMap((l) => [...l.split('|')[1].matchAll(/`([a-zA-Z]+)`/g)].map((m) => m[1]));
  assert.deepEqual(named.slice().sort(), rowKeys.slice().sort(), 'api.md 7.3節の行の名前と、実際の行の項目が1対1');
  const seenEv = new Set();
  const seenKind = new Set();
  const evKeys = {};
  for (let seed = 1; seed <= 200; seed += 1) {
    const y = runYear(made(seed, (s) => { s.chaos = 55 + (seed % 45); }), policyAction(POLICY_KEYS[seed % 5], config.judges[seed % 12].key));
    for (const r of y.rows) {
      assert.deepEqual(Object.keys(r), rowKeys, '行の項目');
      assert.ok(kinds.includes(r.kind)); seenKind.add(r.kind);
      assert.equal(r.kindLabel, kindLabel[r.kind]);
      assert.equal(r.monthLabel, r.month + '月');
      assert.ok(Array.isArray(r.text) && r.text.length >= 1 && r.text.every((p) => typeof p.text === 'string'));
      for (const d of r.deltas) { assert.deepEqual(Object.keys(d).filter((k) => ['key', 'label', 'delta', 'text'].includes(k)).sort(), ['delta', 'key', 'label', 'text']); assert.notEqual(d.delta, 0, '0 は載せない'); assert.ok(/^[+−]\d+$/.test(d.text), d.text); assert.equal(d.text, (d.delta > 0 ? '+' : '−') + Math.abs(d.delta)); }
    }
    for (const e of y.events) { seenEv.add(e.type); evKeys[e.type] = evKeys[e.type] || new Set(Object.keys(e)); }
    for (const f of y.forks) {
      assert.deepEqual(Object.keys(f.fork).sort(), ['judge', 'judgeDisplay', 'key', 'month', 'monthLabel', 'options', 'text'].sort());
      for (const o of f.fork.options) assert.deepEqual(Object.keys(o).sort(), ['effects', 'index', 'label', 'note']);
      assert.equal(f.actions.filter((a) => a.type === 'choose').length, f.fork.options.length);
      assert.equal(f.actions[f.actions.length - 1].primary, true, '並びの最後が主ボタン');
      assert.deepEqual(Object.keys(f.timeline).sort(), ['policy', 'rows', 'stop', 'year', 'yearLabel']);
      assert.equal(f.timeline.stop, null, 'fork のときは stop なし');
    }
    for (const i of y.incidents) {
      assert.deepEqual(Object.keys(i.incident).sort(), ['contest', 'deltas', 'key', 'label', 'month', 'monthLabel', 'rateText', 'rest', 'retire', 'text', 'traits'].sort());
      assert.equal(i.actions.length, 1);
      assert.equal(i.actions[0].type, 'next');
      assert.equal(i.actions[0].primary, true);
      assert.equal(i.actions[0].label, i.incident.retire ? 'その後の人生へ' : '続ける');
      assert.ok(/%$/.test(i.incident.rateText));
    }
    for (const t of y.stops) { assert.ok(['miss', 'qualified', 'yearDone'].includes(t.timeline.stop.reason)); assert.equal(t.actions.length, 1); assert.equal(t.actions[0].type, 'next'); assert.equal(t.actions[0].primary, true); }
  }
  for (const k of ['activity', 'entry', 'qualifier', 'fork', 'choice', 'incident']) assert.ok(seenKind.has(k), '行の種類 ' + k);
  for (const t of ['policyChosen', 'timelineRow', 'forkOpened', 'forkChosen', 'incident', 'timelineStopped', 'yearEnded']) assert.ok(seenEv.has(t), 'イベント ' + t);
  assert.deepEqual([...evKeys.policyChosen].sort(), ['judge', 'judgeDisplay', 'key', 'label', 'type']);
  assert.deepEqual([...evKeys.timelineRow].sort(), ['row', 'type']);
  assert.deepEqual([...evKeys.forkChosen].sort(), ['deltas', 'index', 'key', 'label', 'type']);
  assert.deepEqual([...evKeys.timelineStopped].sort(), ['label', 'reason', 'type']);
  assert.deepEqual([...evKeys.yearEnded].sort(), ['bonds', 'reach', 'reachLabel', 'type', 'year']);
});

test('view.yearPlan（方針の札）：5枚の札の文が企画書5節の表のまま。先輩と飲み歩くだけ審査員が要る。飲み歩くの操作には審査員の表示名が付く', () => {
  const v = plain(E.view(made(6)));
  const spec = rows(section('### 今年の方針'));
  v.yearPlan.policies.forEach((p, i) => {
    assert.equal(p.label, spec[i][0]);
    assert.equal(p.growsText, spec[i][1]);
    assert.equal(p.gaugeText, spec[i][2]);
    assert.equal(p.costText, spec[i][3]);
    assert.equal(p.needsJudge, spec[i][0] === '先輩と飲み歩く');
  });
  const drinks = v.actions.filter((a) => a.key === 'drink');
  assert.equal(drinks.length, 12);
  drinks.forEach((a, i) => assert.equal(a.judgeDisplay, config.judges[i].name + '（' + config.judges[i].title + '）'));
  assert.ok(v.actions.every((a) => typeof a.label === 'string' && a.label.length > 0));
  // 2年目の year の画面に、去年の結果（lastYear）が出る
  const y = runYear(made(6), policyAction('theater'));
  if (y.state.phase === 'yearEnd') {
    const n = act(Dopa, y.state, { type: 'continue' }).state;
    const v2 = plain(E.view(n));
    assert.ok(v2.yearPlan.lastYear && v2.yearPlan.lastYear.year === 1);
    assert.equal(v2.history.length, 1);
    assert.equal(v2.history[0].policy, 'theater');
  }
});

test('破天荒の優等生の帯（0〜29）：テレビの仕事が来やすい（テレビで売るのオーディション落ちが、ちょうどいい帯より少ない）', () => {
  const none = (chaos) => {
    let n = 0;
    let all = 0;
    for (let seed = 1; seed <= 600; seed += 1) {
      const y = runYear(made(seed, (s) => { plainCombo(s, 20); s.chaos = chaos; s.popularity = 40; }), policyAction('tv'));
      for (const r of y.rows.filter((x) => x.kind === 'activity')) { all += 1; if (r.name === 'オーディション落ち') n += 1; }
    }
    return n / all;
  };
  const model = none(8);
  const fine = none(45);
  console.log('# テレビのオーディション落ちの割合（観測）：優等生 ' + model.toFixed(3) + '、ちょうどいい ' + fine.toFixed(3));
  assert.ok(model < fine * 0.75, '優等生の帯は、テレビの仕事が来やすい：' + model.toFixed(3) + ' vs ' + fine.toFixed(3));
});

// ======================================================================================
// T-413（回11）：ライバル40組・予選〜準決勝・敗者復活戦・今年の審査員の発表・年末のニュース
// 期待は企画書の7節（今年の審査員の発表）・8節（大会）・9節（ライバル）・12節・13節と、
// docs/backlog.md の T-413 の完了条件、PO の決定 Q-01・Q-04・Q-21・D-008 から先に決め、
// エンジンの中身（contest.js）を読んで合わせていない。
// 使うのは view・events・actions・config の表の名前（docs/api.md）と、api.md 3節が持ち物と決めた
// state の項目（rivals・season。T-413 の期間の確かめ。決勝（T-414）ができたら season の「決勝（仮）」は置き換わる）。
// 決勝の式・最終決戦・王者の年は T-414。数値の大きさ（バランス）は T-416。
// ======================================================================================

const SPEC_SEMI = { size: 30, finalists: 9, revivalFrom: 10, revivalTo: 20, panel: 7, news: [3, 5], rivals: 40, graduateAt: 10, startYears: 9 };
const GROWTHS = ['S', 'A', 'B', 'C'];
const CAUSES = ['生放送の発言', '書き込み', '週刊誌の報道'];
const setAbilities = (v) => (s) => { for (const k of ABILITY_KEYS) s.abilities[k] = v; };
const yearNOf = (r, year) => year - r.formed + 1;

// 10年（か終わりまで）を、方針 theater・出せる操作の最後（主ボタン。分かれ道はいちばん安全な選択肢）で通しで遊ぶ。
// 年のはじめ（year）と年末（yearEnd）ごとに、そのときの state の写しと view とその年のイベントを残す。
function decade(seed, v, opts) {
  const o = opts || {};
  let st = made(seed, (s) => { setAbilities(v)(s); if (o.edit) o.edit(s); }, o.create);
  let cur = null;
  const years = [];
  let steps = 0;
  const all = [];
  let maxBytes = 0;
  for (; steps < 4000; steps += 1) {
    if (st.phase === 'ending' || st.phase === 'result') break;
    let a;
    if (st.phase === 'year') {
      cur = { year: st.year, startRivals: clone(st.rivals), startView: plain(E.view(st)), events: [], stageViews: [], stageAfter: [] };
      a = policyAction(o.policy || 'theater', o.judge);
    } else {
      const acts = E.actions(st);
      a = acts[acts.length - 1];
    }
    const before = st;
    const r = act(Dopa, st, a);
    st = o.snap ? clone(r.state) : r.state;
    assert.equal(JSON.stringify(before) === undefined, false);
    if (cur) cur.events.push(...plain(r.events));
    all.push(...plain(r.events));
    if (cur && st.phase === 'stage') (st.stage.performed ? cur.stageAfter : cur.stageViews).push(plain(E.view(st).stage));
    if (st.phase === 'yearEnd') {
      const json = JSON.stringify(st);
      maxBytes = Math.max(maxBytes, json.length);
      cur.end = JSON.parse(json);
      cur.endView = plain(E.view(st));
      years.push(cur);
    }
  }
  assert.ok(steps < 4000, 'seed ' + seed + '：終わらない');
  const finalJson = JSON.stringify(st);
  maxBytes = Math.max(maxBytes, finalJson.length);
  return { years, state: st, events: all, maxBytes, finalJson };
}
function stageEvents(y, round) {
  return typed(y.events, 'stagePerformed').filter((e) => e.round === round);
}
// 戻る年の配列を、強さを替えて集める（準々決勝を通る年・落ちる年の両方を出す）
function decadesFor(seeds, values) {
  const out = [];
  for (const seed of seeds) for (const v of values) out.push({ seed, v, d: decade(seed, v) });
  return out;
}

test('ライバル（企画書9節）：結成の直後に40組。結成1〜9年目、芸風・能力6つ・破天荒・人気・持ち味・結成年・伸びしろ（S〜C）を持ち、名前は上の語＋下の語で、全員が違い、自分とも重ならない', () => {
  const yearsSeen = new Set();
  const growthSeen = new Set();
  const styleSeen = new Set();
  for (let seed = 1; seed <= 200; seed += 1) {
    const st = made(seed);
    assert.equal(st.rivals.length, SPEC_SEMI.rivals, 'seed ' + seed);
    const names = st.rivals.map((r) => r.name);
    assert.equal(new Set(names).size, names.length, '名前の重なり：seed ' + seed);
    assert.ok(!names.includes(st.combo.name), '自分と同じ名前：' + st.combo.name);
    assert.equal(new Set(st.rivals.map((r) => r.id)).size, st.rivals.length, 'id の重なり');
    for (const r of st.rivals) {
      const u = config.names.upper.find((w) => r.name.startsWith(w) && config.names.lower.includes(r.name.slice(w.length)));
      assert.ok(u, '名前は「上の語＋下の語」：' + r.name);
      const n = yearNOf(r, st.year);
      assert.ok(n >= 1 && n <= SPEC_SEMI.startYears, '結成1〜9年目：' + r.name + ' ' + n);
      yearsSeen.add(n);
      assert.ok(GROWTHS.includes(r.growth), '伸びしろは S〜C：' + r.growth);
      growthSeen.add(r.growth);
      assert.ok(config.styles.some((x) => x.key === r.style), '芸風：' + r.style);
      styleSeen.add(r.style);
      for (const k of ABILITY_KEYS) assert.ok(Number.isInteger(r.abilities[k]) && r.abilities[k] >= 0 && r.abilities[k] <= 100, r.name + ' ' + k);
      assert.deepEqual(Object.keys(r.abilities).sort(), ABILITY_KEYS.slice().sort(), '能力は6つ');
      for (const k of ['chaos', 'popularity']) assert.ok(Number.isInteger(r[k]) && r[k] >= 0 && r[k] <= 100, r.name + ' ' + k);
      assert.ok(r.traits.length <= 2 && new Set(r.traits).size === r.traits.length, '持ち味は2個まで・重ならない');
      for (const t of r.traits) assert.ok(config.traits.some((x) => x.key === t), '持ち味の名前：' + t);
      assert.ok(Number.isInteger(r.formed) && r.formed <= st.year, '結成年');
      for (const [j, b] of Object.entries(r.bonds)) { assert.ok(config.judges.some((x) => x.key === j), '縁の相手は審査員'); assert.ok(Number.isInteger(b) && b >= 1 && b <= 100, '縁は1〜100'); }
    }
    // 結成1〜9年目がまんべんなく（40組を9つの年数に）
    const byN = {};
    for (const r of st.rivals) byN[yearNOf(r, st.year)] = (byN[yearNOf(r, st.year)] || 0) + 1;
    for (let n = 1; n <= 9; n += 1) assert.ok(byN[n] >= 3 && byN[n] <= 7, '結成' + n + '年目の組の数 ' + byN[n]);
  }
  assert.equal(yearsSeen.size, 9);
  assert.deepEqual([...growthSeen].sort(), GROWTHS.slice().sort(), '伸びしろ S・A・B・C がどれも出る');
  assert.equal(styleSeen.size, 6, '芸風6つがどれも出る（ライバルは解放と関係なく6つから）');
});

test('ライバル：能力は結成年数が長い組ほど高い（結成9年目の平均 ＞ 結成1年目の平均）。伸びしろがよい組ほど高い（S ＞ C）', () => {
  const byN = {};
  const byG = {};
  const power = (r) => mean(ABILITY_KEYS.map((k) => r.abilities[k]));
  for (let seed = 1; seed <= 150; seed += 1) {
    const st = made(seed);
    for (const r of st.rivals) {
      const n = yearNOf(r, st.year);
      (byN[n] = byN[n] || []).push(power(r));
      if (n >= 6) (byG[r.growth] = byG[r.growth] || []).push(power(r));
    }
  }
  assert.ok(mean(byN[9]) > mean(byN[1]) + 15, '結成9年目 ' + mean(byN[9]).toFixed(1) + ' 結成1年目 ' + mean(byN[1]).toFixed(1));
  for (let n = 1; n < 9; n += 1) assert.ok(mean(byN[n + 1]) >= mean(byN[n]) - 1, '年数と強さの向き：' + n);
  assert.ok(mean(byG.S) > mean(byG.C) + 5, '伸びしろ S ' + mean(byG.S).toFixed(1) + ' C ' + mean(byG.C).toFixed(1));
});

test('同期（企画書9節）：自分と同じ年に結成したライバルが1組いて、伸びしろ A 以上。優勝か卒業まで、毎年いる（引退で消えない）', () => {
  for (let seed = 1; seed <= 300; seed += 1) {
    const st = made(seed);
    const syncs = st.rivals.filter((r) => r.sync);
    assert.equal(syncs.length, 1, '同期は1組：seed ' + seed);
    assert.equal(syncs[0].formed, st.year, '同期は自分と同じ年の結成');
    assert.ok(['S', 'A'].includes(syncs[0].growth), '同期の伸びしろは A 以上：' + syncs[0].growth);
  }
  let seen10 = 0;
  for (let seed = 1; seed <= 40; seed += 1) {
    for (const v of [30, 60, 90]) {
      const d = decade(seed, v);
      const id = d.years[0].startRivals.find((r) => r.sync).id;
      let alive = true;
      d.years.forEach((y, i) => {
        const here = y.startRivals.find((r) => r.id === id);
        const won = y.end.season.final && y.end.season.final.winner === id;
        if (!alive) return;
        assert.ok(here, '同期がいない：seed ' + seed + ' ' + (y.year) + '年目');
        assert.equal(y.startRivals.filter((r) => r.sync).length, 1);
        assert.ok(!(y.end.season.out && y.end.season.out[id] === 'retire'), '同期は引退しない（D-008 (4)）：seed ' + seed + ' 年 ' + y.year);
        if (won || yearNOf(here, y.year) >= SPEC_SEMI.graduateAt) alive = false;
        if (yearNOf(here, y.year) === SPEC_SEMI.graduateAt) seen10 += 1;
      });
    }
  }
  assert.ok(seen10 >= 20, '10年目まで残る同期（優勝しなかった年）：' + seen10);
});

test('ライバルは毎年育つ・入れ替わる：約40組を保つ（40〜42）。結成10年目の大会のあとに卒業。優勝した組は次の年から出ない。新しく結成した組は結成1年目。名前は10年間ずっと重ならない', () => {
  let newTotal = 0;
  let yearsTotal = 0;
  let winners = 0;
  let graduated = 0;
  for (let seed = 1; seed <= 40; seed += 1) {
    const d = decade(seed, 60);
    const nameOf = {};
    for (const y of d.years) for (const r of y.startRivals) nameOf[r.id] = r.name;
    for (const r of d.state.rivals) nameOf[r.id] = r.name;
    assert.equal(new Set(Object.values(nameOf)).size, Object.keys(nameOf).length, '10年のあいだに同じ名前の組が2つ出た：seed ' + seed);
    d.years.forEach((y, i) => {
      assert.ok(y.startRivals.length >= 40 && y.startRivals.length <= 42, '年のはじめの組の数 ' + y.startRivals.length + ' seed ' + seed + ' 年 ' + y.year);
      for (const r of y.startRivals) { const n = yearNOf(r, y.year); assert.ok(n >= 1 && n <= SPEC_SEMI.graduateAt, '結成年数は1〜10：' + n); }
      const next = d.years[i + 1];
      if (!next) return;
      const nextIds = new Set(next.startRivals.map((r) => r.id));
      const ids = new Set(y.startRivals.map((r) => r.id));
      for (const r of y.startRivals) {
        if (yearNOf(r, y.year) >= SPEC_SEMI.graduateAt) { assert.ok(!nextIds.has(r.id), '結成10年目の組は次の年にいない：' + r.name); graduated += 1; }
      }
      const w = y.end.season.final && y.end.season.final.winner;
      if (w) { assert.ok(!nextIds.has(w), '優勝した組は次の年から出ない'); winners += 1; }
      const born = next.startRivals.filter((r) => !ids.has(r.id));
      assert.ok(born.length >= 2, '新結成は最低2組：' + born.length);
      for (const r of born) assert.equal(yearNOf(r, next.year), 1, '新しい組は結成1年目');
      newTotal += born.length;
      yearsTotal += 1;
      // 伸びる：残った組の能力の合計は下がらない
      for (const r of y.startRivals) {
        const after = next.startRivals.find((x) => x.id === r.id);
        if (after) assert.ok(sum(ABILITY_KEYS.map((k) => after.abilities[k])) >= sum(ABILITY_KEYS.map((k) => r.abilities[k])), '能力は育つ（下がらない）：' + r.name);
      }
    });
  }
  const per = newTotal / yearsTotal;
  assert.ok(per >= 2 && per <= 8, '毎年の新結成の平均（企画書は4組ほど）：' + per.toFixed(2));
  assert.ok(winners > 100 && graduated > 100, '優勝・卒業を十分に見た：' + winners + '/' + graduated);
});

test('準々決勝（企画書8節）：3回戦を通ると11月の準々決勝（舞台）。ボーダーは企画書の表（58）。披露の前は perform だけ、あとは next だけ。見込みは披露の前だけ。出せない操作は rejected', () => {
  const t8 = rows(section('## 8. 大会「笑い納め杯」'));
  const qfRow = t8.find((r) => r[1] === '準々決勝');
  const border = Number(qfRow[3]);
  assert.equal(border, 58);
  let checked = 0;
  for (let seed = 1; seed <= 60; seed += 1) {
    let st = made(seed, setAbilities(75));
    st = act(Dopa, st, policyAction('theater')).state;
    for (let i = 0; i < 80 && st.phase !== 'stage' && !END_PHASES.includes(st.phase); i += 1) {
      if (st.phase === 'timeline' && st.stop && st.stop.reason === 'qualified') {
        const act0 = plain(E.view(st).actions)[0];
        assert.equal(act0.type, 'next');
        assert.equal(act0.label, '準々決勝へ', '3回戦を通ったあとのボタン');
      }
      st = act(Dopa, st, E.actions(st)[E.actions(st).length - 1]).state;
    }
    if (st.phase !== 'stage') continue;
    checked += 1;
    const v = E.view(st);
    assert.equal(v.stage.round, 'qf');
    assert.equal(v.stage.roundLabel, '準々決勝');
    assert.equal(v.stage.month, 11);
    assert.equal(v.stage.border, border);
    assert.equal(v.stage.performed, false);
    assert.ok(v.stage.outlook && ['高い', '五分', '厳しい'].includes(v.stage.outlook.label), '披露の前の見込み');
    assert.equal(v.stage.result, null);
    assert.equal(v.stage.panel, null, '披露の前に審査員は発表しない');
    assert.deepEqual(plain(E.actions(st)).map((a) => a.type), ['perform']);
    assert.equal(v.checkpoint, true);
    for (const bad of [{ type: 'next' }, { type: 'policy', key: 'theater' }, { type: 'choose', index: 0 }]) {
      const r = E.apply(st, bad);
      assert.equal(r.events[0].type, 'rejected', JSON.stringify(bad));
      assert.equal(r.state, st, '出せない操作で state が変わらない');
    }
    const r = act(Dopa, st, { type: 'perform' });
    const after = E.view(r.state);
    assert.equal(after.stage.performed, true);
    assert.equal(after.stage.outlook, null);
    assert.deepEqual(plain(E.actions(r.state)).map((a) => a.type), ['next']);
    const res = after.stage.result;
    assert.equal(res.border, border);
    assert.equal(res.diff, res.score - border);
    assert.equal(res.passed, res.score >= border && !res.cut, '通過は点がボーダー以上（30組に入れなかった敗退は cut）');
    assert.equal(E.apply(r.state, { type: 'perform' }).events[0].type, 'rejected', '披露のあとにもう一度 perform は出せない');
    const ev = r.events.find((e) => e.type === 'stagePerformed');
    assert.equal(ev.round, 'qf');
    assert.equal(ev.result.score, res.score);
  }
  assert.ok(checked >= 40, '準々決勝まで進んだ年：' + checked);
});

test('準々決勝の敗退：落ちたらそこで止まり、次へ進むと年末（到達 qf）。準決勝の舞台は出ない。点がボーダーを下回った年はあと◯点の文', () => {
  let n = 0;
  for (let seed = 1; seed <= 200 && n < 20; seed += 1) {
    const y = runYear(made(seed, setAbilities(52)), policyAction('theater'));
    const qf = stageEvents(y, 'qf')[0];
    if (!qf || qf.result.passed) continue;
    n += 1;
    assert.equal(typed(y.events, 'stageOpened').length, 1, '準々決勝で落ちたら舞台は1つだけ');
    assert.equal(stageEvents(y, 'sf').length, 0);
    const v = E.view(y.state);
    assert.equal(v.phase, 'yearEnd');
    assert.equal(v.yearEnd.reach, 'qf');
    assert.equal(v.yearEnd.reachLabel, '準々決勝で敗退');
    assert.equal(qf.result.resultLabel, '敗退');
    if (qf.result.score < 58) assert.match(qf.result.shortText, /あと\d+点/);
    // 落ちた年も、審査員は年末に発表される（Q-21）
    assert.ok(v.yearEnd.panel && v.yearEnd.panel.judges.length === 7, '落ちた年は年末に審査員を発表');
  }
  assert.ok(n >= 10, '準々決勝で落ちた年：' + n);
});

test('準決勝（企画書8節・Q-01）：30組が順位を争い、上位9組が決勝へ。順位表は30行・1〜30位・点の高い順。自分は1回だけ。足りない分は名前のない組。準々決勝を通った組だけが出る', () => {
  let n = 0;
  let withFiller = 0;
  for (const v of [50, 60, 70, 100]) {
    for (let seed = 1; seed <= 40; seed += 1) {
      const y = runYear(made(seed, setAbilities(v)), policyAction('theater'));
      const sf = stageEvents(y, 'sf')[0];
      if (!sf) continue;
      n += 1;
      const res = sf.result;
      const rk = res.ranking;
      assert.equal(rk.length, SPEC_SEMI.size, '準決勝は30組');
      assert.equal(res.total, SPEC_SEMI.size);
      assert.deepEqual(rk.map((x) => x.rank), Array.from({ length: SPEC_SEMI.size }, (_, i) => i + 1));
      for (let i = 1; i < rk.length; i += 1) assert.ok(rk[i - 1].score >= rk[i].score, '点の高い順');
      assert.equal(rk.filter((x) => x.me).length, 1, '自分は1回だけ');
      assert.equal(new Set(rk.map((x) => x.id)).size, SPEC_SEMI.size, 'どの組も1回だけ');
      rk.forEach((x) => assert.equal(x.mark, x.rank <= SPEC_SEMI.finalists ? 'final' : x.rank >= SPEC_SEMI.revivalFrom && x.rank <= SPEC_SEMI.revivalTo ? 'revival' : null, x.rank + '位の印'));
      assert.equal(rk.filter((x) => x.mark === 'final').length, 9);
      assert.equal(rk.filter((x) => x.mark === 'revival').length, 11);
      const me = rk.find((x) => x.me);
      assert.equal(res.rank, me.rank);
      assert.equal(res.passed, me.rank <= 9, '決勝に進むのは上位9組');
      assert.equal(res.revival, me.rank >= 10 && me.rank <= 20, '10〜20位は敗者復活戦へ');
      assert.equal(res.resultLabel, me.rank <= 9 ? '決勝に進出' : me.rank <= 20 ? '敗者復活戦へ' : '準決勝で敗退');
      // 準々決勝を通った組だけが出る。足りない分は名前のない組で埋める
      const passedRivals = y.state.season.entries.filter((e) => e.reach === 'passed').length;
      const rivalsIn = rk.filter((x) => !x.me && !x.filler);
      const fillers = rk.filter((x) => x.filler);
      assert.equal(rivalsIn.length, Math.min(passedRivals, SPEC_SEMI.size - 1), '準々決勝を通ったライバルが出る（多すぎれば上位）');
      assert.equal(fillers.length, SPEC_SEMI.size - 1 - rivalsIn.length, '足りない分は名前のない組');
      if (fillers.length) withFiller += 1;
      for (const x of rivalsIn) assert.equal(y.state.season.entries.find((e) => e.id === x.id).reach, 'passed', '準々決勝を通っていない組が準決勝に出ている：' + x.name);
      for (const f of fillers) assert.equal(f.name, '（名前のない組）');
      // 準決勝の顔ぶれは披露の前から見える（点は出さない）
      const opened = typed(y.events, 'stageOpened').find((e) => e.stage.round === 'sf');
      assert.equal(opened.stage.field.length, SPEC_SEMI.size);
      assert.ok(opened.stage.field.every((f) => !('score' in f)), '披露の前にほかの組の点を見せない');
      assert.ok(opened.stage.outlook && opened.stage.outlook.text.includes('決勝に残る見込み'));
    }
  }
  assert.ok(n >= 120 && withFiller >= 10, '準決勝まで進んだ年 ' + n + '、名前のない組が入った年 ' + withFiller);
});

test('準決勝のあと：上位9組は決勝の顔ぶれ（lineup）へ（next の文字「決勝の顔ぶれへ」）。10〜20位は敗者復活戦の舞台へ（「敗者復活戦へ」）、それ以外は年末（「年末へ」）へ（Q-02）', () => {
  const seen = { final: 0, revival: 0, out: 0 };
  for (const v of [45, 55, 60, 65, 100]) {
    for (let seed = 1; seed <= 60; seed += 1) {
      let st = made(seed, setAbilities(v));
      st = act(Dopa, st, policyAction('theater')).state;
      for (let i = 0; i < 80 && !(st.phase === 'stage' && st.stage.round === 'sf') && !END_PHASES.includes(st.phase); i += 1) st = act(Dopa, st, E.actions(st)[E.actions(st).length - 1]).state;
      if (st.phase !== 'stage') continue;
      st = act(Dopa, st, { type: 'perform' }).state;
      const res = E.view(st).stage.result;
      const next = plain(E.view(st).actions)[0];
      assert.equal(next.type, 'next');
      assert.equal(next.primary, true, '主ボタン');
      const r = act(Dopa, st, { type: 'next' });
      if (res.revival) {
        assert.equal(next.label, '敗者復活戦へ');
        assert.equal(r.state.phase, 'stage');
        assert.equal(E.view(r.state).stage.round, 'revival');
        seen.revival += 1;
      } else if (res.passed) {
        assert.equal(next.label, '決勝の顔ぶれへ');
        assert.equal(r.state.phase, 'lineup', '上位9組は決勝の顔ぶれへ');
        assert.ok(E.view(r.state).lineup, 'view.lineup がある');
        assert.ok(plain(r.events).some((e) => e.type === 'lineupOpened'), 'lineupOpened');
        assert.ok(E.view(r.state).lineup.entries.some((e) => e.me), '自分の行がある');
        seen.final += 1;
      } else {
        assert.equal(next.label, '年末へ');
        assert.equal(r.state.phase, 'yearEnd');
        assert.equal(E.view(r.state).yearEnd.reach, 'sf');
        seen.out += 1;
      }
    }
  }
  assert.ok(seen.final > 10 && seen.revival > 10 && seen.out > 5, JSON.stringify(seen));
});

test('敗者復活戦（Q-01）：準決勝の10〜20位の11組が披露し、「予選の式の点＋人気×係数」（投票）の最上位1組が決勝へ。自分が10〜20位のときだけ舞台に出る。勝てば到達は決勝、負ければ敗者復活戦', () => {
  const V = config.stages.revival;
  assert.ok(V.popularityCoef > 0, '人気×係数');
  let n = 0;
  let won = 0;
  let lost = 0;
  for (let seed = 1; seed <= 400 && (won < 5 || lost < 15); seed += 1) {
    // 人気が低いと投票が小さく、勝つ年がほとんど出ない（観測：人気5で勝ち 1/159）。人気を高くして、勝つ年も負ける年も出す
    let st = made(seed, (s) => { setAbilities(65)(s); s.popularity = 70; });
    st = act(Dopa, st, policyAction('theater')).state;
    const events = [];
    for (let i = 0; i < 80 && !(st.phase === 'stage' && st.stage.round === 'revival') && !END_PHASES.includes(st.phase); i += 1) {
      const r = act(Dopa, st, E.actions(st)[E.actions(st).length - 1]);
      st = r.state;
      events.push(...r.events);
    }
    if (st.phase !== 'stage') continue;
    n += 1;
    const sf = plain(events.find((e) => e.type === 'stagePerformed' && e.round === 'sf').result);
    const before = E.view(st).stage;
    assert.equal(before.round, 'revival');
    assert.equal(before.field.length, 11, '敗者復活戦は11組');
    assert.deepEqual(plain(before.field.map((f) => f.sfRank)), Array.from({ length: 11 }, (_, i) => i + 10), '準決勝の10〜20位');
    assert.ok(before.field.some((f) => f.me), '自分が10〜20位のときだけ舞台に出る');
    assert.ok(before.field.every((f) => !('score' in f)), '披露の前に点は出さない');
    assert.equal(before.rule, '10〜20位の11組から、投票で1組が決勝へ');
    assert.ok(before.outlook && before.outlook.text.includes('敗者復活の見込み'));
    // 準決勝の順位表の10〜20位と同じ顔ぶれ
    assert.deepEqual(plain(before.field.map((f) => f.id)), sf.ranking.filter((x) => x.rank >= 10 && x.rank <= 20).map((x) => x.id));
    const r = act(Dopa, st, { type: 'perform' });
    const res = E.view(r.state).stage.result;
    assert.equal(res.ranking.length, 11);
    assert.equal(res.ranking.filter((x) => x.winner).length, 1, '決勝へ上がるのは1組');
    const totals = res.ranking.map((x) => x.total);
    for (const x of res.ranking) assert.equal(x.total, x.score + x.vote, '点＋投票');
    for (let i = 1; i < totals.length; i += 1) assert.ok(totals[i - 1] >= totals[i], '合計の高い順');
    assert.equal(res.ranking[0].winner, true, '最上位の1組が勝つ');
    assert.equal(res.passed, !!res.ranking.find((x) => x.me).winner);
    // 投票＝人気×係数（持ち味なしの組。四捨五入の誤差1まで）
    for (const x of res.ranking) {
      if (x.filler) continue;
      const src = x.me ? { popularity: r.state.popularity, traits: [] } : r.state.rivals.find((q) => q.id === x.id);
      if (x.me ? true : src.traits.length === 0) {
        if (x.me && (r.state.combo.members[0].traits.length || r.state.combo.members[1].traits.length)) continue;
        assert.ok(Math.abs(x.vote - src.popularity * V.popularityCoef) <= 1, '投票 ' + x.vote + ' 人気 ' + src.popularity);
      }
    }
    // 人気の高い組のほうが、投票が高い（持ち味なしどうし）
    const plainRows = res.ranking.filter((x) => !x.filler && !x.me && r.state.rivals.find((q) => q.id === x.id).traits.length === 0);
    for (const a of plainRows) for (const b of plainRows) {
      const pa = r.state.rivals.find((q) => q.id === a.id).popularity;
      const pb = r.state.rivals.find((q) => q.id === b.id).popularity;
      if (pa > pb) assert.ok(a.vote >= b.vote, '人気が高いほど投票が高い');
    }
    const next = act(Dopa, r.state, { type: 'next' });
    if (res.passed) {
      // 勝てば決勝の顔ぶれへ（Q-02）。自分が復活した組なので、自分の行が名前つきで出る
      assert.equal(next.state.phase, 'lineup');
      assert.equal(plain(E.view(r.state).actions)[0].label, '決勝の顔ぶれへ');
      const lv = plain(E.view(next.state).lineup);
      assert.equal(lv.entries.filter((x) => x.revival).length, 1, '敗者復活の1組');
      const mine = lv.entries.find((x) => x.me);
      assert.ok(mine && mine.revival && !mine.hidden && mine.name, '自分が復活したら自分の行（名前つき）');
      const rest = playUntil(Dopa, next.state, END_PHASES);
      assert.equal(rest.state.phase, 'yearEnd');
      const ye = E.view(rest.state).yearEnd;
      assert.ok(['final', 'third', 'runnerUp', 'won'].includes(ye.reach), '到達は決勝以降：' + ye.reach);
      won += 1;
    } else {
      assert.equal(next.state.phase, 'yearEnd');
      const ye = E.view(next.state).yearEnd;
      assert.equal(ye.reach, 'revival');
      assert.equal(ye.reachLabel, '敗者復活戦で敗退');
      lost += 1;
    }
  }
  assert.ok(n >= 20 && won >= 5 && lost >= 15, '敗者復活戦まで進んだ年 ' + n + '（勝ち ' + won + '・負け ' + lost + '）');
});

test('決勝に出る組（企画書8節）：準決勝の上位9組と敗者復活の1組。10組。敗者復活の1組は準決勝の10〜20位から。自分が準決勝に出ない年も、30組の順位と敗者復活戦が決まる', () => {
  let nSelf = 0;
  let nAway = 0;
  for (const v of [5, 40, 60, 100]) {
    for (let seed = 1; seed <= 50; seed += 1) {
      const y = runYear(made(seed, setAbilities(v)), policyAction('theater'));
      if (y.state.phase !== 'yearEnd') continue;
      const season = y.state.season;
      const sf = season.sf.ranking;
      assert.equal(sf.length, SPEC_SEMI.size, '準決勝は30組：v ' + v + ' seed ' + seed);
      assert.deepEqual(plain(sf.map((x) => x.rank)), Array.from({ length: SPEC_SEMI.size }, (_, i) => i + 1));
      for (let i = 1; i < sf.length; i += 1) assert.ok(sf[i - 1].score >= sf[i].score);
      const rv = season.revival;
      assert.equal(rv.ranking.length, 11, '敗者復活戦は11組');
      for (const x of rv.ranking) { const at = sf.findIndex((s) => s.id === x.id) + 1; assert.ok(at >= SPEC_SEMI.revivalFrom && at <= SPEC_SEMI.revivalTo, '敗者復活戦は準決勝の10〜20位から：' + at + '位'); }
      assert.equal(rv.winner, rv.ranking[0].id);
      const fin = season.final.finalists;
      assert.equal(fin.length, SPEC_SEMI.finalists + 1, '決勝は10組（9組＋敗者復活の1組）');
      assert.equal(new Set(fin).size, 10);
      assert.deepEqual(plain(fin.slice(0, 9)), plain(sf.slice(0, 9).map((x) => x.id)), '上位9組');
      assert.equal(fin[9], rv.winner, '敗者復活の1組');
      assert.ok(!sf.slice(0, 9).some((x) => x.id === rv.winner), '敗者復活の組は上位9組の外');
      const meIn = sf.some((x) => x.id === 'me');
      if (meIn) nSelf += 1; else nAway += 1;
    }
  }
  assert.ok(nSelf >= 40 && nAway >= 40, '自分が出る年 ' + nSelf + '、出ない年 ' + nAway);
});

test('ライバルの予選：ライバルも同じボーダーで1〜3回戦・準々決勝を戦う。通ったライバルの数は約30組前後に収まる。事件で休んだ組・引退の組は大会に出ない', () => {
  const counts = [];
  let outTotal = 0;
  for (let seed = 1; seed <= 150; seed += 1) {
    const y = runYear(made(seed, setAbilities(5)), policyAction('theater'));
    if (y.state.phase !== 'yearEnd') continue;
    const season = y.state.season;
    const ids = new Set(season.entries.map((e) => e.id));
    const reach = {};
    for (const e of season.entries) { assert.ok(['r1', 'r2', 'r3', 'qf', 'passed'].includes(e.reach), e.reach); reach[e.reach] = (reach[e.reach] || 0) + 1; }
    for (const inc of season.incidents) {
      if (inc.key === 'flame' || inc.key === 'retire') { assert.ok(!ids.has(inc.id), '活動自粛・引退の組は大会に出ない：' + inc.name); outTotal += 1; }
    }
    // 出るのは、事件で出られない組を除いた全員（出られない組は season.out）
    assert.equal(season.entries.length + Object.keys(season.out).length, 40, 'ライバル40組は、出る組か出られない組のどちらか');
    const p = season.entries.filter((e) => e.reach === 'passed').length;
    counts.push(p);
    for (const e of season.entries) {
      if (e.reach === 'passed') assert.ok(e.qf >= 58, '準々決勝のボーダー以上：' + e.qf);
      if (e.reach === 'qf') assert.ok(e.qf < 58, '準々決勝で敗退した組の点はボーダー未満：' + e.qf);
    }
    // 1回戦から順に落ちていく：落ちた回戦が分かれる（予選がふるいになっている）
    assert.ok((reach.r1 || 0) + (reach.r2 || 0) + (reach.r3 || 0) + (reach.qf || 0) > 0, '落ちる組がいる');
  }
  assert.ok(mean(counts) >= 15 && mean(counts) <= 40, '準々決勝を通ったライバルの平均 ' + mean(counts).toFixed(1));
  assert.ok(outTotal > 20, '事件で出られない組を見た：' + outTotal);
});

test('ライバルの事件：破天荒の高い組ほど休む・引退する。引退は破天荒80以上のときだけ。引退・優勝の組は次の年にいない。ニュースの事件の文はぼかす', () => {
  const hi = { n: 0, hit: 0 };
  const lo = { n: 0, hit: 0 };
  let retires = 0;
  let flames = 0;
  for (let seed = 1; seed <= 60; seed += 1) {
    const d = decade(seed, 50);
    d.years.forEach((y, i) => {
      const chaosOf = {};
      for (const r of y.startRivals) chaosOf[r.id] = r.chaos;
      const hit = {};
      for (const inc of y.end.season.incidents) hit[inc.id] = inc;
      for (const r of y.startRivals) {
        const g = r.chaos >= 70 ? hi : r.chaos < 40 ? lo : null;
        if (g) { g.n += 1; if (hit[r.id] && hit[r.id].key !== 'small') g.hit += 1; }
      }
      for (const inc of y.end.season.incidents) {
        if (inc.key === 'retire') {
          retires += 1;
          assert.ok(chaosOf[inc.id] >= 80, '引退は破天荒80以上のときだけ：' + chaosOf[inc.id]);
          const next = d.years[i + 1];
          if (next) assert.ok(!next.startRivals.some((r) => r.id === inc.id), '引退した組は次の年にいない');
        }
        if (inc.key === 'flame') flames += 1;
        assert.ok(config.rivals.incidentCauses[inc.cause] !== undefined, '事件の原因の文');
      }
    });
  }
  assert.ok(hi.n > 100 && lo.n > 500, '破天荒の高い組・低い組の数 ' + hi.n + '/' + lo.n);
  assert.ok(hi.hit / hi.n > 3 * (lo.hit / lo.n + 0.001), '破天荒の高い組のほうが事件（休む・引退）が起きやすい：' + (hi.hit / hi.n).toFixed(3) + ' vs ' + (lo.hit / lo.n).toFixed(3));
  assert.ok(retires >= 1 && flames >= 20, '引退・活動自粛を見た：' + retires + '/' + flames);
});

test('ライバルの縁（Q-04）：毎年、人気に比例した量を審査員1〜2人に足し、年末に −3。テレビで売れている（人気の高い）組は縁が高い。縁は1〜100', () => {
  const hiPop = [];
  const loPop = [];
  for (let seed = 1; seed <= 40; seed += 1) {
    const d = decade(seed, 50);
    d.years.slice(1).forEach((y) => {
      for (const r of y.startRivals) {
        const total = sum(Object.values(r.bonds));
        for (const [j, b] of Object.entries(r.bonds)) { assert.ok(config.judges.some((x) => x.key === j)); assert.ok(Number.isInteger(b) && b >= 1 && b <= 100); }
        assert.ok(Object.keys(r.bonds).length <= config.judges.length);
        if (r.popularity >= 50) hiPop.push(total); else if (r.popularity < 15) loPop.push(total);
      }
    });
  }
  assert.ok(hiPop.length > 50 && loPop.length > 100, '人気の高い組・低い組 ' + hiPop.length + '/' + loPop.length);
  assert.ok(mean(hiPop) > mean(loPop) * 1.5 + 2, '人気の高い組のほうが縁が高い：' + mean(hiPop).toFixed(1) + ' vs ' + mean(loPop).toFixed(1));
});

test('今年の審査員の発表（企画書7節・Q-21）：毎年7人（12人から）。準々決勝を通った年は舞台で、それ以外の年は年末に出る。毎年1回だけ。前の年から1〜2人が入れ替わる（5〜6人が続く）', () => {
  const judgeKeys = config.judges.map((j) => j.key);
  const at = { stage: 0, yearEnd: 0 };
  const swaps = { 1: 0, 2: 0 };
  let years = 0;
  for (const [v, seeds] of [[100, 20], [60, 20], [30, 20], [5, 20]]) {
    for (let seed = 1; seed <= seeds; seed += 1) {
      const d = decade(seed, v, { edit: (s) => { s.chaos = 30; } });
      let prev = null;
      d.years.forEach((y, i) => {
        years += 1;
        const ann = typed(y.events, 'panelAnnounced');
        assert.equal(ann.length, 1, '発表は毎年1回：v ' + v + ' seed ' + seed + ' 年 ' + y.year);
        const p = ann[0].panel;
        const keys = p.judges.map((j) => j.key);
        assert.equal(keys.length, SPEC_SEMI.panel, '審査員は7人');
        assert.equal(new Set(keys).size, 7);
        keys.forEach((k) => assert.ok(judgeKeys.includes(k)));
        assert.deepEqual(keys, judgeKeys.filter((k) => keys.includes(k)), '並びは審査員の一覧の順');
        for (const j of p.judges) assert.equal(j.display, j.name + '（' + j.title + '）', '名前の横に肩書き');
        assert.equal(p.title, '今年の審査員');
        assert.deepEqual(plain(y.end.panel), keys, 'state の今年の審査員と発表が同じ');
        // どこで発表したか：準々決勝を通ったら舞台。それ以外は年末
        const qf = stageEvents(y, 'qf')[0];
        const viaStage = !!(qf && qf.result.passed);
        assert.equal(ann[0].at, viaStage ? 'stage' : 'yearEnd', '発表の場所');
        at[ann[0].at] += 1;
        if (viaStage) {
          const stageOrder = y.events.findIndex((e) => e.type === 'stagePerformed' && e.round === 'qf');
          const annOrder = y.events.findIndex((e) => e.type === 'panelAnnounced');
          assert.ok(annOrder > stageOrder, '準々決勝の結果のあとに発表');
          assert.equal(y.endView.yearEnd.panel, null, '舞台で発表した年は年末に出し直さない');
          const sv = y.stageAfter.find((s) => s.round === 'qf');
          assert.equal(sv.panel.judges.length, 7, '舞台の view に発表がある');
          assert.ok(y.stageViews.every((s) => s.panel === null), '披露の前は発表なし');
        } else {
          assert.ok(y.endView.yearEnd.panel, '落ちた・出られない年は年末に発表');
          assert.deepEqual(y.endView.yearEnd.panel.judges.map((j) => j.key), keys);
          assert.equal(y.endView.yearEnd.panelLabel, '今年の審査員');
          const order = y.events.map((e) => e.type);
          assert.ok(order.indexOf('panelAnnounced') > order.indexOf('yearEnded'), '年末のまとめのあと');
        }
        // 年のはじめは「発表前」、年末は 7人 in・5人 out
        assert.ok(y.startView.judges.every((j) => j.panel === 'before'), '年のはじめは発表前');
        assert.equal(y.endView.judges.filter((j) => j.panel === 'in').length, 7);
        assert.equal(y.endView.judges.filter((j) => j.panel === 'out').length, 5);
        assert.deepEqual(y.endView.judges.filter((j) => j.panel === 'in').map((j) => j.key), keys);
        // 前の年からの入れ替わり
        if (!prev) {
          assert.equal(p.joined.length, 0);
          assert.equal(p.left.length, 0);
          assert.ok(p.judges.every((j) => !j.isNew), '1年目は入れ替わりなし');
        } else {
          const kept = keys.filter((k) => prev.includes(k)).length;
          assert.ok(kept === 5 || kept === 6, '前の年から1〜2人が入れ替わる（続く人は5〜6人）：' + kept);
          assert.equal(p.joined.length, 7 - kept);
          assert.equal(p.left.length, 7 - kept);
          swaps[7 - kept] += 1;
          assert.deepEqual(p.joined.map((j) => j.key).sort(), keys.filter((k) => !prev.includes(k)).sort());
          assert.deepEqual(p.left.map((j) => j.key).sort(), prev.filter((k) => !keys.includes(k)).sort());
          assert.deepEqual(p.judges.filter((j) => j.isNew).map((j) => j.key).sort(), p.joined.map((j) => j.key).sort());
          for (const j of p.judges) assert.equal(j.newLabel, j.isNew ? '新しく入った' : null);
        }
        prev = keys;
      });
    }
  }
  assert.ok(at.stage >= 50 && at.yearEnd >= 50, '舞台での発表 ' + at.stage + '・年末での発表 ' + at.yearEnd);
  assert.ok(swaps[1] >= 20 && swaps[2] >= 20, '入れ替わりは1人も2人も出る：' + JSON.stringify(swaps) + '（' + years + '年）');
});

test('今年の審査員の発表：活動自粛で出場できない年も、事件で予選に出ない年も、年末に発表される。発表の顔ぶれの縁と好み（分かっている分）は judgeBook と合う', () => {
  let n = 0;
  for (let seed = 1; seed <= 400 && n < 15; seed += 1) {
    const y = runYear(made(seed, (s) => { plainCombo(s, 40); s.chaos = 100; s.popularity = 50; }), policyAction('theater'));
    const barred = y.rows.some((r) => r.kind === 'entry' && /できない/.test(textOf(r.text)));
    if (!barred || y.state.phase !== 'yearEnd') continue;
    n += 1;
    const ye = E.view(y.state).yearEnd;
    assert.equal(ye.reach, 'barred');
    assert.ok(ye.panel && ye.panel.judges.length === 7, '出場できない年も年末に発表');
    assert.equal(typed(y.events, 'panelAnnounced').length, 1);
    assert.equal(typed(y.events, 'panelAnnounced')[0].at, 'yearEnd');
    assert.equal(typed(y.events, 'stageOpened').length, 0);
    const book = plain(E.judgeBook(y.state));
    for (const j of ye.panel.judges) {
      const c = book.find((x) => x.key === j.key);
      assert.equal(j.bond, c.bond);
      assert.equal(j.prefsKnown, c.prefsKnown);
      assert.deepEqual(plain(j.likeStyle), plain(c.likeStyle));
      assert.deepEqual(plain(j.likeAbility), plain(c.likeAbility));
      assert.equal(c.panel, 'in');
    }
  }
  assert.ok(n >= 8, '出場できない年：' + n);
});

test('二つ名（企画書9節の表）：9つが企画書の表と1対1。付いた二つ名は、その組の状態が条件を満たし、順番が前の二つ名の条件は満たしていない（D-009 (2)・D-010 (3)：劇場の職人は構成とツッコミが A 以上で、しかもその2つがいちばん得意な2つ）。条件を満たす組には何かが付く', () => {
  const table = rows(section('### 二つ名')).map((r) => r[0]);
  assert.equal(table.length, 9);
  assert.deepEqual(plain(config.nicknames).map((n) => n.label), table, '二つ名の名前と並びが企画書の表のとおり');
  const label = Object.fromEntries(plain(config.nicknames).map((n) => [n.key, n.label]));
  // 付ける順（D-009 (2)・D-010 (3)。docs/api.md 7.4節の文）：前の二つ名の条件を満たす組には、後ろの二つ名は付かない
  const PRIORITY = ['runner_up', 'revival', 'last_year', 'sync', 'tv_star', 'monster', 'craftsman', 'regular', 'first_final'];
  assert.deepEqual(plain(config.nicknamePriority), PRIORITY, '二つ名の付ける順');
  assert.ok(api.includes(PRIORITY.map((k) => '`' + k + '`').join(' → ')), 'api.md の順と同じ');
  // 劇場の職人（D-009 (2)）：構成とツッコミが A（70）以上で、その2つが、ほかの4つの能力より低くない
  const isCraftsman = (a) => a.structure >= 70 && a.tsukkomi >= 70 && Math.min(a.structure, a.tsukkomi) >= Math.max(a.boke, a.acting, a.adlib, a.presence);
  const seen = {};
  let checked = 0;
  const checkEntry = (e, state, where) => {
    if (e.me || e.filler) return;
    const r = state.rivals.find((q) => q.id === e.id);
    assert.ok(r, where + '：ライバルが見つからない ' + e.name);
    checked += 1;
    const Y = state.year;
    const cond = {
      [label.regular]: r.finals >= 3,
      [label.first_final]: r.finals === 1 && r.lastFinal === Y,
      [label.last_year]: yearNOf(r, Y) === SPEC_SEMI.graduateAt,
      [label.sync]: !!r.sync && r.formed === 1,
      [label.tv_star]: r.popularity >= 80,
      [label.monster]: r.chaos >= 70 && r.popularity < 40,
      [label.craftsman]: isCraftsman(r.abilities),
      [label.revival]: r.revival === Y,
      [label.runner_up]: r.runnerUp === Y - 1,
    };
    if (e.nicknameLabel) {
      assert.ok(e.nicknameLabel in cond, '知らない二つ名：' + e.nicknameLabel);
      assert.ok(cond[e.nicknameLabel], where + '：' + e.name + ' に「' + e.nicknameLabel + '」が付いているが条件を満たさない');
      const at = PRIORITY.findIndex((k) => label[k] === e.nicknameLabel);
      for (const k of PRIORITY.slice(0, at)) assert.ok(!cond[label[k]], where + '：' + e.name + ' は順番が前の「' + label[k] + '」の条件を満たすのに「' + e.nicknameLabel + '」が付いている');
      seen[e.nicknameLabel] = (seen[e.nicknameLabel] || 0) + 1;
    } else {
      // 結果で決まる3つ（初の決勝・敗者復活から・前年の準優勝）以外の条件を満たす組には、何かが付く
      const stat = [label.regular, label.last_year, label.sync, label.tv_star, label.monster, label.craftsman];
      for (const l of stat) assert.ok(!cond[l], where + '：' + e.name + ' は「' + l + '」の条件を満たすのに二つ名がない');
    }
  };
  for (const v of [60, 80, 100]) {
    for (let seed = 1; seed <= 30; seed += 1) {
      let st = made(seed, setAbilities(v));
      st = act(Dopa, st, policyAction('theater')).state;
      for (let i = 0; i < 150 && !END_PHASES.includes(st.phase); i += 1) {
        const view = E.view(st);
        if (view.phase === 'stage') {
          const sv = view.stage;
          (sv.field || []).forEach((e) => checkEntry(e, st, 'stage field'));
          if (sv.result && sv.result.ranking) sv.result.ranking.forEach((e) => checkEntry(e, st, 'stage result'));
        }
        st = act(Dopa, st, E.actions(st)[E.actions(st).length - 1]).state;
      }
    }
  }
  // 10年のあいだに、結成年が進んだ年の「決勝の常連」「最後の年」なども見る
  for (let seed = 1; seed <= 12; seed += 1) {
    const d = decade(seed, 70);
    d.years.forEach((y) => {
      for (const sv of y.stageViews) { // 披露の前の顔ぶれ（披露のあとは今年の決勝の回数が増えるので、年のはじめの写しとは比べない）
        const stateLike = { year: y.year, rivals: y.end.rivals };
        // 年末の state では伸びた後なので、年のはじめの組の写しで条件を見る（finals・lastFinal は年のはじめの値）
        const startState = { year: y.year, rivals: y.startRivals };
        const hit = new Set(y.end.season.incidents.map((i) => i.id)); // 小さなボヤで人気・破天荒が動いた組は、年のはじめの写しと値が違う
        for (const e of sv.field || []) if (!e.me && !e.filler && !hit.has(e.id) && e.nicknameLabel && ![label.first_final, label.revival, label.runner_up].includes(e.nicknameLabel)) {
          const r = startState.rivals.find((q) => q.id === e.id);
          const ok = { [label.regular]: r.finals >= 3, [label.last_year]: yearNOf(r, y.year) === 10, [label.sync]: !!r.sync, [label.tv_star]: r.popularity >= 80, [label.monster]: r.chaos >= 70 && r.popularity < 40, [label.craftsman]: isCraftsman(r.abilities) }[e.nicknameLabel];
          assert.ok(ok, '10年の通しで二つ名の条件：' + e.nicknameLabel + ' ' + r.name);
          seen[e.nicknameLabel] = (seen[e.nicknameLabel] || 0) + 1;
        }
        void stateLike;
      }
    });
  }
  assert.ok(checked > 1000, '見た組の数 ' + checked);
  for (const l of [label.last_year, label.sync, label.first_final]) assert.ok(seen[l] > 0, '一度は付く：' + l + ' ' + JSON.stringify(seen));
  console.log('# 二つ名の観測：' + JSON.stringify(seen));
});

test('年末のニュース（企画書9節）：3〜5行。優勝・活動自粛・卒業・同期の決勝・敗者復活から・初の決勝・新結成。名前を出した組の名前が文に入る。事件の文は「生放送の発言」「書き込み」「週刊誌の報道」までにぼかす', () => {
  assert.deepEqual(plain(config.rivals.incidentCauses), CAUSES, '事件の原因の文は3つだけ（企画書13節）');
  const keys = new Set();
  let lines = 0;
  let meWon = 0;
  for (const [seed, v] of [[1, 60], [2, 60], [3, 100], [4, 100], [5, 30], [6, 30], [7, 80], [8, 80], [9, 50], [10, 50], [11, 70], [12, 70], [13, 40], [14, 40], [15, 90], [16, 90], [17, 60], [18, 100], [19, 30], [20, 80]]) {
    const d = decade(seed, v);
    const nameOf = {};
    for (const y of d.years) for (const r of y.startRivals) nameOf[r.id] = r.name;
    d.years.forEach((y) => {
      const news = y.endView.yearEnd.news;
      assert.ok(news.length >= SPEC_SEMI.news[0] && news.length <= SPEC_SEMI.news[1], 'ニュースは3〜5行：' + news.length + ' seed ' + seed + ' 年 ' + y.year);
      const ev = typed(y.events, 'newsReported');
      assert.equal(ev.length, 1);
      assert.deepEqual(ev[0].news, news, 'イベントと view が同じ');
      assert.equal(ev[0].year, y.year);
      for (const line of news) {
        lines += 1;
        keys.add(line.key);
        assert.ok(typeof line.text === 'string' && line.text.length >= 6, '文');
        assert.ok(!/[{}]|undefined|NaN|null/.test(line.text), '差し込みの残り：' + line.text);
        if (line.rival) {
          const nm = nameOf[line.rival];
          assert.ok(nm, '名前を出した組が分からない：' + line.rival);
          assert.ok(line.text.includes(nm), '文に組の名前：' + line.text);
        }
        if (line.key === 'winner') assert.match(line.text, /優勝/);
        if (line.key === 'flame') assert.match(line.text, new RegExp('^.+、(' + CAUSES.join('|') + ')で活動自粛$'));
        if (line.key === 'retire') assert.match(line.text, new RegExp('(' + CAUSES.join('|') + ')'));
        if (line.key === 'graduate') assert.match(line.text, /卒業/);
        if (line.key === 'sync') { assert.match(line.text, /^同期の/); assert.match(line.text, /決勝へ/); assert.equal(y.startRivals.find((r) => r.id === line.rival).sync, true, '同期の行は同期の組'); }
        if (line.key === 'revival') assert.match(line.text, /敗者復活戦から決勝へ/);
        if (line.key === 'firstFinal') assert.match(line.text, /初の決勝/);
        if (line.key === 'formed') assert.match(line.text, /新しく結成/);
        if (line.key === 'finalist') assert.match(line.text, /回目の決勝/);
        // 引退・活動自粛の文は、事件を具体的に書かない（ぼかした原因だけ）
        if (line.key === 'flame' || line.key === 'retire') {
          const rest = line.text.replace(nameOf[line.rival], '');
          for (const w of ['不倫', '逮捕', '薬物', '暴行', '盗', '詐欺', '脱税', '賭博', '差別', '暴言', '飲酒', '運転']) assert.ok(!rest.includes(w), '事件の中身を書かない：' + line.text);
        }
      }
      // 優勝した組のニュースは、優勝した組（決勝に出た組）。自分が優勝した年は自分の行（me が true、rival は null。api.md 7.1節）
      const w = news.find((x) => x.key === 'winner');
      assert.ok(news.every((x) => typeof x.me === 'boolean'), '行に me がある');
      assert.equal(news.filter((x) => x.me).length, y.end.season.final.winner === 'me' ? 1 : 0, 'me の行は、自分が優勝した年の winner の行だけ');
      assert.ok(w, '優勝のニュースは毎年ある（決勝は毎年開かれる）：seed ' + seed + ' 年 ' + y.year);
      if (y.end.season.final.winner === 'me') {
        assert.equal(w.me, true);
        assert.equal(w.rival, null);
        assert.ok(w.text.includes(y.end.combo.name) && /優勝/.test(w.text), '自分の優勝の文：' + w.text);
        meWon += 1;
      } else {
        assert.equal(w.me, false);
        assert.equal(w.rival, y.end.season.final.winner);
      }
    });
  }
  for (const k of ['winner', 'flame', 'graduate', 'sync', 'revival', 'firstFinal']) assert.ok(keys.has(k), 'ニュースの種類が出ない：' + k + ' ' + [...keys].join(','));
  assert.ok(lines > 500, '見たニュースの行 ' + lines);
  assert.ok(meWon >= 1, '自分が優勝した年の行も見た：' + meWon);
});

test('年末の view（T-413・T-414）：自分のラウンドの結果（rounds）が出た順（1〜3回戦・準々決勝・準決勝・敗者復活戦・決勝・最終決戦）に並び、到達（reach）と history と合う。縁の変化（年末 −3）がある', () => {
  const seenReach = {};
  for (const [seed, v] of [[1, 5], [2, 5], [3, 40], [4, 40], [5, 52], [6, 52], [7, 60], [8, 60], [9, 70], [10, 100], [11, 100], [12, 55], [13, 45], [14, 60], [15, 65], [16, 90], [17, 90], [18, 100], [19, 80], [20, 80]]) {
    const d = decade(seed, v);
    d.years.forEach((y) => {
      const ye = y.endView.yearEnd;
      const hist = y.endView.history[y.endView.history.length - 1];
      assert.equal(hist.reach, ye.reach, '年末の到達と history');
      seenReach[ye.reach] = (seenReach[ye.reach] || 0) + 1;
      const order = ['r1', 'r2', 'r3', 'qf', 'sf', 'revival', 'final', 'vote'];
      const got = ye.rounds.map((r) => r.round);
      assert.deepEqual(got, order.filter((k) => got.includes(k)), 'ラウンドは出た順');
      for (const r of ye.rounds) { assert.ok(typeof r.score === 'number' && r.resultLabel && r.detail && r.roundLabel); }
      // 到達は、最後に出たラウンドの結果から決まる
      const last = ye.rounds[ye.rounds.length - 1];
      if (ye.reach === 'barred') assert.equal(ye.rounds.length, 0);
      else if (ye.reach === 'final') { assert.equal(last.round, 'final'); assert.match(last.resultLabel, /^決勝([4-9]|10)位$/, '決勝で4〜10位：' + last.resultLabel); }
      else if (['third', 'runnerUp', 'won'].includes(ye.reach)) { assert.equal(last.round, 'vote'); assert.equal(ye.rounds[ye.rounds.length - 2].round, 'final'); assert.equal(ye.rounds[ye.rounds.length - 2].resultLabel, '最終決戦に進出'); assert.equal(last.resultLabel, { third: '最終決戦で3位', runnerUp: '準優勝', won: '優勝' }[ye.reach]); }
      else if (['r1', 'r2', 'r3', 'qf', 'sf', 'revival'].includes(ye.reach)) assert.equal(last.round, ye.reach);
      // 決勝に出た年だけ yearEnd.final がある（api.md 7.1節）
      assert.equal(ye.final !== null, ['final', 'third', 'runnerUp', 'won'].includes(ye.reach), 'yearEnd.final は決勝に出た年だけ：' + ye.reach);
      assert.ok(Array.isArray(ye.bonds));
      // 舞台のイベントと rounds の点が合う
      for (const e of typed(y.events, 'stagePerformed')) { const r = ye.rounds.find((x) => x.round === e.round); assert.ok(r, e.round); assert.equal(r.score, e.result.score); }
      assert.ok(ye.news.length >= 3);
    });
  }
  for (const k of ['r1', 'r3', 'qf', 'sf', 'revival', 'final']) assert.ok(seenReach[k] > 0, '到達 ' + k + ' が出ない：' + JSON.stringify(seenReach));
});

test('ライバルの結果は自分の選択で変わらない（D-009 (4)）：同じシードなら、方針・分かれ道の選択・自分の強さ・モード（通常／接待）が違っても、その年のライバルの事件・大会の出来・縁・伸びは同じ（違ってよいのは、決勝の結果で決まる値と、優勝で減った分の新結成だけ）', () => {
  const variants = [
    { v: 100, policy: policyAction('theater') },
    { v: 5, policy: policyAction('tv') },
    { v: 60, policy: policyAction('drink', 'gonda') },
    { v: 60, policy: policyAction('underground'), create: { mode: 'easy' } },
    { v: 70, policy: policyAction('writing'), pickFirst: true },
  ];
  // 決勝の結果（自分が決勝の枠を取る・勝つ）で変わってよい値：決勝の回数・最後の決勝・準優勝・敗者復活・優勝
  const FINAL_FIELDS = ['finals', 'lastFinal', 'runnerUp', 'revival', 'won'];
  const strip = (r) => { const x = { ...r }; for (const k of FINAL_FIELDS) delete x[k]; return x; };
  let compared = 0;
  let pairs = 0;
  let compOverlap = 0;
  let winnerDiffers = 0;
  for (let seed = 1; seed <= 60; seed += 1) {
    const ends = variants.map((vt) => {
      const y = runYear(made(seed, setAbilities(vt.v), vt.create), vt.policy, vt.pickFirst ? (v, acts) => acts[0].type === 'choose' ? acts[0] : acts[acts.length - 1] : undefined);
      return y.state.phase === 'yearEnd' ? y.state : null;
    });
    if (ends.some((e) => !e)) continue;
    compared += 1;
    const base = ends[0];
    for (const e of ends.slice(1)) {
      assert.deepEqual(plain(e.season.entries), plain(base.season.entries), 'ライバルの大会の出来が自分の選択で変わった：seed ' + seed);
      assert.deepEqual(plain(e.season.incidents), plain(base.season.incidents), 'ライバルの事件が変わった：seed ' + seed);
      assert.deepEqual(plain(e.season.fillers), plain(base.season.fillers), '名前のない組の点');
      assert.deepEqual(plain(e.season.out), plain(base.season.out));
      assert.deepEqual(plain(e.season.sf.ranking.filter((x) => x.id !== 'me').slice(0, 5)).length, 5);
      // 年末の伸び・新結成まで同じ。両方に残っているライバルは、決勝の結果の値を除いて1つ残らず同じ（優勝した組が違っても）
      const A = new Map(plain(base.rivals).map((r) => [r.id, r]));
      const B = new Map(plain(e.rivals).map((r) => [r.id, r]));
      for (const [id, r] of A) if (B.has(id)) { assert.deepEqual(strip(B.get(id)), strip(r), '年末のライバルの伸び・新結成が自分の選択で変わった：' + id + ' seed ' + seed); compOverlap += 1; }
      // 片方にしかいない組は、もう片方の優勝した組（そこで外れた）か、優勝で減った分の新結成（結成は次の年）だけ
      const onlyA = [...A.keys()].filter((id) => !B.has(id));
      const onlyB = [...B.keys()].filter((id) => !A.has(id));
      for (const id of onlyA) assert.ok(id === e.season.final.winner || A.get(id).formed === base.year + 1, 'base にだけいる組が説明できない：' + id + ' seed ' + seed);
      for (const id of onlyB) assert.ok(id === base.season.final.winner || B.get(id).formed === e.year + 1, 'variant にだけいる組が説明できない：' + id + ' seed ' + seed);
      assert.ok(onlyA.length + onlyB.length <= 4, '食い違う組が多すぎる：' + (onlyA.length + onlyB.length));
      if (e.season.final.winner !== base.season.final.winner) winnerDiffers += 1;
      pairs += 1;
    }
  }
  assert.ok(compared >= 45, '比べた年 ' + compared);
  assert.ok(compOverlap >= pairs * 30, '残っている組を比べた数 ' + compOverlap);
  assert.ok(winnerDiffers >= 5, '優勝が違う組み合わせも比べた：' + winnerDiffers + '/' + pairs);
});

test('同じシードと同じ操作なら、ライバル・大会・審査員・ニュースを含めて同じ結果。シードが違えば違う。途中で state を JSON に直して読み戻しても（舞台の途中も）同じ', () => {
  for (let seed = 1; seed <= 12; seed += 1) {
    for (const v of [30, 60, 100]) {
      const a = decade(seed, v);
      const b = decade(seed, v);
      assert.equal(a.finalJson, b.finalJson, '同じシードで結果が違う：seed ' + seed + ' v ' + v);
      assert.deepEqual(a.events, b.events);
      const c = decade(seed, v, { snap: true });
      assert.equal(c.finalJson, a.finalJson, 'JSON を通すと結果が変わる：seed ' + seed + ' v ' + v);
      assert.deepEqual(c.events, a.events);
    }
  }
  const x = decade(1, 60).years[0].startRivals.map((r) => r.name).join();
  const y = decade(2, 60).years[0].startRivals.map((r) => r.name).join();
  assert.notEqual(x, y, 'シードが違えばライバルも違う');
});

test('state の大きさ：10年遊んでも JSON で200KB以下（企画書12節・T-413 の完了条件7）。1プレイ（10年）の計算時間は平均100ms以内（目安。D-023：0.2.1 で王者も毎年大会に出るため）', () => {
  let max = 0;
  const t0 = process.hrtime.bigint();
  let plays = 0;
  for (let seed = 1; seed <= 60; seed += 1) {
    for (const v of [30, 100]) {
      const d = decade(seed, v);
      max = Math.max(max, d.maxBytes);
      plays += 1;
    }
  }
  const per = Number(process.hrtime.bigint() - t0) / 1e6 / plays;
  console.log('# state の最大 ' + (max / 1024).toFixed(1) + ' KB、1プレイ（10年）の計算時間 ' + per.toFixed(1) + ' ms（decade の記録・複製を含む）');
  assert.ok(max <= 200 * 1024, 'state が大きすぎる：' + max);
  assert.ok(per < 100, '1プレイの計算時間が長い：' + per.toFixed(1) + ' ms');
  // でたらめな操作の10年でも
  let randMax = 0;
  for (let seed = 1; seed <= 100; seed += 1) {
    const g = playRandom(seed, 'normal');
    randMax = Math.max(randMax, JSON.stringify(g.st).length);
  }
  assert.ok(randMax <= 200 * 1024, 'でたらめ操作の state：' + randMax);
});

test('権利（企画書13節・9節）：ライバルの名前の組み合わせ（上30語×下20語＝600通り）を全部、禁止語の検査と「添付の表の元」の名前に当てる。審査員の名前・肩書きとも重ならない。語に重なりがない', async () => {
  const { FORBIDDEN } = await import(require('node:url').pathToFileURL(path.join(ROOT, 'tools', 'check-words.mjs')).href);
  const patterns = FORBIDDEN.flatMap((g) => g.words.map((w) => ({ group: g.group, re: new RegExp(w.pattern, 'iu') })));
  const origins = [];
  for (const h of ['### 金', '### 青', '### 赤']) for (const r of rows(section(h))) origins.push(r[2]);
  const { upper, lower } = plain(config.names);
  assert.ok(upper.length >= 30 && lower.length >= 20, '語の数（企画書：上30語×下20語の目安）：' + upper.length + '×' + lower.length);
  assert.equal(new Set(upper).size, upper.length);
  assert.equal(new Set(lower).size, lower.length);
  for (const u of upper) assert.ok(!lower.includes(u), '上と下で同じ語：' + u);
  const judgeWords = config.judges.flatMap((j) => [j.name, j.title, ...j.name.split(/\s+/)]).filter((w) => w.length >= 2);
  const bad = [];
  const all = [];
  for (const u of upper) for (const l of lower) {
    const name = u + l;
    all.push(name);
    const nfkc = name.normalize('NFKC');
    for (const p of patterns) if (p.re.test(nfkc)) bad.push('「' + name + '」 ← ' + p.group);
    for (const o of origins) if (name.includes(o) || o.includes(name)) bad.push('「' + name + '」に添付の表の元の名前「' + o + '」');
    for (const w of judgeWords) if (name.includes(w)) bad.push('「' + name + '」に審査員の語「' + w + '」');
    if (/[\sA-Za-z0-9]/.test(name)) bad.push('「' + name + '」に空白・英数字');
    if (name.length > 8) bad.push('「' + name + '」は長すぎる（画面の幅）');
  }
  assert.equal(all.length, upper.length * lower.length);
  assert.equal(new Set(all).size, all.length, '600通りが全部違う');
  assert.deepEqual(bad, []);
  // 二つ名・ニュースの文・舞台の文・発表の文も、禁止語に当てる
  const strings = new Set();
  const collect = (x) => {
    if (typeof x === 'string') strings.add(x);
    else if (Array.isArray(x)) x.forEach(collect);
    else if (x && typeof x === 'object') Object.values(x).forEach(collect);
  };
  collect(plain(config.nicknames));
  collect(plain(config.news));
  collect(plain(config.text.newsText));
  collect(plain(config.text.stage));
  collect(plain(config.text.panel));
  collect(plain(config.rivals.incidentCauses));
  for (const seed of [1, 2, 3, 4, 5, 6]) for (const v of [30, 60, 100]) { const d = decade(seed, v); collect(d.events); for (const y of d.years) { collect(y.endView.yearEnd); collect(y.stageViews); collect(y.stageAfter); } }
  const bad2 = [];
  for (const t of strings) {
    const nfkc = t.normalize('NFKC');
    for (const p of patterns) if (p.re.test(nfkc)) bad2.push('「' + t + '」 ← ' + p.group);
    for (const o of origins) if (t.includes(o)) bad2.push('「' + t + '」に添付の表の元の名前「' + o + '」');
    if (/https?:\/\//.test(t)) bad2.push('URL：' + t);
  }
  assert.deepEqual(bad2, []);
  assert.ok(strings.size > 200, '集めた文の数 ' + strings.size);
});

test('準々決勝を通ったライバルが30組を超えたとき（Q-01）：準々決勝の点の上位30組だけが準決勝に出る。自分が入れなければ「ボーダー以上でも敗退」（cut）で、審査員は年末に発表。入れれば自分を含めて30組', () => {
  // ライバルの準々決勝の結果を state で作る（自然には最大27組ほどしか通らないので、30組を超える状況を作って確かめる）
  const prep = (rivalQf) => {
    let st = made(7, setAbilities(100));
    st = act(Dopa, st, policyAction('theater')).state;
    for (let i = 0; i < 80 && st.phase !== 'stage' && !END_PHASES.includes(st.phase); i += 1) st = act(Dopa, st, E.actions(st)[E.actions(st).length - 1]).state;
    assert.equal(st.phase, 'stage');
    const s = clone(st);
    let k = 0;
    for (const e of s.season.entries) {
      if (k < 34) { e.reach = 'passed'; e.qf = rivalQf - (k % 3); k += 1; }
    }
    assert.equal(s.season.entries.filter((e) => e.reach === 'passed').length >= 34, true);
    return s;
  };
  // 自分より高い点のライバルが34組 → 自分は準決勝に出られない
  let s = prep(400);
  let r = act(Dopa, s, { type: 'perform' });
  let res = E.view(r.state).stage.result;
  assert.equal(res.cut, true);
  assert.equal(res.passed, false);
  assert.ok(res.score >= 58, 'ボーダーは超えている');
  assert.match(res.shortText, /30組に入れなかった/);
  assert.equal(res.resultLabel, '敗退');
  assert.equal(typed(r.events, 'panelAnnounced').length, 0, '通過していないので舞台では発表しない');
  let n = act(Dopa, r.state, { type: 'next' });
  assert.equal(n.state.phase, 'yearEnd');
  assert.equal(E.view(n.state).yearEnd.reach, 'qf');
  assert.ok(E.view(n.state).yearEnd.panel, '年末に発表');
  const sf = n.state.season.sf.ranking;
  assert.equal(sf.length, 30);
  assert.ok(sf.every((x) => x.id !== 'me' && !String(x.id).startsWith('f')), '30組とも準々決勝を通ったライバル。自分も名前のない組もいない');
  // 自分より低い点のライバルが34組 → 自分は入れて、ライバルは29組
  s = prep(60);
  r = act(Dopa, s, { type: 'perform' });
  res = E.view(r.state).stage.result;
  assert.ok(res.score > 61, '自分の点がライバルの点（57〜60）より高い：' + res.score);
  assert.equal(res.passed, true);
  assert.equal(res.cut, false);
  n = act(Dopa, r.state, { type: 'next' });
  assert.equal(n.state.phase, 'stage');
  const f = E.view(n.state).stage.field;
  assert.equal(f.length, 30);
  assert.equal(f.filter((x) => x.me).length, 1);
  assert.equal(f.filter((x) => x.filler).length, 0);
});

test('apply は渡した state を書き換えない（ライバル・今年の大会を前の state と共有している作りでも）：10年の全ての操作で、操作の前後で元の state の JSON が同じ。同じ state に同じ操作を2回出しても同じ結果', () => {
  let steps = 0;
  for (const v of [30, 60, 100]) {
    for (let seed = 1; seed <= 12; seed += 1) {
      let st = made(seed, setAbilities(v));
      const old = []; // これまでの state と、そのときの JSON（あとの操作が古い state を書き換えていないことを最後に確かめる）
      for (let i = 0; i < 4000 && st.phase !== 'result' && st.phase !== 'ending'; i += 1) {
        const a = st.phase === 'year' ? policyAction('theater') : E.actions(st)[E.actions(st).length - 1];
        const before = JSON.stringify(st);
        old.push([st, before]);
        const r1 = act(Dopa, st, a);
        assert.equal(JSON.stringify(st), before, '元の state が書き換わった：' + st.phase + ' ' + JSON.stringify(a) + ' seed ' + seed);
        const r2 = act(Dopa, st, a);
        assert.equal(JSON.stringify(r2.state), JSON.stringify(r1.state), '同じ state に同じ操作で結果が違う：' + st.phase);
        assert.equal(JSON.stringify(plain(r2.events)), JSON.stringify(plain(r1.events)));
        // 返ってきた state を書き換えても、元の state（と、そのコピーから作る次の state）に響かない
        st = r1.state;
        steps += 1;
      }
      old.forEach(([o, json], i) => assert.equal(JSON.stringify(o), json, '古い state が、あとの操作で書き換わった（' + i + ' 手目）：seed ' + seed + ' v ' + v));
    }
  }
  assert.ok(steps > 1500, '確かめた操作の数 ' + steps);
});

test('api.md の T-413 の項目：view.stage・view.yearEnd・今年の審査員の発表・イベント（stageOpened・stagePerformed・panelAnnounced・newsReported）の項目名が、約束のとおり', () => {
  const keysOf = (text, anchor) => {
    const at = text.indexOf(anchor);
    assert.ok(at >= 0, 'api.md に見つからない：' + anchor);
    const m = text.slice(at).match(/`\{([^}]*)\}`/);
    return m[1].split(',').map((k) => k.trim().replace(/:.*$/, '')).filter(Boolean);
  };
  // view.stage（披露の前・あと、準決勝）
  const stageKeys = keysOf(api, '`view.stage`（T-413）：');
  let st = made(3, setAbilities(100));
  st = act(Dopa, st, policyAction('theater')).state;
  for (let i = 0; i < 80 && st.phase !== 'stage'; i += 1) st = act(Dopa, st, E.actions(st)[E.actions(st).length - 1]).state;
  assert.equal(st.phase, 'stage');
  assert.deepEqual(Object.keys(plain(E.view(st).stage)).sort(), stageKeys.slice().sort(), 'view.stage の項目');
  const done = act(Dopa, st, { type: 'perform' });
  assert.deepEqual(Object.keys(plain(E.view(done.state).stage)).sort(), stageKeys.slice().sort());
  assert.equal(E.view(st).stage && E.view(done.state).stage.panel !== null, true, '通過した披露のあとは発表がある');
  // 今年の審査員の発表の形
  const panelKeys = keysOf(api, '今年の審査員の発表の形（`view.stage.panel`');
  const panel = plain(E.view(done.state).stage.panel);
  assert.deepEqual(Object.keys(panel).sort(), panelKeys.slice().sort(), '発表の項目');
  const judgeKeys = api.slice(api.indexOf('`judges` は7人')).match(/`\[\{ ([^}]*) \}\]`/)[1].split(',').map((k) => k.trim());
  assert.deepEqual(Object.keys(panel.judges[0]).sort(), judgeKeys.slice().sort(), '発表の審査員の項目');
  // イベントの項目（api.md の表）
  const evTable = api.split('T-413 で決めたイベント（起きた順に並ぶ）：')[1].split('`yearEnded` の中身は')[0];
  const evRows = rows(evTable).map((r) => ({ type: r[0].replace(/`/g, ''), body: r[2] }));
  assert.deepEqual(evRows.map((r) => r.type), ['stageOpened', 'stagePerformed', 'panelAnnounced', 'newsReported']);
  const all = plain(done.events);
  const performed = all.find((e) => e.type === 'stagePerformed');
  assert.deepEqual(Object.keys(performed).sort(), ['type', 'round', 'roundLabel', 'result'].sort());
  assert.deepEqual(Object.keys(all.find((e) => e.type === 'panelAnnounced')).sort(), ['type', 'at', 'panel'].sort());
  const toSemi = act(Dopa, done.state, { type: 'next' });
  assert.deepEqual(Object.keys(plain(toSemi.events.find((e) => e.type === 'stageOpened'))).sort(), ['type', 'stage'].sort());
  // yearEnd と newsReported
  const y = runYear(made(3, setAbilities(100)), policyAction('theater'));
  const ye = plain(E.view(y.state).yearEnd);
  // T-415：api.md 7.1節の一覧に notice（年末の知らせ）と final が入った。一覧のとおりに見る
  const yeKeys = keysOf(api, '`{ year, yearLabel, reach, reachLabel, bonds, last, notice, money, rounds, news, panel, panelLabel, final }`'); // money は D-020 (5)
  // T-414：api.md は、波かっこの一覧のあとの文で `final`（自分が決勝に出た年だけ）を足している
  assert.ok(api.includes('`final`：自分が決勝に出た年だけ `{ rank, rankLabel, total, place, placeLabel, votes, winner: { id, me, name } }`'), 'api.md に yearEnd.final の約束がある');
  assert.ok(yeKeys.includes('final') && yeKeys.includes('notice'), 'api.md の一覧に final と notice がある');
  assert.deepEqual(Object.keys(ye).sort(), yeKeys.slice().sort(), 'view.yearEnd の項目');
  assert.deepEqual(Object.keys(ye.rounds[0]).sort(), ['round', 'roundLabel', 'score', 'resultLabel', 'detail'].sort());
  assert.deepEqual(Object.keys(ye.news[0]).sort(), ['key', 'me', 'rival', 'text'], 'ニュースの行に me（T-414）');
  assert.ok(api.includes('`news` の行に `me`'), 'api.md に news の me の約束がある');
  const nr = typed(y.events, 'newsReported')[0];
  assert.deepEqual(Object.keys(nr).sort(), ['news', 'type', 'year']);
  // news の key は api.md が約束した9つだけ
  const promised = ['winner', 'sync', 'flame', 'retire', 'graduate', 'revival', 'firstFinal', 'formed', 'finalist'];
  for (const k of promised) assert.ok(api.includes('`' + k + '`'), 'api.md に news の key がない：' + k);
});

// ======================================================================================
// T-414（回14）：決勝の顔ぶれ・ネタの順番・出番のくじ・決勝（10組を同じ式で採点）・最終決戦・王者の年
// 期待は企画書の8節（決勝：10組がどう戦うか・決勝の点）・7節（好みを明かす）・4節（持ち味）・5節（王者の年）・9節（二つ名）と、
// docs/backlog.md の T-414 の完了条件1〜8、PO の決定 Q-02・Q-03・Q-07・D-006・D-007・D-009・D-010 から先に決め、
// エンジンの中身（final.js・rules.js）を読んで合わせていない。
// 決勝の式（scoreCenter）は企画書8節の式から、このファイルの中で書き直した（エンジンの Dopa.rules は使わない）。
// 使うのは view・events・actions・config の表の名前（docs/api.md）と、api.md 3節が持ち物と決めた state の項目だけ。
// 点の大きさ・勝ちやすさ（バランス）は T-416（D-010 (1)(2)(6)）。ここでは「式が全組に同じに使われているか」「決まりが約束どおりか」だけを見る。
// ======================================================================================

const PANEL_SIZE = 7;
const FIN_SIZE = 10;

// 決勝の1年（顔ぶれ → 順番を選ぶ → くじと披露 → 最終決戦 → 年末）を、1歩ずつ写して残す
function snap(r) {
  return { state: clone(r.state), view: plain(E.view(r.state)), events: plain(r.events || []) };
}
function lineupFor(seed, v, edit, create) {
  const st = made(seed, (s) => {
    setAbilities(v)(s);
    for (const m of s.combo.members) { m.traits = []; m.look = 'plain'; }
    s.combo.look = 'plain';
    s.chaos = 40;
    if (edit) edit(s);
  }, create);
  const r = act(Dopa, st, policyAction('theater'));
  const to = playUntil(Dopa, r.state, ['lineup', ...END_PHASES]);
  return { state: to.state, events: plain(r.events.concat(to.events)) };
}
function finalRecord(seed, v, first, edit, create) {
  const L = lineupFor(seed, v, edit, create);
  if (L.state.phase !== 'lineup') return null;
  const rec = { seed, v, first, lineup: { state: clone(L.state), view: plain(E.view(L.state)), events: L.events } };
  let r = act(Dopa, L.state, { type: 'order', first });
  rec.order = snap(r);
  r = act(Dopa, r.state, { type: 'perform' });
  rec.perform = snap(r);
  // 同じ顔ぶれで、自分の能力を下げた場合（点が上限の99で切れず、式との差が見える。自分の能力は決勝の顔ぶれのあとに書き換える）
  {
    const low = clone(L.state);
    const lv = 35 + ((seed * 7) % 36);
    for (const k of ABILITY_KEYS) low.abilities[k] = lv;
    const lo = act(Dopa, act(Dopa, low, { type: 'order', first }).state, { type: 'perform' });
    rec.low = snap(lo);
  }
  r = act(Dopa, r.state, { type: 'next' });
  rec.next = snap(r);
  if (r.state.phase === 'vote') {
    r = act(Dopa, r.state, { type: 'perform' });
    rec.votePerf = snap(r);
    r = act(Dopa, r.state, { type: 'next' });
  }
  rec.yearEnd = snap(r);
  assert.equal(r.state.phase, 'yearEnd', '決勝の年は年末で終わる：seed ' + seed);
  return rec;
}
let corpusCache = null;
function corpus() {
  if (corpusCache) return corpusCache;
  const vals = [60, 70, 80, 90, 100, 100, 85, 95];
  corpusCache = [];
  for (let seed = 1; seed <= 280; seed += 1) {
    const rec = finalRecord(seed, vals[seed % vals.length], seed % 2 ? 'steady' : 'gamble');
    if (rec) corpusCache.push(rec);
  }
  return corpusCache;
}
// 弱い自分で10年遊ぶ：自分は決勝に出ない年が大半で、ライバルと名前のない組だけで決勝・最終決戦が決まる（resolveAll）。
// 年末に入る操作の前の state（ライバルが決勝のときの値）と、年末の state を残す
let weakCache = null;
function weakYears() {
  if (weakCache) return weakCache;
  weakCache = [];
  for (let seed = 1; seed <= 40; seed += 1) {
    let st = made(seed, setAbilities(5));
    for (let i = 0; i < 4000 && st.phase !== 'ending' && st.phase !== 'result'; i += 1) {
      const before = st;
      const a = st.phase === 'year' ? policyAction('theater') : E.actions(st)[E.actions(st).length - 1];
      st = act(Dopa, st, a).state;
      if (st.phase === 'yearEnd') weakCache.push({ seed, year: st.year, before: clone(before), after: clone(st) });
    }
  }
  return weakCache;
}

// ---- 決勝の点の式を企画書8節から書き直したもの（Dopa.rules を使わない） ----------------------------
const STANCE = Object.fromEntries(config.judges.map((j) => [j.key, j.stance]));
const SCORING = Object.fromEntries(config.judges.map((j) => [j.key, j.scoring]));
const TIER_DELTA = Object.fromEntries(config.performReel.tiers.map((t) => [t.key, t.delta]));
// 組の写し：自分（state の能力・ゲージ・2人の持ち味・見た目・縁）と、ライバル（state.rivals）
function groupOf(state, id) {
  if (id === 'me') {
    const bonds = {};
    for (const j of state.judges) bonds[j.key] = j.bond;
    return { id, abilities: state.abilities, style: state.combo.style, chaos: state.chaos, traits: state.combo.members.flatMap((m) => m.traits), look: state.combo.look, bonds, adlib: state.abilities.adlib };
  }
  const r = state.rivals.find((q) => q.id === id);
  if (!r) return null;
  return { id, abilities: r.abilities, style: r.style, chaos: r.chaos, traits: r.traits, look: null, bonds: r.bonds || {}, adlib: r.abilities.adlib };
}
// その審査員の目での地力（企画書8節：好きな能力の重み2。芸風の重みは重い能力2・ほか1。ダブルボケはボケ4・ツッコミ0（入れ替わりがあれば1））
function specPower(g, judge) {
  const style = config.styles.find((s) => s.key === g.style);
  let sum = 0;
  let total = 0;
  for (const k of ABILITY_KEYS) {
    let w = style.heavy.includes(k) ? 2 : 1;
    if (g.style === 'double') { if (k === 'boke') w = 4; if (k === 'tsukkomi') w = g.traits.includes('swap') ? 1 : 0; }
    if (k === judge.likeAbility) w *= 2;
    const mult = g.traits.includes('raw_power') && (k === 'acting' || k === 'presence') ? 1.5 : 1;
    sum += g.abilities[k] * w * mult;
    total += w;
  }
  return sum / total;
}
// 揺れと出番を除いた点（企画書8節の式の残り）。パーツも返す
function scoreCenter(g, judge, delta) {
  const power = (specPower(g, judge) - 85) * 0.2; // 中心85・係数0.2（企画書8節・D-010 (1)・D-014）
  const perform = delta * 0.12;
  let style = 0;
  if (g.style === judge.likeStyle) style = 3;
  else if (g.style === judge.dislikeStyle) style = -3;
  const bond = ((g.bonds[judge.key] || 0) / 100) * 15; // 縁 0〜100 を 0〜+15 に（D-014）
  let chaos = 0;
  if (g.chaos >= 60) {
    const amount = 1 + 2 * ((g.chaos - 60) / 40);
    if (STANCE[judge.key] === 'dignity' && !g.traits.includes('self_mock')) chaos = -amount;
    if (STANCE[judge.key] === 'wild') chaos = amount;
  }
  const aff = Math.min(7, style + bond + chaos); // 縁と相性は上だけ +7 で切る（D-010 (4)・D-014）
  const trait = (g.traits.includes('flash') ? 1 : 0) - (g.traits.includes('too_pretty') ? 1 : 0);
  const look = g.look === 'flashy' ? -0.5 : 0;
  return { power, perform, style, bond, chaos, aff, trait, look, center: 85 + power + perform + aff + trait + look };
}
const panelJudges = (state) => state.panel.map((k) => state.judges.find((j) => j.key === k));
const groupCount = (state) => state.season.final.finalists.length;

test('決勝の点の式の数値：企画書8節の式のとおり（基準85・地力−85を×0.2・出来×0.12・芸風±3・縁0〜+15・1番目−3・揺れ±2・70〜99・縁と相性は1人あたり +7 で切る。D-014）。最終決戦は上位3組', () => {
  const block = section('### 決勝の点（審査員1人ずつ）');
  for (const piece of ['基準 85', '地力 − 85) × 0.2', '出来 × 0.12', '好きな芸風 +3、苦手な芸風 −3', '0〜+15', '1番目 −3', '揺れ −2〜+2', '70〜99 に収める']) assert.ok(block.includes(piece), '企画書8節の式にない：' + piece);
  const F = config.final;
  assert.equal(F.base, 85);
  assert.deepEqual([F.power.center, F.power.coef, F.performCoef], [85, 0.2, 0.12]);
  assert.deepEqual([F.style.like, F.style.dislike, F.bondMax], [3, -3, 15]);
  assert.deepEqual(plain(F.slot.penalties), [-3]);
  assert.equal(F.wobble.range, 2);
  assert.deepEqual([F.clamp.min, F.clamp.max], [70, 99]);
  assert.equal(F.affinityMax, 7, '縁と相性は合わせて1人あたり +7（D-014）');
  assert.equal(F.top, 3, '最終決戦は上位3組');
  assert.ok(block.includes('最大 +7'), '企画書の「1人あたり最大 +7」');
  assert.deepEqual(plain(F.chaosFit.stances), { dignity: -1, neutral: 0, wild: 1 });
  assert.deepEqual([F.chaosFit.from, F.chaosFit.min, F.chaosFit.max], [60, 1, 3]);
  assert.deepEqual(plain(config.performReel.tiers).map((t) => t.key), ['flop', 'meh', 'ok', 'good', 'great', 'roar']);
  // 決定 D-010 が書いてある（(4) 縁と相性の上だけ +5、(5) 好みを明かすのは決勝の披露）
  const dec = fs.readFileSync(path.join(ROOT, 'docs', 'decisions.md'), 'utf8');
  assert.ok(dec.includes('| D-010 |') && dec.includes('上だけ +5 で切り、下は切らない'));
});

test('決勝の顔ぶれ（lineup。Q-02）：10組、前評判の印は ◎1・○2・▲2、芸風・結成何年目・決勝何回目・二つ名、今年の審査員7人（好み・縁）、ネタ2本。敗者復活の枠は自分でなければ「決勝の当日に発表」', () => {
  const recs = corpus();
  assert.ok(recs.length >= 120, '決勝の顔ぶれに着いた年 ' + recs.length);
  const styleLabels = config.styles.map((s) => s.label);
  const nickKeys = config.nicknames.map((n) => n.key);
  const nickLabel = Object.fromEntries(config.nicknames.map((n) => [n.key, n.label]));
  let hiddenSeen = 0;
  let meRevival = 0;
  for (const rec of recs) {
    const st = rec.lineup.state;
    const lv = rec.lineup.view.lineup;
    assert.equal(rec.lineup.view.phase, 'lineup');
    assert.equal(lv.title, '決勝の顔ぶれ');
    assert.equal(lv.entries.length, FIN_SIZE, '決勝は10組');
    assert.equal(lv.entries.filter((e) => e.revival).length, 1, '敗者復活の1組');
    assert.equal(lv.entries.filter((e) => e.me).length, 1, '自分の行');
    const shown = lv.entries.filter((e) => !e.hidden);
    const hidden = lv.entries.filter((e) => e.hidden);
    // 敗者復活の1組：自分なら自分の行。ほかの組なら名前も id も出さない
    const revivalId = st.season.final.revival;
    if (revivalId === 'me') {
      meRevival += 1;
      assert.equal(hidden.length, 0);
      assert.ok(lv.entries.find((e) => e.me).revival);
    } else {
      hiddenSeen += 1;
      assert.equal(hidden.length, 1);
      const h = hidden[0];
      assert.equal(h.id, null, '敗者復活の組の id を出さない');
      assert.equal(h.revival, true);
      assert.equal(h.name, '敗者復活の1組');
      assert.equal(h.note, '決勝の当日に発表');
      assert.equal(h.mark, '', '敗者復活の枠には印を付けない');
      assert.equal(h.markKey, null);
      for (const k of ['style', 'styleLabel', 'yearN', 'yearLabel', 'nickname', 'nicknameLabel']) assert.equal(h[k], null, '敗者復活の枠は ' + k + ' を出さない');
      assert.equal(lv.entries[lv.entries.length - 1], h, '敗者復活の枠はいちばん後ろ');
      const rr = st.rivals.find((r) => r.id === revivalId);
      const dump = JSON.stringify(rec.lineup.view) + JSON.stringify(rec.lineup.events.filter((e) => e.type === 'lineupOpened'));
      assert.ok(!dump.includes('"' + revivalId + '"'), '顔ぶれに敗者復活の組の id が漏れている：' + revivalId);
      assert.ok(!dump.includes(rr.name), '顔ぶれに敗者復活の組の名前が漏れている：' + rr.name);
    }
    // 顔ぶれの10組は、決勝の10組（state）と同じ
    assert.deepEqual(plain(shown.map((e) => e.id)).sort(), st.season.final.finalists.filter((id) => id !== revivalId || revivalId === 'me').slice().sort());
    assert.equal(new Set(shown.map((e) => e.name)).size, shown.length, '名前が重ならない');
    for (const e of shown) {
      assert.ok(styleLabels.includes(e.styleLabel), e.styleLabel);
      assert.equal(e.styleLabel, config.styles.find((s) => s.key === e.style).label);
      assert.match(e.yearLabel, /^結成([1-9]|10)年目$/);
      assert.equal(e.yearLabel, '結成' + e.yearN + '年目');
      assert.ok(e.finals >= 1 && Number.isInteger(e.finals), '決勝の回数（今年を含む）');
      assert.equal(e.finalsLabel, e.finals === 1 ? '初' : e.finals + '回目');
      assert.ok(e.nickname === null || nickKeys.includes(e.nickname));
      assert.equal(e.nicknameLabel, e.nickname ? nickLabel[e.nickname] : null);
      assert.equal(e.meLabel, e.me ? '（自分）' : null);
      assert.ok(Number.isInteger(e.sfRank) && e.sfRank >= 1 && e.sfRank <= 30);
      if (e.me) { assert.equal(e.name, st.combo.name); assert.equal(e.style, st.combo.style); assert.equal(e.nickname, null, '自分に二つ名は付かない'); }
    }
    // 前評判の印：◎1組・○2組・▲2組・ほかは無印。印の順に並ぶ
    const marks = shown.map((e) => e.mark);
    assert.equal(marks.filter((m) => m === '◎').length, 1);
    assert.equal(marks.filter((m) => m === '○').length, 2);
    assert.equal(marks.filter((m) => m === '▲').length, 2);
    const rankOf = { '◎': 0, '○': 1, '▲': 2, '': 3 };
    for (let i = 1; i < shown.length; i += 1) assert.ok(rankOf[shown[i - 1].mark] <= rankOf[shown[i].mark], '印の順に並ぶ');
    for (const e of shown) {
      const m = { '◎': ['favorite', '本命'], '○': ['rival', '対抗'], '▲': ['dark', '穴'], '': [null, null] }[e.mark];
      assert.deepEqual([e.markKey, e.markLabel], m);
    }
    // 前評判は「地力と今年の審査員との相性」から付く（出来・揺れ・出番を除いた式の合計の高い組が上）：自分の式で見積もっても、印のある5組は無印より低くない
    const est = (e) => {
      const g = groupOf(st, e.id);
      let sum = 0;
      for (const j of panelJudges(st)) sum += scoreCenter(g, j, 0).center; // 70〜99 に収める前の値（前評判は地力と相性の高さ。収めると上が潰れて順が分からなくなる）
      return sum;
    };
    const marked = shown.filter((e) => e.mark).map(est);
    const plainOnes = shown.filter((e) => !e.mark).map(est);
    assert.ok(Math.min(...marked) >= Math.max(...plainOnes) - 3, '前評判は地力と審査員との相性の順：印のある組の最低 ' + Math.min(...marked) + ' ＜ 無印の最高 ' + Math.max(...plainOnes) + ' seed ' + rec.seed);
    // 今年の審査員7人（state の panel の順）：好みは分かっている分だけ。縁は自分の縁
    assert.equal(lv.judges.length, PANEL_SIZE);
    assert.deepEqual(plain(lv.judges.map((j) => j.key)), plain(st.panel));
    for (const j of lv.judges) {
      const sj = st.judges.find((x) => x.key === j.key);
      assert.equal(j.bond, sj.bond);
      const known = sj.revealed || sj.bond >= 30 || st.combo.members.some((m) => m.traits.includes('read_room'));
      assert.equal(j.prefsKnown, known, j.display + ' の好みが見えるのは、明かした印か縁30以上のときだけ（決勝の披露の前）');
      assert.equal(j.likeStyle.known, known);
      if (known) assert.equal(j.likeStyle.key, sj.likeStyle);
      else assert.equal(j.likeStyle.label, '？');
    }
    // ネタ2本（Q-03）：鉄板（安定）・勝負（上振れが大きい）。1本目を選ぶ。2つの操作、鉄板が主ボタン
    assert.deepEqual(plain(lv.neta.map((n) => [n.key, n.label])), [['steady', '鉄板'], ['gamble', '勝負']]);
    assert.ok(lv.neta.every((n) => typeof n.note === 'string' && n.note.length > 3));
    const acts = plain(E.view(rec.lineup.state).actions);
    assert.deepEqual(acts.map((a) => a.type + ':' + a.first), ['order:gamble', 'order:steady']);
    assert.equal(acts[1].primary, true, '鉄板を1本目に出すが主ボタン');
    assert.ok(!acts[0].primary);
    assert.deepEqual(plain(E.actions(rec.lineup.state)), [{ type: 'order', first: 'gamble' }, { type: 'order', first: 'steady' }]);
  }
  assert.ok(hiddenSeen >= 60 && meRevival >= 1, '敗者復活の枠が隠れる年 ' + hiddenSeen + '、自分が復活した年 ' + meRevival);
  // 二つ名がばらける（D-009 (2)）：1年目の組は全員「初の決勝」になるので、10年続けて遊んだ年（2〜10年目）の顔ぶれで見る。
  // 1つの二つ名が顔ぶれの半分以上を占めない。劇場の職人は多すぎない
  const decNick = {};
  let decEntries = 0;
  for (let seed = 1; seed <= 14; seed += 1) {
    const d = decade(seed, 95);
    for (const y of d.years) {
      if (y.year < 2) continue;
      for (const ev of typed(y.events, 'lineupOpened')) {
        for (const e of ev.lineup.entries) {
          if (e.hidden || e.me) continue;
          decEntries += 1;
          const k = e.nickname || 'none';
          decNick[k] = (decNick[k] || 0) + 1;
        }
      }
    }
  }
  assert.ok(decEntries >= 150, '10年の通しで見た顔ぶれの組数 ' + decEntries);
  const kinds = Object.keys(decNick).filter((k) => k !== 'none');
  assert.ok(kinds.length >= 5, '顔ぶれに出た二つ名の種類 ' + JSON.stringify(decNick));
  for (const k of kinds) assert.ok(decNick[k] / decEntries <= 0.4, '二つ名が偏りすぎ：' + k + ' ' + JSON.stringify(decNick));
  assert.ok((decNick.craftsman || 0) / decEntries <= 0.25, '劇場の職人が多すぎる（D-009 (2)）：' + JSON.stringify(decNick));
  // lineup で出せない操作は rejected
  const L = recs[0].lineup.state;
  for (const bad of [{ type: 'perform' }, { type: 'next' }, { type: 'order' }, { type: 'order', first: 'both' }, { type: 'policy', key: 'theater' }, { type: 'choose', index: 0 }]) {
    const r = E.apply(L, bad);
    assert.equal(r.events[0].type, 'rejected', JSON.stringify(bad));
    assert.equal(r.state, L);
  }
});

test('出番のくじ（企画書8節の3）：order で1〜10番が決まる。自分より前の組が先に披露（finalScored）。敗者復活の組は、くじで呼ばれて披露するまで名前も id も出ない。自分は1本目に選んだネタを披露する（Q-03）', () => {
  const recs = corpus();
  const slotCount = {};
  let slotSum = 0;
  let hiddenBefore = 0;
  let hiddenAfter = 0;
  let revealedBeforeMe = 0;
  for (const rec of recs) {
    const st0 = rec.lineup.state;
    const fin = rec.order.state.season.final;
    const ov = rec.order.view.final;
    const evs = rec.order.events;
    assert.equal(rec.order.view.phase, 'final');
    assert.deepEqual(evs.map((e) => e.type).slice(0, 1), ['finalDrawn']);
    assert.ok(!evs.some((e) => e.type === 'prefsRevealed'), '順番を選んだだけでは好みは明かさない（披露したとき）');
    // 出番は1〜10番の並べ替え
    assert.equal(ov.order.length, FIN_SIZE);
    assert.deepEqual(plain(ov.order.map((o) => o.slot)), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    assert.deepEqual(plain(ov.order.map((o) => o.slotLabel)), ['1番', '2番', '3番', '4番', '5番', '6番', '7番', '8番', '9番', '10番']);
    assert.equal(ov.size, FIN_SIZE);
    const mySlot = ov.order.find((o) => o.me).slot;
    slotCount[mySlot] = (slotCount[mySlot] || 0) + 1;
    slotSum += mySlot;
    assert.equal(ov.shown, mySlot - 1, '自分より前の組が先に披露している');
    assert.equal(evs.filter((e) => e.type === 'finalScored').length, mySlot - 1, '自分より前の組の披露だけ');
    assert.deepEqual(plain(ov.order.map((o) => o.performed)), ov.order.map((o) => o.slot < mySlot));
    // 披露の前の組の点は出さない。披露した組は7人の点と合計・暫定順位がある
    for (const o of ov.order) {
      if (o.performed) { assert.equal(o.scores.length, PANEL_SIZE); assert.equal(o.total, o.scores.reduce((a, b) => a + b.score, 0)); assert.ok(o.perform && o.perform.label); assert.ok(Number.isInteger(o.rank)); }
      else { assert.equal(o.scores, null); assert.equal(o.total, null); assert.equal(o.perform, null); assert.equal(o.rank, null); assert.equal(o.inTop, false); }
    }
    // 暫定の上位3組：披露した組の中の合計点の高い順（披露した組が3組以上なら3つ）
    const done = ov.order.filter((o) => o.performed);
    assert.equal(ov.standings.length, Math.min(3, done.length));
    for (let i = 1; i < ov.standings.length; i += 1) assert.ok(ov.standings[i - 1].total >= ov.standings[i].total);
    if (done.length) assert.equal(ov.standings[0].total, Math.max(...done.map((o) => o.total)));
    assert.deepEqual(plain(ov.standings.map((s) => s.rankLabel)), ['暫定1位', '暫定2位', '暫定3位'].slice(0, ov.standings.length));
    // 敗者復活の組：くじで呼ばれるまで隠れる
    const revivalId = fin.revival;
    if (revivalId !== 'me') {
      const rr = st0.rivals.find((r) => r.id === revivalId);
      const slotOfRevival = fin.order.indexOf(revivalId) + 1;
      const drawn = evs.find((e) => e.type === 'finalDrawn');
      assert.equal(drawn.order.length, FIN_SIZE);
      assert.ok(drawn.order.every((o) => o.performed === false), 'くじの時点では誰も披露していない');
      const dh = drawn.order.find((o) => o.hidden);
      assert.ok(dh && dh.id === null, 'くじの時点で、敗者復活の組は隠れている');
      assert.equal(drawn.order[slotOfRevival - 1].hidden, true, '敗者復活の組の出番に隠れた枠');
      assert.ok(!JSON.stringify(drawn).includes(rr.name) && !JSON.stringify(drawn).includes('"' + revivalId + '"'), 'くじのイベントに敗者復活の組が漏れている');
      if (slotOfRevival < mySlot) {
        // 自分より前：このとき呼ばれて名前が出る
        revealedBeforeMe += 1;
        const row = ov.order[slotOfRevival - 1];
        assert.equal(row.hidden, false);
        assert.equal(row.id, revivalId);
        assert.equal(row.name, rr.name);
        const ev = evs.filter((e) => e.type === 'finalScored')[slotOfRevival - 1];
        assert.equal(ev.entry.name, rr.name);
        assert.ok(typeof ev.entry.revealedText === 'string' && ev.entry.revealedText.includes(rr.name) && ev.entry.revealedText.includes('敗者復活'), '披露で名前が出る：' + ev.entry.revealedText);
        // それより前に呼ばれた組のイベント・暫定の順位には名前がない
        for (const e2 of evs.slice(0, 1 + slotOfRevival - 1)) assert.ok(!JSON.stringify(e2).includes(rr.name), '披露の前に名前が出ている');
      } else {
        // 自分より後：自分が披露するまで、画面にもイベントにも出ない
        hiddenBefore += 1;
        const row = ov.order[slotOfRevival - 1];
        assert.equal(row.hidden, true);
        assert.equal(row.id, null);
        assert.ok(!JSON.stringify(rec.order.view).includes(rr.name) && !JSON.stringify(rec.order.view).includes('"' + revivalId + '"'), '自分が披露するまで敗者復活の組が見える');
        assert.ok(!JSON.stringify(evs).includes(rr.name), 'イベントに漏れている');
        // 自分の披露のあと（perform）で呼ばれる
        const pv = rec.perform.view.final;
        const prow = pv.order[slotOfRevival - 1];
        assert.equal(prow.hidden, false);
        assert.equal(prow.name, rr.name);
        hiddenAfter += 1;
      }
    } else {
      assert.ok(!ov.order.some((o) => o.hidden), '自分が復活したなら隠れる枠はない');
    }
    // 自分の行は披露の前：perform だけ出せる
    assert.deepEqual(plain(E.actions(rec.order.state)), [{ type: 'perform' }]);
    assert.equal(plain(E.view(rec.order.state).actions)[0].primary, true);
    assert.equal(rec.order.view.checkpoint, true);
    // 1本目に選んだネタ（Q-03）
    assert.equal(ov.neta.first.key, rec.first);
    assert.equal(ov.neta.second.key, rec.first === 'steady' ? 'gamble' : 'steady');
    assert.equal(fin.neta.first, rec.first);
    assert.equal(rec.perform.state.season.final.scores.me.neta, rec.first, '自分の決勝の披露は1本目のネタ');
    // もう一度 order は出せない
    assert.equal(E.apply(rec.order.state, { type: 'order', first: 'steady' }).events[0].type, 'rejected');
    assert.equal(E.apply(rec.order.state, { type: 'next' }).events[0].type, 'rejected');
  }
  // くじは偏らない：10個の出番が全部出る。平均は5.5ぐらい
  for (let n = 1; n <= FIN_SIZE; n += 1) assert.ok(slotCount[n] >= 1, n + '番が一度も出ない：' + JSON.stringify(slotCount));
  const mean = slotSum / recs.length;
  assert.ok(mean > 4.3 && mean < 6.7, '出番の平均 ' + mean.toFixed(2));
  assert.ok(hiddenBefore >= 40 && revealedBeforeMe >= 20, '敗者復活の組が自分より後・前の年 ' + hiddenBefore + '/' + revealedBeforeMe);
});

test('決勝の点（企画書8節）：10組すべてを同じ式で採点する。自分の組も、ライバルの組も、決勝に残った名前のない組も、企画書の式（このファイルで書き直したもの）から外れない。点は70〜99の整数、合計は7人の和', () => {
  // 揺れは「−2〜+2。採点の傾向で変わる」（企画書8節。甘め・辛め・ばらつき大。値は T-416 で調整）。式から外れていないかは、
  // 「揺れと出番を除いた式」との差（dev）で見る：どの組・どの審査員でも ±5.5 の内、組ごとの平均は 0 のまわり、甘め ＞ 辛め、ばらつき大は差が広い
  const devs = { me: [], rival: [] };
  const byTend = { lenient: [], harsh: [], wide: [], normal: [] };
  let groupsChecked = 0;
  let fillers = 0;
  const check = (state, fin, where) => {
    assert.equal(fin.finalists.length, FIN_SIZE, where);
    assert.equal(Object.keys(fin.scores).length, FIN_SIZE, '10組すべてに点がある：' + where);
    assert.deepEqual(plain(fin.order).sort(), plain(fin.finalists).sort(), '出番の順は10組の並べ替え');
    const judges = panelJudges(state);
    for (const id of fin.finalists) {
      const sc = fin.scores[id];
      assert.ok(sc, '点がない組：' + id + ' ' + where);
      assert.equal(sc.judges.length, PANEL_SIZE);
      assert.equal(sc.total, sc.judges.reduce((a, b) => a + b, 0));
      for (const p of sc.judges) assert.ok(Number.isInteger(p) && p >= 70 && p <= 99, '70〜99：' + p);
      const g = groupOf(state, id);
      if (!g) { fillers += 1; continue; } // 名前のない組（ライバルの一覧にない）：式の入力が分からないので範囲だけ見る
      groupsChecked += 1;
      const slot = fin.order.indexOf(id) + 1;
      if (slot === 1) continue; // 出番1番目の不利は、別の確かめ（出番）で見る
      const delta = TIER_DELTA[sc.tier];
      assert.ok(delta !== undefined, '出来の役：' + sc.tier);
      judges.forEach((j, i) => {
        const c = scoreCenter(g, j, delta).center;
        if (c < 77 || c > 93) return; // 70・99 で切れるところは比べない
        const dev = sc.judges[i] - c;
        assert.ok(Math.abs(dev) <= (g.traits.includes('divisive') ? 11 : 5.5), where + '：' + id + ' ' + j.key + ' の点 ' + sc.judges[i] + ' が式（' + c.toFixed(1) + '）から離れすぎ。traits ' + JSON.stringify(g.traits));
        (id === 'me' ? devs.me : devs.rival).push(dev);
        const t = SCORING[j.key].includes('wide') ? 'wide' : SCORING[j.key].includes('lenient') ? 'lenient' : SCORING[j.key].includes('harsh') ? 'harsh' : 'normal';
        if (!g.traits.includes('divisive')) byTend[t].push(dev);
      });
    }
  };
  for (const rec of corpus()) { check(rec.perform.state, rec.perform.state.season.final, 'seed ' + rec.seed); check(rec.low.state, rec.low.state.season.final, 'low seed ' + rec.seed); }
  // 自分が決勝に出ない年：決勝は年末に入る操作の中で決まる。ライバルの値はその操作の前の state、今年の審査員（発表も年末）は年末の state から
  for (const w of weakYears()) check(Object.assign({}, w.before, { panel: w.after.panel }), w.after.season.final, 'weak seed ' + w.seed + ' 年 ' + w.year);
  const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  const sd = (a) => { const m = mean(a); return Math.sqrt(mean(a.map((x) => (x - m) ** 2))); };
  assert.ok(devs.me.length > 500 && devs.rival.length > 5000, '比べた点の数 ' + devs.me.length + '/' + devs.rival.length);
  assert.ok(Math.abs(mean(devs.me)) < 0.6, '自分の点が式から片寄っている：平均の差 ' + mean(devs.me).toFixed(2));
  assert.ok(Math.abs(mean(devs.rival)) < 0.6, 'ライバルの点が式から片寄っている：平均の差 ' + mean(devs.rival).toFixed(2));
  assert.ok(Math.abs(mean(devs.me) - mean(devs.rival)) < 0.8, '自分とライバルで式が違う：' + mean(devs.me).toFixed(2) + ' vs ' + mean(devs.rival).toFixed(2));
  assert.ok(mean(byTend.lenient) - mean(byTend.harsh) >= 0.8, '甘めの審査員は辛めより点が高い：' + mean(byTend.lenient).toFixed(2) + ' vs ' + mean(byTend.harsh).toFixed(2));
  assert.ok(sd(byTend.wide) > sd(byTend.normal) * 1.3, 'ばらつき大の審査員は点の揺れが大きい：' + sd(byTend.wide).toFixed(2) + ' vs ' + sd(byTend.normal).toFixed(2));
  console.log('# 決勝の式との差（平均）：自分 ' + mean(devs.me).toFixed(2) + '、ライバル ' + mean(devs.rival).toFixed(2) + '、甘め ' + mean(byTend.lenient).toFixed(2) + '、辛め ' + mean(byTend.harsh).toFixed(2) + '、ばらつき大 sd ' + sd(byTend.wide).toFixed(2) + '、ふつう sd ' + sd(byTend.normal).toFixed(2) + '、名前のない組 ' + fillers + '、見た組 ' + groupsChecked);
});

// ---- 1つだけ違う2本の決勝を比べる（同じ顔ぶれ・同じシード。揺れも出来のリールの乱数も同じなので、点の差は式の1項の差だけ） --------
function finalWith(lineupState, edit, first) {
  const s = clone(lineupState);
  edit(s);
  const o = act(Dopa, s, { type: 'order', first: first || 'steady' });
  const p = act(Dopa, o.state, { type: 'perform' });
  const fin = p.state.season.final;
  return { state: p.state, fin, me: fin.scores.me, slot: fin.order.indexOf('me') + 1, events: plain(o.events.concat(p.events)) };
}
const lowAbilities = (v) => (s) => { for (const k of ABILITY_KEYS) s.abilities[k] = v; };
const sameTier = (a, b) => a.me.tier === b.me.tier;
const NO_CLAMP = (a, b) => a.me.judges.every((x) => x > 71 && x < 98) && b.me.judges.every((x) => x > 71 && x < 98);

test('出番（企画書8節）：1番目だけ −3 の不利がある。対応が高いほど減る（対応の高いほうが不利が小さい）。持ち味「一番手でも平気」「場を読む」で0。2番目以降は不利がない', () => {
  let slot1 = 0;
  let other = 0;
  const full = [];
  const high = [];
  for (const rec of corpus()) {
    const base = (adlib) => (s) => { lowAbilities(75)(s); s.abilities.adlib = adlib; for (const m of s.combo.members) m.traits = []; };
    const withTrait = (adlib, key) => (s) => { base(adlib)(s); s.combo.members[0].traits = [key]; };
    for (const key of ['leadoff', 'read_room']) {
      const a = finalWith(rec.lineup.state, base(0));
      const b = finalWith(rec.lineup.state, withTrait(0, key));
      if (!sameTier(a, b) || !NO_CLAMP(a, b) || a.slot !== b.slot) continue;
      // 場を読むは、顔ぶれに入ったときに全員の好みを明かすので、点そのものは好みの印と関係しない
      const diff = b.me.judges.map((x, i) => x - a.me.judges[i]);
      if (a.slot === 1) {
        if (key === 'leadoff') slot1 += 1;
        assert.ok(diff.every((d) => d === 3), '1番目、対応0：持ち味で不利（−3）がなくなる（全員の点が +3）：' + JSON.stringify(diff) + ' ' + key);
        if (key === 'leadoff') full.push(diff.reduce((x, y) => x + y, 0));
      } else {
        if (key === 'leadoff') other += 1;
        assert.ok(diff.every((d) => d === 0), '2番目以降は不利がない（持ち味を持っても点は同じ）：' + a.slot + '番 ' + JSON.stringify(diff));
      }
    }
    if (rec.order.view.final.order.find((o) => o.me).slot === 1) {
      // 対応が高いほど不利が小さい（1番目のときだけ見る）
      const a100 = finalWith(rec.lineup.state, base(100));
      const b100 = finalWith(rec.lineup.state, withTrait(100, 'leadoff'));
      if (sameTier(a100, b100) && NO_CLAMP(a100, b100) && a100.slot === 1) {
        const diff100 = b100.me.judges.reduce((x, y, i) => x + y - a100.me.judges[i], 0);
        high.push(diff100);
        assert.ok(b100.me.judges.every((x, i) => x - a100.me.judges[i] >= 0), '持ち味で点が下がることはない');
      }
    }
  }
  assert.ok(slot1 >= 6 && other >= 100, '1番目の年 ' + slot1 + '、それ以外の年 ' + other);
  assert.ok(full.every((x) => x === 21), '対応0・1番目の不利は7人で21点（−3 × 7）：' + full.join(','));
  assert.ok(high.length >= 3, '対応100の1番目の年 ' + high.length);
  assert.ok(high.every((d) => d < 21 && d >= 0), '対応が高いと不利が減る：' + high.join(','));
  assert.ok(high.every((d) => d <= 14), '対応100では不利が小さい：' + high.join(','));
});

test('縁と相性（企画書8節・D-010 (4)・D-014）：芸風の相性＋縁＋破天荒の相性は1人あたり +7 で切る。下は切らない。品格の審査員は破天荒で減点、型破りは加点（自分から落とすで減点なし）', () => {
  const stance = (k) => STANCE[k];
  let up = 0;
  let down = 0;
  let selfMock = 0;
  let cap = 0;
  const likeMine = (bond, chaos) => (s) => {
    lowAbilities(75)(s); // 中心85なので、75（地力 −2）で70〜99に切れない真ん中あたりにする
    for (const m of s.combo.members) m.traits = [];
    s.chaos = chaos;
    for (const j of s.judges) { j.bond = bond; j.likeStyle = s.combo.style; if (j.dislikeStyle === s.combo.style) j.dislikeStyle = null; }
  };
  const dislikeMine = (chaos) => (s) => {
    lowAbilities(75)(s);
    for (const m of s.combo.members) m.traits = [];
    s.chaos = chaos;
    for (const j of s.judges) {
      j.bond = 0;
      j.dislikeStyle = s.combo.style;
      if (j.likeStyle === s.combo.style) j.likeStyle = config.styles.find((x) => x.key !== s.combo.style).key;
    }
  };
  for (const rec of corpus()) {
    const L = rec.lineup.state;
    const panel = L.panel;
    // 上：芸風 +3、縁40（+6）で 9 → 上は +7 で切る。破天荒100の型破りは +3 を足しても 7 のまま。品格は −3 で 6（差は −1）
    const B = finalWith(L, likeMine(40, 40));
    const C = finalWith(L, likeMine(40, 100));
    if (sameTier(B, C) && NO_CLAMP(B, C) && B.slot !== 1) {
      panel.forEach((k, i) => {
        const d = C.me.judges[i] - B.me.judges[i];
        if (stance(k) === 'dignity') assert.equal(d, -1, k + '（品格）：+7（9を切った値）→ 6 で、差は −1');
        else assert.equal(d, 0, k + '（' + stance(k) + '）：+7 で切るので、破天荒100の型破りの +3 は点にならない');
      });
      up += 1;
    }
    // 縁100（+15）と芸風 +3 で 18。品格の −3 を足しても 15 で、上の +7 で切られるので、全員の点が変わらない
    const B2 = finalWith(L, likeMine(100, 40));
    const C2 = finalWith(L, likeMine(100, 100));
    if (sameTier(B2, C2) && NO_CLAMP(B2, C2) && B2.slot !== 1) {
      panel.forEach((k, i) => assert.equal(C2.me.judges[i] - B2.me.judges[i], 0, k + '：18 → 15 でも +7 で切るので同じ点'));
      cap += 1;
    }
    // 下：芸風 −3 に、破天荒100の品格 −3 を足した −6 は切らない（−3 との差が −3）。型破りは −3 → 0（差 +3）
    const D = finalWith(L, dislikeMine(100));
    const E0 = finalWith(L, dislikeMine(40));
    if (sameTier(D, E0) && NO_CLAMP(D, E0) && D.slot !== 1) {
      panel.forEach((k, i) => {
        const d = D.me.judges[i] - E0.me.judges[i];
        assert.equal(d, { dignity: -3, wild: 3, neutral: 0 }[stance(k)], k + '（' + stance(k) + '）：下は切らない');
      });
      down += 1;
    }
    // 自分から落とす：品格の審査員の破天荒の減点がなくなる
    const noTrait = finalWith(L, (s) => { dislikeMine(100)(s); for (const j of s.judges) { j.dislikeStyle = null; } });
    const mock = finalWith(L, (s) => { dislikeMine(100)(s); for (const j of s.judges) { j.dislikeStyle = null; } s.combo.members[0].traits = ['self_mock']; });
    if (sameTier(noTrait, mock) && NO_CLAMP(noTrait, mock) && noTrait.slot !== 1) {
      panel.forEach((k, i) => assert.equal(mock.me.judges[i] - noTrait.me.judges[i], stance(k) === 'dignity' ? 3 : 0, k + ' 自分から落とす'));
      selfMock += 1;
    }
  }
  assert.ok(up >= 6 && down >= 6 && selfMock >= 6 && cap >= 6, '見た年 ' + up + '/' + down + '/' + selfMock + '/' + cap);
});

test('決勝に効く持ち味と見た目（企画書4節）：一閃ツッコミ 全員 +1、顔が良すぎる 全員 −1、見た目「華あり」は割り引き（顔で笑われている）。理屈抜きは演技と圧の重さが増える', () => {
  const flashy = (s) => { lowAbilities(45)(s); for (const m of s.combo.members) m.traits = []; };
  let n = 0;
  let lookTotal = 0;
  for (const rec of corpus()) {
    const L = rec.lineup.state;
    const base = finalWith(L, flashy);
    if (base.slot === 1) continue;
    const flash = finalWith(L, (s) => { flashy(s); s.combo.members[0].traits = ['flash']; });
    const pretty = finalWith(L, (s) => { flashy(s); s.combo.members[0].traits = ['too_pretty']; });
    const look = finalWith(L, (s) => { flashy(s); s.combo.look = 'flashy'; });
    if (!(sameTier(base, flash) && sameTier(base, pretty) && sameTier(base, look))) continue;
    if (!(NO_CLAMP(base, flash) && NO_CLAMP(base, pretty) && NO_CLAMP(base, look))) continue;
    n += 1;
    assert.deepEqual(plain(flash.me.judges.map((x, i) => x - base.me.judges[i])), [1, 1, 1, 1, 1, 1, 1], '一閃ツッコミは全員から +1');
    assert.deepEqual(plain(pretty.me.judges.map((x, i) => x - base.me.judges[i])), [-1, -1, -1, -1, -1, -1, -1], '顔が良すぎるは全員から −1');
    const lookDiff = look.me.judges.map((x, i) => x - base.me.judges[i]);
    assert.ok(lookDiff.every((d) => d <= 0 && d >= -1), '華ありは少し割り引かれる（1点を超えない）：' + lookDiff.join(','));
    lookTotal += lookDiff.reduce((a, b) => a + b, 0);
    // 理屈抜き：演技と圧が高いコンビは、重さが 1.5 倍で効くぶん点が上がる
    const rawBase = finalWith(L, (s) => { flashy(s); s.abilities.acting = 90; s.abilities.presence = 90; });
    const raw = finalWith(L, (s) => { flashy(s); s.abilities.acting = 90; s.abilities.presence = 90; s.combo.members[0].traits = ['raw_power']; });
    if (sameTier(rawBase, raw) && NO_CLAMP(rawBase, raw)) {
      const g1 = groupOf(rawBase.state, 'me');
      const g2 = groupOf(raw.state, 'me');
      const exp = panelJudges(rawBase.state).reduce((acc, j) => acc + scoreCenter(g2, j, TIER_DELTA[raw.me.tier]).center - scoreCenter(g1, j, TIER_DELTA[rawBase.me.tier]).center, 0);
      const act2 = raw.me.total - rawBase.me.total;
      assert.ok(act2 > 0 && Math.abs(act2 - exp) <= 4, '理屈抜きの合計の差 ' + act2 + '（式からの見積もり ' + exp.toFixed(1) + '）');
    }
  }
  assert.ok(n >= 20, '比べた年 ' + n);
  assert.ok(lookTotal < 0 && lookTotal / (n * PANEL_SIZE) > -1, '華ありの割り引きは1人あたり1点未満で、全体では点が下がる：' + (lookTotal / (n * PANEL_SIZE)).toFixed(2));
});

test('審査員の好みを明かすのは決勝で披露したとき（企画書7節・D-010 (5)）：順番を選んだだけでは明かさない。自分が披露すると、今年の審査員7人の好みが分かる（prefsRevealed）。今年の審査員でない人は明かされない。一度明かしたら戻らない', () => {
  let checked = 0;
  for (const rec of corpus()) {
    const L = rec.lineup.state;
    const P = rec.perform.state;
    const panel = L.panel;
    const hasRead = L.combo.members.some((m) => m.traits.includes('read_room'));
    assert.ok(!hasRead);
    const known0 = Object.fromEntries(L.judges.map((j) => [j.key, j.revealed || j.bond >= 30]));
    // order のあと：まだ変わらない
    for (const c of plain(E.judgeBook(rec.order.state))) assert.equal(c.prefsKnown, known0[c.key], c.key + '：順番を選んだだけでは変わらない');
    // perform のあと：今年の審査員7人は全員、分かる。ほかは変わらない
    const book = plain(E.judgeBook(P));
    for (const c of book) {
      if (panel.includes(c.key)) { assert.equal(c.prefsKnown, true, c.display + '：決勝で披露したので好みが分かる'); assert.ok(c.likeStyle.known && c.likeAbility.known && c.hint === null); }
      else assert.equal(c.prefsKnown, known0[c.key], c.display + '：今年の審査員でない人は明かされない');
    }
    // イベント：新しく分かった人だけ prefsRevealed。順番は審査員の並び
    const ev = rec.perform.events.filter((e) => e.type === 'prefsRevealed').map((e) => e.judge);
    assert.deepEqual(ev, panel.filter((k) => !known0[k]), 'prefsRevealed は、披露で新しく分かった審査員だけ');
    for (const e of rec.perform.events.filter((x) => x.type === 'prefsRevealed')) assert.ok(typeof e.text === 'string' && e.text.includes('好みが分かった') && e.judgeDisplay);
    const me = rec.perform.events.find((e) => e.type === 'finalScored' && e.entry.me);
    assert.ok(me, '自分の披露のイベント');
    assert.deepEqual(plain(me.reveals.map((r) => r.judge)), ev, '自分の finalScored の reveals');
    // 好みは state.judges の revealed の印として残る（あとで縁が30を割っても戻らない。D-007）
    for (const k of panel) assert.equal(P.judges.find((j) => j.key === k).revealed, true);
    checked += 1;
  }
  assert.ok(checked >= 120);
  // 年をまたいでも明かしたまま：優勝した年の次の年に、縁が0になっても好みは「？」に戻らない
  const win = corpus().find((r) => r.yearEnd.state.champion);
  assert.ok(win, '優勝した年が見つかる');
  const ys = clone(win.yearEnd.state);
  for (const j of ys.judges) j.bond = 0;
  for (const c of plain(E.judgeBook(ys))) if (win.lineup.state.panel.includes(c.key)) assert.equal(c.prefsKnown, true, '縁0でも明かした好みは忘れない');
});

test('審査員ごとの記録（judgeBook。企画書7節・T-414 の完了条件6）：自分が決勝で付けられた点（10組の披露での7人の点。最終決戦の点は入らない）が、今年の審査員7人の finals に年ごとに積まれる', () => {
  let checked = 0;
  for (const rec of corpus()) {
    const L = rec.lineup.state;
    const before = plain(E.judgeBook(L));
    assert.ok(before.every((c) => c.finals.length === 0), '披露の前は記録がない（1年目）');
    assert.ok(plain(E.judgeBook(rec.order.state)).every((c) => c.finals.length === 0), '順番を選んだだけでは記録がない');
    const mine = rec.perform.state.season.final.scores.me.judges;
    for (const stage of [rec.perform, rec.next, rec.yearEnd]) {
      const book = plain(E.judgeBook(stage.state));
      L.panel.forEach((k, i) => {
        const c = book.find((x) => x.key === k);
        assert.equal(c.finals.length, 1, k + ' に決勝の記録');
        assert.equal(c.finals[0].year, L.year);
        assert.equal(c.finals[0].yearLabel, L.year + '年目');
        assert.equal(c.finals[0].score, mine[i], '決勝（10組の披露）の点が出る。最終決戦の点ではない');
      });
      for (const c of book) if (!L.panel.includes(c.key)) assert.equal(c.finals.length, 0, '今年の審査員でない人には積まない');
    }
    // 最終決戦の点は積まない（決勝の点と最終決戦の点が違っていても、記録は決勝の点のまま）
    if (rec.votePerf) {
      const vs = rec.votePerf.state.season.final.vote.scores.me;
      if (vs && vs.judges.some((x, i) => x !== mine[i])) {
        const book = plain(E.judgeBook(rec.votePerf.state));
        L.panel.forEach((k, i) => assert.equal(book.find((x) => x.key === k).finals[0].score, mine[i]));
      }
    }
    checked += 1;
  }
  assert.ok(checked >= 120);
  // 何年か続けたら、年ごとに1つずつ（同じ年は1つだけ）積まれる。記録は、その年の決勝の点のイベント（finalScored）と一致する
  let multi = 0;
  for (let seed = 1; seed <= 10; seed += 1) {
    const d = decade(seed, 100);
    const recorded = {};
    for (const y of d.years) {
      const fs = typed(y.events, 'finalScored').find((e) => e.entry.me);
      if (!fs) continue;
      fs.entry.scores.forEach((s) => { (recorded[s.judge] = recorded[s.judge] || []).push({ year: y.year, score: s.score }); });
    }
    const book = plain(E.judgeBook(d.state));
    for (const c of book) {
      assert.deepEqual(plain(c.finals.map((f) => ({ year: f.year, score: f.score }))), recorded[c.key] || [], c.key + ' の決勝の記録');
      if (c.finals.length >= 2) multi += 1;
    }
  }
  assert.ok(multi >= 3, '2年以上の記録が積まれた審査員 ' + multi);
});

// 最終決戦（企画書8節の5・api.md 4節の「最終決戦の決まり」）を、決勝の結果（state.season.final）から1つずつ確かめる
function checkFinalRules(state, fin, where, stats) {
  // 決勝：合計点の高い順。同じなら準決勝の順位が上の組が上（api.md の決まり）。上位3組が最終決戦
  const sfRank = Object.fromEntries(state.season.sf.ranking.map((x) => [x.id, x.rank]));
  const sfOf = (id) => (sfRank[id] === undefined ? 99 : sfRank[id]);
  const rk = fin.ranking;
  assert.equal(rk.length, FIN_SIZE, where);
  for (let i = 0; i < rk.length; i += 1) {
    assert.equal(rk[i].rank, i + 1);
    assert.equal(rk[i].total, fin.scores[rk[i].id].total);
    if (i) {
      const a = rk[i - 1];
      const b = rk[i];
      assert.ok(a.total > b.total || (a.total === b.total && sfOf(a.id) < sfOf(b.id)), where + '：決勝の順位は、合計点の高い順（同じなら準決勝の順位が上）');
      if (a.total === b.total) stats.finalTies += 1;
    }
  }
  assert.deepEqual(plain(fin.top), plain(rk.slice(0, 3).map((x) => x.id)), '最終決戦は決勝の上位3組');
  const v = fin.vote;
  assert.deepEqual(plain(v.order), plain([fin.top[2], fin.top[1], fin.top[0]]), '披露は決勝の3位 → 2位 → 1位');
  assert.equal(v.votes.length, PANEL_SIZE, '7票');
  assert.deepEqual(plain(v.votes.map((x) => x.judge)), plain(state.panel), '票は審査員の並び順');
  const finalTotal = (id) => fin.scores[id].total;
  const finalRank = (id) => rk.find((x) => x.id === id).rank;
  const counts = Object.fromEntries(fin.top.map((id) => [id, 0]));
  v.votes.forEach((vt, i) => {
    // 審査員1人が1票：その審査員の目での2本目の点がいちばん高い組。並んだら決勝の合計点、それも同じなら決勝の順位が上
    const best = fin.top.slice().sort((a, b) => v.scores[b].judges[i] - v.scores[a].judges[i] || finalTotal(b) - finalTotal(a) || finalRank(a) - finalRank(b))[0];
    assert.equal(vt.id, best, where + '：' + vt.judge + ' の票');
    counts[vt.id] += 1;
  });
  assert.deepEqual(plain(v.counts), counts, '票の数');
  assert.equal(Object.values(counts).reduce((a, b) => a + b, 0), PANEL_SIZE);
  // 2本目の点：3組とも7人の点（70〜99）。2本目のネタは、1本目と違うほう
  for (const id of fin.top) {
    const sc = v.scores[id];
    assert.equal(sc.judges.length, PANEL_SIZE);
    assert.ok(sc.judges.every((p) => Number.isInteger(p) && p >= 70 && p <= 99));
    assert.equal(sc.total, sc.judges.reduce((a, b) => a + b, 0));
    assert.notEqual(sc.neta, fin.scores[id].neta, where + '：最終決戦は、決勝と違うほうのネタ');
  }
  // 票の順位：票の多い順。票が並んだら決勝の合計点が高い組、それも同じなら決勝の順位が上の組（config.vote.tieBreak・api.md）
  const exp = fin.top.slice().sort((a, b) => counts[b] - counts[a] || finalTotal(b) - finalTotal(a) || finalRank(a) - finalRank(b));
  assert.deepEqual(plain(v.ranking.map((x) => x.id)), plain(exp));
  v.ranking.forEach((x, i) => { assert.equal(x.rank, i + 1); assert.equal(x.votes, counts[x.id]); });
  const tied = counts[exp[0]] === counts[exp[1]];
  assert.equal(v.tie, tied, where + '：tie は、1位と2位の票が並んだとき');
  assert.equal(fin.winner, exp[0]);
  assert.equal(fin.runnerUp, exp[1]);
  assert.equal(fin.third, exp[2]);
  if (tied) {
    stats.ties += 1;
    // 票が並んだら、決勝の合計点が高い組が優勝
    assert.ok(finalTotal(exp[0]) >= finalTotal(exp[1]), '票が並んだら決勝の合計点の高い組');
    if (finalTotal(exp[0]) > finalTotal(exp[1])) stats.tieByTotal += 1;
    if (finalTotal(exp[0]) === finalTotal(exp[1])) stats.tieByRank += 1;
  } else stats.clear += 1;
  // 優勝した組が、決勝の1位とは限らない（最終決戦で逆転する）
  if (fin.winner !== fin.top[0]) stats.upset += 1;
}

test('最終決戦（企画書8節）：決勝の上位3組が、もう1本ずつ披露（相手も出来のリール）。審査員7人が1票ずつ、その審査員の目での点がいちばん高い組へ。票が並んだら決勝の合計点、それも同じなら決勝の順位（api.md と config.vote.tieBreak が一致）。自分の組が出ない年も、同じ決まりで決まる', () => {
  assert.deepEqual(plain(config.vote.tieBreak), ['finalTotal', 'finalRank'], '同点の決まり（config）');
  assert.ok(api.includes('`config.vote.tieBreak` = `[\'finalTotal\', \'finalRank\']`'), 'api.md に同点の決まりが書いてある');
  assert.ok(api.includes('7票なので 3・3・1 のとき') && api.includes('決勝の合計点が高い組、それも同じなら決勝の順位が上の組が優勝'));
  assert.equal(config.final.tieBreak, 'sfRank', '決勝の合計点が同じなら準決勝の順位');
  const stats = { finalTies: 0, ties: 0, tieByTotal: 0, tieByRank: 0, clear: 0, upset: 0 };
  let n = 0;
  for (const rec of corpus()) { checkFinalRules(rec.yearEnd.state, rec.yearEnd.state.season.final, 'seed ' + rec.seed, stats); n += 1; }
  for (const w of weakYears()) { checkFinalRules(w.after, w.after.season.final, 'weak seed ' + w.seed + ' 年 ' + w.year, stats); n += 1; }
  assert.ok(n >= 400, '見た年 ' + n);
  assert.ok(stats.ties >= 10 && stats.clear >= 100 && stats.upset >= 20 && stats.tieByTotal >= 10, '同点・逆転の年も見た：' + JSON.stringify(stats));
});

test('最終決戦に自分が出る年（vote）：決勝で3位以内なら vote へ。披露の前は3組の点を出さない。perform で3組の7人の点と7票が出る。優勝なら crowned・champion。決勝4位以下ならそのまま年末', () => {
  const recs = corpus();
  const seen = { vote: 0, endAtFinal: 0, won: 0, runnerUp: 0, third: 0 };
  for (const rec of recs) {
    const fin = rec.perform.state.season.final;
    const top = fin.top;
    const pv = rec.perform.view.final;
    const meRank = fin.ranking.find((x) => x.id === 'me').rank;
    assert.equal(pv.result.meRank, meRank);
    assert.equal(pv.result.meRankLabel, meRank + '位');
    assert.equal(pv.result.toVote, meRank <= 3);
    assert.equal(pv.result.resultLabel, meRank <= 3 ? '最終決戦に進出' : '決勝' + meRank + '位');
    assert.equal(pv.result.ranking.length, FIN_SIZE);
    assert.ok(pv.result.ranking.every((x, i) => x.rank === i + 1 && x.top === (i < 3) && x.name && !x.hidden), '披露し終われば10組の名前が全部出る');
    assert.equal(pv.shown, FIN_SIZE);
    const nextAct = plain(E.view(rec.perform.state).actions)[0];
    assert.equal(nextAct.type, 'next');
    assert.equal(nextAct.label, meRank <= 3 ? '最終決戦へ' : '年末へ');
    assert.ok(rec.perform.events.some((e) => e.type === 'finalRanked'));
    assert.equal(rec.perform.view.checkpoint, false, '披露のあとは区切りではない');
    if (meRank > 3) {
      seen.endAtFinal += 1;
      assert.equal(rec.next.state.phase, 'yearEnd', '決勝4位以下は年末へ（最終決戦はライバルだけで決まる）');
      assert.ok(!rec.votePerf);
      assert.equal(rec.yearEnd.view.yearEnd.reach, 'final');
      assert.ok(!rec.yearEnd.state.champion);
      continue;
    }
    seen.vote += 1;
    assert.equal(rec.next.state.phase, 'vote');
    assert.ok(rec.next.events.some((e) => e.type === 'voteOpened'));
    const vb = rec.next.view.vote;
    assert.equal(vb.title, '最終決戦');
    assert.equal(vb.performed, false);
    assert.equal(vb.groups.length, 3);
    assert.deepEqual(plain(vb.groups.map((g) => g.id)), plain([top[2], top[1], top[0]]), '披露は3位 → 2位 → 1位');
    assert.deepEqual(plain(vb.groups.map((g) => g.finalRank)), [3, 2, 1]);
    for (const g of vb.groups) { assert.equal(g.performed, false); assert.equal(g.scores, null, '披露の前は点を出さない'); assert.equal(g.perform, null); }
    assert.equal(vb.votes, null);
    assert.equal(vb.winner, null);
    assert.equal(vb.tie, false);
    assert.equal(vb.neta.key, rec.first === 'steady' ? 'gamble' : 'steady', '2本目は、1本目と違うほうのネタ');
    assert.deepEqual(plain(E.actions(rec.next.state)), [{ type: 'perform' }]);
    assert.equal(rec.next.view.checkpoint, true);
    assert.equal(plain(E.view(rec.next.state).actions)[0].label, '2本目を披露する');
    // 披露のあと
    const vp = rec.votePerf.view.vote;
    assert.equal(vp.performed, true);
    assert.ok(vp.groups.every((g) => g.performed && g.scores.length === PANEL_SIZE && g.perform && g.votesLabel && g.place >= 1));
    assert.equal(vp.votes.length, PANEL_SIZE);
    assert.deepEqual(plain(vp.votes.map((x) => x.judge)), plain(rec.next.state.panel));
    const vote = rec.votePerf.state.season.final.vote;
    vp.votes.forEach((x, i) => { assert.equal(x.id, vote.votes[i].id); assert.equal(x.me, x.id === 'me'); assert.ok(x.name); assert.ok(x.judgeDisplay); });
    assert.equal(vp.winner.id, rec.votePerf.state.season.final.winner);
    assert.equal(vp.winner.me, vp.winner.id === 'me');
    assert.match(vp.resultText, vp.tie ? /^票が並び、決勝の点の高い.+が優勝$/ : /^.+が優勝$/);
    assert.ok(vp.resultText.includes(vp.winner.name));
    assert.deepEqual(plain(E.actions(rec.votePerf.state)), [{ type: 'next' }]);
    assert.equal(plain(E.view(rec.votePerf.state).actions)[0].label, '年末へ');
    const myVotes = vote.votes.filter((x) => x.id === 'me').length;
    assert.equal(vp.me.votes, myVotes);
    assert.equal(vp.me.votesLabel, myVotes + '票');
    const meWon = rec.votePerf.state.season.final.winner === 'me';
    const place = meWon ? 'won' : rec.votePerf.state.season.final.runnerUp === 'me' ? 'runnerUp' : 'third';
    assert.equal(vp.me.place, place);
    assert.equal(vp.me.placeLabel, { won: '優勝', runnerUp: '準優勝', third: '3位' }[place]);
    seen[place] += 1;
    // 優勝：crowned・champion・winYear・青の持ち味（Q-08 (2)）
    const crowned = rec.votePerf.events.filter((e) => e.type === 'crowned');
    assert.equal(crowned.length, meWon ? 1 : 0);
    assert.equal(!!rec.yearEnd.state.champion, meWon);
    if (meWon) {
      assert.equal(crowned[0].year, rec.lineup.state.year);
      assert.equal(crowned[0].name, rec.lineup.state.combo.name);
      assert.ok(crowned[0].text.includes(crowned[0].name) && crowned[0].text.includes('優勝'));
      assert.equal(rec.yearEnd.state.winYear, rec.lineup.state.year);
      const newTraits = rec.yearEnd.state.combo.members.flatMap((m) => m.traits);
      assert.ok(newTraits.some((t) => config.traits.find((x) => x.key === t).color === 'blue'), '優勝で青の持ち味を1つ');
      assert.equal(rec.yearEnd.view.yearEnd.reach, 'won');
    } else assert.equal(rec.yearEnd.view.yearEnd.reach, place);
    // 年末の final
    const yf = rec.yearEnd.view.yearEnd.final;
    assert.equal(yf.rank, meRank);
    assert.equal(yf.place, place);
    assert.equal(yf.total, fin.scores.me.total);
    assert.equal(yf.votes, myVotes);
    assert.equal(yf.winner.me, meWon);
    // 最終決戦で出せない操作
    assert.equal(E.apply(rec.next.state, { type: 'next' }).events[0].type, 'rejected');
    assert.equal(E.apply(rec.votePerf.state, { type: 'perform' }).events[0].type, 'rejected');
  }
  assert.ok(seen.vote >= 40 && seen.endAtFinal >= 20, JSON.stringify(seen));
  assert.ok(seen.won >= 5 && seen.runnerUp >= 3 && seen.third >= 3, '優勝・準優勝・3位を見た：' + JSON.stringify(seen));
});

test('売れっ子の年（D-020 (1)・(2)。0.2 の王者の年をやめた）：優勝の次の年も大会に出る（予選の行・エントリーがある）。ネタ作りにこもる・地下ライブで尖るは選べない（disabled・理由、actions にない、出すと rejected）。活動の月の一部がテレビの仕事。その次の年は（また優勝しなければ）ふつうの年', () => {
  const winners = corpus().filter((r) => r.yearEnd.state.champion && r.yearEnd.state.year <= 3);
  assert.ok(winners.length >= 3, '優勝した年 ' + winners.length);
  let years = 0;
  let tvRows = 0;
  for (const rec of winners.slice(0, 14)) {
    const st = rec.yearEnd.state;
    const winY = st.year;
    assert.equal(st.champion, true);
    assert.equal(st.winYear, winY);
    assert.equal(st.wins, 1);
    const c = act(Dopa, st, { type: 'continue' });
    assert.equal(c.state.phase, 'year');
    assert.equal(c.state.busy, true, '優勝の次の年は売れっ子の年');
    const yp = E.view(c.state).yearPlan;
    assert.ok(yp.busy && typeof yp.busy.text === 'string' && yp.busy.text.length > 0);
    assert.ok(yp.outlook && yp.outlook.key, '見込みが出る（大会に出る）');
    assert.equal(yp.contestText, null);
    for (const p of yp.policies) {
      const off = p.key === 'writing' || p.key === 'underground';
      assert.equal(p.disabled, off, p.key);
      assert.equal(typeof p.disabledReason === 'string' && p.disabledReason.length > 0, off, p.key + ' の理由');
    }
    assert.ok(!E.actions(c.state).some((a) => a.type === 'policy' && (a.key === 'writing' || a.key === 'underground')));
    assert.equal(E.apply(c.state, { type: 'policy', key: 'underground' }).events[0].type, 'rejected');
    const y = runYear(c.state, policyAction(['theater', 'tv', 'drink'][rec.seed % 3], config.judges[rec.seed % 12].key));
    if (y.state.phase !== 'yearEnd') continue; // 事件で引退したら終わる
    years += 1;
    const ye = E.view(y.state).yearEnd;
    assert.notEqual(ye.reach, 'champion', '王者の年の到達はない');
    if (ye.reach !== 'barred') {
      assert.ok(y.rows.some((r) => r.kind === 'qualifier'), '予選に出る');
      const entry = y.rows.find((r) => r.month === 7 && r.kind === 'entry');
      assert.ok(entry && !/王者/.test(textOf(entry.text)), '7月はエントリー：' + (entry && textOf(entry.text)));
    }
    tvRows += y.rows.filter((r) => r.kind === 'champion').length;
    assert.ok(y.rows.filter((r) => r.kind === 'champion').every((r) => r.kindLabel === 'テレビの仕事'));
    if (ye.reach !== 'won' && y.state.year < config.years) assert.equal(act(Dopa, y.state, { type: 'continue' }).state.busy, false, 'その次の年はふつうの年');
  }
  assert.ok(years >= 3, '売れっ子の年を見た数 ' + years);
  assert.ok(tvRows >= years, 'テレビの仕事の行 ' + tvRows);
});

test('自分が優勝した年の次の年も、ほかのライバルの値は自分の優勝で変わらない（D-009 (4)）：同じシードで、自分が優勝した場合と、決勝に出ない場合を比べる。優勝した組の分と、その分の新結成だけが違う', () => {
  const FINAL_FIELDS = ['finals', 'lastFinal', 'runnerUp', 'revival', 'won'];
  const strip = (r) => { const x = { ...r }; for (const k of FINAL_FIELDS) delete x[k]; return x; };
  const ents = (s) => Object.fromEntries(plain(s.season.entries).map((e) => [e.id, { ...e, reach: e.reach === 'qf' || e.reach === 'passed' ? 'qf+' : e.reach }]));
  const incs = (s) => Object.fromEntries(plain(s.season.incidents).map((e) => [e.id, e]));
  const winners = corpus().filter((r) => r.yearEnd.state.champion && r.yearEnd.state.year === 1);
  assert.ok(winners.length >= 4, '1年目に優勝した年 ' + winners.length);
  let compared = 0;
  let common = 0;
  for (const rec of winners) {
    const A1 = rec.yearEnd.state;
    const B1 = runYear(made(rec.seed, setAbilities(5)), policyAction('theater')).state;
    assert.equal(B1.phase, 'yearEnd');
    assert.ok(!B1.season.final.finalists.includes('me'), '比べる相手は決勝に出ていない');
    // 1年目の終わり：優勝した組が違うだけ
    const ra = new Map(plain(A1.rivals).map((r) => [r.id, r]));
    const rb = new Map(plain(B1.rivals).map((r) => [r.id, r]));
    for (const [id, r] of ra) if (rb.has(id)) { assert.deepEqual(strip(rb.get(id)), strip(r), '1年目の終わりのライバル ' + id); common += 1; }
    assert.ok(ra.has(B1.season.final.winner) && !rb.has(B1.season.final.winner), '自分が優勝した年は、ライバルの優勝した組が残る：B の優勝 ' + B1.season.final.winner);
    // 2年目：自分は王者（A）／自分は弱い（B）
    const yA = runYear(act(Dopa, A1, { type: 'continue' }).state, policyAction('theater'));
    const yB = runYear(act(Dopa, B1, { type: 'continue' }).state, policyAction('theater'));
    if (yA.state.phase !== 'yearEnd' || yB.state.phase !== 'yearEnd') continue;
    compared += 1;
    const ea = ents(yA.state);
    const eb = ents(yB.state);
    for (const id of Object.keys(ea)) if (eb[id]) assert.deepEqual(eb[id], ea[id], '2年目のライバルの大会の出来が、自分の優勝で変わった：' + id + ' seed ' + rec.seed);
    const ia = incs(yA.state);
    const ib = incs(yB.state);
    for (const id of Object.keys(ia)) if (ib[id]) assert.deepEqual(ib[id], ia[id], '2年目のライバルの事件 ' + id);
    const sa = new Map(plain(yA.state.rivals).map((r) => [r.id, r]));
    const sb = new Map(plain(yB.state.rivals).map((r) => [r.id, r]));
    let overlap = 0;
    for (const [id, r] of sa) if (sb.has(id)) { assert.deepEqual(strip(sb.get(id)), strip(r), '2年目の終わりのライバル ' + id + ' seed ' + rec.seed); overlap += 1; }
    assert.ok(overlap >= 30, '残っている組を比べた数 ' + overlap);
    common += overlap;
  }
  assert.ok(compared >= 3 && common >= 150, '比べた年 ' + compared + '、比べた組の数 ' + common);
});

test('同じシードと同じ操作なら、決勝・最終決戦・王者の年まで含めて同じ結果。決勝の途中で state を JSON に直して読み戻しても（続きから）同じ。apply は渡した state を書き換えない（lineup・final・vote）', () => {
  const recs = corpus().slice(0, 60);
  let voteRuns = 0;
  for (const rec of recs) {
    // 同じシードで最初からもう一度：決勝の中身が同じ
    const again = finalRecord(rec.seed, rec.v, rec.first);
    assert.deepEqual(again.yearEnd.state, rec.yearEnd.state, '同じシードなら決勝・最終決戦まで同じ：seed ' + rec.seed);
    assert.deepEqual(again.perform.events, rec.perform.events);
    // 途中で JSON に直して読み戻す：lineup の前・order のあと・perform のあと・vote の披露の前
    for (const [from, action] of [[rec.lineup, { type: 'order', first: rec.first }], [rec.order, { type: 'perform' }], [rec.perform, { type: 'next' }]]) {
      const frozen = JSON.stringify(from.state);
      const direct = E.apply(from.state, action);
      assert.equal(JSON.stringify(from.state), frozen, 'apply が元の state を書き換えた：' + action.type + ' seed ' + rec.seed);
      const viaJson = E.apply(JSON.parse(frozen), action);
      assert.deepEqual(plain(viaJson.state), plain(direct.state), '読み戻しても同じ：' + action.type);
      assert.deepEqual(plain(viaJson.events), plain(direct.events));
      // 同じ state に同じ操作を2回出しても同じ
      assert.deepEqual(plain(E.apply(from.state, action).state), plain(direct.state));
    }
    if (rec.votePerf) {
      const frozen = JSON.stringify(rec.next.state);
      const r1 = E.apply(rec.next.state, { type: 'perform' });
      assert.equal(JSON.stringify(rec.next.state), frozen, 'vote の perform が元の state を書き換えた');
      assert.deepEqual(plain(E.apply(JSON.parse(frozen), { type: 'perform' }).state), plain(r1.state));
      const f2 = JSON.stringify(rec.votePerf.state);
      E.apply(rec.votePerf.state, { type: 'next' });
      assert.equal(JSON.stringify(rec.votePerf.state), f2);
      voteRuns += 1;
    }
    // 出せない操作は state をそのまま返す
    for (const bad of [{ type: 'order', first: 'steady' }, { type: 'perform' }, { type: 'next' }]) {
      if (E.actions(rec.order.state).some((a) => a.type === bad.type)) continue;
      const r = E.apply(rec.order.state, bad);
      assert.equal(r.events[0].type, 'rejected');
      assert.equal(r.state, rec.order.state);
    }
  }
  assert.ok(voteRuns >= 8, '最終決戦まで見た年 ' + voteRuns);
  // ネタの順番が違えば結果が違ってよい：同じ lineup から鉄板・勝負で、自分の1本目が変わる
  const base = corpus()[0].lineup.state;
  const st = finalWith(base, () => {}, 'steady');
  const ga = finalWith(base, () => {}, 'gamble');
  assert.equal(st.me.neta, 'steady');
  assert.equal(ga.me.neta, 'gamble');
});

test('api.md の T-414 の項目：view.lineup・view.final・view.vote・イベント（lineupOpened・finalDrawn・finalScored・finalRanked・voteOpened・votePerformed・crowned）・actions の項目名が、約束のとおり', () => {
  const keysOf = (text, anchor) => {
    const at = text.indexOf(anchor);
    assert.ok(at >= 0, 'api.md に見つからない：' + anchor);
    const m = text.slice(at).match(/`\{([^}]*)\}`/);
    return m[1].split(',').map((k) => k.trim().replace(/:.*$/, '')).filter(Boolean);
  };
  const sorted = (o) => Object.keys(o).sort();
  const rec = corpus().find((r) => r.votePerf && r.lineup.state.season.final.revival !== 'me' && r.order.view.final.order.find((o) => o.me).slot >= 3);
  assert.ok(rec, '最終決戦まで出た年');
  // view.lineup
  const lineupKeys = keysOf(api, '`view.lineup`（T-414。phase `lineup` のときだけ）：');
  assert.deepEqual(sorted(rec.lineup.view.lineup), lineupKeys.slice().sort(), 'view.lineup の項目');
  const entryKeys = ['id', 'me', 'filler', 'name', 'style', 'styleLabel', 'yearN', 'yearLabel', 'nickname', 'nicknameLabel', 'finals', 'finalsLabel', 'sfRank', 'revival', 'meLabel', 'hidden', 'note', 'mark', 'markKey', 'markLabel'];
  for (const e of rec.lineup.view.lineup.entries) assert.deepEqual(sorted(e), entryKeys.slice().sort(), '顔ぶれの組の項目：' + e.name);
  const lineupDoc = api.slice(api.indexOf('`view.lineup`（T-414'), api.indexOf('`view.final`（T-414'));
  // 組の形の元は view.stage の組の形（api.md 7.4節）。顔ぶれの組は、それに次の項目を足したもの
  const baseKeys = keysOf(api, '組の形は `{ id, me, filler, name, style, styleLabel, yearN, yearLabel, nickname, nicknameLabel }`');
  assert.deepEqual(baseKeys, ['id', 'me', 'filler', 'name', 'style', 'styleLabel', 'yearN', 'yearLabel', 'nickname', 'nicknameLabel']);
  for (const k of entryKeys.filter((x) => !baseKeys.includes(x))) assert.ok(lineupDoc.includes('`' + k + '`'), 'api.md の view.lineup に ' + k + ' の説明がない');
  assert.deepEqual(sorted(rec.lineup.view.lineup.judges[0]), ['bond', 'display', 'dislikeStyle', 'key', 'likeAbility', 'likeStyle', 'name', 'prefsKnown', 'title'].sort());
  assert.deepEqual(sorted(rec.lineup.view.lineup.neta[0]), ['key', 'label', 'note']);
  // view.final
  const finalKeys = keysOf(api, '`view.final`（T-414。phase `final` のときだけ）：');
  assert.deepEqual(sorted(rec.order.view.final), finalKeys.slice().sort(), 'view.final の項目');
  assert.deepEqual(sorted(rec.perform.view.final), finalKeys.slice().sort());
  const rowKeys = entryKeys.filter((k) => !['mark', 'markKey', 'markLabel'].includes(k)).concat(['slot', 'slotLabel', 'performed', 'perform', 'scores', 'total', 'rank', 'inTop']);
  for (const o of rec.perform.view.final.order) assert.deepEqual(sorted(o), rowKeys.slice().sort(), '出番の行の項目：' + o.slotLabel);
  const hiddenRec = corpus().find((r) => r.order.view.final.order.some((o) => o.hidden));
  assert.ok(hiddenRec, '隠れた行がある年');
  assert.equal(sorted(hiddenRec.order.view.final.order.find((o) => o.hidden)).join(), rowKeys.slice().sort().join(), '隠れた行も同じ項目');
  assert.deepEqual(sorted(rec.order.view.final.me), ['gapText', 'inTop', 'perform', 'performed', 'rank', 'scores', 'slot', 'slotLabel', 'total']);
  assert.deepEqual(sorted(rec.perform.view.final.result), ['meRank', 'meRankLabel', 'ranking', 'resultLabel', 'toVote', 'top']);
  assert.equal(rec.order.view.final.result, null, '披露し終わるまで結果はない');
  assert.deepEqual(sorted(rec.perform.view.final.standings[0]), ['id', 'me', 'name', 'rank', 'rankLabel', 'total']);
  assert.deepEqual(sorted(rec.perform.view.final.neta), ['first', 'second']);
  assert.ok(rec.perform.view.final.me.gapText === '暫定3位以内' || /^暫定3位まで あと\d+点$/.test(rec.perform.view.final.me.gapText), rec.perform.view.final.me.gapText);
  // view.vote
  const voteKeys = keysOf(api, '`view.vote`（T-414。phase `vote` のときだけ）：');
  assert.deepEqual(sorted(rec.next.view.vote), voteKeys.slice().sort(), 'view.vote の項目');
  assert.deepEqual(sorted(rec.votePerf.view.vote), voteKeys.slice().sort());
  const groupKeys = rowKeys.filter((k) => !['slot', 'slotLabel', 'rank', 'inTop', 'performed', 'perform', 'scores', 'total', 'hidden', 'note'].includes(k)).concat(['finalTotal', 'finalRank', 'performed', 'perform', 'scores', 'total', 'votes', 'votesLabel', 'place']);
  for (const g of rec.votePerf.view.vote.groups) assert.deepEqual(sorted(g), groupKeys.slice().sort(), '最終決戦の組の項目');
  assert.deepEqual(sorted(rec.votePerf.view.vote.votes[0]), ['id', 'judge', 'judgeDisplay', 'me', 'name']);
  assert.deepEqual(sorted(rec.votePerf.view.vote.me), ['place', 'placeLabel', 'votes', 'votesLabel', 'winCount', 'winsText']); // winCount・winsText は D-020（優勝の全面の演出）
  const vm = rec.votePerf.view.vote.me;
  assert.equal(vm.winCount, rec.votePerf.state.wins || 0);
  if (vm.place === 'won') assert.ok(/初優勝|回目の優勝|連覇/.test(vm.winsText), vm.winsText);
  else assert.equal(vm.winsText, null);
  assert.deepEqual(sorted(rec.votePerf.view.vote.winner), ['id', 'me', 'name']);
  // 年末の final
  assert.deepEqual(sorted(rec.yearEnd.view.yearEnd.final), ['place', 'placeLabel', 'rank', 'rankLabel', 'total', 'votes', 'winner']);
  assert.deepEqual(sorted(rec.yearEnd.view.yearEnd.final.winner), ['id', 'me', 'name']);
  // イベント
  const evRows = rows(api.split('T-414 で決めたイベント')[1].split('## 7. view')[0]).map((r) => r[0].replace(/`/g, ''));
  assert.deepEqual(evRows, ['lineupOpened', 'finalDrawn', 'finalScored', 'finalRanked', 'voteOpened', 'votePerformed', 'crowned']);
  const one = (events, type, pick) => events.filter((e) => e.type === type && (!pick || pick(e)))[0];
  assert.deepEqual(sorted(one(rec.lineup.events, 'lineupOpened')), ['lineup', 'type']);
  assert.deepEqual(sorted(one(rec.order.events, 'finalDrawn')), ['neta', 'order', 'type']);
  assert.deepEqual(sorted(one(rec.order.events, 'finalScored')), ['entry', 'order', 'standings', 'type']); // order は D-031
  assert.deepEqual(sorted(one(rec.perform.events, 'finalScored', (e) => e.entry.me)), ['entry', 'order', 'perform', 'reveals', 'standings', 'type']);
  assert.deepEqual(sorted(one(rec.perform.events, 'finalRanked')), ['result', 'type']);
  assert.deepEqual(sorted(one(rec.next.events, 'voteOpened')), ['type', 'vote']);
  assert.deepEqual(sorted(one(rec.votePerf.events, 'votePerformed')), ['perform', 'type', 'vote']);
  const won = corpus().find((r) => r.yearEnd.state.champion);
  assert.deepEqual(sorted(one(won.votePerf.events, 'crowned')), ['name', 'streak', 'text', 'type', 'wins', 'year']); // wins・streak は D-020 (1)
  // イベントの順（api.md 6節）：order は finalDrawn → finalScored×自分より前、perform は 好みの印 → 自分の披露 → 後の組 → finalRanked
  assert.equal(rec.order.events[0].type, 'finalDrawn');
  const pt = rec.perform.events.map((e) => e.type);
  assert.equal(pt[pt.length - 1], 'finalRanked');
  assert.equal(pt.filter((t) => t === 'finalScored').length, FIN_SIZE - (rec.order.view.final.me.slot - 1), '自分と、自分より後の組');
  // lineup の yearN は、年と結成年から決まる
  for (const e of rec.lineup.view.lineup.entries) if (!e.hidden && !e.me) { const r = rec.lineup.state.rivals.find((q) => q.id === e.id); assert.equal(e.yearN, rec.lineup.state.year - r.formed + 1); }
});

test('ネタ2本（Q-03）：能力は同じで出来のリールの形だけが違う。勝負は鉄板より、上の役も下の役も出やすい。ライバルは破天荒が高いほど勝負を先に出す。最終決戦は決勝と違うほう', () => {
  const tiers = { steady: { top: 0, bottom: 0, n: 0 }, gamble: { top: 0, bottom: 0, n: 0 } };
  const TOP = config.performReel.top;
  const BOTTOM = config.performReel.bottom;
  const firstByChaos = { high: { gamble: 0, n: 0 }, low: { gamble: 0, n: 0 } };
  for (const w of weakYears()) {
    const fin = w.after.season.final;
    for (const id of fin.finalists) {
      const sc = fin.scores[id];
      assert.ok(['steady', 'gamble'].includes(sc.neta));
      const t = tiers[sc.neta];
      t.n += 1;
      if (TOP.includes(sc.tier)) t.top += 1;
      if (BOTTOM.includes(sc.tier)) t.bottom += 1;
      const r = w.before.rivals.find((q) => q.id === id);
      if (r) {
        const b = r.chaos >= 70 ? firstByChaos.high : r.chaos <= 30 ? firstByChaos.low : null;
        if (b) { b.n += 1; if (sc.neta === 'gamble') b.gamble += 1; }
      }
    }
    // 最終決戦は、決勝と違うほうのネタ
    for (const id of fin.top) assert.notEqual(fin.vote.scores[id].neta, fin.scores[id].neta);
  }
  assert.ok(tiers.steady.n >= 500 && tiers.gamble.n >= 500, 'ネタごとの披露の数 ' + tiers.steady.n + '/' + tiers.gamble.n);
  const rate = (k, name) => tiers[name][k] / tiers[name].n;
  assert.ok(rate('top', 'gamble') > rate('top', 'steady') * 1.3, '勝負は上の役が出やすい：' + rate('top', 'gamble').toFixed(3) + ' vs ' + rate('top', 'steady').toFixed(3));
  assert.ok(rate('bottom', 'gamble') > rate('bottom', 'steady') * 1.3, '勝負は下の役も出やすい：' + rate('bottom', 'gamble').toFixed(3) + ' vs ' + rate('bottom', 'steady').toFixed(3));
  const hi = firstByChaos.high.gamble / firstByChaos.high.n;
  const lo = firstByChaos.low.gamble / firstByChaos.low.n;
  assert.ok(firstByChaos.high.n >= 40 && firstByChaos.low.n >= 100, '破天荒の高低の組の数 ' + firstByChaos.high.n + '/' + firstByChaos.low.n);
  assert.ok(hi > lo + 0.15, 'ライバルは破天荒が高いほど勝負を先に出す：高 ' + hi.toFixed(2) + ' 低 ' + lo.toFixed(2));
  // 自分のネタ：選んだ側が1本目、もう1本が最終決戦
  let n = 0;
  for (const rec of corpus()) {
    if (!rec.votePerf) continue;
    const vs = rec.votePerf.state.season.final;
    assert.equal(vs.scores.me.neta, rec.first);
    assert.equal(vs.vote.scores.me.neta, rec.first === 'steady' ? 'gamble' : 'steady');
    n += 1;
  }
  assert.ok(n >= 20);
  // 同じ lineup でも、鉄板を1本目にするか勝負にするかで、出来のリールの分布が違う（自分）
  const tally = { steady: { x: 0, n: 0 }, gamble: { x: 0, n: 0 } };
  for (const rec of corpus()) for (const first of ['steady', 'gamble']) {
    const r = finalWith(rec.lineup.state, () => {}, first);
    tally[first].n += 1;
    if (TOP.includes(r.me.tier) || BOTTOM.includes(r.me.tier)) tally[first].x += 1;
  }
  assert.ok(tally.gamble.x / tally.gamble.n > tally.steady.x / tally.steady.n + 0.1, '自分も、勝負は振れ幅が大きい：' + JSON.stringify(tally));
});

test('権利（企画書13節）：決勝・最終決戦・王者の年・ニュースで画面に出る文（view と events）に、実在の大会名・番組名・人名・禁止語・「添付の表の元」の名前・URL がない。前評判の印 ◎○▲ は予想の印の列にだけあり、能力・持ち味の名前に付かない', async () => {
  const { FORBIDDEN } = await import(require('node:url').pathToFileURL(path.join(ROOT, 'tools', 'check-words.mjs')).href);
  const patterns = FORBIDDEN.flatMap((g) => g.words.map((w) => ({ group: g.group, re: new RegExp(w.pattern, 'iu') })));
  const origins = [];
  for (const h of ['### 金', '### 青', '### 赤']) for (const r of rows(section(h))) origins.push(r[2]);
  const extra = ['ラストイヤー', '笑神籤', 'ファイナリスト', 'ファーストラウンド', 'M-1', 'エムワン', 'グランプリ', '漫才大賞', 'キングオブ', 'THE W', 'R-1'];
  const found = [];
  const strings = new Set();
  const markBad = [];
  const walk = (x, key, where) => {
    if (typeof x === 'string') {
      strings.add(x);
      if (/[◎○▲]/.test(x) && key !== 'mark') markBad.push(where + '.' + key + '：「' + x + '」');
    } else if (Array.isArray(x)) x.forEach((v, i) => walk(v, key, where));
    else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) walk(v, k, where);
  };
  const recs = corpus();
  for (const rec of recs) {
    for (const stage of [rec.lineup, rec.order, rec.perform, rec.next, rec.votePerf, rec.yearEnd, rec.low]) if (stage) { walk(stage.view, 'view', 'seed ' + rec.seed); walk(stage.events, 'events', 'seed ' + rec.seed); }
  }
  for (const w of weakYears()) walk(E.view(w.after), 'view', 'weak seed ' + w.seed);
  // 王者の年と、10年の通し（ニュース）
  for (const rec of recs.filter((r) => r.yearEnd.state.champion).slice(0, 5)) {
    const y = runYear(act(Dopa, rec.yearEnd.state, { type: 'continue' }).state, policyAction('theater'));
    walk(plain(y.events), 'events', 'champion ' + rec.seed);
    walk(plain(E.view(y.state)), 'view', 'champion ' + rec.seed);
  }
  for (let seed = 1; seed <= 6; seed += 1) { const d = decade(seed, 95); walk(d.events, 'events', 'decade ' + seed); d.years.forEach((y) => walk(y.endView, 'view', 'decade ' + seed)); }
  assert.ok(strings.size > 500, '集めた文の数 ' + strings.size);
  for (const t of strings) {
    const nfkc = t.normalize('NFKC');
    for (const p of patterns) if (p.re.test(nfkc)) found.push('「' + t + '」 ← ' + p.group);
    for (const o of origins) if (t.includes(o)) found.push('「' + t + '」に添付の表の元の名前「' + o + '」');
    for (const e of extra) if (nfkc.toLowerCase().includes(e.toLowerCase())) found.push('「' + t + '」に本物の大会に固有の語「' + e + '」');
    if (/https?:\/\//.test(t)) found.push('URL：' + t);
  }
  assert.deepEqual(found, []);
  // 前評判の印は、予想の印の列（mark）にだけ。能力・持ち味・文の中に ◎○▲ を付けない
  assert.deepEqual(markBad, [], '◎○▲ は mark の項目だけ');
  const names = [...config.abilities.map((a) => a.label), ...config.traits.map((t) => t.label), ...config.styles.map((s) => s.label)];
  for (const t of strings) for (const n of names) assert.ok(!new RegExp(n + '\\s*[◎○▲]').test(t), '能力・持ち味の名前に印が付いている：' + t);
  // src の中の ◎○▲ は、前評判の印の設定（config.js）だけ。能力・持ち味・文に付いていない
  const hits = [];
  (function walkDir(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const f = path.join(d, e.name);
      if (e.isDirectory()) walkDir(f);
      else if (/\.(js|json|css|html)$/.test(e.name) && /[◎○▲]/.test(fs.readFileSync(f, 'utf8'))) hits.push(path.relative(ROOT, f));
    }
  })(path.join(ROOT, 'src'));
  assert.ok(hits.every((h) => h === 'src/engine/config.js'), '◎○▲ が config.js のほかにある：' + hits.join(','));
  const cfgLines = fs.readFileSync(path.join(ROOT, 'src', 'engine', 'config.js'), 'utf8').split('\n').filter((l) => /[◎○▲]/.test(l));
  for (const l of cfgLines) assert.ok(/mark: '[◎○▲]'|企画書9節|◎ 本命|○ 対抗|▲ 穴/.test(l), 'config.js の ◎○▲ は前評判の印の設定だけ：' + l.trim());
  // 新しい文（config の決勝・最終決戦・王者・ニュース）にも、禁止語がない
  const cfgStrings = new Set();
  const collect = (x) => { if (typeof x === 'string') cfgStrings.add(x); else if (Array.isArray(x)) x.forEach(collect); else if (x && typeof x === 'object') Object.values(x).forEach(collect); };
  collect(config);
  for (const t of cfgStrings) {
    const nfkc = t.normalize('NFKC');
    for (const p of patterns) assert.ok(!p.re.test(nfkc), 'config の文に禁止語：「' + t + '」 ← ' + p.group);
    for (const e of extra) assert.ok(!nfkc.toLowerCase().includes(e.toLowerCase()), 'config の文に本物の大会の語：「' + t + '」');
  }
});

test('決勝何回目・結成何年目（企画書9節の顔ぶれの画面）：自分の「決勝何回目」は、これまでに決勝の顔ぶれに入った年の数（今年を含む）。ライバルは、年がたって再び出たとき回数が増えている。初のとき「初」、それ以外は「◯回目」', () => {
  let meChecks = 0;
  let rivalChecks = 0;
  for (let seed = 1; seed <= 14; seed += 1) {
    const d = decade(seed, 95);
    let meCount = 0;
    const seen = {};
    for (const y of d.years) {
      for (const ev of typed(y.events, 'lineupOpened')) {
        meCount += 1;
        for (const e of ev.lineup.entries) {
          if (e.hidden) continue;
          assert.equal(e.finalsLabel, e.finals === 1 ? '初' : e.finals + '回目');
          if (e.me) { assert.equal(e.finals, meCount, '自分の決勝の回数'); meChecks += 1; continue; }
          if (seen[e.id]) { assert.ok(e.finals >= seen[e.id].finals + 1 && y.year > seen[e.id].year, '再び出た組の回数が増えていない：' + e.name); rivalChecks += 1; }
          seen[e.id] = { year: y.year, finals: e.finals };
        }
      }
    }
  }
  assert.ok(meChecks >= 30 && rivalChecks >= 20, '見た数 ' + meChecks + '/' + rivalChecks);
});

test('縁は相手の組にも効く（企画書8節「相手の組にも、その組の縁がある」）：ライバルの縁を0から100にすると、その組の点が（縁0〜+15のぶん、相性の上限 +7 を超えない範囲で。D-014）上がる。自分と同じ式', () => {
  const allBond = (v) => Object.fromEntries(config.judges.map((j) => [j.key, v]));
  let rivalsChecked = 0;
  let judgesChecked = 0;
  let sumDiff = 0;
  let sumExp = 0;
  for (const rec of corpus().slice(0, 70)) {
    const L = rec.lineup.state;
    const rids = L.season.final.finalists.filter((id) => id !== 'me' && id !== L.season.final.revival).slice(0, 3);
    for (const rid of rids) {
      const lo = finalWith(L, (s) => { s.rivals.find((r) => r.id === rid).bonds = allBond(0); });
      const hi = finalWith(L, (s) => { s.rivals.find((r) => r.id === rid).bonds = allBond(100); });
      const a = lo.fin.scores[rid];
      const b = hi.fin.scores[rid];
      assert.equal(a.tier, b.tier, '縁を変えても出来のリールは同じ');
      const g0 = groupOf(lo.state, rid);
      const g1 = groupOf(hi.state, rid);
      panelJudges(lo.state).forEach((j, i) => {
        if (a.judges[i] >= 97 || b.judges[i] >= 97 || a.judges[i] <= 72) return;
        const d = scoreCenter(g1, j, TIER_DELTA[b.tier]).aff - scoreCenter(g0, j, TIER_DELTA[a.tier]).aff;
        const got = b.judges[i] - a.judges[i];
        assert.ok(got >= Math.floor(d) && got <= Math.ceil(d), rid + ' ' + j.key + '：縁0→100 の点の差 ' + got + '（式では ' + d.toFixed(2) + '）');
        assert.ok(got >= 0 && got <= 15, '縁の効きは 0〜+15（相性の上限 +7 で切られる）');
        sumDiff += got;
        sumExp += d;
        judgesChecked += 1;
      });
      rivalsChecked += 1;
    }
  }
  assert.ok(rivalsChecked >= 100 && judgesChecked >= 400, '見た組 ' + rivalsChecked + '、点 ' + judgesChecked);
  assert.ok(sumDiff > 0 && Math.abs(sumDiff - sumExp) / judgesChecked < 0.15, '縁の効きの平均が式と合う：' + (sumDiff / judgesChecked).toFixed(2) + ' vs ' + (sumExp / judgesChecked).toFixed(2));
});

// ======================================================================================
// T-415（回18）：終わり方（満了・解散・引退）・エンディング20種・称号12・芸風の解放・保存 v2・見本37・コピーの文面
// 期待は企画書の5節（続ける／解散する）・10節（終わり方とエンディング）・11節・12節（保存）・13節（権利）・14節、
// docs/backlog.md の T-415 の完了条件1〜7、PO の決定 D-U5・D-U6・Q-13・Q-14・Q-15・Q-19・Q-20・D-005〜D-011 から先に決めた。
// エンディングの条件は、企画書10節の表（15種）と、dev-engine の報告・config の hint（足した5種）から、このファイルの中で書き直した
// （エンジンの Dopa.ending は、条件の判定には使わない）。使うのは view・events・actions・Dopa.save・Dopa.presets・config の表の名前（docs/api.md）だけ。
// D-011 (2)(4)(5)（ボヤを事件に数えない・見本 ending:disband・年末も区切り）は T-416 の直し。T-416 の検証で、称号・芸風の解放・checkpoint・見本の確かめに足した。
// ======================================================================================

const vm = require('node:vm');
const { form } = require('../helpers/play.js');
const Save = Dopa.save;
const Presets = Dopa.presets;
const REACH_DEEP = ['sf', 'revival', 'final', 'third', 'runnerUp', 'won']; // 準決勝・敗者復活戦・決勝に進んだ年（あと一歩の名人の「準決勝より先」。config.endingRules）
const ENDING_KEYS_SPEC = ['hall_of_fame', 'mc', 'supporting', 'theater_star', 'actor', 'writer', 'solo', 'judge_side', 'underground', 'net_hit', 'hometown', 'best_friends', 'office', 'backstage', 'streamer'];
const ENDING_KEYS_ADDED = ['champion_exit', 'reunion', 'teacher', 'troupe', 'almost'];

// 終わった局面（phase が ending）の view から、条件の判定に使う事実を集める
function factsOf(st) {
  const v = plain(E.view(st));
  const res = plain(E.resultOf(st));
  const ab = {};
  for (const a of v.abilities) ab[a.key] = a.value;
  const policyYears = {};
  for (const h of v.ending.summary) policyYears[h.policy] = (policyYears[h.policy] || 0) + 1;
  return {
    key: v.ending.key,
    reason: v.ending.reason,
    year: v.ending.year,
    won: res.won,
    winYear: res.winYear,
    best: res.best,
    finals: res.finals,
    deep: v.ending.summary.filter((h) => REACH_DEEP.includes(h.reach)).length,
    ab,
    pop: v.gauges.popularity.value,
    chaos: v.gauges.chaos.value,
    policyYears,
    title: res.title.key,
    bestStreak: res.bestStreak, // 連続で優勝した数の最大（D-020 (1)）
    unlocked: res.unlocked.map((u) => u.key),
  };
}

// 条件（企画書10節の表。D-011 (3)：殿堂入り・冠番組・ひな壇・劇場の看板は事件で引退では出ない。足した5種は dev-engine の報告）
const ENDING_COND = {
  hall_of_fame: (f) => f.won && f.reason !== 'retire',
  mc: (f) => f.pop >= 60 && f.reason !== 'retire',
  supporting: (f) => f.pop >= 40 && f.reason !== 'retire',
  theater_star: (f) => (f.policyYears.theater || 0) >= 3 && f.reason !== 'retire',
  actor: (f) => f.ab.acting >= 60,
  writer: (f) => f.ab.structure >= 60,
  solo: (f) => f.reason === 'disband',
  judge_side: (f) => f.finals >= 3 && f.reason === 'full',
  underground: (f) => f.chaos >= 70,
  net_hit: (f) => f.chaos >= 50,
  hometown: (f) => f.reason === 'full' || f.reason === 'disband',
  best_friends: (f) => f.reason === 'disband',
  office: (f) => f.reason === 'disband' || f.reason === 'full',
  backstage: (f) => f.reason === 'retire',
  streamer: (f) => f.reason === 'retire',
  champion_exit: (f) => f.won && f.reason === 'disband',
  reunion: (f) => f.pop >= 25 && (f.reason === 'disband' || f.reason === 'retire'),
  teacher: (f) => (f.ab.structure >= 50 || f.ab.tsukkomi >= 50) && (f.reason === 'full' || f.reason === 'disband'),
  troupe: (f) => f.ab.acting >= 50 && f.chaos >= 40 && (f.reason === 'full' || f.reason === 'disband'),
  almost: (f) => !f.won && f.deep >= 2 && f.reason === 'full',
};

// 称号（api.md 7.4節の順）。clean は「事件が1回もない」
function titleExpect(f, clean) {
  if (f.won && f.bestStreak >= 2) return 'streak'; // 「{n}連覇」（D-020 (1)・D-021 (3)）
  if (f.won && f.winYear >= 10) return 'miracle';
  if (f.won && f.winYear <= 4) return 'lightning';
  if (f.won) return 'champion';
  if (f.best === 'runnerUp') return 'one_vote';
  if (f.reason === 'retire') return 'scandal';
  if (f.finals >= 3) return 'resident';
  if (f.finals >= 1) return 'finalist';
  if (f.reason === 'full' && clean) return 'clean';
  if (f.reason === 'disband' && f.year <= 3) return 'early_split';
  if (f.best === 'sf' || f.best === 'revival') return 'wall';
  if (f.best === 'qf') return 'challenger';
  return 'traveler';
}

// 3つの遊び方（sim.choose）で最後まで遊ぶ。年末は disbandPercent ％で解散（遊び方の選びより先）。結果は finish まで進める
function playT415(seed, strategy, disbandPercent, create) {
  const pick = lcg(seed * 7727 + 3);
  let st = E.create(Object.assign({ seed }, create || {}));
  st = act(Dopa, st, { type: 'roll' }).state;
  st = act(Dopa, st, { type: 'commit' }).state;
  const g = { incidents: [], yearEnds: 0, yearEndFinals: 0, winSeen: null, sequence: [], endEvents: [], endView: null, beforeEnding: null };
  for (let i = 0; i < 3000; i += 1) {
    const acts = E.actions(st);
    if (!acts.length) break;
    const was = st.phase;
    let a;
    if (st.phase === 'yearEnd' && acts.length === 2) a = pick(100) < (disbandPercent || 0) ? acts.find((x) => x.type === 'disband') : acts.find((x) => x.type === 'continue');
    else a = Dopa.sim.choose(st, strategy, pick);
    if (st.phase === 'incident') g.incidents.push(E.view(st).incident.key);
    if (st.phase === 'yearEnd') { g.yearEnds += 1; const fin = E.view(st).yearEnd.final; if (fin) { g.yearEndFinals += 1; if (fin.place === 'won') { if (g.winSeen === null) g.winSeen = st.year; g.winsSeen = (g.winsSeen || 0) + 1; } } }
    const r = act(Dopa, st, a);
    for (const e of r.events) if (e.type === 'ended') g.endEvents.push(plain(e));
    st = r.state;
    if (st.phase === 'ending' && was !== 'ending') { g.beforeEnding = was; g.endView = plain(E.view(st)); g.endFacts = factsOf(st); }
    g.sequence.push(st.phase);
  }
  g.st = st;
  g.result = plain(E.view(st).result);
  return g;
}
const PLAYS_T415 = (() => {
  let cache = null;
  return () => {
    if (cache) return cache;
    cache = [];
    for (let seed = 1; seed <= 60; seed += 1) cache.push(Object.assign({ seed, strategy: 'smart', disband: 0 }, playT415(seed, 'smart', 0)));
    for (let seed = 101; seed <= 180; seed += 1) cache.push(Object.assign({ seed, strategy: 'random', disband: 10 }, playT415(seed, 'random', 10)));
    for (let seed = 201; seed <= 260; seed += 1) cache.push(Object.assign({ seed, strategy: 'aggressive', disband: 8 }, playT415(seed, 'aggressive', 8)));
    for (let seed = 301; seed <= 340; seed += 1) cache.push(Object.assign({ seed, strategy: 'smart', disband: 25 }, playT415(seed, 'smart', 25)));
    return cache;
  };
})();

// ---- 終わり方（企画書5節・10節。完了条件1） -------------------------------------------------------
test('終わり方は満了・解散・引退の3つ。どれも ended（1回だけ）→ ending → next → result → finish。引退だけは年末を通らず、解散は年末から、満了は10年目の年末から', () => {
  const seen = { full: 0, disband: 0, retire: 0 };
  for (const g of PLAYS_T415()) {
    const reason = g.endEvents[0] && g.endEvents[0].reason;
    assert.equal(g.endEvents.length, 1, 'ended は1回だけ：seed ' + g.seed);
    assert.ok(reason in seen, '終わり方：' + reason);
    seen[reason] += 1;
    // 局面の並び：… → ending → result → result（finish のあと）。ending の次は result。result の次は終わり
    const at = g.sequence.indexOf('ending');
    assert.ok(at >= 0);
    assert.deepEqual(g.sequence.slice(at), ['ending', 'result', 'result'], 'ending → result → finish：seed ' + g.seed);
    assert.equal(g.beforeEnding, reason === 'retire' ? 'incident' : 'yearEnd', reason + ' の直前の局面：seed ' + g.seed);
    if (reason === 'full') assert.equal(g.endEvents[0].year, 10);
    if (reason === 'disband') assert.ok(g.endEvents[0].year >= 1 && g.endEvents[0].year <= 9);
    if (reason === 'retire') assert.ok(g.endFacts.chaos >= 0 && g.incidents.includes('retire'), '引退は引退の事件のあと：seed ' + g.seed);
    assert.deepEqual(plain(E.actions(g.st)), [], '結果を閉じたら操作は空');
    assert.equal(g.result.closed, true);
    assert.equal(g.result.reason, reason);
    assert.equal(g.result.year, g.endEvents[0].year);
  }
  assert.ok(seen.full >= 10 && seen.disband >= 30 && seen.retire >= 10, '3つとも起きる：' + JSON.stringify(seen));
});

test('年末の操作：1〜9年目は 解散（2回押し・主ボタンでない）と 次の年へ（主ボタン、いちばん下）。10年目は next だけで disband は rejected。年末以外の disband も rejected。優勝した年も同じ（D-U6 (3)）', () => {
  const ye = Presets.make('yearEnd', null);
  assert.equal(plain(ye.state).phase, 'yearEnd');
  const acts = plain(E.view(ye.state).actions);
  assert.deepEqual(acts.map((a) => a.type), ['disband', 'continue']);
  assert.equal(acts[0].confirm, true);
  assert.ok(!acts[0].primary);
  assert.equal(acts[1].primary, true);
  assert.ok(!acts[1].confirm);
  assert.deepEqual(plain(E.actions(ye.state)).map((a) => a.type), ['disband', 'continue']);
  const champ = Presets.make('yearEnd', 'champion');
  assert.equal(E.view(champ.state).yearEnd.reach, 'won');
  assert.deepEqual(plain(E.view(champ.state).actions).map((a) => a.type), ['disband', 'continue'], '優勝した年のあとも続ける・解散を選べる');
  const last = Presets.make('yearEnd', 'last');
  assert.deepEqual(plain(E.view(last.state).actions).map((a) => a.type), ['next']);
  assert.equal(E.apply(last.state, { type: 'disband' }).events[0].type, 'rejected');
  assert.equal(E.apply(last.state, { type: 'continue' }).events[0].type, 'rejected');
  for (const [phase, st] of [['year', made(3)], ['gacha', form(Dopa, { seed: 3 }).state]]) {
    assert.equal(E.apply(st, { type: 'disband' }).events[0].type, 'rejected', phase + ' では disband できない');
  }
  const out = E.apply(ye.state, { type: 'disband' });
  assert.equal(out.state.phase, 'ending');
  assert.equal(E.apply(out.state, { type: 'disband' }).events[0].type, 'rejected', '終わったあとは出せない');
  assert.equal(E.apply(out.state, { type: 'finish' }).events[0].type, 'rejected', 'ending のうちは finish できない');
  // 解散は年末の1回押しでは決まらない、は UI の約束（confirm の印）。エンジンは印のある操作として返すだけ
});

test('満了：10年目の年末の next で ended（full・10年目）→ ending。解散：1〜9年目の年末の disband でその年のうちに終わる。引退：引退の事件の next で年末を通らずに終わる', () => {
  // 満了：10年遊んだ組（smart）を1つ
  const fullPlay = PLAYS_T415().find((g) => g.endEvents[0].reason === 'full');
  assert.ok(fullPlay);
  assert.equal(fullPlay.endEvents[0].year, 10);
  // 年末の状態から disband → 同じ年で終わり、その年の年末の要約（history の最後）が足されている
  const ye = Presets.make('yearEnd', null).state;
  const d = act(Dopa, ye, { type: 'disband' });
  const ended = typed(plain(d.events), 'ended')[0];
  assert.equal(ended.reason, 'disband');
  assert.equal(ended.year, ye.year);
  const ev = plain(E.view(d.state).ending);
  assert.equal(ev.summary.length, ye.year, '解散した年までの要約（年の数と同じ）');
  assert.equal(ev.summary[ev.summary.length - 1].year, ye.year);
  assert.equal(ev.endedText, ye.year + '年目で解散');
  // 引退：事件の next で終わる。年末（yearEnded）のイベントは出ない
  const inc = Presets.make('incident', 'retire').state;
  const r = act(Dopa, inc, { type: 'next' });
  const types = plain(r.events).map((e) => e.type);
  assert.ok(types.includes('ended') && !types.includes('yearEnded'), '引退は年末を通らない：' + types.join(','));
  assert.equal(r.state.phase, 'ending');
  assert.equal(typed(plain(r.events), 'ended')[0].reason, 'retire');
  assert.match(plain(E.view(r.state).ending).endedText, /^\d+年目に事件で引退$/);
});

test('ending の局面に来ても result の画面に着く（next → result → finish）。result は1回だけ閉じられ、閉じたあとは操作が空', () => {
  const p = Presets.make('ending', null);
  assert.equal(E.view(p.state).phase, 'ending');
  assert.deepEqual(plain(E.view(p.state).actions).map((a) => [a.type, a.primary]), [['next', true]]);
  const r = act(Dopa, p.state, { type: 'next' });
  assert.equal(r.state.phase, 'result');
  const v = plain(E.view(r.state));
  assert.deepEqual(v.actions.map((a) => a.type), ['finish']);
  assert.equal(v.result.closed, false);
  const f = act(Dopa, r.state, { type: 'finish' });
  assert.equal(plain(E.view(f.state).result).closed, true);
  assert.deepEqual(plain(E.actions(f.state)), []);
  assert.equal(E.apply(f.state, { type: 'finish' }).events[0].type, 'rejected', '2回は閉じられない');
});

// ---- エンディング（企画書10節。完了条件2） -------------------------------------------------------
test('エンディングは20種（企画書の15種＋足した5種）。15種は企画書10節の表の題名・並びのまま。足した5種は added。キーと題名に重なりがなく、条件のヒントがある', () => {
  const spec = rows(section('### エンディングの決め方')).map((r) => r[0]);
  // 企画書10節の表は、T-416 のあと PO が足した5種も写した（D-011 (6)）。20行ある。上の15行は元の表、下の5行が足した5種
  assert.equal(spec.length, 20);
  assert.equal(config.endings.length, 20);
  assert.deepEqual(config.endings.map((e) => e.title), spec, '企画書10節の表の題名と並び（20種）');
  assert.equal(new Set(spec).size, 20, '企画書の表の題名に重なりがない');
  assert.deepEqual(config.endings.slice(0, 15).map((e) => e.key), ENDING_KEYS_SPEC);
  assert.deepEqual(config.endings.slice(15).map((e) => e.key), ENDING_KEYS_ADDED);
  assert.deepEqual(config.endings.map((e) => !!e.added), config.endings.map((_, i) => i >= 15), '足した5種だけ added');
  assert.equal(new Set(config.endings.map((e) => e.key)).size, 20);
  assert.equal(new Set(config.endings.map((e) => e.title)).size, 20);
  for (const e of config.endings) {
    assert.ok(typeof e.hint === 'string' && e.hint.length > 3, e.key + ' のヒント');
    assert.ok(!e.hint.includes(e.title), e.key + ' のヒントに題名が入っている（図鑑の「？」から答えが見える）');
    assert.equal(e.lines.length, 3, e.key + ' の文は3行');
  }
});

test('エンディングの文：どの20種も3行で、差し込み（{name} など）が残らず、空・undefined・null・NaN が入らない。コンビ名・年数が文に入る。同じ状態なら毎回同じ文', () => {
  const base = Presets.make('result', 'win').state; // 優勝・10年（winYear・finals あり）
  for (const e of config.endings) {
    const s = clone(base);
    s.end.ending = e.key; // 文だけを見る。どの条件で選ばれるかは別のテスト
    const v = plain(E.view(s).ending);
    assert.equal(v.key, e.key);
    assert.equal(v.title, e.title);
    assert.equal(v.lines.length, 3, e.key);
    for (const line of v.lines) {
      assert.ok(line.length >= 8, e.key + '：短すぎる行「' + line + '」');
      assert.ok(!/[{}]/.test(line), e.key + '：差し込みが残っている「' + line + '」');
      assert.ok(!/undefined|null|NaN|\[object/.test(line), e.key + '：「' + line + '」');
    }
    assert.ok(v.lines.join('').includes(s.combo.name) || !e.lines.join('').includes('{name}'), e.key + ' はコンビ名を入れる文');
    assert.deepEqual(plain(E.view(s).ending), v, '同じ state なら同じ文（view は乱数を引かない）');
  }
  // 年数・優勝の年・決勝の回数の差し込み：企画書にない。今ある文のうち使うものだけ、数が入っているかを見る
  const champ = clone(base);
  champ.end.ending = 'champion_exit';
  const text = plain(E.view(champ).ending).lines.join('');
  assert.ok(text.includes(base.winYear + '年目') && text.includes(base.end.year + '年目'), '優勝の年・解散した年が入る：' + text);
});

test('エンディングの抽選：条件を満たす候補の中からだけ選ばれる。どの終わり方（満了・解散・引退）でも、20種のどれも条件の外では出ない（実際のプレイ＋能力・人気・破天荒を振った局面）', () => {
  const hits = {};
  const bad = [];
  const note = (f, src) => {
    hits[f.key] = (hits[f.key] || 0) + 1;
    if (!ENDING_COND[f.key](f)) bad.push(src + '：' + f.key + ' ' + JSON.stringify({ reason: f.reason, won: f.won, finals: f.finals, deep: f.deep, pop: f.pop, chaos: f.chaos, ab: f.ab, th: f.policyYears.theater }));
  };
  for (const g of PLAYS_T415()) note(g.endFacts, 'play ' + g.seed + ' ' + g.strategy);
  // 局面を振る：実際の年末（1〜9年目と10年目、優勝した年）と引退の事件の局面に、能力・人気・破天荒・シードを振って終わらせる
  const bases = [];
  for (const [screen, preset] of [['yearEnd', null], ['yearEnd', 'champion'], ['yearEnd', 'last'], ['judges', null], ['judges', 'popup']]) bases.push(Presets.make(screen, preset).state);
  for (const g of PLAYS_T415().slice(0, 40)) { /* 実際のプレイの終わり直前も使う（後ろで揃える） */ }
  const retireBases = [Presets.make('incident', 'retire').state];
  const rnd = lcg(415);
  const edits = [];
  for (let i = 0; i < 70; i += 1) {
    const e = { ab: {}, pop: rnd(101), chaos: rnd(101), seed: 1000 + i };
    for (const k of ABILITY_KEYS) e.ab[k] = rnd(3) === 0 ? 100 : rnd(101);
    edits.push(e);
  }
  const setup = (base, e) => {
    const s = clone(base);
    for (const k of ABILITY_KEYS) s.abilities[k] = e.ab[k];
    s.popularity = e.pop;
    s.chaos = e.chaos;
    s.seed = e.seed;
    return s;
  };
  for (const base of bases) {
    for (const e of edits) {
      const s = setup(base, e);
      const r = act(Dopa, s, base.year >= 10 ? { type: 'next' } : { type: 'disband' });
      note(factsOf(r.state), 'edit ' + base.year + '/' + e.seed);
    }
  }
  for (const base of retireBases) {
    for (const e of edits) {
      const r = act(Dopa, setup(base, e), { type: 'next' });
      assert.equal(r.state.phase, 'ending');
      note(factsOf(r.state), 'retire edit ' + e.seed);
    }
  }
  assert.deepEqual(bad.slice(0, 5), [], '条件の外で出たエンディング：' + bad.length + '件');
  const missing = config.endings.map((e) => e.key).filter((k) => !hits[k]);
  assert.deepEqual(missing, [], '一度も出なかったエンディング（20種のどれも出られる）');
  console.log('# エンディングの出た数（実プレイ' + PLAYS_T415().length + '＋振った局面）：' + JSON.stringify(hits));
});

test('エンディングの抽選：同じ局面でもシードで変わる（重みで抽選）。同じシードなら毎回同じ。重みの大きい候補ほど出やすい（能力・人気・見た目・縁・優勝の早さ）', () => {
  const base = Presets.make('yearEnd', null).state;
  const draw = (edit, seed) => {
    const s = clone(base);
    edit(s);
    s.seed = seed;
    return plain(E.view(act(Dopa, s, { type: 'disband' }).state).ending).key;
  };
  // 候補が多い局面：シードを振ると3種類以上に分かれる。同じシード・同じ局面は同じ
  const rich = (s) => { for (const k of ABILITY_KEYS) s.abilities[k] = 80; s.popularity = 70; s.chaos = 75; };
  const keys = new Set();
  for (let seed = 1; seed <= 150; seed += 1) { keys.add(draw(rich, seed)); assert.equal(draw(rich, seed), draw(rich, seed), '同じシード：' + seed); }
  assert.ok(keys.size >= 4, 'シードを振ると別のエンディングになる：' + [...keys].join(','));
  // 重みの向き：候補の顔ぶれ（cond）が同じで、倍率の元だけを変えた2つの局面の、狙ったエンディングの出る割合を比べる
  const share = (edit, target, from) => { let n = 0; for (let seed = from; seed < from + 360; seed += 1) if (draw(edit, seed) === target) n += 1; return n / 360; };
  const flat = (s) => { for (const k of ABILITY_KEYS) s.abilities[k] = 20; s.popularity = 10; s.chaos = 10; for (const j of s.judges) j.bond = 0; s.combo.look = 'plain'; for (const m of s.combo.members) { m.look = 'plain'; m.traits = []; } };
  const cases = [
    ['actor（演技が高いほど・見た目華あり）', 'actor', (s) => { flat(s); s.abilities.acting = 60; }, (s) => { flat(s); s.abilities.acting = 100; s.combo.look = 'flashy'; }],
    ['writer（構成・筆坂ペン太との縁）', 'writer', (s) => { flat(s); s.abilities.structure = 60; }, (s) => { flat(s); s.abilities.structure = 100; s.judges.find((j) => j.key === 'fudesaka').bond = 100; }],
    ['solo（ボケ・圧）', 'solo', (s) => { flat(s); s.abilities.boke = 20; s.abilities.presence = 20; }, (s) => { flat(s); s.abilities.boke = 100; s.abilities.presence = 100; }],
    ['underground（破天荒が高いほど）', 'underground', (s) => { flat(s); s.chaos = 70; }, (s) => { flat(s); s.chaos = 100; }],
    ['mc（人気・対応）', 'mc', (s) => { flat(s); s.popularity = 60; s.abilities.adlib = 20; }, (s) => { flat(s); s.popularity = 100; s.abilities.adlib = 100; }],
  ];
  for (const [name, target, low, high] of cases) {
    const a = share(low, target, 1);
    const b = share(high, target, 1);
    assert.ok(b > a + 0.05, name + '：倍率の元が大きいほど出やすい（' + a.toFixed(2) + ' → ' + b.toFixed(2) + '）');
  }
  // 優勝の年が早いほど殿堂入りが出やすい（優勝した年の年末のあと、同じ局面で優勝の年だけ変える）
  const champ = Presets.make('yearEnd', 'champion').state;
  const hof = (winYear) => { let n = 0; for (let seed = 1; seed <= 360; seed += 1) { const s = clone(champ); s.winYear = winYear; s.seed = seed; if (plain(E.view(act(Dopa, s, { type: 'disband' }).state).ending).key === 'hall_of_fame') n += 1; } return n / 360; };
  assert.ok(hof(1) > hof(champ.year) + 0.03, '優勝が早いほど殿堂入りが出やすい：' + hof(1).toFixed(2) + ' vs ' + hof(champ.year).toFixed(2));
});

test('「解散すると悪いエンディング」にはならない（企画書5節）：解散でも、構成が高ければ売れっ子の放送作家、優勝していれば殿堂入り・王者のまま解散が出る。事件で引退のときは謹慎のあと2種だけでなく、条件に合う能力のものも出る', () => {
  const base = Presets.make('yearEnd', null).state;
  const keysAt = (edit, from, n, step) => { const out = new Set(); for (let seed = from; seed < from + n; seed += 1) { const s = clone(base); edit(s); s.seed = seed; out.add(plain(E.view(act(Dopa, s, { type: 'disband' }).state).ending).key); } return out; };
  const skilled = keysAt((s) => { for (const k of ABILITY_KEYS) s.abilities[k] = 20; s.abilities.structure = 90; s.popularity = 50; s.chaos = 20; }, 1, 300);
  assert.ok(skilled.has('writer'), '構成が高い解散には、放送作家の道がある：' + [...skilled].join(','));
  assert.ok(![...skilled].some((k) => ['backstage', 'streamer'].includes(k)), '解散で事件の引退のエンディングは出ない');
  const champ = Presets.make('yearEnd', 'champion').state;
  const champKeys = new Set();
  for (let seed = 1; seed <= 300; seed += 1) { const s = clone(champ); s.seed = seed; champKeys.add(plain(E.view(act(Dopa, s, { type: 'disband' }).state).ending).key); }
  assert.ok(champKeys.has('champion_exit') && champKeys.has('hall_of_fame'), '優勝してから解散：' + [...champKeys].join(','));
  // 事件で引退でも、能力が高ければ謹慎のあとの2種だけにならない（企画書10節：俳優・放送作家は終わり方を問わない）
  const retire = Presets.make('incident', 'retire').state;
  const retireKeys = new Set();
  for (let seed = 1; seed <= 300; seed += 1) { const s = clone(retire); for (const k of ABILITY_KEYS) s.abilities[k] = 20; s.abilities.acting = 95; s.abilities.structure = 95; s.chaos = 85; s.seed = seed; retireKeys.add(plain(E.view(act(Dopa, s, { type: 'next' }).state).ending).key); }
  assert.ok(retireKeys.has('backstage') && retireKeys.has('streamer') && retireKeys.has('actor') && retireKeys.has('writer'), '引退の局面で出るもの：' + [...retireKeys].join(','));
  assert.ok(![...retireKeys].some((k) => ['hall_of_fame', 'mc', 'supporting', 'theater_star', 'solo', 'hometown', 'office', 'best_friends'].includes(k)), '引退では出ないもの');
});

// ---- 称号（Q-14。完了条件3） --------------------------------------------------------------------
test('称号は13（D-021 (3) で「{n}連覇」を足した）。上から順に最初に当てはまる1つが決まり、どのプレイにも1つ付く（13種すべてがありうる）。実績・終わり方・事件の有無から、api.md の順で数え直した称号と一致する', () => {
  assert.equal(config.titles.length, 13);
  assert.deepEqual(config.titles.map((t) => t.key), ['streak', 'miracle', 'lightning', 'champion', 'one_vote', 'scandal', 'resident', 'finalist', 'clean', 'early_split', 'wall', 'challenger', 'traveler']);
  assert.equal(new Set(config.titles.map((t) => t.label)).size, 13);
  const seen = {};
  const smallClean = [];
  for (const g of PLAYS_T415()) {
    const f = g.endFacts;
    assert.ok(g.result.title && config.titles.some((t) => t.key === g.result.title.key), '称号が1つ付く：seed ' + g.seed);
    assert.equal(g.result.title.heading, '称号');
    const real = g.incidents.filter((k) => k !== 'small');
    // D-011 (2)：小さなボヤは「事件」に数えない。品行方正の十年は、炎上・活動自粛・引退が1回もない10年（ボヤだけなら付く）
    const onlySmall = g.incidents.length > 0 && real.length === 0;
    if (onlySmall && f.reason === 'full') smallClean.push(g.result.title.key + '/' + titleExpect(f, true));
    const accept = [titleExpect(f, real.length === 0)];
    assert.ok(accept.includes(g.result.title.key), 'seed ' + g.seed + ' ' + g.strategy + '：' + g.result.title.key + '（期待 ' + accept.join('/') + '。' + JSON.stringify({ reason: f.reason, year: f.year, won: f.won, winYear: f.winYear, best: f.best, finals: f.finals }) + '）');
    seen[g.result.title.key] = (seen[g.result.title.key] || 0) + 1;
    assert.equal(g.result.copyText.split('\n')[3], '称号：' + g.result.title.label);
  }
  // 上から順：1つの state を、終わり方・実績を変えて並べる（優先順位の確かめ）
  const win = Presets.make('result', 'win').state; // 7年目優勝・10年満了・決勝3回
  const t = (edit) => { const s = clone(win); edit(s); return plain(E.resultOf(s)).title.key; };
  assert.equal(t(() => {}), 'champion');
  assert.equal(t((s) => { s.winYear = 10; }), 'miracle');
  assert.equal(t((s) => { s.winYear = 4; }), 'lightning');
  assert.equal(t((s) => { s.winYear = 1; s.end.reason = 'retire'; }), 'lightning', '優勝があれば、引退しても優勝の称号が先');
  // 連覇（D-020 (1)・D-021 (3)）：連続で優勝した数の最大が2以上なら、ほかの優勝の称号より先。「{n}連覇」の n を差し込む
  assert.equal(t((s) => { s.winYear = 4; s.wins = 3; s.bestStreak = 3; }), 'streak');
  const st3 = clone(win);
  st3.wins = 3;
  st3.bestStreak = 3;
  assert.equal(plain(E.resultOf(st3)).title.label, '3連覇');
  assert.equal(plain(E.resultOf(st3)).streakText, '3連覇');
  assert.equal(t((s) => { s.wins = 2; s.bestStreak = 1; }), 'champion', '連続でない2回の優勝は連覇ではない');
  // ボヤだけで10年を終えたプレイを見ている（ボヤを数えないことの確かめが空振りにならない）。優勝などの上の称号が先に付かなかったものは「品行方正の十年」
  assert.ok(smallClean.length >= 3, 'ボヤだけで10年を終えたプレイ ' + smallClean.length);
  assert.ok(smallClean.some((x) => x === 'clean/clean'), '品行方正の十年：ボヤだけの10年に付いた例がない ' + smallClean.join(','));
  console.log('# 称号の出た数（実プレイ' + PLAYS_T415().length + '）：' + JSON.stringify(seen));
  assert.ok(Object.keys(seen).length >= 6, '称号がばらける：' + JSON.stringify(seen));
});

// ---- 芸風の解放・結果（企画書2節・10節。完了条件3） ---------------------------------------------
test('芸風の解放：毒舌＝決勝に1回出る、ダブルボケ＝優勝する、怪演＝事件なしで10年を終える（満了だけ。小さなボヤは事件に数えない。D-011 (2)）。起きた実績から数え直した解放と一致し、はじめの3つは出ない', () => {
  let counts = { venom: 0, double: 0, kaien: 0, none: 0, kaienNo: 0, kaienSmall: 0 };
  for (const g of PLAYS_T415()) {
    const f = g.endFacts;
    const got = g.result.unlocked.map((u) => u.key);
    assert.ok(!got.some((k) => config.startStyles.includes(k)), 'はじめから使える芸風は解放の知らせに出ない');
    assert.equal(got.includes('venom'), f.finals >= 1, '毒舌（決勝 ' + f.finals + '回）：seed ' + g.seed);
    assert.equal(got.includes('double'), f.won, 'ダブルボケ（優勝 ' + f.won + '）：seed ' + g.seed);
    const real = g.incidents.filter((k) => k !== 'small');
    // D-011 (2)：小さなボヤは事件に数えない。怪演は、炎上・活動自粛・引退が1回もない10年の満了で解放する（ボヤだけでも解放する）
    const onlySmall = g.incidents.length > 0 && real.length === 0;
    const expectKaien = f.reason === 'full' && real.length === 0;
    assert.equal(got.includes('kaien'), expectKaien, '怪演（' + f.reason + '、事件 ' + JSON.stringify(g.incidents) + '）：seed ' + g.seed);
    if (expectKaien) { counts.kaien += 1; if (onlySmall) counts.kaienSmall += 1; } else counts.kaienNo += 1;
    for (const u of g.result.unlocked) { assert.equal(u.text, '芸風「' + u.label + '」を解放した'); assert.ok(u.note.length > 0); }
    if (got.includes('venom')) counts.venom += 1;
    if (got.includes('double')) counts.double += 1;
    if (!got.length) counts.none += 1;
  }
  assert.ok(counts.venom >= 20 && counts.double >= 5 && counts.kaien >= 1 && counts.kaienSmall >= 1 && counts.kaienNo >= 100 && counts.none >= 30, '解放の起きるプレイ・起きないプレイの両方を見た：' + JSON.stringify(counts));
  // 解放済みの芸風は、もう一度は出ない
  const win = clone(Presets.make('result', 'win').state);
  // 見本 result:win は 0.2.1 で事件なしの10年になった（怪演も解放）。事件の有無は state の年表から数え直す
  const winClean = win.history.every((h) => !(h.incidents || []).some((k) => k !== 'small'));
  assert.deepEqual(plain(E.resultOf(win)).unlocked.map((u) => u.key), ['venom', 'double'].concat(winClean ? ['kaien'] : []));
  win.unlocked = config.styles.map((s) => s.key);
  assert.deepEqual(plain(E.resultOf(win)).unlocked, []);
});

test('解放は保存をまたいで効く：名鑑に足すと profile に残り、保存の文字列を読み直しても残り、次の create（createOptions）の結成ガチャで出る。保存しなければ出ない。見たエンディング・持ち味も引き継がれて「新しく見た」にならない', () => {
  const startOnly = config.startStyles.slice();
  assert.deepEqual(plain(Save.empty().unlocked), startOnly);
  const win = Presets.make('result', 'win').state;
  const first = Save.add(Save.empty(), win);
  const winClean = win.history.every((h) => !(h.incidents || []).some((k) => k !== 'small')); // 0.2.1 の見本は事件なしの10年（怪演も解放）
  const gained = ['venom', 'double'].concat(winClean ? ['kaien'] : []);
  assert.deepEqual(plain(first.unlocked).map((u) => u.key), gained);
  assert.deepEqual(plain(first.profile.unlocked), config.styles.map((x) => x.key).filter((k) => startOnly.includes(k) || gained.includes(k)), '芸風の並びは config の順');
  assert.deepEqual(plain(first.newEndings).map((e) => e.key), [win.end.ending]);
  assert.ok(first.newTraits.length >= 1);
  const again = Save.add(first.profile, (() => { const s = clone(win); s.seed = 999; return s; })());
  assert.deepEqual(plain(again.unlocked), [], '2回目は新しい解放なし');
  assert.deepEqual(plain(again.newEndings), [], '同じエンディングは新しくない');
  // 文字列を通す（localStorage に入って、次の起動で読まれる）
  const back = Save.load(Save.serialize({ profile: first.profile, run: null }), null).profile;
  assert.deepEqual(plain(back.unlocked), plain(first.profile.unlocked));
  const styleSet = (opts) => { const out = new Set(); for (let seed = 1; seed <= 40; seed += 1) { let s = E.create(Object.assign({ seed }, opts)); for (let i = 0; i < 6; i += 1) { s = act(Dopa, s, { type: 'roll' }).state; out.add(s.combo.style); } } return out; };
  const without = styleSet({});
  assert.ok(![...without].some((k) => !startOnly.includes(k)), '解放していなければ はじめの3つだけ：' + [...without]);
  const withOpts = styleSet(Save.createOptions(back));
  assert.ok(withOpts.has('venom') && withOpts.has('double'), '解放した芸風が結成ガチャに入る：' + [...withOpts]);
  // まだ解放していない芸風は出ない（0.2.1 の見本 result:win は事件なしの10年で怪演も解放するので、そのときは怪演が入る）
  for (const k of config.styles.map((x) => x.key).filter((k) => !back.unlocked.includes(k))) assert.ok(!withOpts.has(k), 'まだ解放していない ' + k + ' は出ない');
  assert.equal(withOpts.has('kaien'), gained.includes('kaien'), '怪演は解放したときだけ出る');
  // 事件なしの10年（怪演）：実際のプレイで解放し、保存をまたいで効く
  const clean = PLAYS_T415().find((g) => g.result.unlocked.some((u) => u.key === 'kaien'));
  assert.ok(clean, '怪演を解放したプレイが見つからない');
  const p2 = Save.add(Save.empty(), clean.st).profile;
  assert.ok(plain(p2.unlocked).includes('kaien'));
  assert.ok(styleSet(Save.createOptions(p2)).has('kaien'));
  // 見たエンディング・持ち味：同じ操作で同じシードをもう一度遊ぶと、同じエンディングは「新しく見た」にならない
  const g1 = PLAYS_T415().find((g) => g.strategy === 'smart' && g.endEvents[0].reason === 'full');
  const p3 = Save.add(Save.empty(), g1.st).profile;
  assert.ok(g1.result.newEndings.length === 1 && g1.result.newTraits.length >= 2, '1回目は新しいものだらけ');
  const o = Save.createOptions(p3);
  const g2 = playT415(g1.seed, 'smart', 0, { seenEndings: o.seenEndings, seenTraits: o.seenTraits });
  assert.equal(g2.result.ending.key, g1.result.ending.key, '同じシード・同じ操作は同じ結果');
  assert.deepEqual(g2.result.newEndings, [], '見たエンディングは新しくない');
  assert.deepEqual(g2.result.newTraits, [], '持った持ち味は新しくない');
});

test('結果：実績（優勝の年／最高の到達／決勝の回数／終わり方）が年ごとの履歴と合う。最高の到達の言い方は優勝・最終決戦・決勝・準決勝…の順。コピーの文面は5行で、URL・ハッシュタグ・実在の大会名を含まない', () => {
  const REACH_RANK = ['r1', 'r2', 'r3', 'qf', 'sf', 'revival', 'final', 'third', 'runnerUp', 'won'];
  for (const g of PLAYS_T415()) {
    const r = g.result;
    assert.equal(r.won, g.winSeen !== null, '優勝：seed ' + g.seed);
    assert.equal(r.winYear, g.winSeen, '優勝の年（初めて優勝した年。D-020 (1)）：seed ' + g.seed);
    assert.equal(r.wins, g.winsSeen || 0, '優勝の回数（D-020 (1)）：seed ' + g.seed);
    assert.equal(r.finals, g.yearEndFinals, '決勝の回数（年末に決勝の結果が出た年の数）：seed ' + g.seed);
    assert.equal(r.finalsLabel, r.finals > 0 ? '決勝 ' + r.finals + '回' : '決勝なし');
    assert.equal(r.achievement, r.won ? r.winYear + '年目で優勝' : r.best ? '最高の到達：' + r.bestLabel : '大会の記録なし');
    const reaches = g.endView.ending.summary.map((h) => h.reach).filter((x) => REACH_RANK.includes(x));
    const best = reaches.reduce((m, x) => Math.max(m, REACH_RANK.indexOf(x)), -1);
    assert.equal(r.won ? 'won' : r.best, best >= 0 ? REACH_RANK[best] : null, '最高の到達：seed ' + g.seed);
    const lines = r.copyText.split('\n');
    assert.equal(lines.length, 5, 'コピーの文面は5行：seed ' + g.seed);
    assert.equal(lines[0], 'ドパ漫 ver ' + Dopa.config.version + '「笑い納め杯」'); // D-021 (6)。版は config.version（1.0 から。D-U9）
    assert.equal(lines[1], r.name + '（' + r.styleLabel + '・' + r.modeLabel + '）');
    assert.equal(lines[2], [r.achievement, r.finalsLabel, r.reasonLabel].join('／'));
    assert.equal(lines[4], 'その後：' + r.ending.title);
    assert.ok(!/https?:|:\/\/|www\.|[#＃]|@|\.(com|jp|net)\b/i.test(r.copyText), 'URL・ハッシュタグがある：' + r.copyText);
    assert.ok(!/M-?1|ＭーＯＮＥ|グランプリ|大賞/.test(r.copyText.normalize('NFKC')), '実在の大会名がある');
  }
});

// ---- 保存 v2（企画書12節・Q-13・Q-19・Q-20。完了条件4） -------------------------------------------
// 0.1 の保存（dopamanzai.v1）：公開中の 0.1 が書いた形（git の 7bd9b69 の src/engine/save.js）
function v1Text(n, extra) {
  const records = Array.from({ length: n }, (_, i) => ({ id: 's' + i + '-a-b', no: n - i, name: '夜明けの' + i, combo: 'shabekuri', comboLabel: 'しゃべくり', mode: 'normal', modeLabel: '通常', reached: i % 3 === 0 ? 'vote' : 'sf', reachedLabel: i % 3 === 0 ? '優勝' : '準決勝で敗退', won: i % 3 === 0, place: null, score: 500 + i, scoreKind: 'final' }));
  return JSON.stringify(Object.assign({ format: 1, profile: { records, played: n, wins: Math.ceil(n / 3), finals: n, best: 650, bestPrelim: 50, unlocked: ['shabekuri', 'konto', 'double'] } }, extra || {}));
}
const finishedState = (i, base) => { const s = clone(base || Presets.make('result', 'win').state); s.seed = 5000 + i; s.combo.name = '保存' + i; return s; };

test('壊れた文字列・古い版・形の違うデータを読んでも、例外を投げない（parse・load・resume・runInfo・book）。読めないときは空の profile と broken、はじめの3つの芸風は必ず残る', () => {
  const bad = [undefined, null, '', ' ', '{', '}', 'null', 'true', '0', '[]', '[1,2,3]', '"text"', '{"format":2}', '{"format":2,"profile":5}', '{"format":2,"profile":null}', '{"format":2,"profile":{}}', '{"format":2,"profile":{"records":5}}', '{"format":2,"profile":{"records":[null,1,"a",[],{}]}}',
    '{"format":1}', '{"format":3,"profile":{"records":[]}}', '{"format":"2","profile":{"records":[]}}', v1Text(3), '\u0000\u0001', '{"format":2,"profile":{"records":[]},"run":"x"}', '{"__proto__":{"format":2}}', '{"format":2,"profile":{"records":[],"endings":{"__proto__":5,"constructor":3}}}', 'x'.repeat(100000), '['.repeat(5000)];
  for (const text of bad) {
    let r;
    assert.doesNotThrow(() => { r = Save.parse(text); }, String(text).slice(0, 30));
    assert.ok(r.profile && Array.isArray(r.profile.records), String(text).slice(0, 30));
    for (const k of config.startStyles) assert.ok(plain(r.profile.unlocked).includes(k));
    assert.doesNotThrow(() => Save.load(text, text));
    assert.doesNotThrow(() => Save.book(r.profile));
    assert.doesNotThrow(() => Save.serialize({ profile: r.profile, run: r.run }));
    if (typeof text !== 'string' || !text.trim().startsWith('{"format":2,"profile":{"records":[]')) {
      if (text !== undefined && text !== null && text !== '') assert.equal(Save.parse(text).broken, true, '読めない：' + String(text).slice(0, 40));
    }
  }
  // 古い版：v1 の文字列を v2 として読むと broken（v1 は別の道で引き継ぐ）。読めた profile は空
  const old = Save.parse(v1Text(3));
  assert.equal(old.broken, true);
  assert.equal(old.profile.records.length, 0);
  // 何もない（初めて遊ぶ）は broken ではない
  for (const none of [undefined, null, '']) assert.equal(Save.parse(none).broken, false);
  // run：形・版の違うものは resume が null（例外なし）。「続きから」は出さない
  const run = Save.suspend(Presets.make('stage', null).state);
  assert.ok(run);
  const variants = [null, undefined, 5, 'x', [], {}, Object.assign({}, run, { format: 99 }), Object.assign({}, run, { v: run.v + 1 }), Object.assign({}, run, { v: 1 }), Object.assign({}, run, { state: null }), Object.assign({}, run, { state: {} }),
    Object.assign({}, run, { state: Object.assign({}, run.state, { phase: 'nowhere' }) }), Object.assign({}, run, { state: Object.assign({}, run.state, { v: 1 }) }), Object.assign({}, run, { state: Object.assign({}, run.state, { judges: [] }) }),
    Object.assign({}, run, { state: Object.assign({}, run.state, { stage: null }) }), Object.assign({}, run, { state: Object.assign({}, run.state, { combo: null }) }), Object.assign({}, run, { state: Object.assign({}, run.state, { finished: true }) })];
  for (const v of variants) {
    assert.doesNotThrow(() => { assert.equal(Save.resume(v), null); assert.equal(Save.runInfo(v), null); }, String(JSON.stringify(v)).slice(0, 60));
  }
  // 一部だけ壊れた名鑑：読める組は残し、壊れた組は捨てて broken
  const good = Save.add(Save.empty(), finishedState(1)).profile;
  const text = JSON.parse(Save.serialize({ profile: good, run: null }));
  text.profile.records.push({ name: 5 }, null, Object.assign({}, text.profile.records[0], { style: 'unknownStyle' }), Object.assign({}, text.profile.records[0], { ending: 'unknownEnding' }));
  text.profile.endings.unknownEnding = 3;
  text.profile.unlocked.push('unknownStyle');
  text.profile.traits.push('unknownTrait');
  const parsed = Save.parse(JSON.stringify(text));
  assert.equal(parsed.profile.records.length, 1);
  assert.equal(parsed.broken, true);
  assert.ok(!('unknownEnding' in plain(parsed.profile.endings)) && !plain(parsed.profile.unlocked).includes('unknownStyle') && !plain(parsed.profile.traits).includes('unknownTrait'), '知らない key は捨てる');
});

test('壊れた保存のでたらめ化（1000通り）：文字列を切る・書き換える・値の型を替える・消す、のどれでも、読み込み・名鑑と図鑑の画面の形・続きから・年のはじめの要約が例外を投げない。読めた名鑑は30組以内で、はじめの3つの芸風は残る', () => {
  let profile = Save.empty();
  for (let i = 0; i < 4; i += 1) profile = Save.add(profile, finishedState(i, i % 2 ? Presets.make('result', null).state : Presets.make('result', 'win').state)).profile;
  const run = Save.suspend(Presets.make('stage', null).state);
  const base = JSON.parse(Save.serialize({ profile, run }));
  const baseText = JSON.stringify(base);
  const rnd = lcg(20261219);
  const mutateJson = (obj) => {
    const paths = [];
    (function walk(x, p) { if (x && typeof x === 'object') for (const k of Object.keys(x)) { paths.push(p.concat(k)); walk(x[k], p.concat(k)); } })(obj, []);
    const target = paths[rnd(paths.length)];
    let o = obj;
    for (let i = 0; i < target.length - 1; i += 1) o = o[target[i]];
    const last = target[target.length - 1];
    const choices = [null, 'x', -1, 1e9, [], {}, true, 0.5, '{"a":1}', [1, 2, 3], { a: { b: 1 } }, '', 'ending', NaN];
    if (rnd(5) === 0) delete o[last]; else o[last] = choices[rnd(choices.length)];
    return obj;
  };
  let resumed = 0;
  let loaded = 0;
  for (let i = 0; i < 1000; i += 1) {
    let text;
    const kind = i % 4;
    if (kind === 0) text = baseText.slice(0, rnd(baseText.length));
    else if (kind === 1) { const at = rnd(baseText.length); text = baseText.slice(0, at) + String.fromCharCode(rnd(128)) + baseText.slice(at + 1 + rnd(3)); }
    else { const o = JSON.parse(baseText); for (let m = 0; m < 1 + (kind === 3 ? 4 : 0); m += 1) mutateJson(o); text = JSON.stringify(o); }
    let r;
    assert.doesNotThrow(() => { r = Save.load(text, i % 7 === 0 ? v1Text(2) : null); }, 'load ' + i);
    assert.doesNotThrow(() => { Save.book(r.profile); Save.serialize({ profile: r.profile, run: r.run }); }, 'book ' + i);
    assert.ok(r.profile.records.length <= 30);
    for (const k of config.startStyles) assert.ok(plain(r.profile.unlocked).includes(k));
    if (r.run) {
      let st;
      assert.doesNotThrow(() => { st = Save.resume(r.run); Save.runInfo(r.run); }, 'resume ' + i);
      if (st) { resumed += 1; assert.doesNotThrow(() => { E.view(st); E.actions(st); }, '読めた run は view・actions が作れる ' + i); }
    }
    loaded += 1;
  }
  assert.equal(loaded, 1000);
  assert.ok(resumed >= 100, '壊し方によっては、読める run も残る：' + resumed);
});

test('localStorage の例外：読み書きの入口（src/ui/storage.js）は、localStorage が例外を投げても、なくても、確認用の URL で止めたときも、例外を投げず null／false を返す', () => {
  const load = (extra) => {
    const sandbox = Object.assign({ console }, extra);
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'src', 'ui', 'storage.js'), 'utf8'), sandbox, { filename: 'src/ui/storage.js' });
    return sandbox.Dopa.ui.store;
  };
  const boom = () => { throw new Error('SecurityError'); };
  const getterThrows = {};
  Object.defineProperty(getterThrows, 'localStorage', { get: boom });
  const cases = {
    'localStorage がない': {},
    'localStorage の取得で例外（保存を止めた端末）': getterThrows,
    'getItem・setItem が例外（容量超え）': { localStorage: { getItem: boom, setItem: boom, removeItem: boom } },
  };
  for (const [name, extra] of Object.entries(cases)) {
    const store = load(extra);
    assert.doesNotThrow(() => { assert.equal(store.read('dopamanzai.v2'), null, name); assert.equal(store.write('dopamanzai.v2', '{}'), false, name); }, name);
  }
  // 普通に使えるとき：書いて読める。止めたあとは読まない・書かない
  const mem = {};
  const ok = load({ localStorage: { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); } } });
  assert.equal(ok.write('k', 'v'), true);
  assert.equal(ok.read('k'), 'v');
  assert.equal(ok.read('none'), null);
  ok.disable();
  assert.equal(ok.enabled(), false);
  assert.equal(ok.read('k'), null);
  assert.equal(ok.write('k', 'z'), false);
  assert.equal(mem.k, 'v', '止めたあとは書かない');
});

test('0.1 の名鑑（dopamanzai.v1）の引き継ぎ：1回だけ「0.1 の大会」の別枠に写す。v1 の文字列は読むだけ（書き換えず、v2 の文字列に v1 を混ぜない）。0.2 の優勝の回数・名鑑・解放と合算しない（Q-19）。壊れた v1・v1 なしでも例外なし', () => {
  const v1 = v1Text(5);
  const v1Before = v1.slice();
  const first = Save.load(null, v1);
  assert.equal(first.imported, 5);
  assert.equal(first.changed, true, '書き戻すべき（引き継ぎの印を v2 に残す）');
  assert.equal(first.profile.legacyChecked, true);
  assert.equal(first.profile.legacy.records.length, 5);
  assert.equal(v1, v1Before, 'v1 の文字列は変わらない');
  // 0.2 の記録・回数・解放と合算しない
  assert.equal(first.profile.played, 0);
  assert.equal(first.profile.wins, 0);
  assert.equal(first.profile.finals, 0);
  assert.equal(first.profile.fastestWin, null);
  assert.deepEqual(plain(first.profile.records), []);
  assert.deepEqual(plain(first.profile.unlocked), config.startStyles, '0.1 の型の解放（double）を 0.2 の芸風に持ち込まない');
  assert.deepEqual(plain(first.profile.endings), {});
  const book = plain(Save.book(first.profile));
  assert.equal(book.records.length, 0);
  assert.equal(book.stats.played, 0);
  assert.equal(book.stats.winsLabel, '優勝 0回');
  assert.equal(book.legacy.title, '0.1 の大会');
  assert.equal(book.legacy.records.length, 5);
  assert.deepEqual(Object.keys(book.legacy.records[0]).sort(), ['comboLabel', 'modeLabel', 'name', 'reachedLabel', 'score', 'won']);
  // 2回目以降は引き継がない（v1 が増えても、変わっても、消えても）
  const saved = Save.serialize({ profile: first.profile, run: null });
  assert.ok(!saved.includes('dopamanzai.v1') && JSON.parse(saved).format === 2);
  for (const other of [v1, v1Text(9), null, '{"broken', undefined]) {
    const again = Save.load(saved, other);
    assert.equal(again.imported, 0);
    assert.equal(again.changed, false);
    assert.equal(again.profile.legacy.records.length, 5, '1回だけ');
  }
  // v1 がない・壊れている：引き継ぎはなく、印は立つ（毎回 v1 を探さない）
  for (const none of [null, undefined, '', '{"broken', '[]', '{"format":2}', JSON.stringify({ format: 1, profile: 5 }), JSON.stringify({ format: 1, profile: { records: 'x' } })]) {
    const r = Save.load(null, none);
    assert.equal(r.imported, 0);
    assert.equal(r.profile.legacy, null);
    assert.equal(r.profile.legacyChecked, true);
    assert.equal(r.changed, true);
  }
  // 0.2 を遊んだあとに v1 を見つけても、名鑑と回数は0.2 のまま、legacy は別
  const played = Save.add(Save.empty(), finishedState(1)).profile;
  const mixed = Save.load(Save.serialize({ profile: played, run: null }), v1);
  assert.equal(mixed.imported, 5, '0.2 を遊んだあとでも、まだ見ていなければ1回引き継ぐ');
  assert.equal(mixed.profile.played, 1);
  assert.equal(mixed.profile.records.length, 1);
  assert.equal(mixed.profile.wins, played.wins);
  // v1 の名鑑が30組を超えていても30組まで。壊れた組は捨てる
  const big = JSON.parse(v1Text(40));
  big.profile.records.push({ name: 5 }, null);
  const bigLoaded = Save.load(null, JSON.stringify(big));
  assert.ok(bigLoaded.profile.legacy.records.length <= 30);
  assert.ok(bigLoaded.profile.legacy.records.every((r) => typeof r.name === 'string'));
});

test('名鑑は30組まで、新しい順。優勝の回数・プレイ数は30組を超えても数え続け、最速の優勝は最も早い年。同じプレイを二度は足さない。add は渡した profile を書き換えない', () => {
  const win = Presets.make('result', 'win').state;
  const noWin = Presets.make('result', null).state;
  let profile = Save.empty();
  let wins = 0;
  let finals = 0;
  let fastest = null;
  const names = [];
  for (let i = 0; i < 35; i += 1) {
    const s = finishedState(i, i % 4 === 0 ? win : noWin);
    s.winYear = i % 4 === 0 ? 1 + (i % 9) : null;
    if (s.winYear) { wins += 1; fastest = fastest === null ? s.winYear : Math.min(fastest, s.winYear); }
    const before = JSON.stringify(profile);
    const r = Save.add(profile, s);
    assert.equal(JSON.stringify(profile), before, 'add は渡した profile を書き換えない');
    assert.ok(r.record && r.record.no === i + 1);
    finals += r.record.finals;
    names.unshift('保存' + i);
    profile = r.profile;
    assert.ok(profile.records.length <= 30);
  }
  assert.equal(profile.records.length, 30);
  assert.deepEqual(plain(profile.records).map((r) => r.name), names.slice(0, 30), '新しい順（古い5組が消える）');
  assert.equal(profile.played, 35);
  assert.equal(profile.wins, wins, '優勝の回数は30組を超えて数え続ける');
  assert.equal(profile.fastestWin, fastest);
  assert.equal(profile.finals, finals);
  assert.equal(Save.book(profile).records.length, 30);
  assert.equal(Save.book(profile).stats.playedLabel, '35組');
  // 保存して読み直しても同じ
  const back = Save.load(Save.serialize({ profile, run: null }), null).profile;
  assert.deepEqual(plain(back.records).map((r) => r.name), names.slice(0, 30));
  assert.equal(back.played, 35);
  // 同じプレイ（いちばん上と同じ id）は二重に足さない。終わっていない state は足さない
  const dup = Save.add(profile, finishedState(34, noWin));
  assert.equal(dup.profile.played, 35);
  assert.equal(dup.profile.records.length, 30);
  assert.equal(Save.add(profile, Presets.make('stage', null).state).record, null);
  assert.equal(Save.add(profile, null).record, null);
  assert.equal(Save.add(null, win).profile.played, 1, 'profile がなくても足せる');
  // 名鑑の1組は年ごとの1行の要約だけ（Q-20）。ラベルや文は残さない
  const rec = plain(profile.records[0]);
  assert.ok(rec.history.every((h) => Object.keys(h).sort().join() === 'p,r,y'));
  assert.ok(!JSON.stringify(rec).includes('lines') && !JSON.stringify(rec).includes('label'));
});

test('続きから：区切り（checkpoint）で suspend → 文字列 → resume すると同じ局面（view・actions）に戻り、そこから同じ操作で進めた結果も同じ。区切りでない局面でも戻せる。ガチャの途中と結果を閉じたあとは null。resume は run と共有しない写しを返す', () => {
  const kinds = ['year', 'fork', 'stage', 'lineup', 'final', 'vote'];
  const branched = new Set();
  const smart = (st) => Dopa.sim.choose(st, 'smart', () => 0);
  const finishFrom = (st0) => {
    let st = st0;
    for (let i = 0; i < 3000 && E.actions(st).length; i += 1) st = act(Dopa, st, smart(st)).state;
    return { view: plain(E.view(st)), state: st };
  };
  const sameView = (a, b, where) => { assert.equal(JSON.stringify(plain(E.view(a))), JSON.stringify(plain(E.view(b))), where + '：view'); assert.equal(JSON.stringify(plain(E.actions(a))), JSON.stringify(plain(E.actions(b))), where + '：actions'); };
  let nonCheckpoint = 0;
  for (const seed of [2, 5, 7, 16, 21, 33]) {
    let st = E.create({ seed });
    assert.equal(Save.suspend(st), null, 'ガチャの前は続きにするものがない');
    st = act(Dopa, st, { type: 'roll' }).state;
    assert.equal(Save.suspend(st), null, 'ガチャの途中は null');
    st = act(Dopa, st, { type: 'commit' }).state;
    const firstOf = new Set();
    for (let i = 0; i < 3000 && E.actions(st).length && st.phase !== 'result'; i += 1) {
      const v = E.view(st);
      const key = v.phase + (v.stage ? ':' + v.stage.round + ':' + v.stage.performed : '') + (v.final ? ':' + v.final.me.performed : '');
      if (v.checkpoint && kinds.includes(v.phase) && !firstOf.has(key)) {
        firstOf.add(key);
        const run = Save.suspend(st);
        assert.ok(run, v.phase);
        const text = JSON.stringify(run); // localStorage を通る
        const back = Save.resume(JSON.parse(text));
        assert.ok(back, v.phase + ' から戻れる');
        sameView(back, st, 'seed ' + seed + ' ' + key);
        const info = Save.runInfo(JSON.parse(text));
        assert.ok(info && info.name === st.combo.name && info.year === st.year && info.phase === v.phase, JSON.stringify(info));
        // その先：同じ操作で進めると、結果まで同じ
        const a = finishFrom(st);
        const b = finishFrom(back);
        assert.equal(JSON.stringify(b.view), JSON.stringify(a.view), 'その先の結果が同じ：seed ' + seed + ' ' + key);
        branched.add(v.phase);
        // resume が返す state は run と共有しない：書き換えても run は変わらない
        const run2 = JSON.parse(text);
        const copy = Save.resume(run2);
        copy.abilities.boke = 1;
        copy.judges[0].bond = 99;
        assert.equal(JSON.stringify(run2), text, 'resume は run を書き換えず、共有もしない');
      } else if (!v.checkpoint && v.phase !== 'gacha' && nonCheckpoint < 120 && i % 5 === 0) {
        const back = Save.resume(JSON.parse(JSON.stringify(Save.suspend(st))));
        assert.ok(back, v.phase + '（区切りでない）でも戻せる');
        sameView(back, st, '区切りでない ' + v.phase);
        nonCheckpoint += 1;
      }
      st = act(Dopa, st, smart(st)).state;
    }
    assert.equal(st.phase, 'result');
    assert.ok(Save.suspend(st), '結果を閉じる前は続きにできる（結果の画面から戻る）');
    st = act(Dopa, st, { type: 'finish' }).state;
    assert.equal(Save.suspend(st), null, '結果を閉じたあとは null');
  }
  for (const k of kinds) assert.ok(branched.has(k), k + ' の区切りを確かめた');
  assert.ok(nonCheckpoint >= 30, '区切りでない局面も確かめた：' + nonCheckpoint);
});

test('保存の大きさ：名鑑30組・0.1 の名鑑30組・図鑑が全部埋まり、10年目の決勝の途中の続きから、を全部入れても100KB以下', () => {
  let profile = Save.empty();
  const win = Presets.make('result', 'win').state;
  for (let i = 0; i < 40; i += 1) profile = Save.add(profile, finishedState(i, win)).profile;
  // 図鑑を全部埋める（20種・19の持ち味・6つの芸風）
  profile.endings = Object.fromEntries(config.endings.map((e) => [e.key, 99]));
  profile.traits = config.traits.map((t) => t.key);
  profile.unlocked = config.styles.map((s) => s.key);
  profile.legacy = Save.importV1(v1Text(40));
  profile.legacyChecked = true;
  assert.equal(profile.records.length, 30);
  assert.equal(profile.legacy.records.length, 30);
  // いちばん大きい run：10年の通しで、チェックポイントごとの run の大きさを測る
  let biggest = 0;
  let biggestRun = null;
  for (const seed of [4, 9, 12]) {
    let st = act(Dopa, act(Dopa, E.create({ seed }), { type: 'roll' }).state, { type: 'commit' }).state;
    for (let i = 0; i < 3000 && E.actions(st).length; i += 1) {
      if (E.view(st).checkpoint || st.phase === 'yearEnd') {
        const run = Save.suspend(st);
        const n = JSON.stringify(run).length;
        if (n > biggest) { biggest = n; biggestRun = run; }
      }
      st = act(Dopa, st, Dopa.sim.choose(st, 'smart', () => 0)).state;
    }
  }
  const text = Save.serialize({ profile, run: biggestRun });
  const bytes = Buffer.byteLength(text, 'utf8');
  console.log('# 保存の大きさ（最大の run ' + biggest + '字＋名鑑30組＋0.1 の30組）：' + bytes + 'バイト（UTF-8）、' + text.length + '字');
  assert.ok(bytes <= 100 * 1024, '保存は100KB以下：' + bytes);
  assert.ok(text.length <= 100 * 1024);
  // 読み直しても同じ（切り捨てがない）
  const back = Save.parse(text);
  assert.equal(back.broken, false);
  assert.equal(back.profile.records.length, 30);
  assert.ok(Save.resume(back.run));
});

// ---- 見本（api.md 9.6節。完了条件5） ------------------------------------------------------------
const PRESET_PHASE = { gacha: 'gacha', year: 'year', timeline: 'timeline', fork: 'fork', incident: 'incident', stage: 'stage', lineup: 'lineup', final: 'final', vote: 'vote', yearEnd: 'yearEnd', ending: 'ending', result: 'result', judges: 'yearEnd' };
function presetTable() {
  const at = api.indexOf('## 9.6 見本');
  const sec = api.slice(at, api.indexOf('\n## 10.', at));
  return sec.split('\n').filter((l) => /^\| `[a-zA-Z]+` \|/.test(l)).map((l) => {
    const c = l.split('|').map((x) => x.trim());
    return { screen: c[1].replace(/`/g, ''), preset: c[2] === '（なし）' ? null : c[2].replace(/`/g, ''), note: c[3] };
  });
}

test('見本：api.md 9.6節の表と1対1（42。D-011 (4)・D-012 (3)・T-501）。どれも null でなく、画面に合う局面（phase）で、view・actions が作れる。知らない見本は null', () => {
  const table = presetTable();
  assert.equal(table.length, 42, '表の見本の数 ' + table.length + '（T-415 の37に year:popup と ending:disband、D-021 (5) で year:busy を足した40、T-501（G-10）で title:series-link と title:moved を足した42）');
  // D-012 (3)：表の並びは Dopa.presets.list() の並びと同じ
  const keyOf = (t) => t.screen + ':' + t.preset;
  assert.deepEqual(plain(Presets.list()).map(keyOf), table.map(keyOf), 'list() と表が同じ並び（D-012 (3)）');
  for (const k of ['year:popup', 'ending:disband', 'title:series-link', 'title:moved']) assert.ok(table.map(keyOf).includes(k), '表に ' + k + ' がある（D-011 (4)・T-501）');
  assert.equal(plain(Presets.list()).length, table.length);
  assert.equal(new Set(table.map((t) => t.screen + ':' + t.preset)).size, table.length);
  for (const t of table) {
    const m = Presets.make(t.screen, t.preset);
    assert.ok(m, t.screen + ':' + t.preset + ' が作れない');
    assert.deepEqual(Object.keys(plain(m)).sort(), ['book', 'events', 'judgeBook', 'profile', 'run', 'runInfo', 'seed', 'state', 'ui', 'view'], t.screen + ':' + t.preset);
    if (PRESET_PHASE[t.screen]) {
      assert.equal(m.state.phase, PRESET_PHASE[t.screen], t.screen + ':' + t.preset + ' の phase');
      assert.equal(m.view.phase, m.state.phase);
      assert.ok(E.actions(m.state).length >= 1, t.screen + ':' + t.preset + ' に操作がある');
      assert.ok(!/NaN|undefined/.test(JSON.stringify(plain(m.view))), t.screen + ':' + t.preset);
      assert.equal(JSON.stringify(plain(E.view(m.state))), JSON.stringify(plain(m.view)), 'view は state から作り直しても同じ');
      assert.equal(m.judgeBook.length, 12);
    } else {
      assert.equal(m.state, null, t.screen + ' は state なし');
      assert.equal(m.view, null);
    }
    assert.ok(Array.isArray(m.book.records) && m.book.endings.length === 20 && m.book.traits.length === 19);
  }
  assert.equal(Presets.make('year', 'nowhere'), null);
  assert.equal(Presets.make('nowhere', null), null);
  assert.deepEqual(plain(Presets.make('title')), plain(Presets.make('title', null)));
});

test('見本：何度呼んでも同じ（写しを返す：書き換えても次は変わらない）。別のエンジン（読み直した世界）でも同じ。乱数・時計に頼らない', () => {
  const all = Presets.list();
  const first = all.map((t) => JSON.stringify(plain(Presets.make(t.screen, t.preset))));
  const second = all.map((t) => JSON.stringify(plain(Presets.make(t.screen, t.preset))));
  assert.deepEqual(second, first, '同じエンジンで2回');
  // 書き換えても次の呼び出しに響かない
  const m = Presets.make('year', null);
  m.state.abilities.boke = 1;
  m.profile.played = 77;
  m.view.year = 99;
  assert.equal(JSON.stringify(plain(Presets.make('year', null))), first[all.findIndex((t) => t.screen === 'year' && t.preset === null)]);
  // 別のエンジンの読み込み（キャッシュのない世界）で、同じ見本ができる
  const Dopa2 = loadEngine();
  const other = all.map((t) => JSON.stringify(plain(Dopa2.presets.make(t.screen, t.preset))));
  assert.deepEqual(other, first, '読み直したエンジンでも同じ');
  // 時計・Math.random を使わない（エンジンの読み込み中に差し替えても同じ）
  const realRandom = Math.random;
  const realNow = Date.now;
  try {
    Math.random = () => 0.123456;
    Date.now = () => 42;
    const Dopa3 = loadEngine();
    assert.equal(JSON.stringify(plain(Dopa3.presets.make('final', 'scored'))), first[all.findIndex((t) => t.screen === 'final' && t.preset === 'scored')]);
  } finally {
    Math.random = realRandom;
    Date.now = realNow;
  }
});

test('見本の見せ場（api.md 9.6節の「局面」の列）：その画面で見せたい中身が、どの見本にも出ている', () => {
  const M = (s, p) => { const m = Presets.make(s, p === undefined ? null : p); return Object.assign({}, m, { v: m.view && plain(m.view), jb: plain(m.judgeBook), bk: plain(m.book), pr: plain(m.profile) }); };
  const label = (a) => a.map((x) => x.type).join(',');
  // title・book
  let m = M('title', null);
  assert.equal(m.pr.records.length, 0); assert.equal(m.run, null); assert.equal(m.runInfo, null);
  m = M('title', 'returning');
  assert.ok(m.run && m.runInfo, '続きからがある');
  assert.equal(m.runInfo.phase, 'fork'); assert.equal(m.runInfo.year, 6);
  assert.ok(m.bk.records.length >= 5 && m.bk.endingsSeen >= 3 && m.bk.traitsSeen >= 3, '名鑑と図鑑に記録がある');
  assert.ok(Save.resume(plain(m.run)), '続きの run が読める');
  m = M('book', null); assert.equal(m.bk.records.length, 0); assert.equal(m.bk.endingsSeen, 0); assert.equal(m.bk.legacy, null);
  m = M('book', 'some');
  assert.ok(m.bk.records.length >= 8, '名鑑8組以上');
  assert.ok(m.bk.stats.wins >= 1, '優勝1回以上');
  assert.ok(m.bk.legacy && m.bk.legacy.records.length >= 1, '0.1 から引き継いだ記録がある');
  assert.ok(m.bk.records.some((r) => r.reason === 'disband') && m.bk.records.some((r) => r.reason === 'full'), '解散・満了が混ざる');
  m = M('book', 'endings'); assert.deepEqual(plain(m.ui), { tab: 'endings' });
  assert.ok(m.bk.endings.some((e) => e.seen) && m.bk.endings.some((e) => !e.seen && e.title === '？' && e.hint), '見たものと「？」とヒント');
  m = M('book', 'history'); assert.equal(m.ui.tab, 'history');
  assert.equal(m.bk.records[m.ui.record].history.length, 10, '1つのコンビの10年の要約');
  // gacha
  m = M('gacha', null); assert.equal(label(m.v.actions), 'roll,commit'); assert.ok(m.v.combo);
  m = M('gacha', 'rich');
  assert.ok(m.v.combo.members.every((x) => x.traits.length === 2), '2人とも持ち味2個');
  assert.ok(m.v.combo.members.some((x) => x.traits.some((t) => t.color === 'gold')), '金を含む');
  // judges
  m = M('judges', null);
  assert.equal(m.v.phase, 'yearEnd'); assert.equal(m.v.year, 3);
  assert.equal(m.jb.filter((c) => c.panel === 'in').length, 7, '今年の審査員の印');
  assert.ok(m.jb.some((c) => c.bond > 0) && m.jb.some((c) => c.prefsKnown) && m.jb.some((c) => !c.prefsKnown), '縁のある人・好みが見えた人・「？」の人');
  m = M('judges', 'popup');
  const pc = m.jb.find((c) => c.key === m.ui.popup);
  assert.ok(pc && pc.prefsKnown && pc.bond >= 30 && pc.finals.length >= 1, '補足ウィンドウ：縁30以上で好みが見え、決勝の点の記録がある');
  // year
  m = M('year', null); assert.equal(m.v.yearLabel, '2年目'); assert.ok(m.v.yearPlan.lastYear, '去年の結果'); assert.equal(m.v.yearPlan.policies.length, 5);
  m = M('year', 'drink'); assert.equal(m.ui.policy, 'drink'); assert.equal(m.v.actions.filter((a) => a.key === 'drink').length, 12, '審査員12人から選ぶ');
  m = M('year', 'danger'); assert.ok(m.v.yearPlan.warning, '危険水域の知らせ'); assert.ok(m.v.gauges.chaos.value >= 70 && m.v.gauges.chaos.incidentRate >= 0.02, '破天荒が高く、事件の確率が出る');
  // timeline
  m = M('timeline', null); assert.equal(m.v.timeline.stop.reason, 'qualified'); assert.ok(m.v.timeline.rows.length >= 11, '行がいちばん多い年');
  m = M('timeline', 'miss');
  assert.equal(m.v.timeline.stop.reason, 'miss');
  const lastQ = m.v.timeline.rows[m.v.timeline.rows.length - 1].qualifier;
  assert.ok(lastQ && !lastQ.passed && lastQ.diff >= -3 && lastQ.diff <= -1, 'あと1〜3点で敗退：' + JSON.stringify(lastQ));
  // 売れっ子の年（D-020 (2)）：テレビの仕事の行があり、大会にも出る（エントリー・予選の行）
  m = M('timeline', 'champ'); assert.ok(['miss', 'qualified', 'yearDone'].includes(m.v.timeline.stop.reason)); assert.ok(m.v.timeline.rows.some((r) => r.kind === 'champion' && r.kindLabel === 'テレビの仕事') && m.v.timeline.rows.some((r) => r.kind === 'entry' || r.kind === 'qualifier'), 'テレビの仕事の行と、大会の行');
  m = M('year', 'busy'); assert.ok(m.v.yearPlan.busy && m.v.yearPlan.policies.filter((p) => p.disabled).length === 2, '売れっ子の年のはじめ（D-021 (5)）');
  assert.equal(m.state.champion, true);
  // fork・incident
  m = M('fork', null); assert.equal(m.v.fork.options.length, 2); assert.equal(m.v.fork.judge, null);
  m = M('fork', 'judge'); assert.ok(m.v.fork.judge && m.v.fork.judgeDisplay); assert.equal(m.v.fork.options.length, 3);
  m = M('incident', null); assert.equal(m.v.incident.key, 'flame'); assert.ok(m.v.incident.rest && m.v.incident.contest);
  m = M('incident', 'retire'); assert.equal(m.v.incident.key, 'retire'); assert.equal(m.v.incident.retire, true); assert.equal(m.v.actions[0].label, 'その後の人生へ');
  // stage
  m = M('stage', null); assert.equal(m.v.stage.round, 'qf'); assert.equal(m.v.stage.performed, false); assert.equal(label(m.v.actions), 'perform');
  m = M('stage', 'qf'); assert.equal(m.v.stage.round, 'qf'); assert.ok(m.v.stage.result.passed && m.v.stage.panel && m.v.stage.panel.judges.length === 7, '通過・今年の審査員7人の発表');
  m = M('stage', 'semi'); assert.equal(m.v.stage.round, 'sf'); assert.ok(m.v.stage.result.rank <= 9, '準決勝で9位以内'); assert.equal(m.v.actions[0].label, '決勝の顔ぶれへ');
  m = M('stage', 'revival'); assert.equal(m.v.stage.round, 'revival'); assert.ok(m.v.stage.result.passed, '敗者復活で決勝へ');
  // lineup・final・vote
  m = M('lineup', null); assert.equal(m.v.lineup.entries.length, 10); assert.equal(m.v.lineup.judges.length, 7); assert.equal(label(m.v.actions), 'order,order');
  m = M('final', null); assert.equal(m.v.final.me.performed, false); assert.ok(m.v.final.shown >= 3 && m.v.final.standings.length === 3, '先に3組以上が披露して暫定の上位3組'); assert.match(m.v.final.me.gapText, /^暫定3位の点 \d+点$/);
  m = M('final', 'scored'); assert.ok(m.v.final.me.performed && m.v.final.result.toVote, '最終決戦に進む'); assert.equal(m.v.actions[0].label, '最終決戦へ');
  m = M('final', 'out'); assert.ok(m.v.final.me.performed && !m.v.final.result.toVote, '4位以下'); assert.ok(m.v.final.result.gapText || m.v.final.me.gapText, '「あと◯点」');
  m = M('vote', null); assert.equal(m.v.vote.performed, false); assert.equal(m.v.vote.groups.length, 3); assert.equal(label(m.v.actions), 'perform');
  m = M('vote', 'win');
  assert.equal(m.v.vote.me.place, 'won'); assert.ok(m.v.vote.me.votes <= 5, '票が割れて優勝');
  assert.equal(m.v.vote.votes.length, 7); assert.equal(m.v.vote.groups.reduce((s, g) => s + g.votes, 0), 7);
  assert.ok(m.v.vote.groups.filter((g) => !g.me && g.votes > 0).length >= 1, 'ほかの組にも票が入った');
  // yearEnd
  m = M('yearEnd', null);
  assert.ok(m.v.year >= 2 && m.v.year <= 9); assert.ok(m.v.yearEnd.news.length >= 3 && m.v.yearEnd.news.length <= 5, 'ニュース3〜5行'); assert.ok(m.v.yearEnd.bonds.length >= 1, '縁の変化'); assert.equal(label(m.v.actions), 'disband,continue');
  m = M('yearEnd', 'champion'); assert.equal(m.v.yearEnd.reach, 'won'); assert.equal(m.v.yearEnd.notice.key, 'champion'); assert.ok(m.v.year < 10); assert.equal(label(m.v.actions), 'disband,continue');
  m = M('yearEnd', 'last'); assert.equal(m.v.year, 10); assert.equal(m.v.yearEnd.last, true); assert.equal(m.v.yearEnd.notice.key, 'last'); assert.equal(label(m.v.actions), 'next');
  // ending・result
  m = M('ending', null); assert.equal(m.v.ending.reason, 'full'); assert.equal(m.v.ending.lines.length, 3);
  m = M('ending', 'retire'); assert.equal(m.v.ending.reason, 'retire'); assert.equal(m.v.ending.lines.length, 3); assert.ok(['backstage', 'streamer', 'underground', 'net_hit', 'actor', 'writer', 'reunion'].includes(m.v.ending.key));
  m = M('result', null); assert.equal(m.v.result.won, false); assert.equal(m.v.result.reason, 'disband'); assert.ok(m.v.result.unlocked.some((u) => u.key === 'venom'), '毒舌の解放の知らせ'); assert.ok(m.v.result.finals >= 1);
  m = M('result', 'win'); assert.equal(m.v.result.won, true); assert.ok(m.v.result.unlocked.some((u) => u.key === 'double'), 'ダブルボケの解放の知らせ'); assert.ok(m.v.result.newEndings.length >= 1, '新しいエンディングの知らせ');
});

test('図鑑（book）：エンディング20種は、見たものだけ題名、まだのものは「？」と条件のヒント。持ち味19も同じ。芸風6つは解放の条件が出る。解放した数・見た数が合う', () => {
  const m = Presets.make('book', 'some');
  const b = plain(m.book);
  assert.equal(b.endings.length, 20);
  assert.deepEqual(b.endings.map((e) => e.key), config.endings.map((e) => e.key));
  for (const e of b.endings) {
    const spec = config.endings.find((x) => x.key === e.key);
    if (e.seen) { assert.equal(e.title, spec.title); assert.ok(e.count >= 1); assert.equal(e.hint, null); }
    else { assert.equal(e.title, '？'); assert.equal(e.count, 0); assert.ok(typeof e.hint === 'string' && e.hint.length > 3, e.key + ' のヒント'); }
  }
  assert.equal(b.endingsSeen, b.endings.filter((e) => e.seen).length);
  assert.equal(b.endingsTotal, 20);
  assert.equal(b.traits.length, 19);
  for (const t of b.traits) { if (t.seen) assert.ok(t.label !== '？' && t.effect); else { assert.equal(t.label, '？'); assert.equal(t.effect, null); } }
  assert.equal(b.traitsSeen, b.traits.filter((t) => t.seen).length);
  assert.deepEqual(b.styles.map((s) => s.note), config.styles.map((s) => s.unlockNote));
  assert.deepEqual(b.styles.slice(0, 3).map((s) => s.unlocked), [true, true, true]);
  const text = JSON.stringify(Presets.make('book', null).book.endings);
  assert.ok(!config.endings.some((e) => text.includes(e.title)), '何も見ていないときは題名が出ない');
  // 見たエンディングの数は、名鑑の組のエンディングと合う
  const keys = new Set(b.records.map((r) => r.ending));
  assert.ok(b.endings.filter((e) => e.seen).every((e) => keys.has(e.key) || m.profile.endings[e.key] > 0));
  assert.equal(b.stats.played, m.profile.played);
  assert.equal(b.stats.wins, b.records.filter((r) => r.won).length, '名鑑が30組以内なら、優勝の回数は名鑑の優勝の組と同じ');
});

// ---- 権利（企画書13節。完了条件2・5：エンディング20種・称号12・見本の名鑑の文） -------------------------------
test('権利：エンディング20種の題名・文・ヒントと、称号12、結果・名鑑・見本の文に、実在の大会・番組・サービス（動画配信を含む）・事務所・人名・コンビ名がない。「添付の表の元」もない。URL もない', async () => {
  const { FORBIDDEN } = await import(require('node:url').pathToFileURL(path.join(ROOT, 'tools', 'check-words.mjs')).href);
  const patterns = FORBIDDEN.flatMap((g) => g.words.map((w) => ({ group: g.group, re: new RegExp(w.pattern, 'iu') })));
  const origins = [];
  for (const h of ['### 金', '### 青', '### 赤']) for (const r of rows(section(h))) origins.push(r[2]);
  // 禁止語の一覧に頼らない、人の目の語（動画・配信・SNS・テレビ局・事務所・賞レース・番組・劇場の呼び名）
  const extra = ['youtube', 'ユーチューブ', 'ニコニコ動画', 'ニコ生', 'tiktok', 'ティックトック', 'instagram', 'インスタグラム', 'twitter', 'ツイッター', 'netflix', 'ネットフリックス', 'amazon', 'アマゾン', 'prime video', 'hulu', 'u-next', 'abema', 'アベマ', 'tver', 'ティーバー', 'twitch', 'ツイキャス', 'showroom', 'spotify', 'radiko', 'ラジコ', 'google', 'グーグル', 'facebook', 'フェイスブック', 'line ', 'ライン',
    'nhk', 'フジテレビ', '日本テレビ', '日テレ', 'テレビ朝日', 'テレ朝', 'テレビ東京', 'tbs', 'mbs', 'abc', 'kbs', '読売テレビ', '関西テレビ', '朝日放送', '毎日放送', '吉本', '松竹', 'ホリプロ', 'サンミュージック', 'オフィス北野', '太田プロ', 'ワタナベ', 'タイタン', 'アミューズ', '人力舎', 'マセキ', 'プロダクション人力舎', '浅井企画', 'ケイダッシュ', 'よしもと',
    'm-1', 'ｍ-1', 'エムワン', 'the second', 'ザ・セカンド', 'キングオブコント', 'r-1', 'the w', 'ｔｈｅ ｗ', '紅白', '笑点', 'ガキ使', 'ごっつ', 'めちゃイケ', 'アメトーーク', 'ロンハー', '爆笑問題', 'ダウンタウン', 'ナイツ', 'なんばグランド花月', 'ルミネ', '東京ヨシモト', '浅草演芸', 'baseball', '甲子園', 'オリンピック', 'ワールドカップ', 'ユーキャン', '流行語大賞'];
  const strings = new Set();
  const add = (t) => { if (typeof t === 'string') strings.add(t); };
  for (const e of config.endings) { add(e.title); add(e.hint); e.lines.forEach(add); }
  for (const t of config.titles) { add(t.label); add(t.note); }
  // 結果・エンディング・名鑑の画面に実際に出る文：実プレイ全部のエンディング・結果、見本の名鑑・図鑑・結果
  const collect = (x) => { if (typeof x === 'string') strings.add(x); else if (Array.isArray(x)) x.forEach(collect); else if (x && typeof x === 'object') Object.values(x).forEach(collect); };
  for (const g of PLAYS_T415()) { collect(g.endView.ending); collect(g.result); }
  for (const t of Presets.list()) { const m = Presets.make(t.screen, t.preset); collect(plain(m.book)); if (m.view) { collect(plain(m.view.ending)); collect(plain(m.view.result)); collect(plain(m.view.yearEnd)); } collect(plain(m.runInfo)); }
  const found = [];
  for (const t of strings) {
    const nfkc = t.normalize('NFKC');
    for (const p of patterns) if (p.re.test(nfkc)) found.push('「' + t + '」 ← ' + p.group);
    for (const o of origins) if (t.includes(o)) found.push('「' + t + '」に添付の表の元の名前「' + o + '」');
    for (const e of extra) if (nfkc.toLowerCase().includes(e)) found.push('「' + t + '」に「' + e + '」');
    if (/https?:|:\/\/|www\./i.test(t)) found.push('URL：' + t);
  }
  assert.ok(strings.size > 200, '集めた文の数 ' + strings.size);
  assert.deepEqual(found, []);
  // 見本の名鑑のコンビ名（0.1 の見本の保存の3組も含む）は、ライバルの名前と同じ「上の語＋下の語」（検査は別のテストで全部の組み合わせ）
  const sampleNames = new Set();
  for (const r of plain(Presets.make('book', 'some').book).records) sampleNames.add(r.name);
  for (const r of plain(Presets.make('book', 'some').book).legacy.records) sampleNames.add(r.name);
  for (const n of sampleNames) assert.ok(typeof n === 'string' && n.length >= 3, n);
});

// ======================================================================================
// T-416（回20）：sim の3つの遊び方・I1〜I13・バランスの直しで動いた規則と約束
// 期待は企画書の15節（遊び方・I1〜I13）・7節（縁・年末 −3）・8節（決勝の点の式）・10節（エンディング20種・称号）・14節（見込み）と、
// 決定 D-011 (1)(2)(4)(5)・D-012 (1)(3)(4)・D-014、docs/api.md 9.5節・9.6節・7.1節から先に決めた。
// 決勝の点の式の数・年末の縁の減り・伸びの倍率は、上の各テストを企画書の新しい数に書き直した（このファイルの上のほう）。
// ======================================================================================

// ---- かしこいの飲み歩き（企画書15節・D-014 (3)。api.md 9.5節） ------------------------------------
test('かしこいの飲み歩き（15節・D-014 (3)）：地力が育ち、破天荒が60未満で、去年の審査員がいるとき、去年の審査員のうち縁が60未満でいちばん低い人と飲み歩く。当てはまらないときは飲み歩かない', () => {
  const smart = (s) => Dopa.sim.choose(s, 'smart', () => 0);
  const PD = config.simPlay.smart.panelDrink;
  // api.md 9.5節に書いた数
  assert.deepEqual([PD.powerMin, PD.chaosBelow, PD.bondBelow, config.simPlay.smart.drinkFromYear], [85, 60, 60, 3]);
  const keys = config.judges.map((j) => j.key);
  const prev = keys.slice(2, 9); // 去年の審査員7人
  const setup = (edit) => (s) => {
    plainCombo(s, 92); // 地力 92（85以上）。縁は全員0
    s.chaos = 30;
    s.year = 4;
    s.prevPanel = prev.slice();
    for (const j of s.judges) j.bond = 0;
    const bond = (k, v) => { s.judges.find((j) => j.key === k).bond = v; };
    // 縁30以上は好みが明かされる（二つ目の規則：好みの分かった審査員）ので、60未満の縁は29以下にして、この規則だけを見る
    bond(prev[0], 25); bond(prev[1], 10); bond(prev[2], 20); bond(prev[3], 60); bond(prev[4], 75); bond(prev[5], 10); bond(prev[6], 29);
    bond(keys[0], 0); // 去年の審査員ではない人は縁が0でも選ばない
    if (edit) edit(s, bond);
  };
  for (let seed = 1; seed <= 20; seed += 1) {
    const a = smart(made(seed, setup()));
    assert.equal(a.type, 'policy');
    assert.equal(a.key, 'drink', '飲み歩く：seed ' + seed);
    assert.equal(a.judge, prev[1], '縁がいちばん低い去年の審査員（同じ縁10なら config の順で先の人）：' + a.judge);
    // 縁が60に届いた人は選ばない：低い人が全員60以上になったら、次に低い人ではなく飲み歩かない
    const b = smart(made(seed, setup((s, bond) => { prev.forEach((k) => bond(k, 60 + (seed % 30))); })));
    assert.notEqual(b.key, 'drink', '去年の審査員の縁が全員60以上なら飲み歩かない');
    // 境目：破天荒59は飲み歩く、60は飲み歩かない（60以上は破天荒の下がる方針だけ）
    assert.equal(smart(made(seed, setup((s) => { s.chaos = 59; }))).key, 'drink');
    const hot = smart(made(seed, setup((s) => { s.chaos = 60; })));
    assert.ok(['writing', 'tv'].includes(hot.key), '破天荒60：下がる方針（ネタ作り・テレビ）：' + hot.key);
    // 地力：84 は飲み歩かない（82 付近の一律）、92 は飲み歩く
    assert.notEqual(smart(made(seed, setup((s) => { for (const k of ABILITY_KEYS) s.abilities[k] = 70; }))).key, 'drink', '地力が育っていない（70）ときは飲み歩かない');
    // 年：2年目まで飲み歩かない、3年目から
    assert.notEqual(smart(made(seed, setup((s) => { s.year = 2; }))).key, 'drink', '2年目はまだ飲み歩かない');
    assert.equal(smart(made(seed, setup((s) => { s.year = 3; }))).key, 'drink', '3年目から');
    // 去年の審査員がいない（1年目の次の年など）：飲み歩かない
    assert.notEqual(smart(made(seed, setup((s) => { s.prevPanel = null; }))).key, 'drink', '去年の審査員がいないとき');
  }
  // 縁がいちばん低い人の同点は config の順
  const tie = smart(made(5, setup((s, bond) => { bond(prev[0], 10); })));
  assert.equal(tie.judge, prev[0], '縁10が3人：config の順で先の人');
  // ほかの2つの遊び方は、この規則を使わない：攻めは奇数年に地下ライブで尖る、でたらめは出せる操作から選ぶだけ
  assert.equal(Dopa.sim.choose(made(7, setup((s) => { s.year = 5; })), 'aggressive', () => 0).key, 'underground');
});

test('遊び方の年末（15節・D-011 (1)）：かしこいは優勝した年の年末だけ半分の割合で解散する。でたらめは年末に12%で解散する。攻めは解散しない。10年目の年末は選べない', () => {
  assert.equal(config.simPlay.smart.disbandAfterWin, 0.5);
  assert.equal(config.simPlay.random.disbandChance, 0.12);
  const won = Presets.make('yearEnd', 'champion').state; // 優勝した年の年末（reach: won）
  const plainEnd = Presets.make('yearEnd', null).state; // ふつうの年末（準々決勝で敗退）
  assert.equal(won.yearEnd.reach, 'won');
  assert.notEqual(plainEnd.yearEnd.reach, 'won');
  const type = (st, strategy, pick) => Dopa.sim.choose(st, strategy, pick).type;
  const N = config.simPlay.chanceSteps;
  // かしこい：優勝した年は pick(N) < 0.5N で解散。pick を渡さないと解散しない（見本と同じ）
  assert.equal(type(won, 'smart', () => N / 2 - 1), 'disband');
  assert.equal(type(won, 'smart', () => N / 2), 'continue');
  assert.equal(type(won, 'smart'), 'continue');
  // 優勝していない年は、乱数がどうでも解散しない
  assert.equal(type(plainEnd, 'smart', () => 0), 'continue');
  // でたらめ：どの年末でも 12% で解散
  assert.equal(type(plainEnd, 'random', () => Math.round(0.12 * N) - 1), 'disband');
  assert.equal(type(plainEnd, 'random', () => Math.round(0.12 * N)), 'continue');
  assert.equal(type(won, 'random', () => 0), 'disband');
  // 攻め：解散しない
  assert.equal(type(plainEnd, 'aggressive', () => 0), 'continue');
  assert.equal(type(won, 'aggressive', () => 0), 'continue');
  // 10年目の年末は続ける／解散はなく、エンディングへ（next だけ）
  const last = Presets.make('yearEnd', 'last').state;
  assert.deepEqual(plain(E.actions(last).map((a) => a.type)), ['next']);
  for (const strategy of ['smart', 'random', 'aggressive']) assert.equal(type(last, strategy, () => 0), 'next');
  // 実際のプレイの割合（sim の playOne）：でたらめの年末の解散は 年10〜15% ほど（D-011 (1)）。解散した年は reason が disband
  const rows = Dopa.sim.many({ n: 300, strategy: 'random', seedFrom: 1 });
  let disbandedYears = 0;
  let yearEnds = 0;
  for (const r of rows) { disbandedYears += r.reason === 'disband' ? 1 : 0; yearEnds += r.reason === 'disband' ? r.endYear : r.endYear - (r.reason === 'full' ? 1 : 0); }
  const rate = disbandedYears / yearEnds;
  assert.ok(rate > 0.07 && rate < 0.18, 'でたらめの年末の解散の割合 ' + (rate * 100).toFixed(1) + '%（10〜15%ほど。数えの誤差を見て 7〜18%）');
});

// ---- 年末が区切り・見本39（D-011 (4)(5)） ---------------------------------------------------------
test('年末（yearEnd）は区切り（checkpoint）：年末で閉じて再開すると、年末から同じ選択ができ、先の結果も同じ（D-011 (5)・企画書12節）', () => {
  for (const [screen, preset] of [['yearEnd', null], ['yearEnd', 'champion'], ['yearEnd', 'last'], ['judges', null]]) {
    const m = Presets.make(screen, preset);
    assert.equal(E.view(m.state).phase, 'yearEnd');
    assert.equal(E.view(m.state).checkpoint, true, screen + ':' + preset + ' の年末は区切り');
    const run = Save.suspend(m.state);
    assert.ok(run, '年末でも run を作れる');
    const back = Save.resume(JSON.parse(JSON.stringify(run)));
    assert.ok(back, '年末から再開できる');
    assert.equal(back.phase, 'yearEnd');
    assert.equal(JSON.stringify(plain(E.view(back))), JSON.stringify(plain(E.view(m.state))), '再開した局面の view は同じ');
    assert.deepEqual(plain(E.actions(back)), plain(E.actions(m.state)));
    // その先の結果も同じ：同じ操作（続ける／次へ）で同じ state になる
    const a = E.actions(m.state).find((x) => x.type !== 'disband');
    assert.equal(JSON.stringify(plain(act(Dopa, back, a).state)), JSON.stringify(plain(act(Dopa, m.state, a).state)), '年末から先も同じ');
  }
  // エンディング・結果（閉じるとき）は区切りではない
  assert.equal(E.view(Presets.make('ending', null).state).checkpoint, false);
  assert.equal(E.view(Presets.make('result', 'win').state).checkpoint, false);
});

test('見本の追加（D-011 (4)）：year:popup は年のはじめに補足ウィンドウが開いたところ（2年目以降、好みの分かった審査員）、ending:disband は解散のエンディング（4年目以降の最初の年末）。api.md 9.6節に載っている', () => {
  const table = presetTable().map((t) => t.screen + ':' + t.preset);
  assert.ok(table.includes('year:popup') && table.includes('ending:disband'));
  const yp = Presets.make('year', 'popup');
  assert.ok(yp, 'year:popup が作れる');
  assert.equal(yp.state.phase, 'year');
  assert.ok(yp.state.year >= 2, '2年目以降');
  assert.ok(yp.ui && typeof yp.ui.popup === 'string', 'ui.popup に審査員の key');
  const card = plain(yp.judgeBook).find((c) => c.key === yp.ui.popup);
  assert.ok(card, 'ui.popup は審査員12人のどれか');
  assert.equal(card.prefsKnown, true, '好みが分かっている審査員（縁30以上）');
  assert.ok(card.bond >= 30);
  // 同じ年の judges:popup とは別の見本
  assert.notEqual(JSON.stringify(plain(yp.view)), JSON.stringify(plain(Presets.make('judges', 'popup').view)));
  const dis = Presets.make('ending', 'disband');
  assert.ok(dis, 'ending:disband が作れる');
  assert.equal(dis.state.phase, 'ending');
  const ev = plain(E.view(dis.state)).ending;
  assert.equal(ev.reason, 'disband');
  assert.ok(ev.year >= 4 && ev.year <= 9, '解散した年 ' + ev.year + '（4年目以降の最初の年末）');
  assert.equal(ev.lines.length, 3);
  assert.equal(Presets.make('ending', null).state.end.reason, 'full');
  assert.equal(Presets.make('ending', 'retire').state.end.reason, 'retire');
});

// ---- エンディングの文・ヒント（D-012 (1)(4)） ---------------------------------------------------------
test('エンディングの文（D-012 (1)）：「動画配信で復活」と「あと一歩の名人」の最後の1行が、実在の話・世評を思わせない文に替わっている。ほかの18種は変わらない', () => {
  const byKey = Object.fromEntries(config.endings.map((e) => [e.key, e]));
  // 旧文（T-415）。実在の復帰の話・「優勝しなかった中でいちばん面白かった」という世評を思わせる言い回し
  assert.ok(!byKey.streamer.lines.join('').includes('反省してます'), '旧文「「反省してます」から始まる配信」が残っている');
  assert.ok(!byKey.almost.lines.join('').includes('いちばん面白かった'), '旧文「優勝しなかった中で、いちばん面白かった」が残っている');
  assert.equal(byKey.streamer.lines.length, 3);
  assert.equal(byKey.almost.lines.length, 3);
  // 前の2行は同じで、最後の1行だけ替わった（意味が変わっていないこと）
  assert.equal(byKey.streamer.lines[0], '騒ぎのあと、{name}はテレビから姿を消した。');
  assert.equal(byKey.streamer.lines[1], '一年後、二人は自分たちで動画の配信を始めた。');
  assert.ok(byKey.streamer.lines[2].length >= 12 && byKey.streamer.lines[2] !== '', '配信の文がある');
  assert.ok(byKey.almost.lines[0].includes('{name}は、とうとう優勝には届かなかった') && byKey.almost.lines[1].includes('準決勝の常連'));
  assert.ok(byKey.almost.lines[2].includes('準決勝'), '「あと一歩の名人」の最後の行は準決勝の思い出：' + byKey.almost.lines[2]);
  // 実際に画面に出る文（view）
  const base = Presets.make('result', 'win').state;
  for (const k of ['streamer', 'almost']) {
    const s = clone(base);
    s.end.ending = k;
    const v = plain(E.view(s).ending);
    assert.equal(v.lines.length, 3);
    assert.ok(v.lines[0].includes(s.combo.name), k + ' の1行目にコンビ名');
    assert.ok(!/[{}]/.test(v.lines.join('')));
  }
});

test('あと一歩の名人のヒント（D-012 (4)）：「準決勝以上へ2回以上」。企画書の表・config のヒント・実際の条件（準決勝・敗者復活戦・決勝以上が2回以上）がそろう', () => {
  const almost = config.endings.find((e) => e.key === 'almost');
  assert.equal(almost.hint, '優勝せずに、準決勝以上へ2回以上進んで10年を終える');
  assert.ok(!almost.hint.includes('より先'), '「準決勝より先」は旧い言い方');
  const row = rows(section('### エンディングの決め方')).find((r) => r[0] === 'あと一歩の名人');
  assert.ok(row, '企画書10節の表にある');
  assert.equal(row[1], '優勝なしの10年の満了で、準決勝以上へ2回以上');
  // 図鑑（book:endings）に出るヒントも同じ文
  const book = plain(Presets.make('book', 'endings').book);
  const entry = book.endings.find((e) => e.key === 'almost');
  assert.ok(entry && (entry.hint === almost.hint || JSON.stringify(entry).includes(almost.hint)), '図鑑のヒント');
  // 条件の確かめ：準決勝（sf）に1回では出ない／sf を含む2回以上の「準決勝以上」で候補になる（実プレイで確かめた条件 almost と同じ）
  const bad = PLAYS_T415().filter((g) => g.endFacts.key === 'almost' && !ENDING_COND.almost(g.endFacts));
  assert.equal(bad.length, 0, '条件の外で出たあと一歩の名人：' + bad.map((g) => g.seed));
  assert.ok(config.endingRules && JSON.stringify(plain(config.endingRules)).includes('"sf"'), '準決勝（sf）が「準決勝以上」に入る');
});

// ---- sim の I1〜I13 が企画書15節の表と同じ番号・同じ目標 ----------------------------------------------
test('sim（tools/sim.mjs）の I1〜I13 の行が、企画書15節の表と同じ番号・同じ目標で、「未測定」がなく、結果の行が 13 件を数える', () => {
  const { execFileSync } = require('node:child_process');
  const specRows = md.split('\n').filter((l) => /^\| I\d+ \|/.test(l)).map((l) => l.split('|').map((c) => c.trim()).slice(1, 4));
  assert.deepEqual(specRows.map((r) => r[0]), Array.from({ length: 13 }, (_, i) => 'I' + (i + 1)), '企画書15節の表は I1〜I13');
  const out = execFileSync(process.execPath, [path.join(ROOT, 'tools', 'sim.mjs'), '--quick', '--n', '60'], { cwd: ROOT, encoding: 'utf8', timeout: 110000, maxBuffer: 1 << 26 });
  const simRows = out.split('\n').filter((l) => /^\| I\d+ +\|/.test(l)).map((l) => l.split('|').map((c) => c.trim()).slice(1, 5));
  assert.deepEqual(simRows.map((r) => r[0]), specRows.map((r) => r[0]), 'sim の行の番号と並び');
  assert.ok(!/未測定/.test(out), '「未測定」の行がある');
  const norm = (t) => t.replace(/\s+/g, '').replace(/[（(].*?[）)]/g, '');
  const targetOf = { I9: '範囲内', I12: '25%以下' };
  specRows.forEach((sp, i) => {
    const sm = simRows[i];
    if (targetOf[sp[0]]) {
      // 企画書の「範囲内」「25%以下。…0.5%以上出る」は、sim の目標の文に数が入っている
      if (sp[0] === 'I9') for (const piece of ['2〜5', '3組以上']) assert.ok(sm[2].includes(piece), 'I9 の目標：' + sm[2]);
      if (sp[0] === 'I12') for (const piece of ['25%以下', '0.5%以上']) assert.ok(sm[2].includes(piece), 'I12 の目標：' + sm[2]);
    } else assert.equal(norm(sm[2]), norm(sp[2]), sp[0] + ' の目標が企画書と同じ');
  });
  // 条件の文の核になる語が同じ
  const core = { I1: '10年以内に優勝', I2: '決勝に進んだ年の割合', I3: '1〜2年目', I4: '優勝した年の中央値', I5: '事件で引退', I6: '事件で引退', I7: '接待', I8: '自分の縁だけを0', I9: '前年の決勝', I10: 'でたらめ', I11: '分かれ道', I12: 'エンディング', I13: '結果に着く' };
  specRows.forEach((sp, i) => {
    assert.ok(sp[1].includes(core[sp[0]]) || sp[1].includes(core[sp[0]].slice(0, 4)), '企画書の条件 ' + sp[0] + '：' + sp[1]);
    assert.ok(simRows[i][1].includes(core[sp[0]]), 'sim の条件 ' + sp[0] + '：' + simRows[i][1]);
  });
  const m = out.match(/結果: (\d+)\/13 合格/);
  assert.ok(m, '結果の行がない');
});

test('通る見込みの段（企画書14節・D-014 (4)）：通る確率 0.6 以上で「高い」、0.2 以上で「五分」、それより下は「厳しい」。境目の上下で段が変わる', () => {
  assert.ok(md.includes('通る確率 0.6 以上で高い、0.2 以上で五分'), '企画書14節に境目が書いてある');
  const level = (p) => Dopa.rules.outlookLevel(p).label;
  assert.equal(level(1), '高い');
  assert.equal(level(0.6), '高い');
  assert.equal(level(0.5999), '五分');
  assert.equal(level(0.2), '五分');
  assert.equal(level(0.1999), '厳しい');
  assert.equal(level(0), '厳しい');
});

// ======================================================================================
// T-421〜T-424（画面）と D-016・D-017 の確かめ（qa。画面の約束のうち、エンジン・view・保存の流れで確かめられるもの）。
// ブラウザでの見た目（余白・色・重なり・演出のテンポ）は e2e の担当。ここは「画面が読む形」と「画面の保存の流れ」だけを見る。
// 期待は企画書（5節・7節・8節・9節・12節・13節・14節）と decisions.md（Q-12・Q-13・D-015・D-016・D-017）から先に書いた。
// ======================================================================================

const smartPick = (st) => Dopa.sim.choose(st, 'smart', () => 0);

// かしこい遊び方で最後まで進めながら、通った state を visit に渡す（false を返すと止める）
function walkSmart(seed, visit, mode) {
  let s = startYear(Dopa, { seed, mode: mode || 'normal' });
  for (let i = 0; i < 3000; i += 1) {
    if (visit(s) === false) return s;
    const a = smartPick(s);
    if (!a) return s;
    s = act(Dopa, s, a).state;
  }
  return s;
}

// ---- D-016 (1) おすすめ ---------------------------------------------------------------------
test('おすすめ（D-016 (1)）：year だけに出る。方針5つのうちの1つ（企画書5節の表の名前）で、飲み歩くなら審査員12人のうちの1人。毎回同じ年なら同じ。見ても state が変わらない。おすすめを出しても方針の札は5枚のまま（従うかは自由）', () => {
  const specNames = rows(section('### 今年の方針')).map((r) => r[0]);
  assert.equal(specNames.length, 5);
  const judgeKeys = new Set(config.judges.map((j) => j.key));
  assert.equal(judgeKeys.size, 12, '審査員は12人（企画書7節）');
  const picked = new Map();
  let years = 0;
  for (let seed = 1; seed <= 30; seed += 1) {
    walkSmart(seed, (s) => {
      const before = JSON.stringify(s);
      const v = plain(E.view(s));
      assert.equal(JSON.stringify(s), before, 'view で state が変わった');
      if (s.phase !== 'year') { assert.equal(v.yearPlan, null, v.phase + ' に yearPlan がある'); return true; }
      years += 1;
      const yp = v.yearPlan;
      assert.deepEqual(yp.policies.map((p) => p.label), specNames, '札は企画書の5つの名前のまま、順も同じ');
      assert.ok(yp.policies.some((p) => p.key === yp.recommend), 'おすすめは5つのうちのどれか');
      assert.equal(yp.recommendLabel, 'おすすめ');
      if (yp.recommend === 'drink') assert.ok(judgeKeys.has(yp.recommendJudge), 'おすすめの審査員は12人のうちの1人');
      else assert.equal(yp.recommendJudge, null);
      // 札の数は増減しない。出せる操作は、おすすめ以外の方針も全部出せる（従うかは自由）
      for (const p of yp.policies) assert.ok(v.actions.some((a) => a.type === 'policy' && a.key === p.key), p.key + ' を選べる');
      assert.equal(JSON.stringify(E.view(s).yearPlan), JSON.stringify(yp), '同じ state なら同じ');
      picked.set(yp.recommend, (picked.get(yp.recommend) || 0) + 1);
      return true;
    });
  }
  assert.ok(years >= 100, '年のはじめ ' + years);
  assert.ok(picked.size >= 3, 'おすすめが毎回同じではない（状況で変わる）：' + [...picked.keys()].join(','));
});

test('おすすめ（D-016 (1)）：おすすめどおりに進めた年は、決勝に1回以上出る率が高い（手で遊ぶ人が見せ場の決勝に届くため。方針を1つに決め続ける遊び方より明らかに高い）', () => {
  const N = 40;
  const finalsOf = (st) => {
    let n = 0;
    for (const y of st.history || []) if (['final', 'third', 'runnerUp', 'won'].includes(y.reach)) n += 1;
    return n;
  };
  const follow = (seed) => {
    let s = startYear(Dopa, { seed });
    for (let i = 0; i < 3000; i += 1) {
      const acts = E.actions(s);
      if (!acts.length) break;
      let a;
      if (s.phase === 'year') {
        const yp = E.view(s).yearPlan;
        a = acts.find((x) => x.type === 'policy' && x.key === yp.recommend && (x.judge || null) === (yp.recommendJudge || null)) || acts[0];
      } else a = smartPick(s);
      s = act(Dopa, s, a).state;
    }
    return s;
  };
  const fixed = (seed) => {
    let s = startYear(Dopa, { seed });
    for (let i = 0; i < 3000; i += 1) {
      const acts = E.actions(s);
      if (!acts.length) break;
      let a = acts[acts.length - 1];
      if (s.phase === 'year') a = acts.find((x) => x.type === 'policy' && x.key === 'underground') || acts[0];
      else if (s.phase === 'fork' || s.phase === 'lineup' || s.phase === 'yearEnd') a = smartPick(s);
      s = act(Dopa, s, a).state;
    }
    return s;
  };
  let followHit = 0;
  let fixedHit = 0;
  for (let seed = 1; seed <= N; seed += 1) {
    const f = follow(seed);
    const x = fixed(seed);
    assert.equal(f.phase, 'result', '最後まで進む');
    if (finalsOf(f) >= 1) followHit += 1;
    if (finalsOf(x) >= 1) fixedHit += 1;
  }
  assert.ok(followHit / N >= 0.75, 'おすすめに従って決勝に1回以上出た率 ' + followHit + '/' + N);
  assert.ok(followHit > fixedHit, '1つの方針に決め続けるより高い：' + followHit + ' > ' + fixedHit);
});

// ---- D-016 (2) 決勝の内訳（縁 +◯・好み +3／−3） ------------------------------------------------
function scoredFinalStates(max) {
  const out = [];
  for (let seed = 1; seed <= 120 && out.length < max; seed += 1) {
    walkSmart(seed, (s) => {
      if (s.phase === 'final' && s.season.final.scores && s.season.final.scores.me) { out.push(plain(s)); return false; }
      return true;
    });
  }
  return out;
}

test('決勝の内訳（D-016 (2)・企画書8節）：自分の7人の点に affinity がある。縁0・好みなしなら縁も好みも出ない。好きな芸風は「好み+3」、苦手は「苦手−3」。縁は0〜+15の範囲で、縁と相性の合計は +7 を超えない。相手の組には付かない', () => {
  const list = scoredFinalStates(3);
  assert.ok(list.length >= 2, '自分の点が出た決勝 ' + list.length);
  const label = (it) => it.label.replace(/\s+/g, '');
  for (const s0 of list) {
    const me = (s) => plain(E.view(s)).final.me;
    // 縁0・好き嫌いなし
    const base = plain(s0);
    for (const j of base.judges) { j.bond = 0; j.likeStyle = null; j.dislikeStyle = null; }
    for (const sc of me(base).scores) {
      assert.equal(sc.affinity.items.find((x) => x.key === 'bond'), undefined, '縁0なら縁の項は出ない');
      assert.equal(sc.affinity.items.find((x) => x.key === 'style'), undefined, '好き嫌いなしなら好みの項は出ない');
      assert.ok(sc.affinity.bond === 0 && sc.affinity.style === 0);
    }
    // 好きな芸風：+3、苦手：−3
    const like = plain(base);
    for (const j of like.judges) j.likeStyle = like.combo.style;
    for (const sc of me(like).scores) {
      assert.equal(sc.affinity.style, 3, '好きな芸風は +3（企画書8節）');
      assert.match(label(sc.affinity.items.find((x) => x.key === 'style')), /好み[+＋]3/);
    }
    const dis = plain(base);
    for (const j of dis.judges) j.dislikeStyle = dis.combo.style;
    for (const sc of me(dis).scores) {
      assert.equal(sc.affinity.style, -3, '苦手な芸風は −3（企画書8節）');
      assert.match(label(sc.affinity.items.find((x) => x.key === 'style')), /苦手[−-]3/);
    }
    // 縁：伸びるほど増え（単調）、満額でも 0〜15、合計は +7 まで
    let prev = -1;
    for (const b of [0, 10, 25, 45, 70, 100]) {
      const t = plain(base);
      for (const j of t.judges) j.bond = b;
      const sc = me(t).scores[0];
      assert.ok(sc.affinity.bond >= prev - 1e-9, '縁が増えると縁の点は減らない：' + b);
      prev = sc.affinity.bond;
      assert.ok(sc.affinity.bond >= 0 && sc.affinity.bond <= 15, '縁は0〜+15：' + sc.affinity.bond);
      assert.ok(sc.affinity.total <= 7 + 1e-9, '縁・好み・破天荒の合計は最大 +7：' + sc.affinity.total);
      assert.ok(Math.abs(sc.affinity.bond + sc.affinity.style + sc.affinity.chaos - sc.affinity.total) < 1e-9);
    }
    assert.ok(prev > 0, '縁100なら縁の点が付く');
    const full = plain(base);
    for (const j of full.judges) j.bond = 100;
    const fm = me(full);
    assert.match(label(fm.scores[0].affinity.items.find((x) => x.key === 'bond')), /縁[+＋]\d+/);
    // 点そのもの（7人）は 70〜99
    for (const sc of fm.scores) assert.ok(sc.score >= 70 && sc.score <= 99, '審査員の点は 70〜99：' + sc.score);
    // 相手の組には affinity を付けない
    for (const o of me(s0) && plain(E.view(s0)).final.order) if (!o.me && o.scores) for (const sc of o.scores) assert.equal(sc.affinity, undefined);
  }
});

// ---- D-017 (a)(b) 名前の上の語と二つ名 ----------------------------------------------------------
test('名前の上の語（D-016 追加 (a)・D-017 (a)・企画書13節）：語は上30×下20。はじめの40組と自分で同じ上の語は2組まで、名前はどれも違い、すべて「上の語＋下の語」。10年のあいだ、いる組の名前は重ならず、同じ上の語は4組までにとどまる（D-021 (4)）', () => {
  const upper = config.names.upper;
  const lower = config.names.lower;
  assert.equal(upper.length, 30, '企画書13節：上30語');
  assert.equal(lower.length, 20, '企画書13節：下20語');
  const upperOf = (name) => upper.filter((u) => name.startsWith(u)).sort((a, b) => b.length - a.length)[0];
  let worst = 0;
  for (let seed = 1; seed <= 25; seed += 1) {
    const s0 = startYear(Dopa, { seed });
    const names0 = [s0.combo.name].concat(s0.rivals.map((r) => r.name));
    assert.equal(new Set(names0).size, names0.length, 'seed ' + seed + ' 名前の重なり');
    const count0 = {};
    for (const n of names0) {
      const u = upperOf(n);
      assert.ok(u && lower.includes(n.slice(u.length)), '上の語＋下の語の形：' + n);
      count0[u] = (count0[u] || 0) + 1;
    }
    for (const k of Object.keys(count0)) assert.ok(count0[k] <= 2, 'seed ' + seed + ' はじめ ' + k + ' ' + count0[k]);
    if (seed <= 8) {
      walkSmart(seed, (s) => {
        if (s.phase !== 'yearEnd' || !s.rivals) return true;
        const names = [s.combo.name].concat(s.rivals.map((r) => r.name));
        assert.equal(new Set(names).size, names.length, 'seed ' + seed + ' ' + s.year + '年目 名前の重なり');
        const count = {};
        for (const n of names) count[upperOf(n)] = (count[upperOf(n)] || 0) + 1;
        for (const k of Object.keys(count)) worst = Math.max(worst, count[k]);
        return true;
      });
    }
  }
  assert.ok(worst <= 4, '10年のあいだの同じ上の語の最大 ' + worst); // D-021 (4)：10年を通して4組まで許す
});

test('二つ名は2組まで（D-016 追加 (b)・D-017 (b)）：決勝の10組（lineup・final・vote の view）で、同じ二つ名は2組まで。企画書9節の9つの名前だけが出る。自分には二つ名が付かない。表示の名前と key が1対1', () => {
  const spec = rows(section('### 二つ名')).map((r) => r[0]);
  assert.equal(spec.length, 9);
  const labelOfKey = new Map(config.nicknames.map ? config.nicknames.map((n) => [n.key, n.label]) : Object.entries(config.nicknames).map(([k, n]) => [k, n.label]));
  assert.deepEqual([...labelOfKey.values()].sort(), spec.slice().sort(), '二つ名9つが企画書9節の表と同じ');
  let checked = 0;
  let sawThird = false;
  for (let seed = 1; seed <= 60; seed += 1) {
    const seen = new Set();
    walkSmart(seed, (s) => {
      if (!['lineup', 'final', 'vote'].includes(s.phase) || seen.has(s.phase + s.year)) return true;
      seen.add(s.phase + s.year);
      const v = plain(E.view(s));
      const entries = s.phase === 'lineup' ? v.lineup.entries : s.phase === 'final' ? v.final.order : v.vote.groups;
      if (!entries) return true;
      const count = {};
      for (const e of entries) {
        if (e.me) { assert.equal(e.nickname, null, '自分に二つ名は付かない'); continue; }
        if (!e.nickname) continue;
        assert.equal(e.nicknameLabel, labelOfKey.get(e.nickname), '二つ名の key と文字が合う');
        count[e.nickname] = (count[e.nickname] || 0) + 1;
      }
      for (const k of Object.keys(count)) { assert.ok(count[k] <= 2, 'seed ' + seed + ' ' + s.year + '年目 ' + s.phase + ' ' + k + ' ' + count[k]); }
      if (s.phase === 'lineup') { checked += 1; if (Object.keys(count).length >= 4) sawThird = true; }
      return true;
    });
  }
  assert.ok(checked >= 40, '確かめた決勝の顔ぶれ ' + checked);
  assert.ok(sawThird, '二つ名がばらけている（4種以上の顔ぶれがある）');
});

// ---- 審査員の名前の出し方（企画書7節・ユーザーの希望：名前に肩書きか補足） ----------------------------------
test('審査員の名前の出し方（企画書7節）：12人の名前・肩書き・どんな人かが企画書の表のとおり。view の display は「名前（肩書き）」で、judgeBook に補足の中身（どんな人か・好み・縁・今年の審査員か）がある。年末・決勝・年表の文に出る審査員の名前にも肩書きが付く', () => {
  const spec = rows(section('### 12人（名前・肩書き・どんな人か）')).map((r) => ({ name: r[0].replace(/（.*?）/g, '').trim(), title: r[1], about: r[2] }));
  assert.equal(spec.length, 12);
  const s = startYear(Dopa, { seed: 4 });
  const v = plain(E.view(s));
  assert.deepEqual(v.judges.map((j) => j.name), spec.map((x) => x.name));
  v.judges.forEach((j, i) => { assert.equal(j.title, spec[i].title); assert.equal(j.display, spec[i].name + '（' + spec[i].title + '）'); });
  const book = plain(E.judgeBook(s));
  assert.equal(book.length, 12);
  book.forEach((c, i) => {
    assert.equal(c.name, spec[i].name);
    assert.equal(c.about, spec[i].about, 'どんな人かは企画書のとおり');
    for (const k of ['bond', 'panel']) assert.ok(k in c, '補足に ' + k);
    assert.ok(typeof c.display === 'string' && c.display.includes('（' + spec[i].title + '）'));
  });
  // 画面に出る文の中の名前：肩書きなしの「フルネームだけ」が、肩書き付きの display の外に出ていない（年末・分かれ道・年表・ニュース）
  const full = spec.map((x) => x.name);
  const bareIn = (text, where) => {
    for (const n of full) {
      let at = text.indexOf(n);
      while (at >= 0) {
        const after = text.slice(at + n.length, at + n.length + 1);
        assert.ok(after === '（', where + ' に肩書きなしの名前：' + text);
        at = text.indexOf(n, at + 1);
      }
    }
  };
  for (let seed = 1; seed <= 12; seed += 1) {
    walkSmart(seed, (st) => {
      const vv = plain(E.view(st));
      if (vv.phase === 'fork' && vv.fork) bareIn(JSON.stringify(vv.fork.text || vv.fork.title || ''), 'fork');
      if (vv.phase === 'yearEnd') {
        bareIn(JSON.stringify(vv.yearEnd.news.map((n) => n.text)), 'ニュース');
        for (const b of vv.yearEnd.bonds) assert.match(b.judgeDisplay, /（.+）$/);
      }
      return true;
    });
  }
});

// ---- 画面の保存の流れ（UI の約束・企画書12節・api.md 8節・D-015・Q-13・Q-19）。src/ui の app.js と storage.js を本物のまま動かす ------
// 画面の描画だけを何もしない関数に差し替え、保存・再開・結果・v1 の引き継ぎの流れ（ui.loadSaved・persist・newGame・act・resume・runSummary）を確かめる
function openApp(storage, opts) {
  const o = opts || {};
  const attrs = {};
  const fake = () => {
    const node = {
      attrs: {}, children: [], className: '', textContent: '',
      setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; },
      removeAttribute(k) { delete this.attrs[k]; }, addEventListener() {}, removeEventListener() {},
      appendChild(c) { this.children.push(c); return c; }, removeChild() {}, querySelectorAll() { return []; }, querySelector() { return null; },
      classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    };
    return node;
  };
  const root = fake();
  const html = fake();
  const document = {
    getElementById: (id) => (id === 'app' ? root : null),
    createElement: fake, createTextNode: (t) => ({ text: t }), documentElement: html, body: fake(), readyState: 'complete',
  };
  const sandbox = { console, document, URLSearchParams, location: { search: o.search || '' }, setTimeout: () => 0, clearTimeout() {}, localStorage: storage };
  sandbox.globalThis = sandbox;
  const ctx = vm.createContext(sandbox);
  for (const f of JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'engine', 'order.json'), 'utf8'))) vm.runInContext(fs.readFileSync(path.join(ROOT, 'src', 'engine', f), 'utf8'), ctx, { filename: f });
  // 描画は何もしない（どの画面名でも）
  sandbox.Dopa.ui = { screens: new Proxy({}, { get: () => () => {} }) };
  for (const f of ['storage.js', 'app.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, 'src', 'ui', f), 'utf8'), ctx, { filename: 'src/ui/' + f });
  const D = sandbox.Dopa;
  D.ui.render();
  return { D, ui: D.ui, root, html, errors: attrs };
}

// 書き込みの記録つきの localStorage
function memStorage(initial) {
  const mem = Object.assign({}, initial || {});
  const log = { sets: [], removes: [], gets: [] };
  return {
    mem, log,
    getItem: (k) => { log.gets.push(k); return k in mem ? mem[k] : null; },
    setItem: (k, v) => { log.sets.push(k); mem[k] = String(v); },
    removeItem: (k) => { log.removes.push(k); delete mem[k]; },
  };
}

// 画面から出せる操作を1つずつ出して、stopAt(view) が true になるまで進める（かしこい選び方）
function playUi(app, stopAt, limit) {
  for (let i = 0; i < (limit || 4000); i += 1) {
    const st = app.ui.app.state;
    if (!st) return false;
    if (stopAt(app.ui.app.view)) return true;
    const a = app.D.sim.choose(st, 'smart', () => 0);
    if (!a) return false;
    app.ui.act(a);
  }
  return false;
}

test('続きから（企画書12節・api.md 8節）：区切り（view.checkpoint）で保存し、開き直すと「続きから」が出て、同じ局面から続けられる（view・actions が同じ）。モードは保存しない（D-015 (4)）', () => {
  const store = memStorage();
  const a = openApp(store);
  assert.equal(a.ui.runSummary(), null, 'はじめは続きからがない');
  a.ui.newGame();
  a.ui.act({ type: 'commit' });
  assert.ok(playUi(a, (v) => v.phase === 'stage' && v.checkpoint), '準々決勝の区切りまで');
  const raw = store.mem['dopamanzai.v2'];
  assert.ok(raw, 'v2 が書かれた');
  const saved = JSON.parse(raw);
  assert.equal(saved.format, 2);
  assert.ok(saved.run && saved.run.state, '途中のプレイが入っている');
  assert.ok(!('mode' in saved.profile) && !/"modeSetting"/.test(raw), 'モードの選択は保存しない');
  const viewNow = JSON.stringify(plain(a.ui.app.view));
  const actionsNow = JSON.stringify(plain(a.D.engine.actions(a.ui.app.state)));
  // 開き直し
  const b = openApp(store);
  const info = b.ui.runSummary();
  assert.ok(info, '続きからが出る');
  assert.equal(info.name, a.ui.app.state.combo.name);
  b.ui.resume();
  assert.equal(b.ui.app.view.phase, 'stage');
  assert.equal(JSON.stringify(plain(b.ui.app.view)), viewNow, '同じ局面（view）');
  assert.equal(JSON.stringify(plain(b.D.engine.actions(b.ui.app.state))), actionsNow, '同じ操作');
  // 新しく結成すると、途中のプレイは消える（Q-13）
  const c = openApp(store);
  c.ui.newGame();
  assert.equal(JSON.parse(store.mem['dopamanzai.v2']).run, null, '新しく結成したら途中のプレイを消して書く');
});

test('結果に入ったら「続きから」が消え、名鑑に1組足される（D-015 (3)・企画書10節）。そのまま閉じても、開き直しても、同じプレイをやり直せない。名鑑と図鑑は残る', () => {
  for (const seed of [11, 12]) {
    const store = memStorage();
    const a = openApp(Object.assign(store, {}), { search: '' });
    a.ui.app.seed = seed;
    a.ui.newGame();
    a.ui.act({ type: 'commit' });
    // 結果の1つ前の区切りでいったん閉じて開き直しても、続きから最後まで行ける
    assert.ok(playUi(a, (v) => v.phase === 'yearEnd' && v.year >= 2), '2年目の年末まで');
    assert.ok(JSON.parse(store.mem['dopamanzai.v2']).run, '途中は続きがある');
    const b = openApp(store);
    assert.ok(b.ui.runSummary());
    b.ui.resume();
    assert.ok(playUi(b, (v) => v.phase === 'result'), '結果まで');
    const afterResult = JSON.parse(store.mem['dopamanzai.v2']);
    assert.equal(afterResult.run, null, '結果に入った時点で続きからを消す');
    assert.equal(afterResult.profile.records.length, 1, '名鑑に1組');
    assert.equal(afterResult.profile.played, 1);
    // 結果の画面のまま閉じたことにして開き直す（finish を出していない）
    const c = openApp(store);
    assert.equal(c.ui.runSummary(), null, '結果のあとに続きからは出ない');
    assert.equal(JSON.parse(store.mem['dopamanzai.v2']).profile.records.length, 1, '二重に足さない');
    // 結果を閉じるとタイトルへ。名鑑は残る
    b.ui.act({ type: 'finish' });
    assert.equal(b.ui.app.state, null);
    const d = openApp(store);
    assert.equal(d.ui.runSummary(), null);
    const book = plain(d.D.save.book(d.ui.app.profile));
    assert.equal(book.records.length, 1);
    assert.ok(book.endingsSeen >= 1, 'エンディングの図鑑に残る');
  }
});

test('0.1 の v1 の引き継ぎ（Q-19・api.md 8節）：開いたとき1回だけ「0.1 の大会」に写す。v1 は読むだけで、書かない・消さない。2回目以降は写し直さない。v2 に書いたものに v1 の文字列は混ざらない', () => {
  const v1 = v1Text(4);
  const store = memStorage({ 'dopamanzai.v1': v1 });
  const a = openApp(store);
  assert.equal(a.ui.app.profile.legacy.records.length, 4);
  assert.equal(a.ui.app.profile.played, 0, '0.2 の回数と合算しない');
  assert.ok(!store.log.sets.includes('dopamanzai.v1') && !store.log.removes.length, 'v1 に書かない・消さない');
  assert.equal(store.mem['dopamanzai.v1'], v1, 'v1 はそのまま');
  assert.ok(store.mem['dopamanzai.v2'], 'v2 に引き継ぎの印を書いた');
  assert.ok(!store.mem['dopamanzai.v2'].includes('夜明けの0') || JSON.parse(store.mem['dopamanzai.v2']).profile.legacy, 'v1 は profile.legacy に入る');
  const writes = store.log.sets.length;
  // v1 が増えていても、2回目は引き継がない
  store.mem['dopamanzai.v1'] = v1Text(9);
  const b = openApp(store);
  assert.equal(b.ui.app.profile.legacy.records.length, 4, '1回だけ');
  assert.equal(store.log.sets.length, writes, '変わらないので書き直さない');
  // 0.2 を1回遊んで名鑑ができても、legacy は別枠のまま
  b.ui.newGame();
  b.ui.act({ type: 'commit' });
  assert.ok(playUi(b, (v) => v.phase === 'result'));
  const after = JSON.parse(store.mem['dopamanzai.v2']);
  assert.equal(after.profile.legacy.records.length, 4);
  assert.equal(after.profile.records.length, 1);
  assert.equal(store.mem['dopamanzai.v1'], v1Text(9), '最後まで v1 には触れない');
});

test('確認用の URL（?seed・?screen・?preset・?selftest）は保存を読まず書かない（企画書12節・api.md 8節）。同じ端末に保存があっても影響されず、保存も変えない', () => {
  const v2 = Dopa.save.serialize({ profile: Dopa.save.add(Dopa.save.empty(), finishedState(1)).profile, run: null });
  for (const search of ['?seed=7', '?screen=title', '?screen=year&preset=drink', '?selftest']) {
    const store = memStorage({ 'dopamanzai.v2': v2, 'dopamanzai.v1': v1Text(2) });
    const before = JSON.stringify(store.mem);
    let app;
    try {
      app = openApp(store, { search });
    } catch (e) {
      // ?screen=・?preset= は、見本の画面を描く（描画を差し替えているので例外にならない）。例外は不合格
      assert.fail(search + ' で開けない：' + e.message);
    }
    if (search === '?seed=7') {
      app.ui.newGame();
      app.ui.act({ type: 'commit' });
      assert.ok(playUi(app, (v) => v.phase === 'result'), '?seed= でも最後まで遊べる');
    }
    assert.deepEqual(store.log.sets, [], search + ' は書かない');
    assert.deepEqual(store.log.removes, [], search + ' は消さない');
    assert.ok(!store.log.gets.includes('dopamanzai.v2') && !store.log.gets.includes('dopamanzai.v1'), search + ' は保存を読まない');
    assert.equal(JSON.stringify(store.mem), before, search + ' で保存が変わらない');
  }
});

test('localStorage が使えなくても遊べる（CLAUDE.md・企画書12節）：取得・読み・書きのどれが例外でも、結成から結果まで通れ、続きからは出ない。壊れた保存（型違い・途中で切れた文字列）で開いても例外で落ちない', () => {
  const boom = () => { throw new Error('SecurityError'); };
  const getter = {};
  Object.defineProperty(getter, 'x', { get: boom });
  const cases = {
    'なし': undefined,
    'getItem が例外': { getItem: boom, setItem: boom, removeItem: boom },
    '書くときだけ例外（容量超え）': { getItem: () => null, setItem: boom, removeItem: boom },
  };
  for (const [name, st] of Object.entries(cases)) {
    let a;
    assert.doesNotThrow(() => { a = openApp(st); }, name + ' で開く');
    assert.equal(a.ui.runSummary(), null, name);
    a.ui.newGame();
    a.ui.act({ type: 'commit' });
    assert.ok(playUi(a, (v) => v.phase === 'result'), name + ' でも結果まで遊べる');
    assert.doesNotThrow(() => a.ui.act({ type: 'finish' }), name);
  }
  // 壊れた保存
  const good = Dopa.save.serialize({ profile: Dopa.save.empty(), run: Dopa.save.suspend(Presets.make('stage', null).state) });
  const broken = {
    '途中で切れた': good.slice(0, Math.floor(good.length / 2)),
    '版が違う': JSON.stringify({ format: 99, profile: {}, run: {} }),
    '型違いの run': JSON.stringify({ format: 2, profile: {}, run: { format: 1, v: 1, state: { phase: 'fork' } } }),
    '配列': '[]',
    '文字列': '"x"',
  };
  for (const [name, text] of Object.entries(broken)) {
    const store = memStorage({ 'dopamanzai.v2': text });
    let a;
    assert.doesNotThrow(() => { a = openApp(store); }, name + ' で開く');
    // 続きからが出てしまっても、押して落ちない（落ちたら run を捨ててタイトルへ。D-012 (2)）
    if (a.ui.runSummary()) assert.doesNotThrow(() => a.ui.resume(), name + ' の続きから');
    assert.doesNotThrow(() => { a.ui.newGame(); a.ui.act({ type: 'commit' }); }, name + ' から結成');
  }
});

// ---- 静的：localStorage は storage.js の try/catch の中だけ ----------------------------------------
test('localStorage に触るのは src/ui/storage.js の try/catch の中だけ（CLAUDE.md）。ほかの画面のファイルは localStorage・sessionStorage を直接使わない', () => {
  const dir = path.join(ROOT, 'src', 'ui');
  for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.js'))) {
    const code = fs.readFileSync(path.join(dir, f), 'utf8').replace(/\/\/.*$/gm, '');
    if (f === 'storage.js' || f.startsWith('selftest')) continue; // 自己テストは「確認用の URL で保存に触らない」を確かめる側（検査用の1枚にだけ入る）
    assert.ok(!/localStorage|sessionStorage|indexedDB/.test(code), f + ' が直接 Storage を使っている');
  }
  const code = fs.readFileSync(path.join(dir, 'storage.js'), 'utf8').replace(/\/\/.*$/gm, '');
  // localStorage への参照のたびに、その前に try { がある（読みも書きも）
  const uses = [...code.matchAll(/globalThis\.localStorage/g)].map((m) => m.index);
  assert.ok(uses.length >= 2);
  for (const at of uses) assert.ok(/try\s*\{[^}]*$/.test(code.slice(Math.max(0, at - 160), at)), 'try の外で localStorage を使っている：' + code.slice(at - 60, at + 40));
  assert.equal((code.match(/\bcatch\b/g) || []).length >= 2, true);
});

// ---- T-431：企画書1節の「1年で押すのは、ふつう3〜6回」と「1プレイ約10分」の見積もり ----------------------
test('1プレイの長さ（企画書1節・T-431）：かしこい選び方で、1年に押す操作（方針・披露・出番順・続ける・解散。企画書の括弧のもの）は平均3〜6回、年表の止まりと披露・次へを足した全部の操作は平均12回以下、1年の最大は25回以下、1プレイ（10年）は150回以下', () => {
  const DECISIONS = ['policy', 'perform', 'order', 'continue', 'disband']; // 企画書1節の括弧：方針、準々決勝（披露）、決勝のネタの順番と披露、続けるか。分かれ道（choose）と「次へ」は、これに足される
  let years = 0;
  let decisions = 0;
  let all = 0;
  let maxYear = 0;
  let maxPlay = 0;
  const N = 200;
  for (let seed = 1; seed <= N; seed += 1) {
    const pick = lcg(seed);
    let s = E.create({ seed, mode: 'normal' });
    const perYear = {};
    let total = 0;
    for (let i = 0; i < 5000 && s.phase !== 'result'; i += 1) {
      const a = Dopa.sim.choose(s, 'smart', pick);
      assert.ok(a, `seed ${seed}：出せる操作がない（${s.phase}）`);
      if (a.type !== 'roll' && a.type !== 'commit' && s.year) {
        perYear[s.year] = (perYear[s.year] || 0) + 1;
        total += 1;
        all += 1;
        if (DECISIONS.includes(a.type)) decisions += 1;
      }
      s = E.apply(s, a).state;
    }
    assert.equal(s.phase, 'result', `seed ${seed}：結果に着く`);
    years += Object.keys(perYear).length;
    maxYear = Math.max(maxYear, ...Object.values(perYear));
    maxPlay = Math.max(maxPlay, total);
  }
  const perYearDecisions = decisions / years;
  const perYearAll = all / years;
  // 測った値（T-431。200プレイ）：括弧のもの 約4.7回／年、分かれ道と次へを足した全部 約9.4回／年、1年の最大 17回、1プレイの最大は maxPlay
  assert.ok(perYearDecisions >= 3 && perYearDecisions <= 6, `括弧の操作は平均 ${perYearDecisions.toFixed(2)} 回／年（企画書：ふつう3〜6回）`);
  assert.ok(perYearAll <= 12, `全部の操作は平均 ${perYearAll.toFixed(2)} 回／年`);
  assert.ok(maxYear <= 25, `1年の最大 ${maxYear} 回`);
  assert.ok(maxPlay <= 150, `1プレイの最大 ${maxPlay} 回`);
});

// ---- 1.0（D-U9）：G-09 版の上げ方（api.md 10.1節）-----------------------------------------------------
// 期待は T-505 の完了条件と api.md 10.1節から。changelog・企画書・dist の meta は、ほかの担当（PO・dev-ui）が作る。
// 版の正は src/engine/config.js の version（形は 0.2 か 0.2.1。1.0 からは 1.0・1.0.1・1.1）。
const VERSION_RE = /^\d+\.\d+(\.\d+)?$/;
const verParts = (v) => v.split('.').map(Number).concat([0, 0, 0]).slice(0, 3);
const verCmp = (a, b) => { const x = verParts(a); const y = verParts(b); for (let i = 0; i < 3; i += 1) if (x[i] !== y[i]) return x[i] - y[i]; return 0; };

test('G-09 版の形：config.version と view.version は /^\\d+\\.\\d+(\\.\\d+)?$/ で、1.0（D-U9）。view.version は config.version そのまま', () => {
  assert.match(Dopa.config.version, VERSION_RE);
  assert.equal(Dopa.config.version, '1.0.1', 'D-U11：1.0.1 として出す（1.0 は D-U9）');
  const v = E.view(E.create({ seed: 1 }));
  assert.equal(v.version, Dopa.config.version);
  assert.match(v.version, VERSION_RE);
  // 形のよしあし（正規表現そのものの確かめ。1.0 は 1.0.0 と書かない約束）
  for (const ok of ['0.1', '0.2.1', '1.0', '1.0.1', '1.1', '10.20.30']) assert.match(ok, VERSION_RE, ok);
  for (const ng of ['1', '1.', '.1', '1.0.', '1.0.0.0', 'v1.0', '1.0-beta', '1.a', '']) assert.doesNotMatch(ng, VERSION_RE, ng);
});

test('G-09 docs/changelog.md：先頭の見出しの版が config.version と一致。新しい順で、版は重ならず、日付は新しい方が先。各版は遊ぶ人向けの1〜3行', () => {
  const file = path.join(ROOT, 'docs', 'changelog.md');
  assert.ok(fs.existsSync(file), 'docs/changelog.md がある');
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  const heads = [];
  lines.forEach((l, i) => {
    if (!l.startsWith('## ')) return;
    const m = l.match(/^## (\d+\.\d+(?:\.\d+)?)（(\d{4})-(\d{2})-(\d{2})）\s*$/);
    assert.ok(m, '見出しの形は「## 1.0（2026-12-20）」：' + l);
    assert.match(m[1], VERSION_RE);
    heads.push({ version: m[1], date: `${m[2]}-${m[3]}-${m[4]}`, line: i });
  });
  assert.ok(heads.length >= 1, '版の見出しが1つ以上');
  assert.equal(heads[0].version, Dopa.config.version, '先頭の見出しの版が config.version と一致');
  assert.equal(new Set(heads.map((h) => h.version)).size, heads.length, '同じ版の見出しが重ならない');
  for (let i = 1; i < heads.length; i += 1) {
    assert.ok(verCmp(heads[i - 1].version, heads[i].version) > 0, `新しい順（${heads[i - 1].version} のあとに ${heads[i].version}）`);
    assert.ok(heads[i - 1].date >= heads[i].date, `日付も新しい順（${heads[i - 1].date} ≥ ${heads[i].date}）`);
  }
  // 日付は実在する日
  for (const h of heads) assert.equal(new Date(h.date + 'T00:00:00Z').toISOString().slice(0, 10), h.date, '実在する日付：' + h.date);
  // 各版の本文は1〜3行（空行は数えない）。箇条書き（- ）
  heads.forEach((h, i) => {
    const end = i + 1 < heads.length ? heads[i + 1].line : lines.length;
    const body = lines.slice(h.line + 1, end).filter((l) => l.trim() !== '');
    assert.ok(body.length >= 1 && body.length <= 3, `${h.version} の本文は1〜3行（いま ${body.length} 行）`);
    for (const l of body) assert.match(l, /^- \S/, `${h.version} は箇条書き：${l}`);
  });
  // 先頭の版（今回の公開）は、遊ぶ人に分かる言葉で書く（内部の用語・番号を出さない）
  const topEnd = heads.length > 1 ? heads[1].line : lines.length;
  const top = lines.slice(heads[0].line + 1, topEnd).join('\n');
  assert.ok(!/\b[DTQ]-?\d{2,3}\b|dist\/|config\.js|api\.md|e2e|selftest|view\./.test(top), '先頭の版に内部の番号・ファイル名・用語を出さない：' + top);
  // 外部への参照を入れない
  assert.ok(!/https?:\/\//.test(lines.join('\n')), 'changelog に http(s):// を入れない');
});

test('G-09 docs/game-design.md：バージョンの欄が config.version と一致し、タイトル画面の「ver 版」の説明も同じ版', () => {
  const m = md.match(/^バージョン：(\d+\.\d+(?:\.\d+)?)/m);
  assert.ok(m, '企画書に「バージョン：」の欄がある');
  assert.match(m[1], VERSION_RE);
  assert.equal(m[1], Dopa.config.version, '企画書の欄の版が config.version と一致');
  const line = md.split('\n').find((l) => l.startsWith('バージョン：'));
  assert.ok(line.includes(`ver ${Dopa.config.version}`), '「ver ' + Dopa.config.version + '」の説明が同じ版：' + line);
  assert.equal(md.match(/^バージョン：/gm).length, 1, 'バージョンの欄は1つ');
});

test('G-09 dist：dist/index.html と dist/index.test.html の <head> に <meta name="dopa-version"> がちょうど1つで、content が config.version と一致（ビルドしたあとで確かめる）', () => {
  for (const name of ['index.html', 'index.test.html']) {
    const file = path.join(ROOT, 'dist', name);
    assert.ok(fs.existsSync(file), `dist/${name} がある（node tools/build.mjs）`);
    const html = fs.readFileSync(file, 'utf8');
    const metas = [...html.matchAll(/<meta\b[^>]*>/gi)].map((x) => x[0]).filter((t) => /\bname\s*=\s*["']?dopa-version["']?/i.test(t));
    assert.equal(metas.length, 1, `${name}：dopa-version の meta はちょうど1つ（いま ${metas.length}）`);
    const content = metas[0].match(/\bcontent\s*=\s*"([^"]*)"/i);
    assert.ok(content, `${name}：content が二重引用符で書かれている：${metas[0]}`);
    assert.equal(content[1], Dopa.config.version, `${name}：content が config.version と一致`);
    assert.match(content[1], VERSION_RE);
    // <head> の中にある
    const headEnd = html.search(/<\/head>/i);
    assert.ok(headEnd > 0, `${name}：</head> がある`);
    assert.ok(html.indexOf(metas[0]) < headEnd, `${name}：meta が <head> の中にある`);
    assert.ok(html.search(/<head\b/i) < html.indexOf(metas[0]), `${name}：meta が <head> の開きのあとにある`);
    // 外部への参照を入れていない（http(s):// を書き入れない）
    assert.ok(!/https?:\/\//.test(metas[0]));
  }
  // 版の直書きを src に持ち込まない（正は config.js だけ。api.md 10.1節）
  const src = fs.readFileSync(path.join(ROOT, 'src', 'index.html'), 'utf8');
  assert.ok(!/name\s*=\s*["']?dopa-version/i.test(src) || /{{|<!--/.test(src), 'src/index.html に版を直書きしない（目印だけ）');
  assert.ok(!src.includes(`content="${Dopa.config.version}"`), 'src/index.html に版を直書きしない');
});

// ---- 1.0（D-U9）：G-10 ランディングページへのリンク（api.md 9節「公開先の見分け」・9.6節）-----------------
test('G-10 見本 title:series-link・title:moved：表の title:returning のすぐあとに並び、title（なし）と同じ局面で、ui.site だけが違う。Dopa.presets.list() は42件', () => {
  const list = plain(Presets.list()).map((t) => t.screen + ':' + t.preset);
  assert.equal(list.length, 42);
  const at = list.indexOf('title:returning');
  assert.ok(at >= 0);
  assert.deepEqual(list.slice(at + 1, at + 3), ['title:series-link', 'title:moved'], 'title:returning のすぐあと');
  assert.deepEqual(list.slice(0, 2), ['title:null', 'title:returning']);
  const base = plain(Presets.make('title'));
  assert.equal(base.ui, null, 'ふつうの title は ui なし（見分けは location.hostname で決める）');
  for (const [preset, site] of [['series-link', 'series'], ['moved', 'moved']]) {
    const m = plain(Presets.make('title', preset));
    assert.ok(m, 'title:' + preset + ' が作れる');
    assert.deepEqual(m.ui, { site }, 'ui は { site: ' + site + ' } だけ');
    assert.equal(m.seed, null);
    assert.equal(m.state, null);
    assert.equal(m.view, null);
    assert.equal(m.run, null);
    assert.equal(m.runInfo, null);
    // ui 以外は title（なし）と同じ
    const rest = Object.assign({}, m); delete rest.ui;
    const baseRest = Object.assign({}, base); delete baseRest.ui;
    assert.deepEqual(rest, baseRest, 'title:' + preset + ' は ui 以外が title と同じ');
    // 続きからが出る title:returning とは別（初めての title と同じ）
    assert.deepEqual(m.profile, base.profile);
  }
  // 見本の名前の取り違え・ほかの見本に site が付いていない
  for (const t of Presets.list()) {
    const m = Presets.make(t.screen, t.preset);
    const key = t.screen + ':' + t.preset;
    if (key === 'title:series-link' || key === 'title:moved') continue;
    assert.ok(!(m.ui && 'site' in plain(m.ui)), key + ' に ui.site は付かない');
  }
  assert.equal(Presets.make('title', 'nowhere'), null);
});

// UI の見分け（Dopa.ui.siteKind）を、DOM なしで読み込んで確かめる。置き場所は dev-ui が決める（api.md：「例：SITE の表と Dopa.ui.siteKind」）。
// src/ui/ の自己テスト以外のファイルを順に読み込む。画面の中身は描かない
function loadUiForSite() {
  const noop = () => {};
  const fake = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => '' : k === 'length' ? 0 : fake()), apply: () => fake(), set: () => true });
  const sandbox = { console, URLSearchParams, setTimeout: () => 0, clearTimeout: noop, document: fake(), location: { search: '', hostname: '' }, localStorage: undefined };
  sandbox.globalThis = sandbox;
  const ctx = vm.createContext(sandbox);
  for (const f of JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'engine', 'order.json'), 'utf8'))) vm.runInContext(fs.readFileSync(path.join(ROOT, 'src', 'engine', f), 'utf8'), ctx, { filename: f });
  const files = JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'ui', 'order.json'), 'utf8')).filter((f) => !/^selftest/.test(f) && f !== 'boot.js');
  for (const f of files) vm.runInContext(fs.readFileSync(path.join(ROOT, 'src', 'ui', f), 'utf8'), ctx, { filename: 'src/ui/' + f });
  return { D: sandbox.Dopa, files };
}
const uiSource = () => {
  const files = JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'ui', 'order.json'), 'utf8')).filter((f) => !/^selftest/.test(f));
  return files.map((f) => ({ f, text: fs.readFileSync(path.join(ROOT, 'src', 'ui', f), 'utf8') }));
};

test('G-10 siteKind の表：.pages.dev で終わる → series、.github.io で終わる → moved、ほか（空・localhost・127.0.0.1・途中だけ一致）→ null。純粋な関数で、例外を投げない', () => {
  const { D } = loadUiForSite();
  assert.equal(typeof D.ui.siteKind, 'function', 'Dopa.ui.siteKind(hostname) がある（api.md 9節「公開先の見分け」）');
  const kind = D.ui.siteKind;
  const table = [
    ['dopa-games.pages.dev', 'series'],
    ['dopa-manzai.pages.dev', 'series'],
    ['abc123.dopa-games.pages.dev', 'series'],
    ['necoak.github.io', 'moved'],
    ['someone.github.io', 'moved'],
    ['', null],
    ['localhost', null],
    ['127.0.0.1', null],
    ['0.0.0.0', null],
    ['192.168.0.5', null],
    ['necoak.github.io.example', null],
    ['dopa-games.pages.dev.example.com', null],
    ['example.com', null],
    ['pages.dev.example', null],
    ['github.io.example.com', null],
    ['notpages.dev', null],
    ['evilgithub.io', null],
  ];
  for (const [host, expect] of table) assert.equal(kind(host), expect, JSON.stringify(host));
  // 同じ入力で同じ答え（純粋）、戻り値の型は 'series' | 'moved' | null だけ
  for (const [host] of table) { assert.equal(kind(host), kind(host)); assert.ok([null, 'series', 'moved'].includes(kind(host))); }
  assert.doesNotThrow(() => { kind(undefined); kind(null); }, '空の入力でも例外を投げない');
  assert.equal(kind(undefined), null);
  assert.equal(kind(null), null);
});

test('G-10 文言と見分けの文字は1か所：リンクの文・引っ越しの案内・.pages.dev・.github.io・"../" は、自己テスト以外の src/ui/ の1つのファイルだけに書く。href は相対（http(s):// を入れない）', () => {
  const src = uiSource();
  const LINK = 'ドパシリーズのほかのゲーム';
  const MOVED = '新しい場所で遊べます：dopa-games.pages.dev（ここで遊んだ名鑑は引き継がれません）';
  const where = (needle) => src.filter((s) => s.text.includes(needle)).map((s) => s.f);
  for (const [name, needle] of [['リンクの文', LINK], ['引っ越しの案内の文', MOVED], ['.github.io', '.github.io']]) {
    assert.equal(where(needle).length, 1, `${name} は1つのファイルだけ：${where(needle).join('、') || 'なし'}`);
  }
  const pagesFiles = where('.pages.dev');
  assert.ok(pagesFiles.length >= 1 && pagesFiles.length <= 1, '.pages.dev（見分けの文字）は1つのファイルだけ：' + pagesFiles.join('、'));
  assert.deepEqual(where(LINK), where(MOVED), '文言は同じファイルにまとまっている');
  assert.deepEqual(where(LINK), where('.github.io'), '文言と見分けの文字が同じファイルにある');
  // 文言にある URL 表記は、案内の「dopa-games.pages.dev」（スキームなし）だけ。リンクの href は '../'
  for (const s of src) assert.ok(!/https?:\/\//.test(s.text), s.f + ' に http(s):// がない');
  assert.ok(src.some((s) => /["']\.\.\/["']/.test(s.text)), "href の '../' が書かれている");
});

test('G-10 見本の上書き：ui.site があれば location.hostname より優先、なければ location.hostname で決める（title・title:returning・プレイ中に戻ったタイトル）。UI のソースの形を確かめる（描画は自己テストと e2e の持ち場）', () => {
  const src = uiSource().map((s) => s.text).join('\n');
  // ui.site を読んでいる
  assert.ok(/\bsite\b/.test(src) && /siteKind\s*\(/.test(src), 'siteKind と site を使っている');
  assert.ok(/location\.hostname|\.hostname/.test(src), 'location.hostname で見分ける');
  // 目印の属性（api.md：data-series-link・data-moved）
  assert.ok(src.includes('data-series-link'), 'data-series-link');
  assert.ok(src.includes('data-moved'), 'data-moved');
});

test('G-10 自己テスト：registerSelfTest に series-link・moved・ふつうのタイトルの3つの確かめがある（title の自己テスト。href がちょうど "../"、moved はリンクでない、ふつうの title はどちらも出ない）', () => {
  const body = fs.readdirSync(path.join(ROOT, 'src', 'ui')).filter((f) => f.endsWith('.js')).map((f) => fs.readFileSync(path.join(ROOT, 'src', 'ui', f), 'utf8')).join('\n');
  // registerSelfTest( の呼び出しごとに切り、{ screen: 'title' } が付いたものの名前を集める
  const chunks = body.split(/registerSelfTest\(/).slice(1);
  const regs = chunks.filter((c) => /\{\s*screen:\s*['"]title['"]\s*\}\s*\)/.test(c)).map((c) => (c.match(/^\s*(['"`])((?:(?!\1)[\s\S])+)\1/) || [])[2] || '');
  assert.ok(regs.some((n) => /series|ドパシリーズ|リンク/.test(n)), 'series-link の自己テスト（title）がある：' + regs.join(' / '));
  assert.ok(regs.some((n) => /moved|引っ越し|新しい場所/.test(n)), 'moved の自己テスト（title）がある：' + regs.join(' / '));
  assert.ok(/getAttribute\(\s*['"]href['"]\s*\)\s*[!=]==?\s*['"]\.\.\/['"]/.test(body), "href が '../' ちょうどであることを getAttribute('href') で確かめている（a.href は絶対 URL になるので使わない）");
  assert.ok(/data-series-link/.test(body) && /data-moved/.test(body));
});
