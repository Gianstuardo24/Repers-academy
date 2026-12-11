"""Deja Repers.academy funcionando: primer administrador, contenido del curso y archivos en R2.
Uso:
  python3 puesta_en_marcha.py admin            -> crea la cuenta de administrador de Tao (usuario: tao) e imprime la clave temporal
  python3 puesta_en_marcha.py contenido CLAVE  -> carga el curso (textos, quiz, tarjetas) entrando como tao
  python3 puesta_en_marcha.py archivos CLAVE   -> sube audios, videos y portada a R2 con enlaces temporales
  python3 puesta_en_marcha.py revisar CLAVE    -> comprueba que todo responde"""
import json, secrets, string, sys, pathlib, mimetypes
import urllib.request, urllib.error

URL = "https://rsqsmjcoelcirbldwnaa.supabase.co"
ANON = ("eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJzcXNtamNvZWxjaXJibGR3bmFhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQ0NjE3MTUsImV4cCI6MjExMDAzNzcxNX0"
        ".wfoFBoWjk0wuPi7pQ1EgZkMA1mHmkDvnsUXU7x9c_MM")
CURSO = pathlib.Path("/home/claude/academy/web/dev/curso.json")
MEDIOS = {  # ruta en R2 -> archivo local
    **{f"disciplina/audio/{p.name}": p for p in sorted(pathlib.Path("/home/claude/audio/gclean").glob("*.mp3"))},
    **{f"disciplina/video/05_paso04/p{i}.mp4": pathlib.Path(f"/home/claude/academy/cap04pro/web_v2/p{i}.mp4") for i in range(3)},
    "disciplina/img/05_paso04_poster.jpg": pathlib.Path("/home/claude/academy/cap04pro/pagina/poster.jpg"),
}


def llamar(ruta, cuerpo=None, token=ANON, metodo="POST", extra=None):
    datos = json.dumps(cuerpo).encode() if cuerpo is not None else None
    h = {"apikey": ANON, "Authorization": f"Bearer {token}", "Content-Type": "application/json", **(extra or {})}
    req = urllib.request.Request(URL + ruta, data=datos, method=metodo, headers=h)
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            t = r.read().decode()
            return r.status, (json.loads(t) if t else None)
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()[:400]


def entrar(clave):
    st, j = llamar("/functions/v1/academia-entrar", {"usuario": "tao", "clave": clave})
    assert st == 200, (st, j)
    return j["access_token"]


acc = sys.argv[1]
if acc == "admin":
    abc = string.ascii_letters + string.digits
    clave = "".join(secrets.choice(abc) for _ in range(16))
    st, j = llamar("/functions/v1/academia-inicio", {"usuario": "tao", "nombre": "Tao", "clave": clave})
    print(st, j)
    if st == 200:
        print("CLAVE_TEMPORAL", clave)
elif acc == "contenido":
    tok = entrar(sys.argv[2])
    c = json.load(open(CURSO))
    cur = dict(c["cursos"][0]); cur["publicado"] = True
    lecs = sorted(c["lecciones"].values(), key=lambda l: l["orden"])
    for l in lecs:
        l.setdefault("capitulos", [])
    st, j = llamar("/functions/v1/academia-admin", {"accion": "importar", "curso": cur}, tok)
    print("curso", st, j)
    for i in range(0, len(lecs), 4):
        st, j = llamar("/functions/v1/academia-admin", {"accion": "importar", "lecciones": lecs[i:i + 4]}, tok)
        print("lecciones", i + 1, "-", min(i + 4, len(lecs)), st, j)
elif acc == "archivos":
    tok = entrar(sys.argv[2])
    rutas = list(MEDIOS)
    for i in range(0, len(rutas), 20):
        lote = rutas[i:i + 20]
        st, j = llamar("/functions/v1/academia-media", {"accion": "subir", "archivos": [{"ruta": r, "bytes": MEDIOS[r].stat().st_size} for r in lote]}, tok)
        assert st == 200, (st, j)
        for r, u in zip(lote, j["urls"]):
            f = MEDIOS[r]
            tipo = mimetypes.guess_type(f.name)[0] or "application/octet-stream"
            req = urllib.request.Request(u, data=f.read_bytes(), method="PUT", headers={"Content-Type": tipo})
            with urllib.request.urlopen(req, timeout=600) as resp:
                print("subido", r, round(f.stat().st_size / 2 ** 20, 1), "MiB", resp.status, flush=True)
elif acc == "revisar":
    tok = entrar(sys.argv[2])
    st, j = llamar("/rest/v1/academia_lecciones_lista?select=id,tipo,ntarjetas&order=orden", None, tok, "GET")
    print("lecciones visibles para tao:", st, len(j) if isinstance(j, list) else j)
    st, j = llamar("/rest/v1/academia_lecciones_lista?select=id", None, ANON, "GET")
    print("sin sesión (debe ser 401 o vacío):", st, j if not isinstance(j, list) else len(j))
    st, j = llamar("/functions/v1/academia-media", {"accion": "uso"}, tok)
    print("uso:", st, j)
    st, j = llamar("/functions/v1/academia-media", {"accion": "ver", "rutas": ["disciplina/audio/05_paso04.mp3", "disciplina/video/05_paso04/p0.mp4"]}, tok)
    print("enlaces:", st)
    if st == 200:
        for u in j["urls"]:
            req = urllib.request.Request(u, headers={"Range": "bytes=0-99"})
            with urllib.request.urlopen(req, timeout=60) as r:
                print("  rango ->", r.status, r.headers.get("Content-Type"), r.headers.get("Content-Range"))
