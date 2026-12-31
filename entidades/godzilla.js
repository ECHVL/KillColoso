// =====================================================================
//  ENTIDAD: GODZILLA (kaiju titán) — v3 (PARTE 1/2)
// =====================================================================
window.ENTIDADES = window.ENTIDADES || {};

const GZ_ESC = 1.74;

window.ENTIDADES.godzilla = {
  nombre: 'Godzilla',
  alias: [
    'godzilla', 'gojira', 'zilla', 'kaiju', 'lagarto gigante',
    'reptil gigante', 'godzila', 'godzillla'
  ],
  descripcion: 'kaiju titán: emerge del suelo rugiendo, zarpazos/mordisco y aliento atómico sostenido (630 dmg en 3s)',
  tipo: 'unidad', hp: 3500, dmg: 120, rate: 1.6, rng: 14, spd: 20, r: 42,

  // ---------- AJUSTES ----------
  EMERGER_T: 1.35,
  EMERGER_PROF: -155,
  RUGIDO_T: 1.45,
  ALIENTO_CADA: 5.0,
  ALIENTO_CARGA: 1.15,
  ALIENTO_DURACION: 3.0,
  ALIENTO_DANO_TICK: 210,
  ALIENTO_TICKS: 3,
  ALIENTO_ALCANCE: 330,
  MUERTE_T: 3.0,
  FOOTPRINT_LIFE: 6.0,

  build: buildGodzilla,

  init(e) {
    const md = e.mesh.userData;
    e.estado = 'emerger';
    e.te = 0;
    e.spd = 0;
    e.busy = true;
    e.invulnerable = true;
    e.breathCd = this.ALIENTO_CADA;
    e.charge = 0;
    e.beamT = 0;
    e.beamImpactTimer = 0;
    e.breathTickTimer = 0;
    e.breathTicksApplied = 0;
    e.chargeParticleTimer = 0;
    e.fasePaso = rnd(0, Math.PI * 2);
    e.pasoPrev = -1;
    e.nGolpes = 0;
    e.atkPrev = 0;
    e.lx = e.x;
    e.lz = e.z;
    e.vel = 0;
    e.rot = Math.atan2(npc.x - e.x, npc.z - e.z);

    e.deathSpikeIndex = 0;
    e.deathSpikeTimer = 0.35;
    e.deathExploded = false;
    e.deathPulseTimer = 0;

    e.beamGroup = null;
    e.beamCore = null;
    e.beamMid = null;
    e.beamOuter = null;

    e.mouthLight = md.mouthLight || null;

    if (e.lab) e.lab.visible = false;
    md.raiz.position.y = this.EMERGER_PROF;
    md.mouth.visible = false;
    setSpikes(e, false, 0);

    ring(e.x, e.z, 130, 0x5c6470);
    gzPolvo(e.x, e.z, 14, 12, 1.3);
    gzEmergenceCracks(e.x, e.z, this.EMERGER_T);
  },

  update(e, dt) {
    const def = this, md = e.mesh.userData;
    e.te += dt;

    if (e.estado === 'muriendo') {
      gzUpdateDeath(e, dt);
      return;
    }

    const dx = npc.x - e.x, dz = npc.z - e.z, d = Math.hypot(dx, dz) || 1;
    const enRango = d <= e.r + 38 + e.rng;

    const vel = Math.hypot(e.x - e.lx, e.z - e.lz) / Math.max(dt, 1e-3);
    e.vel += (vel - e.vel) * Math.min(1, dt * 8);
    e.lx = e.x;
    e.lz = e.z;
    const mov = clamp(e.vel / Math.max(1, def.spd), 0, 1);
    if (mov > 0.05) e.fasePaso += e.vel * dt * 0.11;

    if (e.spd === 0 && !npc.dead) {
      e.rot = turn(e.rot, Math.atan2(dx, dz), Math.min(1, dt * 4));
    }

    if (e.estado === 'emerger') {
      e.invulnerable = true;
      e.spd = 0;
      e.busy = true;
      if (e.te > 0.25 && e.pasoPrev < 0) {
        e.pasoPrev = 0;
        shake = Math.max(shake, 0.55);
        gzPolvo(e.x, e.z, 10, 10, 1.0);
      }
      if (e.te >= def.EMERGER_T) {
        e.estado = 'rugido';
        e.te = 0;
        e.pasoPrev = -1;
        e.invulnerable = false;
        shake = Math.max(shake, 0.95);
        boom(e.x, 38, e.z, 110, 0x66c8ff, 0.5);
        ring(e.x, e.z, 185, 0x3aa7ff);
        ring(e.x, e.z, 130, 0x66f0ff);
        gzPolvo(e.x, e.z, 18, 15, 1.5);
        if (e.lab) e.lab.visible = true;
        log('🦖 ¡Godzilla emerge de la tierra y ruge!');
      }
    } else if (e.estado === 'rugido') {
      e.spd = 0;
      e.busy = true;
      const pulse = Math.sin((e.te / def.RUGIDO_T) * Math.PI);
      setSpikes(e, true, 0.4 + pulse * 1.3, pulse * 0.5);
      const beat = Math.floor(e.te * 9);
      if (beat !== e.pasoPrev) {
        e.pasoPrev = beat;
        shake = Math.max(shake, 0.28 * pulse);
      }
      if (e.te >= def.RUGIDO_T) {
        e.estado = 'normal';
        e.te = 0;
        e.cd = 0.45;
        setSpikes(e, false, 0);
      }
    } else if (e.estado === 'normal') {
      if (e.charge > 0) {
        e.charge -= dt;
        const p = 1 - Math.max(0, e.charge) / def.ALIENTO_CARGA;
        md.mouth.visible = true;
        md.mouth.scale.setScalar(0.35 + p * 1.65);
        md.mouth.material.emissiveIntensity = 1.2 + p * 1.4;
        if (e.mouthLight) e.mouthLight.intensity = 0.4 + p * 2.4;
        setSpikes(e, true, 0.5 + p * 1.8, p);
        e.chargeParticleTimer -= dt;
        if (e.chargeParticleTimer <= 0) {
          e.chargeParticleTimer = 0.08;
          gzChargeParticle(e);
        }
        shake = Math.max(shake, 0.15 + p * 0.35);
        if (e.charge <= 0) {
          e.beamT = def.ALIENTO_DURACION;
          e.beamImpactTimer = 0;
          e.breathTickTimer = 0;
          e.breathTicksApplied = 0;
          gzStartBeam(e);
          md.mouth.material.emissiveIntensity = 3.0;
          md.mouth.scale.setScalar(2.2);
          shake = Math.max(shake, 0.85);
          boom(npc.x, 55, npc.z, 45, 0x66f0ff, 0.5);
          log('☢️ ¡Godzilla dispara su aliento atómico!');
        }
      } else if (e.beamT > 0) {
        e.beamT -= dt;
        gzUpdateBeam(e, dt);
        e.breathTickTimer += dt;
        const nextTickTime = 0.5 + e.breathTicksApplied;
        if (e.breathTickTimer >= nextTickTime && e.breathTicksApplied < def.ALIENTO_TICKS) {
          e.breathTicksApplied++;
          if (!npc.dead) hurtNpc(def.ALIENTO_DANO_TICK);
          const ix = clamp(npc.x, -A + 20, A - 20);
          const iz = clamp(npc.z, -A + 20, A - 20);
          boom(ix, 55, iz, 70, 0x66f0ff, 0.55);
          boom(ix, 55, iz, 45, 0xffffff, 0.45);
          ring(ix, iz, 100, 0x3aa7ff);
          ring(ix, iz, 60, 0xffffff);
          shake = Math.max(shake, 0.7);
        }
        e.beamImpactTimer -= dt;
        if (e.beamImpactTimer <= 0) {
          e.beamImpactTimer = 0.12;
          gzBeamImpactFX(e);
        }
        const beamP = 1 - Math.max(0, e.beamT) / def.ALIENTO_DURACION;
        setSpikes(e, true, 1.4 + 0.5 * Math.sin(e.t * 20), beamP);
        md.mouth.visible = true;
        md.mouth.scale.setScalar(2.0 + 0.15 * Math.sin(e.t * 30));
        md.mouth.material.emissiveIntensity = 2.8;
        if (e.mouthLight) e.mouthLight.intensity = 3.2 + 0.6 * Math.sin(e.t * 25);
        shake = Math.max(shake, 0.35);
        if (e.beamT <= 0) {
          gzEndBeam(e);
          setSpikes(e, false, 0);
          md.mouth.visible = false;
          if (e.mouthLight) e.mouthLight.intensity = 0;
          e.breathCd = def.ALIENTO_CADA;
          log('☢️ El aliento atómico se apaga. (' + pct() + '% de vida)');
        }
      } else {
        md.mouth.visible = false;
        if (e.mouthLight) e.mouthLight.intensity = 0;
        setSpikes(e, false, 0);
        e.breathCd -= dt;
        if (e.breathCd <= 0 && d < def.ALIENTO_ALCANCE && !npc.dead) {
          e.charge = def.ALIENTO_CARGA;
          e.chargeParticleTimer = 0;
          log('☢️ ¡Godzilla carga su aliento atómico!');
        }
      }
    }

    const cargando = e.estado === 'normal' && e.charge > 0;
    const beamando = e.estado === 'normal' && e.beamT > 0;
    e.busy = e.estado !== 'normal' || cargando || beamando;
    e.spd = (e.estado === 'normal' && !cargando && !beamando) ? def.spd : 0;

    const nuevoGolpe = e.atk > (e.atkPrev || 0) + 0.02 && e.estado === 'normal' && !cargando && !beamando;
    e.atkPrev = e.atk;
    if (nuevoGolpe) {
      e.nGolpes++;
      shake = Math.max(shake, 0.35);
      ring(npc.x, npc.z, 65, 0x737b87);
    }

    const P = gzPose(e, def, mov, enRango, cargando, beamando);
    const k = Math.min(1, dt * (e.estado === 'emerger' ? 10 : 13));
    gzAplicar(md, P, k, e);
    gzPisadas(e, mov);
  },

  onBeforeKill(e) {
    if (e.estado === 'muriendo') return false;
    e.estado = 'muriendo';
    e.te = 0;
    e.hp = 1;
    e.busy = true;
    e.spd = 0;
    e.charge = 0;
    e.beamT = 0;
    e.ignoradoPorColoso = true;
    e.invulnerable = true;
    e.deathSpikeIndex = 0;
    e.deathSpikeTimer = 0.35;
    e.deathExploded = false;
    e.deathPulseTimer = 0;
    gzEndBeam(e);
    if (e.mesh && e.mesh.userData) {
      if (e.mesh.userData.mouth) e.mesh.userData.mouth.visible = false;
      if (e.mouthLight) e.mouthLight.intensity = 0;
      setSpikes(e, false, 0);
    }
    if (e.lab) e.lab.visible = false;
    gzStartDeath(e);
    return true;
  },

  onDestroy(e) {
    gzEndBeam(e);
    if (e.mouthLight) e.mouthLight.intensity = 0;
    if (e.mesh) gzDisposeTree(e.mesh);
  },

  info(e) {
    if (e.estado === 'emerger') return 'emergiendo del suelo';
    if (e.estado === 'rugido') return 'rugiendo';
    if (e.estado === 'muriendo') return 'muriendo';
    if (e.charge > 0) return 'cargando aliento atómico';
    if (e.beamT > 0) return '¡ALIENTO ATÓMICO! (' + Math.ceil(e.beamT) + 's)';
    return 'aliento atómico en ' + Math.max(0, e.breathCd).toFixed(0) + ' s';
  }
};

