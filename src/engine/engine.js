'use strict';
// 状態と操作（docs/api.md 3節〜7節）。Dopa.engine。0.2「結成10年物語」。
// 純粋な関数：DOM、localStorage、Date.now()、Math.random() に触らない。
// apply は渡された state を書き換えず、新しい state とイベントを返す。
//
// T-411 で作ったのは、結成ガチャ（gacha：roll を何度でも → commit）と、1年目の year に入るところまで。
// year から先（方針・年表・分かれ道・事件・大会・年末・エンディング・結果）は T-412〜T-415 で足す。
// T-412 までは year で止まる（actions は空。view.year には方針5つの札の文だけを入れる）。
//
// 乱数の流れ（docs/api.md 3節。流れを分けたので、1つの流れで引く回数が変わっても、ほかの流れの結果は変わらない）：
//   'judges'（create で1回）：審査員12人を config の順に（好きな芸風 int → 苦手な芸風があるか chance → あれば苦手な芸風 int → 好きな能力 int）
//   'gacha' （roll のたびに続きから）：芸風 int → 2人を順に（見た目 weighted → 持ち味の個数 weighted → 持ち味ごとに（色 weighted → 持ち味 weighted））
//             → 能力6つを config の順に揺れ between → 破天荒 between → 上の語 int → 下の語 int

