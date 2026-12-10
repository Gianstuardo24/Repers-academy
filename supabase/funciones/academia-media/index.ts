// Enlaces temporales a los videos y audios guardados en Cloudflare R2.
// 'ver': cualquier integrante con sesión. 'subir': solo administradores (enlaces para subir archivos nuevos).
// Las claves de R2 viven como secretos del proyecto (R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_ENDPOINT, R2_BUCKET).
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import { AwsClient } from 'npm:aws4fetch@1.0.20';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const resp = (cuerpo: unknown, estado = 200) => new Response(JSON.stringify(cuerpo), { status: estado, headers: { ...CORS, 'Content-Type': 'application/json' } });
const RUTA = /^[a-z0-9][a-z0-9_\-/.]{2,200}$/;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return resp({ error: 'Método no permitido' }, 405);
  try {
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
    const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    const { data: quien } = await admin.auth.getUser(token);
    if (!quien?.user) return resp({ error: 'Tu sesión venció. Vuelve a entrar.' }, 401);
    const { data: yo } = await admin.from('academia_perfiles').select('rol').eq('id', quien.user.id).maybeSingle();
    if (!yo) return resp({ error: 'No eres parte de la academia.' }, 403);

    const b = await req.json();
    const rutas: string[] = (Array.isArray(b.rutas) ? b.rutas : []).map(String).slice(0, 50);
    if (!rutas.length || rutas.some((r) => !RUTA.test(r) || r.includes('..'))) return resp({ error: 'Rutas no válidas.' }, 400);
    const subir = b.accion === 'subir';
    if (subir && yo.rol !== 'admin') return resp({ error: 'Solo un administrador puede subir archivos.' }, 403);

    const endpoint = (Deno.env.get('R2_ENDPOINT') || '').replace(/\/+$/, '');
    const bucket = Deno.env.get('R2_BUCKET') || 'repers-academy';
    const id = Deno.env.get('R2_ACCESS_KEY_ID'), sec = Deno.env.get('R2_SECRET_ACCESS_KEY');
    if (!endpoint || !id || !sec) return resp({ error: 'El almacenamiento de videos todavía no está configurado.' }, 503);
    const r2 = new AwsClient({ accessKeyId: id, secretAccessKey: sec, service: 's3', region: 'auto' });
    const segundos = subir ? 3600 : 6 * 3600;
    const urls = await Promise.all(rutas.map(async (r) => {
      const u = new URL(`${endpoint}/${bucket}/${r.split('/').map(encodeURIComponent).join('/')}`);
      u.searchParams.set('X-Amz-Expires', String(segundos));
      const firmado = await r2.sign(new Request(u, { method: subir ? 'PUT' : 'GET' }), { aws: { signQuery: true } });
      return firmado.url;
    }));
    return resp({ urls });
  } catch (_e) {
    return resp({ error: 'Error del servidor.' }, 500);
  }
});
