// =====================================================================
//  ENTIDAD: HOMBRE LOBO (50 u) — emerge, aúlla 3 s y caza.
//  Al morir aúlla 2 s y se hunde. Compatible con Three.js r128.
//  NECESITA vampiro.js: comparten la noche, los faroles y ayudantes.
// =====================================================================
window.ENTIDADES = window.ENTIDADES || {};

const LB_SALIR = 1, LB_AULLIDO = 3;              // entrada: 4 s
const LB_MUERTE_AULLIDO = 2, LB_HUNDIR = 1.2;
const LB_PELO = 0x4a4550, LB_PELO2 = 0x2d2933, LB_PECHO = 0x8b8290, LB_GARRA = 0xe8e0cc;

function lbBuild(){
  const root = new THREE.Group(), cuerpo = vpNodo(root, 0, 0, 0);
  const B = (p, pos, s, col = LB_PELO, r, em) => vpPieza(p, vpBola(), col, pos, s, r, em);
  const cono = (p, col, pos, radio, alto, r) => vpPieza(p, vpGeo(`lc${radio}_${alto}`, () => new THREE.ConeGeometry(radio, alto, 4)), col, pos, null, r);
  const hueso = (p, largo, a, b, col) => vpPieza(p, vpGeo(`ll${largo}_${a}_${b}`, () => new THREE.CylinderGeometry(a, b, largo, 7)), col, [0, -largo / 2, 0]);

  const cadera = vpNodo(cuerpo, 0, 22, -1);
  B(cadera, [0, 0, 0], [5, 4, 4], LB_PELO2);
  const piernas = [], brazos = [];
  for(const s of [-1, 1]){                        // patas de lobo (rodilla invertida)
    const muslo = vpNodo(cadera, s * 4.2, 0, 0); hueso(muslo, 11, 3, 1.7, LB_PELO);
    muslo.rotation.x = -0.6;
    const canilla = vpNodo(muslo, 0, -11, 0); hueso(canilla, 9, 1.8, 1.1, LB_PELO2);
    canilla.rotation.x = 1.2;
    const pie = vpNodo(canilla, 0, -9, 0); hueso(pie, 6, 1.2, 1, LB_PELO);
    pie.rotation.x = -0.6;
    B(pie, [0, -6, 1.6], [2, 1.2, 3.2], LB_PELO2);
    for(let i = -1; i <= 1; i++) cono(pie, LB_GARRA, [i * 1.1, -6.3, 4.6], 0.4, 1.8, [Math.PI / 2, 0, 0]);
    piernas.push({muslo, canilla, pie});
  }
  const torso = vpNodo(cadera, 0, 2, 0);
  B(torso, [0, 4, 0.5], [4.3, 6, 3.6], LB_PELO2);
  B(torso, [0, 11, 1.5], [8.2, 6.5, 5.8]);
  B(torso, [0, 10, 5], [5, 5, 2.8], LB_PECHO);
  for(let i = 0; i < 14; i++){                    // melena
    const a = i / 14 * 6.283;
    cono(torso, i % 2 ? LB_PELO : LB_PELO2, [Math.cos(a) * 6, 15 + Math.sin(a) * 2, Math.sin(a) * 3.5 + 0.5], 1.8, 6, [Math.sin(a) * 0.9 - 0.4, 0, -Math.cos(a) * 0.9]);
  }
  for(const s of [-1, 1]){
    const hombro = vpNodo(torso, s * 8.5, 13, 1.5);
    B(hombro, [0, 0, 0], [3.5, 3.4, 3.4]); hueso(hombro, 10, 2.5, 1.7, LB_PELO);
    const codo = vpNodo(hombro, 0, -10, 0); hueso(codo, 10, 2.2, 1.4, LB_PELO2);
    B(codo, [0, -11, 0.4], [2.2, 2, 1.9], LB_PECHO);
    for(let i = -1; i <= 1; i++) cono(codo, LB_GARRA, [i * 1.2, -13.8, 1.3], 0.5, 3.6, [Math.PI - 0.35, 0, i * 0.2]);
    brazos.push({hombro, codo});
  }
  const cabeza = vpNodo(torso, 0, 17, 4);
  B(cabeza, [0, 2, 0], [3.7, 3.4, 3.6]);
  B(cabeza, [0, 1.8, 4], [2, 1.5, 3.4], LB_PECHO);
  B(cabeza, [0, 2.4, 7.2], [1, 0.8, 0.8], 0x0d0b10);
  const quijada = vpNodo(cabeza, 0, 0.6, 2);
  B(quijada, [0, -0.6, 2.4], [1.7, 0.7, 2.8], LB_PELO2);
  for(const s of [-1, 1]){
    cono(cabeza, LB_PELO2, [s * 2.4, 5.6, -0.5], 1.3, 4.6, [-0.2, 0, -s * 0.35]);
    cono(cabeza, LB_PELO, [s * 3.6, 1.4, 0], 1.4, 4, [0, 0, -s * 2]);
    B(cabeza, [s * 1.7, 3.2, 3.1], [0.7, 0.45, 0.4], 0xffc400, null, 0xffa000);
    cono(cabeza, LB_GARRA, [s * 1.2, 0.5, 6], 0.35, 1.6, [Math.PI, 0, 0]);
    cono(quijada, LB_GARRA, [s * 1, 0.2, 4.4], 0.3, 1.2);
  }
  const cola = []; let padre = vpNodo(cadera, 0, 1, -3.5);
  for(let i = 0; i < 4; i++){
    B(padre, [0, 0, -2], [2.2 - i * 0.35, 2 - i * 0.3, 3], i === 3 ? LB_PECHO : LB_PELO);
    cola.push(padre); padre = vpNodo(padre, 0, 0, -4);
  }
  root.userData = {h: 50, cuerpo, cadera, torso, cabeza, quijada, cola, piernas, brazos};
  return root;
}

