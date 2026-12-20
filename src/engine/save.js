'use strict';
// 保存の形（docs/api.md 8節・企画書12節・Q-13・Q-19・Q-20。T-415）。Dopa.save。
// localStorage には触らない（読み書きは UI 側の src/ui/storage.js で try/catch に包む。CLAUDE.md）。ここは文字列を作る・読むところまで。
//
// キー dopamanzai.v2 の1つの文字列に、profile（名鑑・図鑑・解放）と run（続きからの途中のプレイ）を入れる：
//   { format: 2, profile, run }
// 0.1 のキー dopamanzai.v1 は読むだけで書き換えない。名鑑を1回だけ profile.legacy（「0.1 の大会」）に写す（合算しない。Q-19）。
// どの関数も、壊れた文字列・知らない形・古い版の run で例外を投げない。

(function (global) {
  const Dopa = (global.Dopa = global.Dopa || {});

  const save = {};

  function C() {
    return Dopa.config;
  }
  function U() {
    return Dopa.util;
  }
  function R() {
    return Dopa.rules;
  }

  function isObj(v) {
    return !!v && typeof v === 'object' && !Array.isArray(v);
  }
  function num(v) {
    return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : null;
  }
  function str(v) {
    return typeof v === 'string' ? v : null;
  }
  function keysIn(list, given) {
    const g = Array.isArray(given) ? given : [];
    return list.filter((x) => g.indexOf(x.key) >= 0).map((x) => x.key);
  }

  // =========================================================================
  // profile
  // =========================================================================

  save.empty = function () {
    return {
      records: [], // 名鑑（新しい順、config.storage.maxRecords 組まで）
      played: 0, // 0.2 で終えたプレイの数
      wins: 0, // 優勝の回数
      fastestWin: null, // 最速の優勝の年
      finals: 0, // 決勝に出た年の合計
      endings: {}, // エンディングの図鑑 { key: 見た回数 }
      traits: [], // 持ち味の図鑑（持ったことのある持ち味の key。config の並び）
      unlocked: C().startStyles.slice(), // 解放した芸風（はじめの3つを含む。create の unlocked に渡す）
      legacy: null, // 0.1 の大会（Q-19）{ records, played, wins, finals }。なければ null
      legacyChecked: false, // 0.1 の保存を見たか（引き継ぎは1回だけ）
    };
  };

  // 名鑑の1組（年ごとの1行の要約まで。Q-20）。y：年、p：方針の key、r：到達の key
  function recordHistory(history) {
    return history.map((h) => ({ y: h.year, p: h.policy, r: h.reach }));
  }

  // 終わった state（phase が ending・result）→ 名鑑の1組。終わっていなければ null
  save.toRecord = function (state) {
    if (!state || !state.end || !state.end.ending || !state.combo || (state.phase !== 'ending' && state.phase !== 'result')) return null;
    const E = Dopa.ending;
    const ctx = E.context(state);
    return {
      id: 's' + (state.seed >>> 0).toString(36),
      no: 0,
      name: state.combo.name,
      style: state.combo.style,
      mode: state.mode,
      reason: ctx.reason,
      year: ctx.year,
      winYear: ctx.won ? ctx.winYear : null,
      best: ctx.won ? 'won' : ctx.best,
      finals: ctx.finals,
      ending: state.end.ending,
      title: E.titleOf(ctx).key,
      streak: ctx.bestStreak, // 連続で優勝した数の最大（称号「{n}連覇」の n。D-021 (3)）
      traits: keysIn(C().traits, state.traitLog), // config の並び
      history: recordHistory(state.history),
    };
  };

  // profile に1プレイを足す（渡した profile は書き換えない）。
  // 返す：{ profile, record, unlocked: [新しく解放した芸風], newEndings: [初めて見たエンディング], newTraits: [初めて持った持ち味] }。
  // 終わっていない state なら record は null で profile はそのまま。同じプレイ（id が名鑑のいちばん上と同じ）は二重に足さない
  save.add = function (profile, state) {
    const base = normalize(profile) || save.empty();
    const record = save.toRecord(state);
    if (!record) return { profile: base, record: null, unlocked: [], newEndings: [], newTraits: [] };
    if (base.records.length && base.records[0].id === record.id) return { profile: base, record: base.records[0], unlocked: [], newEndings: [], newTraits: [] };
    const out = U().clone(base);
    out.played += 1;
    record.no = out.played;
    out.records = [record].concat(out.records).slice(0, C().storage.maxRecords);
    if (record.winYear !== null) {
      out.wins += 1;
      if (out.fastestWin === null || record.winYear < out.fastestWin) out.fastestWin = record.winYear;
    }
    out.finals += record.finals;
    const newEndings = [];
    if (!out.endings[record.ending]) newEndings.push(labelEnding(record.ending));
    out.endings[record.ending] = (out.endings[record.ending] || 0) + 1;
    const newTraits = [];
    for (const k of record.traits) if (out.traits.indexOf(k) < 0) newTraits.push(labelTrait(k));
    out.traits = keysIn(C().traits, out.traits.concat(record.traits));
    const unlocked = [];
    for (const k of Dopa.ending.earnedStyles(Dopa.ending.context(state))) {
      if (out.unlocked.indexOf(k) < 0) {
        const s = R().styleOf(k);
        unlocked.push({ key: k, label: s.label, note: s.unlockNote });
      }
    }
    out.unlocked = keysIn(C().styles, out.unlocked.concat(unlocked.map((u) => u.key)));
    return { profile: out, record: U().clone(record), unlocked, newEndings, newTraits };
  };

  function labelEnding(key) {
    const e = Dopa.ending.endingOf(key);
    return { key, title: e ? e.title : key };
  }
  function labelTrait(key) {
    const t = R().traitOf(key);
    return { key, label: t.label, color: t.color };
  }

  // create に渡す options の足し分（解放した芸風、見たエンディング・持ち味）
  save.createOptions = function (profile) {
    const p = normalize(profile) || save.empty();
    return { unlocked: p.unlocked.slice(), seenEndings: Object.keys(p.endings), seenTraits: p.traits.slice() };
  };

  // =========================================================================
  // 形をそろえる（壊れたもの・知らない key は捨てる）
  // =========================================================================

  function isRecord(r) {
    return isObj(r) && typeof r.name === 'string' && R().isStyle(r.style) && typeof r.ending === 'string' && !!Dopa.ending.endingOf(r.ending) && Array.isArray(r.history);
  }

  function cleanRecord(r) {
    const config = C();
    const reaches = Object.keys(config.text.reach);
    return {
      id: str(r.id) || '',
      no: num(r.no) || 0,
      name: r.name,
      style: r.style,
      mode: config.modes.some((m) => m.key === r.mode) ? r.mode : 'normal',
      reason: config.text.endReasons[r.reason] ? r.reason : 'full',
      year: num(r.year) || 1,
      winYear: num(r.winYear),
      best: reaches.indexOf(r.best) >= 0 ? r.best : null,
      finals: num(r.finals) || 0,
      ending: r.ending,
      title: config.titles.some((t) => t.key === r.title) ? r.title : config.titles[config.titles.length - 1].key,
      streak: num(r.streak) || 0,
      traits: keysIn(config.traits, r.traits),
      history: r.history.filter((h) => isObj(h) && num(h.y) !== null && config.policies.some((p) => p.key === h.p) && reaches.indexOf(h.r) >= 0).map((h) => ({ y: h.y, p: h.p, r: h.r })),
    };
  }

  function isLegacyRecord(r) {
    return isObj(r) && typeof r.name === 'string' && typeof r.won === 'boolean';
  }

  function cleanLegacyRecord(r) {
    return {
      name: r.name,
      comboLabel: str(r.comboLabel),
      modeLabel: str(r.modeLabel),
      reachedLabel: str(r.reachedLabel),
      won: r.won,
      score: num(r.score),
    };
  }

  function cleanLegacy(l) {
    if (!isObj(l) || !Array.isArray(l.records)) return null;
    return {
      records: l.records.filter(isLegacyRecord).slice(0, C().storage.legacyMax).map(cleanLegacyRecord),
      played: num(l.played) || 0,
      wins: num(l.wins) || 0,
      finals: num(l.finals) || 0,
    };
  }

  // 形をそろえる。profile でなければ null
  function normalize(p) {
    if (!isObj(p) || !Array.isArray(p.records)) return null;
    const config = C();
    const endings = {};
    if (isObj(p.endings)) for (const e of config.endings) if (num(p.endings[e.key])) endings[e.key] = num(p.endings[e.key]);
    return {
      records: p.records.filter(isRecord).slice(0, config.storage.maxRecords).map(cleanRecord),
      played: num(p.played) || 0,
      wins: num(p.wins) || 0,
      fastestWin: num(p.fastestWin) || null,
      finals: num(p.finals) || 0,
      endings,
      traits: keysIn(config.traits, p.traits),
      unlocked: keysIn(config.styles, config.startStyles.concat(Array.isArray(p.unlocked) ? p.unlocked : [])),
      legacy: cleanLegacy(p.legacy),
      legacyChecked: p.legacyChecked === true,
    };
  }
  save.normalize = normalize;

  // =========================================================================
  // 文字列
  // =========================================================================

  // data：{ profile, run }（run は suspend の戻り。なければ null）
  save.serialize = function (data) {
    const d = isObj(data) ? data : {};
    const profile = normalize(d.profile) || save.empty();
    const run = isObj(d.run) ? d.run : null;
    return JSON.stringify({ format: C().storage.format, profile, run });
  };

  // 壊れていても例外を投げない。読めないときは empty() と broken: true。run は形だけ見る（読めるかは resume で決まる）
  save.parse = function (text) {
    if (text === null || text === undefined || text === '') return { profile: save.empty(), run: null, broken: false };
    let data;
    try {
      data = JSON.parse(String(text));
    } catch (e) {
      return { profile: save.empty(), run: null, broken: true };
    }
    if (!isObj(data) || data.format !== C().storage.format) return { profile: save.empty(), run: null, broken: true };
    let p = null;
    try {
      p = normalize(data.profile);
    } catch (e) {
      p = null;
    }
    if (!p) return { profile: save.empty(), run: null, broken: true };
    const run = isObj(data.run) ? data.run : null;
    const broken = p.records.length !== Math.min(data.profile.records.length, C().storage.maxRecords);
    return { profile: p, run, broken };
  };

  // 0.1 の保存（dopamanzai.v1 の文字列）→ profile.legacy の形（「0.1 の大会」）。なければ・読めなければ null。v1 は書き換えない
  save.importV1 = function (textV1) {
    if (textV1 === null || textV1 === undefined || textV1 === '') return null;
    try {
      const data = JSON.parse(String(textV1));
      if (!isObj(data) || data.format !== C().storage.legacyFormat) return null;
      return cleanLegacy(data.profile);
    } catch (e) {
      return null;
    }
  };

  // 起動のときの読み込み（UI の入口）：v2 を読み、まだ 0.1 を見ていなければ1回だけ引き継ぐ。
  // 返す：{ profile, run, broken, imported（引き継いだ 0.1 の組の数）, changed（書き戻すべきか） }
  save.load = function (textV2, textV1) {
    const r = save.parse(textV2);
    let imported = 0;
    let changed = false;
    if (!r.profile.legacyChecked) {
      const legacy = save.importV1(textV1);
      r.profile.legacy = legacy;
      r.profile.legacyChecked = true;
      imported = legacy ? legacy.records.length : 0;
      changed = true;
    }
    return { profile: r.profile, run: r.run, broken: r.broken, imported, changed };
  };

  // =========================================================================
  // 続きから（企画書12節。UI は view.checkpoint が true のときに suspend して書く）
  // =========================================================================

  const PHASES = ['year', 'timeline', 'fork', 'incident', 'stage', 'lineup', 'final', 'vote', 'yearEnd', 'ending', 'result'];
  // phase ごとに、なければ描けない持ち物
  function phaseOk(s) {
    switch (s.phase) {
      case 'timeline':
        return isObj(s.policy) && isObj(s.stop) && isObj(s.cursor);
      case 'fork':
        return isObj(s.policy) && isObj(s.fork) && isObj(s.cursor);
      case 'incident':
        return isObj(s.policy) && isObj(s.incident) && isObj(s.cursor);
      case 'stage':
        return isObj(s.stage) && isObj(s.contest) && isObj(s.season);
      case 'lineup':
      case 'final':
      case 'vote':
        return isObj(s.season) && isObj(s.season.final) && isObj(s.contest);
      case 'yearEnd':
        return isObj(s.yearEnd);
      case 'ending':
      case 'result':
        return isObj(s.end) && typeof s.end.ending === 'string' && !!Dopa.ending.endingOf(s.end.ending);
      default:
        return true;
    }
  }

  // state → run（JSON にできる値）。結成ガチャの途中と、結果を閉じたあとは null（続きにするものがない）
  save.suspend = function (state) {
    if (!isObj(state) || PHASES.indexOf(state.phase) < 0 || state.finished) return null;
    try {
      return { format: C().storage.runFormat, v: Dopa.engine.STATE_VERSION, state: JSON.parse(JSON.stringify(state)) };
    } catch (e) {
      return null;
    }
  };

  // run → state。形・版が合わなければ null（例外を投げない）。返す state は run と共有しない
  save.resume = function (run) {
    try {
      if (!isObj(run) || run.format !== C().storage.runFormat || run.v !== Dopa.engine.STATE_VERSION || !isObj(run.state)) return null;
      const s = run.state;
      if (s.v !== Dopa.engine.STATE_VERSION || PHASES.indexOf(s.phase) < 0 || s.finished) return null;
      if (!isObj(s.combo) || !isObj(s.abilities) || !Array.isArray(s.judges) || s.judges.length !== C().judges.length) return null;
      if (!Array.isArray(s.rivals) || !Array.isArray(s.history) || !isObj(s.rng) || typeof s.seed !== 'number' || !phaseOk(s)) return null;
      const state = JSON.parse(JSON.stringify(s));
      Dopa.engine.view(state); // 描けない形なら下の catch で null
      if (!Dopa.engine.actions(state).length) return null;
      return state;
    } catch (e) {
      return null;
    }
  };

  // タイトルの「続きから」に出す要約（run が読めなければ null）
  save.runInfo = function (run) {
    const state = save.resume(run);
    if (!state) return null;
    const t = C().text.run;
    return {
      name: state.combo.name,
      year: state.year,
      yearLabel: U().fill(C().text.yearLabel, { n: state.year }),
      phase: state.phase,
      phaseLabel: t.phase[state.phase],
      modeLabel: R().modeOf(state.mode).label,
      label: U().fill(t.label, { name: state.combo.name, year: state.year }),
    };
  };

  // =========================================================================
  // 名鑑・図鑑の画面（book）に渡す形（UI は並べて描くだけ）
  // =========================================================================

  function historyView(rows) {
    const config = C();
    return rows.map((h) => ({
      year: h.y,
      yearLabel: U().fill(config.text.yearLabel, { n: h.y }),
      policy: h.p,
      policyLabel: R().policyOf(h.p).label,
      reach: h.r,
      reachLabel: config.text.reach[h.r],
    }));
  }

  function recordView(r) {
    const config = C();
    const t = config.text;
    const style = R().styleOf(r.style);
    const e = Dopa.ending.endingOf(r.ending);
    const title = config.titles.find((x) => x.key === r.title);
    const won = r.winYear !== null;
    return {
      id: r.id,
      no: r.no,
      name: r.name,
      style: r.style,
      styleLabel: style.label,
      mode: r.mode,
      modeLabel: R().modeOf(r.mode).label,
      reason: r.reason,
      reasonLabel: t.endReasons[r.reason],
      year: r.year,
      yearLabel: U().fill(t.yearLabel, { n: r.year }),
      won,
      winYear: r.winYear,
      achievement: won ? U().fill(t.result.won, { n: r.winYear }) : r.best ? U().fill(t.result.best, { label: t.reach[r.best] }) : t.result.none,
      finals: r.finals,
      finalsLabel: r.finals > 0 ? U().fill(t.result.finals, { n: r.finals }) : t.result.finalsNone,
      ending: r.ending,
      endingTitle: e.title,
      title: r.title,
      titleLabel: title ? U().fill(title.label, { n: r.streak }) : null,
      history: historyView(r.history),
    };
  }

  save.book = function (profile) {
    const p = normalize(profile) || save.empty();
    const config = C();
    const t = config.text.book;
    return {
      labels: { records: t.records, endings: t.endings, traits: t.traits, history: t.history, legacy: t.legacy },
      stats: {
        played: p.played,
        playedLabel: U().fill(t.played, { n: p.played }),
        wins: p.wins,
        winsLabel: U().fill(t.wins, { n: p.wins }),
        fastestWin: p.fastestWin,
        fastestLabel: p.fastestWin ? U().fill(t.fastest, { n: p.fastestWin }) : t.fastestNone,
        finals: p.finals,
      },
      records: p.records.map(recordView),
      endings: config.endings.map((e) => {
        const count = p.endings[e.key] || 0;
        return { key: e.key, seen: count > 0, count, title: count > 0 ? e.title : t.unknown, hint: count > 0 ? null : e.hint };
      }),
      endingsSeen: config.endings.filter((e) => p.endings[e.key]).length,
      endingsTotal: config.endings.length,
      traits: config.traits.map((tr) => {
        const seen = p.traits.indexOf(tr.key) >= 0;
        return { key: tr.key, seen, color: tr.color, colorLabel: R().colorOf(tr.color).label, label: seen ? tr.label : t.unknown, effect: seen ? tr.effect : null };
      }),
      traitsSeen: p.traits.length,
      traitsTotal: config.traits.length,
      styles: config.styles.map((s) => ({ key: s.key, label: s.label, unlocked: p.unlocked.indexOf(s.key) >= 0, note: s.unlockNote })),
      legacy: p.legacy && p.legacy.records.length ? { title: t.legacy, note: t.legacyNote, played: p.legacy.played, wins: p.legacy.wins, finals: p.legacy.finals, records: U().clone(p.legacy.records) } : null,
    };
  };

  Dopa.save = save;
})(typeof globalThis !== 'undefined' ? globalThis : this);
