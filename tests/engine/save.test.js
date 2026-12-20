'use strict';
// 保存 v2（T-415。企画書12節・Q-13・Q-19・Q-20、docs/api.md 8節）：profile（名鑑・図鑑・解放）、続きから（suspend → resume）、
// 0.1 の名鑑の引き継ぎ（1回だけ・合算しない）、壊れた文字列・古い版の run で例外を投げない、大きさ。
// 続きからは、1つのプレイの中の区切りで suspend → 文字列 → resume し、その先を同じ選び方で進めて、結果が同じになるかを見る（10年を1回だけ回す）。

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine } = require('../helpers/engine.js');
const { plain, act } = require('../helpers/play.js');

const Dopa = loadEngine();
const E = Dopa.engine;
const S = Dopa.save;
const config = plain(Dopa.config);

// 続きからを確かめるプレイ（かしこい遊び方で、年表・分かれ道・事件・舞台・決勝の顔ぶれ・決勝・最終決戦・年末・エンディングを全部通るシード）
const PLAY_SEED = 5; // T-416 のバランスの調整で、3 から 1 に、D-014 の調整で 1 から 2 に、D-020（0.2.1）で 2 から 5 に替えた（どれも、プレイが事件を通らなくなったため）

function playAll(seed) {
  let s = E.create({ seed });
  s = E.apply(s, { type: 'roll' }).state;
  s = E.apply(s, { type: 'commit' }).state;
  const steps = [{ state: s, events: [] }];
  for (let i = 0; i < 3000; i += 1) {
    const a = Dopa.sim.choose(s, 'smart');
    if (!a) break;
    const r = act(Dopa, s, a);
    s = r.state;
    steps.push({ state: s, events: r.events });
  }
  return steps;
}

// その先を、同じ選び方で終わりまで進める（イベントと終わりの state）
function rest(state) {
  let s = state;
  const events = [];
  for (let i = 0; i < 3000; i += 1) {
    const a = Dopa.sim.choose(s, 'smart');
    if (!a) break;
    const r = act(Dopa, s, a);
    events.push(...r.events);
    s = r.state;
  }
  return { state: plain(s), events: plain(events) };
}

// 区切りの種類（その局面の見せ方）
function kindOf(s) {
  const v = E.view(s);
  if (s.phase === 'stage') return 'stage-' + s.stage.round + (s.stage.performed ? '-after' : '-before');
  if (s.phase === 'final') return 'final-' + (v.final.me.performed ? 'after' : 'before');
  if (s.phase === 'vote') return 'vote-' + (v.vote.performed ? 'after' : 'before');
  if (s.phase === 'incident') return 'incident-' + (s.incident.retire ? 'retire' : s.incident.key);
  if (s.phase === 'timeline') return 'timeline-' + s.stop.reason;
  return s.phase;
}

const steps = playAll(PLAY_SEED);

