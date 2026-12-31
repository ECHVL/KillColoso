// =====================================================================
//  ENTIDAD: TERREMOTO
//
//  • GRIETAS  : fracturas con giros bruscos, escalones y ramas; cada una es
//               una "cinta" 3D con bordes levantados y fondo oscuro (da
//               profundidad) y una veta de lava en el centro.
//  • FORMACIÓN: las grietas NO aparecen de golpe: cada una nace en un punto y
//               avanza por el suelo; las ramas brotan cuando la grieta
//               principal pasa por ahí. Todo termina de formarse
//               SEG_FINAL segundos antes de que acabe el terremoto
//               (dura 7 s → se forman en 6 s).
//  • ARENA    : cubre toda la cuadrícula y NUNCA se sale de ella.
//
//  OJO (por qué se salía antes): game.js coloca el modelo de cada entidad en
//  su posición (e.x, e.z). Como las grietas están calculadas en coordenadas
//  del mundo, el terremoto debe quedarse anclado en el centro (0, 0).
// =====================================================================
window.ENTIDADES = window.ENTIDADES || {};

window.ENTIDADES.terremoto = {
  nombre: 'Terremoto',
  alias: [
    'terremoto', 'sismo', 'temblor', 'earthquake',
    'temblor de tierra', 'sacudida', 'falla geologica', 'falla geológica'
  ],
  descripcion: 'terremoto: grietas profundas con giros bruscos que se abren poco a poco por toda la arena y bajan la vida del Coloso',
  tipo: 'fenomeno', DANO_POR_SEG: 55,

  // ---------- ajustes ----------
  DUR_MIN: 6.5, DUR_MAX: 9.0,     // duración del terremoto (segundos)
  SEG_FINAL: 1.0,                 // las grietas terminan de formarse este tiempo antes del final
  GRIETAS_PRINCIPALES: 7,         // fracturas largas (además salen ramas y rellenos)

  build: buildTerremoto,

  init(e){
    e.x = 0; e.z = 0;                                   // anclado al centro: las grietas ya están en coordenadas del mundo
    e.mesh.position.set(0, 0, 0);
    e.dur = rnd(this.DUR_MIN, this.DUR_MAX);
    e.formDur = Math.max(1.5, e.dur - this.SEG_FINAL);
    tPlanificar(e.mesh.userData, e.formDur);
    e.pulsePrev = -1; e.polvoCd = 0.15;
    log('🫨 ¡Un fuerte terremoto invade la arena!'
  )},

  update(e, dt){
    e.x = 0; e.z = 0;
    const ud = e.mesh.userData, left = e.dur - e.t;
    const fade = clamp(left / 0.85, 0, 1);
    const env = Math.sin(clamp(e.t / e.dur, 0, 1) * Math.PI);

    if(left > 0){
      shake = Math.max(shake, 0.38 + env * 0.42);
      if(!npc.dead) hurtNpc(this.DANO_POR_SEG * dt, true);
      if(npc.mesh) npc.mesh.rotation.z = Math.sin(e.t * 46) * 0.03 * env;        // el Coloso se tambalea
    }

    // cada grieta avanza por el suelo en su propia ventana de tiempo
    let activas = 0, polvos = 0;
    for(const c of ud.grietas){
      const u = clamp((e.t - c.t0) / c.D, 0, 1);
      if(u <= 0) continue;
      const sF = c.S * (1 - Math.pow(1 - u, 1.7));              // arranca rápido y frena al final
      if(!c.iniciada){
        c.iniciada = true;
        if(!c.rama){ ring(c.pts[0].x, c.pts[0].z, 38, 0xe08a3c); shake = Math.max(shake, 0.75); }
        tPolvo(c.pts[0].x, c.pts[0].z);
      }
      if(u < 1 || !c.rib.completa){
        c.rib.setReveal(sF);
        c.lava.setReveal(sF - 2.5);
      }
      if(u < 1){
        activas++;
        c.polvoT -= dt;
        if(c.polvoT <= 0 && polvos < 4){
          c.polvoT = rnd(0.09, 0.17); polvos++;
          const p = c.rib.puntoEn(sF);
          tPolvo(p.x, p.z);
        }
      }
    }

    // pulsos de aviso donde se está abriendo el suelo
    const pulse = Math.floor(e.t * 1.8);
    if(left > 0 && pulse !== e.pulsePrev && activas){
      e.pulsePrev = pulse;
      const vivas = ud.grietas.filter(c => c.iniciada && e.t < c.t0 + c.D);
      if(vivas.length){
        const c = vivas[Math.floor(rnd(0, vivas.length))], p = c.rib.puntoEn(c.S * (1 - Math.pow(1 - clamp((e.t - c.t0) / c.D, 0, 1), 1.7)));
        ring(p.x, p.z, rnd(22, 36), 0xe08a3c);
      }
    }

    // piedras que saltan cuando la grieta pasa a su lado
    const fin = clamp((e.dur - e.t) / 1.0, 0.01, 1);
    for(const r of ud.piedras){
      const c = ud.grietas[r.g];
      const sF = c.S * (1 - Math.pow(1 - clamp((e.t - c.t0) / c.D, 0, 1), 1.7));
      if(r.t0 === null && sF >= r.s) r.t0 = e.t;
      if(r.t0 !== null){
        const k = (e.t - r.t0) / 0.7;
        r.m.visible = true;
        r.m.position.y = r.baseY + (k < 1 ? Math.sin(k * Math.PI) * r.salto : 0);
        if(k < 1){ r.m.rotation.x += dt * r.rx; r.m.rotation.z += dt * r.rz; }
        r.m.scale.setScalar(r.esc * fin);
      }
    }

    // la lava se enfría al terminar de formarse y todo se desvanece al final
    const enfria = 1 - 0.55 * clamp((e.t - e.formDur) / Math.max(0.2, e.dur - e.formDur), 0, 1);
    ud.matCinta.opacity = fade;
    ud.matLava.opacity = fade * enfria * (0.6 + 0.22 * Math.sin(e.t * 9.5));

    if(left <= 0){
      if(npc.mesh) npc.mesh.rotation.z = 0;
      dropEnt(e);
      if(!npc.dead) log('🫨 El terremoto ha terminado...'
    )}
  },

  onDestroy(e){
    if(npc.mesh) npc.mesh.rotation.z = 0;
    e.mesh.traverse(o => {
      if(o.geometry) o.geometry.dispose();
      if(o.material) o.material.dispose();
    });
  },

  info(e){ return 'termina en ' + Math.max(0, e.dur - e.t).toFixed(0) + ' s'; }
};