const gzSuave = t => {
  t = clamp(t, 0, 1);
  return t * t * (3 - 2 * t);
};

function gzPose(e, def, mov, enRango, cargando, beamando) {
  const t = e.t, te = e.te;
  const f = e.fasePaso;
  const s = Math.sin(f) * mov;
  const c = Math.cos(f) * mov;
  const resp = Math.sin(t * 2.1);

  const P = {
    raizY: 0, raizRx: 0,
    pelY: 34 - Math.abs(s) * 4.0 + resp * 0.45 * (1 - mov), pelRz: c * 0.10,
    torRx: 0.14 + mov * 0.12 + resp * 0.025, torRy: -s * 0.18,
    cabRx: -0.06 + resp * 0.03, cabRy: s * 0.10 + Math.sin(t * 0.7) * 0.08 * (1 - mov),
    jaw: 0.06 + Math.max(0, resp) * 0.04,
    legL: s * 0.55, legLz: 0, legR: -s * 0.55, legRz: 0,
    kneeL: Math.max(0, -c) * 0.70, kneeR: Math.max(0, c) * 0.70,
    armLx: -0.22 - s * 0.55 + resp * 0.04, armLz: 0,
    armRx: -0.22 + s * 0.55 - resp * 0.04, armRz: 0,
    foreLx: -0.45 - Math.abs(s) * 0.25, foreRx: -0.45 - Math.abs(s) * 0.25,
    tailAmp: mov * 0.22 + 0.05, tailFreq: mov ? 3.4 : 2.1
  };

  if (e.estado === 'emerger') {
    const p = gzSuave(te / def.EMERGER_T);
    P.raizY = def.EMERGER_PROF * (1 - p);
    P.raizRx = (1 - p) * 0.42;
    P.torRx = 0.35 * (1 - p);
    P.cabRx = -0.35 * p;
    P.jaw = 0.55 * p;
    P.armLx = P.armRx = -0.95 * p;
    P.legL = P.legR = -0.22 * (1 - p);
    P.tailAmp = 0.03;
    return P;
  }

  if (e.estado === 'rugido') {
    const p = Math.sin((te / def.RUGIDO_T) * Math.PI);
    P.pelY = 33 - p * 2.5;
    P.torRx = -0.18 * p + 0.12;
    P.cabRx = -0.58 * p;
    P.jaw = 0.85 * p + Math.sin(te * 28) * 0.07 * p;
    P.armLx = -0.2 - p * 0.85;
    P.armRx = -0.2 - p * 0.85;
    P.foreLx = P.foreRx = -0.75 - p * 0.25;
    P.tailAmp = 0.16 * p + 0.04;
    P.tailFreq = 6.5;
    return P;
  }

  if (e.estado === 'muriendo') {
    const fallStart = 0.30, fallEnd = 1.30;
    let fall = 0;
    if (te >= fallStart) {
      fall = clamp((te - fallStart) / (fallEnd - fallStart), 0, 1);
      fall = fall * fall;
    }
    const sinkStart = 2.20, sinkEnd = def.MUERTE_T;
    let sinkY = 0;
    if (te >= sinkStart) {
      const sp = clamp((te - sinkStart) / (sinkEnd - sinkStart), 0, 1);
      const se = sp * sp * (3 - 2 * sp);
      sinkY = -se * 120;
    }

    P.raizY = sinkY; P.raizRx = fall * 1.30;
    P.pelY = 34 - fall * 22; P.pelRz = 0;
    P.torRx = 0.14 + fall * 0.35; P.torRy = 0;
    P.cabRx = -0.06 + fall * 0.45; P.cabRy = 0;
    P.jaw = 0.06 + fall * 0.90;
    P.legL = fall * -0.25; P.legR = fall * 0.25;
    P.legLz = -fall * 0.60; P.legRz = fall * 0.60;
    P.kneeL = fall * 1.30; P.kneeR = fall * 1.30;
    P.armLx = -0.22 - fall * 0.70; P.armRx = -0.22 - fall * 0.70;
    P.foreLx = -0.45 - fall * 0.35; P.foreRx = -0.45 - fall * 0.35;
    P.armLz = -fall * 0.45; P.armRz = fall * 0.45;
    P.tailAmp = 0.05 * (1 - fall); P.tailFreq = 2.0;
    return P;
  }

  if (cargando) {
    const p = 1 - Math.max(0, e.charge) / def.ALIENTO_CARGA;
    P.pelY = 32 - p * 2.0; P.torRx = -0.12 * p + 0.12;
    P.cabRx = -0.32 * p; P.jaw = 0.45 + p * 0.55;
    P.armLx = -0.2 - p * 0.65; P.armRx = -0.2 - p * 0.65;
    P.foreLx = P.foreRx = -0.8; P.tailAmp = 0.08;
    return P;
  }

  if (beamando) {
    P.pelY = 32; P.torRx = -0.16; P.cabRx = -0.35; P.jaw = 1.05;
    P.armLx = -0.85; P.armRx = -0.85; P.foreLx = P.foreRx = -0.9;
    P.tailAmp = 0.10; P.tailFreq = 4.5;
    return P;
  }

  const atkType = e.nGolpes % 3;
  const nextType = (e.nGolpes + 1) % 3;
  const prep = (enRango && e.atk <= 0 && e.cd > 0 && e.cd < 0.28) ? gzSuave(1 - e.cd / 0.28) : 0;
  const q = e.atk > 0 ? clamp(1 - e.atk / 0.25, 0, 1) : -1;

  if (prep > 0 || q >= 0) {
    if (q >= 0) {
      if (atkType === 2) {
        const k = gzSuave(clamp(q * 1.6, 0, 1));
        P.torRx = 0.14 + 0.35 * k; P.cabRx = -0.06 + 0.55 * k;
        P.jaw = Math.max(0.06, 1.30 * (1 - k));
        P.pelY = 34 - 4 * Math.sin(k * Math.PI);
        P.armLx = P.armRx = -0.35;
      } else {
        const sg = atkType === 1 ? 1 : -1;
        const k = gzSuave(clamp(q * 1.9, 0, 1));
        const brazo = -2.05 + 1.65 * k;
        if (atkType === 1) { P.armRx = brazo; P.foreRx = -0.35; P.armLx = -0.65; }
        else { P.armLx = brazo; P.foreLx = -0.35; P.armRx = -0.65; }
        P.torRy = sg * (0.32 - 0.68 * k);
        P.torRx = -0.04 + 0.52 * k;
        P.jaw = Math.max(P.jaw, 0.35 * (1 - q));
      }
    } else {
      if (nextType === 2) {
        P.torRx = 0.14 - 0.15 * prep; P.cabRx = -0.06 - 0.35 * prep;
        P.jaw = 0.06 + 1.30 * prep; P.pelY = 34 + 2 * prep;
      } else {
        const sg = nextType === 1 ? 1 : -1;
        const brazo = -0.22 - 1.85 * prep;
        if (nextType === 1) { P.armRx = brazo; P.foreRx = -0.35; P.armLx = -0.65; }
        else { P.armLx = brazo; P.foreLx = -0.35; P.armRx = -0.65; }
        P.torRy = sg * 0.32 * prep;
        P.torRx = 0.14 - 0.18 * prep;
        P.jaw = Math.max(P.jaw, 0.35 * prep);
      }
    }
  }
  return P;
}

