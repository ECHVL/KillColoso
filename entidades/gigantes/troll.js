// =====================================================================
//  ENTIDADES: TROLL, OGRO y DUENDE (un solo archivo)
// =====================================================================
//  CÓMO FUNCIONA
//  Se escribe troll, ogro o duende. Son 3 entidades independientes:
//  cada una gasta 1 ficha y tiene su propio bloqueo y espera.
//   🧌 TROLL (140): hacha, 4 golpes, embestida y salto sísmico.
//   💪 OGRO  (130): parche, garrote con clavos. Mazazo, molinillo, panzazo
//      y pisotón; lanza rocas de lejos y hace un terremoto de 3 mazazos.
//      Aparece y muere igual que el troll.
//   ☘️ DUENDE (40): rápido y frágil. Zarpazos, mordisco y torbellino, salto
//      de emboscada, 3 bombas de trébol y fintas. Aparición y muerte propias.
//  Pueden estar las 3 a la vez, pero nunca 2 iguales. Entre ellas se
//  apartan un poco para no encimarse (TR_SEP_MARGEN y TR_SEP_VEL).
//  Los números de cada una están en TR_PERFILES (sección 1).
//  Cada efecto crea y libera su propia geometría.
// =====================================================================
window.ENTIDADES = window.ENTIDADES || {};

(function(){
'use strict';

// ---------------------------------------------------------------------
//  1) CONSTANTES AJUSTABLES
// ---------------------------------------------------------------------
const TR_PARED = 172;          // límite para efectos (el muro está en 180)
const TR_PADDING = 80;         // margen de aparición y movimiento
const TR_LIM = 132;            // límite de movimiento del troll
const TR_T_ENTRADA = 3.0;      // duración de la entrada (s)
const TR_T_TAMBALEO = 0.55;    // muerte: se tambalea
const TR_T_CAIDA = 0.8;        // muerte: cae
const TR_T_SUELO = 3.0;        // tiempo tendido en el suelo
const TR_T_FADE = 1.2;         // desvanecido del cuerpo
const TR_T_GRIETA = 5.0;       // tiempo de la grieta antes de desvanecer
const TR_T_GRIETA_FADE = 1.3;
const TR_FURIA = 0.4;          // fracción de vida para el enfado visual
const OG_ALTO_MODELO = 103.6;     // alto del modelo del ogro (define su escala)
const DU_ALTO_MODELO = 62.4;      // alto del modelo del duende
const TR_SEP_MARGEN = 6;       // hueco extra entre las tres criaturas
const TR_SEP_VEL = 40;         // velocidad máxima al apartarse
const trMsgEntra = p => p.emoji + ' ¡Un ' + p.id + ' ha aparecido en la arena!';
const trMsgCae = p => p.emoji + ' ' + p.nombre + ' ha caído...';

// Estadísticas (troll sin cambios; alturaObj = alto en el juego)
const TR_PERFILES = {
  troll: {
    id:'troll', emoji:'🧌', nombre:'Troll', hp:4300, dmg:95, rate:1.25, rng:24, spd:42, r:26, alturaObj:140,
    dashCdBase:5.2, dashDist:92, cleaveCdBase:7.5, cleaveDmgMult:1.45, cleaveRadio:78,
    panza:1, ancho:1, oreja:1, cuerno:1,
    piel:0x7c9a3c, pielOsc:0x55722b, pielClaro:0x9db752, correa:0x8a2b25, faja:0xc4857f,
    pantalon:0x4a5668, ojo:0xffe27a
  },
  duende: {
    id:'duende', emoji:'☘️', nombre:'Duende', hp:1200, dmg:30, rate:0.52, rng:4, spd:95, r:10, alturaObj:40,
    dashCdBase:3.2, dashDist:108, cleaveCdBase:5.2, cleaveDmgMult:1.25, cleaveRadio:130,
    pielOsc:0x66803a, ojo:0xffe03a
  },
  ogro: {
    id:'ogro', emoji:'💪', nombre:'Ogro', hp:4800, dmg:100, rate:1.65, rng:30, spd:31, r:34, alturaObj:130,
    dashCdBase:6.4, dashDist:82, cleaveCdBase:8.2, cleaveDmgMult:1.65, cleaveRadio:98,
    pielOsc:0xb57f5b, ojo:0xffc23a, ancho:1
  }
};

// ---------------------------------------------------------------------
//  2) MATEMÁTICAS Y GEOMETRÍA
// ---------------------------------------------------------------------
const PI = Math.PI, TAU = Math.PI * 2;
const c01 = v => v < 0 ? 0 : v > 1 ? 1 : v;
const suave = t => { const x = c01(t); return x * x * (3 - 2 * x); };
const mezcla = (a, b, t) => a + (b - a) * t;
const tramo = (t, a, b) => suave((t - a) / (b - a));
const dentro = v => Math.max(-TR_PARED, Math.min(TR_PARED, v));
const azar = (a, b) => a + Math.random() * (b - a);
const ruido = (x, y, z) =>
  Math.sin(x * 0.71 + y * 0.33) * Math.sin(y * 0.63 - z * 0.42) * Math.sin(z * 0.57 + x * 0.29);

const V = (x, y, z) => new THREE.Vector3(x, y, z);

// Acumula triángulos con color propio y genera una sola malla por articulación
function Lote(){
  const pos = [], col = [];
  const c = new THREE.Color();
  let semilla = 7;
  const jit = () => { semilla = (semilla * 16807) % 2147483647; return semilla / 2147483647 - 0.5; };
  return {
    tri(a, b, d, color, variar = 0.09){
      pos.push(a.x, a.y, a.z, b.x, b.y, b.z, d.x, d.y, d.z);
      c.setHex(color);
      const f = 1 + jit() * variar * 2;
      for(let i = 0; i < 3; i++) col.push(c.r * f, c.g * f, c.b * f);
    },
    quad(a, b, d, e, color, variar){
      this.tri(a, b, d, color, variar);
      this.tri(a, d, e, color, variar);
    },
    // Añade una primitiva de THREE ya transformada
    geo(g, color, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, variar){
      const n = g.index ? g.toNonIndexed() : g;
      const m = new THREE.Matrix4().compose(
        V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V(sx, sy, sz));
      const p = n.attributes.position.array;
      for(let i = 0; i < p.length; i += 9){
        this.tri(V(p[i], p[i+1], p[i+2]).applyMatrix4(m),
                 V(p[i+3], p[i+4], p[i+5]).applyMatrix4(m),
                 V(p[i+6], p[i+7], p[i+8]).applyMatrix4(m), color, variar);
      }
      if(n !== g) n.dispose();
      g.dispose();
    },
    bola(color, x, y, z, rx, ry = rx, rz = rx, seg = 10, variar){
      this.geo(new THREE.SphereGeometry(1, seg, Math.max(5, Math.round(seg * 0.7))),
        color, x, y, z, 0, 0, 0, rx, ry, rz, variar);
    },
    pico(color, base, punta, r, seg = 5){
      const dir = punta.clone().sub(base), len = dir.length();
      const g = new THREE.ConeGeometry(r, len, seg);
      const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir.normalize());
      const e = new THREE.Euler().setFromQuaternion(q);
      const m = base.clone().lerp(punta, 0.5);
      this.geo(g, color, m.x, m.y, m.z, e.x, e.y, e.z);
    },
    // Superficie por anillos: [y, ancho, fondoDelante, fondoDetras, centroZ]
    loft(anillos, seg, color, rug = 0.035, variar){
      const rs = anillos[0][0] > anillos[anillos.length - 1][0] ? anillos.slice().reverse() : anillos;
      const filas = rs.map(a => {
        const fila = [];
        for(let j = 0; j < seg; j++) fila.push(puntoAnillo(a, j / seg * TAU, rug));
        return fila;
      });
      for(let i = 0; i < filas.length - 1; i++){
        for(let j = 0; j < seg; j++){
          const k = (j + 1) % seg;
          this.quad(filas[i][j], filas[i][k], filas[i+1][k], filas[i+1][j], color, variar);
        }
      }
      const abajo = V(0, rs[0][0], rs[0][4] || 0);
      const ult = filas.length - 1;
      const arriba = V(0, rs[ult][0], rs[ult][4] || 0);
      for(let j = 0; j < seg; j++){
        const k = (j + 1) % seg;
        this.tri(abajo, filas[0][k], filas[0][j], color, variar);
        this.tri(arriba, filas[ult][j], filas[ult][k], color, variar);
      }
    },
    // Tubo de radio variable (cuernos, orejas, dedos, pliegues)
    tubo(puntos, radios, seg, color, variar){
      const anillos = puntos.map((p, i) => {
        const t = puntos[Math.min(i + 1, puntos.length - 1)].clone().sub(puntos[Math.max(i - 1, 0)]).normalize();
        const ref = Math.abs(t.y) > 0.9 ? V(1, 0, 0) : V(0, 1, 0);
        const n = ref.cross(t).normalize(), b = t.clone().cross(n);
        const r = radios[i], f = [];
        for(let j = 0; j < seg; j++){
          const a = j / seg * TAU;
          f.push(p.clone().addScaledVector(n, Math.cos(a) * r).addScaledVector(b, Math.sin(a) * r));
        }
        return f;
      });
      for(let i = 0; i < anillos.length - 1; i++){
        for(let j = 0; j < seg; j++){
          const k = (j + 1) % seg;
          this.quad(anillos[i][j], anillos[i][k], anillos[i+1][k], anillos[i+1][j], color, variar);
        }
      }
      const u = anillos.length - 1;
      for(let j = 0; j < seg; j++){
        const k = (j + 1) % seg;
        this.tri(puntos[0], anillos[0][k], anillos[0][j], color, variar);
        this.tri(puntos[u], anillos[u][j], anillos[u][k], color, variar);
      }
    },
    malla(material, padre, sombra = true){
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(col), 3));
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, material);
      m.castShadow = sombra;
      m.frustumCulled = false;
      padre.add(m);
      return m;
    }
  };
}

function puntoAnillo(a, th, rug){
  const s = Math.sin(th), co = Math.cos(th);
  const x = s * a[1], z = co * (co >= 0 ? a[2] : a[3]) + (a[4] || 0);
  const f = 1 + rug * ruido(x * 1.3, a[0] * 1.3, z * 1.3) * 2.5;
  return V(x * f, a[0], z * f);
}

// Punto sobre una superficie de anillos (para correas, verrugas, pliegues)
function enSuperficie(anillos, th, y, fuera){
  let i = 0;
  while(i < anillos.length - 2 && y > anillos[i + 1][0]) i++;
  const a = anillos[i], b = anillos[i + 1], t = c01((y - a[0]) / (b[0] - a[0]));
  const m = [y, mezcla(a[1], b[1], t), mezcla(a[2], b[2], t), mezcla(a[3], b[3], t), 0];
  const p = puntoAnillo(m, th, 0.035);
  p.x += Math.sin(th) * fuera;
  p.z += Math.cos(th) * fuera;
  return p;
}

// ---------------------------------------------------------------------
//  3) MODELO
// ---------------------------------------------------------------------
const CUERO = 0x4a2b1a, MADERA = 0x7d3d24, METAL = 0xb4c2d2, METAL_OSC = 0x424b5a;
const FILO = 0xeaf4ff, ORO = 0xd9a441, CUERNO = 0xc98f52, HUESO = 0xf2e8c9, UNA = 0x6d6a3a;

function construirTorso(p, L){
  const w = p.ancho, f = p.panza;
  const R = [
    [-5, 19*w, 18*f, 13], [1, 23*w, 25*f, 15], [8, 24*w, 27*f, 15], [15, 23*w, 23*f, 15],
    [21, 24*w, 17*f, 16], [28, 27*w, 19, 17], [34, 26*w, 15, 17], [39, 19*w, 10, 14], [43, 7, 5, 7]
  ];
  L.loft(R, 30, p.piel, 0.035);
  // Pectorales, omóplatos y trapecios
  for(const s of [-1, 1]){
    L.bola(p.piel, s*11*w, 27, 11.5, 13*w, 8, 7.5, 14);
    L.bola(p.piel, s*11*w, 28, -12, 11, 10, 6, 10);
    L.bola(p.pielOsc, s*12*w, 37, -5, 11, 6, 9, 10);
    const n = enSuperficie(R, s*0.62, 24, 2.6);
    L.bola(p.pielOsc, n.x, n.y, n.z + 0.6, 2.4, 2, 1.2, 8);
    L.bola(0x6b4a2a, n.x, n.y, n.z + 1.6, 0.9, 0.8, 0.6, 6);
    // Sombra bajo el pecho y pliegues de los costados
    const arco = [];
    for(let i = 0; i <= 8; i++){
      const u = i / 8;
      arco.push(enSuperficie(R, s * mezcla(0.08, 1.15, u), 20.5 - Math.sin(u * PI) * 2.6, 0.5));
    }
    L.tubo(arco, arco.map((q, i) => 0.35 + Math.sin(i / 8 * PI) * 0.75), 5, p.pielOsc);
    for(let k = 0; k < 3; k++){
      const pl = [];
      for(let i = 0; i <= 5; i++) pl.push(enSuperficie(R, s * (1.05 + i * 0.16), 5 + k * 5 + i * 0.5, 0.25));
      L.tubo(pl, [0.2, 0.6, 0.8, 0.7, 0.5, 0.2], 4, p.pielOsc);
    }
  }
  // Ombligo y pliegue de la panza
  const om = enSuperficie(R, 0, 7, 0.2);
  L.bola(0x35481c, om.x, om.y, om.z, 1.5, 2.1, 0.8, 8);
  const pz = [];
  for(let i = 0; i <= 10; i++) pz.push(enSuperficie(R, -0.75 + i * 0.15, 3.6 - Math.sin(i / 10 * PI) * 1.4, 0.35));
  L.tubo(pz, pz.map((q, i) => 0.25 + Math.sin(i / 10 * PI) * 0.65), 5, p.pielOsc);
  // Columna y verrugas
  for(let i = 0; i < 6; i++){
    const q = enSuperficie(R, PI, 7 + i * 5.4, 0);
    L.bola(p.pielOsc, q.x, q.y, q.z, 2.3, 2.1, 1.8, 7);
  }
  for(let i = 0; i < 70; i++){
    const q = enSuperficie(R, i * 2.39996, -2 + (i * 17 % 41), 0.1);
    const r = 0.5 + (i % 5) * 0.2;
    L.bola(i % 3 ? p.pielOsc : p.pielClaro, q.x, q.y, q.z, r, r, r, 5);
  }
  correas(p, L, R);
}

// Dos bandas de cuero cruzadas, con ribetes dorados, remaches y hebilla
function correas(p, L, R){
  const banda = (th0, y0, th1, y1, alto) => {
    const N = 22, lineas = [[], [], [], [], [], []];
    const anchos = [-3.1, -2.4, -0.9, 0.9, 2.4, 3.1];
    const capa = [1.0, 1.9, 2.3, 2.3, 1.9, 1.0];
    const dth = th1 - th0, dy = y1 - y0;
    const largo = Math.hypot(dth * 24, dy);
    for(let i = 0; i <= N; i++){
      const u = i / N, th = th0 + dth * u, y = y0 + dy * u;
      anchos.forEach((a, k) => {
        lineas[k].push(enSuperficie(R, th - a * dy / largo / 24, y + a * dth * 24 / largo,
          capa[k] + alto + Math.sin(u * PI) * 0.8));
      });
    }
    const colores = [ORO, p.correa, p.correa, p.correa, ORO];
    for(let k = 0; k < 5; k++){
      for(let i = 0; i < N; i++){
        const q = [lineas[k][i], lineas[k+1][i], lineas[k+1][i+1], lineas[k][i+1]];
        L.quad(q[0], q[3], q[2], q[1], colores[k], 0.04);
        L.quad(q[0], q[1], q[2], q[3], colores[k], 0.04);
      }
    }
    for(let i = 3; i < N; i += 5){
      const m = lineas[2][i].clone().lerp(lineas[3][i], 0.5);
      L.bola(ORO, m.x, m.y, m.z, 0.8, 0.8, 0.8, 5);
    }
    return lineas;
  };
  banda(-1.15, 1, 0.78, 36, 0.5);
  banda(1.15, 1, -0.78, 36, 0);
  banda(0.78, 36, PI - 0.78, 36, 0.3);
  banda(-0.78, 36, -PI + 0.78, 36, 0.3);
  banda(PI - 0.78, 36, PI + 1.15, 1, 0.5);
  banda(-PI + 0.78, 36, -PI - 1.15, 1, 0);
  // Hebilla metálica
  const h = enSuperficie(R, -0.42, 14.5, 4.2);
  const marco = [[-4, 3.4], [4, 3.4], [4, -3.4], [-4, -3.4], [-4, 3.4]]
    .map(q => V(h.x + q[0] * 0.92 - q[1] * 0.3, h.y + q[1] * 0.92 + q[0] * 0.3, h.z));
  L.tubo(marco, [1, 1, 1, 1, 1], 6, METAL, 0.03);
  L.tubo([marco[0].clone().lerp(marco[3], 0.5), marco[1].clone().lerp(marco[2], 0.5)], [0.6, 0.6], 5, METAL_OSC);
}

function construirPelvis(p, L){
  const w = p.ancho, f = p.panza;
  L.loft([[-11, 14*w, 11, 11], [-6, 21*w, 17*f, 14], [0, 22*w, 20*f, 15], [3, 20*w, 19*f, 14]], 24, p.pantalon, 0.03);
  // Faja enrollada con pliegues
  const R = [[-6, 23*w, 22*f, 16.5], [-2, 24.5*w, 26*f, 17], [2, 24.5*w, 27*f, 17], [6, 24*w, 27*f, 16.5]];
  L.loft(R, 30, p.faja, 0.06, 0.12);
  for(let k = 0; k < 4; k++){
    const pl = [];
    for(let i = 0; i <= 30; i++){
      const th = i / 30 * TAU;
      pl.push(enSuperficie(R, th, -4.5 + k * 3 + Math.sin(th * 2 + k * 1.7) * 1.3, 0.3));
    }
    L.tubo(pl, pl.map(() => 1.1), 5, k % 2 ? p.faja : 0x9d625f);
  }
  const n = enSuperficie(R, 0.38, -0.5, 2);
  L.bola(p.faja, n.x, n.y, n.z, 5.5, 5, 3.6, 10);
  L.bola(0x9d625f, n.x - 2.5, n.y + 1, n.z + 1.2, 3.2, 2.4, 2.4, 8);
  L.bola(p.faja, n.x + 2.8, n.y - 0.6, n.z + 1, 3.4, 2.8, 2.2, 8);
  return n;
}

function construirMuslo(p, L){
  L.loft([[3, 9, 9, 9], [-3, 11*p.ancho, 11, 11], [-9, 10*p.ancho, 10, 10], [-16, 7.8, 8, 8]], 16, p.pantalon, 0.06);
  for(let k = 0; k < 3; k++){
    L.tubo([V(-7, -5 - k*3.4, 8.4), V(0, -7 - k*3.4, 11), V(7, -4.5 - k*3.4, 8.4)], [0.2, 0.9, 0.2], 5, 0x333d4d);
  }
}

function construirEspinilla(p, L){
  L.loft([[2, 8.2, 8.4, 8.4], [-3, 8.8, 9.2, 9], [-8, 9.2, 9.6, 9.4]], 16, p.pantalon, 0.08);
  for(let i = 0; i < 11; i++){              // bajo rasgado
    const a = i / 11 * TAU, s = Math.sin(a), c = Math.cos(a);
    L.pico(p.pantalon, V(s*8.6, -7, c*9), V(s*9.4, -11.5 - (i * 7 % 4), c*9.8), 2.9, 4);
  }
  L.loft([[-6, 6.8, 7, 7], [-11, 6, 6.2, 6.4], [-16, 6.4, 6.6, 6.6]], 14, p.piel, 0.05);
}

function construirPie(p, L){
  // El origen es el tobillo; la planta queda en y = -7
  L.loft([[-7, 9.5, 14, 8, 2], [-4.5, 10, 14.5, 8.5, 2], [-1.5, 8.5, 11, 8, 1], [2, 6.6, 7, 7, 0]], 18, p.piel, 0.05);
  for(let i = 0; i < 4; i++){
    const x = -6.6 + i * 4.4, z = 14.5 - Math.abs(i - 1.5) * 1.6;
    L.bola(p.pielClaro, x, -4.6, z, 2.7, 2.4, 3.6, 8);
    L.pico(UNA, V(x, -4.6, z + 2.6), V(x, -6.2, z + 6), 1.3, 5);
    L.tubo([V(x*0.5, 0.2, 3), V(x*0.85, -1.6, 9), V(x, -3, z - 1)], [0.5, 0.9, 0.5], 4, p.pielOsc);
  }
  for(let i = 0; i < 16; i++){              // pelo del tobillo
    const a = i / 16 * TAU, s = Math.sin(a), c = Math.cos(a);
    L.pico(p.pielClaro, V(s*6.3, 0.5, c*6.4), V(s*10.2, -3 - (i % 3), c*10), 1.5, 4);
  }
}

function construirBrazoAlto(p, L, s){
  const w = p.ancho;
  L.bola(p.piel, s*1.5, -1, 0, 11.5*w, 11, 11*w, 16);
  L.loft([[0, 8.5*w, 9, 9], [-7, 9.4*w, 10.5, 8.8], [-13, 8.4*w, 8.8, 8.4], [-20, 6.6, 6.8, 7]], 16, p.piel, 0.05);
  L.tubo([V(s*9.8*w, 2, 2), V(s*9*w, -6, 5), V(s*7*w, -13, 5)], [0.3, 1, 0.3], 5, p.pielOsc);
  for(let i = 0; i < 6; i++) L.bola(p.pielOsc, s*(9.5*w - i*0.5), -2 - i*1.8, -4 + (i % 3)*3, 1, 1, 1, 5);
}

function construirAntebrazo(p, L, s){
  const w = p.ancho;
  L.bola(p.pielOsc, 0, 0, -0.8, 6.8, 6.6, 6.8, 10);
  L.loft([[1, 6.5, 6.6, 6.8], [-5, 9*w, 9.4, 9], [-11, 8*w, 8.2, 8], [-17, 5.6, 5.8, 5.8]], 16, p.piel, 0.055);
  for(let i = 0; i < 14; i++){              // pelo del antebrazo
    const y = -1 - (i % 7) * 1.9, z = -5 + Math.floor(i / 7) * 5;
    L.pico(p.pielClaro, V(s*7*w, y, z), V(s*11.5*w, y - 4.5, z - 1.5), 1.4, 4);
  }
  L.loft([[-13.5, 6.6, 6.8, 6.8], [-15, 7.1, 7.3, 7.3], [-16.5, 6.5, 6.7, 6.7]], 14, CUERO, 0.02);
}

