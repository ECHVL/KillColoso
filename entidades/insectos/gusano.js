// =====================================================================
//  ENTIDAD: GUSANO / LOMBRIZ / ANÉLIDO (200 u)
//  Cuerpo continuo que sigue el rastro 3D de la cabeza (por eso sale de
//  verdad del agujero), con ondas peristálticas. 2 ataques: cabezazo y
//  barrido. Al morir se retuerce 3 s, se queda quieto 1 s y se hunde.
//  Compatible con Three.js r128.
// =====================================================================
window.ENTIDADES = window.ENTIDADES || {};

const GU_LARGO = 440, GU_RADIO = 9, GU_VEL = 40;
const GU_ORBITA = 64;                        // distancia a la que rodea al Coloso
const GU_MURO = 30;                          // margen de la cabeza con los muros
const GU_BROTE = 0.9, GU_SALIDA = 100;       // s rompiendo el suelo / velocidad al salir
const GU_ANILLOS = 210, GU_LADOS = 11;       // resolución del cuerpo
const GU_RETUERCE = 3, GU_QUIETO = 1, GU_HUNDE = 2;
const guS = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const guLim = (v, m = 4) => clamp(v, -A + m, A - m);
const GU_C = {};
const guG = (k, f) => GU_C[k] || (GU_C[k] = f());
const guM = c => guG('m' + c, () => new THREE.MeshLambertMaterial({color: c, flatShading: true}));

// ---------- cuerpo ----------
function guCuerpo(){
  const N = GU_ANILLOS, K = GU_LADOS, pos = new Float32Array((N * K + 2) * 3), col = new Float32Array((N * K + 2) * 3), idx = [];
  const c = new THREE.Color(), pintar = (v, hex) => { c.set(hex); col.set([c.r, c.g, c.b], v * 3); };
  for(let i = 0; i < N; i++){
    const u = i / (N - 1);
    for(let j = 0; j < K; j++){
      const panza = Math.sin(j / K * 6.283) < -0.5;
      let hex = i % 3 === 0 ? 0x8a2f25 : panza ? 0xd08a6c : u < 0.12 ? 0x9e3326 : u > 0.62 ? 0xc07a52 : 0xad4838;
      if(u > 0.24 && u < 0.35) hex = i % 3 === 0 ? 0xbf6a4e : 0xd98c68;          // clitelo
      pintar(i * K + j, hex);
      if(i < N - 1){
        const a = i * K + j, b = i * K + (j + 1) % K;
        idx.push(a, a + K, b, b, a + K, b + K);
      }
    }
  }
  const p0 = N * K, p1 = N * K + 1;
  pintar(p0, 0x5a140f); pintar(p1, 0xa8603f);
  for(let j = 0; j < K; j++) idx.push(p0, j, (j + 1) % K, p1, (N - 1) * K + (j + 1) % K, (N - 1) * K + j);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(idx);
  const mat = new THREE.MeshStandardMaterial({vertexColors: true, flatShading: true, roughness: 0.35, metalness: 0.05, side: THREE.DoubleSide});
  const malla = new THREE.Mesh(geo, mat);
  malla.frustumCulled = false; malla.castShadow = true;
  const grupo = new THREE.Group(); grupo.add(malla);
  // terrones pegados a la piel
  const tierra = [];
  for(let i = 0; i < 70; i++){
    const t = new THREE.Mesh(guG('terron', () => new THREE.DodecahedronGeometry(1, 0)), guM(i % 2 ? 0x3b2515 : 0x5a3b22));
    const e = rnd(0.7, 1.8); t.scale.set(e, e * 0.6, e); t.rotation.set(rnd(0, 3), rnd(0, 3), 0);
    grupo.add(t); tierra.push({t, i: Math.floor(rnd(4, N - 3)), a: rnd(0.1, 3.0)});
  }
  scene.add(grupo);
  return {grupo, geo, mat, pos, tierra};
}

// punto del rastro a distancia d desde la cabeza
function guEnRastro(R, d, cursor){
  while(cursor.i < R.length - 2){
    const a = R[cursor.i], b = R[cursor.i + 1], L = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
    if(cursor.s + L >= d) break;
    cursor.s += L; cursor.i++;
  }
  const a = R[cursor.i], b = R[cursor.i + 1] || a, L = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) || 1, k = clamp((d - cursor.s) / L, 0, 1);
  return {x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k};
}