function gzAplicar(md, P, k, e) {
  const L = (o, prop, v) => { o[prop] += (v - o[prop]) * k; };
  md.raiz.position.y = P.raizY;
  L(md.raiz.rotation, 'x', P.raizRx);
  L(md.pelvis.position, 'y', P.pelY);
  L(md.pelvis.rotation, 'z', P.pelRz);
  L(md.torso.rotation, 'x', P.torRx);
  L(md.torso.rotation, 'y', P.torRy);
  L(md.head.rotation, 'x', P.cabRx);
  L(md.head.rotation, 'y', P.cabRy);
  L(md.jaw.rotation, 'x', P.jaw);
  L(md.legL.rotation, 'x', P.legL); L(md.legL.rotation, 'z', P.legLz);
  L(md.legR.rotation, 'x', P.legR); L(md.legR.rotation, 'z', P.legRz);
  L(md.kneeL.rotation, 'x', P.kneeL); L(md.kneeR.rotation, 'x', P.kneeR);
  L(md.armL.rotation, 'x', P.armLx); L(md.armL.rotation, 'z', P.armLz);
  L(md.armR.rotation, 'x', P.armRx); L(md.armR.rotation, 'z', P.armRz);
  L(md.foreL.rotation, 'x', P.foreLx); L(md.foreR.rotation, 'x', P.foreRx);
  if (md.tail) {
    md.tail.forEach((seg, i) => {
      const targetY = Math.sin(e.t * P.tailFreq - i * 0.48) * P.tailAmp * (0.65 + i * 0.12);
      seg.rotation.y += (targetY - seg.rotation.y) * Math.min(1, k * 0.85);
    });
  }
}

