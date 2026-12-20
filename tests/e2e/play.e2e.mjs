// 0.2 の【動き】を、ブラウザで遊んで確かめる（T-421〜T-424・D-016。持ち主：e2e）
// - 3通りの終わり方（10年の満了・解散・事件で引退）を、結成から結果まで通して遊び、名鑑に残る（T-424 の7・9）
// - 演出は押すと飛ばせる：年表（T-422 の7）、stage・final の相手の組・vote（T-423 の7）。1回押しで最後まで出る
// - 「解散する」は1回押しでは決まらず、2回押しで決まる（T-424 の8）
// - year のおすすめの印は1つだけ（D-016 (1)）
// - 結果のあと開き直しても名鑑に残り、「続きから」は出ない（T-424 の9・D-015 (3)）
//
// 通しのプレイは ?seed=（保存しない。docs/api.md 9節）で、局面の選び方は play() の中の決まった手順（おすすめの方針、
// 分かれ道は主ボタン＝いちばん安全なもの。引退の通しだけ「地下ライブで尖る」と最初の選択肢）。シードは Node でエンジンを回して選んだ：
//   seed 1：おすすめのとおりに遊ぶと10年を満了（決勝・最終決戦・優勝・王者の年を通る）
//   seed 3：毎年「地下ライブで尖る」と攻める選択肢で、3年目に事件で引退
// 長い通しは、画面のボタンをページの中で押して進める（1歩ずつ。演出の途中なら主ボタンが最後まで飛ばす）。
// 確かめたい押し方（飛ばす・2回押し）は、e2e の tap で本物の操作として押す。
import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { PAGE, guard, waitReady } from './support.mjs';

const MAX_STEPS = 3000; // 10年で約200歩。これを超えたら結果に着かないとして落とす

// いまの画面の様子（演出の途中か、年表の行の数など）
async function look(browser) {
  return browser.evaluate(() => {
    const app = document.getElementById('app');
    const ui = globalThis.Dopa.ui;
    const v = ui.app.view;
    const hidden = (sel) => {
      const n = app.querySelector(sel);
      return !n || n.closest('.hide') !== null;
    };
    return {
      screen: app.getAttribute('data-screen'),
      running: ui.anim.running(),
      year: ui.app.state ? ui.app.state.year : null,
      phase: ui.app.state ? ui.app.state.phase : null,
      rowsShown: app.querySelectorAll('[data-timeline] [data-row]').length,
      rowsAll: v && v.timeline ? v.timeline.rows.length : null,
      actionsHidden: hidden('.actions'),
      stageScored: !!app.querySelector('[data-score]'), // stage の点が出たか（披露のあと）
      voteOpened: !!(v && v.vote && v.vote.votes), // vote の票が開いたか（披露のあと）
    };
  });
}

// 1歩進める。plan：{ policy: 'recommend' | 方針の key, fork: 'primary' | 'first', disbandYear: 年 | null }
// 戻り値：{ screen, year, recommend（year の札の画面なら、おすすめの印の数）, done }
async function step(browser, plan) {
  return browser.evaluate((p) => {
    const app = document.getElementById('app');
    const ui = globalThis.Dopa.ui;
    const screen = app.getAttribute('data-screen');
    const year = ui.app.state ? ui.app.state.year : null;
    const q = (sel) => app.querySelector(sel);
    const press = (sel) => {
      const n = q(sel);
      if (!n) throw new Error(`${screen}（${year}年目）に ${sel} がない`);
      n.click();
    };
    const out = { screen, year, recommend: null, done: false };
    if (q('[data-judge-popup]')) {
      press('[data-close]');
      return out;
    }
    if (screen === 'result') {
      out.done = true;
      return out;
    }
    if (screen === 'year') {
      if (q('[data-policy-clear]')) {
        // 先輩と飲み歩く：審査員を選ぶ（おすすめの印があればその人、なければ最初の人）
        if (!q('.jp.on')) {
          const rec = q('[data-pick] [data-recommend]');
          (rec ? rec.closest('[data-pick]') : q('[data-pick]')).click();
          return out;
        }
        press('[data-decide]');
        return out;
      }
      const chosen = q('.pol.on[data-policy]');
      if (!chosen) {
        out.recommend = app.querySelectorAll('.policies [data-recommend]').length;
        const rec = q('.policies [data-recommend]');
        const key = p.policy === 'recommend' ? (rec ? rec.getAttribute('data-recommend') : null) : p.policy;
        const card = key ? q(`.policies [data-policy="${key}"]`) : q('.policies [data-policy]');
        card.click();
        return out;
      }
      press('[data-decide]');
      return out;
    }
    if (screen === 'fork' && p.fork === 'first' && !ui.anim.running()) {
      press('[data-option="0"]');
      return out;
    }
    if (screen === 'yearEnd' && p.disbandYear === year && !ui.anim.running()) {
      press('[data-confirm]');
      press('[data-confirm]');
      return out;
    }
    press('[data-primary]');
    return out;
  }, plan);
}

