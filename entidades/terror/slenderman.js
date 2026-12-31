// =====================================================================
//  ENTIDAD: SLENDERMAN (entidades/slenderman.js)
//  Fase 1 (100%-51%): camina y ataca con sus garras.
//  Fase 2 (50% o menos): se teletransporta, brotan 6 tentáculos y ataca a distancia.
//  En fase 2 se teletransporta cada SL.tp segundos; el Coloso lo ignora SL.ignora s.
//  El modelo mira hacia +Z. Todo es procedural y usa dt.
// =====================================================================
window.ENTIDADES = window.ENTIDADES || {};

const SL = {
  lim: 150,        // límite del cuerpo dentro de la arena
  borde: 170,      // límite de tentáculos y partículas
  altura: 50,      // altura de Slenderman en unidades
  fx: .42,         // tamaño de partículas y efectos
  garra: 42,       // distancia a la que se planta para arañar (fase 1)
  aparicion: 3,    // duración de la invocación (s)
  tp: 5,           // cada cuánto se teletransporta (s)
  ignora: 1.5,     // el Coloso lo ignora tras teletransportarse (s)
  lejos: 160,      // distancia buscada respecto al Coloso
  dist2: 130,      // distancia preferida en fase 2
  brotar: 1.6,     // salida de tentáculos (s)
  muerte: 2.6      // animación de muerte (s)
};
SL.escala = SL.altura / 115.8;   // 115.8 = altura del modelo sin escalar
const slSuave = v => { v = clamp(v, 0, 1); return v * v * (3 - 2 * v); };
const slEntre = (p, a, b) => slSuave((p - a) / (b - a));
const slMez = (a, b, k) => a + (b - a) * k;

