// 本番の1枚（dist/index.html）を、結成から結果まで開いて確かめる（T-431 の完了条件4。持ち主：e2e。D-013 の期限のため qa が足した）
// ほかの e2e は自己テスト入りの検査用の1枚（index.test.html）を開く。ここは自己テストの入っていない本番の1枚を開く。
// - 3通りの終わり方（10年の満了・解散・事件で引退）を結成から結果まで通して遊べる（seed 1・1・3。play.e2e.mjs と同じシード）
// - タイトルに「実在の大会・団体・人物とは関係ありません」と ver（meta の版）が出て、?selftest が動かない
// - 結果のコピーの文面に URL もハッシュタグもない
// - 続きから：区切りで閉じて開き直すと「続きから」が出て、同じ局面に戻る
// - v1（0.1）の名鑑がある状態で開くと「0.1 の大会」が別枠で出て、v1 は消えない
// - localStorage が使えない（取得が例外／書くと例外）状態でも、結成から結果まで遊べて、例外が出ない
import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { guard, waitReady } from './support.mjs';

const PROD = 'index.html';
const MAX_STEPS = 3000;

async function look(browser) {
  return browser.evaluate(() => {
    const app = document.getElementById('app');
    const ui = globalThis.Dopa.ui;
    return {
      screen: app.getAttribute('data-screen'),
      running: ui.anim.running(),
      year: ui.app.state ? ui.app.state.year : null,
      phase: ui.app.state ? ui.app.state.phase : null,
    };
  });
}

