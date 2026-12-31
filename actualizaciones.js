// =====================================================================
//  ACTUALIZACIONES — si hay una versión nueva, es obligatorio instalarla
// =====================================================================
(() => {
  const REPO = 'ECHVL/KillColoso';
  const actual = +window.VERSION_APP;
  if(!actual) return;                       // fuera del APK no hace nada

  const URL_APK = `https://github.com/${REPO}/releases/latest/download/KillColoso.apk`;
  let visible = false;

  const K = '#170a1c';
  const caja = (x,y,w,h,f,extra='') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="5" fill="${f}" stroke="${K}" stroke-width="5" ${extra}/>`;
  const cabeza = `<svg viewBox="0 0 260 170">
    <g class="brazo">${caja(8,118,50,60,'#5f6996')}${caja(202,118,50,60,'#5f6996')}
      ${caja(30,108,62,36,'#4a5278')}${caja(168,108,62,36,'#4a5278')}</g>
    ${caja(58,132,144,50,'#66709f')}
    <g class="cara">
      ${caja(78,6,22,32,'#ff9a2a')}${caja(160,6,22,32,'#ff9a2a')}
      ${caja(72,28,116,106,'#66709f')}${caja(64,20,132,24,'#7e89b8')}
      ${caja(86,56,88,42,'#3a1425')}
      <g class="ojos"><path d="M93 64l30 10-4 14-26-7zM167 64l-30 10 4 14 26-7z" fill="#ff3030" stroke="${K}" stroke-width="3"/></g>
      ${caja(104,108,52,12,K)}
    </g></svg>`;
  const mano = `<svg viewBox="0 0 60 56">${caja(4,4,52,30,'#5f6996')}
    ${[6,23,40].map(x => caja(x,24,14,28,'#7e89b8')).join('')}</svg>`;

  const css = `
  #act{position:fixed;inset:0;z-index:10000;display:flex;align-items:center;justify-content:center;
    background:rgba(20,20,28,.9);font-family:system-ui,sans-serif;animation:aFondo .4s both;touch-action:none}
  #act .todo{position:relative;width:min(84vw,340px);margin-top:90px;animation:aCae .8s cubic-bezier(.2,1.4,.4,1) both}
  #act .jefe{position:absolute;width:82%;left:9%;bottom:calc(100% - 26px);animation:aSube .7s .55s cubic-bezier(.2,1.5,.4,1) both}
  #act svg{display:block;width:100%;overflow:visible}
  #act .panel{position:relative;background:#3b4054;border:5px solid #ffd21f;border-radius:18px;
    box-shadow:0 0 0 5px ${K},0 14px 0 5px rgba(0,0,0,.35);padding:30px 20px 24px;text-align:center;color:#fff}
  #act h2{margin:0 0 8px;font-size:23px;color:#ffd21f;font-style:italic;text-shadow:0 3px 0 ${K}}
  #act p{margin:0 0 18px;font-size:15px;line-height:1.4;color:#d9dbe6}
  #act button{position:relative;overflow:hidden;width:100%;padding:15px;font-size:18px;font-weight:800;color:${K};
    background:#ffd21f;border:4px solid ${K};border-radius:12px;box-shadow:0 5px 0 #a8860c;animation:aLatido 1.4s ease-in-out infinite}
  #act button::after{content:'';position:absolute;top:0;bottom:0;width:40px;left:-60px;background:rgba(255,255,255,.6);
    transform:skewX(-20deg);animation:aBrillo 2.2s infinite}
  #act button:active{transform:translateY(4px);box-shadow:none}
  #act .mano{position:absolute;width:62px;top:-26px;animation:aAgarra .4s .95s both,aAprieta 2s 1.4s ease-in-out infinite}
  #act .izq{left:4px}#act .der{right:4px}
  #act .cara{animation:aMira 3s ease-in-out infinite;transform-origin:130px 134px}
  #act .ojos{animation:aOjos 3.5s infinite;transform-origin:130px 76px}
  #act .chispa{position:absolute;width:9px;height:9px;background:#ffd21f;bottom:-20px;animation:aChispa 3s linear infinite}
  @keyframes aFondo{from{opacity:0}}
  @keyframes aCae{from{transform:translateY(-110vh) rotate(-8deg)}}
  @keyframes aSube{from{transform:translateY(80px);opacity:0}}
  @keyframes aAgarra{from{transform:translateY(-40px);opacity:0}}
  @keyframes aAprieta{50%{transform:translateY(3px)}}
  @keyframes aMira{25%{transform:rotate(-4deg)}75%{transform:rotate(4deg)}}
  @keyframes aOjos{0%,92%,100%{transform:scaleY(1)}96%{transform:scaleY(.1)}}
  @keyframes aLatido{50%{transform:scale(1.04)}}
  @keyframes aBrillo{40%,100%{left:120%}}
  @keyframes aChispa{to{transform:translateY(-85vh) rotate(300deg);opacity:0}}`;

  function mostrar(){
    if(visible) return;
    // espera a que termine la pantalla de carga
    if(document.getElementById('cg')) return void setTimeout(mostrar, 300);
    visible = true;
    window.CARGA_ACTIVA = true;             // detiene el dibujo del juego
    if(document.activeElement) document.activeElement.blur();
    const estilo = document.createElement('style');
    estilo.textContent = css;
    const capa = document.createElement('div');
    capa.id = 'act';
    capa.innerHTML = [...Array(10)].map((_,i) => `<i class="chispa" style="left:${5+i*9.7}%;animation-delay:-${i*.7%3}s"></i>`).join('') +
      `<div class="todo"><div class="jefe">${cabeza}</div>
        <div class="panel"><h2>¡NUEVA VERSIÓN!</h2>
          <p>El Coloso trae cambios. Actualiza para seguir jugando.</p>
          <button type="button">ACTUALIZAR</button></div>
        <div class="mano izq">${mano}</div><div class="mano der">${mano}</div></div>`;
    capa.querySelector('button').onclick = () => { location.href = URL_APK; };
    document.head.appendChild(estilo);
    document.body.appendChild(capa);
  }

  const leer = () => { try { return +localStorage.getItem('versionNueva'); } catch(e){ return 0; } };
  const guardar = v => { try { localStorage.setItem('versionNueva', v); } catch(e){} };

  function revisar(){
    fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {cache:'no-store'})
      .then(r => r.ok ? r.json() : null)
      .then(d => {
        const nueva = d && +d.tag_name.replace('v','');
        if(nueva > actual){ guardar(nueva); mostrar(); }
      })
      .catch(() => {});                     // sin internet: se puede jugar
  }

  if(leer() > actual) mostrar();            // ya se sabía: bloquea aunque no haya internet
  revisar();
  document.addEventListener('visibilitychange', () => { if(!document.hidden) revisar(); });
})();