function setSpikes(e, on, intensity = 1.2, waveProgress = -1) {
  const spikes = e.mesh.userData.spikes || [];
  spikes.forEach((s, i) => {
    if (!on) { s.material.emissive.setHex(0x000000); s.material.emissiveIntensity = 0; return; }
    let mult = 1;
    if (waveProgress >= 0) {
      const pos = 1 - i / Math.max(1, spikes.length - 1);
      mult = Math.max(0.25, 1 - Math.abs(pos - waveProgress) * 2.4);
    }
    s.material.emissive.setHex(0x3aa7ff);
    s.material.emissiveIntensity = intensity * mult;
  });
}

function gzStartBeam(e) {
  gzEndBeam(e);
  const beamGroup = new THREE.Group();
  scene.add(beamGroup);
  const matCore = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const matMid = new THREE.MeshBasicMaterial({ color: 0x66f0ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const matOuter = new THREE.MeshBasicMaterial({ color: 0x3aa7ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const coreMesh = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 3.5, 1, 12), matCore);
  const midMesh = new THREE.Mesh(new THREE.CylinderGeometry(6, 6, 1, 12), matMid);
  const outerMesh = new THREE.Mesh(new THREE.CylinderGeometry(9.5, 9.5, 1, 12), matOuter);
  coreMesh.frustumCulled = midMesh.frustumCulled = outerMesh.frustumCulled = beamGroup.frustumCulled = false;
  beamGroup.add(outerMesh, midMesh, coreMesh);
  e.beamGroup = beamGroup; e.beamCore = coreMesh; e.beamMid = midMesh; e.beamOuter = outerMesh;
}

function gzUpdateBeam(e, dt) {
  if (!e.beamGroup || !e.mesh || !e.mesh.userData || !e.mesh.userData.mouth) return;
  e.mesh.updateMatrixWorld(true);
  const mouthPos = new THREE.Vector3();
  e.mesh.userData.mouth.getWorldPosition(mouthPos);
  const targetPos = new THREE.Vector3(npc.x, 55, npc.z);
  const dir = targetPos.clone().sub(mouthPos);
  const len = dir.length() || 1;
  e.beamGroup.position.copy(mouthPos).add(targetPos).multiplyScalar(0.5);
  e.beamGroup.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  e.beamGroup.scale.set(1, len, 1);

  const def = window.ENTIDADES.godzilla;
  const p = 1 - Math.max(0, e.beamT) / def.ALIENTO_DURACION;
  const fadeIn = Math.min(1, p / 0.05);
  const fadeOut = p > 0.95 ? Math.max(0, (1 - p) / 0.05) : 1;
  const opacity = fadeIn * fadeOut * (0.85 + 0.15 * Math.sin(e.t * 25));
  e.beamCore.material.opacity = 0.95 * opacity;
  e.beamMid.material.opacity = 0.85 * opacity;
  e.beamOuter.material.opacity = 0.5 * opacity;
  const thick = 1 + 0.1 * Math.sin(e.t * 18);
  e.beamCore.scale.set(thick, 1, thick);
  e.beamMid.scale.set(thick, 1, thick);
  e.beamOuter.scale.set(thick, 1, thick);
}

function gzEndBeam(e) {
  if (!e.beamGroup) return;
  if (e.beamGroup.parent) e.beamGroup.parent.remove(e.beamGroup);
  gzDisposeTree(e.beamGroup);
  e.beamGroup = e.beamCore = e.beamMid = e.beamOuter = null;
}
// =====================================================================
//  ENTIDAD: GODZILLA (kaiju titán) — v3 (PARTE 2/2)
// =====================================================================
function gzChargeParticle(e) {
  if (!e.mesh || !e.mesh.userData || !e.mesh.userData.mouth) return;
  e.mesh.updateMatrixWorld(true);
  const mouthPos = new THREE.Vector3();
  e.mesh.userData.mouth.getWorldPosition(mouthPos);
  const m = new THREE.Mesh(
    sph(rnd(1.2, 2.5), 5),
    new THREE.MeshBasicMaterial({ color: 0x66f0ff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  const a = rnd(0, Math.PI * 2), el = rnd(-0.6, 0.8), dist = rnd(18, 35);
  const sx = mouthPos.x + Math.cos(a) * Math.cos(el) * dist;
  const sy = mouthPos.y + Math.sin(el) * dist;
  const sz = mouthPos.z + Math.sin(a) * Math.cos(el) * dist;
  m.position.set(sx, sy, sz);
  addFx(m, 0.5, (mesh, p) => {
    mesh.position.set(sx + (mouthPos.x - sx) * p, sy + (mouthPos.y - sy) * p, sz + (mouthPos.z - sz) * p);
    mesh.material.opacity = 0.9 * (1 - p * 0.3);
    mesh.scale.setScalar(1 - p * 0.6);
  });
}

function gzBeamImpactFX(e) {
  const ix = clamp(npc.x, -A + 20, A - 20), iz = clamp(npc.z, -A + 20, A - 20);
  ring(ix, iz, 55 + Math.sin(e.t * 20) * 10, 0x66f0ff);
  for (let i = 0; i < 4; i++) {
    const size = rnd(1.2, 2.4);
    const m = new THREE.Mesh(box(size, size, size), new THREE.MeshBasicMaterial({
      color: i % 2 ? 0x66f0ff : 0xffffff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false
    }));
    const a = rnd(0, Math.PI * 2), el = rnd(0.1, 0.8), spd = rnd(20, 42);
    m.position.set(ix + rnd(-5, 5), 55 + rnd(-5, 5), iz + rnd(-5, 5));
    const vx = Math.cos(a) * Math.cos(el) * spd, vy = Math.sin(el) * spd, vz = Math.sin(a) * Math.cos(el) * spd;
    const life = rnd(0.35, 0.6);
    let lastT = 0;
    addFx(m, life, (mesh, p) => {
      const t = p * life, dt = Math.max(0, Math.min(0.05, t - lastT));
      lastT = t;
      mesh.position.x = clamp(mesh.position.x + vx * dt, -A + 4, A - 4);
      mesh.position.y += vy * dt;
      mesh.position.z = clamp(mesh.position.z + vz * dt, -A + 4, A - 4);
      mesh.scale.setScalar(Math.max(0.1, 1 - p));
      mesh.material.opacity = 0.95 * (1 - p);
    });
  }
}

function gzEmergenceCracks(x, z, duration) {
  const grp = new THREE.Group();
  grp.position.set(x, 0.25, z);

  const holePts = [];
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const rad = rnd(18, 34);
    holePts.push(new THREE.Vector2(Math.cos(a) * rad, Math.sin(a) * rad));
  }
  const holeGeo = new THREE.ShapeGeometry(new THREE.Shape(holePts));
  holeGeo.rotateX(-Math.PI / 2);
  const holeMat = new THREE.MeshBasicMaterial({ color: 0x050505, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false });
  const holeMesh = new THREE.Mesh(holeGeo, holeMat);
  holeMesh.position.y = 0.08;
  grp.add(holeMesh);

  const segs = [];
  function addZigZagBranch(startX, startZ, baseAngle, length, thickness, depth, delay) {
    let curX = startX, curZ = startZ, ang = baseAngle;
    const steps = depth === 0 ? rnd(4, 6) : rnd(2, 3);
    const stepLen = length / steps;
    for (let s = 0; s < steps; s++) {
      ang += rnd(-0.65, 0.65);
      const nextX = curX + Math.cos(ang) * stepLen, nextZ = curZ + Math.sin(ang) * stepLen;
      const segLen = Math.hypot(nextX - curX, nextZ - curZ);
      const w = Math.max(0.9, thickness * (1 - s / (steps + 1.2)));
      const geo = new THREE.BoxGeometry(w, 0.16, segLen);
      geo.translate(0, 0, segLen * 0.5);
      const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x040404, transparent: true, opacity: 0, depthWrite: false }));
      mesh.position.set(curX, 0.14 + depth * 0.02, curZ);
      mesh.rotation.y = Math.PI / 2 - Math.atan2(nextZ - curZ, nextX - curX);
      mesh.scale.z = 0.05;
      grp.add(mesh);
      const segDelay = delay + s * 0.065;
      segs.push({ mesh, delay: segDelay, maxOp: depth === 0 ? 0.96 : 0.82 });
      if (depth < 2 && s >= 1 && Math.random() < 0.55) {
        addZigZagBranch(nextX, nextZ, ang + (Math.random() < 0.5 ? -1 : 1) * rnd(0.45, 0.95), length * rnd(0.35, 0.55), w * 0.72, depth + 1, segDelay + 0.08);
      }
      curX = nextX; curZ = nextZ;
    }
  }

  for (let i = 0; i < 9; i++) {
    const baseAng = (i / 9) * Math.PI * 2 + rnd(-0.28, 0.28);
    const startR = rnd(16, 30);
    addZigZagBranch(Math.cos(baseAng) * startR, Math.sin(baseAng) * startR, baseAng + rnd(-0.2, 0.2), rnd(58, 108), rnd(3.2, 5.4), 0, 0.06 + i * 0.045);
  }

  const totalLife = duration + 1.5;
  addFx(grp, totalLife, (_g, p) => {
    const totalTime = p * totalLife;
    const fade = totalTime > duration + 0.3 ? Math.max(0, 1 - (totalTime - (duration + 0.3)) / 1.2) : 1;
    const holeAppear = clamp(totalTime / 0.35, 0, 1);
    holeMat.opacity = 0.92 * holeAppear * fade;
    const hs = 0.25 + 0.75 * (holeAppear * holeAppear * (3 - 2 * holeAppear));
    holeMesh.scale.set(hs, 1, hs);
    for (const seg of segs) {
      const grow = totalTime - seg.delay <= 0 ? 0 : clamp((totalTime - seg.delay) * 4.5, 0, 1);
      seg.mesh.material.opacity = seg.maxOp * grow * fade;
      seg.mesh.scale.z = 0.05 + 0.95 * grow;
    }
  });
}

function gzPolvo(x, z, n, r, vida) {
  const g = new THREE.Group(), pf = [];
  const geo = new THREE.SphereGeometry(1, 7, 6);
  const mat = new THREE.MeshBasicMaterial({ color: 0x8f8a7e, transparent: true, opacity: 0.45, depthWrite: false });
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(geo, mat);
    pf.push({ m, a: (i / n) * Math.PI * 2 + rnd(-0.3, 0.3), v: rnd(18, 48), h: rnd(10, 26) });
    g.add(m);
  }
  addFx(g, vida, (_grp, p) => {
    for (const q of pf) {
      q.m.position.set(x + Math.cos(q.a) * q.v * p, 3 + q.h * p, z + Math.sin(q.a) * q.v * p);
      q.m.scale.setScalar(r * (0.45 + p * 1.15));
    }
    mat.opacity = 0.45 * (1 - p) * (1 - p);
  });
}

