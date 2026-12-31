// =====================================================================
//  ENTIDAD: ESQUELETOS (horda de 20, salida zombi, cráter fijo 3 s)
//  v4: horda ampliada a 20 con reparto circular irregular para que no se
//  amontonen (sin depender del grid 3x3 de game.js)
// =====================================================================
window.ENTIDADES = window.ENTIDADES || {};

const SK_SPD = 38;
const SK_RISE_T = 0.72;
const SK_PROF = -62;
const SK_CRATER_VIDA = 3.0;
const SK_ESC = 0.78;
const SK_COUNT = 20;                // horda ampliada
const SK_HORDE_RADIUS = 95;         // radio del área de aparición
const SK_MIN_SEP = 22;              // separación mínima entre esqueletos

window.ENTIDADES.esqueletos = {
  nombre: 'Esqueleto',
  alias: [
    'esqueleto', 'esqueletos', 'horda de esqueletos', 'calaveras',
    'no muertos', 'skeleton', 'skeletons', 'huesos'
  ],
  descripcion: 'horda de 20 esqueletos que emergen a destiempo (hasta 3 s) en un área amplia',
  tipo: 'unidad', count: SK_COUNT,
  sinEtiqueta: true,                // sin label (game.js no lo crearía con 20 igual)
  spawnPadding: 38,
  spawnRandomArea: true,
  spreadBase: 20,
  spreadStep: 14,
  spawnGrid3x3: true,
  hp: 460, dmg: 5, rate: 0.95, rng: 8, spd: SK_SPD, r: 10,
  build: buildEsqueleto,

  init(e, idx = 0, total = SK_COUNT){
    const ud = e.mesh.userData;

    // ---- Reparto circular irregular para que 20 quepan sin amontonarse ----
    // Ignoramos la posición que dejó game.js (grid 3x3 rígido) y recolocamos
    // cada esqueleto en un anillo irregular alrededor del centro original.
    const pos = skPosicionHorda(e, idx, total);
    e.x = pos.x;
    e.z = pos.z;
    e.mesh.position.set(e.x, 0, e.z);

    // ---- Delay escalonado 0..3 s ----
    const maxSpread = 3.0;
    const ratio = total > 1 ? idx / (total - 1) : 0;
    e.spawnDelay = ratio * maxSpread + rnd(-0.15, 0.18);
    e.spawnDelay = clamp(e.spawnDelay, 0, 3.0);

    e.estado = 'esperando';
    e.te = 0;
    e.spd = 0;
    e.busy = true;
    e.cd = 0.45;
    e.atkPrev = 0;
    e.nGolpes = 0;
    e.fasePaso = rnd(0, Math.PI * 2);
    e.lx = e.x;
    e.lz = e.z;
    e.vel = 0;
    e.asomoTipo = idx % 2 === 0 ? 'brazo' : 'cabeza';
    e.emergioFx = false;
    e.craterCreado = false;
    e.rot = Math.atan2(npc.x - e.x, npc.z - e.z);

    if(e.lab) e.lab.visible = false;
    if(ud && ud.raiz){
      ud.raiz.position.y = SK_PROF;
      ud.raiz.visible = false;
    }
    if(ud && ud.mound){
      ud.mound.visible = false;
      ud.mound.scale.setScalar(0.01);
    }
  },

  update(e, dt){
    const ud = e.mesh.userData;
    if(!ud) return;

    const dx = npc.x - e.x, dz = npc.z - e.z;
    const dist = Math.hypot(dx, dz) || 1;
    const enRango = dist <= e.r + 36 + e.rng;

    // 1) Espera escalonada
    if(e.estado === 'esperando'){
      e.busy = true;
      e.spd = 0;
      e.spawnDelay -= dt;
      if(e.spawnDelay <= 0){
        e.estado = 'asomando';
        e.te = 0;
        if(ud.raiz) ud.raiz.visible = true;
        if(ud.mound) ud.mound.visible = true;
        skPolvo(e.x, e.z, 5, 4.5, 0.65);
      }
      return;
    }

    e.te += dt;

    // 2) Salida zombi
    if(e.estado === 'asomando'){
      e.busy = true;
      e.spd = 0;
      if(!npc.dead) e.rot = turn(e.rot, Math.atan2(dx, dz), Math.min(1, dt * 5));

      const p = skSuave(e.te / SK_RISE_T);
      if(ud.mound){
        ud.mound.visible = true;
        ud.mound.scale.set(0.5 + p * 0.65, 0.35 + Math.sin(p * Math.PI) * 0.65, 0.5 + p * 0.65);
      }

      if(p < 0.42){
        const q = p / 0.42;
        ud.raiz.position.y = SK_PROF + q * 16;
        if(e.asomoTipo === 'brazo'){
          ud.armR.rotation.x = -2.45 * q;
          ud.armL.rotation.x = 0.2;
          ud.head.rotation.x = 0.45;
        } else {
          ud.head.rotation.x = -0.35 * q;
          ud.jaw.rotation.x = 0.35 * q;
          ud.armL.rotation.x = 0.25;
          ud.armR.rotation.x = 0.25;
        }
      } else {
        if(!e.emergioFx){
          e.emergioFx = true;
          ring(e.x, e.z, 34, 0xd8d2c2);
          skPolvo(e.x, e.z, 7, 5.5, 0.75);
        }
        const q = (p - 0.42) / 0.58;
        ud.raiz.position.y = SK_PROF + 16 + q * (Math.abs(SK_PROF) - 16);
        ud.raiz.rotation.x = (1 - q) * 0.26;
      }

      if(e.te >= SK_RISE_T){
        e.estado = 'normal';
        e.te = 0;
        e.busy = false;
        e.spd = SK_SPD;
        e.cd = 0.35;
        ud.raiz.position.y = 0;
        ud.raiz.rotation.x = 0;
        if(e.lab) e.lab.visible = true;

        if(ud.mound && !e.craterCreado){
          e.craterCreado = true;
          skDejarCraterFijo(e, ud.mound);
        }
      }
      return;
    }

    // 3) Combate normal
    e.busy = false;
    e.spd = SK_SPD;
    if(e.lab && !e.lab.visible) e.lab.visible = true;

    const vel = Math.hypot(e.x - e.lx, e.z - e.lz) / Math.max(dt, 1e-3);
    e.vel += (vel - e.vel) * Math.min(1, dt * 10);
    e.lx = e.x;
    e.lz = e.z;
    const mov = clamp(e.vel / Math.max(1, SK_SPD), 0, 1);
    if(mov > 0.04) e.fasePaso += e.vel * dt * 0.22;

    const nuevoGolpe = e.atk > (e.atkPrev || 0) + 0.02;
    e.atkPrev = e.atk;
    if(nuevoGolpe){
      e.nGolpes++;
      boom(npc.x, 34, npc.z, 16, 0xe8e2d5, 0.18);
    }

    const k = Math.min(1, dt * 14);
    const f = e.fasePaso;
    const s = Math.sin(f) * mov;
    const c = Math.cos(f) * mov;
    const lado = e.nGolpes % 2 === 0 ? 1 : -1;
    const prep = (enRango && e.atk <= 0 && e.cd > 0 && e.cd < 0.22) ? skSuave(1 - e.cd / 0.22) : 0;
    const atkQ = e.atk > 0 ? clamp(1 - e.atk / 0.25, 0, 1) : -1;
    const atkWave = atkQ >= 0 ? Math.sin(atkQ * Math.PI) : 0;

    ud.pelvis.position.y = 22 - Math.abs(s) * 1.6 + Math.sin(e.t * 3.4) * 0.4 * (1 - mov);
    ud.pelvis.rotation.z = c * 0.06;
    ud.torso.rotation.y += (-s * 0.16 + lado * atkWave * 0.25 - ud.torso.rotation.y) * k;
    ud.torso.rotation.x += (0.06 + atkWave * 0.28 - ud.torso.rotation.x) * k;

    ud.legL.rotation.x += (-s * 0.72 - ud.legL.rotation.x) * k;
    ud.legR.rotation.x += (s * 0.72 - ud.legR.rotation.x) * k;
    ud.kneeL.rotation.x += (Math.max(0, c) * 0.55 - ud.kneeL.rotation.x) * k;
    ud.kneeR.rotation.x += (Math.max(0, -c) * 0.55 - ud.kneeR.rotation.x) * k;

    const armLTarget = (lado > 0 ? (-prep * 1.2 - atkWave * 1.45) : (-0.25)) + s * 0.55 * (1 - atkWave);
    const armRTarget = (lado < 0 ? (-prep * 1.2 - atkWave * 1.45) : (-0.25)) - s * 0.55 * (1 - atkWave);
    ud.armL.rotation.x += (armLTarget - ud.armL.rotation.x) * k;
    ud.armR.rotation.x += (armRTarget - ud.armR.rotation.x) * k;
    ud.elbowL.rotation.x += (-0.35 - atkWave * 0.35 - ud.elbowL.rotation.x) * k;
    ud.elbowR.rotation.x += (-0.35 - atkWave * 0.35 - ud.elbowR.rotation.x) * k;

    ud.head.rotation.y += (Math.sin(e.t * 2.5 + e.fasePaso) * 0.14 - ud.head.rotation.y) * k;
    ud.head.rotation.x += (-0.06 * atkWave - ud.head.rotation.x) * k;
    ud.jaw.rotation.x += (0.06 + atkWave * 0.42 - ud.jaw.rotation.x) * k;
  },

  info(e){
    if(e.estado === 'esperando') return 'bajo tierra';
    if(e.estado === 'asomando') return 'emergiendo';
    return 'horda ósea';
  }
};