// Puño cerrado alrededor del mango (el mango pasa por el eje Y)
function construirPuno(p, L){
  L.bola(p.piel, 0, 0, -4.2, 6.4, 7, 4.6, 12);
  for(let i = 0; i < 4; i++){
    const y = 4.6 - i * 3.1, pts = [];
    for(let k = 0; k <= 7; k++){
      const a = -2.2 + k * 0.62;
      pts.push(V(Math.sin(a) * 4.3, y, Math.cos(a) * 4.3));
    }
    L.tubo(pts, [1.9, 2, 2, 1.9, 1.8, 1.7, 1.5, 1.1], 6, i % 2 ? p.piel : p.pielClaro);
    L.bola(p.pielOsc, Math.sin(-0.3)*5.4, y, Math.cos(0.3)*5.4, 1.5, 1.4, 1.2, 6);
  }
  L.tubo([V(-4, 6, -4), V(-5.6, 7, 1), V(-1.5, 6.6, 4.6)], [2.6, 2.1, 1.3], 7, p.piel);
}

function construirCabeza(p, L){
  L.loft([[-4, 8, 8, 8, 1], [1, 12.5, 9.5, 10], [6, 12, 10, 11], [11, 10.5, 9.5, 10.5], [16, 7, 7, 8]], 22, p.piel, 0.035);
  for(const s of [-1, 1]){
    L.bola(p.piel, s*7.5, 3.5, 7, 4.8, 4, 4, 10);                       // mejillas
    L.tubo([V(s*1, 10.6, 10.8), V(s*5.5, 12.4, 11), V(s*10.8, 10.6, 7.5)], [2.4, 2.6, 1.4], 7, p.pielOsc); // ceño
    L.bola(0x26330f, s*5, 8.4, 9.3, 3.1, 2.4, 1.2, 10);                 // cuencas
    L.tubo([V(s*3, 6, 10.6), V(s*6, 5, 10.4), V(s*9, 6, 8.5)], [0.3, 0.8, 0.3], 4, p.pielOsc);
    L.tubo([V(s*3.4, 4.8, 11.6), V(s*7, 2, 10.6), V(s*8.6, -0.8, 9.2)], [0.4, 0.9, 0.4], 5, p.pielOsc);
    L.bola(p.piel, s*2.7, 3.7, 12.6, 2.2, 1.9, 2.2, 8);                 // aletas nasales
    L.bola(0x1d2a0c, s*2.1, 2.5, 13.8, 0.9, 0.7, 0.8, 6);
  }
  L.tubo([V(0, 10, 10), V(0, 7, 12.2), V(0, 4.8, 13.4)], [1.5, 2.2, 2.6], 8, p.piel);  // nariz
  L.bola(p.pielClaro, 0, 4.4, 13.2, 3.1, 2.7, 2.8, 10);
  L.bola(0x2a130f, 0, -0.4, 8.6, 8.2, 2.4, 3, 12, 0.02);                // interior de la boca
  L.tubo([V(-9, 0, 8), V(-5, 1.4, 11), V(0, 1.6, 11.7), V(5, 1.4, 11), V(9, 0, 8)], [0.5, 1.1, 1.2, 1.1, 0.5], 6, p.pielOsc);
  for(let i = 0; i < 4; i++) L.pico(HUESO, V(-4.2 + i*2.8, 0.9, 11.2), V(-4.2 + i*2.8, -0.8, 11.5), 0.8, 4);
  for(let k = 0; k < 2; k++){               // arrugas de la frente
    L.tubo([V(-6, 13.6 + k, 8.2 - k), V(0, 13 + k*1.1, 9.8 - k), V(6, 13.6 + k, 8.2 - k)], [0.2, 0.55, 0.2], 4, p.pielOsc);
  }
  // Casquete de hierro
  L.loft([[13.6, 10.4, 10.2, 11, -0.4], [16.6, 9.2, 9, 9.8, -0.4], [19.2, 6.4, 6.2, 6.8, -0.4], [21, 2, 2, 2.4, -0.4]], 18, 0x4d5668, 0.01, 0.06);
  const borde = [];
  for(let i = 0; i <= 20; i++){
    const a = i / 20 * TAU;
    borde.push(V(Math.sin(a)*10.7, 13.8 + Math.cos(a)*0.5, Math.cos(a)*(Math.cos(a) > 0 ? 10.4 : 11.2) - 0.4));
  }
  L.tubo(borde, borde.map(() => 1), 6, 0x333a48);
  for(let i = 0; i < 9; i++){
    const q = borde[i * 2 + 1];
    L.bola(METAL, q.x*1.06, q.y + 0.2, q.z*1.06, 0.75, 0.75, 0.75, 5);
  }
  // Cuernos curvos con anillos de crecimiento
  const k = p.cuerno;
  for(const s of [-1, 1]){
    const pts = [[8.5,16,0], [13.5,16.6,0], [17.5,19.6,0.4], [19.2,24,1], [18.2,28.2,1.6], [15.4,31.4,2]]
      .map(q => V(s*(8.5 + (q[0]-8.5)*k), 16 + (q[1]-16)*k, q[2]*k));
    L.tubo(pts, [3.4*k, 3.2*k, 2.8*k, 2.1*k, 1.3*k, 0.25], 9, CUERNO, 0.07);
    for(let i = 1; i < 5; i++){
      const d = pts[i+1].clone().sub(pts[i-1]).normalize();
      const r = [3.4, 3.2, 2.8, 2.1, 1.3][i] * k;
      L.tubo([pts[i].clone().addScaledVector(d, -0.45), pts[i].clone().addScaledVector(d, 0.45)],
        [r*1.14, r*1.1], 9, 0x9a6432);
    }
  }
}

function construirMandibula(p, L){
  // Pivote en la articulación; el mentón queda delante
  L.loft([[-7.5, 5, 7, 2, 5.5], [-4.5, 9.5, 10.5, 4, 3], [-1, 10.8, 10.6, 5, 2]], 18, p.pielClaro, 0.04);
  L.tubo([V(-8, -0.6, 9), V(-4, 0, 11.8), V(0, -0.2, 12.4), V(4, 0, 11.8), V(8, -0.6, 9)], [0.7, 1.4, 1.5, 1.4, 0.7], 6, p.piel);
  for(const s of [-1, 1]){
    L.tubo([V(s*5.6, -1, 11), V(s*6.6, 2, 13), V(s*7.1, 4.6, 13.2), V(s*6.7, 6.6, 12.4)],
      [1.9, 1.6, 1, 0.15], 7, HUESO, 0.03);                             // colmillos
    L.pico(HUESO, V(s*2.2, -0.2, 11.8), V(s*2.2, 1.8, 12), 0.8, 4);
    for(let i = 0; i < 3; i++) L.bola(p.pielOsc, s*(3 + i*2.2), -5 + i*0.5, 11.8 - i*1.4, 0.8, 0.8, 0.8, 5);
  }
  L.tubo([V(0, -3.5, 12.6), V(0, -7, 11.6)], [0.6, 0.3], 4, p.piel);    // hoyuelo
}

function construirOreja(p, L, s){
  const k = p.oreja;
  L.tubo([V(0,0,0), V(s*5*k, 0.6, -0.6), V(s*9.5*k, 2.8*k, -2), V(s*12.5*k, 5.6*k, -3)], [3.6, 3, 1.8, 0.2], 8, p.piel);
  L.tubo([V(s*1.5, 0.2, 2.2), V(s*5.5*k, 1, 1.5), V(s*9*k, 2.9*k, -0.4)], [1.7, 1.4, 0.3], 6, 0x8a7438);
  L.tubo([V(s*4*k, -2.4, 0), V(s*4.6*k, -4.6, 0.4), V(s*5.8*k, -3, 0.4)], [0.55, 0.55, 0.55], 5, ORO);
}

// Hacha: el origen es la empuñadura, el mango va por +Y y el filo mira a +Z
function construirHacha(p, L){
  L.tubo([V(0,-47,0), V(0,-20,0), V(0,8,0), V(0,30,0), V(0,44,0)], [2.3, 2.1, 2.2, 2.2, 2.2], 10, MADERA, 0.14);
  for(let i = 0; i < 9; i++){
    const y = -8 + i * 1.9;
    L.tubo([V(0, y, 0), V(0, y + 1.2, 0)], [2.75, 2.75], 9, i % 2 ? CUERO : 0x6b4126);
  }
  for(const y of [-44, -14, 13, 22]) L.tubo([V(0, y, 0), V(0, y + 1.8, 0)], [2.9, 2.9], 10, METAL_OSC);
  L.pico(METAL, V(0, -45, 0), V(0, -53, 0), 2.6, 8);
  L.tubo([V(0, 25, 0), V(0, 27, 0), V(0, 41, 0), V(0, 43, 0)], [3.2, 4.3, 4.3, 3.2], 10, METAL_OSC);
  L.pico(METAL, V(0, 43, 0), V(0, 55, 0), 2.7, 6);
  for(const s of [-1, 1]) for(const y of [29, 39]) L.bola(ORO, s*4.2, y, 0, 1.2, 1.2, 1.2, 7);
  // Hoja: tira entre el cuello y el filo; el grosor disminuye hacia el borde
  const hoja = (dentroP, medio, fuera, grosor, colHoja) => {
    for(const s of [-1, 1]){
      const a = dentroP.map(q => V(s*grosor, 34 + q[1]*0.9, q[0]*0.86));
      const b = medio.map(q => V(s*grosor*0.65, 34 + q[1]*0.9, q[0]*0.86));
      const c = fuera.map(q => V(0, 34 + q[1]*0.9, q[0]*0.86));
      for(let i = 0; i < a.length - 1; i++){
        const par = (u, v, col) => {
          if(s > 0) L.quad(u[i], u[i+1], v[i+1], v[i], col, 0.05);
          else L.quad(u[i], v[i], v[i+1], u[i+1], col, 0.05);
        };
        par(a, b, colHoja);
        par(b, c, FILO);
      }
    }
  };
  hoja(
    [[3,6], [3,5], [3,3], [3,0], [3,-3], [3,-5], [3,-6]],
    [[14,15], [21,13], [24,7], [25,0], [23,-7], [19,-11], [13,-14]],
    [[19,23], [28,18], [32,9], [33,0], [30,-10], [24,-17], [15,-21]],
    1.5, METAL);
  // Espolón trasero
  hoja([[-3,5], [-3,0], [-3,-5]], [[-9,6], [-10,0], [-9,-5]], [[-12,10], [-17,0], [-12,-9]], 1.3, METAL_OSC);
}

function buildTroll(opts){
  const p = TR_PERFILES[opts && opts.subtipo] || TR_PERFILES.troll;
  if(p.id === 'ogro') return buildOgro(p);
  if(p.id === 'duende') return buildDuende(p);
  const out = new THREE.Group();
  const rig = new THREE.Group();
  const cuerpo = new THREE.Group();
  const esc = p.alturaObj / 108;
  cuerpo.scale.setScalar(esc);
  rig.add(cuerpo);
  out.add(rig);

  const std = o => new THREE.MeshStandardMaterial(Object.assign({vertexColors:true, flatShading:true}, o));
  const matPiel = std({roughness:0.88, metalness:0.02});
  const matArma = std({roughness:0.38, metalness:0.35});
  const matOjo = new THREE.MeshStandardMaterial({color:p.ojo, emissive:p.ojo, emissiveIntensity:0.75, flatShading:true});
  const matPupila = new THREE.MeshBasicMaterial({color:0x140c04});
  const mats = [matPiel, matArma, matOjo, matPupila];

  const grupo = (padre, x = 0, y = 0, z = 0) => {
    const g = new THREE.Group(); g.position.set(x, y, z); padre.add(g); return g;
  };
  const pieza = (padre, fn, material = matPiel) => { const L = Lote(); const r = fn(L); L.malla(material, padre); return r; };

  const pelvis = grupo(cuerpo, 0, 40, 0);
  const nudo = pieza(pelvis, L => construirPelvis(p, L));
  const cintas = [-1, 1].map(s => {
    const g = grupo(pelvis, nudo.x + s*2.2, nudo.y - 2, nudo.z + 1.2);
    pieza(g, L => {
      const largo = s > 0 ? 27 : 17;
      const pts = [V(0,0,0), V(s*1.2, -largo*0.3, 2.2), V(s*2, -largo*0.65, 2), V(s*2.6, -largo, 1.4)];
      L.tubo(pts, [2.4, 2.1, 2.7, 3.3], 6, s > 0 ? p.faja : 0x9d625f, 0.1);
      for(let i = 0; i < 4; i++) L.pico(p.faja, V(pts[3].x - 2.4 + i*1.6, pts[3].y, 1.4), V(pts[3].x - 2.6 + i*1.7, pts[3].y - 4, 1.6), 0.8, 4);
    });
    return g;
  });

  const piernas = [-1, 1].map(s => {
    const cadera = grupo(pelvis, s*12*p.ancho, -6, 0);
    pieza(cadera, L => construirMuslo(p, L));
    const rodilla = grupo(cadera, 0, -15, 0);
    pieza(rodilla, L => construirEspinilla(p, L));
    const pie = grupo(rodilla, 0, -15, 0);
    pieza(pie, L => construirPie(p, L));
    return {s, cadera, rodilla, pie};
  });

  const torso = grupo(pelvis, 0, 0, 0);
  pieza(torso, L => construirTorso(p, L));

  const cabeza = grupo(torso, 0, 36, 10);
  pieza(cabeza, L => construirCabeza(p, L));
  const mandibula = grupo(cabeza, 0, -0.5, 0);
  pieza(mandibula, L => construirMandibula(p, L));
  const orejas = [-1, 1].map(s => {
    const g = grupo(cabeza, s*11, 7, 0);
    pieza(g, L => construirOreja(p, L, s));
    return g;
  });
  const parpados = [], ojos = [];
  for(const s of [-1, 1]){
    const ojo = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), matOjo);
    ojo.position.set(s*5, 8.4, 9.9); ojo.scale.set(2.3, 1.7, 1.3);
    cabeza.add(ojo); ojos.push(ojo);
    const pup = new THREE.Mesh(new THREE.SphereGeometry(0.85, 7, 5), matPupila);
    pup.position.set(s*4.7, 8.3, 11.1);
    cabeza.add(pup);
    const par = grupo(cabeza, s*5, 10.2, 10.2);
    pieza(par, L => L.bola(p.piel, 0, 0, 0, 2.9, 1, 1.7, 8));
    parpados.push(par);
  }

  const brazos = [-1, 1].map(s => {
    const hombro = grupo(torso, s*28*p.ancho, 31, 0);
    pieza(hombro, L => {
      construirBrazoAlto(p, L, s);
    });
    const codo = grupo(hombro, 0, -20, 0);
    pieza(codo, L => construirAntebrazo(p, L, s));
    const mano = grupo(codo, 0, -19, 0);
    const puno = grupo(mano);
    pieza(puno, L => construirPuno(p, L));
    return {s, hombro, codo, mano, puno, base: hombro.position.clone()};
  });

  // Mano libre abierta (lado derecho del troll) con dedos articulados
  const libre = brazos[0];
  const abierta = grupo(libre.mano);
  pieza(abierta, L => {
    L.bola(p.piel, 0, -1.5, 0, 4.6, 6, 6, 12);
    L.tubo([V(2, 1, 4), V(5, -2, 6), V(5.6, -5.5, 6.4)], [2.5, 2, 1], 7, p.piel);
  });
  const dedos = [];
  for(let i = 0; i < 4; i++){
    const d = grupo(abierta, 0, -5.5, -4.4 + i*2.9);
    pieza(d, L => {
      L.tubo([V(0,0,0), V(0.4,-4,0), V(2.2,-7,0)], [1.9, 1.7, 1.2], 6, i % 2 ? p.piel : p.pielClaro);
      L.pico(UNA, V(2.1,-6.8,0), V(3.6,-9,0), 0.9, 4);
    });
    dedos.push(d);
  }
  libre.puno.visible = false;

  const hacha = grupo(brazos[1].mano);
  pieza(hacha, L => construirHacha(p, L), matArma);

  out.userData = {
    h: p.alturaObj, subtipoNombre: p.nombre, perfil: p, esc,
    rig, cuerpo, pelvis, torso, cabeza, mandibula, orejas, parpados, ojos, cintas,
    piernas, brazos, abierta, dedos, hacha, mats, matPiel, matArma, matOjo
  };
  return out;
}

// ---------------------------------------------------------------------
//  4) PARTÍCULAS Y EFECTOS
// ---------------------------------------------------------------------
// Ráfaga instanciada: polvo, piedras, chispas, briznas y motas
function rafaga(e, o){
  const n = o.n;
  const tipo = o.tipo || 'polvo';
  const geo = tipo === 'roca' ? new THREE.SphereGeometry(1, 5, 4)
    : tipo === 'chispa' ? new THREE.BoxGeometry(0.45, 2.4, 0.45)
    : new THREE.SphereGeometry(1, 7, 5);
  const luz = tipo === 'chispa' || tipo === 'mota';
  const mat = new THREE.MeshBasicMaterial({
    color:o.color, transparent:true, opacity:o.op || 0.9, depthWrite:false,
    blending: luz ? THREE.AdditiveBlending : THREE.NormalBlending
  });
  const im = new THREE.InstancedMesh(geo, mat, n);
  im.frustumCulled = false;
  const datos = [];
  for(let i = 0; i < n; i++){
    const a = azar(0, TAU), v = azar(0.35, 1) * o.vel, r = azar(0, o.radio || 0);
    datos.push({
      x: dentro(o.x + Math.cos(a)*r), y: o.y + azar(0, 3), z: dentro(o.z + Math.sin(a)*r),
      vx: Math.cos(a)*v, vy: azar(0.4, 1) * (o.sube || 0), vz: Math.sin(a)*v,
      t: azar(0.55, 1.35) * o.tam, giro: azar(0, TAU)
    });
  }
  const d = new THREE.Object3D(), g = o.grav || 0, vida = o.vida;
  const poner = (m, p) => {
    const s = p * vida;
    for(let i = 0; i < n; i++){
      const q = datos[i];
      const freno = tipo === 'polvo' ? (1 - Math.exp(-3*s)) / 3 : s;
      let y = q.y + q.vy * s - 0.5 * g * s * s;
      if(g > 0 && y < 1){                      // rebote contra el suelo
        y = 1 + Math.abs(Math.sin(s * 9 + q.giro)) * 5 * Math.max(0, 1 - p * 1.4);
      }
      d.position.set(dentro(q.x + q.vx * freno), y, dentro(q.z + q.vz * freno));
      const tam = tipo === 'polvo' ? q.t * (0.5 + p * 1.5) : q.t * (1 - p * p * 0.85);
      d.scale.set(tam, tam, tam);
      d.rotation.set(q.giro + s*5, q.giro, q.giro + s*3);
      d.updateMatrix();
      m.setMatrixAt(i, d.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
    mat.opacity = (o.op || 0.9) * (tipo === 'polvo' ? 1 - p : 1 - p * p * p);
    if(p >= 1 && m.dispose) m.dispose();
  };
  poner(im, 0);
  im.userData.trDueno = e;
  addFx(im, vida, poner);
}

function polvo(e, x, z, n, radio, tam){
  rafaga(e, {x, y:2, z, n, radio, tam, vel:42, sube:20, grav:0, vida:0.95, color:0xa59072, op:0.6});
}
function tierra(e, x, z, n, radio, fuerza){
  rafaga(e, {x, y:2, z, n, radio, tam:3, vel:45*fuerza, sube:110*fuerza, grav:260, vida:1.2, tipo:'roca', color:0x6b4a2c, op:1});
  rafaga(e, {x, y:2, z, n:Math.ceil(n*0.7), radio, tam:1.6, vel:35*fuerza, sube:90*fuerza, grav:220, vida:1.3, tipo:'roca', color:0x4f7a38, op:1});
}
function chispas(e, x, y, z, n, color){
  rafaga(e, {x, y, z, n, tam:1.6, vel:75, sube:75, grav:200, vida:0.55, tipo:'chispa', color});
}

function marcar(e, m, vida, fn){ m.userData.trDueno = e; addFx(m, vida, fn); }

// Onda plana que se expande por el suelo, recortada a la arena
function onda(e, x, z, r, color, vida){
  const seg = 40;
  const g = new THREE.RingGeometry(0.82, 1, seg);
  const base = Float32Array.from(g.attributes.position.array);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({color, transparent:true, side:THREE.DoubleSide, depthWrite:false}));
  m.frustumCulled = false;
  const poner = (mm, pr) => {
    const a = mm.geometry.attributes.position, k = 4 + r * (1 - (1 - pr) * (1 - pr));
    for(let i = 0; i < a.count; i++){
      a.array[i*3]   = dentro(x + base[i*3] * k);
      a.array[i*3+1] = 1.4;
      a.array[i*3+2] = dentro(z - base[i*3+1] * k);
    }
    a.needsUpdate = true;
    mm.material.opacity = 0.85 * (1 - pr);
  };
  poner(m, 0);
  marcar(e, m, vida, poner);
}

// Grieta ramificada con labios levantados, paredes inclinadas y fondo negro.
// Crece desde el centro (drawRange) y al final se desvanece.
function grieta(e, x, z, radio, ramas, vivir, desvanecer, rumbo){
  const tris = [];                 // {d, v:[9], c:[9]}
  const color = new THREE.Color();
  const tri = (d, a, b, c, hex) => {
    color.setHex(hex);
    const v = [], col = [];
    for(const q of [a, b, c]){ v.push(dentro(q[0]), q[1], dentro(q[2])); col.push(color.r, color.g, color.b); }
    tris.push({d, v, c:col});
  };
  const quad = (d, a, b, c, f, hex) => { tri(d, a, b, c, hex); tri(d, a, c, f, hex); };
  const camino = (ox, oz, ang, largo, ancho, d0, nivel) => {
    const N = nivel ? 5 : 9;
    let px = ox, pz = oz, a = ang, prev = null;
    for(let i = 0; i <= N; i++){
      const u = i / N, w = Math.max(0.15, ancho * (1 - u) * azar(0.7, 1.25));
      const nx = -Math.sin(a), nz = Math.cos(a);
      const corte = lado => ({
        fondo: [px + nx*w*0.35*lado, 0.55, pz + nz*w*0.35*lado],
        cresta:[px + nx*w*lado, 0.8 + w*0.55*azar(0.6, 1.4), pz + nz*w*lado],
        fuera: [px + nx*w*2.1*lado, 0.35, pz + nz*w*2.1*lado]
      });
      const act = {i: corte(1), d: corte(-1)};
      if(prev){
        const dist = d0 + largo * u;
        quad(dist, prev.i.fondo, act.i.fondo, act.d.fondo, prev.d.fondo, 0x070403);
        quad(dist, prev.i.cresta, act.i.cresta, act.i.fondo, prev.i.fondo, 0x2a170b);  // pared en sombra
        quad(dist, prev.d.fondo, act.d.fondo, act.d.cresta, prev.d.cresta, 0x57351b);  // pared iluminada
        quad(dist, prev.i.fuera, act.i.fuera, act.i.cresta, prev.i.cresta, 0x8c6b43);
        quad(dist, prev.d.cresta, act.d.cresta, act.d.fuera, prev.d.fuera, 0xb29466);
      }
      prev = act;
      if(nivel < 2 && i > 1 && i < N && (i + nivel) % 3 === 0){
        camino(px, pz, a + (i % 2 ? 1 : -1) * azar(0.55, 1.1), largo * (1 - u) * 0.7, w * 0.6, d0 + largo*u, nivel + 1);
      }
      a += azar(-0.45, 0.45) + (ang - a) * 0.45;
      px += Math.cos(a) * largo / N;
      pz += Math.sin(a) * largo / N;
    }
  };
  for(let i = 0; i < ramas; i++){
    const ang = (rumbo || 0) + i / ramas * TAU + azar(-0.25, 0.25);
    camino(x, z, ang, radio * azar(0.75, 1.15), radio * 0.06, 0, 0);
  }
  for(let i = 0; i < ramas * 3; i++){       // losas levantadas cerca del centro
    const a = azar(0, TAU), r = azar(radio*0.1, radio*0.5), s = azar(2, radio*0.09);
    const cx = x + Math.cos(a)*r, cz = z + Math.sin(a)*r;
    const q = [0, 1, 2].map(k => [cx + Math.cos(a + k*2.1)*s, 0.5, cz + Math.sin(a + k*2.1)*s]);
    const top = [cx, 1 + s*0.6, cz];
    tri(r, q[0], top, q[1], 0x9a7a4e);
    tri(r, q[1], top, q[2], 0x5d3d22);
    tri(r, q[2], top, q[0], 0x7b5a36);
  }
  tris.sort((a, b) => a.d - b.d);
  const pos = new Float32Array(tris.length * 9), col = new Float32Array(tris.length * 9);
  tris.forEach((t, i) => { pos.set(t.v, i*9); col.set(t.c, i*9); });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({
    vertexColors:true, transparent:true, side:THREE.DoubleSide
  }));
  m.frustumCulled = false;
  g.setDrawRange(0, 0);
  const total = vivir + desvanecer;
  marcar(e, m, total, (mm, pr) => {
    const t = pr * total;
    mm.geometry.setDrawRange(0, Math.floor(tris.length * suave(t / 0.45)) * 3);
    mm.material.opacity = t < vivir ? 1 : c01(1 - (t - vivir) / desvanecer);
  });
}