// until(いまの様子) が true になるまで（なければ結果まで）進める。通った画面とおすすめの印の数を返す
// acc を渡すと、何回かに分けて進めたときも通った画面とおすすめの印を足していく
async function play(browser, plan, until = null, acc = { seen: new Set(), recommends: [] }) {
  const { seen, recommends } = acc;
  for (let i = 0; i < MAX_STEPS; i++) {
    if (until) {
      const now = await look(browser);
      if (!now.running && until(now)) return { seen, recommends, reached: true };
    }
    const r = await step(browser, plan);
    seen.add(r.screen);
    if (r.recommend !== null) recommends.push({ year: r.year, count: r.recommend });
    if (r.done) return { seen, recommends, reached: !until };
  }
  throw new Error(`${MAX_STEPS} 歩で結果に着かない`);
}

// 結果 →「閉じる」→ title →「名鑑・図鑑」で、名鑑の記録を読む
async function bookRecords(browser) {
  await browser.locator('#app[data-screen="result"] [data-primary]').tap();
  await browser.locator('#app[data-screen="title"] [data-open="book"]').tap();
  return browser.evaluate(() => Array.from(document.querySelectorAll('#app[data-screen="book"] [data-record]')).map((n) => n.textContent));
}

// 演出の途中で画面を1回押すと、最後まで一気に出る（押す場所は見出しの左。ボタンではないところ）。
// 押す前に演出が動いていることも確かめる（ボタンを押した1回の操作で、始まったばかりの演出が飛んでしまわないこと）。
// 不合格でも続けて、ほかの画面の演出も確かめる（expect.soft）
async function skipOnce(browser, what) {
  const during = await look(browser);
  expect.soft(during.running, `${what}：ボタンを押した直後に演出が動いていない（押した1回で飛んでいる）`).toBe(true);
  if (!during.running) return { during, after: during };
  await browser.locator('#app .screen .play-head .who').tap();
  const after = await look(browser);
  expect.soft(after.running, `${what}：1回押しても演出が終わらない`).toBe(false);
  expect.soft(after.actionsHidden, `${what}：飛ばしたあとにボタンが出ない`).toBe(false);
  return { during, after };
}

async function start(browser, app, path) {
  const net = await guard(browser);
  await app.open(path);
  await waitReady(browser);
  return net;
}

async function problems(browser, net) {
  const p = await browser.evaluate(() => window.__dopaProblems);
  return [...p, ...net];
}

