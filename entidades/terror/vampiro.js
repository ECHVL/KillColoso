// =====================================================================
//  ENTIDAD: VAMPIRO — se hace de noche, llega un murciélago, se
//  transforma y libera 5 murciélagos. El cielo vuelve a la normalidad
//  cuando muere la última criatura. Compatible con Three.js r128.
//  Murciélagos: 1 golpe de rayo; el pisotón no los alcanza.
// =====================================================================
window.ENTIDADES = window.ENTIDADES || {};

const VP_NOCHE_ESPERA = 3;     // s de noche antes del murciélago
const VP_MURCIELAGOS = 5;
const VP_BAT_VEL = 110, VP_BAT_DMG = 5, VP_BAT_CADA = 1.5;

const VP_C = {};
const vpGeo = (k, f) => VP_C[k] || (VP_C[k] = f());
const vpMat = (col, em = 0) => vpGeo('m' + col + '_' + em, () => new THREE.MeshLambertMaterial({color: col, emissive: em, flatShading: true, side: THREE.DoubleSide}));
const vpLuz = (col, op) => new THREE.MeshBasicMaterial({color: col, transparent: true, opacity: op, depthWrite: false, blending: THREE.AdditiveBlending});
const vpS = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const vpBola = () => vpGeo('bola', () => new THREE.IcosahedronGeometry(1, 1));
function vpPieza(padre, geo, col, p, s, r, em){
  const m = new THREE.Mesh(geo, vpMat(col, em));
  m.position.set(...p); if(s) m.scale.set(...s); if(r) m.rotation.set(...r);
  m.castShadow = true; padre.add(m); return m;
}
const vpNodo = (padre, x, y, z) => { const n = new THREE.Group(); n.position.set(x, y, z); padre.add(n); return n; };

// ---------- Murciélago (unas 15 u de envergadura) ----------
function vpMurcielago(){
  const root = new THREE.Group(), cuerpo = vpNodo(root, 0, 0, 0), alas = [];
  const B = (p, s, col = 0x2b1d38) => vpPieza(cuerpo, vpBola(), col, p, s, null, 0x1a0d26);
  B([0, 0, 0], [1.7, 2.2, 1.5]); B([0, 2.4, 0.6], [1.5, 1.3, 1.3]);
  for(const s of [-1, 1]){
    vpPieza(cuerpo, vpGeo('oreja', () => new THREE.ConeGeometry(0.6, 1.9, 4)), 0x3a264a, [s, 4, 0.4], null, [0, 0, -s * 0.3], 0x1a0d26);
    vpPieza(cuerpo, vpBola(), 0xff2a2a, [s * 0.6, 2.6, 1.75], [0.35, 0.3, 0.2], null, 0xff2a2a);
    const ala = vpNodo(cuerpo, s * 1.2, 0.6, 0);
    const geo = vpGeo('ala', () => {
      const f = new THREE.Shape();
      f.moveTo(0, 1); f.quadraticCurveTo(3, 3.6, 6.4, 1.8);
      f.quadraticCurveTo(5, 0.6, 4.8, -1.6); f.quadraticCurveTo(3.6, -0.2, 2.6, -2);
      f.quadraticCurveTo(1.6, -0.6, 0, -1.4);
      return new THREE.ShapeGeometry(f, 5);
    });
    vpPieza(ala, geo, 0x55306b, [0, 0, 0], [s, 1, 1], null, 0x220f33);
    alas.push({ala, s});
  }
  root.userData = {h: 24, cuerpo, alas};
  return root;
}
const vpAletear = (alas, t, amp) => { for(const a of alas) a.ala.rotation.y = -a.s * Math.sin(t) * amp; };

