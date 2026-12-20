// 絵（D-026）の自己テスト。検査用の1枚だけに入る（本番の1枚には入らない）。
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;
  var app = ui.app;

  function qa(ctx, sel) {
    return ctx.root ? Array.prototype.slice.call(ctx.root.querySelectorAll(sel)) : [];
  }
  function personCount(node) {
    return node ? node.querySelectorAll('[data-art-person] > svg').length : 0;
  }

  ui.registerSelfTest('stage：舞台（幕・マイク・客席）と2人の SVG があり、客席が出来の段の反応になっている', function (ctx) {
    var s = app.view && app.view.stage;
    var art = qa(ctx, '[data-stage-art]')[0];
    if (s && !s.result && s.field && s.field.length) return { ok: true, detail: '披露の前の顔ぶれの表示（舞台は披露で出す）' };
    if (!art) return '舞台の絵がない';
    if (personCount(art) !== 2) return '2人の SVG が ' + personCount(art) + ' 人';
    if (!art.querySelector('.mic-art > svg')) return 'マイクがない';
    if (!art.querySelector('.curtain.l') || !art.querySelector('.curtain.r')) return '幕がない';
    var heads = art.querySelectorAll('.aud .ah').length;
    if (heads < 6) return '客席の頭が ' + heads;
    var want = s && s.result ? ui.art.reactionOf(s.result.perform) : 'wait';
    if (art.getAttribute('data-react') !== want) return '客席の反応 ' + art.getAttribute('data-react') + '（期待 ' + want + '）';
    return { ok: true, detail: '2人・マイク・幕・客席' + heads + '・反応 ' + want };
  }, { screen: 'stage' });

  ui.registerSelfTest('stage・final・vote：見本では絵が動かない（終わらないアニメーションを見本に入れない）', function (ctx) {
    var arts = qa(ctx, '[data-stage-art]');
    if (!arts.length) return { ok: true, detail: '舞台なし' };
    var moving = [];
    arts.forEach(function (a) {
      if (a.classList.contains('live')) moving.push('live');
      Array.prototype.forEach.call(a.querySelectorAll('.ah, .pp, .arm'), function (n) {
        if (getComputedStyle(n).animationName !== 'none') moving.push(n.className.baseVal || n.className);
      });
    });
    return moving.length ? '動いている：' + moving.slice(0, 3).join('、') : { ok: true, detail: '止まっている' };
  });

  ui.registerSelfTest('final・vote：舞台の絵がある', function (ctx) {
    var art = qa(ctx, '[data-stage-art]')[0];
    if (!art) return '舞台の絵がない';
    if (personCount(art) !== 2) return '2人の SVG が ' + personCount(art) + ' 人';
    return { ok: true, detail: '舞台と2人' + (art.classList.contains('empty') ? '（相手の組の番で2人は隠す）' : '') };
  }, { screen: 'final' });
  ui.registerSelfTest('vote：舞台と2人の絵がある', function (ctx) {
    var art = qa(ctx, '[data-stage-art]')[0];
    if (!art) return '舞台の絵がない';
    return personCount(art) === 2 ? { ok: true, detail: '舞台と2人' } : '2人の SVG が ' + personCount(art) + ' 人';
  }, { screen: 'vote' });

  ui.registerSelfTest('final：90点以上の審査員の顔が笑い顔', function (ctx) {
    var bad = [];
    var hot = qa(ctx, '.sc.hot');
    hot.forEach(function (c) {
      var m = c.querySelector('.face-art .m-s');
      if (!m || getComputedStyle(m).display === 'none') bad.push(c.getAttribute('data-judge'));
    });
    var faces = qa(ctx, '.sc .face-art').length;
    if (faces && faces !== qa(ctx, '.sc').length) return '顔のない点の枠がある';
    return bad.length ? '笑っていない：' + bad.join('、') : { ok: true, detail: '顔 ' + faces + '・90点以上 ' + hot.length };
  }, { screen: 'final' });

  ui.registerSelfTest('judges：審査員12人の顔があり、みんな違う絵', function (ctx) {
    var faces = qa(ctx, '.jcard .face-art');
    var keys = {};
    var pics = {};
    faces.forEach(function (f) {
      keys[f.getAttribute('data-face')] = true;
      pics[f.innerHTML] = true;
    });
    if (faces.length !== 12) return '顔が ' + faces.length;
    if (Object.keys(keys).length !== 12 || Object.keys(pics).length !== 12) return '同じ顔がある';
    if (faces.some(function (f) { return !f.querySelector('svg'); })) return 'SVG のない顔がある';
    return { ok: true, detail: '12人の顔' };
  }, { screen: 'judges' });

  ui.registerSelfTest('gacha：引いた2人の絵があり、同じコンビならいつも同じ絵', function (ctx) {
    var c = app.view && app.view.combo;
    var cards = qa(ctx, '[data-member]');
    var n = 0;
    cards.forEach(function (m) { n += personCount(m); });
    if (!c || n !== c.members.length || n !== 2) return '2人の絵が ' + n + ' 人';
    var a = ui.art.duo(c).innerHTML;
    var b = ui.art.duo(JSON.parse(JSON.stringify(c))).innerHTML;
    if (a !== b) return '同じコンビで絵が変わる';
    return { ok: true, detail: '2人の絵（' + c.members.map(function (m) { return m.roleLabel + '・' + m.lookLabel; }).join('／') + '）' };
  }, { screen: 'gacha' });

  ui.registerSelfTest('timeline：年表の行ごとにアイコンがある', function (ctx) {
    var rows = qa(ctx, '.trow');
    var miss = rows.filter(function (r) { return !r.querySelector('.icon-art > svg'); });
    if (!rows.length) return { ok: true, detail: '行なし' };
    return miss.length ? 'アイコンのない行 ' + miss.length : { ok: true, detail: rows.length + '行' };
  }, { screen: 'timeline' });

  ['year', 'yearEnd', 'ending'].forEach(function (screen) {
    ui.registerSelfTest(screen + '：上のほうに2人の小さな絵がある', function (ctx) {
      var d = qa(ctx, '[data-art-duo]')[0];
      if (!d) return '2人の絵がない';
      return personCount(d) === 2 ? { ok: true, detail: '2人' } : '2人の絵が ' + personCount(d) + ' 人';
    }, { screen: screen });
  });

  ui.registerSelfTest('title：舞台の絵と2人の影がある', function (ctx) {
    var art = qa(ctx, '[data-stage-art]')[0];
    if (!art) return '舞台の絵がない';
    return personCount(art) === 2 ? { ok: true, detail: '舞台と2人の影' } : '2人の影が ' + personCount(art) + ' 人';
  }, { screen: 'title' });
})();
