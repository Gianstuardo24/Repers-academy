// Capa de datos de Repers.academy: Supabase en producción, o modo de prueba local si no hay configuración.
import { CONFIG } from './config.js';
import * as C from './cifrado.js';

const PRUEBA = !CONFIG.url || new URLSearchParams(location.search).has('prueba');
const T = (n) => 'academia_' + n;
let sb = null, yo = null, cacheCatalogo = null, nombres = null;
const cacheLeccion = new Map();
// llave de las respuestas de la actividad en esta sesión (ver cifrado.js)
let llave = null;          // abierta y no extraíble
let claveSesion = null;    // solo si la llave quedó sellada con otra contraseña: para volver a sellarla al recuperarla
let llaveRevisada = false; // la llave guardada en el navegador ya se comparó con la de la base

// ---------- utilidades del modo de prueba ----------
const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { } },
  del(k) { try { localStorage.removeItem(k); } catch { } },
};
const PRUEBA_USUARIOS = [
  { id: 'u-tao', usuario: 'tao', correo: 'tao@repers.academy', clave: 'repers', nombre: 'Tao', rol: 'admin' },
  { id: 'u-ana', usuario: 'ana', correo: 'ana@repers.academy', clave: 'repers', nombre: 'Ana', rol: 'integrante' },
];
let contenidoPrueba = null;
async function contenido() {
  if (!contenidoPrueba) contenidoPrueba = await (await fetch('dev/curso.json')).json();
  return contenidoPrueba;
}
const usuariosPrueba = () => LS.get('ra_usuarios', PRUEBA_USUARIOS);

