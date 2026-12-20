'use strict';
// 1年の流れ（T-412。企画書5節・6節・7節・8節の1〜3回戦・11節、docs/api.md 4〜7節）。

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine } = require('../helpers/engine.js');
const { plain, startYear, act, playUntil, playYear, lcg } = require('../helpers/play.js');

const Dopa = loadEngine();
const E = Dopa.engine;
const R = Dopa.rules;
const config = plain(Dopa.config);

// state を JSON で複製して書き換える（テストで局面を作る）
function edit(state, fn) {
  const s = plain(state);
  fn(s);
  return s;
}
const rowsOf = (events) => plain(events.filter((e) => e.type === 'timelineRow').map((e) => e.row));

// ---------------------------------------------------------------------------
// 方針（企画書5節）
// ---------------------------------------------------------------------------

test('year の actions：方針4つと「先輩と飲み歩く」×審査員12人。primary は付けず、決めるボタンの文字は yearPlan.decideLabel', () => {
  const s = startYear(Dopa, { seed: 3 });
  const acts = plain(E.actions(s));
  assert.equal(acts.length, 4 + 12);
  assert.deepEqual(acts.slice(0, 4), [
    { type: 'policy', key: 'theater' },
    { type: 'policy', key: 'writing' },
    { type: 'policy', key: 'tv' },
    { type: 'policy', key: 'underground' },
  ]);
  assert.deepEqual(acts.slice(4).map((a) => a.judge), config.judges.map((j) => j.key));
  assert.ok(acts.slice(4).every((a) => a.key === 'drink'));
  const v = plain(E.view(s));
  assert.ok(v.actions.every((a) => a.primary === false && !a.confirm));
  assert.equal(v.actions[0].label, '劇場で叩き上げ');
  assert.equal(v.actions[4].label, '先輩と飲み歩く');
  assert.equal(v.actions[4].judgeDisplay, '権田 鉄心（重鎮）');
  assert.equal(v.yearPlan.decideLabel, 'この方針でいく');
});

test('policy の形が違えば rejected：飲み歩くに審査員がない・知らない審査員、ほかの方針に審査員、知らない方針', () => {
  const s = startYear(Dopa, { seed: 3 });
  for (const bad of [
    { type: 'policy', key: 'drink' },
    { type: 'policy', key: 'drink', judge: 'nobody' },
    { type: 'policy', key: 'theater', judge: 'gonda' },
    { type: 'policy', key: 'nope' },
    { type: 'policy' },
    { type: 'choose', index: 0 },
    { type: 'next' },
  ]) {
    const r = E.apply(s, bad);
    assert.equal(r.events[0].type, 'rejected', JSON.stringify(bad));
    assert.equal(r.state, s);
    assert.ok(r.events[0].reason.length > 0);
  }
  assert.match(E.apply(s, { type: 'policy', key: 'drink' }).events[0].reason, /審査員/);
});

test('year の view：見込み（3回戦まで通る見込み。Q-18）、去年の結果、危険水域の知らせ', () => {
  const s = startYear(Dopa, { seed: 5 });
  const v = plain(E.view(s));
  assert.ok(['高い', '五分', '厳しい'].includes(v.yearPlan.outlook.label));
  assert.equal(v.yearPlan.outlook.text, '3回戦まで通る見込み：' + v.yearPlan.outlook.label);
  assert.equal(v.yearPlan.lastYear, null);
  assert.equal(v.yearPlan.warning, null);
  // 能力が高いほど見込みが上がる
  const strong = edit(s, (x) => { for (const k of config.abilityKeys) x.abilities[k] = 90; });
  const weak = edit(s, (x) => { for (const k of config.abilityKeys) x.abilities[k] = 10; });
  assert.equal(plain(E.view(strong)).yearPlan.outlook.label, '高い');
  assert.equal(plain(E.view(weak)).yearPlan.outlook.label, '厳しい');
  assert.ok(Dopa.career.qualifyChance(strong) > Dopa.career.qualifyChance(s));
  // 危険水域が近い（70〜79）／危険水域（80〜）
  assert.equal(plain(E.view(edit(s, (x) => { x.chaos = 72; }))).yearPlan.warning.level, 'near');
  assert.equal(plain(E.view(edit(s, (x) => { x.chaos = 85; }))).yearPlan.warning.level, 'danger');
  assert.match(plain(E.view(edit(s, (x) => { x.chaos = 85; }))).yearPlan.warning.text, /引退/);
  // 1年を終えて次の年：去年の結果
  const y = playYear(Dopa, s, { key: 'theater' }).state;
  const y2 = act(Dopa, y, { type: 'continue' }).state;
  const v2 = plain(E.view(y2));
  assert.equal(v2.year, 2);
  assert.equal(v2.yearPlan.lastYear.year, 1);
  assert.equal(v2.yearPlan.lastYear.policyLabel, '劇場で叩き上げ');
  assert.ok(v2.yearPlan.lastYear.reachLabel.length > 0);
});

// ---------------------------------------------------------------------------
// 年表（企画書5節）
// ---------------------------------------------------------------------------

test('年表：policy で止まるところまで月が進み、行は1月から順。止まるのは分かれ道・事件・予選の敗退・3回戦の通過だけ', () => {
  for (let seed = 1; seed <= 60; seed += 1) {
    const s = startYear(Dopa, { seed });
    const r = act(Dopa, s, { type: 'policy', key: 'theater' });
    const rows = rowsOf(r.events);
    assert.equal(rows[0].month, 1);
    for (let i = 1; i < rows.length; i += 1) assert.ok(rows[i].month >= rows[i - 1].month);
    const st = r.state;
    assert.ok(['timeline', 'fork', 'incident'].includes(st.phase), st.phase);
    const last = rows[rows.length - 1];
    if (st.phase === 'fork') assert.equal(last.kind, 'fork');
    if (st.phase === 'incident') assert.ok(rows.some((x) => x.kind === 'incident'));
    if (st.phase === 'timeline') {
      const stop = plain(st.stop).reason;
      assert.ok(['miss', 'qualified', 'yearDone'].includes(stop));
      if (stop === 'miss') assert.equal(last.kind, 'qualifier');
      if (stop === 'qualified') assert.equal(last.qualifier.round, 'r3');
    }
    // 止まった行の印
    for (const row of rows) assert.equal(row.stop, row.kind === 'fork' || row.kind === 'incident' || (row.kind === 'qualifier' && !row.qualifier.passed));
  }
});

test('年表の行の形（api.md 7.3節）：月の見せ方、種類、名前、文の部品、増減 { key, label, delta, text }、予選の点数・ボーダー・差・あと◯点', () => {
  const { state } = playYear(Dopa, startYear(Dopa, { seed: 11 }), { key: 'drink', judge: 'gonda' });
  const rows = plain(state.timeline);
  assert.ok(rows.length >= 8);
  for (const row of rows) {
    assert.equal(row.monthLabel, row.month + '月');
    assert.ok(config.text.rowKinds[row.kind], row.kind);
    assert.equal(row.kindLabel, config.text.rowKinds[row.kind]);
    assert.ok(Array.isArray(row.text) && row.text.length > 0 && row.text.every((p) => typeof p.text === 'string'));
    for (const d of row.deltas) {
      assert.ok(Number.isInteger(d.delta) && d.delta !== 0);
      assert.equal(d.text, (d.delta > 0 ? '+' : '−') + Math.abs(d.delta));
      if (d.key === 'bond') assert.equal(d.judgeDisplay, R.judgeDisplay(d.judge));
    }
    if (row.kind === 'qualifier') {
      const q = row.qualifier;
      const round = config.qualifiers.rounds.find((x) => x.key === q.round);
      assert.equal(row.month, round.month);
      assert.equal(q.border, round.border);
      assert.equal(q.diff, q.score - q.border);
      assert.equal(q.passed, q.score >= q.border);
      assert.equal(q.shortText, q.passed ? q.diff + '点上' : 'あと' + -q.diff + '点');
      assert.equal(q.resultLabel, q.passed ? '通過' : '敗退');
    }
  }
  // 飲み歩くの縁は選んだ審査員に付く
  const bonds = rows.flatMap((r) => r.deltas.filter((d) => d.key === 'bond'));
  assert.ok(bonds.some((d) => d.judge === 'gonda'));
});

