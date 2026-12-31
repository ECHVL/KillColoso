// =====================================================================
//  DESASTRE: TORNADO (tornado.js) — v2
//  • Rediseño más grande (~210 alto × ~70 diámetro) con embudo helicoidal
//    irregular, núcleo oscuro interior, base con faldón de polvo y punta
//    tipo hongo.
//  • Rotación por capa con velocidades distintas (efecto tornillo real) +
//    wobble helicoidal + ensanchamiento pulsante + cabeceo hacia la marcha.
//  • Formación vertical desde el suelo y desaparición en dos fases.
//  • Estela de polvo continua + chispas al arrastrar al Coloso.
//  • Comportamiento y daño intactos: arrastra SOLO al Coloso y quita
//    70 HP/s durante 10 s (700 total).
//  • No necesita cambios en game.js ni en interprete.js.
// =====================================================================
window.ENTIDADES = window.ENTIDADES || {};

const TORNADO_DUR = 10.0;
const TORNADO_SPAWN_T = 0.85;      // formación más teatral
const TORNADO_FADE_T = 1.1;        // desaparición más suave
const TORNADO_SPD = 88;
const TORNADO_DMG_TICK = 70;

window.ENTIDADES.tornado = {
  nombre: 'Tornado',
  alias: [
    'tornado', 'ciclón', 'ciclon', 'huracan', 'huracán',
    'torbellino', 'remolino', 'twister', 'ventisca'
  ],
  descripcion: 'aparece sobre El Coloso y lo arrastra aleatoriamente 10 s (70 dmg/s = 700 total)',
  tipo: 'desastre',
  invulnerable: true,
  ignoradoPorColoso: true,
  fijo: true,
  sinEtiqueta: true,
  hp: 1,
  dmg: 0,
  build: buildTornado,

  init(e){
    e.x = npc.x;
    e.z = npc.z;
    e.mesh.position.set(e.x, 0, e.z);

    e.tVida = 0;
    e.dmgTick = 1.0;
    e.invulnerable = true;
    e.ignoradoPorColoso = true;

    e.targetX = rnd(-A + 42, A - 42);
    e.targetZ = rnd(-A + 42, A - 42);
    e.dirTimer = 1.6;
    e.dirX = 0; e.dirZ = 0;

    e.polvoCd = 0;
    e.polvoT = 0;
    e.succionCd = 0;

    const ud = e.mesh.userData;
    if(ud && ud.embudo){
      ud.embudo.scale.set(0.1, 0.01, 0.1);
    }
    // Doble anillo de formación
    ring(e.x, e.z, 90, 0xb0bec5);
    ring(e.x, e.z, 60, 0xcfd8dc);
    boom(e.x, 8, e.z, 24, 0x90a4ae, 0.35);
    shake = Math.max(shake, 0.18);
    log('🌪️ ¡Un Tornado gigante se formó sobre El Coloso!');
  },

  update(e, dt){
    const ud = e.mesh && e.mesh.userData;
    if(!ud) return;

    e.tVida += dt;
    e.invulnerable = true;
    e.ignoradoPorColoso = true;

    // ---- Escala de aparición y desaparición (en dos ejes) ----
    let escalaGlobal = 1;
    let escalaY = 1;
    if(e.tVida < TORNADO_SPAWN_T){
      const p = clamp(e.tVida / TORNADO_SPAWN_T, 0, 1);
      const ease = p * p * (3 - 2 * p);
      // Primero se ensancha la base, luego crece en altura
      escalaGlobal = 0.25 + 0.75 * ease;
      escalaY = ease;
    } else if(e.tVida > TORNADO_DUR - TORNADO_FADE_T){
      const p = clamp((TORNADO_DUR - e.tVida) / TORNADO_FADE_T, 0, 1);
      const ease = p * p * (3 - 2 * p);
      // Se estrecha en altura primero, luego se encoge en diámetro
      escalaGlobal = Math.min(1, ease + 0.15);
      escalaY = ease;
    }

    // ---- Desplazamiento aleatorio con zig-zag ----
    e.dirTimer -= dt;
    const dxT = e.targetX - e.x;
    const dzT = e.targetZ - e.z;
    const distT = Math.hypot(dxT, dzT);

    if(e.dirTimer <= 0 || distT < 22){
      e.targetX = rnd(-A + 38, A - 38);
      e.targetZ = rnd(-A + 38, A - 38);
      e.dirTimer = rnd(1.0, 2.2);
    }

    const dirX = distT > 1 ? dxT / distT : 0;
    const dirZ = distT > 1 ? dzT / distT : 0;
    // Suavizado de dirección para el cabeceo del embudo
    e.dirX += (dirX - e.dirX) * Math.min(1, dt * 4);
    e.dirZ += (dirZ - e.dirZ) * Math.min(1, dt * 4);

    const wobble = Math.sin(e.tVida * 5.2) * 0.35;
    e.x = clamp(e.x + (dirX - dirZ * wobble) * TORNADO_SPD * dt, -A + 34, A - 34);
    e.z = clamp(e.z + (dirZ + dirX * wobble) * TORNADO_SPD * dt, -A + 34, A - 34);

    // ---- Arrastrar al Coloso ----
    if(!npc.dead && e.tVida < TORNADO_DUR - 0.25){
      const orbAng = e.tVida * 8.5;
      const orbR = 12 * escalaGlobal;
      const clamped = window.ARENA
        ? window.ARENA.clamp(e.x + Math.cos(orbAng) * orbR, e.z + Math.sin(orbAng) * orbR, 24)
        : { x: clamp(e.x, -A + 28, A - 28), z: clamp(e.z, -A + 28, A - 28) };
      npc.x = clamped.x;
      npc.z = clamped.z;
      npc.rot += dt * 7.5;

      // Chispas de succión alrededor del Coloso
      e.succionCd -= dt;
      if(e.succionCd <= 0){
        e.succionCd = 0.06;
        tornadoChispaSuccion(npc.x, npc.z, e.x, e.z);
      }
    }

    // ---- Daño: 70 HP/s (700 total) ----
    e.dmgTick -= dt;
    if(e.dmgTick <= 0 && e.tVida <= TORNADO_DUR + 0.05){
      e.dmgTick += 1.0;
      if(!npc.dead){
        hurtNpc(TORNADO_DMG_TICK);
        shake = Math.max(shake, 0.28);
        ring(e.x, e.z, 58, 0xcfd8dc);
        ring(e.x, e.z, 38, 0xeceff1);
      }
    }

    // ---- Animación del embudo ----
    ud.embudo.scale.set(
      Math.max(0.05, escalaGlobal),
      Math.max(0.05, escalaY),
      Math.max(0.05, escalaGlobal)
    );

    // Cabeceo del embudo hacia la dirección de avance
    const leanAmt = 0.12;
    ud.embudo.rotation.x = -e.dirZ * leanAmt;
    ud.embudo.rotation.z = e.dirX * leanAmt;

    // Rotación helicoidal de cada capa (velocidades crecientes con la altura)
    ud.capas.forEach((capa, i) => {
      const speed = 6.0 + i * 1.15;
      capa.rotation.y += dt * speed;
      // Wobble helicoidal con fase por capa
      const ph = e.tVida * 3.8 + i * 0.55;
      capa.position.x = Math.sin(ph) * (2.2 + i * 0.8);
      capa.position.z = Math.cos(ph) * (2.2 + i * 0.8);
      // Ensanchamiento pulsante
      const pulse = 1 + Math.sin(e.tVida * 2.6 + i * 0.7) * 0.06;
      capa.scale.x = pulse;
      capa.scale.z = pulse;
    });

    // Núcleo oscuro interior: gira más lento para dar contraste
    if(ud.nucleos){
      ud.nucleos.forEach((nuc, i) => {
        nuc.rotation.y -= dt * (4.5 + i * 0.8);
        const ph = e.tVida * 3.8 + i * 0.55 + 0.6;
        nuc.position.x = Math.sin(ph) * (1.2 + i * 0.5);
        nuc.position.z = Math.cos(ph) * (1.2 + i * 0.5);
      });
    }

    // Escombros girando
    if(ud.escombros){
      ud.escombros.rotation.y -= dt * 9.5;
      ud.escombros.children.forEach((c, i) => {
        // Cada escombro tiene su propia velocidad y bamboleo vertical
        c.rotation.x += dt * (2.4 + (i % 4) * 0.6) * (c.userData.spinSign || 1);
        c.rotation.z += dt * (1.8 + (i % 3) * 0.5) * (c.userData.spinSign || 1);
        const b = c.userData.baseY + Math.sin(e.tVida * (2.6 + (i % 3) * 0.5) + i) * 2.2;
        c.position.y = b;
      });
    }

    // Polvo/huerta girando cerca del suelo
    if(ud.polvo){
      ud.polvo.rotation.y -= dt * 13;
    }

    // Punta "hongo" girando y latiendo
    if(ud.hongo){
      ud.hongo.rotation.y += dt * 2.2;
      const hPulse = 1 + Math.sin(e.tVida * 3.2) * 0.08;
      ud.hongo.scale.x = hPulse;
      ud.hongo.scale.z = hPulse;
    }

    // Base (faldón de polvo) girando inverso
    if(ud.base){
      ud.base.rotation.y += dt * 4.5;
    }

    // ---- Estela de polvo continuo ----
    e.polvoCd -= dt;
    if(e.polvoCd <= 0 && e.tVida < TORNADO_DUR - 0.3){
      e.polvoCd = 0.055;
      tornadoEstelaPolvo(e.x, e.z);
    }

    if(e.tVida >= TORNADO_DUR){
      ring(e.x, e.z, 96, 0xeceff1);
      ring(e.x, e.z, 60, 0xb0bec5);
      boom(e.x, 40, e.z, 45, 0x90a4ae, 0.55);
      shake = Math.max(shake, 0.35);
      log('🌪️ El Tornado se desvanece...');
      dropEnt(e);
    }
  }
};

