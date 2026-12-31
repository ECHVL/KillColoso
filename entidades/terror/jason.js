// =====================================================================
//  ENTIDAD: JASON VOORHEES (`entidades/terror/jason.js`)
//  Asesino enmascarado de película de terror: máscara de hockey blanca
//  con marcas rojas, chaqueta verde oliva, pantalón gris y machete.
//  Ciclo: emerge (intocable) -> persigue -> 3 ataques alternados
//  (tajo, mazazo, estocada) -> cae de espaldas y se hunde.
//  Activar en index.html, antes de interacciones.js:
//  <script src="entidades/terror/jason.js"></script>
// =====================================================================
window.ENTIDADES = window.ENTIDADES || {};
(function(){
// ---------- CONSTANTES AJUSTABLES ----------
const CFG = {
  hp: 3000,
  dmg: 95,          // daño de cada golpe
  cadencia: 1.0,    // segundos por ataque
  impacto: 0.58,    // momento del golpe dentro del ataque (s)
  vel: 34,          // velocidad intermedia
  alcance: 38,      // distancia al Coloso para atacar
  aparicion: 2.0,   // segundos intocable al emerger
  muerte: 2.8,      // duración de la muerte antes de borrarse
  escala: 1         // 1 = 30 unidades de alto
};
const LIM = 150, PIERNA = 13, ZANCADA = 27;
// Color de los efectos (rojo sangre para Jason)
const VERDE = 0xc02020, TIERRA = 0x5b4330;

const suave = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const tramo = (t, a, b) => suave((t - a) / (b - a));
const lerp = (a, b, k) => a + (b - a) * k;

// ---------- MODELO ----------
function unir(padre, material, lista){
  const pos = [], nor = [], col = [], c = new THREE.Color();
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), eu = new THREE.Euler();
  const p = new THREE.Vector3(), s = new THREE.Vector3(1, 1, 1);
  for(const [geo, color, x, y, z, rx = 0, ry = 0, rz = 0] of lista){
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    m.compose(p.set(x, y, z), q.setFromEuler(eu.set(rx, ry, rz)), s);
    g.applyMatrix4(m);
    c.setHex(color);
    const a = g.attributes.position.array, n = g.attributes.normal.array;
    for(let i = 0; i < a.length; i += 3){
      pos.push(a[i], a[i + 1], a[i + 2]);
      nor.push(n[i], n[i + 1], n[i + 2]);
      col.push(c.r, c.g, c.b);
    }
    g.dispose(); geo.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  out.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nor), 3));
  out.setAttribute('color', new THREE.BufferAttribute(new Float32Array(col), 3));
  const mesh = new THREE.Mesh(out, material);
  mesh.castShadow = true;
  padre.add(mesh);
}
function nodo(padre, x, y, z){
  const g = new THREE.Group();
  g.position.set(x, y, z);
  padre.add(g);
  return g;
}

