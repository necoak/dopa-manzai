'use strict';
// 見本39（T-415 で37、T-416 で year:popup と ending:disband を足した。D-011 (4)。docs/api.md 9.6節）：一覧どおりに Dopa.presets.make で作れる。どれも null でなく、何度呼んでも同じ
// （別に読み込んだエンジンでも同じ）。どの見本も、その画面の見せ場が出る局面になっている。

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine } = require('../helpers/engine.js');
const { plain } = require('../helpers/play.js');

const Dopa = loadEngine();
const config = plain(Dopa.config);

// docs/api.md 9.6節の表の42（screen, preset。D-021 (5) で year:busy、T-501 で title:series-link・title:moved）。並びは Dopa.presets.list() と同じ（D-012 (3)）
const TABLE = [
  ['title', null],
  ['title', 'returning'],
  ['title', 'series-link'], // G-10・T-501
  ['title', 'moved'], // G-10・T-501
  ['gacha', null],
  ['gacha', 'rich'],
  ['judges', null],
  ['judges', 'popup'],
  ['year', null],
  ['year', 'drink'],
  ['year', 'danger'],
  ['year', 'popup'],
  ['year', 'busy'], // D-021 (5)
  ['timeline', null],
  ['timeline', 'miss'],
  ['timeline', 'champ'],
  ['fork', null],
  ['fork', 'judge'],
  ['incident', null],
  ['incident', 'retire'],
  ['stage', null],
  ['stage', 'qf'],
  ['stage', 'semi'],
  ['stage', 'revival'],
  ['lineup', null],
  ['final', null],
  ['final', 'scored'],
  ['final', 'out'],
  ['vote', null],
  ['vote', 'win'],
  ['yearEnd', null],
  ['yearEnd', 'champion'],
  ['yearEnd', 'last'],
  ['ending', null],
  ['ending', 'retire'],
  ['ending', 'disband'],
  ['result', null],
  ['result', 'win'],
  ['book', null],
  ['book', 'some'],
  ['book', 'endings'],
  ['book', 'history'],
];

const made = new Map();
function make(screen, preset) {
  const id = screen + ':' + preset;
  if (!made.has(id)) made.set(id, plain(Dopa.presets.make(screen, preset)));
  return made.get(id);
}

test('見本の一覧：docs/api.md 9.6節の42（15画面＋見本27。T-501 で title:series-link・title:moved）と同じ並び', () => {
  assert.deepEqual(
    plain(Dopa.presets.list()).map((p) => [p.screen, p.preset]).sort(),
    TABLE.slice().sort(),
  );
  assert.equal(TABLE.length, 42);
  assert.equal(new Set(TABLE.map((t) => t[0])).size, 15);
  assert.equal(Dopa.presets.make('title', 'nope'), null, '知らない見本は null');
  assert.equal(Dopa.presets.make('nope', null), null);
});

test('見本39：どれも null でなく、形がそろい、何度呼んでも同じ（別に読み込んだエンジンでも同じ）', () => {
  const other = loadEngine();
  for (const [screen, preset] of TABLE) {
    const m = make(screen, preset);
    assert.ok(m, screen + ':' + preset + ' が null');
    for (const k of ['seed', 'state', 'events', 'view', 'profile', 'run', 'runInfo', 'book', 'judgeBook', 'ui']) assert.ok(k in m, screen + ':' + preset + ' に ' + k + ' がない');
    assert.deepEqual(plain(Dopa.presets.make(screen, preset)), m, '2回目も同じ');
    assert.deepEqual(plain(other.presets.make(screen, preset)), m, '別のエンジンでも同じ：' + screen + ':' + preset);
    assert.ok(!/NaN|undefined/.test(JSON.stringify(m)), screen + ':' + preset);
    const stateless = screen === 'title' || screen === 'book';
    if (stateless) assert.equal(m.state, null);
    else {
      assert.equal(m.view.phase, screen === 'judges' ? 'yearEnd' : screen, screen + ':' + preset + ' の phase');
      assert.ok(Array.isArray(m.events));
    }
    assert.equal(m.judgeBook.length, 12);
  }
  // 返したものを書き換えても、次の見本は変わらない
  const a = Dopa.presets.make('year', null);
  a.state.year = 99;
  assert.equal(Dopa.presets.make('year', null).state.year, 2);
});

