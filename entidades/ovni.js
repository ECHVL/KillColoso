// =====================================================================
//  ENTIDAD: OVNI (v3 — diseño de platillo realista, entrada suave
//  en línea recta, salida vertical con compresión, marciano animado,
//  15 s activos entre primer y último ataque)
// =====================================================================
window.ENTIDADES = window.ENTIDADES || {};

const OV_ENTRADA_T    = 2.4;
const OV_SALIDA_T     = 2.2;
const OV_HOVER_Y      = 138;
const OV_DIST_ATTACK  = 90;
const OV_DURACION     = 15;

window.ENTIDADES.ovni = {
  nombre: 'OVNI',
  alias: [
    'ovni', 'alien', 'alienigena', 'platillo volador', 'ufo',
    'nave alien', 'extraterrestre', 'marciano'
  ],
  descripcion: 'nave aérea intocable 15 s; entra volando, dispara láser celeste 100 DMG/0.7 s y sale volando',
  tipo: 'unidad', volador: true, sinEtiqueta: true,
  hp: 999999, dmg: 0, rate: 0.7, rng: 999, spd: 26, r: 24,
  DURACION: OV_DURACION, DANO_LASER: 100,
  build: buildOvni,

  init(e){
    e.estado = 'entrando';
    e.invulnerable = true;
    e.ignoradoPorColoso = true;
    e.te = 0;
    e.cd = 0.7;
    e.yBase = OV_HOVER_Y;

    e.lifeLeft = OV_DURACION;
    e.vidaIniciada = false;
    e.saliendo = false;

    // Punto de entrada: en el borde opuesto al Coloso, alineado con la arena
    // pero con un pequeño offset lateral para que la entrada no sea perfectamente radial
    const dirAlColoso = Math.atan2(npc.x - e.x, npc.z - e.z);
    const angEntrada  = dirAlColoso + Math.PI + rnd(-0.35, 0.35);
    const distEntrada = A + 120;
    e.startX = e.x + Math.sin(angEntrada) * distEntrada;
    e.startZ = e.z + Math.cos(angEntrada) * distEntrada;
    e.startY = OV_HOVER_Y + rnd(10, 25);

    e.x = e.startX;
    e.z = e.startZ;
    e.mesh.position.set(e.x, e.startY, e.z);

    // Dirección de avance = de start a destino cercano al Coloso
    e.entryTargetX = npc.x + Math.cos(angEntrada + Math.PI) * 70;
    e.entryTargetZ = npc.z + Math.sin(angEntrada + Math.PI) * 70;

    // El yaw de la nave queda FIJO hacia su destino durante toda la entrada
    e.rot = Math.atan2(e.entryTargetX - e.startX, e.entryTargetZ - e.startZ);
    e.spin = 0;             // giro interno del platillo (no del yaw)
    e.entryPitch = 0;       // pitch visual
    e.marcianoT = 0;

    // Acción aleatoria del marciano
    const acciones = ['saludar', 'bailar', 'asustar', 'mirar', 'operar', 'burlarse', 'esconderse'];
    e.accionMarciano = acciones[Math.floor(Math.random() * acciones.length)];

    // Efecto de aparición lejano (destello mínimo)
    ring(e.startX, e.startZ, 120, 0x66f0ff);
    log('🛸 ¡OVNI detectado aproximándose!');
  },

  update(e, dt){
    const def = this;
    const ud = e.mesh.userData;
    e.busy = true;

    // ================== 1) ENTRADA HORIZONTAL SUAVE ==================
    if(e.estado === 'entrando'){
      e.te += dt;
      e.invulnerable = true;
      e.ignoradoPorColoso = true;

      const p = clamp(e.te / OV_ENTRADA_T, 0, 1);
      // easeOutCubic: arranca con velocidad, frena de forma continua
      const ease = 1 - Math.pow(1 - p, 3);

      // Posición horizontal: interpolación directa entre start y target
      e.x = e.startX + (e.entryTargetX - e.startX) * ease;
      e.z = e.startZ + (e.entryTargetZ - e.startZ) * ease;

      // Velocidad real (derivada) para calcular el pitch de avance
      // d/dt ease = 3 * (1-p)^2 * (1/OV_ENTRADA_T)  → con p ya en [0,1]
      const velEase = 3 * Math.pow(1 - p, 2);
      // Pitch: se inclina hacia adelante al inicio y se endereza al llegar
      const targetPitch = 0.18 * velEase;
      e.entryPitch += (targetPitch - e.entryPitch) * Math.min(1, dt * 6);

      // Altura: leve vibración + descenso suave desde startY a OV_HOVER_Y
      const yTarget = OV_HOVER_Y + Math.sin(e.t * 3.5) * 4;
      e.mesh.position.y = e.startY + (yTarget - e.startY) * ease;

      // Aplicar posición y pitch al mesh
      e.mesh.position.x = e.x;
      e.mesh.position.z = e.z;
      e.mesh.rotation.y = e.rot;         // yaw fijo hacia el destino
      if(ud.raiz){
        // pitch hacia adelante (eje X local) + balanceo sutil del motor
        ud.raiz.rotation.x = e.entryPitch;
        ud.raiz.rotation.z = Math.sin(e.t * 2.4) * 0.03 * (1 - ease);
      }

      // Giro interno del platillo (no cambia el yaw)
      e.spin += dt * (1.2 + velEase * 0.8);

      // Estela de partículas detrás (sale del lado opuesto al avance)
      if(Math.random() < dt * 22){
        const tx = e.x - Math.sin(e.rot) * 22;
        const tz = e.z - Math.cos(e.rot) * 22;
        const m = new THREE.Mesh(
          sph(2.0, 5),
          new THREE.MeshBasicMaterial({color: 0x7ef9ff, transparent: true, opacity: 0.6})
        );
        m.position.set(tx + rnd(-2, 2), e.mesh.position.y + rnd(-3, 3), tz + rnd(-2, 2));
        addFx(m, 0.55, (mesh, pp) => {
          mesh.scale.setScalar(1 - pp * 0.7);
          mesh.material.opacity = 0.6 * (1 - pp);
        });
      }

      ovniAnimarMarciano(e, ud, dt);
      ovniAnimarLuces(e, ud, dt);

      if(e.te >= OV_ENTRADA_T){
        e.estado = 'activo';
        e.te = 0;
        e.invulnerable = false;
        e.ignoradoPorColoso = false;
        e.entryPitch = 0;
        if(ud.raiz) ud.raiz.rotation.x = 0;
        ring(e.x, e.z, 60, 0x66f0ff);
        log('🛸 ¡OVNI en posición!');
      }
      return;
    }

    // ================== 2) SALIDA VERTICAL ==================
    if(e.estado === 'saliendo'){
      e.te += dt;
      e.invulnerable = true;
      e.ignoradoPorColoso = true;

      const p = clamp(e.te / OV_SALIDA_T, 0, 1);
      // easeInQuad: arranca despacio y acelera
      const ease = p * p;

      // Altura ascendente
      const yTarget = 520;
      e.mesh.position.y = OV_HOVER_Y + (yTarget - OV_HOVER_Y) * ease;

      // Micro vibración horizontal mientras sube
      e.mesh.position.x = e.x + Math.sin(e.te * 30) * 0.4 * (1 - p);
      e.mesh.position.z = e.z + Math.cos(e.te * 33) * 0.4 * (1 - p);

      // Inclinación hacia atrás mirando al cielo
      if(ud.raiz){
        ud.raiz.rotation.x = -ease * 0.30;
        ud.raiz.rotation.z = Math.sin(e.t * 6) * 0.02 * (1 - p);
      }

      // Estela ascendente
      if(Math.random() < dt * 32){
        const m = new THREE.Mesh(
          sph(2.4, 5),
          new THREE.MeshBasicMaterial({color: 0x66f0ff, transparent: true, opacity: 0.75})
        );
        m.position.set(e.x + rnd(-6, 6), e.mesh.position.y - 8, e.z + rnd(-6, 6));
        addFx(m, 0.6, (mesh, pp) => {
          mesh.scale.setScalar(1 - pp * 0.75);
          mesh.material.opacity = 0.75 * (1 - pp);
        });
      }

      ovniAnimarMarciano(e, ud, dt);
      ovniAnimarLuces(e, ud, dt);

      if(e.te >= OV_SALIDA_T){
        boom(e.x, e.mesh.position.y, e.z, 55, 0x66f0ff, 0.5);
        ring(e.x, e.z, 90, 0x66f0ff);
        log('🛸 El OVNI se retiró tras 15 segundos.');
        dropEnt(e);
      }
      return;
    }

    // ================== 3) ACTIVO: COMBATE ==================
    if(e.estado === 'activo'){
      if(e.vidaIniciada){
        e.lifeLeft -= dt;
        if(e.lifeLeft <= 0 && !e.saliendo){
          e.saliendo = true;
          e.estado = 'saliendo';
          e.te = 0;
          ring(e.x, e.z, 80, 0x66f0ff);
          boom(e.x, e.mesh.position.y, e.z, 30, 0xb8fcff, 0.3);
          log('⬆️ El OVNI inicia su ascenso vertical...');
          return;
        }
      }

      // Giro interno del platillo (visual)
      e.spin += dt * 1.4;
      // Yaw suave hacia el Coloso (giro del platillo entero en horizontal)
      const dirNpc = Math.atan2(npc.x - e.x, npc.z - e.z);
      let diff = dirNpc - e.rot;
      while(diff > Math.PI) diff -= Math.PI * 2;
      while(diff < -Math.PI) diff += Math.PI * 2;
      e.rot += clamp(diff, -2.2 * dt, 2.2 * dt);
      e.mesh.rotation.y = e.rot;

      // Hover con doble frecuencia para que no sea monótono
      const hoverY = OV_HOVER_Y + Math.sin(e.t * 4) * 6 + Math.sin(e.t * 2.3 + 1.1) * 3;
      e.mesh.position.y = hoverY;
      e.mesh.position.x = e.x;
      e.mesh.position.z = e.z;

      if(ud.raiz){
        // Balanceo idle del platillo
        ud.raiz.rotation.z = Math.sin(e.t * 1.8) * 0.04;
        ud.raiz.rotation.x = Math.sin(e.t * 1.4 + 0.7) * 0.03;
      }

      if(!npc.dead){
        const dx = npc.x - e.x, dz = npc.z - e.z, d = Math.hypot(dx, dz);
        if(d > OV_DIST_ATTACK){
          e.x += dx / d * e.spd * dt;
          e.z += dz / d * e.spd * dt;
        }

        if(e.cd <= 0){
          e.cd = this.rate;
          e.atk = 0.2;

          if(!e.vidaIniciada){
            e.vidaIniciada = true;
            e.lifeLeft = OV_DURACION;
            log('⚡ ¡El OVNI comienza su ataque!');
          }

          // Rayo celeste con núcleo blanco
          beam(e.x, hoverY - 10, e.z, npc.x, 58, npc.z, 0x4df0ff, 5.5, 0.28);
          beam(e.x, hoverY - 10, e.z, npc.x, 58, npc.z, 0xffffff, 2, 0.26);
          boom(npc.x, 58, npc.z, 22, 0x66f0ff, 0.25);
          boom(npc.x, 58, npc.z, 14, 0xffffff, 0.18);
          ring(npc.x, npc.z, 28, 0x7ef9ff);
          shake = Math.max(shake, 0.15);

          // Chispas verticales saliendo del emisor
          for(let i = 0; i < 4; i++){
            const m = new THREE.Mesh(
              box(1.6, 6, 1.6),
              new THREE.MeshBasicMaterial({color: 0xb8fcff, transparent: true, opacity: 0.9})
            );
            const a = rnd(0, Math.PI * 2), r = rnd(4, 12);
            m.position.set(e.x + Math.cos(a) * r, hoverY - 10, e.z + Math.sin(a) * r);
            m.rotation.x = Math.PI / 2;
            addFx(m, 0.28, (mesh, pp) => {
              mesh.position.y -= pp * 12;
              mesh.material.opacity = 0.9 * (1 - pp);
            });
          }

          hurtNpc(this.DANO_LASER);
        }
      }
    }

    ovniAnimarMarciano(e, ud, dt);
    ovniAnimarLuces(e, ud, dt);
  },

  info(e){
    if(e.estado === 'entrando') return 'entrando (' + Math.max(0, OV_ENTRADA_T - e.te).toFixed(1) + ' s)';
    if(e.estado === 'saliendo') return 'saliendo (' + Math.max(0, OV_SALIDA_T - e.te).toFixed(1) + ' s)';
    if(!e.vidaIniciada) return 'aproximándose...';
    return 'se va en ' + Math.max(0, e.lifeLeft).toFixed(1) + ' s';
  }
};

