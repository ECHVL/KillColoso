// =====================================================================
//  DESASTRE: TSUNAMI (tsunami.js) — v7
//  • Duración EXACTA de 8.0 s (antes 5.0) → +3s más lento y pausado.
//  • Inundación PERSISTENTE con shader único (sin costuras ni rayas):
//    un solo plano 360×360 cubre toda la arena y se revela por X a
//    medida que la ola avanza. Fade-out 3s después de terminar la ola.
//  • Empuje moderado (55 u/s) al Coloso; 65 HP al primer contacto.
//  • Diseño detallado: malla continua con perfil real, cresta triple,
//    labio rompiente, penachos, cilindro rodante, rocas y burbujas.
//  • Partículas de agua con física: spray balístico, goteo del labio,
//    burbujas de emergencia y gotas al empujar al Coloso.
//  • No requiere cambios en game.js ni en interprete.js.
// =====================================================================
window.ENTIDADES = window.ENTIDADES || {};

const TSUNAMI_DUR             = 8.0;      // ← antes 5.0; +3s pedidos
const TSUNAMI_EMERGE_T        = 1.2;      // formación progresiva
const TSUNAMI_FADE_T          = 1.2;      // hundimiento final
const TSUNAMI_EMPUJE          = 55;       // empuje moderado (antes 145)
const TSUNAMI_DMG             = 65;
const TSUNAMI_ANCHO_Z         = 360;
const TSUNAMI_ALTO            = 110;
const TSUNAMI_MARGEN          = 35;
const TSUNAMI_BAJADA          = 120;
const TSUNAMI_TRAIL_FADE      = 3.0;      // agua persistente dura 3s extra
const TSUNAMI_TRAIL_HALF      = 180;      // cubre TODA la arena (era 170/strips)
const TSUNAMI_TRAIL_OPACITY   = 0.55;

