// ============================================================
//  CONFIGURACIÓN
// ------------------------------------------------------------
//  MODO LOCAL (por defecto): deja SUPABASE_URL vacío. Los datos
//  se guardan en este navegador (localStorage). Perfecto para
//  probar la app o usarla tú solo.
//
//  MODO COMPARTIDO (online, cada jugador entra sus picks):
//  1. Crea un proyecto gratis en https://supabase.com
//  2. En SQL Editor pega y corre  supabase/schema.sql
//  3. Copia tu Project URL y la "anon public" key aquí abajo.
//  Listo: todos los que abran el link comparten los mismos datos.
// ============================================================
window.FF1_CONFIG = {
  SUPABASE_URL: "https://uknphyocdhieuchefdro.supabase.co",
  SUPABASE_ANON_KEY: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InVrbnBoeW9jZGhpZXVjaGVmZHJvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODI2NTExMTUsImV4cCI6MjA5ODIyNzExNX0.z2aikNZ_6LYhNR2BO99KvnvZipWmEcBXbODaYlV05Oo",
  // Administradores: códigos de jugador que entran como ADMIN automáticamente
  // (con su propio código de acceso). BG = Beli Garcia, FV = Federico Valverde.
  ADMINS: ["BG", "FV"],
  // ---- Pilotos sustituidos (regla del AUTO) ----
  // El reglamento da los puntos al AUTO, no al piloto. Si a un titular lo bajan,
  // el asiento conserva su nombre interno (con el que ya hay selecciones y puntos
  // guardados) y solo cambia la ETIQUETA que ve la gente. El admin la cambia desde
  // Resultados -> Pilotos sustituidos, sin tocar nada de lo ya guardado.
  // Vacio = cada asiento se muestra con el nombre de su titular.
  // Haas dio de baja a Ocon el 31-oct-2026; su asiento lo manejó un sustituto.
  // Esta es la etiqueta de respaldo; la que manda es la guardada desde la app
  // (Resultados -> "Pilotos sustituidos").
  SEATS: { "Esteban Ocon": { current: "Camara" } },
  // Solo lectura: true bloquea toda escritura (picks, resultados, pagos) sin
  // tocar la lectura. Útil para congelar una temporada terminada.
  READ_ONLY: false,
};
