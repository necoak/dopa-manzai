'use strict';
// 保存の形（docs/api.md 8節・企画書7節）。Dopa.save。
// localStorage には触らない（読み書きは UI 側で try/catch に包む。CLAUDE.md）。
//
// 保存するもの（profile）：
//   { records: [名鑑。新しい順。config.storage.maxRecords 組まで], played, wins, finals, best, bestPrelim, unlocked: [型の key] }

(function (global) {
  const Dopa = (global.Dopa = global.Dopa || {});

  const save = {};

  const FORMAT = 1; // 保存データの形の版。読めない版は broken にする

  function baseUnlocked() {
    return Dopa.config.comboTypes.filter((t) => t.unlock === 'always').map((t) => t.key);
  }

  save.empty = function () {
    return { records: [], played: 0, wins: 0, finals: 0, best: null, bestPrelim: null, unlocked: baseUnlocked() };
  };

  // 終わった state（phase が result）→ 名鑑に入れる1組。終わっていなければ null
  save.toRecord = function (state) {
    if (!state || state.phase !== 'result' || !state.outcome || !state.combo) return null;
    const r = Dopa.engine.resultOf(state);
    return {
      id: 's' + state.seed.toString(36) + '-' + state.combo.upper + '-' + state.combo.lower,
      name: r.name,
      combo: r.combo,
      comboLabel: r.comboLabel,
      mode: r.mode,
      modeLabel: r.modeLabel,
      reached: r.reached,
      reachedLabel: r.reachedLabel,
      won: r.won,
      place: r.place === undefined ? null : r.place,
      score: r.score,
      scoreKind: r.scoreKind,
    };
  };

  // profile に1大会を足す（書き換えずに新しい profile を返す）。
  // 返す：{ profile, record, unlocked: [新しく解放した型の key] }。終わっていない state なら record は null で、profile はそのまま
  save.add = function (profile, state) {
    const base = normalize(profile) || save.empty();
    const record = save.toRecord(state);
    if (!record) return { profile: base, record: null, unlocked: [] };
    const out = Dopa.util.clone(base);
    out.played += 1;
    record.no = out.played;
    out.records = [record].concat(out.records).slice(0, Dopa.config.storage.maxRecords);
    const reachedFinal = state.history.some((h) => h.kind === 'final');
    if (record.won) out.wins += 1;
    if (reachedFinal) out.finals += 1;
    if (record.scoreKind === 'final') {
      if (out.best === null || record.score > out.best) out.best = record.score;
    }
    for (const h of state.history) {
      if (h.kind === 'prelim' && (out.bestPrelim === null || h.score > out.bestPrelim)) out.bestPrelim = h.score;
    }
    const unlocked = [];
    for (const key of Dopa.rules.unlocksFor(reachedFinal, record.won)) {
      if (out.unlocked.indexOf(key) < 0) {
        out.unlocked.push(key);
        unlocked.push(key);
      }
    }
    return { profile: out, record, unlocked };
  };

  save.serialize = function (profile) {
    const p = normalize(profile) || save.empty();
    p.records = p.records.slice(0, Dopa.config.storage.maxRecords);
    return JSON.stringify({ format: FORMAT, profile: p });
  };

  function isRecord(r) {
    return !!r && typeof r === 'object' && typeof r.name === 'string' && typeof r.combo === 'string' && typeof r.reached === 'string' && typeof r.won === 'boolean';
  }

  function num(v) {
    return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : null;
  }

  // 形をそろえる。直せないものは null
  function normalize(p) {
    if (!p || typeof p !== 'object' || !Array.isArray(p.records)) return null;
    const known = Dopa.config.comboTypes.map((t) => t.key);
    const unlocked = baseUnlocked();
    if (Array.isArray(p.unlocked)) for (const k of p.unlocked) if (known.indexOf(k) >= 0 && unlocked.indexOf(k) < 0) unlocked.push(k);
    return {
      records: p.records.filter(isRecord).map((r) => Dopa.util.clone(r)),
      played: num(p.played) || 0,
      wins: num(p.wins) || 0,
      finals: num(p.finals) || 0,
      best: num(p.best),
      bestPrelim: num(p.bestPrelim),
      unlocked,
    };
  }

  // 壊れていても例外を投げない。読めた分だけを返し、broken で知らせる
  save.parse = function (text) {
    if (text === null || text === undefined || text === '') return { profile: save.empty(), broken: false };
    let data;
    try {
      data = JSON.parse(text);
    } catch (e) {
      return { profile: save.empty(), broken: true };
    }
    if (!data || typeof data !== 'object' || data.format !== FORMAT) return { profile: save.empty(), broken: true };
    const p = normalize(data.profile);
    if (!p) return { profile: save.empty(), broken: true };
    const broken = p.records.length !== data.profile.records.length;
    p.records = p.records.slice(0, Dopa.config.storage.maxRecords);
    return { profile: p, broken };
  };

  Dopa.save = save;
})(typeof globalThis !== 'undefined' ? globalThis : this);
