// ============================================================
//  FANTASY F1 — lógica y vistas (la temporada la define data.js)
// ============================================================
const Store = window.Store;
const CFG = window.FF1_CONFIG || {};
const YEAR = (window.SEASON_DATA && window.SEASON_DATA.year) || new Date().getFullYear();   // temporada en curso
let S = null;            // estado actual (Store.state())
let user = localStorage.getItem("ff1_user") || null;     // código de jugador
let viewAsPlayer = localStorage.getItem("ff1_view_player") === "1"; // admin viendo como jugador
let admin = false;                                       // se calcula en render() según whitelist
const ADMINS = (window.FF1_CONFIG && window.FF1_CONFIG.ADMINS) || [];
const canBeAdmin = code => ADMINS.includes(code);
let tab = "stats";   // la app abre en "Inicio"
let ui = { equipoRace: null, equipoPlayer: null, resRace: null, pilotosAll: false };

const $ = (s, r = document) => r.querySelector(s);
const el = (t, c, h) => { const e = document.createElement(t); if (c) e.className = c; if (h != null) e.innerHTML = h; return e; };
const PS = () => S.pointsSystem;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const lastName = n => { const p = String(n).trim().split(" "); return p[p.length - 1]; };
const teamOf = d => S.driverTeam[d];
const reqOf = r => (r && r.driversRequired) || 4;   // pilotos que pide la carrera
// ---- Pilotos sustituidos: los puntos van por el AUTO, no por el piloto ----
// El asiento guarda SIEMPRE su nombre interno (con el que ya hay selecciones y
// resultados); aqui solo se traduce a la etiqueta que ve la gente.
const seatOf = d => (S && S.seats && S.seats[d]) || null;
const dispName = d => { const s = seatOf(d); return s ? s.current : d; };
const dispLast = d => { const s = seatOf(d); return s ? s.current : lastName(d); };
const exLabel = d => { const s = seatOf(d); return s ? " (ex " + lastName(d) + ")" : ""; };
const fullLabel = d => dispName(d) + exLabel(d);
// Colores oficiales de las escuderías
const TEAM_COLORS = {
  "MERCEDES": "#27F4D2", "RED BULL": "#3671C6", "FERRARI": "#E8002D",
  "ASTON MARTIN": "#229971", "WILLIAMS": "#64C4FF", "MCLAREN": "#FF8000",
  "RACING BULLS": "#6692FF", "HAAS": "#B6BABD", "ALPINE": "#FF87BC",
  "AUDI": "#00A19B", "CADILLAC": "#C6A15B",
};
const teamColor = name => TEAM_COLORS[(name || "").toUpperCase()] || "#888";

// ---------- horarios / deadlines ----------
const SCHED = window.FF1_SCHEDULE || {};
const USERS = window.FF1_USERS || {};
function raceSprint(race) { const s = SCHED[race.name]; return (s && typeof s.sprint === "boolean") ? s.sprint : !!race.sprint; }
function raceDeadline(race) {
  if (race.deadline) return new Date(race.deadline);        // override del admin
  const iso = window.FF1_DEADLINE ? window.FF1_DEADLINE(race.name) : null;
  return iso ? new Date(iso) : null;
}
function raceTimes(race) { return SCHED[race.name] || {}; }
// CDMX (UTC-6, sin horario de verano) <-> input datetime-local / ISO UTC
function toCDMXInputValue(date) { return new Date(date.getTime() - 6 * 3600 * 1000).toISOString().slice(0, 16); }
function cdmxInputToUTCISO(val) { return new Date(val.slice(0, 16) + ":00-06:00").toISOString(); }

// ============================================================
//  Cargar resultados oficiales — DOS fuentes:
//   1) OpenF1 (api.openf1.org): datos del cronometraje en vivo, disponibles
//      a los pocos minutos de la bandera a cuadros. Fuente PRINCIPAL.
//   2) Ergast/Jolpica: clasificación curada, muy estable pero tarda horas.
//      Se usa de RESPALDO si OpenF1 aún no tiene la sesión.
//  Ambas producen exactamente los mismos puntos (validado en 3 carreras,
//  incluida una con sprint). Nada se guarda hasta que el admin confirma.
// ============================================================
const normName = s => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\./g, "").trim();
const apiRaces = j => (j && j.MRData && j.MRData.RaceTable && j.MRData.RaceTable.Races) || [];
async function apiFetch(url, optional) {
  try { const r = await fetch(url); if (!r.ok) throw new Error("HTTP " + r.status); return await r.json(); }
  catch (e) { if (optional) { console.warn("opcional falló", url, e); return null; } throw e; }
}
function rosterMaps() {
  const sur2name = {}, teammate = {}, teamDrivers = {};
  S.teams.forEach(tm => {
    teamDrivers[tm.name] = tm.drivers.slice();
    tm.drivers.forEach(d => sur2name[normName(d.split(" ").pop())] = d);
    if (tm.drivers.length === 2) { teammate[tm.drivers[0]] = tm.drivers[1]; teammate[tm.drivers[1]] = tm.drivers[0]; }
  });
  return { sur2name, teammate, teamDrivers };
}
// SUSTITUCIONES — reglamento: los puntos van por el AUTO, no por el piloto.
// Un piloto que la API reporta y que no esta en el roster (un sustituto) se
// acredita al asiento libre de su MISMO equipo. El equipo de la API se deduce
// del coequipero que SI reconocimos, asi no hace falta ninguna tabla de alias
// y sirve para cualquier sustitucion futura, no solo la de Ocon.
// Si los DOS pilotos de un equipo son desconocidos no hay forma de saber quien
// ocupa cual asiento: se dejan fuera y la pantalla de confirmacion lo avisa.
function asignarSustitutos(sobran, apiTeam2ours, teamDrivers, tomados) {
  const subs = [];
  sobran.forEach(x => {
    const ours = apiTeam2ours[normName(x.team || "")];
    if (!ours) return;
    const libre = (teamDrivers[ours] || []).find(d => !tomados.has(d));
    if (!libre) return;
    tomados.add(libre);
    subs.push({ api: x.name, seat: libre, team: ours, key: x.key });
  });
  return subs;
}
// R/Q/Sp: { piloto: {pos, classified, finished} }. Reglas del concurso:
// bonos solo si el coequipero del roster participó; rBonus solo a quien terminó.
// OJO: Q = PARRILLA DE SALIDA (no la clasificación), así los castigos de parrilla cuentan.
function buildEntries(R, Q, Sp, teammate, sprint) {
  return Object.keys(R).map(n => {
    const v = R[n], tm = teammate[n], tmRaced = !!(tm && (tm in R));
    const ok = v.finished && v.classified;
    const qB = (n in Q && tmRaced && (!(tm in Q) || Q[n].pos < Q[tm].pos)) ? 1 : 0;
    const rB = (ok && tmRaced && v.pos < R[tm].pos) ? 1 : 0;
    const sp = sprint && Sp[n] && Sp[n].classified ? Sp[n].pos : 0;
    return { driver: n, data: { position: ok ? v.pos : "DNF", sprintPos: sp, qBonus: qB, rBonus: rB } };
  });
}
// ---- Fuente 1: OpenF1 (rápida) ----
// La API limita las peticiones seguidas: van SECUENCIALES y con reintento.
// Si falta la clasificación (o el sprint en su caso) devolvemos null para caer
// al respaldo, en vez de calcular bonos en cero silenciosamente.
const OF1 = "https://api.openf1.org/v1";
const of1Cache = {};
async function of1Get(path, tries) {
  tries = tries || 3;
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(OF1 + path);
      if (r.ok) { const j = await r.json(); if (Array.isArray(j)) return j; }
    } catch (e) { console.warn("OpenF1 reintento", path, e); }
    await new Promise(res => setTimeout(res, 600 * (i + 1)));
  }
  return null;
}
async function fromOpenF1(race, sprint) {
  const ourDate = (raceTimes(race).race || "").slice(0, 10);
  if (!ourDate) return null;
  const sessions = of1Cache.races || (of1Cache.races = await of1Get(`/sessions?year=${YEAR}&session_name=Race`));
  if (!sessions) { of1Cache.races = null; return null; }
  const rs = sessions.find(s => (s.date_start || "").slice(0, 10) === ourDate);
  if (!rs) return null;
  const meetSessions = await of1Get(`/sessions?meeting_key=${rs.meeting_key}`);
  if (!meetSessions) return null;
  const raceRes = await of1Get(`/session_result?session_key=${rs.session_key}`);
  if (!raceRes || !raceRes.length) return null;
  const drivers = await of1Get(`/drivers?session_key=${rs.session_key}`);
  if (!drivers || !drivers.length) return null;
  const keyOf = nombre => { const s = meetSessions.find(x => x.session_name === nombre); return s ? s.session_key : null; };
  const sKey = keyOf("Sprint");
  // PARRILLA DE SALIDA: OpenF1 no tiene endpoint de parrilla, pero el primer registro
  // de posición de cada piloto en la sesión ES su posición de salida (validado: coincide
  // con la parrilla oficial). Se usa para el bono en vez de la clasificación.
  const posRows = await of1Get(`/position?session_key=${rs.session_key}`);
  if (!posRows || !posRows.length) return null;              // sin parrilla no hay bonos fiables
  let sRes = null;
  if (sprint && sKey) {
    sRes = await of1Get(`/session_result?session_key=${sKey}`);
    if (!sRes || !sRes.length) return null;                  // sprint incompleto → mejor el respaldo
  }
  const { sur2name, teammate, teamDrivers } = rosterMaps();
  const num2name = {}, apiTeam2ours = {}, tomados = new Set(), sobran = [];
  drivers.forEach(d => {
    const apellido = d.last_name || (d.full_name || "").split(" ").pop();
    const n = sur2name[normName(apellido)];
    if (n) {
      num2name[d.driver_number] = n; tomados.add(n);
      const t = S.driverTeam[n]; if (t && d.team_name) apiTeam2ours[normName(d.team_name)] = t;
    } else {
      sobran.push({
        key: d.driver_number, team: d.team_name,
        name: d.full_name || [d.first_name, d.last_name].filter(Boolean).join(" ") || ("#" + d.driver_number),
      });
    }
  });
  const subs = asignarSustitutos(sobran, apiTeam2ours, teamDrivers, tomados);
  subs.forEach(s => { num2name[s.key] = s.seat; });
  // OJO: quien abandona puede venir con position=null; sigue contando como "participó"
  // (su coequipero sí merece el bono), pero se ordena detrás de todos los clasificados.
  const norm = rows => {
    const out = {};
    (rows || []).forEach(r => {
      const n = num2name[r.driver_number]; if (!n) return;
      out[n] = {
        pos: r.position != null ? +r.position : 999,
        classified: r.position != null,
        finished: !(r.dnf || r.dns || r.dsq),
      };
    });
    return out;
  };
  const R = norm(raceRes);
  if (!Object.keys(R).length) return null;
  // parrilla = primer registro de posición de cada piloto (el más antiguo por fecha)
  const primeros = {};
  posRows.slice().sort((a, b) => (a.date || "").localeCompare(b.date || "")).forEach(p => {
    if (!(p.driver_number in primeros)) primeros[p.driver_number] = p;
  });
  const G = {};
  Object.values(primeros).forEach(p => {
    const n = num2name[p.driver_number];
    if (n && p.position) G[n] = { pos: +p.position, classified: true, finished: true };
  });
  if (!Object.keys(G).length) return null;
  const enCurso = rs.date_end ? Date.now() < new Date(rs.date_end).getTime() : false;
  return {
    entries: buildEntries(R, G, norm(sRes), teammate, sprint),
    source: "OpenF1 · cronometraje en vivo",
    provisional: enCurso || Object.keys(R).length < 15,
    subs,
  };
}
// ---- Fuente 2: Ergast/Jolpica (respaldo) ----
async function fromJolpica(race, sprint) {
  let round = null;
  const ourDate = (raceTimes(race).race || "").slice(0, 10);
  const sched = ourDate ? await apiFetch(`https://api.jolpi.ca/ergast/f1/${YEAR}.json?limit=100`, true) : null;
  const hit = apiRaces(sched).find(r => r.date === ourDate);
  if (hit) round = +hit.round;
  if (!round) round = raceTimes(race).apiRound;
  if (!round) return null;
  const base = `https://api.jolpi.ca/ergast/f1/${YEAR}/${round}`;
  const [rr, ss] = await Promise.all([
    apiFetch(base + "/results.json?limit=100", true),
    sprint ? apiFetch(base + "/sprint.json?limit=100", true) : Promise.resolve(null),
  ]);
  const rRace = apiRaces(rr)[0];
  if (!rRace || !rRace.Results) return null;
  const { sur2name, teammate, teamDrivers } = rosterMaps();
  const apiTeam2ours = {}, tomados = new Set(), sobran = [], asiento = {};
  rRace.Results.forEach(r => {                      // 1a pasada: los que si estan en el roster
    const k = normName(r.Driver.familyName), n = sur2name[k];
    if (!n) return;
    asiento[k] = n; tomados.add(n);
    const t = S.driverTeam[n]; if (t && r.Constructor) apiTeam2ours[normName(r.Constructor.name)] = t;
  });
  rRace.Results.forEach(r => {                      // 2a pasada: los sustitutos -> al auto
    const k = normName(r.Driver.familyName);
    if (asiento[k] || sobran.some(x => x.key === k)) return;
    sobran.push({
      key: k, team: (r.Constructor || {}).name,
      name: [r.Driver.givenName, r.Driver.familyName].filter(Boolean).join(" "),
    });
  });
  const subs = asignarSustitutos(sobran, apiTeam2ours, teamDrivers, tomados);
  subs.forEach(s => { asiento[s.key] = s.seat; });
  const nameOf = e => asiento[normName(e.Driver.familyName)];
  const R = {}, Q = {}, Sp = {};
  rRace.Results.forEach(r => {
    const n = nameOf(r); if (!n) return;
    R[n] = { pos: +r.position, classified: true, finished: /^\d+$/.test(r.positionText) };
    // PARRILLA (viene en el propio resultado). grid 0 = salida desde pits → al fondo.
    const g = +r.grid;
    Q[n] = { pos: g > 0 ? g : 999, classified: true, finished: true };
  });
  if (sprint) ((apiRaces(ss)[0] || {}).SprintResults || []).forEach(s => { const n = nameOf(s); if (n) Sp[n] = { pos: +s.position, classified: true, finished: true }; });
  if (!Object.keys(R).length) return null;
  return { entries: buildEntries(R, Q, Sp, teammate, sprint), source: "Ergast/Jolpica · clasificación oficial", provisional: false, subs };
}
async function loadOfficialResults(race) {
  const sprint = raceSprint(race);
  toast("Buscando resultados…");
  let out = null;
  try { out = await fromOpenF1(race, sprint); } catch (e) { console.warn("OpenF1 falló", e); }
  if (!out) {
    toast("Sin datos en vivo todavía; probando la fuente oficial…");
    try { out = await fromJolpica(race, sprint); } catch (e) { console.warn("Jolpica falló", e); }
  }
  if (!out || !out.entries.length) {
    toast("Todavía no hay resultados publicados de esta carrera. Al terminar suelen tardar unos minutos.", "err");
    return;
  }
  showResultsPreview(race, out.entries, sprint, out);   // confirmación: nada se guarda hasta Aplicar
}