// ---------------- Partículas y efectos ----------------
function slPart(x, y, z, n, color, abre, sube, grav, vida, tam){
  y *= SL.fx; abre *= SL.fx; sube *= SL.fx; grav *= SL.fx; tam *= SL.fx;
  const geo = new THREE.TetrahedronGeometry(tam);
  const mt = new THREE.MeshBasicMaterial({color, transparent: true, depthWrite: false});
  const im = new THREE.InstancedMesh(geo, mt, n);
  im.frustumCulled = false;
  const o = new THREE.Object3D(), d = [];
  for(let i = 0; i < n; i++) d.push([rnd(-abre, abre), rnd(-abre, abre), rnd(-abre, abre), rnd(sube * .3, sube), rnd(.5, 1.5), rnd(0, 6)]);
  const paso = (m, p) => {
    const t = p * vida;
    d.forEach((q, i) => {
      o.position.set(clamp(x + q[0] * t, -SL.borde, SL.borde), Math.max(1, y + q[1] * .4 + q[3] * t - grav * t * t),
        clamp(z + q[2] * t, -SL.borde, SL.borde));
      o.rotation.set(q[5] + t * 5, q[5] + t * 3, 0);
      o.scale.setScalar(q[4] * (1 - p * .7));
      o.updateMatrix(); m.setMatrixAt(i, o.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
    mt.opacity = 1 - p * p;
    if(p >= 1 && m.dispose) m.dispose();
  };
  paso(im, 0);
  addFx(im, vida, paso);
}
// Distorsión local: franjas de estática que saltan alrededor de un punto
function slGlitch(x, z, vida, radio, alto){
  radio *= SL.fx; alto *= SL.fx;
  [0x050507, 0xd8e4ff].forEach((color, c) => {
    const n = c ? 14 : 34;
    const mt = new THREE.MeshBasicMaterial({color, transparent: true, opacity: 0, depthWrite: false});
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mt, n);
    im.frustumCulled = false;
    const o = new THREE.Object3D();
    addFx(im, vida, (m, p) => {
      const f = Math.sin(Math.PI * clamp(p, .04, .96));
      for(let i = 0; i < n; i++){
        const a = rnd(0, 6.28), r = rnd(0, radio) * f;
        o.position.set(clamp(x + Math.cos(a) * r, -SL.borde, SL.borde), rnd(1, alto), clamp(z + Math.sin(a) * r, -SL.borde, SL.borde));
        o.scale.set(rnd(3, c ? 9 : 16) * f * SL.fx, rnd(.3, c ? .9 : 2.4) * SL.fx, rnd(.4, 2) * SL.fx);
        o.updateMatrix(); m.setMatrixAt(i, o.matrix);
      }
      m.instanceMatrix.needsUpdate = true;
      mt.opacity = f * (c ? .55 : .75);
      if(p >= 1 && m.dispose) m.dispose();
    });
  });
}
function slAnillo(x, z, r, color){
  ring(x, z, Math.max(4, Math.min(r * .55, 176 - Math.max(Math.abs(x), Math.abs(z)))), color);
}

// ---------------- Modelo ----------------
function buildSlenderman(){
  const out = new THREE.Group(), rig = new THREE.Group();
  out.add(rig);
  rig.scale.setScalar(SL.escala);
  const std = (color, roughness, metalness = 0) => new THREE.MeshStandardMaterial({color, roughness, metalness, flatShading: true, transparent: true});
  const traje = std(0x17171c, .8), solapa = std(0x26262e, .6), negro = std(0x070709, .35, .2),
        camisa = std(0xe6e6ea, .7), piel = std(0xe4dfd0, .65), tent = std(0x09090c, .22, .35);
  tent.flatShading = false;
  const mats = [traje, solapa, negro, camisa, piel, tent];

  const pon = (padre, geo, m, x = 0, y = 0, z = 0) => {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z); o.castShadow = true; padre.add(o);
    return o;
  };
  const piv = (padre, x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); padre.add(g); return g; };
  const torno = (pts, s = 12) => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), s);
  const hueso = (padre, r1, r2, largo, m) => {
    pon(padre, cyl(r1, r2, largo, 9), m, 0, -largo / 2, 0);
    pon(padre, sph(r2 * 1.02, 8), m, 0, -largo, 0);
  };

  const pelvis = piv(rig, 0, 62, 0);
  pon(pelvis, torno([[0, -5], [3.6, -3], [4.3, 1], [3.9, 5], [0, 6]]), traje).scale.z = .68;

  const pierna = s => {
    const cad = piv(pelvis, s * 2.6, -2, 0);
    hueso(cad, 2.5, 1.7, 30, traje);
    const rod = piv(cad, 0, -30, 0);
    hueso(rod, 1.7, 1.15, 28, traje);
    const pie = piv(rod, 0, -28, 0);
    pon(pie, sph(2, 10), negro, 0, -.6, 2).scale.set(.9, .6, 2);
    pon(pie, box(3.3, .7, 7.6), solapa, 0, -1.6, 1.8);
    return {cad, rod, pie};
  };

  const torso = piv(pelvis, 0, 4, 0);
  pon(torso, torno([[0, -2], [3.8, 0], [3.5, 9], [4.7, 19], [6.2, 27], [5.6, 31], [2.2, 33], [0, 33]]), traje).scale.z = .64;
  const tri = (pts, m, z) => {
    const f = new THREE.Shape();
    pts.forEach((p, i) => i ? f.lineTo(p[0], p[1]) : f.moveTo(p[0], p[1]));
    pon(torso, new THREE.ExtrudeGeometry(f, {depth: .5, bevelEnabled: false}), m, 0, 0, z);
  };
  tri([[-2.9, 32.5], [2.9, 32.5], [0, 17]], camisa, 3.55);
  for(const s of [-1, 1]){
    tri([[s * 2.6, 32.8], [s * 4.8, 27.5], [s * 3.4, 26.5], [s * 4.2, 25], [0, 15.5], [s * .5, 18]], solapa, 4);
    tri([[s * .1, 31.6], [s * 2.6, 33.4], [s * 1.9, 29.8]], camisa, 4.35);
    pon(torso, box(2.6, .45, .4), solapa, s * 2.6, 9, 2.35);                 // bolsillos
  }
  tri([[-1, 31.4], [1, 31.4], [.55, 29.6], [-.55, 29.6]], negro, 4.5);       // nudo
  tri([[-.55, 29.6], [.55, 29.6], [1.2, 19], [0, 16.8], [-1.2, 19]], negro, 4.3);
  for(const y of [13, 8]) pon(torso, sph(.55, 8), negro, 0, y, 2.55);        // botones

  const cuello = piv(torso, 0, 32.5, 0);
  pon(cuello, cyl(1.5, 1.8, 5, 10), piel, 0, 2, 0);
  const cabeza = piv(cuello, 0, 4, 0);
  pon(cabeza, torno([[0, -.5], [1.7, .2], [3, 2.4], [3.9, 6], [4, 8.6], [3.3, 11.2], [1.8, 12.8], [0, 13.3]], 14), piel).scale.z = .95;
  for(const s of [-1, 1]) pon(cabeza, sph(1.1, 8), piel, s * 1.5, 6.4, 2.9).scale.set(1.2, .4, .5); // cejas sin rostro

  const brazo = s => {
    const hom = piv(torso, s * 6.3, 28, 0);
    pon(hom, sph(2.5, 10), traje);
    hueso(hom, 2.1, 1.5, 24, traje);
    const codo = piv(hom, 0, -24, 0);
    hueso(codo, 1.55, 1.2, 24, traje);
    pon(codo, cyl(1.4, 1.4, 1.4, 9), camisa, 0, -23.6, 0);
    const mano = piv(codo, 0, -24.8, 0);
    pon(mano, sph(1.9, 9), piel, 0, -1.6, 0).scale.set(1, 1.3, .55);
    const dedos = [];
    for(let i = 0; i < 5; i++){
      const pulgar = i === 4;
      const d1 = piv(mano, pulgar ? -s * 1.7 : (i - 1.5) * .95, pulgar ? -1.2 : -3.2, 0);
      d1.rotation.z = pulgar ? -s * .65 : (i - 1.5) * .12;
      pon(d1, cyl(.48, .36, 4.2, 6), piel, 0, -2.1, 0);
      const d2 = piv(d1, 0, -4.2, 0);
      pon(d2, cone(.38, 4.6, 6), piel, 0, -2.3, 0).rotation.x = Math.PI;
      dedos.push({d1, d2});
    }
    return {hom, codo, mano, dedos, s};
  };

  // Tentáculos: tubos deformables, cada uno con su ritmo
  const N = 24, M = 7, tents = [];
  for(let i = 0; i < 6; i++){
    const s = i < 3 ? -1 : 1, k = i % 3;
    const pos = new Float32Array((N + 1) * M * 3), nor = new Float32Array(pos.length), idx = [];
    for(let r = 0; r < N; r++) for(let j = 0; j < M; j++){
      const a = r * M + j, b = r * M + (j + 1) % M;
      idx.push(a, b, a + M, b, b + M, a + M);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setIndex(idx);
    const mesh = pon(rig, geo, tent);
    mesh.frustumCulled = false; mesh.visible = false;
    tents.push({mesh, geo, s, k, pts: new Float32Array((N + 1) * 3), fase: i * 1.73 + rnd(0, 1),
      f: rnd(1.5, 2.7), ancho: 2.9 - k * .25, golpe: 0});
  }

  out.userData = {h: SL.altura, subtipoNombre: 'Slenderman', rig, pelvis, torso, cuello, cabeza,
    pL: pierna(-1), pR: pierna(1), bL: brazo(-1), bR: brazo(1), tents, mats, N, M};
  return out;
}

