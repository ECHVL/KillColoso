// =====================================================================
//  DESASTRE: INCENDIO (incendio.js) — v3.1 — PARTE 1/2
//  • Duración EXACTA 10.0 s → 45 DMG/s (450 de daño total a El Coloso).
//  • Daño global: El Coloso recibe daño aunque no esté cerca de un fuego.
//  • 7 a 13 focos de fuego aleatorios con separación mínima.
//  • Tinte anaranjado INTENSO cubriendo TODA LA ARENA (sin huecos verdes
//    en los bordes). Fade-in/out suave, respiración y parpadeo.
//  • Bases de fogatas elevadas y con renderOrder por encima del overlay.
// =====================================================================
window.ENTIDADES = window.ENTIDADES || {};

const INCENDIO_DUR            = 10.0;
const INCENDIO_DPS            = 45;
const INCENDIO_MIN_FOGATAS    = 7;
const INCENDIO_MAX_FOGATAS    = 13;
const INCENDIO_DIST_MIN       = 54;
const INCENDIO_MARGEN         = 22;

// --- Tinte anaranjado ---
const INCENDIO_TINT_PEAK      = 0.55;
const INCENDIO_TINT_FADE_IN   = 1.2;
const INCENDIO_TINT_FADE_OUT  = 1.8;
const INCENDIO_MARGEN_TINT    = 14;

// --- Humo y brasas globales ---
const INCENDIO_SMOKE_RATE     = 0.38;
const INCENDIO_SMOKE_LIFE_MIN = 3.5;
const INCENDIO_SMOKE_LIFE_MAX = 5.5;
const INCENDIO_EMBER_RATE     = 0.24;