// terrones que saltan del suelo
function lbTierra(x, z){
  const g = new THREE.Group(), L = [];
  for(let i = 0; i < 22; i++){
    const m = new THREE.Mesh(vpBola(), vpMat(i % 2 ? 0x5a3d26 : 0x7a583c));
    g.add(m); L.push({m, a: i * 2.4, v: rnd(8, 30), vy: rnd(25, 55), s: rnd(0.8, 2.6)});
  }
  addFx(g, 2, (grp, p) => {
    const t = p * 2;
    for(const q of L){
      q.m.position.set(clamp(x + Math.cos(q.a) * (6 + q.v * Math.min(t, 1)), -A + 3, A - 3), Math.max(q.s * 0.5, q.vy * t - 55 * t * t), clamp(z + Math.sin(q.a) * (6 + q.v * Math.min(t, 1)), -A + 3, A - 3));
      q.m.scale.setScalar(Math.max(0.01, q.s * (1 - vpS((p - 0.7) / 0.3))));
    }
    grp.visible = p < 0.99;
  });
}
// ondas del aullido
function lbOnda(e){
  ring(e.x, e.z, 60, 0xbfc8ff);
  const m = new THREE.Mesh(vpGeo('onda', () => new THREE.TorusGeometry(1, 0.035, 4, 28)), vpLuz(0xbfc8ff, 0.7));
  m.position.set(e.x, 46, e.z); m.rotation.x = Math.PI / 2;
  addFx(m, 0.8, (o, p) => { o.scale.setScalar(3 + p * 34); o.position.y = 46 + p * 20; o.material.opacity = 0.7 * (1 - p); o.visible = p < 0.99; });
}

// pose suavizada: a = cuánto aúlla (0 a 1)
function lbPose(ud, k, t, a, paso, andar, garra, mano, prep){
  const ir = (o, eje, v) => { o.rotation[eje] += (v - o.rotation[eje]) * k; };
  const s = Math.sin(paso) * andar, c = Math.cos(paso) * andar, resp = Math.sin(t * 3);
  const tiembla = a * Math.sin(t * 38) * 0.035;
  ud.cadera.position.y = 22 + Math.abs(c) * 2 + resp * 0.3 - prep * 2;
  ir(ud.torso, 'x', 0.45 - a * 0.75 + andar * 0.25 + prep * 0.15);
  ir(ud.torso, 'y', (mano ? 1 : -1) * garra * 0.5 - s * 0.18);
  ud.torso.scale.set(1 + resp * 0.015 + a * 0.06, 1 + resp * 0.02, 1 + a * 0.08);
  ir(ud.cabeza, 'x', -0.35 - a * 0.95 + tiembla);
  ir(ud.cabeza, 'y', a || andar > 0.5 ? 0 : Math.sin(t * 1.4) * 0.35);
  ir(ud.quijada, 'x', a * 0.75 + garra * 0.6 + Math.max(0, resp) * 0.12);
  ud.piernas.forEach((p, i) => {
    const v = i ? -s : s, alza = Math.max(0, i ? -c : c);
    ir(p.muslo, 'x', -0.6 - v * 0.75); ir(p.canilla, 'x', 1.2 + alza * 0.6); ir(p.pie, 'x', -0.6 - alza * 0.4 + v * 0.3);
  });
  ud.brazos.forEach((b, i) => {
    const lado = i ? 1 : -1, golpea = (i === mano) ? garra : 0, carga = (i === mano) ? prep : 0;
    ir(b.hombro, 'x', -0.35 + (i ? -s : s) * 0.8 - golpea * 1.8 - carga * 0.9 + a * 0.5);
    ir(b.hombro, 'z', lado * (0.28 + a * 0.7 + carga * 0.4) - lado * golpea * 0.6);
    ir(b.codo, 'x', -0.6 - golpea * 0.3 + a * 0.2 - andar * 0.3);
  });
  ud.cola.forEach((n, i) => { ir(n, 'y', Math.sin(t * 4 - i * 0.8) * (0.2 + andar * 0.15)); ir(n, 'x', (i ? 0.12 : -0.5) + a * 0.25); });
}

