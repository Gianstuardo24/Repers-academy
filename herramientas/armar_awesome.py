"""Arma el contenido del curso «Obviously Awesome» (April Dunford) para Repers.academy.
Lee: guiones (/home/claude/obvious/guion), material de estudio (study), audios (gclean)
     y las actividades por bloque de 2 o 3 clases (actividades_awesome.json, junto a este archivo).
Todas las clases son podcast (audio). Las actividades son ítems propios del temario (tipo «actividad»).
Escribe: curso.json (curso + secciones + lecciones completas), con el mismo formato que armar_contenido.py.
Uso: python3 armar_awesome.py salida.json   (con --parcial arma solo las clases que ya tienen audio, para pruebas)"""
import json, re, subprocess, sys, pathlib
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from alinear_frases import tiempos

K = pathlib.Path("/home/claude/obvious")
sal = pathlib.Path(sys.argv[1])
PARCIAL = "--parcial" in sys.argv
CURSO = "awesome"

IDS = ["oa00_intro"] + [f"oa{i:02d}" for i in range(1, 15)]
SECCIONES = [
    ("s0", "Para empezar", "Introducción", IDS[0:1]),
    ("s1", "Qué es el posicionamiento", "Capítulos 1 y 2", IDS[1:3]),
    ("s2", "Prepara el terreno", "Pasos 1 a 3", IDS[3:6]),
    ("s3", "Lo que te hace distinto", "Pasos 4 a 7", IDS[6:10]),
    ("s4", "Tu mercado", "Pasos 8 y 9", IDS[10:13]),
    ("s5", "Llévalo a la práctica", "Paso 10 y cierre", IDS[13:15]),
]
UNID = ["", "uno", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve"]
ESP = {"diez": 10, "once": 11, "doce": 12, "trece": 13, "catorce": 14, "quince": 15, "dieciséis": 16, "diecisiete": 17,
       "dieciocho": 18, "diecinueve": 19, "veinte": 20, "veintiuno": 21, "veintidós": 22, "veintitrés": 23,
       "veinticuatro": 24, "veinticinco": 25, "veintiséis": 26, "veintisiete": 27, "veintiocho": 28,
       "veintinueve": 29, "treinta": 30}
ESP.update({u: i for i, u in enumerate(UNID) if u})
ESP.update({f"treinta y {u}": 30 + i for i, u in enumerate(UNID) if u})


def dur(p):
    return round(float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(p)]).decode()), 2)


def titulo(primera):
    """«Capítulo veintidós. La intuición experta: ¿...?» -> («Capítulo 22», «La intuición experta: ¿...?»)."""
    a, b = primera.strip().split(". ", 1)
    b = b.strip()
    if b.endswith(".") and not re.search(r"\b[A-Z]\.$", b):          # conserva iniciales como «Tom W.»
        b = b[:-1]
    m = re.match(r"(Capítulo|Paso) (.+)", a)
    if m:
        a = f"{m.group(1)} {ESP[m.group(2)]}"
    return a, b


def frases_de(texto):
    """Párrafos -> frases [{t, p}] (corta en . ? ! : seguidos de espacio y mayúscula/«¿¡)."""
    out = []
    for p, par in enumerate([x.strip() for x in texto.split("\n\n") if x.strip()]):
        for f in re.split(r"(?<=[.?!:])\s+(?=[A-ZÁÉÍÓÚÑ¿¡«0-9])", par):
            if f.strip():
                out.append({"t": f.strip(), "p": p})
    return out


lecciones = {}
for sid, stit, ssub, ids in SECCIONES:
    for id_ in ids:
        mp3 = K / "gclean" / f"{id_}.mp3"
        if PARCIAL and not mp3.exists():
            continue
        texto = (K / "guion" / f"{id_}.txt").read_text()
        numero, tit = titulo(texto.split("\n", 1)[0])
        est = json.load(open(K / "study" / f"{id_}.json"))
        L = {"id": id_, "curso_id": CURSO, "seccion_id": sid, "orden": 0, "numero": numero, "titulo": tit,
             "tema": "", "tipo": "audio", "duracion": dur(mp3), "media": {"audio": f"{CURSO}/audio/{id_}.mp3"},
             "transcripcion": frases_de(texto), "conceptos": est["conceptos"], "quiz": est["quiz"],
             "tarjetas": est["flashcards"], "actividad": []}
        for f, s in zip(L["transcripcion"], tiempos(mp3, [f["t"] for f in L["transcripcion"]])):
            f["s"] = s
        lecciones[id_] = L