// pantalla de confirmación de resultados (vista previa antes de aplicar)
function showResultsPreview(race, entries, sprint, meta) {
  const cur = S.results[race.name] || {};
  const totalOf = e => racePts(e.data.position) + sprintPts(e.data.sprintPos) + e.data.qBonus + e.data.rBonus;
  const changed = entries.filter(e => {
    const c = cur[e.driver] || {};
    return String(c.position) !== String(e.data.position) || (c.sprintPos || 0) !== e.data.sprintPos
      || (c.qBonus ? 1 : 0) !== e.data.qBonus || (c.rBonus ? 1 : 0) !== e.data.rBonus;
  }).length;

  // sustituciones detectadas: el resultado del sustituto se acredito al AUTO
  const subBySeat = {};
  ((meta && meta.subs) || []).forEach(s => { subBySeat[s.seat] = s; });
  const subTxt = Object.keys(subBySeat)
    .map(k => esc(lastName(subBySeat[k].api)) + " → auto " + esc(subBySeat[k].team))
    .join(" · ");
  // asientos del roster que se quedaron SIN resultado. Es justo el sintoma de un
  // cambio de piloto que no se pudo acreditar: en un concurso con dinero conviene
  // verlo antes de guardar, no despues.
  const conDatos = new Set(entries.map(e => e.driver));
  const faltan = S.teams.flatMap(t => t.drivers).filter(d => !conDatos.has(d));

  const bg = el("div", "modal-bg");
  const box = el("div", "modal wide");
  box.appendChild(el("h2", null, "Confirmar resultados"));
  const sub = el("p", "muted small");
  sub.innerHTML = `<b>R${race.round} · ${esc(race.name)}</b>${sprint ? ' <span class="badge sprint">SPRINT</span>' : ""} — revisa y confirma. `
    + (changed ? `<b class="warn">${changed} piloto(s) cambian</b> respecto a lo capturado.` : '<span class="ok">Coincide con lo ya capturado.</span>')
    + (meta && meta.source ? `<br><span class="muted">Fuente: ${esc(meta.source)} · ${entries.length} pilotos</span>` : "")
    + (meta && meta.provisional ? '<br><b class="warn">⚠️ Datos provisionales (la carrera puede seguir en curso o faltar la clasificación). Revísalos bien o vuelve a cargar más tarde.</b>' : "")
    + (subTxt ? `<br><b class="warn">🔁 Sustituciones: ${subTxt}</b> — los puntos se acreditan al <b>auto</b>, según reglamento.` : "")
    + (faltan.length ? `<br><b class="err">⚠️ Sin resultado: ${faltan.map(d => esc(dispLast(d))).join(", ")}</b> — revisa si hubo un cambio de piloto que no se pudo acreditar antes de aplicar.` : "");
  box.appendChild(sub);

  const rows = entries.slice().sort((a, b) => totalOf(b) - totalOf(a));
  let h = `<table class="capture"><thead><tr><th>Piloto</th><th>Pos</th>${sprint ? "<th>Spr</th><th>+Spr</th>" : ""}<th>Q</th><th>R</th><th class="num">Pts</th></tr></thead><tbody>`;
  rows.forEach(e => {
    const d = e.data;
    const sb = subBySeat[e.driver];
    h += `<tr><td><span class="tdot" style="background:${teamColor(teamOf(e.driver))}"></span>${esc(dispLast(e.driver))}`
      + (sb ? ` <span class="small warn">← ${esc(lastName(sb.api))}</span>` : "") + `</td>`
      + `<td>${esc(String(d.position))}</td>`
      + (sprint ? `<td>${d.sprintPos || ""}</td><td>${sprintPts(d.sprintPos) || ""}</td>` : "")
      + `<td class="ok">${d.qBonus ? "✓" : ""}</td><td class="ok">${d.rBonus ? "✓" : ""}</td>`
      + `<td class="num"><b>${totalOf(e)}</b></td></tr>`;
  });
  h += "</tbody></table>";
  const wrap = el("div", "matrix"); wrap.innerHTML = h; box.appendChild(wrap);
  box.appendChild(el("div", "small muted", sprint
    ? "Sprint según reglamento: puntos oficiales F1 por posición (8·7·6·5·4·3·2·1) y sin bono de coequipero en el sprint. Los bonos Q/R salen de la parrilla de salida y de la carrera. El Driver of the Day se asigna a mano y se conserva."
    : "Q = salió por delante de su coequipero en la PARRILLA (incluye castigos) · R = le ganó en carrera. El Driver of the Day se asigna a mano y se conserva."));

  const apply = el("button", "btn primary block", "✓ Aplicar resultados");
  apply.onclick = async () => {
    apply.disabled = true; apply.textContent = "Aplicando…";
    try {
      await Store.setResultsBulk(race.name, entries);
      bg.remove(); toast(`✔ Resultados aplicados (${entries.length} pilotos) · asigna el DOTD`, "ok"); render();
    } catch (e) { console.error(e); apply.disabled = false; apply.textContent = "✓ Aplicar resultados"; toast("Error al guardar, intenta de nuevo.", "err"); }
  };
  const cancel = el("button", "btn block", "Cancelar (no guarda nada)");
  cancel.onclick = () => bg.remove();
  box.appendChild(apply); box.appendChild(cancel);
  bg.appendChild(box); bg.onclick = e => { if (e.target === bg) bg.remove(); };
  document.body.appendChild(bg);
}