// 1歩進める（play.e2e.mjs の step と同じ手順。おすすめの方針、分かれ道は主ボタン。retire の通しだけ「地下ライブで尖る」と最初の選択肢）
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
    const out = { screen, year, done: false };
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
        if (!q('.jp.on')) {
          const rec = q('[data-pick] [data-recommend]');
          (rec ? rec.closest('[data-pick]') : q('[data-pick]')).click();
          return out;
        }
        press('[data-decide]');
        return out;
      }
      if (!q('.pol.on[data-policy]')) {
        const rec = q('.policies [data-recommend]');
        const key = p.policy === 'recommend' ? (rec ? rec.getAttribute('data-recommend') : null) : p.policy;
        (key ? q(`.policies [data-policy="${key}"]`) : q('.policies [data-policy]')).click();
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

async function play(browser, plan, until = null) {
  const seen = new Set();
  for (let i = 0; i < MAX_STEPS; i++) {
    if (until) {
      const now = await look(browser);
      if (!now.running && until(now)) return { seen, reached: true };
    }
    const r = await step(browser, plan);
    seen.add(r.screen);
    if (r.done) return { seen, reached: !until };
  }
  throw new Error(`${MAX_STEPS} 歩で結果に着かない`);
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

// 結果の画面の文面（コピーされるもの）が、URL もハッシュタグも含まない（企画書13節）
async function copyTextOk(browser) {
  const text = await browser.evaluate(() => {
    const n = document.querySelector('#app [data-copy-text]');
    return n ? n.textContent : null;
  });
  expect(text, '結果にコピーの文面がある').toBeTruthy();
  expect(text).not.toMatch(/https?:|www\.|\.com|\.jp|[#＃]/i);
}

const ENDINGS = [
  { name: 'full', path: `${PROD}?seed=1`, plan: { policy: 'recommend', fork: 'primary', disbandYear: null }, reason: 'full', must: ['year', 'timeline', 'stage', 'lineup', 'final', 'vote', 'yearEnd', 'ending', 'result'] },
  { name: 'disband', path: `${PROD}?seed=1`, plan: { policy: 'recommend', fork: 'primary', disbandYear: 1 }, reason: 'disband', must: ['year', 'timeline', 'yearEnd', 'ending', 'result'] },
  { name: 'retire', path: `${PROD}?seed=3`, plan: { policy: 'underground', fork: 'first', disbandYear: null }, reason: 'retire', must: ['year', 'timeline', 'incident', 'ending', 'result'] },
];
for (const e of ENDINGS) {
  test(`prod play ${e.name}`, async ({ app, browser }) => {
    const net = await start(browser, app, e.path);
    const r = await play(browser, e.plan);
    for (const s of e.must) expect.soft(r.seen.has(s), `通った画面に ${s} がない`).toBe(true);
    expect(await browser.evaluate(() => globalThis.Dopa.ui.app.state.end.reason)).toBe(e.reason);
    await copyTextOk(browser);
    expect(await problems(browser, net)).toEqual([]);
  });
}

test('prod title', async ({ app, browser }) => {
  const net = await start(browser, app, `${PROD}?selftest`);
  const t = await browser.evaluate(() => {
    const a = document.getElementById('app');
    return {
      screen: a.getAttribute('data-screen'),
      text: a.textContent,
      selftest: document.documentElement.getAttribute('data-selftest'),
      runSelfTest: typeof globalThis.Dopa.ui.runSelfTest,
      hasResultNode: !!document.getElementById('selftest-result'),
      urls: /https?:\/\//.test(document.documentElement.outerHTML),
      metaVersion: (document.querySelector('meta[name="dopa-version"]') || {}).content || null,
    };
  });
  expect(t.screen).toBe('title');
  expect(t.text).toContain('実在の大会・団体・人物とは関係ありません');
  // 版は G-09 の meta（config.version が正）から読む。1.0 で直書きをやめた（D-028）
  expect(t.metaVersion).toMatch(/^\d+\.\d+(\.\d+)?$/);
  expect(t.text).toContain('ver ' + t.metaVersion);
  expect(t.selftest, '本番の1枚で ?selftest が動いている').toBeNull();
  expect(t.runSelfTest).toBe('undefined');
  expect(t.hasResultNode).toBe(false);
  expect(t.urls, '本番の1枚に http(s):// がある').toBe(false);
  expect(await problems(browser, net)).toEqual([]);
});

// 続きから：年表・分かれ道・舞台などの区切りで閉じて開き直すと、同じ局面に戻る
test('prod resume', async ({ app, browser }) => {
  const net = await start(browser, app, PROD);
  const plan = { policy: 'recommend', fork: 'primary', disbandYear: null };
  const r = await play(browser, plan, (s) => s.screen === 'fork' || s.screen === 'yearEnd');
  expect(r.reached).toBe(true);
  const before = await browser.evaluate(() => {
    const ui = globalThis.Dopa.ui;
    return { screen: document.getElementById('app').getAttribute('data-screen'), year: ui.app.state.year, phase: ui.app.state.phase, state: JSON.stringify(ui.app.state) };
  });

  await app.open(PROD);
  await waitReady(browser);
  const title = await browser.evaluate(() => ({
    screen: document.getElementById('app').getAttribute('data-screen'),
    cont: document.querySelectorAll('#app [data-continue]').length,
  }));
  expect(title).toEqual({ screen: 'title', cont: 1 });
  await browser.locator('#app[data-screen="title"] [data-continue]').tap();
  const after = await browser.evaluate(() => {
    const ui = globalThis.Dopa.ui;
    return { screen: document.getElementById('app').getAttribute('data-screen'), year: ui.app.state.year, phase: ui.app.state.phase, state: JSON.stringify(ui.app.state) };
  });
  expect(after.screen).toBe(before.screen);
  expect(after.year).toBe(before.year);
  expect(after.phase).toBe(before.phase);
  expect(after.state, '続きからで状態が同じに戻る').toBe(before.state);
  // 続きから最後まで遊べる
  const rest = await play(browser, plan);
  expect(rest.seen.has('result')).toBe(true);
  expect(await problems(browser, net)).toEqual([]);
});

// v1（0.1）の名鑑がある状態で開くと「0.1 の大会」が別枠で出て、v1 は消えない・書き換わらない
test('prod v1 legacy', async ({ app, browser }) => {
  const records = Array.from({ length: 3 }, (_, i) => ({ id: `s${i}-a-b`, no: 3 - i, name: `夜明けの${i}`, combo: 'shabekuri', comboLabel: 'しゃべくり', mode: 'normal', modeLabel: '通常', reached: i === 0 ? 'vote' : 'sf', reachedLabel: i === 0 ? '優勝' : '準決勝で敗退', won: i === 0, place: null, score: 500 + i, scoreKind: 'final' }));
  const v1 = JSON.stringify({ format: 1, profile: { records, played: 3, wins: 1, finals: 3, best: 650, bestPrelim: 50, unlocked: ['shabekuri', 'konto', 'double'] } });
  const net = await guard(browser);
  await browser.addInitScript((text) => {
    try {
      if (!localStorage.getItem('__seeded')) {
        localStorage.setItem('__seeded', '1');
        localStorage.setItem('dopamanzai.v1', text);
      }
    } catch (e) {
      /* 使えないときは下の確認で落ちる */
    }
  }, v1);
  await app.open(PROD);
  await waitReady(browser);
  await browser.locator('#app[data-screen="title"] [data-open="book"]').tap();
  const book = await browser.evaluate(() => {
    const a = document.querySelector('#app[data-screen="book"]');
    const lg = a && a.querySelector('[data-legacy]');
    return {
      screen: a ? 'book' : null,
      legacy: lg ? lg.textContent : null,
      records: a ? a.querySelectorAll('[data-record]').length : -1,
      v1: localStorage.getItem('dopamanzai.v1'),
      v2: localStorage.getItem('dopamanzai.v2'),
    };
  });
  expect(book.screen).toBe('book');
  expect(book.legacy, '「0.1 の大会」の別枠が出る').toContain('0.1');
  expect(book.legacy).toContain('夜明けの0');
  expect(book.v1, 'v1 は消さない・書き換えない').toBe(v1);
  expect(book.v2, 'v2 に引き継ぎの印を書いた').toBeTruthy();
  // 0.2 の名鑑には混ざらない（別枠）
  expect(book.records).toBe(0);
  expect(await problems(browser, net)).toEqual([]);
});

// localStorage が使えなくても、結成から結果まで遊べる（取得が例外・書くと例外の2通り）
const NO_STORAGE = [
  { name: 'denied', script: () => Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('denied', 'SecurityError'); }, configurable: true }) },
  { name: 'quota', script: () => { Storage.prototype.setItem = function () { throw new DOMException('full', 'QuotaExceededError'); }; } },
];
for (const m of NO_STORAGE) {
  test(`prod no-storage ${m.name}`, async ({ app, browser }) => {
    const net = await guard(browser);
    await browser.addInitScript(m.script);
    await app.open(PROD);
    await waitReady(browser);
    // 対照：この環境で本当に保存が使えない（取得が例外、または書くと例外）
    const broken = await browser.evaluate(() => {
      try {
        globalThis.localStorage.setItem('__probe', '1');
        return false;
      } catch (e) {
        return true;
      }
    });
    expect(broken, `${m.name}：保存が使えない状態になっていない`).toBe(true);
    const title = await browser.evaluate(() => ({
      screen: document.getElementById('app').getAttribute('data-screen'),
      cont: document.querySelectorAll('#app [data-continue]').length,
    }));
    expect(title).toEqual({ screen: 'title', cont: 0 });
    const r = await play(browser, { policy: 'recommend', fork: 'primary', disbandYear: 1 });
    for (const s of ['year', 'timeline', 'yearEnd', 'ending', 'result']) expect.soft(r.seen.has(s), `通った画面に ${s} がない`).toBe(true);
    await copyTextOk(browser);
    // 結果を閉じてタイトルに戻れる
    await browser.locator('#app[data-screen="result"] [data-primary]').tap();
    expect(await browser.evaluate(() => document.getElementById('app').getAttribute('data-screen'))).toBe('title');
    expect(await problems(browser, net)).toEqual([]);
  });
}
