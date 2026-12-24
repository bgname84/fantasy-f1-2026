# Fantasy F1 — guía para Claude

Liga Fantasy F1 de 28 amigos. Dueño: Belisario (BG). Coadmin: Fede Valverde (FV).
Háblale de tú, en español, simple y directo.

## Qué es este repo
App web estática (HTML/JS puro, **sin build ni dependencias**) publicada con GitHub Pages
desde la rama `main`, raíz del repo: https://bgname84.github.io/fantasy-f1-2026/
Un push a `main` = publicado en ~1 minuto. No hay staging: prueba antes en local.

| Archivo | Qué hace |
|---|---|
| `index.html` | Estructura, pestañas (Inicio, Tabla, Mi equipo, Pilotos, Resultados, Pagos, 2026 y Usuarios, esta solo para admins) y orden de scripts |
| `config.js` | URL + anon key de Supabase, `ADMINS`, `SEATS` (etiqueta de sustitutos), `READ_ONLY` |
| `auth.js` | Códigos de acceso por jugador (control ligero). **Nunca los copies a chats ni documentos** |
| `schedule.js` | Horarios oficiales en UTC y `apiRound`; el cierre = inicio de Clasificación (o Sprint Quali) |
| `data.js` | Semilla de la temporada **2027**: puntos, equipos, calendario, jugadores (picks y resultados vacíos; se llenan en Supabase). Generado: no se edita a mano |
| `store.js` | Estado = semilla + overlay (Supabase o localStorage). Si la base no responde, muestra la semilla |
| `app.js` | Lógica y vistas base, cargador de resultados oficiales (OpenF1 / Jolpica), export a Excel |
| `engage.js` + `engage.css` | Pestaña "Inicio" (antes "Cierre"), viabilidad, duelos, logros, récords, compartir. Solo lee; se carga después de `app.js` |
| `extras.js` + `themes.css` | Temas (Muro de boxes, Día de carrera, Póster de Gran Premio), selector "🎨 tema", portada de Inicio y pestaña "2026". Se carga después de `engage.js` |
| `resumen2026.js` | Datos fijos del resumen 2026 (tabla final, podios, highlights). Generado: no se edita a mano |
| `2026/` | La app de 2026 completa, archivada en solo lectura (`READ_ONLY: true`). No tocar |
| `beta/index.html` | Solo redirige a la raíz (había una beta en esa ruta; ya es la versión única) |
| `backup/2026/` | Copia de las tablas de Supabase al cierre de 2026 (sin credenciales) |
| `supabase/schema.sql` | Esquema de la base |

## Datos
Supabase, proyecto `uknphyocdhieuchefdro`. Tablas: `picks(race, player, drivers)`,
`results(race, driver, data{position, sprintPos, qBonus, rBonus, otd})`,
`race_meta(race, data{status, deadline, driversRequired})` con filas especiales `__seats__`,
`__roster__` y `__prefs__`, y `payments`. RLS abierto con la anon key (liga de amigos).
**Dos temporadas en la misma base:** las filas de 2027 llevan el año por delante
(`2027:BAHREIN`, `2027:__seats__`, pagos `2027:BG`); `store.js` pone y quita el prefijo solo.
Las filas sin prefijo son de 2026 y sirven al archivo `/2026/`: **no se borran**.
Compartidas entre temporadas (sin prefijo): `__roster__` (usuarios y claves) y `__prefs__`
(`edits[código].theme` = tema que eligió cada usuario).
El estado real siempre es **`data.js` + overlay de Supabase**; lo de Supabase gana.
Lectura/corrección por REST: `<SUPABASE_URL>/rest/v1/<tabla>` con `apikey` y `Authorization: Bearer`.

## Reglas de la liga (no cambiarlas sin que Belisario lo pida)
- 3 o 4 pilotos por carrera (`driversRequired`); sin compañeros de equipo en la misma carrera; máximo 4 usos por piloto en la temporada.
- Puntos: carrera 25-18-15-12-10-8-6-4-2-1, sprint 8-7-6-5-4-3-2-1, +1 Q bonus (mejor **parrilla** que su compañero), +1 R bonus (termina delante de su compañero), +1 Driver of the Day (se captura a mano).
- **Regla del auto:** los puntos son del asiento; un sustituto puntúa para el titular. Los nombres internos de piloto son llaves de picks y resultados: **no se renombran**, solo se cambia la etiqueta (`SEATS` / `__seats__`).
- Un pick con piloto inválido cuenta solo con los válidos.

## Cómo trabajar aquí
- Probar: `python3 -m http.server` en la raíz y abrir `http://localhost:8000`.
- Antes de hacer push: `node --check` a cada `.js` y confirmar que la Tabla sigue dando los mismos totales.
- Nunca borrar ni reescribir filas de Supabase sin que Belisario lo apruebe. Correcciones puntuales, sí, cuando las pida.
- `index.html` carga los `.js` y `.css` con `?v=FECHA` para que nadie se quede con archivos viejos en caché: **al cambiar cualquier `.js` o `.css`, sube esa fecha en todas las etiquetas**.
- Cambios chicos y reversibles; un commit por tema; mensajes en español.
- El grupo de WhatsApp "F1 Fantasy" es la fuente para saber si un pick llegó a tiempo (✅ de Fede = aceptado).

## Estado
Temporada 2027 en curso: 24 carreras, 10 sprints, 22 pilotos (Haas: Bearman y Camara).
Pilotos por carrera: 4 en las rondas 1-16 y 3 en las rondas 17-24 (suman 88 = 22 pilotos x 4 usos);
el admin lo puede cambiar por carrera en Resultados.
Horarios en `schedule.js` tomados del calendario publicado en dic-2026 (la API aún no tenía 2027):
revisarlos contra la API antes de la primera carrera.
2026 terminada. Campeón: Jose Fer (691). 2.º Annya (658). 3.º Agustina (656). Vive en `/2026/` y en la pestaña "2026".

## Para arrancar la siguiente temporada (cuando lo pida)
1. Copiar la app actual a `/<año>/` con `READ_ONLY: true` y generar su `resumen<año>.js`.
2. Nuevo `data.js` (año, equipos y pilotos, calendario, jugadores, cuotas; `picks` y `results` vacíos) y nuevo `schedule.js`.
3. No hace falta vaciar Supabase: el año de `data.js` cambia el prefijo de las filas. Ojo: el archivo
   `/2026/` lee las filas sin prefijo; un archivo de 2027 en adelante lee las de su propio prefijo.
4. Cambiar el año en `index.html` (título y encabezado) y `manifest.json`.