// ---------- exportar a Excel (admin), parecido al archivo original ----------
async function loadXLSX() {
  if (window.XLSX) return;
  await new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = "https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js";
    s.onload = res; s.onerror = rej; document.head.appendChild(s);
  });
}
async function exportResultsExcel() {
  toast("Generando Excel…");
  try {
    await loadXLSX();
    const XLSX = window.XLSX;
    const players = S.players;
    const scored = scoredRaces();
    const scoredSet = new Set(scored.map(r => r.name));
    const place = {}; standings().forEach(r => place[r.code] = r.place);
    const wb = XLSX.utils.book_new();

    // 1) Hoja "Puntos" (matriz carreras x jugadores, como el original)
    const m = [["", ...players.map(p => p.shortName)]];
    S.calendar.filter(r => r.status !== "cancelled").forEach(r => {
      m.push([r.name, ...players.map(p => scoredSet.has(r.name) ? (playerRacePts(r.name, p.code) || 0) : "")]);
    });
    m.push([]);
    m.push(["TOTAL", ...players.map(p => playerTotal(p.code))]);
    m.push(["Lugar", ...players.map(p => place[p.code])]);
    const wsP = XLSX.utils.aoa_to_sheet(m);
    wsP["!cols"] = [{ wch: 14 }, ...players.map(() => ({ wch: 7 }))];
    wsP["!freeze"] = { xSplit: 1, ySplit: 1 };
    XLSX.utils.book_append_sheet(wb, wsP, "Puntos");

    // 2) Hoja "Detalle por jugador" (pilotos elegidos y puntos por carrera)
    const det = [["Jugador", "Carrera", "Pilotos elegidos (pts c/u)", "Pts carrera"]];
    players.forEach(p => {
      scored.forEach(r => {
        const pk = picksOf(r.name, p.code);
        if (!pk.length) return;
        det.push([p.fullName, r.name,
          pk.map(d => `${d} (${driverPoints(S.results[r.name] && S.results[r.name][d])})`).join(", "),
          playerRacePts(r.name, p.code) || 0]);
      });
    });
    const wsD = XLSX.utils.aoa_to_sheet(det);
    wsD["!cols"] = [{ wch: 26 }, { wch: 13 }, { wch: 60 }, { wch: 10 }];
    XLSX.utils.book_append_sheet(wb, wsD, "Detalle por jugador");

    // 3) Hoja "Resultados oficiales" (por carrera, cada piloto)
    const off = [["Carrera", "Piloto", "Equipo", "Pos", "Pts carrera", "Sprint", "Q", "R", "DOTD", "Total"]];
    scored.forEach(r => {
      const res = S.results[r.name] || {};
      Object.keys(res).sort((a, b) => driverPoints(res[b]) - driverPoints(res[a])).forEach(d => {
        const x = res[d];
        off.push([r.name, fullLabel(d), teamOf(d) || "", x.position, racePts(x.position), sprintPts(x.sprintPos),
          x.qBonus ? 1 : 0, x.rBonus ? 1 : 0, x.otd ? 1 : 0, driverPoints(x)]);
      });
    });
    const wsO = XLSX.utils.aoa_to_sheet(off);
    wsO["!cols"] = [{ wch: 13 }, { wch: 20 }, { wch: 14 }, { wch: 6 }, { wch: 10 }, { wch: 7 }, { wch: 4 }, { wch: 4 }, { wch: 5 }, { wch: 7 }];
    XLSX.utils.book_append_sheet(wb, wsO, "Resultados oficiales");

    XLSX.writeFile(wb, `Fantasy F1 ${YEAR} - Resultados (${scored.length} carreras).xlsx`);
    toast("Excel descargado ✔", "ok");
  } catch (e) { console.error(e); toast("No se pudo generar el Excel (revisa tu conexión).", "err"); }
}

