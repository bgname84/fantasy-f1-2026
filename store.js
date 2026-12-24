// ============================================================
//  STORE — capa de almacenamiento
//  La semilla de la temporada vive en data.js (igual para todos).
//  El "overlay" guarda SOLO los cambios nuevos (picks, resultados
//  que captures, pagos). Puede persistir en:
//    - localStorage  (modo local, por defecto)
//    - Supabase      (modo compartido online)
//
//  TEMPORADAS EN LA MISMA BASE: desde 2027 cada fila lleva el año
//  por delante ("2027:AUSTRALIA", "2027:BG"). Las filas de 2026 no
//  llevan prefijo y NO se tocan: siguen sirviendo al archivo /2026/.
//  Compartido entre temporadas (sin prefijo): "__roster__" (usuarios
//  y claves) y "__prefs__" (preferencias de cada usuario, p. ej. tema).
// ============================================================
(function () {
  const SEED = window.SEASON_DATA;
  const PFX = SEED.year + ":";
  const SHARED = ["__roster__", "__prefs__"];
  const toKey = k => SHARED.indexOf(k) !== -1 ? k : PFX + k;          // llave de la app -> llave en la base
  const fromKey = k => SHARED.indexOf(k) !== -1 ? k : (String(k).indexOf(PFX) === 0 ? String(k).slice(PFX.length) : null);

  // ---- merge: SEED + overlay -> estado completo ----
  function buildState(overlay) {
    // deep-ish clone of seed parts we may override
    const picks = {};
    for (const r in SEED.picks) picks[r] = Object.assign({}, SEED.picks[r]);
    const results = {};
    for (const r in SEED.results) results[r] = Object.assign({}, SEED.results[r]);

    // apply overlay picks
    for (const r in (overlay.picks || {})) {
      picks[r] = picks[r] || {};
      for (const p in overlay.picks[r]) picks[r][p] = overlay.picks[r][p];
    }
    // apply overlay results
    for (const r in (overlay.results || {})) {
      results[r] = results[r] || {};
      for (const d in overlay.results[r]) {
        results[r][d] = Object.assign({}, results[r][d], overlay.results[r][d]);
      }
    }
    // race meta overrides (status/locked/sprint/driversRequired)
    const calendar = SEED.calendar.map(rc => {
      const m = (overlay.raceMeta || {})[rc.name];
      return m ? Object.assign({}, rc, m) : Object.assign({}, rc);
    });

    // ---- Roster + credenciales (guardado en race_meta bajo "__roster__") ----
    const rosterEdits = ((overlay.raceMeta || {})["__roster__"] || {}).edits || {};
    const seedCreds = window.FF1_USERS || {};
    const admins = (window.FF1_CONFIG && window.FF1_CONFIG.ADMINS) || [];
    const players = [];
    SEED.players.forEach(p => {
      const e = rosterEdits[p.code] || {};
      if (e.active === false && admins.indexOf(p.code) === -1) return;   // removido (admins nunca se remueven)
      players.push({ code: p.code, fullName: e.fullName || p.fullName, shortName: e.shortName || p.shortName });
    });
    Object.keys(rosterEdits).forEach(code => {     // participantes agregados
      const e = rosterEdits[code];
      if (e.added && e.active !== false && !SEED.players.some(p => p.code === code)) {
        players.push({ code, fullName: e.fullName || code, shortName: e.shortName || code });
      }
    });
    // ---- Pilotos sustituidos (guardado en race_meta bajo "__seats__") ----
    // Los puntos van por el AUTO: el asiento mantiene su nombre interno y solo
    // cambia la etiqueta visible, asi no se rompen picks ni resultados guardados.
    const seatEdits = ((overlay.raceMeta || {})["__seats__"] || {}).edits || {};
    const seats = {};
    const seatBase = (window.FF1_CONFIG && window.FF1_CONFIG.SEATS) || {};
    Object.keys(seatBase).forEach(d => { seats[d] = Object.assign({}, seatBase[d]); });
    Object.keys(seatEdits).forEach(d => { seats[d] = Object.assign({}, seats[d], seatEdits[d]); });
    Object.keys(seats).forEach(d => { if (!seats[d].current) delete seats[d]; });

    // ---- Preferencias por usuario (race_meta "__prefs__"): hoy solo el tema ----
    const prefs = ((overlay.raceMeta || {})["__prefs__"] || {}).edits || {};

    const creds = {};
    SEED.players.forEach(p => { if (seedCreds[p.code]) creds[p.code] = seedCreds[p.code]; });
    Object.keys(rosterEdits).forEach(code => { if (rosterEdits[code].password) creds[code] = rosterEdits[code].password; });

    return {
      year: SEED.year,
      pointsSystem: SEED.pointsSystem,
      teams: SEED.teams,
      driverTeam: SEED.driverTeam,
      seats,
      players,
      creds,
      rosterEdits,
      prefs,
      pagos: SEED.pagos,
      calendar,
      picks,
      results,
      payments: Object.assign({}, SEED.payments || {}, overlay.payments || {}),
    };
  }

  function emptyOverlay() {
    return { picks: {}, results: {}, raceMeta: {}, payments: {} };
  }

  // merge de race_meta; para el roster (__roster__) funde edits POR CÓDIGO (evita pisar cambios concurrentes)
  function mergeMeta(cur, data) {
    const out = Object.assign({}, cur, data);
    if (data && data.edits) {
      out.edits = Object.assign({}, cur && cur.edits);
      for (const c in data.edits) out.edits[c] = Object.assign({}, out.edits[c], data.edits[c]);
    }
    return out;
  }

  // ---------------- Local adapter ----------------
  function LocalStore() {
    const KEY = "ff1_overlay_" + SEED.year;
    let overlay = emptyOverlay();
    let listeners = [];
    function load() {
      try { overlay = Object.assign(emptyOverlay(), JSON.parse(localStorage.getItem(KEY) || "{}")); }
      catch (e) { overlay = emptyOverlay(); }
    }
    function save() { localStorage.setItem(KEY, JSON.stringify(overlay)); listeners.forEach(f => f()); }
    return {
      mode: "local",
      async init() { load(); },
      state() { return buildState(overlay); },
      onChange(f) { listeners.push(f); },
      async setPicks(race, player, drivers) {
        overlay.picks[race] = overlay.picks[race] || {};
        overlay.picks[race][player] = drivers; save();
      },
      async setResult(race, driver, data) {
        overlay.results[race] = overlay.results[race] || {};
        overlay.results[race][driver] = Object.assign({}, overlay.results[race][driver], data); save();
      },
      async setResultsBulk(race, entries) {
        overlay.results[race] = overlay.results[race] || {};
        entries.forEach(({ driver, data }) => {
          overlay.results[race][driver] = Object.assign({}, overlay.results[race][driver], data);
        });
        save();
      },
      async clearResult(race, driver) {
        if (overlay.results[race]) { delete overlay.results[race][driver]; save(); }
      },
      async setRaceMeta(race, data) {
        overlay.raceMeta[race] = mergeMeta(overlay.raceMeta[race], data); save();
      },
      async setPayment(player, data) {
        overlay.payments[player] = Object.assign({}, overlay.payments[player], data); save();
      },
      async resetAll() { overlay = emptyOverlay(); save(); },
    };
  }

  // ---------------- Supabase adapter ----------------
  function SupabaseStore(url, key) {
    let sb = null, overlay = emptyOverlay(), listeners = [];
    async function loadLib() {
      if (window.supabase) return;
      await new Promise((res, rej) => {
        const s = document.createElement("script");
        s.src = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.min.js";
        s.onload = res; s.onerror = rej; document.head.appendChild(s);
      });
    }
    async function pull() {
      const ov = emptyOverlay();
      // Solo las filas de ESTA temporada (prefijo del año). Se filtra en la base
      // para no chocar con el tope de 1000 filas por consulta al juntarse dos años.
      const [pk, rs, rm, pm] = await Promise.all([
        sb.from("picks").select("*").like("race", PFX + "%"),
        sb.from("results").select("*").like("race", PFX + "%"),
        sb.from("race_meta").select("*"),
        sb.from("payments").select("*").like("player", PFX + "%"),
      ]);
      (pk.data || []).forEach(r => { const k = fromKey(r.race); if (k == null) return; ov.picks[k] = ov.picks[k] || {}; ov.picks[k][r.player] = r.drivers; });
      (rs.data || []).forEach(r => { const k = fromKey(r.race); if (k == null) return; ov.results[k] = ov.results[k] || {}; ov.results[k][r.driver] = r.data; });
      (rm.data || []).forEach(r => { const k = fromKey(r.race); if (k == null) return; ov.raceMeta[k] = r.data; });
      (pm.data || []).forEach(r => { const k = fromKey(r.player); if (k == null) return; ov.payments[k] = r.data; });
      // Si la base no responde (proyecto pausado, sin red) NO se pisa lo que ya
      // habia: la app sigue mostrando la temporada que viaja en data.js.
      const failed = [pk, rs, rm, pm].some(x => x.error);
      api.offline = failed;
      if (!failed) overlay = ov;
    }
    const api = {
      mode: "supabase",
      offline: false,
      async init() {
        api.offline = true;            // hasta que el primer pull salga bien
        await loadLib();
        sb = window.supabase.createClient(url, key);
        // No esperar para siempre: si la base tarda, se arranca con data.js y el
        // pull termina en segundo plano (al llegar, refresca la pantalla).
        await Promise.race([
          pull().then(() => listeners.forEach(f => f())),
          new Promise(res => setTimeout(res, 7000)),
        ]);
        const refresh = async () => { await pull(); listeners.forEach(f => f()); };
        ["picks", "results", "race_meta", "payments"].forEach(t =>
          sb.channel("rt_" + t).on("postgres_changes", { event: "*", schema: "public", table: t }, refresh).subscribe());
      },
      state() { return buildState(overlay); },
      onChange(f) { listeners.push(f); },
      async setPicks(race, player, drivers) {
        await sb.from("picks").upsert({ race: toKey(race), player, drivers }); await pull(); listeners.forEach(f => f());
      },
      async setResult(race, driver, data) {
        const cur = (overlay.results[race] || {})[driver] || {};
        await sb.from("results").upsert({ race: toKey(race), driver, data: Object.assign({}, cur, data) });
        await pull(); listeners.forEach(f => f());
      },
      async setResultsBulk(race, entries) {
        const rows = entries.map(({ driver, data }) => {
          const cur = (overlay.results[race] || {})[driver] || {};
          return { race: toKey(race), driver, data: Object.assign({}, cur, data) };
        });
        if (rows.length) await sb.from("results").upsert(rows);
        await pull(); listeners.forEach(f => f());
      },
      async clearResult(race, driver) {
        await sb.from("results").delete().match({ race: toKey(race), driver }); await pull(); listeners.forEach(f => f());
      },
      async setRaceMeta(race, data) {
        if (data && data.edits) await pull();   // roster: leer lo más fresco antes de fundir por-código
        const cur = overlay.raceMeta[race] || {};
        await sb.from("race_meta").upsert({ race: toKey(race), data: mergeMeta(cur, data) });
        await pull(); listeners.forEach(f => f());
      },
      async setPayment(player, data) {
        const cur = overlay.payments[player] || {};
        await sb.from("payments").upsert({ player: PFX + player, data: Object.assign({}, cur, data) });
        await pull(); listeners.forEach(f => f());
      },
    };
    return api;
  }

  const cfg = window.FF1_CONFIG || {};
  window.Store = (cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY)
    ? SupabaseStore(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY)
    : LocalStore();
  window.Store.isShared = window.Store.mode === "supabase";
})();
