// =====================================================================
//  SETH — DIOS DEL DESIERTO Y LAS TORMENTAS   (seth.js v3)
// ---------------------------------------------------------------------
//  FASE 1: brisa (2 s) → una capa de arena lisa brota del suelo → tornado
//  que deambula 5 s → se centra → Seth SE FORMA con arena dentro de él y
//  cae al suelo → pisotones que abren grietas
//  hacia el Coloso (1 cada 2 s). Al caer se deshace en arena.
//  FASE 2: 10 s de calma → el exterior se vuelve un desierto irregular con
//  un sol gigante (solo visual) → Seth emerge al fondo, hundido hasta el
//  pecho → 30 s de furia (tormentas, olas laterales y tornados) → se hunde → la arena se desvanece y todo se libera.
//
//  Todo lo visual vive en un grupo propio en coordenadas del MUNDO
//  (game.js mueve e.mesh cada fotograma, por eso e.mesh queda vacío).
//  También encuadra la cámara mientras dura el evento y la restaura.
// =====================================================================
window.ENTIDADES = window.ENTIDADES || {};

// ---------------------------------------------------------------------
//  1. CONSTANTES AJUSTABLES
// ---------------------------------------------------------------------
const ST_CFG = {
  hp: 4000,                 // vida en la fase 1
  dmg: 120,                 // daño de cada pisotón
  rate: 2,                  // segundos entre pisotones
  spd: 10,                  // velocidad al caminar
  escala1: 6.9,             // altura fase 1 = 100 × 6.9 = 690 (Coloso ≈ 126)
  escala2: 16,              // altura total en fase 2
  pecho: 57,                // altura del pecho en el modelo (hundimiento en fase 2)
  zFase2: -450,             // fondo de la escena (frente a la cámara)
  danoFase2: [2800, 3000],  // daño TOTAL de cada invocación en fase 2
  ataques: [2, 4],          // cuántas veces puede salir cada tipo de ataque
  dur: {espera: 2, tormenta: 3, formar: 1.2, vagar: 5, centrar: 2, emerger: 4.5,
        deshacer: 4.8, vacio: 10, exterior: 3.5, erupcion: 4.5, furia: 30, hundir: 4.5, limpiar: 4},
  colorPiso: 0xE2C89E,      // arena lisa del campo de batalla (color exacto en pantalla)
  sol: {x: -500, y: 525, z: -1500, radio: 135, luz: .55},   // sol de la fase 2 (solo visual)
  maxPart: 750,             // bájalo (ej. 450) si tu teléfono pierde FPS
  nubes: 44,                // nubes de polvo de las tormentas
  camara: true              // false = no mover la cámara
};

const ST_COL = {
  piel: 0x9e3b2a, pielOsc: 0x7a2a1d, negro: 0x15151b, azul: 0x14296b, azulOsc: 0x0c1844,
  oro: 0xf0b92e, oroOsc: 0xb98412, turq: 0x2aa6a0, rojo: 0xc0392b, lino: 0xf1ead9,
  blanco: 0xffffff, ojo: 0xffd27a, furia: 0xff1400,
  arena: 0xd9ae66, arenaLuz: 0xedcf90, arenaOsc: 0xa8793c, grieta: 0x2a1708, pasto: 0x3a6b3f
};

// ---------------------------------------------------------------------
//  2. UTILIDADES
// ---------------------------------------------------------------------
const ST_TAU = Math.PI * 2;
const stLim = (v, a, b) => v < a ? a : (v > b ? b : v);
const stSuave = t => { t = stLim(t, 0, 1); return t * t * (3 - 2 * t); };
const stMix = (a, b, t) => a + (b - a) * t;
const stAz = (a, b) => a + Math.random() * (b - a);
const stEnt = (a, b) => Math.floor(stAz(a, b + 1));

// Ruido suave y repetible: sirve para que la arena no se vea "copiada y pegada"
function stHash(x, z){
  const n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return n - Math.floor(n);
}
function stRuido(x, z){
  const xi = Math.floor(x), zi = Math.floor(z), u = stSuave(x - xi), v = stSuave(z - zi);
  return stMix(stMix(stHash(xi, zi), stHash(xi + 1, zi), u), stMix(stHash(xi, zi + 1), stHash(xi + 1, zi + 1), u), v);
}
// Pide el gesto de invocación. Si ya está en curso solo lo alarga: nunca se reinicia
function stInvocar(st, dur){ st.gHold = Math.max(st.gHold, dur); }

function stBasico(color, op, aditivo){
  return new THREE.MeshBasicMaterial({color, transparent: true, opacity: op, depthWrite: false,
    side: THREE.DoubleSide, blending: aditivo ? THREE.AdditiveBlending : THREE.NormalBlending});
}
function stMalla(padre, geo, mat, x, y, z){
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x || 0, y || 0, z || 0);
  padre.add(m);
  return m;
}
function stGrupo(padre, x, y, z){
  const g = new THREE.Group();
  g.position.set(x || 0, y || 0, z || 0);
  padre.add(g);
  return g;
}
function stSacudir(v){ if(typeof shake !== 'undefined') shake = Math.max(shake, v); }
function stAnillo(x, z, r, c){ if(typeof ring === 'function') ring(x, z, r, c); }
function stDanar(d){ if(typeof hurtNpc === 'function' && !npc.dead && d > 0) hurtNpc(d); }

