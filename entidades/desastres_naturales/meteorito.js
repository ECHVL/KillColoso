// =====================================================================
//  DESASTRE: METEORITO / LLUVIA DE METEORITOS (meteorito.js) — v4
//
//  BALANCE (sin cambios):
//  • Modo "gigante": 1 meteorito sobre El Coloso, 120 dmg, cráter 5 s.
//  • Modo "lluvia": 15-20 meteoritos en ~10 s; 5 impactan al Coloso
//    (24 dmg c/u = 120 dmg total) y el resto son visuales; cada meteorito
//    deja un cráter de 3 s.
//
//  MEJORAS v4:
//  • Meteorito realista low-poly: núcleo incandescente doble, corteza de
//    fragmentos rocosos irregulares (geometría desplazada por ruido),
//    fragmentos sueltos, grietas de lava emisivas y halo térmico de borde.
//    Sin conos ni partículas sin sentido.
//  • Marcador en el suelo: sombra que crece, anillos, retícula giratoria y
//    círculo central; se escala si el impacto está cerca de una pared.
//  • Trayectoria física: horizontal lineal + caída cuadrática. Los
//    meteoritos dirigidos al Coloso lo siguen suavemente hasta poco antes
//    del impacto.
//  • Impacto: anillos expansivos, explosión esférica aditiva (fireball),
//    onda de choque, escombros con gravedad/rebote, chispas, brasas,
//    humo y cráter realista (borde elevado, foso, lava, grietas ramificadas
//    y humo que se apaga). Todo se escala cerca de los bordes para no
//    salirse de la arena.
//  • Cráter con enfriamiento real (lava → roca oscura), hundimiento final
//    suave y sin valores aleatorios por fotograma.
//  • Limpieza de geometrías/materiales al impactar y al destruir.
//
//  Constantes ajustables al inicio de cada bloque.
// =====================================================================
window.ENTIDADES = window.ENTIDADES || {};

const METEOR_BIG_DMG = 120;
const METEOR_BIG_FALL_T = 1.65;
const METEOR_BIG_CRATER_T = 5.0;
const METEOR_SMALL_DMG = 24;
const METEOR_SMALL_HITS = 5;
const METEOR_RAIN_TOTAL_MIN = 15;
const METEOR_RAIN_TOTAL_MAX = 20;
const METEOR_RAIN_DURATION = 9.0;   // los últimos impactos caen ~10 s desde el inicio
const METEOR_SMALL_CRATER_T = 3.0;

const METEOR_BIG_RADIUS = 56;
const METEOR_SMALL_R_MIN = 9;
const METEOR_SMALL_R_MAX = 14;