// o: {t, mover, golpe, prep, tipo, muerte, baja}
function guDibujar(G, R, o){
  const N = GU_ANILLOS, K = GU_LADOS, paso = GU_LARGO / (N - 1), C = [], cur = {i: 0, s: 0};
  for(let i = 0; i < N; i++){
    const u = i / (N - 1), onda = Math.sin(o.t * 6 - i * 0.2);
    const p = guEnRastro(R, Math.max(0, i * paso + onda * 2.8 * o.mover), cur);
    const h = R[0], frente = Math.max(0, 1 - u * GU_LARGO / 75);              // tramo delantero que ataca
    const fx0 = Math.sin(o.rumbo), fz0 = Math.cos(o.rumbo);
    let lado = 0, adelante = 0, sube = 0;
    if(o.tipo === 0){                                                 // se alza y cae de cabeza
      sube = (o.prep * 30 + o.golpe * 6) * frente * frente;
      adelante = (o.golpe * 20 - o.prep * 10) * frente;
    } else {                                                          // barrido lateral
      lado = (o.golpe * 2 - o.prep) * 24 * frente;
      sube = (o.prep + o.golpe) * 7 * frente;
      adelante = o.golpe * 8 * frente;
    }
    if(o.muerte > 0){
      lado += (Math.sin(o.t * 9 + i * 0.16) * 15 + Math.sin(o.t * 14 - i * 0.37) * 6) * o.muerte;
      sube += Math.max(0, Math.sin(o.t * 7 + i * 0.12)) * 13 * o.muerte;
    }
    p.x = guLim(p.x + fz0 * lado + fx0 * adelante, 10); p.z = guLim(p.z - fx0 * lado + fz0 * adelante, 10);
    p.y += sube - o.baja;
    // grosor: punta, clitelo, cola y peristalsis
    let r = GU_RADIO * Math.min(1, 0.32 + u * 11) * (u > 0.7 ? 1 - (u - 0.7) * 2 : 1);
    if(u > 0.24 && u < 0.35) r *= 1.14;
    r *= 1 + Math.sin(o.t * 6 - i * 0.2 + 1.6) * 0.11 * o.mover + Math.sin(o.t * 11 + i * 0.5) * 0.2 * o.muerte;
    if(i % 3 === 0) r *= 0.9;                                        // anillos marcados
    p.r = r; C.push(p);
  }
  let sx = 1, sz = 0;
  const marcos = C.map((p, i) => {
    const a = C[Math.max(0, i - 1)], b = C[Math.min(N - 1, i + 1)];
    let tx = a.x - b.x, ty = a.y - b.y, tz = a.z - b.z; const L = Math.hypot(tx, ty, tz) || 1; tx /= L; ty /= L; tz /= L;
    const h = Math.hypot(tz, tx);
    if(h > 0.2){ sx = tz / h; sz = -tx / h; }                        // en vertical conserva el anterior
    let ux = ty * sz, uy = tz * sx - tx * sz, uz = -ty * sx; const M = Math.hypot(ux, uy, uz) || 1;
    return {sx, sz, ux: ux / M, uy: uy / M, uz: uz / M, tx, ty, tz};
  });
  C.forEach((p, i) => {
    const m = marcos[i];
    for(let j = 0; j < K; j++){
      const a = j / K * 6.283, c = Math.cos(a) * p.r, s = Math.sin(a) * p.r * 0.9;
      G.pos.set([p.x + m.sx * c + m.ux * s, p.y + m.uy * s, p.z + m.sz * c + m.uz * s], (i * K + j) * 3);
    }
  });
  const a = C[0], z = C[N - 1], ma = marcos[0], mz = marcos[N - 1];
  G.pos.set([a.x + ma.tx * a.r * 0.9, a.y + ma.ty * a.r * 0.9, a.z + ma.tz * a.r * 0.9], N * K * 3);
  G.pos.set([z.x - mz.tx * z.r * 2, z.y - mz.ty * z.r * 2, z.z - mz.tz * z.r * 2], (N * K + 1) * 3);
  G.geo.attributes.position.needsUpdate = true;
  G.geo.computeVertexNormals();
  for(const q of G.tierra){
    const p = C[q.i], m = marcos[q.i], c = Math.cos(q.a) * p.r, s = Math.sin(q.a) * p.r * 0.9;
    q.t.position.set(p.x + m.sx * c + m.ux * s, p.y + m.uy * s, p.z + m.sz * c + m.uz * s);
  }
  return C;
}

