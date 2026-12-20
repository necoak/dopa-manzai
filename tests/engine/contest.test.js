'use strict';
// ライバルと大会（T-413。企画書7節「今年の審査員の発表」・8節・9節・4節の持ち味、docs/api.md 3〜7節）。

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { loadEngine, ROOT } = require('../helpers/engine.js');
const { plain, startYear, act, playUntil, lcg } = require('../helpers/play.js');

const Dopa = loadEngine();
const E = Dopa.engine;
const R = Dopa.rules;
const K = Dopa.contest;
const config = plain(Dopa.config);
const ABILITY_KEYS = config.abilityKeys;

const yearN = (r, year) => year - r.formed + 1;
const typed = (events, type) => plain(events).filter((e) => e.type === type);

// state を JSON で複製して書き換える
function edit(state, fn) {
  const s = plain(state);
  fn(s);
  return s;
}
// 能力をそろえた1年目（持ち味なし・見た目ふつう・破天荒ちょうどいい）
function strong(seed, value) {
  return edit(startYear(Dopa, { seed }), (s) => {
    for (const k of ABILITY_KEYS) s.abilities[k] = value;
    for (const m of s.combo.members) m.traits = [];
    s.combo.look = 'plain';
    s.chaos = 40;
  });
}
// 方針を出し、年末（か終わり）まで主ボタンで進める
function toYearEnd(state, policy) {
  const r = act(Dopa, state, Object.assign({ type: 'policy' }, policy || { key: 'theater' }));
  const rest = playUntil(Dopa, r.state, ['yearEnd', 'ending', 'result']);
  return { state: rest.state, events: plain(r.events.concat(rest.events)) };
}
// 10年を主ボタンで通す（方針は年ごとに回す）
function playTen(seed) {
  let s = startYear(Dopa, { seed });
  const years = [];
  for (let y = 1; y <= 10; y += 1) {
    let key = ['theater', 'writing', 'tv', 'underground'][(seed + y) % 4];
    if (s.busy && config.busy.disabled.includes(key)) key = 'tv'; // 売れっ子の年は選べない（D-020 (2)）
    const r = toYearEnd(s, { key });
    s = r.state;
    years.push({ state: s, events: r.events });
    if (s.phase !== 'yearEnd' || y === 10) break;
    s = act(Dopa, s, { type: 'continue' }).state;
  }
  return { state: s, years };
}

// ---------------------------------------------------------------------------
// ライバル40組（企画書9節）
// ---------------------------------------------------------------------------

test('はじめのライバル：約40組、結成1〜9年目、芸風・能力6・破天荒・人気・持ち味・結成年・伸びしろ。名前は自分とも互いにも重ならない', () => {
  for (let seed = 1; seed <= 60; seed += 1) {
    const s = plain(startYear(Dopa, { seed }));
    assert.equal(s.rivals.length, config.rivals.count);
    const names = new Set([s.combo.name]);
    const years = new Set();
    for (const r of s.rivals) {
      assert.ok(!names.has(r.name), '名前が重なる：' + r.name);
      names.add(r.name);
      assert.ok(config.names.upper.some((u) => r.name.startsWith(u)) && config.names.lower.some((l) => r.name.endsWith(l)), r.name);
      assert.ok(config.styles.some((x) => x.key === r.style));
      assert.ok(['S', 'A', 'B', 'C'].includes(r.growth));
      for (const k of ABILITY_KEYS) assert.ok(Number.isInteger(r.abilities[k]) && r.abilities[k] >= 0 && r.abilities[k] <= 100);
      assert.ok(r.chaos >= 0 && r.chaos <= 100 && r.popularity >= 0 && r.popularity <= 100);
      assert.ok(r.traits.length <= 2 && new Set(r.traits).size === r.traits.length);
      for (const t of r.traits) assert.ok(config.traits.some((x) => x.key === t));
      const n = yearN(r, 1);
      assert.ok(n >= 1 && n <= 9, '結成1〜9年目：' + n);
      years.add(n);
      for (const v of Object.values(r.bonds)) assert.ok(v > 0 && v <= 100);
    }
    assert.equal(years.size, 9, '1〜9年目がそろう');
  }
});