function isLockedForPlayers(race) {
  if (race.status === "cancelled" || race.status === "done") return true;
  const dl = raceDeadline(race);
  return dl ? (Date.now() >= dl.getTime()) : false;
}
function nextOpenRace() {
  return S.calendar.find(r => r.status === "upcoming" && !isLockedForPlayers(r));
}
function fmtCDMX(d) {
  if (!d) return "—";
  return d.toLocaleString("es-MX", { timeZone: "America/Mexico_City", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}
function fmtCountdown(ms) {
  if (ms <= 0) return "INSCRIPCIÓN CERRADA";
  const s = Math.floor(ms / 1000), d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60), ss = s % 60;
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${String(m).padStart(2, "0")}m ${String(ss).padStart(2, "0")}s`;
  return `${m}m ${String(ss).padStart(2, "0")}s`;
}
function countdownBanner() {
  const card = el("div", "cdbanner");
  const r = nextOpenRace();
  if (!r) {
    const up = S.calendar.find(x => x.status === "upcoming");
    card.innerHTML = up
      ? `<div class="cdlabel">PRÓXIMA CARRERA</div><div class="cdrace">R${up.round} · ${esc(up.name)}</div><div class="cdwhen err">⏱️ Inscripción cerrada — solo el administrador puede modificar.</div>`
      : `<div class="cdrace">🏁 Temporada finalizada</div>`;
    return card;
  }
  const dl = raceDeadline(r), t = raceTimes(r);
  card.innerHTML = `<div class="cdrow">
    <div><div class="cdlabel">PRÓXIMA CARRERA · CIERRE DE INSCRIPCIÓN</div>
      <div class="cdrace">R${r.round} · ${esc(r.name)} ${raceSprint(r) ? '<span class="badge sprint">SPRINT</span>' : ""}</div>
      <div class="cdwhen">Cierra antes de la ${raceSprint(r) ? "Clasificación Sprint" : "Clasificación"}: <b>${esc(fmtCDMX(dl))}</b> (CDMX)</div>
      ${t.race ? `<div class="cdwhen muted">Carrera: ${esc(fmtCDMX(new Date(t.race)))} (CDMX)</div>` : ""}</div>
    <div class="cdtimer"><span data-deadline="${dl ? dl.toISOString() : ""}">—</span></div></div>`;
  return card;
}
function updateCountdowns() {
  let needRender = false;
  document.querySelectorAll("[data-deadline]").forEach(elm => {
    const v = elm.getAttribute("data-deadline"); if (!v) return;
    const ms = new Date(v).getTime() - Date.now();
    elm.textContent = fmtCountdown(ms);
    elm.classList.toggle("err", ms <= 0);
    if (ms <= 0 && !elm.dataset.closed) { elm.dataset.closed = "1"; needRender = true; }
  });
  if (needRender) render();
}
const playerName = code => { const p = S.players.find(x => x.code === code); return p ? p.fullName : code; };
const shortName = code => { const p = S.players.find(x => x.code === code); return p ? p.shortName : code; };

// ---------- puntos ----------
function racePts(pos) { return (typeof pos === "number") ? (PS().race[pos] || 0) : 0; }
function sprintPts(spos) { return (typeof spos === "number") ? (PS().sprint[spos] || 0) : 0; }
function driverPoints(res) {
  if (!res) return 0;
  return racePts(res.position) + sprintPts(res.sprintPos) +
    (res.qBonus ? 1 : 0) + (res.rBonus ? 1 : 0) + (res.otd ? 1 : 0);
}
function picksOf(race, code) { return (S.picks[race] && S.picks[race][code]) || []; }
function playerRacePts(race, code) {
  return picksOf(race, code).reduce((s, d) => s + driverPoints(S.results[race] && S.results[race][d]), 0);
}
function playerTotal(code) {
  return S.calendar.reduce((s, r) => s + (r.status === "cancelled" ? 0 : playerRacePts(r.name, code)), 0);
}
function usageCount(code, driver, exceptRace) {
  let n = 0;
  for (const r of S.calendar) {
    if (r.status === "cancelled" || r.name === exceptRace) continue;
    if (picksOf(r.name, code).includes(driver)) n++;
  }
  return n;
}
function doneRaces() { return S.calendar.filter(r => r.status === "done"); }
function editableRaces() { return S.calendar.filter(r => r.status === "upcoming"); }
// carreras con puntos: cerradas o con algún resultado ya capturado
function scoredRaces() {
  return S.calendar.filter(r => r.status !== "cancelled" &&
    (r.status === "done" || (S.results[r.name] && Object.keys(S.results[r.name]).length)));
}

// ---------- standings ----------
function standings() {
  const rows = S.players.map(p => ({ code: p.code, name: p.fullName, total: playerTotal(p.code) }));
  rows.sort((a, b) => b.total - a.total);
  let place = 0, prev = null;
  rows.forEach((r, i) => { if (r.total !== prev) { place = i + 1; prev = r.total; } r.place = place; });
  return rows;
}
function prizes() {
  const paid = S.players.filter(p => (S.payments[p.code] || {}).paid).length;
  const entry = S.pagos.entry;
  const pot = paid > 0 ? paid * entry : S.pagos.pot;
  return { pot, p1: Math.round(pot * .6), p2: Math.round(pot * .3), p3: Math.round(pot * .1), paid };
}
const money = n => "$" + Number(n).toLocaleString("es-MX");

// ============================================================
//  RENDER
// ============================================================
function render() {
  S = Store.state();
  if (user && !S.players.some(p => p.code === user)) {   // jugador removido por un admin → cerrar sesión
    localStorage.removeItem("ff1_user"); user = null;
    viewAsPlayer = false; localStorage.removeItem("ff1_view_player");
  }
  admin = !!user && canBeAdmin(user) && !viewAsPlayer;   // admin automático por whitelist
  renderWho();
  const v = $("#view"); v.innerHTML = "";
  if (!user) { showLogin(); return; }
  $("#loginModal").hidden = true;   // garantiza ocultar el modal cuando ya hay usuario
  // pestaña "Usuarios": solo la ven los administradores
  const tu = $("#tabUsuarios");
  if (tu) tu.hidden = !admin;
  if (tab === "usuarios" && !admin) tab = "stats";
  $("#tabs").querySelectorAll("button").forEach(x => x.classList.toggle("active", x.dataset.tab === tab));
  const VIEWS = Object.assign({ tabla: viewTabla, equipo: viewEquipo, pilotos: viewPilotos, resultados: viewResultados, pagos: viewPagos, usuarios: viewUsuarios }, window.FF1_VIEWS || {});
  (VIEWS[tab] || VIEWS.tabla)(v);
}

function renderWho() {
  const w = $("#whoBox");
  if (!user) { w.innerHTML = ""; return; }
  const isAdminUser = canBeAdmin(user);
  w.innerHTML = `Eres <b>${esc(playerName(user))}</b>${admin ? ' <span class="badge done">ADMIN</span>' : ""}
    <a id="myPass">🔑 mi clave</a>
    <a id="changeUser">cambiar</a>${isAdminUser ? ` <a id="adminToggle">${viewAsPlayer ? "🔧 volver a admin" : "👁️ ver como jugador"}</a>` : ""}`;
  $("#myPass").onclick = () => changeOwnPassword();
  $("#changeUser").onclick = () => {
    localStorage.removeItem("ff1_user"); user = null;
    viewAsPlayer = false; localStorage.removeItem("ff1_view_player"); render();
  };
  const at = $("#adminToggle");
  if (at) at.onclick = () => {
    viewAsPlayer = !viewAsPlayer;
    localStorage.setItem("ff1_view_player", viewAsPlayer ? "1" : "0");
    toast(viewAsPlayer ? "Viendo como jugador" : "Modo admin", "ok"); render();
  };
}

// ---------- v2: quién ya envió su selección (con selector de carrera) ----------
function sentCard(v, fixedRace) {
  const races = S.calendar.filter(r => r.status !== "cancelled");
  if (!races.length) return;
  // por defecto: la carrera con inscripción ABIERTA (si la qualy ya cerró, salta a la siguiente)
  const open = nextOpenRace() || S.calendar.find(x => x.status === "upcoming");
  const defName = open ? open.name : races[races.length - 1].name;
  if (!ui.sentRace || !races.find(r => r.name === ui.sentRace)) ui.sentRace = defName;
  // en Mi equipo se fija a la carrera elegida ahí (evita un segundo selector en la misma pantalla)
  const race = fixedRace || races.find(r => r.name === ui.sentRace);
  const sent = S.players.filter(p => picksOf(race.name, p.code).length > 0);
  const locked = isLockedForPlayers(race);

  const card = el("div", "card");
  const head = el("div", "row");
  head.innerHTML = `<b>📨 Selecciones enviadas${fixedRace ? ` · R${race.round} ${esc(race.name)}` : ""}</b>
    <span class="muted small"> ${sent.length}/${S.players.length}${locked ? ' · <span class="err">inscripción cerrada</span>' : ' · <span class="ok">abierta</span>'}</span><div class="spacer"></div>`;
  if (!fixedRace) {
    const sel = el("select", "sel");
    races.forEach(r => sel.innerHTML += `<option value="${r.name}" ${r.name === race.name ? "selected" : ""}>R${r.round} · ${esc(r.name)}${r.name === defName ? " (actual)" : ""}</option>`);
    sel.onchange = () => { ui.sentRace = sel.value; render(); };
    head.appendChild(sel);
  }
  card.appendChild(head);

  const bar = el("div", "progressbar");
  bar.innerHTML = `<i style="width:${Math.round(sent.length / Math.max(1, S.players.length) * 100)}%"></i>`;
  card.appendChild(bar);
  const grid = el("div", "sentgrid");
  const req = reqOf(race);
  S.players.forEach(p => {
    const n = picksOf(race.name, p.code).length;
    const parcial = n > 0 && n < req;      // enviada pero incompleta: se marca distinto
    const cls = "sentchip" + (n ? (parcial ? " partial" : " yes") : "") + (p.code === user ? " me" : "");
    grid.appendChild(el("span", cls, `${n ? (parcial ? n + "/" + req + " " : "✓ ") : ""}${esc(p.shortName)}`));
  });
  card.appendChild(grid);
  card.appendChild(el("div", "small muted", locked
    ? "Los pilotos elegidos de las carreras cerradas se consultan en la pestaña Resultados."
    : "Solo se muestra quién ya envió — los pilotos elegidos no se revelan hasta el cierre."));
  v.appendChild(card);
}

// ---------- v2: gráfica de evolución de puntos ----------
function evolutionChart(v) {
  const races = scoredRaces();
  if (races.length < 2) return;
  const rows = standings();
  const top = rows.slice(0, 5).map(r => r.code);
  const userInTop = top.includes(user);
  if (user && !userInTop) top.push(user);
  const series = top.map(code => {
    let acc = 0;
    return { code, name: shortName(code), pts: races.map(r => (acc += playerRacePts(r.name, code))) };
  });
  const COLORS = ["#ffd24a", "#c9d2dc", "#d9a06b", "#64c4ff", "#ff87bc", "#27f4d2"];
  const colorOf = (s, i) => s.code === user ? "#e10600" : COLORS[i % COLORS.length];
  const W = 640, H = 300, PL = 42, PB = 26, PT = 12, PR = 16;
  const maxY = Math.max(1, ...series.map(s => s.pts[s.pts.length - 1])) * 1.06;
  const x = i => PL + i * (W - PL - PR) / Math.max(1, races.length - 1);
  const y = val => H - PB - (val / maxY) * (H - PB - PT);
  let g = "";
  for (let i = 0; i <= 4; i++) {
    const val = Math.round(maxY / 4 * i);
    g += `<line x1="${PL}" y1="${y(val)}" x2="${W - PR}" y2="${y(val)}" stroke="#2a2e3a" stroke-width="1"/>`
      + `<text x="${PL - 6}" y="${y(val) + 4}" fill="#9aa1b0" font-size="10" text-anchor="end">${val}</text>`;
  }
  races.forEach((r, i) => { g += `<text x="${x(i)}" y="${H - 8}" fill="#9aa1b0" font-size="10" text-anchor="middle">R${r.round}</text>`; });
  series.forEach((s, si) => {
    const col = colorOf(s, si);
    const pts = s.pts.map((val, i) => `${x(i)},${y(val)}`).join(" ");
    g += `<polyline points="${pts}" fill="none" stroke="${col}" stroke-width="${s.code === user ? 3 : 2}" stroke-linejoin="round" stroke-linecap="round"/>`
      + `<circle cx="${x(s.pts.length - 1)}" cy="${y(s.pts[s.pts.length - 1])}" r="3.5" fill="${col}"/>`;
  });
  const card = el("div", "card");
  card.appendChild(el("h2", "section", "📈 Evolución de puntos"));
  const wrap = el("div", "chartwrap");
  wrap.innerHTML = `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" role="img">${g}</svg>`;
  card.appendChild(wrap);
  const leg = el("div", "chartlegend");
  series.forEach((s, si) => {
    leg.innerHTML += `<span class="${s.code === user ? "me-l" : ""}"><i style="background:${colorOf(s, si)}"></i>${esc(s.name)}${s.code === user ? " (tú)" : ""}</span>`;
  });
  card.appendChild(leg);
  card.appendChild(el("div", "small muted", `Puntos acumulados del top 5${user && !userInTop ? " y tú" : ""}, carrera por carrera.`));
  v.appendChild(card);
}

// ---------- TABLA ----------
function viewTabla(v) {
  const rows = standings(), pz = prizes();
  v.appendChild(countdownBanner());
  sentCard(v);
  v.appendChild(el("h2", "section", `🏆 Tabla general · ${scoredRaces().length} carreras corridas`));

  if (!scoredRaces().length) {
    v.appendChild(el("div", "notice", `La temporada ${S.year} todavía no arranca: todos empiezan en 0. La tabla se llena con la primera carrera.`));
  }
  // podio (solo cuando ya hay puntos)
  const pod = el("div", "podium");
  const order = scoredRaces().length ? [rows[1], rows[0], rows[2]] : [];
  const cls = ["p2", "p1", "p3"], pr = [pz.p2, pz.p1, pz.p3], lbl = ["2°", "1°", "3°"];
  order.forEach((r, i) => {
    if (!r) return;
    const c = el("div", "pod " + cls[i]);
    c.innerHTML = `<div class="pos">${lbl[i]} lugar</div><div class="nm">${esc(r.name)}</div>
      <div class="pts">${r.total}</div><div class="prize">${money(pr[i])}</div>`;
    pod.appendChild(c);
  });
  v.appendChild(pod);

  // tabla detallada por carrera
  const done = scoredRaces();
  const card = el("div", "card");
  const wrap = el("div", "matrix");
  let h = '<table class="standings"><thead><tr><th>#</th><th>Jugador</th>';
  done.forEach(r => h += `<th class="num race-col" title="${esc(r.name)}">R${r.round}${raceSprint(r) ? "ⓢ" : ""}</th>`);
  h += '<th class="num">TOTAL</th><th class="num gap" title="Diferencia con el líder">DIF</th></tr></thead><tbody>';
  const lead = rows.length ? rows[0].total : 0;
  rows.forEach(r => {
    const me = r.code === user ? " me" : "";
    h += `<tr class="${(me + (r.place === 1 && lead > 0 ? " lead" : "")).trim()}"><td><span class="rank ${r.place <= 3 ? "r" + r.place : ""}">${r.place}</span></td><td>${esc(r.name)}</td>`;
    done.forEach(rc => h += `<td class="num race-col">${playerRacePts(rc.name, r.code) || ""}</td>`);
    h += `<td class="num tot"><b>${r.total}</b></td><td class="num gap">${lead > 0 ? (r.total === lead ? "líder" : "−" + (lead - r.total)) : "—"}</td></tr>`;
  });
  h += "</tbody></table>";
  wrap.innerHTML = h; card.appendChild(wrap);   // wrap = .matrix: scroll en escritorio, ajustado en móvil
  card.appendChild(el("div", "legend", '<span>ⓢ = carrera sprint</span><span>DIF = puntos detrás del líder</span><span>Premios: 60% / 30% / 10% del bote</span>'));
  v.appendChild(card);
  evolutionChart(v);
}

// ---------- MI EQUIPO ----------
function viewEquipo(v) {
  const targetPlayer = (admin && ui.equipoPlayer) ? ui.equipoPlayer : user;
  ui.equipoPlayer = targetPlayer;

  v.appendChild(countdownBanner());
  v.appendChild(el("h2", "section", "🏎️ Mi equipo"));

  // selectores
  const bar = el("div", "card");
  const rowEl = el("div", "row");
  if (admin) {
    const ps = el("select", "sel");
    S.players.forEach(p => ps.innerHTML += `<option value="${p.code}" ${p.code === targetPlayer ? "selected" : ""}>${esc(p.fullName)}</option>`);
    ps.onchange = () => { ui.equipoPlayer = ps.value; render(); };
    rowEl.appendChild(wrapLabel("Jugador (admin)", ps));
  }
  // race selector: editable + (admin) all
  const races = admin ? S.calendar.filter(r => r.status !== "cancelled") : editableRaces();
  if (!ui.equipoRace || !races.find(r => r.name === ui.equipoRace)) ui.equipoRace = races[0] && races[0].name;
  const rs = el("select", "sel");
  races.forEach(r => rs.innerHTML += `<option value="${r.name}" ${r.name === ui.equipoRace ? "selected" : ""}>R${r.round} · ${esc(r.name)}${raceSprint(r) ? " (sprint)" : ""} · ${isLockedForPlayers(r) ? "cerrada" : "abierta"}</option>`);
  rs.onchange = () => { ui.equipoRace = rs.value; render(); };
  rowEl.appendChild(wrapLabel("Carrera", rs));
  bar.appendChild(rowEl);
  v.appendChild(bar);

  const race = S.calendar.find(r => r.name === ui.equipoRace);
  if (!race) { v.appendChild(el("div", "notice", "No hay carreras abiertas para elegir pilotos.")); return showHistory(v, targetPlayer); }

  const locked = isLockedForPlayers(race);
  const canEdit = admin || !locked;
  const req = reqOf(race);
  const dl = raceDeadline(race);
  let pending = picksOf(race.name, targetPlayer).slice();

  const info = el("div", "card");
  const estado = race.status === "done" ? "CERRADA (corrida)" : locked ? "INSCRIPCIÓN CERRADA" : "ABIERTA";
  info.innerHTML = `<div class="row"><div><b>R${race.round} · ${esc(race.name)}</b>
     <span class="badge ${raceSprint(race) ? "sprint" : "upcoming"}">${raceSprint(race) ? "SPRINT" : "normal"}</span>
     <span class="badge ${locked ? "locked" : "done"}">${estado}</span></div>
     <div class="spacer"></div><div class="muted">Elegir <b>${req}</b> pilotos · sin compañeros · máx 4 carreras por piloto</div></div>
     ${dl ? `<div class="small" style="margin-top:8px">Cierre de inscripción: <b>${esc(fmtCDMX(dl))}</b> (CDMX)
        ${!locked ? `· cierra en <b data-deadline="${dl.toISOString()}">—</b>` : `· <span class="err">cerrada</span>`}</div>` : ""}
     ${locked && admin ? `<div class="small warn" style="margin-top:6px">Inscripción cerrada para jugadores — editas como ADMIN.</div>` : ""}`;
  // Pilotos que todavia puede armar: 1 por equipo y con cupo (<4 usos). Si son menos
  // que los que pide la carrera, el reglamento le impide completar: se avisa de frente
  // en vez de dejar que lo descubra clicando.
  const equiposLibres = S.teams.filter(t => t.drivers.some(d => usageCount(targetPlayer, d, race.name) < 4)).length;
  if (canEdit && equiposLibres < req) {
    info.appendChild(el("div", "small warn", `Con tus cupos disponibles solo puedes armar <b>${equiposLibres}</b> de los ${req} pilotos `
      + "(no puedes repetir equipo y ya agotaste las 4 carreras de varios pilotos). Guarda con los que puedas: es válido."));
  }
  v.appendChild(info);
  sentCard(v, race);      // quién ya envió, para esta misma carrera (sin saltar de pestaña)

  const grid = el("div", "teamgrid");
  function redraw() {
    grid.innerHTML = "";
    const pendingTeams = new Set(pending.map(teamOf));
    S.teams.forEach(t => {
      const tc = el("div", "teamcard");
      tc.style.setProperty("--tc", teamColor(t.name));
      tc.appendChild(el("div", "tname", esc(t.name)));
      t.drivers.forEach(d => {
        const used = usageCount(targetPlayer, d, race.name);
        const isPicked = pending.includes(d);
        const teammatePicked = !isPicked && t.drivers.some(o => o !== d && pending.includes(o));
        const maxed = !isPicked && used >= 4;
        const full = !isPicked && pending.length >= req;
        const disabled = !canEdit || teammatePicked || maxed || (full && !isPicked);
        const row = el("div", "drv" + (isPicked ? " picked" : "") + (disabled ? " disabled" : ""));
        const pips = [0, 1, 2, 3].map(i => `<span class="pip ${i < used ? (used >= 4 ? "full" : "used") : ""}"></span>`).join("");
        row.innerHTML = `<div><div class="dn">${esc(dispName(d))}${seatOf(d) ? ` <span class="small muted">${esc(exLabel(d).trim())}</span>` : ""}</div><div class="small muted">${used}/4 usadas${teammatePicked ? " · compañero elegido" : maxed ? " · sin cupo" : ""}</div></div><div class="pips">${pips}</div>`;
        if (!disabled) row.onclick = () => {
          if (isPicked) pending = pending.filter(x => x !== d);
          else if (pending.length < req) pending.push(d);
          redraw(); updateBar();
        };
        tc.appendChild(row);
      });
      grid.appendChild(tc);
    });
  }
  const actions = el("div", "card actionsbar");
  function updateBar() {
    const guardados = picksOf(race.name, targetPlayer);
    const completa = pending.length === req;
    // Se puede guardar INCOMPLETO (1..máx): hay casos en que el reglamento no deja
    // completar — sin repetir equipo y con pilotos que ya agotaron sus 4 carreras.
    // Guardar 0 NO borra por accidente: para eso está el botón explícito de borrar.
    const ok = pending.length > 0 && pending.length <= req;
    actions.innerHTML = `<div class="row"><div>Seleccionados: <b class="${completa ? "ok" : ""}">${pending.length}/${req}</b>
      ${pending.length ? `<span class="muted small"> · ${pending.map(d => esc(dispLast(d))).join(", ")}</span>` : ""}</div><div class="spacer"></div></div>`;
    if (canEdit) {
      const label = completa ? "✓ Guardar selección"
        : pending.length ? `Guardar ${pending.length} de ${req}` : "Guardar selección";
      const save = el("button", "btn primary", label);
      save.disabled = !ok;
      save.onclick = async () => {
        const avisos = [];
        if (pending.length < guardados.length)
          avisos.push(`${playerName(targetPlayer)} tiene ${guardados.length} pilotos guardados en ${race.name} y vas a dejar solo ${pending.length}.`);
        else if (!completa)
          avisos.push(`Vas a guardar ${pending.length} de ${req} pilotos.`);
        if (!completa) avisos.push("Los lugares que falten no suman puntos en esta carrera.");
        if (avisos.length && !(await confirmModal(avisos.join(" ") + " ¿Continuar?"))) return;
        save.disabled = true;
        await Store.setPicks(race.name, targetPlayer, pending);
        toast(completa ? "Selección guardada ✔" : `Guardado con ${pending.length} de ${req} pilotos`, "ok");
      };
      actions.querySelector(".row").appendChild(save);
      if (admin && guardados.length) {          // borrar es una acción aparte y confirmada
        const del = el("button", "btn", "🗑️ Borrar");
        del.onclick = async () => {
          if (!(await confirmModal(`Se borrará la selección de ${playerName(targetPlayer)} en ${race.name} (${guardados.map(lastName).join(", ")}). No se puede deshacer.`))) return;
          await Store.setPicks(race.name, targetPlayer, []);
          toast("Selección borrada", "ok");
        };
        actions.querySelector(".row").appendChild(del);
      }
      if (!completa) {
        const falta = req - pending.length;
        actions.appendChild(el("div", "small warn",
          (falta === 1 ? "Falta 1 piloto" : `Faltan ${falta} pilotos`) + " para la selección completa. "
          + "Puedes guardar así si las reglas no te dejan completar; los lugares vacíos no suman puntos."));
      }
    } else {
      actions.appendChild(el("div", "small muted", "⏱️ Inscripción cerrada — ya no puedes modificar tus pilotos. Solo el administrador puede hacer cambios."));
    }
  }
  updateBar(); v.appendChild(actions);   // barra ARRIBA del cuadro de pilotos (y pegajosa al hacer scroll)
  redraw(); v.appendChild(grid);
  showHistory(v, targetPlayer);
}

function showHistory(v, code) {
  const card = el("div", "card");
  card.appendChild(el("h2", "section", "Historial de " + esc(playerName(code))));
  let h = '<table class="hist"><thead><tr><th>Carrera</th><th>Pilotos</th><th class="num">Pts</th></tr></thead><tbody>';
  S.calendar.filter(r => r.status !== "cancelled").forEach(r => {
    const pk = picksOf(r.name, code);
    if (!pk.length && r.status !== "done") return;
    const det = pk.map(d => `${esc(d)} <span class="muted">(${driverPoints(S.results[r.name] && S.results[r.name][d])})</span>`).join(", ");
    h += `<tr><td>R${r.round} ${esc(r.name)}</td><td>${det || '<span class="muted">—</span>'}</td><td class="num">${playerRacePts(r.name, code) || 0}</td></tr>`;
  });
  h += `</tbody><tfoot><tr><th>TOTAL</th><th></th><th class="num">${playerTotal(code)}</th></tr></tfoot></table>`;
  card.innerHTML += h; v.appendChild(card);
}

// ---------- PILOTOS ----------
function viewPilotos(v) {
  v.appendChild(el("h2", "section", "📊 Disponibilidad de pilotos"));
  // mis disponibilidades
  const mine = el("div", "card");
  mine.appendChild(el("div", "muted small", "Tus usos por piloto (máx 4 por temporada)"));
  const grid = el("div", "teamgrid");
  S.teams.forEach(t => {
    const tc = el("div", "teamcard"); tc.style.setProperty("--tc", teamColor(t.name));
    tc.appendChild(el("div", "tname", esc(t.name)));
    t.drivers.forEach(d => {
      const used = usageCount(user, d);
      const pips = [0, 1, 2, 3].map(i => `<span class="pip ${i < used ? (used >= 4 ? "full" : "used") : ""}"></span>`).join("");
      tc.appendChild(el("div", "drv", `<div><div class="dn">${esc(dispName(d))}${seatOf(d) ? ` <span class="small muted">${esc(exLabel(d).trim())}</span>` : ""}</div><div class="small ${used >= 4 ? "warn" : "muted"}">${4 - used} disponibles</div></div><div class="pips">${pips}</div>`));
    });
    grid.appendChild(tc);
  });
  mine.appendChild(grid); v.appendChild(mine);

  // matriz completa
  const card = el("div", "card");
  const head = el("div", "row");
  head.innerHTML = `<b>Matriz completa (todos los jugadores)</b><div class="spacer"></div>`;
  const tg = el("button", "btn", ui.pilotosAll ? "Ocultar" : "Mostrar");
  tg.onclick = () => { ui.pilotosAll = !ui.pilotosAll; render(); };
  head.appendChild(tg); card.appendChild(head);
  if (ui.pilotosAll) {
    const allDrivers = S.teams.flatMap(t => t.drivers);
    const wrap = el("div", "matrix");
    let h = '<table><thead><tr><th>Jugador</th>';
    allDrivers.forEach(d => h += `<th class="c" title="${esc(fullLabel(d))}">${esc(dispLast(d).slice(0, 3))}</th>`);
    h += "</tr></thead><tbody>";
    S.players.forEach(p => {
      h += `<tr class="${p.code === user ? "me" : ""}"><td>${esc(p.shortName)}</td>`;
      allDrivers.forEach(d => { const u = usageCount(p.code, d); h += `<td class="c c${u}">${u || ""}</td>`; });
      h += "</tr>";
    });
    h += "</tbody></table>"; wrap.innerHTML = h; card.appendChild(wrap);
  }
  v.appendChild(card);
}

// ---------- RESULTADOS (admin) ----------
function viewResultados(v) {
  v.appendChild(el("h2", "section", "🧮 Resultados de carrera"));
  if (!admin) {
    v.appendChild(el("div", "notice", "La captura es solo del organizador. Aquí puedes consultar los resultados (solo lectura)."));
    resultsReadOnly(v);
    consultaSection(v);
    return;
  }

  const races = S.calendar.filter(r => r.status !== "cancelled");
  if (!ui.resRace || !races.find(r => r.name === ui.resRace)) ui.resRace = (editableRaces()[0] || races[0]).name;
  const bar = el("div", "card"); const row = el("div", "row");
  const rs = el("select", "sel");
  races.forEach(r => rs.innerHTML += `<option value="${r.name}" ${r.name === ui.resRace ? "selected" : ""}>R${r.round} · ${esc(r.name)} · ${r.status}</option>`);
  rs.onchange = () => { ui.resRace = rs.value; render(); };
  row.appendChild(wrapLabel("Carrera", rs));
  const race = S.calendar.find(r => r.name === ui.resRace);

  // formato (desde horarios oficiales, solo lectura) + pilotos a elegir
  const fmt = el("div", "pill", raceSprint(race) ? "🅂 SPRINT" : "Normal");
  row.appendChild(wrapLabel("Formato", fmt));
  const dr = el("select", "sel");[3, 4].forEach(n => dr.innerHTML += `<option ${race.driversRequired === n ? "selected" : ""}>${n}</option>`);
  dr.onchange = () => Store.setRaceMeta(race.name, { driversRequired: +dr.value }).then(() => toast("Actualizado", "ok"));
  row.appendChild(wrapLabel("Pilotos a elegir", dr));
  bar.appendChild(row);

  // horario / cierre de inscripción
  const dl = raceDeadline(race), t = raceTimes(race);
  const sched = el("div", "small muted");
  sched.style.marginTop = "10px";
  sched.innerHTML = `🕒 Cierre de inscripción: <b>${esc(fmtCDMX(dl))}</b> (CDMX) · ${isLockedForPlayers(race) ? '<span class="err">cerrada para jugadores</span>' : '<span class="ok">abierta</span>'}${t.race ? ` · Carrera: ${esc(fmtCDMX(new Date(t.race)))}` : ""}${race.deadline ? ' · <span class="warn">cierre personalizado</span>' : ""}`;
  bar.appendChild(sched);

  // editar cierre de inscripción (admin)
  const dlEdit = el("div", "row"); dlEdit.style.marginTop = "8px";
  const dlInput = el("input"); dlInput.type = "datetime-local"; dlInput.className = "input"; dlInput.style.maxWidth = "220px";
  if (dl) dlInput.value = toCDMXInputValue(dl);
  const saveDl = el("button", "btn", "Guardar cierre");
  saveDl.onclick = () => {
    if (!dlInput.value) { toast("Pon fecha y hora", "err"); return; }
    Store.setRaceMeta(race.name, { deadline: cdmxInputToUTCISO(dlInput.value) }).then(() => { toast("Cierre actualizado", "ok"); render(); });
  };
  const resetDl = el("button", "btn", "Restaurar oficial");
  resetDl.onclick = () => Store.setRaceMeta(race.name, { deadline: null }).then(() => { toast("Cierre oficial restaurado", "ok"); render(); });
  dlEdit.appendChild(wrapLabel("Editar cierre (hora CDMX)", dlInput));
  dlEdit.appendChild(saveDl); dlEdit.appendChild(resetDl);
  bar.appendChild(dlEdit);

  const lockRow = el("div", "row"); lockRow.style.marginTop = "10px";
  const lockBtn = el("button", "btn " + (race.status === "done" ? "" : "primary"), race.status === "done" ? "🔓 Reabrir carrera" : "🔒 Cerrar carrera (oficial)");
  lockBtn.onclick = () => Store.setRaceMeta(race.name, { status: race.status === "done" ? "upcoming" : "done" }).then(render);
  lockRow.appendChild(lockBtn);
  lockRow.appendChild(el("div", "small muted", "Cerrar = resultados oficiales; congela la tabla. (Los jugadores ya están bloqueados desde la clasificación)."));
  bar.appendChild(lockRow);

  // exportar a Excel (admin)
  const expRow = el("div", "row"); expRow.style.marginTop = "10px";
  const expBtn = el("button", "btn", "📊 Exportar tablas a Excel");
  expBtn.onclick = () => exportResultsExcel();
  expRow.appendChild(expBtn);
  expRow.appendChild(el("div", "small muted", "Descarga un Excel con la tabla de Puntos, el detalle por jugador y los resultados oficiales por carrera (estilo del archivo original)."));
  bar.appendChild(expRow);
  v.appendChild(bar);
  seatAdminCard(v);

  // which drivers to show: picked by anyone (+ optional all)
  const picked = new Set();
  Object.values(S.picks[race.name] || {}).forEach(arr => arr.forEach(d => picked.add(d)));
  const allDrivers = S.teams.flatMap(t => t.drivers);
  const show = ui.resAll ? allDrivers : allDrivers.filter(d => picked.has(d));

  const card = el("div", "card");
  const hd = el("div", "row");
  hd.innerHTML = `<b>Captura por piloto</b> <span class="muted small">(${picked.size} pilotos elegidos por jugadores)</span><div class="spacer"></div>`;
  const loadBtn = el("button", "btn primary", "⬇️ Cargar resultados oficiales");
  loadBtn.onclick = () => loadOfficialResults(race);
  const tgl = el("button", "btn", ui.resAll ? "Solo elegidos" : "Mostrar los 22");
  tgl.onclick = () => { ui.resAll = !ui.resAll; render(); };
  hd.appendChild(loadBtn); hd.appendChild(tgl); card.appendChild(hd);
  card.appendChild(el("div", "small muted", "“Cargar resultados oficiales” trae posiciones, sprint y bonos de coequipero desde la F1 (re-ejecutable si hay cambios). El <b>Driver of the Day</b> y cualquier ajuste se ponen a mano abajo."));

  if (!show.length) { card.appendChild(el("div", "notice", "Aún nadie eligió pilotos para esta carrera.")); v.appendChild(card); consultaSection(v); return; }

  const sprint = raceSprint(race);
  const wrap = el("div", "matrix");
  const tbl = el("table", "capture");
  tbl.innerHTML = `<thead><tr><th>Piloto</th><th>Pos</th>${sprint ? "<th>Sprint</th>" : ""}<th>Q✓</th><th>R✓</th><th>DOTD</th><th class="num">Pts</th></tr></thead>`;
  const tb = el("tbody");
  show.forEach(d => {
    const res = (S.results[race.name] && S.results[race.name][d]) || {};
    const tr = el("tr");
    const posI = `<input class="input" style="width:64px" value="${res.position != null ? res.position : ""}" placeholder="1-20/DNF">`;
    const spI = sprint ? `<input class="input" style="width:54px" value="${res.sprintPos || ""}" placeholder="-">` : "";
    const q = `<input type="checkbox" ${res.qBonus ? "checked" : ""}>`;
    const r = `<input type="checkbox" ${res.rBonus ? "checked" : ""}>`;
    const dotd = `<input type="radio" name="dotd_${race.name}" ${res.otd ? "checked" : ""}>`;
    tr.innerHTML = `<td><span class="tdot" style="background:${teamColor(teamOf(d))}"></span><b>${esc(dispLast(d))}</b> <span class="small tm" style="color:${teamColor(teamOf(d))}">${esc(teamOf(d) || "")}</span></td>
      <td>${posI}</td>${sprint ? `<td>${spI}</td>` : ""}<td>${q}</td><td>${r}</td><td>${dotd}</td><td class="num pts-${cssId(d)}">${driverPoints(res)}</td>`;
    const [posInp, spInp] = tr.querySelectorAll("input.input");
    const [qC, rC] = tr.querySelectorAll('input[type=checkbox]');
    const dotdR = tr.querySelector('input[type=radio]');
    const collect = () => {
      let pos = posInp.value.trim();
      if (pos === "") pos = null; else if (/^\d+$/.test(pos)) pos = parseInt(pos); else pos = pos.toUpperCase();
      const data = { position: pos, sprintPos: sprint && spInp ? (parseInt(spInp.value) || 0) : 0, qBonus: qC.checked ? 1 : 0, rBonus: rC.checked ? 1 : 0 };
      return data;
    };
    const saveDriver = async (extra) => {
      const data = Object.assign(collect(), extra || {});
      await Store.setResult(race.name, d, data);
      toast("Guardado " + dispLast(d), "ok");
    };
    posInp.onchange = () => saveDriver();
    if (spInp) spInp.onchange = () => saveDriver();
    qC.onchange = () => saveDriver();
    rC.onchange = () => saveDriver();
    dotdR.onchange = async () => {
      // clear otd on others, set on this
      for (const od of show) if (od !== d) await Store.setResult(race.name, od, { otd: 0 });
      await saveDriver({ otd: 1 });
      render();
    };
    tb.appendChild(tr);
  });
  tbl.appendChild(tb); wrap.appendChild(tbl); card.appendChild(wrap);
  card.appendChild(el("div", "legend", '<span>Pos = posición final (número, o DNF/DNS/DSQ)</span><span>Q✓ = salió por delante de su compañero (parrilla)</span><span>R✓ = le ganó en carrera</span><span>DOTD = Driver of the Day</span>'));
  v.appendChild(card);
  consultaSection(v);
}
function cssId(s) { return String(s).replace(/[^a-z0-9]/gi, ""); }

// ---------- consulta de resultados de cualquier jugador (solo lectura) ----------
function consultaSection(v) {
  const card = el("div", "card");
  card.appendChild(el("h2", "section", "📋 Consultar resultados de jugadores"));
  const code = (ui.consultaPlayer && S.players.find(p => p.code === ui.consultaPlayer)) ? ui.consultaPlayer : user;
  const sel = el("select", "sel");
  S.players.forEach(p => sel.innerHTML += `<option value="${p.code}" ${p.code === code ? "selected" : ""}>${esc(p.fullName)}</option>`);
  sel.onchange = () => { ui.consultaPlayer = sel.value; render(); };
  const bar = el("div", "row");
  bar.appendChild(wrapLabel("Ver jugador", sel));
  bar.appendChild(el("div", "small muted", "Solo lectura · desglose por piloto"));
  card.appendChild(bar);

  const scored = scoredRaces();

  // v2: estadísticas del jugador
  const played = scored.filter(r => picksOf(r.name, code).length);
  if (played.length) {
    const per = played.map(r => ({ race: r, p: playerRacePts(r.name, code) || 0 }));
    const best = per.reduce((a, b) => (b.p > a.p ? b : a));
    const totalP = per.reduce((s, x) => s + x.p, 0);
    const cnt = {};
    played.forEach(r => picksOf(r.name, code).forEach(d => cnt[d] = (cnt[d] || 0) + 1));
    const fav = Object.entries(cnt).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([d, c]) => `${esc(dispLast(d))} ×${c}`).join(", ");
    const place = standings().find(r => r.code === code);
    const stat = el("div", "statrow");
    stat.innerHTML = `
      <div class="statpill"><div class="k">Lugar</div><div class="v">${place ? place.place + "°" : "—"}</div></div>
      <div class="statpill"><div class="k">Total</div><div class="v">${totalP}</div></div>
      <div class="statpill"><div class="k">Promedio</div><div class="v">${(totalP / played.length).toFixed(1)}<span class="small muted"> pts</span></div></div>
      <div class="statpill"><div class="k">Mejor carrera</div><div class="v">${best.p}<span class="small muted"> · ${esc(best.race.name)}</span></div></div>
      <div class="statpill"><div class="k">Más usados</div><div class="v" style="font-size:13px">${fav || "—"}</div></div>`;
    card.appendChild(stat);
  }

  const chk = x => x ? "✓" : "";
  let h = '<table class="capture breakdown"><thead><tr><th>Piloto</th><th>Pos</th><th>Spr</th><th>Q</th><th>R</th><th>DOTD</th><th class="num">Pts</th></tr></thead><tbody>';
  let grand = 0, any = false;
  scored.forEach(r => {
    const pk = picksOf(r.name, code);
    if (!pk.length) return;
    any = true;
    const rp = playerRacePts(r.name, code) || 0; grand += rp;
    h += `<tr class="grp"><td colspan="6">R${r.round} · ${esc(r.name)}${raceSprint(r) ? " (sprint)" : ""}</td><td class="num">${rp}</td></tr>`;
    pk.forEach(d => {
      const x = (S.results[r.name] && S.results[r.name][d]) || {};
      h += `<tr><td><span class="tdot" style="background:${teamColor(teamOf(d))}"></span>${esc(dispLast(d))} <span class="small tm" style="color:${teamColor(teamOf(d))}">${esc(teamOf(d) || "")}</span></td>`
        + `<td>${x.position != null ? esc(String(x.position)) : ""}</td>`
        + `<td>${sprintPts(x.sprintPos) || ""}</td>`
        + `<td class="ok">${chk(x.qBonus)}</td><td class="ok">${chk(x.rBonus)}</td><td style="color:var(--gold)">${chk(x.otd)}</td>`
        + `<td class="num"><b>${driverPoints(x)}</b></td></tr>`;
    });
  });
  h += `</tbody><tfoot><tr><th colspan="6">TOTAL</th><th class="num">${grand}</th></tr></tfoot></table>`;
  if (!any) h = '<div class="notice">Este jugador aún no tiene resultados en carreras corridas.</div>';
  const wrap = el("div", "matrix"); wrap.innerHTML = h; card.appendChild(wrap);
  v.appendChild(card);
}