window.ENTIDADES.hombrelobo = {
  nombre: 'Hombre Lobo',
  alias: ['hombre lobo', 'hombrelobo', 'lobo', 'licantropo', 'licántropo', 'werewolf'],
  descripcion: 'trae la noche, emerge aullando y ataca muy rápido',
  tipo: 'unidad', count: 1, spawnPadding: 48,
  hp: 2500, dmg: 40, rate: 0.4, rng: 8, spd: 85, r: 14,
  build: lbBuild,

  init(e){
    e.estado = 'asomando'; e.te = 0; e.spd = 0; e.paso = 0; e.mano = 0; e.atkPrev = 0; e.ondas = 0;
    e.rot = Math.atan2(npc.x - e.x, npc.z - e.z);
    e.mesh.userData.cuerpo.position.y = -52;
    vpAnochecer();
    lbTierra(e.x, e.z);
  },

  // en vez de desaparecer, se queda para aullar y hundirse
  onBeforeKill(e){
    e.estado = 'bajando'; e.te = 0; e.ondas = 0; e.spd = 0;
    e.hp = 0; e.hpRespaldo = 0;
    if(e.lab) e.lab.visible = false;
    log('🐺 El Hombre Lobo lanza su último aullido...');
    return true;
  },

  update(e, dt){
    dt = Math.min(dt, 0.05);
    const ud = e.mesh.userData, k = Math.min(1, dt * 10), y = ud.cuerpo.position;

    if(e.estado === 'asomando'){
      e.spd = 0; e.busy = true; e.te += dt;
      const t = e.te - LB_SALIR, p = clamp(e.te / LB_SALIR, 0, 1);
      y.y = -52 * (1 - vpS(p)) + (t > 0 && t < 0.4 ? Math.sin(t / 0.4 * Math.PI) * 4 : 0);
      const a = vpS(t / 0.5) * (1 - vpS((t - LB_AULLIDO + 0.4) / 0.4));
      if(t > 0.4 + e.ondas * 0.6 && e.ondas < 4){ e.ondas++; lbOnda(e); shake = Math.max(shake, 0.25); }
      lbPose(ud, k, e.t, a, 0, 0, 0, 0, 0);
      if(t >= LB_AULLIDO){ e.estado = 'normal'; e.spd = this.spd; e.cd = 0.3; y.y = 0; }
      return;
    }

    if(e.estado === 'bajando'){
      e.spd = 0; e.busy = true; e.te += dt;
      const h = (e.te - LB_MUERTE_AULLIDO) / LB_HUNDIR;
      const a = vpS(e.te / 0.5) * (1 - vpS(h / 0.5));
      if(e.te > 0.3 + e.ondas * 0.55 && e.ondas < 3){ e.ondas++; lbOnda(e); }
      lbPose(ud, k, e.t, a, 0, 0, 0, 0, vpS(h) * 2);
      if(h > 0){
        if(e.ondas < 4){ e.ondas = 4; lbTierra(e.x, e.z); }
        y.y = -55 * vpS(h); y.x = Math.sin(e.te * 40) * 0.8;
      }
      if(h >= 1) dropEnt(e);
      return;
    }

    e.spd = this.spd;
    if(e.moving) e.paso += dt * 10;
    e.andar = (e.andar || 0) + ((e.moving ? 1 : 0) - (e.andar || 0)) * k;
    if(e.atk > e.atkPrev + 0.02){ e.mano = 1 - e.mano; boom(npc.x, 35, npc.z, 14, 0xffd0d0, 0.15); }   // zarpas alternas
    e.atkPrev = e.atk;
    const garra = e.atk > 0 ? Math.sin(clamp(1 - e.atk / 0.25, 0, 1) * Math.PI) : 0;
    const prep = !e.moving && e.atk <= 0 && !npc.dead ? vpS(1 - e.cd / 0.15) : 0;
    y.y = e.atk > 0 ? -5 : 0;
    y.z = garra * 5;
    lbPose(ud, Math.min(1, dt * 18), e.t, 0, e.paso, e.andar, garra, e.mano, prep);
  },

  info(e){ return e.estado === 'asomando' ? 'aullando' : e.estado === 'bajando' ? 'cayendo' : 'cazando'; }
};