window.ENTIDADES.meteorito = {
  nombre: 'Meteorito',
  alias: [
    'lluvia de meteoritos', 'lluvia de meteoros', 'lluvia meteoritos', 'lluvia de estrellas',
    'meteorito', 'meteoro', 'apocalipsis', 'asteroide', 'cometa'
  ],
  descripcion: 'meteorito gigante sobre El Coloso (120 dmg) o lluvia de 15-20 meteoritos (5 golpean x 24 = 120)',
  tipo: 'desastre',
  invulnerable: true,
  ignoradoPorColoso: true,
  fijo: true,
  sinEtiqueta: true,
  hp: 1,
  dmg: 0,

  resolverSubtipo(texto){
    const q = normTexto(texto);
    if(/\blluvia\b/.test(q) || /\bmeteoritos\b/.test(q) || /\bmeteoros\b/.test(q)){
      return 'lluvia';
    }
    return 'gigante';
  },

  build(opts){
    const modo = (opts && opts.subtipo === 'lluvia') ? 'lluvia' : 'gigante';
    const root = new THREE.Group();
    root.userData = {
      h: 120,
      modo,
      subtipoNombre: modo === 'lluvia' ? 'Lluvia de Meteoritos' : 'Meteorito'
    };
    return root;
  },

  init(e){
    const ud = e.mesh.userData || {};
    e.modo = ud.modo || 'gigante';
    e.rocas = [];
    e.tVida = 0;

    // La raíz del mesh se queda en (0,0,0): así los marcadores, meteoritos
    // y cráteres trabajan en coordenadas reales de la arena.
    e.x = 0;
    e.z = 0;
    e.mesh.position.set(0, 0, 0);

    if(e.modo === 'gigante'){
      const tx = clamp(npc.x, -A + 18, A - 18);
      const tz = clamp(npc.z, -A + 18, A - 18);

      const rock = crearMeteoritoMesh(METEOR_BIG_RADIUS, 0xff5722, true);
      const sx = tx - rnd(105, 140);
      const sy = rnd(390, 430);
      const sz = tz - rnd(75, 105);
      rock.position.set(sx, sy, sz);
      rock.visible = false;
      e.mesh.add(rock);

      const marcaRadio = 62;
      const marca = crearMarcaImpacto(marcaRadio, 0xff3d00, true);
      marca.position.set(tx, 0.92, tz);
      marca.visible = false;
      e.mesh.add(marca);

      const rud = rock.userData;
      e.rocas.push({
        mesh: rock,
        marca,
        radio: METEOR_BIG_RADIUS,
        marcaRadio,
        craterRadio: 58,
        sx, sy, sz,
        tx, tz,
        delay: 0,
        dur: METEOR_BIG_FALL_T,
        danio: METEOR_BIG_DMG,
        esReal: true,
        esGigante: true,
        esHoming: true,
        impactado: false,
        started: false,
        brillo: 0xff5722,
        spinX: rnd(-0.28, 0.28),
        spinY: rnd(-0.35, 0.35),
        spinZ: rnd(-0.28, 0.28),
        glowMats: rud.glowMats,
        halo: rud.halo,
        haloBaseOpacity: rud.haloBaseOpacity,
        phase: rnd(0, Math.PI * 2),
        emberCd: rnd(0.02, 0.12)
      });

      log('☄️ ¡Un Meteorito gigante cae directo hacia El Coloso!');
    } else {
      const total = Math.floor(rnd(METEOR_RAIN_TOTAL_MIN, METEOR_RAIN_TOTAL_MAX + 1));

      // Repartimos los 5 impactos reales a lo largo de la lluvia y el resto
      // de forma aleatoria; luego barajamos el orden de creación.
      const items = [];
      for(let i = 0; i < METEOR_SMALL_HITS; i++){
        const d = 0.5 + (i / Math.max(1, METEOR_SMALL_HITS - 1)) * (METEOR_RAIN_DURATION - 1.8) + rnd(-0.15, 0.15);
        items.push({ esReal: true, delay: clamp(d, 0.05, METEOR_RAIN_DURATION - 0.3) });
      }
      for(let i = METEOR_SMALL_HITS; i < total; i++){
        items.push({ esReal: false, delay: rnd(0.05, METEOR_RAIN_DURATION - 0.2) });
      }
      for(let i = items.length - 1; i > 0; i--){
        const j = Math.floor(Math.random() * (i + 1));
        [items[i], items[j]] = [items[j], items[i]];
      }

      for(let i = 0; i < items.length; i++){
        const item = items[i];
        const esReal = item.esReal;

        const tx = esReal
          ? clamp(npc.x + rnd(-14, 14), -A + 26, A - 26)
          : rnd(-A + 26, A - 26);
        const tz = esReal
          ? clamp(npc.z + rnd(-14, 14), -A + 26, A - 26)
          : rnd(-A + 26, A - 26);

        const radio = esReal ? rnd(11, 15) : rnd(METEOR_SMALL_R_MIN, METEOR_SMALL_R_MAX);
        const colBrillo = esReal ? 0xff3d00 : 0xff9100;

        const rock = crearMeteoritoMesh(radio, colBrillo, false);

        // Aproximación diagonal aleatoria desde el cielo
        const ang = rnd(0, Math.PI * 2);
        const horiz = rnd(75, 145);
        const sx = tx + Math.cos(ang) * horiz;
        const sy = rnd(300, 400);
        const sz = tz + Math.sin(ang) * horiz;
        rock.position.set(sx, sy, sz);
        rock.visible = false;
        e.mesh.add(rock);

        const marcaRadio = esReal ? 19 : 15;
        const marca = crearMarcaImpacto(marcaRadio, esReal ? 0xff2a2a : 0xffa726, false);
        marca.position.set(tx, 0.92, tz);
        marca.visible = false;
        e.mesh.add(marca);

        const rud = rock.userData;
        e.rocas.push({
          mesh: rock,
          marca,
          radio,
          marcaRadio,
          craterRadio: esReal ? 22 : 16,
          sx, sy, sz,
          tx, tz,
          delay: item.delay,
          dur: rnd(0.85, 1.15),
          danio: esReal ? METEOR_SMALL_DMG : 0,
          esReal,
          esGigante: false,
          esHoming: esReal,
          impactado: false,
          started: false,
          brillo: colBrillo,
          spinX: rnd(-1.5, 1.5),
          spinY: rnd(-1.8, 1.8),
          spinZ: rnd(-1.5, 1.5),
          glowMats: rud.glowMats,
          halo: rud.halo,
          haloBaseOpacity: rud.haloBaseOpacity,
          phase: rnd(0, Math.PI * 2),
          emberCd: rnd(0.03, 0.12)
        });
      }

      log('☄️ ¡Lluvia de meteoritos sobre la arena!'
)}
  },

  update(e, dt){
    e.tVida += dt;
    let pendientes = 0;

    for(const r of e.rocas){
      if(r.impactado) continue;
      pendientes++;

      const localT = e.tVida - r.delay;
      if(localT < 0){
        if(r.mesh) r.mesh.visible = false;
        if(r.marca) r.marca.visible = false;
        continue;
      }

      if(!r.started){
        r.started = true;
        if(r.mesh) r.mesh.visible = true;
        if(r.marca) r.marca.visible = true;
      }

      const p = clamp(localT / r.dur, 0, 1);

      // Seguimiento suave al Coloso para gigante y meteoritos reales
      if(r.esHoming && !npc.dead && p < (r.esGigante ? 0.93 : 0.94)){
        const desiredX = clamp(npc.x, -A + 18, A - 18);
        const desiredZ = clamp(npc.z, -A + 18, A - 18);
        const rate = r.esGigante ? 5.0 : 9.0;
        const k = Math.min(1, dt * rate);
        r.tx += (desiredX - r.tx) * k;
        r.tz += (desiredZ - r.tz) * k;
      }

      // Marcador en el suelo
      if(r.marca){
        r.marca.position.set(r.tx, 0.92, r.tz);
        const mFit = meteorArenaFit(r.tx, r.tz, r.marcaRadio * 1.18);
        animarMarca(r.marca, e.tVida, p, dt, mFit);
      }

      // Trayectoria física: horizontal lineal, caída cuadrática
      const horiz = p;
      const vert = p * p;
      const cx = r.sx + (r.tx - r.sx) * horiz;
      const cz = r.sz + (r.tz - r.sz) * horiz;
      const cy = r.sy * (1 - vert);

      if(r.mesh){
        r.mesh.position.set(cx, cy, cz);
        r.mesh.rotation.x += dt * r.spinX;
        r.mesh.rotation.y += dt * r.spinY;
        r.mesh.rotation.z += dt * r.spinZ;
      }

      // Pulso de núcleo, grietas y halo
      if(r.glowMats){
        const pulse = 0.8 + 0.28 * Math.sin(e.tVida * 18 + r.phase);
        for(const gm of r.glowMats){
          gm.mat.emissiveIntensity = gm.base * pulse;
        }
        if(r.halo){
          r.halo.scale.setScalar(1 + 0.04 * Math.sin(e.tVida * 12 + r.phase));
          r.halo.material.opacity = r.haloBaseOpacity * (0.65 + 0.35 * Math.sin(e.tVida * 15 + r.phase));
        }
      }

      // Brasas desprendiéndose por detrás (sin conos)
      if(p > 0.08 && p < 0.92){
        r.emberCd -= dt;
        if(r.emberCd <= 0){
          r.emberCd = r.esGigante ? 0.085 : rnd(0.12, 0.20);
          const dx = r.tx - r.sx, dz = r.tz - r.sz, dy = -r.sy;
          const len = Math.hypot(dx, dy, dz) || 1;
          const ux = dx / len, uy = dy / len, uz = dz / len;
          const off = r.radio * 0.55;
          const ex = cx - ux * off + rnd(-r.radio * 0.18, r.radio * 0.18);
          const ey = cy - uy * off + rnd(-r.radio * 0.18, r.radio * 0.18);
          const ez = cz - uz * off + rnd(-r.radio * 0.18, r.radio * 0.18);
          meteorFxEmberTrail(
            ex, ey, ez,
            -ux * rnd(10, 22) + rnd(-6, 6),
            -uy * rnd(10, 22) + rnd(-6, 6),
            -uz * rnd(10, 22) + rnd(-6, 6),
            r.brillo,
            0.55
          );
        }
      }

      // Impacto
      if(p >= 1){
        r.impactado = true;
        const ix = clamp(r.tx, -A + 18, A - 18);
        const iz = clamp(r.tz, -A + 18, A - 18);

        if(r.mesh && r.mesh.parent) r.mesh.parent.remove(r.mesh);
        meteorDisposeTree(r.mesh);
        r.mesh = null;

        if(r.marca && r.marca.parent) r.marca.parent.remove(r.marca);
        meteorDisposeTree(r.marca);
        r.marca = null;

        r.glowMats = null;
        r.halo = null;

        meteorImpacto(ix, iz, {
          craterRadio: r.craterRadio,
          brillo: r.brillo,
          esGigante: r.esGigante,
          esReal: r.esReal,
          vidaCrater: r.esGigante ? METEOR_BIG_CRATER_T : METEOR_SMALL_CRATER_T,
          escombros: r.esGigante ? 16 : (r.esReal ? 6 : 4)
        });

        if(r.danio > 0 && !npc.dead){
          hurtNpc(r.danio);
          if(r.esGigante){
            log('☄️ ¡El Meteorito gigante impacta a El Coloso!');
          }
        }
      }
    }

    if(pendientes === 0){
      dropEnt(e);
    }
  },

  onDestroy(e){
    if(e.mesh) meteorDisposeTree(e.mesh);
    if(e.rocas){
      for(const r of e.rocas){
        r.mesh = null;
        r.marca = null;
      }
      e.rocas.length = 0;
    }
  }
};