const skSuave = t => {
  t = clamp(t, 0, 1);
  return t * t * (3 - 2 * t);
};

// =====================================================================
//  POSICIÓN PARA CADA ESQUELETO DE LA HORDA (reparto circular irregular)
//  - Ignora la posición del grid 3x3 que puso game.js
//  - Usa el centro aproximado de la horda (media de las posiciones ya
//    colocadas por game.js, pero solo la del primer frame) para distribuir
//  - Si no hay centro fiable, usa la posición original de e
// =====================================================================
function skPosicionHorda(e, idx, total){
  // Centro de la horda: aproximamos con el Coloso como referencia y un
  // desplazamiento radial aleatorio, para que la horda aparezca en un área
  // alrededor del Coloso pero sin caer encima.
  //
  // game.js ya colocó e.x/e.z con spawnRandomArea=true en algún punto del
  // mapa. Usamos ese punto como "origen" del sector de la horda.
  const cx = e.x;
  const cz = e.z;

  // Sector angular asignado a este esqueleto: 2π / total
  const sectorAng = (Math.PI * 2) / Math.max(1, total);
  const startAng = (idx / Math.max(1, total)) * Math.PI * 2 + rnd(-0.15, 0.15);

  // Dos radios alternos para que no queden todos en el mismo anillo
  const anillo = idx % 2;
  const baseR = anillo === 0 ? SK_HORDE_RADIUS * 0.65 : SK_HORDE_RADIUS;
  const rad = baseR + rnd(-14, 14);

  const px = clamp(cx + Math.cos(startAng) * rad, -A + 30, A - 30);
  const pz = clamp(cz + Math.sin(startAng) * rad, -A + 30, A - 30);

  // Evitar solaparse con esqueletos ya colocados
  const colocados = (typeof ents !== 'undefined' && ents)
    ? ents.filter(o => o.key === 'esqueletos' && o !== e)
    : [];

  let bx = px, bz = pz;
  let mejorSep = Infinity;
  for(const o of colocados){
    const d = Math.hypot(px - o.x, pz - o.z);
    if(d < mejorSep) mejorSep = d;
  }
  if(mejorSep < SK_MIN_SEP){
    // Reintentar en un punto cercano hasta separarnos
    for(let intento = 0; intento < 20; intento++){
      const a2 = startAng + rnd(-0.5, 0.5);
      const r2 = baseR + rnd(-25, 25);
      const nx = clamp(cx + Math.cos(a2) * r2, -A + 30, A - 30);
      const nz = clamp(cz + Math.sin(a2) * r2, -A + 30, A - 30);
      let sep = Infinity;
      for(const o of colocados){
        const d = Math.hypot(nx - o.x, nz - o.z);
        if(d < sep) sep = d;
      }
      if(sep > mejorSep){
        mejorSep = sep;
        bx = nx;
        bz = nz;
      }
      if(sep >= SK_MIN_SEP) break;
    }
  }

  return {x: bx, z: bz};
}

