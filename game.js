// =====================================================================
//  EL COLOSO — juego (three.js) en modo 100% local — PARTE 1/2
//  v3.3: fichas de invocación (5 máx, 5/5 inicial, 1 cada 10 s),
//        protección try/catch en FX, interacciones.js y escudo en hurtEnt.
//  v3.4: hooks de audio para entidades con evento (celestial.mp3).
// =====================================================================
const cv = document.getElementById('c'), stage = document.getElementById('stage');
const logEl = document.getElementById('log'), bubble = document.getElementById('bubble');
const badge = document.getElementById('modoBadge'), inp = document.getElementById('txt');
const bossFill = document.getElementById('bossFill'), bossPct = document.getElementById('bossPct');
const endOverlay = document.getElementById('endOverlay'), restartBtn = document.getElementById('restartBtn');
const A = 180;
const ARENA_GRID_DIVS = 12;
const ARENA_BOUNDS = {
  minX: -170,
  maxX: 170,
  minZ: -170,
  maxZ: 170,
  muro: 180
};
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
window.ARENA = {
  mitad: A,
  lado: A * 2,
  min: -A,
  max: A,
  minX: ARENA_BOUNDS.minX,
  maxX: ARENA_BOUNDS.maxX,
  minZ: ARENA_BOUNDS.minZ,
  maxZ: ARENA_BOUNDS.maxZ,
  muro: ARENA_BOUNDS.muro,
  borde: 6,
  gridDivs: ARENA_GRID_DIVS,
  tamCelda: (A * 2) / ARENA_GRID_DIVS,
  dentro(x, z, margen = 0){
    return (
      x >= ARENA_BOUNDS.minX + margen &&
      x <= ARENA_BOUNDS.maxX - margen &&
      z >= ARENA_BOUNDS.minZ + margen &&
      z <= ARENA_BOUNDS.maxZ - margen
    );
  },
  clamp(x, z, margen = 0){
    return {
      x: clamp(x, ARENA_BOUNDS.minX + margen, ARENA_BOUNDS.maxX - margen),
      z: clamp(z, ARENA_BOUNDS.minZ + margen, ARENA_BOUNDS.maxZ - margen)
    };
  }
};
function turn(a, b, k){
  let d = b - a;
  while(d > Math.PI) d -= Math.PI * 2;
  while(d < -Math.PI) d += Math.PI * 2;
  return a + d * k;
}

const renderer = new THREE.WebGLRenderer({canvas: cv, antialias: true});
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.25));
renderer.shadowMap.enabled = true;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9ad0f0);
const camera = new THREE.PerspectiveCamera(45, 1, 1, 4000);
const camBase = new THREE.Vector3();
let shake = 0, T = 0, derrotaMostrada = false;

scene.add(new THREE.HemisphereLight(0xffffff, 0x4a6a4a, .85));
const sun = new THREE.DirectionalLight(0xffffff, .95);
sun.position.set(160, 320, 120);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, {left: -260, right: 260, top: 260, bottom: -260, near: 10, far: 900});
scene.add(sun);

function resize(){
  const w = stage.clientWidth || 360, h = stage.clientHeight || 520;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  const t = Math.tan(camera.fov * Math.PI / 360);
  const d = Math.max(235 / (t * camera.aspect), 170 / t);
  const el = 52 * Math.PI / 180;
  camBase.set(0, Math.sin(el) * d, Math.cos(el) * d);
  camera.position.copy(camBase);
  camera.lookAt(0, 0, 0);
}
addEventListener('resize', resize);

const mat = c => new THREE.MeshStandardMaterial({color: c, flatShading: true, roughness: .9, metalness: 0});
function part(geo, col, x = 0, y = 0, z = 0){
  const m = new THREE.Mesh(geo, mat(col));
  m.position.set(x, y, z); m.castShadow = true;
  return m;
}
function glow(geo, col, x = 0, y = 0, z = 0){
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({color: col, emissive: col, emissiveIntensity: 1}));
  m.position.set(x, y, z);
  return m;
}
const cyl = (a, b, h, s = 8) => new THREE.CylinderGeometry(a, b, h, s);
const box = (a, b, c) => new THREE.BoxGeometry(a, b, c);
const sph = (r, s = 8) => new THREE.SphereGeometry(r, s, 6);
const cone = (r, h, s = 6) => new THREE.ConeGeometry(r, h, s);