// =====================================================================
//  UTILIDADES
// =====================================================================
function meteorDisposeTree(obj){
  if(!obj) return;
  const geos = new Set();
  const mats = new Set();
  obj.traverse(o => {
    if(o.geometry) geos.add(o.geometry);
    if(o.material){
      if(Array.isArray(o.material)){
        for(const m of o.material) mats.add(m);
      } else {
        mats.add(o.material);
      }
    }
  });
  geos.forEach(g => g.dispose());
  mats.forEach(m => {
    if(m.map) m.map.dispose();
    m.dispose();
  });
}

// Devuelve un factor [0.25..1] para encoger visualmente algo cuyo radio
// exterior es radioVisual y cuyo centro está en (x,z), de modo que quede
// dentro de la arena (A = mitad del lado).
function meteorArenaFit(x, z, radioVisual){
  const margin = 6;
  const availX = A - Math.abs(x) - margin;
  const availZ = A - Math.abs(z) - margin;
  const avail = Math.max(1, Math.min(availX, availZ));
  return clamp(avail / Math.max(1e-3, radioVisual), 0.25, 1);
}

// =====================================================================
//  ROCA IRREGULAR (geometría desplazada de forma determinista)
// =====================================================================
function crearRocaIrregular(radio, color, seed){
  const detail = radio > 5 ? 1 : 0;
  const geo = new THREE.IcosahedronGeometry(radio, detail);
  const pos = geo.attributes.position;
  const tmp = new THREE.Vector3();
  for(let i = 0; i < pos.count; i++){
    tmp.fromBufferAttribute(pos, i);
    const len = tmp.length() || 1;
    const nx = tmp.x / len, ny = tmp.y / len, nz = tmp.z / len;
    const n = Math.sin(nx * 3.1 + seed) * 0.5
            + Math.sin(ny * 4.3 + seed * 1.7) * 0.35
            + Math.sin(nz * 5.7 + seed * 2.3) * 0.4
            + Math.sin((nx + ny + nz) * 7.0 + seed * 0.7) * 0.2;
    const sc = 1 + n * 0.16;
    pos.setXYZ(i, tmp.x * sc, tmp.y * sc, tmp.z * sc);
  }
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
    color, flatShading: true, roughness: 0.95, metalness: 0.04
  }));
  m.castShadow = false;
  m.receiveShadow = false;
  return m;
}

// =====================================================================
//  METEORITO (roca + núcleo + grietas + halo, sin conos)
// =====================================================================
function crearMeteoritoMesh(radio, colBrillo, esGigante){
  const grp = new THREE.Group();
  const crustCols = [0x2f2219, 0x3d2c20, 0x4a3526, 0x271b14];
  const hotCols = [colBrillo, 0xffb74d, 0xffe082];

  const coreOuter = glow(sph(radio * 0.62, 10), 0xff6a00, 0, 0, 0);
  const coreInner = glow(sph(radio * 0.42, 10), 0xffe082, 0, 0, 0);
  coreOuter.material.emissiveIntensity = 1.3;
  coreInner.material.emissiveIntensity = 1.8;
  grp.add(coreOuter, coreInner);

  const glowMats = [
    { mat: coreOuter.material, base: 1.3 },
    { mat: coreInner.material, base: 1.8 }
  ];

  // Corteza: fragmentos rocosos alrededor del núcleo
  const numChunks = esGigante ? 14 : 9;
  const golden = Math.PI * (1 + Math.sqrt(5));
  for(let i = 0; i < numChunks; i++){
    const t = (i + 0.5) / numChunks;
    const phi = Math.acos(1 - 2 * t);
    const theta = golden * i + rnd(-0.3, 0.3);
    const nx = Math.sin(phi) * Math.cos(theta);
    const ny = Math.cos(phi);
    const nz = Math.sin(phi) * Math.sin(theta);

    const dist = radio * rnd(0.42, 0.56);
    const chunkR = radio * rnd(0.30, 0.46);
    const col = crustCols[i % crustCols.length];
    const chunk = crearRocaIrregular(chunkR, col, i * 13.7 + radio);
    chunk.position.set(nx * dist, ny * dist, nz * dist);
    chunk.rotation.set(rnd(0, Math.PI * 2), rnd(0, Math.PI * 2), rnd(0, Math.PI * 2));
    grp.add(chunk);

    if(i % 2 === 0 && (esGigante || i < 6)){
      const nCracks = esGigante ? 2 : 1;
      for(let c = 0; c < nCracks; c++){
        const crackCol = hotCols[(i + c) % hotCols.length];
        const w = radio * 0.035;
        const h = radio * 0.05;
        const len = chunkR * rnd(1.0, 1.6);
        const crack = glow(box(w, h, len), crackCol, 0, 0, 0);
        crack.material.emissiveIntensity = 1.5;
        glowMats.push({ mat: crack.material, base: 1.5 });

        const a = rnd(0, Math.PI * 2), b = rnd(-0.5, 0.9);
        crack.position.set(
          Math.cos(a) * Math.cos(b) * chunkR * 0.84,
          Math.sin(b) * chunkR * 0.84,
          Math.sin(a) * Math.cos(b) * chunkR * 0.84
        );
        crack.rotation.set(rnd(0, Math.PI), rnd(0, Math.PI), rnd(0, Math.PI));
        chunk.add(crack);
      }
    }
  }

  // Fragmentos sueltos para romper la silueta
  const numFrags = esGigante ? 8 : 4;
  for(let i = 0; i < numFrags; i++){
    const a = rnd(0, Math.PI * 2), el = rnd(-0.6, 0.9);
    const r = radio * rnd(0.78, 0.98);
    const size = radio * rnd(0.10, 0.20);
    const frag = crearRocaIrregular(size, crustCols[(i + 1) % crustCols.length], i * 7.1 + 31);
    frag.position.set(Math.cos(a) * Math.cos(el) * r, Math.sin(el) * r, Math.sin(a) * Math.cos(el) * r);
    frag.rotation.set(rnd(0, Math.PI * 2), rnd(0, Math.PI * 2), rnd(0, Math.PI * 2));
    grp.add(frag);
  }

  // Halo térmico de borde (caras traseras)
  const haloMat = new THREE.MeshBasicMaterial({
    color: colBrillo,
    transparent: true,
    opacity: esGigante ? 0.16 : 0.10,
    blending: THREE.AdditiveBlending,
    side: THREE.BackSide,
    depthWrite: false
  });
  const halo = new THREE.Mesh(new THREE.SphereGeometry(radio * 1.16, 12, 8), haloMat);
  grp.add(halo);

  grp.userData = {
    glowMats,
    halo,
    haloBaseOpacity: haloMat.opacity,
    radius: radio
  };
  return grp;
}