// =====================================================================
//  CRÁTER FIJO: se separa del esqueleto y se queda en el suelo 3 s
// =====================================================================
function skDejarCraterFijo(e, moundMesh){
  e.mesh.updateMatrixWorld(true);
  const worldPos = new THREE.Vector3();
  moundMesh.getWorldPosition(worldPos);

  moundMesh.parent.remove(moundMesh);

  const crater = new THREE.Group();
  crater.position.set(worldPos.x, worldPos.y, worldPos.z);
  crater.rotation.y = e.mesh.rotation.y;
  crater.add(moundMesh);

  const halo = new THREE.Mesh(
    new THREE.RingGeometry(0.7, 1.0, 24),
    new THREE.MeshBasicMaterial({color: 0x3a2a18, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false})
  );
  halo.rotation.x = -Math.PI / 2;
  halo.position.y = 0.35;
  halo.scale.setScalar(11);
  crater.add(halo);

  const sombra = new THREE.Mesh(
    new THREE.CircleGeometry(1, 20),
    new THREE.MeshBasicMaterial({color: 0x1a1208, transparent: true, opacity: 0.4, depthWrite: false})
  );
  sombra.rotation.x = -Math.PI / 2;
  sombra.position.y = 0.3;
  sombra.scale.setScalar(9.5);
  crater.add(sombra);

  const vida = SK_CRATER_VIDA;
  addFx(crater, vida, (grp, p) => {
    const enterrar = clamp((p - 0.85) / 0.15, 0, 1);
    const ease = enterrar * enterrar * (3 - 2 * enterrar);

    grp.position.y = worldPos.y - ease * 1.6;
    const scale = 1 - ease * 0.7;
    grp.scale.setScalar(scale);

    halo.material.opacity = 0.55 * (1 - ease);
    sombra.material.opacity = 0.4 * (1 - ease);

    moundMesh.scale.set(
      (0.5 + 0.65) * (1 - ease * 0.5),
      (0.35 + 0.65 * 0.5) * (1 - ease * 0.6),
      (0.5 + 0.65) * (1 - ease * 0.5)
    );
  });
}