function gzPisadas(e, mov) {
  if (e.estado !== 'normal' || mov < 0.35) return;
  const paso = Math.floor((e.fasePaso + Math.PI / 2) / Math.PI);
  if (paso === e.pasoPrev) return;
  e.pasoPrev = paso;
  shake = Math.max(shake, 0.14 * mov);
  const lado = (paso % 2 ? 1 : -1) * 18;
  const fx = e.x + Math.cos(e.rot) * lado, fz = e.z - Math.sin(e.rot) * lado;
  gzPolvo(fx, fz, 3, 6, 0.75);
  gzFootprint(fx, fz, e.rot);
}

function gzFootprint(x, z, rot) {
  const def = window.ENTIDADES.godzilla;
  const fx = clamp(x, -A + 10, A - 10), fz = clamp(z, -A + 10, A - 10);
  const print = new THREE.Mesh(new THREE.CircleGeometry(9, 16), new THREE.MeshBasicMaterial({ color: 0x2a1a10, transparent: true, opacity: 0.55, depthWrite: false }));
  print.rotation.x = -Math.PI / 2; print.position.set(fx, 0.35, fz); print.rotation.z = rot;
  const grp = new THREE.Group();
  grp.position.set(fx, 0.36, fz); grp.rotation.y = rot; grp.add(print);
  for (const gx of [-3.5, 0, 3.5]) {
    const claw = new THREE.Mesh(new THREE.ConeGeometry(1.5, 4, 4), new THREE.MeshBasicMaterial({ color: 0x2a1a10, transparent: true, opacity: 0.55, depthWrite: false }));
    claw.position.set(gx, 0, 8); claw.rotation.x = Math.PI / 2; grp.add(claw);
  }
  addFx(grp, def.FOOTPRINT_LIFE, (g, p) => {
    const opacity = 0.55 * Math.pow(1 - p, 1.3);
    g.traverse(o => { if (o.material) o.material.opacity = opacity; });
  });
}