// =====================================================================
//  MARCADOR DE IMPACTO (sombra + anillos + retícula giratoria)
// =====================================================================
function crearMarcaImpacto(radio, color, esGigante){
  const grp = new THREE.Group();

  const shadowMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, depthWrite: false });
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.95, 24), shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  grp.add(shadow);

  const ringOuter = new THREE.Mesh(
    new THREE.RingGeometry(0.84, 1.0, 36),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false })
  );
  ringOuter.rotation.x = -Math.PI / 2;
  ringOuter.position.y = 0.05;
  grp.add(ringOuter);

  const ringInner = new THREE.Mesh(
    new THREE.RingGeometry(0.55, 0.62, 28),
    new THREE.MeshBasicMaterial({ color: 0xffe082, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false })
  );
  ringInner.rotation.x = -Math.PI / 2;
  ringInner.position.y = 0.06;
  grp.add(ringInner);

  const reticle = new THREE.Group();
  reticle.position.y = 0.07;

  const rMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false });
  for(let i = 0; i < 4; i++){
    const a = i * Math.PI / 2;
    const tick = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.02, 0.20), rMat);
    const r = 1.12;
    tick.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
    tick.rotation.y = Math.PI / 2 - a;
    reticle.add(tick);
  }
  for(let i = 0; i < 4; i++){
    const a = i * Math.PI / 2 + Math.PI / 4;
    const tick = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.02, 0.12), rMat);
    const r = 1.04;
    tick.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
    tick.rotation.y = Math.PI / 2 - a;
    reticle.add(tick);
  }
  for(let i = 0; i < 4; i++){
    const arc = new THREE.Mesh(
      new THREE.RingGeometry(1.06, 1.11, 10, 1, i * Math.PI / 2 + 0.18, Math.PI / 2 - 0.36),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false })
    );
    arc.rotation.x = -Math.PI / 2;
    reticle.add(arc);
  }
  grp.add(reticle);

  const dot = new THREE.Mesh(
    new THREE.CircleGeometry(0.07, 12),
   new THREE.MeshBasicMaterial({ color: 0xfff2b0, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false })
  );
  dot.rotation.x = -Math.PI / 2;
  dot.position.y = 0.08;
  grp.add(dot);

  let warnRing = null;
  if(esGigante){
    warnRing = new THREE.Mesh(
      new THREE.RingGeometry(1.28, 1.34, 36),
      new THREE.MeshBasicMaterial({ color: 0xff2a2a, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false })
    );
    warnRing.rotation.x = -Math.PI / 2;
    warnRing.position.y = 0.04;
    grp.add(warnRing);
  }

  grp.scale.setScalar(radio);
  grp.userData = {
    radio,
    shadow,
    ringOuter,
    ringInner,
    reticle,
    warnRing,
    color,
    phase: rnd(0, Math.PI * 2)
  };
  return grp;
}

function animarMarca(marca, t, p, dt, fit){
  const ud = marca.userData;
  marca.scale.setScalar(ud.radio * fit);

  ud.reticle.rotation.y += dt * 1.6;

  ud.ringOuter.scale.setScalar(1 + Math.sin(t * 7 + ud.phase) * 0.04);
  ud.ringInner.scale.setScalar(1 + Math.sin(t * 9 + ud.phase) * 0.05);

  ud.shadow.scale.setScalar(0.22 + 0.78 * p);
  ud.shadow.material.opacity = 0.5 * Math.pow(p, 1.3);

  if(ud.warnRing){
    ud.warnRing.material.opacity = 0.4 + 0.3 * Math.abs(Math.sin(t * 4 + ud.phase));
  }
}

// =====================================================================
//  EFECTOS DE IMPACTO
// =====================================================================
function meteorFxRing(x, z, radius, color, life){
  const fit = meteorArenaFit(x, z, radius);
  const r = Math.max(4, radius * fit);

  const m = new THREE.Mesh(
    new THREE.RingGeometry(0.84, 1, 36),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false })
  );
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, 0.92, z);

  addFx(m, life, (mesh, p) => {
    const q = clamp(p, 0, 1);
    const e = 1 - Math.pow(1 - q, 2);
    mesh.scale.setScalar(1 + r * (0.05 + 0.95 * e));
    mesh.material.opacity = 0.95 * Math.pow(1 - q, 1.6);
  });
}

function meteorFxBoom(x, y, z, radius, color, life){
  const fit = meteorArenaFit(x, z, radius);
  const r = Math.max(4, radius * fit);

  const m = new THREE.Mesh(
    new THREE.SphereGeometry(1, 12, 10),
    new THREE.MeshBasicMaterial({ color, transparent: true, wireframe: true, depthWrite: false })
  );
  m.position.set(x, y, z);

  addFx(m, life, (mesh, p) => {
    const q = clamp(p, 0, 1);
    mesh.scale.setScalar(1 + r * (1 - Math.pow(1 - q, 2)));
    mesh.material.opacity = 0.75 * (1 - q);
  });
}

