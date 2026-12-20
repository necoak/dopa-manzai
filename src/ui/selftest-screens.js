// 画面ごとの自己テスト。検査用の1枚 dist/index.test.html にだけ入る。
// 画面を足したら、その画面の確かめごとをここに足す（docs/api.md 9節）。
// T-421：title・gacha・judges と補足ウィンドウ。T-422：year・timeline・fork・incident。T-423・T-424 の画面は src/ui/selftest-contest.js。
// 画面を動かして確かめる項目（【動き】）は、最後に見本を開き直して元の見た目に戻す（スクリーンショットは自己テストのあとに撮る）。
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;
  var app = ui.app;

  function text(node) {
    return (node && node.textContent) || '';
  }
  function q(ctx, sel) {
    return ctx.root.querySelector(sel);
  }
  function qa(ctx, sel) {
    return Array.prototype.slice.call(ctx.root.querySelectorAll(sel));
  }
  function root() {
    return document.getElementById('app');
  }
  function screenNow() {
    return root().getAttribute('data-screen');
  }
  // 見本を開き直す（自己テストで動かしたあと、元の見た目に戻す）
  function restore(ctx) {
    var p = ctx.params || {};
    ui.reopen(p.screen || 'title', p.preset || null);
  }
  function lowestButton(ctx) {
    var low = null;
    qa(ctx, 'button').forEach(function (b) {
      if (b.disabled || b.closest('[data-overlay]') || b.closest('.scroll')) return;
      var r = b.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return;
      if (!low || r.bottom > low.r.bottom) low = { b: b, r: r };
    });
    return low ? low.b : null;
  }
  function popupMatches(card, node) {
    var miss = [];
    var t = text(node);
    [card.display, card.about, card.stance.label, card.scoring.label, card.likeStyle.label, card.dislikeStyle.label, card.likeAbility.label, card.panelLabel, card.bond + ' / ' + card.bondMax].forEach(function (s) {
      if (t.indexOf(s) < 0) miss.push(s);
    });
    card.finals.forEach(function (f) { if (t.indexOf(f.yearLabel + ' ' + f.score + '点') < 0) miss.push(f.yearLabel); });
    if (card.hint && t.indexOf(card.hint) < 0) miss.push('ヒント');
    return miss;
  }
  // 1つの審査員の名前を押して補足を開き、中身を judgeBook と比べて閉じる
  function openAndClose(ctx, nameNode) {
    var key = nameNode.getAttribute('data-judge');
    var before = screenNow();
    nameNode.click();
    var pop = root().querySelector('[data-judge-popup]');
    if (!pop) return '名前（' + key + '）を押しても補足ウィンドウが開かない';
    if (pop.getAttribute('data-judge-popup') !== key) return '別の人の補足が開いた';
    var card = ui.judgeCards().filter(function (c) { return c.key === key; })[0];
    var miss = popupMatches(card, pop);
    if (miss.length) return '補足の中身が judgeBook と合わない：' + miss.join('・');
    var close = pop.querySelector('[data-close]');
    close.click();
    if (root().querySelector('[data-overlay]')) return '閉じても補足ウィンドウが残る';
    if (screenNow() !== before) return '閉じたら画面が変わった：' + screenNow();
    return { ok: true, detail: card.display + ' を開いて閉じた' };
  }

  // ---------------------------------------------------------------------
  // title
  // ---------------------------------------------------------------------
  ui.registerSelfTest('title：名前・ver・大会名・「関係ありません」・モード2つ・名鑑と審査員の名簿への入口がある', function (ctx) {
    var t = text(ctx.root);
    var cfg = Dopa.config;
    var miss = [];
    if (t.indexOf(cfg.title) < 0) miss.push('名前');
    if (text(q(ctx, '[data-version]')) !== 'ver ' + cfg.version) miss.push('ver ' + cfg.version);
    if (text(q(ctx, '[data-tournament]')) !== cfg.tournament) miss.push('大会名');
    if (t.indexOf('実在の大会・団体・人物とは関係ありません') < 0) miss.push('「関係ありません」の文');
    if (qa(ctx, '[data-mode]').length !== cfg.modes.length) miss.push('モード');
    if (!q(ctx, '[data-open="book"]')) miss.push('名鑑・図鑑');
    if (!q(ctx, '[data-open="judges"]')) miss.push('審査員の名簿');
    return miss.length ? miss.join('・') + 'がない' : { ok: true, detail: cfg.title + ' ver ' + cfg.version + '／' + cfg.tournament };
  }, { screen: 'title' });

  ui.registerSelfTest('title：主ボタンがいちばん下。続きからがあるときは「続きから」が主ボタンで「新しく結成する」は2回押し（Q-13）', function (ctx) {
    var info = ui.runSummary();
    var low = lowestButton(ctx);
    if (!low || !low.hasAttribute('data-primary')) return 'いちばん下が主ボタンでない';
    if (info) {
      if (!low.hasAttribute('data-continue')) return '続きからがあるのに主ボタンが「続きから」でない';
      if (text(low).indexOf(info.label) < 0) return '続きからの要約（' + info.label + '）が出ていない';
      var c = q(ctx, '[data-confirm]');
      if (!c || text(c).indexOf('新しく結成する') < 0) return '「新しく結成する」の2回押しがない';
      return { ok: true, detail: '続きから：' + info.label };
    }
    if (q(ctx, '[data-continue]')) return '続きからがないのに「続きから」がある';
    return text(low) === '結成する' || '主ボタンが「結成する」でない：' + text(low);
  }, { screen: 'title' });

  // 公開先の見分け（G-10。docs/api.md 9節「公開先の見分け」。T-503）
  ui.registerSelfTest('title：siteKind の表（.pages.dev → series、.github.io → moved、ほか・途中一致 → null）', function () {
    var cases = [
      ['dopa-games.pages.dev', 'series'], ['dopa-manzai.pages.dev', 'series'], ['x.y.pages.dev', 'series'],
      ['necoak.github.io', 'moved'], ['NECOAK.GITHUB.IO', 'moved'],
      ['', null], ['localhost', null], ['127.0.0.1', null], ['necoak.github.io.example', null],
      ['dopa.pages.dev.example', null], ['pages.dev', null], ['github.io', null], ['xpages.dev', null], [undefined, null], [null, null],
    ];
    var bad = cases.filter(function (c) { return ui.siteKind(c[0]) !== c[1]; }).map(function (c) { return String(c[0]) + ' → ' + ui.siteKind(c[0]) + '（' + c[1] + ' のはず）'; });
    return bad.length ? bad.join('・') : { ok: true, detail: cases.length + '件' };
  }, { screen: 'title' });

  ui.registerSelfTest('title：公開先の1行（series-link はリンク "../"、moved はリンクでない案内、ふつうはどちらもない）', function (ctx) {
    var preset = ctx.params.preset || null;
    var links = qa(ctx, '[data-series-link]');
    var moved = qa(ctx, '[data-moved]');
    var primary = q(ctx, '[data-primary]');
    var disc = q(ctx, '.disclaimer');
    var rootCs = getComputedStyle(document.documentElement);
    var fsMin = parseFloat(rootCs.getPropertyValue('--fs-min')) || 12;
    var tapMin = parseFloat(rootCs.getPropertyValue('--tap-min')) || 44;
    // 主ボタンより目立たない：太字でなく、字が関係ない旨の行より大きくなく、--fs-min 以上、主ボタンの色・枠を使わない、主ボタンより上
    function quiet(node) {
      var cs = getComputedStyle(node);
      var pcs = getComputedStyle(primary);
      var fs = parseFloat(cs.fontSize);
      if (parseInt(cs.fontWeight, 10) >= 600) return '太字になっている';
      if (fs < fsMin) return '字が --fs-min より小さい：' + fs;
      if (disc && fs > parseFloat(getComputedStyle(disc).fontSize)) return '字が関係ない旨の行より大きい：' + fs;
      if (cs.color === pcs.backgroundColor || cs.backgroundColor === pcs.backgroundColor) return '主ボタンの色を使っている';
      if (parseFloat(cs.borderTopWidth) > 0) return '枠がある';
      if (node.getBoundingClientRect().bottom > primary.getBoundingClientRect().top + 0.5) return '主ボタンより上にない';
      return null;
    }
    if (preset === 'series-link') {
      if (moved.length) return 'series-link に引っ越しの案内がある';
      if (links.length !== 1) return '[data-series-link] が1つでない：' + links.length;
      var a = links[0];
      if (a.tagName !== 'A') return '[data-series-link] が <a> でない：' + a.tagName;
      if (a.getAttribute('href') !== '../') return 'href が "../" でない：' + a.getAttribute('href');
      if (text(a) !== 'ドパシリーズのほかのゲーム') return '文が違う：' + text(a);
      if (a.getBoundingClientRect().height < tapMin - 0.5) return 'タップの高さが --tap-min に足りない：' + a.getBoundingClientRect().height;
      var w = quiet(a);
      return w ? 'リンクが' + w : { ok: true, detail: text(a) + ' → ' + a.getAttribute('href') };
    }
    if (preset === 'moved') {
      if (links.length) return 'moved にシリーズのリンクがある';
      if (moved.length !== 1) return '[data-moved] が1つでない：' + moved.length;
      var m = moved[0];
      if (m.tagName === 'A' || m.hasAttribute('href') || m.querySelector('a,[href]') || m.closest('a')) return '引っ越しの案内がリンクになっている';
      if (text(m) !== '新しい場所で遊べます：dopa-games.pages.dev（ここで遊んだ名鑑は引き継がれません）') return '文が違う：' + text(m);
      if (m.hasAttribute('data-nowrap')) return 'data-nowrap が付いている（折れてよい）';
      var w2 = quiet(m);
      return w2 ? '案内が' + w2 : { ok: true, detail: text(m) };
    }
    // ふつうの title・title:returning（e2e・tools/shot.mjs はファイル・手元のサーバーなので null）
    var kind = ui.siteKind((globalThis.location && globalThis.location.hostname) || '');
    if (kind === null && (links.length || moved.length)) return 'ふつうのタイトルに公開先の1行がある';
    return { ok: true, detail: '公開先：' + (kind || 'なし') };
  }, { screen: 'title' });

  ui.registerSelfTest('title【動き】：結成する → gacha →「引き直す」で結果が変わる →「この2人でいく」で year に進む', function (ctx) {
    if (ctx.params.preset) return { ok: true, detail: '見本では動かさない（title だけで確かめる）' };
    var seed = app.seed;
    app.seed = 7;
    try {
      q(ctx, '[data-new]').click();
      if (screenNow() !== 'gacha') return '結成するで gacha に進まない：' + screenNow();
      var before = text(root().querySelector('.gacha-body')) + text(root().querySelector('.reels'));
      var roll = Array.prototype.filter.call(root().querySelectorAll('button'), function (b) { return text(b) === '引き直す'; })[0];
      if (!roll) return '「引き直す」がない';
      roll.click();
      if (screenNow() !== 'gacha') return '引き直すで gacha のままでない';
      var after = text(root().querySelector('.gacha-body')) + text(root().querySelector('.reels'));
      if (after === before) return '引き直しても結果が変わらない';
      var go = root().querySelector('[data-primary]');
      if (text(go) !== 'この2人でいく') return '主ボタンが「この2人でいく」でない：' + text(go);
      go.click();
      if (screenNow() !== 'year' || app.view.phase !== 'year') return 'この2人でいくで year に進まない：' + screenNow();
      return { ok: true, detail: 'title → gacha → 引き直し → year（' + app.view.yearLabel + '）' };
    } finally {
      app.seed = seed;
      restore(ctx);
    }
  }, { screen: 'title' });

  ui.registerSelfTest('title【動き】：保存。v1 を消さずに1回だけ引き継ぎ、区切りで続きからを書き、開き直すと「続きから」で同じ局面に戻る（メモリの保存で確かめる）', function (ctx) {
    if (ctx.params.preset) return { ok: true, detail: '見本では動かさない（title だけで確かめる）' };
    var keys = Dopa.config.storage;
    var mem = {};
    var v1 = JSON.stringify({ format: keys.legacyFormat, profile: { records: [{ name: 'ちくわ商会', won: false, comboLabel: 'しゃべくり', modeLabel: '通常', reachedLabel: '準決勝', score: 80 }], played: 1, wins: 0, finals: 0 } });
    mem[keys.legacyKey] = v1;
    var memStore = {
      read: function (k) { return Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : null; },
      write: function (k, v) { mem[k] = String(v); return true; },
      disable: function () {},
      enabled: function () { return true; },
    };
    var real = ui.store;
    var saved = { profile: app.profile, run: app.run, seed: app.seed };
    ui.store = memStore;
    app.seed = 11;
    try {
      ui.loadSaved();
      if (mem[keys.legacyKey] !== v1) return 'v1 が書き換わった';
      var v2 = mem[keys.key] ? JSON.parse(mem[keys.key]) : null;
      if (!v2 || !v2.profile || !v2.profile.legacyChecked || !v2.profile.legacy || v2.profile.legacy.records.length !== 1) return 'v1 の名鑑が v2 に引き継がれていない';
      ui.loadSaved();
      if (JSON.parse(mem[keys.key]).profile.legacy.records.length !== 1) return '2回目の起動で二重に引き継いだ';
      ui.newGame();
      if (JSON.parse(mem[keys.key]).run !== null) return '結成したのに古い続きからが残る';
      root().querySelector('[data-primary]').click(); // この2人でいく → year（区切り）
      if (app.view.phase !== 'year' || !app.view.checkpoint) return 'year の区切りに来ない';
      var run = JSON.parse(mem[keys.key]).run;
      if (!run) return '区切り（year）で続きからを書いていない';
      var name = app.view.combo.name;
      // 開き直す：保存から読み、タイトルに「続きから」が出て、押すと同じ局面に戻る
      app.state = null;
      app.view = null;
      ui.loadSaved();
      ui.show('title');
      var cont = root().querySelector('[data-continue]');
      if (!cont) return '開き直しても「続きから」が出ない';
      cont.click();
      if (screenNow() !== 'year' || app.view.combo.name !== name) return '続きからで同じ局面（' + name + '・year）に戻らない';
      if (mem[keys.legacyKey] !== v1) return 'v1 が書き換わった（最後）';
      return { ok: true, detail: 'v1 を引き継ぎ（消さない）、year で保存、続きからで ' + name + ' の ' + app.view.yearLabel + ' に戻った' };
    } finally {
      ui.store = real;
      app.profile = saved.profile;
      app.run = saved.run;
      app.seed = saved.seed;
      restore(ctx);
    }
  }, { screen: 'title' });

  ui.registerSelfTest('title【動き】：通しで遊べる（主ボタンと方針の札だけで、結果を閉じてタイトルに戻る）', function (ctx) {
    if (ctx.params.preset) return { ok: true, detail: '見本では動かさない（title だけで確かめる）' };
    var seed = app.seed;
    var seen = {};
    var steps = 0;
    app.seed = 3;
    try {
      q(ctx, '[data-new]').click();
      for (steps = 0; steps < 2000 && screenNow() !== 'title'; steps++) {
        var s = screenNow();
        var ph = app.view ? app.view.phase : null;
        seen[ph] = (seen[ph] || 0) + 1;
        if (s === 'year') {
          root().querySelector('[data-policy="theater"]').click();
          root().querySelector('[data-decide]').click();
          continue;
        }
        var p = root().querySelector('[data-primary]');
        if (!p) return s + '（' + ph + '）に主ボタンがない';
        p.click();
      }
      if (screenNow() !== 'title') return '2000回押しても結果まで着かない';
      if (!seen.result || !seen.ending) return 'その後の人生・結果を通っていない：' + Object.keys(seen).join(',');
      if (ui.runSummary()) return '結果を閉じたのに続きからが残る';
      return { ok: true, detail: steps + '回で結果まで。通った局面 ' + Object.keys(seen).map(function (k) { return k + '×' + seen[k]; }).join(' ') };
    } finally {
      app.seed = seed;
      restore(ctx);
    }
  }, { screen: 'title' });

  ui.registerSelfTest('title：確認用の URL では localStorage を読み書きしない', function () {
    if (ui.store.enabled()) return '保存が止まっていない';
    return ui.store.write('dopamanzai.selftest', '1') === false || '書けてしまった';
  }, { screen: 'title' });

  // ---------------------------------------------------------------------
  // gacha
  // ---------------------------------------------------------------------
  ui.registerSelfTest('gacha：能力6・持ち味の数・素質の星・コンビ名・芸風が view と合う', function (ctx) {
    var v = app.view;
    var c = v.combo;
    var miss = [];
    var abil = qa(ctx, '[data-ability]');
    if (abil.length !== v.abilities.length || abil.length !== 6) miss.push('能力の数 ' + abil.length);
    v.abilities.forEach(function (a) {
      var n = q(ctx, '[data-ability="' + a.key + '"]');
      if (!n || text(n).indexOf(a.label) < 0 || text(n).indexOf(a.rank) < 0 || text(n).indexOf(String(a.value)) < 0) miss.push(a.label);
    });
    var traits = qa(ctx, '[data-trait]');
    if (traits.length !== c.traitCount) miss.push('持ち味の数 ' + traits.length + '（view ' + c.traitCount + '）');
    c.members.forEach(function (m) {
      m.traits.forEach(function (t) {
        var n = q(ctx, '[data-member="' + m.index + '"] [data-trait="' + t.key + '"]');
        if (!n || text(n).indexOf(t.label) < 0 || text(n).indexOf(t.effect) < 0 || text(n).indexOf(t.colorLabel) < 0) miss.push('持ち味 ' + t.label);
      });
      var mn = q(ctx, '[data-member="' + m.index + '"]');
      if (!mn || text(mn).indexOf(m.roleLabel) < 0 || text(mn).indexOf(m.lookLabel) < 0) miss.push((m.index + 1) + '人目の役・見た目');
    });
    var st = q(ctx, '[data-stars]');
    if (!st || Number(st.getAttribute('data-stars')) !== c.stars || (text(st).match(/★/g) || []).length !== c.stars) miss.push('素質の星');
    var name = text(q(ctx, '[data-reel="upper"]')) + text(q(ctx, '[data-reel="lower"]'));
    if (name !== c.name) miss.push('コンビ名 ' + name);
    if (text(q(ctx, '[data-reel="style"]')) !== c.style.label) miss.push('芸風');
    if (text(ctx.root).indexOf(v.gauges.chaos.label) < 0) miss.push('破天荒');
    return miss.length ? miss.join('・') : { ok: true, detail: c.name + '・能力6・持ち味' + c.traitCount + '・星' + c.stars };
  }, { screen: 'gacha' });

  ui.registerSelfTest('gacha：いちばん下が「この2人でいく」（1回押しの主ボタン）、「引き直す」はその上（Q-12）', function (ctx) {
    var low = lowestButton(ctx);
    if (!low || text(low) !== 'この2人でいく' || !low.hasAttribute('data-primary') || low.hasAttribute('data-confirm')) return 'いちばん下が「この2人でいく」の主ボタンでない：' + text(low);
    var roll = qa(ctx, 'button').filter(function (b) { return text(b) === '引き直す'; })[0];
    if (!roll) return '「引き直す」がない';
    if (roll.getBoundingClientRect().bottom > low.getBoundingClientRect().top + 1) return '「引き直す」が上にない';
    return true;
  }, { screen: 'gacha' });

  // ---------------------------------------------------------------------
  // judges と補足ウィンドウ
  // ---------------------------------------------------------------------
  ui.registerSelfTest('judges：12人の名前・肩書き・どんな人か・縁・今年の審査員の印・好み（分からなければ「？」）が judgeBook と合う', function (ctx) {
    var cards = ui.judgeCards();
    var rows = qa(ctx, '[data-judge-row]');
    if (rows.length !== 12 || cards.length !== 12) return '12人でない：' + rows.length;
    var miss = [];
    cards.forEach(function (c) {
      var r = q(ctx, '[data-judge-row="' + c.key + '"]');
      var t = text(r);
      [c.name, c.title, c.about, c.panelLabel, c.likeStyle.label, c.dislikeStyle.label, c.likeAbility.label, c.bond + ' / ' + c.bondMax].forEach(function (s) {
        if (t.indexOf(s) < 0) miss.push(c.name + ':' + s);
      });
      if (!r.querySelector('[data-judge="' + c.key + '"]')) miss.push(c.name + ':押せる名前');
    });
    return miss.length ? miss.slice(0, 5).join('・') : { ok: true, detail: '12人' };
  }, { screen: 'judges' });

  ui.registerSelfTest('judges：一覧の枠だけが縦スクロール（data-allow-scroll は一覧の枠だけ。Q-17）で、主ボタン「戻る」がいちばん下', function (ctx) {
    var allow = qa(ctx, '[data-allow-scroll]');
    if (allow.length !== 1 || !allow[0].classList.contains('jlist')) return 'data-allow-scroll が一覧の枠だけでない';
    var low = lowestButton(ctx);
    return (low && low.hasAttribute('data-primary') && text(low) === '戻る') || 'いちばん下が「戻る」の主ボタンでない';
  }, { screen: 'judges' });

  ui.registerSelfTest('judges【動き】：名前を押すと補足ウィンドウが開き、中身が judgeBook と合い、閉じると元の画面に戻る', function (ctx) {
    if (ctx.params.preset) {
      // judges:popup：見本で開いている補足の中身を確かめる（閉じない）
      var pop = root().querySelector('[data-judge-popup]');
      if (!pop) return '見本の補足ウィンドウが開いていない';
      var card = ui.judgeCards().filter(function (c) { return c.key === pop.getAttribute('data-judge-popup'); })[0];
      var miss = popupMatches(card, pop);
      return miss.length ? '補足の中身が judgeBook と合わない：' + miss.join('・') : { ok: true, detail: card.display + '（決勝の点 ' + card.finals.length + '件）' };
    }
    var names = qa(ctx, '[data-judge]');
    var r = openAndClose(ctx, names[2] || names[0]);
    return r;
  }, { screen: 'judges' });

  ui.registerSelfTest('judges【動き】：「戻る」で元の画面に戻る', function (ctx) {
    if (ctx.params.preset) return { ok: true, detail: '見本では動かさない' };
    var want = app.state ? ui.screenOfPhase(app.view.phase) : 'title';
    try {
      root().querySelector('[data-primary]').click();
      return screenNow() === want || '戻った先が ' + screenNow() + '（' + want + ' のはず）';
    } finally {
      restore(ctx);
    }
  }, { screen: 'judges' });

  // ---------------------------------------------------------------------
  // year
  // ---------------------------------------------------------------------
  ui.registerSelfTest('year：方針5つの札・能力6とゲージ（帯の呼び名・事件の確率の％）・去年の結果・見込み・危険水域の知らせが view と合う', function (ctx) {
    var v = app.view;
    var plan = v.yearPlan;
    var t = text(ctx.root);
    var miss = [];
    if (app.sel && app.sel.policy === 'drink') {
      if (!q(ctx, '[data-policy="drink"]')) miss.push('選んだ方針');
    } else {
      if (qa(ctx, '[data-policy]').length !== plan.policies.length || plan.policies.length !== 5) miss.push('方針の札の数');
      plan.policies.forEach(function (p) { if (!q(ctx, '[data-policy="' + p.key + '"]')) miss.push(p.label); });
      if (qa(ctx, '[data-ability]').length !== 6) miss.push('能力6');
      var ch = v.gauges.chaos;
      var g = text(q(ctx, '[data-gauge="chaos"]'));
      if (g.indexOf(String(ch.value)) < 0 || g.indexOf(ch.bandLabel) < 0 || g.indexOf(ch.incidentText) < 0) miss.push('破天荒の帯・事件の確率');
      if (plan.lastYear && text(q(ctx, '[data-last-year]')).indexOf(plan.lastYear.reachLabel) < 0) miss.push('去年の結果');
      if (plan.outlook && t.indexOf(plan.outlook.text) < 0) miss.push('見込み');
      if (plan.contestText && t.indexOf(plan.contestText) < 0) miss.push('大会に出ない知らせ');
      if (plan.warning && t.indexOf(plan.warning.text) < 0) miss.push('危険水域の知らせ');
    }
    if (!q(ctx, '[data-open="history"]')) miss.push('これまでの年表への入口');
    var d = q(ctx, '[data-decide]');
    if (!d || text(d) !== plan.decideLabel) miss.push('決めるボタン');
    return miss.length ? miss.join('・') : { ok: true, detail: v.yearLabel + '・' + (plan.outlook ? plan.outlook.text : plan.contestText || '') };
  }, { screen: 'year' });

  ui.registerSelfTest('year：おすすめの印（D-016 (1)）が1つだけで、view.yearPlan.recommend の札（飲み歩くなら recommendJudge の審査員の札）に付く', function (ctx) {
    var plan = app.view.yearPlan;
    var marks = qa(ctx, '[data-recommend]');
    var drinkOpen = !!(app.sel && app.sel.policy === 'drink');
    if (!plan.recommend) return 'view.yearPlan.recommend がない';
    if (drinkOpen) {
      if (plan.recommend !== 'drink') return marks.length === 0 || ('飲み歩くがおすすめでないのに印が ' + marks.length + '個');
      if (marks.length !== 1) return '印が ' + marks.length + '個';
      var jp = marks[0].closest('[data-pick]');
      return (jp && jp.getAttribute('data-pick') === plan.recommendJudge) || '印が ' + plan.recommendJudge + ' の札にない';
    }
    if (marks.length !== 1) return '印が ' + marks.length + '個';
    var card = marks[0].closest('[data-policy]');
    if (!card || card.getAttribute('data-policy') !== plan.recommend) return '印が ' + plan.recommend + ' の札にない';
    if (text(marks[0]) !== plan.recommendLabel) return '印の文字 ' + text(marks[0]);
    return { ok: true, detail: plan.recommend + (plan.recommendJudge ? '・' + plan.recommendJudge : '') };
  }, { screen: 'year' });

  ui.registerSelfTest('year：主ボタン（この方針でいく）がいちばん下', function (ctx) {
    var d = q(ctx, '[data-decide]');
    var bottom = 0;
    // 中だけが動く箱（.scroll。飲み歩くの札12人）の中のボタンは、箱の下端までを見える位置として数える
    qa(ctx, 'button').forEach(function (b) {
      if (b.closest('[data-overlay]')) return;
      var y = b.getBoundingClientRect().bottom;
      var box = b.closest('.scroll');
      if (box) y = Math.min(y, box.getBoundingClientRect().bottom);
      bottom = Math.max(bottom, y);
    });
    return (d && d.hasAttribute('data-primary') && Math.abs(d.getBoundingClientRect().bottom - bottom) < 1) || 'いちばん下が決めるボタンでない';
  }, { screen: 'year' });

  ui.registerSelfTest('year【動き】：「先輩と飲み歩く」は審査員12人から1人を選び、選ぶと決めるボタンが押せ、選んだ人の名前を押すと補足が開く', function (ctx) {
    if (ctx.params.preset === 'popup') return { ok: true, detail: '補足の見本では動かさない' };
    try {
      if (!app.sel || app.sel.policy !== 'drink') q(ctx, '[data-policy="drink"]').click();
      var picks = Array.prototype.slice.call(root().querySelectorAll('[data-pick]'));
      if (picks.length !== 12) return '審査員が12人でない：' + picks.length;
      if (!root().querySelector('[data-decide]').disabled) return '審査員を選ぶ前に決めるボタンが押せる';
      var key = picks[3].getAttribute('data-pick');
      picks[3].click();
      var d = root().querySelector('[data-decide]');
      if (d.disabled) return '審査員を選んでも決めるボタンが押せない';
      var chosen = root().querySelector('[data-chosen] [data-judge]');
      if (!chosen || chosen.getAttribute('data-judge') !== key) return '選んだ人の名前（押せる）が出ない';
      var j = app.view.judges.filter(function (x) { return x.key === key; })[0];
      if (text(root().querySelector('[data-chosen]')).indexOf(j.display) < 0) return '選んだ人の名前・肩書きが出ない';
      var r = openAndClose(ctx, chosen);
      if (r !== true && !(r && r.ok)) return r;
      d = root().querySelector('[data-decide]');
      d.click();
      var ph = app.view.phase;
      if (['timeline', 'fork', 'incident'].indexOf(ph) < 0) return '決めても年表に進まない：' + ph;
      if (app.view.timeline.policy.judge !== key) return '選んだ審査員で方針が決まっていない';
      return { ok: true, detail: j.display + ' と飲み歩く → ' + ph };
    } finally {
      restore(ctx);
    }
  }, { screen: 'year' });

  ui.registerSelfTest('year：補足ウィンドウ（見本 year:popup）の中身が judgeBook と合う', function (ctx) {
    if (ctx.params.preset !== 'popup') return { ok: true, detail: '補足の見本だけで見る' };
    var pop = root().querySelector('[data-judge-popup]');
    if (!pop) return '補足ウィンドウが開いていない';
    var card = ui.judgeCards().filter(function (c) { return c.key === pop.getAttribute('data-judge-popup'); })[0];
    if (!card.prefsKnown) return '好みが見えている人でない';
    var miss = popupMatches(card, pop);
    return miss.length ? miss.join('・') : { ok: true, detail: card.display };
  }, { screen: 'year' });

  ui.registerSelfTest('year【動き】：「これまでの年表」が開き、年ごとの要約が view.history と合い、閉じると戻る', function (ctx) {
    if (ctx.params.preset) return { ok: true, detail: '見本では動かさない' };
    try {
      q(ctx, '[data-open="history"]').click();
      var box = root().querySelector('[data-overlay="history"]');
      if (!box) return '開かない';
      var rows = box.querySelectorAll('[data-history-year]');
      if (rows.length !== app.view.history.length) return '行の数が合わない';
      var bad = app.view.history.filter(function (h, i) { return text(rows[i]).indexOf(h.reachLabel) < 0 || text(rows[i]).indexOf(h.policyLabel) < 0; });
      if (bad.length) return '中身が合わない';
      box.querySelector('[data-close]').click();
      return (!root().querySelector('[data-overlay]') && screenNow() === 'year') || '閉じても戻らない';
    } finally {
      restore(ctx);
    }
  }, { screen: 'year' });

  ui.registerSelfTest('year【動き】：方針を選ぶ → 年表が流れる → 分かれ道・事件で止まって選ぶ → 準々決勝か年末まで進む', function (ctx) {
    if (ctx.params.preset) return { ok: true, detail: '見本では動かさない' };
    var seen = [];
    try {
      for (var step = 0; step < 40; step++) {
        var s = screenNow();
        seen.push(s);
        if (s === 'stage' || s === 'yearEnd' || s === 'ending') break;
        if (s === 'year') {
          if (app.sel && app.sel.policy === 'drink') root().querySelector('[data-pick]').click();
          else root().querySelector('[data-policy="theater"]').click();
          root().querySelector('[data-decide]').click();
        } else if (s === 'timeline' || s === 'fork' || s === 'incident') {
          var rows = root().querySelectorAll('[data-row]').length;
          if (rows !== app.view.timeline.rows.length) return s + ' の行の数が view と合わない';
          root().querySelector('[data-primary]').click();
        } else return '思わない画面：' + s;
      }
      var ph = app.view ? app.view.phase : null;
      if (screenNow() !== ph || ['stage', 'yearEnd', 'ending'].indexOf(ph) < 0) return '準々決勝・年末に着かない：' + seen.join('→');
      return { ok: true, detail: seen.join('→') + '（' + ph + '）' };
    } finally {
      restore(ctx);
    }
  }, { screen: 'year' });

  // ---------------------------------------------------------------------
  // 年表（timeline・fork・incident に共通）
  // ---------------------------------------------------------------------
  ['timeline', 'fork', 'incident'].forEach(function (screen) {
    ui.registerSelfTest(screen + '：年表の行が view と合う（月・出来事・増減・予選の点とボーダーと「あと◯点」）。破天荒と事件の確率が見える', function (ctx) {
      var v = app.view;
      var rows = v.timeline.rows;
      var nodes = qa(ctx, '[data-row]');
      if (nodes.length !== rows.length) return '行の数 ' + nodes.length + '（view ' + rows.length + '）';
      var miss = [];
      rows.forEach(function (r, i) {
        var t = text(nodes[i]);
        if (t.indexOf(r.monthLabel) < 0) miss.push(r.monthLabel);
        r.text.forEach(function (p) { if (t.indexOf(p.text) < 0) miss.push(r.monthLabel + ':' + p.text); });
        r.deltas.forEach(function (d) { if (t.indexOf(d.label) < 0 || t.indexOf(d.text) < 0) miss.push(r.monthLabel + ':' + d.label); });
        if (r.qualifier) {
          var qq = r.qualifier;
          [qq.score + '点', 'ボーダー ' + qq.border, qq.resultLabel, qq.shortText].forEach(function (s) { if (t.indexOf(s) < 0) miss.push(r.monthLabel + ':' + s); });
        }
        if (r.jackpot && !nodes[i].classList.contains('jackpot')) miss.push(r.monthLabel + ':大当たりの印');
      });
      var ch = v.gauges.chaos;
      var g = text(q(ctx, '[data-gauge="chaos"]'));
      if (g.indexOf(String(ch.value)) < 0 || g.indexOf(ch.incidentText) < 0) miss.push('破天荒・事件の確率');
      return miss.length ? miss.slice(0, 5).join('・') : { ok: true, detail: rows.length + '行' };
    }, { screen: screen });

    ui.registerSelfTest(screen + '【動き】：年表の行の審査員の名前を押すと補足ウィンドウが開き、閉じると戻る', function (ctx) {
      var names = qa(ctx, '[data-judge]').filter(function (n) { return !n.closest('[data-overlay]'); });
      if (!names.length) return { ok: true, detail: 'この見本の年表に審査員の名前がない' };
      return openAndClose(ctx, names[0]);
    }, { screen: screen });
  });

  ui.registerSelfTest('timeline：止まった理由と、次へ進むボタン（エンジンの文字）が主ボタンでいちばん下', function (ctx) {
    var v = app.view;
    var st = q(ctx, '[data-stop]');
    if (!st || text(st) !== v.timeline.stop.label) return '止まった理由が出ていない';
    var low = lowestButton(ctx);
    return (low && low.hasAttribute('data-primary') && text(low) === v.actions[0].label) || 'いちばん下が「' + v.actions[0].label + '」でない';
  }, { screen: 'timeline' });

  ui.registerSelfTest('timeline【動き】：年表が流れている途中で押すと、1回で最後まで一気に出る', function (ctx) {
    var rows = app.view.timeline.rows.length;
    var live = app.live;
    var events = app.events;
    try {
      app.live = true;
      app.events = app.view.timeline.rows.map(function (r) { return { type: 'timelineRow', row: r }; });
      ui.show('timeline');
      var shown = root().querySelectorAll('[data-row]').length;
      if (!ui.anim.running()) return '流れていない';
      if (shown >= rows) return '流れる前から全部出ている';
      root().querySelector('[data-timeline]').click();
      var after = root().querySelectorAll('[data-row]').length;
      if (after !== rows) return '1回押しても全部出ない：' + after + '/' + rows;
      if (ui.anim.running()) return '押したあとも流れている';
      var btn = root().querySelector('[data-primary]');
      if (!btn || btn.closest('.hide')) return '出しきったあとに主ボタンが見えない';
      return { ok: true, detail: '押す前 ' + shown + '行 → 押したあと ' + after + '行' };
    } finally {
      app.live = live;
      app.events = events;
      restore(ctx);
    }
  }, { screen: 'timeline' });

  // ---------------------------------------------------------------------
  // fork
  // ---------------------------------------------------------------------
  ui.registerSelfTest('fork：文と、2〜3択の選択肢と増減の目安が view と合い、並びの最後（いちばん安全）が主ボタンでいちばん下', function (ctx) {
    var f = app.view.fork;
    var opts = qa(ctx, '[data-option]');
    if (opts.length !== f.options.length || opts.length < 2 || opts.length > 3) return '選択肢の数 ' + opts.length;
    var miss = [];
    f.options.forEach(function (o, i) {
      var t = text(opts[i]);
      if (t.indexOf(o.label) < 0 || t.indexOf(o.note) < 0) miss.push(o.label);
    });
    var card = text(q(ctx, '[data-fork]'));
    f.text.forEach(function (p) { if (card.indexOf(p.text) < 0) miss.push('文'); });
    if (f.judge && !q(ctx, '[data-fork] [data-judge="' + f.judge + '"]')) miss.push('押せる審査員の名前');
    var low = lowestButton(ctx);
    if (!low || low !== opts[opts.length - 1] || !low.hasAttribute('data-primary')) miss.push('いちばん下が最後の選択肢の主ボタンでない');
    return miss.length ? miss.join('・') : { ok: true, detail: f.options.map(function (o) { return o.label; }).join('／') };
  }, { screen: 'fork' });

  ui.registerSelfTest('fork【動き】：選ぶと続きが流れる（年表の行が増えるか、次の局面に進む）', function (ctx) {
    var before = app.view.timeline.rows.length;
    try {
      q(ctx, '[data-option="0"]').click();
      var v = app.view;
      if (v.phase === 'fork' && v.timeline.rows.length <= before) return '選んでも進まない';
      var grown = v.timeline ? v.timeline.rows.length : null;
      return { ok: true, detail: '選んだ → ' + v.phase + (grown !== null ? '（' + before + '行 → ' + grown + '行）' : '') };
    } finally {
      restore(ctx);
    }
  }, { screen: 'fork' });

  // ---------------------------------------------------------------------
  // incident
  // ---------------------------------------------------------------------
  ui.registerSelfTest('incident：重さ・文・休む月・大会に出られるか・事件の確率が view と合い、次へのボタン（引退なら「その後の人生へ」）が主ボタン', function (ctx) {
    var x = app.view.incident;
    var card = text(q(ctx, '[data-incident]'));
    var miss = [];
    if (card.indexOf(x.label) < 0) miss.push('重さ');
    x.text.forEach(function (p) { if (card.indexOf(p.text) < 0) miss.push('文'); });
    if (x.rest && card.indexOf(x.rest.text) < 0) miss.push('休む月');
    if (x.contest && x.contest.text && card.indexOf(x.contest.text) < 0) miss.push('大会に出られるか');
    if (card.indexOf(x.rateText) < 0) miss.push('事件の確率');
    x.deltas.forEach(function (d) { if (card.indexOf(d.label) < 0 || card.indexOf(d.text) < 0) miss.push(d.label); });
    var low = lowestButton(ctx);
    var label = app.view.actions[0].label;
    if (!low || !low.hasAttribute('data-primary') || text(low) !== label) miss.push('主ボタン「' + label + '」');
    return miss.length ? miss.join('・') : { ok: true, detail: x.label + '・' + label };
  }, { screen: 'incident' });

  ui.registerSelfTest('incident【動き】：次へ進むと、引退はその後の人生へ、ほかは年表の続きへ', function (ctx) {
    var retire = app.view.incident.retire;
    try {
      q(ctx, '[data-primary]').click();
      var ph = app.view ? app.view.phase : null;
      if (retire) return (ph === 'ending' && screenNow() === 'ending') || '引退のあとが その後の人生 でない：' + ph;
      return ph !== 'incident' || app.view.incident ? { ok: true, detail: '→ ' + ph } : '進まない';
    } finally {
      restore(ctx);
    }
  }, { screen: 'incident' });

  // ---------------------------------------------------------------------
  // 0.2.1（D-020）：音を切るボタン・飲み歩くの札・売れっ子の年の選べない方針
  // ---------------------------------------------------------------------
  ['title', 'year', 'yearEnd'].forEach(function (scr) {
    ui.registerSelfTest(scr + '：音を切るボタンがあり、押すと入り切りが変わる（D-020 (9)）', function (ctx) {
      var b = q(ctx, '[data-sound-toggle]');
      if (!b) return '音を切るボタンがない';
      var before = ui.sound.muted();
      var t0 = text(b);
      try {
        b.click();
        if (ui.sound.muted() === before || text(b) === t0) return '押しても入り切りが変わらない';
        b.click();
        if (ui.sound.muted() !== before) return '2回押しても元に戻らない';
      } finally {
        ui.sound.setMuted(before);
      }
      return { ok: true, detail: '「' + t0 + '」' };
    }, { screen: scr });
  });

  ui.registerSelfTest('year：飲み歩くの札に名前・肩書き・どんな人・破天荒の向き・伸びるもの・費用・縁がある（D-020 (11)）', function (ctx) {
    if (ctx.params.preset !== 'drink') return { ok: true, detail: '飲み歩くの見本だけで見る' };
    var plan = app.view.yearPlan;
    var cards = qa(ctx, '[data-pick]');
    if (cards.length !== 12) return '札が12枚でない：' + cards.length;
    if (!plan.drinkJudges) return 'view.yearPlan.drinkJudges がない（エンジンの D-020 (6)）';
    var miss = [];
    plan.drinkJudges.forEach(function (d) {
      var c = q(ctx, '[data-pick="' + d.key + '"]');
      if (!c) return miss.push(d.key + 'の札がない');
      var t = text(c);
      [d.name, d.title, d.desc, d.kindLabel, d.costText].forEach(function (x) { if (x && t.indexOf(x) < 0) miss.push(d.key + ':' + x); });
      if (!c.querySelector('[data-drink-title]')) miss.push(d.key + ':肩書きの枠');
      if (!c.querySelector('[data-kind="' + d.kind + '"]')) miss.push(d.key + ':向きの印');
      var effs = c.querySelectorAll('[data-drink-effect]');
      if (!effs.length || effs.length !== d.effects.length) miss.push(d.key + ':伸びるもの');
      d.effects.forEach(function (e) { if (t.indexOf(e.label) < 0 || t.indexOf(e.text) < 0) miss.push(d.key + ':' + e.label); });
      if (t.indexOf('縁') < 0) miss.push(d.key + ':縁');
    });
    return miss.length ? miss.slice(0, 6).join('・') : { ok: true, detail: '12枚' };
  }, { screen: 'year' });

  ui.registerSelfTest('year【動き】：選べない方針（disabled）の札は押せず、理由が出る。売れっ子の年の帯（busy）が出る（D-020 (2)）', function (ctx) {
    if (ctx.params.preset) return { ok: true, detail: 'ふつうの見本だけで見る' };
    var saved = app.view;
    try {
      // view の写しで、1つ目の方針を選べない形にし、売れっ子の年の帯を足して描き直す（エンジンの文の形のまま）
      var v = JSON.parse(JSON.stringify(saved));
      var p0 = v.yearPlan.policies[0];
      p0.disabled = true;
      p0.disabledReason = p0.disabledReason || '自己テストの理由';
      v.yearPlan.busy = v.yearPlan.busy || { text: '自己テストの帯' };
      app.view = v;
      app.sel = null;
      ui.show('year');
      var b = root().querySelector('[data-policy="' + p0.key + '"]');
      if (!b) return '札がない';
      if (!b.disabled) return '選べない札が押せる形';
      if (text(b).indexOf(p0.disabledReason) < 0) return '理由が出ない';
      b.click();
      if (app.sel && app.sel.policy === p0.key) return '押すと選べてしまう';
      var band = root().querySelector('[data-busy]');
      if (!band || text(band) !== v.yearPlan.busy.text) return '売れっ子の年の帯が出ない';
      return { ok: true, detail: p0.label };
    } finally {
      app.view = saved;
      restore(ctx);
    }
  }, { screen: 'year' });
})();