function gzStartDeath(e) {
  shake = Math.max(shake, 0.6);
  boom(e.x, 55, e.z, 90, 0x66f0ff, 0.6);
  ring(e.x, e.z, 120, 0x3aa7ff);
  gzPolvo(e.x, e.z, 16, 12, 1.3);
  if (e.mesh && e.mesh.userData) setSpikes(e, true, 1.5, 0.5);
}

function gzUpdateDeath(e, dt) {
  const def = window.ENTIDADES.godzilla, md = e.mesh ? e.mesh.userData : null;
  if (!md) return;
  if (e.te < 0.30) setSpikes(e, true, 1.8 * (0.6 + 0.4 * Math.sin(e.t * 25)), 0.5 + (e.te / 0.30) * 0.5);
  else if (e.te < 0.45) setSpikes(e, false, 0);
  if (e.te >= 0.30 && e.te < 1.30) {
    e.deathSpikeTimer -= dt;
    if (e.deathSpikeTimer <= 0 && e.deathSpikeIndex < md.spikes.length) {
      e.deathSpikeTimer = 0.055;
      gzDeathSpikeFly(e, md.spikes[e.deathSpikeIndex++]);
    }
  }
  if (!e.deathExploded && e.te >= 1.30) {
    e.deathExploded = true; shake = Math.max(shake, 1.0);
    boom(e.x, 20, e.z, 130, 0x66f0ff, 0.7); boom(e.x, 20, e.z, 90, 0xffffff, 0.55); boom(e.x, 20, e.z, 60, 0x3aa7ff, 0.65);
    ring(e.x, e.z, 160, 0x3aa7ff); ring(e.x, e.z, 110, 0xffffff);
    gzPolvo(e.x, e.z, 24, 18, 1.8);
    log('🏆 ¡Godzilla cae derrotado con una última descarga de energía!');
  }
  if (e.te >= 1.50 && e.te < 2.20) {
    e.deathPulseTimer -= dt;
    if (e.deathPulseTimer <= 0) {
      e.deathPulseTimer = 0.30;
      ring(e.x, e.z, 60 + Math.sin(e.te * 15) * 15, 0x3aa7ff);
      boom(e.x, 15, e.z, 30, 0x66f0ff, 0.35);
    }
  }
  gzAplicar(md, gzPose(e, def, 0, false, false, false), Math.min(1, dt * (e.te < 1.30 ? 12 : 8)), e);
  if (e.te >= def.MUERTE_T) {
    e.invulnerable = false; e.ignoradoPorColoso = false; e.estado = 'normal'; e.hp = 0;
    dropEnt(e);
  }
}