(function buildMap(){
  const gr = (w, d, col, y) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat(col));
    m.rotation.x = -Math.PI / 2; m.position.y = y; m.receiveShadow = true; scene.add(m);
  };
  gr(1800, 1800, 0x3a6b3f, -.5);
  gr(A * 2, A * 2, 0x5a9a54, 0);
  const grid = new THREE.GridHelper(A * 2, ARENA_GRID_DIVS, 0x4c8647, 0x4c8647);
  grid.position.y = .2; scene.add(grid);
  for(const [x, z, w, d] of [[0, -A - 4, A * 2 + 16, 8], [0, A + 4, A * 2 + 16, 8], [-A - 4, 0, 8, A * 2], [A + 4, 0, 8, A * 2]]){
    const wall = part(box(w, 14, d), 0x8a8f9c, x, 7, z); wall.receiveShadow = true; scene.add(wall);
  }
})();

let fx = [], ents = [], entidadCooldowns = {};
window.ents = ents;
const INVOCACION_COOLDOWN = 5;

// #####################################################################
// ##                                                                 ##
// ##   CRIATURAS DE EVENTO  ←  EDITA AQUÍ LAS LISTAS Y LOS TIEMPOS   ##
// ##                                                                 ##
// #####################################################################
// Usa la clave de cada criatura (la de ENTIDADES.clave), entre comillas.

// --- 1) CRIATURAS DE EVENTO (las poderosas) --------------------------
const CRIATURAS_EVENTO = [
  'diablo',
  'leviatan',
  'seth',
  'tifon',
  'cloverfield',
  'pennywise'
];

// --- 2) CRIATURAS ESPECIALES DE EVENTO (las MÁS poderosas) -----------
const CRIATURAS_ESPECIALES = [
  'boss'
];

// --- TIEMPOS DE ESPERA (segundos) Y FICHAS QUE GASTA CADA CATEGORÍA ---
// Las criaturas que no están en ninguna lista gastan 1 ficha.
// Empiezan a contar cuando el evento TERMINA (la criatura desaparece).
// Solo cuenta el ÚLTIMO evento: cada evento nuevo reinicia el conteo.
const ESPERA_EVENTO = {
  // el último evento fue una criatura DE EVENTO:
  evento:   { misma: 90,  evento: 60, especial: 120, fichas: 2 },
  // el último evento fue una criatura ESPECIAL:
  especial: { misma: 210, evento: 60, especial: 180, fichas: 4 }
};

// true = no se puede invocar otra criatura de evento mientras haya una viva
const UN_EVENTO_A_LA_VEZ = true;
// ################### FIN DE LA ZONA EDITABLE #########################

let ultimoEvento = null;   // {key, categoria, fin} del último evento terminado

function categoriaEvento(key){
  if(CRIATURAS_ESPECIALES.includes(key)) return 'especial';
  if(CRIATURAS_EVENTO.includes(key)) return 'evento';
  return null;               // criatura normal: sin estas reglas
}

function formatoTiempo(seg){
  const t = Math.ceil(seg);
  return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
}

