// Puesta en marcha: crea el PRIMER administrador. Si ya existe uno, no hace nada.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';

const resp = (cuerpo: unknown, estado = 200) => new Response(JSON.stringify(cuerpo), { status: estado, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return resp({ error: 'Método no permitido' }, 405);
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const { count } = await admin.from('academia_perfiles').select('id', { count: 'exact', head: true }).eq('rol', 'admin');
  if ((count || 0) > 0) return resp({ error: 'Ya hay un administrador.' }, 409);
  const b = await req.json();
  const usuario = String(b.usuario || '').trim().toLowerCase();
  const clave = String(b.clave || '');
  if (!/^[a-z0-9._-]{3,30}$/.test(usuario) || clave.length < 12) return resp({ error: 'Datos no válidos.' }, 400);
  const correo = String(b.correo || '').trim().toLowerCase() || `${usuario}@usuarios.repers.academy`;
  const { data: nu, error } = await admin.auth.admin.createUser({ email: correo, password: clave, email_confirm: true, user_metadata: { usuario, nombre: b.nombre || usuario } });
  if (error || !nu.user) return resp({ error: 'No se pudo crear la cuenta.' }, 400);
  const { error: e2 } = await admin.from('academia_perfiles').insert({ id: nu.user.id, usuario, nombre: String(b.nombre || usuario).slice(0, 60), rol: 'admin' });
  if (e2) { await admin.auth.admin.deleteUser(nu.user.id); return resp({ error: 'No se pudo crear el perfil.' }, 400); }
  return resp({ ok: true });
});