window.ENTIDADES.tsunami = {
  nombre: 'Tsunami',
  alias: [
    'tsunami', 'mareMoto', 'maremoto', 'ola gigante',
    'ola', 'marea', 'diluvio'
  ],
  descripcion: 'ola gigante que cruza toda la arena, empuja moderadamente a El Coloso (65 dmg) e inunda el terreno',
  tipo: 'desastre',
  invulnerable: true,
  ignoradoPorColoso: true,
  fijo: true,
  sinEtiqueta: true,
  spawnPadding: 1,
  hp: 1,
  dmg: 0,
  build: buildTsunami,

  init(e){
    const dir = Math.random() < 0.5 ? 1 : -1;
    e.dir = dir;
    e.spawnX = dir > 0 ? -(A - TSUNAMI_MARGEN) : (A - TSUNAMI_MARGEN);
    e.endX   = dir > 0 ?  (A - TSUNAMI_MARGEN) : -(A - TSUNAMI_MARGEN);

    e.x = e.spawnX;
    e.z = 0;
    e.rot = dir > 0 ? 0 : Math.PI;

    e.tVida = 0;
    e.golpeado = false;
    e.cdAgua = 0;
    e.salpicCd = 0;
    e.dripCd = 0;
    e.emergeBubbleCd = 0;
    e.invulnerable = true;
    e.ignoradoPorColoso = true;

    e.mesh.position.set(e.x, 0, e.z);
    e.mesh.rotation.y = e.rot;

    const ud = e.mesh.userData;
    if (ud && ud.grp) {
      ud.grp.scale.y = 0.08;
      ud.grp.position.y = 0;
    }

    // Trail único: shader que se revela progresivamente por X.
    e.trailMesh = crearTrailTsunami(dir);
    scene.add(e.trailMesh);

    ring(e.spawnX, 0, 140, 0x81d4fa);
    boom(e.spawnX, 4, 0, 40, 0x81d4fa, 0.5);
    shake = Math.max(shake, 0.22);
    log(dir > 0
      ? '🌊 ¡Un Tsunami emerge del  suelo hacia la derecha'
      : '🌊 ¡Un Tsunami emerge del suelo hacia la izquierda'
    );
  },

  update(e, dt){
    const ud = e.mesh && e.mesh.userData;
    if (!ud) return;

    e.tVida += dt;
    e.cdAgua = Math.max(0, e.cdAgua - dt);
    e.invulnerable = true;
    e.ignoradoPorColoso = true;

    const T = e.tVida;
    const waveEnd  = TSUNAMI_DUR;
    const trailEnd = TSUNAMI_DUR + TSUNAMI_TRAIL_FADE;

    // =================================================================
    //  FASE DE OLA: 0 → TSUNAMI_DUR
    // =================================================================
    if (T < waveEnd) {
      const fadeStart = TSUNAMI_DUR - TSUNAMI_FADE_T;
      const durAvance = fadeStart - TSUNAMI_EMERGE_T;
      let fase = 'emerge';
      let scaleY = 1;
      let yOffset = 0;
      let bob = 0;
      let cabeceo = 0;

      if (T < TSUNAMI_EMERGE_T) {
        fase = 'emerge';
        const p = clamp(T / TSUNAMI_EMERGE_T, 0, 1);
        const ease = 0.5 - 0.5 * Math.cos(p * Math.PI);
        scaleY = 0.08 + 0.92 * ease;
        yOffset = 0;
      } else if (T < fadeStart) {
        fase = 'avance';
        const p = clamp((T - TSUNAMI_EMERGE_T) / durAvance, 0, 1);
        e.x = e.spawnX + (e.endX - e.spawnX) * p;
        e.mesh.position.x = e.x;
        scaleY = 1;
        yOffset = 0;
        bob = Math.sin(T * 3.1) * 2.4;
        cabeceo = Math.sin(T * 2.2) * 0.02 * e.dir;
      } else {
        fase = 'fade';
        const p = clamp((T - fadeStart) / TSUNAMI_FADE_T, 0, 1);
        const ease = 0.5 - 0.5 * Math.cos(p * Math.PI);
        scaleY = 1 - 0.7 * ease;
        yOffset = -TSUNAMI_BAJADA * ease;
      }

      if (ud.grp) {
        ud.grp.position.y = yOffset + bob;
        ud.grp.rotation.z = cabeceo;
        ud.grp.scale.y = Math.max(0.02, scaleY);
      }

      if (ud.waveMesh && ud.waveMesh.geometry) {
        updateWaveRipple(ud.waveMesh.geometry, T);
      }

      if (ud.foamCrest) {
        ud.foamCrest.children.forEach(blob => {
          blob.position.y = blob.userData.baseY
            + Math.sin(T * 4.2 + blob.userData.phase) * blob.userData.amp;
          const s = 0.9 + Math.sin(T * 5.0 + blob.userData.phase * 1.3) * 0.12;
          blob.scale.set(1.3 * s, 0.9 * s, 1.1 * s);
        });
      }

      if (ud.foamRoller) {
        ud.foamRoller.position.y = ud.foamRoller.userData.baseY
          + Math.sin(T * 3.6) * 3.5;
        ud.foamRoller.rotation.z += dt * 0.6 * e.dir;
        const s = 1 + Math.sin(T * 5.5) * 0.05;
        ud.foamRoller.scale.set(s, s, 1 + Math.sin(T * 4.5 + 1.2) * 0.06);
      }

      if (ud.foamFace) {
        ud.foamFace.children.forEach(s => {
          s.position.y = s.userData.baseY
            + Math.sin(T * 3.8 + s.userData.phase) * 1.4;
          s.position.x = s.userData.baseX
            + Math.sin(T * 2.4 + s.userData.phase * 0.7) * 1.5 * e.dir;
        });
      }

      if (ud.foamBase) {
        ud.foamBase.children.forEach(disc => {
          const s = 1 + Math.sin(T * 3 + disc.userData.phase) * 0.14;
          disc.scale.setScalar(s);
        });
      }

      if (ud.rocas) {
        ud.rocas.children.forEach(r => {
          r.position.y = r.userData.baseY
            + Math.sin(T * 2.6 + r.userData.phase) * r.userData.amp;
          r.rotation.x += dt * 0.7;
          r.rotation.y += dt * 0.5;
        });
      }
      if (ud.burbujas) {
        ud.burbujas.children.forEach(b => {
          b.position.y = b.userData.baseY
            + Math.sin(T * 3.5 + b.userData.phase) * b.userData.amp;
        });
      }

      // ---- Partículas de agua ----
      e.salpicCd -= dt;
      if (e.salpicCd <= 0 && fase === 'avance') {
        e.salpicCd = 0.045;
        spawnTsunamiSpray(e.x + e.dir * 16, e.z, e.dir);
      }
      e.dripCd -= dt;
      if (e.dripCd <= 0 && fase === 'avance') {
        e.dripCd = 0.05;
        spawnTsunamiEdgeDrip(e.x + e.dir * 30, e.z, e.dir);
      }
      if (fase === 'emerge' && T < TSUNAMI_EMERGE_T * 0.9) {
        e.emergeBubbleCd -= dt;
        if (e.emergeBubbleCd <= 0) {
          e.emergeBubbleCd = 0.06;
          spawnTsunamiEmergeBubble(e.x, e.z);
        }
      }

      // ---- Contacto con El Coloso ----
      if (!npc.dead && fase === 'avance') {
        const dentroX = Math.abs(npc.x - e.x) <= 58;
        const dentroZ = Math.abs(npc.z - e.z) <= (TSUNAMI_ANCHO_Z * 0.5);

        if (dentroX && dentroZ) {
          const nextX = npc.x + e.dir * TSUNAMI_EMPUJE * dt;
          const clamped = window.ARENA
            ? window.ARENA.clamp(nextX, npc.z, 22)
            : { x: clamp(nextX, -A + 24, A - 24), z: npc.z };
          npc.x = clamped.x;

          if (!e.golpeado) {
            e.golpeado = true;
            hurtNpc(TSUNAMI_DMG);
            shake = Math.max(shake, 0.55);
            boom(npc.x, 42, npc.z, 78, 0x4fc3f7, 0.55);
            boom(npc.x, 26, npc.z, 48, 0xb3e5fc, 0.45);
            ring(npc.x, npc.z, 64, 0x81d4fa);
            ring(npc.x, npc.z, 40, 0xe1f5fe);
            log('🌊 ¡El Tsunami golpea y empuja a El Coloso!'
          )} else if (e.cdAgua <= 0) {
            e.cdAgua = 0.24;
            ring(npc.x, npc.z, 44, 0x81d4fa);
            tsunamiGotasColoso(npc.x, npc.z, e.dir);
          }
        }
      }
    } else {
      if (e.mesh && e.mesh.visible) e.mesh.visible = false;
    }

    // =================================================================
    //  TRAIL PERSISTENTE (shader único, sin costuras)
    // =================================================================
    if (e.trailMesh) {
      const fadeStart = TSUNAMI_DUR - TSUNAMI_FADE_T;
      const durAvance = fadeStart - TSUNAMI_EMERGE_T;

      let revealP = 0;
      if (T >= TSUNAMI_EMERGE_T) {
        if (T >= fadeStart) revealP = 1;
        else revealP = clamp((T - TSUNAMI_EMERGE_T) / durAvance, 0, 1);
      }

      let trailFade = 1;
      if (T > TSUNAMI_DUR) {
        trailFade = Math.max(0, 1 - (T - TSUNAMI_DUR) / TSUNAMI_TRAIL_FADE);
      }

      const m = e.trailMesh.material;
      m.uniforms.uReveal.value = revealP;
      m.uniforms.uFade.value = trailFade;
      m.uniforms.uDirection.value = e.dir;
      e.trailMesh.visible = trailFade > 0.005;
    }

    // =================================================================
    //  FIN TOTAL
    // =================================================================
    if (T >= trailEnd) {
      dropEnt(e);
      return;
    }
  },

  onDestroy(e){
    if (e.trailMesh) {
      if (e.trailMesh.parent) e.trailMesh.parent.remove(e.trailMesh);
      if (e.trailMesh.geometry) e.trailMesh.geometry.dispose();
      if (e.trailMesh.material) e.trailMesh.material.dispose();
      e.trailMesh = null;
    }
  }
};