function gzDeathSpikeFly(e, spike) {
  if (!spike || !e.mesh) return;
  spike.visible = false;
  e.mesh.updateMatrixWorld(true);
  const wp = new THREE.Vector3(); spike.getWorldPosition(wp);
  const debris = new THREE.Mesh(cone(6, 17, 4), new THREE.MeshStandardMaterial({ color: 0x9fb4d9, emissive: 0x3aa7ff, emissiveIntensity: 1.4, flatShading: true, roughness: 0.9 }));
  debris.position.copy(wp); debris.rotation.set(rnd(0, 6.28), rnd(0, 6.28), rnd(0, 6.28));
  const dirLen = Math.hypot(wp.x - e.x, wp.z - e.z) || 1;
  const nx = (wp.x - e.x) / dirLen, nz = (wp.z - e.z) / dirLen;
  const speed = rnd(28, 52), vy = rnd(24, 42), spinX = rnd(-6, 6), spinZ = rnd(-6, 6), life = 2.0;
  let lastT = 0;
  addFx(debris, life, (mesh, p) => {
    const t = p * life, dt = Math.max(0, Math.min(0.05, t - lastT));
    lastT = t;
    mesh.position.x = clamp(mesh.position.x + nx * speed * dt, -A + 4, A - 4);
    mesh.position.y += vy * dt - 60 * t * dt;
    mesh.position.z = clamp(mesh.position.z + nz * speed * dt, -A + 4, A - 4);
    mesh.rotation.x += spinX * dt; mesh.rotation.z += spinZ * dt;
    mesh.scale.setScalar(Math.max(0.1, 1 - p * 0.7));
    mesh.material.emissiveIntensity = 1.4 * (1 - p);
  });
}

function gzDisposeTree(obj) {
  if (!obj) return;
  const geos = new Set(), mats = new Set();
  obj.traverse(o => {
    if (o.geometry) geos.add(o.geometry);
    if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => mats.add(m));
  });
  geos.forEach(g => g.dispose());
  mats.forEach(m => { if (m.map) m.map.dispose(); m.dispose(); });
}

