// =====================================================================
//  ENTIDAD GIGANTE: COLOSO ALIADO (coloso_aliado.js) — PARTE 1/2
//  • Coloso de nuestro equipo en tonos rojizos oscuros (sin saturar).
//  • 3000 HP, ataques originales (pisotón + láser), láser en 200 DMG.
//  • Sin Fase 2: al bajar del 30% HP activa escudo permanente.
//  • Solo ataca y daña a El Coloso (npc).
//  • Sistema de animación 1:1 con syncNpc() del Coloso original.
// =====================================================================
window.ENTIDADES = window.ENTIDADES || {};
const CA_CFG = {
hp: 3000,
velBase: 30,
umbralEscudoPerm: 0.30,
cdPisoton: 20,
cdLaser: 4.0,
cdEscudo: 10.0,
duracionEscudo: 4.0,
reduccionEscudo: 0.2,
dmgPisoton: 200,
radioPisoton: 125,
dmgLaser: 200,
rng: 110,
r: 26
};
// =====================================================================
//  MODELO 3D — todo el cuerpo vive dentro de un "rig" interno para
//  poder replicar el bote vertical del Coloso original sin que el
//  motor (updateEnts) sobrescriba la posición Y del mesh raíz.
// =====================================================================
function buildColosoAliadoModel(){
const g = new THREE.Group();
const rig = new THREE.Group();
const m = 0x7a3b3b, dk = 0x4d2326, armor = 0x632d30, darkMetal = 0x38191c;
const accent = 0xb83b28, glowColor = 0xc94a32;
// ---------- PIERNAS ----------
const legL = new THREE.Group(), legR = new THREE.Group();
legL.position.set(-12, 30, 0);
legR.position.set(12, 30, 0);
const crearPierna = (leg, side) => {
const muslo = part(box(16, 14, 16), armor, 0, -7, 0);
muslo.castShadow = true;
leg.add(muslo);
const placa1 = part(box(17, 3, 17), darkMetal, 0, -2, 0);
 const placa2 = part(box(17, 3, 17), darkMetal, 0, -12, 0);
 leg.add(placa1, placa2);
 const rodilla = part(sph(9, 8), dk, 0, -16, 0);
 rodilla.scale.set(1, 0.8, 1);
 leg.add(rodilla);
 const piston = part(cyl(1.5, 1.5, 8, 6), darkMetal, side * 7, -16, 0);
 piston.rotation.z = side * 0.3;
 leg.add(piston);
 const pantorrilla = part(box(14, 18, 14), armor, 0, -28, 0);
 const placaL = part(box(2, 16, 15), darkMetal, side * 8, -28, 0);
 leg.add(pantorrilla, placaL);
 const tobillo = part(sph(7, 6), dk, 0, -38, 0);
 const bota = part(box(16, 8, 20), darkMetal, 0, -44, 2);
 const punta = part(box(14, 6, 8), m, 0, -44, 10);
 const suela = part(box(17, 2, 21), 0x241214, 0, -48, 2);
 leg.add(tobillo, bota, punta, suela);
 for(let i = 0; i < 3; i++){
   const tornillo = part(cyl(0.8, 0.8, 1, 6), 0x8f5b5b, side * 7, -25 - i * 5, 7);
   tornillo.rotation.x = Math.PI / 2;
   leg.add(tornillo);
 }
};
crearPierna(legL, -1);
crearPierna(legR, 1);
rig.add(legL, legR);
// ---------- TORSO ----------
const torso = new THREE.Group();
const torsoBase = part(box(48, 42, 28), armor, 0, 51, 0);
const pecho = part(box(44, 38, 4), darkMetal, 0, 52, 14);
const ladoL = part(box(4, 36, 26), darkMetal, -24, 52, 0);
const ladoR = part(box(4, 36, 26), darkMetal, 24, 52, 0);
torso.add(torsoBase, pecho, ladoL, ladoR);
const nucleo = glow(sph(9, 10), glowColor, 0, 54, 16);
const anilloNucleo = part(new THREE.TorusGeometry(11, 1.5, 8, 16), accent, 0, 54, 16);
anilloNucleo.rotation.x = Math.PI / 2;
torso.add(nucleo, anilloNucleo);
for(let i = 0; i < 3; i++){
const vent = part(box(8, 1.5, 1), 0x241214, -15 + i * 15, 65, 16);
torso.add(vent);
}
const abdomen = part(box(40, 12, 26), dk, 0, 36, 0);
torso.add(abdomen);
rig.add(torso);
// ---------- HOMBROS Y BRAZOS ----------
const armL = new THREE.Group(), armR = new THREE.Group();
armL.position.set(-34, 70, 0);
armR.position.set(34, 70, 0);
const crearBrazo = (arm, side) => {
const hombrera = part(sph(14, 10), armor, 0, 0, 0);
hombrera.scale.set(1.2, 0.9, 1.1);
const placaHombro = part(box(18, 4, 16), darkMetal, 0, 8, 0);
arm.add(hombrera, placaHombro);
for(let i = 0; i < 4; i++){
   const remache = part(cyl(0.6, 0.6, 1, 6), 0x8f5b5b, side * 8, 6 - i * 4, 7);
   remache.rotation.x = Math.PI / 2;
   arm.add(remache);
 }
 const bicep = part(box(13, 20, 13), armor, 0, -14, 0);
 const placaBicepL = part(box(2, 18, 14), darkMetal, side * 7, -14, 0);
 const codo = part(sph(8, 8), dk, 0, -26, 0);
 arm.add(bicep, placaBicepL, codo);
 if(side === 1){
   const antebrazo = part(box(14, 22, 14), armor, 0, -38, 0);
   const canon = part(cyl(4, 5, 16, 8), darkMetal, 0, -48, 6);
   canon.rotation.x = Math.PI / 2;
   const puntaCanon = glow(cyl(3, 3, 2, 8), glowColor, 0, -48, 14);
   puntaCanon.rotation.x = Math.PI / 2;
   arm.add(antebrazo, canon, puntaCanon);
   for(let i = 0; i < 3; i++){
     const detalle = part(cyl(5.5, 5.5, 1, 8), dk, 0, -42 - i * 4, 6);
     detalle.rotation.x = Math.PI / 2;
     arm.add(detalle);
   }
 } else {
   const antebrazo = part(box(14, 22, 14), armor, 0, -38, 0);
   arm.add(antebrazo);
 }
 const muneca = part(sph(7, 6), dk, 0, -50, 0);
 const mano = part(box(16, 14, 16), darkMetal, 0, -58, 0);
 arm.add(muneca, mano);
 for(let i = 0; i < 4; i++){
   const dedo = part(box(3, 8, 3), armor, -5 + i * 3.5, -68, 0);
   arm.add(dedo);
 }
 const pulgar = part(box(3, 7, 3), armor, side * 8, -62, 4);
 arm.add(pulgar);
};
crearBrazo(armL, -1);
crearBrazo(armR, 1);
rig.add(armL, armR);
// ---------- CUELLO Y CABEZA ----------
const cuello = part(cyl(10, 12, 8, 8), dk, 0, 76, 0);
rig.add(cuello);
for(let i = 0; i < 2; i++){
const anillo = part(new THREE.TorusGeometry(11, 1, 6, 12), darkMetal, 0, 74 + i * 4, 0);
anillo.rotation.x = Math.PI / 2;
rig.add(anillo);
}
const cabeza = part(box(24, 20, 22), armor, 0, 88, 0);
const visor = part(box(20, 6, 2), 0x241214, 0, 88, 11);
const ojoL = glow(box(6, 4, 2), 0xd93838, -6, 88, 12);
const ojoR = glow(box(6, 4, 2), 0xd93838, 6, 88, 12);
const placaCabeza = part(box(22, 4, 20), darkMetal, 0, 98, 0);
rig.add(cabeza, visor, ojoL, ojoR, placaCabeza);
const antenaL = part(cyl(1.5, 1.5, 12, 6), dk, -13, 92, 0);
const antenaR = part(cyl(1.5, 1.5, 12, 6), dk, 13, 92, 0);
const puntaAntL = glow(sph(2, 6), glowColor, -13, 98, 0);
const puntaAntR = glow(sph(2, 6), glowColor, 13, 98, 0);
rig.add(antenaL, antenaR, puntaAntL, puntaAntR);
for(let i = 0; i < 4; i++){
const rejilla = part(box(14, 1, 1), 0x241214, 0, 82 - i * 2, 11);
rig.add(rejilla);
}
// ---------- DETALLES FINALES ----------
for(let i = 0; i < 3; i++){
const tubo = part(cyl(2, 2, 30, 6), dk, -8 + i * 8, 50, -14);
tubo.rotation.x = Math.PI / 2;
rig.add(tubo);
}
for(let i = 0; i < 4; i++){
for(let j = 0; j < 2; j++){
const tornillo = part(cyl(0.8, 0.8, 1, 6), 0x8f5b5b, -18 + i * 12, 40 + j * 20, 14);
tornillo.rotation.x = Math.PI / 2;
rig.add(tornillo);
}
}
const shield = new THREE.Mesh(
new THREE.SphereGeometry(72, 16, 12),
new THREE.MeshBasicMaterial({color: 0xd9534f, transparent: true, opacity: 0.30, depthWrite: false})
);
shield.position.set(0, 50, 0);
shield.visible = false;
rig.add(shield);
g.add(rig);
g.userData = {rig, legL, legR, armL, armR, torso, shield, h: 100};
return g;
}
// =====================================================================
//  ANIMACIÓN — réplica exacta de syncNpc() del Coloso original
//  (mismas curvas, mismos valores, mismo suavizado k = dt * 14)
// =====================================================================
function caAnim(e, dt){
const ud = e.mesh && e.mesh.userData;
if(!ud || !ud.rig) return;
const k = Math.min(1, dt * 14);
const sw = Math.sin(T * 6); // fase1 del original (el aliado no tiene fase2)
// Giro suave del cuerpo hacia la dirección objetivo (igual que npc.rot/npc.face)
e.rot = turn(e.rot, e.face, Math.min(1, dt * 8));
e.mesh.rotation.y = e.rot;
const walking = e.pose === 'walk';
// Bote vertical del cuerpo al caminar (idéntico al original)
ud.rig.position.y = walking ? Math.abs(sw) * 2 : 0;
// Brazos: mapa de poses idéntico al del Coloso original
const armX = {stomp: -2.6, laser: -1.5, sky: -3.0, wave: 0};
const aL = e.pose in armX ? armX[e.pose] : walking ? sw * .5 : .08;
const aR = e.pose in armX ? armX[e.pose] : walking ? -sw * .5 : .08;
ud.armL.rotation.x += (aL - ud.armL.rotation.x) * k;
ud.armR.rotation.x += (aR - ud.armR.rotation.x) * k;
const rz = e.pose === 'wave' ? 2.4 + Math.sin(T * 10) * .35 : 0;
ud.armR.rotation.z += (rz - ud.armR.rotation.z) * k;
// Piernas: balanceo opuesto (igual que el original)
ud.legL.rotation.x += ((walking ? -sw * .6 : 0) - ud.legL.rotation.x) * k;
ud.legR.rotation.x += ((walking ? sw * .6 : 0) - ud.legR.rotation.x) * k;
}
function caEjecutarAtaque(e, tipo){
if(typeof npc === 'undefined' || !npc || npc.dead) return;
const d = Math.hypot(npc.x - e.x, npc.z - e.z);
const cd = e.caCd;
if(tipo === 'pisoton'){
cd.pisoton = CA_CFG.cdPisoton;
e.pose = 'stomp';
e.poseT = 0.7; // igual que npc.poseT = .7 * cdScale (cdScale=1)
ring(e.x, e.z, CA_CFG.radioPisoton, 0xd9534f);
boom(e.x, 12, e.z, 68, 0xb83b28, 0.45);
shake = Math.max(shake, 0.35);
if(d <= CA_CFG.radioPisoton + 48){
hurtNpc(CA_CFG.dmgPisoton);
} else {
}
} else if(tipo === 'laser'){
cd.laser = CA_CFG.cdLaser;
e.pose = 'sky';
e.poseT = 1.0; // igual que npc.poseT = 1 * cdScale (cdScale=1)
beam(e.x, 70, e.z, e.x, 700, e.z, 0xd9534f, 5, 0.55);
beam(e.x, 110, e.z, npc.x, 60, npc.z, 0xff6b5b, 6, 0.35);
boom(npc.x, 60, npc.z, 44, 0xd9534f, 0.35);
shake = Math.max(shake, 0.22);
hurtNpc(CA_CFG.dmgLaser);
// Log del láser eliminado por solicitud del usuario
} else if(tipo === 'escudo'){
e.shield = CA_CFG.duracionEscudo;
cd.escudo = CA_CFG.cdEscudo;
ring(e.x, e.z, 88, 0xd9534f);
boom(e.x, 50, e.z, 55, 0xff6b5b, 0.35);
}
}
// =====================================================================
//  ENTIDAD GIGANTE: COLOSO ALIADO (coloso_aliado.js) — PARTE 2/2
// =====================================================================
const CA_ALIASES = [
'coloso aliado', 'coloso_aliado', 'coloso rojo', 'coloso amigo',
'coloso oscuro', 'coloso rebelde', 'coloso traidor', 'coloso equipo',
'mini coloso', 'aliado', 'el coloso', 'coloso'
];
window.ENTIDADES.coloso_aliado = {
nombre: 'Coloso Aliado',
alias: CA_ALIASES,
descripcion: 'coloso aliado rojo oscuro (3000 HP, pisotón y láser de 200 DMG, escudo permanente al 30% HP)',
tipo: 'unidad',
movimientoPropio: true,
hp: CA_CFG.hp,
dmg: 0,
rate: 1,
rng: CA_CFG.rng,
spd: CA_CFG.velBase,
r: CA_CFG.r,
spawnPadding: 44,
build: buildColosoAliadoModel,
init(e){
e.pose = 'idle';
e.poseT = 0;
e.shield = 0;
e.escudoPermanente = false;
e.reduccionEscudo = CA_CFG.reduccionEscudo;
e.caCd = {pisoton: 0.8, laser: 0.4, escudo: 1.5};
e.wt = 0;
e.gx = e.x;
e.gz = e.z;
e.busy = true;
if(typeof npc !== 'undefined' && npc){
e.face = Math.atan2(npc.x - e.x, npc.z - e.z);
} else {
e.face = e.rot;
}
ring(e.x, e.z, 70, 0x993333);
},
update(e, dt){
const ud = e.mesh && e.mesh.userData;
if(!ud) return;
if(!e.caCd || typeof e.caCd !== 'object'){
   e.caCd = {pisoton: 0.8, laser: 0.4, escudo: 1.5};
 }
 // Escudo permanente al llegar al 30% de vida o menos
 if(!e.escudoPermanente && e.hp > 0 && e.hp <= e.max * CA_CFG.umbralEscudoPerm){
   e.escudoPermanente = true;
   e.shield = Infinity;
   ring(e.x, e.z, 125, 0xd9534f);
   boom(e.x, 50, e.z, 75, 0xff6b5b, 0.55);
 }
 e.poseT = Math.max(0, e.poseT - dt);
 e.caCd.pisoton -= dt;
 e.caCd.laser -= dt;
 e.caCd.escudo -= dt;
 if(e.escudoPermanente){
   e.shield = Infinity;
 } else {
   e.shield = Math.max(0, e.shield - dt);
 }
 e.busy = true;
 let moving = false;
 const bossVivo = (typeof npc !== 'undefined' && npc && !npc.dead);
 if(bossVivo){
   const dx = npc.x - e.x, dz = npc.z - e.z, d = Math.hypot(dx, dz) || 1;
   e.face = Math.atan2(dx, dz);
   if(d > 105 && e.poseT <= 0){
     e.x += dx / d * CA_CFG.velBase * dt;
     e.z += dz / d * CA_CFG.velBase * dt;
     moving = true;
   }
   if(!e.escudoPermanente && e.shield <= 0 && e.caCd.escudo <= 0 && e.hp < e.max * 0.65){
     caEjecutarAtaque(e, 'escudo');
   }
   if(d <= CA_CFG.radioPisoton + 32 && e.caCd.pisoton <= 0){
     caEjecutarAtaque(e, 'pisoton');
   } else if(e.caCd.laser <= 0){
     caEjecutarAtaque(e, 'laser');
   }
 } else {
   e.wt -= dt;
   if(e.wt <= 0){
     e.gx = rnd(-120, 120);
     e.gz = rnd(-120, 120);
     e.wt = rnd(2, 5);
   }
   const dx = e.gx - e.x, dz = e.gz - e.z, d = Math.hypot(dx, dz);
   if(d > 8){
     e.face = Math.atan2(dx, dz);
     e.x += dx / d * CA_CFG.velBase * dt;
     e.z += dz / d * CA_CFG.velBase * dt;
     moving = true;
   }
 }
 if(e.poseT <= 0) e.pose = moving ? 'walk' : 'idle';
 // Animación centralizada (idéntica a syncNpc del Coloso original)
 caAnim(e, dt);
 // Escudo visual
 if(ud.shield){
   const escudoActivo = e.escudoPermanente || e.shield > 0;
   ud.shield.visible = escudoActivo;
   if(escudoActivo){
     const pulse = 0.96 + 0.06 * Math.sin(T * 10);
     ud.shield.scale.setScalar(pulse);
   }
 }
},
onDestroy(e){
boom(e.x, 50, e.z, 65, 0x993333, 0.55);
ring(e.x, e.z, 80, 0x632d30);
},
info(e){
if(e.escudoPermanente) return 'escudo permanente · cazando al Coloso';
if(e.shield > 0) return 'escudo activo';
return 'cazando al Coloso';
}
};