test('予選（1〜3回戦）：ボーダー 30・40・50、点数＝地力（芸風の重み、通好み +3）＋出来。7月にエントリーの行', () => {
  assert.deepEqual(config.qualifiers.rounds.map((r) => [r.label, r.month, r.border]), [['1回戦', 8, 30], ['2回戦', 9, 40], ['3回戦', 10, 50]]);
  let checked = 0;
  for (let seed = 1; seed <= 40; seed += 1) {
    const s = startYear(Dopa, { seed });
    const before = playUntil(Dopa, act(Dopa, s, { type: 'policy', key: 'theater' }).state, ['yearEnd'], (st, acts) => {
      return acts[acts.length - 1];
    });
    const rows = plain(before.state.timeline);
    const entry = rows.find((r) => r.kind === 'entry');
    if (entry && entry.key === 'entry') assert.equal(entry.month, 7);
    for (const row of rows.filter((r) => r.kind === 'qualifier')) {
      const delta = config.performReel.tiers.find((t) => t.key === row.qualifier.perform.key).delta;
      assert.equal(row.qualifier.perform.delta, delta);
      checked += 1;
    }
  }
  assert.ok(checked > 40);
  // 点数の式（rules）
  const ab = { boke: 40, tsukkomi: 50, structure: 30, acting: 30, adlib: 50, presence: 30 };
  assert.equal(R.prelimPower(ab, 'shabekuri', []), R.power(ab, 'shabekuri', []));
  assert.equal(R.prelimPower(ab, 'shabekuri', ['niche']), R.power(ab, 'shabekuri', []) + 3);
  assert.equal(R.prelimScore(41.7, 5), 46);
});

test('予選で敗退したら止まり、next でその年の年末へ（Q-06：11〜12月の行は出さない）。3回戦を通ったら止まり、next で準々決勝の舞台へ（T-413）', () => {
  let miss = 0;
  let qualified = 0;
  for (let seed = 1; seed <= 200 && (miss < 3 || qualified < 3); seed += 1) {
    let s = startYear(Dopa, { seed });
    s = playUntil(Dopa, act(Dopa, s, { type: 'policy', key: 'theater' }).state, ['timeline']).state;
    while (s.phase !== 'timeline') s = playUntil(Dopa, act(Dopa, s, E.actions(s).slice(-1)[0]).state, ['timeline']).state;
    const stop = plain(s.stop).reason;
    const v = plain(E.view(s));
    assert.deepEqual(v.actions.map((a) => a.type), ['next']);
    assert.equal(v.actions[0].primary, true);
    assert.equal(v.timeline.stop.reason, stop);
    if (stop === 'miss' || stop === 'qualified') {
      if (stop === 'miss') miss += 1;
      else qualified += 1;
      assert.ok(v.timeline.rows.every((r) => r.month <= 10));
      const r = act(Dopa, s, { type: 'next' });
      if (stop === 'miss') {
        assert.equal(v.actions[0].label, '年末へ');
        assert.equal(r.state.phase, 'yearEnd');
        assert.equal(r.events[0].type, 'yearEnded');
      } else {
        assert.equal(v.actions[0].label, '準々決勝へ');
        assert.equal(r.state.phase, 'stage');
        assert.equal(r.events[0].type, 'stageOpened');
        assert.equal(plain(r.events[0]).stage.round, 'qf');
      }
    }
  }
  assert.ok(miss >= 3 && qualified >= 3, 'miss ' + miss + ' qualified ' + qualified);
});

test('月の出来事の表（Q-09）：方針5つと王者の仕事・大会のない月、どれも5段で確率の合計100。劇場で叩き上げは企画書5節の表の段と確率のまま（伸びの幅は T-416 で1.6倍）', () => {
  for (const key of ['theater', 'writing', 'tv', 'underground', 'drink', 'champion', 'offseason']) {
    const t = config.activities[key];
    assert.equal(t.length, 5, key);
    assert.equal(t.reduce((n, x) => n + x.prob, 0), 100, key);
    assert.equal(t.filter((x) => x.jackpot).length, 1, key + ' の大当たりは1段');
    assert.ok(t[t.length - 1].jackpot && t[t.length - 1].trait, key + ' のいちばん上が大当たり（持ち味の抽選つき）');
  }
  const th = config.activities.theater;
  assert.deepEqual(th.map((x) => [x.label, x.prob]), [['出番なし', 10], ['いつもの出番', 45], ['手応えあり', 28], ['劇場の顔に', 12], ['伝説の一日', 5]]);
  assert.equal(th[0].grow, undefined);
  // 能力の伸びの幅は T-416 のバランスの調整で企画書5節の表（[3, 5]・[4, 6]・[5, 8]・[10, 14]）の1.6倍（四捨五入）にした。PO が企画書に写す
  assert.deepEqual(th.slice(1).map((x) => [x.grow[0].count, x.grow[0].range]), [[1, [5, 8]], [2, [6, 10]], [3, [8, 13]], [3, [16, 22]]]);
  assert.deepEqual(th[3].bond, { who: 'theater', range: [5, 5] });
  // 方針の「よく伸びる」「ゲージ」「損」に沿う
  const sumRange = (t, f) => t.reduce((n, x) => n + x.prob * (x[f] ? (x[f][0] + x[f][1]) / 2 : 0), 0) / 100;
  assert.ok(sumRange(config.activities.writing, 'popularity') < 0, 'ネタ作り：人気が下がる');
  assert.ok(sumRange(config.activities.writing, 'chaos') < 0, 'ネタ作り：破天荒 −');
  assert.ok(sumRange(config.activities.tv, 'popularity') > 2, 'テレビ：人気が伸びる');
  assert.ok(sumRange(config.activities.tv, 'chaos') < 0, 'テレビ：破天荒 −');
  // 飲み歩くの破天荒は相手の向きで変わる（D-020 (3)）：型破り＋、品格−、ふつう0。地下 ++ は型破りと飲むより大きい
  const drinkBy = (st) => config.activities.drink.map((x) => Object.assign({}, x, { chaos: x.chaos[st] }));
  assert.ok(sumRange(config.activities.underground, 'chaos') > sumRange(drinkBy('wild'), 'chaos'), '地下 ++ ＞ 飲み（型破り）+');
  assert.ok(sumRange(drinkBy('wild'), 'chaos') > 0, '型破りと飲む：破天荒 +');
  assert.ok(sumRange(drinkBy('dignity'), 'chaos') < 0, '品格と飲む：破天荒 −');
  assert.equal(sumRange(drinkBy('neutral'), 'chaos'), 0, 'ふつうと飲む：破天荒 ±0');
  assert.ok(config.activities.drink.every((x) => (x.grow || []).every((g) => g.pool === 'liked' || g.pool === 'neta')), '飲み：伸びるのは審査員の好きな能力（とネタの能力の小さな伸び）');
  assert.ok(sumRange(config.activities.theater, 'popularity') === 0, '劇場：人気がほぼ伸びない');
  assert.ok(config.activities.drink.every((x) => !x.grow || x.grow.every((g) => g.pool !== 'neta' || g.range[1] <= 2)), '飲み：ネタの能力はほぼ伸びない');
  assert.ok(config.activities.writing.every((x) => !x.bond), 'ネタ作り：縁が伸びない');
  assert.equal(config.policyEffects.writing.qualStep, 1);
  assert.ok(config.policyEffects.underground.incidentMult > 1 && config.policyEffects.drink.incidentMult > 1);
});

test('方針ごとに伸びる能力が違う：ネタ作りはボケ・構成・演技、劇場はツッコミ・対応・構成（200年の平均）', () => {
  const grow = (key) => {
    const sum = {};
    for (const k of config.abilityKeys) sum[k] = 0;
    for (let seed = 1; seed <= 200; seed += 1) {
      const s = startYear(Dopa, { seed });
      const r = playYear(Dopa, s, { key });
      for (const k of config.abilityKeys) sum[k] += r.state.abilities[k] - s.abilities[k];
    }
    return sum;
  };
  const th = grow('theater');
  const wr = grow('writing');
  assert.ok(th.tsukkomi > th.boke && th.adlib > th.acting);
  assert.ok(wr.boke > wr.adlib && wr.acting > wr.tsukkomi);
  const tv = grow('tv');
  assert.ok(tv.adlib > tv.boke * 2, 'テレビ：対応がよく伸び、ネタの能力は伸びにくい');
});

test('大当たり（伝説の一日など）は止めずに印を付ける', () => {
  let found = 0;
  for (let seed = 1; seed <= 300 && found < 3; seed += 1) {
    const r = playYear(Dopa, startYear(Dopa, { seed }), { key: 'theater' });
    for (const row of plain(r.state.timeline)) {
      if (row.jackpot) {
        found += 1;
        assert.equal(row.kind, 'activity');
        assert.equal(row.stop, false);
        assert.equal(row.name, '伝説の一日');
      }
    }
  }
  assert.ok(found >= 3);
});

// ---------------------------------------------------------------------------
// 乱数の流れ 'year'（docs/api.md 3節）
// ---------------------------------------------------------------------------