test('続きから：区切り（年のはじめ・年表の途中・分かれ道・事件・舞台・決勝の顔ぶれ・決勝・最終決戦・年末・エンディング・結果）で suspend → 文字列 → resume すると同じ局面に戻り、その先の結果も同じ', () => {
  const firsts = new Map();
  steps.forEach((st, i) => {
    const k = kindOf(st.state);
    if (!firsts.has(k)) firsts.set(k, i);
  });
  const kinds = [...firsts.keys()];
  for (const need of ['year', 'timeline-qualified', 'fork', 'incident-small', 'stage-qf-before', 'stage-qf-after', 'stage-sf-before', 'lineup', 'final-before', 'final-after', 'vote-before', 'vote-after', 'yearEnd', 'ending', 'result']) {
    assert.ok(kinds.some((k) => k === need || (need === 'incident-small' && k.startsWith('incident-'))), 'シード ' + PLAY_SEED + ' のプレイに ' + need + ' がない：' + kinds.join(','));
  }
  let checked = 0;
  for (const [kind, i] of firsts) {
    const original = steps[i].state;
    const run = S.suspend(original);
    assert.ok(run, kind + ' で suspend できる');
    const text = S.serialize({ profile: S.empty(), run });
    const parsed = S.parse(text);
    assert.equal(parsed.broken, false);
    const resumed = S.resume(parsed.run);
    assert.ok(resumed, kind + ' で resume できる');
    assert.deepEqual(plain(resumed), plain(original), kind + '：同じ局面');
    assert.deepEqual(plain(E.view(resumed)), plain(E.view(original)), kind + '：同じ見た目');
    // その先の結果：元のプレイの続きと同じ
    const want = { state: plain(steps[steps.length - 1].state), events: plain(steps.slice(i + 1).flatMap((x) => x.events)) };
    const got = rest(resumed);
    assert.deepEqual(got.state, want.state, kind + '：終わりの state が同じ');
    assert.deepEqual(got.events, want.events, kind + '：その先のイベントが同じ');
    checked += 1;
  }
  assert.ok(checked >= 15, String(checked));
  // 年の途中の区切り（2年目以降の年のはじめ・分かれ道）も、いくつか確かめる
  for (const i of [Math.floor(steps.length / 3), Math.floor(steps.length / 2), steps.length - 3]) {
    const r = S.resume(S.parse(S.serialize({ profile: S.empty(), run: S.suspend(steps[i].state) })).run);
    assert.deepEqual(rest(r).state, plain(steps[steps.length - 1].state), '手 ' + i);
  }
});

test('続きから：結成ガチャの途中と、結果を閉じたあとは suspend しない（null）。resume は形・版が合わない run で null（例外を投げない）', () => {
  let g = E.create({ seed: 1 });
  assert.equal(S.suspend(g), null);
  g = E.apply(g, { type: 'roll' }).state;
  assert.equal(S.suspend(g), null);
  const open = steps.find((st) => st.state.phase === 'result' && !st.state.finished).state;
  assert.ok(S.suspend(open), '結果を閉じる前は続きにできる');
  const done = act(Dopa, open, { type: 'finish' }).state;
  assert.equal(S.suspend(done), null);
  const good = S.suspend(steps[5].state);
  const bad = [
    null,
    undefined,
    42,
    'run',
    [],
    {},
    { format: 99, v: E.STATE_VERSION, state: good.state },
    { format: good.format, v: 1, state: good.state },
    { format: good.format, v: E.STATE_VERSION, state: null },
    { format: good.format, v: E.STATE_VERSION, state: Object.assign({}, good.state, { phase: 'gacha' }) },
    { format: good.format, v: E.STATE_VERSION, state: Object.assign({}, good.state, { v: 1 }) },
    { format: good.format, v: E.STATE_VERSION, state: Object.assign({}, good.state, { judges: [] }) },
    { format: good.format, v: E.STATE_VERSION, state: Object.assign({}, good.state, { combo: null }) },
    { format: good.format, v: E.STATE_VERSION, state: Object.assign({}, good.state, { abilities: 'x' }) },
    { format: good.format, v: E.STATE_VERSION, state: Object.assign({}, good.state, { finished: true }) },
    { format: good.format, v: E.STATE_VERSION, state: Object.assign({}, good.state, { rivals: null }) },
    { format: good.format, v: E.STATE_VERSION, state: Object.assign({}, good.state, { phase: 'stage', stage: null }) },
  ];
  for (const b of bad) assert.doesNotThrow(() => assert.equal(S.resume(b), null), JSON.stringify(b && b.state ? b.state.phase : b));
  assert.ok(S.resume(good), 'ちゃんとした run は読める');
  // resume は run と共有しない
  const r = S.resume(good);
  r.year = 99;
  assert.notEqual(good.state.year, 99);
  // タイトルの「続きから」の要約
  const info = plain(S.runInfo(good));
  assert.equal(info.name, steps[5].state.combo.name);
  assert.equal(info.yearLabel, steps[5].state.year + '年目');
  assert.equal(info.phaseLabel, config.text.run.phase[steps[5].state.phase]);
  assert.equal(S.runInfo({ format: 1 }), null);
});

