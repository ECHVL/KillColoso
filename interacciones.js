// =====================================================================
//  INTERACCIONES ENTRE ENTIDADES (interacciones.js)
//  Bloquea invocaciones incompatibles mientras otra entidad esté activa.
// =====================================================================
window.INTERACCIONES = window.INTERACCIONES || {};

const REGLAS_BLOQUEO = [
  ['tsunami', 'incendio'],
  ['tsunami', 'diablo'],
  ['leviatan', 'diablo'],
  ['kraken', 'diablo'],
  ['kraken', 'incendio'],
  ['tifon', 'diablo'],
  ['tifon', 'leviatan'],
  ['tifon', 'tsunami'],
  ['tifon', 'kraken'],
  ['seth', 'tifon'],
  ['seth', 'tsunami'],
  ['seth', 'diablo'],
  ['seth', 'leviatan'],
  ['seth', 'kraken'],
  ['boss', 'kraken'],
  ['boss', 'seth'],
  ['boss', 'tifon'],
  ['boss', 'leviatan'],
  ['boss', 'diablo'],
  ['cloverfield', 'diablo'],
  ['cloverfield', 'leviatan'],
  ['cloverfield', 'seth'],
  ['cloverfield', 'tifon'],
  ['cloverfield', 'boss'],
  ['cloverfield', 'pennywise'],
  ['vampiro', 'pennywise'],
  ['vampiro', 'seth'],
  ['vampiro', 'tifon'],
  ['vampiro', 'boss'],
  ['hombrelobo', 'pennywise'],
  ['hombrelobo', 'seth'],
  ['hombrelobo', 'tifon'],
  ['hombrelobo', 'boss'],
];

function obtenerNombreEntidad(key) {
  const def = window.ENTIDADES && window.ENTIDADES[key];
  return (def && def.nombre) || key;
}

function buscarBloqueoActivo(keyEntrante) {
  const activas = Array.isArray(window.ents) ? window.ents : [];
  if (!activas.length) return null;

  for (const [a, b] of REGLAS_BLOQUEO) {
    let incompatibleCon = null;
    if (keyEntrante === a) incompatibleCon = b;
    else if (keyEntrante === b) incompatibleCon = a;
    if (!incompatibleCon) continue;

    const activa = activas.find(e => e && e.key === incompatibleCon);
    if (activa) {
      return {
        entranteKey: keyEntrante,
        activaKey: incompatibleCon,
        entranteNombre: obtenerNombreEntidad(keyEntrante),
        activaNombre: activa.txt || obtenerNombreEntidad(incompatibleCon)
      };
    }
  }
  return null;
}

function puedeInvocarEntidad(keyEntrante, opts = {}) {
  const bloqueo = buscarBloqueoActivo(keyEntrante);
  if (!bloqueo) return true;

  const msg = `⛔ No se puede activar ${bloqueo.entranteNombre} mientras ${bloqueo.activaNombre} está activa.`;
  if (opts.log !== false && typeof log === 'function') {
    log(msg);
  }
  if (opts.onBlock) opts.onBlock(bloqueo, msg);
  return false;
}

// Envuelve spawnEntidad si ya existe para bloquear sin tocar game.js
(function instalarHookSpawn() {
  if (typeof window.spawnEntidad !== 'function' || window.spawnEntidad._interaccionesHook) {
    return;
  }
  const originalSpawn = window.spawnEntidad;
  const wrappedSpawn = function(key, opts) {
    if (!puedeInvocarEntidad(key)) return false;
    return originalSpawn.call(this, key, opts);
  };
  wrappedSpawn._interaccionesHook = true;
  window.spawnEntidad = wrappedSpawn;
})();

window.INTERACCIONES.reglas = REGLAS_BLOQUEO;
window.INTERACCIONES.buscarBloqueoActivo = buscarBloqueoActivo;
window.INTERACCIONES.puedeInvocarEntidad = puedeInvocarEntidad;
window.puedeInvocarEntidad = puedeInvocarEntidad;