function build(){
  // Paleta de Jason Voorhees
  const ABRIGO = 0x3a4a32, FORRO = 0x2a3826, CUERO = 0x2a1e14, BOTA = 0x141210,
        HUESO = 0xd8d2c2, HIERRO = 0x7a8088, OXIDO = 0x8a1515, SOMBRA = 0x0a0808,
        PANTALON = 0x5c5c54, PANTALON_OSC = 0x444440, PIEL = 0xb08a68, PIEL_OSC = 0x8a6850;
  const tela = new THREE.MeshStandardMaterial({vertexColors: true, flatShading: true, roughness: .85});
  const luz = new THREE.MeshStandardMaterial({color: VERDE, emissive: VERDE, emissiveIntensity: 1});
  const out = new THREE.Group();
  const root = nodo(out, 0, 0, 0);
  root.scale.setScalar(CFG.escala);
  const rig = nodo(root, 0, 0, 0);       // hundirse y embestir
  const body = nodo(rig, 0, 0, 0);       // caída (pivote en los pies)
  const pelvis = nodo(body, 0, PIERNA, 0);

  // Pelvis: cintura del pantalón gris con cinturón
  unir(pelvis, tela, [
    [box(6.4, 2.6, 4.2), PANTALON, 0, 0, 0],
    [box(6.8, 1, 4.4), PANTALON_OSC, 0, 1.2, 0],
    [box(1.2, .9, .5), HIERRO, 0, 1.2, 2.35]
  ]);

  // Piernas: pantalón gris + botas negras
  const pierna = s => {
    const hip = nodo(pelvis, s * 1.8, 0, 0);
    unir(hip, tela, [[cyl(1.7, 1.4, 6.6, 7), PANTALON, 0, -3.2, 0]]);
    const kn = nodo(hip, 0, -6.5, 0);
    unir(kn, tela, [
      [cyl(1.3, 1.1, 3.8, 7), PANTALON, 0, -1.9, 0],
      [cyl(1.4, 1.3, .6, 7), PANTALON_OSC, 0, -3.6, 0],
      [box(2.8, 2.4, 3), BOTA, 0, -4.9, 0],
      [box(3, 1.2, 4.8), BOTA, 0, -6, .9],
      [box(3.1, .5, 4.9), SOMBRA, 0, -6.65, .9]
    ]);
    return {hip, kn};
  };
  const pl = pierna(1), pr = pierna(-1);

  // "Falda" = faldón de la chaqueta verde oliva (abajo de la chaqueta)
  const falda = nodo(pelvis, 0, .6, -2.1);
  unir(falda, tela, [
    [box(7.4, 6.4, .6), ABRIGO, 0, -3.2, 0],
    [box(2.2, 1.8, .65), ABRIGO, -2.4, -7, 0, 0, 0, .2],
    [box(1.8, 2.2, .65), ABRIGO, .2, -7.2, 0],
    [box(2, 1.6, .65), ABRIGO, 2.5, -6.8, 0, 0, 0, -.25],
    [box(.3, 5.6, .7), FORRO, 0, -3.8, 0]
  ]);

  // Torso: chaqueta verde oliva con solapas, botones, bolsillos y camisa interior
  const torso = nodo(pelvis, 0, 1.2, 0);
  const piezas = [
    [cyl(4.9, 3.4, 8.8, 8), ABRIGO, 0, 4.4, 0],
    [box(3.4, 6.6, .7), FORRO, 0, 4, 3.5, -.12],
    [box(11, 2.2, 5.4), ABRIGO, 0, 8.4, -.15],
    [box(3.4, 2.8, .9), FORRO, -2.5, 8.5, 2.6, 0, 0, .5],
    [box(3.4, 2.8, .9), FORRO, 2.5, 8.5, 2.6, 0, 0, -.5],
    [box(.35, .35, .3), FORRO, 1.6, 5.5, 3.65],
    [box(.35, .35, .3), FORRO, 1.6, 4, 3.65],
    [box(.35, .35, .3), FORRO, 1.6, 2.5, 3.65],
    [box(.15, 7.2, .3), FORRO, -3.4, 4.2, 3.4],
    [box(.15, 7.2, .3), FORRO, 3.4, 4.2, 3.4],
    [box(2.2, 1.8, .5), FORRO, -2.8, 2.5, 3.3],
    [box(2.2, 1.8, .5), FORRO, 2.8, 2.5, 3.3],
    [box(2.8, .8, .5), FORRO, 0, 9.8, 2.2, .1]
  ];
  unir(torso, tela, piezas);

  // Cabeza: cráneo calvo + máscara de hockey icónica
  const head = nodo(torso, 0, 9.4, .4);

  // Cráneo calvo (detrás de la máscara)
  unir(head, tela, [
    [sph(2.1, 8), PIEL, 0, 2.4, -.3],
    [sph(1.9, 7), PIEL_OSC, 0, 2.4, -1.2]
  ]);

  // Máscara de hockey: placa blanca con detalles
  unir(head, tela, [
    // placa principal (óvalo)
    [box(4.2, 4.4, .5), HUESO, 0, 2.4, 1.8],
    // remates redondeados arriba/abajo
    [box(3.4, .8, .52), HUESO, 0, 4.7, 1.78],
    [box(3, .7, .52), HUESO, 0, .15, 1.78],
    // rebordes oscuros alrededor de los ojos
    [box(1.4, 1.15, .12), 0xa8a090, -1.15, 2.75, 2.04],
    [box(1.4, 1.15, .12), 0xa8a090, 1.15, 2.75, 2.04],
    // agujeros de los ojos (oscuros)
    [box(1.15, .9, .12), SOMBRA, -1.15, 2.75, 2.05],
    [box(1.15, .9, .12), SOMBRA, 1.15, 2.75, 2.05],
    // chevrones rojos en la frente (marca icónica de Jason)
    [box(.55, .22, .12), OXIDO, -.55, 4.1, 2.06],
    [box(.55, .22, .12), OXIDO, .55, 4.1, 2.06],
    [box(.55, .22, .12), OXIDO, -.55, 3.7, 2.06],
    [box(.55, .22, .12), OXIDO, .55, 3.7, 2.06],
    [box(.55, .22, .12), OXIDO, -.55, 3.3, 2.06],
    [box(.55, .22, .12), OXIDO, .55, 3.3, 2.06],
    // nariz: dos agujeros oscuros
    [box(.3, .5, .12), SOMBRA, -.3, 1.85, 2.06],
    [box(.3, .5, .12), SOMBRA, .3, 1.85, 2.06],
    // boca: cuadrícula de agujeros de ventilación
    [box(.28, .28, .12), SOMBRA, -.75, 1.1, 2.06],
    [box(.28, .28, .12), SOMBRA, -.25, 1.1, 2.06],
    [box(.28, .28, .12), SOMBRA, .25, 1.1, 2.06],
    [box(.28, .28, .12), SOMBRA, .75, 1.1, 2.06],
    [box(.28, .28, .12), SOMBRA, -.75, .7, 2.06],
    [box(.28, .28, .12), SOMBRA, -.25, .7, 2.06],
    [box(.28, .28, .12), SOMBRA, .25, .7, 2.06],
    [box(.28, .28, .12), SOMBRA, .75, .7, 2.06],
    // correillas laterales de la máscara
    [box(.3, 1.8, 2.2), 0xa8a090, -2.1, 2.4, .5],
    [box(.3, 1.8, 2.2), 0xa8a090, 2.1, 2.4, .5],
    // remaches en las correillas
    [sph(.22, 5), SOMBRA, -2.2, 2.4, 1.3],
    [sph(.22, 5), SOMBRA, 2.2, 2.4, 1.3],
    // pelo escaso a los lados (calvo con mechones)
    [box(.5, .8, 1.3), 0x241a10, -1.95, 4.4, -.2],
    [box(.5, .8, 1.3), 0x241a10, 1.95, 4.4, -.2]
  ]);

  // Ojos "brillantes" (efecto de furia/ataque sobre los agujeros de la máscara)
  const ojos = nodo(head, 0, 2.75, 2.15);
  unir(ojos, luz, [
    [box(.65, .45, .08), VERDE, -1.15, 0, 0],
    [box(.65, .45, .08), VERDE, 1.15, 0, 0]
  ]);

  // Brazos: manga de chaqueta verde + antebrazo de piel + mano
  const brazo = s => {
    const sh = nodo(torso, s * 5.2, 7.6, 0);
    unir(sh, tela, [
      [sph(1.9, 6), ABRIGO, 0, 0, 0],
      [cyl(1.5, 1.2, 5.4, 7), ABRIGO, 0, -2.6, 0]
    ]);
    const el = nodo(sh, 0, -5.2, 0);
    unir(el, tela, [
      [cyl(1.25, 1.1, 3.8, 7), ABRIGO, 0, -1.8, 0],
      [cyl(1.15, 1.1, .5, 7), FORRO, 0, -3.7, 0],
      [cyl(1, .95, 1.6, 7), PIEL, 0, -4.6, 0]
    ]);
    const mano = nodo(el, 0, -5.6, 0);
    unir(mano, tela, [[box(1.7, 1.6, 1.7), PIEL, 0, 0, 0]]);
    return {sh, el, mano};
  };
  const al = brazo(1), ar = brazo(-1);

  // Machete en la mano derecha (reemplaza la pala del sepulturero)
  const pala = nodo(ar.mano, 0, 0, .2);
  unir(pala, tela, [
    // mango de madera oscura
    [cyl(.45, .5, 3.5, 7), CUERO, 0, .3, 0],
    // pomo metálico
    [cyl(.6, .6, .35, 7), HIERRO, 0, 2.2, 0],
    // guarda
    [box(2.6, .5, .7), HIERRO, 0, -1.6, 0],
    // hoja principal
    [box(2.2, 8, .35), HIERRO, 0, -5.7, 0],
    // filo claro (lado derecho de la hoja)
    [box(.35, 8, .37), 0x9aa0a8, 1.15, -5.7, 0],
    // punta curva
    [box(2.4, 2, .35), HIERRO, .2, -10.7, 0, 0, 0, -.15],
    [box(1.4, 1.8, .35), HIERRO, .65, -12.2, 0, 0, 0, -.35],
    // manchas de sangre en la hoja
    [box(1.8, 1.3, .38), OXIDO, -.3, -4.5, 0],
    [box(1.4, 1, .39), OXIDO, .2, -7, 0],
    [box(1, .7, .4), OXIDO, .5, -9, 0],
    // goteo de sangre en la punta
    [box(.25, 1.4, .37), OXIDO, .9, -8.5, .05]
  ]);

  // "Farol" (mano izquierda): nodo vacío. Se mantiene el nodo por compatibilidad
  // con la animación que lo hace colgar; Jason no lleva farol.
  const farol = nodo(al.mano, 0, -.8, 0);

  out.userData = {h: 30 * CFG.escala, rig, body, pelvis, torso, head, ojos, falda, farol, luz,
    lL: pl.hip, kL: pl.kn, lR: pr.hip, kR: pr.kn,
    sL: al.sh, eL: al.el, sR: ar.sh, eR: ar.el, wR: ar.mano};
  return out;
}