// ---------------------------------------------------------------------
//  5) POSES DEL HACHA Y BRAZOS (espacio del torso, +X = lado del hacha)
// ---------------------------------------------------------------------
// [0-2] mano del hacha  [3-5] dirección del mango  [6-8] dirección del filo
// [9-11] giro del torso [12] agacharse  [13] avance  [14] dos manos
// [15-17] mano libre
const REPOSO  = [47,13,13,   0,1,0,   -1,0,0,   0.06,0,0,   0,0,0,  -40,-5,7];
const K = (t, p) => ({t, p});

const GOLPES = {
  hachazo: {impacto:0.62, keys:[
    K(0, REPOSO),
    K(0.38, [10,50,2,   0,0.35,-0.94,  0,0.94,0.35,   -0.32,0.1,0,  0,-2,1,  -20,45,4]),
    K(0.52, [6,45,27,   0,1,0.15,      0,-0.15,1,     0.05,0,0,     1,3,1,   -10,35,25]),
    K(0.62, [4,8,35,    0,-0.45,0.89,  0,-0.89,-0.45, 0.52,-0.08,0, 6,9,1,   -10,8,34]),
    K(0.76, [4,7,35,    0,-0.47,0.88,  0,-0.88,-0.47, 0.5,-0.08,0,  6,9,1,   -10,8,34]),
    K(1, REPOSO)]},
  barrido: {impacto:0.58, keys:[
    K(0, REPOSO),
    K(0.32, [45,24,-10,  0.78,0.2,-0.6,  0.6,0,0.8,    0.05,0.7,-0.08,  3,-2,0,  -42,14,18]),
    K(0.48, [36,18,27,   0.7,0,0.71,     -0.71,0,0.7,  0.2,0.15,0,      5,5,0,   -46,12,4]),
    K(0.6,  [10,16,36,   -0.35,0,0.94,   -0.94,0,-0.35,0.25,-0.4,0.06,  5,8,0,   -46,14,-12]),
    K(0.76, [-2,19,30,   -0.92,0.1,0.38, -0.38,0,-0.92,0.18,-0.7,0.08,  3,5,0,   -44,16,-18]),
    K(1, REPOSO)]},
  reves: {impacto:0.6, keys:[
    K(0, REPOSO),
    K(0.34, [6,28,28,    -0.95,0.15,-0.25, -0.25,0,0.95,  0.05,-0.72,0.06,  3,-2,0,  -44,10,-10]),
    K(0.5,  [13,21,35,   -0.6,0,0.8,       0.8,0,0.6,     0.2,-0.3,0,       5,5,0,   -44,8,4]),
    K(0.62, [31,18,31,   0.25,0,0.97,      0.97,0,-0.25,  0.25,0.3,-0.05,   5,8,0,   -46,14,10]),
    K(0.76, [46,22,7,    0.95,0.12,0.2,    0.2,0,-0.98,   0.12,0.7,-0.08,   3,4,0,   -40,18,14]),
    K(1, REPOSO)]},
  gancho: {impacto:0.6, keys:[
    K(0, REPOSO),
    K(0.36, [40,-1,2,    0.2,-0.45,-0.87,  0,0.89,-0.45,  0.36,0.45,-0.05,  9,-2,0,  -36,4,24]),
    K(0.52, [35,4,29,    0,-0.35,0.94,     0,0.94,0.35,   0.3,0.1,0,        7,5,0,   -44,8,8]),
    K(0.64, [27,35,31,   -0.1,0.7,0.7,     0,0.7,-0.71,   -0.08,-0.2,0,     1,9,0,   -46,14,-8]),
    K(0.8,  [25,49,9,    -0.1,0.91,-0.4,   0,-0.4,-0.92,  -0.22,-0.25,0,    0,6,0,   -44,16,-10]),
    K(1, REPOSO)]},
  sismico: {impacto:0.52, keys:[
    K(0, REPOSO),
    K(0.2,  [14,30,26,   0,0.95,0.3,      0,-0.3,0.95,    0.35,0,0,   9,0,1,  -10,22,26]),
    K(0.4,  [8,52,4,     0,0.3,-0.95,     0,0.95,0.3,     -0.4,0,0,   0,3,1,  -18,48,4]),
    K(0.52, [4,1,33,     0,-0.66,0.75,    0,-0.75,-0.66,  0.66,0,0,   12,9,1, -10,2,32]),
    K(0.78, [4,1,33,     0,-0.66,0.75,    0,-0.75,-0.66,  0.6,0,0,    11,9,1, -10,2,32]),
    K(1, REPOSO)]}
};
const NOMBRES = ['hachazo', 'barrido', 'reves', 'gancho'];
const CARGA  = [44,22,-16,  0.45,0.4,-0.8,  0.87,0,0.49,  0.34,0.55,-0.05,  8,-4,0,  -38,8,24];
const ALZAR  = [39,50,12,   0.04,1,0,       -1,0,0,       -0.2,-0.08,0,     0,0,0,   -46,34,10];
const EMERGE = [38,34,16,   0.1,1,0,        -1,0,0,       0.35,0,0,         4,0,0,   -36,30,28];
const CAIDO  = [50,36,0,    0.8,0.6,0,      -0.6,0.8,0,   -0.12,0,0,        0,0,0,   -52,38,2];
const RASCA  = [47,13,13,    0,1,0,          -1,0,0,       -0.08,-0.12,0,    0,0,0,   -12,6,32];

const muestra = new Float32Array(18);
function samplear(keys, u){
  let i = 0;
  while(i < keys.length - 2 && u > keys[i+1].t) i++;
  const a = keys[i], b = keys[i+1], k = suave((u - a.t) / (b.t - a.t));
  for(let j = 0; j < 18; j++) muestra[j] = mezcla(a.p[j], b.p[j], k);
  return muestra;
}

// Vectores temporales (sin crear objetos en cada fotograma)
let tS, tT, tU, tP, tE, tD, tX, tY, tZ, q1, q2, q3, m4, ABAJO;
function prepararTemporales(){
  if(tS) return;
  [tS, tT, tU, tP, tE, tD, tX, tY, tZ] = Array.from({length:9}, () => new THREE.Vector3());
  q1 = new THREE.Quaternion(); q2 = new THREE.Quaternion(); q3 = new THREE.Quaternion();
  m4 = new THREE.Matrix4();
  ABAJO = new THREE.Vector3(0, -1, 0);
}

// Cinemática inversa de 2 huesos. S y T en el espacio del padre de "a".
function ik(a, b, S, T, l1, l2, px, py, pz){
  tU.copy(T).sub(S);
  const real = tU.length() || 1;
  const d = Math.max(Math.abs(l1 - l2) + 0.5, Math.min(l1 + l2 - 0.02, real));
  tU.divideScalar(real);
  const along = (l1*l1 - l2*l2 + d*d) / (2*d), h = Math.sqrt(Math.max(0, l1*l1 - along*along));
  tP.set(px, py, pz).addScaledVector(tU, -tP.dot(tU)).normalize();
  tE.copy(S).addScaledVector(tU, along).addScaledVector(tP, h);
  tD.copy(tE).sub(S).normalize();
  a.quaternion.setFromUnitVectors(ABAJO, tD);
  tD.copy(S).addScaledVector(tU, d).sub(tE).normalize();
  q1.copy(a.quaternion).invert();
  tD.applyQuaternion(q1);
  b.quaternion.setFromUnitVectors(ABAJO, tD);
}

function brazoA(br, x, y, z){
  tT.set(x, y, z);
  tS.copy(br.base);
  // Si el objetivo queda lejos, el hombro se adelanta (hasta 14 unidades)
  tD.copy(tT).sub(tS);
  const d = tD.length(), sobra = Math.min(14, Math.max(0, d - 37.5));
  tS.addScaledVector(tD, sobra / (d || 1));
  br.hombro.position.copy(tS);
  ik(br.hombro, br.codo, tS, tT, 20, 19, br.s * 0.8, -0.35, -0.7);
}

function orientarMano(br, q){
  q2.copy(br.hombro.quaternion).multiply(br.codo.quaternion).invert();
  br.mano.quaternion.copy(q2).multiply(q);
}

function aplicarPose(e, ud){
  const a = e.pose;
  const [der, izq] = ud.brazos;            // der = mano libre, izq = mano del hacha (+X)
  ud.torso.rotation.set(a[9], a[10], a[11]);
  tY.set(a[3], a[4], a[5]).normalize();
  tZ.set(a[6], a[7], a[8]);
  tZ.addScaledVector(tY, -tZ.dot(tY));
  if(tZ.lengthSq() < 1e-4) tZ.set(0, 0, 1).addScaledVector(tY, -tY.z);
  tZ.normalize();
  tX.crossVectors(tY, tZ);
  m4.makeBasis(tX, tY, tZ);
  q3.setFromRotationMatrix(m4);

  brazoA(izq, a[0], a[1], a[2]);
  orientarMano(izq, q3);

  const dos = c01(a[14]);
  const hx = mezcla(a[15], a[0] - a[3]*11, dos);
  const hy = mezcla(a[16], a[1] - a[4]*11, dos);
  const hz = mezcla(a[17], a[2] - a[5]*11, dos);
  brazoA(der, hx, hy, hz);
  if(dos > 0.6){
    orientarMano(der, q3);
  } else {
    der.mano.quaternion.identity();
  }
  der.puno.visible = dos > 0.6;
  ud.abierta.visible = dos <= 0.6;
}

// Pies clavados: la pierna se resuelve hacia la posición del pie en el cuerpo
function piernasA(ud, i, x, y, z, punta){
  const l = ud.piernas[i];
  tS.copy(l.cadera.position);
  tT.set(x, y - ud.pelvis.position.y, z);
  ik(l.cadera, l.rodilla, tS, tT, 15, 15, 0, 0, 1);
  q2.copy(l.cadera.quaternion).multiply(l.rodilla.quaternion).invert();
  q1.setFromUnitVectors(tD.set(0, 0, 1), tE.set(0, -Math.sin(punta), Math.cos(punta)));
  l.pie.quaternion.copy(q2).multiply(q1);
}

function resorte(s, objetivo, k, amort, dt){
  s.v += ((objetivo - s.x) * k - s.v * amort) * dt;
  s.x += s.v * dt;
  if(s.x > 1.2) s.x = 1.2;
  if(s.x < -1.2) s.x = -1.2;
  return s.x;
}

// ---------------------------------------------------------------------
//  6) ANIMACIÓN COMÚN: mezcla de poses, piernas, cara y movimiento secundario
// ---------------------------------------------------------------------
const meta = new Float32Array(18);

function animar(e, ud, dt, caminando){
  const p = ud.perfil;
  const vivo = e.estado !== 'muriendo';
  const furia = vivo && e.hp < e.max * TR_FURIA;
  e.reloj += dt * (furia ? 1.6 : 1);
  const resp = Math.sin(e.reloj * 2.2);
  e.andar += ((caminando ? 1 : 0) - e.andar) * Math.min(1, dt * 7);
  const w = e.andar;

  // Ciclo de marcha: apoyo 60 %, vuelo 40 %. La zancada coincide con la velocidad.
  const zancada = 20, vel = p.spd / ud.esc;
  const antes = e.fase;
  if(caminando) e.fase = (e.fase + dt * vel * 0.6 / zancada) % 1;
  const ciclo = e.fase * TAU;
  let k = 14, ataque = false;

  if(e.estado === 'invocando'){
    const t = e.te;
    for(let j = 0; j < 18; j++){
      meta[j] = t < 2.0 ? mezcla(EMERGE[j], REPOSO[j], tramo(t, 1.45, 2.0))
        : t < 2.75 ? mezcla(REPOSO[j], ALZAR[j], tramo(t, 2.0, 2.45))
        : mezcla(ALZAR[j], REPOSO[j], tramo(t, 2.75, 3.0));
    }
  } else if(!vivo){
    for(let j = 0; j < 18; j++) meta[j] = mezcla(REPOSO[j], CAIDO[j], tramo(e.te, 0.1, TR_T_TAMBALEO + 0.4));
    k = 9;
  } else if(p.id === 'ogro' && poseOgro(e, ud, meta)){
    ataque = !!(e.golpe || e.cleave.fase || e.dash.fase);
  } else if(e.golpe){
    meta.set(samplear(GOLPES[e.golpe.n].keys, e.golpe.t / e.golpe.dur));
    ataque = true;
  } else if(e.cleave.fase === 1){
    meta.set(samplear(GOLPES.sismico.keys, e.cleave.t / 0.92));
    ataque = true;
  } else if(e.dash.fase === 1){
    meta.set(CARGA);
  } else if(e.dash.fase === 2){
    meta.set(samplear(GOLPES.barrido.keys, mezcla(0.32, 0.76, e.dash.t / 0.34)));
    ataque = true;
  } else {
    meta.set(REPOSO);
    // Ocio: se rasca la panza cuando no hay rival
    if(npc.dead && (e.reloj % 7) > 4){
      meta.set(RASCA);
      meta[16] += Math.sin(e.reloj * 11) * 4;
    }
    meta[1] += resp * 0.8;
    meta[16] += resp * 0.8;
    // Marcha pesada: torso que contrarresta y brazos que acompañan
    meta[0] += w * -1;
    meta[1] += w * (5 + Math.abs(Math.sin(ciclo)) * 2);
    meta[2] += w * Math.sin(ciclo) * 5;
    meta[5] -= w * (0.16 + Math.sin(ciclo) * 0.05);
    meta[9] += w * 0.11 + resp * 0.018;
    meta[10] += w * Math.sin(ciclo) * 0.13;
    meta[11] += w * Math.cos(ciclo) * 0.085;
    meta[15] -= w * 3;
    meta[16] += w * 4;
    meta[17] += w * Math.sin(ciclo) * 17;
  }
  if(ataque) k = 30;
  const f = Math.min(1, dt * k);
  for(let j = 0; j < 18; j++) e.pose[j] += (meta[j] - e.pose[j]) * f;

  // Pelvis: rebote de cada paso y balanceo lateral
  const bote = w * (Math.abs(Math.sin(ciclo)) * 2.6 - 1.8);
  ud.pelvis.position.set(w * Math.cos(ciclo) * 2.4, 40 - e.pose[12] + bote + resp * 0.35, 0);
  ud.pelvis.rotation.set(0, -w * Math.sin(ciclo) * 0.07, 0);
  ud.cuerpo.position.z = e.pose[13];
  for(let i = 0; i < 2; i++){
    const fase = (e.fase + i * 0.5) % 1;
    let z, y = 7, punta = 0;
    if(fase < 0.6) z = zancada/2 - zancada * (fase / 0.6);
    else {
      const u = (fase - 0.6) / 0.4;
      z = -zancada/2 + zancada * suave(u);
      y += Math.sin(u * PI) * 7;
      punta = Math.sin(u * TAU) * 0.35;
    }
    const lado = ud.piernas[i].s;
    piernasA(ud, i, lado * 14 * p.ancho - ud.pelvis.position.x, mezcla(7, y, w),
      mezcla(i ? -2 : 3, z, w), punta * w);
    // Pisada: polvo y temblor al apoyar el pie
    const previo = (antes + i * 0.5) % 1;
    if(caminando && fase < previo){
      const c = Math.cos(e.rot), s = Math.sin(e.rot), lx = lado * 14 * ud.esc, lz = 10 * ud.esc;
      const fx0 = e.x + c*lx + s*lz, fz0 = e.z - s*lx + c*lz;
      polvo(e, fx0, fz0, 6, 4, 3 * ud.esc);
      rafaga(e, {x:fx0, y:2, z:fz0, n:5, tam:1.2, vel:30, sube:45, grav:200, vida:0.6, tipo:'roca', color:0x4f7a38, op:1});
      if(p.id !== 'duende') shake = Math.max(shake, p.id === 'ogro' ? 0.22 : 0.14);
    }
  }
  aplicarPose(e, ud);
  if(p.id === 'ogro' && vivo) extrasOgro(e, ud);

  // Squash & stretch y sacudida al recibir daño
  const golpeado = c01(e.hitT / 0.25);
  const aplasta = resorte(e.sq, 0, 220, 14, dt);
  ud.torso.scale.set(1 + aplasta * 0.5, 1 - aplasta + resp * 0.012, 1 + aplasta * 0.6 + resp * 0.012);
  ud.torso.rotation.x -= golpeado * 0.14;
  ud.torso.rotation.z += Math.sin(e.reloj * 55) * golpeado * 0.06;
  ud.matPiel.emissive.setHex(0xffffff);
  ud.matPiel.emissiveIntensity = golpeado * 0.35 + (furia ? 0.02 + 0.02 * Math.sin(e.reloj * 6) : 0);

  // Cabeza: estabilizada, mira al rival y observa alrededor
  const mirar = e.golpe || !vivo ? 0 : Math.sin(e.reloj * 0.63) * 0.28 * (1 - w);
  ud.cabeza.rotation.set(
    -e.pose[9] * 0.6 + resorte(e.cab, 0, 90, 9, dt) - golpeado * 0.25,
    -e.pose[10] * 0.65 + mirar,
    -e.pose[11] * 0.7);
  const mascar = vivo && (e.reloj % 5.3) < 1 ? Math.abs(Math.sin(e.reloj * 9)) * 0.09 : 0;
  ud.mandibula.rotation.x = vivo ? 0.035 + mascar + (ataque ? 0.14 : 0) + golpeado * 0.2 : 0.34 * tramo(e.te, 0.3, 1.5);
  // Parpadeo y ojos cerrados al morir
  const cierra = !vivo ? tramo(e.te, 1.6, 2.6) : (e.reloj % 3.7) < 0.14 ? 1 : 0;
  for(const par of ud.parpados){
    par.scale.y = 1 + cierra * 1.3;
    par.position.y = 10.2 - cierra * 1.7;
    par.position.z = 10.2 + cierra * 1.1;
  }
  ud.matOjo.emissive.setHex(furia ? 0xff2a00 : p.ojo);
  ud.matOjo.color.setHex(furia ? 0xff6a2a : p.ojo);
  ud.matOjo.emissiveIntensity = vivo ? (furia ? 1.4 : 0.75) : 0.75 * (1 - cierra);

  // Movimiento secundario: orejas, cintas de la faja y dedos
  const or = resorte(e.ore, w * Math.abs(Math.sin(ciclo)) * 0.22 + golpeado * 0.4, 130, 7, dt);
  ud.orejas[0].rotation.z = or + Math.max(0, Math.sin(e.reloj * 1.7) - 0.95) * 4;
  ud.orejas[1].rotation.z = -or;
  const ci = resorte(e.cin, -w * 0.12 + w * Math.sin(ciclo * 2) * 0.25 - (e.dash.fase === 2 ? 0.8 : 0), 60, 5, dt);
  ud.cintas[0].rotation.set(Math.min(0.1, ci) - 0.04, 0, ci * 0.3);
  ud.cintas[1].rotation.set(Math.min(0.1, ci * 0.7) - 0.04, 0, -ci * 0.45);
  ud.dedos.forEach((d, i) => { d.rotation.z = 0.18 + Math.sin(e.reloj * 2 + i * 0.8) * 0.13 + (ataque ? 0.6 : 0); });

  // Vaho de la nariz (más intenso enfurecido)
  e.vaho -= dt;
  if(vivo && e.estado === 'normal' && e.vaho <= 0){
    e.vaho = furia ? 0.45 : 2.4;
    const d = (ud.vahoZ || 26) * ud.esc;
    rafaga(e, {x:e.x + Math.sin(e.rot)*d, y:(ud.vahoY || 82)*ud.esc, z:e.z + Math.cos(e.rot)*d, n:furia ? 7 : 4,
      tam:1.8, vel:14, sube:16, grav:0, vida:0.8, color:furia ? 0xffd2b0 : 0xdfe8d8, op:0.4});
  }
}