// =====================================================================
//  EFECTOS DEL TORNADO
// =====================================================================
function tornadoEstelaPolvo(x, z){
  // Pequeña esfera de polvo que se queda cerca del suelo y se desvanece
  const m = new THREE.Mesh(
    sph(rnd(1.6, 3.2), 5),
    new THREE.MeshBasicMaterial({
      color: Math.random() < 0.5 ? 0xb0bec5 : 0xcfd8dc,
      transparent: true, opacity: 0.7, depthWrite: false
    })
  );
  const a = rnd(0, Math.PI * 2);
  const rad = rnd(6, 16);
  m.position.set(x + Math.cos(a) * rad, rnd(1, 4), z + Math.sin(a) * rad);
  const vy = rnd(6, 14);
  const spin = rnd(-3, 3);
  addFx(m, 0.9, (mesh, p) => {
    mesh.position.y += vy * 0.016;
    mesh.rotation.x += spin * 0.1;
    mesh.scale.setScalar(1 + p * 1.8);
    mesh.material.opacity = 0.7 * (1 - p) * (1 - p);
  });
}

function tornadoChispaSuccion(xCol, zCol, xTor, zTor){
  // Chispa que vuela desde el Coloso hacia el ojo del tornado
  const m = new THREE.Mesh(
    box(1.8, 1.8, 1.8),
    new THREE.MeshBasicMaterial({
      color: Math.random() < 0.5 ? 0x90a4ae : 0xcfd8dc,
      transparent: true, opacity: 0.9
    })
  );
  m.position.set(xCol + rnd(-6, 6), rnd(4, 26), zCol + rnd(-6, 6));
  const tx = xTor + rnd(-4, 4);
  const tz = zTor + rnd(-4, 4);
  const ty = rnd(24, 60);
  const life = 0.45;
  let lastP = 0;
  addFx(m, life, (mesh, p) => {
    const dp = p - lastP;
    lastP = p;
    // Aproximación no lineal: arranca lento y acelera hacia el tornado
    const k = p * p;
    mesh.position.x += (tx - mesh.position.x) * k * 0.35;
    mesh.position.z += (tz - mesh.position.z) * k * 0.35;
    mesh.position.y += (ty - mesh.position.y) * k * 0.25;
    mesh.rotation.x += dp * 12;
    mesh.rotation.y += dp * 9;
    mesh.scale.setScalar(Math.max(0.1, 1 - p));
    mesh.material.opacity = 0.9 * (1 - p);
  });
}