// =====================================================================
//  ANIMACIONES DEL MARCIANO
// =====================================================================
function ovniAnimarMarciano(e, ud, dt){
  if(!ud || !ud.marciano) return;
  const t = e.t;
  e.marcianoT += dt;

  // El marciano siempre mira hacia la cámara/jugador
  if(ud.marcianoRaiz){
    const camYawWorld = Math.atan2(camera.position.x - e.x, camera.position.z - e.z);
    let rel = camYawWorld - e.rot;
    while(rel > Math.PI) rel -= Math.PI * 2;
    while(rel < -Math.PI) rel += Math.PI * 2;
    ud.marcianoRaiz.rotation.y += (rel - ud.marcianoRaiz.rotation.y) * Math.min(1, dt * 8);
  }

  // Reset base para la acción
  const baseY = 2.5;
  if(ud.marcianoRaiz) ud.marcianoRaiz.position.set(0, baseY, 0);
  if(ud.marcianoCabeza) ud.marcianoCabeza.rotation.set(0, 0, 0);
  if(ud.marcianoBrazos){
    ud.marcianoBrazos[0].rotation.set(0, 0, 0);
    ud.marcianoBrazos[1].rotation.set(0, 0, 0);
  }
  if(ud.marcianoAntenas){
    ud.marcianoAntenas[0].rotation.set(0, 0, 0);
    ud.marcianoAntenas[1].rotation.set(0, 0, 0);
  }

  switch(e.accionMarciano){
    case 'saludar':
      if(ud.marcianoBrazos){
        ud.marcianoBrazos[1].rotation.z = -1.4 + Math.sin(t * 8) * 0.6;
        ud.marcianoBrazos[1].rotation.x = -0.3;
      }
      if(ud.marcianoCabeza){
        ud.marcianoCabeza.rotation.z = Math.sin(t * 5) * 0.15;
        ud.marcianoCabeza.rotation.x = 0.05;
      }
      break;

    case 'bailar':
      if(ud.marcianoRaiz){
        ud.marcianoRaiz.position.y = baseY + Math.abs(Math.sin(t * 6)) * 2.5;
        ud.marcianoRaiz.rotation.z = Math.sin(t * 6) * 0.35;
      }
      if(ud.marcianoBrazos){
        ud.marcianoBrazos[0].rotation.x = Math.sin(t * 6) * 0.8 - 0.4;
        ud.marcianoBrazos[1].rotation.x = -Math.sin(t * 6) * 0.8 - 0.4;
        ud.marcianoBrazos[0].rotation.z = Math.cos(t * 6) * 0.5;
        ud.marcianoBrazos[1].rotation.z = -Math.cos(t * 6) * 0.5;
      }
      if(ud.marcianoAntenas){
        ud.marcianoAntenas[0].rotation.z = Math.sin(t * 12) * 0.5;
        ud.marcianoAntenas[1].rotation.z = -Math.sin(t * 12) * 0.5;
      }
      break;

    case 'asustar':
      if(ud.marcianoRaiz) ud.marcianoRaiz.position.z = -Math.sin(t * 8) * 0.4;
      if(ud.marcianoBrazos){
        ud.marcianoBrazos[0].rotation.x = -2.2;
        ud.marcianoBrazos[0].rotation.z = 0.6;
        ud.marcianoBrazos[1].rotation.x = -2.2;
        ud.marcianoBrazos[1].rotation.z = -0.6;
      }
      if(ud.marcianoCabeza){
        ud.marcianoCabeza.rotation.x = Math.sin(t * 12) * 0.1 + 0.1;
        ud.marcianoCabeza.rotation.z = Math.sin(t * 20) * 0.05;
      }
      if(ud.marcianoAntenas){
        ud.marcianoAntenas[0].rotation.z = Math.sin(t * 25) * 0.7;
        ud.marcianoAntenas[1].rotation.z = -Math.sin(t * 25) * 0.7;
      }
      break;

    case 'mirar':
      if(ud.marcianoCabeza){
        ud.marcianoCabeza.rotation.y = Math.sin(t * 0.8) * 0.3;
        ud.marcianoCabeza.rotation.z = Math.sin(t * 1.4) * 0.15;
        ud.marcianoCabeza.rotation.x = 0.05 + Math.sin(t * 0.6) * 0.05;
      }
      break;

    case 'operar':
      if(ud.marcianoBrazos){
        ud.marcianoBrazos[0].rotation.x = -1.2 + Math.sin(t * 14) * 0.15;
        ud.marcianoBrazos[1].rotation.x = -1.2 + Math.cos(t * 14) * 0.15;
        ud.marcianoBrazos[0].rotation.z = 0.3;
        ud.marcianoBrazos[1].rotation.z = -0.3;
      }
      if(ud.marcianoCabeza){
        ud.marcianoCabeza.rotation.x = 0.25;
        ud.marcianoCabeza.rotation.y = Math.sin(t * 2) * 0.2;
      }
      break;

    case 'burlarse':
      if(ud.marcianoRaiz) ud.marcianoRaiz.position.y = baseY + Math.abs(Math.sin(t * 12)) * 1.8;
      if(ud.marcianoCabeza) ud.marcianoCabeza.rotation.x = -0.35 + Math.sin(t * 12) * 0.1;
      if(ud.marcianoBrazos){
        ud.marcianoBrazos[0].rotation.x = Math.sin(t * 12) * 0.3;
        ud.marcianoBrazos[1].rotation.x = -Math.sin(t * 12) * 0.3;
      }
      break;

    case 'esconderse':
      if(ud.marcianoRaiz) ud.marcianoRaiz.position.y = baseY - 2.0;
      if(ud.marcianoCabeza) ud.marcianoCabeza.rotation.x = 0.15 + Math.sin(t * 3) * 0.1;
      break;
  }
}