// ---------- agujero con profundidad y borde de tierra ----------
function guAgujero(x, z){
  const g = new THREE.Group(); g.position.set(x, 0, z);
  const geo = new THREE.LatheGeometry([[0.1, 0.25], [6, 0.5], [9.5, 1.2], [11.5, 3], [13, 5.2], [15.5, 3.6], [19, 0.2]].map(v => new THREE.Vector2(v[0], v[1])), 18);
  const colores = [0x000000, 0x0a0503, 0x1c0f08, 0x3a2313, 0x76502f, 0x634128, 0x52371f].map(h => new THREE.Color(h));
  const col = new Float32Array(geo.attributes.position.count * 3);
  for(let i = 0; i < geo.attributes.position.count; i++){ const c = colores[i % 7]; col.set([c.r, c.g, c.b], i * 3); }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.MeshBasicMaterial({vertexColors: true, side: THREE.DoubleSide});
  g.add(new THREE.Mesh(geo, mat));
  for(let i = 0; i < 20; i++){
    const a = i * 0.33 + rnd(-0.1, 0.1), r = rnd(13, 20), e = rnd(1.4, 3.6);
    const t = new THREE.Mesh(guG('terron', () => new THREE.DodecahedronGeometry(1, 0)), guM(i % 2 ? 0x5a3b22 : 0x7a5536));
    t.position.set(Math.cos(a) * r, e * 0.55 + (r < 16 ? 2.5 : 0), Math.sin(a) * r); t.scale.set(e, e * 0.75, e); t.rotation.set(rnd(0, 3), rnd(0, 3), 0); g.add(t);
  }
  // montículo que se hincha, con grietas
  const borde = g.children[0], terrones = g.children.slice(1).map((t, i) => ({t, x: t.position.x, y: t.position.y, z: t.position.z, alto: rnd(18, 45), e: t.scale.x, i}));
  const monte = new THREE.Mesh(guG('monte', () => new THREE.SphereGeometry(1, 12, 5, 0, Math.PI * 2, 0, Math.PI / 2)), guM(0x6e4a2c));
  g.add(monte);
  const grietas = [];
  for(let i = 0; i < 9; i++){
    const a = i * 0.7 + rnd(-0.2, 0.2), giro = new THREE.Group(), raya = new THREE.Mesh(guG('grieta', () => new THREE.BoxGeometry(1, 0.5, 1.6)), guM(0x24150a));
    giro.rotation.y = a; raya.position.y = 0.3; giro.add(raya); g.add(giro); grietas.push({raya, largo: rnd(14, 30)});
  }
  const VIDA = GU_BROTE + GU_LARGO / GU_SALIDA + 3.5;
  let fin = false;
  addFx(g, VIDA, (o, p) => {
    const t = p * VIDA, hincha = guS(t / GU_BROTE), revienta = guS((t - GU_BROTE) / 0.55), cierra = guS((t - VIDA + 1.5) / 1.5);
    const vibra = t < GU_BROTE ? Math.sin(t * 55) * 0.8 * hincha : 0;
    monte.position.x = vibra;
    monte.scale.set(13 * hincha + 0.01, Math.max(0.01, 8 * hincha * (1 - revienta)), 13 * hincha + 0.01);
    monte.visible = revienta < 0.95;
    for(const q of grietas){ const L = q.largo * hincha * (1 - cierra) + 0.01; q.raya.scale.x = L; q.raya.position.x = L / 2 + 5 * revienta; }
    // el borde se levanta empujado por el gusano
    const rebote = revienta + Math.sin(revienta * Math.PI) * 0.35;
    borde.scale.set(Math.max(0.01, rebote), Math.max(0.01, rebote * (1 - cierra)), Math.max(0.01, rebote));
    const vuelo = clamp((t - GU_BROTE) / 0.8, 0, 1);
    for(const q of terrones){                              // salen volando y caen alrededor
      q.t.visible = t >= GU_BROTE;
      q.t.position.set(q.x * vuelo, q.y * vuelo + Math.sin(vuelo * Math.PI) * q.alto, q.z * vuelo);
      if(vuelo < 1){ q.t.rotation.x += 0.2; q.t.rotation.z += 0.15; }
      q.t.scale.setScalar(Math.max(0.01, q.e * (1 - cierra)));
    }
    if(p >= 1 && !fin){ fin = true; o.visible = false; geo.dispose(); mat.dispose(); }
  });
}

