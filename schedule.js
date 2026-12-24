// ============================================================
//  HORARIOS F1 2027 (en UTC)
//  Fuente: calendario 2027 publicado por la F1 (24 carreras, 10 sprints) y
//  horarios de sesión publicados en dic-2026, convertidos de hora local a UTC.
//  La API (Jolpica) todavía no tenía 2027 al armar esto: conviene revisar los
//  horarios contra la API cuando los publique.
//  deadline = cierre de inscripción de pilotos:
//    - fin de semana NORMAL  -> inicio de la Clasificación
//    - fin de semana SPRINT  -> inicio de la Clasificación Sprint
//  apiRound = número de ronda en la API, se usa para cargar resultados oficiales.
//  Las horas se MUESTRAN en la app en hora de Ciudad de México.
//  El admin puede ajustar el cierre de cada carrera desde Resultados.
// ============================================================
window.FF1_SCHEDULE = {
  "BAHREIN":        { sprint:true,  apiRound: 1, sprintQuali:"2027-03-12T15:30:00Z", quali:"2027-03-13T16:00:00Z", race:"2027-03-14T15:00:00Z" },
  "ARABIA SAUDITA": { sprint:false, apiRound: 2, quali:"2027-03-20T17:00:00Z", race:"2027-03-21T18:00:00Z" },
  "AUSTRALIA":      { sprint:true,  apiRound: 3, sprintQuali:"2027-04-02T05:30:00Z", quali:"2027-04-03T05:00:00Z", race:"2027-04-04T05:00:00Z" },
  "JAPON":          { sprint:true,  apiRound: 4, sprintQuali:"2027-04-09T06:30:00Z", quali:"2027-04-10T06:00:00Z", race:"2027-04-11T06:00:00Z" },
  "CHINA":          { sprint:false, apiRound: 5, quali:"2027-04-17T08:00:00Z", race:"2027-04-18T07:00:00Z" },
  "MIAMI":          { sprint:false, apiRound: 6, quali:"2027-05-01T20:00:00Z", race:"2027-05-02T20:00:00Z" },
  "CANADA":         { sprint:true,  apiRound: 7, sprintQuali:"2027-05-21T20:30:00Z", quali:"2027-05-22T20:00:00Z", race:"2027-05-23T19:00:00Z" },
  "MONACO":         { sprint:true,  apiRound: 8, sprintQuali:"2027-06-04T14:30:00Z", quali:"2027-06-05T14:00:00Z", race:"2027-06-06T13:00:00Z" },
  "PORTUGAL":       { sprint:false, apiRound: 9, quali:"2027-06-19T15:00:00Z", race:"2027-06-20T14:00:00Z" },
  "INGLATERRA":     { sprint:true,  apiRound:10, sprintQuali:"2027-07-02T15:30:00Z", quali:"2027-07-03T15:00:00Z", race:"2027-07-04T14:00:00Z" },
  "AUSTRIA":        { sprint:false, apiRound:11, quali:"2027-07-10T14:00:00Z", race:"2027-07-11T13:00:00Z" },
  "BELGICA":        { sprint:false, apiRound:12, quali:"2027-07-24T14:00:00Z", race:"2027-07-25T13:00:00Z" },
  "HUNGRIA":        { sprint:false, apiRound:13, quali:"2027-07-31T14:00:00Z", race:"2027-08-01T13:00:00Z" },
  "ITALIA":         { sprint:true,  apiRound:14, sprintQuali:"2027-09-03T14:30:00Z", quali:"2027-09-04T14:00:00Z", race:"2027-09-05T13:00:00Z" },
  "ESPAÑA":         { sprint:false, apiRound:15, quali:"2027-09-11T14:00:00Z", race:"2027-09-12T13:00:00Z" },
  "BAKU":           { sprint:false, apiRound:16, quali:"2027-09-25T12:00:00Z", race:"2027-09-26T11:00:00Z" },
  "TURQUIA":        { sprint:false, apiRound:17, quali:"2027-10-02T13:00:00Z", race:"2027-10-03T12:00:00Z" },
  "SINGAPORE":      { sprint:false, apiRound:18, quali:"2027-10-09T13:00:00Z", race:"2027-10-10T12:00:00Z" },
  "USA":            { sprint:false, apiRound:19, quali:"2027-10-23T21:00:00Z", race:"2027-10-24T20:00:00Z" },
  "MEXICO":         { sprint:false, apiRound:20, quali:"2027-10-30T21:00:00Z", race:"2027-10-31T20:00:00Z" },
  "BRAZIL":         { sprint:true,  apiRound:21, sprintQuali:"2027-11-05T18:30:00Z", quali:"2027-11-06T18:00:00Z", race:"2027-11-07T17:00:00Z" },
  "LAS VEGAS":      { sprint:false, apiRound:22, quali:"2027-11-20T04:00:00Z", race:"2027-11-21T04:00:00Z" },
  "QATAR":          { sprint:true,  apiRound:23, sprintQuali:"2027-12-03T17:30:00Z", quali:"2027-12-04T18:00:00Z", race:"2027-12-05T16:00:00Z" },
  "ABU DHABI":      { sprint:true,  apiRound:24, sprintQuali:"2027-12-10T13:30:00Z", quali:"2027-12-11T14:00:00Z", race:"2027-12-12T13:00:00Z" },
};
// deadline efectivo = clasificación sprint (si hay) o clasificación normal
window.FF1_DEADLINE = function (name) {
  const s = window.FF1_SCHEDULE[name]; if (!s) return null;
  return s.sprintQuali || s.quali || null;
};
