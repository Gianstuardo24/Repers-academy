"""Arma el contenido del curso «Pre-suasión» (Robert Cialdini) para Repers.academy.
Lee: guiones (/home/claude/presuasion/guion), material de estudio (study), audios (gclean)
     y las actividades por bloque de 2 o 3 clases (actividades_presuasion.json, junto a este archivo).
Todas las clases son podcast (audio). Las actividades son ítems propios del temario (tipo «actividad»).
Escribe: curso.json (curso + secciones + lecciones completas), con el mismo formato que armar_contenido.py.
Uso: python3 armar_presuasion.py salida.json   (con --parcial arma solo las clases que ya tienen audio, para pruebas)"""
import json, re, subprocess, sys, pathlib
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from alinear_frases import tiempos

K = pathlib.Path("/home/claude/presuasion")
sal = pathlib.Path(sys.argv[1])
PARCIAL = "--parcial" in sys.argv
CURSO = "presuasion"

IDS = [f"ps{i:02d}" for i in range(1, 15)]
SECCIONES = [
    ("s1", "La atención primero", "Capítulos 1 a 6", IDS[0:6]),
    ("s2", "El poder de las asociaciones", "Capítulos 7 a 9", IDS[6:9]),
    ("s3", "Los siete principios", "Capítulos 10 a 12", IDS[9:12]),
    ("s4", "Ética y cambios que duran", "Capítulos 13 y 14", IDS[12:14]),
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
    m = re.match(r"Capítulo (.+)", a)
    if m:
        a = f"Capítulo {ESP[m.group(1)]}"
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
ACTS = json.load(open(pathlib.Path(__file__).parent / "actividades_presuasion.json"))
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
    "id": CURSO, "titulo": "Pre-suasión", "autor": "Robert Cialdini",
    "categoria": "Psicología y decisiones", "orden": 5,
    "tapa": {"num": "7", "etq": "Robert Cialdini · Influencia"},
    "subtitulo": "Lo que pasa justo antes del mensaje: atención, asociaciones y los siete principios de la influencia.",
    "descripcion": "Basado en el libro de Robert Cialdini. Cada capítulo trae su clase en audio, la transcripción, los conceptos clave, "
                   "un quiz y tarjetas para tu repaso; cada 2 o 3 clases, una actividad para aplicarlo en Repers. Donde la investigación "
                   "posterior puso en duda un estudio del libro, la clase lo comenta en ese momento.",
    "aprender": ["Preparar el momento antes del mensaje para que la gente esté receptiva",
                 "Dirigir la atención: qué parece importante y qué parece causa",
                 "Usar asociaciones, metáforas y entornos que apoyen tu mensaje",
                 "Aplicar los seis principios clásicos y el séptimo, la unidad",
                 "Construir sentido de «nosotros» actuando y creando juntos",
                 "Persuadir con ética y lograr que los cambios perduren"],
    "portada": f"{CURSO}/img/portada.jpg",
    "secciones": [{"id": s, "titulo": t, "sub": u, "lecciones": ids} for s, t, u, ids in secciones],
}
sal.parent.mkdir(parents=True, exist_ok=True)
json.dump({"cursos": [curso], "lecciones": lecciones}, open(sal, "w"), ensure_ascii=False)
tot = sum(l["duracion"] for l in lecciones.values())
print("ok", sal, "lecciones", len(lecciones), "actividades", sum(l["tipo"] == "actividad" for l in lecciones.values()),
      "duración total", round(tot / 60, 1), "min", "frases", sum(len(l["transcripcion"]) for l in lecciones.values()),
      "KB", round(sal.stat().st_size / 1024))
