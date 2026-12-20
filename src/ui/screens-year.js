// ドパ漫の画面(2)：1年の流れ（year・timeline・fork・incident）と「これまでの年表」（T-422）。
// どの画面も、エンジンの view・actions・events を描くだけ（年表の行・増減・確率の％・見込みの文はエンジンが作る。docs/api.md 1節・7.3節）。
// UI が持つのは、演出（年表が1行ずつ流れる、押すと一気に出る、大当たりの札）と、選びかけの状態（方針と飲み歩く審査員）だけ。
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;
  var el = ui.el;
  var R = ui.screens;
  var app = ui.app;

  // ---------------------------------------------------------------------
  // これまでの年表（Q-20。year の画面から開く。名鑑の「これまでの年表」と同じ部品にする：T-424）
  // ---------------------------------------------------------------------
  ui.historyRows = function (rows) {
    if (!rows || !rows.length) return [el('p', { class: 'none', text: 'まだ記録がない（1年目）' })];
    return [el('ol', { class: 'hist' }, rows.map(function (h) {
      return el('li', { class: 'hrow reach-' + h.reach, 'data-history-year': h.year }, [
        el('div', { class: 'hl' }, [
          el('span', { class: 'hy', 'data-nowrap': true, text: h.yearLabel }),
          el('span', { class: 'hp', text: h.policyLabel + (h.judgeDisplay ? '（' + h.judgeDisplay + '）' : '') }),
          el('span', { class: 'hr', 'data-nowrap': true, text: h.reachLabel }),
        ]),
        h.highlights && h.highlights.length ? el('p', { class: 'hh', text: h.highlights.join('／') }) : null,
      ]);
    }))];
  };

  ui.openHistory = function () {
    var v = app.view;
    ui.closeOverlay();
    app.overlay = 'history';
    var head = el('div', { class: 'sheet-head' }, [el('h2', { 'data-nowrap': true, text: 'これまでの年表' }), el('p', { class: 'sub', 'data-name': 'clip', text: v.combo ? v.combo.name : '' })]);
    document.getElementById('app').appendChild(ui.overlayBox('history', head, ui.historyRows(v.history)));
  };

  // ---------------------------------------------------------------------
  // year（今年の方針5つの札、能力6とゲージ、去年の結果、見込み、先輩と飲み歩くの審査員）
  // ---------------------------------------------------------------------
  // 飲み歩くの札（12人）
  var KIND_MARK = { wild: '型破り', proper: '品格', normal: 'ふつう' };
  ui.drinkCards = function (v, plan, policy, sel) {
    var byKey = {};
    (plan.drinkJudges || []).forEach(function (d) { byKey[d.key] = d; });
    return v.judges.map(function (j) {
      var has = v.actions.some(function (a) { return a.type === 'policy' && a.key === policy.key && a.judge === j.key; });
      if (!has) return null;
      var d = byKey[j.key] || null;
      var on = sel.judge === j.key;
      var kind = d && d.kind ? d.kind : null;
      return el('button', {
        type: 'button',
        class: 'jp' + (on ? ' on' : '') + (kind ? ' kind-' + kind : ''),
        'data-pick': j.key,
        'aria-pressed': on ? 'true' : 'false',
        onclick: function () {
          app.sel = { policy: policy.key, judge: j.key };
          ui.show('year');
        },
      }, [
        el('span', { class: 'jh' }, [
          ui.art.face(j.key),
          el('span', { class: 'jn', 'data-name': 'clip', text: d && d.name ? d.name : j.name }),
          el('span', { class: 'jbv', 'data-nowrap': true, text: '縁 ' + j.bond }),
        ]),
        el('span', { class: 'jh' }, [
          kind ? el('span', { class: 'kd k-' + kind, 'data-kind': kind, 'data-nowrap': true, text: d.kindLabel || KIND_MARK[kind] }) : null,
          el('span', { class: 'jt', 'data-name': 'clip', 'data-drink-title': true, text: d && d.title ? d.title : j.title }),
        ]),
        d && d.desc ? el('span', { class: 'jd', 'data-drink-desc': true, text: d.desc }) : null,
        d && ((d.effects && d.effects.length) || d.costText)
          ? el('span', { class: 'je' }, (d.effects || []).map(function (e) {
              return el('span', { class: 'ef' + (/↓|−|-|下が/.test(e.text) ? ' down' : /変わらない|±/.test(e.text) ? ' flat' : ''), 'data-drink-effect': true, 'data-nowrap': true, text: e.label + ' ' + e.text });
            }).concat([d.costText ? el('span', { class: 'cost', 'data-drink-cost': true, 'data-nowrap': true, text: d.costText }) : null]))
          : null,
        el('span', { class: 'jb', 'aria-hidden': 'true' }, [el('span', { class: 'fill', style: 'width:' + Math.max(0, Math.min(100, j.bond)) + '%' })]),
        plan.recommend === policy.key && plan.recommendJudge === j.key ? el('span', { class: 'recmark', 'data-recommend': j.key, 'data-nowrap': true, text: plan.recommendLabel }) : null,
      ]);
    });
  };

  R.year = function (root) {
    var v = app.view;
    var plan = v.yearPlan;
    var sel = app.sel || { policy: null, judge: null };
    app.sel = sel;
    var policy = plan.policies.filter(function (p) { return p.key === sel.policy; })[0] || null;
    var drink = !!(policy && policy.needsJudge);

    // 出す操作：選んだ方針と、飲み歩くなら選んだ審査員にそろう actions の1つ（エンジンの actions から探す。作らない）
    var action = null;
    if (policy) {
      action = v.actions.filter(function (a) {
        return a.type === 'policy' && a.key === policy.key && (drink ? a.judge === sel.judge : !a.judge);
      })[0] || null;
    }

    var tools = [
      ui.soundButton(),
      el('button', { type: 'button', class: 'tool', 'data-open': 'history', onclick: function () { ui.openHistory(); } }, ['年表']),
      el('button', { type: 'button', class: 'tool', 'data-open': 'judges', onclick: function () { ui.openJudges(); } }, ['審査員']),
    ];

    var pick = function (key) {
      return function () {
        var p = plan.policies.filter(function (x) { return x.key === key; })[0];
        if (p && p.disabled) return;
        app.sel = { policy: key, judge: null };
        ui.show('year');
      };
    };

    var parts = [ui.playHead(v, '今年の方針を決める', tools, true)];

    if (!drink) {
      parts.push(el('section', { class: 'stats' }, [ui.abilityGrid(v.abilities), ui.gaugeLine(v.gauges), ui.moneyChip(v)]));
      if (plan.busy && plan.busy.text) parts.push(el('p', { class: 'busy', 'data-busy': true, text: plan.busy.text }));
      if (plan.warning) parts.push(el('p', { class: 'warn level-' + plan.warning.level, 'data-warning': plan.warning.level, text: plan.warning.text }));
      var info = [];
      if (plan.lastYear) info.push(el('p', { class: 'last', 'data-last-year': true }, [el('span', { class: 'k', 'data-nowrap': true, text: '去年 ' }), plan.lastYear.policyLabel + ' → ' + plan.lastYear.reachLabel]));
      if (plan.outlook) info.push(el('p', { class: 'outlook o-' + plan.outlook.key, 'data-outlook': plan.outlook.key, text: plan.outlook.text }));
      if (plan.contestText) info.push(el('p', { class: 'outlook', 'data-contest': true, text: plan.contestText }));
      if (info.length) parts.push(el('section', { class: 'info' }, info));
      parts.push(el('div', { class: 'policies', role: 'group' }, plan.policies.map(function (p) {
        var on = sel.policy === p.key;
        // おすすめの印（D-016 (1)。エンジンの yearPlan.recommend。従うかは自由なので、主ボタンの扱いは変えない）
        var rec = plan.recommend === p.key ? el('span', { class: 'recmark', 'data-recommend': p.key, 'data-nowrap': true, text: plan.recommendLabel }) : null;
        if (p.disabled) {
          // 売れっ子の年に選べない方針（D-020 (2)）：押せない形にし、理由（エンジンの文）を出す
          return el('button', { type: 'button', class: 'pol off', 'data-policy': p.key, 'data-disabled': true, disabled: true, 'aria-disabled': 'true' }, [
            el('span', { class: 'pl', text: p.label }),
            p.disabledReason ? el('span', { class: 'why', 'data-disabled-reason': true, text: p.disabledReason }) : null,
          ]);
        }
        return el('button', { type: 'button', class: on ? 'pol on' : 'pol', 'data-policy': p.key, 'aria-pressed': on ? 'true' : 'false', onclick: pick(p.key) }, [p.label, rec]);
      })));
    } else {
      parts.push(el('div', { class: 'pol-chosen' }, [
        el('span', { class: 'pol on', 'data-policy': policy.key, 'data-nowrap': true, text: policy.label }),
        el('button', { type: 'button', class: 'tool', 'data-policy-clear': true, onclick: function () { app.sel = { policy: null, judge: null }; ui.show('year'); } }, ['ほかの方針']),
      ]));
    }

    // 選んだ方針の得と損（企画書5節の表の文。エンジンの yearPlan.policies）
    parts.push(policy
      ? el('dl', { class: 'pol-detail', 'data-policy-detail': policy.key }, [
          el('dt', { 'data-nowrap': true, text: 'よく伸びる' }), el('dd', { text: policy.growsText }),
          el('dt', { 'data-nowrap': true, text: 'ゲージ' }), el('dd', { text: policy.gaugeText }),
          el('dt', { 'data-nowrap': true, text: '損' }), el('dd', { text: policy.costText }),
        ])
      : plan.busy
        ? null // 売れっ子の年は帯の説明があるので、札の案内を省く（高さ568でも1画面に収める）
        : el('p', { class: 'pol-detail empty', text: '方針の札を押すと、よく伸びるもの・ゲージ・損が出る' }));

    if (drink) {
      // 先輩と飲み歩く（D-020 (11)）：審査員12人の札。名前・肩書き・どんな人か・破天荒の向きの印・飲むと伸びるもの・費用・縁。
      // エンジンの yearPlan.drinkJudges があればそれを描き、なければ view.judges の名前・肩書き・縁だけで描く。選んだ人の名前を押すと補足
      parts.push(el('div', { class: 'jpick scroll', role: 'group', 'data-drink-list': true }, ui.drinkCards(v, plan, policy, sel)));
      var chosen = v.judges.filter(function (j) { return j.key === sel.judge; })[0];
      parts.push(chosen
        ? el('p', { class: 'jchosen', 'data-chosen': chosen.key }, [ui.judgeName(chosen.key, chosen.display), el('span', { class: 'b', 'data-nowrap': true, text: '縁 ' + chosen.bond })])
        : el('p', { class: 'jchosen empty', text: '会に顔を出す審査員を1人選ぶ（名前を押すと、くわしく見られる）' }));
    }

    var decide = el('button', {
      type: 'button',
      class: 'primary',
      'data-primary': true,
      'data-decide': true,
      disabled: action ? false : true,
      onclick: ui.primary(function () {
        if (action) ui.act(action);
      }),
    }, [plan.decideLabel]);
    parts.push(el('div', { class: 'actions' }, [decide]));

    root.appendChild(el('div', { class: drink ? 'screen year drink' : 'screen year' }, parts));
  };

  // ---------------------------------------------------------------------
  // 年表の行（docs/api.md 7.3節）。月・出来事・増減・予選の点とボーダー・持ち味・好みが分かった・芸風の変化
  // ---------------------------------------------------------------------
  function deltaChips(deltas) {
    if (!deltas || !deltas.length) return null;
    return el('span', { class: 'dl' }, deltas.map(function (d) {
      var who = d.judgeDisplay ? '（' + d.judgeDisplay + '）' : '';
      return el('span', { class: (d.delta > 0 ? 'dc up' : 'dc down') + (who ? ' wide' : ''), 'data-delta': d.key }, [d.label + who + ' ' + d.text]);
    }));
  }

  // 所持金の増減（年表の行の money。D-020 (6)。キーがなければ出さない）
  ui.moneyDelta = function (n, label) {
    if (typeof n !== 'number' || !n) return null;
    return el('span', { class: n > 0 ? 'mc up' : 'mc down', 'data-money-delta': n, 'data-nowrap': true, text: label || (n > 0 ? '+' : '\u2212') + Math.abs(n) + '万円' });
  };
  // 所持金（view.money・moneyText。キーがなければ出さない）
  // extra：年末の増減など（エンジンの文 { label, text } の配列）
  ui.moneyChip = function (v, extra) {
    if (!v || (v.moneyText === undefined || v.moneyText === null) && typeof v.money !== 'number') return null;
    var text = v.moneyText !== undefined && v.moneyText !== null ? v.moneyText : v.money + '万円';
    return el('p', { class: 'money' + (typeof v.money === 'number' && v.money < 0 ? ' minus' : ''), 'data-money': typeof v.money === 'number' ? v.money : '' }, [
      el('span', { class: 'k', 'data-nowrap': true, text: '所持金' }),
      el('span', { class: 'v', 'data-nowrap': true, text: text }),
    ].concat((extra || []).filter(function (x) { return x && x.text; }).map(function (x) {
      return el('span', { class: 'x', 'data-nowrap': true, text: (x.label ? x.label + ' ' : '') + x.text });
    })));
  };

  ui.timelineRow = function (r) {
    var q = r.qualifier;
    var cls = 'trow k-' + r.kind + (r.jackpot ? ' jackpot' : '') + (r.stop ? ' stop' : '') + (q ? (q.passed ? ' pass' : ' miss') : '');
    var tlPolicy = app.view && app.view.timeline && app.view.timeline.policy ? app.view.timeline.policy.key : null;
    var main = [ui.parts(r.text, 'tt')];
    if (r.jackpot) main.unshift(el('span', { class: 'tag jp', 'data-nowrap': true, text: '大当たり' }));
    else if (r.kind === 'fork' || r.kind === 'incident' || r.kind === 'choice') main.unshift(el('span', { class: 'tag k-' + r.kind, 'data-nowrap': true, text: r.kindLabel }));
    main.unshift(ui.art.icon(ui.art.rowIconName(r, r.policy || tlPolicy)));
    var sub = [];
    if (q) {
      sub.push(el('span', { class: 'q', 'data-qualifier': q.round }, [
        el('span', { class: 'qs', 'data-nowrap': true, text: q.score + '点' }),
        el('span', { class: 'qb', 'data-nowrap': true, text: '（ボーダー ' + q.border + '）' }),
        el('span', { class: 'qr', 'data-nowrap': true, text: q.resultLabel }),
        el('span', { class: 'qd', 'data-nowrap': true, text: q.shortText }),
        el('span', { class: 'qp', 'data-nowrap': true, text: q.perform.label }),
      ]));
    }
    var dl = deltaChips(r.deltas);
    if (dl) sub.push(dl);
    var mc = ui.moneyDelta(r.money, r.moneyText);
    if (mc) sub.push(mc);
    var notes = [];
    (r.traits || []).forEach(function (t) { notes.push(el('p', { class: 'note trait-' + t.change + ' color-' + t.color, text: t.text })); });
    (r.reveals || []).forEach(function (t) { notes.push(el('p', { class: 'note reveal' }, [ui.judgeName(t.judge, t.judgeDisplay), t.text.indexOf(t.judgeDisplay) === 0 ? t.text.slice(t.judgeDisplay.length) : '：' + t.text])); });
    if (r.style) notes.push(el('p', { class: 'note style', text: r.style.text }));
    return el('li', { class: cls, 'data-row': r.index }, [
      el('span', { class: 'tm', 'data-nowrap': true, text: r.monthLabel }),
      el('div', { class: 'tb' }, [el('p', { class: 'tmain' }, main), sub.length ? el('p', { class: 'tsub' }, sub) : null].concat(notes)),
    ]);
  };

  // 年表を描く。前からあった行はすぐに、この操作で増えた行（timelineRow のイベント）は1行ずつ流す（約0.3秒。動きを減らす設定では短く）。
  // 大当たりの行は短い札を出して自動で進む。最後に onDone を呼ぶ（分かれ道・事件の札を出すなど）。押すと最後まで一気に出る
  function timelineList(v, screenNode, onDone) {
    var rows = v.timeline.rows;
    var fresh = (app.events || []).filter(function (e) { return e.type === 'timelineRow'; }).length;
    var start = Math.max(0, rows.length - fresh);
    var list = el('ol', { class: 'tl-rows' });
    var box = el('div', { class: 'tline scroll', 'data-timeline': true }, [list]);
    var toEnd = function () { box.scrollTop = box.scrollHeight; };
    rows.forEach(function (r, i) {
      var node = ui.timelineRow(r);
      if (i < start) {
        list.appendChild(node);
        return;
      }
      ui.anim.add(i === start ? 0 : ui.TEMPO.row, function (skipped) {
        list.appendChild(node);
        toEnd();
        if (r.jackpot && !skipped) showJackpot(screenNode, r);
      });
      if (r.jackpot && app.live) ui.anim.add(ui.TEMPO.jackpot, function () {});
    });
    ui.anim.after(function () {
      toEnd();
      if (onDone) onDone();
    });
    // 押すと最後まで一気に出る（1回押しで済む）。演出を始めたボタンの click が古い画面に届いても飛ばさない（D-018 (1)）
    screenNode.addEventListener('click', function () {
      if (screenNode.isConnected && ui.anim.running()) ui.anim.flush();
    });
    return box;
  }
  ui.timelineList = timelineList;

  // 大当たりの短い札（本番の遊びのときだけ。止めずに自動で消える）
  function showJackpot(screenNode, r) {
    var card = el('div', { class: 'jackpot-card', 'data-jackpot-card': true, 'aria-hidden': 'true', 'data-allow-overflow': true }, [
      el('p', { class: 'jk', text: '大当たり' }),
      el('p', { class: 'jn', text: r.name }),
    ]);
    screenNode.appendChild(card);
    ui.sound.play('big');
    ui.crowd.play('laugh');
    ui.fx.burst('大当たり！', 'big', screenNode);
    setTimeout(function () {
      if (card.parentNode) card.parentNode.removeChild(card);
    }, ui.TEMPO.jackpot * (ui.reducedMotion() ? ui.TEMPO.reducedScale : 1));
  }

  // 年表の画面の見出し（何年目・方針）
  function timelineHead(v) {
    var p = v.timeline.policy;
    return ui.playHead(v, '方針：' + p.label + (p.judgeDisplay ? '（' + p.judgeDisplay + '）' : ''), null);
  }

  // ---------------------------------------------------------------------
  // timeline（年表が流れて止まったところ：予選で敗退・3回戦を通過・1年が終わった）
  // ---------------------------------------------------------------------
  R.timeline = function (root) {
    var v = app.view;
    var stop = v.timeline.stop;
    var screen = el('div', { class: 'screen timeline' });
    var banner = stop ? el('p', { class: 'stopline s-' + stop.reason, 'data-stop': stop.reason, 'data-nowrap': true, text: stop.label }) : null;
    var actions = el('div', { class: 'actions' }, ui.actionButtons(v.actions));
    var list = timelineList(v, screen, function () {
      if (banner) banner.classList.remove('hide');
    });
    if (banner && app.live && (app.events || []).some(function (e) { return e.type === 'timelineRow'; })) banner.classList.add('hide');
    [timelineHead(v), ui.gaugeLine(v.gauges), list, banner, actions].forEach(function (n) { if (n) screen.appendChild(n); });
    root.appendChild(screen);
  };

  // ---------------------------------------------------------------------
  // fork（分かれ道：文（審査員は押せる名前）、2〜3択と増減の目安。並びの最後がいちばん安全で主ボタン）
  // ---------------------------------------------------------------------
  R.fork = function (root) {
    var v = app.view;
    var f = v.fork;
    var screen = el('div', { class: 'screen fork' });
    var byIndex = {};
    v.actions.forEach(function (a) { if (a.type === 'choose') byIndex[a.index] = a; });
    var opts = f.options.map(function (o) {
      var a = byIndex[o.index];
      if (!a) return null;
      var primary = !!a.primary;
      return el('button', {
        type: 'button',
        class: primary ? 'opt primary' : 'opt',
        'data-primary': primary ? true : null,
        'data-option': o.index,
        onclick: ui.primary(function () { ui.act(a); }),
      }, [el('span', { class: 'ol', text: o.label }), el('span', { class: 'on', text: o.note })]);
    });
    var card = el('section', { class: 'card fork-card', 'data-fork': f.key }, [
      el('p', { class: 'ck', 'data-nowrap': true, text: f.monthLabel + '・分かれ道' }),
      el('p', { class: 'ct' }, [ui.parts(f.text)]),
    ]);
    var actions = el('div', { class: 'actions' }, opts);
    var hold = app.live && (app.events || []).some(function (e) { return e.type === 'timelineRow'; });
    if (hold) {
      card.classList.add('hide');
      actions.classList.add('hide');
    }
    var list = timelineList(v, screen, function () {
      card.classList.remove('hide');
      actions.classList.remove('hide');
    });
    [timelineHead(v), ui.gaugeLine(v.gauges), list, card, actions].forEach(function (n) { screen.appendChild(n); });
    root.appendChild(screen);
  };

  // ---------------------------------------------------------------------
  // incident（事件：重さ、文、増減、休む月、大会に出られるか。引退は「その後の人生へ」）
  // ---------------------------------------------------------------------
  R.incident = function (root) {
    var v = app.view;
    var x = v.incident;
    var screen = el('div', { class: 'screen incident sev-' + x.key });
    var facts = [];
    if (x.rest) facts.push(el('li', { 'data-rest': true, text: x.rest.text }));
    if (x.contest && x.contest.text) facts.push(el('li', { 'data-contest': x.contest.barred ? 'barred' : 'ok', text: x.contest.text }));
    facts.push(el('li', { 'data-rate': true, text: 'この月の事件の確率 ' + x.rateText }));
    var card = el('section', { class: 'card incident-card', 'data-incident': x.key }, [
      el('p', { class: 'ck' }, [el('span', { class: 'sev', 'data-nowrap': true, text: x.label }), el('span', { class: 'm', 'data-nowrap': true, text: x.monthLabel })]),
      el('p', { class: 'ct' }, [ui.parts(x.text)]),
      deltaChips(x.deltas),
      (x.traits || []).length ? el('div', { class: 'notes' }, x.traits.map(function (t) { return el('p', { class: 'note trait-' + t.change + ' color-' + t.color, text: t.text }); })) : null,
      el('ul', { class: 'facts' }, facts),
    ]);
    var actions = el('div', { class: 'actions' }, ui.actionButtons(v.actions));
    var hold = app.live && (app.events || []).some(function (e) { return e.type === 'timelineRow'; });
    if (hold) {
      card.classList.add('hide');
      actions.classList.add('hide');
    }
    var list = timelineList(v, screen, function () {
      card.classList.remove('hide');
      actions.classList.remove('hide');
      ui.buzz([60, 40, 60]);
    });
    [timelineHead(v), ui.gaugeLine(v.gauges), list, card, actions].forEach(function (n) { screen.appendChild(n); });
    root.appendChild(screen);
  };
})();
