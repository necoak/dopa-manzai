'use strict';
// D-016：方針のおすすめ（view.yearPlan.recommend）、決勝の自分の組の縁と相性の内訳（view.final の me.scores[].affinity）、
// D-016 の追加：ライバルの名前の上の語の重なりを減らす、決勝の10組で同じ二つ名を2組までにする（docs/api.md 7.1節・7.4節）。

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine } = require('../helpers/engine.js');
const { plain, startYear, act } = require('../helpers/play.js');

const Dopa = loadEngine();
const E = Dopa.engine;
const config = plain(Dopa.config);

// かしこい遊び方で seed を最後まで遊び、通った state を visit(state) に渡す
function walk(seed, visit) {
  let s = startYear(Dopa, { seed });
  for (let i = 0; i < 3000; i += 1) {
    if (visit(s) === false) return;
    const a = Dopa.sim.choose(s, 'smart', () => 0);
    if (!a) return;
    s = act(Dopa, s, a).state;
  }
}

// ---------------------------------------------------------------------------
// (1) おすすめ
// ---------------------------------------------------------------------------

test('おすすめ（D-016 (1)）：year の view.yearPlan.recommend（と recommendJudge）は Dopa.sim.choose(state, "smart") の方針と同じ。ほかの局面では yearPlan がない', () => {
  let years = 0;
  let drinks = 0;
  for (let seed = 1; seed <= 25; seed += 1) {
    walk(seed, (s) => {
      const v = E.view(s);
      if (s.phase !== 'year') {
        assert.equal(v.yearPlan, null);
        return true;
      }
      years += 1;
      const a = Dopa.sim.choose(s, 'smart', () => 0);
      assert.equal(v.yearPlan.recommend, a.key, 'seed ' + seed + ' ' + s.year + '年目');
      assert.equal(v.yearPlan.recommendJudge, a.judge || null, 'seed ' + seed + ' ' + s.year + '年目');
      assert.equal(v.yearPlan.recommendLabel, config.text.recommend);
      assert.ok(v.yearPlan.policies.some((p) => p.key === v.yearPlan.recommend));
      // おすすめは出せる操作のどれか
      assert.ok(v.actions.some((x) => x.type === 'policy' && x.key === a.key && (x.judge || null) === (a.judge || null)));
      if (a.key === 'drink') drinks += 1;
      return true;
    });
  }
  assert.ok(years > 100, '年のはじめ ' + years);
  assert.ok(drinks > 0, '飲み歩くがおすすめの年を含む ' + drinks);
});

test('おすすめ（D-016 (1)）：view を作っても乱数を引かず state を変えない（view の前後で state が同じ。view を作ってから進めても、作らずに進めても同じ結果）', () => {
  for (let seed = 1; seed <= 6; seed += 1) {
    walk(seed, (s) => {
      if (s.phase !== 'year') return true;
      const before = JSON.stringify(s);
      const v1 = JSON.stringify(E.view(s).yearPlan);
      assert.equal(JSON.stringify(s), before, 'view で state が変わった');
      assert.equal(JSON.stringify(E.view(s).yearPlan), v1, '何度呼んでも同じ');
      const a = Dopa.sim.choose(s, 'smart', () => 0);
      const fresh = JSON.parse(before);
      const r1 = E.apply(s, a);
      const r2 = E.apply(fresh, a);
      assert.equal(JSON.stringify(r1.state), JSON.stringify(r2.state));
      return s.year < 4;
    });
  }
});

// ---------------------------------------------------------------------------
// (2) 決勝の内訳
// ---------------------------------------------------------------------------

// 自分の点が出た決勝の state を集める
function scoredFinals(max) {
  const out = [];
  for (let seed = 1; seed <= 200 && out.length < max; seed += 1) {
    walk(seed, (s) => {
      if (s.phase === 'final' && s.season.final.scores.me) {
        out.push(s);
        return false;
      }
      return true;
    });
  }
  return out;
}

function checkAffinity(s) {
  const v = E.view(s);
  const bd = Dopa.final.breakdown(s, 'me');
  assert.equal(v.final.me.scores.length, bd.length);
  let capped = 0;
  v.final.me.scores.forEach((sc, i) => {
    const p = bd[i].parts;
    const a = sc.affinity;
    assert.equal(sc.judge, bd[i].judge);
    // 足すと breakdown の affinity（上限で切ったあと、点の式に入った値）と合う
    assert.ok(Math.abs(a.bond + a.style + a.chaos - p.affinity) < 1e-9, '合計 ' + (a.bond + a.style + a.chaos) + ' と ' + p.affinity);
    assert.equal(a.total, p.affinity);
    assert.ok(a.total <= config.final.affinityMax + 1e-9);
    assert.equal(a.style, p.style);
    assert.equal(a.chaos, p.chaos);
    const raw = p.style + p.bond + p.chaos;
    if (raw > config.final.affinityMax) {
      capped += 1;
      assert.equal(a.capped, true);
      assert.ok(a.bond < p.bond, '切った分は縁から引く');
      assert.ok(Math.abs(a.bond - (config.final.affinityMax - p.style - p.chaos)) < 1e-9);
      assert.ok(a.bond >= 0);
    } else {
      assert.equal(a.capped, false);
      assert.equal(a.bond, p.bond);
    }
    // 見せ方：四捨五入して0でない項だけ
    const keys = a.items.map((x) => x.key);
    assert.equal(keys.indexOf('bond') >= 0, Math.round(a.bond) !== 0);
    assert.equal(keys.indexOf('style') >= 0, a.style !== 0);
    for (const it of a.items) assert.match(it.label, /[+−]\d+$/);
  });
  // 相手の組には足さない
  for (const o of v.final.order) if (!o.me && o.scores) for (const sc of o.scores) assert.equal(sc.affinity, undefined);
  return capped;
}

