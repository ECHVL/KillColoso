// =====================================================================
//  ENTIDAD: FANTASMA (fantasma.js)
//  Sábana translúcida con física de tela. Aparece en la esquina más
//  lejana al Coloso, vuela hacia él, lo asusta una sola vez y se va.
//  No tiene vida: el Coloso lo ignora.
// =====================================================================
const FAN = {
  danio: 1800,          // daño del susto (único ataque)
  velocidad: 60,        // el Coloso va a 30
  aparicion: 2,         // segundos de fade in
  susto: 1,             // segundos con la cara gigante
  salida: 0.9,          // segundos para desvanecerse
  distancia: 55,        // a qué distancia del Coloso asusta
  opacidad: 0.68,       // transparencia de la manta
  alturaGigante: 119,   // igual que el Coloso
  viento: 1,            // fuerza de la brisa sobre la tela
  rastro: 220           // partículas de la estela
};

window.ENTIDADES = window.ENTIDADES || {};

const FAN_COLS = 40, FAN_FILAS = 26, FAN_FIJAS = 10;   // resolución de la tela
const FAN_CACHE = {};
const fanS = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

// Forma de reposo: cabeza redonda, dos bultos como manitas y falda con pliegues
function fanReposo(fila, a){
  let r, y;
  if(fila <= FAN_FIJAS){
    const f = fila / FAN_FIJAS * Math.PI / 2;
    r = 0.15 + 8.6 * Math.sin(f); y = 25 + 9 * Math.cos(f);
  } else {
    const s = (fila - FAN_FIJAS) / (FAN_FILAS - FAN_FIJAS);
    y = 25 - 22 * s;
    r = 8.75 + 4.5 * s + Math.sin(a * 7) * 1.7 * s + Math.sin(a * 3 + 1) * 0.8 * s;
    const brazo = Math.exp(-Math.pow((Math.abs(a) - 1.25) / 0.32, 2));
    r += brazo * 6.5 * Math.exp(-Math.pow((y - 17) / 3.6, 2));
    y += Math.sin(a * 6) * 1.6 * s * s;
  }
  return [Math.sin(a) * r, y, Math.cos(a) * r];      // a = 0 es el frente (+z)
}

// Tela con la cara pintada (se genera una sola vez)
function fanTextura(){
  if(FAN_CACHE.tela) return FAN_CACHE.tela;
  const W = 512, H = 256, d = new Uint8Array(W * H * 4);
  const ovalo = (x, y, cx, cy, rx, ry, g) => {
    const c = Math.cos(g), s = Math.sin(g), dx = x - cx, dy = y - cy;
    return Math.hypot((dx * c + dy * s) / rx, (-dx * s + dy * c) / ry);
  };
  for(let j = 0; j < H; j++){
    const f = j / (H - 1) * FAN_FILAS, i0 = Math.min(FAN_FILAS - 1, Math.floor(f));
    const y = fanReposo(i0, 0)[1] + (fanReposo(i0 + 1, 0)[1] - fanReposo(i0, 0)[1]) * (f - i0);
    for(let i = 0; i < W; i++){
      const a = (i / (W - 1) - 0.5) * Math.PI * 2, x = a * 8.5;
      const pliegue = Math.sin(a * 7) * 0.08 * clamp((24 - y) / 12, 0, 1);
      const grano = ((i * 13 + j * 7) % 5) * 0.006;
      const luz = 0.9 + pliegue + grano + clamp((y - 12) / 60, -0.1, 0.1);
      let r = 228 * luz, g = 238 * luz, b = 252 * luz;
      // ojos caídos y boca triste
      const ojo = Math.min(ovalo(x, y, -3.1, 27.2, 1.5, 2.4, -0.45), ovalo(x, y, 3.1, 27.2, 1.5, 2.4, 0.45));
      const boca = ovalo(x, y + x * x * 0.17, 0, 21.8, 3, 1.5, 0);
      const h = Math.min(ojo, boca);
      if(h < 1){ const k = 6 + 22 * h * h * h; r = k * 0.7; g = k * 0.8; b = k * 1.4; }
      else if(h < 1.35){ const k = 0.55 + (h - 1) / 0.35 * 0.45; r *= k; g *= k; b *= k; }
      d.set([Math.min(255, r), Math.min(255, g), Math.min(255, b), 255], (j * W + i) * 4);
    }
  }
  const t = new THREE.DataTexture(d, W, H, THREE.RGBAFormat);
  t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  return FAN_CACHE.tela = t;
}

