// =====================================================================
//  EL COLOSO — MENÚ DE CONFIGURACIÓN (engranaje)
//  Archivo: menu.js  (junto a game.js; game.js lo carga solo)
// ---------------------------------------------------------------------
//  · Engranaje debajo del botón LOCAL. No pausa el juego.
//  · Opción 1: ocultar los mensajes (el log se sigue actualizando).
//  · Opción 2: ocultar la vida del Coloso (la vida sigue funcionando).
//  Solo cambia lo que se VE: no toca vida, daño ni mensajes.
//
//  PARA AÑADIR UNA OPCIÓN: agrega un objeto a OPCIONES. "selector" es el
//  elemento de la pantalla que se oculta cuando la casilla está marcada.
// =====================================================================
(function(){
'use strict';
if(window.MENU_JUEGO) return;

// ---------- AJUSTES ----------
const RECORDAR = true;                    // recordar las casillas al recargar
const CLAVE = 'coloso_menu_v1';
const ALTURA_COMPACTA = 420;              // con teclado abierto se oculta el Coloso

const OPCIONES = [
  {id: 'mensajes', titulo: 'Ocultar mensajes', on: 'Mensajes ocultos', off: 'Mensajes visibles', selector: '#log'},
  {id: 'vida', titulo: 'Ocultar vida', on: 'Barra del Coloso oculta', off: 'Barra del Coloso visible', selector: '#boss'}
];

const stage = document.getElementById('stage');
if(!stage) return;

let estado = {};
if(RECORDAR){
  try { estado = JSON.parse(localStorage.getItem(CLAVE)) || {}; } catch(e){ estado = {}; }
}
function guardar(){
  if(!RECORDAR) return;
  try { localStorage.setItem(CLAVE, JSON.stringify(estado)); } catch(e){ /* sin almacenamiento */ }
}

// ---------- ESTILOS (paleta del Coloso) ----------
const css = `
.mn-ocultable{transition:opacity .35s ease, transform .45s cubic-bezier(.3,1.4,.5,1), visibility 0s linear 0s}
#log.mn-oculto{opacity:0;transform:translateX(-40px);visibility:hidden;transition:opacity .3s, transform .35s ease-in, visibility 0s linear .35s}
#boss.mn-oculto{opacity:0;transform:translateY(-44px);visibility:hidden;transition:opacity .3s, transform .35s ease-in, visibility 0s linear .35s}

/* ---- ENGRANAJE ---- */
#mnBoton{position:absolute;top:90px;right:14px;width:46px;height:46px;padding:0;border-radius:50%;
  border:2px solid #5a6078;background:radial-gradient(circle at 35% 30%,#4a5068,#2d3242 75%);
  box-shadow:0 3px 0 #1a1d28,0 6px 12px #0007;z-index:9;cursor:pointer;-webkit-tap-highlight-color:transparent;
  transition:transform .15s, border-color .3s, box-shadow .3s}
#mnBoton:active{transform:scale(.86)}
#mnBoton svg{display:block;width:100%;height:100%;overflow:visible}
.mn-giro{transform-origin:24px 24px;transition:transform .7s cubic-bezier(.3,1.6,.5,1)}
.mn-rueda{transform-origin:24px 24px;animation:mnTic 6s ease-in-out infinite}
.mn-diente{fill:#aab1c9;stroke:#1a1d28;stroke-width:1.5;stroke-linejoin:round;transition:fill .3s}
.mn-centro{fill:#ffd54a;transition:fill .3s}
#mnBoton.abierto{border-color:#ffd54a;box-shadow:0 3px 0 #1a1d28,0 0 16px #ffd54a88}
#mnBoton.abierto .mn-giro{transform:rotate(225deg)}
#mnBoton.abierto .mn-rueda{animation:mnGira 5s linear infinite}
#mnBoton.abierto .mn-diente{fill:#ffd54a}
#mnBoton.abierto .mn-centro{fill:#ff8a2a;animation:mnLatido 1.2s ease-in-out infinite}
#mnBoton::after{content:"";position:absolute;inset:-4px;border-radius:50%;border:3px solid #ffd54a;opacity:0;pointer-events:none}
#mnBoton.pulso::after{animation:mnAnillo .55s ease-out}
@keyframes mnTic{0%,70%{transform:rotate(0)}76%{transform:rotate(-14deg)}86%{transform:rotate(100deg)}91%{transform:rotate(86deg)}96%,100%{transform:rotate(90deg)}}
@keyframes mnGira{to{transform:rotate(360deg)}}
@keyframes mnLatido{50%{opacity:.55}}
@keyframes mnAnillo{0%{opacity:1;transform:scale(.8)}100%{opacity:0;transform:scale(1.9)}}

/* ---- CONTENEDOR ---- */
#mnMenu{position:absolute;top:190px;right:12px;width:270px;max-width:calc(100% - 24px);z-index:8;
  visibility:hidden;opacity:0;transform:translate(14px,-70px) scale(.25);transform-origin:90% -10%;
  transition:transform .26s ease-in, opacity .2s ease-in, visibility 0s linear .26s, top .25s}
#mnMenu.abierto{visibility:visible;opacity:1;transform:none;
  transition:transform .5s cubic-bezier(.25,1.5,.45,1), opacity .2s, visibility 0s, top .25s}

/* ---- PANEL ---- */
.mn-panel{position:relative;z-index:2;overflow:hidden;border-radius:16px;padding:10px 10px 12px;
  background:linear-gradient(165deg,#4a5068,#2d3242 55%,#222635);border:3px solid #5a6078;
  box-shadow:0 0 0 2px #1a1d28,0 12px 28px #000a, inset 0 1px 0 #ffffff22}
.mn-franja{height:7px;margin:-10px -10px 8px;background:repeating-linear-gradient(45deg,#ffd54a 0 10px,#2d3242 10px 20px);background-size:28.28px 100%}
.abierto .mn-franja{animation:mnFranja 1s linear infinite}
@keyframes mnFranja{to{background-position:28.28px 0}}
.mn-cabecera{display:flex;align-items:center;justify-content:space-between;padding:0 4px 8px}
.mn-titulo{font-size:14px;font-weight:900;letter-spacing:2px;color:#ffd54a;text-shadow:0 2px 0 #1a1d28}
.mn-cerrar{width:28px;height:28px;padding:5px;border-radius:8px;border:2px solid #5a6078;background:#1e2230;cursor:pointer}
.mn-cerrar:active{transform:scale(.85)}
.mn-cerrar svg{display:block;width:100%;height:100%;stroke:#c5cbe0;stroke-width:4;stroke-linecap:round}
.mn-tornillo{position:absolute;bottom:4px;width:5px;height:5px;border-radius:50%;background:#8b91a8;box-shadow:inset -1px -1px 0 #1a1d28}
.mn-scan{position:absolute;left:0;right:0;top:-40px;height:36px;pointer-events:none;background:linear-gradient(transparent,#ffd54a2e,transparent)}
.abierto .mn-scan{animation:mnScan 3.2s ease-in .35s infinite}
@keyframes mnScan{0%{top:-40px}45%,100%{top:110%}}

/* ---- OPCIONES ---- */
.mn-opcion{display:flex;align-items:center;gap:12px;width:100%;margin-top:8px;padding:10px;text-align:left;cursor:pointer;
  border-radius:12px;border:2px solid #444b63;background:linear-gradient(#323749,#272b3a);color:#eef0f8;font-family:inherit;
  -webkit-tap-highlight-color:transparent;transition:border-color .25s, transform .12s, box-shadow .25s}
.mn-opcion:active{transform:scale(.96)}
.mn-opcion[aria-checked="true"]{border-color:#ffd54a;box-shadow:0 0 12px #ffd54a55, inset 0 0 14px #ffd54a18}
.abierto .mn-opcion{animation:mnEntra .45s cubic-bezier(.25,1.4,.45,1) both}
.abierto .mn-opcion:nth-of-type(2){animation-delay:.18s}
.abierto .mn-opcion:nth-of-type(1){animation-delay:.1s}
@keyframes mnEntra{from{opacity:0;translate:44px 0}to{opacity:1;translate:0 0}}
.mn-texto{flex:1;min-width:0}
.mn-texto b{display:block;font-size:14px}
.mn-texto small{display:block;margin-top:2px;font-size:11px;color:#9aa2bd;transition:color .25s}
.mn-opcion[aria-checked="true"] small{color:#ffd54a}

/* ---- CASILLA: check amarillo / equis roja ---- */
.mn-caja{position:relative;flex:none;width:36px;height:36px;border-radius:9px;background:#161925;
  border:2px solid #7a3340;box-shadow:inset 0 3px 6px #000a;transition:border-color .25s}
.mn-caja svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible;fill:none;stroke-linecap:round;stroke-linejoin:round}
.mn-caja path{stroke-width:5.5;stroke-dasharray:40;transition:stroke-dashoffset .28s ease, opacity .1s}
.mn-equis path{stroke:#ff3b3b;stroke-dashoffset:0;transition-delay:.1s}
.mn-equis path:nth-child(2){transition-delay:.2s}
.mn-check path{stroke:#ffd54a;stroke-dashoffset:40;opacity:0}
[aria-checked="true"] .mn-caja{border-color:#ffd54a}
[aria-checked="true"] .mn-equis path{stroke-dashoffset:40;opacity:0;transition-delay:0s}
[aria-checked="true"] .mn-check path{stroke-dashoffset:0;opacity:1;transition-delay:.12s}
.mn-caja.salta{animation:mnSalta .42s ease}
@keyframes mnSalta{30%{transform:scale(.75) rotate(-8deg)}65%{transform:scale(1.22) rotate(6deg)}}
.mn-chispa{position:fixed;width:7px;height:7px;border-radius:2px;pointer-events:none;z-index:9}

/* ---- COLOSO DECORATIVO ---- */
.mn-coloso{position:absolute;left:34px;top:-84px;width:150px;height:100px;z-index:1;pointer-events:none;overflow:visible}
.abierto .mn-coloso{animation:mnAsoma .7s cubic-bezier(.25,1.5,.45,1) .12s both}
@keyframes mnAsoma{from{translate:0 84px}to{translate:0 0}}
.mn-cuerpo{transform-origin:75px 100px}
.abierto .mn-cuerpo{animation:mnRespira 2.8s ease-in-out infinite}
@keyframes mnRespira{50%{transform:translateY(-3px) scale(1.015)}}
.mn-cabeza{transform-origin:75px 66px}
.abierto .mn-cabeza{animation:mnMira 7s ease-in-out infinite}
@keyframes mnMira{0%,40%,100%{transform:rotate(0)}48%,60%{transform:rotate(-6deg)}70%,84%{transform:rotate(5deg)}}
.mn-cabeza.si{animation:mnSi .7s ease !important}
.mn-cabeza.no{animation:mnNo .7s ease !important}
@keyframes mnSi{25%,70%{transform:translateY(8px)}48%{transform:translateY(-2px)}}
@keyframes mnNo{20%,60%{transform:translateX(-8px) rotate(-5deg)}40%,80%{transform:translateX(8px) rotate(5deg)}}
.mn-ojos{transform-origin:75px 37px;transition:translate .25s}
.abierto .mn-ojos{animation:mnParpadeo 3.7s infinite}
@keyframes mnParpadeo{0%,92%,100%{transform:scaleY(1)}95%{transform:scaleY(.1)}}
.mn-antena{transform-box:fill-box;transform-origin:50% 100%}
.abierto .mn-antena{animation:mnAntena 1.9s ease-in-out infinite}
.abierto .mn-antena.der{animation-delay:-.9s}
@keyframes mnAntena{0%,100%{transform:rotate(-7deg)}50%{transform:rotate(7deg)}}
.abierto .mn-nucleo{animation:mnLatido 1.2s ease-in-out infinite}
.mn-mano{position:absolute;top:-13px;width:34px;height:36px;z-index:3;pointer-events:none;overflow:visible}
.mn-mano.izq{left:22px}
.mn-mano.der{left:164px}
.abierto .mn-mano{animation:mnAgarra .45s cubic-bezier(.25,1.6,.45,1) .38s both, mnDedos 4.5s ease-in-out 1.4s infinite}
.abierto .mn-mano.der{animation-delay:.52s, 3.4s}
@keyframes mnAgarra{from{translate:0 -24px;opacity:0;scale:1.3}to{translate:0 0;opacity:1;scale:1}}
@keyframes mnDedos{0%,82%,100%{transform:translateY(0)}87%{transform:translateY(-6px)}92%{transform:translateY(1px)}}

#mnMenu.compacto{top:90px;right:68px;width:250px;max-width:calc(100% - 80px)}
#mnMenu.compacto .mn-coloso,#mnMenu.compacto .mn-mano{display:none}
#mnMenu.compacto .mn-opcion{padding:6px 10px;margin-top:6px}
`;
const style = document.createElement('style');
style.textContent = css;
document.head.appendChild(style);

// ---------- DIBUJOS PROPIOS (SVG) ----------
function engranajeSVG(){
  const pts = [];
  for(let i = 0; i < 8; i++){
    const base = i * Math.PI / 4;
    [[-0.30, 13], [-0.17, 19], [0.17, 19], [0.30, 13]].forEach(([d, r]) => {
      pts.push((24 + Math.cos(base + d) * r).toFixed(1) + ',' + (24 + Math.sin(base + d) * r).toFixed(1));
    });
  }
  return `<svg viewBox="0 0 48 48" aria-hidden="true"><g class="mn-giro"><g class="mn-rueda">
    <polygon class="mn-diente" points="${pts.join(' ')}"/>
    <circle cx="24" cy="24" r="8" fill="#2d3242" stroke="#1a1d28" stroke-width="1.5"/>
    <rect class="mn-centro" x="20.5" y="20.5" width="7" height="7" rx="2"/>
  </g></g></svg>`;
}

const COLOSO_SVG = `<svg class="mn-coloso" viewBox="0 0 150 100" aria-hidden="true">
 <g class="mn-cuerpo">
  <rect x="34" y="66" width="82" height="40" rx="4" fill="#4a5068"/>
  <rect x="44" y="72" width="62" height="30" fill="#2d3242"/>
  <circle class="mn-nucleo" cx="75" cy="78" r="8" fill="#ff8a2a" stroke="#ff6a1a" stroke-width="3"/>
  <g stroke="#1a1d28" stroke-width="1.5">
   <polygon points="6,72 14,58 34,56 46,68 42,88 14,90" fill="#4a5068"/>
   <polygon points="144,72 136,58 116,56 104,68 108,88 136,90" fill="#4a5068"/>
   <rect x="11" y="56" width="30" height="7" fill="#2d3242"/><rect x="109" y="56" width="30" height="7" fill="#2d3242"/>
  </g>
  <rect x="62" y="56" width="26" height="12" fill="#3b4054"/>
  <g class="mn-cabeza">
   <g class="mn-antena izq"><rect x="40" y="10" width="4" height="30" fill="#3b4054"/><circle cx="42" cy="10" r="5" fill="#ff8a2a"/></g>
   <g class="mn-antena der"><rect x="106" y="10" width="4" height="30" fill="#3b4054"/><circle cx="108" cy="10" r="5" fill="#ff8a2a"/></g>
   <rect x="48" y="20" width="54" height="42" rx="3" fill="#5a6078" stroke="#1a1d28" stroke-width="2"/>
   <polygon points="50,20 56,11 94,11 100,20" fill="#2d3242" stroke="#1a1d28" stroke-width="2"/>
   <rect x="53" y="30" width="44" height="14" fill="#1a1a1a"/>
   <g class="mn-ojos" fill="#ff2a2a"><rect x="58" y="33" width="12" height="8"/><rect x="80" y="33" width="12" height="8"/></g>
   <path d="M60 49h30M60 53h30M60 57h30" stroke="#1a1a1a" stroke-width="2"/>
  </g>
 </g>
</svg>`;

const manoSVG = lado => `<svg class="mn-mano ${lado}" viewBox="0 0 34 36" aria-hidden="true">
  <g stroke="#1a1d28" stroke-width="1.5">
   <rect x="2" y="1" width="30" height="16" rx="4" fill="#2d3242"/>
   <rect x="3" y="14" width="6" height="17" rx="2" fill="#4a5068"/><rect x="10.5" y="14" width="6" height="20" rx="2" fill="#4a5068"/>
   <rect x="18" y="14" width="6" height="20" rx="2" fill="#4a5068"/><rect x="25.5" y="14" width="6" height="16" rx="2" fill="#4a5068"/>
  </g></svg>`;

const CAJA = `<span class="mn-caja">
  <svg class="mn-equis" viewBox="0 0 32 32"><path d="M9 9L23 23"/><path d="M23 9L9 23"/></svg>
  <svg class="mn-check" viewBox="0 0 32 32"><path d="M6 17L13 24L27 8"/></svg></span>`;

// ---------- CONSTRUCCIÓN ----------
const boton = document.createElement('button');
boton.id = 'mnBoton';
boton.type = 'button';
boton.setAttribute('aria-label', 'Configuración');
boton.setAttribute('aria-expanded', 'false');
boton.innerHTML = engranajeSVG();

const menu = document.createElement('div');
menu.id = 'mnMenu';
menu.innerHTML = COLOSO_SVG + manoSVG('izq') + manoSVG('der') + `
  <div class="mn-panel">
    <div class="mn-franja"></div>
    <div class="mn-cabecera">
      <span class="mn-titulo">AJUSTES</span>
      <button type="button" class="mn-cerrar" aria-label="Cerrar"><svg viewBox="0 0 16 16"><path d="M3 3l10 10M13 3L3 13"/></svg></button>
    </div>
    <div class="mn-lista">${OPCIONES.map(o => `
      <button type="button" class="mn-opcion" role="checkbox" data-id="${o.id}">
        ${CAJA}<span class="mn-texto"><b>${o.titulo}</b><small></small></span>
      </button>`).join('')}
    </div>
    <i class="mn-tornillo" style="left:5px"></i><i class="mn-tornillo" style="right:5px"></i>
    <div class="mn-scan"></div>
  </div>`;
stage.appendChild(menu);
stage.appendChild(boton);

const cabeza = menu.querySelector('.mn-cabeza');
const ojos = menu.querySelector('.mn-ojos');

// ---------- LÓGICA ----------
function reiniciarAnim(el, ...clases){
  el.classList.remove('si', 'no', 'pulso', 'salta');
  void el.getBoundingClientRect();      // obliga a reiniciar la animación
  el.classList.add(...clases);
}

function aplicar(op){
  const marcado = !!estado[op.id];
  const fila = menu.querySelector(`[data-id="${op.id}"]`);
  fila.setAttribute('aria-checked', String(marcado));
  fila.querySelector('small').textContent = marcado ? op.on : op.off;
  const destino = document.querySelector(op.selector);
  if(destino){
    destino.classList.add('mn-ocultable');
    destino.classList.toggle('mn-oculto', marcado);
  }
}

function chispas(el, color){
  if(!el.animate) return;
  const r = el.getBoundingClientRect();
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  for(let i = 0; i < 10; i++){
    const p = document.createElement('i');
    p.className = 'mn-chispa';
    p.style.cssText = `left:${cx - 3}px;top:${cy - 3}px;background:${color}`;
    document.body.appendChild(p);
    const a = i / 10 * Math.PI * 2, d = 22 + Math.random() * 18;
    const anim = p.animate([
      {transform: 'translate(0,0) rotate(0deg) scale(1)', opacity: 1},
      {transform: `translate(${Math.cos(a) * d}px,${Math.sin(a) * d}px) rotate(220deg) scale(.2)`, opacity: 0}
    ], {duration: 480, easing: 'cubic-bezier(.2,.7,.4,1)', fill: 'forwards'});
    anim.onfinish = () => p.remove();
  }
}

function ajustarTamano(){
  menu.classList.toggle('compacto', stage.clientHeight > 0 && stage.clientHeight < ALTURA_COMPACTA);
}

let abierto = false;
function abrir(v){
  if(v === abierto) return;
  abierto = v;
  if(v) ajustarTamano();
  menu.classList.toggle('abierto', v);
  boton.classList.toggle('abierto', v);
  boton.setAttribute('aria-expanded', String(v));
  reiniciarAnim(boton, 'pulso');
}

boton.addEventListener('click', () => { abrir(!abierto); chispas(boton, '#ffd54a'); });
menu.querySelector('.mn-cerrar').addEventListener('click', () => abrir(false));

menu.querySelectorAll('.mn-opcion').forEach((fila, i) => {
  const op = OPCIONES.find(o => o.id === fila.dataset.id);
  fila.addEventListener('click', () => {
    estado[op.id] = !estado[op.id];
    guardar();
    aplicar(op);
    const caja = fila.querySelector('.mn-caja');
    reiniciarAnim(caja, 'salta');
    chispas(caja, estado[op.id] ? '#ffd54a' : '#ff3b3b');
    reiniciarAnim(cabeza, estado[op.id] ? 'si' : 'no');   // el Coloso asiente o niega
    ojos.style.translate = '0 ' + (i ? 2 : 1) + 'px';
    setTimeout(() => { ojos.style.translate = ''; }, 700);
  });
});
cabeza.addEventListener('animationend', e => {
  if(e.animationName === 'mnSi' || e.animationName === 'mnNo') cabeza.classList.remove('si', 'no');
});

// Tocar la arena también cierra el menú (el juego nunca se pausa)
const lienzo = document.getElementById('c');
if(lienzo) lienzo.addEventListener('pointerdown', () => abrir(false));
addEventListener('resize', ajustarTamano);

OPCIONES.forEach(aplicar);
window.MENU_JUEGO = {abrir: () => abrir(true), cerrar: () => abrir(false)};
})();
// prueba
