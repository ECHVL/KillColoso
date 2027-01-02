// =====================================================================
//  ENTIDAD: AVISPA / AVISPÓN
//  Emerge, espera 1 s y vuela. Dos picaduras (aguijón) + veneno de
//  5 por segundo durante 5 s (no se acumula, solo se reinicia).
//  El pisotón no la alcanza; el rayo sí. Compatible con Three.js r128.
// =====================================================================
window.ENTIDADES = window.ENTIDADES || {};

const AV_ESCALA = 0.8;                     // unas 55 u de largo (5 menos que la cucaracha)
const AV_VEL = 85;                         // velocidad de vuelo
const AV_ALTURA = 85, AV_MURO = 48, AV_SUELO = 17;
const AV_VENENO_DMG = 5, AV_VENENO_T = 5;
const AV_NARANJA = 0xe08a18, AV_AMARILLO = 0xf2b52c, AV_NEGRO = 0x17100c, AV_CAFE = 0x4a2a14, AV_OJO = 0x2a160c;
const AV_C = {};
const avS = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const avNodo = (p, x, y, z) => { const n = new THREE.Group(); n.position.set(x, y, z); p.add(n); return n; };
let avMat, avAla, avBorroso;

// une muchas piezas (incluidos cientos de pelos) en una sola malla
function avUnir(nombre, piezas){
  if(!AV_C[nombre]){
    const pos = [], col = [], c = new THREE.Color(), o = new THREE.Object3D(), arriba = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3();
    for(const q of piezas){
      const g = q.geo.index ? q.geo.toNonIndexed() : q.geo.clone();
      o.position.set(...q.p); o.scale.set(...(q.s || [1, 1, 1])); o.rotation.set(0, 0, 0);
      if(q.dir) o.quaternion.setFromUnitVectors(arriba, v.set(...q.dir).normalize());
      o.updateMatrix(); g.applyMatrix4(o.matrix); c.set(q.c);
      const a = g.attributes.position.array;
      for(let i = 0; i < a.length; i += 3){ pos.push(a[i], a[i+1], a[i+2]); col.push(c.r, c.g, c.b); }
      g.dispose(); q.geo.dispose();
    }
    const u = new THREE.BufferGeometry();
    u.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    u.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    u.computeVertexNormals();
    AV_C[nombre] = u;
  }
  const m = new THREE.Mesh(AV_C[nombre], avMat); m.castShadow = true; return m;
}
// ---------- partículas ----------
function avParticulas(){
  const N = 260, pos = new Float32Array(N * 3).fill(-999), col = new Float32Array(N * 3), c = new THREE.Color();
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.PointsMaterial({size: 2.8, vertexColors: true, transparent: true, depthWrite: false});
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
      q.x = clamp(q.x + q.vx * dt, -A + 2, A - 2); q.z = clamp(q.z + q.vz * dt, -A + 2, A - 2);
      q.y = Math.max(0.6, q.y + q.vy * dt);
      pos.set([q.x, q.y, q.z], i * 3);
    });
    geo.attributes.position.needsUpdate = true;
    if(S.fin && !vivas){ const f = fx.find(w => w.mesh === o); if(f){ f.t = 0; o.visible = false; geo.dispose(); mat.dispose(); } }
  });
  return S;
}

