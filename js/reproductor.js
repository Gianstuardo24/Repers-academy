// Reproductor de clases: video en partes (cambia de archivo sin que se note) o audio con portada animada.
const ICO = {
  play: '<path d="M7 4.5v15a1 1 0 0 0 1.5.86l12.4-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5z"/>',
  pausa: '<rect x="6" y="4" width="4.2" height="16" rx="1.2"/><rect x="13.8" y="4" width="4.2" height="16" rx="1.2"/>',
  atras: '<path d="M12 5V2L7 6l5 4V7a6 6 0 1 1-6 6H4a8 8 0 1 0 8-8z"/>',
  adel: '<path d="M12 5V2l5 4-5 4V7a6 6 0 1 0 6 6h2a8 8 0 1 1-8-8z"/>',
  son: '<path d="M4 9v6h4l5 4V5L8 9H4zm12.5 3a4.5 4.5 0 0 0-2.5-4v8a4.5 4.5 0 0 0 2.5-4zM14 3.2v2.1a7 7 0 0 1 0 13.4v2.1a9 9 0 0 0 0-17.6z"/>',
  mudo: '<path d="M4 9v6h4l5 4V5L8 9H4zm15.6 3 2.2-2.2-1.4-1.4-2.2 2.2-2.2-2.2-1.4 1.4 2.2 2.2-2.2 2.2 1.4 1.4 2.2-2.2 2.2 2.2 1.4-1.4z"/>',
  full: '<path d="M4 9V4h5v2H6v3H4zm10-5h5v5h-2V6h-3V4zM4 15h2v3h3v2H4v-5zm13 3v-3h2v5h-5v-2h3z"/>',
};
const svg = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICO[k]}</svg>`;
export const fmt = (s) => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };
const VELS = [1, 1.25, 1.5, 2, 0.75];

export function crearReproductor(raiz, op) {
  const P = op.fuentes, DUR = op.duracion, CAPS = op.capitulos || [], audio = op.tipo === 'audio';
  raiz.innerHTML = `
  <div class="rep${audio ? ' audio' : ''}">
    <div class="esc contenedor">
      <video playsinline preload="metadata"></video>
      ${audio ? `<div class="portada"><span class="num"></span><span class="raya"></span><span class="txt"><small></small><b></b></span></div><div class="ondas">${'<i></i>'.repeat(36)}</div>` : ''}
      <div class="giro"></div>
      <div class="velo"><button class="bigplay" aria-label="Reproducir">${svg('play')}</button></div>
    </div>
    <div class="ctl">
      <div class="barra" role="slider" tabindex="0" aria-label="Posición de la clase" aria-valuemin="0" aria-valuemax="${Math.round(DUR)}" aria-valuenow="0">
        <div class="riel"><div class="lleno"></div><div class="marcas"></div></div><div class="bola"></div><div class="punta"></div>
      </div>
      <div class="fila-ctl">
        <button class="bt b-play" aria-label="Reproducir">${svg('play')}</button>
        <button class="bt b-atras" aria-label="Retroceder 10 segundos">${svg('atras')}<small>10</small></button>
        <button class="bt b-adel" aria-label="Avanzar 10 segundos"><small>10</small>${svg('adel')}</button>
        <span class="hora"><b class="h-now">0:00</b> / ${fmt(DUR)}</span>
        <span class="ahora"></span>
        <button class="bt vel" aria-label="Velocidad">1×</button>
        <button class="bt b-son" aria-label="Silenciar">${svg('son')}</button>
        <button class="bt b-full" aria-label="Pantalla completa">${svg('full')}</button>
      </div>
    </div>
  </div>`;
  const $ = (s) => raiz.querySelector(s);
  const rep = $('.rep'), esc = $('.esc'), v = $('video'), barra = $('.barra'), lleno = $('.lleno'), bola = $('.bola'), punta = $('.punta');
  if (audio && op.portada) {
    $('.portada .num').textContent = op.portada.num; $('.portada small').textContent = op.portada.etq; $('.portada b').textContent = op.portada.titulo;
    raiz.querySelectorAll('.ondas i').forEach((i, k) => { i.style.setProperty('--h', (30 + 60 * Math.abs(Math.sin(k * 1.7))) + '%'); i.style.animationDelay = (-k * 0.13) + 's'; });
  }
  if (op.poster && !audio) v.poster = op.poster;
  let cur = -1, quiere = false, pend = null, vel = 1, arrastra = false, ultimaG = op.inicio || 0, vivo = true;
  const parteEn = (g) => { for (let i = P.length - 1; i >= 0; i--) if (g >= P[i].s - 1e-3) return i; return 0; };
  const gNow = () => (cur < 0 ? ultimaG : P[cur].s + (pend != null ? pend : v.currentTime || 0));
  const fallo = (e) => { if (e && e.name === 'NotAllowedError') { quiere = false; ui(); } };
  function cargar(i, off) { cur = i; pend = off; esc.classList.add('carga'); v.src = P[i].u; if (quiere) v.play().catch(fallo); else v.load(); }
  function ir(g, play) {
    g = Math.max(0, Math.min(DUR - 0.05, g)); if (play !== undefined) quiere = play;
    const i = parteEn(g), off = g - P[i].s; ultimaG = g;
    if (i !== cur) cargar(i, off); else { try { v.currentTime = off; } catch { } if (quiere && v.paused) v.play().catch(fallo); }
    pintar(g); ui();
  }
  v.addEventListener('loadedmetadata', () => { if (pend != null) { try { v.currentTime = pend; } catch { } pend = null; } v.playbackRate = vel; if (quiere && v.paused) v.play().catch(fallo); });
  v.addEventListener('canplay', () => esc.classList.remove('carga'));
  v.addEventListener('playing', () => { esc.classList.remove('carga'); ui(); });
  v.addEventListener('waiting', () => esc.classList.add('carga'));
  v.addEventListener('pause', () => { if (v.paused && !v.ended && pend == null) { quiere = false; op.alPausa && op.alPausa(gNow()); } ui(); });
  v.addEventListener('play', () => { quiere = true; ui(); });
  v.addEventListener('ended', () => {
    if (cur < P.length - 1) ir(P[cur + 1].s + 0.001, true);
    else { quiere = false; ultimaG = DUR; ui(); op.alFin && op.alFin(); }
  });
  const pre = document.createElement('video'); pre.preload = 'auto'; pre.muted = true; let preI = -1;
  v.addEventListener('timeupdate', () => { if (cur >= 0 && cur < P.length - 1 && v.currentTime > P[cur].d * 0.45 && preI !== cur + 1) { preI = cur + 1; pre.src = P[cur + 1].u; pre.load(); } });
  function alternar() {
    if (cur < 0) { ir(ultimaG >= DUR - 1 ? 0 : ultimaG, true); return; }
    if (!quiere) { quiere = true; if (gNow() >= DUR - 0.1) { ir(0, true); return; } v.play().catch(fallo); }
    else { quiere = false; v.pause(); }
    ui();
  }
  function ui() {
    const on = quiere;
    $('.b-play').innerHTML = svg(on ? 'pausa' : 'play'); $('.b-play').setAttribute('aria-label', on ? 'Pausar' : 'Reproducir');
    $('.velo').classList.toggle('fuera', cur >= 0); rep.classList.toggle('sonando', on && !v.paused);
  }
  const marcas = $('.marcas');
  CAPS.forEach((c, i) => { if (i) { const s = document.createElement('span'); s.style.left = (c.t / DUR * 100) + '%'; marcas.appendChild(s); } });
  const capAt = (g) => { let k = -1; CAPS.forEach((c, i) => { if (g >= c.t - 0.05) k = i; }); return k; };
  let cAct = -2;
  function pintar(g) {
    const f = Math.min(1, g / DUR);
    if (!arrastra) { lleno.style.width = f * 100 + '%'; bola.style.left = f * 100 + '%'; }
    $('.h-now').textContent = fmt(g); barra.setAttribute('aria-valuenow', Math.round(g));
    const c = capAt(g);
    if (c !== cAct) { cAct = c; const a = $('.ahora'); a.textContent = ''; if (c >= 0) { const b = document.createElement('b'); b.textContent = c + 1 + '. '; a.append(b, document.createTextNode(CAPS[c].n)); } }
    op.alTiempo && op.alTiempo(g);
  }
  (function bucle() { if (!vivo) return; if (cur >= 0 && !arrastra) { const g = gNow(); ultimaG = g; pintar(g); } requestAnimationFrame(bucle); })();
  const ratio = (e) => { const r = barra.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)); };
  function vista(f) {
    const g = f * DUR, c = capAt(g); punta.textContent = ''; const b = document.createElement('b'); b.textContent = fmt(g); punta.append(b);
    if (c >= 0) punta.append(document.createTextNode(CAPS[c].n));
    const w = barra.getBoundingClientRect().width, pw = punta.offsetWidth || 80; punta.style.left = Math.max(pw / 2, Math.min(w - pw / 2, f * w)) + 'px';
  }
  barra.addEventListener('pointermove', (e) => { const f = ratio(e); vista(f); if (arrastra) { lleno.style.width = f * 100 + '%'; bola.style.left = f * 100 + '%'; } });
  barra.addEventListener('pointerdown', (e) => { arrastra = true; barra.classList.add('arr'); barra.setPointerCapture(e.pointerId); const f = ratio(e); vista(f); lleno.style.width = f * 100 + '%'; bola.style.left = f * 100 + '%'; });
  barra.addEventListener('pointerup', (e) => { if (!arrastra) return; arrastra = false; barra.classList.remove('arr'); ir(ratio(e) * DUR, cur < 0 ? true : quiere); });
  barra.addEventListener('pointercancel', () => { arrastra = false; barra.classList.remove('arr'); });
  barra.addEventListener('keydown', (e) => { const g = gNow(); const m = { ArrowRight: g + 5, ArrowLeft: g - 5, Home: 0, End: DUR - 1 }; if (e.key in m) { e.preventDefault(); ir(m[e.key]); } });
  $('.bigplay').addEventListener('click', (e) => { e.stopPropagation(); alternar(); });
  esc.addEventListener('click', alternar);
  $('.b-play').addEventListener('click', alternar);
  $('.b-atras').addEventListener('click', () => ir(gNow() - 10));
  $('.b-adel').addEventListener('click', () => ir(gNow() + 10));
  $('.vel').addEventListener('click', (e) => { vel = VELS[(VELS.indexOf(vel) + 1) % VELS.length]; v.playbackRate = vel; v.defaultPlaybackRate = vel; e.currentTarget.textContent = String(vel).replace('.', ',') + '×'; });
  $('.b-son').addEventListener('click', (e) => { v.muted = !v.muted; e.currentTarget.innerHTML = svg(v.muted ? 'mudo' : 'son'); });
  $('.b-full').addEventListener('click', () => {
    const d = document; if (d.fullscreenElement || d.webkitFullscreenElement) { (d.exitFullscreen || d.webkitExitFullscreen).call(d); return; }
    if (rep.requestFullscreen) rep.requestFullscreen().catch(() => { }); else if (rep.webkitRequestFullscreen) rep.webkitRequestFullscreen(); else if (v.webkitEnterFullscreen) v.webkitEnterFullscreen();
  });
  const teclas = (e) => {
    if (e.target.closest('input,textarea,select,[contenteditable]')) return;
    if (e.key === ' ' && !e.target.closest('button,[role=slider],.tr span')) { e.preventDefault(); alternar(); }
    else if (e.key === 'k' || e.key === 'K') alternar();
    else if (e.key === 'j' || e.key === 'J') ir(gNow() - 10);
    else if (e.key === 'l' || e.key === 'L') ir(gNow() + 10);
  };
  document.addEventListener('keydown', teclas);
  pintar(ultimaG); ui();
  return {
    ir, alternar, tiempo: gNow, reproduciendo: () => quiere,
    destruir() { vivo = false; document.removeEventListener('keydown', teclas); try { v.pause(); v.removeAttribute('src'); v.load(); pre.removeAttribute('src'); } catch { } },
  };
}
