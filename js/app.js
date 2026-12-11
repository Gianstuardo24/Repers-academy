import * as D from './datos.js';
import { crearReproductor, fmt } from './reproductor.js';

// ---------- utilidades ----------
const raiz = document.getElementById('app'), cab = document.getElementById('cab');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const LSg = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } };
const LSs = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { } };
const ICO = {
  video: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.4-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/></svg>',
  audio: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 3a9 9 0 0 0-9 9v5a3 3 0 0 0 3 3h1a1 1 0 0 0 1-1v-6a1 1 0 0 0-1-1H5a7 7 0 0 1 14 0h-2a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h1a3 3 0 0 0 3-3v-5a9 9 0 0 0-9-9z"/></svg>',
  ok: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  flecha: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 9l6 6 6-6"/></svg>',
  txt: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h16M4 11h16M4 16h10"/></svg>',
  quiz: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5V14M12 17.2v.1"/></svg>',
  tarj: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="6" width="14" height="12" rx="2"/><path d="M7 3h12a2 2 0 0 1 2 2v10"/></svg>',
  reloj: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
};
function aviso(msg) {
  let a = document.querySelector('.aviso');
  if (!a) { a = document.createElement('div'); a.className = 'aviso'; a.setAttribute('role', 'status'); document.body.appendChild(a); }
  a.textContent = msg; a.classList.add('ver'); clearTimeout(a._t); a._t = setTimeout(() => a.classList.remove('ver'), 3200);
}
const durTxt = (s) => { const m = Math.round(s / 60); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`; };
const hoy = () => new Date().toLocaleDateString('sv-SE');
const masDias = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv-SE'); };
const numCorto = (l) => { const m = /Paso (\d+)/.exec(l.numero); return m ? String(m[1]).padStart(2, '0') : l.numero.slice(0, 2).toUpperCase(); };
const portadaHTML = (num, etq, tit, clase = '') => `<div class="portada ${clase}"><span class="num">${esc(num)}</span><span class="raya"></span><span class="txt"><small>${esc(etq)}</small><b>${esc(tit)}</b></span></div>`;
const portadaClase = (l) => portadaHTML(numCorto(l), l.numero, l.titulo);

// ---------- estado ----------
const S = { yo: null, cat: [], prog: {}, rep: {}, integrante: LSg('ra_integrante', false), rep_ui: null };
const esAdmin = () => S.yo && S.yo.rol === 'admin' && !S.integrante;
const curso = (id) => S.cat.find((c) => c.id === id);
const cursoDe = (lid) => S.cat.find((c) => c.lecciones.some((l) => l.id === lid));
const hechas = (c) => c.lecciones.filter((l) => S.prog[l.id]?.completada).length;
const tarjetasPendientes = () => {
  let n = 0, h = hoy();
  for (const c of S.cat) for (const l of c.lecciones) {
    if (!S.prog[l.id]?.completada) continue;
    for (let i = 0; i < (l.ntarjetas || 0); i++) { const r = S.rep[`${l.id}#${i}`]; if (!r || r.vence <= h) n++; }
  }
  return n;
};
function racha() {
  const dias = new Set(Object.values(S.prog).map((p) => p.actualizado && new Date(p.actualizado).toLocaleDateString('sv-SE')).filter(Boolean));
  Object.values(S.rep).forEach((r) => r.actualizado && dias.add(new Date(r.actualizado).toLocaleDateString('sv-SE')));
  let n = 0; const d = new Date();
  if (!dias.has(d.toLocaleDateString('sv-SE'))) d.setDate(d.getDate() - 1);
  while (dias.has(d.toLocaleDateString('sv-SE'))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
function siguienteDe(c) {
  const conAvance = c.lecciones.filter((l) => S.prog[l.id] && !S.prog[l.id].completada).sort((a, b) => (S.prog[b.id].actualizado || '').localeCompare(S.prog[a.id].actualizado || ''));
  if (conAvance.length) return conAvance[0];
  return c.lecciones.find((l) => !S.prog[l.id]?.completada) || null;
}

// ---------- arranque y rutas ----------
async function arrancar() {
  const tema = LSg('ra_tema', 'sistema'); if (tema !== 'sistema') document.documentElement.dataset.theme = tema;
  raiz.innerHTML = '<div class="cargando"><div class="giro"></div></div>';
  try { S.yo = await D.sesionActual(); } catch { S.yo = null; }
  if (!S.yo) { cab.innerHTML = ''; return vEntrar(); }
  try { [S.cat, S.prog, S.rep] = await Promise.all([D.catalogo(), D.progreso(), D.repaso()]); }
  catch (e) { raiz.innerHTML = `<div class="vacio">No pude cargar la academia: ${esc(e.message)}</div>`; return; }
  pintarCabecera(); ruta();
}
window.addEventListener('hashchange', () => { if (S.yo) ruta(); });
function ruta() {
  if (S.rep_ui) { S.rep_ui(); S.rep_ui = null; }
  const h = location.hash || '#/';
  let m;
  window.scrollTo(0, 0);
  if ((m = /^#\/curso\/([\w-]+)$/.exec(h))) vCurso(m[1]);
  else if ((m = /^#\/clase\/([\w-]+)$/.exec(h))) vClase(m[1]);
  else if (h === '#/repaso') vRepaso();
  else if (h === '#/equipo' && esAdmin()) vEquipo();
  else if (h === '#/cuenta') vCuenta();
  else vInicio();
  pintarCabecera();
}

// ---------- cabecera ----------
function pintarCabecera() {
  const h = location.hash || '#/', pend = tarjetasPendientes(), ini = (S.yo.nombre || S.yo.usuario).trim().slice(0, 1).toUpperCase();
  cab.innerHTML = `<div class="envoltura">
    <a class="logo" href="#/">REPERS<b>.ACADEMY</b></a>
    <nav class="nav">
      <a href="#/" class="${h === '#/' || h.startsWith('#/curso') || h.startsWith('#/clase') ? 'act' : ''}">${ICO.video.replace('<svg', '<svg width="16" height="16"')}<span class="txt">Mis cursos</span></a>
      <a href="#/repaso" class="${h === '#/repaso' ? 'act' : ''}">${ICO.tarj.replace('<svg', '<svg width="16" height="16"')}<span class="txt">Repaso</span>${pend ? `<span class="chapa">${pend}</span>` : ''}</a>
      ${esAdmin() ? `<a href="#/equipo" class="${h === '#/equipo' ? 'act' : ''}"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5a6.5 6.5 0 0 1 3.5 5.5"/></svg><span class="txt">Equipo</span></a>` : ''}
    </nav>
    ${S.yo.rol === 'admin' && S.integrante ? '<button class="modo" id="volverAdmin">Vista de integrante · volver</button>' : ''}
    <div class="yo"><button aria-haspopup="menu" aria-expanded="false" id="yoBtn" title="${esc(S.yo.nombre)}">${esc(ini)}</button></div>
  </div>`;
  const yoBtn = cab.querySelector('#yoBtn');
  yoBtn.addEventListener('click', (e) => { e.stopPropagation(); abrirMenu(yoBtn); });
  cab.querySelector('#volverAdmin')?.addEventListener('click', () => modoIntegrante(false));
}
function abrirMenu(btn) {
  const pad = btn.parentElement; let m = pad.querySelector('.menu');
  if (m) { m.remove(); btn.setAttribute('aria-expanded', 'false'); return; }
  m = document.createElement('div'); m.className = 'menu'; m.setAttribute('role', 'menu');
  m.innerHTML = `<div class="quien"><b>${esc(S.yo.nombre)}</b><span>@${esc(S.yo.usuario)} · ${S.yo.rol === 'admin' ? 'administrador' : 'integrante'}</span></div>
    ${S.yo.rol === 'admin' ? `<button role="menuitem" id="mInt">Ver como integrante <span class="interr ${S.integrante ? 'on' : ''}"></span></button>` : ''}
    <a role="menuitem" href="#/cuenta">Mi cuenta</a>
    <button role="menuitem" id="mSalir">Salir</button>`;
  pad.appendChild(m); btn.setAttribute('aria-expanded', 'true');
  m.querySelector('#mInt')?.addEventListener('click', () => modoIntegrante(!S.integrante));
  m.querySelector('#mSalir').addEventListener('click', async () => { await D.salir(); S.yo = null; location.hash = '#/'; arrancar(); });
  m.querySelector('a').addEventListener('click', () => m.remove());
  const cerrar = (e) => { if (!m.contains(e.target)) { m.remove(); btn.setAttribute('aria-expanded', 'false'); document.removeEventListener('click', cerrar); } };
  setTimeout(() => document.addEventListener('click', cerrar), 0);
}
function modoIntegrante(on) {
  S.integrante = on; LSs('ra_integrante', on);
  aviso(on ? 'Ahora ves la academia como integrante.' : 'Volviste a la vista de administrador.');
  if (!on || location.hash !== '#/equipo') ruta(); else location.hash = '#/';
}

// ---------- entrar ----------
function vEntrar() {
  raiz.innerHTML = `<div class="entrar"><form class="caja" novalidate>
    <span class="logo">REPERS<b>.ACADEMY</b></span>
    <h1>Entra a tu academia</h1>
    <p class="sub">Cursos del equipo, a tu ritmo.</p>
    <label class="campo"><span>Usuario o correo</span><input name="id" autocomplete="username" autocapitalize="none" spellcheck="false" required></label>
    <label class="campo"><span>Contraseña</span><input name="clave" type="password" autocomplete="current-password" required></label>
    <div class="error" role="alert"></div>
    <button class="btn pri" type="submit">Entrar</button>
    <p class="pie">¿Olvidaste tu contraseña? Pídele una nueva al administrador.${D.modoPrueba ? '<br><b>Modo de prueba:</b> tao / repers' : ''}</p>
  </form></div>`;
  const f = raiz.querySelector('form'), er = f.querySelector('.error'), b = f.querySelector('button');
  f.id.focus();
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); er.textContent = ''; b.disabled = true; b.textContent = 'Entrando…';
    try { await D.entrar(f.id.value, f.clave.value); arrancar(); }
    catch (x) { er.textContent = x.message; b.disabled = false; b.textContent = 'Entrar'; }
  });
}

// ---------- inicio ----------
function vInicio() {
  const c0 = S.cat[0], sig = c0 && siguienteDe(c0);
  const cats = [...new Set(S.cat.map((c) => c.categoria))];
  raiz.innerHTML = `<div class="envoltura">
    <section class="saludo"><h1>Hola, ${esc(S.yo.nombre.split(' ')[0])}</h1><p>${sig ? 'Sigue donde quedaste o elige otra clase.' : '¡Terminaste todo! Repasa tus tarjetas para no olvidar.'}</p>
      <div class="cifras"><div class="cifra"><b>${Object.values(S.prog).filter((p) => p.completada).length}</b><span>clases<br>completadas</span></div>
        <div class="cifra"><b>${tarjetasPendientes()}</b><span>tarjetas<br>para hoy</span></div><div class="cifra"><b>${racha()}</b><span>días<br>seguidos</span></div></div></section>
    ${sig ? (() => {
      const p = S.prog[sig.id], f = p ? Math.min(1, p.segundos / sig.duracion) : 0;
      return `<a class="tarjeta seguir" href="#/clase/${sig.id}" style="text-decoration:none">
        <div class="mini contenedor">${portadaClase(sig)}<div class="play"><i>${ICO.video.replace('<svg', '<svg width="20" height="20" style="color:#fff;margin-left:3px"')}</i></div></div>
        <div><span class="eti">${p ? 'Continúa' : 'Empieza'} · ${esc(c0.titulo)}</span><h3>${esc(sig.numero)} · ${esc(sig.titulo)}</h3>
        <div class="prog"><i style="width:${f * 100}%"></i></div><small>${p ? `${fmt(p.segundos)} de ${fmt(sig.duracion)}` : `${fmt(sig.duracion)} · ${sig.tipo === 'video' ? 'video' : 'audio'}`}</small></div></a>`;
    })() : ''}
    ${cats.map((cat) => `<section class="bloque"><h2>${esc(cat)}</h2><p>${S.cat.filter((c) => c.categoria === cat).length === 1 ? '1 curso' : S.cat.filter((c) => c.categoria === cat).length + ' cursos'}</p>
      <div class="grilla">${S.cat.filter((c) => c.categoria === cat).map(tarjetaCurso).join('')}</div></section>`).join('')}
  </div>`;
}
function tarjetaCurso(c) {
  const n = hechas(c), t = c.lecciones.length;
  return `<a class="tarjeta ccurso" href="#/curso/${c.id}"><div class="img contenedor">${portadaHTML('24', 'Bill Aulet · MIT', c.titulo, 'curso')}</div>
    <div class="cuerpo"><span class="eti">${esc(c.categoria)}</span><h3>${esc(c.titulo)}</h3><span class="autor">${esc(c.autor)} · ${t} clases · ${durTxt(c.duracion)}</span>
    <div class="prog ${n === t ? 'ok' : ''}"><i style="width:${(n / t) * 100}%"></i></div><span class="pct">${n ? `${n} de ${t} completadas` : 'Sin empezar'}</span></div></a>`;
}

// ---------- curso ----------
function filaLeccion(l, actual) {
  const p = S.prog[l.id], ok = p?.completada, medio = p && !ok && p.segundos > 5;
  return `<a class="fila ${actual === l.id ? 'actual' : ''}" href="#/clase/${l.id}">
    <span class="ico ${l.tipo}">${ICO[l.tipo]}</span>
    <span class="nom">${esc(l.numero)} · ${esc(l.titulo)}<small>${l.tipo === 'video' ? 'Video' : 'Audio'}${l.tema ? ' · ' + esc(l.tema.split(' · ')[0]) : ''}</small></span>
    <span class="dur">${fmt(l.duracion)}</span><span class="marca ${ok ? 'ok' : medio ? 'medio' : ''}">${ok ? ICO.ok : ''}</span></a>`;
}
function seccionesHTML(c, actual, abrirTodas) {
  return c.secciones.map((s) => {
    const n = s.lecciones.filter((l) => S.prog[l.id]?.completada).length, dur = s.lecciones.reduce((a, l) => a + l.duracion, 0);
    const abierta = abrirTodas || s.lecciones.some((l) => l.id === actual);
    return `<div class="secc ${abierta ? 'abierta' : ''}"><button type="button" aria-expanded="${abierta}"><span class="t"><b>${esc(s.titulo)}</b><small>${esc(s.sub)} · ${n}/${s.lecciones.length} · ${durTxt(dur)}</small></span><span class="flecha">${ICO.flecha}</span></button>
      <div class="filas">${s.lecciones.map((l) => filaLeccion(l, actual)).join('')}</div></div>`;
  }).join('');
}
function activarAcordeon(el) {
  el.querySelectorAll('.secc>button').forEach((b) => b.addEventListener('click', () => { const s = b.parentElement; s.classList.toggle('abierta'); b.setAttribute('aria-expanded', s.classList.contains('abierta')); }));
}
function vCurso(id) {
  const c = curso(id); if (!c) { location.hash = '#/'; return; }
  const n = hechas(c), t = c.lecciones.length, sig = siguienteDe(c), pend = tarjetasPendientes();
  const nv = c.lecciones.filter((l) => l.tipo === 'video').length;
  raiz.innerHTML = `
  <section class="hero"><div class="envoltura">
    <div><div class="miga"><a href="#/">Mis cursos</a><span>›</span><span>${esc(c.categoria)}</span></div>
      <h1>${esc(c.titulo)}</h1><p class="bajada">${esc(c.subtitulo)}</p>
      <div class="datos"><span>Basado en el libro de <b>${esc(c.autor)}</b></span><span><b>${t}</b> clases</span><span><b>${durTxt(c.duracion)}</b></span><span><b>${nv}</b> en video · <b>${t - nv}</b> en audio</span></div>
      <div class="avance"><div class="prog ${n === t ? 'ok' : ''}"><i style="width:${(n / t) * 100}%"></i></div><small>${n} de ${t} clases completadas · ${Math.round((n / t) * 100)} %</small></div>
      <div class="acciones">${sig ? `<a class="btn pri" href="#/clase/${sig.id}">${S.prog[sig.id] ? 'Continuar' : n ? 'Seguir con' : 'Empezar'}: ${esc(sig.numero)}</a>` : '<span class="pill">Curso completado</span>'}
        ${pend ? `<a class="btn claro" href="#/repaso">Repasar ${pend} tarjeta${pend === 1 ? '' : 's'}</a>` : ''}</div></div>
    <aside class="lateral"><div class="img contenedor">${portadaHTML('24', 'Bill Aulet · MIT', c.titulo, 'curso')}</div>
      <div class="cuerpo"><h3>Este curso incluye</h3><ul>
        <li>${ICO.video}${nv} clase${nv === 1 ? '' : 's'} en video y ${t - nv} en audio</li><li>${ICO.txt}Transcripción que sigue la voz</li>
        <li>${ICO.quiz}Quiz en cada clase</li><li>${ICO.tarj}Tarjetas de repaso espaciado</li><li>${ICO.reloj}A tu ritmo, en el teléfono o el computador</li></ul></div></aside>
  </div></section>
  <div class="envoltura cuerpo-curso"><div>
    <section class="tarjeta aprender"><h2>Lo que vas a aprender</h2><ul>${c.aprender.map((a) => `<li>${esc(a)}</li>`).join('')}</ul></section>
    <section class="contenido"><h2>Contenido del curso</h2>
      <div class="resumen"><span>${c.secciones.length} secciones · ${t} clases · ${durTxt(c.duracion)}</span><button class="btn fant" id="todas">Abrir todas</button></div>
      <div id="secs">${seccionesHTML(c, sig?.id)}</div></section>
    <p class="nota" style="margin-top:22px">${esc(c.descripcion)}</p>
  </div><div><aside class="tarjeta mi-avance"><h3>Tu avance</h3>
      <div class="anillo"><svg viewBox="0 0 36 36"><circle cx="18" cy="18" r="15.5" fill="none" stroke="var(--line)" stroke-width="3.5"/><circle cx="18" cy="18" r="15.5" fill="none" stroke="var(--acento)" stroke-width="3.5" stroke-linecap="round" stroke-dasharray="${(n / t) * 97.4} 97.4" transform="rotate(-90 18 18)"/></svg>
        <div><b>${Math.round((n / t) * 100)} %</b><small>${n} de ${t} clases</small></div></div>
      <div class="dato"><span>Tarjetas para hoy</span><b>${pend}</b></div><div class="dato"><span>Días seguidos</span><b>${racha()}</b></div>
      ${sig ? `<a class="btn pri" href="#/clase/${sig.id}">${S.prog[sig.id] ? 'Continuar' : 'Ir a'} ${esc(sig.numero)}</a>` : ''}</aside></div></div>`;
  activarAcordeon(raiz);
  raiz.querySelector('#todas').addEventListener('click', (e) => {
    const abrir = e.currentTarget.textContent === 'Abrir todas';
    raiz.querySelectorAll('#secs .secc').forEach((s) => { s.classList.toggle('abierta', abrir); s.firstElementChild.setAttribute('aria-expanded', abrir); });
    e.currentTarget.textContent = abrir ? 'Cerrar todas' : 'Abrir todas';
  });
}

// ---------- clase ----------
async function vClase(id) {
  const c = cursoDe(id); if (!c) { location.hash = '#/'; return; }
  const idx = c.lecciones.findIndex((l) => l.id === id), lig = c.lecciones[idx], ant = c.lecciones[idx - 1], sig = c.lecciones[idx + 1];
  raiz.innerHTML = '<div class="cargando"><div class="giro"></div></div>';
  let L;
  try { L = await D.leccion(id); } catch (e) { raiz.innerHTML = `<div class="vacio">${esc(e.message)}</div>`; return; }
  if (location.hash !== '#/clase/' + id) return;
  const n = hechas(c), t = c.lecciones.length;
  raiz.innerHTML = `<div class="clase">
    <div class="principal">
      <div class="barra-curso"><a href="#/curso/${c.id}">‹ ${esc(c.titulo)}</a><span class="esp"></span><span>${n} de ${t}</span><div class="prog"><i style="width:${(n / t) * 100}%"></i></div></div>
      <div class="escenario" id="escenario"></div>
      <div class="info"><div class="tit"><div><div class="eti">${esc(L.numero)}${L.tema ? ' · ' + esc(L.tema) : ''}</div><h1>${esc(L.titulo)}</h1></div>
        <div class="nav-clase"><button class="completar" id="completar"></button>
          ${ant ? `<a class="btn sec" href="#/clase/${ant.id}" title="${esc(ant.numero)}">‹ Anterior</a>` : ''}${sig ? `<a class="btn pri" href="#/clase/${sig.id}" title="${esc(sig.numero)}">Siguiente ›</a>` : ''}</div></div></div>
      <div class="pestanas" role="tablist">
        <button role="tab" aria-selected="true" data-p="tr">Transcripción</button><button role="tab" aria-selected="false" data-p="co">Conceptos (${L.conceptos.length})</button>
        <button role="tab" aria-selected="false" data-p="qu">Quiz (${L.quiz.length})</button><button role="tab" aria-selected="false" data-p="ta">Tarjetas (${L.tarjetas.length})</button></div>
      <div class="panel" id="panel"></div>
    </div>
    <aside class="indice"><div class="cab-i"><b>Contenido del curso</b><span class="pill">${n}/${t}</span></div><div class="lista">${seccionesHTML(c, id)}</div></aside>
  </div>`;
  activarAcordeon(raiz.querySelector('.indice'));
  { const lista = raiz.querySelector('.indice .lista'), f = lista.querySelector('.fila.actual'); if (f && lista.scrollHeight > lista.clientHeight) lista.scrollTop = f.offsetTop - lista.clientHeight / 2; }

  // completar
  const bC = raiz.querySelector('#completar');
  const pintarC = () => { const ok = S.prog[id]?.completada; bC.className = 'completar' + (ok ? ' ok' : ''); bC.innerHTML = ok ? `${ICO.ok.replace('<svg', '<svg width="16" height="16"')} Completada` : 'Marcar como completada'; };
  pintarC();
  async function marcar(ok, seg) {
    const antes = S.prog[id]?.completada;
    try { S.prog[id] = await D.guardarProgreso(id, seg ?? (S.prog[id]?.segundos || 0), ok); } catch (e) { aviso('No se guardó tu avance: ' + e.message); return; }
    pintarC(); pintarCabecera();
    raiz.querySelectorAll('.indice .fila').forEach((a) => { const lid = a.getAttribute('href').split('/').pop(); const p = S.prog[lid]; const m = a.querySelector('.marca'); m.className = 'marca ' + (p?.completada ? 'ok' : p && p.segundos > 5 ? 'medio' : ''); m.innerHTML = p?.completada ? ICO.ok : ''; });
    if (ok && !antes) aviso(L.tarjetas.length ? `¡Clase completada! Sus ${L.tarjetas.length} tarjetas ya están en tu repaso.` : '¡Clase completada!');
  }
  bC.addEventListener('click', () => marcar(!S.prog[id]?.completada));

  // reproductor (las variables de la transcripción van antes: el reproductor pinta la frase al crearse)
  let frases = [], fAct = -1, seguir = LSg('ra_seguir', true), trCaja = null;
  let rp = null, ultimoGuardado = 0, ultimoT = S.prog[id]?.segundos || 0;
  const guardar = (g) => { ultimoT = g; ultimoGuardado = Date.now(); D.guardarProgreso(id, g, S.prog[id]?.completada).then((f) => (S.prog[id] = f)).catch(() => { }); };
  try {
    const video = L.tipo === 'video';
    const paths = video ? L.media.partes.map((p) => p.path) : [L.media.audio];
    const extra = video && L.media.poster ? [L.media.poster] : [];
    const u = await D.urls([...paths, ...extra]);
    const fuentes = video ? L.media.partes.map((p, i) => ({ u: u[i], s: p.s, d: p.d })) : [{ u: u[0], s: 0, d: L.duracion }];
    const p0 = S.prog[id], inicio = p0 && !p0.completada && p0.segundos > 5 && p0.segundos < L.duracion - 10 ? p0.segundos : 0;
    rp = crearReproductor(raiz.querySelector('#escenario'), {
      tipo: L.tipo, fuentes, duracion: L.duracion, capitulos: L.capitulos || [], poster: video ? u[paths.length] : null,
      portada: { num: numCorto(L), etq: L.numero, titulo: L.titulo }, inicio,
      alTiempo(g) {
        pintarFrase(g);
        if (rp && rp.reproduciendo() && Date.now() - ultimoGuardado > 10000 && Math.abs(g - ultimoT) > 3) guardar(g);
        if (!S.prog[id]?.completada && g >= L.duracion * 0.9 && !marcar._hecho) { marcar._hecho = true; marcar(true, g); }
      },
      alPausa: (g) => guardar(g),
      alFin: () => { if (!S.prog[id]?.completada) marcar(true, L.duracion); else guardar(L.duracion); },
    });
    if (inicio) aviso(`Sigues desde ${fmt(inicio)}.`);
  } catch (e) { raiz.querySelector('#escenario').innerHTML = `<div class="vacio" style="color:#aaa">No pude cargar el ${L.tipo}: ${esc(e.message)}</div>`; }
  S.rep_ui = () => { if (rp) { const g = rp.tiempo(); if (g > 1) D.guardarProgreso(id, g, S.prog[id]?.completada).then((f) => (S.prog[id] = f)).catch(() => { }); rp.destruir(); } };

  // pestañas
  const panel = raiz.querySelector('#panel');
  function pintarFrase(g) {
    if (!frases.length || !L.transcripcion[0] || L.transcripcion[0].s === undefined) return;
    let k = -1; for (let i = 0; i < L.transcripcion.length; i++) { if (g >= L.transcripcion[i].s - 0.05) k = i; else break; }
    if (k === fAct) return;
    frases.forEach((el, i) => { el.classList.toggle('ya', i < k); el.classList.toggle('act', i === k); });
    fAct = k;
    if (seguir && trCaja && frases[k]) { const r = frases[k].getBoundingClientRect(), q = trCaja.getBoundingClientRect(); if (r.top < q.top + 30 || r.bottom > q.bottom - 30) trCaja.scrollTop += r.top - q.top - q.height * 0.35; }
  }
  const pestanas = {
    tr() {
      const conTiempo = L.transcripcion[0] && L.transcripcion[0].s !== undefined;
      panel.innerHTML = `${conTiempo ? `<label class="seguir-voz"><input type="checkbox" ${seguir ? 'checked' : ''}> Seguir la voz · toca una frase para ir a ese momento</label>` : ''}<div class="tr"></div>`;
      trCaja = panel.querySelector('.tr'); frases = []; fAct = -1;
      const caps = L.capitulos || [];
      let par = -1, p = null, ci = -1;
      L.transcripcion.forEach((f) => {
        if (caps.length && f.s !== undefined) { let k = -1; caps.forEach((c, i) => { if (f.s >= c.t - 0.06) k = i; }); if (k !== ci && k >= 0) { ci = k; const h4 = document.createElement('h4'); h4.textContent = caps[k].n; h4.addEventListener('click', () => rp && rp.ir(caps[k].t + 0.02, true)); trCaja.appendChild(h4); p = null; } }
        if (!p || f.p !== par) { p = document.createElement('p'); trCaja.appendChild(p); par = f.p; }
        const sp = document.createElement('span'); sp.textContent = f.t;
        if (conTiempo) { sp.tabIndex = 0; sp.addEventListener('click', () => rp && rp.ir(f.s + 0.01, true)); sp.addEventListener('keydown', (e) => { if (e.key === 'Enter') rp && rp.ir(f.s + 0.01, true); }); }
        p.append(sp, document.createTextNode(' ')); frases.push(sp);
      });
      panel.querySelector('.seguir-voz input')?.addEventListener('change', (e) => { seguir = e.target.checked; LSs('ra_seguir', seguir); });
      if (rp) pintarFrase(rp.tiempo());
    },
    co() { frases = []; panel.innerHTML = `<div class="conceptos">${L.conceptos.map((k) => `<div class="tarjeta concepto"><b>${esc(k.nombre)}</b><p>${esc(k.definicion)}</p></div>`).join('')}</div>`; },
    qu() {
      frases = [];
      panel.innerHTML = `<div class="quiz"><p class="nota">Responde y luego comprueba. Puedes intentarlo las veces que quieras.</p>
        ${L.quiz.map((q, i) => `<div class="tarjeta preg" data-i="${i}"><h3>${i + 1}. ${esc(q.pregunta)}</h3><div class="ops">${q.opciones.map((o, j) => `<label><input type="radio" name="q${i}" value="${j}"> <span>${esc(o)}</span></label>`).join('')}</div><div class="exp oculto">${esc(q.explicacion)}</div></div>`).join('')}
        <div class="res"><button class="btn pri" id="comprobar">Comprobar respuestas</button><span id="puntaje"></span></div></div>`;
      const bq = panel.querySelector('#comprobar');
      bq.addEventListener('click', async () => {
        if (bq.dataset.listo) { pestanas.qu(); return; }
        let bien = 0, resp = 0;
        L.quiz.forEach((q, i) => {
          const caja = panel.querySelector(`.preg[data-i="${i}"]`), sel = caja.querySelector('input:checked');
          if (sel) resp++;
          caja.querySelectorAll('label').forEach((lb, j) => { lb.classList.toggle('bien', j === q.correcta); lb.classList.toggle('malo', sel && +sel.value === j && j !== q.correcta); lb.querySelector('input').disabled = true; });
          if (sel && +sel.value === q.correcta) bien++;
          caja.querySelector('.exp').classList.remove('oculto');
        });
        panel.querySelector('#puntaje').innerHTML = `<b>${bien} de ${L.quiz.length}</b> ${bien === L.quiz.length ? '· ¡perfecto!' : resp < L.quiz.length ? '· te faltaron algunas' : ''}`;
        bq.textContent = 'Intentar de nuevo'; bq.dataset.listo = '1';
        D.guardarQuiz(id, bien, L.quiz.length).catch(() => { });
      });
    },
    ta() {
      frases = [];
      panel.innerHTML = `<p class="nota">Toca una tarjeta para darla vuelta. ${S.prog[id]?.completada ? 'Ya están en tu repaso.' : 'Entran a tu repaso cuando completes la clase.'}</p>
        <div class="mazo">${L.tarjetas.map((k, i) => `<button class="voltear" type="button" aria-label="Tarjeta ${i + 1}"><div class="in"><div class="cara"><small>Pregunta</small>${esc(k.frente)}</div><div class="cara atras"><small>Respuesta</small>${esc(k.reverso)}</div></div></button>`).join('')}</div>`;
      panel.querySelectorAll('.voltear').forEach((b) => b.addEventListener('click', () => b.classList.toggle('vuelta')));
    },
  };
  const tabs = raiz.querySelectorAll('.pestanas button');
  tabs.forEach((b) => b.addEventListener('click', () => { tabs.forEach((x) => x.setAttribute('aria-selected', x === b)); pestanas[b.dataset.p](); }));
  pestanas.tr();
}

// ---------- repaso ----------
const CAJAS = [0, 1, 3, 7, 14, 30, 60, 120];
const cajaNueva = (c0, n) => Math.min(CAJAS.length - 1, n === 1 ? Math.max(1, c0 - 1) : n === 2 ? (c0 ? c0 + 1 : 2) : (c0 ? c0 + 2 : 3));
async function vRepaso() {
  raiz.innerHTML = '<div class="cargando"><div class="giro"></div></div>';
  const completas = S.cat.flatMap((c) => c.lecciones).filter((l) => S.prog[l.id]?.completada);
  let lecs;
  try { lecs = await Promise.all(completas.map((l) => D.leccion(l.id))); } catch (e) { raiz.innerHTML = `<div class="vacio">${esc(e.message)}</div>`; return; }
  if (location.hash !== '#/repaso') return;
  const h = hoy(), cola = [];
  lecs.forEach((L) => L.tarjetas.forEach((k, i) => { const tid = `${L.id}#${i}`, r = S.rep[tid]; if (!r || r.vence <= h) cola.push({ tid, L, k, r, nueva: !r }); }));
  const sesion = cola.slice(0, 30); let hechasS = 0, pos = 0;
  if (!completas.length) {
    raiz.innerHTML = `<div class="repaso"><h1>Repaso</h1><p class="sub">Aquí aparecen las tarjetas de las clases que completas, justo cuando conviene repasarlas.</p><div class="tarjeta vacio">Todavía no completas ninguna clase. <br><br><a class="btn pri" href="#/">Ir a mis cursos</a></div></div>`;
    return;
  }
  const pintar = () => {
    if (pos >= sesion.length) {
      raiz.innerHTML = `<div class="repaso"><h1>Repaso</h1><p class="sub">${hechasS ? `¡Listo! Repasaste ${hechasS} tarjeta${hechasS === 1 ? '' : 's'}.` : 'No tienes tarjetas pendientes hoy.'}</p>
        <div class="tarjeta vacio">Vuelve mañana: cada tarjeta reaparece cuando estás a punto de olvidarla.<br><br><a class="btn pri" href="#/">Seguir con el curso</a></div></div>`;
      pintarCabecera(); return;
    }
    const it = sesion[pos];
    raiz.innerHTML = `<div class="repaso"><h1>Repaso</h1><p class="sub">Responde en tu cabeza, da vuelta la tarjeta y di qué tan bien la sabías.</p>
      <div class="estado"><span class="pill">${pos + 1} de ${sesion.length}</span><span class="pill">${it.nueva ? 'Nueva' : 'Para repasar'}</span><span class="pill">${Object.keys(S.rep).length} en tu mazo</span></div>
      <div class="tarjeta ficha"><span class="de">${esc(it.L.numero)} · ${esc(it.L.titulo)}</span><div class="frente">${esc(it.k.frente)}</div>
        <div class="reverso oculto">${esc(it.k.reverso)}</div><button class="btn pri" id="ver">Mostrar respuesta</button>
        <div class="notas oculto"><button class="n0" data-n="0">Otra vez<small>en un rato</small></button><button data-n="1">Difícil<small>${dias(it, 1)}</small></button><button data-n="2">Bien<small>${dias(it, 2)}</small></button><button class="n3" data-n="3">Fácil<small>${dias(it, 3)}</small></button></div></div></div>`;
    raiz.querySelector('#ver').addEventListener('click', (e) => { e.currentTarget.remove(); raiz.querySelector('.reverso').classList.remove('oculto'); raiz.querySelector('.notas').classList.remove('oculto'); });
    raiz.querySelectorAll('.notas button').forEach((b) => b.addEventListener('click', async () => {
      const n = +b.dataset.n, caja0 = it.r?.caja || 0;
      if (n === 0) { sesion.push({ ...it }); const f = { tarjeta_id: it.tid, leccion_id: it.L.id, caja: 0, vence: h, veces: (it.r?.veces || 0) + 1, actualizado: new Date().toISOString() }; S.rep[it.tid] = f; D.guardarRepaso(f).catch(() => { }); pos++; pintar(); return; }
      const caja = cajaNueva(caja0, n);
      const f = { tarjeta_id: it.tid, leccion_id: it.L.id, caja, vence: masDias(CAJAS[caja]), veces: (it.r?.veces || 0) + 1, actualizado: new Date().toISOString() };
      S.rep[it.tid] = f; hechasS++; pos++;
      D.guardarRepaso(f).catch((e) => aviso('No se guardó: ' + e.message));
      pintar();
    }));
  };
  const dias = (it, n) => { const d = CAJAS[cajaNueva(it.r?.caja || 0, n)]; return d === 1 ? 'mañana' : `en ${d} días`; };
  pintar();
}

// ---------- equipo (administración) ----------
async function vEquipo() {
  raiz.innerHTML = '<div class="cargando"><div class="giro"></div></div>';
  let gente;
  try { gente = await D.equipo(); } catch (e) { raiz.innerHTML = `<div class="vacio">${esc(e.message)}</div>`; return; }
  if (location.hash !== '#/equipo') return;
  const t = S.cat[0]?.lecciones.length || 1;
  const claveAzar = () => { const a = 'abcdefghjkmnpqrstuvwxyz23456789'; let s = ''; const r = crypto.getRandomValues(new Uint8Array(10)); r.forEach((x) => (s += a[x % a.length])); return s; };
  raiz.innerHTML = `<div class="pagina"><h1>Equipo</h1><p class="sub">Ves el avance de cada integrante, no sus respuestas.</p>
    <div class="tarjeta uso" id="uso"><span>Espacio de videos y audios</span><small>calculando…</small></div>
    <div class="tarjeta envtabla"><table class="tabla"><thead><tr><th>Integrante</th><th>Rol</th><th>Avance</th><th>Última actividad</th><th></th></tr></thead><tbody>
    ${gente.map((u) => `<tr data-id="${esc(u.id)}"><td><b>${esc(u.nombre)}</b><br><small style="color:var(--ink3)">@${esc(u.usuario)}</small></td><td>${u.rol === 'admin' ? 'Administrador' : 'Integrante'}</td>
      <td><span class="prog"><i style="width:${(u.completadas / t) * 100}%"></i></span>${u.completadas}/${t}</td><td>${u.ultimo ? new Date(u.ultimo).toLocaleDateString('es-CL', { day: 'numeric', month: 'short' }) : '—'}</td>
      <td style="white-space:nowrap">${u.id === S.yo.id ? '<small style="color:var(--ink3)">Tú</small>' : `<button class="btn fant" data-a="clave">Nueva contraseña</button><button class="btn fant" data-a="rol">${u.rol === 'admin' ? 'Quitar admin' : 'Hacer admin'}</button>`}</td></tr>`).join('')}
    </tbody></table></div>
    <form class="tarjeta formu" novalidate><h2>Agregar integrante</h2>
      <label class="campo"><span>Usuario</span><input name="usuario" placeholder="ej: camila" autocapitalize="none" spellcheck="false" required></label>
      <label class="campo"><span>Nombre</span><input name="nombre" placeholder="Camila Rojas"></label>
      <label class="campo"><span>Correo (opcional)</span><input name="correo" type="email" placeholder="para entrar también con correo"></label>
      <label class="campo"><span>Contraseña temporal</span><input name="clave" value="${claveAzar()}"></label>
      <label class="campo"><span>Rol</span><select name="rol"><option value="integrante">Integrante</option><option value="admin">Administrador</option></select></label>
      <div class="acc"><button class="btn pri" type="submit">Crear cuenta</button><span class="error" id="errF"></span></div></form></div>`;
  D.usoArchivos().then((u) => {
    const gb = (x) => (x / 1024 ** 3).toLocaleString('es-CL', { maximumFractionDigits: 2 }), f = Math.min(1, u.bytes / u.tope);
    raiz.querySelector('#uso').innerHTML = `<span>Espacio de videos y audios</span><b>${gb(u.bytes)} GB de ${gb(u.tope)} GB</b><div class="prog ${f > 0.85 ? '' : 'ok'}"><i style="width:${f * 100}%"></i></div><small>${u.archivos} archivos · la web no deja subir más allá del tope, así que nunca se cobra</small>`;
  }).catch((e) => { const el = raiz.querySelector('#uso small'); if (el) el.textContent = e.message; });
  const f = raiz.querySelector('form');
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); const er = raiz.querySelector('#errF'); er.textContent = '';
    const datos = Object.fromEntries(new FormData(f));
    try { await D.crearIntegrante(datos); aviso(`Cuenta creada. Envíale a ${datos.nombre || datos.usuario}: usuario ${datos.usuario} · contraseña ${datos.clave}`); vEquipo(); }
    catch (x) { er.textContent = x.message; }
  });
  raiz.querySelectorAll('tr[data-id] button').forEach((b) => b.addEventListener('click', async () => {
    const id = b.closest('tr').dataset.id, u = gente.find((x) => x.id === id);
    try {
      if (b.dataset.a === 'clave') { const c = claveAzar(); await D.nuevaClave(id, c); b.closest('td').innerHTML = `Nueva: <span class="clave-nueva">${esc(c)}</span>`; }
      else { await D.cambiarRol(id, u.rol === 'admin' ? 'integrante' : 'admin'); vEquipo(); }
    } catch (x) { aviso(x.message); }
  }));
}

// ---------- cuenta ----------
function vCuenta() {
  const tema = LSg('ra_tema', 'sistema');
  raiz.innerHTML = `<div class="pagina" style="max-width:640px"><h1>Mi cuenta</h1><p class="sub">@${esc(S.yo.usuario)} · ${S.yo.rol === 'admin' ? 'administrador' : 'integrante'}</p>
    <form class="tarjeta formu" id="fN" novalidate><h2>Tu nombre</h2><label class="campo"><span>Nombre</span><input name="nombre" value="${esc(S.yo.nombre)}"></label><div class="acc"><button class="btn pri">Guardar</button></div></form>
    <form class="tarjeta formu" id="fC" novalidate><h2>Cambiar contraseña</h2><label class="campo"><span>Nueva contraseña</span><input name="a" type="password" autocomplete="new-password"></label>
      <label class="campo"><span>Repítela</span><input name="b" type="password" autocomplete="new-password"></label><div class="acc"><button class="btn pri">Cambiar</button><span class="error"></span></div></form>
    <div class="tarjeta formu"><h2>Apariencia</h2><label class="campo"><span>Tema</span><select id="tema"><option value="sistema">Como el sistema</option><option value="light">Claro</option><option value="dark">Oscuro</option></select></label></div></div>`;
  raiz.querySelector('#tema').value = tema;
  raiz.querySelector('#tema').addEventListener('change', (e) => { const v = e.target.value; LSs('ra_tema', v); if (v === 'sistema') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = v; });
  raiz.querySelector('#fN').addEventListener('submit', async (e) => { e.preventDefault(); try { await D.cambiarNombre(e.target.nombre.value); pintarCabecera(); aviso('Nombre guardado.'); } catch (x) { aviso(x.message); } });
  raiz.querySelector('#fC').addEventListener('submit', async (e) => {
    e.preventDefault(); const er = e.target.querySelector('.error'); er.textContent = '';
    if (e.target.a.value !== e.target.b.value) { er.textContent = 'Las contraseñas no coinciden.'; return; }
    try { await D.cambiarClave(e.target.a.value); e.target.reset(); aviso('Contraseña cambiada.'); } catch (x) { er.textContent = x.message; }
  });
}

arrancar();
