'use strict';
// 状態と操作（docs/api.md 3節〜7節）。Dopa.engine。0.2「結成10年物語」。
// 純粋な関数：DOM、localStorage、Date.now()、Math.random() に触らない。
// apply は渡された state を書き換えず、新しい state とイベントを返す。
//
// T-411 で作ったのは、結成ガチャ（gacha：roll を何度でも → commit）と、1年目の year に入るところまで。
// T-412 で1年の流れ（方針・年表・分かれ道・事件・縁・年末（仮）・終わり（仮））を足した。中身は career.js（Dopa.career）。
// T-413 でライバル40組・準々決勝〜準決勝・敗者復活戦・今年の審査員の発表・年末のニュースを足した。中身は contest.js（Dopa.contest）。
// T-414 で決勝の顔ぶれ・決勝・最終決戦・王者の年を足した。中身は final.js（Dopa.final）。
// T-415 で年末の続ける／解散、エンディング・結果（ending.js）、保存（save.js）、見本（presets.js）を足した。
//
// 乱数の流れ（docs/api.md 3節。流れを分けたので、1つの流れで引く回数が変わっても、ほかの流れの結果は変わらない）：
//   'judges'（create で1回）：審査員12人を config の順に（好きな芸風 int → 苦手な芸風があるか chance → あれば苦手な芸風 int → 好きな能力 int）
//   'gacha' （roll のたびに続きから）：芸風 int → 2人を順に（見た目 weighted → 持ち味の個数 weighted → 持ち味ごとに（色 weighted → 持ち味 weighted））
//             → 能力6つを config の順に揺れ between → 破天荒 between → 上の語 int → 下の語 int
//   'year'  （年ごと。policy で作り、止まっても続きから）：引く順は career.js の冒頭と docs/api.md 3節
//   'rivals'（0：commit ではじめの40組。年：policy でその年を引き、年末に続きから）・'contest'（年：自分の舞台の出来）・
//   'panel'（年：今年の審査員の発表）：引く順は contest.js の冒頭と docs/api.md 3節
//   'final'（年：出番のくじ。年/組の id：その組の決勝と最終決戦）：引く順は final.js の冒頭と docs/api.md 3節