function meteorFxFireball(x, y, z, radius, color, life){
  const fit = meteorArenaFit(x, z, radius);
  const grp = new THREE.Group();
  grp.position.set(x, y, z);

  const mk = (s, col, op) => {
    const mat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false });
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), mat);
    mesh.scale.setScalar(s);
    grp.add(mesh);
    return mesh;
  };
  const f1 = mk(radius * 0.55 * fit, 0xfff2b0, 0.95);
  const f2 = mk(radius * 0.80 * fit, 0xffb74d, 0.75);
  const f3 = mk(radius * 1.00 * fit, color, 0.55);
  grp.scale.setScalar(0.25);

  addFx(grp, life, (g, p) => {
    const q = clamp(p, 0, 1);
    const e = 1 - Math.pow(1 - q, 2.2);
    g.scale.setScalar(0.25 + 0.75 * e);
    f1.material.opacity = 0.95 * (1 - q);
    f2.material.opacity = 0.75 * (1 - q);
    f3.material.opacity = 0.55 * (1 - q);
  });
}

function meteorFxSmoke(x, z, count, radius, life){
  const fit = meteorArenaFit(x, z, radius * 0.8);
  const grp = new THREE.Group();
  const puffs = [];

  for(let i = 0; i < count; i++){
    const size = radius * rnd(0.22, 0.42) * fit;
    const mat = new THREE.MeshBasicMaterial({ color: 0x2e1e12, transparent: true, opacity: 0, depthWrite: false });
    const m = new THREE.Mesh(new THREE.SphereGeometry(size, 6, 5), mat);
    const ang = (i / count) * Math.PI * 2 + rnd(-0.4, 0.4);
    const rad0 = radius * rnd(0.05, 0.4) * fit;
    const x0 = clamp(x + Math.cos(ang) * rad0, -A + 8, A - 8);
    const z0 = clamp(z + Math.sin(ang) * rad0, -A + 8, A - 8);
    m.position.set(x0, 2 + rnd(0, 2), z0);
    m.userData = { x0, z0, rise: radius * rnd(0.4, 0.75) * fit, delay: rnd(0, 0.2) };
    grp.add(m);
    puffs.push(m);
  }

  addFx(grp, life, (g, p) => {
    for(const m of puffs){
      const ud = m.userData;
      const local = clamp((p - ud.delay) / Math.max(0.01, 1 - ud.delay), 0, 1);
      m.position.x = ud.x0;
      m.position.z = ud.z0;
      m.position.y = 2 + local * ud.rise;
      m.scale.setScalar(0.5 + local * 1.4);
      m.material.opacity = 0.55 * clamp(local * 5, 0, 1) * Math.pow(1 - local, 1.4);
    }
  });
}

function meteorFxDebris(x, z, count, spread, sizeMin, sizeMax, life, esGigante, brillo){
  const grp = new THREE.Group();
  const pieces = [];
  const fit = meteorArenaFit(x, z, spread);
  const sp = spread * fit;

  for(let i = 0; i < count; i++){
    const size = rnd(sizeMin, sizeMax);
    const isEmber = Math.random() < 0.22;
    const col = isEmber ? brillo : (i % 2 === 0 ? 0x2a1d14 : 0x3a2418);
    const matD = isEmber
      ? new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.95 })
      : new THREE.MeshStandardMaterial({ color: col, flatShading: true, roughness: 1 });

    const mesh = new THREE.Mesh(new THREE.DodecahedronGeometry(size, 0), matD);
    const ang = rnd(0, Math.PI * 2);
    const spd = rnd(sp * 0.4, sp * 1.1);
    const px = clamp(x + Math.cos(ang) * rnd(0, 10), -A + 6, A - 6);
    const pz = clamp(z + Math.sin(ang) * rnd(0, 10), -A + 6, A - 6);
    mesh.position.set(px, rnd(2, 8), pz);
    mesh.rotation.set(rnd(0, 3), rnd(0, 3), rnd(0, 3));
    mesh.userData = {
      vx: Math.cos(ang) * spd,
      vy: rnd(18, 46) * (esGigante ? 1.25 : 0.85),
      vz: Math.sin(ang) * spd,
      size,
      rx: rnd(-6, 6), ry: rnd(-6, 6), rz: rnd(-6, 6),
      settled: false,
      isEmber
    };
    grp.add(mesh);
    pieces.push(mesh);
  }

  let lastT = 0;
  addFx(grp, life, (g, p) => {
    const t = p * life;
    const dt = Math.max(0, Math.min(0.05, t - lastT));
    lastT = t;
    const fade = clamp((life - t) / 0.35, 0, 1);

    for(const m of pieces){
      const ud = m.userData;
      if(!ud.settled){
        ud.vy -= 85 * dt;
        m.position.x += ud.vx * dt;
        m.position.y += ud.vy * dt;
        m.position.z += ud.vz * dt;
        m.rotation.x += ud.rx * dt;
        m.rotation.y += ud.ry * dt;
        m.rotation.z += ud.rz * dt;

        const ground = ud.size * 0.5;
        if(m.position.y <= ground){
          m.position.y = ground;
          if(Math.abs(ud.vy) > 8){
            ud.vy = -ud.vy * 0.35;
            ud.vx *= 0.6;
            ud.vz *= 0.6;
          } else {
            ud.vy = 0; ud.vx = 0; ud.vz = 0;
            ud.settled = true;
          }
        }
        if(m.position.x < -A + 4){ m.position.x = -A + 4; ud.vx = Math.abs(ud.vx) * 0.3; }
        if(m.position.x > A - 4){ m.position.x = A - 4; ud.vx = -Math.abs(ud.vx) * 0.3; }
        if(m.position.z < -A + 4){ m.position.z = -A + 4; ud.vz = Math.abs(ud.vz) * 0.3; }
        if(m.position.z > A - 4){ m.position.z = A - 4; ud.vz = -Math.abs(ud.vz) * 0.3; }
      }
      m.scale.setScalar(Math.max(0.02, fade));
      if(ud.isEmber) m.material.opacity = 0.95 * fade;
    }
  });
}