test('同期：自分と同じ年に結成した組が必ず1組（伸びしろ A 以上）。事件で引退しない（企画書9節）', () => {
  for (let seed = 1; seed <= 40; seed += 1) {
    const s = plain(startYear(Dopa, { seed }));
    const sync = s.rivals.filter((r) => r.sync);
    assert.equal(sync.length, 1);
    assert.equal(sync[0].formed, 1);
    assert.ok(['S', 'A'].includes(sync[0].growth));
  }
  // 10年を通して、同期は優勝で外れるか10年目まで残る（引退しない）
  for (let seed = 1; seed <= 30; seed += 1) {
    const { years } = playTen(seed);
    for (const y of years) {
      const ret = (y.state.season ? y.state.season.incidents : []).filter((i) => i.key === 'retire');
      for (const i of ret) assert.ok(!plain(startYear(Dopa, { seed })).rivals.some((r) => r.sync && r.id === i.id), '同期は引退しない');
    }
  }
});

test('毎年：伸びしろに応じて伸び、卒業（結成10年目の大会のあと）・優勝・引退の組が外れ、新しく結成して約40組に戻す（最低2組）', () => {
  const growthSum = { S: [], A: [], B: [], C: [] };
  for (let seed = 1; seed <= 40; seed += 1) {
    let s = startYear(Dopa, { seed });
    for (let y = 1; y < 10; y += 1) {
      const before = plain(s.rivals);
      const r = toYearEnd(s, { key: 'theater' });
      if (r.state.phase !== 'yearEnd') break;
      const after = plain(r.state.rivals);
      const season = plain(r.state.season);
      const ids = new Set(after.map((x) => x.id));
      for (const b of before) {
        const gone = !ids.has(b.id);
        const shouldGo = yearN(b, y) >= config.rivals.graduateAt || season.final.winner === b.id || season.incidents.some((i) => i.id === b.id && i.key === 'retire');
        assert.equal(gone, shouldGo, b.name + ' の外れ方（' + y + '年目）');
        if (!gone) {
          const a = after.find((x) => x.id === b.id);
          let sum = 0;
          for (const k of ABILITY_KEYS) {
            assert.ok(a.abilities[k] >= b.abilities[k], '能力は下がらない');
            sum += a.abilities[k] - b.abilities[k];
          }
          if (ABILITY_KEYS.every((k) => a.abilities[k] < 100)) growthSum[b.growth].push(sum);
        }
      }
      const fresh = after.filter((x) => !before.some((b) => b.id === x.id));
      assert.equal(fresh.length, season.formed);
      assert.ok(fresh.length >= config.rivals.minNew);
      for (const f of fresh) assert.equal(yearN(f, y + 1), 1, '新しい組は次の年が結成1年目');
      assert.equal(after.length, Math.max(config.rivals.count, after.length - fresh.length + config.rivals.minNew));
      assert.equal(new Set(after.map((x) => x.name)).size, after.length);
      assert.ok(!after.some((x) => x.name === r.state.combo.name));
      s = act(Dopa, r.state, { type: 'continue' }).state;
    }
  }
  const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  assert.ok(avg(growthSum.S) > avg(growthSum.A) && avg(growthSum.A) > avg(growthSum.B) && avg(growthSum.B) > avg(growthSum.C), '伸びしろ S ＞ A ＞ B ＞ C');
});

test('ライバルの縁（Q-04）：毎年、人気に比例した量を1〜2人に足し、年末に −yearlyDecay（3。D-014 (3)）。0〜100', () => {
  const s = plain(startYear(Dopa, { seed: 5 }));
  const r = edit(s, (x) => { x.rivals[0].popularity = 80; x.rivals[0].bonds = {}; x.rivals[1].popularity = 0; x.rivals[1].bonds = {}; });
  const y = toYearEnd(r, { key: 'theater' }).state;
  // 年のはじめ（policy）で足した直後の値は、年末の −yearlyDecay のあとの値＋yearlyDecay
  const a = plain(y.rivals).find((x) => x.id === r.rivals[0].id);
  if (a) {
    const vals = Object.values(a.bonds);
    assert.ok(vals.length >= 1 && vals.length <= 2);
    for (const v of vals) assert.equal(v, Math.round(80 * config.rivals.bonds.perPopularity) - config.gauges.bond.yearlyDecay);
  }
  const b = plain(y.rivals).find((x) => x.id === r.rivals[1].id);
  if (b) assert.deepEqual(b.bonds, {}, '人気0の組は min（1）を足して −yearlyDecay で0（消える）');
});

