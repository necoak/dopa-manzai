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

const passed = results.filter((r) => r.ok).length;
process.stdout.write('結果: ' + passed + '/' + results.length + ' 合格\n');
process.exit(passed === results.length ? 0 : 1);