// =====================================================================
//  LUCES DEL OVNI
// =====================================================================
function ovniAnimarLuces(e, ud, dt){
  if(!ud) return;
  const t = e.t;
  if(ud.luzCentral) ud.luzCentral.material.emissiveIntensity = 1.0 + Math.sin(t * 4) * 0.4;
  if(ud.ring) ud.ring.rotation.z += dt * 3;
  if(ud.luces){
    for(let i = 0; i < ud.luces.length; i++){
      const phase = t * 6 + i * 0.8;
      ud.luces[i].material.emissiveIntensity = Math.sin(phase) > 0.3 ? 1.6 : 0.3;
    }
  }
  if(ud.motorGlow){
    const base = e.estado === 'saliendo' ? 1.2 : 0.9;
    ud.motorGlow.material.emissiveIntensity = base + Math.sin(t * 20) * 0.3;
  }
  if(ud.faros){
    for(const f of ud.faros){
      f.material.emissiveIntensity = 0.8 + Math.sin(t * 5) * 0.2;
    }
  }
}

// =====================================================================
//  MODELO DEL OVNI (v3 — diseño de platillo realista)
// =====================================================================
function buildOvni(){
  const g = new THREE.Group();
  const raiz = new THREE.Group();
  g.add(raiz);

  // Paleta de metales
  const metalClaro  = 0xa9b6c7;
  const metalMedio  = 0x8a98ac;
  const metalOscuro = 0x5c6879;
  const metalProf   = 0x3e4657;
  const vidrioCol   = 0x2a3f57;

  // ============ CASCO SUPERIOR ABOMBADO ============
  // Bóveda que da volumen al platillo (no una simple caja plana)
  const cascoSup = new THREE.Mesh(
    new THREE.SphereGeometry(24, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.42),
    new THREE.MeshStandardMaterial({
      color: metalClaro, metalness: 0.55, roughness: 0.45, flatShading: true
    })
  );
  cascoSup.scale.y = 0.55;
  cascoSup.position.y = 0.5;
  raiz.add(cascoSup);

  // ============ CUERPO PRINCIPAL DEL PLATILLO ============
  // Faldón ancho (sección principal)
  raiz.add(part(cyl(30, 40, 6, 24), metalMedio, 0, -2.5, 0));
  // Sección media (más gruesa)
  raiz.add(part(cyl(24, 34, 5, 24), metalClaro, 0, -6.5, 0));
  // Sección inferior (se estrecha hacia el emisor)
  raiz.add(part(cyl(10, 22, 4, 20), metalOscuro, 0, -11, 0));

  // Borde del faldón: aro toroidal exterior que da el característico "filo"
  const aroExterior = new THREE.Mesh(
    new THREE.TorusGeometry(39, 1.3, 8, 32),
    new THREE.MeshStandardMaterial({color: metalProf, metalness: 0.7, roughness: 0.35})
  );
  aroExterior.rotation.x = Math.PI / 2;
  aroExterior.position.y = -3.5;
  raiz.add(aroExterior);

  // Segundo aro (interior, más delgado)
  const aroInterior = new THREE.Mesh(
    new THREE.TorusGeometry(31, 0.9, 6, 28),
    new THREE.MeshStandardMaterial({color: metalProf, metalness: 0.7, roughness: 0.4})
  );
  aroInterior.rotation.x = Math.PI / 2;
  aroInterior.position.y = -6.8;
  raiz.add(aroInterior);

  // ============ CÚPULA DE CRISTAL ============
  // Base de la cabina (disco oscuro interior para ver al marciano)
  raiz.add(part(cyl(13, 14, 2.2, 18), vidrioCol, 0, 3.2, 0));

  // Cúpula translúcida grande
  const cupula = new THREE.Mesh(
    new THREE.SphereGeometry(14, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
    new THREE.MeshStandardMaterial({
      color: 0x6df3ff, emissive: 0x2a8a9e, emissiveIntensity: 0.55,
      transparent: true, opacity: 0.42, roughness: 0.12, metalness: 0.05
    })
  );
  cupula.position.y = 3.6;
  cupula.scale.y = 0.95;
  raiz.add(cupula);

  // Aro metálico de sujeción de la cúpula
  const aroCupula = new THREE.Mesh(
    new THREE.TorusGeometry(14, 1.0, 8, 24),
    new THREE.MeshStandardMaterial({color: metalProf, metalness: 0.7, roughness: 0.35})
  );
  aroCupula.rotation.x = Math.PI / 2;
  aroCupula.position.y = 3.4;
  raiz.add(aroCupula);

  // Anillo superior de la cúpula (detalle)
  const aroCupulaSup = new THREE.Mesh(
    new THREE.TorusGeometry(9, 0.6, 6, 20),
    new THREE.MeshStandardMaterial({color: metalClaro, metalness: 0.6, roughness: 0.4})
  );
  aroCupulaSup.rotation.x = Math.PI / 2;
  aroCupulaSup.position.y = 10.5;
  raiz.add(aroCupulaSup);

  // ============ LUCES DE COLORES ============
  const luces = [];
  const coloresLuces = [0xff2222, 0x22ff55, 0xffffff, 0xff2222, 0x22ff55, 0xffffff, 0xff2222, 0x22ff55, 0xffffff, 0xff2222];
  for(let i = 0; i < 10; i++){
    const a = (i / 10) * Math.PI * 2;
    const x = Math.cos(a) * 33;
    const z = Math.sin(a) * 33;
    const col = coloresLuces[i];
    // Carcasa metálica + luz emisiva
    raiz.add(part(cyl(2.6, 2.8, 1.2, 8), metalProf, x, -1.5, z));
    const luz = glow(sph(1.9, 8), col, x, -0.7, z);
    raiz.add(luz);
    luces.push(luz);
  }

  // ============ FAROS DELANTEROS (blancos) ============
  const faros = [];
  for(let i = 0; i < 3; i++){
    const a = (i - 1) * 0.35;
    const fx = Math.sin(a) * 26;
    const fz = Math.cos(a) * 36;
    raiz.add(part(box(3.6, 1.6, 1.4), metalProf, fx, 0.5, fz));
    const faro = glow(box(2.6, 1.0, 1.0), 0xffffff, fx, 0.5, fz + 0.6);
    raiz.add(faro);
    faros.push(faro);
  }

  // ============ LUCES TRASERAS (rojas) ============
  for(let i = 0; i < 3; i++){
    const a = (i - 1) * 0.35;
    const fx = Math.sin(a) * 26;
    const fz = -Math.cos(a) * 36;
    raiz.add(part(box(3.0, 1.4, 1.2), metalProf, fx, 0.5, fz));
    raiz.add(glow(box(2.0, 0.9, 0.8), 0xff3b30, fx, 0.5, fz - 0.6));
  }

  // ============ ANILLOS GIRATORIOS ============
  const ringMesh = new THREE.Mesh(
    new THREE.TorusGeometry(28, 1.4, 8, 32),
    new THREE.MeshBasicMaterial({color: 0x7ef9ff})
  );
  ringMesh.rotation.x = Math.PI / 2;
  ringMesh.position.y = -8.5;
  raiz.add(ringMesh);

  const ringMesh2 = new THREE.Mesh(
    new THREE.TorusGeometry(18, 0.7, 6, 24),
    new THREE.MeshBasicMaterial({color: 0xb8fcff, transparent: true, opacity: 0.75})
  );
  ringMesh2.rotation.x = Math.PI / 2;
  ringMesh2.position.y = -9;
  raiz.add(ringMesh2);

  // ============ EMISOR INFERIOR ============
  const motorGlow = glow(sph(8, 12), 0x4df0ff, 0, -12, 0);
  raiz.add(motorGlow);
  raiz.add(part(cyl(7.5, 9.5, 3, 16), metalProf, 0, -12, 0));
  const aroMotor = new THREE.Mesh(
    new THREE.TorusGeometry(8.5, 0.7, 6, 20),
    new THREE.MeshBasicMaterial({color: 0x7ef9ff})
  );
  aroMotor.rotation.x = Math.PI / 2;
  aroMotor.position.y = -13;
  raiz.add(aroMotor);

  // ============ LUZ CENTRAL SUPERIOR ============
  const luzCentral = glow(sph(2.6, 8), 0xff2a2a, 0, 15.5, 0);
  raiz.add(luzCentral);
  raiz.add(part(cyl(1.4, 2.2, 1.6, 8), metalProf, 0, 14.5, 0));

  // ============ PANELES / DETALLES ============
  for(let i = 0; i < 12; i++){
    const a = (i / 12) * Math.PI * 2;
    const rx = Math.cos(a) * 25;
    const rz = Math.sin(a) * 25;
    const panel = part(box(6, 0.8, 2.2), metalProf, rx, 0.8, rz);
    panel.rotation.y = -a;
    raiz.add(panel);
  }

  // Antenas con luces
  raiz.add(part(cyl(0.5, 0.5, 6, 6), metalProf, 0, 17, 5));
  raiz.add(glow(sph(1.0, 6), 0xff2a2a, 0, 20, 5));
  raiz.add(part(cyl(0.5, 0.5, 5.5, 6), metalProf, 0, 17, -5));
  raiz.add(glow(sph(1.0, 6), 0x22ff55, 0, 19.8, -5));

  // Propulsores laterales (4)
  for(let i = 0; i < 4; i++){
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const px = Math.cos(a) * 33;
    const pz = Math.sin(a) * 33;
    raiz.add(part(cyl(2.4, 3.0, 3, 8), metalProf, px, -6.5, pz));
    raiz.add(glow(sph(2.0, 6), 0x66f0ff, px, -8.2, pz));
  }

  // ============ MARCIANO ============
  const marciano = buildMarciano();
  marciano.position.set(0, 4, 0);
  marciano.scale.setScalar(0.85);
  raiz.add(marciano);

  g.userData = {
    h: 145,
    raiz,
    ring: ringMesh,
    ring2: ringMesh2,
    luzCentral,
    motorGlow,
    aroMotor,
    aroExterior,
    cupula,
    luces,
    faros,
    marciano,
    marcianoRaiz: marciano.userData.raiz,
    marcianoCabeza: marciano.userData.cabeza,
    marcianoBrazos: marciano.userData.brazos,
    marcianoAntenas: marciano.userData.antenas
  };
  return g;
}

// =====================================================================
//  MODELO DEL MARCIANO
// =====================================================================
function buildMarciano(){
  const m = new THREE.Group();
  const raiz = new THREE.Group();
  m.add(raiz);

  const verde = 0x7ed957;
  const verdeOscuro = 0x4a9c2e;
  const blancoOjos = 0xffffff;
  const negro = 0x0a0a0a;

  const cabeza = new THREE.Group();
  cabeza.position.set(0, 5.2, 0);
  raiz.add(cabeza);

  const craneo = part(sph(3.6, 12), verde, 0, 0, 0);
  craneo.scale.set(1.15, 1.0, 1.1);
  cabeza.add(craneo);

  const ojoL = part(sph(1.4, 8), negro, -1.5, 0.2, 2.6);
  ojoL.scale.set(1.1, 1.3, 0.6);
  const ojoR = part(sph(1.4, 8), negro, 1.5, 0.2, 2.6);
  ojoR.scale.set(1.1, 1.3, 0.6);
  cabeza.add(ojoL, ojoR);
  cabeza.add(glow(sph(0.55, 6), blancoOjos, -1.5, 0.5, 3.5));
  cabeza.add(glow(sph(0.55, 6), blancoOjos, 1.5, 0.5, 3.5));
  cabeza.add(part(box(1.4, 0.5, 0.5), negro, 0, -1.5, 3.1));

  const antL = new THREE.Group();
  antL.position.set(-1.2, 3.2, 0);
  antL.add(part(cyl(0.3, 0.3, 3, 5), verde, 0, 1.5, 0));
  antL.add(glow(sph(0.75, 6), 0xffee55, 0, 3.3, 0));
  cabeza.add(antL);
  const antR = new THREE.Group();
  antR.position.set(1.2, 3.2, 0);
  antR.add(part(cyl(0.3, 0.3, 3, 5), verde, 0, 1.5, 0));
  antR.add(glow(sph(0.75, 6), 0xffee55, 0, 3.3, 0));
  cabeza.add(antR);
  antL.rotation.z = 0.15;
  antR.rotation.z = -0.15;

  raiz.add(part(cyl(0.8, 1.0, 1.2, 8), verde, 0, 2.2, 0));
  raiz.add(part(cyl(2.0, 2.5, 3.2, 10), verde, 0, 0.2, 0));
  raiz.add(part(cyl(2.55, 2.6, 0.5, 10), 0x444444, 0, -0.6, 0));

  const brazoL = new THREE.Group();
  brazoL.position.set(-2.5, 1.2, 0);
  brazoL.add(part(cyl(0.55, 0.55, 2.2, 6), verde, 0, -1.1, 0));
  brazoL.add(part(sph(0.7, 6), verdeOscuro, 0, -2.5, 0));
  raiz.add(brazoL);
  const brazoR = new THREE.Group();
  brazoR.position.set(2.5, 1.2, 0);
  brazoR.add(part(cyl(0.55, 0.55, 2.2, 6), verde, 0, -1.1, 0));
  brazoR.add(part(sph(0.7, 6), verdeOscuro, 0, -2.5, 0));
  raiz.add(brazoR);

  m.userData = {
    raiz,
    cabeza,
    brazos: [brazoL, brazoR],
    antenas: [antL, antR]
  };
  return m;
}