// ---------- desglose por piloto de una carrera (solo lectura, para jugadores) ----------
function resultsReadOnly(v) {
  const scored = scoredRaces();
  if (!scored.length) { v.appendChild(el("div", "notice", "Aún no hay resultados de ninguna carrera.")); return; }
  const card = el("div", "card");
  card.appendChild(el("h2", "section", "🏁 Puntos por piloto (por carrera)"));
  if (!ui.resViewRace || !scored.find(r => r.name === ui.resViewRace)) ui.resViewRace = scored[scored.length - 1].name;
  const sel = el("select", "sel");
  scored.forEach(r => sel.innerHTML += `<option value="${r.name}" ${r.name === ui.resViewRace ? "selected" : ""}>R${r.round} · ${esc(r.name)}${raceSprint(r) ? " (sprint)" : ""}</option>`);
  sel.onchange = () => { ui.resViewRace = sel.value; render(); };
  const bar = el("div", "row"); bar.appendChild(wrapLabel("Carrera", sel));
  bar.appendChild(el("div", "small muted", "Solo lectura"));
  card.appendChild(bar);

  const race = scored.find(r => r.name === ui.resViewRace);
  const sprint = raceSprint(race);
  const res = S.results[race.name] || {};
  const drivers = Object.keys(res).sort((a, b) => driverPoints(res[b]) - driverPoints(res[a]));
  const chk = x => x ? "✓" : "";
  let h = `<table class="capture"><thead><tr><th>Piloto</th><th>Pos</th>${sprint ? "<th>Spr</th>" : ""}<th>Q</th><th>R</th><th>DOTD</th><th class="num">Pts</th></tr></thead><tbody>`;
  drivers.forEach(d => {
    const x = res[d];
    h += `<tr><td><span class="tdot" style="background:${teamColor(teamOf(d))}"></span><b>${esc(dispLast(d))}</b> <span class="small tm" style="color:${teamColor(teamOf(d))}">${esc(teamOf(d) || "")}</span></td>`
      + `<td>${x.position != null ? esc(String(x.position)) : ""}</td>`
      + (sprint ? `<td>${x.sprintPos || ""}</td>` : "")
      + `<td class="ok">${chk(x.qBonus)}</td><td class="ok">${chk(x.rBonus)}</td><td style="color:var(--gold)">${chk(x.otd)}</td>`
      + `<td class="num"><b>${driverPoints(x)}</b></td></tr>`;
  });
  h += "</tbody></table>";
  const wrap = el("div", "matrix"); wrap.innerHTML = h; card.appendChild(wrap);
  card.appendChild(el("div", "legend", '<span>Pos = posición final</span><span>Q = salió por delante de su compañero (parrilla)</span><span>R = le ganó en carrera</span><span>DOTD = Driver of the Day</span>'));
  v.appendChild(card);
}