// ---------- POSES ----------
// [articulación, eje, valor en reposo]. Negativo en x = hacia delante.
const CANALES = {
  tx: ['torso', 'x', .08], ty: ['torso', 'y', 0], tz: ['torso', 'z', 0],
  hx: ['head', 'x', -.14], hy: ['head', 'y', 0], hz: ['head', 'z', 0],
  sR: ['sR', 'x', -.25], sRz: ['sR', 'z', -.18], eR: ['eR', 'x', -.35], wR: ['wR', 'x', -.75],
  sL: ['sL', 'x', -.3], sLz: ['sL', 'z', .22], eL: ['eL', 'x', -.55],
  lL: ['lL', 'x', 0], kL: ['kL', 'x', .04], lR: ['lR', 'x', 0], kR: ['kR', 'x', .04]
};
const NOMBRES = Object.keys(CANALES);

// Cada ataque: preparación -> golpe -> recuperación
const ATAQUES = [
  { // Tajo horizontal
    prep: {ty: -1.15, tx: .1, sR: -1.35, sRz: -.9, eR: -.5, wR: -.9, sL: -.9, lL: -.35, lR: .3, hy: .8},
    golpe: {ty: 1.15, tx: .25, sR: -1.45, sRz: .35, eR: -.1, wR: -1.2, sL: .5, lL: .25, lR: -.45, kR: .4, hy: -.6}
  },
  { // Mazazo vertical
    prep: {tx: -.4, sR: -2.9, sRz: .15, eR: -.55, wR: -.4, sL: -2.3, eL: -.9, hx: -.3, kL: .25, kR: .25},
    golpe: {tx: .7, sR: -.85, sRz: .1, eR: -.1, wR: -.75, sL: -.6, hx: .2, lL: -.5, kL: .8, lR: .35, kR: .35}
  },
  { // Estocada
    prep: {tx: -.1, ty: -.7, sR: .55, eR: -1.7, wR: -.45, sL: -1.3, eL: -.3, lL: -.2, lR: .4, kR: .5, hy: .6},
    golpe: {tx: .45, ty: .35, sR: -1.5, eR: -.05, wR: -1.5, sL: .7, lL: -.75, kL: .7, lR: .65, hy: -.3}
  }
];