// Devuelve el motivo del bloqueo, o null si se puede invocar
function bloqueoDeEvento(key){
  const categoria = categoriaEvento(key);
  if(!categoria) return null;
  const nombre = k => ((window.ENTIDADES || {})[k] || {}).nombre || k;
  if(UN_EVENTO_A_LA_VEZ){
    const activa = ents.find(e => categoriaEvento(e.key));
    if(activa) return '⛔ Espera a que termine el evento de ' + nombre(activa.key) + '.';
  }
  if(!ultimoEvento) return null;
  const tiempos = ESPERA_EVENTO[ultimoEvento.categoria];
  const espera = key === ultimoEvento.key ? tiempos.misma : tiempos[categoria];
  const restante = ultimoEvento.fin + espera - T;
  if(restante <= 0) return null;
  return '⏳ Faltan ' + formatoTiempo(restante) + ' para invocar a ' + nombre(key) + '.';
}
function addFx(mesh, life, fn){ scene.add(mesh); fx.push({mesh, t: life, life, fn}); }
function ring(x, z, r, color){
  const m = new THREE.Mesh(new THREE.RingGeometry(.8, 1, 32), new THREE.MeshBasicMaterial({color, transparent: true, side: THREE.DoubleSide}));
  m.rotation.x = -Math.PI / 2; m.position.set(x, 1.5, z);
  addFx(m, .45, (m, p) => { m.scale.setScalar(r * p + 1); m.material.opacity = 1 - p; });
}
function boom(x, y, z, r, color, life = .5){
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 10), new THREE.MeshBasicMaterial({color, transparent: true, wireframe: true}));
  m.position.set(x, y, z);
  addFx(m, life, (m, p) => { m.scale.setScalar(1 + r * p); m.material.opacity = 1 - p; });
}
function beam(ax, ay, az, bx, by, bz, color, w = 2, life = .15){
  const a = new THREE.Vector3(ax, ay, az), b = new THREE.Vector3(bx, by, bz);
  const dir = b.clone().sub(a), len = dir.length();
  const m = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 6), new THREE.MeshBasicMaterial({color, transparent: true}));
  m.position.copy(a).add(b).multiplyScalar(.5);
  m.scale.set(w, len, w);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  addFx(m, life, (m, p) => { m.material.opacity = 1 - p; });
}
function makeLabel(txt){
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const ctx = c.getContext('2d');
  ctx.fillStyle = 'rgba(0,0,0,.72)'; ctx.fillRect(0, 8, 256, 48);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 21px sans-serif'; ctx.textAlign = 'center';
  ctx.fillText(txt, 128, 39);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({map: new THREE.CanvasTexture(c), transparent: true}));
  sp.scale.set(46, 11.5, 1);
  return sp;
}

function esEstadoOculto(e){
  return (
    e.estado === 'tv' ||
    e.estado === 'invocando' ||
    e.estado === 'esperando' ||
    e.estado === 'asomando' ||
    e.estado === 'bajando' ||
    e.estado === 'emergiendo' ||
    e.estado === 'cayendo_infierno' ||
    e.estado === 'fase2_cuphead'
  );
}

function esObjetivoValido(e){
  if(!e || e.tipo !== 'unidad' || e.volador || !ents.includes(e)) return false;
  if(e.invulnerable || e.ignoradoPorColoso) return false;
  if(esEstadoOculto(e)) return false;
  return true;
}

function obtenerObjetivosValidos(){
  return ents.filter(esObjetivoValido);
}
window.esObjetivoColoso = esObjetivoValido;
window.obtenerObjetivosColoso = obtenerObjetivosValidos;

function dropEnt(e){
  const def = (window.ENTIDADES || {})[e.key];
  if(def && def.onDestroy) def.onDestroy(e);
  scene.remove(e.mesh);
  if(e.lab){
    if(e.lab.material.map) e.lab.material.map.dispose();
    scene.remove(e.lab);
  }
  ents = ents.filter(x => x !== e);
  window.ents = ents;
  if(!ents.some(x => x.key === e.key)){
    entidadCooldowns[e.key] = T + INVOCACION_COOLDOWN;
    // el evento termina cuando ya no queda nada de esa criatura (ni sus crías)
    const categoria = categoriaEvento(e.key);
    if(categoria) ultimoEvento = {key: e.key, categoria, fin: T};
  }
  // v3.4: notificar al sistema de audio que esta entidad ha desaparecido.
  // audio.js decide internamente si debe salir del modo evento (solo cuando
  // ya no quedan entidades de evento vivas en escena).
  try {
    if(window.AUDIO_BGM && typeof window.AUDIO_BGM.onEntityDestroy === 'function'){
      window.AUDIO_BGM.onEntityDestroy(e.key);
    }
  } catch(err){
    console.error('Error notificando onEntityDestroy a AUDIO_BGM:', err);
  }
}

function syncEntLabel(e){
  if(!e.lab) return;
  const p = Math.max(0, Math.round((e.hp / e.max) * 100));
  if(e.lastPct === p) return;
  e.lastPct = p;
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const ctx = c.getContext('2d');
  ctx.fillStyle = 'rgba(0,0,0,.72)'; ctx.fillRect(0, 8, 256, 48);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 21px sans-serif'; ctx.textAlign = 'center';
  ctx.fillText(e.txt + ' ' + p + '%', 128, 39);
  if(e.lab.material.map) e.lab.material.map.dispose();
  e.lab.material.map = new THREE.CanvasTexture(c);
  e.lab.material.needsUpdate = true;
}