test('play full', async ({ app, browser }) => {
  const net = await start(browser, app, `${PAGE}?seed=1`);
  const plan = { policy: 'recommend', fork: 'primary', disbandYear: null };
  const acc = { seen: new Set(), recommends: [] };

  // 年表：方針を決めると流れ出す。途中で1回押すと最後まで出る（T-422 の7）
  await play(browser, plan, (s) => s.screen === 'year' && s.year === 1, acc);
  await browser.emulateMedia({ reducedMotion: 'no-preference' }); // 演出を本来の長さにして、途中を押せるようにする
  const pick = await step(browser, plan); // おすすめの札を選ぶ
  acc.recommends.push({ year: pick.year, count: pick.recommend });
  await browser.locator('#app [data-decide]').tap();
  const tl = await skipOnce(browser, '年表');
  expect.soft(tl.during.rowsShown).toBeLessThan(tl.during.rowsAll);
  expect.soft(tl.after.rowsShown).toBe(tl.after.rowsAll);

  // 分かれ道で選ぶと、続きの年表が流れる（流れ出してから押すと一気に出る）
  await play(browser, plan, (s) => s.screen === 'fork', acc);
  await browser.locator('#app[data-screen="fork"] [data-primary]').tap();
  const fk = await skipOnce(browser, '分かれ道のあとの年表');
  if (fk.during.running) expect.soft(fk.after.rowsShown).toBe(fk.after.rowsAll);
  await browser.emulateMedia({ reducedMotion: 'reduce' });

  // stage：「ネタを披露する」のあとの出来のリールと点の演出（T-423 の7）
  await play(browser, plan, (s) => s.screen === 'stage' && !s.stageScored, acc);
  await browser.emulateMedia({ reducedMotion: 'no-preference' });
  await browser.locator('#app[data-screen="stage"] [data-primary]').tap();
  await skipOnce(browser, 'stage');
  await browser.emulateMedia({ reducedMotion: 'reduce' });

  // final：ネタの順番を選ぶと、自分より前の相手の組が1組ずつ披露する。押すと飛ばせる（T-423 の7）
  await play(browser, plan, (s) => s.screen === 'lineup', acc);
  await browser.emulateMedia({ reducedMotion: 'no-preference' });
  await browser.locator('#app[data-screen="lineup"] [data-primary]').tap();
  const fin = await look(browser);
  expect(fin.screen).toBe('final');
  await skipOnce(browser, 'final（相手の組）');
  const opp = await browser.evaluate(() => {
    const f = globalThis.Dopa.ui.app.view.final;
    return { before: f.order.filter((o) => o.performed && !o.me).length, me: f.me.performed };
  });
  expect(opp.me).toBe(false); // 自分の番の前で止まる
  expect(opp.before).toBeGreaterThan(0);
  // 続けて自分の番（「ネタを披露する」）：出来のリールと7人の点が1人ずつ止まる演出も、押すと飛ばせる
  await browser.locator('#app[data-screen="final"] [data-primary]').tap();
  await skipOnce(browser, 'final（自分の組）');
  await browser.emulateMedia({ reducedMotion: 'reduce' });

  // vote：最終決戦の7票が1票ずつ開く。押すと飛ばせる（T-423 の7）
  await play(browser, plan, (s) => s.screen === 'vote' && !s.voteOpened, acc);
  await browser.emulateMedia({ reducedMotion: 'no-preference' });
  await browser.locator('#app[data-screen="vote"] [data-primary]').tap();
  await skipOnce(browser, 'vote');
  const votes = await browser.evaluate(() => document.querySelectorAll('#app [data-vote-group]:not([data-vote-group=""])').length);
  expect(votes).toBe(7);
  await browser.emulateMedia({ reducedMotion: 'reduce' });

  // 10年の満了まで（T-424 の7）
  const r = await play(browser, plan, null, acc);
  for (const s of ['year', 'timeline', 'fork', 'stage', 'lineup', 'final', 'vote', 'yearEnd', 'ending', 'result']) {
    expect.soft(r.seen.has(s), `通った画面に ${s} がない`).toBe(true);
  }
  const end = await browser.evaluate(() => globalThis.Dopa.ui.app.state.end.reason);
  expect(end).toBe('full');

  // year のおすすめの印は、方針の札の画面ごとに1つだけ（D-016 (1)）
  expect(r.recommends.filter((x) => x.count !== 1)).toEqual([]);
  expect(r.recommends.length).toBeGreaterThan(0);

  // 名鑑に1組残る（?seed= なので保存はしないが、遊んだ記録はその場の名鑑に入る）
  const recs = await bookRecords(browser);
  expect(recs.length).toBe(1);
  expect(await problems(browser, net)).toEqual([]);
});