// ---------------------------------------------------------------------
//  7) MOTAS DE AMBIENTE Y ESTELA DEL FILO (hijas del modelo)
// ---------------------------------------------------------------------
const N_MOTAS = 16, N_ESTELA = 14;

function crearAmbiente(e, ud){
  const motas = new THREE.InstancedMesh(
    new THREE.SphereGeometry(1, 5, 4),
    new THREE.MeshBasicMaterial({color:ud.motaColor || 0xc8ff6a, transparent:true, opacity:0.75, depthWrite:false, blending:THREE.AdditiveBlending}),
    N_MOTAS);
  motas.frustumCulled = false;
  e.mesh.add(motas);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N_ESTELA * 6 * 3), 3));
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(N_ESTELA * 6 * 3), 3));
  const estela = new THREE.Mesh(g, new THREE.MeshBasicMaterial({
    vertexColors:true, transparent:true, opacity:0.7, side:THREE.DoubleSide,
    depthWrite:false, blending:THREE.AdditiveBlending
  }));
  estela.frustumCulled = false;
  estela.visible = false;
  e.mesh.add(estela);
  e.amb = {
    motas, estela, dummy:new THREE.Object3D(),
    puntas: Array.from({length:N_ESTELA + 1}, () => [new THREE.Vector3(), new THREE.Vector3(), 0]),
    listo:false
  };
}

function actualizarAmbiente(e, ud){
  const a = e.amb, d = a.dummy, H = e.h;
  const viva = e.estado === 'muriendo' ? 1 - tramo(e.te, 0.5, 1.5) : 1;
  for(let i = 0; i < N_MOTAS; i++){
    const u = (e.reloj * 0.12 + i * 0.618) % 1, ang = i * 2.4 + e.reloj * 0.5;
    const r = H * (0.22 + (i % 4) * 0.035);
    d.position.set(Math.cos(ang) * r, 3 + u * H * 0.75, Math.sin(ang) * r * 0.8);
    d.scale.setScalar(Math.sin(u * PI) * (0.7 + (i % 3) * 0.3) * viva + 0.001);
    d.updateMatrix();
    a.motas.setMatrixAt(i, d.matrix);
  }
  a.motas.instanceMatrix.needsUpdate = true;
  if(!ud.hacha) return;                  // el duende no lleva arma: sin estela

  // Estela: últimas posiciones del filo en coordenadas del modelo
  const activa = (e.golpe && e.golpe.t / e.golpe.dur > 0.4 && e.golpe.t / e.golpe.dur < 0.82) ||
    (ud.perfil.id !== 'ogro' && e.cleave.fase === 1 && e.cleave.t > 0.32 && e.cleave.t < 0.62) || e.dash.fase === 2;
  const ultimo = a.puntas.pop();
  a.puntas.unshift(ultimo);
  e.mesh.updateMatrixWorld(true);
  const ey = ud.estelaY || [34, 34], ez = ud.estelaZ || [33, 8];
  e.mesh.worldToLocal(ud.hacha.localToWorld(ultimo[0].set(0, ey[0], ez[0])));
  e.mesh.worldToLocal(ud.hacha.localToWorld(ultimo[1].set(0, ey[1], ez[1])));
  ultimo[2] = activa && a.listo ? 1 : 0;
  a.listo = true;
  const pos = a.estela.geometry.attributes.position, col = a.estela.geometry.attributes.color;
  let n = 0, hay = false;
  const vert = (v, f) => {
    pos.array[n] = v.x; pos.array[n+1] = v.y; pos.array[n+2] = v.z;
    const k = ud.estelaCol || [0.6, 0.95, 1.0];
    col.array[n] = k[0] * f; col.array[n+1] = k[1] * f; col.array[n+2] = k[2] * f;
    n += 3;
  };
  for(let i = 0; i < N_ESTELA; i++){
    const p0 = a.puntas[i], p1 = a.puntas[i+1];
    const f0 = p0[2] * p1[2] * (1 - i / N_ESTELA), f1 = p0[2] * p1[2] * (1 - (i + 1) / N_ESTELA);
    if(f0 > 0) hay = true;
    const b0 = f0 > 0 ? p0 : a.puntas[0], b1 = f0 > 0 ? p1 : a.puntas[0];
    vert(b0[0], f0); vert(b0[1], f0 * 0.25); vert(b1[0], f1);
    vert(b0[1], f0 * 0.25); vert(b1[1], f1 * 0.25); vert(b1[0], f1);
  }
  pos.needsUpdate = col.needsUpdate = true;
  a.estela.visible = hay;
}

// ---------------------------------------------------------------------
//  8) ENTRADA
// ---------------------------------------------------------------------
function iniciarEntrada(e){
  const ud = e.mesh.userData;
  e.estado = 'invocando';
  e.te = 0;
  e.hito = 0;
  e.invulnerable = true;
  e.ignoradoPorColoso = true;
  e.hpRespaldo = e.max;
  e.rot = Math.atan2(npc.x - e.x, npc.z - e.z);
  ud.rig.position.y = -e.h * 1.1;
  if(e.lab) e.lab.visible = false;
  grieta(e, e.x, e.z, e.h * 0.4, 7, 3.2, 1.0);
  onda(e, e.x, e.z, e.h * 0.45, 0x8fbf5a, 0.9);
}

function actualizarEntrada(e, ud, dt){
  e.te += dt;
  const t = e.te, H = e.h, r = H * 0.22;
  // Sale a tirones, con un pequeño rebote al final
  const sube = 0.35 * tramo(t, 0.5, 0.95) + 0.3 * tramo(t, 1.1, 1.45) + 0.35 * tramo(t, 1.55, 1.95);
  const rebote = t > 1.95 && t < 2.3 ? Math.sin((t - 1.95) / 0.35 * PI) * 3 : 0;
  ud.rig.position.y = -e.h * 1.1 * (1 - sube) + rebote;
  ud.rig.position.x = t < 1.95 ? Math.sin(t * 47) * 1.3 : 0;
  if(t < 1.95) shake = Math.max(shake, 0.12 + 0.2 * tramo(t, 0.3, 1.2));

  e.chorro -= dt;
  if(t < 2.0 && e.chorro <= 0){
    e.chorro = 0.13;
    tierra(e, e.x, e.z, 6, r, t < 0.5 ? 0.45 : 1);
    polvo(e, e.x, e.z, 5, r * 1.3, 4);
  }
  const hitos = [0.5, 1.1, 1.55, 1.95, 2.45];
  if(e.hito < hitos.length && t >= hitos[e.hito]){
    const n = e.hito++;
    if(n < 3){
      shake = Math.max(shake, 0.6);
      tierra(e, e.x, e.z, 16, r, 1.25);
      onda(e, e.x, e.z, H * (0.45 + n * 0.1), 0xc2a878, 0.55);
    } else if(n === 3){          // se sacude la tierra de encima
      e.sq.v = 3;
      e.cab.v = 4;
      polvo(e, e.x, e.z, 22, r * 1.4, 5);
      rafaga(e, {x:e.x, y:H*0.6, z:e.z, n:30, radio:r, tam:1.7, vel:55, sube:30, grav:240, vida:1.1, tipo:'roca', color:0x6b4a2c, op:1});
    } else {                     // destello del hacha en alto
      const c = Math.cos(e.rot), s = Math.sin(e.rot), lx = 30 * ud.esc, lz = 14 * ud.esc;
      const hx = dentro(e.x + c*lx + s*lz), hz = dentro(e.z - s*lx + c*lz);
      chispas(e, hx, H * 0.95, hz, 26, 0xfff1a8);
      boom(hx, H * 0.95, hz, H * 0.13, 0xffffcc, 0.35);
      onda(e, e.x, e.z, H * 0.7, 0xbfe67a, 0.7);
      shake = Math.max(shake, 0.4);
    }
  }
  animar(e, ud, dt, false);
  if(t >= TR_T_ENTRADA){
    e.estado = 'normal';
    e.invulnerable = false;
    e.ignoradoPorColoso = false;
    ud.rig.position.set(0, 0, 0);
    if(e.lab){ e.lastPct = -1; syncEntLabel(e); e.lab.visible = true; }
  }
}

// ---------------------------------------------------------------------
//  9) COMBATE
// ---------------------------------------------------------------------
function puntoGolpe(e){
  // Punto de impacto sobre el Coloso, del lado del troll
  const dx = e.x - npc.x, dz = e.z - npc.z, d = Math.hypot(dx, dz) || 1;
  return {x: npc.x + dx/d * 24, z: npc.z + dz/d * 24};
}

function impactoEnColoso(e, dano, fuerza){
  hurtNpc(dano);
  const q = puntoGolpe(e);
  boom(q.x, 55, q.z, 22 * fuerza, 0xffd9a0, 0.24);
  chispas(e, q.x, 55, q.z, Math.round(18 * fuerza), 0xffc24a);
  rafaga(e, {x:q.x, y:55, z:q.z, n:8, tam:2.2, vel:55, sube:55, grav:240, vida:0.8, tipo:'roca', color:0x5a6078, op:1});
  onda(e, q.x, q.z, 34 * fuerza, 0xffb060, 0.35);
  shake = Math.max(shake, 0.22 * fuerza);
}

function golpeSuelo(e, ud, n){
  // Posición de la cabeza del hacha en el mundo
  const lz = 58 * ud.esc;
  const x = dentro(e.x + Math.sin(e.rot) * lz), z = dentro(e.z + Math.cos(e.rot) * lz);
  tierra(e, x, z, n, 6, 0.8);
  polvo(e, x, z, 10, 8, 4);
  chispas(e, x, 4, z, 14, 0xffe08a);
  grieta(e, x, z, 20 * ud.esc, 5, 1.2, 0.8);
  e.sq.v += 1.4;
}

function actualizarCombate(e, ud, dt){
  const p = ud.perfil;
  const dx = npc.x - e.x, dz = npc.z - e.z, dist = Math.hypot(dx, dz) || 1;
  const reach = e.r + 36 + e.rng;
  const libre = e.cleave.fase === 0 && e.dash.fase === 0 && !e.golpe;
  let caminando = false;

  // --- Embestida ---
  if(e.dash.fase === 0){
    e.dashCd -= dt;
    if(!npc.dead && libre && e.dashCd <= 0 && dist > reach + 18 && dist < 230){
      e.dash.fase = 1; e.dash.t = 0; e.dash.hit = false;
      e.dash.dx = dx / dist; e.dash.dz = dz / dist;
      onda(e, e.x, e.z, 46, 0xffb74d, 0.45);
    }
  } else {
    e.dash.t += dt;
    if(e.dash.fase === 1){
      e.rot = turn(e.rot, Math.atan2(dx, dz), Math.min(1, dt * 8));
      e.chorro -= dt;
      if(e.chorro <= 0){ e.chorro = 0.08; polvo(e, e.x, e.z, 4, e.r, 3); }
      if(e.dash.t >= 0.32){
        e.dash.fase = 2; e.dash.t = 0;
        e.dash.x0 = e.x; e.dash.z0 = e.z;
        e.dash.d = Math.min(p.dashDist, Math.max(0, dist - (e.r + 40)));
        e.dash.dx = dx / dist; e.dash.dz = dz / dist;
        polvo(e, e.x, e.z, 12, 10, 4.5);
      }
    } else {
      const q = suave(e.dash.t / 0.34);
      e.x = clamp(e.dash.x0 + e.dash.dx * e.dash.d * q, -TR_LIM, TR_LIM);
      e.z = clamp(e.dash.z0 + e.dash.dz * e.dash.d * q, -TR_LIM, TR_LIM);
      e.chorro -= dt;
      if(e.chorro <= 0){ e.chorro = 0.05; polvo(e, e.x, e.z, 5, e.r * 0.7, 3.6); }
      if(!npc.dead && !e.dash.hit && e.dash.t > 0.17 && Math.hypot(npc.x - e.x, npc.z - e.z) <= reach + 24){
        e.dash.hit = true;
        impactoEnColoso(e, Math.round(e.dmg * 1.2), 1.7);
      }
      if(e.dash.t >= 0.34){
        e.dash.fase = 0;
        e.dashCd = p.dashCdBase + azar(0, 1.8);
        e.sq.v += 2;
        polvo(e, e.x, e.z, 12, 12, 4);
      }
    }
    return false;
  }

  // --- Salto sísmico ---
  if(e.cleave.fase === 0){
    e.cleaveCd -= dt;
    if(!npc.dead && libre && e.cleaveCd <= 0 && dist <= reach + 28){
      e.cleave.fase = 1; e.cleave.t = 0; e.cleave.hit = false;
      const r = Math.min(p.cleaveRadio, TR_PARED - Math.max(Math.abs(e.x), Math.abs(e.z)));
      onda(e, e.x, e.z, Math.max(20, r), 0xff7043, 0.48);
      polvo(e, e.x, e.z, 10, e.r, 3.5);
    }
  }
  if(e.cleave.fase === 1){
    e.cleave.t += dt;
    const t = e.cleave.t;
    if(!npc.dead && t < 0.4) e.rot = turn(e.rot, Math.atan2(dx, dz), Math.min(1, dt * 8));
    ud.rig.position.y = t > 0.18 && t < 0.48 ? Math.sin((t - 0.18) / 0.3 * PI) * 22 : 0;
    if(!e.cleave.hit && t >= 0.48){
      e.cleave.hit = true;
      const r = p.cleaveRadio;
      shake = Math.max(shake, 0.75);
      golpeSuelo(e, ud, 22);
      grieta(e, e.x, e.z, Math.min(r * 0.75, 62), 8, 1.8, 1.0);
      onda(e, e.x, e.z, r, 0xffa050, 0.55);
      onda(e, e.x, e.z, r * 0.65, 0xfff0c0, 0.4);
      tierra(e, e.x, e.z, 20, e.r, 1.2);
      polvo(e, e.x, e.z, 26, r * 0.55, 5.5);
      if(!npc.dead && Math.hypot(npc.x - e.x, npc.z - e.z) <= r + 32){
        impactoEnColoso(e, Math.round(e.dmg * p.cleaveDmgMult), 1.6);
      }
    }
    if(t >= 0.92){
      e.cleave.fase = 0;
      e.cleaveCd = p.cleaveCdBase + azar(0, 2.2);
      ud.rig.position.y = 0;
    }
    return false;
  }

  // --- Golpes normales ---
  if(e.golpe){
    const g = e.golpe, info = GOLPES[g.n];
    g.t += dt;
    const u = g.t / g.dur;
    if(!npc.dead && u < info.impacto - 0.15) e.rot = turn(e.rot, Math.atan2(dx, dz), Math.min(1, dt * 7));
    if(!g.hit && u >= info.impacto){
      g.hit = true;
      // El golpe solo conecta si el Coloso sigue cerca
      if(!npc.dead && dist <= reach + 16) impactoEnColoso(e, e.dmg, g.n === 'hachazo' ? 1.3 : 1);
      if(g.n === 'hachazo') golpeSuelo(e, ud, 12);
    }
    if(u >= 1) e.golpe = null;
  } else if(!npc.dead){
    e.rot = turn(e.rot, Math.atan2(dx, dz), Math.min(1, dt * 7));
    if(dist > reach){
      const paso = Math.min(p.spd * dt, dist - reach + 0.5);
      const nx = clamp(e.x + dx/dist * paso, -TR_LIM, TR_LIM);
      const nz = clamp(e.z + dz/dist * paso, -TR_LIM, TR_LIM);
      caminando = Math.hypot(nx - e.x, nz - e.z) > paso * 0.2;
      e.x = nx; e.z = nz;
    } else if(e.cd <= 0){
      e.cd = p.rate;
      let n = NOMBRES[Math.floor(Math.random() * NOMBRES.length)];
      if(n === e.ultimoGolpe) n = NOMBRES[(NOMBRES.indexOf(n) + 1) % NOMBRES.length];
      e.ultimoGolpe = n;
      e.golpe = {n, t:0, dur:Math.min(1.2, p.rate * 0.96), hit:false};
    }
  }
  return caminando;
}

// ---------------------------------------------------------------------
//  10) MUERTE
// ---------------------------------------------------------------------
function iniciarMuerte(e){
  const ud = e.mesh.userData;
  e.estado = 'muriendo';
  e.te = 0;
  e.hito = 0;
  e.hp = 0;
  e.hpRespaldo = 0;
  e.invulnerable = true;
  e.ignoradoPorColoso = true;
  e.golpe = null;
  e.cleave.fase = 0;
  e.dash.fase = 0;
  if(e.lab) e.lab.visible = false;
  cancelarTiros(e);
  e.acc = null;
  if(ud.roca) ud.roca.visible = false;
  if(ud.perfil.id === 'duende'){ iniciarMuerteDuende(e); log(trMsgCae(ud.perfil)); return; }
  ud.rig.rotation.y = 0;
  // Elegir hacia dónde cae de espaldas sin salirse de la arena
  const largo = e.h * 1.02;
  const cabe = rot => {
    const x = e.x - Math.sin(rot) * largo, z = e.z - Math.cos(rot) * largo;
    return Math.abs(x) <= 148 && Math.abs(z) <= 148;
  };
  e.rotCaida = e.rot;
  for(let i = 0; i <= 18; i++){
    const d = i * PI / 18;
    if(cabe(e.rot + d)){ e.rotCaida = e.rot + d; break; }
    if(cabe(e.rot - d)){ e.rotCaida = e.rot - d; break; }
  }
  e.y0 = ud.rig.position.y;
  onda(e, e.x, e.z, 50, 0xbfe67a, 0.5);
  chispas(e, e.x, e.h * 0.6, e.z, 24, 0xc8ff6a);
  log(trMsgCae(ud.perfil));
}

function soltarHacha(e, ud){
  e.mesh.updateMatrixWorld(true);
  e.mesh.attach(ud.hacha);
  const h = ud.hacha;
  // Destino: tumbada en el suelo junto a su mano
  const c = Math.cos(e.rotCaida), s = Math.sin(e.rotCaida);
  let lx = 60 * ud.esc, lz = -42 * ud.esc;
  const wx = dentro(e.x + c*lx + s*lz), wz = dentro(e.z - s*lx + c*lz);
  lx = c*(wx - e.x) - s*(wz - e.z);
  lz = s*(wx - e.x) + c*(wz - e.z);
  const fin = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(
    V(0, 1, 0), V(0.15, 0, -1).normalize(), V(-1, 0, -0.15).normalize()));
  e.arma = {p0:h.position.clone(), q0:h.quaternion.clone(), p1:V(lx, (ud.armaY || 4) * ud.esc, lz), q1:fin, toco:false};
}

function actualizarMuerte(e, ud, dt){
  e.te += dt;
  const t = e.te, H = e.h, s = ud.esc;
  const tImpacto = TR_T_TAMBALEO + TR_T_CAIDA;
  const tFade = tImpacto + TR_T_SUELO;
  e.rot = turn(e.rot, e.rotCaida, Math.min(1, dt * 9));

  // Caída con aceleración de gravedad y dos rebotes
  let caida = 0, rebote = 0;
  if(t > TR_T_TAMBALEO){
    const u = c01((t - TR_T_TAMBALEO) / TR_T_CAIDA);
    caida = u * u;
  }
  if(t > tImpacto){
    const r = t - tImpacto;
    rebote = Math.abs(Math.sin(r * 9)) * Math.exp(-r * 5) * 0.11;
  }
  const tambaleo = t < TR_T_TAMBALEO ? Math.sin(t * 14) * 0.09 * (1 - t / TR_T_TAMBALEO) : 0;
  const ang = -(PI / 2) * (caida - rebote) + tambaleo;
  const tal = -9 * s;                         // pivote en los talones
  ud.rig.rotation.x = ang;
  ud.rig.rotation.z = tambaleo * 0.6;
  const fade = c01((t - tFade) / TR_T_FADE);
  ud.rig.position.set(0,
    e.y0 * (1 - tramo(t, 0, 0.3)) + tal * Math.sin(ang) + 12 * s * Math.max(0, -Math.sin(ang)) - fade * 7,
    tal * (1 - Math.cos(ang)));

  if(!e.arma && t > 0.3) soltarHacha(e, ud);
  if(e.arma){
    const a = e.arma, u = c01((t - 0.3) / 0.75);
    ud.hacha.position.lerpVectors(a.p0, a.p1, u);
    ud.hacha.position.y = mezcla(a.p0.y, a.p1.y, u * u) - fade * 7;
    ud.hacha.quaternion.copy(a.q0).slerp(a.q1, u * u);
    if(u >= 1 && !a.toco){
      a.toco = true;
      const c = Math.cos(e.rot), sn = Math.sin(e.rot);
      const x = e.x + c*a.p1.x + sn*a.p1.z, z = e.z - sn*a.p1.x + c*a.p1.z;
      polvo(e, x, z, 12, 10, 3.5);
      chispas(e, x, 4, z, 18, 0xffe08a);
      shake = Math.max(shake, 0.25);
    }
  }

  const bx = -Math.sin(e.rot), bz = -Math.cos(e.rot);
  if(e.hito === 0 && t >= tImpacto){
    e.hito = 1;
    const cx = e.x + bx * H * 0.55, cz = e.z + bz * H * 0.55;
    shake = Math.max(shake, 1);
    grieta(e, cx, cz, H * 0.9, 10, TR_T_GRIETA, TR_T_GRIETA_FADE, Math.atan2(bz, bx));
    onda(e, cx, cz, H * 0.85, 0xc2a878, 0.7);
    onda(e, cx, cz, H * 0.55, 0xf2e2b8, 0.5);
    tierra(e, cx, cz, 34, H * 0.25, 1.1);
    for(let i = 0; i < 5; i++){
      const d = H * (0.1 + i * 0.22);
      polvo(e, e.x + bx*d, e.z + bz*d, 12, H * 0.2, 6);
    }
    e.sq.v = 2.5;
  }
  // Polvo que se posa mientras está tendido
  e.chorro -= dt;
  if(t > tImpacto + 0.3 && t < tFade && e.chorro <= 0){
    e.chorro = 0.35;
    const d = azar(0.1, 0.9) * H;
    polvo(e, e.x + bx*d, e.z + bz*d, 3, H * 0.15, 2.8);
  }

  animar(e, ud, dt, false);

  if(fade > 0){
    for(const m of ud.mats){
      if(!m.transparent){ m.transparent = true; m.needsUpdate = true; }
      m.opacity = 1 - fade;
    }
    if(e.chorro <= 0){
      e.chorro = 0.09;
      for(let i = 0; i < 3; i++){
        const d = azar(0, 1) * H;
        rafaga(e, {x:e.x + bx*d, y:6, z:e.z + bz*d, n:8, radio:H*0.14, tam:1.7, vel:8, sube:48, grav:0,
          vida:1.1, tipo:'mota', color:i ? 0x9be04a : 0xe4ff9a});
      }
    }
  }
  if(t >= tFade + TR_T_FADE){
    e.finNatural = true;
    dropEnt(e);
  }
}

