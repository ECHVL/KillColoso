// =====================================================================
//  ENTIDAD: ZEUS (invocación con rayo lejos del Coloso, rayos irregulares y TP)
// =====================================================================
window.ENTIDADES = window.ENTIDADES || {};

const Z_INVOC_T = 0.55;
const Z_TP_CADA = 5.0;
const Z_DIST_MIN_CUADRICULAS = 3;

window.ENTIDADES.zeus = {
  nombre: 'Zeus',
  alias: [
    'zeus', 'dios del rayo', 'dios del trueno', 'jupiter', 'zeuss'
  ],
  descripcion: 'dios del rayo: aparece con un rayo lejos del Coloso, lanza rayos irregulares y se teletransporta con rayo visual',
  tipo: 'unidad', hp: 3800, dmg: 110, rate: 2.0, rng: 280, spd: 12, r: 12,
  spawnPadding: 34,
  build: buildZeus,

  init(e){
    const ud = e.mesh.userData;
    const lejos = buscarPuntoMasLejanoColoso(e.x, e.z);
    e.x = lejos.x;
    e.z = lejos.z;
    e.mesh.position.set(e.x, 0, e.z);

    e.estado = 'invocando';
    e.invulnerable = true;
    e.ignoradoPorColoso = true;
    e.te = 0;
    e.golpeadoInvoc = false;
    e.cd = 1.1;
    e.tpCd = Z_TP_CADA;
    e.castAnim = 0;
    e.rot = Math.atan2(npc.x - e.x, npc.z - e.z);

    if(e.lab) e.lab.visible = false;
    if(ud && ud.bodyRoot){
      ud.bodyRoot.visible = false;
      ud.bodyRoot.scale.setScalar(0.15);
    }

    // Rayo de invocación justo donde aparecerá Zeus
    lanzarRayoRealista(e.x, 340, e.z, e.x, 12, e.z, 0xfff59d, 0xffffff, 0.52, 3);
    ring(e.x, e.z, 54, 0xfff59d);
    shake = Math.max(shake, 0.42);
    log('⚡ ¡Un rayo cae lejos del Coloso... Zeus está por descender!');
  },

  update(e, dt){
    e.busy = true;
    const ud = e.mesh.userData;
    if(!ud) return;

    // 1) Animación de invocación: al caer el rayo aparece Zeus
    if(e.estado === 'invocando'){
      e.invulnerable = true;
      e.ignoradoPorColoso = true;
      if(e.lab) e.lab.visible = false;
      e.te += dt;

      if(!e.golpeadoInvoc && e.te >= 0.14){
        e.golpeadoInvoc = true;
        if(ud.bodyRoot) ud.bodyRoot.visible = true;
        boom(e.x, 28, e.z, 48, 0xfff59d, 0.42);
        ring(e.x, e.z, 68, 0xffffff);
        shake = Math.max(shake, 0.5);
        log('⚡ ¡Zeus ha aparecido tras el impacto del rayo!');
      }

      if(ud.bodyRoot && ud.bodyRoot.visible){
        const p = clamp((e.te - 0.14) / Math.max(0.01, Z_INVOC_T - 0.14), 0, 1);
        const s = 0.15 + 0.85 * zSuave(p);
        ud.bodyRoot.scale.setScalar(s);
      }

      if(e.te >= Z_INVOC_T){
        e.estado = 'normal';
        e.invulnerable = false;
        e.ignoradoPorColoso = false;
        if(ud.bodyRoot) ud.bodyRoot.scale.setScalar(1);
        if(e.lab) e.lab.visible = true;
      }
      zeusAnimar(e, ud, dt, 0);
      return;
    }

    // 2) Teletransporte cada 5 s con rayo SOLO VISUAL (sin daño) en el destino
    e.tpCd -= dt;
    if(e.tpCd <= 0 && !npc.dead){
      e.tpCd = Z_TP_CADA;
      teletransportarZeus(e);
    }

    // 3) Ataque con rayo irregular hacia el Coloso
    if(!npc.dead){
      const targetRot = Math.atan2(npc.x - e.x, npc.z - e.z);
      e.rot = turn(e.rot, targetRot, Math.min(1, dt * 10));

      if(e.cd <= 0){
        e.cd = e.rate;
        e.atk = 0.35;
        e.castAnim = 1.0;

        const startX = e.x + Math.sin(e.rot) * 8;
        const startZ = e.z + Math.cos(e.rot) * 8;
        lanzarRayoRealista(startX, 46, startZ, npc.x, 60, npc.z, 0xfbbf24, 0xffffff, 0.34, 2);
        lanzarRayoRealista(npc.x, 310, npc.z, npc.x, 20, npc.z, 0xfff59d, 0xffffff, 0.28, 1);
        boom(npc.x, 60, npc.z, 36, 0xfde047, 0.32);
        ring(npc.x, npc.z, 46, 0xfef08a);
        shake = Math.max(shake, 0.32);
        hurtNpc(this.dmg);
      }
    }

    zeusAnimar(e, ud, dt, 1);
  },

  info(e){
    if(e.estado === 'invocando') return 'descendiendo en rayo';
    return 'TP en ' + Math.max(0, e.tpCd).toFixed(1) + ' s';
  }
};