// Calcula la curva de cada tentáculo (coordenadas del rig)
function slTentaculos(e, ud, crece, objetivo){
  const N = ud.N, M = ud.M, c = Math.cos(e.rot), sn = Math.sin(e.rot), E = SL.escala;
  ud.tents.forEach((t, i) => {
    const g = slSuave(crece * 1.5 - i % 3 * .15 - (t.s > 0 ? .08 : 0));
    t.mesh.visible = g > .01;
    if(!t.mesh.visible) return;
    const w = t.golpe, s = t.s, k = t.k, T = e.t * t.f + t.fase;
    const P0 = [s * 3, 90 - k * 5, -3];
    let P1 = [s * (20 + k * 5), 116 - k * 30, -20],
        P2 = [s * (55 - k * 4) + Math.sin(T * .7) * 7, 92 - k * 27 + Math.cos(T) * 8, -14],
        P3 = [s * (50 - k * 3) + Math.cos(T * .8) * 8, 130 - k * 40 + Math.sin(T * .9) * 9, Math.sin(T * .6) * 9];
    if(w > 0){
      P1 = P1.map((v, a) => slMez(v, [s * 26, 106 - k * 18, -8][a], w));
      P2 = P2.map((v, a) => slMez(v, [objetivo[0] + s * 22, objetivo[1] + 24 - k * 12, objetivo[2] * .7][a], w));
      P3 = P3.map((v, a) => slMez(v, objetivo[a], w));
    }
    for(let r = 0; r <= N; r++){
      const u = r / N * g, v = 1 - u;
      const b = [v * v * v, 3 * v * v * u, 3 * v * u * u, u * u * u];
      const q = [0, 1, 2].map(a => b[0] * P0[a] + b[1] * P1[a] + b[2] * P2[a] + b[3] * P3[a]);
      const onda = u * (1 - w * u) * 7, rizo = slEntre(u, .68, 1) * (1 - w) * 8;
      q[0] += Math.sin(T * 1.3 - u * 7) * onda * .45 - s * (1 - Math.cos((u - .68) * 14)) * rizo * .6;
      q[1] += Math.sin(T - u * 9 + k) * onda + Math.sin((u - .68) * 14) * rizo;
      q[2] += Math.cos(T * .9 - u * 6) * onda * .8;
      // no salir de la arena
      const lx = q[0] * E, lz = q[2] * E;
      const wx = e.x + lx * c + lz * sn, wz = e.z - lx * sn + lz * c;
      const dx = clamp(wx, -SL.borde, SL.borde) - e.x, dz = clamp(wz, -SL.borde, SL.borde) - e.z;
      t.pts[r * 3] = (dx * c - dz * sn) / E;
      t.pts[r * 3 + 1] = Math.max(2, q[1]);
      t.pts[r * 3 + 2] = (dx * sn + dz * c) / E;
    }
    const pa = t.geo.attributes.position.array, na = t.geo.attributes.normal.array, p = t.pts;
    for(let r = 0; r <= N; r++){
      const a = Math.max(0, r - 1) * 3, b = Math.min(N, r + 1) * 3;
      let tx = p[b] - p[a], ty = p[b + 1] - p[a + 1], tz = p[b + 2] - p[a + 2];
      const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
      let nx = ty, ny = -tx;
      let nl = Math.hypot(nx, ny);
      if(nl < .001){ nx = 1; ny = 0; nl = 1; }
      nx /= nl; ny /= nl;
      const bx = -tz * ny, by = tz * nx, bz = tx * ny - ty * nx;
      const rad = (t.ancho * Math.pow(1 - r / N, .65) + .25) * (1 + Math.sin(T * 2 - r * .55) * .08);
      for(let j = 0; j < M; j++){
        const an = j / M * Math.PI * 2, ca = Math.cos(an), sa = Math.sin(an), o = (r * M + j) * 3;
        const ex = nx * ca + bx * sa, ey = ny * ca + by * sa, ez = bz * sa;
        na[o] = ex; na[o + 1] = ey; na[o + 2] = ez;
        pa[o] = p[r * 3] + ex * rad; pa[o + 1] = p[r * 3 + 1] + ey * rad; pa[o + 2] = p[r * 3 + 2] + ez * rad;
      }
    }
    t.geo.attributes.position.needsUpdate = true;
    t.geo.attributes.normal.needsUpdate = true;
  });
}