function meteorFxSparks(x, count, z, speed, color, life){
  const grp = new THREE.Group();
  const fit = meteorArenaFit(x, z, speed * 0.7);
  const sp = speed * fit;
  const parts = [];

  for(let i = 0; i < count; i++){
    const size = rnd(1.2, 2.6);
    const mat = new THREE.MeshBasicMaterial({ color: Math.random() < 0.5 ? 0xffb74d : color, transparent: true, opacity: 0.95 });
    const m = new THREE.Mesh(box(size, size, size), mat);
    const ang = rnd(0, Math.PI * 2);
    const el = rnd(0.3, 1.2);
    const spd = rnd(sp * 0.4, sp);
    m.position.set(clamp(x + rnd(-4, 4), -A + 4, A - 4), rnd(2, 6), clamp(z + rnd(-4, 4), -A + 4, A - 4));
    m.rotation.set(rnd(0, 3), rnd(0, 3), rnd(0, 3));
    m.userData = {
      vx: Math.cos(ang) * Math.cos(el) * spd,
      vy: Math.sin(el) * spd,
      vz: Math.sin(ang) * Math.cos(el) * spd
    };
    grp.add(m);
    parts.push(m);
  }

  let lastT = 0;
  addFx(grp, life, (g, p) => {
    const t = p * life;
    const dt = Math.max(0, Math.min(0.05, t - lastT));
    lastT = t;
    for(const m of parts){
      const ud = m.userData;
      ud.vy -= 70 * dt;
      m.position.x = clamp(m.position.x + ud.vx * dt, -A + 2, A - 2);
      m.position.y = Math.max(0.5, m.position.y + ud.vy * dt);
      m.position.z = clamp(m.position.z + ud.vz * dt, -A + 2, A - 2);
      m.rotation.x += dt * 10;
      m.rotation.y += dt * 8;
      m.scale.setScalar(Math.max(0.05, 1 - p));
      m.material.opacity = 0.95 * (1 - p);
    }
  });
}

function meteorFxEmbersBurst(x, count, z, radius, color, life){
  const grp = new THREE.Group();
  const fit = meteorArenaFit(x, z, radius);
  const rad = radius * fit;
  const parts = [];

  for(let i = 0; i < count; i++){
    const size = rnd(1.0, 2.2);
    const mat = new THREE.MeshBasicMaterial({
      color: i % 2 ? 0xffb74d : color,
      transparent: true, opacity: 0.9,
      blending: THREE.AdditiveBlending, depthWrite: false
    });
    const m = new THREE.Mesh(sph(size, 5), mat);
    const ang = rnd(0, Math.PI * 2);
    const r0 = rnd(0, rad * 0.4);
    const px = clamp(x + Math.cos(ang) * r0, -A + 4, A - 4);
    const pz = clamp(z + Math.sin(ang) * r0, -A + 4, A - 4);
    m.position.set(px, rnd(2, 8), pz);
    m.userData = {
      ang, rise: rnd(rad * 0.4, rad * 0.9), drift: rnd(-10, 10),
      phase: rnd(0, Math.PI * 2), baseX: px, baseZ: pz
    };
    grp.add(m);
    parts.push(m);
  }

  addFx(grp, life, (g, p) => {
    for(const m of parts){
      const ud = m.userData;
      m.position.x = clamp(ud.baseX + Math.cos(ud.ang) * ud.drift * p, -A + 4, A - 4);
      m.position.y = 2 + p * ud.rise;
      m.position.z = clamp(ud.baseZ + Math.sin(ud.ang) * ud.drift * p, -A + 4, A - 4);
      const flick = 0.6 + 0.4 * Math.sin(p * 40 + ud.phase);
      m.material.opacity = 0.9 * (1 - p) * flick;
      m.scale.setScalar(Math.max(0.05, 1 - p * 0.8));
    }
  });
}

function meteorFxEmberTrail(x, y, z, vx, vy, vz, color, life){
  const size = rnd(1.2, 2.8);
  const mat = new THREE.MeshBasicMaterial({ color: Math.random() < 0.5 ? 0xffb74d : color, transparent: true, opacity: 0.9 });
  const m = new THREE.Mesh(sph(size, 5), mat);
  m.position.set(x, y, z);

  let lastT = 0;
  addFx(m, life, (mesh, p) => {
    const t = p * life;
    const dt = Math.max(0, Math.min(0.05, t - lastT));
    lastT = t;
    mesh.position.x = clamp(mesh.position.x + vx * dt, -A + 2, A - 2);
    mesh.position.y += vy * dt;
    mesh.position.z = clamp(mesh.position.z + vz * dt, -A + 2, A - 2);
    mesh.scale.setScalar(Math.max(0.05, 1 - p));
    mesh.material.opacity = 0.9 * (1 - p);
  });
}