test('保存の文字列：serialize → parse で同じ profile と run。壊れた文字列・知らない版でも例外を投げず、空の profile と broken', () => {
  const end = Dopa.presets.make('result', 'win').state;
  const p = S.add(S.empty(), end).profile;
  const run = S.suspend(steps[10].state);
  const back = S.parse(S.serialize({ profile: p, run }));
  assert.equal(back.broken, false);
  assert.deepEqual(plain(back.profile), plain(p));
  assert.deepEqual(plain(back.run), plain(run));
  assert.deepEqual(plain(S.parse(null)), { profile: plain(S.empty()), run: null, broken: false }, '保存がない（初めて）');
  assert.deepEqual(plain(S.parse('')), { profile: plain(S.empty()), run: null, broken: false });
  for (const text of ['{', 'null', '[]', '42', '"x"', '{"format":1,"profile":{"records":[]}}', '{"format":2}', '{"format":2,"profile":null}', '{"format":2,"profile":{"records":"x"}}', '\u0000\u0001', '{"format":2,"profile":{"records":[{"name":1}]}}']) {
    let r;
    assert.doesNotThrow(() => (r = S.parse(text)), text);
    assert.equal(r.broken, true, text);
    assert.ok(Array.isArray(r.profile.records));
  }
  // 名鑑の一部だけ壊れている：読める組だけ残し、broken で知らせる
  const raw = JSON.parse(S.serialize({ profile: p, run: null }));
  raw.profile.records.push({ name: 'x', style: 'nope' }, 'junk');
  const part = S.parse(JSON.stringify(raw));
  assert.equal(part.broken, true);
  assert.equal(part.profile.records.length, 1);
  // 知らない芸風・エンディング・持ち味の key は捨てる
  raw.profile.unlocked = ['venom', 'zzz'];
  raw.profile.endings = { solo: 2, nope: 3 };
  raw.profile.traits = ['tinder', 'nope'];
  const k = plain(S.parse(JSON.stringify(raw)).profile);
  assert.deepEqual(k.unlocked, ['shabekuri', 'konto', 'system', 'venom']);
  assert.deepEqual(k.endings, { solo: 2 });
  assert.deepEqual(k.traits, ['tinder']);
});