test('同じ state と同じ操作なら同じ結果。年表は流れ year を引き、ガチャ・審査員の流れを変えない', () => {
  const s = startYear(Dopa, { seed: 21 });
  const a = playYear(Dopa, s, { key: 'underground' });
  const b = playYear(Dopa, s, { key: 'underground' });
  assert.deepEqual(plain(a.state), plain(b.state));
  assert.deepEqual(plain(a.events), plain(b.events));
  assert.equal(plain(a.state).rng.gacha, plain(s).rng.gacha);
  assert.deepEqual(plain(a.state).judges.map((j) => [j.likeStyle, j.dislikeStyle, j.likeAbility]), plain(s).judges.map((j) => [j.likeStyle, j.dislikeStyle, j.likeAbility]));
  // 年表の流れの種は Dopa.rng.stream(seed, 'year', 年)
  const r = act(Dopa, s, { type: 'policy', key: 'theater' });
  const fresh = Dopa.rng.create(Dopa.rng.stream(s.seed, 'year', 1));
  const first = fresh.next();
  // 1月は分かれ道の抽選（chance）から引く：出なければ月の出来事
  const row = rowsOf(r.events)[0];
  assert.equal(row.kind === 'fork', first < config.forks.monthlyChance);
  // apply は渡した state を書き換えない
  const before = JSON.stringify(s);
  act(Dopa, s, { type: 'policy', key: 'tv' });
  assert.equal(JSON.stringify(s), before);
});

test('年の流れは年ごとに別の種：2年目の年表は1年目の引いた回数によらない（1年目の方針を変えても、2年目の1月の分かれ道の抽選は同じ数から）', () => {
  const s = startYear(Dopa, { seed: 22 });
  const y1a = act(Dopa, playYear(Dopa, s, { key: 'theater' }).state, { type: 'continue' }).state;
  const y1b = act(Dopa, playYear(Dopa, s, { key: 'tv' }).state, { type: 'continue' }).state;
  // 2年目の policy の直後の流れの位置は、どちらも stream(seed, 'year', 2) から始まる
  const ra = act(Dopa, y1a, { type: 'policy', key: 'writing' });
  const rb = act(Dopa, y1b, { type: 'policy', key: 'writing' });
  assert.equal(rowsOf(ra.events)[0].kind === 'fork', rowsOf(rb.events)[0].kind === 'fork');
});

// ---------------------------------------------------------------------------
// 分かれ道（企画書5節）
// ---------------------------------------------------------------------------

test('分かれ道の種類：企画書5節の5つ（文と選択肢の増減のまま）を含む8つ。2〜3択で、最後の選択肢がいちばん安全', () => {
  const byKey = Object.fromEntries(config.forks.list.map((f) => [f.key, f]));
  const textOf = (f) => f.text.map((p) => (typeof p === 'string' ? p : '◯')).join('');
  assert.equal(textOf(byKey.live_edge), '生放送で、ぎりぎりの発言を振られた');
  assert.deepEqual(byKey.live_edge.options.map((o) => o.label), ['攻める', 'かわす']);
  assert.deepEqual(byKey.live_edge.options[0].effects, [{ type: 'popularity', value: 8 }, { type: 'chaos', value: 12 }]);
  assert.deepEqual(byKey.live_edge.options[1].effects, [{ type: 'ability', key: 'adlib', value: 3 }]);
  assert.equal(textOf(byKey.all_night), '審査員の◯に、朝まで飲みに誘われた');
  assert.deepEqual(byKey.all_night.options.map((o) => o.effects), [[{ type: 'bond', value: 15 }, { type: 'chaos', value: 6 }], [{ type: 'ability', key: 'structure', value: 3 }]]);
  assert.equal(textOf(byKey.reply_post), '深夜に、言い返したい書き込みを見つけた');
  assert.deepEqual(byKey.reply_post.options.map((o) => o.effects), [[{ type: 'popularity', value: 4 }, { type: 'chaos', value: 15 }], []]);
  assert.equal(textOf(byKey.cm_offer), '企業のCMの話が来た。ただしネタの毒を抜く条件');
  assert.deepEqual(byKey.cm_offer.options.map((o) => o.effects), [[{ type: 'popularity', value: 10 }, { type: 'chaos', value: -15 }, { type: 'ability', key: 'boke', value: -3 }], [{ type: 'chaos', value: 3 }]]);
  assert.equal(textOf(byKey.change_dir), '相方が「ネタの方向を変えたい」と言い出した');
  assert.deepEqual(byKey.change_dir.options.map((o) => o.effects), [[{ type: 'style' }], [{ type: 'ability', key: 'structure', value: 4 }]]);
  assert.ok(config.forks.list.length >= 5);
  for (const f of config.forks.list) {
    assert.ok(f.options.length >= 2 && f.options.length <= 3, f.key);
    const chaosOf = (o) => o.effects.filter((e) => e.type === 'chaos').reduce((n, e) => n + e.value, 0);
    const last = f.options[f.options.length - 1];
    for (const o of f.options) assert.ok(chaosOf(last) <= chaosOf(o) || f.key === 'cm_offer', f.key + '：最後の選択肢の破天荒の増え方がいちばん小さい');
    assert.ok(f.weight > 0);
  }
  assert.ok(config.forks.list.some((f) => f.options.length === 3 && f.judge), '審査員が出る3択がある');
});

test('分かれ道が出たら止まる：view.fork（文の部品と審査員、2〜3択と増減の目安）、checkpoint、choose で増減が付いて続きが流れる', () => {
  let seen = 0;
  for (let seed = 1; seed <= 300 && seen < 12; seed += 1) {
    const s = startYear(Dopa, { seed });
    const r = act(Dopa, s, { type: 'policy', key: 'drink', judge: 'tomoshibi' });
    if (r.state.phase !== 'fork') continue;
    seen += 1;
    const v = plain(E.view(r.state));
    assert.equal(v.checkpoint, true);
    assert.ok(v.fork.options.length >= 2);
    assert.deepEqual(v.actions.map((a) => a.type), v.fork.options.map(() => 'choose'));
    assert.deepEqual(v.actions.map((a) => a.label), v.fork.options.map((o) => o.label));
    assert.equal(v.actions[v.actions.length - 1].primary, true);
    assert.equal(v.month, v.fork.month);
    const f = config.forks.list.find((x) => x.key === v.fork.key);
    if (f.judge) {
      const part = v.fork.text.find((p) => p.judge);
      assert.ok(part, '審査員は部品で渡す');
      assert.equal(part.text, R.judgeDisplay(part.judge));
      assert.equal(v.fork.judge, part.judge);
      if (f.judge === 'chosenOrRandom') assert.equal(part.judge, 'tomoshibi', '飲み歩くの年は選んだ審査員');
    } else assert.ok(v.fork.text.every((p) => !p.judge));
    for (const o of v.fork.options) assert.ok(typeof o.note === 'string' && o.note.length > 0);
    // いちばん上の選択肢を選ぶ
    const pick = 0;
    const c = act(Dopa, r.state, { type: 'choose', index: pick });
    const chosen = c.events.find((e) => e.type === 'forkChosen');
    assert.equal(chosen.label, v.fork.options[pick].label);
    const choiceRow = rowsOf(c.events).find((x) => x.kind === 'choice');
    assert.equal(choiceRow.name, v.fork.options[pick].label);
    assert.equal(choiceRow.month, v.fork.month);
    if (c.state.phase !== 'fork') assert.equal(plain(c.state).fork, null);
    else assert.ok(plain(c.state).fork.month > v.fork.month, '次の分かれ道は先の月');
    // 知らない選択肢は rejected
    assert.equal(E.apply(r.state, { type: 'choose', index: 9 }).events[0].type, 'rejected');
    assert.equal(E.apply(r.state, { type: 'choose' }).events[0].type, 'rejected');
  }
  assert.ok(seen >= 12);
});

test('分かれ道の増減の目安と、実際に付く増減が同じ（上限・下限で切られないとき）', () => {
  let n = 0;
  for (let seed = 1; seed <= 400 && n < 20; seed += 1) {
    let s = startYear(Dopa, { seed });
    s = edit(s, (x) => { x.chaos = 50; x.popularity = 50; for (const k of config.abilityKeys) x.abilities[k] = 50; for (const j of x.judges) j.bond = 50; });
    const r = act(Dopa, s, { type: 'policy', key: 'theater' });
    if (r.state.phase !== 'fork') continue;
    const v = plain(E.view(r.state));
    v.fork.options.forEach((o, i) => {
      const before = plain(r.state);
      const c = act(Dopa, r.state, { type: 'choose', index: i });
      const row = rowsOf(c.events).find((x) => x.kind === 'choice');
      for (const e of o.effects) {
        const d = row.deltas.find((x) => x.key === e.key && (x.judge || null) === (e.judge || null));
        let expect = e.delta;
        if (e.key === 'chaos' && before.combo.members.some((m) => m.traits.includes('night_post'))) expect += config.traitEffects.night_post.monthlyChaos;
        assert.ok(d, o.label + ' の ' + e.label);
        assert.equal(d.delta, expect, o.label + ' の ' + e.label);
      }
      n += 1;
    });
  }
  assert.ok(n >= 20);
});

