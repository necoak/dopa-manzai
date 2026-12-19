'use strict';
// 審査員12人と補足（企画書7節、docs/api.md 7.2節、backlog T-411 の完了条件4）。

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine } = require('../helpers/engine.js');
const { plain, form } = require('../helpers/play.js');

const Dopa = loadEngine();
const config = plain(Dopa.config);
const E = Dopa.engine;

const CARD_KEYS = [
  'about', 'bond', 'bondMax', 'display', 'dislikeStyle', 'finals', 'hint', 'kana', 'key', 'likeAbility', 'likeStyle',
  'name', 'panel', 'panelLabel', 'prefsKnown', 'scoring', 'stance', 'title',
].sort();

test('judgeBook(null)：プレイの外の名簿。12人の中身が全部あり、好みは「？」とヒント、縁0、発表前', () => {
  const book = plain(E.judgeBook(null));
  assert.equal(book.length, 12);
  for (const [i, c] of book.entries()) {
    const j = config.judges[i];
    assert.deepEqual(Object.keys(c).sort(), CARD_KEYS);
    assert.equal(c.key, j.key);
    assert.equal(c.name, j.name);
    assert.equal(c.kana, j.kana);
    assert.equal(c.title, j.title);
    assert.equal(c.about, j.about);
    assert.equal(c.display, j.name + '（' + j.title + '）');
    assert.equal(c.stance.key, j.stance);
    assert.equal(c.stance.label, config.judgeStances.find((s) => s.key === j.stance).label);
    assert.deepEqual(c.scoring.keys, j.scoring);
    assert.equal(c.prefsKnown, false);
    for (const k of ['likeStyle', 'dislikeStyle', 'likeAbility']) assert.deepEqual(c[k], { known: false, key: null, label: '？' });
    assert.match(c.hint, /縁が30以上/);
    assert.match(c.hint, /決勝/);
    assert.match(c.hint, /場を読む/);
    assert.equal(c.bond, 0);
    assert.equal(c.bondMax, 100);
    assert.equal(c.panel, 'before');
    assert.equal(c.panelLabel, '発表前');
    assert.deepEqual(c.finals, []);
  }
  assert.equal(book[0].display, '権田 鉄心（重鎮）');
  assert.equal(book[2].scoring.label, '辛め・ばらつき大');
});

test('judgeBook は何度呼んでも同じで、state を書き換えない', () => {
  const s = form(Dopa, { seed: 8, rolls: 2, commit: true }).state;
  const before = JSON.stringify(s);
  assert.deepEqual(plain(E.judgeBook(s)), plain(E.judgeBook(s)));
  assert.equal(JSON.stringify(s), before);
  assert.deepEqual(plain(E.judgeBook(null)), plain(E.judgeBook(null)));
});

test('好みはプレイごとの抽選：好きな芸風1、苦手な芸風0〜1（好きな芸風とは別）、好きな能力1', () => {
  const styleKeys = config.styles.map((s) => s.key);
  const likeStyles = new Set();
  const likeAbilities = new Set();
  let withDislike = 0;
  let total = 0;
  const sets = new Set();
  for (let seed = 1; seed <= 300; seed += 1) {
    const js = plain(E.create({ seed }).judges);
    assert.equal(js.length, 12);
    sets.add(JSON.stringify(js.map((j) => [j.likeStyle, j.dislikeStyle, j.likeAbility])));
    for (const j of js) {
      total += 1;
      assert.ok(styleKeys.includes(j.likeStyle));
      assert.ok(config.abilityKeys.includes(j.likeAbility));
      if (j.dislikeStyle !== null) {
        withDislike += 1;
        assert.ok(styleKeys.includes(j.dislikeStyle));
        assert.notEqual(j.dislikeStyle, j.likeStyle);
      }
      likeStyles.add(j.likeStyle);
      likeAbilities.add(j.likeAbility);
      assert.equal(j.bond, 0);
    }
  }
  assert.equal(likeStyles.size, 6);
  assert.equal(likeAbilities.size, 6);
  assert.ok(withDislike > 0 && withDislike < total, '苦手な芸風が「0〜1つ」になっていない');
  assert.ok(sets.size > 290, 'シードが違っても好みが同じ');
});

test('好みが明かされる：縁が30以上／審査員の年に決勝に出た（revealed）。持ち味「場を読む」は持っているだけでは明かさない（決勝の顔ぶれから。D-006 (2)）', () => {
  const s = plain(form(Dopa, { seed: 21, rolls: 1, commit: true }).state);
  s.combo.members.forEach((m) => (m.traits = m.traits.filter((t) => t !== 'read_room')));
  const hidden = plain(E.judgeBook(s));
  assert.ok(hidden.every((c) => !c.prefsKnown));

  s.judges[0].bond = 29;
  s.judges[1].bond = 30;
  s.judges[2].revealed = true;
  const book = plain(E.judgeBook(s));
  assert.equal(book[0].prefsKnown, false);
  assert.equal(book[0].bond, 29);
  assert.equal(book[1].prefsKnown, true);
  assert.equal(book[2].prefsKnown, true);
  assert.equal(book[1].hint, null);
  // 見えたら名前で出る。苦手な芸風がなければ「なし」
  for (const i of [1, 2]) {
    const j = s.judges[i];
    assert.equal(book[i].likeStyle.label, config.styles.find((x) => x.key === j.likeStyle).label);
    assert.equal(book[i].likeAbility.label, config.abilities.find((x) => x.key === j.likeAbility).label);
    assert.equal(book[i].dislikeStyle.label, j.dislikeStyle === null ? 'なし' : config.styles.find((x) => x.key === j.dislikeStyle).label);
  }

  // 場を読む：結成したあとでも、決勝の顔ぶれに入るまでは明かさない（D-006 (2)。明かすのは final.test.js）
  const withRoom = plain(s);
  withRoom.combo.members[0].traits = ['read_room'];
  assert.equal(plain(E.judgeBook(withRoom))[0].prefsKnown, false);
  withRoom.phase = 'gacha';
  assert.equal(plain(E.judgeBook(withRoom))[0].prefsKnown, false);
});

test('今年の審査員：発表の前は「発表前」、発表のあとは入った人・外れた人。決勝で付けた点の記録', () => {
  const s = plain(form(Dopa, { seed: 22, commit: true }).state);
  assert.ok(plain(E.judgeBook(s)).every((c) => c.panel === 'before' && c.panelLabel === '発表前'));
  s.panel = config.judges.slice(0, 7).map((j) => j.key);
  s.judges[3].finals = [{ year: 2, score: 91 }];
  const book = plain(E.judgeBook(s));
  assert.deepEqual(book.map((c) => c.panel), Array(7).fill('in').concat(Array(5).fill('out')));
  assert.equal(book[0].panelLabel, '今年の審査員');
  assert.deepEqual(book[3].finals, [{ year: 2, yearLabel: '2年目', score: 91 }]);
  const view = plain(E.view(s));
  assert.deepEqual(view.judges.map((j) => j.panel), book.map((c) => c.panel));
});
