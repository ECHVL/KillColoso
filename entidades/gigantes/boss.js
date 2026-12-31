// =====================================================================
//  BOSS — Evento cósmico (2:55). three.js r128 / game.js / Android
//  Es un EVENTO (no una unidad): el Coloso no lo ataca. Controla cámara y
//  cielo desde scene.onBeforeRender y lo restaura todo al terminar.
//  LÍNEA DE TIEMPO (s): 0 grietas · 10 cámara se aleja · 20 aparece ·
//  25 enojo · 30 mirada · 55 ácido · 80 bombas · 107 furia · 112 absorción ·
//  152 golpes de pecho · 160 retirada · 168 cámara vuelve · 175 fin
//
//  DISEÑO: corona de cuernos, anillo de esquirlas, núcleo en el pecho (se carga con la energía robada), púas,
//  brazaletes y sellos en las palmas.
//  ABSORCIÓN: las manos inferiores flotan sobre la arena formando una cúpula
//  abierta y encadenan cuatro gestos suaves. Un límite de altura impide que manos
//  o codos atraviesen el planeta en cualquier fase.
//  AJUSTES (en C): robo* = posición de las manos ladronas (unidades de mundo);
//  holgura = distancia mínima manos-suelo; holguraCodo = lo mismo en codos.
// =====================================================================
window.ENTIDADES = window.ENTIDADES || {};
(function () {
  'use strict';
  // ---------- AJUSTES ----------
  const C = {
    fin: 175, espera: 180,                  // duración y enfriamiento (s)
    camLejos: [0, 1500, 5200], mira: [0, 1100, 0],
    zLejos: -4900, zCerca: -4400, escala: 2.4,           // posición del titán
    mirada: 4000, acido: 5000, bomba: 200, atomica: 3200, drenaje: 250,
    roboX: 700,       // separación de cada muñeca respecto al centro
    roboY: 980,       // altura de las muñecas al robar energía
    roboZ: 120,       // profundidad de las muñecas; los dedos avanzan sobre la arena
    holgura: 190,     // distancia mínima de la mano al suelo
    holguraCodo: 260, // distancia mínima del codo al suelo
    cuerpo: 0x0b1438, borde: 0x243c8c, iris: 0xd9f21a, toxico: 0x39ff14
  };
  const V = (x, y, z) => new THREE.Vector3(x || 0, y || 0, z || 0);
  const sat = v => Math.max(0, Math.min(1, v));
  const seg = (t, a, b) => sat((t - a) / (b - a));
  const ease = v => v * v * (3 - 2 * v);
  const win = (t, a, b, f) => ease(seg(t, a, a + f)) * (1 - ease(seg(t, b - f, b)));
  const R = (a, b) => a + Math.random() * (b - a);
  const basic = (color, o) => new THREE.MeshBasicMaterial(Object.assign({ color }, o));
  const aditivo = (color, opacity) => basic(color, { transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false });
  const malla = (p, g, m, x, y, z) => { const o = new THREE.Mesh(g, m); o.position.set(x || 0, y || 0, z || 0); p.add(o); return o; };

  // ---------- PARTÍCULAS (memoria fija) ----------
  function sistema(p, n, tam, aditiva) {
    const cv = document.createElement('canvas'); cv.width = cv.height = 32;
    const c = cv.getContext('2d'), gr = c.createRadialGradient(16, 16, 0, 16, 16, 16);
    gr.addColorStop(0, '#fff'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = gr; c.fillRect(0, 0, 32, 32);
    const pos = new Float32Array(n * 3).fill(-9e4), col = new Float32Array(n * 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const m = new THREE.PointsMaterial({ size: tam, map: new THREE.CanvasTexture(cv), vertexColors: true, transparent: true, depthWrite: false, blending: aditiva ? THREE.AdditiveBlending : THREE.NormalBlending });
    const o = new THREE.Points(g, m); o.frustumCulled = false; p.add(o);
    const d = []; for (let i = 0; i < n; i++) d.push({ t: 0, v: V(), g: 0 });
    const tc = new THREE.Color(); let k = 0;
    return {
      m,
      emit(x, y, z, vx, vy, vz, color, vida, grav) {
        const i = k = (k + 1) % n, q = d[i];
        pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
        q.v.set(vx, vy, vz); q.t = vida; q.g = grav || 0;
        tc.setHex(color); col[i * 3] = tc.r; col[i * 3 + 1] = tc.g; col[i * 3 + 2] = tc.b;
      },
      paso(dt) {
        for (let i = 0; i < n; i++) {
          const q = d[i]; if (q.t <= 0) continue;
          q.t -= dt; q.v.y -= q.g * dt;
          pos[i * 3] += q.v.x * dt; pos[i * 3 + 1] += q.v.y * dt; pos[i * 3 + 2] += q.v.z * dt;
          if (q.t <= 0) pos[i * 3 + 1] = -9e4;
        }
        g.attributes.position.needsUpdate = g.attributes.color.needsUpdate = true;
      }
    };
  }
  function estallido(s, x, y, z, n, fuerza, colores, grav) {
    for (let i = 0; i < n; i++) s.emit(x, y, z, R(-1, 1) * fuerza, R(0, 1.2) * fuerza, R(-1, 1) * fuerza, colores[i % colores.length], R(.6, 1.8), grav);
  }

  // Altura del planeta: plano en el centro y curvo hacia el horizonte
  const curva = r => -Math.pow(Math.max(0, r - 1300), 2) / 6000;

  // ---------- GRIETAS: una sola fractura con bordes nítidos ----------
  // Se dibujan por capas: primero el borde de TODAS las grietas, luego la tierra
  // de todas, etc. Así cada ramificación se funde con su falla, sin encimarse.
  const VS_GRIETA = `attribute vec3 lado; attribute float nace; attribute vec3 tono; attribute float hondo;
    uniform float t; uniform float cierra; varying vec3 c; varying float vn; varying float h; varying vec2 q;
    void main(){
      float x = clamp((t-nace)/.8, 0., 1.), y = 1.-x;
      float abre = (.12 + .88*(1.-y*y*y) + sin(x*3.1416)*.16) * cierra;
      vec3 p = position + lado*abre; q = p.xz; vn = nace; h = hondo; c = tono;
      gl_Position = projectionMatrix*modelViewMatrix*vec4(p,1.); }`;
  const FS_GRIETA = `uniform float t; uniform float g; uniform float cierra; varying vec3 c; varying float vn; varying float h; varying vec2 q;
    void main(){
      if(t < vn || cierra < .02 || max(abs(q.x),abs(q.y)) < 186.) discard;   // nace avanzando; nunca entra a la arena
      float punta = 1.-smoothstep(0., .4, t-vn);
      vec3 col = h > .9 ? c*g : c;
      gl_FragColor = vec4(col + punta*h*vec3(.45,.8,.25), 1.); }`;
  // [ancho, color, desplazamiento hacia la cámara (da profundidad), profundidad]
  const CAPAS = [[1.34, 0x4f9455, 0, 0], [1.14, 0xb09a68, 0, 0], [.98, 0x6e5232, .03, .1], [.76, 0x432d18, .11, .2],
    [.55, 0x221408, .17, .35], [.36, 0x060302, .2, .6], [.06, 0x2f8a18, .22, 1]];
  function grietas(root) {
    const P = [], L = [], N = [], K = [], H = [], pts = [], lineas = [], col = new THREE.Color();
    const nacer = (d, retraso) => { const f = (d % 230) / 230; return retraso + Math.floor(d / 230) * 2.2 + f * f * (3 - 2 * f) * 1.1; };
    function rama(x, z, rumbo, ancho, largo, d, nivel, retraso) {
      const linea = [{ x, z, d }]; let ang = rumbo, rec = 0, zig = 1;
      while (rec < largo) {                              // trazo quebrado, como roca que se raja
        ang += (rumbo - ang) * .4 + R(-.28, .28); zig = -zig;
        const l = R(24, 42), a = ang + zig * R(.1, .42), nx = x + Math.cos(a) * l, nz = z + Math.sin(a) * l;
        if (Math.hypot(nx, nz) > 2050 || Math.max(Math.abs(nx), Math.abs(nz)) < 187) break;
        const j = R(-5, 5);                               // diente intermedio
        linea.push({ x: (x + nx) / 2 - Math.sin(a) * j, z: (z + nz) / 2 + Math.cos(a) * j, d: d + rec + l / 2 });
        x = nx; z = nz; rec += l; linea.push({ x, z, d: d + rec });
      }
      const n = linea.length - 1; if (n < 2) return;
      linea.forEach((q, i) => {                          // normal compartida: sin huecos entre tramos
        const a = linea[Math.max(0, i - 1)], b = linea[Math.min(n, i + 1)], m = Math.hypot(b.x - a.x, b.z - a.z) || 1;
        const w = ancho * Math.pow(1 - i / n, .7);
        q.nx = -(b.z - a.z) / m; q.nz = (b.x - a.x) / m; q.wi = w * R(.72, 1.28); q.wd = w * R(.72, 1.28);
        q.nace = nacer(q.d, retraso); q.luz = R(.86, 1.14);
        pts.push({ x: q.x, z: q.z, w, nace: q.nace });
      });
      lineas.push(linea);
      for (let i = 8; i < n - 4; i += 18) {
        const a = linea[i];
        if (nivel < 2) rama(a.x, a.z, rumbo + (Math.random() < .5 ? -1 : 1) * R(.6, 1), a.wi * .6, largo * R(.18, .34), a.d, nivel + 1, retraso);
      }
    }
    for (let i = 0; i < 11; i++) {                        // fallas que salen de debajo de los muros
      const a = i / 11 * Math.PI * 2 + R(-.1, .1), r = 188 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)));
      rama(Math.cos(a) * r, Math.sin(a) * r, a, R(17, 25), R(1100, 1800), 0, 0, R(.5, 1.8));
    }
    CAPAS.forEach(([ancho, color, desp, hondo], capa) => {
      const vert = (q, lado) => {
        const w = (lado < 0 ? q.wi : q.wd) * ancho * lado, m = (q.wi + q.wd) / 2;
        P.push(q.x, curva(Math.hypot(q.x, q.z)) + .5 + capa * .03, q.z);
        L.push(q.nx * w, 0, q.nz * w + desp * m); N.push(q.nace); H.push(hondo);
        col.setHex(color); const f = capa > 0 && capa < 5 ? q.luz : 1; K.push(col.r * f, col.g * f, col.b * f);
      };
      for (const l of lineas) for (let i = 0; i < l.length - 1; i++) {
        const a = l[i], b = l[i + 1];
        vert(a, -1); vert(a, 1); vert(b, -1); vert(b, -1); vert(a, 1); vert(b, 1);
      }
    });
    const g = new THREE.BufferGeometry();
    for (const [n, a, k] of [['position', P, 3], ['lado', L, 3], ['nace', N, 1], ['tono', K, 3], ['hondo', H, 1]]) g.setAttribute(n, new THREE.Float32BufferAttribute(a, k));
    const m = new THREE.ShaderMaterial({ uniforms: { t: { value: 0 }, cierra: { value: 1 }, g: { value: 1 } }, vertexShader: VS_GRIETA, fragmentShader: FS_GRIETA, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    const malla1 = new THREE.Mesh(g, m); malla1.frustumCulled = false; malla1.renderOrder = -1; root.add(malla1);
    // esquirlas que saltan al romperse y caen junto a la falla
    const rocas = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(1, 0), mat(0x7d6a50), 160);
    rocas.frustumCulled = false; root.add(rocas);
    const lista = [], o = new THREE.Object3D();
    for (let i = 0; i < 160; i++) {
      const q = pts[Math.floor(Math.random() * pts.length)], lad = Math.random() < .5 ? -1 : 1;
      lista.push({ x: q.x, z: q.z, dx: lad * R(q.w + 6, q.w * 2 + 25), dz: R(-25, 25), nace: q.nace + .45, s: R(3, 8), r: R(0, 6) });
    }
    return { pts, mover(t, desv) {
      m.uniforms.t.value = t; m.uniforms.cierra.value = desv; m.uniforms.g.value = 1 + .08 * Math.sin(t * 4);
      lista.forEach((q, i) => {
        const e = sat((t - q.nace) / .8), k = t < q.nace ? 0 : q.s * desv;
        o.position.set(q.x + q.dx * e, curva(Math.hypot(q.x, q.z)) + Math.sin(e * Math.PI) * 70 + 2, q.z + q.dz * e);
        o.rotation.set(q.r + e * 6, q.r + e * 4, 0); o.scale.set(k, k * .6, k); o.updateMatrix(); rocas.setMatrixAt(i, o.matrix);
      });
      rocas.instanceMatrix.needsUpdate = true;
    } };
  }

  // ---------- HORIZONTE: planeta curvo (el suelo ya no se ve cortado) ----------
  function planeta(root) {
    const g = new THREE.PlaneGeometry(8600, 8600, 80, 80); g.rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z);
      if (r > 4300) { x *= 4300 / r; z *= 4300 / r; r = 4300; }
      p.setXYZ(i, x, curva(r) - 2, z);
    }
    g.computeVertexNormals(); malla(root, g, mat(0x3a6b3f));
    const a = new THREE.RingGeometry(1750, 2250, 96, 4); a.rotateX(-Math.PI / 2);
    const q = a.attributes.position;
    for (let i = 0; i < q.count; i++) q.setY(i, curva(Math.hypot(q.getX(i), q.getZ(i))) + 6);
    return malla(root, a, aditivo(0x6fb8ff, 0));
  }

  // ---------- PIEL CÓSMICA: silueta azul con contorno luminoso y polvo estelar ----------
  function pielCosmica() {
    return new THREE.ShaderMaterial({
      uniforms: { t: { value: 0 }, ira: { value: 0 }, ver: { value: 1 }, borde: { value: 0 } },
      vertexShader: `varying vec3 n; varying vec3 v; varying vec3 w;
        void main(){ vec4 m = modelViewMatrix*vec4(position,1.); v = -m.xyz; n = normalMatrix*normal;
          w = (modelMatrix*vec4(position,1.)).xyz; gl_Position = projectionMatrix*m; }`,
      fragmentShader: `uniform float t; uniform float ira; uniform float ver; uniform float borde; varying vec3 n; varying vec3 v; varying vec3 w;
        void main(){ float d = .5+.25*sin(w.x*.0042+sin(w.y*.0061))+.25*sin(w.y*.0053+sin(w.x*.0035+w.z*.004));
          float resto = ver*1.2-.1-d; if(resto<0.) discard;
          vec3 filo = vec3(.65,.3,1.)*(1.-smoothstep(0.,.09,resto))*step(ver,.99)*1.6;
          if(borde>.5){ gl_FragColor = vec4(vec3(.14,.23,.55)+filo,1.); return; }
          float f = pow(1.-abs(dot(normalize(n),normalize(v))), 2.5);
          float neb = .5+.5*sin(w.x*.006+t*.35+sin(w.y*.009-t*.5)*2.);
          vec3 c = mix(vec3(.012,.020,.085), vec3(.075,.03,.17), neb*.7);
          c += f*mix(vec3(.15,.32,.95), vec3(.35,.95,.2), ira);
          vec3 q = floor(w/17.); float h = fract(sin(dot(q,vec3(12.9,78.2,37.7)))*43758.5);
          c += step(.992,h)*(.35+.35*sin(t*2.+h*900.));
          gl_FragColor = vec4(c+filo,1.); }`
    });
  }

  // ---------- ÁCIDO: brota por manchas y en menos de 5 s cubre todo el planeta ----------
  function acido(root) {
    const g = new THREE.PlaneGeometry(8600, 8600, 90, 90); g.rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z);
      if (r > 4300) { x *= 4300 / r; z *= 4300 / r; r = 4300; }
      p.setXYZ(i, x, curva(r), z);
    }
    const m = new THREE.ShaderMaterial({
      uniforms: { t: { value: 0 }, sube: { value: 0 }, fin: { value: 1 } }, transparent: true, depthWrite: false,
      vertexShader: `uniform float t; uniform float sube; varying vec2 q; varying float h;
        void main(){ q = position.xz; h = sin(q.x*.022+t*2.1)+cos(q.y*.027-t*1.7)+sin((q.x+q.y)*.011+t);
          vec3 p = position; p.y += -1. + sube*(13.+h*2.6);
          gl_Position = projectionMatrix*modelViewMatrix*vec4(p,1.); }`,
      fragmentShader: `uniform float t; uniform float sube; uniform float fin; varying vec2 q; varying float h;
        vec2 az(vec2 p){ return fract(sin(vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3))))*43758.5453); }
        float ruido(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
          return mix(mix(az(i).x,az(i+vec2(1,0)).x,f.x), mix(az(i+vec2(0,1)).x,az(i+vec2(1,1)).x,f.x), f.y); }
        float fbm(vec2 p){ return .55*ruido(p)+.3*ruido(p*2.1)+.15*ruido(p*4.3); }
        vec2 celdas(vec2 p){ vec2 i=floor(p), f=fract(p); float a=8., b=8.;
          for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y), o=.5+.4*sin(t*1.3+6.283*az(i+g));
            float d=length(g+o-f); if(d<a){ b=a; a=d; } else if(d<b) b=d; }
          return vec2(a, b-a); }
        void main(){
          vec2 w = vec2(fbm(q*.004+vec2(t*.12,0.)), fbm(q*.004+vec2(5.2,-t*.1)));
          float flujo = fbm(q*.006 + w*2.6 + vec2(0., t*.08));
          vec2 c1 = celdas(q*.014 + w*1.8);
          float moja = smoothstep(flujo-.1, flujo+.03, sube*1.15);
          vec3 c = mix(vec3(.005,.12,.03), vec3(.12,.62,.02), smoothstep(.25,.65,flujo));
          c = mix(c, vec3(.55,1.,.05), smoothstep(.6,.85,flujo));
          c += vec3(.5,.95,.15)*(1.-smoothstep(0.,.09,c1.y))*(.35+.65*w.x);
          c += vec3(.8,1.,.55)*smoothstep(.28,0.,c1.x)*step(.55,w.y);
          float frente = 1.-smoothstep(0.,.09,abs(sube*1.15-flujo-.04));
          c += vec3(.9,1.,.6)*frente*step(sube,.98);
          c *= .85+.15*sin(length(q)*.02-t*2.2)+h*.04;
          gl_FragColor = vec4(c, (.82+.14*flujo)*moja*fin); }`
    });
    const o = malla(root, g, m); o.frustumCulled = false; o.visible = false; return o;
  }

  function burbujas(root) {
    const N = 90, m = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), aditivo(0x8dff20, .55), N);
    m.frustumCulled = false; m.visible = false; root.add(m);
    const o = new THREE.Object3D(), lista = [];
    const nueva = () => ({ x: R(-1500, 1500), z: R(-1700, 900), r: R(12, 55), f: Math.random(), v: R(.3, .8) });
    for (let i = 0; i < N; i++) lista.push(nueva());
    return (st, dt, fuerza) => {
      m.visible = fuerza > .02; if (!m.visible) return;
      lista.forEach((b, i) => {
        b.f += dt * b.v;
        if (b.f >= 1) {
          estallido(st.fx, b.x, b.r, b.z, 5, b.r * 2.5, [0xc8ff5a, C.toxico], 200);
          st.polvo.emit(b.x, 25, b.z, R(-12, 12), R(25, 60), R(-12, 12), 0x5f8f3a, 2);
          Object.assign(b, nueva(), { f: 0 });
        }
        const k = b.r * Math.sin(b.f * Math.PI * .5) * fuerza + .01;
        o.position.set(b.x, curva(Math.hypot(b.x, b.z)) + 12 * fuerza, b.z); o.scale.set(k, k * (.6 + .6 * b.f), k); o.updateMatrix(); m.setMatrixAt(i, o.matrix);
      });
      m.instanceMatrix.needsUpdate = true;
    };
  }

  // ---------- AURA: resplandor colosal tras el titán y destellos en los ojos ----------
  function aura(u) {
    const cv = document.createElement('canvas'); cv.width = cv.height = 128;
    const c = cv.getContext('2d'), g = c.createRadialGradient(64, 64, 4, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.45, 'rgba(255,255,255,.35)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(cv), plano = new THREE.PlaneGeometry(1, 1);
    const brillo = (p, color, o, w, h, x, y, z) => { const m = aditivo(color, o); m.map = tex; const n = malla(p, plano, m, x, y, z); n.scale.set(w, h, 1); return n; };
    return {
      fondo: brillo(u.body, 0x4a22b0, .5, 2900, 2900, 0, 950, -420),
      nucleo: brillo(u.body, 0x1f5cff, .3, 1500, 2100, 0, 1150, -350),
      ojos: u.ojos.map(o => brillo(o.o, C.iris, .8, 440, 46, 0, 0, 30))
    };
  }

  // ---------- MELENA DE SOMBRA: jirones que ondulan sin parar ----------
  function melena(body) {
    const N = 40, P = 12, raices = [];
    for (let i = 0; i < N; i++) {
      const s = i % 2 ? 1 : -1;
      if (i < 14) raices.push({ x: s * R(20, 210), y: R(1700, 1880), z: -90, dx: s * R(.2, .8), dy: 1, f: R(0, 6), l: R(35, 55), g: R(38, 58) });
      else if (i < 28) raices.push({ x: s * R(330, 640), y: R(1100, 1320), z: -80, dx: s * R(.5, 1), dy: R(.4, 1), f: R(0, 6), l: R(45, 70), g: R(50, 80) });
      else raices.push({ x: s * R(0, 280), y: R(-60, 160), z: R(-60, 120), dx: s * R(.2, 1), dy: -.7, f: R(0, 6), l: R(40, 75), g: R(60, 100) });
    }
    const m = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 7, 5), aditivo(0x2b3fb0, .16), N * P);
    m.frustumCulled = false; body.add(m);
    const o = new THREE.Object3D();
    return (t, ira, sube, ver) => {
      m.material.opacity = .16 * ver;
      let n = 0;
      for (const q of raices) {
        let x = q.x, y = q.y + (q.y > 500 ? sube : 0), z = q.z;
        for (let j = 0; j < P; j++) {
          const f = j / P, onda = Math.sin(t * (1.5 + ira * 2) - j * .55 + q.f);
          x += q.dx * q.l + onda * 34 * f; y += q.dy * q.l * (1 - f * .3) + Math.cos(t * 1.1 - j * .4 + q.f) * 20 * f; z += onda * 12;
          const k = q.g * (1 - f) * (1 + .3 * ira);
          o.position.set(x, y, z); o.scale.set(k, k * 1.4, k * .6); o.updateMatrix(); m.setMatrixAt(n++, o.matrix);
        }
      }
      m.instanceMatrix.needsUpdate = true;
    };
  }

  // ---------- MIRADA DESTRUCTORA: carga, haces de plasma, relámpagos y punto de impacto ----------
  function laser(root) {
    const plasma = (color, fuerza, ancho) => new THREE.ShaderMaterial({
      uniforms: { t: { value: 0 }, o: { value: 0 }, c: { value: new THREE.Color(color) } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: 'varying vec2 q; void main(){ q = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `uniform float t; uniform float o; uniform vec3 c; varying vec2 q;
        void main(){ float a = sin(q.y*70. - t*34. + sin(q.x*18.85 + t*9.)*2.4), b = sin(q.y*23. - t*17. + q.x*12.57);
          float e = .65 + .25*a + .2*b;
          gl_FragColor = vec4(c*e*${fuerza.toFixed(2)} + pow(max(a*b,0.),3.)*.6, o*${ancho.toFixed(2)}); }`
    });
    const capas = [[0xf4ffe0, 1.5, .95, 7], [0x6dff1c, 1.3, .6, 20], [0x1fbf10, 1, .3, 46]];
    const tubo = new THREE.CylinderGeometry(1.7, .7, 1, 16, 12, true), haces = [];
    for (let e = 0; e < 2; e++) capas.forEach(([c, f, a, w]) => { const m = malla(root, tubo, plasma(c, f, a)); m.visible = false; m.frustumCulled = false; haces.push({ m, e, w }); });
    const rayos = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 5, 1, true), aditivo(0xc8ff7a, .9), 120);
    rayos.frustumCulled = false; root.add(rayos);
    const esfera = new THREE.SphereGeometry(1, 20, 14);
    const orbes = [0, 1].map(() => malla(root, esfera, aditivo(0x8dff30, .8)));
    const domo = malla(root, esfera, aditivo(0x49ff10, .45)), nucleo = malla(root, esfera, aditivo(0xf0ffd0, .85));
    const columna = malla(root, new THREE.CylinderGeometry(.2, 1, 1, 20, 1, true), aditivo(0x58ff18, .3));
    const aro = new THREE.TorusGeometry(1, .035, 6, 48), aros = [0, 1, 2, 3, 4].map(() => { const m = malla(root, aro, aditivo(0x9dff40, .8)); m.rotation.x = Math.PI / 2; return m; });
    const quemado = malla(root, new THREE.CircleGeometry(1, 40), basic(0x0a1f04, { transparent: true, opacity: 0, depthWrite: false }));
    quemado.rotation.x = -Math.PI / 2;
    const dummy = new THREE.Object3D(), a = V(), b = V(), ant = V(), fin = V(), ojos = [V(), V()];
    let pulso = 0, usados = 0;
    function rayo(desde, hasta, temblor, grosor, n) {
      ant.copy(desde);
      for (let i = 1; i <= n && usados < 120; i++) {
        b.copy(desde).lerp(hasta, i / n);
        if (i < n) { b.x += R(-temblor, temblor); b.y += R(-temblor, temblor) * .5; b.z += R(-temblor, temblor); }
        hueso(dummy, ant, b); dummy.scale.x = dummy.scale.z = grosor; dummy.updateMatrix(); rayos.setMatrixAt(usados++, dummy.matrix); ant.copy(b);
      }
    }
    return (st, t, dt, u) => {
      const carga = win(t, 30, 34.5, 1), fuego = win(t, 33, 49.5, .6), activo = carga > .01 || fuego > .01;
      haces.forEach(h => h.m.visible = fuego > .01);
      rayos.visible = domo.visible = nucleo.visible = columna.visible = fuego > .01;
      aros.forEach(m => m.visible = fuego > .01);
      orbes.forEach(m => m.visible = activo);
      quemado.visible = t > 33 && t < 58;
      quemado.material.opacity = .65 * seg(t, 33, 36) * (1 - seg(t, 50, 58));
      if (quemado.visible && fuego > .01) { quemado.position.set(npc.x, 1.2, npc.z); quemado.scale.setScalar(60 + 60 * seg(t, 33, 40)); }
      if (!activo) return;
      fin.set(npc.x, 40, npc.z); usados = 0;
      for (let e = 0; e < 2; e++) {
        u.ojos[e].o.getWorldPosition(ojos[e]);
        orbes[e].position.copy(ojos[e]); orbes[e].scale.setScalar((70 * carga + 85 * fuego) * (1 + .18 * Math.sin(t * 27 + e)) + 1);
        for (let i = 0; i < 4 && carga > .2 && t < 34; i++) {     // energía aspirada por los ojos
          a.set(R(-1, 1), R(-1, 1), R(.2, 1)).normalize().multiplyScalar(R(350, 700));
          st.fx.emit(ojos[e].x + a.x, ojos[e].y + a.y, ojos[e].z + a.z, -a.x * 1.7, -a.y * 1.7, -a.z * 1.7, i % 2 ? 0xd8ffb0 : C.toxico, .55);
        }
      }
      if (fuego <= .01) return;
      const late = 1 + .16 * Math.sin(t * 23) + .1 * Math.sin(t * 7);
      haces.forEach(h => {
        hueso(h.m, ojos[h.e], fin); h.m.scale.x = h.m.scale.z = h.w * fuego * late;
        h.m.material.uniforms.t.value = t + h.e; h.m.material.uniforms.o.value = fuego;
      });
      for (let e = 0; e < 2; e++) { rayo(ojos[e], fin, 130, 4, 18); rayo(ojos[e], fin, 70, 2.5, 18); }
      for (let i = 0; i < 6; i++) {                                // descargas que reptan por el suelo
        const g = t * 1.7 + i * 1.05 + R(-.3, .3), r = R(100, 260);
        a.set(fin.x + Math.cos(g) * r, 4, fin.z + Math.sin(g) * r); rayo(fin, a, 28, 2.2, 8);
      }
      for (let i = usados; i < 120; i++) { dummy.position.set(0, -9e4, 0); dummy.updateMatrix(); rayos.setMatrixAt(i, dummy.matrix); }
      rayos.instanceMatrix.needsUpdate = true;
      domo.position.set(fin.x, 10, fin.z); domo.scale.setScalar((105 + 22 * Math.sin(t * 17)) * fuego);
      nucleo.position.copy(fin); nucleo.scale.setScalar((48 + 16 * Math.sin(t * 31)) * fuego);
      columna.position.set(fin.x, 260, fin.z); columna.scale.set(90 * late * fuego, 520, 90 * late * fuego);
      aros.forEach((m, i) => {
        const p = (t * .9 + i / 5) % 1;
        m.position.set(fin.x, 8 + p * p * 90, fin.z); m.scale.setScalar((40 + p * 420) * fuego + .1); m.material.opacity = (1 - p) * .9;
      });
      estallido(st.fx, fin.x, 30, fin.z, 14, 260, [0xffffff, 0xd8ff80, C.toxico, 0xffc040], 320);
      if (Math.random() < .5) st.polvo.emit(fin.x + R(-70, 70), 20, fin.z + R(-70, 70), R(-30, 30), R(60, 160), R(-30, 30), 0x1f3318, 2);
      pulso -= dt; st.golpe = Math.max(st.golpe, .45 * fuego);
      if (pulso <= 0) {                                            // golpes de daño
        pulso = .55; boom(fin.x, 45, fin.z, 70, 0x9dff30, .45); onda(fin.x, fin.z, 260, 0xeaffc0, .5);
        estallido(st.polvo, fin.x, 12, fin.z, 8, 130, [0x5a4a30, 0x2e2418], 260); st.golpe = .9;
      }
    };
  }

  // ---------- PORTAL DEL VACÍO: remolino que se abre al llegar y al marcharse ----------
  function vacio(root) {
    const geo = new THREE.TorusGeometry(1, .025, 6, 64);
    const aros = Array.from({ length: 9 }, (_, i) => { const m = malla(root, geo, aditivo(i % 2 ? 0x8a3cff : 0x2f6bff, 0)); m.frustumCulled = false; return m; });
    return (st, t, c) => {
      const k = Math.max(win(t, 19.5, 26, 1.2), win(t, 160, 168.5, 1.2));
      aros.forEach((m, i) => {
        const q = (t * .45 + i / 9) % 1, r = (1 - q) * 3600 + 200;
        m.visible = k > .01; m.position.set(c.x, 1700, c.z - 600);
        m.scale.set(r, r * .85, r); m.rotation.z = t * (1 + i * .1); m.material.opacity = k * Math.sin(q * Math.PI) * .8;
      });
      if (k > .01) for (let i = 0; i < 12; i++) {                // materia arrastrada en espiral
        const a = R(0, 6.28), r = R(900, 2600), x = Math.cos(a) * r, y = Math.sin(a) * r;
        st.fx.emit(c.x + x, 1700 + y, c.z + R(-200, 500), -x * .8 - y * .7, -y * .8 + x * .7, 0, i % 3 ? 0x8a3cff : 0x6fa8ff, 1);
      }
    };
  }

  // ---------- 3. ABSORCIÓN: ríos de energía, escombros que levitan, pulsos y temblor ----------
  function drenaje(root) {
    const colores = [0x9b3cff, 0x3c6bff, 0xff5ccf], geo = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true);
    const rios = colores.map(c => { const m = new THREE.InstancedMesh(geo, aditivo(c, .65), 96); m.frustumCulled = false; m.visible = false; root.add(m); return m; });
    const piedras = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), mat(0x6a548a), 70);
    piedras.frustumCulled = false; piedras.visible = false; root.add(piedras);
    const o = new THREE.Object3D(), a = V(), b = V(), m = V(), ant = V();
    let tick = -1;
    return (st, t, u, k) => {
      const activo = k > .02;
      piedras.visible = activo; rios.forEach(r => r.visible = activo);
      if (!activo) return;
      rios.forEach((rio, c) => {
        let n = 0;
        u.brazos.forEach((br, h) => {
          palma(br, m);
          const g = t * 1.3 + h * 1.57 + c * 2.09;
          a.set(Math.cos(g) * 150, 8, Math.sin(g) * 150); ant.copy(a);
          for (let i = 1; i <= 24; i++) {                       // curva helicoidal arena → mano
            const f = i / 24, on = Math.sin(f * Math.PI), w = f * 14 - t * 5 + c * 2.09;
            b.copy(a).lerp(m, f); b.x += Math.cos(w) * 110 * on; b.y += on * 380; b.z += Math.sin(w) * 110 * on;
            hueso(o, ant, b);
            o.scale.x = o.scale.z = (3 + 15 * Math.pow(.5 + .5 * Math.sin(f * 30 - t * 14 + c), 3)) * k;
            o.updateMatrix(); rio.setMatrixAt(n++, o.matrix); ant.copy(b);
          }
        });
        rio.instanceMatrix.needsUpdate = true;
      });
      for (let i = 0; i < 70; i++) {
        const f = (t * (.12 + (i % 5) * .025) + i * .137) % 1, g = i * 2.4 + t * .6, r = (230 + (i % 7) * 55) * (1 - f * .75);
        o.position.set(Math.cos(g) * r, f * f * 620, Math.sin(g) * r); o.rotation.set(t + i, t * 1.7, i);
        o.scale.setScalar((5 + i % 4 * 3) * Math.sin(f * Math.PI) * k + .01); o.updateMatrix(); piedras.setMatrixAt(i, o.matrix);
      }
      piedras.instanceMatrix.needsUpdate = true;
      st.golpe = Math.max(st.golpe, .14 * k);                    // temblor continuo
      if (Math.floor(t) !== tick) {                              // latido con cada golpe de daño
        tick = Math.floor(t); st.golpe = Math.max(st.golpe, .45);
        boom(0, 40, 0, 150, colores[((tick % 3) + 3) % 3], .7);
        onda(0, 0, 900, colores[((tick % 3) + 3) % 3], 1.2);
        estallido(st.fx, 0, 20, 0, 80, 330, colores, -60);
        u.brazos.forEach(br => { palma(br, m); estallido(st.fx, m.x, m.y, m.z, 14, 280, colores, 0); });
      }
    };
  }

  // ---------- EFECTOS DE LOS ATAQUES ----------
  function efectos(root) {
    const cil = new THREE.CylinderGeometry(1, 1, 1, 10, 1, true), bola = new THREE.SphereGeometry(1, 20, 14);
    const anillo = new THREE.RingGeometry(.82, 1, 48); anillo.rotateX(-Math.PI / 2);
    const nuevo = (g, c) => { const m = malla(root, g, aditivo(c, .7)); m.material.side = THREE.DoubleSide; m.visible = false; m.frustumCulled = false; return m; };
    const lista = (n, g, c) => Array.from({ length: n }, (_, i) => nuevo(g, typeof c === 'function' ? c(i) : c));
    return {
      geiser: lista(14, cil, C.toxico).map(m => ({ m, x: R(-800, 800), z: R(-800, 800), f: R(0, 6) })),
      avisos: lista(3, anillo, 0xff3020),
      bolaF: nuevo(bola, 0xff9a30), tallo: nuevo(cil, 0xd85a20), copa: nuevo(new THREE.TorusGeometry(1, .45, 12, 32), 0xff7a28), domo: nuevo(bola, 0xffd9a0),
      orbes: lista(4, bola, i => [0x9b3cff, 0x3c6bff, 0xff5ccf, 0x9b3cff][i]),
      espiral: lista(10, anillo, i => [0x9b3cff, 0x3c6bff, 0xff5ccf][i % 3])
    };
  }
  const _o = V(), _q = V();
  function animarEfectos(st, t, u) {
    const F = st.ef;
    const acid = win(t, 56, 74, 3);
    for (const q of F.geiser) {
      const h = Math.pow(Math.max(0, Math.sin(t * 1.7 + q.f)), 3) * 190 * acid;
      q.m.visible = h > 2; q.m.position.set(q.x, h / 2, q.z); q.m.scale.set(14, h, 14); q.m.material.opacity = .55;
      if (q.m.visible && Math.random() < .5) st.fx.emit(q.x, h, q.z, R(-60, 60), R(30, 120), R(-60, 60), 0xc8ff5a, 1.1, 170);
    }
    F.avisos.forEach((m, i) => {
      const b = st.bombas[st.bombas.length - 1 - i]; m.visible = !!b; if (!b) return;
      m.position.set(npc.x, 7, npc.z); m.scale.setScalar(150 - 100 * sat(b.t / b.dur) + i * 12);
    });
    const n = seg(t, 100, 107), viva = t >= 100 && t < 107, sube = 1 - Math.pow(1 - n, 3);
    F.bolaF.visible = F.tallo.visible = F.copa.visible = F.domo.visible = viva;
    if (viva) {
      F.bolaF.position.set(0, 90, 0); F.bolaF.scale.setScalar(120 + 260 * sube);
      F.tallo.position.set(0, 320 * sube, 0); F.tallo.scale.set(110 - 40 * n, 640 * sube + 1, 110 - 40 * n);
      F.copa.position.set(0, 660 * sube, 0); F.copa.rotation.x = Math.PI / 2; F.copa.scale.setScalar(80 + 280 * sube);
      F.domo.position.set(0, 0, 0); F.domo.scale.setScalar(100 + 1300 * sube);
      F.bolaF.material.opacity = F.tallo.material.opacity = F.copa.material.opacity = .8 * (1 - n);
      F.domo.material.opacity = .45 * (1 - n) * (1 - n);
    }
    const dren = win(t, 112, 152, 4);
    F.orbes.forEach((m, i) => {
      m.visible = dren > .01; palma(u.brazos[i], m.position);
      m.scale.setScalar((60 + 130 * seg(t, 112, 150) + 18 * Math.sin(t * 7 + i)) * dren + 1); m.material.opacity = .55 * dren;
    });
    F.espiral.forEach((m, i) => {
      const p = (t * .28 + i / 10) % 1; m.visible = dren > .01;
      m.position.set(0, 10 + p * 520, 0); m.rotation.y = t + i; m.scale.set(330 * (1 - p * .6), 1, 250 * (1 - p * .6));
      m.material.opacity = dren * Math.sin(p * Math.PI) * .8;
    });
  }

  // ---------- MODELO ----------
  function build() {
    const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
    const piel = pielCosmica(), borde = pielCosmica();
    borde.side = THREE.BackSide; borde.uniforms.ver = piel.uniforms.ver; borde.uniforms.borde.value = 1;
    const esfera = new THREE.SphereGeometry(1, 12, 10), tubo = new THREE.CylinderGeometry(.8, 1, 1, 8), caja = new THREE.BoxGeometry(1, 1, 1);
    const parte = (p, g, sx, sy, sz, x, y, z) => { const m = malla(p, g, piel, x, y, z); m.scale.set(sx, sy, sz); malla(m, g, borde).scale.setScalar(1.07); return m; };
    const torso = new THREE.Group(); body.add(torso);
    parte(torso, tubo, 330, 800, 220, 0, 380, 0).rotation.x = Math.PI;       // cintura estrecha, pecho ancho
    parte(torso, esfera, 500, 380, 250, 0, 950, 0);                          // pecho
    parte(torso, esfera, 300, 200, 200, 0, 40, 0);                           // cadera
    for (const s of [-1, 1]) { parte(torso, esfera, 190, 170, 170, s * 470, 1150, 0); parte(torso, esfera, 160, 150, 150, s * 390, 780, 0); }
    parte(torso, tubo, 130, 280, 130, 0, 1330, 0);
    const cabeza = new THREE.Group(); cabeza.position.set(0, 1620, 30); torso.add(cabeza);
    parte(cabeza, esfera, 250, 300, 240, 0, 0, 0);
    const iris = basic(C.iris), halo = aditivo(C.iris, .35), negro = basic(0x010200), ojos = [];
    for (const s of [-1, 1]) {
      const o = new THREE.Group(); o.position.set(s * 105, 20, 232); o.rotation.z = s * .16; cabeza.add(o);
      malla(o, esfera, iris).scale.set(72, 36, 20);
      malla(o, esfera, halo).scale.set(115, 65, 14);
      const pupila = malla(o, esfera, negro, 0, 0, 20); pupila.scale.set(9, 33, 5);
      const ceja = malla(o, caja, piel, 0, 68, 24); ceja.scale.set(180, 55, 20);
      const bajo = malla(o, caja, piel, 0, -66, 24); bajo.scale.set(175, 50, 18); bajo.rotation.z = -s * .08;
      malla(o, esfera, aditivo(C.iris, .12), 0, 0, -5).scale.set(200, 115, 10);
      malla(o, esfera, aditivo(0x6aff10, .6), 0, 0, 17).scale.set(40, 30, 4);
      ojos.push({ o, s, pupila, ceja });
    }
    for (const s of [-1, 1]) {
      parte(torso, esfera, 250, 170, 120, s * 185, 1020, 165);               // pectorales
      parte(torso, esfera, 320, 85, 110, s * 250, 1270, 0).rotation.z = -s * .35; // trapecios
      for (let i = 0; i < 4; i++) parte(torso, esfera, 85, 62, 55, s * 78, 720 - i * 135, 190 - i * 12); // abdomen
      for (let i = 0; i < 3; i++) parte(torso, esfera, 140, 34, 60, s * 270, 740 - i * 115, 110).rotation.z = s * .45; // costillas
      parte(torso, esfera, 55, 210, 60, s * 85, 1370, 95).rotation.z = s * .25;  // cuello
      parte(cabeza, esfera, 95, 45, 90, s * 110, 95, 165).rotation.z = s * .2;   // arco superciliar
    }
    const luz = [];                                   // piezas brillantes (se ocultan al disolverse)
    const hueso_ = basic(0xaebcff), magia = basic(0xc04cff), pua = new THREE.ConeGeometry(1, 1, 6);
    const lucir = (p, g, m, sx, sy, sz, x, y, z) => { const o = malla(p, g, m, x, y, z); o.scale.set(sx, sy, sz); luz.push(o); return o; };
    parte(cabeza, esfera, 150, 110, 150, 0, -200, 65);                        // mentón liso (sin boca)
    // corona de cuernos curvos (dos tramos cada uno)
    for (const s of [-1, 1]) for (const [x, y, a, l] of [[70, 270, .12, 260], [160, 215, .55, 380], [225, 110, 1.05, 300]]) {
      const c = new THREE.Group(); c.position.set(s * x, y, 30); c.rotation.z = -s * a; cabeza.add(c);
      parte(c, tubo, 46, l * .6, 46, 0, l * .3, 0);
      const punta = new THREE.Group(); punta.position.y = l * .58; punta.rotation.z = s * .38; c.add(punta);
      parte(punta, pua, 37, l * .62, 37, 0, l * .3, 0);
      lucir(punta, pua, magia, 14, l * .2, 14, 0, l * .62, 0);
    }
    // anillo de esquirlas que gira tras la cabeza
    const corona = new THREE.Group(); corona.position.set(0, 40, -260); cabeza.add(corona);
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * Math.PI * 2, r = i % 2 ? 540 : 600;
      lucir(corona, pua, i % 2 ? hueso_ : magia, 30, i % 2 ? 150 : 250, 16, Math.cos(a) * r, Math.sin(a) * r, 0).rotation.z = a - Math.PI / 2;
    }
    // púas de hombros
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++)
      parte(torso, pua, 60 - i * 8, 330 - i * 60, 60 - i * 8, s * (450 + i * 95), 1345 - i * 70, -20 - i * 30).rotation.z = -s * (.3 + i * .3);
    // núcleo del pecho con marco
    const nucleo = new THREE.Group(); nucleo.position.set(0, 930, 275); torso.add(nucleo);
    const gema = lucir(nucleo, new THREE.OctahedronGeometry(1, 0), magia, 68, 96, 45, 0, 0, 0);
    const haloN = malla(nucleo, esfera, aditivo(0x8a3cff, .3)); haloN.scale.set(150, 170, 60);
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; parte(nucleo, pua, 24, 100, 20, Math.cos(a) * 112, Math.sin(a) * 135, -5).rotation.z = a - Math.PI / 2; }
    const brazos = [];
    for (const [s, alto] of [[-1, 1], [1, 1], [-1, 0], [1, 0]]) {
      const hombro = V(s * (alto ? 500 : 400), alto ? 1150 : 780, 0);
      const sup = parte(body, tubo, 105, 1, 105), inf = parte(body, tubo, 80, 1, 80), codo = parte(body, esfera, 90, 90, 90);
      for (const [m, y, a, b] of [[sup, -.1, 1.3, .34], [sup, .42, 1.2, .14], [inf, .2, 1.4, .3], [inf, -.45, .95, .1]]) { const x = parte(m, esfera, a, b, a, 0, y, 0); x.name = 'musculo'; }
      const mano = new THREE.Group(); body.add(mano);
      parte(mano, esfera, 105, 120, 55, 0, -90, 0);
      const dedos = [];
      for (let i = 0; i < 4; i++) {
        const d = new THREE.Group(); d.position.set((i - 1.5) * 52, -180, 0); mano.add(d);
        parte(d, tubo, 24, 130, 24, 0, -65, 0);
        const p2 = new THREE.Group(); p2.position.y = -130; d.add(p2); parte(p2, tubo, 19, 120, 19, 0, -60, 0);
        parte(d, esfera, 30, 30, 30, 0, -130, 0); parte(p2, esfera, 17, 75, 17, 0, -140, 0);   // nudillo y garra
        dedos.push([d, p2]);
      }
      parte(mano, tubo, 30, 150, 30, s * 120, -110, 20).rotation.z = s * .7;
      // brazalete con púas y sello en la palma
      const banda = lucir(mano, new THREE.TorusGeometry(1, .12, 6, 20), magia, 112, 82, 100, 0, -5, 0); banda.rotation.x = Math.PI / 2;
      for (const x of [-1, 0, 1]) parte(mano, pua, 26, 110, 26, x * 65, 0, -80).rotation.x = -1.9;
      const sello = new THREE.Group(); sello.position.set(0, -95, 62); mano.add(sello);
      const tinta = aditivo(0xe070ff, 0);
      malla(sello, new THREE.RingGeometry(.78, 1, 32), tinta).scale.setScalar(82);
      malla(sello, new THREE.RingGeometry(.5, 1, 3), tinta).scale.setScalar(62);
      brazos.push({ sello, tinta, s, alto, hombro, sup, inf, codo, mano, dedos, pos: V(s * 800, 400, 200), vel: V(), palma: V(-s, 0, .6), pm: V(-s, 0, .6), dir: V(0, -1, 0) });
    }
    root.userData = { h: 0, body, torso, cabeza, ojos, brazos, iris, halo, piel, luz, corona, gema, haloN };
    return root;
  }

  // ---------- IK de dos huesos (nunca cambia de pose de golpe) ----------
  const _a = V(), _b = V(), _d = V(), _p = V(), UP = V(0, 1, 0), DOWN = V(0, -1, 0);
  function hueso(m, a, b) {
    _d.subVectors(b, a); const l = _d.length() || 1;
    m.position.copy(a).add(b).multiplyScalar(.5); m.scale.y = l;
    m.quaternion.setFromUnitVectors(UP, _d.divideScalar(l));
  }
  const _mX = V(), _mY = V(), _mZ = V(), _mm = new THREE.Matrix4();
  // Cuánto hay que subir la muñeca para que ningún punto de la mano toque el planeta
  const _pt = V(), _ejeX = V(1, 0, 0);
  function alzaSuelo(a, body) {
    let sube = 0;
    const probar = () => {
      _pt.applyQuaternion(a.mano.quaternion).add(a.pos);
      const k = body.scale.x, x = body.position.x + _pt.x * k, y = body.position.y + _pt.y * k, z = body.position.z + _pt.z * k, r = Math.hypot(x, z);
      if (r <= 4300) sube = Math.max(sube, (curva(r) + C.holgura - y) / k);
    };
    _pt.set(0, 0, 0); probar();
    _pt.set(a.s * 180, -175, 20); probar();           // pulgar
    for (const [d, p2] of a.dedos) {
      _pt.set(0, -130, 0).applyAxisAngle(_ejeX, d.rotation.x).add(d.position); probar();
      _pt.set(0, -215, 0).applyAxisAngle(_ejeX, p2.rotation.x); _pt.y -= 130;
      _pt.applyAxisAngle(_ejeX, d.rotation.x).add(d.position); probar();
    }
    return sube;
  }
  function brazo(a, body, torso, meta, dir, dt, w, t) {
    // resorte amortiguado: arranca con pereza, se pasa un poco y se asienta
    a.vel.addScaledVector(_d.subVectors(meta, a.pos), w * w * dt).multiplyScalar(Math.exp(-1.15 * w * dt));
    a.pos.addScaledVector(a.vel, dt);
    a.dir.lerp(dir.normalize(), 1 - Math.exp(-dt * w)).normalize();
    a.palma.lerp(a.pm, 1 - Math.exp(-dt * 6)).normalize();
    _mY.copy(a.dir).multiplyScalar(-1);
    _mZ.copy(a.palma).addScaledVector(_mY, -a.palma.dot(_mY)).normalize();
    _mX.crossVectors(_mY, _mZ);
    a.mano.quaternion.setFromRotationMatrix(_mm.makeBasis(_mX, _mY, _mZ));
    a.mano.rotateY(Math.sin(t * .9 + a.alto * 3 + a.s) * .16);   // giro de muñeca
    const alza = alzaSuelo(a, body);
    if (alza > 0) { a.pos.y += alza; a.vel.y = Math.max(0, a.vel.y); }
    a.mano.position.copy(a.pos);
    const S = _a.copy(a.hombro); S.y += torso.position.y;
    _b.subVectors(a.pos, S); const dist = Math.max(1, _b.length()); _b.divideScalar(dist);
    const L = Math.max(950, dist / 1.98);
    const h = Math.sqrt(Math.max(0, L * L - dist * dist / 4));
    _p.set(a.s, -.35 + .55 * Math.sin(t * .63 + a.alto * 2 + a.s), -.5 + .3 * Math.cos(t * .47 + a.s)); _p.addScaledVector(_b, -_p.dot(_b)).normalize();
    a.codo.position.copy(S).addScaledVector(_b, dist / 2).addScaledVector(_p, h);
    const k = body.scale.x, c = a.codo.position;       // el codo tampoco atraviesa
    const piso = (curva(Math.hypot(body.position.x + c.x * k, body.position.z + c.z * k)) + C.holguraCodo - body.position.y) / k;
    if (Math.hypot(body.position.x + c.x * k, body.position.z + c.z * k) <= 4300 && c.y < piso) c.y = piso;
    hueso(a.sup, S, a.codo.position); hueso(a.inf, a.codo.position, a.pos);
  }

  const u0 = o => o.userData;
  // centro de la palma en coordenadas de mundo (ahí se acumula la energía)
  function palma(a, out) { a.mano.updateWorldMatrix(true, false); return a.mano.localToWorld(out.set(0, -120, 80)); }

  // ---------- INICIO ----------
  function init(e) {
    const root = e.mesh;
    e.x = e.z = e.rot = 0; root.position.set(0, 0, 0);
    const st = e.boss = { t: 0, hecho: 0, bombas: [], lanzadas: 0, impactos: 0, atomica: null, boom: false, golpe: 0, k: 0, temblor: 0, aviso: false, fin: false };
    st.fx = sistema(root, 900, 30, true);
    st.polvo = sistema(root, 250, 45, false);
    st.g = grietas(root);
    st.atm = planeta(root);
    st.ef = efectos(root);
    u0(root).body.scale.setScalar(C.escala);
    const P = [];
    for (let i = 0; i < 500; i++) { const v = V(R(-1, 1), R(-.5, 1), R(-1, .25)).normalize().multiplyScalar(R(9000, 11000)); P.push(v.x, v.y, v.z); }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    st.estrellas = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xdfe8ff, size: 5, map: st.fx.m.map.clone(), sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false }));
    st.estrellas.material.map.needsUpdate = true; root.add(st.estrellas);
    st.liquido = acido(root);
    st.melena = melena(root.userData.body);
    st.burbujas = burbujas(root);
    st.halo = aura(root.userData);
    st.punos = [0, 1, 2, 3].map(i => ({ f: (i * .37) % 1, dur: R(.65, 1.35), dado: false }));
    st.retroceso = 0;
    st.drenaje = drenaje(root);
    st.vacio = vacio(root);
    st.laser = laser(root);
    st.aura = malla(root, new THREE.SphereGeometry(270, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2), aditivo(0x8a3cff, 0));
    st.aura.scale.y = .45;
    // cámara y cielo (se restauran en onDestroy)
    st.cielo = scene.background.clone();
    st.near = camera.near; st.far = camera.far; st.prev = scene.onBeforeRender;
    camera.near = 20; camera.far = 24000; camera.updateProjectionMatrix();
    const look = V();
    st.hook = function (r, s, cam) {
      const k = st.k, j = st.temblor * (1 + k * 6);
      cam.position.set(camBase.x + (C.camLejos[0] - camBase.x) * k + R(-j, j), camBase.y + (C.camLejos[1] - camBase.y) * k + R(-j, j), camBase.z + (C.camLejos[2] - camBase.z) * k);
      look.set(C.mira[0] * k, C.mira[1] * k, C.mira[2] * k); cam.lookAt(look); cam.updateMatrixWorld();
    };
    scene.onBeforeRender = st.hook;
  }

  function onda(x, z, radio, color, vida) {
    const m = new THREE.Mesh(new THREE.RingGeometry(.86, 1, 64), aditivo(color, 1));
    m.material.side = THREE.DoubleSide; m.rotation.x = -Math.PI / 2; m.position.set(x, 18, z);
    addFx(m, vida, (o, p) => { o.scale.setScalar(1 + radio * (1 - (1 - p) * (1 - p))); o.material.opacity = 1 - p; });
  }
  // ---------- METEORITOS: roca irregular, vetas de lava y estela de fuego ----------
  function roca(r) {
    const g = new THREE.IcosahedronGeometry(r, 1), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {                 // vértices repetidos reciben la misma deformación
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const k = 1 + .2 * Math.sin(x / r * 5.1 + y / r * 2.3) + .14 * Math.sin(z / r * 7.7 - x / r * 3.1);
      p.setXYZ(i, x * k, y * k, z * k);
    }
    g.computeVertexNormals(); return g;
  }
  function crearMeteoro(root, r, gigante) {
    const g = new THREE.Group(), nucleo = new THREE.Group(); g.add(nucleo);
    const geo = roca(r);
    malla(nucleo, geo, mat(gigante ? 0x2e201c : 0x4a342a));
    malla(nucleo, geo, basic(0xff6a14, { wireframe: true })).scale.setScalar(1.015);   // grietas de lava
    const trozo = roca(r * .34), piedra = mat(0x241915), brasa = basic(0xffb52a);
    for (let i = 0; i < (gigante ? 14 : 7); i++) {
      const v = V(R(-1, 1), R(-1, 1), R(-1, 1)).normalize().multiplyScalar(r * .95);
      malla(nucleo, trozo, i % 3 ? piedra : brasa, v.x, v.y, v.z).scale.setScalar(i % 3 ? R(.6, 1.3) : .5);
    }
    malla(g, new THREE.SphereGeometry(r * 1.5, 14, 10), aditivo(0xff4a10, .25));
    const fuego = new THREE.Group(); g.add(fuego);
    const conos = [[1.45, 5.5, 0xd92a08, .3], [1.15, 4, 0xff8a1a, .4], [.8, 2.6, 0xffe9a0, .45]].map(([a, h, c, o]) => {
      const m = malla(fuego, new THREE.ConeGeometry(r * a, r * h, 14, 1, true), aditivo(c, o), 0, r * h / 2, 0);
      m.material.side = THREE.DoubleSide; return m;
    });
    g.userData = { nucleo, fuego, conos, r };
    root.add(g); return g;
  }
  // Trayectoria: emerge por debajo del horizonte, sube hacia el espacio y cae sobre el objetivo
  const _v = V(), _n = V();
  function volar(st, m, o, tx, ty, tz, p, t) {
    const e = p * (.8 + .2 * p), q = 1 - e, cy = 5600, cx = o.x * .7, cz = -2300;
    _n.set(q * q * o.x + 2 * q * e * cx + e * e * tx, q * q * o.y + 2 * q * e * cy + e * e * ty, q * q * o.z + 2 * q * e * cz + e * e * tz);
    _v.subVectors(_n, m.position).normalize();
    m.position.copy(_n);
    const u = m.userData, r = u.r * m.scale.x, calor = .45 + .55 * sat((p - .45) * 2.5);
    u.nucleo.rotation.set(t * 2.1, t * 1.4, t * .7);
    u.fuego.quaternion.setFromUnitVectors(DOWN, _v);
    u.conos.forEach((c, i) => c.scale.set(calor, calor * (1 + .25 * Math.sin(t * 29 + i * 2)), calor));
    for (let j = 0; j < 6; j++) {
      const d = r * (1 + j);
      st.fx.emit(_n.x - _v.x * d + R(-r, r) * .6, _n.y - _v.y * d + R(-r, r) * .6, _n.z - _v.z * d, R(-25, 25), R(-15, 35), R(-25, 25), FUEGO[j % 3], R(.5, 1.6));
    }
    if (Math.random() < .6) st.polvo.emit(_n.x - _v.x * r * 6, _n.y - _v.y * r * 6, _n.z - _v.z * r * 6, R(-12, 12), 10, R(-12, 12), 0x4a3a34, 2.5);
  }

  function liberar(o) {
    o.traverse(n => {
      if (n.geometry) n.geometry.dispose();
      if (n.material) { if (n.material.map) n.material.map.dispose(); n.material.dispose(); }
    });
  }

  // ---------- LÍNEA DE TIEMPO ----------
  const meta = V(), dir = V(), colA = new THREE.Color(), colB = new THREE.Color();
  const ENERGIA = [0x9b3cff, 0x3c6bff, 0xff5ccf], FUEGO = [0xffe08a, 0xff7a1a, 0xd9280f];
  function update(e, dt) {
    const st = e.boss; if (!st || st.fin) return;
    const root = e.mesh, u = root.userData;
    dt = Math.min(.05, Math.max(0, dt || 0));
    if (!st.aviso) {                                   // sustituye el "Apareció: Boss" de game.js
      st.aviso = true;
      const i = logLines.indexOf('✨ Apareció: Boss'); if (i >= 0) logLines.splice(i, 1);
      log('♠️ ¡Algo grande se aproxima!');
    }
    const ant = st.t;
    if (npc.dead && st.t > 30 && st.t < 152) st.t = 152; // Coloso derrotado: pasa al final
    st.t += dt;
    const t = st.t, cruza = x => ant < x && t >= x;
    if (cruza(25)) log('♠️ El jefe está aquí...');
    if (cruza(152)) log('♠️ ...');

    // cámara, cielo, grietas
    st.k = ease(seg(t, 10, 20)) * (1 - ease(seg(t, 168, 174.5)));
    st.temblor = 3 * win(t, 0, 24, 2) + 2 * win(t, 107, 112, 1) + st.golpe * 7;
    st.golpe = Math.max(0, st.golpe - dt * 1.4);
    scene.background.copy(st.cielo).lerp(colA.setHex(0x02030b), st.k);
    st.estrellas.material.opacity = st.k * (.8 + .2 * Math.sin(t * 2.3));
    st.fx.m.size = 16 + 34 * st.k; st.polvo.m.size = 30 + 40 * st.k;
    const G = st.g, desv = 1 - seg(t, 168, 175);
    G.mover(t, desv);
    for (let i = 0; i < 10; i++) {
      const p = G.pts[Math.floor(Math.random() * G.pts.length)], edad = t - p.nace;
      if (edad < 0 || desv < .1) continue;
      const nuevo = edad < .5;
      st.polvo.emit(p.x, 8 + curva(Math.hypot(p.x, p.z)), p.z, R(-25, 25), R(20, nuevo ? 160 : 55), R(-25, 25), 0x8c7b5c, R(.6, 1.6), nuevo ? 90 : 0);
      if (nuevo) { st.golpe = Math.max(st.golpe, .4); estallido(st.fx, p.x, 6 + curva(Math.hypot(p.x, p.z)), p.z, 2, 90, [0xe8ffd0, C.toxico], 160); }
      if (i < 2) st.fx.emit(p.x, 4 + curva(Math.hypot(p.x, p.z)), p.z, 0, R(30, 110), 0, C.toxico, R(.8, 1.6));
    }
    st.atm.material.opacity = .22 * st.k;

    // ---- daño exacto: 4000 + 5000 + 1800 + 3200 + 10000 = 24000 ----
    const total = Math.floor(C.mirada * seg(t, 33, 49) + C.acido * seg(t, 60, 74)) + st.impactos * C.bomba + (st.boom ? C.atomica : 0) + C.drenaje * Math.floor(Math.max(0, Math.min(40, t - 112 + 1e-6)));
    const d = total - st.hecho;
    if (d >= 1 && !npc.dead) {                          // compensa el escudo para que el total sea exacto
      hurtNpc(npc.shield > 0 ? d / COLOSO_CFG.reduccionEscudo : d);
      st.hecho = total;
    }

    // ---- ataque 1: mirada ----
    const mira = win(t, 30, 50, 3), ira = Math.max(ease(seg(t, 25, 30)) * (1 - .45 * win(t, 50, 55, 1) - .45 * win(t, 75, 80, 1) - .45 * win(t, 102, 107, 1)), 0);
    // ---- ataque 2: ácido ----
    const sube = ease(seg(t, 55, 60)), va = 1 - ease(seg(t, 71, 75)), L = st.liquido;
    L.visible = t > 55 && t < 75;
    if (L.visible) {
      const un = L.material.uniforms; un.t.value = t; un.sube.value = sube; un.fin.value = va;
      for (let i = 0; i < 12; i++) if (Math.random() < va) st.fx.emit(R(-1700, 1700), 15 * sube, R(-1700, 700), 0, R(40, 200), 0, i % 3 ? C.toxico : 0xc8ff5a, R(.5, 1.4));
    }

    // ---- ataque 3: 9 bombas + atómica ----
    while (st.lanzadas < 9 && t >= 80 + st.lanzadas * 1.35 + (st.lanzadas % 3) * .25 && t < 100) {
      const o = V(R(400, 1500) * (st.lanzadas % 2 ? 1 : -1), -1900, R(-3000, -2600)), m = crearMeteoro(root, 44);
      m.position.copy(o); st.bombas.push({ m, o, t: 0, dur: 3.6 }); st.lanzadas++;
    }
    for (let i = st.bombas.length - 1; i >= 0; i--) {
      const b = st.bombas[i]; b.t += dt;
      const p = sat(b.t / b.dur);
      b.m.scale.setScalar(2.2 - 1.1 * p);
      volar(st, b.m, b.o, npc.x, 45, npc.z, p, t);
      if (p >= 1) {
        const x = npc.x, z = npc.z;
        st.impactos++; boom(x, 30, z, 85, 0xff7a1a, .7); boom(x, 30, z, 45, 0xffffff, .4);
        onda(x, z, 190, 0xffa040, .7); onda(x, z, 330, 0xff4a20, 1.1);
        estallido(st.fx, x, 30, z, 80, 230, FUEGO, 220); estallido(st.polvo, x, 15, z, 25, 90, [0x4a4540, 0x2c2826], 25);
        st.golpe = .6; liberar(b.m); root.remove(b.m); st.bombas.splice(i, 1);
      }
    }
    if (t >= 94 && t < 100 && !st.atomica && !st.boom) {
      st.atomica = crearMeteoro(root, 140, true); st.origen = V(900, -2100, -3000); st.atomica.position.copy(st.origen);
    }
    if (st.atomica) {
      const p = seg(t, 94, 100), a = st.atomica;
      a.scale.setScalar(1.5 - .4 * p);
      volar(st, a, st.origen, 0, 140, 0, p, t * .4);
      st.golpe = Math.max(st.golpe, .25 * p);
      if (p >= 1) {
        st.boom = true; st.golpe = 2.5; liberar(a); root.remove(a); st.atomica = null;
        boom(0, 80, 0, 650, 0xffc04a, 1.6); boom(0, 80, 0, 380, 0xffffff, .9);
        onda(0, 0, 1900, 0xffe0a0, 2.6); onda(0, 0, 1300, 0xff6a20, 2); onda(0, 0, 700, 0xffffff, 1.2);
        estallido(st.fx, 0, 40, 0, 500, 650, FUEGO, 130);
      }
    }
    const hongo = win(t, 100, 107, 1);
    if (hongo > 0) for (let i = 0; i < 6; i++) {
      const alto = seg(t, 100, 103), a = R(0, 6.28), r = R(0, i < 3 ? 70 : 280 * alto);
      st.polvo.emit(Math.cos(a) * r, i < 3 ? R(0, 500 * alto) : 500 * alto + R(-50, 80), Math.sin(a) * r, Math.cos(a) * 25, 45, Math.sin(a) * 25, i % 2 ? 0x6b5a50 : 0xc8642a, 1.5);
    }

    // ---- movimiento del titán (nunca quieto) ----
    const furia = win(t, 107, 112, .8) + win(t, 152, 160, 1);
    const drena = ease(seg(t, 111, 116)) * (1 - ease(seg(t, 150, 153)));
    const llega = ease(seg(t, 20, 25)), sale = ease(seg(t, 160, 168));
    const body = u.body, cerca = ease(seg(t, 107, 114)) * (1 - ease(seg(t, 150, 156)));
    body.visible = t > 20 && t < 168;
    body.position.set(Math.sin(t * .31) * 60 + Math.sin(t * 2.6) * 70 * furia, -700 + Math.sin(t * .8) * 45 - (1 - llega) * 300 - sale * 400,
      C.zLejos - (1 - llega) * 7000 + (C.zCerca - C.zLejos) * cerca - sale * 7000);
    const resp = Math.sin(t * .9);
    u.torso.position.y = resp * 28;
    u.torso.rotation.set(Math.sin(t * .47) * .03 + .06 * mira + .12 * drena, Math.sin(t * .29) * .2 + Math.sin(t * 2.1) * .12 * furia, Math.sin(t * .39) * .075);
    u.cabeza.rotation.set(.16 + Math.sin(t * .6) * .04 + .1 * mira, Math.sin(t * .23) * .38 * (1 - mira), Math.sin(t * .37) * .17 * (1 - mira));
    const enojo = Math.max(ira, furia);
    const parpadeo = Math.pow(Math.max(0, Math.sin(t * .9)), 60) * (1 - win(t, 28, 52, 1));   // en el ataque 1 no parpadea
    const ver = ease(seg(t, 20, 25.5)) * (1 - ease(seg(t, 161, 167.8)));
    const ojosVer = ease(seg(t, 20, 22)) * (1 - ease(seg(t, 166.5, 168))) + .001;
    u.piel.uniforms.ver.value = ver;
    for (const o of u.ojos) {
      o.ceja.position.y = 72 - 30 * enojo; o.ceja.rotation.z = o.s * .36 * enojo;
      o.o.scale.set(ojosVer, ojosVer * (1 - .9 * parpadeo - .2 * enojo), ojosVer);
      o.pupila.scale.x = 11 - 6 * enojo + Math.sin(t * 1.7);
    }
    colA.setHex(C.iris).lerp(colB.setHex(C.toxico), Math.max(mira, .35 * enojo));
    u.iris.color.copy(colA); u.halo.color.copy(colA); u.halo.opacity = .25 + .15 * Math.sin(t * 2) + .4 * mira;

    // rugidos, núcleo, corona y mirada que sigue al Coloso
    const latido = t - Math.floor(t);                  // ritmo del robo: coincide con el daño de cada segundo
    const tiron = Math.pow(.5 + .5 * Math.cos(latido * Math.PI * 2), 3);   // pulso suave
    // coreografía del robo: cúpula → tirar hilos → abrazar → apretón final (fundidas entre sí)
    const rt = t - 112, e1 = ease(seg(t, 119, 123)), e2 = ease(seg(t, 129, 133)), e3 = ease(seg(t, 139, 143));
    const gA = 1 - e1, gB = e1 - e2, gC = e2 - e3, gD = e3;
    const rugido = Math.max(win(t, 25, 28.5, .5), win(t, 150.5, 154.5, .5));
    u.cabeza.rotation.x += .14 * drena - .2 * rugido;
    for (const o of u.luz) o.visible = ver > .55;
    u.corona.rotation.z = t * (.18 + .5 * drena + .8 * furia);
    const carga = ease(seg(t, 112, 152)), bate = Math.pow(.5 + .5 * Math.sin(t * (3 + 5 * carga)), 4);
    u.gema.scale.set(68, 96, 45).multiplyScalar(1 + .45 * carga + .18 * bate); u.gema.rotation.y = Math.sin(t * .7) * .5;
    u.haloN.material.opacity = (.18 + .3 * carga + .3 * bate * carga + .25 * drena * tiron) * ver;
    u.haloN.scale.set(150, 170, 60).multiplyScalar(1 + .7 * carga + .15 * bate);
    for (const o of u.ojos) { o.pupila.position.x = 24 * Math.max(-1, Math.min(1, npc.x / 170)); o.pupila.position.y = -8 * Math.max(-1, Math.min(1, npc.z / 170)); }
    if (cruza(25) || cruza(150.5)) { st.golpe = 1.6; estallido(st.fx, body.position.x, body.position.y + 930 * C.escala, body.position.z + 300 * C.escala, 90, 700, [0xb040ff, 0x6fa8ff, 0xffffff], 0); }
    if (cruza(160)) {                                  // se marcha soltando la energía robada
      const y = body.position.y + 930 * C.escala, z = body.position.z + 300 * C.escala;
      boom(body.position.x, y, z, 900, 0xc04cff, 1.4); boom(body.position.x, y, z, 450, 0xffffff, .7);
      estallido(st.fx, body.position.x, y, z, 260, 900, ENERGIA, 60); st.golpe = 1.8;
    }

    // brazos: objetivos según la fase, seguidos con suavizado (peso)
    const descanso = win(t, 50, 55, 1.2) + win(t, 75, 80, 1.2) + win(t, 102, 107, 1.2);
    u.brazos.forEach((a, i) => {
      const f = t * .55 + i * 1.7, s = a.s;
      meta.set(s * (a.alto ? 760 : 560) + Math.sin(f) * 150, (a.alto ? 600 : 130) + Math.cos(f * .8) * 300, 300 + Math.sin(f * .6) * 320);
      dir.set(s * .15, -1, .25);
      a.pm.set(-s * .6, -.3, .8);
      if (descanso > .3) { meta.set(s * (a.alto ? 700 : 450), a.alto ? 1000 + resp * 120 : 350, 550); dir.set(-s * .5, a.alto ? .7 : -.4, .5); }
      if (t > 80 && t < 100 && a.alto) { meta.set(s * 900 + Math.sin(f) * 80, 2100 + Math.cos(f) * 100, 300); dir.set(s * .2, 1, .3); }
      if (furia > .3) {                                  // cada puño lleva su propio ritmo aleatorio
        const g = st.punos[i]; g.f += dt / g.dur;
        if (g.f >= 1) { g.f = 0; g.dur = R(.65, 1.35); g.dado = false; }
        const atras = g.f < .55, x = atras ? 820 : 190, z = atras ? 900 : 370, y = a.alto ? 1080 : 760;
        meta.set(s * x, y + (atras ? 180 : 0), z); dir.set(-s, atras ? .5 : .05, -.25); a.pm.set(0, -.15, -1);
        if (g.f > .7 && !g.dado) {                        // impacto: onda, chispas, temblor y sacudida
          g.dado = true; st.golpe = Math.max(st.golpe, 1.1); st.retroceso = 1;
          const wx = body.position.x + s * 170 * C.escala, wy = body.position.y + y * C.escala, wz = body.position.z + 440 * C.escala;
          estallido(st.fx, wx, wy, wz, 45, 650, [0xffffff, 0x9b8cff, 0x5a7cff], 0);
          const aro = new THREE.Mesh(new THREE.RingGeometry(.8, 1, 40), aditivo(0xbfb0ff, .9));
          aro.position.set(wx, wy, wz + 60);
          addFx(aro, .55, (o, q) => { o.scale.setScalar(80 + 800 * q); o.material.opacity = .9 * (1 - q); });
        }
      }
      if (drena > .05) {
        a.pm.set(-a.s * .3, -1, a.alto ? .3 : 0);               // palmas hacia la arena
        if (a.alto) { meta.set(s * (800 + 150 * Math.sin(rt * .55 + s)), 1950 + 220 * Math.sin(rt * .8 + s * 1.2), 600 + 160 * Math.cos(rt * .5)); dir.set(-s * .3, .3, 1); }
        else {                                                  // manos ladronas: nunca tocan la arena
          const fase = rt * 1.6 + (s > 0 ? Math.PI : 0), giro = rt * .9 + s * 1.3;
          const x = C.roboX + gA * 90 * Math.cos(giro) + gB * 50 * Math.sin(fase * .5) + gC * 260 * Math.sin(rt * .75) - gD * 110;
          const y = C.roboY + gA * 80 * Math.sin(giro) + gB * 210 * Math.sin(fase) + gC * 130 * Math.cos(rt * .75 + s * .5) + gD * (230 + 18 * Math.sin(rt * 9 + s));
          const z = C.roboZ + gA * 130 * Math.sin(giro * .7) - gB * 190 * Math.cos(fase) + gC * 110 * Math.cos(rt * .75) - gD * 120;
          meta.set(s * x - body.position.x, y - body.position.y, z - body.position.z).divideScalar(C.escala);
          dir.set(-s * (.34 + .14 * Math.sin(rt * .8 + s)), -.22 + gB * .3 * Math.sin(fase + 1) + gD * .25, 1);
          a.pm.set(-s * (.35 + .3 * Math.sin(rt * .6 + s)), -1, gB * .35 * Math.cos(fase));
        }
      }
      if (t > 55 && t < 74) { const al = ease(seg(t, 55, 61)); meta.set(s * (a.alto ? 860 : 640) + Math.sin(f * 3) * 70, (a.alto ? 700 : 250) + al * 900 + Math.sin(f * 2.4) * 140, 500); dir.set(0, 1, .2); }
      if (t > 80 && t < 94 && a.alto) { const g = Math.pow(Math.max(0, Math.sin((t - 80) * 2.32 + (s > 0 ? Math.PI : 0))), 4); meta.y -= g * 1100; meta.z += g * 900; }
      if (t >= 94 && t < 100) { meta.set(s * (a.alto ? 260 : 700), a.alto ? 2250 - 1100 * ease(seg(t, 98.5, 100)) : 600, 500); dir.set(-s * .4, .6, .5); }
      a.hombro.y = (a.alto ? 1150 : 780) + Math.sin(t * .9 - .8 + a.alto) * 35;
      a.dedos.forEach(([d, p2], j) => {
        let c = .35 + .4 * (1 - furia) * Math.sin(t * 1.3 - j * .7 + i) + 1.2 * furia + .25 * drena;
        if (!a.alto) c += (.42 + .3 * Math.sin(rt * 2.1 - j * .75 + a.s) + .25 * gD - c) * drena;   // ondulan como tirando hilos
        d.rotation.x = -c * .7; p2.rotation.x = -c; d.rotation.z = (j - 1.5) * (.1 + .05 * Math.sin(rt * .7 + a.s)) * drena;
      });
      brazo(a, body, u.torso, meta, dir, dt, furia > .3 ? 13 : 2.3 + 1.7 * drena, t);
      a.tinta.opacity = drena * (.45 + .5 * tiron); a.sello.rotation.z = t * a.s * 1.4;
      if (body.visible && drena > .3) {
        palma(a, _p);
        for (let j = 0; j < 3; j++) {
          const x = R(-180, 180), z = R(-180, 180), v = R(1.2, 2.2);
          st.fx.emit(x, 10, z, (_p.x - x) / v, (_p.y - 10) / v, (_p.z - z) / v, ENERGIA[j], v);
        }
      }
    });
    st.aura.material.opacity = drena * (.2 + .1 * Math.sin(t * 4));
    st.aura.rotation.y += dt * .5;
    st.retroceso = Math.max(0, st.retroceso - dt * 5);
    u.torso.rotation.x -= .09 * st.retroceso; u.cabeza.rotation.x -= .22 * furia;
    if (body.visible) for (let i = 0; i < 4; i++) {   // bruma cósmica en cintura y silueta
      st.fx.emit(body.position.x + R(-420, 420) * C.escala, -600 + R(-200, 150), body.position.z + R(-100, 250) * C.escala, R(-25, 25), R(20, 110), 0, i ? 0x1c2a78 : 0x5a2a9a, R(1.5, 3));
    }
    u.piel.uniforms.t.value = t; u.piel.uniforms.ira.value = .45 * Math.max(enojo - .4, mira);
    animarEfectos(st, t, u);
    st.laser(st, t, dt, u);
    st.burbujas(st, dt, win(t, 56, 74, 3));
    const pulso = 1 + .08 * Math.sin(t * 1.1) + .2 * furia;
    st.halo.fondo.scale.set(2900 * pulso, 2900 * pulso, 1); st.halo.fondo.material.opacity = (.4 + .25 * furia) * ver; st.halo.nucleo.material.opacity = .3 * ver;
    st.halo.ojos.forEach(o => { o.material.color.copy(colA); o.material.opacity = .45 + .25 * Math.sin(t * 2.3) + .3 * mira; });
    st.melena(t, Math.max(furia, mira), resp * 28, ver);
    st.vacio(st, t, body.position);
    st.drenaje(st, t, u, drena);
    st.fx.paso(dt); st.polvo.paso(dt);

    if (t >= C.fin) {                                  // fin + enfriamiento de 3 min
      st.fin = true; dropEnt(e);
      entidadCooldowns[e.key] = T + C.espera;
    }
  }

  function onDestroy(e) {
    const st = e.boss; if (!st) return;
    st.fin = true;
    if (scene.onBeforeRender === st.hook) scene.onBeforeRender = st.prev;
    scene.background.copy(st.cielo);
    camera.near = st.near; camera.far = st.far; camera.updateProjectionMatrix();
    camera.position.copy(camBase); camera.lookAt(0, 0, 0);
    liberar(e.mesh);
  }

  window.ENTIDADES.boss = {
    nombre: 'Boss',
    alias: ['boss', 'jefe', 'silueta', 'el boss', 'el jefe', 'ojos de serpiente', 'serpiente oscura', 'sombra gigante'],
    descripcion: 'titán cósmico de cuatro brazos con ojos de serpiente',
    tipo: 'evento', volador: true,
    hp: 65000, dmg: 450, rate: 2.2, rng: 18, spd: 14, r: 36,
    build, init, update, onDestroy
  };
})();
