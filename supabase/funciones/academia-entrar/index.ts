// Entrar con nombre de usuario: busca el correo de la cuenta y abre la sesión. Nunca devuelve el correo.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const resp = (cuerpo: unknown, estado = 200) => new Response(JSON.stringify(cuerpo), { status: estado, headers: { ...CORS, 'Content-Type': 'application/json' } });
const NO = 'Usuario o contraseña incorrectos';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return resp({ error: 'Método no permitido' }, 405);
  try {
    const { usuario, clave } = await req.json();
    const u = String(usuario || '').trim().toLowerCase();
    if (!/^[a-z0-9._-]{3,30}$/.test(u) || !clave) return resp({ error: NO }, 401);
    const url = Deno.env.get('SUPABASE_URL')!;
    const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
    const { data: p } = await admin.from('academia_perfiles').select('id').eq('usuario', u).maybeSingle();
    if (!p) return resp({ error: NO }, 401);
    const { data: cu } = await admin.auth.admin.getUserById(p.id);
    const correo = cu?.user?.email;
    if (!correo) return resp({ error: NO }, 401);
    const publico = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { auth: { persistSession: false } });
    const { data, error } = await publico.auth.signInWithPassword({ email: correo, password: String(clave) });
    if (error || !data.session) return resp({ error: NO }, 401);
    return resp({ access_token: data.session.access_token, refresh_token: data.session.refresh_token });
  } catch (_e) {
    return resp({ error: 'No se pudo entrar' }, 500);
  }
});
