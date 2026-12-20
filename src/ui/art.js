// ドパ漫の絵（D-026）。すべてコードで描く SVG と CSS（外部画像なし。既存の作品に似せない独自の簡単な絵）。
// - コンビの2人：役・見た目・コンビ名から作る数（名前のハッシュ）で、髪型・色・体形を決める。同じコンビならいつも同じ絵。
//   ゲームの乱数は使わない（見た目だけの数）。
// - 舞台：赤い幕・上からの照明・中央のマイク・手前の客席の頭。出来の段（客席の反応）で客席が動く。
// - 審査員12人の顔：肩書きに合う特徴の似顔絵風の顔。点が高いときの笑い顔は CSS で切り替える（.hot の中）。
// - 年表の行のアイコン。
// UI はゲームのルールを持たない：ここが読むのは view の役・見た目の key と名前だけ。
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;
  var el = ui.el;
  var app = ui.app;
  var doc = globalThis.document;

  // 名前から作る数（FNV-1a。見た目だけに使う）
  function hash(str) {
    var h = 2166136261;
    var s = String(str || '');
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h >>> 0;
  }
  function pick(list, h, salt) {
    return list[hash(h + ':' + salt) % list.length];
  }

  // SVG の文字列から要素を作る（文字列は数と色だけで組み、名前などの文は入れない）
  function svg(viewBox, inner, cls) {
    // HTML の読み取りに任せる（名前空間の文字列を成果物に入れないため。tools/check.mjs は http の参照を禁じる）
    var box = doc.createElement('span');
    box.innerHTML = '<svg viewBox="' + viewBox + '" aria-hidden="true" focusable="false"' + (cls ? ' class="' + cls + '"' : '') + '>' + inner + '</svg>';
    return box.firstChild;
  }

  // ---------------------------------------------------------------------
  // コンビの2人
  // ---------------------------------------------------------------------
  var SKIN = ['#f6d2b4', '#eebf96', '#dba57a', '#f3c9a5', '#e8b48c'];
  var HAIR = {
    plain: ['#2b2522', '#4a3426', '#1d1d2b', '#5e4430'],
    flashy: ['#f2c14e', '#ff8fb1', '#8fd3ff', '#c9a0ff'],
    striking: ['#ff5a36', '#36e07a', '#f4f6fc', '#b14dff'],
  };
  var CLOTH = {
    plain: ['#5b6b8c', '#6f7f5e', '#8c6b5b', '#4f7a8c', '#7d6a8f'],
    flashy: ['#ff6fa8', '#3fc6f0', '#ffcf3f', '#a98cff', '#5fe0b0'],
    striking: ['#ff3b3b', '#21c35a', '#ff9f1a', '#e83cff', '#2f6bff'],
  };
  // 髪型（頭の中心 30,30・半径13 に合わせた path）
  var HAIRS = {
    short: '<path d="M17 29 Q17 14 30 14 Q43 14 43 29 Q40 21 30 21 Q20 21 17 29Z"/>',
    side: '<path d="M17 30 Q16 14 31 14 Q44 15 43 28 L41 24 Q30 18 22 23 Q19 26 17 30Z"/>',
    bowl: '<path d="M16 31 Q15 13 30 13 Q45 13 44 31 L41 25 L19 25Z"/>',
    spiky: '<path d="M17 28 L15 18 L21 21 L22 11 L27 18 L30 8 L33 18 L38 11 L39 21 L45 18 L43 28 Q38 21 30 21 Q22 21 17 28Z"/>',
    pomp: '<path d="M17 28 Q15 15 24 12 Q30 4 41 9 Q47 13 43 28 Q40 20 30 20 Q21 20 17 28Z"/>',
    long: '<path d="M16 46 Q12 14 30 13 Q48 14 44 46 L40 46 L41 26 Q30 19 19 26 L20 46Z"/>',
    afro: '<circle cx="30" cy="24" r="17"/><circle cx="17" cy="30" r="7"/><circle cx="43" cy="30" r="7"/>',
    mohawk: '<path d="M26 22 L27 4 L33 4 L34 22Z"/><path d="M18 30 Q18 20 22 18 L22 24Z"/><path d="M42 30 Q42 20 38 18 L38 24Z"/>',
    bun: '<circle cx="30" cy="11" r="6"/><path d="M17 29 Q17 15 30 15 Q43 15 43 29 Q40 21 30 21 Q20 21 17 29Z"/>',
  };
  var HAIR_BY_LOOK = {
    plain: ['short', 'side', 'bowl', 'short', 'side'],
    flashy: ['pomp', 'long', 'side', 'bun', 'pomp'],
    striking: ['afro', 'mohawk', 'spiky', 'afro', 'bowl'],
  };

  // 1人の見た目の数（コンビ名・何人目・役・見た目から）
  function personSpec(member, comboName) {
    var look = (member && member.look) || 'plain';
    if (!HAIR[look]) look = 'plain';
    var role = (member && member.role) || 'boke';
    var seed = (comboName || '') + '#' + ((member && member.index) || 0) + '#' + role + '#' + look;
    return {
      look: look,
      role: role,
      skin: pick(SKIN, seed, 'skin'),
      hair: pick(HAIR[look], seed, 'hair'),
      hairStyle: pick(HAIR_BY_LOOK[look], seed, 'style'),
      cloth: pick(CLOTH[look], seed, 'cloth'),
      width: [12, 14, 17][hash(seed + ':w') % 3], // 体の半分の幅（細い・ふつう・丸い）
      tie: pick(['#f4f6fc', '#14162a', '#ffe45c', '#ff7a72'], seed, 'tie'),
      glasses: role === 'tsukkomi' && hash(seed + ':g') % 3 === 0,
      brow: look === 'striking' || hash(seed + ':b') % 4 === 0,
    };
  }

  // 1人の絵（viewBox 0 0 60 100。足もとが 100）。silhouette なら黒い影で描く
  function personSvg(s, silhouette) {
    var w = s.width;
    var c = silhouette ? '#0a0612' : s.cloth;
    var skin = silhouette ? '#0a0612' : s.skin;
    var hair = silhouette ? '#0a0612' : s.hair;
    var dark = silhouette ? '#0a0612' : '#1b1b2a';
    var parts = [];
    // 脚と靴
    parts.push('<rect x="' + (30 - w + 3) + '" y="76" width="' + (w - 4) + '" height="20" rx="3" fill="' + dark + '"/>');
    parts.push('<rect x="' + (31) + '" y="76" width="' + (w - 4) + '" height="20" rx="3" fill="' + dark + '"/>');
    parts.push('<ellipse cx="' + (30 - w / 2 + 1) + '" cy="97" rx="' + (w / 2 + 2) + '" ry="3" fill="' + dark + '"/>');
    parts.push('<ellipse cx="' + (30 + w / 2 - 1) + '" cy="97" rx="' + (w / 2 + 2) + '" ry="3" fill="' + dark + '"/>');
    // 体（服）
    parts.push('<path d="M' + (30 - w) + ' 80 Q' + (30 - w - 2) + ' 50 30 46 Q' + (30 + w + 2) + ' 50 ' + (30 + w) + ' 80Z" fill="' + c + '"/>');
    if (!silhouette) {
      if (s.look === 'striking') parts.push('<path d="M' + (30 - w + 2) + ' 60 H' + (30 + w - 2) + ' M' + (30 - w + 1) + ' 68 H' + (30 + w - 1) + '" stroke="rgba(255,255,255,0.45)" stroke-width="3"/>');
      // 襟とネクタイ
      parts.push('<path d="M25 47 L30 55 L35 47Z" fill="#f4f6fc"/>');
      parts.push('<path d="M29 53 L31 53 L32 66 L30 69 L28 66Z" fill="' + s.tie + '"/>');
    }
    // 腕（左は下げる。右はツッコミなら振り下ろす腕）
    parts.push('<g class="arm-l"><path d="M' + (30 - w + 1) + ' 52 Q' + (30 - w - 6) + ' 62 ' + (30 - w - 4) + ' 72" stroke="' + c + '" stroke-width="6" stroke-linecap="round" fill="none"/><circle cx="' + (30 - w - 4) + '" cy="73" r="3.5" fill="' + skin + '"/></g>');
    if (s.role === 'tsukkomi') {
      parts.push('<g class="arm"><path d="M' + (30 + w - 1) + ' 52 Q' + (30 + w + 8) + ' 46 ' + (30 + w + 12) + ' 38" stroke="' + c + '" stroke-width="6" stroke-linecap="round" fill="none"/><circle cx="' + (30 + w + 12) + '" cy="36" r="4" fill="' + skin + '"/></g>');
    } else {
      parts.push('<g class="arm"><path d="M' + (30 + w - 1) + ' 52 Q' + (30 + w + 6) + ' 62 ' + (30 + w + 4) + ' 72" stroke="' + c + '" stroke-width="6" stroke-linecap="round" fill="none"/><circle cx="' + (30 + w + 4) + '" cy="73" r="3.5" fill="' + skin + '"/></g>');
    }
    // 首と頭
    parts.push('<rect x="27" y="40" width="6" height="8" fill="' + skin + '"/>');
    parts.push('<circle cx="30" cy="30" r="13" fill="' + skin + '"/>');
    // 髪
    parts.push('<g fill="' + hair + '">' + HAIRS[s.hairStyle] + '</g>');
    if (!silhouette) {
      // 顔
      if (s.brow) parts.push('<path d="M22 25 L27 26 M33 26 L38 25" stroke="#1b1b2a" stroke-width="2" stroke-linecap="round"/>');
      parts.push('<circle cx="25" cy="30" r="1.8" fill="#1b1b2a"/><circle cx="35" cy="30" r="1.8" fill="#1b1b2a"/>');
      if (s.glasses) parts.push('<g fill="none" stroke="#1b1b2a" stroke-width="1.4"><circle cx="25" cy="30" r="4"/><circle cx="35" cy="30" r="4"/><path d="M29 30 H31"/></g>');
      if (s.role === 'boke') {
        parts.push('<path d="M24 35 Q30 42 36 35Z" fill="#8a2433"/>');
        parts.push('<circle cx="21" cy="35" r="2.4" fill="rgba(255,110,130,0.45)"/><circle cx="39" cy="35" r="2.4" fill="rgba(255,110,130,0.45)"/>');
      } else {
        parts.push('<path d="M25 36 Q30 38 35 36" stroke="#1b1b2a" stroke-width="1.8" fill="none" stroke-linecap="round"/>');
      }
      if (s.look === 'flashy') parts.push('<path d="M49 12 L51 17 L56 18 L51 20 L49 25 L47 20 L42 18 L47 17Z" fill="#fff3a8"/>');
    }
    return parts.join('');
  }

  // 1人（HTML の入れ物つき。役の class で動きを付ける）
  function person(member, comboName, opt) {
    var s = personSpec(member, comboName);
    var wrap = el('span', { class: 'pp role-' + s.role + ' look-' + s.look, 'data-art-person': s.role, 'aria-hidden': 'true' });
    wrap.appendChild(svg('0 0 60 100', personSvg(s, opt && opt.silhouette), 'psvg'));
    return wrap;
  }

  // マイク（スタンドつき）
  function mic() {
    var m = el('span', { class: 'mic-art', 'aria-hidden': 'true' });
    m.appendChild(svg('0 0 20 100', '<rect x="9" y="22" width="2" height="74" fill="#9aa3bd"/><ellipse cx="10" cy="97" rx="8" ry="2.5" fill="#6b738c"/><rect x="6" y="8" width="8" height="15" rx="4" fill="#3a3f52"/><rect x="7" y="9" width="6" height="7" rx="3" fill="#b9c4e2"/>'));
    return m;
  }

  // 2人を並べる（間にマイク）。members がなければ影の2人
  function duoNodes(combo, opt) {
    var members = (combo && combo.members) || [{ index: 0, role: 'boke', look: 'plain' }, { index: 1, role: 'tsukkomi', look: 'plain' }];
    var name = combo ? combo.name : 'dopa';
    // ボケを左、ツッコミを右に立たせる（右の人は左向きに反転して、ボケに向かって手を振り下ろす）
    members = members.slice().sort(function (a, b) { return (a.role === 'tsukkomi' ? 1 : 0) - (b.role === 'tsukkomi' ? 1 : 0); });
    var kids = [person(members[0], name, opt)];
    if (opt && opt.mic) kids.push(mic());
    if (members[1]) kids.push(person(members[1], name, opt));
    return kids;
  }

  // 小さな2人（見出し・カードの飾り）
  function duo(combo, opt) {
    return el('span', { class: 'duo-art' + (opt && opt.cls ? ' ' + opt.cls : ''), 'data-art-duo': true, 'aria-hidden': 'true', 'data-allow-overflow': true }, duoNodes(combo, opt));
  }

  // ---------------------------------------------------------------------
  // 舞台
  // ---------------------------------------------------------------------
  var AUDIENCE = 11; // 客席の頭の数（見せ方だけ）
  function stage(combo, opt) {
    opt = opt || {};
    var live = app.live && !ui.reducedMotion();
    var heads = [];
    for (var i = 0; i < AUDIENCE; i++) {
      heads.push(el('span', { class: 'ah', style: '--i:' + i }, [el('span', { class: 'aa', 'aria-hidden': 'true' })]));
    }
    var node = el('div', {
      class: 'stage-art' + (live ? ' live' : ' still') + (opt.cls ? ' ' + opt.cls : '') + (opt.empty ? ' empty' : ''),
      'data-stage-art': true,
      'data-react': opt.react || 'wait',
      'aria-hidden': 'true',
      'data-allow-overflow': true,
    }, [
      el('span', { class: 'beam b1' }),
      el('span', { class: 'beam b2' }),
      el('span', { class: 'floor' }),
      el('span', { class: 'curtain l' }),
      el('span', { class: 'curtain r' }),
      el('span', { class: 'valance' }),
      el('span', { class: 'duo-on' }, duoNodes(combo, { mic: true, silhouette: opt.silhouette })),
      el('span', { class: 'aud' }, heads),
    ]);
    return node;
  }

  // 客席の反応（silence／giggle／haha／laugh／uproar）を、いま表示している舞台に出す
  function react(name, scope) {
    var root = scope || doc.getElementById('app') || doc;
    var list = root.querySelectorAll ? root.querySelectorAll('[data-stage-art]') : [];
    Array.prototype.forEach.call(list, function (n) { n.setAttribute('data-react', name || 'wait'); });
  }
  function reactionOf(perform) {
    if (!perform) return 'wait';
    return (ui.crowd && ui.crowd.reactionOf(perform.key)) || 'wait';
  }

  // 客席の音を鳴らすときに、舞台の客席も動かす（音が切れていても動く）
  if (ui.crowd && typeof ui.crowd.react === 'function') {
    var origReact = ui.crowd.react;
    ui.crowd.react = function (key, opt) {
      try {
        // 本番の遊びのときだけ（見本・自己テストの止まった見た目は、画面を描いたときの反応のまま）
        if (app.live) react(ui.crowd.reactionOf(key));
      } catch (e) {
        /* 絵が動かなくても遊べる */
      }
      return origReact.apply(ui.crowd, arguments);
    };
  }

  // ---------------------------------------------------------------------
  // 審査員の顔（viewBox 0 0 40 40）
  // ---------------------------------------------------------------------
  var EYES = '<g class="e-n"><circle cx="15" cy="20" r="1.7" fill="#1b1b2a"/><circle cx="25" cy="20" r="1.7" fill="#1b1b2a"/></g>' +
    '<g class="e-s" fill="none" stroke="#1b1b2a" stroke-width="1.6" stroke-linecap="round"><path d="M12.5 21 Q15 18 17.5 21"/><path d="M22.5 21 Q25 18 27.5 21"/></g>';
  var MOUTH_SMILE = '<path class="m-s" d="M14 26 Q20 33 26 26Z" fill="#8a2433"/>';
  function mouth(d) {
    return '<path class="m-n" d="' + d + '" stroke="#1b1b2a" stroke-width="1.6" fill="none" stroke-linecap="round"/>' + MOUTH_SMILE;
  }
  // 審査員の key ごとの特徴（肩書きに合わせた独自の絵。実在の人物に似せない）
  var FACES = {
    // 重鎮：白髪、太い眉、への字
    gonda: { skin: '#eebf96', bg: '#3a3550', under: '<path d="M8 18 Q8 6 20 6 Q32 6 32 18 Q28 11 20 11 Q12 11 8 18Z" fill="#eef0f6"/>',
      over: '<path d="M11 15 L18 16.5 M22 16.5 L29 15" stroke="#eef0f6" stroke-width="3" stroke-linecap="round"/>', mouth: 'M15 28 Q20 25 25 28' },
    // 理論派：眼鏡、七三
    makabe: { skin: '#f3c9a5', bg: '#24406a', under: '<path d="M8 19 Q8 6 21 6 Q32 7 32 18 L30 14 Q22 9 14 13 Q10 15 8 19Z" fill="#23232e"/>',
      over: '<g fill="none" stroke="#14162a" stroke-width="1.5"><rect x="10.5" y="16.5" width="9" height="7" rx="2"/><rect x="20.5" y="16.5" width="9" height="7" rx="2"/></g>', mouth: 'M16 27 H24' },
    // 辛口：つり目、とがった髪
    onimaru: { skin: '#eebf96', bg: '#5a2433', under: '<path d="M8 18 L7 9 L12 11 L14 4 L18 10 L21 3 L24 10 L28 4 L29 11 L33 9 L32 18 Q27 11 20 11 Q13 11 8 18Z" fill="#7a1f2b"/>',
      over: '<path d="M11 18 L18 20 M22 20 L29 18" stroke="#1b1b2a" stroke-width="2" stroke-linecap="round"/>', eyes: '<g class="e-n" stroke="#1b1b2a" stroke-width="1.8" stroke-linecap="round"><path d="M13 22 L17.5 20.5"/><path d="M22.5 20.5 L27 22"/></g>', mouth: 'M15 28 Q20 25.5 25 28' },
    // 人情派：丸顔、笑顔、おだんご
    yunohana: { skin: '#f6d2b4', bg: '#5a3a2a', round: true, under: '<circle cx="20" cy="5" r="4" fill="#6b4a2f"/><path d="M6 20 Q6 7 20 7 Q34 7 34 20 Q30 12 20 12 Q10 12 6 20Z" fill="#6b4a2f"/>',
      over: '<circle cx="11" cy="25" r="2.5" fill="rgba(255,110,130,0.5)"/><circle cx="29" cy="25" r="2.5" fill="rgba(255,110,130,0.5)"/>', mouth: 'M15 26 Q20 30 25 26', smileEyes: true },
    // 新しもの好き：派手な髪色、星の耳飾り
    hayase: { skin: '#f3c9a5', bg: '#3a2a6a', under: '<path d="M7 26 Q5 6 20 5 Q36 6 33 26 L30 26 L31 14 Q20 8 10 15 L10 26Z" fill="#ff5fb3"/><path d="M20 5 Q26 4 30 9 L24 10Z" fill="#5fe0ff"/>',
      over: '<path d="M8 27 L9 29 L11 29.3 L9.5 30.6 L10 33 L8 31.6 L6 33 L6.5 30.6 L5 29.3 L7 29Z" fill="#ffe45c"/>', mouth: 'M15 26.5 Q20 29 25 26.5' },
    // 大御所：和服の衿、なでつけた灰色の髪
    daimon: { skin: '#e8b48c', bg: '#2a3a3a', under: '<path d="M8 17 Q9 6 20 6 Q31 6 32 17 Q27 9 20 10 Q13 10 8 17Z" fill="#8f96a6"/>',
      body: '<path d="M4 40 Q6 32 20 32 Q34 32 36 40Z" fill="#2f4f4a"/><path d="M14 32 L20 40 L26 32" stroke="#e9e2cf" stroke-width="2.5" fill="none"/>', mouth: 'M15 27 Q20 29 25 27' },
    // 職人肌：手ぬぐいの鉢巻き
    nomita: { skin: '#dba57a', bg: '#2a3550', under: '<path d="M8 18 Q8 8 20 8 Q32 8 32 18Z" fill="#2b2522"/>',
      over: '<rect x="7.5" y="11" width="25" height="5" rx="2" fill="#3f7bd6"/><path d="M31 13 L36 10 L35 16Z" fill="#3f7bd6"/><path d="M10 13.5 H30" stroke="#f4f6fc" stroke-width="1" stroke-dasharray="2 2"/>', mouth: 'M16 27.5 H24' },
    // 放送作家：キャップ
    fudesaka: { skin: '#f3c9a5', bg: '#2a4a3a', under: '',
      over: '<path d="M8 15 Q8 5 20 5 Q32 5 32 15Z" fill="#e2553a"/><path d="M20 15 H38 Q37 18 30 17 L20 17Z" fill="#c2402a"/><circle cx="20" cy="5.5" r="1.5" fill="#c2402a"/>', mouth: 'M15.5 27 Q20 29.5 24.5 27' },
    // 劇場の支配人：蝶ネクタイ、口ひげ
    tomoshibi: { skin: '#eebf96', bg: '#4a2a4a', under: '<path d="M8 17 Q9 6 20 6 Q31 6 32 17 L29 13 Q20 9 11 13Z" fill="#3a2a22"/>',
      over: '<path d="M14 25.5 Q17 23.5 20 25 Q23 23.5 26 25.5 Q23 26.5 20 25.8 Q17 26.5 14 25.5Z" fill="#3a2a22"/>', body: '<path d="M6 40 Q8 33 20 33 Q32 33 34 40Z" fill="#23232e"/><path d="M14 33.5 L20 36 L14 38.5Z M26 33.5 L20 36 L26 38.5Z" fill="#e0304a"/><circle cx="20" cy="36" r="1.5" fill="#e0304a"/>', mouth: 'M16 28.5 Q20 29.5 24 28.5' },
    // コント一筋：中折れ帽
    makuai: { skin: '#f6d2b4', bg: '#3a3a2a', under: '',
      over: '<path d="M4 14 Q20 10 36 14 Q33 16 20 15 Q7 16 4 14Z" fill="#2a2a3a"/><path d="M10 13 Q10 3 20 3 Q30 3 30 13Z" fill="#2a2a3a"/><rect x="10" y="10" width="20" height="2.5" fill="#c9a0ff"/>', mouth: 'M15 27 Q20 30 25 27' },
    // 寄席の古株：はげ頭に横の髪、扇子
    kamenoya: { skin: '#e8b48c', bg: '#4a3a22', under: '<path d="M6 22 Q6 15 9 13 L10 22Z M34 22 Q34 15 31 13 L30 22Z" fill="#d8d8de"/>',
      over: '<path d="M30 40 L38 26 Q40 32 39 40Z" fill="#f4e7c2"/><path d="M30 40 L38 26 M30 40 L39 30 M30 40 L39.5 35" stroke="#b5532c" stroke-width="0.8"/>', mouth: 'M15 27 Q20 30 25 27', smileEyes: true },
    // 若手の兄貴分：ジャケットの襟、短い髪
    anizaki: { skin: '#dba57a', bg: '#1f3a5a', under: '<path d="M8 17 L9 8 Q20 3 31 8 L32 17 Q27 10 20 10 Q13 10 8 17Z" fill="#1d1d2b"/>',
      body: '<path d="M4 40 Q6 32 20 32 Q34 32 36 40Z" fill="#3a3f8f"/><path d="M15 32 L20 40 L25 32" fill="#f4f6fc"/><path d="M15 32 L18 40 M25 32 L22 40" stroke="#262a6a" stroke-width="2"/>', mouth: 'M14.5 26.5 Q20 30.5 25.5 26.5' },
  };
  function face(key, opt) {
    var f = FACES[key] || { skin: '#f3c9a5', bg: '#2a3550', under: '', mouth: 'M16 27 H24' };
    var body = f.body || '<path d="M6 40 Q8 33 20 33 Q32 33 34 40Z" fill="#4a5680"/>';
    var head = f.round ? '<ellipse cx="20" cy="21" rx="13" ry="12" fill="' + f.skin + '"/>' : '<ellipse cx="20" cy="20" rx="11" ry="12.5" fill="' + f.skin + '"/>';
    var eyes = f.eyes ? f.eyes + '<g class="e-s" fill="none" stroke="#1b1b2a" stroke-width="1.6" stroke-linecap="round"><path d="M12.5 21 Q15 18 17.5 21"/><path d="M22.5 21 Q25 18 27.5 21"/></g>' : EYES;
    var inner = '<circle cx="20" cy="20" r="20" fill="' + f.bg + '"/>' + body + head + (f.under || '') + eyes + mouth(f.mouth) + (f.over || '');
    var node = el('span', { class: 'face-art' + (opt && opt.smile ? ' smile' : '') + (f.smileEyes ? ' kind' : '') + (opt && opt.cls ? ' ' + opt.cls : ''), 'data-face': key, 'aria-hidden': 'true' });
    node.appendChild(svg('0 0 40 40', inner));
    return node;
  }

  // ---------------------------------------------------------------------
  // 年表の行のアイコン（viewBox 0 0 20 20）
  // ---------------------------------------------------------------------
  var ICONS = {
    theater: '<path d="M2 4 H18 V16 H2Z" fill="#7a1f2b"/><path d="M2 4 Q6 10 5 16 H2Z M18 4 Q14 10 15 16 H18Z" fill="#c21d34"/><circle cx="10" cy="11" r="2" fill="#ffe45c"/>',
    writing: '<rect x="4" y="2" width="12" height="16" rx="1.5" fill="#f4f6fc"/><path d="M6.5 6 H13.5 M6.5 9 H13.5 M6.5 12 H11" stroke="#5b6b8c" stroke-width="1.2"/><path d="M12 17 L18 8 L19.5 9 L13.5 18Z" fill="#ffe45c"/>',
    tv: '<rect x="2" y="5" width="16" height="11" rx="2" fill="#3fc6f0"/><rect x="4" y="7" width="12" height="7" rx="1" fill="#14162a"/><path d="M7 2 L10 5 L13 2" stroke="#b9c4e2" stroke-width="1.3" fill="none"/>',
    underground: '<path d="M2 16 H18" stroke="#b9c4e2" stroke-width="1.5"/><path d="M5 16 V9 L10 5 L15 9 V16" fill="#3a2a5a"/><path d="M10 7 L11 10 L14 10 L11.5 12 L12.5 15 L10 13 L7.5 15 L8.5 12 L6 10 L9 10Z" fill="#c9a0ff"/>',
    drink: '<path d="M4 4 H11 L10 17 H5Z" fill="#ffcf3f"/><path d="M4 4 H11 V7 H4Z" fill="#f4f6fc"/><path d="M11 7 Q15 7 14.5 11 Q14 13 10.5 13" stroke="#ffcf3f" stroke-width="1.6" fill="none"/>',
    cup: '<path d="M5 3 H15 V7 Q15 12 10 12 Q5 12 5 7Z" fill="#ffe45c"/><path d="M5 5 H2.5 Q2.5 9 5.5 9 M15 5 H17.5 Q17.5 9 14.5 9" stroke="#ffe45c" stroke-width="1.3" fill="none"/><rect x="9" y="12" width="2" height="3" fill="#ffe45c"/><rect x="6" y="15" width="8" height="2.5" rx="1" fill="#ffe45c"/>',
    entry: '<rect x="4" y="2" width="12" height="16" rx="1.5" fill="#8ff0b8"/><path d="M7 10 L9.5 12.5 L14 7" stroke="#14162a" stroke-width="1.8" fill="none" stroke-linecap="round"/>',
    fork: '<path d="M10 18 V10 L4 4 M10 10 L16 4" stroke="#ffe45c" stroke-width="2.2" fill="none" stroke-linecap="round"/><path d="M2 4 L6 2 L5 6Z M18 4 L14 2 L15 6Z" fill="#ffe45c"/>',
    incident: '<path d="M10 2 L19 17 H1Z" fill="#ff7a72"/><rect x="9" y="7" width="2" height="5" fill="#14162a"/><rect x="9" y="13.5" width="2" height="2" fill="#14162a"/>',
    rest: '<circle cx="10" cy="10" r="8" fill="#5b6b8c"/><path d="M6 10 H14" stroke="#f4f6fc" stroke-width="2.2" stroke-linecap="round"/>',
    jackpot: '<path d="M10 1 L12.6 7 L19 7.4 L14 11.4 L15.8 18 L10 14.3 L4.2 18 L6 11.4 L1 7.4 L7.4 7Z" fill="#ffe45c" stroke="#ff9f1a" stroke-width="1"/>',
    money: '<circle cx="10" cy="10" r="8" fill="#ffcf3f"/><circle cx="10" cy="10" r="5.5" fill="none" stroke="#b07a12" stroke-width="1.2"/><path d="M7.5 7 L10 10 L12.5 7 M10 10 V14 M7.5 11 H12.5" stroke="#b07a12" stroke-width="1.2" fill="none"/>',
    calendar: '<rect x="3" y="4" width="14" height="13" rx="1.5" fill="#f4f6fc"/><rect x="3" y="4" width="14" height="4" fill="#ff7a72"/><path d="M6 11 H8 M9 11 H11 M12 11 H14 M6 14 H8 M9 14 H11" stroke="#5b6b8c" stroke-width="1.4"/>',
    mic: '<rect x="7" y="2" width="6" height="10" rx="3" fill="#b9c4e2"/><path d="M5 9 Q5 14 10 14 Q15 14 15 9 M10 14 V18 M7 18 H13" stroke="#b9c4e2" stroke-width="1.4" fill="none"/>',
  };
  var KIND_ICON = { qualifier: 'cup', entry: 'entry', fork: 'fork', choice: 'fork', incident: 'incident', rest: 'rest', champion: 'tv', offseason: 'calendar' };
  // 行の種類からアイコンの名前（活動の行は今年の方針の key。見せ方だけ）
  function rowIconName(r, policyKey) {
    if (!r) return 'mic';
    if (r.jackpot) return 'jackpot';
    if (r.kind === 'activity') return ICONS[policyKey] ? policyKey : 'mic';
    if (KIND_ICON[r.kind]) return KIND_ICON[r.kind];
    if (typeof r.money === 'number' && r.money !== 0) return 'money';
    return 'mic';
  }
  function icon(name) {
    var n = ICONS[name] ? name : 'mic';
    var node = el('span', { class: 'icon-art i-' + n, 'data-icon': n, 'aria-hidden': 'true' });
    node.appendChild(svg('0 0 20 20', ICONS[n]));
    return node;
  }

  ui.art = {
    hash: hash,
    personSpec: personSpec,
    person: person,
    duo: duo,
    stage: stage,
    react: react,
    reactionOf: reactionOf,
    face: face,
    faceKeys: function () { return Object.keys(FACES); },
    icon: icon,
    rowIconName: rowIconName,
    iconNames: function () { return Object.keys(ICONS); },
  };
})();