// =====================================================================
//  12) OGRO: MODELO (mismo esqueleto del troll: reutiliza entrada y muerte)
// =====================================================================
const OG = {
  piel:0xd9a77c, sombra:0xb57f5b, claro:0xecc29a, cicatriz:0xa9645a, cuero:0x7a4a2a, cueroOsc:0x4c2d19,
  cuerda:0xd8c9a0, trapo:0x8f8a82, borde:0xc9b48c, metal:0x9aa3ad, hierro:0x4a4f58, madera:0x6e4526,
  maderaOsc:0x4a2d18, una:0x8a6440, hueso:0xefe3bf
};

function cuerda(L, pts, r = 0.9){ L.tubo(pts, pts.map(() => r), 5, OG.cuerda, 0.12); }

function ogroTorso(p, L){
  const R = [[-5,22,21,15], [2,27,30,17], [10,27,31,17], [17,25,24,17], [23,28,19,19],
             [30,32,20,20], [36,31,16,21], [41,23,10,17], [44,8,5,8]];
  L.loft(R, 30, OG.piel, 0.035);
  for(const s of [-1, 1]){
    L.bola(OG.piel, s*13, 28, 13, 15, 8.5, 8, 14);                 // pectorales
    L.bola(OG.sombra, s*13, 37, -10, 13, 7.5, 10, 12);                // joroba de trapecios
    L.bola(OG.cicatriz, s*14, 27.5, 21, 1.5, 1.2, 0.8, 6);
    const arco = [];
    for(let i = 0; i <= 8; i++) arco.push(enSuperficie(R, s * (0.08 + i * 0.13), 21 - Math.sin(i/8*PI) * 3, 0.6));
    L.tubo(arco, arco.map((q, i) => 0.3 + Math.sin(i/8*PI) * 0.8), 5, OG.sombra);
  }
  const om = enSuperficie(R, 0, 8, 0.2);
  L.bola(OG.cicatriz, om.x, om.y, om.z, 1.8, 2.4, 1, 8);
  // Cicatrices cosidas en la panza y el pecho
  for(const [th0, y0, th1, y1] of [[0.35, 14, 0.85, 4], [-0.9, 30, -0.4, 22], [2.6, 34, 3.5, 14]]){
    const pts = [];
    for(let i = 0; i <= 6; i++) pts.push(enSuperficie(R, mezcla(th0, th1, i/6), mezcla(y0, y1, i/6), 0.3));
    L.tubo(pts, [0.2,0.6,0.7,0.7,0.7,0.6,0.2], 4, OG.cicatriz);
    for(let i = 1; i < 6; i += 2){
      const a = pts[i];
      L.tubo([a.clone().add(V(-1.8, -1, 0.4)), a.clone().add(V(1.8, 1, 0.4))], [0.35, 0.35], 4, OG.cueroOsc);
    }
  }
  for(let i = 0; i < 40; i++){
    const q = enSuperficie(R, i * 2.39996, (i * 17 % 40), 0.05);
    const r = 0.6 + (i % 4) * 0.25;
    L.bola(i % 3 ? OG.sombra : OG.cicatriz, q.x, q.y, q.z, r, r, r, 5);
  }
  // Collar de cuerda con un colmillo colgante
  for(const s of [-1, 1]){
    const pts = [];
    for(let i = 0; i <= 10; i++){
      const u = i / 10;
      pts.push(enSuperficie(R, s * mezcla(1.25, 0, u), mezcla(42, 17, Math.pow(u, 0.85)), 1.6));
    }
    cuerda(L, pts);
  }
  const c = enSuperficie(R, 0, 15, 3.4);
  L.tubo([V(c.x, c.y + 3, c.z), V(c.x, c.y, c.z)], [1.6, 3], 7, OG.madera);
  L.pico(OG.hueso, V(c.x, c.y, c.z), V(c.x, c.y - 9, c.z + 1), 3, 7);
  L.tubo([V(c.x - 2.6, c.y + 1, c.z), V(c.x, c.y + 0.6, c.z + 3), V(c.x + 2.6, c.y + 1, c.z)], [0.7,0.7,0.7], 5, OG.cueroOsc);
}

function ogroPelvis(p, L){
  L.loft([[-11,15,12,12], [-6,23,19,16], [0,25,23,18], [5,24,23,17]], 24, OG.cuero, 0.05);
  const R = [[-1,26,27,18.5], [2,26.5,28,19], [5,26,28,18.5]];
  L.loft(R, 30, OG.cueroOsc, 0.02);
  for(let i = 0; i < 18; i++){
    const q = enSuperficie(R, i / 18 * TAU, 2, 0.5);
    L.bola(OG.metal, q.x, q.y, q.z, 0.9, 0.9, 0.9, 5);
  }
  const h = enSuperficie(R, 0, 2, 1.2);
  const marco = [[-4.5,3.4], [4.5,3.4], [4.5,-3.4], [-4.5,-3.4], [-4.5,3.4]].map(q => V(h.x+q[0], h.y+q[1], h.z));
  L.tubo(marco, [1,1,1,1,1], 6, OG.metal);
  // Bolsa gris colgada del cinto
  const b = enSuperficie(R, -0.3, 0, 3);
  cuerda(L, [V(b.x, 3, b.z), V(b.x, -3, b.z + 1)], 0.7);
  L.bola(OG.trapo, b.x, -7, b.z + 1.5, 4.4, 5.4, 3.6, 10);
  L.bola(OG.trapo, b.x, -3, b.z + 1.2, 2.2, 2.6, 2, 8);
  cuerda(L, [V(b.x - 2.6, -3.2, b.z + 2), V(b.x, -3, b.z + 4), V(b.x + 2.6, -3.2, b.z + 2)], 0.6);
}

// Faldón de piel con borde claro (se mueve como tela)
function ogroFaldon(L, ancho, largo){
  const top = ancho, bot = ancho * 0.55;
  const a = V(-top,0,0), b = V(top,0,0), c = V(bot,-largo,1.5), d = V(-bot*0.5,-largo*1.18,1.5), m = V(0,-largo*0.9,1.8);
  for(const [p1, p2, p3] of [[a,d,m], [a,m,b], [b,m,c]]){
    L.tri(p1, p2, p3, OG.cuero, 0.1);
    L.tri(p1, p3, p2, OG.cueroOsc, 0.1);
  }
  L.tubo([a, d, m, c, b], [0.9,0.9,0.9,0.9,0.9], 5, OG.borde);
}

function ogroMuslo(p, L){
  L.loft([[3,10,10,10], [-4,11.5,11.5,11.5], [-10,10,10,10], [-16,8,8.4,8.4]], 16, OG.piel, 0.05);
}
function ogroEspinilla(p, L){
  L.loft([[2,8.4,8.6,8.6], [-4,9.2,9.6,9.4], [-10,7,7.2,7.2], [-16,7,7.2,7.2]], 14, OG.piel, 0.05);
  L.loft([[-9,8.6,8.8,8.8], [-15,8.2,8.4,8.4]], 14, OG.cuero, 0.04);
  L.loft([[-9.6,9.6,9.8,9.8], [-8,9.4,9.6,9.6]], 14, OG.borde, 0.14);
  for(const y of [-11, -13.5]) cuerda(L, [...Array(13)].map((_, i) => V(Math.sin(i/12*TAU)*8.9, y + (i%2), Math.cos(i/12*TAU)*9.1)), 0.7);
}
function ogroPie(p, L){
  L.loft([[-7,10.5,15.5,9,2], [-5,10.5,15.5,9,2]], 18, OG.cueroOsc, 0.02);       // suela
  L.loft([[-5,9.8,13,8.6,1], [-1.5,8.8,9.5,8.2,1], [2,7.4,7.6,7.6,0]], 16, OG.cuero, 0.05);
  for(let i = 0; i < 4; i++){
    const x = -6.3 + i*4.2, z = 14.6 - Math.abs(i - 1.5)*1.4;
    L.bola(OG.claro, x, -3.6, z, 2.4, 2.3, 3.6, 8);
    L.pico(OG.una, V(x,-3.4,z+2.4), V(x,-4.8,z+5.6), 1.3, 5);
  }
  cuerda(L, [V(-9,-3,7), V(0,1,10), V(9,-3,7)], 0.9);
  cuerda(L, [V(-8,0,1), V(0,-1,11.5), V(8,0,1)], 0.7);
}

function ogroBrazoAlto(p, L, s){
  L.bola(OG.piel, s*1.5, -0.5, 0, 13.5, 12.5, 12.5, 16);
  L.loft([[0,10,10.5,10.5], [-7,11,12,10], [-13,9.6,10,9.6], [-20,7.4,7.6,7.8]], 16, OG.piel, 0.05);
  L.tubo([V(s*11,3,3), V(s*9,-3,9), V(s*7,-8,10)], [0.25,0.7,0.25], 4, OG.cicatriz);
}

// Antebrazo enorme con brazal de cuero, correas y hebillas
function ogroAntebrazo(p, L, s){
  L.bola(OG.sombra, 0, 0, -0.8, 7.8, 7.6, 7.8, 10);
  L.loft([[1,7.6,7.8,8], [-5,10.6,11,10.6], [-11,9.6,9.8,9.6], [-17,6.6,6.8,6.8]], 16, OG.piel, 0.05);
  L.loft([[-4,11.4,11.8,11.4], [-10,10.6,10.8,10.6], [-16.5,8,8.2,8.2]], 14, OG.cuero, 0.03);
  for(const [y, r] of [[-4,11.9], [-9.5,11.2], [-14.5,9.4]]){
    L.loft([[y-1,r,r+0.3,r], [y+1,r,r+0.3,r]], 16, OG.cueroOsc, 0.01);
    const hb = [V(s*(r+0.6),y+2,-2), V(s*(r+0.6),y+2,2), V(s*(r+0.6),y-2,2), V(s*(r+0.6),y-2,-2), V(s*(r+0.6),y+2,-2)];
    L.tubo(hb, [0.6,0.6,0.6,0.6,0.6], 5, OG.metal);
  }
}

function ogroPuno(p, L){
  L.bola(OG.piel, 0, 0, -4.6, 7.6, 8.2, 5.4, 12);
  for(let i = 0; i < 4; i++){
    const y = 5.6 - i*3.7, pts = [];
    for(let k = 0; k <= 7; k++){
      const a = -2.2 + k*0.62;
      pts.push(V(Math.sin(a)*5.4, y, Math.cos(a)*5.4));
    }
    L.tubo(pts, [2.3,2.4,2.4,2.3,2.2,2.1,1.9,1.4], 6, i % 2 ? OG.piel : OG.claro);
  }
  L.tubo([V(-5,7,-4), V(-7,8,1), V(-2,7.6,6)], [3,2.6,1.6], 7, OG.piel);
}

function ogroCabeza(p, L){
  L.loft([[-4,9.5,9,9,1], [1,13,10.5,10.5], [6,12,10,11], [11,11,9.6,11], [16,9,8,10], [19.5,4.5,4,5.5]], 22, OG.piel, 0.03);
  for(const s of [-1, 1]){
    L.bola(OG.piel, s*8, 2.6, 6.8, 4.8, 4.2, 4.2, 10);
    L.tubo([V(s*1,11,10.6), V(s*5.5,12.2,11.4), V(s*10.8,10.4,8)], [2.4,2.8,1.5], 7, OG.sombra);
    L.bola(OG.piel, s*2.8, 3.5, 12, 2.4, 2, 2.2, 8);
    L.bola(0x3a1c14, s*2.2, 2.4, 13.4, 0.9, 0.7, 0.8, 6);
    L.tubo([V(s*3.4,4.6,11.4), V(s*7,1.6,10.4), V(s*8.4,-1,9)], [0.4,0.9,0.4], 5, OG.sombra);
  }
  L.bola(0x5a2a1e, 5, 8.4, 9.3, 3.1, 2.4, 1.2, 10);                          // cuenca del ojo sano (+x)
  L.tubo([V(0,10,10), V(0,7,12), V(0,4.6,13)], [1.6,2.3,2.8], 8, OG.piel);  // nariz
  L.bola(OG.claro, 0, 4.2, 12.8, 3.4, 2.8, 2.8, 10);
  L.bola(0x2a130f, 0, -0.4, 8.8, 8, 2.2, 3, 12, 0.02);
  L.tubo([V(-8.6,-0.4,8), V(-4,1.2,11), V(0,1.4,11.6), V(4,1.2,11), V(8.6,-0.4,8)], [0.5,1.1,1.2,1.1,0.5], 6, OG.cicatriz);
  // PARCHE sobre el ojo derecho (-x), cosido y atado alrededor de la cabeza
  L.bola(OG.cueroOsc, -5.2, 8.3, 10.6, 4.4, 3.8, 1.6, 12, 0.03);
  L.tubo([V(-7.6,10,12), V(-2.8,6.6,12)], [0.5,0.5], 4, OG.cuerda);
  L.tubo([V(-7.6,6.6,12), V(-2.8,10,12)], [0.5,0.5], 4, OG.cuerda);
  cuerda(L, [V(-7.5,11,10.6), V(-2,14,10.2), V(5,16.2,7.6), V(10,15,1), V(8,12,-9), V(0,10,-11.6),
             V(-9,8,-7.6), V(-11.8,7,1), V(-9,7.4,8.6)], 0.85);
  // Cicatriz y mechones
  L.tubo([V(3,19,3), V(6.5,15,8.4), V(7.5,12,10)], [0.3,0.8,0.3], 4, OG.cicatriz);
  for(let i = 0; i < 7; i++){
    const x = (i - 3) * 1.1;
    L.pico(OG.cueroOsc, V(x,18.8,-3), V(x*2.2, 24 - Math.abs(i-3), -8), 0.8, 4);
  }
}

function ogroMandibula(p, L){
  L.loft([[-8,6,8,2,5], [-4.5,10.5,11,4,3], [-1,11.4,10.8,5,2]], 18, OG.claro, 0.04);
  L.tubo([V(-8.4,-0.6,9), V(-4,0,12), V(0,-0.2,12.6), V(4,0,12), V(8.4,-0.6,9)], [0.8,1.5,1.7,1.5,0.8], 6, OG.sombra);
  for(const s of [-1, 1]) L.pico(OG.hueso, V(s*5.8,-0.6,11.4), V(s*6.4,4.4,13), 1.7, 6);
  L.pico(OG.hueso, V(1.6,-0.2,12.2), V(1.6,2,12.4), 0.9, 4);
}

function ogroOreja(p, L, s){
  L.tubo([V(0,0,0), V(s*4,0.6,-0.8), V(s*6.5,3,-2)], [3.6,2.8,0.6], 8, OG.piel);
  L.tubo([V(s*3.6,-2,0), V(s*4.4,-4.4,0.6), V(s*5.6,-2.4,0.6)], [0.6,0.6,0.6], 5, OG.metal);
}

// Garrote con clavos: empuñadura en el origen, crece hacia +Y
function ogroGarrote(p, L){
  L.tubo([V(0,-30,0), V(0,-12,0), V(0,8,0), V(0.6,22,0), V(0,36,0.6), V(0,48,0), V(0,55,0)],
         [3, 2.4, 2.8, 4.8, 8, 8.8, 5.5], 9, OG.madera, 0.16);
  L.bola(OG.maderaOsc, 0, -31, 0, 4, 3, 4, 8);
  for(let i = 0; i < 9; i++) L.tubo([V(0,-9 + i*1.9,0), V(0,-7.8 + i*1.9,0)], [3.2,3.2], 8, i % 2 ? OG.cuero : OG.cueroOsc);
  for(const [y, r] of [[27, 7], [47, 9.3]]) L.tubo([V(0,y,0), V(0,y+2.4,0)], [r,r], 12, OG.hierro);
  for(let i = 0; i < 16; i++){
    const a = i * 2.39996, y = 31 + (i % 6) * 3.6, r = 7.4 + (y > 40 ? 1 : 0);
    const c = Math.cos(a), sn = Math.sin(a);
    L.bola(OG.hierro, c*r, y, sn*r, 1.5, 1.5, 1.5, 6);
    L.pico(OG.metal, V(c*r,y,sn*r), V(c*(r+8), y + 1.2, sn*(r+8)), 1.7, 5);
  }
  L.pico(OG.metal, V(0,55,0), V(0,64,0), 2.4, 6);
  L.bola(OG.maderaOsc, 4.4, 20, 0, 2.2, 3, 2.2, 6);
}

function buildOgro(p){
  const out = new THREE.Group(), rig = new THREE.Group(), cuerpo = new THREE.Group();
  const esc = p.alturaObj / OG_ALTO_MODELO;
  cuerpo.scale.setScalar(esc);
  rig.add(cuerpo); out.add(rig);
  const std = o => new THREE.MeshStandardMaterial(Object.assign({vertexColors:true, flatShading:true}, o));
  const matPiel = std({roughness:0.86, metalness:0.02});
  const matArma = std({roughness:0.5, metalness:0.3});
  const matOjo = new THREE.MeshStandardMaterial({color:p.ojo, emissive:p.ojo, emissiveIntensity:0.75, flatShading:true});
  const matPupila = new THREE.MeshBasicMaterial({color:0x140c04});
  const mats = [matPiel, matArma, matOjo, matPupila];
  const grupo = (padre, x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); padre.add(g); return g; };
  const pieza = (padre, fn, material = matPiel) => { const L = Lote(); fn(L); return L.malla(material, padre); };

  const pelvis = grupo(cuerpo, 0, 40, 0);
  pieza(pelvis, L => ogroPelvis(p, L));
  const cintas = [[0, 0, 29, 1, 12, 19], [0, 0, -19.5, -1, 12, 16]].map(([x, y, z, dir, an, la]) => {
    const g = grupo(pelvis, x, y, z);
    const h = grupo(g); h.scale.z = dir;
    pieza(h, L => ogroFaldon(L, an, la));
    return g;
  });
  const piernas = [-1, 1].map(s => {
    const cadera = grupo(pelvis, s*13, -6, 0);
    pieza(cadera, L => ogroMuslo(p, L));
    const rodilla = grupo(cadera, 0, -15, 0);
    pieza(rodilla, L => ogroEspinilla(p, L));
    const pie = grupo(rodilla, 0, -15, 0);
    pieza(pie, L => ogroPie(p, L));
    return {s, cadera, rodilla, pie};
  });
  const torso = grupo(pelvis);
  pieza(torso, L => ogroTorso(p, L));

  const cabeza = grupo(torso, 0, 39, 16);           // cabeza pequeña, hundida entre los hombros
  cabeza.scale.setScalar(1.08);
  pieza(cabeza, L => ogroCabeza(p, L));
  const mandibula = grupo(cabeza, 0, -0.5, 0);
  pieza(mandibula, L => ogroMandibula(p, L));
  const orejas = [-1, 1].map(s => { const g = grupo(cabeza, s*11.5, 7, 0); pieza(g, L => ogroOreja(p, L, s)); return g; });
  const ojo = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), matOjo);
  ojo.position.set(5, 8.4, 9.9); ojo.scale.set(2.3, 1.7, 1.3); cabeza.add(ojo);
  const pup = new THREE.Mesh(new THREE.SphereGeometry(0.85, 7, 5), matPupila);
  pup.position.set(4.7, 8.3, 11.1); cabeza.add(pup);
  const par = grupo(cabeza, 5, 10.2, 10.2);
  pieza(par, L => L.bola(OG.piel, 0, 0, 0, 2.9, 1, 1.7, 8));

  const brazos = [-1, 1].map(s => {
    const hombro = grupo(torso, s*31, 32, 0);
    pieza(hombro, L => ogroBrazoAlto(p, L, s));
    const codo = grupo(hombro, 0, -20, 0);
    pieza(codo, L => ogroAntebrazo(p, L, s));
    const mano = grupo(codo, 0, -19, 0);
    const puno = grupo(mano);
    pieza(puno, L => ogroPuno(p, L));
    return {s, hombro, codo, mano, puno, base:hombro.position.clone()};
  });
  const abierta = grupo(brazos[0].mano);
  pieza(abierta, L => {
    L.bola(OG.piel, 0, -1.5, 0, 5.6, 7, 7, 12);
    L.tubo([V(2,1,5), V(6,-3,7), V(6.6,-7,7.4)], [3,2.4,1.2], 7, OG.piel);
    L.pico(OG.una, V(6.6,-7,7.4), V(7,-10,8), 1.1, 4);
  });
  const dedos = [];
  for(let i = 0; i < 4; i++){
    const d = grupo(abierta, 0, -6.5, -5.2 + i*3.4);
    pieza(d, L => {
      L.tubo([V(0,0,0), V(0.4,-5,0), V(2.6,-9,0)], [2.3,2,1.4], 6, i % 2 ? OG.piel : OG.claro);
      L.pico(OG.una, V(2.5,-8.8,0), V(4.4,-12,0), 1.1, 4);
    });
    dedos.push(d);
  }
  brazos[0].puno.visible = false;
  const hacha = grupo(brazos[1].mano);              // "hacha" = arma que se suelta al morir
  pieza(hacha, L => ogroGarrote(p, L), matArma);
  const roca = grupo(brazos[0].mano, 0, -12, 2);
  pieza(roca, L => construirRoca(L), matArma);
  roca.visible = false;

  out.userData = {
    h:p.alturaObj, subtipoNombre:p.nombre, perfil:p, esc,
    rig, cuerpo, pelvis, torso, cabeza, mandibula, orejas, parpados:[par], ojos:[ojo], cintas,
    piernas, brazos, abierta, dedos, hacha, roca, mats, matPiel, matArma, matOjo,
    armaY:9.5, vahoY:80, vahoZ:28, estelaY:[58, 28], estelaZ:[0, 0], estelaCol:[1.0, 0.75, 0.45],
    motaColor:0xffc27a
  };
  return out;
}