function hurtEnt(e, dmg){
  if(!esObjetivoValido(e)) return;
  const mult = (e.shield > 0 && typeof e.reduccionEscudo === 'number') ? e.reduccionEscudo : 1;
  e.hp = Math.max(0, e.hp - dmg * mult);
  boom(e.x, e.h * 0.5, e.z, 22, 0xffd54a, .22);
  syncEntLabel(e);
  if(e.hp <= 0){
    const def = (window.ENTIDADES || {})[e.key];
    if(def && def.onBeforeKill && def.onBeforeKill(e)){
      return;
    }
    boom(e.x, e.h * 0.5, e.z, 55, 0xff5252, .55);
    shake = Math.max(shake, .5);
    log('🏆 ¡El Coloso derrotó a ' + e.txt + '!');
    dropEnt(e);
  }
}

// =====================================================================
//  SISTEMA DE FICHAS DE INVOCACIÓN (SIMPLE)
// =====================================================================
const INV_TOKEN_CAP = 5;
const INV_TOKEN_REGEN = 10;

let invTokens = INV_TOKEN_CAP;
let invRegenAcc = 0;

function costoFichas(key){
  const categoria = categoriaEvento(key);
  return categoria ? ESPERA_EVENTO[categoria].fichas : 1;
}

function tryConsumeInvocacion(costo){
  if(invTokens < costo){
    sacudirBarraFichas();
    return { ok: false };
  }
  invTokens -= costo;
  return { ok: true };
}

// ---------- BARRA DE FICHAS (encima de la caja de texto) ----------
const fichasUI = (function crearBarraFichas(){
  const estilo = document.createElement('style');
  estilo.textContent = `
    #fichas{position:relative;display:flex;gap:5px;padding:10px 10px 0;background:#12151d}
    .ficha{flex:1;height:11px;border-radius:6px;background:#4a5068;box-shadow:inset 0 0 0 1px #2d3242;transition:box-shadow .3s}
    .ficha i{display:block;height:100%;width:100%;border-radius:6px;background:linear-gradient(#ffe58a,#ffd54a 55%,#eab62c);transition:width .25s ease-out}
    .ficha.llena{box-shadow:0 0 6px 1px rgba(255,213,74,.42);animation:fichaBrillo 2.4s ease-in-out infinite}
    .ficha.nueva{animation:fichaLlena .45s ease-out}
    #fichas.sacudir{animation:fichaSacudir .38s}
    #fichas svg{position:absolute;left:10px;right:10px;top:4px;width:calc(100% - 20px);height:23px;pointer-events:none;overflow:visible;
      filter:drop-shadow(0 0 3px #ffd54a)}
    @keyframes fichaBrillo{50%{box-shadow:0 0 9px 2px rgba(255,213,74,.55)}}
    @keyframes fichaLlena{40%{transform:scaleY(1.6);filter:brightness(1.5)}}
    @keyframes fichaSacudir{20%,60%{transform:translateX(-6px)}40%,80%{transform:translateX(6px)}}`;
  document.head.appendChild(estilo);

  const caja = document.createElement('div');
  caja.id = 'fichas';
  const segmentos = [];
  for(let i = 0; i < INV_TOKEN_CAP; i++){
    const hueco = document.createElement('div'), relleno = document.createElement('i');
    hueco.className = 'ficha llena';
    hueco.appendChild(relleno); caja.appendChild(hueco);
    segmentos.push({hueco, relleno});
  }
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg'), rayo = document.createElementNS(NS, 'path');
  svg.setAttribute('viewBox', '0 0 100 20');
  svg.setAttribute('preserveAspectRatio', 'none');
  for(const [k, v] of [['fill', 'none'], ['stroke', '#fffbe0'], ['stroke-width', '1.8'], ['vector-effect', 'non-scaling-stroke']]) rayo.setAttribute(k, v);
  svg.appendChild(rayo); caja.appendChild(svg);

  const barra = document.getElementById('bar');
  barra.parentNode.insertBefore(caja, barra);
  setTimeout(() => dispatchEvent(new Event('resize')), 0);   // el escenario se hizo un poco más bajo
  return {caja, segmentos, rayo, antes: INV_TOKEN_CAP, reloj: null};
})();

function reiniciarAnimacion(el, clase){
  el.classList.remove(clase); void el.offsetWidth; el.classList.add(clase);
}
function sacudirBarraFichas(){ reiniciarAnimacion(fichasUI.caja, 'sacudir'); }

