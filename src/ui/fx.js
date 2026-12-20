// ドパ漫の演出の部品（0.2.1。D-020 (8)〜(10)）：効果音（Web Audio の合成音だけ。外部ファイルなし）、
// ウケたときの派手さ（画面のフラッシュ・小さな揺れ・紙吹雪・大きな文字）、優勝の画面全面の演出、音を切るボタン。
// ゲームのルールは持たない。画面が「いつ鳴らすか・いつ出すか」を決めて呼ぶ。
// - 音：最初の押し（pointerdown・keydown）で AudioContext を作る。音を切る設定は localStorage に try/catch で（ui.store）
// - 派手さ：本番の遊び（app.live）のときだけ。動きを減らす設定では、揺れ・フラッシュ・紙吹雪を出さず、大きな文字だけを短く出す
// - 優勝の全面の演出：見本（vote:win）でも出す。見本では紙吹雪を止めた見た目（毎回同じ見た目）
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;
  var el = ui.el;
  var app = ui.app;
  var doc = globalThis.document;

  // 見せ方の値（ミリ秒・個数。ゲームの数値ではない）
  var FX = {
    burst: 1300, // フラッシュ・大きな文字・紙吹雪を出しておく間
    small: 900, // 小さな知らせ（暫定1位など）を出しておく間
    reducedText: 600, // 動きを減らす設定で大きな文字を出しておく間
    confetti: 28, // 紙吹雪の数（ウケたとき）
    confettiWin: 44, // 紙吹雪の数（優勝）
    colors: 6, // 紙吹雪の色の数（CSS の .cf.c0〜c5）
  };

  // ---------------------------------------------------------------------
  // 効果音
  // ---------------------------------------------------------------------
  var snd = { ctx: null, muted: false, loaded: false, master: null };

  function soundKey() {
    var s = (Dopa.config && Dopa.config.storage) || {};
    return (s.key || 'dopa-manzai') + '.sound';
  }
  function loadMute() {
    if (snd.loaded) return;
    snd.loaded = true;
    try {
      snd.muted = ui.store.read(soundKey()) === 'off';
    } catch (e) {
      snd.muted = false;
    }
  }

  // 最初の押しで AudioContext を作る（ブラウザは押す前の音を止める）
  function ensureCtx() {
    if (snd.ctx) {
      try {
        if (snd.ctx.state === 'suspended') snd.ctx.resume();
      } catch (e) {
        /* 鳴らなくても遊べる */
      }
      return snd.ctx;
    }
    try {
      var AC = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!AC) return null;
      snd.ctx = new AC();
      snd.master = snd.ctx.createGain();
      snd.master.gain.value = 0.5;
      snd.master.connect(snd.ctx.destination);
    } catch (e) {
      snd.ctx = null;
    }
    return snd.ctx;
  }
  if (doc && doc.addEventListener) {
    doc.addEventListener('pointerdown', ensureCtx, true);
    doc.addEventListener('keydown', ensureCtx, true);
  }

  // 1つの音（周波数 f から f2 へ、dur 秒、波形、音量、t 秒後）
  function tone(f, dur, type, vol, t, f2) {
    var c = snd.ctx;
    var at = c.currentTime + (t || 0);
    var o = c.createOscillator();
    var g = c.createGain();
    o.type = type || 'square';
    o.frequency.setValueAtTime(f, at);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, at + dur);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol || 0.1, at + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    o.connect(g);
    g.connect(snd.master);
    o.start(at);
    o.stop(at + dur + 0.02);
  }
  // 歓声のようなざわめき（白い雑音を帯域で絞る）
  function cheer(dur, vol, t) {
    var c = snd.ctx;
    var at = c.currentTime + (t || 0);
    var len = Math.floor(c.sampleRate * dur);
    var buf = c.createBuffer(1, len, c.sampleRate);
    var d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    var src = c.createBufferSource();
    src.buffer = buf;
    var bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1400;
    bp.Q.value = 0.7;
    var g = c.createGain();
    g.gain.setValueAtTime(vol || 0.2, at);
    src.connect(bp);
    bp.connect(g);
    g.connect(snd.master);
    src.start(at);
  }
  function arp(notes, step, dur, type, vol, t0) {
    notes.forEach(function (f, i) { tone(f, dur, type, vol, (t0 || 0) + i * step); });
  }

  // 音の一覧（名前 → 鳴らし方）。opt.i は「何番目か」（点が止まる音を少しずつ高くする）
  var SOUNDS = {
    tap: function () { tone(660, 0.05, 'square', 0.04); },
    spin: function () { tone(1100, 0.025, 'square', 0.025); },
    stop: function () { tone(520, 0.07, 'triangle', 0.14); tone(1040, 0.09, 'triangle', 0.08, 0.03); },
    uke: function () { arp([523, 659, 784], 0.07, 0.14, 'triangle', 0.14); },
    big: function () {
      arp([523, 659, 784, 1047], 0.06, 0.18, 'square', 0.09);
      [523, 659, 784, 1047].forEach(function (f) { tone(f, 0.6, 'triangle', 0.07, 0.26); });
      cheer(0.9, 0.18, 0.05);
    },
    flop: function () { tone(330, 0.5, 'sawtooth', 0.08, 0, 110); tone(220, 0.25, 'triangle', 0.08, 0.5, 180); },
    score: function (o) { tone(620 + Math.min(10, (o && o.i) || 0) * 55, 0.06, 'square', 0.05); },
    hot: function () { tone(1320, 0.12, 'triangle', 0.12); tone(1760, 0.16, 'triangle', 0.08, 0.05); },
    vote: function (o) {
      if (o && o.me) { tone(784, 0.08, 'square', 0.08); tone(1175, 0.14, 'square', 0.08, 0.07); return; }
      tone(587, 0.08, 'triangle', 0.1);
    },
    rank: function () { arp([784, 988, 1175, 1568], 0.05, 0.12, 'square', 0.07); },
    pass: function () { arp([659, 988], 0.08, 0.16, 'triangle', 0.14); },
    out: function () { tone(392, 0.2, 'triangle', 0.1); tone(294, 0.3, 'triangle', 0.1, 0.18); },
    fanfare: function () {
      var s = 0.13;
      arp([392, 392, 392, 523], s, 0.12, 'square', 0.1);
      arp([659, 784], s, 0.14, 'square', 0.1, 4 * s);
      [523, 659, 784, 1047].forEach(function (f) { tone(f, 1.2, 'square', 0.06, 6 * s); });
      [262, 392].forEach(function (f) { tone(f, 1.2, 'triangle', 0.1, 6 * s); });
      cheer(1.8, 0.22, 6 * s);
    },
  };

  ui.sound = {
    muted: function () {
      loadMute();
      return snd.muted;
    },
    setMuted: function (m) {
      loadMute();
      snd.muted = !!m;
      try {
        ui.store.write(soundKey(), snd.muted ? 'off' : 'on');
      } catch (e) {
        /* 保存できなくても遊べる */
      }
    },
    // 鳴らす（本番の遊びで、音を切っていなくて、AudioContext があるときだけ。作るのは最初の押し）
    play: function (name, opt) {
      if (!app.live || ui.sound.muted()) return false;
      var fn = SOUNDS[name];
      if (!fn || !snd.ctx) return false;
      try {
        if (snd.ctx.state === 'suspended') snd.ctx.resume();
        fn(opt || {});
        return true;
      } catch (e) {
        return false;
      }
    },
    names: function () {
      return Object.keys(SOUNDS);
    },
  };

  // 出来の役に合う音と派手さ（大ウケ以上は派手に。役の上下は config の performReel.top・flop を読むだけ）
  function topTiers() {
    try {
      return Dopa.config.performReel.top || [];
    } catch (e) {
      return [];
    }
  }
  function flopTier() {
    try {
      return Dopa.config.performReel.flop;
    } catch (e) {
      return null;
    }
  }
  ui.isBigPerform = function (perform) {
    return !!(perform && topTiers().indexOf(perform.key) >= 0);
  };
  // 出来のリールが止まったときに呼ぶ（音、大ウケ以上なら画面の派手な演出）
  // 自分の披露：客席の反応の音（D-022）と、大ウケ以上の派手な演出、すべったときの「シーン…」
  ui.reactPerform = function (perform, screenNode) {
    if (!perform) return;
    ui.crowd.react(perform.key);
    if (ui.isBigPerform(perform)) {
      ui.sound.play('big');
      ui.fx.burst(perform.label + '！', 'big', screenNode);
    } else if (perform.key === flopTier()) {
      ui.fx.burst('シーン…', 'silence', screenNode);
    }
  };

  // ---------------------------------------------------------------------
  // 客席の反応の音（D-022）。笑い声は合成：「ha」の1音＝鋸波とノイズに母音「a」のフォルマント（帯域フィルタ2つ）と音量の包絡。
  // 「ハッハッハ」＝1音を音程と間隔を揺らして続ける。客席＝それを何人分か重ねる。拍手＝短いノイズの粒を重ねる。
  // 声の揺らぎは Math.random（音だけ。画面と遊びの結果には効かない）
  // ---------------------------------------------------------------------
  // 出来の段（config の performReel の key）→ 反応
  var REACTION = { flop: 'silence', meh: 'giggle', ok: 'haha', good: 'haha', great: 'laugh', roar: 'uproar' };
  // 反応ごとの声：人数、1人の「ha」の数、1音の間隔（秒）、声の高さ（Hz）、音量、拍手（秒。0 はなし）。small（相手の組）は人数・音量・長さを絞る
  var CROWD = {
    giggle: { people: 2, has: 3, gap: 0.13, pitch: 330, vol: 0.05, spread: 0.6, clap: 0 },
    haha: { people: 4, has: 4, gap: 0.16, pitch: 230, vol: 0.07, spread: 0.25, clap: 0 },
    laugh: { people: 9, has: 6, gap: 0.15, pitch: 210, vol: 0.08, spread: 0.3, clap: 0 },
    uproar: { people: 14, has: 8, gap: 0.14, pitch: 200, vol: 0.09, spread: 0.35, clap: 1.6 },
  };
  var CROWD_GAIN = 2.6; // 客席の音の大きさ（D-025。前は 0.5 相当）
  function rnd(a, b) {
    return a + Math.random() * (b - a);
  }
  function noiseBuffer(sec) {
    var c = snd.ctx;
    if (!snd.noise || snd.noise.duration < sec) {
      var len = Math.floor(c.sampleRate * Math.max(sec, 1));
      var buf = c.createBuffer(1, len, c.sampleRate);
      var d = buf.getChannelData(0);
      for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      snd.noise = buf;
    }
    return snd.noise;
  }
  // 客席の音の出口（D-025：笑い声を大きく）。帯域フィルタで細くなる分を持ち上げ、重なっても割れないよう圧縮してから出す
  function crowdOut() {
    var c = snd.ctx;
    if (!snd.crowdBus) {
      var comp = c.createDynamicsCompressor();
      comp.threshold.value = -18;
      comp.knee.value = 12;
      comp.ratio.value = 4;
      comp.attack.value = 0.005;
      comp.release.value = 0.2;
      comp.connect(c.destination);
      snd.crowdBus = c.createGain();
      snd.crowdBus.gain.value = CROWD_GAIN;
      snd.crowdBus.connect(comp);
    }
    return snd.crowdBus;
  }
  // 「ha」の1音（t 秒後、高さ f、長さ dur、音量 vol）
  function ha(t, f, dur, vol) {
    var c = snd.ctx;
    var at = c.currentTime + t;
    var src = c.createOscillator();
    src.type = 'sawtooth';
    src.frequency.setValueAtTime(f * 1.08, at);
    src.frequency.exponentialRampToValueAtTime(f * 0.85, at + dur);
    var breath = c.createBufferSource();
    breath.buffer = noiseBuffer(1);
    var bg = c.createGain();
    bg.gain.value = 0.35;
    var env = c.createGain();
    env.gain.setValueAtTime(0.0001, at);
    env.gain.exponentialRampToValueAtTime(vol, at + 0.015);
    env.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    [[rnd(750, 900), 6], [rnd(1150, 1300), 8]].forEach(function (fm) {
      var bp = c.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = fm[0];
      bp.Q.value = fm[1];
      src.connect(bp);
      breath.connect(bg);
      bg.connect(bp);
      bp.connect(env);
    });
    env.connect(crowdOut());
    src.start(at);
    src.stop(at + dur + 0.02);
    breath.start(at, rnd(0, 0.5));
    breath.stop(at + dur + 0.02);
  }
  // 1人の笑い（「ハッハッハ」）
  function laugher(t0, n, gap, pitch, vol) {
    var t = t0;
    for (var i = 0; i < n; i++) {
      ha(t, pitch * rnd(0.92, 1.08) * (1 - i * 0.02), gap * rnd(0.55, 0.75), vol * rnd(0.7, 1) * (1 - i / (n + 2)));
      t += gap * rnd(0.8, 1.2);
    }
  }
  // 拍手（短いノイズの粒をたくさん）
  function clapping(t0, dur, vol, per) {
    var c = snd.ctx;
    var hp = c.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.value = 1800;
    hp.Q.value = 0.8;
    hp.connect(crowdOut());
    var grains = Math.floor(dur * per);
    for (var i = 0; i < grains; i++) {
      var at = c.currentTime + t0 + rnd(0, dur);
      var g = c.createGain();
      var fade = 1 - (at - c.currentTime - t0) / (dur * 1.2);
      g.gain.setValueAtTime(vol * Math.max(0.1, fade) * rnd(0.4, 1), at);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 0.03);
      var b = c.createBufferSource();
      b.buffer = noiseBuffer(1);
      b.connect(g);
      g.connect(hp);
      b.start(at, rnd(0, 0.9), 0.04);
    }
  }
  // 咳払い風の小さな音（すべったときの「シーン…」の間に1つ）
  function cough(t) {
    var c = snd.ctx;
    var at = c.currentTime + t;
    [0, 0.13].forEach(function (d, i) {
      var b = c.createBufferSource();
      b.buffer = noiseBuffer(1);
      var bp = c.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = i ? 380 : 520;
      bp.Q.value = 3;
      var g = c.createGain();
      g.gain.setValueAtTime(0.0001, at + d);
      g.gain.exponentialRampToValueAtTime(0.06, at + d + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, at + d + (i ? 0.16 : 0.09));
      b.connect(bp);
      bp.connect(g);
      g.connect(snd.master);
      b.start(at + d, rnd(0, 0.5), 0.2);
    });
  }
  function playCrowd(name, small) {
    if (name === 'silence') {
      if (!small) cough(rnd(0.7, 1.0));
      return;
    }
    var k = CROWD[name];
    var people = small ? Math.max(1, Math.round(k.people / 3)) : k.people;
    var has = small ? Math.min(k.has, 3) : k.has;
    var vol = small ? k.vol * 0.5 : k.vol;
    for (var p = 0; p < people; p++) {
      laugher(rnd(0, k.spread * (small ? 0.4 : 1)), Math.max(2, has + Math.round(rnd(-1, 1))), k.gap, k.pitch * rnd(0.75, 1.6), vol);
    }
    if (k.clap) clapping(small ? 0.1 : 0.3, small ? 0.5 : k.clap, small ? 0.05 : 0.12, 60);
  }

  ui.crowd = {
    // 出来の段の key から反応の名前（silence／giggle／haha／laugh／uproar）
    reactionOf: function (key) {
      return REACTION[key] || null;
    },
    // 反応の名前で鳴らす（本番の遊び・音が入り・AudioContext があるときだけ）。opt.small は相手の組（小さめ・短め）
    play: function (name, opt) {
      ui.crowd.last = { name: name, small: !!(opt && opt.small) };
      if (!app.live || ui.sound.muted() || !snd.ctx || (name !== 'silence' && !CROWD[name])) return false;
      try {
        if (snd.ctx.state === 'suspended') snd.ctx.resume();
        playCrowd(name, !!(opt && opt.small));
        return true;
      } catch (e) {
        return false;
      }
    },
    // 出来の段の key で鳴らす
    react: function (key, opt) {
      var name = REACTION[key];
      return name ? ui.crowd.play(name, opt) : false;
    },
    last: null,
  };

  // ---------------------------------------------------------------------
  // 見た目の派手さ
  // ---------------------------------------------------------------------
  // 紙吹雪（CSS。並びは番号から決める：乱数を使わない）。still なら止めた見た目
  ui.confetti = function (n, still) {
    var pieces = [];
    for (var i = 0; i < n; i++) {
      var left = (i * 37 + 11) % 100;
      var delay = ((i * 13) % 9) * 0.07;
      var rot = (i * 47) % 360;
      var top = still ? (i * 29 + 7) % 92 : -8;
      pieces.push(el('span', {
        class: 'cf c' + (i % FX.colors) + (i % 3 === 0 ? ' long' : ''),
        style: 'left:' + left + '%;top:' + top + '%;animation-delay:' + delay.toFixed(2) + 's;transform:rotate(' + rot + 'deg)',
      }));
    }
    return el('div', { class: 'confetti' + (still ? ' still' : ''), 'aria-hidden': 'true', 'data-allow-overflow': true }, pieces);
  };

  function rootNode() {
    return doc ? doc.getElementById('app') : null;
  }
  function later(fn, ms) {
    setTimeout(fn, ms);
  }
  function drop(node) {
    if (node && node.parentNode) node.parentNode.removeChild(node);
  }

  ui.fx = {
    // ウケたとき：フラッシュ・小さな揺れ・紙吹雪・大きな文字（本番の遊びのときだけ）。kind は big（大ウケ以上・大当たり）か rank（暫定1位）
    burst: function (text, kind, screenNode) {
      var root = rootNode();
      if (!app.live || !root) return null;
      var reduced = ui.reducedMotion();
      var small = kind === 'rank';
      if (kind === 'silence') {
        // すべった：揺れ・フラッシュ・紙吹雪なしで「シーン…」を薄く出す
        var quiet = el('div', { class: 'fx-layer k-silence', 'aria-hidden': 'true', 'data-allow-overflow': true, 'data-fx': 'silence' }, [el('p', { class: 'fx-big', text: text })]);
        root.appendChild(quiet);
        later(function () { drop(quiet); }, reduced ? FX.reducedText : FX.burst);
        return quiet;
      }
      var layer = el('div', { class: 'fx-layer k-' + (kind || 'big') + (reduced ? ' reduced' : ''), 'aria-hidden': 'true', 'data-allow-overflow': true, 'data-fx': kind || 'big' }, [
        reduced ? null : el('div', { class: 'fx-flash' }),
        reduced ? null : ui.confetti(small ? Math.round(FX.confetti / 2) : FX.confetti, false),
        el('p', { class: 'fx-big', text: text }),
      ]);
      root.appendChild(layer);
      var scr = screenNode || root.querySelector('.screen');
      if (!reduced && scr) {
        scr.classList.remove('fx-shake');
        void scr.offsetWidth;
        scr.classList.add('fx-shake');
        later(function () { scr.classList.remove('fx-shake'); }, 450);
      }
      ui.buzz(small ? [20, 30, 20] : [40, 30, 60]);
      later(function () { drop(layer); }, reduced ? FX.reducedText : small ? FX.small : FX.burst);
      return layer;
    },
    // 画面に残っている派手な演出を片付ける（画面を描き直すときは root ごと消えるので要らない）
    clear: function () {
      var root = rootNode();
      if (!root) return;
      var list = root.querySelectorAll('[data-fx]');
      for (var i = 0; i < list.length; i++) drop(list[i]);
    },
  };

  // 優勝の画面全面の演出（金の背景・紙吹雪・コンビ名・「笑い納め杯 ◯年目」・何回目の優勝か）。押すと onNext
  ui.winOverlay = function (info, onNext) {
    var still = !app.live || ui.reducedMotion();
    var next = function (ev) {
      if (ev && ev.stopPropagation) ev.stopPropagation();
      if (box.parentNode) box.parentNode.removeChild(box);
      if (onNext) onNext();
    };
    var btn = el('button', { type: 'button', class: 'win-next', 'data-win-next': true, onclick: next }, [info.nextLabel || '次へ']);
    var box = el('div', { class: 'win-full' + (still ? ' still' : ''), 'data-overlay': 'win', 'data-win-overlay': true, role: 'dialog', 'aria-modal': 'true', 'data-allow-overflow': true }, [
      el('div', { class: 'win-rays', 'aria-hidden': 'true' }),
      ui.confetti(FX.confettiWin, still),
      el('div', { class: 'win-body' }, [
        el('p', { class: 'win-cup', 'data-nowrap': true, 'data-win-cup': true, text: info.cupText }),
        el('p', { class: 'win-big', 'data-nowrap': true, text: '優勝！' }),
        el('p', { class: 'win-name', 'data-win-name': true, text: info.name }),
        info.countText ? el('p', { class: 'win-count', 'data-win-count': true, text: info.countText }) : null,
      ]),
      btn,
    ]);
    box.addEventListener('click', next);
    return box;
  };

  // 音を切るボタン（押すたびに切り替え。設定は保存する）
  ui.soundButton = function () {
    var label = function () { return ui.sound.muted() ? '音 切' : '音 入'; };
    var btn = el('button', { type: 'button', class: 'tool sound', 'data-sound-toggle': true, 'aria-pressed': ui.sound.muted() ? 'false' : 'true', 'aria-label': '効果音の入り切り' }, [label()]);
    btn.addEventListener('click', function (ev) {
      if (ev && ev.stopPropagation) ev.stopPropagation();
      ensureCtx();
      ui.sound.setMuted(!ui.sound.muted());
      btn.textContent = label();
      btn.setAttribute('aria-pressed', ui.sound.muted() ? 'false' : 'true');
      ui.sound.play('tap');
    });
    return btn;
  };

  // ボタンを押した音（どの画面でも。1か所で受ける）
  if (doc && doc.addEventListener) {
    doc.addEventListener('click', function (ev) {
      var t = ev.target && ev.target.closest ? ev.target.closest('button') : null;
      if (!t || t.disabled || t.hasAttribute('data-sound-toggle')) return;
      ui.sound.play('tap');
    }, true);
  }

  ui.FX = FX;
})();