// ---------- partículas ----------
function guParticulas(){
  const N = 260, pos = new Float32Array(N * 3).fill(-999), col = new Float32Array(N * 3), c = new THREE.Color();
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.PointsMaterial({size: 3, vertexColors: true, transparent: true, depthWrite: false});
  const obj = new THREE.Points(geo, mat), L = [];
  obj.frustumCulled = false;
  for(let i = 0; i < N; i++) L.push({vida: 0});
  let sig = 0, antes = 0;
  const S = {fin: false, emitir(n, x, y, z, color, disp, vy, grav, vida){
    c.set(color);
    for(let k = 0; k < n; k++){
      const i = sig++ % N;
      L[i] = {x, y, z, vx: rnd(-disp, disp), vy: vy * rnd(0.4, 1.3), vz: rnd(-disp, disp), grav, vida: vida * rnd(0.6, 1.2)};
      col.set([c.r, c.g, c.b], i * 3);
    }
    geo.attributes.color.needsUpdate = true;
  }};
  addFx(obj, 1e6, (o, p) => {
    const t = p * 1e6, dt = Math.min(0.05, t - antes); antes = t;
    let vivas = 0;
    L.forEach((q, i) => {
      if(q.vida <= 0){ pos[i * 3 + 1] = -999; return; }
      vivas++; q.vida -= dt; q.vy -= q.grav * dt;
      q.x = guLim(q.x + q.vx * dt); q.z = guLim(q.z + q.vz * dt); q.y = Math.max(0.6, q.y + q.vy * dt);
      pos.set([q.x, q.y, q.z], i * 3);
    });
    geo.attributes.position.needsUpdate = true;
    if(S.fin && !vivas){ const f = fx.find(w => w.mesh === o); if(f){ f.t = 0; o.visible = false; geo.dispose(); mat.dispose(); } }
  });
  return S;
}

const guQuitar = G => { scene.remove(G.grupo); G.geo.dispose(); G.mat.dispose(); };

function guMorir(e){
  const G = e.G, R = e.rastro, P = e.fx, VIDA = GU_RETUERCE + GU_QUIETO + GU_HUNDE, rumbo = e.rumbo, t0 = e.t;
  let fin = false, ultimo = null;
  G.mat.emissive.setHex(0);
  addFx(new THREE.Group(), VIDA, (o, p) => {
    if(fin) return;
    const t = p * VIDA, retuerce = t < GU_RETUERCE ? guS(t / 0.25) * (1 - guS((t - GU_RETUERCE + 0.7) / 0.7)) : 0;
    const hunde = guS((t - GU_RETUERCE - GU_QUIETO) / GU_HUNDE);
    const C = guDibujar(G, R, {t: t0 + t, rumbo, mover: 0, golpe: 0, prep: 0, tipo: 1, muerte: retuerce, baja: hunde * 26});
    const q = C[Math.floor(rnd(0, C.length - 0.01))];
    if(retuerce > 0.1){ P.emitir(3, q.x, q.y + 6, q.z, 0xc8d96a, 22, 26, 80, 0.8); P.emitir(1, q.x, q.y, q.z, 0x8f1f18, 14, 20, 80, 0.7); }
    if(hunde > 0 && hunde < 0.95) P.emitir(4, q.x, 1, q.z, Math.random() < 0.5 ? 0x5a3b22 : 0x9a7048, 14, 24, 70, 0.9);
    if(p >= 1){ fin = true; P.fin = true; guQuitar(G); }
  });
}