// =====================================================================
//  TRAIL PERSISTENTE — plano único con shader de revelado por X
//  Cubre TODA la arena sin costuras ni rayas.
// =====================================================================
function crearTrailTsunami(dir){
  const W = TSUNAMI_TRAIL_HALF * 2;   // 360 (ancho total en X)
  const H = TSUNAMI_ANCHO_Z;          // 360 (ancho total en Z)

  const geo = new THREE.PlaneGeometry(W, H);
  geo.rotateX(-Math.PI / 2);

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uReveal:    { value: 0 },
      uFade:      { value: 1 },
      uDirection: { value: dir },
      uColor:     { value: new THREE.Color(0x0e4a7a) },
      uFoamColor: { value: new THREE.Color(0xe8f5ff) }
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      uniform float uReveal;
      uniform float uFade;
      uniform float uDirection;
      uniform vec3 uColor;
      uniform vec3 uFoamColor;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }

      void main() {
        // uvEdge = coordenada "a lo largo del movimiento de la ola"
        // dir=+1: izquierda→derecha (revela desde uv.x=0 hacia 1)
        // dir=-1: derecha→izquierda (revela desde uv.x=1 hacia 0)
        float uvEdge = uDirection > 0.0 ? vUv.x : (1.0 - vUv.x);

        // Revelado suave: 1 donde uvEdge < uReveal, transición en ±0.015
        float reveal = 1.0 - smoothstep(uReveal - 0.015, uReveal + 0.015, uvEdge);

        // Banda de espuma justo en el borde del frente de agua
        float edgeDist = abs(uvEdge - uReveal);
        float edgeFoam = (1.0 - smoothstep(0.0, 0.05, edgeDist)) * 0.7;

        // Parches estáticos de espuma (celdas grandes, ~15% de probabilidad)
        vec2 cell = floor(vUv * vec2(15.0, 8.0));
        float h = hash(cell);
        float patchFoam = step(0.85, h) * 0.4;

        // Sombreado sutil de profundidad: ligeramente más oscuro en el centro
        float depthShade = 1.0 - 0.18 * (1.0 - abs(vUv.y - 0.5) * 2.0);

        float foamAmount = clamp(edgeFoam + patchFoam, 0.0, 1.0);
        vec3 col = mix(uColor, uFoamColor, foamAmount);
        col *= depthShade;

        // Alpha final
        float alpha = 0.5 * reveal * uFade
                    + foamAmount * 0.35 * reveal * uFade;
        alpha = clamp(alpha, 0.0, 0.85);

        if (alpha < 0.005) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 0.4;
  mesh.frustumCulled = false;
  return mesh;
}