# Actividades: un ítem propio del temario después de cada bloque de 2 o 3 clases
ACTS = json.load(open(pathlib.Path(__file__).parent / "actividades_awesome.json"))
despues = {a["despues_de"]: a for a in ACTS}
secciones = []
for sid, stit, ssub, ids in SECCIONES:
    lista = []
    for id_ in ids:
        if id_ not in lecciones:
            continue
        lista.append(id_)
        a = despues.get(id_)
        if a:
            lecciones[a["id"]] = {"id": a["id"], "curso_id": CURSO, "seccion_id": sid, "orden": 0, "numero": a["numero"],
                                  "titulo": a["titulo"], "tema": a["tema"], "tipo": "actividad", "duracion": 0, "media": {},
                                  "transcripcion": [], "capitulos": [], "conceptos": [], "quiz": [], "tarjetas": [],
                                  "actividad": a["preguntas"]}
            lista.append(a["id"])
    if lista:
        secciones.append((sid, stit, ssub, lista))
orden = 0
for _, _, _, lista in secciones:
    for id_ in lista:
        orden += 1
        lecciones[id_]["orden"] = orden
if not PARCIAL:
    assert len(lecciones) == len(IDS) + len(ACTS), "faltan clases o alguna actividad apunta a una clase que no existe"
    # ritmo pedido: entre 2 y 3 clases antes de cada actividad
    seguidas = 0
    for _, _, _, lista in secciones:
        for id_ in lista:
            if lecciones[id_]["tipo"] == "actividad":
                assert 2 <= seguidas <= 3, f"{id_}: {seguidas} clases antes de la actividad"
                seguidas = 0
            else:
                seguidas += 1

curso = {
    "id": CURSO, "titulo": "Obviously Awesome", "autor": "April Dunford",
    "categoria": "Marketing y producto", "orden": 4,
    "tapa": {"num": "10", "etq": "April Dunford · Posicionamiento"},
    "subtitulo": "Cómo posicionar tu producto para que los clientes lo entiendan, lo compren y lo amen, en diez pasos.",
    "descripcion": "Basado en el libro de April Dunford sobre posicionamiento de productos. Cada clase trae su audio, la transcripción, "
                   "los conceptos clave, un quiz y tarjetas para tu repaso; cada 2 o 3 clases, una actividad para aplicarlo en Repers. "
                   "Donde algo del libro cambió, la clase lo comenta en ese momento.",
    "aprender": ["Entender el posicionamiento como el contexto que hace obvio el valor de tu producto",
                 "Reconocer las señales de un posicionamiento débil y las dos trampas que lo causan",
                 "Definir los cinco componentes: alternativas, atributos únicos, valor, clientes ideales y categoría",
                 "Elegir un marco de mercado y un estilo para ganar: cara a cara, pez grande o juego nuevo",
                 "Usar tendencias con cuidado y capturar todo en un lienzo de posicionamiento",
                 "Convertir el posicionamiento en una historia de ventas y revisarlo a tiempo"],
    "portada": f"{CURSO}/img/portada.jpg",
    "secciones": [{"id": s, "titulo": t, "sub": u, "lecciones": ids} for s, t, u, ids in secciones],
}
sal.parent.mkdir(parents=True, exist_ok=True)
json.dump({"cursos": [curso], "lecciones": lecciones}, open(sal, "w"), ensure_ascii=False)
tot = sum(l["duracion"] for l in lecciones.values())
print("ok", sal, "lecciones", len(lecciones), "actividades", sum(l["tipo"] == "actividad" for l in lecciones.values()),
      "duración total", round(tot / 60, 1), "min", "frases", sum(len(l["transcripcion"]) for l in lecciones.values()),
      "KB", round(sal.stat().st_size / 1024))