// ---------------------------------------------------------------------------
// 予選・準々決勝・準決勝・敗者復活戦（企画書8節・Q-01）
// ---------------------------------------------------------------------------

test('ライバルも同じボーダーで予選を戦う：準々決勝を通った組だけが準決勝へ（ボーダー58）。準決勝は30組（多ければ準々決勝の点の上位、足りなければ名前のない組）', () => {
  let passersSeen = 0;
  for (let seed = 1; seed <= 40; seed += 1) {
    const y = toYearEnd(startYear(Dopa, { seed }), { key: 'theater' });
    if (y.state.phase !== 'yearEnd') continue;
    const season = plain(y.state.season);
    for (const e of season.entries) {
      assert.ok(['r1', 'r2', 'r3', 'qf', 'passed'].includes(e.reach));
      if (e.reach === 'passed') assert.ok(e.qf >= config.stages.qf.border);
      if (e.reach === 'qf') assert.ok(e.qf < config.stages.qf.border);
      if (e.reach !== 'passed') assert.equal(e.sf, null);
    }
    // 事件で休む・引退した組は出ていない
    for (const i of season.incidents) if (i.key !== 'small') assert.ok(!season.entries.some((e) => e.id === i.id));
    const passers = season.entries.filter((e) => e.reach === 'passed');
    passersSeen += passers.length;
    const ranking = season.sf.ranking;
    assert.equal(ranking.length, config.stages.sf.size);
    const fillers = ranking.filter((x) => x.id.startsWith('f'));
    const me = ranking.some((x) => x.id === 'me') ? 1 : 0;
    assert.equal(fillers.length, Math.max(0, config.stages.sf.size - passers.length - me));
    for (let i = 1; i < ranking.length; i += 1) assert.ok(ranking[i - 1].score >= ranking[i].score, '準決勝は点の順');
    ranking.forEach((x, i) => assert.equal(x.rank, i + 1));
    // 決勝：上位9組＋敗者復活の1組
    assert.deepEqual(season.final.finalists.slice(0, 9), ranking.slice(0, 9).map((x) => x.id));
    assert.equal(season.final.finalists.length, 10);
    // 敗者復活戦：準決勝の10〜20位の11組、点＋投票の最上位
    const rv = season.revival.ranking;
    assert.equal(rv.length, 11);
    assert.deepEqual(rv.map((x) => x.sfRank).sort((a, b) => a - b), [10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20]);
    for (const x of rv) assert.equal(x.total, x.score + x.vote);
    assert.equal(season.revival.winner, rv[0].id);
    for (let i = 1; i < rv.length; i += 1) assert.ok(rv[i - 1].total >= rv[i].total);
    assert.equal(season.final.finalists[9], season.revival.winner);
  }
  assert.ok(passersSeen / 40 > 15, '準々決勝を通るライバルが多数：' + passersSeen / 40);
});