(function (global) {
  const Dopa = (global.Dopa = global.Dopa || {});

  const engine = {};
  const STATE_VERSION = 2;

  function C() {
    return Dopa.config;
  }
  function R() {
    return Dopa.rules;
  }
  function U() {
    return Dopa.util;
  }

  // =========================================================================
  // create
  // =========================================================================

  // 審査員の好み（企画書7節「毎回変わるもの」）。流れ 'judges' で引く
  function drawJudges(seed) {
    const config = C();
    const rng = Dopa.rng.create(Dopa.rng.stream(seed, 'judges'));
    const styleKeys = config.styles.map((s) => s.key);
    const abilityKeys = config.abilityKeys;
    return config.judges.map((j) => {
      const likeStyle = styleKeys[rng.int(styleKeys.length)];
      let dislikeStyle = null;
      if (rng.chance(config.judgePrefs.dislikeChance)) {
        const others = styleKeys.filter((k) => k !== likeStyle);
        dislikeStyle = others[rng.int(others.length)];
      }
      const likeAbility = abilityKeys[rng.int(abilityKeys.length)];
      return {
        key: j.key,
        likeStyle,
        dislikeStyle,
        likeAbility,
        bond: config.gauges.bond.start,
        revealed: false, // 審査員の年に決勝に出たら true（T-414）
        finals: [], // 決勝で自分に付けた点の記録 [{ year, score }]（T-414）
      };
    });
  }

  // options: { seed, mode, unlocked }（docs/api.md 3節）
  engine.create = function (options) {
    const opts = options || {};
    const seed = Dopa.rng.toSeed(opts.seed === undefined || opts.seed === null ? 1 : opts.seed);
    return {
      v: STATE_VERSION,
      seed,
      mode: R().modeOf(opts.mode).key,
      unlocked: R().availableStyles(opts.unlocked),
      phase: 'gacha',
      rng: { gacha: Dopa.rng.stream(seed, 'gacha') }, // 流れごとの続きの位置（32bit の整数）
      gacha: { rolls: 0, reels: null },
      combo: null,
      abilities: null,
      chaos: null,
      popularity: null,
      yearStart: null, // その年のはじめの能力とゲージ（view の delta の元）
      year: 0,
      judges: drawJudges(seed),
      panel: null, // 今年の審査員7人の key（発表の前は null。T-413）
      history: [], // 年ごとの1行の要約（T-412）
    };
  };

  // =========================================================================
  // actions
  // =========================================================================

  // いま出せる操作（docs/api.md 3節・4節）。2回押しにする操作には confirm: true を付ける（docs/api.md 4節）
  engine.actions = function (state) {
    if (!state) return [];
    if (state.phase === 'gacha') {
      if (!state.combo) return [{ type: 'roll' }];
      return [{ type: 'roll' }, { type: 'commit' }];
    }
    // year から先は T-412〜T-415 で足す
    return [];
  };

  function reject(state, action, reason) {
    return { state, events: [{ type: 'rejected', reason, action: action && typeof action === 'object' ? String(action.type) : String(action) }] };
  }

  // =========================================================================
  // 結成ガチャ（企画書2節）
  // =========================================================================

  function drawMember(rng, style, index, held) {
    const config = C();
    const g = config.gacha;
    const role = style.bothBoke ? 'boke' : config.roles[index].key;
    const lookBias = style.lookBias || {};
    const look = rng.weighted(config.gauges.looks, (l) => g.lookWeights[l.key] * (lookBias[l.key] || 1)).key;
    const counts = g.traitCountWeights.map((w, n) => ({ n, w }));
    const count = Math.min(rng.weighted(counts, (c) => c.w).n, config.traitRules.maxPerMember);
    const traitBias = style.traitBias || {};
    const traits = [];
    for (let i = 0; i < count; i += 1) {
      const color = rng.weighted(config.traitColors, (c) => g.traitColorWeights[c.key]).key;
      const candidates = config.traits.filter((t) => t.color === color && held.indexOf(t.key) < 0);
      if (!candidates.length) continue;
      const trait = rng.weighted(candidates, (t) => traitBias[t.key] || 1).key;
      traits.push(trait);
      held.push(trait);
    }
    return { role, look, traits };
  }

  function roll(state, events) {
    const config = C();
    const rng = Dopa.rng.create(state.rng.gacha);
    const styleIndex = rng.int(state.unlocked.length);
    const style = R().styleOf(state.unlocked[styleIndex]);
    const held = [];
    const members = [0, 1].map((i) => drawMember(rng, style, i, held));
    const abilities = {};
    for (const key of config.abilityKeys) abilities[key] = R().clampAbility(style.start[key] + rng.between(config.gacha.jitter[0], config.gacha.jitter[1]));
    const g = config.gauges.chaos;
    const chaos = U().clamp(rng.between(style.chaos[0], style.chaos[1]), g.min, g.max);
    const upper = rng.int(config.names.upper.length);
    const lower = rng.int(config.names.lower.length);
    state.rng.gacha = rng.save();

    state.gacha = { rolls: state.gacha.rolls + 1, reels: { style: styleIndex, upper, lower } };
    state.combo = {
      name: config.names.upper[upper] + config.names.lower[lower],
      style: style.key,
      members,
      look: R().comboLook(members.map((m) => m.look)).key,
      stars: R().starsOf(abilities, held),
    };
    state.abilities = abilities;
    state.chaos = chaos;
    state.popularity = config.gauges.popularity.start;
    state.yearStart = { abilities: U().clone(abilities), chaos, popularity: state.popularity };
    events.push({
      type: 'rolled',
      count: state.gacha.rolls,
      reels: U().clone(state.gacha.reels),
      combo: comboView(state),
      abilities: abilitiesView(state),
      gauges: gaugesView(state),
    });
  }

  function commit(state, events) {
    state.phase = 'year';
    state.year = 1;
    state.yearStart = { abilities: U().clone(state.abilities), chaos: state.chaos, popularity: state.popularity };
    events.push({ type: 'formed', combo: comboView(state) });
    events.push({ type: 'yearStarted', year: state.year, yearLabel: yearLabel(state.year) });
  }

  // =========================================================================
  // apply
  // =========================================================================

  engine.apply = function (input, action) {
    if (!input || typeof input !== 'object') return reject(input, action, '状態がありません');
    if (!action || typeof action !== 'object' || typeof action.type !== 'string') return reject(input, action, '操作の形が正しくありません');
    const allowed = engine.actions(input).some((a) => a.type === action.type);
    if (!allowed) return reject(input, action, 'いまは出せない操作です');
    const state = U().clone(input);
    const events = [];
    if (action.type === 'roll') roll(state, events);
    else if (action.type === 'commit') commit(state, events);
    else return reject(input, action, 'いまは出せない操作です');
    return { state, events };
  };

  // =========================================================================
  // view（docs/api.md 7節）。ゲームの乱数を引かない
  // =========================================================================

  function yearLabel(year) {
    return year > 0 ? U().fill(C().text.yearLabel, { n: year }) : null;
  }

  function traitView(key) {
    const t = R().traitOf(key);
    return { key: t.key, label: t.label, color: t.color, colorLabel: R().colorOf(t.color).label, effect: t.effect };
  }

  function comboView(state) {
    const c = state.combo;
    if (!c) return null;
    const style = R().styleOf(c.style);
    const look = R().lookOf(c.look);
    return {
      name: c.name,
      style: { key: style.key, label: style.label, feature: style.feature },
      stars: c.stars,
      look: { key: look.key, label: look.label, effect: look.effect },
      members: c.members.map((m, i) => {
        const l = R().lookOf(m.look);
        return { index: i, role: m.role, roleLabel: R().roleOf(m.role).label, look: l.key, lookLabel: l.label, traits: m.traits.map(traitView) };
      }),
      traitCount: c.members.reduce((n, m) => n + m.traits.length, 0),
    };
  }

  function abilitiesView(state) {
    if (!state.abilities) return null;
    const base = state.yearStart ? state.yearStart.abilities : state.abilities;
    return C().abilities.map((a) => {
      const value = U().show(state.abilities[a.key]);
      return { key: a.key, label: a.label, value, rank: U().rankOf(value), delta: value - U().show(base[a.key]) };
    });
  }

  function gaugesView(state) {
    if (state.chaos === null || state.chaos === undefined) return null;
    const config = C();
    const chaos = U().show(state.chaos);
    const band = R().chaosBand(chaos);
    const rate = R().incidentRate(chaos, state.mode);
    const near = R().dangerNear(chaos);
    const look = state.combo ? R().lookOf(state.combo.look) : null;
    return {
      chaos: {
        label: config.gauges.chaos.label,
        value: chaos,
        band: band.key,
        bandLabel: band.label,
        incidentRate: rate,
        incidentText: R().percentText(rate),
        dangerNear: near,
        dangerText: near ? config.text.dangerNear : null,
      },
      popularity: { label: config.gauges.popularity.label, value: U().show(state.popularity) },
      look: look ? { key: look.key, label: look.label } : null,
    };
  }

  function panelStatus(state, key) {
    const t = C().text;
    if (!state || !state.panel) return { status: 'before', label: t.panelBefore };
    return state.panel.indexOf(key) >= 0 ? { status: 'in', label: t.panelIn } : { status: 'out', label: t.panelOut };
  }

  function judgesView(state) {
    return C().judges.map((j, i) => {
      const p = panelStatus(state, j.key);
      return { key: j.key, name: j.name, title: j.title, display: R().judgeDisplay(j.key), bond: U().show(state.judges[i].bond), panel: p.status, panelLabel: p.label };
    });
  }

  function actionLabel(state, a) {
    const t = C().text.actions;
    if (a.type === 'roll') return state.gacha.rolls > 0 ? t.roll : t.rollFirst;
    return t[a.type] || a.type;
  }

  // view の actions：actions(state) と同じ操作に、ボタンの文字（label）と主ボタンの印（primary）を付けたもの。
  // 2回押しの印（confirm）は actions(state) が付けたものをそのまま渡す
  function actionsView(state) {
    const list = engine.actions(state);
    return list.map((a, i) => Object.assign({}, a, { label: actionLabel(state, a), primary: i === list.length - 1 && !a.confirm }));
  }

  function gachaView(state) {
    if (state.phase !== 'gacha') return null;
    const config = C();
    const reels = state.gacha.reels;
    return {
      rolls: state.gacha.rolls,
      reels: reels
        ? {
            style: { index: reels.style, items: state.unlocked.map((k) => R().styleOf(k).label) },
            upper: { index: reels.upper, items: config.names.upper.slice() },
            lower: { index: reels.lower, items: config.names.lower.slice() },
          }
        : null,
    };
  }

  // 年のはじめ（T-412 で見込み・去年の結果・危険水域の知らせを足す）
  function yearView(state) {
    if (state.phase !== 'year') return null;
    return {
      policies: C().policies.map((p) => ({ key: p.key, label: p.label, growsText: p.growsText, gaugeText: p.gaugeText, costText: p.costText, needsJudge: !!p.needsJudge })),
    };
  }

  engine.view = function (state) {
    const config = C();
    const mode = R().modeOf(state.mode);
    return {
      phase: state.phase,
      version: config.version,
      title: config.title,
      tournament: config.tournament,
      mode: mode.key,
      modeLabel: mode.label,
      year: state.year,
      yearLabel: yearLabel(state.year),
      years: config.years,
      month: null, // 年表の途中の月（T-412）
      combo: comboView(state),
      abilities: abilitiesView(state),
      gauges: gaugesView(state),
      judges: judgesView(state),
      actions: actionsView(state),
      checkpoint: state.phase === 'year', // 続きから保存してよい区切り（企画書12節。ほかの区切りは T-412〜T-415）
      gacha: gachaView(state),
      yearPlan: yearView(state),
      history: U().clone(state.history),
    };
  };

  // =========================================================================
  // 審査員の補足（docs/api.md 7.2節）。judgeBook(null) はプレイの外（タイトルからの名簿）
  // =========================================================================

  function prefsKnown(state, judge) {
    if (!state) return false;
    const p = C().judgePrefs;
    if (judge.bond >= p.revealBond || judge.revealed) return true;
    // 持ち味「場を読む」（結成したあとのコンビの持ち味だけ。ガチャの途中の引きでは明かさない）
    if (state.phase !== 'gacha' && state.combo) return state.combo.members.some((m) => m.traits.indexOf(p.revealTrait) >= 0);
    return false;
  }

  function prefView(known, key, labelOf) {
    const t = C().text;
    if (!known) return { known: false, key: null, label: t.unknown };
    if (key === null) return { known: true, key: null, label: t.none };
    return { known: true, key, label: labelOf(key).label };
  }

  engine.judgeBook = function (state) {
    const config = C();
    const t = config.text;
    return config.judges.map((j, i) => {
      const mine = state ? state.judges[i] : null;
      const known = prefsKnown(state, mine);
      const stance = R().stanceOf(j.stance);
      const scoring = j.scoring.map((k) => R().scoringOf(k));
      const p = panelStatus(state, j.key);
      return {
        key: j.key,
        name: j.name,
        kana: j.kana,
        title: j.title,
        display: R().judgeDisplay(j.key),
        about: j.about,
        stance: { key: stance.key, label: stance.label, note: stance.note },
        scoring: { keys: scoring.map((s) => s.key), label: scoring.map((s) => s.label).join('・') },
        prefsKnown: known,
        likeStyle: prefView(known, mine ? mine.likeStyle : null, R().styleOf),
        dislikeStyle: prefView(known, mine ? mine.dislikeStyle : null, R().styleOf),
        likeAbility: prefView(known, mine ? mine.likeAbility : null, R().abilityOf),
        hint: known ? null : U().fill(t.prefsHint, { bond: config.judgePrefs.revealBond }),
        bond: mine ? U().show(mine.bond) : config.gauges.bond.start,
        bondMax: config.gauges.bond.max,
        panel: p.status,
        panelLabel: p.label,
        finals: mine ? mine.finals.map((f) => ({ year: f.year, yearLabel: yearLabel(f.year), score: f.score })) : [],
      };
    });
  };

  // 結果（T-415）。終わるまでは null
  engine.resultOf = function () {
    return null;
  };

  engine.STATE_VERSION = STATE_VERSION;
  Dopa.engine = engine;
})(typeof globalThis !== 'undefined' ? globalThis : this);