test('分かれ道は年に0〜2回、平均はおよそ年1回（測った値は報告。I11 の合否は T-416）', () => {
  let years = 0;
  let forks = 0;
  const per = [0, 0, 0];
  for (let seed = 1; seed <= 600; seed += 1) {
    const r = playYear(Dopa, startYear(Dopa, { seed }), { key: ['theater', 'writing', 'tv', 'underground'][seed % 4] });
    const n = r.events.filter((e) => e.type === 'forkOpened').length;
    assert.ok(n <= config.forks.maxPerYear);
    per[n] += 1;
    years += 1;
    forks += n;
  }
  const mean = forks / years;
  assert.ok(mean > 0.5 && mean < 1.5, '平均 ' + mean);
  assert.ok(per[0] > 0 && per[1] > 0 && per[2] > 0, '0回・1回・2回の年がどれもある');
});

test('芸風が変わる抽選（Q-10）：解放した芸風のうち今と違うもの。ダブルボケなら2人ともボケ、ダブルボケから変わったら2人目がツッコミ。能力はそのまま', () => {
  const all = config.styles.map((s) => s.key);
  const base = startYear(Dopa, { seed: 7, unlocked: all });
  const seenTo = new Set();
  for (let seed = 1; seed <= 400; seed += 1) {
    const s = edit(base, (x) => {
      x.phase = 'fork';
      x.policy = { key: 'writing', judge: null };
      x.cursor = { month: 3, step: 'incident', kind: 'activity' };
      x.contest = { status: 'pending', round: 0, reach: null };
      x.fork = { key: 'change_dir', judge: null, month: 3 };
      x.rng.year = seed;
      x.combo.style = seed % 2 ? 'double' : 'konto';
      x.combo.members[0].role = 'boke';
      x.combo.members[1].role = seed % 2 ? 'boke' : 'tsukkomi';
    });
    const c = act(Dopa, s, { type: 'choose', index: 0 });
    const ev = c.events.find((e) => e.type === 'styleChanged');
    assert.ok(ev);
    assert.notEqual(ev.to, s.combo.style);
    assert.ok(all.includes(ev.to));
    seenTo.add(ev.to);
    const st = plain(c.state);
    assert.equal(st.combo.style, ev.to);
    if (ev.to === 'double') assert.deepEqual(st.combo.members.map((m) => m.role), ['boke', 'boke']);
    else assert.deepEqual(st.combo.members.map((m) => m.role), ['boke', 'tsukkomi']);
    const row = rowsOf(c.events).find((x) => x.kind === 'choice');
    assert.ok(row.deltas.every((d) => !config.abilityKeys.includes(d.key)), '能力はそのまま');
    assert.equal(row.style.to, ev.to);
  }
  assert.equal(seenTo.size, all.length);
  // 解放した芸風が1つ（今のもの）しかなければ、この分かれ道は出ない（needsStyles）
  assert.equal(config.forks.list.find((f) => f.key === 'change_dir').needsStyles, true);
});

test('分かれ道で持ち味が付く・外れる（Q-08 (4)）：一番手の出番で「一番手でも平気」、夜中の投稿をやめるで「深夜の投稿癖」が外れる', () => {
  const base = startYear(Dopa, { seed: 9 });
  const at = (forkKey, fn) =>
    edit(base, (x) => {
      x.phase = 'fork';
      x.policy = { key: 'theater', judge: null };
      x.cursor = { month: 2, step: 'incident', kind: 'activity' };
      x.contest = { status: 'pending', round: 0, reach: null };
      x.fork = { key: forkKey, judge: null, month: 2 };
      x.rng.year = 77;
      x.chaos = 10;
      fn(x);
    });
  const s1 = at('first_slot', (x) => { x.combo.members[0].traits = []; x.combo.members[1].traits = []; });
  const c1 = act(Dopa, s1, { type: 'choose', index: 0 });
  assert.ok(plain(c1.state).combo.members.some((m) => m.traits.includes('leadoff')));
  assert.ok(c1.events.some((e) => e.type === 'traitGained' && e.key === 'leadoff'));
  const s2 = at('stop_posting', (x) => { x.combo.members[0].traits = ['night_post']; x.combo.members[1].traits = []; });
  const c2 = act(Dopa, s2, { type: 'choose', index: 1 });
  assert.ok(plain(c2.state).combo.members.every((m) => !m.traits.includes('night_post')));
  assert.ok(c2.events.some((e) => e.type === 'traitLost' && e.key === 'night_post'));
  // 1人2個まで：いっぱいなら古いものと入れ替え
  const s3 = at('first_slot', (x) => { x.combo.members[0].traits = ['flash', 'niche']; x.combo.members[1].traits = ['goodwill', 'divisive']; });
  const st3 = plain(act(Dopa, s3, { type: 'choose', index: 0 }).state);
  const holder = st3.combo.members.find((m) => m.traits.includes('leadoff'));
  assert.equal(holder.traits.length, 2);
  assert.equal(holder.traits[1], 'leadoff');
  assert.ok(st3.combo.members.every((m) => m.traits.length <= 2));
});

// ---------------------------------------------------------------------------
// 破天荒と事件（企画書6節）
// ---------------------------------------------------------------------------

test('事件の確率の見せ方（D-006 (1)）：1%未満は小数2桁、1%以上は小数1桁（末尾の0なし）', () => {
  assert.equal(R.percentText(0.0025), '0.25%');
  assert.equal(R.percentText(0.00125), '0.13%');
  assert.equal(R.percentText(0.005), '0.5%');
  assert.equal(R.percentText(0), '0%');
  assert.equal(R.percentText(0.01), '1%');
  assert.equal(R.percentText(0.0525), '5.3%');
  assert.equal(R.percentText(0.105), '10.5%');
  assert.equal(R.percentText(0.15), '15%');
  assert.deepEqual(config.percent, { scale: 100, smallBelow: 1, smallDigits: 2, digits: 1, guardDigits: 6 });
  // 接待の「ちょうどいい」帯は 0.25%
  const s = startYear(Dopa, { seed: 32, mode: 'easy' });
  assert.equal(plain(E.view(edit(s, (x) => { x.chaos = 40; }))).gauges.chaos.incidentText, '0.25%');
});

test('事件の確率の持ち味と方針の効き：綱渡り上手は半分、火種持ちは破天荒が低くてもわずか、地下ライブ・飲み歩くは上がる', () => {
  const base = R.incidentRate(65, 'normal');
  assert.equal(base, 0.02);
  assert.equal(R.incidentRate(65, 'normal', { traits: ['tightrope'] }), base * 0.5);
  assert.equal(R.incidentRate(0, 'normal'), 0);
  assert.equal(R.incidentRate(0, 'normal', { traits: ['tinder'] }), config.traitEffects.tinder.incidentFloor);
  assert.ok(R.incidentRate(0, 'normal', { traits: ['tinder'] }) > 0 && R.incidentRate(0, 'normal', { traits: ['tinder'] }) < 0.01);
  assert.equal(R.incidentRate(65, 'normal', { policy: 'underground' }), base * config.policyEffects.underground.incidentMult);
  assert.equal(R.incidentRate(65, 'normal', { policy: 'drink' }), base * config.policyEffects.drink.incidentMult);
  assert.equal(R.incidentRate(65, 'normal', { policy: 'theater' }), base);
  assert.equal(R.incidentRate(65, 'easy', { traits: ['tightrope'] }), base * 0.25);
  // view の％にも効く（年表の途中は今年の方針も）
  const s = startYear(Dopa, { seed: 32 });
  const withT = edit(s, (x) => { x.chaos = 65; x.combo.members[0].traits = ['tightrope']; });
  assert.equal(plain(E.view(withT)).gauges.chaos.incidentText, '1%');
  const inYear = edit(s, (x) => { x.chaos = 65; x.policy = { key: 'underground', judge: null }; x.phase = 'timeline'; x.stop = { reason: 'miss' }; x.cursor = { month: 8, step: 'main', kind: 'qualifier' }; });
  assert.equal(plain(E.view(inYear)).gauges.chaos.incidentText, '3%');
});

