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
const { plain } = require('../helpers/play.js');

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

test('commit：1年目の year に入る。以後 roll は出せない（rejected）。year では T-412 まで actions が空', () => {
  let s = E.create({ seed: 8 });
  s = E.apply(s, { type: 'roll' }).state;
  const r = E.apply(s, { type: 'commit' });
  const v = E.view(r.state);
  assert.equal(v.phase, 'year');
  assert.equal(v.year, 1);
  assert.equal(v.yearLabel, '1年目');
  assert.ok(Array.isArray(v.yearPlan.policies) && v.yearPlan.policies.length === 5);
  assert.deepEqual(plain(E.actions(r.state)), []);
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

test('judgeBook(state)：持ち味「場を読む」を持つコンビなら、結成したら（commit のあと）12人全員の好みが見える', () => {
  let found = null;
  for (let seed = 1; seed <= 400 && !found; seed += 1) {
    let s = E.create({ seed });
    for (let i = 0; i < 30 && !found; i += 1) {
      s = E.apply(s, { type: 'roll' }).state;
      if (E.view(s).combo.members.some((m) => m.traits.some((t) => t.key === 'read_room'))) found = s;
    }
  }
  assert.ok(found, '場を読む を持つ引きが見つかる（金の持ち味の出やすさが0でない）');
  // ガチャの途中はまだ結成していない（docs/api.md 7.2節：false）。commit のあとで見える
  assert.ok(plain(E.judgeBook(found)).every((c) => !c.prefsKnown), 'ガチャの途中は見えない（api.md 7.2節）');
  const formed = E.apply(found, { type: 'commit' }).state;
  const book = plain(E.judgeBook(formed));
  assert.ok(book.every((c) => c.prefsKnown && c.likeStyle.known && c.likeAbility.known), '全員の好みが見える');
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