// rayo pequeño que recorre solo la barra al completarse las 5
function lanzarRayo(){
  let cuadro = 0;
  clearInterval(fichasUI.reloj);
  fichasUI.reloj = setInterval(() => {
    const hasta = Math.min(100, (++cuadro) * 25);
    let d = 'M0 10';
    for(let x = 4; x <= hasta; x += 4) d += ' L' + x + ' ' + rnd(2, 18).toFixed(1);
    fichasUI.rayo.setAttribute('d', cuadro > 9 ? '' : d);
    if(cuadro > 9) clearInterval(fichasUI.reloj);
  }, 50);
}

function pintarFichas(){
  fichasUI.segmentos.forEach((s, i) => {
    const llena = i < invTokens;
    const nivel = llena ? 1 : (i === invTokens ? invRegenAcc / INV_TOKEN_REGEN : 0);
    s.relleno.style.width = (clamp(nivel, 0, 1) * 100).toFixed(1) + '%';
    s.hueco.classList.toggle('llena', llena);
    if(!llena) s.hueco.classList.remove('nueva');
    else if(i >= fichasUI.antes) reiniciarAnimacion(s.hueco, 'nueva');
  });
  if(invTokens === INV_TOKEN_CAP && fichasUI.antes < INV_TOKEN_CAP) lanzarRayo();
  fichasUI.antes = invTokens;
}

function updateInvTokens(dt){
  if(invTokens < INV_TOKEN_CAP){
    invRegenAcc += dt;
    while(invRegenAcc >= INV_TOKEN_REGEN && invTokens < INV_TOKEN_CAP){
      invRegenAcc -= INV_TOKEN_REGEN;
      invTokens++;
    }
  } else {
    invRegenAcc = 0;
  }
}

