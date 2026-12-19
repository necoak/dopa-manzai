#!/usr/bin/env node
// ドパ漫 バランス検証（0.2「結成10年物語」）。
//
//   node tools/sim.mjs                 既定の回数で回し、不変条件（企画書15節「バランス設計」）の合否を出す
//   node tools/sim.mjs --n 4000        遊び方ごとのプレイの数
//   node tools/sim.mjs --quick         少ない回数で素早く見る（形の確認用）
//   node tools/sim.mjs --only I1,I3    見たい不変条件だけ出す（測るのは全部）
//
// 終了コード: 0 全部合格 / 1 1つでも不合格（未測定を含む）/ 2 道具の失敗
// 最後の行は「結果: 合格数/全体 合格」（tools/gate.mjs が読む）。
//
// エンジンは src/engine/order.json の順に vm で読み込む（tests/helpers/engine.js と同じ作り）。
// 1プレイを回すのはエンジンの Dopa.sim（docs/api.md 9.5節。T-416 で作る）。
// Dopa.sim がまだないあいだは、I1〜I13 を「未測定」と出し、不合格に数える（backlog T-411 の完了条件7）。
//
// 不変条件の正は docs/game-design.md の「バランス設計」の節。ここに目標を独自に足さない。

import { readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ENGINE_DIR = join(ROOT, 'src', 'engine');
const RECOMMENDED_N = 4000;
const QUICK_N = 300;
const GACHA_N = 20000; // 結成ガチャの参考の表で引く回数

function loadEngine() {
  const sandbox = { console };
  sandbox.globalThis = sandbox;
  const context = vm.createContext(sandbox);
  const order = JSON.parse(readFileSync(join(ENGINE_DIR, 'order.json'), 'utf8'));
  for (const name of order) {
    const file = join(ENGINE_DIR, name);
    vm.runInContext(readFileSync(file, 'utf8'), context, { filename: relative(ROOT, file) });
  }
  if (!sandbox.Dopa) throw new Error('エンジンを読み込んでも globalThis.Dopa がありません');
  return sandbox.Dopa;
}

function parseArgs(argv) {
  const out = { n: RECOMMENDED_N, only: null, quick: false, help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--quick') out.quick = true;
    else if (a === '--n') out.n = Number(argv[(i += 1)]);
    else if (a.startsWith('--n=')) out.n = Number(a.slice(4));
    else if (a === '--only') out.only = String(argv[(i += 1)]).split(',').map((s) => s.trim().toUpperCase());
    else if (a.startsWith('--only=')) out.only = a.slice(7).split(',').map((s) => s.trim().toUpperCase());
    else if (a === '--help' || a === '-h') out.help = true;
    else {
      process.stderr.write('知らない引数: ' + a + '\n');
      process.exit(2);
    }
  }
  if (out.quick) out.n = QUICK_N;
  if (!Number.isFinite(out.n) || out.n < 10) {
    process.stderr.write('--n は10以上の数にしてください\n');
    process.exit(2);
  }
  return out;
}

const opts = parseArgs(process.argv.slice(2));
if (opts.help) {
  process.stdout.write('使い方: node tools/sim.mjs [--n N] [--quick] [--only I1,I2]\n');
  process.exit(0);
}

let Dopa;
try {
  Dopa = loadEngine();
} catch (e) {
  process.stderr.write('エンジンを読み込めません: ' + (e && e.message ? e.message : e) + '\n');
  process.exit(2);
}

const started = Date.now();
const N = opts.n;

// ---------------------------------------------------------------------------
// 不変条件（企画書15節「バランス設計」の表と同じ番号・同じ目標）。
// measure(data) は { ok, actual } を返す。まだ測れないもの（Dopa.sim がない）は null を返し、「未測定」として不合格に数える。
// 遊び方の書いていない条件（I3・I4・I8・I9・I11）は通常・かしこいで測る。I13 は3つの遊び方すべて（Q-22）。
// I12 は かしこい・でたらめ・攻め を同じ数ずつ混ぜた1万回（Q-16）
// ---------------------------------------------------------------------------
const INVARIANTS = [
  { id: 'I1', label: '通常・かしこい：10年以内に優勝する率', target: '20〜35%', task: 'T-416' },
  { id: 'I2', label: '通常・かしこい：決勝に1回以上出る率', target: '55〜80%', task: 'T-416' },
  { id: 'I3', label: '1〜2年目に決勝に出る率（はじめから勝てない）', target: '5%未満', task: 'T-416' },
  { id: 'I4', label: '優勝した年の中央値', target: '6〜8年目', task: 'T-416' },
  { id: 'I5', label: '通常・かしこい：事件で引退する率', target: '3〜10%', task: 'T-416' },
  { id: 'I6', label: '通常・攻め：事件で引退する率（攻めすぎは危ないと分かる）', target: '30%以上', task: 'T-416' },
  { id: 'I7', label: '接待の優勝率は、通常より高い', target: '15pt以上', task: 'T-416' },
  { id: 'I8', label: '縁が効くが支配しない：縁を全員0にしたときと比べた、決勝の平均順位の差', target: '0.5〜2.0位', task: 'T-416' },
  { id: 'I9', label: '決勝の顔ぶれ：前年の決勝に出た組、初の決勝の組', target: '前年の組が平均2〜5組、初の組が平均3組以上', task: 'T-416' },
  { id: 'I10', label: '選び方が効く：かしこい − でたらめ の優勝率', target: '8pt以上', task: 'T-416' },
  { id: 'I11', label: '分かれ道は多すぎない：1年あたりの平均', target: '0.7〜1.3回', task: 'T-416' },
  { id: 'I12', label: 'エンディングがばらける：3つの遊び方を同じ数ずつ混ぜた1万回で、いちばん多いエンディングの割合', target: '25%以下。どのエンディングも0.5%以上', task: 'T-416' },
  { id: 'I13', label: '全員が結果に着く（1〜10年で終わる）', target: '100%', task: 'T-416' },
];

// Dopa.sim（T-416）ができたら、ここで遊び方・モードごとに回して、各条件の measure を足す
const canPlay = !!(Dopa.sim && typeof Dopa.sim.many === 'function');
const results = INVARIANTS.map((inv) => {
  const m = canPlay && typeof inv.measure === 'function' ? inv.measure({ N }) : null;
  if (!m) return { ...inv, ok: false, measured: false, actual: '未測定（' + inv.task + ' で測る）' };
  return { ...inv, ok: !!m.ok, measured: true, actual: m.actual };
});

// ---------------------------------------------------------------------------
// 参考：結成ガチャの分布（不変条件ではない。素質の星・芸風・持ち味・見た目の出方を見る）
// ---------------------------------------------------------------------------
function gachaStats(n) {
  const out = { n, stars: {}, styles: {}, traitCount: {}, gold: 0, looks: {} };
  let state = Dopa.engine.create({ seed: 'sim-gacha', unlocked: Dopa.config.styles.map((s) => s.key) });
  for (let i = 0; i < n; i += 1) {
    state = Dopa.engine.apply(state, { type: 'roll' }).state;
    const c = state.combo;
    out.stars[c.stars] = (out.stars[c.stars] || 0) + 1;
    out.styles[c.style] = (out.styles[c.style] || 0) + 1;
    out.looks[c.look] = (out.looks[c.look] || 0) + 1;
    const traits = c.members.flatMap((m) => m.traits);
    out.traitCount[traits.length] = (out.traitCount[traits.length] || 0) + 1;
    if (traits.some((t) => Dopa.rules.traitOf(t).color === 'gold')) out.gold += 1;
  }
  return out;
}
const gacha = gachaStats(opts.quick ? GACHA_N / 10 : GACHA_N);

// ---------------------------------------------------------------------------
// 参考：1年の流れ（T-412。不変条件ではない）。方針は毎年5つからでたらめ、分かれ道もでたらめ、年末は続ける。
// 操作の選び方はシードから作った別の乱数で、ゲームの乱数の流れは変えない。
// T-413 から、年末ごとにライバルと大会の数（準々決勝を通ったライバル、名前のない組、ライバルの事件、新結成、決勝の顔ぶれ）も数える。
// T-414 から、年末ごとに決勝（10組の点・出番・縁と相性・二つ名・前評判）も数える（finalStats）
// ---------------------------------------------------------------------------
function yearStats(plays) {
  const out = { plays, years: 0, forks: 0, forkYears: [0, 0, 0], incidents: { small: 0, flame: 0, retire: 0 }, retired: 0, reach: {}, ms: 0 };
  const rv = { seasons: 0, passers: 0, fillers: 0, rivals: 0, formed: 0, inc: { small: 0, flame: 0, retire: 0 }, again: 0, first: 0, pairs: 0, winYear: {}, syncFinals: 0, plays: 0, maxBytes: 0 };
  const fs = newFinalStats();
  const t0 = Date.now();
  for (let i = 1; i <= plays; i += 1) {
    let x = (i * 2654435761) >>> 0;
    const pick = (n) => {
      x = (Math.imul(x, 1103515245) + 12345) >>> 0;
      return (x >>> 8) % n;
    };
    let s = Dopa.engine.create({ seed: 'sim-year-' + i });
    s = Dopa.engine.apply(s, { type: 'roll' }).state;
    s = Dopa.engine.apply(s, { type: 'commit' }).state;
    for (;;) {
      const acts = Dopa.engine.actions(s);
      if (!acts.length) break;
      // 年末は続ける（解散は選ばない。1年の流れを10年分数えるため。T-415 で解散を足した）
      let choices = acts.filter((a) => a.type !== 'disband');
      if (acts[0].type === 'policy') {
        // 方針は5つから等しく選び、先輩と飲み歩くなら審査員を12人から選ぶ（操作の数で選ぶと飲み歩くに偏る）
        const keys = [...new Set(acts.map((a) => a.key))];
        const key = keys[pick(keys.length)];
        choices = acts.filter((a) => a.key === key);
      }
      const before = s.phase;
      const prev = s;
      s = Dopa.engine.apply(s, choices[pick(choices.length)]).state;
      if (before !== 'yearEnd' && s.phase === 'yearEnd' && s.season && s.season.final) countFinal(fs, prev, s);
      if (before !== 'yearEnd' && s.phase === 'yearEnd' && s.season && s.season.final) {
        const se = s.season;
        rv.seasons += 1;
        rv.passers += se.entries.filter((e) => e.reach === 'passed').length;
        rv.fillers += se.sf.ranking.filter((x) => x.id.charAt(0) === 'f').length;
        rv.rivals += s.rivals.length;
        rv.formed += se.formed;
        for (const i of se.incidents) rv.inc[i.key] += 1;
        const fins = se.final.finalists.filter((id) => id.charAt(0) === 'r');
        // 決勝に出たライバルの回数（今年の分を含む）は、年末に外れる前の値を見られないので、外れなかった組だけで数える
        for (const id of fins) {
          const r = s.rivals.find((x) => x.id === id);
          if (!r) continue;
          rv.pairs += 1;
          if (r.finals === 1) rv.first += 1;
          else rv.again += 1;
          if (r.sync) rv.syncFinals += 1;
        }
      }
    }
    rv.plays += 1;
    rv.maxBytes = Math.max(rv.maxBytes, JSON.stringify(s).length);
    for (const h of s.history) {
      out.years += 1;
      out.forks += h.forks;
      out.forkYears[Math.min(h.forks, 2)] += 1;
      for (const k of h.incidents) out.incidents[k] += 1;
      out.reach[h.reach] = (out.reach[h.reach] || 0) + 1;
    }
    if (s.end && s.end.reason === 'retire') out.retired += 1;
  }
  out.ms = (Date.now() - t0) / plays;
  out.rivals = rv;
  out.final = fs;
  return out;
}

// ---------------------------------------------------------------------------
// 参考：決勝（T-414。不変条件ではない）。年末に入る直前の state（ライバルが伸びる前）の写しで、決勝を決め直して内訳を見る
// （決勝の乱数は組ごとの流れなので、年末で決まったものと同じ値になる。自分が出ない年は、年末に発表した7人を写して決める）
// ---------------------------------------------------------------------------
function newFinalStats() {
  return { years: 0, sum1: 0, sum3: 0, sum10: 0, scores: 0, at99: 0, at70: 0, mine: 0, mineWon: 0, mineTop: 0, slot1Pen: 0, slot1Rank: 0, slot1Top: 0, slot1Won: 0, affMax: 0, affRawMax: 0, affSum: 0, affN: 0, capped: 0, nick: {}, nickN: 0, favWon: 0, marks: 0, fillers: 0 };
}
function countFinal(fs, prev, after) {
  const c = JSON.parse(JSON.stringify(prev));
  if (!c.panel || c.panelYear !== c.year) {
    c.panel = after.panel.slice();
    c.panelYear = c.year;
  }
  Dopa.final.resolveAll(c);
  const F = c.season.final;
  if (!F || !F.ranking) return;
  fs.years += 1;
  fs.sum1 += F.ranking[0].total;
  fs.sum3 += F.ranking[2].total;
  fs.sum10 += F.ranking[F.ranking.length - 1].total;
  const R = Dopa.rules;
  const cfgF = Dopa.config.final;
  for (const id of F.order) {
    for (const v of F.scores[id].judges) {
      fs.scores += 1;
      if (v >= cfgF.clamp.max) fs.at99 += 1;
      if (v <= cfgF.clamp.min) fs.at70 += 1;
    }
    const br = Dopa.final.breakdown(c, id);
    for (const b of br) {
      const raw = b.parts.style + b.parts.bond + b.parts.chaos;
      fs.affRawMax = Math.max(fs.affRawMax, raw);
      fs.affMax = Math.max(fs.affMax, b.parts.affinity);
      fs.affSum += b.parts.affinity;
      fs.affN += 1;
      if (raw > b.parts.affinity) fs.capped += 1;
    }
    if (id.charAt(0) === 'f') fs.fillers += 1;
    if (id.charAt(0) === 'r') {
      const r = c.rivals.find((x) => x.id === id);
      const n = Dopa.contest.nickname(c, r);
      const k = n ? n.label : '（なし）';
      fs.nick[k] = (fs.nick[k] || 0) + 1;
      fs.nickN += 1;
    }
  }
  const first = F.order[0];
  fs.slot1Pen += Dopa.final.breakdown(c, first).reduce((n, b) => n + b.parts.slot, 0);
  const rank1 = F.ranking.find((x) => x.id === first).rank;
  fs.slot1Rank += rank1;
  if (rank1 <= cfgF.top) fs.slot1Top += 1;
  if (F.winner === first) fs.slot1Won += 1;
  if (F.scores.me) {
    fs.mine += 1;
    if (F.winner === 'me') fs.mineWon += 1;
    if (F.top.indexOf('me') >= 0) fs.mineTop += 1;
  }
  // 前評判の ◎（出来・揺れ・出番を除いた目安の1位）が優勝した率
  const exp = F.finalists.map((id) => ({ id, v: Dopa.final.expectedTotal(c, id) })).sort((a, b) => b.v - a.v);
  fs.marks += 1;
  if (exp[0].id === F.winner) fs.favWon += 1;
  void R;
}
const yearly = yearStats(opts.quick ? 200 : 1000);

// ---------------------------------------------------------------------------
// 参考：エンディングの分布（T-415。不変条件ではない。I12 の測り方は T-416）。遊び方ごとに Dopa.sim.choose で終わりまで回す
// （かしこい・攻めは解散しない、でたらめは年末に「解散する」も等しく選ぶ。でたらめの選び方はシードから作った別の乱数）
// ---------------------------------------------------------------------------
function endingStats(perStrategy) {
  const strategies = ['smart', 'random', 'aggressive'];
  const out = { per: perStrategy, by: {}, reasons: {}, titles: {}, ms: 0 };
  const t0 = Date.now();
  for (const st of strategies) {
    out.by[st] = {};
    out.reasons[st] = {};
    for (let i = 1; i <= perStrategy; i += 1) {
      let x = (i * 2246822519) >>> 0 || 1;
      const pick = (n) => {
        x = (Math.imul(x, 1103515245) + 12345) >>> 0;
        return (x >>> 8) % n;
      };
      let s = Dopa.engine.create({ seed: 'sim-end-' + st + '-' + i });
      s = Dopa.engine.apply(s, { type: 'roll' }).state;
      s = Dopa.engine.apply(s, { type: 'commit' }).state;
      for (let k = 0; k < 3000; k += 1) {
        const a = Dopa.sim.choose(s, st, pick);
        if (!a) break;
        s = Dopa.engine.apply(s, a).state;
      }
      const r = Dopa.engine.resultOf(s);
      if (!r) continue;
      out.by[st][r.ending.key] = (out.by[st][r.ending.key] || 0) + 1;
      out.reasons[st][r.reason] = (out.reasons[st][r.reason] || 0) + 1;
      out.titles[r.title.key] = (out.titles[r.title.key] || 0) + 1;
    }
  }
  out.ms = Date.now() - t0;
  return out;
}
const endingsRef = Dopa.sim && typeof Dopa.sim.choose === 'function' && Dopa.ending ? endingStats(opts.quick ? 100 : 600) : null;
const elapsed = ((Date.now() - started) / 1000).toFixed(1);

// ---------------------------------------------------------------------------
// 出力
// ---------------------------------------------------------------------------
const pct = (v) => (v * 100).toFixed(1) + '%';
function width(text) {
  let w = 0;
  for (const ch of String(text)) w += /[　-鿿＀-｠゠-ヿ]/.test(ch) ? 2 : 1;
  return w;
}
function pad(text, to) {
  return text + ' '.repeat(Math.max(0, to - width(text)));
}
function table(rows, headers) {
  const widths = headers.map((h, i) => Math.max(width(h), ...rows.map((r) => width(String(r[i])))));
  const line = (cells) => '| ' + cells.map((c, i) => pad(String(c), widths[i])).join(' | ') + ' |';
  const sep = '|' + widths.map((w) => '-'.repeat(w + 2)).join('|') + '|';
  return [line(headers), sep].concat(rows.map((r) => line(r))).join('\n');
}

process.stdout.write('ドパ漫 バランス検証（遊び方ごと ' + N + 'プレイ／' + elapsed + '秒）\n\n');
if (!canPlay) process.stdout.write('注意: エンジンに1プレイを回す入口（Dopa.sim。docs/api.md 9.5節）がまだないので、不変条件はどれも測っていません（T-416 で測る）。未測定は不合格に数えます。\n\n');
else if (N < RECOMMENDED_N) process.stdout.write('注意: プレイの数が ' + N + ' なので、率は当てになりません（既定の ' + RECOMMENDED_N + ' 以上で測ってください）。\n\n');

const shown = opts.only ? results.filter((r) => opts.only.includes(r.id)) : results;
process.stdout.write(table(shown.map((r) => [r.id, r.label, r.target, r.actual, r.ok ? '合格' : r.measured ? '不合格' : '未測定']), ['番号', '不変条件', '目標', '実測', '判定']) + '\n\n');

process.stdout.write('## 参考：結成ガチャ（' + gacha.n + '回。解放した芸風6つ。不変条件ではない）\n\n');
const label = (list, key) => (list.find((x) => x.key === key) || { label: key }).label;
const rows = [];
for (const s of [5, 4, 3, 2, 1]) rows.push(['素質の星', '★' + s, pct((gacha.stars[s] || 0) / gacha.n)]);
for (const st of Dopa.config.styles) rows.push(['芸風', st.label, pct((gacha.styles[st.key] || 0) / gacha.n)]);
for (const n of [0, 1, 2, 3, 4]) rows.push(['持ち味の数（2人ぶん）', n + '個', pct((gacha.traitCount[n] || 0) / gacha.n)]);
rows.push(['金の持ち味', '1つ以上', pct(gacha.gold / gacha.n)]);
for (const l of Dopa.config.gauges.looks) rows.push(['コンビの見た目', label(Dopa.config.gauges.looks, l.key), pct((gacha.looks[l.key] || 0) / gacha.n)]);
process.stdout.write(table(rows, ['項目', '値', '割合']) + '\n\n');

process.stdout.write('## 参考：1年の流れ（' + yearly.plays + 'プレイ・' + yearly.years + '年。方針と分かれ道はでたらめ。不変条件ではない）\n\n');
const yrows = [];
yrows.push(['分かれ道', '1年あたりの平均', (yearly.forks / yearly.years).toFixed(2) + '回']);
for (const n of [0, 1, 2]) yrows.push(['分かれ道', n + '回の年', pct(yearly.forkYears[n] / yearly.years)]);
for (const sev of Dopa.config.incidents.severities) yrows.push(['事件', sev.label + '（1年あたり）', pct(yearly.incidents[sev.key] / yearly.years)]);
yrows.push(['終わり方', '事件で引退したプレイ', pct(yearly.retired / yearly.plays)]);
for (const [k, label] of Object.entries(Dopa.config.text.reach)) if (yearly.reach[k]) yrows.push(['その年の到達', label, pct(yearly.reach[k] / yearly.years)]);
yrows.push(['計算時間', '1プレイ（10年）の平均', yearly.ms.toFixed(1) + 'ms']);
process.stdout.write(table(yrows, ['項目', '値', '割合']) + '\n\n');

// 参考：ライバルと大会（T-413。不変条件ではない。I9 の測り方は T-416）
const rs = yearly.rivals;
if (rs.seasons) {
  const per = (v) => (v / rs.seasons).toFixed(2);
  const rrows = [];
  rrows.push(['ライバル', '年末のライバルの数（平均）', per(rs.rivals) + '組']);
  rrows.push(['ライバル', '新結成（1年あたり）', per(rs.formed) + '組']);
  for (const sev of Dopa.config.incidents.severities) rrows.push(['ライバルの事件', sev.label + '（1年あたり）', per(rs.inc[sev.key]) + '組']);
  rrows.push(['大会', '準々決勝を通ったライバル（1年あたり）', per(rs.passers) + '組']);
  rrows.push(['大会', '準決勝の名前のない組（1年あたり）', per(rs.fillers) + '組']);
  if (rs.pairs) rrows.push(['決勝', '決勝に出たライバルのうち初の決勝（優勝した組を除く）', pct(rs.first / rs.pairs)]);
  rrows.push(['決勝', '同期が決勝に出た年', pct(rs.syncFinals / rs.seasons)]);
  rrows.push(['大きさ', '終わったときの state（JSON）の最大', (rs.maxBytes / 1024).toFixed(1) + 'KB']);
  process.stdout.write('## 参考：ライバルと大会（' + rs.seasons + '年）\n\n' + table(rrows, ['項目', '値', '数']) + '\n\n');
}

// 参考：決勝（T-414。不変条件ではない。I1・I8 などの測り方は T-416）
const fz = yearly.final;
if (fz.years) {
  const per = (v) => (v / fz.years).toFixed(1);
  const frows = [];
  frows.push(['決勝の点', '1位の合計の平均（7人）', per(fz.sum1) + '点']);
  frows.push(['決勝の点', '3位の合計の平均', per(fz.sum3) + '点']);
  frows.push(['決勝の点', '10位の合計の平均', per(fz.sum10) + '点']);
  frows.push(['決勝の点', '1人の点が上限（' + Dopa.config.final.clamp.max + '）に当たった割合', pct(fz.at99 / fz.scores)]);
  frows.push(['決勝の点', '1人の点が下限（' + Dopa.config.final.clamp.min + '）に当たった割合', pct(fz.at70 / fz.scores)]);
  frows.push(['自分', '決勝に出た年（でたらめな遊び方）', fz.mine + '年']);
  if (fz.mine) {
    frows.push(['自分', '決勝に出た年に優勝する率', pct(fz.mineWon / fz.mine)]);
    frows.push(['自分', '決勝に出た年に最終決戦に残る率', pct(fz.mineTop / fz.mine)]);
  }
  frows.push(['出番', '1番目の組の出番の不利（7人の合計の平均）', per(fz.slot1Pen) + '点']);
  frows.push(['出番', '1番目の組の決勝の平均順位（10組の平均は5.5位）', (fz.slot1Rank / fz.years).toFixed(2) + '位']);
  frows.push(['出番', '1番目の組が最終決戦に残る率（3/10＝30%）', pct(fz.slot1Top / fz.years)]);
  frows.push(['出番', '1番目の組が優勝する率（1/10＝10%）', pct(fz.slot1Won / fz.years)]);
  frows.push(['縁と相性', '1人あたりの最大（芸風の相性＋縁＋破天荒の相性。上限 ' + Dopa.config.final.affinityMax + ' で切ったあと）', '+' + fz.affMax.toFixed(2)]);
  frows.push(['縁と相性', '1人あたりの最大（上限で切る前）', '+' + fz.affRawMax.toFixed(2)]);
  frows.push(['縁と相性', '1人あたりの平均', (fz.affSum / fz.affN >= 0 ? '+' : '') + (fz.affSum / fz.affN).toFixed(2)]);
  frows.push(['縁と相性', '上限で切った割合', pct(fz.capped / fz.affN)]);
  frows.push(['前評判', '目安の1位（◎）が優勝した率', pct(fz.favWon / fz.marks)]);
  frows.push(['顔ぶれ', '名前のない組が決勝に残った数（1年あたり）', (fz.fillers / fz.years).toFixed(2) + '組']);
  for (const [k, v] of Object.entries(fz.nick).sort((a, b) => b[1] - a[1])) frows.push(['二つ名（決勝のライバル）', k, pct(v / fz.nickN)]);
  process.stdout.write('## 参考：決勝（' + fz.years + '年。方針と分かれ道はでたらめ）\n\n' + table(frows, ['項目', '値', '数']) + '\n\n');
}

// 参考：エンディングの分布（T-415。I12 の目安：混ぜたときにいちばん多いものが25%以下、どれも0.5%以上）
if (endingsRef) {
  const er = endingsRef;
  const sts = ['smart', 'random', 'aggressive'];
  const all = er.per * sts.length;
  const erows = [];
  for (const e of Dopa.config.endings) {
    const n = sts.reduce((t, st) => t + (er.by[st][e.key] || 0), 0);
    erows.push([e.title + (e.added ? '（足した）' : ''), pct(n / all), ...sts.map((st) => pct((er.by[st][e.key] || 0) / er.per))]);
  }
  for (const k of ['full', 'disband', 'retire']) erows.push(['（終わり方）' + Dopa.config.text.endReasons[k], pct(sts.reduce((t, st) => t + (er.reasons[st][k] || 0), 0) / all), ...sts.map((st) => pct((er.reasons[st][k] || 0) / er.per))]);
  process.stdout.write('## 参考：エンディングの分布（遊び方ごと ' + er.per + 'プレイ・' + (er.ms / 1000).toFixed(1) + '秒。不変条件ではない。I12 は T-416 で測る）\n\n' + table(erows, ['エンディング', '3つを混ぜた', 'かしこい', 'でたらめ', '攻め']) + '\n\n');
  const trows = Dopa.config.titles.map((t) => [t.label, t.note, pct((er.titles[t.key] || 0) / all)]);
  process.stdout.write('## 参考：称号の分布（3つの遊び方を混ぜた ' + all + 'プレイ）\n\n' + table(trows, ['称号', '条件', '割合']) + '\n\n');
}

const passed = results.filter((r) => r.ok).length;
process.stdout.write('結果: ' + passed + '/' + results.length + ' 合格\n');
process.exit(passed === results.length ? 0 : 1);
