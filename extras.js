// ============================================================
//  EXTRAS — temas, portada de Inicio y pestaña "Resumen 2026"
//  Se carga DESPUÉS de app.js y engage.js y reutiliza sus helpers.
//  - Tema: cada usuario elige cómo ve la app. Se guarda en Supabase
//    (race_meta "__prefs__", por código de jugador) y en este navegador.
//  - Portada: bloque grande arriba de Inicio (líder o arranque de temporada).
//  - Resumen 2026: solo lee resumen2026.js (datos fijos de la temporada pasada).
// ============================================================
(function () {
  const THEMES = [
    { id: "boxes",  name: "Muro de boxes",         desc: "Oscuro, como la pantalla de tiempos",   sw: ["#0b0c10", "#e10600", "#c9a2ff", "#7fe0a0"] },
    { id: "day",    name: "Día de carrera",        desc: "Claro, fácil de leer a pleno sol",      sw: ["#f6f4ef", "#15161c", "#d10600"] },
    { id: "poster", name: "Póster de Gran Premio", desc: "Rojo y atrevido, con portadas grandes", sw: ["#e10600", "#0a0a0c", "#ffd24a"] },
  ];
  const DEFAULT = "boxes";
  const valid = id => THEMES.some(t => t.id === id);
  const current = () => document.documentElement.dataset.theme || DEFAULT;
  let pending = null;       // tema recién elegido que todavía viaja a la base

  function applyTheme(id) {
    if (!valid(id)) id = DEFAULT;
    document.documentElement.dataset.theme = id;
    try { localStorage.setItem("ff1_theme", id); } catch (e) {}
    const m = document.querySelector('meta[name="theme-color"]');
    if (m) m.setAttribute("content", id === "day" ? "#f6f4ef" : id === "poster" ? "#e10600" : "#0b0c10");
  }
  // lo guardado en la base manda (así el tema sigue al usuario a cualquier dispositivo)
  function syncTheme() {
    if (!user || !S) return;
    const saved = ((S.prefs || {})[user] || {}).theme;
    if (pending) { if (saved === pending) pending = null; return; }
    if (valid(saved) && saved !== current()) applyTheme(saved);
  }
  function themeModal() {
    const wrap = el("div", "themeopts");
    let bg;
    THEMES.forEach(t => {
      const b = el("button", "themeopt" + (t.id === current() ? " on" : ""));
      b.innerHTML = `<span class="tsw">${t.sw.map(c => `<i style="background:${c}"></i>`).join("")}</span>
        <span class="tinfo"><b>${esc(t.name)}</b><span class="small muted">${esc(t.desc)}</span></span>
        <span class="tcheck">${t.id === current() ? "✓" : ""}</span>`;
      b.onclick = async () => {
        applyTheme(t.id); pending = t.id;
        if (bg) bg.remove();
        try {
          await Store.setRaceMeta("__prefs__", { edits: { [user]: { theme: t.id } } });
          toast("Tema guardado: " + t.name, "ok");
        } catch (e) { pending = null; toast("Tema aplicado solo en este dispositivo", "err"); }
      };
      wrap.appendChild(b);
    });
    bg = miniModal("Elige tu tema", [
      el("p", "muted small", "Cambia solo cómo se ve la app para ti. Se guarda con tu usuario y te sigue a cualquier dispositivo."),
      wrap,
    ]);
  }

  const _who = window.renderWho;
  window.renderWho = function () {
    _who();
    syncTheme();
    const w = $("#whoBox");
    if (!user || !w) return;
    const a = el("a", null, "🎨 tema"); a.id = "themeBtn";
    a.onclick = themeModal;
    w.appendChild(document.createTextNode(" ")); w.appendChild(a);
  };

  // ---------- portada de Inicio ----------
  function hero() {
    const h = el("div", "hero");
    const ran = scoredRaces();
    if (!ran.length) {
      const first = S.calendar.find(r => r.status === "upcoming");
      const t = first ? raceTimes(first) : {};
      const total = S.calendar.filter(r => r.status !== "cancelled").length;
      h.innerHTML = `<div class="hero-l">Temporada ${S.year}</div>
        <div class="hero-n">Luces fuera</div>
        <div class="hero-big">${total}<span>carreras</span></div>
        <div class="hero-s">${first ? `Arranca en <b>${esc(first.name)}</b>${t.race ? " · " + esc(fmtCDMX(new Date(t.race))) : ""}` : ""}</div>`;
      return h;
    }
    const st = standings(), lead = st[0], me = st.find(x => x.code === user);
    h.innerHTML = `<div class="hero-l">Líder · ${ran.length} ${ran.length === 1 ? "carrera" : "carreras"}</div>
      <div class="hero-n">${esc(lead.name)}</div>
      <div class="hero-big">${lead.total}<span>puntos</span></div>
      <div class="hero-s">${me ? (me.code === lead.code ? "Vas de <b>líder</b>" : `Tú: <b>P${me.place}</b> · ${me.total} pts · −${lead.total - me.total}`) : ""}</div>`;
    return h;
  }
  const views = window.FF1_VIEWS = window.FF1_VIEWS || {};
  const _stats = views.stats;
  if (_stats) views.stats = function (v) { v.appendChild(hero()); _stats(v); };

  // ---------- pestaña "Resumen 2026" ----------
  function viewResumen(v) {
    const R = window.FF1_RESUMEN_2026;
    v.appendChild(el("h2", "section", "📜 Resumen temporada 2026"));
    if (!R) { v.appendChild(el("div", "notice", "No se pudo cargar el resumen de 2026.")); return; }
    const T = R.tabla, H = R.highlights, champ = T[0];
    const last = n => String(n).trim().split(" ").pop();
    const list = a => a.length > 1 ? a.slice(0, -1).join(", ") + " y " + a[a.length - 1] : a[0];

    const hb = el("div", "hero champ");
    hb.innerHTML = `<div class="hero-l">Campeón 2026</div>
      <div class="hero-n">${esc(champ.name)}</div>
      <div class="hero-big">${champ.total}<span>puntos</span></div>
      <div class="hero-s">${R.corridas} carreras · ${R.jugadores} jugadores · bote ${money(R.bote)}</div>`;
    v.appendChild(hb);

    const pod = el("div", "podium");
    [[T[1], "p2", "2° lugar", R.premios[2]], [T[0], "p1", "1° lugar", R.premios[1]], [T[2], "p3", "3° lugar", R.premios[3]]].forEach(([r, c, l, pz]) => {
      const d = el("div", "pod " + c);
      d.innerHTML = `<div class="pos">${l}</div><div class="nm">${esc(r.name)}</div><div class="pts">${r.total}</div><div class="prize">${money(pz)}</div>`;
      pod.appendChild(d);
    });
    v.appendChild(pod);

    // highlights
    const hc = el("div", "card");
    hc.appendChild(el("h2", null, "⭐ Highlights"));
    const me = T.find(x => x.code === user);
    const items = [
      ["Margen del campeón", `${H.margen} pts`, `sobre ${esc(T[1].short)}`],
      ["Pelea por el 2.º lugar", `${T[1].total - T[2].total} pts`, `entre ${esc(T[1].short)} y ${esc(T[2].short)}`],
      ["Mejor ronda de un jugador", `${H.mejorRonda.pts} pts`, `${esc(list(H.mejorRonda.who))} en ${esc(H.mejorRonda.race)}`],
      ["Más rondas ganadas", `${H.masRondas.n}`, esc(list(H.masRondas.who))],
      ["Piloto que más puntos dio", `${H.pilotoPuntos.n} pts`, esc(list(H.pilotoPuntos.who.map(last)))],
      ["Pilotos más elegidos", `${H.pilotoElegido.n} veces`, esc(list(H.pilotoElegido.who.map(last)))],
      ["Más victorias en F1", `${H.victoriasF1.n}`, esc(list(H.victoriasF1.who))],
    ];
    if (me) items.push(["Tu 2026", `P${me.place}`, `${me.total} pts · ${me.place === 1 ? "campeón" : "−" + (champ.total - me.total) + " del campeón"}`]);
    const g = el("div", "hlgrid");
    items.forEach(([k, val, sub]) => g.appendChild(el("div", "hl", `<div class="k">${k}</div><div class="v">${val}</div><div class="s">${sub}</div>`)));
    hc.appendChild(g);
    v.appendChild(hc);

    // tabla final
    const tc = el("div", "card");
    tc.appendChild(el("h2", null, "🏆 Tabla final"));
    let h = '<table class="standings"><thead><tr><th>#</th><th>Jugador</th><th class="num">TOTAL</th><th class="num gap">DIF</th></tr></thead><tbody>';
    T.forEach(r => {
      h += `<tr class="${((r.code === user ? "me" : "") + (r.place === 1 ? " lead" : "")).trim()}"><td><span class="rank ${r.place <= 3 ? "r" + r.place : ""}">${r.place}</span></td>
        <td>${esc(r.name)}</td><td class="num tot"><b>${r.total}</b></td><td class="num gap">${r.place === 1 ? "campeón" : "−" + (champ.total - r.total)}</td></tr>`;
    });
    tc.innerHTML += h + "</tbody></table>";
    v.appendChild(tc);

    // resultados por carrera
    const rc = el("div", "card");
    rc.appendChild(el("h2", null, "🏁 Resultados por carrera"));
    rc.appendChild(el("div", "small muted", "Podio de la F1 y el jugador que más puntos hizo en cada ronda."));
    const rl = el("div", "rlist");
    R.carreras.forEach(c => {
      rl.appendChild(el("div", "rrow", `<div class="rr1"><span class="rnum">R${c.round}</span><b>${esc(c.name)}</b>${c.sprint ? ' <span class="badge sprint">SPRINT</span>' : ""}</div>
        <div class="rr2"><span class="rpod">${c.podio.map((p, i) => `<i class="pp${i + 1}">${i + 1}</i> ${esc(p)}`).join(" ")}</span></div>
        <div class="rr3"><span class="muted">Mejor de la ronda:</span> <b>${esc(list(c.mejor))}</b> · ${c.pts} pts <span class="muted">(promedio ${c.prom})</span></div>`));
    });
    rc.appendChild(rl);
    v.appendChild(rc);

    const ac = el("div", "card");
    ac.innerHTML = `<b>¿Quieres ver todo el detalle?</b>
      <div class="small muted" style="margin:6px 0 10px">La app de 2026 quedó guardada tal cual, en solo lectura: picks de cada quien, resultados y estadísticas.</div>
      <a class="btn primary" href="2026/" style="display:inline-block;text-decoration:none">Abrir la app 2026</a>`;
    v.appendChild(ac);
  }
  views.resumen = viewResumen;

  applyTheme(current());
  // Si la app ya pintó antes de que cargara este archivo (pasa en modo local), repintar.
  if (typeof S !== "undefined" && S) render();
})();
