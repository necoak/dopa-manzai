#!/usr/bin/env node
// ドパ漫 バランス検証（0.2「結成10年物語」）。
//
//   node tools/sim.mjs                 既定の回数で回し、不変条件（企画書15節「バランス設計」）の合否を出す
//   node tools/sim.mjs --n 4000        遊び方ごとのプレイの数（I12 は3つの遊び方を同じ数ずつ混ぜた1万回。n が足りなければ n ずつ）
//   node tools/sim.mjs --quick         少ない回数で素早く見る（形の確認用）
//   node tools/sim.mjs --only I1,I3    見たい不変条件だけ出す（測るのは全部）
//   node tools/sim.mjs --seed 50001    プレイのシードの始まり（既定 1。別のシードで測り直すとき）
//   node tools/sim.mjs --workers 4     並べて回す数（既定は CPU の数、最大8。1 なら並べない）
//
// 終了コード: 0 全部合格 / 1 1つでも不合格 / 2 道具の失敗
// 最後の行は「結果: 合格数/全体 合格」（tools/gate.mjs が読む）。
//
// エンジンは src/engine/order.json の順に vm で読み込む（tests/helpers/engine.js と同じ作り）。
// 1プレイを回すのはエンジンの Dopa.sim.playOne（docs/api.md 9.5節。T-416）。ここは回す数を決め、要約を Dopa.sim.stats で集めて表にするだけ。
// 遊び方の書いていない条件（I3・I4・I8・I9・I11）は通常・かしこいで測る。I13 は3つの遊び方すべて（Q-22）。
// I12 は かしこい・でたらめ・攻め を同じ数ずつ混ぜた1万回（Q-16。遊び方ごとのプレイの前から 3334 回ずつ）。
// I2 は 5〜10年目に大会に出た年のうち決勝に進んだ年の割合、I8 は自分の縁だけを0にしたときとの差（D-014 (1)(2)）。
//
// 不変条件の正は docs/game-design.md の「バランス設計」の節。ここに目標を独自に足さない。

import { readFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';

const SELF = fileURLToPath(import.meta.url);
const ROOT = resolve(dirname(SELF), '..');
const ENGINE_DIR = join(ROOT, 'src', 'engine');
const RECOMMENDED_N = 4000;
const QUICK_N = 300;
const MIX_TOTAL = 10000; // I12：3つの遊び方を同じ数ずつ混ぜた1万回（Q-16）
const GACHA_N = 20000; // 結成ガチャの参考の表で引く回数
const CHUNK = 250; // worker に1回で渡すプレイの数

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

let Dopa;
let opts;

if (!isMainThread) {
  // 並べて回す側：渡された { id, n, mode, strategy, bondsOff, seedFrom } を Dopa.sim.many で回して要約を返す
  const D = loadEngine();
  parentPort.on('message', (job) => {
    if (!job) {
      parentPort.close();
      return;
    }
    try {
      parentPort.postMessage({ id: job.id, rows: D.sim.many(job) });
    } catch (e) {
      parentPort.postMessage({ id: job.id, error: String((e && e.stack) || e) });
    }
  });
} else {
  main().catch((e) => {
    process.stderr.write('道具の失敗: ' + ((e && e.stack) || e) + '\n');
    process.exit(2);
  });
}

function parseArgs(argv) {
  const out = { n: RECOMMENDED_N, only: null, quick: false, help: false, seed: 1, workers: Math.min(8, cpus().length || 1) };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--quick') out.quick = true;
    else if (a === '--n') out.n = Number(argv[(i += 1)]);
    else if (a.startsWith('--n=')) out.n = Number(a.slice(4));
    else if (a === '--seed') out.seed = Number(argv[(i += 1)]);
    else if (a.startsWith('--seed=')) out.seed = Number(a.slice(7));
    else if (a === '--workers') out.workers = Number(argv[(i += 1)]);
    else if (a.startsWith('--workers=')) out.workers = Number(a.slice(10));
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
  if (!Number.isInteger(out.seed)) {
    process.stderr.write('--seed は整数にしてください\n');
    process.exit(2);
  }
  if (!Number.isInteger(out.workers) || out.workers < 1) out.workers = 1;
  return out;
}

// 遊び方・モードごとのプレイを worker に分けて回す。jobs：[{ key, n, mode, strategy, bondsOff, seedFrom }] → { key: [summary] }
async function runAll(jobs, workers) {
  const pieces = [];
  for (const j of jobs) for (let k = 0; k < j.n; k += CHUNK) pieces.push({ key: j.key, id: pieces.length, n: Math.min(CHUNK, j.n - k), mode: j.mode, strategy: j.strategy, bondsOff: !!j.bondsOff, seedFrom: j.seedFrom + k });
  const got = new Array(pieces.length);
  if (workers <= 1) {
    for (const p of pieces) got[p.id] = Dopa.sim.many(p);
  } else {
    await new Promise((done, fail) => {
      let next = 0;
      let left = pieces.length;
      const pool = [];
      const feed = (w) => {
        if (next < pieces.length) w.postMessage(pieces[next++]);
        else w.postMessage(null);
      };
      for (let i = 0; i < Math.min(workers, pieces.length); i += 1) {
        const w = new Worker(SELF);
        pool.push(w);
        w.on('message', (m) => {
          if (m.error) {
            for (const x of pool) x.terminate();
            fail(new Error(m.error));
            return;
          }
          got[m.id] = m.rows;
          left -= 1;
          if (left === 0) done();
          feed(w);
        });
        w.on('error', (e) => {
          for (const x of pool) x.terminate();
          fail(e);
        });
        feed(w);
      }
    });
  }
  const out = {};
  for (const j of jobs) out[j.key] = [];
  for (const p of pieces) for (const r of got[p.id]) out[p.key].push(r);
  return out;
}

async function main() {
opts = parseArgs(process.argv.slice(2));
if (opts.help) {
  process.stdout.write('使い方: node tools/sim.mjs [--n N] [--quick] [--only I1,I2] [--seed S] [--workers W]\n');
  process.exit(0);
}

try {
  Dopa = loadEngine();
} catch (e) {
  process.stderr.write('エンジンを読み込めません: ' + (e && e.message ? e.message : e) + '\n');
  process.exit(2);
}
if (!Dopa.sim || typeof Dopa.sim.many !== 'function' || typeof Dopa.sim.stats !== 'function') {
  process.stderr.write('エンジンに Dopa.sim.many・stats がありません（docs/api.md 9.5節）\n');
  process.exit(2);
}

const started = Date.now();
const N = opts.n;
const S0 = opts.seed;
const mixPer = Math.min(N, Math.ceil(MIX_TOTAL / 3));

// ---------------------------------------------------------------------------
// 回すもの。かしこい（通常・接待・縁なし）、でたらめ、攻め。縁なしは かしこい・通常 と同じシード（I8 は同じシードで比べる）
// ---------------------------------------------------------------------------
const JOBS = [
  { key: 'smart', n: N, mode: 'normal', strategy: 'smart', seedFrom: S0 },
  { key: 'random', n: N, mode: 'normal', strategy: 'random', seedFrom: S0 },
  { key: 'aggressive', n: N, mode: 'normal', strategy: 'aggressive', seedFrom: S0 },
  { key: 'easy', n: N, mode: 'easy', strategy: 'smart', seedFrom: S0 },
  { key: 'bondsOff', n: N, mode: 'normal', strategy: 'smart', bondsOff: true, seedFrom: S0 },
];
const runs = await runAll(JOBS, opts.workers);
const playSec = (Date.now() - started) / 1000;
const ST = {};
for (const j of JOBS) ST[j.key] = Dopa.sim.stats(runs[j.key]);
const mixRows = [].concat(runs.smart.slice(0, mixPer), runs.random.slice(0, mixPer), runs.aggressive.slice(0, mixPer));
const MIX = Dopa.sim.stats(mixRows);

// I8：同じシードの組で、自分が決勝に出た年の順位を比べる（縁なし − 縁あり。正なら縁で順位が上がっている）
function pairedRank() {
  const a = [];
  const b = [];
  for (let i = 0; i < N; i += 1) {
    for (const f of runs.smart[i].myFinals) a.push(f.rank);
    for (const f of runs.bondsOff[i].myFinals) b.push(f.rank);
  }
  const mean = (l) => (l.length ? l.reduce((t, v) => t + v, 0) / l.length : null);
  return { on: mean(a), off: mean(b), nOn: a.length, nOff: b.length };
}
const I8 = pairedRank();

const pct = (v) => (v === null || v === undefined ? '—' : (v * 100).toFixed(1) + '%');
const num = (v, d) => (v === null || v === undefined ? '—' : v.toFixed(d === undefined ? 2 : d));
const inRange = (v, lo, hi) => v !== null && v !== undefined && v >= lo && v <= hi;

// ---------------------------------------------------------------------------
// 不変条件（企画書15節「バランス設計」の表と同じ番号・同じ目標）。measure() は { ok, actual } を返す
// ---------------------------------------------------------------------------
const INVARIANTS = [
  { id: 'I1', label: '通常・かしこい：10年以内に優勝する率', target: '20〜40%', measure: () => ({ ok: inRange(ST.smart.winRate, 0.2, 0.4), actual: pct(ST.smart.winRate) }) },
  {
    id: 'I2',
    label: '通常・かしこい：' + Dopa.config.simPlay.finalShareYears.from + '〜' + Dopa.config.simPlay.finalShareYears.to + '年目、大会に出た年のうち決勝に進んだ年の割合',
    target: '35〜60%',
    measure: () => ({ ok: inRange(ST.smart.finalShare, 0.35, 0.6), actual: pct(ST.smart.finalShare) + '（' + ST.smart.contestFinals + '/' + ST.smart.contestYears + '年）' }),
  },
  { id: 'I3', label: '1〜2年目に決勝に出る率（はじめから勝てない）', target: '5%未満', measure: () => ({ ok: ST.smart.earlyFinalRate < 0.05, actual: pct(ST.smart.earlyFinalRate) }) },
  { id: 'I4', label: '優勝した年の中央値', target: '6〜9年目', measure: () => ({ ok: inRange(ST.smart.winYearMedian, 6, 9), actual: ST.smart.winYearMedian === null ? '優勝なし' : ST.smart.winYearMedian + '年目' }) },
  { id: 'I5', label: '通常・かしこい：事件で引退する率', target: '3〜10%', measure: () => ({ ok: inRange(ST.smart.retireRate, 0.03, 0.1), actual: pct(ST.smart.retireRate) }) },
  { id: 'I6', label: '通常・攻め：事件で引退する率（攻めすぎは危ないと分かる）', target: '30%以上', measure: () => ({ ok: ST.aggressive.retireRate >= 0.3, actual: pct(ST.aggressive.retireRate) }) },
  {
    id: 'I7',
    label: '接待の優勝率は、通常より高い（かしこい）',
    target: '15pt以上',
    measure: () => {
      const d = ST.easy.winRate - ST.smart.winRate;
      return { ok: d >= 0.15, actual: '+' + (d * 100).toFixed(1) + 'pt（接待 ' + pct(ST.easy.winRate) + '）' };
    },
  },
  {
    id: 'I8',
    label: '縁が効くが支配しない：自分の縁だけを0にしたときと比べた、決勝の平均順位の差（D-014 (2)）',
    target: '0.5〜2.0位',
    measure: () => {
      if (I8.on === null || I8.off === null) return { ok: false, actual: '決勝なし' };
      const d = I8.off - I8.on;
      return { ok: inRange(d, 0.5, 2.0), actual: num(d) + '位（縁あり ' + num(I8.on) + '位・' + I8.nOn + '回／縁なし ' + num(I8.off) + '位・' + I8.nOff + '回）' };
    },
  },
  {
    id: 'I9',
    label: '決勝の顔ぶれ：前年の決勝に出た組、初の決勝の組（2年目から）',
    target: '前年の組が平均2〜5組、初の組が平均3組以上',
    measure: () => ({ ok: inRange(ST.smart.lineupPrev, 2, 5) && ST.smart.lineupFirst >= 3, actual: '前年 ' + num(ST.smart.lineupPrev) + '組・初 ' + num(ST.smart.lineupFirst) + '組' }),
  },
  {
    id: 'I10',
    label: '選び方が効く：かしこい − でたらめ の優勝率',
    target: '8pt以上',
    measure: () => {
      const d = ST.smart.winRate - ST.random.winRate;
      return { ok: d >= 0.08, actual: (d >= 0 ? '+' : '') + (d * 100).toFixed(1) + 'pt（でたらめ ' + pct(ST.random.winRate) + '）' };
    },
  },
  { id: 'I11', label: '分かれ道は多すぎない：1年あたりの平均', target: '0.7〜1.3回', measure: () => ({ ok: inRange(ST.smart.forksPerYear, 0.7, 1.3), actual: num(ST.smart.forksPerYear) + '回' }) },
  {
    id: 'I12',
    label: 'エンディングがばらける：3つの遊び方を同じ数ずつ混ぜた1万回で、いちばん多いエンディングの割合',
    target: '25%以下。どのエンディングも0.5%以上',
    measure: () => {
      const shares = Dopa.config.endings.map((e) => ({ e, v: (MIX.endings[e.key] || 0) / MIX.n }));
      const top = shares.reduce((a, b) => (b.v > a.v ? b : a));
      const low = shares.reduce((a, b) => (b.v < a.v ? b : a));
      return { ok: top.v <= 0.25 && low.v >= 0.005, actual: 'いちばん多い ' + top.e.title + ' ' + pct(top.v) + '・いちばん少ない ' + low.e.title + ' ' + pct(low.v) + '（' + MIX.n + '回）' };
    },
  },
  {
    id: 'I13',
    label: '全員が結果に着く（1〜10年で終わる）',
    target: '100%',
    measure: () => {
      const all = ['smart', 'random', 'aggressive', 'easy', 'bondsOff'];
      const ok = all.every((k) => ST[k].doneRate === 1);
      return { ok, actual: 'かしこい ' + pct(ST.smart.doneRate) + '・でたらめ ' + pct(ST.random.doneRate) + '・攻め ' + pct(ST.aggressive.doneRate) + (ok ? '' : '・接待 ' + pct(ST.easy.doneRate) + '・縁なし ' + pct(ST.bondsOff.doneRate)) };
    },
  },
];
const results = INVARIANTS.map((inv) => {
  const m = inv.measure();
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
  return { years: 0, sum1: 0, sum3: 0, sum10: 0, scores: 0, at99: 0, at70: 0, mine: 0, mineWon: 0, mineTop: 0, slot1Pen: 0, slot1Rank: 0, slot1Top: 0, slot1Won: 0, affMax: 0, affRawMax: 0, affSum: 0, affN: 0, capped: 0, nick: {}, nickN: 0, sameUpper: 0, favWon: 0, marks: 0, fillers: 0 };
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
      // 決勝の10組で同じ二つ名を2組までにしたあとの二つ名（D-016 の追加 (b)）
      const n = Dopa.final.nicknames(c)[id];
      const k = n ? n.label : '（なし）';
      fs.nick[k] = (fs.nick[k] || 0) + 1;
      fs.nickN += 1;
    }
  }
  // 決勝の10組（自分を含む）で、上の語がほかの組と同じ組の数（D-016 の追加 (a)）
  const ups = Dopa.config.names.upper;
  const upperOf = (name) => {
    let best = '';
    for (const u of ups) if (name.indexOf(u) === 0 && u.length > best.length) best = u;
    return best;
  };
  const uc = {};
  const uppers = F.order.filter((id) => id.charAt(0) !== 'f').map((id) => upperOf(id === 'me' ? c.combo.name : c.rivals.find((x) => x.id === id).name));
  for (const u of uppers) uc[u] = (uc[u] || 0) + 1;
  for (const u of uppers) if (uc[u] > 1) fs.sameUpper += 1;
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
const elapsed = ((Date.now() - started) / 1000).toFixed(1);

// ---------------------------------------------------------------------------
// 出力
// ---------------------------------------------------------------------------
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

process.stdout.write('ドパ漫 バランス検証（遊び方ごと ' + N + 'プレイ・シード ' + S0 + '〜／' + elapsed + '秒。うちプレイ ' + playSec.toFixed(1) + '秒・' + opts.workers + '並び）\n\n');
if (N < RECOMMENDED_N) process.stdout.write('注意: プレイの数が ' + N + ' なので、率は当てになりません（既定の ' + RECOMMENDED_N + ' 以上で測ってください）。I12 は ' + MIX.n + '回で測った。\n\n');

const shown = opts.only ? results.filter((r) => opts.only.includes(r.id)) : results;
process.stdout.write(table(shown.map((r) => [r.id, r.label, r.target, r.actual, r.ok ? '合格' : r.measured ? '不合格' : '未測定']), ['番号', '不変条件', '目標', '実測', '判定']) + '\n\n');

// 遊び方ごとの主な数（不変条件の元の数）
{
  const cols = [['smart', 'かしこい'], ['random', 'でたらめ'], ['aggressive', '攻め'], ['easy', '接待・かしこい'], ['bondsOff', '縁なし・かしこい']];
  const rows = [
    ['優勝する率', (s) => pct(s.winRate)],
    ['5〜10年目、大会に出た年のうち決勝に進んだ年の割合（I2）', (s) => pct(s.finalShare)],
    ['（参考）決勝に1回以上出る率（D-014 (1) で I2 から移した）', (s) => pct(s.finalRate)],
    ['1〜2年目に決勝に出る率', (s) => pct(s.earlyFinalRate)],
    ['優勝した年の中央値', (s) => (s.winYearMedian === null ? '—' : s.winYearMedian + '年目')],
    ['優勝した年（1〜5年目／6〜8年目／9〜10年目）', (s) => (s.winYears.length ? [[1, 5], [6, 8], [9, 10]].map(([a, b]) => pct(s.winYears.filter((y) => y >= a && y <= b).length / s.winYears.length)).join('／') : '—')],
    ['事件で引退する率', (s) => pct(s.retireRate)],
    ['分かれ道（1年あたり）', (s) => num(s.forksPerYear) + '回'],
    ['自分が決勝に出た年', (s) => s.myFinals + '年'],
    ['決勝に出た年の平均順位', (s) => num(s.myFinalRank) + '位'],
    ['決勝に出た年に優勝する率', (s) => pct(s.myFinalWinRate)],
    ['敗者復活戦を勝つ率', (s) => (s.revivalTries ? pct(s.revivalWins / s.revivalTries) + '（' + s.revivalWins + '/' + s.revivalTries + '）' : '—')],
    ['結果に着いた率', (s) => pct(s.doneRate)],
    // D-020 (1)・(5)：優勝の回数と連覇、所持金
    ['優勝の回数（優勝した組の平均／最大）', (s) => (s.winsMean === null ? '—' : num(s.winsMean) + '回／' + s.winsMax + '回')],
    ['優勝の回数の分布（0回／1回／2回／3回以上）', (s) => [0, 1, 2].map((k) => pct((s.winsDist[k] || 0) / s.n)).concat([pct(Object.keys(s.winsDist).filter((k) => Number(k) >= 3).reduce((t, k) => t + s.winsDist[k], 0) / s.n)]).join('／')],
    ['連覇（2連覇以上の率／最大）', (s) => pct(s.streakRate) + '／' + s.streakMax + '連覇'],
    ['終わったときの所持金（平均／中央値）', (s) => num(s.moneyMean, 0) + '万円／' + num(s.moneyMedian, 0) + '万円'],
    ['終わったときの所持金（最小／下10%／上10%／最大）', (s) => [s.moneyMin, s.moneyP10, s.moneyP90, s.moneyMax].map((v) => v + '万円').join('／')],
    ['バイト漬けの月がある率／1プレイの平均の月数', (s) => pct(s.brokeRate) + '／' + num(s.brokeMonthsMean, 1) + 'か月'],
  ];
  process.stdout.write('## 遊び方ごとの数（通常のモード。接待・縁なしは かしこい と同じシード）\n\n' + table(rows.map(([l, f]) => [l, ...cols.map(([k]) => f(ST[k]))]), ['項目', ...cols.map((c) => c[1])]) + '\n\n');
}

// 見込み（Q-18・D-014 (4)）：年のはじめの「3回戦まで通る見込み」の段ごとの、実際に3回戦を通った率（大会に出た年）
{
  const cols = [['smart', 'かしこい'], ['random', 'でたらめ'], ['aggressive', '攻め'], ['easy', '接待・かしこい']];
  const rows = Dopa.config.outlook.levels.map((lv) => {
    const cell = (k) => {
      const o = ST[k].outlookPass[lv.key];
      return o.n ? pct(o.passed / o.n) + '（' + o.n + '年）' : '—';
    };
    const all = cols.reduce((t, [k]) => ({ n: t.n + ST[k].outlookPass[lv.key].n, passed: t.passed + ST[k].outlookPass[lv.key].passed }), { n: 0, passed: 0 });
    return [lv.label + '（p ≥ ' + lv.min + '）', all.n ? pct(all.passed / all.n) + '（' + all.n + '年）' : '—', ...cols.map(([k]) => cell(k))];
  });
  process.stdout.write('## 見込みと実際（Q-18・D-014 (4)。目安：厳しい は通過30%未満、高い は80%以上）\n\n' + table(rows, ['見込み', '4つを合わせた', ...cols.map((c) => c[1])]) + '\n\n');
}

// 決勝の点（D-010 (1)。目安：上限99に当たる点が5%以下、1位と10位の差が7人の合計で平均40点以上）と、1位と3位の差の分布
{
  const cols = [['smart', 'かしこい'], ['random', 'でたらめ'], ['aggressive', '攻め']];
  const rows = [
    ['審査員1人の点が上限（' + Dopa.config.final.clamp.max + '）に当たった割合（目安5%以下）', (s) => pct(s.atMaxRate)],
    ['審査員1人の点が下限（' + Dopa.config.final.clamp.min + '）に当たった割合', (s) => pct(s.atMinRate)],
    ['1位と10位の差（7人の合計の平均。目安40点以上）', (s) => num(s.gap1to10, 1) + '点'],
    ['1位と3位の差（平均）', (s) => num(s.gap1to3, 1) + '点'],
    ['1位と3位の差（中央値）', (s) => num(s.gap1to3Median, 1) + '点'],
  ];
  const buckets = [[0, 0], [1, 2], [3, 5], [6, 10], [11, 20], [21, 40], [41, 9999]];
  for (const [lo, hi] of buckets) {
    const name = hi === lo ? lo + '点（同点）' : hi > 999 ? lo + '点以上' : lo + '〜' + hi + '点';
    rows.push(['1位と3位の差が ' + name, (s) => pct(s.gaps1to3.filter((g) => g >= lo && g <= hi).length / Math.max(1, s.gaps1to3.length))]);
  }
  rows.push(['決勝の顔ぶれ：前年の決勝に出た組（平均。2年目から）', (s) => num(s.lineupPrev) + '組']);
  rows.push(['決勝の顔ぶれ：初の決勝の組（平均）', (s) => num(s.lineupFirst) + '組']);
  process.stdout.write('## 決勝の点と顔ぶれ（D-010 (1)・D-008 (6)。その年の10組すべての点）\n\n' + table(rows.map(([l, f]) => [l, ...cols.map(([k]) => f(ST[k]))]), ['項目', ...cols.map((c) => c[1])]) + '\n\n');
}

// 敗者復活戦（D-009 (1)）：そのときの人気ごとの勝率（かしこい・でたらめ・攻めを合わせる）
{
  const all = [].concat(ST.smart.revival, ST.random.revival, ST.aggressive.revival);
  const bands = [[0, 19], [20, 39], [40, 59], [60, 79], [80, 100]];
  const rows = bands.map(([lo, hi]) => {
    const l = all.filter((v) => v.popularity >= lo && v.popularity <= hi);
    const w = l.filter((v) => v.won).length;
    return ['人気 ' + lo + '〜' + hi, l.length + '回', l.length ? pct(w / l.length) : '—'];
  });
  const w = all.filter((v) => v.won).length;
  rows.push(['合計', all.length + '回', all.length ? pct(w / all.length) : '—']);
  rows.push(['（参考）出る組の数で等しく分けたとき', '', pct(1 / (Dopa.config.stages.revival.to - Dopa.config.stages.revival.from + 1))]);
  process.stdout.write('## 敗者復活戦（D-009 (1)。自分が10〜20位で出た年。3つの遊び方を合わせる）\n\n' + table(rows, ['そのときの人気', '出た', '勝った率']) + '\n\n');
}

// エンディングの分布（I12 の中身）と称号の分布
{
  const per = { smart: Dopa.sim.stats(runs.smart.slice(0, mixPer)), random: Dopa.sim.stats(runs.random.slice(0, mixPer)), aggressive: Dopa.sim.stats(runs.aggressive.slice(0, mixPer)) };
  const sts = ['smart', 'random', 'aggressive'];
  const erows = [];
  for (const e of Dopa.config.endings) erows.push([e.title + (e.added ? '（足した）' : ''), pct((MIX.endings[e.key] || 0) / MIX.n), ...sts.map((st) => pct((per[st].endings[e.key] || 0) / per[st].n))]);
  for (const k of ['full', 'disband', 'retire']) erows.push(['（終わり方）' + Dopa.config.text.endReasons[k], pct((MIX.reasons[k] || 0) / MIX.n), ...sts.map((st) => pct((per[st].reasons[k] || 0) / per[st].n))]);
  process.stdout.write('## エンディングの分布（I12。遊び方ごと ' + mixPer + 'プレイ、混ぜて ' + MIX.n + 'プレイ）\n\n' + table(erows, ['エンディング', '3つを混ぜた', 'かしこい', 'でたらめ', '攻め']) + '\n\n');
  const trows = Dopa.config.titles.map((t) => [t.label, t.note, pct((MIX.titles[t.key] || 0) / MIX.n), ...sts.map((st) => pct((per[st].titles[t.key] || 0) / per[st].n))]);
  process.stdout.write('## 称号の分布（3つの遊び方を混ぜた ' + MIX.n + 'プレイ）\n\n' + table(trows, ['称号', '条件', '3つを混ぜた', 'かしこい', 'でたらめ', '攻め']) + '\n\n');
}

process.stdout.write('## 参考：結成ガチャ（' + gacha.n + '回。解放した芸風6つ。不変条件ではない）\n\n');
const label = (list, key) => (list.find((x) => x.key === key) || { label: key }).label;
const grows = [];
for (const s of [5, 4, 3, 2, 1]) grows.push(['素質の星', '★' + s, pct((gacha.stars[s] || 0) / gacha.n)]);
for (const st of Dopa.config.styles) grows.push(['芸風', st.label, pct((gacha.styles[st.key] || 0) / gacha.n)]);
for (const n of [0, 1, 2, 3, 4]) grows.push(['持ち味の数（2人ぶん）', n + '個', pct((gacha.traitCount[n] || 0) / gacha.n)]);
grows.push(['金の持ち味', '1つ以上', pct(gacha.gold / gacha.n)]);
for (const l of Dopa.config.gauges.looks) grows.push(['コンビの見た目', label(Dopa.config.gauges.looks, l.key), pct((gacha.looks[l.key] || 0) / gacha.n)]);
process.stdout.write(table(grows, ['項目', '値', '割合']) + '\n\n');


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
  frows.push(['顔ぶれ', '決勝の10組で、上の語がほかの組と同じ組の数（1年あたり。D-016 の追加 (a)）', (fz.sameUpper / fz.years).toFixed(2) + '組']);
  for (const [k, v] of Object.entries(fz.nick).sort((a, b) => b[1] - a[1])) frows.push(['二つ名（決勝のライバル）', k, pct(v / fz.nickN)]);
  process.stdout.write('## 参考：決勝（' + fz.years + '年。方針と分かれ道はでたらめ）\n\n' + table(frows, ['項目', '値', '数']) + '\n\n');
}

const passed = results.filter((r) => r.ok).length;
process.stdout.write('結果: ' + passed + '/' + results.length + ' 合格\n');
process.exit(passed === results.length ? 0 : 1);
}