function buildGodzilla() {
  const out = new THREE.Group(), g = new THREE.Group(), raiz = new THREE.Group();
  g.scale.setScalar(GZ_ESC); out.add(g); g.add(raiz);
  const c = 0x5c6470, d = 0x424954, belly = 0x767f8c, claw = 0xd8d2c5, dark = 0x2f353e, spikeCol = 0x9fb4d9;
  const spikes = [], tail = [];

  const pelvis = new THREE.Group(); pelvis.position.set(0, 34, 0); raiz.add(pelvis);
  pelvis.add(part(box(30, 12, 24), d, 0, 0, 0), part(box(26, 3, 20), c, 0, 6, 0));

  const crearPierna = x => {
    const leg = new THREE.Group(); leg.position.set(x, -2, 0);
    leg.add(part(box(15, 19, 19), d, 0, -9.5, 0), part(box(10, 12, 4), c, x < 0 ? 3 : -3, -9, 9));
    const knee = new THREE.Group(); knee.position.set(0, -18, 0);
    knee.add(part(sph(7.2, 6), c, 0, 0, 2), part(box(16, 17, 18), c, 0, -8.5, 0), part(box(8, 10, 2), d, 0, -8, 9.5), part(box(18, 6.5, 14), d, 0, -16, 5), part(box(16, 2, 11), c, 0, -14, 6));
    for (const gx of [-5.5, 0, 5.5]) knee.add(part(cone(2.1, 6, 4), claw, gx, -16, 13.5));
    knee.add(part(cone(1.4, 4, 4), claw, 0, -16, -3));
    leg.add(knee); pelvis.add(leg);
    return { leg, knee };
  };
  const pL = crearPierna(-12.5), pR = crearPierna(12.5);

  const torso = new THREE.Group(); torso.position.set(0, 5, 0); pelvis.add(torso);
  torso.add(part(box(34, 24, 28), c, 0, 12, 0), part(box(38, 22, 29), c, 0, 30, -1), part(box(25, 32, 8), belly, 0, 22, 11.5));
  for (let i = 0; i < 5; i++) torso.add(part(box(23, 2.6, 3), d, 0, 11 + i * 6, 15.2));
  torso.add(part(box(10, 9, 14), d, -18, 36, 0), part(box(10, 9, 14), d, 18, 36, 0));
  for (const sx of [-1, 1]) for (let i = 0; i < 4; i++) torso.add(part(box(3, 3, 4), dark, sx * 17, 22 + i * 6, -3));

  const crearBrazo = x => {
    const arm = new THREE.Group(); arm.position.set(x, 34, 4); torso.add(arm);
    arm.add(part(sph(8.5, 7), c, 0, 0, 0), part(box(10, 14, 10), d, 0, -7, 0), part(box(6, 10, 4), c, x < 0 ? 2 : -2, -7, 5));
    const fore = new THREE.Group(); fore.position.set(0, -13, 0); arm.add(fore);
    fore.add(part(sph(5, 6), d, 0, 0, 0), part(box(9, 13, 10), c, 0, -6.5, 2), part(box(5, 8, 2), d, 0, -6.5, 6));
    for (const gz of [-2, 2.5]) fore.add(part(cone(1.6, 5, 4), claw, x < 0 ? -4.5 : 4.5, -13.5, gz + 2));
    return { arm, fore };
  };
  const bL = crearBrazo(-22.5), bR = crearBrazo(22.5);

  const head = new THREE.Group(); head.position.set(0, 44, 9); torso.add(head);
  head.add(part(box(23, 16, 19), c, 0, 4, 0), part(box(10, 6, 14), d, 0, 13.5, -1), part(box(20, 2.5, 6), d, 0, 10.5, 4), part(box(16.5, 9.5, 19), c, 0, 2, 15.5), part(box(13, 7, 8), c, 0, 1.5, 24));
  head.add(part(box(2.2, 1.5, 1.5), 0x1a1612, -3, 4.8, 24.5), part(box(2.2, 1.5, 1.5), 0x1a1612, 3, 4.8, 24.5), part(box(12.5, 3.2, 14.5), 0xe6decb, 0, -2.8, 15.5));
  for (const dx of [-4.8, -3.2, -1.6, 0, 1.6, 3.2, 4.8]) head.add(part(cone(0.9, 3.4, 4), claw, dx, -4.5, 12 + (Math.abs(dx) > 3 ? 4 : 7)));
  for (const dx of [-2.4, 0, 2.4]) head.add(part(cone(0.75, 2.8, 4), claw, dx, -4.4, 21));
  const jaw = new THREE.Group(); jaw.position.set(0, -3.5, 6);
  jaw.add(part(box(14.5, 6.2, 16.5), d, 0, -2.2, 6.5), part(box(9, 1.4, 10), 0x7a2a2a, 0, 0.8, 8));
  for (const dx of [-3.4, -1.4, 1.4, 3.4]) { const t = part(cone(0.8, 2.4, 4), claw, dx, 1.2, 12); t.rotation.x = Math.PI; jaw.add(t); }
  head.add(jaw, glow(box(4.8, 3.2, 2), 0xffe14a, -6.8, 7.2, 9.8), glow(box(4.8, 3.2, 2), 0xffe14a, 6.8, 7.2, 9.8), part(box(1.6, 2.4, 2.2), 0x1a0d00, -6.8, 7.2, 10.2), part(box(1.6, 2.4, 2.2), 0x1a0d00, 6.8, 7.2, 10.2));
  const mouth = glow(sph(7.5, 9), 0x3aa7ff, 0, 1, 23); mouth.visible = false; head.add(mouth);
  const mouthLight = new THREE.PointLight(0x66f0ff, 0, 100, 2); mouthLight.position.set(0, 1, 24); head.add(mouthLight);
  head.add(part(cone(1.8, 4, 4), dark, -7.5, 10.5, 3), part(cone(1.8, 4, 4), dark, 7.5, 10.5, 3));

  const spikeSizes = [0.95, 1.15, 1.3, 1.25, 1.15, 1.05, 0.95, 0.85, 0.72];
  for (let i = 0; i < spikeSizes.length; i++) { const s = part(cone(6.2 * spikeSizes[i], 17 * spikeSizes[i], 4), spikeCol, 0, 45 - i * 5.5, -14.5 - i * 1.4); s.rotation.x = -0.45; spikes.push(s); torso.add(s); }
  for (let i = 0; i < 4; i++) { const s = part(cone(3.5, 8, 4), spikeCol, 0, 40 - i * 8, -17.5 - i * 1.4); s.rotation.x = -0.45; spikes.push(s); torso.add(s); }

  let prev = pelvis;
  const segLen = [20, 19, 17, 15, 13, 11, 9];
  for (let i = 0; i < segLen.length; i++) {
    const pivot = new THREE.Group();
    pivot.position.set(0, i === 0 ? -1 : 0, i === 0 ? -12 : -segLen[i - 1] + 2.5);
    const w = Math.max(4, 19 - i * 2.1), h = Math.max(4, 16 - i * 1.6);
    pivot.add(part(box(w, h, segLen[i]), i % 2 === 0 ? c : d, 0, 0, -segLen[i] * 0.5));
    if (i < 5) { const fin = part(cone(3.6 - i * 0.4, 9.5 - i * 1.0, 4), spikeCol, 0, h * 0.65, -segLen[i] * 0.5); fin.rotation.x = -0.5; spikes.push(fin); pivot.add(fin); }
    if (i < 3) { const finV = part(cone(2.4 - i * 0.3, 5.5 - i * 0.8, 4), d, 0, -h * 0.6, -segLen[i] * 0.5); finV.rotation.x = 0.6; pivot.add(finV); }
    if (i < 4) pivot.add(part(box(1.5, h * 0.6, segLen[i] * 0.6), d, w * 0.5 - 0.3, 0, -segLen[i] * 0.5), part(box(1.5, h * 0.6, segLen[i] * 0.6), d, -w * 0.5 + 0.3, 0, -segLen[i] * 0.5));
    prev.add(pivot); tail.push(pivot); prev = pivot;
  }
  tail[tail.length - 1].add(part(cone(3, 8, 6), d, 0, 0, -segLen[segLen.length - 1] - 3));

  out.userData = { h: 175, raiz, pelvis, torso, head, jaw, mouth, mouthLight, spikes, tail, legL: pL.leg, legR: pR.leg, kneeL: pL.knee, kneeR: pR.knee, armL: bL.arm, armR: bR.arm, foreL: bL.fore, foreR: bR.fore };
  return out;
}