// =====================================================================
//  MODELO DEL TORNADO — v2 (más grande, helicoidal, con núcleo oscuro)
// =====================================================================
function buildTornado(){
  const out = new THREE.Group();
  const embudo = new THREE.Group();
  out.add(embudo);

  const capas = [];
  const nucleos = [];
  const numCapas = 9;

  // Paleta de grises azulados con un leve tinte verdoso en el centro
  const colores = [
    0x546e7a, 0x607d8b, 0x78909c, 0x90a4ae,
    0x8b9d7a, 0xa5b4a0, 0x90a4ae, 0x78909c, 0x455a64
  ];
  const coloresNucleo = [
    0x263238, 0x2f3d45, 0x37474f, 0x37474f,
    0x3a4a3a, 0x3a4a3a, 0x37474f, 0x2f3d45, 0x1c262b
  ];

  // Capa total: de ~200 de alto, con radio creciente
  for(let i = 0; i < numCapas; i++){
    const t = i / (numCapas - 1);       // 0 = base, 1 = punta
    const rBot = 10 + t * 42;           // base estrecha → arriba ancha
    const rTop = 16 + t * 52;
    const h = 26;

    // --- Capa exterior (semitransparente) ---
    // Usamos 8 caras para dar borde irregular; superponemos dos cilindros
    // desfasados para que el borde se vea dentado (no un cilindro perfecto).
    const meshA = new THREE.Mesh(
      new THREE.CylinderGeometry(rTop, rBot, h, 8, 1, true),
      new THREE.MeshStandardMaterial({
        color: colores[i],
        transparent: true,
        opacity: 0.68 - t * 0.16,
        side: THREE.DoubleSide,
        flatShading: true,
        roughness: 0.95
      })
    );
    const meshB = new THREE.Mesh(
      new THREE.CylinderGeometry(rTop * 0.94, rBot * 0.94, h, 7, 1, true),
      new THREE.MeshStandardMaterial({
        color: colores[i],
        transparent: true,
        opacity: 0.42 - t * 0.10,
        side: THREE.DoubleSide,
        flatShading: true,
        roughness: 0.95
      })
    );
    meshB.rotation.y = Math.PI / 7; // desfase angular para dentado
    meshB.position.y = 3;

    // Contenedor de la capa (el que rota y wobblea)
    const capaGroup = new THREE.Group();
    capaGroup.position.y = 14 + i * 23;
    // Rotación inicial distinta por capa: da sensación helicoidal en reposo
    capaGroup.rotation.y = i * 0.22;
    capaGroup.add(meshA, meshB);
    embudo.add(capaGroup);
    capas.push(capaGroup);

    // --- Núcleo oscuro interior (más estrecho, para profundidad) ---
    const nucleo = new THREE.Mesh(
      new THREE.CylinderGeometry(rTop * 0.55, rBot * 0.55, h * 0.92, 7, 1, true),
      new THREE.MeshStandardMaterial({
        color: coloresNucleo[i],
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
        flatShading: true,
        roughness: 1.0
      })
    );
    const nucGroup = new THREE.Group();
    nucGroup.position.y = 14 + i * 23;
    nucGroup.rotation.y = i * 0.22 + 0.4;
    nucGroup.add(nucleo);
    embudo.add(nucGroup);
    nucleos.push(nucGroup);
  }

  // ---- Base (faldón de polvo ancho) ----
  const base = new THREE.Group();
  // Disco base semiplano + anillo exterior
  const discoBase = new THREE.Mesh(
    new THREE.CircleGeometry(46, 26),
    new THREE.MeshBasicMaterial({
      color: 0x8a9aa0, transparent: true, opacity: 0.35, depthWrite: false
    })
  );
  discoBase.rotation.x = -Math.PI / 2;
  discoBase.position.y = 0.5;
  base.add(discoBase);
  const anilloBase = new THREE.Mesh(
    new THREE.RingGeometry(30, 46, 28),
    new THREE.MeshBasicMaterial({
      color: 0xcfd8dc, transparent: true, opacity: 0.55,
      side: THREE.DoubleSide, depthWrite: false
    })
  );
  anilloBase.rotation.x = -Math.PI / 2;
  anilloBase.position.y = 0.8;
  base.add(anilloBase);
  // Falda de polvo elevada
  const falda = new THREE.Mesh(
    new THREE.CylinderGeometry(30, 44, 12, 12, 1, true),
    new THREE.MeshStandardMaterial({
      color: 0x9aa8ae, transparent: true, opacity: 0.35,
      side: THREE.DoubleSide, flatShading: true, roughness: 1
    })
  );
  falda.position.y = 6;
  base.add(falda);
  embudo.add(base);

  // ---- Punta "hongo" ----
  const hongo = new THREE.Group();
  const discoHongo = new THREE.Mesh(
    new THREE.CylinderGeometry(72, 58, 6, 18, 1, true),
    new THREE.MeshStandardMaterial({
      color: 0x607d8b, transparent: true, opacity: 0.55,
      side: THREE.DoubleSide, flatShading: true, roughness: 0.95
    })
  );
  discoHongo.position.y = 0;
  hongo.add(discoHongo);
  const anilloHongo = new THREE.Mesh(
    new THREE.RingGeometry(62, 76, 24),
    new THREE.MeshBasicMaterial({
      color: 0xb0bec5, transparent: true, opacity: 0.55,
      side: THREE.DoubleSide, depthWrite: false
    })
  );
  anilloHongo.rotation.x = -Math.PI / 2;
  anilloHongo.position.y = 3.2;
  hongo.add(anilloHongo);
  hongo.position.y = 14 + 8 * 23 + 12; // encima de la última capa
  embudo.add(hongo);

  // ---- Escombros (16 piezas a 3 alturas) ----
  const escombros = new THREE.Group();
  const coloresEscombros = [0x5d4037, 0x6d4c41, 0x78909c, 0x90a4ae, 0x4e342e];
  for(let i = 0; i < 16; i++){
    const ang = (i / 16) * Math.PI * 2 + rnd(-0.3, 0.3);
    const altura = 20 + (i % 3) * 55 + rnd(-6, 6);
    const rad = 28 + (i % 4) * 16 + rnd(-6, 6);
    const tipo = i % 3;
    const geo = tipo === 0
      ? box(rnd(4, 8), rnd(4, 8), rnd(4, 8))
      : tipo === 1
        ? new THREE.DodecahedronGeometry(rnd(3, 6), 0)
        : cone(rnd(2, 4), rnd(6, 10), 5);
    const col = coloresEscombros[i % coloresEscombros.length];
    const m = part(geo, col, Math.cos(ang) * rad, altura, Math.sin(ang) * rad);
    m.rotation.set(rnd(0, 3), rnd(0, 3), rnd(0, 3));
    m.userData.spinSign = i % 2 === 0 ? 1 : -1;
    m.userData.baseY = altura;
    escombros.add(m);
  }
  embudo.add(escombros);

  // ---- Polvo/huerta girando cerca del suelo ----
  const polvo = new THREE.Group();
  for(let i = 0; i < 12; i++){
    const a = (i / 12) * Math.PI * 2;
    const r = 20 + (i % 3) * 8;
    const m = new THREE.Mesh(
      sph(rnd(1.4, 2.8), 5),
      new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0x90a4ae : 0xb0bec5,
        transparent: true, opacity: 0.65, depthWrite: false
      })
    );
    m.position.set(Math.cos(a) * r, rnd(1, 6), Math.sin(a) * r);
    polvo.add(m);
  }
  embudo.add(polvo);

  out.userData = {
    h: 210,
    embudo,
    capas,
    nucleos,
    escombros,
    base,
    hongo,
    polvo
  };
  return out;
}