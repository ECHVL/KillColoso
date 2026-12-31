// =====================================================================
//  INTÉRPRETE LOCAL — detección de entidades, comandos y decisión del Coloso
//  v3
// =====================================================================
const normTexto = s => String(s || '')
  .toLowerCase()
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9 ]/g, ' ')
  .replace(/(.)\1{2,}/g, '$1$1')
  .replace(/\s+/g, ' ')
  .trim();

function distanciaTexto(a, b){
  const m = a.length, n = b.length, d = [];
  for(let i = 0; i <= m; i++) d[i] = [i];
  for(let j = 1; j <= n; j++) d[0][j] = j;
  for(let i = 1; i <= m; i++) for(let j = 1; j <= n; j++)
    d[i][j] = Math.min(d[i-1][j] + 1, d[i][j-1] + 1, d[i-1][j-1] + (a[i-1] === b[j-1] ? 0 : 1));
  return d[m][n];
}

function contieneFraseCompleta(textoNorm, aliasNorm){
  if(!textoNorm || !aliasNorm) return false;
  if(textoNorm === aliasNorm) return true;
  const escaped = aliasNorm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(?:^| )${escaped}(?:$| )`);
  return re.test(textoNorm);
}

function entidadLocal(texto){
  const entsMap = window.ENTIDADES || {};
  const q = normTexto(texto);
  if(!q) return null;

  const palabras = q.split(' ').filter(Boolean);
  if(palabras.length === 1 && palabras[0].length < 3) return null;

  for(const [key, def] of Object.entries(entsMap)){
    for(const alias of (def.alias || [])){
      const w = normTexto(alias);
      if(!w || w.length < 2) continue;
      if(w.length <= 2 && !palabras.includes(w)) continue;
      if(contieneFraseCompleta(q, w)) return key;
    }
  }

  let mejor = null, md = 99;
  for(const [key, def] of Object.entries(entsMap)){
    for(const alias of (def.alias || [])){
      const w = normTexto(alias);
      if(w.length < 4) continue;
      for(const pal of palabras){
        if(pal.length < 4) continue;
        const d = distanciaTexto(pal, w);
        const lim = Math.max(1, Math.floor(Math.max(pal.length, w.length) * 0.30));
        if(d <= lim && d < md){
          md = d;
          mejor = key;
        }
      }
    }
  }
  return mejor;
}

// Devuelve el subtipo (si la entidad lo tiene) delegando en la propia entidad.
// Cada entidad que necesite subtipos puede exponer `window.ENTIDADES[key].resolverSubtipo(texto)`.
function resolverSubtipoDeEntidad(key, texto){
  if(!key) return null;
  const def = window.ENTIDADES && window.ENTIDADES[key];
  if(def && typeof def.resolverSubtipo === 'function'){
    try { return def.resolverSubtipo(texto); } catch(e){ return null; }
  }
  return null;
}

async function interpretarTexto(texto){
  const q = normTexto(texto);
  const key = entidadLocal(texto);
  const subtipo = resolverSubtipoDeEntidad(key, texto);
  const def = key && window.ENTIDADES ? window.ENTIDADES[key] : null;

  let accionSugerida = null;
  if(/\b(saluda|hola|buenas|adi[oó]s)\b/.test(normTexto(texto))) accionSugerida = 'saludar';
  else if(/\b(descansa|duerme|calma|quieto)\b/.test(q)) accionSugerida = 'descansar';
  else if(/\b(pasea|camina|mu[eé]vete)\b/.test(normTexto(texto))) accionSugerida = 'pasear';
  else if(/\b(escudo|defi[eé]ndete|c[uú]brete)\b/.test(normTexto(texto))) accionSugerida = 'escudo';
  else if(/\b(l[aá]ser|rayo|dispara)\b/.test(normTexto(texto))) accionSugerida = 'laser_al_cielo';
  else if(/\b(pisot[oó]n|aplasta|golpea)\b/.test(normTexto(texto))) accionSugerida = 'pisoton';

  return {
    entidad: key || null,
    subtipo,
    tipo: def ? def.tipo : null,
    accionSugerida,
    esAtaque: Boolean(key) || accionSugerida === 'laser_al_cielo' || accionSugerida === 'pisoton'
  };
}

async function decidirColoso(ctx){
  const spec = ctx.interpretacion || {};
  const listo = ctx.listo || {};
  const objetivosValidos = typeof window.obtenerObjetivosColoso === 'function'
    ? window.obtenerObjetivosColoso()
    : (window.ents || []).filter(e => e.tipo === 'unidad' && !e.volador);
  const hayAmenazaTerrestre = objetivosValidos.length > 0;
  const hayGodzilla = (window.ents || []).some(e => e.key === 'godzilla');

  if(spec.accionSugerida === 'saludar'){
    return {accion: 'saludar', dice: 'Saludos, pequeño.'};
  }
  if(spec.accionSugerida === 'descansar'){
    return {accion: 'descansar', dice: 'Un respiro… no te acostumbres.'};
  }
  if(spec.accionSugerida === 'pasear'){
    return {accion: 'pasear', dice: 'La arena es mía.'};
  }

  if((spec.accionSugerida === 'escudo' || (hayGodzilla && ctx.mi_vida_pct < 65) || ctx.mi_vida_pct < 30)
      && !ctx.escudo_activo && listo.escudo){
    return {accion: 'escudo', dice: '¡Barrera activa!'};
  }

  if(hayAmenazaTerrestre){
    if(listo.pisoton && Math.random() < 0.45){
      return {accion: 'pisoton', dice: '¡Sientan el temblor!'};
    }
    if(listo.laser_al_cielo){
      return {accion: 'laser_al_cielo', dice: '¡No escaparás del rayo!'};
    }
  }

  if(spec.accionSugerida === 'laser_al_cielo' && listo.laser_al_cielo){
    return {accion: 'laser_al_cielo', dice: '¡Toma esto!'};
  }
  if(spec.accionSugerida === 'pisoton' && listo.pisoton){
    return {accion: 'pisoton', dice: '¡Pisotón!'};
  }

  return {accion: 'pasear', dice: npc.phase2 ? '¡Arderá todo!' : 'Te observo.'};
}