function construirRoca(L){
  L.geo(new THREE.SphereGeometry(11, 6, 4), 0x8a8274, 0, 0, 0, 0.4, 0.3, 0.2, 1.1, 0.9, 1, 0.2);
  L.bola(0x6d665b, 6, 4, 4, 5, 5, 5, 5, 0.2);
  L.bola(0x9c9484, -5, -3, 6, 6, 4, 5, 5, 0.2);
  L.bola(0x4f7a38, 0, 9, 0, 7, 2.4, 7, 6, 0.2);
}

// =====================================================================
//  13) OGRO: POSES, ATAQUES Y COMPORTAMIENTO
// =====================================================================
const OG_GOLPES = {
  mazazo:{impacto:0.66, keys:[K(0,REPOSO),
    K(0.3,  [16,50,8,  0,0.9,-0.4,  0,0.4,0.9,   -0.25,0,0,  2,-2,1,  -18,44,8]),
    K(0.55, [6,56,-4,  0,0.25,-0.97, 0,0.97,0.25, -0.48,0,0, 0,0,1,   -14,50,-2]),
    K(0.66, [4,4,36,   0,0.5,0.87,   0,-0.87,0.5, 0.62,0,0, 12,9,1, -10,4,34]),
    K(0.84, [4,4,36,   0,0.46,0.89,  0,-0.89,0.46, 0.55,0,0, 11,9,1, -10,4,34]),
    K(1,REPOSO)]},
  molinillo:{impacto:0.5, keys:[K(0,REPOSO),
    K(0.24, [46,24,-10, 0.8,0.15,-0.58, 0.58,0,0.8,  0.1,0.55,0,   8,0,0,  -46,20,14]),
    K(0.4,  [40,24,14,  0.6,0.8,0.05,   0,0,1,       0.14,0.1,0.06, 7,2,0,  -52,24,0]),
    K(0.74, [40,24,14,  0.6,0.8,0.05,   0,0,1,       0.14,-0.1,-0.06, 7,2,0, -52,24,0]),
    K(1,REPOSO)]},
  panzazo:{impacto:0.56, keys:[K(0,REPOSO),
    K(0.34, [50,26,-4,  0.45,0.85,-0.2, -1,0,0,   0.38,0,0,   11,-7,0,  -52,24,-8]),
    K(0.56, [52,36,-8,  0.55,0.8,-0.25, -1,0,0,  -0.34,0,0,    1,21,0,  -54,34,-14]),
    K(0.72, [52,34,-8,  0.55,0.8,-0.25, -1,0,0,  -0.28,0,0,    2,19,0,  -54,32,-14]),
    K(1,REPOSO)]},
  pisoton:{impacto:0.64, keys:[K(0,REPOSO),
    K(0.45, [48,38,6,   0.2,1,0,  -1,0,0,   -0.22,0,0.12,  0,0,0,  -48,36,6]),
    K(0.64, [46,12,18,  0.1,1,0.2, -1,0,0,   0.36,0,-0.05, 10,6,0, -44,6,18]),
    K(0.82, [46,12,18,  0.1,1,0.2, -1,0,0,   0.32,0,0,     9,6,0,  -44,6,18]),
    K(1,REPOSO)]}
};
const OG_NOMBRES = ['mazazo', 'molinillo', 'panzazo', 'pisoton'];
const OG_ROCA = [   // arrancar la roca, cargarla sobre la cabeza y lanzarla
  K(0,REPOSO),
  K(0.26, [47,14,4,  0.3,1,0, -1,0,0,   0.66,-0.25,0,  13,4,0,  -18,-14,30]),
  K(0.4,  [47,14,4,  0.3,1,0, -1,0,0,   0.66,-0.25,0,  13,4,0,  -18,-14,30]),
  K(0.62, [48,22,8,  0.4,1,0, -1,0,0,  -0.3,0.5,0,      2,-3,0, -26,62,-14]),
  K(0.76, [46,20,14, 0.4,1,0, -1,0,0,   0.36,-0.55,0,   7,7,0,  -8,30,38]),
  K(1,REPOSO)];
const OG_T_ROCA = 1.6, OG_SOLTAR = 1.16, OG_VUELO = 0.7;
const OG_LIM_GIRO = 48;                 // más lejos del centro no usa el molinillo (alcanza ~131)
const OG_T_SISMO = 2.5, OG_SISMOS = [0.95, 1.5, 2.1];
const RUGIR = [46,44,10, 0.3,1,0, -1,0,0,  -0.34,0,0,  3,0,0,  -46,44,10];

// Elige la pose objetivo de los ataques del ogro (devuelve false si no ataca)
function poseOgro(e, ud, meta){
  if(e.golpe){ meta.set(samplear(OG_GOLPES[e.golpe.n].keys, e.golpe.t / e.golpe.dur)); return true; }
  if(e.dash.fase){ meta.set(samplear(OG_ROCA, e.dash.t / OG_T_ROCA)); return true; }
  if(e.cleave.fase){
    const t = e.cleave.t, m = OG_GOLPES.mazazo.keys;
    if(t < 0.5){ for(let j = 0; j < 18; j++) meta[j] = mezcla(REPOSO[j], RUGIR[j], tramo(t, 0, 0.25)); return true; }
    let i = 0;
    while(i < 2 && t > OG_SISMOS[i] + 0.1) i++;
    const ini = i ? OG_SISMOS[i-1] + 0.1 : 0.5, u = c01((t - ini) / (OG_SISMOS[i] - ini));
    if(t > OG_SISMOS[2] + 0.1) meta.set(samplear(m, mezcla(0.84, 1, c01((t - 2.2) / 0.3))));
    else meta.set(samplear(m, u < 0.75 ? mezcla(i ? 0.66 : 0.2, 0.55, u / 0.75) : mezcla(0.55, 0.66, (u - 0.75) / 0.25)));
    return true;
  }
  if(npc.dead && (e.reloj % 8) > 5){           // se burla golpeándose la palma con el garrote
    const q = Math.abs(Math.sin(e.reloj * 5));
    meta.set([14, 20 + q*14, 30,  -0.9,0.4,0.1,  0,-0.2,1,  -0.06,0,0, 0,0,0,  -14,18,30]);
    return true;
  }
  return false;
}

// Giros, levantar la pierna y otros movimientos que no caben en la pose
function extrasOgro(e, ud){
  const g = e.golpe;
  ud.rig.rotation.y = 0;
  if(g && g.n === 'molinillo') ud.rig.rotation.y = TAU * tramo(g.t / g.dur, 0.26, 0.82);
  if(g && g.n === 'pisoton'){
    const u = g.t / g.dur, alza = u < 0.45 ? tramo(u, 0.08, 0.45) : 1 - tramo(u, 0.5, 0.64);
    if(alza > 0.01) piernasA(ud, 1, 16 - ud.pelvis.position.x, 7 + alza * 20, 4 + alza * 8, -alza * 0.35);
  }
}

function golpeGarrote(e, ud, n, radio){
  const x = dentro(e.x + Math.sin(e.rot) * 84 * ud.esc), z = dentro(e.z + Math.cos(e.rot) * 84 * ud.esc);
  tierra(e, x, z, n, 7, 1);
  polvo(e, x, z, 12, 10, 4.5);
  chispas(e, x, 4, z, 16, 0xffd08a);
  grieta(e, x, z, radio, 6, 1.4, 0.8);
  onda(e, x, z, radio * 1.5, 0xf2d9a0, 0.45);
  e.sq.v += 1.6;
}

function lanzarRoca(e, ud){
  const L = Lote(), g = new THREE.Group();
  construirRoca(L);
  const m = L.malla(new THREE.MeshStandardMaterial({vertexColors:true, flatShading:true, roughness:0.9}), g);
  e.mesh.updateMatrixWorld(true);
  const o = ud.roca.getWorldPosition(new THREE.Vector3());
  const x0 = dentro(o.x), y0 = Math.max(20, o.y), z0 = dentro(o.z);
  const x1 = dentro(npc.x), z1 = dentro(npc.z), esc = ud.esc;
  m.scale.setScalar(esc);
  m.position.set(x0, y0, z0);
  marcar(e, m, OG_VUELO, (mm, pr) => {
    mm.position.set(mezcla(x0, x1, pr), mezcla(y0, 40, pr) + Math.sin(pr * PI) * 70, mezcla(z0, z1, pr));
    mm.rotation.set(pr * 9, pr * 4, pr * 6);
  });
  e.tiros.push({t:0, dur:OG_VUELO, x:x1, z:z1, mesh:m, tipo:'roca', dano:Math.round(e.dmg * 1.2)});
  onda(e, x1, z1, 34, 0xff7043, OG_VUELO);
}

function actualizarCombateOgro(e, ud, dt){
  const p = ud.perfil;
  const dx = npc.x - e.x, dz = npc.z - e.z, dist = Math.hypot(dx, dz) || 1;
  const reach = e.r + 36 + e.rng;
  const libre = e.cleave.fase === 0 && e.dash.fase === 0 && !e.golpe;
  const encarar = k => { if(!npc.dead) e.rot = turn(e.rot, Math.atan2(dx, dz), Math.min(1, dt * k)); };

  // --- Lanzamiento de roca (cuando el Coloso está lejos) ---
  if(e.dash.fase === 0){
    e.dashCd -= dt;
    if(!npc.dead && libre && e.dashCd <= 0 && dist > reach + 18){
      e.dash.fase = 1; e.dash.t = 0; e.dash.hit = false;
    }
  }
  if(e.dash.fase){
    const antes = e.dash.t;
    e.dash.t += dt;
    const t = e.dash.t;
    if(t < OG_SOLTAR) encarar(8);
    if(antes < 0.45 && t >= 0.45){              // arranca la roca del suelo
      const x = dentro(e.x + Math.sin(e.rot) * 34), z = dentro(e.z + Math.cos(e.rot) * 34);
      tierra(e, x, z, 18, 8, 1);
      grieta(e, x, z, 22, 6, 1.6, 0.8);
      ud.roca.visible = true;
      shake = Math.max(shake, 0.4);
    }
    if(!e.dash.hit && t >= OG_SOLTAR){
      e.dash.hit = true;
      if(!npc.dead) lanzarRoca(e, ud);
      ud.roca.visible = false;
    }
    if(t >= OG_T_ROCA){ e.dash.fase = 0; e.dashCd = p.dashCdBase + azar(0, 1.8); ud.roca.visible = false; }
    return false;
  }

  // --- Terremoto de garrote: rugido y tres mazazos ---
  if(e.cleave.fase === 0){
    e.cleaveCd -= dt;
    if(!npc.dead && libre && e.cleaveCd <= 0 && dist <= reach + 28){
      e.cleave.fase = 1; e.cleave.t = 0; e.cleave.n = 0;
    }
  }
  if(e.cleave.fase){
    const antes = e.cleave.t;
    e.cleave.t += dt;
    const t = e.cleave.t;
    if(t < 0.8) encarar(8);
    for(const marca of [0.12, 0.3]) if(antes < marca && t >= marca){     // rugido
      onda(e, e.x, e.z, 55, 0xffb37a, 0.5);
      chispas(e, e.x + Math.sin(e.rot)*24, 90*ud.esc, e.z + Math.cos(e.rot)*24, 14, 0xffe0c0);
      shake = Math.max(shake, 0.35);
    }
    const n = e.cleave.n;
    if(n < 3 && t >= OG_SISMOS[n]){
      e.cleave.n++;
      const r = p.cleaveRadio * (n === 2 ? 1 : 0.7);
      shake = Math.max(shake, 0.5 + n * 0.2);
      golpeGarrote(e, ud, 12 + n * 6, 26 + n * 12);
      onda(e, e.x, e.z, r, 0xffa050, 0.55);
      polvo(e, e.x, e.z, 14, r * 0.5, 5);
      if(!npc.dead && Math.hypot(npc.x - e.x, npc.z - e.z) <= r + 32){
        impactoEnColoso(e, Math.round(e.dmg * p.cleaveDmgMult * (n === 2 ? 0.4 : 0.3)), 1 + n * 0.3);
      }
    }
    if(t >= OG_T_SISMO){ e.cleave.fase = 0; e.cleaveCd = p.cleaveCdBase + azar(0, 2.2); }
    return false;
  }

  // --- Golpes normales: mazazo, molinillo, panzazo y pisotón ---
  let caminando = false;
  if(e.golpe){
    const g = e.golpe, info = OG_GOLPES[g.n];
    g.t += dt;
    const u = g.t / g.dur;
    if(u < info.impacto - 0.2) encarar(7);
    if(g.n === 'molinillo' && u > 0.28 && u < 0.8){
      e.chorro -= dt;
      if(e.chorro <= 0){ e.chorro = 0.06; polvo(e, e.x, e.z, 5, e.r, 3.5); }
    }
    if(!g.hit && u >= info.impacto){
      g.hit = true;
      if(!npc.dead && dist <= reach + 16) impactoEnColoso(e, e.dmg, g.n === 'mazazo' ? 1.5 : 1.1);
      if(g.n === 'mazazo'){ golpeGarrote(e, ud, 18, 34); shake = Math.max(shake, 0.7); }
      else if(g.n === 'molinillo'){ onda(e, e.x, e.z, 80 * ud.esc, 0xffd9a0, 0.4); shake = Math.max(shake, 0.35); }
      else if(g.n === 'panzazo'){
        const x = e.x + Math.sin(e.rot) * 44, z = e.z + Math.cos(e.rot) * 44;
        onda(e, x, z, 44, 0xfff0d0, 0.35);
        polvo(e, x, z, 16, 14, 4.5);
        e.sq.v += 3;
        shake = Math.max(shake, 0.45);
      } else {
        const c = Math.cos(e.rot), s = Math.sin(e.rot), lx = 16 * ud.esc, lz = 12 * ud.esc;
        const x = dentro(e.x + c*lx + s*lz), z = dentro(e.z - s*lx + c*lz);
        tierra(e, x, z, 16, 6, 1);
        grieta(e, x, z, 40, 7, 1.4, 0.8);
        onda(e, x, z, 66, 0xc2a878, 0.55);
        shake = Math.max(shake, 0.7);
      }
    }
    if(u >= 1) e.golpe = null;
  } else if(!npc.dead){
    encarar(7);
    if(dist > reach){
      const paso = Math.min(p.spd * dt, dist - reach + 0.5);
      const nx = clamp(e.x + dx/dist * paso, -TR_LIM, TR_LIM);
      const nz = clamp(e.z + dz/dist * paso, -TR_LIM, TR_LIM);
      caminando = Math.hypot(nx - e.x, nz - e.z) > paso * 0.2;
      e.x = nx; e.z = nz;
    } else if(e.cd <= 0){
      e.cd = p.rate;
      let n = OG_NOMBRES[Math.floor(Math.random() * OG_NOMBRES.length)];
      if(n === e.ultimoGolpe) n = OG_NOMBRES[(OG_NOMBRES.indexOf(n) + 1) % OG_NOMBRES.length];
      // Pegado al muro no gira con el garrote: se saldría de la arena
      if(n === 'molinillo' && Math.max(Math.abs(e.x), Math.abs(e.z)) > OG_LIM_GIRO) n = 'panzazo';
      e.ultimoGolpe = n;
      e.golpe = {n, t:0, dur:Math.min(1.4, p.rate * 0.9), hit:false};
    }
  }
  return caminando;
}

// Proyectiles en vuelo (roca del ogro y bombas del duende)
function actualizarTiros(e, dt){
  for(let i = e.tiros.length - 1; i >= 0; i--){
    const q = e.tiros[i];
    q.t += dt;
    if(q.t < q.dur) continue;
    e.tiros.splice(i, 1);
    const roca = q.tipo === 'roca';
    const toca = !npc.dead && Math.hypot(npc.x - q.x, npc.z - q.z) <= (roca ? 42 : 30);
    if(toca) hurtNpc(q.dano);
    if(roca){
      boom(q.x, 40, q.z, 30, 0xffd9a0, 0.3);
      rafaga(e, {x:q.x, y:40, z:q.z, n:22, tam:3.4, vel:70, sube:80, grav:260, vida:1.1, tipo:'roca', color:0x8a8274, op:1});
      polvo(e, q.x, q.z, 18, 16, 5);
      onda(e, q.x, q.z, 52, 0xffb060, 0.45);
      shake = Math.max(shake, 0.65);
    } else {
      boom(q.x, 24, q.z, 17, 0x8dff6a, 0.3);
      chispas(e, q.x, 24, q.z, 16, 0xbaff5a);
      treboles(e, q.x, 24, q.z, 9, 45, 60, 0.8, 1.6);
      polvo(e, q.x, q.z, 8, 8, 3);
      onda(e, q.x, q.z, 28, 0x6dff7a, 0.35);
      shake = Math.max(shake, 0.18);
    }
  }
}

function cancelarTiros(e){
  if(typeof fx !== 'undefined') for(const q of e.tiros) for(const f of fx) if(f.mesh === q.mesh) f.t = 0;
  e.tiros.length = 0;
}

// =====================================================================
//  14) DUENDE: MODELO (esqueleto propio, encorvado y de extremidades largas)
// =====================================================================
const DU = {
  piel:0x8fa84e, sombra:0x66803a, claro:0xb3c56c, tunica:0x4f4a24, tunicaOsc:0x35321a, capucha:0x6b3f22,
  cuero:0x5a3519, bota:0x6e4020, oro:0xf0bd3c, diente:0xfff3cf, garra:0x2f2414, boca:0x3a0f0c, trebol:0x3fbf4f
};
const DU_B1 = 12, DU_B2 = 12, DU_P1 = 11.5, DU_P2 = 11.5;

function duTorso(L){
  L.loft([[-2,7.5,6,6], [4,6.6,5.6,6.4,0.3], [10,8.6,6.6,7.6,1], [15,9.6,6,8.4,1.6], [19,5,4,5,2.4]], 18, DU.tunica, 0.07, 0.12);
  for(let i = 0; i < 14; i++){               // faldón de jirones
    const a = i / 14 * TAU, s = Math.sin(a), c = Math.cos(a);
    L.pico(i % 2 ? DU.tunica : DU.tunicaOsc, V(s*7, 1, c*5.8), V(s*9.4, -7 - (i*5 % 4), c*8.2), 2.4, 4);
  }
  L.loft([[0,8,6.6,6.8], [2.6,7.8,6.4,6.8]], 18, DU.cuero, 0.02);
  const hb = [V(-2,3,6.8), V(2,3,6.8), V(2,-0.4,6.9), V(-2,-0.4,6.9), V(-2,3,6.8)];
  L.tubo(hb, [0.55,0.55,0.55,0.55,0.55], 5, DU.oro);
  for(let i = 0; i < 4; i++){                // cordones del pecho
    const y = 6 + i*2.6, z = 6.6 + i*0.5;
    L.tubo([V(-1.8,y,z), V(1.8,y+2,z+0.3)], [0.35,0.35], 4, DU.cuero);
    L.tubo([V(1.8,y,z), V(-1.8,y+2,z+0.3)], [0.35,0.35], 4, DU.cuero);
  }
  L.bola(DU.cuero, -7.2, -1, 3, 3, 3.6, 2.6, 8);                    // bolsita
  L.bola(DU.oro, -7.2, 0.6, 5.4, 0.9, 0.9, 0.6, 6);
  L.tubo([V(5,1,6), V(5.6,-4,7), V(6,-6,7)], [0.3,0.3,0.3], 4, DU.cuero);
  for(const dx of [-0.9, 0.9]) L.bola(DU.trebol, 6+dx, -7, 7, 1.1, 1.1, 0.4, 6);
  L.bola(DU.trebol, 6, -5.8, 7, 1.1, 1.1, 0.4, 6);                  // amuleto de trébol
  for(let i = 0; i < 9; i++){                // cuello de la capucha en picos
    const a = i / 9 * TAU, s = Math.sin(a), c = Math.cos(a);
    L.pico(DU.capucha, V(s*4.5,18.5,c*3.6+2), V(s*10,13.5,c*8+1), 3, 4);
  }
}

function duCabeza(L){
  L.loft([[-1,3.6,4,3,2], [2,7,7,5.5,1], [6,8.8,7.6,7.6], [11,8.4,7.2,8.4], [15,5.6,5,6.4]], 18, DU.piel, 0.03);
  for(const s of [-1, 1]){
    L.bola(DU.piel, s*5, 4, 5.4, 2.8, 2.6, 2.6, 8);                                     // pómulos
    L.tubo([V(s*1,10,8), V(s*3.6,11.6,8.2), V(s*7.6,11.4,5.6)], [1.5,1.6,0.6], 6, DU.sombra); // cejas pícaras
    L.bola(0x25300f, s*3.4, 8.2, 6.9, 2.6, 2.2, 1, 9);
    for(let i = 0; i < 2; i++) L.tubo([V(s*5.6,6.6 - i*1.4,7.2), V(s*8,5.4 - i*1.8,5.6)], [0.3,0.15], 4, DU.sombra);
  }
  L.tubo([V(0,8,7.4), V(0,6,10), V(0,4.6,12.6), V(0,3,13.6)], [1.3,1.5,1.1,0.2], 7, DU.claro);   // nariz ganchuda
  L.bola(DU.sombra, 1, 5.6, 11.4, 0.6, 0.6, 0.6, 5);                                             // verruga
  L.bola(DU.boca, 0, 1.6, 6.4, 5.8, 2, 2.2, 12, 0.02);                                           // sonrisa
  L.tubo([V(-6.6,4.2,5.4), V(-3.4,2.8,8.2), V(0,2.6,8.8), V(3.4,2.8,8.2), V(6.6,4.2,5.4)], [0.4,0.7,0.7,0.7,0.4], 5, DU.sombra);
  for(let i = 0; i < 8; i++){
    const x = -4.6 + i*1.32, z = 8.6 - Math.abs(x)*0.22;
    L.pico(DU.diente, V(x,2.7,z), V(x,0.6 + (i % 2)*0.5,z+0.2), 0.65, 4);
  }
  // Capucha en punta que cae hacia atrás
  L.loft([[11.5,9.4,6.6,9.6,-0.6], [15,7.4,5.6,8,-1.4], [18,4.6,3.6,5,-2.6]], 16, DU.capucha, 0.05, 0.12);
  L.tubo([V(0,17,-2.6), V(0,21.5,-5), V(0,23,-9.5), V(0,20.5,-13)], [4.4,2.8,1.5,0.3], 7, DU.capucha);
  L.tubo([V(-8.8,11.6,2), V(-5,13,6), V(0,13.6,6.6), V(5,13,6), V(8.8,11.6,2)], [0.8,0.9,0.9,0.9,0.8], 5, DU.cuero);
  for(const s of [-1, 1]) L.tubo([V(s*8,10,-1), V(s*9.6,5,-2), V(s*9,0,-1)], [1,0.7,0.2], 4, 0x2c2412);  // mechones
}