// ---------- Tela con física (integración de Verlet) ----------
function fanTela(){
  const N = FAN_COLS, F = FAN_FILAS + 1, total = N * F;
  const pos = new Float32Array(total * 3), ant = new Float32Array(total * 3), rep = new Float32Array(total * 3);
  for(let j = 0; j < F; j++) for(let i = 0; i < N; i++) rep.set(fanReposo(j, (i / N - 0.5) * Math.PI * 2), (j * N + i) * 3);
  pos.set(rep); ant.set(rep);
  const lazos = [];
  const lazo = (a, b) => lazos.push([a, b, Math.hypot(rep[a*3] - rep[b*3], rep[a*3+1] - rep[b*3+1], rep[a*3+2] - rep[b*3+2])]);
  for(let j = 0; j < F; j++) for(let i = 0; i < N; i++){
    const p = j * N + i;
    if(j < F - 1){ lazo(p, p + N); lazo(p, (j + 1) * N + (i + 1) % N); }
    lazo(p, j * N + (i + 1) % N);
  }
  const geo = new THREE.BufferGeometry(), verts = new Float32Array((N + 1) * F * 3), uv = [], idx = [];
  for(let j = 0; j < F; j++) for(let i = 0; i <= N; i++){
    uv.push(i / N, j / FAN_FILAS);
    if(j < F - 1 && i < N){ const a = j * (N + 1) + i, b = a + N + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  }
  geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  const g = new THREE.Group();
  const mats = [THREE.BackSide, THREE.FrontSide].map((side, n) => {
    const m = new THREE.MeshStandardMaterial({map: fanTextura(), emissive: 0x536d99, emissiveIntensity: 0.55,
      transparent: true, opacity: 0, depthWrite: false, side, roughness: 1});
    const malla = new THREE.Mesh(geo, m); malla.renderOrder = 2 + n; malla.frustumCulled = false; g.add(malla);
    return m;
  });
  return {g, geo, mats, pos, ant, rep, lazos, verts};
}

// velZ = velocidad de vuelo: el aire empuja la tela hacia atrás
function fanFisica(c, t, dt, velZ){
  const {pos, ant, rep, lazos} = c, N = FAN_COLS, h = Math.min(dt, 1 / 30), h2 = h * h;
  for(let p = FAN_FIJAS * N; p < pos.length / 3; p++){
    const k = p * 3, s = (Math.floor(p / N) - FAN_FIJAS) / (FAN_FILAS - FAN_FIJAS);
    const fase = rep[k] * 0.22 + rep[k + 2] * 0.22 + rep[k + 1] * 0.3;
    const f = [
      Math.sin(t * 2.6 + fase) * 16 * s * FAN.viento,
      -30 * s + Math.sin(t * 4 + fase * 2) * 7 * s,
      Math.cos(t * 2.1 + fase) * 13 * s * FAN.viento - velZ * 1.5 * s
    ];
    const firme = 0.09 * (1 - s) + 0.012;            // memoria de la forma
    for(let e = 0; e < 3; e++){
      const x = pos[k + e], v = (x - ant[k + e]) * 0.93;
      ant[k + e] = x;
      pos[k + e] = x + v + f[e] * h2 + (rep[k + e] - x) * firme;
    }
  }
  for(let it = 0; it < 3; it++) for(const [a, b, largo] of lazos){
    const fa = a >= FAN_FIJAS * N, fb = b >= FAN_FIJAS * N;
    if(!fa && !fb) continue;
    const i = a * 3, j = b * 3, dx = pos[j] - pos[i], dy = pos[j+1] - pos[i+1], dz = pos[j+2] - pos[i+2];
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1, m = (d - largo) / d / (fa && fb ? 2 : 1);
    if(fa){ pos[i] += dx * m; pos[i+1] += dy * m; pos[i+2] += dz * m; }
    if(fb){ pos[j] -= dx * m; pos[j+1] -= dy * m; pos[j+2] -= dz * m; }
  }
  for(let j = 0; j <= FAN_FILAS; j++) for(let i = 0; i <= N; i++){
    const k = (j * N + i % N) * 3;
    if(pos[k + 1] < 0.5) pos[k + 1] = 0.5;
    c.verts.set([pos[k], pos[k + 1], pos[k + 2]], (j * (N + 1) + i) * 3);
  }
  c.geo.attributes.position.needsUpdate = true;
  c.geo.computeVertexNormals();
}

// ---------- Partículas de ectoplasma ----------
function fanBrillo(){
  if(FAN_CACHE.punto) return FAN_CACHE.punto;
  const N = 32, d = new Uint8Array(N * N * 4);
  for(let y = 0; y < N; y++) for(let x = 0; x < N; x++){
    const r = Math.hypot(x - 15.5, y - 15.5) / 15.5;
    d.set([255, 255, 255, 255 * Math.pow(clamp(1 - r, 0, 1), 1.5)], (y * N + x) * 4);
  }
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat); t.needsUpdate = true;
  return FAN_CACHE.punto = t;
}
function fanPuntos(n, tam){
  const geo = new THREE.BufferGeometry(), pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  // mezcla aditiva: color negro = invisible
  const mat = new THREE.PointsMaterial({size: tam, map: fanBrillo(), vertexColors: true, transparent: true,
    depthWrite: false, blending: THREE.AdditiveBlending});
  const p = new THREE.Points(geo, mat); p.frustumCulled = false;
  const datos = [];
  for(let i = 0; i < n; i++) datos.push({vida: 0, max: 1, vx: 0, vy: 0, vz: 0});
  return {p, geo, mat, pos, col, datos, i: 0};
}
function fanEmitir(s, x, y, z, vx, vy, vz, vida){
  const i = s.i = (s.i + 1) % s.datos.length, q = s.datos[i];
  q.vida = q.max = vida; q.vx = vx; q.vy = vy; q.vz = vz;
  s.pos.set([x, y, z], i * 3);
}
function fanMover(s, dt){
  s.datos.forEach((q, i) => {
    q.vida = Math.max(0, q.vida - dt);
    const k = i * 3, b = Math.sin(q.vida / q.max * Math.PI);
    s.pos[k] += q.vx * dt; s.pos[k + 1] += q.vy * dt; s.pos[k + 2] += q.vz * dt;
    s.col.set([0.45 * b, 0.75 * b, b], k);
  });
  s.geo.attributes.position.needsUpdate = s.geo.attributes.color.needsUpdate = true;
}

