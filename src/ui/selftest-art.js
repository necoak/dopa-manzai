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

  // ---- 絵の大きさが縦横比の手がかりに頼らない（D-029。iPhone の Safari の下見積もりのまね） ----
  // iPhone の Safari は、グリッドの auto の列や縮みの幅を下見積もりするとき、割合の高さ＋aspect-ratio と
  // SVG の縦横比を解けず、SVG の既定の幅（300px）を使う。そのまねとして、.pp の aspect-ratio と中の SVG の
  // 幅・高さを一時的に auto にして測り、測り終えたらすぐ元に戻す（同じ処理の中で戻すので画面には出ない）。
  var HINTLESS_CSS = '.pp{aspect-ratio:auto!important}.pp>svg{width:auto!important;height:auto!important}';
  function withoutRatioHints(measure) {
    var st = document.createElement('style');
    st.setAttribute('data-selftest-hintless', '');
    st.textContent = HINTLESS_CSS;
    (document.head || document.documentElement).appendChild(st);
    try {
      void document.documentElement.offsetHeight;
      return measure();
    } finally {
      st.parentNode.removeChild(st);
      void document.documentElement.offsetHeight;
    }
  }
  function w(n) { return n ? n.getBoundingClientRect().width : 0; }
  function r1(x) { return Math.round(x * 10) / 10; }
  function same(a, b) { return Math.abs(a - b) < 0.5; }

  ui.registerSelfTest('gacha：絵の縦横比の手がかりを消しても、札の絵の列と字の列の幅が変わらず、字の列が札の半分以上（D-029）', function (ctx) {
    var cards = qa(ctx, '[data-member]');
    if (cards.length !== 2) return '札が ' + cards.length + ' 枚';
    function measure() {
      return cards.map(function (m) {
        return { card: m.clientWidth, art: w(m.querySelector('.member-art')), text: w(m.querySelector('.mh')) };
      });
    }
    var before = measure();
    var after = withoutRatioHints(measure);
    var bad = [];
    before.forEach(function (b, i) {
      var a = after[i];
      var tag = (i + 1) + '人目';
      if (!same(a.art, b.art) || !same(a.text, b.text)) bad.push(tag + '：絵 ' + r1(b.art) + '→' + r1(a.art) + '・字 ' + r1(b.text) + '→' + r1(a.text));
      if (b.text < b.card / 2 || a.text < a.card / 2) bad.push(tag + '：字の列 ' + r1(Math.min(a.text, b.text)) + '（札 ' + b.card + ' の半分未満）');
      if (b.art < 1) bad.push(tag + '：絵の幅が0');
    });
    if (bad.length) return bad.join('、');
    return { ok: true, detail: before.map(function (b) { return '絵 ' + r1(b.art) + '・字 ' + r1(b.text) + '／札 ' + b.card; }).join('、') };
  }, { screen: 'gacha' });

  ['year', 'yearEnd', 'ending'].forEach(function (screen) {
    ui.registerSelfTest(screen + '：絵の縦横比の手がかりを消しても、見出しの小さな2人と横の字の幅が変わらない（D-029）', function (ctx) {
      var d = qa(ctx, '.duo-art.mini')[0];
      if (!d) return '小さな2人がない';
      var head = d.parentNode;
      function measure() {
        var people = Array.prototype.map.call(d.querySelectorAll('.pp'), w);
        var rest = Array.prototype.filter.call(head.children, function (n) { return n !== d; }).map(w);
        return { duo: w(d), people: people, rest: rest };
      }
      var b = measure();
      var a = withoutRatioHints(measure);
      var bad = [];
      if (!same(a.duo, b.duo)) bad.push('2人の幅 ' + r1(b.duo) + '→' + r1(a.duo));
      b.people.forEach(function (x, i) { if (!same(x, a.people[i])) bad.push((i + 1) + '人目 ' + r1(x) + '→' + r1(a.people[i])); });
      b.rest.forEach(function (x, i) { if (!same(x, a.rest[i])) bad.push('横の字 ' + r1(x) + '→' + r1(a.rest[i])); });
      if (b.people.some(function (x) { return x < 1; })) bad.push('絵の幅が0');
      if (bad.length) return bad.join('、');
      return { ok: true, detail: '2人 ' + r1(b.duo) + '（' + b.people.map(r1).join('・') + '）' };
    }, { screen: screen });
  });

  ui.registerSelfTest('舞台：2人の箱は舞台の左右いっぱいで、絵の縦横比の手がかりを消しても2人が舞台の中央付近にいる（D-029）', function (ctx) {
    var arts = qa(ctx, '[data-stage-art]');
    if (!arts.length) return { ok: true, detail: '舞台なし' };
    function measure() {
      return arts.map(function (art) {
        var box = art.getBoundingClientRect();
        var on = art.querySelector('.duo-on');
        var kids = on ? Array.prototype.slice.call(on.children) : [];
        var o = on ? on.getBoundingClientRect() : null;
        if (!kids.length) return { box: box, on: o, mid: null };
        var l = kids[0].getBoundingClientRect().left;
        var rr = kids[kids.length - 1].getBoundingClientRect().right;
        return { box: box, on: o, mid: (l + rr) / 2 };
      });
    }
    var before = measure();
    var after = withoutRatioHints(measure);
    var bad = [];
    before.forEach(function (b, i) {
      var a = after[i];
      if (!b.on || b.mid === null) { bad.push('2人がいない'); return; }
      if (!same(b.on.left, b.box.left) || !same(b.on.width, b.box.width)) bad.push('2人の箱が左右いっぱいでない（' + r1(b.on.left - b.box.left) + '・' + r1(b.on.width) + '／' + r1(b.box.width) + '）');
      var center = b.box.left + b.box.width / 2;
      var tol = Math.max(2, b.box.width * 0.02);
      if (Math.abs(b.mid - center) > tol) bad.push('2人の中心が舞台の中央から ' + r1(b.mid - center) + 'px');
      if (Math.abs(a.mid - center) > tol) bad.push('手がかりなしで2人の中心が舞台の中央から ' + r1(a.mid - center) + 'px');
    });
    if (bad.length) return bad.join('、');
    return { ok: true, detail: '舞台 ' + arts.length + '・中央からのずれ ' + before.map(function (b) { return r1(b.mid - (b.box.left + b.box.width / 2)); }).join('・') };
  });

  ui.registerSelfTest('title：舞台の絵と2人の影がある', function (ctx) {
    var art = qa(ctx, '[data-stage-art]')[0];
    if (!art) return '舞台の絵がない';
    return personCount(art) === 2 ? { ok: true, detail: '舞台と2人の影' } : '2人の影が ' + personCount(art) + ' 人';
  }, { screen: 'title' });
})();