// Textura suave de polvo y textura de vetas para tornados
function stTexPolvo(){
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 2, 32, 32, 31);
  g.addColorStop(0, 'rgba(255,255,255,.95)');
  g.addColorStop(.55, 'rgba(255,255,255,.45)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
function stTexVetas(){
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const x = c.getContext('2d');
  x.fillStyle = 'rgba(255,255,255,.35)'; x.fillRect(0, 0, 256, 256);
  for(let i = 0; i < 260; i++){
    const claro = Math.random() < .5;
    x.fillStyle = claro ? 'rgba(255,255,255,' + stAz(.2, .9) + ')' : 'rgba(110,70,30,' + stAz(.2, .7) + ')';
    const px = stAz(0, 256), py = stAz(0, 256), w = stAz(20, 90), h = stAz(2, 7);
    x.fillRect(px, py, w, h);
    x.fillRect(px - 256, py, w, h);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// ---------------------------------------------------------------------
//  3. PARTÍCULAS (un solo InstancedMesh, sin crear objetos por fotograma)
// ---------------------------------------------------------------------
function stParticulas(mundo){
  const N = ST_CFG.maxPart;
  const mat = new THREE.MeshBasicMaterial({color: ST_COL.blanco, transparent: true, opacity: .9});
  const malla = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(1), mat, N);
  malla.frustumCulled = false;
  const tonos = [ST_COL.arena, ST_COL.arenaLuz, ST_COL.arenaOsc].map(h => new THREE.Color(h));
  for(let i = 0; i < N; i++) malla.setColorAt(i, tonos[i % 3]);
  malla.count = 0;
  mundo.add(malla);
  const p = [];
  for(let i = 0; i < N; i++) p.push({x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, t: 0, vida: 1, tam: 1, g: 0});
  const aux = new THREE.Object3D();
  let vivas = 0;
  return {
    emitir(x, y, z, vx, vy, vz, vida, tam, g){
      if(vivas >= N) return;
      const q = p[vivas++];
      q.x = x; q.y = y; q.z = z; q.vx = vx; q.vy = vy; q.vz = vz;
      q.t = 0; q.vida = vida; q.tam = tam; q.g = g;
    },
    rafaga(n, x, y, z, radio, vel, sube, tam, g){
      for(let i = 0; i < n; i++){
        const a = Math.random() * ST_TAU, r = Math.random() * radio, v = stAz(.3, 1) * vel;
        this.emitir(x + Math.cos(a) * r, y, z + Math.sin(a) * r, Math.cos(a) * v, stAz(.3, 1) * sube,
          Math.sin(a) * v, stAz(.6, 1.5), stAz(.5, 1) * tam, g);
      }
    },
    actualizar(dt){
      for(let i = vivas - 1; i >= 0; i--){
        const q = p[i];
        q.t += dt;
        if(q.t >= q.vida){ vivas--; p[i] = p[vivas]; p[vivas] = q; }
      }
      for(let i = 0; i < vivas; i++){
        const q = p[i];
        q.vy -= q.g * dt;
        q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
        if(q.y < 2){ q.y = 2; q.vy *= -.25; q.vx *= .8; q.vz *= .8; }
        aux.position.set(q.x, q.y, q.z);
        aux.rotation.set(q.t * 6 + i, q.t * 4, i);
        aux.scale.setScalar(q.tam * (1 - q.t / q.vida) + .05);
        aux.updateMatrix();
        malla.setMatrixAt(i, aux.matrix);
      }
      malla.count = vivas;
      malla.instanceMatrix.needsUpdate = true;
    },
    limpiar(){ vivas = 0; malla.count = 0; }
  };
}

// Nubes de polvo (sprites) reutilizables
function stNubes(mundo, tex, n){
  const lista = [];
  for(let i = 0; i < n; i++){
    const m = new THREE.SpriteMaterial({map: tex, color: i % 3 ? ST_COL.arena : ST_COL.arenaLuz,
      transparent: true, opacity: 0, depthWrite: false});
    const s = new THREE.Sprite(m);
    s.visible = false;
    mundo.add(s);
    lista.push({s, t: 0, vida: 1, vx: 0, vy: 0, vz: 0, tam: 1, op: 0});
  }
  let sig = 0;
  return {
    soplar(x, y, z, vx, vy, vz, vida, tam, op){
      const q = lista[sig]; sig = (sig + 1) % n;
      q.s.position.set(x, y, z); q.s.visible = true;
      q.vx = vx; q.vy = vy; q.vz = vz; q.t = 0; q.vida = vida; q.tam = tam; q.op = op;
    },
    actualizar(dt){
      for(const q of lista){
        if(!q.s.visible) continue;
        q.t += dt;
        const u = q.t / q.vida;
        if(u >= 1){ q.s.visible = false; continue; }
        q.s.position.x += q.vx * dt; q.s.position.y += q.vy * dt; q.s.position.z += q.vz * dt;
        const tam = q.tam * (.6 + u * .8);
        q.s.scale.set(tam, tam * .72, 1);
        q.s.material.opacity = q.op * Math.sin(u * Math.PI);
      }
    }
  };
}

// ---------------------------------------------------------------------
//  4. MODELO DE SETH  (100 unidades de alto, mira hacia +Z)
// ---------------------------------------------------------------------
function stModelo(){
  const M = (c, metal, em) => {
    const o = {color: c, flatShading: true, roughness: metal ? .38 : .8, metalness: metal || 0};
    if(em){ o.emissive = c; o.emissiveIntensity = em; }
    return new THREE.MeshStandardMaterial(o);
  };
  const piel = M(ST_COL.piel), pielO = M(ST_COL.pielOsc), negro = M(ST_COL.negro), azul = M(ST_COL.azul),
    azulO = M(ST_COL.azulOsc), oro = M(ST_COL.oro, .45, .12), oroO = M(ST_COL.oroOsc, .45), turq = M(ST_COL.turq, .2),
    rojo = M(ST_COL.rojo), lino = M(ST_COL.lino), blanco = M(ST_COL.blanco), ojo = M(ST_COL.ojo, 0, 1.4);
  const B = (a, b, c) => new THREE.BoxGeometry(a, b, c);
  const C = (a, b, h, s, abierto, ini, arco) => new THREE.CylinderGeometry(a, b, h, s || 8, 1, !!abierto, ini || 0, arco || ST_TAU);
  const S = r => new THREE.SphereGeometry(r, 9, 7);
  const P = (g, geo, mat, x, y, z, rx, ry, rz) => {
    const m = stMalla(g, geo, mat, x, y, z);
    if(rx || ry || rz) m.rotation.set(rx || 0, ry || 0, rz || 0);
    return m;
  };
  const banda = (g, y, r) => {          // brazalete de tres colores
    P(g, C(r, r, 1.1, 10), oro, 0, y, 0);
    P(g, C(r * .97, r * .97, .7, 10), azul, 0, y - .9, 0);
    P(g, C(r, r, .7, 10), oro, 0, y - 1.6, 0);
  };

  const raiz = new THREE.Group();
  const cuerpo = stGrupo(raiz);
  const pelvis = stGrupo(cuerpo, 0, 45, 0);

  // ----- Piernas (cadera → rodilla → tobillo) -----
  const piernas = [-1, 1].map(s => {
    const muslo = stGrupo(pelvis, s * 6, 0, 0);
    muslo.rotation.order = 'ZXY';
    P(muslo, C(4.6, 3.3, 22, 8), piel, 0, -11, 0);
    const rodilla = stGrupo(muslo, 0, -22, 0);
    P(rodilla, S(3.3), piel, 0, 0, 0);
    P(rodilla, C(3.4, 2.2, 20, 8), piel, 0, -10, 0);
    P(rodilla, S(2.8), pielO, 0, -5.5, -1.2);
    banda(rodilla, -15.5, 3);
    P(rodilla, S(1.5), oroO, 0, 0, 3).scale.set(1, 1.25, .55);       // rodillera
    const pie = stGrupo(rodilla, 0, -20, 0);
    P(pie, B(5, 2.6, 7), piel, 0, -2.2, 1.5);
    P(pie, B(5.6, .8, 11), oroO, 0, -3.6, 2.8);
    for(let i = 0; i < 4; i++) P(pie, B(1.05, 1.5, 3.4), piel, (i - 1.5) * 1.25, -2.6, 6.2);
    P(pie, B(5.3, .7, 1), oro, 0, -1, 3.6);
    for(let i = 0; i < 4; i++) P(pie, B(.8, .5, .9), oro, (i - 1.5) * 1.25, -1.75, 7.5);   // uñas
    P(pie, B(.8, .6, 4.4), azul, 0, -.8, 2, .12);                    // tira de la sandalia
    return {muslo, rodilla, pie};
  });

  // ----- Faldellín (tela con física), cinturón y cola -----
  const falda = stFalda(pelvis, {lino, oro, oroO, azul});
  lino.dispose();                        // la falda usa su propia copia
  P(pelvis, C(9.6, 9.9, 3.4, 14), oro, 0, 3.6, 0);
  const gemas = [turq, rojo, azul];
  for(let i = 0; i < 18; i++){
    const a = i / 18 * ST_TAU;
    P(pelvis, B(2, 2.4, .7), gemas[i % 3], Math.sin(a) * 9.9, 3.6, Math.cos(a) * 9.9, 0, a, 0);
  }
  const cola = [];
  let ant = stGrupo(pelvis, 0, 2, -10);
  for(let i = 0; i < 7; i++){
    P(ant, C(1.1 + i * .1, 1.2 + i * .1, 5.6, 6), i % 2 ? azul : oro, 0, -2.8, 0);
    cola.push(ant);
    ant = stGrupo(ant, 0, -5.4, 0);
  }
  P(ant, new THREE.ConeGeometry(2.2, 5, 6), oroO, 0, -2.5, 0, Math.PI);

  // ----- Torso -----
  const torso = stGrupo(pelvis, 0, 4, 0);
  P(torso, C(8, 8.6, 9, 10), piel, 0, 4, 0);
  P(torso, C(12, 8, 14, 10), piel, 0, 14.5, 0).scale.set(1, 1, .68);
  for(const s of [-1, 1]){
    P(torso, B(9.5, 6, 3), piel, s * 5, 17, 6.2, -.1, s * .22, s * .06);
    for(let i = 0; i < 3; i++) P(torso, B(3.4, 2.5, 1), pielO, s * 2, 3 + i * 3, 7.9 - i * .5);
    P(torso, S(4.6), piel, s * 12.4, 19.5, 0);
  }
  // Collar Usekh: anillos concéntricos + colgantes
  const aros = [[4.6, oro], [5.8, turq], [7, azul], [8.2, oro], [9.4, rojo], [10.5, oro]];
  aros.forEach((a, i) => {
    const t = P(torso, new THREE.TorusGeometry(a[0], .65, 4, 22), a[1], 0, 23 - i * .55, .8 + i * .2, 1.92);
    t.scale.set(1, .88, 1);
  });
  for(let i = 0; i < 11; i++){
    const a = (i - 5) * .24;
    P(torso, new THREE.ConeGeometry(.7, 2.4, 4), i % 2 ? turq : oro, Math.sin(a) * 10.6, 17.4 + (1 - Math.cos(a)) * 6, 6.6 + Math.cos(a) * 2.4, Math.PI);
  }

  // Pectoral: escarabajo alado con disco solar
  P(torso, S(1.7), turq, 0, 12.6, 8.5).scale.set(.85, 1.2, .5);
  P(torso, S(.9), azul, 0, 14.7, 8.7);
  P(torso, S(1.05), rojo, 0, 16.7, 8.9).scale.set(1, 1, .45);
  for(const s of [-1, 1]){
    for(let i = 0; i < 4; i++)
      P(torso, B(4.6 - i * .7, .75, .5), i % 2 ? azul : oro, s * (3.4 - i * .25), 14 - i * .95, 8.5 - i * .1, 0, s * .2, s * (.28 - i * .06));
    P(torso, B(.45, 2.2, .45), oroO, s * 1, 10, 8.3, 0, 0, s * .45);
  }

  // ----- Cabeza del animal de Seth -----
  const cuello = stGrupo(torso, 0, 23, 0);
  P(cuello, C(3.6, 4.4, 7, 8), negro, 0, 2, 0);
  const cabeza = stGrupo(cuello, 0, 7, 1);
  P(cabeza, S(5.6), negro, 0, 2, 0).scale.set(.95, 1, 1.08);
  // Hocico largo curvado hacia abajo, por tramos
  const curva = [[2.2, 5.4, .12, 3.7], [1.5, 8.8, .3, 3], [.2, 11.9, .55, 2.4], [-1.9, 14.3, .85, 1.95]];
  for(const [y, z, rx, r] of curva) P(cabeza, C(r * .8, r, 4.4, 7), negro, 0, y, z, Math.PI / 2 + rx);
  P(cabeza, B(3.4, 2.6, 2), negro, 0, -3.3, 15.6, .9);
  for(const s of [-1, 1]) P(cabeza, S(.45), azulO, s * 1.1, -3, 16.7);
  P(cabeza, B(.35, .35, 7), oroO, 0, 4.9, 7, .25);
  const mandibula = stGrupo(cabeza, 0, -.8, 3);
  P(mandibula, C(1.1, 2.3, 9, 6), negro, 0, -1.3, 4, Math.PI / 2 + .3);
  for(const s of [-1, 1]) for(let i = 0; i < 3; i++)
    P(mandibula, new THREE.ConeGeometry(.35, 1.2, 4), blanco, s * (1.5 - i * .25), .2 - i * .65, 3 + i * 2);
  // Ojos con contorno egipcio
  const brillos = [];
  const texOjo = stTexPolvo();
  for(const s of [-1, 1]){
    // ojos adelantados en el rostro para que se vean de frente y de perfil
    P(cabeza, B(3, 2.4, 1.6), oro, s * 3.9, 4.7, 4.9, 0, s * .6, s * .14);
    P(cabeza, B(2.3, 1.4, 1), ojo, s * 4.25, 4.7, 5.5, 0, s * .6, s * .14);
    P(cabeza, B(2.2, .5, .5), blanco, s * 5.6, 4, 3.8, 0, s * .9, -s * .2);
    P(cabeza, B(4.2, .9, 1.4), azul, s * 3.9, 6.3, 5, 0, s * .6, s * .22);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({map: texOjo, color: ST_COL.furia,
      transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending}));
    sp.position.set(s * 4.6, 4.7, 6.6); sp.scale.set(8, 6, 1);
    cabeza.add(sp); brillos.push(sp);
  }
  // Orejas altas y planas, con punta cortada
  const orejas = [-1, 1].map(s => {
    const o = stGrupo(cabeza, s * 3, 6, -1.5);
    o.rotation.set(-.14, 0, -s * .1);
    P(o, B(2.8, 13, 1.7), negro, 0, 6, 0);
    P(o, B(4.1, 4.5, 1.9), negro, 0, 14.4, 0, 0, 0, -s * .05);
    P(o, B(1.3, 12, .5), azulO, 0, 8, 1);
    P(o, B(3.2, .9, 2.1), oro, 0, 1.2, 0);
    P(o, B(4.4, .8, 2.2), oro, 0, 16.4, 0, 0, 0, -s * .05);          // puntera dorada
    P(o, new THREE.TorusGeometry(1.15, .3, 4, 10), oro, s * 1.9, .2, .4);   // arete
    return o;
  });
  // Peluca azul con franjas y diadema
  P(cabeza, S(6.2), azul, 0, 3.4, -2.4).scale.set(1.05, 1, .95);
  P(cabeza, C(5.9, 5.9, 1.2, 14, true), oro, 0, 6.3, -.8);
  P(cabeza, B(1.2, 2.6, 1.2), oro, 0, 7.4, 4.9, -.2);
  P(cabeza, S(.7), rojo, 0, 8.9, 4.6);
  const panos = [];
  for(const s of [-1, 1]){
    const g = stGrupo(cabeza, s * 5.6, 3, -1.2);
    P(g, B(2.8, 17, 4.2), azul, s * .8, -8, 1.6, -.1, 0, s * .06);
    for(let i = 0; i < 5; i++) P(g, B(3, .55, 4.4), azulO, s * (.7 + i * .05), -3 - i * 2.7, 1.1 + i * .25, -.1);
    P(g, B(3.1, 1.3, 4.5), oro, s * 1.1, -15.6, 2.5, -.1);
    panos.push(g);
  }
  const nuca = stGrupo(cabeza, 0, 2, -6);
  P(nuca, B(10, 15, 2.6), azul, 0, -7, -.6, .1);
  for(let i = 0; i < 5; i++) P(nuca, B(10.3, .6, 2.9), azulO, 0, -2.5 - i * 2.7, -.1 - i * .27, .1);
  panos.push(nuca);

  // ----- Brazos (hombro → codo → mano) -----
  const brazos = [-1, 1].map(s => {
    const hombro = stGrupo(torso, s * 14, 19, 0);
    P(hombro, C(3.5, 2.7, 14, 8), piel, 0, -7, 0);
    banda(hombro, -4, 3.7);
    const codo = stGrupo(hombro, 0, -14, 0);
    P(codo, S(2.7), piel, 0, 0, 0);
    P(codo, C(2.7, 1.9, 13, 8), piel, 0, -6.5, 0);
    banda(codo, -9.5, 2.5);
    const mano = stGrupo(codo, 0, -13.5, 0);
    P(mano, B(3.2, 3.8, 3), piel, 0, -1.6, 0);
    for(let i = 0; i < 4; i++) P(mano, B(.75, 1.2, 3), pielO, 0, -.4 - i * .95, 1.9);
    return {hombro, codo, mano, s};
  });
  // Cetro Was (mano izquierda de la pantalla) y Anj
  const cetro = stGrupo(brazos[0].mano, 0, -1.6, 1.8);
  P(cetro, C(.65, .65, 58, 6), azul, 0, -2, 0);
  P(cetro, B(1.5, 1.8, 6), azul, 0, 27.5, 2, -.35);
  P(cetro, B(1, 4, 1), azul, 0, 29.5, -.4, -.4);
  P(cetro, B(1.6, 1, 2), oro, 0, 25.5, 0);
  for(const y of [17, 8, -14, -24]) P(cetro, C(.95, .95, 1, 6), oro, 0, y, 0);
  for(const s of [-1, 1]) P(cetro, B(.7, 4.4, .7), azul, s * .9, -32.6, 0, 0, 0, s * .4);
  const anj = stGrupo(brazos[1].mano, 0, -2.6, 1.8);
  P(anj, new THREE.TorusGeometry(2.1, .6, 5, 14), azul, 0, -1.2, 0).scale.set(.85, 1.15, 1);
  P(anj, B(6.4, 1.2, 1.2), azul, 0, -4.2, 0);
  P(anj, B(1.3, 8, 1.2), azul, 0, -8, 0);

  return {raiz, cuerpo, pelvis, torso, cuello, cabeza, mandibula, orejas, panos, cola, brazos, piernas,
    brillos, ojo, texOjo, falda};
}

// ----- Faldellín con física: 40 "columnas" de tela que las piernas empujan -----
// Cada columna cuelga de la cintura y gira hacia afuera lo necesario para pasar
// por ENCIMA del muslo; al bajar la pierna vuelve a caer con un resorte.
function stFalda(pelvis, mats){
  const N = 40, Y0 = 3, R0 = 9, L = Math.hypot(4.5, 21), REPOSO = Math.atan2(4.5, 21);
  const ang = new Float32Array(N).fill(REPOSO), vel = new Float32Array(N),
    meta = new Float32Array(N), suave = new Float32Array(N);
  const piezas = new Map();                       // una sola malla por material
  // hoja de tela: de a0 a a1 (vuelta), de s0 a s1 (caída), separada "sep" de la base
  const hoja = (mat, a0, a1, s0, s1, sep, nu, nv) => {
    if(!piezas.has(mat)) piezas.set(mat, []);
    const d = piezas.get(mat);
    for(let i = 0; i < nu; i++) for(let j = 0; j < nv; j++){
      const u0 = stMix(a0, a1, i / nu), u1 = stMix(a0, a1, (i + 1) / nu),
        v0 = stMix(s0, s1, j / nv), v1 = stMix(s0, s1, (j + 1) / nv);
      d.push(u0, v0, sep, u0, v1, sep, u1, v0, sep, u1, v0, sep, u0, v1, sep, u1, v1, sep);
    }
  };
  hoja(mats.lino, 0, ST_TAU, 0, 1, 0, N, 6);                               // lino blanco
  hoja(mats.oro, -.25, 1.65, 0, .955, .55, 14, 6);                         // paño dorado
  for(let i = 0; i < 9; i++){                                              // pliegues
    const a = -.15 + i * .21;
    hoja(mats.oroO, a - .018, a + .018, .03, .95, .9, 1, 6);
  }
  for(let i = 0; i < 14; i++){                                             // ribete inferior
    const a = i / 14 * ST_TAU;
    hoja(i % 2 ? mats.oro : mats.azul, a - .2, a + .2, .955, 1.035, 1.15, 2, 1);
  }
  hoja(mats.azul, -.2, .2, .08, .93, 1.6, 4, 6);                           // mandil central
  for(let i = 0; i < 4; i++) hoja(mats.oro, -.212, .212, .2 + i * .18, .25 + i * .18, 2.05, 4, 1);

  const mallas = [];
  piezas.forEach((datos, base) => {
    const mat = base.clone();
    mat.side = THREE.DoubleSide;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(datos.length), 3));
    const malla = stMalla(pelvis, geo, mat);
    malla.frustumCulled = false;
    mallas.push({geo, datos});
  });

  const dibujar = () => {
    for(const m of mallas){
      const p = m.geo.attributes.position, d = m.datos;
      for(let i = 0; i < p.count; i++){
        const a = d[i * 3], s = d[i * 3 + 1], sep = d[i * 3 + 2];
        const f = ((a / ST_TAU) % 1 + 1) % 1 * N, k = Math.floor(f) % N, t = f - Math.floor(f);
        const th = ang[k] + (ang[(k + 1) % N] - ang[k]) * t;
        const sn = Math.sin(th), cs = Math.cos(th);
        const r = R0 + s * L * sn + sep * cs;
        p.setXYZ(i, Math.sin(a) * r, Y0 - s * L * cs + sep * sn, Math.cos(a) * r);
      }
      p.needsUpdate = true;
      m.geo.computeVertexNormals();
    }
  };
  dibujar();

  const punto = new THREE.Vector3(), dirPierna = new THREE.Vector3();
  return {
    ang,
    actualizar(dt, piernas, t, viento){
      meta.fill(REPOSO);
      for(const p of piernas){
        dirPierna.set(0, -22, 0).applyQuaternion(p.muslo.quaternion);
        for(let q = 2; q <= 10; q++){                    // puntos a lo largo del muslo
          const u = q / 10;
          punto.copy(dirPierna).multiplyScalar(u).add(p.muslo.position);
          const radio = stMix(4.6, 3.3, u) + (q < 3 ? .3 : 1.5);
          for(let i = 0; i < N; i++){
            const a = i / N * ST_TAU, sa = Math.sin(a), ca = Math.cos(a);
            const pr = punto.x * sa + punto.z * ca;
            const lado = Math.abs(punto.x * ca - punto.z * sa);
            if(pr <= 0 || lado >= radio + 6) continue;
            const dr = pr - R0, dy = Y0 - punto.y, dist = Math.hypot(dr, dy);
            if(dist < .01 || dist > L + radio) continue;
            const pide = Math.atan2(dr, dy) + Math.asin(Math.min(1, radio / dist));
            const peso = 1 - stSuave((lado - radio) / 6);
            const v = REPOSO + (stLim(pide, REPOSO, 2.3) - REPOSO) * peso;
            if(v > meta[i]) meta[i] = v;
          }
        }
      }
      suave.set(meta);
      for(let paso = 0; paso < 4; paso++){               // la tela arrastra a sus vecinas: pliegue redondeado
        let prev = suave[N - 1];
        const primero = suave[0];
        for(let i = 0; i < N; i++){
          const act = suave[i], sig = i === N - 1 ? primero : suave[i + 1];
          suave[i] = Math.max(act, act * .2 + prev * .4 + sig * .4);
          prev = act;
        }
      }
      for(let i = 0; i < N; i++){
        const m = suave[i] + (.012 + viento * .07) * Math.max(0, Math.sin(t * (2.2 + viento * 2) + i * .9));
        vel[i] += ((m - ang[i]) * 90 - vel[i] * 11) * dt;
        ang[i] += vel[i] * dt;
        if(ang[i] < suave[i]){ ang[i] = suave[i]; if(vel[i] < 0) vel[i] = 0; }   // nunca atraviesa
      }
      dibujar();
    }
  };
}