test('準々決勝の舞台：3回戦を通ったら stage（準々決勝・ボーダー58）。披露の前は見込みと checkpoint、披露で点・差・通過か。通れば今年の審査員の発表', () => {
  let s = strong(3, 80);
  s = act(Dopa, s, { type: 'policy', key: 'theater' }).state;
  s = playUntil(Dopa, s, ['timeline']).state;
  while (s.phase !== 'timeline') s = playUntil(Dopa, act(Dopa, s, E.actions(s).slice(-1)[0]).state, ['timeline']).state;
  assert.equal(plain(s.stop).reason, 'qualified');
  const open = act(Dopa, s, { type: 'next' });
  s = open.state;
  assert.equal(s.phase, 'stage');
  const v = plain(E.view(s));
  assert.equal(v.stage.round, 'qf');
  assert.equal(v.stage.roundLabel, '準々決勝');
  assert.equal(v.stage.border, 58);
  assert.equal(v.stage.month, 11);
  assert.equal(v.stage.performed, false);
  assert.ok(['high', 'even', 'hard'].includes(v.stage.outlook.key));
  assert.ok(v.stage.outlook.text.startsWith('準々決勝を通る見込み：'));
  assert.equal(v.checkpoint, true, '大会のラウンドの区切り');
  assert.deepEqual(v.actions.map((a) => [a.type, a.label, a.primary]), [['perform', 'ネタを披露する', true]]);
  assert.equal(v.month, null);
  const p = act(Dopa, s, { type: 'perform' });
  s = p.state;
  const res = typed(p.events, 'stagePerformed')[0].result;
  assert.equal(res.diff, res.score - 58);
  assert.equal(res.passed, true, '能力80なら通る');
  const ann = typed(p.events, 'panelAnnounced');
  assert.equal(ann.length, 1);
  assert.equal(ann[0].at, 'stage');
  assert.equal(ann[0].panel.judges.length, 7);
  const v2 = plain(E.view(s));
  assert.equal(v2.checkpoint, false);
  assert.ok(v2.stage.panel && v2.stage.panel.judges.length === 7);
  assert.equal(v2.judges.filter((j) => j.panel === 'in').length, 7);
  assert.deepEqual(v2.actions.map((a) => [a.type, a.label]), [['next', '準決勝へ']]);
  const sf = act(Dopa, s, { type: 'next' }).state;
  assert.equal(sf.phase, 'stage');
  const vs = plain(E.view(sf)).stage;
  assert.equal(vs.round, 'sf');
  assert.equal(vs.field.length, 30);
  assert.equal(vs.field.filter((f) => f.me).length, 1);
  assert.ok(vs.outlook.text.startsWith('決勝に残る見込み：'));
});

test('準決勝：自分の順位で、上位9組は決勝に進出（決勝の顔ぶれへ。T-414）、10〜20位は敗者復活戦の舞台、21位から下は敗退。到達が history に残る', () => {
  const seen = { final: 0, revival: 0, sf: 0, qf: 0, revivalWon: 0 };
  for (let seed = 1; seed <= 400 && (seen.final < 3 || seen.revival < 3 || seen.sf < 3 || seen.qf < 2); seed += 1) {
    const value = 50 + (seed % 7) * 6;
    let s = strong(seed, value);
    const r = toYearEnd(s, { key: 'theater' });
    if (r.state.phase !== 'yearEnd') continue;
    const performed = typed(r.events, 'stagePerformed');
    const reach = r.state.yearEnd.reach;
    const h = plain(r.state.history);
    assert.equal(h[h.length - 1].reach, reach);
    if (!performed.length) continue;
    const qf = performed[0].result;
    if (!qf.passed) {
      assert.equal(reach, 'qf');
      seen.qf += 1;
      assert.equal(typed(r.events, 'panelAnnounced')[0].at, 'yearEnd', '準々決勝で落ちた年の発表は年末（Q-21）');
      continue;
    }
    const sf = performed[1].result;
    assert.equal(sf.ranking.length, 30);
    assert.equal(sf.ranking.find((x) => x.me).rank, sf.rank);
    if (sf.rank <= 9) {
      assert.ok(config.finalReaches.includes(reach), reach);
      assert.equal(typed(r.events, 'lineupOpened').length, 1, '決勝の顔ぶれへ');
      assert.equal(sf.resultLabel, '決勝に進出');
      assert.equal(performed.length, 2);
      seen.final += 1;
    } else if (sf.rank <= 20) {
      assert.equal(performed.length, 3);
      const rv = performed[2].result;
      assert.equal(rv.ranking.length, 11);
      assert.equal(rv.total, rv.score + rv.vote);
      if (rv.passed) assert.ok(config.finalReaches.includes(reach), reach);
      else assert.equal(reach, 'revival');
      assert.equal(typed(r.events, 'lineupOpened').length, rv.passed ? 1 : 0);
      if (rv.passed) seen.revivalWon += 1;
      seen.revival += 1;
    } else {
      assert.equal(reach, 'sf');
      assert.equal(performed.length, 2);
      seen.sf += 1;
    }
    assert.equal(typed(r.events, 'panelAnnounced')[0].at, 'stage');
  }
  assert.ok(seen.final >= 3 && seen.revival >= 3 && seen.sf >= 3 && seen.qf >= 2, JSON.stringify(seen));
});