// =====================================================================
//  PERFIL DE LA OLA (sin cambios respecto a v6)
// =====================================================================
const TSUNAMI_CTL = [
  {v: 0.00, x: -32, y: 0.00},
  {v: 0.10, x: -28, y: 0.30},
  {v: 0.22, x: -22, y: 0.60},
  {v: 0.35, x: -14, y: 0.85},
  {v: 0.50, x:  -2, y: 0.99},
  {v: 0.62, x: +10, y: 0.98},
  {v: 0.75, x: +20, y: 0.86},
  {v: 0.88, x: +26, y: 0.60},
  {v: 0.96, x: +30, y: 0.28},
  {v: 1.00, x: +32, y: 0.00}
];

function waveProfile(v){
  v = clamp(v, 0, 1);
  const CTL = TSUNAMI_CTL;
  for (let i = 0; i < CTL.length - 1; i++) {
    const a = CTL[i], b = CTL[i + 1];
    if (v >= a.v && v <= b.v) {
      const t = (v - a.v) / (b.v - a.v);
      const e = t * t * (3 - 2 * t);
      return {
        x: a.x + (b.x - a.x) * e,
        y: a.y + (b.y - a.y) * e
      };
    }
  }
  return { x: CTL[CTL.length - 1].x, y: 0 };
}

function heightAtZ(z, W){
  const zn = clamp(z / (W * 0.5), -1, 1);
  const centro = 1 - Math.pow(Math.abs(zn), 1.6);
  return 0.45 + centro * 0.55;
}

function waveColorForV(v){
  const stops = [
    [0.00, 0x08, 0x30, 0x58],
    [0.15, 0x0b, 0x3d, 0x6b],
    [0.30, 0x12, 0x54, 0x8e],
    [0.42, 0x1e, 0x7e, 0xc0],
    [0.50, 0x63, 0xc8, 0xf0],
    [0.56, 0xe1, 0xf5, 0xfe],
    [0.64, 0xe1, 0xf5, 0xfe],
    [0.72, 0x81, 0xd4, 0xfa],
    [0.82, 0x38, 0xa4, 0xd6],
    [0.92, 0x15, 0x65, 0xa0],
    [1.00, 0x08, 0x30, 0x58]
  ];
  for (let i = 0; i < stops.length - 1; i++) {
    if (v >= stops[i][0] && v <= stops[i + 1][0]) {
      const t = (v - stops[i][0]) / (stops[i + 1][0] - stops[i][0]);
      return [
        (stops[i][1] + (stops[i + 1][1] - stops[i][1]) * t) / 255,
        (stops[i][2] + (stops[i + 1][2] - stops[i][2]) * t) / 255,
        (stops[i][3] + (stops[i + 1][3] - stops[i][3]) * t) / 255
      ];
    }
  }
  return [1, 1, 1];
}