// Cinemática inversa de la pierna. (x, y, z) = tobillo respecto a la cadera.
function stIK(p, x, y, z){
  const L1 = 22, L2 = 20;
  const lado = Math.atan2(x, -y), h = Math.hypot(x, y);
  const d = stLim(Math.hypot(h, z), L1 - L2 + .01, L1 + L2 - .01);
  const k = Math.acos(stLim((d * d - L1 * L1 - L2 * L2) / (2 * L1 * L2), -1, 1));
  const b = Math.acos(stLim((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1));
  const a = -(Math.atan2(z, h) + b);
  p.muslo.rotation.set(a, 0, lado);
  p.rodilla.rotation.x = k;
  p.pie.rotation.set(-(a + k), 0, -lado);
}

// ---------------------------------------------------------------------
//  5. TERRENO, TORNADO, OLA Y GRIETAS
// ---------------------------------------------------------------------
function stColores(geo){
  const a = new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count * 3), 3);
  geo.setAttribute('color', a);
  return a;
}
// Arena lisa de un solo color que BROTA del suelo en manchas irregulares
function stPiso(mundo){
  const geo = new THREE.PlaneGeometry(359, 359, 36, 36);
  geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position, retraso = new Float32Array(p.count);
  for(let i = 0; i < p.count; i++){
    const x = p.getX(i), z = p.getZ(i);
    retraso[i] = stRuido(x * .022 + 7, z * .022 + 3) * .7 + stRuido(x * .07, z * .07) * .3;
    p.setY(i, -6);
  }
  // sin luces: el color se ve EXACTO, sin quemarse ni formar rayas
  const m = stMalla(mundo, geo, new THREE.MeshBasicMaterial({color: ST_CFG.colorPiso}));
  m.visible = false;
  const sombra = stMalla(m, geo, new THREE.ShadowMaterial({opacity: .2, depthWrite: false}), 0, .15, 0);
  sombra.receiveShadow = true;
  let ultimo = 0;
  return {
    malla: m,
    subir(k){
      k = stLim(k, 0, 1);
      m.visible = k > 0;
      if(k === ultimo) return;
      ultimo = k;
      for(let i = 0; i < p.count; i++){
        const u = stSuave((k * 1.45 - retraso[i]) / .45);
        p.setY(i, stMix(-6, 1.4, u) + Math.sin(u * Math.PI) * 1.6);   // empuja y se asienta
      }
      p.needsUpdate = true;
      geo.computeBoundingSphere();
    }
  };
}

