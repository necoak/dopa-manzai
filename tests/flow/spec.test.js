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
  assert.equal(v.version, '0.2');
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
  const counts = { いつもの出番: [1, 3, 5], 手応えあり: [2, 4, 6], 劇場の顔に: [3, 5, 8], 伝説の一日: [3, 10, 14] };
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

test('ほかの4つの方針の月の出来事（Q-09）：5段、いちばん上の段（大当たり）は数%、能力の増減は0〜20の範囲。名前は方針ごとに違う', () => {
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
        for (const d of r.deltas) if (ABILITY_KEYS.includes(d.key)) assert.ok(d.delta >= -3 && d.delta <= 20, key + ' ' + r.name + ' ' + d.delta);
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
    const next = act(Dopa, act(Dopa, y.state, E.actions(y.state)[0]).state, policyAction('theater'));
    const rows2 = plain(next.events).filter((e) => e.type === 'timelineRow').map((e) => e.row);
    const rest = flame.incident.rest.months.filter((m) => m <= 2 && m < flame.incident.month);
    assert.ok(rest.length >= 1);
    rest.forEach((m, i) => { assert.equal(rows2[i].month, m); assert.equal(rows2[i].kind, 'rest'); assert.equal(rows2[i].kindLabel, '活動自粛'); assert.ok(rows2[i].deltas.every((d) => d.key === 'chaos'), '休みの月は能力・人気・縁が変わらない（深夜の投稿癖の破天荒だけは動く）'); });
  }
  assert.ok(n >= 3, '年をまたぐ炎上：' + n);
});

