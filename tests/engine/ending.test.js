'use strict';
// 終わり方・エンディング・結果・称号・芸風の解放（T-415。企画書5節「続ける／解散する」・10節・13節、Q-14・Q-15、D-U5・D-U6、docs/api.md 4〜7節）。
// 10年を何度も回さないように、終わりの局面は見本（Dopa.presets）から取り、エンディングの材料（ctx）は直接作って確かめる。

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine } = require('../helpers/engine.js');
const { plain, act } = require('../helpers/play.js');

const Dopa = loadEngine();
const E = Dopa.engine;
const EN = Dopa.ending;
const config = plain(Dopa.config);
const typed = (events, type) => plain(events).filter((e) => e.type === type);
// 見本（vm の中で作った値）を、このテストの世界の素の値にする（state は engine に渡すのでそのまま）
function preset(screen, name) {
  const m = Dopa.presets.make(screen, name);
  return { state: m.state, view: plain(m.view) };
}

// 企画書10節の表の15種（並びは表のまま）
const DESIGN_TITLES = [
  '漫才の殿堂入り',
  '冠番組の司会者',
  'ひな壇の名脇役',
  '劇場の看板',
  '俳優に転身',
  '売れっ子の放送作家',
  'ピン芸人で再起',
  '審査員の側へ',
  '地下の伝説',
  'ネットで大当たり',
  '故郷で営業の人気者',
  '相方とは今も親友',
  '静かに引退、会社員へ',
  '謹慎のあと、裏方で再出発',
  '謹慎のあと、動画配信で復活',
];

// エンディングの材料（ending.context の形）を直接作る
function ctx(over) {
  const abilities = {};
  for (const k of config.abilityKeys) abilities[k] = 40;
  const policyYears = {};
  for (const p of config.policies) policyYears[p.key] = 0;
  const bonds = {};
  for (const j of config.judges) bonds[j.key] = 0;
  const base = { reason: 'full', year: 10, won: false, winYear: null, finals: 0, deep: 0, best: 'r3', bestIndex: 2, clean: false, abilities, popularity: 20, chaos: 30, look: 'plain', style: 'shabekuri', traits: [], policyYears, bonds, bondSum: 0 };
  const out = Object.assign(base, over || {});
  if (over && over.abilities) out.abilities = Object.assign({}, abilities, over.abilities);
  if (over && over.policyYears) out.policyYears = Object.assign({}, policyYears, over.policyYears);
  return out;
}
const keysOf = (c) => plain(EN.weights(c)).map((x) => x.key);
const weightOf = (c, key) => plain(EN.weights(c)).find((x) => x.key === key).weight;