// ---------- pilotos sustituidos (admin) ----------
// Reglamento: los puntos van por el AUTO. Esto solo cambia la ETIQUETA visible
// del asiento; las selecciones y los puntos ya guardados quedan intactos.
function seatAdminCard(v) {
  const card = el("div", "card");
  card.appendChild(el("div", "row", "<b>\u{1F501} Pilotos sustituidos</b>"));
  card.appendChild(el("div", "small muted",
    "Reglamento: los puntos van por el <b>auto</b>, no por el piloto. Si a un titular lo bajan, pon aqu\u00ed qui\u00e9n lo maneja ahora: "
    + "cambia el nombre que ve la gente y lo que llegue de la API se acredita a ese auto. "
    + "<b>Las selecciones y los puntos ya guardados no se tocan</b>, as\u00ed que quien us\u00f3 al titular antes conserva sus puntos."));

  const row = el("div", "row"); row.style.marginTop = "8px";
  const sel = el("select", "sel");
  S.teams.forEach(t => {
    let o = `<optgroup label="${esc(t.name)}">`;
    t.drivers.forEach(d => { o += `<option value="${esc(d)}">${esc(d)}${seatOf(d) ? " \u2192 " + esc(seatOf(d).current) : ""}</option>`; });
    sel.innerHTML += o + "</optgroup>";
  });
  const inp = el("input", "input"); inp.placeholder = "Nombre del sustituto"; inp.style.maxWidth = "200px";
  const sync = () => { const s2 = seatOf(sel.value); inp.value = s2 ? s2.current : ""; };
  sel.onchange = sync; sync();

  const save = el("button", "btn primary", "Guardar");
  save.onclick = async () => {
    const d = sel.value, nom = inp.value.trim();
    if (!nom) { toast("Escribe qui\u00e9n maneja el auto", "err"); return; }
    if (nom === d) { toast("Es el mismo nombre; usa \u201cQuitar\u201d para restaurarlo.", "err"); return; }
    save.disabled = true;
    try {
      const e = {}; e[d] = { current: nom };
      await Store.setRaceMeta("__seats__", { edits: e });
      toast(lastName(d) + " \u2192 " + nom, "ok"); render();
    } catch (err) { console.error(err); save.disabled = false; toast("No se pudo guardar, intenta de nuevo.", "err"); }
  };
  row.appendChild(wrapLabel("Asiento (titular)", sel));
  row.appendChild(wrapLabel("Ahora lo maneja", inp));
  row.appendChild(save);
  card.appendChild(row);

  const act = Object.keys(S.seats || {});
  if (act.length) {
    const list = el("div", "row"); list.style.marginTop = "10px";
    list.appendChild(el("div", "small muted", "Activos:"));
    act.forEach(d => {
      list.appendChild(el("div", "sentchip me", `${esc(lastName(d))} \u2192 ${esc(S.seats[d].current)}`));
      const x = el("button", "btn", "Quitar");
      x.onclick = async () => {
        if (!await confirmModal(`El auto volver\u00e1 a aparecer como \u201c${d}\u201d. Los puntos y las selecciones no cambian.`)) return;
        const e = {}; e[d] = { current: null };
        await Store.setRaceMeta("__seats__", { edits: e });
        toast("Restaurado", "ok"); render();
      };
      list.appendChild(x);
    });
    card.appendChild(list);
  }
  v.appendChild(card);
}