test('決勝の内訳（D-016 (2)）：自分の組の7人の点に、縁・芸風の相性・破天荒の相性の点に入った分（affinity）がある。足すと breakdown の affinity と合う', () => {
  const list = scoredFinals(4);
  assert.ok(list.length >= 2, '決勝 ' + list.length);
  for (const s of list) checkAffinity(s);
});

test('決勝の内訳（D-016 (2)）：上限 affinityMax を超えるときは、切ったあとの値（切った分は縁から引く）', () => {
  const list = scoredFinals(2);
  let capped = 0;
  for (const s0 of list) {
    const s = plain(s0);
    for (const j of s.judges) j.bond = 100; // 縁を最大に（15 だけで上限 7 を超える）
    capped += checkAffinity(s);
    const like = plain(s0);
    for (const j of like.judges) {
      j.bond = 100;
      j.likeStyle = like.combo.style;
    }
    capped += checkAffinity(like);
    const v = E.view(like);
    for (const sc of v.final.me.scores) {
      const st = sc.affinity.items.find((x) => x.key === 'style');
      assert.equal(st.label, Dopa.util.fill(config.text.finalText.affinityLike, { n: '+' + config.final.style.like }));
    }
  }
  assert.ok(capped >= 7, '上限で切った点 ' + capped);
});

// ---------------------------------------------------------------------------
// 追加 (a)(b)：名前の上の語と二つ名
// ---------------------------------------------------------------------------

function upperOf(name) {
  let best = '';
  for (const u of config.names.upper) if (name.indexOf(u) === 0 && u.length > best.length) best = u;
  return best;
}

test('名前（D-016 の追加 (a)）：はじめの40組と自分で、同じ上の語は2組まで（上の語は30）。名前はどれも違う', () => {
  for (let seed = 1; seed <= 40; seed += 1) {
    const s = startYear(Dopa, { seed });
    const count = {};
    for (const n of [s.combo.name].concat(s.rivals.map((r) => r.name))) count[upperOf(n)] = (count[upperOf(n)] || 0) + 1;
    for (const k of Object.keys(count)) assert.ok(count[k] <= 2, 'seed ' + seed + ' ' + k + ' ' + count[k]);
    assert.equal(new Set(s.rivals.map((r) => r.name)).size, s.rivals.length);
  }
});

test('名前（D-016 の追加 (a)）：10年を通して、いるライバルの名前は重ならず、同じ上の語は4組までにとどまる（D-021 (4)）', () => {
  let worst = 0;
  for (let seed = 1; seed <= 8; seed += 1) {
    walk(seed, (s) => {
      if (s.phase !== 'yearEnd' || !s.rivals) return true;
      assert.equal(new Set(s.rivals.map((r) => r.name)).size, s.rivals.length);
      const count = {};
      for (const r of s.rivals) count[upperOf(r.name)] = (count[upperOf(r.name)] || 0) + 1;
      for (const k of Object.keys(count)) worst = Math.max(worst, count[k]);
      return true;
    });
  }
  assert.ok(worst <= 4, '同じ上の語のいちばん多い数 ' + worst); // D-021 (4)：10年を通して4組まで許す
});

test('二つ名（D-016 の追加 (b)）：決勝の10組で同じ二つ名は nicknameSame 組まで。付けた二つ名は、その組に当てはまるもの', () => {
  let finals = 0;
  for (let seed = 1; seed <= 60; seed += 1) {
    walk(seed, (s) => {
      if (s.phase !== 'lineup') return true;
      finals += 1;
      const nk = Dopa.final.nicknames(s);
      const count = {};
      for (const id of s.season.final.finalists) {
        if (id === 'me' || !nk[id]) continue;
        count[nk[id].key] = (count[nk[id].key] || 0) + 1;
        const r = s.rivals.find((x) => x.id === id);
        assert.ok(Dopa.contest.nicknameHits(s, r).some((h) => h.key === nk[id].key));
      }
      for (const k of Object.keys(count)) assert.ok(count[k] <= config.final.nicknameSame, k + ' ' + count[k]);
      // view の顔ぶれも同じ二つ名
      for (const e of E.view(s).lineup.entries) {
        if (!e.id || e.me || e.hidden || !(e.id in nk)) continue;
        assert.equal(e.nickname, nk[e.id] ? nk[e.id].key : null);
      }
      return false;
    });
  }
  assert.ok(finals >= 10, '決勝の顔ぶれ ' + finals);
});