(function (global) {
  const Dopa = (global.Dopa = global.Dopa || {});

  const engine = {};
  const STATE_VERSION = 3; // 3：0.2.1（D-020。王者の年をやめ、所持金・優勝の回数・売れっ子の年を足した）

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
        revealed: false, // 好みを明かした印。縁が30以上になったら true（T-412・D-007）、審査員の年に決勝に出たら true（T-414）。一度立てたら下ろさない
        finals: [], // 決勝で自分に付けた点の記録 [{ year, score }]（T-414）
      };
    });
  }

  // 見たことのあるエンディング・持ち味（create の seenEndings・seenTraits。知らない key は捨て、表の並びにそろえる。T-415）
  function knownKeys(list, given) {
    const g = Array.isArray(given) ? given : [];
    return list.filter((x) => g.indexOf(x.key) >= 0).map((x) => x.key);
  }

  // options: { seed, mode, unlocked, seenEndings, seenTraits }（docs/api.md 3節）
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
      yearStart: null, // その年のはじめの能力とゲージ（view の delta の元）。年のはじめに作り直す
      year: 0,
      judges: drawJudges(seed),
      panel: null, // 今年の審査員7人の key（発表の前は null。T-413）
      history: [], // 年ごとの1行の要約（T-412。Q-20）
      // ---- 1年の流れ（T-412。docs/api.md 3節） ----
      policy: null, // 今年の方針 { key, judge }（年のはじめは null）
      cursor: null, // 年表の続きの位置 { month, step, kind }
      contest: null, // 今年の大会 { status, round, reach }。status：pending（エントリー前）／entered／out（敗退）／qualified（3回戦を通過）／barred（活動自粛で出られない）／none（王者の年）
      champion: false, // 一度でも優勝したか（T-414。D-020 で王者の年はなくなった）
      winYear: null, // 初めて優勝した年（T-414）
      winYears: [], // 優勝した年の一覧（D-020 (1)）
      wins: 0, // 優勝の回数（D-020 (1)）
      streak: 0, // いまの連続の優勝の数（D-020 (1)）
      bestStreak: 0, // 連続で優勝した数の最大（称号「◯連覇」。D-020 (1)）
      busy: false, // 今年が売れっ子の年（優勝の次の年）か（D-020 (2)）
      money: null, // 所持金（万円。結成で config.money.start。D-020 (5)）
      rest: 0, // 活動自粛の残りの月（年をまたぐ）
      forks: 0, // 今年の分かれ道の数
      incidents: [], // 今年の事件の重さ
      timeline: [], // 今年の年表の行（docs/api.md 7.3節）
      stop: null, // 年表が止まった理由 { reason }
      fork: null, // 分かれ道 { key, judge, month }
      incident: null, // 事件の中身
      yearEnd: null, // 年末のまとめ（仮）
      end: null, // 終わり方 { reason, year, month, ending }（reason：full／disband／retire、ending：エンディングの key。T-415）
      finished: false, // 結果を閉じたか
      seen: { endings: knownKeys(Dopa.config.endings, opts.seenEndings), traits: knownKeys(Dopa.config.traits, opts.seenTraits) }, // 前に見たもの（結果の「新しく見た」。T-415）
      traitLog: [], // このプレイで持った持ち味（結成した2人の分と、あとから付いた分。持ち味の図鑑。T-415）
      // ---- ライバルと大会（T-413。docs/api.md 3節・contest.js） ----
      rivals: [], // いまいるライバル（約40組。commit で作る）
      rivalSeq: 0, // ライバルの id の通し番号
      rivalNames: [], // このプレイで使ったライバルの名前（重ねない）
      season: null, // 今年のライバルの事件・大会の出来と、準決勝・敗者復活戦・決勝・最終決戦の決まり、年末のニュース
      stage: null, // 自分の舞台 { round, performed, result }（phase 'stage'）
      prevPanel: null, // 前の年の審査員7人（入れ替わりの元）
      panelYear: 0, // panel を発表した年
      panelChange: null, // 今年の発表 { joined, left, at: 'stage'/'yearEnd' }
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
    return Dopa.career.actions(state);
  };

  // 出された操作が actions(state) の1つと同じか（type と、key・judge・index。confirm・label・primary は読まない）
  const ACTION_FIELDS = ['key', 'judge', 'index', 'first'];
  function sameAction(allowed, action) {
    if (allowed.type !== action.type) return false;
    for (const f of ACTION_FIELDS) {
      const want = allowed[f] === undefined ? null : allowed[f];
      const got = action[f] === undefined ? null : action[f];
      if (want !== got) return false;
    }
    return true;
  }

  // 方針の操作の形が違うときの理由（docs/api.md 5節）
  function policyProblem(state, action) {
    const config = C();
    const p = config.policies.find((x) => x.key === action.key);
    if (!p) return '知らない方針です';
    if (Dopa.career.policyDisabled(state, p.key)) return config.text.busyDisabled;
    if (p.needsJudge && !R().isJudge(action.judge)) return '先輩と飲み歩くは、会に顔を出す審査員を1人選んでください';
    if (!p.needsJudge && action.judge !== undefined && action.judge !== null) return '審査員を選ぶのは「先輩と飲み歩く」だけです';
    return null;
  }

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
    state.money = C().money.start;
    state.yearStart = { abilities: U().clone(state.abilities), chaos: state.chaos, popularity: state.popularity, money: state.money };
    state.traitLog = R().comboTraits(state.combo).slice();
    Dopa.contest.createRivals(state); // ライバル40組（流れ 'rivals' 0。T-413）
    events.push({ type: 'formed', combo: comboView(state) });
    events.push({ type: 'yearStarted', year: state.year, yearLabel: yearLabel(state.year) });
  }

  // =========================================================================
  // apply
  // =========================================================================

  // apply の入口の複製。ライバル（state.rivals の1組ずつ）と今年の大会（state.season）は大きいので、深くは写さずに前の state と共有する
  // （T-413。年表の途中の操作では変わらないので、写すと遅いだけ）。共有したものを書き換えるのは contest.js だけで、
  // 書き換える前に必ず自分の写しに取り替える（contest.js の ownRivals・ownRival・ownSeason）。JSON にしたときの中身は深く写したときと同じ
  function cloneState(input) {
    const out = {};
    for (const key of Object.keys(input)) {
      const v = input[key];
      if (v === undefined) continue;
      if (key === 'rivals' && Array.isArray(v)) out[key] = v.slice();
      else if (key === 'season') out[key] = v;
      else out[key] = U().clone(v);
    }
    return out;
  }

  engine.apply = function (input, action) {
    if (!input || typeof input !== 'object') return reject(input, action, '状態がありません');
    if (!action || typeof action !== 'object' || typeof action.type !== 'string') return reject(input, action, '操作の形が正しくありません');
    const list = engine.actions(input);
    if (!list.some((a) => a.type === action.type)) return reject(input, action, 'いまは出せない操作です');
    if (action.type === 'policy') {
      const problem = policyProblem(input, action);
      if (problem) return reject(input, action, problem);
    }
    if (!list.some((a) => sameAction(a, action))) return reject(input, action, action.type === 'choose' ? 'その選択肢はありません' : 'いまは出せない操作です');
    const state = cloneState(input);
    const events = [];
    const K = Dopa.career;
    if (action.type === 'roll') roll(state, events);
    else if (action.type === 'commit') commit(state, events);
    else if (action.type === 'policy') K.policy(state, action, events);
    else if (action.type === 'choose') K.choose(state, action, events);
    else if (action.type === 'next') K.next(state, events);
    else if (action.type === 'perform') {
      if (state.phase === 'stage') Dopa.contest.perform(state, events);
      else Dopa.final.perform(state, events);
    } else if (action.type === 'order') Dopa.final.order(state, action, events);
    else if (action.type === 'continue') K.continueYear(state, events);
    else if (action.type === 'disband') K.disband(state, events);
    else if (action.type === 'finish') K.finish(state, events);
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
    // 毎月の事件の確率：持ち味（綱渡り上手・火種持ち）と、年表の途中なら今年の方針の効きを入れる
    const inYear = state.policy && ['timeline', 'fork', 'incident'].indexOf(state.phase) >= 0;
    const rate = R().incidentRate(chaos, state.mode, { traits: R().comboTraits(state.combo), policy: inYear ? state.policy.key : null });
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
    if (a.type === 'commit') return t.commit;
    return Dopa.career.actionLabel(state, a);
  }

  // view の actions：actions(state) と同じ操作に、ボタンの文字（label）と主ボタンの印（primary）を付けたもの。
  // 2回押しの印（confirm）は actions(state) が付けたものをそのまま渡す。
  // year の policy は札（と審査員）を選ぶ操作なので primary を付けない（選んだあとの「この方針でいく」を UI が主ボタンにする。
  // ボタンの文字は view.yearPlan.decideLabel）。先輩と飲み歩くの操作には審査員の表示名 judgeDisplay を足す
  function actionsView(state) {
    const list = engine.actions(state);
    return list.map((a, i) => {
      const extra = { label: actionLabel(state, a), primary: a.type !== 'policy' && i === list.length - 1 && !a.confirm };
      if (a.type === 'policy' && a.judge) extra.judgeDisplay = R().judgeDisplay(a.judge);
      return Object.assign({}, a, extra);
    });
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

  // 年のはじめ：方針5つの札、見込み（Q-18）、去年の結果、危険水域の知らせ
  function yearView(state) {
    if (state.phase !== 'year') return null;
    return Object.assign(
      {
        // disabled・disabledReason：売れっ子の年に選べない方針（D-020 (2)）
        policies: C().policies.map((p) => {
          const off = Dopa.career.policyDisabled(state, p.key);
          return { key: p.key, label: p.label, growsText: p.growsText, gaugeText: p.gaugeText, costText: p.costText, needsJudge: !!p.needsJudge, disabled: off, disabledReason: off ? C().text.busyDisabled : null };
        }),
      },
      Dopa.career.yearPlanExtra(state),
    );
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
      month: Dopa.career.month(state), // 年表の途中の月（timeline・fork・incident のときだけ）
      // 所持金（万円。D-020 (5)）。結成の前は null
      money: state.money === null || state.money === undefined ? null : state.money,
      moneyText: state.money === null || state.money === undefined ? null : Dopa.career.moneyText(state.money),
      combo: comboView(state),
      abilities: abilitiesView(state),
      gauges: gaugesView(state),
      judges: judgesView(state),
      actions: actionsView(state),
      // 続きから保存してよい区切り（企画書12節：年のはじめ・分かれ道・大会のラウンドの区切り＝舞台の披露の前、
      // 決勝の顔ぶれ、決勝・最終決戦の披露の前。T-414。年末（続ける／解散を選ぶところ）も区切り。D-011 (5)・T-416）
      checkpoint: state.phase === 'year' || state.phase === 'fork' || state.phase === 'yearEnd' || (state.phase === 'stage' && !!state.stage && !state.stage.performed) || Dopa.final.checkpoint(state),
      gacha: gachaView(state),
      yearPlan: yearView(state),
      timeline: Dopa.career.timelineView(state),
      fork: Dopa.career.forkView(state),
      incident: Dopa.career.incidentView(state),
      stage: Dopa.contest.stageView(state),
      lineup: Dopa.final.lineupView(state),
      final: Dopa.final.finalView(state),
      vote: Dopa.final.voteView(state),
      yearEnd: Dopa.career.yearEndView(state),
      ending: Dopa.career.endingView(state),
      result: Dopa.ending.resultView(state),
      history: U().clone(state.history),
    };
  };

  // =========================================================================
  // 審査員の補足（docs/api.md 7.2節）。judgeBook(null) はプレイの外（タイトルからの名簿）
  // =========================================================================

  function prefsKnown(state, judge) {
    if (!state) return false;
    const p = C().judgePrefs;
    // 明かした印（縁が30以上になった／審査員の年に決勝に出た／持ち味「場を読む」で決勝の顔ぶれに入った）は一度立てたら下ろさない
    // （D-007 (2)。「場を読む」は持っているだけでは明かさず、決勝の顔ぶれから。D-006 (2)。T-414）
    return !!(judge.revealed || judge.bond >= p.revealBond);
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

  // 結果（T-415。docs/api.md 7.4節の view.result と同じ形）。終わるまで（phase が ending・result でない）は null
  engine.resultOf = function (state) {
    return state ? Dopa.ending.result(state) : null;
  };

  engine.STATE_VERSION = STATE_VERSION;
  Dopa.engine = engine;
})(typeof globalThis !== 'undefined' ? globalThis : this);