test('今年の審査員：12人から7人。毎年必ず決まり（準々決勝のあと。落ちた・出ない年は年末）、2年目からは前の年から1〜2人が入れ替わる。年のはじめは「発表前」', () => {
  for (let seed = 1; seed <= 25; seed += 1) {
    let prev = null;
    let s = startYear(Dopa, { seed });
    for (let y = 1; y <= 10; y += 1) {
      assert.ok(plain(E.view(s)).judges.every((j) => j.panel === 'before'), '年のはじめは発表前');
      const r = toYearEnd(s, { key: ['theater', 'tv', 'writing'][y % 3] });
      if (r.state.phase !== 'yearEnd') break;
      const ann = typed(r.events, 'panelAnnounced');
      assert.equal(ann.length, 1, '1年に1回');
      const panel = plain(r.state.panel);
      assert.equal(panel.length, 7);
      assert.equal(new Set(panel).size, 7);
      if (prev) {
        const left = prev.filter((k) => !panel.includes(k));
        assert.ok(left.length >= 1 && left.length <= 2, '入れ替わりは1〜2人：' + left.length);
        assert.deepEqual(ann[0].panel.joined.map((x) => x.key).sort(), panel.filter((k) => !prev.includes(k)).sort());
        assert.deepEqual(ann[0].panel.left.map((x) => x.key).sort(), left.sort());
        for (const j of ann[0].panel.judges) assert.equal(j.isNew, !prev.includes(j.key));
      }
      const ye = plain(E.view(r.state)).yearEnd;
      if (ann[0].at === 'yearEnd') assert.ok(ye.panel && ye.panel.judges.length === 7);
      else assert.equal(ye.panel, null);
      prev = panel;
      if (y === 10) break;
      s = act(Dopa, r.state, { type: 'continue' }).state;
    }
  }
});

test('乱数の流れ：ライバルと審査員の発表は、自分の方針や舞台の結果によらない（同じ種なら、1年目の方針を変えても年末のライバルと7人が同じ）', () => {
  for (let seed = 1; seed <= 20; seed += 1) {
    const s = startYear(Dopa, { seed });
    const a = toYearEnd(s, { key: 'theater' }).state;
    const b = toYearEnd(s, { key: 'underground' }).state;
    if (a.phase !== 'yearEnd' || b.phase !== 'yearEnd') continue;
    const strip = (st) => plain(st.rivals).map((r) => Object.assign({}, r, { finals: 0, lastFinal: null, revival: null, won: null, runnerUp: null }));
    assert.deepEqual(strip(a), strip(b), 'ライバルの育ち・新結成（決勝の記録は自分の順位で変わるので除く）');
    assert.deepEqual(plain(a.panel), plain(b.panel), '今年の審査員');
    assert.deepEqual(plain(a.season.incidents), plain(b.season.incidents));
  }
  // 同じ種・同じ操作なら同じ
  const x = playTen(7).state;
  const y = playTen(7).state;
  assert.deepEqual(plain(x), plain(y));
});

// ---------------------------------------------------------------------------
// 持ち味（企画書4節）：理屈抜き・敗者復活戦の投票・息切れ・予選だけの効き
// ---------------------------------------------------------------------------

test('理屈抜き：演技と圧が地力に1.5倍で効く（その能力の値を1.5倍にして重み付きの平均に足す）。予選の点にも入る', () => {
  const ab = { boke: 40, tsukkomi: 50, structure: 30, acting: 60, adlib: 50, presence: 70 };
  for (const style of ['shabekuri', 'konto', 'kaien']) {
    const w = R.weightsOf(style, []);
    const total = ABILITY_KEYS.reduce((n, k) => n + w[k], 0);
    const plainPower = R.power(ab, style, []);
    const raw = R.power(ab, style, ['raw_power']);
    assert.ok(Math.abs(raw - plainPower - (0.5 * (w.acting * ab.acting + w.presence * ab.presence)) / total) < 1e-9, style);
    assert.ok(R.prelimPower(ab, style, ['raw_power']) > R.prelimPower(ab, style, []));
  }
});