// ---------------- Comportamiento ----------------
function slEstado(e, nombre){ e.sl.est = nombre; e.sl.t = 0; e.estado = nombre === 'aparecer' ? 'invocando' : null; }

function slTeleport(e){
  let mx = e.x, mz = e.z, mejor = -1;
  for(let i = 0; i < 20 && mejor < SL.lejos; i++){
    const x = rnd(-140, 140), z = rnd(-140, 140), d = Math.hypot(x - npc.x, z - npc.z);
    if(d > mejor){ mejor = d; mx = x; mz = z; }
  }
  e.sl.destino = [mx, mz];
  e.sl.ign = SL.ignora;
  e.ignoradoPorColoso = true;
  e.sl.tp = SL.tp;
  e.sl.atk = null;
  slEstado(e, 'salir');
  slGlitch(e.x, e.z, .6, 24, 130);
  slPart(e.x, 70, e.z, 26, 0x08080a, 45, 40, 30, .7, 2);
}

function slElegirAtaque(e){
  const S = e.sl;
  let tipo, dur, golpes, usa = [];
  if(S.fase === 1){
    tipo = ['der', 'izq', 'cruz', 'estocada'].filter(a => a !== S.ultimo)[Math.floor(rnd(0, 2.999))];
    dur = .9; golpes = [.55];
  } else {
    tipo = ['lanza', 'pinza', 'rafaga'].filter(a => a !== S.ultimo)[Math.floor(rnd(0, 1.999))];
    const a = Math.floor(rnd(0, 2.999));
    usa = tipo === 'lanza' ? [a + (Math.random() < .5 ? 3 : 0)] : tipo === 'pinza' ? [a, a + 3] : [0, 4, 2];
    dur = tipo === 'rafaga' ? 1.4 : 1;
    golpes = tipo === 'rafaga' ? [.4, .6, .8] : tipo === 'pinza' ? [.58, .59] : [.58];
  }
  S.ultimo = tipo;
  S.atk = {tipo, dur, golpes, usa, t: 0, n: 0};
}