// ---------- PAGOS ----------
function viewPagos(v) {
  v.appendChild(el("h2", "section", "💵 Pagos y premios"));
  const pz = prizes();
  const sum = el("div", "card");
  sum.innerHTML = `<div class="row">
    <div class="pill">Bote: <b>${money(pz.pot)}</b></div>
    <div class="pill">Pagados: <b>${pz.paid}/${S.players.length}</b></div>
    <div class="pill" style="border-color:var(--gold)">1° ${money(pz.p1)}</div>
    <div class="pill" style="border-color:var(--silver)">2° ${money(pz.p2)}</div>
    <div class="pill" style="border-color:var(--bronze)">3° ${money(pz.p3)}</div></div>`;
  v.appendChild(sum);

  const card = el("div", "card");
  let h = '<table><thead><tr><th>#</th><th>Jugador</th><th>Cuota</th><th>Estado</th></tr></thead><tbody>';
  S.players.forEach((p, i) => {
    const pay = S.payments[p.code] || {};
    h += `<tr class="${p.code === user ? "me" : ""}"><td>${i + 1}</td><td>${esc(p.fullName)}</td><td>${money(S.pagos.entry)}</td>
      <td data-pay="${p.code}">${pay.paid ? '<span class="ok">✔ Pagado</span>' : '<span class="muted">Pendiente</span>'}</td></tr>`;
  });
  h += "</tbody></table>"; card.innerHTML = h;
  if (admin) {
    card.querySelectorAll("[data-pay]").forEach(td => {
      td.style.cursor = "pointer";
      td.onclick = () => { const c = td.getAttribute("data-pay"); const cur = (S.payments[c] || {}).paid; Store.setPayment(c, { paid: !cur }).then(render); };
    });
    card.appendChild(el("div", "small muted", "Toca el estado para marcar pagado/pendiente (admin)."));
  }
  v.appendChild(card);
}