// =====================================================================
//  LÍMITES DE LA ARENA
// =====================================================================
// Las líneas centrales de las grietas se quedan a LIM del centro. Con el borde
// levantado (hasta ~8 unidades) todo queda dentro de la cuadrícula (±180).
function tLim(){
  const mitad = (window.ARENA && typeof window.ARENA.mitad === 'number') ? window.ARENA.mitad : 180;
  return Math.min(166, mitad - 14);
}

// Recorte Liang-Barsky: la parte del segmento que queda dentro de [-lim, lim]
function tClip(x1, z1, x2, z2, lim){
  let t0 = 0, t1 = 1;
  const dx = x2 - x1, dz = z2 - z1;
  const p = [-dx, dx, -dz, dz], q = [x1 + lim, lim - x1, z1 + lim, lim - z1];
  for(let i = 0; i < 4; i++){
    if(p[i] === 0){ if(q[i] < 0) return null; }
    else {
      const r = q[i] / p[i];
      if(p[i] < 0){ if(r > t1) return null; if(r > t0) t0 = r; }
      else { if(r < t0) return null; if(r < t1) t1 = r; }
    }
  }
  if(t0 >= t1) return null;
  return {x2: x1 + dx * t1, z2: z1 + dz * t1};
}

function tAng(a){ return Math.atan2(Math.sin(a), Math.cos(a)); }