// ---------- Vampiro clásico (30 u) ----------
function vpBuild(){
  const root = new THREE.Group(), cuerpo = vpNodo(root, 0, 0, 0);
  const cil = (a, b, h) => vpGeo(`c${a}_${b}_${h}`, () => new THREE.CylinderGeometry(a, b, h, 8));
  const piernas = [], brazos = [];
  for(const s of [-1, 1]){
    const pierna = vpNodo(cuerpo, s * 1.7, 12.5, 0);
    vpPieza(pierna, cil(1.25, 0.75, 11.5), 0x17151d, [0, -5.9, 0]);
    vpPieza(pierna, vpBola(), 0x08070a, [0, -11.6, 0.9], [1.2, 0.9, 2.2]);
    piernas.push(pierna);
    const brazo = vpNodo(cuerpo, s * 3.9, 21.5, 0);
    vpPieza(brazo, cil(1.15, 0.8, 9), 0x1d1a26, [0, -4.3, 0]);
    vpPieza(brazo, vpBola(), 0xd9d6e3, [0, -9.5, 0], [0.9, 1.1, 0.7]);
    for(let i = -1; i <= 1; i++) vpPieza(brazo, vpGeo('garra', () => new THREE.ConeGeometry(0.24, 1.6, 4)), 0xd9d6e3, [i * 0.5, -10.9, 0.2], null, [Math.PI, 0, 0]);
    brazos.push(brazo);
  }
  vpPieza(cuerpo, cil(3.5, 2.2, 10), 0x1d1a26, [0, 17.5, 0], [1, 1, 0.68]);
  vpPieza(cuerpo, vpGeo('pechera', () => new THREE.ConeGeometry(2, 7.5, 3)), 0xf1eee8, [0, 18.7, 1.9], [1, 1, 0.35], [Math.PI, 0, 0]);
  vpPieza(cuerpo, vpBola(), 0xc4102a, [0, 20.4, 2.75], [0.7, 0.9, 0.4], null, 0x660010);
  const cabeza = vpNodo(cuerpo, 0, 23.2, 0);
  const H = (col, p, s, em) => vpPieza(cabeza, vpBola(), col, p, s, null, em);
  H(0xd9d6e3, [0, 3, 0], [2.5, 3.1, 2.4]);
  H(0x100c14, [0, 4.3, -0.55], [2.75, 2.5, 2.6]);                                   // pelo peinado atrás
  vpPieza(cabeza, vpGeo('pico', () => new THREE.ConeGeometry(0.9, 1.7, 3)), 0x100c14, [0, 5, 1.95], [1, 1, 0.4], [Math.PI, 0, 0]);
  for(const s of [-1, 1]){
    H(0xff1f2d, [s * 0.9, 3.25, 2.2], [0.48, 0.3, 0.25], 0xff1f2d);
    vpPieza(cabeza, cil(0.18, 0.18, 1.5), 0x100c14, [s * 0.95, 3.9, 2.25], null, [0, 0, Math.PI / 2 + s * 0.35]);
    vpPieza(cabeza, vpGeo('colmillo', () => new THREE.ConeGeometry(0.2, 0.9, 4)), 0xffffff, [s * 0.5, 1.1, 2.15], null, [Math.PI, 0, 0]);
    vpPieza(cabeza, vpGeo('oreja', () => new THREE.ConeGeometry(0.6, 1.9, 4)), 0xd9d6e3, [s * 2.55, 3.4, 0], null, [0, 0, -s * 0.7]);
  }
  H(0x5a1020, [0, 1.55, 2.15], [0.95, 0.22, 0.2]);
  // capa: forro rojo por dentro, negra por fuera, con cuello alto
  const capa = vpNodo(cuerpo, 0, 22.8, -0.6);
  const manto = (k, a, b, h, col, y, em) => vpPieza(capa, vpGeo(k, () => new THREE.CylinderGeometry(a, b, h, 12, 3, true, Math.PI * 0.45, Math.PI * 1.1)), col, [0, y, 0], [1, 1, 0.7], null, em);
  manto('capaN', 4.4, 8.4, 20.5, 0x0e0b12, -10.2); manto('capaR', 4.15, 8.1, 20, 0x8f0f22, -10.2, 0x2a0006);
  manto('cuelloN', 5, 3.2, 5, 0x0e0b12, 2.4); manto('cuelloR', 4.75, 3, 4.7, 0xa3132a, 2.4, 0x33000a);
  root.userData = {h: 30, cuerpo, cabeza, capa, piernas, brazos};
  return root;
}