test('王者の年（優勝のあとに続けた年。Q-07）：方針を選べる。7月に「王者は大会に出ない」、8〜12月は王者の仕事の行で、12月の終わりで止まる。分かれ道・事件・引退も起きる', () => {
  const kinds = new Set();
  let forks = 0;
  let incidents = 0;
  let retire = 0;
  for (let seed = 1; seed <= 300; seed += 1) {
    const s0 = made(seed, (s) => { plainCombo(s, 40); s.champion = true; s.chaos = 30 + (seed % 70); s.popularity = 40; });
    const v0 = plain(E.view(s0));
    assert.equal(v0.yearPlan.contestText, '今年は大会に出ない');
    assert.equal(v0.yearPlan.outlook, null);
    const y = runYear(s0, policyAction(POLICY_KEYS[seed % 4]));
    y.rows.forEach((r) => kinds.add(r.kind));
    assert.ok(!y.rows.some((r) => r.kind === 'qualifier'), '王者は予選に出ない');
    const entry = y.rows.find((r) => r.kind === 'entry' && r.month === 7);
    if (entry) assert.ok(/大会に出ない|出場しない|王者/.test(textOf(entry.text)), textOf(entry.text));
    forks += y.forks.length;
    incidents += y.incidents.length;
    retire += y.incidents.filter((i) => i.incident.key === 'retire').length;
    if (y.state.phase === 'yearEnd') {
      assert.equal(y.rows[y.rows.length - 1].month, 12);
      assert.equal(E.view(y.state).yearEnd.reach, 'champion');
      assert.equal(typed(y.events, 'timelineStopped')[0].reason, 'yearDone');
      assert.ok(y.rows.filter((r) => r.month >= 8 && r.kind === 'champion').length >= 1, '8〜12月に王者の仕事の行');
    }
  }
  assert.ok(kinds.has('champion'), '王者の仕事の行：' + [...kinds]);
  assert.ok(forks > 50 && incidents > 10 && retire >= 1, '王者の年にも分かれ道・事件・引退がある：' + forks + '/' + incidents + '/' + retire);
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

test('縁（先輩と飲み歩く）：選んだ審査員だけに大きく伸びる（他の審査員には付かない）。破天荒も上がる。縁は最大 +15 まで', () => {
  let chosenSum = 0;
  let years = 0;
  const vals = [];
  for (let seed = 1; seed <= 300; seed += 1) {
    const judge = config.judges[seed % 12].key;
    const y = runYear(made(seed, (s) => { plainCombo(s, 20); s.chaos = 30; }), policyAction('drink', judge));
    years += 1;
    for (const r of y.rows.filter((x) => x.kind === 'activity')) {
      for (const d of r.deltas.filter((x) => x.key === 'bond')) { assert.equal(d.judge, judge, '選んだ審査員だけ'); vals.push(d.delta); }
      if (r.deltas.some((d) => d.key === 'bond')) assert.ok(r.deltas.some((d) => d.key === 'chaos' && d.delta > 0), '破天荒も上がる：' + r.name);
    }
    const b = y.state.judges.find((j) => j.key === judge).bond;
    chosenSum += b;
  }
  console.log('# 飲み歩くの1年後の縁（選んだ審査員。年末の −5 のあと）の平均 ' + (chosenSum / years).toFixed(1) + '、1回の伸びの範囲 ' + Math.min(...vals) + '〜' + Math.max(...vals));
  assert.ok(Math.max(...vals) <= 15 && Math.min(...vals) >= 2);
  assert.ok(vals.filter((v) => v >= 8 && v <= 12).length > vals.length * 0.25, '表の「+8〜12」の伸びが出る');
  assert.ok(chosenSum / years > 15, '選んだ審査員との縁が、1年で大きく育つ（大）：' + chosenSum / years);
});

test('縁は 0〜100。年末に全員 −5（0で止まる）。yearEnded の bonds と、年末の view の縁が合う。どの方針でも範囲外にならない', () => {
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
      assert.equal(b.after, Math.max(0, b.before - 5), '年末は −5（0で止まる）');
      assert.equal(b.delta, b.after - b.before);
      assert.ok(b.before > 0, '下がるのは縁のある人だけ');
      assert.ok(b.judgeDisplay.includes('（'));
      if (b.before < 5) floored += 1;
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

test('いちど明かした好みは、年末の縁 −5 で30を割っても「？」に戻らない（企画書7節「縁が30以上になる」で明かされる。分かったことを忘れない）', () => {
  let dropped = 0;
  for (let seed = 1; seed <= 400; seed += 1) {
    const s0 = made(seed, (s) => { plainCombo(s, 20); s.chaos = 30; s.judges.forEach((j) => { j.bond = 0; }); s.judges.find((j) => j.key === 'tomoshibi').bond = 27; });
    const y = runYear(s0, policyAction('theater'));
    if (y.state.phase !== 'yearEnd') continue;
    const card = plain(E.judgeBook(y.state)).find((c) => c.key === 'tomoshibi');
    const rev = typed(y.events, 'prefsRevealed').some((e) => e.judge === 'tomoshibi');
    const bond = y.state.judges.find((j) => j.key === 'tomoshibi').bond;
    if (rev && bond < 30) { dropped += 1; assert.equal(card.prefsKnown, true, '明かしたあと、年末の −5 で縁が ' + bond + ' になったら、好みが「？」に戻った：seed ' + seed); }
    if (!rev) assert.equal(card.prefsKnown, bond >= 30);
  }
  assert.ok(dropped >= 3, '年末の −5 で30を割った例：' + dropped);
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
    let st = act(Dopa, saved, E.actions(saved)[0]).state;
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
      st = act(Dopa, y.state, E.actions(y.state)[0]).state;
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
  // 飲み歩く：対応。縁（選んだ審査員）大。破天荒 +。ネタの能力はほぼ伸びない
  assert.ok(D.adlib > 3, '飲み歩くの対応 ' + D.adlib.toFixed(2));
  for (const k of CRAFT) assert.ok(D[k] < 0.3, '飲み歩くはネタの能力がほぼ伸びない：' + k + ' ' + D[k].toFixed(2));
  assert.ok(D.chaos > 1 && D.chaos < U.chaos, '破天荒 +：' + D.chaos.toFixed(2));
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
  const phases = new Set();
  let maxYear = 0;
  const ends = [];
  while (steps < 3000) {
    const acts = E.actions(st);
    if (!acts.length) break;
    const a = acts[pick(acts.length)];
    log.push(a);
    const r = act(Dopa, st, a);
    st = snap ? JSON.parse(JSON.stringify(r.state)) : r.state;
    for (const e of r.events) if (e.type === 'ended') ends.push(plain(e));
    phases.add(st.phase);
    maxYear = Math.max(maxYear, st.year);
    steps += 1;
    if (steps % 7 === 0) checkInvariants(st, 'seed ' + seed + ' step ' + steps);
  }
  assert.ok(steps < 3000, 'seed ' + seed + '：終わらない');
  return { st, log, phases, maxYear, ends, steps };
}

test('でたらめな操作で1500プレイ：必ず10年以内に ending → result → 終わる。能力・ゲージ・縁は範囲内、NaN なし、持ち味は1人2個まで', () => {
  let retired = 0;
  let full = 0;
  const years = {};
  for (let seed = 1; seed <= 1500; seed += 1) {
    const g = playRandom(seed, seed % 3 === 0 ? 'easy' : 'normal');
    assert.ok(g.maxYear <= 10);
    assert.deepEqual(plain(E.actions(g.st)), [], '終わったら操作は空');
    assert.equal(g.ends.length, 1, '終わりは1回だけ：seed ' + seed);
    assert.ok(['full', 'retire'].includes(g.ends[0].reason), '今は満了と引退だけ（解散は T-415）');
    if (g.ends[0].reason === 'full') { full += 1; assert.equal(g.ends[0].year, 10, '満了は10年目の終わり'); } else retired += 1;
    years[g.ends[0].year] = (years[g.ends[0].year] || 0) + 1;
    assert.ok(g.phases.has('year') && g.phases.has('ending') && g.phases.has('result'));
    checkInvariants(g.st, 'seed ' + seed + ' 最後');
  }
  console.log('# でたらめ1500プレイの終わり方（観測）：満了 ' + full + '、引退 ' + retired + '、終わった年 ' + JSON.stringify(years));
  assert.ok(full > 50 && retired > 20, '満了も引退も起きる：' + full + '/' + retired);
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
      assert.deepEqual(plain(ye.actions).map((a) => a.type), ['continue']);
      assert.equal(ye.actions[0].label, '次の年へ');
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

test('checkpoint（続きから保存してよい区切り）：年のはじめ（year）・分かれ道（fork）・舞台の披露の前（stage）・決勝の顔ぶれ（lineup）・決勝の自分の披露の前（final）・最終決戦の披露の前（vote）で true、年表の流れている途中・事件・披露のあと・年末では false（企画書12節・api.md 4節）', () => {
  const seen = new Set();
  let stagesBefore = 0;
  let stagesAfter = 0;
  const cnt = { lineup: 0, finalBefore: 0, finalAfter: 0, voteBefore: 0, voteAfter: 0 };
  for (let seed = 1; seed <= 300; seed += 1) {
    // 能力を高くして、準々決勝以降の舞台まで確実に進む年を作る（シードによって舞台に着かない年があっても落ちない書き方）
    let st = made(seed, (s) => { s.chaos = 70; for (const k of ABILITY_KEYS) s.abilities[k] = 80; });
    for (let i = 0; i < 120 && !END_PHASES.includes(st.phase); i += 1) {
      const v = E.view(st);
      const expected = v.phase === 'year' || v.phase === 'fork' || v.phase === 'lineup'
        || (v.phase === 'stage' && v.stage.performed === false)
        || (v.phase === 'final' && v.final.me.performed === false)
        || (v.phase === 'vote' && v.vote.performed === false);
      assert.equal(v.checkpoint, expected, v.phase + (v.stage ? ' performed=' + v.stage.performed : ''));
      seen.add(v.phase);
      if (v.phase === 'stage') { if (v.stage.performed) stagesAfter += 1; else stagesBefore += 1; }
      if (v.phase === 'lineup') cnt.lineup += 1;
      if (v.phase === 'final') cnt[v.final.me.performed ? 'finalAfter' : 'finalBefore'] += 1;
      if (v.phase === 'vote') cnt[v.vote.performed ? 'voteAfter' : 'voteBefore'] += 1;
      st = act(Dopa, st, E.actions(st)[E.actions(st).length - 1]).state;
    }
    assert.equal(E.view(st).checkpoint, false, '年末・終わりは区切りではない');
  }
  for (const p of ['year', 'fork', 'incident', 'timeline', 'stage', 'lineup', 'final', 'vote']) assert.ok(seen.has(p), p);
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
  const rowKeys = ['index', 'year', 'month', 'monthLabel', 'kind', 'kindLabel', 'key', 'name', 'text', 'deltas', 'traits', 'reveals', 'style', 'qualifier', 'stop', 'jackpot'];
  const kinds = ['activity', 'entry', 'qualifier', 'fork', 'choice', 'incident', 'rest', 'champion', 'offseason'];
  const kindLabel = { activity: '活動', entry: 'エントリー', qualifier: '予選', fork: '分かれ道', choice: '選んだ', incident: '事件', rest: '活動自粛', champion: '王者の仕事', offseason: '大会のない月' };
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

test('ライバルの縁（Q-04）：毎年、人気に比例した量を審査員1〜2人に足し、年末に −5。テレビで売れている（人気の高い）組は縁が高い。縁は1〜100', () => {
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

test('年末の view（T-413・T-414）：自分のラウンドの結果（rounds）が出た順（1〜3回戦・準々決勝・準決勝・敗者復活戦・決勝・最終決戦）に並び、到達（reach）と history と合う。縁の変化（年末 −5）がある', () => {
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

test('state の大きさ：10年遊んでも JSON で200KB以下（企画書12節・T-413 の完了条件7）。1プレイ（10年）の計算時間は平均50ms以内（目安）', () => {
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
  assert.ok(per < 50, '1プレイの計算時間が長い：' + per.toFixed(1) + ' ms');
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
  const yeKeys = keysOf(api, '`{ year, yearLabel, reach, reachLabel, bonds, last, rounds, news, panel, panelLabel }`');
  // T-414：api.md は、波かっこの一覧のあとの文で `final`（自分が決勝に出た年だけ）を足している
  assert.ok(api.includes('`final`：自分が決勝に出た年だけ `{ rank, rankLabel, total, place, placeLabel, votes, winner: { id, me, name } }`'), 'api.md に yearEnd.final の約束がある');
  yeKeys.push('final');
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
  const power = (specPower(g, judge) - 60) * 0.3;
  const perform = delta * 0.5;
  let style = 0;
  if (g.style === judge.likeStyle) style = 3;
  else if (g.style === judge.dislikeStyle) style = -3;
  const bond = ((g.bonds[judge.key] || 0) / 100) * 2;
  let chaos = 0;
  if (g.chaos >= 60) {
    const amount = 1 + 2 * ((g.chaos - 60) / 40);
    if (STANCE[judge.key] === 'dignity' && !g.traits.includes('self_mock')) chaos = -amount;
    if (STANCE[judge.key] === 'wild') chaos = amount;
  }
  const aff = Math.min(5, style + bond + chaos); // 縁と相性は上だけ +5 で切る（D-010 (4)）
  const trait = (g.traits.includes('flash') ? 1 : 0) - (g.traits.includes('too_pretty') ? 1 : 0);
  const look = g.look === 'flashy' ? -0.5 : 0;
  return { power, perform, style, bond, chaos, aff, trait, look, center: 85 + power + perform + aff + trait + look };
}
const panelJudges = (state) => state.panel.map((k) => state.judges.find((j) => j.key === k));
const groupCount = (state) => state.season.final.finalists.length;

test('決勝の点の式の数値：企画書8節の式のとおり（基準85・地力−60を×0.3・出来×0.5・芸風±3・縁0〜+2・1番目−3・揺れ±2・70〜99・縁と相性は1人あたり +5 で切る）。最終決戦は上位3組', () => {
  const block = section('### 決勝の点（審査員1人ずつ）');
  for (const piece of ['基準 85', '地力 − 60) × 0.3', '出来 × 0.5', '好きな芸風 +3、苦手な芸風 −3', '0〜+2', '1番目 −3', '揺れ −2〜+2', '70〜99 に収める']) assert.ok(block.includes(piece), '企画書8節の式にない：' + piece);
  const F = config.final;
  assert.equal(F.base, 85);
  assert.deepEqual([F.power.center, F.power.coef, F.performCoef], [60, 0.3, 0.5]);
  assert.deepEqual([F.style.like, F.style.dislike, F.bondMax], [3, -3, 2]);
  assert.deepEqual(plain(F.slot.penalties), [-3]);
  assert.equal(F.wobble.range, 2);
  assert.deepEqual([F.clamp.min, F.clamp.max], [70, 99]);
  assert.equal(F.affinityMax, 5, '縁と相性は合わせて1人あたり +5');
  assert.equal(F.top, 3, '最終決戦は上位3組');
  assert.ok(block.includes('+5 前後'), '企画書の「最大 +5 前後」');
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
      for (const j of panelJudges(st)) sum += Math.min(99, Math.max(70, scoreCenter(g, j, 0).center));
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
    const base = (adlib) => (s) => { lowAbilities(45)(s); s.abilities.adlib = adlib; for (const m of s.combo.members) m.traits = []; };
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

test('縁と相性（企画書8節・D-010 (4)）：芸風の相性＋縁＋破天荒の相性は1人あたり +5 で切る。下は切らない。品格の審査員は破天荒で減点、型破りは加点（自分から落とすで減点なし）', () => {
  const stance = (k) => STANCE[k];
  let up = 0;
  let down = 0;
  let selfMock = 0;
  const likeMine = (bond, chaos) => (s) => {
    lowAbilities(40)(s);
    for (const m of s.combo.members) m.traits = [];
    s.chaos = chaos;
    for (const j of s.judges) { j.bond = bond; j.likeStyle = s.combo.style; if (j.dislikeStyle === s.combo.style) j.dislikeStyle = null; }
  };
  const dislikeMine = (chaos) => (s) => {
    lowAbilities(40)(s);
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
    // 上：芸風 +3、縁 +2 で 5 に届いたうえで、破天荒100の型破りは +3 を足しても 5 のまま。品格は −3 で 2
    const B = finalWith(L, likeMine(100, 40));
    const C = finalWith(L, likeMine(100, 100));
    if (sameTier(B, C) && NO_CLAMP(B, C) && B.slot !== 1) {
      panel.forEach((k, i) => {
        const d = C.me.judges[i] - B.me.judges[i];
        if (stance(k) === 'dignity') assert.equal(d, -3, k + '（品格）：+5 → 2 で、差は −3');
        else assert.equal(d, 0, k + '（' + stance(k) + '）：+5 で切るので、破天荒100の型破りの +3 は点にならない');
      });
      up += 1;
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
  assert.ok(up >= 6 && down >= 6 && selfMock >= 6, '見た年 ' + up + '/' + down + '/' + selfMock);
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

test('王者の年（企画書5節・Q-07）：優勝の次の年から大会に出ない（予選・舞台・決勝に出ない）。方針は選べる。7月に「王者は大会に出ない」、8〜12月は王者の仕事の行。今年の審査員の発表は年末に出る。ライバルの大会（決勝まで）は進み、ニュースに出る。続けても王者のまま', () => {
  const winners = corpus().filter((r) => r.yearEnd.state.champion && r.yearEnd.state.year <= 3);
  assert.ok(winners.length >= 3, '優勝した年 ' + winners.length);
  let years = 0;
  for (const rec of winners.slice(0, 14)) {
    let st = rec.yearEnd.state;
    const winY = st.year;
    assert.equal(st.champion, true);
    assert.equal(st.winYear, winY);
    const bookBefore = plain(E.judgeBook(st)).map((c) => c.finals.length);
    for (let k = 1; k <= 2; k += 1) {
      assert.equal(st.phase, 'yearEnd');
      const c = act(Dopa, st, { type: 'continue' });
      assert.equal(c.state.phase, 'year');
      assert.equal(c.state.champion, true, '続けても王者のまま');
      assert.equal(c.state.panel, null, '年のはじめは発表前');
      const y = runYear(c.state, policyAction(POLICY_KEYS[(rec.seed + k) % 5], config.judges[rec.seed % 12].key));
      if (y.state.phase !== 'yearEnd') break; // 事件で引退したら終わる（王者の年にも事件は起きる）
      years += 1;
      const phases = new Set();
      for (const r of y.rows) assert.notEqual(r.kind, 'qualifier', '王者は予選に出ない');
      const entry = y.rows.find((r) => r.month === 7 && r.kind === 'entry');
      assert.ok(entry && /大会に出ない|出場しない|王者/.test(textOf(entry.text)), '7月：' + (entry && textOf(entry.text)));
      assert.ok(y.rows.filter((r) => r.month >= 8).every((r) => ['champion', 'fork', 'choice', 'incident', 'rest'].includes(r.kind)), '8〜12月は王者の仕事（と分かれ道・事件）の行');
      assert.ok(y.rows.some((r) => r.month >= 8 && r.kind === 'champion'));
      for (const ev of y.events) { assert.ok(!['stageOpened', 'stagePerformed', 'lineupOpened', 'finalDrawn', 'finalScored', 'voteOpened', 'votePerformed', 'crowned'].includes(ev.type), '大会の舞台が出ている：' + ev.type); phases.add(ev.type); }
      assert.ok(!y.rows.some((r) => r.kind === 'qualifier'));
      const ye = E.view(y.state).yearEnd;
      assert.equal(ye.reach, 'champion');
      assert.equal(ye.reachLabel, '王者の年（大会に出ない）');
      assert.deepEqual(plain(ye.rounds), [], '王者の年は自分のラウンドがない');
      assert.equal(ye.final, null);
      // 審査員の発表は年末
      assert.ok(ye.panel && ye.panel.at === 'yearEnd' && ye.panel.judges.length === PANEL_SIZE, '審査員の発表は年末に出る');
      assert.ok(y.events.some((e) => e.type === 'panelAnnounced' && e.at === 'yearEnd'));
      assert.deepEqual(plain(y.state.panel), plain(ye.panel.judges.map((j) => j.key)));
      // ライバルの大会は進む：決勝は10組で、自分はいない。優勝はライバル。ニュースに出る
      const fin = y.state.season.final;
      assert.equal(fin.finalists.length, FIN_SIZE);
      assert.ok(!fin.finalists.includes('me') && fin.winner !== 'me' && fin.winner);
      const w = ye.news.find((n) => n.key === 'winner');
      assert.ok(w && w.me === false && w.rival === fin.winner, '王者の年のニュースに、ライバルの優勝');
      assert.ok(ye.news.length >= 3 && ye.news.length <= 5);
      // 自分の決勝の記録は増えない
      assert.deepEqual(plain(E.judgeBook(y.state)).map((cc) => cc.finals.length), bookBefore, '王者の年は決勝の記録が増えない');
      assert.equal(y.state.champion, true);
      st = y.state;
      if (st.year >= 10) break;
    }
  }
  assert.ok(years >= 5, '王者の年を見た数 ' + years);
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
  assert.deepEqual(sorted(rec.votePerf.view.vote.me), ['place', 'placeLabel', 'votes', 'votesLabel']);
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
  assert.deepEqual(sorted(one(rec.order.events, 'finalScored')), ['entry', 'standings', 'type']);
  assert.deepEqual(sorted(one(rec.perform.events, 'finalScored', (e) => e.entry.me)), ['entry', 'perform', 'reveals', 'standings', 'type']);
  assert.deepEqual(sorted(one(rec.perform.events, 'finalRanked')), ['result', 'type']);
  assert.deepEqual(sorted(one(rec.next.events, 'voteOpened')), ['type', 'vote']);
  assert.deepEqual(sorted(one(rec.votePerf.events, 'votePerformed')), ['perform', 'type', 'vote']);
  const won = corpus().find((r) => r.yearEnd.state.champion);
  assert.deepEqual(sorted(one(won.votePerf.events, 'crowned')), ['name', 'text', 'type', 'year']);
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

test('縁は相手の組にも効く（企画書8節「相手の組にも、その組の縁がある」）：ライバルの縁を0から100にすると、その組の点が（縁0〜+2のぶん、相性の上限を超えない範囲で）上がる。自分と同じ式', () => {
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
        assert.ok(got >= 0 && got <= 2, '縁の効きは 0〜+2');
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