window.ENTIDADES.incendio = {
  nombre: 'Incendio',
  alias: [
    'incendio', 'fuego', 'llamas', 'ola de calor',
    'quemazon', 'quemazón', 'brasas', 'inferno'
  ],
  descripcion: 'incendio: tiñe toda la arena de naranja intenso, desata de 7 a 13 fogatas separadas y quema a El Coloso (45/s, 450 total)',
  tipo: 'fenomeno',
  invulnerable: true,
  ignoradoPorColoso: true,
  fijo: true,
  sinEtiqueta: true,
  spawnPadding: 1,
  hp: 1,
  dmg: 0,
  DANO_POR_SEG: INCENDIO_DPS,
  build: buildIncendio,

  init(e) {
    e.x = 0;
    e.z = 0;
    e.mesh.position.set(0, 0, 0);
    e.invulnerable = true;
    e.ignoradoPorColoso = true;
    e.danoAcum = 0;
    e.chispaCd = 0.08;
    e.humoCd = 0.22;
    e.pulsoCd = 0.65;
    e.smokeCd = 0.12;
    e.emberCd = 0.08;
    e.vientoAng = rnd(0, Math.PI * 2);
    e.vientoFuerza = rnd(0.08, 0.2);
    e.finalBurstDone = false;

    const ud = e.mesh.userData;
    const count = Math.floor(rnd(INCENDIO_MIN_FOGATAS, INCENDIO_MAX_FOGATAS + 1));
    const puntos = incGenerarPuntosSeparados(count, INCENDIO_DIST_MIN);
    incPoblarFogatas(ud, puntos);

    if (ud.overlayMat) ud.overlayMat.opacity = 0;
    ring(0, 0, 120, 0xff7043);
    log('🔥 ¡Un Incendio envuelve la arena con ' + puntos.length + ' focos de fuego (10s, 450 dmg total)!');
  },

  update(e, dt) {
    e.x = 0;
    e.z = 0;
    e.invulnerable = true;
    e.ignoradoPorColoso = true;

    const ud = e.mesh && e.mesh.userData;
    if (!ud) return;

    const T = e.t;
    const left = INCENDIO_DUR - T;

    const tintIn = clamp(T / INCENDIO_TINT_FADE_IN, 0, 1);
    const tintOut = clamp(left / INCENDIO_TINT_FADE_OUT, 0, 1);
    const tintEnv = tintIn * tintOut;

    // Daño global a El Coloso
    if (left > 0 && !npc.dead) {
      const dmgStep = INCENDIO_DPS * dt;
      e.danoAcum += dmgStep;
      hurtNpc(dmgStep, true);
      if (npc.mesh) {
        npc.mesh.rotation.z = Math.sin(T * 34) * 0.014 * tintEnv;
      }
    }

    // Tinte anaranjado (shader)
    if (ud.overlayMat) {
      ud.overlayMat.opacity = INCENDIO_TINT_PEAK * tintEnv;
      if (ud.overlayMat.uniforms && ud.overlayMat.uniforms.uTime) {
        ud.overlayMat.uniforms.uTime.value = T;
      }
    }

    // Viento suave
    e.vientoAng += Math.sin(T * 0.7) * dt * 0.45;
    const windX = Math.cos(e.vientoAng) * e.vientoFuerza * (0.6 + 0.4 * tintEnv);
    const windZ = Math.sin(e.vientoAng) * e.vientoFuerza * (0.6 + 0.4 * tintEnv);

    // Fogatas
    if (ud.fogatas) {
      for (const f of ud.fogatas) {
        const appear = clamp((T - f.delay) / 0.35, 0, 1);
        const sAppear = appear * appear * (3 - 2 * appear);
        const scaleTotal = sAppear * tintOut;
        f.grp.visible = scaleTotal > 0.01;
        if (!f.grp.visible) continue;

        const flicker = 0.84 + 0.24 * Math.sin(T * f.freq + f.phase)
                      + 0.12 * Math.cos(T * (f.freq * 1.73) + f.phase * 2.1);

        f.grp.scale.set(
          f.baseScale * scaleTotal * (0.94 + 0.1 * flicker),
          f.baseScale * scaleTotal * flicker,
          f.baseScale * scaleTotal * (0.94 + 0.1 * flicker)
        );
        f.grp.rotation.z = windX * (0.75 + 0.35 * Math.sin(T * 6 + f.phase));
        f.grp.rotation.x = windZ * (0.75 + 0.35 * Math.cos(T * 5.5 + f.phase));

        for (let i = 0; i < f.tongues.length; i++) {
          const tg = f.tongues[i];
          const p = T * tg.speed + tg.phase;
          const hPulse = 0.78 + 0.38 * Math.abs(Math.sin(p));
          tg.mesh.scale.set(
            0.88 + 0.2 * Math.cos(p * 1.2),
            hPulse,
            0.88 + 0.2 * Math.sin(p * 0.9)
          );
          tg.mesh.position.y = tg.baseY + Math.sin(p) * 1.1;
          tg.mesh.rotation.y += dt * tg.spin;
        }

        if (f.emberRing) {
          f.emberRing.rotation.z += dt * 0.35;
          f.emberRing.material.opacity = 0.42 * scaleTotal * (0.75 + 0.25 * Math.sin(T * 7 + f.phase));
        }
        if (f.ashMat) {
          f.ashMat.opacity = 0.52 * scaleTotal;
        }
        if (f.haloMat) {
          f.haloMat.opacity = 0.30 * scaleTotal * (0.85 + 0.15 * Math.sin(T * 4 + f.phase));
        }
        if (f.coalMats) {
          const coalOp = 0.85 * scaleTotal * (0.7 + 0.3 * Math.sin(T * 6 + f.phase));
          for (const cm of f.coalMats) cm.opacity = coalOp;
        }
      }
    }

    // Chispas / humo / pulsos desde fogatas
    if (left > 0.35 && ud.fogatas && ud.fogatas.length) {
      e.chispaCd -= dt;
      if (e.chispaCd <= 0) {
        e.chispaCd = rnd(0.06, 0.13);
        const f = ud.fogatas[Math.floor(rnd(0, ud.fogatas.length))];
        if (f.grp.visible) incSpawnSpark(f.x, f.z, windX, windZ);
      }

      e.humoCd -= dt;
      if (e.humoCd <= 0) {
        e.humoCd = rnd(0.18, 0.32);
        const f = ud.fogatas[Math.floor(rnd(0, ud.fogatas.length))];
        if (f.grp.visible) incSpawnSmoke(f.x, f.z, windX, windZ);
      }

      e.pulsoCd -= dt;
      if (e.pulsoCd <= 0) {
        e.pulsoCd = rnd(0.55, 0.95);
        const f = ud.fogatas[Math.floor(rnd(0, ud.fogatas.length))];
        if (f.grp.visible) ring(f.x, f.z, rnd(18, 30), 0xff8a65);
      }
    }

    // Humo global + brasas flotantes
    const lim = incLimArena();
    if (left > 0.2) {
      e.smokeCd -= dt;
      if (e.smokeCd <= 0) {
        e.smokeCd = rnd(INCENDIO_SMOKE_RATE * 0.7, INCENDIO_SMOKE_RATE * 1.3);
        incSpawnGlobalSmoke(lim, windX, windZ, 0.85 + 0.15 * tintEnv);
      }

      e.emberCd -= dt;
      if (e.emberCd <= 0) {
        e.emberCd = rnd(INCENDIO_EMBER_RATE * 0.7, INCENDIO_EMBER_RATE * 1.3);
        incSpawnGlobalEmber(lim, windX, windZ, 0.85);
      }
    }

    // Ráfaga final de humo
    if (T > INCENDIO_DUR - 2.2 && left > 0.3 && !e.finalBurstDone) {
      e.finalBurstDone = true;
      for (let i = 0; i < 8; i++) {
        incSpawnGlobalSmoke(lim, windX * 1.5, windZ * 1.5, 1.3);
      }
    }

    if (T >= INCENDIO_DUR) {
      if (npc.mesh) npc.mesh.rotation.z = 0;
      dropEnt(e);
      if (!npc.dead) {
        log('🔥 El incendio se extingue (' + pct() + '% de vida restante en El Coloso).');
      }
    }
  },

  onDestroy(e) {
    if (npc.mesh) npc.mesh.rotation.z = 0;
    const ud = e.mesh && e.mesh.userData;
    if (ud && ud.fogatas) incLimpiarFogatas(ud);
    if (e.mesh) {
      e.mesh.traverse(o => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) {
          if (Array.isArray(o.material)) o.material.forEach(m => m.dispose());
          else o.material.dispose();
        }
      });
    }
  },

  info(e) {
    return 'termina en ' + Math.max(0, INCENDIO_DUR - e.t).toFixed(0) + ' s';
  }
};
// =====================================================================
//  DESASTRE: INCENDIO (incendio.js) — v3.1 — PARTE 2/2
// =====================================================================
function incLimArena() {
  const mitad = (window.ARENA && typeof window.ARENA.mitad === 'number')
    ? window.ARENA.mitad
    : (typeof A === 'number' ? A : 180);
  return Math.max(60, mitad - INCENDIO_MARGEN);
}