// ---------- Efectos ----------
function vpHumo(x, y, z, n, radio, col, vida){
  const g = new THREE.Group(), L = [];
  for(let i = 0; i < n; i++){
    const m = new THREE.Mesh(vpBola(), vpMat(col, 0x120818));
    g.add(m); L.push({m, a: rnd(0, 6.28), r: rnd(0.3, 1) * radio, y: rnd(0, 18), s: rnd(1, 2.6)});
  }
  addFx(g, vida, (grp, p) => {
    for(const q of L){
      const a = q.a + p * 7;
      q.m.position.set(clamp(x + Math.cos(a) * q.r * (0.3 + p), -A + 3, A - 3), y + q.y * p, clamp(z + Math.sin(a) * q.r * (0.3 + p), -A + 3, A - 3));
      q.m.scale.setScalar(Math.max(0.01, q.s * Math.sin(Math.PI * Math.min(1, p * 0.9 + 0.1))));
    }
    grp.visible = p < 0.99;
  });
}

// ---------- La noche: un solo controlador para todas las criaturas ----------
let vpNocheActiva = false;
function vpAnochecer(){
  if(vpNocheActiva) return;
  vpNocheActiva = true;
  const dia = scene.background.clone(), noche = new THREE.Color(0x0b0a24);
  const luces = scene.children.filter(o => o.isLight).map(l => ({l, i: l.intensity}));
  const g = new THREE.Group(), faroles = [], brillo = vpLuz(0xff8a2a, 0), nucleo = vpLuz(0xffd08a, 0);
  for(let i = -1; i <= 1; i++) for(const [x, z] of [[i * 105, -A], [i * 105, A], [-A, i * 105], [A, i * 105]]){
    for(const [m, s] of [[nucleo, 2.4], [brillo, 7]]){
      const o = new THREE.Mesh(vpBola(), m); o.position.set(x, 13, z); o.scale.setScalar(s); g.add(o);
    }
  }
  for(const [x, z] of [[0, -A + 8], [0, A - 8], [-A + 8, 0], [A - 8, 0]]){
    const l = new THREE.PointLight(0xff8a2a, 0, 190, 2); l.position.set(x, 28, z); g.add(l); faroles.push(l);
  }
  let n = 0, antes = 0;
  addFx(g, 1e6, (grp, p) => {
    const t = p * 1e6, dt = Math.min(0.05, t - antes); antes = t;
    const vivos = ents.some(e => ['vampiro', 'vampiro_murcielago', 'hombrelobo'].includes(e.key));   // criaturas de la noche
    n = clamp(n + (vivos ? dt / 1.5 : -dt / 2), 0, 1);
    scene.background.copy(dia).lerp(noche, n);
    for(const q of luces) q.l.intensity = q.i * (1 - 0.6 * n);
    const pulso = 0.9 + Math.sin(t * 5) * 0.1;
    nucleo.opacity = 0.8 * n; brillo.opacity = 0.22 * n * pulso;
    for(const l of faroles) l.intensity = 0.9 * n * pulso;
    if(!vivos && n <= 0){
      vpNocheActiva = false; brillo.dispose(); nucleo.dispose();
      const f = fx.find(q => q.mesh === grp); if(f) f.t = 0;
    }
  });
}