test('事件の重さ：引退は破天荒80以上のときだけ。破天荒が高いほど重い事件が出やすい', () => {
  for (let c = 0; c < 80; c += 1) assert.equal(R.severityWeights(c).retire, 0, String(c));
  assert.ok(R.severityWeights(80).retire > 0);
  assert.ok(R.severityWeights(100).retire > R.severityWeights(80).retire);
  const heavy = (c) => { const w = R.severityWeights(c); return (w.flame + w.retire) / (w.small + w.flame + w.retire); };
  assert.ok(heavy(10) <= heavy(45) && heavy(45) < heavy(65) && heavy(65) < heavy(85) && heavy(85) < heavy(100));
  assert.deepEqual(config.incidents.severities.map((x) => x.label), ['小さなボヤ', '炎上・活動自粛', '引退']);
});

// 事件を起こしやすい局面（破天荒を高くし、地下ライブで尖る）で、事件が出るまで年表を回す
function findIncident(key, chaos, maxSeed) {
  for (let seed = 1; seed <= (maxSeed || 3000); seed += 1) {
    const s = edit(startYear(Dopa, { seed }), (x) => { x.chaos = chaos; x.combo.members[0].traits = []; x.combo.members[1].traits = []; });
    let r = act(Dopa, s, { type: 'policy', key: 'underground' });
    let guard = 0;
    while (r.state.phase === 'fork' && guard < 5) {
      r = act(Dopa, r.state, { type: 'choose', index: E.actions(r.state).length - 1 });
      guard += 1;
    }
    if (r.state.phase === 'incident' && r.state.incident.key === key) return r;
  }
  return null;
}

test('事件で止まる：小さなボヤ（人気 −5、破天荒 −10、遊びは続く）', () => {
  const r = findIncident('small', 50);
  assert.ok(r);
  const v = plain(E.view(r.state));
  assert.equal(v.incident.label, '小さなボヤ');
  assert.equal(v.incident.retire, false);
  assert.equal(v.incident.rest, null);
  const keys = v.incident.deltas.map((d) => d.key);
  assert.ok(keys.includes('chaos'));
  assert.deepEqual(v.actions.map((a) => [a.type, a.label]), [['next', '続ける']]);
  assert.ok(/%$/.test(v.incident.rateText));
  const n = act(Dopa, r.state, { type: 'next' });
  assert.notEqual(n.state.phase, 'incident');
});

test('炎上・活動自粛：3か月休む（休みの行）、破天荒 −30、縁が全員 −10、赤の持ち味を1つ。7〜12月にかかればその年は出られない（Q-05）', () => {
  let barred = 0;
  let open = 0;
  for (let seed = 1; seed <= 6000 && (barred < 2 || open < 2); seed += 1) {
    const s = edit(startYear(Dopa, { seed }), (x) => {
      x.chaos = 70;
      x.combo.members[0].traits = [];
      x.combo.members[1].traits = [];
      for (const j of x.judges) j.bond = 50;
    });
    let r = act(Dopa, s, { type: 'policy', key: 'underground' });
    while (r.state.phase === 'fork') r = act(Dopa, r.state, { type: 'choose', index: E.actions(r.state).length - 1 });
    if (r.state.phase !== 'incident' || r.state.incident.key !== 'flame') continue;
    const st = plain(r.state);
    const v = plain(E.view(r.state));
    const m = v.incident.month;
    assert.deepEqual(v.incident.rest.months, [1, 2, 3].map((k) => ((m - 1 + k) % 12) + 1));
    assert.ok(st.judges.every((j) => j.bond <= 40));
    const d = Object.fromEntries(v.incident.deltas.map((x) => [x.key, x.delta]));
    assert.equal(d.bondAll, -10);
    assert.ok(d.chaos <= -20, '破天荒 −30（その月の伸びと合わせて）');
    assert.equal(st.combo.members.flatMap((x) => x.traits).filter((t) => ['tinder', 'night_post', 'divisive'].includes(t)).length, 1);
    const hits = v.incident.rest.months.some((x, k) => m + k + 1 <= 12 && x >= 7);
    assert.equal(v.incident.contest.barred, hits && m <= 10);
    let after = act(Dopa, r.state, { type: 'next' });
    after = playUntil(Dopa, after.state, ['yearEnd', 'ending'], (x, acts) => acts[acts.length - 1]);
    const rows = plain(after.state.history[after.state.history.length - 1]);
    if (v.incident.contest.barred) {
      barred += 1;
      assert.ok(v.incident.contest.text.includes('出られない'));
      assert.equal(rows.reach, 'barred');
      const tl = plain(r.state.timeline);
      assert.ok(tl.some((x) => x.kind === 'entry' && x.name === '活動自粛で今年は出場できない'));
    } else open += 1;
  }
  assert.ok(barred >= 2 && open >= 2, 'barred ' + barred + ' open ' + open);
});

test('休みの月は活動しない（休みの行）。大会に出ない年は12月まで流れ、8月から先は「大会のない月」の表（Q-06）', () => {
  const base = startYear(Dopa, { seed: 14 });
  const s = edit(base, (x) => { x.rest = 2; x.chaos = 10; });
  const r = playYear(Dopa, s, { key: 'theater' });
  const rows = plain(r.state.timeline);
  assert.deepEqual(rows.slice(0, 2).map((x) => [x.month, x.kind, x.name]), [[1, 'rest', '活動自粛中'], [2, 'rest', '活動自粛中']]);
  // 出られない年（活動自粛）：1月から流すと、7月のエントリーの行はなく、8月から先は「大会のない月」で12月まで
  const barred = edit(startYear(Dopa, { seed: 16 }), (x) => {
    x.chaos = 0;
    x.combo.members[0].traits = [];
    x.combo.members[1].traits = [];
    x.policy = { key: 'theater', judge: null };
    x.rng.year = Dopa.rng.stream(x.seed, 'year', 1);
    x.contest = { status: 'barred', round: 0, reach: null };
    x.cursor = { month: 1, step: 'main', kind: null };
    // 1月のはじめから流すために、事件のあとの next の形を借りる
    x.phase = 'incident';
    x.incident = { key: 'small', label: '小さなボヤ', month: 1, rate: 0, restMonths: [], barred: false, retire: false };
  });
  const done = playUntil(Dopa, barred, ['yearEnd'], (x, acts) => acts[acts.length - 1]).state;
  const rws = plain(done.timeline);
  assert.ok(rws.every((x) => x.kind !== 'qualifier' && x.kind !== 'entry' && x.kind !== 'incident'));
  assert.equal(rws[rws.length - 1].month, 12);
  assert.ok(rws.filter((x) => x.month >= 8 && x.kind !== 'fork' && x.kind !== 'choice').every((x) => x.kind === 'offseason'));
  assert.ok(rws.some((x) => x.kind === 'offseason'));
  assert.equal(plain(done.yearEnd).reach, 'barred');
  const found = true;
  assert.ok(found);
});

test('引退の事件：破天荒80以上でだけ起き、その場で10年が終わる（年末を通らずエンディング（仮）→ 結果（仮）→ finish）', () => {
  const r = findIncident('retire', 96, 4000);
  assert.ok(r, '引退が見つかる');
  const v = plain(E.view(r.state));
  assert.equal(v.incident.retire, true);
  assert.deepEqual(v.actions.map((a) => a.label), ['その後の人生へ']);
  const e = act(Dopa, r.state, { type: 'next' });
  assert.equal(e.state.phase, 'ending');
  assert.equal(e.events.find((x) => x.type === 'ended').reason, 'retire');
  assert.equal(plain(E.view(e.state)).ending.reasonLabel, '事件で引退');
  assert.equal(plain(e.state).history.slice(-1)[0].reach, 'retired');
  const res = act(Dopa, e.state, { type: 'next' });
  assert.equal(res.state.phase, 'result');
  const fin = act(Dopa, res.state, { type: 'finish' });
  assert.deepEqual(plain(E.actions(fin.state)), []);
  // 破天荒が80未満なら、どれだけ回しても引退は出ない
  for (let seed = 1; seed <= 400; seed += 1) {
    const s = edit(startYear(Dopa, { seed }), (x) => { x.chaos = 60; x.combo.members[0].traits = []; x.combo.members[1].traits = []; });
    const y = playYear(Dopa, s, { key: 'theater' }, (st, acts) => acts[acts.length - 1]);
    if (y.state.end) assert.notEqual(plain(y.state).end.reason, 'retire', 'seed ' + seed);
  }
});

// ---------------------------------------------------------------------------
// 縁（企画書7節）
// ---------------------------------------------------------------------------