function spawnEntidad(key, opts){
  const def = (window.ENTIDADES || {})[key];
  if(!def) return false;

  if(typeof window.puedeInvocarEntidad === 'function' && !window.puedeInvocarEntidad(key)){
    return false;
  }

  const yaActiva = ents.some(x => x.key === key);
  if(yaActiva){
    log('⛔ ' + def.nombre + ' ya está en el campo de batalla.');
    return false;
  }

  const bloqueo = bloqueoDeEvento(key);
  if(bloqueo){
    log(bloqueo);
    return false;
  }

  const restante = (entidadCooldowns[key] || 0) - T;
  if(restante > 0){
    log('⏳ Espera ' + restante.toFixed(1) + 's para volver a invocar a ' + def.nombre + '.');
    return false;
  }

  const total = def.count || 1;
  const pad = def.spawnPadding || 35;
  const bias = def.spawnCenterBias || 0;
  let bx, bz;

  if(def.spawnRandomArea){
    let tries = 0;
    do {
      bx = rnd(-A + pad + 18, A - pad - 18);
      bz = rnd(-A + pad + 18, A - pad - 18);
      tries++;
    } while(Math.hypot(bx - npc.x, bz - npc.z) < 52 && tries < 20);
  } else {
    const baseAng = rnd(0, Math.PI * 2);
    const baseDist = rnd(65, 125) * (1 - bias * 0.45);
    bx = clamp(Math.cos(baseAng) * baseDist, -A + pad, A - pad);
    bz = clamp(Math.sin(baseAng) * baseDist, -A + pad, A - pad);
    if(Math.hypot(bx, bz) < 28){
      bx += 32;
      bz += 24;
    }
  }

  const nombresAparecidos = [];
  const krakenOffset = rnd(0, Math.PI * 2);

  for(let i = 0; i < total; i++){
    let ex, ez;
    if(key === 'kraken'){
      const ang = krakenOffset + (i / total) * Math.PI * 2 + rnd(-0.14, 0.14);
      const rad = i % 2 === 0 ? rnd(115, 152) : rnd(76, 112);
      ex = clamp(Math.cos(ang) * rad, -A + pad, A - pad);
      ez = clamp(Math.sin(ang) * rad, -A + pad, A - pad);
    } else if(def.spawnFarFromBoss){
      let tries = 0;
      do {
        ex = rnd(-A + pad, A - pad);
        ez = rnd(-A + pad, A - pad);
        tries++;
      } while(Math.hypot(ex - npc.x, ez - npc.z) < 115 && tries < 16);
    } else if(def.spawnGrid3x3 && total > 1){
      const gx = (i % 3) - 1;
      const gz = (Math.floor(i / 3) % 3) - 1;
      const cell = 22;
      ex = clamp(bx + gx * cell + rnd(-4, 4), -A + pad, A - pad);
      ez = clamp(bz + gz * cell + rnd(-4, 4), -A + pad, A - pad);
      if(Math.hypot(ex - npc.x, ez - npc.z) < 34){
        const a = Math.atan2(ez - npc.z, ex - npc.x) || rnd(0, Math.PI * 2);
        ex = clamp(npc.x + Math.cos(a) * 44, -A + pad, A - pad);
        ez = clamp(npc.z + Math.sin(a) * 44, -A + pad, A - pad);
      }
    } else if(def.fijo){
      ex = rnd(-A + pad, A - pad);
      ez = rnd(-A + pad, A - pad);
    } else if(total > 1){
      const spreadAng = (i / total) * Math.PI * 2;
      const baseR = def.spreadBase || 24;
      const stepR = def.spreadStep || 12;
      const spreadR = baseR + (i % 4) * stepR;
      ex = clamp(bx + Math.cos(spreadAng) * spreadR, -A + 20, A - 20);
      ez = clamp(bz + Math.sin(spreadAng) * spreadR, -A + 20, A - 20);
    } else {
      ex = bx;
      ez = bz;
    }

    const mesh = def.build(opts);
    const nombreReal = (mesh.userData && mesh.userData.subtipoNombre) || def.nombre;
    nombresAparecidos.push(nombreReal);

    const e = {
      key, txt: nombreReal, tipo: def.tipo,
      volador: !!def.volador, fijo: !!def.fijo,
      invulnerable: false, ignoradoPorColoso: false,
      x: ex, z: ez,
      rot: 0, t: 0, cd: 0, atk: 0, busy: false, moving: false, lastPct: 100,
      hp: def.hp || 1, max: def.hp || 1, hpRespaldo: def.hp || 1,
      dmg: def.dmg || 0, rate: def.rate || 1, rng: def.rng || 0, spd: def.spd || 0, r: def.r || 12,
      h: 60, mesh, lab: null
    };
    e.h = (e.mesh.userData && e.mesh.userData.h) || 60;
    e.mesh.position.set(e.x, 0, e.z);
    scene.add(e.mesh);
    if(def.tipo === 'unidad' && !def.sinEtiqueta && total <= 8){
      e.lab = makeLabel(nombreReal + ' 100%');
      e.lab.position.set(e.x, e.h + 16, e.z);
      scene.add(e.lab);
    }
    if(def.init) def.init(e, i, total);
    ents.push(e);
    window.ents = ents;
  }

  // v3.4: notificar al sistema de audio que esta entidad ha sido invocada.
  // audio.js decide internamente si debe activar celestial.mp3.
  try {
    if(window.AUDIO_BGM && typeof window.AUDIO_BGM.onEntitySpawn === 'function'){
      window.AUDIO_BGM.onEntitySpawn(key);
    }
  } catch(err){
    console.error('Error notificando onEntitySpawn a AUDIO_BGM:', err);
  }

  if(key === 'kraken'){
    log('🐙 El Kraken es Invocado y sus tentáculos emergen de las profundidades...');
  } else if(total > 1){
    log(`✨ Apareció una horda de ${total} ${def.nombre}s`);
  } else {
    log('✨ Apareció: ' + nombresAparecidos[0]);
  }
  return true;
}
window.spawnEntidad = spawnEntidad;
// =====================================================================
//  EL COLOSO — juego (three.js) en modo 100% local — PARTE 2/2
// =====================================================================
function updateEnts(dt){
  for(const e of [...ents]){
    const def = (window.ENTIDADES || {})[e.key];
    e.t += dt; e.cd -= dt; e.atk -= dt; e.busy = false; e.moving = false;
    const oculto = esEstadoOculto(e) || !!e.invulnerable || !!e.ignoradoPorColoso;

    if(oculto && typeof e.hpRespaldo === 'number' && e.hp < e.hpRespaldo){
      e.hp = e.hpRespaldo;
    }

    if(!oculto && e.tipo === 'unidad' && !e.volador && !e.fijo && e.spd > 0 && !npc.dead && !(def && def.movimientoPropio)){
      const dx = npc.x - e.x, dz = npc.z - e.z, d = Math.hypot(dx, dz);
      e.rot = Math.atan2(dx, dz);
      const reach = e.r + 36 + e.rng;
      if(d > reach){
        e.x += dx / d * e.spd * dt;
        e.z += dz / d * e.spd * dt;
        e.moving = true;
      }
    }

    if(def && def.update) def.update(e, dt);
    if(!ents.includes(e)) continue;

    if(e.estado === 'fase2_cuphead'){
      if(e.lab) e.lab.visible = false;
      continue;
    }

    const ocultoTrasUpdate = esEstadoOculto(e) || !!e.invulnerable || !!e.ignoradoPorColoso;

    if(!ocultoTrasUpdate && e.tipo === 'unidad' && !e.volador && !e.fijo && e.dmg > 0 && !npc.dead){
      const dx = npc.x - e.x, dz = npc.z - e.z, d = Math.hypot(dx, dz);
      const reach = e.r + 36 + e.rng;
      if(!e.busy && d <= reach && e.cd <= 0){
        e.cd = e.rate; e.atk = .25;
        hurtNpc(e.dmg);
        boom(npc.x, 45, npc.z, 26, 0xff7043, .25);
      }
    }
    const margin = (def && def.spawnPadding) ? Math.min(48, def.spawnPadding * 0.6) : 20;
    e.x = clamp(e.x, -A + margin, A - margin);
    e.z = clamp(e.z, -A + margin, A - margin);
    if(!e.volador){
      e.mesh.position.set(e.x, e.atk > 0 ? 6 : 0, e.z);
    } else {
      e.mesh.position.x = e.x;
      e.mesh.position.z = e.z;
    }
    e.mesh.rotation.y = e.rot;
    if(e.lab){
      if(ocultoTrasUpdate){
        e.lab.visible = false;
      } else {
        e.lab.visible = true;
        e.lab.position.set(e.x, e.h + 18, e.z);
      }
    }
  }
}