const avOval = (c, p, s, d = 1) => ({geo: new THREE.IcosahedronGeometry(1, d), c, p, s});
const avEspina = (c, p, dir, largo, grosor = 0.7) => {
  const L = Math.hypot(...dir) || 1;
  return {geo: new THREE.ConeGeometry(grosor, largo, 4), c, p: p.map((x, i) => x + dir[i] / L * largo / 2), dir};
};
// forma torneada a lo largo de +z: perfil = [[radio, avance 0..1], ...]
function avTorno(c, L, perfil, ancho, alto, p = [0, 0, 0]){
  const geo = new THREE.LatheGeometry(perfil.map(([r, u]) => new THREE.Vector2(r, u * L)), 12);
  geo.rotateX(Math.PI / 2); geo.scale(ancho, alto, 1);
  return {geo, c, p};
}
function avBuild(){
  if(!avMat){
    avMat = new THREE.MeshStandardMaterial({vertexColors: true, flatShading: true, roughness: 0.45, metalness: 0.1});
    const ala = op => new THREE.MeshBasicMaterial({color: 0xd98a1c, transparent: true, opacity: op, side: THREE.DoubleSide, depthWrite: false});
    avAla = ala(0.55); avBorroso = ala(0.18);
    AV_C.matVena = new THREE.MeshBasicMaterial({color: 0x5a2a0a});
  }
  const root = new THREE.Group(), cuerpo = avNodo(root, 0, AV_SUELO, 0), giro = avNodo(cuerpo, 0, 0, 0);
  // tórax negro, peludo, con manchas naranjas
  const tx = [avOval(AV_NEGRO, [0, 0, 2], [9, 8.5, 11], 2), avOval(AV_CAFE, [0, 5.5, 0], [6, 4, 7]),
    avOval(AV_NARANJA, [-4, 6.6, -4], [2.2, 2, 3]), avOval(AV_NARANJA, [4, 6.6, -4], [2.2, 2, 3]), avOval(AV_NEGRO, [0, -1, -10], [2.6, 2.6, 4])];
  for(let i = 0; i < 110; i++){
    const y = 1 - (i + 0.5) / 110 * 1.6, r = Math.sqrt(1 - y * y), a = i * 2.39996, d = [Math.cos(a) * r, y, Math.sin(a) * r];
    tx.push(avEspina(i % 3 ? 0x6a4420 : 0xb98a4a, [d[0] * 8.6, d[1] * 8.1, 2 + d[2] * 10.5], d, 2.2, 0.18));
  }
  giro.add(avUnir('torax', tx));
  // cabeza naranja grande, ojos, mandíbulas y antenas
  const cabeza = avNodo(giro, 0, 1, 15);
  const ca = [avOval(AV_NARANJA, [0, 0, 3], [8, 7.6, 5.6], 2), avOval(AV_AMARILLO, [0, -2.6, 6.6], [4.6, 3.8, 2.4])];
  for(const s of [-1, 1]) ca.push(avOval(AV_OJO, [s * 6, 1.2, 5], [2.5, 4.8, 3.2], 2), avOval(0x0d0704, [s * 1.5, 6.4, 5.8], [0.8, 0.8, 0.8]));
  ca.push(avOval(0x0d0704, [0, 7.4, 4.8], [0.8, 0.8, 0.8]));
  cabeza.add(avUnir('cabeza', ca));
  const mandibulas = [], antenas = [];
  for(const s of [-1, 1]){
    const q = avNodo(cabeza, s * 3, -5.2, 6.5);
    q.add(avUnir('mand' + s, [avOval(AV_NARANJA, [0, -0.6, 0.6], [1.6, 2, 1.8]), avEspina(AV_CAFE, [0, -1.5, 1.5], [-s, -0.5, 0.5], 4.5, 1)]));
    mandibulas.push({q, s});
    const base = avNodo(cabeza, s * 2.6, 4, 7.5);
    base.add(avUnir('ant1', [avTorno(AV_CAFE, 9, [[1.1, 0], [0.8, 0.5], [1, 1]], 1, 1)]));
    const punta = avNodo(base, 0, 0, 9), seg = [];
    for(let i = 0; i < 6; i++) seg.push(avOval(AV_NEGRO, [0, 0, 1.4 + i * 2.3], [0.85, 0.85, 1.4]));
    punta.add(avUnir('ant2', seg));
    antenas.push({base, punta, s});
  }
  // abdomen a franjas en dos partes (para curvarlo al picar)
  const abdomen = avNodo(giro, 0, -1, -12), vis = avNodo(abdomen, 0, 0, 0); vis.rotation.y = Math.PI;
  const franja = (z, largo, r0, r1, color) => avTorno(color, largo, [[r0 * 0.86, 0], [r0 * 1.02, 0.15], [(r0 + r1) * 0.52, 0.6], [r1 * 0.9, 1]], 1, 0.94, [0, 0, z]);
  vis.add(avUnir('abd1', [franja(0, 4, 3, 7, AV_NEGRO), franja(3.6, 3.6, 7, 9, AV_NARANJA), franja(6.8, 5, 9, 10, AV_NEGRO), franja(11.4, 3.6, 10, 10.2, AV_AMARILLO)]));
  const cola = avNodo(abdomen, 0, 0, -15), vis2 = avNodo(cola, 0, 0, 0); vis2.rotation.y = Math.PI;
  vis2.add(avUnir('abd2', [franja(0, 5, 10.2, 9.6, AV_NEGRO), franja(4.6, 3.6, 9.6, 8.4, AV_NARANJA), franja(7.8, 4.4, 8.4, 6.4, AV_NEGRO),
    franja(11.8, 3, 6.4, 4.6, AV_AMARILLO), franja(14.4, 4, 4.6, 1.2, AV_NEGRO)]));
  const aguijon = avNodo(cola, 0, -0.5, -18);
  vis2.add(avUnir('aguijon', [avEspina(0x24100a, [0, -0.5, 17.5], [0, -0.15, 1], 9, 0.9)]));
  const punta = avNodo(aguijon, 0, -1.8, -8.5);
  // 4 alas ámbar con venas
  const alas = [];
  const forma = (L, W) => avG('ala' + L, () => {
    const f = new THREE.Shape();
    f.moveTo(0, 0); f.quadraticCurveTo(L * 0.45, W, L * 0.9, W * 0.55); f.quadraticCurveTo(L * 1.06, W * 0.1, L * 0.86, -W * 0.3); f.quadraticCurveTo(L * 0.4, -W * 0.55, 0, 0);
    const g = new THREE.ShapeGeometry(f, 8); g.rotateX(Math.PI / 2); return g;
  });
  for(const s of [-1, 1]) [[46, 11, 5, -0.5], [32, 8, -1, -0.85]].forEach(([L, W, z, atras]) => {
    const raiz = avNodo(giro, s * 3.5, 7.5, z), plano = avNodo(raiz, 0, 0, 0);
    const m = new THREE.Mesh(forma(L, W), avAla); m.scale.x = s; plano.add(m);
    for(const [ang, k] of [[0.18, 0.88], [0.04, 0.92], [-0.12, 0.7]]){
      const v = new THREE.Mesh(avG('vena', () => new THREE.BoxGeometry(1, 0.22, 0.4)), AV_C.matVena);
      v.scale.x = L * k; v.position.set(s * Math.cos(ang) * L * k / 2, 0.1, Math.sin(ang) * L * k / 2); v.rotation.y = -s * ang; plano.add(v);
    }
    const estela = new THREE.Mesh(forma(L, W), avBorroso); estela.scale.x = s; raiz.add(estela);
    alas.push({raiz, plano, estela, s, atras});
  });
  // 6 patas articuladas con garras
  const patas = [];
  for(const s of [-1, 1]) [[9, 0.75, 1], [1, 1.57, 1.1], [-7, 2.35, 1.3]].forEach(([z, yaw, k], i) => {
    const cadera = avNodo(giro, s * 5, -5, z); cadera.rotation.y = s * yaw; cadera.scale.setScalar(k);
    const f = avNodo(cadera, 0, 0, 0); f.add(avUnir('pf', [avTorno(AV_NEGRO, 10, [[1.8, 0], [1.4, 0.6], [1.1, 1]], 1, 1)]));
    const t = avNodo(f, 0, 0, 10); t.add(avUnir('pt', [avTorno(AV_CAFE, 11, [[1.3, 0], [0.9, 0.5], [0.7, 1]], 1, 1), avOval(AV_NEGRO, [0, 0, 0], [1.4, 1.4, 1.4]),
      avEspina(AV_NEGRO, [0, -0.5, 8], [0, -1, 0.4], 2.4, 0.4)]));
    const p = avNodo(t, 0, 0, 11), tarso = [avTorno(AV_CAFE, 6, [[0.8, 0], [0.5, 0.5], [0.65, 0.7], [0.35, 1]], 1, 1)];
    for(const g of [-1, 1]) tarso.push(avEspina(0x140a05, [0, 0, 5.5], [g * 0.7, -0.5, 1], 2.6, 0.35));
    p.add(avUnir('ptar', tarso));
    patas.push({f, t, p, fase: i * 2.1 + (s > 0 ? 3.14 : 0)});
  });
  root.scale.setScalar(AV_ESCALA);
  root.userData = {h: 100, cuerpo, giro, cabeza, abdomen, cola, punta, alas, patas, antenas, mandibulas};
  return root;
}
const avG = (k, f) => AV_C[k] || (AV_C[k] = f());