// ---------- Supabase ----------
async function cliente() {
  if (sb) return sb;
  const { createClient } = window.supabase;   // librería incluida en js/vendor (supabase-js 2.45.4, licencia MIT)
  sb = createClient(CONFIG.url, CONFIG.clave, { auth: { persistSession: true, autoRefreshToken: true } });
  return sb;
}
async function funcion(nombre, cuerpo, conSesion) {
  const s = await cliente();
  let token = CONFIG.clave;
  if (conSesion) { const { data } = await s.auth.getSession(); token = data.session?.access_token || token; }
  const r = await fetch(`${CONFIG.url}/functions/v1/${nombre}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', apikey: CONFIG.clave, Authorization: `Bearer ${token}` },
    body: JSON.stringify(cuerpo),
  });
  let j = {};
  try { j = await r.json(); } catch { }
  if (!r.ok || j.error) throw new Error(j.error || 'No se pudo completar la acción');
  return j;
}
const err = (e, msg) => { if (e) { console.error(e); throw new Error(msg || e.message || 'Error de conexión'); } };

// ---------- sesión ----------
export const modoPrueba = PRUEBA;

export async function sesionActual() {
  if (PRUEBA) {
    const id = LS.get('ra_sesion', null);
    const u = usuariosPrueba().find((x) => x.id === id);
    yo = u ? { id: u.id, usuario: u.usuario, nombre: u.nombre, rol: u.rol, clave_temporal: !!u.clave_temporal } : null;
    return yo;
  }
  const s = await cliente();
  const { data } = await s.auth.getSession();
  if (!data.session) { yo = null; return null; }
  const { data: p, error } = await s.from(T('perfiles')).select('id,usuario,nombre,rol,clave_temporal').eq('id', data.session.user.id).maybeSingle();
  if (error || !p) { yo = null; return null; }
  yo = p;
  return yo;
}

export async function entrar(id, clave) {
  id = (id || '').trim().toLowerCase();
  if (!id || !clave) throw new Error('Escribe tu usuario o correo y tu contraseña.');
  if (PRUEBA) {
    const u = usuariosPrueba().find((x) => (x.usuario === id || x.correo === id) && x.clave === clave);
    if (!u) throw new Error('Usuario o contraseña incorrectos.');
    LS.set('ra_sesion', u.id);
  } else {
    const s = await cliente();
    if (id.includes('@')) {
      const { error } = await s.auth.signInWithPassword({ email: id, password: clave });
      if (error) throw new Error('Usuario o contraseña incorrectos.');
    } else {
      const j = await funcion('academia-entrar', { usuario: id, clave }, false).catch(() => { throw new Error('Usuario o contraseña incorrectos.'); });
      const { error } = await s.auth.setSession({ access_token: j.access_token, refresh_token: j.refresh_token });
      err(error, 'No se pudo abrir la sesión.');
    }
  }
  const p = await sesionActual();
  if (!p) throw new Error('Tu cuenta todavía no tiene perfil en la academia. Pídeselo al administrador.');
  await prepararLlave(clave);
  return p;
}

export async function salir() {
  cacheCatalogo = null; cacheLeccion.clear(); nombres = null;
  if (yo) await C.borrarLocal(yo.id);
  llave = null; claveSesion = null; llaveRevisada = false;
  if (PRUEBA) { LS.del('ra_sesion'); yo = null; return; }
  const s = await cliente();
  await s.auth.signOut();
  yo = null;
}

// Comprueba que la contraseña sea la de tu cuenta (sin cerrar tu sesión).
async function verificarClave(clave) {
  if (PRUEBA) { const u = usuariosPrueba().find((x) => x.id === yo.id); if (!u || u.clave !== clave) throw new Error('Esa no es tu contraseña.'); return; }
  const s = await cliente();
  const { data } = await s.auth.getUser();
  const correo = data?.user?.email;
  if (!correo) throw new Error('No pude comprobar tu contraseña. Sal y vuelve a entrar.');
  const { error } = await s.auth.signInWithPassword({ email: correo, password: clave });
  if (error) throw new Error('Esa no es tu contraseña.');
}

async function ponerClave(nueva) {
  if (PRUEBA) { const us = usuariosPrueba(); us.find((u) => u.id === yo.id).clave = nueva; LS.set('ra_usuarios', us); return; }
  const s = await cliente();
  const { error } = await s.auth.updateUser({ password: nueva });
  if (error) {
    console.error(error);
    throw new Error(/same|different/i.test(error.message) ? 'La contraseña nueva tiene que ser distinta de la anterior.'
      : /weak|short|least|characters/i.test(error.message) ? 'Esa contraseña es muy débil: usa al menos 8 caracteres.' : 'No se pudo cambiar la contraseña.');
  }
}

// Mi cuenta: pide la contraseña actual para volver a sellar la llave de tus respuestas con la nueva.
export async function cambiarClave(actual, nueva) {
  if (!actual) throw new Error('Escribe tu contraseña actual.');
  if (!nueva || nueva.length < 8) throw new Error('La contraseña nueva debe tener al menos 8 caracteres.');
  if (actual === nueva) throw new Error('La contraseña nueva tiene que ser distinta de la actual.');
  await verificarClave(actual);
  await ponerClave(nueva);
  await despuesDeCambiarClave(actual, nueva);
}

// Primer ingreso con la contraseña temporal que dio el administrador: la persona elige la suya.
export async function elegirClave(nueva) {
  if (!nueva || nueva.length < 8) throw new Error('La contraseña debe tener al menos 8 caracteres.');
  await ponerClave(nueva);
  await despuesDeCambiarClave(null, nueva);
}

async function despuesDeCambiarClave(anterior, nueva) {
  try {
    if (C.disponible()) {
      const f = await filaLlave();
      if (!f) await crearLlaveCon(nueva);
      else {
        let nf = null;
        if (anterior) { try { nf = await C.resellar(f, anterior, nueva); } catch { } }
        if (nf) { await guardarFilaLlave(nf); if (!llave) await usarLlave(await C.abrirLlave(nf, nueva)); }
        else claveSesion = nueva;   // sellada con otra contraseña: la pestaña Actividad ofrece recuperarla
      }
    }
  } catch (e) { console.error(e); }
  if (!yo.clave_temporal) return;
  if (PRUEBA) { const us = usuariosPrueba(); us.find((u) => u.id === yo.id).clave_temporal = false; LS.set('ra_usuarios', us); }
  else { const s = await cliente(); const { error } = await s.from(T('perfiles')).update({ clave_temporal: false }).eq('id', yo.id); err(error, 'Tu contraseña cambió, pero no pude guardarlo en tu perfil.'); }
  yo.clave_temporal = false;
}

export async function cambiarNombre(nombre) {
  nombre = (nombre || '').trim().slice(0, 60);
  if (!nombre) throw new Error('Escribe tu nombre.');
  if (PRUEBA) { const us = usuariosPrueba(); us.find((u) => u.id === yo.id).nombre = nombre; LS.set('ra_usuarios', us); yo.nombre = nombre; return; }
  const s = await cliente();
  const { error } = await s.from(T('perfiles')).update({ nombre }).eq('id', yo.id);
  err(error, 'No se pudo guardar el nombre.');
  yo.nombre = nombre;
}

// ---------- contenido ----------
export async function catalogo() {
  if (cacheCatalogo) return cacheCatalogo;
  let cursos, lecciones;
  if (PRUEBA) {
    const c = await contenido();
    cursos = c.cursos;
    lecciones = Object.values(c.lecciones).map(({ id, curso_id, seccion_id, orden, numero, titulo, tema, tipo, duracion, tarjetas, actividad }) => ({ id, curso_id, seccion_id, orden, numero, titulo, tema, tipo, duracion, ntarjetas: (tarjetas || []).length, nactividad: (actividad || []).length }));
  } else {
    const s = await cliente();
    const [a, b] = await Promise.all([s.from(T('cursos')).select('*').eq('publicado', true).order('orden'), s.from(T('lecciones_lista')).select('*').order('orden')]);
    err(a.error); err(b.error);
    cursos = a.data; lecciones = b.data;
  }
  const porId = Object.fromEntries(lecciones.map((l) => [l.id, l]));
  cacheCatalogo = cursos.map((c) => {
    const secciones = c.secciones.map((sec) => ({ ...sec, lecciones: sec.lecciones.map((id) => porId[id]).filter(Boolean) }));
    const todas = secciones.flatMap((sec) => sec.lecciones);
    return { ...c, secciones, lecciones: todas, duracion: todas.reduce((a, l) => a + (+l.duracion || 0), 0) };
  });
  return cacheCatalogo;
}

export async function leccion(id) {
  if (cacheLeccion.has(id)) return cacheLeccion.get(id);
  let l;
  if (PRUEBA) l = (await contenido()).lecciones[id];
  else {
    const s = await cliente();
    const { data, error } = await s.from(T('lecciones')).select('*').eq('id', id).maybeSingle();
    err(error); l = data;
  }
  if (!l) throw new Error('No encontré esa clase.');
  cacheLeccion.set(id, l);
  return l;
}

export async function urls(paths) {
  if (!paths.length) return [];
  if (PRUEBA) return paths.map((p) => 'dev/media/' + p);
  // videos y audios en Cloudflare R2: la función del servidor revisa que seas integrante y entrega enlaces temporales
  const j = await funcion('academia-media', { accion: 'ver', rutas: paths }, true);
  return j.urls;
}

// ---------- progreso ----------
export async function progreso() {
  if (PRUEBA) return LS.get('ra_prog_' + yo.id, {});
  const s = await cliente();
  const { data, error } = await s.from(T('progreso')).select('leccion_id,segundos,completada,actualizado').eq('usuario', yo.id);
  err(error);
  return Object.fromEntries(data.map((r) => [r.leccion_id, r]));
}

export async function guardarProgreso(leccion_id, segundos, completada) {
  const fila = { leccion_id, segundos: Math.round(segundos * 10) / 10, completada: !!completada, actualizado: new Date().toISOString() };
  if (PRUEBA) { const p = LS.get('ra_prog_' + yo.id, {}); p[leccion_id] = fila; LS.set('ra_prog_' + yo.id, p); return fila; }
  const s = await cliente();
  const { error } = await s.from(T('progreso')).upsert({ usuario: yo.id, ...fila }, { onConflict: 'usuario,leccion_id' });
  err(error);
  return fila;
}

// ---------- repaso (tarjetas) ----------
export async function repaso() {
  if (PRUEBA) return LS.get('ra_rep_' + yo.id, {});
  const s = await cliente();
  const { data, error } = await s.from(T('repaso')).select('tarjeta_id,leccion_id,caja,vence,veces,actualizado').eq('usuario', yo.id);
  err(error);
  return Object.fromEntries(data.map((r) => [r.tarjeta_id, r]));
}

export async function guardarRepaso(fila) {
  if (PRUEBA) { const r = LS.get('ra_rep_' + yo.id, {}); r[fila.tarjeta_id] = fila; LS.set('ra_rep_' + yo.id, r); return; }
  const s = await cliente();
  const { error } = await s.from(T('repaso')).upsert({ usuario: yo.id, ...fila }, { onConflict: 'usuario,tarjeta_id' });
  err(error);
}

export async function guardarQuiz(leccion_id, puntaje, total) {
  if (PRUEBA) { const q = LS.get('ra_quiz_' + yo.id, []); q.push({ leccion_id, puntaje, total, creado: new Date().toISOString() }); LS.set('ra_quiz_' + yo.id, q); return; }
  const s = await cliente();
  const { error } = await s.from(T('quiz')).insert({ usuario: yo.id, leccion_id, puntaje, total });
  err(error);
}

// ---------- actividad: llave de cada persona ----------
const ctxRespuesta = (leccion_id, pregunta) => `${yo.id}|${leccion_id}|${pregunta}`;

async function filaLlave() {
  if (PRUEBA) return LS.get('ra_llave_' + yo.id, null);
  const s = await cliente();
  const { data, error } = await s.from(T('llaves')).select('sal,iv,sellada,iteraciones,prueba').eq('usuario', yo.id).maybeSingle();
  err(error);
  return data;
}
async function guardarFilaLlave(f) {
  if (PRUEBA) { LS.set('ra_llave_' + yo.id, f); return; }
  const s = await cliente();
  const { error } = await s.from(T('llaves')).upsert({ usuario: yo.id, ...f, actualizado: new Date().toISOString() }, { onConflict: 'usuario' });
  err(error, 'No se pudo guardar la llave de tus respuestas.');
}
async function usarLlave(k) { llave = k; llaveRevisada = true; claveSesion = null; await C.guardarLocal(yo.id, k); }
async function crearLlaveCon(clave) { const n = await C.crearLlave(clave, yo.id); await guardarFilaLlave(n.fila); await usarLlave(n.llave); }

// Al entrar con contraseña: abre tu llave o, si aún no tienes, la crea. Nunca impide entrar.
async function prepararLlave(clave) {
  llave = null; claveSesion = null; llaveRevisada = false;
  if (!C.disponible() || yo.clave_temporal) return;
  try {
    const f = await filaLlave();
    if (!f) { await crearLlaveCon(clave); return; }
    try { await usarLlave(await C.abrirLlave(f, clave)); } catch { claveSesion = clave; }
  } catch (e) { console.error(e); }
}

// Para la pestaña Actividad: 'lista' | 'pedir' (falta tu contraseña) | 'otra' (sellada con una contraseña anterior) | 'sin-cifrado'
export async function estadoLlave() {
  if (!C.disponible()) return 'sin-cifrado';
  if (llave && llaveRevisada) return 'lista';
  const f = await filaLlave();
  const local = llave || await C.leerLocal(yo.id);
  if (local && f && await C.esLaLlave(local, f, yo.id)) { llave = local; llaveRevisada = true; return 'lista'; }
  if (local) { llave = null; await C.borrarLocal(yo.id); }
  return f && claveSesion ? 'otra' : 'pedir';
}

// Abre tus respuestas en este navegador con tu contraseña (o crea tu llave si aún no tienes).
export async function desbloquear(clave) {
  if (!clave) throw new Error('Escribe tu contraseña.');
  const f = await filaLlave();
  if (f) { try { await usarLlave(await C.abrirLlave(f, clave)); return 'lista'; } catch { } }
  await verificarClave(clave);
  if (!f) { await crearLlaveCon(clave); return 'lista'; }
  claveSesion = clave;
  return 'otra';
}

// La llave quedó sellada con una contraseña anterior: se abre con esa y se vuelve a sellar con la actual.
export async function recuperarLlave(anterior) {
  if (!claveSesion) throw new Error('Vuelve a escribir tu contraseña actual.');
  if (!anterior) throw new Error('Escribe tu contraseña anterior.');
  const f = await filaLlave();
  let nf;
  try { nf = await C.resellar(f, anterior, claveSesion); } catch { throw new Error('Esa contraseña tampoco abre tus respuestas.'); }
  const actual = claveSesion;
  await guardarFilaLlave(nf);
  await usarLlave(await C.abrirLlave(nf, actual));
}

// Empezar de nuevo con una llave nueva: las respuestas compartidas se conservan; las privadas anteriores se borran.
export async function empezarDeNuevo() {
  if (!claveSesion) throw new Error('Vuelve a escribir tu contraseña actual.');
  const filas = await filasPropias();
  await crearLlaveCon(claveSesion);
  for (const r of filas) {
    if (r.compartida && r.texto) await escribirRespuesta(r.leccion_id, r.pregunta, { cifrada: await C.cifrar(llave, r.texto, ctxRespuesta(r.leccion_id, r.pregunta)), compartida: true, texto: r.texto });
    else await borrarRespuesta(r.leccion_id, r.pregunta);
  }
}

// ---------- actividad: respuestas ----------
async function filasPropias(leccion_id) {
  if (PRUEBA) return LS.get('ra_resp', []).filter((r) => r.usuario === yo.id && (!leccion_id || r.leccion_id === leccion_id));
  const s = await cliente();
  let q = s.from(T('respuestas')).select('leccion_id,pregunta,cifrada,compartida,texto,actualizado').eq('usuario', yo.id);
  if (leccion_id) q = q.eq('leccion_id', leccion_id);
  const { data, error } = await q;
  err(error);
  return data;
}
async function escribirRespuesta(leccion_id, pregunta, campos) {
  const fila = { usuario: yo.id, leccion_id, pregunta, ...campos, actualizado: new Date().toISOString() };
  if (PRUEBA) {
    const t = LS.get('ra_resp', []).filter((r) => !(r.usuario === yo.id && r.leccion_id === leccion_id && r.pregunta === pregunta));
    t.push(fila); LS.set('ra_resp', t); return fila;
  }
  const s = await cliente();
  const { error } = await s.from(T('respuestas')).upsert(fila, { onConflict: 'usuario,leccion_id,pregunta' });
  err(error, 'No se pudo guardar tu respuesta.');
  return fila;
}
async function borrarRespuesta(leccion_id, pregunta) {
  if (PRUEBA) { LS.set('ra_resp', LS.get('ra_resp', []).filter((r) => !(r.usuario === yo.id && r.leccion_id === leccion_id && r.pregunta === pregunta))); return; }
  const s = await cliente();
  const { error } = await s.from(T('respuestas')).delete().eq('usuario', yo.id).eq('leccion_id', leccion_id).eq('pregunta', pregunta);
  err(error, 'No se pudo borrar tu respuesta.');
}

// Tus respuestas (de una clase o de todas), descifradas aquí. Si una no se puede abrir, llega con ilegible: true.
export async function misRespuestas(leccion_id) {
  if (!llave) throw new Error('Tus respuestas están cerradas: ábrelas con tu contraseña.');
  const filas = await filasPropias(leccion_id);
  return Promise.all(filas.map(async ({ cifrada, ...r }) => {
    try { return { ...r, texto: await C.descifrar(llave, cifrada, ctxRespuesta(r.leccion_id, r.pregunta)) }; }
    catch { return { ...r, texto: r.texto || '', ilegible: !r.texto }; }
  }));
}

// Guarda una respuesta: siempre cifrada; si la compartes, también abierta para el equipo. Vacía = se borra.
export async function guardarRespuesta(leccion_id, pregunta, texto, compartida) {
  if (!llave) throw new Error('Tus respuestas están cerradas: ábrelas con tu contraseña.');
  texto = String(texto || '').slice(0, 6000);
  if (!texto.trim()) { await borrarRespuesta(leccion_id, pregunta); return null; }
  const cifrada = await C.cifrar(llave, texto, ctxRespuesta(leccion_id, pregunta));
  return escribirRespuesta(leccion_id, pregunta, { cifrada, compartida: !!compartida, texto: compartida ? texto : null });
}

// Cuántas preguntas respondiste en cada clase (sin abrir nada).
export async function resumenActividades() {
  let filas;
  if (PRUEBA) filas = LS.get('ra_resp', []).filter((r) => r.usuario === yo.id);
  else {
    const s = await cliente();
    const { data, error } = await s.from(T('respuestas')).select('leccion_id,pregunta').eq('usuario', yo.id);
    err(error); filas = data;
  }
  const out = {};
  filas.forEach((r) => (out[r.leccion_id] = (out[r.leccion_id] || 0) + 1));
  return out;
}

async function nombresEquipo() {
  if (nombres) return nombres;
  if (PRUEBA) nombres = Object.fromEntries(usuariosPrueba().map((u) => [u.id, u.nombre || u.usuario]));
  else {
    const s = await cliente();
    const { data, error } = await s.from(T('perfiles')).select('id,nombre,usuario');
    err(error);
    nombres = Object.fromEntries(data.map((u) => [u.id, u.nombre || u.usuario]));
  }
  return nombres;
}

// Lo que el resto del equipo compartió en una clase.
export async function muro(leccion_id) {
  let filas;
  if (PRUEBA) filas = LS.get('ra_resp', []).filter((r) => r.leccion_id === leccion_id && r.compartida && r.usuario !== yo.id);
  else {
    const s = await cliente();
    const { data, error } = await s.from(T('respuestas')).select('usuario,pregunta,texto,actualizado')
      .eq('leccion_id', leccion_id).eq('compartida', true).neq('usuario', yo.id).order('actualizado', { ascending: false });
    err(error); filas = data;
  }
  const n = await nombresEquipo();
  return filas.map((r) => ({ usuario: r.usuario, nombre: n[r.usuario] || 'Alguien del equipo', pregunta: r.pregunta, texto: r.texto, actualizado: r.actualizado }));
}

// ---------- equipo (solo administración) ----------
export async function equipo() {
  if (PRUEBA) {
    return usuariosPrueba().map((u) => {
      const p = LS.get('ra_prog_' + u.id, {});
      const filas = Object.values(p);
      return { id: u.id, usuario: u.usuario, nombre: u.nombre, rol: u.rol, completadas: filas.filter((f) => f.completada).length,
        ultimo: filas.map((f) => f.actualizado).sort().pop() || null };
    });
  }
  const s = await cliente();
  const [a, b] = await Promise.all([s.from(T('perfiles')).select('id,usuario,nombre,rol,creado').order('creado'), s.from(T('progreso')).select('usuario,completada,actualizado')]);
  err(a.error); err(b.error);
  return a.data.map((u) => {
    const filas = b.data.filter((f) => f.usuario === u.id);
    return { ...u, completadas: filas.filter((f) => f.completada).length, ultimo: filas.map((f) => f.actualizado).sort().pop() || null };
  });
}

export async function crearIntegrante({ usuario, nombre, correo, clave, rol }) {
  usuario = (usuario || '').trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,30}$/.test(usuario)) throw new Error('El usuario debe tener de 3 a 30 letras sin espacios (a-z, números, punto, guion).');
  if (!clave || clave.length < 8) throw new Error('La contraseña temporal debe tener al menos 8 caracteres.');
  if (PRUEBA) {
    const us = usuariosPrueba();
    if (us.some((u) => u.usuario === usuario)) throw new Error('Ese usuario ya existe.');
    us.push({ id: 'u-' + usuario, usuario, nombre: nombre || usuario, correo: correo || '', clave, rol: rol || 'integrante', clave_temporal: true });
    LS.set('ra_usuarios', us);
    return;
  }
  await funcion('academia-admin', { accion: 'crear', usuario, nombre, correo, clave, rol }, true);
}

export async function nuevaClave(id, clave) {
  if (PRUEBA) { const us = usuariosPrueba(); Object.assign(us.find((u) => u.id === id), { clave, clave_temporal: true }); LS.set('ra_usuarios', us); return; }
  await funcion('academia-admin', { accion: 'clave', id, clave }, true);
}

export async function cambiarRol(id, rol) {
  if (PRUEBA) { const us = usuariosPrueba(); us.find((u) => u.id === id).rol = rol; LS.set('ra_usuarios', us); return; }
  await funcion('academia-admin', { accion: 'rol', id, rol }, true);
}

// ---------- espacio usado por videos y audios (solo administración) ----------
export async function usoArchivos() {
  if (PRUEBA) return { bytes: 0.13 * 1024 ** 3, archivos: 31, tope: 8 * 1024 ** 3 };
  return funcion('academia-media', { accion: 'uso' }, true);
}