function reiniciarArena(){
  for(const e of [...ents]) dropEnt(e);
  ents = [];
  window.ents = ents;
  entidadCooldowns = {};
  ultimoEvento = null;      // al reiniciar se borran las esperas de evento
  npc.x = COLOSO_CFG.startX;
  npc.z = COLOSO_CFG.startZ;
  npc.face = Math.PI;
  npc.rot = Math.PI;
  npc.pose = 'idle';
  npc.poseT = 0;
  npc.shield = 0;
  npc.rest = 0;
  npc.hitTimer = 0;
  npc.regenTick = 0;
  npc.cd = {pisoton: 0, laser: 0, escudo: 0};
  npc.hp = COLOSO_CFG.hpBase;
  npc.max = COLOSO_CFG.hpBase;
  npc.dead = false;
  npc.phase2 = false;
  derrotaMostrada = false;
  bossFill.style.background = 'linear-gradient(#ff8a5b,#e03a3a)';
  syncHpBar();
  if(endOverlay) endOverlay.style.display = 'none';
  badge.textContent = 'LOCAL';
  if(window.AUDIO_BGM){
    window.AUDIO_BGM.play('fase1');
  }
  invTokens = INV_TOKEN_CAP;
  invRegenAcc = 0;
  fichasUI.antes = INV_TOKEN_CAP;
  log('🔄 Arena reiniciada.');
}

const logLines = [];
function log(t){
  logLines.push(t);
  if(logLines.length > 5) logLines.shift();
  logEl.innerHTML = logLines.map(l => '<div>' + l.replace(/</g, '&lt;') + '</div>').join('');
}
function say(text, secs){
  if(!text) return;
  bubble.textContent = text; bubble.style.display = 'block'; npc.bubbleT = secs;
  log('💬 Coloso: ' + text);
}
function placeBubble(dt){
  npc.bubbleT -= dt;
  if(npc.bubbleT <= 0){ bubble.style.display = 'none'; return; }
  const v = new THREE.Vector3(npc.x, 118, npc.z).project(camera);
  bubble.style.left = ((v.x + 1) / 2 * stage.clientWidth) + 'px';
  bubble.style.top = ((1 - v.y) / 2 * stage.clientHeight) + 'px';
}