// vuelo 1 = aleteo, 0 = alas plegadas sobre el lomo
function avAlas(ud, t, vuelo){
  for(const a of ud.alas){
    const bat = Math.sin(t * 58 + (a.atras < -0.6 ? -0.5 : 0));
    a.raiz.rotation.set(0, a.s * (1.45 + (0.35 - 1.45) * vuelo) * 1 + a.s * (a.atras < -0.6 ? 0.3 : 0) * vuelo, a.s * (0.08 * (1 - vuelo) + 0.2 * vuelo));
    a.plano.rotation.z = a.s * bat * 0.85 * vuelo;
    a.plano.rotation.x = Math.cos(t * 58) * 0.25 * vuelo;
    a.estela.rotation.z = -a.s * bat * 0.6 * vuelo; a.estela.visible = vuelo > 0.5;
  }
}
// aire 1 = patas colgando en vuelo, 0 = apoyadas; patalea = al morir
function avPatas(ud, t, aire, patalea){
  for(const q of ud.patas){
    const s = Math.sin(t * 3 + q.fase) * 0.08 * aire, k = Math.sin(t * 17 + q.fase) * patalea;
    q.f.rotation.x = -0.4 + 1.05 * aire + s + k * 0.6;
    q.t.rotation.x = 1.5 - 0.65 * aire + k * 0.5;
    q.p.rotation.x = -0.85 + 1.1 * aire + k * 0.4;
  }
}
function avAntenas(ud, t){
  for(const a of ud.antenas){
    a.base.rotation.set(-0.5 + Math.sin(t * 4 + a.s) * 0.1, a.s * 0.45 + Math.sin(t * 2.7 + a.s * 2) * 0.12, 0);
    a.punta.rotation.x = 0.55 + Math.sin(t * 5 + a.s) * 0.12;
  }
}