const zSuave = t => {
  t = clamp(t, 0, 1);
  return t * t * (3 - 2 * t);
};

function buscarPuntoMasLejanoColoso(fallbackX, fallbackZ){
  const pad = 34;
  let mejorX = fallbackX, mejorZ = fallbackZ, mejorD = -1;
  for(let i = 0; i < 36; i++){
    const a = (i / 36) * Math.PI * 2 + rnd(-0.08, 0.08);
    const candX = clamp(Math.cos(a) * (A - pad), -A + pad, A - pad);
    const candZ = clamp(Math.sin(a) * (A - pad), -A + pad, A - pad);
    const d = Math.hypot(candX - npc.x, candZ - npc.z);
    if(d > mejorD){
      mejorD = d;
      mejorX = candX;
      mejorZ = candZ;
    }
  }
  return {x: mejorX, z: mejorZ};
}

function teletransportarZeus(e){
  const tamCuadricula = (A * 2) / 12;
  const minDist = tamCuadricula * Z_DIST_MIN_CUADRICULAS;
  let tx = e.x, tz = e.z, mejorD = -1;

  for(let i = 0; i < 24; i++){
    const candX = rnd(-A + 32, A - 32);
    const candZ = rnd(-A + 32, A - 32);
    const d = Math.hypot(candX - npc.x, candZ - npc.z);
    if(d >= minDist){
      tx = candX; tz = candZ;
      break;
    }
    if(d > mejorD){
      mejorD = d;
      tx = candX; tz = candZ;
    }
  }

  boom(e.x, 26, e.z, 30, 0xfde047, 0.32);
  e.x = tx;
  e.z = tz;
  e.mesh.position.set(e.x, 0, e.z);
  e.rot = Math.atan2(npc.x - e.x, npc.z - e.z);

  // Rayo de teletransporte: 100% visual (NO llama a hurtNpc)
  lanzarRayoRealista(e.x, 320, e.z, e.x, 8, e.z, 0xfff59d, 0xffffff, 0.42, 2);
  ring(e.x, e.z, 46, 0xfff59d);
  boom(e.x, 24, e.z, 38, 0xffffff, 0.34);
  shake = Math.max(shake, 0.24);
  log('⚡ ¡Zeus se teletransportó con un rayo!');
}

function crearTramoRayo(p0, p1, col, grosor, opacidad){
  const v0 = new THREE.Vector3(p0[0], p0[1], p0[2]);
  const v1 = new THREE.Vector3(p1[0], p1[1], p1[2]);
  const dir = v1.clone().sub(v0);
  const len = dir.length();
  if(len < 0.01) return null;

  const geo = new THREE.CylinderGeometry(grosor * 0.72, grosor, len, 5, 1);
  const mat = new THREE.MeshBasicMaterial({
    color: col, transparent: true, opacity: opacidad, depthWrite: false
  });
  const m = new THREE.Mesh(geo, mat);
  m.position.copy(v0).add(v1).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return m;
}