test('縁：テレビは共演した1人に +4〜8、飲み歩くは選んだ人、劇場は灯もぎり・亀の家長寿・鑿田匠のどれか。年末に全員 −3（D-014 (3)）。0〜100', () => {
  const bondsBy = (policy) => {
    const out = {};
    for (let seed = 1; seed <= 150; seed += 1) {
      const r = playYear(Dopa, startYear(Dopa, { seed }), policy);
      for (const row of plain(r.state.timeline)) for (const d of row.deltas) if (d.key === 'bond' && row.kind !== 'choice') (out[d.judge] = out[d.judge] || []).push([row.key, d.delta]);
    }
    return out;
  };
  const th = bondsBy({ key: 'theater' });
  assert.deepEqual(Object.keys(th).sort(), ['kamenoya', 'nomita', 'tomoshibi']);
  const tv = bondsBy({ key: 'tv' });
  assert.ok(Object.keys(tv).length >= 10, '共演は12人から');
  for (const list of Object.values(tv)) for (const [, d] of list) assert.ok(d >= 4 && d <= 12);
  const dr = bondsBy({ key: 'drink', judge: 'anizaki' });
  assert.deepEqual(Object.keys(dr), ['anizaki']);
  assert.ok(dr.anizaki.some(([, d]) => d >= 8));
  // 年末：全員 −yearlyDecay（3。0 で止まる）
  const s = edit(startYear(Dopa, { seed: 2 }), (x) => { x.judges.forEach((j, i) => { j.bond = i * 3; }); });
  const y = playYear(Dopa, s, { key: 'writing' });
  const before = plain(y.state.timeline).filter((r) => r.kind !== 'choice').flatMap((r) => r.deltas.filter((d) => d.key === 'bond'));
  assert.equal(before.length, 0, 'ネタ作りは縁が伸びない（分かれ道を除いて）' );
  const fromForks = {};
  for (const r of plain(y.state.timeline).filter((x) => x.kind === 'choice')) for (const d of r.deltas) if (d.key === 'bond') fromForks[d.judge] = (fromForks[d.judge] || 0) + d.delta;
  const ends = plain(y.state).judges.map((j) => j.bond);
  ends.forEach((b, i) => { if (!fromForks[config.judges[i].key]) assert.equal(b, Math.max(0, i * 3 - config.gauges.bond.yearlyDecay)); });
  const ye = plain(E.view(y.state)).yearEnd;
  assert.ok(ye.bonds.every((b) => b.delta === -config.gauges.bond.yearlyDecay || b.after === 0));
});

test('縁が30をまたいだら、その人の好みが明かされる（prefsRevealed のイベントと行の印、judgeBook）', () => {
  let ok = false;
  for (let seed = 1; seed <= 50 && !ok; seed += 1) {
    const s = edit(startYear(Dopa, { seed }), (x) => { x.combo.members[0].traits = []; x.combo.members[1].traits = []; x.judges.find((j) => j.key === 'gonda').bond = 25; });
    const r = playYear(Dopa, s, { key: 'drink', judge: 'gonda' });
    const ev = r.events.find((e) => e.type === 'prefsRevealed' && e.judge === 'gonda');
    if (!ev) continue;
    assert.equal(ev.judgeDisplay, '権田 鉄心（重鎮）');
    assert.ok(plain(r.state.timeline).some((row) => row.reveals.some((x) => x.judge === 'gonda')));
    const card = plain(E.judgeBook(r.state)).find((c) => c.key === 'gonda');
    assert.equal(card.prefsKnown, true);
    ok = true;
  }
  assert.ok(ok);
});

// ---------------------------------------------------------------------------
// 持ち味の年の効き（企画書4節）・見た目・接待
// ---------------------------------------------------------------------------

test('持ち味：深夜の投稿癖は毎月 破天荒 +2（休みの月も）', () => {
  const s = edit(startYear(Dopa, { seed: 15 }), (x) => { x.chaos = 40; x.rest = 1; x.combo.members[0].traits = ['night_post']; x.combo.members[1].traits = []; });
  const r = act(Dopa, s, { type: 'policy', key: 'theater' });
  const rows = rowsOf(r.events);
  const restRow = rows.find((x) => x.kind === 'rest');
  assert.deepEqual(restRow.deltas.map((d) => [d.key, d.delta]), [['chaos', 2]]);
  for (const row of rows.filter((x) => x.kind === 'activity')) assert.ok(row.deltas.some((d) => d.key === 'chaos' && d.delta === 2), row.name);
});

test('持ち味：言葉の鬼はボケの伸び、一閃ツッコミはツッコミの伸びが1.5倍。応援される人柄は縁が1.5倍。こわもて優しいはテレビの人気が2倍、顔が良すぎるは人気 +50%、華ありも伸びやすい', () => {
  const total = (fn, policy, pick) => {
    let n = 0;
    for (let seed = 1; seed <= 120; seed += 1) {
      const s = edit(startYear(Dopa, { seed }), (x) => { x.chaos = 40; x.popularity = 20; for (const k of config.abilityKeys) x.abilities[k] = 20; x.combo.members[0].traits = []; x.combo.members[1].traits = []; x.combo.look = 'plain'; fn(x); });
      const r = act(Dopa, s, Object.assign({ type: 'policy' }, policy));
      for (const row of rowsOf(r.events)) if (row.kind === 'activity') for (const d of row.deltas) if (pick(d)) n += d.delta;
    }
    return n;
  };
  const boke = (d) => d.key === 'boke';
  assert.ok(total((x) => { x.combo.members[0].traits = ['word_demon']; }, { key: 'writing' }, boke) > total(() => {}, { key: 'writing' }, boke) * 1.3);
  const tsu = (d) => d.key === 'tsukkomi';
  assert.ok(total((x) => { x.combo.members[1].traits = ['flash']; }, { key: 'theater' }, tsu) > total(() => {}, { key: 'theater' }, tsu) * 1.3);
  const bond = (d) => d.key === 'bond';
  assert.ok(total((x) => { x.combo.members[0].traits = ['beloved']; }, { key: 'drink', judge: 'gonda' }, bond) > total(() => {}, { key: 'drink', judge: 'gonda' }, bond) * 1.3);
  const pop = (d) => d.key === 'popularity';
  const tvBase = total(() => {}, { key: 'tv' }, pop);
  assert.ok(total((x) => { x.combo.members[0].traits = ['soft_tough']; }, { key: 'tv' }, pop) > tvBase * 1.7);
  assert.ok(total((x) => { x.combo.members[0].traits = ['too_pretty']; }, { key: 'tv' }, pop) > tvBase * 1.3);
  assert.ok(total((x) => { x.combo.look = 'flashy'; }, { key: 'tv' }, pop) > tvBase * 1.1);
  // こわもて優しいはテレビの仕事だけ（地下ライブの人気は変わらない）
  const ug = total(() => {}, { key: 'underground' }, pop);
  // （大当たりで得る持ち味の候補が変わると、その先の流れが少し変わるので、近いことだけを見る）
  assert.ok(Math.abs(total((x) => { x.combo.members[0].traits = ['soft_tough']; }, { key: 'underground' }, pop) - ug) <= ug * 0.05);
});

test('出来のリール：好感度の盾（優等生でも上の役が減らない）、影絵で分かる（予選の「すべった」なし）、通好み（予選の地力 +3）、強烈（予選の下の役が減る）、破天荒の帯の振れ幅、構成とボケ、接待、ネタ作りの +1段', () => {
  const ab = { boke: 50, tsukkomi: 50, structure: 50, acting: 50, adlib: 50, presence: 50 };
  const probs = (ctx) => Object.fromEntries(plain(R.performProbs(Object.assign({ abilities: ab, chaos: 45, mode: 'normal', traits: [], style: 'konto', look: 'plain', prelim: true }, ctx))).map((r) => [r.tier.key, r.prob]));
  const top = (p) => p.great + p.roar;
  const bottom = (p) => p.flop + p.meh;
  const base = probs({});
  assert.ok(Math.abs(Object.values(base).reduce((a, b) => a + b, 0) - 1) < 1e-9);
  assert.ok(top(probs({ chaos: 10 })) < top(base), '優等生は上の役が出にくい');
  assert.ok(Math.abs(top(probs({ chaos: 10, traits: ['goodwill'] })) - top(base)) < 1e-9, '好感度の盾で消える');
  assert.ok(top(probs({ chaos: 65 })) > top(base) && bottom(probs({ chaos: 65 })) > bottom(base), '危ない：上も下も');
  assert.ok(top(probs({ chaos: 90 })) > top(probs({ chaos: 65 })), '危険水域はさらに');
  assert.equal(probs({ traits: ['silhouette'] }).flop, 0);
  assert.ok(probs({ traits: ['silhouette'], prelim: false }).flop > 0, '影絵で分かるは予選だけ');
  assert.ok(bottom(probs({ look: 'striking' })) < bottom(base));
  assert.ok(probs({ abilities: Object.assign({}, ab, { structure: 90 }) }).flop < base.flop, '構成が高いと「すべった」が出にくい');
  assert.ok(top(probs({ abilities: Object.assign({}, ab, { boke: 90 }) })) > top(base), 'ボケが高いと上の役が出やすい');
  assert.ok(top(probs({ mode: 'easy' })) > top(base), '接待は上の役が出やすい');
  assert.ok(top(probs({ traits: ['own_style'], style: 'system' })) > top(base));
  assert.ok(Math.abs(top(probs({ traits: ['own_style'], style: 'konto' })) - top(base)) < 1e-9);
  const up = probs({ qualStep: 1 });
  assert.equal(up.flop, 0);
  assert.ok(Math.abs(up.roar - (base.great + base.roar)) < 1e-9, '+1段：大ウケが爆笑に上がる');
});