// =====================================================================
//  MALLA DE AGUA
// =====================================================================
function buildWaveMesh(W, H, NZ, NV){
  const positions = [], colors = [], indices = [];
  for (let iz = 0; iz < NZ; iz++) {
    const u = iz / (NZ - 1);
    const z = -W / 2 + u * W;
    const hs = heightAtZ(z, W);
    const Hlocal = H * hs;
    for (let iv = 0; iv < NV; iv++) {
      const v = iv / (NV - 1);
      const p = waveProfile(v);
      const x = p.x * (0.88 + 0.12 * hs);
      const y = Math.max(0, p.y * Hlocal);
      positions.push(x, y, z);
      const c = waveColorForV(v);
      colors.push(c[0], c[1], c[2]);
    }
  }
  for (let iz = 0; iz < NZ - 1; iz++) {
    for (let iv = 0; iv < NV - 1; iv++) {
      const a = iz * NV + iv;
      const b = (iz + 1) * NV + iv;
      const c = iz * NV + iv + 1;
      const d = (iz + 1) * NV + iv + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  const centerIdxStart = positions.length / 3;
  for (const iz of [0, NZ - 1]) {
    const z = -W / 2 + (iz / (NZ - 1)) * W;
    const hs = heightAtZ(z, W);
    const Hlocal = H * hs;
    let sx = 0, sy = 0;
    for (let iv = 0; iv < NV; iv++) {
      const p = waveProfile(iv / (NV - 1));
      sx += p.x * (0.88 + 0.12 * hs);
      sy += p.y * Hlocal;
    }
    sx /= NV; sy /= NV;
    positions.push(sx, sy, z);
    colors.push(0.04, 0.19, 0.35);
  }
  for (let ci = 0; ci < 2; ci++) {
    const iz = ci === 0 ? 0 : NZ - 1;
    const centerIdx = centerIdxStart + ci;
    const baseIdx = iz * NV;
    for (let iv = 0; iv < NV - 1; iv++) {
      const i0 = baseIdx + iv, i1 = baseIdx + iv + 1;
      if (ci === 0) indices.push(centerIdx, i1, i0);
      else indices.push(centerIdx, i0, i1);
    }
    if (ci === 0) indices.push(centerIdx, baseIdx, baseIdx + NV - 1);
    else indices.push(centerIdx, baseIdx + NV - 1, baseIdx);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.userData.basePositions = new Float32Array(positions);
  geo.userData.NZ = NZ;
  geo.userData.NV = NV;
  geo.userData.W = W;
  geo.userData.H = H;
  return geo;
}

function buildLipMesh(W, H, NZ){
  const positions = [], indices = [];
  const NV_LIP = 4, v0 = 0.48, v1 = 0.72;
  for (let iz = 0; iz < NZ; iz++) {
    const u = iz / (NZ - 1);
    const z = -W / 2 + u * W;
    const hs = heightAtZ(z, W);
    const Hlocal = H * hs;
    for (let iv = 0; iv < NV_LIP; iv++) {
      const v = v0 + (v1 - v0) * (iv / (NV_LIP - 1));
      const p = waveProfile(v);
      positions.push(
        p.x * (0.88 + 0.12 * hs) + 3.0,
        Math.max(0, p.y * Hlocal + 2.5),
        z
      );
    }
  }
  for (let iz = 0; iz < NZ - 1; iz++) {
    for (let iv = 0; iv < NV_LIP - 1; iv++) {
      const a = iz * NV_LIP + iv;
      const b = (iz + 1) * NV_LIP + iv;
      const c = iz * NV_LIP + iv + 1;
      const d = (iz + 1) * NV_LIP + iv + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function updateWaveRipple(geo, t){
  if (!geo || !geo.userData || !geo.userData.basePositions) return;
  const pos = geo.attributes.position;
  const base = geo.userData.basePositions;
  const H = geo.userData.H;
  const count = pos.count;
  for (let i = 0; i < count; i++) {
    const bx = base[i * 3], by = base[i * 3 + 1], bz = base[i * 3 + 2];
    const hf = by / H;
    const rippleY = Math.sin(t * 3.8 + bz * 0.075 + bx * 0.05) * 2.2 * hf;
    const rippleX = Math.sin(t * 3.0 + bz * 0.055) * 1.4 * hf;
    pos.setXYZ(i, bx + rippleX, Math.max(0, by + rippleY), bz);
  }
  pos.needsUpdate = true;
}

// =====================================================================
//  PARTÍCULAS DE AGUA CON FÍSICA
// =====================================================================
function spawnTsunamiSpray(x, z, dir){
  const numDrops = 1 + (Math.random() < 0.4 ? 1 : 0);
  for (let i = 0; i < numDrops; i++) {
    const size = rnd(1.4, 3.4);
    const mat = new THREE.MeshBasicMaterial({
      color: Math.random() < 0.5 ? 0xe1f5fe : 0x81d4fa,
      transparent: true,
      opacity: 0.95,
      depthWrite: false
    });
    const m = new THREE.Mesh(sph(size, 5), mat);
    m.position.set(
      x + rnd(-10, 10),
      TSUNAMI_ALTO * 0.7 + rnd(0, 22),
      z + rnd(-TSUNAMI_ANCHO_Z * 0.42, TSUNAMI_ANCHO_Z * 0.42)
    );
    let vx = dir * rnd(6, 18);
    let vy = rnd(14, 30);
    let vz = rnd(-12, 12);
    const drag = 0.6, gravity = 60;
    const life = rnd(0.55, 1.05);
    let lastT = 0;
    addFx(m, life, (mesh, p) => {
      const t = p * life;
      const dt = Math.max(0, Math.min(0.05, t - lastT));
      lastT = t;
      vx -= vx * drag * dt;
      vz -= vz * drag * dt;
      vy -= gravity * dt;
      mesh.position.x = clamp(mesh.position.x + vx * dt, -A + 4, A - 4);
      mesh.position.y += vy * dt;
      mesh.position.z = clamp(mesh.position.z + vz * dt, -A + 4, A - 4);
      mesh.rotation.x += dt * 6;
      mesh.rotation.z += dt * 4;
      mesh.scale.setScalar(Math.max(0.1, 1 - p * 0.7));
      mesh.material.opacity = 0.95 * (1 - p);
    });
  }
}

function spawnTsunamiEdgeDrip(x, z, dir){
  const size = rnd(1.0, 2.2);
  const mat = new THREE.MeshBasicMaterial({
    color: 0x81d4fa, transparent: true, opacity: 0.9, depthWrite: false
  });
  const m = new THREE.Mesh(sph(size, 5), mat);
  m.position.set(
    x + rnd(-3, 3),
    TSUNAMI_ALTO * 0.35 + rnd(0, 20),
    z + rnd(-TSUNAMI_ANCHO_Z * 0.45, TSUNAMI_ANCHO_Z * 0.45)
  );
  let vx = dir * rnd(4, 10);
  let vy = rnd(-4, 6);
  let vz = rnd(-4, 4);
  const life = rnd(0.6, 1.0);
  let lastT = 0;
  addFx(m, life, (mesh, p) => {
    const t = p * life;
    const dt = Math.max(0, Math.min(0.05, t - lastT));
    lastT = t;
    vy -= 55 * dt;
    mesh.position.x = clamp(mesh.position.x + vx * dt, -A + 4, A - 4);
    mesh.position.y = Math.max(0.5, mesh.position.y + vy * dt);
    mesh.position.z = clamp(mesh.position.z + vz * dt, -A + 4, A - 4);
    mesh.scale.setScalar(Math.max(0.1, 1 - p * 0.6));
    mesh.material.opacity = 0.9 * (1 - p);
  });
}

function spawnTsunamiEmergeBubble(x, z){
  const size = rnd(2, 5);
  const mat = new THREE.MeshBasicMaterial({
    color: Math.random() < 0.5 ? 0xe1f5fe : 0x81d4fa,
    transparent: true, opacity: 0.85, depthWrite: false
  });
  const m = new THREE.Mesh(sph(size, 5), mat);
  m.position.set(
    x + rnd(-24, 24),
    0.5,
    z + rnd(-TSUNAMI_ANCHO_Z * 0.46, TSUNAMI_ANCHO_Z * 0.46)
  );
  const riseSpeed = rnd(5, 12);
  const life = rnd(0.4, 0.7);
  addFx(m, life, (mesh, p) => {
    mesh.position.y = 0.5 + p * riseSpeed;
    mesh.scale.setScalar(1 + p * 0.6);
    mesh.material.opacity = 0.85 * (1 - p);
  });
}

function tsunamiGotasColoso(x, z, dir){
  for (let i = 0; i < 4; i++) {
    const m = new THREE.Mesh(
      box(rnd(1.4, 2.6), rnd(1.4, 2.6), rnd(1.4, 2.6)),
      new THREE.MeshBasicMaterial({
        color: Math.random() < 0.5 ? 0xb3e5fc : 0xe1f5fe,
        transparent: true, opacity: 0.95, depthWrite: false
      })
    );
    m.position.set(x + rnd(-10, 10), rnd(8, 26), z + rnd(-10, 10));
    let vx = dir * rnd(8, 22);
    let vy = rnd(14, 26);
    let vz = rnd(-10, 10);
    const life = rnd(0.45, 0.75);
    let lastT = 0;
    addFx(m, life, (mesh, p) => {
      const t = p * life;
      const dt = Math.max(0, Math.min(0.05, t - lastT));
      lastT = t;
      vy -= 60 * dt;
      mesh.position.x = clamp(mesh.position.x + vx * dt, -A + 4, A - 4);
      mesh.position.y = Math.max(0.5, mesh.position.y + vy * dt);
      mesh.position.z = clamp(mesh.position.z + vz * dt, -A + 4, A - 4);
      mesh.rotation.x += dt * 10;
      mesh.rotation.y += dt * 7;
      mesh.scale.setScalar(Math.max(0.05, 1 - p));
      mesh.material.opacity = 0.95 * (1 - p);
    });
  }
}

// =====================================================================
//  MODELO DEL TSUNAMI — v6 (diseño detallado, sin cambios en v7)
// =====================================================================
function buildTsunami(){
  const out = new THREE.Group();
  const grp = new THREE.Group();
  out.add(grp);

  const W = TSUNAMI_ANCHO_Z;
  const H = TSUNAMI_ALTO;

  const geoMain = buildWaveMesh(W, H, 36, 16);
  const matMain = new THREE.MeshStandardMaterial({
    vertexColors: true, flatShading: true,
    roughness: 0.28, metalness: 0.08, side: THREE.DoubleSide
  });
  const waveMesh = new THREE.Mesh(geoMain, matMain);
  waveMesh.castShadow = true;
  waveMesh.frustumCulled = false;
  grp.add(waveMesh);

  const geoLip = buildLipMesh(W, H, 36);
  const matLip = new THREE.MeshStandardMaterial({
    color: 0xe1f5fe, emissive: 0x81d4fa, emissiveIntensity: 0.4,
    flatShading: true, roughness: 0.2, metalness: 0.15, side: THREE.DoubleSide
  });
  const lipMesh = new THREE.Mesh(geoLip, matLip);
  lipMesh.frustumCulled = false;
  grp.add(lipMesh);

  const foamCrest = new THREE.Group();
  grp.add(foamCrest);
  const NZ_FOAM = 34;
  for (let i = 0; i < NZ_FOAM; i++) {
    const z = -W / 2 + (i / (NZ_FOAM - 1)) * W;
    const hs = heightAtZ(z, W);
    const Hlocal = H * hs;
    const nBlobs = 1 + (Math.random() < 0.5 ? 1 : 0) + (Math.random() < 0.25 ? 1 : 0);
    for (let k = 0; k < nBlobs; k++) {
      const size = rnd(3.5, 8) * (0.6 + hs * 0.5);
      const blob = new THREE.Mesh(
        sph(size, 6),
        new THREE.MeshStandardMaterial({
          color: k === 0 ? 0xffffff : (k === 1 ? 0xe1f5fe : 0xb3e5fc),
          emissive: 0x4fc3f7, emissiveIntensity: 0.35,
          flatShading: true, roughness: 0.3
        })
      );
      blob.position.set(rnd(-2, 12), Hlocal * 0.95 + rnd(0, 8), z + rnd(-4, 4));
      blob.scale.set(1.3, 0.9, 1.1);
      blob.userData.baseY = blob.position.y;
      blob.userData.phase = rnd(0, Math.PI * 2);
      blob.userData.amp = rnd(1, 2.8);
      foamCrest.add(blob);
    }
  }

  const foamRoller = new THREE.Group();
  const rollerMat = new THREE.MeshStandardMaterial({
    color: 0xffffff, emissive: 0x81d4fa, emissiveIntensity: 0.35,
    flatShading: true, roughness: 0.25, metalness: 0.1,
    transparent: true, opacity: 0.88
  });
  const roller = new THREE.Mesh(new THREE.CylinderGeometry(12, 14, W * 0.94, 16), rollerMat);
  roller.rotation.x = Math.PI / 2;
  foamRoller.add(roller);

  const roller2Mat = new THREE.MeshStandardMaterial({
    color: 0xe1f5fe, emissive: 0xb3e5fc, emissiveIntensity: 0.5,
    flatShading: true, roughness: 0.2, metalness: 0.15,
    transparent: true, opacity: 0.95
  });
  const roller2 = new THREE.Mesh(new THREE.CylinderGeometry(7, 9, W * 0.95, 14), roller2Mat);
  roller2.rotation.x = Math.PI / 2;
  foamRoller.add(roller2);
  foamRoller.position.set(14, 96, 0);
  foamRoller.userData.baseY = 96;
  grp.add(foamRoller);

  const foamFace = new THREE.Group();
  grp.add(foamFace);
  const numStreaks = 22;
  for (let i = 0; i < numStreaks; i++) {
    const z = -W * 0.44 + (i / (numStreaks - 1)) * W * 0.88 + rnd(-4, 4);
    const hs = heightAtZ(z, W);
    const Hlocal = H * hs;
    const v = rnd(0.55, 0.88);
    const p = waveProfile(v);
    const x = p.x * (0.88 + 0.12 * hs);
    const y = p.y * Hlocal;

    const len = rnd(8, 18);
    const sMat = new THREE.MeshStandardMaterial({
      color: 0xffffff, emissive: 0x81d4fa, emissiveIntensity: 0.3,
      flatShading: true, roughness: 0.25, transparent: true, opacity: 0.82
    });
    const streak = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.0, len), sMat);
    streak.position.set(x + 0.4, y, z);
    streak.userData.baseX = streak.position.x;
    streak.userData.baseY = streak.position.y;
    streak.userData.phase = rnd(0, Math.PI * 2);
    foamFace.add(streak);
  }

  const foamBase = new THREE.Group();
  grp.add(foamBase);
  for (let i = 0; i < 30; i++) {
    const z = -W * 0.48 + rnd(0, W * 0.96);
    const x = rnd(-30, 38);
    const r = rnd(5, 13);
    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(r, 12),
      new THREE.MeshBasicMaterial({
        color: 0xe1f5fe, transparent: true, opacity: 0.5,
        depthWrite: false, side: THREE.DoubleSide
      })
    );
    disc.rotation.x = -Math.PI / 2;
    disc.position.set(x, 0.9, z);
    disc.userData.phase = rnd(0, Math.PI * 2);
    foamBase.add(disc);
  }

  const rocas = new THREE.Group();
  grp.add(rocas);
  for (let i = 0; i < 16; i++) {
    const z = -W * 0.42 + rnd(0, W * 0.84);
    const hs = heightAtZ(z, W);
    const Hlocal = H * hs;
    const x = rnd(-24, 22);
    const y = rnd(6, Hlocal * 0.55);
    const roca = new THREE.Mesh(
      new THREE.DodecahedronGeometry(rnd(3, 6.5), 0),
      new THREE.MeshStandardMaterial({
        color: i % 2 === 0 ? 0x4e342e : 0x5d4037,
        flatShading: true, roughness: 1
      })
    );
    roca.position.set(x, y, z);
    roca.rotation.set(rnd(0, 3), rnd(0, 3), rnd(0, 3));
    roca.userData.baseY = y;
    roca.userData.phase = rnd(0, Math.PI * 2);
    roca.userData.amp = rnd(1, 2.5);
    rocas.add(roca);
  }

  const burbujas = new THREE.Group();
  grp.add(burbujas);
  for (let i = 0; i < 40; i++) {
    const z = -W * 0.46 + rnd(0, W * 0.92);
    const hs = heightAtZ(z, W);
    const Hlocal = H * hs;
    const x = rnd(-22, 26);
    const y = rnd(4, Hlocal * 0.85);
    const b = new THREE.Mesh(
      sph(rnd(1, 2.4), 5),
      new THREE.MeshBasicMaterial({
        color: Math.random() < 0.5 ? 0xe1f5fe : 0x81d4fa,
        transparent: true, opacity: 0.8
      })
    );
    b.position.set(x, y, z);
    b.userData.baseY = y;
    b.userData.phase = rnd(0, Math.PI * 2);
    b.userData.amp = rnd(0.5, 1.5);
    burbujas.add(b);
  }

  out.userData = {
    h: H + 14,
    grp, waveMesh, lipMesh, foamCrest, foamRoller,
    foamFace, foamBase, rocas, burbujas
  };
  return out;
}