test('敗者復活戦の投票：予選の式の点＋人気×係数。応援される人柄は強く、通好みは不利', () => {
  const base = R.revivalVote(50, []);
  assert.equal(base, Math.round(50 * config.stages.revival.popularityCoef));
  assert.ok(R.revivalVote(50, ['beloved']) > base);
  assert.ok(R.revivalVote(50, ['niche']) < base);
  assert.ok(R.revivalVote(0, ['beloved']) > R.revivalVote(0, []), '人気0でも人柄は効く');
  assert.ok(R.revivalVote(80, []) > R.revivalVote(20, []), '人気が高いほど強い');
});

test('予選だけの効き（強烈・影絵で分かる・通好み・ネタ作りの +1段）は準々決勝まで。12月（準決勝・敗者復活戦）は息切れが効く', () => {
  const ab = { boke: 50, tsukkomi: 50, structure: 50, acting: 50, adlib: 50, presence: 50 };
  const ctx = (o) => Object.assign({ abilities: ab, chaos: 45, mode: 'normal', traits: [], style: 'shabekuri', look: 'plain', qualStep: 0 }, o);
  const p = (probs, key) => probs.find((x) => x.tier.key === key).prob;
  // 影絵で分かる：準々決勝は「すべった」0、準決勝は出る
  assert.equal(p(R.stageProbs(ctx({ traits: ['silhouette'] }), 'qf'), 'flop'), 0);
  assert.ok(p(R.stageProbs(ctx({ traits: ['silhouette'] }), 'sf'), 'flop') > 0);
  // 強烈：準々決勝は下の役が減る、準決勝は変わらない
  assert.ok(p(R.stageProbs(ctx({ look: 'striking' }), 'qf'), 'meh') < p(R.stageProbs(ctx({}), 'qf'), 'meh'));
  assert.equal(p(R.stageProbs(ctx({ look: 'striking' }), 'sf'), 'meh'), p(R.stageProbs(ctx({}), 'sf'), 'meh'));
  // ネタ作りの +1段：準々決勝だけ
  assert.equal(p(R.stageProbs(ctx({ qualStep: 1 }), 'qf'), 'flop'), 0);
  assert.deepEqual(R.stageProbs(ctx({ qualStep: 1 }), 'sf'), R.stageProbs(ctx({}), 'sf'));
  // 息切れ：12月の上の役が出にくい（準々決勝は変わらない）
  assert.ok(p(R.stageProbs(ctx({ traits: ['short_breath'] }), 'sf'), 'roar') < p(R.stageProbs(ctx({}), 'sf'), 'roar'));
  assert.ok(p(R.stageProbs(ctx({ traits: ['short_breath'] }), 'revival'), 'great') < p(R.stageProbs(ctx({}), 'revival'), 'great'));
  assert.deepEqual(R.stageProbs(ctx({ traits: ['short_breath'] }), 'qf'), R.stageProbs(ctx({}), 'qf'));
  // 通好み：準々決勝の地力 +3、準決勝・敗者復活戦は +0
  assert.equal(R.stagePower(ab, 'shabekuri', ['niche'], 'qf'), R.power(ab, 'shabekuri', []) + 3);
  assert.equal(R.stagePower(ab, 'shabekuri', ['niche'], 'sf'), R.power(ab, 'shabekuri', []));
});

// ---------------------------------------------------------------------------
// 二つ名・年末のニュース（企画書9節・13節）
// ---------------------------------------------------------------------------