// ---------- EFECTOS (game.js libera geometrías y materiales) ----------
const matBasico = (color, op = 1) =>
  new THREE.MeshBasicMaterial({color, transparent: true, opacity: op, depthWrite: false, side: THREE.DoubleSide});

function trozos(x, z, n, color, fuerza, vida = .8, tam = 1.4){
  const g = new THREE.Group(), datos = [];
  g.position.set(x, 0, z);
  for(let i = 0; i < n; i++){
    const m = new THREE.Mesh(box(tam, tam, tam), matBasico(color));
    const a = rnd(0, 6.28), v = rnd(.3, 1) * fuerza;
    datos.push({vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: rnd(.7, 1.5) * fuerza, k: rnd(.5, 1.2)});
    g.add(m);
  }
  addFx(g, vida, (grupo, p) => {
    const t = p * vida;
    grupo.children.forEach((m, i) => {
      const d = datos[i];
      m.position.set(d.vx * t, Math.max(.4, d.vy * t - 45 * t * t), d.vz * t);
      m.rotation.set(t * 7 * d.k, t * 5, 0);
      m.scale.setScalar(d.k * (1 - p * p));
    });
  });
}
function grieta(x, z, r, vida){
  const g = new THREE.Group();
  g.position.set(x, .35, z);
  for(let i = 0; i < 7; i++){
    const largo = r * rnd(.6, 1), a = i / 7 * 6.28 + rnd(-.3, .3);
    const m = new THREE.Mesh(box(largo, .15, rnd(.5, 1.1)), matBasico(0x1c140d));
    m.position.set(Math.cos(a) * largo / 2, 0, Math.sin(a) * largo / 2);
    m.rotation.y = -a;
    g.add(m);
  }
  addFx(g, vida, (grupo, p) => {
    grupo.scale.setScalar(suave(p * 8));
    grupo.children.forEach(m => { m.material.opacity = 1 - tramo(p, .6, 1); });
  });
}
// Anillo que se cierra: avisa el golpe
function aviso(x, z, r, vida){
  const m = new THREE.Mesh(new THREE.RingGeometry(.86, 1, 28), matBasico(VERDE, 0));
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, 1, z);
  addFx(m, vida, (o, p) => { o.scale.setScalar(r * (1.8 - p)); o.material.opacity = .8 * p; });
}
function estela(x, z, rot){
  const m = new THREE.Mesh(new THREE.RingGeometry(10, 21, 18, 1, -2.7, 2.3), matBasico(VERDE, .7));
  m.rotation.set(-Math.PI / 2, 0, rot);
  m.position.set(x, 17, z);
  m.material.blending = THREE.AdditiveBlending;
  addFx(m, .25, (o, p) => { o.material.opacity = .7 * (1 - p); o.scale.setScalar(.9 + p * .25); });
}