// Exterior: desierto irregular (mapa propio) que "convierte" la tierra desde los muros
function stExterior(mundo){
  const R = 44, S = 168, V = (R + 1) * (S + 1);
  // ----- dunas en media luna, hondonadas y lomas: cada batalla sale un mapa distinto -----
  const formas = [];
  for(let i = 0; i < 95; i++){
    const a = Math.random() * ST_TAU, d = 250 + Math.pow(Math.random(), .9) * 1250;
    const lejos = stSuave((d - 500) / 800);
    formas.push({x: Math.cos(a) * d, z: Math.sin(a) * d,
      alto: stAz(14, 42) + lejos * stAz(10, 75), largo: stAz(70, 150) + lejos * 90,
      ancho: stAz(100, 250), giro: stAz(-.9, .9), curva: stAz(20, 100)});
  }
  const hoyos = [];
  for(let i = 0; i < 26; i++){
    const a = Math.random() * ST_TAU, d = stAz(280, 950);
    hoyos.push({x: Math.cos(a) * d, z: Math.sin(a) * d, r: stAz(60, 150), h: stAz(10, 24)});
  }
  const sem = stAz(0, 90);
  const altura = (x, z) => {
    const d = Math.max(Math.abs(x), Math.abs(z)) - 189;
    if(d <= 0) return 0;
    let h = 9 + stRuido(x * .006 + sem, z * .006) * 22 + stRuido(x * .019, z * .019 + sem) * 7, duna = 0;
    for(const f of formas){
      const dx = x - f.x, dz = z - f.z;
      if(Math.abs(dx) > 330 || Math.abs(dz) > 330) continue;
      const c = Math.cos(f.giro), s = Math.sin(f.giro);
      const v = (dx * c - dz * s) / f.ancho;
      if(Math.abs(v) >= 1) continue;
      const u = dx * s + dz * c + f.curva * v * v;           // cresta curva
      const perfil = u < 0 ? stSuave(1 + u / f.largo) : 1 - stSuave(u / (f.largo * .34));
      duna = Math.max(duna, f.alto * perfil * (1 - v * v));
    }
    h += duna;
    for(const o of hoyos){
      const q = Math.hypot(x - o.x, z - o.z) / o.r;
      if(q < 1.35) h += q < 1 ? -o.h * (1 - q * q) : o.h * .3 * Math.sin((q - 1) / .35 * Math.PI);
    }
    // cráter y borde de arena donde brota Seth
    const q = Math.hypot(x, (z - ST_CFG.zFase2) * 1.6) / 330;
    h = stMix(Math.min(h, 12), h, stSuave((q - .75) / .5)) + 26 * Math.max(0, 1 - Math.abs(q - 1) / .22);
    h = Math.max(1, h) * stSuave(d / 110);
    return z > 0 ? Math.min(h, d * .2) : h;                  // nada debe tapar la arena
  };

  const vx = new Float32Array(V), vz = new Float32Array(V), vh = new Float32Array(V);
  for(let a = 0, n = 0; a <= R; a++){
    const u = a / R, semi = 189 + Math.pow(u, 1.45) * 1400;
    for(let s = 0; s <= S; s++, n++){
      const dentro = a > 0 && a < R && s > 0 && s < S;
      const ang = (s + (dentro ? stAz(-.3, .3) : 0)) / S * ST_TAU, cx = Math.cos(ang), cz = Math.sin(ang);
      const k = semi / Math.max(Math.abs(cx), Math.abs(cz));
      vx[n] = cx * k; vz[n] = cz * k;
      vh[n] = altura(vx[n], vz[n]);
    }
  }
  const idx = [];
  for(let a = 0; a < R; a++) for(let s = 0; s < S; s++){
    const i = a * (S + 1) + s, j = i + S + 1;
    idx.push(i, i + 1, j, i + 1, j + 1, j);
  }
  // triángulos sueltos con la luz del sol "pintada": relieve nítido y sin recalcular normales
  const N = idx.length, pos = new Float32Array(N * 3), fin = new Float32Array(N * 3);
  const sol = ST_CFG.sol;
  let lx = sol.x, ly = 850, lz = sol.z;
  const lm = Math.hypot(lx, ly, lz); lx /= lm; ly /= lm; lz /= lm;
  const sombra = new THREE.Color(0xa87a48), base = new THREE.Color(ST_CFG.colorPiso),
    luz = new THREE.Color(0xf8e6bc), bruma = new THREE.Color(0xd2a874), c = new THREE.Color();
  for(let t = 0; t < N; t += 3){
    const i = idx[t], j = idx[t + 1], k = idx[t + 2];
    const ax = vx[j] - vx[i], ay = vh[j] - vh[i], az = vz[j] - vz[i],
      bx = vx[k] - vx[i], by = vh[k] - vh[i], bz = vz[k] - vz[i];
    let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
    let nm = Math.hypot(nx, ny, nz) || 1;
    if(ny < 0) nm = -nm;
    const brillo = (nx * lx + ny * ly + nz * lz) / nm - ly;     // 0 = terreno plano
    const x = (vx[i] + vx[j] + vx[k]) / 3, z = (vz[i] + vz[j] + vz[k]) / 3, h = (vh[i] + vh[j] + vh[k]) / 3;
    c.copy(base);
    if(brillo < 0) c.lerp(sombra, stLim(-brillo * 3.2, 0, 1));
    else c.lerp(luz, stLim(brillo * 4, 0, 1));
    c.lerp(luz, stLim((h - 45) / 150, 0, .4));
    const veta = Math.sin(x * .05 + z * .021 + stRuido(x * .008, z * .008) * 14);   // rizos del viento
    c.multiplyScalar(1 + (veta > .75 ? .035 : (veta < -.8 ? -.05 : 0)) + (stRuido(x * .004 + 5, z * .004) - .5) * .11);
    c.lerp(bruma, stSuave((Math.hypot(x, z) - 800) / 900) * .65);
    for(let q = 0; q < 3; q++){
      const n = (t + q) * 3;
      fin[n] = Math.min(1, c.r); fin[n + 1] = Math.min(1, c.g); fin[n + 2] = Math.min(1, c.b);
      pos[n] = vx[idx[t + q]]; pos[n + 2] = vz[idx[t + q]];
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const col = stColores(geo), p = geo.attributes.position;
  const mat = new THREE.MeshBasicMaterial({vertexColors: true, side: THREE.DoubleSide, transparent: true, opacity: 1});
  const m = stMalla(mundo, geo, mat);
  m.visible = false;
  m.frustumCulled = false;
  const verde = new THREE.Color(0x63b36a);        // el verde del suelo ya iluminado
  const kv = new Float32Array(V);
  return {
    malla: m, altura,
    convertir(frente){
      for(let n = 0; n < V; n++) kv[n] = stSuave((frente - (Math.max(Math.abs(vx[n]), Math.abs(vz[n])) - 189)) / 130);
      for(let i = 0; i < N; i++){
        const n = idx[i], k = kv[n], o = i * 3;
        p.setY(i, -.2 + vh[n] * k);
        col.setXYZ(i, stMix(verde.r, fin[o], k), stMix(verde.g, fin[o + 1], k), stMix(verde.b, fin[o + 2], k));
      }
      p.needsUpdate = true; col.needsUpdate = true;
    }
  };
}

// ----- Sol gigante y ardiente (solo visual: no daña) -----
function stSol(mundo){
  const cfg = ST_CFG.sol, R = cfg.radio;
  const g = stGrupo(mundo, cfg.x, -300, cfg.z);
  g.visible = false;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d');
  const gr = x.createRadialGradient(64, 64, 8, 64, 64, 63);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(.35, 'rgba(255,255,255,.55)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  const halo = (color, tam, z) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({map: tex, color, transparent: true, opacity: 0,
      depthWrite: false, blending: THREE.AdditiveBlending}));
    s.position.z = z; s.scale.set(tam, tam, 1); g.add(s);
    return s;
  };
  const corona = halo(0xff5a10, R * 7, -6), aura = halo(0xffb020, R * 3.7, -4);
  const llamas = (n, r0, r1, color, z, ancho) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(n * 9), 3));
    const m = stMalla(g, geo, stBasico(color, 0), 0, 0, z);
    m.frustumCulled = false;
    return {m, geo, n, r0, r1, ancho};
  };
  const lenguas = [llamas(17, R * .93, R * 1.6, 0xff4a0a, -2, .2), llamas(13, R * .93, R * 1.34, 0xff9a14, -1, .24)];
  const disco = (r, color, z) => stMalla(g, new THREE.RingGeometry(.01, r, 40), stBasico(color, 0), 0, 0, z);
  const discos = [disco(R, 0xff7a10, 0), disco(R * .88, 0xffb21c, 1), disco(R * .66, 0xffe066, 2), disco(R * .42, 0xfff6cc, 3)];
  const manchas = [0, 1, 2, 3, 4].map(i => {
    const m = disco(R * stAz(.07, .15), i % 2 ? 0xff8a12 : 0xffd24a, 4);
    m.userData.a = i * 1.3 + stAz(0, .6); m.userData.r = R * stAz(.2, .68);
    return m;
  });
  [corona, aura, lenguas[0].m, lenguas[1].m, ...discos].forEach((o, i) => { o.renderOrder = i - 20; });
  for(const o of manchas) o.renderOrder = -11;
  const luz = new THREE.DirectionalLight(0xff9a3c, 0);
  luz.position.set(cfg.x, cfg.y, cfg.z);
  mundo.add(luz);                 // desde el fondo: perfila en naranja a Seth y al Coloso
  return {
    g, tex, luz,
    actualizar(t, subida, brillo){
      g.visible = brillo > .001;
      luz.intensity = cfg.luz * brillo;
      if(!g.visible) return;
      g.position.y = stMix(-R * 1.7, cfg.y, stSuave(subida));
      if(typeof camera !== 'undefined') g.quaternion.copy(camera.quaternion);
      const pulso = 1 + Math.sin(t * 2.6) * .05 + Math.sin(t * 7.1) * .02;
      corona.material.opacity = .5 * brillo; corona.scale.setScalar(R * 7 * pulso);
      aura.material.opacity = .85 * brillo; aura.scale.setScalar(R * 3.7 * (2 - pulso));
      lenguas.forEach((l, k) => {
        const p = l.geo.attributes.position, giro = t * (k ? -.19 : .12);
        for(let i = 0; i < l.n; i++){
          const a = i / l.n * ST_TAU + giro;
          const largo = l.r1 * (1 + .17 * Math.sin(t * 3.3 + i * 2.4 + k) + .08 * Math.sin(t * 6.7 + i * 5));
          const punta = a + .14 * Math.sin(t * 2.2 + i * 1.7);
          p.setXYZ(i * 3, Math.cos(a - l.ancho) * l.r0, Math.sin(a - l.ancho) * l.r0, 0);
          p.setXYZ(i * 3 + 1, Math.cos(a + l.ancho) * l.r0, Math.sin(a + l.ancho) * l.r0, 0);
          p.setXYZ(i * 3 + 2, Math.cos(punta) * largo, Math.sin(punta) * largo, 0);
        }
        p.needsUpdate = true;
        l.m.material.opacity = .85 * brillo;
      });
      for(const d of discos) d.material.opacity = brillo;
      for(const m of manchas){
        const a = m.userData.a + t * .11;
        m.position.set(Math.cos(a) * m.userData.r, Math.sin(a) * m.userData.r * .8, 4);
        m.material.opacity = .6 * brillo;
      }
    }
  };
}

function stTornado(mundo, alto, rBase, rTop, tex){
  const g = stGrupo(mundo);
  const capas = [[1, ST_COL.arenaOsc, .8], [1.18, ST_COL.arena, .5], [.62, ST_COL.arenaLuz, .7]].map(([k, color, op], i) => {
    const t = tex.clone(); t.needsUpdate = true; t.repeat.set(3, 2);
    const mat = stBasico(color, 0);
    mat.map = t;
    const geo = new THREE.CylinderGeometry(1, 1, 1, 22, 16, true);
    const base = Float32Array.from(geo.attributes.position.array);
    const m = stMalla(g, geo, mat);
    m.frustumCulled = false;
    return {m, base, k, op, t, i};
  });
  let reloj = Math.random() * 9;
  return {
    g, alto, rTop,
    actualizar(dt, crece, opac, fx){
      reloj += dt;
      for(const c of capas){
        const p = c.m.geometry.attributes.position, b = c.base;
        for(let i = 0; i < p.count; i++){
          const u = b[i * 3 + 1] + .5;
          const ang = Math.atan2(b[i * 3], b[i * 3 + 2]) + reloj * (2.2 + c.i) + u * 4;
          const r = (rBase + (rTop - rBase) * Math.pow(u, 1.6)) * c.k *
            (1 + .1 * Math.sin(ang * 3 + u * 17 - reloj * 7)) * (.35 + .65 * crece);
          const vaiven = alto * .045 * u;
          p.setXYZ(i, Math.sin(ang) * r + Math.sin(reloj * 1.7 + u * 4) * vaiven, u * alto * crece,
            Math.cos(ang) * r + Math.cos(reloj * 1.3 + u * 3) * vaiven);
        }
        p.needsUpdate = true;
        c.t.offset.x -= dt * (.55 + c.i * .25);
        c.t.offset.y -= dt * .18;
        c.m.material.opacity = c.op * opac;
      }
      if(fx && opac > .05){
        const n = Math.ceil(dt * (40 + rTop * .6));
        for(let i = 0; i < n; i++){
          const u = Math.pow(Math.random(), 1.5), r = stMix(rBase, rTop, Math.pow(u, 1.6)) * 1.2;
          const a = Math.random() * ST_TAU;
          fx.emitir(g.position.x + Math.cos(a) * r, u * alto * crece + 4, g.position.z + Math.sin(a) * r,
            -Math.sin(a) * r * 1.8, stAz(10, 70), Math.cos(a) * r * 1.8, stAz(.4, .9), 2.5 + alto * .007, 0);
        }
      }
    },
    liberar(){
      mundo.remove(g);
      for(const c of capas){ c.m.geometry.dispose(); c.m.material.dispose(); c.t.dispose(); }
    }
  };
}