// ---------- veneno: uno solo, no se acumula ----------
const avVen = {resta: 0, activo: false};
function avEnvenenar(P){
  avVen.resta = AV_VENENO_T;                         // solo reinicia el contador
  if(avVen.activo) return;
  avVen.activo = true;
  let reloj = 0, antes = 0, hp = npc.hp;
  const FX = avParticulas();
  addFx(new THREE.Group(), 1e6, (o, p) => {
    const t = p * 1e6, dt = Math.min(0.05, t - antes); antes = t;
    if(npc.dead || npc.hp > hp + 200) avVen.resta = 0;     // murió o se reinició
    hp = npc.hp;
    if(avVen.resta > 0){
      avVen.resta -= dt; reloj += dt;
      if(reloj >= 0.999){ reloj -= 1; hurtNpc(AV_VENENO_DMG); FX.emitir(12, npc.x, 30, npc.z, 0x8dff2e, 14, 20, 50, 0.7); }
      if(Math.random() < dt * 14) FX.emitir(1, npc.x + rnd(-12, 12), rnd(8, 45), npc.z + rnd(-12, 12), 0x8dff2e, 2, 10, -4, 0.8);
    } else {
      avVen.activo = false; FX.fin = true;
      const f = fx.find(q => q.mesh === o); if(f) f.t = 0;
    }
  });
}