// ---------- LÓGICA ----------
function golpear(e, s){
  const dx = npc.x - e.x, dz = npc.z - e.z, d = Math.hypot(dx, dz) || 1;
  const px = e.x + dx / d * 17, pz = e.z + dz / d * 17;
  if(s.atk === 0) estela(e.x, e.z, e.rot);
  if(s.atk === 1){ grieta(px, pz, 14, 1.6); ring(px, pz, 30, VERDE); trozos(px, pz, 9, TIERRA, 30); }
  if(s.atk === 2) beam(e.x, 15, e.z, e.x + dx / d * 30, 17, e.z + dz / d * 30, VERDE, 1.2, .2);
  if(d <= CFG.alcance + 10){
    hurtNpc(CFG.dmg);
    boom(npc.x - dx / d * 14, 26, npc.z - dz / d * 14, 14, VERDE, .28);
    shake = Math.max(shake, s.atk === 1 ? .55 : .3);
  }
}

function morir(e){
  const s = e.sp;
  if(!s || s.muerto) return true;
  s.muerto = true; s.t = 0; s.fase = 0;
  e.estado = 'muriendo';
  e.invulnerable = true; e.ignoradoPorColoso = true;
  e.hp = 0; e.hpRespaldo = 0;
  // Si no hay sitio detrás (muro), cae hacia delante
  const bx = e.x - Math.sin(e.rot) * 34, bz = e.z - Math.cos(e.rot) * 34;
  s.dir = Math.max(Math.abs(bx), Math.abs(bz)) > 172 ? 1 : -1;
  boom(e.x, 18, e.z, 20, VERDE, .5);
  log('🏒 Jason ha sido derrotado...');
  return true; // game.js no lo borra todavía
}