test('名鑑に足す（add）：渡した profile は書き換えない。名鑑は新しい順で30組まで、優勝の回数・最速の優勝の年・決勝の回数・エンディングの図鑑・持ち味の図鑑・解放した芸風', () => {
  const win = Dopa.presets.make('result', 'win').state;
  const lose = Dopa.presets.make('result', null).state;
  const empty = S.empty();
  const before = JSON.stringify(empty);
  const a = S.add(empty, lose);
  assert.equal(JSON.stringify(empty), before, '書き換えない');
  assert.equal(a.profile.played, 1);
  assert.equal(a.profile.wins, 0);
  assert.equal(a.record.no, 1);
  assert.equal(a.record.reason, 'disband');
  assert.equal(a.record.ending, lose.end.ending);
  assert.deepEqual(plain(a.record.history), plain(lose.history).map((h) => ({ y: h.year, p: h.policy, r: h.reach })), '年ごとの1行の要約だけ（Q-20）');
  assert.deepEqual(plain(a.unlocked).map((u) => u.key), ['venom']);
  assert.deepEqual(plain(a.newEndings).map((e) => e.key), [lose.end.ending]);
  assert.deepEqual(plain(a.newTraits).map((t) => t.key).sort(), plain(lose.traitLog).sort(), 'このプレイで持った持ち味は、どれも初めて');
  const b = S.add(a.profile, win);
  assert.equal(b.profile.played, 2);
  assert.equal(b.profile.wins, 1);
  assert.equal(b.profile.fastestWin, win.winYear);
  assert.equal(b.profile.records[0].name, win.combo.name, '新しい順');
  // 優勝で ダブルボケ。このプレイは炎上・引退なしで10年を終えたので 怪演 も（小さなボヤは数えない。D-011 (2)・T-416）
  const cleanWin = win.history.every((h) => !h.incidents.some((k) => k === 'flame' || k === 'retire'));
  assert.deepEqual(plain(b.unlocked).map((u) => u.key), cleanWin ? ['double', 'kaien'] : ['double'], '毒舌はもう解放ずみ');
  assert.equal(b.profile.finals, a.record.finals + b.record.finals);
  assert.deepEqual(plain(b.profile.unlocked), ['shabekuri', 'konto', 'system', 'venom', 'double'].concat(cleanWin ? ['kaien'] : []));
  // 同じプレイを2回足さない（結果の画面を開き直したとき）
  const again = S.add(b.profile, win);
  assert.equal(again.profile.played, 2);
  assert.deepEqual(plain(again.newEndings), []);
  // 終わっていない state は足さない
  const mid = S.add(b.profile, steps[20].state);
  assert.equal(mid.record, null);
  assert.equal(mid.profile.played, 2);
  // 30組まで（古いものから消える）。回数は数え続ける
  let p = b.profile;
  for (let i = 0; i < 31; i += 1) p = S.add(p, Object.assign(plain(win), { seed: 1000 + i })).profile;
  assert.equal(p.records.length, config.storage.maxRecords);
  assert.equal(p.played, 33);
  assert.equal(p.records[0].no, 33);
  assert.equal(p.endings[win.end.ending], 32);
  // create に渡す足し分
  const opts = plain(S.createOptions(p));
  assert.deepEqual(opts.unlocked, plain(p.unlocked));
  assert.ok(opts.seenEndings.includes(win.end.ending));
  assert.deepEqual(opts.seenTraits, plain(p.traits));
  const s = E.create(Object.assign({ seed: 9 }, S.createOptions(p)));
  assert.deepEqual(plain(s.unlocked), ['shabekuri', 'konto', 'system', 'venom', 'double'].concat(cleanWin ? ['kaien'] : []), '解放は保存をまたいで効く');
});

test('0.1 の名鑑の引き継ぎ（Q-19）：名鑑の下の「0.1 の大会」に別枠で1回だけ。優勝の回数などは合算しない。v1 は読むだけ。壊れた v1 でも例外を投げない', () => {
  const v1 = JSON.stringify({
    format: 1,
    profile: {
      records: [
        { no: 2, id: 'a', name: '角砂糖座', combo: 'shabekuri', comboLabel: 'しゃべくり', mode: 'normal', modeLabel: '通常', reached: 'vote', reachedLabel: '優勝', won: true, place: 1, score: 650, scoreKind: 'final' },
        { no: 1, id: 'b', name: '夜明け製作所', combo: 'konto', comboLabel: 'コント漫才', mode: 'easy', modeLabel: '接待', reached: 'sf', reachedLabel: '準決勝で敗退', won: false, place: null, score: 44, scoreKind: 'prelim' },
        { broken: true },
      ],
      played: 2,
      wins: 1,
      finals: 1,
      best: 650,
      bestPrelim: 50,
      unlocked: ['shabekuri', 'konto'],
    },
  });
  const legacy = plain(S.importV1(v1));
  assert.equal(legacy.records.length, 2);
  assert.deepEqual(legacy.records[0], { name: '角砂糖座', comboLabel: 'しゃべくり', modeLabel: '通常', reachedLabel: '優勝', won: true, score: 650 });
  assert.equal(legacy.wins, 1);
  const first = S.load(null, v1);
  assert.equal(first.imported, 2);
  assert.equal(first.changed, true);
  assert.equal(first.profile.wins, 0, '合算しない');
  assert.equal(first.profile.played, 0);
  assert.equal(first.profile.records.length, 0);
  assert.deepEqual(plain(first.profile.unlocked), ['shabekuri', 'konto', 'system'], '0.1 の解放（型）は 0.2 の芸風に持ち込まない');
  // 2回目からは引き継がない（v2 に引き継いだ印がある）
  const p2 = S.add(first.profile, Dopa.presets.make('result', 'win').state).profile;
  const second = S.load(S.serialize({ profile: p2, run: null }), v1);
  assert.equal(second.imported, 0);
  assert.equal(second.changed, false);
  assert.equal(second.profile.legacy.records.length, 2, '二重にしない');
  assert.equal(second.profile.wins, 1);
  // v1 がない・壊れている：引き継ぐものなし（例外を投げない）。印は立てる
  for (const bad of [null, '', '{', '{"format":2}', '{"format":1,"profile":null}', '{"format":1,"profile":{"records":3}}']) {
    let r;
    assert.doesNotThrow(() => (r = S.load(null, bad)), String(bad));
    assert.equal(r.profile.legacy, null);
    assert.equal(r.profile.legacyChecked, true);
    assert.equal(r.imported, 0);
  }
  // 名鑑の画面の形：0.1 の大会は別枠
  const book = plain(S.book(second.profile));
  assert.equal(book.legacy.title, '0.1 の大会');
  assert.equal(book.legacy.records.length, 2);
  assert.equal(book.stats.wins, 1);
  assert.equal(book.records.length, 1);
});

