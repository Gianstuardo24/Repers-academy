// Capa de datos de Repers.academy: Supabase en producción, o modo de prueba local si no hay configuración.
import { CONFIG } from './config.js';

const PRUEBA = !CONFIG.url || new URLSearchParams(location.search).has('prueba');
const T = (n) => 'academia_' + n;
let sb = null, yo = null, cacheCatalogo = null;
const cacheLeccion = new Map();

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
    yo = u ? { id: u.id, usuario: u.usuario, nombre: u.nombre, rol: u.rol } : null;
    return yo;
  }
  const s = await cliente();
  const { data } = await s.auth.getSession();
  if (!data.session) { yo = null; return null; }
  const { data: p, error } = await s.from(T('perfiles')).select('id,usuario,nombre,rol').eq('id', data.session.user.id).maybeSingle();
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
    return sesionActual();
  }
  const s = await cliente();
  if (id.includes('@')) {
    const { error } = await s.auth.signInWithPassword({ email: id, password: clave });
    if (error) throw new Error('Usuario o contraseña incorrectos.');
  } else {
    const j = await funcion('academia-entrar', { usuario: id, clave }, false).catch(() => { throw new Error('Usuario o contraseña incorrectos.'); });
    const { error } = await s.auth.setSession({ access_token: j.access_token, refresh_token: j.refresh_token });
    err(error, 'No se pudo abrir la sesión.');
  }
  const p = await sesionActual();
  if (!p) throw new Error('Tu cuenta todavía no tiene perfil en la academia. Pídeselo al administrador.');
  return p;
}

export async function salir() {
  cacheCatalogo = null; cacheLeccion.clear();
  if (PRUEBA) { LS.del('ra_sesion'); yo = null; return; }
  const s = await cliente();
  await s.auth.signOut();
  yo = null;
}

export async function cambiarClave(nueva) {
  if (!nueva || nueva.length < 8) throw new Error('La contraseña debe tener al menos 8 caracteres.');
  if (PRUEBA) { const us = usuariosPrueba(); us.find((u) => u.id === yo.id).clave = nueva; LS.set('ra_usuarios', us); return; }
  const s = await cliente();
  const { error } = await s.auth.updateUser({ password: nueva });
  err(error, 'No se pudo cambiar la contraseña.');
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
    lecciones = Object.values(c.lecciones).map(({ id, curso_id, seccion_id, orden, numero, titulo, tema, tipo, duracion, tarjetas }) => ({ id, curso_id, seccion_id, orden, numero, titulo, tema, tipo, duracion, ntarjetas: (tarjetas || []).length }));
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
    us.push({ id: 'u-' + usuario, usuario, nombre: nombre || usuario, correo: correo || '', clave, rol: rol || 'integrante' });
    LS.set('ra_usuarios', us);
    return;
  }
  await funcion('academia-admin', { accion: 'crear', usuario, nombre, correo, clave, rol }, true);
}

export async function nuevaClave(id, clave) {
  if (PRUEBA) { const us = usuariosPrueba(); us.find((u) => u.id === id).clave = clave; LS.set('ra_usuarios', us); return; }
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