function update(e, dt){
  const ud = e.mesh && e.mesh.userData, s = e.sp;
  if(!ud || !s) return;
  dt = Math.min(dt, .05);
  e.busy = true;               // el daño lo controla este archivo
  s.reloj += dt; s.t += dt;

  const P = s.pose;
  for(const n of NOMBRES) P[n] = CANALES[n][2];
  let y = 0, z = 0, caida = 0, rapidez = 14, brillo = 1;
  const dx = npc.x - e.x, dz = npc.z - e.z, dist = Math.hypot(dx, dz) || 1;

  if(s.muerto){
    const t = s.t, T1 = CFG.muerte;
    const tambaleo = 1 - tramo(t, .35, .7);
    P.tz = Math.sin(t * 22) * .2 * tambaleo;
    P.hz = Math.sin(t * 17) * .35 * tambaleo;
    const c = clamp((t - .35) / .75, 0, 1);
    let ang = c * c * 1.52;                                        // acelera al caer
    if(t > 1.1 && t < 1.45) ang -= Math.sin((t - 1.1) / .35 * Math.PI) * .12; // rebote
    caida = s.dir * ang;
    y = 2.8 * c * c - tramo(t, 1.6, T1) * 9;
    P.sR = lerp(-1.2, -2.15, c); P.sL = lerp(-.9, -2.4, c);
    if(s.dir > 0){ P.sR = P.sL = -2.9; }
    P.sRz = -.7 * c; P.sLz = .8 * c; P.hx = -.4 * s.dir * c;
    P.lL = -.25 * c; P.kR = .5 * c;
    brillo = 1 - tramo(t, 1.2, 2.2);
    if(s.fase === 0 && t > 1.1){
      s.fase = 1;
      const cx = e.x + Math.sin(e.rot) * 14 * s.dir, cz = e.z + Math.cos(e.rot) * 14 * s.dir;
      ring(cx, cz, 28, 0x9a8a70); trozos(cx, cz, 10, TIERRA, 24);
      grieta(cx, cz, 18, 2); shake = Math.max(shake, .45);
    }
    if(s.fase === 1 && t > 1.7){ s.fase = 2; trozos(e.x, e.z, 12, TIERRA, 18, 1); ring(e.x, e.z, 24, VERDE); }
    if(t >= T1){ dropEnt(e); return; }
  } else if(e.estado === 'emergiendo'){
    const k = s.t / CFG.aparicion;
    y = -32 * (1 - tramo(k, 0, .62));
    const alza = tramo(k, .58, .85);
    P.sR = lerp(-2.6, -2.95, alza); P.wR = lerp(.2, -.25, alza); P.eR = lerp(-.9, -.15, alza);
    P.sL = lerp(-2.4, -.5, alza); P.tx = lerp(.45, -.18, alza); P.hx = lerp(.5, -.3, alza);
    rapidez = 22; brillo = 1 + 2 * alza;
    if(k < .62){
      y += Math.sin(s.reloj * 40) * .35;
      s.polvo -= dt;
      if(s.polvo <= 0){ s.polvo = .2; trozos(e.x, e.z, 5, TIERRA, 22); shake = Math.max(shake, .2); }
    }
    if(s.fase === 0 && k > .82){
      s.fase = 1; ring(e.x, e.z, 45, VERDE); boom(e.x, 33, e.z, 16, VERDE, .45);
      shake = Math.max(shake, .45);
    }
    if(s.t >= CFG.aparicion){ e.estado = 'activo'; s.t = 0; }
  } else {
    if(!npc.dead) e.rot = turn(e.rot, Math.atan2(dx, dz), Math.min(1, dt * 8));
    let anda = 0;
    if(s.atk >= 0){
      // Ataque en curso
      s.ta += dt;
      const A0 = ATAQUES[s.atk], t = s.ta, I = CFG.impacto;
      const prep = tramo(t, 0, I - .14), golpe = tramo(t, I - .1, I + .03), vuelve = tramo(t, I + .18, CFG.cadencia);
      for(const n in A0.golpe){
        const base = CANALES[n][2], a = A0.prep[n] !== undefined ? A0.prep[n] : base;
        P[n] = lerp(lerp(lerp(base, a, prep), A0.golpe[n], golpe), base, vuelve);
      }
      const empuje = golpe * (1 - vuelve);
      y = s.atk === 1 ? -1.8 * empuje : -.8 * empuje;
      z = (s.atk === 2 ? 8 : 2.5) * empuje - 1.5 * prep * (1 - golpe);
      rapidez = 30; brillo = 1 + 2.5 * prep * (1 - vuelve);
      if(!s.dio && t >= I && !npc.dead){ s.dio = true; golpear(e, s); }
      if(t >= CFG.cadencia){ s.sobra = Math.min(.05, t - CFG.cadencia); s.atk = -1; }
    }
    if(s.atk < 0 && !npc.dead){
      if(dist <= CFG.alcance){
        s.atk = s.sig; s.sig = (s.sig + 1) % ATAQUES.length;
        s.ta = s.sobra; s.sobra = 0; s.dio = false;
        aviso(npc.x - dx / dist * 14, npc.z - dz / dist * 14, 11, CFG.impacto);
      } else {
        const paso = Math.min(CFG.vel * dt, dist - CFG.alcance + .5);
        e.x = clamp(e.x + dx / dist * paso, -LIM, LIM);
        e.z = clamp(e.z + dz / dist * paso, -LIM, LIM);
        e.moving = true;
        s.paso += paso / ZANCADA * Math.PI * 2;
        anda = 1;
      }
    }
    // Si el Coloso se le echa encima, retrocede
    if(!npc.dead && dist < 28){
      e.x = clamp(e.x - dx / dist * CFG.vel * dt, -LIM, LIM);
      e.z = clamp(e.z - dz / dist * CFG.vel * dt, -LIM, LIM);
    }
    if(anda){
      const a = Math.sin(s.paso), c = Math.cos(s.paso);
      P.lL = a * .55; P.lR = -a * .55;
      P.kL = .08 + Math.max(0, -c) * .85; P.kR = .08 + Math.max(0, c) * .85;
      y = -PIERNA * (1 - Math.cos(a * .55));
      P.ty = a * .17; P.tz = c * .06; P.tx = .2;
      P.hy = -a * .14; P.hz = -c * .05;
      P.sR = -.3 + a * .25; P.sL = -.45 - a * .2;
      const lado = a >= 0 ? 1 : -1;
      if(lado !== s.lado){
        s.lado = lado;
        trozos(e.x, e.z, 3, 0x8a7a5c, 9, .35, 1);
        shake = Math.max(shake, .07);
      }
    } else if(s.atk < 0){
      // Reposo: respira, vigila, ladea la cabeza y alza el machete
      const r = s.reloj, tic = Math.max(0, Math.sin(r * .7)) ** 6;
      P.tx += Math.sin(r * 2.2) * .035; y = Math.sin(r * 2.2) * .12;
      P.hy = Math.sin(r * .9) * .5; P.hz = tic * .35;
      P.sL -= tic * 1.1; P.eL -= tic * .3;
    }
    if(e.hp < s.hpPrev) s.dolor = .25;
  }
  s.hpPrev = e.hp;
  if(s.dolor > 0 && !s.muerto){
    s.dolor -= dt;
    const d = Math.max(0, s.dolor) * 4;
    P.tx -= d * .3; P.hx -= d * .4; P.tz += Math.sin(s.reloj * 60) * d * .12;
  }

  // Aplicar pose con suavizado (nunca hay saltos)
  const k = 1 - Math.exp(-rapidez * dt);
  for(const n of NOMBRES){
    const c = CANALES[n], rot = ud[c[0]].rotation;
    rot[c[1]] += (P[n] - rot[c[1]]) * k;
  }
  ud.rig.position.y += (y - ud.rig.position.y) * (s.muerto ? 1 : k);
 ud.rig.position.z += (z - ud.rig.position.z) * k;
  ud.body.rotation.x = caida;

  // Movimiento secundario: faldón de la chaqueta con resorte
  const vel = e.moving ? 1 : 0;
  const metaF = .08 + vel * .55 + (s.atk >= 0 ? .25 : 0) + Math.sin(s.reloj * 3) * .05;
  s.vf += ((metaF - s.fa) * 90 - s.vf * 9) * dt; s.fa += s.vf * dt;
  ud.falda.rotation.x = s.muerto ? 0 : s.fa;
  const brazo = ud.sL.rotation.x + ud.eL.rotation.x + ud.torso.rotation.x;
  s.vl += ((-brazo + Math.sin(s.reloj * 4) * .12 * (1 + vel) - s.la) * 50 - s.vl * 4) * dt;
  s.la += s.vl * dt;
  ud.farol.rotation.x = s.la;

  ud.luz.emissiveIntensity = brillo * (.85 + Math.sin(s.reloj * 13) * .15);
  ud.ojos.scale.setScalar(.75 + brillo * .25);
}