test('接待（企画書11節）：活動のリールの上の役が出やすく、事件の確率が半分', () => {
  const count = (mode) => {
    let top = 0;
    let all = 0;
    for (let seed = 1; seed <= 300; seed += 1) {
      const r = playYear(Dopa, startYear(Dopa, { seed, mode }), { key: 'theater' });
      for (const row of plain(r.state.timeline)) {
        if (row.kind !== 'activity') continue;
        all += 1;
        if (row.key === 'face' || row.key === 'legend') top += 1;
      }
    }
    return top / all;
  };
  assert.ok(count('easy') > count('normal') * 1.4);
  assert.equal(R.incidentRate(65, 'easy'), R.incidentRate(65, 'normal') / 2);
});

test('大当たりの持ち味の抽選は青か赤（金は出ない。Q-08 (1)）。炎上の赤は 火種持ち・深夜の投稿癖・賛否両論 から（Q-08 (3)）', () => {
  const gained = new Set();
  for (let seed = 1; seed <= 3000; seed += 1) {
    const s = edit(startYear(Dopa, { seed }), (x) => { x.combo.members[0].traits = []; x.combo.members[1].traits = []; x.chaos = 40; });
    const r = act(Dopa, s, { type: 'policy', key: 'theater' });
    for (const e of r.events) if (e.type === 'traitGained') gained.add(e.key);
  }
  const colorOf = Object.fromEntries(config.traits.map((t) => [t.key, t.color]));
  assert.ok(gained.size >= 5);
  for (const k of gained) assert.notEqual(colorOf[k], 'gold', k);
  assert.deepEqual(config.traitGain.colorWeights, { blue: 70, red: 30 });
  assert.deepEqual(config.incidents.severities[1].redTraits, ['tinder', 'night_post', 'divisive']);
});

// ---------------------------------------------------------------------------
// 王者の年（Q-07）・年末（仮）・次の年
// ---------------------------------------------------------------------------

test('売れっ子の年（D-020 (1)・(2)）：優勝した組も大会に出る。ネタ作りと地下は選べない（disabled・理由）。活動の月の一部がテレビの仕事。見込みは出る', () => {
  const s = edit(startYear(Dopa, { seed: 31 }), (x) => { x.champion = true; x.busy = true; x.winYear = 1; x.wins = 1; x.chaos = 20; x.combo.members[0].traits = []; x.combo.members[1].traits = []; });
  const v = plain(E.view(s));
  assert.ok(v.yearPlan.outlook && v.yearPlan.outlook.key);
  assert.equal(v.yearPlan.contestText, null);
  assert.deepEqual(v.yearPlan.busy, { text: config.text.busy });
  const off = v.yearPlan.policies.filter((p) => p.disabled).map((p) => p.key);
  assert.deepEqual(off.sort(), ['underground', 'writing']);
  for (const p of v.yearPlan.policies) assert.equal(p.disabledReason, p.disabled ? config.text.busyDisabled : null);
  assert.ok(!E.actions(s).some((a) => a.type === 'policy' && (a.key === 'writing' || a.key === 'underground')));
  const rej = E.apply(s, { type: 'policy', key: 'writing' });
  assert.equal(rej.events[0].type, 'rejected');
  let tv = 0;
  let act = 0;
  for (let seed = 31; seed <= 50; seed += 1) {
    const st = edit(startYear(Dopa, { seed }), (x) => { x.champion = true; x.busy = true; x.winYear = 1; x.wins = 1; });
    const r = playYear(Dopa, st, { key: 'theater' });
    const rows = plain(r.state.timeline);
    assert.ok(rows.some((x) => x.kind === 'entry' && x.name === config.text.entry) || rows.some((x) => x.kind === 'incident'), '大会にエントリーする');
    tv += rows.filter((x) => x.kind === 'champion').length;
    act += rows.filter((x) => x.kind === 'activity').length;
    assert.ok(rows.filter((x) => x.kind === 'champion').every((x) => x.kindLabel === 'テレビの仕事'));
  }
  assert.ok(tv > 0 && act > 0 && Math.abs(tv / (tv + act) - config.busy.tvChance) < 0.15, 'テレビの仕事の割合 ' + tv + '/' + (tv + act));
  // ふつうの年は置き換わらない
  const n = plain(E.view(startYear(Dopa, { seed: 31 })));
  assert.equal(n.yearPlan.busy, null);
  assert.ok(n.yearPlan.policies.every((p) => p.disabled === false && p.disabledReason === null));
});

test('飲み歩く（D-020 (3)）：伸びるのは飲んだ審査員の好きな能力（好みが明かされていなくても。札にも能力名を出す）。破天荒は型破り＋・品格−・ふつう0。所持金が減る。drinkJudges の形', () => {
  const byStance = {};
  for (const j of config.judges) (byStance[j.stance] = byStance[j.stance] || []).push(j.key);
  for (const stance of ['wild', 'dignity', 'neutral']) {
    let chaosSum = 0;
    for (let seed = 1; seed <= 12; seed += 1) {
      const judge = byStance[stance][seed % byStance[stance].length];
      const s = edit(startYear(Dopa, { seed }), (x) => { x.chaos = 50; x.combo.members[0].traits = []; x.combo.members[1].traits = []; });
      const like = s.judges.find((j) => j.key === judge).likeAbility;
      const r = playYear(Dopa, s, { key: 'drink', judge });
      for (const row of plain(r.state.timeline).filter((x) => x.kind === 'activity')) {
        for (const d of row.deltas) {
          if (d.key === 'chaos') chaosSum += d.delta;
          if (config.abilityKeys.includes(d.key) && d.delta > 0 && row.key !== 'big') assert.equal(d.key, like, '好きな能力だけが伸びる');
        }
        assert.ok(row.money < 0 || row.key === 'alone' || row.broke, '飲むと所持金が減る：' + row.key + ' ' + row.money);
      }
    }
    if (stance === 'wild') assert.ok(chaosSum > 0, '型破り ' + chaosSum);
    if (stance === 'dignity') assert.ok(chaosSum < 0, '品格 ' + chaosSum);
    if (stance === 'neutral') assert.equal(chaosSum, 0, 'ふつう');
  }
  const v = plain(E.view(startYear(Dopa, { seed: 3 })));
  assert.equal(v.yearPlan.drinkJudges.length, 12);
  for (const d of v.yearPlan.drinkJudges) {
    const j = config.judges.find((x) => x.key === d.key);
    assert.equal(d.name, j.name);
    assert.equal(d.title, j.title);
    assert.equal(d.desc, j.about);
    assert.equal(d.kind, { wild: 'wild', dignity: 'proper', neutral: 'normal' }[j.stance]);
    assert.equal(d.kindLabel, { wild: '型破り', dignity: '品格', neutral: 'ふつう' }[j.stance]);
    assert.deepEqual(d.effects.map((e) => e.label).filter((l, i) => i !== 1), ['破天荒', '縁']);
    assert.equal(d.effects[0].text, { wild: '上がる', proper: '下がる', normal: '変わらない' }[d.kind]);
    // 好みが明かされていなくても、実際の好きな能力の名前（D-021 の追加。「その先輩が教えてくれるもの」）
    const mine = startYear(Dopa, { seed: 3 }).judges.find((x) => x.key === d.key);
    assert.equal(d.effects[1].ability, mine.likeAbility);
    assert.equal(d.effects[1].label, config.abilities.find((a) => a.key === mine.likeAbility).label);
    assert.equal(d.effects[1].text, '伸びる');
    assert.ok(/^飲み代 1か月 約\d+万円$/.test(d.costText), d.costText);
  }
});