function skPolvo(x, z, n, r, vida){
  const g = new THREE.Group(), pf = [];
  const geo = new THREE.SphereGeometry(1, 5, 5);
  const mat = new THREE.MeshBasicMaterial({color: 0x8b7e6b, transparent: true, opacity: 0.45, depthWrite: false});
  for(let i = 0; i < n; i++){
    const m = new THREE.Mesh(geo, mat);
    pf.push({m, a: (i / n) * Math.PI * 2 + rnd(-0.3, 0.3), v: rnd(10, 24), h: rnd(4, 12)});
    g.add(m);
  }
  addFx(g, vida, (grp, p) => {
    for(const q of pf){
      q.m.position.set(x + Math.cos(q.a) * q.v * p, 1.5 + q.h * p, z + Math.sin(q.a) * q.v * p);
      q.m.scale.setScalar(r * (0.4 + p));
    }
    mat.opacity = 0.45 * (1 - p);
  });
}

function buildEsqueleto(){
  const root = new THREE.Group();
  const bone = 0xe8e2d2, darkBone = 0xbcb3a0, socket = 0x1e1b18;

  const escRoot = new THREE.Group();
  escRoot.scale.setScalar(SK_ESC);
  root.add(escRoot);

  const mound = part(sph(12, 7), 0x4c5d3c, 0, 1.5, 0);
  mound.scale.set(1.1, 0.35, 1.1);
  mound.visible = false;
  root.add(mound);

  const raiz = new THREE.Group();
  escRoot.add(raiz);

  const pelvis = new THREE.Group();
  pelvis.position.set(0, 22, 0);
  raiz.add(pelvis);
  pelvis.add(part(box(12, 5.5, 8), darkBone, 0, 0, 0));

  const crearPierna = x => {
    const leg = new THREE.Group();
    leg.position.set(x, -2, 0);
    leg.add(part(box(3.8, 10.5, 4.0), bone, 0, -5.2, 0));
    const knee = new THREE.Group();
    knee.position.set(0, -10.5, 0);
    knee.add(part(sph(2.3, 5), darkBone, 0, 0, 0.5));
    knee.add(part(box(3.4, 10.5, 3.6), darkBone, 0, -5.2, 0));
    knee.add(part(box(4.2, 2.5, 6.2), bone, 0, -10.8, 1.1));
    leg.add(knee);
    pelvis.add(leg);
    return {leg, knee};
  };
  const pL = crearPierna(-3.6), pR = crearPierna(3.6);

  const torso = new THREE.Group();
  torso.position.set(0, 3, 0);
  pelvis.add(torso);
  torso.add(part(box(3.2, 19, 3.2), darkBone, 0, 9.5, -1.8));
  for(let i = 0; i < 4; i++){
    const w = 13.5 - i * 1.1;
    torso.add(part(box(w, 2.1, 6.6), i % 2 === 0 ? bone : darkBone, 0, 6.5 + i * 3.4, 0.4));
  }

  const crearBrazo = lado => {
    const arm = new THREE.Group();
    arm.position.set(lado * 7.8, 16.5, 0);
    torso.add(arm);
    arm.add(part(sph(2.7, 5), darkBone, 0, 0, 0));
    arm.add(part(box(3.1, 9.5, 3.1), bone, 0, -4.8, 0));
    const elbow = new THREE.Group();
    elbow.position.set(0, -9.8, 0);
    arm.add(elbow);
    elbow.add(part(box(2.8, 9.8, 2.8), darkBone, 0, -4.9, 0));
    elbow.add(part(box(3.5, 3.2, 3.6), bone, 0, -10.6, 0.6));
    return {arm, elbow};
  };
  const bL = crearBrazo(-1), bR = crearBrazo(1);

  const head = new THREE.Group();
  head.position.set(0, 21.5, 0.6);
  torso.add(head);
  head.add(part(box(9.4, 8.8, 9.4), bone, 0, 4.4, 0));
  head.add(
    part(box(2.6, 2.4, 1.2), socket, -2.3, 5.2, 4.4),
    part(box(2.6, 2.4, 1.2), socket, 2.3, 5.2, 4.4),
    part(box(1.6, 2.0, 1.2), socket, 0, 3.0, 4.5)
  );
  const jaw = new THREE.Group();
  jaw.position.set(0, 1.2, 1.0);
  jaw.add(part(box(6.8, 2.6, 6.4), darkBone, 0, -1.3, 0.8));
  head.add(jaw);

  root.userData = {
    h: 44, raiz, mound, pelvis, torso, head, jaw,
    legL: pL.leg, legR: pR.leg, kneeL: pL.knee, kneeR: pR.knee,
    armL: bL.arm, armR: bR.arm, elbowL: bL.elbow, elbowR: bR.elbow
  };
  return root;
}