// =====================================================================
//  GENERADOR DE FRACTURAS (giros bruscos, escalones y ramas)
// =====================================================================
function tTrazar(x0, z0, ang0, largo, w0, wFin, lim, ramasMax){
  const pts = [{x: x0, z: z0}], marcas = [];
  let x = x0, z = z0, ang = ang0, rec = 0, signo = Math.random() < 0.5 ? 1 : -1, guard = 0;
  while(rec < largo && guard++ < 70){
    const len = Math.random() < 0.3 ? rnd(7, 14) : rnd(14, 30);          // tramos cortos y largos mezclados
    const clip = tClip(x, z, x + Math.cos(ang) * len, z + Math.sin(ang) * len, lim);
    if(!clip) break;
    const llego = Math.hypot(clip.x2 - x, clip.z2 - z);
    if(llego < 2) break;
    x = clip.x2; z = clip.z2; rec += llego; pts.push({x, z});
    if(llego < len - 0.5) break;                                          // chocó con el borde: la grieta muere en el muro

    if(Math.random() < 0.2){                                              // escalón: la falla se desplaza de lado
      const perp = ang + (Math.random() < 0.5 ? 1 : -1) * Math.PI / 2, sl = rnd(4, 8);
      const j = tClip(x, z, x + Math.cos(perp) * sl, z + Math.sin(perp) * sl, lim);
      if(j && Math.hypot(j.x2 - x, j.z2 - z) > 2){ x = j.x2; z = j.z2; pts.push({x, z}); }
    } else {                                                              // quiebre brusco de 30° a 70°
      let d = rnd(0.5, 1.25) * (Math.random() < 0.72 ? -signo : signo);
      if(Math.abs(tAng(ang + d - ang0)) > 1.5) d = -d;                    // que no se enrosque sobre sí misma
      signo = d > 0 ? 1 : -1; ang += d;
    }
    if(ramasMax > 0 && rec > 22 && rec < largo - 26 && Math.random() < 0.3){
      marcas.push({idx: pts.length - 1, ang: ang + (Math.random() < 0.5 ? 1 : -1) * rnd(0.7, 1.4), largo: rnd(34, 70)});
      ramasMax--;
    }
  }
  const cum = [0];
  for(let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
  const S = cum[cum.length - 1];
  const ws = pts.map((p, i) => Math.max(0.5, (w0 + (wFin - w0) * Math.pow(cum[i] / Math.max(S, 1), 0.85)) * rnd(0.88, 1.12)));
  ws[ws.length - 1] = Math.max(0.35, wFin * 0.35);                        // la punta termina afilada
  if(Math.max(Math.abs(x0), Math.abs(z0)) < lim - 1){                     // nace en medio del campo: empieza afilada
    ws[0] = Math.max(0.4, ws[0] * 0.35);
    if(ws.length > 2) ws[1] = Math.max(0.6, ws[1] * 0.75);
  }
  return {pts, ws, S, cum, ramas: marcas.map(m => ({x: pts[m.idx].x, z: pts[m.idx].z, ang: m.ang, largo: m.largo, sPadre: cum[m.idx]}))};
}

// =====================================================================
//  CINTA 3D: una tira que sigue la grieta, con perfil (bordes, pared, fondo)
// =====================================================================
function tCinta(pts, ws, perfil, colores, material, yEsc, relieve, yOff){
  const N = pts.length, J = perfil.length;
  const s = [0];
  for(let i = 1; i < N; i++) s.push(s[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
  const base = new Float32Array(N * J * 3), col = new Float32Array(N * J * 3);
  for(let i = 0; i < N; i++){
    const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[Math.min(N - 1, i + 1)];
    let d1x = b.x - a.x, d1z = b.z - a.z, d2x = c.x - b.x, d2z = c.z - b.z;
    let l1 = Math.hypot(d1x, d1z), l2 = Math.hypot(d2x, d2z);
    if(l1 < 1e-6){ d1x = d2x; d1z = d2z; l1 = l2 || 1; }
    if(l2 < 1e-6){ d2x = d1x; d2z = d1z; l2 = l1 || 1; }
    d1x /= l1; d1z /= l1; d2x /= l2; d2z /= l2;
    let mx = -(d1z + d2z), mz = d1x + d2x;
    const ml = Math.hypot(mx, mz) || 1; mx /= ml; mz /= ml;
    const dot = mx * (-d2z) + mz * d2x;
    const inglete = Math.min(2.0, 1 / Math.max(0.5, dot));               // esquinas filosas sin picos exagerados
    const ys = clamp(ws[i] / 2.6, 0.5, 1.15) * yEsc;
    const luz = 0.9 + Math.random() * 0.2;
    for(let j = 0; j < J; j++){
      const off = perfil[j][0] * ws[i] * inglete;
      let y = 0.35 + (perfil[j][1] - 0.35) * ys + yOff;                    // el fondo siempre queda sobre las líneas de la cuadrícula
      let lado = off;
      if(relieve && perfil[j][1] > 1){ y = 0.35 + (perfil[j][1] * rnd(0.75, 1.2) - 0.35) * ys + yOff; lado += rnd(-0.12, 0.12) * ws[i]; }   // tierra rota e irregular
      const k = (i * J + j) * 3;
      base[k] = b.x + mx * lado; base[k + 1] = y; base[k + 2] = b.z + mz * lado;
      const c3 = colores[j];
      col[k] = ((c3 >> 16) & 255) / 255 * luz; col[k + 1] = ((c3 >> 8) & 255) / 255 * luz; col[k + 2] = (c3 & 255) / 255 * luz;
    }
  }
  const idx = [];
  for(let i = 0; i < N - 1; i++) for(let j = 0; j < J - 1; j++){
    const a = i * J + j, b2 = a + 1, c = (i + 1) * J + j, d = c + 1;
    idx.push(a, c, b2, b2, c, d);
  }
  const pos = new Float32Array(base);
  const geo = new THREE.BufferGeometry();
  const attr = new THREE.BufferAttribute(pos, 3);
  attr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', attr);
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false; mesh.visible = false;

  const r = {mesh, completa: false, s, k: -1};
  const copiar = i => { for(let j = 0; j < J * 3; j++) pos[i * J * 3 + j] = base[i * J * 3 + j]; };
  r.setReveal = function(sF){
    if(sF <= 0){ mesh.visible = false; return; }
    mesh.visible = true;
    const S = s[N - 1];
    if(sF >= S){
      if(!r.completa){ for(let i = 0; i < N; i++) copiar(i); r.completa = true; attr.needsUpdate = true; }
      return;
    }
    let k = Math.max(0, r.k);
    while(k < N - 2 && s[k + 1] <= sF) k++;
    for(let i = Math.max(0, r.k); i <= k; i++) copiar(i);
    r.k = k;
    const f = (sF - s[k]) / Math.max(1e-6, s[k + 1] - s[k]);
    for(let j = 0; j < J * 3; j++){
      const v = base[k * J * 3 + j] * (1 - f) + base[(k + 1) * J * 3 + j] * f;
      for(let i = k + 1; i < N; i++) pos[i * J * 3 + j] = v;              // lo que falta por abrir queda "plegado" en la punta
    }
    attr.needsUpdate = true;
  };
  r.puntoEn = function(sF){
    let k = 0;
    while(k < N - 2 && s[k + 1] <= sF) k++;
    const f = clamp((sF - s[k]) / Math.max(1e-6, s[k + 1] - s[k]), 0, 1);
    return {x: pts[k].x * (1 - f) + pts[k + 1].x * f, z: pts[k].z * (1 - f) + pts[k + 1].z * f};
  };
  return r;
}

// perfil de la grieta: [distancia al centro (en anchos), altura] — bordes levantados, pared y fondo
const T_PERFIL = [
  [-1.9, 0.35], [-1.5, 1.5], [-1.1, 2.8], [-0.85, 1.4], [-0.55, 0.3],
  [0.55, 0.3], [0.85, 1.4], [1.1, 2.8], [1.5, 1.5], [1.9, 0.35]
];
const T_COLORES = [0x3b2b1c, 0x6f553a, 0x9b7b53, 0x4a3623, 0x120b06, 0x030201, 0x4a3623, 0x9b7b53, 0x6f553a, 0x3b2b1c];
const T_PERFIL_LAVA = [[-0.3, 0.55], [0, 0.7], [0.3, 0.55]];
const T_COLORES_LAVA = [0xff5a10, 0xffc04a, 0xff5a10];

// =====================================================================
//  CONSTRUCCIÓN: red de grietas que cubre toda la arena
// =====================================================================
function buildTerremoto(){
  const g = new THREE.Group(), lim = tLim();
  const matCinta = new THREE.MeshStandardMaterial({vertexColors: true, flatShading: true, roughness: 1, metalness: 0, side: THREE.DoubleSide, transparent: true, opacity: 1});
  const matLava = new THREE.MeshBasicMaterial({color: 0xffffff, vertexColors: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide});
  const lista = [];

  const agregar = (x, z, ang, largo, w0, wFin, rama, padre, sPadre, ramasMax) => {
    const f = tTrazar(x, z, ang, largo, w0, wFin, lim, ramasMax);
    if(f.pts.length < 3) return -1;
    lista.push({pts: f.pts, ws: f.ws, S: f.S, rama, padre, sPadre});
    const mi = lista.length - 1;
    f.ramas.forEach(r => agregar(r.x, r.z, r.ang, r.largo, w0 * 0.55, 0.5, true, mi, r.sPadre, 0));
    return mi;
  };

  // 1) fracturas largas. Cuatro nacen en los muros (una por lado) y apuntan a puntos distintos
  //    del interior para no amontonarse; las demás nacen cerca del centro y se abren en abanico.
  const L = lim, P = Math.PI;
  const haciaDentro = (x, z) => Math.atan2(rnd(-0.55, 0.55) * L - z, rnd(-0.55, 0.55) * L - x) + rnd(-0.15, 0.15);
  const lados = [
    {x: -L, z: rnd(-L * 0.85, L * 0.85)}, {x: L, z: rnd(-L * 0.85, L * 0.85)},
    {x: rnd(-L * 0.85, L * 0.85), z: -L}, {x: rnd(-L * 0.85, L * 0.85), z: L}
  ];
  const nMain = window.ENTIDADES.terremoto.GRIETAS_PRINCIPALES;
  const nMuro = Math.min(4, nMain);
  for(let i = 0; i < nMuro; i++){
    const sd = lados[i];
    agregar(sd.x, sd.z, haciaDentro(sd.x, sd.z), rnd(210, 270), rnd(2.7, 3.3), 1.3, false, null, 0, 2);
  }
  const nCentro = nMain - nMuro, base = rnd(0, P * 2);
  for(let i = 0; i < nCentro; i++){
    const ang = base + (i / Math.max(1, nCentro)) * P * 2 + rnd(-0.3, 0.3);
    agregar(rnd(-22, 22), rnd(-22, 22), ang, rnd(150, 210), rnd(2.5, 3.1), 1.2, false, null, 0, 2);
  }

  // 2) rellenos: si alguna zona de la arena quedó sin grietas, nace una ahí
  for(let intento = 0; intento < 3; intento++){
    const vacias = tZonasVacias(lista, lim);
    if(!vacias.length) break;
    for(const z of vacias) agregar(z.x, z.z, rnd(0, P * 2), rnd(80, 130), rnd(2.2, 2.8), 1.1, false, null, 0, 1);
  }

  // 3) cintas 3D, rocas y anclas
  const grietas = [], piedras = [];
  lista.forEach((c, gi) => {
    const yOff = (gi % 8) * 0.045;                                          // evita que dos grietas que se cruzan parpadeen
    const rib = tCinta(c.pts, c.ws, T_PERFIL, T_COLORES, matCinta, 1, true, yOff);
    const lava = tCinta(c.pts, c.ws, T_PERFIL_LAVA, T_COLORES_LAVA, matLava, 1, false, yOff);
    g.add(rib.mesh, lava.mesh);
    grietas.push({pts: c.pts, ws: c.ws, S: c.S, rama: c.rama, padre: c.padre, sPadre: c.sPadre, rib, lava, t0: 0, D: 1, iniciada: false, polvoT: 0});
    // rocas a los lados de la grieta
    let sRoca = rnd(14, 26);
    while(sRoca < c.S - 8 && piedras.length < 34){
      const pt = rib.puntoEn(sRoca);
      const lado = Math.random() < 0.5 ? 1 : -1, r = rnd(1.8, 3.6), off = lado * rnd(5, 8.5);
      const rx = pt.x + off * Math.random(), rz = pt.z + off * Math.random();
      if(Math.abs(rx) < lim + 4 && Math.abs(rz) < lim + 4){
        const rock = part(new THREE.DodecahedronGeometry(r, 0), 0x5c4938, rx, r * 0.5, rz);
        rock.scale.set(1.2, 0.7, 1); rock.visible = false;
        g.add(rock);
        piedras.push({m: rock, g: gi, s: sRoca, t0: null, baseY: r * 0.5, salto: rnd(5, 11), rx: rnd(-3, 3), rz: rnd(-3, 3), esc: 1});
      }
      sRoca += rnd(30, 52);
    }
  });

  g.userData = {grietas, piedras, matCinta, matLava, h: 0};
  return g;
}

// zonas de una cuadrícula 6×6 que ninguna grieta atraviesa
function tZonasVacias(lista, lim){
  const n = 6, cel = (lim * 2) / n, cont = new Array(n * n).fill(0);
  for(const c of lista){
    for(let i = 1; i < c.pts.length; i++){
      const a = c.pts[i - 1], b = c.pts[i], len = Math.hypot(b.x - a.x, b.z - a.z), pasos = Math.max(1, Math.ceil(len / 4));
      for(let k = 0; k <= pasos; k++){
        const x = a.x + (b.x - a.x) * k / pasos, z = a.z + (b.z - a.z) * k / pasos;
        const ci = clamp(Math.floor((x + lim) / cel), 0, n - 1), cj = clamp(Math.floor((z + lim) / cel), 0, n - 1);
        cont[cj * n + ci]++;
      }
    }
  }
  const vacias = [];
  for(let j = 0; j < n; j++) for(let i = 0; i < n; i++){
    if(cont[j * n + i] < 3) vacias.push({x: -lim + (i + rnd(0.25, 0.75)) * cel, z: -lim + (j + rnd(0.25, 0.75)) * cel});
  }
  return vacias;
}

// =====================================================================
//  HORARIO: cuándo empieza cada grieta y cuánto tarda en abrirse
// =====================================================================
function tPlanificar(ud, W){
  const gs = ud.grietas;
  const mains = gs.filter(c => !c.rama && c.padre === null);
  mains.forEach((c, i) => {                          // las fracturas largas nacen escalonadas, una tras otra
    c.t0 = Math.max(0, (i / Math.max(1, mains.length - 1)) * W * 0.42 + rnd(-0.03, 0.03) * W);
    c.D = clamp(c.S / rnd(48, 70), 0.9, 0.6 * W);
  });
  // las ramas brotan cuando la grieta madre pasa por su punto de unión
  const inv = f => 1 - Math.pow(1 - clamp(f, 0, 1), 1 / 1.7);
  gs.forEach(c => {
    if(c.padre !== null){
      const p = gs[c.padre];
      c.t0 = p.t0 + p.D * inv(c.sPadre / Math.max(p.S, 1));
      c.D = rnd(0.14, 0.26) * W;
    }
  });
  let fin = 0;
  gs.forEach(c => { c.D = Math.max(0.6, c.D); fin = Math.max(fin, c.t0 + c.D); });
  const f = W / fin;                                   // la última grieta termina justo al acabar la formación
  gs.forEach(c => { c.t0 *= f; c.D *= f; });
}

function tPolvo(x, z){
  const lim = tLim() + 4;
  if(Math.abs(x) > lim || Math.abs(z) > lim) return;
  const m = new THREE.Mesh(
    new THREE.DodecahedronGeometry(rnd(3.5, 6.5), 0),
    new THREE.MeshBasicMaterial({color: 0xc9b498, transparent: true, opacity: 0.42, depthWrite: false})
  );
  m.position.set(x, 3, z);
  addFx(m, 0.8, (obj, t) => {
    obj.position.y = 3 + t * 18;
    obj.scale.setScalar(1 + t * 1.4);
    obj.material.opacity = 0.42 * (1 - t);
  });
}