test('見本の見せ場（タイトル・結成ガチャ・審査員・年のはじめ・年表）', () => {
  assert.equal(make('title', null).run, null);
  assert.equal(make('title', null).profile.records.length, 0);
  assert.equal(make('title', null).ui, null);
  // 公開先の見分けの上書き（G-10・T-501）：局面は title（なし）と同じで、ui.site だけが違う
  for (const [preset, site] of [['series-link', 'series'], ['moved', 'moved']]) {
    const m = make('title', preset);
    assert.deepEqual(m.ui, { site }, 'title:' + preset + ' の ui');
    assert.equal(m.state, null);
    assert.equal(m.run, null);
    assert.equal(m.profile.records.length, 0);
    assert.deepEqual({ ...m, ui: null }, make('title', null), 'title:' + preset + ' は ui のほか title と同じ');
  }
  const ret = make('title', 'returning');
  assert.ok(ret.run && ret.runInfo && ret.runInfo.year === 6 && ret.runInfo.phase === 'fork', '6年目の途中（分かれ道）の続きから');
  assert.ok(Dopa.save.resume(ret.run), '続きから読める');
  assert.ok(ret.profile.records.length >= 8 && ret.book.endingsSeen >= 3);
  assert.equal(make('gacha', null).view.gacha.rolls, 1);
  const rich = make('gacha', 'rich').view.combo;
  assert.ok(rich.members.every((m) => m.traits.length === 2) && rich.members.some((m) => m.traits.some((t) => t.color === 'gold')));
  const j = make('judges', null);
  assert.equal(j.view.year, 3);
  assert.ok(j.view.judges.some((x) => x.panel === 'in') && j.view.judges.some((x) => x.panel === 'out'), '今年の審査員の印が混ざる');
  assert.ok(j.judgeBook.some((c) => c.prefsKnown) && j.judgeBook.some((c) => !c.prefsKnown), '好みが見えた人と「？」の人');
  assert.ok(j.view.judges.some((x) => x.bond > 0) && j.view.judges.some((x) => x.bond === 0));
  const pop = make('judges', 'popup');
  const card = pop.judgeBook.find((c) => c.key === pop.ui.popup);
  assert.ok(card.bond >= config.judgePrefs.revealBond && card.prefsKnown && card.finals.length > 0, '縁30以上・好みが見える・決勝の点の記録');
  const y = make('year', null).view;
  assert.ok(y.year === 2 && y.yearPlan.lastYear && y.yearPlan.policies.length === 5);
  assert.deepEqual(make('year', 'drink').ui, { policy: 'drink' });
  const yp = make('year', 'popup');
  const ypc = yp.judgeBook.find((c) => c.key === yp.ui.popup);
  assert.ok(yp.view.phase === 'year' && yp.view.year >= 2 && ypc.bond >= config.judgePrefs.revealBond && ypc.prefsKnown, 'year の画面から補足ウィンドウ（縁30以上・好みが見える。D-011 (4)）');
  const d = make('year', 'danger').view;
  assert.ok(d.gauges.chaos.dangerNear && d.yearPlan.warning.level === 'near');
  const t = make('timeline', null).view.timeline;
  assert.equal(t.stop.reason, 'qualified');
  assert.ok(t.rows.length >= 10 && t.rows.some((r) => r.kind === 'qualifier'));
  const miss = make('timeline', 'miss').view.timeline;
  const q = miss.rows[miss.rows.length - 1].qualifier;
  assert.ok(miss.stop.reason === 'miss' && q.diff >= -3 && q.diff <= -1, 'あと1〜3点で敗退');
  const champ = make('timeline', 'champ');
  // 売れっ子の年（D-020 (2)）：テレビの仕事の行があり、大会にも出る（名前は 0.2 のまま champ）
  assert.ok(champ.state.busy && champ.view.timeline.rows.some((r) => r.kind === 'champion' && r.kindLabel === 'テレビの仕事'), '売れっ子の年のテレビの仕事');
  assert.ok(champ.view.timeline.rows.some((r) => r.kind === 'entry' || r.kind === 'qualifier') || champ.view.timeline.rows.some((r) => r.kind === 'incident'), '大会に出る');
  const busy = make('year', 'busy').view;
  assert.ok(busy.yearPlan.busy && busy.yearPlan.policies.filter((p) => p.disabled).map((p) => p.key).sort().join() === 'underground,writing', '売れっ子の年のはじめ（D-021 (5)）');
});