window.ENTIDADES.jason = {
  nombre: 'Jason Voorhees',
  alias: ['jason', 'voorhees', 'jason voorhees'],
  descripcion: 'asesino enmascarado con machete y chaqueta verde oliva',
  tipo: 'unidad',
  hp: CFG.hp, dmg: CFG.dmg, rate: CFG.cadencia, rng: 0, spd: CFG.vel, r: 8,
  movimientoPropio: true,
  spawnPadding: 45,
  build,
  init(e){
    e.estado = 'emergiendo';
    e.h = 30 * CFG.escala;
    e.rot = Math.atan2(npc.x - e.x, npc.z - e.z);
    const pose = {};
    for(const n of NOMBRES) pose[n] = CANALES[n][2];
    e.sp = {pose, t: 0, reloj: 0, fase: 0, polvo: 0, atk: -1, sig: 0, ta: 0, sobra: 0, dio: false,
      paso: 0, lado: 1, dolor: 0, hpPrev: e.hp, muerto: false, dir: -1, fa: 0, vf: 0, la: 0, vl: 0};
    e.mesh.userData.rig.position.y = -32;
    e.mesh.rotation.y = e.rot;
    grieta(e.x, e.z, 17, CFG.aparicion + .6);
    ring(e.x, e.z, 30, VERDE);
    log('🏒 ¡Jason ha sido invocado!');
  },
  update,
  onBeforeKill: morir,
  onDestroy(e){
    if(!e || !e.mesh) return;
    const mats = new Set();
    e.mesh.traverse(o => {
      if(o.geometry) o.geometry.dispose();
      if(o.material) mats.add(o.material);
    });
    mats.forEach(m => m.dispose());
    e.sp = null;
  },
  info(){ return 'Jason Voorhees (tajo, mazazo y estocada con el machete)'; }
};
})();