test('エンディングの表：企画書10節の15種（表の並び）＋足した5種で20。題名・条件・重み・3〜4行の文・図鑑のヒント（Q-15）', () => {
  const list = config.endings;
  assert.equal(list.length, 20);
  assert.deepEqual(list.slice(0, 15).map((e) => e.title), DESIGN_TITLES);
  assert.equal(list.filter((e) => e.added).length, 5);
  assert.ok(list.slice(0, 15).every((e) => !e.added) && list.slice(15).every((e) => e.added), '足したものは表の後ろ');
  assert.equal(new Set(list.map((e) => e.key)).size, 20);
  assert.equal(new Set(list.map((e) => e.title)).size, 20);
  const condKeys = ['reasons', 'won', 'notWon', 'finalsMin', 'deepMin', 'popularityMin', 'chaosMin', 'ability', 'anyAbility', 'policyYears'];
  const boostKeys = ['ability', 'popularity', 'popularityLow', 'chaos', 'winEarly', 'finals', 'deep', 'bond', 'bondSum', 'policyYears', 'modest', 'won', 'look', 'trait', 'style', 'wins', 'money', 'moneyLow'];
  for (const e of list) {
    assert.ok(e.base > 0, e.key);
    assert.ok(e.lines.length >= 3 && e.lines.length <= 4, e.key + ' の文は3〜4行');
    assert.ok(typeof e.hint === 'string' && e.hint.length > 0, e.key);
    for (const k of Object.keys(e.cond)) assert.ok(condKeys.includes(k), e.key + ' の条件 ' + k);
    for (const b of e.boosts) assert.ok(boostKeys.includes(b.by), e.key + ' の倍率 ' + b.by);
    for (const l of e.lines) assert.ok(!/https?:|#/.test(l), e.key);
    for (const l of e.lines) for (const m of l.match(/\{(\w+)\}/g) || []) assert.ok(['{name}', '{years}', '{winYear}', '{finals}'].includes(m), e.key + ' ' + m);
    if (e.lines.some((l) => l.includes('{winYear}'))) assert.ok(e.cond.won, e.key + ' は優勝の年を差し込むので、優勝が条件');
    assert.ok(e.lines.some((l) => l.includes('{name}')), e.key + ' はコンビ名を差し込む');
  }
  // どの終わり方にも、能力や実績によらず当てはまるものがある（候補が空にならない）
  for (const reason of ['full', 'disband', 'retire']) assert.ok(keysOf(ctx({ reason })).length >= 2, reason);
});

test('エンディングの候補：条件で絞る（優勝・終わり方・人気・能力・方針の年数・決勝の回数・準決勝より先の年）', () => {
  const retire = keysOf(ctx({ reason: 'retire', chaos: 85 }));
  assert.ok(retire.includes('backstage') && retire.includes('streamer') && retire.includes('underground') && retire.includes('net_hit'));
  for (const k of ['hall_of_fame', 'mc', 'solo', 'judge_side', 'hometown', 'best_friends', 'office', 'champion_exit', 'teacher', 'almost']) assert.ok(!retire.includes(k), '引退で ' + k + ' は出ない');
  const disband = keysOf(ctx({ reason: 'disband' }));
  assert.ok(disband.includes('solo') && disband.includes('best_friends') && disband.includes('office') && disband.includes('hometown'));
  assert.ok(!disband.includes('backstage') && !disband.includes('judge_side') && !disband.includes('almost'));
  assert.ok(!disband.includes('champion_exit') && keysOf(ctx({ reason: 'disband', won: true, winYear: 4 })).includes('champion_exit'), '王者のまま解散は優勝して解散');
  assert.ok(!keysOf(ctx({ reason: 'full', won: true, winYear: 4 })).includes('champion_exit'));
  assert.ok(keysOf(ctx({ won: true, winYear: 6 })).includes('hall_of_fame') && !keysOf(ctx()).includes('hall_of_fame'));
  assert.ok(!keysOf(ctx({ popularity: 59 })).includes('mc') && keysOf(ctx({ popularity: 60 })).includes('mc'));
  assert.ok(!keysOf(ctx({ popularity: 39 })).includes('supporting') && keysOf(ctx({ popularity: 40 })).includes('supporting'));
  assert.ok(!keysOf(ctx({ abilities: { acting: 59 } })).includes('actor') && keysOf(ctx({ abilities: { acting: 60 } })).includes('actor'));
  assert.ok(keysOf(ctx({ abilities: { structure: 60 } })).includes('writer'));
  assert.ok(!keysOf(ctx({ policyYears: { theater: 2 } })).includes('theater_star') && keysOf(ctx({ policyYears: { theater: 3 } })).includes('theater_star'));
  assert.ok(!keysOf(ctx({ finals: 2 })).includes('judge_side') && keysOf(ctx({ finals: 3 })).includes('judge_side'));
  assert.ok(!keysOf(ctx({ chaos: 69 })).includes('underground') && keysOf(ctx({ chaos: 70 })).includes('underground'));
  assert.ok(!keysOf(ctx({ chaos: 49 })).includes('net_hit') && keysOf(ctx({ chaos: 50 })).includes('net_hit'));
  assert.ok(keysOf(ctx({ abilities: { tsukkomi: 50 } })).includes('teacher') && !keysOf(ctx()).includes('teacher'));
  assert.ok(keysOf(ctx({ abilities: { acting: 50 }, chaos: 40 })).includes('troupe') && !keysOf(ctx({ abilities: { acting: 50 }, chaos: 39 })).includes('troupe'));
  assert.ok(keysOf(ctx({ deep: 2 })).includes('almost') && !keysOf(ctx({ deep: 1 })).includes('almost') && !keysOf(ctx({ deep: 3, won: true, winYear: 5 })).includes('almost'));
  assert.ok(keysOf(ctx({ reason: 'retire', popularity: 25, chaos: 85 })).includes('reunion') && !keysOf(ctx({ reason: 'retire', popularity: 24, chaos: 85 })).includes('reunion'));
  assert.ok(!keysOf(ctx({ reason: 'full', popularity: 80 })).includes('reunion'), '再結成は解散か引退のあと');
});

test('エンディングの重み＝基本×実績の倍率×能力の倍率：能力・人気・縁・早い優勝・持ち味・見た目で上がり、実績が少ないほど会社員へが上がる', () => {
  assert.ok(weightOf(ctx({ popularity: 90 }), 'mc') > weightOf(ctx({ popularity: 60 }), 'mc'));
  assert.ok(weightOf(ctx({ popularity: 60, abilities: { adlib: 90 } }), 'mc') > weightOf(ctx({ popularity: 60 }), 'mc'));
  assert.ok(weightOf(ctx({ won: true, winYear: 3 }), 'hall_of_fame') > weightOf(ctx({ won: true, winYear: 9 }), 'hall_of_fame'));
  assert.ok(weightOf(ctx({ abilities: { structure: 60 }, bonds: Object.assign({}, ctx().bonds, { fudesaka: 80 }) }), 'writer') > weightOf(ctx({ abilities: { structure: 60 } }), 'writer'));
  assert.ok(weightOf(ctx({ chaos: 60, traits: ['night_post'] }), 'net_hit') > weightOf(ctx({ chaos: 60 }), 'net_hit'));
  assert.ok(weightOf(ctx({ abilities: { acting: 60 }, look: 'flashy' }), 'actor') > weightOf(ctx({ abilities: { acting: 60 } }), 'actor'));
  assert.ok(weightOf(ctx({ best: null, bestIndex: -1 }), 'office') > weightOf(ctx({ best: 'final', bestIndex: 6 }), 'office'));
  assert.ok(weightOf(ctx({ popularity: 5 }), 'hometown') > weightOf(ctx({ popularity: 60 }), 'hometown'));
  assert.ok(weightOf(ctx({ chaos: 75, policyYears: { underground: 5 } }), 'underground') > weightOf(ctx({ chaos: 75 }), 'underground'));
  // 重みは base × 倍率の積（倍率がどれも効かなければ base より小さくならない）
  for (const w of plain(EN.weights(ctx()))) assert.ok(w.weight >= config.endings.find((e) => e.key === w.key).base);
  assert.equal(Dopa.rules.endingWeights, EN.weights, 'Dopa.rules.endingWeights と同じもの');
});

test('エンディングの抽選：流れ ending で重みに応じて1つ（同じシードと同じ状態なら同じ。シードが違えば、同じ最後の状態でも別のものになりうる。確定演出はない）', () => {
  const c = ctx({ reason: 'full', popularity: 55, abilities: { acting: 65, structure: 62, adlib: 60 }, chaos: 55, finals: 2, deep: 3, best: 'final', bestIndex: 6 });
  const cands = keysOf(c);
  assert.ok(cands.length >= 6);
  const seen = {};
  for (let seed = 1; seed <= 300; seed += 1) {
    const k = EN.draw(seed, c);
    assert.equal(EN.draw(seed, c), k, '同じシードなら同じ');
    assert.ok(cands.includes(k), '候補の中から');
    seen[k] = (seen[k] || 0) + 1;
  }
  assert.ok(Object.keys(seen).length >= 5, '同じ状態でも、シードが違えば別のもの：' + JSON.stringify(seen));
  // 重みの比におおよそ従う（いちばん重いものがいちばん多い）
  const ws = plain(EN.weights(c)).sort((a, b) => b.weight - a.weight);
  const top = Object.entries(seen).sort((a, b) => b[1] - a[1])[0][0];
  assert.ok([ws[0].key, ws[1].key].includes(top), '重いものが多く出る');
});

test('年末：1〜9年目は「解散する」（2回押し・主ボタンでない・いちばん下でない）と「次の年へ」（主ボタン）。10年目は「その後の人生へ」だけ。優勝した年は王者の知らせ', () => {
  const ye = preset('yearEnd', null);
  const v = ye.view;
  assert.deepEqual(v.actions.map((a) => [a.type, a.label, !!a.confirm, a.primary]), [['disband', '解散する', true, false], ['continue', '次の年へ', false, true]]);
  assert.equal(v.yearEnd.notice.key, 'choose');
  const champ = preset('yearEnd', 'champion').view;
  assert.equal(champ.yearEnd.reach, 'won');
  assert.deepEqual(champ.yearEnd.notice, { key: 'champion', text: config.text.yearEndNote.champion });
  assert.ok(champ.actions.some((a) => a.type === 'disband'), '優勝のあとも続ける／解散を選べる（D-U6 (3)）');
  const last = preset('yearEnd', 'last').view;
  assert.deepEqual(last.actions.map((a) => [a.type, a.label]), [['next', 'その後の人生へ']]);
  assert.equal(last.yearEnd.notice.key, 'last');
});

test('解散：disband でその時点の状態からエンディングへ（ended イベント）→ next で結果 → finish で終わる。10年目の next は満了、引退の事件は年末を通らずエンディングへ', () => {
  const ye = preset('yearEnd', null).state;
  const d = act(Dopa, ye, { type: 'disband' });
  assert.equal(d.state.phase, 'ending');
  assert.equal(d.state.end.reason, 'disband');
  assert.equal(d.state.end.year, ye.year);
  const ended = typed(d.events, 'ended');
  assert.equal(ended.length, 1);
  assert.equal(ended[0].reason, 'disband');
  assert.equal(ended[0].label, '解散');
  assert.equal(ended[0].ending.key, d.state.end.ending);
  assert.equal(plain(d.state.history).length, ye.history.length, '解散の年の年表の行は年末で足してある');
  const v = plain(E.view(d.state));
  assert.equal(v.ending.reason, 'disband');
  assert.equal(v.ending.endedText, ye.year + '年目で解散');
  assert.equal(v.result, null, '結果は result の phase で出す');
  assert.ok(v.ending.lines.length >= 3 && v.ending.lines.every((l) => !/\{\w+\}/.test(l)), '差し込みが残らない');
  assert.ok(v.ending.lines.join('').includes(ye.combo.name), 'コンビ名を差し込む');
  assert.deepEqual(v.actions.map((a) => [a.type, a.label]), [['next', '結果へ']]);
  const r = act(Dopa, d.state, { type: 'next' });
  assert.equal(r.state.phase, 'result');
  const vr = plain(E.view(r.state));
  assert.ok(vr.result && vr.ending, 'result の phase でもエンディングのカードを出す');
  assert.deepEqual(vr.actions.map((a) => a.type), ['finish']);
  const f = act(Dopa, r.state, { type: 'finish' });
  assert.deepEqual(plain(E.actions(f.state)), []);
  assert.equal(plain(E.view(f.state)).result.closed, true);
  // 10年の満了
  const last = preset('yearEnd', 'last').state;
  const n = act(Dopa, last, { type: 'next' });
  assert.equal(n.state.end.reason, 'full');
  assert.equal(plain(E.view(n.state)).ending.endedText, '10年を走りきった');
  // 事件で引退（年末を通らない）
  const inc = preset('incident', 'retire').state;
  const x = act(Dopa, inc, { type: 'next' });
  assert.equal(x.state.phase, 'ending');
  assert.equal(x.state.end.reason, 'retire');
  assert.equal(plain(x.state.history).slice(-1)[0].reach, 'retired');
  assert.ok(['backstage', 'streamer', 'underground', 'net_hit', 'reunion'].includes(x.state.end.ending), x.state.end.ending);
  // 解散は年末でしか出せない
  assert.equal(E.apply(inc, { type: 'disband' }).events[0].type, 'rejected');
  assert.equal(E.apply(last, { type: 'disband' }).events[0].type, 'rejected', '10年目は解散を選べない');
});

test('結果（resultOf と view.result）：実績・称号・コピーの文面（URL・ハッシュタグなし）・解放した芸風・新しく見たエンディングと持ち味。終わるまでは null', () => {
  assert.equal(E.resultOf(preset('yearEnd', 'last').state), null);
  const win = preset('result', 'win');
  const r = win.view.result;
  assert.deepEqual(plain(E.resultOf(win.state)), r);
  assert.equal(r.won, true);
  assert.equal(r.achievement, r.winYear + '年目で優勝');
  assert.ok(['miracle', 'lightning', 'champion'].includes(r.title.key));
  assert.equal(r.ending.key, win.state.end.ending);
  assert.ok(!/https?:|#|www\./.test(r.copyText), 'URL・ハッシュタグなし');
  const lines = r.copyText.split('\n');
  assert.equal(lines.length, 5);
  assert.ok(lines[0].includes('笑い納め杯') && lines[1].startsWith(r.name) && lines[3].includes(r.title.label) && lines[4].includes(r.ending.title));
  // 炎上・引退なしで10年を終えたなら怪演も（小さなボヤは数えない。D-011 (2)・T-416）
  const clean = win.state.history.every((h) => !h.incidents.some((k) => k === 'flame' || k === 'retire'));
  assert.deepEqual(r.unlocked.map((u) => u.key).sort(), (clean ? ['double', 'kaien', 'venom'] : ['double', 'venom']), '決勝に1回（毒舌）・優勝（ダブルボケ）');
  assert.deepEqual(r.newEndings.map((e) => e.key), [r.ending.key], 'はじめて見たエンディング');
  assert.deepEqual(r.newTraits.map((t) => t.key), plain(win.state.traitLog));
  // もう解放した・見たものは「新しく」に出ない（create の unlocked・seenEndings・seenTraits）
  const s2 = plain(win.state);
  s2.unlocked = config.styles.map((x) => x.key);
  s2.seen = { endings: [s2.end.ending], traits: s2.traitLog.slice() };
  const r2 = plain(E.resultOf(s2));
  assert.deepEqual([r2.unlocked, r2.newEndings, r2.newTraits], [[], [], []]);
  // 優勝しないで終わった結果
  const lose = preset('result', null).view.result;
  assert.equal(lose.won, false);
  assert.equal(lose.reason, 'disband');
  assert.equal(lose.achievement, '最高の到達：' + lose.bestLabel);
  assert.ok(lose.finals >= 1 && lose.unlocked.some((u) => u.key === 'venom'));
});

test('create の seenEndings・seenTraits：知らない key は捨て、表の並びにそろえる。traitLog は結成した2人の持ち味から始まり、あとから付いた分を足す', () => {
  const s = E.create({ seed: 3, seenEndings: ['solo', 'nope', 'hall_of_fame'], seenTraits: ['tinder', 42, 'read_room'] });
  assert.deepEqual(plain(s.seen), { endings: ['hall_of_fame', 'solo'], traits: ['read_room', 'tinder'] });
  let st = E.apply(s, { type: 'roll' }).state;
  st = E.apply(st, { type: 'commit' }).state;
  assert.deepEqual(plain(st.traitLog), plain(Dopa.rules.comboTraits(st.combo)));
  const win = preset('result', 'win').state;
  const now = Dopa.rules.comboTraits(win.combo);
  for (const k of now) assert.ok(win.traitLog.includes(k), '今持っている持ち味は図鑑に入る');
});

test('称号（Q-14）：10前後。上から当てはまる最初の1つ（優勝の年・最高の到達・決勝の回数・終わり方・事件なし）', () => {
  assert.ok(config.titles.length >= 9 && config.titles.length <= 14);
  assert.deepEqual(config.titles[config.titles.length - 1].cond, {}, '最後はいつも当てはまる');
  const t = (o) => EN.titleOf(ctx(o)).key;
  assert.equal(t({ won: true, winYear: 10, finals: 3 }), 'miracle');
  assert.equal(t({ won: true, winYear: 3, finals: 1 }), 'lightning');
  assert.equal(t({ won: true, winYear: 6, finals: 4 }), 'champion');
  // 連覇（D-020 (1)・D-021 (3)）：連続で優勝した数の最大が2以上なら、ほかの優勝の称号より先に「{n}連覇」。n を差し込む
  assert.equal(t({ won: true, winYear: 3, finals: 4, wins: 3, bestStreak: 3 }), 'streak');
  assert.equal(EN.titleOf(ctx({ won: true, winYear: 3, finals: 4, wins: 3, bestStreak: 3 })).label, '3連覇');
  assert.equal(t({ won: true, winYear: 3, finals: 4, wins: 2, bestStreak: 1 }), 'lightning', '連続でない2回の優勝は連覇ではない');
  assert.equal(t({ best: 'runnerUp', finals: 4 }), 'one_vote');
  assert.equal(t({ reason: 'retire', finals: 3 }), 'scandal');
  assert.equal(t({ finals: 3, best: 'final' }), 'resident');
  assert.equal(t({ finals: 1, best: 'third' }), 'finalist');
  assert.equal(t({ clean: true, best: 'sf' }), 'clean');
  assert.equal(t({ clean: true, reason: 'disband', year: 6, best: 'sf' }), 'wall', '事件なしでも解散なら品行方正ではない');
  assert.equal(t({ reason: 'disband', year: 3, best: 'qf' }), 'early_split');
  assert.equal(t({ best: 'revival' }), 'wall');
  assert.equal(t({ best: 'qf' }), 'challenger');
  assert.equal(t({ best: 'r2' }), 'traveler');
  assert.equal(t({ best: null, bestIndex: -1 }), 'traveler');
});

test('芸風の解放（企画書2節）：決勝に1回で毒舌、優勝でダブルボケ、事件なしで10年を終えると怪演（解散・引退では解放しない）', () => {
  assert.deepEqual(plain(EN.earnedStyles(ctx())), []);
  assert.deepEqual(plain(EN.earnedStyles(ctx({ finals: 1 }))), ['venom']);
  assert.deepEqual(plain(EN.earnedStyles(ctx({ finals: 2, won: true, winYear: 5 }))), ['venom', 'double']);
  assert.deepEqual(plain(EN.earnedStyles(ctx({ clean: true }))), ['kaien']);
  assert.deepEqual(plain(EN.earnedStyles(ctx({ clean: true, reason: 'disband' }))), []);
  // 実際のプレイの材料：炎上・活動自粛か引退の年があれば clean は false。小さなボヤは数えない（D-011 (2)・T-416）
  const last = preset('ending', null).state;
  const c = plain(EN.context(last));
  assert.equal(c.clean, last.history.every((h) => !h.incidents.some((k) => k === 'flame' || k === 'retire')));
  const withIncidents = (keys) => {
    const s = plain(last);
    s.history = s.history.map((h, i) => Object.assign({}, h, { incidents: i === 3 ? keys : [] }));
    return EN.context(s).clean;
  };
  assert.equal(withIncidents([]), true);
  assert.equal(withIncidents(['small']), true, 'ボヤは事件に数えない（怪演の解放・品行方正の十年）');
  assert.equal(withIncidents(['small', 'small']), true);
  assert.equal(withIncidents(['flame']), false, '炎上・活動自粛は数える');
  assert.equal(withIncidents(['small', 'flame']), false);
  assert.deepEqual(plain(config.endingRules.cleanCounts), ['flame', 'retire']);
  assert.equal(c.finals, last.history.filter((h) => config.finalReaches.includes(h.reach)).length);
});

test('エンディングの view：題名・3〜4行の文（コンビ名などを差し込む）・終わり方・10年の年表の要約。ending と result の phase だけ', () => {
  const p = preset('ending', null);
  const v = p.view.ending;
  const e = config.endings.find((x) => x.key === v.key);
  assert.equal(v.title, e.title);
  assert.equal(v.lines.length, e.lines.length);
  assert.equal(v.name, p.state.combo.name);
  assert.deepEqual(v.summary.map((x) => x.year), plain(p.state.history).map((h) => h.year));
  assert.ok(v.summary.every((x) => x.yearLabel && x.policyLabel && x.reachLabel));
  assert.equal(preset('yearEnd', 'last').view.ending, null);
  const retire = preset('ending', 'retire').view.ending;
  assert.equal(retire.reason, 'retire');
  assert.equal(retire.reasonLabel, '事件で引退');
});