window.ENTIDADES.gusano = {
  nombre: 'Gusano',
  alias: ['gusano', 'gusanos', 'lombriz', 'lombrices', 'anelido', 'anélido', 'anelidos', 'anélidos', 'worm'],
  descripcion: 'lombriz gigante que rompe el suelo',
  tipo: 'unidad', count: 1, sinEtiqueta: false, movimientoPropio: true, spawnPadding: 60,
  hp: 1500, dmg: 65, rate: 1, rng: 24, spd: GU_VEL, r: 14,
  build(){ const g = new THREE.Group(); g.userData = {h: 30}; return g; },

  init(e){
    e.x = guLim(e.x, 60); e.z = guLim(e.z, 60); e.origen = {x: e.x, z: e.z};
    e.mesh.position.set(e.x, 0, e.z);
    e.rumbo = Math.atan2(npc.x - e.x, npc.z - e.z);
    e.sentido = Math.random() < 0.5 ? 1 : -1;
    e.recorrido = 0; e.an = 1; e.golpes = 0; e.atkPrev = 0; e.hpPrev = e.hp; e.mover = 0; e.polvo = 0;
    e.rastro = [];
    e.estado = 'asomando'; e.espera = 0;
    for(let y = -10; y > -500; y -= 4) e.rastro.push({x: e.x, y, z: e.z});   // el cuerpo espera bajo tierra
    e.G = guCuerpo(); e.fx = guParticulas();
    guDibujar(e.G, e.rastro, {t: 0, rumbo: e.rumbo, mover: 0, golpe: 0, prep: 0, tipo: 0, muerte: 0, baja: 0});
    guAgujero(e.x, e.z);
  },

  onDestroy(e){
    if(!e.G) return;
    if(e.hp <= 0) guMorir(e); else { guQuitar(e.G); e.fx.fin = true; }
    e.G = null;
  },

  update(e, dt){
    dt = Math.min(dt, 0.05);
    const P = e.fx;
    // primero el suelo se abulta y se agrieta; luego revienta
    if(e.espera < GU_BROTE){
      e.espera += dt; shake = Math.max(shake, e.espera / GU_BROTE * 0.22);
      P.emitir(2, e.x + rnd(-14, 14), 2, e.z + rnd(-14, 14), 0x8a6038, 8, 20, 80, 0.6);
      if(e.espera >= GU_BROTE){
        P.emitir(110, e.x, 4, e.z, 0x6a4526, 45, 70, 120, 1.3);
        P.emitir(40, e.x, 4, e.z, 0xb08a5a, 25, 40, 40, 1.4);
        ring(e.x, e.z, 45, 0x9a7048); shake = Math.max(shake, 0.6);
      }
      return;
    }
    const saliendo = e.recorrido < GU_LARGO;
    if(!saliendo && e.estado === 'asomando'){ e.estado = 'normal'; e.cd = 0.5; }
    const dx = npc.x - e.x, dz = npc.z - e.z, d = Math.hypot(dx, dz) || 1, cerca = d < GU_ORBITA + 14;

    // hacia dónde quiere ir: acercarse serpenteando, luego rodear
    let vx, vz;
    if(!cerca){ const s = Math.sin(e.t * 2.4) * 0.55; vx = dx / d - dz / d * s; vz = dz / d + dx / d * s; }
    else { const k = (d - GU_ORBITA) / 20; vx = -dz / d * e.sentido + dx / d * k; vz = dx / d * e.sentido + dz / d * k; }
    const lim = A - GU_MURO;                           // se aparta de los muros antes de tocarlos
    for(const [pos, eje] of [[e.x, 0], [e.z, 1]]){
      const f = (Math.abs(pos) - (lim - 25)) / 25;
      if(f > 0){ if(eje) vz -= Math.sign(pos) * f * 2.5; else vx -= Math.sign(pos) * f * 2.5; }
    }
    const dif = Math.atan2(Math.sin(Math.atan2(vx, vz) - e.rumbo), Math.cos(Math.atan2(vx, vz) - e.rumbo));
    e.rumbo += clamp(dif * 3, -2.2, 2.2) * dt;

    // avance a impulsos, como una lombriz (sale completo en unos 3 s)
    const quieto = npc.dead || (!saliendo && e.atk > 0);
    const vel = saliendo ? GU_SALIDA : quieto ? 0 : GU_VEL * (1 + Math.sin(e.t * 6) * 0.45) * (cerca ? 0.7 : 1);
    e.mover += ((vel > 1 ? 1 : 0) - e.mover) * Math.min(1, dt * 5);
    const avance = vel * dt; e.recorrido += avance;
    const s = e.recorrido, plano = guS(s / 45);
    const y = s < 22 ? -10 + s * 1.5 : s < 62 ? 23 - (23 - GU_RADIO) * guS((s - 22) / 40) : GU_RADIO;
    e.x = clamp(e.x + Math.sin(e.rumbo) * avance * plano, -lim, lim);
    e.z = clamp(e.z + Math.cos(e.rumbo) * avance * plano, -lim, lim);
    e.mesh.position.set(e.x, 0, e.z);
    const nuevo = {x: e.x, y, z: e.z};
    if(Math.hypot(nuevo.x - e.rastro[1].x, nuevo.y - e.rastro[1].y, nuevo.z - e.rastro[1].z) > 3) e.rastro.unshift(nuevo);
    else e.rastro[0] = nuevo;
    if(e.rastro.length > 260) e.rastro.length = 260;

    // dos ataques alternos
    if(saliendo) e.atk = 0;
    if(e.atk > e.atkPrev + 0.02){ e.an = 0; e.golpes++; e.pego = false; }
    e.atkPrev = e.atk; e.an = Math.min(1, e.an + dt / 0.65);
    const golpe = e.an < 1 ? guS(e.an / 0.3) * (1 - guS((e.an - 0.5) / 0.5)) : 0;
    const prep = e.an >= 1 && !saliendo && !npc.dead && d <= e.r + 36 + e.rng ? guS(1 - e.cd / 0.45) : 0;
    const tipo = e.golpes % 2;
    const mira = golpe > 0.01 || prep > 0.01 ? Math.atan2(dx, dz) : e.rumbo;
    const C = guDibujar(e.G, e.rastro, {t: e.t, rumbo: mira, mover: e.mover, golpe, prep, tipo, muerte: 0, baja: 0});
    const boca = C[0];

    if(golpe > 0.85 && !e.pego){
      e.pego = true;
      P.emitir(30, npc.x, 20, npc.z, 0xc8d96a, 28, 30, 80, 0.7);
      P.emitir(20, boca.x, 3, boca.z, 0x7a5233, 30, 30, 90, 0.8);
      shake = Math.max(shake, tipo ? 0.22 : 0.32);
      if(!tipo) ring(boca.x, boca.z, 30, 0xb08a5a);
    }
    if(saliendo) P.emitir(3, e.origen.x, 3, e.origen.z, 0x6a4526, 18, 30, 90, 0.8);
    e.polvo -= dt;
    if(e.mover > 0.5 && e.polvo <= 0){                                // rastro de tierra y baba
      e.polvo = 0.09;
      const q = C[Math.floor(rnd(2, C.length - 1))];
      if(q.y > 0){ P.emitir(2, q.x, 1, q.z, 0x8a6a48, 8, 12, 50, 0.7); P.emitir(1, q.x, 2, q.z, 0xd9c7a0, 2, 2, 0, 1.4); }
    }
    if(Math.random() < dt * 7) P.emitir(1, boca.x, boca.y, boca.z, 0xc8d96a, 3, 0, 40, 0.6);
    const herido = e.hp < e.hpPrev - 0.01;
    if(herido){ e.flash = 0.15; const q = C[Math.floor(rnd(0, C.length - 0.01))]; P.emitir(24, q.x, q.y + 5, q.z, 0x9b241b, 30, 34, 90, 0.8); }
    e.hpPrev = e.hp; e.flash = (e.flash || 0) - dt;
    e.G.mat.emissive.setHex(e.flash > 0 ? 0x661a00 : 0);
  },

  info(e){ return e.estado === 'asomando' ? 'saliendo' : 'arrastrándose'; }
};