test('見本の見せ場（分かれ道・事件・舞台・決勝の顔ぶれ・決勝・最終決戦）', () => {
  const f = make('fork', null).view.fork;
  assert.ok(f.options.length === 2 && f.judge === null);
  const fj = make('fork', 'judge').view.fork;
  assert.ok(fj.judge && fj.judgeDisplay && fj.options.length === 3, '審査員が出てくる3択');
  const inc = make('incident', null).view.incident;
  assert.ok(inc.key === 'flame' && inc.rest && inc.contest.text);
  assert.ok(make('incident', 'retire').view.incident.retire);
  const st = make('stage', null).view.stage;
  assert.ok(st.round === 'qf' && !st.performed && st.border && st.outlook);
  const qf = make('stage', 'qf').view.stage;
  assert.ok(qf.result.passed && qf.panel && qf.panel.judges.length === 7, '準々決勝を通過して審査員の発表');
  const semi = make('stage', 'semi').view.stage;
  assert.ok(semi.round === 'sf' && semi.result.rank <= 9 && semi.result.ranking.length === 30);
  const rev = make('stage', 'revival').view.stage;
  assert.ok(rev.round === 'revival' && rev.result.passed);
  const lu = make('lineup', null).view.lineup;
  assert.ok(lu.entries.length === 10 && lu.judges.length === 7 && lu.neta.length === 2);
  const fin = make('final', null).view.final;
  assert.ok(!fin.me.performed && fin.shown >= 3 && fin.standings.length === 3 && fin.me.gapText, '採点の途中：自分の番の前、暫定の上位3組');
  const sc = make('final', 'scored').view.final;
  assert.ok(sc.me.performed && sc.me.scores.length === 7 && sc.result.toVote);
  const out = make('final', 'out').view.final;
  assert.ok(!out.result.toVote && /あと\d+点/.test(out.me.gapText), '4位以下と「あと◯点」');
  const v = make('vote', null).view.vote;
  assert.ok(!v.performed && v.groups.length === 3 && v.groups.some((g) => g.me));
  const win = make('vote', 'win').view.vote;
  assert.ok(win.performed && win.me.place === 'won' && win.votes.length === 7);
  assert.ok(win.me.votes <= 5 && win.groups.filter((g) => g.votes > 0).length >= 2, '票が割れて優勝');
});

test('見本の見せ場（年末・エンディング・結果・名鑑と図鑑）', () => {
  const ye = make('yearEnd', null).view;
  assert.ok(ye.yearEnd.news.length >= 3 && ye.yearEnd.news.length <= 5 && ye.yearEnd.bonds.length > 0 && ye.yearEnd.rounds.length >= 4);
  assert.deepEqual(ye.actions.map((a) => a.type), ['disband', 'continue']);
  const yc = make('yearEnd', 'champion').view.yearEnd;
  assert.ok(yc.reach === 'won' && yc.notice.key === 'champion' && yc.final);
  assert.ok(make('yearEnd', 'last').view.yearEnd.last);
  const e = make('ending', null).view.ending;
  assert.ok(e.reason === 'full' && e.lines.length >= 3 && e.summary.length === 10);
  assert.equal(make('ending', 'retire').view.ending.reason, 'retire');
  const ed = make('ending', 'disband').view.ending;
  assert.ok(ed.reason === 'disband' && ed.lines.length >= 3 && ed.summary.length >= 4, '解散のエンディング（4年目以降の年末で解散。D-011 (4)）');
  const r = make('result', null).view.result;
  assert.ok(!r.won && r.reason === 'disband' && r.unlocked.length >= 1 && r.newEndings.length === 1);
  const rw = make('result', 'win').view.result;
  assert.ok(rw.won && rw.unlocked.some((u) => u.key === 'double') && rw.newEndings.length === 1, '芸風の解放・新しいエンディング');
  assert.equal(make('book', null).book.records.length, 0);
  const some = make('book', 'some').book;
  assert.ok(some.records.length >= 8 && some.stats.wins >= 1 && some.legacy && some.legacy.records.length > 0, '8組以上・優勝1回以上・0.1 の大会');
  const en = make('book', 'endings');
  assert.ok(en.book.endings.some((x) => x.seen) && en.book.endings.some((x) => !x.seen && x.hint) && en.book.traits.some((x) => x.seen));
  const h = make('book', 'history');
  const rec = h.book.records[h.ui.record];
  assert.ok(rec && rec.history.length === 10 && rec.reason === 'full', '1つのコンビの10年の要約');
});