function incGenerarPuntosSeparados(count, minDist) {
  const lim = incLimArena();
  const puntos = [];
  let distActual = minDist;

  for (let i = 0; i < count; i++) {
    let elegido = null;
    for (let intento = 0; intento < 90; intento++) {
      const x = rnd(-lim, lim);
      const z = rnd(-lim, lim);
      let ok = true;
      for (const p of puntos) {
        if (Math.hypot(x - p.x, z - p.z) < distActual) { ok = false; break; }
      }
      if (ok) { elegido = { x, z }; break; }
    }
    if (!elegido) {
      let mejor = null, mejorMin = -1;
      for (let k = 0; k < 30; k++) {
        const x = rnd(-lim, lim);
        const z = rnd(-lim, lim);
        let dMin = Infinity;
        for (const p of puntos) dMin = Math.min(dMin, Math.hypot(x - p.x, z - p.z));
        if (dMin > mejorMin) { mejorMin = dMin; mejor = { x, z }; }
      }
      elegido = mejor || { x: rnd(-lim * 0.5, lim * 0.5), z: rnd(-lim * 0.5, lim * 0.5) };
      distActual = Math.max(24, distActual * 0.88);
    }
    puntos.push(elegido);
  }
  return puntos;
}

function buildIncendio() {
  const out = new THREE.Group();

  const halfArena = (window.ARENA && typeof window.ARENA.mitad === 'number')
    ? window.ARENA.mitad
    : (typeof A === 'number' ? A : 180);
  const halfPlano = halfArena + INCENDIO_MARGEN_TINT;
  const size = halfPlano * 2;

  const overlayGeo = new THREE.PlaneGeometry(size, size);
  overlayGeo.rotateX(-Math.PI / 2);

  const overlayMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    uniforms: {
      uOpacity: { value: 0 },
      uTime: { value: 0 },
      uColorHot: { value: new THREE.Color(0xff6010) },
      uColorWarm: { value: new THREE.Color(0xa83008) },
      uEdgeFade: { value: 0.02 }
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
      uniform float uOpacity;
      uniform float uTime;
      uniform vec3 uColorHot;
      uniform vec3 uColorWarm;
      uniform float uEdgeFade;

      void main() {
        float ex0 = smoothstep(0.0, uEdgeFade, vUv.x);
        float ex1 = smoothstep(0.0, uEdgeFade, 1.0 - vUv.x);
        float ey0 = smoothstep(0.0, uEdgeFade, vUv.y);
        float ey1 = smoothstep(0.0, uEdgeFade, 1.0 - vUv.y);
        float mask = ex0 * ex1 * ey0 * ey1;

        float breathing = 0.90 + 0.10 * sin(uTime * 2.6);
        float flicker = 0.95 + 0.05 * sin(uTime * 8.1 + vUv.x * 30.0);

        vec2 p = vUv * 2.0 - 1.0;
        float radialDist = clamp(length(p) * 0.75, 0.0, 1.0);
        vec3 col = mix(uColorHot, uColorWarm, radialDist * radialDist);

        float alpha = uOpacity * mask * breathing * flicker;
        alpha = clamp(alpha, 0.0, 0.95);
        if (alpha < 0.004) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `
  });

  const matProxy = {
    set opacity(v) { overlayMat.uniforms.uOpacity.value = v; },
    get opacity() { return overlayMat.uniforms.uOpacity.value; },
    uniforms: overlayMat.uniforms,
    dispose() { overlayMat.dispose(); }
  };

  const overlayMesh = new THREE.Mesh(overlayGeo, overlayMat);
  overlayMesh.position.y = 0.32;
  overlayMesh.frustumCulled = false;
  overlayMesh.renderOrder = -1;
  out.add(overlayMesh);

  const fogatasGroup = new THREE.Group();
  out.add(fogatasGroup);

  out.userData = {
    h: 28,
    overlayMat: matProxy,
    fogatasGroup,
    fogatas: []
  };
  return out;
}

function incLimpiarFogatas(ud) {
  if (!ud || !ud.fogatas) return;
  for (const f of ud.fogatas) {
    if (f.grp && f.grp.parent) f.grp.parent.remove(f.grp);
    f.grp.traverse(o => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        if (Array.isArray(o.material)) o.material.forEach(m => m.dispose());
        else o.material.dispose();
      }
    });
  }
  ud.fogatas = [];
}

function incPoblarFogatas(ud, puntos) {
  incLimpiarFogatas(ud);
  const root = ud.fogatasGroup;
  if (!root) return;

  for (let i = 0; i < puntos.length; i++) {
    const pt = puntos[i];
    const grp = new THREE.Group();
    grp.position.set(pt.x, 0.4, pt.z);
    grp.visible = false;

    // Halo de luz (arriba del plano overlay y=0.32)
    const haloMat = new THREE.MeshBasicMaterial({
      color: 0xff6a2a, transparent: true, opacity: 0.30,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
    });
    const halo = new THREE.Mesh(new THREE.CircleGeometry(22, 16), haloMat);
    halo.rotation.x = -Math.PI / 2;
    halo.position.y = 0.38;
    halo.renderOrder = 1;
    grp.add(halo);

    // Base de ceniza
    const ashMat = new THREE.MeshBasicMaterial({
      color: 0x2b1712, transparent: true, opacity: 0.52, depthWrite: false
    });
    const ashDisc = new THREE.Mesh(new THREE.CircleGeometry(13.5, 14), ashMat);
    ashDisc.rotation.x = -Math.PI / 2;
    ashDisc.position.y = 0.36;
    ashDisc.renderOrder = 1;
    grp.add(ashDisc);

    // Aro de brasas
    const emberMat = new THREE.MeshBasicMaterial({
      color: 0xff6d00, transparent: true, opacity: 0.42,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
    });
    const emberRing = new THREE.Mesh(new THREE.RingGeometry(6.5, 12.2, 16), emberMat);
    emberRing.rotation.x = -Math.PI / 2;
    emberRing.position.y = 0.42;
    emberRing.renderOrder = 2;
    grp.add(emberRing);

    // Brasas sólidas
    const coalMats = [];
    for (let k = 0; k < 5; k++) {
      const a = rnd(0, Math.PI * 2);
      const r = rnd(2, 10);
      const coalMat = new THREE.MeshBasicMaterial({
        color: Math.random() < 0.5 ? 0xff8a40 : 0xff5722,
        transparent: true, opacity: 0.85,
        blending: THREE.AdditiveBlending, depthWrite: false
      });
      const coal = new THREE.Mesh(new THREE.CircleGeometry(rnd(0.5, 1.3), 6), coalMat);
      coal.rotation.x = -Math.PI / 2;
      coal.position.set(Math.cos(a) * r, 0.44, Math.sin(a) * r);
      coal.renderOrder = 2;
      grp.add(coal);
      coalMats.push(coalMat);
    }

    // Lenguas de fuego
    const tongues = [];
    const nTongues = 5;
    for (let k = 0; k < nTongues; k++) {
      const ang = (k / nTongues) * Math.PI * 2 + rnd(-0.35, 0.35);
      const rad = k === 0 ? 0 : rnd(3.2, 6.2);
      const tx = Math.cos(ang) * rad;
      const tz = Math.sin(ang) * rad;

      const hOuter = rnd(16, 26);
      const rOuter = rnd(4.2, 6.8);
      const outerMat = new THREE.MeshBasicMaterial({
        color: k % 2 === 0 ? 0xff5722 : 0xff7043,
        transparent: true, opacity: 0.72,
        blending: THREE.AdditiveBlending, depthWrite: false
      });
      const outer = new THREE.Mesh(new THREE.ConeGeometry(rOuter, hOuter, 6), outerMat);
      outer.position.set(tx, hOuter * 0.48, tz);
      outer.rotation.z = rnd(-0.18, 0.18);
      grp.add(outer);

      const hCore = hOuter * 0.65;
      const coreMat = new THREE.MeshBasicMaterial({
        color: 0xffe082, transparent: true, opacity: 0.88,
        blending: THREE.AdditiveBlending, depthWrite: false
      });
      const core = new THREE.Mesh(new THREE.ConeGeometry(rOuter * 0.52, hCore, 5), coreMat);
      core.position.set(0, hCore * 0.45, 0);
      outer.add(core);

      tongues.push({
        mesh: outer, baseY: outer.position.y,
        phase: rnd(0, Math.PI * 2),
        speed: rnd(6.5, 11.5),
        spin: rnd(-2.2, 2.2)
      });
    }

    const baseScale = rnd(0.85, 1.25);
    const delay = rnd(0, 0.85);
    root.add(grp);

    ud.fogatas.push({
      x: pt.x, z: pt.z, grp, tongues, emberRing, ashMat, haloMat, coalMats,
      baseScale, delay, phase: rnd(0, Math.PI * 2), freq: rnd(5.5, 9.5)
    });
  }
}

function incSpawnSpark(x, z, windX, windZ) {
  const m = new THREE.Mesh(
    box(rnd(1.1, 2.1), rnd(1.8, 3.2), rnd(1.1, 2.1)),
    new THREE.MeshBasicMaterial({
      color: Math.random() < 0.55 ? 0xffca28 : 0xff6e40,
      transparent: true, opacity: 0.95,
      blending: THREE.AdditiveBlending, depthWrite: false
    })
  );
  m.position.set(x + rnd(-7, 7), rnd(5, 14), z + rnd(-7, 7));
  const vx = windX * 55 + rnd(-10, 10);
  const vy = rnd(24, 46);
  const vz = windZ * 55 + rnd(-10, 10);
  const life = rnd(0.45, 0.85);
  const lim = incLimArena() + INCENDIO_MARGEN - 4;
  let lastT = 0;

  addFx(m, life, (mesh, p) => {
    const t = p * life;
    const dt = Math.max(0, Math.min(0.05, t - lastT));
    lastT = t;
    mesh.position.x = clamp(mesh.position.x + vx * dt, -lim, lim);
    mesh.position.y += vy * dt;
    mesh.position.z = clamp(mesh.position.z + vz * dt, -lim, lim);
    mesh.rotation.y += dt * 9;
    mesh.scale.setScalar(Math.max(0.08, 1 - p));
    mesh.material.opacity = 0.95 * (1 - p);
  });
}

function incSpawnSmoke(x, z, windX, windZ) {
  const m = new THREE.Mesh(
    sph(rnd(3.5, 6.2), 6),
    new THREE.MeshBasicMaterial({
      color: 0x3b3330, transparent: true, opacity: 0.34, depthWrite: false
    })
  );
  m.position.set(x + rnd(-5, 5), rnd(14, 22), z + rnd(-5, 5));
  const vx = windX * 32 + rnd(-5, 5);
  const vz = windZ * 32 + rnd(-5, 5);
  const life = rnd(1.0, 1.65);
  let lastT = 0;

  addFx(m, life, (mesh, p) => {
    const t = p * life;
    const dt = Math.max(0, Math.min(0.05, t - lastT));
    lastT = t;
    mesh.position.x += vx * dt;
    mesh.position.y += 16 * dt;
    mesh.position.z += vz * dt;
    mesh.scale.setScalar(0.85 + p * 1.5);
    mesh.material.opacity = 0.34 * (1 - p) * (1 - p);
  });
}

function incSpawnGlobalSmoke(lim, windX, windZ, intensity) {
  const size = rnd(9, 18);
  const mat = new THREE.MeshBasicMaterial({
    color: 0x4a3a2a, transparent: true, opacity: 0, depthWrite: false
  });
  const m = new THREE.Mesh(sph(size, 6), mat);
  const x = rnd(-lim, lim);
  const z = rnd(-lim, lim);
  m.position.set(x, rnd(2, 8), z);

  const vx = windX * 35 + rnd(-4, 4);
  const vz = windZ * 35 + rnd(-4, 4);
  const vy = rnd(3, 7);
  const life = rnd(INCENDIO_SMOKE_LIFE_MIN, INCENDIO_SMOKE_LIFE_MAX);
  const fadeInT = 0.5;
  const peakOpacity = 0.28 * intensity;
  const limPad = lim + 30;
  let lastT = 0;

  addFx(m, life, (mesh, p) => {
    const t = p * life;
    const dt = Math.max(0, Math.min(0.05, t - lastT));
    lastT = t;
    mesh.position.x = clamp(mesh.position.x + vx * dt, -limPad, limPad);
    mesh.position.y += vy * dt;
    mesh.position.z = clamp(mesh.position.z + vz * dt, -limPad, limPad);

    let opacity;
    if (t < fadeInT) {
      const ip = t / fadeInT;
      opacity = ip * ip * peakOpacity;
    } else {
      const op = clamp((t - fadeInT) / (life - fadeInT), 0, 1);
      opacity = peakOpacity * Math.pow(1 - op, 1.6);
    }

    mesh.material.opacity = opacity;
    mesh.scale.setScalar(0.7 + p * 1.3);
    mesh.rotation.y += dt * 0.25;
  });
}

function incSpawnGlobalEmber(lim, windX, windZ, intensity) {
  const size = rnd(1.2, 2.6);
  const mat = new THREE.MeshBasicMaterial({
    color: Math.random() < 0.55 ? 0xffa040 : 0xff7030,
    transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false
  });
  const m = new THREE.Mesh(sph(size, 5), mat);
  m.position.set(rnd(-lim, lim), rnd(3, 10), rnd(-lim, lim));

  const vx = windX * 50 + rnd(-6, 6);
  const vz = windZ * 50 + rnd(-6, 6);
  const vy = rnd(12, 22);
  const life = rnd(1.8, 3.0);
  const peakOpacity = 0.85 * intensity;
  const limPad = lim + 25;
  let lastT = 0;

  addFx(m, life, (mesh, p) => {
    const t = p * life;
    const dt = Math.max(0, Math.min(0.05, t - lastT));
    lastT = t;
    mesh.position.x = clamp(mesh.position.x + vx * dt, -limPad, limPad);
    mesh.position.y += vy * dt;
    mesh.position.z = clamp(mesh.position.z + vz * dt, -limPad, limPad);

    const fade = 1 - p;
    const flicker = 0.7 + 0.3 * Math.sin(t * 18 + mesh.position.x * 0.1);
    mesh.material.opacity = peakOpacity * fade * flicker;
    mesh.scale.setScalar(Math.max(0.3, 1 - p * 0.4));
  });
}