test('二つ名：企画書9節の9つが条件どおりに付く（上から見て最初の1つ）', () => {
  const s = plain(startYear(Dopa, { seed: 2 }));
  s.year = 5;
  const base = { id: 'rx', name: 'x', style: 'shabekuri', growth: 'B', formed: 3, abilities: { boke: 40, tsukkomi: 40, structure: 40, acting: 40, adlib: 40, presence: 40 }, chaos: 40, popularity: 40, traits: [], bonds: {}, finals: 0, lastFinal: null, runnerUp: null, revival: null, won: null, sync: false };
  const nick = (o) => { const n = K.nickname(s, Object.assign({}, base, o)); return n ? n.label : null; };
  assert.equal(nick({}), null);
  assert.equal(nick({ runnerUp: 4, finals: 2, lastFinal: 4 }), '前年の準優勝');
  assert.equal(nick({ finals: 3, lastFinal: 4 }), '決勝の常連');
  assert.equal(nick({ finals: 1, lastFinal: 5 }), '初の決勝');
  assert.equal(nick({ formed: -4 }), '最後の年');
  assert.equal(nick({ sync: true, formed: 1 }), '同期の宿敵');
  assert.equal(nick({ popularity: 80 }), 'テレビの人気者');
  assert.equal(nick({ chaos: 70, popularity: 39 }), '地下の怪物');
  assert.equal(nick({ chaos: 70, popularity: 40 }), null);
  assert.equal(nick({ abilities: Object.assign({}, base.abilities, { structure: 70, tsukkomi: 70 }) }), '劇場の職人');
  assert.equal(nick({ abilities: Object.assign({}, base.abilities, { structure: 70, tsukkomi: 69 }) }), null);
  // D-009 (2)：構成とツッコミが、その組のいちばん得意な2つでないと付かない
  assert.equal(nick({ abilities: Object.assign({}, base.abilities, { structure: 75, tsukkomi: 75, acting: 76 }) }), null);
  assert.equal(nick({ abilities: Object.assign({}, base.abilities, { structure: 75, tsukkomi: 76, acting: 75 }) }), '劇場の職人', '同じ値なら付く');
  assert.equal(nick({ revival: 5, finals: 2, lastFinal: 5 }), '敗者復活から');
  assert.deepEqual(config.nicknames.map((n) => n.label), ['前年の準優勝', '決勝の常連', '初の決勝', '最後の年', '同期の宿敵', 'テレビの人気者', '地下の怪物', '劇場の職人', '敗者復活から']);
  // 優先の順（D-009 (2)）：組の性格が分かるものが先、回数で決まる「決勝の常連」「初の決勝」は後ろ
  assert.equal(nick({ revival: 5, finals: 1, lastFinal: 5 }), '敗者復活から', '初の決勝より敗者復活から');
  assert.equal(nick({ formed: -4, finals: 3, lastFinal: 4 }), '最後の年', '決勝の常連より最後の年');
  assert.equal(nick({ chaos: 75, popularity: 10, finals: 1, lastFinal: 5 }), '地下の怪物', '初の決勝より地下の怪物');
  assert.equal(nick({ runnerUp: 4, revival: 5, finals: 2, lastFinal: 5 }), '前年の準優勝');
  assert.deepEqual([...config.nicknamePriority].sort(), config.nicknames.map((n) => n.key).sort(), '優先の順は9つすべて');
});

