// Acciones del administrador: crear cuentas, dar una contraseña nueva y cambiar el rol.
// La contraseña que da el administrador queda marcada como temporal: al entrar, la persona elige la suya.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const resp = (cuerpo: unknown, estado = 200) => new Response(JSON.stringify(cuerpo), { status: estado, headers: { ...CORS, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return resp({ error: 'Método no permitido' }, 405);
  try {
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
    const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    const { data: quien } = await admin.auth.getUser(token);
    if (!quien?.user) return resp({ error: 'Tu sesión venció. Vuelve a entrar.' }, 401);
    const { data: yo } = await admin.from('academia_perfiles').select('rol').eq('id', quien.user.id).maybeSingle();
    if (yo?.rol !== 'admin') return resp({ error: 'Solo un administrador puede hacer esto.' }, 403);

    const b = await req.json();
    if (b.accion === 'importar') {
      // carga o actualiza contenido de cursos (lo usa la carga inicial y, más adelante, la página de administración)
      if (b.curso) { const { error } = await admin.from('academia_cursos').upsert(b.curso); if (error) return resp({ error: error.message }, 400); }
      if (Array.isArray(b.lecciones) && b.lecciones.length) { const { error } = await admin.from('academia_lecciones').upsert(b.lecciones); if (error) return resp({ error: error.message }, 400); }
      return resp({ ok: true, lecciones: (b.lecciones || []).length });
    }
    if (b.accion === 'crear') {
      const usuario = String(b.usuario || '').trim().toLowerCase();
      const nombre = String(b.nombre || '').trim().slice(0, 60) || usuario;
      const rol = b.rol === 'admin' ? 'admin' : 'integrante';
      const clave = String(b.clave || '');
      if (!/^[a-z0-9._-]{3,30}$/.test(usuario)) return resp({ error: 'Usuario no válido (3 a 30 letras, números, punto o guion).' }, 400);
      if (clave.length < 8) return resp({ error: 'La contraseña debe tener al menos 8 caracteres.' }, 400);
      const { data: existe } = await admin.from('academia_perfiles').select('id').eq('usuario', usuario).maybeSingle();
      if (existe) return resp({ error: 'Ese usuario ya existe.' }, 400);
      const correo = String(b.correo || '').trim().toLowerCase() || `${usuario}@usuarios.repers.academy`;
      const { data: nu, error } = await admin.auth.admin.createUser({ email: correo, password: clave, email_confirm: true, user_metadata: { usuario, nombre } });
      if (error || !nu.user) return resp({ error: /already|registered|exists/i.test(error?.message || '') ? 'Ese correo ya tiene una cuenta.' : 'No se pudo crear la cuenta.' }, 400);
      const { error: e2 } = await admin.from('academia_perfiles').insert({ id: nu.user.id, usuario, nombre, rol, clave_temporal: true });
      if (e2) { await admin.auth.admin.deleteUser(nu.user.id); return resp({ error: 'No se pudo crear el perfil.' }, 400); }
      return resp({ ok: true });
    }
    const id = String(b.id || '');
    const { data: obj } = await admin.from('academia_perfiles').select('id,rol').eq('id', id).maybeSingle();
    if (!obj) return resp({ error: 'No encontré a esa persona.' }, 404);
    if (b.accion === 'clave') {
      const clave = String(b.clave || '');
      if (clave.length < 8) return resp({ error: 'La contraseña debe tener al menos 8 caracteres.' }, 400);
      const { error } = await admin.auth.admin.updateUserById(id, { password: clave });
      if (error) return resp({ error: 'No se pudo cambiar la contraseña.' }, 400);
      await admin.from('academia_perfiles').update({ clave_temporal: true }).eq('id', id);
      return resp({ ok: true });
    }
    if (b.accion === 'rol') {
      const rol = b.rol === 'admin' ? 'admin' : 'integrante';
      if (rol === 'integrante' && obj.rol === 'admin') {
        const { count } = await admin.from('academia_perfiles').select('id', { count: 'exact', head: true }).eq('rol', 'admin');
        if ((count || 0) <= 1) return resp({ error: 'Tiene que quedar al menos un administrador.' }, 400);
      }
      const { error } = await admin.from('academia_perfiles').update({ rol }).eq('id', id);
      if (error) return resp({ error: 'No se pudo cambiar el rol.' }, 400);
      return resp({ ok: true });
    }
    return resp({ error: 'Acción desconocida.' }, 400);
  } catch (_e) {
    return resp({ error: 'Error del servidor.' }, 500);
  }
});