// ---------- Murciélagos que salen de la transformación ----------
function vpSoltar(x, z){
  for(let i = 0; i < VP_MURCIELAGOS; i++){
    const a = i / VP_MURCIELAGOS * 6.283;
    const m = {key: 'vampiro_murcielago', txt: 'Murciélago', tipo: 'unidad', fijo: false,
      invulnerable: false, ignoradoPorColoso: false, x, z, rot: a, t: rnd(0, 5), cd: 1, atk: 0, busy: false,
      moving: false, lastPct: 100, hp: 1, max: 1, hpRespaldo: 1, dmg: 0, rate: VP_BAT_CADA, rng: 8,
      spd: VP_BAT_VEL, r: 6, h: 24, mesh: vpMurcielago(), lab: null,
      a, salida: 0.6, lado: i % 2 ? 1 : -1};
    // durante el pisotón cuenta como volador (no lo alcanza); el rayo sí
    Object.defineProperty(m, 'volador', {get: () => npc.pose === 'stomp'});
    m.mesh.position.set(x, 0, z); m.mesh.userData.cuerpo.position.y = 20;
    scene.add(m.mesh); ents.push(m);
  }
  window.ents = ents;
}
Object.defineProperty(window.ENTIDADES, 'vampiro_murcielago', {enumerable: false, configurable: true, value: {
  nombre: 'Murciélago', movimientoPropio: true,
  update(e, dt){
    dt = Math.min(dt, 0.05);
    const ud = e.mesh.userData, dx = npc.x - e.x, dz = npc.z - e.z, d = Math.hypot(dx, dz) || 1;
    let vx, vz;
    if(e.salida > 0){ e.salida -= dt; vx = Math.cos(e.a); vz = Math.sin(e.a); }
    else if(d > 38){ const zig = Math.sin(e.t * 6 + e.a) * 0.6 * e.lado; vx = dx / d - dz / d * zig; vz = dz / d + dx / d * zig; }
    else { vx = -dz / d * e.lado * 0.45 + dx / d * (d - 30) / 20; vz = dx / d * e.lado * 0.45 + dz / d * (d - 30) / 20; }
    if(!npc.dead || e.salida > 0){ e.x += vx * VP_BAT_VEL * dt; e.z += vz * VP_BAT_VEL * dt; }
    e.rot = Math.atan2(npc.dead ? dx : vx, npc.dead ? dz : vz);
    let picada = 0;
    if(!npc.dead && d <= 46 && e.cd <= 0){ e.cd = VP_BAT_CADA; e.atk = 0.3; hurtNpc(VP_BAT_DMG); boom(npc.x, 30, npc.z, 9, 0xb0203a, 0.2); }
    if(e.atk > 0) picada = Math.sin(clamp(1 - e.atk / 0.3, 0, 1) * Math.PI);
    ud.cuerpo.position.y = 20 + Math.sin(e.t * 5 + e.a) * 4 - picada * 9;
    ud.cuerpo.rotation.x = 0.45 + picada * 0.5;
    vpAletear(ud.alas, e.t * 22, 0.9);
  },
  onDestroy(e){ if(e.hp <= 0) vpHumo(e.x, 18, e.z, 7, 6, 0x3a1f4d, 0.6); }
}});