function lanzarRayoRealista(ax, ay, az, bx, by, bz, colAura, colNucleo, vida, ramas){
  const pasos = 12;
  const pts = [[ax, ay, az]];
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  const len = Math.hypot(dx, dy, dz) || 1;
  const dispBase = Math.min(28, len * 0.14);

  for(let i = 1; i < pasos; i++){
    const t = i / pasos;
    const env = Math.sin(t * Math.PI);
    const jx = rnd(-1, 1) * dispBase * env;
    const jy = rnd(-0.35, 0.35) * (dispBase * 0.35) * env;
    const jz = rnd(-1, 1) * dispBase * env;
    pts.push([ax + dx * t + jx, ay + dy * t + jy, az + dz * t + jz]);
  }
  pts.push([bx, by, bz]);

  const g = new THREE.Group();
  const mats = [];

  const agregarCadena = (cadena, grosor, color, op) => {
    for(let i = 0; i < cadena.length - 1; i++){
      const seg = crearTramoRayo(cadena[i], cadena[i + 1], color, grosor, op);
      if(seg){
        g.add(seg);
        mats.push(seg.material);
      }
    }
  };

  agregarCadena(pts, 4.6, colAura, 0.72);
  agregarCadena(pts, 1.8, colNucleo, 0.98);

  // Ramificaciones irregulares secundarias
  const numRamas = ramas || 0;
  for(let r = 0; r < numRamas; r++){
    const idx = Math.floor(rnd(2, pts.length - 2));
    const orig = pts[idx];
    const forkPts = [orig];
    let fx = orig[0], fy = orig[1], fz = orig[2];
    const segs = Math.floor(rnd(3, 6));
    for(let s = 0; s < segs; s++){
      fx += rnd(-26, 26);
      fy += rnd(-34, -8);
      fz += rnd(-26, 26);
      forkPts.push([fx, fy, fz]);
    }
    agregarCadena(forkPts, 2.2, colAura, 0.65);
    agregarCadena(forkPts, 0.9, colNucleo, 0.9);
  }

  addFx(g, vida, (grp, p) => {
    const fade = Math.pow(1 - p, 1.4);
    for(const m of mats) m.opacity = fade;
    const sc = 1 + p * 0.25;
    grp.scale.set(sc, 1, sc);
  });
}

function zeusAnimar(e, ud, dt, activeBlend){
  const k = Math.min(1, dt * 12);
  e.castAnim = Math.max(0, (e.castAnim || 0) - dt * 2.8);
  const cast = Math.sin(e.castAnim * Math.PI);

  if(ud.bodyRoot){
    const hoverY = activeBlend * (Math.sin(e.t * 3.4) * 3.5 + 4.5);
    ud.bodyRoot.position.y += (hoverY - ud.bodyRoot.position.y) * k;
  }
  if(ud.cape){
    ud.cape.rotation.x = 0.22 + Math.sin(e.t * 6.2) * 0.14 + cast * 0.22;
    ud.cape.rotation.z = Math.cos(e.t * 4.5) * 0.08;
  }
  if(ud.armR){
    const targetX = -cast * 1.45 + Math.sin(e.t * 2.8) * 0.08;
    ud.armR.rotation.x += (targetX - ud.armR.rotation.x) * k;
  }
  if(ud.armL){
    ud.armL.rotation.x += (-cast * 0.45 - Math.sin(e.t * 2.8) * 0.08 - ud.armL.rotation.x) * k;
  }
  if(ud.boltOrb){
    ud.boltOrb.visible = cast > 0.05 || e.estado === 'invocando';
    const sc = 0.6 + cast * 1.5 + Math.sin(e.t * 30) * 0.25;
    ud.boltOrb.scale.setScalar(sc);
  }
  if(ud.halo){
    ud.halo.rotation.z += dt * (1.8 + cast * 6.0);
    ud.halo.rotation.x = 0.28 + Math.sin(e.t * 2.2) * 0.08;
  }
}