// ---------- pestaña Usuarios (solo admin): agregar, quitar, restaurar, claves ----------
function viewUsuarios(v) {
  if (!admin) return;
  v.appendChild(el("h2", "section", "👥 Usuarios"));
  const card = el("div", "card");

  // agregar
  const addBar = el("div", "row");
  const nameI = el("input", "input"); nameI.placeholder = "Nombre completo";
  const passI = el("input", "input"); passI.placeholder = "Clave de acceso";
  const addBtn = el("button", "btn primary", "➕ Agregar");
  addBtn.onclick = async () => {
    const name = nameI.value.trim(), pass = normPass(passI.value);
    if (name.length < 2) { toast("Escribe el nombre", "err"); return; }
    if (pass.length < 3) { toast("La clave debe tener al menos 3 caracteres", "err"); return; }
    if (S.players.some(p => normName(p.fullName) === normName(name))) { toast("Ya hay un usuario con ese nombre", "err"); return; }
    const code = genCode(name);
    await saveRosterEdit(code, { added: true, active: true, fullName: name, shortName: name.split(" ")[0], password: pass });
    toast("Usuario agregado ✔", "ok"); nameI.value = ""; passI.value = ""; render();
  };
  addBar.appendChild(wrapLabel("Nuevo usuario", nameI));
  addBar.appendChild(wrapLabel("Clave", passI));
  addBar.appendChild(addBtn);
  card.appendChild(addBar);

  // lista (incluye removidos para poder restaurar)
  const seedAll = window.SEASON_DATA.players || [];
  const addedCodes = Object.keys(S.rosterEdits).filter(c => S.rosterEdits[c].added && !seedAll.some(p => p.code === c));
  const allCodes = [...seedAll.map(p => p.code), ...addedCodes];
  const tbl = el("table", "hist");
  tbl.innerHTML = '<thead><tr><th>Jugador</th><th>Clave</th><th>Acción</th></tr></thead>';
  const tb = el("tbody");
  allCodes.forEach(code => {
    const e = S.rosterEdits[code] || {};
    const seedP = seedAll.find(p => p.code === code);
    const name = e.fullName || (seedP ? seedP.fullName : code);
    const active = e.active !== false;
    const clave = (S.creds || {})[code] || e.password || "—";
    const tr = el("tr");
    const nameTd = el("td"); nameTd.innerHTML = active ? esc(name) : `<span style="text-decoration:line-through;opacity:.5">${esc(name)}</span> <span class="small err">quitado</span>`;
    const claveTd = el("td"); claveTd.innerHTML = `<code style="font-size:13px">${esc(String(clave))}</code>`;
    const actTd = el("td");
    const chBtn = el("button", "btn", "✏️"); chBtn.title = "Cambiar clave"; chBtn.onclick = () => adminChangePass(code, name);
    actTd.appendChild(chBtn);
    if (canBeAdmin(code)) {
      const lbl = el("span", "small muted", " admin"); actTd.appendChild(lbl);
    } else {
      const rmBtn = el("button", "btn"); rmBtn.style.marginLeft = "6px";
      rmBtn.textContent = active ? "🗑️ quitar" : "♻️ restaurar";
      rmBtn.onclick = async () => {
        if (active) {
          const hasHistory = S.calendar.some(r => (S.picks[r.name] || {})[code]) || (S.payments[code] || {}).paid;
          if (hasHistory && !(await confirmModal(`${name} tiene participación registrada (picks o pago). Si lo quitas, desaparecerá de la tabla y del bote, pero su historial se conserva y lo puedes restaurar aquí mismo. ¿Continuar?`))) return;
        }
        await saveRosterEdit(code, { active: !active });
        toast(active ? "Usuario quitado" : "Usuario restaurado", "ok"); render();
      };
      actTd.appendChild(rmBtn);
    }
    tr.appendChild(nameTd); tr.appendChild(claveTd); tr.appendChild(actTd);
    tb.appendChild(tr);
  });
  tbl.appendChild(tb);
  const wrap = el("div", "matrix"); wrap.appendChild(tbl); card.appendChild(wrap);
  card.appendChild(el("div", "small muted", "Agrega usuarios nuevos, quita o restaura a cualquiera y cambia claves. Quitar no borra nada: el historial se conserva. Los administradores no se pueden quitar."));
  v.appendChild(card);
}

// ---------- helpers UI ----------
function wrapLabel(label, node) { const w = el("div", "field"); w.appendChild(el("div", "small muted", label)); w.appendChild(node); return w; }
function toast(msg, kind) { const t = $("#toast"); t.textContent = msg; t.className = "toast " + (kind || ""); t.hidden = false; clearTimeout(toast._t); toast._t = setTimeout(() => t.hidden = true, 2200); }

// ---------- cuentas / roster ----------
function miniModal(title, nodes) {
  const bg = el("div", "modal-bg");
  const box = el("div", "modal");
  box.appendChild(el("h2", null, esc(title)));
  nodes.forEach(n => box.appendChild(n));
  const close = el("button", "btn block", "Cerrar");
  close.onclick = () => bg.remove();
  box.appendChild(close);
  bg.appendChild(box);
  bg.onclick = e => { if (e.target === bg) bg.remove(); };
  document.body.appendChild(bg);
  return bg;
}
async function saveRosterEdit(code, patch) {
  // solo el patch de este código; el store funde por-código (evita pisar cambios concurrentes)
  await Store.setRaceMeta("__roster__", { edits: { [code]: patch } });
}
const normPass = s => String(s || "").trim().toUpperCase();   // misma normalización que el login
function genCode(name) {
  const used = new Set([...(window.SEASON_DATA.players || []).map(p => p.code), ...Object.keys(S.creds || {}), ...Object.keys(S.rosterEdits || {})]);
  const base = ((name || "P").replace(/[^A-Za-z]/g, "").toUpperCase().slice(0, 3)) || "P";
  let i = 1, code; do { code = base + i; i++; } while (used.has(code));
  return code;
}
function changeOwnPassword() {
  const inp1 = el("input", "input"); inp1.type = "text"; inp1.placeholder = "Nueva clave"; inp1.autocomplete = "off";
  const inp2 = el("input", "input"); inp2.type = "text"; inp2.placeholder = "Repite la nueva clave"; inp2.autocomplete = "off"; inp2.style.marginTop = "8px";
  const err = el("div", "small err"); err.style.marginTop = "6px";
  const save = el("button", "btn primary block", "Guardar clave");
  const info = el("p", "muted small", `Tu clave actual: <b>${esc(String((S.creds || {})[user] || "—"))}</b>. Pon la que quieras (mínimo 3 caracteres).`);
  const bg = miniModal("🔑 Cambiar mi clave", [info, inp1, inp2, err, save]);
  save.onclick = async () => {
    const a = normPass(inp1.value), b = normPass(inp2.value);
    if (a.length < 3) { err.textContent = "La clave debe tener al menos 3 caracteres."; return; }
    if (a !== b) { err.textContent = "Las claves no coinciden."; return; }
    await saveRosterEdit(user, { password: a });
    toast("Clave actualizada ✔", "ok"); bg.remove();
  };
}
function adminChangePass(code, name) {
  const inp = el("input", "input"); inp.type = "text"; inp.placeholder = "Nueva clave"; inp.value = String((S.creds || {})[code] || "");
  const err = el("div", "small err"); err.style.marginTop = "6px";
  const save = el("button", "btn primary block", "Guardar clave");
  const bg = miniModal(`🔑 Clave de ${name}`, [inp, err, save]);
  save.onclick = async () => {
    const a = normPass(inp.value);
    if (a.length < 3) { err.textContent = "Mínimo 3 caracteres."; return; }
    await saveRosterEdit(code, { password: a });
    toast("Clave actualizada ✔", "ok"); bg.remove();
  };
}
// confirmación modal (promesa)
function confirmModal(msg) {
  return new Promise(resolve => {
    const bg = el("div", "modal-bg");
    const box = el("div", "modal");
    box.appendChild(el("h2", null, "Confirmar"));
    box.appendChild(el("p", "muted small", esc(msg)));
    const yes = el("button", "btn primary block", "Sí, continuar");
    const no = el("button", "btn block", "Cancelar");
    const done = v => { bg.remove(); resolve(v); };
    yes.onclick = () => done(true); no.onclick = () => done(false);
    box.appendChild(yes); box.appendChild(no);
    bg.appendChild(box); bg.onclick = e => { if (e.target === bg) done(false); };
    document.body.appendChild(bg);
  });
}

function showLogin() {
  const m = $("#loginModal"); m.hidden = false;
  const sel = $("#loginSelect"); sel.innerHTML = "";
  S.players.forEach(p => sel.innerHTML += `<option value="${p.code}">${esc(p.fullName)}</option>`);
  const creds = S.creds || {};
  const tryLogin = () => {                                  // falla-cerrado: siempre exige clave válida
    const code = sel.value;
    const pass = ($("#loginPass").value || "").trim().toUpperCase();
    if (!creds[code] || String(creds[code]).toUpperCase() !== pass) {
      $("#loginErr").textContent = creds[code] ? "Clave incorrecta para ese jugador." : "Ese jugador no tiene clave configurada. Avisa al organizador.";
      return;
    }
    user = code; localStorage.setItem("ff1_user", user); $("#loginErr").textContent = ""; m.hidden = true; render();
  };
  $("#loginBtn").onclick = tryLogin;
  $("#loginPass").onkeydown = e => { if (e.key === "Enter") tryLogin(); };
}

// ---------- init ----------
$("#tabs").querySelectorAll("button").forEach(b => b.onclick = () => {
  tab = b.dataset.tab;
  $("#tabs").querySelectorAll("button").forEach(x => x.classList.toggle("active", x === b));
  render();
});
Store.onChange(() => render());
setInterval(updateCountdowns, 1000);
(async function () {
  try { await Store.init(); }
  catch (e) { console.error(e); toast("Error de conexión, usando modo local", "err"); }
  render();
  if (Store.isShared && Store.offline) toast("Sin conexión a la base: se muestra la temporada guardada", "err");
  else if (Store.isShared) toast("Conectado en modo compartido ✔", "ok");
})();