function duMandibula(L){
  L.loft([[-4.6,0.6,8.4,-5,0], [-3,3.4,8,1,0], [0,5.8,7,2,0]], 14, DU.claro, 0.03);
  for(let i = 0; i < 6; i++){
    const x = -3.4 + i*1.36, z = 7.4 - Math.abs(x)*0.25;
    L.pico(DU.diente, V(x,-0.2,z), V(x,1.7,z+0.3), 0.6, 4);
  }
}

function duOreja(L, s){
  L.tubo([V(0,0,0), V(s*5,1,-1), V(s*10,3.4,-2.6), V(s*15,7.6,-4)], [2.8,2.5,1.5,0.15], 6, DU.piel);
  L.tubo([V(s*1.6,0.3,1.8), V(s*6,1.8,0.8), V(s*11,4.6,-1.6)], [1.3,1.1,0.2], 5, 0xb07a52);
  L.tubo([V(s*5,-1.6,0), V(s*5.6,-3.8,0.4), V(s*6.8,-1.8,0.4)], [0.45,0.45,0.45], 5, DU.oro);
}

function duMano(L, s){
  L.bola(DU.piel, 0, -1.8, 0, 2.2, 2.8, 2.8, 8);
  for(let i = 0; i < 3; i++){
    const z = -2 + i*2;
    L.tubo([V(0,-3,z), V(0.3*s,-6,z*1.35), V(0,-8,z*1.5 + 1.4)], [1.05,0.85,0.6], 5, i === 1 ? DU.claro : DU.piel);
    L.pico(DU.garra, V(0,-7.8,z*1.5 + 1.2), V(0,-9.6,z*1.5 + 4.6), 0.65, 4);
  }
  L.tubo([V(-s*1,-1,2), V(-s*2.6,-3,4.4)], [1.1,0.7], 5, DU.piel);
  L.pico(DU.garra, V(-s*2.6,-3,4.4), V(-s*3,-4.6,6.6), 0.6, 4);
}

function buildDuende(p){
  const out = new THREE.Group(), rig = new THREE.Group(), cuerpo = new THREE.Group();
  const esc = p.alturaObj / DU_ALTO_MODELO;
  cuerpo.scale.setScalar(esc);
  rig.add(cuerpo); out.add(rig);
  const matPiel = new THREE.MeshStandardMaterial({vertexColors:true, flatShading:true, roughness:0.85, metalness:0.03});
  const matOjo = new THREE.MeshStandardMaterial({color:p.ojo, emissive:p.ojo, emissiveIntensity:0.9, flatShading:true});
  const matPupila = new THREE.MeshBasicMaterial({color:0x140c04});
  const mats = [matPiel, matOjo, matPupila];
  const grupo = (padre, x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); padre.add(g); return g; };
  const pieza = (padre, fn) => { const L = Lote(); fn(L); return L.malla(matPiel, padre); };

  const pelvis = grupo(cuerpo, 0, 22, 0);
  pieza(pelvis, L => L.loft([[-4,4.6,4,4], [0,7,5.6,5.8], [3,6.6,5.2,5.6]], 14, DU.tunicaOsc, 0.05));
  const piernas = [-1, 1].map(s => {
    const cadera = grupo(pelvis, s*4.6, -2, 0);
    pieza(cadera, L => L.loft([[1,3.4,3.4,3.4], [-5,3,3,3], [-11.5,2.3,2.4,2.4]], 10, DU.tunicaOsc, 0.08));
    const rodilla = grupo(cadera, 0, -DU_P1, 0);
    pieza(rodilla, L => {
      L.bola(DU.tunicaOsc, 0, 0, 0.3, 2.5, 2.5, 2.5, 8);
      L.loft([[0,2.3,2.4,2.4], [-5,2,2,2], [-11.5,1.8,1.9,1.9]], 10, DU.tunica, 0.06);
      L.loft([[-5.4,3.4,3.6,3.6], [-3.8,3.7,3.9,3.9]], 10, DU.cuero, 0.04);                 // vuelta de la bota
      L.loft([[-11.5,2.6,2.8,2.8], [-5,3,3.2,3.2]], 10, DU.bota, 0.04);
    });
    const pie = grupo(rodilla, 0, -DU_P2, 0);
    pieza(pie, L => {       // bota con punta rizada; la planta queda en y = -3
      L.loft([[-3,3.4,8,3.6,0.6], [-0.8,3.2,6.6,3.4,0.4], [1.4,2.7,3,3,0]], 12, DU.bota, 0.03);
      L.tubo([V(0,-1.8,7), V(0,-1.6,10), V(0,0.4,11.6), V(0,2.2,10.6)], [2.1,1.4,0.9,0.3], 6, DU.bota);
      L.bola(DU.oro, 0, 2.4, 10.4, 0.9, 0.9, 0.9, 6);
    });
    return {s, cadera, rodilla, pie};
  });
  const torso = grupo(pelvis, 0, 2, 0);
  pieza(torso, duTorso);
  const cabeza = grupo(torso, 0, 18, 4);
  pieza(cabeza, duCabeza);
  const mandibula = grupo(cabeza, 0, 0.6, 1);
  pieza(mandibula, duMandibula);
  const orejas = [-1, 1].map(s => { const g = grupo(cabeza, s*8, 7.4, 0); pieza(g, L => duOreja(L, s)); return g; });
  const ojos = [];
  for(const s of [-1, 1]){
    const ojo = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), matOjo);
    ojo.position.set(s*3.4, 8.2, 7.4); ojo.scale.set(2, 1.7, 1.1); cabeza.add(ojo); ojos.push(ojo);
    const pup = new THREE.Mesh(new THREE.SphereGeometry(1, 6, 5), matPupila);
    pup.position.set(s*3.2, 8.1, 8.5); pup.scale.set(0.45, 1.05, 0.4); cabeza.add(pup);
  }
  const brazos = [-1, 1].map(s => {
    const hombro = grupo(torso, s*9.4, 14, 1.5);
    pieza(hombro, L => {
      L.bola(DU.tunica, 0, 0, 0, 3.4, 3.2, 3.2, 8);
      L.loft([[0,2.8,2.8,2.8], [-7,2.3,2.3,2.3]], 10, DU.tunica, 0.08);
      for(let i = 0; i < 6; i++){
        const a = i/6*TAU;
        L.pico(DU.tunicaOsc, V(Math.sin(a)*2,-6,Math.cos(a)*2), V(Math.sin(a)*3.2,-10,Math.cos(a)*3.2), 1.2, 4);
      }
      L.loft([[-6,1.7,1.7,1.7], [-12,1.5,1.5,1.5]], 8, DU.piel, 0.04);
    });
    const codo = grupo(hombro, 0, -DU_B1, 0);
    pieza(codo, L => {
      L.bola(DU.sombra, 0, 0, -0.3, 1.8, 1.8, 1.8, 7);
      L.loft([[0,1.6,1.6,1.6], [-6,2.4,2.4,2.4], [-12,1.3,1.3,1.3]], 9, DU.piel, 0.05);
      L.loft([[-10.4,2,2,2], [-7.4,2.5,2.5,2.5]], 9, DU.cuero, 0.02);
    });
    const mano = grupo(codo, 0, -DU_B2, 0);
    pieza(mano, L => duMano(L, s));
    return {s, hombro, codo, mano, base:hombro.position.clone()};
  });

  out.userData = {
    h:p.alturaObj, subtipoNombre:p.nombre, perfil:p, esc,
    rig, cuerpo, pelvis, torso, cabeza, mandibula, orejas, ojos, piernas, brazos,
    mats, matPiel, matOjo, motaColor:0x7dff8a
  };
  return out;
}