let busy = false;
async function enviar(){
  const text = inp.value.trim();
  if(!text || busy) return;
  inp.value = '';
  busy = true;
  try{
    log('✍️ ' + text);
    const key = entidadLocal(text);

    if(key){
      const def = window.ENTIDADES && window.ENTIDADES[key];
      const bloqueadoPorInteraccion = (
        typeof window.puedeInvocarEntidad === 'function' &&
        !window.puedeInvocarEntidad(key)
      );

      if(!bloqueadoPorInteraccion){
        const costo = costoFichas(key);
        const consume = tryConsumeInvocacion(costo);
        if(!consume.ok){
          inp.value = text;
          const spec = await interpretarTexto(text);
          const d = await decidirColoso({
            jugador_escribio: text, interpretacion: spec,
            mi_vida_pct: pct(), escudo_activo: npc.shield > 0,
            listo: {pisoton: npc.cd.pisoton <= 0, laser_al_cielo: npc.cd.laser <= 0, escudo: npc.cd.escudo <= 0}
          });
          say(d.dice, 5);
          doAction(d.accion);
          return;
        }

        let subtipo = null;
        if(def && typeof def.resolverSubtipo === 'function'){
          try { subtipo = def.resolverSubtipo(text); } catch(err){ subtipo = null; }
        } else if(typeof resolverSubtipoDeEntidad === 'function'){
          subtipo = resolverSubtipoDeEntidad(key, text);
        }
        const spawned = spawnEntidad(key, subtipo ? {subtipo} : null);

        if(!spawned){
          invTokens = Math.min(INV_TOKEN_CAP, invTokens + costo);   // no se invocó: se devuelven
        }
      }
    }

    const spec = await interpretarTexto(text);
    const d = await decidirColoso({
      jugador_escribio: text, interpretacion: spec,
      mi_vida_pct: pct(), escudo_activo: npc.shield > 0,
      listo: {pisoton: npc.cd.pisoton <= 0, laser_al_cielo: npc.cd.laser <= 0, escudo: npc.cd.escudo <= 0}
    });
    say(d.dice, 5);
    doAction(d.accion);
    badge.textContent = npc.phase2 ? 'FURIOSO' : 'LOCAL';
  } catch(err){
    log('⚠️ Error al procesar comando.');
    console.error(err);
  } finally{
    busy = false;
  }
}
document.getElementById('go').onclick = enviar;
if(restartBtn) restartBtn.onclick = reiniciarArena;
inp.addEventListener('keydown', e => { if(e.key === 'Enter') enviar(); });

let last = performance.now();
function loop(now){
  const dt = Math.min(.05, (now - last) / 1000);
  last = now; T += dt;
  updateInvTokens(dt);
  pintarFichas();
  updateNpc(dt);
  updateEnts(dt);
  syncNpc(dt);
  if(window.AUDIO_BGM){
    window.AUDIO_BGM.syncPhase(!!npc.phase2);
  }

  if(npc.dead && !derrotaMostrada && endOverlay){
    derrotaMostrada = true;
    endOverlay.style.display = 'flex';
  }

  for(const f of fx){
    f.t -= dt;
    try{
      if(f.fn) f.fn(f.mesh, Math.min(1, 1 - f.t / f.life));
    } catch(err){
      console.error('Error en FX:', err);
      f.t = 0;
    }
    if(f.t <= 0){
      scene.remove(f.mesh);
      f.mesh.traverse(obj => {
        if(obj.geometry) obj.geometry.dispose();
        if(obj.material){
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for(const m of mats) m.dispose();
        }
      });
    }
  }
  fx = fx.filter(f => f.t > 0);
  shake = Math.max(0, shake - dt * 1.6);
  camera.position.set(camBase.x + rnd(-1, 1) * shake * 7, camBase.y + rnd(-1, 1) * shake * 7, camBase.z);
  camera.lookAt(0, 0, 0);
  if(!window.CARGA_ACTIVA) renderer.render(scene, camera);
  placeBubble(dt);
  requestAnimationFrame(loop);
}

initColoso();
if(window.AUDIO_BGM){
  window.AUDIO_BGM.init({
    fase1: 'audio/soundtrack1.mp3',
    fase2: 'audio/soundtrack2.mp3',
    volume: 0.35
  });
}
badge.textContent = 'LOCAL';
resize();
requestAnimationFrame(loop);

// Menú de configuración (engranaje). Se carga desde aquí para no tocar index.html.
(function cargarMenu(){
  if(window.MENU_JUEGO || document.getElementById('scriptMenu')) return;
  const sc = document.createElement('script');
  sc.id = 'scriptMenu';
  sc.src = 'menu.js';
  sc.onerror = () => log('⚠️ No se encontró menu.js (debe estar junto a game.js).');
  document.body.appendChild(sc);
})();