function buildZeus(){
  const g = new THREE.Group();
  const bodyRoot = new THREE.Group();
  g.add(bodyRoot);

  const tunic = 0xf8fafc, shade = 0xdbeafe, gold = 0xeab308, capeCol = 0x1d4ed8, skin = 0xeac39e;

  // Túnica con pliegues y cinturón dorado
  bodyRoot.add(part(cyl(7.6, 11.6, 23, 12), tunic, 0, 11.5, 0));
  bodyRoot.add(part(cyl(8.6, 8.8, 3.0, 12), gold, 0, 15.5, 0));
  bodyRoot.add(part(box(16.5, 7.2, 9.2), tunic, 0, 23.5, 0));
  bodyRoot.add(part(box(5.6, 3.2, 10.2), shade, 0, 14.2, 0));

  // Hombreras doradas
  bodyRoot.add(
    part(sph(4.3, 9), gold, -9.4, 26.2, 0),
    part(sph(4.3, 9), gold, 9.4, 26.2, 0)
  );

  // Capa / manto trasero
  const cape = new THREE.Group();
  cape.position.set(0, 26.5, -4.6);
  const capeMesh = part(box(15.5, 22, 1.6), capeCol, 0, -10.5, -1.2);
  capeMesh.rotation.x = 0.14;
  cape.add(capeMesh);
  cape.add(part(box(15.8, 1.6, 2.0), gold, 0, -21.2, -2.5));
  bodyRoot.add(cape);

  // Brazos articulados
  const armL = new THREE.Group();
  armL.position.set(-10.2, 24.5, 0);
  armL.add(part(cyl(2.6, 2.3, 12, 8), skin, 0, -6, 0));
  armL.add(part(sph(3.0, 8), gold, 0, -12.5, 0));
  bodyRoot.add(armL);

  const armR = new THREE.Group();
  armR.position.set(10.2, 24.5, 0);
  armR.add(part(cyl(2.6, 2.3, 13, 8), skin, 0, -6.5, 0));
  const boltOrb = glow(sph(4.2, 10), 0xfef08a, 0, -14.5, 1.2);
  boltOrb.visible = false;
  armR.add(boltOrb);
  bodyRoot.add(armR);

  // Cabeza, cabello y barba escultórica
  bodyRoot.add(part(sph(5.8, 10), skin, 0, 32.5, 0));
  const hair = part(sph(6.3, 10), 0xffffff, 0, 34.4, -1.0);
  hair.scale.set(1.05, 0.85, 1.02);
  bodyRoot.add(hair);
  const beard = part(cone(5.2, 10.5, 7), 0xf8fafc, 0, 26.8, 3.4);
  beard.rotation.x = Math.PI - 0.18;
  bodyRoot.add(beard);
  bodyRoot.add(
    glow(box(2.3, 1.4, 1.1), 0xfef08a, -2.2, 33.4, 5.4),
    glow(box(2.3, 1.4, 1.1), 0xfef08a, 2.2, 33.4, 5.4)
  );

  // Halo dorado
  const halo = new THREE.Mesh(
    new THREE.TorusGeometry(13.5, 1.0, 8, 24),
    new THREE.MeshBasicMaterial({color: 0xfde047, transparent: true, opacity: 0.85})
  );
  halo.position.set(0, 31.5, -1.5);
  bodyRoot.add(halo);

  if(typeof THREE.PointLight === 'function'){
    const light = new THREE.PointLight(0xfff3b0, 1.0, 120);
    light.position.set(0, 38, 0);
    bodyRoot.add(light);
  }

  g.userData = {h: 52, bodyRoot, cape, armL, armR, boltOrb, halo};
  return g;
}