// =====================================================================
//  CRÁTER FIJO (foso, borde rocoso, lava, grietas ramificadas, humo)
// =====================================================================
function crearCraterFijo(x, z, opts){
  const radio = opts.radio || 20;
  const grietas = opts.grietas || 6;
  const vida = opts.vida || 3.0;
  const brillo = opts.brillo || 0xff5722;
  const numEscombros = opts.escombros || 5;
  const esGigante = !!opts.esGigante;

  const fit = meteorArenaFit(x, z, radio * 1.35);
  const grp = new THREE.Group();
  const baseY = 0.55;
  grp.position.set(x, baseY, z);
  grp.scale.setScalar(fit);

  // 1) Marca de quemado
  const scorch = new THREE.Mesh(
    new THREE.CircleGeometry(radio * 1.28, 32),
    new THREE.MeshBasicMaterial({ color: 0x0b0705, transparent: true, opacity: 0.78, depthWrite: false })
  );
  scorch.rotation.x = -Math.PI / 2;
  scorch.position.y = 0.02;
  grp.add(scorch);

  // 2) Borde elevado
  const rimTorus = new THREE.Mesh(
    new THREE.TorusGeometry(radio * 0.96, radio * 0.10, 8, 30),
    new THREE.MeshStandardMaterial({ color: 0x2a1d14, flatShading: true, roughness: 1 })
  );
  rimTorus.rotation.x = Math.PI / 2;
  rimTorus.position.y = radio * 0.02;
  grp.add(rimTorus);

  // 3) Rocas del borde
  const rimRocks = [];
  const numRim = esGigante ? 18 : (radio > 18 ? 10 : 8);
  const rimMats = [0x2a1d14, 0x3a281c, 0x241710];
  for(let i = 0; i < numRim; i++){
    const ang = (i / numRim) * Math.PI * 2 + rnd(-0.18, 0.18);
    const rr = radio * rnd(0.92, 1.08);
    const size = radio * rnd(0.07, 0.15);
    const m = new THREE.Mesh(
      new THREE.DodecahedronGeometry(size, 0),
      new THREE.MeshStandardMaterial({ color: rimMats[i % rimMats.length], flatShading: true, roughness: 1 })
    );
    m.position.set(Math.cos(ang) * rr, size * 0.35, Math.sin(ang) * rr);
    m.rotation.set(rnd(0, Math.PI * 2), rnd(0, Math.PI * 2), rnd(0, Math.PI * 2));
    m.userData.baseY = m.position.y;
    grp.add(m);
    rimRocks.push(m);
  }

  // 4) Foso
  const pitOuter = new THREE.Mesh(
    new THREE.CircleGeometry(radio * 0.95, 32),
    new THREE.MeshBasicMaterial({ color: 0x120b06, transparent: true, opacity: 0.96, depthWrite: false })
  );
  pitOuter.rotation.x = -Math.PI / 2;
  pitOuter.position.y = 0.05;
  grp.add(pitOuter);

  const pitInner = new THREE.Mesh(
    new THREE.CircleGeometry(radio * 0.66, 28),
    new THREE.MeshBasicMaterial({ color: 0x050302, transparent: true, opacity: 1, depthWrite: false })
  );
  pitInner.rotation.x = -Math.PI / 2;
  pitInner.position.y = 0.07;
  grp.add(pitInner);

  // 5) Charco de lava
  const lavaPool = new THREE.Mesh(
    new THREE.CircleGeometry(radio * 0.34, 20),
    new THREE.MeshBasicMaterial({ color: brillo, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  lavaPool.rotation.x = -Math.PI / 2;
  lavaPool.position.y = 0.09;
  grp.add(lavaPool);

  const lavaCore = new THREE.Mesh(
    new THREE.CircleGeometry(radio * 0.16, 16),
    new THREE.MeshBasicMaterial({ color: 0xfff2b0, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  lavaCore.rotation.x = -Math.PI / 2;
  lavaCore.position.y = 0.11;
  grp.add(lavaCore);

  // 6) Grietas radiales (ramificadas en gigante)
  const cracks = [];
  for(let i = 0; i < grietas; i++){
    const baseAng = (i / grietas) * Math.PI * 2 + rnd(-0.22, 0.22);
    const segs = [];
    let r0 = radio * 0.22;
    let ang = baseAng;
    const totalSegs = esGigante ? 3 : 2;
    for(let s = 0; s < totalSegs; s++){
      const len = radio * rnd(0.28, 0.42) * (1 - s * 0.15);
      const r1 = r0 + len;
      const midR = (r0 + r1) / 2;
      const midX = Math.cos(ang) * midR;
      const midZ = Math.sin(ang) * midR;
      const w = radio * (s === 0 ? 0.10 : 0.075);

      const dark = new THREE.Mesh(
        new THREE.BoxGeometry(w, 0.12, len),
        new THREE.MeshBasicMaterial({ color: 0x120b06, transparent: true, opacity: 0.96, depthWrite: false })
      );
      dark.position.set(midX, 0.06, midZ);
      dark.rotation.y = Math.PI / 2 - ang;
      grp.add(dark);

      const core = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.55, 0.14, len * 0.9),
        new THREE.MeshBasicMaterial({ color: brillo, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      core.position.set(midX, 0.10, midZ);
      core.rotation.y = Math.PI / 2 - ang;
      grp.add(core);

      segs.push({ dark, core, len });
      r0 = r1 - 0.1 * radio;
      ang += rnd(-0.45, 0.45);
    }
    cracks.push({ segs, phase: rnd(0, Math.PI * 2) });

    if(esGigante && i % 2 === 0){
      const brAng = baseAng + rnd(-0.8, 0.8);
      const brLen = radio * rnd(0.25, 0.4);
      const brR0 = radio * rnd(0.55, 0.8);
      const brMidR = brR0 + brLen / 2;
      const brMidX = Math.cos(brAng) * brMidR;
      const brMidZ = Math.sin(brAng) * brMidR;
      const brW = radio * 0.06;

      const brDark = new THREE.Mesh(
        new THREE.BoxGeometry(brW, 0.12, brLen),
        new THREE.MeshBasicMaterial({ color: 0x120b06, transparent: true, opacity: 0.96, depthWrite: false })
      );
      brDark.position.set(brMidX, 0.06, brMidZ);
      brDark.rotation.y = Math.PI / 2 - brAng;
      grp.add(brDark);

      const brCore = new THREE.Mesh(
        new THREE.BoxGeometry(brW * 0.55, 0.14, brLen * 0.9),
        new THREE.MeshBasicMaterial({ color: brillo, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      brCore.position.set(brMidX, 0.10, brMidZ);
      brCore.rotation.y = Math.PI / 2 - brAng;
      grp.add(brCore);

      cracks.push({ segs: [{ dark: brDark, core: brCore, len: brLen }], phase: rnd(0, Math.PI * 2) });
    }
  }

  // 7) Escombros incrustados (algunos brasas)
  const debris = [];
  for(let i = 0; i < numEscombros; i++){
    const ang = rnd(0, Math.PI * 2);
    const rr = radio * rnd(0.35, 1.12);
    const size = radio * rnd(0.04, 0.10);
    const isEmber = Math.random() < 0.25;
    const col = isEmber ? brillo : (i % 2 === 0 ? 0x2a1d14 : 0x3a2418);
    const matD = isEmber
      ? new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 1.0, flatShading: true, roughness: 0.8 })
      : new THREE.MeshStandardMaterial({ color: col, flatShading: true, roughness: 1 });
    const m = new THREE.Mesh(new THREE.DodecahedronGeometry(size, 0), matD);
    const y = 0.10 + rnd(0, radio * 0.03);
    m.position.set(Math.cos(ang) * rr, y, Math.sin(ang) * rr);
    m.rotation.set(rnd(0, Math.PI * 2), rnd(0, Math.PI * 2), rnd(0, Math.PI * 2));
    m.userData = { baseY: y, ember: isEmber };
    grp.add(m);
    debris.push(m);
  }

  // 8) Humo persistente
  const smokePuffs = [];
  const numSmoke = esGigante ? 8 : 4;
  for(let i = 0; i < numSmoke; i++){
    const ang = (i / numSmoke) * Math.PI * 2 + rnd(-0.3, 0.3);
    const rad0 = radio * rnd(0.05, 0.35);
    const size = radio * rnd(0.18, 0.30);
    const m = new THREE.Mesh(
      new THREE.SphereGeometry(size, 6, 5),
      new THREE.MeshBasicMaterial({ color: 0x2e1e12, transparent: true, opacity: 0, depthWrite: false })
    );
    m.position.set(Math.cos(ang) * rad0, 2, Math.sin(ang) * rad0);
    m.userData = { ang, rad0, delay: rnd(0, 0.25), phase: rnd(0, Math.PI * 2) };
    grp.add(m);
    smokePuffs.push(m);
  }

  // 9) Brasas flotantes
  const emberPuffs = [];
  const numEmbers = esGigante ? 14 : 6;
  for(let i = 0; i < numEmbers; i++){
    const ang = rnd(0, Math.PI * 2);
    const rr = radio * rnd(0.15, 0.7);
    const size = radio * rnd(0.025, 0.06);
    const m = new THREE.Mesh(
      new THREE.SphereGeometry(size, 5, 4),
      new THREE.MeshBasicMaterial({ color: i % 2 ? 0xffb74d : 0xff7043, transparent: true, opacity: 0.9, depthWrite: false })
    );
    m.position.set(Math.cos(ang) * rr, 0.3 + rnd(0, radio * 0.1), Math.sin(ang) * rr);
    m.userData = { baseY: m.position.y, phase: rnd(0, Math.PI * 2) };
    grp.add(m);
    emberPuffs.push(m);
  }

  // Animación de vida del cráter
  addFx(grp, vida, (g, p) => {
    const cool = clamp(p / 0.85, 0, 1);
    const sink = clamp((p - 0.85) / 0.15, 0, 1);
    const sinkEase = sink * sink * (3 - 2 * sink);

    scorch.material.opacity = 0.78 * (1 - sinkEase * 0.8);
    rimTorus.scale.setScalar(1 - sinkEase * 0.35);

    pitOuter.material.opacity = 0.96 * (1 - sinkEase);
    pitInner.material.opacity = 1 * (1 - sinkEase);

    const hotFade = (1 - cool * 0.9) * (1 - sinkEase);
    lavaPool.material.opacity = 0.9 * hotFade * (0.85 + 0.15 * Math.sin(p * 30));
    lavaPool.scale.setScalar(1 - cool * 0.35);
    lavaCore.material.opacity = 0.95 * (1 - cool) * (1 - sinkEase);
    lavaCore.scale.setScalar(1 - cool * 0.5);

    for(const cr of cracks){
      for(const seg of cr.segs){
        seg.dark.material.opacity = 0.96 * (1 - sinkEase);
        seg.core.material.opacity = 0.85 * hotFade * (0.8 + 0.2 * Math.sin(p * 22 + cr.phase));
        seg.core.scale.z = 0.35 + 0.65 * (1 - cool);
      }
    }

    for(const r of rimRocks){
      r.position.y = r.userData.baseY - sinkEase * radio * 0.12;
      r.scale.setScalar(1 - sinkEase * 0.65);
    }

    for(const d of debris){
      d.position.y = d.userData.baseY - sinkEase * radio * 0.10;
      d.scale.setScalar(1 - sinkEase * 0.7);
      if(d.userData.ember){
        d.material.emissiveIntensity = (1 - cool) * (0.6 + 0.4 * Math.sin(p * 26 + d.userData.baseY));
      }
    }

    for(const sp of smokePuffs){
      const ud = sp.userData;
      const local = clamp((p - ud.delay) / 0.8, 0, 1);
      const rad = ud.rad0 + local * radio * 0.25;
      sp.position.x = Math.cos(ud.ang) * rad;
      sp.position.y = 2 + local * radio * 0.55;
      sp.position.z = Math.sin(ud.ang) * rad;
      sp.scale.setScalar((0.5 + local * 1.5) * (1 - sinkEase * 0.4));
      sp.material.opacity = 0.5 * clamp(local * 4, 0, 1) * Math.pow(1 - local, 1.4) * (1 - sinkEase);
    }

    for(const em of emberPuffs){
      const ud = em.userData;
      em.position.y = ud.baseY + (p * 0.85) * radio * 0.35;
      const fade = (1 - clamp(p / 0.85, 0, 1)) * (1 - sinkEase);
      em.material.opacity = 0.9 * fade * (0.55 + 0.45 * Math.sin(p * 36 + ud.phase));
      em.scale.setScalar(1 - sinkEase * 0.8);
    }

    g.position.y = baseY - sinkEase * radio * 0.22;
    g.scale.setScalar(fit * (1 - sinkEase * 0.12));
  });
}

// =====================================================================
//  IMPACTO COMPLETO (explosión + cráter)
// =====================================================================
function meteorImpacto(x, z, opts){
  const craterRadio = opts.craterRadio || 20;
  const brillo = opts.brillo || 0xff5722;
  const esGigante = !!opts.esGigante;
  const esReal = !!opts.esReal;
  const vidaCrater = opts.vidaCrater || METEOR_SMALL_CRATER_T;
  const escombros = opts.escombros || 5;

  const ix = clamp(x, -A + 18, A - 18);
  const iz = clamp(z, -A + 18, A - 18);

  const expR = esGigante ? 130 : 52;

  meteorFxRing(ix, iz, expR * 1.0, 0xff5722, 0.55);
  meteorFxRing(ix, iz, expR * 0.72, 0xffb74d, 0.46);
  meteorFxRing(ix, iz, expR * 0.46, 0xfff2b0, 0.38);

  meteorFxBoom(ix, esGigante ? 24 : 14, iz, expR * 1.05, 0xff5722, esGigante ? 0.6 : 0.4);
  meteorFxFireball(ix, esGigante ? 34 : 16, iz, expR * (esGigante ? 0.85 : 0.7), brillo, esGigante ? 0.55 : 0.38);

  meteorFxSmoke(ix, iz, esGigante ? 16 : 8, esGigante ? 46 : 18, esGigante ? 1.5 : 0.95);
  meteorFxDebris(ix, iz, esGigante ? 26 : 10, esGigante ? 70 : 34, esGigante ? 2.2 : 1.1, esGigante ? 6.5 : 3.2, esGigante ? 1.7 : 1.1, esGigante, brillo);
  meteorFxSparks(ix, esGigante ? 24 : 10, iz, esGigante ? 65 : 38, brillo, esGigante ? 1.1 : 0.75);
  meteorFxEmbersBurst(ix, esGigante ? 26 : 12, iz, esGigante ? 55 : 30, brillo, esGigante ? 1.2 : 0.85);

  crearCraterFijo(ix, iz, {
    radio: craterRadio,
    grietas: esGigante ? 10 : 6,
    vida: vidaCrater,
    brillo,
    escombros,
    esGigante
  });

  shake = Math.max(shake, esGigante ? 1.15 : (esReal ? 0.55 : 0.3));
}