// ---------- Estados ----------
function fanOpacidad(c, v){ c.mats[0].opacity = v * 0.6; c.mats[1].opacity = v; c.g.visible = v > 0.01; }

function fanEsquina(){
  const m = A - 28;
  let mejor = null;
  for(const [x, z] of [[-m, -m], [m, -m], [-m, m], [m, m]]){
    const d = Math.hypot(x - npc.x, z - npc.z);
    if(!mejor || d > mejor.d) mejor = {x, z, d};
  }
  return mejor;
}

function fanAsustar(e){
  const f = e.fan;
  f.estado = 'susto'; f.te = 0;
  // la cara gigante se planta delante del Coloso, mirando a la cámara
  const x = npc.x + Math.sin(npc.rot) * 42, z = npc.z + Math.cos(npc.rot) * 42;
  const tela = fanTela();
  tela.mats.forEach(m => m.depthTest = false);       // el susto nunca queda tapado
  tela.g.children.forEach((m, n) => m.renderOrder = 20 + n);
  tela.g.position.set(x, 0, z);
  tela.g.rotation.y = Math.atan2(camera.position.x - x, camera.position.z - z);
  scene.add(tela.g); f.cara = tela;
  hurtNpc(FAN.danio);
  shake = Math.max(shake, 0.8);
  ring(npc.x, npc.z, 110, 0xbfdcff);
  for(let i = 0; i < 140; i++){
    const a = rnd(0, 6.28), v = rnd(30, 110);
    fanEmitir(f.estela, x + rnd(-20, 20), rnd(20, 100), z + rnd(-20, 20), Math.cos(a) * v, rnd(-20, 60), Math.sin(a) * v, rnd(0.6, 1.5));
  }
}

