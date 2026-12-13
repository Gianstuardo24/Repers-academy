// Videos y audios guardados en Cloudflare R2.
// 'ver':   cualquier integrante con sesión recibe enlaces temporales para reproducir.
// 'subir': solo administradores; enlaces para subir archivos nuevos, con TOPE de espacio (nunca pasar de 8 GB).
// 'uso':   solo administradores; cuánto espacio se usa.
// 'importar': solo administradores o llave de carga; carga o actualiza un curso completo.
// Llave de carga (cabecera x-llave-carga): clave temporal sin sesión ('subir', 'importar', 'uso' y 'ver').
//   Solo se guarda su huella SHA-256 en academia_llaves_carga; vence sola y se puede revocar.
// Las claves de R2 viven como secretos del proyecto (R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_ENDPOINT, R2_BUCKET).
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import { AwsClient } from 'npm:aws4fetch@1.0.20';

const TOPE = 8 * 1024 ** 3;            // 8 GB: lo gratis de R2 es 10 GB; dejamos 2 GB de margen
const MAX_ARCHIVO = 300 * 1024 ** 2;   // ningún archivo suelto sobre 300 MB
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const resp = (cuerpo: unknown, estado = 200) => new Response(JSON.stringify(cuerpo), { status: estado, headers: { ...CORS, 'Content-Type': 'application/json' } });
const RUTA = /^[a-z0-9][a-z0-9_\-/.]{2,200}$/;
const valida = (r: string) => RUTA.test(r) && !r.includes('..');

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return resp({ error: 'Método no permitido' }, 405);
  try {
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
    let yo: { rol: string };
    const llave = (req.headers.get('x-llave-carga') || '').trim();
    if (llave) {
      const dig = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(llave));
      const huella = Array.from(new Uint8Array(dig)).map((x) => x.toString(16).padStart(2, '0')).join('');
      const { data: k } = await admin.from('academia_llaves_carga').select('expira, revocada').eq('huella', huella).maybeSingle();
      if (!k || k.revocada || new Date(k.expira) < new Date()) return resp({ error: 'La llave de carga no es válida o venció.' }, 401);
      yo = { rol: 'admin' };   // la llave solo llega a subir, importar cursos, ver y uso: no toca cuentas
    } else {
      const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
      const { data: quien } = await admin.auth.getUser(token);
      if (!quien?.user) return resp({ error: 'Tu sesión venció. Vuelve a entrar.' }, 401);
      const { data: perfil } = await admin.from('academia_perfiles').select('rol').eq('id', quien.user.id).maybeSingle();
      if (!perfil) return resp({ error: 'No eres parte de la academia.' }, 403);
      yo = perfil;
    }

    const bucket = (Deno.env.get('R2_BUCKET') || 'repers-academy').trim();
    // acepta el endpoint con o sin el nombre del bucket al final (la «S3 API» del bucket lo trae incluido)
    let endpoint = (Deno.env.get('R2_ENDPOINT') || '').trim().replace(/\/+$/, '');
    if (endpoint.endsWith('/' + bucket)) endpoint = endpoint.slice(0, -(bucket.length + 1));
    const id = Deno.env.get('R2_ACCESS_KEY_ID'), sec = Deno.env.get('R2_SECRET_ACCESS_KEY');
    if (!endpoint || !id || !sec) return resp({ error: 'El almacenamiento de videos todavía no está configurado.' }, 503);
    const r2 = new AwsClient({ accessKeyId: id, secretAccessKey: sec, service: 's3', region: 'auto' });
    const objeto = (r: string) => `${endpoint}/${bucket}/${r.split('/').map(encodeURIComponent).join('/')}`;

    // tamaño de todo lo guardado (lista el bucket)
    async function guardado() {
      const tam = new Map<string, number>();
      let cont = '';
      do {
        const u = new URL(`${endpoint}/${bucket}`);
        u.searchParams.set('list-type', '2'); u.searchParams.set('max-keys', '1000');
        if (cont) u.searchParams.set('continuation-token', cont);
        const r = await r2.fetch(u.toString());
        const xml = await r.text();
        if (!r.ok) throw new Error('No se pudo leer el almacenamiento');
        for (const m of xml.matchAll(/<Contents>[\s\S]*?<Key>([\s\S]*?)<\/Key>[\s\S]*?<Size>(\d+)<\/Size>[\s\S]*?<\/Contents>/g)) tam.set(m[1], +m[2]);
        cont = /<IsTruncated>true<\/IsTruncated>/.test(xml) ? ((/<NextContinuationToken>([\s\S]*?)<\/NextContinuationToken>/.exec(xml) || [])[1] || '') : '';
      } while (cont);
      return tam;
    }

    const b = await req.json();
    // 'importar': carga o actualiza un curso completo (curso + lecciones), como el SQL de herramientas/sql_contenido.py
    if (b.accion === 'importar') {
      if (yo.rol !== 'admin') return resp({ error: 'Solo un administrador puede cargar cursos.' }, 403);
      const c = b.curso || {}, ls: Record<string, unknown>[] = Array.isArray(b.lecciones) ? b.lecciones : [];
      if (!/^[a-z0-9_-]{2,40}$/.test(String(c.id)) || !ls.length || ls.length > 300 || ls.some((l) => l.curso_id !== c.id || !/^[a-z0-9_-]{2,60}$/.test(String(l.id))))
        return resp({ error: 'Curso no válido.' }, 400);
      const CC = ['id', 'titulo', 'autor', 'categoria', 'subtitulo', 'descripcion', 'aprender', 'portada', 'secciones', 'orden', 'tapa'];
      const LC = ['id', 'curso_id', 'seccion_id', 'orden', 'numero', 'titulo', 'tema', 'tipo', 'duracion', 'media', 'transcripcion', 'capitulos', 'conceptos', 'quiz', 'tarjetas', 'actividad'];
      const toma = (o: Record<string, unknown>, ks: string[]) => Object.fromEntries(ks.filter((k) => k in o).map((k) => [k, o[k]]));
      const { error: e1 } = await admin.from('academia_cursos').upsert({ ...toma(c, CC), publicado: true });
      if (e1) return resp({ error: 'No se pudo guardar el curso: ' + e1.message }, 500);
      const filas = ls.map((l) => ({ capitulos: [], ...toma(l, LC) }));
      for (let i = 0; i < filas.length; i += 25) {
        const { error: e2 } = await admin.from('academia_lecciones').upsert(filas.slice(i, i + 25));
        if (e2) return resp({ error: 'No se pudieron guardar las lecciones: ' + e2.message }, 500);
      }
      return resp({ curso: c.id, lecciones: filas.length });
    }
    if (b.accion === 'uso') {
      if (yo.rol !== 'admin') return resp({ error: 'Solo un administrador puede ver esto.' }, 403);
      const tam = await guardado();
      let bytes = 0; tam.forEach((v) => (bytes += v));
      return resp({ bytes, archivos: tam.size, tope: TOPE });
    }

    if (b.accion === 'subir') {
      if (yo.rol !== 'admin') return resp({ error: 'Solo un administrador puede subir archivos.' }, 403);
      const archivos: { ruta: string; bytes: number }[] = (Array.isArray(b.archivos) ? b.archivos : []).slice(0, 50).map((a: { ruta: unknown; bytes: unknown }) => ({ ruta: String(a.ruta), bytes: Math.floor(Number(a.bytes)) }));
      if (!archivos.length || archivos.some((a) => !valida(a.ruta) || !(a.bytes > 0))) return resp({ error: 'Archivos no válidos.' }, 400);
      if (archivos.some((a) => a.bytes > MAX_ARCHIVO)) return resp({ error: 'Un archivo pasa de 300 MB. Hay que comprimirlo o dividirlo.' }, 400);
      const tam = await guardado();
      let total = 0; tam.forEach((v) => (total += v));
      for (const a of archivos) total += a.bytes - (tam.get(a.ruta) || 0);   // reemplazar un archivo descuenta el anterior
      if (total > TOPE) return resp({ error: `No hay espacio: quedaría en ${(total / 1024 ** 3).toFixed(2)} GB y el tope es 8 GB.` }, 413);
      const urls = await Promise.all(archivos.map(async (a) => {
        const u = new URL(objeto(a.ruta)); u.searchParams.set('X-Amz-Expires', '3600');
        return (await r2.sign(new Request(u, { method: 'PUT' }), { aws: { signQuery: true } })).url;
      }));
      return resp({ urls, total_despues: total, tope: TOPE });
    }

    // ver
    const rutas: string[] = (Array.isArray(b.rutas) ? b.rutas : []).map(String).slice(0, 50);
    if (!rutas.length || rutas.some((r) => !valida(r))) return resp({ error: 'Rutas no válidas.' }, 400);
    const urls = await Promise.all(rutas.map(async (r) => {
      const u = new URL(objeto(r)); u.searchParams.set('X-Amz-Expires', String(6 * 3600));
      return (await r2.sign(new Request(u, { method: 'GET' }), { aws: { signQuery: true } })).url;
    }));
    return resp({ urls });
  } catch (_e) {
    return resp({ error: 'Error del servidor.' }, 500);
  }
});
