// Cifrado de las respuestas de la actividad, todo en el navegador (WebCrypto).
// Cada persona tiene una llave AES-256 propia. En la base de datos solo se guarda sellada con una llave que sale
// de su contraseña (PBKDF2-SHA256), así que nadie que lea la base, tampoco el administrador, puede abrirla.
// En este navegador la llave abierta se guarda como «no extraíble»: el código la usa, pero no puede leer sus bytes.

const ITER = 310000;
const te = new TextEncoder(), td = new TextDecoder();
const aB64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
const deB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export const disponible = () => !!(globalThis.crypto && crypto.subtle && globalThis.indexedDB !== undefined);

async function llaveDeClave(clave, sal, iter) {
  const base = await crypto.subtle.importKey('raw', te.encode(clave), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: sal, iterations: iter, hash: 'SHA-256' }, base,
    { name: 'AES-GCM', length: 256 }, false, ['wrapKey', 'unwrapKey']);
}

async function sellar(llaveExtraible, clave) {
  const sal = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const kek = await llaveDeClave(clave, sal, ITER);
  const sellada = new Uint8Array(await crypto.subtle.wrapKey('raw', llaveExtraible, kek, { name: 'AES-GCM', iv }));
  return { sal: aB64(sal), iv: aB64(iv), sellada: aB64(sellada), iteraciones: ITER };
}

// Abre la llave con la contraseña; lanza un error si no es la contraseña con que se selló.
export async function abrirLlave(fila, clave, extraible = false) {
  const kek = await llaveDeClave(clave, deB64(fila.sal), fila.iteraciones || ITER);
  return crypto.subtle.unwrapKey('raw', deB64(fila.sellada), kek, { name: 'AES-GCM', iv: deB64(fila.iv) },
    { name: 'AES-GCM', length: 256 }, extraible, ['encrypt', 'decrypt']);
}

// Llave nueva: devuelve la fila para guardar (sellada con la contraseña) y la llave lista para usar.
export async function crearLlave(clave, contexto) {
  const nueva = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
  const fila = await sellar(nueva, clave);
  const llave = await abrirLlave(fila, clave);
  fila.prueba = await cifrar(llave, 'repers', 'prueba|' + contexto);
  return { fila, llave };
}

// La misma llave, sellada con otra contraseña (al cambiarla). Las respuestas no se tocan.
export async function resellar(fila, claveVieja, claveNueva) {
  const llave = await abrirLlave(fila, claveVieja, true);
  return { ...(await sellar(llave, claveNueva)), prueba: fila.prueba ?? null };
}

// Comprueba que una llave guardada en este navegador sea la de la fila actual.
export async function esLaLlave(llave, fila, contexto) {
  if (!fila?.prueba) return true;
  try { return (await descifrar(llave, fila.prueba, 'prueba|' + contexto)) === 'repers'; } catch { return false; }
}

// Texto ↔ cifrado. El contexto (persona, clase y pregunta) queda amarrado al cifrado: no se puede mover a otra pregunta.
export async function cifrar(llave, texto, contexto) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: te.encode(contexto) }, llave, te.encode(texto)));
  const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12);
  return aB64(out);
}
export async function descifrar(llave, b64, contexto) {
  const u = deB64(b64);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.subarray(0, 12), additionalData: te.encode(contexto) }, llave, u.subarray(12));
  return td.decode(pt);
}

// Llave abierta en este navegador (IndexedDB), una por persona. Si el navegador no deja guardarla, vive solo en memoria.
const BASE = 'ra_llaves', ALM = 'llaves';
function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(BASE, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(ALM);
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
async function op(modo, f) {
  const db = await idb();
  return new Promise((res, rej) => {
    const tx = db.transaction(ALM, modo), q = f(tx.objectStore(ALM));
    tx.oncomplete = () => { db.close(); res(q?.result); };
    tx.onerror = tx.onabort = () => { db.close(); rej(tx.error); };
  });
}
export async function guardarLocal(uid, llave) { try { await op('readwrite', (s) => s.put(llave, uid)); } catch { } }
export async function leerLocal(uid) { try { return (await op('readonly', (s) => s.get(uid))) || null; } catch { return null; } }
export async function borrarLocal(uid) { try { await op('readwrite', (s) => s.delete(uid)); } catch { } }