// Ola rompiente: perfil [z, y] barrido a lo ancho de la arena
function stOla(mundo){
  const perfil = [[-70, 1], [-48, 8], [-30, 22], [-20, 42], [-8, 62], [8, 76], [24, 75], [36, 62],
                  [37, 49], [28, 50], [16, 46], [11, 32], [16, 14], [32, 1]];
  for(const q of perfil){ q[0] *= 1.3; q[1] = q[1] > 1 ? q[1] * 1.3 : 1; }
  const W = 30, H = perfil.length;
  const tonos = [0xb98a50, 0xcfa668, 0xdfbd82, 0xe2c89e, 0xecd6ab, 0xf6e6c0, 0xfff3d6, 0xfff8e6,
                 0xe8cd9a, 0xa6733c, 0x8f5f30, 0x9a6a38, 0xb4854c, 0xcaa062].map(h => new THREE.Color(h));
  // lámina (perfil barrido a lo largo de Z) + dos tapas para que la silueta sea maciza
  const celdas = [];
  for(let j = 0; j < H - 1; j++) for(let i = 0; i < W; i++){
    const a = [j, i], b = [j + 1, i], c = [j, i + 1], d = [j + 1, i + 1];
    celdas.push(a, b, c, c, b, d);
  }
  for(const i of [0, W]) for(const t of [[0,1,2],[0,2,12],[0,12,13],[2,3,11],[2,11,12],[3,4,10],[3,10,11],
    [4,5,9],[4,9,10],[5,6,9],[6,7,8],[6,8,9]]) for(const j of t) celdas.push([j, i]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(celdas.length * 3), 3));
  const col = stColores(geo), c = new THREE.Color();
  celdas.forEach(([j, i], n) => {
    const tapa = n >= (H - 1) * W * 6;
    c.copy(tonos[j]).multiplyScalar(tapa ? .9 : (i % 4 === 0 ? .9 : (i % 4 === 2 ? 1.04 : 1)));
    col.setXYZ(n, Math.min(1, c.r), Math.min(1, c.g), Math.min(1, c.b));
  });
  const mat = new THREE.MeshBasicMaterial({vertexColors: true, side: THREE.DoubleSide, transparent: true, opacity: .97});
  const m = stMalla(mundo, geo, mat);
  m.frustumCulled = false;
  const rej = new Float32Array(H * (W + 1) * 3);
  // labio de espuma clara que dibuja el rizo en el extremo que mira a la cámara
  const borde = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
  const geoL = new THREE.BufferGeometry();
  geoL.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array((borde.length - 1) * 18), 3));
  const matL = new THREE.MeshBasicMaterial({color: 0xfff6e0, side: THREE.DoubleSide, transparent: true, opacity: 1});
  const labio = stMalla(m, geoL, matL);
  labio.frustumCulled = false;
  return {
    malla: m,
    // x = posición de la ola, dir = 1 (izquierda→derecha) o -1
    actualizar(dt, x, dir, alt, t, fx){
      for(let j = 0; j < H; j++) for(let i = 0; i <= W; i++){
        const u = i / W;
        const var1 = 1 + .14 * Math.sin(i * .7 + t * 4) + .08 * Math.sin(i * 1.9 - t * 7);
        const extremo = 1 - .2 * Math.pow(Math.abs(u * 2 - 1), 4);
        const serpenteo = Math.sin(i * .33 + t * 3) * 10 + Math.sin(i * .9 - t * 5) * 3;
        const curl = j >= 6 && j <= 9 ? Math.sin(t * 9 + i * .6) * 4 : 0;
        const n = (j * (W + 1) + i) * 3;
        rej[n] = stLim(x + dir * (perfil[j][0] + serpenteo + curl), -176, 176);
        rej[n + 1] = 1.5 + perfil[j][1] * alt * var1 * extremo;
        rej[n + 2] = -170 + u * 340;
      }
      const p = geo.attributes.position;
      for(let n = 0; n < celdas.length; n++){
        const o = (celdas[n][0] * (W + 1) + celdas[n][1]) * 3;
        p.setXYZ(n, rej[o], rej[o + 1], rej[o + 2]);
      }
      p.needsUpdate = true;
      const pl = geoL.attributes.position;
      for(let q = 0; q < borde.length - 1; q++){
        const a = (borde[q] * (W + 1) + W) * 3, b = (borde[q + 1] * (W + 1) + W) * 3;
        const ga = 2 + 3.5 * Math.sin(q / borde.length * Math.PI), gb = 2 + 3.5 * Math.sin((q + 1) / borde.length * Math.PI);
        const v = [[rej[a], rej[a + 1] + ga], [rej[a], rej[a + 1] - ga], [rej[b], rej[b + 1] + gb],
                   [rej[b], rej[b + 1] + gb], [rej[a], rej[a + 1] - ga], [rej[b], rej[b + 1] - gb]];
        v.forEach((w, n) => pl.setXYZ(q * 6 + n, w[0], Math.max(1.5, w[1]), 171));
      }
      pl.needsUpdate = true;
      for(let i = 0; i < Math.ceil(dt * 200 * alt); i++)     // espuma de arena en la cresta
        fx.emitir(stLim(x + dir * stAz(28, 52), -175, 175), stAz(65, 100) * alt, stAz(-168, 168),
          dir * stAz(20, 90), stAz(10, 80), stAz(-15, 15), stAz(.35, .8), stAz(2, 5), 170);
    },
    liberar(){ mundo.remove(m); geo.dispose(); mat.dispose(); geoL.dispose(); matL.dispose(); }
  };
}