window.ENTIDADES.fantasma = {
  nombre: 'Fantasma',
  alias: ['fantasma', 'fantasmita', 'espectro', 'ghost', 'boo'],
  descripcion: 'fantasma de sábana que vuela hacia el Coloso y le da un susto de 1800 de daño',
  tipo: 'unidad',
  volador: true,
  movimientoPropio: true,
  sinEtiqueta: true,
  sinVida: true,
  hp: 1, dmg: 0, rate: 1, rng: 0, spd: FAN.velocidad, r: 10,
  spawnPadding: 28,

  build(){
    const raiz = new THREE.Group(), tela = fanTela();
    const aura = fanPuntos(60, 3.2);
    const sombra = new THREE.Mesh(new THREE.PlaneGeometry(34, 34),
      new THREE.MeshBasicMaterial({map: fanBrillo(), color: 0x8fbfff, transparent: true, opacity: 0, depthWrite: false}));
    sombra.rotation.x = -Math.PI / 2; sombra.position.y = 0.6;
    raiz.add(tela.g, aura.p, sombra);
    raiz.userData = {tela, aura, sombra, h: 36};
    return raiz;
  },

  init(e){
    e.invulnerable = true; e.ignoradoPorColoso = true;
    const q = fanEsquina();
    e.x = q.x; e.z = q.z;
    e.rot = Math.atan2(npc.x - e.x, npc.z - e.z);
    e.mesh.position.set(e.x, 0, e.z);
    e.mesh.rotation.y = e.rot;
    const estela = fanPuntos(FAN.rastro, 4.5);
    scene.add(estela.p);
    e.fan = {estado: 'aparece', te: 0, vel: 0, cara: null, estela, emite: 0};
    ring(e.x, e.z, 45, 0x9fc8ff);
  },

  update(e, dt){
    const f = e.fan, ud = e.mesh.userData;
    e.invulnerable = true; e.ignoradoPorColoso = true;
    dt = Math.min(dt, 0.05);
    f.te += dt;
    const t = e.t;
    let op = 1, velZ = 0;

    if(f.estado === 'aparece'){
      op = fanS(f.te / FAN.aparicion);
      // motas que se juntan desde alrededor para formarlo
      for(let i = 0; i < 2; i++){
        const a = rnd(0, 6.28), r = rnd(18, 32), y = rnd(1, 34);
        fanEmitir(f.estela, e.x + Math.cos(a) * r, y, e.z + Math.sin(a) * r, -Math.cos(a) * r, (18 - y) * 0.6, -Math.sin(a) * r, 1);
      }
      if(f.te >= FAN.aparicion){ f.estado = 'vuela'; f.te = 0; }
    } else if(f.estado === 'vuela'){
      const dx = npc.x - e.x, dz = npc.z - e.z, d = Math.hypot(dx, dz) || 1;
      e.rot = Math.atan2(dx, dz);
      f.vel += (FAN.velocidad - f.vel) * Math.min(1, dt * 2.5);
      const paso = Math.max(0, Math.min(f.vel * dt, d - FAN.distancia));
      e.x += dx / d * paso; e.z += dz / d * paso;
      e.moving = true; velZ = f.vel;
      f.emite += dt * 60;
      for(; f.emite >= 1; f.emite--)
        fanEmitir(f.estela, e.x + rnd(-9, 9), rnd(2, 20), e.z + rnd(-9, 9), rnd(-4, 4), rnd(2, 12), rnd(-4, 4), rnd(0.7, 1.4));
      if(npc.dead){ f.estado = 'salida'; f.te = 0; }
      else if(d <= FAN.distancia + 0.5) fanAsustar(e);
    } else if(f.estado === 'susto'){
      op = 1 - fanS(f.te / 0.2);
      if(f.te >= FAN.susto){ f.estado = 'salida'; f.te = 0; }
    } else {
      op = f.cara ? 0 : 1 - fanS(f.te / FAN.salida);
      if(f.te >= FAN.salida + 0.6){ dropEnt(e); return; }   // espera a que mueran las motas
    }

    const flota = Math.sin(t * 2.3) * 1.3 + (f.estado === 'aparece' ? (op - 1) * 5 : 0);
    e.mesh.position.y = flota;
    ud.tela.g.rotation.x = clamp(velZ / FAN.velocidad, 0, 1) * 0.2;
    ud.tela.g.rotation.z = Math.sin(t * 1.7) * 0.06;
    fanOpacidad(ud.tela, op * FAN.opacidad);
    if(op > 0.01) fanFisica(ud.tela, t, dt, velZ);
    ud.sombra.material.opacity = op * (0.32 + Math.sin(t * 5) * 0.05);
    ud.sombra.position.y = 0.6 - flota;

    // motas que orbitan (en coordenadas locales)
    if(op > 0.5 && Math.random() < dt * 40){
      const a = rnd(0, 6.28), r = rnd(11, 18);
      fanEmitir(ud.aura, Math.cos(a) * r, rnd(3, 30), Math.sin(a) * r, -Math.sin(a) * 8, rnd(3, 9), Math.cos(a) * 8, rnd(0.8, 1.6));
    }
    fanMover(ud.aura, dt);
    fanMover(f.estela, dt);

    if(f.cara){
      const c = f.cara, salida = f.estado === 'salida' ? fanS(f.te / FAN.salida) : 0;
      const u = clamp((f.estado === 'salida' ? 1 : f.te) / 0.18, 0, 1);
      const salto = 1 + 2.2 * Math.pow(u - 1, 3) + 1.2 * Math.pow(u - 1, 2);   // entra con rebote
      const escala = FAN.alturaGigante / 34 * (0.25 + 0.75 * salto) * (1 + salida * 0.25);
      c.g.scale.setScalar(escala);
      c.g.position.y = salida * 25;
      c.g.rotation.z = Math.sin(t * 38) * 0.035 * (1 - salida);      // temblor del susto
      fanOpacidad(c, Math.min(1, u * 2) * (1 - salida) * 0.82);
      fanFisica(c, t * 2.5, dt, 0);
      if(salida >= 1) fanQuitarCara(f);
      else if(salida > 0) for(let i = 0; i < 3; i++)
        fanEmitir(f.estela, c.g.position.x + rnd(-40, 40), rnd(10, 110), c.g.position.z + rnd(-30, 30), 0, rnd(15, 45), 0, rnd(0.4, 0.6));
    }
  },

  onDestroy(e){
    const f = e.fan, ud = e.mesh.userData;
    if(f){
      fanQuitarCara(f);
      scene.remove(f.estela.p); f.estela.geo.dispose(); f.estela.mat.dispose();
      e.fan = null;
    }
    ud.tela.geo.dispose(); ud.tela.mats.forEach(m => m.dispose());
    ud.aura.geo.dispose(); ud.aura.mat.dispose();
    ud.sombra.geometry.dispose(); ud.sombra.material.dispose();
  },

  info(e){
    const s = e.fan && e.fan.estado;
    return s === 'aparece' ? 'apareciendo' : s === 'susto' ? '¡BUU!' : s === 'salida' ? 'desvaneciéndose' : 'acechando al Coloso';
  }
};

function fanQuitarCara(f){
  if(!f.cara) return;
  scene.remove(f.cara.g);
  f.cara.geo.dispose(); f.cara.mats.forEach(m => m.dispose());
  f.cara = null;
}