// ---------- muerte: cae, patalea 2 s, se detiene y se hunde ----------
function avMorir(e){
  const ud = e.mesh.userData, P = e.fx, resto = new THREE.Group();
  resto.position.set(e.x, 0, e.z); resto.rotation.y = e.dir; resto.scale.setScalar(AV_ESCALA);
  resto.add(ud.cuerpo);
  const y0 = ud.cuerpo.position.y, lado = Math.random() < 0.5 ? 1 : -1;
  let vy = 14, y = y0, antes = 0, tierra = -1, fin = false;
  P.emitir(40, e.x, y0 * AV_ESCALA, e.z, 0xf2b52c, 30, 30, 70, 1);
  addFx(resto, 9, (o, p) => {
    if(fin) return;
    const t = p * 9, dt = Math.min(0.05, t - antes); antes = t;
    const para = avS(t / 0.35);                       // las alas se frenan
    avAlas(ud, t, 1 - para);
    if(tierra < 0){
      vy -= 85 * dt; y += vy * dt;
      ud.giro.rotation.z += lado * dt * 2.6; ud.giro.rotation.x = Math.sin(t * 4) * 0.2;
      avPatas(ud, t, 1, 0.3);
      if(y <= 10){ tierra = t; vy = 30; y = 10; P.emitir(45, o.position.x, 2, o.position.z, 0xc2a374, 34, 26, 70, 0.9); shake = Math.max(shake, 0.2); }
    } else {
      vy -= 160 * dt; y = Math.max(10, y + vy * dt); if(y <= 10) vy = Math.abs(vy) > 25 ? -vy * 0.3 : 0;
      const u = t - tierra, k = Math.min(1, dt * 7);
      ud.giro.rotation.z += (lado * 2.7 - ud.giro.rotation.z) * k;     // queda panza arriba
      ud.giro.rotation.x += (0 - ud.giro.rotation.x) * k;
      const fuerza = 1 - avS((u - 1.4) / 0.6);
      avPatas(ud, u * (0.6 + fuerza * 0.4), 0.8, fuerza * 0.8);
      ud.abdomen.rotation.x = -0.35 * avS(u) + Math.sin(u * 9) * 0.08 * fuerza;
      const hunde = avS((u - 2.6) / 1.6);
      if(hunde > 0 && hunde < 0.9) P.emitir(3, o.position.x + rnd(-22, 22), 1, o.position.z + rnd(-22, 22), 0x9a7048, 9, 22, 70, 0.9);
      ud.cuerpo.position.y = y - 40 * hunde;
      if(u >= 4.3){ fin = true; o.visible = false; P.fin = true; }
      return;
    }
    ud.cuerpo.position.y = y;
  });
}

// ---------- nombre según lo escrito, y solo 2 mensajes ----------
const avCaja = document.getElementById('txt');
if(avCaja) avCaja.addEventListener('input', () => { window.avEscrito = avCaja.value; });
function avFiltrarLog(){
  if(window.avLogListo) return;
  window.avLogListo = true;
  const original = window.log;
  window.log = t => {
    if(/Apareció.*(Avispa|Avispón)/.test(t)) return original(window.avNombre === 'Avispón' ? '🐝 ¡Un avispón aparece en la arena!' : '🐝 ¡Una avispa aparece en la arena!');
    if(/derrotó a (Avispa|Avispón)!/.test(t)) return;
    original(t);
  };
}