// Grieta ramificada con labios levantados y fondo oscuro (da profundidad)
function stGrieta(mundo, x0, z0, x1, z1){
  const tramos = [];
  const rama = (ax, az, bx, bz, ancho, dist0, nivel) => {
    const L = Math.hypot(bx - ax, bz - az);
    if(L < 4) return;
    const n = Math.max(3, Math.round(L / 11)), nx = -(bz - az) / L, nz = (bx - ax) / L;
    let px = ax, pz = az;
    for(let i = 1; i <= n; i++){
      const u = i / n, des = i === n ? 0 : stAz(-7, 7);
      const qx = stLim(stMix(ax, bx, u) + nx * des, -168, 168), qz = stLim(stMix(az, bz, u) + nz * des, -168, 168);
      tramos.push({ax: px, az: pz, bx: qx, bz: qz, w0: ancho * (1 - (i - 1) / n * .85), w1: ancho * (1 - u * .85), d: dist0 + L * u});
      if(nivel < 2 && i < n && Math.random() < .45){
        const a = Math.atan2(bx - ax, bz - az) + (Math.random() < .5 ? -1 : 1) * stAz(.5, 1.1), l = L * stAz(.2, .42);
        rama(qx, qz, qx + Math.sin(a) * l, qz + Math.cos(a) * l, ancho * .5 * (1 - u * .5), dist0 + L * u, nivel + 1);
      }
      px = qx; pz = qz;
    }
  };
  rama(x0, z0, x1, z1, 10, 0, 0);
  const dir = Math.atan2(x1 - x0, z1 - z0);
  for(const giro of [2.1, -2.2, 3.1]) rama(x0, z0, x0 + Math.sin(dir + giro) * 46, z0 + Math.cos(dir + giro) * 46, 6, 0, 1);
  tramos.sort((a, b) => a.d - b.d);
  const pos = [], col = [];
  const borde = new THREE.Color(ST_COL.arenaOsc), labio = new THREE.Color(ST_COL.arenaLuz), fondo = new THREE.Color(ST_COL.grieta);
  //             desplazamiento lateral, altura, color
  const secc = [[-1.5, 1.8, borde], [-.8, 5.2, labio], [0, 2.6, fondo], [.8, 5.2, labio], [1.5, 1.8, borde]];
  for(const t of tramos){
    const L = Math.hypot(t.bx - t.ax, t.bz - t.az) || 1, nx = -(t.bz - t.az) / L, nz = (t.bx - t.ax) / L;
    const v = (fin, k) => {
      const w = fin ? t.w1 : t.w0, s = secc[k];
      pos.push((fin ? t.bx : t.ax) + nx * s[0] * w, k === 0 || k === 4 || k === 2 ? s[1] : 2.2 + w * .4,
        (fin ? t.bz : t.az) + nz * s[0] * w);
      col.push(s[2].r, s[2].g, s[2].b);
    };
    for(let k = 0; k < 4; k++){ v(0, k); v(1, k); v(0, k + 1); v(0, k + 1); v(1, k); v(1, k + 1); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  geo.setDrawRange(0, 0);
  const mat = new THREE.MeshBasicMaterial({vertexColors: true, side: THREE.DoubleSide, transparent: true, opacity: 1});
  const malla = stMalla(mundo, geo, mat);
  return {malla, geo, mat, total: pos.length / 3, t: 0};
}

// ---------------------------------------------------------------------
//  6. CÁMARA (encuadre suave; se restaura al terminar o reiniciar)
// ---------------------------------------------------------------------
function stCamara(){
  if(!ST_CFG.camara || typeof camBase === 'undefined') return null;
  const base = camBase.clone(), puesto = camBase.clone();
  let el = Math.atan2(base.y, base.z), mult = 1, des = 0;
  return {
    actualizar(dt, obj){
      if(camBase.distanceTo(puesto) > .01) base.copy(camBase);   // hubo resize()
      const k = 1 - Math.exp(-dt * 1.4);
      const elBase = Math.atan2(base.y, base.z);
      el += ((obj ? obj.el * Math.PI / 180 : elBase) - el) * k;
      mult += ((obj ? obj.mult : 1) - mult) * k;
      des += ((obj ? obj.des : 0) - des) * k;
      const d = base.length() * mult;
      camBase.set(0, Math.sin(el) * d, Math.cos(el) * d);
      puesto.copy(camBase);
      const w = stage.clientWidth || 360, h = stage.clientHeight || 520;
      camera.setViewOffset(w, h, 0, -des * h, w, h);
    },
    restaurar(){
      if(camBase.distanceTo(puesto) <= .01) camBase.copy(base);
      camera.clearViewOffset();
    }
  };
}

// ---------------------------------------------------------------------
//  7. ESTADO, ANIMACIÓN Y FASES
// ---------------------------------------------------------------------
function stCrearEstado(e){
  const mundo = new THREE.Group();
  scene.add(mundo);
  const mod = stModelo();
  mundo.add(mod.raiz);
  mod.raiz.visible = false;
  const texP = stTexPolvo(), texV = stTexVetas();
  const st = {
    mundo, mod, texP, texV,
    fx: stParticulas(mundo),
    nubes: stNubes(mundo, texP, ST_CFG.nubes),
    piso: stPiso(mundo),
    ext: stExterior(mundo),
    sol: stSol(mundo),
    cam: stCamara(),
    fondo: scene.background && scene.background.isColor ? scene.background.clone() : null,
    cielo: new THREE.Color(0xc9a06a),
    fase: 'espera', t: 0, reloj: 0,
    x: 0, z: 0, yaw: 0, y: 0, escala: ST_CFG.escala1,
    tornado: null, grietas: [], ataques: [], cola: [], monton: null, trozos: null,
    pies: [{x: -41, z: 0, y: 4}, {x: 41, z: 0, y: 4}], paso: null, turno: 0,
    ruta: {x: 0, z: 0, gx: 0, gz: 0, cambio: 0},
    furia: 0, g: 0, gv: 0, gHold: 0, barrido: null, yIni: 0, formacion: null, golpe: 0, vidaPrev: e.hp, temblor: 0, liberado: false
  };
  return st;
}

function stCambiar(st, fase){ st.fase = fase; st.t = 0; }

function stColocar(st){
  const r = st.mod.raiz;
  r.position.set(st.x, st.y, st.z);
  r.rotation.y = st.yaw;
  r.scale.setScalar(st.escala);
}

// Pose base viva: respiración, orejas, paños, cola y brazos
function stPose(st, dt){
  const m = st.mod, t = st.reloj, f = st.furia;
  const resp = Math.sin(t * (1.3 + f));
  // gesto de invocación con resorte: sube y baja sin saltos aunque se vuelva a pedir
  st.gHold = Math.max(0, st.gHold - dt);
  st.gv += (((st.gHold > 0 ? 1 : 0) - st.g) * 22 - st.gv * 9.4) * dt;
  st.g = stLim(st.g + st.gv * dt, 0, 1);
  st.golpe = Math.max(0, st.golpe - dt * 2);
  const g = st.g;                                  // gesto de invocación
  let bar = 0, giroBar = 0;                        // barrido lateral al lanzar olas y tormentas
  if(st.barrido){
    const b = st.barrido;
    b.t += dt;
    const u = b.t / 1.8;
    if(u >= 1) st.barrido = null;
    else {
      bar = Math.pow(Math.sin(u * Math.PI), 2);
      giroBar = b.dir * stMix(-1, 1, stSuave((u - .25) / .5)) * bar;
    }
  }
  const sac = Math.sin(t * 38) * st.golpe * .06;   // sacudida al recibir daño
  m.torso.scale.set(1 + resp * .012, 1, 1 + resp * .02);
  m.torso.rotation.set(.02 + resp * .02 - g * .22 + f * .05, Math.sin(t * .5) * (.06 + f * .08) + giroBar * .3, sac);
  m.cabeza.rotation.set(Math.sin(t * .9) * .05 + f * .08 - g * .38, Math.sin(t * .42) * (.18 + f * .15) + giroBar * .2, Math.sin(t * .7) * .04 + sac);
  m.mandibula.rotation.x = .06 + f * (.12 + .06 * Math.sin(t * 2.3)) + g * .42;
  m.orejas.forEach((o, i) => {
    const s = i ? 1 : -1;
    o.rotation.x = -.14 + Math.sin(t * 2.1 + i * 2) * .035 - g * .2;
    o.rotation.z = -s * (.1 + f * .06 + Math.pow(Math.max(0, Math.sin(t * .8 + i)), 12) * .12);
  });
  m.panos.forEach((p, i) => { p.rotation.x = Math.sin(t * 1.7 + i) * (.04 + f * .07) + g * .1; });
  m.cola.forEach((c, i) => {
    c.rotation.z = Math.sin(t * 1.5 - i * .55) * (.07 + f * .05);
    c.rotation.x = i ? .04 + Math.sin(t * 1.1 - i * .4) * .04 : .28;
  });
  m.brazos.forEach((b, i) => {
    const s = b.s;
    let hx = -.08 + resp * .03, hz = s * (.14 + resp * .02), cx = -.28;
    if(f > 0){
      hx = stMix(hx, -.5 + Math.sin(t * .9 + i * 2) * .25, f);
      hz = stMix(hz, s * (.55 + Math.sin(t * .7 + i) * .12), f);
      cx = stMix(cx, -.95 + Math.sin(t * 1.4 + i) * .2, f);
    }
    b.hombro.rotation.set(stMix(hx, -2.5, g), 0, stMix(hz, s * .55, g));
    b.hombro.rotation.z += giroBar * .7;            // ambos brazos acompañan hacia un lado
    b.hombro.rotation.x -= bar * .55;
    b.codo.rotation.x = stMix(cx, -.5, g);
    b.mano.rotation.x = -(b.hombro.rotation.x + b.codo.rotation.x) * (i === 0 ? .8 * (1 - g) : .5);
  });
}

// Piernas: mantiene cada pie clavado en su punto del mundo (IK)
function stPiernas(st){
  const m = st.mod, k = st.escala;
  const sy = Math.sin(st.yaw), cy = Math.cos(st.yaw);
  m.piernas.forEach((p, i) => {
    const f = st.pies[i];
    const dx = (f.x - st.x) / k, dz = (f.z - st.z) / k;
    const lx = dx * cy - dz * sy, lz = dx * sy + dz * cy;
    // se descuenta el balanceo e inclinación de la pelvis para que el pie no patine
    const ox = lx - m.pelvis.position.x, oy = f.y - m.pelvis.position.y, oz = lz - m.pelvis.position.z;
    const c = Math.cos(m.pelvis.rotation.z), n = Math.sin(m.pelvis.rotation.z);
    stIK(p, ox * c + oy * n - p.muslo.position.x, oy * c - ox * n, oz);
  });
}

function stPisoton(st, dt, e){
  const m = st.mod, P = ST_CFG.rate, k = st.escala;
  const obj = Math.atan2(npc.x - st.x, npc.z - st.z);
  const vivo = !npc.dead;
  if(!st.paso){
    if(!vivo){ m.pelvis.position.y += (44.5 - m.pelvis.position.y) * dt * 3; m.pelvis.position.x *= 1 - dt * 3; m.pelvis.rotation.z *= 1 - dt * 3; return; }
    const i = st.turno; st.turno = 1 - i;
    const dist = Math.hypot(npc.x - st.x, npc.z - st.z);
    const avance = dist > 90 ? Math.min(ST_CFG.spd * P, dist - 90) : 0;
    const nx = stLim(st.x + Math.sin(obj) * avance, -100, 100), nz = stLim(st.z + Math.cos(obj) * avance, -100, 100);
    const lado = (i ? 1 : -1) * 6 * k;
    st.paso = {i, t: 0, x0: st.x, z0: st.z, x1: nx, z1: nz, hecho: false, dano: false,
      fx0: st.pies[i].x, fz0: st.pies[i].z,
      fx1: stLim(nx + Math.cos(obj) * lado + Math.sin(obj) * 30, -150, 150),
      fz1: stLim(nz - Math.sin(obj) * lado + Math.cos(obj) * 30, -150, 150)};
  }
  const s = st.paso, f = st.pies[s.i];
  s.t += dt;
  const u = s.t / P;
  st.yaw = turn(st.yaw, obj, Math.min(1, dt * 1.1));
  const sube = stSuave(u / .42);                       // anticipación
  const cae = stLim((u - .46) / .1, 0, 1);             // golpe acelerado
  f.y = 4 + 17 * sube * (1 - cae * cae * cae);
  const av = stSuave(u / .56);
  f.x = stMix(s.fx0, s.fx1, av); f.z = stMix(s.fz0, s.fz1, av);
  st.x = stMix(s.x0, s.x1, stSuave((u - .2) / .7)); st.z = stMix(s.z0, s.z1, stSuave((u - .2) / .7));
  const carga = sube * (1 - stSuave((u - .46) / .12));
  const reb = u > .56 ? Math.exp(-(u - .56) * 9) * Math.sin((u - .56) * 26) : 0;
  m.pelvis.position.y = 44.5 + carga * 1.4 - Math.abs(reb) * 3.5;
  m.pelvis.position.x = (s.i ? -1 : 1) * carga * 3;
  m.pelvis.rotation.z = (s.i ? 1 : -1) * carga * .06;
  m.torso.rotation.x += -carga * .16 + Math.max(0, reb) * .28;
  m.brazos.forEach(b => { b.hombro.rotation.x -= carga * (b.s > 0 ? .5 : .15); b.hombro.rotation.z += b.s * carga * .18; });
  if(carga > .5 && Math.random() < dt * 30) st.fx.emitir(f.x + stAz(-25, 25), f.y * k, f.z + stAz(-25, 25), 0, -20, 0, 1, 4, 90);

  if(!s.hecho && u >= .56){                            // impacto
    s.hecho = true;
    stSacudir(1);
    stAnillo(f.x, f.z, 75, ST_COL.arenaLuz);
    stAnillo(f.x, f.z, 45, ST_COL.arenaOsc);
    st.fx.rafaga(90, f.x, 4, f.z, 30, 130, 150, 7, 260);
    for(let j = 0; j < 9; j++){
      const a = j / 9 * ST_TAU;
      st.nubes.soplar(f.x + Math.cos(a) * 24, 14, f.z + Math.sin(a) * 24, Math.cos(a) * 55, 16, Math.sin(a) * 55, 1.4, 70, .6);
    }
    st.grietas.push(stGrieta(st.mundo, stLim(f.x, -165, 165), stLim(f.z, -165, 165), npc.x, npc.z));
  }
  if(!s.dano && u >= .7){                              // la grieta alcanza al Coloso
    s.dano = true;
    stDanar(e.dmg);
    stAnillo(npc.x, npc.z, 55, ST_COL.arena);
    st.fx.rafaga(40, npc.x, 5, npc.z, 24, 40, 170, 6, 260);
  }
  if(u >= 1){ f.y = 4; st.paso = null; }
}

// ----- Ataques de la fase 2 -----
function stPrepararAtaques(st){
  const lista = [];
  for(const tipo of ['tormenta', 'ola', 'tornado']){
    const n = stEnt(ST_CFG.ataques[0], ST_CFG.ataques[1]);
    for(let i = 0; i < n; i++) lista.push(tipo);
  }
  for(let i = lista.length - 1; i > 0; i--){
    const j = stEnt(0, i), a = lista[i]; lista[i] = lista[j]; lista[j] = a;
  }
  let resto = stEnt(ST_CFG.danoFase2[0], ST_CFG.danoFase2[1]);
  const pesos = lista.map(() => stAz(.75, 1.25));
  let suma = pesos.reduce((a, b) => a + b, 0);
  st.cola = lista.map((tipo, i) => {
    const dano = i === lista.length - 1 ? resto : Math.round(resto * pesos[i] / suma);
    resto -= dano; suma -= pesos[i];
    return {tipo, dano, en: 1.2 + i * (23.5 / (lista.length - 1))};
  });
}

function stLanzar(st, c){
  const a = {tipo: c.tipo, dano: c.dano, t: 0, golpeado: false};
  if(c.tipo === 'ola'){ a.obj = stOla(st.mundo); a.lado = Math.random() < .5 ? -1 : 1; }
  else if(c.tipo === 'tornado'){
    a.obj = stTornado(st.mundo, stAz(190, 260), stAz(8, 13), stAz(42, 58), st.texV);
    a.x0 = stAz(-120, 120); a.z0 = stAz(-120, 60); a.curva = stAz(-70, 70);
    stAnillo(a.x0, a.z0, 70, ST_COL.arenaOsc);
  } else a.lado = Math.random() < .5 ? -1 : 1;
  st.ataques.push(a);
  if(st.g > .35) stInvocar(st, .5);           // ya tiene las manos arriba: se mantienen, no se repite
  else if(c.tipo === 'tornado') stInvocar(st, 1.1);                   // alza las manos
  else st.barrido = {dir: c.tipo === 'ola' ? a.lado : -a.lado, t: 0}; // barre hacia donde avanza
  stSacudir(.45);
}

function stAtaques(st, dt){
  for(let i = st.ataques.length - 1; i >= 0; i--){
    const a = st.ataques[i];
    a.t += dt;
    let fin = false, golpe = false;
    if(a.tipo === 'ola'){
      const u = a.t / 4, x = a.lado * stMix(-190, 210, u);
      const alt = stSuave(u / .25) * (1 - stSuave((u - .78) / .22)) * 1.15;
      a.obj.actualizar(dt, x, a.lado, alt, a.t, st.fx);
      golpe = a.lado * (x - npc.x) + 25 >= 0;
      stSacudir(.22 * alt);
      fin = u >= 1;
    } else if(a.tipo === 'tornado'){
      const g = a.obj.g, v = stSuave((a.t - .8) / 2);
      g.position.set(stLim(stMix(a.x0, npc.x, v) + Math.sin(v * Math.PI) * a.curva, -135, 135), 0,
        stLim(stMix(a.z0, npc.z, v), -135, 135));
      const vida = stSuave(a.t / 1) * (1 - stSuave((a.t - 3.6) / .9));
      a.obj.actualizar(dt, stSuave(a.t / 1.1), vida, st.fx);
      if(Math.random() < dt * 12) st.nubes.soplar(g.position.x + stAz(-25, 25), 10, g.position.z + stAz(-25, 25), 0, 14, 0, 1, 55, .5 * vida);
      golpe = a.t >= 2.8;
      fin = a.t >= 4.5;
    } else {                                           // muro de tormenta lateral
      const x = a.lado * stMix(175, -175, a.t / 3.8);
      if(a.t < 3.6){
        if(Math.random() < dt * 34) st.nubes.soplar(stLim(x + stAz(-20, 20), -150, 150), stAz(15, 85), stAz(-145, 145),
          -a.lado * 60, stAz(-4, 12), stAz(-15, 15), 1.1, stAz(80, 130), .75);
        for(let j = 0; j < Math.ceil(dt * 220); j++) st.fx.emitir(stLim(x + stAz(-40, 40), -172, 172), stAz(4, 110),
          stAz(-172, 172), -a.lado * stAz(120, 260), stAz(-20, 20), stAz(-25, 25), stAz(.25, .6), stAz(1.5, 4), 0);
        stSacudir(.18);
      }
      golpe = a.lado * (x - npc.x) <= 0;
      fin = a.t >= 4.2;
    }
    if(golpe && !a.golpeado){
      a.golpeado = true;
      stDanar(a.dano);
      stSacudir(.8);
      stAnillo(npc.x, npc.z, 70, ST_COL.arenaLuz);
      st.fx.rafaga(55, npc.x, 30, npc.z, 22, 110, 140, 6, 220);
    }
    if(fin){ if(a.obj) a.obj.liberar(); st.ataques.splice(i, 1); }
  }
}

// ----- Desmoronamiento en arena (de arriba hacia abajo) -----
function stPrepararDerrumbe(st){
  st.mod.raiz.updateMatrixWorld(true);
  st.trozos = [];
  const v = new THREE.Vector3();
  st.mod.raiz.traverse(o => {
    if(!o.isMesh) return;
    o.getWorldPosition(v);
    st.trozos.push({o, x: v.x, y: v.y, z: v.z, en: (1 - stLim(v.y / (100 * st.escala), 0, 1)) * 3 + stAz(0, .5),
      s: o.scale.clone(), p: o.position.clone(), ok: false});
  });
  const geo = new THREE.ConeGeometry(92, 40, 18, 4);
  const p = geo.attributes.position;
  for(let i = 0; i < p.count; i++){
    const k = 1 + .14 * Math.sin(p.getX(i) * .13) * Math.cos(p.getZ(i) * .11);
    p.setXYZ(i, p.getX(i) * k, p.getY(i), p.getZ(i) * k);
  }
  geo.computeVertexNormals();
  st.monton = stMalla(st.mundo, geo, new THREE.MeshStandardMaterial({color: 0xbf9a62, flatShading: true,
    roughness: 1, transparent: true, opacity: 1}), stLim(st.x, -72, 72), 0, stLim(st.z, -72, 72));
  st.monton.scale.set(.01, .01, .01);
}

function stDerrumbar(st, dt){
  for(const p of st.trozos){
    const u = (st.t - p.en) / .8;
    if(u < 0) continue;
    if(!p.ok){
      p.ok = true;
      st.fx.rafaga(5, stLim(p.x, -170, 170), p.y, stLim(p.z, -170, 170), 14, 30, 30, 9, 330);
      if(Math.random() < .12) st.nubes.soplar(p.x, p.y, p.z, stAz(-20, 20), -90, stAz(-20, 20), 1.8, 90, .5);
    }
    const k = Math.max(.001, 1 - stSuave(u));
    p.o.scale.set(p.s.x * k, p.s.y * k, p.s.z * k);
    p.o.position.y = p.p.y - u * u * 2;
  }
  const a = stSuave(st.t / ST_CFG.dur.deshacer);
  st.monton.scale.set(.3 + a * .7, Math.max(.01, a), .3 + a * .7);
  st.monton.position.y = 20 * a + 1;
  for(let i = 0; i < Math.ceil(dt * 150 * (1 - a)); i++)
    st.fx.emitir(st.x + stAz(-70, 70), stAz(20, 600) * (1 - a), st.z + stAz(-45, 45), stAz(-15, 15), -40, stAz(-15, 15), 1.6, stAz(3, 8), 240);
}

function stRestaurarCuerpo(st){
  for(const p of st.trozos || []){ p.o.scale.copy(p.s); p.o.position.copy(p.p); }
  st.trozos = null;
}

// ----- Formación: Seth se arma con arena dentro del tornado (de pies a orejas) -----
function stPrepararFormacion(st){
  const m = st.mod;
  stColocar(st);
  m.raiz.updateMatrixWorld(true);
  const v = new THREE.Vector3(), mats = new Map(), piezas = [];
  m.raiz.traverse(o => {
    if(!o.isMesh) return;
    o.getWorldPosition(v);
    let alto = stLim((v.y - st.y) / (100 * st.escala), 0, 1);
    if(m.falda && o.geometry.type === 'BufferGeometry') alto = .34;
    piezas.push({o, p: o.position.clone(), s: o.scale.clone(), en: alto * .5 + stAz(0, .07),
      giro: stAz(3.5, 6.5), r: stAz(95, 165), dy: stAz(-150, 60)});
    if(!mats.has(o.material)) mats.set(o.material, {color: o.material.color.clone(),
      em: o.material.emissive.clone(), ei: o.material.emissiveIntensity});
  });
  st.formacion = {piezas, mats, v, arena: new THREE.Color(0xc99d62), negro: new THREE.Color(0x000000),
    revelado: false, anillo: 0};
}

function stFormar(st, dt, u){
  const F = st.formacion;
  if(!F) return;
  const v = F.v;
  st.mod.raiz.updateMatrixWorld(true);
  for(const q of F.piezas){
    const k = stSuave((u - q.en) / .2);
    q.o.visible = u > q.en - .1;
    if(k >= 1){ q.o.position.copy(q.p); q.o.scale.copy(q.s); continue; }
    v.copy(q.p);
    q.o.parent.localToWorld(v);                            // lugar final de la pieza
    const rf = Math.hypot(v.x - st.x, v.z - st.z), af = Math.atan2(v.x - st.x, v.z - st.z);
    const r = stMix(q.r, rf, k), a = af - q.giro * (1 - k) * (1 - k) - (1 - k) * st.reloj * .8;
    v.set(st.x + Math.sin(a) * r, Math.max(6, v.y + q.dy * (1 - k)), st.z + Math.cos(a) * r);
    q.o.parent.worldToLocal(v);
    q.o.position.copy(v);
    const e = .25 + .75 * k;
    q.o.scale.set(q.s.x * e, q.s.y * e, q.s.z * e);
  }
  // chorros de arena que giran y se pegan al cuerpo
  const n = Math.ceil(dt * 230 * (1 - stSuave((u - .65) / .2)));
  for(let i = 0; i < n; i++){
    const q = F.piezas[stEnt(0, F.piezas.length - 1)];
    q.o.getWorldPosition(v);
    const a = Math.random() * ST_TAU, r = stAz(60, 150), vida = stAz(.3, .6);
    const x = stLim(st.x + Math.cos(a) * r, -170, 170), z = stLim(st.z + Math.sin(a) * r, -170, 170), y = Math.max(5, v.y + stAz(-70, 20));
    st.fx.emitir(x, y, z, (v.x - x) / vida - Math.sin(a) * 90, (v.y - y) / vida, (v.z - z) / vida + Math.cos(a) * 90,
      vida, stAz(2.5, 6), 0);
  }
  F.anillo -= dt;
  if(F.anillo <= 0 && u < .8){ F.anillo = .55; stAnillo(st.x, st.z, 140, ST_CFG.colorPiso); }

  // estatua de arena → revelación de colores
  const rev = stSuave((u - .8) / .1);
  F.mats.forEach((orig, mat) => {
    mat.color.copy(F.arena).lerp(orig.color, rev);
    mat.emissive.copy(F.negro).lerp(orig.em, rev);
    mat.emissiveIntensity = orig.ei * rev;
  });
  if(!F.revelado && u >= .82){
    F.revelado = true;
    stInvocar(st, .7);
    stSacudir(.8);
    stAnillo(st.x, st.z, 170, ST_COL.oro);
    st.fx.rafaga(110, st.x, 330, st.z, 60, 170, 130, 9, 300);       // cae la costra de arena
    for(let j = 0; j < 10; j++){
      const a = j / 10 * ST_TAU;
      st.nubes.soplar(st.x + Math.cos(a) * 45, stAz(150, 450), st.z + Math.sin(a) * 45,
        Math.cos(a) * 70, stAz(-40, 10), Math.sin(a) * 70, 1, 90, .55);
    }
  }
  const destello = Math.sin(stLim((u - .82) / .16, 0, 1) * Math.PI);
  for(const s of st.mod.brillos){ s.material.opacity = destello; s.scale.set(8 + destello * 14, 6 + destello * 9, 1); }
}

function stTerminarFormacion(st){
  const F = st.formacion;
  if(!F) return;
  for(const q of F.piezas){ q.o.position.copy(q.p); q.o.scale.copy(q.s); q.o.visible = true; }
  F.mats.forEach((orig, mat) => {
    mat.color.copy(orig.color); mat.emissive.copy(orig.em); mat.emissiveIntensity = orig.ei;
  });
  st.formacion = null;
}

// Arena en el aire (brisa / tormenta)
function stViento(st, dt, fuerza){
  for(let i = 0; i < Math.ceil(dt * 260 * fuerza); i++)
    st.fx.emitir(stAz(-175, 120), stAz(3, 130), stAz(-175, 175), stAz(90, 230) * fuerza, stAz(-15, 15), stAz(-30, 30), stAz(.2, .5), stAz(1.2, 3.5), 0);
  if(Math.random() < dt * 20 * fuerza)
    st.nubes.soplar(stAz(-150, 40), stAz(10, 60), stAz(-150, 150), stAz(60, 130), stAz(-3, 10), stAz(-20, 20), 1.8, stAz(80, 140), .5 * fuerza);
}

function stOjos(st){
  const m = st.mod, f = st.furia, pulso = 1 + Math.sin(st.reloj * 6) * .25;
  m.ojo.color.setHex(f > .5 ? ST_COL.furia : ST_COL.ojo);
  m.ojo.emissive.setHex(f > .5 ? ST_COL.furia : ST_COL.ojo);
  m.ojo.emissiveIntensity = 1.4 + f * pulso;
  for(const s of m.brillos){ s.material.opacity = f * .9; s.scale.set(9 * pulso, 6 * pulso, 1); }
}

function stActualizar(e, dt){
  const st = e.st;
  if(!st || st.liberado) return;
  dt = stLim(dt || 0, 0, .05);
  st.t += dt; st.reloj += dt;
  const D = ST_CFG.dur, m = st.mod;
  const combate = st.fase === 'combate';

  e.busy = true;                      // el motor nunca ataca ni mueve por Seth
  e.invulnerable = !combate;
  e.ignoradoPorColoso = !combate;
  if(combate && e.hp < st.vidaPrev){ st.golpe = 1; st.fx.rafaga(12, e.x, stAz(150, 420), e.z + 40, 40, 60, 40, 7, 200); }
  st.vidaPrev = e.hp;

  let cielo = 0;
  let cam = {el: 22, mult: 1.75, des: .23};
  const cam2 = {el: 24, mult: 1.85, des: .15};

  switch(st.fase){
    case 'espera':
      cam = null;
      stViento(st, dt, .25 * st.t / D.espera);
      if(st.t >= D.espera) stCambiar(st, 'tormenta');
      break;

    case 'tormenta': {
      const u = st.t / D.tormenta;
      cam = null; cielo = stSuave(u);
      st.piso.subir((u - .08) / .9);                       // la arena lisa brota del suelo
      if(u < .95 && Math.random() < dt * 22)
        st.fx.rafaga(5, stAz(-150, 150), 3, stAz(-150, 150), 14, 30, 70, 4, 190);
      stViento(st, dt, stSuave(u * 2));
      stSacudir(.2 * u);
      if(st.t >= D.tormenta){
        st.tornado = stTornado(st.mundo, 800, 34, 170, st.texV);
        st.piso.subir(1);
        st.ruta.x = stAz(-60, 60); st.ruta.z = stAz(-60, 60); st.ruta.cambio = 0;
        stCambiar(st, 'tornado');
      }
      break;
    }

    case 'tornado':
    case 'centrar': {
      cielo = 1;
      const r = st.ruta;
      if(st.fase === 'tornado'){
        r.cambio -= dt;
        if(r.cambio <= 0){ r.cambio = stAz(.8, 1.4); r.gx = stAz(-90, 90); r.gz = stAz(-90, 90); }
        r.x += (r.gx - r.x) * dt * 1.3; r.z += (r.gz - r.z) * dt * 1.3;
        if(st.t >= D.formar + D.vagar){ r.cx = r.x; r.cz = r.z; stCambiar(st, 'centrar'); }
      } else {
        const u = stSuave(st.t / D.centrar);
        r.x = r.cx * (1 - u); r.z = r.cz * (1 - u);
        if(st.t >= D.centrar){
          stCambiar(st, 'emerger');
          st.x = st.z = 0; st.yaw = -1.2; st.escala = ST_CFG.escala1; st.y = 70;
          st.pies[0].x = -41; st.pies[1].x = 41; st.pies[0].z = st.pies[1].z = 0;
          m.raiz.visible = true;
          m.pelvis.position.set(0, 44.5, 0);
          stPiernas(st);
          stPrepararFormacion(st);
          for(const q of st.formacion.piezas) q.o.visible = false;
        }
      }
      st.tornado.g.position.set(r.x, 0, r.z);
      const crece = st.fase === 'tornado' ? stSuave(st.t / D.formar) : 1;
      st.tornado.actualizar(dt, crece, Math.min(1, crece * 2), st.fx);
      st.fx.rafaga(Math.ceil(dt * 90), r.x, 4, r.z, 55, 90, 80, 5, 150);
      if(Math.random() < dt * 14) st.nubes.soplar(r.x + stAz(-60, 60), 16, r.z + stAz(-60, 60), stAz(-50, 50), 20, stAz(-50, 50), 1.3, 100, .6);
      stViento(st, dt, .35);
      stSacudir(.3 * crece);
      break;
    }

    case 'emerger': {                                  // Seth se FORMA dentro del tornado
      const u = st.t / D.emerger;
      cielo = 1 - stSuave(u) * .6;
      const caida = stLim((u - .88) / .12, 0, 1);       // flota mientras se forma y cae al final
      st.y = (70 + Math.sin(st.reloj * 2.4) * 7 * stSuave(u / .3)) * (1 - caida * caida);
      st.yaw = -1.2 * (1 - stSuave(u / .8));
      stPose(st, dt);
      for(let i = 0; i < 2; i++){                       // los pies giran junto con el cuerpo
        const lado = i ? 41 : -41;
        st.pies[i].x = lado * Math.cos(st.yaw); st.pies[i].z = -lado * Math.sin(st.yaw);
      }
      stPiernas(st);
      // el tornado se vuelve translúcido para dejar ver cómo nace, y luego se deshace
      st.tornado.actualizar(dt, 1, stMix(1, .34, stSuave(u / .22)) * (1 - stSuave((u - .84) / .16)), st.fx);
      st.fx.rafaga(Math.ceil(dt * 60), 0, 4, 0, 90, 90, 60, 5, 160);
      stSacudir(.25 + .2 * u);
      if(st.t >= D.emerger){
        st.tornado.liberar(); st.tornado = null;
        stTerminarFormacion(st);
        st.y = 0;
        stAnillo(0, 0, 175, ST_COL.arenaLuz);
        stAnillo(0, 0, 110, ST_COL.arenaOsc);
        st.fx.rafaga(170, 0, 8, 0, 90, 200, 180, 9, 260);
        for(let j = 0; j < 9; j++){
          const a = j / 9 * ST_TAU;
          st.nubes.soplar(Math.cos(a) * 55, 16, Math.sin(a) * 55, Math.cos(a) * 60, 18, Math.sin(a) * 60, 1.4, 85, .6);
        }
        stSacudir(1.2);
        e.x = e.z = 0;
        stCambiar(st, 'combate');
        log('🌵¡Seth aparece en el campo de batalla!');
      }
      break;
    }

    case 'combate':
      cielo = .35;
      stPose(st, dt);
      stPisoton(st, dt, e);
      stPiernas(st);
      stViento(st, dt, .12);
      e.x = st.x; e.z = st.z; e.rot = st.yaw;
      break;

    case 'deshacer':
      cielo = .35;
      stDerrumbar(st, dt);
      stSacudir(.35);
      if(st.t >= D.deshacer){ m.raiz.visible = false; stRestaurarCuerpo(st); stCambiar(st, 'vacio'); }
      break;

    case 'vacio':
      cam = null;
      if(st.monton){                                     // el montón se asienta y desaparece
        const k = 1 - stSuave(st.t / 6);
        st.monton.scale.y = Math.max(.01, k);
        st.monton.position.y = 20 * k;
        st.monton.material.opacity = stSuave(k * 4);
        st.monton.visible = k > .001;
      }
      if(Math.random() < dt * 8) st.fx.emitir(stAz(-160, 160), 3, stAz(-160, 160), stAz(10, 40), stAz(5, 25), 0, 1.2, 2.5, 20);
      if(st.t >= D.vacio){ st.ext.malla.visible = true; st.ext.convertir(0); stCambiar(st, 'exterior'); }
      break;

    case 'exterior': {
      cam = cam2;
      const u = st.t / D.exterior, frente = stSuave(u) * 1560;
      cielo = stSuave(u);
      st.ext.convertir(frente);
      for(let i = 0; i < Math.ceil(dt * 200); i++){          // polvo en el frente de conversión
        const k = 195 + Math.min(frente, 500), v = stAz(-k, k), l = Math.random() < .5 ? -k : k, h = Math.random() < .5;
        st.fx.emitir(h ? v : l, 4, h ? l : v, stAz(-30, 30), stAz(40, 110), stAz(-30, 30), 1, stAz(4, 9), 80);
      }
      stSacudir(.3);
      if(st.t >= D.exterior){
        st.ext.convertir(1600);
        st.x = 0; st.z = ST_CFG.zFase2; st.yaw = 0; st.escala = ST_CFG.escala2; st.y = -(ST_CFG.escala2 * 100 + 50);
        st.furia = 1; st.g = 0; st.gv = 0; st.gHold = 0; st.paso = null;
        st.pies[0].x = -78; st.pies[1].x = 78; st.pies[0].z = st.pies[1].z = st.z;
        m.raiz.visible = true;
        m.pelvis.position.set(0, 44.5, 0); m.pelvis.rotation.set(0, 0, 0);
        st.fx.rafaga(200, 0, 10, st.z, 160, 260, 500, 16, 320);
        stCambiar(st, 'erupcion');
      }
      break;
    }

    case 'erupcion':
    case 'furia':
    case 'hundir': {
      cam = cam2; cielo = 1;
      const hondo = -ST_CFG.pecho * ST_CFG.escala2;
      let brota = 1;
      if(st.fase === 'erupcion'){
        const u = stSuave(st.t / D.erupcion);
        st.y = stMix(-(ST_CFG.escala2 * 100 + 50), hondo, u);
        brota = 1.6 - u;
        stSacudir(1 - u * .5);
        if(st.t >= D.erupcion){
          stPrepararAtaques(st);
          stInvocar(st, 1.5);                       // un solo rugido con las manos en alto
          stAnillo(0, 0, 250, ST_COL.furia);
          stCambiar(st, 'furia');
          log('🌵 ¡Seth emerge de la arena enfurecido!');
        }
      } else if(st.fase === 'furia'){
        st.y = hondo + Math.sin(st.t * 1.1) * 14 * stSuave(st.t / 2);
        while(st.cola.length && st.t >= st.cola[0].en) stLanzar(st, st.cola.shift());
        if(st.t >= D.furia){ st.yIni = st.y; stInvocar(st, 1); stCambiar(st, 'hundir'); log('🌵 Seth regresa a las profundidades del desierto...'); }
      } else {
        const u = st.t / D.hundir;
        st.y = stMix(st.yIni, -(ST_CFG.escala2 * 100 + 50), stSuave(u));
        st.furia = 1 - stSuave((u - .6) / .4);
        brota = 1.4;
        stSacudir(.9 * (1 - u * .4));
        if(st.t >= D.hundir){ m.raiz.visible = false; stCambiar(st, 'limpiar'); }
      }
      stPose(st, dt);
      stPiernas(st);
      // tormenta que lo envuelve hasta el pecho
      if(Math.random() < dt * 16 * brota) st.nubes.soplar(stAz(-270, 270), stAz(0, 35), st.z + stAz(90, 190),
        stAz(-45, 45), stAz(5, 30), stAz(-10, 20), 2.4, stAz(110, 190), .55);
      for(let i = 0; i < Math.ceil(dt * 160 * brota); i++){
        const a = Math.random() * ST_TAU;
        st.fx.emitir(Math.cos(a) * stAz(140, 290), stAz(0, 40), st.z + Math.sin(a) * stAz(70, 150),
          -Math.sin(a) * 130, stAz(30, 160) * brota, Math.cos(a) * 80, stAz(.6, 1.4), stAz(5, 12), 110);
      }
      break;
    }

    case 'limpiar': {
      cam = null;
      const k = 1 - stSuave(st.t / D.limpiar);
      cielo = k;
      st.piso.subir(k);                                  // la arena vuelve a hundirse
      st.ext.malla.material.opacity = k;
      if(Math.random() < dt * 50 * k) st.fx.emitir(stAz(-170, 170), 3, stAz(-170, 170), stAz(10, 60), stAz(30, 90), stAz(-20, 20), 1, 3, 0);
      if(st.t >= D.limpiar){ dropEnt(e); return; }
      break;
    }
  }

  // grietas: crecen, permanecen y se desvanecen
  for(let i = st.grietas.length - 1; i >= 0; i--){
    const g = st.grietas[i];
    g.t += dt;
    g.geo.setDrawRange(0, Math.floor(g.total / 3 * stLim(g.t / .3, 0, 1)) * 3);
    g.mat.opacity = 1 - stSuave((g.t - 5) / 1.5);
    if(g.t >= 6.5){ st.mundo.remove(g.malla); g.geo.dispose(); g.mat.dispose(); st.grietas.splice(i, 1); }
  }
  stAtaques(st, dt);
  stOjos(st);
  stColocar(st);
  if(m.raiz.visible && st.fase !== 'deshacer') m.falda.actualizar(dt, m.piernas, st.reloj, st.furia);
  if(st.fase === 'emerger') stFormar(st, dt, st.t / D.emerger);
  stSolFase(st);
  st.fx.actualizar(dt);
  st.nubes.actualizar(dt);
  if(st.cam) st.cam.actualizar(dt, cam);
  if(st.fondo) scene.background.copy(st.fondo).lerp(st.cielo, cielo * .75);
}

// El sol sale con el desierto, arde durante la furia y se pone al final
function stSolFase(st){
  const D = ST_CFG.dur;
  let sube = 0, brillo = 0;
  if(st.fase === 'exterior'){ sube = st.t / D.exterior; brillo = stSuave(sube * 2); }
  else if(st.fase === 'erupcion' || st.fase === 'furia'){ sube = 1; brillo = 1; }
  else if(st.fase === 'hundir'){ sube = 1 - .35 * stSuave(st.t / D.hundir); brillo = 1; }
  else if(st.fase === 'limpiar'){ sube = .65 - .65 * stSuave(st.t / D.limpiar); brillo = 1 - stSuave(st.t / D.limpiar); }
  st.sol.actualizar(st.reloj, sube, brillo);
}

function stDestruir(e){
  const st = e.st;
  if(!st || st.liberado) return;
  st.liberado = true;
  if(st.tornado) st.tornado.liberar();
  for(const a of st.ataques) if(a.obj) a.obj.liberar();
  st.ataques.length = 0; st.cola.length = 0; st.grietas.length = 0; st.trozos = null;
  st.fx.limpiar();
  const geos = new Set(), mats = new Set(), texs = new Set([st.texP, st.texV, st.mod.texOjo, st.sol.tex]);
  st.mundo.traverse(o => {
    if(o.geometry && !o.isSprite) geos.add(o.geometry);
    if(o.material) mats.add(o.material);
  });
  geos.forEach(g => g.dispose());
  mats.forEach(m => m.dispose());
  texs.forEach(t => t.dispose());
  scene.remove(st.mundo);
  if(e.lab) e.lab.material.dispose();
  if(st.cam) st.cam.restaurar();
  if(st.fondo) scene.background.copy(st.fondo);
}

// Al llegar a 0 de vida en la fase 1, no muere: inicia la transición
function stAntesDeMorir(e){
  const st = e.st;
  if(!st || st.fase !== 'combate') return false;
  e.hp = 1; e.invulnerable = true; e.ignoradoPorColoso = true;
  if(e.lab) e.lab.visible = false;
  st.paso = null;
  st.pies[0].y = st.pies[1].y = 4;
  stColocar(st);
  stPrepararDerrumbe(st);
  stSacudir(1);
  stAnillo(st.x, st.z, 170, ST_COL.arena);
  stCambiar(st, 'deshacer');
  return true;
}

// ---------------------------------------------------------------------
//  8. REGISTRO DE LA ENTIDAD
// ---------------------------------------------------------------------
window.ENTIDADES.seth = {
  nombre: 'Seth',
  alias: ['seth', 'set', 'dios seth', 'dios egipcio', 'dios del desierto'],
  descripcion: 'dios colosal del desierto: tormentas, tornados y grietas en dos fases',
  tipo: 'unidad',
  hp: ST_CFG.hp,
  dmg: ST_CFG.dmg,
  rate: ST_CFG.rate,
  rng: 999,
  spd: ST_CFG.spd,
  r: 36,
  spawnPadding: 80,
  movimientoPropio: true,

  build(){
    const g = new THREE.Group();        // contenedor vacío: el modelo vive en el mundo
    g.userData = {h: ST_CFG.escala1 * 100};
    return g;
  },

  init(e){
    e.x = e.z = 0;
    e.invulnerable = true;
    e.ignoradoPorColoso = true;
    e.busy = true;
    if(e.lab){ e.lab.visible = false; e.lab.scale.set(130, 32.5, 1); }
    e.st = stCrearEstado(e);
    log('🌵¡Una tormenta de arena invade el campo de batalla!');
  },

  update: stActualizar,
  onBeforeKill: stAntesDeMorir,
  onDestroy: stDestruir,

  info(e){
    const st = e.st;
    if(!st) return 'invocando la tormenta';
    return ({espera: 'agitando el viento', tormenta: 'cubriendo la arena', tornado: 'convertido en tornado',
      centrar: 'concentrando el tornado', emerger: 'formándose en el tornado', combate: 'aplastando con furia',
      deshacer: 'deshaciéndose en arena', vacio: 'desaparecido...', exterior: 'devorando la tierra',
      erupcion: 'renaciendo', furia: 'desatando su ira', hundir: 'hundiéndose', limpiar: 'desvaneciéndose'})[st.fase];
  }
};