// =====================================================================
//  15) DUENDE: TRÉBOLES, MONEDAS, TAJOS Y BOMBAS
// =====================================================================
// Ráfaga instanciada de tréboles (o monedas) que giran y caen
function treboles(e, x, y, z, n, vel, sube, vida, tam, moneda){
  let geo;
  if(moneda) geo = new THREE.CylinderGeometry(1.2, 1.2, 0.4, 9);
  else {
    const L = Lote(), g = new THREE.Group();
    for(let i = 0; i < 3; i++){
      const a = i * TAU / 3;
      L.bola(0xffffff, Math.cos(a)*1.1, 0, Math.sin(a)*1.1, 1.15, 0.3, 1.15, 7, 0);
    }
    L.tubo([V(0,0,0), V(0.4,-1.6,0), V(1.2,-2.4,0)], [0.25,0.25,0.2], 4, 0xffffff, 0);
    const m = L.malla(new THREE.MeshBasicMaterial(), g);
    geo = m.geometry;
    m.material.dispose();
  }
  const mat = new THREE.MeshBasicMaterial({color:moneda ? 0xffcf3a : DU.trebol, transparent:true, depthWrite:false});
  const im = new THREE.InstancedMesh(geo, mat, n);
  im.frustumCulled = false;
  const datos = [];
  for(let i = 0; i < n; i++){
    const a = azar(0, TAU), v = azar(0.3, 1) * vel;
    datos.push({vx:Math.cos(a)*v, vz:Math.sin(a)*v, vy:azar(0.3, 1)*sube, g:azar(0, TAU), k:azar(0.7, 1.3)*tam});
  }
  const d = new THREE.Object3D();
  const poner = (m, pr) => {
    const s = pr * vida;
    for(let i = 0; i < n; i++){
      const q = datos[i];
      let h = y + q.vy*s - 0.5*(moneda ? 220 : 90)*s*s;
      if(h < 1) h = 1;
      d.position.set(dentro(x + q.vx*s), h, dentro(z + q.vz*s));
      d.rotation.set(q.g + s*7, q.g*2, q.g + s*5);
      d.scale.setScalar(q.k * (1 - pr*pr*0.7));
      d.updateMatrix();
      m.setMatrixAt(i, d.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
    mat.opacity = 1 - pr*pr*pr;
    if(pr >= 1 && m.dispose) m.dispose();
  };
  poner(im, 0);
  marcar(e, im, vida, poner);
}

// Arco luminoso de un zarpazo
function tajo(e, x, y, z, rumbo, incl, color){
  const m = new THREE.Group();
  for(let i = -1; i <= 1; i++){
    const g = new THREE.RingGeometry(9 + i*2.6, 10 + i*2.6, 14, 1, -1.15, 2.3);
    const r = new THREE.Mesh(g, new THREE.MeshBasicMaterial({color, transparent:true, side:THREE.DoubleSide,
      depthWrite:false, blending:THREE.AdditiveBlending}));
    m.add(r);
  }
  m.position.set(dentro(x), y, dentro(z));
  m.rotation.set(-0.35, rumbo, incl);
  marcar(e, m, 0.22, (mm, pr) => {
    mm.scale.setScalar(0.7 + pr * 0.6);
    for(const r of mm.children) r.material.opacity = 1 - pr;
  });
}

function lanzarBomba(e, ud, k){
  const m = new THREE.Mesh(new THREE.SphereGeometry(3.4, 8, 6),
    new THREE.MeshStandardMaterial({color:0x2f8f3a, emissive:0x46d84a, emissiveIntensity:0.7, flatShading:true}));
  const x0 = dentro(e.x), z0 = dentro(e.z), y0 = 34;
  const x1 = dentro(npc.x + (k - 1) * 14 * Math.cos(e.rot)), z1 = dentro(npc.z - (k - 1) * 14 * Math.sin(e.rot));
  const vuelo = 0.55;
  m.position.set(x0, y0, z0);
  marcar(e, m, vuelo, (mm, pr) => {
    mm.position.set(mezcla(x0, x1, pr), mezcla(y0, 24, pr) + Math.sin(pr * PI) * 46, mezcla(z0, z1, pr));
    mm.rotation.set(pr * 12, 0, pr * 8);
    mm.material.emissiveIntensity = 0.5 + Math.abs(Math.sin(pr * 30)) * 0.8;
  });
  e.tiros.push({t:0, dur:vuelo, x:x1, z:z1, mesh:m, tipo:'bomba', dano:Math.round(e.dmg * 0.6)});
}

// =====================================================================
//  16) DUENDE: ANIMACIÓN
// =====================================================================
// Pose: [0-2] mano derecha (-x)  [3-5] mano izquierda (+x)  [6-8] giro del torso
// [9] agacharse  [10] avance  [11] altura  [12] cabeza  [13] boca
const DG   = [-15,9,13,   15,9,13,    0.4,0,0,    2,0,0,     -0.1,0.1];
const DRUN = [-17,6,2,    17,6,2,     0.7,0,0,    3,0,0,     -0.45,0.2];
const DRIE = [-17,28,8,   17,28,8,   -0.12,0,0,   0,0,0,     -0.4,0.6];
const DBAI = [-19,30,2,   19,30,2,    0.05,0,0,   1,0,0,     -0.15,0.5];
const DCAE = [-20,20,4,   20,20,4,   -0.2,0,0,    0,0,0,      0.25,0.4];
const DU_ACC = {
  zarpas:{dur:0.48, golpes:[0.34, 0.68], keys:[K(0,DG),
    K(0.2,  [-19,27,0,  12,9,15,   0.15,0.55,0,  3,0,0,   -0.1,0.4]),
    K(0.36, [9,8,19,    15,12,6,   0.6,-0.55,0,  4,14,3,  -0.3,0.5]),
    K(0.52, [-10,9,14,  19,27,0,   0.2,-0.5,0,   3,8,0,   -0.1,0.4]),
    K(0.7,  [-15,12,6,  -9,8,19,   0.6,0.55,0,   4,16,3,  -0.3,0.5]),
    K(1,DG)]},
  mordisco:{dur:0.5, golpes:[0.56], keys:[K(0,DG),
    K(0.3,  [-17,6,6,   17,6,6,    0.75,0,0,    8,-6,0,   -0.55,0.3]),
    K(0.56, [-8,20,19,  8,20,19,   0.65,0,0,    0,26,16,  -0.5,0.95]),
    K(0.68, [-8,18,18,  8,18,18,   0.7,0,0,     2,25,12,   0.1,0.05]),
    K(1,DG)]},
  torbellino:{dur:0.52, golpes:[0.3, 0.52, 0.74], keys:[K(0,DG),
    K(0.2,  [-21,15,2,  21,15,2,   0.3,0,0,     5,4,0,    -0.3,0.5]),
    K(0.8,  [-23,16,6,  23,13,-4,  0.3,0,0,     2,12,7,   -0.3,0.7]),
    K(1,DG)]}
};
const DU_SALTO = [K(0,DG),
  K(0.22, [-16,6,-4,  16,6,-4,   0.7,0,0,     8,-4,0,   -0.5,0.2]),
  K(0.45, [-14,34,6,  14,34,6,  -0.1,0,0,     0,0,0,    -0.3,0.8]),
  K(0.78, [-9,6,20,   9,6,20,    0.8,0,0,     2,6,0,    -0.3,0.8]),
  K(1,DG)];
const DU_BOMBA = [K(0,DG),
  K(0.2,  [-9,4,2,    15,10,12,  0.5,0.2,0,   5,0,0,    -0.2,0.2]),
  K(0.36, [-18,30,-8, 15,14,14,  0,0.6,0,     1,0,0,    -0.2,0.5]),
  K(0.46, [-6,20,22,  15,8,10,   0.55,-0.45,0, 3,4,0,   -0.3,0.6]),
  K(0.56, [-18,30,-8, 15,14,14,  0,0.6,0,     1,0,0,    -0.2,0.5]),
  K(0.66, [-6,20,22,  15,8,10,   0.55,-0.45,0, 3,4,0,   -0.3,0.6]),
  K(0.76, [-18,30,-8, 15,14,14,  0,0.6,0,     1,0,0,    -0.2,0.5]),
  K(0.86, [-6,20,22,  15,8,10,   0.55,-0.45,0, 3,4,0,   -0.3,0.6]),
  K(1,DG)];
const DU_T_SALTO = 0.75, DU_T_BOMBA = 1.3, DU_SUELTAS = [0.46, 0.66, 0.86], DU_T_MUERTE = 4.2;
const duMeta = new Float32Array(14), duTmp = new Float32Array(14);

function duMuestra(keys, u){
  let i = 0;
  while(i < keys.length - 2 && u > keys[i+1].t) i++;
  const a = keys[i], b = keys[i+1], k = suave((u - a.t) / (b.t - a.t));
  for(let j = 0; j < 14; j++) duTmp[j] = mezcla(a.p[j], b.p[j], k);
  return duTmp;
}

function duBrazo(br, x, y, z){
  tT.set(x, y, z);
  tS.copy(br.base);
  tD.copy(tT).sub(tS);
  const d = tD.length(), sobra = Math.min(5, Math.max(0, d - 23));
  tS.addScaledVector(tD, sobra / (d || 1));
  br.hombro.position.copy(tS);
  ik(br.hombro, br.codo, tS, tT, DU_B1, DU_B2, br.s * 1, -0.3, -0.5);
}

function animarDuende(e, ud, dt, corriendo){
  const vivo = e.estado !== 'muriendo';
  const furia = vivo && e.hp < e.max * TR_FURIA;
  e.reloj += dt * (furia ? 1.5 : 1);
  e.andar += ((corriendo ? 1 : 0) - e.andar) * Math.min(1, dt * 12);
  const w = e.andar, t = e.reloj;
  const antes = e.fase;
  if(corriendo) e.fase = (e.fase + dt * 3.6) % 1;
  const ciclo = e.fase * TAU;
  let k = 22;

  duMeta.set(DG);
  if(e.estado === 'invocando'){
    if(e.te > 2.15) duMeta.set(DRIE);
    else if(e.te > 1.2) duMeta.set(DBAI);
  } else if(!vivo){
    duMeta.set(DCAE);
    k = 10;
    if(e.te > 1.2 && e.te < 2.6){             // pataleo de despedida
      duMeta[1] += Math.sin(e.te * 14) * 5 * (1 - tramo(e.te, 1.8, 2.6));
      duMeta[4] -= Math.sin(e.te * 14) * 5 * (1 - tramo(e.te, 1.8, 2.6));
    }
  } else if(e.acc){
    const a = e.acc;
    duMeta.set(a.tipo === 'salto' ? duMuestra(DU_SALTO, a.t / DU_T_SALTO)
      : a.tipo === 'bombas' ? duMuestra(DU_BOMBA, a.t / DU_T_BOMBA)
      : a.tipo === 'finta' ? duMuestra([K(0,DG), K(0.5,DRIE), K(1,DG)], a.t / a.dur)
      : duMuestra(DU_ACC[a.tipo].keys, a.t / a.dur));
    k = 34;
  } else if(npc.dead){                        // baile de victoria
    for(let j = 0; j < 14; j++) duMeta[j] = DBAI[j];
    duMeta[1] += Math.sin(t * 9) * 8; duMeta[4] -= Math.sin(t * 9) * 8;
    duMeta[7] = Math.sin(t * 4.5) * 0.5;
    duMeta[11] = Math.abs(Math.sin(t * 9)) * 7;
  } else {
    for(let j = 0; j < 14; j++) duMeta[j] = mezcla(DG[j], DRUN[j], w);
    // Tic nervioso: se frota las manos y suelta una risita
    if(w < 0.3 && (t % 3.4) > 2.5){
      duMeta[0] = -3 + Math.sin(t * 22) * 2; duMeta[3] = 3 + Math.sin(t * 22) * 2;
      duMeta[1] = duMeta[4] = 11; duMeta[13] = 0.45;
    }
    duMeta[2] += w * Math.sin(ciclo) * 8;
    duMeta[5] -= w * Math.sin(ciclo) * 8;
    duMeta[7] += w * Math.sin(ciclo) * 0.22;
    duMeta[1] += Math.sin(t * 5) * 0.8; duMeta[4] += Math.sin(t * 5 + 1) * 0.8;
  }
  const f = Math.min(1, dt * k);
  for(let j = 0; j < 14; j++) e.pose[j] += (duMeta[j] - e.pose[j]) * f;
  const a = e.pose;

  const bote = w * Math.abs(Math.sin(ciclo)) * 3 + (vivo ? Math.sin(t * 6) * 0.35 : 0);
  ud.pelvis.position.set(w * Math.cos(ciclo) * 1.2, 22 - a[9] + bote + a[11], 0);
  ud.cuerpo.position.z = a[10];
  ud.torso.rotation.set(a[6], a[7], a[8] + (vivo ? Math.sin(t * 2.3) * 0.05 : 0));
  for(let i = 0; i < 2; i++){
    const l = ud.piernas[i], fase = (e.fase + i * 0.5) % 1;
    let z = i ? -3 : 4, y = 3, punta = 0;
    if(w > 0.02){
      let zr, yr = 3, pr = 0;
      if(fase < 0.5) zr = 9 - 18 * (fase / 0.5);
      else { const u = (fase - 0.5) / 0.5; zr = -9 + 18 * suave(u); yr += Math.sin(u * PI) * 9; pr = Math.sin(u * TAU) * 0.6; }
      z = mezcla(z, zr, w); y = mezcla(y, yr, w); punta = pr * w;
    }
    y += a[11];                                // al saltar recoge los pies
    if(a[11] > 2) y += Math.min(6, a[11] * 0.3);
    tS.copy(l.cadera.position);
    tT.set(l.s * 6.4 - ud.pelvis.position.x, y - ud.pelvis.position.y, z);
    ik(l.cadera, l.rodilla, tS, tT, DU_P1, DU_P2, l.s * 0.45, 0, 1);
    q2.copy(l.cadera.quaternion).multiply(l.rodilla.quaternion).invert();
    q1.setFromUnitVectors(tD.set(0, 0, 1), tE.set(l.s * 0.2, -Math.sin(punta), Math.cos(punta)).normalize());
    l.pie.quaternion.copy(q2).multiply(q1);
    if(corriendo && fase < (antes + i * 0.5) % 1) polvo(e, e.x, e.z, 3, 4, 1.5);
  }
  for(let i = 0; i < 2; i++){
    const br = ud.brazos[i];
    duBrazo(br, a[i*3], a[i*3+1], a[i*3+2]);
    br.mano.rotation.set(-0.35, 0, br.s * (0.25 + Math.sin(t * 7 + i * 2) * 0.18));
  }

  const golpeado = c01(e.hitT / 0.25);
  const aplasta = resorte(e.sq, 0, 260, 13, dt);
  ud.torso.scale.set(1 + aplasta * 0.5, 1 - aplasta, 1 + aplasta * 0.5);
  ud.torso.rotation.x -= golpeado * 0.35;
  ud.matPiel.emissive.setHex(0xffffff);
  ud.matPiel.emissiveIntensity = golpeado * 0.35;
  const ladeo = vivo && !e.acc && (t % 4.2) > 3.2 ? 0.34 : 0;
  ud.cabeza.rotation.set(a[12] - a[6] * 0.45 - golpeado * 0.3,
    (e.acc || !vivo ? 0 : Math.sin(t * 2.1) * 0.3 * (1 - w)) - a[7] * 0.6,
    ladeo + resorte(e.cab, 0, 110, 8, dt));
  ud.mandibula.rotation.x = c01(a[13]) * 0.55 + (a[13] > 0.4 && vivo ? Math.abs(Math.sin(t * 18)) * 0.15 : 0);
  const or = resorte(e.ore, w * Math.abs(Math.sin(ciclo)) * 0.4 + golpeado * 0.5, 150, 6, dt);
  const tic = Math.max(0, Math.sin(t * 2.9) - 0.9) * 3;
  ud.orejas[0].rotation.set(0, -w * 0.3, or + tic);
  ud.orejas[1].rotation.set(0, w * 0.3, -or);
  const cierra = !vivo ? tramo(e.te, 1.8, 2.6) : (t % 2.9) < 0.1 ? 1 : 0;
  for(const o of ud.ojos) o.scale.y = 1.7 * (1 - cierra * 0.9);
  ud.matOjo.emissive.setHex(furia ? 0xff2a00 : ud.perfil.ojo);
  ud.matOjo.color.setHex(furia ? 0xff6a2a : ud.perfil.ojo);
  ud.matOjo.emissiveIntensity = furia ? 1.5 : 0.9 * (1 - cierra);
}

// =====================================================================
//  17) DUENDE: APARICIÓN, COMBATE Y MUERTE
// =====================================================================
function iniciarEntradaDuende(e){
  const ud = e.mesh.userData;
  e.estado = 'invocando';
  e.te = 0; e.hito = 0;
  e.invulnerable = true;
  e.ignoradoPorColoso = true;
  e.rot = Math.atan2(npc.x - e.x, npc.z - e.z);
  ud.rig.position.y = -e.h * 1.8;
  if(e.lab) e.lab.visible = false;
  onda(e, e.x, e.z, 34, 0x4dff6a, 1.1);
  grieta(e, e.x, e.z, 22, 5, 2.4, 0.8);
}

function actualizarEntradaDuende(e, ud, dt){
  const antes = e.te;
  e.te += dt;
  const t = e.te, pasa = m => antes < m && t >= m;
  e.chorro -= dt;
  if(t < 1.2 && e.chorro <= 0){               // remolino mágico de aviso
    e.chorro = 0.09;
    const a = t * 11, r = 24 * (1 - t / 1.5);
    treboles(e, e.x + Math.cos(a)*r, 3, e.z + Math.sin(a)*r, 2, 10, 55, 0.8, 1.3);
    rafaga(e, {x:e.x - Math.cos(a)*r, y:3, z:e.z - Math.sin(a)*r, n:5, tam:1.2, vel:8, sube:50, grav:0,
      vida:0.7, tipo:'mota', color:0x9dff6a});
  }
  if(pasa(0.4)) onda(e, e.x, e.z, 26, 0xffd84a, 0.7);
  if(pasa(1.2)){                              // ¡salta fuera dando volteretas!
    tierra(e, e.x, e.z, 14, 6, 1);
    boom(e.x, 8, e.z, 22, 0x8dff6a, 0.35);
    treboles(e, e.x, 6, e.z, 22, 55, 110, 1.1, 1.8);
    treboles(e, e.x, 6, e.z, 10, 40, 110, 1, 1.5, true);
    shake = Math.max(shake, 0.3);
  }
  const u = c01((t - 1.2) / 0.7);
  ud.rig.position.y = t < 1.2 ? -e.h * 1.8 : u < 1 ? mezcla(-e.h, 0, u) + Math.sin(u * PI) * 46 : 0;
  ud.rig.rotation.y = u < 1 ? TAU * 2 * suave(u) : 0;
  if(pasa(1.9)){ e.sq.v = 4; e.cab.v = 5; polvo(e, e.x, e.z, 12, 8, 2.6); onda(e, e.x, e.z, 30, 0xd8ff9a, 0.45); }
  if(pasa(2.4)) chispas(e, e.x, e.h, e.z, 16, 0xffe680);
  animarDuende(e, ud, dt, false);
  if(t >= TR_T_ENTRADA){
    e.estado = 'normal';
    e.invulnerable = false;
    e.ignoradoPorColoso = false;
    ud.rig.position.set(0, 0, 0);
    ud.rig.rotation.set(0, 0, 0);
    if(e.lab){ e.lastPct = -1; syncEntLabel(e); e.lab.visible = true; }
  }
}

function moverDuende(e, x, z){
  const nx = clamp(x, -TR_LIM, TR_LIM), nz = clamp(z, -TR_LIM, TR_LIM);
  const movio = Math.hypot(nx - e.x, nz - e.z);
  e.x = nx; e.z = nz;
  return movio;
}

function actualizarCombateDuende(e, ud, dt){
  const p = ud.perfil;
  const dx = npc.x - e.x, dz = npc.z - e.z, dist = Math.hypot(dx, dz) || 1;
  const reach = e.r + 36 + e.rng;
  const rumbo = Math.atan2(dx, dz);
  e.dashCd -= dt;
  e.cleaveCd -= dt;
  ud.rig.position.y = 0;
  ud.rig.rotation.set(0, 0, 0);

  if(npc.dead){
    if(e.acc && e.acc.tipo !== 'finta') e.acc = null;
    if(!e.acc) return false;
  }
  if(!e.acc){
    e.rot = turn(e.rot, rumbo, Math.min(1, dt * 14));
    if(e.dashCd <= 0 && dist > reach + 22){
      e.acc = {tipo:'salto', t:0, dur:DU_T_SALTO, x0:e.x, z0:e.z, hecho:false,
        x1:clamp(npc.x - dx/dist * reach * 0.8, -TR_LIM, TR_LIM), z1:clamp(npc.z - dz/dist * reach * 0.8, -TR_LIM, TR_LIM)};
      onda(e, e.x, e.z, 22, 0x8dff6a, 0.35);
    } else if(e.cleaveCd <= 0 && dist <= p.cleaveRadio){
      e.acc = {tipo:'bombas', t:0, dur:DU_T_BOMBA, n:0};
    } else if(dist > reach){
      // Corre en zigzag, difícil de seguir
      const lado = Math.sin(e.reloj * 7) * 0.65 * c01((dist - reach) / 40);
      let vx = dx/dist - dz/dist * lado, vz = dz/dist + dx/dist * lado;
      const m = Math.hypot(vx, vz) || 1;
      const paso = Math.min(p.spd * dt, dist - reach + 0.5);
      e.rot = turn(e.rot, Math.atan2(vx, vz), Math.min(1, dt * 16));
      return moverDuende(e, e.x + vx/m * paso, e.z + vz/m * paso) > paso * 0.2;
    } else if(e.cd <= 0){
      e.cd = p.rate;
      const nombres = Object.keys(DU_ACC);
      let n = nombres[Math.floor(Math.random() * nombres.length)];
      if(n === e.ultimoGolpe) n = nombres[(nombres.indexOf(n) + 1) % nombres.length];
      e.ultimoGolpe = n;
      e.acc = {tipo:n, t:0, dur:DU_ACC[n].dur, n:0};
    } else {
      // Merodea alrededor del Coloso buscando el hueco
      const paso = p.spd * 0.45 * dt;
      const movio = moverDuende(e, e.x - dz/dist * paso * e.giro, e.z + dx/dist * paso * e.giro);
      if(movio < paso * 0.3) e.giro *= -1;
      return true;
    }
  }

  const a = e.acc;
  const antes = a.t;
  a.t += dt;
  const u = a.t / a.dur;
  const pasa = m => antes / a.dur < m && u >= m;
  const cerca = !npc.dead && Math.hypot(npc.x - e.x, npc.z - e.z) <= reach + 18;

  if(a.tipo === 'salto'){
    const v = c01((u - 0.22) / 0.56);
    moverDuende(e, mezcla(a.x0, a.x1, v), mezcla(a.z0, a.z1, v));
    ud.rig.position.y = Math.sin(v * PI) * 62;
    ud.rig.rotation.y = TAU * suave(v);
    e.chorro -= dt;
    if(v > 0 && v < 1 && e.chorro <= 0){ e.chorro = 0.05; treboles(e, e.x, ud.rig.position.y + 16, e.z, 2, 8, 0, 0.5, 1.3); }
    if(pasa(0.22)) polvo(e, e.x, e.z, 8, 6, 2.4);
    if(pasa(0.78)){
      const gx = e.x + Math.sin(e.rot) * 22, gz = e.z + Math.cos(e.rot) * 22;
      polvo(e, e.x, e.z, 14, 10, 3);
      onda(e, e.x, e.z, 34, 0xbfff8a, 0.4);
      tajo(e, gx, 26, gz, e.rot, 0.8, 0xd8ff6a);
      tajo(e, gx, 26, gz, e.rot, -0.8, 0xd8ff6a);
      shake = Math.max(shake, 0.3);
      if(cerca) impactoEnColoso(e, Math.round(e.dmg * 1.2), 0.9);
    }
  } else if(a.tipo === 'bombas'){
    e.rot = turn(e.rot, rumbo, Math.min(1, dt * 14));
    if(a.n < 3 && u >= DU_SUELTAS[a.n]) lanzarBomba(e, ud, a.n++);
  } else if(a.tipo === 'finta'){
    moverDuende(e, e.x - dx/dist * p.spd * dt * (u < 0.5 ? 1 : 0), e.z - dz/dist * p.spd * dt * (u < 0.5 ? 1 : 0));
    ud.rig.position.y = Math.sin(c01(u * 2) * PI) * 14;
  } else {
    const info = DU_ACC[a.tipo];
    if(u < info.golpes[0] - 0.1) e.rot = turn(e.rot, rumbo, Math.min(1, dt * 18));
    if(a.tipo === 'torbellino') ud.rig.rotation.y = TAU * 2 * tramo(u, 0.15, 0.85);
    if(a.n < info.golpes.length && u >= info.golpes[a.n]){
      const n = a.n++;
      const lado = a.tipo === 'zarpas' ? (n ? 1 : -1) : 0;
      const gx = e.x + Math.sin(e.rot) * 28, gz = e.z + Math.cos(e.rot) * 28;
      if(a.tipo === 'torbellino') tajo(e, e.x, 22, e.z, e.reloj * 9, n - 1, 0x9dff8a);
      else if(a.tipo === 'mordisco'){
        tajo(e, gx, 30, gz, e.rot, PI/2, 0xfff3b0);
        tajo(e, gx, 26, gz, e.rot, -PI/2, 0xfff3b0);
      } else tajo(e, gx, 22, gz, e.rot, lado * 0.7 + (lado < 0 ? PI : 0), 0xd8ff6a);
      if(cerca) impactoEnColoso(e, Math.round(e.dmg / info.golpes.length), 0.55);
    }
  }
  if(a.t >= a.dur){
    if(a.tipo === 'salto') e.dashCd = p.dashCdBase + azar(0, 1.4);
    if(a.tipo === 'bombas') e.cleaveCd = p.cleaveCdBase + azar(0, 1.8);
    // A veces se aparta de un brinco riéndose antes de volver
    e.acc = a.tipo !== 'finta' && a.tipo !== 'bombas' && Math.random() < 0.18 ? {tipo:'finta', t:0, dur:0.4} : null;
    ud.rig.position.y = 0;
    ud.rig.rotation.set(0, 0, 0);
  }
  return false;
}

function iniciarMuerteDuende(e){
  const ud = e.mesh.userData;
  e.y0 = ud.rig.position.y;
  onda(e, e.x, e.z, 30, 0x4dff6a, 0.5);
  treboles(e, e.x, e.h * 0.6, e.z, 12, 40, 60, 1, 1.6);
}

function actualizarMuerteDuende(e, ud, dt){
  const antes = e.te;
  e.te += dt;
  const t = e.te, pasa = m => antes < m && t >= m;
  const giro = tramo(t, 0, 0.75), cae = tramo(t, 0.75, 1.2), fin = c01((t - 3.0) / (DU_T_MUERTE - 3.0));
  // Gira mareado, cae de espaldas y se deshace en tréboles y monedas
  ud.rig.rotation.y = TAU * 2 * giro;
  ud.rig.rotation.x = -(PI / 2) * cae;
  ud.rig.rotation.z = t < 0.75 ? Math.sin(t * 16) * 0.22 : 0;
  ud.rig.position.y = e.y0 * (1 - giro) + Math.sin(c01(t / 0.75) * PI) * 10 + cae * 5;
  ud.rig.scale.setScalar(Math.max(0.05, 1 - fin * 0.75));
  if(pasa(1.2)){
    const x = e.x - Math.sin(e.rot) * 22, z = e.z - Math.cos(e.rot) * 22;
    polvo(e, x, z, 16, 12, 3);
    onda(e, x, z, 34, 0xd8c890, 0.45);
    grieta(e, x, z, 24, 6, 2.2, 0.8);
    treboles(e, x, 8, z, 8, 40, 110, 0.9, 1.5, true);
    shake = Math.max(shake, 0.3);
  }
  e.chorro -= dt;
  if(t > 3.0 && e.chorro <= 0){
    e.chorro = 0.12;
    const d = azar(0, e.h), x = e.x - Math.sin(e.rot) * d, z = e.z - Math.cos(e.rot) * d;
    treboles(e, x, 6, z, 4, 16, 70, 1, 1.5);
    rafaga(e, {x, y:5, z, n:6, radio:6, tam:1.3, vel:8, sube:45, grav:0, vida:1, tipo:'mota', color:0xbaff5a});
  }
  if(pasa(3.6)){
    const x = e.x - Math.sin(e.rot) * 18, z = e.z - Math.cos(e.rot) * 18;
    boom(x, 10, z, 24, 0xffe680, 0.4);
    treboles(e, x, 10, z, 20, 55, 120, 1.2, 1.8);
    treboles(e, x, 10, z, 14, 45, 130, 1.1, 1.5, true);
  }
  animarDuende(e, ud, dt, false);
  if(fin > 0) for(const m of ud.mats){
    if(!m.transparent){ m.transparent = true; m.needsUpdate = true; }
    m.opacity = 1 - fin;
  }
  if(t >= DU_T_MUERTE){
    e.finNatural = true;
    dropEnt(e);
  }
}

// ---------------------------------------------------------------------
//  11) DEFINICIÓN DE LA ENTIDAD
// ---------------------------------------------------------------------
// Apartado suave entre las tres. No actúa durante ataques o saltos,
// porque esos movimientos fijan la posición por su cuenta.
function trSeparar(e, dt){
  const libre = o => o.estado === 'normal' && !o.golpe && !o.dash.fase && !o.cleave.fase && !o.acc;
  if(!libre(e)) return;
  for(const o of ents){
    if(o === e || !TR_CLAVES.includes(o.key) || o.estado !== 'normal') continue;
    let dx = e.x - o.x, dz = e.z - o.z, d = Math.hypot(dx, dz);
    const min = e.r + o.r + TR_SEP_MARGEN;
    if(d >= min) continue;
    if(d < 0.001){ dx = TR_CLAVES.indexOf(e.key) < TR_CLAVES.indexOf(o.key) ? -1 : 1; dz = 0; d = 1; }
    const paso = Math.min(min - d, TR_SEP_VEL * dt) / d;
    e.x = Math.max(-TR_LIM, Math.min(TR_LIM, e.x + dx * paso));
    e.z = Math.max(-TR_LIM, Math.min(TR_LIM, e.z + dz * paso));
  }
}

// Cada criatura se registra con su propia clave: así game.js aplica a cada una
// sus fichas, su bloqueo "ya está en el campo" y su espera por separado.
const TR_CLAVES = ['troll', 'ogro', 'duende'];
const TR_ALIAS = {
  troll:  ['troll', 'troles'],
  ogro:   ['ogro', 'ogros', 'ogre'],
  duende: ['duende', 'duendes', 'goblin', 'goblins', 'trasgo', 'trasgos']
};
const TR_DESC = {
  troll:'troll con hacha (140)', ogro:'ogro con garrote (130)', duende:'duende veloz (40)'
};

function trDefinir(id){
  const base = TR_PERFILES[id];
  return {
  nombre: base.nombre,
  alias: TR_ALIAS[id],
  descripcion: TR_DESC[id],
  tipo: 'unidad',
  hp: base.hp,
  dmg: base.dmg,
  rate: base.rate,
  rng: base.rng,
  spd: base.spd,
  r: base.r,
  movimientoPropio: true,
  spawnPadding: TR_PADDING,
  build: () => buildTroll({subtipo:id}),

  init(e){
    prepararTemporales();
    const ud = e.mesh.userData, p = ud.perfil;
    Object.assign(e, {
      subtipo:p.id, txt:p.nombre, hp:p.hp, max:p.hp, hpRespaldo:p.hp, prevHp:p.hp,
      dmg:p.dmg, rate:p.rate, rng:p.rng, spd:p.spd, r:p.r, h:p.alturaObj,
      pose:Float32Array.from(EMERGE), reloj:0, andar:0, fase:0, hitT:0, chorro:0, vaho:1,
      golpe:null, ultimoGolpe:'', arma:null, finNatural:false,
      dashCd:p.dashCdBase * 0.65, dash:{fase:0, t:0, dx:0, dz:0, x0:0, z0:0, d:0, hit:false},
      cleaveCd:p.cleaveCdBase * 0.55, cleave:{fase:0, t:0, hit:false},
      sq:{x:0, v:0}, cab:{x:0, v:0}, ore:{x:0, v:0}, cin:{x:0, v:0},
      tiros:[], acc:null, giro:e.x < 0 ? -1 : 1
    });
    crearAmbiente(e, ud);
    if(p.id === 'duende'){
      e.pose = Float32Array.from(DG);
      iniciarEntradaDuende(e);
      animarDuende(e, ud, 0, false);
    } else {
      iniciarEntrada(e);
      animar(e, ud, 0, false);
    }
    log(trMsgEntra(p));
  },

  update(e, dt){
    const ud = e.mesh.userData;
    dt = Math.min(dt, 0.05);
    e.busy = true;                 // los golpes los gestiona el troll, no game.js
    if(e.estado === 'muriendo'){
      if(ud.perfil.id === 'duende') actualizarMuerteDuende(e, ud, dt);
      else actualizarMuerte(e, ud, dt);
      if(e.finNatural) return;
    } else if(e.estado === 'invocando'){
      if(ud.perfil.id === 'duende') actualizarEntradaDuende(e, ud, dt);
      else actualizarEntrada(e, ud, dt);
    } else {
      if(e.hp <= 0){ iniciarMuerte(e); return; }
      if(e.hp < e.prevHp - 0.01){
        e.hitT = 0.25;
        e.cab.v -= 2;
        e.ore.v += 3;
        chispas(e, e.x, e.h * 0.55, e.z, 12, 0xaaff66);
        rafaga(e, {x:e.x, y:e.h*0.55, z:e.z, n:10, radio:e.r*0.5, tam:2, vel:45, sube:55, grav:230,
          vida:0.8, tipo:'roca', color:ud.perfil.pielOsc, op:1});
      }
      e.hitT = Math.max(0, e.hitT - dt);
      actualizarTiros(e, dt);
      if(ud.perfil.id === 'duende') animarDuende(e, ud, dt, actualizarCombateDuende(e, ud, dt));
      else animar(e, ud, dt, ud.perfil.id === 'ogro' ? actualizarCombateOgro(e, ud, dt) : actualizarCombate(e, ud, dt));
      trSeparar(e, dt);
    }
    e.prevHp = e.hp;
    actualizarAmbiente(e, ud);
  },

  onBeforeKill(e){
    if(e.estado !== 'muriendo') iniciarMuerte(e);
    return true;                   // el cuerpo se retira al terminar la animación
  },

  onDestroy(e){
    if(!e.mesh) return;
    const geos = new Set(), mats = new Set();
    e.mesh.traverse(o => {
      if(o.geometry) geos.add(o.geometry);
      if(o.material) mats.add(o.material);
      if(o.isInstancedMesh && o.dispose) o.dispose();
    });
    geos.forEach(g => g.dispose());
    mats.forEach(m => m.dispose());
    if(e.lab && e.lab.material) e.lab.material.dispose();
    // Reinicio de partida: apagar también los efectos pendientes del troll
    if(!e.finNatural && typeof fx !== 'undefined'){
      for(const f of fx) if(f.mesh.userData && f.mesh.userData.trDueno === e) f.t = 0;
    }
  },

  info(e){
    const p = e.mesh.userData.perfil, nombre = p.nombre;
    if(e.estado === 'invocando') return nombre + (p.id === 'duende' ? ' saliendo de un remolino de tréboles' : ' emergiendo de la tierra');
    if(e.estado === 'muriendo') return nombre + ' cayendo';
    if(p.id === 'ogro') return nombre + ' con garrote (4 golpes, lanzamiento de roca y terremoto)';
    if(p.id === 'duende') return nombre + ' veloz (zarpazos, mordisco, torbellino, emboscada y bombas)';
    return nombre + ' con hacha (4 golpes, embestida y salto sísmico)';
  }
  };
}

for(const id of TR_CLAVES) window.ENTIDADES[id] = trDefinir(id);
})();