test('所持金（D-020 (5)）：はじめ10万円。行の money の合計＋賞金が年末の所持金。ネタ作りは収入なし。マイナスの月はバイト漬け（伸びが落ちる）', () => {
  const s0 = startYear(Dopa, { seed: 5 });
  assert.equal(s0.money, config.money.start);
  assert.equal(plain(E.view(s0)).money, 10);
  assert.equal(plain(E.view(s0)).moneyText, '10万円');
  for (const key of ['theater', 'writing', 'tv']) {
    const r = playYear(Dopa, s0, { key });
    const rows = plain(r.state.timeline);
    const sum = rows.reduce((n, x) => n + (x.money || 0), 0);
    if (r.state.phase !== 'yearEnd') continue;
    const ye = plain(E.view(r.state)).yearEnd;
    assert.equal(ye.money.start, 10);
    assert.equal(ye.money.total, 10 + sum + ye.money.prize);
    assert.equal(ye.money.totalText, ye.money.total + '万円');
    if (key === 'writing') assert.ok(rows.filter((x) => x.kind === 'activity' && !x.broke).every((x) => x.money === -config.money.living), 'ネタ作りは収入なし');
  }
  // バイト漬け
  const poor = edit(startYear(Dopa, { seed: 5 }), (x) => { x.money = -100; });
  const rp = playYear(Dopa, poor, { key: 'writing' });
  const act = plain(rp.state.timeline).filter((x) => x.kind === 'activity');
  assert.ok(act.length && act.every((x) => x.broke && x.text.some((p) => p.text === config.text.money.broke)));
  assert.ok(act.every((x) => x.money === config.money.broke.income - config.money.living));
});

test('年末 → continue で次の年。year・yearStart を作り直し、能力の delta は年のはじめから。1〜9年目は解散する（2回押し）も出せる。10年目の年末は next でその後の人生へ（T-415）', () => {
  let s = startYear(Dopa, { seed: 40 });
  for (let y = 1; y <= 10; y += 1) {
    const r = playYear(Dopa, s, { key: ['theater', 'writing', 'tv'][y % 3] });
    s = r.state;
    if (s.phase !== 'yearEnd') break;
    const v = plain(E.view(s));
    assert.equal(v.yearEnd.year, y);
    assert.equal(v.yearEnd.last, y === 10);
    assert.equal(plain(s.history).length, y);
    if (y < 10) {
      assert.deepEqual(v.actions.map((a) => [a.type, a.label, a.primary, !!a.confirm]), [['disband', '解散する', false, true], ['continue', '次の年へ', true, false]]);
      const c = act(Dopa, s, { type: 'continue' });
      s = c.state;
      assert.deepEqual(plain(c.events).map((e) => e.type), ['yearStarted']);
      assert.equal(s.year, y + 1);
      assert.equal(s.phase, 'year');
      assert.deepEqual(plain(s.yearStart.abilities), plain(s.abilities));
      assert.ok(plain(E.view(s)).abilities.every((a) => a.delta === 0));
      assert.equal(s.policy, null);
      assert.deepEqual(plain(s.timeline), []);
    } else {
      assert.deepEqual(v.actions.map((a) => [a.type, a.label]), [['next', 'その後の人生へ']]);
      const e = act(Dopa, s, { type: 'next' });
      assert.equal(e.state.phase, 'ending');
      assert.equal(plain(E.view(e.state)).ending.reasonLabel, '10年の満了');
    }
  }
});

test('でたらめな操作で2000プレイ：どれも10年以内に終わり、能力は0〜100、ゲージは範囲内、view に NaN・undefined がない。10年目の state は 200KB 以下', () => {
  let maxBytes = 0;
  for (let seed = 1; seed <= 2000; seed += 1) {
    const rnd = lcg(seed);
    let s = Dopa.engine.create({ seed, mode: seed % 3 ? 'normal' : 'easy', unlocked: seed % 5 ? undefined : ['venom', 'double', 'kaien'] });
    s = E.apply(s, { type: 'roll' }).state;
    s = E.apply(s, { type: 'commit' }).state;
    let steps = 0;
    for (;;) {
      const acts = E.actions(s);
      if (!acts.length) break;
      const r = E.apply(s, acts[rnd(acts.length)]);
      assert.notEqual(r.events[0] && r.events[0].type, 'rejected');
      s = r.state;
      steps += 1;
      assert.ok(steps < 600, 'seed ' + seed + ' が終わらない');
      assert.ok(s.year >= 1 && s.year <= 10);
      for (const k of config.abilityKeys) assert.ok(s.abilities[k] >= 0 && s.abilities[k] <= 100 && Number.isInteger(s.abilities[k]));
      assert.ok(s.chaos >= 0 && s.chaos <= 100 && s.popularity >= 0 && s.popularity <= 100);
      for (const j of s.judges) assert.ok(j.bond >= 0 && j.bond <= 100);
      for (const m of s.combo.members) assert.ok(m.traits.length <= 2 && new Set(m.traits).size === m.traits.length);
    }
    assert.equal(s.phase, 'result');
    assert.ok(s.history.length >= 1 && s.history.length <= 10);
    assert.ok(!/NaN|undefined/.test(JSON.stringify(E.view(s))));
    maxBytes = Math.max(maxBytes, JSON.stringify(s).length);
  }
  assert.ok(maxBytes < 200 * 1024, String(maxBytes));
});

test('view の phase ごとの中身：timeline・fork・incident・yearEnd・ending は、その phase のときだけ。month は年表の途中だけ', () => {
  const s = startYear(Dopa, { seed: 50 });
  const v0 = plain(E.view(s));
  for (const k of ['timeline', 'fork', 'incident', 'yearEnd', 'ending']) assert.equal(v0[k], null, k);
  assert.equal(v0.month, null);
  let st = act(Dopa, s, { type: 'policy', key: 'theater' }).state;
  for (let i = 0; i < 40 && st.phase !== 'yearEnd'; i += 1) {
    const v = plain(E.view(st));
    if (st.phase === 'stage') {
      // 準々決勝から先の舞台（T-413）：年表と月は出さず、stage を出す
      assert.equal(v.timeline, null);
      assert.equal(v.month, null);
      assert.ok(v.stage);
      st = act(Dopa, st, E.actions(st).slice(-1)[0]).state;
      continue;
    }
    assert.ok(v.timeline && v.timeline.rows.length > 0, st.phase);
    assert.equal(v.month, plain(st.cursor).month);
    assert.equal(v.fork !== null, st.phase === 'fork');
    assert.equal(v.incident !== null, st.phase === 'incident');
    assert.equal(v.checkpoint, st.phase === 'fork');
    assert.equal(v.timeline.policy.label, '劇場で叩き上げ');
    st = act(Dopa, st, E.actions(st).slice(-1)[0]).state;
  }
  const ve = plain(E.view(st));
  assert.equal(ve.timeline, null);
  assert.ok(ve.yearEnd);
  assert.equal(ve.month, null);
});

test('api.md との合い：1年の流れで出るイベントの type と、年表の行の名前が、api.md 6節・7.3節の表にある', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const { ROOT } = require('../helpers/engine.js');
  const api = fs.readFileSync(path.join(ROOT, 'docs', 'api.md'), 'utf8');
  const documented = new Set([...api.matchAll(/^\| `([a-zA-Z]+)`(?:・`([a-zA-Z]+)`)? \|/gm)].flatMap((m) => [m[1], m[2]]).filter(Boolean));
  const seen = new Set();
  for (let seed = 1; seed <= 300; seed += 1) {
    const rnd = lcg(seed);
    let s = startYear(Dopa, { seed });
    for (let i = 0; i < 400; i += 1) {
      const acts = E.actions(s);
      if (!acts.length) break;
      const r = E.apply(s, acts[rnd(acts.length)]);
      for (const e of r.events) seen.add(e.type);
      s = r.state;
    }
  }
  for (const t of seen) assert.ok(documented.has(t), 'api.md 6節にないイベント：' + t);
  for (const t of ['policyChosen', 'timelineRow', 'forkOpened', 'forkChosen', 'incident', 'timelineStopped', 'yearEnded', 'yearStarted', 'ended']) assert.ok(seen.has(t), t + ' が出ていない');
  const rowSec = api.split('行の名前（T-412 で決めた。')[1].split('\n\n')[1];
  const rowNames = new Set([...rowSec.matchAll(/`([a-zA-Z]+)`/g)].map((m) => m[1]));
  const row = plain(playYear(Dopa, startYear(Dopa, { seed: 3 }), { key: 'theater' }).state.timeline)[0];
  for (const k of Object.keys(row)) assert.ok(rowNames.has(k), 'api.md 7.3節にない行の名前：' + k);
});
