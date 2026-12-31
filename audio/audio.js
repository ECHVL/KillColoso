// =====================================================================
//  AUDIO — control de soundtracks (Fase 1, Fase 2, Eventos Celestial,
//          Eventos Horror y Boss)
// =====================================================================
window.AUDIO_BGM = (() => {
  // -------------------------------------------------------------------
  //  APARTADO SENCILLO 1: entidades que activan celestial.mp3
  //  (puedes poner 'nombre', 'nombre.js' o mayúsculas; se normaliza solo)
  // -------------------------------------------------------------------
  const EVENT_ENTITIES = new Set([
    'diablo',
    'leviatan',
    'tifon',
    'seth'
  ]);

  // -------------------------------------------------------------------
  //  APARTADO SENCILLO 2: entidades que activan horror.mp3
  //  (categoría terror; mismas reglas que celestial)
  // -------------------------------------------------------------------
  const HORROR_ENTITIES = new Set([
    'cloverfield',
    'pennywise'
  ]);

  // -------------------------------------------------------------------
  //  APARTADO SENCILLO 3: entidades/eventos que activan boss.mp3
  //  (solo boss.js por ahora; añade más si quieres)
  // -------------------------------------------------------------------
  const BOSS_ENTITIES = new Set([
    'boss'
  ]);

  const FADE_MS = 2000;             // 2 s de fade out / fade in
  const CELESTIAL_RETRY_MS = 1500;  // 1.5 s de espera si la entidad sigue viva
  const HORROR_RETRY_MS = 1500;     // 1.5 s de espera si la entidad sigue viva

  const tracks = {
    fase1: null,
    fase2: null,
    celestial: null,
    horror: null,
    boss: null
  };

  let currentKey = null;        // pista de fase activa ('fase1' o 'fase2')
  let desiredKey = 'fase1';     // pista de fase deseada según el estado del coloso
  let unlocked = false;
  let muted = false;
  let volume = 0.35;

  // Estado de entidades con evento celestial activas en escena
  const activeEventEntities = new Set();
  let eventModeActive = false;          // true mientras celestial.mp3 debe sonar
  let celestialRetryTimer = null;
  let celestialWaitingRestart = false;

  // Estado de entidades de terror activas en escena
  const activeHorrorEntities = new Set();
  let horrorModeActive = false;         // true mientras horror.mp3 debe sonar
  let horrorRetryTimer = null;
  let horrorWaitingRestart = false;

  // Estado del evento boss (boss.mp3 suena una vez, de principio a fin)
  let bossModeActive = false;           // true mientras boss.mp3 debe sonar

  // Control de fades activos por pista
  const fadeRafs = {
    fase1: null,
    fase2: null,
    celestial: null,
    horror: null,
    boss: null
  };

  function normalizeEntityKey(name){
    return String(name || '')
      .trim()
      .toLowerCase()
      .replace(/\.js$/i, '');
  }

  function makeTrack(src, loop){
    const el = new Audio(src);
    el.loop = Boolean(loop);
    el.preload = 'auto';
    el.volume = 0;
    el.muted = muted;
    // Android: pausar la música al salir de la app y reanudarla al volver
    let pausadoPorSalir = false;
    document.addEventListener('visibilitychange', () => {
      if(document.hidden){
        pausadoPorSalir = !el.paused;
        el.pause();
      } else if(pausadoPorSalir){
        pausadoPorSalir = false;
        el.play().catch(() => {});
      }
    });
    return el;
  }

  function cancelFade(key){
    if(fadeRafs[key] !== null){
      cancelAnimationFrame(fadeRafs[key]);
      fadeRafs[key] = null;
    }
  }

  function clearCelestialRetry(){
    if(celestialRetryTimer !== null){
      clearTimeout(celestialRetryTimer);
      celestialRetryTimer = null;
    }
    celestialWaitingRestart = false;
  }

  function clearHorrorRetry(){
    if(horrorRetryTimer !== null){
      clearTimeout(horrorRetryTimer);
      horrorRetryTimer = null;
    }
    horrorWaitingRestart = false;
  }

  function safePlay(el){
    if(!el) return;
    el.muted = muted;
    const p = el.play();
    if(p && typeof p.catch === 'function'){
      p.catch(() => {});
    }
  }

  function fadeTrack(key, toVol, durationMs, opts = {}){
    const el = tracks[key];
    if(!el) return;

    cancelFade(key);

    const fromVol = Math.max(0, Math.min(1, el.volume));
    const targetVol = Math.max(0, Math.min(1, toVol));

    if(opts.resetTime){
      try { el.currentTime = 0; } catch (_) {}
    }

    if(opts.startPlay){
      safePlay(el);
    }

    if(durationMs <= 0 || Math.abs(targetVol - fromVol) < 0.001){
      el.volume = targetVol;
      if(opts.pauseAtEnd && targetVol === 0){
        el.pause();
        if(opts.resetOnPause){
          try { el.currentTime = 0; } catch (_) {}
        }
      }
      if(typeof opts.onDone === 'function') opts.onDone();
      return;
    }

    const t0 = performance.now();
    const step = (now) => {
      const u = Math.min(1, (now - t0) / durationMs);
      // Curva suave (ease-in-out)
      const ease = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
      el.volume = fromVol + (targetVol - fromVol) * ease;

      if(u < 1){
        fadeRafs[key] = requestAnimationFrame(step);
      } else {
        fadeRafs[key] = null;
        el.volume = targetVol;
        if(opts.pauseAtEnd && targetVol === 0){
          el.pause();
          if(opts.resetOnPause){
            try { el.currentTime = 0; } catch (_) {}
          }
        }
        if(typeof opts.onDone === 'function') opts.onDone();
      }
    };

    fadeRafs[key] = requestAnimationFrame(step);
  }

  // -------------------------------------------------------------------
  //  Helpers de "pista de fase" (fase1 / fase2)
  // -------------------------------------------------------------------
  function fadeOutPhaseTracks(){
    for(const k of ['fase1', 'fase2']){
      const el = tracks[k];
      if(el && !el.paused){
        fadeTrack(k, 0, FADE_MS, {
          pauseAtEnd: true,
          resetOnPause: false // Conserva currentTime para reanudar luego
        });
      }
    }
  }

  function resumePhaseTrack(){
    const phaseKey = desiredKey === 'fase2' ? 'fase2' : 'fase1';
    const phaseEl = tracks[phaseKey];
    if(phaseEl){
      currentKey = phaseKey;
      fadeTrack(phaseKey, volume, FADE_MS, {
        resetTime: false,
        startPlay: true
      });
    }
  }

  // -------------------------------------------------------------------
  //  CELESTIAL (eventos)
  // -------------------------------------------------------------------
  function handleCelestialEnded(){
    if(!eventModeActive || activeEventEntities.size === 0) return;
    // Si boss u horror están activos, no reintentar celestial
    if(bossModeActive || horrorModeActive) return;
    clearCelestialRetry();
    celestialWaitingRestart = true;

    celestialRetryTimer = setTimeout(() => {
      celestialRetryTimer = null;
      celestialWaitingRestart = false;
      if(!eventModeActive || activeEventEntities.size === 0) return;
      if(bossModeActive || horrorModeActive) return;

      const cel = tracks.celestial;
      if(!cel) return;
      fadeTrack('celestial', volume, FADE_MS, {
        resetTime: true,
        startPlay: true
      });
    }, CELESTIAL_RETRY_MS);
  }

  function enterEventMusic(){
    if(!tracks.celestial) return;
    // Si boss o horror están sonando, no arrancamos celestial todavía.
    // Cuando terminen, se decidirá si entra celestial.
    if(bossModeActive || horrorModeActive) return;

    clearCelestialRetry();

    const wasAlreadyEvent = eventModeActive;
    eventModeActive = true;

    fadeOutPhaseTracks();

    // Si ya estaba en modo evento (o se reinicia), siempre empieza desde el inicio
    if(wasAlreadyEvent){
      cancelFade('celestial');
      tracks.celestial.pause();
      try { tracks.celestial.currentTime = 0; } catch (_) {}
      tracks.celestial.volume = 0;
    }

    fadeTrack('celestial', volume, FADE_MS, {
      resetTime: true,
      startPlay: true
    });
  }

  function exitEventMusic(){
    if(!eventModeActive) return;
    eventModeActive = false;
    clearCelestialRetry();

    // Fade out de celestial.mp3 (2 s) y reinicio de su puntero al terminar
    if(tracks.celestial){
      fadeTrack('celestial', 0, FADE_MS, {
        pauseAtEnd: true,
        resetOnPause: true
      });
    }

    // Reanudar la pista de fase correspondiente DESDE DONDE SE QUEDÓ con fade in
    // (solo si boss/horror no están activos; si lo están, ya sonarán ellos)
    if(!bossModeActive && !horrorModeActive){
      resumePhaseTrack();
    }
  }

  // -------------------------------------------------------------------
  //  HORROR (eventos de terror)
  // -------------------------------------------------------------------
  function handleHorrorEnded(){
    if(!horrorModeActive || activeHorrorEntities.size === 0) return;
    // Si boss está activo, no reintentar horror
    if(bossModeActive) return;
    clearHorrorRetry();
    horrorWaitingRestart = true;

    horrorRetryTimer = setTimeout(() => {
      horrorRetryTimer = null;
      horrorWaitingRestart = false;
      if(!horrorModeActive || activeHorrorEntities.size === 0) return;
      if(bossModeActive) return;

      const hor = tracks.horror;
      if(!hor) return;
      fadeTrack('horror', volume, FADE_MS, {
        resetTime: true,
        startPlay: true
      });
    }, HORROR_RETRY_MS);
  }

  function enterHorrorMusic(){
    if(!tracks.horror) return;
    // Si boss está sonando, no arrancamos horror todavía.
    // Si celestial estaba sonando, horror tiene prioridad: lo apagamos.
    if(bossModeActive) return;

    if(eventModeActive && tracks.celestial && !tracks.celestial.paused){
      cancelFade('celestial');
      fadeTrack('celestial', 0, FADE_MS, {
        pauseAtEnd: true,
        resetOnPause: true
      });
      eventModeActive = false;
      clearCelestialRetry();
    }

    clearHorrorRetry();

    const wasAlreadyHorror = horrorModeActive;
    horrorModeActive = true;

    fadeOutPhaseTracks();

    // Si ya estaba en modo horror (o se reinicia), siempre empieza desde el inicio
    if(wasAlreadyHorror){
      cancelFade('horror');
      tracks.horror.pause();
      try { tracks.horror.currentTime = 0; } catch (_) {}
      tracks.horror.volume = 0;
    }

    fadeTrack('horror', volume, FADE_MS, {
      resetTime: true,
      startPlay: true
    });
  }

  function exitHorrorMusic(){
    if(!horrorModeActive) return;
    horrorModeActive = false;
    clearHorrorRetry();

    // Fade out de horror.mp3 (2 s) y reinicio de su puntero al terminar
    if(tracks.horror){
      fadeTrack('horror', 0, FADE_MS, {
        pauseAtEnd: true,
        resetOnPause: true
      });
    }

    // Si aún hay entidades celestial vivas, entrar en celestial
    if(activeEventEntities.size > 0){
      enterEventMusic();
      return;
    }

    // Si no, volver a la pista de fase desde donde se quedó
    if(!bossModeActive){
      resumePhaseTrack();
    }
  }

  // -------------------------------------------------------------------
  //  BOSS (boss.mp3 — una sola pasada, de principio a fin, sin reintento)
  //  No tiene lógica de "muerte": boss es un evento, no una entidad que muera.
  // -------------------------------------------------------------------
  function handleBossEnded(){
    // La canción terminó de forma natural. Salimos del modo boss.
    if(!bossModeActive) return;
    bossModeActive = false;

    // Asegurarnos de que boss.mp3 queda en silencio (ya terminó)
    if(tracks.boss){
      cancelFade('boss');
      tracks.boss.volume = 0;
      try { tracks.boss.currentTime = 0; } catch (_) {}
    }

    // Prioridad tras boss: horror > celestial > pista de fase
    if(activeHorrorEntities.size > 0){
      enterHorrorMusic();
      return;
    }
    if(activeEventEntities.size > 0){
      enterEventMusic();
      return;
    }

    // Si no, volver a la pista de fase desde donde estaba
    resumePhaseTrack();
  }

  function enterBossMusic(){
    if(!tracks.boss) return;

    // Cancelar cualquier reintento pendiente de celestial u horror
    clearCelestialRetry();
    clearHorrorRetry();

    // Si celestial estaba sonando, lo apagamos con fade (boss tiene prioridad)
    if(eventModeActive && tracks.celestial && !tracks.celestial.paused){
      cancelFade('celestial');
      fadeTrack('celestial', 0, FADE_MS, {
        pauseAtEnd: true,
        resetOnPause: true
      });
    }
    // Si horror estaba sonando, lo apagamos con fade (boss tiene prioridad)
    if(horrorModeActive && tracks.horror && !tracks.horror.paused){
      cancelFade('horror');
      fadeTrack('horror', 0, FADE_MS, {
        pauseAtEnd: true,
        resetOnPause: true
      });
    }

    bossModeActive = true;
    eventModeActive = false;
    horrorModeActive = false;

    // Fade out de las pistas de fase
    fadeOutPhaseTracks();

    fadeTrack('boss', volume, FADE_MS, {
      resetTime: true,
      startPlay: true
    });
  }

  // -------------------------------------------------------------------
  //  Init
  // -------------------------------------------------------------------
  function init(opts = {}){
    if(typeof opts.volume === 'number') volume = Math.max(0, Math.min(1, opts.volume));
    tracks.fase1 = makeTrack(opts.fase1 || 'audio/soundtrack1.mp3', true);
    tracks.fase2 = makeTrack(opts.fase2 || 'audio/soundtrack2.mp3', true);
    tracks.celestial = makeTrack(opts.celestial || 'audio/celestial.mp3', false);
    tracks.horror = makeTrack(opts.horror || 'audio/horror.mp3', false);
    tracks.boss = makeTrack(opts.boss || 'audio/boss.mp3', false);

    tracks.celestial.addEventListener('ended', handleCelestialEnded);
    tracks.horror.addEventListener('ended', handleHorrorEnded);
    tracks.boss.addEventListener('ended', handleBossEnded);

    const unlockOnce = () => {
      unlocked = true;
      if(bossModeActive){
        safePlay(tracks.boss);
      } else if(horrorModeActive && activeHorrorEntities.size > 0 && !horrorWaitingRestart){
        safePlay(tracks.horror);
      } else if(eventModeActive && activeEventEntities.size > 0 && !celestialWaitingRestart){
        safePlay(tracks.celestial);
      } else if(!eventModeActive && !horrorModeActive && !bossModeActive){
        play(desiredKey);
      }
    };
    addEventListener('pointerdown', unlockOnce, {once: true});
    addEventListener('keydown', unlockOnce, {once: true});

    play(desiredKey);
  }

  function play(key){
    desiredKey = key;
    if(!tracks.fase1 || !tracks.fase2) return;

    // Si hay un evento, horror o boss activo, no interrumpir; solo guardamos desiredKey
    if(eventModeActive || horrorModeActive || bossModeActive) return;

    if(currentKey === key && !tracks[key].paused) return;

    if(currentKey && tracks[currentKey]){
      cancelFade(currentKey);
      tracks[currentKey].pause();
      tracks[currentKey].currentTime = 0;
    }

    currentKey = key;
    const next = tracks[key];
    cancelFade(key);
    next.volume = volume;
    next.muted = muted;

    safePlay(next);
  }

  function syncPhase(isPhase2){
    const target = isPhase2 ? 'fase2' : 'fase1';
    desiredKey = target;
    if(eventModeActive || horrorModeActive || bossModeActive) return;

    if(target !== currentKey || (unlocked && tracks[target]?.paused)){
      play(target);
    }
  }

  // -------------------------------------------------------------------
  //  Hooks de entidades
  // -------------------------------------------------------------------
  function onEntitySpawn(entityId){
    const key = normalizeEntityKey(entityId);

    // Boss tiene máxima prioridad y lógica propia (evento de duración fija)
    if(BOSS_ENTITIES.has(key)){
      enterBossMusic();
      return true;
    }

    // Entidades de terror (prioridad sobre celestial)
    if(HORROR_ENTITIES.has(key)){
      activeHorrorEntities.add(key);
      enterHorrorMusic();
      return true;
    }

    // Entidades celestial
    if(EVENT_ENTITIES.has(key)){
      activeEventEntities.add(key);
      enterEventMusic();
      return true;
    }

    return false;
  }

  function onEntityDestroy(entityId){
    const key = normalizeEntityKey(entityId);

    // Boss no tiene lógica de muerte: su audio siempre suena completo.

    // Entidades de terror
    if(activeHorrorEntities.has(key)){
      activeHorrorEntities.delete(key);
      if(activeHorrorEntities.size === 0){
        exitHorrorMusic();
      }
      return true;
    }

    // Entidades celestial
    if(activeEventEntities.has(key)){
      activeEventEntities.delete(key);
      if(activeEventEntities.size === 0){
        exitEventMusic();
      }
      return true;
    }

    return false;
  }

  function setEventEntities(list){
    EVENT_ENTITIES.clear();
    if(Array.isArray(list)){
      for(const item of list){
        const k = normalizeEntityKey(item);
        if(k) EVENT_ENTITIES.add(k);
      }
    }
  }

  function getEventEntities(){
    return Array.from(EVENT_ENTITIES);
  }

  function setHorrorEntities(list){
    HORROR_ENTITIES.clear();
    if(Array.isArray(list)){
      for(const item of list){
        const k = normalizeEntityKey(item);
        if(k) HORROR_ENTITIES.add(k);
      }
    }
  }

  function getHorrorEntities(){
    return Array.from(HORROR_ENTITIES);
  }

  function setBossEntities(list){
    BOSS_ENTITIES.clear();
    if(Array.isArray(list)){
      for(const item of list){
        const k = normalizeEntityKey(item);
        if(k) BOSS_ENTITIES.add(k);
      }
    }
  }

  function getBossEntities(){
    return Array.from(BOSS_ENTITIES);
  }

  function toggleMute(){
    muted = !muted;
    for(const k of Object.keys(tracks)){
      if(tracks[k]) tracks[k].muted = muted;
    }
    return muted;
  }

  function setVolume(v){
    volume = Math.max(0, Math.min(1, v));
    for(const k of Object.keys(tracks)){
      const el = tracks[k];
      if(!el) continue;
      if(k === 'celestial'){
        if(eventModeActive && !horrorModeActive && !bossModeActive && !celestialWaitingRestart && !el.paused){
          el.volume = volume;
        }
      } else if(k === 'horror'){
        if(horrorModeActive && !bossModeActive && !horrorWaitingRestart && !el.paused){
          el.volume = volume;
        }
      } else if(k === 'boss'){
        if(bossModeActive && !el.paused){
          el.volume = volume;
        }
      } else if(!eventModeActive && !horrorModeActive && !bossModeActive && k === currentKey && !el.paused){
        el.volume = volume;
      }
    }
  }

  return {
    init,
    play,
    syncPhase,
    onEntitySpawn,
    onEntityDestroy,
    setEventEntities,
    getEventEntities,
    setHorrorEntities,
    getHorrorEntities,
    setBossEntities,
    getBossEntities,
    isEventActive: () => eventModeActive,
    isHorrorActive: () => horrorModeActive,
    isBossActive: () => bossModeActive,
    toggleMute,
    setVolume,
    isMuted: () => muted
  };
})();