test('名鑑・図鑑の画面の形（book）：名鑑の組（年ごとの要約つき）、エンディングの図鑑（見たもの＋「？」と条件のヒント）、持ち味の図鑑、芸風の解放', () => {
  const p = Dopa.presets.make('book', 'some').profile;
  const b = plain(S.book(p));
  assert.ok(b.records.length >= 8);
  assert.ok(b.stats.wins >= 1);
  assert.ok(b.legacy && b.legacy.records.length > 0);
  assert.equal(b.endings.length, 20);
  for (const e of b.endings) {
    if (e.seen) assert.ok(e.count > 0 && e.title !== '？' && e.hint === null);
    else assert.ok(e.title === '？' && e.hint && e.count === 0);
  }
  assert.equal(b.endingsSeen, b.endings.filter((e) => e.seen).length);
  assert.equal(b.traits.length, config.traits.length);
  assert.ok(b.traits.some((t) => t.seen) && b.traits.some((t) => !t.seen && t.label === '？'));
  assert.equal(b.styles.length, 6);
  for (const r of b.records) {
    assert.ok(r.history.length >= 1 && r.history.every((h) => h.yearLabel && h.policyLabel && h.reachLabel));
    assert.ok(r.endingTitle && r.titleLabel && r.achievement && r.reasonLabel);
  }
  assert.deepEqual(plain(S.book(null)).records, [], '空でも描ける');
});

test('保存の大きさ：名鑑30組（10年分の要約）＋いちばん大きい局面の run でも、合計100KB以下（localStorage に収まる）', () => {
  const full = act(Dopa, Dopa.presets.make('ending', null).state, { type: 'next' }).state;
  assert.equal(full.history.length, 10);
  let p = S.empty();
  for (let i = 0; i < config.storage.maxRecords; i += 1) p = S.add(p, Object.assign(plain(full), { seed: 5000 + i })).profile;
  p.legacy = S.importV1(JSON.stringify({ format: 1, profile: { records: Array.from({ length: 30 }, (_, i) => ({ name: '夜明け製作所' + i, comboLabel: 'しゃべくり', modeLabel: '通常', reachedLabel: '準決勝で敗退', won: false, score: 50 })), played: 30, wins: 0 } }));
  let biggest = steps[0].state;
  for (const st of steps) if (S.suspend(st.state) && JSON.stringify(st.state).length > JSON.stringify(biggest).length) biggest = st.state;
  const text = S.serialize({ profile: p, run: S.suspend(biggest) });
  const chars = text.length;
  const bytes = Buffer.byteLength(text, 'utf8');
  assert.ok(bytes <= 100 * 1024, 'UTF-8 で ' + bytes + ' バイト');
  assert.ok(chars <= 100 * 1024, chars + ' 文字');
});