window.ENTIDADES.slenderman = {
  nombre: 'Slenderman',
  alias: ['slenderman', 'slender', 'slender man', 'slenderman.js'],
  descripcion: 'surge de una distorsión; garras cuerpo a cuerpo y, al 50% de vida, tentáculos a distancia',
  tipo: 'unidad',
  hp: 3800,
  dmg: 100,
  rate: 0.9,
  rng: 26,
  spd: 46,
  r: 16,
  movimientoPropio: true,
  spawnPadding: 24,
  build: buildSlenderman,

  init(e){
    e.txt = 'Slenderman';
    let i = 0;
    do { e.x = rnd(-135, 135); e.z = rnd(-135, 135); } while(Math.hypot(e.x - npc.x, e.z - npc.z) < 80 && ++i < 20);
    e.rot = Math.atan2(npc.x - e.x, npc.z - e.z);
    e.sl = {fase: 1, tp: SL.tp, ign: 0, atk: null, crece: 0, paso: 0, hit: 0, prev: e.hp, fx: 0, ultimo: ''};
    slEstado(e, 'aparecer');
    e.mesh.position.set(e.x, 0, e.z);
    e.mesh.userData.rig.visible = false;
    slGlitch(e.x, e.z, SL.aparicion + .2, 30, 140);
    log('👤 El aire se distorsiona... algo observa al Coloso.');
  },

  update(e, dt){
    const ud = e.mesh && e.mesh.userData, S = e.sl;
    if(!ud || !S) return;
    dt = Math.min(dt, .05);
    e.busy = true; e.atk = 0;            // el ataque lo controla esta entidad
    S.t += dt; S.fx -= dt;
    if(e.hp < S.prev - .01) S.hit = .25;
    S.prev = e.hp; S.hit = Math.max(0, S.hit - dt);
    if(S.est !== 'morir') e.hpRespaldo = e.hp;   // evita que se cure al ser ignorado
    if(S.ign > 0){ S.ign -= dt; if(S.ign <= 0 && S.est !== 'morir') e.ignoradoPorColoso = false; }

    let visible = 1, fino = 1, alto = 1, temblor = S.hit * 8, andando = false;

    if(S.est === 'aparecer'){
      const p = S.t / SL.aparicion;
      // destellos fugaces que se vuelven cada vez más largos
      const visto = p > .72 || (p > .15 && Math.sin(S.t * 19) + Math.sin(S.t * 7.3) > 1.5 - p * 3.4);
      visible = visto ? .15 + .85 * slEntre(p, .2, .95) : 0;
      fino = .15 + .85 * slEntre(p, .35, .9); alto = 1.5 - .5 * slEntre(p, .35, .9);
      temblor = (1 - slEntre(p, .4, 1)) * 5;
      if(S.fx <= 0){ S.fx = .2; slPart(e.x, rnd(5, 110), e.z, 9, Math.random() < .25 ? 0xd8e4ff : 0x08080a, 22, 30, 0, .8, 1.6); }
      if(p >= 1){ slEstado(e, 'activo'); slAnillo(e.x, e.z, 48, 0x101014); shake = Math.max(shake, .25); }
    } else if(S.est === 'salir'){
      const p = S.t / .35;
      visible = 1 - slSuave(p); fino = 1 - .85 * slSuave(p); alto = 1 + .4 * slSuave(p); temblor = 5 * p;
      if(p >= 1){
        e.x = S.destino[0]; e.z = S.destino[1];
        e.rot = Math.atan2(npc.x - e.x, npc.z - e.z);
        slGlitch(e.x, e.z, .8, 28, 130);
        slAnillo(e.x, e.z, 40, 0x101014);
        slEstado(e, 'entrar');
      }
    } else if(S.est === 'entrar'){
      const p = S.t / .55, q = slSuave(p);
      visible = q; fino = .15 + .85 * q; alto = 1.4 - .4 * q; temblor = 5 * (1 - q);
      if(p >= 1){
        if(S.fase === 2 && S.crece === 0){
          slEstado(e, 'brotar');
          slGlitch(e.x, e.z, SL.brotar, 45, 140);
          log('🐙 ¡Los tentáculos de Slenderman emergen de la distorsión!');
        } else slEstado(e, 'activo');
      }
    } else if(S.est === 'brotar'){
      S.crece = clamp(S.t / SL.brotar, .001, 1);
      temblor = Math.sin(Math.PI * S.crece) * 1.5;
      if(S.fx <= 0){ S.fx = .16; slPart(e.x, 95, e.z, 12, 0x08080a, 55, 35, 45, .7, 2); }
      if(S.crece >= 1){ slEstado(e, 'activo'); slAnillo(e.x, e.z, 70, 0x101014); shake = Math.max(shake, .45); }
    } else if(S.est === 'morir'){
      const p = S.t / SL.muerte;
      temblor = 1 + 5 * slSuave(p);
      visible = (1 - slEntre(p, .35, 1)) * (p > .5 && Math.sin(S.t * 43) > .55 ? .25 : 1);
      fino = 1 - .8 * slEntre(p, .55, 1); alto = 1 + .35 * slEntre(p, .55, 1);
      if(S.fase === 2) S.crece = Math.max(.001, 1 - slEntre(p, .2, .85));
      if(S.fx <= 0){ S.fx = .13; slPart(e.x, rnd(20, 120), e.z, 14, Math.random() < .3 ? 0xd8e4ff : 0x08080a, 30, 55, 0, .9, 2.2); }
      if(p >= 1){
        slAnillo(e.x, e.z, 65, 0x101014);
        slPart(e.x, 60, e.z, 40, 0x08080a, 60, 60, 40, 1.1, 2.4);
        dropEnt(e);
        return;
      }
    } else if(S.fase === 1 && e.hp <= e.max * .5){
      S.fase = 2;
      log('👁️ Slenderman se retuerce...');
      slTeleport(e);
    }

    // ----- Activo: perseguir, atacar y teletransportarse -----
    const dx = npc.x - e.x, dz = npc.z - e.z, dist = Math.hypot(dx, dz) || 1;
    if(S.est === 'activo'){
      e.rot = turn(e.rot, Math.atan2(dx, dz), Math.min(1, dt * 6));
      if(!npc.dead){
        if(S.fase === 2) S.tp -= dt;     // en fase 1 no se teletransporta
        const reach = e.r + 36 + e.rng, meta = S.fase === 1 ? SL.garra : SL.dist2;
        if(S.fase === 2 && S.tp <= 0 && !S.atk) slTeleport(e);
        else {
          if(!S.atk && dist > meta){
            const paso = Math.min(e.spd * dt, dist - meta);
            e.x = clamp(e.x + dx / dist * paso, -SL.lim, SL.lim);
            e.z = clamp(e.z + dz / dist * paso, -SL.lim, SL.lim);
            andando = paso > .01; S.paso += paso * .155;
          }
          if(!S.atk && e.cd <= 0 && (S.fase === 2 || dist <= meta + 6)){ e.cd = e.rate; slElegirAtaque(e); }
        }
      } else S.atk = null;
    }

    // ----- Poses -----
    const t = e.t, k = Math.min(1, dt * 12), rot = (o, x, y, z, v = k) => {
      o.rotation.x += (x - o.rotation.x) * v; o.rotation.y += (y - o.rotation.y) * v; o.rotation.z += (z - o.rotation.z) * v;
    };
    const f = S.paso, sw = andando ? Math.sin(f) : 0, resp = Math.sin(t * 2);
    let tx = .06 + resp * .015 - S.hit * .9, ty = -sw * .09, avance = 0;
    const br = [ud.bL, ud.bR].map(b => ({b,
      x: -.06 - sw * b.s * .22 + Math.sin(t * 1.4 + b.s) * .04, z: b.s * (.13 + resp * .025),
      codo: -.18 - Math.abs(sw) * .12, mano: Math.sin(t * 2.3 + b.s * 2) * .15, garra: .2}));

    const A = S.atk;
    if(A && S.est === 'activo'){
      A.t += dt;
      const p = A.t / A.dur;
      if(S.fase === 1){
        const prep = slEntre(p, 0, .4) * (1 - slEntre(p, .42, .56)), golpe = slEntre(p, .42, .56) * (1 - slEntre(p, .68, 1));
        br.forEach(q => {
          const s = q.b.s;
          const activo = A.tipo === 'cruz' || A.tipo === 'estocada' || (A.tipo === 'der') === (s < 0);
          if(!activo){ q.x += golpe * .3; return; }
          if(A.tipo === 'estocada'){
            q.x += prep * .7 - golpe * 1.55; q.codo += -prep * 1.5 + golpe * .1; q.z = s * (.13 - golpe * .2);
          } else {                                    // zarpazo en arco, de fuera hacia dentro
            q.x += -prep * 1.5 - golpe * 1.3; q.z += s * prep * 1.1 - s * golpe * .75; q.codo += -prep * .9 - golpe * .15;
          }
          q.garra = .2 - prep * .35 + golpe * .7; q.mano -= prep * .5 - golpe * .4;
          if(A.tipo === 'der' || A.tipo === 'izq') ty += s * (prep - golpe) * .35;
        });
        tx += -prep * .14 + golpe * .32;
        avance = golpe * clamp((dist - 30) / SL.escala, 0, 30);
      } else {
        tx += slEntre(p, 0, .3) * (1 - slEntre(p, .75, 1)) * .14;
        br.forEach(q => { const a = Math.sin(Math.PI * clamp(p, 0, 1)); q.z += q.b.s * a * .45; q.x -= a * .25; q.garra += a * .4; });
      }
      while(A.n < A.golpes.length && p >= A.golpes[A.n]){
        hurtNpc(e.dmg / A.golpes.length);
        const ix = npc.x - dx / dist * 16, iz = npc.z - dz / dist * 16;
        const iy = S.fase === 1 ? 24 : 52;
        boom(ix, iy, iz, 9, 0xd8e4ff, .22);
        slPart(ix, iy / SL.fx, iz, 16, 0x08080a, 55, 40, 80, .55, 1.8);
        slPart(ix, iy / SL.fx, iz, 8, 0xd8e4ff, 70, 30, 90, .35, 1);
        shake = Math.max(shake, .2);
        A.n++;
      }
      if(p >= 1)S.atk = null;
    }

    if(S.est === 'morir'){
      tx = -.25 + Math.sin(S.t * 17) * .1;
      br.forEach(q => { q.z = q.b.s * (.9 + Math.sin(S.t * 13 + q.b.s) * .3); q.codo = -1; q.garra = .8; });
    }

    br.forEach(q => {
      rot(q.b.hom, q.x, 0, q.z, A ? Math.min(1, dt * 22) : k);
      rot(q.b.codo, q.codo, 0, 0);
      rot(q.b.mano, q.mano, 0, 0);
      q.b.dedos.forEach((d, i) => {
        const c = q.garra + Math.sin(t * 3.1 + i * .9 + q.b.s) * .13;
        d.d1.rotation.x = -c * .7; d.d2.rotation.x = -c;
      });
    });
    [[ud.pL, 0], [ud.pR, Math.PI]].forEach(([l, o]) => {
      const cad = andando ? -Math.sin(f + o) * .42 : -avance * .012 * (o ? -1 : 1);
      const rod = andando ? Math.max(0, Math.cos(f + o)) * .75 + .05 : .04;
      rot(l.cad, cad, 0, 0); rot(l.rod, rod, 0, 0); rot(l.pie, -cad - rod, 0, 0);
    });
    ud.pelvis.position.y = 62 + (andando ? Math.abs(Math.cos(f)) * 1.6 - 1 : resp * .35);
    ud.pelvis.position.z += (avance - ud.pelvis.position.z) * k;
    rot(ud.pelvis, 0, sw * .08, sw * .025);
    rot(ud.torso, tx, ty, Math.sin(t * .8) * .025);
    const tic = Math.sin(t * .9) > .93 ? .42 : Math.sin(t * .47) * .14;
    rot(ud.cuello, -tx * .5, -ty * .7, tic * .4, Math.min(1, dt * 7));
    rot(ud.cabeza, Math.sin(t * 1.1) * .06, Math.sin(t * .6) * .12, tic, Math.min(1, dt * 7));

    // Tentáculos: el objetivo se pasa a coordenadas del rig
    if(S.crece > 0){
      const c = Math.cos(e.rot), sn = Math.sin(e.rot), E = SL.escala;
      const ax = npc.x - e.x, az = npc.z - e.z;
      const obj = [(ax * c - az * sn) / E, 52 / E, (ax * sn + az * c) / E - 13 / E];
      ud.tents.forEach((tn, i) => {
        let w = 0;
        const n = S.atk ? S.atk.usa.indexOf(i) : -1;
        if(n >= 0){
          const p = S.atk.t / S.atk.dur, hit = S.atk.golpes[Math.min(n, S.atk.golpes.length - 1)];
          w = slEntre(p, hit - .24, hit) * (1 - slEntre(p, hit + .06, hit + .2));
        }
        tn.golpe += (w - tn.golpe) * Math.min(1, dt * 35);
      });
      slTentaculos(e, ud, S.crece, obj);
    }

    ud.rig.visible = visible > .02;
    ud.mats.forEach(m => { m.opacity = visible; m.depthWrite = visible > .6; });
    ud.rig.position.set(rnd(-temblor, temblor) * SL.fx, 0, rnd(-temblor, temblor) * SL.fx * .4);
    ud.rig.scale.set(SL.escala * fino * (1 + rnd(-temblor, temblor) * .03), SL.escala * alto, SL.escala * fino);

    // humo oscuro constante a sus pies
    if(S.est === 'activo' && S.fx <= 0){
      S.fx = .35;
      slPart(e.x + rnd(-10, 10), andando ? 3 : rnd(5, 70), e.z + rnd(-10, 10), 4, 0x101014, 7, 16, 0, .9, 1.5);
    }
  },

  onBeforeKill(e){
    if(!e.sl) return false;
    if(e.sl.est !== 'morir'){
      e.hp = 0; e.hpRespaldo = 0;
      e.invulnerable = true; e.ignoradoPorColoso = true;
      e.sl.atk = null;
      slEstado(e, 'morir');
      slGlitch(e.x, e.z, SL.muerte, 38, 140);
      shake = Math.max(shake, .4);
      log('🏆 ¡El Coloso derrotó a Slenderman! Su figura se desvanece...');
    }
    return true;
  },

  onDestroy(e){
    if(!e || !e.mesh) return;
    const usados = new Set(e.mesh.userData.mats);
    e.mesh.traverse(o => { if(o.geometry) usados.add(o.geometry); });
    usados.forEach(x => x.dispose());
  },

  info(e){
    return 'Slenderman (fase ' + (e && e.sl ? e.sl.fase : 1) + ')';
  }
};