window.ENTIDADES.avispa = {
  nombre: 'Avispa',
  alias: ['avispa', 'avispas', 'avispon', 'avispón', 'avispones', 'wasp', 'hornet'],
  descripcion: 'avispa gigante voladora',
  tipo: 'unidad', count: 1, spawnPadding: 60, movimientoPropio: true,
  hp: 1500, dmg: 75, rate: 1, rng: 12, spd: AV_VEL, r: 14,
  build: avBuild,

  init(e){
    avFiltrarLog();
    window.avNombre = e.nombreDicho = /avisp[oó]n/i.test(window.avEscrito || '') ? 'Avispón' : 'Avispa';
    window.avEscrito = ''; e.txt = e.nombreDicho;
    e.x = clamp(e.x, -A + AV_MURO, A - AV_MURO); e.z = clamp(e.z, -A + AV_MURO, A - AV_MURO);
    e.mesh.position.set(e.x, 0, e.z);
    e.dir = Math.atan2(npc.x - e.x, npc.z - e.z); e.rot = e.dir;
    e.estado = 'asomando'; e.te = 0; e.vx = 0; e.vz = 0; e.an = 1; e.golpes = 0; e.atkPrev = 0; e.hpPrev = e.hp; e.vuelo = 0; e.polvo = 0;
    e.lado = Math.random() < 0.5 ? 1 : -1;
    // durante el pisotón cuenta como voladora (no la alcanza); el rayo sí
    Object.defineProperty(e, 'volador', {configurable: true, get: () => npc.pose === 'stomp'});
    const ud = e.mesh.userData;
    ud.cuerpo.position.y = -35; avAlas(ud, 0, 0); avPatas(ud, 0, 0, 0); avAntenas(ud, 0);
    e.fx = avParticulas();
  },

  onDestroy(e){
    if(e.hp > 0){ e.fx.fin = true; avVen.resta = 0; return; }      // reinicio de partida
    log(e.nombreDicho === 'Avispón' ? '🐝 Avispón ha sido derrotado...' : '🐝 Avispa ha sido derrotada...');
    avMorir(e);
  },

  update(e, dt){
    dt = Math.min(dt, 0.05);
    const ud = e.mesh.userData, cu = ud.cuerpo, P = e.fx, t = e.t;
    const dx = npc.x - e.x, dz = npc.z - e.z, d = Math.hypot(dx, dz) || 1;
    const giro = a => Math.atan2(Math.sin(a - e.dir), Math.cos(a - e.dir));
    avAntenas(ud, t);
    e.mesh.rotation.y = e.dir; e.rot = e.dir;

    if(e.estado === 'asomando'){                       // 1 s emerge + 1 s quieta
      e.busy = true; e.te += dt;
      const sube = avS(e.te);
      cu.position.y = -35 + (AV_SUELO + 35) * sube;
      if(e.te < 1.05){ P.emitir(5, e.x + rnd(-20, 20), 1, e.z + rnd(-28, 28), Math.random() < 0.5 ? 0x8a6038 : 0xc09a6a, 15, 40, 95, 1); shake = Math.max(shake, 0.1); }
      const prepara = avS((e.te - 1.5) / 0.5);
      avAlas(ud, t, prepara); avPatas(ud, t, 0, 0);
      ud.abdomen.rotation.x = Math.sin(e.te * 8) * 0.07 * (1 - prepara);
      ud.cabeza.rotation.z = Math.sin(e.te * 6) * 0.12;
      if(e.te >= 2){ e.estado = 'normal'; e.cd = 0.8; e.hpPrev = e.hp; P.emitir(40, e.x, 3, e.z, 0xd9c09a, 40, 16, 30, 0.8); }
      return;
    }

    e.vuelo = Math.min(1, e.vuelo + dt / 0.8);
    e.dir += clamp(giro(Math.atan2(dx, dz)) * 5, -3.2, 3.2) * dt;

    // dos picaduras: 0 = aguijón curvado por debajo, 1 = embestida
    if(e.atk > e.atkPrev + 0.02){ e.an = 0; e.ataque = e.golpes++ % 2; e.pego = false; }
    e.atkPrev = e.atk; e.an = Math.min(1, e.an + dt / 0.65);
    const golpe = e.an < 1 ? avS(e.an / 0.3) * (1 - avS((e.an - 0.5) / 0.5)) : 0;
    const prep = e.an >= 1 && d <= e.r + 36 + e.rng && !npc.dead ? avS(1 - e.cd / 0.35) : 0;

    // vuelo con inercia: se acerca y luego revolotea alrededor
    let qx, qz;
    if(npc.dead){ qx = 0; qz = 0; }
    else if(d > 75){ qx = dx / d * AV_VEL; qz = dz / d * AV_VEL; }
    else { const k = (d - 46) * 2.2, orb = golpe > 0.1 ? 0 : 26 * e.lado; qx = dx / d * k - dz / d * orb; qz = dz / d * k + dx / d * orb; }
    const suave = Math.min(1, dt * 3);
    e.vx += (qx - e.vx) * suave; e.vz += (qz - e.vz) * suave;
    const lim = A - AV_MURO;
    e.x = clamp(e.x + e.vx * dt * avS(e.vuelo), -lim, lim); e.z = clamp(e.z + e.vz * dt * avS(e.vuelo), -lim, lim);
    e.mesh.position.x = e.x; e.mesh.position.z = e.z;
    if(Math.random() < dt * 0.35) e.lado = -e.lado;

    // postura: se inclina con la velocidad
    const avanza = (e.vx * Math.sin(e.dir) + e.vz * Math.cos(e.dir)) / AV_VEL;
    const deriva = (e.vx * Math.cos(e.dir) - e.vz * Math.sin(e.dir)) / AV_VEL;
    const pica = e.ataque === 0 ? golpe : 0, embiste = e.ataque === 1 ? golpe : 0;
    const base = AV_SUELO + (AV_ALTURA - AV_SUELO) * avS(e.vuelo);
    cu.position.set(Math.sin(t * 2.3) * 2.5, base + Math.sin(t * 4.1) * 3 * e.vuelo - embiste * 10 + prep * 5 - (e.atk > 0 ? 5 : 0), embiste * 14 - prep * 6);
    ud.giro.rotation.x += (avanza * 0.3 - pica * 0.55 + embiste * 0.15 - prep * 0.25 - ud.giro.rotation.x) * Math.min(1, dt * 10);
    ud.giro.rotation.z += (-deriva * 0.5 - ud.giro.rotation.z) * suave;
    // el abdomen se curva hacia delante para clavar el aguijón
    ud.abdomen.rotation.x = -0.18 + Math.sin(t * 5) * 0.06 - pica * 1.05 - embiste * 0.75 - prep * 0.25;
    ud.cola.rotation.x = -0.12 - pica * 0.85 - embiste * 0.55 - prep * 0.2;
    ud.cabeza.rotation.set(Math.sin(t * 2) * 0.08 + pica * 0.3, 0, Math.sin(t * 1.4) * 0.1);
    for(const m of ud.mandibulas) m.q.rotation.y = m.s * (prep * 0.5 + Math.max(0, Math.sin(t * 7)) * 0.15);
    avAlas(ud, t, 1); avPatas(ud, t, avS(e.vuelo), 0);

    if(golpe > 0.85 && !e.pego && !npc.dead){
      e.pego = true;
      avEnvenenar();
      P.emitir(28, npc.x, 30, npc.z, 0x8dff2e, 26, 26, 70, 0.7);
      P.emitir(16, npc.x, 30, npc.z, 0xffd24a, 40, 22, 40, 0.35);
      shake = Math.max(shake, 0.22);
    }
    e.polvo -= dt;
    if(e.polvo <= 0){                                  // polvo que levantan las alas
      e.polvo = 0.08;
      const a = rnd(0, 6.28);
      P.emitir(2, e.x + Math.cos(a) * 20, 2, e.z + Math.sin(a) * 20, 0xd9c7a0, 16, 8, 14, 0.6);
    }
    if(Math.random() < dt * 5){ e.mesh.updateMatrixWorld(true); const q = ud.punta.getWorldPosition(new THREE.Vector3()); P.emitir(1, q.x, q.y, q.z, 0x8dff2e, 1, 0, 55, 0.9); }
    if(e.hp < e.hpPrev - 0.01) P.emitir(26, e.x, cu.position.y * AV_ESCALA, e.z, 0xf2b52c, 32, 30, 85, 0.8);
    e.hpPrev = e.hp;
  },

  info(e){ return e.estado === 'asomando' ? 'emergiendo' : 'zumbando'; }
};