window.ENTIDADES.vampiro = {
  nombre: 'Vampiro',
  alias: ['vampiro', 'vampiros', 'dracula', 'drácula', 'conde', 'vampire'],
  descripcion: 'trae la noche, llega como murciélago y se transforma',
  tipo: 'unidad', count: 1, spawnPadding: 38,
  hp: 2000, dmg: 80, rate: 1, rng: 8, spd: 40, r: 10,
  build: vpBuild,

  init(e){
    let x = 0, z = 0, mejor = -1;                 // lejos del Coloso
    for(let i = 0; i < 25; i++){
      const px = rnd(-145, 145), pz = rnd(-145, 145), d = Math.hypot(px - npc.x, pz - npc.z);
      if(d > mejor){ mejor = d; x = px; z = pz; }
      if(d > 130) break;
    }
    e.x = x; e.z = z; e.mesh.position.set(x, 0, z);
    e.estado = 'asomando'; e.te = 0; e.spd = 0; e.fase = 0; e.suelta = false; e.humo = false;
    e.mesh.userData.cuerpo.visible = false;
    e.bat = vpMurcielago(); e.bat.visible = false; e.mesh.add(e.bat);
    vpAnochecer();
  },

  update(e, dt){
    dt = Math.min(dt, 0.05);
    const ud = e.mesh.userData, [pi, pd] = ud.piernas, [bi, bd] = ud.brazos;
    if(e.estado === 'asomando'){
      e.te += dt; e.spd = 0; e.busy = true; e.rot = 0;
      const t = e.te - VP_NOCHE_ESPERA;
      if(t < 0) return;
      const b = e.bat, u = b.userData;
      if(t < 2.2){                                 // llega volando y se posa
        const p = vpS(t / 2.2);
        b.visible = true;
        b.position.set(-e.x * 0.7 * (1 - p) + Math.sin(p * 9) * 14 * (1 - p), 2.5 + 85 * (1 - p), -e.z * 0.7 * (1 - p));
        vpAletear(u.alas, t * 18, 0.9 * (1 - vpS((t - 1.9) / 0.3)));
      } else if(t < 3){                            // quieto: tiembla y se eleva girando
        const p = (t - 2.2) / 0.8;
        b.position.set(Math.sin(t * 60) * p * 0.8, 2.5 + vpS(p) * 13, 0);
        b.rotation.y = p * p * 18;
        b.scale.setScalar(1 + p * 0.5);
        vpAletear(u.alas, t * 30, p);
        if(!e.humo){ e.humo = true; vpHumo(e.x, 0, e.z, 22, 14, 0x24122f, 2); ring(e.x, e.z, 45, 0xb0102a); }
      } else {                                     // surge el vampiro y abre la capa
        const p = clamp((t - 3) / 1.6, 0, 1), s = vpS(p / 0.6);
        b.visible = false; ud.cuerpo.visible = true;
        ud.cuerpo.scale.set(0.3 + s * 0.7, Math.max(0.05, s + Math.sin(s * Math.PI) * 0.18), 0.3 + s * 0.7);
        ud.cuerpo.rotation.y = (1 - s) * 9;
        const abre = vpS((p - 0.55) / 0.3);
        bi.rotation.z = -abre * 2; bd.rotation.z = abre * 2;
        ud.capa.scale.set(0.6 + abre, 1, 1);
        ud.cabeza.rotation.x = 0.45 * (1 - abre) - Math.sin(abre * Math.PI) * 0.2;
        if(!e.suelta && p > 0.6){ e.suelta = true; vpSoltar(e.x, e.z); boom(e.x, 16, e.z, 34, 0xb0102a, 0.5); shake = Math.max(shake, 0.4); }
        if(p >= 1){ e.estado = 'normal'; e.spd = this.spd; e.cd = 0.5; e.mesh.remove(b); ud.cuerpo.rotation.y = 0; ud.cuerpo.scale.set(1, 1, 1); }
      }
      return;
    }
    e.spd = this.spd;
    const k = Math.min(1, dt * 10), ir = (o, eje, v) => { o.rotation[eje] += (v - o.rotation[eje]) * k; };
    if(e.moving) e.fase += dt * 6.5;
    const s = e.moving ? Math.sin(e.fase) : 0, zarpa = e.atk > 0 ? Math.sin(clamp(1 - e.atk / 0.25, 0, 1) * Math.PI) : 0;
    const prep = !e.moving && !npc.dead && e.atk <= 0 ? vpS(1 - e.cd / 0.45) : 0;
    ud.cuerpo.position.y = (e.atk > 0 ? -5 : 0) + Math.abs(s) * 0.7 + Math.sin(e.t * 2.4) * 0.25;
    ud.cuerpo.position.z = zarpa * 5;
    ir(ud.cuerpo, 'x', (e.moving ? 0.1 : 0) + zarpa * 0.3 - prep * 0.12);
    ir(pi, 'x', -s * 0.55); ir(pd, 'x', s * 0.55);
    ir(bi, 'x', s * 0.4 - prep * 1.6 - zarpa * 0.7); ir(bd, 'x', -s * 0.4 - prep * 2.2 - zarpa * 0.4);
    ir(bi, 'z', -0.18 - prep * 0.5); ir(bd, 'z', 0.18 + prep * 0.5);
    ir(ud.capa, 'x', (e.moving ? 0.28 : 0.05) + Math.sin(e.t * 5) * 0.05 + prep * 0.15);
    ud.capa.scale.x += (1 + prep * 0.5 + zarpa * 0.3 - ud.capa.scale.x) * k;
    ir(ud.cabeza, 'y', e.moving ? Math.sin(e.t * 1.2) * 0.25 : 0); ir(ud.cabeza, 'x', 0.1 + zarpa * 0.2);
  },

  onDestroy(e){
    if(e.hp > 0) return;
    vpHumo(e.x, 0, e.z, 34, 16, 0x4a4450, 2.2);     // se deshace en cenizas
    vpHumo(e.x, 10, e.z, 12, 9, 0x8f0f22, 1.4);
    ring(e.x, e.z, 55, 0xb0102a);
  },

  info(e){ return e.estado === 'asomando' ? 'anocheciendo' : 'señor de la noche'; }
};