test('play disband', async ({ app, browser }) => {
  const net = await start(browser, app, `${PAGE}?seed=1`);
  const plan = { policy: 'recommend', fork: 'primary', disbandYear: null };
  await play(browser, plan, (s) => s.screen === 'yearEnd');
  const before = await look(browser);

  // 1回押しでは決まらない（印が付くだけで、年末のまま）
  const btn = browser.locator('#app[data-screen="yearEnd"] [data-confirm]');
  await btn.tap();
  expect(await btn.getAttribute('data-armed')).toBe('1');
  const once = await look(browser);
  expect(once.screen).toBe('yearEnd');
  expect(once.phase).toBe(before.phase);
  expect(once.year).toBe(before.year);

  // 2回押しで決まる → 解散のエンディング → 結果
  await btn.tap();
  const ending = await browser.evaluate(() => document.querySelector('#app [data-reason]').getAttribute('data-reason'));
  expect(ending).toBe('disband');
  const r = await play(browser, plan);
  expect(r.seen.has('ending')).toBe(true);
  expect(await browser.evaluate(() => globalThis.Dopa.ui.app.state.end.reason)).toBe('disband');

  const recs = await bookRecords(browser);
  expect(recs.length).toBe(1);
  expect(await problems(browser, net)).toEqual([]);
});

test('play retire', async ({ app, browser }) => {
  const net = await start(browser, app, `${PAGE}?seed=3`);
  const plan = { policy: 'underground', fork: 'first', disbandYear: null };
  const r = await play(browser, plan);
  for (const s of ['year', 'timeline', 'fork', 'incident', 'yearEnd', 'ending', 'result']) {
    expect.soft(r.seen.has(s), `通った画面に ${s} がない`).toBe(true);
  }
  expect(await browser.evaluate(() => globalThis.Dopa.ui.app.state.end.reason)).toBe('retire');
  const recs = await bookRecords(browser);
  expect(recs.length).toBe(1);
  expect(await problems(browser, net)).toEqual([]);
});

// シードなしで遊ぶと保存する。結果のあとで開き直しても名鑑に残り、続きからは出ない
test('play persist', async ({ app, browser }) => {
  const net = await start(browser, app, PAGE);
  const r = await play(browser, { policy: 'recommend', fork: 'primary', disbandYear: 1 });
  expect(r.seen.has('ending')).toBe(true);

  await app.open(PAGE);
  await waitReady(browser);
  const title = await browser.evaluate(() => ({
    screen: document.getElementById('app').getAttribute('data-screen'),
    resume: document.querySelectorAll('#app [data-continue]').length,
  }));
  expect(title).toEqual({ screen: 'title', resume: 0 });
  await browser.locator('#app[data-screen="title"] [data-open="book"]').tap();
  const recs = await browser.evaluate(() => document.querySelectorAll('#app[data-screen="book"] [data-record]').length);
  expect(recs).toBe(1);
  expect(await problems(browser, net)).toEqual([]);
});

// 審査員の名前を押すと補足ウィンドウが開き、閉じると元の画面に戻る（T-421 の8・T-422 の8）
const POPUP_AT = [
  { screen: 'judges', preset: null, name: '#app .jlist [data-judge]' },
  { screen: 'fork', preset: 'judge', name: '#app [data-timeline] [data-judge]' }, // 年表の行の名前
  { screen: 'stage', preset: 'qf', name: '#app [data-panel] [data-judge]' },
  { screen: 'final', preset: 'scored', name: '#app [data-score-judge]' },
];
for (const at of POPUP_AT) {
  test(`popup ${at.screen}${at.preset ? `-${at.preset}` : ''}`, async ({ app, browser }) => {
    const net = await start(browser, app, `${PAGE}?screen=${at.screen}${at.preset ? `&preset=${at.preset}` : ''}`);
    const snap = () => browser.evaluate(() => {
      const a = document.getElementById('app');
      return { screen: a.getAttribute('data-screen'), html: a.querySelector('.screen').outerHTML, popup: a.querySelectorAll('[data-judge-popup]').length };
    });
    const before = await snap();
    const name = browser.locator(at.name).first();
    const key = await name.getAttribute('data-judge');
    await name.tap();
    const open = await browser.evaluate(() => {
      const p = document.querySelector('#app [data-judge-popup]');
      return p ? p.getAttribute('data-judge-popup') : null;
    });
    expect(open).toBe(key);
    await browser.locator('#app [data-judge-popup] [data-close]').tap();
    const after = await snap();
    expect(after.popup).toBe(0);
    expect(after.screen).toBe(before.screen);
    expect(after.html).toBe(before.html);
    expect(await problems(browser, net)).toEqual([]);
  });
}