test('年末のニュース：3〜5行（優勝・同期の決勝・活動自粛・引退・卒業・敗者復活・初の決勝・新結成）。事件の中身はぼかす。禁止語に当たらない', async () => {
  const { FORBIDDEN } = await import(pathToFileURL(path.join(ROOT, 'tools', 'check-words.mjs')).href);
  const patterns = FORBIDDEN.flatMap((g) => g.words.map((w) => new RegExp(w.pattern, 'iu')));
  const keys = new Set();
  for (let seed = 1; seed <= 30; seed += 1) {
    const { years } = playTen(seed);
    for (const y of years) {
      if (y.state.phase !== 'yearEnd') continue;
      const ye = plain(E.view(y.state)).yearEnd;
      assert.ok(ye.news.length >= 3 && ye.news.length <= 5, '3〜5行：' + ye.news.length);
      const ev = typed(y.events, 'newsReported');
      assert.equal(ev.length, 1);
      assert.deepEqual(ev[0].news, ye.news);
      for (const n of ye.news) {
        keys.add(n.key);
        assert.ok(typeof n.text === 'string' && n.text.length > 0);
        assert.ok(!/https?:|#/.test(n.text));
        for (const re of patterns) assert.ok(!re.test(n.text.normalize('NFKC')), '禁止語：' + n.text);
        if (n.key === 'flame' || n.key === 'retire') assert.ok(/生放送の発言|書き込み|週刊誌の報道/.test(n.text), 'ぼかした事件の文：' + n.text);
      }
      assert.equal(ye.news[0].key, 'winner', '優勝のニュースが先頭');
    }
  }
  for (const k of ['winner', 'graduate', 'revival', 'firstFinal']) assert.ok(keys.has(k), 'ニュースの種類 ' + k);
});

test('年末の view：自分の到達・ラウンドの結果（1〜3回戦と舞台）・ニュース・縁の変化。到達は準々決勝から先に広げた（api.md 7.1節）', () => {
  const labels = config.text.reach;
  for (const k of ['qf', 'sf', 'revival', 'final']) assert.ok(labels[k], k);
  for (let seed = 1; seed <= 30; seed += 1) {
    const r = toYearEnd(strong(seed, 60 + (seed % 5) * 5), { key: 'theater' });
    if (r.state.phase !== 'yearEnd') continue;
    const ye = plain(E.view(r.state)).yearEnd;
    assert.deepEqual(Object.keys(ye).sort(), ['bonds', 'final', 'last', 'money', 'news', 'notice', 'panel', 'panelLabel', 'reach', 'reachLabel', 'rounds', 'year', 'yearLabel']); // money は D-020 (5)
    assert.equal(ye.money.total, r.state.money, '年末の所持金');
    assert.equal(ye.reachLabel, labels[ye.reach]);
    const rounds = ye.rounds.map((x) => x.round).filter((x) => x !== 'revival');
    assert.deepEqual(rounds, ['r1', 'r2', 'r3', 'qf', 'sf', 'final', 'vote'].slice(0, rounds.length), '順に並ぶ');
    assert.equal(ye.final === null, !rounds.includes('final'), '決勝に出た年だけ決勝の結果');
  }
});

// ---------------------------------------------------------------------------
// 大きさ・時間・でたらめな操作（完了条件7）
// ---------------------------------------------------------------------------

test('でたらめな操作で300プレイ：舞台の操作も rejected にならず、10年以内に終わる。10年目の終わりの state は JSON で 200KB 以下', () => {
  let maxBytes = 0;
  let stages = 0;
  const t0 = Date.now();
  for (let seed = 1; seed <= 300; seed += 1) {
    const rnd = lcg(seed);
    let s = E.create({ seed, mode: seed % 3 ? 'normal' : 'easy' });
    s = E.apply(s, { type: 'roll' }).state;
    s = E.apply(s, { type: 'commit' }).state;
    for (let i = 0; i < 800; i += 1) {
      const acts = E.actions(s);
      if (!acts.length) break;
      const r = E.apply(s, acts[rnd(acts.length)]);
      assert.notEqual(r.events[0] && r.events[0].type, 'rejected');
      if (s.phase === 'stage') stages += 1;
      s = r.state;
      assert.ok(s.rivals.length >= config.rivals.count - 5 && s.rivals.length <= config.rivals.count + config.rivals.minNew);
    }
    assert.equal(s.phase, 'result');
    assert.ok(!/NaN|undefined/.test(JSON.stringify(E.view(s))));
    maxBytes = Math.max(maxBytes, JSON.stringify(s).length);
  }
  const ms = (Date.now() - t0) / 300;
  console.log('# 10年の state の最大 ' + maxBytes + ' バイト、1プレイ（でたらめな操作）の平均 ' + ms.toFixed(1) + 'ms');
  assert.ok(stages > 0);
  assert.ok(maxBytes < 200 * 1024, String(maxBytes));
});

test('apply は渡された state を書き換えない（舞台・年末も）。view は何度呼んでも同じ', () => {
  let s = strong(4, 75);
  s = act(Dopa, s, { type: 'policy', key: 'theater' }).state;
  for (let i = 0; i < 40 && s.phase !== 'yearEnd'; i += 1) {
    const before = JSON.stringify(s);
    const v1 = JSON.stringify(E.view(s));
    const v2 = JSON.stringify(E.view(s));
    assert.equal(v1, v2);
    const next = E.apply(s, E.actions(s).slice(-1)[0]).state;
    assert.equal(JSON.stringify(s), before);
    s = next;
  }
  assert.equal(s.phase, 'yearEnd');
});
